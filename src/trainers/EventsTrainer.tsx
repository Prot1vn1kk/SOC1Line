import { useId, useState, type ReactNode } from 'react'
import type { EventsTask } from '../engine/schema'
import { plural } from '../ui/bits'

/** Учебный просмотр журнала: поиск по всем полям и фильтр по номеру события. */
export function EventsTrainer({ task, children }: { task: EventsTask; children: ReactNode }) {
  const id = useId()
  const [text, setText] = useState('')
  const [event, setEvent] = useState('')
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const numbers = [...new Set(task.rows.map((r) => r.event))].sort((a, b) => a - b)
  const rows = task.rows.filter((r) => {
    const all = `${r.time} ${r.event} ${r.host} ${r.title} ${Object.entries(r.fields).flat().join(' ')}`.toLowerCase()
    return (!event || r.event === Number(event)) && words.every((w) => all.includes(w))
  })
  return (
    <div>
      <section className="card events" aria-label={task.title}>
        <p className="label">Журнал, имитация</p>
        <h3>{task.title}</h3>
        <p>{task.intro}</p>
        <div className="filters">
          <div>
            <label htmlFor={`${id}-text`}>Поиск</label>
            <input id={`${id}-text`} value={text} onChange={(e) => setText(e.target.value)} placeholder="имя, адрес, компьютер" autoCapitalize="none" autoComplete="off" spellCheck={false} />
          </div>
          <div>
            <label htmlFor={`${id}-event`}>Событие</label>
            <select id={`${id}-event`} value={event} onChange={(e) => setEvent(e.target.value)}>
              <option value="">Все</option>
              {numbers.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p className="muted small" aria-live="polite">
          Показано {plural(rows.length, 'событие', 'события', 'событий')} из {task.rows.length}. Нажмите на строку, чтобы увидеть поля.
        </p>
        <div className="rows" tabIndex={0}>
          {rows.map((r, i) => (
            <details key={`${r.time}:${r.event}:${i}`}>
              <summary>
                <span>{r.time}</span> <b>{r.event}</b> <span>{r.host}</span> <span className="what">{r.title}</span>
              </summary>
              <dl>
                {Object.entries(r.fields).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
          {!rows.length && <p className="muted">Ничего не нашлось. Уберите часть условий.</p>}
        </div>
      </section>
      {children}
    </div>
  )
}
