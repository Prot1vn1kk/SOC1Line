import type { LessonTasks } from '../engine/schema'

/** Практическое применение: случай с работы по шагам и та же мысль в обычной жизни. */
export function Life({ life }: { life: LessonTasks['life'] }) {
  const steps = [
    ['Ситуация', life.work.situation],
    ['Что делает аналитик', life.work.action],
    ['Что это дало', life.work.result],
  ]
  return (
    <section className="card life" aria-labelledby="life">
      <h3 id="life">Практическое применение</h3>
      <p className="label">На работе. Случай учебный, компания выдумана</p>
      <ol>
        {steps.map(([name, text]) => (
          <li key={name}>
            <b>{name}</b>
            <p>{text}</p>
          </li>
        ))}
      </ol>
      <p className="label">В обычной жизни</p>
      <p>{life.home}</p>
    </section>
  )
}
