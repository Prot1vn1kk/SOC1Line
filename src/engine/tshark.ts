import { ShellError } from './shellError'

/** Пакет: имена полей как в Wireshark, значения — текст. */
export type Packet = Record<string, string>
type Test = (p: Packet) => boolean

/** Поля, которые в Wireshark смотрят сразу на обе стороны. */
const BOTH: Record<string, string[]> = {
  'ip.addr': ['ip.src', 'ip.dst'],
  'tcp.port': ['tcp.srcport', 'tcp.dstport'],
  'udp.port': ['udp.srcport', 'udp.dstport'],
}
const PROTOCOLS = ['eth', 'ip', 'arp', 'icmp', 'tcp', 'udp', 'dns', 'http', 'tls', 'ssh', 'smb2', 'frame']
const LEX = /\s*("(?:\\.|[^"\\])*"|&&|\|\||[=!<>]=|[()!<>]|[\w.:/-]+)/y

function compile(filter: string, known: Set<string>): Test {
  const tokens: string[] = []
  const fail = () => new ShellError(`tshark: "${filter}" is not a valid display filter`, 'Примеры: dns   ip.addr == 192.168.10.50   http.request && ip.dst == 203.0.113.80')
  LEX.lastIndex = 0
  while (filter.slice(LEX.lastIndex).trim()) {
    const m = LEX.exec(filter)
    if (!m) throw fail()
    tokens.push(m[1]!)
  }
  let i = 0
  const or = (): Test => {
    const list = [and()]
    while (tokens[i] === '||' || tokens[i] === 'or') (i++, list.push(and()))
    return (p) => list.some((f) => f(p))
  }
  const and = (): Test => {
    const list = [one()]
    while (tokens[i] === '&&' || tokens[i] === 'and') (i++, list.push(one()))
    return (p) => list.every((f) => f(p))
  }
  const one = (): Test => {
    const t = tokens[i++]
    if (t === '!' || t === 'not') {
      const f = one()
      return (p) => !f(p)
    }
    if (t === '(') {
      const f = or()
      if (tokens[i++] !== ')') throw fail()
      return f
    }
    if (!t || !/^[a-z]/.test(t)) throw fail()
    const fields = BOTH[t] ?? [t]
    if (!PROTOCOLS.includes(t) && !fields.some((f) => known.has(f))) {
      throw new ShellError(`tshark: "${t}" is not a valid protocol or protocol field.`, 'Такого поля в этой записи нет. Есть, например: ' + [...known].filter((k) => !k.startsWith('_')).slice(0, 12).join(', '))
    }
    const op = tokens[i]
    if (!op || !['==', '!=', '>', '<', '>=', '<=', 'contains', 'eq', 'ne'].includes(op)) {
      return (p) => (PROTOCOLS.includes(t) ? (p['frame.protocols'] ?? '').split(':').includes(t) : fields.some((f) => p[f] !== undefined))
    }
    i++
    const raw = tokens[i++]
    if (raw === undefined) throw fail()
    const want = raw.startsWith('"') ? raw.slice(1, -1) : raw
    const compare = (v: string) =>
      op === 'contains' ? v.includes(want) : op === '==' || op === 'eq' ? v === want : op === '>' ? Number(v) > Number(want) : op === '<' ? Number(v) < Number(want) : op === '>=' ? Number(v) >= Number(want) : Number(v) <= Number(want)
    // «Не равно» верно, только если не совпала ни одна сторона.
    if (op === '!=' || op === 'ne') return (p) => fields.some((f) => p[f] !== undefined) && fields.every((f) => p[f] !== want)
    return (p) => fields.some((f) => p[f] !== undefined && compare(p[f]))
  }
  const test = or()
  if (i < tokens.length) throw fail()
  return test
}

function conversations(packets: Packet[], kind: string): string {
  const port = kind === 'tcp' || kind === 'udp'
  const stats = new Map<string, { a: string; b: string; back: number[]; there: number[]; start: number; end: number }>()
  for (const p of packets) {
    if (!p['ip.src'] || (port && !p[`${kind}.srcport`])) continue
    const [a, b] = [p['ip.src'] + (port ? `:${p[`${kind}.srcport`]}` : ''), p['ip.dst'] + (port ? `:${p[`${kind}.dstport`]}` : '')]
    const s = stats.get(`${b} ${a}`) ?? stats.get(`${a} ${b}`) ?? { a, b, back: [0, 0], there: [0, 0], start: Number(p['frame.time_relative']), end: 0 }
    stats.set(`${s.a} ${s.b}`, s)
    const side = s.a === a ? s.there : s.back
    side[0]!++
    side[1]! += Number(p['frame.len'])
    s.end = Number(p['frame.time_relative'])
  }
  // Вид таблицы сверен с tshark 4.6.6.
  const size = (n: number) => (n < 10_000 ? `${n} bytes` : n < 10_000_000 ? `${Math.floor(n / 1000)} kB` : `${Math.floor(n / 1_000_000)} MB`)
  const cell = (x: number[]) => `${String(x[0]).padStart(5)} ${size(x[1]!).padEnd(11)}`
  const w = port ? 26 : 20
  const rows = [...stats.values()]
    .sort((x, y) => y.there[0]! + y.back[0]! - x.there[0]! - x.back[0]!)
    .map((s) => `${s.a.padEnd(w)} <-> ${s.b.padEnd(w)} ${cell(s.back)} ${cell(s.there)} ${cell([s.back[0]! + s.there[0]!, s.back[1]! + s.there[1]!])} ${s.start.toFixed(9).padStart(14)} ${(s.end - s.start).toFixed(4).padStart(12)}`)
  const line = '='.repeat(80)
  const gap = ' '.repeat(w * 2 + 6)
  return [
    line,
    `${kind === 'ip' ? 'IPv4' : kind.toUpperCase()} Conversations`,
    'Filter:<No Filter>',
    `${gap}|       <-        |       ->        |      Total      |    Relative    |   Duration   |`,
    `${gap}| Frames  Bytes   | Frames  Bytes   | Frames  Bytes   |      Start     |              |`,
    ...rows,
    line,
  ].join('\n')
}

export function tshark(args: string[], open: (raw: string) => Packet[]): string {
  let file = ''
  let filter = ''
  let table = false
  let quiet = false
  let stat = ''
  let count = Infinity
  const fields: string[] = []
  const rest = [...args]
  while (rest.length) {
    const a = rest.shift()!
    if (a === '-r') file = rest.shift() ?? ''
    else if (a === '-Y') filter = rest.shift() ?? ''
    else if (a === '-T') table = rest.shift() === 'fields'
    else if (a === '-e') fields.push(rest.shift() ?? '')
    else if (a === '-z') stat = rest.shift() ?? ''
    else if (a === '-c') count = Number(rest.shift())
    else if (a === '-q') quiet = true
    else if (a === '-n') continue
    else if (a === '-i') throw new ShellError('tshark: You don\'t have permission to capture on that device', 'Имитация читает только готовые записи: tshark -r файл. Живой захват — задание для настоящей Kali.')
    else if (!a.startsWith('-') && !filter) throw new ShellError(`tshark: unexpected argument: ${a}`, 'Фильтр пишут после -Y и берут в кавычки: tshark -r case.pcap -Y "ip.addr == 192.168.10.50"')
    else throw new ShellError(`tshark: invalid option -- '${a.replace(/^-+/, '')}'`, 'В имитации есть -r, -Y, -T fields, -e, -c, -q и -z conv,ip или conv,tcp.')
  }
  if (!file) throw new ShellError('tshark: no capture file', 'Укажите запись трафика: tshark -r case.pcap')
  const all = open(file).map((p, i): Packet => ({ 'frame.number': String(i + 1), ...p }))
  const known = new Set(all.flatMap((p) => Object.keys(p)))
  const packets = (filter ? all.filter(compile(filter, known)) : all).slice(0, count)
  if (stat) {
    const m = /^conv,(ip|tcp|udp)(?:,(.+))?$/.exec(stat)
    if (!m) throw new ShellError(`tshark: Invalid -z argument "${stat}"`, 'В имитации есть -z conv,ip   -z conv,tcp   -z conv,udp.')
    return conversations(m[2] ? packets.filter(compile(m[2], known)) : packets, m[1]!)
  }
  if (quiet) return ''
  if (table) {
    if (!fields.length) throw new ShellError('tshark: "-Tfields" was specified, but no fields were specified with "-e".', 'После -T fields перечислите поля: -e ip.src -e ip.dst')
    const bad = fields.find((f) => !known.has(f))
    if (bad) throw new ShellError(`tshark: Some fields aren't valid:\n\t${bad}`, 'Такого поля в записи нет. Проверьте имя.')
    return packets.map((p) => fields.map((f) => p[f] ?? '').join('\t')).join('\n')
  }
  if (fields.length) throw new ShellError('tshark: Output fields were specified with "-e", but "-Tek, -Tfields, -Tjson or -Tpdml" was not specified.', 'Перед -e нужно -T fields.')
  return packets
    .map((p) => `${p['frame.number']!.padStart(5)} ${Number(p['frame.time_relative']).toFixed(6).padStart(12)} ${p['ip.src']} → ${p['ip.dst']} ${p['_ws.col.protocol']} ${p['frame.len']} ${p['_ws.col.info']}`)
    .join('\n')
}
