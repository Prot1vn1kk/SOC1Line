import { describe, expect, it } from 'vitest'
import { moduleOpen, emptyProgress } from '../src/engine/progress'
import { createShell, run, type Shell } from '../src/engine/shell'

const LOG = 'Failed lapina 203.0.113.9\nFailed gromov 203.0.113.9\nAccepted titov 192.168.10.5'
const start = () =>
  createShell({
    user: 'kali',
    host: 'kali',
    cwd: '/home/kali',
    files: {
      '/home/kali/auth.log': LOG,
      '/home/kali/ips.txt': '203.0.113.9\n192.0.2.4',
      '/home/kali/size.csv': 'host,bytes\nws-1,120\nws-2,5000\nws-3,80',
      '/home/kali/check.sh': '#!/bin/bash\n# Проверяет адрес\nn=$(grep -c "$1" auth.log)\nif [ "$n" -gt 1 ]; then\n  echo "$1: $n, проверить"\nelse\n  echo "$1: $n"\nfi',
      '/home/kali/events.json': '{"id":4625,"user":"lapina","ip":"203.0.113.9"}\n{"id":4624,"user":"lapina","ip":"203.0.113.9"}\n{"id":4624,"user":"titov","ip":null}',
      '/home/kali/c.pcap': 'pcap',
      '/home/kali/work/README.md': '# Разборы',
      '/home/kali/work/.env': 'KEY=1',
    },
    captures: {
      '/home/kali/c.pcap': [
        { 'frame.time_relative': '0', 'frame.len': '74', 'frame.protocols': 'eth:ethertype:ip:udp:dns', 'ip.src': '192.168.10.50', 'ip.dst': '192.168.10.1', 'dns.qry.name': 'tea.example', '_ws.col.protocol': 'DNS', '_ws.col.info': 'Standard query' },
        { 'frame.time_relative': '1.5', 'frame.len': '500', 'frame.protocols': 'eth:ethertype:ip:tcp:http', 'ip.src': '192.168.10.50', 'ip.dst': '203.0.113.80', 'tcp.dstport': '80', 'http.request.method': 'GET', '_ws.col.protocol': 'HTTP', '_ws.col.info': 'GET /' },
        { 'frame.time_relative': '2', 'frame.len': '1500', 'frame.protocols': 'eth:ethertype:ip:tcp:http', 'ip.src': '203.0.113.80', 'ip.dst': '192.168.10.50', 'tcp.srcport': '80', '_ws.col.protocol': 'HTTP', '_ws.col.info': '200 OK' },
      ],
    },
    remotes: { 'https://git.example/notes.git': { files: { 'README.md': 'Заметки' }, message: 'Начало', author: 'Vera <vera@tea.example>' } },
  })

function session(...commands: string[]) {
  let shell: Shell = start()
  let last = run(shell, 'pwd')
  for (const c of commands) {
    last = run(shell, c)
    shell = last.shell
  }
  return last
}
const out = (...c: string[]) => {
  const r = session(...c)
  expect(r.err).toBe('')
  return r.out
}

describe('bash', () => {
  it('переменные и подстановка команд', () => {
    expect(out('ip=203.0.113.9', 'grep -c "$ip" auth.log')).toBe('2')
    expect(out("n=$(grep -c Failed auth.log); echo \"Ошибок: $n\"; echo '$n'")).toBe('Ошибок: 2\n$n')
    expect(out('echo $HOME ${USER}1')).toBe('/home/kali kali1')
  })
  it('цикл и условие', () => {
    expect(out('for ip in $(cat ips.txt); do echo "$ip $(grep -c $ip auth.log)"; done')).toBe('203.0.113.9 2\n192.0.2.4 0')
    expect(out('if grep -q root auth.log; then echo да; else echo нет; fi')).toBe('нет')
    expect(out('for a in 1 2; do for b in x y; do if [ $b = x ]; then echo $a$b; fi; done; done')).toBe('1x\n2x')
    expect(out('grep -q Failed auth.log && echo есть || echo нет')).toBe('есть')
    expect(out('grep -q root auth.log && echo есть || echo нет')).toBe('нет')
    expect(session('for x in a b; do echo $x').hint).toContain('done')
  })
  it('скрипт запускается только с правом x', () => {
    expect(session('./check.sh 203.0.113.9').hint).toContain('chmod +x check.sh')
    expect(out('chmod +x check.sh', './check.sh 203.0.113.9')).toBe('203.0.113.9: 2, проверить')
    expect(out('bash check.sh 192.168.10.5')).toBe('192.168.10.5: 1')
    expect(out("echo 'grep -c $1 auth.log' > b.sh; bash b.sh Failed")).toBe('2')
  })
  it('кавычки в шаблонах не ломаются', () => {
    expect(out(`grep -oE "[a-z]+ [0-9.]+$" auth.log | head -1`)).toBe('lapina 203.0.113.9')
    expect(out('cat auth.log 2>/dev/null | wc -l')).toBe('3')
  })
})

it('grep -r обходит папку', () => {
  expect(out('grep -rn KEY work')).toBe('work/.env:1:KEY=1')
})

describe('awk и jq', () => {
  it('awk: столбцы, условие, сумма', () => {
    expect(out("awk '{print $2, $NF}' auth.log")).toBe('lapina 203.0.113.9\ngromov 203.0.113.9\ntitov 192.168.10.5')
    expect(out("awk -F, '$2 > 100 {print $1}' size.csv")).toBe('host\nws-1\nws-2')
    expect(out("awk -F, 'NR > 1 && $2 > 100 {print $1}' size.csv")).toBe('ws-1\nws-2')
    expect(out("awk -F, 'NR > 1 {s += $2} END {print \"Всего\", s}' size.csv")).toBe('Всего 5200')
    expect(out("awk '/Failed/ {n++} END {print n}' auth.log")).toBe('2')
    expect(out("awk '$1 == \"Accepted\"' auth.log")).toBe('Accepted titov 192.168.10.5')
    expect(session("awk '{print $1' auth.log").err).toContain('syntax error')
  })
  it('jq: поле, отбор, таблица', () => {
    expect(out("jq -r '.user' events.json | sort -u")).toBe('lapina\ntitov')
    expect(out(`jq -c 'select(.id == 4624 and .ip != null)' events.json`)).toBe('{"id":4624,"user":"lapina","ip":"203.0.113.9"}')
    expect(out(`jq -r 'select(.id == 4625) | [.user, .ip] | @tsv' events.json`)).toBe('lapina\t203.0.113.9')
    expect(out(`jq -c '{user, n: .id}' events.json | head -1`)).toBe('{"user":"lapina","n":4625}')
    expect(out(`jq -r 'select(.ip != null and (.ip | contains("203"))) | .id' events.json`)).toBe('4625\n4624')
    expect(session('jq .user auth.log').hint).toContain('не JSON')
  })
})

describe('tshark и date', () => {
  it('фильтры, поля и беседы', () => {
    expect(out('tshark -r c.pcap -Y dns')).toBe('    1     0.000000 192.168.10.50 → 192.168.10.1 DNS 74 Standard query')
    expect(out('tshark -r c.pcap -Y "ip.addr == 203.0.113.80 && !(http.request.method == GET)" -T fields -e frame.number -e ip.src')).toBe('3\t203.0.113.80')
    expect(out('tshark -r c.pcap -Y "tcp.port == 80 and frame.len > 1000" -T fields -e frame.len')).toBe('1500')
    expect(out('tshark -r c.pcap -Y "dns || http.request.method"').split('\n')).toHaveLength(2)
    expect(out('tshark -r c.pcap -q -z conv,ip')).toMatch(/192\.168\.10\.50 +<-> 203\.0\.113\.80 +1 1500 bytes +1 500 bytes +2 2000 bytes +1\.500000000 +0\.5000/)
    expect(session('tshark -r c.pcap -Y dns.name').hint).toContain('dns.qry.name')
    expect(session('tshark -r c.pcap -Y "dns &&"').err).toContain('not a valid display filter')
    expect(session('tshark -r auth.log').hint).toContain('.pcap')
  })
  it('время переводится в UTC', () => {
    expect(out('date -u -d "2026-12-22T09:13:03+03:00" +%FT%TZ')).toBe('2026-12-22T06:13:03Z')
    expect(out('date -d 2026-12-22T21:30:00Z')).toBe('Wed Dec 23 00:30:00 MSK 2026')
    expect(out("echo a,b,c | cut -d, -f2-")).toBe('b,c')
  })
})

describe('git', () => {
  const me = ['git config --global user.name Kali', 'git config --global user.email kali@lab.example']
  it('первый коммит, правка, история', () => {
    expect(session('cd work', 'git status').err).toContain('not a git repository')
    expect(session('cd work', 'git init', 'git add README.md', 'git commit -m Начало').err).toContain('Author identity unknown')
    const first = ['cd work', ...me, 'git init', 'echo .env > .gitignore', 'git add .', 'git commit -m "Первый разбор"']
    expect(out(...first)).toMatch(/^\[main \(root-commit\) [0-9a-f]{7}\] Первый разбор\n 2 files changed$/)
    expect(out(...first, 'git status')).toContain('working tree clean')
    expect(session(...first, 'git add .env').err).toContain('ignored')
    expect(out(...first, 'echo "Новая строка" >> README.md', 'git diff')).toContain('+Новая строка')
    expect(out(...first, 'echo x >> README.md', 'git restore README.md', 'cat README.md')).toBe('# Разборы')
    expect(out(...first, 'echo x >> README.md', 'git commit -am Правка', 'git log --oneline')).toMatch(/^\w{7} Правка\n\w{7} Первый разбор$/)
  })
  it('удалённый секрет остаётся в истории', () => {
    const r = ['cd work', ...me, 'git init', 'git add -A', 'git commit -m a', 'git rm .env', 'git commit -m b']
    expect(out(...r, 'grep -r KEY . || echo нет')).toBe('нет')
    expect(out(...r, 'git log -p | grep KEY')).toBe('-KEY=1\n+KEY=1')
  })
  it('ветка, слияние, отправка', () => {
    const base = [...me, 'git clone https://git.example/notes.git', 'cd notes']
    expect(out(...base, 'git log --oneline')).toMatch(/Начало$/)
    const branch = [...base, 'git switch -c fix', 'echo 1 > a.md', 'git add a.md', 'git commit -m Разбор', 'git switch main']
    expect(out(...branch, 'ls')).toBe('README.md')
    expect(out(...branch, 'git merge fix', 'ls')).toBe('a.md  README.md')
    expect(out(...branch, 'git merge fix', 'git status')).toContain('ahead of')
    expect(out(...branch, 'git merge fix', 'git push', 'git status')).toContain('up to date')
    expect(session('cd work', ...me, 'git init', 'git add README.md', 'git commit -m a', 'git push').hint).toContain('git remote add')
  })
})

it('модуль без своих уроков не закрывает следующий', () => {
  const p = { ...emptyProgress(), tests: { '08-git': { pass: 1, draft: {}, finished: true, best: 1, skipped: false } } }
  expect(moduleOpen(p, ['07-investigations', '08-git', '10-next'], '10-next')).toBe(true)
  expect(moduleOpen(emptyProgress(), ['08-git', '10-next'], '10-next')).toBe(false)
})
