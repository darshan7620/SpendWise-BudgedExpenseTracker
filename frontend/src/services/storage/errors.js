/**
 * Error type used by the browser-storage repositories.
 *
 * It carries an optional field-error map so the existing error rendering and
 * field-error wiring keep working unchanged.
 */
export class StorageError extends Error {
  constructor(message, fieldErrors = null) {
    super(message)
    this.name = 'StorageError'
    this.fieldErrors = fieldErrors || null
  }
}

export function validationError(fieldErrors) {
  return new StorageError('Validation failed', fieldErrors)
}

export function extractErrorMessage(error) {
  if (!error) return ''
  const fieldErrors = error.fieldErrors
  if (fieldErrors && typeof fieldErrors === 'object') {
    const messages = Object.values(fieldErrors).filter(Boolean)
    if (messages.length > 0) {
      return messages.join(', ')
    }
  }
  if (error.message) return error.message
  return 'Something went wrong. Please try again.'
}

export function extractFieldErrors(error) {
  if (error && error.fieldErrors && typeof error.fieldErrors === 'object') {
    return error.fieldErrors
  }
  return {}
}
