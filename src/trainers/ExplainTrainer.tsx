import { useState } from 'react'
import type { LessonProgress } from '../engine/progress'
import type { LessonTasks } from '../engine/schema'

type Answer = Pick<LessonProgress, 'note' | 'selfRating'>

interface Props {
  explain: LessonTasks['explain']
  own: Answer
  change: (part: Partial<Answer>) => void
  onBack?: () => void
  onFinish: () => void
  finish: string
}

/** Объяснить тему своими словами, сравнить с эталоном и оценить себя. */
export function ExplainTrainer({ explain, own, change, onBack, onFinish, finish }: Props) {
  const [shown, setShown] = useState(own.selfRating !== null)
  const enough = own.note.trim().length >= 20
  return (
    <>
      <section className="card">
        <h3>{explain.prompt}</h3>
        <label htmlFor="note" className="muted small">
          Пишите так, будто объясняете другу. Ответ хранится в вашем прогрессе, другие ученики его не видят.
        </label>
        <textarea
          id="note"
          rows={6}
          maxLength={3000}
          value={own.note}
          onChange={(e) => change({ note: e.target.value })}
        />
        {!shown && (
          <button onClick={() => setShown(true)} className={enough ? '' : 'second'}>
            {enough ? 'Сравнить с эталоном' : 'Не могу ответить, показать эталон'}
          </button>
        )}
      </section>
      {shown && (
        <section className="card">
          <p className="label">Эталонный ответ</p>
          <p>{explain.reference}</p>
          <p>
            <b>Проверьте, что в вашем ответе есть:</b>
          </p>
          <ul>
            {explain.checklist.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <fieldset>
            <legend>Насколько ваш ответ близок к эталону?</legend>
            <div className="rating">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  className="chip"
                  aria-pressed={own.selfRating === n}
                  onClick={() => change({ selfRating: n })}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="muted small">0 — не смог объяснить, 5 — назвал всё из списка.</p>
          </fieldset>
        </section>
      )}
      <div className="buttons">
        {onBack && (
          <button className="second" onClick={onBack}>
            Назад
          </button>
        )}
        <button onClick={onFinish} disabled={own.selfRating === null}>
          {finish}
        </button>
        {own.selfRating === null && <p className="muted small">Откройте эталон и поставьте себе оценку.</p>}
      </div>
    </>
  )
}
