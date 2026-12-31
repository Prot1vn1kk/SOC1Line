import type { SiemTask } from '../siem/cases'
import { parseQuery, type SiemEvent } from './dql'

export interface Filter {
  field: string
  value: string
  not: boolean
}
export interface View {
  query: string
  filters: Filter[]
  /** Выбранный кусок времени: с начала включительно, до конца не включая. */
  range: [string, string] | null
}
export const emptyView: View = { query: '', filters: [], range: null }

const passes = (e: SiemEvent, f: Filter) => (f.field in e && String(e[f.field]) === f.value) !== f.not
const time = (e: SiemEvent) => String(e['@timestamp'])

/** Что останется на экране. Ошибка в запросе — DqlError. */
export function select(events: SiemEvent[], view: View): SiemEvent[] {
  const { test } = parseQuery(view.query)
  const { range, filters } = view
  return events.filter((e) => (!range || (time(e) >= range[0] && time(e) < range[1])) && filters.every((f) => passes(e, f)) && test(e))
}

/** Чего не хватает до ответа и что лишнее. */
export function compareWith(events: SiemEvent[], shown: SiemEvent[], task: SiemTask) {
  const wanted = new Set(select(events, { ...emptyView, query: task.solution }))
  const extra = shown.filter((e) => !wanted.has(e)).length
  return { extra, missing: wanted.size - (shown.length - extra) }
}

/** Ответ сравниваем без учёта регистра, кавычек и обезвреживания: 203[.]0[.]113[.]77. */
const clean = (s: string) => s.trim().toLowerCase().replace(/\[\.\]/g, '.').replace(/^["'«]+|["'».]+$/g, '')
export const sameAnswer = (task: Extract<SiemTask, { type: 'answer' }>, text: string) => clean(text) === clean(task.answer)

export const ms = (stamp: string) => Date.parse(`${stamp}Z`)
export const toStamp = (at: number) => new Date(at).toISOString().slice(0, 19)

const STEPS = [1, 2, 5, 10, 15, 20, 30, 60]
const MAX_BARS = 24

export interface Bar {
  from: string
  to: string
  count: number
}

/** Столбики графика: не больше 24, шаг — круглое число минут. */
export function histogram(events: SiemEvent[], from: string, to: string): Bar[] {
  const start = ms(from)
  const minutes = (ms(to) - start) / 60_000
  const step = (STEPS.find((s) => minutes / s <= MAX_BARS) ?? 60) * 60_000
  const bars = Array.from({ length: Math.ceil((minutes * 60_000) / step) }, (_, i): Bar => ({
    from: toStamp(start + i * step),
    to: toStamp(Math.min(start + (i + 1) * step, ms(to))),
    count: 0,
  }))
  for (const e of events) {
    const bar = bars[Math.floor((ms(time(e)) - start) / step)]
    if (bar) bar.count++
  }
  return bars
}

/** Частые значения поля, как в боковом списке Discover. */
export function topValues(events: SiemEvent[], field: string, limit = 5) {
  const counts = new Map<string, number>()
  for (const e of events) if (field in e) counts.set(String(e[field]), (counts.get(String(e[field])) ?? 0) + 1)
  const total = [...counts.values()].reduce((a, b) => a + b, 0)
  return { total, different: counts.size, top: [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit) }
}
