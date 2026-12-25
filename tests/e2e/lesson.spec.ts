import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { LessonTasks, ModuleTest, Question } from '../../src/engine/schema'

const json = <T>(path: string) => JSON.parse(readFileSync(`content/${path}`, 'utf8')) as T
const lessonIds = json<{ lessons: { id: string }[] }[]>('modules.json')[0]!.lessons.map((l) => l.id)

/** Страница не должна прокручиваться вбок. */
async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
}

async function answer(page: Page, label: string, q: Question, right = true) {
  const card = page.getByRole('region', { name: label, exact: true })
  const option = q.options[right ? q.answer : (q.answer + 1) % q.options.length]!
  await card.getByRole('button', { name: option.text, exact: true }).click()
  return card
}

async function passLesson(page: Page, id: string, wrongFirst = false) {
  const t = json<LessonTasks>(`00-start/${id}/tasks.json`)
  await page.goto(`/#/lesson/00-start/${id}`)
  await noSideScroll(page)
  await page.getByRole('button', { name: 'К вопросам' }).click()
  for (const [i, q] of t.quiz.entries()) {
    const wrong = wrongFirst && i === 0
    const card = await answer(page, `Вопрос ${i + 1} из ${t.quiz.length}`, q, !wrong)
    await expect(card).toContainText(wrong ? 'Неверно.' : 'Верно.')
  }
  await noSideScroll(page)
  await page.getByRole('button', { name: 'К практике' }).click()
  for (const task of t.practice) {
    if (task.type === 'match') {
      for (const [i, pair] of task.pairs.entries()) {
        await page.locator('.chip', { hasText: pair.left }).filter({ hasText: new RegExp(`^${escape(pair.left)}$`) }).click()
        await page.locator(`[data-pair="${i}"]`).click()
      }
    } else {
      for (const [i, q] of task.questions.entries()) await answer(page, `Ситуация ${i + 1} из ${task.questions.length}`, q)
    }
  }
  await noSideScroll(page)
  await page.getByRole('button', { name: 'Дальше', exact: true }).click()
  await page.locator('#note').fill('Объясняю своими словами, как понял тему урока.')
  await page.getByRole('button', { name: 'Сравнить с эталоном' }).click()
  await page.getByRole('button', { name: '4', exact: true }).click()
  await page.getByRole('button', { name: 'Завершить урок' }).click()
  await expect(page.getByText('Урок пройден')).toBeVisible()
  await noSideScroll(page)
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

test('урок проходится на экране 360 px, прогресс переживает перезагрузку', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))

  await page.goto('/')
  await noSideScroll(page)
  await passLesson(page, '01-computer', true)
  await expect(page.getByText('4 из 5', { exact: true })).toBeVisible()
  await page.reload()
  await expect(page.getByText('Урок пройден')).toBeVisible()

  // Перезагрузка посреди следующего урока сохраняет шаг и ответ.
  const second = json<LessonTasks>('00-start/02-os/tasks.json')
  await page.goto('/#/lesson/00-start/02-os')
  await page.getByRole('button', { name: 'К вопросам' }).click()
  await answer(page, 'Вопрос 1 из 4', second.quiz[0]!)
  await page.reload()
  await expect(page.getByRole('region', { name: 'Вопрос 1 из 4' })).toContainText('Верно.')
  expect(errors).toEqual([])
})

test('весь модуль 0: шесть уроков, тест, повторение на следующий день', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-26T10:00:00') })
  for (const id of lessonIds) await passLesson(page, id)

  const { questions } = json<ModuleTest>('00-start/test.json')
  await page.goto('/#/test/00-start')
  for (const [i, q] of questions.entries()) {
    // Три ошибки: 12 из 15 — ровно порог.
    await answer(page, `Вопрос ${i + 1} из ${questions.length}`, q, i >= 3)
    if (i === 6) await page.reload()
    if (i < questions.length - 1 && i !== 6) await page.getByRole('button', { name: 'Следующий' }).click()
  }
  await page.getByRole('button', { name: 'Завершить тест' }).click()
  await expect(page.getByRole('heading', { name: 'Тест сдан' })).toBeVisible()
  await expect(page.getByText('Верно 12 из 15')).toBeVisible()
  await noSideScroll(page)

  await page.goto('/#/review')
  await expect(page.getByText('Сегодня повторять нечего. Следующие вопросы придут 27.12.2026.')).toBeVisible()
  await page.clock.setSystemTime(new Date('2026-12-27T10:00:00'))
  await page.reload()
  await expect(page.getByText(/Осталось \d+ вопрос/)).toBeVisible()
  await noSideScroll(page)
})

test('экспорт, удаление, импорт и копирование для чата', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await passLesson(page, '01-computer', true)
  await page.goto('/#/progress')
  await noSideScroll(page)

  await page.getByRole('button', { name: 'Скопировать прогресс для чата' }).click()
  await expect(page.getByRole('status')).toContainText('скопирован')
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('0.1 Из чего состоит компьютер: пройден')

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Сохранить в файл' }).click()
  const file = await (await download).path()

  page.on('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Удалить прогресс' }).click()
  await expect(page.getByText('Пройдено уроков: 0 из 6')).toBeVisible()

  await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(page.getByRole('status')).toContainText('не изменён')
  await page.locator('input[type=file]').setInputFiles(file)
  await expect(page.getByText('Пройдено уроков: 1 из 6')).toBeVisible()
})
