# AETHER DRIFT — Game Design Document

## 1. High Concept
**AETHER DRIFT** is a fast-paced 2D retro-neon arcade space shooter built with zero external assets or build tools using vanilla HTML5 Canvas, ES6+ JavaScript modules, and the Web Audio API. Players pilot an agile geometric interceptor through escalating waves of vector-styled hostiles and multi-phase dreadnought bosses, chaining rapid kills to build score multipliers while weaving through bullet patterns with an invulnerable Phase Dash.

---

## 2. Core Gameplay Loop & Controls

### Controls
| Action | Primary Input | Secondary / Fallback |
| :--- | :--- | :--- |
| **8-Way Movement** | `W A S D` | `Arrow Keys` / On-screen touch stick |
| **Fire Primary Laser** | `Space` (hold) | Auto-fire toggle (`F` key) / Touch Fire button |
| **Phase Dash** | `Shift` | `Right Click` / Touch Dash button |
| **Pause / Resume** | `P` or `Escape` | HUD Pause button |
| **Mute Audio** | `M` | HUD Mute button & Volume slider |

### Player Mechanics
* **Inertial Flight:** Smooth 8-directional acceleration and damping (`~60 Hz` deterministic integration) with velocity-aligned banking and glowing thruster plumes.
* **Primary Laser:** Rapid-fire twin energy bolts. Supports stackable **Spread Shot** (adds angled side streams up to 5-way) and **Overdrive** (increases fire rate and bolt velocity).
* **Phase Dash:** Launches the ship in the current movement/facing vector with `0.22s` of invulnerability frames (`i-frames`), leaving translucent neon afterimages, followed by a `1.8s` recharge visualized as a diegetic cooldown arc tightly orbiting the player ship.

---

## 3. Enemy Archetypes & Boss Encounters

| Archetype | Behavior & Attack Pattern | Visual Identity |
| :--- | :--- | :--- |
| **Swarmer** | Fast, low-HP drones spawning in tight clusters that advance along sine-wave paths toward the player. | Small cyan/magenta delta darts with flickering tail sparks. |
| **Charger** | Tracks player position, halts and projects a targeting laser sight line for `0.8s`, then rockets across the arena at high speed. | Sharp crimson arrowhead with pulsing core during telegraph lock. |
| **Orbiter** | Approaches to a medium standoff radius, orbits the player laterally, and fires aimed plasma bolts at steady intervals. | Amber rotating diamond ring with twin plasma emitters. |
| **Dreadnought Boss** *(Every 5th Wave)* | Multi-phase geometric fortress. **Phase 1:** Protected by 4 destructible orbiting shield nodes while firing rotating radial volleys. **Phase 2 (<50% HP or shields broken):** Core exposed; shifts to denser counter-rotating bullet-hell spirals and Charger-style lance sweeps. | Large multi-layered neon polygon with orbiting hexagonal shield nodes and telegraph rings. |

---

## 4. Progression, Scoring & Power-Ups
* **Wave Escalation:** Each cleared wave increments wave count, enemy budget, spawn tempo, and enemy projectile speed gently. Every 5th wave triggers a Boss alert and shifts the dynamic synthwave bassline tempo upward.
* **Combo Multiplier:** Rapid kills within a `3.0s` decay window increment the multiplier (`x1` up to `x16`) and pitch up combo/kill synth chimes. Taking hull damage resets the combo multiplier to `x1`.
* **Floating Popups:** Score gains (`+150 x4`) and damage/pickup callouts float upward and fade cleanly in world space.
* **Stackable Power-Ups:** Enemies have a chance to drop glowing pickups (guaranteed drops from mini-clusters and bosses):
  1. **Spread Shot (Cyan):** Adds extra angled laser barrels (stacks up to tier 4).
  2. **Overdrive (Magenta):** Boosts fire rate & projectile speed (stacks up to tier 4).
  3. **Shield Repair (Emerald):** Restores hull/shield integrity (and grants bonus points at full HP).

---

## 5. Visual Direction & Game Feel ("Juice")
* **Vector-Neon Aesthetic:** Deep void backdrop (`#05060f`) with 3-layer parallax starfields and soft procedural nebula clouds; foreground entities drawn with crisp vector strokes and `globalCompositeOperation = 'lighter'` additive glow.
* **Impact Feedback:**
  * **Directional Screen Shake:** Camera offset impulse scaled by explosion/impact magnitude with exponential decay.
  * **Hit-Stop:** 2–3 frame simulation micro-freeze (`~33–50 ms`) on heavy impacts, player hits, and boss phase/kill explosions.
  * **Pooled Particles:** Zero-GC object pools for directional sparks, expanding shockwave rings, geometric hull debris shards, and dash afterimages.
* **Diegetic HUD:** Health/shield bar, wave & score counter, combo decay gauge, and an around-ship Phase Dash arc rendered directly on the Canvas.
* **Responsive HiDPI Scaling:** Full-viewport Canvas scaled by `window.devicePixelRatio` for razor-sharp rendering on Retina/4K displays, with unobtrusive optional touch/mouse controls.

---

## 6. Procedural Audio Design (Web Audio API)
* **Zero-Asset Synthesis:** All SFX and background pulse generated in real time by `SoundEngine.js` (unlocked cleanly on first click/keypress).
* **Sound Palette:**
  * *Laser:* Frequency-swept square/sawtooth oscillator with crisp envelope decay.
  * *Explosion:* Pre-generated noise buffer routed through a sweeping low-pass filter, parameterized by explosion size.
  * *Phase Dash:* High-pass filtered noise whoosh layered with a brief pitch-shifted harmonic chime.
  * *Power-Up & Combo:* Ascending arpeggiated triangle/sine notes whose root pitch rises with the active combo multiplier.
  * *Dynamic Pulse Bassline:* Subtle low-pass sawtooth synthwave pulse synced to game state (`TITLE` ambient pulse, `PLAYING` steady groove, `BOSS` accelerated tempo, `PAUSED` attenuated/ducked).

---

## 7. Game States & Persistence
* **`TITLE`:** Live animated background demo (starfield + autonomous AI/drone skirmish) with "AETHER DRIFT" title, control hints, and Top-5 High Scores.
* **`PLAYING`:** Active simulation, wave progression, and diegetic HUD.
* **`PAUSED`:** Triggered via `P` / `Esc`; freezes simulation, dims canvas, exposes audio volume/mute & resume/restart options.
* **`GAME_OVER`:** Displays final score, wave reached, max combo, optional 3-letter arcade initials entry if qualifying, and persistent Top-5 `localStorage` leaderboard.
