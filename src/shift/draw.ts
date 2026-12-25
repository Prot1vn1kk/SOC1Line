/** Пиксельная комната SOC. Всё рисуется кодом: 240×112 точек, картинок нет. */
export const WIDTH = 240
export const HEIGHT = 112

export type Light = 'day' | 'evening' | 'night'
export type Alarm = 'calm' | 'waiting' | 'high'
export type Person = 'Вера' | 'Лапина' | 'Громов' | 'Титов'
export interface SceneState {
  light: Light
  alarm: Alarm
  /** Время на настенных часах, «09:00». */
  time: string
  vera: boolean
}

type Ctx = CanvasRenderingContext2D
type Box = (x: number, y: number, w: number, h: number, color: string) => void

const box =
  (c: Ctx): Box =>
  (x, y, w, h, color) => {
    c.fillStyle = color
    c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h))
  }

/** Шахматный переход между двумя цветами, как в 16-битных играх. */
function dither(b: Box, x: number, y: number, w: number, h: number, color: string) {
  for (let i = 0; i < h; i++) for (let j = (i + y) % 2; j < w; j += 2) b(x + j, y + i, 1, 1, color)
}

const THEME = {
  day: { wall: ['#5d7391', '#526783', '#475a75', '#3d4e67'], floor: ['#4a4552', '#413d49'], sky: ['#6fb4e8', '#8fc8ef', '#b4dcf4', '#d9eef6'], city: ['#7f98b3', '#647d9a'], lit: '#647d9a', shade: 0 },
  evening: { wall: ['#574f71', '#4c4565', '#413c58', '#37334b'], floor: ['#3f3646', '#372f3d'], sky: ['#59407a', '#a8506f', '#e27f58', '#f6b865'], city: ['#4b3459', '#36274a'], lit: '#f6c56d', shade: 0.12 },
  night: { wall: ['#2f3a55', '#28324b', '#222b41', '#1c2437'], floor: ['#262635', '#20202d'], sky: ['#0b1026', '#101736', '#182146', '#212c56'], city: ['#0d1228', '#080c1d'], lit: '#f0c968', shade: 0.25 },
} as const

const FONT: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '001', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
  ':': ['0', '1', '0', '1', '0'],
}

function write(b: Box, text: string, x: number, y: number, color: string, scale = 1) {
  let at = x
  for (const ch of text) {
    const glyph = FONT[ch]
    if (!glyph) continue
    glyph.forEach((row, i) => [...row].forEach((v, j) => v === '1' && b(at + j * scale, y + i * scale, scale, scale, color)))
    at += (glyph[0]!.length + 1) * scale
  }
}

/** Суша на карте мира: каждая строка — точки через одну. */
const MAP = [
  '....###.....####..########....',
  '..#######....###.###########..',
  '..######....####.##########.#.',
  '...####......##..#########....',
  '....###.....####..####.###....',
  '.....##.....#####..##...##....',
  '......##....#####...#....#....',
  '......###....###..........##..',
  '......###....##..........###..',
  '......##.....#............#...',
  '......#.......................',
]

function glow(c: Ctx, x: number, y: number, r: number, color: string, power: number) {
  c.globalCompositeOperation = 'lighter'
  c.fillStyle = color
  for (let i = 4; i > 0; i--) {
    c.globalAlpha = power / 4
    const w = Math.round((r * i) / 4)
    // Ступеньки вместо плавного круга.
    for (let dy = -w; dy <= w; dy += 2) {
      const half = Math.round(Math.sqrt(w * w - dy * dy) / 2) * 2
      c.fillRect(x - half, y + dy, half * 2, 2)
    }
  }
  c.globalAlpha = 1
  c.globalCompositeOperation = 'source-over'
}

export function drawScene(c: Ctx, s: SceneState, t: number) {
  const b = box(c)
  const theme = THEME[s.light]
  const blink = Math.floor(t / 4) % 2 === 0

  // Стена
  theme.wall.forEach((color, i) => {
    b(0, i * 21, WIDTH, 21, color)
    if (i) dither(b, 0, i * 21 - 3, WIDTH, 3, color)
  })
  for (let x = 0; x < WIDTH; x += 40) b(x, 0, 1, 82, theme.wall[3])
  b(0, 81, WIDTH, 1, '#0f131c')
  b(0, 82, WIDTH, 3, theme.wall[3])

  // Пол плиткой в перспективе
  b(0, 85, WIDTH, 27, theme.floor[0])
  for (let i = 0; i < 4; i++) b(0, 86 + i * i * 2 + i * 2, WIDTH, 1, theme.floor[1])
  for (let i = -8; i <= 8; i++) for (let y = 85; y < 112; y++) b(120 + i * (12 + (y - 85) * 0.75), y, 1, 1, theme.floor[1])

  windowView(b, s.light, theme, t)
  cabinet(b, t)
  wallScreen(b, s, t, blink)
  clock(b, s, blink)
  rack(b, t)
  if (s.vera) vera(b, 183, 49, t)
  desk(b, t)
  player(b, 120, 58, t)

  if (theme.shade) {
    c.globalCompositeOperation = 'multiply'
    c.globalAlpha = theme.shade * 2
    b(0, 0, WIDTH, HEIGHT, s.light === 'night' ? '#6f7fb8' : '#c08f9c')
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }
  // Свет экранов
  const power = s.light === 'day' ? 0.05 : 0.12
  glow(c, 121, 34, 60, '#1f5f78', power)
  glow(c, 120, 66, 34, '#2d7f94', power)
  if (s.alarm !== 'calm') {
    const color = s.alarm === 'high' ? '#ff4030' : '#d98a20'
    const on = s.alarm === 'high' ? (Math.sin(t / 2) + 1) / 2 : 0.6
    glow(c, 121, 4, 26, color, 0.3 * on + 0.08)
    b(118, 2, 6, 4, on > 0.4 ? (s.alarm === 'high' ? '#ff6a58' : '#ffc45e') : '#7c2f2a')
    b(119, 2, 2, 1, '#fff1d8')
  }
}

function windowView(b: Box, light: Light, theme: (typeof THEME)[Light], t: number) {
  const [x, y, w, h] = [10, 10, 52, 40]
  b(x - 3, y - 3, w + 6, h + 6, '#1b2130')
  b(x - 2, y - 2, w + 4, h + 4, '#8a93a5')
  theme.sky.forEach((color, i) => {
    b(x, y + i * 10, w, 10, color)
    if (i) dither(b, x, y + i * 10 - 2, w, 2, color)
  })
  if (light === 'night') {
    for (const [i, [sx, sy]] of [[6, 4], [15, 9], [24, 3], [33, 12], [41, 6], [47, 15], [11, 16], [29, 18]].entries())
      b(x + sx!, y + sy!, 1, 1, (Math.floor(t / 5) + i) % 6 ? '#dfe6ff' : '#7f8ac0')
    b(x + 38, y + 4, 6, 6, '#f2eccb')
    b(x + 37, y + 5, 8, 4, '#f2eccb')
    b(x + 41, y + 4, 3, 4, '#d6cfa8')
  } else if (light === 'evening') {
    b(x + 20, y + 23, 12, 8, '#ffe39a')
    b(x + 18, y + 25, 16, 6, '#ffe39a')
    b(x + 22, y + 24, 6, 3, '#fff6cf')
  } else {
    const drift = Math.floor(t / 10) % 70
    for (const [cx, cy] of [[8, 6], [40, 12]] as const) {
      const at = ((cx + drift) % 66) - 12
      const clip = (px: number, py: number, pw: number, color: string) => {
        const from = Math.max(0, px)
        const to = Math.min(w, px + pw)
        if (to > from) b(x + from, y + py, to - from, 2, color)
      }
      clip(at + 3, cy, 7, '#ffffff')
      clip(at, cy + 2, 14, '#f3faff')
    }
  }
  const far = [12, 9, 15, 11, 18, 10, 14, 8, 13]
  far.forEach((ht, i) => b(x + i * 6, y + h - ht, Math.min(6, w - i * 6), ht, theme.city[0]))
  const near = [7, 13, 9, 5, 11, 8, 14]
  near.forEach((ht, i) => {
    const bx = x + i * 8
    const bw = Math.min(7, w - i * 8)
    b(bx, y + h - ht, bw, ht, theme.city[1])
    for (let wy = 2; wy < ht - 1; wy += 3) for (let wx = 1; wx < bw - 1; wx += 2) if ((i * 7 + wy * 3 + wx) % 4 === 0) b(bx + wx, y + h - ht + wy, 1, 1, theme.lit)
  })
  // Рама и подоконник
  b(x + w / 2 - 1, y, 2, h, '#8a93a5')
  b(x + w / 2, y, 1, h, '#626b7e')
  b(x - 5, y + h + 3, w + 10, 3, '#a7afbf')
  b(x - 5, y + h + 6, w + 10, 1, '#4f5768')
}

function cabinet(b: Box, t: number) {
  // Тумба с кофемашиной
  b(14, 64, 40, 21, '#5b4636')
  b(14, 64, 40, 2, '#83664c')
  b(15, 67, 18, 16, '#6b5340')
  b(35, 67, 18, 16, '#6b5340')
  b(30, 73, 2, 4, '#d3b27a')
  b(36, 73, 2, 4, '#d3b27a')
  b(14, 84, 40, 1, '#2c2019')
  b(19, 48, 15, 16, '#2b3040')
  b(19, 48, 15, 2, '#4c5468')
  b(19, 50, 1, 14, '#3a4153')
  b(22, 52, 9, 3, '#12151d')
  b(23, 53, 2, 1, '#7ccf9b')
  b(26, 53, 4, 1, '#f0b54a')
  b(22, 57, 9, 6, '#12151d')
  b(24, 59, 5, 4, '#ebe8e1')
  b(28, 60, 2, 2, '#c9c4b8')
  for (let i = 0; i < 3; i++) {
    const y = 58 - ((Math.floor(t / 2) + i * 3) % 9)
    b(26 + ((y + i) % 3 === 0 ? 1 : 0), y, 1, 1, '#9fb0c4')
  }
  // Цветок
  b(41, 56, 9, 8, '#b5613f')
  b(41, 56, 9, 2, '#d47d55')
  b(48, 58, 2, 6, '#8b4830')
  for (const [px, py, h] of [[45, 44, 12], [42, 48, 8], [48, 47, 9]] as const) b(px, py, 2, h, '#3f7d4f')
  for (const [px, py] of [[43, 43], [47, 42], [40, 47], [49, 46], [45, 40], [41, 51], [50, 50]] as const) {
    b(px, py, 3, 2, '#5da867')
    b(px, py, 1, 1, '#93d28c')
  }
}

function wallScreen(b: Box, s: SceneState, t: number, blink: boolean) {
  const [x, y, w, h] = [74, 8, 94, 42]
  b(x - 4, y - 3, w + 8, h + 7, '#0c0f16')
  b(x - 3, y - 2, w + 6, h + 5, '#3b4457')
  b(x - 3, y - 2, w + 6, 1, '#6d7890')
  b(x - 1, y - 1, w + 2, h + 2, '#0c0f16')
  b(x, y, w, h, '#0b1f2b')
  for (let i = 0; i < h; i += 2) b(x, y + i, w, 1, '#0d2431')

  // Карта
  MAP.forEach((row, i) => [...row].forEach((v, j) => v === '#' && b(x + 3 + j * 2, y + 4 + i * 2, 1, 1, '#3f94a3')))
  const dots = [[11, 6], [30, 5], [40, 7], [50, 4], [54, 18]] as const
  dots.forEach(([dx, dy], i) => {
    const hot = s.alarm === 'high' && i === 2
    if (hot && !blink) return
    b(x + 3 + dx, y + 4 + dy, 2, 2, hot ? '#ff6a58' : i % 2 ? '#f0b54a' : '#7ccf9b')
  })
  if (s.alarm === 'high') {
    const step = Math.floor(t / 2) % 10
    for (let i = 0; i < step; i++) b(x + 5 + 40 - i * 3, y + 12 - Math.sin((i / 9) * Math.PI) * 6, 1, 1, '#ff6a58')
  }

  // График
  b(x + 66, y + 3, 1, 20, '#24566a')
  b(x + 66, y + 23, 25, 1, '#24566a')
  for (let i = 0; i < 24; i++) {
    const at = i + Math.floor(t / 2)
    const wave = Math.sin(at * 0.7) * 3 + Math.sin(at * 0.31) * 4 + 8
    const v = Math.max(1, Math.min(18, wave + (s.alarm === 'high' && i > 15 ? 7 : 0)))
    b(x + 67 + i, y + 23 - v, 1, v, '#17495c')
    b(x + 67 + i, y + 23 - v, 1, 1, s.alarm === 'high' && i > 15 ? '#ff8d7c' : '#7fd6e2')
  }

  // Строки событий
  for (let i = 0; i < 4; i++) {
    const n = i + Math.floor(t / 6)
    const color = s.alarm === 'high' && i === 0 ? '#ff6a58' : i === 1 && s.alarm !== 'calm' ? '#f0b54a' : '#2f6f80'
    b(x + 3, y + 30 + i * 3, 2, 1, color)
    b(x + 7, y + 30 + i * 3, 12 + ((n * 7) % 11), 1, '#3f94a3')
    b(x + 34, y + 30 + i * 3, 8 + ((n * 5) % 17), 1, '#2f6f80')
    b(x + 62, y + 30 + i * 3, 14 + ((n * 11) % 13), 1, '#2f6f80')
  }
  if (s.alarm === 'high' && blink) {
    b(x, y, w, 1, '#ff6a58')
    b(x, y + h - 1, w, 1, '#ff6a58')
    b(x, y, 1, h, '#ff6a58')
    b(x + w - 1, y, 1, h, '#ff6a58')
  }
  b(x + 38, y + h + 4, 18, 2, '#2a3140')
}

function clock(b: Box, s: SceneState, blink: boolean) {
  b(178, 10, 26, 13, '#0c0f16')
  b(179, 11, 24, 11, '#1a1410')
  b(179, 11, 24, 1, '#2c221a')
  write(b, blink ? s.time : s.time.replace(':', ' '), 182, 14, '#f0b54a')
  if (blink) return
  // Без двоеточия цифры не должны сдвигаться.
  b(182, 14, 20, 5, '#1a1410')
  write(b, s.time.slice(0, 2), 182, 14, '#f0b54a')
  write(b, s.time.slice(3), 192, 14, '#f0b54a')
}

function rack(b: Box, t: number) {
  const [x, y] = [209, 26]
  b(x - 1, y - 1, 29, 60, '#0a0c12')
  b(x, y, 27, 58, '#272d3b')
  b(x, y, 27, 1, '#596178')
  b(x, y, 1, 58, '#3d4558')
  for (let i = 0; i < 9; i++) {
    const ry = y + 3 + i * 6
    b(x + 3, ry, 21, 5, '#151924')
    b(x + 3, ry, 21, 1, '#333b4e')
    for (let k = 0; k < 4; k++) b(x + 5 + k * 2, ry + 2, 1, 2, '#2b3243')
    const on = (Math.floor(t / 2) * (i + 3) + i * i) % 7
    b(x + 16, ry + 2, 1, 1, on > 1 ? '#7ccf9b' : '#2f5a42')
    b(x + 18, ry + 2, 1, 1, on % 3 ? '#7ccf9b' : '#2f5a42')
    b(x + 21, ry + 2, 1, 1, i === 4 && on > 3 ? '#f0b54a' : '#5a4a26')
  }
  b(x, 84, 27, 2, '#0a0c12')
}

function desk(b: Box, t: number) {
  // Мониторы ученика
  for (const [x, kind] of [[90, 0], [123, 1]] as const) {
    b(x - 1, 55, 29, 19, '#0a0c12')
    b(x, 56, 27, 17, '#2b3140')
    b(x, 56, 27, 1, '#566078')
    b(x + 1, 57, 25, 14, '#0c1a22')
    if (kind === 0) {
      for (let i = 0; i < 6; i++) {
        const n = i + Math.floor(t / 5)
        b(x + 3, 58 + i * 2, 4, 1, '#7ccf9b')
        b(x + 8, 58 + i * 2, 4 + ((n * 7) % 12), 1, '#a9c6cf')
      }
    } else {
      for (let i = 0; i < 5; i++) {
        b(x + 3, 59 + i * 2 + (i > 2 ? 1 : 0), 2, 1, ['#ff8d7c', '#f0b54a', '#f0b54a', '#7ccf9b', '#7ccf9b'][i]!)
        b(x + 7, 59 + i * 2 + (i > 2 ? 1 : 0), 15 - ((i * 5) % 7), 1, '#6fb0bf')
      }
    }
    b(x + 12, 73, 4, 3, '#1a1f2b')
  }
  // Столешница
  b(74, 76, 94, 5, '#8b6a4b')
  b(74, 76, 94, 1, '#b48d65')
  b(74, 80, 94, 1, '#5e4530')
  dither(b, 74, 78, 94, 2, '#7d5e42')
  b(74, 81, 94, 2, '#3b2b1f')
  b(78, 83, 4, 22, '#3f4658')
  b(78, 83, 1, 22, '#5f6880')
  b(160, 83, 4, 22, '#3f4658')
  b(160, 83, 1, 22, '#5f6880')
  // Кружка и бумаги
  b(82, 71, 5, 5, '#f0b54a')
  b(82, 71, 5, 1, '#ffd98d')
  b(87, 72, 1, 3, '#c98f2c')
  b(153, 74, 10, 2, '#ebe8e1')
  b(154, 73, 9, 1, '#cfcabd')
}

function player(b: Box, cx: number, y: number, t: number) {
  const bob = Math.floor(t / 6) % 2
  const left = Math.floor(t / 2) % 4 === 0 ? 1 : 0
  const right = Math.floor(t / 2) % 4 === 2 ? 1 : 0
  // Руки
  b(cx - 15, y + 18 + left, 6, 10, '#2f5d73')
  b(cx + 9, y + 18 + right, 6, 10, '#2f5d73')
  b(cx - 15, y + 16 + left, 5, 3, '#dba889')
  b(cx + 10, y + 16 + right, 5, 3, '#dba889')
  // Плечи
  b(cx - 11, y + 15 + bob, 22, 16, '#3c7690')
  b(cx - 13, y + 18 + bob, 26, 13, '#3c7690')
  b(cx - 9, y + 14 + bob, 18, 2, '#4d8fab')
  b(cx - 13, y + 18 + bob, 3, 12, '#2f5d73')
  b(cx + 10, y + 18 + bob, 3, 12, '#2f5d73')
  b(cx - 5, y + 15 + bob, 10, 4, '#2f5d73')
  // Шея и голова
  b(cx - 3, y + 11 + bob, 6, 4, '#c08d70')
  b(cx - 6, y + bob, 12, 12, '#3a2a24')
  b(cx - 7, y + 2 + bob, 14, 8, '#3a2a24')
  b(cx - 5, y - 1 + bob, 10, 2, '#4d3930')
  b(cx - 4, y + 1 + bob, 5, 2, '#6a5042')
  b(cx - 2, y + 4 + bob, 6, 1, '#4d3930')
  b(cx - 5, y + 11 + bob, 10, 1, '#2a1d19')
  // Наушники
  b(cx - 6, y - 2 + bob, 12, 1, '#12151d')
  b(cx - 8, y + bob, 1, 4, '#12151d')
  b(cx + 7, y + bob, 1, 4, '#12151d')
  b(cx - 9, y + 4 + bob, 3, 6, '#20242f')
  b(cx + 6, y + 4 + bob, 3, 6, '#20242f')
  b(cx - 9, y + 5 + bob, 1, 4, '#f0b54a')
  b(cx + 8, y + 5 + bob, 1, 4, '#f0b54a')
  // Кресло
  b(cx - 11, y + 24, 22, 21, '#0c0f16')
  b(cx - 10, y + 25, 20, 19, '#363d50')
  b(cx - 10, y + 25, 20, 1, '#616b86')
  b(cx - 8, y + 28, 16, 13, '#2b3142')
  for (let i = 0; i < 5; i++) b(cx - 7, y + 30 + i * 2, 14, 1, '#363d50')
  b(cx - 2, y + 45, 4, 5, '#12151d')
  b(cx - 9, y + 50, 18, 2, '#12151d')
  b(cx - 11, y + 52, 3, 2, '#2b3142')
  b(cx + 8, y + 52, 3, 2, '#2b3142')
}

function vera(b: Box, x: number, y: number, t: number) {
  const sip = Math.floor(t / 20) % 5 === 0
  const blink = Math.floor(t) % 26 === 0
  // Ноги и туфли
  b(x + 4, y + 29, 4, 18, '#23293a')
  b(x + 10, y + 29, 4, 18, '#23293a')
  b(x + 4, y + 29, 1, 18, '#343c52')
  b(x + 3, y + 47, 5, 2, '#0c0f16')
  b(x + 10, y + 47, 5, 2, '#0c0f16')
  // Пиджак
  b(x + 2, y + 14, 14, 16, '#7d3f4f')
  b(x + 1, y + 16, 2, 12, '#652f3e')
  b(x + 2, y + 14, 14, 1, '#a35a6b')
  b(x + 7, y + 14, 4, 9, '#ebe8e1')
  b(x + 8, y + 18, 2, 5, '#cfcabd')
  b(x + 9, y + 23, 1, 6, '#652f3e')
  b(x, y + 17, 3, 11, '#7d3f4f')
  b(x, y + 27, 3, 3, '#e2b394')
  // Голова
  b(x + 7, y + 11, 4, 4, '#c8957a')
  b(x + 4, y + 2, 10, 10, '#e2b394')
  b(x + 4, y + 10, 10, 2, '#cf9f82')
  b(x + 3, y, 12, 4, '#b0512f')
  b(x + 2, y + 2, 3, 11, '#b0512f')
  b(x + 13, y + 2, 3, 11, '#8f3f24')
  b(x + 5, y, 6, 1, '#d6754c')
  b(x + 6, y + 6, 2, blink ? 1 : 2, '#2a1d19')
  b(x + 10, y + 6, 2, blink ? 1 : 2, '#2a1d19')
  b(x + 7, y + 10, 4, 1, '#a04c44')
  // Рука с чашкой
  const cy = sip ? y + 10 : y + 19
  b(x + 14, y + 17, 3, 6, '#7d3f4f')
  b(x + 13, cy, 4, 3, '#e2b394')
  b(x + 12, cy - 3, 5, 5, '#ebe8e1')
  b(x + 12, cy - 3, 5, 1, '#6b4a34')
}

/* ---------- Портреты ---------- */

export const FACE = 32

const LOOKS: Record<Person, { back: string; skin: [string, string]; hair: [string, string, string]; top: [string, string]; long?: boolean; glasses?: boolean; beard?: boolean; cap?: boolean }> = {
  Вера: { back: '#2b4152', skin: ['#e8bc9d', '#cb977b'], hair: ['#b0512f', '#d6754c', '#823820'], top: ['#7d3f4f', '#a35a6b'], long: true },
  Лапина: { back: '#4a3a58', skin: ['#f0c9ab', '#d3a182'], hair: ['#d9ac55', '#f2d183', '#a87f35'], top: ['#4c8a72', '#6fb296'], long: true, glasses: true },
  Громов: { back: '#4b4230', skin: ['#dda883', '#b98260'], hair: ['#4d3930', '#6a5042', '#2f221c'], top: ['#c07a35', '#dfa05b'], beard: true, cap: true },
  Титов: { back: '#2d4a48', skin: ['#e0ae8c', '#be8767'], hair: ['#23262f', '#444a59', '#14161c'], top: ['#3f5f9a', '#6685c0'], glasses: true },
}

export function drawFace(c: Ctx, who: Person) {
  const b = box(c)
  const l = LOOKS[who]
  b(0, 0, FACE, FACE, l.back)
  dither(b, 0, 20, FACE, 12, '#14181d')
  if (l.long) {
    b(7, 7, 18, 18, l.hair[2])
    b(6, 10, 20, 13, l.hair[2])
  }
  // Плечи
  b(5, 26, 22, 6, l.top[0])
  b(3, 28, 26, 4, l.top[0])
  b(6, 26, 7, 1, l.top[1])
  b(13, 22, 6, 6, l.skin[1])
  b(12, 26, 8, 2, l.skin[1])
  // Лицо
  b(9, 8, 14, 14, l.skin[0])
  b(10, 22, 12, 2, l.skin[0])
  b(8, 13, 1, 4, l.skin[1])
  b(23, 13, 1, 4, l.skin[1])
  b(20, 10, 3, 12, l.skin[1])
  b(11, 23, 10, 1, l.skin[1])
  // Глаза, нос, рот
  for (const x of [12, 18]) {
    b(x, 12, 3, 1, l.hair[2])
    b(x, 14, 3, 2, '#f6f3ea')
    b(x + 1, 14, 2, 2, '#22283a')
  }
  b(16, 16, 1, 3, l.skin[1])
  b(14, 20, 5, 1, '#9c4a43')
  if (l.beard) {
    b(9, 18, 14, 5, l.hair[0])
    b(10, 23, 12, 2, l.hair[0])
    b(13, 20, 6, 1, '#c97a6c')
    b(10, 19, 4, 1, l.hair[1])
  }
  // Волосы
  b(8, 5, 16, 5, l.hair[0])
  b(9, 4, 13, 1, l.hair[0])
  b(8, 9, 3, 4, l.hair[0])
  b(21, 9, 3, 4, l.hair[2])
  b(10, 5, 8, 2, l.hair[1])
  if (l.long) {
    b(6, 9, 3, 14, l.hair[0])
    b(23, 9, 3, 14, l.hair[2])
    b(7, 11, 1, 8, l.hair[1])
  }
  if (l.cap) {
    b(8, 3, 16, 6, '#8d3b32')
    b(10, 3, 8, 1, '#b85a4c')
    b(6, 8, 20, 2, '#6d2b25')
  }
  if (l.glasses) {
    for (const x of [11, 17]) {
      b(x, 13, 5, 1, '#14181d')
      b(x, 16, 5, 1, '#14181d')
      b(x, 13, 1, 4, '#14181d')
      b(x + 4, 13, 1, 4, '#14181d')
      b(x + 1, 14, 1, 1, '#ffffff')
    }
    b(15, 14, 2, 1, '#14181d')
  }
}
