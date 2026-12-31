import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { findLesson, readyIds, SIEM_SKILL } from '../engine/content'
import { DqlError } from '../engine/dql'
import { addAttempts, moduleOpen, type Progress } from '../engine/progress'
import { shuffled } from '../engine/shuffle'
import { compareWith, emptyView, sameAnswer, select, type View } from '../engine/siem'
import { SiemHelp, SiemWindow } from '../siem/SiemWindow'
import { cases, type SiemCase, type SiemTask } from '../siem/cases'
import { update, useProgress } from '../storage/store'
import { plural, sentence, Verdict } from '../ui/bits'

const newCase = (pass = 1): Progress['siem'][string] => ({ pass, done: {} })

export function SiemPage() {
  const { id } = useParams()
  const p = useProgress()
  if (!moduleOpen(p, readyIds, '04-soc')) {
    return (
      <>
        <h1>Тренажёр SIEM пока закрыт</h1>
        <p>Он откроется вместе с модулем «Работа SOC». Сдайте тест модуля «Атаки» на 80% или пропустите проверку в списке модулей.</p>
        <Link className="button" to="/">
          К списку модулей
        </Link>
      </>
    )
  }
  const chosen = cases.find((c) => c.id === id)
  return chosen ? <Play key={chosen.id} c={chosen} /> : <Choose p={p} />
}

function Choose({ p }: { p: Progress }) {
  return (
    <>
      <h1>Тренажёр SIEM</h1>
      <p>
        Окно поиска, как в настоящей SIEM: строка запроса, график, список полей и события. Вы ищете ответ сами, а тренажёр
        проверяет, что нашлось. Язык запросов — DQL, на нём работает поиск в Wazuh и OpenSearch.
      </p>
      <p className="muted">Начните с первого дела: оно учит запросам. Остальные три — расследования.</p>
      <ul className="lessons siem-cases">
        {cases.map((c) => {
          const own = p.siem[c.id]
          const done = own ? c.tasks.filter((t) => t.id in own.done).length : 0
          return (
            <li key={c.id}>
              <Link to={`/siem/${c.id}`}>
                <span>
                  <b>{c.title}</b>
                  <small className="block">{c.about}</small>
                </span>
                <small>{done === c.tasks.length ? 'пройдено' : done ? `${done} из ${c.tasks.length}` : `${c.minutes} мин`}</small>
              </Link>
            </li>
          )
        })}
      </ul>
      <p className="muted small">
        Это имитация: журналы выдуманы, поиск идёт в вашем браузере. Перед тренажёром полезно пройти урок{' '}
        <Link to="/lesson/04-soc/01-siem">4.1 «SIEM и правила»</Link>.
      </p>
    </>
  )
}

function Play({ c }: { c: SiemCase }) {
  const own = useProgress().siem[c.id] ?? newCase()
  const events = useMemo(() => c.events(), [c])
  const [view, setView] = useState<View>(emptyView)
  const [error, setError] = useState('')
  const [solved, setSolved] = useState<string | null>(null)
  /** Подсказки и ошибки по текущему заданию. Перешли к следующему — счёт заново. */
  const [help, setHelp] = useState<{ id: string; level: number; missed: boolean; tried: boolean }>()
  const current = c.tasks.find((t) => !(t.id in own.done))
  const now = help && help.id === current?.id ? help : { id: current?.id ?? '', level: 0, missed: false, tried: false }
  const shown = useMemo(() => select(events, view), [events, view])
  const verdict = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Задание сменилось — показываем разбор и новый вопрос, даже если список событий уже прокручен вниз.
    if (solved && verdict.current && verdict.current.getBoundingClientRect().top < 0) verdict.current.scrollIntoView({ block: 'start' })
  }, [solved])

  function finish(task: SiemTask, missed = now.missed) {
    const ok = now.level === 0 && !missed
    update((p) => {
      const mine = p.siem[c.id] ?? newCase()
      if (task.id in mine.done) return p
      return addAttempts({ ...p, siem: { ...p.siem, [c.id]: { ...mine, done: { ...mine.done, [task.id]: ok } } } }, SIEM_SKILL, [ok])
    })
    setSolved(task.id)
  }

  function change(next: View) {
    let found
    try {
      found = select(events, next)
    } catch (e) {
      if (!(e instanceof DqlError)) throw e
      return setError(e.message)
    }
    setError('')
    setView(next)
    if (current?.type !== 'find') return
    const { extra, missing } = compareWith(events, found, current)
    if (!extra && !missing) finish(current)
    else setHelp({ ...now, tried: true })
  }

  const doneCount = c.tasks.filter((t) => t.id in own.done).length
  const last = c.tasks.find((t) => t.id === solved)
  return (
    <div className="siem">
      <p className="crumbs">
        <Link to="/siem">Тренажёр SIEM</Link> / Имитация / {plural(c.tasks.length, 'задание', 'задания', 'заданий')}
      </p>
      <h1>{c.title}</h1>
      <p className="siem-brief">{c.brief}</p>

      <div className="siem-top">
      <section className="card siem-task" aria-label="Задание">
        <div ref={verdict} aria-live="polite">
          {last && (
            <Verdict ok>
              {last.type === 'answer' && <b className="plain">{sentence(last.answer)} </b>}
              {last.why}
            </Verdict>
          )}
        </div>
        {current ? (
          <>
            <p className="muted small">
              Задание {doneCount + 1} из {c.tasks.length}
            </p>
            <h2>{current.text}</h2>
            {current.type === 'find' && now.tried && !error && <Distance {...compareWith(events, shown, current)} />}
            {current.type === 'answer' && (
              <Answer key={current.id} task={current} onRight={() => finish(current)} onWrong={() => setHelp({ ...now, missed: true })} />
            )}
            {current.type === 'choice' && (
              <Choice key={current.id} task={current} seed={`${c.id}:${current.id}:${own.pass}`} onRight={(clean) => finish(current, now.missed || !clean)} />
            )}
            {now.level > 0 && <p>{current.hint}</p>}
            {now.level > 1 && (
              <p>
                Запрос: <code>{current.solution}</code>
              </p>
            )}
            {now.level < 2 && (
              <button className="link" onClick={() => setHelp({ ...now, level: now.level + 1 })}>
                {now.level === 0 ? 'Подсказка' : 'Показать запрос'}
              </button>
            )}
          </>
        ) : (
          <Finish c={c} done={own.done} onAgain={() => {
            update((p) => ({ ...p, siem: { ...p.siem, [c.id]: newCase(own.pass + 1) } }))
            setSolved(null)
            setView(emptyView)
            window.scrollTo(0, 0)
          }} />
        )}
      </section>
      <SiemHelp facts={c.facts} />
      </div>

      <SiemWindow events={events} shown={shown} view={view} onChange={change} error={error} from={c.from} to={c.to} />
    </div>
  )
}

function Distance({ extra, missing }: { extra: number; missing: number }) {
  const count = (n: number) => plural(n, 'событие', 'события', 'событий')
  return (
    <p className="distance" role="status">
      {extra && missing
        ? `Пока не то: лишних — ${count(extra)}, не хватает — ${count(missing)}.`
        : extra
          ? `Всё нужное на экране, но есть лишнее: ${count(extra)}.`
          : `Лишнего нет, но часть нужного не попала: ${count(missing)}.`}
    </p>
  )
}

function Answer({ task, onRight, onWrong }: { task: Extract<SiemTask, { type: 'answer' }>; onRight: () => void; onWrong: () => void }) {
  const [text, setText] = useState('')
  const [wrong, setWrong] = useState('')
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!text.trim()) return
        if (sameAnswer(task, text)) return onRight()
        setWrong(text.trim())
        onWrong()
      }}
    >
      <label htmlFor="siem-answer" className="muted small">
        {task.label}
      </label>
      <div className="entry">
        <input id="siem-answer" value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="none" autoComplete="off" spellCheck={false} aria-invalid={Boolean(wrong)} />
        <button>Проверить</button>
      </div>
      {wrong && (
        <p className="status bad" role="status">
          «{wrong}» не подходит. Проверьте, что выбрано поле {task.field}, и посмотрите самое частое значение.
        </p>
      )}
    </form>
  )
}

function Choice({ task, seed, onRight }: { task: Extract<SiemTask, { type: 'choice' }>; seed: string; onRight: (clean: boolean) => void }) {
  const [wrong, setWrong] = useState<number[]>([])
  const order = shuffled(task.options.length, seed)
  return (
    <div className="options" role="group" aria-label="Варианты ответа">
      {order.map((i) => {
        const o = task.options[i]!
        const missed = wrong.includes(i)
        return (
          <div key={i}>
            <button className={`option ${missed ? 'wrong' : ''}`} disabled={missed} onClick={() => (i === 0 ? onRight(wrong.length === 0) : setWrong([...wrong, i]))}>
              {o.text}
            </button>
            {missed && <p className="why">{o.why}</p>}
          </div>
        )
      })}
    </div>
  )
}

function Finish({ c, done, onAgain }: { c: SiemCase; done: Record<string, boolean>; onAgain: () => void }) {
  const clean = c.tasks.filter((t) => done[t.id]).length
  const next = cases[cases.indexOf(c) + 1]
  return (
    <>
      <h2>Дело разобрано</h2>
      <p>
        С первой попытки и без подсказок: {clean} из {c.tasks.length}.
      </p>
      <h3>Так это записывают в карточку</h3>
      <p className="situation">{c.report}</p>
      <details className="done-list">
        <summary>Все запросы этого дела</summary>
        <ul>
          {c.tasks.map((t) => (
            <li key={t.id}>
              {t.text} <code>{t.solution}</code> {!done[t.id] && <small>с подсказкой или ошибкой</small>}
            </li>
          ))}
        </ul>
      </details>
      <p>
        Теория по теме:{' '}
        {c.lessons.map((key, i) => {
          const l = findLesson(key)!
          return (
            <span key={key}>
              {i > 0 && ', '}
              <Link to={`/lesson/${key}?section=0`}>
                {l.number} {l.title}
              </Link>
            </span>
          )
        })}
        .
      </p>
      <div className="buttons">
        {next && (
          <Link className="button" to={`/siem/${next.id}`}>
            Дальше: {next.title}
          </Link>
        )}
        <button className="second" onClick={onAgain}>
          Пройти заново
        </button>
        <Link className="button second" to="/siem">
          Все дела
        </Link>
      </div>
    </>
  )
}

