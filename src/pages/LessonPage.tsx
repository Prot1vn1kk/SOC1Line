import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { allLessons, findLesson, loadLesson, modules, reviewQuestions, type LessonRef } from '../engine/content'
import {
  addAttempts,
  localDay,
  moduleOpen,
  newLesson,
  scheduleLesson,
  skillScore,
  type LessonProgress,
} from '../engine/progress'
import type { LessonTasks, Question } from '../engine/schema'
import { update, useProgress } from '../storage/store'
import { MatchTrainer } from '../trainers/MatchTrainer'
import { QuestionCard } from '../trainers/QuestionCard'
import { LoadError, Loading, plural, Score, sentence } from '../ui/bits'
import { CopyButton } from '../ui/CopyButton'
import { LessonText, TextContents } from '../ui/LessonText'
import { useLoaded } from '../ui/useLoaded'

const STEPS = ['Теория', 'Вопросы', 'Практика', 'Своими словами', 'Итог']
const LAST = STEPS.length - 1

export function LessonPage() {
  const { module = '', lesson = '' } = useParams()
  const ref = findLesson(`${module}/${lesson}`)
  const p = useProgress()
  if (!ref) {
    return (
      <>
        <h1>Такого урока нет</h1>
        <Link className="button" to="/">
          К списку уроков
        </Link>
      </>
    )
  }
  if (!moduleOpen(p, modules.map((m) => m.id), ref.module.id)) {
    return (
      <>
        <h1>Модуль пока закрыт</h1>
        <p>Сдайте тест предыдущего модуля на 80% или пропустите проверку в списке модулей.</p>
        <Link className="button" to="/">
          К списку модулей
        </Link>
      </>
    )
  }
  return <Lesson key={ref.key} info={ref} />
}

function Lesson({ info }: { info: LessonRef }) {
  const loaded = useLoaded(info.key, () => loadLesson(info.key))
  if (loaded.status === 'loading') return <Loading />
  if (loaded.status === 'error') return <LoadError />
  return <LessonBody info={info} text={loaded.data.text} tasks={loaded.data.tasks} />
}

function LessonBody({ info, text, tasks }: { info: LessonRef; text: string; tasks: LessonTasks }) {
  const own = useProgress().lessons[info.key] ?? newLesson()
  const step = Math.min(own.step, LAST)
  const heading = useRef<HTMLHeadingElement>(null)
  const firstRender = useRef(true)

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [step])

  const change = (fn: (l: LessonProgress) => LessonProgress) =>
    update((p) => ({ ...p, lessons: { ...p.lessons, [info.key]: fn(p.lessons[info.key] ?? newLesson()) } }))
  const go = (to: number) => change((l) => ({ ...l, step: to }))

  function pick(q: Question, option: number) {
    update((p) => {
      const l = p.lessons[info.key] ?? newLesson()
      if (q.id in l.answers) return p
      const next = {
        ...p,
        lessons: { ...p.lessons, [info.key]: { ...l, answers: { ...l.answers, [q.id]: option } } },
      }
      return addAttempts(next, info.key, [option === q.answer])
    })
  }

  function solve(key: string, firstTry: boolean) {
    update((p) => {
      const l = p.lessons[info.key] ?? newLesson()
      if (key in l.matches) return p
      const next = {
        ...p,
        lessons: { ...p.lessons, [info.key]: { ...l, matches: { ...l.matches, [key]: firstTry } } },
      }
      return addAttempts(next, info.key, [firstTry])
    })
  }

  function finish() {
    change((l) => ({ ...l, step: LAST, done: true }))
    update((p) =>
      scheduleLesson(
        p,
        info.key,
        reviewQuestions(tasks).map((q) => q.id),
        localDay(),
      ),
    )
  }

  const seed = `${info.key}:${own.pass}`
  const question = (q: Question, label: string) => (
    <QuestionCard
      key={q.id}
      question={q}
      seed={seed}
      picked={own.answers[q.id]}
      onPick={(o) => pick(q, o)}
      reveal
      label={label}
    />
  )
  const quizLeft = tasks.quiz.filter((q) => !(q.id in own.answers)).length
  const practiceLeft = tasks.practice.reduce(
    (sum, t) =>
      sum +
      (t.type === 'match'
        ? t.pairs.filter((_, i) => !(`${t.id}:${i}` in own.matches)).length
        : t.questions.filter((q) => !(q.id in own.answers)).length),
    0,
  )

  return (
    <article>
      <p className="crumbs">
        <Link to="/">Уроки</Link> / {info.module.title}
      </p>
      <h1>
        {info.number} {info.title}
      </h1>
      <ol className="rail" aria-label="Шаги урока">
        {STEPS.map((name, i) => (
          <li key={name} className={i < step ? 'past' : i === step ? 'now' : ''} aria-current={i === step || undefined}>
            {i < step ? <button onClick={() => go(i)}>{name}</button> : <span>{name}</span>}
          </li>
        ))}
      </ol>
      <h2 ref={heading} tabIndex={-1} className="step-title">
        {STEPS[step]}
      </h2>

      {step === 0 && (
        <>
          <div className="reading">
            <div>
              <LessonText>{text}</LessonText>
              <Sources tasks={tasks} />
              <Buttons next="К вопросам" onNext={() => go(1)} />
            </div>
            <TextContents text={text} />
          </div>
        </>
      )}

      {step === 1 && (
        <>
          {tasks.quiz.map((q, i) => question(q, `Вопрос ${i + 1} из ${tasks.quiz.length}`))}
          <Buttons onBack={() => go(0)} next="К практике" onNext={() => go(2)} left={quizLeft} />
        </>
      )}

      {step === 2 && (
        <>
          {tasks.practice.map((t) =>
            t.type === 'match' ? (
              <MatchTrainer
                key={t.id}
                task={t}
                seed={seed}
                solved={own.matches}
                onSolve={(pair, first) => solve(`${t.id}:${pair}`, first)}
              />
            ) : (
              <div key={t.id}>
                <h3 className="group">{t.title}</h3>
                <p>{t.intro}</p>
                {t.questions.map((q, i) => question(q, `Ситуация ${i + 1} из ${t.questions.length}`))}
              </div>
            ),
          )}
          {tasks.vm && <VmTask vm={tasks.vm} />}
          <Buttons onBack={() => go(1)} next="Дальше" onNext={() => go(3)} left={practiceLeft} />
        </>
      )}

      {step === 3 && <Explain tasks={tasks} own={own} change={change} onBack={() => go(2)} onFinish={finish} />}

      {step === LAST && <Summary info={info} tasks={tasks} own={own} change={change} />}
    </article>
  )
}

function Buttons(props: { onBack?: () => void; next: string; onNext: () => void; left?: number }) {
  const left = props.left ?? 0
  return (
    <div className="buttons">
      {props.onBack && (
        <button className="second" onClick={props.onBack}>
          Назад
        </button>
      )}
      <button onClick={props.onNext} disabled={left > 0} data-next>
        {props.next}
      </button>
      {left > 0 && <p className="muted small">Осталось {plural(left, 'задание', 'задания', 'заданий')}.</p>}
    </div>
  )
}

function Sources({ tasks }: { tasks: LessonTasks }) {
  return (
    <details className="sources">
      <summary>Источники: {tasks.sources.length}</summary>
      <ul>
        {tasks.sources.map((s) => (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noreferrer">
              {s.title}
            </a>
          </li>
        ))}
      </ul>
      <p className="muted small">Проверено {tasks.checked.split('-').reverse().join('.')}.</p>
    </details>
  )
}

function VmTask({ vm }: { vm: NonNullable<LessonTasks['vm']> }) {
  return (
    <section className="card vm">
      <p className="label">Задание в {vm.system}</p>
      <h3>Настоящие команды</h3>
      <p>Их не нужно вводить на сайте. Откройте терминал в своей системе и выполните команды по порядку.</p>
      <ol>
        {vm.steps.map((s) => (
          <li key={s.command}>
            <div className="command">
              <code>{s.command}</code>
              <CopyButton text={s.command} />
            </div>
            <p>{s.look}</p>
          </li>
        ))}
      </ol>
      {vm.ubuntu && (
        <p className="muted small">
          <b>Если у вас Ubuntu.</b> {vm.ubuntu}
        </p>
      )}
    </section>
  )
}

interface PartProps {
  tasks: LessonTasks
  own: LessonProgress
  change: (fn: (l: LessonProgress) => LessonProgress) => void
}

function Explain({ tasks, own, change, onBack, onFinish }: PartProps & { onBack: () => void; onFinish: () => void }) {
  const [shown, setShown] = useState(own.selfRating !== null)
  const enough = own.note.trim().length >= 20
  return (
    <>
      <section className="card">
        <h3>{tasks.explain.prompt}</h3>
        <label htmlFor="note" className="muted small">
          Пишите так, будто объясняете другу. Ответ хранится только в этом браузере.
        </label>
        <textarea
          id="note"
          rows={6}
          maxLength={3000}
          value={own.note}
          onChange={(e) => change((l) => ({ ...l, note: e.target.value }))}
        />
        {!shown && (
          <button onClick={() => setShown(true)} className={enough ? '' : 'second'}>
            {enough ? 'Сравнить с эталоном' : 'Не могу ответить, показать эталон'}
          </button>
        )}
      </section>
      {shown && (
        <section className="card">
          <p className="label">Эталонный ответ</p>
          <p>{tasks.explain.reference}</p>
          <p>
            <b>Проверьте, что в вашем ответе есть:</b>
          </p>
          <ul>
            {tasks.explain.checklist.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <fieldset>
            <legend>Насколько ваш ответ близок к эталону?</legend>
            <div className="rating">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  className="chip"
                  aria-pressed={own.selfRating === n}
                  onClick={() => change((l) => ({ ...l, selfRating: n }))}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="muted small">0 — не смог объяснить, 5 — назвал всё из списка.</p>
          </fieldset>
        </section>
      )}
      <div className="buttons">
        <button className="second" onClick={onBack}>
          Назад
        </button>
        <button onClick={onFinish} disabled={own.selfRating === null}>
          Завершить урок
        </button>
        {own.selfRating === null && <p className="muted small">Откройте эталон и поставьте себе оценку.</p>}
      </div>
    </>
  )
}

function Summary({ info, tasks, own, change }: { info: LessonRef } & PartProps) {
  const p = useProgress()
  const asked = reviewQuestions(tasks)
  const wrong = asked.filter((q) => own.answers[q.id] !== q.answer)
  const pairs = Object.values(own.matches)
  const next = allLessons[allLessons.findIndex((l) => l.key === info.key) + 1]
  return (
    <>
      <section className="card">
        <h3>Урок пройден</h3>
        <dl className="facts">
          <div>
            <dt>Верных ответов</dt>
            <dd>
              {asked.length - wrong.length} из {asked.length}
            </dd>
          </div>
          {pairs.length > 0 && (
            <div>
              <dt>Пар с первой попытки</dt>
              <dd>
                {pairs.filter(Boolean).length} из {pairs.length}
              </dd>
            </div>
          )}
          <div>
            <dt>{info.skill}</dt>
            <dd>
              <Score value={skillScore(p, info.key)} />
            </dd>
          </div>
        </dl>
        <p className="muted small">
          Оценка считается по последним 10 ответам. Вопросы урока вернутся на повторение завтра, затем через 3 и 7 дней.
        </p>
      </section>
      {wrong.length > 0 && (
        <section className="card">
          <h3>Разобрать ещё раз</h3>
          <ul>
            {wrong.map((q) => (
              <li key={q.id}>
                <b>{q.question}</b> {sentence(q.options[q.answer]!.text)} {sentence(q.options[q.answer]!.why)}
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="buttons">
        <button className="second" onClick={() => change((l) => ({ ...newLesson(l.pass + 1), done: true }))}>
          Пройти заново
        </button>
        {next && next.module === info.module ? (
          <Link className="button" to={`/lesson/${next.key}`}>
            Дальше: {next.title}
          </Link>
        ) : (
          <Link className="button" to={`/test/${info.module.id}`}>
            К тесту модуля
          </Link>
        )}
      </div>
    </>
  )
}
