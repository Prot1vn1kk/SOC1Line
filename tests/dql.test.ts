import { describe, expect, it } from 'vitest'
import { DqlError, parseQuery, similarField, type SiemEvent } from '../src/engine/dql'

const events: SiemEvent[] = [
  { '@timestamp': '2026-12-21T09:00:00', 'event.code': '4625', 'user.name': 'gromov', 'host.name': 'sklad-02', 'source.ip': '192.168.10.52', message: 'An account failed to log on.' },
  { '@timestamp': '2026-12-21T09:05:00', 'event.code': '4624', 'user.name': 'gromov', 'host.name': 'sklad-02', 'source.ip': '192.168.10.52', message: 'An account was successfully logged on.' },
  { '@timestamp': '2026-12-21T10:00:00', 'event.code': '4624', 'user.name': 'lapina', 'host.name': 'sales-04', 'source.ip': '203.0.113.7', message: 'An account was successfully logged on.' },
  { '@timestamp': '2026-12-21T11:00:00', 'event.code': '1', 'user.name': 'titov', 'host.name': 'it-01', 'process.name': 'powershell.exe', 'process.command_line': 'powershell.exe -enc AAAA', 'process.executable': 'C:\\Windows\\powershell.exe', message: 'Process Create' },
  { '@timestamp': '2026-12-21T12:00:00', 'event.module': 'proxy', 'user.name': 'lapina', 'source.bytes': 900, 'url.domain': 'news.example', message: 'GET news.example' },
]
const run = (q: string) => events.flatMap((e, i) => (parseQuery(q).test(e) ? [i] : []))

describe('язык запросов DQL', () => {
  it.each<[string, number[]]>([
    ['', [0, 1, 2, 3, 4]],
    ['*', [0, 1, 2, 3, 4]],
    ['event.code: 4624', [1, 2]],
    ['event.code:4624', [1, 2]],
    ['event.code: "4624"', [1, 2]],
    ['event.code: 4624 and user.name: gromov', [1]],
    ['event.code: 4624 AND user.name: GROMOV', [1]],
    ['event.code: (4624 or 4625) and user.name: gromov', [0, 1]],
    ['event.code: (4624 4625)', [0, 1, 2]],
    ['not event.code: 4624', [0, 3, 4]],
    ['event.code: 4624 and not user.name: gromov', [2]],
    // and связывает сильнее, чем or
    ['user.name: titov or event.code: 4624 and user.name: lapina', [2, 3]],
    ['(user.name: titov or event.code: 4624) and user.name: lapina', [2]],
    ['host.name: s*', [0, 1, 2]],
    ['process.command_line: *enc*', [3]],
    // В кавычках звёздочка — обычный символ
    ['process.command_line: "*enc*"', []],
    ['process.command_line: enc', []],
    ['process.name: *', [3]],
    ['not process.name: *', [0, 1, 2, 4]],
    ['source.ip: "192.168.10.0/24"', [0, 1]],
    ['source.ip: 192.168.10.0/24', [0, 1]],
    ['source.bytes > 500', [4]],
    ['source.bytes >= 900 and source.bytes <= 900', [4]],
    ['@timestamp >= "2026-12-21T09:05" and @timestamp < "2026-12-21T11:00"', [1, 2]],
    // Без поля: слова через or, фраза в кавычках целиком
    ['failed', [0]],
    ['failed lapina', [0, 2, 4]],
    ['"failed to log on"', [0]],
    ['message: "successfully logged"', [1, 2]],
    ['process.executable: "C:\\\\Windows\\\\powershell.exe"', [3]],
    ['nothing.here: 1', []],
  ])('%s', (q, expected) => expect(run(q)).toEqual(expected))

  it.each([
    ['event.code: 4624 user.name: gromov', 'and или or'],
    ['event.code = 4624', 'двоеточие'],
    ['event.code=4624', 'двоеточие'],
    ['event.code:', 'нужно значение'],
    ['event.code: and user.name: a', 'нужно значение'],
    ['event.code: 4624 and', 'оборван'],
    ['and event.code: 4624', 'не хватает условия'],
    ['(event.code: 4624', 'закрывающей скобки'],
    ['event.code: (4624 or 4625', 'закрывающей скобки'],
    ['event.code: 4624)', 'Лишняя'],
    ['user.name: "gromov', 'кавычки'],
    ['source.ip: 192.168.*', 'звёздочка не работает'],
    ['source.bytes > много', 'нужно число'],
    ['@timestamp > 09:00', 'Время пишут'],
    ['process.executable: C:\\Windows', 'в кавычки'],
    [': gromov', 'имя поля'],
  ])('ошибка объясняется: %s', (q, text) => {
    expect(() => parseQuery(q)).toThrow(DqlError)
    expect(() => parseQuery(q)).toThrow(text)
  })

  it('подсказывает похожее поле', () => {
    const known = ['user.name', 'source.ip', 'event.code', 'host.name']
    expect(similarField('username', known)).toBe('user.name')
    expect(similarField('ip', known)).toBe('source.ip')
    expect(similarField('event.cod', known)).toBe('event.code')
    expect(similarField('xyz', known)).toBeNull()
  })
})
