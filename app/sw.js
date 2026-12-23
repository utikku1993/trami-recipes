// Offline cache. After install the app makes no network requests of its own;
// the only traffic is the browser checking this file for a new version, and any photos that version adds.
import { PHOTOS } from './js/photos.js';

const VERSION = 'trami-v4'; // set by tools/export.py; must match APP_VERSION in js/logic.js
const PHOTO_CACHE = 'trami-photos'; // kept between versions: photo names change when the photo does
const FILES = [
  './', 'index.html', 'styles.css', 'manifest.webmanifest',
  'js/app.js', 'js/logic.js', 'js/db.js', 'js/data.js', 'js/photos.js', 'fonts/AnekLatin.ttf',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png',
];

async function syncPhotos() {
  const c = await caches.open(PHOTO_CACHE), want = new Set(PHOTOS.map((p) => new URL(p, self.registration.scope).href));
  const have = new Set((await c.keys()).map((r) => r.url));
  for (const u of have) if (!want.has(u)) await c.delete(u);
  const todo = [...want].filter((u) => !have.has(u));
  // a few at a time; one failed photo must not stop the app from installing
  for (let i = 0; i < todo.length; i += 8) await Promise.allSettled(todo.slice(i, i + 8).map((u) => c.add(u)));
}

self.addEventListener('install', (e) => {
  // cache: 'reload' skips the browser's HTTP cache, so a new version never stores old files.
  e.waitUntil((async () => {
    const c = await caches.open(VERSION);
    await c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' })));
    await syncPhotos();
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('trami-') && k !== VERSION && k !== PHOTO_CACHE) await caches.delete(k);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  e.respondWith((async () => {
    if (url.pathname.includes('/photos/')) {
      const c = await caches.open(PHOTO_CACHE), hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) await c.put(req, res.clone());
      return res;
    }
    const cache = await caches.open(VERSION), hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') return (await cache.match('index.html')) || fetch(req);
    return fetch(req);
  })());
});
