import { allLessons, linuxSkill, modules, SHIFT_SKILL, SIEM_SKILL } from '../engine/content'
import { localDay, progressSchema, skillScore, streak, type Progress } from '../engine/progress'
import { weakSpots } from '../engine/weak'

export function exportFile(p: Progress) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(p, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a')
  a.href = url
  a.download = `soc1line-${localDay()}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function parseProgress(raw: string): Progress {
  try {
    return progressSchema.parse(JSON.parse(raw))
  } catch {
    throw new Error('Это не файл прогресса SOC1Line или он повреждён. Текущий прогресс не изменён.')
  }
}

/** Текст, который ученик вставляет в чат с Claude. */
export function chatReport(p: Progress, today = localDay()): string {
  const lines = [`Мой прогресс в курсе «SOC L1 с нуля» на ${today}.`, `Серия: ${streak(p, today).current} дн.`, '', 'Уроки (оценка навыка от 0 до 5):']
  const weak = weakSpots(p).map((w) => w.title)
  for (const lesson of allLessons) {
    const own = p.lessons[lesson.key]
    if (!own) continue
    const score = skillScore(p, lesson.key)
    const linux = skillScore(p, linuxSkill(lesson.key))
    const self = own.selfRating === null ? '' : `, самооценка объяснения ${own.selfRating}`
    lines.push(
      `- ${lesson.number} ${lesson.title}: ${own.done ? 'пройден' : 'начат'}, оценка ${score ?? 'нет'}, Linux (${lesson.linux.skill}) ${linux ?? 'нет'}${self}`,
    )
  }
  if (lines.length === 4) lines.push('- пока ничего не начато')
  const tests = modules.filter((m) => p.tests[m.id])
  if (tests.length) {
    lines.push('', 'Тесты модулей:')
    for (const m of tests) {
      const t = p.tests[m.id]!
      const best = t.best === null ? 'не сдавался' : `лучший результат ${Math.round(t.best * 100)}%`
      lines.push(`- ${m.title}: ${best}${t.skipped ? ', проверка пропущена' : ''}`)
    }
  }
  const shift = skillScore(p, SHIFT_SKILL)
  if (shift !== null) lines.push('', `Игра «Смена аналитика», разбор алертов: оценка ${shift} из 5.`)
  const siem = skillScore(p, SIEM_SKILL)
  if (siem !== null) lines.push('', `Тренажёр SIEM, поиск событий: оценка ${siem} из 5.`)
  const answered = Object.values(p.interview)
  if (answered.length) {
    const share = answered.reduce((n, i) => n + i.share, 0) / answered.length
    lines.push('', `Вопросы собеседования: отвечено на ${answered.length}, в среднем названо ${Math.round(share * 100)}% нужных пунктов.`)
  }
  const mock = p.mocks.at(-1)
  if (mock) lines.push('', `Пробное собеседование ${mock.day}: названо ${Math.round(mock.share * 100)}% нужных пунктов.`)
  lines.push('', `Слабые темы: ${weak.length ? weak.join('; ') : 'нет'}.`, '')
  lines.push(
    weak.length
      ? 'Проверь меня устно по слабым темам. Задавай по одному вопросу, жди мой ответ, потом объясни ошибки простыми словами.'
      : 'Проверь меня устно по пройденным темам. Задавай по одному вопросу, жди мой ответ, потом объясни ошибки простыми словами.',
  )
  return lines.join('\n')
}
