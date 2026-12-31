import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { defineConfig } from 'vitest/config'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** Собирает sw.js: в нём список всех файлов сайта, чтобы курс открывался без интернета. */
function offline(): Plugin {
  return {
    name: 'soc1line-offline',
    apply: 'build',
    generateBundle(_, bundle) {
      // Шрифты в старом формате .woff берут только браузеры, которые и так не поддерживают курс.
      const built = Object.keys(bundle).filter((f) => f.startsWith('assets/') && !f.endsWith('.woff'))
      const files = ['./', ...[...built, ...readdirSync('public')].sort().map((f) => `./${f}`)]
      const source = readFileSync('src/sw.js', 'utf8')
      const page = readFileSync('index.html', 'utf8')
      const version = createHash('sha256').update(files.join('\n') + source + page).digest('hex').slice(0, 12)
      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: source.replace('__FILES__', JSON.stringify(files)).replace('__VERSION__', JSON.stringify(version)),
      })
    },
  }
}

export default defineConfig({
  // Относительный путь: сайт работает под любым именем репозитория на GitHub Pages.
  base: './',
  plugins: [react(), offline()],
  test: { include: ['tests/*.test.ts'], environment: 'node' },
})
