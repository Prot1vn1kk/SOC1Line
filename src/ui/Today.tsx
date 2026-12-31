import { Link } from 'react-router'
import { allLessons, modules } from '../engine/content'
import { DAILY_GOAL, dueReviews, localDay, type Progress } from '../engine/progress'
import { minutesLeft } from '../engine/steps'
import { duration, nextLesson, todayPlan } from '../engine/today'
import { plural } from './bits'
import { CourseStrip } from './CourseStrip'
import { Room } from './Room'
import { StreakPanel } from './StreakPanel'

/** Верх главной. Новичку — что это за курс и первый урок, ученику — что сделать сегодня и сколько это займёт. */
export function Today({ progress: p }: { progress: Progress }) {
  const today = localDay()
  const fresh = Object.keys(p.lessons).length === 0
  const items = todayPlan(p, today)
  const minutes = items.reduce((n, i) => n + i.minutes, 0)
  const done = allLessons.filter((l) => p.lessons[l.key]?.done).length
  const lesson = nextLesson(p)
  const left = lesson ? allLessons.filter((l) => l.module === lesson.module && !p.lessons[l.key]?.done) : []
  const goal = (p.days[today] ?? 0) >= DAILY_GOAL
  const begun = lesson && p.lessons[lesson.key]
  return (
    <section className={fresh ? 'hero fresh' : 'hero'} aria-labelledby="today">
      <div className="head">
        <h1 id="today">{fresh ? 'SOC L1 с нуля' : items.length ? `Сегодня: ${duration(minutes)}` : 'Курс пройден'}</h1>
        {fresh && (
          <p>
            Курс для тех, кто раньше не занимался безопасностью. В каждом уроке одна тема и команды Linux к ней: сначала
            теория и вопросы, потом работа в терминале.
          </p>
        )}
        {goal && <p>Цель на день выполнена. Можно остановиться или пройти ещё.</p>}
        {!items.length && (
          <p>Все уроки и тесты позади, повторять сегодня нечего. Потренируйтесь отвечать: пробное собеседование занимает около 25 минут.</p>
        )}
      </div>
      <Room due={fresh ? null : dueReviews(p, today).length} />
      <div className="strip-box">
        <CourseStrip progress={p} />
        <p className="strip-note">
          {fresh
            ? `${plural(allLessons.length, 'урок', 'урока', 'уроков')} в ${modules.filter((m) => m.lessons.length).length} модулях. Начинаем с ${lesson?.number}.`
            : `Пройдено ${plural(done, 'урок', 'урока', 'уроков')} из ${allLessons.length}.`}
          {!fresh &&
            lesson &&
            ` До конца модуля «${lesson.module.title}»: ${plural(left.length, 'урок', 'урока', 'уроков')}, около ${duration(left.reduce((n, l) => n + minutesLeft(l.minutes, p.lessons[l.key]), 0))}.`}
        </p>
      </div>
      {items.length > 0 && (
        <div className="plan">
          <ol className="today-plan">
            {items.map((item, i) => (
              <li key={item.to}>
                <Link to={item.to} className={i === 0 ? 'first' : ''}>
                  <span>
                    <b>{item.title}</b>
                    <small className="block">{fresh ? 'Первый урок' : item.note}</small>
                    {i === 0 && <span className="button">{begun && item.to === `/lesson/${lesson.key}` ? 'Продолжить' : 'Начать'}</span>}
                  </span>
                  <span className="minutes">{item.minutes} мин</span>
                </Link>
              </li>
            ))}
          </ol>
        </div>
      )}
      {!fresh && <StreakPanel progress={p} />}
    </section>
  )
}
