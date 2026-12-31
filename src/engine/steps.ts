import type { LessonProgress } from './progress'

export const STEPS = ['Теория', 'Вопросы', 'Практика', 'Linux', 'Своими словами', 'Итог'] as const
export const LAST_STEP = STEPS.length - 1

/** Какая доля времени урока остаётся, если открыт этот шаг. */
const LEFT = [1, 0.65, 0.55, 0.4, 0.1, 0]

/** Сколько минут осталось до конца урока, с точностью до пяти. */
export function minutesLeft(minutes: number, own: Pick<LessonProgress, 'step' | 'done'> | undefined): number {
  if (own?.done) return 0
  return Math.max(5, Math.round((minutes * LEFT[Math.min(own?.step ?? 0, LAST_STEP - 1)]!) / 5) * 5)
}
