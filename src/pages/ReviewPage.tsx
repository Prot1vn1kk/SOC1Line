import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { findLesson, findMission, linuxSkill, loadLesson, missionId, reviewQuestions, type LessonRef } from '../engine/content'
import { addAttempts, answerReview, dueReviews, localDay, newLesson, reviewKey, skillScore, type LessonProgress } from '../engine/progress'
import type { LessonTasks } from '../engine/schema'
import { shuffled } from '../engine/shuffle'
import { update, useProgress } from '../storage/store'
import { ExplainTrainer } from '../trainers/ExplainTrainer'
import { LabTrainer } from '../trainers/LabTrainer'
import { QuestionCard } from '../trainers/QuestionCard'
import { LoadError, Loading, plural, Score } from '../ui/bits'
import { useLoaded } from '../ui/useLoaded'

/** Повторение по расписанию. */
export function ReviewPage() {
  const p = useProgress()
  const today = localDay()
  // Очередь фиксируется при открытии: ответ меняет дату, но не сдвигает список под рукой.
  const [queue] = useState(() => dueReviews(p, today))
  const run = useRun(queue)

  if (!run.key) {
    const nearest = Object.values(p.review)
      .map((r) => r.due)
      .sort()[0]
    return (
      <>
        <h1>Повторение</h1>
        {queue.length > 0 && (
          <p>
            Готово: верно {run.right} из {queue.length}. Ошибки вернутся завтра.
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
        Осталось {plural(run.left, 'вопрос', 'вопроса', 'вопросов')}. Верный ответ отодвигает вопрос на 3, затем
        на 7 дней, ошибка возвращает его завтра.
      </p>
      {run.card}
    </>
  )
}

/** Сколько вопросов и команд в одной тренировке слабого места. */
const DRILL = 6

/** Тренировка одной темы со страницы «Прогресс»: вопросы урока, его команды или объяснение своими словами. */
export function DrillPage() {
  const { module = '', lesson = '', kind } = useParams()
  const info = findLesson(`${module}/${lesson}`)
  if (!info) {
    return (
      <>
        <h1>Такого урока нет</h1>
        <Link className="button" to="/progress">
          К прогрессу
        </Link>
      </>
    )
  }
  return <Drill key={`${info.key}:${kind}`} info={info} kind={kind} />
}

function Drill({ info, kind }: { info: LessonRef; kind?: string }) {
  const loaded = useLoaded(info.key, () => loadLesson(info.key))
  if (loaded.status === 'loading') return <Loading />
  if (loaded.status === 'error') return <LoadError />
  if (kind === 'explain') return <DrillExplain info={info} tasks={loaded.data.tasks} />
  return <DrillRun info={info} tasks={loaded.data.tasks} linux={kind === 'linux'} />
}

/** Сначала то, на чём ошиблись в уроке, потом остальное в случайном порядке. */
function pickDrill(info: LessonRef, tasks: LessonTasks, own: LessonProgress | undefined, linux: boolean): string[] {
  const list = linux
    ? tasks.lab.missions.map((m) => ({ id: missionId(m.id), failed: own?.labs[m.id] === false }))
    : reviewQuestions(tasks).map((q) => ({ id: q.id, failed: own !== undefined && q.id in own.answers && own.answers[q.id] !== q.answer }))
  return shuffled(list.length, `drill:${Date.now()}`)
    .map((i) => list[i]!)
    .sort((a, b) => Number(b.failed) - Number(a.failed))
    .slice(0, DRILL)
    .map((q) => reviewKey(info.key, q.id))
}

function DrillRun({ info, tasks, linux }: { info: LessonRef; tasks: LessonTasks; linux: boolean }) {
  const p = useProgress()
  const skill = linux ? linuxSkill(info.key) : info.key
  const [before] = useState(() => skillScore(p, skill))
  const [queue] = useState(() => pickDrill(info, tasks, p.lessons[info.key], linux))
  const run = useRun(queue)
  return (
    <>
      <p className="crumbs">
        <Link to="/progress">Прогресс</Link> / Слабое место
      </p>
      <h1>{linux ? `Linux: ${info.linux.skill}` : info.skill}</h1>
      {run.key ? (
        <>
          <p className="muted">
            Осталось {linux ? plural(run.left, 'команда', 'команды', 'команд') : plural(run.left, 'вопрос', 'вопроса', 'вопросов')}. Первыми
            идут те, где вы ошиблись в уроке.
          </p>
          {run.card}
        </>
      ) : (
        <>
          <p>
            Верно {run.right} из {queue.length}.
          </p>
          <dl className="facts">
            <div>
              <dt>Было</dt>
              <dd>
                <Score value={before} />
              </dd>
            </div>
            <div>
              <dt>Стало</dt>
              <dd>
                <Score value={skillScore(p, skill)} />
              </dd>
            </div>
          </dl>
          <DrillEnd info={info} />
        </>
      )}
    </>
  )
}

function DrillExplain({ info, tasks }: { info: LessonRef; tasks: LessonTasks }) {
  // Пишем заново, не подглядывая в прошлый ответ. Он заменится, когда вы закончите.
  const [own, setOwn] = useState<Pick<LessonProgress, 'note' | 'selfRating'>>({ note: '', selfRating: null })
  const [done, setDone] = useState(false)
  return (
    <>
      <p className="crumbs">
        <Link to="/progress">Прогресс</Link> / Слабое место
      </p>
      <h1>{info.skill}: своими словами</h1>
      {done ? (
        <>
          <p>Новая оценка: {own.selfRating} из 5.</p>
          <DrillEnd info={info} />
        </>
      ) : (
        <ExplainTrainer
          explain={tasks.explain}
          own={own}
          change={(part) => setOwn((o) => ({ ...o, ...part }))}
          finish="Сохранить ответ"
          onFinish={() => {
            update((p) => {
              const lesson = p.lessons[info.key] ?? newLesson()
              return { ...p, lessons: { ...p.lessons, [info.key]: { ...lesson, selfRating: own.selfRating, note: own.note.trim() || lesson.note } } }
            })
            setDone(true)
            window.scrollTo(0, 0)
          }}
        />
      )}
    </>
  )
}

function DrillEnd({ info }: { info: LessonRef }) {
  return (
    <div className="buttons">
      <Link className="button" to="/progress">
        К слабым местам
      </Link>
      <Link className="button second" to={`/lesson/${info.key}?section=0`}>
        Перечитать теорию
      </Link>
    </div>
  )
}

/** Проводит по очереди карточек: где сейчас, сколько осталось и сколько верно. */
function useRun(queue: string[]) {
  const [at, setAt] = useState(0)
  const [right, setRight] = useState(0)
  const key = queue[at]
  return {
    key,
    right,
    left: queue.length - at,
    card: key && (
      <Card
        key={key}
        cardKey={key}
        onAnswer={(ok) => ok && setRight(right + 1)}
        onNext={() => {
          setAt(at + 1)
          window.scrollTo(0, 0)
        }}
      />
    ),
  }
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
