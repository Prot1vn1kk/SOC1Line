import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { complete, passed, prompt, run, shellAfter, type Lab, type Shell } from '../engine/shell'
import { Verdict } from '../ui/bits'

interface Entry {
  prompt: string
  line: string
  out: string
  err: string
  hint: string
}

interface Props {
  lab: Lab
  /** Выполненные задания: номер → без подсказки ли. */
  solved: Record<string, boolean>
  onSolve: (id: string, clean: boolean) => void
  /** Повторение: показать одно задание, остальные считать сделанными. */
  only?: number
}

export function LabTrainer({ lab, solved, onSolve, only }: Props) {
  const missions = only === undefined ? lab.missions : lab.missions.slice(only, only + 1)
  const doneCount = missions.filter((m) => m.id in solved).length
  const current = missions.find((m) => !(m.id in solved))
  // После перезагрузки машина возвращается в состояние после последнего выполненного задания.
  const [shell, setShell] = useState<Shell>(() => shellAfter(lab, only ?? doneCount))
  const [log, setLog] = useState<Entry[]>([])
  const [help, setHelp] = useState<{ id: string; level: 1 | 2 } | null>(null)
  const [last, setLast] = useState<string | null>(null)
  const level = help && help.id === current?.id ? help.level : 0
  const lastMission = missions.find((m) => m.id === last)

  function enter(line: string) {
    const r = run(shell, line)
    setLog(r.clear ? [] : [...log, { prompt: prompt(shell), line, out: r.out, err: r.err, hint: r.hint }])
    setShell(r.shell)
    if (current && line.trim() && passed(current.check, line, r)) {
      onSolve(current.id, level === 0)
      setLast(current.id)
    }
  }

  function reset() {
    setShell(shellAfter(lab, only ?? doneCount))
    setLog([])
  }

  return (
    <section className="card lab" aria-label="Терминал">
      <p className="label">Имитация терминала: команды ничего не меняют на вашем компьютере</p>
      <div className="lab-grid">
        <div className="lab-tasks">
          <div aria-live="polite">
            {lastMission && (
              <Verdict ok>{lastMission.why}</Verdict>
            )}
          </div>
          {current ? (
            <div className="mission">
              {only === undefined && (
                <p className="muted small">
                  Задание {doneCount + 1} из {missions.length}
                </p>
              )}
              <h3>{current.task}</h3>
              {level > 0 && <p>{current.hint}</p>}
              {level > 1 && (
                <p>
                  Решение: <code>{current.solution}</code>
                </p>
              )}
              {level === 0 && (
                <button className="link" onClick={() => setHelp({ id: current.id, level: 1 })}>
                  Подсказка
                </button>
              )}
              {level === 1 && (
                <button className="link" onClick={() => setHelp({ id: current.id, level: 2 })}>
                  Показать решение
                </button>
              )}
            </div>
          ) : (
            <p>
              <b>Все задания выполнены.</b> Терминал остаётся открытым, можно пробовать дальше.
            </p>
          )}
          {doneCount > 0 && only === undefined && (
            <details className="done-list">
              <summary>Выполнено: {doneCount}</summary>
              <ul>
                {missions
                  .filter((m) => m.id in solved)
                  .map((m) => (
                    <li key={m.id}>
                      {m.task} <code>{m.solution}</code> {!solved[m.id] && <small>с подсказкой</small>}
                    </li>
                  ))}
              </ul>
            </details>
          )}
        </div>
        <Terminal shell={shell} log={log} onEnter={enter} onReset={reset} />
      </div>
    </section>
  )
}

const KEYS = ['Tab', '↑', '/', '-', '|', '~', '>', "'"]

function Terminal(props: { shell: Shell; log: Entry[]; onEnter: (line: string) => void; onReset: () => void }) {
  const { shell, log } = props
  const [line, setLine] = useState('')
  /** Сколько шагов назад по истории. 0 — новая строка. */
  const [back, setBack] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const screen = useRef<HTMLDivElement>(null)
  const history = log.map((e) => e.line).filter((l) => l.trim())

  useEffect(() => {
    if (screen.current) screen.current.scrollTop = screen.current.scrollHeight
  }, [log])

  function recall(step: number) {
    const to = Math.min(Math.max(back + step, 0), history.length)
    setBack(to)
    setLine(to ? history[history.length - to]! : '')
  }

  function submit() {
    props.onEnter(line)
    setLine('')
    setBack(0)
  }

  function onKey(e: KeyboardEvent) {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      recall(e.key === 'ArrowUp' ? 1 : -1)
    } else if (e.key === 'Tab' && !e.shiftKey) {
      // Когда дополнять нечего, Tab как обычно уводит из поля: клавиатура не застревает.
      const full = complete(shell, line)
      if (full !== null) {
        e.preventDefault()
        setLine(full)
      }
    } else if (e.key === 'l' && e.ctrlKey) {
      e.preventDefault()
      props.onEnter('clear')
    }
  }

  function press(key: string) {
    if (key === 'Tab') setLine(complete(shell, line) ?? line)
    else if (key === '↑') recall(1)
    else {
      const at = input.current?.selectionStart ?? line.length
      setLine(line.slice(0, at) + key + line.slice(input.current?.selectionEnd ?? at))
    }
    input.current?.focus()
  }

  return (
    <div className="terminal">
      <div className="screen" ref={screen} tabIndex={0} role="log" aria-label="Вывод терминала">
        {log.length === 0 && <p className="muted">Введите команду и нажмите Enter. Список команд покажет help.</p>}
        {log.map((e, i) => (
          <div key={i}>
            <p className="typed">
              <span>{e.prompt}</span> {e.line}
            </p>
            {e.out && <pre>{e.out}</pre>}
            {e.err && <pre className="err">{e.err}</pre>}
            {e.hint && <p className="note">{e.hint}</p>}
          </div>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label htmlFor="command">{prompt(shell)}</label>
        <div className="entry">
          <input
            id="command"
            ref={input}
            value={line}
            onChange={(e) => setLine(e.target.value)}
            onKeyDown={onKey}
            aria-label="Команда"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="send"
          />
          <button type="submit">Ввод</button>
        </div>
      </form>
      <div className="quick">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            className="second"
            // Не забираем фокус у поля: иначе на телефоне прячется клавиатура.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => press(k)}
            aria-label={k === '↑' ? 'Предыдущая команда' : k === 'Tab' ? 'Дополнить имя' : `Вставить ${k}`}
          >
            {k}
          </button>
        ))}
        <button type="button" className="link" onClick={props.onReset}>
          Сбросить терминал
        </button>
      </div>
    </div>
  )
}
