import { DAILY_GOAL, localDay, streak, weekOf, type Progress } from '../engine/progress'
import { plural } from './bits'

const NAMES = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']

export function StreakPanel({ progress }: { progress: Progress }) {
  const today = localDay()
  const s = streak(progress, today)
  const left = DAILY_GOAL - s.today
  return (
    <section className="streak" aria-label="Серия дней">
      <div>
        <p className="streak-number">
          <b>{s.current}</b> {plural(s.current, 'день', 'дня', 'дней').replace(/^\d+ /, '')} подряд
        </p>
        <p className="muted small">
          {left > 0
            ? `Сегодня ${s.today} из ${DAILY_GOAL} заданий.${s.current > 0 ? ' Доделайте, чтобы не прервать серию.' : ' Пять заданий начнут серию.'}`
            : 'Сегодня цель выполнена.'}
          {s.best > s.current && ` Лучшая серия: ${s.best}.`}
        </p>
      </div>
      <ol className="week">
        {weekOf(today).map((d, i) => {
          const n = progress.days[d] ?? 0
          const met = n >= DAILY_GOAL
          return (
            <li key={d} className={`${met ? 'met' : ''} ${d === today ? 'today' : ''}`} aria-label={`${NAMES[i]}: ${met ? 'цель выполнена' : `заданий ${n}`}`}>
              <span>{NAMES[i]}</span>
              <i style={{ '--fill': `${Math.min(n / DAILY_GOAL, 1) * 100}%` } as React.CSSProperties} />
            </li>
          )
        })}
      </ol>
    </section>
  )
}
