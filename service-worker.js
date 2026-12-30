// Para forçar uma atualização limpa do cache em futuras versões, incremente o número em CACHE_NAME (ex.: 'fernweh-v6').
const CACHE_NAME = 'fernweh-v5';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './js/firebase-config.js',
  './js/data.js',
  './js/plates.js',
  './js/storage.js',
  './js/charts.js',
  './js/gamification.js',
  './js/training-helpers.js',
  './js/share-card.js',
  './js/app.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

// Domínios externos de autenticação Google e Firebase/Firestore nunca devem ser interceptados
const BYPASS_DOMAINS = [
  'googleapis.com',
  'gstatic.com',
  'firebaseapp.com',
  'firebaseio.com',
  'accounts.google.com',
  'googleusercontent.com'
];

function shouldBypassHost(hostname) {
  const host = (hostname || '').toLowerCase();
  return BYPASS_DOMAINS.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Ignora domínios externos de Auth/Firestore e qualquer requisição cross-origin
  if (shouldBypassHost(url.hostname) || url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    fetch(req)
      .then((networkRes) => {
        if (networkRes && networkRes.status === 200) {
          const copy = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return networkRes;
      })
      .catch(() =>
        caches.match(req).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') return caches.match('./index.html');
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        })
      )
  );
});
