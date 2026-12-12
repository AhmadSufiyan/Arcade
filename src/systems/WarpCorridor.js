/**
 * 3D Perspective Space Lane-Dodge Sequence ("Hyperspace Asteroid Rift").
 * Projects 3 deep-space flight trajectories (-1, 0, +1) from a vanishing-point
 * wormhole vortex toward the player starfighter, spawning slalom void asteroids,
 * jumpable solar-plasma arcs (Boost-Hop), and Aether star-core trails.
 */
export class WarpCorridor {
  static LANES = [-1, 0, 1];
  static HOP_DURATION = 0.52;

  /**
   * Project 3D lane coordinates (lane in [-1.5..1.5], depth z in [0..1.2]) to 2D canvas coordinates.
   * @param {number} lane
   * @param {number} z
   * @param {number} width
   * @param {number} height
   * @param {number} [camLaneOffset]
   */
  static project(lane, z, width, height, camLaneOffset = 0) {
    const w = Math.max(320, width || 640);
    const h = Math.max(240, height || 480);
    const clampedZ = Math.max(-0.08, z);
    const persp = 1 / (1 + Math.max(0, clampedZ) * 5.2);
    const vpX = w * 0.5 - camLaneOffset * Math.min(34, w * 0.045);
    const vpY = h * 0.28;
    const floorY = h * 0.86;
    const halfCorridorW = Math.min(w * 0.44, 240);
    const laneSpan = halfCorridorW * 0.64;
    const x = vpX + (lane - camLaneOffset * 0.16) * laneSpan * persp;
    const y = vpY + (floorY - vpY) * persp;
    return {
      x,
      y,
      persp,
      vpX,
      vpY,
      floorY,
      halfCorridorW,
      laneWidth: laneSpan * persp,
    };
  }

  constructor({ wave = 1, duration = 8.5, deferWaveChoices = false } = {}) {
    this.wave = Math.max(1, Number(wave) || 1);
    this.duration = Math.max(0.5, Number(duration) || 8.5);
    this.deferWaveChoices = Boolean(deferWaveChoices);

    this.elapsed = 0;
    this.playerLane = 0;
    this.playerLanePos = 0;
    this.bankAngle = 0;
    this.hopTimer = 0;
    this.hopHeight = 0;
    this.invulnTimer = 0;
    this.gridOffset = 0;

    this.baseSpeed = Math.min(0.84, 0.56 + Math.min(15, this.wave) * 0.014);
    this.obstacles = [];
    this.coins = [];
    this._spawnCooldown = 0.28;
    this._patternIndex = 0;
    this._lastSafeLane = 0;
    this._nextId = 1;

    this.coinsCollected = 0;
    this.scrapEarned = 0;
    this.scoreEarned = 0;
    this.hitsTaken = 0;
    this.streak = 0;
    this.dodgedCount = 0;
    this.completed = false;
  }

  get remainingTime() {
    return Math.max(0, this.duration - this.elapsed);
  }

  get progress() {
    return Math.max(0, Math.min(1, this.elapsed / Math.max(0.1, this.duration)));
  }

  shiftLane(delta) {
    const next = Math.max(-1, Math.min(1, this.playerLane + (delta < 0 ? -1 : 1)));
    const changed = next !== this.playerLane;
    this.playerLane = next;
    return changed;
  }

  setTargetLane(lane) {
    const clamped = Math.max(-1, Math.min(1, Math.round(lane)));
    const changed = clamped !== this.playerLane;
    this.playerLane = clamped;
    return changed;
  }

  triggerHop() {
    if (this.hopTimer > 0.06) return false;
    this.hopTimer = WarpCorridor.HOP_DURATION;
    return true;
  }

  _spawnCoinLine(lane, startZ = 1.02, count = 3, spacing = 0.085) {
    for (let i = 0; i < count; i++) {
      this.coins.push({
        id: this._nextId++,
        lane,
        z: startZ + i * spacing,
        collected: false,
        spin: i * 0.6,
      });
    }
  }

  _spawnAsteroid(lane, step = 0) {
    const id = this._nextId++;
    this.obstacles.push({
      id,
      kind: 'asteroid',
      lane,
      z: 1.04,
      rot: ((step * 1.37 + lane * 2.1 + id * 0.7) % (Math.PI * 2)),
      rotSpeed: ((step + id) % 2 === 0 ? 1 : -1) * (1.4 + (id % 3) * 0.45),
      seed: (id * 13 + step * 7) % 100,
      hit: false,
      cleared: false,
    });
  }

  _spawnPattern() {
    const step = this._patternIndex++;
    const safeCandidates = WarpCorridor.LANES.filter((l) => l !== this._lastSafeLane);
    const nextSafe = safeCandidates[(step + this.wave) % safeCandidates.length];
    const kindRoll = step % 4;

    if (kindRoll === 0) {
      // Single void asteroid blocking one flight vector + Aether cores guiding safe lane
      const blocked = this._lastSafeLane === 0 ? (step % 2 === 0 ? -1 : 1) : 0;
      this._spawnAsteroid(blocked, step);
      this._spawnCoinLine(nextSafe, 0.96, 3, 0.08);
    } else if (kindRoll === 1) {
      // Twin void asteroids leaving one guaranteed warp channel
      for (const l of WarpCorridor.LANES) {
        if (l !== nextSafe) {
          this._spawnAsteroid(l, step);
        }
      }
      this._spawnCoinLine(nextSafe, 0.96, 4, 0.075);
    } else if (kindRoll === 2) {
      // Solar-plasma arc spanning all 3 flight lanes (Boost-Hop over it!)
      for (const l of WarpCorridor.LANES) {
        this.obstacles.push({
          id: this._nextId++,
          kind: 'low_gate',
          lane: l,
          z: 1.04,
          hit: false,
          cleared: false,
        });
      }
      this._spawnCoinLine(this._lastSafeLane, 0.92, 3, 0.08);
    } else {
      // Diagonal asteroid field pair with star-core trail
      const altBlocked = nextSafe === -1 ? 1 : -1;
      this._spawnAsteroid(altBlocked, step);
      this._spawnAsteroid(0, step + 1);
      this._spawnCoinLine(nextSafe, 0.96, 3, 0.085);
    }

    this._lastSafeLane = nextSafe;
  }

  /**
   * Advance the 3D corridor simulation by dt seconds.
   * @param {number} dt
   * @param {{stepLeft?:boolean, stepRight?:boolean, directLane?:number|null, hopPressed?:boolean, isInvulnerable?:boolean}} [controls]
   * @param {{onLaneChange?:()=>void, onHop?:()=>void, onCoin?:(c:object)=>void, onHit?:(o:object)=>void, onDodge?:(o:object)=>void}} [callbacks]
   */
  update(dt, controls = {}, callbacks = {}) {
    if (this.completed) {
      return { done: true, perfect: this.hitsTaken === 0 };
    }
    const safeDt = Math.max(0, Math.min(0.1, Number(dt) || 0));
    this.elapsed += safeDt;

    if (controls.stepLeft) {
      if (this.shiftLane(-1)) callbacks.onLaneChange?.();
    } else if (controls.stepRight) {
      if (this.shiftLane(1)) callbacks.onLaneChange?.();
    } else if (typeof controls.directLane === 'number') {
      if (this.setTargetLane(controls.directLane)) callbacks.onLaneChange?.();
    }

    if (controls.hopPressed) {
      if (this.triggerHop()) callbacks.onHop?.();
    }

    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - safeDt);
    }

    // Smooth lateral lane interpolation + banking roll
    const prevPos = this.playerLanePos;
    const lerpRate = Math.min(1, safeDt * 15);
    this.playerLanePos += (this.playerLane - this.playerLanePos) * lerpRate;
    const laneVel = safeDt > 0 ? (this.playerLanePos - prevPos) / safeDt : 0;
    const targetBank = Math.max(-0.55, Math.min(0.55, laneVel * 0.095));
    this.bankAngle += (targetBank - this.bankAngle) * Math.min(1, safeDt * 14);

    // 3D vertical Boost-Hop arc (snappy lift-off curve for responsive vaulting)
    if (this.hopTimer > 0) {
      this.hopTimer = Math.max(0, this.hopTimer - safeDt);
      const hp = Math.max(0, Math.min(1, 1 - this.hopTimer / WarpCorridor.HOP_DURATION));
      this.hopHeight = Math.sin(Math.PI * Math.pow(hp, 0.72));
    } else {
      this.hopHeight = 0;
    }

    const speed = this.baseSpeed + this.progress * 0.22;
    this.gridOffset = (this.gridOffset + speed * safeDt * 3.2) % 1;

    // Spawn rhythmic obstacles while >= 1.15s remains so final second is a clean warp finish
    if (this.remainingTime > 1.15) {
      this._spawnCooldown -= speed * safeDt;
      if (this._spawnCooldown <= 0) {
        this._spawnPattern();
        this._spawnCooldown = 0.40;
      }
    }

    // Advance coins & collect
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const c = this.coins[i];
      c.z -= speed * safeDt;
      c.spin += safeDt * 7.5;
      if (!c.collected && c.z <= 0.14 && c.z >= 0.01 && Math.abs(c.lane - this.playerLanePos) <= 0.56) {
        c.collected = true;
        this.coinsCollected += 1;
        this.scrapEarned += 25;
        this.scoreEarned += 100;
        callbacks.onCoin?.(c);
      }
      if (c.collected || c.z < -0.05) {
        this.coins.splice(i, 1);
      }
    }

    // Advance obstacles & resolve collisions / dodges
    let rowClearedThisTick = false;
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      const obs = this.obstacles[i];
      obs.z -= speed * safeDt;
      if (obs.kind !== 'low_gate') {
        obs.rot = (obs.rot || 0) + (obs.rotSpeed || 1.6) * safeDt;
      }

      if (!obs.hit && obs.z <= 0.12 && obs.z >= 0.025) {
        const laneDist = Math.abs(obs.lane - this.playerLanePos);
        const collided = obs.kind === 'low_gate'
          ? laneDist <= 0.54 && this.hopHeight < 0.25
          : laneDist <= 0.46;

        if (collided) {
          obs.hit = true;
          if (!controls.isInvulnerable && this.invulnTimer <= 0) {
            this.hitsTaken += 1;
            this.streak = 0;
            this.invulnTimer = 0.85;
            callbacks.onHit?.(obs);
          }
        }
      }

      if (!obs.hit && !obs.cleared && obs.z < 0.025) {
        obs.cleared = true;
        if (!rowClearedThisTick) {
          rowClearedThisTick = true;
          this.dodgedCount += 1;
          this.streak += 1;
          this.scoreEarned += 50;
          callbacks.onDodge?.(obs);
        }
      }

      if (obs.z < -0.06) {
        this.obstacles.splice(i, 1);
      }
    }

    if (this.elapsed >= this.duration) {
      this.completed = true;
      return {
        done: true,
        perfect: this.hitsTaken === 0,
        coinsCollected: this.coinsCollected,
        scrapEarned: this.scrapEarned,
        scoreEarned: this.scoreEarned,
        hitsTaken: this.hitsTaken,
        dodgedCount: this.dodgedCount,
      };
    }

    return { done: false, perfect: this.hitsTaken === 0 };
  }
}
