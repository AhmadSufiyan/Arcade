/**
 * AETHER ARCADE - Client Telemetry & Analytics Module
 * Automatically tracks visitors, new vs repeated status, active session duration, and game scores
 * across Web browser, standalone PWA, and Android Capacitor APK.
 */

export class Analytics {
  static VISITOR_KEY = 'aether_visitor_id_v1';
  static TOTAL_VISITS_KEY = 'aether_total_visits_v1';

  constructor() {
    const metaApi =
      (typeof document !== 'undefined' && document.querySelector?.('meta[name="aether-api-url"]')?.getAttribute('content')) ||
      (typeof window !== 'undefined' && window.__AETHER_API_URL__) ||
      '';
    this.apiEndpoint = (metaApi && metaApi.trim()) || 'api/track.php';
    this.visitorId = '';
    this.sessionId = '';
    this.platform = 'web';
    this.deviceInfo = '';
    this.isNewVisitor = false;
    this.sessionStartTime = Date.now();
    this.lastHeartbeatTime = Date.now();
    this.heartbeatTimer = null;
    this.activeRunStartTime = 0;
  }

  /**
   * Initialize analytics tracking on application launch.
   */
  init() {
    try {
      this.platform = this._detectPlatform();
      this.deviceInfo = this._detectDeviceInfo();
      this.visitorId = this._getOrCreateVisitorId();
      this.sessionId = this._generateId('ses');

      // Send initial visit beacon
      this._sendVisit();

      // Start periodic 20-second active heartbeat
      this._startHeartbeat();

      // Final uncommitted time beacon on tab close / app background
      if (typeof window !== 'undefined') {
        window.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'hidden') {
            this._flushHeartbeat(true);
          } else {
            this.lastHeartbeatTime = Date.now();
          }
        });
        window.addEventListener('beforeunload', () => {
          this._flushHeartbeat(true);
        });
      }
    } catch (_) {
      // Never interfere with core gameplay on network/storage restrictions
    }
  }

  /**
   * Start tracking a game play run.
   */
  onGameStart() {
    this.activeRunStartTime = Date.now();
  }

  /**
   * Send game completion score telemetry upon Game Over.
   * @param {{score: number, wave: number, maxCombo: number, enemiesKilled: number, bossKills: number, skin: string, perks: Array<string>, reason?: string}} stats
   */
  onGameOver(stats) {
    try {
      const durationSeconds = this.activeRunStartTime > 0
        ? Math.max(1, Math.round((Date.now() - this.activeRunStartTime) / 1000))
        : 0;

      const payload = {
        action: 'score',
        session_id: this.sessionId,
        visitor_id: this.visitorId,
        platform: this.platform,
        score: stats.score || 0,
        highest_wave: stats.wave || 1,
        max_combo: stats.maxCombo || 1,
        enemies_killed: stats.enemiesKilled || 0,
        boss_kills: stats.bossKills || 0,
        difficulty: stats.difficulty || 'normal',
        game_mode: stats.gameMode || 'standard',
        dash_uses: stats.dashUses || 0,
        perfect_dodges: stats.perfectDodges || 0,
        atom_uses: stats.atomUses || 0,
        damage_taken: stats.damageTaken || 0,
        near_misses: stats.nearMisses || 0,
        boss_attempts: stats.bossAttempts || 0,
        ship_skin: stats.skin || 'cyan',
        perks_used: stats.perks || [],
        play_duration_seconds: durationSeconds,
        game_over_reason: stats.reason || 'hull_breach',
      };

      this._sendData(payload);
    } catch (_) {}
  }

  _detectPlatform() {
    if (typeof window === 'undefined') return 'web';
    // 1. Android Capacitor APK
    if (window.Capacitor?.isNativePlatform?.() || window.Capacitor?.getPlatform?.() === 'android') {
      return 'android_app';
    }
    // 2. Standalone PWA
    if (window.matchMedia?.('(display-mode: standalone)')?.matches || window.navigator?.standalone) {
      return 'pwa';
    }
    // 3. Web
    return 'web';
  }

  _detectDeviceInfo() {
    if (typeof window === 'undefined') return 'headless';
    const ua = navigator.userAgent || '';
    const screenW = window.screen?.width || window.innerWidth || 0;
    const screenH = window.screen?.height || window.innerHeight || 0;
    const lang = navigator.language || '';

    let os = 'Unknown OS';
    if (ua.includes('Win')) os = 'Windows';
    else if (ua.includes('Android')) os = 'Android';
    else if (ua.includes('iPhone') || ua.includes('iPad')) os = 'iOS';
    else if (ua.includes('Mac')) os = 'macOS';
    else if (ua.includes('Linux')) os = 'Linux';

    let browser = 'Browser';
    if (ua.includes('Edg/')) browser = 'Edge';
    else if (ua.includes('Chrome/')) browser = 'Chrome';
    else if (ua.includes('Firefox/')) browser = 'Firefox';
    else if (ua.includes('Safari/')) browser = 'Safari';

    return `${os} / ${browser} / ${screenW}x${screenH} (${lang})`;
  }

  _getOrCreateVisitorId() {
    let id = '';
    try {
      id = localStorage.getItem(Analytics.VISITOR_KEY);
      if (!id) {
        id = this._generateId('usr');
        localStorage.setItem(Analytics.VISITOR_KEY, id);
        localStorage.setItem(Analytics.TOTAL_VISITS_KEY, '1');
        this.isNewVisitor = true;
      } else {
        const visits = parseInt(localStorage.getItem(Analytics.TOTAL_VISITS_KEY) || '1', 10) + 1;
        localStorage.setItem(Analytics.TOTAL_VISITS_KEY, String(visits));
        this.isNewVisitor = false;
      }
    } catch (_) {
      id = this._generateId('usr');
    }
    return id;
  }

  _generateId(prefix = 'id') {
    const rnd = Math.random().toString(36).substring(2, 10);
    const time = Date.now().toString(36);
    return `${prefix}_${time}_${rnd}`;
  }

  _sendVisit() {
    const payload = {
      action: 'visit',
      visitor_id: this.visitorId,
      session_id: this.sessionId,
      platform: this.platform,
      device_info: this.deviceInfo,
    };
    this._sendData(payload);
  }

  _startHeartbeat() {
    if (typeof window === 'undefined') return;
    this.heartbeatTimer = setInterval(() => {
      this._flushHeartbeat(false);
    }, 20000);
    if (typeof this.heartbeatTimer?.unref === 'function') {
      this.heartbeatTimer.unref();
    }
  }

  dispose() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  _flushHeartbeat(useBeacon = false) {
    const now = Date.now();
    const elapsedSeconds = Math.max(1, Math.round((now - this.lastHeartbeatTime) / 1000));
    this.lastHeartbeatTime = now;

    const payload = {
      action: 'heartbeat',
      visitor_id: this.visitorId,
      session_id: this.sessionId,
      seconds: elapsedSeconds,
    };

    if (useBeacon && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      try {
        const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
        navigator.sendBeacon(this.apiEndpoint, blob);
        return;
      } catch (_) {}
    }

    this._sendData(payload);
  }

  _sendData(payload) {
    if (typeof fetch === 'undefined') return;
    const endpoint = String(this.apiEndpoint || '').trim();
    const isRelative = !/^https?:\/\//i.test(endpoint);
    const isNativeApp =
      typeof window !== 'undefined' &&
      (Boolean(window.Capacitor?.isNativePlatform?.()) || window.location?.protocol === 'capacitor:');
    if (isNativeApp && isRelative) return;
    // Never downgrade remote telemetry from HTTPS / native app to cleartext HTTP (allow localhost dev only)
    const isRemoteHttp = /^http:\/\//i.test(endpoint) && !/^http:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(endpoint);
    if (isRemoteHttp && (isNativeApp || (typeof window !== 'undefined' && window.location?.protocol === 'https:'))) {
      return;
    }
    try {
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        keepalive: true,
      }).catch(() => {
        // Silently tolerate offline or static hosting environments
      });
    } catch (_) {}
  }
}
