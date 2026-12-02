import { StorageError, validationError } from './errors.js'
import { ensureInitialized, mutateState } from './storageManager.js'
import { newId } from './ids.js'
import { daysInMonth, localDateTimeISO, round2, roundHalfUp } from './analytics.js'
import { validateBudgetRequest } from './requestValidation.js'

function monthRange(month, year) {
  const padded = String(month).padStart(2, '0')
  return {
    start: `${year}-${padded}-01`,
    end: `${year}-${padded}-${String(daysInMonth(year, month)).padStart(2, '0')}`,
  }
}

/** Mirrors BudgetServiceImpl.calculateSpent + BudgetMapper.toResponse. */
function computeSpent(state, budget) {
  const { start, end } = monthRange(budget.month, budget.year)
  const total = state.transactions
    .filter((transaction) => transaction.type === 'EXPENSE')
    .filter((transaction) => transaction.categoryId === budget.categoryId)
    .filter(
      (transaction) =>
        transaction.transactionDate >= start && transaction.transactionDate <= end,
    )
    .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0)
  return round2(total)
}

function toResponse(budget, spentAmount) {
  const limit = budget.limitAmount
  const spent = round2(spentAmount)
  const remaining = round2(Math.max(0, limit - spent))

  let rawPercentage = 0
  if (limit > 0) {
    rawPercentage = roundHalfUp(spent / limit, 4) * 100
  }

  let warningStatus = 'NORMAL'
  if (spent >= limit) warningStatus = 'EXCEEDED'
  else if (rawPercentage >= 80) warningStatus = 'WARNING'

  return {
    budgetId: budget.budgetId,
    limitAmount: limit,
    spentAmount: spent,
    remainingAmount: remaining,
    percentageUsed: round2(rawPercentage),
    warningStatus,
    month: budget.month,
    year: budget.year,
    userId: budget.userId,
    categoryId: budget.categoryId,
  }
}

function findCategory(state, categoryId) {
  return state.categories.find((category) => category.categoryId === categoryId)
}

export const budgetsApi = {
  list() {
    const state = ensureInitialized()
    return state.budgets.map((budget) => toResponse(budget, computeSpent(state, budget)))
  },

  get(id) {
    const state = ensureInitialized()
    const budget = state.budgets.find((row) => row.budgetId === id)
    if (!budget) throw new StorageError('Budget not found')
    return toResponse(budget, computeSpent(state, budget))
  },

  create(payload) {
    const validation = validateBudgetRequest(payload)
    if (Object.keys(validation.errors).length > 0) throw validationError(validation.errors)

    return mutateState((state) => {
      const categoryId = String(payload.categoryId)
      if (!findCategory(state, categoryId)) throw new StorageError('Category not found')

      const duplicate = state.budgets.some(
        (budget) =>
          budget.userId === state.user.userId &&
          budget.categoryId === categoryId &&
          budget.month === validation.month &&
          budget.year === validation.year,
      )
      if (duplicate) throw new StorageError('Budget already exists')

      const budget = {
        budgetId: newId(),
        limitAmount: round2(validation.amount),
        month: validation.month,
        year: validation.year,
        userId: state.user.userId,
        categoryId,
        createdAt: localDateTimeISO(),
      }
      state.budgets.push(budget)
      // The Java create() returns a zero spent amount until the list is reloaded.
      return toResponse(budget, 0)
    })
  },

  update(id, payload) {
    const validation = validateBudgetRequest(payload)
    if (Object.keys(validation.errors).length > 0) throw validationError(validation.errors)

    return mutateState((state) => {
      const budget = state.budgets.find((row) => row.budgetId === id)
      if (!budget) throw new StorageError('Budget not found')

      const categoryId = String(payload.categoryId)
      if (!findCategory(state, categoryId)) throw new StorageError('Category not found')

      const duplicate = state.budgets.some(
        (row) =>
          row.budgetId !== id &&
          row.userId === budget.userId &&
          row.categoryId === categoryId &&
          row.month === validation.month &&
          row.year === validation.year,
      )
      if (duplicate) throw new StorageError('Budget already exists')

      budget.limitAmount = round2(validation.amount)
      budget.month = validation.month
      budget.year = validation.year
      budget.categoryId = categoryId
      return toResponse(budget, computeSpent(state, budget))
    })
  },

  remove(id) {
    mutateState((state) => {
      const index = state.budgets.findIndex((row) => row.budgetId === id)
      if (index === -1) throw new StorageError('Budget not found')
      state.budgets.splice(index, 1)
      return null
    })
    return null
  },
}
