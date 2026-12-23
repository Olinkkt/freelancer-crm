import { createDeal, expect, test } from './helpers'

test('on a phone the first deal shows without scrolling', async ({ page }) => {
  await createDeal(page, 'Pocket site')
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('/#/deals')
  const row = page.locator('.deals-list-row').first()
  await expect(row).toBeVisible()
  const box = (await row.boundingBox())!
  // The bottom navigation covers the last 58px
  expect(box.y + box.height).toBeLessThan(667 - 58)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
})
