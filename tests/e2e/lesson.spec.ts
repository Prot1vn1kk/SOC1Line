import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import type { LessonTasks, ModuleTest, Question } from '../../src/engine/schema'
import { makeSubnetTask } from '../../src/engine/subnet'

const json = <T>(path: string) => JSON.parse(readFileSync(`content/${path}`, 'utf8')) as T
const allModules = json<{ id: string; lessons: { id: string }[] }[]>('modules.json')
const lessonIds = allModules[0]!.lessons.map((l) => l.id)
const lessonCount = allModules.reduce((n, m) => n + m.lessons.length, 0)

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

async function passLesson(page: Page, id: string, wrongFirst = false, module = '00-start') {
  const t = json<LessonTasks>(`${module}/${id}/tasks.json`)
  await page.goto(`/#/lesson/${module}/${id}`)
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
    } else if (task.type === 'subnet') {
      for (let i = 0; i < task.count; i++) {
        const s = makeSubnetTask(`${task.id}:${module}/${id}:1:${i}`, task.prefixes)
        await expect(page.getByText(`Задача ${i + 1} из ${task.count}`)).toBeVisible()
        await page.getByLabel('Маска').fill(i === 0 ? '255.0.0.0' : s.mask)
        await page.getByLabel('Адрес сети').fill(s.network)
        await page.getByLabel('Широковещательный адрес').fill(s.broadcast)
        await page.getByLabel('Сколько устройств').fill(String(s.hosts))
        await page.getByRole('button', { name: 'Проверить', exact: true }).click()
        if (i === 0) {
          await expect(page.getByText('Проверьте: маска.')).toBeVisible()
          await page.getByLabel('Маска').fill(s.mask)
          await page.getByRole('button', { name: 'Проверить', exact: true }).click()
        }
      }
      await expect(page.getByText('Все задачи решены.')).toBeVisible()
    } else if (task.type === 'order') {
      for (const item of task.items) await page.getByRole('region', { name: task.title, exact: true }).getByRole('button', { name: item.text, exact: true }).click()
      await expect(page.getByText('Порядок верный.')).toBeVisible()
    } else if (task.type === 'card') {
      for (const [i, f] of task.fields.entries()) await page.locator(`#${f.id}`).selectOption({ label: f.options[i === 0 ? (f.answer + 1) % f.options.length : f.answer]!.text })
      await page.getByRole('button', { name: 'Проверить карточку' }).click()
      await page.locator(`#${task.fields[0]!.id}`).selectOption({ label: task.fields[0]!.options[task.fields[0]!.answer]!.text })
      await page.getByRole('button', { name: 'Проверить карточку' }).click()
      await expect(page.getByText('Карточка заполнена.')).toBeVisible()
    } else if (task.type === 'events') {
      await page.getByRole('textbox', { name: 'Поиск' }).fill('нет такого')
      await expect(page.getByText('Ничего не нашлось.')).toBeVisible()
      await page.getByRole('textbox', { name: 'Поиск' }).fill('')
      await page.locator('.rows summary').first().click()
      await noSideScroll(page)
      for (const [i, q] of task.questions.entries()) await answer(page, `Вопрос по журналу ${i + 1} из ${task.questions.length}`, q)
    } else {
      for (const [i, q] of task.questions.entries()) await answer(page, `Ситуация ${i + 1} из ${task.questions.length}`, q)
    }
  }
  await noSideScroll(page)
  await page.getByRole('button', { name: 'К командам Linux' }).click()
  await noSideScroll(page)
  const terminal = page.getByLabel('Команда', { exact: true })
  for (const m of t.lab.missions) {
    await expect(page.getByRole('heading', { name: m.task })).toBeVisible()
    await terminal.fill(m.solution)
    await terminal.press('Enter')
  }
  await expect(page.getByText('Все задания выполнены.')).toBeVisible()
  await noSideScroll(page)
  await page.getByRole('button', { name: 'Дальше', exact: true }).click()
  await page.locator('#note').fill('Объясняю своими словами, как понял тему урока.')
  await page.getByRole('button', { name: 'Сравнить с эталоном' }).click()
  await page.getByRole('button', { name: '4', exact: true }).click()
  await page.getByRole('button', { name: 'Завершить урок' }).click()
  await expect(page.getByText('Урок пройден')).toBeVisible()
  await noSideScroll(page)
}
/** Открывает модуль: проверка всех предыдущих отмечена как пропущенная. */
async function skipBefore(page: Page, id: string) {
  const before = allModules.slice(0, allModules.findIndex((m) => m.id === id))
  const tests = Object.fromEntries(before.map((m) => [m.id, { pass: 1, draft: {}, finished: false, best: null, skipped: true }]))
  await page.goto('/')
  await page.evaluate((t) => localStorage.setItem('soc1line.progress', JSON.stringify({ version: 1, lessons: {}, skills: {}, tests: t, review: {}, days: {} })), tests)
  await page.reload()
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

test('весь модуль 1: сети вместе с Linux', async ({ page }) => {
  await page.goto('/')
  await page.locator('.modules .closed summary').first().click()
  await page.getByRole('button', { name: 'Пропустить проверку' }).first().click()
  for (const { id } of allModules[1]!.lessons) await passLesson(page, id, false, '01-net')
  await page.goto('/#/commands')
  await noSideScroll(page)
  // Разбор команд раскрывается по уроку.
  await page.locator('.commands summary').filter({ hasText: /^1\.2/ }).click()
  await expect(page.getByText('ip neigh', { exact: true }).first()).toBeVisible()
})

for (const m of allModules.slice(2).filter((m) => m.lessons.length)) {
  test(`весь модуль ${m.id}: уроки проходятся на экране 360 px`, async ({ page }) => {
    test.setTimeout(120_000)
    await skipBefore(page, m.id)
    for (const { id } of m.lessons) await passLesson(page, id, false, m.id)
  })
}

test('терминал: подсказка снижает оценку, состояние переживает перезагрузку', async ({ page }) => {
  await page.goto('/')
  await page.evaluate(() => {
    const lesson = { step: 3, pass: 1, answers: {}, matches: {}, labs: {}, note: '', selfRating: null, done: false }
    const p = { version: 1, lessons: { '00-start/03-files': lesson }, skills: {}, tests: {}, review: {}, days: {} }
    localStorage.setItem('soc1line.progress', JSON.stringify(p))
  })
  await page.goto('/#/lesson/00-start/03-files')
  await page.reload()
  const terminal = page.getByLabel('Команда', { exact: true })
  await terminal.fill('cd Dow')
  await page.getByRole('button', { name: 'Дополнить имя' }).click()
  await expect(terminal).toHaveValue('cd Downloads/')
  await page.getByRole('button', { name: 'Подсказка' }).click()
  await page.getByRole('button', { name: 'Ввод' }).click()
  await expect(page.getByText('Задание 2 из 8')).toBeVisible()
  await page.reload()
  await expect(page.locator('.terminal label')).toHaveText('kali@kali:~/Downloads$')
  await page.getByText('Выполнено: 1').click()
  await expect(page.getByText('с подсказкой')).toBeVisible()
  await terminal.fill('ды')
  await terminal.press('Enter')
  await expect(page.getByText('Вы хотели набрать ls')).toBeVisible()
  await terminal.press('ArrowUp')
  await expect(terminal).toHaveValue('ды')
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

  await page.getByRole('button', { name: 'Удалить прогресс' }).click()
  await page.getByRole('button', { name: 'Удалить навсегда' }).click()
  await expect(page.getByText(`Пройдено уроков: 0 из ${lessonCount}`)).toBeVisible()

  await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') })
  await expect(page.getByRole('status')).toContainText('не изменён')
  await page.locator('input[type=file]').setInputFiles(file)
  await page.getByRole('button', { name: 'Заменить' }).click()
  await expect(page.getByText(`Пройдено уроков: 1 из ${lessonCount}`)).toBeVisible()
})

test('команда терминала приходит на повторение и уходит на 3 дня', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-27T10:00:00') })
  await page.goto('/')
  const key = '00-start/06-soc#lab-c6-top'
  await page.evaluate((k) => {
    const p = { version: 1, lessons: {}, skills: {}, tests: {}, review: { [k]: { stage: 0, due: '2026-12-27' } }, days: {} }
    localStorage.setItem('soc1line.progress', JSON.stringify(p))
  }, key)
  await page.goto('/#/review')
  await page.reload()
  const mission = json<LessonTasks>('00-start/06-soc/tasks.json').lab.missions.find((m) => m.id === 'c6-top')!
  await expect(page.getByRole('heading', { name: mission.task })).toBeVisible()
  await noSideScroll(page)
  const terminal = page.getByLabel('Команда', { exact: true })
  await terminal.fill(mission.solution)
  await terminal.press('Enter')
  await expect(page.getByText('Верно.')).toBeVisible()
  await page.getByRole('button', { name: 'Следующий' }).click()
  await expect(page.getByText('верно 1 из 1')).toBeVisible()
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('soc1line.progress')!))
  expect(saved.review[key]).toEqual({ stage: 1, due: '2026-12-30' })
  expect(saved.days).toEqual({ '2026-12-27': 1 })
})
