import { expect, test } from './helpers'

// The same server under a name that is not this computer, as another device would open it
test.use({ launchOptions: { args: ['--host-resolver-rules=MAP crm.test localhost'] } })

const NETWORK = 'http://crm.test:3200/'

test('warns about a missing passcode only when opened over a network', async ({ page }) => {
  const warning = page.getByRole('region', { name: 'Security warning' })
  const heading = page.getByRole('heading', { level: 1 })
  await page.goto('/')
  await expect(heading).toBeVisible()
  await expect(warning).toBeHidden()

  await page.goto(NETWORK)
  await expect(warning).toBeVisible()
  await warning.getByRole('button', { name: 'Set passcode' }).click()
  await expect(page.getByRole('dialog').getByLabel(/^New passcode/)).toBeFocused()
  await page.keyboard.press('Escape')

  await warning.getByRole('button', { name: 'Hide' }).click()
  await expect(warning).toBeHidden()
  await page.reload()
  await expect(heading).toBeVisible()
  await expect(warning).toBeHidden()
})
