import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lessonSchema, modulesSchema } from '../src/engine/schema'
import { sha256 } from '../src/engine/sha256'
import { cleanInput, complete, createShell, passed, prompt, run, type Scenario, type Shell } from '../src/engine/shell'
import { makeSubnetTask, subnet, toNumber } from '../src/engine/subnet'

const scenario: Scenario = {
  user: 'kali',
  host: 'kali',
  cwd: '/home/kali',
  files: { '/home/kali/a.txt': 'b 2\na 1\nb 2', '/home/kali/.secret': 'x', '/home/kali/docs/': '', '/etc/shadow': 'root:!' },
  access: { '/etc/shadow': '640 root shadow' },
  processes: [{ pid: 7, ppid: 1, user: 'kali', command: 'demo' }, { pid: 8, ppid: 1, user: 'root', command: 'rootd' }],
  commands: { 'ss -tulpn': 'порты', 'sudo id': 'uid=0(root)', 'ip a': 'inet 192.168.1.5', 'ip addr': '@ip a' },
}
const start = createShell(scenario)
const out = (line: string, shell = start) => run(shell, line).out
/** Выполняет строки по очереди и возвращает последнюю машину. */
const after = (...lines: string[]): Shell => lines.reduce((s, l) => run(s, l).shell, start)

describe('имитация терминала', () => {
  it('цепочка sort | uniq -c | sort -rn', () => {
    expect(out('sort a.txt | uniq -c | sort -rn')).toBe('      2 b 2\n      1 a 1')
    expect(out("cut -d ' ' -f 1 a.txt | sort -u")).toBe('a\nb')
  })
  it('grep с ключами', () => {
    expect(out('grep -A 1 a a.txt')).toBe('a 1\nb 2')
    expect(out('grep -rl b /home/kali')).toBe('/home/kali/a.txt')
    expect(out('grep -l нет a.txt')).toBe('')
    expect(out('grep -n -B 1 a a.txt')).toBe('1-b 2\n2:a 1')
    expect(out('grep -c b a.txt')).toBe('2')
    expect(out('grep -vn b a.txt')).toBe('2:a 1')
    expect(out('cat a.txt | grep -i A')).toBe('a 1')
  })
  it('переходы и приглашение', () => {
    expect(prompt(after('cd docs'))).toBe('kali@kali:~/docs$')
    expect(prompt(after('cd /etc'))).toBe('kali@kali:/etc$')
    expect(after('cd docs', 'cd ..').cwd).toBe('/home/kali')
    expect(run(start, 'cd нет').hint).toContain('Такой папки нет')
  })
  it('скрытые файлы видны только с -a', () => {
    expect(out('ls')).toBe('a.txt  docs')
    expect(out('ls -a')).toContain('.secret')
  })
  it('запись, дозапись, копия, перенос, удаление', () => {
    expect(out('cat n.txt', after('echo 1 > n.txt', 'echo 2 >> n.txt'))).toBe('1\n2')
    expect(Object.keys(after('cp a.txt docs/', 'mv a.txt b.txt').nodes)).toEqual(
      expect.arrayContaining(['/home/kali/docs/a.txt', '/home/kali/b.txt']),
    )
    expect(after('rm a.txt').nodes['/home/kali/a.txt']).toBeUndefined()
    expect(run(start, 'rm docs').err).toContain('Is a directory')
  })
  it('копия принадлежит тому, кто копирует', () => {
    expect(out('ls -l h', after('cp /etc/shadow h'))).toBe('')
    expect(after('sudo cp /etc/shadow h').nodes['/home/kali/h']!.owner).toBe('root')
    expect(after('touch /tmp/t', 'cp /tmp/t t2').nodes['/home/kali/t2']!.owner).toBe('kali')
  })
  it('команда с ошибкой не меняет исходную машину', () => {
    after('rm a.txt')
    expect(out('ls')).toContain('a.txt')
  })
  it('права: отказ, sudo, chmod, запись в чужую папку', () => {
    expect(run(start, 'cat /etc/shadow').err).toContain('Permission denied')
    expect(out('sudo cat /etc/shadow')).toBe('root:!')
    expect(out('ls -l a.txt', after('chmod 600 a.txt'))).toMatch(/^-rw------- /)
    expect(after('chmod u+x a.txt').nodes['/home/kali/a.txt']!.mode).toBe('744')
    expect(run(start, 'echo x > /etc/x').err).toContain('Permission denied')
  })
  it('чужой процесс без sudo не завершить', () => {
    expect(run(start, 'kill 8').err).toContain('not permitted')
    expect(after('sudo kill 8').processes).toHaveLength(1)
    expect(after('kill 7').processes).toHaveLength(1)
  })
  it('порядок букв в ключах не важен, синонимы работают', () => {
    expect(out('ss -lntup')).toBe('порты')
    expect(out('ip  addr | grep inet')).toBe('inet 192.168.1.5')
    expect(out('sudo id')).toBe('uid=0(root)')
  })
  it('кавычки с телефона исправляются', () => expect(cleanInput('grep “b” a.txt')).toBe('grep "b" a.txt'))
  it('подсказывает про раскладку, регистр и опечатку', () => {
    expect(run(start, 'ды').hint).toContain('набрать ls')
    expect(run(start, 'LS').hint).toContain('пишется ls')
    expect(run(start, 'ss -z').hint).toContain('ss -tulpn')
    expect(run(start, 'lls').hint).toContain('help')
  })
  it('незакрытая кавычка и пустая часть цепочки — ошибка, а не падение', () => {
    expect(run(start, "grep 'b a.txt").err).not.toBe('')
    expect(run(start, 'ls |').err).not.toBe('')
    expect(run(start, 'ls >').err).not.toBe('')
  })
  it('Tab дополняет команду и путь', () => {
    expect(complete(start, 'who')).toBe('whoami ')
    expect(complete(start, 'cat a')).toBe('cat a.txt ')
    expect(complete(start, 'cd d')).toBe('cd docs/')
    expect(complete(start, '')).toBeNull()
  })
})

describe('хеш, поиск и сравнение', () => {
  it('sha256sum совпадает с настоящим', () => {
    for (const text of ['', 'a', 'пароль', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(200)]) {
      expect(sha256(text)).toBe(createHash('sha256').update(text).digest('hex'))
    }
    expect(out('echo test | sha256sum')).toBe('f2ca1bb6c7e907d06dafe4687e579fce76b37e4e93b7605022da52e6ccc26fd2  -')
  })
  it('sha256sum -c замечает изменение', () => {
    const list = after('sha256sum a.txt > sums.txt')
    expect(out('sha256sum -c sums.txt', list)).toBe('a.txt: OK')
    expect(out('sha256sum -c sums.txt', run(list, 'echo 1 >> a.txt').shell)).toContain('a.txt: FAILED')
  })
  it('base64 туда и обратно', () => {
    expect(out('echo привет | base64')).toBe('0L/RgNC40LLQtdGCCg==')
    expect(out('echo 0L/RgNC40LLQtdGCCg== | base64 -d')).toBe('привет')
    expect(run(start, 'echo привет | base64 -d').err).toContain('invalid input')
  })
  it('find по имени, типу и правам', () => {
    expect(out("find /home/kali -name '*.txt'")).toBe('/home/kali/a.txt')
    expect(out('find . -type d')).toBe('.\n./docs')
    expect(out('find /etc -perm 640')).toBe('/etc/shadow')
  })
  it('diff', () => {
    const two = after('echo 1 > x', 'echo 2 >> x', 'echo 3 >> x', 'echo 1 > y', 'echo 9 >> y', 'echo 3 >> y', 'echo 4 >> y')
    expect(out('diff x y', two)).toBe('2c2\n< 2\n---\n> 9\n3a4\n> 4')
    expect(out('diff y x', two)).toBe('2c2\n< 9\n---\n> 2\n4d3\n< 4')
    expect(out('diff x x', two)).toBe('')
  })
  it('grep -o и cut -c', () => {
    expect(out("grep -oE '[0-9]+' a.txt")).toBe('2\n1\n2')
    expect(out('cut -c 1 a.txt')).toBe('b\na\nb')
    expect(out('cut -c 3- a.txt')).toBe('2\n1\n2')
  })
})

describe('подсети', () => {
  it('известные примеры', () => {
    expect(subnet('192.168.10.77', 26)).toMatchObject({ mask: '255.255.255.192', network: '192.168.10.64', broadcast: '192.168.10.127', hosts: 62 })
    expect(subnet('10.20.30.40', 16)).toMatchObject({ mask: '255.255.0.0', network: '10.20.0.0', broadcast: '10.20.255.255', hosts: 65534 })
    expect(subnet('172.16.5.200', 22)).toMatchObject({ network: '172.16.4.0', broadcast: '172.16.7.255' })
  })
  it('задача повторяется для того же seed, адрес устройства не служебный', () => {
    expect(makeSubnetTask('a', [24, 27])).toEqual(makeSubnetTask('a', [24, 27]))
    for (let i = 0; i < 300; i++) {
      const t = makeSubnetTask(`s${i}`, [16, 24, 25, 26, 27, 28, 29, 30])
      expect([t.network, t.broadcast]).not.toContain(t.ip)
      expect(subnet(t.ip, t.prefix)).toEqual(t)
    }
  })
  it('неверный ввод не считается адресом', () => {
    for (const bad of ['', '1.2.3', '1.2.3.256', '1.2.3.a']) expect(toNumber(bad)).toBeNull()
  })
})

const root = join(import.meta.dirname, '..', 'content')
const json = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf8'))
const lessons = modulesSchema.parse(json('modules.json')).flatMap((m) => m.lessons.map((l) => `${m.id}/${l.id}`))

describe('задания терминала', () => {
  it.each(lessons)('%s: каждое решение засчитывается, чужое — нет', (key) => {
    const { lab } = lessonSchema.parse(json(`${key}/tasks.json`))
    let shell = createShell(lab.scenario)
    let previous = 'echo'
    for (const m of lab.missions) {
      for (const line of [previous, 'echo', 'help']) expect(passed(m.check, line, run(shell, line)), `${m.id}: ${line}`).toBe(false)
      const r = run(shell, m.solution)
      expect(passed(m.check, m.solution, r), `${m.id}: ${r.err || r.out}`).toBe(true)
      shell = r.shell
      previous = m.solution
    }
    expect(lab.missions.some((m) => m.repeat)).toBe(true)
  })
})
