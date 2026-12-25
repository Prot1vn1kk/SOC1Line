import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Относительный путь: сайт работает под любым именем репозитория на GitHub Pages.
  base: './',
  plugins: [react()],
  test: { include: ['tests/*.test.ts'], environment: 'node' },
})
