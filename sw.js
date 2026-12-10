const CACHE = 'nightfall-duel-v2.2';
const SHELL = [
  './index.html', './styles.css', './combat.js', './render.js', './game.js',
  './manifest.json', './ember-gate.jpg', './icon-192.png', './icon-512.png',
  './Nightfall-Duel.html',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('nightfall-duel-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const asset = SHELL.find(path => new URL(path, self.registration.scope).pathname === url.pathname);
  const root = url.pathname === new URL(self.registration.scope).pathname;
  if (!asset && !root) return;
  event.respondWith(caches.open(CACHE).then(async cache => {
    const cached = await cache.match(root ? './index.html' : asset);
    return cached || fetch(request);
  }));
});
