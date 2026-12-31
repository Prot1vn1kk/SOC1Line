import { useState } from 'react'
import { useSync } from '../storage/sync'
import { install, useInstall, useOfflineReady, useOnline } from './offline'

const LATER = 'soc1line.install'

function How({ kind }: { kind: 'ios' | 'manual' }) {
  if (kind === 'ios') {
    return (
      <ol>
        <li>Откройте этот сайт в Safari.</li>
        <li>Нажмите «Поделиться», затем «На экран „Домой“».</li>
        <li>Запустите курс с нового значка и войдите в аккаунт: у приложения своя память, прогресс придёт из аккаунта.</li>
      </ol>
    )
  }
  return <p>Откройте меню браузера и выберите «Установить приложение» или «Добавить на главный экран». Так умеют Chrome, Edge и Яндекс Браузер.</p>
}

/** Раздел на странице «Прогресс». */
export function InstallSection() {
  const kind = useInstall()
  const saved = useOfflineReady()
  return (
    <section aria-labelledby="install">
      <h3 id="install">Приложение</h3>
      <p>{saved ? 'Уроки сохранены на этом устройстве и открываются без интернета.' : 'После установки у курса будет свой значок, а уроки откроются без интернета.'}</p>
      {kind === 'installed' ? (
        <p className="muted">Курс установлен.</p>
      ) : kind === 'ready' ? (
        <div className="buttons">
          <button className="second" onClick={() => void install()}>
            Установить
          </button>
        </div>
      ) : (
        <How kind={kind} />
      )}
    </section>
  )
}

/** Предложение на главной: только на телефоне и пока не отказались. */
export function InstallCard() {
  const kind = useInstall()
  const [how, setHow] = useState(false)
  const [later, setLater] = useState(() => {
    try {
      return localStorage.getItem(LATER) !== null
    } catch {
      return true
    }
  })
  if (later || kind === 'installed') return null
  return (
    <section className="card install-card" aria-label="Установка на телефон">
      <h2>Курс на экране телефона</h2>
      <p>Свой значок и уроки без интернета. Место в памяти: около 3 МБ.</p>
      {how && kind !== 'ready' && <How kind={kind} />}
      <div className="buttons">
        {(!how || kind === 'ready') && <button className="second" onClick={() => (kind === 'ready' ? void install() : setHow(true))}>{kind === 'ready' ? 'Установить' : 'Как установить'}</button>}
        <button
          className="link"
          onClick={() => {
            try {
              localStorage.setItem(LATER, 'later')
            } catch {
              // Хранилище закрыто: скроем только до следующего открытия.
            }
            setLater(true)
          }}
        >
          {how ? 'Понятно' : 'Не сейчас'}
        </button>
      </div>
    </section>
  )
}

export function OfflineNote() {
  const online = useOnline()
  const guest = useSync().status === 'off'
  if (online) return null
  return (
    <p className="offline" role="status">
      Нет интернета. Заниматься можно: ответы сохраняются на устройстве{guest ? '' : ' и уйдут в аккаунт, когда появится связь'}.
    </p>
  )
}
