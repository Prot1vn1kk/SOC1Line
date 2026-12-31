import { allLessons, modules, readyIds } from './content'
import { dueReviews, moduleOpen, testPassed, type Progress } from './progress'
import { LAST_STEP, minutesLeft, STEPS } from './steps'
import { weakSpots } from './weak'

export interface TodayItem {
  to: string
  title: string
  note: string
  minutes: number
}

const PER_REVIEW = 0.75
const TEST_MINUTES = 10
const DRILL_MINUTES = 5

/** Урок, на котором остановились, а если такого нет — следующий по порядку. */
export function nextLesson(p: Progress) {
  const todo = allLessons.filter((l) => !p.lessons[l.key]?.done && moduleOpen(p, readyIds, l.module.id))
  return todo.find((l) => p.lessons[l.key]) ?? todo[0]
}

export const nextTest = (p: Progress) =>
  modules.find((m) => m.lessons.length > 0 && !testPassed(p.tests[m.id]) && !p.tests[m.id]?.skipped)

/** Дела на сегодня: повторение, самая слабая тема, следующий урок или тест. */
export function todayPlan(p: Progress, today: string): TodayItem[] {
  const items: TodayItem[] = []
  const due = dueReviews(p, today).length
  if (due) items.push({ to: '/review', title: `Повторить: ${due}`, note: 'Вопросы из пройденных уроков', minutes: Math.ceil(due * PER_REVIEW) })

  const lesson = nextLesson(p)
  const test = nextTest(p)
  if (lesson) {
    const own = p.lessons[lesson.key]
    items.push({
      to: `/lesson/${lesson.key}`,
      title: `${lesson.number} ${lesson.title}`,
      note: own ? `Вы остановились на шаге «${STEPS[Math.min(own.step, LAST_STEP)]}»` : 'Следующий урок',
      minutes: minutesLeft(lesson.minutes, own),
    })
  } else if (test) {
    items.push({ to: `/test/${test.id}`, title: `Тест модуля «${test.title}»`, note: 'Все уроки модуля пройдены', minutes: TEST_MINUTES })
  }
  const weak = weakSpots(p)[0]
  if (weak) items.push({ to: weak.to, title: weak.title, note: `Слабое место: ${weak.reason}`, minutes: DRILL_MINUTES })
  return items
}

/** «35 мин», «2 ч 10 мин». */
export function duration(minutes: number): string {
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return [h && `${h} ч`, (m || !h) && `${m} мин`].filter(Boolean).join(' ')
}
