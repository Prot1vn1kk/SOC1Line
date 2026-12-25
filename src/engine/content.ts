import modulesJson from '../../content/modules.json'
import type { LessonTasks, ModuleInfo, ModuleTest, Question } from './schema'

export const modules = modulesJson as ModuleInfo[]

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
  return { text, tasks: data }
}

export const loadTest = (moduleId: string) => load(tests, `/content/${moduleId}/test.json`)

/** Вопросы урока, которые потом приходят на повторение. */
export const reviewQuestions = (data: LessonTasks): Question[] => [
  ...data.quiz,
  ...data.practice.flatMap((p) => (p.type === 'cases' ? p.questions : [])),
]
