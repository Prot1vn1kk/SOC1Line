import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'
import type { LessonTasks } from '../../src/engine/schema'

test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false })

const tasks = JSON.parse(readFileSync('content/00-start/04-processes/tasks.json', 'utf8')) as LessonTasks

test('урок на компьютере: меню, клавиши, две колонки, копирование команды', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/')
  const menu = page.getByRole('navigation', { name: 'Разделы курса' })
  await menu.getByRole('link', { name: 'Процессы и службы' }).click()
  await expect(page.getByRole('navigation', { name: 'Содержание урока' })).toBeVisible()
  await page.getByRole('button', { name: 'Кто кого запустил' }).click()
  await expect(page.getByRole('heading', { name: 'Кто кого запустил' })).toBeInViewport()

  // С клавиатуры: Enter открывает вопросы, цифра отвечает на видимый вопрос.
  await page.locator('h1').click()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Вопросы' })).toBeVisible()
  for (const [i, q] of tasks.quiz.entries()) {
    const card = page.getByRole('region', { name: `Вопрос ${i + 1} из ${tasks.quiz.length}` })
    const options = await card.locator('.option span').allTextContents()
    const key = String(options.indexOf(q.options[q.answer]!.text) + 1)
    await page.keyboard.press(key)
    // Если вопрос был за краем экрана, первое нажатие только показывает его.
    if ((await card.getAttribute('data-open')) === 'true') await page.keyboard.press(key)
    await expect(card).toContainText('Верно.')
  }
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Практика' })).toBeVisible()

  // Слова слева, описания справа.
  const term = (await page.locator('.board .chip').first().boundingBox())!
  const description = (await page.locator('.board .option').first().boundingBox())!
  expect(description.x).toBeGreaterThan(term.x + term.width)

  // Шаг «Linux» открываем напрямую: практику целиком проходит другой тест.
  await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('soc1line.progress')!)
    p.lessons['00-start/04-processes'].step = 3
    localStorage.setItem('soc1line.progress', JSON.stringify(p))
  })
  await page.reload()
  await page.getByRole('button', { name: 'Скопировать команду ps -p 1' }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('ps -p 1 -o pid,ppid,user,comm')

  // Цифры в поле ответа — обычный текст, а не выбор варианта.
  await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('soc1line.progress')!)
    p.lessons['00-start/04-processes'].step = 4
    localStorage.setItem('soc1line.progress', JSON.stringify(p))
  })
  await page.reload()
  await page.locator('#note').pressSequentially('PID 1')
  await expect(page.locator('#note')).toHaveValue('PID 1')
})

for (const width of [768, 1080, 1440, 1920]) {
  test(`ширина ${width}: ничего не вылезает вбок`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 })
    for (const path of ['/', '/#/lesson/00-start/03-files', '/#/test/00-start', '/#/review', '/#/commands', '/#/progress', '/#/interview', '/#/interview/mock', '/#/terms', '/#/shift', '/#/siem', '/#/siem/mail']) {
      await page.goto(path)
      await expect(page.locator('h1')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0)
    }
  })
}
