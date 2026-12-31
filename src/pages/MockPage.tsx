import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ANSWER_SECONDS, MOCK_SIZE, pickMock, questions, studied, type InterviewQuestion } from '../engine/interview'
import { localDay } from '../engine/progress'
import { update, useProgress } from '../storage/store'
import { Sample, saveAnswer, Timer } from '../ui/Ask'
import { plural } from '../ui/bits'
import { canRecord, useRecorder } from '../ui/useRecorder'

const KEPT = 30
const WEAK = 0.6
const percent = (share: number) => `${Math.round(share * 100)}%`
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length

/** Chrome не пишет в запись её длину. Перемотка в конец заставляет её посчитать. */
function findLength(a: HTMLAudioElement) {
  if (a.duration !== Infinity) return
  a.addEventListener('timeupdate', () => (a.currentTime = 0), { once: true })
  a.currentTime = Number.MAX_SAFE_INTEGER
}

type Stage = { name: 'start' } | { name: 'talk' | 'check'; list: InterviewQuestion[]; at: number } | { name: 'end'; list: InterviewQuestion[] }

/** Пробное собеседование: десять вопросов подряд без подсказок, разбор только в конце. */
export function MockPage() {
  const p = useProgress()
  const [stage, setStage] = useState<Stage>({ name: 'start' })
  const [shares, setShares] = useState<number[]>([])
  const [seconds, setSeconds] = useState<number[]>([])
  const [note, setNote] = useState('')
  const recorder = useRecorder()
  const busy = stage.name === 'talk' || stage.name === 'check'

  useEffect(() => {
    if (!busy) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    addEventListener('beforeunload', warn)
    return () => removeEventListener('beforeunload', warn)
  }, [busy])

  const show = (next: Stage) => {
    setStage(next)
    window.scrollTo(0, 0)
  }

  async function begin(pool: InterviewQuestion[], voice: boolean) {
    const list = pickMock(pool, String(Date.now()))
    const allowed = voice && (await recorder.open())
    setNote(voice && !allowed ? 'Микрофон недоступен, поэтому записи не будет. Отвечайте вслух, образцы покажем в конце.' : '')
    setShares([])
    setSeconds([])
    show({ name: 'talk', list, at: 0 })
    if (allowed) recorder.start(list[0]!.id)
  }

  if (stage.name === 'start') return <Start onBegin={begin} />

  if (stage.name === 'talk') {
    const { list, at } = stage
    const question = list[at]!
    const isLast = at + 1 === list.length
    return (
      <Talk
        key={question.id}
        question={question}
        number={`Вопрос ${at + 1} из ${list.length}`}
        note={note}
        last={isLast}
        onNext={(spent) => {
          setSeconds([...seconds, spent])
          recorder.stop()
          if (isLast) {
            recorder.release()
            show({ name: 'check', list, at: 0 })
          } else {
            show({ name: 'talk', list, at: at + 1 })
            recorder.start(list[at + 1]!.id)
          }
        }}
        onStop={() => {
          recorder.release()
          show({ name: 'start' })
        }}
      />
    )
  }

  if (stage.name === 'check') {
    const { list, at } = stage
    const question = list[at]!
    const clip = recorder.clips[question.id]
    return (
      <>
        <p className="crumbs">
          Разбор / Вопрос {at + 1} из {list.length}
        </p>
        <section className="card">
          <p className="label">{question.topic}</p>
          <h1 className="step-title ask">{question.question}</h1>
          <p className="muted small">Вы отвечали {plural(seconds[at] ?? 0, 'секунду', 'секунды', 'секунд')}.</p>
          {clip && <audio key={clip} controls src={clip} aria-label="Ваш ответ" onLoadedMetadata={(e) => findLength(e.currentTarget)} />}
        </section>
        <Sample
          key={question.id}
          question={question}
          links={false}
          onDone={(share) => {
            const all = [...shares, share]
            saveAnswer(question.id, share)
            setShares(all)
            if (at + 1 < list.length) return show({ name: 'check', list, at: at + 1 })
            update((s) => ({ ...s, mocks: [...s.mocks, { day: localDay(), share: mean(all) }].slice(-KEPT) }))
            show({ name: 'end', list })
          }}
        />
      </>
    )
  }

  const before = p.mocks.at(-2)
  const total = mean(shares)
  const weak = stage.list.filter((_, i) => shares[i]! < WEAK)
  return (
    <>
      <h1>Собеседование закончено</h1>
      <p className="big-score">
        <b>{percent(total)}</b> нужного прозвучало
      </p>
      {before && (
        <p>
          В прошлый раз, {before.day.split('-').reverse().join('.')}, было {percent(before.share)}.
        </p>
      )}
      <p>
        {weak.length
          ? `Сначала подтяните ${plural(weak.length, 'вопрос', 'вопроса', 'вопросов')}, где прозвучало меньше ${percent(WEAK)}.`
          : 'По каждому вопросу прозвучало больше половины нужного. Повторите через неделю с другими вопросами.'}
      </p>
      <ul className="results">
        {stage.list.map((q, i) => (
          <li key={q.id}>
            <span>
              {q.question}
              {q.lesson && shares[i]! < WEAK && (
                <small className="block">
                  <Link to={`/lesson/${q.lesson}?section=0`}>Повторить урок</Link>
                </small>
              )}
            </span>
            <span>{percent(shares[i]!)}</span>
          </li>
        ))}
      </ul>
      <div className="buttons">
        <button onClick={() => show({ name: 'start' })}>Ещё раз</button>
        <Link className="button second" to="/interview">
          Ко всем вопросам
        </Link>
      </div>
    </>
  )
}

function Start({ onBegin }: { onBegin: (pool: InterviewQuestion[], voice: boolean) => void }) {
  const p = useProgress()
  const known = studied(p)
  const [voice, setVoice] = useState(canRecord)
  const [onlyKnown, setOnlyKnown] = useState(known.length >= MOCK_SIZE)
  const pool = onlyKnown ? known : questions
  const size = Math.min(MOCK_SIZE, pool.length)
  return (
    <>
      <p className="crumbs">
        <Link to="/interview">Собеседование</Link> / Пробное
      </p>
      <h1>Пробное собеседование</h1>
      <p>
        {plural(size, 'вопрос', 'вопроса', 'вопросов')} подряд, как на настоящей встрече: сначала «Расскажите о себе», потом по одному на тему. На
        ответ {ANSWER_SECONDS} секунд. Образцы откроются только в конце.
      </p>
      <p>Займёт около {Math.round(size * 2.5)} минут: {Math.round(size * 1.5)} на ответы и остальное на разбор.</p>
      <fieldset className="mock-options">
        <legend className="sr-only">Настройки</legend>
        {canRecord() && (
          <label className="tick">
            <input type="checkbox" checked={voice} onChange={(e) => setVoice(e.target.checked)} />
            <span>
              Записывать голос, чтобы потом послушать себя
              <small className="block">Запись остаётся в этом браузере и исчезнет, когда вы уйдёте со страницы.</small>
            </span>
          </label>
        )}
        <label className="tick">
          <input type="checkbox" checked={onlyKnown} onChange={(e) => setOnlyKnown(e.target.checked)} />
          <span>
            Только по пройденным урокам
            <small className="block">Сейчас это {plural(known.length, 'вопрос', 'вопроса', 'вопросов')} из {questions.length}.</small>
          </span>
        </label>
      </fieldset>
      <div className="buttons">
        <button onClick={() => onBegin(pool, voice)}>Начать</button>
      </div>
      {p.mocks.length > 0 && (
        <>
          <h2>Прошлые попытки</h2>
          <ul className="results">
            {p.mocks
              .slice(-5)
              .reverse()
              .map((m, i) => (
                <li key={i}>
                  <span>{m.day.split('-').reverse().join('.')}</span>
                  <span>{percent(m.share)}</span>
                </li>
              ))}
          </ul>
        </>
      )}
    </>
  )
}

function Talk(props: { question: InterviewQuestion; number: string; note: string; last: boolean; onNext: (seconds: number) => void; onStop: () => void }) {
  const [began] = useState(() => Date.now())
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus({ preventScroll: true }), [])
  return (
    <>
      <p className="crumbs">
        <button className="link" onClick={props.onStop}>
          Прервать
        </button>{' '}
        / {props.number}
      </p>
      {props.note && <p className="muted">{props.note}</p>}
      <section className="card">
        <p className="label">{props.question.topic}</p>
        <h1 ref={heading} tabIndex={-1} className="step-title ask">
          {props.question.question}
        </h1>
        <Timer late="Время вышло. Закончите мысль и переходите дальше." />
        <button onClick={() => props.onNext(Math.round((Date.now() - began) / 1000))} data-next>
          {props.last ? 'Закончить и разобрать' : 'Следующий вопрос'}
        </button>
      </section>
    </>
  )
}
