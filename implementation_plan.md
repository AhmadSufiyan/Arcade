# AETHER DRIFT — Implementation Plan

## 1. Architecture Overview
The project uses native ES6+ modules (`<script type="module">`) with zero build steps or external dependencies, organized cleanly by responsibility:

```text
Arcade/
├── index.html                  # Minimal viewport shell, Canvas mount, audio/touch overlay hooks
├── style.css                   # Fullscreen layout, neon UI styling, touch control styles
├── Game_Design_Document.md     # Design specification
├── implementation_plan.md      # Technical architecture & execution roadmap
└── src/
    ├── main.js                 # Entry point: initializes Canvas, Audio, Input, and Game
    ├── engine/
    │   ├── Game.js             # Central coordinator, state machine (TITLE/PLAYING/PAUSED/GAME_OVER), collision & scoring
    │   ├── GameLoop.js         # Fixed-timestep 60 Hz simulation loop decoupled from rAF render loop
    │   ├── InputManager.js     # Keyboard, mouse/touch fallback controls, edge-triggered input queries
    │   ├── ObjectPool.js       # Reusable zero-allocation object pool for particles, projectiles, popups
    │   ├── Storage.js          # localStorage wrapper for Top-5 high scores and audio preferences
    │   └── WaveManager.js      # Wave spawning director, enemy budgets, boss trigger every 5th wave
    ├── entities/
    │   ├── Player.js           # 8-dir inertial movement, weapon tiers, Phase Dash + i-frames + trail
    │   ├── Enemy.js            # Swarmer, Charger (0.8s laser telegraph), and Orbiter behaviors
    │   ├── Boss.js             # Every-5th-wave geometric dreadnought with destructible shield nodes & spiral phases
    │   ├── Projectile.js       # Player lasers & enemy/boss plasma bolts
    │   └── PowerUp.js          # Spread Shot, Overdrive Fire Rate, Shield Repair pickups
    ├── render/
    │   ├── Background.js       # Multi-layer parallax starfield & procedural nebula clouds
    │   ├── ParticleSystem.js   # Pooled sparks, shockwave rings, debris, afterimages, floating popups
    │   └── Renderer.js         # HiDPI DPR Canvas scaling, additive neon vector drawing, screen shake, diegetic HUD
    └── audio/
        └── SoundEngine.js      # Procedural Web Audio synthesizer (laser, explosion, dash, combo arps, dynamic bassline)
```

---

## 2. Core Technical Decisions

### 2.1 Fixed-Timestep Simulation vs. Variable Render Loop (`GameLoop.js`)
* **Simulation Step:** `FIXED_DT = 1 / 60` (`16.6667 ms`).
* **Accumulator Pattern:** On each `requestAnimationFrame(timestamp)`, elapsed frame time is clamped (`max 0.1s` to prevent spiral-of-death after tab switches) and added to `accumulator`.
* While `accumulator >= FIXED_DT`:
  * If `hitStopFrames > 0`, decrement `hitStopFrames` and skip physics update (producing crisp 2–3 frame impact freezes while keeping screen shake/render alive).
  * Otherwise, run `update(FIXED_DT)`.
  * Decrement `accumulator -= FIXED_DT`.
* **Render Step:** Runs once per `requestAnimationFrame` with `alpha = accumulator / FIXED_DT` for smooth visual continuity independent of 60 Hz / 120 Hz / 144 Hz refresh rates.

### 2.2 HiDPI Canvas & Logical Coordinate System (`Renderer.js`)
* Maintain a responsive logical viewport matched to CSS pixel dimensions (`width`, `height`), while backing buffer size is `Math.floor(width * dpr)` by `Math.floor(height * dpr)` (`dpr = Math.min(window.devicePixelRatio || 1, 2)` for crispness without excessive fill-rate cost).
* Apply `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` each frame so all gameplay physics and vector coordinates stay cleanly in logical pixels.

### 2.3 Memory & Performance Discipline (`ObjectPool.js`)
* Pre-allocate pools for high-churn objects (`Projectile`, `Particle`, `Shockwave`, `Afterimage`, `FloatingText`) to guarantee steady 60 FPS without garbage-collection hitches during bullet-hell boss waves.
* Spatial bounds culling immediately recycles off-screen projectiles.

### 2.4 Procedural Web Audio (`SoundEngine.js`)
* Lazy-initialize `AudioContext` on the first `pointerdown` or `keydown` event, calling `resume()` if suspended.
* Master gain node feeds a `DynamicsCompressorNode` before `ctx.destination` to prevent clipping during intense multi-explosion waves.
* Background synthwave bass pulse uses lookahead Web Audio clock scheduling (`ctx.currentTime`) so rhythm stays rock-solid regardless of frame jitter, increasing tempo smoothly during boss waves and muting/ducking cleanly on `M` or `PAUSED`.

---

## 3. Phased Execution Checklist

1. **Phase 1 (Current):** Complete `Game_Design_Document.md` and `implementation_plan.md` and await user approval.
2. **Phase 2 (Engine & Entities):**
   * Implement `index.html`, `style.css`, `src/main.js`.
   * Build `GameLoop.js`, `InputManager.js`, `ObjectPool.js`, `Storage.js`, `WaveManager.js`, and `Game.js`.
   * Implement `Player.js`, `Enemy.js` (`Swarmer`, `Charger`, `Orbiter`), `Boss.js`, `Projectile.js`, and `PowerUp.js`.
3. **Phase 3 (Visuals & Juice):**
   * Implement `Background.js` (parallax stars + nebula dust), `ParticleSystem.js` (sparks, shockwaves, debris, afterimages, popups), and `Renderer.js` (additive neon geometry, directional screen shake, hit-stop integration, diegetic HUD, responsive DPR scaling, and touch fallback controls).
4. **Phase 4 (Procedural Audio):**
   * Implement `SoundEngine.js` with laser, explosion, phase dash, combo/power-up arpeggios, dynamic pulse bassline, `M` mute toggle, and UI volume slider.
5. **Phase 5 (Verification & Playtest):**
   * Serve locally via a lightweight HTTP dev server (e.g., `python -m http.server` or `npx serve` / XAMPP local URL).
   * Launch in the browser subagent, check DevTools Console for zero runtime/AudioContext errors, test keyboard controls (WASD/Arrows, Space/Auto-fire, Shift dash, P/Esc pause, M mute), verify boss wave & game-over `localStorage` leaderboard flow, and confirm steady 60 FPS performance.
