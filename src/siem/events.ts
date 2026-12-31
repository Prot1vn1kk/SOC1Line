import type { SiemEvent } from '../engine/dql'
import { random } from '../engine/shuffle'

/**
 * Журналы для тренажёра SIEM. Обычный шум создаётся по правилам ниже, следы атаки добавляет каждое дело.
 * Имена полей взяты из Elastic Common Schema: https://www.elastic.co/docs/reference/ecs
 */
export const FIELDS: Record<string, string> = {
  '@timestamp': 'Время события',
  'event.module': 'Откуда запись: security — входы Windows, sysmon — программы, proxy — сайты, vpn — удалённый доступ',
  'event.code': 'Номер вида события',
  'event.outcome': 'Чем кончилось: success — удалось, failure — нет',
  'user.name': 'Учётная запись',
  'host.name': 'Компьютер, который сделал запись',
  'source.ip': 'Адрес, откуда пришло обращение',
  'destination.ip': 'Адрес, куда обращались',
  'destination.port': 'Порт, куда обращались',
  'winlog.event_data.LogonType': 'Тип входа: 2 — за самим компьютером, 3 — по сети',
  'winlog.event_data.ShareName': 'Общая папка, которую открыли',
  'vpn.assigned_ip': 'Внутренний адрес, который VPN выдал на время сеанса',
  'process.name': 'Программа',
  'process.parent.name': 'Кто запустил программу',
  'process.command_line': 'Командная строка целиком',
  'file.path': 'Файл, который создали',
  'registry.path': 'Раздел реестра, который изменили',
  'dns.question.name': 'Имя, которое спросили у DNS',
  'url.domain': 'Сайт',
  'http.request.method': 'Метод запроса: GET — получить, POST — отправить',
  'http.response.status_code': 'Код ответа сайта',
  'source.bytes': 'Сколько байт отправлено наружу',
  message: 'Запись обычным текстом',
}

export const PEOPLE = [
  { user: 'gromov', host: 'sklad-02', ip: '192.168.10.52' },
  { user: 'panin', host: 'sklad-03', ip: '192.168.10.53' },
  { user: 'lapina', host: 'sales-04', ip: '192.168.10.44' },
  { user: 'zueva', host: 'sales-05', ip: '192.168.10.45' },
  { user: 'kirillov', host: 'sales-06', ip: '192.168.10.46' },
  { user: 'orlova', host: 'buh-03', ip: '192.168.10.25' },
  { user: 'mironova', host: 'buh-04', ip: '192.168.10.26' },
  { user: 'sedova', host: 'hr-01', ip: '192.168.10.61' },
  { user: 'titov', host: 'it-01', ip: '192.168.10.11' },
]
export type Person = (typeof PEOPLE)[number]
export const person = (user: string) => PEOPLE.find((p) => p.user === user)!

/** «2026-12-21» и секунды от полуночи → время в журнале. Секунд может быть больше суток. */
export function stamp(day: string, seconds: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + Math.round(seconds) * 1000).toISOString().slice(0, 19)
}

/** «09:12» или «09:12:30» → секунды от полуночи. */
export function clock(time: string): number {
  const [h = 0, m = 0, s = 0] = time.split(':').map(Number)
  return h * 3600 + m * 60 + s
}

export function logon(time: string, ok: boolean, user: string, host: string, ip: string, type: 2 | 3): SiemEvent {
  return {
    '@timestamp': time,
    'event.module': 'security',
    'event.code': ok ? '4624' : '4625',
    'event.outcome': ok ? 'success' : 'failure',
    'user.name': user,
    'host.name': host,
    'source.ip': ip,
    'winlog.event_data.LogonType': String(type),
    message: `${ok ? 'An account was successfully logged on' : 'An account failed to log on'}. Account Name: ${user}. Source Network Address: ${ip}`,
  }
}

export function vpn(time: string, ok: boolean, user: string, ip: string, assigned?: string): SiemEvent {
  return {
    '@timestamp': time,
    'event.module': 'vpn',
    'event.outcome': ok ? 'success' : 'failure',
    'user.name': user,
    'host.name': 'vpn-01',
    'source.ip': ip,
    ...(assigned && { 'vpn.assigned_ip': assigned }),
    message: ok ? `VPN login succeeded: ${user} from ${ip}, assigned ${assigned}` : `VPN login failed: ${user} from ${ip}`,
  }
}

export function proxy(time: string, who: { user: string; ip: string }, domain: string, method: 'GET' | 'POST', bytes: number): SiemEvent {
  return {
    '@timestamp': time,
    'event.module': 'proxy',
    'user.name': who.user,
    'host.name': 'proxy-01',
    'source.ip': who.ip,
    'url.domain': domain,
    'http.request.method': method,
    'http.response.status_code': 200,
    'source.bytes': bytes,
    message: `${method} https://${domain} 200`,
  }
}

const sysmon = (time: string, code: string, who: { user: string; host: string }, extra: SiemEvent, message: string): SiemEvent => ({
  '@timestamp': time,
  'event.module': 'sysmon',
  'event.code': code,
  'user.name': who.user,
  'host.name': who.host,
  ...extra,
  message,
})

type Machine = { user: string; host: string }

export const started = (time: string, who: Machine, name: string, parent: string, line = name) =>
  sysmon(time, '1', who, { 'process.name': name, 'process.parent.name': parent, 'process.command_line': line }, `Process Create: ${name}`)

export const connected = (time: string, who: Machine, name: string, ip: string, port = 443) =>
  sysmon(time, '3', who, { 'process.name': name, 'destination.ip': ip, 'destination.port': port }, `Network connection detected: ${name} to ${ip}:${port}`)

export const fileCreated = (time: string, who: Machine, name: string, path: string) =>
  sysmon(time, '11', who, { 'process.name': name, 'file.path': path }, `File created: ${path}`)

export const registrySet = (time: string, who: Machine, name: string, path: string) =>
  sysmon(time, '13', who, { 'process.name': name, 'registry.path': path }, `Registry value set: ${path}`)

export const dnsQuery = (time: string, who: Machine, name: string, domain: string) =>
  sysmon(time, '22', who, { 'process.name': name, 'dns.question.name': domain }, `Dns query: ${domain}`)

export const shareOpened = (time: string, user: string, host: string, ip: string, share: string): SiemEvent => ({
  '@timestamp': time,
  'event.module': 'security',
  'event.code': '5140',
  'user.name': user,
  'host.name': host,
  'source.ip': ip,
  'winlog.event_data.ShareName': share,
  message: `A network share object was accessed. Account Name: ${user}. Share Name: ${share}`,
})

/** Доли посещений сайтов: внутренняя почта всегда впереди. */
const SITES: [string, number][] = [
  ['mail.corp.example', 0.4],
  ['news.example', 0.15],
  ['supplier.example', 0.15],
  ['bank.example', 0.12],
  ['maps.example', 0.1],
  ['weather.example', 0.08],
]
const APPS = ['outlook.exe', 'chrome.exe', 'excel.exe', 'winword.exe']

/** Обычная работа офиса между двумя моментами: входы, общие папки, сайты, программы. */
export function office(seed: string, day: string, from: string, to: string, per: { sites: number; shares: number; apps: number }, people = PEOPLE): SiemEvent[] {
  const next = random(seed)
  const [a, b] = [clock(from), clock(to)]
  const moment = () => stamp(day, a + next() * (b - a - 1))
  const site = () => {
    let r = next()
    return (SITES.find(([, share]) => (r -= share) < 0) ?? SITES[0]!)[0]
  }
  return people.flatMap((who) => [
    ...Array.from({ length: per.sites }, () => {
      const post = next() < 0.2
      return proxy(moment(), who, site(), post ? 'POST' : 'GET', Math.round(post ? 2_000 + next() * 90_000 : 400 + next() * 1_800))
    }),
    ...Array.from({ length: per.shares }, () => logon(moment(), true, who.user, 'srv-files', who.ip, 3)),
    ...Array.from({ length: per.apps }, () => started(moment(), who, APPS[Math.floor(next() * APPS.length)]!, 'explorer.exe')),
  ])
}

/** Повторяет событие через равные промежутки с небольшим разбросом. */
export function every(day: string, from: string, minutes: number, times: number, make: (time: string) => SiemEvent, jitter = 0, seed = from): SiemEvent[] {
  const next = random(seed)
  return Array.from({ length: times }, (_, i) => make(stamp(day, clock(from) + i * minutes * 60 + next() * jitter)))
}

export const inOrder = (events: SiemEvent[]) => events.sort((a, b) => String(a['@timestamp']).localeCompare(String(b['@timestamp'])))
