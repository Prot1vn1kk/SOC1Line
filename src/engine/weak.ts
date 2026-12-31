import { allLessons, INTERVIEW_TOPICS, linuxSkill, modules, SHIFT_SKILL, SIEM_SKILL } from './content'
import { PASS_SHARE, skillScore, testPassed, type Progress } from './progress'

export interface WeakSpot {
  id: string
  title: string
  /** На чём основан вывод: «верно 3 из 7 последних ответов». */
  reason: string
  /** Чем меньше, тем слабее: по этому числу строится порядок. */
  share: number
  /** Где это подтянуть. */
  to: string
}

/** С этой оценки и ниже тема считается слабой. */
const WEAK_SCORE = 3
const WEAK_ANSWERS = 0.6
/** По одной-двум ошибкам судить рано. */
const MIN_ANSWERS = 3

/** Темы, которые даются хуже всего: сначала самые слабые. */
export function weakSpots(p: Progress): WeakSpot[] {
  const found: WeakSpot[] = []
  const skill = (key: string, title: string, to: string) => {
    const score = skillScore(p, key)
    if (score === null || score > WEAK_SCORE) return
    const list = p.skills[key]!
    if (list.length < MIN_ANSWERS) return
    const right = list.filter(Boolean).length
    found.push({ id: key, title, to, share: right / list.length, reason: `верно ${right} из ${list.length} последних ответов` })
  }
  for (const l of allLessons) {
    skill(l.key, l.skill, `/review/${l.key}`)
    skill(linuxSkill(l.key), `Linux: ${l.linux.skill}`, `/review/${l.key}/linux`)
    const own = p.lessons[l.key]?.selfRating ?? null
    if (own !== null && own <= WEAK_SCORE) {
      found.push({
        id: `${l.key}:explain`,
        title: `${l.skill}: объяснить своими словами`,
        to: `/review/${l.key}/explain`,
        share: own / 5,
        reason: `вы оценили свой ответ на ${own} из 5`,
      })
    }
  }
  skill(SHIFT_SKILL, 'Смена аналитика: разбор алертов', '/shift')
  skill(SIEM_SKILL, 'Тренажёр SIEM: поиск событий', '/siem')
  for (const m of modules) {
    const t = p.tests[m.id]
    if (t?.best == null || testPassed(t)) continue
    found.push({
      id: `test:${m.id}`,
      title: `Тест модуля «${m.title}»`,
      to: `/test/${m.id}`,
      share: t.best,
      reason: `${Math.round(t.best * 100)}%, а нужно ${PASS_SHARE * 100}%`,
    })
  }
  for (const [prefix, topic] of Object.entries(INTERVIEW_TOPICS)) {
    const own = Object.entries(p.interview).flatMap(([id, i]) => (id.startsWith(`${prefix}-`) ? [i] : []))
    const share = own.reduce((n, i) => n + i.share, 0) / own.length
    if (own.length && share < WEAK_ANSWERS) {
      found.push({
        id: `interview:${topic}`,
        title: `Собеседование: ${topic}`,
        to: `/interview?topic=${encodeURIComponent(topic)}`,
        share,
        reason: `в ответах прозвучало ${Math.round(share * 100)}% нужного`,
      })
    }
  }
  return found.sort((a, b) => a.share - b.share)
}
