import { useState } from 'react'
import { connect, disconnect, syncNow, useSync } from '../storage/sync'

const NEW_TOKEN =
  'https://github.com/settings/personal-access-tokens/new?name=SOC1Line&description=Progress+sync&expires_in=180'

export function SyncCard() {
  const sync = useSync()
  const [token, setToken] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    setBusy(true)
    setMessage('')
    try {
      const found = await connect(token.trim())
      setToken('')
      setMessage(
        found
          ? 'Нашёл ваше сохранение и загрузил его.'
          : 'Создал новое сохранение. На другом устройстве введите такой же токен.',
      )
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Не удалось подключиться.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h2 id="sync">Синхронизация через GitHub</h2>
      {sync.status === 'off' ? (
        <>
          <p>
            Сейчас прогресс хранится только в этом браузере. Подключите свой GitHub, и он будет одинаковым на компьютере
            и телефоне.
          </p>
          <ol>
            <li>
              <a href={NEW_TOKEN} target="_blank" rel="noreferrer">
                Откройте создание токена
              </a>{' '}
              и войдите в GitHub. Срок 180 дней уже указан.
            </li>
            <li>
              Добавьте одно разрешение: Permissions, Account, <b>Gists</b>, уровень <b>Read and write</b>. Больше ничего не
              включайте.
            </li>
            <li>Нажмите Generate token, скопируйте токен и вставьте сюда. На втором устройстве вставьте такой же.</li>
          </ol>
          <form
            className="entry"
            onSubmit={(e) => {
              e.preventDefault()
              void submit()
            }}
          >
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              aria-label="Токен GitHub"
              placeholder="github_pat_…"
              autoComplete="off"
              spellCheck={false}
            />
            <button disabled={busy || !token.trim()}>{busy ? 'Подключаю…' : 'Подключить'}</button>
          </form>
          <p className="muted small">
            Токен остаётся в этом браузере и отправляется только на api.github.com: не вводите его на чужом компьютере.
            Прогресс и ваши ответы своими словами лежат в секретном гисте. В поиске его нет, но по прямой ссылке его
            откроет любой.
          </p>
        </>
      ) : (
        <>
          <p>
            {sync.status === 'busy' && 'Синхронизирую…'}
            {sync.status === 'ok' &&
              `Сохранено на GitHub в ${sync.at.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}. Дальше сохраняется само.`}
            {sync.status === 'error' && sync.message}
          </p>
          <div className="buttons">
            <button className="second" onClick={() => void syncNow()} disabled={sync.status === 'busy'}>
              Синхронизировать сейчас
            </button>
            <button
              className="link"
              onClick={() => {
                disconnect()
                setMessage('Отключено. Прогресс остался в браузере и на GitHub, токен удалён из браузера.')
              }}
            >
              Отключить
            </button>
          </div>
        </>
      )}
      <p role="status" className="status" id="sync-status">
        {message}
      </p>
    </>
  )
}
