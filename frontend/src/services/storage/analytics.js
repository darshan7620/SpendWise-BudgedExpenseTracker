/**
 * Date, rounding and aggregation helpers that reproduce the Java services.
 *
 * All dates are stored as ISO calendar dates (YYYY-MM-DD), which sort
 * lexicographically, and all money values are plain numbers rounded to two
 * decimals. Nothing here touches storage or the DOM.
 */

export const TRANSACTION_TYPES = ['INCOME', 'EXPENSE']
export const PAYMENT_METHODS = ['CASH', 'UPI', 'CARD', 'BANK_TRANSFER', 'OTHER']
export const GOAL_STATUSES = ['IN_PROGRESS', 'COMPLETED', 'CANCELLED']

export function roundHalfUp(value, digits = 2) {
  const number = Number(value)
  if (!Number.isFinite(number)) return 0
  const factor = 10 ** digits
  return Math.round((number + Number.EPSILON) * factor) / factor
}

export function round2(value) {
  return roundHalfUp(value, 2)
}

export function localTodayISO() {
  const now = new Date()
  const offset = now.getTimezoneOffset()
  const local = new Date(now.getTime() - offset * 60 * 1000)
  return local.toISOString().slice(0, 10)
}

export function localDateTimeISO() {
  const now = new Date()
  const offset = now.getTimezoneOffset()
  const local = new Date(now.getTime() - offset * 60 * 1000)
  return local.toISOString().slice(0, 23)
}

export function yearMonthLabel(year, month) {
  return `${year}-${String(month).padStart(2, '0')}`
}

export function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate()
}

export function monthPeriod(year, month) {
  return {
    year,
    month,
    startDate: `${yearMonthLabel(year, month)}-01`,
    endDate: `${yearMonthLabel(year, month)}-${String(daysInMonth(year, month)).padStart(2, '0')}`,
  }
}

export function yearPeriod(year) {
  return { year, month: null, startDate: `${year}-01-01`, endDate: `${year}-12-31` }
}

/** Mirrors ReportPeriod.resolve: no args = current month, month absent = year. */
export function resolvePeriod(year, month) {
  const today = new Date()
  if ((year === null || year === undefined) && (month === null || month === undefined)) {
    return monthPeriod(today.getFullYear(), today.getMonth() + 1)
  }
  const resolvedYear = year ?? today.getFullYear()
  if (month === null || month === undefined) {
    return yearPeriod(resolvedYear)
  }
  return monthPeriod(resolvedYear, month)
}

export function inPeriod(transactionDate, period) {
  return transactionDate >= period.startDate && transactionDate <= period.endDate
}

export function sumByType(transactions, type) {
  return round2(
    transactions
      .filter((transaction) => transaction.type === type)
      .reduce((total, transaction) => total + Number(transaction.amount || 0), 0),
  )
}

export function countByType(transactions, type) {
  return transactions.filter((transaction) => transaction.type === type).length
}

export function percentage(part, total) {
  if (!total) return 0
  return round2(roundHalfUp((part / total) * 100, 2))
}

export function toMonthlyTrend(year, month, transactions) {
  const income = sumByType(transactions, 'INCOME')
  const expenses = sumByType(transactions, 'EXPENSE')
  return {
    year,
    month,
    label: yearMonthLabel(year, month),
    totalIncome: income,
    totalExpenses: expenses,
    balance: round2(income - expenses),
    transactionCount: transactions.length,
  }
}

/**
 * Category breakdown, matching TransactionAnalytics.breakdown:
 * group by category, default name "Uncategorized", sort by amount desc then name.
 */
export function categoryBreakdown(transactions, type, categoryNameById = {}) {
  const filtered = transactions.filter((transaction) => transaction.type === type)
  const total = filtered.reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0)

  const groups = new Map()
  for (const transaction of filtered) {
    const categoryId = transaction.categoryId ?? null
    const key = categoryId === null ? '__uncategorized__' : categoryId
    const categoryName =
      categoryId === null ? 'Uncategorized' : categoryNameById[categoryId] || 'Uncategorized'
    const current = groups.get(key) || { categoryId, categoryName, totalAmount: 0, transactionCount: 0 }
    current.totalAmount = round2(current.totalAmount + Number(transaction.amount || 0))
    current.transactionCount += 1
    // Use the latest known name in case a category was renamed.
    current.categoryName = categoryName
    groups.set(key, current)
  }

  return Array.from(groups.values())
    .map((item) => ({
      categoryId: item.categoryId,
      categoryName: item.categoryName,
      totalAmount: round2(item.totalAmount),
      transactionCount: item.transactionCount,
      percentage: percentage(item.totalAmount, total),
    }))
    .sort((a, b) => {
      if (b.totalAmount !== a.totalAmount) return b.totalAmount - a.totalAmount
      return String(a.categoryName || '').localeCompare(String(b.categoryName || ''), 'en', {
        sensitivity: 'base',
      })
    })
}

export function compareValues(a, b) {
  if (a === b) return 0
  if (a === null || a === undefined) return -1
  if (b === null || b === undefined) return 1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), 'en', { numeric: true, sensitivity: 'base' })
}

/** Parses "field,asc|desc" sort parameters. */
export function applySort(rows, sort) {
  const text = Array.isArray(sort) ? sort[0] : sort
  if (!text) return rows
  const [field, direction = 'asc'] = String(text).split(',')
  const multiplier = direction.toLowerCase() === 'desc' ? -1 : 1
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const result = compareValues(a.row[field], b.row[field])
      return result === 0 ? a.index - b.index : result * multiplier
    })
    .map((entry) => entry.row)
}

/** Page envelope used by the existing list pages. */
export function pageOf(rows, page = 0, size = 20) {
  const currentPage = Math.max(0, Number(page) || 0)
  const pageSize = Math.max(1, Number(size) || 20)
  const totalElements = rows.length
  const totalPages = Math.ceil(totalElements / pageSize)
  const start = currentPage * pageSize
  const content = rows.slice(start, start + pageSize)
  return {
    content,
    totalElements,
    totalPages,
    number: currentPage,
    size: pageSize,
    numberOfElements: content.length,
    first: currentPage === 0,
    last: totalPages === 0 ? true : currentPage >= totalPages - 1,
    empty: content.length === 0,
  }
}
