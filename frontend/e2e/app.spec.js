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
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible()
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

test('data persists after a full page reload', async ({ page }) => {
  const title = `E2E Persist ${Date.now()}`

  await page.goto('/transactions')
  await page.getByRole('button', { name: 'Add transaction' }).first().click()
  await page.fill('#tx-title', title)
  await page.fill('#tx-amount', '42')
  await page.getByRole('button', { name: 'Save transaction' }).click()
  await expect(page.getByText(title)).toBeVisible()

  await page.reload()
  await expect(page.getByText(title)).toBeVisible()
})

test('updates other tabs through the storage event', async ({ context }) => {
  const name = `E2E CrossTab ${Date.now()}`
  const first = await context.newPage()
  const second = await context.newPage()

  await first.goto('/categories')
  await second.goto('/categories')

  await first.getByRole('button', { name: 'Add category' }).first().click()
  await first.fill('#cat-name', name)
  await first.getByRole('button', { name: 'Save category' }).click()
  await expect(first.getByText(name)).toBeVisible()

  await expect(second.getByText(name)).toBeVisible()
})

test('renders every screen without console or page errors', async ({ page }) => {
  const errors = []
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('pageerror', (error) => errors.push(error.message))

  for (const path of ['/dashboard', '/transactions', '/categories', '/budgets', '/goals', '/reports']) {
    await page.goto(path)
    await expect(page.locator('main')).toBeVisible()
  }

  expect(errors).toEqual([])
})

test('makes no backend or REST API requests', async ({ page }) => {
  const backendRequests = []
  page.on('request', (request) => {
    const url = request.url()
    if (/localhost:8080|127\.0\.0\.1:8080|\/api\/v1/.test(url)) {
      backendRequests.push(url)
    }
  })

  for (const path of ['/dashboard', '/transactions', '/categories', '/budgets', '/goals', '/reports']) {
    await page.goto(path)
  }

  expect(backendRequests).toEqual([])
})
