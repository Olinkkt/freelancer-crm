import type { Page } from '@playwright/test'
import { expect, reloadWhenSaved, test } from './helpers'

async function addClient(page: Page, email: string) {
  await page.getByRole('button', { name: /^(New|Add) client/ }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/name/i).first().fill('Jan Novak')
  await dialog.getByLabel(/email/i).fill(email)
  await dialog.locator('button[type=submit]').click()
  await expect(dialog).toBeHidden()
}

test('a deal goes to the client picked, when two share a name', async ({ page }) => {
  await page.goto('/#/clients')
  await addClient(page, 'jan1@a.com')
  await addClient(page, 'jan2@b.com')

  await page.goto('/#/deals')
  await expect(page.getByRole('heading', { name: 'Deals', level: 1 })).toBeVisible()

  for (const email of ['jan1@a.com', 'jan2@b.com']) {
    await page.keyboard.press('n')
    const dialog = page.getByRole('dialog', { name: 'New deal' })
    await dialog.getByLabel('Title').fill(`For ${email}`)
    await dialog.getByRole('combobox', { name: 'Client' }).fill('Jan Novak')
    await page.keyboard.press('Escape') // only the list
    await dialog.getByRole('button', { name: 'Add deal' }).click()
    await expect(dialog.getByRole('alert')).toContainText('2 clients named "Jan Novak"')

    await dialog.getByRole('combobox', { name: 'Client' }).click()
    await dialog.getByRole('option', { name: email }).click()
    await expect(dialog.getByText(email)).toBeVisible()
    await dialog.getByRole('button', { name: 'Add deal' }).click()
    await expect(dialog).toBeHidden()
  }

  // From the client's own row, where nothing has to be picked
  await page.goto('/#/clients')
  const row = page.locator('.deals-list-row', { hasText: 'jan2@b.com' })
  await row.getByRole('button', { name: 'More options for Jan Novak' }).click()
  await page.getByRole('menuitem', { name: 'Create deal for client' }).click()
  const dialog = page.getByRole('dialog', { name: 'New deal' })
  await dialog.getByLabel('Title').fill('From the row')
  await dialog.getByRole('button', { name: 'Add deal' }).click()
  await expect(dialog).toBeHidden()

  await reloadWhenSaved(page)
  const { deals } = await (await page.request.get('/api/backup')).json()
  for (const email of ['jan1@a.com', 'jan2@b.com']) {
    expect(deals.find((d: { title: string }) => d.title === `For ${email}`).contactEmail).toBe(email)
  }
  expect(deals.find((d: { title: string }) => d.title === 'From the row').contactEmail).toBe('jan2@b.com')

  // Moving it to the other one changes nothing but the client
  await page.goto('/#/deals')
  await page.getByRole('button', { name: 'Open From the row' }).click()
  await page.getByRole('button', { name: 'Change', exact: true }).click()
  const edit = page.getByRole('dialog', { name: 'Edit deal' })
  await edit.getByRole('combobox', { name: 'Client' }).click()
  await edit.getByRole('option', { name: 'jan1@a.com' }).click()
  await edit.getByRole('button', { name: 'Save changes' }).click()
  await expect(edit).toBeHidden()
  const after = await (await page.request.get('/api/backup')).json()
  expect(after.deals.find((d: { title: string }) => d.title === 'From the row').contactEmail).toBe('jan1@a.com')
})
