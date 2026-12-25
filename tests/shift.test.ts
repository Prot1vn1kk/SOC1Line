import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { interviewSchema, pickRound, questions } from '../src/engine/interview'
import { emptyProgress, mergeProgress, progressSchema } from '../src/engine/progress'
import { modulesSchema } from '../src/engine/schema'
import { createShell, run } from '../src/engine/shell'
import { grade, points, rank, SHIFT_MAX, shiftOpen, shifts, shiftSchema, VERDICTS } from '../src/engine/shift'

const json = (file: string) => JSON.parse(readFileSync(join(import.meta.dirname, '..', 'content', file), 'utf8'))
const best = (s: (typeof shifts)[number], first = s.first.alert) =>
  Object.fromEntries(
    [...s.alerts].sort((a, b) => Number(b.id === first) - Number(a.id === first)).map((a) => [a.id, [VERDICTS.indexOf(a.verdict.answer), 0, 0, a.escalate.answer ? 0 : 1]]),
  )

describe('смена аналитика', () => {
  it('файл соответствует схеме', () => {
    expect(shiftSchema.safeParse(json('shift.json')).error?.issues ?? []).toEqual([])
  })
  it.each(shifts.flatMap((s) => s.alerts.map((a) => ({ s, a, id: a.id }))))('$id: подсказанные команды находят доказательство', ({ s, a }) => {
    for (const l of a.look) {
      const r = run(createShell(s.scenario), l.command)
      expect(r.err, l.command).toBe('')
      expect(r.out, l.command).toContain(l.shows)
    }
  })
  it('верный вариант нельзя угадать по длине', () => {
    const lists = shifts.flatMap((s) => s.alerts.flatMap((a) => [a.evidence, a.action]))
    const longest = lists.filter((o) => o.slice(1).every((x) => x.text.length < o[0]!.text.length))
    expect(longest.length / lists.length).toBeLessThan(0.35)
  })
  it('очки: всё верно — максимум, не та очередь — минус одно', () => {
    for (const s of shifts) {
      expect(points(s, best(s))).toBe(SHIFT_MAX)
      const other = s.alerts.find((a) => a.id !== s.first.alert)!.id
      expect(points(s, best(s, other))).toBe(SHIFT_MAX - 1)
    }
    expect(grade(shifts[0]!.alerts[0]!, [2, 1, 1, 1])).toEqual([false, false, false, false])
  })
  it('смены открываются по порядку, звание растёт', () => {
    const p = emptyProgress()
    expect(shifts.map((s) => shiftOpen(p, s.id))).toEqual([true, false, false])
    expect(rank(p).title).toBe('Новичок')
    const all = { ...p, shifts: Object.fromEntries(shifts.map((s) => [s.id, { pass: 1, answers: {}, best: SHIFT_MAX }])) }
    expect(rank(all)).toMatchObject({ title: 'Начальник смены', next: undefined })
  })
})

describe('собеседование', () => {
  it('файл соответствует схеме, уроки существуют', () => {
    expect(interviewSchema.safeParse(json('interview.json')).error?.issues ?? []).toEqual([])
    const keys = modulesSchema.parse(json('modules.json')).flatMap((m) => m.lessons.map((l) => `${m.id}/${l.id}`))
    for (const q of questions) if (q.lesson) expect(keys, q.id).toContain(q.lesson)
    expect(new Set(questions.map((q) => q.id)).size).toBe(questions.length)
  })
  it('сначала новые вопросы, потом слабые', () => {
    const p = emptyProgress()
    for (const q of questions.slice(2)) p.interview[q.id] = { share: 1, tries: 1, day: '2026-12-25' }
    p.interview[questions[5]!.id]!.share = 0.2
    const ids = pickRound(p, null, 'x').map((q) => q.id)
    expect(new Set(ids.slice(0, 2))).toEqual(new Set(questions.slice(0, 2).map((q) => q.id)))
    expect(ids[2]).toBe(questions[5]!.id)
  })
})

describe('прогресс смены и собеседования', () => {
  it('старый прогресс без новых полей открывается', () => {
    const { shifts: _s, interview: _i, ...old } = emptyProgress()
    expect(progressSchema.parse(old)).toEqual(emptyProgress())
  })
  it('объединение двух устройств сохраняет лучшее, порядок алертов не меняется', () => {
    const a = emptyProgress()
    const b = emptyProgress()
    a.shifts.morning = { pass: 1, answers: { 'A-202': [0, 0, 0, 0] }, best: 15 }
    b.shifts.morning = { pass: 2, answers: { 'A-203': [1, 0, 0, 1], 'A-201': [0, 0, 0, 0] }, best: 11 }
    a.interview['net-osi'] = { share: 0.3, tries: 1, day: '2026-12-25' }
    b.interview['net-osi'] = { share: 1, tries: 2, day: '2026-12-26' }
    const m = progressSchema.parse(JSON.parse(JSON.stringify(mergeProgress(a, b))))
    expect(m.shifts.morning).toEqual({ ...b.shifts.morning, best: 15 })
    expect(Object.keys(m.shifts.morning!.answers)[0]).toBe('A-203')
    expect(m.interview['net-osi']!.share).toBe(1)
  })
})
