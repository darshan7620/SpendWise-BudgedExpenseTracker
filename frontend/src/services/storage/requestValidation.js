import {
  TRANSACTION_TYPES,
  PAYMENT_METHODS,
  GOAL_STATUSES,
} from './analytics.js'

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function hasErrors(errors) {
  return Object.keys(errors).length > 0
}

export function validateTransactionRequest(payload = {}) {
  const errors = {}
  const title = typeof payload.title === 'string' ? payload.title.trim() : ''
  if (!title) errors.title = 'Title is required'
  else if (title.length > 150) errors.title = 'Title must be at most 150 characters'

  const amount = Number(payload.amount)
  if (payload.amount === '' || payload.amount === null || payload.amount === undefined) {
    errors.amount = 'Amount is required'
  } else if (!Number.isFinite(amount)) {
    errors.amount = 'Enter a valid number'
  } else if (amount <= 0) {
    errors.amount = 'Amount must be greater than 0'
  }

  if (!TRANSACTION_TYPES.includes(payload.type)) errors.type = 'Type is required'
  if (!payload.transactionDate || !DATE_PATTERN.test(String(payload.transactionDate))) {
    errors.transactionDate = 'Date is required'
  }
  if (payload.notes && String(payload.notes).length > 255) {
    errors.notes = 'Notes must be at most 255 characters'
  }
  if (!PAYMENT_METHODS.includes(payload.paymentMethod)) {
    errors.paymentMethod = 'Payment method is required'
  }
  return { errors, title, amount }
}

export function validateCategoryRequest(payload = {}) {
  const errors = {}
  const name = typeof payload.categoryName === 'string' ? payload.categoryName.trim() : ''
  if (!name) errors.categoryName = 'Name is required'
  else if (name.length > 100) errors.categoryName = 'Name must be at most 100 characters'
  if (!TRANSACTION_TYPES.includes(payload.type)) errors.type = 'Type is required'
  if (payload.description && String(payload.description).length > 255) {
    errors.description = 'Description must be at most 255 characters'
  }
  return { errors, name }
}

export function validateBudgetRequest(payload = {}) {
  const errors = {}
  const amount = Number(payload.limitAmount)
  if (payload.limitAmount === '' || payload.limitAmount === null || payload.limitAmount === undefined) {
    errors.limitAmount = 'Limit is required'
  } else if (!Number.isFinite(amount)) {
    errors.limitAmount = 'Enter a valid number'
  } else if (amount <= 0) {
    errors.limitAmount = 'Limit must be greater than 0'
  }

  const month = Number(payload.month)
  if (!Number.isInteger(month) || month < 1 || month > 12) errors.month = 'Month is required'

  const year = Number(payload.year)
  if (!Number.isInteger(year) || year < 1900) errors.year = 'Year is required'

  if (!payload.categoryId) errors.categoryId = 'Category is required'
  return { errors, amount, month, year }
}

export function validateGoalRequest(payload = {}) {
  const errors = {}
  const name = typeof payload.goalName === 'string' ? payload.goalName.trim() : ''
  if (!name) errors.goalName = 'Goal name is required'
  else if (name.length > 150) errors.goalName = 'Name must be at most 150 characters'

  const target = Number(payload.targetAmount)
  if (payload.targetAmount === '' || payload.targetAmount === null || payload.targetAmount === undefined) {
    errors.targetAmount = 'Target amount is required'
  } else if (!Number.isFinite(target)) {
    errors.targetAmount = 'Enter a valid number'
  } else if (target <= 0) {
    errors.targetAmount = 'Target must be greater than 0'
  }

  let current = 0
  if (payload.currentAmount !== '' && payload.currentAmount !== null && payload.currentAmount !== undefined) {
    current = Number(payload.currentAmount)
    if (!Number.isFinite(current)) errors.currentAmount = 'Enter a valid number'
    else if (current < 0) errors.currentAmount = 'Current amount cannot be negative'
  }

  if (!payload.targetDate || !DATE_PATTERN.test(String(payload.targetDate))) {
    errors.targetDate = 'Target date is required'
  }
  return { errors, name, target, current }
}

export function validateGoalProgress(amountToAdd) {
  const value = Number(amountToAdd)
  if (amountToAdd === '' || amountToAdd === null || amountToAdd === undefined || !Number.isFinite(value)) {
    return { errors: { amountToAdd: 'Enter an amount to add' }, value: 0 }
  }
  if (value < 0) {
    return { errors: { amountToAdd: 'Amount cannot be negative' }, value }
  }
  return { errors: {}, value }
}

export function validGoalStatus(value) {
  return GOAL_STATUSES.includes(value)
}

export { hasErrors }
