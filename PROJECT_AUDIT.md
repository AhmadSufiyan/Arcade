# Soldier Of Galaxy — Source Audit

**Audit basis:** supplied `Arcade (4).zip` and a read-only fetch of the public game page at https://soldier-of-galaxy.onrender.com/  
**Design target:** AAA sci-fi visual direction; responsive web/PWA/Android; preserve gameplay mechanics.  
**Audit date:** 2026-12-25

## Executive summary

The supplied project is a substantial browser-based 2D space shooter, not a small prototype. It contains a custom fixed-timestep game loop, canvas renderer, player/enemy/boss entities, campaign and wave configuration, audio engine, touch/keyboard input, save migration, PWA support, and a Capacitor Android wrapper.

The source is in better automated shape than a casual review might suggest: JavaScript syntax checks and the complete included test suite passed; all PHP files passed `php -l`. This does not prove that all browser/device interactions work, nor does it establish that the live hosted build matches the supplied archive.

The most important confirmed project-level concern is deployment/documentation drift: the previous `RENDER_DEPLOY.md` described a different Render publish directory and an Actions workflow that was not present in the archive. The Render blueprint actually builds `www/` from the root source. The blueprint was updated to run the automated test suite before generating that bundle, and the deployment guide was corrected.

## Confirmed inventory and checks

| Check | Result |
|---|---:|
| JavaScript / MJS files syntax-checked | 143 |
| JavaScript syntax failures | 0 |
| `npm test` | Passed |
| `npm run test:all` | Passed (11 suites) |
| PHP files linted | 7 |
| PHP syntax failures | 0 |
| Service-worker precache entries | 67 |
| Missing precache assets | 0 |
| Raster asset footprint under `assets/` | ~12.46 MB |
| HTML IDs | 105; no duplicate IDs found |
| Inline event-handler attributes | 0 |
| Direct `innerHTML =` assignments in main HTML/JS/CSS scan | 0 |

The smoke suite prints a simulated fixed-update exception while testing the loop's crash-recovery path; the suite then reports `ALL SMOKE TESTS PASSED`. This is test-generated diagnostic output, not evidence of an unhandled production crash.

## Confirmed findings and recommended resolutions

### 1. Deployment guide was inconsistent with the actual blueprint — fixed

The previous guide claimed that Render publishes the repository root and described a GitHub Actions workflow that was not present in the supplied archive. Actual `render.yaml` uses a static service, builds `www/`, and publishes that directory.

**Resolution applied:** `RENDER_DEPLOY.md` now documents the real static-site build/publish path, clarifies that `www/` is generated, and removes the unsupported workflow claims.

### 2. Deployment did not run the complete automated suite — fixed

The original Render build command only ran `scripts/sync-www.mjs`.

**Resolution applied:** the Render build command now runs `npm run test:all` before synchronizing `www/`. A failed test therefore stops the build before publication.

### 3. PHP backend is not part of the configured Render static deployment — configuration limitation

The repository contains `api/` and `admin/` PHP code, but the Render blueprint defines `runtime: static`. The root page's `aether-api-url` meta value is empty. Static hosting does not execute PHP.

**Resolution required if remote features are desired:** deploy the PHP API/admin to a PHP-capable host, configure the API URL, and verify CORS, credentials, database provisioning, and rate limiting there. Do not expose database or secret files in the static bundle.

### 4. Visual direction needs a cohesive art pass — not yet redesigned

The current art includes a logo with a retro/cartoon character treatment and polished transparent ship/enemy/boss sprites. The CSS uses dark navy panels, cyan/purple/magenta accents, and condensed display typography. This is a coherent neon arcade identity, but it is not yet a fully unified cinematic AAA sci-fi art direction.

**Recommended resolution:**
- Rework the title/logo and main-menu backdrop toward a cinematic military-space aesthetic.
- Standardize ship, enemy, boss, projectile, pickup, and environment lighting so they appear to belong to the same world.
- Define a restrained palette: deep-space navy/black, cool steel, controlled cyan for player systems, amber for warnings, and red for hostile danger.
- Use layered parallax nebulae, distant planetary silhouettes, volumetric-looking light, restrained bloom, and clear foreground/background separation.
- Keep combat silhouettes and telegraphs readable; visual spectacle must not obscure projectiles or hitboxes.
- Provide lower-effects and reduced-motion modes to protect performance and accessibility.

No replacement art has been inserted in this source pass; asset redesign should be a deliberate, coherent asset-production step rather than arbitrary image substitutions.

### 5. Raster asset budget — optimization recommended

The raster files under `assets/` total approximately 12.46 MB. The feature graphic is approximately 1.52 MB, and multiple transparent ship/enemy/boss sprites are each several hundred KB.

**Recommended resolution:**
- Convert suitable large photographic/illustrative backgrounds and marketing graphics to WebP/AVIF with PNG fallbacks where transparency or compatibility requires it.
- Keep high-quality transparent sprites where edge fidelity matters; test WebP alpha quality before replacing PNGs.
- Generate responsive image variants for menu/marketing use rather than loading oversized art into small layouts.
- Lazy-load non-gameplay gallery/help imagery; do not delay gameplay-critical sprites.
- Preload only the title/first-play assets, and measure cold-start performance on a mid-range Android device.

### 6. CSS design tokens have repeated declarations — refactor recommended

The main stylesheet contains repeated custom-property declarations, including repeated palette tokens and many `--touch-scale` overrides. Some may be intentional cascade overrides for device classes, but the design system is difficult to reason about as one canonical token set.

**Recommended resolution:** consolidate base tokens into one root block, move device-specific changes into clearly named media-query overrides, and group HUD, modal, menu, and touch-control styles by component. Do not remove overrides until their selectors and device effects have been compared.

### 7. Responsive and touch implementation is extensive, but still needs real-device validation

The stylesheet contains multiple breakpoints, portrait/landscape handling, coarse-pointer rules, reduced-motion handling, and safe-area inset variables. The source also includes touch HUD customization and portrait layout test coverage.

**Remaining validation:** actual Android/iOS touch testing is still needed for safe-area overlap, browser chrome resizing, orientation transitions, multi-touch conflicts, drag-to-steer behavior, virtual joystick reach, modal scroll trapping, and control reachability with one hand.

### 8. Live-site interaction is not certified by this audit

The public page was fetched and its visible text/controls were inspected. That confirmed the live page exposes the game HUD, combat guide, settings-related controls, and touch-HUD customization content. It did not constitute a full interactive play session. A headless browser launch in this environment failed before a usable viewport session could be established.

**Remaining validation:** manually play through title/menu, tutorial, each settings panel, pause/resume, level selection, campaign, boss encounters, game over, victory, save export/import, and touch-control customization on real browser viewports.

## Gameplay preservation boundary

The game engine, entities, wave/boss systems, progression, save logic, input handling, and reward systems should be treated as protected behavior during the visual redesign. Refactor presentation and asset-loading paths separately from combat rules. Any gameplay change should have a regression test and be documented as a bug fix rather than bundled silently into a visual update.

## Next implementation sequence

1. Capture reference screenshots at mobile portrait, mobile landscape, tablet, and desktop sizes.
2. Redesign title/menu, HUD, pause/settings, level-select, victory, and game-over as one design system.
3. Produce a matched art pack for the player ships, enemy factions, bosses, backgrounds, and UI iconography.
4. Optimize asset formats and loading priorities.
5. Run automated tests plus interactive browser/device regression.
6. Validate Android Capacitor build and PWA install/update/offline flows.
7. Deploy only after visual QA and gameplay regression both pass.

## Files changed in this audit pass

- `render.yaml` — run the full included automated suite before generating the Render publish bundle.
- `RENDER_DEPLOY.md` — corrected deployment, backend, CI/CD, and mobile QA documentation.
- `PROJECT_AUDIT.md` — this audit record.
