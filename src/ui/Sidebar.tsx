import { Link, NavLink, useLocation } from 'react-router'
import { allLessons, extras, modules, readyIds } from '../engine/content'
import { DAILY_GOAL, dueReviews, localDay, moduleOpen, skillScore, streak, testPassed } from '../engine/progress'
import { nextLesson } from '../engine/today'
import { useProgress } from '../storage/store'
import { plural } from './bits'
import { ModuleMarks } from './CourseStrip'
import { SearchButton } from './Search'

/** Боковое меню для широкого экрана. На телефоне скрыто, там работает нижняя панель. */
export function Sidebar() {
  const p = useProgress()
  const due = dueReviews(p, localDay()).length
  const days = streak(p, localDay())
  const { pathname } = useLocation()
  const here = modules.find((m) => pathname.includes(`/${m.id}`) || extras[m.id]?.some((x) => pathname.startsWith(x.to))) ?? nextLesson(p)?.module
  return (
    <aside className="side">
      <Link to="/" className="brand">
        SOC<b>1</b>Line
      </Link>
      <SearchButton />
      <p className="side-streak">
        Сегодня <b>{Math.min(days.today, DAILY_GOAL)}</b> из {DAILY_GOAL} заданий
        {days.current > 0 && `, серия ${plural(days.current, 'день', 'дня', 'дней')}`}
      </p>
      <nav aria-label="Разделы курса">
        <ul className="side-main">
          <li>
            <NavLink to="/" end>
              Программа
            </NavLink>
          </li>
          <li>
            <NavLink to="/review">
              Повторение {due > 0 && <span className="count">{due}</span>}
            </NavLink>
          </li>
          <li>
            <NavLink to="/commands">Команды Linux</NavLink>
          </li>
          <li>
            <NavLink to="/terms">Словарь</NavLink>
          </li>
          <li>
            <NavLink to="/interview">Собеседование</NavLink>
          </li>
          <li>
            <NavLink to="/progress">Прогресс</NavLink>
          </li>
        </ul>
        <div className="side-modules">
          {modules
            .filter((m) => m.lessons.length > 0 && moduleOpen(p, readyIds, m.id))
            .map((m) => (
              <details key={m.id} open={m === here}>
                <summary>
                  <span className="no">{Number(m.id.slice(0, 2))}</span>
                  {m.title}
                  <ModuleMarks module={m} progress={p} />
                </summary>
                <ul>
                  {allLessons
                    .filter((l) => l.module === m)
                    .map((l) => {
                      const own = p.lessons[l.key]
                      return (
                        <li key={l.key}>
                          <NavLink to={`/lesson/${l.key}`}>
                            <span className="no">{l.number}</span> <span>{l.title}</span>
                            <small>{own?.done ? `${skillScore(p, l.key) ?? 0}/5` : own ? 'начат' : ''}</small>
                          </NavLink>
                        </li>
                      )
                    })}
                  {extras[m.id]?.map((x) => (
                    <li key={x.to}>
                      <NavLink to={x.to}>{x.title}</NavLink>
                    </li>
                  ))}
                  <li>
                    <NavLink to={`/test/${m.id}`}>
                      <span>Тест модуля</span>
                      <small>{testPassed(p.tests[m.id]) ? 'сдан' : ''}</small>
                    </NavLink>
                  </li>
                </ul>
              </details>
            ))}
        </div>
      </nav>
      <p className="keys">
        <kbd>1</kbd>–<kbd>5</kbd> выбрать ответ
        <br />
        <kbd>Enter</kbd> перейти дальше
        <br />
        <kbd>/</kbd> найти в курсе
      </p>
    </aside>
  )
}
