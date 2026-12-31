import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { ANSWER_SECONDS, MOCK_SIZE, pickRound, questions, topics, type InterviewQuestion } from '../engine/interview'
import type { Progress } from '../engine/progress'
import { useProgress } from '../storage/store'
import { Ask, saveAnswer } from '../ui/Ask'
import { plural } from '../ui/bits'

/** Из поиска и слабых мест сюда приходят с готовым вопросом или темой: ?question=…, ?topic=… */
export function InterviewPage() {
  const [params] = useSearchParams()
  const topic = params.get('topic')
  return (
    <Rounds
      key={params.toString()}
      one={questions.find((q) => q.id === params.get('question'))}
      topic={topic && topics.includes(topic) ? topic : null}
    />
  )
}

function Rounds({ one, topic }: { one?: InterviewQuestion; topic: string | null }) {
  const p = useProgress()
  const [round, setRound] = useState<InterviewQuestion[] | null>(one ? [one] : null)
  const [at, setAt] = useState(0)
  const [shares, setShares] = useState<number[]>([])

  const start = (list: InterviewQuestion[]) => {
    setRound(list)
    setAt(0)
    setShares([])
    window.scrollTo(0, 0)
  }

  if (!round) return <Overview p={p} chosen={topic} onStart={start} />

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
        saveAnswer(question.id, share)
        setShares([...shares, share])
        setAt(at + 1)
        window.scrollTo(0, 0)
      }}
      onStop={() => setRound(null)}
    />
  )
}

function Overview({ p, chosen, onStart }: { p: Progress; chosen: string | null; onStart: (list: InterviewQuestion[]) => void }) {
  const [topic, setTopic] = useState(chosen)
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
        <Link className="button second" to="/interview/mock">
          Пробное собеседование: {MOCK_SIZE} вопросов подряд
        </Link>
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
