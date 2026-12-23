import { expect, test, type Page } from '@playwright/test'

// Each test makes its own deal, so they don't depend on each other

let errors: string[] = []

test.beforeEach(({ page }) => {
  errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))
})

test.afterEach(() => {
  expect(errors, 'errors in the browser').toEqual([])
})

/** Adds a deal with the N shortcut and leaves the page on its detail */
async function createDeal(page: Page, title: string) {
  await page.goto('/#/deals')
  await expect(page.getByRole('heading', { name: 'Deals', level: 1 })).toBeVisible()
  await page.keyboard.press('n')

  const dialog = page.getByRole('dialog', { name: 'New deal' })
  await dialog.getByLabel('Title').fill(title)
  await dialog.getByRole('combobox', { name: 'Client' }).fill(`${title} client`)
  await dialog.getByLabel(/^Value/).fill('25k')
  await dialog.getByRole('button', { name: 'Add deal' }).click()
  await expect(dialog).toBeHidden()

  await page.goto('/#/deals')
  await page.getByRole('button', { name: `Open ${title}` }).click()
  await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible()
}

/**
 * Changes show before the server confirms them, so a test reloads only after the
 * requests it started are done.
 */
async function reloadWhenSaved(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.reload()
}

test('a new deal is saved with its client and value', async ({ page }) => {
  await createDeal(page, 'Bakery website')
  await reloadWhenSaved(page)

  await expect(page.getByRole('heading', { name: 'Bakery website', level: 1 })).toBeVisible()
  await expect(page.getByText('Bakery website client · $25,000')).toBeVisible()
})

test('editing a deal is saved', async ({ page }) => {
  await createDeal(page, 'Portfolio site')

  await page.getByRole('button', { name: 'Change' }).click()
  const dialog = page.getByRole('dialog', { name: 'Edit deal' })
  await dialog.getByLabel('Title').fill('Portfolio redesign')
  await dialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(dialog).toBeHidden()
  await reloadWhenSaved(page)

  await expect(page.getByRole('heading', { name: 'Portfolio redesign', level: 1 })).toBeVisible()
})

test('moving a deal to the next stage is saved', async ({ page }) => {
  await createDeal(page, 'Booking system')

  await page.getByRole('button', { name: 'Move to Qualified' }).click()
  await expect(page.getByRole('button', { name: 'Move to Proposal' })).toBeVisible()
  await reloadWhenSaved(page)

  await expect(page.getByRole('button', { name: 'Move to Proposal' })).toBeVisible()
})

test('notes save while typing', async ({ page }) => {
  await createDeal(page, 'Brand refresh')

  await page.getByRole('button', { name: 'Open notes' }).click()
  const dialog = page.getByRole('dialog', { name: 'Notes · Brand refresh' })
  await dialog.getByRole('textbox').fill('Wants a warm look')
  await expect(dialog.getByText('Saved', { exact: true })).toBeVisible()
  await reloadWhenSaved(page)

  await expect(page.getByText('Wants a warm look')).toBeVisible()
})

test('an invoice can be added and marked paid', async ({ page }) => {
  await createDeal(page, 'Landing page')
  // Invoices belong to the project, which starts once the contract is signed
  for (const stage of ['Qualified', 'Proposal', 'Closed']) {
    await page.getByRole('button', { name: `Move to ${stage}` }).click()
  }

  const invoices = page.getByRole('region', { name: 'Invoices' })
  await invoices.getByRole('button', { name: 'Add invoice' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add invoice' })
  await dialog.getByLabel(/^Amount/).fill('12500')
  await dialog.getByRole('button', { name: 'Add invoice' }).click()
  await expect(dialog).toBeHidden()

  await invoices.getByRole('button', { name: 'Mark paid' }).click()
  await expect(invoices.getByText('$12,500 of $25,000 paid')).toBeVisible()
  await reloadWhenSaved(page)

  await expect(invoices.getByText('$12,500 of $25,000 paid')).toBeVisible()
})
