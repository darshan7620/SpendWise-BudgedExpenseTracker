import { ensureInitialized } from './storageManager.js'
import {
  categoryBreakdown,
  countByType,
  inPeriod,
  resolvePeriod,
  round2,
  sumByType,
  toMonthlyTrend,
  yearMonthLabel,
} from './analytics.js'

function transactionsFor(state, period) {
  return state.transactions.filter((transaction) => inPeriod(transaction.transactionDate, period))
}

function categoryNames(state) {
  return Object.fromEntries(
    state.categories.map((category) => [category.categoryId, category.categoryName]),
  )
}

function shiftMonth(year, month, delta) {
  const index = year * 12 + (month - 1) + delta
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

export const dashboardApi = {
  summary(params = {}) {
    const state = ensureInitialized()
    const period = resolvePeriod(params.year, params.month)
    const transactions = transactionsFor(state, period)
    const income = sumByType(transactions, 'INCOME')
    const expenses = sumByType(transactions, 'EXPENSE')

    return {
      year: period.year,
      month: period.month,
      startDate: period.startDate,
      endDate: period.endDate,
      totalIncome: income,
      totalExpenses: expenses,
      balance: round2(income - expenses),
      transactionCount: transactions.length,
      incomeCount: countByType(transactions, 'INCOME'),
      expenseCount: countByType(transactions, 'EXPENSE'),
    }
  },

  monthlyTrends(months = 6) {
    const state = ensureInitialized()
    const count = Math.min(24, Math.max(1, Number(months) || 6))
    const today = new Date()
    const end = { year: today.getFullYear(), month: today.getMonth() + 1 }
    const start = shiftMonth(end.year, end.month, -(count - 1))

    const grouped = new Map()
    for (const transaction of state.transactions) {
      const year = Number(transaction.transactionDate.slice(0, 4))
      const month = Number(transaction.transactionDate.slice(5, 7))
      const label = yearMonthLabel(year, month)
      const list = grouped.get(label) || []
      list.push(transaction)
      grouped.set(label, list)
    }

    const trends = []
    let cursor = start
    for (let index = 0; index < count; index += 1) {
      const label = yearMonthLabel(cursor.year, cursor.month)
      trends.push(toMonthlyTrend(cursor.year, cursor.month, grouped.get(label) || []))
      cursor = shiftMonth(cursor.year, cursor.month, 1)
    }
    return trends
  },

  categoryBreakdown(params = {}) {
    const state = ensureInitialized()
    const type = params.type || 'EXPENSE'
    const period = resolvePeriod(params.year, params.month)
    const transactions = transactionsFor(state, period)
    const categories = categoryBreakdown(transactions, type, categoryNames(state))

    return {
      type,
      year: period.year,
      month: period.month,
      startDate: period.startDate,
      endDate: period.endDate,
      totalAmount: sumByType(transactions, type),
      categories,
    }
  },
}
