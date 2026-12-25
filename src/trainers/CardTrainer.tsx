import { useState } from 'react'
import type { CardTask } from '../engine/schema'
import { shuffled } from '../engine/shuffle'
import { sentence, Verdict } from '../ui/bits'

interface Props {
  task: CardTask
  seed: string
  solved: Record<string, boolean>
  onSolve: (field: number, firstTry: boolean) => void
}

export function CardTrainer({ task, seed, solved, onSolve }: Props) {
  const isSolved = (i: number) => `${task.id}:${i}` in solved
  const [picks, setPicks] = useState<Record<number, number>>({})
  const [wrong, setWrong] = useState<Record<number, number>>({})
  const [missed, setMissed] = useState<Set<number>>(new Set())
  const open = task.fields.map((_, i) => i).filter((i) => !isSolved(i))

  function check() {
    const bad = open.filter((i) => picks[i] !== task.fields[i]!.answer)
    setWrong(Object.fromEntries(bad.map((i) => [i, picks[i]!])))
    setMissed(new Set([...missed, ...bad]))
    for (const i of open) if (!bad.includes(i)) onSolve(i, !missed.has(i))
  }

  return (
    <section className="card incident" aria-label={task.title}>
      <p className="label">Карточка инцидента</p>
      <h3>{task.title}</h3>
      <p>{task.intro}</p>
      {task.fields.map((f, i) => {
        const right = f.options[f.answer]!
        const bad = wrong[i]
        return (
          <div key={f.id} className="field">
            <label htmlFor={f.id}>{f.question}</label>
            {isSolved(i) ? (
              <Verdict ok>
                {sentence(right.text)} {sentence(right.why)}
              </Verdict>
            ) : (
              <>
                <select id={f.id} value={picks[i] ?? ''} onChange={(e) => setPicks({ ...picks, [i]: Number(e.target.value) })}>
                  <option value="" disabled>
                    Выберите
                  </option>
                  {shuffled(f.options.length, `${f.id}:${seed}`).map((o) => (
                    <option key={o} value={o}>
                      {f.options[o]!.text}
                    </option>
                  ))}
                </select>
                {bad !== undefined && (
                  <Verdict ok={false}>
                    {sentence(f.options[bad]!.text)} {sentence(f.options[bad]!.why)}
                  </Verdict>
                )}
              </>
            )}
          </div>
        )
      })}
      {open.length > 0 ? (
        <button onClick={check} disabled={open.some((i) => picks[i] === undefined)}>
          Проверить карточку
        </button>
      ) : (
        <Verdict ok>Карточка заполнена.</Verdict>
      )}
    </section>
  )
}
