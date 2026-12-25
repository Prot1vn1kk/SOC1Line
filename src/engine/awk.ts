import { ShellError } from './shellError'

/** Небольшая часть awk: столбцы, условия, сумма. Массивов и циклов нет. */
type Value = string | number
interface State {
  line: string
  fields: string[]
  nr: number
  vars: Record<string, Value>
}
type Expr = (s: State) => Value

const LEX = /\s*(\d+(?:\.\d+)?|"(?:\\.|[^"\\])*"|[A-Za-z_]\w*|\+\+|\+=|&&|\|\||[=!<>]=|!~|[~<>+\-*/%$(),;{}=!])/y
const fail = () =>
  new ShellError('awk: syntax error', "Проверьте программу. Пример: awk '{print $1, $3}' файл или awk '$3 > 100 {print $1}' файл")
const num = (v: Value) => (typeof v === 'number' ? v : Number.parseFloat(v) || 0)
const str = (v: Value) => (typeof v === 'number' ? String(Number(v.toFixed(6))) : v)
const numeric = (v: Value) => typeof v === 'number' || /^\s*-?\d+(\.\d+)?\s*$/.test(v)
const truthy = (v: Value) => (typeof v === 'number' ? v !== 0 : numeric(v) ? num(v) !== 0 : v !== '')

function compile(program: string) {
  let at = 0
  let tok = ''
  const next = () => {
    LEX.lastIndex = at
    const m = LEX.exec(program)
    if (!m) {
      if (program.slice(at).trim() && !program.slice(at).trim().startsWith('/')) throw fail()
      tok = program.slice(at).trim() ? '/' : ''
      if (tok) at = program.indexOf('/', at) + 1
    } else (tok = m[1]!), (at = LEX.lastIndex)
  }
  /** Слово меняется внутри next(), поэтому сравниваем через функцию. */
  const is = (...t: string[]) => t.includes(tok)
  const take = (t: string) => {
    if (tok !== t) throw fail()
    next()
  }
  const regex = (): RegExp => {
    const m = /^((?:\\.|[^/\\])*)\//.exec(program.slice(at))
    if (tok !== '/' || !m) throw fail()
    at += m[0].length
    next()
    try {
      return new RegExp(m[1]!)
    } catch {
      throw fail()
    }
  }

  const primary = (): Expr => {
    if (tok === '(') {
      next()
      const e = expr()
      take(')')
      return e
    }
    if (tok === '!') {
      next()
      const e = primary()
      return (s) => (truthy(e(s)) ? 0 : 1)
    }
    if (tok === '/') {
      const re = regex()
      return (s) => (re.test(s.line) ? 1 : 0)
    }
    if (tok === '$') {
      next()
      const e = primary()
      return (s) => {
        const n = num(e(s))
        return n === 0 ? s.line : (s.fields[n - 1] ?? '')
      }
    }
    if (/^\d/.test(tok)) {
      const n = Number(tok)
      next()
      return () => n
    }
    if (tok.startsWith('"')) {
      const text = tok.slice(1, -1).replace(/\\t/g, '\t').replace(/\\n/g, '\n').replace(/\\(.)/g, '$1')
      next()
      return () => text
    }
    if (/^[A-Za-z_]/.test(tok)) {
      const name = tok
      next()
      return (s) => (name === 'NR' ? s.nr : name === 'NF' ? s.fields.length : (s.vars[name] ?? ''))
    }
    throw fail()
  }
  const binary = (inner: () => Expr, ops: Record<string, (a: Value, b: Value) => Value>) => (): Expr => {
    let left = inner()
    while (Object.hasOwn(ops, tok)) {
      const op = ops[tok]!
      next()
      const [a, b] = [left, inner()]
      left = (s) => op(a(s), b(s))
    }
    return left
  }
  const mul = binary(primary, { '*': (a, b) => num(a) * num(b), '/': (a, b) => num(a) / num(b), '%': (a, b) => num(a) % num(b) })
  const add = binary(mul, { '+': (a, b) => num(a) + num(b), '-': (a, b) => num(a) - num(b) })
  const joined = (): Expr => {
    let left = add()
    while (tok && /^["$(\w]/.test(tok)) {
      const [a, b] = [left, add()]
      left = (s) => str(a(s)) + str(b(s))
    }
    return left
  }
  const order = (a: Value, b: Value) => (numeric(a) && numeric(b) ? num(a) - num(b) : str(a) < str(b) ? -1 : str(a) > str(b) ? 1 : 0)
  const compare = (): Expr => {
    const left = joined()
    if (tok === '~' || tok === '!~') {
      const no = tok === '!~'
      next()
      const re = is('/') ? regex() : new RegExp(tok.slice(1, -1))
      if (tok.startsWith('"')) next()
      return (s) => (re.test(str(left(s))) !== no ? 1 : 0)
    }
    const ops: Record<string, (d: number) => boolean> = {
      '==': (d) => d === 0, '!=': (d) => d !== 0, '<': (d) => d < 0, '<=': (d) => d <= 0, '>': (d) => d > 0, '>=': (d) => d >= 0,
    }
    const op = ops[tok]
    if (!op) return left
    next()
    const right = joined()
    return (s) => (op(order(left(s), right(s))) ? 1 : 0)
  }
  const and = binary(compare, { '&&': (a, b) => (truthy(a) && truthy(b) ? 1 : 0) })
  const expr = binary(and, { '||': (a, b) => (truthy(a) || truthy(b) ? 1 : 0) })

  type Step = (s: State, out: string[]) => void
  const statement = (): Step => {
    if (tok === 'print') {
      next()
      const items: Expr[] = []
      while (tok && !is(';', '}')) {
        items.push(expr())
        if (is(',')) next()
      }
      return (s, out) => out.push(items.length ? items.map((e) => str(e(s))).join(' ') : s.line)
    }
    if (!/^[A-Za-z_]\w*$/.test(tok)) throw fail()
    const name = tok
    next()
    if (tok === '++') {
      next()
      return (s) => (s.vars[name] = num(s.vars[name] ?? 0) + 1)
    }
    const plus = tok === '+='
    if (!plus && tok !== '=') throw fail()
    next()
    const e = expr()
    return (s) => (s.vars[name] = plus ? num(s.vars[name] ?? 0) + num(e(s)) : e(s))
  }

  const rules: { when: 'BEGIN' | 'END' | Expr | null; steps: Step[] }[] = []
  next()
  while (tok) {
    let when: 'BEGIN' | 'END' | Expr | null = null
    if (tok === 'BEGIN' || tok === 'END') (when = tok), next()
    else if (tok !== '{') when = expr()
    const steps: Step[] = []
    if (is('{')) {
      next()
      while (!is('}')) {
        if (!tok) throw fail()
        steps.push(statement())
        while (is(';')) next()
      }
      next()
    } else steps.push((s, out) => out.push(s.line))
    rules.push({ when, steps })
    while (is(';')) next()
  }
  return rules
}

export function awk(program: string, input: string[], separator?: string): string[] {
  const rules = compile(program)
  const out: string[] = []
  const s: State = { line: '', fields: [], nr: 0, vars: {} }
  const all = (kind: 'BEGIN' | 'END') => rules.filter((r) => r.when === kind).forEach((r) => r.steps.forEach((f) => f(s, out)))
  all('BEGIN')
  for (const line of input) {
    s.line = line
    s.nr++
    s.fields = separator === undefined || separator === ' ' ? line.trim().split(/\s+/).filter(Boolean) : line.split(separator)
    for (const r of rules) {
      if (typeof r.when === 'string' || (r.when && !truthy(r.when(s)))) continue
      r.steps.forEach((f) => f(s, out))
    }
  }
  all('END')
  return out
}
