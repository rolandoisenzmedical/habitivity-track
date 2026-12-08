const root = new URL(self.registration.scope)
const prefix = 'habitivity:' + root.pathname + ':'
const CACHE = prefix + 'daymark-shell-v1'
const shell = ['', 'mark.svg', 'mark-192.png', 'mark-512.png', 'manifest.webmanifest'].map(file => new URL(file, root).pathname)
const assetsPath = new URL('assets/', root).pathname
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE)
    await cache.addAll(shell)
    const html = await (await cache.match(root.pathname)).text()
    const assets = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map(match => new URL(match[1], root))
      .filter(url => url.origin === root.origin && url.pathname.startsWith(assetsPath))
      .map(url => url.pathname)
    await cache.addAll(assets)
    await self.skipWaiting()
  })())
})
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if ((name.startsWith(prefix) || (root.pathname === '/' && name.startsWith('daymark-shell-'))) && name !== CACHE) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})
self.addEventListener('fetch', event => {
  const request = event.request
  const url = new URL(request.url)
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname) || request.method !== 'GET') return
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const response = await fetch(request).catch(() => undefined)
      if (response && response.status < 500) return response
      return (await (await caches.open(CACHE)).match(root.pathname)) || response || Response.error()
    })())
  } else if (shell.includes(url.pathname) || url.pathname.startsWith(assetsPath)) {
    // The precache fetch and a module script request can carry different Origin headers.
    event.respondWith(caches.open(CACHE).then(cache => cache.match(request, { ignoreVary: true })).then(hit => hit || fetch(request)))
  }
})
