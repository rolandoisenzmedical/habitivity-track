const CACHE = 'daymark-shell-v1'
const shell = ['/', '/mark.svg', '/mark-192.png', '/mark-512.png', '/manifest.webmanifest']
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await cache.addAll(shell)
    const html = await (await cache.match('/')).text()
    const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match => match[1])
    await cache.addAll(assets)
    await self.skipWaiting()
  })())
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith('daymark-shell-') && name !== CACHE) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (url.origin !== self.location.origin || request.method !== 'GET') return
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const response = await fetch(request).catch(() => undefined)
      if (response && response.status < 500) return response
      return (await caches.match('/')) || response || Response.error()
    })())
  } else if (shell.includes(url.pathname) || url.pathname.startsWith('/assets/')) {
    // The precache fetch and a module script request can carry different Origin headers.
    event.respondWith(caches.open(CACHE).then(cache => cache.match(request, { ignoreVary: true })).then(hit => hit || fetch(request)))
  }
})
