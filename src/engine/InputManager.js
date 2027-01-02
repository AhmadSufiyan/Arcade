import { Storage } from './Storage.js';

/**
 * Pure stick curve math: maps raw deflection distance to normalized [0..1] magnitude.
 */
export function computeStickResponse(dist, maxRadius = 60, deadzonePx = 5, sens = 1.15) {
  const safeMax = Math.max(20, Number(maxRadius) || 60);
  const safeDz = Math.max(4, Math.min(safeMax - 4, Number(deadzonePx) || 5));
  const safeSens = Math.max(0.6, Math.min(2.2, Number(sens) || 1.15));
  const clampedDist = Math.min(safeMax, Math.max(0, Number(dist) || 0));
  if (clampedDist <= safeDz) {
    return { active: false, normalized: 0, mag: 0, clampedDist };
  }
  const t = (clampedDist - safeDz) / (safeMax - safeDz);
  const curved = Math.pow(t, 0.78);
  return {
    active: true,
    normalized: t,
    mag: Math.min(1, curved * safeSens),
    clampedDist,
  };
}

/**
 * Apply custom touch stick/cluster position offsets & scale CSS vars safely.
 */
export function applyTouchLayoutToOverlay(touchOverlay, layout = null) {
  if (!touchOverlay?.style?.setProperty) return null;
  const clean = Storage.clampTouchLayout(layout || Storage.getTouchLayout());
  touchOverlay.style.setProperty('--stick-dx', `${clean.stickDx}px`);
  touchOverlay.style.setProperty('--stick-dy', `${clean.stickDy}px`);
  touchOverlay.style.setProperty('--stick-scale', String(clean.stickScale));
  touchOverlay.style.setProperty('--cluster-dx', `${clean.clusterDx}px`);
  touchOverlay.style.setProperty('--cluster-dy', `${clean.clusterDy}px`);
  touchOverlay.style.setProperty('--cluster-scale', String(clean.clusterScale));
  return clean;
}

/**
 * Manages keyboard, mouse/pointer, dual-stick touch controls, and Gamepad API.
 * Supports complete independent control of ship flight direction and weapon fire direction.
 * Edge-triggered queries (`wasPressed`) are consumed cleanly once per fixed tick.
 */
export class InputManager {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {() => void} onFirstGesture
   */
  constructor(canvas, onFirstGesture) {
    this.canvas = canvas;
    if (this.canvas && typeof this.canvas.tabIndex === 'number' && this.canvas.tabIndex < 0) {
      this.canvas.tabIndex = 0;
    }
    this._onFirstGesture = onFirstGesture;
    this._unlocked = false;
    this.lastInputType = null;
    this.keyboardSessionDetected = false;

    this.keysDown = new Set();
    this.keysJustPressed = new Set();
    this.keyBindings = Storage.getKeyBindings?.() || {
      id: 'std',
      label: 'WASD + SHIFT',
      up: 'KeyW',
      down: 'KeyS',
      left: 'KeyA',
      right: 'KeyD',
      dash: 'ShiftLeft',
      atom: 'Space',
      tsar: 'KeyT',
      swap: 'KeyQ',
    };

    // Aim Mode: '360' (default 360° twin-stick / cursor aim) or 'classic' (fixed forward vertical aim)
    this.aimMode = Storage.getAimMode?.() || '360';

    // Pointer / Mouse state in logical CSS pixels
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDown = false;
    this.mouseMovedDistance = 0;
    this.useMouseAim = false;
    this.wheelDeltaY = 0;
    this.touchScrollDeltaY = 0;
    this.pointerJustClicked = false;
    this.dashJustTriggered = false;
    this.dashBufferTimer = 0; // 100ms dash input buffering window
    this.bombJustTriggered = false;
    this.tsarJustTriggered = false;
    this.weaponSwitchJustTriggered = false;

    // Gamepad controller state
    this.gamepadConnected = false;
    this.gamepadMoveX = 0;
    this.gamepadMoveY = 0;
    this.gamepadAimX = 0;
    this.gamepadAimY = 0;
    this.gamepadAimActive = false;
    this.gamepadFire = false;
    this.prevGamepadButtons = new Set();
    this.onGamepadConnectionChange = null;

    // Motion capture & Device Orientation / Tilt steering state
    // Disabled by default: ship only moves on explicit user actions (touch drag, keys, or when user turns tilt on)
    this.tiltEnabled = false;
    this.tiltSensitivity = 1.5; // Scale: 0.5 (gentle) to 3.5 (twitch/ultra-responsive)
    this.hasMotionData = false;
    this.tiltX = 0;
    this.tiltY = 0;
    this.targetTiltX = 0;
    this.targetTiltY = 0;
    this.lastRawBeta = 42;
    this.lastRawGamma = 0;
    this.calibratedBeta = 42; // default phone holding resting pitch
    this.calibratedGamma = 0; // default phone holding resting roll
    this._tiltHasBaseline = false;
    this.motionPermissionRequested = false;
    this.isTiltActive = false;

    // Auto-fire & touch stick behavior synced with Storage preferences
    this.autoFire = Storage.getAutoFire?.() ?? true;
    this.joystickSensitivity = Storage.getJoystickSensitivity?.() ?? 1.15;
    this.joystickDeadzone = Storage.getJoystickDeadzone?.() ?? 5;
    this.joystickMode = Storage.getJoystickMode?.() || 'fixed';
    this.dashInputMode = Storage.getDashInputMode?.() || 'tap';
    this.oneThumbMode = Boolean(Storage.getOneThumbMode?.());
    this.twoFingerAtom = Storage.getTwoFingerAtom?.() ?? true;
    this._lastTwoFingerAtomAt = 0;
    this.touchDashHeld = false;

    // Direct touch-to-move / drag tracking state
    this.touchDragging = false;
    this.touchPointerId = null;
    this.touchStartClientX = 0;
    this.touchStartClientY = 0;
    this.touchPlayerStartX = 0;
    this.touchPlayerStartY = 0;
    this.touchCurrentClientX = 0;
    this.touchCurrentClientY = 0;
    this._touchNeedsAnchor = false;
    this._lastTapTime = 0;
    this._lastTapX = 0;
    this._lastTapY = 0;
    this._tapDownX = 0;
    this._tapDownY = 0;
    this._lastTapWasDrag = false;
    this._lastDragEndTime = 0;
    this._lastMoveInputAt = 0;
    this._lastUiTapAt = 0;
    this.wheelDeltaY = 0;
    this.touchScrollDeltaY = 0;
    this.outerTouchPulseTimer = 0;
    this._prevScrollClientY = null;

    // Optional legacy virtual stick state for fallback
    this.touchEnabled = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchMoveActive = false;

    this.touchAimX = 0;
    this.touchAimY = 0;
    this.touchAimActive = false;

    this.touchFire = false;

    this._lastMouseX = null;
    this._lastMouseY = null;

    this._bindEvents();
  }

  _notifyGesture() {
    if (!this._unlocked && this._onFirstGesture) {
      this._unlocked = true;
      this._onFirstGesture();
    }
  }

  /**
   * Suppresses double-tap Phase Dash briefly after tapping HUD or menu controls
   * so rapid UI taps never fire an unintended Dash.
   */
  notifyUiTap() {
    this._lastUiTapAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._lastTapTime = 0;
  }

  _bindEvents() {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    window.addEventListener('keydown', (e) => {
      this._notifyGesture();
      this.lastInputType = 'keyboard';
      this.keyboardSessionDetected = true;
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(
          e.code
        )
      ) {
        e.preventDefault();
      }
      if (!this.keysDown.has(e.code)) {
        this.keysJustPressed.add(e.code);
      }
      this.keysDown.add(e.code);
      if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
        this._kbdSuppressMouseUntil = (typeof performance !== 'undefined' ? performance.now() : Date.now()) + 450;
        this.useMouseAim = false;
      }

      if (e.code === 'KeyC') {
        this.toggleAimMode();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.mouseDown = false;
      this.touchFire = false;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      this.touchMoveActive = false;
      this.touchAimX = 0;
      this.touchAimY = 0;
      this.touchAimActive = false;
    });

    const mapPointerToCanvas = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const cssW = this.canvas.clientWidth || rect.width || 1;
      const cssH = this.canvas.clientHeight || rect.height || 1;
      const scaleX = rect.width > 0 ? cssW / rect.width : 1;
      const scaleY = rect.height > 0 ? cssH / rect.height : 1;
      const rawX = (e.clientX - rect.left) * scaleX;
      const rawY = (e.clientY - rect.top) * scaleY;
      return {
        x: Math.max(0, Math.min(cssW, Number.isFinite(rawX) ? rawX : 0)),
        y: Math.max(0, Math.min(cssH, Number.isFinite(rawY) ? rawY : 0)),
      };
    };

    this.canvas.addEventListener('pointermove', (e) => {
      const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
      const sample = coalesced && coalesced.length > 0 ? coalesced[coalesced.length - 1] : e;
      const { x, y } = mapPointerToCanvas(sample);
      if (this._lastMouseX !== null) {
        const dx = x - this._lastMouseX;
        const dy = y - this._lastMouseY;
        this.mouseMovedDistance += Math.hypot(dx, dy);
        if (this.mouseMovedDistance > 10 && e.pointerType === 'mouse') {
          const nowMoveMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
          if (nowMoveMs >= (this._kbdSuppressMouseUntil || 0)) {
            this.useMouseAim = true;
          }
        }
      }
      this._lastMouseX = x;
      this._lastMouseY = y;
      this.mouseX = x;
      this.mouseY = y;

      if (this.touchDragging && (this.touchPointerId === null || e.pointerId === this.touchPointerId)) {
        this.touchCurrentClientX = sample.clientX;
        this.touchCurrentClientY = sample.clientY;
        const dragDelta = Math.hypot(sample.clientX - (this._tapDownX || sample.clientX), sample.clientY - (this._tapDownY || sample.clientY));
        if (dragDelta > 3) {
          this._lastMoveInputAt = performance.now();
        }
        if (dragDelta > 18) {
          this._lastTapWasDrag = true;
        }
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this._notifyGesture();
      if (e.pointerType === 'touch') {
        this.lastInputType = 'touch';
        this.keyboardSessionDetected = false;
      } else if (this.lastInputType !== 'keyboard') {
        this.lastInputType = 'mouse';
      }
      this.canvas.focus?.({ preventScroll: true });

      // iOS Safari explicit permission trigger inside direct user gesture context
      if (
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function' &&
        !this.motionPermissionRequested
      ) {
        this.requestMotionPermission();
      }

      const pt = mapPointerToCanvas(e);
      this.mouseX = pt.x;
      this.mouseY = pt.y;

      if (e.button === 2) {
        this.dashJustTriggered = true;
        this.dashBufferTimer = 0.1;
      } else if (e.button === 1) {
        // Middle click weapon switch
        this.weaponSwitchJustTriggered = true;
        e.preventDefault();
      } else {
        this.mouseDown = true;
        this.pointerJustClicked = true;
        this._lastPointerDownClickAt = performance.now();
        if (e.pointerType === 'mouse') {
          this.useMouseAim = true;
          this.isTouchDrag = false;
        } else {
          this.isTouchDrag = true;
        }

        // Double-tap detection for instant Phase Dash gesture on touch (stationary double-tap guard avoids drag misfires)
        const now = performance.now();
        if (e.pointerType === 'touch') {
          this.outerTouchPulseTimer = 0.22;
        }
        const tapDist = Math.hypot(e.clientX - (this._lastTapX || e.clientX), e.clientY - (this._lastTapY || e.clientY));
        const coolAfterDrag =
          now - (this._lastDragEndTime || 0) > 100 &&
          now - (this._lastMoveInputAt || 0) >= 90 &&
          now - (this._lastUiTapAt || 0) >= 240;
        if (
          this.dashInputMode !== 'button_only' &&
          e.pointerType !== 'mouse' &&
          !this._lastTapWasDrag &&
          coolAfterDrag &&
          now - this._lastTapTime < 350 &&
          tapDist <= 56
        ) {
          this.dashJustTriggered = true;
          this.dashBufferTimer = 0.12;
          this._lastTapTime = 0;
        } else {
          this._lastTapTime = now;
          this._lastTapX = e.clientX;
          this._lastTapY = e.clientY;
        }
        this._tapDownX = e.clientX;
        this._tapDownY = e.clientY;
        this._lastTapWasDrag = false;

        // Initialize direct touch-to-move drag tracking
        this.touchDragging = true;
        this.touchPointerId = e.pointerId;
        this.touchStartClientX = e.clientX;
        this.touchStartClientY = e.clientY;
        this.touchCurrentClientX = e.clientX;
        this.touchCurrentClientY = e.clientY;
        this._prevScrollClientY = e.clientY;
        this._touchNeedsAnchor = true;

        try {
          this.canvas.setPointerCapture(e.pointerId);
        } catch (_) {}
      }
    });

    const endPointer = (e) => {
      if (e.button !== 2) {
        this.mouseDown = false;
      }
      if (this.touchPointerId === null || e.pointerId === this.touchPointerId) {
        if (this._lastTapWasDrag) {
          this._lastDragEndTime = performance.now();
        }
        this.touchDragging = false;
        this.touchPointerId = null;
        this._touchNeedsAnchor = false;
        this._prevScrollClientY = null;
      }
    };

    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);
    this.canvas.addEventListener('lostpointercapture', endPointer);

    const clearTouch = (e) => {
      if (!e.touches || e.touches.length === 0) {
        this.touchDragging = false;
        this.touchPointerId = null;
        this._touchNeedsAnchor = false;
        this.mouseDown = false;
      }
    };
    window.addEventListener('touchend', clearTouch, { passive: true });
    window.addEventListener('touchcancel', clearTouch, { passive: true });

    // Optional Two-Finger Tap -> ATOM shortcut during one-handed or two-thumb touch steering
    this.canvas.addEventListener('touchstart', (e) => {
      if (this.twoFingerAtom && e.touches && e.touches.length >= 2) {
        const nowTap = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (nowTap - (this._lastTwoFingerAtomAt || 0) >= 450 && nowTap - (this._lastUiTapAt || 0) >= 240) {
          this._lastTwoFingerAtomAt = nowTap;
          this.bombJustTriggered = true;
        }
      }
    }, { passive: true });

    // Prevent pull-to-refresh and back navigation swipes during gameplay
    window.addEventListener(
      'touchmove',
      (e) => {
        if (
          e.target === this.canvas ||
          (e.target && e.target.closest && e.target.closest('#touchOverlay'))
        ) {
          e.preventDefault();
        }
      },
      { passive: false }
    );

    this.canvas.addEventListener('click', (e) => {
      const now = performance.now();
      const pt = mapPointerToCanvas(e);
      this.mouseX = pt.x;
      this.mouseY = pt.y;
      if (!this.pointerJustClicked && now - (this._lastPointerDownClickAt || 0) > 220) {
        this.pointerJustClicked = true;
      }
    });

    this.canvas.addEventListener('wheel', (e) => {
      if (!Number.isFinite(e.deltaY)) return;
      this.wheelDeltaY += e.deltaY;
    }, { passive: true });
    this.canvas.addEventListener('pointermove', (e) => {
      if (this.touchDragging && (this.touchPointerId === null || e.pointerId === this.touchPointerId)) {
        if (this._prevScrollClientY != null) {
          this.touchScrollDeltaY += (this._prevScrollClientY - e.clientY);
        }
        this._prevScrollClientY = e.clientY;
      }
    }, { passive: true });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this._bindDeviceOrientation();
  }

  /**
   * Bind DOM touch controls with support for virtual joystick, dash, atom, and weapon toggle.
   * Supports idle auto-fade and handedness mirroring.
   * @param {{
   *   touchOverlay?: HTMLElement,
   *   virtualJoystick?: HTMLElement,
   *   joystickBase?: HTMLElement,
   *   joystickKnob?: HTMLElement,
   *   btnMobileDash?: HTMLElement,
   *   btnMobileAtom?: HTMLElement,
   *   stickZone?: HTMLElement,
   *   stickKnob?: HTMLElement,
   *   moveZone?: HTMLElement,
   *   moveKnob?: HTMLElement,
   *   aimZone?: HTMLElement,
   *   aimKnob?: HTMLElement,
   *   fireBtn?: HTMLElement,
   *   dashBtn?: HTMLElement,
   * }} options
   */
  bindTouchControls(options) {
    const touchOverlay = options.touchOverlay;
    const moveWrap = options.virtualJoystick;
    const moveZone = options.joystickBase || options.virtualJoystick || options.moveZone || options.stickZone;
    const moveKnob = options.joystickKnob || options.moveKnob || options.stickKnob;
    const aimZone = options.aimZone;
    const aimKnob = options.aimKnob;
    const fireBtn = options.btnMobileFire || options.fireBtn;
    const dashBtn = options.btnMobileDash || options.dashBtn;
    const atomBtn = options.btnMobileAtom;
    const tsarBtn = options.btnMobileTsar;
    const onButtonPress = typeof options.onButtonPress === 'function' ? options.onButtonPress : null;

    const triggerPressPulse = (el) => {
      onButtonPress?.(el);
      if (!el?.classList) return;
      el.classList.remove('just-pressed');
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          el.classList?.add('just-pressed');
          setTimeout(() => el.classList?.remove('just-pressed'), 230);
        });
      } else {
        el.classList.add('just-pressed');
        setTimeout(() => el.classList?.remove('just-pressed'), 230);
      }
    };

    let fadeTimer = null;
    const wakeOverlay = () => {
      if (!touchOverlay) return;
      touchOverlay.classList.add('touch-active');
      if (fadeTimer) clearTimeout(fadeTimer);
      fadeTimer = setTimeout(() => {
        touchOverlay.classList.remove('touch-active');
      }, 2000);
    };

    // 1. Move Joystick (Left Stick: Fixed or Floating origin under thumb with tactile deadzone)
    if (moveZone && moveKnob) {
      let movePointerId = null;
      let floatOrigin = null;

      const resetMoveStick = () => {
        movePointerId = null;
        floatOrigin = null;
        this.touchMoveX = 0;
        this.touchMoveY = 0;
        this._rawTouchMoveX = 0;
        this._rawTouchMoveY = 0;
        this.touchMoveActive = false;
        moveWrap?.classList?.remove('is-moving');
        if (moveZone.style) moveZone.style.transform = '';
        moveKnob.style.transform = 'translate(-50%, -50%)';
      };

      const updateMoveStick = (clientX, clientY) => {
        wakeOverlay();
        const rect = moveZone.getBoundingClientRect();
        let cx = 0;
        let cy = 0;
        if (this.joystickMode === 'floating' && floatOrigin) {
          cx = floatOrigin.x;
          cy = floatOrigin.y;
        } else {
          cx = rect.left + rect.width / 2;
          cy = rect.top + rect.height / 2;
        }

        const maxRadius = Math.max(52, Math.min(72, (rect.width || 96) * 0.48));
        const sens = Math.max(0.6, Math.min(2.2, this.joystickSensitivity || 1.15));
        const deadzonePx = Math.max(4, Math.min(14, this.joystickDeadzone || 5));

        let dx = clientX - cx;
        let dy = clientY - cy;
        let dist = Math.hypot(dx, dy);

        if (dist > maxRadius) {
          dx = (dx / dist) * maxRadius;
          dy = (dy / dist) * maxRadius;
          dist = maxRadius;
        }

        const resp = computeStickResponse(dist, maxRadius, deadzonePx, sens);
        if (!resp.active) {
          this.touchMoveX = 0;
          this.touchMoveY = 0;
          this.touchMoveActive = false;
          moveWrap?.classList?.remove('is-moving');
          moveKnob.style.transform = `translate(calc(-50% + ${dx * 0.4}px), calc(-50% + ${dy * 0.4}px))`;
          return;
        }

        const mag = resp.mag;
        const targetX = (dx / dist) * mag;
        const targetY = (dy / dist) * mag;
        this._rawTouchMoveX = targetX;
        this._rawTouchMoveY = targetY;
        const lerp = 0.72;
        this.touchMoveX = this.touchMoveX * (1 - lerp) + targetX * lerp;
        this.touchMoveY = this.touchMoveY * (1 - lerp) + targetY * lerp;
        this.touchMoveActive = true;
        this._lastMoveInputAt = performance.now();
        moveWrap?.classList?.add('is-moving');
        moveKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      };

      moveZone.addEventListener('pointerdown', (e) => {
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        movePointerId = e.pointerId;
        if (this.joystickMode === 'floating') {
          const rect = moveZone.getBoundingClientRect();
          const restCx = rect.left + rect.width / 2;
          const restCy = rect.top + rect.height / 2;
          const shiftX = Math.max(-44, Math.min(44, e.clientX - restCx));
          const shiftY = Math.max(-44, Math.min(44, e.clientY - restCy));
          floatOrigin = { x: restCx + shiftX, y: restCy + shiftY };
          if (moveZone.style) moveZone.style.transform = `translate(${shiftX.toFixed(1)}px, ${shiftY.toFixed(1)}px)`;
        } else {
          floatOrigin = null;
        }
        try {
          moveZone.setPointerCapture(e.pointerId);
        } catch (_) {}
        updateMoveStick(e.clientX, e.clientY);
      });

      moveZone.addEventListener('pointermove', (e) => {
        if (e.pointerId === movePointerId) {
          e.preventDefault();
          e.stopPropagation();
          const coalesced = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : null;
          const sample = coalesced && coalesced.length > 0 ? coalesced[coalesced.length - 1] : e;
          updateMoveStick(sample.clientX, sample.clientY);
        }
      });

      moveZone.addEventListener('pointerup', (e) => {
        if (e.pointerId === movePointerId) {
          e.preventDefault();
          e.stopPropagation();
          resetMoveStick();
        }
      });
      moveZone.addEventListener('pointercancel', (e) => {
        e.stopPropagation();
        resetMoveStick();
      });
      moveZone.addEventListener('lostpointercapture', (e) => {
        if (e.pointerId === movePointerId) {
          resetMoveStick();
        }
      });
    }

    // 2. Aim & Fire Joystick (Optional / Twin-stick)
    if (aimZone && aimKnob) {
      let aimPointerId = null;

      const resetAimStick = () => {
        aimPointerId = null;
        this.touchAimX = 0;
        this.touchAimY = 0;
        this.touchAimActive = false;
        aimKnob.style.transform = 'translate(-50%, -50%)';
      };

      const updateAimStick = (clientX, clientY) => {
        wakeOverlay();
        const rect = aimZone.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const maxRadius = Math.max(52, Math.min(72, (rect.width || 96) * 0.48));
        const sens = Math.max(0.6, Math.min(2.2, this.joystickSensitivity || 1.15));
        const deadzonePx = Math.max(4, Math.min(14, this.joystickDeadzone || 5));

        let dx = clientX - cx;
        let dy = clientY - cy;
        let dist = Math.hypot(dx, dy);

        if (dist > maxRadius) {
          dx = (dx / dist) * maxRadius;
          dy = (dy / dist) * maxRadius;
          dist = maxRadius;
        }

        if (dist <= deadzonePx) {
          this.touchAimX = 0;
          this.touchAimY = 0;
          this.touchAimActive = false;
          aimKnob.style.transform = `translate(calc(-50% + ${dx * 0.4}px), calc(-50% + ${dy * 0.4}px))`;
          return;
        }

        const t = (dist - deadzonePx) / (maxRadius - deadzonePx);
        const curved = Math.pow(t, 0.78);
        const mag = Math.min(1, curved * sens);

        const lerp = 0.55;
        this.touchAimX = this.touchAimX * (1 - lerp) + (dx / dist) * mag * lerp;
        this.touchAimY = this.touchAimY * (1 - lerp) + (dy / dist) * mag * lerp;
        this.touchAimActive = true;
        aimKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      };

      aimZone.addEventListener('pointerdown', (e) => {
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        aimPointerId = e.pointerId;
        try {
          aimZone.setPointerCapture(e.pointerId);
        } catch (_) {}
        updateAimStick(e.clientX, e.clientY);
      });

      aimZone.addEventListener('pointermove', (e) => {
        if (e.pointerId === aimPointerId) {
          e.preventDefault();
          e.stopPropagation();
          updateAimStick(e.clientX, e.clientY);
        }
      });

      aimZone.addEventListener('pointerup', (e) => {
        if (e.pointerId === aimPointerId) {
          e.preventDefault();
          e.stopPropagation();
          resetAimStick();
        }
      });
      aimZone.addEventListener('pointercancel', (e) => {
        e.stopPropagation();
        resetAimStick();
      });
      aimZone.addEventListener('lostpointercapture', (e) => {
        if (e.pointerId === aimPointerId) {
          resetAimStick();
        }
      });
    }

    // 3. Quick Fire Button (with full pointer lifecycle cleanup)
    if (fireBtn) {
      fireBtn.addEventListener('pointerdown', (e) => {
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        try {
          fireBtn.setPointerCapture?.(e.pointerId);
        } catch (_) {}
        this.touchFire = true;
        fireBtn.classList.add('active');
        fireBtn.setAttribute?.('aria-pressed', 'true');
        onButtonPress?.(fireBtn);
      });
      const endFire = (e) => {
        if (e) e.stopPropagation();
        this.touchFire = false;
        fireBtn.classList.remove('active');
        fireBtn.setAttribute?.('aria-pressed', 'false');
      };
      fireBtn.addEventListener('pointerup', endFire);
      fireBtn.addEventListener('pointercancel', endFire);
      fireBtn.addEventListener('pointerleave', endFire);
      fireBtn.addEventListener('lostpointercapture', endFire);
    }

    // 4. Phase Dash Button
    if (dashBtn) {
      dashBtn.addEventListener('pointerdown', (e) => {
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        this.dashJustTriggered = true;
        this.touchDashHeld = true;
        dashBtn.classList.add('active');
        triggerPressPulse(dashBtn);
      });
      const endDash = (e) => {
        if (e) e.stopPropagation();
        this.touchDashHeld = false;
        dashBtn.classList.remove('active');
      };
      dashBtn.addEventListener('pointerup', endDash);
      dashBtn.addEventListener('pointercancel', endDash);
    }

    // 5. Atom / Nuke Missile Button
    if (atomBtn) {
      let lastAtomPtrAt = 0;
      atomBtn.addEventListener('pointerdown', (e) => {
        lastAtomPtrAt = performance.now();
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        this.bombJustTriggered = true;
        atomBtn.classList.add('active');
        triggerPressPulse(atomBtn);
      });
      atomBtn.addEventListener('click', (e) => {
        if (performance.now() - lastAtomPtrAt < 350) return;
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        this.bombJustTriggered = true;
        triggerPressPulse(atomBtn);
      });
      const endAtom = (e) => {
        if (e) e.stopPropagation();
        atomBtn.classList.remove('active');
      };
      atomBtn.addEventListener('pointerup', endAtom);
      atomBtn.addEventListener('pointercancel', endAtom);
    }

    // 5b. Tsar Bomba Blood-Red Nuclear Trigger Button
    if (tsarBtn) {
      let lastTsarPtrAt = 0;
      tsarBtn.addEventListener('pointerdown', (e) => {
        lastTsarPtrAt = performance.now();
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        this.tsarJustTriggered = true;
        tsarBtn.classList.add('active');
        triggerPressPulse(tsarBtn);
      });
      tsarBtn.addEventListener('click', (e) => {
        if (performance.now() - lastTsarPtrAt < 350) return;
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        this.tsarJustTriggered = true;
        triggerPressPulse(tsarBtn);
      });
      const endTsar = (e) => {
        if (e) e.stopPropagation();
        tsarBtn.classList.remove('active');
      };
      tsarBtn.addEventListener('pointerup', endTsar);
      tsarBtn.addEventListener('pointercancel', endTsar);
    }
  }

  _hasAimKeysDown() {
    return (
      this.keysDown.has('ArrowUp') ||
      this.keysDown.has('ArrowDown') ||
      this.keysDown.has('ArrowLeft') ||
      this.keysDown.has('ArrowRight')
    );
  }

  /**
   * Direct touch-to-move / drag tracking for mobile and web.
   * Returns relative-offset touch steering target so the finger never obscures the ship.
   * Also synchronizes boundaries so taking U-turns from the top/edges has zero deadzone.
   * @param {number} playerX
   * @param {number} playerY
   * @param {number} [width]
   * @param {number} [height]
   * @returns {{ hasTouchTarget: boolean, targetX: number, targetY: number }}
   */
  getTouchTarget(playerX, playerY, width = null, height = null, bottomMargin = 24) {
    if (!this.touchDragging) {
      this._touchNeedsAnchor = false;
      return { hasTouchTarget: false, targetX: playerX, targetY: playerY };
    }

    if (this._touchNeedsAnchor) {
      this.touchPlayerStartX = playerX;
      this.touchPlayerStartY = playerY;
      this._touchNeedsAnchor = false;
    }

    let scaleX = 1;
    let scaleY = 1;
    if (this.canvas && typeof this.canvas.getBoundingClientRect === 'function') {
      const rect = this.canvas.getBoundingClientRect();
      const cssW = this.canvas.clientWidth || rect.width || 0;
      const cssH = this.canvas.clientHeight || rect.height || 0;
      if (rect.width > 0 && cssW > 0) scaleX = cssW / rect.width;
      if (rect.height > 0 && cssH > 0) scaleY = cssH / rect.height;
    }

    const deltaX = (this.touchCurrentClientX - this.touchStartClientX) * scaleX;
    const deltaY = (this.touchCurrentClientY - this.touchStartClientY) * scaleY;

    let targetX = this.touchPlayerStartX + deltaX;
    // Thumb Occlusion fix: ship sits 68px above the touch point on mobile screens
    const verticalTouchOffset = this.isTouchDrag ? 68 : 0;
    let targetY = this.touchPlayerStartY + deltaY - verticalTouchOffset;

    // Prevent desync when ship is clamped against top/bottom/left/right boundary
    // so reversing finger direction immediately responds and triggers responsive U-turns
    if (width && height) {
      const margin = 24;
      const bMargin = Math.max(margin, Number(bottomMargin) || margin);
      const clampedX = Math.max(margin, Math.min(width - margin, targetX));
      const clampedY = Math.max(margin, Math.min(height - bMargin, targetY));

      if (clampedX !== targetX) {
        this.touchStartClientX += (targetX - clampedX) / Math.max(0.1, scaleX);
        targetX = clampedX;
      }
      if (clampedY !== targetY) {
        this.touchStartClientY += (targetY - clampedY) / Math.max(0.1, scaleY);
        targetY = clampedY;
      }
    }

    return {
      hasTouchTarget: true,
      targetX,
      targetY,
    };
  }

  setKeyBindings(bindings) {
    if (bindings && typeof bindings === 'object') {
      this.keyBindings = { ...bindings };
    }
    return this.keyBindings;
  }

  vibrateGamepad(durationMs = 45, weak = 0.35, strong = 0.65) {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return false;
    try {
      const pads = navigator.getGamepads();
      if (!pads) return false;
      for (const pad of pads) {
        const act = pad?.vibrationActuator;
        if (act && typeof act.playEffect === 'function') {
          act.playEffect('dual-rumble', {
            startDelay: 0,
            duration: Math.max(15, Math.min(250, Number(durationMs) || 45)),
            weakMagnitude: Math.max(0, Math.min(1, Number(weak) || 0.35)),
            strongMagnitude: Math.max(0, Math.min(1, Number(strong) || 0.65)),
          }).catch?.(() => { });
          return true;
        }
      }
    } catch (_) { }
    return false;
  }

  /**
   * Normalized 8-directional movement vector (Flight heading).
   * WASD, Left Joystick, Gamepad stick, and Motion Capture / Tilt control ship movement.
   */
  getMoveVector() {
    let x = this.touchMoveX + this.gamepadMoveX;
    let y = this.touchMoveY + this.gamepadMoveY;

    const kb = this.keyBindings || {};
    const hasCustomWasd =
      this.keysDown.has('KeyA') ||
      this.keysDown.has('KeyD') ||
      this.keysDown.has('KeyW') ||
      this.keysDown.has('KeyS') ||
      (kb.left && this.keysDown.has(kb.left)) ||
      (kb.right && this.keysDown.has(kb.right)) ||
      (kb.up && this.keysDown.has(kb.up)) ||
      (kb.down && this.keysDown.has(kb.down));

    if (this.keysDown.has('KeyA') || (kb.left && kb.left !== 'KeyA' && kb.left !== 'ArrowLeft' && this.keysDown.has(kb.left))) x -= 1;
    if (this.keysDown.has('KeyD') || (kb.right && kb.right !== 'KeyD' && kb.right !== 'ArrowRight' && this.keysDown.has(kb.right))) x += 1;
    if (this.keysDown.has('KeyW') || (kb.up && kb.up !== 'KeyW' && kb.up !== 'ArrowUp' && this.keysDown.has(kb.up))) y -= 1;
    if (this.keysDown.has('KeyS') || (kb.down && kb.down !== 'KeyS' && kb.down !== 'ArrowDown' && this.keysDown.has(kb.down))) y += 1;

    // Fallback: If player is NOT using WASD/ESDF and right stick is not actively aiming,
    // allow Arrow keys to move the ship (clean twin-stick strafe separation with mouse aim)
    const hasArrows =
      this.keysDown.has('ArrowLeft') ||
      this.keysDown.has('ArrowRight') ||
      this.keysDown.has('ArrowUp') ||
      this.keysDown.has('ArrowDown');
    if ((!hasCustomWasd || hasArrows) && !this.touchAimActive && !this.gamepadAimActive) {
      if (this.keysDown.has('ArrowLeft')) x -= 1;
      if (this.keysDown.has('ArrowRight')) x += 1;
      if (this.keysDown.has('ArrowUp')) y -= 1;
      if (this.keysDown.has('ArrowDown')) y += 1;
    }

    // Motion Capture / Device Tilt Steering on mobile (active ONLY when explicitly enabled by user)
    this.isTiltActive = false;
    if (this.tiltEnabled && this.hasMotionData && !hasCustomWasd && Math.hypot(x, y) === 0) {
      // Must exceed explicit intentional tilt deadzone so neutral hold NEVER moves the ship
      if (Math.hypot(this.tiltX, this.tiltY) > 0.08) {
        x = this.tiltX * 0.95;
        y = this.tiltY * 0.95;
        this.isTiltActive = true;
      }
    }

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y, hasMove: len > 0.06, isTiltActive: this.isTiltActive };
  }

  /**
   * Weapon Aim & Fire state, computed separately from movement.
   * Supports 360° twin-stick/cursor aiming or classic fixed forward vertical aiming.
   * @param {number} playerX
   * @param {number} playerY
   * @param {Array<object>} [enemies]
   * @returns {{ hasAim: boolean, aimAngle: number|null, isFiring: boolean }}
   */
  getAimState(playerX, playerY, enemies = []) {
    // If classic aim mode is active, strictly aim straight up towards top of screen (-Math.PI / 2)
    if (this.aimMode === 'classic') {
      return {
        hasAim: true,
        aimAngle: -Math.PI / 2,
        isFiring: this.isFireHeld(),
      };
    }

    // 1. Right Joystick has highest priority on mobile
    if (this.touchAimActive) {
      let angle = Math.atan2(this.touchAimY, this.touchAimX);
      angle = this._applyAimAssist(angle, playerX, playerY, enemies);
      return {
        hasAim: true,
        aimAngle: angle,
        isFiring: true,
      };
    }

    // 2. Gamepad Right Stick
    if (this.gamepadAimActive) {
      let angle = Math.atan2(this.gamepadAimY, this.gamepadAimX);
      angle = this._applyAimAssist(angle, playerX, playerY, enemies);
      return {
        hasAim: true,
        aimAngle: angle,
        isFiring: true,
      };
    }

    // 3. Keyboard Arrow Keys (Twin-stick keyboard control)
    let ax = 0;
    let ay = 0;
    if (this.keysDown.has('ArrowLeft')) ax -= 1;
    if (this.keysDown.has('ArrowRight')) ax += 1;
    if (this.keysDown.has('ArrowUp')) ay -= 1;
    if (this.keysDown.has('ArrowDown')) ay += 1;

    const hasWASD =
      this.keysDown.has('KeyA') ||
      this.keysDown.has('KeyD') ||
      this.keysDown.has('KeyW') ||
      this.keysDown.has('KeyS');

    if (Math.hypot(ax, ay) > 0 && (hasWASD || this.touchMoveActive || this.keysDown.has('Space'))) {
      let angle = Math.atan2(ay, ax);
      angle = this._applyAimAssist(angle, playerX, playerY, enemies);
      return {
        hasAim: true,
        aimAngle: angle,
        isFiring: true,
      };
    }

    // 4. Mouse Aim in 360 degrees
    if (this.useMouseAim) {
      const angle = Math.atan2(this.mouseY - playerY, this.mouseX - playerX);
      return {
        hasAim: true,
        aimAngle: angle,
        isFiring: this.isFireHeld(),
      };
    }

    // 5. Default: No independent aim vector active
    return {
      hasAim: false,
      aimAngle: null,
      isFiring: this.isFireHeld(),
    };
  }

  _applyAimAssist(angle, playerX, playerY, enemies) {
    if (!enemies || enemies.length === 0) return angle;
    let bestDist = 360;
    let bestDiff = 0.28; // ~16 degree cone
    let targetAngle = null;

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e || e.hp <= 0) continue;
      const dx = e.x - playerX;
      const dy = e.y - playerY;
      const dist = Math.hypot(dx, dy);
      if (dist > 360) continue;

      const toEnemy = Math.atan2(dy, dx);
      const rawDiff = toEnemy - angle;
      const diff = Number.isFinite(rawDiff) ? Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff)) : 0;
      const absDiff = Math.abs(diff);

      if (absDiff < bestDiff && dist < bestDist) {
        bestDiff = absDiff;
        bestDist = dist;
        targetAngle = toEnemy;
      }
    }

    if (targetAngle !== null) {
      // Gentle 35% gimbal assist magnetic pull towards target
      const rawDiff = targetAngle - angle;
      const diff = Number.isFinite(rawDiff) ? Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff)) : 0;
      return angle + diff * 0.35;
    }
    return angle;
  }

  isFocusHeld() {
    return Boolean(
      this.keysDown.has('ControlLeft') ||
      this.keysDown.has('ControlRight') ||
      this.keysDown.has('AltLeft') ||
      this.keysDown.has('AltRight') ||
      this.keysDown.has('KeyZ')
    );
  }

  toggleAimMode() {
    this.aimMode = Storage.toggleAimMode?.() || (this.aimMode === 'classic' ? '360' : 'classic');
    return this.aimMode;
  }

  pollGamepad() {
    if (typeof navigator === 'undefined' || !navigator.getGamepads) return;
    const gamepads = navigator.getGamepads();
    if (!gamepads) return;
    const wasConnected = Boolean(this.gamepadConnected);
    let pad = null;
    for (let i = 0; i < gamepads.length; i++) {
      if (gamepads[i] && gamepads[i].connected) {
        pad = gamepads[i];
        break;
      }
    }
    if (!pad) {
      this.gamepadConnected = false;
      this.gamepadMoveX = 0;
      this.gamepadMoveY = 0;
      this.gamepadAimX = 0;
      this.gamepadAimY = 0;
      this.gamepadAimActive = false;
      this.gamepadFire = false;
      if (wasConnected) this.onGamepadConnectionChange?.(false);
      return;
    }

    this.gamepadConnected = true;
    if (!wasConnected) this.onGamepadConnectionChange?.(true);
    this._notifyGesture();

    // Left Stick (Axes 0, 1) - Movement with 0.15 deadzone
    const lx = pad.axes[0] || 0;
    const ly = pad.axes[1] || 0;
    const lLen = Math.hypot(lx, ly);
    if (lLen > 0.15) {
      this.gamepadMoveX = lx;
      this.gamepadMoveY = ly;
    } else {
      this.gamepadMoveX = 0;
      this.gamepadMoveY = 0;
    }

    // Right Stick (Axes 2, 3) - Weapon Aim with 0.15 deadzone
    const rx = pad.axes[2] || 0;
    const ry = pad.axes[3] || 0;
    const rLen = Math.hypot(rx, ry);
    if (rLen > 0.15) {
      this.gamepadAimX = rx;
      this.gamepadAimY = ry;
      this.gamepadAimActive = true;
    } else {
      this.gamepadAimX = 0;
      this.gamepadAimY = 0;
      this.gamepadAimActive = false;
    }

    const isBtnPressed = (idx) => Boolean(pad.buttons[idx] && (pad.buttons[idx].pressed || pad.buttons[idx].value > 0.5));
    const checkJustPressed = (idx) => {
      const pressed = isBtnPressed(idx);
      const wasPressed = this.prevGamepadButtons.has(idx);
      return pressed && !wasPressed;
    };

    // A (0) or Right Trigger (7) = Fire
    this.gamepadFire = isBtnPressed(0) || isBtnPressed(7);

    // B (1) or LB (4) = Dash
    if (checkJustPressed(1) || checkJustPressed(4)) {
      this.dashJustTriggered = true;
      this.dashBufferTimer = 0.1;
    }

    // X (2) or RB (5) = Weapon Switch
    if (checkJustPressed(2) || checkJustPressed(5)) {
      this.weaponSwitchJustTriggered = true;
    }

    // Y (3) or LT (6) = Atom Bomb
    if (checkJustPressed(3) || checkJustPressed(6)) {
      this.bombJustTriggered = true;
    }

    // Start (9) = Pause
    if (checkJustPressed(9)) {
      this.keysJustPressed.add('KeyP');
    }

    // Select / Back (8) = Toggle Aim Mode
    if (checkJustPressed(8)) {
      this.toggleAimMode();
    }

    this.prevGamepadButtons.clear();
    for (let i = 0; i < pad.buttons.length; i++) {
      if (isBtnPressed(i)) {
        this.prevGamepadButtons.add(i);
      }
    }
  }

  isFireHeld() {
    return (
      this.autoFire ||
      this.keysDown.has('Space') ||
      this.mouseDown ||
      this.touchFire ||
      this.touchAimActive ||
      this.gamepadFire ||
      (this._hasAimKeysDown() &&
        (this.keysDown.has('KeyW') ||
          this.keysDown.has('KeyA') ||
          this.keysDown.has('KeyS') ||
          this.keysDown.has('KeyD')))
    );
  }

  wasPressed(code) {
    return this.keysJustPressed.has(code);
  }

  wasDashPressed() {
    const kbDash = this.keyBindings?.dash;
    const holdDash =
      this.dashInputMode === 'hold' &&
      (this.touchDashHeld ||
        this.keysDown.has('ShiftLeft') ||
        this.keysDown.has('ShiftRight') ||
        (kbDash && this.keysDown.has(kbDash)));
    return (
      holdDash ||
      this.dashJustTriggered ||
      this.dashBufferTimer > 0 ||
      this.keysJustPressed.has('ShiftLeft') ||
      this.keysJustPressed.has('ShiftRight') ||
      Boolean(kbDash && this.keysJustPressed.has(kbDash))
    );
  }

  wasPausePressed() {
    return (
      this.keysJustPressed.has('KeyP') || this.keysJustPressed.has('Escape')
    );
  }

  triggerBombAction() {
    this.bombJustTriggered = true;
  }

  triggerDashAction() {
    this.dashJustTriggered = true;
    this.dashBufferTimer = 0.14;
  }

  triggerFirePulse(durationMs = 140) {
    this.touchFire = true;
    setTimeout(() => {
      this.touchFire = false;
    }, durationMs);
  }

  wasBombPressed() {
    const kbAtom = this.keyBindings?.atom;
    return (
      this.bombJustTriggered ||
      this.keysJustPressed.has('Space') ||
      this.keysJustPressed.has('KeyB') ||
      Boolean(kbAtom && this.keysJustPressed.has(kbAtom))
    );
  }

  triggerTsarAction() {
    this.tsarJustTriggered = true;
  }

  wasTsarPressed() {
    const kbTsar = this.keyBindings?.tsar;
    return (
      this.tsarJustTriggered ||
      this.keysJustPressed.has('KeyT') ||
      Boolean(kbTsar && this.keysJustPressed.has(kbTsar))
    );
  }

  triggerWeaponSwitchAction() {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - (this._lastWeaponSwitchAt || 0) < 180) return;
    this._lastWeaponSwitchAt = now;
    this.weaponSwitchJustTriggered = true;
  }

  wasWeaponSwitchPressed() {
    const kbSwap = this.keyBindings?.swap;
    return (
      this.weaponSwitchJustTriggered ||
      this.keysJustPressed.has('KeyQ') ||
      this.keysJustPressed.has('KeyE') ||
      this.keysJustPressed.has('KeyX') ||
      Boolean(kbSwap && this.keysJustPressed.has(kbSwap))
    );
  }

  setTiltSensitivity(val) {
    this.tiltSensitivity = Math.max(0.5, Math.min(3.5, Number(val) || 1.5));
  }

  setJoystickSensitivity(val) {
    this.joystickSensitivity = Math.max(0.6, Math.min(2.2, Number(val) || 1.15));
  }

  setJoystickMode(mode) {
    this.joystickMode = mode === 'floating' ? 'floating' : 'fixed';
  }

  setJoystickDeadzone(px) {
    // allow 4 / 5 / 7 / 9 / 11
    const allowed = [4, 5, 7, 9, 11];
    const n = Number(px);
    this.joystickDeadzone = allowed.includes(n) ? n : 5;
  }

  setDashInputMode(mode) {
    this.dashInputMode = mode === 'hold' || mode === 'button_only' ? mode : 'tap';
  }

  setOneThumbMode(enabled) {
    this.oneThumbMode = Boolean(enabled);
    if (this.oneThumbMode) this.autoFire = true;
  }

  setTwoFingerAtom(enabled) {
    this.twoFingerAtom = Boolean(enabled);
  }

  _bindDeviceOrientation() {
    if (typeof window === 'undefined') return;

    const onOrientation = (e) => {
      // If motion tilt is OFF, strictly ignore all gyroscope/accelerometer sensor inputs
      if (!this.tiltEnabled) {
        this.tiltX = 0;
        this.tiltY = 0;
        this.targetTiltX = 0;
        this.targetTiltY = 0;
        this.isTiltActive = false;
        return;
      }
      if (e.beta === null || e.gamma === null) return;
      this.hasMotionData = true;
      this.lastRawBeta = e.beta;
      this.lastRawGamma = e.gamma;

      // Auto-establish baseline resting posture on first orientation event
      if (!this._tiltHasBaseline) {
        this.calibratedBeta = Math.max(10, Math.min(70, e.beta));
        this.calibratedGamma = Math.max(-30, Math.min(30, e.gamma));
        this._tiltHasBaseline = true;
      }

      // Detect screen orientation to swap/invert axes seamlessly in landscape vs portrait
      let screenAngle = 0;
      if (
        typeof window.screen !== 'undefined' &&
        window.screen.orientation &&
        typeof window.screen.orientation.angle === 'number'
      ) {
        screenAngle = window.screen.orientation.angle;
      } else if (typeof window.orientation === 'number') {
        screenAngle = window.orientation;
      }

      const deltaPitch = e.beta - this.calibratedBeta;
      const deltaRoll = e.gamma - this.calibratedGamma;

      let rawX = deltaRoll;
      let rawY = deltaPitch;

      if (screenAngle === 90) {
        rawX = deltaPitch;
        rawY = -deltaRoll;
      } else if (screenAngle === -90 || screenAngle === 270) {
        rawX = -deltaPitch;
        rawY = deltaRoll;
      } else if (screenAngle === 180) {
        rawX = -deltaRoll;
        rawY = -deltaPitch;
      }

      // Sensitivity-scaled deadzone & range:
      // Higher sensitivity tightens deadzone so slight wrist gestures steer immediately
      const sens = Math.max(0.5, Math.min(3.5, this.tiltSensitivity));
      const deadzone = 1.6 / Math.sqrt(sens);
      const maxRange = 20 / sens;

      let targetTiltX = 0;
      const absX = Math.abs(rawX);
      if (absX > deadzone) {
        const sign = Math.sign(rawX);
        const norm = Math.min(1, (absX - deadzone) / (maxRange - deadzone));
        targetTiltX = sign * Math.pow(norm, 1.15);
      }

      let targetTiltY = 0;
      const absY = Math.abs(rawY);
      if (absY > deadzone) {
        const sign = Math.sign(rawY);
        const norm = Math.min(1, (absY - deadzone) / (maxRange - deadzone));
        // Tilt phone forward (pitch away from face) -> move UP (-Y)
        // Tilt phone backward (pitch towards chest) -> move DOWN (+Y)
        targetTiltY = sign * Math.pow(norm, 1.15);
      }

      this.targetTiltX = targetTiltX;
      this.targetTiltY = targetTiltY;
    };

    window.addEventListener('deviceorientation', onOrientation, { passive: true });
  }

  /**
   * Called every fixed 60Hz tick to smoothly interpolate tilt without sensor jitter or lag,
   * poll gamepad controllers, and update input buffer timers.
   * @param {number} dt
   */
  update(dt) {
    if (this.dashBufferTimer > 0) {
      this.dashBufferTimer = Math.max(0, this.dashBufferTimer - dt);
    }
    if (this.touchMoveActive && typeof this._rawTouchMoveX === 'number' && typeof this._rawTouchMoveY === 'number') {
      const stickBlend = 1 - Math.exp(-32 * Math.min(0.05, dt || 0.016));
      this.touchMoveX += (this._rawTouchMoveX - this.touchMoveX) * stickBlend;
      this.touchMoveY += (this._rawTouchMoveY - this.touchMoveY) * stickBlend;
    }
    this.pollGamepad();
    this.updateMotion(dt);
  }

  /**
   * Called every fixed 60Hz tick to smoothly interpolate tilt without sensor jitter or lag.
   * Frame-rate independent exponential smoothing responds in ~40ms with zero overshoot.
   * @param {number} dt
   */
  updateMotion(dt) {
    if (!this.tiltEnabled || !this.hasMotionData) {
      this.tiltX = 0;
      this.tiltY = 0;
      this.isTiltActive = false;
      return;
    }

    const responseRate = 18 + this.tiltSensitivity * 8;
    const blend = 1 - Math.exp(-responseRate * Math.min(0.05, dt));
    this.tiltX += (this.targetTiltX - this.tiltX) * blend;
    this.tiltY += (this.targetTiltY - this.tiltY) * blend;
  }

  calibrateTilt(customBeta = null, customGamma = null) {
    if (customBeta !== null && customGamma !== null) {
      this.calibratedBeta = customBeta;
      this.calibratedGamma = customGamma;
      this._tiltHasBaseline = true;
    } else if (this.hasMotionData) {
      this.calibratedBeta = this.lastRawBeta;
      this.calibratedGamma = this.lastRawGamma;
      this._tiltHasBaseline = true;
    } else {
      this._tiltHasBaseline = false;
    }
    this.tiltX = 0;
    this.tiltY = 0;
    this.targetTiltX = 0;
    this.targetTiltY = 0;
  }

  toggleTilt() {
    this.tiltEnabled = !this.tiltEnabled;
    this.tiltX = 0;
    this.tiltY = 0;
    this.targetTiltX = 0;
    this.targetTiltY = 0;
    this.isTiltActive = false;
    if (this.tiltEnabled) {
      this.calibrateTilt();
    }
    return this.tiltEnabled;
  }

  requestMotionPermission() {
    this.motionPermissionRequested = true;
    if (
      typeof DeviceOrientationEvent !== 'undefined' &&
      typeof DeviceOrientationEvent.requestPermission === 'function'
    ) {
      DeviceOrientationEvent.requestPermission()
        .then((resp) => {
          if (resp === 'granted') {
            if (this.tiltEnabled) {
              this.calibrateTilt();
            }
          }
        })
        .catch(() => {});
    }
  }

  /**
   * Clear leftover pointer/touch drag flags when launching a new run from menu buttons.
   */
  resetRunStartInput() {
    this.touchDragging = false;
    this.touchPointerId = null;
    this._touchNeedsAnchor = false;
    this.mouseDown = false;
    this.wheelDeltaY = 0;
    this.touchScrollDeltaY = 0;
    this.pointerJustClicked = false;
    this.dashJustTriggered = false;
    this.bombJustTriggered = false;
    this.tsarJustTriggered = false;
    this.weaponSwitchJustTriggered = false;
  }

  /**
   * Clear edge-triggered flags at the end of a fixed simulation tick.
   */
  endTick() {
    this.keysJustPressed.clear();
    this.wheelDeltaY = 0;
    this.touchScrollDeltaY = 0;
    this.pointerJustClicked = false;
    this.dashJustTriggered = false;
    this.bombJustTriggered = false;
    this.tsarJustTriggered = false;
    this.weaponSwitchJustTriggered = false;
  }
}
