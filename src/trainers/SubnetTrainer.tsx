import { useState } from 'react'
import type { SubnetPractice } from '../engine/schema'
import { makeSubnetTask, toNumber, type SubnetTask } from '../engine/subnet'
import { Verdict } from '../ui/bits'

interface Props {
  task: SubnetPractice
  seed: string
  solved: Record<string, boolean>
  onSolve: (index: number, firstTry: boolean) => void
}

type Field = 'mask' | 'network' | 'broadcast' | 'hosts'
const FIELDS: { id: Field; label: string }[] = [
  { id: 'mask', label: 'Маска' },
  { id: 'network', label: 'Адрес сети' },
  { id: 'broadcast', label: 'Широковещательный адрес' },
  { id: 'hosts', label: 'Сколько устройств поместится' },
]

export function SubnetTrainer({ task, seed, solved, onSolve }: Props) {
  const all = Array.from({ length: task.count }, (_, i) => i)
  const open = all.find((i) => !(`${task.id}:${i}` in solved))
  const [last, setLast] = useState<number | null>(null)
  const make = (i: number) => makeSubnetTask(`${task.id}:${seed}:${i}`, task.prefixes)
  return (
    <section className="card" aria-label={task.title}>
      <p className="label">Задачи на подсети</p>
      <h3>{task.title}</h3>
      <p>{task.intro}</p>
      {last !== null && <Solution task={make(last)} />}
      {open === undefined ? (
        <Verdict ok>Все задачи решены.</Verdict>
      ) : (
        <Task
          key={open}
          task={make(open)}
          label={`Задача ${open + 1} из ${task.count}`}
          onDone={(first) => {
            setLast(open)
            onSolve(open, first)
          }}
        />
      )}
    </section>
  )
}

/** Последний октет, в котором маска режет адрес: на нём и считают размер блока. */
function explain(t: SubnetTask): string {
  const at = Math.ceil(t.prefix / 8) - 1
  const maskPart = Number(t.mask.split('.')[at])
  const ipPart = Number(t.ip.split('.')[at])
  const step = 256 - maskPart
  if (step === 1) {
    return `Маска /${t.prefix} — это ${t.mask}. Первые ${at + 1} числа адреса — сеть, остальное — устройство. Адрес сети: на месте устройства нули, широковещательный: на месте устройства 255.`
  }
  const start = ipPart - (ipPart % step)
  return `Маска /${t.prefix} — это ${t.mask}. Шаг сетей: 256 − ${maskPart} = ${step}. Число ${ipPart} попадает в промежуток ${start}–${start + step - 1}, поэтому сеть начинается с ${start}.`
}

function Solution({ task: t }: { task: SubnetTask }) {
  return (
    <Verdict ok>
      {t.ip}/{t.prefix}. {explain(t)} Адресов {t.block}, минус адрес сети и широковещательный: {t.hosts}.
    </Verdict>
  )
}

function Task({ task, label, onDone }: { task: SubnetTask; label: string; onDone: (firstTry: boolean) => void }) {
  const [values, setValues] = useState<Record<Field, string>>({ mask: '', network: '', broadcast: '', hosts: '' })
  const [wrong, setWrong] = useState<Field[]>([])
  const [failed, setFailed] = useState(false)
  const [shown, setShown] = useState(false)

  const isRight = (f: Field) =>
    f === 'hosts' ? Number(values.hosts.replace(/\s/g, '')) === task.hosts : toNumber(values[f]) === toNumber(task[f])

  function check() {
    const bad = FIELDS.map((f) => f.id).filter((f) => !isRight(f))
    setWrong(bad)
    if (bad.length) setFailed(true)
    else onDone(!failed)
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        check()
      }}
    >
      <p className="muted small">{label}</p>
      <h3>
        Адрес устройства <code>{`${task.ip}/${task.prefix}`}</code>
      </h3>
      <div className="subnet">
        {FIELDS.map((f) => (
          <label key={f.id}>
            {f.label}
            <input
              value={values[f.id]}
              inputMode={f.id === 'hosts' ? 'numeric' : 'decimal'}
              autoComplete="off"
              aria-invalid={wrong.includes(f.id)}
              onChange={(e) => {
                setValues({ ...values, [f.id]: e.target.value })
                setWrong(wrong.filter((w) => w !== f.id))
              }}
            />
          </label>
        ))}
      </div>
      <div aria-live="polite">
        {wrong.length > 0 && (
          <Verdict ok={false}>
            Проверьте: {wrong.map((w) => FIELDS.find((f) => f.id === w)!.label.toLowerCase()).join(', ')}.
          </Verdict>
        )}
        {shown && (
          <p>
            {explain(task)} Маска {task.mask}, сеть {task.network}, широковещательный {task.broadcast}, устройств {task.hosts}.
          </p>
        )}
      </div>
      <div className="buttons">
        <button type="submit" disabled={Object.values(values).some((v) => !v.trim())}>
          Проверить
        </button>
        {failed && !shown && (
          <button type="button" className="link" onClick={() => setShown(true)}>
            Показать решение
          </button>
        )}
      </div>
    </form>
  )
}
