/**
 * Default data, copied from the Java DevDataSeeder and LocalUserProviderImpl.
 *
 * Predefined categories keep fixed UUIDs so that exporting and re-importing
 * data does not create duplicates. They are owned by nobody (ownerId null),
 * which makes them read-only in the UI, exactly like the shared categories
 * the backend seeded.
 */

export const STORAGE_SCHEMA_VERSION = 1
export const STORAGE_KEY = 'spendwise:data:v1'

export const LOCAL_USER = Object.freeze({
  userId: '00000000-0000-4000-8000-000000000001',
  fullName: 'Local User',
  email: 'local@spendwise.local',
})

const PREDEFINED_DEFINITIONS = [
  ['Groceries', 'EXPENSE', 'Food and household supplies'],
  ['Rent', 'EXPENSE', 'Housing rent'],
  ['Utilities', 'EXPENSE', 'Electricity, water and internet'],
  ['Transport', 'EXPENSE', 'Fuel, tickets and commuting'],
  ['Dining', 'EXPENSE', 'Restaurants and takeaway'],
  ['Health', 'EXPENSE', 'Medical and wellness'],
  ['Entertainment', 'EXPENSE', 'Leisure and subscriptions'],
  ['Shopping', 'EXPENSE', 'General purchases'],
  ['Education', 'EXPENSE', 'Books, courses and fees'],
  ['Other Expense', 'EXPENSE', 'Miscellaneous expenses'],
  ['Salary', 'INCOME', 'Employment income'],
  ['Freelance', 'INCOME', 'Contract work'],
  ['Business', 'INCOME', 'Business income'],
  ['Investments', 'INCOME', 'Investment returns'],
  ['Gifts', 'INCOME', 'Gifts received'],
  ['Other Income', 'INCOME', 'Miscellaneous income'],
]

export const PREDEFINED_CATEGORIES = Object.freeze(
  PREDEFINED_DEFINITIONS.map(([name, type, description], index) => ({
    categoryId: `11111111-1111-4111-8111-${String(index + 1).padStart(12, '0')}`,
    categoryName: name,
    type,
    description,
    ownerId: null,
    isPredefined: true,
  })),
)

export function predefinedKey(name, type) {
  return `${String(name).trim().toLowerCase()}|${type}`
}

export function buildDefaultState(now = new Date()) {
  const createdAt = now.toISOString()
  return {
    version: STORAGE_SCHEMA_VERSION,
    user: { ...LOCAL_USER, createdAt },
    transactions: [],
    categories: PREDEFINED_CATEGORIES.map((category) => ({ ...category, createdAt })),
    budgets: [],
    savingsGoals: [],
  }
}
