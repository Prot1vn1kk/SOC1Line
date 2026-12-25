import { Link } from 'react-router'
import { allLessons, modules } from '../engine/content'
import { useProgress } from '../storage/store'
import { plural } from '../ui/bits'

/** Шпаргалка: собирается из команд, которым учит каждый урок. */
export function CommandsPage() {
  const p = useProgress()
  const known = allLessons.filter((l) => p.lessons[l.key]?.done)
  const count = (list: typeof allLessons) => list.reduce((n, l) => n + l.linux.commands.length, 0)
  return (
    <>
      <h1>Команды Linux</h1>
      <p>
        Вы прошли {plural(count(known), 'команду', 'команды', 'команд')} из {count(allLessons)}. Остальные появятся в
        следующих уроках.
      </p>
      {modules
        .filter((m) => m.lessons.length)
        .map((m) => (
          <section key={m.id}>
            <h2>{m.title}</h2>
            {allLessons
              .filter((l) => l.module === m)
              .map((l) => (
                <div key={l.key} className={`commands ${known.includes(l) ? '' : 'later'}`}>
                  <h3>
                    <Link to={`/lesson/${l.key}`}>
                      {l.number} {l.linux.skill}
                    </Link>
                    {!known.includes(l) && <small> ещё не пройдено</small>}
                  </h3>
                  <dl>
                    {l.linux.commands.map((c) => (
                      <div key={c.name}>
                        <dt>
                          <code>{c.name}</code>
                        </dt>
                        <dd>
                          {c.what}
                          <br />
                          <code className="example">{c.example}</code>
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
          </section>
        ))}
    </>
  )
}
