const CACHE_NAME = 'aether-drift-v1';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './assets/icon.svg',
  './src/main.js',
  './src/engine/Game.js',
  './src/engine/GameLoop.js',
  './src/engine/InputManager.js',
  './src/engine/ObjectPool.js',
  './src/engine/Storage.js',
  './src/engine/WaveManager.js',
  './src/entities/Player.js',
  './src/entities/Enemy.js',
  './src/entities/Boss.js',
  './src/entities/Projectile.js',
  './src/entities/PowerUp.js',
  './src/render/Background.js',
  './src/render/ParticleSystem.js',
  './src/render/Renderer.js',
  './src/audio/SoundEngine.js',
  './assets/audio/nuclear_blast.wav',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then(
      (cached) =>
        cached ||
        fetch(event.request).then((res) => {
          if (res.ok && event.request.url.startsWith(self.location.origin)) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return res;
        })
    )
  );
});
