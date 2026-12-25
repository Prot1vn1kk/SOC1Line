import type { ReactNode } from 'react'

export function Loading() {
  return <p className="muted">Загружаю…</p>
}

export function LoadError() {
  return (
    <div className="card">
      <p>Не удалось загрузить урок. Проверьте интернет: прогресс сохранён.</p>
      <button onClick={() => location.reload()}>Обновить страницу</button>
    </div>
  )
}

/** Шкала 0–5 с текстовым значением. */
export function Score({ value }: { value: number | null }) {
  if (value === null) return <span className="muted">нет оценки</span>
  return (
    <span className="score" role="img" aria-label={`оценка ${value} из 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <i key={n} className={n <= value ? 'on' : ''} />
      ))}
      <b>{value}/5</b>
    </span>
  )
}

export function Verdict({ ok, children }: { ok: boolean; children: ReactNode }) {
  return (
    <div className={`verdict ${ok ? 'ok' : 'bad'}`}>
      <b>{ok ? 'Верно.' : 'Неверно.'}</b> {children}
    </div>
  )
}

/** Ставит точку, если её нет в файле урока. */
export const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`)

export function plural(n: number, one: string, few: string, many: string) {
  const d = n % 10
  const dd = n % 100
  if (d === 1 && dd !== 11) return `${n} ${one}`
  if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return `${n} ${few}`
  return `${n} ${many}`
}
