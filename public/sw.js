const CACHE_NAME = 'my-cgc-shell-v5';
const MAX_STATIC_ENTRIES = 80;
const NAV_TIMEOUT_MS = 1500;
const APP_SHELL_ASSETS = [
  '/',
  '/login',
  '/icon-192.png',
  '/icon-512.png',
  '/icon.svg',
  '/favicon.ico',
  '/manifest.webmanifest',
];

async function trimStaticCache(cache) {
  try {
    const keys = await cache.keys();
    if (keys.length <= MAX_STATIC_ENTRIES) return;
    const excess = keys.length - MAX_STATIC_ENTRIES;
    for (let i = 0; i < excess; i++) {
      await cache.delete(keys[i]);
    }
  } catch {
    // Ignore cache trim errors
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .catch(() => null)
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

function isStaticAsset(pathname) {
  return (
    pathname.startsWith('/_next/static/') ||
    /\.(?:png|jpg|jpeg|webp|svg|ico|woff2?|ttf|css|js)$/i.test(pathname) ||
    pathname === '/manifest.webmanifest'
  );
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Strictly bypass cross-origin requests and ALL /api/* routes (never cache authenticated API responses)
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;

  // Navigation requests (/, /login): network-first with a ~1.5s race timeout falling back to the
  // cached shell, so returning PWA users pick up new deploys cleanly without stale ChunkLoadError.
  if (req.mode === 'navigate') {
    const shellKey = url.pathname === '/login' ? '/login' : '/';
    event.respondWith(
      (async () => {
        const networkPromise = fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(shellKey, copy)).catch(() => null);
          }
          return res;
        });

        const cached =
          (await caches.match(shellKey, { ignoreSearch: true })) ||
          (await caches.match('/'));

        if (!cached) {
          return networkPromise;
        }

        let timeoutId;
        const timeoutPromise = new Promise((resolve) => {
          timeoutId = setTimeout(() => resolve(cached), NAV_TIMEOUT_MS);
        });

        try {
          const winner = await Promise.race([
            networkPromise.catch(() => cached),
            timeoutPromise,
          ]);
          clearTimeout(timeoutId);
          event.waitUntil(networkPromise.catch(() => null));
          return winner;
        } catch {
          clearTimeout(timeoutId);
          return cached;
        }
      })(),
    );
    return;
  }

  // Immutable content-hashed Next.js chunks: strictly cache-first (no redundant background fetches)
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.match(req).then(async (cached) => {
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok) {
          const copy = res.clone();
          caches
            .open(CACHE_NAME)
            .then(async (cache) => {
              await cache.put(req, copy);
              await trimStaticCache(cache);
            })
            .catch(() => null);
        }
        return res;
      }),
    );
    return;
  }

  // Non-hashed static assets (icons, manifest): stale-while-revalidate with entry cap
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.match(req, { ignoreSearch: true }).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches
                .open(CACHE_NAME)
                .then(async (cache) => {
                  await cache.put(req, copy);
                  await trimStaticCache(cache);
                })
                .catch(() => null);
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      }),
    );
  }
});
