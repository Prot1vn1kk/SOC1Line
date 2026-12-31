import { useSyncExternalStore } from 'react'

interface InstallEvent extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>
}

export type Install = 'installed' | 'ready' | 'ios' | 'manual'

let event: InstallEvent | null = null
let done = false
let offlineReady = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((l) => l())
const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
// iPad представляется компьютером Mac, но у него сенсорный экран.
const ios = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1)

function state(): Install {
  if (done || standalone()) return 'installed'
  if (event) return 'ready'
  return ios() ? 'ios' : 'manual'
}

/** Как поставить курс на этом устройстве. */
export const useInstall = () => useSyncExternalStore(subscribe, state)
/** Все уроки уже сохранены и откроются без интернета. */
export const useOfflineReady = () => useSyncExternalStore(subscribe, () => offlineReady)

export async function install() {
  const asked = event
  if (!asked) return
  // Браузер разрешает показать окно установки один раз.
  event = null
  const { outcome } = await asked.prompt()
  if (outcome === 'accepted') done = true
  notify()
}

const onLine = (l: () => void) => {
  addEventListener('online', l)
  addEventListener('offline', l)
  return () => {
    removeEventListener('online', l)
    removeEventListener('offline', l)
  }
}
export const useOnline = () => useSyncExternalStore(onLine, () => navigator.onLine)

/** Вызывается один раз при запуске: событие установки приходит рано, его нельзя пропустить. */
export function startOffline() {
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault()
    event = e as InstallEvent
    notify()
  })
  addEventListener('appinstalled', () => {
    done = true
    event = null
    notify()
  })
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  navigator.serviceWorker.register('./sw.js').catch(() => {
    // Без него сайт работает как обычно, только не открывается без интернета.
  })
  void navigator.serviceWorker.ready.then(() => {
    offlineReady = true
    notify()
  })
}
