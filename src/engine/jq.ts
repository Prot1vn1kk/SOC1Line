import { ShellError } from './shellError'

/** Небольшая часть jq: поля, select, сравнения, списки и объекты. */
type Json = null | boolean | number | string | Json[] | { [key: string]: Json }
type Filter = (v: Json) => Json[]

const LEX = /\s*("(?:\\.|[^"\\])*"|\d+(?:\.\d+)?|@[a-z]+|\.[A-Za-z_]\w*|\.\[\]|\[\]|[A-Za-z_]\w*|[=!<>]=|[.|,()[\]{}:<>+])/y
const same = (a: Json, b: Json) => JSON.stringify(a) === JSON.stringify(b)
const yes = (v: Json) => v !== null && v !== false
const fail = () => new ShellError('jq: error: syntax error', "Программу берут в одинарные кавычки: jq '.user' файл или jq 'select(.id == 4625)' файл")

function compile(program: string): Filter {
  const tokens: string[] = []
  LEX.lastIndex = 0
  while (program.slice(LEX.lastIndex).trim()) {
    const m = LEX.exec(program)
    if (!m) throw fail()
    tokens.push(m[1]!)
  }
  let i = 0
  const take = (t: string) => {
    if (tokens[i++] !== t) throw fail()
  }
  const pipe = (): Filter => {
    const a = comma()
    if (tokens[i] !== '|') return a
    i++
    const b = pipe()
    return (v) => a(v).flatMap(b)
  }
  const comma = (): Filter => {
    const list = [or()]
    while (tokens[i] === ',') (i++, list.push(or()))
    return (v) => list.flatMap((f) => f(v))
  }
  /** Правая часть and и or не считается, если ответ уже ясен по левой: так же делает настоящий jq. */
  const lazy = (a: Filter, b: Filter, stop: boolean): Filter => (v) => a(v).flatMap((x) => (yes(x) === stop ? [stop] : b(v).map(yes)))
  const each = (a: Filter, b: Filter, op: (x: Json, y: Json) => Json): Filter => (v) => a(v).flatMap((x) => b(v).map((y) => op(x, y)))
  const or = (): Filter => {
    let a = and()
    while (tokens[i] === 'or') (i++, (a = lazy(a, and(), true)))
    return a
  }
  const and = (): Filter => {
    let a = compare()
    while (tokens[i] === 'and') (i++, (a = lazy(a, compare(), false)))
    return a
  }
  const compare = (): Filter => {
    const a = term()
    const op = tokens[i]
    if (!op || !['==', '!=', '<', '<=', '>', '>='].includes(op)) return a
    i++
    const less = (x: Json, y: Json) => (typeof x === typeof y && x !== null && y !== null ? x < y : false)
    return each(a, term(), (x, y) =>
      op === '==' ? same(x, y) : op === '!=' ? !same(x, y) : op === '<' ? less(x, y) : op === '>' ? less(y, x) : op === '<=' ? !less(y, x) : !less(x, y),
    )
  }
  const get = (key: string): Filter => (v) => {
    if (v === null) return [null]
    if (typeof v !== 'object' || Array.isArray(v)) throw new ShellError(`jq: error: Cannot index ${Array.isArray(v) ? 'array' : typeof v} with "${key}"`, 'Это поле есть не у всего. Список сначала раскрывают через .[]')
    return [v[key] ?? null]
  }
  const items: Filter = (v) => {
    if (typeof v !== 'object' || v === null) throw new ShellError('jq: error: Cannot iterate over this value', '.[] работает только со списком.')
    return Object.values(v) as Json[]
  }
  const term = (): Filter => {
    let f = base()
    for (;;) {
      const t = tokens[i]
      const [prev, step] = [f, t === '[]' || t === '.[]' ? items : t && /^\.\w/.test(t) ? get(t.slice(1)) : null]
      if (!step) return f
      i++
      f = (v) => prev(v).flatMap(step)
    }
  }
  const base = (): Filter => {
    const t = tokens[i++]
    if (t === undefined) throw fail()
    if (t === '.') return (v) => [v]
    if (t === '.[]') return items
    if (/^\.\w/.test(t)) return get(t.slice(1))
    if (t.startsWith('"')) {
      const text = JSON.parse(t) as string
      return () => [text]
    }
    if (/^\d/.test(t)) return () => [Number(t)]
    if (t === 'true' || t === 'false' || t === 'null') return () => [JSON.parse(t) as Json]
    if (t === '(') {
      const f = pipe()
      take(')')
      return f
    }
    if (t === '[') {
      if (tokens[i] === ']') return (i++, () => [[]])
      const f = pipe()
      take(']')
      return (v) => [f(v)]
    }
    if (t === '{') {
      const parts: [string, Filter][] = []
      while (tokens[i] !== '}') {
        const raw = tokens[i++]
        if (!raw || !/^["\w]/.test(raw)) throw fail()
        const key = raw.startsWith('"') ? (JSON.parse(raw) as string) : raw
        if (tokens[i] === ':') (i++, parts.push([key, term()]))
        else parts.push([key, get(key)])
        if (tokens[i] === ',') i++
        else if (tokens[i] !== '}') throw fail()
      }
      i++
      return (v) => [Object.fromEntries(parts.map(([k, f]) => [k, f(v)[0] ?? null]))]
    }
    if (t === '@tsv' || t === '@csv') {
      return (v) => {
        if (!Array.isArray(v)) throw new ShellError(`jq: error: ${t} needs an array`, `Сначала соберите список: jq -r '[.time, .user] | ${t}'`)
        return [v.map((x) => (t === '@csv' && typeof x === 'string' ? `"${x}"` : x === null ? '' : String(x))).join(t === '@tsv' ? '\t' : ',')]
      }
    }
    if (t === 'length') return (v) => [v === null ? 0 : typeof v === 'object' ? Object.keys(v).length : String(v).length]
    if (t === 'keys') return (v) => [Object.keys(v ?? {}).sort()]
    if (t === 'not') return (v) => [!yes(v)]
    if (['select', 'contains', 'test', 'startswith', 'endswith'].includes(t)) {
      take('(')
      const f = pipe()
      take(')')
      if (t === 'select') return (v) => (f(v).some(yes) ? [v] : [])
      return (v) => {
        const want = f(v)[0]
        if (typeof v !== 'string' || typeof want !== 'string') throw new ShellError(`jq: error: ${t} needs a string`, `Поле пустое или это число. Сначала отберите события, где поле есть.`)
        return [t === 'contains' ? v.includes(want) : t === 'startswith' ? v.startsWith(want) : t === 'endswith' ? v.endsWith(want) : new RegExp(want).test(v)]
      }
    }
    throw new ShellError(`jq: error: ${t}/0 is not defined`, 'В имитации есть поля, select, contains, test, length, keys, @tsv и @csv.')
  }
  const f = pipe()
  if (i < tokens.length) throw fail()
  return f
}

export function jq(program: string, input: string, raw: boolean, compact: boolean): string[] {
  const filter = compile(program)
  let values: Json[]
  try {
    values = [JSON.parse(input) as Json]
  } catch {
    try {
      values = input.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l) as Json)
    } catch {
      throw new ShellError('jq: parse error: Invalid numeric literal', 'Это не JSON. jq понимает только его.')
    }
  }
  return values.flatMap(filter).map((v) => (raw && typeof v === 'string' ? v : JSON.stringify(v, null, compact ? 0 : 2)))
}
