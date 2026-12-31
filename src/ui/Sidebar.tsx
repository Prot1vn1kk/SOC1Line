import { Link, NavLink } from 'react-router'
import { allLessons, extras, modules, readyIds } from '../engine/content'
import { DAILY_GOAL, dueReviews, localDay, moduleOpen, skillScore, streak, testPassed } from '../engine/progress'
import { useProgress } from '../storage/store'
import { plural } from './bits'
import { SearchButton } from './Search'

/** Боковое меню для широкого экрана. На телефоне скрыто, там работает нижняя панель. */
export function Sidebar() {
  const p = useProgress()
  const due = dueReviews(p, localDay()).length
  const days = streak(p, localDay())
  return (
    <aside className="side">
      <Link to="/" className="brand">
        SOC<b>1</b>Line
      </Link>
      <SearchButton />
      <p className="side-streak">
        Серия: <b>{plural(days.current, 'день', 'дня', 'дней')}</b>
        <br />
        Сегодня: {Math.min(days.today, DAILY_GOAL)} из {DAILY_GOAL}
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
        {modules
          .filter((m) => m.lessons.length > 0 && moduleOpen(p, readyIds, m.id))
          .map((m) => (
            <section key={m.id}>
              <h2>
                {Number(m.id.slice(0, 2))}. {m.title}
              </h2>
              <ul>
                {allLessons
                  .filter((l) => l.module === m)
                  .map((l) => {
                    const own = p.lessons[l.key]
                    return (
                      <li key={l.key}>
                        <NavLink to={`/lesson/${l.key}`}>
                          <span>{l.title}</span>
                          <small>{own?.done ? `${skillScore(p, l.key) ?? 0}/5` : own ? 'начат' : ''}</small>
                        </NavLink>
                      </li>
                    )
                  })}
                {extras[m.id]?.map((x) => (
                  <li key={x.to}>
                    <NavLink to={x.to}>
                      <span>{x.title}</span>
                    </NavLink>
                  </li>
                ))}
                <li>
                  <NavLink to={`/test/${m.id}`}>
                    <span>Тест модуля</span>
                    <small>{testPassed(p.tests[m.id]) ? 'сдан' : ''}</small>
                  </NavLink>
                </li>
              </ul>
            </section>
          ))}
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
