import { expect, test as base, type Page } from '@playwright/test'

/** Fails a test when the browser logs an error, which includes anything the Content-Security-Policy blocks */
export const test = base.extend<{ noErrors: void }>({
  noErrors: [
    async ({ page }, use) => {
      const errors: string[] = []
      page.on('pageerror', (err) => errors.push(err.message))
      page.on('console', (msg) => msg.type() === 'error' && errors.push(msg.text()))
      await use()
      expect(errors, 'errors in the browser').toEqual([])
    },
    { auto: true },
  ],
})

export { expect }

/** Adds a deal with the N shortcut and leaves the page on its detail */
export async function createDeal(page: Page, title: string) {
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
export async function reloadWhenSaved(page: Page) {
  await page.waitForLoadState('networkidle')
  await page.reload()
}
