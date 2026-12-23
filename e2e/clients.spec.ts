import { expect, reloadWhenSaved, test } from './helpers'

test('a client can be added, edited and deleted', async ({ page }) => {
  await page.goto('/#/clients')
  await page.getByRole('button', { name: 'Add client' }).first().click()
  const add = page.getByRole('dialog')
  await add.getByLabel(/name/i).first().fill('Nora Bright')
  await add.getByLabel(/email/i).fill('nora@example.com')
  await page.keyboard.press('Control+Enter')
  await expect(add).toBeHidden()
  await reloadWhenSaved(page)

  const options = page.getByRole('button', { name: 'More options for Nora Bright' })
  await options.click()
  await page.getByRole('menuitem', { name: 'Edit client' }).click()
  const edit = page.getByRole('dialog')
  await edit.getByLabel(/name/i).first().fill('Nora Stone')
  await page.keyboard.press('Control+Enter')
  await expect(edit).toBeHidden()
  await reloadWhenSaved(page)

  page.on('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'More options for Nora Stone' }).click()
  await page.getByRole('menuitem', { name: 'Delete client' }).click()
  await expect(page.getByRole('button', { name: 'View Nora Stone' })).toBeHidden()
  await reloadWhenSaved(page)

  await expect(page.getByRole('heading', { name: 'Clients', level: 1 })).toBeVisible()
  await expect(page.getByRole('button', { name: 'View Nora Stone' })).toBeHidden()
})
