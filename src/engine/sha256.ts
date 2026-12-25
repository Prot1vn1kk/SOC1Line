/** SHA-256 по FIPS 180-4. Своя реализация нужна потому, что в браузере crypto.subtle работает только асинхронно. */
const primes = (n: number) => {
  const list: number[] = []
  for (let x = 2; list.length < n; x++) if (list.every((p) => x % p)) list.push(x)
  return list
}
/** Первые 32 бита дробной части. */
const fraction = (x: number) => ((x - Math.floor(x)) * 2 ** 32) | 0
const K = primes(64).map((p) => fraction(Math.cbrt(p)))
const START = primes(8).map((p) => fraction(Math.sqrt(p)))
const turn = (x: number, n: number) => (x >>> n) | (x << (32 - n))

export function sha256(text: string): string {
  const data = new TextEncoder().encode(text)
  const blocks = new DataView(new ArrayBuffer(Math.ceil((data.length + 9) / 64) * 64))
  data.forEach((b, i) => blocks.setUint8(i, b))
  blocks.setUint8(data.length, 0x80)
  blocks.setUint32(blocks.byteLength - 4, data.length * 8)
  const h = [...START]
  const w = new Int32Array(64)
  for (let at = 0; at < blocks.byteLength; at += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) w[i] = blocks.getInt32(at + i * 4)
      else {
        const x = w[i - 15]!
        const y = w[i - 2]!
        w[i] = w[i - 16]! + (turn(x, 7) ^ turn(x, 18) ^ (x >>> 3)) + w[i - 7]! + (turn(y, 17) ^ turn(y, 19) ^ (y >>> 10))
      }
    }
    let [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, z = 0] = h
    for (let i = 0; i < 64; i++) {
      const t1 = (z + (turn(e, 6) ^ turn(e, 11) ^ turn(e, 25)) + ((e & f) ^ (~e & g)) + K[i]! + w[i]!) | 0
      const t2 = ((turn(a, 2) ^ turn(a, 13) ^ turn(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0
      ;[z, g, f, e, d, c, b, a] = [g, f, e, (d + t1) | 0, c, b, a, (t1 + t2) | 0]
    }
    ;[a, b, c, d, e, f, g, z].forEach((v, i) => (h[i] = (h[i]! + v) | 0))
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('')
}
