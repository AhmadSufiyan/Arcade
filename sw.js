const CACHE_NAME = 'aether-drift-v288';
const ASSETS = [
  './',
  './index.html',
  './privacy.html',
  './style.css',
  './manifest.json',
  './src/aether-command.css',
  './src/aether-command-ui.js',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './assets/logo.jpg?v=20261206h',
  './assets/sprites/hero-cyan.png?v=20261225-combat-art-01',
  './assets/sprites/hero-crimson.png?v=20261225-combat-art-01',
  './assets/sprites/hero-gold.png?v=20261225-combat-art-01',
  './assets/sprites/hero-void.png?v=20261225-combat-art-01',
  './assets/sprites/enemy-scout.png?v=20261225-combat-art-01',
  './assets/sprites/enemy-swarmer.png?v=20261225-combat-art-01',
  './assets/sprites/enemy-heavy.png?v=20261225-combat-art-01',
  './assets/sprites/enemy-crystal.png?v=20261225-combat-art-01',
  './assets/sprites/enemy-bomber.png?v=20261225-combat-art-01',
  './assets/sprites/elite-shield.png?v=20261225-combat-art-01',
  './assets/sprites/elite-blade.png?v=20261225-combat-art-01',
  './assets/sprites/elite-sniper.png?v=20261225-combat-art-01',
  './assets/sprites/boss-dreadnought.png?v=20261225-combat-art-01',
  './assets/sprites/boss-leviathan.png?v=20261225-combat-art-01',
  './assets/sprites/boss-carrier.png?v=20261225-combat-art-01',
  './assets/sprites/boss-apex.png?v=20261225-combat-art-01',
  './src/render/SplashAnimator.js',
  './src/error-handler.js',
  './src/main.js',
  './src/data/bossConfigs.js',
  './src/data/bossCatalog50.js',
  './src/data/campaignLevels.js',
  './src/data/enemyConfigs.js',
  './src/data/rewardConfigs.js',
  './src/data/waveConfigs.js',
  './src/engine/AetherImmersion.js',
  './src/engine/Analytics.js',
  './src/engine/DifficultyDirector.js',
  './src/engine/Game.js',
  './src/engine/GameLoop.js',
  './src/engine/InputManager.js',
  './src/engine/LevelManager.js',
  './src/engine/ModeManager.js',
  './src/engine/MonetizationManager.js',
  './src/engine/ObjectPool.js',
  './src/engine/Storage.js',
  './src/engine/ThreatBudget.js',
  './src/engine/WaveManager.js',
  './src/systems/EnemyPatterns.js',
  './src/systems/BossPatterns.js',
  './src/systems/RewardSystem.js',
  './src/systems/SpawnDirector.js',
  './src/entities/Player.js',
  './src/entities/Enemy.js',
  './src/entities/Boss.js',
  './src/entities/Projectile.js',
  './src/entities/PowerUp.js',
  './src/render/StarField.js',
  './src/render/NebulaRenderer.js',
  './src/render/PlanetRenderer.js',
  './src/render/AsteroidField.js',
  './src/render/EnvironmentEffects.js',
  './src/render/SpaceBackground.js',
  './src/render/ParticleSystem.js',
  './src/render/GraphicsPipeline.js',
  './src/render/Renderer.js',
  './src/audio/SoundEngine.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          ASSETS.map((asset) =>
            cache.add(new Request(asset, { cache: 'reload' })).catch(() => cache.add(asset).catch(() => null))
          )
        )
      )
      .then(() => self.skipWaiting())
  );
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
self.addEventListener('message', (event) => {
  if (event?.data === 'SKIP_WAITING' || event?.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const reqUrl = new URL(event.request.url);
  if (reqUrl.pathname.includes('/api/') || reqUrl.pathname.includes('/admin/') || reqUrl.pathname.endsWith('/version.json')) {
    return;
  }
  const isCodeOrDoc =
    reqUrl.pathname.endsWith('.js') ||
    reqUrl.pathname.endsWith('.html') ||
    reqUrl.pathname.endsWith('.css') ||
    reqUrl.pathname.endsWith('/');
  event.respondWith(
    fetch(event.request, isCodeOrDoc ? { cache: 'no-cache' } : undefined)
      .then((networkRes) => {
        if (networkRes.ok && event.request.url.startsWith(self.location.origin)) {
          const clone = networkRes.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return networkRes;
      })
      .catch(() => caches.match(event.request, { ignoreSearch: true }))
  );
});
