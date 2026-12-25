import { useState } from 'react'
import type { MatchTask } from '../engine/schema'
import { shuffled } from '../engine/shuffle'
import { sentence, Verdict } from '../ui/bits'

interface Props {
  task: MatchTask
  seed: string
  /** Собранные пары: номер пары → собрана ли с первой попытки. */
  solved: Record<string, boolean>
  onSolve: (pair: number, firstTry: boolean) => void
}

export function MatchTrainer({ task, seed, solved, onSolve }: Props) {
  const [active, setActive] = useState<number | null>(null)
  const [missed, setMissed] = useState<Set<number>>(new Set())
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const isSolved = (i: number) => `${task.id}:${i}` in solved
  const open = task.pairs.map((_, i) => i).filter((i) => !isSolved(i))
  const terms = shuffled(task.pairs.length, `${task.id}:left:${seed}`)
  const descriptions = shuffled(task.pairs.length, `${task.id}:right:${seed}`)

  function tryPair(target: number) {
    if (active === null) {
      setMessage({ ok: false, text: 'Сначала выберите слово сверху, потом его описание.' })
      return
    }
    const chosen = task.pairs[active]!
    if (target === active) {
      setMessage({ ok: true, text: sentence(`${chosen.left}: ${chosen.why}`) })
      onSolve(active, !missed.has(active))
      setActive(null)
    } else {
      setMissed(new Set(missed).add(active))
      setMessage({ ok: false, text: `Это описание не про «${chosen.left}». Подсказка: ${sentence(task.pairs[target]!.hint)}` })
    }
  }

  return (
    <section className="card" aria-label={task.title}>
      <p className="label">Сопоставление</p>
      <h3>{task.title}</h3>
      <p>{task.intro}</p>
      {open.length > 0 ? (
        <div className="board">
          <div className="terms">
            {terms
              .filter((i) => !isSolved(i))
              .map((i) => (
                <button key={i} className="chip" aria-pressed={active === i} onClick={() => setActive(i)}>
                  {task.pairs[i]!.left}
                </button>
              ))}
          </div>
          <div className="match-message" aria-live="polite">
            {message ? (
              active === null && !message.ok ? (
                <p className="muted">{message.text}</p>
              ) : (
                <Verdict ok={message.ok}>{message.text}</Verdict>
              )
            ) : (
              <p className="muted">Выберите слово, затем нажмите на его описание.</p>
            )}
          </div>
          <div className="options">
            {descriptions
              .filter((i) => !isSolved(i))
              .map((i) => (
                <button key={i} className="option" data-pair={i} onClick={() => tryPair(i)}>
                  {task.pairs[i]!.right}
                </button>
              ))}
          </div>
        </div>
      ) : (
        <Verdict ok>Все пары собраны.</Verdict>
      )}
      {open.length < task.pairs.length && (
        <dl className="solved">
          {task.pairs.map(
            (pair, i) =>
              isSolved(i) && (
                <div key={i}>
                  <dt>
                    {pair.left} {!solved[`${task.id}:${i}`] && <small>не с первой попытки</small>}
                  </dt>
                  <dd>
                    {sentence(pair.right)} {sentence(pair.why[0]!.toUpperCase() + pair.why.slice(1))}
                  </dd>
                </div>
              ),
          )}
        </dl>
      )}
    </section>
  )
}
