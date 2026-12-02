import { ensureInitialized } from './storageManager.js'
import {
  categoryBreakdown,
  inPeriod,
  monthPeriod,
  round2,
  sumByType,
  toMonthlyTrend,
  yearPeriod,
} from './analytics.js'

function transactionsFor(state, period) {
  return state.transactions.filter((transaction) => inPeriod(transaction.transactionDate, period))
}

function categoryNames(state) {
  return Object.fromEntries(
    state.categories.map((category) => [category.categoryId, category.categoryName]),
  )
}

export const reportsApi = {
  monthly(params = {}) {
    const state = ensureInitialized()
    const today = new Date()
    const year = params.year ?? today.getFullYear()
    const month = params.month ?? today.getMonth() + 1
    const period = monthPeriod(year, month)
    const transactions = transactionsFor(state, period)
    const income = sumByType(transactions, 'INCOME')
    const expenses = sumByType(transactions, 'EXPENSE')
    const names = categoryNames(state)

    return {
      year,
      month,
      startDate: period.startDate,
      endDate: period.endDate,
      totalIncome: income,
      totalExpenses: expenses,
      balance: round2(income - expenses),
      transactionCount: transactions.length,
      expenseByCategory: categoryBreakdown(transactions, 'EXPENSE', names),
      incomeByCategory: categoryBreakdown(transactions, 'INCOME', names),
    }
  },

  yearly(params = {}) {
    const state = ensureInitialized()
    const year = params.year ?? new Date().getFullYear()
    const period = yearPeriod(year)
    const transactions = transactionsFor(state, period)
    const income = sumByType(transactions, 'INCOME')
    const expenses = sumByType(transactions, 'EXPENSE')

    const grouped = new Map()
    for (const transaction of transactions) {
      const month = Number(transaction.transactionDate.slice(5, 7))
      const list = grouped.get(month) || []
      list.push(transaction)
      grouped.set(month, list)
    }

    const monthlyBreakdown = []
    for (let month = 1; month <= 12; month += 1) {
      monthlyBreakdown.push(toMonthlyTrend(year, month, grouped.get(month) || []))
    }

    const names = categoryNames(state)
    return {
      year,
      startDate: period.startDate,
      endDate: period.endDate,
      totalIncome: income,
      totalExpenses: expenses,
      balance: round2(income - expenses),
      transactionCount: transactions.length,
      monthlyBreakdown,
      expenseByCategory: categoryBreakdown(transactions, 'EXPENSE', names),
      incomeByCategory: categoryBreakdown(transactions, 'INCOME', names),
    }
  },
}
