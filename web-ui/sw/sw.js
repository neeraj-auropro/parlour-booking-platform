// CX-013 service worker (template): Vite's build fills in VERSION and PRECACHE (sw/build.ts) and writes /sw.js.
// - On install, the app shell ('/') and every built file are cached, so the app opens offline even after one visit,
//   including screens she never opened (lazy chunks). Each deploy gets a new cache; older ones are deleted.
// - Pages (navigations): network first, so a new deploy shows at once; offline, the cached shell instead. Only a
//   complete HTML page (200, text/html) ever replaces the cached shell.
// - Everything else of this site: cache first. Other sites, Firebase/Firestore/Auth traffic and Firebase's own pages
//   (/__/…) pass straight through and are never cached: bookings and the parlour's details are always live.
const VERSION = '__VERSION__'
const PRECACHE = '__PRECACHE__'
const CACHE = `parlour-${VERSION}`

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(['/', ...PRECACHE]))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

const complete = (response) => response.status === 200

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/__/') || url.pathname === '/sw.js') return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (complete(response) && (response.headers.get('content-type') ?? '').includes('text/html')) {
            const copy = response.clone()
            void caches.open(CACHE).then((cache) => cache.put('/', copy))
          }
          return response
        })
        .catch(() => caches.match('/', { ignoreVary: true }).then((cached) => cached || Response.error())),
    )
    return
  }

  event.respondWith(
    // ignoreVary: servers vary on Origin, and the page's module scripts are requested with crossorigin while the
    // precache stored them without; matching by URL is right for these immutable, hashed files.
    caches.match(request, { ignoreVary: true }).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (complete(response) && url.pathname.startsWith('/assets/')) {
            const copy = response.clone()
            void caches.open(CACHE).then((cache) => cache.put(request, copy))
          }
          return response
        }),
    ),
  )
})
