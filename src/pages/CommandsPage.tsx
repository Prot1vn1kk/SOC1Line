import { Link } from 'react-router'
import { allLessons, loadCommands, modules } from '../engine/content'
import { useProgress } from '../storage/store'
import { LoadError, Loading, plural } from '../ui/bits'
import { CommandCard } from '../ui/Commands'
import { useLoaded } from '../ui/useLoaded'

/** Шпаргалка: собирается из команд, которым учит каждый урок. */
export function CommandsPage() {
  const p = useProgress()
  const loaded = useLoaded('commands', loadCommands)
  if (loaded.status === 'loading') return <Loading />
  if (loaded.status === 'error') return <LoadError />
  const commands = loaded.data
  const known = allLessons.filter((l) => p.lessons[l.key]?.done)
  const count = (list: typeof allLessons) => list.reduce((n, l) => n + (commands[l.key]?.length ?? 0), 0)
  return (
    <>
      <h1>Команды Linux</h1>
      <p>
        Вы прошли {plural(count(known), 'команду', 'команды', 'команд')} из {count(allLessons)}. Нажмите на урок, чтобы
        открыть разбор его команд.
      </p>
      {modules
        .filter((m) => m.lessons.length)
        .map((m) => (
          <section key={m.id}>
            <h2>{m.title}</h2>
            {allLessons
              .filter((l) => l.module === m)
              .map((l) => (
                <details key={l.key} className="commands">
                  <summary>
                    <span>
                      {l.number} {l.linux.skill}
                      {!known.includes(l) && <small className="block">ещё не пройдено</small>}
                    </span>
                  </summary>
                  <ul className="cmds">
                    {commands[l.key]?.map((c) => (
                      <CommandCard key={c.name} command={c} />
                    ))}
                  </ul>
                  <p>
                    <Link to={`/lesson/${l.key}`}>Открыть урок</Link>
                  </p>
                </details>
              ))}
          </section>
        ))}
    </>
  )
}
