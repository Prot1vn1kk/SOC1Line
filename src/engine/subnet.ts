import { shuffled } from './shuffle'

export interface SubnetTask {
  ip: string
  prefix: number
  mask: string
  network: string
  broadcast: string
  hosts: number
  /** Размер блока адресов. */
  block: number
}

const toText = (n: number) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.')
export const toNumber = (ip: string): number | null => {
  const parts = ip.trim().replace(/,/g, '.').split('.')
  if (parts.length !== 4 || parts.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255)) return null
  return parts.reduce((s, p) => ((s << 8) | Number(p)) >>> 0, 0)
}

export function subnet(ip: string, prefix: number): SubnetTask {
  const n = toNumber(ip)
  if (n === null || prefix < 1 || prefix > 30) throw new Error(`Неверный адрес ${ip}/${prefix}`)
  const mask = (0xffffffff << (32 - prefix)) >>> 0
  const network = (n & mask) >>> 0
  const block = 2 ** (32 - prefix)
  return { ip, prefix, mask: toText(mask), network: toText(network), broadcast: toText(network + block - 1), hosts: block - 2, block }
}

/** Задача зависит только от seed, поэтому после перезагрузки она та же. */
export function makeSubnetTask(seed: string, prefixes: number[]): SubnetTask {
  const pick = (max: number, salt: string) => shuffled(max, `${seed}:${salt}`)[0]!
  const prefix = prefixes[pick(prefixes.length, 'p')]!
  const starts = [`192.168.${pick(200, 'a')}`, `10.${pick(200, 'b')}.${pick(200, 'c')}`, `172.${16 + pick(16, 'd')}.${pick(200, 'e')}`]
  let last = 1 + pick(254, 'h')
  let task = subnet(`${starts[pick(3, 's')]}.${last}`, prefix)
  // Адрес сети и широковещательный адрес узлу не выдают.
  while (task.ip === task.network || task.ip === task.broadcast) {
    last = (last % 253) + 1
    task = subnet(task.ip.replace(/\d+$/, String(last)), prefix)
  }
  return task
}
