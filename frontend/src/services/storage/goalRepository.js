import { StorageError, validationError } from './errors.js'
import { ensureInitialized, mutateState } from './storageManager.js'
import { newId } from './ids.js'
import { localDateTimeISO, round2, roundHalfUp } from './analytics.js'
import { validateGoalProgress, validateGoalRequest } from './requestValidation.js'

/** Mirrors SavingsGoalMapper.toResponse. */
function toResponse(goal) {
  const target = goal.targetAmount
  const current = goal.currentAmount
  let rawPercentage = 0
  if (target > 0) {
    rawPercentage = roundHalfUp(current / target, 4) * 100
  }
  return {
    goalId: goal.goalId,
    goalName: goal.goalName,
    targetAmount: target,
    currentAmount: current,
    progressPercentage: round2(rawPercentage),
    remainingAmount: round2(Math.max(0, target - current)),
    targetDate: goal.targetDate,
    status: goal.status,
    userId: goal.userId,
    createdAt: goal.createdAt,
  }
}

function normaliseRequest(payload, validation) {
  return {
    goalName: validation.name,
    targetAmount: round2(validation.target),
    currentAmount: round2(validation.current),
    targetDate: payload.targetDate,
  }
}

function completeIfReached(goal, inclusive) {
  const reached = inclusive
    ? goal.currentAmount >= goal.targetAmount
    : goal.currentAmount > goal.targetAmount
  if (reached) {
    goal.currentAmount = goal.targetAmount
    goal.status = 'COMPLETED'
    return true
  }
  return false
}

export const goalsApi = {
  list() {
    const state = ensureInitialized()
    return state.savingsGoals.map(toResponse)
  },

  get(id) {
    const state = ensureInitialized()
    const goal = state.savingsGoals.find((row) => row.goalId === id)
    if (!goal) throw new StorageError('Savings goal not found')
    return toResponse(goal)
  },

  create(payload) {
    const validation = validateGoalRequest(payload)
    if (Object.keys(validation.errors).length > 0) throw validationError(validation.errors)

    return mutateState((state) => {
      const request = normaliseRequest(payload, validation)
      const goal = {
        goalId: newId(),
        ...request,
        status: 'IN_PROGRESS',
        userId: state.user.userId,
        createdAt: localDateTimeISO(),
      }
      // Java create() only clamps when current is strictly greater than target.
      completeIfReached(goal, false)
      state.savingsGoals.push(goal)
      return toResponse(goal)
    })
  },

  update(id, payload) {
    const validation = validateGoalRequest(payload)
    if (Object.keys(validation.errors).length > 0) throw validationError(validation.errors)

    return mutateState((state) => {
      const goal = state.savingsGoals.find((row) => row.goalId === id)
      if (!goal) throw new StorageError('Savings goal not found')

      const request = normaliseRequest(payload, validation)
      goal.goalName = request.goalName
      goal.targetAmount = request.targetAmount
      goal.currentAmount = request.currentAmount
      goal.targetDate = request.targetDate

      if (completeIfReached(goal, true)) {
        return toResponse(goal)
      }
      if (goal.status === 'CANCELLED') {
        throw new StorageError('Cannot modify cancelled goal without explicit operation')
      }
      goal.status = 'IN_PROGRESS'
      return toResponse(goal)
    })
  },

  updateProgress(id, amountToAdd) {
    const validation = validateGoalProgress(amountToAdd)
    if (Object.keys(validation.errors).length > 0) throw validationError(validation.errors)

    return mutateState((state) => {
      const goal = state.savingsGoals.find((row) => row.goalId === id)
      if (!goal) throw new StorageError('Savings goal not found')
      if (goal.status === 'CANCELLED') {
        throw new StorageError('Cannot update progress on cancelled goal')
      }

      goal.currentAmount = round2(goal.currentAmount + validation.value)
      if (!completeIfReached(goal, true)) {
        goal.status = 'IN_PROGRESS'
      }
      return toResponse(goal)
    })
  },

  remove(id) {
    mutateState((state) => {
      const index = state.savingsGoals.findIndex((row) => row.goalId === id)
      if (index === -1) throw new StorageError('Savings goal not found')
      state.savingsGoals.splice(index, 1)
      return null
    })
    return null
  },
}
