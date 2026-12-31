import type { CSSProperties } from 'react'
import { allLessons, modules, type LessonRef } from '../engine/content'
import { skillScore, type Progress } from '../engine/progress'
import { nextLesson } from '../engine/today'
import { plural } from './bits'

const WEAK = 2

/** Вид одной отметки: чем выше, тем лучше оценка. Следующий урок всегда во весь рост. */
function mark(p: Progress, key: string, next: string | undefined): { kind: string; height: number } {
  if (key === next) return { kind: 'next', height: 100 }
  const own = p.lessons[key]
  if (!own) return { kind: '', height: 15 }
  if (!own.done) return { kind: 'begun', height: 35 }
  const score = skillScore(p, key) ?? 0
  return { kind: score <= WEAK ? 'weak' : 'done', height: 25 + score * 15 }
}

function Marks({ list, progress: p, fresh }: { list: LessonRef[]; progress: Progress; fresh?: string }) {
  const next = nextLesson(p)?.key
  return list.map((l) => {
    const { kind, height } = mark(p, l.key, next)
    return <i key={l.key} className={`${kind} ${fresh === l.key ? 'fresh' : ''}`} style={{ '--h': `${height}%` } as CSSProperties} />
  })
}

const isDone = (p: Progress) => (l: LessonRef) => Boolean(p.lessons[l.key]?.done)

/** Лента курса: по отметке на каждый урок, модули разделены промежутками. fresh — урок, который только что закончен. */
export function CourseStrip({ progress: p, fresh }: { progress: Progress; fresh?: string }) {
  const done = allLessons.filter(isDone(p))
  const weak = done.filter((l) => (skillScore(p, l.key) ?? 0) <= WEAK).length
  const next = nextLesson(p)
  const label = `Лента курса: ${plural(done.length, 'урок пройден', 'урока пройдено', 'уроков пройдено')} из ${allLessons.length}${next ? `, следующий ${next.number} ${next.title}` : ''}${weak ? `, слабых ${weak}` : ''}`
  return (
    <div className="strip" role="img" aria-label={label}>
      {modules
        .filter((m) => m.lessons.length)
        .map((m) => (
          <span key={m.id} style={{ flex: m.lessons.length }}>
            <Marks list={allLessons.filter((l) => l.module === m)} progress={p} fresh={fresh} />
          </span>
        ))}
    </div>
  )
}

/** Та же лента для одного модуля: в меню, в программе и в оценках. */
export function ModuleMarks({ module, progress: p }: { module: LessonRef['module']; progress: Progress }) {
  const list = allLessons.filter((l) => l.module === module)
  return (
    <span className="marks" role="img" aria-label={`пройдено ${list.filter(isDone(p)).length} из ${list.length}`}>
      <Marks list={list} progress={p} />
    </span>
  )
}
