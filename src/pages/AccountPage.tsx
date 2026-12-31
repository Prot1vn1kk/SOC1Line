import { useState } from 'react'
import { Link } from 'react-router'
import { allSent, askNewPassword, MIN_PASSWORD, saveNewPassword, signIn, signOut, signUp, useMailFailed, useRecovery, useSync } from '../storage/sync'

type Mode = 'in' | 'up' | 'forgot'

const TITLES: Record<Mode | 'new', string> = {
  in: 'Вход',
  up: 'Новый аккаунт',
  forgot: 'Восстановить пароль',
  new: 'Новый пароль',
}
const BUTTONS: Record<Mode | 'new', string> = {
  in: 'Войти',
  up: 'Создать аккаунт',
  forgot: 'Отправить письмо',
  new: 'Сохранить пароль',
}

export function AccountPage() {
  const sync = useSync()
  const recovery = useRecovery()
  const mailFailed = useMailFailed()
  const [chosen, setMode] = useState<Mode>('in')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  const expired = sync.status === 'error' && sync.fatal
  if (sync.status !== 'off' && !recovery && !expired) return <SignedIn message={message} />

  const mode = recovery ? 'new' : chosen
  const fresh = mode === 'up' || mode === 'new'

  function open(next: Mode) {
    setMode(next)
    setError('')
    setMessage('')
    setPassword('')
  }

  async function submit() {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      if (mode === 'in') await signIn(email.trim(), password)
      if (mode === 'up') {
        // После выхода из аккаунта нужна форма входа, а не регистрации.
        if (await signUp(email.trim(), password)) setMode('in')
        else setMessage('Отправил письмо. Нажмите в нём кнопку, и вход выполнится сам. Если письма нет, проверьте папку «Спам».')
      }
      if (mode === 'forgot') {
        await askNewPassword(email.trim())
        setMessage('Если такой аккаунт есть, письмо уже отправлено. Нажмите в нём кнопку. Если письма нет, проверьте папку «Спам».')
      }
      if (mode === 'new') {
        await saveNewPassword(password)
        setMessage('Новый пароль сохранён.')
      }
      setPassword('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <h1>{TITLES[mode]}</h1>
      {mode === 'in' && <p>С аккаунтом прогресс одинаковый на компьютере и телефоне. Уроки открыты и без входа.</p>}
      {mode === 'up' && <p>То, что вы уже прошли в этом браузере, сохранится в аккаунте.</p>}
      {mailFailed && mode === 'in' && (
        <p className="banner" role="alert">
          Войти по ссылке из письма не получилось: она устарела или уже использована. Если вы подтверждали почту, просто
          войдите с паролем. Если меняли пароль, запросите новое письмо.
        </p>
      )}
      {mode === 'forgot' && <p>Пришлю ссылку, по которой можно задать новый пароль.</p>}
      <form
        className="card account"
        onSubmit={(e) => {
          e.preventDefault()
          void submit()
        }}
      >
        {mode !== 'new' && (
          <label>
            Почта
            <input type="email" autoComplete="username" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
        )}
        {mode !== 'forgot' && (
          <>
            <label>
              Пароль
              <input
                type={shown ? 'text' : 'password'}
                autoComplete={fresh ? 'new-password' : 'current-password'}
                minLength={fresh ? MIN_PASSWORD : undefined}
                aria-describedby={fresh ? 'password-hint' : undefined}
                spellCheck={false}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {fresh && (
              <p className="muted small" id="password-hint">
                Не короче {MIN_PASSWORD} знаков. Не берите пароль от почты или другого сайта.
              </p>
            )}
            <label className="tick">
              <input type="checkbox" checked={shown} onChange={(e) => setShown(e.target.checked)} />
              Показать пароль
            </label>
          </>
        )}
        <p role="alert" className="status bad">
          {error}
        </p>
        <p role="status" className="status">
          {message}
        </p>
        <div className="buttons">
          <button disabled={busy}>{busy ? 'Подождите…' : BUTTONS[mode]}</button>
        </div>
      </form>
      {mode !== 'new' && (
        <div className="buttons">
          {mode !== 'in' && (
            <button className="link" onClick={() => open('in')}>
              Уже есть аккаунт
            </button>
          )}
          {mode !== 'up' && (
            <button className="link" onClick={() => open('up')}>
              Создать аккаунт
            </button>
          )}
          {mode === 'in' && (
            <button className="link" onClick={() => open('forgot')}>
              Забыли пароль?
            </button>
          )}
        </div>
      )}
      {mode === 'up' && (
        <p className="muted small">
          На сервере хранятся почта, пароль в виде хеша и ваш прогресс вместе с ответами своими словами. Другие ученики их
          не видят, но у владельца сайта есть доступ к базе.
        </p>
      )}
    </>
  )
}

function SignedIn({ message }: { message: string }) {
  const sync = useSync()
  const [unsent, setUnsent] = useState(false)
  const [busy, setBusy] = useState(false)
  if (sync.status === 'off') return null

  async function leave() {
    setBusy(true)
    if (await allSent()) await signOut()
    else {
      setUnsent(true)
      setBusy(false)
    }
  }

  return (
    <>
      <h1>Аккаунт</h1>
      <p>
        {sync.email ? (
          <>
            Вы вошли как <b className="email">{sync.email}</b>.
          </>
        ) : (
          'Проверяю вход…'
        )}
      </p>
      <p>
        {sync.status === 'busy' && 'Сохраняю прогресс…'}
        {sync.status === 'ok' && 'Прогресс сохранён. Войдите с этой же почтой на другом устройстве, и он появится там.'}
        {sync.status === 'error' && sync.message}
      </p>
      <p role="status" className="status">
        {message}
      </p>
      <div className="buttons">
        <Link className="button" to="/">
          К урокам
        </Link>
        <button className="second" disabled={busy} onClick={() => void leave()}>
          {busy ? 'Выхожу…' : 'Выйти'}
        </button>
      </div>
      {unsent && (
        <div className="card">
          <p>Последние ответы ещё не отправлены в аккаунт. Если выйти сейчас, они пропадут.</p>
          <div className="buttons">
            <button onClick={() => setUnsent(false)}>Остаться</button>
            <button className="danger" onClick={() => void signOut()}>
              Выйти и потерять их
            </button>
          </div>
        </div>
      )}
      <p className="muted small">После выхода прогресс исчезнет из этого браузера, но останется в аккаунте. На чужом компьютере выходите всегда.</p>
    </>
  )
}
