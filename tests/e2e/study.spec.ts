import { expect, test, type Page } from '@playwright/test'
import { FIRST, seed } from './seed'

const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('soc1line.progress')!))

test('главная: новичку приветствие, ученику план на сегодня', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).not.toContainText('Сегодня')
  await page.close()

  const mine = await context.newPage()
  await seed(mine)
  await mine.goto('/')
  await expect(mine.getByRole('heading', { level: 1 })).toHaveText(/^Сегодня: \d+ мин$/)
  await mine.getByRole('link', { name: /Операционная система и программы.*Вы остановились на шаге «Linux»/ }).first().click()
  await expect(mine).toHaveURL(/lesson\/00-start\/02-os/)
})

test('слабое место: повторение ведёт к карточкам и поднимает оценку', async ({ page }) => {
  await seed(page)
  await page.goto('/#/progress')
  const weak = page.getByRole('region', { name: 'Слабые места' })
  await expect(weak.getByRole('listitem').first()).toContainText('верно 1 из 4 последних ответов')
  await weak.getByRole('link', { name: /Повторить/ }).first().click()
  await expect(page).toHaveURL(/review\/00-start\/01-computer/)
  await expect(page.locator('.option').first()).toBeVisible()
  const card = await page.locator('main').textContent()
  await page.locator('.option').first().click()
  await page.locator('[data-next]').click()
  await expect(page.locator('main')).not.toHaveText(card!)
  expect((await saved(page)).skills[FIRST]).toHaveLength(5)
})

test('поиск: косая черта, стрелки и переход в нужный раздел урока', async ({ page }) => {
  await seed(page)
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.keyboard.press('/')
  const box = page.getByRole('dialog').locator('input')
  await expect(box).toBeFocused()
  await box.pressSequentially('чего siem не может')
  const hit = page.getByRole('dialog').getByRole('link', { name: /Чего SIEM не может/ })
  await expect(hit).toBeVisible()
  await hit.click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(page.getByRole('heading', { name: 'Чего SIEM не может' })).toBeInViewport()

  await page.getByRole('button', { name: 'Поиск по курсу' }).click()
  await page.getByRole('dialog').locator('input').fill('grep -v')
  await expect(page.getByRole('dialog').getByRole('link').first()).toContainText('grep -v')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/commands\?lesson=/)
  await expect(page.locator('.cmd.found')).toBeInViewport()
  // Чтение раздела из поиска не считается прохождением урока.
  expect((await saved(page)).lessons['04-soc/01-siem']).toBeUndefined()
})

test('термин в тексте показывает определение и ведёт в урок', async ({ page }) => {
  await seed(page)
  await page.goto('/#/lesson/04-soc/02-triage?section=0')
  await page.getByRole('button', { name: 'Алерт' }).first().click()
  const card = page.locator('.term-card:popover-open')
  await expect(card).toContainText('сработало правило')
  const box = (await card.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(360)
  await card.getByRole('link').click()
  await expect(page).toHaveURL(/00-start\/06-soc/)
  await expect(card).toBeHidden()

  await page.goto('/#/terms')
  await page.getByLabel('Найти термин').fill('маяк')
  await expect(page.locator('.glossary')).toContainText('beacon')
})
