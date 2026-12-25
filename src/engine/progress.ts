import { z } from 'zod'

export const PASS_SHARE = 0.8
/** Через сколько дней вопрос возвращается на повторение. */
export const REVIEW_DAYS = [1, 3, 7] as const
const ATTEMPTS_KEPT = 10

const day = z.iso.date()
const picks = z.record(z.string(), z.number().int().min(0))

export const progressSchema = z.object({
  version: z.literal(1),
  lessons: z.record(
    z.string(),
    z.object({
      step: z.number().int().min(0),
      /** Номер прохождения: от него зависит порядок вариантов. */
      pass: z.number().int().min(1),
      answers: picks,
      /** Собранные пары: ключ «задание:номер пары», значение — собрана ли с первой попытки. */
      matches: z.record(z.string(), z.boolean()),
      note: z.string(),
      selfRating: z.number().int().min(0).max(5).nullable(),
      done: z.boolean(),
    }),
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
})

export const newLesson = (pass = 1): LessonProgress => ({
  step: 0,
  pass,
  answers: {},
  matches: {},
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

export function addAttempts(p: Progress, skill: string, results: boolean[]): Progress {
  const old = p.skills[skill] ?? []
  const next = [...old, ...results.map((ok) => (ok ? 1 : 0) as 0 | 1)].slice(-ATTEMPTS_KEPT)
  return { ...p, skills: { ...p.skills, [skill]: next } }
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

/** Верный ответ: 1 → 3 → 7 дней, затем вопрос закреплён. Ошибка возвращает на 1 день. */
export function answerReview(p: Progress, key: string, ok: boolean, today: string): Progress {
  const card = p.review[key]
  if (!card) return p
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
