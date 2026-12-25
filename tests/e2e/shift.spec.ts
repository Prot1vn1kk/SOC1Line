import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { InterviewQuestion } from '../../src/engine/interview'
import type { Shift, ShiftAlert } from '../../src/engine/shift'

const shifts = JSON.parse(readFileSync('content/shift.json', 'utf8')) as Shift[]
const questions = JSON.parse(readFileSync('content/interview.json', 'utf8')) as InterviewQuestion[]
const VERDICT = { real: 'Настоящая угроза', expected: 'Ожидаемое действие', false: 'Ложное срабатывание' }
const SHOTS = process.env.SHOTS

async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
}
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return
  await page.waitForTimeout(250)
  await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true })
}

async function open(page: Page) {
  await page.goto('/')
  await page.evaluate(() => {
    const tests = Object.fromEntries(
      ['00-start', '01-net', '02-theory', '03-attacks'].map((m) => [m, { pass: 1, draft: {}, finished: false, best: null, skipped: true }]),
    )
    localStorage.setItem('soc1line.progress', JSON.stringify({ version: 1, lessons: {}, skills: {}, tests, review: {}, days: {} }))
  })
  await page.reload()
}

async function solve(page: Page, a: ShiftAlert, right = true) {
  await page.locator('.alert-row', { hasText: a.id }).click()
  const card = page.getByRole('region', { name: 'Решение' })
  const wrong = Object.entries(VERDICT).find(([k]) => k !== a.verdict.answer)![1]
  const picks = [
    right ? VERDICT[a.verdict.answer] : wrong,
    a.evidence[right ? 0 : 1]!.text,
    a.action[right ? 0 : 1]!.text,
    a.escalate.answer === right ? 'Да, передать' : 'Нет, закрою алерт',
  ]
  for (const [i, text] of picks.entries()) {
    await card.locator('.option', { hasText: text }).click()
    await card.getByRole('button', { name: i < 3 ? 'Дальше' : 'Отправить решение' }).click()
  }
  await expect(page.locator('.big-score')).toHaveText(`${right ? 4 : 0} из 4`)
  await noSideScroll(page)
}

test('три смены проходятся на 360 px, очки и звание сохраняются', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await open(page)
  await page.getByRole('link', { name: /Смена аналитика/ }).click()
  await expect(page.getByText('Новичок')).toBeVisible()
  await expect(page.getByText('откроется после предыдущей')).toHaveCount(2)
  await noSideScroll(page)
  for (const [n, s] of shifts.entries()) {
    await page.goto(`/#/shift/${s.id}`)
    await expect(page.getByRole('heading', { name: s.title })).toBeVisible()
    await noSideScroll(page)
    await page.getByRole('button', { name: 'Начать смену' }).click()
    if (n === 0) await shot(page, 'm-queue')
    const order = [...s.alerts].sort((a, b) => Number(b.id === s.first.alert) - Number(a.id === s.first.alert))
    for (const [i, a] of order.entries()) {
      await solve(page, a)
      if (n === 0 && i === 0) {
        await shot(page, 'm-review')
        // Перезагрузка посреди смены: ответ на месте, повторно решать не нужно.
        await page.reload()
        await expect(page.locator('.alert-row', { hasText: a.id })).toContainText('4 из 4')
      } else await page.getByRole('button', { name: i === 3 ? 'Итоги смены' : 'К очереди' }).click()
    }
    await expect(page.getByRole('heading', { name: 'Смена сдана' })).toBeVisible()
    await expect(page.locator('.big-score')).toHaveText('17 из 17')
    await noSideScroll(page)
    if (n === 0) await shot(page, 'm-end')
  }
  await page.goto('/#/shift')
  await expect(page.getByText('Начальник смены')).toBeVisible()
  expect(errors).toEqual([])
})

test('смена: терминал, подсказка, ошибки и повторное прохождение', async ({ page }) => {
  await open(page)
  const s = shifts[0]!
  await page.goto(`/#/shift/${s.id}`)
  await page.getByRole('button', { name: 'Начать смену' }).click()
  const a = s.alerts.find((x) => x.id !== s.first.alert)!
  await page.locator('.alert-row', { hasText: a.id }).click()
  await noSideScroll(page)
  await shot(page, 'm-work')
  await page.getByRole('button', { name: 'Подсказать команду' }).click()
  await expect(page.locator('.shift-hint code').first()).toHaveText(a.look[0]!.command)
  const terminal = page.getByLabel('Команда', { exact: true })
  await terminal.fill(a.look[0]!.command)
  await terminal.press('Enter')
  await expect(page.locator('.terminal')).toContainText(a.look[0]!.shows)
  await noSideScroll(page)
  await page.getByRole('button', { name: 'Очередь' }).click()
  await solve(page, a, false)
  await expect(page.getByText('Первым стоило взять')).toBeVisible()
  await shot(page, 'm-wrong')
  await page.getByRole('button', { name: 'К очереди' }).click()
  for (const [i, x] of s.alerts.filter((x) => x.id !== a.id).entries()) {
    await solve(page, x)
    await page.getByRole('button', { name: i === 2 ? 'Итоги смены' : 'К очереди' }).click()
  }
  await expect(page.locator('.big-score')).toHaveText('12 из 17')
  await page.getByRole('button', { name: 'Пройти ещё раз' }).click()
  await expect(page.getByRole('button', { name: 'Начать смену' })).toBeVisible()
  await page.goto('/#/shift')
  await expect(page.getByText('12 из 17')).toBeVisible()
})

test('смена закрыта, пока закрыт модуль 4', async ({ page }) => {
  await page.goto('/#/shift/morning')
  await expect(page.getByRole('heading', { name: 'Смена пока закрыта' })).toBeVisible()
})

test('собеседование: раунд, таймер, самопроверка и сохранение', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-27T10:00:00') })
  await page.goto('/')
  await page.getByRole('link', { name: /Тренировка с таймером/ }).click()
  await expect(page.getByRole('heading', { name: 'Собеседование', exact: true })).toBeVisible()
  await noSideScroll(page)
  await shot(page, 'm-interview')
  await page.getByRole('button', { name: 'Сети', exact: true }).click()
  await page.getByRole('button', { name: 'Начать: 5 вопросов' }).click()
  for (let i = 0; i < 5; i++) {
    await expect(page.getByText(`Вопрос ${i + 1} из 5`)).toBeVisible()
    if (i === 0) {
      await expect(page.getByRole('timer')).toHaveText('1:30')
      await page.clock.runFor(91_000)
      await expect(page.getByText('Время вышло.')).toBeVisible()
    }
    await page.getByRole('button', { name: 'Показать образец' }).click()
    await noSideScroll(page)
    for (const box of await page.getByRole('checkbox').all()) await box.check()
    if (i === 0) await shot(page, 'm-answer')
    await page.getByRole('button', { name: 'Дальше' }).click()
  }
  await expect(page.getByText('100% нужных пунктов названо')).toBeVisible()
  await page.reload()
  await expect(page.getByText(`Отвечено на 5 из ${questions.length}.`)).toBeVisible()
})
