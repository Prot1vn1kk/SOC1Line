import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { complete, prompt, type Shell } from '../engine/shell'

export interface Entry {
  prompt: string
  line: string
  out: string
  err: string
  hint: string
}

const KEYS = ['Tab', '↑', '/', '-', '|', '~', '>', "'"]

export function Terminal(props: { shell: Shell; log: Entry[]; onEnter: (line: string) => void; onReset: () => void }) {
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
