# Graphics polish and performance pass

This pass keeps the existing Canvas renderer and the current art direction. The supplied 768px transparent ship sprites are already high-resolution; replacing them with unrelated art would reduce visual consistency.

## Changes
- Increased the in-game hero interceptor visual scale from 1.30x to 1.38x without changing collision radii or hitboxes.
- Enabled a restrained ship rim glow on mobile as well as desktop, with a smaller mobile blur to protect frame time.
- Reduced the tactical background grid and distant fleet silhouette opacity so bullets, enemies, and the player read more clearly during combat.
- Cached the environmental volumetric dust-cloud radial texture by quantized sector tint. This removes repeated radial-gradient construction from the normal render loop while preserving a fallback for constrained canvas environments.
- Removed the unused legacy `Background.js` from the service-worker precache. It remains in source because existing compatibility tests import it; the live game uses `SpaceBackground.js`.
- Removed two unused large source artwork files from `assets/` (`feature-graphic.png` and `app-icon-source.jpg`). Store artwork remains in `store-assets/` and generated app icons remain in `assets/`.
- Bumped the service-worker cache key to `aether-drift-v227` so clients fetch the updated bundle.

## Intentionally unchanged
- Canvas architecture, game loop, collision geometry, weapons, enemy/boss behavior, save format, and progression.
- High-resolution hero/enemy/boss sprites and their existing filenames.
- The separate legacy `Background.js` source used by automated compatibility tests.

## Validation
- JavaScript syntax check for the modified renderer and environment effects.
- All 11 project test suites passed after the changes.
