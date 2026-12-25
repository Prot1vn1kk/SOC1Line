import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ANSWER_SECONDS, pickRound, questions, topics, type InterviewQuestion } from '../engine/interview'
import { localDay, type Progress } from '../engine/progress'
import { update, useProgress } from '../storage/store'
import { plural } from '../ui/bits'

export function InterviewPage() {
  const p = useProgress()
  const [round, setRound] = useState<InterviewQuestion[] | null>(null)
  const [at, setAt] = useState(0)
  const [shares, setShares] = useState<number[]>([])

  const start = (list: InterviewQuestion[]) => {
    setRound(list)
    setAt(0)
    setShares([])
    window.scrollTo(0, 0)
  }

  if (!round) return <Overview p={p} onStart={start} />

  const question = round[at]
  if (!question) {
    const mean = Math.round((shares.reduce((a, b) => a + b, 0) / shares.length) * 100)
    return (
      <>
        <h1>Раунд закончен</h1>
        <p className="big-score">
          <b>{mean}%</b> нужных пунктов названо
        </p>
        <ul className="results">
          {round.map((q, i) => (
            <li key={q.id}>
              <span>
                {q.question}
                {q.lesson && shares[i]! < 0.7 && (
                  <small className="block">
                    <Link to={`/lesson/${q.lesson}`}>Повторить урок</Link>
                  </small>
                )}
              </span>
              <span>{Math.round(shares[i]! * 100)}%</span>
            </li>
          ))}
        </ul>
        <div className="buttons">
          <button onClick={() => start(pickRound(p, null, String(Date.now())))}>Ещё раунд</button>
          <button className="second" onClick={() => setRound(null)}>
            Ко всем вопросам
          </button>
        </div>
      </>
    )
  }
  return (
    <Ask
      key={`${at}:${question.id}`}
      question={question}
      number={`Вопрос ${at + 1} из ${round.length}`}
      onDone={(share) => {
        update((s) => ({
          ...s,
          interview: { ...s.interview, [question.id]: { share, tries: (s.interview[question.id]?.tries ?? 0) + 1, day: localDay() } },
        }))
        setShares([...shares, share])
        setAt(at + 1)
        window.scrollTo(0, 0)
      }}
      onStop={() => setRound(null)}
    />
  )
}

function Overview({ p, onStart }: { p: Progress; onStart: (list: InterviewQuestion[]) => void }) {
  const [topic, setTopic] = useState<string | null>(null)
  const answered = questions.filter((q) => q.id in p.interview).length
  const pool = questions.filter((q) => topic === null || q.topic === topic)
  return (
    <>
      <h1>Собеседование</h1>
      <p>
        Отвечайте вслух, как на настоящей встрече: на вопрос {ANSWER_SECONDS} секунд. Потом откройте образец и отметьте,
        что из нужного прозвучало.
      </p>
      <div className="terms" role="group" aria-label="Тема">
        {[null, ...topics].map((t) => (
          <button key={t ?? 'all'} className="chip" aria-pressed={topic === t} onClick={() => setTopic(t)}>
            {t ?? 'Все темы'}
          </button>
        ))}
      </div>
      <div className="buttons">
        <button onClick={() => onStart(pickRound(p, topic, String(Date.now())))}>
          Начать: {plural(Math.min(5, pool.length), 'вопрос', 'вопроса', 'вопросов')}
        </button>
      </div>
      <p className="muted small">
        Отвечено на {answered} из {questions.length}. Сначала приходят новые вопросы, потом те, что дались хуже.
      </p>

      <h2>Как рассказать о себе</h2>
      <p>Рассказ занимает минуту. Составьте его из четырёх частей и проговорите вслух не меньше пяти раз.</p>
      <ol>
        <li>
          <b>Кто вы:</b> учёба, курс, направление.
        </li>
        <li>
          <b>Что умеете:</b> две-три темы и один случай, который можете разобрать подробно. Подойдёт любой из модуля
          «Атаки».
        </li>
        <li>
          <b>Почему SOC:</b> своя причина, без общих слов.
        </li>
        <li>
          <b>Чего хотите:</b> чему собираетесь научиться на стажировке.
        </li>
      </ol>
      <p>
        Говорите честно, что опыт учебный. Учебные журналы и имитации называйте учебными: на уточняющем вопросе выдумка
        видна сразу.
      </p>

      <h2>Все вопросы</h2>
      <ul className="results">
        {pool.map((q) => {
          const own = p.interview[q.id]
          return (
            <li key={q.id}>
              <button className="link" onClick={() => onStart([q])}>
                {q.question}
              </button>
              <span className={own ? '' : 'muted'}>{own ? `${Math.round(own.share * 100)}%` : 'новый'}</span>
            </li>
          )
        })}
      </ul>
    </>
  )
}

function Ask(props: { question: InterviewQuestion; number: string; onDone: (share: number) => void; onStop: () => void }) {
  const { question } = props
  const [open, setOpen] = useState(false)
  const [named, setNamed] = useState<Set<number>>(new Set())
  const heading = useRef<HTMLHeadingElement>(null)
  const sample = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])
  useEffect(() => {
    if (open) sample.current?.focus({ preventScroll: true })
  }, [open])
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
            <Timer />
            <button onClick={() => setOpen(true)} data-next>
              Показать образец
            </button>
          </>
        )}
      </section>
      {open && (
        <section className="card">
          <h2 ref={sample} tabIndex={-1} className="step-title">
            Образец ответа
          </h2>
          <p>{question.answer}</p>
          {question.lesson && (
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
            <button onClick={() => props.onDone(named.size / question.points.length)} data-next>
              {named.size === 0 ? 'Дальше: ничего не прозвучало' : 'Дальше'}
            </button>
          </div>
        </section>
      )}
    </>
  )
}

function Timer() {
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
        {left === 0 ? 'Время вышло. Закончите мысль и откройте образец.' : 'Говорите вслух.'}
      </p>
    </div>
  )
}
