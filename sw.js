const CACHE_NAME = 'aether-drift-v29';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './manifest.json',
  './assets/icon.svg',
  './src/error-handler.js',
  './src/main.js',
  './src/engine/AetherImmersion.js',
  './src/engine/Analytics.js',
  './src/engine/DifficultyDirector.js',
  './src/engine/Game.js',
  './src/engine/GameLoop.js',
  './src/engine/InputManager.js',
  './src/engine/ObjectPool.js',
  './src/engine/Storage.js',
  './src/engine/WaveManager.js',
  './src/systems/EnemyPatterns.js',
  './src/systems/SpawnDirector.js',
  './src/entities/Player.js',
  './src/entities/Enemy.js',
  './src/entities/Boss.js',
  './src/entities/Projectile.js',
  './src/entities/PowerUp.js',
  './src/render/Background.js',
  './src/render/StarField.js',
  './src/render/NebulaRenderer.js',
  './src/render/PlanetRenderer.js',
  './src/render/AsteroidField.js',
  './src/render/EnvironmentEffects.js',
  './src/render/SpaceBackground.js',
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

// Network-First with Cache Fallback for public game assets only (never cache admin/API endpoints)
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.pathname.includes('/api/') || reqUrl.pathname.includes('/admin/')) {
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then((networkRes) => {
        if (networkRes.ok && event.request.url.startsWith(self.location.origin)) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return networkRes;
      })
      .catch(() => caches.match(event.request))
  );
});
