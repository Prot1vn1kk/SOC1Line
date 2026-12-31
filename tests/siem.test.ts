import { describe, expect, it } from 'vitest'
import { allLessons } from '../src/engine/content'
import { compareWith, emptyView, histogram, sameAnswer, select, topValues } from '../src/engine/siem'
import { cases } from '../src/siem/cases'
import { FIELDS } from '../src/siem/events'

/** Сколько событий обещают тексты заданий. */
const PROMISED: Record<string, number> = {
  'first/field': 9,
  'first/and': 5,
  'first/not': 4,
  'spray/hacked': 1,
  'spray/trail': 8,
  'mail/powershell': 6,
  'mail/parent': 1,
  'mail/encoded': 3,
  'mail/address': 1,
  'beacon/beacons': 48,
  'beacon/big': 4,
  'beacon/exfil': 1,
}

describe('тренажёр SIEM', () => {
  it('дела и задания названы по-разному, уроки существуют', () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length)
    for (const c of cases) {
      expect(new Set(c.tasks.map((t) => t.id)).size).toBe(c.tasks.length)
      for (const l of c.lessons) expect(allLessons.map((x) => x.key)).toContain(l)
    }
  })

  it.each(cases)('$id: журнал ровный: время внутри границ, по порядку, все поля описаны', (c) => {
    const events = c.events()
    expect(events.length).toBeGreaterThan(80)
    expect(c.events()).toEqual(events)
    const times = events.map((e) => String(e['@timestamp']))
    expect(times).toEqual([...times].sort())
    expect(times[0]! >= c.from && times.at(-1)! < c.to).toBe(true)
    for (const e of events) for (const f of Object.keys(e)) expect(Object.keys(FIELDS)).toContain(f)
  })

  it.each(cases)('$id: адреса и сайты только учебные', (c) => {
    for (const e of c.events()) {
      for (const [field, value] of Object.entries(e)) {
        if (field.endsWith('.ip') || field === 'vpn.assigned_ip') expect(value).toMatch(/^(192\.168\.10|10\.8\.0|192\.0\.2|198\.51\.100|203\.0\.113)\.\d+$|^127\.0\.0\.1$/)
        if (field === 'url.domain' || field === 'dns.question.name') expect(value).toMatch(/\.example$/)
      }
    }
  })

  const tasks = cases.flatMap((c) => c.tasks.map((task) => ({ key: `${c.id}/${task.id}`, c, task })))

  it.each(tasks)('$key: решение находит события', ({ key, c, task }) => {
    const events = c.events()
    const found = select(events, { ...emptyView, query: task.solution })
    expect(found.length).toBeGreaterThan(0)
    expect(found.length).toBeLessThan(events.length)
    if (key in PROMISED) expect(found.length).toBe(PROMISED[key])
    expect(compareWith(events, found, task)).toEqual({ extra: 0, missing: 0 })
  })

  it.each(tasks.filter(({ task }) => task.type === 'answer'))('$key: ответ — самое частое значение, и оно одно', ({ c, task }) => {
    if (task.type !== 'answer') return
    const { top } = topValues(select(c.events(), { ...emptyView, query: task.solution }), task.field)
    expect(top[0]![0]).toBe(task.answer)
    expect(top[1]?.[1] ?? 0).toBeLessThan(top[0]![1])
    expect(sameAnswer(task, ` ${task.answer.toUpperCase().replaceAll('.', '[.]')} `)).toBe(true)
    // Подсказка не выдаёт ответ сразу.
    expect(task.hint).not.toContain(task.answer)
  })

  it.each(tasks.filter(({ task }) => task.type === 'choice'))('$key: три варианта, у каждого объяснение', ({ task }) => {
    if (task.type !== 'choice') return
    expect(task.options).toHaveLength(3)
    for (const o of task.options) expect(o.why.length).toBeGreaterThan(30)
  })

  it('верный вариант редко бывает самым длинным', () => {
    const choices = tasks.flatMap(({ task }) => (task.type === 'choice' ? [task.options] : []))
    const longest = choices.filter((o) => o[0]!.text.length > Math.max(o[1]!.text.length, o[2]!.text.length))
    expect(longest.length).toBeLessThan(choices.length / 2)
  })

  it('числа из объяснений сходятся с журналом', () => {
    const count = (id: string, query: string) => select(cases.find((c) => c.id === id)!.events(), { ...emptyView, query }).length
    expect(count('spray', 'source.ip: 203.0.113.77')).toBe(24)
    expect(count('spray', 'source.ip: 203.0.113.77 and event.outcome: failure')).toBe(23)
    expect(count('spray', 'source.ip: 203.0.113.77 and user.name: gromov')).toBe(3)
    expect(count('mail', 'destination.ip: 198.51.100.23 and host.name: hr-01')).toBe(7)
    expect(count('beacon', 'source.ip: 192.168.10.52 and source.bytes: 312')).toBe(48)
  })

  it('график: не больше 24 столбиков, ни одно событие не потеряно', () => {
    for (const c of cases) {
      const events = c.events()
      const bars = histogram(events, c.from, c.to)
      expect(bars.length).toBeLessThanOrEqual(24)
      expect(bars.reduce((n, b) => n + b.count, 0)).toBe(events.length)
      const zoom = histogram(events, bars[3]!.from, bars[3]!.to)
      expect(zoom.reduce((n, b) => n + b.count, 0)).toBe(bars[3]!.count)
    }
  })

  it('фильтр «кроме» убирает значение, но оставляет записи без этого поля', () => {
    const events = cases[0]!.events()
    const without = select(events, { ...emptyView, filters: [{ field: 'event.code', value: '4625', not: true }] })
    expect(without).toHaveLength(events.length - 9)
  })
})
