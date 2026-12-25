import { useState } from 'react'
import type { OrderTask } from '../engine/schema'
import { shuffled } from '../engine/shuffle'
import { sentence, Verdict } from '../ui/bits'

interface Props {
  task: OrderTask
  seed: string
  solved: Record<string, boolean>
  onSolve: (item: number, firstTry: boolean) => void
}

export function OrderTrainer({ task, seed, solved, onSolve }: Props) {
  const next = task.items.findIndex((_, i) => !(`${task.id}:${i}` in solved))
  const done = next === -1 ? task.items : task.items.slice(0, next)
  const [missed, setMissed] = useState<number | null>(null)
  const [wrong, setWrong] = useState('')

  function pick(i: number) {
    if (i === next) {
      onSolve(i, missed !== next)
      setWrong('')
    } else {
      setMissed(next)
      setWrong(`«${task.items[i]!.text}» будет позже. Что должно случиться до этого?`)
    }
  }

  return (
    <section className="card" aria-label={task.title}>
      <p className="label">По порядку</p>
      <h3>{task.title}</h3>
      <p>{task.intro}</p>
      {done.length > 0 && (
        <ol className="sequence">
          {done.map((item) => (
            <li key={item.text}>
              <b>{item.text}</b>
              <small className="block">{sentence(item.why)}</small>
            </li>
          ))}
        </ol>
      )}
      <div aria-live="polite">{wrong && <Verdict ok={false}>{wrong}</Verdict>}</div>
      {next === -1 ? (
        <Verdict ok>Порядок верный.</Verdict>
      ) : (
        <>
          <p className="muted">{next === 0 ? 'Что было первым?' : 'Что дальше?'}</p>
          <div className="options">
            {shuffled(task.items.length, `${task.id}:${seed}`)
              .filter((i) => i >= next)
              .map((i) => (
                <button key={i} className="option" data-item={i} onClick={() => pick(i)}>
                  {task.items[i]!.text}
                </button>
              ))}
          </div>
        </>
      )}
    </section>
  )
}
