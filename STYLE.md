# Soldier Of Galaxy — UI Design System (`STYLE.md`)

Reference design-system specification for **Soldier Of Galaxy (Web, PWA & Android)** (`v1.2.39+`). All CSS and Canvas UI components should use these tokens and constraints.

---

## 1. 8-Point Spacing Grid

All padding, margins, gaps, and control heights align to multiples of `8px`:

| Token | Value | Usage |
|---|---|---|
| `--s1` | `8px` | Tight gaps, badge padding, compact margins |
| `--s2` | `16px` | Standard card/panel padding, section spacing |
| `--s3` | `24px` | Large container padding, modal margins |
| `--s4` | `32px` | Section vertical rhythm |
| `--s5` | `40px` | Compact toolbar / header row |
| `--s6` | `48px` | Standard minimum touch control (`--control-size`) |
| `--s7` | `64px` | Desktop/mobile header height (`--header-height`) |
| `--s8` | `72px` | Footer touch dock zone (`--footer-height`) |

---

## 2. Unified Border Radii

Only three corner radii are used across structural surfaces (`--r-sm`, `--r-md`, `--r-lg`), plus `50%` for circular ability buttons / Pause ring and `999px` for status pills:

- `--r-sm: 8px` — Action buttons, chips, module cards
- `--r-md: 16px` — Glass panels, modals (`--panel-radius`, `--ad-radius`)
- `--r-lg: 24px` — Footer weapon capsule (`--pill-radius`)

---

## 3. 4-Role Responsive Type Scale

All typography maps onto four primary roles (plus `11px` for legal footnotes), scaled dynamically by `--ui-text-scale` (for Larger Text accessibility) and `--hud-font-boost`:

| Role | Token | Mobile → Desktop Range | Usage |
|---|---|---|---|
| **Display / Title** | `--type-display` | `clamp(20px, 5vw, 24px)` | Hero Score, Screen Titles, Wordmarks |
| **Headline / Section** | `--type-headline` | `clamp(14px, 3.6vw, 16px)` | Modal Headers, Sector Headers, Primary CTAs |
| **Body / UI** | `--type-body` | `clamp(12px, 3.1vw, 14px)` | Settings Labels, HUD Vitals, List Rows |
| **Caption / Meta** | `--type-caption` | `clamp(10.5px, 2.5vw, 12px)` | Hints, Locked Costs, Chips, Scrap Counters |
| **Legal / Version** | `--type-legal` | `11px` | Legal metadata & version footers |

Use `font-weight` (`400` / `700` / `800`) and semantic color tokens (`--text-primary`, `--text-secondary`, `--ad-cyan-bright`) for hierarchy instead of inventing ad-hoc pixel sizes.

---

## 4. 3-Tier Layered Glass Stack + Ambient Light

UI layers sit above a lit cosmic canvas (`_drawAmbientSceneLight` upper-left cyan stellar key light + warm horizon glow):

| Layer | Fill Token | Blur Token | Border / Highlight | Usage |
|---|---|---|---|---|
| **Far (Backdrop)** | `--glass-far-bg` (`rgba(6,12,28,0.45)`) | `blur(24px)` | `1px solid rgba(0,229,255,0.12)` | Ambient shelf / secondary rails |
| **Mid (Cards / HUD)** | `--glass-mid-bg` (`rgba(8,14,28,0.62)`) | `blur(16px) saturate(1.15)` | `1px solid rgba(0,229,255,0.22)` | HUD panels (`.gh-cell`), footer dock, module cards |
| **Near (Modals / Focus)** | `--glass-near-bg` (`rgba(10,16,32,0.78)`) | `blur(12px)` | `1px solid #00e5ff` + `--hud-glow` | Settings modal, How-To modal, Pause recovery sheet |

Note: `body.high-contrast-ui` intentionally switches panel backgrounds to opaque `rgba(2,6,18,0.97)` for maximum sunlight / outdoor contrast.

---

## 5. Visual Hierarchy & Glow Cap

1. **One Hero Primary CTA per screen** (`QUICK PLAY` / `RESUME` / `LAUNCH RUN`) receives the filled amber-orange gradient and outer glow.
2. **Secondary actions** (paired mode buttons, Hangar/Missions cards) use Mid-glass outlined containers with lower contrast and zero heavy bloom.
3. **Tertiary actions & tips** use text + icon treatment.
4. **Glow cap:** Maximum `1 strong` glow + `1 medium` accent on any screen; background ship art renders as atmospheric depth (`0.22` alpha behind mobile logo) rather than competing with primary CTAs.
