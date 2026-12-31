import { useEffect, useState } from 'react'
import { Scene } from '../shift/Scene'
import { plural } from './bits'

/** Комната SOC на главной: часы и свет за окном настоящие, лампа горит, когда ждёт повторение. due — сколько вопросов, null для новичка. */
export function Room({ due }: { due: number | null }) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 5000)
    return () => clearInterval(timer)
  }, [])
  const hour = now.getHours()
  const light = hour >= 7 && hour < 17 ? 'day' : hour >= 17 && hour < 21 ? 'evening' : 'night'
  const time = `${String(hour).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
  return (
    <figure className="room">
      <Scene light={light} alarm={due ? 'waiting' : 'calm'} time={time} vera={light === 'day'} label="Пиксельная комната SOC: стол с мониторами, большой экран с картой и серверная стойка" />
      <figcaption>
        {due === null
          ? 'Дежурная комната SOC. Аналитик L1 здесь первым разбирается, что случилось.'
          : due
            ? `Лампа над экраном горит: на повторении ${plural(due, 'вопрос', 'вопроса', 'вопросов')}.`
            : 'Лампа над экраном погашена: повторять сегодня нечего.'}
      </figcaption>
    </figure>
  )
}
