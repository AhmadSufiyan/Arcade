/**
 * Soldier Of Galaxy — Mobile-Smooth 10-Stage Hybrid Rendering Pipeline
 * 1. High Polymesh        6. Emissive Maps + Quarter-Res Bloom
 * 2. Texture Mapping      7. Volumetric Light (Auto-OFF on FPS drop)
 * 3. GPU Instancing       8. Planar Reflections (Auto-OFF on FPS drop)
 * 4. Night HDRI           9. Emissive Particle Integration
 * 5. PBR Materials       10. Velocity Motion Blur (Auto-OFF on FPS drop)
 */

const LIGHT_DIR = (() => {
  const lx = -0.42;
  const ly = -0.58;
  const lz = 0.69;
  const len = Math.hypot(lx, ly, lz) || 1;
  return { x: lx / len, y: ly / len, z: lz / len };
})();

// Pre-computed High-Polymesh beveled vertices (hull + wings + dorsal spine + nose facets)
export const HERO_HIGH_POLY_FACETS = Object.freeze([
  { pts: [[26, 0, 1], [11, -5.5, 4.2], [-8, -6.5, 4.8], [-15, 0, 3.2]], n: [0.05, -0.35, 0.93], rough: 0.24, metal: 0.88, zone: 'top' },
  { pts: [[26, 0, 1], [-15, 0, 3.2], [-8, 6.5, 4.8], [11, 5.5, 4.2]], n: [0.05, 0.35, 0.93], rough: 0.28, metal: 0.86, zone: 'bot' },
  { pts: [[10, -4.5, 3.5], [-10, -25, 0.5], [-18, -22, 0.2], [-9, -5.5, 3.2]], n: [-0.14, -0.58, 0.80], rough: 0.34, metal: 0.82, zone: 'wingL' },
  { pts: [[10, 4.5, 3.5], [-9, 5.5, 3.2], [-18, 22, 0.2], [-10, 25, 0.5]], n: [-0.14, 0.58, 0.80], rough: 0.36, metal: 0.82, zone: 'wingR' },
  { pts: [[9, -2.6, 5.2], [1, -3.2, 6.4], [-9, -2.4, 5.8], [-11, 0, 4.8], [9, 0, 5.2]], n: [0.1, -0.18, 0.98], rough: 0.10, metal: 0.25, zone: 'canopy' },
  { pts: [[9, 0, 5.2], [-11, 0, 4.8], [-9, 2.4, 5.8], [1, 3.2, 6.4], [9, 2.6, 5.2]], n: [0.1, 0.22, 0.97], rough: 0.12, metal: 0.25, zone: 'canopy' },
]);

function _makeOffscreenCanvas(w, h) {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
  try {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.floor(w));
    c.height = Math.max(1, Math.floor(h));
    return c;
  } catch (_) {
    return null;
  }
}

export class GraphicsPipeline {
  constructor(width = 1280, height = 720) {
    this.width = Math.max(1, width || 1280);
    this.height = Math.max(1, height || 720);
    this.vfxTier = 'HIGH';
    this.autoPerfReduced = false;
    this.reducedMotion = false;
    this.batterySaver = false;
    this.currentFps = 60;
    this.fpsDropThreshold = 48;
    this.fpsRecoverThreshold = 55;
    this._perfLockDown = false;
    this._lowStreak = 0;
    this._highStreak = 0;

    // Observable feature flags (#7, #8, #10 auto-disable on frame rate drop)
    this.featureFlags = {
      highPolymesh: true,
      textureMapping: true,
      gpuInstancing: true,
      nightHdri: true,
      pbrMaterials: true,
      emissiveBloom: true,
      volumetricLight: true,    // #7
      planarReflections: true,  // #8
      particleSystem: true,     // #9
      motionBlur: true,         // #10
    };

    // Cached offscreen textures & buffers (zero per-frame allocations)
    this._textures = {
      albedoHex: null,
      brushedMetal: null,
      emissiveCircuit: null,
      nightHdriStrip: null,
    };
    this._bloomCanvas = null;
    this._bloomCtx = null;
    this._reflectionCanvas = null;
    this._reflectionCtx = null;
    this._motionBlurCanvas = null;
    this._motionBlurCtx = null;
    this._reflectionSampleCount = 0;

    // Lightweight GPU Instancing engine (WebGL2 instanced star/ember batch with Canvas fallback)
    this._glState = {
      ready: false,
      failed: false,
      canvas: null,
      gl: null,
      program: null,
      instanceData: new Float32Array(256 * 6), // x, y, size, alpha, r, g/b packed or 6 floats
      maxInstances: 256,
      lastDrawnCount: 0,
    };

    // Pre-allocated instance ring buffer for spark/star instancing (zero GC)
    this._instanceQueue = new Float32Array(256 * 7); // x, y, radius, r, g, b, a
    this._instanceCount = 0;

    this._initProceduralTextures();
    this._initGpuInstancer();
    this.resize(this.width, this.height);
    this.refreshFeatureFlags();
  }

  _initProceduralTextures() {
    // #2 Texture Mapping: Baked hex-weave titanium albedo + brushed roughness + emissive circuit mask
    const albedo = _makeOffscreenCanvas(64, 64);
    const actx = albedo?.getContext?.('2d');
    if (actx) {
      actx.fillStyle = '#141c2b';
      actx.fillRect(0, 0, 64, 64);
      actx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      actx.lineWidth = 1;
      for (let y = 0; y < 64; y += 16) {
        const xOff = (y / 16) % 2 === 0 ? 0 : 8;
        for (let x = -8; x < 64; x += 16) {
          actx.strokeRect(x + xOff + 1, y + 1, 14, 14);
        }
      }
      actx.fillStyle = 'rgba(226, 232, 240, 0.14)';
      for (let y = 4; y < 64; y += 16) {
        for (let x = 4; x < 64; x += 16) {
          actx.fillRect(x, y, 1.5, 1.5);
        }
      }
      this._textures.albedoHex = albedo;
    }

    const metal = _makeOffscreenCanvas(64, 64);
    const mctx = metal?.getContext?.('2d');
    if (mctx) {
      const grad = typeof mctx.createLinearGradient === 'function'
        ? mctx.createLinearGradient(0, 0, 64, 64)
        : null;
      if (grad) {
        grad.addColorStop(0, 'rgba(224, 242, 254, 0.18)');
        grad.addColorStop(0.5, 'rgba(15, 23, 42, 0.04)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0.14)');
        mctx.fillStyle = grad;
        mctx.fillRect(0, 0, 64, 64);
      }
      mctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
      for (let i = 0; i < 64; i += 4) {
        mctx.fillRect(0, i, 64, 1);
      }
      this._textures.brushedMetal = metal;
    }

    const emissive = _makeOffscreenCanvas(64, 64);
    const ectx = emissive?.getContext?.('2d');
    if (ectx) {
      ectx.strokeStyle = 'rgba(56, 242, 255, 0.45)';
      ectx.lineWidth = 1.4;
      ectx.beginPath();
      ectx.moveTo(0, 16);
      ectx.lineTo(24, 16);
      ectx.lineTo(32, 24);
      ectx.lineTo(64, 24);
      ectx.moveTo(0, 48);
      ectx.lineTo(18, 48);
      ectx.lineTo(28, 38);
      ectx.lineTo(64, 38);
      ectx.stroke();
      this._textures.emissiveCircuit = emissive;
    }

    // #4 Night HDRI Environment Reflection LUT Strip
    const hdri = _makeOffscreenCanvas(256, 32);
    const hctx = hdri?.getContext?.('2d');
    if (hctx && typeof hctx.createLinearGradient === 'function') {
      const hg = hctx.createLinearGradient(0, 0, 256, 32);
      hg.addColorStop(0, '#02040a');
      hg.addColorStop(0.28, '#0c2348');
      hg.addColorStop(0.52, '#1d4ed8');
      hg.addColorStop(0.68, '#581c87');
      hg.addColorStop(0.84, '#0891b2');
      hg.addColorStop(1, '#02040a');
      hctx.fillStyle = hg;
      hctx.fillRect(0, 0, 256, 32);
      this._textures.nightHdriStrip = hdri;
    }
  }

  _initGpuInstancer() {
    if (typeof document === 'undefined' || typeof WebGL2RenderingContext === 'undefined') return;
    try {
      const c = _makeOffscreenCanvas(128, 128);
      const gl = c?.getContext?.('webgl2', {
        alpha: true,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: false,
        powerPreference: 'low-power',
      });
      if (!gl || typeof gl.drawArraysInstanced !== 'function') {
        this._glState.failed = true;
        return;
      }
      const vsSrc = `#version 300 es
        in vec2 aQuad;
        in vec3 aPosScale;
        in vec4 aColor;
        uniform vec2 uViewport;
        out vec2 vUv;
        out vec4 vColor;
        void main() {
          vUv = aQuad;
          vColor = aColor;
          vec2 px = aPosScale.xy + aQuad * aPosScale.z;
          vec2 ndc = vec2((px.x / uViewport.x) * 2.0 - 1.0, 1.0 - (px.y / uViewport.y) * 2.0);
          gl_Position = vec4(ndc, 0.0, 1.0);
        }`;
      const fsSrc = `#version 300 es
        precision mediump float;
        in vec2 vUv;
        in vec4 vColor;
        out vec4 outColor;
        void main() {
          float d = length(vUv);
          float falloff = clamp(1.0 - d, 0.0, 1.0);
          float core = falloff * falloff;
          outColor = vec4(vColor.rgb * (0.65 + core * 0.75), vColor.a * core);
        }`;
      const compile = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src);
        gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
          gl.deleteShader(s);
          return null;
        }
        return s;
      };
      const vs = compile(gl.VERTEX_SHADER, vsSrc);
      const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
      if (!vs || !fs) {
        this._glState.failed = true;
        return;
      }
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        this._glState.failed = true;
        return;
      }

      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);

      const quadBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      const aQuad = gl.getAttribLocation(prog, 'aQuad');
      gl.enableVertexAttribArray(aQuad);
      gl.vertexAttribPointer(aQuad, 2, gl.FLOAT, false, 0, 0);

      const instBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferData(gl.ARRAY_BUFFER, this._instanceQueue.byteLength, gl.DYNAMIC_DRAW);

      const aPosScale = gl.getAttribLocation(prog, 'aPosScale');
      gl.enableVertexAttribArray(aPosScale);
      gl.vertexAttribPointer(aPosScale, 3, gl.FLOAT, false, 28, 0);
      gl.vertexAttribDivisor(aPosScale, 1);

      const aColor = gl.getAttribLocation(prog, 'aColor');
      gl.enableVertexAttribArray(aColor);
      gl.vertexAttribPointer(aColor, 4, gl.FLOAT, false, 28, 12);
      gl.vertexAttribDivisor(aColor, 1);

      gl.bindVertexArray(null);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      this._glState.ready = true;
      this._glState.canvas = c;
      this._glState.gl = gl;
      this._glState.program = prog;
      this._glState.vao = vao;
      this._glState.instBuf = instBuf;
      this._glState.uViewport = gl.getUniformLocation(prog, 'uViewport');
    } catch (_) {
      this._glState.failed = true;
      this._glState.ready = false;
    }
  }

  resize(width, height) {
    this.width = Math.max(1, width || 1280);
    this.height = Math.max(1, height || 720);
    const isMobile = this.width <= 860;
    const bloomScale = isMobile ? 0.25 : 0.35;
    const reflScale = isMobile ? 0.40 : 0.50;
    const mbScale = isMobile ? 0.40 : 0.50;

    if (!this._bloomCanvas) this._bloomCanvas = _makeOffscreenCanvas(this.width * bloomScale, this.height * bloomScale);
    if (this._bloomCanvas) {
      this._bloomCanvas.width = Math.max(64, Math.floor(this.width * bloomScale));
      this._bloomCanvas.height = Math.max(64, Math.floor(this.height * bloomScale));
      this._bloomCtx = this._bloomCanvas.getContext?.('2d') || null;
    }

    if (!this._reflectionCanvas) this._reflectionCanvas = _makeOffscreenCanvas(this.width * reflScale, Math.max(48, this.height * 0.22));
    if (this._reflectionCanvas) {
      this._reflectionCanvas.width = Math.max(64, Math.floor(this.width * reflScale));
      this._reflectionCanvas.height = Math.max(48, Math.floor(this.height * 0.22));
      this._reflectionCtx = this._reflectionCanvas.getContext?.('2d') || null;
    }

    if (!this._motionBlurCanvas) this._motionBlurCanvas = _makeOffscreenCanvas(this.width * mbScale, this.height * mbScale);
    if (this._motionBlurCanvas) {
      this._motionBlurCanvas.width = Math.max(64, Math.floor(this.width * mbScale));
      this._motionBlurCanvas.height = Math.max(64, Math.floor(this.height * mbScale));
      this._motionBlurCtx = this._motionBlurCanvas.getContext?.('2d') || null;
    }

    if (this._glState.ready && this._glState.canvas && this._glState.gl) {
      const glScale = isMobile ? 0.5 : 0.75;
      this._glState.canvas.width = Math.max(64, Math.floor(this.width * glScale));
      this._glState.canvas.height = Math.max(64, Math.floor(this.height * glScale));
      this._glState.gl.viewport(0, 0, this._glState.canvas.width, this._glState.canvas.height);
    }
  }

  /**
   * Monitors live FPS and immediately turns OFF #7 (Volumetric Light), #8 (Planar Reflections),
   * and #10 (Motion Blur) whenever frame rate drops, keeping phones smooth at 60 FPS.
   */
  updatePerfMetrics(fps, opts = {}) {
    if (typeof opts.autoPerfReduced === 'boolean') this.autoPerfReduced = opts.autoPerfReduced;
    if (typeof opts.vfxTier === 'string') this.vfxTier = opts.vfxTier;
    if (typeof opts.reducedMotion === 'boolean') this.reducedMotion = opts.reducedMotion;
    if (typeof opts.batterySaver === 'boolean') this.batterySaver = opts.batterySaver;

    if (Number.isFinite(fps) && fps > 0) {
      this.currentFps = fps;
      if (fps < this.fpsDropThreshold) {
        this._lowStreak += 1;
        this._highStreak = 0;
        if (fps < 42 || this._lowStreak >= 2) {
          this._perfLockDown = true;
        }
      } else if (fps >= this.fpsRecoverThreshold) {
        this._highStreak += 1;
        this._lowStreak = 0;
        if (this._highStreak >= 6) {
          this._perfLockDown = false;
        }
      }
    }
    this.refreshFeatureFlags();
    return this.featureFlags;
  }

  refreshFeatureFlags() {
    const lowTier = this.vfxTier === 'LOW' || this.batterySaver;
    const dropHeavyPasses = Boolean(this.autoPerfReduced || this._perfLockDown || lowTier);

    this.featureFlags.highPolymesh = true;
    this.featureFlags.textureMapping = !this.batterySaver;
    this.featureFlags.gpuInstancing = true;
    this.featureFlags.nightHdri = true;
    this.featureFlags.pbrMaterials = true;
    this.featureFlags.emissiveBloom = !lowTier;
    // Features 7, 8, and 10 turn OFF automatically on frame rate drops
    this.featureFlags.volumetricLight = !dropHeavyPasses;
    this.featureFlags.planarReflections = !dropHeavyPasses && !this.reducedMotion;
    this.featureFlags.particleSystem = true;
    this.featureFlags.motionBlur = !dropHeavyPasses && !this.reducedMotion;
  }

  clearInstances() {
    this._instanceCount = 0;
  }

  queueInstance(x, y, radius, r = 0.22, g = 0.95, b = 1.0, a = 0.75) {
    if (!this.featureFlags.gpuInstancing) return;
    const cap = this.width <= 860 ? 140 : 240;
    if (this._instanceCount >= cap) return;
    const o = this._instanceCount * 7;
    this._instanceQueue[o] = x;
    this._instanceQueue[o + 1] = y;
    this._instanceQueue[o + 2] = radius;
    this._instanceQueue[o + 3] = r;
    this._instanceQueue[o + 4] = g;
    this._instanceQueue[o + 5] = b;
    this._instanceQueue[o + 6] = a;
    this._instanceCount += 1;
  }

  renderInstancedLayer(ctx) {
    if (!this.featureFlags.gpuInstancing || this._instanceCount <= 0) return;
    const gs = this._glState;
    gs.lastDrawnCount = this._instanceCount;
    if (gs.ready && gs.gl && gs.canvas && typeof ctx.drawImage === 'function') {
      const gl = gs.gl;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(gs.program);
      gl.uniform2f(gs.uViewport, this.width, this.height);
      gl.bindVertexArray(gs.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, gs.instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this._instanceQueue.subarray(0, this._instanceCount * 7));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this._instanceCount);
      gl.bindVertexArray(null);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(gs.canvas, 0, 0, this.width, this.height);
      ctx.restore();
      return;
    }

    // Batched Canvas2D fallback when WebGL2 is unavailable (e.g., headless tests or restricted WebViews)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < this._instanceCount; i++) {
      const o = i * 7;
      const a = this._instanceQueue[o + 6];
      if (a <= 0.01) continue;
      const r = Math.round(this._instanceQueue[o + 3] * 255);
      const g = Math.round(this._instanceQueue[o + 4] * 255);
      const b = Math.round(this._instanceQueue[o + 5] * 255);
      ctx.fillStyle = `rgba(${r},${g},${b},${a.toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(this._instanceQueue[o], this._instanceQueue[o + 1], Math.max(1.2, this._instanceQueue[o + 2] * 0.45), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Computes PBR metallic-roughness diffuse + specular + HDRI Fresnel intensity for a faceted surface normal.
   */
  computePbrShade(nx, ny, nz, roughness = 0.25, metallic = 0.85) {
    const ndotl = Math.max(0.08, nx * LIGHT_DIR.x + ny * LIGHT_DIR.y + nz * LIGHT_DIR.z);
    const hx = LIGHT_DIR.x * 0.55;
    const hy = LIGHT_DIR.y * 0.55;
    const hz = (LIGHT_DIR.z + 1) * 0.58;
    const hLen = Math.hypot(hx, hy, hz) || 1;
    const ndoth = Math.max(0, (nx * hx + ny * hy + nz * hz) / hLen);
    const shininess = 8 + (1 - roughness) * 44;
    const spec = Math.pow(ndoth, shininess) * (0.35 + metallic * 0.65);
    const fresnel = Math.pow(1 - Math.max(0, nz), 2.4) * (0.25 + metallic * 0.55);
    return { diffuse: ndotl, specular: spec, fresnel };
  }

  /**
   * #1 High Polymesh + #2 Texture Mapping + #5 PBR Material Overlay on ship hulls.
   */
  renderPbrHullOverlay(ctx, scale = 1, accentColor = '#38f2ff', roll = 0, pitch = 0) {
    if (!this.featureFlags.pbrMaterials && !this.featureFlags.highPolymesh) return;
    ctx.save();
    if (scale !== 1) ctx.scale(scale, scale);

    // Subtle hex-weave texture pattern masked across wing footprint
    if (this.featureFlags.textureMapping && this._textures.albedoHex && typeof ctx.createPattern === 'function') {
      const pat = ctx.createPattern(this._textures.albedoHex, 'repeat');
      if (pat) {
        ctx.save();
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = pat;
        ctx.beginPath();
        ctx.moveTo(22, 0);
        ctx.lineTo(-10, -24);
        ctx.lineTo(-18, -6);
        ctx.lineTo(-18, 6);
        ctx.lineTo(-10, 24);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }

    // Faceted PBR Specular & HDRI Fresnel highlights
    if (this.featureFlags.highPolymesh && this.featureFlags.pbrMaterials) {
      for (const f of HERO_HIGH_POLY_FACETS) {
        const shade = this.computePbrShade(
          f.n[0] + pitch * 0.25,
          f.n[1] + roll * 0.35,
          f.n[2],
          f.rough,
          f.metal
        );
        const hiAlpha = Math.min(0.42, shade.specular * 0.44 + shade.fresnel * 0.16);
        if (hiAlpha <= 0.04) continue;
        ctx.fillStyle = f.zone === 'canopy'
          ? `rgba(224, 247, 255, ${(hiAlpha * 1.15).toFixed(2)})`
          : `rgba(186, 230, 253, ${hiAlpha.toFixed(2)})`;
        ctx.beginPath();
        for (let i = 0; i < f.pts.length; i++) {
          const [vx, vy, vz] = f.pts[i];
          const px = vx - vz * pitch * 1.4;
          const py = vy * (0.88 + 0.12 * Math.cos(roll)) + vz * Math.sin(roll) * 1.2;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      }
    }

    // #6 Emissive Circuit Conduit accent glow along chine spine
    if (this.featureFlags.emissiveBloom) {
      ctx.strokeStyle = accentColor;
      ctx.globalAlpha = 0.42;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-4, -9);
      ctx.moveTo(14, 0);
      ctx.lineTo(-4, 9);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * #4 Full-Viewport Night HDRI Environment Tone Pass (seamless across upper & lower halves).
   */
  renderNightHdriPass(ctx, theme) {
    if (!this.featureFlags.nightHdri) return;
    if (this._textures.nightHdriStrip && typeof ctx.drawImage === 'function') {
      const halfH = Math.ceil(this.height * 0.5);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = this.width <= 860 ? 0.13 : 0.17;
      ctx.drawImage(this._textures.nightHdriStrip, 0, 0, this.width, halfH);
      // Mirror vertically into the lower half so both halves match seamlessly with zero blackout band
      ctx.translate(0, this.height);
      ctx.scale(1, -1);
      ctx.drawImage(this._textures.nightHdriStrip, 0, 0, this.width, halfH);
      ctx.restore();
      return;
    }
    if (typeof ctx.createLinearGradient === 'function') {
      const p = theme?.nebulaPrimary || [56, 189, 248];
      const hg = ctx.createLinearGradient(0, 0, 0, this.height);
      hg.addColorStop(0, `rgba(${Math.round(p[0])}, ${Math.round(p[1])}, ${Math.round(p[2])}, 0.09)`);
      hg.addColorStop(0.5, `rgba(${Math.round(p[0])}, ${Math.round(p[1])}, ${Math.round(p[2])}, 0.04)`);
      hg.addColorStop(1, `rgba(${Math.round(p[0])}, ${Math.round(p[1])}, ${Math.round(p[2])}, 0.09)`);
      ctx.save();
      ctx.fillStyle = hg;
      ctx.fillRect(0, 0, this.width, this.height);
      ctx.restore();
    }
  }

  /**
   * #6 Emissive Maps + Bloom + #7 Volumetric Light + #8 Planar Reflections + #10 Motion Blur.
   * Heavy passes (7, 8, 10) auto-disable cleanly whenever FPS drops.
   */
  renderPostPasses(ctx, game, timeSec = 0) {
    const player = game?.player;
    const boss = game?.boss;
    const vfxBudget = game?.particles?.vfxBudgetScale ?? 1.0;

    // #7 Volumetric Light Cones (AUTO-OFF if FPS drops)
    if (this.featureFlags.volumetricLight && typeof ctx.createLinearGradient === 'function') {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const raySweep = Math.sin(timeSec * 0.45) * this.width * 0.08;
      const gCol = boss ? '255, 68, 120' : '56, 224, 255';
      const rayAlpha = (boss ? 0.055 : 0.038) * Math.min(1, vfxBudget);
      const vg = ctx.createLinearGradient(this.width * 0.35 + raySweep, 0, this.width * 0.72 + raySweep, this.height * 0.78);
      vg.addColorStop(0, `rgba(${gCol}, ${rayAlpha.toFixed(3)})`);
      vg.addColorStop(0.55, `rgba(${gCol}, ${(rayAlpha * 0.35).toFixed(3)})`);
      vg.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = vg;
      ctx.beginPath();
      ctx.moveTo(this.width * 0.22 + raySweep, 0);
      ctx.lineTo(this.width * 0.54 + raySweep, 0);
      ctx.lineTo(this.width * 0.92 + raySweep * 0.5, this.height * 0.85);
      ctx.lineTo(this.width * 0.36 + raySweep * 0.5, this.height * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // #8 Planar Reflections (Cosmic Horizon / Canopy Floor Reflection Pass — AUTO-OFF if FPS drops)
    if (this.featureFlags.planarReflections && game?.state === 'PLAYING' && player) {
      const rCtx = this._reflectionCtx;
      const rCanvas = this._reflectionCanvas;
      const planeY = this.height - 64;
      if (rCtx && rCanvas && typeof ctx.drawImage === 'function') {
        this._reflectionSampleCount += 1;
        rCtx.clearRect(0, 0, rCanvas.width, rCanvas.height);
        const sx = rCanvas.width / this.width;
        const sh = rCanvas.height;
        rCtx.save();
        if (typeof rCtx.createRadialGradient === 'function') {
          const px = player.x * sx;
          const distFrac = Math.max(0, 1 - Math.max(0, planeY - player.y) / (this.height * 0.55));
          const rad = Math.max(18, 42 * sx);
          const rg = rCtx.createRadialGradient(px, sh * 0.35, 2, px, sh * 0.35, rad);
          rg.addColorStop(0, `rgba(56, 242, 255, ${(0.34 * distFrac).toFixed(2)})`);
          rg.addColorStop(1, 'rgba(0, 0, 0, 0)');
          rCtx.fillStyle = rg;
          rCtx.fillRect(0, 0, rCanvas.width, sh);
        }
        if (boss) {
          const bx = boss.x * sx;
          if (typeof rCtx.createRadialGradient === 'function') {
            const bg = rCtx.createRadialGradient(bx, sh * 0.45, 4, bx, sh * 0.45, Math.max(28, 86 * sx));
            bg.addColorStop(0, 'rgba(255, 56, 112, 0.24)');
            bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
            rCtx.fillStyle = bg;
            rCtx.fillRect(0, 0, rCanvas.width, sh);
          }
        }
        rCtx.restore();

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.65;
        ctx.drawImage(rCanvas, 0, this.height - Math.floor(this.height * 0.16), this.width, Math.floor(this.height * 0.16));
        ctx.restore();
      }
    }

    // #6 Emissive Maps + Quarter-Res Bloom Glow Pass
    if (this.featureFlags.emissiveBloom && game?.state === 'PLAYING') {
      const bCtx = this._bloomCtx;
      const bCanvas = this._bloomCanvas;
      if (bCtx && bCanvas && typeof ctx.drawImage === 'function') {
        bCtx.clearRect(0, 0, bCanvas.width, bCanvas.height);
        const sx = bCanvas.width / this.width;
        const sy = bCanvas.height / this.height;
        bCtx.save();
        if (player) {
          const px = player.x * sx;
          const py = (player.y + 14) * sy;
          if (typeof bCtx.createRadialGradient === 'function') {
            const pg = bCtx.createRadialGradient(px, py, 1, px, py, Math.max(12, 34 * sx));
            pg.addColorStop(0, 'rgba(125, 249, 255, 0.42)');
            pg.addColorStop(1, 'rgba(0, 0, 0, 0)');
            bCtx.fillStyle = pg;
            bCtx.beginPath();
            bCtx.arc(px, py, Math.max(12, 34 * sx), 0, Math.PI * 2);
            bCtx.fill();
          }
        }
        if (boss) {
          const bx = boss.x * sx;
          const by = boss.y * sy;
          if (typeof bCtx.createRadialGradient === 'function') {
            const bgr = bCtx.createRadialGradient(bx, by, 2, bx, by, Math.max(18, 64 * sx));
            bgr.addColorStop(0, 'rgba(255, 68, 128, 0.36)');
            bgr.addColorStop(1, 'rgba(0, 0, 0, 0)');
            bCtx.fillStyle = bgr;
            bCtx.beginPath();
            bCtx.arc(bx, by, Math.max(18, 64 * sx), 0, Math.PI * 2);
            bCtx.fill();
          }
        }
        bCtx.restore();

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.72 * Math.min(1, vfxBudget);
        ctx.drawImage(bCanvas, 0, 0, this.width, this.height);
        ctx.restore();
      }
    }

    // #10 Motion Blur (Velocity-Driven Frame Persistence Buffer — AUTO-OFF if FPS drops)
    if (this.featureFlags.motionBlur && game?.state === 'PLAYING' && player) {
      const mCtx = this._motionBlurCtx;
      const mCanvas = this._motionBlurCanvas;
      const spd = Math.hypot(player.vx || 0, player.vy || 0);
      const isDashing = (player.dashTimer || 0) > 0;
      if (mCtx && mCanvas && typeof ctx.drawImage === 'function' && (spd > 165 || isDashing)) {
        const blurAlpha = isDashing ? 0.24 : Math.min(0.16, ((spd - 165) / 520) * 0.16);
        mCtx.save();
        mCtx.globalCompositeOperation = 'source-over';
        mCtx.clearRect(0, 0, mCanvas.width, mCanvas.height);
        mCtx.globalAlpha = blurAlpha;
        // Directional streak opposite velocity vector
        const offX = -((player.vx || 0) * 0.012);
        const offY = -((player.vy || 0) * 0.012) + 2.5;
        if (this.width > 0 && this.height > 0) {
          mCtx.drawImage(ctx.canvas || mCanvas, offX, offY, mCanvas.width, mCanvas.height);
        }
        mCtx.restore();

        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = isDashing ? 0.34 : 0.20;
        ctx.drawImage(mCanvas, 0, 0, this.width, this.height);
        ctx.restore();
      }
    }
  }
}
