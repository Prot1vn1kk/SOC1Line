import { describe, expect, it } from 'vitest'
import {
  addAttempts,
  addDays,
  answerReview,
  dueReviews,
  emptyProgress,
  mergeProgress,
  moduleOpen,
  newLesson,
  newTest,
  progressSchema,
  scheduleLesson,
  skillScore,
  streak,
  weekOf,
} from '../src/engine/progress'
import { shuffled } from '../src/engine/shuffle'
import { chatReport, parseProgress } from '../src/storage/transfer'

const today = '2026-12-30'

describe('оценка навыка', () => {
  it('нет ответов — нет оценки', () => expect(skillScore(emptyProgress(), 'a')).toBeNull())
  it('доля верных, умноженная на 5', () => {
    expect(skillScore(addAttempts(emptyProgress(), 'a', [true, true, true, false]), 'a')).toBe(4)
    expect(skillScore(addAttempts(emptyProgress(), 'a', [false]), 'a')).toBe(0)
  })
  it('учитываются только последние 10 ответов', () => {
    let p = addAttempts(emptyProgress(), 'a', Array(10).fill(false))
    p = addAttempts(p, 'a', Array(10).fill(true))
    expect(p.skills.a).toHaveLength(10)
    expect(skillScore(p, 'a')).toBe(5)
  })
})

describe('повторение', () => {
  const start = scheduleLesson(emptyProgress(), 'm/l', ['q1'], today)
  const key = 'm/l#q1'

  it('даты считаются через границу года', () => expect(addDays(today, 3)).toBe('2027-01-02'))
  it('первый раз — через 1 день', () => {
    expect(dueReviews(start, today)).toEqual([])
    expect(dueReviews(start, '2026-12-31')).toEqual([key])
  })
  it('верные ответы: 1 → 3 → 7 дней → закреплено', () => {
    let p = answerReview(start, key, true, '2026-12-31')
    expect(p.review[key]?.due).toBe('2027-01-03')
    p = answerReview(p, key, true, '2027-01-03')
    expect(p.review[key]?.due).toBe('2027-01-10')
    p = answerReview(p, key, true, '2027-01-10')
    expect(p.review[key]).toBeUndefined()
  })
  it('ошибка возвращает на 1 день', () => {
    let p = answerReview(start, key, true, '2026-12-31')
    p = answerReview(p, key, false, '2027-01-03')
    expect(p.review[key]).toEqual({ stage: 0, due: '2027-01-04' })
  })
  it('повторное прохождение урока не сбрасывает срок', () => {
    const p = answerReview(start, key, true, '2026-12-31')
    expect(scheduleLesson(p, 'm/l', ['q1'], '2027-01-01').review[key]?.due).toBe('2027-01-03')
  })
})

describe('открытие модулей', () => {
  const ids = ['a', 'b']
  const withTest = (t: object) => ({ ...emptyProgress(), tests: { a: { ...newTest(), ...t } } })
  it('первый открыт всегда, второй закрыт до теста', () => {
    expect(moduleOpen(emptyProgress(), ids, 'a')).toBe(true)
    expect(moduleOpen(emptyProgress(), ids, 'b')).toBe(false)
  })
  it('порог 80%: 12 из 15 хватает, 11 из 15 — нет', () => {
    expect(moduleOpen(withTest({ best: 12 / 15 }), ids, 'b')).toBe(true)
    expect(moduleOpen(withTest({ best: 11 / 15 }), ids, 'b')).toBe(false)
  })
  it('проверку можно пропустить', () => expect(moduleOpen(withTest({ skipped: true }), ids, 'b')).toBe(true))
})

describe('серия дней', () => {
  const p = (days: Record<string, number>) => ({ ...emptyProgress(), days })
  it('ответы копятся за день', () => {
    const q = addAttempts(addAttempts(emptyProgress(), 'a', [true, false], today), 'b', [true], today)
    expect(streak(q, today).today).toBe(3)
  })
  it('незакрытый сегодняшний день серию не обрывает, вчерашний пропуск — обрывает', () => {
    expect(streak(p({ '2026-12-28': 5, '2026-12-29': 9, '2026-12-30': 2 }), today)).toEqual({ current: 2, best: 2, today: 2 })
    expect(streak(p({ '2026-12-28': 5, '2026-12-29': 4 }), today).current).toBe(0)
  })
  it('серия идёт через Новый год, лучшая запоминается', () => {
    const days = { '2026-12-20': 5, '2026-12-21': 5, '2026-12-22': 5, '2026-12-31': 5, '2027-01-01': 5 }
    expect(streak(p(days), '2027-01-01')).toEqual({ current: 2, best: 3, today: 5 })
  })
  it('неделя начинается с понедельника', () => {
    expect(weekOf('2026-12-30')[0]).toBe('2026-12-28')
    expect(weekOf('2027-01-03')).toEqual(weekOf('2026-12-28'))
  })
})

describe('слияние двух устройств', () => {
  const lesson = (x: object) => ({ ...newLesson(), ...x })
  it('берёт дальше пройденный урок и не теряет чужие', () => {
    const a = { ...emptyProgress(), lessons: { x: lesson({ step: 5, done: true }), y: lesson({ step: 1 }) } }
    const b = { ...emptyProgress(), lessons: { x: lesson({ step: 2, note: 'текст' }), z: lesson({ step: 3 }) } }
    const m = mergeProgress(a, b)
    expect(m.lessons.x).toMatchObject({ step: 5, done: true, note: 'текст' })
    expect(Object.keys(m.lessons).sort()).toEqual(['x', 'y', 'z'])
    expect(progressSchema.parse(m)).toEqual(m)
  })
  it('лучший результат теста, пропуск и дни сохраняются', () => {
    const a = { ...emptyProgress(), tests: { t: { ...newTest(), best: 0.6 } }, days: { [today]: 3 } }
    const b = { ...emptyProgress(), tests: { t: { ...newTest(), best: 0.9, skipped: true } }, days: { [today]: 7 } }
    const m = mergeProgress(a, b)
    expect(m.tests.t).toMatchObject({ best: 0.9, skipped: true })
    expect(m.days[today]).toBe(7)
  })
  it('закреплённый на одном устройстве вопрос не возвращается', () => {
    const done = { ...emptyProgress(), lessons: { x: lesson({ done: true }) } }
    expect(mergeProgress(scheduleLesson(done, 'x', ['q'], today), done).review).toEqual({})
    expect(mergeProgress(scheduleLesson(done, 'x', ['q'], today), emptyProgress()).review['x#q']).toBeDefined()
  })
  it('слияние с самим собой ничего не меняет', () => {
    const p = scheduleLesson(addAttempts(emptyProgress(), 'a', [true], today), 'm/l', ['q1'], today)
    expect(mergeProgress(p, p)).toEqual(p)
  })
})

describe('перенос прогресса', () => {
  it('прогресс из первой версии: шаги после практики сдвигаются, ответы целы', () => {
    const old = { step: 4, pass: 1, answers: { q: 1 }, matches: {}, note: '', selfRating: 4, done: true }
    const { days: _, ...rest } = emptyProgress()
    const p = parseProgress(JSON.stringify({ ...rest, lessons: { x: old, y: { ...old, step: 2, done: false } } }))
    expect(p.lessons.x).toMatchObject({ step: 5, answers: { q: 1 }, labs: {} })
    expect(p.lessons.y!.step).toBe(2)
    expect(p.days).toEqual({})
  })
  it('экспорт и импорт возвращают те же данные', () => {
    const p = scheduleLesson(addAttempts(emptyProgress(), 'a', [true]), 'm/l', ['q1'], today)
    expect(parseProgress(JSON.stringify(p))).toEqual(p)
  })
  it.each(['', 'не json', '{}', '{"version":2}'])('чужой файл отклоняется: %s', (raw) =>
    expect(() => parseProgress(raw)).toThrow('не изменён'),
  )
  it('пустой прогресс проходит свою схему', () => expect(progressSchema.parse(emptyProgress())).toEqual(emptyProgress()))
  it('отчёт для чата называет слабую тему', () => {
    const key = '00-start/01-computer'
    const p = addAttempts(emptyProgress(), key, [false, false])
    p.lessons[key] = { step: 4, pass: 1, answers: {}, matches: {}, labs: {}, note: 'личное', selfRating: 2, done: true }
    const text = chatReport(p, today)
    expect(text).toContain('Слабые темы: Устройство компьютера')
    expect(text).not.toContain('личное')
  })
})

describe('порядок вариантов', () => {
  it('постоянный для одного прохождения и содержит все варианты', () => {
    expect(shuffled(4, 'x')).toEqual(shuffled(4, 'x'))
    expect([...shuffled(4, 'x')].sort()).toEqual([0, 1, 2, 3])
  })
  it('первый вариант не застревает на одном месте', () => {
    const places = new Set(Array.from({ length: 40 }, (_, i) => shuffled(4, `q${i}`).indexOf(0)))
    expect(places.size).toBe(4)
  })
})
