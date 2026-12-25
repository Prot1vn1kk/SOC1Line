import { useEffect, useState } from 'react'

type Loaded<T> = { status: 'loading' } | { status: 'error' } | { status: 'ready'; data: T }

/** Загружает данные заново, когда меняется key. */
export function useLoaded<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ key: string; value: Loaded<T> }>({ key, value: { status: 'loading' } })
  useEffect(() => {
    let current = true
    load().then(
      (data) => current && setState({ key, value: { status: 'ready', data } }),
      () => current && setState({ key, value: { status: 'error' } }),
    )
    return () => void (current = false)
    // load зависит только от key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return state.key === key ? state.value : { status: 'loading' }
}
