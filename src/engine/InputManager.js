/**
 * Manages keyboard, mouse/pointer, and dual-stick touch controls.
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
    this._onFirstGesture = onFirstGesture;
    this._unlocked = false;

    this.keysDown = new Set();
    this.keysJustPressed = new Set();

    // Pointer / Mouse state in logical CSS pixels
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDown = false;
    this.mouseMovedDistance = 0;
    this.useMouseAim = false;
    this.pointerJustClicked = false;
    this.dashJustTriggered = false;
    this.bombJustTriggered = false;
    this.weaponSwitchJustTriggered = false;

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

    // Auto-fire enabled by default for fluid arcade combat
    this.autoFire = true;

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

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      this._notifyGesture();
      if (
        ['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
          e.code
        )
      ) {
        e.preventDefault();
      }
      if (!this.keysDown.has(e.code)) {
        this.keysJustPressed.add(e.code);
      }
      this.keysDown.add(e.code);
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

    this.canvas.addEventListener('pointermove', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      if (this._lastMouseX !== null) {
        const dx = x - this._lastMouseX;
        const dy = y - this._lastMouseY;
        this.mouseMovedDistance += Math.hypot(dx, dy);
        if (this.mouseMovedDistance > 10 && e.pointerType === 'mouse') {
          this.useMouseAim = true;
        }
      }
      this._lastMouseX = x;
      this._lastMouseY = y;
      this.mouseX = x;
      this.mouseY = y;

      if (this.touchDragging && (this.touchPointerId === null || e.pointerId === this.touchPointerId)) {
        this.touchCurrentClientX = e.clientX;
        this.touchCurrentClientY = e.clientY;
      }
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this._notifyGesture();

      // iOS Safari explicit permission trigger inside direct user gesture context
      if (
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function' &&
        !this.motionPermissionRequested
      ) {
        this.requestMotionPermission();
      }

      const rect = this.canvas.getBoundingClientRect();
      this.mouseX = e.clientX - rect.left;
      this.mouseY = e.clientY - rect.top;

      if (e.button === 2) {
        this.dashJustTriggered = true;
      } else {
        this.mouseDown = true;
        this.pointerJustClicked = true;
        if (e.pointerType === 'mouse') {
          this.useMouseAim = true;
          this.isTouchDrag = false;
        } else {
          this.isTouchDrag = true;
        }

        // Double-tap detection for instant Phase Dash gesture on touch
        const now = performance.now();
        if (now - this._lastTapTime < 290) {
          this.dashJustTriggered = true;
        }
        this._lastTapTime = now;

        // Initialize direct touch-to-move drag tracking
        this.touchDragging = true;
        this.touchPointerId = e.pointerId;
        this.touchStartClientX = e.clientX;
        this.touchStartClientY = e.clientY;
        this.touchCurrentClientX = e.clientX;
        this.touchCurrentClientY = e.clientY;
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
        this.touchDragging = false;
        this.touchPointerId = null;
        this._touchNeedsAnchor = false;
      }
    };

    window.addEventListener('pointerup', endPointer);
    window.addEventListener('pointercancel', endPointer);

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
   *   btnMobileWeapon?: HTMLElement,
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
    const moveZone = options.joystickBase || options.virtualJoystick || options.moveZone || options.stickZone;
    const moveKnob = options.joystickKnob || options.moveKnob || options.stickKnob;
    const aimZone = options.aimZone;
    const aimKnob = options.aimKnob;
    const fireBtn = options.fireBtn;
    const dashBtn = options.btnMobileDash || options.dashBtn;
    const atomBtn = options.btnMobileAtom;
    const weaponBtn = options.btnMobileWeapon;

    let fadeTimer = null;
    const wakeOverlay = () => {
      if (!touchOverlay) return;
      touchOverlay.classList.add('touch-active');
      if (fadeTimer) clearTimeout(fadeTimer);
      fadeTimer = setTimeout(() => {
        touchOverlay.classList.remove('touch-active');
      }, 2000);
    };

    const maxRadius = 42;

    // 1. Move Joystick (Left Stick: Controls ship motion direction)
    if (moveZone && moveKnob) {
      let movePointerId = null;

      const resetMoveStick = () => {
        movePointerId = null;
        this.touchMoveX = 0;
        this.touchMoveY = 0;
        this.touchMoveActive = false;
        moveKnob.style.transform = 'translate(-50%, -50%)';
      };

      const updateMoveStick = (clientX, clientY) => {
        wakeOverlay();
        const rect = moveZone.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxRadius) {
          dx = (dx / dist) * maxRadius;
          dy = (dy / dist) * maxRadius;
        }
        this.touchMoveX = dx / maxRadius;
        this.touchMoveY = dy / maxRadius;
        this.touchMoveActive = dist > 5;
        moveKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      };

      moveZone.addEventListener('pointerdown', (e) => {
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        movePointerId = e.pointerId;
        try {
          moveZone.setPointerCapture(e.pointerId);
        } catch (_) {}
        updateMoveStick(e.clientX, e.clientY);
      });

      moveZone.addEventListener('pointermove', (e) => {
        if (e.pointerId === movePointerId) {
          e.preventDefault();
          e.stopPropagation();
          updateMoveStick(e.clientX, e.clientY);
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
        let dx = clientX - cx;
        let dy = clientY - cy;
        const dist = Math.hypot(dx, dy);
        if (dist > maxRadius) {
          dx = (dx / dist) * maxRadius;
          dy = (dy / dist) * maxRadius;
        }
        this.touchAimX = dx / maxRadius;
        this.touchAimY = dy / maxRadius;
        this.touchAimActive = dist > 8;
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
    }

    // 3. Quick Fire Button
    if (fireBtn) {
      fireBtn.addEventListener('pointerdown', (e) => {
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        this.touchFire = true;
        fireBtn.classList.add('active');
      });
      const endFire = (e) => {
        if (e) e.stopPropagation();
        this.touchFire = false;
        fireBtn.classList.remove('active');
      };
      fireBtn.addEventListener('pointerup', endFire);
      fireBtn.addEventListener('pointercancel', endFire);
      fireBtn.addEventListener('pointerleave', endFire);
    }

    // 4. Phase Dash Button
    if (dashBtn) {
      dashBtn.addEventListener('pointerdown', (e) => {
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        this.dashJustTriggered = true;
        dashBtn.classList.add('active');
      });
      const endDash = (e) => {
        if (e) e.stopPropagation();
        dashBtn.classList.remove('active');
      };
      dashBtn.addEventListener('pointerup', endDash);
      dashBtn.addEventListener('pointercancel', endDash);
    }

    // 5. Atom / Nuke Missile Button
    if (atomBtn) {
      atomBtn.addEventListener('pointerdown', (e) => {
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        this.bombJustTriggered = true;
        atomBtn.classList.add('active');
      });
      const endAtom = (e) => {
        if (e) e.stopPropagation();
        atomBtn.classList.remove('active');
      };
      atomBtn.addEventListener('pointerup', endAtom);
      atomBtn.addEventListener('pointercancel', endAtom);
    }

    // 6. Weapon Toggle Button
    if (weaponBtn) {
      weaponBtn.addEventListener('pointerdown', (e) => {
        this._notifyGesture();
        wakeOverlay();
        e.preventDefault();
        e.stopPropagation();
        this.weaponSwitchJustTriggered = true;
        weaponBtn.classList.add('active');
      });
      const endWeapon = (e) => {
        if (e) e.stopPropagation();
        weaponBtn.classList.remove('active');
      };
      weaponBtn.addEventListener('pointerup', endWeapon);
      weaponBtn.addEventListener('pointercancel', endWeapon);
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
  getTouchTarget(playerX, playerY, width = null, height = null) {
    if (!this.touchDragging) {
      this._touchNeedsAnchor = false;
      return { hasTouchTarget: false, targetX: playerX, targetY: playerY };
    }

    if (this._touchNeedsAnchor) {
      this.touchPlayerStartX = playerX;
      this.touchPlayerStartY = playerY;
      this._touchNeedsAnchor = false;
    }

    const deltaX = this.touchCurrentClientX - this.touchStartClientX;
    const deltaY = this.touchCurrentClientY - this.touchStartClientY;

    let targetX = this.touchPlayerStartX + deltaX;
    // Thumb Occlusion fix: ship sits 68px above the touch point on mobile screens
    const verticalTouchOffset = this.isTouchDrag ? 68 : 0;
    let targetY = this.touchPlayerStartY + deltaY - verticalTouchOffset;

    // Prevent desync when ship is clamped against top/bottom/left/right boundary
    // so reversing finger direction immediately responds and triggers responsive U-turns
    if (width && height) {
      const margin = 24;
      const clampedX = Math.max(margin, Math.min(width - margin, targetX));
      const clampedY = Math.max(margin, Math.min(height - margin, targetY));

      if (clampedX !== targetX) {
        this.touchStartClientX += targetX - clampedX;
        targetX = clampedX;
      }
      if (clampedY !== targetY) {
        this.touchStartClientY += targetY - clampedY;
        targetY = clampedY;
      }
    }

    return {
      hasTouchTarget: true,
      targetX,
      targetY,
    };
  }

  /**
   * Normalized 8-directional movement vector (Flight heading).
   * WASD, Left Joystick, and Motion Capture / Tilt control ship movement.
   */
  getMoveVector() {
    let x = this.touchMoveX;
    let y = this.touchMoveY;

    const hasWASD =
      this.keysDown.has('KeyA') ||
      this.keysDown.has('KeyD') ||
      this.keysDown.has('KeyW') ||
      this.keysDown.has('KeyS');

    if (this.keysDown.has('KeyA')) x -= 1;
    if (this.keysDown.has('KeyD')) x += 1;
    if (this.keysDown.has('KeyW')) y -= 1;
    if (this.keysDown.has('KeyS')) y += 1;

    // Fallback: If player is NOT using WASD and right stick is not actively aiming,
    // allow Arrow keys to move the ship (clean twin-stick strafe separation with mouse aim)
    if (!hasWASD && !this.touchAimActive) {
      if (this.keysDown.has('ArrowLeft')) x -= 1;
      if (this.keysDown.has('ArrowRight')) x += 1;
      if (this.keysDown.has('ArrowUp')) y -= 1;
      if (this.keysDown.has('ArrowDown')) y += 1;
    }

    // Motion Capture / Device Tilt Steering on mobile (active ONLY when explicitly enabled by user)
    this.isTiltActive = false;
    if (this.tiltEnabled && this.hasMotionData && !hasWASD && Math.hypot(x, y) === 0) {
      // Must exceed explicit intentional tilt deadzone so neutral hold NEVER moves the ship
      if (Math.hypot(this.tiltX, this.tiltY) > 0.08) {
        x = this.tiltX;
        y = this.tiltY;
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
   * @param {number} playerX
   * @param {number} playerY
   * @returns {{ hasAim: boolean, aimAngle: number|null, isFiring: boolean }}
   */
  getAimState(playerX, playerY) {
    // 1. Right Joystick has highest priority on mobile
    if (this.touchAimActive) {
      const angle = Math.atan2(this.touchAimY, this.touchAimX);
      return {
        hasAim: true,
        aimAngle: angle,
        isFiring: true,
      };
    }

    // 2. Keyboard Arrow Keys (Twin-stick keyboard control)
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
      const angle = Math.atan2(ay, ax);
      return {
        hasAim: true,
        aimAngle: angle,
        isFiring: true,
      };
    }

    // 3. Mouse Aim in 360 degrees
    if (this.useMouseAim) {
      const angle = Math.atan2(this.mouseY - playerY, this.mouseX - playerX);
      return {
        hasAim: true,
        aimAngle: angle,
        isFiring: this.isFireHeld(),
      };
    }

    // 4. Default: No independent aim vector active
    return {
      hasAim: false,
      aimAngle: null,
      isFiring: this.isFireHeld(),
    };
  }

  isFireHeld() {
    return (
      this.autoFire ||
      this.keysDown.has('Space') ||
      this.mouseDown ||
      this.touchFire ||
      this.touchAimActive ||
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
    return (
      this.dashJustTriggered ||
      this.keysJustPressed.has('ShiftLeft') ||
      this.keysJustPressed.has('ShiftRight')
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

  wasBombPressed() {
    return (
      this.bombJustTriggered ||
      this.keysJustPressed.has('Space') ||
      this.keysJustPressed.has('KeyB') ||
      this.keysJustPressed.has('KeyE')
    );
  }

  triggerWeaponSwitchAction() {
    this.weaponSwitchJustTriggered = true;
  }

  wasWeaponSwitchPressed() {
    return (
      this.weaponSwitchJustTriggered ||
      this.keysJustPressed.has('KeyQ') ||
      this.keysJustPressed.has('KeyX')
    );
  }

  setTiltSensitivity(val) {
    this.tiltSensitivity = Math.max(0.5, Math.min(3.5, Number(val) || 1.5));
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
   * Clear edge-triggered flags at the end of a fixed simulation tick.
   */
  endTick() {
    this.keysJustPressed.clear();
    this.pointerJustClicked = false;
    this.dashJustTriggered = false;
    this.bombJustTriggered = false;
    this.weaponSwitchJustTriggered = false;
  }
}
