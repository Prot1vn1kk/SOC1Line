import type { Page } from '@playwright/test'

const lesson = (over: object) => ({ step: 0, pass: 1, answers: {}, matches: {}, labs: {}, note: '', selfRating: null, done: false, ...over })
export const FIRST = '00-start/01-computer'

/** Человек прошёл первый урок неделю назад, ошибался и бросил второй на терминале. */
export const seed = (page: Page, over: object = {}) =>
  page.addInitScript(
    (p) => localStorage.getItem('soc1line.progress') ?? localStorage.setItem('soc1line.progress', JSON.stringify(p)),
    {
      version: 1,
      lessons: { [FIRST]: lesson({ step: 5, done: true, selfRating: 2, note: 'память и диск' }), '00-start/02-os': lesson({ step: 3 }) },
      skills: { [FIRST]: [1, 0, 0, 0], [`${FIRST}:linux`]: [1, 1, 1, 1] },
      tests: Object.fromEntries(['00-start', '01-net', '02-theory', '03-attacks'].map((m) => [m, { pass: 1, draft: {}, finished: false, best: null, skipped: true }])),
      review: {},
      days: {},
      shifts: {},
      interview: {},
      ...over,
    },
  )
