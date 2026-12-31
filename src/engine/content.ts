import modulesJson from '../../content/modules.json'
import type { LessonTasks, ModuleInfo, ModuleTest, Question } from './schema'
import { recall, type CommandInfo } from './usage'

export const modules = modulesJson as ModuleInfo[]

/** Модули с уроками: только их тесты открывают следующий модуль. */
export const readyIds = modules.filter((m) => m.lessons.length > 0).map((m) => m.id)

const texts = import.meta.glob<string>('/content/*/*/lesson.md', { query: '?raw', import: 'default' })
const tasks = import.meta.glob<LessonTasks>('/content/*/*/tasks.json', { import: 'default' })
const tests = import.meta.glob<ModuleTest>('/content/*/test.json', { import: 'default' })

export interface LessonRef {
  /** «модуль/урок», этот же ключ используется в прогрессе. */
  key: string
  module: ModuleInfo
  id: string
  title: string
  skill: string
  minutes: number
  linux: ModuleInfo['lessons'][number]['linux']
  number: string
}

export const allLessons: LessonRef[] = modules.flatMap((module) =>
  module.lessons.map((lesson, i) => ({
    ...lesson,
    key: `${module.id}/${lesson.id}`,
    module,
    number: `${Number(module.id.slice(0, 2))}.${i + 1}`,
  })),
)

export const findLesson = (key: string) => allLessons.find((l) => l.key === key)
export const findModule = (id: string) => modules.find((m) => m.id === id)

async function load<T>(files: Record<string, () => Promise<T>>, path: string): Promise<T> {
  const file = files[path]
  if (!file) throw new Error(`Нет файла ${path}`)
  return file()
}

export async function loadLesson(key: string) {
  const [text, data] = await Promise.all([
    load(texts, `/content/${key}/lesson.md`),
    load(tasks, `/content/${key}/tasks.json`),
  ])
  return { text, tasks: data, commands: await lessonCommands(key, data) }
}

/** Команды всех уроков. Лежат отдельно, чтобы не утяжелять первую загрузку. */
export const loadCommands = async () =>
  (await import('../../content/commands.json')).default as unknown as Record<string, CommandInfo[]>

/** Команды для шага «Linux»: новые и те из прошлых уроков, что понадобятся в заданиях. */
export async function lessonCommands(key: string, data: LessonTasks) {
  const all = await loadCommands()
  const own = all[key] ?? []
  const earlier = allLessons.slice(0, allLessons.findIndex((l) => l.key === key)).flatMap((l) => all[l.key] ?? [])
  return { own, known: recall(data.lab.missions.map((m) => m.solution), own, earlier) }
}

export const loadTest = (moduleId: string) => load(tests, `/content/${moduleId}/test.json`)

/** Ключ оценки за команды Linux этого урока. */
export const linuxSkill = (lessonKey: string) => `${lessonKey}:linux`

const LAB = 'lab-'
/** Имя задания терминала в очереди повторения. */
export const missionId = (id: string) => LAB + id
/** Всё, что урок ставит на повторение: вопросы и отмеченные задания терминала. */
export const reviewIds = (data: LessonTasks): string[] => [
  ...reviewQuestions(data).map((q) => q.id),
  ...data.lab.missions.filter((m) => m.repeat).map((m) => missionId(m.id)),
]
export const findMission = (data: LessonTasks, id: string) =>
  id.startsWith(LAB) ? data.lab.missions.findIndex((m) => missionId(m.id) === id) : -1

/** Вопросы урока, которые потом приходят на повторение. */
export const reviewQuestions = (data: LessonTasks): Question[] => [
  ...data.quiz,
  ...data.practice.flatMap((p) => (p.type === 'cases' ? p.questions : [])),
]

/** Страницы-практики внутри модулей: тренажёр SIEM, игра и собеседование. */
export const extras: Record<string, { to: string; title: string; about: string }[]> = {
  '04-soc': [
    { to: '/siem', title: 'Тренажёр SIEM', about: 'поиск по журналам' },
    { to: '/shift', title: 'Смена аналитика', about: 'разбор алертов' },
  ],
  '09-interview': [
    { to: '/interview', title: 'Тренировка с таймером', about: '5 вопросов' },
    { to: '/interview/mock', title: 'Пробное собеседование', about: '10 вопросов подряд' },
  ],
}

/** Отдельный навык: ответы смены не вытесняют оценки уроков. */
export const SHIFT_SKILL = '04-soc/shift'
export const SIEM_SKILL = '04-soc/siem'

/** Темы собеседования по началу id вопроса: сам файл вопросов большой и грузится отдельно. */
export const INTERVIEW_TOPICS: Record<string, string> = {
  me: 'О себе',
  net: 'Сети',
  lin: 'Linux',
  th: 'Теория ИБ',
  at: 'Атаки',
  soc: 'Работа SOC',
  win: 'Windows',
  inv: 'Расследования',
}
