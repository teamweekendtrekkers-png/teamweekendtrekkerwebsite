'use strict';
// Only public static files. Never intercept API calls or cache credentials.
const cacheName = 'twt-captain-shell-v3';
const files = ['list.html','api.js','offline.js','password-toggle.js','identity.js?v=1','list.js?v=2026123001','pickup.css?v=2026121811']
  .map(path => new URL(path, self.location.href).href);
self.addEventListener('install', event => event.waitUntil(
  caches.open(cacheName).then(cache => cache.addAll(files)).then(() => self.skipWaiting())
));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (req.mode === 'navigate') url.search = '';
  if (!files.includes(url.href)) return;
  event.respondWith(fetch(req).catch(async () =>
    (await caches.open(cacheName)).match(url.href)));
});
