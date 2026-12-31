import { useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { findLesson } from '../engine/content'
import { glossary } from '../engine/glossary'
import { plural } from '../ui/bits'

const plain = (s: string) => s.toLowerCase().replaceAll('ё', 'е')

/** Словарь всех терминов курса. */
export function TermsPage() {
  const [params] = useSearchParams()
  const [text, setText] = useState(params.get('q') ?? '')
  const words = plain(text).split(/\s+/).filter(Boolean)
  const list = glossary.filter((t) => {
    const all = plain(`${t.term} ${t.full ?? ''} ${t.text}`)
    return words.every((w) => all.includes(w))
  })
  return (
    <>
      <h1>Словарь</h1>
      <p>В словаре {plural(glossary.length, 'термин', 'термина', 'терминов')}. В уроках эти слова подчёркнуты точками: нажмите, и появится определение.</p>
      <label htmlFor="find-term" className="muted small">
        Найти термин
      </label>
      <input id="find-term" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="EDR или хеш" autoComplete="off" spellCheck={false} />
      <p className="muted small" role="status">
        {words.length > 0 && (list.length ? `Найдено: ${list.length}` : 'Такого термина нет. Попробуйте поиск по урокам.')}
      </p>
      <dl className="glossary">
        {list.map((t) => {
          const lesson = findLesson(t.lesson)
          return (
            <div key={t.id}>
              <dt>
                {t.term} {t.full && <small className="block">{t.full}</small>}
              </dt>
              <dd>
                {t.text}{' '}
                {lesson && (
                  <Link to={`/lesson/${lesson.key}?section=0`} aria-label={`${t.term}: урок ${lesson.number}`}>
                    Урок {lesson.number}
                  </Link>
                )}
              </dd>
            </div>
          )
        })}
      </dl>
    </>
  )
}
