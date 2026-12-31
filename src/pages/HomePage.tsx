import { Link } from 'react-router'
import { allLessons, extras, modules, readyIds } from '../engine/content'
import { moduleOpen, newTest, skillScore, testPassed } from '../engine/progress'
import { update, useProgress } from '../storage/store'
import { Score } from '../ui/bits'
import { ModuleMarks } from '../ui/CourseStrip'
import { InstallCard } from '../ui/Install'
import { Today } from '../ui/Today'

export function HomePage() {
  const p = useProgress()
  const started = Object.keys(p.lessons).length > 0

  return (
    <>
      <Today progress={p} />
      {started && <InstallCard />}

      <h2>Программа</h2>
      <ol className="modules">
        {modules.map((m, i) => {
          const number = <span className="module-number">{Number(m.id.slice(0, 2))}</span>
          const test = p.tests[m.id]
          const previous = modules.slice(0, i).findLast((x) => x.lessons.length > 0)
          const extra = extras[m.id]
          if (m.lessons.length > 0 && previous && !moduleOpen(p, readyIds, m.id)) {
            return (
              <li key={m.id} className="closed">
                <details>
                  <summary>
                    {number}
                    <span>
                      <h3>{m.title}</h3>
                      <small>после теста «{previous.title}»</small>
                    </span>
                  </summary>
                  <p>{m.about}</p>
                  <p>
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
                </details>
              </li>
            )
          }
          return (
            <li key={m.id}>
              <div>
                {number}
                {m.lessons.length > 0 && <ModuleMarks module={m} progress={p} />}
              </div>
              <div>
                <h3>{m.title}</h3>
                <p className="muted">{m.about}</p>
                {m.lessons.length > 0 || extra ? (
                  <ul className="lessons">
                    {allLessons
                      .filter((l) => l.module === m)
                      .map((l) => {
                        const own = p.lessons[l.key]
                        return (
                          <li key={l.key}>
                            <Link to={`/lesson/${l.key}`}>
                              <span>
                                <span className="no">{l.number}</span> <span>{l.title}</span>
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
                    {m.lessons.length > 0 && (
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
                    )}
                  </ul>
                ) : (
                  <p className="tag">Уроки готовятся</p>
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
