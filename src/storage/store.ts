import { useSyncExternalStore } from 'react'
import { emptyProgress, progressSchema, type Progress } from '../engine/progress'

const KEY = 'soc1line.progress'
const BROKEN_KEY = 'soc1line.progress.broken'

type Problem = 'blocked' | 'broken' | null

let problem: Problem = null
let state = read()
const listeners = new Set<() => void>()

function read(): Progress {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return emptyProgress()
    try {
      return progressSchema.parse(JSON.parse(raw))
    } catch {
      // Не затираем повреждённые данные: откладываем копию.
      localStorage.setItem(BROKEN_KEY, raw)
      problem = 'broken'
      return emptyProgress()
    }
  } catch {
    problem = 'blocked'
    return emptyProgress()
  }
}

const notify = () => listeners.forEach((l) => l())

export function update(change: (p: Progress) => Progress) {
  state = change(state)
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    problem = 'blocked'
  }
  notify()
}

// Другая вкладка сохранила прогресс: берём её данные, чтобы не затереть.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return
    state = read()
    notify()
  })
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

export const getProgress = () => state
export const onProgress = subscribe
export const useProgress = () => useSyncExternalStore(subscribe, () => state)
export const useStorageProblem = () => useSyncExternalStore(subscribe, () => problem)
