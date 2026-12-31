import { Link } from 'react-router'
import { allLessons, extras, modules, readyIds } from '../engine/content'
import { moduleOpen, newTest, skillScore, testPassed } from '../engine/progress'
import { update, useProgress } from '../storage/store'
import { Score } from '../ui/bits'
import { InstallCard } from '../ui/Install'
import { StreakPanel } from '../ui/StreakPanel'
import { Today } from '../ui/Today'

export function HomePage() {
  const p = useProgress()
  const started = Object.keys(p.lessons).length > 0
  const first = allLessons[0]!

  return (
    <>
      {started ? (
        <Today progress={p} />
      ) : (
        <section className="hero">
          <h1>SOC L1 с нуля</h1>
          <p>
            Курс для тех, кто раньше не занимался безопасностью. В каждом уроке одна тема и команды Linux к ней: сначала
            теория и вопросы, потом работа в терминале.
          </p>
          <Link className="button" to={`/lesson/${first.key}`}>
            Начать: {first.number} {first.title}
          </Link>
        </section>
      )}

      <StreakPanel progress={p} />
      {started && <InstallCard />}

      <h2>Программа</h2>
      <ol className="modules">
        {modules.map((m, i) => {
          const open = moduleOpen(p, readyIds, m.id)
          const test = p.tests[m.id]
          const previous = modules.slice(0, i).findLast((x) => x.lessons.length > 0)
          const extra = extras[m.id]
          const canSkip = !open && m.lessons.length > 0 && previous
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
                    <Extras list={extra} />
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
                      <Extras list={extra} />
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

function Extras({ list = [] }: { list?: (typeof extras)[string] }) {
  return list.map((x) => (
    <li key={x.to}>
      <Link to={x.to}>
        <span>{x.title}</span>
        <small>{x.about}</small>
      </Link>
    </li>
  ))
}
