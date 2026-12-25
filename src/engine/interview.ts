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
