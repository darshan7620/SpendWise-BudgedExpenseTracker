import { StorageError } from './errors.js'
import { newId } from './ids.js'
import { validateStateShape, parseBackupEnvelope } from './schema.js'
import {
  STORAGE_KEY,
  STORAGE_SCHEMA_VERSION,
  buildDefaultState,
  PREDEFINED_CATEGORIES,
  predefinedKey,
  LOCAL_USER,
} from './seedData.js'

/**
 * The single owner of the versioned localStorage document.
 *
 * Every repository reads and writes through this module, so seeding,
 * corruption handling, quota handling and cross-tab notifications live in one
 * place. Nothing here knows about React or about the shape of a page.
 */

let storageWarning = null
const listeners = new Set()
let storageListenerAttached = false

function getStorage() {
  try {
    const storage = globalThis.localStorage
    if (!storage) return null
    return storage
  } catch {
    return null
  }
}

function requireStorage() {
  const storage = getStorage()
  if (!storage) {
    throw new StorageError(
      'Browser storage is unavailable. Disable private browsing or allow site data, then reload.',
    )
  }
  return storage
}

function notify(event = { type: 'local' }) {
  for (const listener of listeners) {
    try {
      listener(event)
    } catch {
      // A broken subscriber must not break storage writes.
    }
  }
}

function attachExternalListener() {
  if (storageListenerAttached) return
  const target = globalThis
  if (typeof target.addEventListener !== 'function') return
  target.addEventListener('storage', (event) => {
    // key === null means another tab cleared storage entirely.
    if (event.key === STORAGE_KEY || event.key === null) {
      notify({ type: 'external' })
    }
  })
  storageListenerAttached = true
}

export function subscribeStorage(listener) {
  attachExternalListener()
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function quarantine(raw, reason) {
  const storage = getStorage()
  if (storage) {
    try {
      storage.setItem(`${STORAGE_KEY}:quarantine:${Date.now()}`, raw)
    } catch {
      // Quarantine is best-effort; the original key is left untouched below.
    }
  }
  storageWarning =
    `Saved data could not be read (${reason}). It has been kept in a quarantine key instead of being deleted. ` +
    'Export or restore a backup from Backup & restore, then reload.'
}

function persist(state) {
  const storage = requireStorage()
  const problems = validateStateShape(state)
  if (problems.length > 0) {
    throw new StorageError(`The data was not saved because it is invalid: ${problems[0]}`)
  }
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state))
  } catch (error) {
    const name = error && error.name
    if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') {
      throw new StorageError(
        'Browser storage is full. Delete some records or export a backup, then try again.',
      )
    }
    throw new StorageError(
      'Browser storage could not be written. Disable private browsing or allow site data, then reload.',
    )
  }
  notify({ type: 'local' })
}

function readState() {
  const storage = requireStorage()
  let raw
  try {
    raw = storage.getItem(STORAGE_KEY)
  } catch {
    throw new StorageError(
      'Browser storage could not be read. Disable private browsing or allow site data, then reload.',
    )
  }

  if (raw === null) {
    const fresh = buildDefaultState()
    persist(fresh)
    return fresh
  }

  let parsed
  try {
    parsed = JSON.parse(raw)
  } catch {
    quarantine(raw, 'invalid JSON')
    const fresh = buildDefaultState()
    persist(fresh)
    return fresh
  }

  const problems = validateStateShape(parsed)
  if (problems.length > 0) {
    quarantine(raw, problems[0])
    const fresh = buildDefaultState()
    persist(fresh)
    return fresh
  }

  if (parsed.version === undefined) parsed.version = STORAGE_SCHEMA_VERSION
  return parsed
}

function ensureUser(state) {
  if (!state.user) {
    state.user = { ...LOCAL_USER, createdAt: new Date().toISOString() }
    return true
  }
  return false
}

/** Adds any missing predefined category; never updates or removes existing ones. */
function ensurePredefinedCategories(state) {
  let changed = false
  const existing = new Set(
    state.categories
      .filter((category) => category.ownerId === null)
      .map((category) => predefinedKey(category.categoryName, category.type)),
  )
  const usedIds = new Set(state.categories.map((category) => category.categoryId))
  const createdAt = new Date().toISOString()

  for (const category of PREDEFINED_CATEGORIES) {
    if (existing.has(predefinedKey(category.categoryName, category.type))) continue
    const categoryId = usedIds.has(category.categoryId) ? newId() : category.categoryId
    state.categories.push({
      categoryId,
      categoryName: category.categoryName,
      type: category.type,
      description: category.description,
      ownerId: null,
      isPredefined: true,
      createdAt,
    })
    usedIds.add(categoryId)
    changed = true
  }
  return changed
}

/**
 * Reads the current state and guarantees the local user and the 16 predefined
 * categories exist. Writes only when something was actually missing.
 */
export function ensureInitialized() {
  const state = readState()
  let changed = ensureUser(state)
  if (ensurePredefinedCategories(state)) changed = true
  if (changed) persist(state)
  return state
}

/**
 * Read-modify-write helper. It re-reads storage every time so that changes
 * made in another tab are not overwritten by a stale in-memory copy.
 */
export function mutateState(mutator) {
  const state = ensureInitialized()
  const result = mutator(state)
  persist(state)
  return result
}

export function readStateSnapshot() {
  return ensureInitialized()
}

export function getLocalUser(state) {
  return state.user
}

export function getStorageWarning() {
  return storageWarning
}

export function dismissStorageWarning() {
  storageWarning = null
  notify({ type: 'local' })
}

export function getStorageSummary() {
  const state = ensureInitialized()
  return {
    transactions: state.transactions.length,
    categories: state.categories.length,
    budgets: state.budgets.length,
    savingsGoals: state.savingsGoals.length,
  }
}

export function exportBackup() {
  const state = ensureInitialized()
  return JSON.stringify(
    {
      app: 'SpendWise',
      storageVersion: STORAGE_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      data: state,
    },
    null,
    2,
  )
}

function countsOf(state) {
  return {
    transactions: state.transactions.length,
    categories: state.categories.length,
    budgets: state.budgets.length,
    savingsGoals: state.savingsGoals.length,
  }
}

/** Parses and validates a backup without touching stored data. */
export function inspectBackup(text) {
  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    throw new StorageError('The selected file is not valid JSON.')
  }
  try {
    const state = parseBackupEnvelope(payload)
    return {
      exportedAt: payload.exportedAt || null,
      counts: countsOf(state),
    }
  } catch (error) {
    throw new StorageError(error.message)
  }
}

/**
 * Replaces the stored document with a validated backup. The UI must ask for
 * confirmation first; this function never merges and never runs unrequested.
 */
export function importBackup(text) {
  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    throw new StorageError('The selected file is not valid JSON.')
  }

  let imported
  try {
    imported = parseBackupEnvelope(payload)
  } catch (error) {
    throw new StorageError(error.message)
  }

  // Deep clone so the parsed object cannot be mutated after persistence.
  const next = JSON.parse(JSON.stringify(imported))
  next.version = STORAGE_SCHEMA_VERSION
  ensureUser(next)
  ensurePredefinedCategories(next)

  storageWarning = null
  persist(next)
  return countsOf(next)
}

export { STORAGE_KEY, STORAGE_SCHEMA_VERSION }
