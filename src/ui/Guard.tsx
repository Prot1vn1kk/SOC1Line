import { useState } from 'react'
import { checkPassword, useSync } from '../storage/sync'

/** Подтверждение опасного действия. Если вход выполнен, просит пароль: чужой человек его не знает. */
export function Guard({ question, action, onDone, onCancel }: { question: string; action: string; onDone: () => void; onCancel: () => void }) {
  const signedIn = useSync().status !== 'off'
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    setBusy(true)
    setError('')
    try {
      if (signedIn) await checkPassword(password)
      onDone()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <form
      className="card account"
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
    >
      <p>{question}</p>
      {signedIn && (
        <label>
          Пароль от аккаунта
          <input type="password" autoComplete="current-password" autoFocus required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
      )}
      <p role="alert" className="status bad">
        {error}
      </p>
      <div className="buttons">
        <button className="danger" disabled={busy}>
          {busy ? 'Проверяю…' : action}
        </button>
        <button type="button" className="link" onClick={onCancel}>
          Отмена
        </button>
      </div>
    </form>
  )
}
