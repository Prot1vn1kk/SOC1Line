import { useEffect, useRef, useState } from 'react'

export const canRecord = () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)

/** Записывает голос по кускам: один кусок на вопрос. Записи живут в памяти страницы и никуда не отправляются. */
export function useRecorder() {
  const stream = useRef<MediaStream | null>(null)
  const recorder = useRef<MediaRecorder | null>(null)
  const made = useRef<string[]>([])
  const [clips, setClips] = useState<Record<string, string>>({})

  /** Микрофон отпускаем сразу после разговора, чтобы браузер не показывал, что он включён. */
  function release() {
    if (recorder.current?.state === 'recording') recorder.current.stop()
    stream.current?.getTracks().forEach((t) => t.stop())
    stream.current = null
  }

  useEffect(
    () => () => {
      release()
      made.current.forEach((url) => URL.revokeObjectURL(url))
    },
    [],
  )

  return {
    clips,
    release,
    /** Просит микрофон. false — не дали или его нет. */
    async open(): Promise<boolean> {
      try {
        stream.current = await navigator.mediaDevices.getUserMedia({ audio: true })
        return true
      } catch {
        return false
      }
    },
    start(id: string) {
      if (!stream.current) return
      const parts: Blob[] = []
      const r = new MediaRecorder(stream.current)
      r.ondataavailable = (e) => parts.push(e.data)
      r.onstop = () => {
        const url = URL.createObjectURL(new Blob(parts, { type: r.mimeType }))
        made.current.push(url)
        setClips((c) => ({ ...c, [id]: url }))
      }
      r.start()
      recorder.current = r
    },
    stop() {
      if (recorder.current?.state === 'recording') recorder.current.stop()
    },
  }
}
