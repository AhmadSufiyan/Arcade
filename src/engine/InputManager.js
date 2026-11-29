/**
 * Manages keyboard, mouse/pointer, and optional on-screen touch controls.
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

    // Auto-fire state
    this.autoFire = false;

    // Touch fallback state
    this.touchEnabled = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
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

      // Returning to Arrow keys shifts back to directional movement aim if desired
      if (
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        this.useMouseAim = false;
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
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this._notifyGesture();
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
        }
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.button !== 2) {
        this.mouseDown = false;
      }
    });

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /**
   * Bind DOM touch/mouse fallback controls.
   */
  bindTouchControls({ stickZone, stickKnob, fireBtn, dashBtn }) {
    let activePointerId = null;
    const maxRadius = 38;

    const resetStick = () => {
      activePointerId = null;
      this.touchMoveX = 0;
      this.touchMoveY = 0;
      stickKnob.style.transform = 'translate(-50%, -50%)';
    };

    const updateStick = (clientX, clientY) => {
      const rect = stickZone.getBoundingClientRect();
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
      this.useMouseAim = false;
      stickKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
    };

    stickZone.addEventListener('pointerdown', (e) => {
      this._notifyGesture();
      e.preventDefault();
      activePointerId = e.pointerId;
      stickZone.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });

    stickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId === activePointerId) {
        updateStick(e.clientX, e.clientY);
      }
    });

    stickZone.addEventListener('pointerup', (e) => {
      if (e.pointerId === activePointerId) resetStick();
    });
    stickZone.addEventListener('pointercancel', resetStick);

    fireBtn.addEventListener('pointerdown', (e) => {
      this._notifyGesture();
      e.preventDefault();
      this.touchFire = true;
      fireBtn.classList.add('active');
    });
    const endFire = () => {
      this.touchFire = false;
      fireBtn.classList.remove('active');
    };
    fireBtn.addEventListener('pointerup', endFire);
    fireBtn.addEventListener('pointercancel', endFire);
    fireBtn.addEventListener('pointerleave', endFire);

    dashBtn.addEventListener('pointerdown', (e) => {
      this._notifyGesture();
      e.preventDefault();
      this.dashJustTriggered = true;
      dashBtn.classList.add('active');
    });
    const endDash = () => dashBtn.classList.remove('active');
    dashBtn.addEventListener('pointerup', endDash);
    dashBtn.addEventListener('pointercancel', endDash);
  }

  /**
   * Normalized 8-directional movement vector.
   */
  getMoveVector() {
    let x = this.touchMoveX;
    let y = this.touchMoveY;

    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) x -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) x += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) y -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) y += 1;

    const len = Math.hypot(x, y);
    if (len > 1) {
      x /= len;
      y /= len;
    }
    return { x, y };
  }

  isFireHeld() {
    return (
      this.autoFire ||
      this.keysDown.has('Space') ||
      this.mouseDown ||
      this.touchFire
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

  /**
   * Clear edge-triggered flags at the end of a fixed simulation tick.
   */
  endTick() {
    this.keysJustPressed.clear();
    this.pointerJustClicked = false;
    this.dashJustTriggered = false;
  }
}
