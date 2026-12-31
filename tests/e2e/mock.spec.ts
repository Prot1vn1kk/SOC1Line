import { expect, test } from '@playwright/test'
import { seed } from './seed'

test.use({ launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }, permissions: ['microphone'] })

test('пробное собеседование: десять вопросов, запись голоса, разбор и итог', async ({ page }) => {
  await seed(page, { mocks: [{ day: '2026-12-20', share: 0.4 }] })
  await page.goto('/#/interview/mock')
  await expect(page.getByLabel(/Записывать голос/)).toBeChecked()
  await page.getByRole('button', { name: 'Начать' }).click()
  for (let i = 1; i <= 10; i++) {
    await expect(page.getByText(`Вопрос ${i} из 10`)).toBeVisible()
    await expect(page.getByRole('timer')).toBeVisible()
    // Пока идёт разговор, образца нет.
    await expect(page.getByText('Образец ответа')).toHaveCount(0)
    await page.waitForTimeout(150)
    await page.locator('[data-next]').click()
  }
  for (let i = 1; i <= 10; i++) {
    await expect(page.getByText(`Вопрос ${i} из 10`)).toBeVisible()
    const audio = page.locator('audio')
    await expect(audio).toBeVisible()
    await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => Number.isFinite(a.duration) && a.duration > 0)).toBe(true)
    if (i <= 5) for (const box of await page.locator('fieldset input').all()) await box.check()
    await page.locator('[data-next]').click()
  }
  await expect(page.getByRole('heading', { name: 'Собеседование закончено' })).toBeVisible()
  await expect(page.locator('.big-score')).toContainText('50%')
  await expect(page.getByText('В прошлый раз, 20.12.2026, было 40%')).toBeVisible()
  const p = await page.evaluate(() => JSON.parse(localStorage.getItem('soc1line.progress')!))
  expect(p.mocks).toHaveLength(2)
  expect(Object.keys(p.interview)).toHaveLength(10)
})

test('собеседование из поиска и слабых мест открывается на нужном месте', async ({ page }) => {
  await seed(page)
  await page.goto('/#/interview?question=net-osi')
  await expect(page.getByRole('timer')).toBeVisible()
  await page.goto(`/#/interview?topic=${encodeURIComponent('Сети')}`)
  await expect(page.locator('[aria-pressed="true"]')).toContainText('Сети')
})
