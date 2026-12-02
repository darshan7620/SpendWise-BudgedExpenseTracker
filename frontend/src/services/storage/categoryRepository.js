import { StorageError, validationError } from './errors.js'
import { ensureInitialized, mutateState } from './storageManager.js'
import { newId } from './ids.js'
import { applySort, localDateTimeISO, pageOf } from './analytics.js'
import { validateCategoryRequest } from './requestValidation.js'

function toResponse(category) {
  return {
    categoryId: category.categoryId,
    categoryName: category.categoryName,
    type: category.type,
    description: category.description ?? null,
    ownerId: category.ownerId ?? null,
    isPredefined: category.ownerId === null,
  }
}

function sameIdentity(category, name, type, ownerId) {
  return (
    category.ownerId === ownerId &&
    category.type === type &&
    category.categoryName.toLowerCase() === name.toLowerCase()
  )
}

function normaliseRequest(payload, validation) {
  return {
    categoryName: validation.name,
    type: payload.type,
    description:
      typeof payload.description === 'string' && payload.description.trim()
        ? payload.description.trim()
        : null,
  }
}

export const categoriesApi = {
  list(params = {}) {
    const state = ensureInitialized()
    const { page = 0, size = 20, sort = 'categoryName,asc' } = params
    const rows = applySort(state.categories.map(toResponse), sort)
    return pageOf(rows, page, size)
  },

  get(id) {
    const state = ensureInitialized()
    const found = state.categories.find((category) => category.categoryId === id)
    if (!found) throw new StorageError('Category not found')
    return toResponse(found)
  },

  create(payload) {
    const validation = validateCategoryRequest(payload)
    if (Object.keys(validation.errors).length > 0) throw validationError(validation.errors)

    return mutateState((state) => {
      const request = normaliseRequest(payload, validation)
      const duplicate = state.categories.some((category) =>
        sameIdentity(category, request.categoryName, request.type, state.user.userId),
      )
      if (duplicate) throw new StorageError('Category already exists')

      const category = {
        categoryId: newId(),
        ...request,
        ownerId: state.user.userId,
        createdAt: localDateTimeISO(),
      }
      state.categories.push(category)
      return toResponse(category)
    })
  },

  update(id, payload) {
    const validation = validateCategoryRequest(payload)
    if (Object.keys(validation.errors).length > 0) throw validationError(validation.errors)

    return mutateState((state) => {
      const category = state.categories.find((row) => row.categoryId === id)
      if (!category) throw new StorageError('Category not found')
      if (category.ownerId === null) {
        throw new StorageError('Predefined categories cannot be modified')
      }

      const request = normaliseRequest(payload, validation)
      const duplicate = state.categories.some(
        (row) =>
          row.categoryId !== id &&
          sameIdentity(row, request.categoryName, request.type, category.ownerId),
      )
      if (duplicate) throw new StorageError('Category already exists')

      Object.assign(category, request)
      return toResponse(category)
    })
  },

  remove(id) {
    mutateState((state) => {
      const index = state.categories.findIndex((row) => row.categoryId === id)
      if (index === -1) throw new StorageError('Category not found')
      const category = state.categories[index]
      if (category.ownerId === null) {
        throw new StorageError('Predefined categories cannot be deleted')
      }
      const referenced = state.transactions.some(
        (transaction) => transaction.categoryId === category.categoryId,
      )
      if (referenced) throw new StorageError('Category is referenced by transactions')
      state.categories.splice(index, 1)
      return null
    })
    return null
  },
}
