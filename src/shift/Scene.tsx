import { useEffect, useRef } from 'react'
import { drawFace, drawScene, FACE, HEIGHT, WIDTH, type Person, type SceneState } from './draw'

const FPS = 10

export function Scene({ label, ...state }: SceneState & { label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef(state)
  useEffect(() => {
    latest.current = state
  })
  useEffect(() => {
    const c = canvas.current?.getContext('2d')
    if (!c) return
    const calm = matchMedia('(prefers-reduced-motion: reduce)')
    let frame = 0
    const paint = () => drawScene(c, latest.current, frame)
    paint()
    const timer = setInterval(() => {
      if (document.hidden) return
      // Без движения кадр не меняется, но состояние комнаты всё равно обновляется.
      if (!calm.matches) frame++
      paint()
    }, 1000 / FPS)
    return () => clearInterval(timer)
  }, [])
  return <canvas ref={canvas} className="scene" width={WIDTH} height={HEIGHT} role="img" aria-label={label} />
}

export function Face({ who }: { who: Person }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = canvas.current?.getContext('2d')
    if (c) drawFace(c, who)
  }, [who])
  return <canvas ref={canvas} className="face" width={FACE} height={FACE} aria-hidden="true" />
}
