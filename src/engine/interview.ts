import { z } from 'zod'
import raw from '../../content/interview.json'
import type { Progress } from './progress'
import { shuffled } from './shuffle'

const text = z.string().trim().min(1)

export const interviewSchema = z.array(
  z.strictObject({
    id: z.string().regex(/^[a-z-]+$/),
    topic: text,
    question: text,
    /** Урок, где об этом рассказано. */
    lesson: z.string().nullable(),
    answer: z.string().min(100),
    /** Что должно прозвучать. По этим пунктам ученик проверяет себя сам. */
    points: z.array(text).min(2).max(5),
  }),
)

export type InterviewQuestion = z.infer<typeof interviewSchema>[number]

export const questions = raw as InterviewQuestion[]
export const topics = [...new Set(questions.map((q) => q.topic))]
export const ANSWER_SECONDS = 90
export const ROUND = 5

/** Сначала вопросы без ответа, затем самые слабые, затем самые давние. */
export function pickRound(p: Progress, topic: string | null, seed: string, size = ROUND): InterviewQuestion[] {
  const pool = questions.filter((q) => topic === null || q.topic === topic)
  const order = shuffled(pool.length, seed).map((i) => pool[i]!)
  const weight = (q: InterviewQuestion) => p.interview[q.id]?.share ?? -1
  const day = (q: InterviewQuestion) => p.interview[q.id]?.day ?? ''
  return order.sort((a, b) => weight(a) - weight(b) || day(a).localeCompare(day(b))).slice(0, size)
}

export const MOCK_SIZE = 10
const INTRO = 'me-intro'
const ABOUT = 'О себе'
/** Порядок тем, как на настоящей встрече: от общего к случаям из работы. */
const PLAN = ['Теория ИБ', 'Сети', 'Linux', 'Windows', 'Атаки', 'Работа SOC', 'Работа SOC', 'Расследования']

/** Вопросы по урокам, которые уже пройдены, и те, что к урокам не привязаны. */
export const studied = (p: Progress) => questions.filter((q) => !q.lesson || p.lessons[q.lesson]?.done)

/** Пробное собеседование: сначала «Расскажите о себе», потом по вопросу на тему, в конце ещё один личный. */
export function pickMock(pool: InterviewQuestion[], seed: string): InterviewQuestion[] {
  const free = shuffled(pool.length, seed)
    .map((i) => pool[i]!)
    .filter((q) => q.id !== INTRO)
  const take = (match: (q: InterviewQuestion) => boolean) => {
    const at = free.findIndex(match)
    return at === -1 ? [] : free.splice(at, 1)
  }
  const last = take((q) => q.topic === ABOUT)
  const middle = PLAN.flatMap((topic) => take((q) => q.topic === topic))
  // Пройдено мало уроков: добираем тем, что есть.
  while (middle.length < PLAN.length && free.length) middle.push(free.shift()!)
  middle.sort((a, b) => PLAN.indexOf(a.topic) - PLAN.indexOf(b.topic))
  return [...pool.filter((q) => q.id === INTRO), ...middle, ...last].slice(0, MOCK_SIZE)
}
