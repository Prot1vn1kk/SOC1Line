import { readFileSync } from 'node:fs'
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test'

const PASSWORD = 'uchebnyy-parol-1'

/** Подменяет сервер аккаунтов: входы и таблица прогресса в памяти, общие для всех устройств. */
function fakeServer() {
  const users = new Map<string, { id: string; password: string }>()
  const table = new Map<string, { data: string; rev: number }>()
  let writes = 0
  let down = false
  let letter: { email: string; link: URL; type?: string } | null = null
  /** Выполняется один раз перед ближайшей записью: другое устройство успело раньше. */
  let race: (() => void) | null = null
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const session = (email: string) => {
    const { id } = users.get(email)!
    const exp = Math.floor(Date.now() / 1000) + 3600
    const user = { id, email, aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-31T00:00:00Z' }
    return { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, exp })}.x`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: id, user }
  }
  const attach = (context: BrowserContext) =>
    context.route('https://*.supabase.co/**', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*', 'x-supabase-api-version': '2024-01-01' }
      const reply = (status: number, json: unknown) => route.fulfill({ status, headers, json })
      const fail = (status: number, code: string) => reply(status, { code, message: code })
      if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
      if (down) return route.abort()
      expect(request.headers().apikey).toMatch(/^sb_publishable_/)
      const body = request.postDataJSON() as { email: string; password: string; data: string } | null
      if (url.pathname === '/auth/v1/signup') {
        if (users.has(body!.email)) return fail(422, 'user_already_exists')
        users.set(body!.email, { id: `00000000-0000-4000-8000-00000000000${users.size + 1}`, password: body!.password })
        return reply(200, session(body!.email))
      }
      if (url.pathname === '/auth/v1/recover') {
        expect((request.postDataJSON() as { code_challenge: string }).code_challenge).toBeTruthy()
        letter = { email: body!.email, link: new URL(url.searchParams.get('redirect_to')!) }
        letter.link.searchParams.set('code', 'kod-iz-pisma')
        return reply(200, {})
      }
      if (url.pathname === '/auth/v1/verify') {
        const sent = request.postDataJSON() as { token_hash: string; type: string }
        if (sent.token_hash !== 'pkce_123' || !letter) return fail(403, 'otp_expired')
        letter.type = sent.type
        return reply(200, session(letter.email))
      }
      if (url.pathname === '/auth/v1/user' && request.method() === 'PUT') {
        const user = users.get(letter!.email)!
        user.password = body!.password
        return reply(200, session(letter!.email).user)
      }
      if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'pkce') {
        expect((request.postDataJSON() as { auth_code: string }).auth_code).toBe('kod-iz-pisma')
        return reply(200, session(letter!.email))
      }
      if (url.pathname === '/auth/v1/token') {
        if (users.get(body!.email)?.password !== body!.password) return fail(400, 'invalid_credentials')
        return reply(200, session(body!.email))
      }
      if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers })
      if (url.pathname !== '/rest/v1/progress') return reply(404, {})
      const token = request.headers().authorization!.split('.')[1]!
      const id = (JSON.parse(Buffer.from(token, 'base64url').toString()) as { sub: string }).sub
      if (request.method() !== 'GET') {
        race?.()
        race = null
      }
      const row = table.get(id)
      if (request.method() === 'GET') return reply(200, row ? [row] : [])
      if (request.method() === 'POST') {
        if (row) return reply(409, {})
        table.set(id, { data: body!.data, rev: 1 })
      } else {
        if (!row || url.searchParams.get('rev') !== `eq.${row.rev}`) return reply(200, [])
        table.set(id, { data: body!.data, rev: row.rev + 1 })
      }
      writes++
      return reply(200, [table.get(id)])
    })
  const saved = (email: string) => {
    const row = table.get(users.get(email)?.id ?? '')
    return row ? (JSON.parse(row.data) as { lessons: Record<string, unknown> }) : null
  }
  return {
    attach,
    saved,
    lessons: (email: string) => Object.keys(saved(email)?.lessons ?? {}).sort(),
    writes: () => writes,
    letter: () => letter!.link.href,
    letterType: () => letter?.type,
    setDown: (value: boolean) => void (down = value),
    /** Перед следующей записью добавляет урок от имени другого устройства. */
    raceWith: (email: string, lesson: string) => {
      race = () => {
        const id = users.get(email)!.id
        const row = table.get(id)!
        const data = JSON.parse(row.data) as { lessons: Record<string, unknown> }
        data.lessons[lesson] = Object.values(data.lessons)[0]
        table.set(id, { data: JSON.stringify(data), rev: row.rev + 1 })
      }
    },
  }
}

type Server = ReturnType<typeof fakeServer>

async function device(browser: Browser, server: Server) {
  const context = await browser.newContext()
  await server.attach(context)
  const page = await context.newPage()
  await page.goto('/')
  return page
}
async function answerFirst(page: Page, lesson: string) {
  await page.goto(`/#/lesson/00-start/${lesson}`)
  await page.getByRole('button', { name: 'К вопросам' }).click()
  await page.locator('.option').first().click()
}
async function fill(page: Page, email: string, password: string, button: string) {
  await page.getByLabel('Почта').fill(email)
  await page.getByLabel('Пароль', { exact: true }).fill(password)
  await page.getByRole('button', { name: button }).click()
}
async function register(page: Page, email: string) {
  await page.goto('/#/account')
  await page.getByRole('button', { name: 'Создать аккаунт' }).click()
  await fill(page, email, PASSWORD, 'Создать аккаунт')
  await expect(page.getByText('Прогресс сохранён.')).toBeVisible()
}
const started = (page: Page) => page.locator('.lessons').getByText('начат', { exact: true })
const ME = 'me@test.example'
const A = '00-start/01-computer'
const B = '00-start/02-os'

test('прогресс переходит с компьютера на телефон и обратно', async ({ browser }) => {
  const server = fakeServer()
  const computer = await device(browser, server)
  await answerFirst(computer, '01-computer')
  await register(computer, ME)
  expect(server.lessons(ME)).toEqual([A])

  // Телефон: свой ответ уже есть, после входа видны оба урока.
  const phone = await device(browser, server)
  await answerFirst(phone, '02-os')
  await phone.getByRole('link', { name: 'Войти' }).first().click()
  await fill(phone, ME, 'nevernyy-parol', 'Войти')
  await expect(phone.getByText('Почта или пароль не подходят.')).toBeVisible()
  await fill(phone, ME, PASSWORD, 'Войти')
  await expect(phone.getByText('Прогресс сохранён.')).toBeVisible()
  await expect.poll(() => server.lessons(ME)).toEqual([A, B])
  await phone.goto('/#/')
  await expect(started(phone)).toHaveCount(2)

  // Компьютер забирает урок с телефона при следующем открытии.
  await computer.goto('/#/')
  await computer.reload()
  await expect(started(computer)).toHaveCount(2)

  // Без изменений ничего не отправляется.
  const before = server.writes()
  await computer.reload()
  await computer.waitForTimeout(4000)
  expect(server.writes()).toBe(before)

  // Ответ после входа уходит сам, запись другого устройства в ту же секунду не теряется.
  server.raceWith(ME, '00-start/04-processes')
  await answerFirst(computer, '03-files')
  await expect.poll(() => server.lessons(ME), { timeout: 10_000 }).toEqual([A, B, '00-start/03-files', '00-start/04-processes'])
})

test('удалить прогресс можно только с паролем', async ({ browser }) => {
  const server = fakeServer()
  const page = await device(browser, server)
  await answerFirst(page, '01-computer')
  await register(page, ME)
  await page.goto('/#/progress')
  await page.getByRole('button', { name: 'Удалить прогресс' }).click()
  await page.getByLabel('Пароль от аккаунта').fill('nevernyy-parol')
  await page.getByRole('button', { name: 'Удалить навсегда' }).click()
  await expect(page.getByText('Пароль не подходит.')).toBeVisible()
  await page.waitForTimeout(3500)
  expect(server.lessons(ME)).toEqual([A])

  await page.getByLabel('Пароль от аккаунта').fill(PASSWORD)
  await page.getByRole('button', { name: 'Удалить навсегда' }).click()
  await expect(page.getByText('Прогресс удалён.')).toBeVisible()
  await expect.poll(() => server.lessons(ME), { timeout: 10_000 }).toEqual([])
})

test('на компьютере вход и аккаунт стоят в правом верхнем углу', async ({ browser }) => {
  const server = fakeServer()
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false })
  await server.attach(context)
  const page = await context.newPage()
  await page.goto('/')
  const corner = async (name: string | RegExp) => {
    const link = page.getByRole('link', { name })
    await expect(link).toHaveCount(1)
    const box = (await link.boundingBox())!
    expect(box.y).toBeLessThan(80)
    expect(1440 - box.x - box.width).toBeLessThan(80)
    return link
  }
  await (await corner('Войти')).click()
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible()
  await register(page, ME)
  await page.goto('/#/')
  await (await corner(/Аккаунт.*Прогресс сохранён/)).click()
  await expect(page.getByText(ME)).toBeVisible()
  await context.close()
})

test('пустой браузер не стирает аккаунт', async ({ browser }) => {
  const server = fakeServer()
  const page = await device(browser, server)
  await answerFirst(page, '01-computer')
  await register(page, ME)
  for (const broken of [null, '{испорчено']) {
    await page.evaluate((raw) => {
      if (raw === null) localStorage.removeItem('soc1line.progress')
      else localStorage.setItem('soc1line.progress', raw)
    }, broken)
    await page.goto('/#/')
    await page.reload()
    await expect(started(page)).toHaveCount(1)
    expect(server.lessons(ME)).toEqual([A])
  }
})

test('после выхода следующий человек начинает с чистого листа', async ({ browser }) => {
  const server = fakeServer()
  const page = await device(browser, server)
  await answerFirst(page, '01-computer')
  await register(page, ME)

  // Без связи последние ответы не отправить: сайт предупреждает, а не теряет их молча.
  server.setDown(true)
  await answerFirst(page, '02-os')
  await page.goto('/#/account')
  await page.getByRole('button', { name: 'Выйти' }).click()
  await expect(page.getByText('Последние ответы ещё не отправлены')).toBeVisible()
  server.setDown(false)
  await page.getByRole('button', { name: 'Остаться' }).click()
  await page.getByRole('button', { name: 'Выйти', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Вход' })).toBeVisible()
  expect(server.lessons(ME)).toEqual([A, B])
  expect(await page.evaluate(() => localStorage.getItem('soc1line.session'))).toBeNull()

  await register(page, 'other@test.example')
  expect(server.lessons('other@test.example')).toEqual([])
  expect(server.lessons(ME)).toEqual([A, B])
})

test('неудачная ссылка из письма объясняет, что делать', async ({ browser }) => {
  const page = await device(browser, fakeServer())
  for (const link of ['/?code=chuzhoy-kod', '/?error=access_denied&error_code=otp_expired#error=access_denied&error_code=otp_expired']) {
    await page.goto(link)
    await expect(page.getByText('Войти по ссылке из письма не получилось')).toBeVisible()
    await page.goto('about:blank')
  }
})

test('забытый пароль меняется по ссылке из письма', async ({ browser }) => {
  const server = fakeServer()
  await register(await device(browser, server), ME)

  const phone = await device(browser, server)
  await phone.goto('/#/account')
  await phone.getByRole('button', { name: 'Забыли пароль?' }).click()
  await phone.getByLabel('Почта').fill(ME)
  await phone.getByRole('button', { name: 'Отправить письмо' }).click()
  await expect(phone.getByText('письмо уже отправлено')).toBeVisible()

  await phone.goto(server.letter())
  await expect(phone.getByRole('heading', { name: 'Новый пароль' })).toBeVisible()
  await phone.getByLabel('Пароль', { exact: true }).fill('sovsem-novyy-parol')
  await phone.getByRole('button', { name: 'Сохранить пароль' }).click()
  await expect(phone.getByText('Новый пароль сохранён.')).toBeVisible()
  expect(phone.url()).not.toContain('code=')

  const computer = await device(browser, server)
  await computer.goto('/#/account')
  await fill(computer, ME, PASSWORD, 'Войти')
  await expect(computer.getByText('Почта или пароль не подходят.')).toBeVisible()
  await fill(computer, ME, 'sovsem-novyy-parol', 'Войти')
  await expect(computer.getByText('Прогресс сохранён.')).toBeVisible()
})

/** Адрес кнопки из настоящего шаблона письма. */
function mailLink(template: string) {
  const html = readFileSync(`supabase/templates/${template}.html`, 'utf8')
  const links = [...html.matchAll(/href="([^"]*token_hash[^"]*)"/g)].map((m) => m[1]!)
  expect(new Set(links).size).toBe(1)
  const url = new URL(links[0]!.replaceAll('&amp;', '&').replace('{{ .TokenHash }}', 'pkce_123'))
  expect(url.origin).toBe('https://soc1line.vercel.app')
  return url.pathname + url.search
}

test('кнопки в письмах работают в любом браузере', async ({ browser }) => {
  const server = fakeServer()
  const computer = await device(browser, server)
  await register(computer, ME)
  await computer.goto('/#/account')
  await computer.getByRole('button', { name: 'Выйти' }).click()
  await computer.getByRole('button', { name: 'Забыли пароль?' }).click()
  await computer.getByLabel('Почта').fill(ME)
  await computer.getByRole('button', { name: 'Отправить письмо' }).click()
  await expect(computer.getByText('письмо уже отправлено')).toBeVisible()

  // Письмо открыли на телефоне, где ничего не запрашивали.
  const phone = await device(browser, server)
  await phone.goto(mailLink('recovery'))
  await expect(phone.getByRole('heading', { name: 'Новый пароль' })).toBeVisible()
  expect(server.letterType()).toBe('recovery')
  expect(phone.url()).not.toContain('token_hash')

  const tablet = await device(browser, server)
  await tablet.goto(mailLink('confirmation'))
  await expect(tablet.getByText('Прогресс сохранён.')).toBeVisible()
  expect(server.letterType()).toBe('email')
  await tablet.reload()
  await expect(tablet.getByText(ME)).toBeVisible()

  const late = await device(browser, fakeServer())
  await late.goto(mailLink('confirmation'))
  await expect(late.getByText('она устарела или уже использована')).toBeVisible()
})
