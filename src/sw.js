// Работа без интернета. Список файлов и версию подставляет сборка (vite.config.ts).
const FILES = __FILES__
const PREFIX = 'soc1line-'
const CACHE = PREFIX + __VERSION__
const PARALLEL = 6
const WAIT = 4000
// Сервер может пометить ответ «Vary: Origin», и тогда кеш не узнаёт файл в запросе модуля. Содержимое от этого не зависит.
const ANY = { ignoreVary: true }

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      const queue = [...FILES]
      const work = async () => {
        for (let file = queue.shift(); file; file = queue.shift()) {
          // В имени файла из assets есть отпечаток содержимого: если он уже скачан прошлой версией, берём оттуда.
          const ready = file.startsWith('./assets/') && (await caches.match(file, ANY))
          if (ready) await cache.put(file, ready)
          else await cache.add(new Request(file, { cache: 'reload' }))
        }
      }
      await Promise.all(Array.from({ length: PARALLEL }, work))
      await self.skipWaiting()
    })(),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Прошлую версию оставляем: в соседней вкладке она ещё может быть открыта.
      const own = (await caches.keys()).filter((k) => k.startsWith(PREFIX) && k !== CACHE)
      await Promise.all(own.slice(0, -1).map((k) => caches.delete(k)))
      await self.clients.claim()
    })(),
  )
})

async function page(request) {
  const saved = async () => (await caches.open(CACHE)).match('./', ANY)
  try {
    // Сначала сеть, чтобы новая версия курса открывалась сразу. Плохая связь — не ждём дольше четырёх секунд.
    const answer = await fetch(request, { signal: AbortSignal.timeout(WAIT) })
    return answer.ok ? answer : ((await saved()) ?? answer)
  } catch {
    return (await saved()) ?? Response.error()
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  // Вход и прогресс идут на другой сервер, их не трогаем.
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return
  if (request.mode === 'navigate') event.respondWith(page(request))
  else event.respondWith(caches.match(request, ANY).then((saved) => saved ?? fetch(request)))
})
