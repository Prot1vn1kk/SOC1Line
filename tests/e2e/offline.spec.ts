import { expect, test } from '@playwright/test'
import { seed } from './seed'

test.use({ serviceWorkers: 'allow' })

test('после первого захода курс открывается без интернета', async ({ page, context }) => {
  await seed(page)
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => null))
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true)

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Сегодня')
  await expect(page.getByText('Нет интернета')).toBeVisible()
  // Эти страницы ещё ни разу не открывали.
  for (const [path, text] of [
    ['/#/lesson/07-investigations/02-wireshark?section=0', 'Wireshark'],
    ['/#/siem/beacon', 'Ночной маяк'],
    ['/#/shift', 'Смена'],
    ['/#/commands', 'Команды'],
  ] as const) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toContainText(text)
  }
  await page.goto('/#/progress')
  await expect(page.getByText('Уроки сохранены на этом устройстве')).toBeVisible()
  await context.setOffline(false)
  await expect(page.getByText('Нет интернета')).toBeHidden()
})

test('манифест и иконки на месте', async ({ page, request }) => {
  await page.goto('/')
  const manifest = await (await request.get('/manifest.webmanifest')).json()
  for (const icon of manifest.icons) {
    const answer = await request.get(`/${icon.src}`)
    expect(answer.headers()['content-type']).toContain('image/png')
  }
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1)
})
