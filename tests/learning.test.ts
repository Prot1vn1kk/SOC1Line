import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { allLessons, findLesson, INTERVIEW_TOPICS, SIEM_SKILL } from '../src/engine/content'
import { findTerms, glossary, glossarySchema } from '../src/engine/glossary'
import { MOCK_SIZE, pickMock, questions, studied, topics } from '../src/engine/interview'
import { answerReview, emptyProgress, mergeProgress, newLesson, newTest, scheduleLesson, type Progress } from '../src/engine/progress'
import { loadIndex, search } from '../src/engine/search'
import { minutesLeft } from '../src/engine/steps'
import { duration, nextLesson, todayPlan } from '../src/engine/today'
import { weakSpots } from '../src/engine/weak'
import { chatReport } from '../src/storage/transfer'

const today = '2026-12-31'
const first = allLessons[0]!.key
const second = allLessons[1]!.key
const some = (over: Partial<Progress>): Progress => ({ ...emptyProgress(), ...over })
const answers = (row: string) => [...row].map((c): 0 | 1 => (c === '+' ? 1 : 0))
const lesson = (key: string) => readFileSync(`content/${key}/lesson.md`, 'utf8')

describe('слабые места', () => {
  it('сначала самые слабые, хорошие темы не попадают', () => {
    const p = some({
      skills: { [first]: answers('++++'), [second]: answers('+---'), [SIEM_SKILL]: answers('+-+-') },
      lessons: { [first]: { ...newLesson(), done: true, selfRating: 2 } },
      interview: { 'net-osi': { share: 0.1, tries: 1, day: today } },
    })
    expect(weakSpots(p).map((w) => w.to)).toEqual([
      `/interview?topic=${encodeURIComponent('Сети')}`,
      `/review/${second}`,
      `/review/${first}/explain`,
      '/siem',
    ])
  })
  it('по двум ошибкам вывода не делаем', () => expect(weakSpots(some({ skills: { [first]: answers('--') } }))).toEqual([]))
  it('несданный тест — слабое место, сданный — нет', () => {
    const test = (best: number) => weakSpots(some({ tests: { '00-start': { ...newTest(), best } } }))
    expect(test(0.6)[0]?.to).toBe('/test/00-start')
    expect(test(0.8)).toEqual([])
  })
  it('темы собеседования совпадают с вопросами', () => {
    expect(new Set(Object.values(INTERVIEW_TOPICS))).toEqual(new Set(topics))
    for (const q of questions) expect(INTERVIEW_TOPICS[q.id.split('-')[0]!], q.id).toBe(q.topic)
  })
})

describe('план на сегодня', () => {
  it('новичку — первый урок', () => expect(todayPlan(emptyProgress(), today).map((i) => i.to)).toEqual([`/lesson/${first}`]))
  it('повторение, начатый урок с остатком времени, слабая тема', () => {
    let p = some({ lessons: { [first]: { ...newLesson(), done: true }, [second]: { ...newLesson(), step: 3 } }, skills: { [first]: answers('--+') } })
    p = scheduleLesson(p, first, ['q1', 'q2'], '2026-12-30')
    const plan = todayPlan(p, today)
    expect(plan.map((i) => i.to)).toEqual(['/review', `/lesson/${second}`, `/review/${first}`])
    expect(plan[1]!.note).toContain('Linux')
    expect(plan[1]!.minutes).toBeLessThan(findLesson(second)!.minutes)
  })
  it('уроки модуля пройдены — зовёт на тест', () => {
    const lessons = Object.fromEntries(allLessons.filter((l) => l.module.id === '00-start').map((l) => [l.key, { ...newLesson(), done: true }]))
    expect(nextLesson(some({ lessons }))).toBeUndefined()
    expect(todayPlan(some({ lessons }), today)[0]?.to).toBe('/test/00-start')
  })
  it('время', () => {
    expect([duration(35), duration(130), duration(120), duration(0)]).toEqual(['35 мин', '2 ч 10 мин', '2 ч', '0 мин'])
    expect(minutesLeft(40, { step: 5, done: true })).toBe(0)
    expect(minutesLeft(40, undefined)).toBe(40)
  })
})

describe('повторение раньше срока', () => {
  const key = `${first}#q1`
  const p = scheduleLesson(emptyProgress(), first, ['q1'], today)
  it('верный ответ срок не двигает, ошибка возвращает на завтра', () => {
    expect(answerReview(p, key, true, today)).toEqual(p)
    expect(answerReview(p, key, false, today).review[key]).toEqual({ stage: 0, due: '2027-01-01' })
  })
})

describe('слияние новых разделов', () => {
  it('берёт дальше пройденное дело и более полный список собеседований', () => {
    const a = some({ siem: { first: { pass: 1, done: { a: true, b: false } } }, mocks: [{ day: today, share: 0.5 }] })
    const b = some({ siem: { first: { pass: 1, done: { a: true } }, spray: { pass: 1, done: {} } } })
    for (const m of [mergeProgress(a, b), mergeProgress(b, a)]) {
      expect(m.siem.first!.done).toEqual({ a: true, b: false })
      expect(Object.keys(m.siem).sort()).toEqual(['first', 'spray'])
      expect(m.mocks).toHaveLength(1)
    }
    expect(chatReport(a)).toContain('50%')
  })
})

describe('словарь', () => {
  it('записи правильные, номера не повторяются', () => {
    glossarySchema.parse(glossary)
    expect(new Set(glossary.map((t) => t.id)).size).toBe(glossary.length)
    expect(new Set(glossary.map((t) => t.term.toLowerCase())).size).toBe(glossary.length)
  })
  it.each(glossary)('$term: урок есть, и термин в нём встречается', (t) => {
    expect(findLesson(t.lesson), t.lesson).toBeDefined()
    // Ищем только этот термин: остальные помечаем найденными.
    const others = new Set(glossary.filter((x) => x.id !== t.id).map((x) => x.id))
    if (!t.quiet) expect(findTerms(lesson(t.lesson), others).map((h) => h.id)).toEqual([t.id])
  })
  it('почтовый шлюз — не шлюз сети', () => {
    expect(findTerms('Письмо задержал почтовый шлюз.', new Set())).toEqual([])
    expect(findTerms('Компьютер спросил адрес шлюза.', new Set()).map((h) => h.text)).toEqual(['шлюза'])
  })
  it('термин отмечается один раз за урок', () => {
    const seen = new Set<string>()
    expect(findTerms('DNS отвечает на порту 53.', seen)).toHaveLength(1)
    expect(findTerms('DNS отвечает ещё раз.', seen)).toEqual([])
  })
})

describe('поиск', () => {
  const top = async (q: string) => search(await loadIndex(), q)[0]
  it('находит термин, команду с ключом и раздел урока', async () => {
    expect((await top('dmz'))?.kind).toBe('term')
    expect((await top('grep -v'))?.title).toMatch(/^grep -v/)
    expect((await top('как искать в siem'))?.to).toMatch(/04-soc\/01-siem\?section=\d/)
  })
  it('понимает другую форму слова и забытую раскладку', async () => {
    expect((await top('фишинга'))?.title).toMatch(/фишинг/i)
    expect((await top('вья'))?.title).toBe('DMZ')
    expect((await top('пкуз'))?.title).toBe((await top('grep'))?.title)
  })
  it('на бессмыслицу и пустоту не отвечает', async () => {
    expect(await top('')).toBeUndefined()
    expect(await top('йцукенг')).toBeUndefined()
  })
  it('ссылки ведут на существующие уроки', async () => {
    for (const e of await loadIndex()) {
      const key = /^\/lesson\/([^?]+)/.exec(e.to)?.[1]
      if (key) expect(findLesson(key), e.to).toBeDefined()
    }
  })
})

describe('пробное собеседование', () => {
  it.each(['1', '2', '3', '4', '5'])('десять разных вопросов: сначала о себе, темы по порядку (%s)', (seed) => {
    const list = pickMock(questions, seed)
    expect(list).toHaveLength(MOCK_SIZE)
    expect(new Set(list).size).toBe(MOCK_SIZE)
    expect(list[0]!.id).toBe('me-intro')
    expect(list.at(-1)!.topic).toBe('О себе')
    expect(new Set(list.map((q) => q.topic)).size).toBe(topics.length)
  })
  it('пройдено мало уроков — вопросов меньше, но без повторов', () => {
    const list = pickMock(studied(emptyProgress()), 'x')
    expect(list.length).toBeGreaterThan(0)
    expect(new Set(list).size).toBe(list.length)
  })
})
