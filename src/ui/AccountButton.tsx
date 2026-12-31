import { Link } from 'react-router'
import { useSync } from '../storage/sync'

/**
 * Вход и аккаунт в правом верхнем углу, на одном и том же месте.
 * Гость видит яркую кнопку, вошедший — свою букву и сохранён ли прогресс.
 */
export function AccountButton() {
  const sync = useSync()
  if (sync.status === 'off') {
    return (
      <div className="account-corner">
        <span className="account-note">Прогресс хранится только в этом браузере</span>
        <Link to="/account" className="button enter">
          Войти
        </Link>
      </div>
    )
  }
  const lost = sync.status === 'error' && sync.fatal
  const state = lost ? 'Войдите заново' : sync.status === 'error' ? 'Пока не сохранено' : sync.status === 'ok' ? 'Прогресс сохранён' : 'Сохраняю…'
  return (
    <div className="account-corner">
      <Link to="/account" className={`me ${sync.status === 'error' ? 'bad' : ''}`} title={sync.email || undefined}>
        <span className="avatar" aria-hidden="true">
          {(sync.email[0] ?? '…').toUpperCase()}
        </span>
        <span className="me-text">
          <b>Аккаунт</b>
          <small>{state}</small>
        </span>
      </Link>
    </div>
  )
}
