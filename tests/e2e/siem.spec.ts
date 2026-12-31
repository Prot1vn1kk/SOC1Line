import { expect, test } from '@playwright/test'
import { cases } from '../../src/siem/cases'
import { seed } from './seed'

test('тренажёр SIEM закрыт до модуля 4', async ({ page }) => {
  await page.goto('/#/siem')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('закрыт')
})

for (const c of cases) {
  test(`SIEM, дело «${c.title}»: проходится до конца`, async ({ page }) => {
    await seed(page)
    await page.goto(`/#/siem/${c.id}`)
    for (const [i, task] of c.tasks.entries()) {
      await expect(page.getByText(`Задание ${i + 1} из ${c.tasks.length}`)).toBeVisible()
      await page.locator('#dql').fill(task.solution)
      await page.getByRole('button', { name: 'Найти' }).click()
      if (task.type === 'answer') {
        await page.locator('#siem-answer').fill(task.answer)
        await page.getByRole('button', { name: 'Проверить' }).click()
      }
      if (task.type === 'choice') await page.getByRole('button', { name: task.options[0]!.text, exact: true }).click()
      await expect(page.locator('.verdict')).toContainText(task.why.slice(0, 40))
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0)
    }
    await expect(page.getByRole('heading', { name: 'Дело разобрано' })).toBeVisible()
    await expect(page.getByText(`${c.tasks.length} из ${c.tasks.length}.`)).toBeVisible()
    await page.reload()
    await expect(page.getByRole('heading', { name: 'Дело разобрано' })).toBeVisible()
    await page.goto('/#/siem')
    await expect(page.getByRole('link', { name: new RegExp(c.title) })).toContainText('пройдено')
  })
}

test('SIEM: график, фильтры, ошибка в запросе и подсказка', async ({ page }) => {
  await seed(page)
  await page.goto('/#/siem/first')
  const hits = page.locator('.hits b')
  const total = await hits.textContent()

  await page.locator('#dql').fill('event.code: (4625')
  await page.getByRole('button', { name: 'Найти' }).click()
  await expect(page.locator('#dql-message')).not.toBeEmpty()
  await expect(hits).toHaveText(total!)

  await page.locator('#dql').fill('event.kod: 4625')
  await page.getByRole('button', { name: 'Найти' }).click()
  await expect(page.locator('#dql-message')).toContainText('event.code')
  await page.getByRole('button', { name: 'Очистить всё' }).click()
  await expect(hits).toHaveText(total!)

  // Столбик выбирает время, метка его сбрасывает.
  const bar = page.locator('.bars button').nth(4)
  const count = /: (\d+)/.exec((await bar.getAttribute('aria-label'))!)![1]!
  await bar.click()
  await expect(hits).toHaveText(count)
  await page.getByRole('button', { name: /Сбросить время/ }).click()
  await expect(hits).toHaveText(total!)

  // Первое задание можно решить и без запроса, кнопкой у значения поля. Подсказка снижает оценку.
  await page.getByRole('button', { name: 'Подсказка' }).click()
  await page.getByText('Поля и частые значения').click()
  await page.locator('.fields details summary', { hasText: 'event.code' }).click()
  await page.getByRole('button', { name: 'Только event.code: 4625' }).click()
  await expect(page.locator('.verdict')).toContainText('Верно')
  const done = await page.evaluate(() => JSON.parse(localStorage.getItem('soc1line.progress')!).siem.first.done)
  expect(Object.values(done)).toEqual([false])
})
