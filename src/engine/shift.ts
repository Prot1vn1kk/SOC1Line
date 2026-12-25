import { z } from 'zod'
import raw from '../../content/shift.json'
import { labSchema, optionSchema } from './schema'
import type { Progress } from './progress'

const text = z.string().trim().min(1)
/** Первый вариант в файле всегда верный, на экране порядок другой. */
const options = z.array(optionSchema).length(3)

export const VERDICTS = ['real', 'expected', 'false'] as const

export const shiftSchema = z.array(
  z.strictObject({
    id: z.string().regex(/^[a-z]+$/),
    title: text,
    date: text,
    light: z.enum(['day', 'evening', 'night']),
    brief: text,
    scenario: labSchema.shape.scenario,
    /** Какой алерт нужно взять первым. */
    first: z.strictObject({ alert: text, why: text }),
    alerts: z
      .array(
        z.strictObject({
          id: z.string().regex(/^A-\d{3}$/),
          time: z.string().regex(/^\d{2}:\d{2}$/),
          level: z.enum(['high', 'medium', 'low']),
          host: text,
          title: text,
          rule: text,
          talk: z.strictObject({ who: z.enum(['Вера', 'Лапина', 'Громов', 'Титов']), text }),
          verdict: z.strictObject({ answer: z.enum(VERDICTS), why: text }),
          evidence: options,
          action: options,
          escalate: z.strictObject({ answer: z.boolean(), why: text }),
          /** Команды, которые находят доказательство, и что в их выводе важно. */
          look: z.array(z.strictObject({ command: text, shows: text })).min(1),
          after: text,
        }),
      )
      .length(4),
    outcome: z.strictObject({ good: text, bad: text }),
  }),
)

export type Shift = z.infer<typeof shiftSchema>[number]
export type ShiftAlert = Shift['alerts'][number]
/** Ответы по алерту: вердикт, доказательство, действие, эскалация (0 — нужна, 1 — нет). */
export type ShiftAnswer = number[]

export const shifts = raw as unknown as Shift[]

/** По очку за каждое из четырёх решений и одно за верную очередь. */
export const SHIFT_MAX = 17

export const grade = (a: ShiftAlert, answer: ShiftAnswer): boolean[] => [
  VERDICTS[answer[0]!] === a.verdict.answer,
  answer[1] === 0,
  answer[2] === 0,
  (answer[3] === 0) === a.escalate.answer,
]

export function points(shift: Shift, answers: Record<string, ShiftAnswer>): number {
  const own = shift.alerts.filter((a) => a.id in answers).reduce((n, a) => n + grade(a, answers[a.id]!).filter(Boolean).length, 0)
  return own + (Object.keys(answers)[0] === shift.first.alert ? 1 : 0)
}

const RANKS = [
  [0, 'Новичок'],
  [12, 'Стажёр'],
  [26, 'Дежурный'],
  [38, 'Старший дежурный'],
  [46, 'Начальник смены'],
] as const

/** Игровое звание по сумме лучших результатов. С настоящими должностями не связано. */
export function rank(p: Progress) {
  const total = shifts.reduce((n, s) => n + (p.shifts[s.id]?.best ?? 0), 0)
  const at = RANKS.findLastIndex(([from]) => total >= from)
  return { total, title: RANKS[at]![1], next: RANKS[at + 1] }
}

/** Смена открыта, когда закончена предыдущая. */
export const shiftOpen = (p: Progress, id: string) => {
  const before = shifts[shifts.findIndex((s) => s.id === id) - 1]
  return !before || p.shifts[before.id]?.best != null
}
