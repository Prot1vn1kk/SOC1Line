import { useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { similarField, type SiemEvent } from '../engine/dql'
import { histogram, topValues, type Filter, type View } from '../engine/siem'
import { plural } from '../ui/bits'
import { FIELDS } from './events'

const PAGE = 50
const QUICK = [' and ', ' or ', ' not ', ': ', '*', '"', '(', ')', '>']
const names = Object.keys(FIELDS)
const isWide = () => matchMedia('(min-width: 1080px)').matches

interface Props {
  events: SiemEvent[]
  shown: SiemEvent[]
  view: View
  onChange: (view: View) => void
  error: string
  from: string
  to: string
}

/** Окно поиска по журналам: запрос, время, поля и события. */
export function SiemWindow({ events, shown, view, onChange, error, from, to }: Props) {
  const [draft, setDraft] = useState(view.query)
  const [applied, setApplied] = useState(view.query)
  const [oldFirst, setOldFirst] = useState(false)
  const [limit, setLimit] = useState(PAGE)
  const input = useRef<HTMLInputElement>(null)
  // Запрос сменили снаружи, например начали дело заново.
  if (applied !== view.query) {
    setApplied(view.query)
    setDraft(view.query)
  }

  const known = useMemo(() => names.filter((f) => events.some((e) => f in e)), [events])
  const unknown = useMemo(() => {
    if (shown.length) return null
    const used = [...view.query.matchAll(/([\w@.]+)\s*(?::|[<>]=?)/g)].map((m) => m[1]!)
    const wrong = used.find((f) => !known.includes(f))
    return wrong ? { wrong, better: similarField(wrong, known) } : null
  }, [shown, view.query, known])

  const change = (next: Partial<View>) => {
    setLimit(PAGE)
    // Нажали фильтр, не отправив набранный запрос: применяем и его, иначе он молча потеряется.
    onChange({ ...view, query: draft.trim(), ...next })
  }
  const toggle = (field: string, value: string, not: boolean) => {
    const rest = view.filters.filter((f) => f.field !== field || f.value !== value)
    change({ filters: [...rest, { field, value, not }] })
  }

  function insert(text: string) {
    const el = input.current!
    const [a, b] = [el.selectionStart ?? draft.length, el.selectionEnd ?? draft.length]
    setDraft(draft.slice(0, a) + text + draft.slice(b))
    el.focus()
    requestAnimationFrame(() => el.setSelectionRange(a + text.length, a + text.length))
  }

  // Имя поля печатают с начала: предлагаем подходящие, как настоящая система.
  const typed = /(?:^|[\s(])([a-z@][\w@.]*)$/i.exec(draft)?.[1]?.toLowerCase() ?? ''
  const suggested = typed.length > 1 && !['and', 'or', 'not'].includes(typed) ? known.filter((f) => f.toLowerCase().includes(typed)).slice(0, 4) : []

  const [a, b] = view.range ?? [from, to]
  const rows = oldFirst ? shown : [...shown].reverse()
  const day = (s: string) => `${s.slice(8, 10)}.${s.slice(5, 7)} ${s.slice(11, 16)}`

  return (
    <section className="discover" aria-label="Поиск по журналам">
      <form
        className="query"
        onSubmit={(e) => {
          e.preventDefault()
          change({})
        }}
      >
        <label htmlFor="dql" className="muted small">
          Запрос DQL
        </label>
        <div className="entry">
          <input
            id="dql"
            ref={input}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="event.code: 4625"
            autoCapitalize="none"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            aria-invalid={Boolean(error)}
            aria-describedby="dql-message"
          />
          <button>Найти</button>
        </div>
        {suggested.length > 0 && (
          <div className="quick suggest" role="group" aria-label="Подходящие поля">
            {suggested.map((f) => (
              <button
                key={f}
                type="button"
                className="second"
                title={FIELDS[f]}
                onClick={() => {
                  setDraft(`${draft.slice(0, draft.length - typed.length)}${f}: `)
                  input.current?.focus()
                }}
              >
                {f}
              </button>
            ))}
          </div>
        )}
        <div className="quick keys-row" role="group" aria-label="Вставить в запрос">
          {QUICK.map((q) => (
            <button key={q} type="button" className="second" onClick={() => insert(q)}>
              {q.trim()}
            </button>
          ))}
        </div>
        <p id="dql-message" className="status bad" role="status">
          {error || (unknown && `Поля ${unknown.wrong} в этих журналах нет.${unknown.better ? ` Возможно, нужно ${unknown.better}.` : ''}`)}
        </p>
      </form>

      {(view.filters.length > 0 || view.range || view.query) && (
        <div className="pills">
          {view.range && (
            <button className="pill" onClick={() => change({ range: null })}>
              {day(a)} – {b.slice(11, 16)} <span>Сбросить время</span>
            </button>
          )}
          {view.filters.map((f) => (
            <button key={`${f.field}=${f.value}`} className={f.not ? 'pill not' : 'pill'} onClick={() => change({ filters: view.filters.filter((x) => x !== f) })} aria-label={`Убрать фильтр: ${f.not ? 'кроме ' : ''}${f.field} ${f.value}`}>
              {f.not && 'кроме '}
              {f.field}: {f.value} <span aria-hidden="true">✕</span>
            </button>
          ))}
          <button
            className="link"
            onClick={() => {
              setDraft('')
              change({ query: '', filters: [], range: null })
            }}
          >
            Очистить всё
          </button>
        </div>
      )}

      <div className="discover-grid">
        <FieldList shown={shown} known={known} onFilter={toggle} />
        <div className="found">
          <p className="hits" role="status">
            <b>{shown.length}</b> {plural(shown.length, 'событие', 'события', 'событий').replace(/^\d+ /, '')}
            <span className="muted"> из {events.length}</span>
          </p>
          <Histogram events={shown} from={a} to={b} onPick={(range) => change({ range })} />
          <div className="found-head">
            <button className="link" onClick={() => setOldFirst(!oldFirst)}>
              Порядок: {oldFirst ? 'сначала старые' : 'сначала новые'}
            </button>
          </div>
          <div className="rows">
            {rows.slice(0, limit).map((e, i) => (
              <Row key={`${e['@timestamp']}:${e.message}:${i}`} event={e} onFilter={toggle} />
            ))}
            {!rows.length && <p className="muted">Ничего не нашлось. Уберите часть условий.</p>}
          </div>
          {rows.length > limit && (
            <button className="second more" onClick={() => setLimit(limit + PAGE)}>
              Показать ещё {Math.min(PAGE, rows.length - limit)}
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

/** Как писать запрос и что означают коды этого дела. На телефоне свёрнуто, чтобы события были ближе. */
export function SiemHelp({ facts }: { facts: [string, string][] }) {
  const [wide] = useState(isWide)
  const syntax: [string, string][] = [
    ['user.name: gromov', 'поле и значение'],
    ['… and …', 'верно и то и другое'],
    ['… or …', 'верно хотя бы одно'],
    ['not user.name: gromov', 'всё, кроме этого'],
    ['event.code: (4624 or 4625)', 'несколько значений одного поля'],
    ['host.name: sales*', 'звёздочка заменяет любые символы'],
    ['url.domain: *', 'поле есть в записи'],
    ['source.ip: "192.168.10.0/24"', 'вся сеть. Звёздочка в адресах не работает'],
    ['source.bytes > 1000', 'сравнение чисел: >, <, >=, <='],
    ['"failed to log on"', 'фраза в любом поле'],
  ]
  const list = (rows: [string, string][]) => (
    <dl>
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt>
            <code>{k}</code>
          </dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
  return (
    <div className="siem-help">
      <details className="done-list" open={wide}>
        <summary>Справка к делу</summary>
        {list(facts)}
      </details>
      <details className="done-list">
        <summary>Как писать запрос</summary>
        {list(syntax)}
        <p className="muted small">
          and связывает сильнее, чем or: смешиваете — ставьте скобки. Здесь большие и маленькие буквы равны, а в настоящей системе у
          большинства полей они различаются. Подробнее:{' '}
          <a href="https://docs.opensearch.org/latest/dashboards/dql/" target="_blank" rel="noreferrer">
            описание DQL
          </a>
          .
        </p>
      </details>
    </div>
  )
}

type OnFilter = (field: string, value: string, not: Filter['not']) => void

function FilterButtons({ field, value, onFilter }: { field: string; value: string; onFilter: OnFilter }) {
  return (
    <span className="plus-minus">
      <button onClick={() => onFilter(field, value, false)} aria-label={`Только ${field}: ${value}`} title="Оставить только это">
        +
      </button>
      <button onClick={() => onFilter(field, value, true)} aria-label={`Кроме ${field}: ${value}`} title="Убрать это">
        −
      </button>
    </span>
  )
}

/** Поля найденных событий с самыми частыми значениями. */
function FieldList({ shown, known, onFilter }: { shown: SiemEvent[]; known: string[]; onFilter: OnFilter }) {
  const [wide] = useState(isWide)
  const fields = known.filter((f) => f !== '@timestamp' && f !== 'message' && shown.some((e) => f in e))
  return (
    <details className="fields" open={wide}>
      <summary>Поля и частые значения</summary>
      {fields.map((f) => (
        <details key={f} name="siem-field">
          <summary>{f}</summary>
          <Top shown={shown} field={f} onFilter={onFilter} />
        </details>
      ))}
    </details>
  )
}

function Top({ shown, field, onFilter }: { shown: SiemEvent[]; field: string; onFilter: OnFilter }) {
  const { top, total, different } = topValues(shown, field)
  return (
    <>
      <p className="muted small">{FIELDS[field]}</p>
      <ul>
        {top.map(([value, n]) => (
          <li key={value}>
            <span className="value">
              {value}
              <small>
                {n} из {total}
              </small>
              <i style={{ width: `${(n / total) * 100}%` }} />
            </span>
            <FilterButtons field={field} value={value} onFilter={onFilter} />
          </li>
        ))}
      </ul>
      {different > top.length && <p className="muted small">Ещё {plural(different - top.length, 'значение', 'значения', 'значений')}.</p>}
    </>
  )
}

/** Сколько событий в каждом промежутке. Нажатие на столбик выбирает его время. */
function Histogram({ events, from, to, onPick }: { events: SiemEvent[]; from: string; to: string; onPick: (range: [string, string]) => void }) {
  const [over, setOver] = useState<number | null>(null)
  const bars = histogram(events, from, to)
  const max = Math.max(1, ...bars.map((b) => b.count))
  const label = (s: string) => s.slice(11, 16)
  // Подписи под графиком: не чаще, чем помещаются на экране телефона.
  const each = Math.ceil(bars.length / 5)
  const active = over !== null ? bars[over] : undefined

  function onKey(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const list = [...e.currentTarget.querySelectorAll('button')]
    list[list.indexOf(document.activeElement as HTMLButtonElement) + step]?.focus()
  }

  return (
    <figure className="chart">
      <figcaption>
        {active ? (
          <>
            <b>{plural(active.count, 'событие', 'события', 'событий')}</b> с {label(active.from)} до {label(active.to)}
          </>
        ) : (
          <span className="muted">События по времени. Нажмите на столбик, чтобы выбрать промежуток.</span>
        )}
      </figcaption>
      <div className="plot">
        <span className="axis" aria-hidden="true">
          {max}
        </span>
        <div className="bars" onKeyDown={onKey} onMouseLeave={() => setOver(null)} role="group" aria-label="График событий по времени">
          {bars.map((b, i) => (
            <button
              key={b.from}
              tabIndex={i === 0 ? 0 : -1}
              onMouseEnter={() => setOver(i)}
              onFocus={() => setOver(i)}
              onBlur={() => setOver(null)}
              onClick={() => onPick([b.from, b.to])}
              aria-label={`${label(b.from)}–${label(b.to)}: ${plural(b.count, 'событие', 'события', 'событий')}`}
            >
              <i style={{ height: b.count ? `max(3px, ${(b.count / max) * 100}%)` : 0 }} />
            </button>
          ))}
        </div>
      </div>
      <div className="ticks" aria-hidden="true">
        {bars.map((b, i) => (
          <span key={b.from}>{i % each === 0 && label(b.from)}</span>
        ))}
      </div>
    </figure>
  )
}

function Row({ event, onFilter }: { event: SiemEvent; onFilter: OnFilter }) {
  const [open, setOpen] = useState(false)
  const { '@timestamp': time, 'event.code': code, 'event.module': module, 'host.name': host, 'user.name': user } = event
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span>{String(time).slice(11)}</span> <b>{code ?? module}</b> <span>{host}</span> <span>{user}</span>
        <span className="what">{event.message}</span>
      </summary>
      {open && (
        <dl>
          {Object.entries(event).map(([k, v]) => (
            <div key={k}>
              <dt title={FIELDS[k]}>{k}</dt>
              <dd>
                <span>{v}</span>
                {k !== '@timestamp' && k !== 'message' && <FilterButtons field={k} value={String(v)} onFilter={onFilter} />}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </details>
  )
}
