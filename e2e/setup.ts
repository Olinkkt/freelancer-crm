import { expect, test } from '@playwright/test'

test('the setup wizard claims an empty workspace', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Your full name').fill('Test Operator')
  await page.getByLabel('Work email').fill('operator@example.com')
  await page.getByRole('button', { name: 'Get started' }).click()

  await expect(page.getByRole('heading', { name: /Good (morning|afternoon|evening), Test/ })).toBeVisible()
})
