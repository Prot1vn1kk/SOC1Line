/** Команда с разбором: что делает, из чего состоит пример и когда нужна на работе. */
export interface CommandInfo {
  name: string
  what: string
  example: string
  /** Пример по частям: кусок команды и его смысл. */
  parts?: [string, string][]
  /** Где это применяют. */
  use: string
}

/** Команды, у которых первое слово после имени — действие: git add, systemctl status. */
const WITH_ACTION = new Set(['git', 'systemctl', 'apt', 'ip', 'nft'])
/** Команды, у которых ключ — целое слово (find -name), а не набор букв (ls -la). */
const WORD_KEYS = new Set(['find', 'ip', 'tshark'])

/**
 * Из чего состоит строка терминала: «grep», «grep -c», «git add», «|», «>».
 * По этому списку сайт находит, где команду уже объясняли, а тест следит, чтобы объяснение было.
 */
export function usage(line: string): string[] {
  const found = new Set<string>()
  const nested: string[] = []
  let text = line
  for (let before = ''; before !== text; ) {
    before = text
    text = text.replace(/\$\(([^()]*)\)/g, (_, inner: string) => {
      nested.push(inner)
      return 'X'
    })
  }
  if (nested.length) found.add('$( )')
  text = text.replace(/'[^']*'|"[^"]*"/g, 'X')
  for (const sign of text.match(/&&|>>|[|>;]/g) ?? []) found.add(sign)

  for (const part of text.split(/&&|[|;\n]/)) {
    const words = part.replace(/>>?\s*\S+/g, ' ').trim().split(/\s+/)
    while (words[0] && /^(sudo|do|then|else)$|^\w+=/.test(words[0])) {
      if (words[0] === 'sudo') found.add('sudo')
      words.shift()
    }
    const name = words[0]
    if (!name || ['done', 'fi'].includes(name)) continue
    if (name === 'for' || name === 'if') {
      found.add(name)
      continue
    }
    const command = name.startsWith('./') ? './' : name
    found.add(command)
    const action = WITH_ACTION.has(command) ? words.slice(1).find((w) => !w.startsWith('-')) : undefined
    const subject = action && command !== 'ip' ? `${command} ${action}` : command
    if (action) found.add(`${command} ${action}`)
    for (const word of words.slice(1)) {
      if (/^--\w/.test(word)) found.add(`${subject} ${word.split('=')[0]}`)
      else if (/^-[A-Za-z]/.test(word)) {
        // «-f1,7» и «-F:» — это ключ и приклеенное к нему значение.
        const letters = WORD_KEYS.has(command) ? [word.slice(1)] : [.../^[A-Za-z]+/.exec(word.slice(1))![0]]
        for (const l of letters) found.add(`${subject} -${l}`)
      } else if (command === 'dig' && word.startsWith('+')) found.add(`dig ${word}`)
    }
  }
  return [...new Set([...found, ...nested.flatMap(usage)])]
}

/** Команды прошлых уроков, которые понадобятся в заданиях этого. Для каждой берётся самое свежее объяснение. */
export function recall(solutions: string[], own: CommandInfo[], earlier: CommandInfo[]): CommandInfo[] {
  const known = new Set(own.flatMap((c) => usage(c.example)))
  const need = [...new Set(solutions.flatMap(usage))].filter((u) => !known.has(u))
  const covers = earlier.map((c) => new Set(usage(c.example)))
  const picked = new Set<number>()
  for (const u of need) {
    if ([...picked].some((i) => covers[i]!.has(u))) continue
    const at = covers.findLastIndex((c) => c.has(u))
    if (at >= 0) picked.add(at)
  }
  return [...picked].sort((a, b) => a - b).map((i) => earlier[i]!)
}
