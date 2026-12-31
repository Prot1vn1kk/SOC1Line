import { z } from 'zod'

export const PASS_SHARE = 0.8
/** Через сколько дней вопрос возвращается на повторение. */
export const REVIEW_DAYS = [1, 3, 7] as const
const ATTEMPTS_KEPT = 10
/** Столько ответов за день нужно, чтобы день попал в серию. */
export const DAILY_GOAL = 5

const day = z.iso.date()
const picks = z.record(z.string(), z.number().int().min(0))

/** В первой версии курса не было шага «Linux» (номер 3): сдвигаем сохранённый шаг. */
function addLinuxStep(raw: unknown) {
  if (typeof raw !== 'object' || raw === null || 'labs' in raw) return raw
  const old = raw as { step?: unknown }
  return { ...old, step: typeof old.step === 'number' && old.step >= 3 ? old.step + 1 : old.step, labs: {} }
}

export const progressSchema = z.object({
  version: z.literal(1),
  lessons: z.record(
    z.string(),
    z.preprocess(
      addLinuxStep,
      z.object({
        step: z.number().int().min(0),
        /** Номер прохождения: от него зависит порядок вариантов. */
        pass: z.number().int().min(1),
        answers: picks,
        /** Собранные пары: ключ «задание:номер пары», значение — собрана ли с первой попытки. */
        matches: z.record(z.string(), z.boolean()),
        /** Задания терминала: true — выполнено без подсказки. */
        labs: z.record(z.string(), z.boolean()),
        note: z.string(),
        selfRating: z.number().int().min(0).max(5).nullable(),
        done: z.boolean(),
      }),
    ),
  ),
  /** Последние ответы по навыку: 1 — верно с первой попытки, 0 — ошибка. */
  skills: z.record(z.string(), z.array(z.union([z.literal(0), z.literal(1)])).max(ATTEMPTS_KEPT)),
  tests: z.record(
    z.string(),
    z.object({
      pass: z.number().int().min(1),
      draft: picks,
      finished: z.boolean(),
      best: z.number().min(0).max(1).nullable(),
      skipped: z.boolean(),
    }),
  ),
  /** Повторение: ключ «урок#вопрос». */
  review: z.record(z.string(), z.object({ stage: z.number().int().min(0).max(2), due: day })),
  /** Сколько ответов дано за день: «ГГГГ-ММ-ДД» → число. По ним считается серия. */
  days: z.record(day, z.number().int().min(0)).default({}),
  /** «Смена аналитика»: ответы по алертам в том порядке, в котором их брали. */
  shifts: z
    .record(
      z.string(),
      z.object({
        pass: z.number().int().min(1),
        answers: z.record(z.string(), z.array(z.number().int().min(0).max(2)).length(4)),
        best: z.number().int().min(0).nullable(),
      }),
    )
    .default({}),
  /** Тренажёр SIEM: задания каждого дела, true — выполнено с первой попытки и без подсказки. */
  siem: z
    .record(z.string(), z.object({ pass: z.number().int().min(1), done: z.record(z.string(), z.boolean()) }))
    .default({}),
  /** Пробные собеседования: день и средняя доля названного, старые первыми. */
  mocks: z.array(z.object({ day, share: z.number().min(0).max(1) })).default([]),
  /** Тренировка собеседования: доля названных пунктов в последнем ответе. */
  interview: z
    .record(z.string(), z.object({ share: z.number().min(0).max(1), tries: z.number().int().min(1), day }))
    .default({}),
})

export type Progress = z.infer<typeof progressSchema>
export type LessonProgress = Progress['lessons'][string]
export type TestProgress = Progress['tests'][string]

export const emptyProgress = (): Progress => ({
  version: 1,
  lessons: {},
  skills: {},
  tests: {},
  review: {},
  days: {},
  shifts: {},
  siem: {},
  mocks: [],
  interview: {},
})

export const newLesson = (pass = 1): LessonProgress => ({
  step: 0,
  pass,
  answers: {},
  matches: {},
  labs: {},
  note: '',
  selfRating: null,
  done: false,
})

export const newTest = (): TestProgress => ({
  pass: 1,
  draft: {},
  finished: false,
  best: null,
  skipped: false,
})

/** Дата в часовом поясе ученика, ГГГГ-ММ-ДД. */
export function localDay(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function addDays(from: string, days: number): string {
  const [y = 0, m = 1, d = 1] = from.split('-').map(Number)
  return localDay(new Date(y, m - 1, d + days))
}

export function addAttempts(p: Progress, skill: string, results: boolean[], today = localDay()): Progress {
  const old = p.skills[skill] ?? []
  const next = [...old, ...results.map((ok) => (ok ? 1 : 0) as 0 | 1)].slice(-ATTEMPTS_KEPT)
  return {
    ...p,
    skills: { ...p.skills, [skill]: next },
    days: { ...p.days, [today]: (p.days[today] ?? 0) + results.length },
  }
}

/** Оценка 0–5: доля верных среди последних 10 ответов. null — ответов ещё нет. */
export function skillScore(p: Progress, skill: string): number | null {
  const list = p.skills[skill]
  if (!list?.length) return null
  return Math.round((list.filter(Boolean).length / list.length) * 5)
}

export const reviewKey = (lesson: string, question: string) => `${lesson}#${question}`

/** Ставит вопросы пройденного урока на повторение. Уже стоящие в очереди не трогает. */
export function scheduleLesson(p: Progress, lesson: string, questions: string[], today: string): Progress {
  const review = { ...p.review }
  for (const q of questions) {
    review[reviewKey(lesson, q)] ??= { stage: 0, due: addDays(today, REVIEW_DAYS[0]) }
  }
  return { ...p, review }
}

export const dueReviews = (p: Progress, today: string) =>
  Object.keys(p.review)
    .filter((k) => p.review[k]!.due <= today)
    .sort()

/**
 * Верный ответ: 1 → 3 → 7 дней, затем вопрос закреплён. Ошибка возвращает на 1 день.
 * Верный ответ раньше срока ничего не меняет: так тренировка слабых мест не сбивает повторение.
 */
export function answerReview(p: Progress, key: string, ok: boolean, today: string): Progress {
  const card = p.review[key]
  if (!card || (ok && card.due > today)) return p
  const review = { ...p.review }
  if (!ok) review[key] = { stage: 0, due: addDays(today, REVIEW_DAYS[0]) }
  else if (card.stage >= REVIEW_DAYS.length - 1) delete review[key]
  else review[key] = { stage: card.stage + 1, due: addDays(today, REVIEW_DAYS[card.stage + 1]!) }
  return { ...p, review }
}

export const testPassed = (t: TestProgress | undefined) => (t?.best ?? 0) >= PASS_SHARE

/** Модуль открыт, если тест предыдущего сдан или проверка пропущена. */
export function moduleOpen(p: Progress, moduleIds: string[], id: string): boolean {
  const i = moduleIds.indexOf(id)
  if (i <= 0) return true
  const previous = p.tests[moduleIds[i - 1]!]
  return testPassed(previous) || Boolean(previous?.skipped)
}

export interface Streak {
  current: number
  best: number
  today: number
}

/** Серия — дни подряд, в которые выполнена цель. Сегодняшний незакрытый день серию не обрывает. */
export function streak(p: Progress, today: string): Streak {
  const met = (d: string) => (p.days[d] ?? 0) >= DAILY_GOAL
  let current = 0
  for (let d = met(today) ? today : addDays(today, -1); met(d); d = addDays(d, -1)) current++
  let best = 0
  let run = 0
  let previous = ''
  for (const d of Object.keys(p.days).filter(met).sort()) {
    run = previous && addDays(previous, 1) === d ? run + 1 : 1
    best = Math.max(best, run)
    previous = d
  }
  return { current, best, today: p.days[today] ?? 0 }
}

/** Неделя с понедельника по воскресенье, в которую входит today. */
export function weekOf(today: string): string[] {
  const [y = 0, m = 1, d = 1] = today.split('-').map(Number)
  const monday = -((new Date(y, m - 1, d).getDay() + 6) % 7)
  return Array.from({ length: 7 }, (_, i) => addDays(today, monday + i))
}

const size = (o: object) => Object.keys(o).length

function further<T>(a: T, b: T, rank: (x: T) => number[]): T {
  const ra = rank(a)
  const rb = rank(b)
  const i = ra.findIndex((v, n) => v !== rb[n])
  return i === -1 || ra[i]! > rb[i]! ? a : b
}

function join<T>(a: Record<string, T>, b: Record<string, T>, pick: (x: T, y: T) => T): Record<string, T> {
  const out = { ...a }
  for (const [k, v] of Object.entries(b)) out[k] = k in a ? pick(a[k]!, v) : v
  return out
}

/** Объединяет прогресс двух устройств, если занимались на обоих без связи. Пройденное не теряется. */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const review = join(a.review, b.review, (x, y) => further(x, y, (r) => [Date.parse(r.due), r.stage]))
  for (const k of Object.keys(review)) {
    const lesson = k.split('#')[0]!
    // Урок пройден на обоих, а вопроса на одном уже нет: там его закрепили.
    if (a.lessons[lesson]?.done && b.lessons[lesson]?.done && !(k in a.review && k in b.review)) delete review[k]
  }
  return {
    version: 1,
    lessons: join(a.lessons, b.lessons, (x, y) => {
      const best = further(x, y, (l) => [l.pass, Number(l.done), l.step, size(l.answers) + size(l.matches) + size(l.labs)])
      return { ...best, note: best.note || x.note || y.note }
    }),
    skills: join(a.skills, b.skills, (x, y) => (y.length > x.length ? y : x)),
    tests: join(a.tests, b.tests, (x, y) => ({
      ...further(x, y, (t) => [t.pass, Number(t.finished), size(t.draft)]),
      best: x.best === null && y.best === null ? null : Math.max(x.best ?? 0, y.best ?? 0),
      skipped: x.skipped || y.skipped,
    })),
    review,
    days: join(a.days, b.days, Math.max),
    shifts: join(a.shifts, b.shifts, (x, y) => ({
      ...further(x, y, (s) => [s.pass, size(s.answers)]),
      best: x.best === null && y.best === null ? null : Math.max(x.best ?? 0, y.best ?? 0),
    })),
    siem: join(a.siem, b.siem, (x, y) => further(x, y, (s) => [s.pass, size(s.done)])),
    mocks: b.mocks.length > a.mocks.length ? b.mocks : a.mocks,
    interview: join(a.interview, b.interview, (x, y) => further(x, y, (i) => [Date.parse(i.day), i.tries])),
  }
}
