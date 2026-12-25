import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lessonSchema, modulesSchema, testSchema, type Question } from '../src/engine/schema'

const root = join(import.meta.dirname, '..', 'content')
const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
const modules = modulesSchema.parse(json(join(root, 'modules.json')))
const ready = modules.filter((m) => m.lessons.length)
const lessons = ready.flatMap((m) => m.lessons.map((l) => ({ key: `${m.id}/${l.id}`, dir: join(root, m.id, l.id) })))

const allFiles = readdirSync(root, { recursive: true, encoding: 'utf8' })
  .map((f) => join(root, f))
  .filter((f) => statSync(f).isFile())

const questionsOf = (dir: string): Question[] => {
  const t = lessonSchema.parse(json(join(dir, 'tasks.json')))
  return [...t.quiz, ...t.practice.flatMap((p) => ('questions' in p ? p.questions : p.type === 'card' ? p.fields : []))]
}

describe('уроки', () => {
  it.each(lessons)('$key: файлы на месте и соответствуют схеме', ({ dir }) => {
    expect(readFileSync(join(dir, 'lesson.md'), 'utf8').length).toBeGreaterThan(1500)
    const result = lessonSchema.safeParse(json(join(dir, 'tasks.json')))
    expect(result.error?.issues ?? []).toEqual([])
  })

  it.each(lessons)('$key: в теории есть схема', ({ dir }) => {
    expect(readFileSync(join(dir, 'lesson.md'), 'utf8')).toContain('```flow')
  })

  it('каждая папка урока указана в modules.json', () => {
    for (const m of readdirSync(root).filter((d) => statSync(join(root, d)).isDirectory())) {
      for (const l of readdirSync(join(root, m)).filter((d) => statSync(join(root, m, d)).isDirectory())) {
        expect(lessons.map((x) => x.key)).toContain(`${m}/${l}`)
      }
    }
  })
})

describe('тесты модулей', () => {
  it.each(ready)('$id: тест есть, навыки вопросов существуют', (m) => {
    const file = join(root, m.id, 'test.json')
    expect(existsSync(file)).toBe(true)
    const result = testSchema.safeParse(json(file))
    expect(result.error?.issues ?? []).toEqual([])
    for (const q of result.data!.questions) expect(m.lessons.map((l) => l.id), q.id).toContain(q.skill)
  })
})

describe('вопросы', () => {
  const questions = [
    ...lessons.flatMap((l) => questionsOf(l.dir)),
    ...ready.flatMap((m) => testSchema.parse(json(join(root, m.id, 'test.json'))).questions),
  ]

  it('у каждого вопроса есть верный ответ и объяснение каждого варианта', () => {
    expect(questions.length).toBeGreaterThan(0)
    for (const q of questions) {
      expect(q.options[q.answer], q.id).toBeDefined()
      for (const o of q.options) expect(o.why.length, `${q.id}: ${o.text}`).toBeGreaterThan(10)
    }
  })

  it('номера вопросов не повторяются', () => {
    const ids = questions.map((q) => q.id)
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([])
  })

  it('верный ответ нельзя угадать по длине', () => {
    const longest = questions.filter((q) =>
      q.options.every((o, i) => i === q.answer || o.text.length < q.options[q.answer]!.text.length),
    )
    expect(longest.length / questions.length).toBeLessThan(0.35)
  })
})

describe('правила контента', () => {
  const allowed = /^(192\.0\.2|198\.51\.100|203\.0\.113|10\.\d+\.\d+|192\.168\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+|127\.0\.0|255\.\d+\.\d+|0\.0\.0)\./

  it('внешние IP-адреса только из учебных диапазонов', () => {
    for (const file of allFiles) {
      const found = readFileSync(file, 'utf8').match(/\b\d{1,3}(\.\d{1,3}){3}\b/g) ?? []
      expect(found.filter((ip) => !allowed.test(ip)), file).toEqual([])
    }
  })

  it('адреса электронной почты только выдуманные, в зоне .example', () => {
    for (const file of allFiles) {
      const found = readFileSync(file, 'utf8').match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []
      expect(found.filter((a) => !a.endsWith('.example') && a !== 'git@github.com'), file).toEqual([])
    }
  })
})
