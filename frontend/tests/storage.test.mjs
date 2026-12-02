import assert from 'node:assert/strict'
import test from 'node:test'

import {
  STORAGE_KEY,
  ensureInitialized,
  exportBackup,
  getStorageSummary,
  getStorageWarning,
  importBackup,
  inspectBackup,
  dismissStorageWarning,
  readStateSnapshot,
} from '../src/services/storage/storageManager.js'
import { transactionsApi } from '../src/services/storage/transactionRepository.js'
import { categoriesApi } from '../src/services/storage/categoryRepository.js'
import { budgetsApi } from '../src/services/storage/budgetRepository.js'
import { goalsApi } from '../src/services/storage/goalRepository.js'
import { dashboardApi } from '../src/services/storage/dashboardService.js'
import { reportsApi } from '../src/services/storage/reportService.js'
import { StorageError } from '../src/services/storage/errors.js'

class FakeStorage {
  constructor(entries = {}) {
    this.map = new Map(Object.entries(entries))
    this.failWrites = false
  }

  get length() {
    return this.map.size
  }

  key(index) {
    return Array.from(this.map.keys())[index] ?? null
  }

  getItem(key) {
    return this.map.has(key) ? this.map.get(key) : null
  }

  setItem(key, value) {
    if (this.failWrites) {
      const error = new Error('Quota exceeded')
      error.name = 'QuotaExceededError'
      throw error
    }
    this.map.set(key, String(value))
  }

  removeItem(key) {
    this.map.delete(key)
  }

  clear() {
    this.map.clear()
  }
}

function installStorage(entries) {
  const storage = new FakeStorage(entries)
  globalThis.localStorage = storage
  dismissStorageWarning()
  return storage
}

function categoriesOfType(type) {
  return categoriesApi.list({ size: 1000 }).content.filter((category) => category.type === type)
}

test('seeds exactly the predefined categories once and uses UUID strings', () => {
  installStorage()
  const state = ensureInitialized()

  assert.equal(state.categories.length, 16)
  assert.equal(getStorageSummary().categories, 16)
  assert.equal(new Set(state.categories.map((category) => category.categoryId)).size, 16)
  for (const category of state.categories) {
    assert.equal(typeof category.categoryId, 'string')
    assert.equal(category.ownerId, null)
  }

  const listed = categoriesApi.list({ size: 1000 }).content
  assert.equal(listed.length, 16)
  assert.ok(listed.every((category) => category.isPredefined === true))

  const before = state.categories.map((category) => category.categoryId)
  const again = ensureInitialized()
  assert.deepEqual(
    again.categories.map((category) => category.categoryId),
    before,
  )
})

test('never overwrites existing transactions or categories when initializing', () => {
  installStorage()
  const expenseCategory = categoriesOfType('EXPENSE')[0]
  const transaction = transactionsApi.create({
    title: 'Existing purchase',
    amount: 12.5,
    type: 'EXPENSE',
    transactionDate: '2025-01-15',
    notes: null,
    paymentMethod: 'CASH',
    categoryId: expenseCategory.categoryId,
  })

  ensureInitialized()
  const snapshot = readStateSnapshot()
  assert.equal(snapshot.transactions.length, 1)
  assert.equal(snapshot.transactions[0].transactionId, transaction.transactionId)
})

test('transaction CRUD, string IDs, filtering, paging and validation', () => {
  installStorage()
  const expenseCategory = categoriesOfType('EXPENSE')[0]
  const incomeCategory = categoriesOfType('INCOME')[0]

  const first = transactionsApi.create({
    title: 'Coffee beans',
    amount: 250.5,
    type: 'EXPENSE',
    transactionDate: '2025-03-02',
    notes: '  weekly  ',
    paymentMethod: 'UPI',
    categoryId: expenseCategory.categoryId,
  })
  const second = transactionsApi.create({
    title: 'Salary March',
    amount: 5000,
    type: 'INCOME',
    transactionDate: '2025-03-05',
    notes: null,
    paymentMethod: 'BANK_TRANSFER',
    categoryId: incomeCategory.categoryId,
  })
  const third = transactionsApi.create({
    title: 'Bus ticket',
    amount: 30,
    type: 'EXPENSE',
    transactionDate: '2025-04-01',
    notes: null,
    paymentMethod: 'CASH',
    categoryId: null,
  })

  assert.equal(typeof first.transactionId, 'string')
  assert.equal(first.notes, 'weekly')
  assert.equal(first.categoryId, expenseCategory.categoryId)
  assert.equal(third.categoryId, null)

  const page = transactionsApi.list({ page: 0, size: 2, sort: 'transactionDate,desc' })
  assert.equal(page.totalElements, 3)
  assert.equal(page.totalPages, 2)
  assert.equal(page.number, 0)
  assert.deepEqual(
    page.content.map((row) => row.transactionId),
    [third.transactionId, second.transactionId],
  )

  const secondPage = transactionsApi.list({ page: 1, size: 2, sort: 'transactionDate,desc' })
  assert.deepEqual(
    secondPage.content.map((row) => row.transactionId),
    [first.transactionId],
  )

  const filtered = transactionsApi.list({
    type: 'EXPENSE',
    categoryId: expenseCategory.categoryId,
    title: 'COFFEE',
    startDate: '2025-03-01',
    endDate: '2025-03-31',
    sort: 'transactionDate,desc',
  })
  assert.equal(filtered.totalElements, 1)
  assert.equal(filtered.content[0].transactionId, first.transactionId)

  assert.throws(
    () =>
      transactionsApi.list({
        startDate: '2025-04-01',
        endDate: '2025-03-01',
      }),
    /Start date cannot be after end date/,
  )

  const updated = transactionsApi.update(first.transactionId, {
    title: 'Coffee beans updated',
    amount: 260,
    type: 'EXPENSE',
    transactionDate: '2025-03-02',
    notes: '',
    paymentMethod: 'CARD',
    categoryId: expenseCategory.categoryId,
  })
  assert.equal(updated.title, 'Coffee beans updated')
  assert.equal(updated.amount, 260)
  assert.equal(updated.notes, null)

  assert.throws(
    () =>
      transactionsApi.create({
        title: 'Mismatch',
        amount: 10,
        type: 'EXPENSE',
        transactionDate: '2025-03-06',
        paymentMethod: 'CASH',
        categoryId: incomeCategory.categoryId,
      }),
    /Category type does not match transaction type/,
  )

  const validation = (() => {
    try {
      transactionsApi.create({ title: '', amount: -1, type: 'EXPENSE' })
    } catch (error) {
      return error
    }
    return null
  })()
  assert.ok(validation instanceof StorageError)
  assert.equal(validation.fieldErrors.title, 'Title is required')
  assert.equal(validation.fieldErrors.amount, 'Amount must be greater than 0')

  transactionsApi.remove(second.transactionId)
  assert.equal(transactionsApi.list({ size: 100 }).totalElements, 2)
  assert.throws(() => transactionsApi.get(second.transactionId), /Transaction not found/)
})

test('predefined categories are read-only and custom category deletion is guarded', () => {
  installStorage()
  const predefined = categoriesOfType('EXPENSE')[0]

  assert.throws(
    () =>
      categoriesApi.update(predefined.categoryId, {
        categoryName: 'Changed',
        type: 'EXPENSE',
        description: null,
      }),
    /Predefined categories cannot be modified/,
  )
  assert.throws(() => categoriesApi.remove(predefined.categoryId), /Predefined categories cannot be deleted/)

  const custom = categoriesApi.create({
    categoryName: 'Hobbies',
    type: 'EXPENSE',
    description: 'Fun money',
  })
  assert.equal(typeof custom.categoryId, 'string')
  assert.equal(custom.isPredefined, false)

  assert.throws(
    () =>
      categoriesApi.create({
        categoryName: '  hobbies ',
        type: 'EXPENSE',
        description: null,
      }),
    /Category already exists/,
  )

  const transaction = transactionsApi.create({
    title: 'Model kit',
    amount: 500,
    type: 'EXPENSE',
    transactionDate: '2025-05-01',
    notes: null,
    paymentMethod: 'CARD',
    categoryId: custom.categoryId,
  })
  assert.throws(
    () => categoriesApi.remove(custom.categoryId),
    /Category is referenced by transactions/,
  )

  transactionsApi.remove(transaction.transactionId)
  categoriesApi.remove(custom.categoryId)
  assert.equal(categoriesApi.list({ size: 1000 }).totalElements, 16)
})

test('budgets compute spending, remaining amounts and warning thresholds', () => {
  installStorage()
  const category = categoriesOfType('EXPENSE')[0]

  const budget = budgetsApi.create({
    limitAmount: 1000,
    month: 5,
    year: 2025,
    categoryId: category.categoryId,
  })
  assert.equal(typeof budget.budgetId, 'string')
  assert.equal(budget.spentAmount, 0)
  assert.equal(budget.remainingAmount, 1000)
  assert.equal(budget.percentageUsed, 0)
  assert.equal(budget.warningStatus, 'NORMAL')

  transactionsApi.create({
    title: 'May expense',
    amount: 800,
    type: 'EXPENSE',
    transactionDate: '2025-05-10',
    notes: null,
    paymentMethod: 'CASH',
    categoryId: category.categoryId,
  })
  transactionsApi.create({
    title: 'April expense (ignored)',
    amount: 900,
    type: 'EXPENSE',
    transactionDate: '2025-04-10',
    notes: null,
    paymentMethod: 'CASH',
    categoryId: category.categoryId,
  })

  let listed = budgetsApi.list()
  assert.equal(listed.length, 1)
  assert.equal(listed[0].spentAmount, 800)
  assert.equal(listed[0].remainingAmount, 200)
  assert.equal(listed[0].percentageUsed, 80)
  assert.equal(listed[0].warningStatus, 'WARNING')

  transactionsApi.create({
    title: 'May expense 2',
    amount: 250,
    type: 'EXPENSE',
    transactionDate: '2025-05-11',
    notes: null,
    paymentMethod: 'CASH',
    categoryId: category.categoryId,
  })

  listed = budgetsApi.list()
  assert.equal(listed[0].spentAmount, 1050)
  assert.equal(listed[0].remainingAmount, 0)
  assert.equal(listed[0].percentageUsed, 105)
  assert.equal(listed[0].warningStatus, 'EXCEEDED')

  assert.throws(
    () =>
      budgetsApi.create({
        limitAmount: 500,
        month: 5,
        year: 2025,
        categoryId: category.categoryId,
      }),
    /Budget already exists/,
  )

  budgetsApi.remove(budget.budgetId)
  assert.equal(budgetsApi.list().length, 0)
})

test('savings goals clamp completed amounts and support progress updates', () => {
  installStorage()

  const goal = goalsApi.create({
    goalName: 'Emergency fund',
    targetAmount: 1000,
    currentAmount: 500,
    targetDate: '2025-12-31',
  })
  assert.equal(typeof goal.goalId, 'string')
  assert.equal(goal.progressPercentage, 50)
  assert.equal(goal.remainingAmount, 500)
  assert.equal(goal.status, 'IN_PROGRESS')

  const completed = goalsApi.updateProgress(goal.goalId, 600)
  assert.equal(completed.currentAmount, 1000)
  assert.equal(completed.progressPercentage, 100)
  assert.equal(completed.remainingAmount, 0)
  assert.equal(completed.status, 'COMPLETED')

  const overfilled = goalsApi.create({
    goalName: 'Already done',
    targetAmount: 1000,
    currentAmount: 1500,
    targetDate: '2025-12-31',
  })
  assert.equal(overfilled.currentAmount, 1000)
  assert.equal(overfilled.status, 'COMPLETED')

  const reset = goalsApi.update(goal.goalId, {
    goalName: 'Emergency fund',
    targetAmount: 1000,
    currentAmount: 250,
    targetDate: '2025-12-31',
  })
  assert.equal(reset.currentAmount, 250)
  assert.equal(reset.status, 'IN_PROGRESS')
  assert.equal(reset.progressPercentage, 25)

  goalsApi.remove(overfilled.goalId)
  assert.equal(goalsApi.list().length, 1)
})

test('reports and dashboard reproduce aggregates, sorting, percentages and zero-filled months', () => {
  installStorage()
  const groceries = categoriesOfType('EXPENSE').find((category) => category.categoryName === 'Groceries')
  const salary = categoriesOfType('INCOME').find((category) => category.categoryName === 'Salary')
  const freelance = categoriesOfType('INCOME').find((category) => category.categoryName === 'Freelance')

  transactionsApi.create({
    title: 'January salary',
    amount: 5000,
    type: 'INCOME',
    transactionDate: '2025-01-01',
    notes: null,
    paymentMethod: 'BANK_TRANSFER',
    categoryId: salary.categoryId,
  })
  transactionsApi.create({
    title: 'Groceries',
    amount: 200,
    type: 'EXPENSE',
    transactionDate: '2025-01-10',
    notes: null,
    paymentMethod: 'UPI',
    categoryId: groceries.categoryId,
  })
  transactionsApi.create({
    title: 'Misc',
    amount: 50,
    type: 'EXPENSE',
    transactionDate: '2025-01-12',
    notes: null,
    paymentMethod: 'CASH',
    categoryId: null,
  })
  transactionsApi.create({
    title: 'February freelance',
    amount: 1000,
    type: 'INCOME',
    transactionDate: '2025-02-03',
    notes: null,
    paymentMethod: 'UPI',
    categoryId: freelance.categoryId,
  })

  const monthly = reportsApi.monthly({ year: 2025, month: 1 })
  assert.equal(monthly.totalIncome, 5000)
  assert.equal(monthly.totalExpenses, 250)
  assert.equal(monthly.balance, 4750)
  assert.equal(monthly.transactionCount, 3)
  assert.equal(monthly.expenseByCategory.length, 2)
  assert.equal(monthly.expenseByCategory[0].categoryName, 'Groceries')
  assert.equal(monthly.expenseByCategory[0].totalAmount, 200)
  assert.equal(monthly.expenseByCategory[0].percentage, 80)
  assert.equal(monthly.expenseByCategory[1].categoryName, 'Uncategorized')
  assert.equal(monthly.expenseByCategory[1].percentage, 20)
  assert.equal(monthly.incomeByCategory.length, 1)
  assert.equal(monthly.incomeByCategory[0].categoryName, 'Salary')

  const yearly = reportsApi.yearly({ year: 2025 })
  assert.equal(yearly.totalIncome, 6000)
  assert.equal(yearly.totalExpenses, 250)
  assert.equal(yearly.balance, 5750)
  assert.equal(yearly.monthlyBreakdown.length, 12)
  assert.equal(yearly.monthlyBreakdown[0].label, '2025-01')
  assert.equal(yearly.monthlyBreakdown[0].transactionCount, 3)
  assert.equal(yearly.monthlyBreakdown[1].totalIncome, 1000)
  assert.equal(yearly.monthlyBreakdown[2].transactionCount, 0)
  assert.equal(yearly.monthlyBreakdown[2].totalIncome, 0)
  assert.equal(yearly.monthlyBreakdown[2].totalExpenses, 0)

  const summary = dashboardApi.summary({ year: 2025, month: 1 })
  assert.equal(summary.totalIncome, 5000)
  assert.equal(summary.totalExpenses, 250)
  assert.equal(summary.balance, 4750)
  assert.equal(summary.transactionCount, 3)
  assert.equal(summary.incomeCount, 1)
  assert.equal(summary.expenseCount, 2)

  const breakdown = dashboardApi.categoryBreakdown({ type: 'EXPENSE', year: 2025, month: 1 })
  assert.equal(breakdown.type, 'EXPENSE')
  assert.equal(breakdown.totalAmount, 250)
  assert.equal(breakdown.categories.length, 2)

  const now = new Date()
  const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  transactionsApi.create({
    title: 'Current month income',
    amount: 123,
    type: 'INCOME',
    transactionDate: `${currentMonth}-15`,
    notes: null,
    paymentMethod: 'CASH',
    categoryId: null,
  })
  const trends = dashboardApi.monthlyTrends(6)
  assert.equal(trends.length, 6)
  assert.equal(trends[5].year, now.getFullYear())
  assert.equal(trends[5].month, now.getMonth() + 1)
  assert.equal(trends[5].totalIncome, 123)
  assert.equal(trends[5].label, currentMonth)
})

test('export/import round-trips versioned backups and rejects invalid input safely', () => {
  installStorage()
  const category = categoriesOfType('EXPENSE')[0]
  transactionsApi.create({
    title: 'Backup me',
    amount: 99.5,
    type: 'EXPENSE',
    transactionDate: '2025-06-01',
    notes: null,
    paymentMethod: 'CARD',
    categoryId: category.categoryId,
  })

  const exported = exportBackup()
  const envelope = JSON.parse(exported)
  assert.equal(envelope.app, 'SpendWise')
  assert.equal(envelope.storageVersion, 1)
  assert.ok(envelope.exportedAt)
  assert.equal(envelope.data.transactions.length, 1)

  const inspected = inspectBackup(exported)
  assert.equal(inspected.counts.transactions, 1)

  const storage = globalThis.localStorage
  storage.clear()
  installStorage()
  ensureInitialized()
  transactionsApi.create({
    title: 'Temporary',
    amount: 1,
    type: 'EXPENSE',
    transactionDate: '2025-06-02',
    notes: null,
    paymentMethod: 'CASH',
    categoryId: category.categoryId,
  })

  const beforeInvalidImport = globalThis.localStorage.getItem(STORAGE_KEY)
  assert.throws(() => inspectBackup('{not json'), /not valid JSON/)
  assert.throws(
    () =>
      inspectBackup(
        JSON.stringify({ app: 'SpendWise', storageVersion: 2, data: envelope.data }),
      ),
    /Unsupported backup version/,
  )
  assert.throws(
    () =>
      inspectBackup(
        JSON.stringify({ app: 'SpendWise', storageVersion: 1, data: { version: 1 } }),
      ),
    /backup is invalid/,
  )
  assert.throws(
    () => importBackup(JSON.stringify({ app: 'SpendWise', storageVersion: 2, data: envelope.data })),
    /Unsupported backup version/,
  )
  assert.equal(globalThis.localStorage.getItem(STORAGE_KEY), beforeInvalidImport)

  const counts = importBackup(exported)
  assert.equal(counts.transactions, 1)
  const restored = readStateSnapshot()
  assert.equal(restored.transactions.length, 1)
  assert.equal(restored.transactions[0].title, 'Backup me')
  assert.equal(restored.categories.length, 16)
})

test('corrupt saved JSON is quarantined and surfaced instead of silently discarded', () => {
  installStorage({ [STORAGE_KEY]: '{ this is not json' })
  const state = ensureInitialized()

  assert.equal(state.categories.length, 16)
  assert.equal(state.transactions.length, 0)
  assert.match(getStorageWarning(), /could not be read/)
  assert.ok(
    Array.from(globalThis.localStorage.map.keys()).some((key) =>
      key.startsWith(`${STORAGE_KEY}:quarantine:`),
    ),
  )
})

test('quota failures are reported and do not partially replace stored data', () => {
  installStorage()
  const category = categoriesOfType('EXPENSE')[0]
  const before = readStateSnapshot()

  globalThis.localStorage.failWrites = true
  assert.throws(
    () =>
      transactionsApi.create({
        title: 'Will not fit',
        amount: 1,
        type: 'EXPENSE',
        transactionDate: '2025-07-01',
        notes: null,
        paymentMethod: 'CASH',
        categoryId: category.categoryId,
      }),
    /storage is full/,
  )
  assert.equal(readStateSnapshot().transactions.length, before.transactions.length)
})
