import { useState } from 'react'
import { Link } from 'react-router'
import { findLesson, findMission, linuxSkill, loadLesson, reviewQuestions } from '../engine/content'
import { addAttempts, answerReview, dueReviews, localDay } from '../engine/progress'
import { update, useProgress } from '../storage/store'
import { LabTrainer } from '../trainers/LabTrainer'
import { QuestionCard } from '../trainers/QuestionCard'
import { LoadError, Loading, plural } from '../ui/bits'
import { useLoaded } from '../ui/useLoaded'

export function ReviewPage() {
  const p = useProgress()
  const today = localDay()
  // Очередь фиксируется при открытии: ответ меняет дату, но не сдвигает список под рукой.
  const [queue] = useState(() => dueReviews(p, today))
  const [at, setAt] = useState(0)
  const [right, setRight] = useState(0)
  const key = queue[at]

  if (!key) {
    const dates = Object.values(p.review).map((r) => r.due)
    const nearest = dates.sort()[0]
    return (
      <>
        <h1>Повторение</h1>
        {queue.length > 0 && (
          <p>
            Готово: верно {right} из {queue.length}. Ошибки вернутся завтра.
          </p>
        )}
        <p>
          {nearest
            ? nearest <= today
              ? 'Есть ещё вопросы на сегодня: обновите страницу.'
              : `Сегодня повторять нечего. Следующие вопросы придут ${nearest.split('-').reverse().join('.')}.`
            : 'Здесь появятся вопросы из пройденных уроков: через 1, 3 и 7 дней.'}
        </p>
        <Link className="button" to="/">
          К урокам
        </Link>
      </>
    )
  }
  return (
    <>
      <h1>Повторение</h1>
      <p className="muted">
        Осталось {plural(queue.length - at, 'вопрос', 'вопроса', 'вопросов')}. Верный ответ отодвигает вопрос на 3, затем
        на 7 дней, ошибка возвращает его завтра.
      </p>
      <Card
        key={key}
        cardKey={key}
        onAnswer={(ok) => ok && setRight(right + 1)}
        onNext={() => {
          setAt(at + 1)
          window.scrollTo(0, 0)
        }}
      />
    </>
  )
}

function Card({ cardKey, onAnswer, onNext }: { cardKey: string; onAnswer: (ok: boolean) => void; onNext: () => void }) {
  const [lessonKey = '', questionId = ''] = cardKey.split('#')
  const [picked, setPicked] = useState<number>()
  const [solved, setSolved] = useState<Record<string, boolean>>({})
  const loaded = useLoaded(lessonKey, () => loadLesson(lessonKey))
  if (loaded.status === 'loading') return <Loading />
  const lesson = findLesson(lessonKey)
  const question =
    loaded.status === 'ready' ? reviewQuestions(loaded.data.tasks).find((q) => q.id === questionId) : undefined
  if (loaded.status === 'error' && lesson) return <LoadError />
  const mission = loaded.status === 'ready' ? findMission(loaded.data.tasks, questionId) : -1
  if (loaded.status === 'ready' && mission >= 0) {
    const { lab } = loaded.data.tasks
    return (
      <>
        {lesson && (
          <p className="label">
            Урок {lesson.number}: {lesson.linux.skill}
          </p>
        )}
        <LabTrainer
          lab={lab}
          only={mission}
          solved={solved}
          onSolve={(id, clean) => {
            setSolved({ [id]: clean })
            onAnswer(clean)
            update((p) => addAttempts(answerReview(p, cardKey, clean, localDay()), linuxSkill(lessonKey), [clean]))
          }}
        />
        <div className="buttons">
          <button disabled={!Object.keys(solved).length} onClick={onNext} data-next>
            Следующий
          </button>
        </div>
      </>
    )
  }
  if (!question) {
    // Вопрос убрали из курса: снимаем его с повторения.
    return (
      <div className="card">
        <p>Этот вопрос больше не входит в курс.</p>
        <button
          onClick={() => {
            update((p) => {
              const review = { ...p.review }
              delete review[cardKey]
              return { ...p, review }
            })
            onNext()
          }}
        >
          Следующий
        </button>
      </div>
    )
  }
  return (
    <>
      <QuestionCard
        question={question}
        seed={`review:${localDay()}`}
        picked={picked}
        reveal
        label={lesson ? `Урок ${lesson.number}: ${lesson.title}` : undefined}
        onPick={(o) => {
          if (picked !== undefined) return
          const ok = o === question.answer
          setPicked(o)
          onAnswer(ok)
          update((p) => addAttempts(answerReview(p, cardKey, ok, localDay()), lessonKey, [ok]))
        }}
      />
      <div className="buttons">
        <button disabled={picked === undefined} onClick={onNext} data-next>
          Следующий
        </button>
      </div>
    </>
  )
}
