import axios from 'axios'

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080/api/v1'

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
})

export function extractErrorMessage(error) {
  const data = error?.response?.data
  if (data) {
    if (data.fieldErrors && typeof data.fieldErrors === 'object') {
      const messages = Object.values(data.fieldErrors).filter(Boolean)
      if (messages.length > 0) {
        return messages.join(', ')
      }
    }
    if (data.message) {
      return data.message
    }
  }
  if (error?.code === 'ERR_NETWORK') {
    return 'Unable to reach the server. Please make sure the backend is running.'
  }
  return error?.message || 'Something went wrong. Please try again.'
}

export function extractFieldErrors(error) {
  const data = error?.response?.data
  if (data?.fieldErrors && typeof data.fieldErrors === 'object') {
    return data.fieldErrors
  }
  return {}
}
