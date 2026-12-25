import { expect, test, type BrowserContext } from '@playwright/test'

const TOKEN = 'github_pat_test'

/** Подменяет api.github.com: один гист в памяти на оба устройства. */
function fakeGitHub() {
  let content: string | null = null
  let writes = 0
  const gist = () => ({ id: 'g1', files: { 'soc1line-progress.json': { content } } })
  const attach = (context: BrowserContext) =>
    context.route('https://api.github.com/**', async (route) => {
      const request = route.request()
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      if (request.headers().authorization !== `Bearer ${TOKEN}`) return route.fulfill({ status: 401, headers, json: {} })
      const body = request.postDataJSON() as { public?: boolean; files: Record<string, { content: string }> } | null
      if (body) {
        if (request.method() === 'POST') expect(body.public).toBe(false)
        content = body.files['soc1line-progress.json']!.content
        writes++
      }
      if (request.method() === 'GET' && request.url().includes('/gists?')) return route.fulfill({ headers, json: content ? [gist()] : [] })
      return route.fulfill({ headers, json: gist() })
    })
  return { attach, saved: () => (content ? JSON.parse(content) : null), writes: () => writes }
}

test('прогресс переходит с компьютера на телефон и обратно', async ({ browser }) => {
  const github = fakeGitHub()
  const open = async () => {
    const context = await browser.newContext()
    await github.attach(context)
    const page = await context.newPage()
    await page.goto('http://localhost:4173/#/progress')
    return page
  }
  const connect = async (page: Awaited<ReturnType<typeof open>>, token: string) => {
    await page.getByLabel('Токен GitHub').fill(token)
    await page.getByRole('button', { name: 'Подключить' }).click()
  }
  const answerFirst = async (page: Awaited<ReturnType<typeof open>>, lesson: string) => {
    await page.goto(`http://localhost:4173/#/lesson/00-start/${lesson}`)
    await page.getByRole('button', { name: 'К вопросам' }).click()
    await page.locator('.option').first().click()
  }

  const computer = await open()
  await connect(computer, 'неверный')
  await expect(computer.getByText('GitHub не принял токен')).toBeVisible()
  await connect(computer, 'github_pat_other')
  await expect(computer.getByText('GitHub не принял токен')).toBeVisible()
  await connect(computer, TOKEN)
  await expect(computer.getByText('Создал новое сохранение')).toBeVisible()
  await answerFirst(computer, '01-computer')
  await expect.poll(() => Object.keys(github.saved()?.lessons ?? {}), { timeout: 10_000 }).toEqual(['00-start/01-computer'])

  // Телефон: свой ответ уже есть, после подключения видны оба урока.
  const phone = await open()
  await answerFirst(phone, '02-os')
  await phone.goto('http://localhost:4173/#/progress')
  await connect(phone, TOKEN)
  await expect(phone.getByText('Нашёл ваше сохранение')).toBeVisible()
  await expect.poll(() => Object.keys(github.saved().lessons).sort()).toEqual(['00-start/01-computer', '00-start/02-os'])

  // Компьютер забирает урок с телефона при следующем открытии.
  await computer.goto('http://localhost:4173/#/')
  await computer.reload()
  await expect(computer.locator('.lessons').getByText('начат', { exact: true })).toHaveCount(2)

  // Без изменений ничего не отправляется.
  const before = github.writes()
  await computer.reload()
  await computer.waitForTimeout(4000)
  expect(github.writes()).toBe(before)

  // Токена нет в файле экспорта и в самом сохранении.
  expect(JSON.stringify(github.saved())).not.toContain(TOKEN)
  await computer.goto('http://localhost:4173/#/progress')
  await computer.getByRole('button', { name: 'Отключить' }).click()
  expect(await computer.evaluate(() => JSON.stringify(localStorage))).not.toContain(TOKEN)
})
