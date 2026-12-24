import { expect, test } from '@playwright/test'

test('the setup wizard claims an empty workspace', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Your full name').fill('Test Operator')
  await page.getByLabel('Work email').fill('operator@example.com')
  const start = page.getByRole('button', { name: 'Get started' })

  await page.getByLabel('Set passcode').fill('1234')
  await page.getByLabel('Confirm passcode').fill('1234')
  await start.click()
  await expect(page.getByText('Use at least 8 characters for the passcode.')).toBeVisible()

  // Going without one takes a second yes
  await page.getByLabel('Set passcode').fill('')
  await page.getByLabel('Confirm passcode').fill('')
  page.once('dialog', (d) => d.dismiss())
  await start.click()
  await expect(start).toBeEnabled()
  page.once('dialog', (d) => d.accept())
  await start.click()

  await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening), Test/ })).toBeVisible()
})
