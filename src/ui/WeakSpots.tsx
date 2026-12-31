import { useState } from 'react'
import { Link } from 'react-router'
import type { Progress } from '../engine/progress'
import { weakSpots } from '../engine/weak'

const SHOWN = 5

export function WeakSpots({ progress }: { progress: Progress }) {
  const [all, setAll] = useState(false)
  const spots = weakSpots(progress)
  const answered = Object.keys(progress.skills).length > 0
  return (
    <section className="weak" aria-labelledby="weak">
      <h2 id="weak">Слабые места</h2>
      {!spots.length ? (
        <p>
          {answered
            ? 'Слабых мест нет: по всем темам оценка 4 или 5.'
            : 'Здесь появятся темы, где вы ошибались. Пройдите первый урок.'}
        </p>
      ) : (
        <>
          <ul>
            {spots.slice(0, all ? undefined : SHOWN).map((w) => (
              <li key={w.id}>
                <span>
                  <b>{w.title}</b>
                  <small className="block">{w.reason}</small>
                </span>
                <Link className="button second" to={w.to} aria-label={`Повторить: ${w.title}`}>
                  Повторить
                </Link>
              </li>
            ))}
          </ul>
          {spots.length > SHOWN && (
            <button className="link" onClick={() => setAll(!all)} aria-expanded={all}>
              {all ? 'Только самые слабые' : `Показать все: ${spots.length}`}
            </button>
          )}
        </>
      )}
    </section>
  )
}
