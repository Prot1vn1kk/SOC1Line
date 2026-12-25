import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { modules, SHIFT_SKILL } from '../engine/content'
import { addAttempts, moduleOpen, type Progress } from '../engine/progress'
import { createShell, prompt, run, type Shell } from '../engine/shell'
import { shuffled } from '../engine/shuffle'
import { grade, points, rank, SHIFT_MAX, shiftOpen, shifts, type Shift, type ShiftAlert, type ShiftAnswer } from '../engine/shift'
import { Face, Scene } from '../shift/Scene'
import type { Alarm, Person } from '../shift/draw'
import { update, useProgress } from '../storage/store'
import { Terminal, type Entry } from '../trainers/Terminal'
import { plural, sentence } from '../ui/bits'

const LEVEL = { high: 'высокий', medium: 'средний', low: 'низкий' }
const VERDICT = [
  ['Настоящая угроза', 'кто-то вредит или пытается'],
  ['Ожидаемое действие', 'правило право, но это свои и по плану'],
  ['Ложное срабатывание', 'угрозы нет, ошиблось правило'],
] as const
const STEPS = ['Что это?', 'Что это доказывает?', 'Что вы сделаете?', 'Передать на L2?']
const score = (n: number) => plural(n, 'очко', 'очка', 'очков')

export function ShiftPage() {
  const { id } = useParams()
  const p = useProgress()
  if (!moduleOpen(p, modules.map((m) => m.id), '04-soc')) {
    return (
      <>
        <h1>Смена пока закрыта</h1>
        <p>Она откроется вместе с модулем «Работа SOC». Сдайте тест модуля «Атаки» на 80% или пропустите проверку в списке модулей.</p>
        <Link className="button" to="/">
          К списку модулей
        </Link>
      </>
    )
  }
  const shift = shifts.find((s) => s.id === id)
  if (shift && shiftOpen(p, shift.id)) return <Play key={shift.id} shift={shift} />
  return <Choose p={p} />
}

function Choose({ p }: { p: Progress }) {
  const r = rank(p)
  const next = shifts.find((s) => shiftOpen(p, s.id) && p.shifts[s.id]?.best == null) ?? shifts[0]!
  return (
    <div className="shift">
      <h1>Смена аналитика</h1>
      <Scene light={next.light} alarm="waiting" time={next.date.slice(-5)} vera={next.light === 'day'} label="Пиксельная комната SOC: стол с мониторами, большой экран с картой и серверная стойка" />
      <p>
        Три дежурства в вымышленном магазине «Северный чай». Очередь алертов, журналы и терминал работают как в уроках.
        Игровые здесь только комната и звание.
      </p>
      <p className="rank">
        Звание: <b>{r.title}</b>, {score(r.total)} из {SHIFT_MAX * shifts.length}.
        {r.next && (
          <span className="muted">
            {' '}
            До звания «{r.next[1]}» {score(r.next[0] - r.total)}.
          </span>
        )}
      </p>
      <ul className="lessons shifts">
        {shifts.map((s) => {
          const own = p.shifts[s.id]
          const open = shiftOpen(p, s.id)
          const started = own && Object.keys(own.answers).length > 0 && Object.keys(own.answers).length < s.alerts.length
          return (
            <li key={s.id}>
              {open ? (
                <Link to={`/shift/${s.id}`}>
                  <span>
                    {s.title} <small>{s.date}</small>
                  </span>
                  <small>{started ? 'продолжить' : own?.best != null ? `${own.best} из ${SHIFT_MAX}` : 'начать'}</small>
                </Link>
              ) : (
                <p className="closed-shift">
                  <span>{s.title}</span>
                  <small>откроется после предыдущей</small>
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function Play({ shift }: { shift: Shift }) {
  const own = useProgress().shifts[shift.id] ?? { pass: 1, answers: {}, best: null }
  const taken = Object.keys(own.answers)
  const left = shift.alerts.filter((a) => !(a.id in own.answers))
  // Порядок в очереди не подсказывает, с какого алерта начинать.
  const queue = shuffled(shift.alerts.length, `${shift.id}:${own.pass}`).map((i) => shift.alerts[i]!)
  const [begun, setBegun] = useState(taken.length > 0)
  const [current, setCurrent] = useState<string | null>(null)
  const [shell, setShell] = useState<Shell>(() => createShell(shift.scenario))
  const [log, setLog] = useState<Entry[]>([])
  const heading = useRef<HTMLHeadingElement>(null)
  const first = useRef(true)

  const alert = shift.alerts.find((a) => a.id === current)
  const answered = alert && own.answers[alert.id]
  const screen = !begun ? 'brief' : alert ? (answered ? 'review' : 'work') : left.length ? 'queue' : 'end'

  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    window.scrollTo(0, 0)
    heading.current?.focus({ preventScroll: true })
  }, [screen, current])

  function enter(line: string) {
    const r = run(shell, line)
    setLog(r.clear ? [] : [...log, { prompt: prompt(shell), line, out: r.out, err: r.err, hint: r.hint }])
    setShell(r.shell)
  }

  function decide(a: ShiftAlert, answer: ShiftAnswer) {
    update((p) => {
      const old = p.shifts[shift.id] ?? { pass: 1, answers: {}, best: null }
      if (a.id in old.answers) return p
      const answers = { ...old.answers, [a.id]: answer }
      const done = shift.alerts.every((x) => x.id in answers)
      const best = done ? Math.max(old.best ?? 0, points(shift, answers)) : old.best
      return addAttempts({ ...p, shifts: { ...p.shifts, [shift.id]: { ...old, answers, best } } }, SHIFT_SKILL, grade(a, answer))
    })
  }

  function again() {
    update((p) => ({ ...p, shifts: { ...p.shifts, [shift.id]: { ...own, pass: own.pass + 1, answers: {} } } }))
    setBegun(false)
    setCurrent(null)
    setShell(createShell(shift.scenario))
    setLog([])
  }

  const urgent = left.some((a) => a.id === shift.first.alert)
  const alarm: Alarm = !left.length ? 'calm' : urgent ? 'high' : 'waiting'
  const scene = (
    <Scene
      light={shift.light}
      alarm={alarm}
      time={alert?.time ?? shift.date.slice(-5)}
      vera={shift.light === 'day'}
      label={`Комната SOC, ${shift.title.toLowerCase()}. ${left.length ? `Ждут разбора: ${left.length}` : 'Очередь пуста'}`}
    />
  )
  const head = (title: string) => (
    <h1 ref={heading} tabIndex={-1} className="step-title">
      {title}
    </h1>
  )

  if (screen === 'brief') {
    return (
      <div className="shift">
        {head(shift.title)}
        {scene}
        <p className="muted">{shift.date}</p>
        <p>{shift.brief}</p>
        <ol>
          <li>Возьмите из очереди самый важный алерт.</li>
          <li>Найдите доказательства в журналах. Правила компании лежат в playbook.txt.</li>
          <li>Примите четыре решения и узнайте, чем всё закончилось.</li>
        </ol>
        <div className="buttons">
          <button onClick={() => setBegun(true)} data-next>
            Начать смену
          </button>
        </div>
      </div>
    )
  }

  if (screen === 'queue') {
    return (
      <div className="shift">
        {head('Очередь алертов')}
        {scene}
        <p>
          В очереди {plural(left.length, 'алерт', 'алерта', 'алертов')}.{taken.length === 0 && ' С какого начнёте? За верный выбор даётся очко.'}
        </p>
        <ul className="queue">
          {queue.map((a) => {
            const mine = own.answers[a.id]
            return (
              <li key={a.id}>
                <button className="alert-row" onClick={() => setCurrent(a.id)}>
                  <span className={`level ${a.level}`}>{LEVEL[a.level]}</span>
                  <span className="alert-title">
                    {a.title}
                    <small>
                      {a.time}, {a.host}, {a.id}
                    </small>
                  </span>
                  <small>{mine ? `${grade(a, mine).filter(Boolean).length} из 4` : 'взять'}</small>
                </button>
              </li>
            )
          })}
        </ul>
      </div>
    )
  }

  if (screen === 'end' || !alert) {
    const total = points(shift, own.answers)
    const firstOk = taken[0] === shift.first.alert
    const key = shift.alerts.find((a) => a.id === shift.first.alert)!
    const saved = grade(key, own.answers[key.id]!)
    const good = Boolean(saved[0] && saved[2] && saved[3])
    const following = shifts[shifts.indexOf(shift) + 1]
    return (
      <div className="shift">
        {head('Смена сдана')}
        {scene}
        <p className="big-score">
          <b>{total}</b> из {SHIFT_MAX}
        </p>
        <Talk who="Вера" text={good ? shift.outcome.good : shift.outcome.bad} />
        <ul className="results">
          {shift.alerts.map((a) => (
            <li key={a.id}>
              <button className="link" onClick={() => setCurrent(a.id)}>
                {a.title}
              </button>
              <span>{grade(a, own.answers[a.id]!).filter(Boolean).length} из 4</span>
            </li>
          ))}
          <li>
            <span>
              Первым взят самый важный алерт
              {!firstOk && <small className="block">Нужно было начать с «{key.title}». {shift.first.why}</small>}
            </span>
            <span>{firstOk ? 1 : 0} из 1</span>
          </li>
        </ul>
        <div className="buttons">
          {following && (
            <Link className="button" to={`/shift/${following.id}`}>
              Следующая смена: {following.title}
            </Link>
          )}
          <button className="second" onClick={again}>
            Пройти ещё раз
          </button>
          <Link className="button second" to="/shift">
            Все смены
          </Link>
        </div>
      </div>
    )
  }

  if (screen === 'review') {
    return (
      <div className="shift">
        {head(alert.title)}
        <Review alert={alert} answer={answered!} />
        <Talk who={alert.after.split(':')[0]!} text={sentence(alert.after.slice(alert.after.indexOf(':') + 2).replace(/^«|»\.?$/g, ''))} />
        {taken.length === 1 && taken[0] === alert.id && (
          <p>
            {alert.id === shift.first.alert ? '+1 очко за очередь. ' : `Первым стоило взять «${shift.alerts.find((a) => a.id === shift.first.alert)!.title}». `}
            {shift.first.why}
          </p>
        )}
        <div className="buttons">
          <button onClick={() => setCurrent(null)} data-next>
            {left.length ? 'К очереди' : 'Итоги смены'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="shift">
      <p className="crumbs">
        <button className="link" onClick={() => setCurrent(null)}>
          Очередь
        </button>{' '}
        / {alert.id}
      </p>
      <div className="shift-grid">
        <div className="shift-info">
          {scene}
          {head(alert.title)}
          <dl className="alert-facts">
            <div>
              <dt>Уровень</dt>
              <dd className={`level ${alert.level}`}>{LEVEL[alert.level]}</dd>
            </div>
            <div>
              <dt>Когда и где</dt>
              <dd>
                {alert.time}, {alert.host}
              </dd>
            </div>
            <div>
              <dt>Правило</dt>
              <dd>{alert.rule}</dd>
            </div>
          </dl>
          <Talk who={alert.talk.who} text={alert.talk.text} />
        </div>
        <section className="shift-terminal" aria-label="Терминал">
          <Terminal
            shell={shell}
            log={log}
            onEnter={enter}
            onReset={() => {
              setShell(createShell(shift.scenario))
              setLog([])
            }}
          />
          <Hint alert={alert} key={alert.id} />
        </section>
        <Decide key={`${alert.id}:${own.pass}`} alert={alert} seed={`${own.pass}`} onDone={(answer) => decide(alert, answer)} />
      </div>
    </div>
  )
}

function Talk({ who, text }: { who: string; text: string }) {
  const known = ['Вера', 'Лапина', 'Громов', 'Титов'].includes(who)
  return (
    <figure className="talk">
      {known && <Face who={who as Person} />}
      <blockquote>
        <b>{who}</b>
        <p>{text}</p>
      </blockquote>
    </figure>
  )
}

function Hint({ alert }: { alert: ShiftAlert }) {
  const [shown, setShown] = useState(0)
  return (
    <div className="shift-hint">
      {shown === 0 && <p className="muted small">Начните с ls: журналы этой смены лежат в текущей папке.</p>}
      {alert.look.slice(0, shown).map((l) => (
        <p key={l.command}>
          Попробуйте: <code>{l.command}</code>
        </p>
      ))}
      {shown < alert.look.length && (
        <button className="link" onClick={() => setShown(shown + 1)}>
          {shown ? 'Ещё команда' : 'Подсказать команду'}
        </button>
      )}
    </div>
  )
}

/** Варианты решения в порядке показа: номер в файле, текст, пояснение. */
function choices(alert: ShiftAlert, step: number, seed: string): { i: number; text: string; note?: string }[] {
  if (step === 0) return VERDICT.map(([text, note], i) => ({ i, text, note }))
  if (step === 3) return [{ i: 0, text: 'Да, передать' }, { i: 1, text: 'Нет, закрою алерт' }]
  const list = step === 1 ? alert.evidence : alert.action
  return shuffled(list.length, `${alert.id}:${step}:${seed}`).map((i) => ({ i, text: list[i]!.text }))
}

function Decide({ alert, seed, onDone }: { alert: ShiftAlert; seed: string; onDone: (answer: ShiftAnswer) => void }) {
  const [picks, setPicks] = useState<(number | undefined)[]>([])
  const [step, setStep] = useState(0)
  const title = useRef<HTMLHeadingElement>(null)
  const last = step === STEPS.length - 1
  const go = (to: number) => {
    setStep(to)
    requestAnimationFrame(() => title.current?.focus({ preventScroll: true }))
  }
  return (
    <section className="card question decide" data-open="true" aria-label="Решение">
      <p className="label">
        Решение {step + 1} из {STEPS.length}
      </p>
      <h2 ref={title} tabIndex={-1} className="step-title">
        {STEPS[step]}
      </h2>
      <div className="options">
        {choices(alert, step, seed).map((o, place) => (
          <button
            key={o.i}
            className={`option ${picks[step] === o.i ? 'picked' : ''}`}
            aria-pressed={picks[step] === o.i}
            onClick={() => setPicks(Object.assign([...picks], { [step]: o.i }))}
          >
            <kbd aria-hidden="true">{place + 1}</kbd>
            <span>
              {o.text}
              {o.note && <small className="block">{o.note}</small>}
            </span>
          </button>
        ))}
      </div>
      <div className="buttons">
        <button disabled={picks[step] === undefined} onClick={() => (last ? onDone(picks as ShiftAnswer) : go(step + 1))} data-next>
          {last ? 'Отправить решение' : 'Дальше'}
        </button>
        {step > 0 && (
          <button className="second" onClick={() => go(step - 1)}>
            Назад
          </button>
        )}
      </div>
    </section>
  )
}

function Review({ alert, answer }: { alert: ShiftAlert; answer: ShiftAnswer }) {
  const ok = grade(alert, answer)
  const order = ['real', 'expected', 'false'].indexOf(alert.verdict.answer)
  const rows = [
    { mine: VERDICT[answer[0]!]![0], right: VERDICT[order]![0], why: alert.verdict.why },
    { mine: alert.evidence[answer[1]!]!.text, wrong: alert.evidence[answer[1]!]!.why, right: alert.evidence[0]!.text, why: alert.evidence[0]!.why },
    { mine: alert.action[answer[2]!]!.text, wrong: alert.action[answer[2]!]!.why, right: alert.action[0]!.text, why: alert.action[0]!.why },
    { mine: answer[3] === 0 ? 'Да' : 'Нет', right: alert.escalate.answer ? 'Да' : 'Нет', why: alert.escalate.why },
  ]
  return (
    <>
      <p className="big-score">
        <b>{ok.filter(Boolean).length}</b> из 4
      </p>
      <ol className="review">
        {rows.map((r, i) => (
          <li key={i}>
            <h3>{STEPS[i]}</h3>
            <div className={`verdict ${ok[i] ? 'ok' : 'bad'}`}>
              <b>{ok[i] ? 'Верно.' : 'Неверно.'}</b> {sentence(r.mine)} {!ok[i] && r.wrong && sentence(r.wrong)}
              {!ok[i] && (
                <p className="right-answer">
                  <b>Верно:</b> {sentence(r.right)}
                </p>
              )}
              <p>{sentence(r.why)}</p>
            </div>
          </li>
        ))}
      </ol>
      <details className="done-list">
        <summary>Какие команды это показывают</summary>
        <ul>
          {alert.look.map((l) => (
            <li key={l.command}>
              <code>{l.command}</code>
            </li>
          ))}
        </ul>
      </details>
    </>
  )
}
