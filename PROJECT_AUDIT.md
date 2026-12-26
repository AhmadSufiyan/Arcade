# Soldier Of Galaxy — Project Audit & Fix Record

**Audit source:** `Arcade (5).zip` uploaded 2026-12-26  
**Scope:** Web/PWA frontend, Capacitor Android bundle, Android native update bridge, PHP API/admin source, build/deployment configuration.  
**Boundary:** Static/source audit and automated tests. No live-device or Play Console rollout test was possible in this environment.

## Summary

The project is a Canvas-based arcade game with a shared JavaScript engine, responsive HTML/CSS overlays, a PWA service worker, and a Capacitor Android wrapper. The root repository source is the canonical frontend.

The main confirmed parity defect was that the Android-embedded web bundle was stale. Its `index.html`, `style.css`, and `src/main.js` differed from the current root/web source, so Android could display older UI and behavior even though the website was updated.

## Fixes applied

1. **Unified web and Android frontend**
   - Regenerated `www/` from root source using `scripts/sync-www.mjs`.
   - Mirrored the generated bundle into `android/app/src/main/assets/public/` (the output location normally refreshed by `npx cap sync android`).
   - Verified byte-for-byte equality for the primary HTML, CSS, manifest, service worker, version manifest, game entry point, and engine files.
   - Kept the Canvas engine and gameplay architecture intact.

2. **Android-only app update flow**
   - Preserved native Google Play In-App Updates and web/PWA service-worker updates as separate mechanisms.
   - Added explicit handling for Play update activity results, including cancellation and failure.
   - Mandatory updates now request the Play immediate-update flow; optional updates prefer flexible updates when available.
   - Added validation for remote version codes, semantic version names, and minimum supported version.
   - Restricted APK fallback links to HTTPS GitHub Releases URLs under `AhmadSufiyan/Arcade/releases/download/`, with the same restriction enforced independently in native Java.
   - Continued checking the second manifest mirror when the first mirror responds with a stale version.

3. **Release metadata**
   - Bumped Android release metadata to `versionCode 6` / `versionName 1.2.3`.
   - Synchronized `version.json`, Gradle, and the frontend fallback version constants.
   - Incremented the service-worker cache key.

4. **Content Security Policy**
   - Restricted frontend outbound `connect-src` from all HTTPS hosts to the two currently used update-manifest hosts.
   - Updated the static hosting and Apache header policies to match.

5. **Regression coverage**
   - Extended `scripts/test-security.mjs` to cover the native-only update boundary, version-manifest validation, approved APK URL scope, mandatory Play update behavior, and update-result handling.

## Validation performed

| Check | Result |
|---|---|
| `npm run test:all` | Passed — all 11 included suites |
| JavaScript syntax checks | Passed |
| PHP syntax checks | Passed |
| Service-worker precache entries | 67 entries; all referenced assets exist after stripping cache-busting query strings |
| Root / generated web / Android bundle | Primary source files match byte-for-byte |
| Android Gradle build | Not completed; Gradle 8.7 distribution could not be downloaded because network access was unavailable |

The smoke test intentionally logs a simulated fixed-update exception while verifying game-loop recovery. The suite still reports `ALL SMOKE TESTS PASSED`; this is expected test output.

## Security observations and remaining work

- **Public score submissions are not authoritative.** The API bounds values and applies rate limits/sanity checks, but a determined client can still fabricate plausible score telemetry. Reliable competitive leaderboards or valuable online rewards need server-authoritative run validation (or a signed, replay-verifiable run protocol); CORS alone is not authentication.
- **PHP API deployment is separate from the current Render static site.** `render.yaml` publishes the generated `www/` frontend. The PHP `api/` and `admin/` directories require a PHP-capable backend host and correctly configured environment variables before remote telemetry/admin functionality is available.
- **Release signing and Play Console configuration remain external.** A release must be signed with the existing application signing key and uploaded to the same Play application. The version manifest does not publish an APK or Play release by itself.
- **Real-device validation remains required.** Test Android portrait/landscape, WebView safe areas, touch/multitouch, background/foreground recovery, optional and mandatory Play update flows, interrupted downloads, and fresh-install/update-over-existing-install behavior.
- **Responsive layout source is shared.** CSS already contains viewport, orientation, coarse-pointer, reduced-motion, and safe-area handling; physical-device testing is still required to certify every device class.

## Release workflow

See `APP_UPDATE_RELEASE.md` for the version-bump, sync, signing, Play upload, and manifest-publishing sequence. Do not hand-edit `www/` or the Android embedded public assets; regenerate them from the repository root.
