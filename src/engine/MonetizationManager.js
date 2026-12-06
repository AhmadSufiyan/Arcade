import { Storage } from './Storage.js';

/**
 * Play Store Monetization Controller (Google Play Billing active; AdMob temporarily commented out).
 * Safely uses native bridges when running inside Android APK and cleanly no-ops on Web/tests.
 */
export class MonetizationManager {
  // Flip to true and reinstall @capacitor-community/admob@5.3.1 when ready to enable AdMob ads.
  static ADMOB_ENABLED = false;

  /*
  static AD_CONFIG = {
    // Flip to false and replace with your production AdMob unit IDs before Play Store launch.
    useTestAds: true,
    android: {
      rewardedId: 'ca-app-pub-3940256099942544/5224354917',
      interstitialId: 'ca-app-pub-3940256099942544/1033173712',
    },
  };
  */

  constructor({ sound = null, onPurchaseGranted = null, onStatusToast = null } = {}) {
    this.sound = sound;
    this.onPurchaseGranted = typeof onPurchaseGranted === 'function' ? onPurchaseGranted : null;
    this.onStatusToast = typeof onStatusToast === 'function' ? onStatusToast : null;

    this._initialized = false;
    this._rewardedReady = false;
    this._rewardedBusy = false;
    this._interstitialReady = false;
    this._interstitialBusy = false;
    this._gameOversSinceInterstitial = 0;
    this._lastInterstitialAt = 0;
    this._pendingPurchaseCb = null;
    this._listenersBound = false;
  }

  _getAdMobPlugin() {
    if (!MonetizationManager.ADMOB_ENABLED) return null;
    /*
    if (typeof window === 'undefined') return null;
    const isNative = Boolean(window.Capacitor?.isNativePlatform?.() || window.__AETHER_NATIVE__);
    if (!isNative) return null;
    return window.Capacitor?.Plugins?.AdMob || null;
    */
    return null;
  }

  _getBillingBridge() {
    if (typeof window === 'undefined') return null;
    return window.__AETHER_BILLING__ || null;
  }

  isAdSupported() {
    return Boolean(MonetizationManager.ADMOB_ENABLED && this._getAdMobPlugin());
  }

  isBillingSupported() {
    const b = this._getBillingBridge();
    return Boolean(b && typeof b.launchPurchase === 'function');
  }

  canShowRewarded(_placement = 'revive') {
    return this.isAdSupported() && !this._rewardedBusy;
  }

  async init() {
    if (this._initialized) return;
    this._initialized = true;
    this._bindBillingEvents();

    /*
    const admob = this._getAdMobPlugin();
    if (!admob) return;

    try {
      // Request GDPR / UMP Consent silently if required before requesting personalized ads
      if (typeof admob.requestConsentInfo === 'function') {
        const consent = await admob.requestConsentInfo().catch(() => null);
        if (consent && consent.status === 'REQUIRED' && consent.isConsentFormAvailable && typeof admob.showConsentForm === 'function') {
          await admob.showConsentForm().catch(() => {});
        }
      }
      await admob.initialize?.({
        initializeForTesting: Boolean(MonetizationManager.AD_CONFIG.useTestAds),
      });
      this._bindAdMobListeners(admob);
      this.preloadRewarded();
      this.preloadInterstitial();
    } catch (_) {
      // Ad SDK failures must never disrupt gameplay
    }
    */
  }

  _bindAdMobListeners(_admob) {
    /*
    if (this._listenersBound || typeof _admob.addListener !== 'function') return;
    this._listenersBound = true;
    _admob.addListener('onRewardedVideoAdLoaded', () => {
      this._rewardedReady = true;
    });
    _admob.addListener('onRewardedVideoAdFailedToLoad', () => {
      this._rewardedReady = false;
    });
    _admob.addListener('onInterstitialAdLoaded', () => {
      this._interstitialReady = true;
    });
    _admob.addListener('onInterstitialAdFailedToLoad', () => {
      this._interstitialReady = false;
    });
    */
  }

  _bindBillingEvents() {
    if (typeof window === 'undefined') return;
    window.__AETHER_BILLING_EVENT__ = (eventType, sku, detail) => {
      if (eventType === 'purchased' || eventType === 'restored') {
        const granted = Storage.grantPurchase(sku);
        this.onPurchaseGranted?.({ ...granted, restored: eventType === 'restored' });
        if (granted?.ok) {
          if (granted.restored) {
            this.onStatusToast?.('VIP & NO-ADS RESTORED', '#42ff9e');
          } else if (sku === 'remove_ads_vip') {
            this.onStatusToast?.('ADS REMOVED + 2,500 SCRAP!', '#ffbe4d');
          } else {
            this.onStatusToast?.(`+${(granted.scrapAdded || 0).toLocaleString('en-IN')} SCRAP UNLOCKED!`, '#38f2ff');
          }
        }
        const cb = this._pendingPurchaseCb;
        this._pendingPurchaseCb = null;
        cb?.({ ok: Boolean(granted?.ok), sku, granted });
        return;
      }
      if (eventType === 'restore_complete') {
        const count = Number(detail || 0);
        if (count === 0) {
          this.onStatusToast?.('NO PREVIOUS PURCHASES FOUND', '#94a3b8');
        }
        return;
      }
      if (eventType === 'cancelled') {
        this.onStatusToast?.('PURCHASE CANCELLED', '#94a3b8');
      } else if (eventType === 'error') {
        this.onStatusToast?.(detail || 'PLAY BILLING UNAVAILABLE', '#ff5277');
      }
      const cb = this._pendingPurchaseCb;
      this._pendingPurchaseCb = null;
      cb?.({ ok: false, eventType, sku, detail });
    };
  }

  async preloadRewarded() {
    /*
    const admob = this._getAdMobPlugin();
    if (!admob || typeof admob.prepareRewardVideoAd !== 'function') return false;
    try {
      await admob.prepareRewardVideoAd({
        adId: MonetizationManager.AD_CONFIG.android.rewardedId,
        isTesting: Boolean(MonetizationManager.AD_CONFIG.useTestAds),
      });
      this._rewardedReady = true;
      return true;
    } catch {
      this._rewardedReady = false;
      return false;
    }
    */
    return false;
  }

  async preloadInterstitial() {
    /*
    if (Storage.isAdsRemoved?.()) return false;
    const admob = this._getAdMobPlugin();
    if (!admob || typeof admob.prepareInterstitial !== 'function') return false;
    try {
      await admob.prepareInterstitial({
        adId: MonetizationManager.AD_CONFIG.android.interstitialId,
        isTesting: Boolean(MonetizationManager.AD_CONFIG.useTestAds),
      });
      this._interstitialReady = true;
      return true;
    } catch {
      this._interstitialReady = false;
      return false;
    }
    */
    return false;
  }

  /**
   * Show a Rewarded Video Ad (currently disabled while AdMob is commented out).
   * @returns {Promise<{rewarded: boolean, reason?: string}>}
   */
  async showRewardedAd(_placement = 'revive') {
    return { rewarded: false, reason: 'ads_disabled' };
    /*
    const admob = this._getAdMobPlugin();
    if (!admob) {
      return { rewarded: false, reason: 'ads_unavailable' };
    }
    if (this._rewardedBusy) {
      return { rewarded: false, reason: 'busy' };
    }
    this._rewardedBusy = true;

    let earned = false;
    let rewardHandle = null;
    try {
      if (!this._rewardedReady) {
        this.onStatusToast?.('LOADING VIDEO REWARD...', '#38f2ff');
        const prepared = await this.preloadRewarded();
        if (!prepared) {
          return { rewarded: false, reason: 'load_failed' };
        }
      }

      if (typeof admob.addListener === 'function') {
        rewardHandle = await admob.addListener('onRewardedVideoAdReward', () => {
          earned = true;
        });
      }

      this.sound?.suspend?.();
      const rewardItem = await admob.showRewardVideoAd();
      if (rewardItem && (Number(rewardItem.amount) > 0 || rewardItem.type)) {
        earned = true;
      }
      this._rewardedReady = false;
      return { rewarded: earned, placement: _placement };
    } catch {
      this._rewardedReady = false;
      return { rewarded: false, reason: 'show_failed' };
    } finally {
      this._rewardedBusy = false;
      try { await rewardHandle?.remove?.(); } catch (_) {}
      this.sound?.resume?.();
      this.preloadRewarded();
    }
    */
  }

  /**
   * Rate-limited Interstitial ad after Game Over (currently disabled while AdMob is commented out).
   */
  async maybeShowInterstitialAfterGameOver(_wave = 1) {
    return false;
    /*
    if (Storage.isAdsRemoved?.()) return false;
    const admob = this._getAdMobPlugin();
    if (!admob || this._interstitialBusy) return false;

    this._gameOversSinceInterstitial += 1;
    const now = Date.now();
    if (_wave < 2 || this._gameOversSinceInterstitial < 2 || now - this._lastInterstitialAt < 90000) {
      if (!this._interstitialReady) this.preloadInterstitial();
      return false;
    }

    if (!this._interstitialReady) {
      this.preloadInterstitial();
      return false;
    }

    this._interstitialBusy = true;
    try {
      this.sound?.suspend?.();
      await admob.showInterstitial();
      this._interstitialReady = false;
      this._gameOversSinceInterstitial = 0;
      this._lastInterstitialAt = Date.now();
      return true;
    } catch {
      this._interstitialReady = false;
      return false;
    } finally {
      this._interstitialBusy = false;
      this.sound?.resume?.();
      this.preloadInterstitial();
    }
    */
  }

  purchaseProduct(sku) {
    const billing = this._getBillingBridge();
    if (!billing || typeof billing.launchPurchase !== 'function') {
      this.onStatusToast?.('PLAY STORE BILLING ONLY IN ANDROID APP', '#ffbe4d');
      return Promise.resolve({ ok: false, reason: 'billing_unavailable' });
    }
    return new Promise((resolve) => {
      this._pendingPurchaseCb = resolve;
      try {
        billing.launchPurchase(sku);
      } catch {
        this._pendingPurchaseCb = null;
        resolve({ ok: false, reason: 'launch_failed' });
      }
    });
  }

  restorePurchases() {
    const billing = this._getBillingBridge();
    if (!billing || typeof billing.restorePurchases !== 'function') {
      this.onStatusToast?.('RESTORE AVAILABLE IN ANDROID APP', '#ffbe4d');
      return false;
    }
    billing.restorePurchases();
    return true;
  }
}
