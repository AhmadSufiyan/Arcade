import { createSeededRng } from './StarField.js';

/**
 * Astronomically ordered Solar System & Deep Galaxy catalog.
 * Preserves authentic sequence, relative scale hierarchy, colors, shapes (oblateness/rings/tilts),
 * and surface details (continents, polar caps, Great Red Spot, Cassini ring gap, Moon, spiral core).
 */
export const SOLAR_GALAXY_CATALOG = [
  {
    id: 'sun',
    name: 'SUN',
    au: '0.00 AU',
    category: 'G2V STAR',
    diameter: 'Ø 1,392,700 KM',
    radius: 88,
    oblateness: 1.0,
    tilt: 0.0,
    hasRings: false,
    ringTilt: 0,
    isStar: true,
    surface: 'sun',
    core: [255, 168, 38],
    band: [255, 236, 150],
    rim: [255, 200, 72],
    shadow: [204, 72, 12],
  },
  {
    id: 'mercury',
    name: 'MERCURY',
    au: '0.39 AU',
    category: 'ROCKY WORLD',
    diameter: 'Ø 4,879 KM',
    radius: 22,
    oblateness: 1.0,
    tilt: 0.03,
    hasRings: false,
    ringTilt: 0,
    surface: 'mercury',
    core: [142, 136, 132],
    band: [188, 182, 176],
    rim: [206, 198, 190],
    shadow: [42, 40, 42],
  },
  {
    id: 'venus',
    name: 'VENUS',
    au: '0.72 AU',
    category: 'SULFUR CLOUD',
    diameter: 'Ø 12,104 KM',
    radius: 32,
    oblateness: 1.0,
    tilt: 0.05,
    hasRings: false,
    ringTilt: 0,
    surface: 'venus',
    core: [208, 162, 92],
    band: [244, 214, 156],
    rim: [252, 224, 168],
    shadow: [64, 42, 20],
  },
  {
    id: 'earth',
    name: 'EARTH',
    au: '1.00 AU',
    category: 'HOMEWORLD',
    diameter: 'Ø 12,742 KM',
    radius: 34,
    oblateness: 0.996,
    tilt: 0.41, // 23.4° axial tilt
    hasRings: false,
    ringTilt: 0,
    hasMoon: true,
    surface: 'earth',
    core: [26, 94, 204],
    band: [62, 148, 242],
    rim: [110, 208, 255],
    shadow: [8, 22, 54],
  },
  {
    id: 'mars',
    name: 'MARS',
    au: '1.52 AU',
    category: 'RED PLANET',
    diameter: 'Ø 6,779 KM',
    radius: 26,
    oblateness: 0.994,
    tilt: 0.44, // 25.2° axial tilt
    hasRings: false,
    ringTilt: 0,
    surface: 'mars',
    core: [186, 76, 44],
    band: [226, 118, 76],
    rim: [248, 152, 112],
    shadow: [56, 18, 14],
  },
  {
    id: 'jupiter',
    name: 'JUPITER',
    au: '5.20 AU',
    category: 'GAS GIANT',
    diameter: 'Ø 139,820 KM',
    radius: 76,
    oblateness: 0.935, // Visibly oblate rapid rotator
    tilt: 0.06,
    hasRings: false,
    ringTilt: 0,
    surface: 'jupiter',
    core: [194, 142, 102],
    band: [238, 214, 182],
    rim: [244, 204, 162],
    shadow: [58, 34, 22],
  },
  {
    id: 'saturn',
    name: 'SATURN',
    au: '9.58 AU',
    category: 'RINGED GIANT',
    diameter: 'Ø 116,460 KM',
    radius: 64,
    oblateness: 0.902, // Strongest planetary polar flattening
    tilt: 0.08,
    hasRings: true,
    ringStyle: 'saturn',
    ringTilt: -0.466, // 26.7° iconic ring plane
    surface: 'saturn',
    core: [214, 182, 120],
    band: [246, 224, 168],
    rim: [242, 218, 160],
    shadow: [62, 48, 24],
  },
  {
    id: 'uranus',
    name: 'URANUS',
    au: '19.2 AU',
    category: 'ICE GIANT',
    diameter: 'Ø 50,724 KM',
    radius: 46,
    oblateness: 0.977,
    tilt: 0.04,
    hasRings: true,
    ringStyle: 'uranus',
    ringTilt: 1.44, // ~98° extreme axial tilt -> near-vertical ring
    surface: 'uranus',
    core: [112, 208, 218],
    band: [172, 238, 242],
    rim: [176, 244, 248],
    shadow: [20, 62, 76],
  },
  {
    id: 'neptune',
    name: 'NEPTUNE',
    au: '30.1 AU',
    category: 'ICE GIANT',
    diameter: 'Ø 49,244 KM',
    radius: 44,
    oblateness: 0.983,
    tilt: 0.14,
    hasRings: true,
    ringStyle: 'faint',
    ringTilt: -0.49,
    surface: 'neptune',
    core: [38, 86, 214],
    band: [78, 138, 250],
    rim: [108, 178, 255],
    shadow: [10, 22, 68],
  },
  {
    id: 'pluto',
    name: 'PLUTO',
    au: '39.5 AU',
    category: 'KUIPER DWARF',
    diameter: 'Ø 2,377 KM',
    radius: 18,
    oblateness: 1.0,
    tilt: 0.22,
    hasRings: false,
    ringTilt: 0,
    surface: 'pluto',
    core: [184, 158, 136],
    band: [228, 210, 192],
    rim: [224, 206, 188],
    shadow: [56, 38, 32],
  },
  {
    id: 'andromeda',
    name: 'ANDROMEDA',
    au: '2.54 MLY',
    category: 'SPIRAL GALAXY',
    diameter: 'M31 • LOCAL GROUP',
    radius: 62,
    oblateness: 0.56, // Tilted spiral disc silhouette
    tilt: -0.34,
    hasRings: false,
    ringTilt: 0,
    isGalaxy: true,
    surface: 'andromeda',
    core: [255, 222, 168],
    band: [148, 186, 255],
    rim: [192, 164, 255],
    shadow: [16, 18, 48],
  },
];

/**
 * Procedural deep-space Solar System & Galaxy drive renderer with authentic order,
 * colors, size hierarchy, oblate/ringed shapes, moons, perspective approach, and holographic nameplates.
 */
export class PlanetRenderer {
  static CATALOG = SOLAR_GALAXY_CATALOG;

  constructor(width, height, seed = 9182) {
    this.width = Math.max(1, width || 1280);
    this.height = Math.max(1, height || 720);
    this.seed = seed;
    this.performanceMode = false;
    this.catalog = SOLAR_GALAXY_CATALOG;
    this._catalogIndex = 0;
    this.planets = [];
    this.spawnTimer = 4.5;
    this.elapsedTime = 0;
    this._spriteCache = new Map();
    this._canCache =
      typeof document !== 'undefined' && typeof document.createElement === 'function';

    this._initInitialPlanets();
  }

  _pickPalette(index) {
    const spec = this.catalog[((index % this.catalog.length) + this.catalog.length) % this.catalog.length];
    return spec;
  }

  _rgb(c, a = 1) {
    return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${a})`;
  }

  _nextCatalogSpec() {
    const idx = this._catalogIndex % this.catalog.length;
    this._catalogIndex += 1;
    return { idx, spec: this.catalog[idx] };
  }

  _getPlanetSprite(planet) {
    if (!this._canCache) return null;
    const spec = planet.spec || this._pickPalette(planet.variant || 0);
    const r = Math.max(16, Math.round(spec.radius || planet.radius || 32));
    const key = `${spec.id}_${r}`;
    if (this._spriteCache.has(key)) return this._spriteCache.get(key);

    const pad = spec.isStar || spec.isGalaxy ? 28 : 16;
    const size = (r + pad) * 2;
    const off = document.createElement('canvas');
    off.width = size;
    off.height = size;
    const octx = off.getContext?.('2d');
    if (!octx || typeof octx.createRadialGradient !== 'function') return null;

    const cx = size * 0.5;
    const cy = size * 0.5;
    const rand = createSeededRng(this.seed + (planet.variant || 0) * 131 + r);

    if (spec.isGalaxy) {
      this._paintGalaxySprite(octx, spec, cx, cy, r, pad);
    } else if (spec.isStar) {
      this._paintStarSprite(octx, spec, cx, cy, r, pad, rand);
    } else {
      this._paintPlanetSprite(octx, spec, cx, cy, r, pad, rand);
    }

    if (this._spriteCache.size > 20) this._spriteCache.clear();
    this._spriteCache.set(key, off);
    return off;
  }

  _paintStarSprite(octx, spec, cx, cy, r, pad, rand) {
    // Radiating solar corona
    const corona = octx.createRadialGradient(cx, cy, r * 0.65, cx, cy, r + pad);
    corona.addColorStop(0, 'rgba(255, 240, 168, 0.72)');
    corona.addColorStop(0.55, 'rgba(255, 166, 38, 0.28)');
    corona.addColorStop(1, 'rgba(255, 92, 0, 0)');
    octx.fillStyle = corona;
    octx.beginPath();
    octx.arc(cx, cy, r + pad, 0, Math.PI * 2);
    octx.fill();

    // Glowing photosphere sphere
    octx.save();
    octx.beginPath();
    octx.arc(cx, cy, r, 0, Math.PI * 2);
    octx.clip();

    const photo = octx.createRadialGradient(cx - r * 0.16, cy - r * 0.16, r * 0.08, cx, cy, r);
    photo.addColorStop(0, '#fffce6');
    photo.addColorStop(0.52, '#ffd15c');
    photo.addColorStop(0.84, '#fb923c');
    photo.addColorStop(1, '#c2410c');
    octx.fillStyle = photo;
    octx.fillRect(cx - r, cy - r, r * 2, r * 2);

    // Convective solar granulation & dark sunspot clusters
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2;
      const d = rand() * r * 0.78;
      const gx = cx + Math.cos(a) * d;
      const gy = cy + Math.sin(a) * d;
      const gr = r * (0.04 + rand() * 0.09);
      octx.fillStyle = i < 3 ? 'rgba(154, 52, 18, 0.36)' : 'rgba(255, 247, 198, 0.22)';
      octx.beginPath();
      octx.arc(gx, gy, gr, 0, Math.PI * 2);
      octx.fill();
    }
    octx.restore();
  }

  _paintGalaxySprite(octx, spec, cx, cy, r, pad) {
    // Deep violet/indigo galactic halo
    const halo = octx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r + pad);
    halo.addColorStop(0, 'rgba(255, 242, 204, 0.92)');
    halo.addColorStop(0.28, 'rgba(182, 198, 255, 0.45)');
    halo.addColorStop(0.65, 'rgba(124, 92, 242, 0.18)');
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    octx.fillStyle = halo;
    octx.beginPath();
    octx.arc(cx, cy, r + pad, 0, Math.PI * 2);
    octx.fill();

    // Sweeping logarithmic spiral arms
    octx.save();
    octx.translate(cx, cy);
    for (let arm = 0; arm < 2; arm++) {
      const baseAng = arm * Math.PI;
      octx.beginPath();
      for (let t = 0; t <= 24; t++) {
        const frac = t / 24;
        const theta = baseAng + frac * Math.PI * 2.15;
        const rad = r * (0.1 + frac * 0.88);
        const px = Math.cos(theta) * rad;
        const py = Math.sin(theta) * rad;
        if (t === 0) octx.moveTo(px, py);
        else octx.lineTo(px, py);
      }
      octx.strokeStyle = arm === 0 ? 'rgba(147, 197, 253, 0.48)' : 'rgba(196, 181, 253, 0.42)';
      octx.lineWidth = r * 0.17;
      octx.lineCap = 'round';
      octx.stroke();
    }
    // Radiant galactic bulge
    const coreG = octx.createRadialGradient(0, 0, 0, 0, 0, r * 0.34);
    coreG.addColorStop(0, 'rgba(255, 250, 232, 0.98)');
    coreG.addColorStop(0.6, 'rgba(255, 212, 138, 0.68)');
    coreG.addColorStop(1, 'rgba(255, 190, 110, 0)');
    octx.fillStyle = coreG;
    octx.beginPath();
    octx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
    octx.fill();
    octx.restore();
  }

  _paintPlanetSprite(octx, spec, cx, cy, r, pad, rand) {
    // Soft outer atmospheric halo
    const aura = octx.createRadialGradient(cx, cy, r * 0.72, cx, cy, r + pad);
    aura.addColorStop(0, this._rgb(spec.rim, spec.surface === 'mercury' || spec.surface === 'pluto' ? 0.12 : 0.28));
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
    octx.fillStyle = aura;
    octx.beginPath();
    octx.arc(cx, cy, r + pad, 0, Math.PI * 2);
    octx.fill();

    // Clipped sphere body + authentic planetary surface details
    octx.save();
    octx.beginPath();
    octx.arc(cx, cy, r, 0, Math.PI * 2);
    octx.clip();

    const baseGrad = octx.createRadialGradient(cx - r * 0.34, cy - r * 0.32, r * 0.1, cx, cy, r * 1.14);
    baseGrad.addColorStop(0, this._rgb(spec.band, 0.96));
    baseGrad.addColorStop(0.56, this._rgb(spec.core, 0.98));
    baseGrad.addColorStop(1, this._rgb(spec.shadow, 1.0));
    octx.fillStyle = baseGrad;
    octx.fillRect(cx - r, cy - r, r * 2, r * 2);

    const surf = spec.surface;
    if (surf === 'earth') {
      // Continental green/ochre landmasses
      const continents = [
        [-0.36, -0.22, 0.32, 0.24, '#3a8f5c'],
        [0.18, -0.28, 0.26, 0.28, '#4ca668'],
        [0.24, 0.16, 0.24, 0.22, '#6c9c56'],
        [-0.22, 0.22, 0.22, 0.18, '#b59a5c'],
      ];
      for (const [ox, oy, rx, ry, col] of continents) {
        octx.fillStyle = col;
        octx.beginPath();
        if (typeof octx.ellipse === 'function') {
          octx.ellipse(cx + ox * r, cy + oy * r, rx * r, ry * r, ox, 0, Math.PI * 2);
        } else {
          octx.arc(cx + ox * r, cy + oy * r, rx * r, 0, Math.PI * 2);
        }
        octx.fill();
      }
      // Swirling white atmospheric clouds + polar ice caps
      octx.fillStyle = 'rgba(255, 255, 255, 0.42)';
      for (let c = 0; c < 5; c++) {
        const cyOff = (-0.52 + c * 0.26) * r;
        octx.fillRect(cx - r * (0.7 - (c % 2) * 0.25), cy + cyOff, r * 1.1, r * 0.08);
      }
      octx.fillStyle = 'rgba(240, 250, 255, 0.85)';
      octx.fillRect(cx - r, cy - r, r * 2, r * 0.17);
      octx.fillRect(cx - r, cy + r * 0.84, r * 2, r * 0.18);
    } else if (surf === 'mars') {
      // Dark basalt plains (Syrtis Major) + craters + white polar ice caps
      octx.fillStyle = 'rgba(84, 28, 18, 0.38)';
      octx.beginPath();
      octx.arc(cx + r * 0.16, cy - r * 0.05, r * 0.36, 0, Math.PI * 2);
      octx.fill();
      for (let c = 0; c < 6; c++) {
        const ang = rand() * Math.PI * 2;
        const dist = rand() * r * 0.65;
        const cr = r * (0.06 + rand() * 0.09);
        octx.fillStyle = 'rgba(72, 20, 14, 0.34)';
        octx.beginPath();
        octx.arc(cx + Math.cos(ang) * dist, cy + Math.sin(ang) * dist, cr, 0, Math.PI * 2);
        octx.fill();
      }
      octx.fillStyle = 'rgba(255, 245, 240, 0.82)';
      octx.fillRect(cx - r, cy - r, r * 2, r * 0.14);
      octx.fillRect(cx - r, cy + r * 0.87, r * 2, r * 0.14);
    } else if (surf === 'jupiter') {
      // Rich multicolored equatorial cloud belts + iconic Great Red Spot
      const beltColors = [
        'rgba(245, 224, 196, 0.55)',
        'rgba(166, 98, 56, 0.46)',
        'rgba(232, 198, 154, 0.44)',
        'rgba(138, 72, 40, 0.48)',
        'rgba(242, 222, 190, 0.48)',
        'rgba(176, 108, 66, 0.42)',
        'rgba(218, 184, 142, 0.38)',
      ];
      beltColors.forEach((col, b) => {
        const by = cy - r * 0.88 + (b / beltColors.length) * r * 1.76;
        octx.fillStyle = col;
        octx.fillRect(cx - r, by, r * 2, r * 0.18);
      });
      // Great Red Spot storm oval in southern tropical belt
      octx.fillStyle = 'rgba(206, 72, 42, 0.9)';
      octx.beginPath();
      if (typeof octx.ellipse === 'function') {
        octx.ellipse(cx + r * 0.24, cy + r * 0.28, r * 0.22, r * 0.12, -0.08, 0, Math.PI * 2);
      } else {
        octx.arc(cx + r * 0.24, cy + r * 0.28, r * 0.15, 0, Math.PI * 2);
      }
      octx.fill();
      octx.strokeStyle = 'rgba(255, 196, 152, 0.65)';
      octx.lineWidth = Math.max(1, r * 0.025);
      octx.stroke();
    } else if (surf === 'saturn' || surf === 'venus') {
      // Smooth butterscotch / cream atmospheric cloud bands
      for (let b = 0; b < 8; b++) {
        const by = cy - r + (b / 7.5) * r * 2;
        const bh = r * (0.1 + rand() * 0.1);
        octx.fillStyle = b % 2 === 0 ? this._rgb(spec.band, 0.24) : this._rgb(spec.shadow, 0.14);
        octx.fillRect(cx - r, by, r * 2, bh);
      }
    } else if (surf === 'neptune') {
      // Deep cobalt blue with white high-altitude methane cloud streaks + Great Dark Spot
      octx.fillStyle = 'rgba(18, 42, 132, 0.52)';
      octx.beginPath();
      if (typeof octx.ellipse === 'function') {
        octx.ellipse(cx - r * 0.18, cy + r * 0.14, r * 0.24, r * 0.13, 0, 0, Math.PI * 2);
      } else {
        octx.arc(cx - r * 0.18, cy + r * 0.14, r * 0.16, 0, Math.PI * 2);
      }
      octx.fill();
      octx.fillStyle = 'rgba(224, 242, 255, 0.55)';
      octx.fillRect(cx - r * 0.45, cy - r * 0.24, r * 0.72, Math.max(1.5, r * 0.055));
      octx.fillRect(cx - r * 0.12, cy + r * 0.34, r * 0.62, Math.max(1.5, r * 0.045));
    } else if (surf === 'uranus') {
      // Smooth translucent ice-cyan haze band
      octx.fillStyle = 'rgba(218, 252, 255, 0.2)';
      octx.fillRect(cx - r, cy - r * 0.2, r * 2, r * 0.42);
    } else if (surf === 'pluto') {
      // Dark russet Cthulhu Macula + pale Tombaugh Regio heart glacier
      octx.fillStyle = 'rgba(104, 54, 42, 0.52)';
      octx.fillRect(cx - r * 0.8, cy + r * 0.06, r * 0.9, r * 0.36);
      octx.fillStyle = 'rgba(248, 238, 224, 0.8)';
      octx.beginPath();
      octx.arc(cx + r * 0.16, cy + r * 0.04, r * 0.26, 0, Math.PI * 2);
      octx.fill();
    } else {
      // Mercury cratered basaltic highlands
      for (let c = 0; c < 10; c++) {
        const ang = rand() * Math.PI * 2;
        const dist = rand() * r * 0.72;
        const cr = r * (0.08 + rand() * 0.15);
        const px = cx + Math.cos(ang) * dist;
        const py = cy + Math.sin(ang) * dist;
        octx.fillStyle = this._rgb(spec.shadow, 0.34);
        octx.beginPath();
        octx.arc(px, py, cr, 0, Math.PI * 2);
        octx.fill();
        octx.strokeStyle = this._rgb(spec.rim, 0.2);
        octx.lineWidth = 1;
        octx.stroke();
      }
    }

    // Terminator directional shadow crescent (lower-right night side)
    const term = octx.createRadialGradient(cx - r * 0.44, cy - r * 0.44, r * 0.34, cx + r * 0.24, cy + r * 0.24, r * 1.32);
    term.addColorStop(0, 'rgba(0, 0, 0, 0)');
    term.addColorStop(0.62, 'rgba(4, 7, 15, 0.34)');
    term.addColorStop(1, 'rgba(2, 4, 10, 0.90)');
    octx.fillStyle = term;
    octx.fillRect(cx - r, cy - r, r * 2, r * 2);
    octx.restore();

    // Sunlit atmospheric limb arc
    octx.strokeStyle = this._rgb(spec.rim, 0.46);
    octx.lineWidth = 1.6;
    octx.beginPath();
    octx.arc(cx, cy, r, Math.PI * 0.85, Math.PI * 1.68);
    octx.stroke();
  }

  _buildBodyObject(idx, spec, x, y) {
    return {
      type: 'planet',
      name: spec.name,
      au: spec.au,
      category: spec.category,
      diameter: spec.diameter,
      spec,
      variant: idx,
      orderIndex: idx,
      x,
      y,
      radius: spec.radius,
      oblateness: spec.oblateness ?? 1.0,
      speedMult: 0.072 + Math.min(0.032, (spec.radius / 100) * 0.028),
      rotation: spec.tilt || 0,
      rotSpeed: 0,
      hasRings: Boolean(spec.hasRings),
      ringStyle: spec.ringStyle || 'faint',
      ringTilt: spec.ringTilt || -0.32,
      moonPhase: (idx * 1.7) % (Math.PI * 2),
    };
  }

  _initInitialPlanets() {
    // Begin the Solar System virtual drive right at the Sun -> Mercury -> Venus -> Earth sequence
    const first = this._nextCatalogSpec();
    const second = this._nextCatalogSpec();
    this.planets = [
      this._buildBodyObject(first.idx, first.spec, this.width * 0.2, this.height * 0.26),
      this._buildBodyObject(second.idx, second.spec, this.width * 0.78, -28),
    ];
  }

  _createPlanet(aboveScreen = true) {
    const { idx, spec } = this._nextCatalogSpec();
    // Alternate left / right galactic flight corridor lanes so large planets never crowd center gameplay
    const laneLeft = idx % 2 === 0;
    const laneFrac = laneLeft ? (0.16 + ((idx * 7) % 13) * 0.015) : (0.68 + ((idx * 5) % 13) * 0.014);
    const x = Math.max(48, Math.min(this.width - 48, laneFrac * this.width));
    const y = aboveScreen ? -(spec.radius * 1.7 + 44) : this.height * 0.3;
    return this._buildBodyObject(idx, spec, x, y);
  }

  setPerformanceMode(enabled) {
    this.performanceMode = Boolean(enabled);
  }

  resize(width, height) {
    if (width <= 0 || height <= 0) return;
    const sx = width / Math.max(1, this.width);
    const sy = height / Math.max(1, this.height);
    this.width = width;
    this.height = height;
    for (const p of this.planets) {
      p.x *= sx;
      p.y *= sy;
    }
  }

  update(dt, velX, velY, flightSpeed = 1.0, warpFactor = 0) {
    if (this.performanceMode) return;
    this.elapsedTime += dt;
    this.spawnTimer -= dt;

    if (this.planets.length < 1 || (this.spawnTimer <= 0 && this.planets.length < 2)) {
      this.planets.push(this._createPlanet(true));
      this.spawnTimer = 6.2;
    }

    const driveBoost = 1 + (warpFactor || 0) * 1.1;
    const centerX = this.width * 0.5;
    const margin = 260;

    for (let i = this.planets.length - 1; i >= 0; i--) {
      const p = this.planets[i];
      const depthScale = p.speedMult * (0.85 + Math.min(0.65, (p.radius || 32) / 90));
      const lateralDrift = (p.x - centerX) * 0.024 * flightSpeed * driveBoost;
      p.x += (velX * depthScale * 1.35 + lateralDrift) * dt;
      p.y += Math.max(24 * flightSpeed * driveBoost, velY * depthScale * flightSpeed * driveBoost) * dt;
      p.moonPhase = (p.moonPhase || 0) + dt * 0.85;
      if (p.x < -margin || p.x > this.width + margin || p.y > this.height + margin) {
        this.planets.splice(i, 1);
      }
    }
    if (this.planets.length < 1) {
      this.planets.push(this._createPlanet(true));
    }
  }

  _drawPlanetaryRings(ctx, p, spec, scale, isFront) {
    if (!p.hasRings || typeof ctx.ellipse !== 'function') return;
    const startAng = isFront ? 0 : Math.PI;
    const endAng = isFront ? Math.PI : Math.PI * 2;
    const r = p.radius * scale;

    ctx.save();
    ctx.rotate(p.ringTilt || 0);

    if (p.ringStyle === 'saturn') {
      // Outer A Ring -> Cassini gap -> dense B Ring -> translucent C Ring
      const bands = [
        { rx: r * 2.28, ry: r * 0.48, lw: Math.max(2.2, 5.2 * scale), alpha: 0.36, col: [226, 206, 158] },
        { rx: r * 1.82, ry: r * 0.38, lw: Math.max(3.0, 8.0 * scale), alpha: 0.48, col: [246, 224, 168] },
        { rx: r * 1.44, ry: r * 0.30, lw: Math.max(1.4, 3.2 * scale), alpha: 0.20, col: [176, 154, 114] },
      ];
      for (const band of bands) {
        ctx.strokeStyle = this._rgb(band.col, band.alpha);
        ctx.lineWidth = band.lw;
        ctx.beginPath();
        ctx.ellipse(0, 0, band.rx, band.ry, 0, startAng, endAng);
        ctx.stroke();
      }
    } else if (p.ringStyle === 'uranus') {
      ctx.strokeStyle = this._rgb(spec.rim, 0.34);
      ctx.lineWidth = Math.max(1.4, 2.4 * scale);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.66, r * 0.34, 0, startAng, endAng);
      ctx.stroke();
    } else {
      ctx.strokeStyle = this._rgb(spec.rim, 0.16);
      ctx.lineWidth = Math.max(1.2, 2.0 * scale);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 1.56, r * 0.32, 0, startAng, endAng);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawNameplate(ctx, p, spec, drawRadiusX, drawRadiusY, bossDarken, nameplateAlpha = 1.0) {
    if (typeof ctx.fillText !== 'function') return;
    if ((Number(nameplateAlpha) || 0) <= 0.04) return;
    if (p.y + drawRadiusY < 12 || p.y - drawRadiusY > this.height - 8) return;
    const isNarrow = this.width < 540;
    const titleFontSize = isNarrow ? 11 : 12.5;
    const subFontSize = isNarrow ? 8.5 : 9.5;
    const subText = `${spec.au} • ${spec.category}`;

    ctx.save();
    ctx.font = `700 ${titleFontSize}px "JetBrains Mono", Consolas, monospace`;
    const titleW = typeof ctx.measureText === 'function' ? ctx.measureText(spec.name).width : spec.name.length * 7;
    ctx.font = `600 ${subFontSize}px "JetBrains Mono", Consolas, monospace`;
    const subW = typeof ctx.measureText === 'function' ? ctx.measureText(subText).width : subText.length * 5.2;

    const pillW = Math.ceil(Math.max(titleW, subW) + 18);
    const pillH = isNarrow ? 26 : 29;
    const anchorY = Math.max(24, Math.min(this.height - pillH - 16, p.y + drawRadiusY * 0.72));
    const pillX = Math.max(8, Math.min(this.width - pillW - 8, p.x - pillW * 0.5));
    const pillCx = pillX + pillW * 0.5;

    const combFade = Math.max(0.06, Math.min(1.0, Number(nameplateAlpha) || 1.0));
    const hudProxFade = anchorY < 155 ? 0.58 : 1.0;
    ctx.globalAlpha = Math.max(0.04, (1 - bossDarken * 0.6) * 0.85 * combFade * hudProxFade);

    // Subtle HUD pointer line tying the telemetry badge directly to the planet sphere
    const rimY = p.y + drawRadiusY * 0.45;
    if (anchorY > rimY + 2 && typeof ctx.moveTo === 'function') {
      ctx.strokeStyle = this._rgb(spec.rim, 0.42);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(Math.max(pillX + 6, Math.min(pillX + pillW - 6, p.x)), rimY);
      ctx.lineTo(pillCx, anchorY);
      ctx.stroke();
    }

    // Translucent HUD pill backdrop
    ctx.fillStyle = 'rgba(4, 10, 24, 0.78)';
    if (typeof ctx.roundRect === 'function') {
      ctx.beginPath();
      ctx.roundRect(pillX, anchorY, pillW, pillH, 6);
      ctx.fill();
      ctx.strokeStyle = this._rgb(spec.rim, 0.55);
      ctx.lineWidth = 1;
      ctx.stroke();
    } else {
      ctx.fillRect(pillX, anchorY, pillW, pillH);
      ctx.strokeStyle = this._rgb(spec.rim, 0.55);
      ctx.lineWidth = 1;
      ctx.strokeRect(pillX, anchorY, pillW, pillH);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 ${titleFontSize}px "JetBrains Mono", Consolas, monospace`;
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(spec.name, pillCx, anchorY + (isNarrow ? 9.5 : 10.5));

    ctx.font = `600 ${subFontSize}px "JetBrains Mono", Consolas, monospace`;
    ctx.fillStyle = this._rgb(spec.rim, 0.92);
    ctx.fillText(subText, pillCx, anchorY + (isNarrow ? 19.5 : 21.5));
    ctx.restore();
  }

  render(ctx, theme, bossDarken = 0, nameplateAlpha = 1.0) {
    if (this.performanceMode || this.planets.length === 0) return;
    ctx.save();
    ctx.globalAlpha = Math.max(0.55, 1 - bossDarken * 0.25);

    const vpScale = Math.min(1.06, Math.max(0.68, this.width / 760));

    for (let i = 0; i < this.planets.length; i++) {
      const p = this.planets[i];
      const spec = p.spec || this._pickPalette(p.variant || 0);
      const oblateness = p.oblateness ?? spec.oblateness ?? 1.0;

      // Subtle virtual-drive perspective scaling as celestial bodies approach from top horizon
      const depthProg = Math.max(0, Math.min(1, (p.y + p.radius) / Math.max(240, this.height + p.radius * 2)));
      const scale = vpScale * (0.78 + depthProg * 0.34);
      const drawRx = p.radius * scale;
      const drawRy = p.radius * scale * oblateness;

      // Earth's orbiting Moon when behind planet
      const moonPhase = p.moonPhase || 0;
      const moonBehind = spec.hasMoon && Math.sin(moonPhase) < 0;
      const moonOrbitRx = drawRx * 1.62;
      const moonOrbitRy = drawRx * 0.44;
      const moonX = p.x + Math.cos(moonPhase) * moonOrbitRx;
      const moonY = p.y + Math.sin(moonPhase) * moonOrbitRy;
      const moonR = Math.max(4, drawRx * 0.22);

      if (moonBehind) {
        ctx.fillStyle = '#cbd5e1';
        ctx.beginPath();
        ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation || 0);

      // Back half of planetary ring system
      this._drawPlanetaryRings(ctx, p, spec, scale, false);

      // Planet / Star / Spiral Galaxy body with real polar oblateness
      const sprite = this._getPlanetSprite(p);
      ctx.save();
      if (typeof ctx.scale === 'function' && oblateness !== 1) {
        ctx.scale(1, oblateness);
      }
      if (sprite) {
        const sw = sprite.width * scale;
        const sh = sprite.height * scale;
        ctx.drawImage(sprite, -sw * 0.5, -sh * 0.5, sw, sh);
      } else {
        ctx.fillStyle = this._rgb(spec.core || theme.bg, 0.95);
        ctx.strokeStyle = this._rgb(spec.rim, 0.42);
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, drawRx, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();

      // Front half of ring system passing in front of sphere
      this._drawPlanetaryRings(ctx, p, spec, scale, true);
      if (spec.isStar && typeof ctx.setLineDash === 'function') {
        ctx.save();
        ctx.strokeStyle = this._rgb(spec.rim, 0.26);
        ctx.lineWidth = 1.2;
        ctx.setLineDash([7, 7]);
        ctx.beginPath();
        ctx.arc(0, 0, drawRx * 1.48, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
      ctx.restore();

      // Earth's orbiting Moon in front of planet
      if (spec.hasMoon && !moonBehind) {
        ctx.save();
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.7)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();
      }

      // Holographic telemetry nameplate right on the planet
      this._drawNameplate(ctx, p, spec, drawRx, drawRy, bossDarken, nameplateAlpha);
    }

    ctx.restore();
  }
}
