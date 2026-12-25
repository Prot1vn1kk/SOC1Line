import { useState } from 'react'

export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'done' | 'failed'>('idle')
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      setState('done')
    } catch {
      setState('failed')
    }
    setTimeout(() => setState('idle'), 2000)
  }
  return (
    <button className="copy second" onClick={copy} aria-label={`Скопировать команду ${text}`}>
      <span aria-live="polite">
        {state === 'done' ? 'Скопировано' : state === 'failed' ? 'Выделите вручную' : 'Скопировать'}
      </span>
    </button>
  )
}
