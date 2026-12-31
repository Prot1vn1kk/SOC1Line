/**
 * Поиск на языке DQL (OpenSearch Dashboards, Wazuh) для тренажёра SIEM.
 * Умеет: поле: значение, «звёздочку», кавычки, скобки, and / or / not, сравнения и сети вида 10.0.0.0/8.
 * Описание языка: https://docs.opensearch.org/latest/dashboards/dql/
 */
export type SiemEvent = Record<string, string | number>

export class DqlError extends Error {}

export interface Query {
  test: (e: SiemEvent) => boolean
  /** Поля, которые упомянуты в запросе: по ним страница подсказывает опечатки. */
  fields: string[]
}

type Test = Query['test']
type Token = { type: 'word' | 'phrase' | 'op'; text: string }

/** Поля с обычным текстом: в них ищут по словам, в остальных значение должно совпасть целиком. */
const TEXT_FIELDS = new Set(['message'])
export const isIp = (field: string) => field.endsWith('.ip')

function tokenize(source: string): Token[] {
  const tokens: Token[] = []
  let i = 0
  while (i < source.length) {
    const c = source[i]!
    if (/\s/.test(c)) {
      i++
    } else if (c === '"' || c === '«' || c === '“') {
      const close = c === '"' ? '"' : c === '«' ? '»' : '”'
      let text = ''
      for (i++; i < source.length && source[i] !== close; i++) {
        if (source[i] === '\\' && i + 1 < source.length) i++
        text += source[i]
      }
      if (i >= source.length) throw new DqlError('Не хватает закрывающей кавычки.')
      i++
      tokens.push({ type: 'phrase', text })
    } else if (c === '<' || c === '>') {
      const text = source[i + 1] === '=' ? `${c}=` : c
      i += text.length
      tokens.push({ type: 'op', text })
    } else if (c === '(' || c === ')' || c === ':') {
      i++
      tokens.push({ type: 'op', text: c })
    } else if (c === '{' || c === '}') {
      throw new DqlError('Фигурные скобки здесь не нужны. Условия объединяют круглыми: ( ).')
    } else {
      let text = ''
      for (; i < source.length && !/[\s():<>"{}]/.test(source[i]!); i++) {
        if (source[i] === '\\' && i + 1 < source.length) i++
        text += source[i]
      }
      tokens.push({ type: 'word', text })
    }
  }
  return tokens
}

const isWord = (t: Token | undefined, text: string) => t?.type === 'word' && t.text.toLowerCase() === text
const isLogic = (t: Token | undefined) => isWord(t, 'and') || isWord(t, 'or') || isWord(t, 'not')
const isOp = (t: Token | undefined, ...ops: string[]) => t?.type === 'op' && ops.includes(t.text)
const isCompare = (t: Token | undefined) => isOp(t, '<', '>', '<=', '>=')

export function parseQuery(source: string): Query {
  const tokens = tokenize(source)
  const fields: string[] = []
  let at = 0

  const all: Test = () => true
  if (!tokens.length || (tokens.length === 1 && tokens[0]!.type === 'word' && tokens[0]!.text === '*')) return { test: all, fields }

  function either(): Test {
    let left = both()
    while (isWord(tokens[at], 'or')) {
      at++
      const [a, b] = [left, both()]
      left = (e) => a(e) || b(e)
    }
    return left
  }

  function both(): Test {
    let left = negated()
    while (isWord(tokens[at], 'and')) {
      at++
      const [a, b] = [left, negated()]
      left = (e) => a(e) && b(e)
    }
    return left
  }

  function negated(): Test {
    if (!isWord(tokens[at], 'not')) return single()
    at++
    const inner = negated()
    return (e) => !inner(e)
  }

  function single(): Test {
    const t = tokens[at]
    if (!t) throw new DqlError('Запрос оборван: после and, or или not нужно условие.')
    if (isLogic(t)) throw new DqlError(`Перед «${t.text}» не хватает условия.`)
    if (isOp(t, '(')) {
      at++
      const inner = either()
      closeBracket()
      return inner
    }
    if (isOp(t, ':', '<', '>', '<=', '>=')) throw new DqlError(`Перед «${t.text}» нужно имя поля, например user.name.`)
    if (isOp(t, ')')) throw new DqlError('Лишняя закрывающая скобка.')
    if (isOp(tokens[at + 1], ':')) {
      at += 2
      fields.push(t.text)
      return fieldValue(t.text)
    }
    if (isCompare(tokens[at + 1])) {
      const op = tokens[at + 1]!.text
      const value = tokens[at + 2]
      if (!value || value.type === 'op') throw new DqlError(`После «${op}» нужно число или время.`)
      at += 3
      fields.push(t.text)
      return compare(t.text, op, value.text)
    }
    if (/^={1,2}$/.test(tokens[at + 1]?.text ?? '') || /^[\w@.]+={1,2}/.test(t.text)) {
      throw new DqlError('Поле и значение разделяет двоеточие, а не «=»: user.name: gromov')
    }
    return anywhere()
  }

  function closeBracket() {
    if (!isOp(tokens[at], ')')) throw new DqlError('Не хватает закрывающей скобки.')
    at++
  }

  /** Слова без поля ищутся во всех полях, между словами подразумевается or. */
  function anywhere(): Test {
    const parts: Token[] = []
    while (tokens[at] && tokens[at]!.type !== 'op' && !isLogic(tokens[at]) && !isOp(tokens[at + 1], ':') && !isCompare(tokens[at + 1])) parts.push(tokens[at++]!)
    return (e) => Object.entries(e).some(([field, value]) => parts.some((part) => matches(field, value, part, true)))
  }

  function fieldValue(field: string): Test {
    if (isOp(tokens[at], '(')) {
      at++
      const inner = valueList(field)
      closeBracket()
      return inner
    }
    const first = tokens[at]
    if (!first || first.type === 'op' || isLogic(first)) throw new DqlError(`После «${field}:» нужно значение.`)
    at++
    if (first.type === 'phrase') return has(field, first)
    // Несколько слов без кавычек — одно значение: process.name: какое то имя.
    let text = first.text
    while (tokens[at]?.type === 'word' && !isLogic(tokens[at])) {
      if (isOp(tokens[at + 1], ':') || isCompare(tokens[at + 1])) throw new DqlError(`Между условиями нужно and или or: перед «${tokens[at]!.text}».`)
      text += ` ${tokens[at++]!.text}`
    }
    if (isOp(tokens[at], ':')) throw new DqlError('Значение с двоеточием возьмите в кавычки.')
    return has(field, { type: 'word', text })
  }

  /** Список в скобках: event.code: (4624 or 4625). */
  function valueList(field: string): Test {
    const term = (): Test => {
      if (isWord(tokens[at], 'not')) {
        at++
        const inner = term()
        return (e) => !inner(e)
      }
      if (isOp(tokens[at], '(')) {
        at++
        const inner = valueList(field)
        closeBracket()
        return inner
      }
      const t = tokens[at]
      if (!t || t.type === 'op' || isLogic(t)) throw new DqlError('В скобках нужны значения через or: (4624 or 4625).')
      at++
      return has(field, t)
    }
    let left = term()
    while (!isOp(tokens[at], ')')) {
      if (!tokens[at]) throw new DqlError('Не хватает закрывающей скобки.')
      // Без слова между значениями DQL подразумевает or.
      const and = isWord(tokens[at], 'and')
      if (and || isWord(tokens[at], 'or')) at++
      const [a, b] = [left, term()]
      left = and ? (e) => a(e) && b(e) : (e) => a(e) || b(e)
    }
    return left
  }

  function has(field: string, value: Token): Test {
    if (isIp(field) && value.type === 'word' && value.text !== '*' && value.text.includes('*')) {
      throw new DqlError(`В полях с IP-адресом звёздочка не работает. Напишите сеть: ${field}: "192.168.10.0/24"`)
    }
    return (e) => field in e && matches(field, e[field]!, value, false)
  }

  const result = either()
  const rest = tokens[at]
  if (isOp(rest, ')')) throw new DqlError('Лишняя закрывающая скобка.')
  if (rest) throw new DqlError(`Между условиями нужно and или or: перед «${rest.text}».`)
  return { test: result, fields }
}

/** Регистр в имитации не важен, чтобы не спотыкаться о него. В настоящей системе у большинства полей он важен. */
function matches(field: string, value: string | number, wanted: Token, loose: boolean): boolean {
  const have = String(value).toLowerCase()
  const want = wanted.text.toLowerCase()
  if (wanted.type === 'phrase') {
    if (isIp(field) && want.includes('/')) return inNetwork(have, want)
    return TEXT_FIELDS.has(field) ? have.includes(want) : have === want
  }
  if (want === '*') return true
  if (isIp(field) && want.includes('/')) return inNetwork(have, want)
  if (want.includes('*')) {
    // Поиск без поля ходит и по IP-адресам: там звёздочку просто не применяем.
    if (loose && isIp(field)) return false
    const r = new RegExp(`^${want.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`)
    return TEXT_FIELDS.has(field) ? words(have).some((w) => r.test(w)) : r.test(have)
  }
  if (TEXT_FIELDS.has(field)) return want.split(' ').some((w) => words(have).includes(w))
  return have === want
}

const words = (text: string) => text.split(/[\s,;()"]+/).map((w) => w.replace(/[.:]$/, ''))

function ipNumber(ip: string): number | null {
  const parts = ip.split('.').map(Number)
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null
  return parts.reduce((sum, n) => sum * 256 + n, 0)
}

function inNetwork(ip: string, network: string): boolean {
  const [base = '', bits = ''] = network.split('/')
  const a = ipNumber(ip)
  const b = ipNumber(base)
  const size = 2 ** (32 - Number(bits))
  if (a === null || b === null || !/^\d{1,2}$/.test(bits) || Number(bits) > 32) return false
  return Math.floor(a / size) === Math.floor(b / size)
}

function compare(field: string, op: string, raw: string): Test {
  const time = field === '@timestamp'
  const limit = time ? raw : Number(raw)
  if (time ? !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?)?$/.test(raw) : Number.isNaN(limit)) {
    throw new DqlError(time ? 'Время пишут в кавычках так: "2026-12-21T09:30".' : `После «${op}» нужно число.`)
  }
  return (e) => {
    const value = e[field]
    if (value === undefined || (!time && typeof value !== 'number')) return false
    // Время в журнале записано как ГГГГ-ММ-ДДTЧЧ:ММ:СС, такие строки сравниваются по порядку.
    if (op === '>') return value > limit
    if (op === '<') return value < limit
    if (op === '>=') return value >= limit
    return value <= limit
  }
}

/** Похожее поле для подсказки: username → user.name. */
export function similarField(field: string, known: string[]): string | null {
  const plain = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')
  const want = plain(field)
  if (!want) return null
  return (
    known.find((k) => plain(k) === want) ??
    known.find((k) => plain(k).endsWith(want) || plain(k).startsWith(want)) ??
    known.map((k) => [k, distance(plain(k), want)] as const).filter(([, d]) => d <= 2).sort((a, b) => a[1] - b[1])[0]?.[0] ??
    null
  )
}

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const next = [i]
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1]! + 1, row[j]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    row = next
  }
  return row[b.length]!
}
