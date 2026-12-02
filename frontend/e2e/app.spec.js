import { test, expect } from '@playwright/test'

test('dashboard is directly accessible without login', async ({ page }) => {
  await page.goto('/dashboard')
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
})

test('unknown route renders the not-found page', async ({ page }) => {
  await page.goto('/definitely-not-a-real-page')
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
})

test('all financial screens are directly accessible', async ({ page }) => {
  for (const [path, heading] of [
    ['/transactions', 'Transactions'],
    ['/categories', 'Categories'],
    ['/budgets', 'Budgets'],
    ['/goals', 'Savings Goals'],
    ['/reports', 'Reports'],
  ]) {
    await page.goto(path)
    await expect(page).toHaveURL(new RegExp(`${path}$`))
    await expect(page.getByRole('heading', { name: heading })).toBeVisible()
  }
})

test('create a category and a transaction without signing in', async ({ page }) => {
  const name = `E2E Category ${Date.now()}`
  const title = `E2E Transaction ${Date.now()}`

  await page.goto('/categories')
  await page.getByRole('button', { name: 'Add category' }).first().click()
  await page.fill('#cat-name', name)
  await page.getByRole('button', { name: 'Save category' }).click()
  await expect(page.getByText(name)).toBeVisible()

  await page.goto('/transactions')
  await page.getByRole('button', { name: 'Add transaction' }).first().click()
  await page.fill('#tx-title', title)
  await page.fill('#tx-amount', '120')
  await page.getByRole('button', { name: 'Save transaction' }).click()
  await expect(page.getByText(title)).toBeVisible()
})
