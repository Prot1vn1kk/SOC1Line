import { describe, expect, it } from 'vitest'
import {
  addAttempts,
  addDays,
  answerReview,
  dueReviews,
  emptyProgress,
  moduleOpen,
  newTest,
  progressSchema,
  scheduleLesson,
  skillScore,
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

describe('перенос прогресса', () => {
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
    p.lessons[key] = { step: 4, pass: 1, answers: {}, matches: {}, note: 'личное', selfRating: 2, done: true }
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
