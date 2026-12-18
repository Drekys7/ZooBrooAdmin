// Offline use: always the newest file while there is a connection, otherwise the last one stored.
const CACHE = 'gps-kalibrierung'
const TIMEOUT_MS = 4000

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return
  event.respondWith(answer(event.request, event.request.mode === 'navigate' ? '/' : url.pathname))
})

async function answer(request, key) {
  const cache = await caches.open(CACHE)
  const fresh = fetch(request).then(async (response) => {
    if (response.ok) await cache.put(key, response.clone())
    return response
  })
  const stored = await cache.match(key)
  if (!stored) return fresh
  const slow = new Promise((resolve) => setTimeout(() => resolve(stored), TIMEOUT_MS))
  return Promise.race([fresh.then((response) => (response.ok ? response : stored)).catch(() => stored), slow])
}
