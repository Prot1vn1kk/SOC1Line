import type { CommandInfo } from '../engine/usage'
import { plural } from './bits'

/** Одна команда: пример, что делает, разбор по частям и случай с работы. */
export function CommandCard({ command: c, id, found }: { command: CommandInfo; id?: string; found?: boolean }) {
  return (
    <li className={found ? 'cmd found' : 'cmd'} data-command={id}>
      <code className="cmd-line">{c.example}</code>
      <p>{c.what}.</p>
      {c.parts && (
        <dl>
          {c.parts.map(([part, meaning], i) => (
            <div key={i}>
              <dt>
                <code>{part}</code>
              </dt>
              <dd>{meaning}</dd>
            </div>
          ))}
        </dl>
      )}
      <p className="cmd-use">
        <b>На работе.</b> {c.use}
      </p>
    </li>
  )
}

/** Команды, на которых построены задания: новые сразу, знакомые по нажатию. */
export function LessonCommands({ own, known }: { own: CommandInfo[]; known: CommandInfo[] }) {
  return (
    <section aria-labelledby="cmds" className="cmds">
      <h3 id="cmds">Новые команды</h3>
      <p className="muted">
        Прочитайте их до терминала: задания ниже построены на этих командах. Запоминать всё сразу не нужно, список можно
        открыть и рядом с заданием.
      </p>
      <ul>
        {own.map((c) => (
          <CommandCard key={c.name} command={c} />
        ))}
      </ul>
      {known.length > 0 && (
        <details>
          <summary>Пригодятся из прошлых уроков: {plural(known.length, 'команда', 'команды', 'команд')}</summary>
          <ul>
            {known.map((c) => (
              <CommandCard key={c.name} command={c} />
            ))}
          </ul>
        </details>
      )}
    </section>
  )
}

/** Короткая шпаргалка рядом с заданием терминала. */
export function CommandHints({ list }: { list: CommandInfo[] }) {
  return (
    <details className="done-list hints">
      <summary>Команды этого урока</summary>
      <dl>
        {list.map((c) => (
          <div key={c.name}>
            <dt>
              <code>{c.example}</code>
            </dt>
            <dd>{c.what}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
