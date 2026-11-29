import { Game } from './engine/Game.js';
import { InputManager } from './engine/InputManager.js';
import { Storage } from './engine/Storage.js';
import { Renderer } from './render/Renderer.js';
import { SoundEngine } from './audio/SoundEngine.js';

const canvas = document.getElementById('gameCanvas');
const btnAutoFire = document.getElementById('btnAutoFire');
const btnTouch = document.getElementById('btnTouch');
const btnPause = document.getElementById('btnPause');
const btnMute = document.getElementById('btnMute');
const btnApk = document.getElementById('btnApk');
const volumeSlider = document.getElementById('volumeSlider');
const touchControls = document.getElementById('touchControls');

// Register PWA Service Worker for offline mobile & web play (skip in native Capacitor apps to avoid WebView intercept conflicts)
if (
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  !window.Capacitor?.isNativePlatform?.() &&
  (window.location?.protocol === 'https:' || window.location?.hostname === 'localhost' || window.location?.hostname === '127.0.0.1')
) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Show APK download button on web hosting if downloads/aether-drift.apk is present
if (
  btnApk &&
  !window.Capacitor?.isNativePlatform?.() &&
  window.location?.protocol?.startsWith('http')
) {
  fetch('downloads/aether-drift.apk', { method: 'HEAD' })
    .then((res) => {
      if (res.ok) btnApk.classList.remove('hidden');
    })
    .catch(() => {});
}

const audioPrefs = Storage.getAudioPrefs();
const sound = new SoundEngine(audioPrefs.muted, audioPrefs.volume);
volumeSlider.value = String(audioPrefs.volume);

const renderer = new Renderer(canvas);
const input = new InputManager(canvas, () => sound.unlock());

input.bindTouchControls({
  stickZone: document.getElementById('touchStickZone'),
  stickKnob: document.getElementById('touchStickKnob'),
  aimZone: document.getElementById('touchAimZone'),
  aimKnob: document.getElementById('touchAimKnob'),
  fireBtn: document.getElementById('btnTouchFire'),
  dashBtn: document.getElementById('btnTouchDash'),
});

// Show touch controls automatically on coarse-pointer / touch devices
const isCoarsePointer =
  window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
let touchVisible = isCoarsePointer;
if (touchVisible) {
  touchControls.classList.remove('hidden');
  touchControls.setAttribute('aria-hidden', 'false');
}

let game;

function syncHudUI() {
  if (!game) return;
  btnAutoFire.textContent = input.autoFire ? 'AUTO: ON' : 'AUTO: OFF';
  btnAutoFire.classList.toggle('active', input.autoFire);

  btnMute.textContent = sound.muted ? 'SFX: MUTED' : 'SFX: ON';
  btnMute.classList.toggle('muted', sound.muted);
  volumeSlider.value = String(sound.volume);

  btnTouch.classList.toggle('active', touchVisible);

  if (game.state === 'PAUSED') {
    btnPause.textContent = 'RESUME';
    btnPause.classList.add('active');
    btnPause.disabled = false;
  } else if (game.state === 'PLAYING') {
    btnPause.textContent = 'PAUSE';
    btnPause.classList.remove('active');
    btnPause.disabled = false;
  } else {
    btnPause.textContent = 'PAUSE';
    btnPause.classList.remove('active');
    btnPause.disabled = true;
  }
}

game = new Game({
  renderer,
  input,
  sound,
  onHudSync: syncHudUI,
});

// Toolbar Listeners
btnAutoFire.addEventListener('click', () => {
  sound.unlock();
  game.toggleAutoFire();
  btnAutoFire.blur();
});

btnTouch.addEventListener('click', () => {
  sound.unlock();
  touchVisible = !touchVisible;
  touchControls.classList.toggle('hidden', !touchVisible);
  touchControls.setAttribute('aria-hidden', String(!touchVisible));
  syncHudUI();
  btnTouch.blur();
});

btnPause.addEventListener('click', () => {
  sound.unlock();
  game.togglePause();
  btnPause.blur();
});

btnMute.addEventListener('click', () => {
  sound.unlock();
  game.toggleMute();
  btnMute.blur();
});

volumeSlider.addEventListener('input', (e) => {
  sound.unlock();
  game.setVolume(parseFloat(e.target.value));
});

window.addEventListener('resize', () => game.resize());
window.addEventListener('orientationchange', () => {
  setTimeout(() => game.resize(), 100);
});

// Expose lightweight read-only state hook for verification/playtest diagnostics
window.__AETHER_DRIFT__ = {
  getState: () => ({
    state: game.state,
    fps: game.loop.fps,
    wave: game.waveManager.wave,
    score: game.score,
    combo: game.combo,
    hp: game.player.hp,
    enemies: game.enemies.length,
    hasBoss: Boolean(game.boss),
    muted: sound.muted,
    audioState: sound.ctx ? sound.ctx.state : 'uninitialized',
    dpr: renderer.dpr,
  }),
  game,
};

game.start();
