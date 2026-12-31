import { Link } from 'react-router'
import { syncNow, useSync } from '../storage/sync'

/** Где сейчас хранится прогресс. */
export function AccountCard() {
  const sync = useSync()
  return (
    <section aria-labelledby="account">
      <h3 id="account">Аккаунт</h3>
      {sync.status === 'off' ? (
        <>
          <p>
            Сейчас прогресс хранится только в этом браузере. Войдите, и он будет одинаковым на компьютере и телефоне.
          </p>
          <Link className="button second" to="/account">
            Войти или создать аккаунт
          </Link>
        </>
      ) : (
        <>
          <p>
            {sync.email && (
              <>
                Вы вошли как <b className="email">{sync.email}</b>.{' '}
              </>
            )}
            {sync.status === 'busy' && 'Сохраняю прогресс…'}
            {sync.status === 'ok' &&
              `Прогресс сохранён в ${sync.at.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}. Дальше сохраняется сам.`}
            {sync.status === 'error' && sync.message}
          </p>
          <div className="buttons">
            <button className="second" onClick={() => void syncNow()} disabled={sync.status === 'busy'}>
              Сохранить сейчас
            </button>
            <Link to="/account">Управлять аккаунтом</Link>
          </div>
        </>
      )}
    </section>
  )
}
