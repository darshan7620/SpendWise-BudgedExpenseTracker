import {
  TRANSACTION_TYPES,
  PAYMENT_METHODS,
  GOAL_STATUSES,
  localTodayISO,
} from './analytics.js'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0
}

function isNullableString(value) {
  return value === null || value === undefined || typeof value === 'string'
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value)
}

function isDateString(value) {
  return typeof value === 'string' && DATE_PATTERN.test(value)
}

function isId(value) {
  return isNonEmptyString(value)
}

function duplicateIds(rows) {
  const seen = new Set()
  const duplicates = []
  for (const row of rows) {
    if (seen.has(row.id)) duplicates.push(row.id)
    seen.add(row.id)
  }
  return duplicates
}

/**
 * Structural validation used both when loading from localStorage and when
 * importing a backup. Returns a list of human-readable problems; an empty
 * list means the state is safe to use.
 */
export function validateStateShape(state) {
  const problems = []

  if (!isObject(state)) return ['The data is not an object.']

  if (state.version !== undefined && state.version !== 1) {
    problems.push(`Unsupported storage version: ${String(state.version)}.`)
  }

  if (!isObject(state.user)) {
    problems.push('user is missing or invalid.')
  } else {
    if (!isId(state.user.userId)) problems.push('user.userId is invalid.')
    if (!isNonEmptyString(state.user.fullName)) problems.push('user.fullName is invalid.')
    if (!isNonEmptyString(state.user.email)) problems.push('user.email is invalid.')
  }

  const collections = ['categories', 'transactions', 'budgets', 'savingsGoals']
  for (const name of collections) {
    if (!Array.isArray(state[name])) problems.push(`${name} must be an array.`)
  }
  if (problems.length > 0) return problems

  const categoryIds = new Set(state.categories.map((category) => category.categoryId))
  const categoryIdDuplicates = duplicateIds(state.categories.map((c) => ({ id: c.categoryId })))
  if (categoryIdDuplicates.length > 0) {
    problems.push(`Duplicate category IDs: ${categoryIdDuplicates.join(', ')}.`)
  }

  for (const [index, category] of state.categories.entries()) {
    const at = `categories[${index}]`
    if (!isObject(category)) {
      problems.push(`${at} is invalid.`)
      continue
    }
    if (!isId(category.categoryId)) problems.push(`${at}.categoryId is invalid.`)
    if (!isNonEmptyString(category.categoryName)) problems.push(`${at}.categoryName is invalid.`)
    if (!TRANSACTION_TYPES.includes(category.type)) problems.push(`${at}.type is invalid.`)
    if (!isNullableString(category.description)) problems.push(`${at}.description is invalid.`)
    if (category.ownerId !== null && !isId(category.ownerId)) {
      problems.push(`${at}.ownerId is invalid.`)
    }
  }

  const transactionIdDuplicates = duplicateIds(
    state.transactions.map((transaction) => ({ id: transaction.transactionId })),
  )
  if (transactionIdDuplicates.length > 0) {
    problems.push(`Duplicate transaction IDs: ${transactionIdDuplicates.join(', ')}.`)
  }

  for (const [index, transaction] of state.transactions.entries()) {
    const at = `transactions[${index}]`
    if (!isObject(transaction)) {
      problems.push(`${at} is invalid.`)
      continue
    }
    if (!isId(transaction.transactionId)) problems.push(`${at}.transactionId is invalid.`)
    if (!isNonEmptyString(transaction.title)) problems.push(`${at}.title is invalid.`)
    if (!isFiniteNumber(transaction.amount) || transaction.amount <= 0) {
      problems.push(`${at}.amount must be greater than 0.`)
    }
    if (!TRANSACTION_TYPES.includes(transaction.type)) problems.push(`${at}.type is invalid.`)
    if (!isDateString(transaction.transactionDate)) {
      problems.push(`${at}.transactionDate is invalid.`)
    }
    if (!isNullableString(transaction.notes)) problems.push(`${at}.notes is invalid.`)
    if (!PAYMENT_METHODS.includes(transaction.paymentMethod)) {
      problems.push(`${at}.paymentMethod is invalid.`)
    }
    if (!isId(transaction.userId)) problems.push(`${at}.userId is invalid.`)
    if (transaction.categoryId !== null && !isId(transaction.categoryId)) {
      problems.push(`${at}.categoryId is invalid.`)
    }
    if (transaction.categoryId !== null && !categoryIds.has(transaction.categoryId)) {
      problems.push(`${at}.categoryId does not match a category.`)
    }
  }

  const budgetIdDuplicates = duplicateIds(state.budgets.map((budget) => ({ id: budget.budgetId })))
  if (budgetIdDuplicates.length > 0) {
    problems.push(`Duplicate budget IDs: ${budgetIdDuplicates.join(', ')}.`)
  }

  for (const [index, budget] of state.budgets.entries()) {
    const at = `budgets[${index}]`
    if (!isObject(budget)) {
      problems.push(`${at} is invalid.`)
      continue
    }
    if (!isId(budget.budgetId)) problems.push(`${at}.budgetId is invalid.`)
    if (!isFiniteNumber(budget.limitAmount) || budget.limitAmount <= 0) {
      problems.push(`${at}.limitAmount must be greater than 0.`)
    }
    if (!Number.isInteger(budget.month) || budget.month < 1 || budget.month > 12) {
      problems.push(`${at}.month is invalid.`)
    }
    if (!Number.isInteger(budget.year) || budget.year < 1900) {
      problems.push(`${at}.year is invalid.`)
    }
    if (!isId(budget.userId)) problems.push(`${at}.userId is invalid.`)
    if (!isId(budget.categoryId)) problems.push(`${at}.categoryId is invalid.`)
    if (!categoryIds.has(budget.categoryId)) {
      problems.push(`${at}.categoryId does not match a category.`)
    }
  }

  const goalIdDuplicates = duplicateIds(
    state.savingsGoals.map((goal) => ({ id: goal.goalId })),
  )
  if (goalIdDuplicates.length > 0) {
    problems.push(`Duplicate savings goal IDs: ${goalIdDuplicates.join(', ')}.`)
  }

  for (const [index, goal] of state.savingsGoals.entries()) {
    const at = `savingsGoals[${index}]`
    if (!isObject(goal)) {
      problems.push(`${at} is invalid.`)
      continue
    }
    if (!isId(goal.goalId)) problems.push(`${at}.goalId is invalid.`)
    if (!isNonEmptyString(goal.goalName)) problems.push(`${at}.goalName is invalid.`)
    if (!isFiniteNumber(goal.targetAmount) || goal.targetAmount <= 0) {
      problems.push(`${at}.targetAmount must be greater than 0.`)
    }
    if (!isFiniteNumber(goal.currentAmount) || goal.currentAmount < 0) {
      problems.push(`${at}.currentAmount is invalid.`)
    }
    if (!isDateString(goal.targetDate)) problems.push(`${at}.targetDate is invalid.`)
    if (!GOAL_STATUSES.includes(goal.status)) problems.push(`${at}.status is invalid.`)
    if (!isId(goal.userId)) problems.push(`${at}.userId is invalid.`)
  }

  return problems
}

/**
 * Checks a parsed backup envelope. Returns { state } on success or throws a
 * plain Error with a readable message.
 */
export function parseBackupEnvelope(payload) {
  if (!isObject(payload)) {
    throw new Error('The backup file does not contain a SpendWise data object.')
  }
  if (payload.app !== undefined && payload.app !== 'SpendWise') {
    throw new Error('This file was not created by SpendWise.')
  }
  const version = payload.storageVersion ?? payload.data?.version
  if (version !== 1) {
    throw new Error(`Unsupported backup version: ${String(version)}. Expected version 1.`)
  }
  if (!isObject(payload.data)) {
    throw new Error('The backup file is missing its data section.')
  }
  const problems = validateStateShape(payload.data)
  if (problems.length > 0) {
    throw new Error(`The backup is invalid: ${problems.slice(0, 5).join(' ')}`)
  }
  return payload.data
}

export function normaliseDate(value) {
  return isDateString(value) ? value : localTodayISO()
}
