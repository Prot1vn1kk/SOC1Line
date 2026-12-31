import { Link } from 'react-router'
import { allLessons, linuxSkill, modules, SHIFT_SKILL, SIEM_SKILL } from '../engine/content'
import { skillScore, testPassed, type Progress } from '../engine/progress'
import { Score } from './bits'
import { ModuleMarks } from './CourseStrip'

/** Все оценки по модулям: строка модуля показывает итог, внутри уроки. */
export function ModuleSkills({ progress: p }: { progress: Progress }) {
  return (
    <section aria-labelledby="all-skills">
      <h2 id="all-skills">Все оценки</h2>
      {modules
        .filter((m) => m.lessons.length)
        .map((m) => {
          const lessons = allLessons.filter((l) => l.module === m)
          const done = lessons.filter((l) => p.lessons[l.key]?.done).length
          const scores = lessons.flatMap((l) => [skillScore(p, l.key), skillScore(p, linuxSkill(l.key))]).filter((s) => s !== null)
          const test = p.tests[m.id]
          return (
            <details key={m.id} className="commands module-skills">
              <summary>
                <span>
                  {Number(m.id.slice(0, 2))}. {m.title}
                  <small className="block">
                    {scores.length
                      ? `пройдено ${done} из ${lessons.length}, средняя оценка ${(scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1).replace('.', ',')}`
                      : 'не начат'}
                    {test?.best != null && `, тест ${Math.round(test.best * 100)}%`}
                  </small>
                </span>
                <ModuleMarks module={m} progress={p} />
              </summary>
              <ul className="skills">
                {lessons.map((l) => (
                  <li key={l.key}>
                    <Link to={`/lesson/${l.key}`}>
                      {l.number} {l.title}
                    </Link>
                    <span className="pair">
                      <span>
                        <small>Тема</small> <Score value={skillScore(p, l.key)} />
                      </span>
                      <span>
                        <small>Linux</small> <Score value={skillScore(p, linuxSkill(l.key))} />
                      </span>
                    </span>
                  </li>
                ))}
                {m.id === '04-soc' && (
                  <>
                    <li>
                      <Link to="/siem">Тренажёр SIEM</Link>
                      <Score value={skillScore(p, SIEM_SKILL)} />
                    </li>
                    <li>
                      <Link to="/shift">Смена аналитика</Link>
                      <Score value={skillScore(p, SHIFT_SKILL)} />
                    </li>
                  </>
                )}
                <li>
                  <Link to={`/test/${m.id}`}>Тест модуля</Link>
                  <span className="muted">
                    {test?.best == null ? (test?.skipped ? 'пропущен' : 'не сдавался') : `${Math.round(test.best * 100)}%${testPassed(test) ? ', сдан' : ''}`}
                  </span>
                </li>
              </ul>
            </details>
          )
        })}
    </section>
  )
}
