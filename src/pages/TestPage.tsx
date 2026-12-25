import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { findModule, loadTest } from '../engine/content'
import { addAttempts, newTest, PASS_SHARE, type TestProgress } from '../engine/progress'
import type { ModuleTest } from '../engine/schema'
import { update, useProgress } from '../storage/store'
import { QuestionCard } from '../trainers/QuestionCard'
import { LoadError, Loading, plural } from '../ui/bits'
import { useLoaded } from '../ui/useLoaded'

export function TestPage() {
  const { module = '' } = useParams()
  const info = findModule(module)
  const loaded = useLoaded(module, () => loadTest(module))
  if (!info || !info.lessons.length) {
    return (
      <>
        <h1>Такого теста нет</h1>
        <Link className="button" to="/">
          К списку уроков
        </Link>
      </>
    )
  }
  if (loaded.status === 'loading') return <Loading />
  if (loaded.status === 'error') return <LoadError />
  return <Test key={module} moduleId={module} title={info.title} test={loaded.data} />
}

function Test({ moduleId, title, test }: { moduleId: string; title: string; test: ModuleTest }) {
  const own = useProgress().tests[moduleId] ?? newTest()
  const { questions } = test
  const firstOpen = questions.findIndex((q) => !(q.id in own.draft))
  const [at, setAt] = useState(firstOpen === -1 ? questions.length - 1 : firstOpen)
  const need = Math.ceil(questions.length * PASS_SHARE)
  const right = questions.filter((q) => own.draft[q.id] === q.answer).length
  const left = questions.filter((q) => !(q.id in own.draft)).length

  const change = (fn: (t: TestProgress) => TestProgress) =>
    update((p) => ({ ...p, tests: { ...p.tests, [moduleId]: fn(p.tests[moduleId] ?? newTest()) } }))

  function finish() {
    change((t) => ({ ...t, finished: true, best: Math.max(t.best ?? 0, right / questions.length) }))
    update((p) =>
      questions.reduce(
        (acc, q) => (q.skill ? addAttempts(acc, `${moduleId}/${q.skill}`, [own.draft[q.id] === q.answer]) : acc),
        p,
      ),
    )
    window.scrollTo(0, 0)
  }

  if (own.finished) {
    const passed = right >= need
    return (
      <>
        <p className="crumbs">
          <Link to="/">Уроки</Link> / {title}
        </p>
        <h1>{passed ? 'Тест сдан' : 'Тест не сдан'}</h1>
        <p>
          Верно {right} из {questions.length}, это {Math.round((right / questions.length) * 100)}%. Порог: {need} из{' '}
          {questions.length}.{' '}
          {passed ? 'Следующий модуль открыт.' : 'Прочитайте разбор ниже, вернитесь к слабым урокам и попробуйте снова.'}
        </p>
        <div className="buttons">
          <button
            className="second"
            onClick={() => {
              change((t) => ({ ...t, pass: t.pass + 1, draft: {}, finished: false }))
              setAt(0)
              window.scrollTo(0, 0)
            }}
          >
            Пройти заново
          </button>
          <Link className="button" to="/">
            К списку уроков
          </Link>
        </div>
        <h2>Разбор ответов</h2>
        {questions.map((q, i) => (
          <QuestionCard
            key={q.id}
            question={q}
            seed={`test:${own.pass}`}
            picked={own.draft[q.id]}
            onPick={() => {}}
            reveal
            label={`Вопрос ${i + 1} из ${questions.length}`}
          />
        ))}
      </>
    )
  }

  const q = questions[at]!
  return (
    <>
      <p className="crumbs">
        <Link to="/">Уроки</Link> / {title}
      </p>
      <h1>Тест модуля</h1>
      <p>
        {plural(questions.length, 'вопрос', 'вопроса', 'вопросов')}, для сдачи нужно {need} верных. Разбор откроется после
        завершения. Ответы сохраняются, тест можно прервать.
      </p>
      <progress max={questions.length} value={questions.length - left} aria-label="Отвечено вопросов" />
      <QuestionCard
        key={q.id}
        question={q}
        seed={`test:${own.pass}`}
        picked={own.draft[q.id]}
        onPick={(o) => change((t) => ({ ...t, draft: { ...t.draft, [q.id]: o } }))}
        reveal={false}
        label={`Вопрос ${at + 1} из ${questions.length}`}
      />
      <div className="buttons">
        <button className="second" disabled={at === 0} onClick={() => setAt(at - 1)}>
          Назад
        </button>
        {at < questions.length - 1 ? (
          <button disabled={!(q.id in own.draft)} onClick={() => setAt(at + 1)} data-next>
            Следующий
          </button>
        ) : (
          <button disabled={left > 0} onClick={finish}>
            Завершить тест
          </button>
        )}
      </div>
    </>
  )
}
