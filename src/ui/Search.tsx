import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link, useLocation } from 'react-router'
import type { Entry, Found, Kind } from '../engine/search'

const engine = () => import('../engine/search')

const KIND: Record<Kind, string> = { term: 'Термин', lesson: 'Урок', command: 'Команда', page: 'Раздел', question: 'Вопрос' }
const OPEN = 'soc1line:search'

const openSearch = () => dispatchEvent(new Event(OPEN))

export function SearchButton({ compact }: { compact?: boolean }) {
  return (
    <button type="button" className={compact ? 'search-icon' : 'search-open'} onClick={openSearch} aria-label="Поиск по курсу">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m15.5 15.5 5 5" />
      </svg>
      {!compact && (
        <>
          <span>Поиск</span>
          <kbd>/</kbd>
        </>
      )}
    </button>
  )
}

/** Окно поиска: «/» или Ctrl+K открывают его на любой странице. */
export function SearchDialog() {
  const dialog = useRef<HTMLDialogElement>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const [query, setQuery] = useState('')
  const [entries, setEntries] = useState<Entry[] | 'loading' | 'error'>('loading')
  const [run, setRun] = useState<((entries: Entry[], query: string) => Found[]) | null>(null)
  const place = useLocation()

  useEffect(() => dialog.current?.close(), [place])

  useEffect(() => {
    function show() {
      if (dialog.current?.open) return
      dialog.current?.showModal()
      input.current?.select()
      engine().then(
        async (m) => {
          setRun(() => m.search)
          setEntries(await m.loadIndex())
        },
      ).catch(() => setEntries('error'))
    }
    function onKey(e: globalThis.KeyboardEvent) {
      const typing = document.activeElement?.closest('input, textarea, select')
      // По физической клавише: на русской раскладке «/» даёт точку, а «k» — «л».
      const slash = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && (e.key === '/' || e.code === 'Slash') && !typing
      const ctrlK = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.code === 'KeyK'
      if (!slash && !ctrlK) return
      e.preventDefault()
      show()
    }
    addEventListener(OPEN, show)
    addEventListener('keydown', onKey)
    return () => {
      removeEventListener(OPEN, show)
      removeEventListener('keydown', onKey)
    }
  }, [])

  const results = run && Array.isArray(entries) ? run(entries, query) : []

  /** Стрелки ходят по результатам, Enter из строки поиска открывает первый. */
  function move(e: KeyboardEvent) {
    const links = [...(list.current?.querySelectorAll('a') ?? [])]
    const at = links.indexOf(document.activeElement as HTMLAnchorElement)
    if (e.key === 'ArrowDown') links[Math.min(at + 1, links.length - 1)]?.focus()
    else if (e.key === 'ArrowUp') (at > 0 ? links[at - 1] : input.current)?.focus()
    else if (e.key === 'Enter' && at === -1) links[0]?.click()
    else return
    e.preventDefault()
  }

  return (
    <dialog ref={dialog} className="search" aria-label="Поиск по курсу" onKeyDown={move} onClick={(e) => e.target === dialog.current && dialog.current.close()}>
      <div className="search-box">
        <div className="search-line">
          <input
            ref={input}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="DMZ, grep -v, порты"
            aria-label="Что найти"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="go"
          />
          <button type="button" className="second" onClick={() => dialog.current?.close()}>
            Закрыть
          </button>
        </div>
        <p className="muted small" role="status">
          {entries === 'error'
            ? 'Поиск не загрузился. Проверьте интернет и откройте его ещё раз.'
            : !query.trim()
              ? 'Ищет по урокам, командам, терминам и вопросам собеседования.'
              : entries === 'loading'
                ? 'Загружаю…'
                : results.length
                  ? `Найдено: ${results.length}`
                  : 'Ничего не нашлось. Попробуйте одно слово или его начало.'}
        </p>
        <ul ref={list}>
          {results.map((r) => (
            <li key={`${r.kind}:${r.to}:${r.title}`}>
              <Link to={r.to} onClick={() => dialog.current?.close()}>
                <small className="kind">{KIND[r.kind]}</small>
                <b>
                  <Marked words={r.words}>{r.title}</Marked>
                </b>
                {r.where && <small className="block">{r.where}</small>}
                <span className="snippet">
                  <Marked words={r.words}>{r.snippet}</Marked>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {!query.trim() && (
          <p>
            <Link to="/terms">Открыть словарь терминов</Link>
          </p>
        )}
      </div>
    </dialog>
  )
}

/** Подсвечивает найденные слова. */
function Marked({ words, children }: { words: string[]; children: string }): ReactNode {
  const safe = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replaceAll('е', '[её]'))
  const parts = children.split(new RegExp(`(${safe.join('|')})`, 'gi'))
  return parts.map((part, i) => (i % 2 ? <mark key={i}>{part}</mark> : part))
}
