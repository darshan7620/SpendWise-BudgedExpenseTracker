import { StorageError, validationError } from './errors.js'
import { ensureInitialized, mutateState } from './storageManager.js'
import { newId } from './ids.js'
import { applySort, localDateTimeISO, pageOf, round2 } from './analytics.js'
import { validateTransactionRequest } from './requestValidation.js'

function toResponse(transaction) {
  return {
    transactionId: transaction.transactionId,
    title: transaction.title,
    amount: transaction.amount,
    type: transaction.type,
    transactionDate: transaction.transactionDate,
    notes: transaction.notes ?? null,
    paymentMethod: transaction.paymentMethod,
    userId: transaction.userId,
    categoryId: transaction.categoryId ?? null,
    createdAt: transaction.createdAt,
  }
}

function findCategory(state, categoryId) {
  return state.categories.find((category) => category.categoryId === categoryId)
}

function normaliseRequest(payload, validation) {
  return {
    title: validation.title,
    amount: round2(validation.amount),
    type: payload.type,
    transactionDate: payload.transactionDate,
    notes:
      typeof payload.notes === 'string' && payload.notes.trim() ? payload.notes.trim() : null,
    paymentMethod: payload.paymentMethod,
    categoryId: payload.categoryId ? String(payload.categoryId) : null,
  }
}

function checkCategory(state, request) {
  if (!request.categoryId) return
  const category = findCategory(state, request.categoryId)
  if (!category) throw new StorageError('Category not found')
  if (category.type !== request.type) {
    throw new StorageError('Category type does not match transaction type')
  }
}

export const transactionsApi = {
  list(params = {}) {
    const state = ensureInitialized()
    const {
      page = 0,
      size = 20,
      sort = 'transactionDate,desc',
      type,
      categoryId,
      startDate,
      endDate,
      title,
    } = params

    if (startDate && endDate && startDate > endDate) {
      throw new StorageError('Start date cannot be after end date')
    }

    const needle = title && title.trim() ? title.trim().toLowerCase() : ''
    let rows = state.transactions
    if (type) rows = rows.filter((transaction) => transaction.type === type)
    if (categoryId) {
      const wanted = String(categoryId)
      rows = rows.filter((transaction) => String(transaction.categoryId) === wanted)
    }
    if (startDate) rows = rows.filter((transaction) => transaction.transactionDate >= startDate)
    if (endDate) rows = rows.filter((transaction) => transaction.transactionDate <= endDate)
    if (needle) {
      rows = rows.filter((transaction) => transaction.title.toLowerCase().includes(needle))
    }

    return pageOf(applySort(rows.map(toResponse), sort), page, size)
  },

  get(id) {
    const state = ensureInitialized()
    const found = state.transactions.find((transaction) => transaction.transactionId === id)
    if (!found) throw new StorageError('Transaction not found')
    return toResponse(found)
  },

  create(payload) {
    const validation = validateTransactionRequest(payload)
    if (Object.keys(validation.errors).length > 0) throw validationError(validation.errors)

    return mutateState((state) => {
      const request = normaliseRequest(payload, validation)
      checkCategory(state, request)
      const transaction = {
        transactionId: newId(),
        ...request,
        userId: state.user.userId,
        createdAt: localDateTimeISO(),
      }
      state.transactions.push(transaction)
      return toResponse(transaction)
    })
  },

  update(id, payload) {
    const validation = validateTransactionRequest(payload)
    if (Object.keys(validation.errors).length > 0) throw validationError(validation.errors)

    return mutateState((state) => {
      const transaction = state.transactions.find((row) => row.transactionId === id)
      if (!transaction) throw new StorageError('Transaction not found')
      const request = normaliseRequest(payload, validation)
      checkCategory(state, request)
      Object.assign(transaction, request)
      return toResponse(transaction)
    })
  },

  remove(id) {
    mutateState((state) => {
      const index = state.transactions.findIndex((row) => row.transactionId === id)
      if (index === -1) throw new StorageError('Transaction not found')
      state.transactions.splice(index, 1)
      return null
    })
    return null
  },
}
