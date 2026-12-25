import { Link } from 'react-router'
import { allLessons, extras, modules } from '../engine/content'
import { dueReviews, localDay, moduleOpen, newTest, skillScore, testPassed } from '../engine/progress'
import { update, useProgress } from '../storage/store'
import { plural, Score } from '../ui/bits'
import { StreakPanel } from '../ui/StreakPanel'

const ids = modules.map((m) => m.id)

export function HomePage() {
  const p = useProgress()
  const due = dueReviews(p, localDay()).length
  const started = Object.keys(p.lessons).length > 0
  const todo = allLessons.filter((l) => !p.lessons[l.key]?.done && moduleOpen(p, ids, l.module.id))
  const next = todo.find((l) => p.lessons[l.key]) ?? todo[0]
  const ready = modules.filter((m) => m.lessons.length > 0)
  const pendingTest = ready.find((m) => !testPassed(p.tests[m.id]) && !p.tests[m.id]?.skipped)

  return (
    <>
      <section className="hero">
        <h1>SOC L1 с нуля</h1>
        <p>
          Курс для тех, кто раньше не занимался безопасностью. В каждом уроке одна тема и команды Linux к ней: сначала
          теория и вопросы, потом работа в терминале.
        </p>
        {due > 0 && (
          <Link className="button" to="/review">
            Повторить {plural(due, 'вопрос', 'вопроса', 'вопросов')}
          </Link>
        )}
        {next ? (
          <Link className={due > 0 ? 'button second' : 'button'} to={`/lesson/${next.key}`}>
            {started ? 'Продолжить' : 'Начать'}: {next.number} {next.title}
          </Link>
        ) : (
          pendingTest && (
            <Link className={due > 0 ? 'button second' : 'button'} to={`/test/${pendingTest.id}`}>
              Сдать тест: {pendingTest.title}
            </Link>
          )
        )}
      </section>

      <StreakPanel progress={p} />

      <h2>Программа</h2>
      <ol className="modules">
        {modules.map((m, i) => {
          const open = moduleOpen(p, ids, m.id)
          const test = p.tests[m.id]
          const previous = modules[i - 1]
          const extra = extras[m.id]
          const canSkip = !open && m.lessons.length > 0 && previous && previous.lessons.length > 0
          return (
            <li key={m.id} className={(m.lessons.length && open) || (extra && !m.lessons.length) ? '' : 'closed'}>
              <span className="module-number">{Number(m.id.slice(0, 2))}</span>
              <div>
                <h3>{m.title}</h3>
                <p className="muted">{m.about}</p>
                {m.lessons.length > 0 && open && (
                  <ul className="lessons">
                    {allLessons
                      .filter((l) => l.module === m)
                      .map((l) => {
                        const own = p.lessons[l.key]
                        return (
                          <li key={l.key}>
                            <Link to={`/lesson/${l.key}`}>
                              <span>
                                {l.number} {l.title}
                              </span>
                              {own?.done ? (
                                <Score value={skillScore(p, l.key)} />
                              ) : (
                                <small>{own ? 'начат' : `${l.minutes} мин`}</small>
                              )}
                            </Link>
                          </li>
                        )
                      })}
                    {extra && (
                      <li>
                        <Link to={extra.to}>
                          <span>{extra.title}</span>
                          <small>{extra.about}</small>
                        </Link>
                      </li>
                    )}
                    <li>
                      <Link to={`/test/${m.id}`}>
                        <span>Тест модуля</span>
                        <small>
                          {test?.best != null
                            ? `${Math.round(test.best * 100)}%${testPassed(test) ? ', сдан' : ', нужно 80%'}`
                            : test?.skipped
                              ? 'пропущен'
                              : 'порог 80%'}
                        </small>
                      </Link>
                    </li>
                  </ul>
                )}
                {m.lessons.length === 0 &&
                  (extra ? (
                    <ul className="lessons">
                      <li>
                        <Link to={extra.to}>
                          <span>{extra.title}</span>
                          <small>{extra.about}</small>
                        </Link>
                      </li>
                    </ul>
                  ) : (
                    <p className="tag">Уроки готовятся</p>
                  ))}
                {canSkip && (
                  <p className="lock">
                    Откроется после теста модуля «{previous.title}» на 80%.{' '}
                    <button
                      className="link"
                      onClick={() =>
                        update((s) => ({
                          ...s,
                          tests: { ...s.tests, [previous.id]: { ...(s.tests[previous.id] ?? newTest()), skipped: true } },
                        }))
                      }
                    >
                      Пропустить проверку
                    </button>
                  </p>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      <p className="muted small">
        Все компании, люди и журналы событий в курсе выдуманы. Курс учит защите и не содержит инструкций по проведению
        атак.
      </p>
    </>
  )
}
