import { readFile } from 'node:fs/promises'
import { createDeal, expect, test } from './helpers'

test('a downloaded backup brings a deleted deal back', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept())
  await createDeal(page, 'Precious project')

  await page.goto('/#/settings')
  await page.getByRole('tab', { name: 'Data' }).click()
  const downloading = page.waitForEvent('download')
  await page.getByRole('link', { name: 'Download backup' }).click()
  const backup = await readFile(await (await downloading).path())

  await page.goto('/#/deals')
  await page.getByRole('button', { name: 'Options for Precious project' }).click()
  await page.getByRole('menuitem', { name: 'Delete deal' }).click()
  await expect(page.getByText('Deal deleted')).toBeVisible()

  await page.goto('/#/settings')
  await page.getByRole('tab', { name: 'Data' }).click()
  await page.getByLabel('Restore').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backup })
  await expect(page.getByText(/Workspace restored\. The data it replaced is in backups\/e2e-before-restore-/)).toBeVisible()

  await page.goto('/#/deals')
  await expect(page.getByRole('button', { name: 'Open Precious project' })).toBeVisible()
})

test('a file that is not a backup changes nothing', async ({ page }) => {
  page.on('dialog', (dialog) => dialog.accept())
  await createDeal(page, 'Untouched project')
  await page.goto('/#/settings')
  await page.getByRole('tab', { name: 'Data' }).click()
  await page.getByLabel('Restore').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('hello') })
  await expect(page.getByText('This file is not a JSON backup.')).toBeVisible()
  await page.goto('/#/deals')
  await expect(page.getByRole('button', { name: 'Open Untouched project' })).toBeVisible()
})
