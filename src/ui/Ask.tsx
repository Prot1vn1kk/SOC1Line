import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ANSWER_SECONDS, type InterviewQuestion } from '../engine/interview'
import { localDay } from '../engine/progress'
import { update } from '../storage/store'

/** Запоминает, какая доля нужного прозвучала в последнем ответе на вопрос. */
export const saveAnswer = (id: string, share: number) =>
  update((p) => ({ ...p, interview: { ...p.interview, [id]: { share, tries: (p.interview[id]?.tries ?? 0) + 1, day: localDay() } } }))

/** Один вопрос с таймером. Образец открывается сразу после ответа. */
export function Ask(props: { question: InterviewQuestion; number: string; onDone: (share: number) => void; onStop: () => void }) {
  const { question } = props
  const [open, setOpen] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])
  return (
    <>
      <p className="crumbs">
        <button className="link" onClick={props.onStop}>
          Все вопросы
        </button>{' '}
        / {props.number}
      </p>
      <section className="card">
        <p className="label">{question.topic}</p>
        <h1 ref={heading} tabIndex={-1} className="step-title ask">
          {question.question}
        </h1>
        {!open && (
          <>
            <Timer late="Время вышло. Закончите мысль и откройте образец." />
            <button onClick={() => setOpen(true)} data-next>
              Показать образец
            </button>
          </>
        )}
      </section>
      {open && <Sample question={question} onDone={props.onDone} />}
    </>
  )
}

/** Образец ответа и список того, что должно было прозвучать. Без links ссылки на урок нет: уход со страницы стёр бы записи. */
export function Sample({ question, onDone, links = true }: { question: InterviewQuestion; onDone: (share: number) => void; links?: boolean }) {
  const [named, setNamed] = useState<Set<number>>(new Set())
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])
  return (
    <section className="card">
      <h2 ref={heading} tabIndex={-1} className="step-title">
        Образец ответа
      </h2>
      <p>{question.answer}</p>
      {links && question.lesson && (
        <p>
          <Link to={`/lesson/${question.lesson}`}>Открыть урок по теме</Link>
        </p>
      )}
      <fieldset>
        <legend>Что прозвучало в вашем ответе?</legend>
        {question.points.map((point, i) => (
          <label key={point} className="tick">
            <input
              type="checkbox"
              checked={named.has(i)}
              onChange={() => {
                const next = new Set(named)
                if (!next.delete(i)) next.add(i)
                setNamed(next)
              }}
            />
            {point}
          </label>
        ))}
      </fieldset>
      <div className="buttons">
        <button onClick={() => onDone(named.size / question.points.length)} data-next>
          {named.size === 0 ? 'Дальше: ничего не прозвучало' : 'Дальше'}
        </button>
      </div>
    </section>
  )
}

export function Timer({ late }: { late: string }) {
  const [end] = useState(() => Date.now() + ANSWER_SECONDS * 1000)
  const [now, setNow] = useState(() => Date.now())
  const left = Math.max(0, Math.ceil((end - now) / 1000))
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className="timer">
      <p role="timer" aria-label="Осталось времени">
        <b>
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </b>
      </p>
      <progress value={left} max={ANSWER_SECONDS} aria-hidden="true" />
      <p className="muted small" aria-live="polite">
        {left === 0 ? late : 'Говорите вслух.'}
      </p>
    </div>
  )
}
