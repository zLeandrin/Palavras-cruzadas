/**
 * Offline-first Service Worker for Palavras Cruzadas Diretas.
 * Pre-caches app shell, modules, icons, catalog.json, and all 18 built-in puzzles.
 */

const CACHE_NAME = 'cruzadas-diretas-v1';

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './css/tokens.css',
  './css/layout.css',
  './css/board.css',
  './css/keyboard.css',
  './css/editor.css',
  './js/app.js',
  './js/utils/text.js',
  './js/core/schema.js',
  './js/core/storage.js',
  './js/core/gameEngine.js',
  './js/ui/boardRenderer.js',
  './js/ui/clueBar.js',
  './js/ui/keyboard.js',
  './js/ui/themeSelector.js',
  './js/ui/statsModal.js',
  './js/ui/editorModal.js',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './data/catalog.json',
  './data/puzzles/conhecimentos-gerais-facil.json',
  './data/puzzles/conhecimentos-gerais-medio.json',
  './data/puzzles/conhecimentos-gerais-dificil.json',
  './data/puzzles/ciencia-tecnologia-facil.json',
  './data/puzzles/ciencia-tecnologia-medio.json',
  './data/puzzles/ciencia-tecnologia-dificil.json',
  './data/puzzles/geografia-natureza-facil.json',
  './data/puzzles/geografia-natureza-medio.json',
  './data/puzzles/geografia-natureza-dificil.json',
  './data/puzzles/cultura-pop-facil.json',
  './data/puzzles/cultura-pop-medio.json',
  './data/puzzles/cultura-pop-dificil.json',
  './data/puzzles/historia-mitologia-facil.json',
  './data/puzzles/historia-mitologia-medio.json',
  './data/puzzles/historia-mitologia-dificil.json',
  './data/puzzles/esportes-cotidiano-facil.json',
  './data/puzzles/esportes-cotidiano-medio.json',
  './data/puzzles/esportes-cotidiano-dificil.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) {
        return cached;
      }
      return fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => {
          if (request.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return new Response('Offline', { status: 503, statusText: 'Offline' });
        });
    })
  );
});
