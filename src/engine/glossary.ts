import { z } from 'zod'
import raw from '../../content/glossary.json'

const text = z.string().trim().min(1)

export const glossarySchema = z.array(
  z.strictObject({
    id: z.string().regex(/^[a-z0-9-]+$/),
    term: text,
    /** Расшифровка или английское название. */
    full: text.optional(),
    /** Как термин встречается в тексте. Звёздочка заменяет русское окончание. */
    find: z.array(text).min(1),
    /** Сочетания, где то же слово значит другое: почтовый шлюз — не шлюз сети. */
    not: z.array(text).min(1).optional(),
    /** Слово слишком частое, чтобы подчёркивать его в уроках. */
    quiet: z.literal(true).optional(),
    /** Урок, где термин объясняют подробно. */
    lesson: text,
    text: z.string().min(20).max(260),
  }),
)

export type Term = z.infer<typeof glossarySchema>[number]

export const glossary = raw as Term[]

const byId = new Map(glossary.map((t) => [t.id, t]))
export const findTerm = (id: string) => byId.get(id)

/** «ложн* срабатыван*» → выражение, которое находит любую форму целым словом. */
const pattern = (form: string) =>
  form
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '\\s+')
    .replace(/\*/g, '[а-яё]{0,4}')

// Аббревиатуры ищем с учётом регистра: «IDS» не должно находиться в «ids». Русские слова — в любом.
const cyrillic = (form: string) => /[а-яё]/i.test(form)
const expression = (forms: string[], flags: string) =>
  new RegExp(`(?<![\\p{L}\\p{N}_./@-])(?:${forms.map(pattern).join('|')})(?![\\p{L}\\p{N}_@])`, flags)

const finders = glossary.map((term) => ({
  term,
  other: term.not && expression(term.not, 'giu'),
  list: [
    expression(term.find.filter(cyrillic), 'iu'),
    expression(term.find.filter((f) => !cyrillic(f)), 'u'),
  ].filter((r) => !r.source.includes('(?:)')),
}))

export interface Hit {
  id: string
  at: number
  text: string
}

/** Первые упоминания терминов в куске текста. seen — что в этом уроке уже отмечено. */
export function findTerms(source: string, seen: Set<string>): Hit[] {
  const hits: Hit[] = []
  for (const { term, list, other } of finders) {
    if (term.quiet || seen.has(term.id)) continue
    const text = other ? source.replace(other, (m) => ' '.repeat(m.length)) : source
    for (const r of list) {
      const m = r.exec(text)
      if (m) {
        hits.push({ id: term.id, at: m.index, text: m[0] })
        break
      }
    }
  }
  // Термины могут пересекаться: «DNS» внутри «DNS-туннель». Оставляем более длинный.
  hits.sort((a, b) => a.at - b.at || b.text.length - a.text.length)
  const kept: Hit[] = []
  let end = 0
  for (const h of hits) {
    if (h.at < end) continue
    kept.push(h)
    seen.add(h.id)
    end = h.at + h.text.length
  }
  return kept
}
