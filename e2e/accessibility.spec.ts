import type { Page } from '@playwright/test'
import { createDeal, expect, test } from './helpers'

/** Controls inside other controls, and controls without a name: screen readers can't present either */
const problems = (page: Page) =>
  page.evaluate(() => {
    const control = 'button, a[href], input, select, textarea, [role="button"], [role="tab"]'
    const found: string[] = []
    for (const el of document.querySelectorAll<HTMLElement>(control)) {
      const outer = el.parentElement?.closest('button, a[href], [role="button"], [role="tab"]')
      if (outer) found.push(`nested: ${el.outerHTML.slice(0, 120)}`)
      const labels = (el as HTMLInputElement).labels
      const name = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby') || el.textContent?.trim() || el.title
      if (!name && !labels?.length) found.push(`no name: ${el.outerHTML.slice(0, 120)}`)
    }
    return found
  })

test('controls are named and never nested', async ({ page }) => {
  await createDeal(page, 'Inclusive site')
  await page.getByRole('button', { name: 'Move to Qualified' }).click()
  expect(await problems(page)).toEqual([])
  for (const view of ['Home', 'Clients', 'Deals', 'Settings']) {
    await page.goto(view === 'Home' ? '/' : `/#/${view.toLowerCase()}`)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    expect(await problems(page), view).toEqual([])
  }
})

test('a deal opens with the keyboard alone', async ({ page }) => {
  await createDeal(page, 'Keyboard site')
  await page.goto('/#/deals')
  const row = page.getByRole('button', { name: 'Open Keyboard site' })
  await expect(row).toBeVisible()
  await page.keyboard.press('j')
  await expect(page.locator('[data-nav-row]').first()).toBeFocused()
  await row.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Keyboard site', level: 1 })).toBeVisible()
})

test('a mouse click anywhere on a row opens it', async ({ page }) => {
  await createDeal(page, 'Clickable site')
  await page.goto('/#/deals')
  const row = page.locator('.deals-list-row', { hasText: 'Clickable site' })
  await row.getByText('$25,000').click()
  await expect(page.getByRole('heading', { name: 'Clickable site', level: 1 })).toBeVisible()
})

test('arrow keys move between tabs', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByRole('tab', { name: 'Profile' }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Shortcuts' })).toBeFocused()
  await expect(page.getByRole('tabpanel', { name: 'Shortcuts' })).toBeVisible()
  await page.keyboard.press('End')
  await expect(page.getByRole('tab', { name: 'Invoicer' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Profile' })).toBeFocused()
})

test('a task description is edited through its button', async ({ page }) => {
  await createDeal(page, 'Board site')
  // The board belongs to the project, which starts once the contract is signed
  for (const stage of ['Qualified', 'Proposal', 'Closed']) await page.getByRole('button', { name: `Move to ${stage}` }).click()
  await page.getByRole('button', { name: 'Add card' }).first().click()
  await page.getByRole('textbox', { name: 'New card in To do' }).fill('Homepage')
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Homepage', exact: true }).click()

  const dialog = page.getByRole('dialog', { name: 'Edit task' })
  await dialog.getByRole('button', { name: /Add a more detailed description/ }).click()
  await dialog.getByLabel('Description').fill('- [ ] hero with a [link](https://example.com)')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog.getByRole('checkbox', { name: 'hero with a link' })).toBeVisible()
  expect(await problems(page)).toEqual([])
  await dialog.getByRole('button', { name: 'Edit description' }).click()
  await expect(dialog.getByRole('textbox', { name: 'Description' })).toBeFocused()
})
