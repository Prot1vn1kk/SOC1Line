import { useState } from 'react'
import { passed, prompt, run, shellAfter, type Lab, type Shell } from '../engine/shell'
import type { CommandInfo } from '../engine/usage'
import { Verdict } from '../ui/bits'
import { CommandHints } from '../ui/Commands'
import { Terminal, type Entry } from './Terminal'

interface Props {
  lab: Lab
  /** Выполненные задания: номер → без подсказки ли. */
  solved: Record<string, boolean>
  onSolve: (id: string, clean: boolean) => void
  /** Повторение: показать одно задание, остальные считать сделанными. */
  only?: number
  /** Шпаргалка рядом с заданием. На повторении её нет: там команду вспоминают. */
  commands?: CommandInfo[]
}

export function LabTrainer({ lab, solved, onSolve, only, commands }: Props) {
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
          {commands && <CommandHints list={commands} />}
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
