import { Game } from './engine/Game.js';
import { InputManager, applyTouchLayoutToOverlay, computeStickResponse } from './engine/InputManager.js';
import { Storage } from './engine/Storage.js';
import { Renderer } from './render/Renderer.js';
import { SplashAnimator } from './render/SplashAnimator.js';
import { SoundEngine } from './audio/SoundEngine.js';
import { getSectorBriefing } from './data/campaignLevels.js';
import { getWeaponDisplayInfo } from './data/rewardConfigs.js';

const canvas = document.getElementById('gameCanvas');
const btnAutoFire = document.getElementById('btnAutoFire');
const btnTilt = document.getElementById('btnTilt');
const tiltSensSlider = document.getElementById('tiltSensSlider');
const tiltSensValue = document.getElementById('tiltSensValue');
const btnCalibrateTilt = document.getElementById('btnCalibrateTilt');
const tiltScaleBox = document.getElementById('tiltScaleBox');
const btnWeaponToggle = document.getElementById('btnWeaponToggle');
const btnToolbarNuke = document.getElementById('btnToolbarNuke');
const btnTouchNuke = document.getElementById('btnTouchNuke');
const nukeBadge = document.getElementById('nukeBadge');
const btnTouch = document.getElementById('btnTouch');
const btnPause = document.getElementById('btnPause');
const btnHudExpand = document.getElementById('btnHudExpand');
const btnMute = document.getElementById('btnMute');
const btnFullscreen = document.getElementById('btnFullscreen');
const gameplayHeader = document.getElementById('gameplayHeader');
const domA11yDock = document.getElementById('domA11yDock');
const leftEdgeToggles = document.getElementById('leftEdgeToggles');
const crtOverlay = document.getElementById('crtOverlay');
const hdrBestPill = gameplayHeader?.querySelector?.('.gh-best-pill') || null;
const hdrScoreVal = document.getElementById('hdrScoreVal');
const hdrBestVal = document.getElementById('hdrBestVal');
const hdrComboBadge = document.getElementById('hdrComboBadge');
const hdrSectorBox = document.getElementById('hdrSectorBox');
const hdrModeTag = document.getElementById('hdrModeTag');
const hdrSectorVal = document.getElementById('hdrSectorVal');
const hdrWaveVal = document.getElementById('hdrWaveVal');
const hdrWaveFill = document.getElementById('hdrWaveFill');
const hdrCreditsVal = document.getElementById('hdrCreditsVal');
const hdrAlertBanner = document.getElementById('hdrAlertBanner');
const hdrAlertText = document.getElementById('hdrAlertText');
const hdrHealthBox = document.getElementById('hdrHealthBox');
const hdrReserveFill = document.getElementById('hdrReserveFill');
const hdrHealthGhost = document.getElementById('hdrHealthGhost');
const hdrHealthFill = document.getElementById('hdrHealthFill');
const hdrHealthPct = document.getElementById('hdrHealthPct');
const hdrShieldBox = document.getElementById('hdrShieldBox');
const hdrShieldFill = document.getElementById('hdrShieldFill');
const hdrShieldPct = document.getElementById('hdrShieldPct');
const hdrDashBtn = document.getElementById('hdrDashBtn');
const hdrDashFill = document.getElementById('hdrDashFill');
const hdrDashCount = document.getElementById('hdrDashCount');
const hdrDashRing = document.getElementById('hdrDashRing');
const hdrAtomBtn = document.getElementById('hdrAtomBtn');
const hdrAtomFill = document.getElementById('hdrAtomFill');
const hdrAtomCount = document.getElementById('hdrAtomCount');
const hdrAtomRing = document.getElementById('hdrAtomRing');
const hdrTsarBtn = document.getElementById('hdrTsarBtn');
const hdrTsarFill = document.getElementById('hdrTsarFill');
const hdrTsarCount = document.getElementById('hdrTsarCount');
const hdrTsarRing = document.getElementById('hdrTsarRing');
const hdrMultPill = document.getElementById('hdrMultPill');
const hdrWeaponTypeBtn = document.getElementById('hdrWeaponTypeBtn');
const hdrWeaponAmt = document.getElementById('hdrWeaponAmt');
const hdrWeaponTypeTag = document.getElementById('hdrWeaponTypeTag');
const touchWeaponSwitchBtn = document.getElementById('touchWeaponSwitchBtn');
const touchWeaponSwitchLabel = document.getElementById('touchWeaponSwitchLabel');
const footerWeaponDetail = document.getElementById('footerWeaponDetail');
const touchWeaponLvlFill = document.getElementById('touchWeaponLvlFill');
const footerMultiFireBtn = document.getElementById('footerMultiFireBtn');
const footerMultiFireLabel = document.getElementById('footerMultiFireLabel');
const ftrLevelFill = document.getElementById('ftrLevelFill');
const ftrScrapVal = document.getElementById('ftrScrapVal');
const _hdrHudCache = Object.create(null);
const formatCompactArcadeNumber = (rawNum) => {
  const n = Math.max(0, Math.round(Number(rawNum) || 0));
  if (n >= 1_000_000_000) return `${(Math.floor((n / 1_000_000_000) * 100) / 100).toString().replace(/\.0+$/, '')}B`;
  if (n >= 10_000_000) return `${(Math.floor((n / 1_000_000) * 10) / 10).toString().replace(/\.0+$/, '')}M`;
  if (n >= 1_000_000) return `${(Math.floor((n / 1_000_000) * 100) / 100).toString().replace(/(\.\d*[1-9])0+$/, '$1').replace(/\.0+$/, '')}M`;
  if (n >= 100_000) return `${(Math.floor((n / 1_000) * 10) / 10).toString().replace(/\.0+$/, '')}K`;
  return n.toLocaleString('en-US');
};
const btnApk = document.getElementById('btnApk');
const volumeSlider = document.getElementById('volumeSlider');
const touchControls = document.getElementById('touchControls');

const LOCAL_APP_VERSION_CODE = 25;
const LOCAL_APP_VERSION_NAME = '1.2.54';
const LOCAL_WEB_VERSION_CODE = 57;
const LOCAL_WEB_VERSION_NAME = '1.2.54';
const REMOTE_MANIFEST_URLS = [
  'https://soldier-of-galaxy.onrender.com/version.json',
  'https://raw.githubusercontent.com/AhmadSufiyan/Arcade/main/version.json',
];

let pendingSwRegistration = null;
let swUpdateReady = false;
let nativeUpdateReady = false;
let nativeUpdateDetail = '';
let nativeUpdateStage = 'idle';
let manifestUpdateInfo = null;

const getInstalledAppVersion = () => {
  if (!isNativeAppPlatform()) {
    return { versionCode: LOCAL_WEB_VERSION_CODE, versionName: LOCAL_WEB_VERSION_NAME };
  }
  try {
    if (typeof window !== 'undefined' && window.__AETHER_NATIVE__?.getAppVersionInfo) {
      const raw = window.__AETHER_NATIVE__.getAppVersionInfo();
      const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (parsed && Number(parsed.versionCode) > 0) {
        return {
          versionCode: Number(parsed.versionCode),
          versionName: String(parsed.versionName || LOCAL_APP_VERSION_NAME),
        };
      }
    }
  } catch (_) { }
  return { versionCode: LOCAL_APP_VERSION_CODE, versionName: LOCAL_APP_VERSION_NAME };
};

const isNativeAppPlatform = () =>
  Boolean(typeof window !== 'undefined' && (window.Capacitor?.isNativePlatform?.() || window.__AETHER_NATIVE__));

let pendingWebReload = '';
const triggerSafeWebReload = (targetVer = '') => {
  if (typeof window === 'undefined' || isNativeAppPlatform()) return;
  const verKey = String(targetVer || `sw_${Date.now()}`);
  try {
    if (window.sessionStorage?.getItem('sog_web_reloaded_v') === verKey) return;
    if (game && game.state === 'PLAYING') {
      pendingWebReload = verKey;
      return;
    }
    window.sessionStorage?.setItem('sog_web_reloaded_v', verKey);
  } catch (_) { }
  try {
    window.location?.reload?.();
  } catch (_) { }
};

const notifyUpdateState = (extra = {}) => {
  const ready = Boolean(nativeUpdateReady || (isNativeAppPlatform() && manifestUpdateInfo));
  if (game && typeof game.setAppUpdateAvailable === 'function') {
    const installed = getInstalledAppVersion();
    const detail = manifestUpdateInfo?.versionName || nativeUpdateDetail || '';
    const stage = nativeUpdateStage === 'downloaded'
      ? 'ready'
      : nativeUpdateStage === 'downloading'
        ? 'downloading'
        : ready
          ? 'available'
          : 'idle';
    const hasNativeOta = Boolean(typeof window !== 'undefined' && window.__AETHER_NATIVE__?.triggerOtaUpdate);
    game.setAppUpdateAvailable(ready, detail, {
      currentVersion: (manifestUpdateInfo?.updateType === 'ota' || hasNativeOta)
        ? LOCAL_WEB_VERSION_NAME
        : installed.versionName,
      notes: manifestUpdateInfo?.notes,
      mandatory: Boolean(manifestUpdateInfo?.mandatory),
      stage,
      apkUrl: manifestUpdateInfo?.apkUrl || '',
      progress: extra.progress,
      bytesLoaded: extra.bytesLoaded,
      bytesTotal: extra.bytesTotal,
    });
  }
  syncHudUI();
};

let inFlightManifestCheck = null;
let manifestRetryTimerId = null;

const fetchManifestWithTimeout = async (url, timeoutMs = 9000) => {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  timer?.unref?.();
  try {
    return await fetch(url, {
      cache: 'no-store',
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
};

// Website/browser cache freshness check (keeps browser/PWA synchronized with deployed webVersionCode without triggering native APK/OTA modals)
const syncWebBuildVersion = async () => {
  if (typeof fetch !== 'function' || typeof window === 'undefined' || isNativeAppPlatform()) return;
  if (!window.location?.protocol?.startsWith('http')) return;
  const webUrls = ['./version.json', `${window.location.origin}/version.json`];
  for (const u of webUrls) {
    try {
      const res = await fetchManifestWithTimeout(`${u}?t=${Date.now()}`, 6000);
      if (!res?.ok) continue;
      const data = await res.json();
      const remoteWebCode = Number(data?.webVersionCode || 0);
      const remoteWebName = String(data?.webVersionName || data?.versionName || '');
      if (
        Number.isSafeInteger(remoteWebCode) &&
        remoteWebCode > LOCAL_WEB_VERSION_CODE &&
        /^\d+\.\d+\.\d+([+-][a-zA-Z0-9.-]+)?$/.test(remoteWebName)
      ) {
        try {
          await pendingSwRegistration?.update?.();
          if (typeof caches !== 'undefined' && typeof caches.keys === 'function') {
            const keys = await caches.keys();
            await Promise.all(keys.map((k) => caches.delete(k)));
          }
        } catch (_) { }
        triggerSafeWebReload(String(remoteWebCode));
      }
      return;
    } catch (_) { }
  }
};

const runManifestCheck = async (manual = false) => {
  if (typeof fetch !== 'function' || typeof window === 'undefined') return { status: 'unsupported' };
  // App/System update checks apply strictly to the native Android/Capacitor app, never website/browser visitors.
  if (!isNativeAppPlatform()) return { status: 'web' };

  // Play Store builds exclusively use Google Play In-App Updates (never sideload APK/OTA downloads).
  const isPlayStoreManaged = Boolean(window.__AETHER_NATIVE__?.isPlayStoreBuild?.());
  if (isPlayStoreManaged) {
    if (manual) {
      try {
        window.__AETHER_NATIVE__?.checkForAppUpdate?.();
      } catch (_) { }
    }
    return { status: nativeUpdateReady ? 'available' : 'play_store_managed' };
  }

  if (manual) {
    try {
      window.__AETHER_NATIVE__?.checkForAppUpdate?.();
    } catch (_) { }
  }

  const installed = getInstalledAppVersion();
  const candidates = REMOTE_MANIFEST_URLS;
  let reachedAny = false;
  for (const baseUrl of candidates) {
    try {
      const sep = baseUrl.includes('?') ? '&' : '?';
      const res = await fetchManifestWithTimeout(`${baseUrl}${sep}t=${Date.now()}`, manual ? 10000 : 9000);
      if (!res?.ok) continue;
      reachedAny = true;
      const data = await res.json();
      const remoteCode = Number(data?.versionCode);
      const remoteName = String(data?.versionName || '');
      const remoteWebCode = Number(data?.webVersionCode || 0);
      const remoteWebName = String(data?.webVersionName || '');
      const minSupportedCode = Number(data?.minSupportedVersionCode || 1);
      const rawApkUrl = String(data?.apkUrl || '');
      const validateTrustedOtaUrl = (rawOta) => {
        try {
          const u = new URL(String(rawOta || ''));
          if (u.protocol !== 'https:' || u.port !== '' || u.username !== '' || u.password !== '' || u.search || u.hash) {
            return '';
          }
          if (u.hostname === 'soldier-of-galaxy.onrender.com' && u.pathname === '/ota-bundle.zip') {
            return u.href;
          }
          if (
            u.hostname === 'github.com' &&
            u.pathname.startsWith('/AhmadSufiyan/Arcade/releases/download/') &&
            u.pathname.toLowerCase().endsWith('/ota-bundle.zip')
          ) {
            return u.href;
          }
        } catch (_) { }
        return '';
      };
      const safeOtaUrl = validateTrustedOtaUrl(data?.otaUrl);
      const safeOtaMirrorUrl = validateTrustedOtaUrl(data?.otaMirrorUrl);
      let safeApkUrl = '';
      try {
        const candidate = new URL(rawApkUrl);
        if (
          candidate.protocol === 'https:' &&
          candidate.hostname === 'github.com' &&
          candidate.port === '' &&
          candidate.username === '' &&
          candidate.password === '' &&
          candidate.pathname.startsWith('/AhmadSufiyan/Arcade/releases/download/') &&
          candidate.pathname.toLowerCase().endsWith('.apk') &&
          !candidate.search &&
          !candidate.hash
        ) {
          safeApkUrl = candidate.href;
        }
      } catch (_) { }
      // Treat the update manifest as untrusted input even though it is hosted on known endpoints.
      if (
        !Number.isSafeInteger(remoteCode) ||
        remoteCode < 1 ||
        remoteCode > 2147483647 ||
        !/^\d+\.\d+\.\d+([+-][a-zA-Z0-9.-]+)?$/.test(remoteName) ||
        !Number.isSafeInteger(minSupportedCode) ||
        minSupportedCode < 1 ||
        minSupportedCode > remoteCode
      ) {
        continue;
      }
      const hasNativeOta = Boolean(typeof window !== 'undefined' && window.__AETHER_NATIVE__?.triggerOtaUpdate);
      const hasNewerWebBundle = Boolean(
        Number.isSafeInteger(remoteWebCode) &&
        remoteWebCode > LOCAL_WEB_VERSION_CODE &&
        /^\d+\.\d+\.\d+([+-][a-zA-Z0-9.-]+)?$/.test(remoteWebName)
      );
      const otaAvailable = Boolean(hasNativeOta && hasNewerWebBundle && (safeOtaUrl || safeOtaMirrorUrl));
      const notesList = Array.isArray(data?.notes)
        ? data.notes.filter((note) => typeof note === 'string').slice(0, 3).map((note) => note.slice(0, 180))
        : [];
      if (remoteCode > installed.versionCode) {
        manifestUpdateInfo = {
          updateType: 'apk',
          versionCode: remoteCode,
          versionName: remoteName,
          mandatory: installed.versionCode < minSupportedCode,
          apkUrl: safeApkUrl,
          notes: notesList,
        };
        notifyUpdateState();
        if (manual && game) {
          game.appUpdateModalOpen = true;
        }
        return { status: 'available', versionCode: remoteCode, versionName: manifestUpdateInfo.versionName };
      }
      if (otaAvailable) {
        manifestUpdateInfo = {
          updateType: 'ota',
          versionCode: remoteWebCode,
          webVersionCode: remoteWebCode,
          versionName: remoteWebName,
          mandatory: false,
          otaUrl: safeOtaUrl || safeOtaMirrorUrl,
          otaMirrorUrl: safeOtaMirrorUrl,
          apkUrl: '',
          notes: notesList,
        };
        notifyUpdateState();
        if (manual && game) {
          game.appUpdateModalOpen = true;
        }
        return { status: 'available', versionCode: remoteWebCode, versionName: manifestUpdateInfo.versionName };
      }
      // Fallback for older APK shells lacking triggerOtaUpdate when a newer web release exists
      if (!hasNativeOta && hasNewerWebBundle && safeApkUrl) {
        manifestUpdateInfo = {
          updateType: 'apk',
          versionCode: Math.max(remoteCode, installed.versionCode),
          versionName: remoteWebName,
          mandatory: false,
          apkUrl: safeApkUrl,
          notes: notesList,
        };
        notifyUpdateState();
        if (manual && game) {
          game.appUpdateModalOpen = true;
        }
        return { status: 'available', versionCode: remoteWebCode, versionName: manifestUpdateInfo.versionName };
      }
      // Keep checking the fallback manifest endpoint; the first reachable mirror may be stale.
      continue;
    } catch (_) { }
  }
  if (!reachedAny && !manual && manifestRetryTimerId === null) {
    manifestRetryTimerId = setTimeout(() => {
      manifestRetryTimerId = null;
      checkServerVersionManifest(false);
    }, 4500);
    manifestRetryTimerId?.unref?.();
  }
  if (manual) {
    if (nativeUpdateReady && game) {
      game.appUpdateModalOpen = true;
      return { status: 'available' };
    }
    const curLabel = window.__AETHER_NATIVE__?.triggerOtaUpdate ? LOCAL_WEB_VERSION_NAME : installed.versionName;
    const curCode = window.__AETHER_NATIVE__?.triggerOtaUpdate ? LOCAL_WEB_VERSION_CODE : installed.versionCode;
    game?.showToast?.(
      reachedAny
        ? `✓ APP UP TO DATE (v${curLabel} • BUILD ${curCode})`
        : '⚠ CANNOT REACH UPDATE SERVER — CHECK CONNECTION',
      reachedAny ? '#42ff9e' : '#ffbe4d',
      2.6
    );
  }
  return { status: reachedAny ? 'current' : 'error' };
};

const checkServerVersionManifest = async (manual = false) => {
  if (inFlightManifestCheck) {
    const res = await inFlightManifestCheck;
    if (manual && manifestUpdateInfo && game) {
      notifyUpdateState();
      game.appUpdateModalOpen = true;
    }
    return res;
  }
  inFlightManifestCheck = runManifestCheck(manual).finally(() => {
    inFlightManifestCheck = null;
  });
  return inFlightManifestCheck;
};

const watchServiceWorkerReg = (reg) => {
  if (!reg) return;
  pendingSwRegistration = reg;
  // Website/browser uses Network-First SW caching; activate updates quietly without showing an App Update modal.
  if (reg.waiting && navigator.serviceWorker?.controller) {
    reg.waiting.postMessage?.({ type: 'SKIP_WAITING' });
  }
  reg.addEventListener?.('updatefound', () => {
    const installing = reg.installing;
    if (!installing) return;
    installing.addEventListener?.('statechange', () => {
      if (installing.state === 'installed' && navigator.serviceWorker?.controller) {
        installing.postMessage?.({ type: 'SKIP_WAITING' });
      }
    });
  });
};

// Register PWA Service Worker for offline mobile & web play (skip in native Capacitor apps to avoid WebView intercept conflicts)
if (
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  !window.Capacitor?.isNativePlatform?.() &&
  (window.location?.protocol === 'https:' || window.location?.hostname === 'localhost' || window.location?.hostname === '127.0.0.1')
) {
  let swControllerHadInitial = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener?.('controllerchange', () => {
    if (!swControllerHadInitial) {
      swControllerHadInitial = true;
      return;
    }
    triggerSafeWebReload(`sw_${LOCAL_WEB_VERSION_CODE}`);
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        watchServiceWorkerReg(reg);
        reg.update?.().catch(() => { });
      })
      .catch(() => { });
  });
  const periodicUpdateTimer = setInterval(() => {
    pendingSwRegistration?.update?.().catch?.(() => { });
  }, 30 * 60 * 1000);
  periodicUpdateTimer?.unref?.();
  if (typeof document !== 'undefined') {
    document.addEventListener?.('visibilitychange', () => {
      if (!document.hidden) {
        pendingSwRegistration?.update?.().catch?.(() => { });
      }
    });
  }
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
    .catch(() => { });
}

const audioPrefs = Storage.getAudioPrefs();
const sound = new SoundEngine(
  audioPrefs.muted,
  audioPrefs.volume,
  audioPrefs.sfxVolume,
  audioPrefs.musicVolume
);
if (volumeSlider) {
  volumeSlider.value = String(audioPrefs.volume);
}

const renderer = new Renderer(canvas);
const input = new InputManager(canvas, () => sound.unlock());

// Mobile Touch Control Elements
const touchOverlay = document.getElementById('touchOverlay');
const leftControlDeck = document.getElementById('leftControlDeck');
const virtualJoystick = document.getElementById('virtualJoystick');
const joystickBase = document.getElementById('joystickBase');
const joystickKnob = document.getElementById('joystickKnob');
const btnMobileDash = document.getElementById('btnMobileDash');
const dashCooldownRing = document.getElementById('dashCooldownRing');
const btnMobileAtom = document.getElementById('btnMobileAtom');
const atomCooldownRing = document.getElementById('atomCooldownRing');
const mobileAtomBadge = document.getElementById('mobileAtomBadge');
const btnMobileTsar = document.getElementById('btnMobileTsar');
const mobileTsarBadge = document.getElementById('mobileTsarBadge');
const tsarChargeRailFill = document.getElementById('tsarChargeRailFill');
const btnMobileFire = document.getElementById('btnMobileFire');
const mobileActionCluster = document.getElementById('mobileActionCluster');
const btnMobileAutoFire = document.getElementById('btnMobileAutoFire');
const mobileAutoFireText = document.getElementById('mobileAutoFireText');
const btnMobileSpeedBoost = document.getElementById('btnMobileSpeedBoost');
const mobileSpeedText = document.getElementById('mobileSpeedText');
const mobileDoubleFireBadge = document.getElementById('mobileDoubleFireBadge');
const touchTutorialModal = document.getElementById('touchTutorialModal');
const btnDismissTouchTutorial = document.getElementById('btnDismissTouchTutorial');
const btnSkipTouchTutorial = document.getElementById('btnSkipTouchTutorial');
const exitConfirmModal = document.getElementById('exitConfirmModal');
const exitConfirmDesc = document.getElementById('exitConfirmDesc');
const btnCancelExit = document.getElementById('btnCancelExit');
const btnConfirmExit = document.getElementById('btnConfirmExit');
const savePrivacyModal = document.getElementById('savePrivacyModal');
const saveSummaryBanner = document.getElementById('saveSummaryBanner');
const saveBackupInput = document.getElementById('saveBackupInput');
const saveBackupStatus = document.getElementById('saveBackupStatus');
const btnExportSave = document.getElementById('btnExportSave');
const btnPasteSave = document.getElementById('btnPasteSave');
const btnImportSave = document.getElementById('btnImportSave');
const btnCloseSavePrivacy = document.getElementById('btnCloseSavePrivacy');
const touchCustomizerModal = document.getElementById('touchCustomizerModal');
const touchCustomizerOrient = document.getElementById('touchCustomizerOrient');
const tcStickScale = document.getElementById('tcStickScale');
const tcStickScaleVal = document.getElementById('tcStickScaleVal');
const tcClusterScale = document.getElementById('tcClusterScale');
const tcClusterScaleVal = document.getElementById('tcClusterScaleVal');
const tcSens = document.getElementById('tcSens');
const tcSensVal = document.getElementById('tcSensVal');
const tcDeadzone = document.getElementById('tcDeadzone');
const tcDeadzoneVal = document.getElementById('tcDeadzoneVal');
const tcTwoFingerAtom = document.getElementById('tcTwoFingerAtom');
const btnTcOrientLock = document.getElementById('btnTcOrientLock');
const btnTcHandedness = document.getElementById('btnTcHandedness');
const btnTcCompactDeck = document.getElementById('btnTcCompactDeck');
const tcCurveCanvas = document.getElementById('tcCurveCanvas');
const tcCurveMeta = document.getElementById('tcCurveMeta');
const btnResetTouchLayout = document.getElementById('btnResetTouchLayout');
const btnDoneTouchLayout = document.getElementById('btnDoneTouchLayout');
const domPauseSheet = document.getElementById('domPauseSheet');
const domPauseMeta = document.getElementById('domPauseMeta');
const btnDomPauseResume = document.getElementById('btnDomPauseResume');
const domPauseResupplyRow = document.getElementById('domPauseResupplyRow');
const btnDomBuyAtom = document.getElementById('btnDomBuyAtom');
const btnDomBuyTsar = document.getElementById('btnDomBuyTsar');
const domBombConfirmBox = document.getElementById('domBombConfirmBox');
const domBombConfirmTitle = document.getElementById('domBombConfirmTitle');
const domBombConfirmBody = document.getElementById('domBombConfirmBody');
const domBombConfirmBal = document.getElementById('domBombConfirmBal');
const btnDomBombCancel = document.getElementById('btnDomBombCancel');
const btnDomBombConfirm = document.getElementById('btnDomBombConfirm');
const btnDomPauseAutoFire = document.getElementById('btnDomPauseAutoFire');
const btnDomPauseSpeed = document.getElementById('btnDomPauseSpeed');
const btnDomPauseSound = document.getElementById('btnDomPauseSound');
const btnDomPauseTouchHud = document.getElementById('btnDomPauseTouchHud');
const btnDomPauseSettings = document.getElementById('btnDomPauseSettings');
const btnDomPauseHowTo = document.getElementById('btnDomPauseHowTo');
const btnDomPauseRestart = document.getElementById('btnDomPauseRestart');
const btnDomPauseMenu = document.getElementById('btnDomPauseMenu');
const portraitRotatePrompt = document.getElementById('portraitRotatePrompt');
const btnDismissPortraitPrompt = document.getElementById('btnDismissPortraitPrompt');
const graphicsFallbackBanner = document.getElementById('graphicsFallbackBanner');
const gfxFallbackText = document.getElementById('gfxFallbackText');
const btnGfxReload = document.getElementById('btnGfxReload');
const btnGfxLowMode = document.getElementById('btnGfxLowMode');
const btnGfxOpenSettings = document.getElementById('btnGfxOpenSettings');
const btnDismissGfxFallback = document.getElementById('btnDismissGfxFallback');
const btnLaunchFromTutorial = document.getElementById('btnLaunchFromTutorial');
const domSettingsModal = document.getElementById('domSettingsModal');
const btnCloseDomSettingsTop = document.getElementById('btnCloseDomSettingsTop');
const dsMusicVol = document.getElementById('dsMusicVol');
const dsMusicVolVal = document.getElementById('dsMusicVolVal');
const dsSfxVol = document.getElementById('dsSfxVol');
const dsSfxVolVal = document.getElementById('dsSfxVolVal');
const btnDsVfxTier = document.getElementById('btnDsVfxTier');
const btnDsMuteMusic = document.getElementById('btnDsMuteMusic');
const btnDsImportantSfx = document.getElementById('btnDsImportantSfx');
const btnDsAutoFire = document.getElementById('btnDsAutoFire');
const btnDsHandedness = document.getElementById('btnDsHandedness');
const btnDsReducedMotion = document.getElementById('btnDsReducedMotion');
const btnDsLargeText = document.getElementById('btnDsLargeText');
const btnDsHighContrast = document.getElementById('btnDsHighContrast');
const btnDsBatterySaver = document.getElementById('btnDsBatterySaver');
const btnDsCustomizeTouch = document.getElementById('btnDsCustomizeTouch');
const btnDsHaptics = document.getElementById('btnDsHaptics');
const btnDsOrientLock = document.getElementById('btnDsOrientLock');
const btnDsHiVisProfile = document.getElementById('btnDsHiVisProfile');
const btnDsRestorePurchases = document.getElementById('btnDsRestorePurchases');
const dsVersionLabel = document.getElementById('dsVersionLabel');
const btnDsResumeOrClose = document.getElementById('btnDsResumeOrClose');

// Restore persisted motion capture tilt preferences
const tiltPrefs = Storage.getTiltPrefs();
input.tiltEnabled = tiltPrefs.enabled;
input.setTiltSensitivity(tiltPrefs.sensitivity);
input.setTwoFingerAtom?.(Storage.getTwoFingerAtom?.() ?? true);
if (tiltSensSlider) tiltSensSlider.value = String(tiltPrefs.sensitivity);
if (tiltSensValue) tiltSensValue.textContent = `${tiltPrefs.sensitivity.toFixed(1)}x`;

// Screen Orientation Lock (Android Native Bridge + Web Screen Orientation API)
const applyOrientationLock = (mode = Storage.getOrientationLock?.() || 'auto') => {
  const clean = mode === 'landscape' || mode === 'portrait' ? mode : 'auto';
  try {
    window.__AETHER_NATIVE__?.setOrientationLock?.(clean);
  } catch (_) { }
  try {
    const ori = typeof screen !== 'undefined' ? screen.orientation : null;
    if (ori) {
      if (clean === 'auto') {
        ori.unlock?.();
      } else {
        ori.lock?.(clean === 'landscape' ? 'landscape-primary' : 'portrait-primary')?.catch?.(() => { });
      }
    }
  } catch (_) { }
};
applyOrientationLock(Storage.getOrientationLock?.() || 'auto');

// Web PWA Screen Wake Lock during active combat (Android App uses FLAG_KEEP_SCREEN_ON natively)
let _activeWakeLock = null;
const syncWebWakeLock = async (shouldKeepAwake) => {
  if (typeof navigator === 'undefined' || !navigator.wakeLock?.request) return;
  try {
    if (shouldKeepAwake && typeof document !== 'undefined' && !document.hidden) {
      if (!_activeWakeLock || _activeWakeLock.released) {
        _activeWakeLock = await navigator.wakeLock.request('screen');
      }
    } else if (!shouldKeepAwake && _activeWakeLock) {
      const ref = _activeWakeLock;
      _activeWakeLock = null;
      await ref.release?.();
    }
  } catch (_) { }
};
if (typeof document !== 'undefined') {
  document.addEventListener?.('visibilitychange', () => {
    if (!document.hidden && game?.state === 'PLAYING' && !game?.waveChoiceOffer) {
      syncWebWakeLock(true);
    } else if (document.hidden && _activeWakeLock) {
      syncWebWakeLock(false);
    }
  });
}

// Restore control handedness, button scale, and reduced-motion preferences
const handedness = Storage.getHandedness?.() || 'normal';
if (touchOverlay) {
  touchOverlay.classList.toggle('controls-mirrored', handedness === 'mirrored');
  touchOverlay.classList.toggle('controls-compact', Boolean(Storage.getCompactControls?.()));
  touchOverlay.classList.toggle('expanded-hitbox', Boolean(Storage.getExpandedHitbox?.()));
  touchOverlay.classList.toggle('one-thumb-mode', Boolean(Storage.getOneThumbMode?.()));
  const btnSize = Storage.getTouchButtonSize?.() || 'M';
  if (touchOverlay.dataset) touchOverlay.dataset.btnSize = btnSize;
  touchOverlay.setAttribute?.('data-btn-size', btnSize);
  const touchOff = Storage.getTouchOffset?.() || 'std';
  if (touchOverlay.dataset) touchOverlay.dataset.touchOffset = touchOff;
  touchOverlay.setAttribute?.('data-touch-offset', touchOff);
  const stickMode = Storage.getJoystickMode?.() || 'fixed';
  touchOverlay.classList.toggle('stick-floating', stickMode === 'floating');
  touchOverlay.style?.setProperty?.('--touch-opacity', String(Storage.getTouchOpacity?.() ?? 1.0));
}
if (typeof document !== 'undefined' && document.body?.classList) {
  document.body.classList.toggle('reduced-motion', Boolean(Storage.getReducedMotion?.()));
  if (document.body.dataset) document.body.dataset.colorblind = Storage.getColorblindMode?.() || 'off';
}

// Auto-fire uses persisted preference (defaults to true for smooth arcade flow)
input.autoFire = Storage.getAutoFire?.() ?? true;

// Bind virtual joystick & action buttons for mobile touch
input.bindTouchControls({
  touchOverlay,
  virtualJoystick,
  joystickBase,
  joystickKnob,
  btnMobileDash,
  btnMobileAtom,
  btnMobileTsar,
  btnMobileFire,
  dashBtn: document.getElementById('btnTouchDash'),
  onButtonPress: () => {
    input.notifyUiTap?.();
    sound.unlock?.();
    if (Storage.getHapticsEnabled?.() !== false) {
      sound.triggerHaptic?.('light');
    }
  },
});

// F04: Early Canvas 2D & WebGL capability guard with graceful fallback UI
function canWebGL() {
  if (typeof document === 'undefined') return true;
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl'));
  } catch (_) {
    return false;
  }
}

function checkGraphicsSupport() {
  if (typeof document === 'undefined') return;
  const has2d = Boolean(canvas?.getContext?.('2d'));
  if (!has2d) {
    document.body?.classList?.add('canvas-fallback');
    if (gfxFallbackText) {
      gfxFallbackText.textContent = '⚠ Graphics acceleration unavailable — HTML recovery controls active.';
    }
    graphicsFallbackBanner?.classList?.remove('hidden');
  } else {
    // Canvas 2D is the primary renderer; suppress non-fatal WebGL notices when 2D hardware/software paint is healthy.
    graphicsFallbackBanner?.classList?.add('hidden');
  }
}

btnDismissGfxFallback?.addEventListener('click', () => {
  graphicsFallbackBanner?.classList?.add('hidden');
});
btnGfxReload?.addEventListener('click', () => {
  window?.location?.reload?.();
});
btnGfxLowMode?.addEventListener('click', () => {
  Storage.setVfxTier?.('LOW');
  game?.renderer?.setVfxTier?.('LOW');
  graphicsFallbackBanner?.classList?.add('hidden');
  game?.showToast?.('✓ LOW VFX SAFE MODE ENABLED', '#42ff9e', 2.0);
});
btnGfxOpenSettings?.addEventListener('click', () => {
  openDomSettingsModal();
});

// Responsive screen-size & input-capability detector (unified across Web, PWA, and Android App)
const getResponsiveViewport = () => {
  if (typeof window === 'undefined') {
    return { w: 1280, h: 720, tier: 'desktop', isPortrait: false, isPortraitMobile: false, isLandscapeMobile: false, isLandscapeShort: false, isTouchCapable: false };
  }
  const w = Math.max(320, window.innerWidth || 1280);
  const h = Math.max(240, window.innerHeight || 720);
  const tier = w <= 410 ? 'phone-sm' : w <= 768 ? 'phone' : w <= 1024 ? 'tablet' : 'desktop';
  const mqPortrait = Boolean(window.matchMedia && window.matchMedia('(orientation: portrait)').matches);
  const isPortrait = h > w || (w === h && mqPortrait);
  const isLandscapeShort = w > h && h <= 500;
  const isCoarse = Boolean(
    (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ||
    (('ontouchstart' in window || (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0)) && w <= 1024)
  );
  const isTouchCapable = isCoarse || w <= 920;
  return {
    w,
    h,
    tier,
    isPortrait,
    isPortraitMobile: isPortrait && isTouchCapable,
    isLandscapeMobile: !isPortrait && w <= 1024 && isTouchCapable,
    isLandscapeShort,
    isTouchCapable,
  };
};

let portraitPromptShownThisSession = false;
const syncOrientationPrompt = () => {
  if (!portraitRotatePrompt) return;
  const vp = getResponsiveViewport();
  let curState = 'TITLE';
  try {
    curState = game?.state || 'TITLE';
  } catch (_) {
    curState = 'TITLE';
  }
  const careerRuns = Storage.getCareerStats?.()?.totalRuns || 0;
  const shouldShow = Boolean(
    vp.isPortraitMobile &&
    careerRuns >= 1 &&
    !Storage.hasSeenRotateHint?.() &&
    !portraitPromptShownThisSession &&
    curState === 'TITLE'
  );
  if (shouldShow) portraitPromptShownThisSession = true;
  portraitRotatePrompt.classList.toggle('hidden', !shouldShow);
};

btnDismissPortraitPrompt?.addEventListener('click', () => {
  Storage.markRotateHintSeen?.();
  portraitRotatePrompt?.classList?.add('hidden');
});

if (typeof window !== 'undefined') {
  window.addEventListener('orientationchange', () => {
    syncOrientationPrompt();
    if (typeof syncHudUI === 'function') syncHudUI();
  });
  window.addEventListener('resize', () => {
    syncOrientationPrompt();
    if (typeof syncHudUI === 'function') syncHudUI();
  }, { passive: true });
}
checkGraphicsSupport();
if (typeof document !== 'undefined' && document.body?.classList) {
  document.body.classList.toggle('is-web-platform', !isNativeAppPlatform());
}
syncOrientationPrompt();

const initVp = getResponsiveViewport();
let touchVisible = initVp.isTouchCapable;
if (touchOverlay) {
  touchOverlay.classList.toggle('controls-touch-off', !touchVisible);
  touchOverlay.classList.toggle('hidden', !touchVisible);
}

// Auto-switch touch deck on real input or responsive viewport resize
if (typeof window !== 'undefined') {
  window.addEventListener('touchstart', () => {
    touchVisible = true;
    if (touchOverlay) {
      touchOverlay.classList.remove('controls-touch-off');
      touchOverlay.classList.remove('hidden');
    }
  }, { passive: true });
  window.addEventListener('keydown', () => {
    const vp = getResponsiveViewport();
    if (vp.w > 768 && touchVisible) {
      touchVisible = false;
      touchOverlay?.classList.add('controls-touch-off');
    }
  }, { passive: true });
  window.addEventListener('pointermove', (e) => {
    const vp = getResponsiveViewport();
    if (e.pointerType === 'mouse' && vp.w > 920 && touchVisible) {
      touchVisible = false;
      touchOverlay?.classList.add('controls-touch-off');
    }
  }, { passive: true });
}

let game = null;
let tutorialModalOpen = false;
let exitConfirmOpen = false;
let savePrivacyOpen = false;
let domSettingsOpen = false;
let allowBrowserExit = false;

function syncDomSettingsInputs() {
  const prefs = Storage.getAudioPrefs?.() || { muted: false, volume: 0.65, sfxVolume: 1.0, musicVolume: 1.0 };
  const mVol = Number(prefs.musicVolume ?? sound.musicVolume ?? 1.0);
  const sVol = Number(prefs.sfxVolume ?? sound.sfxVolume ?? 1.0);
  if (dsMusicVol) dsMusicVol.value = String(mVol);
  if (dsMusicVolVal) dsMusicVolVal.textContent = `${Math.round(mVol * 100)}%`;
  if (dsSfxVol) dsSfxVol.value = String(sVol);
  if (dsSfxVolVal) dsSfxVolVal.textContent = `${Math.round(sVol * 100)}%`;
  const vfxTier = Storage.getVfxTier?.() || 'MED';
  if (btnDsVfxTier) btnDsVfxTier.textContent = `QUALITY: ${vfxTier}`;
  const muteMus = Boolean(Storage.getMuteMusicOnly?.());
  if (btnDsMuteMusic) {
    btnDsMuteMusic.textContent = muteMus ? 'MUSIC: MUTED' : 'MUSIC: ON';
    btnDsMuteMusic.classList.toggle('is-active', !muteMus);
    btnDsMuteMusic.setAttribute?.('aria-pressed', String(muteMus));
  }
  const impSfx = Boolean(Storage.getImportantSfxOnly?.());
  if (btnDsImportantSfx) {
    btnDsImportantSfx.textContent = impSfx ? 'IMPORTANT SFX' : 'ALL SFX';
    btnDsImportantSfx.classList.toggle('is-active', impSfx);
    btnDsImportantSfx.setAttribute?.('aria-pressed', String(impSfx));
  }
  const af = Boolean(input.autoFire);
  if (btnDsAutoFire) {
    btnDsAutoFire.textContent = af ? 'AUTO-FIRE: ON' : 'AUTO-FIRE: OFF';
    btnDsAutoFire.classList.toggle('is-active', af);
    btnDsAutoFire.setAttribute?.('aria-pressed', String(af));
  }
  const hand = Storage.getHandedness?.() || 'normal';
  if (btnDsHandedness) btnDsHandedness.textContent = hand === 'mirrored' ? 'LEFT HAND' : 'RIGHT HAND';
  const red = Boolean(Storage.getReducedMotion?.());
  if (btnDsReducedMotion) {
    btnDsReducedMotion.textContent = red ? 'ON' : 'OFF';
    btnDsReducedMotion.classList.toggle('is-active', red);
    btnDsReducedMotion.setAttribute?.('aria-pressed', String(red));
  }
  const lg = Boolean(Storage.getLargeText?.());
  if (btnDsLargeText) {
    btnDsLargeText.textContent = lg ? 'ON' : 'OFF';
    btnDsLargeText.classList.toggle('is-active', lg);
    btnDsLargeText.setAttribute?.('aria-pressed', String(lg));
  }
  const hc = Boolean(Storage.getHighContrastShots?.());
  if (btnDsHighContrast) {
    btnDsHighContrast.textContent = hc ? 'ON' : 'OFF';
    btnDsHighContrast.classList.toggle('is-active', hc);
    btnDsHighContrast.setAttribute?.('aria-pressed', String(hc));
  }
  const bat = Boolean(Storage.getBatterySaver?.());
  if (btnDsBatterySaver) {
    btnDsBatterySaver.textContent = bat ? '30 FPS (SAVER)' : '60 FPS (STD)';
    btnDsBatterySaver.classList.toggle('is-active', bat);
    btnDsBatterySaver.setAttribute?.('aria-pressed', String(bat));
  }
  const orient = String(Storage.getOrientationLock?.() || 'auto').toUpperCase();
  if (btnDsOrientLock) {
    btnDsOrientLock.textContent = orient;
  }
  const hapProf = Storage.getHapticProfile?.() || 'full';
  if (btnDsHaptics) {
    btnDsHaptics.textContent = `HAPTICS: ${hapProf.toUpperCase()}`;
    btnDsHaptics.classList.toggle('is-active', hapProf !== 'off');
  }
  const hiVisOn = lg && hc;
  if (btnDsHiVisProfile) {
    btnDsHiVisProfile.textContent = hiVisOn ? 'HI-VIS: ON' : '1-TAP HI-VIS';
    btnDsHiVisProfile.classList.toggle('is-active', hiVisOn);
    btnDsHiVisProfile.setAttribute?.('aria-pressed', String(hiVisOn));
  }
}

function openDomSettingsModal() {
  if (!domSettingsModal) return;
  domSettingsOpen = true;
  domSettingsModal.classList.remove('hidden');
  syncDomSettingsInputs();
  btnDsResumeOrClose?.focus?.();
}

function closeDomSettingsModal() {
  if (!domSettingsModal) return;
  domSettingsOpen = false;
  domSettingsModal.classList.add('hidden');
  syncHudUI();
}

dsMusicVol?.addEventListener('input', () => {
  const v = Math.max(0, Math.min(1, parseFloat(dsMusicVol.value) || 0));
  sound.setMusicVolume?.(v);
  Storage.saveAudioPrefs?.(sound.muted, sound.volume, null, v);
  syncDomSettingsInputs();
});
dsSfxVol?.addEventListener('input', () => {
  const v = Math.max(0, Math.min(1, parseFloat(dsSfxVol.value) || 0));
  sound.setSfxVolume?.(v);
  Storage.saveAudioPrefs?.(sound.muted, sound.volume, v, null);
  syncDomSettingsInputs();
});
btnDsVfxTier?.addEventListener('click', () => {
  const next = Storage.cycleVfxTier?.() || 'MED';
  game?.renderer?.setVfxTier?.(next);
  syncDomSettingsInputs();
});
btnDsMuteMusic?.addEventListener('click', () => {
  const next = Storage.toggleMuteMusicOnly?.();
  sound.setMuteMusicOnly?.(next);
  syncDomSettingsInputs();
});
btnDsImportantSfx?.addEventListener('click', () => {
  const next = Storage.toggleImportantSfxOnly?.();
  sound.setImportantSfxOnly?.(next);
  syncDomSettingsInputs();
});
btnDsAutoFire?.addEventListener('click', () => {
  game?.toggleAutoFire?.();
  syncDomSettingsInputs();
  syncHudUI();
});
btnDsHandedness?.addEventListener('click', () => {
  Storage.toggleHandedness?.();
  syncDomSettingsInputs();
  syncHudUI();
});
btnDsReducedMotion?.addEventListener('click', () => {
  const next = Storage.toggleReducedMotion?.() || false;
  if (game?.loop) game.loop.reducedMotion = Boolean(next);
  syncDomSettingsInputs();
  syncHudUI();
});
btnDsLargeText?.addEventListener('click', () => {
  Storage.toggleLargeText?.();
  syncDomSettingsInputs();
  syncHudUI();
});
btnDsHighContrast?.addEventListener('click', () => {
  Storage.toggleHighContrastShots?.();
  syncDomSettingsInputs();
  syncHudUI();
});
btnDsBatterySaver?.addEventListener('click', () => {
  const next = Boolean(Storage.toggleBatterySaver?.());
  game?.loop?.setTargetFps?.(next ? 30 : 60);
  syncDomSettingsInputs();
  game?.showToast?.(next ? '🔋 BATTERY SAVER: 30 FPS' : '⚡ PERFORMANCE: 60 FPS', next ? '#42ff9e' : '#38f2ff', 2.0);
});
btnDsOrientLock?.addEventListener('click', () => {
  const next = Storage.cycleOrientationLock?.() || 'auto';
  applyOrientationLock(next);
  syncDomSettingsInputs();
  game?.showToast?.(`ORIENTATION: ${next.toUpperCase()}`, '#38f2ff', 1.8);
});
btnDsHiVisProfile?.addEventListener('click', () => {
  const enableHiVis = !(Storage.getLargeText?.() && Storage.getHighContrastShots?.());
  Storage.setLargeText?.(enableHiVis);
  Storage.setHighContrastShots?.(enableHiVis);
  syncDomSettingsInputs();
  syncHudUI();
  game?.showToast?.(enableHiVis ? '☀ OUTDOOR HI-VISIBILITY PROFILE ON' : 'OUTDOOR HI-VISIBILITY OFF', enableHiVis ? '#42ff9e' : '#94a3b8', 2.0);
});
btnDsRestorePurchases?.addEventListener('click', () => {
  game?.monetization?.restorePurchases?.();
});
btnDsCustomizeTouch?.addEventListener('click', () => {
  closeDomSettingsModal();
  openTouchCustomizerModal();
});
btnDsHaptics?.addEventListener('click', () => {
  const next = Storage.cycleHapticProfile?.() || 'full';
  if (next !== 'off') game?.triggerHaptic?.(next === 'light' ? 14 : 22);
  syncDomSettingsInputs();
  syncHudUI();
  game?.showToast?.(`HAPTICS: ${next.toUpperCase()}`, next === 'off' ? '#94a3b8' : '#42ff9e', 1.6);
});
if (dsVersionLabel) {
  const instInfo = getInstalledAppVersion();
  dsVersionLabel.textContent = `SOLDIER OF GALAXY • v${instInfo.versionName || LOCAL_WEB_VERSION_NAME} (BUILD ${instInfo.versionCode})`;
}
btnCloseDomSettingsTop?.addEventListener('click', closeDomSettingsModal);
btnDsResumeOrClose?.addEventListener('click', closeDomSettingsModal);

const howToPanelsEl = touchTutorialModal?.querySelector?.('.howto-panels') || null;
const howToScrollCue = document.getElementById('howToScrollCue');

function updateHowToScrollCue() {
  if (!howToPanelsEl || !howToScrollCue) return;
  const overflows = howToPanelsEl.scrollHeight > howToPanelsEl.clientHeight + 8;
  const atBottom = howToPanelsEl.scrollTop + howToPanelsEl.clientHeight >= howToPanelsEl.scrollHeight - 10;
  howToScrollCue.classList.toggle('hidden', !overflows || atBottom);
}

function setHowToTab(tabKey = 'controls') {
  if (!touchTutorialModal) return;
  const tabBtns = touchTutorialModal.querySelectorAll?.('[data-howto-tab]') || [];
  const panels = touchTutorialModal.querySelectorAll?.('[data-howto-panel]') || [];
  tabBtns.forEach?.((btn) => {
    const active = btn.dataset?.howtoTab === tabKey;
    btn.classList?.toggle('is-active', active);
    btn.setAttribute?.('aria-selected', active ? 'true' : 'false');
  });
  panels.forEach?.((panel) => {
    const active = panel.dataset?.howtoPanel === tabKey;
    panel.classList?.toggle('is-active', active);
    panel.classList?.toggle('hidden', !active);
  });
  if (howToPanelsEl) howToPanelsEl.scrollTop = 0;
  const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
  raf(updateHowToScrollCue);
}

const btnHtpReducedMotion = document.getElementById('btnHtpReducedMotion');
const btnHtpLargeText = document.getElementById('btnHtpLargeText');
const btnHtpHighContrast = document.getElementById('btnHtpHighContrast');
const btnHtpSkipAllTutorials = document.getElementById('btnHtpSkipAllTutorials');
const htpPracticeStick = document.getElementById('htpPracticeStick');
const htpPracticeKnob = document.getElementById('htpPracticeKnob');
const htpSteerBadge = document.getElementById('htpSteerBadge');
const htpPracticeDash = document.getElementById('htpPracticeDash');
const htpDashBadge = document.getElementById('htpDashBadge');

function syncHtpA11yChips() {
  const red = Boolean(Storage.getReducedMotion?.());
  const lg = Boolean(Storage.getLargeText?.());
  const hc = Boolean(Storage.getHighContrastShots?.());
  if (btnHtpReducedMotion) {
    btnHtpReducedMotion.textContent = `REDUCED MOTION: ${red ? 'ON' : 'OFF'}`;
    btnHtpReducedMotion.classList.toggle('is-on', red);
    btnHtpReducedMotion.setAttribute?.('aria-pressed', String(red));
  }
  if (btnHtpLargeText) {
    btnHtpLargeText.textContent = `LARGER TEXT: ${lg ? 'ON' : 'OFF'}`;
    btnHtpLargeText.classList.toggle('is-on', lg);
    btnHtpLargeText.setAttribute?.('aria-pressed', String(lg));
  }
  if (btnHtpHighContrast) {
    btnHtpHighContrast.textContent = `HI-CONTRAST: ${hc ? 'ON' : 'OFF'}`;
    btnHtpHighContrast.classList.toggle('is-on', hc);
    btnHtpHighContrast.setAttribute?.('aria-pressed', String(hc));
  }
}

const btnHowToExpandGuide = document.getElementById('btnHowToExpandGuide');
const howToManualCard = touchTutorialModal?.querySelector?.('.howto-manual-card') || null;
const chkBriefingDontShowEl = document.getElementById('chkBriefingDontShow');

function setHowToExpanded(expanded) {
  if (!howToManualCard) return;
  howToManualCard.classList.toggle('is-compact-guide', !expanded);
  if (btnHowToExpandGuide) {
    btnHowToExpandGuide.textContent = expanded ? 'HIDE FULL GUIDE ▴' : 'SHOW FULL GUIDE ▾';
    btnHowToExpandGuide.setAttribute?.('aria-expanded', String(Boolean(expanded)));
  }
}

// First-time touch tutorial / universal How-To-Play initiation
function openHowToPlay(defaultTab = null) {
  if (!touchTutorialModal) return;
  tutorialModalOpen = true;
  touchTutorialModal.classList.remove('hidden');
  const chkDontShow = chkBriefingDontShowEl || document.getElementById('chkBriefingDontShow');
  const hasSeen = Boolean(Storage.hasSeenTouchOverlay?.());
  const careerStats = Storage.getCareerStats?.() || {};
  const isFreshAtomPilot = (careerStats.bestWave || 0) < 5 && (careerStats.totalRuns || 0) < 3;
  if (chkDontShow && typeof Storage.hasSeenTouchOverlay === 'function') {
    if (localStorage?.getItem?.(Storage.TOUCH_OVERLAY_SEEN_KEY) !== null) {
      chkDontShow.checked = hasSeen;
    } else if (isFreshAtomPilot) {
      chkDontShow.checked = false;
    }
  }
  const startTab = defaultTab || (!hasSeen ? 'controls' : (game?.state === 'TITLE' || game?.state === 'PAUSED' ? 'pickups' : 'controls'));
  // First-run defaults strictly to compact Quick Start only; expand only when user explicitly opens a tab or clicks Show Full Guide
  const expandInitially = Boolean(defaultTab);
  setHowToExpanded(expandInitially);
  setHowToTab(startTab);
  syncHtpA11yChips();
  if (btnLaunchFromTutorial) {
    const onTitle = !game || game.state === 'TITLE';
    btnLaunchFromTutorial.classList.toggle('hidden', !onTitle);
  }
  if (btnDismissTouchTutorial) {
    btnDismissTouchTutorial.textContent = game?.state === 'PAUSED' ? 'CLOSE MANUAL' : 'CLOSE / CONTINUE LATER';
    btnDismissTouchTutorial.focus?.();
  }
}

let pwaPostTutorialNotified = false;
function closeHowToPlay() {
  if (!touchTutorialModal) return;
  tutorialModalOpen = false;
  touchTutorialModal.classList.add('hidden');
  const chkDontShow = document.getElementById('chkBriefingDontShow');
  if (!chkDontShow || chkDontShow.checked) {
    Storage.setSeenTouchOverlay?.(true);
  } else {
    Storage.setSeenTouchOverlay?.(false);
  }
  if (game?.renderer) {
    game.renderer._overlayFade = 1;
  }
  game?.loop?.ensureRunning?.();
  try {
    canvas?.focus?.({ preventScroll: true });
  } catch (_) { }
  if (deferredPwaPrompt && !pwaPostTutorialNotified && game && Storage.shouldShowInstallChip?.()) {
    pwaPostTutorialNotified = true;
    game.showToast?.('📲 TIP: Tap the top-bar 📲 icon anytime to install for offline play!', '#38f2ff', 2.8);
  }
}

function openExitConfirm() {
  if (!exitConfirmModal) return;
  exitConfirmOpen = true;
  if (exitConfirmDesc) {
    const midRun = game && (game.state === 'PLAYING' || game.state === 'PAUSED');
    exitConfirmDesc.textContent = midRun
      ? `Your active mission (Wave ${game.waveManager?.wave || 1}) is saved automatically. Continue from where you left off anytime.`
      : 'Are you sure you want to exit Soldier Of Galaxy? Your high scores and hangar progress are saved.';
  }
  exitConfirmModal.classList.remove('hidden');
  btnCancelExit?.focus?.();
}

function closeExitConfirm() {
  if (!exitConfirmModal) return;
  exitConfirmOpen = false;
  exitConfirmModal.classList.add('hidden');
}

function confirmExit() {
  game?._saveSession?.();
  closeExitConfirm();
  try {
    sessionStorage?.removeItem?.('aether_splash_shown_v1');
  } catch (_) { }
  if (typeof window !== 'undefined' && window.__AETHER_NATIVE__?.exitApp) {
    window.__AETHER_NATIVE__.exitApp();
    return;
  }
  if (typeof window !== 'undefined') {
    allowBrowserExit = true;
    try {
      window.history?.back?.();
    } catch (_) { }
    setTimeout(() => {
      allowBrowserExit = false;
      try {
        window.close?.();
      } catch (_) { }
      game?.showToast?.('PROGRESS SAVED — SAFE TO CLOSE TAB', '#42ff9e', 2.4);
    }, 220);
  }
}

function openSavePrivacyModal() {
  if (!savePrivacyModal) return;
  savePrivacyOpen = true;
  if (saveSummaryBanner) {
    const camp = Storage.getCampaignProgress?.() || {};
    const sector = camp.highestUnlockedLevel || 1;
    const scrap = Storage.getScrap?.() || 0;
    const unlocks = (Storage.getHangarUnlocks?.() || []).length;
    const badges = Array.isArray(camp.achievements) ? camp.achievements.length : 0;
    saveSummaryBanner.textContent = `SECTOR ${sector}/50  •  ⬡ ${scrap.toLocaleString('en-IN')} SCRAP  •  ${unlocks} UNLOCKS  •  ${badges} BADGES`;
  }
  if (saveBackupStatus) saveBackupStatus.textContent = '';
  if (saveBackupInput) saveBackupInput.value = Storage.exportSaveData?.() || '';
  savePrivacyModal.classList.remove('hidden');
}

function closeSavePrivacyModal() {
  if (!savePrivacyModal) return;
  savePrivacyOpen = false;
  savePrivacyModal.classList.add('hidden');
}

function isDomModalOpen() {
  return Boolean(tutorialModalOpen || exitConfirmOpen || savePrivacyOpen || touchCustomizerOpen);
}

let touchCustomizerOpen = false;
const DEADZONE_STEPS = [4, 5, 7, 9, 11];

function drawStickCurvePreview() {
  if (!tcCurveCanvas) return;
  const ctx = tcCurveCanvas.getContext?.('2d');
  if (!ctx) return;
  const w = tcCurveCanvas.width;
  const h = tcCurveCanvas.height;
  const sens = input.joystickSensitivity || 1.15;
  const dz = input.joystickDeadzone || 5;
  const maxR = 60;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(4, 12, 28, 0.9)';
  ctx.fillRect(0, 0, w, h);

  // Deadzone shaded band
  const dzRatio = dz / maxR;
  ctx.fillStyle = 'rgba(255, 77, 109, 0.22)';
  ctx.fillRect(0, 0, w * dzRatio, h);

  // Response curve line
  ctx.strokeStyle = '#38f2ff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i <= 30; i++) {
    const dist = (i / 30) * maxR;
    const resp = computeStickResponse(dist, maxR, dz, sens);
    const px = (i / 30) * (w - 4) + 2;
    const py = h - 3 - resp.mag * (h - 6);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();

  if (tcCurveMeta) {
    tcCurveMeta.textContent = `Curve t^0.78 | Sens ${sens.toFixed(2)}x | DZ ${dz}px (${Math.round(dzRatio * 100)}% deadband)`;
  }
}

function syncTouchCustomizerInputs() {
  const orient = Storage.getCurrentOrientationKey();
  const layout = Storage.getTouchLayout(orient);
  if (touchCustomizerOrient) touchCustomizerOrient.textContent = orient.toUpperCase();
  if (tcStickScale) tcStickScale.value = String(layout.stickScale);
  if (tcStickScaleVal) tcStickScaleVal.textContent = `${Math.round(layout.stickScale * 100)}%`;
  if (tcClusterScale) tcClusterScale.value = String(layout.clusterScale);
  if (tcClusterScaleVal) tcClusterScaleVal.textContent = `${Math.round(layout.clusterScale * 100)}%`;
  const sens = Storage.getJoystickSensitivity?.() ?? 1.15;
  if (tcSens) tcSens.value = String(sens);
  if (tcSensVal) tcSensVal.textContent = `${sens.toFixed(2)}x`;
  const dz = Storage.getJoystickDeadzone?.() ?? 5;
  const dzIdx = Math.max(0, DEADZONE_STEPS.indexOf(dz));
  if (tcDeadzone) tcDeadzone.value = String(dzIdx);
  if (tcDeadzoneVal) tcDeadzoneVal.textContent = `${dz}px`;
  if (tcTwoFingerAtom) tcTwoFingerAtom.checked = Storage.getTwoFingerAtom?.() ?? true;
  if (btnTcOrientLock) btnTcOrientLock.textContent = (Storage.getOrientationLock?.() || 'auto').toUpperCase();
  if (btnTcHandedness) {
    const hVal = Storage.getHandedness?.() || 'normal';
    btnTcHandedness.textContent = hVal === 'mirrored' ? 'LEFT HAND (MIRROR)' : 'RIGHT HAND';
  }
  if (btnTcCompactDeck) {
    const comp = Boolean(Storage.getCompactControls?.());
    btnTcCompactDeck.textContent = comp ? 'ON (ONE-HAND)' : 'OFF';
  }
  applyTouchLayoutToOverlay(touchOverlay, layout);
  drawStickCurvePreview();
}

function openTouchCustomizerModal() {
  if (!touchCustomizerModal || !touchOverlay) return;
  touchCustomizerOpen = true;
  touchOverlay.classList.add('customizing-layout');
  touchOverlay.classList.remove('hidden', 'menu-inactive');
  touchCustomizerModal.classList.remove('hidden');
  syncTouchCustomizerInputs();
}

function closeTouchCustomizerModal() {
  if (!touchCustomizerModal) return;
  touchCustomizerOpen = false;
  touchCustomizerModal.classList.add('hidden');
  touchOverlay?.classList.remove('customizing-layout');
  syncHudUI();
}

function bindTouchDragHandle(el, kind) {
  if (!el) return;
  let dragId = null;
  let startX = 0;
  let startY = 0;
  let baseDx = 0;
  let baseDy = 0;

  el.addEventListener('pointerdown', (e) => {
    if (!touchCustomizerOpen) return;
    e.preventDefault();
    e.stopPropagation();
    dragId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    const cur = Storage.getTouchLayout();
    baseDx = kind === 'stick' ? cur.stickDx : cur.clusterDx;
    baseDy = kind === 'stick' ? cur.stickDy : cur.clusterDy;
    el.setPointerCapture?.(e.pointerId);
  });

  el.addEventListener('pointermove', (e) => {
    if (!touchCustomizerOpen || e.pointerId !== dragId) return;
    e.preventDefault();
    const dx = baseDx + (e.clientX - startX);
    const dy = baseDy + (e.clientY - startY);
    const patch = kind === 'stick' ? { stickDx: dx, stickDy: dy } : { clusterDx: dx, clusterDy: dy };
    const next = Storage.setTouchLayout(Storage.getCurrentOrientationKey(), patch);
    applyTouchLayoutToOverlay(touchOverlay, next);
  });

  const endDrag = (e) => {
    if (e.pointerId !== dragId) return;
    dragId = null;
  };
  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);
}

bindTouchDragHandle(leftControlDeck, 'stick');
bindTouchDragHandle(mobileActionCluster, 'cluster');

tcStickScale?.addEventListener('input', () => {
  const v = parseFloat(tcStickScale.value) || 1;
  Storage.setTouchLayout(Storage.getCurrentOrientationKey(), { stickScale: v });
  syncTouchCustomizerInputs();
});
tcClusterScale?.addEventListener('input', () => {
  const v = parseFloat(tcClusterScale.value) || 1;
  Storage.setTouchLayout(Storage.getCurrentOrientationKey(), { clusterScale: v });
  syncTouchCustomizerInputs();
});
tcSens?.addEventListener('input', () => {
  const v = parseFloat(tcSens.value) || 1.15;
  Storage.setJoystickSensitivity?.(v);
  input.setJoystickSensitivity?.(v);
  syncTouchCustomizerInputs();
});
tcDeadzone?.addEventListener('input', () => {
  const idx = Math.max(0, Math.min(DEADZONE_STEPS.length - 1, parseInt(tcDeadzone.value, 10) || 1));
  const dz = DEADZONE_STEPS[idx];
  Storage.setJoystickDeadzone?.(dz);
  input.setJoystickDeadzone?.(dz);
  syncTouchCustomizerInputs();
});
tcTwoFingerAtom?.addEventListener('change', () => {
  const on = Boolean(tcTwoFingerAtom.checked);
  Storage.setTwoFingerAtom?.(on);
  input.setTwoFingerAtom?.(on);
  game?.showToast?.(`2-FINGER ATOM TAP: ${on ? 'ON' : 'OFF'}`, on ? '#42ff9e' : '#94a3b8');
});
btnTcOrientLock?.addEventListener('click', () => {
  const next = Storage.cycleOrientationLock?.() || 'auto';
  applyOrientationLock(next);
  syncTouchCustomizerInputs();
  game?.showToast?.(`SCREEN ORIENTATION: ${next.toUpperCase()}`, '#38f2ff');
});
btnTcHandedness?.addEventListener('click', () => {
  const next = Storage.toggleHandedness?.() || 'normal';
  syncTouchCustomizerInputs();
  syncHudUI();
  game?.showToast?.(`HANDEDNESS: ${next === 'mirrored' ? 'LEFT HAND' : 'RIGHT HAND'}`, '#38f2ff');
});
btnTcCompactDeck?.addEventListener('click', () => {
  const next = Boolean(Storage.toggleCompactControls?.());
  syncTouchCustomizerInputs();
  syncHudUI();
  game?.showToast?.(`ONE-HAND COMPACT: ${next ? 'ON' : 'OFF'}`, next ? '#42ff9e' : '#94a3b8');
});
btnResetTouchLayout?.addEventListener('click', () => {
  Storage.resetTouchLayout(Storage.getCurrentOrientationKey());
  syncTouchCustomizerInputs();
  game?.showToast?.('POSITION RESET FOR THIS ORIENTATION', '#38f2ff');
});
btnDoneTouchLayout?.addEventListener('click', () => {
  sound.playUiClick?.();
  closeTouchCustomizerModal();
  game?.showToast?.('TOUCH LAYOUT SAVED', '#42ff9e');
});

function closeDomModals() {
  if (domSettingsOpen) {
    closeDomSettingsModal();
    return;
  }
  if (touchCustomizerOpen) {
    closeTouchCustomizerModal();
    return;
  }
  if (savePrivacyOpen) {
    closeSavePrivacyModal();
    return;
  }
  if (exitConfirmOpen) {
    closeExitConfirm();
    return;
  }
  if (tutorialModalOpen) {
    closeHowToPlay();
  }
}

if (btnExportSave) {
  btnExportSave.addEventListener('click', () => {
    const code = Storage.exportSaveData?.() || '';
    if (saveBackupInput) {
      saveBackupInput.value = code;
      saveBackupInput.select?.();
    }
    try {
      navigator.clipboard?.writeText?.(code)?.catch?.(() => { });
    } catch (_) { }
    if (saveBackupStatus) {
      saveBackupStatus.style.color = '#42ff9e';
      saveBackupStatus.textContent = 'Copied — paste into a notes app or cloud folder to keep your backup safe.';
    }
    game?.showToast?.('📋 COPIED — PASTE IN NOTES OR CLOUD FOLDER', '#42ff9e', 2.6);
  });
}

if (btnPasteSave) {
  btnPasteSave.addEventListener('click', async () => {
    try {
      const clip = await navigator.clipboard?.readText?.();
      if (clip && clip.trim()) {
        if (saveBackupInput) saveBackupInput.value = clip.trim();
        if (saveBackupStatus) {
          saveBackupStatus.style.color = '#7dd3fc';
          saveBackupStatus.textContent = 'Pasted save code! Tap RESTORE SAVE to load it.';
        }
        return;
      }
    } catch (_) { }
    if (saveBackupInput) {
      saveBackupInput.focus?.();
      saveBackupInput.select?.();
    }
    if (saveBackupStatus) {
      saveBackupStatus.style.color = '#fbbf24';
      saveBackupStatus.textContent = 'Long-press the box above and tap Paste, then tap RESTORE SAVE.';
    }
  });
}

if (btnImportSave) {
  btnImportSave.addEventListener('click', () => {
    const res = Storage.importSaveData?.(saveBackupInput?.value || '');
    if (res?.ok) {
      if (saveBackupStatus) {
        saveBackupStatus.style.color = '#42ff9e';
        saveBackupStatus.textContent = `Restored ${res.count} save entries cleanly!`;
      }
      game?.syncAfterImport?.();
      syncHudUI();
    } else if (saveBackupStatus) {
      saveBackupStatus.style.color = '#ff5277';
      saveBackupStatus.textContent = res?.error || 'Restore failed';
    }
  });
}

btnCloseSavePrivacy?.addEventListener('click', () => closeSavePrivacyModal());

// First-launch UX: skip blocking modal popup on boot; Wave 1 uses an inline non-blocking
// gesture hint and the Field Manual remains one tap away via ? or Pause -> How To Play.
if (btnDismissTouchTutorial && touchTutorialModal) {
  touchTutorialModal.querySelectorAll?.('[data-howto-tab]')?.forEach?.((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      sound.unlock();
      sound.playUiClick?.();
      setHowToTab(tabBtn.dataset.howtoTab || 'controls');
    });
  });
  const dismissTutorial = () => {
    closeHowToPlay();
    sound.unlock();
  };
  btnDismissTouchTutorial.addEventListener('click', dismissTutorial);
  btnLaunchFromTutorial?.addEventListener('click', () => {
    closeHowToPlay();
    sound.unlock();
    if (!game || game.state === 'TITLE') {
      game?.startGame?.(false, game.gameMode === 'daily', false, { useCampaignLevel: game.gameMode === 'campaign' });
    }
  });
  btnSkipTouchTutorial?.addEventListener('click', () => {
    Storage.setSeenTouchOverlay?.(true);
    Storage.setHideMoveGesture?.(true);
    Storage.setTutorialCompleted?.(true);
    if (game) {
      game.tutorialCompleted = true;
      game.moveGestureHintTimer = 0;
    }
    dismissTutorial();
  });
  btnHowToExpandGuide?.addEventListener('click', () => {
    sound.unlock();
    sound.playUiClick?.();
    const currentlyCompact = howToManualCard?.classList?.contains?.('is-compact-guide');
    setHowToExpanded(Boolean(currentlyCompact));
  });
  chkBriefingDontShowEl?.addEventListener?.('change', () => {
    const checked = Boolean(chkBriefingDontShowEl.checked);
    Storage.setSeenTouchOverlay?.(checked);
    game?.showToast?.(
      checked
        ? "✓ WON'T AUTO-SHOW ON LAUNCH — REOPEN VIA [? HOW TO]"
        : '✓ BRIEFING WILL SHOW ON NEXT LAUNCH',
      checked ? '#42ff9e' : '#38f2ff',
      2.4
    );
  });
  howToPanelsEl?.addEventListener?.('scroll', updateHowToScrollCue, { passive: true });
  btnHtpReducedMotion?.addEventListener?.('click', () => {
    const next = Storage.toggleReducedMotion?.() || false;
    if (game?.loop) game.loop.reducedMotion = Boolean(next);
    syncHtpA11yChips();
    syncHudUI();
  });
  btnHtpLargeText?.addEventListener?.('click', () => {
    Storage.toggleLargeText?.();
    syncHtpA11yChips();
    syncHudUI();
  });
  btnHtpHighContrast?.addEventListener?.('click', () => {
    Storage.toggleHighContrastShots?.();
    syncHtpA11yChips();
    syncHudUI();
  });
  btnHtpSkipAllTutorials?.addEventListener?.('click', () => {
    Storage.setSeenTouchOverlay?.(true);
    Storage.setHideMoveGesture?.(true);
    Storage.setTutorialCompleted?.(true);
    if (game) {
      game.tutorialCompleted = true;
      game.moveGestureHintTimer = 0;
    }
    const chk = document.getElementById('chkBriefingDontShow');
    if (chk) chk.checked = true;
    closeHowToPlay();
    game?.showToast?.('✓ ALL TUTORIALS SKIPPED', '#42ff9e', 1.8);
  });
  const spawnPracticeSparks = (padEl) => {
    if (!padEl || Storage.getReducedMotion?.()) return;
    const arena = padEl.querySelector?.('.htp-pad-arena') || padEl;
    if (!arena || typeof document === 'undefined' || typeof arena.appendChild !== 'function') return;
    for (let i = 0; i < 8; i++) {
      const sp = document.createElement('span');
      sp.className = 'htp-spark';
      const ang = (Math.PI * 2 * i) / 8 + (Math.random() - 0.5) * 0.4;
      const dist = 16 + Math.random() * 22;
      sp.style.setProperty('--sx', `${Math.round(Math.cos(ang) * dist)}px`);
      sp.style.setProperty('--sy', `${Math.round(Math.sin(ang) * dist)}px`);
      sp.style.left = '50%';
      sp.style.top = '50%';
      arena.appendChild(sp);
      setTimeout(() => sp.remove?.(), 580);
    }
  };
  if (htpPracticeStick) {
    let stickDragging = false;
    let stickCelebrated = false;
    const moveKnob = (e) => {
      const rect = htpPracticeStick.getBoundingClientRect?.();
      if (!rect || !htpPracticeKnob) return;
      const dx = Math.max(-28, Math.min(28, (e.clientX ?? rect.left + rect.width * 0.5) - (rect.left + rect.width * 0.5)));
      const dy = Math.max(-10, Math.min(10, (e.clientY ?? rect.top + rect.height * 0.65) - (rect.top + rect.height * 0.65)));
      htpPracticeKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      if (Math.hypot(dx, dy) > 6) {
        htpPracticeStick.classList.add('is-done');
        if (!stickCelebrated) {
          stickCelebrated = true;
          htpPracticeStick.classList.add('is-celebrate');
          spawnPracticeSparks(htpPracticeStick);
          setTimeout(() => htpPracticeStick.classList.remove('is-celebrate'), 650);
          sound.playPowerUp?.(3);
        }
        if (htpSteerBadge) htpSteerBadge.textContent = '✓ NICE! STEER OK';
      }
    };
    htpPracticeStick.addEventListener('pointerdown', (e) => {
      stickDragging = true;
      sound.unlock();
      moveKnob(e);
    });
    htpPracticeStick.addEventListener('pointermove', (e) => {
      if (stickDragging) moveKnob(e);
    });
    window.addEventListener('pointerup', () => {
      stickDragging = false;
      if (htpPracticeKnob) htpPracticeKnob.style.transform = '';
    });
  }
  if (htpPracticeDash) {
    let lastDemoTap = 0;
    const markDashDone = () => {
      htpPracticeDash.classList.add('is-done', 'is-celebrate');
      spawnPracticeSparks(htpPracticeDash);
      setTimeout(() => htpPracticeDash.classList.remove('is-celebrate'), 650);
      if (htpDashBadge) htpDashBadge.textContent = '✓ NICE! DASH OK';
      sound.playDash?.();
    };
    htpPracticeDash.addEventListener('pointerdown', () => {
      sound.unlock();
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - lastDemoTap < 420) {
        lastDemoTap = 0;
        markDashDone();
      } else {
        lastDemoTap = now;
      }
    });
  }
  window.addEventListener('keydown', (e) => {
    if (tutorialModalOpen && (e.code === 'ShiftLeft' || e.code === 'ShiftRight')) {
      htpPracticeDash?.classList?.add('is-done');
      if (htpDashBadge) htpDashBadge.textContent = '✓ DASH OK';
    }
    if (tutorialModalOpen && (e.code === 'Escape' || e.code === 'Enter')) {
      dismissTutorial();
    }
  });
}

if (exitConfirmModal) {
  exitConfirmModal.addEventListener('click', (e) => {
    if (e.target === exitConfirmModal) {
      closeExitConfirm();
    }
  });
  btnCancelExit?.addEventListener('click', () => {
    sound.unlock();
    closeExitConfirm();
  });
  btnConfirmExit?.addEventListener('click', () => {
    sound.unlock();
    confirmExit();
  });
  window.addEventListener('keydown', (e) => {
    if (!exitConfirmOpen) return;
    if (e.code === 'Escape') {
      e.preventDefault();
      closeExitConfirm();
    } else if (e.code === 'Enter') {
      e.preventDefault();
      confirmExit();
    }
  });
}

function syncHudUI() {
  if (!game) return;
  if (btnAutoFire) {
    btnAutoFire.textContent = input.autoFire ? 'AUTO: ON' : 'AUTO: OFF';
    btnAutoFire.classList.toggle('active', input.autoFire);
  }

  if (btnTilt) {
    btnTilt.textContent = input.tiltEnabled ? 'TILT: ON' : 'TILT: OFF';
    btnTilt.classList.toggle('active', input.tiltEnabled);
  }
  if (tiltScaleBox) {
    tiltScaleBox.classList.toggle('disabled', !input.tiltEnabled);
  }
  if (tiltSensSlider) {
    tiltSensSlider.value = String(input.tiltSensitivity);
  }
  if (tiltSensValue) {
    tiltSensValue.textContent = `${input.tiltSensitivity.toFixed(1)}x`;
  }

  if (btnMute) {
    btnMute.title = sound.muted ? 'Unmute Audio (M)' : 'Mute Audio (M)';
    btnMute.setAttribute('aria-label', btnMute.title);
    btnMute.classList.toggle('muted', sound.muted);
  }
  if (volumeSlider) {
    volumeSlider.value = String(sound.volume);
  }

  if (btnTouch) {
    btnTouch.classList.toggle('active', touchVisible);
  }

  const nukeCount = game.player ? (game.player.nukeCount || 0) : 0;
  const hasActiveBossBomb = Boolean(
    (game?.bossBombs && game.bossBombs.length > 0) ||
    (game?.boss?._bossBombTelegraph || 0) > 0
  );
  if (btnTouchNuke) {
    btnTouchNuke.style.display = nukeCount > 0 ? 'flex' : 'none';
    btnTouchNuke.classList.toggle('boss-bomb-alert', nukeCount > 0 && hasActiveBossBomb);
    if (nukeBadge) nukeBadge.textContent = String(nukeCount);
  }
  if (btnToolbarNuke) {
    btnToolbarNuke.style.display = nukeCount > 0 ? 'inline-flex' : 'none';
    btnToolbarNuke.classList.toggle('boss-bomb-alert', nukeCount > 0 && hasActiveBossBomb);
    btnToolbarNuke.textContent = hasActiveBossBomb ? `⚛ COUNTER BOMB! (${nukeCount})` : `⚛ ATOM (${nukeCount})`;
  }
  if (btnWeaponToggle && game.player) {
    const isLaser = game.player.weaponMode === 'laser' || game.player.laserTimer > 0;
    btnWeaponToggle.textContent = isLaser ? 'GUN: LASER' : 'GUN: BULLET';
    btnWeaponToggle.classList.toggle('laser-mode', isLaser);
  }

  // Dash UI removed from HUD footer (Shift / double-tap Dash stays active)
  if (btnMobileDash) {
    btnMobileDash.classList.add('hidden');
  }

  if (btnMobileAtom && mobileAtomBadge && game.player) {
    const count = game.player.nukeCount || 0;
    const atomCd = game.player.atomCooldown || 0;
    const cdMax = Math.max(3.5, 5.5 * (1 - Math.min(0.6, game.player.atomCooldownReduction || 0)));
    const atomReady = count > 0 && atomCd <= 0;
    const cycle = game.player.getAtomCooldown?.(game.waveManager?.wave || 1) || 24;
    const ratio = count > 0
      ? (atomReady ? 1 : 1 - Math.max(0, Math.min(1, atomCd / cdMax)))
      : Math.max(0, Math.min(1, (game.player.atomRegenTimer || 0) / Math.max(1, cycle)));
    const curWaveMob = game.waveManager?.wave || 1;
    const atomCanBuyMob = count === 0 && Boolean(game.canBuyAtom?.());
    const atomTxt = count > 0
      ? (atomReady ? (hasActiveBossBomb ? 'SAFE' : `x${count}`) : `${Math.max(1, Math.ceil(atomCd))}s`)
      : (atomCanBuyMob ? 'BUY·2K' : (curWaveMob >= 5 ? `${Math.round(ratio * 100)}%` : '0'));
    if (_hdrHudCache.mobAtomTxt !== atomTxt) {
      _hdrHudCache.mobAtomTxt = atomTxt;
      mobileAtomBadge.textContent = atomTxt;
    }
    const atomSafeCounter = Boolean(atomReady && hasActiveBossBomb);
    const atomRecommended = Boolean(atomReady && (hasActiveBossBomb || game.boss || (game.enemies?.length || 0) >= 5 || (game.player.hp / Math.max(1, game.player.maxHp || 100)) < 0.45));
    const atomMobKey = `${count > 0}|${atomReady}|${atomCanBuyMob}|${count === 1 && !hasActiveBossBomb}|${(game.atomReadyFlashTimer || 0) > 0 || (game.atomFiredFlashTimer || 0) > 0 || atomRecommended}|${atomRecommended}|${atomSafeCounter}`;
    if (_hdrHudCache.atomMobKey !== atomMobKey) {
      _hdrHudCache.atomMobKey = atomMobKey;
      btnMobileAtom.style.display = 'flex';
      btnMobileAtom.classList.toggle('empty', count === 0);
      btnMobileAtom.classList.toggle('can-buy-bomb', atomCanBuyMob);
      btnMobileAtom.classList.toggle('ready', atomReady);
      btnMobileAtom.classList.toggle('is-urgent', count === 1 && !hasActiveBossBomb);
      btnMobileAtom.classList.toggle('atom-ready-flash', (game.atomReadyFlashTimer || 0) > 0 || (game.atomFiredFlashTimer || 0) > 0 || atomRecommended);
      btnMobileAtom.classList.toggle('is-recommended', atomRecommended);
      btnMobileAtom.classList.toggle('boss-bomb-alert', atomSafeCounter);
      btnMobileAtom.classList.toggle('atom-safe-counter', atomSafeCounter);
      btnMobileAtom.title = atomCanBuyMob ? 'Buy +1 ATOM (−2,000 Scrap)' : 'Release Atomic Bomb (Space)';
    }
    if (atomCooldownRing) {
      const dashOff = String(Math.round(175.93 * (1 - ratio) * 10) / 10);
      if (_hdrHudCache.mobAtomDash !== dashOff) {
        _hdrHudCache.mobAtomDash = dashOff;
        atomCooldownRing.style.strokeDashoffset = dashOff;
      }
    }
  }

  if (btnMobileTsar && mobileTsarBadge && game.player) {
    const tsarCount = game.player.tsarBombaCount || 0;
    const tsarCanBuyMob = tsarCount === 0 && Boolean(game.canBuyTsar?.());
    const tsarTarget = game.player.getTsarChargeTarget?.(game.waveManager?.wave || 1) || 100;
    const tsarChargeKills = Math.max(0, Math.min(tsarTarget - 1, game.tsarChargeKills || 0));
    const tsarPct = Math.min(99, Math.round((tsarChargeKills / Math.max(1, tsarTarget)) * 100));
    const tsarMobTxt = tsarCount > 0 ? `x${tsarCount}` : (tsarCanBuyMob ? 'BUY·3K' : `${tsarPct}%`);
    if (_hdrHudCache.mobTsarTxt !== tsarMobTxt) {
      _hdrHudCache.mobTsarTxt = tsarMobTxt;
      mobileTsarBadge.textContent = tsarMobTxt;
    }
    const tsarMobKey = `${tsarCount > 0}|${tsarCanBuyMob}|${tsarCount > 0 && hasActiveBossBomb}`;
    if (_hdrHudCache.tsarMobKey !== tsarMobKey) {
      _hdrHudCache.tsarMobKey = tsarMobKey;
      btnMobileTsar.style.display = 'flex';
      btnMobileTsar.classList.toggle('empty', tsarCount === 0);
      btnMobileTsar.classList.toggle('can-buy-bomb', tsarCanBuyMob);
      btnMobileTsar.classList.toggle('ready', tsarCount > 0);
      btnMobileTsar.classList.toggle('boss-bomb-alert', tsarCount > 0 && hasActiveBossBomb);
      btnMobileTsar.title = tsarCanBuyMob ? 'Buy +1 TSAR (−3,000 Scrap)' : 'Release Tsar Bomba (T)';
    }
    if (tsarChargeRailFill?.style) {
      const railPct = `${tsarCount > 0 ? 100 : Math.max(4, tsarPct)}%`;
      if (_hdrHudCache.mobTsarRail !== railPct) {
        _hdrHudCache.mobTsarRail = railPct;
        tsarChargeRailFill.style.height = railPct;
      }
    }
  }

  if (game.player) {
    const mode = game.player.laserTimer > 0 ? 'laser' : (game.player.weaponMode || 'bullet');
    if (btnMobileFire && _hdrHudCache.mobFireWep !== mode) {
      _hdrHudCache.mobFireWep = mode;
      if (btnMobileFire.dataset) btnMobileFire.dataset.weapon = mode;
      btnMobileFire.setAttribute?.('data-weapon', mode);
    }
  }

  const isAutoFireOn = Boolean(input.autoFire);
  if (_hdrHudCache.autoFireOn !== isAutoFireOn) {
    _hdrHudCache.autoFireOn = isAutoFireOn;
    if (btnMobileFire) {
      btnMobileFire.classList.toggle('hidden', isAutoFireOn);
      btnMobileFire.classList.toggle('autofire-on', isAutoFireOn);
      btnMobileFire.setAttribute?.('aria-hidden', String(isAutoFireOn));
    }
    if (mobileActionCluster) {
      mobileActionCluster.classList.toggle('autofire-hidden', isAutoFireOn);
    }
    if (btnMobileAutoFire) {
      btnMobileAutoFire.classList.toggle('active', isAutoFireOn);
      btnMobileAutoFire.setAttribute?.('aria-pressed', String(isAutoFireOn));
    }
    if (mobileAutoFireText) {
      mobileAutoFireText.textContent = isAutoFireOn ? 'AUTO' : 'MAN';
    }
  }
  if (btnMobileSpeedBoost) {
    const mode = game.gameMode;
    const speedLocked = mode === 'daily' || mode === 'boss_rush';
    const boostRem = Math.max(0, game.tacticalSpeedBoostTimer || 0);
    const boostCd = Math.max(0, game.tacticalSpeedCooldown || 0);
    const boostActive = !speedLocked && boostRem > 0;
    const boostRech = !speedLocked && !boostActive && boostCd > 0;
    const spdTxt = speedLocked
      ? 'LOCKED'
      : boostActive
        ? '1.35X'
        : boostRech
          ? `${Math.ceil(boostCd)}s`
          : '1.0X';
    const spdKey = `${speedLocked}|${boostActive}|${boostRech}|${spdTxt}`;
    if (_hdrHudCache.spdKey !== spdKey) {
      _hdrHudCache.spdKey = spdKey;
      btnMobileSpeedBoost.classList.toggle('is-locked', speedLocked);
      btnMobileSpeedBoost.classList.toggle('is-active', boostActive);
      btnMobileSpeedBoost.classList.toggle('is-recharging', boostRech);
      btnMobileSpeedBoost.setAttribute?.('aria-pressed', String(boostActive));
      btnMobileSpeedBoost.setAttribute?.('aria-disabled', String(speedLocked || boostRech));
      if (mobileSpeedText) {
        mobileSpeedText.textContent = spdTxt;
      }
    }
  }
  if (hdrMultPill && _hdrHudCache.multHidden !== true) {
    _hdrHudCache.multHidden = true;
    hdrMultPill.classList.add('hidden');
  }
  if (footerMultiFireBtn && game.player) {
    const dfT = Number(game.player.doubleFireTimer || 0);
    const has2x = dfT > 0;
    const isPlayingState = game.state === 'PLAYING' && !game.waveChoiceOffer;
    const rebuyCost = game.getMultiFireRebuyCost?.(game.waveManager?.wave || 1) || 500;
    const showRebuyChip = !has2x && isPlayingState;
    const showFtr2x = has2x || showRebuyChip;
    const ftr2xTxt = has2x ? `2X ${Math.ceil(dfT)}s` : `2X · ⬡${rebuyCost}`;
    const expiring = has2x && dfT <= 5.0;
    const canAffordRebuy = showRebuyChip && (Storage.getScrap?.() || 0) >= rebuyCost;
    const ftrKey = `${showFtr2x}|${has2x}|${expiring}|${canAffordRebuy}|${ftr2xTxt}`;
    if (_hdrHudCache.ftr2xKey !== ftrKey) {
      _hdrHudCache.ftr2xKey = ftrKey;
      footerMultiFireBtn.classList.toggle('hidden', !showFtr2x);
      footerMultiFireBtn.classList.toggle('is-2x', has2x);
      footerMultiFireBtn.classList.toggle('is-expiring', expiring);
      footerMultiFireBtn.classList.toggle('is-rebuy', showRebuyChip);
      footerMultiFireBtn.classList.toggle('is-affordable', canAffordRebuy);
      if (footerMultiFireLabel && showFtr2x) footerMultiFireLabel.textContent = ftr2xTxt;
    }
  }
  if (mobileDoubleFireBadge && _hdrHudCache.dbHidden !== true) {
    _hdrHudCache.dbHidden = true;
    mobileDoubleFireBadge.classList.add('hidden');
  }

  if (pendingWebReload && game.state !== 'PLAYING') {
    const queuedKey = pendingWebReload;
    pendingWebReload = '';
    triggerSafeWebReload(queuedKey);
  }
  const vp = getResponsiveViewport();
  // Guarantee virtual joystick & touch deck stay visible on touch PLAYING sessions
  const effectiveTouchVisible =
    (touchVisible || vp.isTouchCapable || vp.w <= 920) &&
    !input.gamepadConnected &&
    input.lastInputType !== 'keyboard' &&
    !(input.lastInputType === 'mouse' && vp.w > 920);
  if (game.state === 'PLAYING') {
    // Hard-close any open guide / settings / rotate modal on run start so none leak into PLAYING
    if (tutorialModalOpen) closeHowToPlay();
    if (domSettingsOpen) closeDomSettingsModal();
    portraitRotatePrompt?.classList?.add('hidden');
  }
  if (touchOverlay) {
    const btnSize = Storage.getTouchButtonSize?.() || 'M';
    if (_hdrHudCache.btnSize !== btnSize) {
      _hdrHudCache.btnSize = btnSize;
      if (touchOverlay.dataset) touchOverlay.dataset.btnSize = btnSize;
      touchOverlay.setAttribute?.('data-btn-size', btnSize);
    }
    const touchOff = Storage.getTouchOffset?.() || 'std';
    if (_hdrHudCache.touchOff !== touchOff) {
      _hdrHudCache.touchOff = touchOff;
      if (touchOverlay.dataset) touchOverlay.dataset.touchOffset = touchOff;
      touchOverlay.setAttribute?.('data-touch-offset', touchOff);
    }
    const curHand = Storage.getHandedness?.() || 'normal';
    const isCompactCtrl = Boolean(Storage.getCompactControls?.());
    const expHit = Boolean(Storage.getExpandedHitbox?.());
    const isOneThumb = Boolean(Storage.getOneThumbMode?.());
    const ctrlFlagsKey = `${curHand}|${isCompactCtrl}|${expHit}|${isOneThumb}`;
    if (_hdrHudCache.ctrlFlagsKey !== ctrlFlagsKey) {
      _hdrHudCache.ctrlFlagsKey = ctrlFlagsKey;
      touchOverlay.classList.toggle('controls-mirrored', curHand === 'mirrored');
      touchOverlay.classList.toggle('controls-compact', isCompactCtrl);
      touchOverlay.classList.toggle('expanded-hitbox', expHit);
      touchOverlay.classList.toggle('one-thumb-mode', isOneThumb);
    }
    if (btnMobileDash && leftControlDeck && !_hdrHudCache.dashBtnHidden) {
      _hdrHudCache.dashBtnHidden = true;
      btnMobileDash.classList.add('hidden');
    }
    const hasRealTouchFooter = Boolean(touchOverlay && touchOverlay.id === 'touchOverlay');
    const isActiveGameplay = game.state === 'PLAYING' && !game.waveChoiceOffer && !game.appUpdateModalOpen;
    const showUnifiedFooter = hasRealTouchFooter && isActiveGameplay;
    const showTouchPad = effectiveTouchVisible || touchCustomizerOpen;
    game._touchFooterActive = showUnifiedFooter;
    if (hasRealTouchFooter && touchWeaponSwitchBtn && game.player) {
      const wKey = game.player.laserTimer > 0 ? 'laser' : (game.player.weaponMode || 'bullet');
      const wTypeTags = { bullet: 'TYPE A', laser: 'TYPE B', shotgun: 'TYPE C', seeker: 'TYPE D' };
      const wNamesFtr = { bullet: 'BULLET', laser: 'LASER', shotgun: 'FLAK', seeker: 'SEEKER' };
      const pwrCodeFtr = String(Math.round((game.player.powerMultiplier || 1) * 100)).padStart(3, '0');
      const wLv = Math.min(5, Math.max(1, 1 + (game.player.spreadTier || 0) + (game.player.overdriveTier || 0)));
      const wTxt = wTypeTags[wKey] || 'TYPE A';
      const wDetTxt = `${pwrCodeFtr} / ${wNamesFtr[wKey] || 'BULLET'}`;
      if (touchWeaponSwitchLabel && _hdrHudCache.wTxt !== wTxt) {
        _hdrHudCache.wTxt = wTxt;
        touchWeaponSwitchLabel.textContent = wTxt;
      }
      if (footerWeaponDetail && _hdrHudCache.wDetTxt !== wDetTxt) {
        _hdrHudCache.wDetTxt = wDetTxt;
        footerWeaponDetail.textContent = wDetTxt;
      }
      const wLvPct = `${Math.round((wLv / 5) * 100)}%`;
      if (touchWeaponLvlFill?.style && _hdrHudCache.wLvPct !== wLvPct) {
        _hdrHudCache.wLvPct = wLvPct;
        touchWeaponLvlFill.style.width = wLvPct;
      }
      if (touchWeaponSwitchBtn.dataset && _hdrHudCache.wKey !== wKey) {
        _hdrHudCache.wKey = wKey;
        touchWeaponSwitchBtn.dataset.weapon = wKey;
      }
      const wSwapped = (game.weaponSwitchFlashTimer || 0) > 0;
      if (_hdrHudCache.wSwapped !== wSwapped) {
        _hdrHudCache.wSwapped = wSwapped;
        touchWeaponSwitchBtn.classList?.toggle('is-weapon-swapped', wSwapped);
        hdrWeaponTypeBtn?.classList?.toggle('is-weapon-swapped', wSwapped);
      }
    }
    const stickMode = Storage.getJoystickMode?.() || 'fixed';
    const touchOpStr = String(Storage.getTouchOpacity?.() ?? 1.0);
    const touchLay = Storage.getTouchLayout();
    const touchLayKey = `${vp.w}x${vp.h}|${stickMode}|${touchOpStr}|${touchLay?.stickDx ?? 0},${touchLay?.stickDy ?? 0},${touchLay?.stickScale ?? 1}|${touchLay?.clusterDx ?? 0},${touchLay?.clusterDy ?? 0},${touchLay?.clusterScale ?? 1}`;
    if (_hdrHudCache.touchLayKey !== touchLayKey) {
      _hdrHudCache.touchLayKey = touchLayKey;
      touchOverlay.classList.toggle('stick-floating', stickMode === 'floating');
      touchOverlay.style?.setProperty?.('--touch-opacity', touchOpStr);
      applyTouchLayoutToOverlay(touchOverlay, touchLay);
    }
    const showGhostGuide =
      showTouchPad &&
      game.state === 'PLAYING' &&
      !game.waveChoiceOffer &&
      (Storage.getCareerStats?.()?.totalRuns || 0) === 0 &&
      (game.shotsFiredThisRun || 0) === 0 &&
      (game.moveGestureHintTimer || 0) > 0;
    if (leftEdgeToggles && _hdrHudCache.edgeHidden !== true) {
      _hdrHudCache.edgeHidden = true;
      leftEdgeToggles.classList.add('hidden');
      leftEdgeToggles.setAttribute?.('aria-hidden', 'true');
    }
    if (domA11yDock) {
      const a11yMenuActive = game.state === 'TITLE' && !game.titleSubscreen && !game.titleModeSelectOpen && !game.titleQuickLoadoutOpen && !game.appUpdateModalOpen;
      if (_hdrHudCache.a11yMenuActive !== a11yMenuActive) {
        _hdrHudCache.a11yMenuActive = a11yMenuActive;
        domA11yDock.classList.toggle('hidden', !a11yMenuActive);
        domA11yDock.setAttribute?.('aria-hidden', String(!a11yMenuActive));
        if ('inert' in domA11yDock) domA11yDock.inert = !a11yMenuActive;
      }
    }
    const overlayStateKey = `${Boolean(game.cinematicDimActive)}|${Boolean(showGhostGuide)}|${!showTouchPad}|${!showUnifiedFooter && !touchCustomizerOpen}|${game.state !== 'PLAYING' && !touchCustomizerOpen}`;
    if (_hdrHudCache.overlayStateKey !== overlayStateKey) {
      _hdrHudCache.overlayStateKey = overlayStateKey;
      touchOverlay.classList.toggle('cinematic-dim', Boolean(game.cinematicDimActive));
      touchOverlay.classList.toggle('first-run-ghost', Boolean(showGhostGuide));
      touchOverlay.classList.toggle('controls-touch-off', !showTouchPad);
      touchOverlay.classList.toggle('is-playing-touch', game.state === 'PLAYING' && showTouchPad);
      touchOverlay.classList.toggle('hidden', !showUnifiedFooter && !touchCustomizerOpen);
      touchOverlay.classList.toggle('menu-inactive', game.state !== 'PLAYING' && !touchCustomizerOpen);
    }
  }
  if (virtualJoystick) {
    const showJoyHint = game.state === 'PLAYING' && (game.moveGestureHintTimer || 0) > 0 && !game.waveChoiceOffer;
    if (_hdrHudCache.showJoyHint !== showJoyHint) {
      _hdrHudCache.showJoyHint = showJoyHint;
      virtualJoystick.classList.toggle('gesture-hint-active', showJoyHint);
    }
  }

  if (typeof document !== 'undefined' && document.body?.classList) {
    const bodyRed = Boolean(Storage.getReducedMotion?.());
    const bodyLarge = Boolean(Storage.getLargeText?.());
    const bodyCompHud = Boolean(Storage.getCompactHud?.());
    const bodySimpleHud = Boolean(Storage.getSimpleHud?.());
    const bodyHc = Boolean(Storage.getHighContrastShots?.());
    const bodyCb = Storage.getColorblindMode?.() || 'off';
    const bodyMobFlight = game.state === 'PLAYING' && effectiveTouchVisible;
    const bodyStateKey = `${bodyRed}|${bodyLarge}|${bodyCompHud}|${bodySimpleHud}|${bodyHc}|${bodyCb}|${vp.tier}|${vp.isPortraitMobile}|${vp.isLandscapeMobile}|${vp.isLandscapeShort}|${bodyMobFlight}`;
    if (_hdrHudCache.bodyStateKey !== bodyStateKey) {
      _hdrHudCache.bodyStateKey = bodyStateKey;
      document.body.classList.toggle('reduced-motion', bodyRed);
      document.body.classList.toggle('large-text-ui', bodyLarge);
      document.body.classList.toggle('compact-hud-ui', bodyCompHud);
      document.body.classList.toggle('simple-hud-ui', bodySimpleHud);
      document.body.classList.toggle('high-contrast-ui', bodyHc);
      if (document.body.dataset) {
        document.body.dataset.colorblind = bodyCb;
        document.body.dataset.viewportTier = vp.tier;
      }
      document.body.classList.toggle('is-portrait-mobile', vp.isPortraitMobile);
      document.body.classList.toggle('is-landscape-mobile', vp.isLandscapeMobile);
      document.body.classList.toggle('is-landscape-short', vp.isLandscapeShort);
      document.body.classList.toggle('mobile-in-flight', bodyMobFlight);
    }
  }

  // F07: Pure HTML/CSS Tactical Pause Recovery Dock — shown only when Canvas/WebGL fallback is active so healthy Canvas Pause renders full-frame
  if (domPauseSheet) {
    const isCanvasFallback = Boolean(typeof document !== 'undefined' && document.body?.classList?.contains('canvas-fallback'));
    const showDomPause =
      isCanvasFallback &&
      game.state === 'PAUSED' &&
      !game.appUpdateModalOpen &&
      !tutorialModalOpen &&
      !domSettingsOpen &&
      !savePrivacyOpen &&
      !exitConfirmOpen &&
      !touchCustomizerOpen;
    if (_hdrHudCache.domPauseVis !== showDomPause) {
      _hdrHudCache.domPauseVis = showDomPause;
      domPauseSheet.classList.toggle('hidden', !showDomPause);
      domPauseSheet.setAttribute?.('aria-hidden', String(!showDomPause));
    }
    if (showDomPause) {
      const wNum = game.waveManager?.wave || 1;
      const scNum = Math.round(game.score || 0);
      const hiNum = Math.max(scNum, game.highScores?.[0]?.score || 0, Storage.getBestScore?.() || 0);
      const scrNum = Math.max(0, Math.round((Storage.getScrap?.() || 0) + (game.coinsEarnedThisRun || 0)));
      const metaLine = `PAUSED • W${String(wNum).padStart(2, '0')} • SCORE: ${formatCompactArcadeNumber(scNum)} • HI: ${formatCompactArcadeNumber(hiNum)} • SCRAP: ⬡${formatCompactArcadeNumber(scrNum)}`;
      if (domPauseMeta && _hdrHudCache.domPauseMeta !== metaLine) {
        _hdrHudCache.domPauseMeta = metaLine;
        domPauseMeta.textContent = metaLine;
      }
      const afOn = Boolean(input.autoFire);
      if (btnDomPauseAutoFire) {
        const afTxt = afOn ? 'AUTO: ON' : 'AUTO: OFF';
        if (_hdrHudCache.domPauseAf !== afTxt) {
          _hdrHudCache.domPauseAf = afTxt;
          btnDomPauseAutoFire.textContent = afTxt;
          btnDomPauseAutoFire.classList.toggle('is-active', afOn);
          btnDomPauseAutoFire.setAttribute?.('aria-pressed', String(afOn));
        }
      }
      if (btnDomPauseSpeed) {
        const sRem = Math.max(0, game.tacticalSpeedBoostTimer || 0);
        const sCd = Math.max(0, game.tacticalSpeedCooldown || 0);
        const sTxt = sRem > 0
          ? `SPEED: 1.35X (${Math.ceil(sRem)}s)`
          : sCd > 0
            ? `SPEED: CD ${Math.ceil(sCd)}s`
            : game._pendingSpeedBoostArm
              ? 'SPEED: ARMED'
              : 'SPEED: 1.0X';
        if (_hdrHudCache.domPauseSpd !== sTxt) {
          _hdrHudCache.domPauseSpd = sTxt;
          btnDomPauseSpeed.textContent = sTxt;
          btnDomPauseSpeed.classList.toggle('is-active', sRem > 0 || Boolean(game._pendingSpeedBoostArm));
        }
      }
      if (btnDomPauseSound) {
        const soundOn = !sound.muted;
        const sndTxt = soundOn ? 'SOUND: ON' : 'SOUND: OFF';
        if (_hdrHudCache.domPauseSnd !== sndTxt) {
          _hdrHudCache.domPauseSnd = sndTxt;
          btnDomPauseSound.textContent = sndTxt;
          btnDomPauseSound.classList.toggle('is-active', soundOn);
          btnDomPauseSound.setAttribute?.('aria-pressed', String(soundOn));
        }
      }
      if (btnDomPauseRestart) {
        const confR = (game._restartConfirmUntil || 0) > Date.now();
        const rTxt = confR ? 'CONFIRM RESTART' : '↻ RESTART';
        if (_hdrHudCache.domPauseRst !== rTxt) {
          _hdrHudCache.domPauseRst = rTxt;
          btnDomPauseRestart.textContent = rTxt;
        }
      }
      if (domPauseResupplyRow && game.player) {
        const atom0 = (game.player.nukeCount || 0) === 0;
        const tsar0 = (game.player.tsarBombaCount || 0) === 0;
        const canBuyAtomDom = atom0 && Boolean(game.canBuyAtom?.());
        const canBuyTsarDom = tsar0 && Boolean(game.canBuyTsar?.());
        domPauseResupplyRow.classList.toggle('hidden', !atom0 && !tsar0);
        if (btnDomBuyAtom) {
          btnDomBuyAtom.classList.toggle('hidden', !atom0);
          btnDomBuyAtom.classList.toggle('can-buy', canBuyAtomDom);
          btnDomBuyAtom.disabled = !canBuyAtomDom;
          btnDomBuyAtom.textContent = canBuyAtomDom ? 'ATOM BUY 2000' : 'ATOM NEED 2000';
        }
        if (btnDomBuyTsar) {
          btnDomBuyTsar.classList.toggle('hidden', !tsar0);
          btnDomBuyTsar.classList.toggle('can-buy', canBuyTsarDom);
          btnDomBuyTsar.disabled = !canBuyTsarDom;
          btnDomBuyTsar.textContent = canBuyTsarDom ? 'TSAR BUY 3000' : 'TSAR NEED 3000';
        }
      }
      if (domBombConfirmBox) {
        const pendB = game._pendingBombBuy;
        const showConfB = pendB === 'atom' || pendB === 'tsar';
        domBombConfirmBox.classList.toggle('hidden', !showConfB);
        if (showConfB) {
          const isTsarB = pendB === 'tsar';
          const costB = isTsarB ? 3000 : 2000;
          if (domBombConfirmTitle) domBombConfirmTitle.textContent = isTsarB ? 'RESUPPLY TSAR' : 'RESUPPLY ATOM';
          if (domBombConfirmBody) domBombConfirmBody.textContent = isTsarB ? `Spend ${costB} scrap for 1 TSAR Bomba?` : `Spend ${costB} scrap for 1 ATOM charge?`;
          if (domBombConfirmBal) domBombConfirmBal.textContent = `You have: ${Math.max(0, Math.round(Storage.getScrap?.() || 0)).toLocaleString()} scrap`;
        }
      }
      if (typeof domPauseSheet.getBoundingClientRect === 'function') {
        const dpRect = domPauseSheet.getBoundingClientRect();
        game._domPauseHeight = dpRect && dpRect.height > 0 ? Math.ceil(dpRect.height) + 12 : 108;
      } else {
        game._domPauseHeight = 108;
      }
    } else {
      game._domPauseHeight = 0;
    }
  }

  if (btnPause && _hdrHudCache.pauseBtnState !== game.state) {
    _hdrHudCache.pauseBtnState = game.state;
    if (game.state === 'PAUSED') {
      btnPause.title = 'Resume Game (P / Esc)';
      btnPause.setAttribute('aria-label', 'Resume Game');
      btnPause.classList.add('active', 'is-paused');
      btnPause.disabled = false;
    } else if (game.state === 'PLAYING') {
      btnPause.title = 'Pause Game (P / Esc)';
      btnPause.setAttribute('aria-label', 'Pause Game');
      btnPause.classList.remove('active', 'is-paused');
      btnPause.disabled = false;
    } else {
      btnPause.title = 'Pause Game (P / Esc)';
      btnPause.setAttribute('aria-label', 'Pause Game');
      btnPause.classList.remove('active', 'is-paused');
      btnPause.disabled = true;
    }
  }

  // Sync CRT Cabinet Overlay preset (automatically suppressed when Reduced Motion is active — L4)
  const crtMode = Storage.getReducedMotion?.() ? 'off' : (Storage.getCrtMode?.() || 'off');
  if (crtOverlay && _hdrHudCache.crtMode !== crtMode) {
    _hdrHudCache.crtMode = crtMode;
    crtOverlay.classList.toggle('is-scanlines', crtMode === 'scanlines');
    crtOverlay.classList.toggle('is-cabinet', crtMode === 'cabinet');
  }

  // Sync Futuristic Swept-Wing Gameplay Header ONLY during active gameplay (hidden on Menu, Pause, Draft, Hangar, Game Over)
  const hasRealDomHeader = Boolean(gameplayHeader && gameplayHeader.id === 'gameplayHeader');
  const isGameplayHudVisible = hasRealDomHeader && game.state === 'PLAYING' && !game.waveChoiceOffer && !game.appUpdateModalOpen;
  const isCompactHudActive = Boolean(isGameplayHudVisible && game.hudCompactState === 'COMPACT');
  const isLowLifeHud = Boolean(isGameplayHudVisible && game.hudLowLifeKeepVisible);
  const isShieldBreakHud = Boolean(isGameplayHudVisible && (game.shieldBreakFlashTimer || 0) > 0);
  if (hasRealDomHeader) {
    let layoutChanged = false;
    if (_hdrHudCache.visible !== isGameplayHudVisible) {
      _hdrHudCache.visible = isGameplayHudVisible;
      gameplayHeader.classList.toggle('is-playing-mode', isGameplayHudVisible);
      gameplayHeader.classList.toggle('is-menu-mode', !isGameplayHudVisible);
      syncWebWakeLock(isGameplayHudVisible);
      layoutChanged = true;
    }
    const isPausedHdr = game.state === 'PAUSED';
    if (_hdrHudCache.pausedHdr !== isPausedHdr) {
      _hdrHudCache.pausedHdr = isPausedHdr;
      gameplayHeader.classList.toggle('is-paused-mode', isPausedHdr);
    }
    if (_hdrHudCache.compactHud !== isCompactHudActive) {
      _hdrHudCache.compactHud = isCompactHudActive;
      gameplayHeader.classList.toggle('is-compact-hud', isCompactHudActive);
      if (btnHudExpand) {
        btnHudExpand.setAttribute('aria-expanded', String(!isCompactHudActive));
      }
      layoutChanged = true;
    }
    if (_hdrHudCache.lowLifeHud !== isLowLifeHud) {
      _hdrHudCache.lowLifeHud = isLowLifeHud;
      gameplayHeader.classList.toggle('is-low-life-hud', isLowLifeHud);
    }
    if (_hdrHudCache.shieldBreak !== isShieldBreakHud) {
      _hdrHudCache.shieldBreak = isShieldBreakHud;
      gameplayHeader.classList.toggle('is-shield-break', isShieldBreakHud);
    }
    game._domHudActive = isGameplayHudVisible;
    if (isGameplayHudVisible && (layoutChanged || _hdrHudCache.needHdrMeasure || !game._domHeaderHeight)) {
      _hdrHudCache.needHdrMeasure = false;
      const row1El = typeof gameplayHeader.querySelector === 'function'
        ? gameplayHeader.querySelector('.gh-row1-frame')
        : null;
      if (row1El && typeof row1El.getBoundingClientRect === 'function') {
        const r1Rect = row1El.getBoundingClientRect();
        if (r1Rect && r1Rect.bottom > 0) {
          game._domHeaderRow1Height = Math.ceil(r1Rect.bottom);
          touchOverlay?.style?.setProperty?.('--hud-row1-bottom', `${game._domHeaderRow1Height}px`);
        }
      }
      if (typeof gameplayHeader.getBoundingClientRect === 'function') {
        const hdrRect = gameplayHeader.getBoundingClientRect();
        if (hdrRect && hdrRect.bottom > 0) {
          game._domHeaderHeight = Math.ceil(hdrRect.bottom);
        }
      }
    }
  } else {
    game._domHudActive = false;
    if (hdrAlertBanner && _hdrHudCache.alertKey !== 'false|') {
      _hdrHudCache.alertKey = 'false|';
      hdrAlertBanner.classList.add('hidden');
    }
  }

  if (isGameplayHudVisible && gameplayHeader && game.player) {
    const p = game.player;
    const wm = game.waveManager;
    const curWave = wm?.wave || game.campaignLevel || 1;
    const curScore = Math.max(0, Math.round(game.displayScore ?? game.score ?? 0));
    const bestScore = Math.max(Math.round(game.score || 0), curScore, game.highScores?.[0]?.score || 0, Storage.getBestScore?.() || 0);
    const isNewRecordPill = Boolean((game.newRecordFlashTimer || 0) > 0 || game._newRecordAnnounced);
    if (hdrBestPill?.classList && _hdrHudCache.newRecordPill !== isNewRecordPill) {
      _hdrHudCache.newRecordPill = isNewRecordPill;
      hdrBestPill.classList.toggle('is-new-record', isNewRecordPill);
    }
    const setTxt = (key, el, val) => {
      if (el && _hdrHudCache[key] !== val) {
        _hdrHudCache[key] = val;
        el.textContent = val;
      }
    };
    const setWidth = (key, el, pct) => {
      const w = `${Math.max(0, Math.min(100, pct)).toFixed(1)}%`;
      if (el?.style && _hdrHudCache[key] !== w) {
        _hdrHudCache[key] = w;
        el.style.width = w;
      }
    };

    setTxt('score', hdrScoreVal, formatCompactArcadeNumber(curScore));
    const isFirstLaunchGoal = (Storage.getCareerStats?.()?.totalRuns || 0) === 0 && bestScore === 0;
    const hdrBestTagEl = hdrBestPill?.querySelector?.('.gh-best-tag');
    if (hdrBestTagEl) {
      setTxt('bestTag', hdrBestTagEl, isFirstLaunchGoal ? 'TARGET:' : 'HI-SCORE:');
    }
    setTxt('best', hdrBestVal, isFirstLaunchGoal ? '5,000' : formatCompactArcadeNumber(bestScore));
    const comboVal = Math.max(1, game.combo || 1);
    const comboActive = comboVal > 1 && (game.comboTimer || 0) > 0;
    const comboStr = comboActive ? `x${comboVal} COMBO` : 'READY';
    setTxt('combo', hdrComboBadge, comboStr);
    if (hdrComboBadge?.classList && _hdrHudCache.comboAct !== comboActive) {
      _hdrHudCache.comboAct = comboActive;
      _hdrHudCache.needHdrMeasure = true;
      hdrComboBadge.classList.toggle('is-active', comboActive);
    }

    const modeTag = game.isPracticeMode
      ? 'PRACTICE •'
      : game.gameMode === 'campaign'
        ? 'SECTOR'
        : `${String(game.gameMode || 'ENDLESS').toUpperCase().replace('_', ' ')} •`;
    const waveStr = `W${String(curWave).padStart(2, '0')}`;
    const sectorStr = game.gameMode === 'campaign'
      ? (vp.w <= 480 ? waveStr : `S${Math.ceil(curWave / 10)} • ${waveStr}`)
      : (vp.w > 768 && game.gameMode === 'endless' ? `ENDLESS ${waveStr}` : waveStr);
    const waveProg = wm?.getWaveProgress ? wm.getWaveProgress(game.enemies?.length || 0, game.boss || null) : 0;
    const isBoss = Boolean(wm?.isBossWave || game.boss);
    const waveSub = isBoss ? `${waveStr} • BOSS` : '';
    setTxt('modeTag', hdrModeTag, modeTag);
    setTxt('sectorVal', hdrSectorVal, sectorStr);
    setTxt('waveVal', hdrWaveVal, waveSub);
    setWidth('waveFill', hdrWaveFill, waveProg * 100);
    if (hdrAlertBanner && hdrAlertText) {
      const wc = game.wingmanComms;
      const hasWc = Boolean(wc && (wc.timer || 0) > 0 && wc.text);
      const alertStr = hasActiveBossBomb
        ? 'BOSS BOMB INBOUND — FIRE ATOM TO INTERCEPT!'
        : (hasWc ? String(wc.text) : '');
      const showAlert = Boolean(alertStr);
      const alertKey = `${showAlert}|${alertStr}`;
      if (_hdrHudCache.alertKey !== alertKey) {
        _hdrHudCache.alertKey = alertKey;
        hdrAlertBanner.classList.toggle('hidden', !showAlert);
        if (showAlert) hdrAlertText.textContent = alertStr;
        _hdrHudCache.needHdrMeasure = true;
      }
    }
    const waveAccentCol = isBoss ? '#ff385c' : (wm?.identity?.accentColor || '#38f2ff');
    if (gameplayHeader?.style && _hdrHudCache.waveAccent !== waveAccentCol) {
      _hdrHudCache.waveAccent = waveAccentCol;
      gameplayHeader.style.setProperty('--wave-accent', waveAccentCol);
    }
    const isBreatherWave = Boolean(wm?.isBreatherWave && !isBoss);
    const isClimaxActive = Boolean(wm?.activeClimaxEvent && (wm.activeClimaxEvent.timer || 0) > 0 && !isBoss);
    if (hdrWaveFill?.classList) {
      if (_hdrHudCache.isBreather !== isBreatherWave) {
        _hdrHudCache.isBreather = isBreatherWave;
        hdrWaveFill.classList.toggle('is-breather', isBreatherWave);
      }
      if (_hdrHudCache.isClimax !== isClimaxActive) {
        _hdrHudCache.isClimax = isClimaxActive;
        hdrWaveFill.classList.toggle('is-climax', isClimaxActive);
      }
    }
    if (_hdrHudCache.bossWave !== isBoss) {
      _hdrHudCache.bossWave = isBoss;
      _hdrHudCache.needHdrMeasure = true;
      hdrSectorBox?.classList?.toggle('is-boss-wave', isBoss);
      gameplayHeader?.classList?.toggle('is-boss-wave', isBoss);
      touchOverlay?.classList?.toggle('is-boss-wave', isBoss);
    }

    const totalCredits = Math.max(0, Math.round((Storage.getScrap?.() || 0) + (game.coinsEarnedThisRun || 0)));
    const creditsFormatted = formatCompactArcadeNumber(totalCredits);
    setTxt('credits', hdrCreditsVal, creditsFormatted);
    setWidth('ftrLvl', ftrLevelFill, waveProg * 100);
    setTxt('ftrScrap', ftrScrapVal, creditsFormatted);

    const wInfoHdr = getWeaponDisplayInfo(p.weaponMode, p.laserTimer > 0);
    const wKeyHdr = wInfoHdr.key;
    const pwrCode = String(Math.round((p.powerMultiplier || 1) * 100)).padStart(3, '0');
    setTxt('wAmt', hdrWeaponAmt, `${pwrCode} / ${wInfoHdr.short}`);
    setTxt('wType', hdrWeaponTypeTag, wInfoHdr.code);
    if (hdrWeaponTypeBtn) {
      hdrWeaponTypeBtn.title = `${wInfoHdr.code} — ${wInfoHdr.name} (Tap to switch weapon)`;
    }
    if (hdrWeaponTypeBtn?.dataset && _hdrHudCache.hdrWKey !== wKeyHdr) {
      _hdrHudCache.hdrWKey = wKeyHdr;
      hdrWeaponTypeBtn.dataset.weapon = wKeyHdr;
    }

    const hpPct = Math.max(0, Math.min(100, Math.ceil((p.hp / Math.max(1, p.maxHp || 100)) * 100)));
    const reservePct = 0; // Hard HP cap at 100% — no reserve overflow displayed
    const showAbsHp = Boolean(Storage.getShowAbsoluteHp?.() || (game.tempAbsHpTimer || 0) > 0);
    const hpText = showAbsHp
      ? `${Math.min(Math.round(p.maxHp || 100), Math.ceil(p.hp || 0))}/${Math.round(p.maxHp || 100)}`
      : `${hpPct}%`;
    const hpBonusText = '';
    const hdrHealthBonusEl = typeof document !== 'undefined' ? document.getElementById('hdrHealthBonus') : null;
    const isLowHp = hpPct < 40;
    const isHullReinf = (game.hullReinforceFlashTimer || 0) > 0;
    setWidth('hpFill', hdrHealthFill, hpPct);
    setWidth('hpGhost', hdrHealthGhost, hpPct);
    setWidth('resFill', hdrReserveFill, reservePct);
    setTxt('hpPct', hdrHealthPct, hpText);
    setTxt('hpBonus', hdrHealthBonusEl, hpBonusText);
    if (hdrHealthBox?.classList) {
      if (_hdrHudCache.lowHp !== isLowHp) {
        _hdrHudCache.lowHp = isLowHp;
        hdrHealthBox.classList.toggle('is-low-hp', isLowHp);
      }
      if (_hdrHudCache.hullReinf !== isHullReinf) {
        _hdrHudCache.hullReinf = isHullReinf;
        hdrHealthBox.classList.toggle('is-hull-reinforced', isHullReinf);
      }
    }

    const dMax = Math.max(1, p.dashMaxCharges || 3);
    const dCur = Math.max(0, Math.min(dMax, p.dashCharges ?? dMax));
    const shieldRecharging = dCur < dMax;
    const shieldBroken = (game.shieldBreakFlashTimer || 0) > 0;
    const shieldPct = Math.round(((dCur + (shieldRecharging ? (1 - Math.max(0, Math.min(1, (p.dashCooldown || 0) / Math.max(0.5, p.dashCooldownMax || 1.8)))) : 0)) / dMax) * 100);
    setWidth('shFill', hdrShieldFill, shieldPct);
    setTxt('shPct', hdrShieldPct, `${dCur}/${dMax}`);
    if (hdrShieldBox?.classList) {
      if (_hdrHudCache.shRech !== shieldRecharging) {
        _hdrHudCache.shRech = shieldRecharging;
        hdrShieldBox.classList.toggle('is-recharging', shieldRecharging);
      }
      if (_hdrHudCache.shBrk !== shieldBroken) {
        _hdrHudCache.shBrk = shieldBroken;
        hdrShieldBox.classList.toggle('is-shield-broken', shieldBroken);
      }
    }

    const setRing = (key, el, pct) => {
      if (!el?.style) return;
      const circ = 65.97;
      const clamped = Math.max(0, Math.min(100, pct));
      const offset = (circ * (1 - clamped / 100)).toFixed(2);
      if (_hdrHudCache[key] !== offset) {
        _hdrHudCache[key] = offset;
        el.style.strokeDashoffset = offset;
      }
    };
    const dashRechPct = dCur >= dMax
      ? 100
      : (1 - Math.max(0, Math.min(1, (p.dashCooldown || 0) / Math.max(0.5, p.dashCooldownMax || 1.8)))) * 100;
    const dashCdRem = Math.max(0, p.dashCooldown || 0);
    const dashLbl = dCur > 0 ? `x${dCur}` : `${Math.max(1, Math.ceil(dashCdRem))}s`;
    setTxt('dashCnt', hdrDashCount, dashLbl);
    setWidth('dashFill', hdrDashFill, dCur > 0 ? 100 : dashRechPct);
    setRing('dashRing', hdrDashRing, dCur > 0 ? (dCur >= dMax ? 100 : Math.max(25, dashRechPct)) : dashRechPct);
    if (hdrDashBtn?.classList) {
      hdrDashBtn.classList.toggle('is-ready', dCur > 0);
      hdrDashBtn.classList.toggle('is-empty', dCur === 0);
      hdrDashBtn.classList.toggle('is-empty-locked', (game.dashEmptyFlashTimer || 0) > 0);
    }

    const atomCnt = p.nukeCount || 0;
    const atomCd = p.atomCooldown || 0;
    const cdMax = Math.max(3.5, 5.5 * (1 - Math.min(0.6, p.atomCooldownReduction || 0)));
    const atomReady = atomCnt > 0 && atomCd <= 0;
    const atomCycle = p.getAtomCooldown?.(curWave) || 24;
    const atomProg = atomCnt > 0
      ? (atomReady ? 100 : (1 - Math.max(0, Math.min(1, atomCd / cdMax))) * 100)
      : (curWave >= 5 ? Math.max(0, Math.min(100, ((p.atomRegenTimer || 0) / Math.max(1, atomCycle)) * 100)) : 0);
    const atomSafeHdr = Boolean(atomReady && hasActiveBossBomb);
    const atomCanBuyHdr = atomCnt === 0 && Boolean(game.canBuyAtom?.());
    const atomLbl = atomCnt > 0
      ? (atomReady ? (atomSafeHdr ? 'SAFE' : `x${atomCnt}`) : `${Math.max(1, Math.ceil(atomCd))}s`)
      : (atomCanBuyHdr ? 'BUY·2K' : (curWave >= 5 ? `${Math.round(atomProg)}%` : 'x0'));
    setTxt('atomCnt', hdrAtomCount, atomLbl);
    setWidth('atomFill', hdrAtomFill, atomProg);
    setRing('atomRing', hdrAtomRing, atomProg);
    const atomRecommendedHdr = Boolean(
      atomReady && (hasActiveBossBomb || game.atomTutorialActive || game.boss || (game.enemies?.length || 0) >= 5 || (p.hp / Math.max(1, p.maxHp || 100)) < 0.45)
    );
    if (hdrAtomBtn?.classList) {
      hdrAtomBtn.classList.toggle('is-ready', atomReady);
      hdrAtomBtn.classList.toggle('is-empty', atomCnt === 0);
      hdrAtomBtn.classList.toggle('can-buy-bomb', atomCanBuyHdr);
      hdrAtomBtn.classList.toggle('is-empty-locked', (game.atomEmptyFlashTimer || 0) > 0);
      hdrAtomBtn.classList.toggle('is-urgent', atomCnt === 1 && !hasActiveBossBomb);
      hdrAtomBtn.classList.toggle('is-recommended', atomRecommendedHdr);
      hdrAtomBtn.classList.toggle('is-boss-alert', atomSafeHdr);
      hdrAtomBtn.classList.toggle('atom-safe-counter', atomSafeHdr);
      hdrAtomBtn.title = atomCanBuyHdr ? 'Buy +1 ATOM (−2,000 Scrap)' : 'Launch ATOM (Space)';
    }

    const pulseChargeBadge = (el, type) => {
      if (!el?.classList) return;
      el.classList.remove('is-spent-pulse', 'is-ready-pulse');
      el.classList.add(type === 'ready' ? 'is-ready-pulse' : 'is-spent-pulse');
      if (typeof setTimeout === 'function') {
        setTimeout(() => el.classList?.remove('is-spent-pulse', 'is-ready-pulse'), 460);
      }
    };
    if (typeof _hdrHudCache.prevAtomCnt === 'number' && _hdrHudCache.prevAtomCnt !== atomCnt) {
      const pType = atomCnt < _hdrHudCache.prevAtomCnt ? 'spent' : 'ready';
      pulseChargeBadge(hdrAtomBtn, pType);
      pulseChargeBadge(btnMobileAtom, pType);
    }
    _hdrHudCache.prevAtomCnt = atomCnt;

    const tsarCnt = p.tsarBombaCount || 0;
    const tsarCanBuyHdr = tsarCnt === 0 && Boolean(game.canBuyTsar?.());
    const tsarTarget = p.getTsarChargeTarget?.(curWave) || 100;
    const tsarKills = Math.max(0, Math.min(tsarTarget - 1, game.tsarChargeKills || 0));
    const tsarPct = tsarCnt > 0 ? 100 : Math.min(99, Math.round((tsarKills / Math.max(1, tsarTarget)) * 100));
    setTxt('tsarCnt', hdrTsarCount, tsarCnt > 0 ? `x${tsarCnt}` : (tsarCanBuyHdr ? 'BUY·3K' : `${tsarPct}%`));
    setWidth('tsarFill', hdrTsarFill, tsarPct);
    setRing('tsarRing', hdrTsarRing, tsarPct);
    if (hdrTsarBtn?.classList) {
      hdrTsarBtn.classList.toggle('is-ready', tsarCnt > 0);
      hdrTsarBtn.classList.toggle('is-empty', tsarCnt === 0);
      hdrTsarBtn.classList.toggle('can-buy-bomb', tsarCanBuyHdr);
      hdrTsarBtn.classList.toggle('is-empty-locked', (game.tsarEmptyFlashTimer || 0) > 0);
      hdrTsarBtn.classList.toggle('is-boss-alert', tsarCnt > 0 && hasActiveBossBomb);
      hdrTsarBtn.title = tsarCanBuyHdr ? 'Buy +1 TSAR (−3,000 Scrap)' : 'Launch Tsar Bomba (T)';
    }
    if (typeof _hdrHudCache.prevTsarCnt === 'number' && _hdrHudCache.prevTsarCnt !== tsarCnt) {
      const tType = tsarCnt < _hdrHudCache.prevTsarCnt ? 'spent' : 'ready';
      pulseChargeBadge(hdrTsarBtn, tType);
      pulseChargeBadge(btnMobileTsar, tType);
    }
    _hdrHudCache.prevTsarCnt = tsarCnt;
  }
}

// Register HUD expand & hold-inspect listeners ONCE at boot (outside syncHudUI to prevent listener leaks!)
if (btnHudExpand) {
  let lastExpandTapAt = 0;
  const triggerHudExpand = (e) => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastExpandTapAt < 220) return;
    lastExpandTapAt = now;
    e?.preventDefault?.();
    e?.stopPropagation?.();
    input.notifyUiTap?.();
    game?.expandHudTemporarily?.(3.0);
    btnHudExpand.blur();
  };
  btnHudExpand.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse') triggerHudExpand(e);
  });
  btnHudExpand.addEventListener('click', triggerHudExpand);
}

if (hdrHealthBox) {
  let hpHoldTimer = null;
  const clearHpHold = () => {
    if (hpHoldTimer !== null) {
      clearTimeout(hpHoldTimer);
      hpHoldTimer = null;
    }
  };
  hdrHealthBox.addEventListener('pointerdown', () => {
    if (game?.state !== 'PLAYING') return;
    clearHpHold();
    hpHoldTimer = setTimeout(() => {
      hpHoldTimer = null;
      if (game) game.tempAbsHpTimer = 3.5;
      syncHudUI();
    }, 360);
  });
  hdrHealthBox.addEventListener('pointerup', clearHpHold);
  hdrHealthBox.addEventListener('pointercancel', clearHpHold);
  hdrHealthBox.addEventListener('pointerleave', clearHpHold);
}

if (gameplayHeader) {
  let hdrHoldTimer = null;
  const clearHdrHold = () => {
    if (hdrHoldTimer !== null) {
      clearTimeout(hdrHoldTimer);
      hdrHoldTimer = null;
    }
  };
  gameplayHeader.addEventListener('pointerdown', (e) => {
    if (game?.state !== 'PLAYING' || game.hudCompactState !== 'COMPACT') return;
    if (e.target?.closest?.('button')) return;
    clearHdrHold();
    hdrHoldTimer = setTimeout(() => {
      hdrHoldTimer = null;
      game?.expandHudTemporarily?.(3.0);
    }, 400);
  });
  gameplayHeader.addEventListener('pointerup', clearHdrHold);
  gameplayHeader.addEventListener('pointercancel', clearHdrHold);
  gameplayHeader.addEventListener('pointerleave', clearHdrHold);
}

let deferredPwaPrompt = null;

const triggerPwaInstall = () => {
  Storage.dismissInstallBannerDays?.(14);
  if (game) game.pwaInstallBannerDismissed = true;
  if (!deferredPwaPrompt) return;
  try {
    deferredPwaPrompt.prompt();
    deferredPwaPrompt.userChoice?.then?.(() => {
      deferredPwaPrompt = null;
      if (game) game.pwaInstallAvailable = false;
    }).catch?.(() => { });
  } catch (_) { }
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault?.();
    deferredPwaPrompt = e;
    Storage.bumpInstallSession?.();
    if (game) game.pwaInstallAvailable = true;
  });
  window.addEventListener('appinstalled', () => {
    deferredPwaPrompt = null;
    if (game) {
      game.pwaInstallAvailable = false;
      game.showToast?.('📲 SOLDIER OF GALAXY INSTALLED!', '#42ff9e', 2.4);
    }
  });
}

let swProgressTimerId = null;

const triggerAppUpdate = (fallbackUrl = '') => {
  if (
    manifestUpdateInfo?.updateType === 'ota' &&
    typeof window !== 'undefined' &&
    window.__AETHER_NATIVE__?.triggerOtaUpdate
  ) {
    try {
      window.__AETHER_NATIVE__.triggerOtaUpdate(
        String(manifestUpdateInfo.otaUrl || ''),
        Number(manifestUpdateInfo.webVersionCode || manifestUpdateInfo.versionCode || 0),
        String(manifestUpdateInfo.otaMirrorUrl || '')
      );
      return;
    } catch (_) {
      nativeUpdateStage = 'available';
      notifyUpdateState({ progress: 0, bytesLoaded: 0, bytesTotal: 0 });
      game?.showToast?.('⚠ LIVE UPDATE FAILED — RETRY LATER', '#ff6b6b', 2.4);
      return;
    }
  }
  const resolvedUrl = String(fallbackUrl || manifestUpdateInfo?.apkUrl || '');
  if (typeof window !== 'undefined' && window.__AETHER_NATIVE__?.triggerAppUpdate) {
    try {
      window.__AETHER_NATIVE__.triggerAppUpdate(resolvedUrl, Boolean(manifestUpdateInfo?.mandatory));
      return;
    } catch (_) {
      nativeUpdateStage = 'available';
      notifyUpdateState({ progress: 0, bytesLoaded: 0, bytesTotal: 0 });
      game?.showToast?.('⚠ UPDATE FAILED — RETRY LATER', '#ff6b6b', 2.4);
      return;
    }
  }
  if (typeof window !== 'undefined' && isNativeAppPlatform() && resolvedUrl && window.open) {
    window.open(resolvedUrl, '_blank');
  }
};

if (typeof window !== 'undefined') {
  window.__AETHER_UPDATE_EVENT__ = (status, detail = '', meta = {}) => {
    if (status === 'available' || status === 'downloaded' || status === 'downloading') {
      nativeUpdateReady = true;
      nativeUpdateStage = status === 'downloaded' ? 'downloaded' : status === 'downloading' ? 'downloading' : 'available';

      let progress;
      const bytesLoaded = typeof meta?.bytesLoaded === 'number' ? meta.bytesLoaded : undefined;
      const bytesTotal = typeof meta?.bytesTotal === 'number' ? meta.bytesTotal : undefined;

      if (status === 'downloading') {
        const trimmed = String(detail ?? '').trim().replace(/%$/, '');
        const n = trimmed !== '' ? Number(trimmed) : NaN;
        if (Number.isFinite(n)) {
          progress = n > 1 ? n / 100 : n;
          nativeUpdateDetail = manifestUpdateInfo?.versionName || '';
        } else {
          nativeUpdateDetail = String(detail || manifestUpdateInfo?.versionName || 'DOWNLOADING...');
        }
        if (typeof meta?.progress === 'number' && Number.isFinite(meta.progress)) {
          progress = meta.progress > 1 ? meta.progress / 100 : meta.progress;
        }
      } else if (status === 'downloaded') {
        progress = 1;
        nativeUpdateDetail = manifestUpdateInfo?.versionName || '';
      } else {
        nativeUpdateDetail = String(detail || manifestUpdateInfo?.versionName || '');
      }

      notifyUpdateState({ progress, bytesLoaded, bytesTotal });
    } else if (status === 'failed' || status === 'canceled' || status === 'cancelled') {
      if (swProgressTimerId !== null) {
        clearTimeout(swProgressTimerId);
        swProgressTimerId = null;
      }
      nativeUpdateReady = true;
      nativeUpdateStage = 'available';
      nativeUpdateDetail = manifestUpdateInfo?.versionName || '';
      notifyUpdateState({ progress: 0, bytesLoaded: 0, bytesTotal: 0 });
      game?.showToast?.('⚠ UPDATE INTERRUPTED — TAP TO RETRY', '#ffaa44', 2.4);
    } else if (status === 'installed') {
      if (swProgressTimerId !== null) {
        clearTimeout(swProgressTimerId);
        swProgressTimerId = null;
      }
      nativeUpdateReady = false;
      nativeUpdateStage = 'idle';
      nativeUpdateDetail = '';
      manifestUpdateInfo = null;
      notifyUpdateState({ progress: 0, bytesLoaded: 0, bytesTotal: 0 });
    }
  };
  window.addEventListener?.('aetherAppForeground', () => {
    if (!isNativeAppPlatform()) return;
    if (manifestUpdateInfo) {
      if (game && game.state !== 'PLAYING' && !game.appUpdateModalOpen) {
        game.checkPendingAppUpdateModal?.();
      }
      return;
    }
    try {
      window.__AETHER_NATIVE__?.checkForAppUpdate?.();
    } catch (_) { }
    checkServerVersionManifest(false);
  });
  let lastVisibilityCheckMs = 0;
  if (typeof document !== 'undefined') {
    document.addEventListener?.('visibilitychange', () => {
      if (document.hidden || !isNativeAppPlatform()) return;
      if (manifestUpdateInfo) {
        if (game && game.state !== 'PLAYING' && !game.appUpdateModalOpen) {
          game.checkPendingAppUpdateModal?.();
        }
        return;
      }
      const now = Date.now();
      if (now - lastVisibilityCheckMs < 45_000) return;
      lastVisibilityCheckMs = now;
      checkServerVersionManifest(false);
    });
  }
  const nativePeriodicUpdateTimer = setInterval(() => {
    if (!isNativeAppPlatform()) return;
    if (manifestUpdateInfo) {
      if (game && game.state !== 'PLAYING' && !game.appUpdateModalOpen) {
        game.checkPendingAppUpdateModal?.();
      }
      return;
    }
    if (game && game.state !== 'PLAYING') {
      checkServerVersionManifest(false);
    }
  }, 60_000);
  nativePeriodicUpdateTimer?.unref?.();
}

let pwaSectorPromptOffered = false;

game = new Game({
  renderer,
  input,
  sound,
  onHudSync: syncHudUI,
  onOpenHowToPlay: openHowToPlay,
  onOpenSavePrivacy: openSavePrivacyModal,
  onOpenTouchCustomizer: openTouchCustomizerModal,
  onRequestExitConfirm: openExitConfirm,
  onInstallPwa: triggerPwaInstall,
  onFirstSectorCleared: () => {
    if (deferredPwaPrompt && !pwaSectorPromptOffered) {
      pwaSectorPromptOffered = true;
      game?.showToast?.('📲 SECTOR 1 CLEARED! TAP INSTALL APP FOR OFFLINE PLAY', '#38f2ff', 3.4);
    }
  },
  onTriggerAppUpdate: triggerAppUpdate,
  onCheckAppUpdate: () => checkServerVersionManifest(true),
  onSetOrientationLock: applyOrientationLock,
  isNativeApp: isNativeAppPlatform(),
  isDomModalOpen,
  onCloseDomModals: closeDomModals,
  onScreenReaderAnnounce: (msg) => {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('srAnnouncer');
    if (el) el.textContent = String(msg || '');
  },
});

if (nativeUpdateReady || (isNativeAppPlatform() && manifestUpdateInfo)) {
  notifyUpdateState();
} else if (isNativeAppPlatform()) {
  const installed = getInstalledAppVersion();
  game.appUpdateCurrentVersion = window.__AETHER_NATIVE__?.triggerOtaUpdate
    ? LOCAL_WEB_VERSION_NAME
    : installed.versionName;
  checkServerVersionManifest(false);
} else {
  game.appUpdateCurrentVersion = LOCAL_WEB_VERSION_NAME;
  syncWebBuildVersion();
}

input.onGamepadConnectionChange = (connected) => {
  syncHudUI();
  game?.showToast?.(
    connected ? '🎮 CONTROLLER CONNECTED — TOUCH CONTROLS HIDDEN' : '📱 CONTROLLER DISCONNECTED',
    connected ? '#38f2ff' : '#94a3b8',
    2.0
  );
};
if (typeof window !== 'undefined') {
  window.addEventListener?.('gamepadconnected', () => input.pollGamepad());
  window.addEventListener?.('gamepaddisconnected', () => input.pollGamepad());
}

// Unified Browser Back (popstate) & Android Capacitor Back (aetherBackPressed / __AETHER_HANDLE_BACK__) navigation
if (typeof window !== 'undefined') {
  let lastBackHandledMs = 0;
  const triggerBackNavigation = () => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastBackHandledMs < 150) return true;
    lastBackHandledMs = now;
    if (game && typeof game.handleBackNavigation === 'function') {
      return Boolean(game.handleBackNavigation());
    }
    return false;
  };
  window.__AETHER_HANDLE_BACK__ = triggerBackNavigation;

  const isNativeAndroid = Boolean(window.Capacitor?.isNativePlatform?.() || window.__AETHER_NATIVE__);
  if (!isNativeAndroid) {
    // Track user-activated history entry so Chrome Mobile & Standalone PWA never skip back interception
    let hasActivatedHistoryGuard = false;
    const pushHistoryGuard = (fromGesture = false) => {
      try {
        if (!window.history?.pushState) return;
        if (fromGesture) {
          if (hasActivatedHistoryGuard) return;
          hasActivatedHistoryGuard = true;
          window.history.pushState({ aetherGuard: true, activated: true }, '');
        } else if (window.history.state?.aetherGuard !== true) {
          window.history.pushState({ aetherGuard: true, activated: false }, '');
        }
      } catch (_) { }
    };
    pushHistoryGuard(false);
    const activateGuard = () => pushHistoryGuard(true);
    window.addEventListener('pointerdown', activateGuard, { passive: true });
    window.addEventListener('touchstart', activateGuard, { passive: true });
    window.addEventListener('keydown', activateGuard, { passive: true });

    window.addEventListener('popstate', () => {
      if (allowBrowserExit) return;
      hasActivatedHistoryGuard = false;
      try {
        window.history?.pushState?.({ aetherGuard: true, activated: true }, '');
        hasActivatedHistoryGuard = true;
      } catch (_) { }
      triggerBackNavigation();
    });
  }

  window.addEventListener('aetherBackPressed', () => {
    triggerBackNavigation();
  });
}

// Restore performance mode setting
const perfMode = Storage.getPerformanceMode?.() || false;
game.background.setPerformanceMode?.(perfMode);
game.particles.setPerformanceMode?.(perfMode);

// Toolbar Listeners
if (btnTouchNuke) {
  btnTouchNuke.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    sound.unlock();
    input.triggerBombAction();
  });
}

if (btnToolbarNuke) {
  btnToolbarNuke.addEventListener('click', () => {
    sound.unlock();
    input.triggerBombAction();
  });
}

if (btnWeaponToggle) {
  btnWeaponToggle.addEventListener('click', () => {
    sound.unlock();
    input.triggerWeaponSwitchAction();
    btnWeaponToggle.blur();
  });
}

if (btnAutoFire) {
  btnAutoFire.addEventListener('click', () => {
    sound.unlock();
    game.toggleAutoFire();
    btnAutoFire.blur();
  });
}

if (btnTilt) {
  btnTilt.addEventListener('click', () => {
    sound.unlock();
    const isNowOn = input.toggleTilt();
    if (isNowOn) {
      input.requestMotionPermission();
    }
    Storage.saveTiltPrefs(input.tiltEnabled, input.tiltSensitivity);
    syncHudUI();
    btnTilt.blur();
  });
}

if (tiltSensSlider) {
  tiltSensSlider.addEventListener('input', (e) => {
    const val = parseFloat(e.target.value);
    input.setTiltSensitivity(val);
    Storage.saveTiltPrefs(input.tiltEnabled, input.tiltSensitivity);
    if (tiltSensValue) tiltSensValue.textContent = `${input.tiltSensitivity.toFixed(1)}x`;
  });
}

if (btnCalibrateTilt) {
  btnCalibrateTilt.addEventListener('click', () => {
    sound.unlock();
    input.calibrateTilt();
    btnCalibrateTilt.classList.add('active');
    setTimeout(() => btnCalibrateTilt.classList.remove('active'), 250);
    btnCalibrateTilt.blur();
  });
}

if (btnTouch) {
  btnTouch.addEventListener('click', () => {
    sound.unlock();
    touchVisible = !touchVisible;
    if (touchControls) {
      touchControls.classList.toggle('hidden', !touchVisible);
      touchControls.setAttribute('aria-hidden', String(!touchVisible));
    }
    syncHudUI();
    btnTouch.blur();
  });
}

if (btnMobileAutoFire) {
  btnMobileAutoFire.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    input.notifyUiTap?.();
    sound.unlock();
    if (Storage.getHapticsEnabled?.() !== false) {
      sound.triggerHaptic?.('light');
    }
    game.toggleAutoFire();
    btnMobileAutoFire.blur();
  });
}

if (btnMobileSpeedBoost) {
  btnMobileSpeedBoost.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    input.notifyUiTap?.();
    sound.unlock();
    if (Storage.getHapticsEnabled?.() !== false) {
      sound.triggerHaptic?.('medium');
    }
    game.triggerSpeedBoost?.();
    btnMobileSpeedBoost.blur();
  });
}

if (btnHudExpand) {
  let lastExpandTapAt = 0;
  const triggerHudExpand = (e) => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastExpandTapAt < 220) return;
    lastExpandTapAt = now;
    e?.preventDefault?.();
    e?.stopPropagation?.();
    input.notifyUiTap?.();
    game.expandHudTemporarily?.(3.0);
    btnHudExpand.blur();
  };
  btnHudExpand.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse') triggerHudExpand(e);
  });
  btnHudExpand.addEventListener('click', triggerHudExpand);
}

if (hdrHealthBox) {
  let hpHoldTimer = null;
  const clearHpHold = () => {
    if (hpHoldTimer !== null) {
      clearTimeout(hpHoldTimer);
      hpHoldTimer = null;
    }
  };
  hdrHealthBox.addEventListener('pointerdown', () => {
    if (game?.state !== 'PLAYING') return;
    clearHpHold();
    hpHoldTimer = setTimeout(() => {
      hpHoldTimer = null;
      game.tempAbsHpTimer = 3.5;
      syncHudUI();
    }, 360);
  });
  hdrHealthBox.addEventListener('pointerup', clearHpHold);
  hdrHealthBox.addEventListener('pointercancel', clearHpHold);
  hdrHealthBox.addEventListener('pointerleave', clearHpHold);
}

if (gameplayHeader) {
  let hdrHoldTimer = null;
  const clearHdrHold = () => {
    if (hdrHoldTimer !== null) {
      clearTimeout(hdrHoldTimer);
      hdrHoldTimer = null;
    }
  };
  gameplayHeader.addEventListener('pointerdown', (e) => {
    if (game?.state !== 'PLAYING' || game.hudCompactState !== 'COMPACT') return;
    if (e.target?.closest?.('button')) return;
    clearHdrHold();
    hdrHoldTimer = setTimeout(() => {
      hdrHoldTimer = null;
      game.expandHudTemporarily?.(3.0);
    }, 400);
  });
  gameplayHeader.addEventListener('pointerup', clearHdrHold);
  gameplayHeader.addEventListener('pointercancel', clearHdrHold);
  gameplayHeader.addEventListener('pointerleave', clearHdrHold);
}

if (hdrAlertBanner) {
  hdrAlertBanner.addEventListener('click', () => {
    const next = hdrAlertBanner.classList.toggle('is-expanded');
    hdrAlertBanner.setAttribute('aria-expanded', String(next));
  });
}

btnDomPauseResume?.addEventListener('click', () => {
  sound.unlock();
  sound.playUiClick?.();
  game?.resumeGame?.();
});
btnDomBuyAtom?.addEventListener('click', () => {
  sound.unlock();
  game?.requestBombResupply?.('atom');
});
btnDomBuyTsar?.addEventListener('click', () => {
  sound.unlock();
  game?.requestBombResupply?.('tsar');
});
btnDomBombCancel?.addEventListener('click', () => {
  sound.unlock();
  game?.cancelPendingBombBuy?.();
});
btnDomBombConfirm?.addEventListener('click', () => {
  sound.unlock();
  game?.confirmPendingBombBuy?.();
});
btnDomPauseAutoFire?.addEventListener('click', () => {
  sound.unlock();
  sound.playUiClick?.();
  game?.toggleAutoFire?.();
  syncHudUI();
});
btnDomPauseSpeed?.addEventListener('click', () => {
  sound.unlock();
  sound.playUiClick?.();
  if (game?.state === 'PAUSED') {
    if (!(game.gameMode === 'daily' || game.gameMode === 'boss_rush') && (game.tacticalSpeedBoostTimer || 0) <= 0 && (game.tacticalSpeedCooldown || 0) <= 0) {
      game._pendingSpeedBoostArm = !game._pendingSpeedBoostArm;
      syncHudUI();
    }
  } else {
    game?.triggerSpeedBoost?.();
  }
});
btnDomPauseSound?.addEventListener('click', () => {
  sound.unlock();
  game?.toggleMute?.();
  sound.playUiClick?.();
  syncHudUI();
});
btnDomPauseTouchHud?.addEventListener('click', () => {
  sound.unlock();
  sound.playUiClick?.();
  openTouchCustomizerModal();
});
btnDomPauseSettings?.addEventListener('click', () => {
  sound.unlock();
  sound.playUiClick?.();
  openDomSettingsModal();
});
btnDomPauseHowTo?.addEventListener('click', () => {
  sound.unlock();
  sound.playUiClick?.();
  openHowToPlay();
});
btnDomPauseRestart?.addEventListener('click', () => {
  sound.unlock();
  sound.playUiClick?.();
  if (!game) return;
  const now = Date.now();
  if ((game._restartConfirmUntil || 0) > now) {
    game._restartConfirmUntil = 0;
    game.startGame(false);
  } else {
    game._restartConfirmUntil = now + 3500;
    syncHudUI();
  }
});
btnDomPauseMenu?.addEventListener('click', () => {
  sound.unlock();
  sound.playUiClick?.();
  game?.returnToTitle?.();
});

if (btnPause) {
  let lastPauseTapAt = 0;
  const triggerPauseTap = (e) => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastPauseTapAt < 260) return;
    lastPauseTapAt = now;
    e?.preventDefault?.();
    input.notifyUiTap?.();
    sound.unlock();
    game.togglePause();
    btnPause.blur();
  };
  btnPause.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse') {
      triggerPauseTap(e);
    }
  });
  btnPause.addEventListener('click', triggerPauseTap);
}

const bindHdrTrigger = (btn, handler) => {
  if (!btn) return;
  let lastTapAt = 0;
  const fire = (e) => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastTapAt < 240) return;
    lastTapAt = now;
    e?.preventDefault?.();
    e?.stopPropagation?.();
    input.notifyUiTap?.();
    sound.unlock();
    if (game?.state === 'PLAYING') handler();
    btn.blur();
  };
  btn.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse') fire(e);
  });
  btn.addEventListener('click', fire);
};
bindHdrTrigger(hdrDashBtn, () => game.input.triggerDashAction());
bindHdrTrigger(hdrAtomBtn, () => {
  if ((game.player?.nukeCount || 0) <= 0) game.tryInGameBuyBomb?.('atom');
  else game.detonateAtomicBomb({ confirmIfEmpty: true });
});
bindHdrTrigger(hdrTsarBtn, () => {
  if ((game.player?.tsarBombaCount || 0) <= 0) game.tryInGameBuyBomb?.('tsar');
  else game.detonateTsarBomba({ confirmIfEmpty: true });
});
bindHdrTrigger(hdrMultPill, () => game.tryRebuyMultiFire?.());
bindHdrTrigger(hdrWeaponTypeBtn, () => game.input.triggerWeaponSwitchAction());
bindHdrTrigger(touchWeaponSwitchBtn, () => game.input.triggerWeaponSwitchAction());
bindHdrTrigger(footerMultiFireBtn, () => game.tryRebuyMultiFire?.());

if (btnMute) {
  btnMute.addEventListener('click', () => {
    input.notifyUiTap?.();
    sound.unlock();
    game.toggleMute();
    btnMute.blur();
  });
}

if (btnFullscreen) {
  const canFullscreen = Boolean(
    typeof document !== 'undefined' &&
    (document.documentElement?.requestFullscreen || document.documentElement?.webkitRequestFullscreen)
  );
  const isNativeCap = Boolean(typeof window !== 'undefined' && (window.Capacitor?.isNativePlatform?.() || window.__AETHER_NATIVE__));
  const isStandalonePwa = Boolean(
    typeof window !== 'undefined' &&
    ((window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator?.standalone)
  );

  if (!canFullscreen || isNativeCap || isStandalonePwa) {
    btnFullscreen.classList.add('hidden');
    btnFullscreen.style.display = 'none';
  } else {
    const syncFsIcon = () => {
      const isFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      btnFullscreen.classList.toggle('active', isFs);
      btnFullscreen.title = isFs ? 'Exit Fullscreen' : 'Toggle Fullscreen';
      btnFullscreen.setAttribute('aria-label', btnFullscreen.title);
    };
    btnFullscreen.addEventListener('click', () => {
      sound.unlock();
      if (document.fullscreenElement || document.webkitFullscreenElement) {
        (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => { });
      } else {
        (document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)
          ?.call(document.documentElement)
          ?.catch?.(() => { });
      }
      btnFullscreen.blur();
    });
    document.addEventListener('fullscreenchange', syncFsIcon);
    document.addEventListener('webkitfullscreenchange', syncFsIcon);
  }
}

if (volumeSlider) {
  volumeSlider.addEventListener('input', (e) => {
    sound.unlock();
    game.setVolume(parseFloat(e.target.value));
  });
}

let _resizeRafId = 0;
const scheduleViewportResize = () => {
  if (_resizeRafId) return;
  const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (fn) => setTimeout(fn, 16);
  _resizeRafId = raf(() => {
    _resizeRafId = 0;
    const vp = getResponsiveViewport();
    if (input.lastInputType !== 'keyboard' && !(input.lastInputType === 'mouse' && vp.w > 920)) {
      touchVisible = vp.isTouchCapable;
    } else if (vp.w <= 768) {
      touchVisible = true;
    }
    _hdrHudCache.needHdrMeasure = true;
    game.resize();
    syncHudUI();
  });
};
window.addEventListener('resize', scheduleViewportResize);
window.addEventListener('orientationchange', () => {
  setTimeout(scheduleViewportResize, 120);
});
window.visualViewport?.addEventListener?.('resize', scheduleViewportResize);
if (typeof ResizeObserver === 'function' && canvas) {
  const resizeObs = new ResizeObserver(() => scheduleViewportResize());
  resizeObs.observe(canvas.parentElement || canvas);
}

// Wire keyboard & screen-reader accessible DOM quick-nav dock (H2 & M2)
if (typeof document !== 'undefined') {
  const announceSr = (msg) => {
    const el = document.getElementById('srAnnouncer');
    if (el) el.textContent = String(msg || '');
  };
  document.getElementById('a11yQuickPlayBtn')?.addEventListener?.('click', () => {
    sound.unlock();
    game.gameMode = 'campaign';
    game.difficultyMode = 'normal';
    game.startGame(false, false, false, { useCampaignLevel: true });
    announceSr('Launching Campaign Mission.');
  });
  document.getElementById('a11yPlayBtn')?.addEventListener?.('click', () => {
    sound.unlock();
    game.startGame(false, game.gameMode === 'daily', false, { useCampaignLevel: game.gameMode === 'campaign' });
    announceSr('Launching mission.');
  });
  document.getElementById('a11yModesBtn')?.addEventListener?.('click', () => {
    sound.unlock();
    game.titleSubscreen = null;
    game.titleModeSelectOpen = true;
    announceSr('Mission mode and difficulty selector opened.');
  });
  document.getElementById('a11yHangarBtn')?.addEventListener?.('click', () => {
    sound.unlock();
    game.titleModeSelectOpen = false;
    game.titleSubscreen = 'hangar';
    announceSr('Ship Hangar opened.');
  });
  document.getElementById('a11ySettingsBtn')?.addEventListener?.('click', () => {
    sound.unlock();
    game.titleModeSelectOpen = false;
    game.titleSubscreen = 'settings';
    openDomSettingsModal();
    announceSr('Settings opened.');
  });
  document.getElementById('a11yHowToBtn')?.addEventListener?.('click', () => {
    sound.unlock();
    openHowToPlay();
    announceSr('How To Play guide opened.');
  });
}

if (typeof navigator !== 'undefined' && typeof navigator.getBattery === 'function') {
  navigator.getBattery().then((bat) => {
    const syncBatteryThermal = () => {
      game.setThermalBatterySaver?.(bat.level < 0.2 && !bat.charging);
    };
    syncBatteryThermal();
    bat.addEventListener?.('levelchange', syncBatteryThermal);
    bat.addEventListener?.('chargingchange', syncBatteryThermal);
  }).catch(() => {});
}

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
// C1: Canvas / WebGL context-loss handling + render-health watchdog to prevent black-screen traps
if (canvas?.addEventListener) {
  const onCanvasContextLost = (ev) => {
    try { ev?.preventDefault?.(); } catch (_) { }
    console.warn('[Render] Canvas context lost; awaiting restoration.');
  };
  const onCanvasContextRestored = () => {
    console.warn('[Render] Canvas context restored; re-initializing display.');
    game?.recoverFromRenderFailure?.('context_restored');
  };
  canvas.addEventListener('contextlost', onCanvasContextLost, false);
  canvas.addEventListener('webglcontextlost', onCanvasContextLost, false);
  canvas.addEventListener('contextrestored', onCanvasContextRestored, false);
  canvas.addEventListener('webglcontextrestored', onCanvasContextRestored, false);
}
if (typeof setInterval === 'function' && typeof performance !== 'undefined') {
  const renderWatchdogId = setInterval(() => {
    try {
      if (typeof document !== 'undefined' && (document.hidden || game?.loop?._backgrounded || game?.state === 'PAUSED')) {
        if (game) game._lastHealthyRenderAt = performance.now();
        return;
      }
      if (!game || !game.loop?._running) return;
      const elapsed = performance.now() - (game._lastHealthyRenderAt || performance.now());
      if (elapsed > 4500) {
        game._lastHealthyRenderAt = performance.now();
        game.recoverFromRenderFailure?.('watchdog_stall');
      }
    } catch (_) { }
  }, 2000);
  renderWatchdogId?.unref?.();
}
if (typeof setTimeout === 'function') {
  const postMountResize = setTimeout(() => {
    try {
      game?.resize?.();
    } catch (_) { }
  }, 80);
  postMountResize?.unref?.();
}

// Smoothly dismiss animated launch splash screen & play boot/loading sound + menu fanfare
{
  const splashEl = typeof document !== 'undefined' ? document.getElementById('splashScreen') : null;
  const splashCanvas = typeof document !== 'undefined' ? document.getElementById('splashCanvas') : null;
  const splashProgressFill = typeof document !== 'undefined' ? document.getElementById('splashProgressFill') : null;
  const splashStatusText = typeof document !== 'undefined' ? document.getElementById('splashStatusText') : null;
  let dismissed = false;
  let splashAnim = null;

  const isRestoredNative = Boolean(window.__AETHER_NATIVE__?.isRestoredSession?.());
  let alreadyShownInSession = false;
  try {
    alreadyShownInSession = sessionStorage?.getItem?.('aether_splash_shown_v1') === '1';
  } catch (_) { }
  const navEntryType =
    typeof performance !== 'undefined' ? performance.getEntriesByType?.('navigation')?.[0]?.type : '';
  const prefersQuickSplash = Boolean(
    Storage.getReducedMotion?.() ||
    (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches)
  );
  const shouldSkipSplash = alreadyShownInSession || isRestoredNative || navEntryType === 'back_forward';
  try {
    sessionStorage?.setItem?.('aether_splash_shown_v1', '1');
  } catch (_) { }

  const forceHideSplash = () => {
    const dismissSafely = () => {
      dismissed = true;
      splashAnim?.stop?.();
      if (splashEl?.classList) {
        splashEl.classList.add('hidden');
        splashEl.classList.add('splash-exit');
      }
      if (splashEl?.style) {
        splashEl.style.display = 'none';
      }
    };
    if (!game?._firstMenuFrameDrawn && typeof requestAnimationFrame === 'function') {
      try { game?.renderer?.render?.(game, 60); } catch (_) { }
      if (!game?._firstMenuFrameDrawn) {
        requestAnimationFrame(() => {
          try { game?.renderer?.render?.(game, 60); } catch (_) { }
          if (game?._firstMenuFrameDrawn) {
            dismissSafely();
          } else {
            if (splashStatusText) splashStatusText.textContent = 'TAP SCREEN TO CONTINUE';
            game?.recoverFromRenderFailure?.('boot_fallback');
            splashEl?.addEventListener?.('pointerdown', dismissSafely, { once: true });
            setTimeout(dismissSafely, 900);
          }
        });
        return;
      }
    }
    dismissSafely();
  };

  if (shouldSkipSplash) {
    forceHideSplash();
  }

  const ensureLaunchAudio = (includeFanfare = false, allowSplash = true) => {
    try {
      if (allowSplash && !shouldSkipSplash) {
        sound.playSplashSound?.({ once: true, queueIfSuspended: true });
      }
      if (includeFanfare && game.state === 'TITLE') {
        sound.playLaunchFanfare?.({ once: true, queueIfSuspended: true });
      }
      Promise.resolve(sound.unlock?.()).then((unlocked) => {
        if (!unlocked) return;
        if (allowSplash && !shouldSkipSplash) {
          sound.playSplashSound?.({ once: true });
        }
        if ((includeFanfare || dismissed) && game.state === 'TITLE') {
          sound.playLaunchFanfare?.({ once: true });
        }
      });
    } catch (_) { }
  };

  if (!shouldSkipSplash) {
    // Best-effort auto-start immediately during splash loading; auto-plays on first gesture on strict browsers
    ensureLaunchAudio(false, true);
  }

  const unlockOnce = () => {
    ensureLaunchAudio(game.state === 'TITLE', !dismissed);
    if (sound.ctx?.state === 'running') {
      window.removeEventListener?.('pointerdown', unlockOnce, true);
      window.removeEventListener?.('touchstart', unlockOnce, true);
      window.removeEventListener?.('mousedown', unlockOnce, true);
      window.removeEventListener?.('keydown', unlockOnce, true);
    }
  };
  window.addEventListener?.('pointerdown', unlockOnce, { capture: true, passive: true });
  window.addEventListener?.('touchstart', unlockOnce, { capture: true, passive: true });
  window.addEventListener?.('mousedown', unlockOnce, { capture: true, passive: true });
  window.addEventListener?.('keydown', unlockOnce, { capture: true });

      if (splashEl && splashEl.classList && !shouldSkipSplash) {
    let autoTimer = null;
    const dismissSplash = (fromUserGesture = false) => {
      if (dismissed) return;
      try {
        game?.renderer?.resize?.();
        game?.renderer?.syncRenderDpr?.(false, true);
        game?.renderer?.render?.(game, game?.loop?.fps || 60);
        game?.loop?.ensureRunning?.();
      } catch (_) { }
      if (!game?._firstMenuFrameDrawn && !fromUserGesture) {
        if (splashStatusText) splashStatusText.textContent = 'TAP SCREEN TO CONTINUE';
        return;
      }
      dismissed = true;
      if (autoTimer) clearTimeout(autoTimer);
      ensureLaunchAudio(fromUserGesture || game.state === 'TITLE', fromUserGesture);
      splashEl.setAttribute?.('aria-hidden', 'true');
      splashEl.style.pointerEvents = 'none';
      splashEl.classList.add('splash-exit');
      const hideTimer = setTimeout(() => {
        splashAnim?.stop?.();
        splashEl.classList.add('hidden');
      }, 460);
      hideTimer?.unref?.();
      window.removeEventListener?.('keydown', onKeyDismiss, true);
    };
    const onPointerDismiss = (e) => {
      e?.preventDefault?.();
      e?.stopPropagation?.();
      dismissSplash(true);
    };
    const onKeyDismiss = (e) => {
      e?.stopPropagation?.();
      dismissSplash(true);
    };
    splashEl.addEventListener?.('pointerdown', onPointerDismiss, { once: true });
    splashEl.addEventListener?.('touchstart', onPointerDismiss, { once: true, passive: false });
    window.addEventListener?.('keydown', onKeyDismiss, { once: true, capture: true });

    // Reopening a minimized mobile app must never replay the splash screen
    const onAppForeground = () => {
      if (dismissed || splashEl.classList.contains('hidden')) {
        forceHideSplash();
        return;
      }
      if (autoTimer) clearTimeout(autoTimer);
      forceHideSplash();
    };
    let wasHiddenInSession = false;
    window.addEventListener?.('aetherAppForeground', onAppForeground);
    window.addEventListener?.('pageshow', (ev) => {
      if (ev?.persisted) onAppForeground();
    });
    if (typeof document !== 'undefined') {
      document.addEventListener?.('visibilitychange', () => {
        if (document.hidden) {
          wasHiddenInSession = true;
        } else if (wasHiddenInSession) {
          onAppForeground();
        }
      });
    }

    if (splashCanvas && typeof splashCanvas.getContext === 'function') {
      splashAnim = new SplashAnimator(splashCanvas, {
        duration: prefersQuickSplash ? 0.15 : 1.25,
        onProgress: (p) => {
          const pct = Math.min(100, Math.round(p * 100));
          if (splashProgressFill?.style) {
            splashProgressFill.style.width = `${pct}%`;
          }
          if (splashStatusText) {
            splashStatusText.textContent =
              pct >= 98
                ? 'SYSTEMS ONLINE • READY FOR LAUNCH'
                : pct >= 55
                  ? `PREWARMING ACTIVE FLEET & COMBAT CORE • ${pct}%`
                  : `LOADING MENU & CORE SYSTEMS • ${pct}%`;
          }
        },
        onComplete: () => dismissSplash(false),
      });
      splashAnim.start();
      autoTimer = setTimeout(() => dismissSplash(false), prefersQuickSplash ? 160 : 1450);
    } else {
      autoTimer = setTimeout(() => dismissSplash(false), 600);
    }
    const hardWatchdog = setTimeout(() => forceHideSplash(), 1950);
    hardWatchdog?.unref?.();
    autoTimer?.unref?.();
  }
}
