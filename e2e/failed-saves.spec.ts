// Not the shared `test`: going offline logs network errors, which that one refuses
import { expect, test, type Page } from '@playwright/test'
import { createDeal, reloadWhenSaved } from './helpers'

const card = (page: Page, title: string) => page.locator('.board-card-body', { hasText: title })

async function addCard(page: Page, title: string) {
  await page.locator('.board-add').first().click()
  await page.getByLabel('New card in To do').fill(title)
  await page.keyboard.press('Enter')
}

test('notes that could not be saved are still there, and saved once the server answers', async ({ page, context }) => {
  await createDeal(page, 'Offline notes')
  const dialog = page.getByRole('dialog', { name: 'Notes · Offline notes' })

  await context.setOffline(true)
  await page.getByRole('button', { name: 'Open notes' }).click()
  await dialog.getByRole('textbox').fill('Typed on a train')
  await expect(dialog.getByText(/^Not saved yet/)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  await page.getByRole('button', { name: 'Open notes' }).click()
  await expect(dialog.getByText('Typed on a train')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()

  // Closed, and still saved when the connection is back
  await context.setOffline(false)
  await expect(page.locator('.notes-md').getByText('Typed on a train')).toBeVisible()
  await reloadWhenSaved(page)
  await expect(page.locator('.notes-md').getByText('Typed on a train')).toBeVisible()
})

test('closing notes before the autosave runs does not lose them offline', async ({ page, context }) => {
  await createDeal(page, 'Quick close')
  const dialog = page.getByRole('dialog', { name: 'Notes · Quick close' })
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Open notes' }).click()
  await dialog.getByRole('textbox').fill('Closed at once')
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Open notes' }).click()
  await expect(dialog.getByText('Closed at once')).toBeVisible()
  await context.setOffline(false)
  await expect(dialog.getByText('Saved', { exact: true })).toBeVisible()
})

test('a new card and a task description survive a failed save', async ({ page, context }) => {
  await createDeal(page, 'Offline tasks')
  const saved = page.waitForResponse((res) => res.request().method() === 'POST')
  await addCard(page, 'Homepage')
  await (await saved).finished()
  await expect(card(page, 'Homepage')).toBeVisible()

  await context.setOffline(true)
  await addCard(page, 'Contact form')
  await expect(page.getByText(/The server did not answer/)).toBeVisible()
  await expect(card(page, 'Contact form')).toHaveCount(0)
  await expect(page.getByLabel('New card in To do')).toHaveValue('Contact form')
  await expect(page.getByLabel('New card in To do')).toBeFocused()
  await page.getByLabel('New card in To do').press('Escape')

  await card(page, 'Homepage').click()
  const dialog = page.getByRole('dialog', { name: 'Edit task' })
  await dialog.getByRole('button', { name: /Add a more detailed description/ }).click()
  await dialog.getByLabel('Description').fill('Hero with a photo')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText(/The server did not answer/)).toHaveCount(2)
  await expect(dialog.getByLabel('Description')).toHaveValue('Hero with a photo')

  // Closing asks, and "no" keeps the text
  const asked = page.waitForEvent('dialog').then(async (d) => {
    await d.dismiss()
    return d.message()
  })
  await page.keyboard.press('Escape')
  expect(await asked).toContain('could not be saved')
  await expect(dialog.getByLabel('Description')).toHaveValue('Hero with a photo')

  await context.setOffline(false)
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog.locator('.task-desc-view')).toHaveText('Hero with a photo')
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
})

test('the profile form asks before it throws edits away', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Profile & preferences' })
  await dialog.getByLabel('Role').fill('Half-typed role')
  page.once('dialog', (d) => d.dismiss())
  await page.keyboard.press('Escape')
  await expect(dialog.getByLabel('Role')).toHaveValue('Half-typed role')
  page.once('dialog', (d) => d.accept())
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
})
