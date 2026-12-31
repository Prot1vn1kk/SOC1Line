import { AuthClient, isAuthError, isAuthRetryableFetchError, type Session } from '@supabase/auth-js'
import { useSyncExternalStore } from 'react'
import { emptyProgress, mergeProgress, progressSchema, type Progress } from '../engine/progress'
import { getProgress, onProgress, update } from './store'

/**
 * Аккаунт и общий прогресс. Ключ ниже открытый: он только называет проект. Чужой прогресс закрывают
 * правила базы (RLS): сервер отдаёт и меняет только строку того, кто вошёл.
 */
const SERVER = 'https://tjvskcbjugpdaecrxqkv.supabase.co'
const PUBLIC_KEY = 'sb_publishable_pk-js_A_sMybK1JiM85MSg_zdqaeldB'
const KEY = 'soc1line.account'
const SESSION_KEY = 'soc1line.session'
const PAUSE = 3000
export const MIN_PASSWORD = 8

const auth = new AuthClient({
  url: `${SERVER}/auth/v1`,
  headers: { apikey: PUBLIC_KEY },
  storageKey: SESSION_KEY,
  // Готовый вход никогда не попадает в адрес страницы.
  flowType: 'pkce',
})

/** Чей прогресс лежит в этом браузере. */
interface Link {
  user: string
  /** Прогресс на момент последней удачной синхронизации: по нему видно, кто изменился. */
  base: string
  /** Ученик сам удалил или заменил прогресс и подтвердил это паролем: аккаунт принимает его как есть. */
  replaced?: boolean
}

export type SyncState =
  | { status: 'off' }
  | { status: 'busy'; email: string }
  | { status: 'ok'; email: string; at: Date }
  | { status: 'error'; email: string; message: string; fatal: boolean }

class SyncError extends Error {
  constructor(
    message: string,
    /** true — само не пройдёт, ученик должен что-то сделать. */
    readonly fatal: boolean,
  ) {
    super(message)
  }
}

const OFFLINE = 'Нет связи с сервером. Прогресс сохранён в браузере и отправится позже.'
const EXPIRED = 'Вход устарел, войдите снова.'

let state: SyncState = readLink() ? { status: 'busy', email: '' } : { status: 'off' }
let recovery = false
/** Страница открыта по ссылке из письма. Смотрим до того, как библиотека очистит адрес. */
const fromMail = typeof location !== 'undefined' && /[?&#](code|token_hash|error)=/.test(location.search + location.hash)
let mailFailed = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())

function set(next: SyncState) {
  state = next
  notify()
}

// Читаем каждый раз: в соседней вкладке могли выйти или войти под другим именем.
function readLink(): Link | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Link> | null
    return raw?.user ? { user: raw.user, base: raw.base ?? '', replaced: raw.replaced } : null
  } catch {
    return null
  }
}

function saveLink(next: Link | null) {
  try {
    if (next) localStorage.setItem(KEY, JSON.stringify(next))
    else localStorage.removeItem(KEY)
  } catch {
    // Хранилище закрыто: об этом уже предупреждает сайт.
  }
}

const text = (p: Progress) => JSON.stringify(progressSchema.parse(p))
const EMPTY = text(emptyProgress())

interface Row {
  data: string
  rev: number
}

async function rows(session: Session, query: string, method = 'GET', data?: string): Promise<Row[] | 'conflict'> {
  let r: Response
  try {
    r = await fetch(`${SERVER}/rest/v1/progress?select=data,rev${query}`, {
      method,
      cache: 'no-store',
      headers: {
        apikey: PUBLIC_KEY,
        Authorization: `Bearer ${session.access_token}`,
        ...(data !== undefined && { 'Content-Type': 'application/json', Prefer: 'return=representation' }),
      },
      body: data === undefined ? undefined : JSON.stringify({ data }),
    })
  } catch {
    throw new SyncError(OFFLINE, false)
  }
  if (r.ok) return (await r.json()) as Row[]
  if (r.status === 409) return 'conflict'
  if (r.status === 401) throw new SyncError(EXPIRED, true)
  throw new SyncError(`Сервер ответил ошибкой ${r.status}. Прогресс сохранён в браузере, повторю позже.`, false)
}

/** Одна попытка. false — другое устройство успело записать раньше, нужно начать заново. */
async function exchange(session: Session): Promise<boolean> {
  const user = session.user.id
  let link = readLink()
  // В браузере остался прогресс другого аккаунта: чужое к своему не примешиваем.
  if (link && link.user !== user) update(emptyProgress)
  if (link?.user !== user) saveLink((link = { user, base: '' }))
  // Браузер потерял данные. Это не команда удалить: забираем всё из аккаунта.
  if (text(getProgress()) === EMPTY && !link.replaced) saveLink((link = { ...link, base: '' }))

  const found = await rows(session, `&user_id=eq.${user}`)
  if (found === 'conflict') return false
  const row = found[0]
  let remote: Progress | null = null
  try {
    if (row) remote = progressSchema.parse(JSON.parse(row.data))
  } catch {
    throw new SyncError('Прогресс в аккаунте повреждён, поэтому он не тронут. Ответы пока сохраняются только в браузере.', true)
  }
  // Пока ждали ответа, могли выйти или удалить прогресс.
  link = readLink()
  if (link?.user !== user) return true

  const local = getProgress()
  const mine = text(local)
  const theirs = remote && text(remote)
  const next =
    !remote || link.replaced || theirs === mine || theirs === link.base ? local : mine === link.base ? remote : mergeProgress(local, remote)
  const result = text(next)
  if (result !== mine) update(() => next)
  if (result !== theirs) {
    const saved = row
      ? await rows(session, `&user_id=eq.${user}&rev=eq.${row.rev}`, 'PATCH', result)
      : await rows(session, '', 'POST', result)
    if (saved === 'conflict' || !saved.length) return false
  }
  const now = readLink()
  if (now?.user === user) saveLink({ user, base: result, replaced: now.replaced && text(getProgress()) !== result })
  return true
}

let running: Promise<void> | null = null
let again = false
let timer: ReturnType<typeof setTimeout> | undefined

export function syncNow(): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      await run()
    } while (again)
  })().finally(() => (running = null))
  return running
}

async function run() {
  clearTimeout(timer)
  let email = state.status === 'off' ? '' : state.email
  try {
    const { data, error } = await auth.getSession()
    if (error && isAuthRetryableFetchError(error)) throw new SyncError(OFFLINE, false)
    if (!data.session) {
      if (!readLink()) return set({ status: 'off' })
      throw new SyncError(EXPIRED, true)
    }
    email = data.session.user.email ?? ''
    if (state.status !== 'ok') set({ status: 'busy', email })
    let done = false
    for (let i = 0; i < 4 && !done; i++) done = await exchange(data.session)
    if (!done) throw new SyncError('Другое устройство сохраняет прогресс одновременно. Повторю позже.', false)
    set(readLink() ? { status: 'ok', email, at: new Date() } : { status: 'off' })
  } catch (e) {
    if (e instanceof SyncError) set({ status: 'error', email, message: e.message, fatal: e.fatal })
    else set({ status: 'error', email, message: 'Не удалось сохранить прогресс в аккаунт.', fatal: false })
  }
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'Почта или пароль не подходят.',
  email_not_confirmed: 'Почта ещё не подтверждена. Откройте ссылку из письма.',
  user_already_exists: 'Аккаунт с такой почтой уже есть. Войдите или восстановите пароль.',
  email_exists: 'Аккаунт с такой почтой уже есть. Войдите или восстановите пароль.',
  weak_password: 'Пароль слишком простой. Возьмите длиннее и сложнее.',
  same_password: 'Это ваш прежний пароль. Придумайте другой.',
  signup_disabled: 'Регистрация новых аккаунтов сейчас закрыта.',
  email_address_invalid: 'Такая почта не подходит. Проверьте адрес.',
  email_address_not_authorized: 'Сайт пока не может отправить письмо на этот адрес.',
  over_email_send_rate_limit: 'Слишком много писем за час. Попробуйте позже.',
  over_request_rate_limit: 'Слишком много попыток. Подождите несколько минут.',
}

/** Ошибка сервера простыми словами. */
function explain(error: unknown): Error {
  if (isAuthRetryableFetchError(error)) return new Error('Нет связи с сервером. Проверьте интернет и повторите.')
  if (isAuthError(error)) return new Error(MESSAGES[error.code ?? ''] ?? 'Сервер отклонил запрос. Попробуйте позже.')
  return new Error('Что-то пошло не так. Попробуйте ещё раз.')
}

const home = () => location.origin + location.pathname

export async function signIn(email: string, password: string) {
  const { error } = await auth.signInWithPassword({ email, password })
  if (error) throw explain(error)
  await syncNow()
}

/** Возвращает true, если вход выполнен сразу, и false, если нужно открыть письмо. */
export async function signUp(email: string, password: string): Promise<boolean> {
  const { data, error } = await auth.signUp({ email, password, options: { emailRedirectTo: home() } })
  if (error) throw explain(error)
  if (!data.session) return false
  await syncNow()
  return true
}

export async function askNewPassword(email: string) {
  const { error } = await auth.resetPasswordForEmail(email, { redirectTo: home() })
  if (error) throw explain(error)
}

export async function saveNewPassword(password: string) {
  const { error } = await auth.updateUser({ password })
  if (error) throw explain(error)
  recovery = false
  notify()
}

/** Проверка перед удалением и заменой прогресса: за открытым сайтом может сидеть другой человек. */
export async function checkPassword(password: string) {
  const { data } = await auth.getSession()
  const email = data.session?.user.email
  if (!email) throw new Error(EXPIRED)
  const { error } = await auth.signInWithPassword({ email, password })
  if (error) throw error.code === 'invalid_credentials' ? new Error('Пароль не подходит.') : explain(error)
}

/** true — в аккаунт отправлено всё, что есть в браузере. */
export async function allSent(): Promise<boolean> {
  await syncNow()
  return state.status === 'ok' && readLink()?.base === text(getProgress())
}

/** Выход убирает прогресс из браузера: он остаётся в аккаунте, а следующий человек начнёт с чистого листа. */
export async function signOut() {
  clearTimeout(timer)
  // Сначала закрываем вход, иначе идущая синхронизация вернула бы прогресс обратно.
  await auth.signOut({ scope: 'local' })
  try {
    // Без связи библиотека оставляет вход открытым.
    localStorage.removeItem(SESSION_KEY)
  } catch {
    // Хранилище закрыто: удалять нечего.
  }
  saveLink(null)
  update(emptyProgress)
  set({ status: 'off' })
}

/** Заменяет прогресс целиком, без слияния: из файла или пустым. */
export function replaceProgress(next: Progress) {
  const link = readLink()
  if (link) saveLink({ ...link, replaced: true })
  update(() => next)
}

export function startSync() {
  // Прежний вход по токену GitHub заменён аккаунтом: токену незачем лежать в браузере.
  try {
    localStorage.removeItem('soc1line.sync')
  } catch {
    // Хранилище закрыто: удалять нечего.
  }
  auth.onAuthStateChange((event) => {
    if (event === 'PASSWORD_RECOVERY') {
      recovery = true
      location.hash = '#/account'
      notify()
    }
    // Библиотека просит не вызывать её методы прямо отсюда.
    if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') setTimeout(() => void syncNow())
  })
  if (fromMail) void openMailLink()
  // В соседней вкладке вышли из аккаунта.
  addEventListener('storage', (e) => {
    if (e.key === KEY && !readLink()) void syncNow()
  })
  onProgress(() => {
    const link = readLink()
    if (!link) return
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (text(getProgress()) !== readLink()?.base) void syncNow()
    }, PAUSE)
  })
  // Вернулись на вкладку — забираем сделанное на другом устройстве, ушли — отдаём своё.
  document.addEventListener('visibilitychange', () => void syncNow())
  addEventListener('online', () => void syncNow())
  void syncNow()
}

async function openMailLink() {
  // Наши письма ведут прямо на сайт (token_hash) и работают в любом браузере. Со ссылкой code справляется сама библиотека.
  const query = new URLSearchParams(location.search)
  const token_hash = query.get('token_hash')
  let { error } = await auth.initialize()
  if (token_hash) {
    // Ссылка одноразовая: убираем её из адреса, чтобы обновление страницы не показало ошибку.
    history.replaceState(null, '', location.pathname + location.hash)
    const type = query.get('type') === 'recovery' ? 'recovery' : 'email'
    ;({ error } = await auth.verifyOtp({ token_hash, type }))
    if (!error) {
      location.hash = '#/account'
      return
    }
  } else {
    const { data } = await auth.getSession()
    if (!error && data.session) return
    history.replaceState(null, '', location.pathname)
  }
  mailFailed = true
  location.hash = '#/account'
  notify()
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const useSync = () => useSyncExternalStore(subscribe, () => state)
/** Ученик пришёл по ссылке «забыли пароль»: пора задать новый. */
export const useRecovery = () => useSyncExternalStore(subscribe, () => recovery)
/** Ссылка из письма не сработала. */
export const useMailFailed = () => useSyncExternalStore(subscribe, () => mailFailed)
