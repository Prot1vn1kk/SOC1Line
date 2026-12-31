import { useId, useRef, useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { findLesson } from '../engine/content'
import { findTerm } from '../engine/glossary'

const WIDTH = 352
const GAP = 8

/** Слово в тексте урока: по нажатию показывает определение. Esc и нажатие мимо закрывают его. */
export function TermButton({ id, children }: { id: string; children: ReactNode }) {
  const popover = useId()
  const button = useRef<HTMLButtonElement>(null)
  const [place, setPlace] = useState<React.CSSProperties>()
  const term = findTerm(id)
  if (!term) return children
  const lesson = findLesson(term.lesson)

  function open() {
    const r = button.current!.getBoundingClientRect()
    // На телефоне определение встаёт над нижней панелью: до него удобно дотянуться, и слово остаётся видно.
    if (innerWidth < 700) return setPlace(undefined)
    const left = Math.max(GAP, Math.min(r.left, innerWidth - WIDTH - GAP * 2))
    setPlace(
      r.bottom > innerHeight * 0.6
        ? { left, right: 'auto', top: 'auto', bottom: innerHeight - r.top + GAP, width: WIDTH }
        : { left, right: 'auto', bottom: 'auto', top: r.bottom + GAP, width: WIDTH },
    )
  }

  return (
    <>
      <button ref={button} type="button" className="term" popoverTarget={popover} onClick={open}>
        {children}
      </button>
      <span id={popover} popover="auto" role="dialog" aria-label={term.term} className="term-card" style={place}>
        <b>{term.term}</b>
        {term.full && <small>{term.full}</small>}
        <span>{term.text}</span>
        {lesson && (
          <Link to={`/lesson/${lesson.key}?section=0`}>
            Подробно: урок {lesson.number} {lesson.title}
          </Link>
        )}
      </span>
    </>
  )
}
