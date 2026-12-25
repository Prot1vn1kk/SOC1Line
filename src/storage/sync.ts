import { useSyncExternalStore } from 'react'
import { mergeProgress, progressSchema, type Progress } from '../engine/progress'
import { getProgress, onProgress, update } from './store'

/**
 * Сохранение прогресса в секретном гисте ученика. Токен создаёт сам ученик, он хранится только
 * в этом браузере и отправляется только на api.github.com.
 */
const API = 'https://api.github.com'
const KEY = 'soc1line.sync'
export const SYNC_FILE = 'soc1line-progress.json'
const PAUSE = 3000

interface Link {
  token: string
  gist: string
  /** Прогресс на момент последней удачной синхронизации: по нему видно, кто изменился. */
  base: string
}

export type SyncState =
  | { status: 'off' }
  | { status: 'busy' }
  | { status: 'ok'; at: Date }
  | { status: 'error'; message: string; fatal: boolean }

const BAD_TOKEN = 'GitHub не принял токен: он введён с ошибкой, отозван или истёк.'

class SyncError extends Error {
  constructor(
    message: string,
    /** true — само не пройдёт, ученик должен что-то сделать. */
    readonly fatal: boolean,
  ) {
    super(message)
  }
}

let link = readLink()
let state: SyncState = link ? { status: 'busy' } : { status: 'off' }
const listeners = new Set<() => void>()

function set(next: SyncState) {
  state = next
  listeners.forEach((l) => l())
}

function readLink(): Link | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Link> | null
    return raw?.token && raw.gist ? { token: raw.token, gist: raw.gist, base: raw.base ?? '' } : null
  } catch {
    return null
  }
}

function saveLink(next: Link | null) {
  link = next
  if (next) localStorage.setItem(KEY, JSON.stringify(next))
  else localStorage.removeItem(KEY)
}

async function call<T>(token: string, path: string, method = 'GET', body?: object): Promise<T> {
  let r: Response
  try {
    r = await fetch(API + path, {
      method,
      // Без этого браузер до минуты отдаёт старый ответ.
      cache: 'no-store',
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'X-GitHub-Api-Version': '2022-11-28',
        ...(body && { 'Content-Type': 'application/json' }),
      },
      body: body && JSON.stringify(body),
    })
  } catch {
    throw new SyncError('Нет связи с GitHub. Прогресс сохранён в браузере и отправится позже.', false)
  }
  if (r.ok) return (await r.json()) as T
  if (r.status === 401) throw new SyncError(BAD_TOKEN, true)
  if (r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0')
    throw new SyncError('GitHub просит подождать: слишком много запросов. Повторю позже.', false)
  if (r.status === 403 || r.status === 404)
    throw new SyncError('Нет доступа к сохранению. Проверьте, что у токена есть разрешение Gists: Read and write.', true)
  throw new SyncError(`GitHub ответил ошибкой ${r.status}. Повторю позже.`, false)
}

interface Gist {
  id: string
  files: Record<string, { content?: string; truncated?: boolean } | undefined>
}

const text = (p: Progress) => JSON.stringify(progressSchema.parse(p))
const files = (content: string) => ({ files: { [SYNC_FILE]: { content } } })

let running = false
let again = false
let timer: ReturnType<typeof setTimeout> | undefined

export async function syncNow(): Promise<void> {
  if (!link) return
  if (running) {
    again = true
    return
  }
  running = true
  clearTimeout(timer)
  const current = link
  set({ status: 'busy' })
  try {
    const gist = await call<Gist>(current.token, `/gists/${current.gist}`)
    let remote: Progress
    try {
      remote = progressSchema.parse(JSON.parse(gist.files[SYNC_FILE]?.content ?? ''))
    } catch {
      throw new SyncError(`Сохранение на GitHub повреждено, поэтому оно не тронуто. Удалите гист с файлом ${SYNC_FILE} на gist.github.com и подключите синхронизацию снова.`, true)
    }
    if (link !== current) return
    const theirs = text(remote)
    const local = getProgress()
    const mine = text(local)
    const next = theirs === mine || theirs === current.base ? local : mine === current.base ? remote : mergeProgress(local, remote)
    const result = text(next)
    if (result !== mine) update(() => next)
    if (result !== theirs) await call(current.token, `/gists/${current.gist}`, 'PATCH', files(result))
    if (link !== current) return
    saveLink({ ...current, base: result })
    set({ status: 'ok', at: new Date() })
  } catch (e) {
    if (link !== current) return
    if (e instanceof SyncError) set({ status: 'error', message: e.message, fatal: e.fatal })
    else set({ status: 'error', message: 'Не удалось синхронизировать прогресс.', fatal: false })
  } finally {
    running = false
    if (again) {
      again = false
      void syncNow()
    }
  }
}

/** Возвращает true, если сохранение уже было и найдено. */
export async function connect(token: string): Promise<boolean> {
  // Другие символы браузер не даст отправить, и ошибка выглядела бы как обрыв связи.
  if (!/^\w+$/.test(token)) throw new SyncError(BAD_TOKEN, true)
  const list = await call<Gist[]>(token, '/gists?per_page=100')
  const found = list.find((g) => SYNC_FILE in g.files)
  if (found) saveLink({ token, gist: found.id, base: '' })
  else {
    const content = text(getProgress())
    const made = await call<Gist>(token, '/gists', 'POST', {
      description: 'Прогресс курса SOC1Line',
      public: false,
      ...files(content),
    })
    saveLink({ token, gist: made.id, base: content })
  }
  await syncNow()
  return Boolean(found)
}

export function disconnect() {
  clearTimeout(timer)
  saveLink(null)
  set({ status: 'off' })
}

export function startSync() {
  onProgress(() => {
    if (!link) return
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (link && text(getProgress()) !== link.base) void syncNow()
    }, PAUSE)
  })
  // Вернулись на вкладку — забираем сделанное на другом устройстве, ушли — отдаём своё.
  document.addEventListener('visibilitychange', () => void syncNow())
  addEventListener('online', () => void syncNow())
  void syncNow()
}

export const useSync = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => void listeners.delete(l)
    },
    () => state,
  )
