import { Link } from 'react-router'
import { allLessons } from '../engine/content'
import { DAILY_GOAL, localDay, type Progress } from '../engine/progress'
import { minutesLeft } from '../engine/steps'
import { duration, nextLesson, todayPlan } from '../engine/today'
import { plural } from './bits'

/** Главная для того, кто уже учится: что сделать сегодня и сколько это займёт. */
export function Today({ progress: p }: { progress: Progress }) {
  const today = localDay()
  const items = todayPlan(p, today)
  const minutes = items.reduce((n, i) => n + i.minutes, 0)
  const done = allLessons.filter((l) => p.lessons[l.key]?.done).length
  const module = nextLesson(p)?.module
  const left = module ? allLessons.filter((l) => l.module === module && !p.lessons[l.key]?.done) : []
  const goal = (p.days[today] ?? 0) >= DAILY_GOAL
  return (
    <section className="hero" aria-labelledby="today">
      <h1 id="today">{items.length ? `Сегодня: ${duration(minutes)}` : 'Курс пройден'}</h1>
      {goal && <p>Цель на день выполнена. Можно остановиться или пройти ещё.</p>}
      {items.length > 0 ? (
        <ol className="today-plan">
          {items.map((item, i) => (
            <li key={item.to}>
              <Link to={item.to} className={i === 0 ? 'first' : ''}>
                <span>
                  <b>{item.title}</b>
                  <small className="block">{item.note}</small>
                </span>
                <span className="minutes">{item.minutes} мин</span>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p>Все уроки и тесты позади, повторять сегодня нечего. Потренируйтесь отвечать: пробное собеседование занимает около 25 минут.</p>
      )}
      <p className="muted small">
        Пройдено {plural(done, 'урок', 'урока', 'уроков')} из {allLessons.length}.
        {module &&
          ` До конца модуля «${module.title}»: ${plural(left.length, 'урок', 'урока', 'уроков')}, около ${duration(left.reduce((n, l) => n + minutesLeft(l.minutes, p.lessons[l.key]), 0))}.`}
      </p>
    </section>
  )
}
