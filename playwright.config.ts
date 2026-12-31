import { defineConfig } from '@playwright/test'

// SITE=https://… — проверить уже опубликованный сайт вместо локальной сборки.
const site = process.env.SITE

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  use: {
    baseURL: site ?? 'http://localhost:4173',
    // Берём уже установленный браузер, чтобы ничего не скачивать.
    channel: process.platform === 'win32' ? 'msedge' : 'chrome',
    viewport: { width: 360, height: 740 },
    hasTouch: true,
    isMobile: true,
    locale: 'ru-RU',
    // Файлы из прошлой сборки не должны подменять свежие. Работу без интернета проверяет offline.spec.ts.
    serviceWorkers: 'block',
  },
  webServer: site ? undefined : {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: false,
  },
})
