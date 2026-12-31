import { awk } from './awk'
import { git, type Repo } from './git'
import { jq } from './jq'
import { sha256 } from './sha256'
import { ShellError } from './shellError'
import { tshark, type Packet } from './tshark'

/**
 * Имитация терминала Linux для уроков. Ничего не запускает: файлы живут в памяти страницы,
 * а вывод системных и сетевых команд задан в файле урока.
 */
export interface Scenario {
  user: string
  host: string
  cwd: string
  /** Путь с «/» на конце — папка, без него — файл с текстом. Родительские папки создаются сами. */
  files: Record<string, string>
  /** Права и владелец, если отличаются от обычных: «640 root shadow». */
  access?: Record<string, string>
  processes?: { pid: number; ppid: number; user: string; command: string; cpu?: string }[]
  /** Готовый вывод команд. Значение «@другая команда» — тот же вывод. */
  commands?: Record<string, string>
  /** Удалённые репозитории для git clone: адрес → файлы и первый коммит. */
  /** Записи трафика для tshark: путь → пакеты. */
  captures?: Record<string, Packet[]>
  remotes?: Record<string, { files: Record<string, string>; message: string; author: string }>
}

interface Node {
  dir: boolean
  text: string
  mode: string
  owner: string
  group: string
}

export interface Shell {
  scenario: Scenario
  cwd: string
  nodes: Record<string, Node>
  processes: NonNullable<Scenario['processes']>
  /** Переменные bash. */
  vars?: Record<string, string>
  repos?: Record<string, Repo>
  gitConfig?: Record<string, string>
}

export interface Result {
  shell: Shell
  out: string
  /** Сообщение системы об ошибке, на английском, как в настоящем Linux. */
  err: string
  /** Пояснение по-русски. */
  hint: string
  clear?: boolean
}

const BUILTIN = [
  '[', 'awk', 'base64', 'bash', 'cat', 'cd', 'chmod', 'clear', 'cp', 'cut', 'date', 'diff', 'echo', 'find', 'git', 'grep', 'head', 'help', 'iconv', 'jq', 'kill', 'ls',
  'man', 'mkdir', 'mv', 'ps', 'pwd', 'rm', 'rmdir', 'sha256sum', 'sort', 'sudo', 'tail', 'touch', 'tshark', 'uniq', 'wc', 'whoami',
]

const HELP: Record<string, string> = {
  awk: "awk '{print $1, $3}' ФАЙЛ — столбцы 1 и 3; awk -F, '$3 > 100' ФАЙЛ — строки, где третий столбец больше 100, разделитель — запятая",
  bash: 'bash СКРИПТ [аргументы] — выполнить команды из файла по порядку',
  git: 'git init, add, commit -m, log --oneline, status, diff, push — история изменений папки',
  iconv: 'iconv -f UTF-16LE -t UTF-8 — перевести текст из двухбайтной записи Windows в обычную',
  jq: "jq '.user' ФАЙЛ — поле из JSON; jq 'select(.id == 4625)' ФАЙЛ — отобрать; -r без кавычек, -c в одну строку",
  base64: 'base64 ФАЙЛ — записать содержимое буквами и цифрами; base64 -d ФАЙЛ — вернуть обратно',
  cat: 'cat ФАЙЛ — показать файл целиком',
  cd: 'cd ПАПКА — перейти в папку; cd .. — на уровень выше; cd — в личную папку',
  chmod: 'chmod ПРАВА ФАЙЛ — изменить права, например chmod 600 key.txt',
  cp: 'cp ОТКУДА КУДА — скопировать файл; -r — вместе с папкой',
  cut: "cut -d ' ' -f 1 — взять из каждой строки первое поле, разделитель — пробел; cut -c 1-5 — символы с 1 по 5",
  date: 'date -u -d ВРЕМЯ +%FT%TZ — перевести время в UTC',
  diff: 'diff СТАРЫЙ НОВЫЙ — показать разные строки: < есть только в первом файле, > только во втором',
  echo: 'echo ТЕКСТ — напечатать текст; echo ТЕКСТ > ФАЙЛ — записать в файл',
  find: "find ПАПКА -name '*.log' — найти файлы по имени; -type f — только файлы; -perm 777 — по правам; -user ИМЯ — по владельцу",
  grep: 'grep ТЕКСТ ФАЙЛ — строки, где есть этот текст; -i без учёта регистра, -c посчитать, -v строки без него, -n с номерами, -l только имена файлов, -o только совпавшая часть, -E сложный шаблон, -f СПИСОК искать всё из файла, -A 2 и ещё 2 строки после, -B 2 — до, -r во всех файлах папки, -q ничего не печатать, только проверить',
  head: 'head -n 5 ФАЙЛ — первые 5 строк',
  kill: 'kill PID — попросить процесс завершиться',
  ls: 'ls ПАПКА — список файлов; -l подробно, -a вместе со скрытыми',
  man: 'man КОМАНДА — справка по команде',
  mkdir: 'mkdir ПАПКА — создать папку; -p — вместе с недостающими родительскими',
  mv: 'mv ОТКУДА КУДА — переместить или переименовать',
  ps: 'ps -ef — все процессы с номером родителя',
  pwd: 'pwd — показать, в какой вы папке',
  rm: 'rm ФАЙЛ — удалить файл без корзины; -r — папку с содержимым',
  rmdir: 'rmdir ПАПКА — удалить пустую папку',
  sort: "sort — отсортировать строки; -n как числа, -r в обратном порядке, -u без повторов; -t ',' -k 3 — по третьему столбцу",
  sudo: 'sudo КОМАНДА — выполнить одну команду с правами root',
  sha256sum: 'sha256sum ФАЙЛ — посчитать хеш SHA-256; sha256sum -c СПИСОК — сверить файлы со списком хешей',
  tshark: 'tshark -r ЗАПИСЬ -Y "ФИЛЬТР" — показать пакеты; -T fields -e ПОЛЕ — только поля; -q -z conv,ip — кто с кем говорил',
  tail: 'tail -n 5 ФАЙЛ — последние 5 строк',
  touch: 'touch ФАЙЛ — создать пустой файл',
  uniq: 'uniq -c — схлопнуть одинаковые соседние строки и посчитать их; сначала нужен sort',
  wc: 'wc -l ФАЙЛ — посчитать строки',
  whoami: 'whoami — имя текущего пользователя',
}

const home = (s: Scenario) => (s.user === 'root' ? '/root' : `/home/${s.user}`)

export function createShell(scenario: Scenario): Shell {
  const nodes: Shell['nodes'] = {}
  const owner = (path: string) => (path.startsWith(home(scenario)) ? scenario.user : 'root')
  const addDir = (path: string) => {
    if (nodes[path]) return
    if (path !== '/') addDir(parent(path))
    nodes[path] = { dir: true, text: '', mode: '755', owner: owner(path), group: owner(path) }
  }
  addDir('/')
  for (const d of ['/etc', '/home', '/root', '/tmp', '/usr', '/var/log', home(scenario), scenario.cwd]) addDir(d)
  nodes['/root']!.mode = '700'
  nodes['/tmp']!.mode = '777'
  for (const [raw, text] of Object.entries(scenario.files)) {
    if (raw.endsWith('/')) addDir(raw.slice(0, -1) || '/')
    else {
      addDir(parent(raw))
      nodes[raw] = { dir: false, text, mode: '644', owner: owner(raw), group: owner(raw) }
    }
  }
  for (const [path, value] of Object.entries(scenario.access ?? {})) {
    const [mode = '644', o = 'root', g = o] = value.split(' ')
    const node = nodes[path]
    if (!node) throw new Error(`access: нет пути ${path}`)
    nodes[path] = { ...node, mode, owner: o, group: g }
  }
  return { scenario, cwd: scenario.cwd, nodes, processes: scenario.processes ?? [] }
}

const parent = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/'
const base = (path: string) => path.slice(path.lastIndexOf('/') + 1)

export function resolvePath(shell: Pick<Shell, 'cwd' | 'scenario'>, raw: string): string {
  let path = raw
  if (path === '~' || path.startsWith('~/')) path = home(shell.scenario) + path.slice(1)
  if (!path.startsWith('/')) path = `${shell.cwd}/${path}`
  const parts: string[] = []
  for (const p of path.split('/')) {
    if (p === '..') parts.pop()
    else if (p && p !== '.') parts.push(p)
  }
  return `/${parts.join('/')}`
}

export function prompt(shell: Shell): string {
  const h = home(shell.scenario)
  const dir = shell.cwd === h ? '~' : shell.cwd.startsWith(`${h}/`) ? `~${shell.cwd.slice(h.length)}` : shell.cwd
  return `${shell.scenario.user}@${shell.scenario.host}:${dir}$`
}

/** Телефон любит подменять кавычки и тире «красивыми», терминал их не понимает. */
export const cleanInput = (line: string) =>
  line.replace(/[“”«»„]/g, '"').replace(/[‘’]/g, "'").replace(/—/g, '--').replace(/–/g, '-').replace(/\u00a0/g, ' ').trim()

type Token = { text: string; quoted: boolean } | { op: '|' | '>' | '>>' }

/** Конец куска, который начинается в i с кавычки или $( */
function skip(line: string, i: number): number {
  const c = line[i]!
  if (c === "'") return closing(line.indexOf("'", i + 1))
  if (c === '"') {
    for (let j = i + 1; j < line.length; j++) {
      if (line[j] === '\\') j++
      else if (line.startsWith('$(', j)) j = skip(line, j)
      else if (line[j] === '"') return j
    }
    return closing(-1)
  }
  for (let j = i + 2; j < line.length; j++) {
    if (line[j] === ')') return j
    if (line[j] === "'" || line[j] === '"' || line.startsWith('$(', j)) j = skip(line, j)
  }
  throw new ShellError('unexpected EOF while looking for matching `)\'', 'Скобка $( открыта, но не закрыта.')
}
function closing(at: number) {
  if (at === -1) throw new ShellError('unexpected EOF while looking for matching quote', 'Кавычка открыта, но не закрыта.')
  return at
}

/** Делит текст по разделителям, не заглядывая в кавычки и $( ). */
function split(text: string, separators: string[]): { text: string; after: string }[] {
  const parts: { text: string; after: string }[] = []
  let from = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "'" || text[i] === '"' || text.startsWith('$(', i)) i = skip(text, i)
    else {
      const sep = separators.find((x) => text.startsWith(x, i))
      if (sep === undefined) continue
      parts.push({ text: text.slice(from, i), after: sep })
      from = i + sep.length
      i = from - 1
    }
  }
  return [...parts, { text: text.slice(from), after: '' }]
}

/** Подставляет $имя, ${имя} и $(команда). Возвращает значение и место, где запись кончилась. */
function variable(line: string, i: number, ctx: Context): { value: string; end: number } | null {
  if (line.startsWith('$(', i)) {
    const end = skip(line, i)
    const inner: Run = { shell: ctx.shell, root: ctx.root, depth: ctx.depth + 1, out: [], ok: true }
    runText(inner, line.slice(i + 2, end))
    return { value: inner.out.join('\n').trimEnd(), end: end + 1 }
  }
  const m = /^\$(?:(\w+)|\{(\w+)\}|([#@?]))/.exec(line.slice(i))
  if (!m) return null
  const name = (m[1] && /^\d/.test(m[1]) ? m[1][0] : m[1]) ?? m[2] ?? m[3]!
  const { shell } = ctx
  const value = name === 'HOME' ? home(shell.scenario) : name === 'USER' ? shell.scenario.user : (shell.vars?.[name] ?? '')
  return { value, end: i + (m[1] ? name.length + 1 : m[0].length) }
}

function tokenize(raw: string, ctx: Context): Token[] {
  // Ошибки имитация показывает отдельно, поэтому перенаправлять их некуда.
  const line = raw.replace(/\s2>\s*(\/dev\/null|&1)/g, '')
  const tokens: Token[] = []
  let i = 0
  while (i < line.length) {
    const c = line[i]!
    if (/\s/.test(c)) i++
    else if (line.startsWith('>>', i)) (tokens.push({ op: '>>' }), (i += 2))
    else if (c === '|' || c === '>') (tokens.push({ op: c }), i++)
    else {
      let text = ''
      let quoted = false
      const extra: string[] = []
      while (i < line.length && !/[\s|>]/.test(line[i]!)) {
        const q = line[i]!
        if (q === "'") {
          const end = skip(line, i)
          text += line.slice(i + 1, end)
          quoted = true
          i = end + 1
        } else if (q === '"') {
          const end = skip(line, i)
          quoted = true
          for (i++; i < end; ) {
            const v = line[i] === '$' ? variable(line, i, ctx) : null
            if (v) (text += v.value), (i = v.end)
            else if (line[i] === '\\' && /["$\\`]/.test(line[i + 1]!)) (text += line[i + 1]), (i += 2)
            else text += line[i++]
          }
          i = end + 1
        } else {
          const v = q === '$' ? variable(line, i, ctx) : null
          if (v) {
            i = v.end
            // Без кавычек значение делится на слова, но не при присваивании.
            const words = /^[A-Za-z_]\w*=/.test(text) ? [v.value] : v.value.split(/\s+/)
            text += words[0] ?? ''
            for (const w of words.slice(1)) (extra.push(text), (text = w))
          } else (text += q), i++
        }
      }
      for (const w of extra) if (w) tokens.push({ text: w, quoted: false })
      if (text || quoted) tokens.push({ text, quoted })
    }
  }
  return tokens
}

/** Приводит запись к одному виду: лишние пробелы и порядок букв в коротких ключах не важны. */
export const normalize = (words: string[]) =>
  words.map((w) => (/^-[a-zA-Z]{2,}$/.test(w) ? `-${[...w.slice(1)].sort().join('')}` : w)).join(' ')

const LAYOUT = Object.fromEntries(
  [...'йцукенгшщзхъфывапролджэячсмитьбю'].map((c, i) => [c, "qwertyuiop[]asdfghjkl;'zxcvbnm,."[i]!]),
)

interface Context {
  shell: Shell
  root: boolean
  /** Вложенность скриптов и $( ): защита от скрипта, который вызывает сам себя. */
  depth: number
}
interface Run extends Context {
  out: string[]
  /** Успешно ли закончилась последняя команда: от этого зависят if, && и ||. */
  ok: boolean
}

class Clear extends Error {}

export function run(shell: Shell, input: string): Result {
  const state: Run = { shell, root: false, depth: 0, out: [], ok: true }
  try {
    runText(state, cleanInput(input))
    return { shell: state.shell, out: state.out.join('\n'), err: '', hint: '' }
  } catch (e) {
    if (e instanceof Clear) return { shell: state.shell, out: '', err: '', hint: '', clear: true }
    if (!(e instanceof ShellError)) throw e
    return { shell: state.shell, out: state.out.join('\n'), err: e.message, hint: e.hint }
  }
}

/** Строки скрипта без комментариев, служебные слова — отдельно от команд. */
const statements = (text: string): string[] =>
  split(text.split('\n').map((l) => l.replace(/^\s*#.*$/, '').replace(/\s#\s.*$/, (c) => (/['"]/.test(c) ? c : ''))).join('\n'), [';', '\n'])
    .map((p) => p.text.trim())
    .flatMap((p) => {
      const m = /^(do|then|else)\s+(.+)$/s.exec(p)
      return m ? [m[1]!, m[2]!] : [p]
    })
    .filter(Boolean)

function runText(state: Run, text: string) {
  if (state.depth > 8) throw new ShellError('maximum recursion depth reached', 'Скрипт вызывает сам себя.')
  const list = statements(text)
  let i = 0
  const incomplete = () => new ShellError('syntax error: unexpected end of file', 'Конструкция не закончена. Цикл пишут так: for x in a b; do echo $x; done')
  /** Собирает команды до одного из слов-ограничителей с учётом вложенных for и if. */
  const until = (...ends: string[]): string[] => {
    const body: string[] = []
    for (let deep = 0; ; i++) {
      const s = list[i]
      if (s === undefined) throw incomplete()
      if (!deep && ends.includes(s)) return body
      if (/^(for|if)\s/.test(s)) deep++
      if (s === 'done' || s === 'fi') deep--
      body.push(s)
    }
  }
  const nested = (body: string[]) => runText(state, body.join('\n'))
  for (; i < list.length; i++) {
    const s = list[i]!
    const loop = /^for\s+([A-Za-z_]\w*)\s+in\s+(.+)$/s.exec(s)
    if (loop) {
      if (list[++i] !== 'do') throw new ShellError('syntax error near unexpected token', 'После списка нужно слово do: for x in a b; do echo $x; done')
      i++
      const body = until('done')
      const words = expand(state.shell, tokenize(loop[2]!, state).filter((t) => 'text' in t))
      for (const w of words) {
        state.shell = { ...state.shell, vars: { ...state.shell.vars, [loop[1]!]: w } }
        nested(body)
      }
    } else if (/^if\s/.test(s)) {
      if (list[++i] !== 'then') throw new ShellError('syntax error near unexpected token', 'После условия нужно слово then: if grep -q текст файл; then echo есть; fi')
      i++
      const yes = until('else', 'fi')
      const no = list[i] === 'else' ? (i++, until('fi')) : []
      chain(state, s.slice(2).trim())
      nested(state.ok ? yes : no)
    } else if (/^(do|done|then|else|fi)$/.test(s)) throw new ShellError(`syntax error near unexpected token \`${s}'`, 'Это слово работает только внутри for или if.')
    else chain(state, s)
  }
}

function chain(state: Run, text: string) {
  let link = ''
  for (const part of split(text, ['&&', '||'])) {
    const go = link === '' || (link === '&&') === state.ok
    link = part.after || link
    if (!go || !part.text.trim()) continue
    const tokens = tokenize(part.text, state)
    const [first] = tokens
    if (!first) continue
    if (tokens.length === 1 && 'text' in first && first.text === 'clear') throw new Clear()
    const set = tokens.length === 1 && 'text' in first && /^([A-Za-z_]\w*)=(.*)$/s.exec(first.text)
    if (set) {
      state.shell = { ...state.shell, vars: { ...state.shell.vars, [set[1]!]: set[2]! } }
      state.ok = true
      continue
    }
    const r = runPipe(state, tokens)
    state.shell = r.shell
    state.ok = r.ok ?? true
    if (r.out) state.out.push(r.out)
  }
}

/** Запускает файл как скрипт bash. Папка и переменные скрипта наружу не выходят. */
function script(ctx: Context, raw: string, args: string[]): Output {
  const text = readFile(ctx, 'bash', raw)
  if (/^#!.*python/.test(text)) throw new ShellError(`${raw}: python is not available`, 'Имитация не выполняет Python. Запустите этот файл в настоящей Kali.')
  const vars = Object.fromEntries([...args.map((a, i) => [String(i + 1), a]), ['#', String(args.length)], ['@', args.join(' ')], ['0', raw]])
  const inner: Run = { shell: { ...ctx.shell, vars }, root: ctx.root, depth: ctx.depth + 1, out: [], ok: true }
  runText(inner, text)
  return { shell: { ...inner.shell, cwd: ctx.shell.cwd, vars: ctx.shell.vars }, out: inner.out.join('\n'), ok: inner.ok }
}

interface Output {
  shell: Shell
  out: string
  ok?: boolean
}

function runPipe(state: Context, tokens: Token[]): Output {
  let target: { path: string; append: boolean } | null = null
  const commands: { text: string; quoted: boolean }[][] = [[]]
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i]!
    if ('text' in t) commands.at(-1)!.push(t)
    else if (t.op === '|') commands.push([])
    else {
      const file = tokens[++i]
      if (!file || !('text' in file)) throw new ShellError('syntax error near unexpected token', 'После > нужно имя файла.')
      target = { path: file.text, append: t.op === '>>' }
    }
  }
  if (commands.some((c) => !c.length)) throw new ShellError("syntax error near unexpected token `|'", 'С обеих сторон от | должна стоять команда.')
  let current = state.shell
  let data: string | null = null
  let ok: boolean | undefined
  for (const words of commands) {
    const r = execute({ ...state, shell: current }, words, data)
    current = r.shell
    data = r.out
    ok = r.ok
  }
  if (target?.path === '/dev/null') return { shell: current, out: '', ok }
  if (target) {
    const path = resolvePath(current, target.path)
    const ctx = { ...state, shell: current }
    const old = current.nodes[path]
    if (old?.dir) throw new ShellError(`${target.path}: Is a directory`, 'Это папка, записать текст в неё нельзя.')
    checkWrite(ctx, old ? path : parent(path), target.path)
    const text = target.append && old?.text ? `${old.text}\n${data ?? ''}` : (data ?? '')
    return { shell: put(current, path, { text }), out: '' }
  }
  return { shell: current, out: data ?? '', ok }
}

const put = (shell: Shell, path: string, change: Partial<Node>): Shell => ({
  ...shell,
  nodes: {
    ...shell.nodes,
    [path]: {
      ...(shell.nodes[path] ?? { dir: false, text: '', mode: '644', owner: shell.scenario.user, group: shell.scenario.user }),
      ...change,
    },
  },
})

function allowed({ shell, root }: Pick<Context, 'shell' | 'root'>, path: string, bit: 4 | 2): boolean {
  if (root || shell.scenario.user === 'root') return true
  const n = shell.nodes[path]
  if (!n) return true
  const digit = Number(n.owner === shell.scenario.user ? n.mode[0] : n.group === shell.scenario.user ? n.mode[1] : n.mode[2])
  return (digit & bit) !== 0
}

const DENIED = 'Не хватает прав. Если действие действительно нужно, добавьте в начало sudo.'

function checkWrite(ctx: Context, path: string, shown: string) {
  if (!ctx.shell.nodes[path]) throw new ShellError(`${shown}: No such file or directory`, 'Папки, в которую вы пишете, нет.')
  if (!allowed(ctx, path, 2)) throw new ShellError(`${shown}: Permission denied`, DENIED)
}

/** Права числом в привычные буквы: 640 → rw-r----- */
export const modeLetters = (mode: string) =>
  [...mode].map((d) => `${Number(d) & 4 ? 'r' : '-'}${Number(d) & 2 ? 'w' : '-'}${Number(d) & 1 ? 'x' : '-'}`).join('')

function expand(shell: Shell, words: { text: string; quoted: boolean }[]): string[] {
  return words.flatMap(({ text, quoted }) => {
    if (quoted) return [text]
    const plain = text
    if (!plain.includes('*')) return [plain]
    const slash = plain.lastIndexOf('/')
    const dir = resolvePath(shell, slash === -1 ? '.' : plain.slice(0, slash) || '/')
    const mask = new RegExp(`^${plain.slice(slash + 1).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`)
    const found = children(shell, dir).filter((n) => mask.test(n) && !n.startsWith('.'))
    return found.length ? found.map((n) => plain.slice(0, slash + 1) + n) : [plain]
  })
}

const children = (shell: Shell, dir: string) =>
  Object.keys(shell.nodes)
    .filter((p) => p !== '/' && parent(p) === dir)
    .map(base)
    .sort((a, b) => a.replace(/^\./, '').localeCompare(b.replace(/^\./, ''), 'en') || (a < b ? -1 : 1))

function canned(shell: Shell, words: string[]): string | undefined {
  const table = shell.scenario.commands ?? {}
  const wanted = normalize(words)
  const key = Object.keys(table).find((k) => normalize(k.split(' ')) === wanted)
  if (key === undefined) return undefined
  const value = table[key]!
  return value.startsWith('@') ? canned(shell, value.slice(1).split(' ')) : value
}

function execute(ctx: Context, tokens: { text: string; quoted: boolean }[], stdin: string | null): Output {
  const { shell } = ctx
  const words = expand(shell, tokens)
  let { root } = ctx
  if (words[0] === 'sudo') {
    const ready = canned(shell, words)
    if (ready !== undefined) return { shell, out: ready }
    words.shift()
    root = true
    if (!words.length) throw new ShellError('usage: sudo command', 'После sudo нужна команда, которую выполнить с правами root.')
  }
  const ready = canned(shell, words)
  if (ready !== undefined) return { shell, out: ready }
  const [name = '', ...args] = words
  if (name.includes('/')) {
    const node = shell.nodes[resolvePath(shell, name)]
    if (!node) throw new ShellError(`${name}: No such file or directory`, 'Такого файла нет. Проверьте имя через ls.')
    if (node.dir) throw new ShellError(`${name}: Is a directory`, 'Это папка. Перейти в неё: cd.')
    if (![...node.mode].some((d) => Number(d) & 1)) throw new ShellError(`${name}: Permission denied`, `У файла нет права на запуск. Добавьте его: chmod +x ${name.replace(/^\.\//, '')}`)
    return script({ ...ctx, root }, name, args)
  }
  const command = COMMANDS[name]
  if (!command) throw unknown(shell, name)
  return command({ ...ctx, root }, args, stdin)
}

export function available(shell: Shell): string[] {
  const own = Object.keys(shell.scenario.commands ?? {}).map((c) => c.replace(/^sudo /, '').split(' ')[0]!)
  return [...new Set([...BUILTIN, ...own])].sort()
}

function unknown(shell: Shell, name: string): ShellError {
  const message = `Command '${name}' not found`
  const latin = [...name.toLowerCase()].map((c) => LAYOUT[c] ?? c).join('')
  if (/[а-яё]/i.test(name)) {
    return new ShellError(message, available(shell).includes(latin) ? `Включена русская раскладка. Вы хотели набрать ${latin}.` : 'Команды пишут латинскими буквами: проверьте раскладку.')
  }
  if (name !== name.toLowerCase() && available(shell).includes(name.toLowerCase())) {
    return new ShellError(message, `Регистр важен: команда пишется ${name.toLowerCase()}.`)
  }
  const known = Object.keys(shell.scenario.commands ?? {}).filter((c) => c.replace(/^sudo /, '').split(' ')[0] === name)
  if (known.length) return new ShellError(`${name}: этого варианта нет в имитации`, `Попробуйте: ${known.slice(0, 3).join(', ')}.`)
  return new ShellError(message, 'Проверьте написание. Список команд этой имитации покажет help.')
}

/** Отделяет ключи от остального. withValue — ключи, у которых есть значение. */
function parse(args: string[], withValue = '') {
  const flags = new Set<string>()
  const values: Record<string, string> = {}
  const rest: string[] = []
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!
    if (/^-\d+$/.test(a) && withValue.includes('n')) values.n = a.slice(1)
    else if (/^-[a-zA-Z]/.test(a)) {
      for (let j = 1; j < a.length; j++) {
        const f = a[j]!
        if (withValue.includes(f)) {
          values[f] = a.slice(j + 1) || (args[++i] ?? '')
          break
        }
        flags.add(f)
      }
    } else rest.push(a)
  }
  return { flags, values, rest }
}

function only(name: string, flags: Set<string>, known: string) {
  for (const f of flags) {
    if (!known.includes(f)) throw new ShellError(`${name}: invalid option -- '${f}'`, `В имитации у ${name} есть ключи: ${[...known].map((k) => `-${k}`).join(', ') || 'нет ключей'}.`)
  }
}

function readFile(ctx: Context, name: string, raw: string): string {
  const path = resolvePath(ctx.shell, raw)
  const node = ctx.shell.nodes[path]
  if (!node) throw new ShellError(`${name}: ${raw}: No such file or directory`, 'Такого файла нет. Посмотрите имена через ls: регистр букв важен.')
  if (node.dir) throw new ShellError(`${name}: ${raw}: Is a directory`, 'Это папка. Её содержимое показывает ls.')
  if (!allowed(ctx, path, 4) || !allowed(ctx, parent(path), 4)) throw new ShellError(`${name}: ${raw}: Permission denied`, DENIED)
  return node.text
}

/** Текст из файлов или из предыдущей команды в цепочке. */
function source(ctx: Context, name: string, files: string[], stdin: string | null): string {
  if (files.length) return files.map((f) => readFile(ctx, name, f)).join('\n')
  if (stdin === null) throw new ShellError(`${name}: missing file operand`, `Укажите файл или передайте ${name} вывод другой команды через |.`)
  return stdin
}

const lines = (text: string) => (text === '' ? [] : text.split('\n'))

function need(name: string, args: string[], n: number, hint: string) {
  if (args.length < n) throw new ShellError(`${name}: missing operand`, hint)
}

type Command = (ctx: Context, args: string[], stdin: string | null) => Output

function transfer(name: 'cp' | 'mv'): Command {
  return (ctx, args) => {
    const { flags, rest } = parse(args)
    only(name, flags, 'r')
    need(name, rest, 2, HELP[name]!)
    const { shell } = ctx
    const [from = '', to = ''] = rest
    const a = resolvePath(shell, from)
    let b = resolvePath(shell, to)
    const node = shell.nodes[a]
    if (!node) throw new ShellError(`${name}: cannot stat '${from}': No such file or directory`, 'Файла, который вы берёте, нет. Проверьте имя через ls.')
    if (!allowed(ctx, a, 4)) throw new ShellError(`${name}: cannot open '${from}': Permission denied`, DENIED)
    if (node.dir && name === 'cp' && !flags.has('r')) throw new ShellError(`cp: -r not specified; omitting directory '${from}'`, 'Чтобы скопировать папку, добавьте ключ -r.')
    if (shell.nodes[b]?.dir) b = `${b === '/' ? '' : b}/${base(a)}`
    checkWrite(ctx, parent(b), to)
    if (name === 'mv') checkWrite(ctx, parent(a), from)
    if (a === b) throw new ShellError(`${name}: '${from}' and '${to}' are the same file`, 'Откуда и куда — один и тот же файл.')
    const nodes = { ...shell.nodes }
    for (const p of Object.keys(shell.nodes)) {
      if (p !== a && !p.startsWith(`${a}/`)) continue
      const old = shell.nodes[p]!
      // Копия принадлежит тому, кто копирует, а перенос владельца не меняет.
      const me = ctx.root ? 'root' : shell.scenario.user
      nodes[b + p.slice(a.length)] = name === 'cp' ? { ...old, owner: me, group: me } : old
      if (name === 'mv') delete nodes[p]
    }
    return { shell: { ...shell, nodes }, out: '' }
  }
}

function edge(name: 'head' | 'tail'): Command {
  return (ctx, args, stdin) => {
    const { flags, values, rest } = parse(args, 'n')
    only(name, flags, '')
    const n = Number(values.n ?? 10)
    if (!Number.isInteger(n) || n < 0) throw new ShellError(`${name}: invalid number of lines: '${values.n}'`, `Пример: ${name} -n 5 файл`)
    const all = lines(source(ctx, name, rest, stdin))
    return { shell: ctx.shell, out: (name === 'head' ? all.slice(0, n) : n ? all.slice(-n) : []).join('\n') }
  }
}

/** Разные строки двух файлов в обычном виде diff: «2c2», «<», «---», «>». */
function diffLines(a: string[], b: string[]): string {
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      common[i]![j] = a[i] === b[j] ? common[i + 1]![j + 1]! + 1 : Math.max(common[i + 1]![j]!, common[i]![j + 1]!)
  const range = (from: number, to: number) => (to - from > 1 ? `${from + 1},${to}` : `${to > from ? from + 1 : from}`)
  const out: string[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && a[i] === b[j]) (i++, j++)
    else {
      const [i0, j0] = [i, j]
      while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) break
        if (j >= b.length || (i < a.length && common[i + 1]![j]! >= common[i]![j + 1]!)) i++
        else j++
      }
      out.push(`${range(i0, i)}${i === i0 ? 'a' : j === j0 ? 'd' : 'c'}${range(j0, j)}`)
      out.push(...a.slice(i0, i).map((l) => `< ${l}`))
      if (i > i0 && j > j0) out.push('---')
      out.push(...b.slice(j0, j).map((l) => `> ${l}`))
    }
  }
  return out.join('\n')
}

const COMMANDS: Record<string, Command> = {
  '[': ({ shell }, args) => {
    if (args.at(-1) !== ']') throw new ShellError('[: missing `]\'', 'Условие закрывают скобкой через пробел: [ "$n" -gt 5 ]')
    const not = args[0] === '!'
    const [a = '', op = '', b = ''] = args.slice(not ? 1 : 0, -1)
    const file = (p: string) => shell.nodes[resolvePath(shell, p)]
    const numbers: Record<string, (x: number, y: number) => boolean> = {
      '-gt': (x, y) => x > y, '-ge': (x, y) => x >= y, '-lt': (x, y) => x < y, '-le': (x, y) => x <= y, '-eq': (x, y) => x === y, '-ne': (x, y) => x !== y,
    }
    let ok: boolean
    if (a === '-f') ok = Boolean(file(op) && !file(op)!.dir)
    else if (a === '-d') ok = Boolean(file(op)?.dir)
    else if (a === '-z') ok = op === ''
    else if (a === '-n') ok = op !== ''
    else if (op === '=' || op === '!=') ok = (a === b) === (op === '=')
    else if (numbers[op]) {
      if (![a, b].every((x) => /^\s*-?\d+\s*$/.test(x))) throw new ShellError(`[: ${a}: integer expression expected`, 'Сравнивать -gt можно только числа. Проверьте, что лежит в переменной.')
      ok = numbers[op](Number(a), Number(b))
    } else if (!op) ok = a !== ''
    else throw new ShellError(`[: ${op}: unknown operator`, 'Есть -gt, -ge, -lt, -le, -eq, -ne, =, !=, -f, -d, -z и -n.')
    return { shell, out: '', ok: ok !== not }
  },
  awk: (ctx, args, stdin) => {
    const { flags, values, rest } = parse(args, 'F')
    only('awk', flags, '')
    const program = rest.shift()
    if (program === undefined) throw new ShellError('usage: awk [-F fs] program [file ...]', HELP.awk)
    return { shell: ctx.shell, out: awk(program, lines(source(ctx, 'awk', rest, stdin)), values.F).join('\n') }
  },
  bash: (ctx, args) => {
    need('bash', args, 1, HELP.bash!)
    return script(ctx, args[0]!, args.slice(1))
  },
  git: ({ shell }, args) => {
    need('git', args, 1, HELP.git!)
    return git(shell, args, (raw) => resolvePath(shell, raw))
  },
  jq: (ctx, args, stdin) => {
    const { flags, rest } = parse(args)
    only('jq', flags, 'rc')
    const program = rest.shift()
    if (program === undefined) throw new ShellError('Usage: jq [OPTIONS] FILTER [FILES...]', HELP.jq)
    return { shell: ctx.shell, out: jq(program, source(ctx, 'jq', rest, stdin), flags.has('r'), flags.has('c')).join('\n') }
  },
  pwd: ({ shell }) => ({ shell, out: shell.cwd }),
  whoami: ({ shell, root }) => ({ shell, out: root ? 'root' : shell.scenario.user }),
  echo: ({ shell }, args) => ({ shell, out: args.join(' ') }),
  help: ({ shell }) => ({
    shell,
    out: `Команды этой имитации:\n${available(shell).join('  ')}\n\nСправка по одной команде: man ls`,
  }),
  man: ({ shell }, args) => {
    need('man', args, 1, 'Укажите команду, например man ls')
    const text = HELP[args[0]!]
    if (!text) throw new ShellError(`No manual entry for ${args[0]}`, 'В имитации краткая справка есть не для всех команд. В настоящей Kali man работает почти везде.')
    return { shell, out: text }
  },
  cd: ({ shell }, args) => {
    const raw = args[0] ?? '~'
    const path = resolvePath(shell, raw)
    const node = shell.nodes[path]
    if (!node) throw new ShellError(`cd: no such file or directory: ${raw}`, 'Такой папки нет. Посмотрите имена через ls.')
    if (!node.dir) throw new ShellError(`cd: not a directory: ${raw}`, 'Это файл. Перейти можно только в папку.')
    if (!allowed({ shell, root: false }, path, 4)) throw new ShellError(`cd: permission denied: ${raw}`, 'У вашего пользователя нет доступа в эту папку.')
    return { shell: { ...shell, cwd: path }, out: '' }
  },
  ls: (ctx, args) => {
    const { shell } = ctx
    const { flags, rest } = parse(args)
    only('ls', flags, 'lah1')
    const show = (path: string, names: string[]) => {
      if (!flags.has('l')) return names.join(flags.has('1') ? '\n' : '  ')
      return names
        .map((n) => {
          const p = n === '.' ? path : n === '..' ? parent(path) : n.startsWith('/') ? n : `${path === '/' ? '' : path}/${n}`
          const node = shell.nodes[p]!
          const size = node.dir ? 4096 : new TextEncoder().encode(node.text).length + (node.text ? 1 : 0)
          return `${node.dir ? 'd' : '-'}${modeLetters(node.mode)} ${node.owner.padEnd(5)} ${node.group.padEnd(6)} ${String(size).padStart(5)} ${n}`
        })
        .join('\n')
    }
    const targets = rest.length ? rest : ['.']
    const out = targets.map((raw) => {
      const path = resolvePath(shell, raw)
      const node = shell.nodes[path]
      if (!node) throw new ShellError(`ls: cannot access '${raw}': No such file or directory`, 'Такого файла или папки нет. Проверьте путь: начинается ли он с / и верны ли буквы.')
      if (!node.dir) {
        if (!flags.has('l')) return raw
        return show(parent(path), [base(path)]).replace(/\S+$/, raw)
      }
      if (!allowed(ctx, path, 4)) throw new ShellError(`ls: cannot open directory '${raw}': Permission denied`, DENIED)
      const names = children(shell, path).filter((n) => flags.has('a') || !n.startsWith('.'))
      const body = show(path, flags.has('a') ? ['.', '..', ...names] : names)
      return targets.length > 1 ? `${raw}:\n${body}` : body
    })
    return { shell, out: out.join('\n') }
  },
  cat: (ctx, args, stdin) => ({ shell: ctx.shell, out: source(ctx, 'cat', parse(args).rest, stdin) }),
  head: edge('head'),
  tail: edge('tail'),
  cp: transfer('cp'),
  mv: transfer('mv'),
  mkdir: (ctx, args) => {
    const { flags, rest } = parse(args)
    only('mkdir', flags, 'p')
    need('mkdir', rest, 1, HELP.mkdir!)
    let { shell } = ctx
    for (const raw of rest) {
      const path = resolvePath(shell, raw)
      if (shell.nodes[path]) {
        if (flags.has('p')) continue
        throw new ShellError(`mkdir: cannot create directory '${raw}': File exists`, 'Такое имя уже занято.')
      }
      const missing = [path]
      while (!shell.nodes[parent(missing[0]!)]) missing.unshift(parent(missing[0]!))
      if (missing.length > 1 && !flags.has('p')) throw new ShellError(`mkdir: cannot create directory '${raw}': No such file or directory`, 'Нет родительской папки. Ключ -p создаст и её.')
      checkWrite({ ...ctx, shell }, parent(missing[0]!), raw)
      for (const p of missing) shell = put(shell, p, { dir: true, mode: '755' })
    }
    return { shell, out: '' }
  },
  touch: (ctx, args) => {
    need('touch', args, 1, HELP.touch!)
    let { shell } = ctx
    for (const raw of args) {
      const path = resolvePath(shell, raw)
      if (shell.nodes[path]) continue
      checkWrite({ ...ctx, shell }, parent(path), raw)
      shell = put(shell, path, {})
    }
    return { shell, out: '' }
  },
  rm: (ctx, args) => {
    const { flags, rest } = parse(args)
    only('rm', flags, 'rf')
    need('rm', rest, 1, HELP.rm!)
    const nodes = { ...ctx.shell.nodes }
    for (const raw of rest) {
      const path = resolvePath(ctx.shell, raw)
      const node = nodes[path]
      if (!node) {
        if (flags.has('f')) continue
        throw new ShellError(`rm: cannot remove '${raw}': No such file or directory`, 'Такого файла нет. Проверьте имя через ls.')
      }
      if (path === '/' || ctx.shell.cwd === path || ctx.shell.cwd.startsWith(`${path}/`)) throw new ShellError(`rm: refusing to remove '${raw}'`, 'Вы находитесь внутри этой папки.')
      if (node.dir && !flags.has('r')) throw new ShellError(`rm: cannot remove '${raw}': Is a directory`, 'Это папка. Вместе с содержимым её удаляет rm -r.')
      checkWrite(ctx, parent(path), raw)
      for (const p of Object.keys(nodes)) if (p === path || p.startsWith(`${path}/`)) delete nodes[p]
    }
    return { shell: { ...ctx.shell, nodes }, out: '' }
  },
  rmdir: (ctx, args) => {
    need('rmdir', args, 1, HELP.rmdir!)
    const path = resolvePath(ctx.shell, args[0]!)
    if (!ctx.shell.nodes[path]?.dir) throw new ShellError(`rmdir: failed to remove '${args[0]}': No such file or directory`, 'Такой папки нет.')
    if (children(ctx.shell, path).length) throw new ShellError(`rmdir: failed to remove '${args[0]}': Directory not empty`, 'Папка не пустая.')
    checkWrite(ctx, parent(path), args[0]!)
    const nodes = { ...ctx.shell.nodes }
    delete nodes[path]
    return { shell: { ...ctx.shell, nodes }, out: '' }
  },
  chmod: (ctx, args) => {
    need('chmod', args, 2, HELP.chmod!)
    const [mode = '', ...files] = args
    let { shell } = ctx
    for (const raw of files) {
      const path = resolvePath(shell, raw)
      const node = shell.nodes[path]
      if (!node) throw new ShellError(`chmod: cannot access '${raw}': No such file or directory`, 'Такого файла нет.')
      if (!ctx.root && node.owner !== shell.scenario.user) throw new ShellError(`chmod: changing permissions of '${raw}': Operation not permitted`, 'Права меняет владелец файла или root.')
      let next = node.mode
      if (/^[0-7]{3}$/.test(mode)) next = mode
      else {
        const m = /^([ugoa]*)([+-])([rwx]+)$/.exec(mode)
        if (!m) throw new ShellError(`chmod: invalid mode: '${mode}'`, 'Права задают тремя цифрами, например 600, или буквами, например u+x.')
        const who = !m[1] || m[1].includes('a') ? 'ugo' : m[1]
        const bits = [...m[3]!].reduce((s, c) => s | { r: 4, w: 2, x: 1 }[c]!, 0)
        next = [...node.mode].map((d, i) => (who.includes('ugo'[i]!) ? (m[2] === '+' ? Number(d) | bits : Number(d) & ~bits) : d)).join('')
      }
      shell = put(shell, path, { mode: next })
    }
    return { shell, out: '' }
  },
  grep: (ctx, args, stdin) => {
    const { flags, values, rest } = parse(args, 'efABC')
    only('grep', flags, 'ivcnEwohqrRl')
    // -f: каждая строка файла — отдельный шаблон.
    const list = values.f === undefined ? undefined : lines(readFile(ctx, 'grep', values.f)).join('\n')
    const pattern = list ?? values.e ?? rest.shift()
    if (pattern === undefined) throw new ShellError('Usage: grep [OPTION]... PATTERNS [FILE]...', HELP.grep)
    const wide = (flags.has('E') ? pattern : pattern.replace(/[+?(){}|]/g, '\\$&')).split('\n').join('|')
    let re: RegExp
    try {
      re = new RegExp(flags.has('w') ? `\\b(?:${wide})\\b` : wide, flags.has('i') ? 'gi' : 'g')
    } catch {
      throw new ShellError('grep: Invalid regular expression', 'Возьмите шаблон в кавычки и проверьте скобки.')
    }
    if (!rest.length && stdin === null) throw new ShellError('grep: missing file operand', `Укажите, где искать, например: grep ${pattern} файл`)
    // -r: папка раскрывается во все файлы внутри неё.
    const deep = flags.has('r') || flags.has('R')
    const files = rest.flatMap((f) => {
      const root = resolvePath(ctx.shell, f)
      if (!deep || !ctx.shell.nodes[root]?.dir) return [f]
      return Object.keys(ctx.shell.nodes).filter((p) => p.startsWith(root === '/' ? '/' : `${root}/`) && !ctx.shell.nodes[p]!.dir).sort().map((p) => f.replace(/\/$/, '') + p.slice(root === '/' ? 0 : root.length))
    })
    const texts = rest.length ? files.map((f) => [f, readFile(ctx, 'grep', f)] as const) : [['', stdin!] as const]
    let hits = 0
    const out = texts.flatMap(([file, text]) => {
      const found = lines(text)
        .map((l, i) => [l, i + 1] as const)
        .filter(([l]) => l.search(re) !== -1 !== flags.has('v'))
      hits += found.length
      const prefix = (texts.length > 1 || deep) && !flags.has('h') ? `${file}:` : ''
      if (flags.has('l')) return found.length ? [file || '(standard input)'] : []
      if (flags.has('c')) return [prefix + found.length]
      if (flags.has('o')) return found.flatMap(([l, n]) => (l.match(re) ?? []).filter(Boolean).map((x) => prefix + (flags.has('n') ? `${n}:` : '') + x))
      const [before, later] = [Number(values.B ?? values.C ?? 0), Number(values.A ?? values.C ?? 0)]
      if (!before && !later) return found.map(([l, n]) => prefix + (flags.has('n') ? `${n}:` : '') + l)
      // Соседние строки; между далёкими кусками настоящий grep ставит «--».
      const hit = new Set(found.map(([, n]) => n))
      let last = 0
      return lines(text).flatMap((l, i) => {
        const n = i + 1
        if (![...hit].some((h) => n >= h - before && n <= h + later)) return []
        const gap = last && n > last + 1 ? ['--'] : []
        last = n
        const mark = hit.has(n) ? ':' : '-'
        return [...gap, (prefix ? file + mark : '') + (flags.has('n') ? `${n}${mark}` : '') + l]
      })
    })
    return { shell: ctx.shell, out: flags.has('q') ? '' : out.join('\n'), ok: hits > 0 }
  },
  wc: (ctx, args, stdin) => {
    const { flags, rest } = parse(args)
    only('wc', flags, 'lwc')
    const text = source(ctx, 'wc', rest, stdin)
    const all = [lines(text).length, text.split(/\s+/).filter(Boolean).length, new TextEncoder().encode(text).length + (text ? 1 : 0)]
    const picked = flags.size ? all.filter((_, i) => flags.has('lwc'[i]!)) : all
    return { shell: ctx.shell, out: [...picked, ...rest].join(' ') }
  },
  sort: (ctx, args, stdin) => {
    const { flags, values, rest } = parse(args, 'tk')
    only('sort', flags, 'nru')
    /** Часть строки, по которой сравниваем: с нужного столбца и до конца, как в настоящем sort. */
    const key = (l: string) => (values.k ? l.split(values.t ?? /\s+/).slice(Number.parseInt(values.k) - 1).join(values.t ?? ' ') : l)
    let all = lines(source(ctx, 'sort', rest, stdin))
    const number = (s: string) => Number.parseFloat(s.trim()) || 0
    const plain = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
    all = [...all].sort((a, b) => (flags.has('n') ? number(key(a)) - number(key(b)) : plain(key(a), key(b))) || plain(a, b))
    if (flags.has('u')) all = all.filter((l, i) => l !== all[i - 1])
    if (flags.has('r')) all.reverse()
    return { shell: ctx.shell, out: all.join('\n') }
  },
  uniq: (ctx, args, stdin) => {
    const { flags, rest } = parse(args)
    only('uniq', flags, 'c')
    const groups: [string, number][] = []
    for (const l of lines(source(ctx, 'uniq', rest, stdin))) {
      const last = groups.at(-1)
      if (last?.[0] === l) last[1]++
      else groups.push([l, 1])
    }
    return { shell: ctx.shell, out: groups.map(([l, n]) => (flags.has('c') ? `${String(n).padStart(7)} ${l}` : l)).join('\n') }
  },
  cut: (ctx, args, stdin) => {
    const { flags, values, rest } = parse(args, 'dfc')
    only('cut', flags, '')
    if (values.c) {
      const [from = 1, to = values.c.includes('-') ? Infinity : from] = values.c.split('-').filter(Boolean).map(Number)
      return { shell: ctx.shell, out: lines(source(ctx, 'cut', rest, stdin)).map((l) => l.slice(from - 1, to)).join('\n') }
    }
    if (!values.f) throw new ShellError('cut: you must specify a list of fields', HELP.cut)
    const d = values.d || '\t'
    if (d.length !== 1) throw new ShellError('cut: the delimiter must be a single character', "Разделитель — один символ. Пробел берут в кавычки: -d ' '")
    const wanted = values.f.split(',').flatMap((x) => {
      // «2-» — со второго и до конца строки, «-3» — с первого по третий.
      const [from, to = from] = x.split('-')
      const [a, b] = [Number(from || 1), Number(to || 99)]
      return Array.from({ length: b - a + 1 }, (_, i) => a + i)
    })
    const out = lines(source(ctx, 'cut', rest, stdin)).map((l) => {
      const parts = l.split(d)
      return parts.length === 1 ? l : wanted.map((n) => parts[n - 1]).filter((x) => x !== undefined).join(d)
    })
    return { shell: ctx.shell, out: out.join('\n') }
  },
  sha256sum: (ctx, args, stdin) => {
    const { flags, rest } = parse(args)
    only('sha256sum', flags, 'c')
    // В настоящем файле последняя строка заканчивается переводом строки, поэтому хеш совпадёт с Kali.
    const hash = (text: string) => sha256(text === '' ? '' : `${text}\n`)
    if (!flags.has('c')) {
      if (!rest.length) return { shell: ctx.shell, out: `${hash(source(ctx, 'sha256sum', rest, stdin))}  -` }
      return { shell: ctx.shell, out: rest.map((f) => `${hash(readFile(ctx, 'sha256sum', f))}  ${f}`).join('\n') }
    }
    let bad = 0
    const out = lines(source(ctx, 'sha256sum', rest, stdin)).map((l) => {
      const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(l)
      if (!m) throw new ShellError('sha256sum: no properly formatted SHA256 checksum lines found', 'В списке должны быть строки вида «хеш, два пробела, имя файла».')
      const ok = hash(readFile(ctx, 'sha256sum', m[2]!)) === m[1]
      if (!ok) bad++
      return `${m[2]}: ${ok ? 'OK' : 'FAILED'}`
    })
    if (bad) out.push(`sha256sum: WARNING: ${bad} computed checksum${bad > 1 ? 's' : ''} did NOT match`)
    return { shell: ctx.shell, out: out.join('\n') }
  },
  base64: (ctx, args, stdin) => {
    const { flags, rest } = parse(args)
    only('base64', flags, 'd')
    const text = source(ctx, 'base64', rest, stdin)
    if (!flags.has('d')) {
      const bytes = new TextEncoder().encode(text === '' ? '' : `${text}\n`)
      return { shell: ctx.shell, out: btoa(String.fromCharCode(...bytes)).replace(/(.{76})(?=.)/g, '$1\n') }
    }
    try {
      const bytes = Uint8Array.from(atob(text.replace(/\s/g, '')), (c) => c.charCodeAt(0))
      return { shell: ctx.shell, out: new TextDecoder().decode(bytes).replace(/\n$/, '') }
    } catch {
      throw new ShellError('base64: invalid input', 'Это не Base64: в нём бывают только буквы A–Z, a–z, цифры, + / и = в конце.')
    }
  },
  iconv: (ctx, args, stdin) => {
    const { flags, values, rest } = parse(args, 'ft')
    only('iconv', flags, '')
    if (!/^utf-?16(le)?$/i.test(values.f ?? '')) throw new ShellError(`iconv: conversion from ${values.f ?? '?'} unsupported`, HELP.iconv)
    // Латинская буква в UTF-16LE — это сама буква и нулевой байт после неё.
    return { shell: ctx.shell, out: source(ctx, 'iconv', rest, stdin).replaceAll('\0', '') }
  },
  date: ({ shell }, args) => {
    const { flags, values, rest } = parse(args, 'd')
    only('date', flags, 'u')
    const at = values.d === undefined ? new Date() : new Date(values.d.replace(/^(\S+) (\d)/, '$1T$2').replace(/ UTC$/, 'Z'))
    if (Number.isNaN(at.getTime())) throw new ShellError(`date: invalid date '${values.d}'`, 'Запишите время так: 2026-12-22T09:13:03+03:00')
    // Учебная машина живёт по Москве, как и компания в заданиях.
    const t = new Date(at.getTime() + (flags.has('u') ? 0 : 3 * 3600_000))
    const iso = t.toISOString()
    const zone = flags.has('u') ? 'UTC' : 'MSK'
    const parts: Record<string, string> = { F: iso.slice(0, 10), T: iso.slice(11, 19), Y: iso.slice(0, 4), m: iso.slice(5, 7), d: iso.slice(8, 10), H: iso.slice(11, 13), M: iso.slice(14, 16), S: iso.slice(17, 19), s: String(Math.floor(at.getTime() / 1000)), Z: zone, z: flags.has('u') ? '+0000' : '+0300' }
    const format = rest.find((a) => a.startsWith('+'))
    if (format) return { shell, out: format.slice(1).replace(/%(\w)/g, (m, k: string) => parts[k] ?? m) }
    const [day, d, month] = t.toUTCString().replace(',', '').split(' ')
    return { shell, out: `${day} ${month} ${String(Number(d)).padStart(2)} ${parts.T} ${zone} ${parts.Y}` }
  },
  tshark: (ctx, args) => ({
    shell: ctx.shell,
    out: tshark(args, (raw) => {
      readFile(ctx, 'tshark', raw)
      const packets = ctx.shell.scenario.captures?.[resolvePath(ctx.shell, raw)]
      if (!packets) throw new ShellError(`tshark: The file "${raw}" isn't a capture file in a format TShark understands.`, 'Это не запись трафика. Нужен файл .pcap')
      return packets
    }),
  }),
  diff: (ctx, args) => {
    need('diff', args, 2, HELP.diff!)
    const [a = [], b = []] = args.slice(0, 2).map((f) => lines(readFile(ctx, 'diff', f)))
    return { shell: ctx.shell, out: diffLines(a, b) }
  },
  find: (ctx, args) => {
    const { shell } = ctx
    const start = args[0] && !args[0].startsWith('-') ? args[0] : '.'
    const rules = args[0] && !args[0].startsWith('-') ? args.slice(1) : args
    const root = resolvePath(shell, start)
    if (!shell.nodes[root]) throw new ShellError(`find: '${start}': No such file or directory`, 'Папки, в которой вы ищете, нет.')
    const tests: ((path: string, n: Node) => boolean)[] = []
    for (let i = 0; i < rules.length; i += 2) {
      const [key = '', value] = [rules[i], rules[i + 1]]
      if (value === undefined) throw new ShellError(`find: missing argument to '${key}'`, HELP.find)
      if (key === '-name') {
        const mask = new RegExp(`^${value.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`)
        tests.push((p) => mask.test(base(p)))
      } else if (key === '-type') tests.push((_, n) => n.dir === (value === 'd'))
      else if (key === '-perm') tests.push((_, n) => n.mode === value)
      else if (key === '-user') tests.push((_, n) => n.owner === value)
      else throw new ShellError(`find: unknown predicate '${key}'`, 'В имитации есть -name, -type, -perm и -user.')
    }
    const prefix = root === '/' ? '/' : `${root}/`
    const found = Object.keys(shell.nodes)
      .filter((p) => p === root || p.startsWith(prefix))
      .filter((p) => tests.every((t) => t(p, shell.nodes[p]!)))
      .sort()
    return { shell, out: found.map((p) => (p === root ? start : `${start.replace(/\/$/, '')}/${p.slice(prefix.length)}`)).join('\n') }
  },
  ps: ({ shell }, args) => {
    const kind = args.join(' ')
    if (!['', '-ef', '-e', 'aux'].includes(kind)) throw new ShellError(`ps: этого варианта нет в имитации`, 'Попробуйте ps -ef: он покажет все процессы с номером родителя.')
    const list = kind ? shell.processes : shell.processes.filter((p) => p.user === shell.scenario.user && /zsh/.test(p.command))
    if (kind === 'aux') return { shell, out: ['USER       PID %CPU COMMAND', ...list.map((p) => `${p.user.padEnd(8)} ${String(p.pid).padStart(5)} ${(p.cpu ?? '0.0').padStart(4)} ${p.command}`)].join('\n') }
    if (kind === '-ef') return { shell, out: ['UID        PID  PPID CMD', ...list.map((p) => `${p.user.padEnd(8)} ${String(p.pid).padStart(5)} ${String(p.ppid).padStart(5)} ${p.command}`)].join('\n') }
    return { shell, out: ['  PID CMD', ...list.map((p) => `${String(p.pid).padStart(5)} ${p.command}`)].join('\n') }
  },
  kill: ({ shell, root }, args) => {
    const pid = Number(args.at(-1))
    if (!args.length || !Number.isInteger(pid)) throw new ShellError('kill: usage: kill [-s sigspec] pid', 'Нужен номер процесса. Его показывает ps -ef.')
    const process = shell.processes.find((p) => p.pid === pid)
    if (!process) throw new ShellError(`kill: (${pid}) - No such process`, 'Процесса с таким номером нет.')
    if (!root && process.user !== shell.scenario.user) throw new ShellError(`kill: (${pid}) - Operation not permitted`, 'Это чужой процесс. Завершить его может владелец или root.')
    return { shell: { ...shell, processes: shell.processes.filter((p) => p.pid !== pid) }, out: '' }
  },
}

/** Дополнение по Tab: возвращает новую строку или null, если вариантов нет или их несколько. */
export function complete(shell: Shell, line: string): string | null {
  const at = Math.max(line.lastIndexOf(' '), line.lastIndexOf('|')) + 1
  const word = line.slice(at)
  const isCommand = /(^|\||&&|;|\bsudo)\s*$/.test(line.slice(0, at))
  const slash = word.lastIndexOf('/')
  const options = isCommand
    ? available(shell).map((c) => `${c} `)
    : children(shell, resolvePath(shell, slash === -1 ? '.' : word.slice(0, slash) || '/')).map((n) => {
        const full = word.slice(0, slash + 1) + n
        return shell.nodes[resolvePath(shell, full)]?.dir ? `${full}/` : `${full} `
      })
  const fit = options.filter((o) => o.startsWith(word) && (word.slice(slash + 1).startsWith('.') || !o.slice(slash + 1).startsWith('.')))
  if (!fit.length || !word) return null
  let common = fit[0]!
  for (const o of fit) while (!o.startsWith(common)) common = common.slice(0, -1)
  return common.length > word.length ? line.slice(0, at) + common : null
}

/* ---------- Задания ---------- */

export interface Check {
  /** Регулярное выражение для введённой команды. */
  command?: string
  /** Вывод должен содержать этот текст. */
  out?: string
  /** Вывод должен подходить под это регулярное выражение. */
  match?: string
  cwd?: string
  exists?: string
  missing?: string
  file?: { path: string; has: string }
  mode?: { path: string; is: string }
  /** Процесс с этим номером завершён. */
  gone?: number
  /** Команда должна закончиться этой ошибкой: задание на отказ в доступе. */
  err?: string
}

export interface Mission {
  id: string
  task: string
  hint: string
  solution: string
  check: Check
  why: string
  /** Приходит на повторение через 1, 3 и 7 дней. */
  repeat?: boolean
}

export interface Lab {
  scenario: Scenario
  missions: Mission[]
}

export function passed(check: Check, line: string, r: Result): boolean {
  const { shell } = r
  if (check.err !== undefined ? !r.err.includes(check.err) : r.err) return false
  if (check.command !== undefined && !new RegExp(check.command).test(cleanInput(line).replace(/\s+/g, ' '))) return false
  if (check.out !== undefined && !r.out.includes(check.out)) return false
  if (check.match !== undefined && !new RegExp(check.match).test(r.out)) return false
  if (check.cwd !== undefined && shell.cwd !== check.cwd) return false
  if (check.exists !== undefined && !shell.nodes[check.exists]) return false
  if (check.missing !== undefined && shell.nodes[check.missing]) return false
  if (check.file && !shell.nodes[check.file.path]?.text.includes(check.file.has)) return false
  if (check.mode && shell.nodes[check.mode.path]?.mode !== check.mode.is) return false
  if (check.gone !== undefined && shell.processes.some((p) => p.pid === check.gone)) return false
  return true
}

/** Состояние после первых count заданий: нужно после перезагрузки страницы и на повторении. */
export function shellAfter(lab: Lab, count: number): Shell {
  return lab.missions.slice(0, count).reduce((s, m) => run(s, m.solution).shell, createShell(lab.scenario))
}
