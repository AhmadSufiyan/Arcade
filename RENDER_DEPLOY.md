# Soldier Of Galaxy — Deployment and Mobile QA Notes

## Current deployment architecture

The Render service in [`render.yaml`](./render.yaml) is a **Static Site**. Its build command runs the project's automated test suite and then regenerates `www/` from the root source tree. Render publishes `www/`.

```yaml
runtime: static
buildCommand: npm run test:all && node scripts/sync-www.mjs
staticPublishPath: www
```

The `www/` directory is generated output and is intentionally ignored by Git. Do not edit it directly. Make web/PWA changes in the root `index.html`, `style.css`, `src/`, `assets/`, `manifest.json`, or `sw.js`; the build synchronizes those files into `www/`.

## Backend boundary

The repository contains PHP files under `api/` and `admin/`, but the configured Render service is static hosting. Those PHP endpoints are **not executed or deployed** by this Render service. The root HTML currently declares an empty `aether-api-url` meta value. Consequently, any feature that depends on a remote PHP telemetry/leaderboard endpoint needs a separately configured PHP-capable host and an explicitly configured API URL. Do not assume that the PHP backend is live merely because its files are present in the repository.

## CI/CD pipeline

The GitHub Actions workflow at [`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml) defines:
- **`validate`**: installs dependencies, runs `npm run test:all`, and runs `npm run cap:sync`.
- **`build-apk`**: compiles the Android debug APK (`aether-drift.apk`) and release AAB, uploads workflow artifacts, and publishes `aether-drift.apk` to the `latest` GitHub Release.
- **`deploy`**: optionally triggers Render deployment via `RENDER_DEPLOY_HOOK_URL` (and Render's `autoDeploy: true` also deploys connected repository pushes).

## Validation commands

```bash
npm test
npm run test:all
node scripts/sync-www.mjs
```

`npm run test:all` exercises smoke/gameplay, level configuration, campaign progression, difficulty, rewards, save migration, boss phases, mode management, security, enhancements, and mission-report persistence.

## Mobile QA matrix still required

Automated source tests do not replace browser/device testing. Before release, manually verify:

- Android Chrome: small portrait (360×800), common portrait (390×844), and landscape.
- iOS Safari: safe-area insets, browser chrome changes, audio unlock, and touch gestures.
- Tablet: portrait and landscape, including control placement and modal scrolling.
- Desktop: keyboard/mouse, fullscreen, resize, pause/resume, and high-DPI rendering.
- PWA: first install, offline launch, update prompt, cache refresh, and save persistence.
- Long sessions: memory growth, particle/object-pool stability, audio cleanup, and pause/resume after backgrounding.

## Release safety

- Run `npm run test:all` before publishing.
- Do not commit secrets, database files, or generated local build artifacts.
- Keep CSP and security headers aligned with any future external image, font, audio, or API host.
- When adding or renaming precached assets, update `sw.js` and bump `CACHE_NAME`.
- Preserve gameplay rules unless a change is explicitly approved as a gameplay fix.
