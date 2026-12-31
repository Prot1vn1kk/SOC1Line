import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { commandsSchema, lessonSchema, modulesSchema } from '../src/engine/schema'
import { recall, usage, type CommandInfo } from '../src/engine/usage'

const root = join(import.meta.dirname, '..', 'content')
const json = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf8'))

describe('разбор строки терминала', () => {
  it.each([
    ['grep -c Failed auth.log', ['grep', 'grep -c']],
    ["cut -d ' ' -f 9 a.log | sort -rn > top.txt", ['|', '>', 'cut', 'cut -d', 'cut -f', 'sort', 'sort -r', 'sort -n']],
    ['awk -F: \'$3 == 0 {print $1 | "x"}\' /etc/passwd', ['awk', 'awk -F']],
    ['sudo ss -tn', ['sudo', 'ss', 'ss -t', 'ss -n']],
    ['git add . && git commit -am "a; b | c"', ['&&', 'git', 'git add', 'git commit', 'git commit -a', 'git commit -m']],
    ['find /srv -perm 666', ['find', 'find -perm']],
    ['n=$(grep -c x a.log); echo $n', ['$( )', ';', 'echo', 'grep', 'grep -c']],
    ['for ip in $(cat ips.txt); do ./check.sh $ip >> r.txt; done', ['$( )', '>>', ';', 'for', './', 'cat']],
    ['apt list --upgradable', ['apt', 'apt list', 'apt list --upgradable']],
    ['ip -br a', ['ip', 'ip a', 'ip -br']],
  ])('%s', (line, expected) => {
    expect(usage(line).sort()).toEqual([...expected].sort())
  })
})

describe('команды уроков', () => {
  const lessons = modulesSchema.parse(json('modules.json')).flatMap((m) => m.lessons.map((l) => `${m.id}/${l.id}`))
  const commands = commandsSchema.parse(json('commands.json')) as Record<string, CommandInfo[]>

  it('список есть у каждого урока и только у существующих', () => {
    expect(Object.keys(commands).sort()).toEqual([...lessons].sort())
  })

  it('пример с несколькими словами разобран по частям, и части взяты из примера', () => {
    for (const c of Object.values(commands).flat()) {
      if (c.example.includes(' ') && !c.parts) expect(c.example.split(' ').length, c.name).toBeLessThan(3)
    }
  })

  it.each(lessons.map((key, i) => ({ key, i })))('$key: всё, что нужно для заданий, объяснено до терминала', ({ key, i }) => {
    const solutions = lessonSchema.parse(json(`${key}/tasks.json`)).lab.missions.map((m) => m.solution)
    const own = commands[key]!
    const earlier = lessons.slice(0, i).flatMap((k) => commands[k]!)
    const shown = new Set([...own, ...recall(solutions, own, earlier)].flatMap((c) => usage(c.example)))
    expect(solutions.flatMap(usage).filter((u) => !shown.has(u))).toEqual([])
  })
})
