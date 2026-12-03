import * as THREE from '../vendor/three/three.module.js';
import { WORLDS } from '../data/campaignLevels.js';
import { Storage } from '../engine/Storage.js';
import { PowerUp } from '../entities/PowerUp.js';

/**
 * Hardware-accelerated True 3-D WebGL Scene Renderer (Three.js).
 * Maps playfield coordinates (0..width, 0..height) onto Z=0 in a perspective 3-D world
 * with PBR metallic ships, 5-world lighting/planets, 3-D enemies & bosses, black holes,
 * volumetric 3-D explosions, debris shards, and expanding shockwave rings.
 */
export class Scene3D {
  constructor(canvas) {
    this.canvas = canvas;
    this.isReady = false;
    this.width = 640;
    this.height = 480;
    this.dpr = 1;
    this.performanceMode = false;
    this.vfxTier = 'HIGH';
    this._lastTime = 0;

    if (!canvas || typeof window === 'undefined') return;

    try {
      this.renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.22;
      this.isReady = true;
    } catch (_) {
      this.isReady = false;
      return;
    }

    this._initScene();
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#040814');
    this.scene.fog = new THREE.FogExp2('#040814', 0.00042);

    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 10, 4800);
    this._worldIdx = 1;

    // 1. Lighting Rig (Cosmic hemisphere + sharp key directional + themed rim + player point light)
    this.hemiLight = new THREE.HemisphereLight('#67e8f9', '#1e1b4b', 1.15);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight('#f8fafc', 1.9);
    this.keyLight.position.set(-280, 420, 560);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight('#a855f7', 1.45);
    this.rimLight.position.set(340, -280, 260);
    this.scene.add(this.rimLight);

    this.playerLight = new THREE.PointLight('#38f2ff', 2.4, 520, 1.4);
    this.scene.add(this.playerLight);

    this.flashLight = new THREE.PointLight('#ffffff', 0, 900, 1.5);
    this.scene.add(this.flashLight);

    // 2. Shared Geometries & Glow Texture
    this._glowTex = this._makeGlowTexture();
    this._projGeoLaser = new THREE.CylinderGeometry(2.1, 2.1, 20, 6);
    this._projGeoLaser.rotateX(Math.PI * 0.5);
    this._projGeoPlasma = new THREE.SphereGeometry(5.2, 8, 8);
    this._projGeoMissile = new THREE.ConeGeometry(4.2, 16, 6);
    this._projGeoMissile.rotateX(-Math.PI * 0.5);
    this._shardGeo = new THREE.TetrahedronGeometry(5.5, 0);
    this._fireGeo = new THREE.SphereGeometry(1, 10, 10);
    this._ringGeo = new THREE.TorusGeometry(1, 0.055, 8, 32);

    // 3. Deep 3-D Cosmic Environment (Parallax Z Starfield, Rotating Planets, Warp Gate Rings)
    this._buildCosmicEnvironment();

    // 4. Player 3-D Interceptor + Drones + Shield Dome + Mega Laser
    this._buildPlayerMesh();

    // 5. Dynamic Entity Mesh Caches & Pooled Lists
    this._enemyMeshes = new Map();
    this._powerUpMeshes = new Map();
    this._hazardMeshes = new Map();
    this._projPool = [];
    this._activeProjCount = 0;
    this._fxList = [];

    this._bossGroup = null;
    this._bossId = null;
    this._nukeGroup = null;
    this._mushroomGroup = null;
    this._extractPortal = null;
    this._reticleMesh = null;
  }

  _makeGlowTexture() {
    if (typeof document === 'undefined') return null;
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.28, 'rgba(220,245,255,0.75)');
    g.addColorStop(0.65, 'rgba(80,200,255,0.2)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  _buildCosmicEnvironment() {
    this.envGroup = new THREE.Group();
    this.scene.add(this.envGroup);

    // 1800 crisp 3-D Z-parallax stars (no full-screen streaks)
    const starCount = 1800;
    const pos = new Float32Array(starCount * 3);
    const col = new Float32Array(starCount * 3);
    const palette = [
      new THREE.Color('#e0f2fe'),
      new THREE.Color('#7dd3fc'),
      new THREE.Color('#c4b5fd'),
      new THREE.Color('#fde68a'),
      new THREE.Color('#f8fafc'),
    ];
    for (let i = 0; i < starCount; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 3200;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 2400;
      pos[i * 3 + 2] = -1800 + Math.random() * 1720;
      const c = palette[i % palette.length];
      col[i * 3] = c.r;
      col[i * 3 + 1] = c.g;
      col[i * 3 + 2] = c.b;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const starMat = new THREE.PointsMaterial({
      size: 7.5,
      map: this._glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.starPoints = new THREE.Points(starGeo, starMat);
    this.envGroup.add(this.starPoints);

    // Primary Distant Planet + Saturn Ring in deep 3-D background
    this.planetGroup = new THREE.Group();
    this.planetGroup.position.set(280, 210, -820);
    const planetMesh = new THREE.Mesh(
      new THREE.SphereGeometry(145, 28, 28),
      new THREE.MeshStandardMaterial({
        color: '#1e3a8a',
        emissive: '#0c1e4a',
        roughness: 0.65,
        metalness: 0.15,
      })
    );
    const ringMesh = new THREE.Mesh(
      new THREE.TorusGeometry(225, 11, 8, 48),
      new THREE.MeshStandardMaterial({
        color: '#38f2ff',
        emissive: '#0891b2',
        emissiveIntensity: 0.6,
        transparent: true,
        opacity: 0.55,
      })
    );
    ringMesh.rotation.x = Math.PI * 0.41;
    ringMesh.rotation.y = 0.28;
    this.planetGroup.add(planetMesh, ringMesh);
    this.envGroup.add(this.planetGroup);

    // Secondary Distant Moon
    this.moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(62, 20, 20),
      new THREE.MeshStandardMaterial({ color: '#64748b', emissive: '#1e1b4b', roughness: 0.8 })
    );
    this.moonMesh.position.set(-340, -160, -640);
    this.envGroup.add(this.moonMesh);

    // 3-D Orbital Aether Warp Gate Rings scrolling overhead in Z-space
    this._bgRings = [];
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(320 + i * 55, 4.5, 8, 56),
        new THREE.MeshBasicMaterial({
          color: i % 2 === 0 ? '#38f2ff' : '#a855f7',
          transparent: true,
          opacity: 0.22,
          blending: THREE.AdditiveBlending,
        })
      );
      ring.position.set(0, 60, -450 - i * 320);
      ring.rotation.x = Math.PI * 0.38;
      this.envGroup.add(ring);
      this._bgRings.push(ring);
    }

    // 3-D Background Floating Asteroids
    this._bgAsteroids = [];
    const bgAstMat = new THREE.MeshStandardMaterial({ color: '#475569', roughness: 0.85, metalness: 0.2 });
    const bgAstGeo = new THREE.IcosahedronGeometry(22, 0);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(bgAstGeo, bgAstMat);
      m.position.set((Math.random() - 0.5) * 1400, (Math.random() - 0.5) * 900, -240 - Math.random() * 680);
      const s = 0.5 + Math.random() * 1.4;
      m.scale.set(s, s * 0.8, s * 1.1);
      m.userData.rotSpeed = (Math.random() - 0.5) * 1.1;
      m.userData.drift = 25 + Math.random() * 45;
      this.envGroup.add(m);
      this._bgAsteroids.push(m);
    }
  }

  _buildPlayerMesh() {
    this.playerGroup = new THREE.Group();
    this.scene.add(this.playerGroup);

    // Sculpted metallic stealth interceptor body (pointing +X in local coords so rotation.z = -angle aligns 1:1!)
    this._hullMat = new THREE.MeshStandardMaterial({
      color: '#e2e8f0',
      emissive: '#082f49',
      emissiveIntensity: 0.55,
      metalness: 0.82,
      roughness: 0.22,
    });
    this._accentMat = new THREE.MeshStandardMaterial({
      color: '#38f2ff',
      emissive: '#38f2ff',
      emissiveIntensity: 0.85,
      metalness: 0.65,
      roughness: 0.25,
    });

    // Forward delta fuselage nose
    const nose = new THREE.Mesh(new THREE.ConeGeometry(8.5, 36, 4), this._hullMat);
    nose.rotation.z = -Math.PI * 0.5;
    nose.scale.set(1.0, 1.0, 0.45);
    nose.position.set(4, 0, 0);
    this.playerGroup.add(nose);

    // Sculpted swept delta wings
    const wingShape = new THREE.Shape();
    wingShape.moveTo(14, 0);
    wingShape.lineTo(-14, 24);
    wingShape.lineTo(-18, 18);
    wingShape.lineTo(-10, 4);
    wingShape.lineTo(-10, -4);
    wingShape.lineTo(-18, -18);
    wingShape.lineTo(-14, -24);
    wingShape.closePath();
    const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 3, bevelEnabled: true, bevelThickness: 0.8, bevelSize: 0.8, bevelSegments: 2 });
    wingGeo.translate(0, 0, -1.5);
    const wings = new THREE.Mesh(wingGeo, this._hullMat);
    this.playerGroup.add(wings);

    // Glowing wingtip trim strips
    for (const side of [-1, 1]) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(16, 2.2, 3.6), this._accentMat);
      trim.position.set(-4, side * 14, 0.5);
      trim.rotation.z = side * 0.52;
      this.playerGroup.add(trim);

      // Wing laser cannons
      const cannon = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 16, 6), this._accentMat);
      cannon.rotation.z = Math.PI * 0.5;
      cannon.position.set(8, side * 8.5, -1);
      this.playerGroup.add(cannon);
    }

    // Translucent cyan cockpit canopy
    const canopy = new THREE.Mesh(
      new THREE.SphereGeometry(5.2, 12, 10),
      new THREE.MeshPhysicalMaterial({
        color: '#bae6fd',
        emissive: '#0284c7',
        emissiveIntensity: 0.65,
        metalness: 0.2,
        roughness: 0.1,
        transmission: 0.35,
      })
    );
    canopy.scale.set(2.1, 0.85, 0.8);
    canopy.position.set(2, 0, 3.2);
    this.playerGroup.add(canopy);

    // 4 Glowing Exhaust Thruster Plume Cones
    this._thrusterCones = [];
    const nozzleOffsets = [
      [-14, -6.5, 2.6],
      [-14, 6.5, 2.6],
      [-12, -13.5, 1.8],
      [-12, 13.5, 1.8],
    ];
    for (const [nx, ny, nr] of nozzleOffsets) {
      const coneGeo = new THREE.ConeGeometry(nr, 24, 8);
      coneGeo.translate(0, -12, 0);
      coneGeo.rotateZ(Math.PI * 0.5);
      const coneMat = new THREE.MeshBasicMaterial({
        color: '#38f2ff',
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(nx, ny, 0);
      this.playerGroup.add(cone);
      this._thrusterCones.push(cone);
    }

    // 3-D Energy Shield / Atom Invuln Sphere
    this._shieldSphere = new THREE.Mesh(
      new THREE.IcosahedronGeometry(26, 1),
      new THREE.MeshBasicMaterial({
        color: '#38f2ff',
        wireframe: true,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
      })
    );
    this._shieldSphere.visible = false;
    this.playerGroup.add(this._shieldSphere);

    // 2 Orbiting 3-D Wingman Drones
    this._drones = [];
    for (let i = 0; i < 2; i++) {
      const dr = new THREE.Mesh(
        new THREE.OctahedronGeometry(5.5, 0),
        new THREE.MeshStandardMaterial({ color: '#00ffe5', emissive: '#00ffe5', emissiveIntensity: 0.8, metalness: 0.7, roughness: 0.2 })
      );
      dr.visible = false;
      this.scene.add(dr);
      this._drones.push(dr);
    }

    // 3-D Mega Laser Beam
    const beamGeo = new THREE.CylinderGeometry(8, 11, 1400, 12);
    beamGeo.translate(0, 700, 0);
    beamGeo.rotateZ(-Math.PI * 0.5);
    this._megaLaser = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({
        color: '#38f2ff',
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    this._megaLaser.visible = false;
    this.scene.add(this._megaLaser);
  }

  _buildEnemyMesh(e) {
    const group = new THREE.Group();
    const col = e.color || '#ff4fd8';
    const mat = new THREE.MeshStandardMaterial({
      color: e.type === 'asteroid' ? '#64748b' : '#cbd5e1',
      emissive: col,
      emissiveIntensity: e.type === 'asteroid' ? 0.12 : 0.72,
      metalness: e.type === 'asteroid' ? 0.15 : 0.72,
      roughness: e.type === 'asteroid' ? 0.88 : 0.26,
    });
    const r = Math.max(8, e.radius || 14);

    if (e.type === 'asteroid') {
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), mat);
      group.add(rock);
    } else if (e.type === 'heavy' || e.type === 'juggernaut' || e.type === 'armored') {
      const core = new THREE.Mesh(new THREE.BoxGeometry(r * 1.4, r * 1.35, r * 0.65), mat);
      const turret = new THREE.Mesh(
        new THREE.TorusGeometry(r * 0.78, r * 0.16, 6, 16),
        new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.9, metalness: 0.8 })
      );
      group.add(core, turret);
    } else if (e.type === 'carrier' || e.type === 'shield_carrier' || e.type === 'commander') {
      const hull = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.8, r * 0.6, 8), mat);
      hull.rotation.x = Math.PI * 0.5;
      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(r * 1.05, 2.5, 6, 20),
        new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.75 })
      );
      group.add(hull, halo);
    } else if (e.type === 'viper' || e.type === 'charger' || e.type === 'sniper' || e.type === 'phantom') {
      const dart = new THREE.Mesh(new THREE.ConeGeometry(r * 0.72, r * 2.1, 4), mat);
      dart.rotation.z = -Math.PI * 0.5;
      dart.scale.set(1, 1, 0.5);
      group.add(dart);
    } else if (e.type === 'mine_layer' || e.type === 'burner' || e.type === 'splitter') {
      const mine = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.85, 0), mat);
      group.add(mine);
    } else {
      // Drone, Swarmer, Mirror, Repair, Phase, Bomber
      const body = new THREE.Mesh(new THREE.OctahedronGeometry(r * 0.82, 0), mat);
      body.scale.set(1.25, 0.95, 0.65);
      const wing = new THREE.Mesh(new THREE.BoxGeometry(r * 0.6, r * 1.65, r * 0.22), mat);
      group.add(body, wing);
    }

    if (e.isElite) {
      const crown = new THREE.Mesh(
        new THREE.TorusGeometry(r * 1.35, 2.2, 6, 18),
        new THREE.MeshBasicMaterial({ color: '#ffd700', transparent: true, opacity: 0.85 })
      );
      group.add(crown);
    }

    group.userData.hullMat = mat;
    group.userData.baseEmissive = col;
    this.scene.add(group);
    return group;
  }

  _buildBossMesh(boss) {
    const group = new THREE.Group();
    const r = Math.max(36, boss.radius || 52);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: '#1e293b',
      emissive: '#ff2d95',
      emissiveIntensity: 0.55,
      metalness: 0.85,
      roughness: 0.22,
    });
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#ff385c',
      emissive: '#ff385c',
      emissiveIntensity: 1.4,
      metalness: 0.4,
      roughness: 0.1,
    });

    const centralHull = new THREE.Mesh(new THREE.BoxGeometry(r * 1.45, r * 1.9, r * 0.75), bodyMat);
    const prow = new THREE.Mesh(new THREE.ConeGeometry(r * 0.72, r * 1.3, 6), bodyMat);
    prow.rotation.x = Math.PI * 0.5;
    prow.position.set(0, -r * 0.9, 0);

    const core = new THREE.Mesh(new THREE.SphereGeometry(r * 0.42, 18, 18), coreMat);
    core.position.set(0, 0, r * 0.28);

    const ring1 = new THREE.Mesh(
      new THREE.TorusGeometry(r * 1.35, 3.8, 8, 36),
      new THREE.MeshBasicMaterial({ color: '#ff3df2', transparent: true, opacity: 0.7 })
    );
    const ring2 = new THREE.Mesh(
      new THREE.TorusGeometry(r * 1.6, 2.6, 8, 36),
      new THREE.MeshBasicMaterial({ color: '#38f2ff', transparent: true, opacity: 0.55 })
    );
    ring2.rotation.x = Math.PI * 0.35;

    for (const side of [-1, 1]) {
      const pylon = new THREE.Mesh(new THREE.BoxGeometry(r * 0.65, r * 1.3, r * 0.45), bodyMat);
      pylon.position.set(side * r * 1.05, r * 0.15, 0);
      group.add(pylon);
    }

    group.add(centralHull, prow, core, ring1, ring2);
    group.userData = { bodyMat, coreMat, ring1, ring2, core };
    this.scene.add(group);
    return group;
  }

  _buildPowerUpMesh(pu) {
    const cfg = PowerUp.CONFIG[pu.type] || PowerUp.CONFIG.spread;
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: cfg.color,
      emissive: cfg.color,
      emissiveIntensity: 0.95,
      metalness: 0.78,
      roughness: 0.18,
    });

    if (pu.type === 'coin') {
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 3.2, 18), mat);
      coin.rotation.x = Math.PI * 0.5;
      group.add(coin);
    } else if (pu.type === 'magnet') {
      const mag = new THREE.Mesh(new THREE.TorusGeometry(9, 2.8, 8, 18, Math.PI * 1.4), mat);
      group.add(mag);
    } else if (pu.type === 'speed') {
      const chev = new THREE.Mesh(new THREE.ConeGeometry(8, 16, 4), mat);
      group.add(chev);
    } else {
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(11, 0), mat);
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(14, 1.5, 6, 20),
        new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 0.65 })
      );
      group.add(gem, ring);
    }
    this.scene.add(group);
    return group;
  }

  _getProjMesh(idx, color, kind) {
    while (this._projPool.length <= idx) {
      const mesh = new THREE.Mesh(
        this._projGeoLaser,
        new THREE.MeshBasicMaterial({ color: '#38f2ff' })
      );
      this.scene.add(mesh);
      this._projPool.push(mesh);
    }
    const mesh = this._projPool[idx];
    const targetGeo = kind === 'missile' ? this._projGeoMissile : (kind === 'plasma' || kind === 'orb' ? this._projGeoPlasma : this._projGeoLaser);
    if (mesh.geometry !== targetGeo) mesh.geometry = targetGeo;
    mesh.material.color.set(color || '#38f2ff');
    mesh.visible = true;
    return mesh;
  }

  // =========================================================================
  // 3-D VOLUMETRIC EXPLOSION, DEBRIS SHARDS & SHOCKWAVE HOOKS
  // =========================================================================
  spawnExplosion(x, y, color = '#ff385c', scale = 1.0) {
    if (!this.isReady) return;
    const x3 = x - this.width * 0.5;
    const y3 = -(y - this.height * 0.5);

    // 1. Expanding incandescent 3-D fireball core
    const ball = new THREE.Mesh(
      this._fireGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ball.position.set(x3, y3, 4);
    const startR = 6 * scale;
    ball.scale.setScalar(startR);
    this.scene.add(ball);
    this._fxList.push({
      mesh: ball,
      kind: 'fireball',
      age: 0,
      maxAge: 0.42 + scale * 0.08,
      startR,
      endR: 34 * scale,
      vx: 0,
      vy: 0,
      vz: 18,
    });

    // 2. Tumbling 3-D metallic hull shards & sparks
    const count = this.performanceMode ? 4 : Math.min(18, Math.round(7 * scale));
    for (let i = 0; i < count; i++) {
      const shard = new THREE.Mesh(
        this._shardGeo,
        new THREE.MeshBasicMaterial({
          color: i % 3 === 0 ? '#ffffff' : i % 2 === 0 ? '#fbbf24' : color,
          transparent: true,
          opacity: 0.95,
        })
      );
      shard.position.set(x3, y3, 2);
      const sc = (0.45 + Math.random() * 0.7) * Math.min(2.0, scale);
      shard.scale.setScalar(sc);
      this.scene.add(shard);
      const a = Math.random() * Math.PI * 2;
      const spd = (90 + Math.random() * 210) * Math.min(1.6, scale);
      this._fxList.push({
        mesh: shard,
        kind: 'shard',
        age: 0,
        maxAge: 0.45 + Math.random() * 0.35,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        vz: (Math.random() - 0.35) * 190,
        rx: (Math.random() - 0.5) * 14,
        ry: (Math.random() - 0.5) * 14,
      });
    }

    // Brief point flash
    if (this.flashLight) {
      this.flashLight.position.set(x3, y3, 45);
      this.flashLight.color.set(color);
      this.flashLight.intensity = Math.min(8, 2.8 * scale);
    }
  }

  spawnShockwave(x, y, color = '#38f2ff', maxRadius = 80) {
    if (!this.isReady) return;
    const x3 = x - this.width * 0.5;
    const y3 = -(y - this.height * 0.5);
    const ring = new THREE.Mesh(
      this._ringGeo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.85,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
    );
    ring.position.set(x3, y3, 2);
    ring.scale.setScalar(8);
    this.scene.add(ring);
    this._fxList.push({
      mesh: ring,
      kind: 'ring',
      age: 0,
      maxAge: 0.45,
      endR: Math.max(24, maxRadius),
    });
  }

  spawnSparks(x, y, color = '#38f2ff', count = 5, speed = 150) {
    if (!this.isReady || this.performanceMode) return;
    const x3 = x - this.width * 0.5;
    const y3 = -(y - this.height * 0.5);
    const n = Math.min(8, count);
    for (let i = 0; i < n; i++) {
      const shard = new THREE.Mesh(
        this._shardGeo,
        new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9 })
      );
      shard.position.set(x3, y3, 2);
      shard.scale.setScalar(0.35);
      this.scene.add(shard);
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.5 + Math.random() * 0.8);
      this._fxList.push({
        mesh: shard,
        kind: 'shard',
        age: 0,
        maxAge: 0.26 + Math.random() * 0.16,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        vz: (Math.random() - 0.5) * 140,
        rx: 10,
        ry: 10,
      });
    }
  }

  resize(width, height, dpr = 1) {
    if (!this.isReady) return;
    this.width = Math.max(320, width);
    this.height = Math.max(240, height);
    this.dpr = Math.min(2, Math.max(1, dpr));
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  setPerformanceMode(enabled) {
    this.performanceMode = Boolean(enabled);
  }

  setVfxTier(tier) {
    this.vfxTier = tier || 'HIGH';
  }

  _to3D(x, y) {
    return [x - this.width * 0.5, -(y - this.height * 0.5)];
  }

  render(game, renderer2D) {
    if (!this.isReady) return;

    const now = (typeof performance !== 'undefined' ? performance.now() : Date.now()) * 0.001;
    const dt = this._lastTime ? Math.min(0.05, Math.max(0.001, now - this._lastTime)) : 0.016;
    this._lastTime = now;

    // 1. Update 5-World Lighting & Background Theme
    const wave = game.waveManager?.wave || 1;
    const worldIdx = Math.max(1, Math.min(5, Math.ceil(wave / 10)));
    const wMeta = WORLDS[worldIdx - 1] || WORLDS[0];
    if (this._worldIdx !== worldIdx) {
      this._worldIdx = worldIdx;
      const bgCol = new THREE.Color(wMeta.bgTint || '#040814').lerp(new THREE.Color('#02040a'), 0.62);
      this.scene.background = bgCol;
      this.scene.fog.color = bgCol;
      this.rimLight.color.set(wMeta.accent || '#a855f7');
    }
    this.rimLight.intensity = game.boss ? 2.1 : 1.45;
    if (this.flashLight && this.flashLight.intensity > 0) {
      this.flashLight.intensity = Math.max(0, this.flashLight.intensity - dt * 12);
    }

    // 2. Perspective Camera Mapping + Banking + Zoom + Shake
    const fovRad = (44 * Math.PI) / 180;
    const baseCamZ = (this.height * 0.5) / Math.tan(fovRad * 0.5);
    const camZoom = game.camera?.zoom || 1.0;
    const pl = game.player;
    const [px3, py3] = pl ? this._to3D(pl.x, pl.y) : [0, 0];

    let lookX = px3 * 0.04;
    let lookY = py3 * 0.04 + 10;
    let camX = px3 * 0.14;
    let camY = py3 * 0.12 - 52;
    if (game.camera?.cinematicFocus) {
      const [fx3, fy3] = this._to3D(game.camera.cinematicFocus.x, game.camera.cinematicFocus.y);
      lookX = fx3 * 0.85;
      lookY = fy3 * 0.85;
      camX = fx3 * 0.6;
      camY = fy3 * 0.6 - 20;
    }

    if (renderer2D && renderer2D._shakeTime > 0) {
      const decay = renderer2D._shakeTime / (renderer2D._shakeMaxTime || 0.2);
      const mag = (renderer2D._shakeMag || 0) * decay;
      camX += (Math.random() - 0.5) * mag * 1.4;
      camY += (Math.random() - 0.5) * mag * 1.4;
    }

    this.camera.position.set(camX, camY, baseCamZ / Math.max(0.75, camZoom));
    this.camera.lookAt(lookX, lookY, 0);

    // 3. Animate 3-D Cosmic Environment (Star Z tunnel + Planets + Warp Gate Torus Rings)
    const flightSpd = game.background?.flightSpeed || 1.0;
    const starPos = this.starPoints.geometry.attributes.position;
    const starArr = starPos.array;
    const velX = pl ? (pl.vx || 0) * 0.05 : 0;
    const velY = pl ? -(pl.vy || 0) * 0.05 : 0;
    for (let i = 0; i < starArr.length; i += 3) {
      starArr[i] -= velX * dt;
      starArr[i + 1] -= (125 * flightSpd + velY) * dt;
      starArr[i + 2] += 110 * flightSpd * dt;
      if (starArr[i + 2] > -60 || starArr[i + 1] < -1200) {
        starArr[i] = (Math.random() - 0.5) * 3200;
        starArr[i + 1] = 1100 + Math.random() * 200;
        starArr[i + 2] = -1800;
      }
    }
    starPos.needsUpdate = true;

    this.planetGroup.rotation.y += dt * 0.06;
    this.moonMesh.rotation.y -= dt * 0.09;
    for (const ring of this._bgRings) {
      ring.position.z += 155 * flightSpd * dt;
      ring.rotation.z += dt * 0.18;
      if (ring.position.z > -110) {
        ring.position.z = -1700;
      }
    }
    for (const ast of this._bgAsteroids) {
      ast.rotation.x += ast.userData.rotSpeed * dt;
      ast.rotation.y += ast.userData.rotSpeed * 0.8 * dt;
      ast.position.y -= ast.userData.drift * flightSpd * dt;
      if (ast.position.y < -520) ast.position.y = 520;
    }

    // 4. Sync 3-D Player Ship, Banking, Trails, Shield Dome, Drones & Mega Laser
    if (pl && game.state !== 'GAME_OVER') {
      this.playerGroup.visible = true;
      this.playerGroup.position.set(px3, py3, 6);
      const hitFlash = (pl.hitFlashTimer || 0) > 0;
      this._hullMat.emissive.set(hitFlash ? '#ffffff' : '#082f49');
      this._hullMat.emissiveIntensity = hitFlash ? 1.8 : 0.55;

      const skinMap = { cyan: '#38f2ff', gold: '#ffd700', crimson: '#ff385c', void: '#a855f7', emerald: '#42ff9e' };
      const skCol = skinMap[pl.skin] || '#38f2ff';
      this._accentMat.color.set(skCol);
      this._accentMat.emissive.set(skCol);

      // Physical 3-D roll & heading alignment
      this.playerGroup.rotation.z = -(pl.angle || -Math.PI * 0.5);
      this.playerGroup.rotation.x = Math.max(-0.52, Math.min(0.52, (pl.vx || 0) * 0.0011));
      this.playerGroup.rotation.y = Math.max(-0.28, Math.min(0.28, -(pl.vy || 0) * 0.0007));

      const trDef = (Storage.SHIP_TRAILS || []).find((t) => t.id === (game.shipTrailId || 'ion_cyan')) || { color: '#38f2ff' };
      const plume = Math.max(0.45, (pl.thrustIntensity || 0.5) + (pl.dashTimer > 0 ? 1.15 : 0) + ((pl.speedBoostTimer || 0) > 0 ? 0.45 : 0));
      for (const cone of this._thrusterCones) {
        cone.scale.x = plume * (0.85 + Math.random() * 0.3);
        cone.material.color.set(pl.dashTimer > 0 ? '#f472d0' : trDef.color);
      }

      if (pl.atomShieldActive || (pl.atomShieldTimer || 0) > 0 || (pl.invulnTimer || 0) > 0) {
        this._shieldSphere.visible = true;
        this._shieldSphere.rotation.y += dt * 2.2;
        this._shieldSphere.rotation.x += dt * 1.4;
        this._shieldSphere.material.color.set(pl.atomShieldActive ? '#facc15' : '#38f2ff');
      } else {
        this._shieldSphere.visible = false;
      }

      this.playerLight.position.set(px3, py3, 45);
      this.playerLight.color.set(pl.dashTimer > 0 ? '#f472d0' : trDef.color);

      // Wingman Drones
      const dCnt = pl.wingmanDrones || 0;
      for (let d = 0; d < 2; d++) {
        const dm = this._drones[d];
        if (d < dCnt) {
          dm.visible = true;
          const da = (pl.droneOrbitAngle || 0) + d * Math.PI;
          dm.position.set(px3 + Math.cos(da) * 32, py3 - Math.sin(da) * 32, 12);
          dm.rotation.y += dt * 3;
        } else {
          dm.visible = false;
        }
      }

      // Mega Laser 3-D Cylinder
      if (game.state === 'PLAYING' && pl.laserActive) {
        this._megaLaser.visible = true;
        this._megaLaser.position.set(px3, py3, 6);
        this._megaLaser.rotation.z = -(pl.angle || -Math.PI * 0.5);
        this._megaLaser.scale.y = 0.85 + Math.sin(now * 45) * 0.25;
      } else {
        this._megaLaser.visible = false;
      }
    } else {
      this.playerGroup.visible = false;
      this._megaLaser.visible = false;
      for (const dm of this._drones) dm.visible = false;
    }

    // 5. Sync 3-D Enemies
    const activeEnemies = new Set(game.enemies || []);
    for (const [e, mesh] of this._enemyMeshes) {
      if (!activeEnemies.has(e)) {
        this.scene.remove(mesh);
        this._enemyMeshes.delete(e);
      }
    }
    for (const e of activeEnemies) {
      let mesh = this._enemyMeshes.get(e);
      if (!mesh) {
        mesh = this._buildEnemyMesh(e);
        this._enemyMeshes.set(e, mesh);
      }
      const [ex3, ey3] = this._to3D(e.x, e.y);
      mesh.position.set(ex3, ey3, e.type === 'asteroid' ? 0 : 8);
      if (e.type === 'asteroid') {
        mesh.rotation.x += dt * 1.1;
        mesh.rotation.y += dt * 1.4;
      } else {
        mesh.rotation.z = -(e.angle || Math.PI * 0.5);
        mesh.rotation.x = Math.sin(now * 3 + (e.x || 0) * 0.02) * 0.18;
      }
      const hm = mesh.userData.hullMat;
      if (hm) {
        const flash = (e.hitFlashTimer || 0) > 0;
        hm.emissive.set(flash ? '#ffffff' : mesh.userData.baseEmissive);
        hm.emissiveIntensity = flash ? 2.2 : (e.telegraphTimer > 0 ? 1.5 : 0.72);
      }
    }

    // 6. Sync 3-D Boss Capital Ship
    if (game.boss && game.boss.hp > 0) {
      if (!this._bossGroup || this._bossId !== game.boss) {
        if (this._bossGroup) this.scene.remove(this._bossGroup);
        this._bossGroup = this._buildBossMesh(game.boss);
        this._bossId = game.boss;
      }
      const [bx3, by3] = this._to3D(game.boss.x, game.boss.y);
      this._bossGroup.position.set(bx3, by3, 18);
      this._bossGroup.rotation.y = Math.sin(now * 1.1) * 0.16;
      const ud = this._bossGroup.userData;
      ud.ring1.rotation.z += dt * 1.6;
      ud.ring2.rotation.y -= dt * 2.1;
      const phaseColors = ['#ff3df2', '#fbbf24', '#f97316', '#ef4444'];
      const pCol = phaseColors[Math.max(0, Math.min(3, (game.boss.phase || 1) - 1))];
      ud.coreMat.emissive.set(pCol);
      ud.bodyMat.emissive.set((game.boss.hitFlashTimer || 0) > 0 ? '#ffffff' : pCol);
      ud.bodyMat.emissiveIntensity = (game.boss.hitFlashTimer || 0) > 0 ? 1.8 : 0.55;
    } else if (this._bossGroup) {
      this.scene.remove(this._bossGroup);
      this._bossGroup = null;
      this._bossId = null;
    }

    // 7. Sync 3-D PowerUps
    const activePus = new Set(game.powerUps || []);
    for (const [pu, mesh] of this._powerUpMeshes) {
      if (!activePus.has(pu)) {
        this.scene.remove(mesh);
        this._powerUpMeshes.delete(pu);
      }
    }
    for (const pu of activePus) {
      let mesh = this._powerUpMeshes.get(pu);
      if (!mesh) {
        mesh = this._buildPowerUpMesh(pu);
        this._powerUpMeshes.set(pu, mesh);
      }
      const [ux3, uy3] = this._to3D(pu.x, pu.y);
      mesh.position.set(ux3, uy3, 8 + Math.sin(now * 4 + (pu.pulse || 0)) * 4);
      mesh.rotation.y += dt * 3.0;
      mesh.rotation.x += dt * 1.1;
    }

    // 8. Sync 3-D Environmental Hazards (Black Holes, Scan Beams, Meteors) & Extraction Warp Portal
    const activeHz = new Set(game.envHazards || []);
    for (const [hz, mesh] of this._hazardMeshes) {
      if (!activeHz.has(hz)) {
        this.scene.remove(mesh);
        this._hazardMeshes.delete(hz);
      }
    }
    for (const hz of activeHz) {
      let mesh = this._hazardMeshes.get(hz);
      if (!mesh) {
        mesh = new THREE.Group();
        if (hz.kind === 'gravity_pulse') {
          const core = new THREE.Mesh(
            new THREE.SphereGeometry(18, 16, 16),
            new THREE.MeshBasicMaterial({ color: '#020206' })
          );
          const disk = new THREE.Mesh(
            new THREE.TorusGeometry(Math.max(30, (hz.radius || 120) * 0.45), 6, 8, 32),
            new THREE.MeshBasicMaterial({ color: '#a855f7', transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending })
          );
          disk.rotation.x = Math.PI * 0.35;
          mesh.add(core, disk);
          mesh.userData.disk = disk;
        } else if (hz.kind === 'meteor') {
          const boulder = new THREE.Mesh(
            new THREE.IcosahedronGeometry(hz.radius || 22, 1),
            new THREE.MeshStandardMaterial({ color: '#9a3412', emissive: '#ea580c', emissiveIntensity: 0.9, roughness: 0.75 })
          );
          mesh.add(boulder);
        } else if (hz.kind === 'scan_beam') {
          const len = hz.isHorizontal ? this.width * 1.1 : this.height * 1.1;
          const beam = new THREE.Mesh(
            new THREE.CylinderGeometry(hz.halfWidth || 16, hz.halfWidth || 16, len, 10),
            new THREE.MeshBasicMaterial({ color: '#ff385c', transparent: true, opacity: 0.38, blending: THREE.AdditiveBlending })
          );
          if (hz.isHorizontal) beam.rotation.z = Math.PI * 0.5;
          mesh.add(beam);
          mesh.userData.beam = beam;
        }
        this.scene.add(mesh);
        this._hazardMeshes.set(hz, mesh);
      }
      if (hz.kind === 'scan_beam') {
        const [bx3, by3] = hz.isHorizontal ? [0, -(hz.pos - this.height * 0.5)] : [hz.pos - this.width * 0.5, 0];
        mesh.position.set(bx3, by3, 4);
        if (mesh.userData.beam) mesh.userData.beam.material.opacity = hz.warnTimer > 0 ? 0.14 : 0.48;
      } else {
        const [hx3, hy3] = this._to3D(hz.x, hz.y);
        mesh.position.set(hx3, hy3, 6);
        mesh.visible = hz.warnTimer <= 0 || hz.kind === 'gravity_pulse';
        if (hz.kind === 'meteor') {
          mesh.rotation.x += dt * 3.2;
          mesh.rotation.y += dt * 2.8;
        } else if (mesh.userData.disk) {
          mesh.userData.disk.rotation.z += dt * 3.8;
        }
      }
    }

    if (game.levelExtractPortal) {
      if (!this._extractPortal) {
        this._extractPortal = new THREE.Group();
        const outer = new THREE.Mesh(
          new THREE.TorusGeometry(40, 4, 8, 32),
          new THREE.MeshBasicMaterial({ color: '#7df9ff', blending: THREE.AdditiveBlending })
        );
        const inner = new THREE.Mesh(
          new THREE.TorusGeometry(28, 3, 8, 28),
          new THREE.MeshBasicMaterial({ color: '#e879f9', blending: THREE.AdditiveBlending })
        );
        this._extractPortal.add(outer, inner);
        this.scene.add(this._extractPortal);
      }
      this._extractPortal.visible = true;
      const [pxp, pyp] = this._to3D(game.levelExtractPortal.x, game.levelExtractPortal.y);
      this._extractPortal.position.set(pxp, pyp, 14);
      this._extractPortal.children[0].rotation.z += dt * 3.0;
      this._extractPortal.children[1].rotation.z -= dt * 4.5;
      this._extractPortal.children[1].rotation.x = Math.sin(now * 2) * 0.5;
    } else if (this._extractPortal) {
      this._extractPortal.visible = false;
    }

    // 9. Sync 3-D Projectiles Pool
    const projs = game.projectiles?.active || [];
    let usedIdx = 0;
    for (let i = 0; i < projs.length; i++) {
      const p = projs[i];
      if (!p || p.life <= 0) continue;
      const pm = this._getProjMesh(usedIdx++, p.color, p.kind);
      const [x3, y3] = this._to3D(p.x, p.y);
      pm.position.set(x3, y3, 5);
      pm.rotation.z = -Math.atan2(p.vy || 0, p.vx || 1);
    }
    for (let j = usedIdx; j < this._projPool.length; j++) {
      this._projPool[j].visible = false;
    }

    // 10. Sync 3-D Nuclear Missile & Mushroom Cloud
    if (game.nuclearMissile) {
      if (!this._nukeGroup) {
        this._nukeGroup = new THREE.Mesh(
          new THREE.ConeGeometry(8, 32, 8),
          new THREE.MeshStandardMaterial({ color: '#f8fafc', emissive: '#ff9f1c', emissiveIntensity: 1.2, metalness: 0.8 })
        );
        this.scene.add(this._nukeGroup);
      }
      this._nukeGroup.visible = true;
      const [nx3, ny3] = this._to3D(game.nuclearMissile.x, game.nuclearMissile.y);
      this._nukeGroup.position.set(nx3, ny3, 24);
    } else if (this._nukeGroup) {
      this._nukeGroup.visible = false;
    }

    if (game.mushroomBlast) {
      if (!this._mushroomGroup) {
        this._mushroomGroup = new THREE.Group();
        const cap = new THREE.Mesh(
          new THREE.SphereGeometry(1, 20, 16),
          new THREE.MeshBasicMaterial({ color: '#ff9f1c', transparent: true, opacity: 0.78, blending: THREE.AdditiveBlending })
        );
        const waveRing = new THREE.Mesh(
          new THREE.TorusGeometry(1, 0.04, 8, 40),
          new THREE.MeshBasicMaterial({ color: '#38f2ff', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending })
        );
        this._mushroomGroup.add(cap, waveRing);
        this.scene.add(this._mushroomGroup);
      }
      const mb = game.mushroomBlast;
      this._mushroomGroup.visible = true;
      const [mx3, my3] = this._to3D(mb.x, mb.y);
      this._mushroomGroup.position.set(mx3, my3, 20);
      const frac = Math.min(1, mb.age / (mb.duration || 5));
      const capR = Math.max(20, (mb.maxCapRadius || 220) * Math.min(1, mb.age * 1.4));
      this._mushroomGroup.children[0].scale.set(capR, capR * 0.72, capR * 0.72);
      this._mushroomGroup.children[0].position.y = Math.min(mb.maxHeight || 280, mb.age * 110);
      this._mushroomGroup.children[0].material.opacity = Math.max(0, 0.78 * (1 - frac));
      this._mushroomGroup.children[1].scale.setScalar(Math.max(24, mb.waveRadius || 40));
      this._mushroomGroup.children[1].material.opacity = Math.max(0, 0.85 * (1 - frac));
    } else if (this._mushroomGroup) {
      this._mushroomGroup.visible = false;
    }

    // 11. Advance & Clean Up 3-D Explosion Fireballs, Shards & Shockwaves
    for (let i = this._fxList.length - 1; i >= 0; i--) {
      const fx = this._fxList[i];
      fx.age += dt;
      const prog = Math.min(1, fx.age / fx.maxAge);
      if (prog >= 1) {
        this.scene.remove(fx.mesh);
        fx.mesh.material?.dispose?.();
        this._fxList.splice(i, 1);
        continue;
      }
      if (fx.kind === 'fireball') {
        const sc = fx.startR + (fx.endR - fx.startR) * (1 - Math.pow(1 - prog, 2));
        fx.mesh.scale.setScalar(sc);
        fx.mesh.position.z += fx.vz * dt;
        fx.mesh.material.opacity = Math.max(0, 0.9 * (1 - prog));
      } else if (fx.kind === 'ring') {
        const sc = 8 + fx.endR * (1 - Math.pow(1 - prog, 2.2));
        fx.mesh.scale.setScalar(sc);
        fx.mesh.material.opacity = Math.max(0, 0.85 * (1 - prog));
      } else {
        fx.mesh.position.x += fx.vx * dt;
        fx.mesh.position.y -= fx.vy * dt;
        fx.mesh.position.z += fx.vz * dt;
        fx.mesh.rotation.x += fx.rx * dt;
        fx.mesh.rotation.y += fx.ry * dt;
        fx.mesh.material.opacity = Math.max(0, 0.95 * (1 - prog));
      }
    }

    this.renderer.render(this.scene, this.camera);
  }
}
