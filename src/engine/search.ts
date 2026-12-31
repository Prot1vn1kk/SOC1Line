import { allLessons, extras, loadCommands } from './content'
import { glossary } from './glossary'
import { questions } from './interview'

// Отдельные копии текстов (&search): они попадают в файл поиска целиком и не тянут по запросу на каждый урок.
const texts = import.meta.glob<string>('/content/*/*/lesson.md', { query: '?raw&search', import: 'default', eager: true })

export type Kind = 'term' | 'lesson' | 'command' | 'page' | 'question'

export interface Entry {
  kind: Kind
  title: string
  /** Где это: «Урок 1.5 DNS и DHCP». */
  where: string
  text: string
  to: string
}

const strip = (md: string) =>
  md
    .replace(/```\w*|[*`>]|\|?\s*:?-{3,}:?\s*\|?/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\|/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const PAGES: Entry[] = [
  { kind: 'page', title: 'Повторение', where: 'Раздел', text: 'вопросы, которые пора повторить', to: '/review' },
  { kind: 'page', title: 'Команды Linux', where: 'Раздел', text: 'шпаргалка по всем командам курса', to: '/commands' },
  { kind: 'page', title: 'Прогресс', where: 'Раздел', text: 'слабые места, оценки, копия в файле, установка приложения на телефон', to: '/progress' },
  { kind: 'page', title: 'Словарь', where: 'Раздел', text: 'все термины курса', to: '/terms' },
  { kind: 'page', title: 'Аккаунт', where: 'Раздел', text: 'вход, выход, пароль', to: '/account' },
  ...Object.values(extras)
    .flat()
    .map((x): Entry => ({ kind: 'page', title: x.title, where: 'Практика', text: x.about, to: x.to })),
]

let index: Promise<Entry[]> | null = null

export const loadIndex = () => (index ??= build().catch((e) => ((index = null), Promise.reject(e))))

async function build(): Promise<Entry[]> {
  const commands = await loadCommands()
  return [
    ...glossary.map((t): Entry => ({ kind: 'term', title: t.term, where: t.full ?? '', text: t.text, to: `/terms?q=${encodeURIComponent(t.term)}` })),
    ...allLessons.flatMap((l) => {
      const [intro = '', ...parts] = texts[`/content/${l.key}/lesson.md`]!.split(/^## /m)
      const where = `Урок ${l.number} ${l.title}`
      const to = `/lesson/${l.key}?section=`
      return [
        { kind: 'lesson', title: l.title, where: `Урок ${l.number}`, text: strip(intro), to: `${to}0` },
        ...parts.map((part, i) => {
          const end = part.indexOf('\n')
          return { kind: 'lesson', title: strip(part.slice(0, end)), where, text: strip(part.slice(end)), to: `${to}${i + 1}` }
        }),
      ] as Entry[]
    }),
    ...allLessons.flatMap((l) =>
      (commands[l.key] ?? []).map(
        (c): Entry => ({
          kind: 'command',
          title: c.example,
          where: `Команда из урока ${l.number}`,
          text: `${c.what}. ${(c.parts ?? []).map(([part, meaning]) => `${part} — ${meaning}`).join('; ')}`,
          to: `/commands?lesson=${encodeURIComponent(l.key)}&name=${encodeURIComponent(c.name)}`,
        }),
      ),
    ),
    ...questions.map((q): Entry => ({ kind: 'question', title: q.question, where: `Собеседование: ${q.topic}`, text: q.answer, to: `/interview?question=${q.id}` })),
    ...PAGES,
  ]
}

const plain = (s: string) => s.toLowerCase().replaceAll('ё', 'е')

/** Срезаем окончание, чтобы «порты» находили «порт», а «процессов» — «процесс». */
function stem(word: string) {
  if (!/^[а-я]+$/.test(word) || word.length < 4) return word
  return word.slice(0, word.length > 6 ? -2 : -1)
}

/** Где в тексте начинается слово с такой основой, −1 — нигде. */
function wordAt(text: string, w: string): number {
  for (let at = text.indexOf(w); at !== -1; at = text.indexOf(w, at + 1)) {
    if (at === 0 || !/[\p{L}\p{N}]/u.test(text[at - 1]!) || !/^[\p{L}\p{N}]/u.test(w)) return at
  }
  return -1
}

const EN = "qwertyuiop[]asdfghjkl;'zxcvbnm,.`"
const RU = 'йцукенгшщзхъфывапролджэячсмитьбюё'
const swap = (s: string, from: string, to: string) => [...s].map((c) => to[from.indexOf(c)] ?? c).join('')

export interface Found extends Entry {
  /** Кусок текста вокруг найденного слова. */
  snippet: string
  words: string[]
}

export function search(entries: Entry[], query: string, limit = 12): Found[] {
  const q = plain(query.trim())
  if (!q) return []
  const direct = match(entries, q, limit)
  if (direct.length) return direct
  // Забыли переключить раскладку: «вты» вместо «dns».
  return [swap(q, RU, EN), swap(q, EN, RU)].filter((s) => s !== q).flatMap((s) => match(entries, s, limit)).slice(0, limit)
}

function match(entries: Entry[], q: string, limit: number): Found[] {
  const words = q.split(/\s+/).map(stem)
  const found: (Found & { score: number })[] = []
  for (const e of entries) {
    const title = plain(e.title)
    const where = plain(e.where)
    const text = plain(e.text)
    let score = 0
    let first = -1
    for (const w of words) {
      const inTitle = wordAt(title, w) !== -1
      const inWhere = wordAt(where, w) !== -1
      const at = wordAt(text, w)
      if (!inTitle && !inWhere && at === -1) {
        score = -1
        break
      }
      if (first === -1) first = at
      score += (inTitle ? 30 : 0) + (inWhere ? 8 : 0) + (at !== -1 ? 4 : 0)
    }
    if (score < 0) continue
    if (title === q) score += 100
    else if (title.startsWith(q)) score += 25
    if (e.kind === 'term') score += 10
    if (e.kind === 'question') score -= 6
    const from = first > 60 ? e.text.lastIndexOf(' ', first - 40) + 1 : 0
    found.push({ ...e, score, words, snippet: `${from > 0 ? '…' : ''}${e.text.slice(from, from + 150)}${e.text.length > from + 150 ? '…' : ''}` })
  }
  return found.sort((a, b) => b.score - a.score).slice(0, limit)
}
