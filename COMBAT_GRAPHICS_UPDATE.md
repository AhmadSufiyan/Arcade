# Soldier Of Galaxy — Combat Graphics Update

## Included

### Enemy and elite ship art
Replaced the existing combat artwork for:
- Scout
- Swarmer
- Charger / blade elite
- Heavy cruiser
- Crystal / artillery enemy
- Sniper elite
- Bomber
- Shield elite

### Boss art
Replaced all four shared boss hull assets:
- Apex / Fractal Warden
- Leviathan / Helix
- Dreadnought / Oblivion Rail
- Carrier / Vesper

All replacement assets are transparent 768×768 PNGs. The existing renderer keeps its current enemy and boss dispatch maps, sizes, collision radii, AI, health, damage, and progression.

### Projectile presentation
Added a lightweight final rendering pass to player and enemy projectiles:
- velocity-aligned accent ring / energy wake
- white specular core
- player/enemy color distinction
- no per-projectile gradient allocation or image loading

### Boss presentation
Added a pulsing, phase-aware reactor halo behind boss sprites. It uses each boss's accent color and intensifies during later phases. This is visual-only and does not change combat rules.

## Compatibility and deployment
- Updated the combat sprite cache-buster to `20261225-combat-art-01`.
- Regenerated `www/` from the root source with `npm run sync:www`.
- Updated the existing enhancement test to assert the new cache-buster.
- No gameplay mechanics, projectile velocities, hitboxes, damage, HP, spawn rates, or boss patterns were changed.

## Validation
`npm run test:all` completed successfully, including smoke, campaign, difficulty, rewards, save migration, boss phases, mode manager, security, enhancement, and mission report suites.

The smoke suite intentionally logs a simulated fixed-update crash as part of its error-recovery test; it then reports `ALL SMOKE TESTS PASSED`.

## Remaining visual QA
The project still needs a live browser/device playthrough to judge actual in-game scale and visual balance on physical Android devices, tablets, and desktop displays. The automated tests validate source behavior and asset requirements, not subjective art direction or real-device frame pacing.
