import { GameLoop } from './GameLoop.js';
import { ObjectPool } from './ObjectPool.js';
import { Storage } from './Storage.js';
import { WaveManager } from './WaveManager.js';
import { Player } from '../entities/Player.js';
import { Enemy } from '../entities/Enemy.js';
import { Boss } from '../entities/Boss.js';
import { PowerUp } from '../entities/PowerUp.js';
import {
  createProjectile,
  initProjectile,
  updateProjectile,
} from '../entities/Projectile.js';
import {
  WarpPortal,
  GameCamera,
  ThrusterAudio,
} from './AetherImmersion.js';
import { SpaceBackground } from '../render/SpaceBackground.js';
import { ParticleSystem, WEAPON_FEEDBACK_PROFILES } from '../render/ParticleSystem.js';
import { Analytics } from './Analytics.js';
import { MonetizationManager } from './MonetizationManager.js';
import { DifficultyDirector } from './DifficultyDirector.js';
import { SpawnDirector } from '../systems/SpawnDirector.js';
import { RewardSystem } from '../systems/RewardSystem.js';
import { ACHIEVEMENTS, SHIP_IDENTITIES } from '../data/rewardConfigs.js';
import { getBossConfigById, BOSS_LIST } from '../data/bossConfigs.js';
import { getCatalogBossById, getCatalogBossForWave } from '../data/bossCatalog50.js';
import { ENEMY_ROLE_INTROS } from '../data/waveConfigs.js';
import { getSectorBriefing } from '../data/campaignLevels.js';

/**
 * Central game coordinator and state machine:
 * TITLE (with animated demo) | PLAYING | PAUSED | GAME_OVER
 */
export class Game {
  static PERK_CATALOG = [
    {
      id: 'split_shot',
      title: 'KINETIC SURGE',
      keyword: '+18% Shot Damage',
      category: 'KINETIC',
      icon: '🔥',
      desc: '+18% primary shot damage per hit',
      color: '#38f2ff',
    },
    {
      id: 'dash_emp',
      title: 'DASH EMP',
      keyword: 'EMP Shockwave on Dash',
      category: 'DASH',
      icon: '⚡',
      desc: 'Discharges 100 EMP shockwave damage on dash',
      color: '#ff3df2',
    },
    {
      id: 'shield_leech',
      title: 'SHIELD LEECH',
      keyword: '+15 Shield on Elite/Boss Kill',
      category: 'DEFENSE',
      icon: '🛡',
      desc: '+15 Shield on elite or boss kill',
      color: '#42ff9e',
    },
    {
      id: 'nano_repair',
      title: 'NANO-REPAIR',
      keyword: '+1 Shield / 4s',
      category: 'DEFENSE',
      icon: '✚',
      desc: 'Passively regenerates +1 Shield / 4s',
      color: '#ffe638',
    },
    {
      id: 'overcharge',
      title: 'OVERCHARGE',
      keyword: '+25% Overdrive for 4s on Dash',
      category: 'DASH',
      icon: '🔥',
      desc: '+25% Rapid-fire overdrive for 4s on dash',
      color: '#ff9f1c',
    },
    {
      id: 'piercing_core',
      title: 'PIERCE CORE',
      keyword: '+1 Bullet Penetration',
      category: 'KINETIC',
      icon: '➔',
      desc: '+1 Bullet penetration through hostiles',
      color: '#f43f5e',
    },
    {
      id: 'crit_matrix',
      title: 'CRIT MATRIX',
      keyword: '+18% Crit Chance (2.5x)',
      category: 'KINETIC',
      icon: '✦',
      desc: '18% Chance for 2.5x critical strike',
      color: '#ffd700',
    },
  ];

  constructor({
    renderer,
    input,
    sound,
    onHudSync,
    onOpenHowToPlay,
    onOpenSavePrivacy,
    onOpenTouchCustomizer,
    onRequestExitConfirm,
    onInstallPwa,
    onFirstSectorCleared,
    onTriggerAppUpdate,
    onCheckAppUpdate,
    onSetOrientationLock,
    isNativeApp = false,
    isDomModalOpen,
    onCloseDomModals,
    onScreenReaderAnnounce,
  }) {
    this.renderer = renderer;
    this.input = input;
    this.sound = sound;
    this.onHudSync = onHudSync;
    this.onOpenHowToPlay = onOpenHowToPlay;
    this.onOpenSavePrivacy = onOpenSavePrivacy;
    this.onOpenTouchCustomizer = onOpenTouchCustomizer;
    this.onRequestExitConfirm = onRequestExitConfirm;
    this.onInstallPwa = onInstallPwa;
    this.onFirstSectorCleared = onFirstSectorCleared;
    this.onTriggerAppUpdate = onTriggerAppUpdate;
    this.onCheckAppUpdate = onCheckAppUpdate;
    this.onSetOrientationLock = onSetOrientationLock;
    this.resumeCountdownTimer = 0;
    this.isNativeApp = Boolean(isNativeApp);
    this.onScreenReaderAnnounce = onScreenReaderAnnounce;
    this._lastSrAnnouncement = '';
    this.pwaInstallAvailable = false;
    this.appUpdateAvailable = false;
    this.appUpdateVersion = '';
    this.appUpdateCurrentVersion = '1.2.54';
    this.appUpdateNotes = [];
    this.appUpdateMandatory = false;
    this.appUpdateStage = 'idle';
    this.appUpdateUrl = '';
    this.appUpdateModalOpen = false;
    this.appUpdateProgress = 0;
    this.appUpdateBytesLoaded = 0;
    this.appUpdateBytesTotal = 0;
    this.isDomModalOpen = isDomModalOpen;
    this.onCloseDomModals = onCloseDomModals;
    this._sessionSaveTimer = 1.5;

    this.state = 'TITLE';
    this.titleSubscreen = null;
    this.titleQuickLoadoutOpen = false;
    this.titleModeSelectOpen = false;
    this.titlePatchNotesOpen = false;
    this.menuSelectedIndex = 0;
    this.background = new SpaceBackground(renderer.width, renderer.height);
    this.camera = new GameCamera(renderer.width, renderer.height, { maxLookDist: 38, boostZoom: 0.92 });
    this.thrusterAudio = new ThrusterAudio();
    this.particles = new ParticleSystem();
    this.particles.setCleanUiMode?.(Boolean(Storage.getCleanUi?.()));
    this.particles.setJuiceLevel?.(Storage.getJuiceLevel?.() || 'balanced');
    this.waveManager = new WaveManager();
    const currentSkin = Storage.getShipSkin?.() || 'cyan';
    this.player = new Player(renderer.width / 2, renderer.height * 0.72);
    this.player.setSkin(currentSkin);
    this.player.perks = Storage.getActivePerks?.() || [];

    this.analytics = new Analytics();
    this._runPointsSettled = false;
    this._alreadySettledScrap = 0;
    this.suspendedRun = null;
    this.revivedThisRun = false;
    this.scrapDoubledThisRun = false;
    this.monetization = new MonetizationManager({
      sound: this.sound,
      onPurchaseGranted: (granted) => {
        if (granted?.ok) {
          this.sound?.playPowerUp?.(4);
          this.onHudSync?.();
        }
      },
      onStatusToast: (msg, color) => {
        this.showToast?.(msg, color || '#38f2ff', 2.0);
      },
    });
    this.analytics.init({
      onVisitReady: () => {
        const pending = Storage.getPendingScrapSync?.() || 0;
        if (pending > 0 || (Storage.getHangarUnlocks?.().length || 0) > 3) {
          this.analytics.syncUpgrades?.({
            pendingPoints: pending,
            hangarUnlocks: Storage.getHangarUnlocks?.() || [],
            hangarLoadout: Storage.getHangarLoadout?.() || null,
          });
        }
      },
      onProfileSync: (profile, meta) => {
        if (Storage.applyRemoteProfile?.(profile, meta)) {
          this.player?.applyHangarLoadout?.(Storage.getHangarLoadout?.() || {});
        }
      },
    });
    Storage.migrateSaveData?.();
    this.campaignLevel = Storage.getCampaignProgress?.().selectedLevel || 1;
    this.campaignWorldView = Math.max(1, Math.min(5, Math.ceil((this.campaignLevel || 1) / 10)));
    this.coinsEarnedThisRun = 0;
    this.shipIdentityId = Storage.getShipIdentity?.() || 'interceptor';
    this.shipTrailId = Storage.getShipTrail?.() || 'ion_cyan';
    this.levelEnemiesTotal = 0;
    this.levelEnemiesKilled = 0;
    this.levelOrbsCollected = 0;
    this.levelExtractPortal = null;
    this.overchargePortal = null;
    this.overchargeNextWave = false;
    this.isTestFlight = false;
    this.grazeArcs = [];
    this.plasmaWakes = [];
    this.phaseBlades = [];
    this.atomChainBlasts = [];
    this.unlockedMilestones = new Set();
    this.milestoneUnlockBanner = null;
    this.activeSynergies = new Set();
    this.pickedWaveUpgradeIds = new Set();

    this.activeToast = null;
    this._activeMsg = null;
    this._msgQueue = [];
    this.activePerkChoices = null;
    this.pendingNextWave = null;
    this.perksReady = 0;
    this.perkDraftInputTimer = 0;
    this.perkResumeRampTimer = 0;
    this.perkResumeRampDuration = 0.5;
    this.perkRerollsLeft = 2;

    this.enemies = [];
    this.boss = null;
    this.powerUps = [];
    this.projectiles = new ObjectPool(createProjectile, 128, 768);

    this.score = 0;
    this.waveStartScore = 0;
    this.combo = 1;
    this.waveComboPeak = 1;
    this.maxCombo = 1;
    this.comboTimer = 0;
    this.comboMaxTime = 3.0;
    this.doubleBonusInterval = 22.0;
    this.doubleBonusTimer = 22.0;
    this.nukeFlashTimer = 0;
    this.mushroomBlast = null;
    this.nuclearMissile = null;
    this.tsarBomba = null;
    this._buyingBombInFlight = false;
    this._pendingBombBuy = null;
    this._pauseBombMsg = '';
    this._pauseBombMsgColor = '#4ade80';
    this.tsarVibrationTimer = 0;
    this.tsarWakeFlash = 0;
    this.tsarAftermathTimer = 0;
    this.tsarImpactBannerTimer = 0;
    this.tsarChargeKills = 0;
    this.atomChargeTimer = 0;
    this.atomChargeColor = '#38f2ff';
    this.atomFiredFlashTimer = 0;
    this.atomResidualField = null;
    this.chromaticTimer = 0;
    this.waveScanBurstTimer = 0;
    this.waveHeatHazeTimer = 0;
    this.eliteHerald = null;
    this._pendingUnlockThreatName = null;
    this._pendingUnlockThreatTimer = 0;
    this.weaponSwitchFlashTimer = 0;
    this.weaponSwitchColor = '#38f2ff';
    this.biggestBombKills = 0;
    this.mostValuableKillScore = 0;
    this.mostValuableKillName = '';
    this.deathReplayFrames = [];
    this.deathReplayExpanded = false;
    this._replaySampleTimer = 0;
    this.lastDamagePos = null;
    this.bossArrivalTimer = 0;
    this.dashReadyFlashTimer = 0;
    this.atomReadyFlashTimer = 0;
    this.lowHpPulseTimer = 0;
    this.damageDirectionIndicator = null;
    this.pickupEdgeGlow = { timer: 0, maxTimer: 0.55, color: '#38f2ff' };
    this.comboEdgeGlow = { timer: 0, maxTimer: 0.42, color: '#00f0ff', intensity: 0 };
    this.comboPopScaleTimer = 0;
    this.comboTierPulseTimer = 0;
    this.perfectDodgeSlowMoTimer = 0;
    this.flowStateTimer = 0;
    this.feverMeter = 0;
    this.feverTimer = 0;
    this._runStartBestScore = 0;
    this._nearRecordNotified = false;
    this._newRecordAnnounced = false;
    this._comebackBoostApplied = false;
    this._flowSparkAccum = 0;
    this.dashBulletTimeTimer = 0;
    this.atomSlowZoneTimer = 0;
    this._atomSlowOrigin = null;
    this.combatQuietTimer = 1.5;
    this.combatUiAlpha = 1.0;
    this.screenFlash = { timer: 0, maxTimer: 0.08, color: '#00f0ff', alpha: 0 };
    this.waveFlashAlpha = 0;
    this.waveFlashColor = 'cyan';
    this.waveCompleteBanner = null;
    this.challengingStage = null;
    this._prevHpBelowMax = false;
    this.waveDisplayProgress = 0;
    this.killProgressPulse = 0;
    this._multiKillCount = 0;
    this._multiKillTimer = 0;
    this.waveCompleteSlowMoTimer = 0;
    this._waveCompletionTriggeredForWave = 0;
    this.dashSpeedLinesTimer = 0;
    this.atomSlowMoTimer = 0;
    this._slowMoCooldownUntil = 0;
    this._nearMissRewardCdUntil = 0;
    this.salvageVacuumTimer = 0;
    this.lastStandUsed = false;
    this.lastStandTimer = 0;
    this.styleScore = 0;
    this.tsarChargeKills = 0;
    this.wingmanComms = null;
    this.hangarEquipPulseTimer = 0;
    this._commsCooldownUntil = 0;
    this.goldenCourier = null;
    this._courierCooldown = 26;
    this.mysteryCrate = null;
    this._mysteryCrateCooldown = 34;
    this._shadowAceSpawnedThisRun = false;
    this._corruptedBountyTimer = 0;
    this._runKillCountForMastery = 0;
    this._runBossCountForMastery = 0;
    this.activeSetBonus = null;
    this.heroicModifier = 'none';
    this.levelExtractPortal = null;
    this.overchargePortal = null;
    this.overchargeNextWave = false;
    this.isTestFlight = false;
    this.nearMissCount = 0;
    this._nearMissStreak = 0;
    this._nearMissStreakTimer = 0;
    this.damageTakenThisRun = 0;
    this.bonusScrapEarned = 0;
    this.grazeArcs = [];
    this.plasmaWakes = [];
    this.phaseBlades = [];
    this.atomChainBlasts = [];
    this.unlockedMilestones = new Set();
    this.milestoneUnlockBanner = null;
    this.activeSynergies = new Set();
    this.pickedWaveUpgradeIds = new Set();
    this.envHazards = [];
    this.envHazardCooldown = 14.0;
    this.deathSeqTimer = 0;
    this.deathSeqMax = 0;
    this.bossKillSeqTimer = 0;
    this.scrapCountAnimTimer = 0;
    this._lastMusicLowHp = false;
    this._lastSrAnnouncement = '';
    this._abandonConfirmUntil = 0;
    this.shotsFiredThisRun = 0;
    this.shotsHitThisRun = 0;
    this.dashUsesThisRun = 0;
    this.totalDashesAttempted = 0;
    this.wave1MoveTime = 0;
    this.wave1Elapsed = 0;
    this._usedAtomUsefully = false;
    this._bossBombPrimerGranted = false;
    this._recentAtomCasts = [];
    this._nearCollisionWarnCd = 0;
    this._laserSparkTimer = 0;
    this.spawnPortals = [];
    this.dangerZones = [];
    this.bossBombs = [];
    this.waveChoiceOffer = null;
    this.waveChoiceAbsorb = null;
    this.lastWaveChoiceIds = [];
    this.waveEnemySpeedMult = 1.0;
    this.scoreMultiplierBonus = 0;
    this.perfectWavesThisRun = 0;
    this.damageTakenThisWave = false;
    this.waveDamageTakenAmount = 0;
    this.waveBossBombsNeutralized = 0;
    this.waveBossBombsMissed = 0;
    this.bossBombsNeutralizedThisRun = 0;
    this.waveStartAtomCount = 1;
    this._firstMajorBossTsarGranted = false;
    this._lastAtomContext = null;
    this.lastScrapEarned = 0;
    this.continueUsedThisRun = false;
    this.continueOfferTimer = 0;
    this._lastContinueTickSec = 0;
    this.displayScore = 0;
    this._initialBestScore = 0;
    this._newRecordAnnounced = false;
    this.newRecordFlashTimer = 0;
    this.activeToast = null;
    this._activeMsg = null;
    this._msgQueue = [];
    this.arcadeCallout = null;
    this.goTally = null;
    this.titleIdleTimer = 0;
    this.titleAttractFade = 0;
    this.bossDeathQueue = [];
    this._demoActionTimer = 3.5;
    this._demoAtomTimer = 14.0;
    this.seenEnemyTypes = new Set();

    // Ship Hangar & Pause Menu UI state
    this.hangarTab = 'weapons';
    this.pauseTab = 'loadout';
    this.pauseAdvancedOpen = false;
    this.hangarSelectedId = Storage.getHangarLoadout?.().weapon || 'standard';
    this.hangarConfirmId = null;
    this.hangarReplacePassivePrompt = null;
    this.hangarPreviewBolts = [];
    this.hangarPreviewHits = [];
    this.hangarPreviewHitFlash = 0;
    this.sectorClearModal = null;

    this.lowHpAlarmTimer = 0;
    this.desktopControlsTimer = 8.0;
    this.moveGestureHintTimer = 0;
    this.moveGestureMaxTimer = 5.5;

    this.tutorialCompleted = Storage.isTutorialCompleted?.() || false;
    this.tutorialStep = 0;
    this.activeTutorialHint = null;
    this.dashTutorialActive = false;
    this.dashTutorialSpawned = false;
    this.dashTutorialDone = Boolean(this.tutorialCompleted);
    this.atomTutorialActive = false;
    this.atomTutorialTimer = 0;
    this.sectorTransitionTimer = 0;
    this.cadetDepletedFlashTimer = 0;
    this._cadetDepletedShown = false;
    this.atomEmptyFlashTimer = 0;
    this.dashEmptyFlashTimer = 0;
    this.tsarEmptyFlashTimer = 0;
    this._atomReadyCalloutCount = 0;
    this._tsarReadyCalloutCount = 0;
    this._toastQueue = [];
    this._hasPickedPauseTabThisRun = false;
    this.hudCompactState = 'FULL';
    this.hudCombatTimer = 0;
    this.hudForceFullTimer = 0;
    this.hudFirstKillSeen = false;
    this.hudLowLifeKeepVisible = false;
    this.tacticalSpeedBoostTimer = 0;
    this.tacticalSpeedCooldown = 0;
    this.pauseScrollY = 0;
    this._pendingAtomLimitTip = false;
    this._tipFirstDashShown = false;
    this._tipFirstCoinShown = false;
    this._tipFirstAtomShown = false;
    this.bossBombHintTimer = 0;
    this.activeCombatTip = null;
    this.enemiesKilledThisRun = 0;
    this.bossKillsThisRun = 0;
    this.bossAttemptsThisRun = 0;
    this.runSurvivalSeconds = 0;
    this._survivalBeaconBucket = 0;
    this.dashUsesThisRun = 0;
    this.perfectDodgesThisRun = 0;
    this.atomUsesThisRun = 0;
    this.salvageVacuumTimer = 0;
    this.lastStandUsed = false;
    this.lastStandTimer = 0;
    this.styleScore = 0;
    this.tsarChargeKills = 0;
    this.wingmanComms = null;
    this.hangarEquipPulseTimer = 0;
    this._commsCooldownUntil = 0;
    this.goldenCourier = null;
    this._courierCooldown = 26;
    this.mysteryCrate = null;
    this._mysteryCrateCooldown = 34;
    this._shadowAceSpawnedThisRun = false;
    this._corruptedBountyTimer = 0;
    this._runKillCountForMastery = 0;
    this._runBossCountForMastery = 0;
    this.activeSetBonus = null;
    this.heroicModifier = 'none';
    this.levelExtractPortal = null;
    this.overchargePortal = null;
    this.overchargeNextWave = false;
    this.difficultyMode = 'normal';
    this.gameMode = 'standard';
    this.scoresDifficultyTab = 'normal';
    this.globalLeaderboard = null;
    this.globalLeaderboardStatus = 'idle'; // 'idle' | 'loading' | 'live' | 'offline'
    this.lastDamageSource = 'HOSTILE COMBAT';
    this.terminatedBy = 'HOSTILE COMBAT';

    this.highScores = Storage.getHighScores(this.difficultyMode);
    this.enteringInitials = false;
    this.playerInitials = '';
    this.achievementBanner = null;
    if (Array.isArray(this.hudFlyers)) this.hudFlyers.length = 0;
    else this.hudFlyers = [];

    this._demoSpawnTimer = 0.6;
    this._demoAngle = 0;

    this.loop = new GameLoop(
      (dt) => this._fixedUpdate(dt),
      (alpha, fps) => this._render(alpha, fps)
    );
    this._lastHealthyRenderAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this._renderRecoveryCount = 0;
    this.loop.onRenderHealthy = () => {
      this._lastHealthyRenderAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
      this._renderRecoveryCount = 0;
    };
    this.loop.onRenderWatchdogStall = (reason, err) => {
      this.recoverFromRenderFailure?.(reason, err);
    };
    this.loop.setTargetFps?.(Storage.getBatterySaver?.() ? 30 : 60);
    this.loop.reducedMotion = Boolean(Storage.getReducedMotion?.());
    const cpuCores = typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 8) : 8;
    const isLowCoreDevice = cpuCores > 0 && cpuCores <= 4;
    if (isLowCoreDevice && Storage.getAdaptiveVfx?.() !== false) {
      this.loop.vfxBudgetScale = 0.72;
      this.particles?.setVfxBudget?.(0.72);
    }
    this._thermalBatterySaver = false;
    this.loop.onVfxBudgetChange = (scale) => {
      if (Storage.getAdaptiveVfx?.() === false) {
        this.particles?.setVfxBudget?.(1.0);
        return;
      }
      const isNarrowMob = (this.renderer?.width || 1280) <= 860;
      const denseLoad = (this.enemies?.length || 0) + (this.projectiles?.active?.length || 0) > 48;
      let mobCap = isNarrowMob && denseLoad ? Math.min(scale, 0.72) : scale;
      if (this._thermalBatterySaver) {
        mobCap = Math.min(mobCap, 0.55);
      }
      this.particles?.setVfxBudget?.(mobCap);
    };
    this.setThermalBatterySaver = (enabled) => {
      this._thermalBatterySaver = Boolean(enabled);
      this.loop.onVfxBudgetChange?.(this.loop.vfxBudgetScale || 1.0);
    };
    this.loop.onAutoPerfChange = (reduced) => {
      const userLow = (Storage.getVfxTier?.() || 'HIGH') === 'LOW';
      this.renderer.autoPerfReduced = Boolean(reduced);
      this.background?.setPerformanceMode?.(Boolean(reduced || userLow));
      this.particles?.setPerformanceMode?.(Boolean(reduced || userLow));
      this.envFx?.setPerformanceMode?.(Boolean(reduced || userLow));
      this.renderer?.graphics?.updatePerfMetrics?.(this.loop.fps, {
        autoPerfReduced: Boolean(reduced),
        vfxTier: this.renderer?.vfxTier || 'HIGH',
      });
      if (reduced && !userLow && !this._autoPerfToastShown) {
        this._autoPerfToastShown = true;
        this.showToast?.('⚙ VFX AUTO-SCALED FOR 60 FPS (RESTORE IN PAUSE)', '#fbbf24', 2.2);
      }
    };
  }

  start() {
    if (this._started) return;
    this._started = true;
    this.gameMode = Storage.getLastPlayedMode?.() || this.gameMode || 'standard';
    this.renderer.resize();
    this.background.resize(this.renderer.width, this.renderer.height);
    this.particles?.setViewportBounds?.(this.renderer.width, this.renderer.height);
    this.monetization?.init?.();
    const dailyBonus = Storage.claimDailyStreak?.();
    if (dailyBonus?.claimed && dailyBonus.bonusScrap > 0) {
      this.sound?.playUpgrade?.();
      this.particles?.spawnSparks?.(this.renderer.width * 0.5, this.renderer.height * 0.25, '#ffd700', dailyBonus.milestoneCrate > 0 ? 28 : 14, 240, 2.4);
      if (dailyBonus.milestoneCrate > 0) {
        this.particles?.spawnShockwave?.(this.renderer.width * 0.5, this.renderer.height * 0.28, '#fbbf24', 180, 3.2);
        this.showToast?.(`🎁 DAY ${dailyBonus.streak} MILESTONE CRATE! +⬡ ${dailyBonus.bonusScrap} SCRAP!`, '#42ff9e', 3.8);
      } else {
        this.showToast?.(`★ DAY ${dailyBonus.streak} LOGIN BONUS: +⬡ ${dailyBonus.bonusScrap} SCRAP!`, '#fbbf24', 3.4);
      }
    } else if (
      typeof localStorage !== 'undefined' &&
      !localStorage.getItem?.(Storage.VFX_TIER_KEY) &&
      (Storage.getVfxTier?.() || 'MED') === 'LOW'
    ) {
      this.showToast?.('⚙ VFX AUTO-SET TO LOW FOR 60 FPS — CHANGE IN SETTINGS', '#fbbf24', 3.4);
    } else if (
      this.renderer?._isTouchPlatform?.() &&
      this.renderer.height > this.renderer.width &&
      !(Storage.getCareerStats?.()?.totalRuns > 1)
    ) {
      this.showToast?.('📱 TIP: TAP ⛶ FOR FULLSCREEN OR ROTATE FOR WIDE VIEW', '#38f2ff', 3.0);
    }

    const saved = Storage.getActiveSession?.();
    const hasProgressInSave = Boolean(
      saved &&
      ((saved.wave || 1) > 1 || (saved.score || 0) > 0 || (saved.enemiesKilledThisRun || 0) > 0)
    );
    const hasResumableRun = Boolean(
      saved &&
      typeof saved.score === 'number' &&
      typeof saved.wave === 'number' &&
      saved.wave >= 1 &&
      (saved.player?.hp ?? 1) > 0 &&
      hasProgressInSave
    );

    if (hasResumableRun) {
      this.startGame(true, Boolean(saved.dailyChallengeId), true);
    } else {
      this._setupTitleDemo();
      this._syncAudioState();
      this.onHudSync?.();
      // Auto-open What's New once per version bump for returning pilots (M6)
      const careerRuns = Storage.getCareerStats?.()?.totalRuns || 0;
      const curVerBoot = String(this.appUpdateCurrentVersion || '1.2.54').replace(/^v/i, '');
      if (careerRuns >= 1 && Storage.getSeenPatchNotesVersion?.() !== curVerBoot) {
        this.titlePatchNotesOpen = true;
      }
    }
    try {
      this.renderer?.render?.(this, 60);
    } catch (_) { }

    if (typeof window !== 'undefined') {
      const enterBackground = () => {
        this.sound?.suspend?.();
        if (this.state === 'PLAYING') {
          this.pauseGame();
        } else {
          this._saveSession();
        }
        this.loop?.setBackgrounded?.(true);
      };
      const exitBackground = () => {
        this._lastHealthyRenderAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        this.sound?.resume?.();
        this.loop?.setBackgrounded?.(false);
        this.loop?.ensureRunning?.();
      };
      window.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          enterBackground();
        } else {
          exitBackground();
        }
      });
      window.addEventListener('blur', enterBackground);
      window.addEventListener('focus', exitBackground);
      window.addEventListener('pagehide', () => {
        this.sound?.suspend?.();
        this._saveSession();
        this.loop?.setBackgrounded?.(true);
      });
      window.addEventListener('beforeunload', () => {
        this._saveSession();
      });
      window.addEventListener('aetherAppBackground', enterBackground);
      window.addEventListener('aetherAppForeground', exitBackground);
    }

    this.loop.start();
  }

  resize() {
    this.renderer.resize();
    this.background.resize(this.renderer.width, this.renderer.height);
    this.camera?.resize(this.renderer.width, this.renderer.height);
    try {
      this.renderer?.render?.(this, this.loop?.fps || 60);
    } catch (_) { }
  }

  startGame(resume = false, dailyChallengeMode = false, startPaused = false, options = null) {
    if (!resume && (this.state === 'PLAYING' || this.state === 'PAUSED')) {
      const banked = this._settleRunPoints?.() || 0;
      if (banked > 0) {
        this.analytics?.syncUpgrades?.({
          pendingPoints: Storage.getPendingScrapSync?.() || banked,
          hangarUnlocks: Storage.getHangarUnlocks?.() || [],
          hangarLoadout: Storage.getHangarLoadout?.() || null,
        });
      }
    }
    this._runPointsSettled = false;
    this.lastMissionReport = null;
    this.isBossPractice = Boolean(options?.bossPractice);
    this.isPracticeMode = Boolean(options?.practiceMode);
    this.revivedThisRun = false;
    this.scrapDoubledThisRun = false;
    const saved = resume ? (this.suspendedRun || Storage.getActiveSession()) : null;
    const isValid = Boolean(
      saved &&
      typeof saved.score === 'number' &&
      typeof saved.wave === 'number' &&
      saved.wave >= 1
    );
    this.suspendedRun = null;
    if (!isValid) {
      Storage.clearActiveSession?.();
    }
    this._alreadySettledScrap = isValid ? (saved.bankedScrap || 0) : 0;
    if (isValid && saved.difficultyMode) this.difficultyMode = saved.difficultyMode;
    if (isValid && saved.gameMode) this.gameMode = saved.gameMode;
    if (isValid && typeof saved.campaignLevel === 'number') this.campaignLevel = saved.campaignLevel;
    Storage.setLastPlayedMode?.(dailyChallengeMode ? 'daily' : (this.gameMode || 'standard'));

    this.state = isValid && startPaused ? 'PAUSED' : 'PLAYING';
    this.titleSubscreen = null;
    this.titleQuickLoadoutOpen = false;
    this.titleModeSelectOpen = false;
    this.pauseTab = 'loadout';
    this.score = isValid ? saved.score : 0;
    this.displayScore = this.score;
    this._initialBestScore = Math.max(
      this.highScores?.[0]?.score || 0,
      Storage.getBestScore?.() || 0
    );
    this._newRecordAnnounced = false;
    this.newRecordFlashTimer = 0;
    this.activeToast = null;
    this._activeMsg = null;
    this._msgQueue = [];
    this.arcadeCallout = null;
    this.goTally = null;
    this._lastContinueTickSec = 0;
    this.titleIdleTimer = 0;
    this.titleAttractFade = 0;
    this.waveStartScore = isValid && typeof saved.waveStartScore === 'number' ? saved.waveStartScore : this.score;
    this.combo = isValid && typeof saved.combo === 'number' ? Math.max(1, saved.combo) : 1;
    this.waveComboPeak = isValid && typeof saved.waveComboPeak === 'number' ? Math.max(1, saved.waveComboPeak) : 1;
    this.maxCombo = isValid ? (saved.maxCombo || 1) : 1;
    this.comboTimer = isValid && typeof saved.comboTimer === 'number' ? saved.comboTimer : 0;
    this.doubleBonusTimer = this.doubleBonusInterval;
    this.nukeFlashTimer = 0;
    this.bossArrivalTimer = 0;
    this._doomsdayBannerTimer = 0;
    this.defuseProtectedTimer = 0;
    this.mushroomBlast = null;
    this.nuclearMissile = null;
    this.tsarBomba = null;
    this._buyingBombInFlight = false;
    this._pendingBombBuy = null;
    this._pauseBombMsg = '';
    this.tsarWakeFlash = 0;
    this.tsarAftermathTimer = 0;
    this.tsarImpactBannerTimer = 0;
    this.tsarChargeKills = 0;
    this.atomChargeTimer = 0;
    this.atomFiredFlashTimer = 0;
    this._usedAtomUsefully = false;
    this._bossBombPrimerGranted = false;
    this._recentAtomCasts = [];
    this._nearCollisionWarnCd = 0;
    this.atomResidualField = null;
    this._abilitySafeWindowTimer = 0;
    this._isOnboardingRun = ((Storage.getCareerStats?.()?.totalRuns || 0) <= 1);
    this._runTipsShown = new Set();
    this.chromaticTimer = 0;
    this.waveScanBurstTimer = 0;
    this.waveHeatHazeTimer = 0;
    this.eliteHerald = null;
    this._pendingUnlockThreatName = null;
    this._pendingUnlockThreatTimer = 0;
    this.weaponSwitchFlashTimer = 0;
    this.dashReadyFlashTimer = 0;
    this.atomReadyFlashTimer = 0;
    this.lowHpPulseTimer = 0;
    this.damageDirectionIndicator = null;
    this.pickupEdgeGlow = { timer: 0, maxTimer: 0.55, color: '#38f2ff' };
    this.comboEdgeGlow = { timer: 0, maxTimer: 0.42, color: '#00f0ff', intensity: 0 };
    this.comboPopScaleTimer = 0;
    this.comboTierPulseTimer = 0;
    this.perfectDodgeSlowMoTimer = 0;
    this.flowStateTimer = 0;
    this.feverMeter = 0;
    this.feverTimer = 0;
    this._runStartBestScore = 0;
    this._nearRecordNotified = false;
    this._newRecordAnnounced = false;
    this._comebackBoostApplied = false;
    this._flowSparkAccum = 0;
    this.dashBulletTimeTimer = 0;
    this.atomSlowZoneTimer = 0;
    this._atomSlowOrigin = null;
    this.combatQuietTimer = 1.5;
    this.combatUiAlpha = 1.0;
    this.screenFlash = { timer: 0, maxTimer: 0.08, color: '#00f0ff', alpha: 0 };
    this.waveFlashAlpha = 0;
    this.waveFlashColor = 'cyan';
    this.waveCompleteBanner = null;
    this.challengingStage = null;
    this._prevHpBelowMax = false;
    this.waveDisplayProgress = 0;
    this.killProgressPulse = 0;
    this._multiKillCount = 0;
    this._multiKillTimer = 0;
    this.waveCompleteSlowMoTimer = 0;
    this._waveCompletionTriggeredForWave = 0;
    this.dashSpeedLinesTimer = 0;
    this.atomSlowMoTimer = 0;
    this._slowMoCooldownUntil = 0;
    this._nearMissRewardCdUntil = 0;
    this._applyHudScalePref?.();
    this.salvageVacuumTimer = 0;
    this.lastStandUsed = false;
    this.lastStandTimer = 0;
    this.styleScore = 0;
    this.wingmanComms = null;
    this.hangarEquipPulseTimer = 0;
    this._commsCooldownUntil = 0;
    this.goldenCourier = null;
    this._courierCooldown = 26;
    this.mysteryCrate = null;
    this._mysteryCrateCooldown = 34;
    this._shadowAceSpawnedThisRun = false;
    this._corruptedBountyTimer = 0;
    this._runKillCountForMastery = 0;
    this._runBossCountForMastery = 0;
    this.activeSetBonus = null;
    this.heroicModifier = 'none';
    this.levelExtractPortal = null;
    this.overchargePortal = null;
    this.overchargeNextWave = false;
    this.nearMissCount = isValid && typeof saved.nearMissCount === 'number' ? saved.nearMissCount : 0;
    this._nearMissStreak = 0;
    this._nearMissStreakTimer = 0;
    this.tacticalSpeedBoostTimer = 0;
    this.tacticalSpeedCooldown = 0;
    this.damageTakenThisRun = isValid && typeof saved.damageTakenThisRun === 'number' ? saved.damageTakenThisRun : 0;
    this.bonusScrapEarned = isValid && typeof saved.bonusScrapEarned === 'number' ? saved.bonusScrapEarned : 0;
    this.envHazards = [];
    this.envHazardCooldown = 14.0;
    this.deathSeqTimer = 0;
    this.deathSeqMax = 0;
    this.bossKillSeqTimer = 0;
    this.scrapCountAnimTimer = 0;
    this._lastMusicLowHp = false;
    this._lastSrAnnouncement = '';
    this._abandonConfirmUntil = 0;
    this.shotsFiredThisRun = 0;
    this.shotsHitThisRun = 0;
    this.dashUsesThisRun = 0;
    this.totalDashesAttempted = 0;
    this.wave1MoveTime = 0;
    this.wave1Elapsed = 0;
    this._usedAtomUsefully = false;
    this._bossBombPrimerGranted = false;
    this._recentAtomCasts = [];
    this._nearCollisionWarnCd = 0;
    this.player._bombBayOpen = false;
    this.camera?.clearCinematicFocus?.();
    this._laserSparkTimer = 0;
    this._sessionSaveTimer = 1.5;
    this.enteringInitials = false;
    this.playerInitials = '';
    this.achievementBanner = null;
    if (Array.isArray(this.hudFlyers)) this.hudFlyers.length = 0;
    else this.hudFlyers = [];

    this.enemies.length = 0;
    this.boss = null;
    this.powerUps.length = 0;
    this.spawnPortals.length = 0;
    this.dangerZones.length = 0;
    this.bossBombs.length = 0;
    this.waveChoiceOffer = null;
    this.waveChoiceAbsorb = null;
    this.lastWaveChoiceIds = [];
    this.waveEnemySpeedMult = 1.0;
    this.scoreMultiplierBonus = 0;
    this.perfectWavesThisRun = isValid && typeof saved.perfectWavesThisRun === 'number' ? saved.perfectWavesThisRun : 0;
    this.damageTakenThisWave = false;
    this.waveDamageTakenAmount = 0;
    this.waveBossBombsNeutralized = 0;
    this.waveBossBombsMissed = 0;
    this.bossBombsNeutralizedThisRun = 0;
    this.waveStartAtomCount = 1;
    this._firstMajorBossTsarGranted = false;
    this._lastAtomContext = null;
    this.lastScrapEarned = 0;
    this.continueUsedThisRun = false;
    this.continueOfferTimer = 0;
    this._lastContinueTickSec = 0;
    this.displayScore = 0;
    this._initialBestScore = 0;
    this._newRecordAnnounced = false;
    this.newRecordFlashTimer = 0;
    this.activeToast = null;
    this._activeMsg = null;
    this._msgQueue = [];
    this.arcadeCallout = null;
    this.goTally = null;
    this.titleIdleTimer = 0;
    this.titleAttractFade = 0;
    this.bossDeathQueue = [];
    this._demoActionTimer = 3.5;
    this._demoAtomTimer = 14.0;
    this.seenEnemyTypes = new Set();
    this.projectiles.clear();
    this.particles.clear();
    this.mushroomBlast = null;
    this.nuclearMissile = null;

    this.enemiesKilledThisRun = isValid && typeof saved.enemiesKilledThisRun === 'number' ? saved.enemiesKilledThisRun : 0;
    this.bossKillsThisRun = isValid && typeof saved.bossKillsThisRun === 'number' ? saved.bossKillsThisRun : 0;
    this.biggestBombKills = 0;
    this.mostValuableKillScore = 0;
    this.mostValuableKillName = '';
    this.deathReplayFrames = [];
    this.deathReplayExpanded = false;
    this._replaySampleTimer = 0;
    this.lastDamagePos = null;
    this.bossAttemptsThisRun = 0;
    this.runSurvivalSeconds = 0;
    this._survivalBeaconBucket = 0;
    this.dashUsesThisRun = 0;
    this.perfectDodgesThisRun = 0;
    this.atomUsesThisRun = 0;
    this.salvageVacuumTimer = 0;
    this.lastStandUsed = false;
    this.lastStandTimer = 0;
    this.styleScore = 0;
    this.tsarChargeKills = isValid && typeof saved.tsarChargeKills === 'number' ? Math.max(0, Math.min(99, saved.tsarChargeKills)) : 0;
    this.wingmanComms = null;
    this.hangarEquipPulseTimer = 0;
    this._commsCooldownUntil = 0;
    this.goldenCourier = null;
    this._courierCooldown = 26;
    this.mysteryCrate = null;
    this._mysteryCrateCooldown = 34;
    this._shadowAceSpawnedThisRun = false;
    this._corruptedBountyTimer = 0;
    this._runKillCountForMastery = 0;
    this._runBossCountForMastery = 0;
    this.activeSetBonus = null;
    this.heroicModifier = 'none';
    this.levelExtractPortal = null;
    this.overchargePortal = null;
    this.overchargeNextWave = false;
    this.isTestFlight = false;
    this.coinsEarnedThisRun = 0;
    this.levelEnemiesTotal = 0;
    this.levelEnemiesKilled = 0;
    this.levelOrbsCollected = 0;
    this.grazeArcs = [];
    this.plasmaWakes = [];
    this.phaseBlades = [];
    this.atomChainBlasts = [];
    this.unlockedMilestones = new Set();
    this.milestoneUnlockBanner = null;
    this.activeSynergies = new Set();
    this.pickedWaveUpgradeIds = new Set();
    this.shipTrailId = Storage.getShipTrail?.() || 'ion_cyan';
    this.lastDamageSource = 'HOSTILE COMBAT';
    this.terminatedBy = 'HOSTILE COMBAT';
    this.tutorialCompleted = Storage.isTutorialCompleted?.() || false;
    this.tutorialStep = 0;
    this.activeTutorialHint = null;
    this.dashTutorialActive = false;
    this.dashTutorialSpawned = false;
    this.dashTutorialDone = Boolean(this.tutorialCompleted);
    this.atomTutorialActive = false;
    this.atomTutorialTimer = 0;
    this.sectorTransitionTimer = 0;
    this.cadetDepletedFlashTimer = 0;
    this._cadetDepletedShown = false;
    this.atomEmptyFlashTimer = 0;
    this.dashEmptyFlashTimer = 0;
    this.tsarEmptyFlashTimer = 0;
    this._atomReadyCalloutCount = 0;
    this._tsarReadyCalloutCount = 0;
    this._toastQueue = [];
    this._hasPickedPauseTabThisRun = false;
    this.hudCompactState = 'FULL';
    this.hudCombatTimer = 0;
    this.hudForceFullTimer = 0;
    this.hudFirstKillSeen = false;
    this.hudLowLifeKeepVisible = false;
    this.tacticalSpeedBoostTimer = 0;
    this.tacticalSpeedCooldown = 0;
    this.pauseScrollY = 0;
    this._pendingAtomLimitTip = false;
    this._tipFirstDashShown = false;
    this._tipFirstCoinShown = false;
    this._tipFirstAtomShown = false;
    this._firstHitDashHintShown = false;
    this._scrapPopCount = 0;
    this._miniBossPrewarnShown = false;
    this._comboTierPulsed = 0;
    this._pendingCadetBannerTimer = 0;
    this._gestureWaitTimer = 0;
    this._pendingCadetExpiredBanner = false;
    this.pauseSimpleMode = false;
    this.bossBombHintTimer = 0;
    this.activeCombatTip = null;
    this.lowHpAlarmTimer = 0;
    this.desktopControlsTimer = isValid ? 0 : ((Storage.getCareerStats?.()?.totalRuns || 0) >= 2 ? 6.0 : 12.0);
    const hideGestureGuide = Boolean(Storage.getHideMoveGesture?.() || Storage.isTutorialCompleted?.()) || this.input?.lastInputType === 'keyboard';
    const isFirstCareerRun = (Storage.getCareerStats?.()?.totalRuns || 0) === 0;
    this.moveGestureHintTimer = (!isFirstCareerRun || hideGestureGuide || (isValid && (saved?.wave || 1) > 1)) ? 0 : 6.5;
    this.moveGestureMaxTimer = 6.5;

    if (typeof document !== 'undefined' && document.activeElement && document.activeElement !== this.input?.canvas) {
      try { document.activeElement.blur?.(); } catch (_) { }
    }
    this.input?.resetRunStartInput?.();
    this.input?.canvas?.focus?.({ preventScroll: true });
    this.sectorTransitionTimer = isValid ? 0.45 : 0.68;
    this._cadetDepletedShown = false;
    this.cadetDepletedFlashTimer = 0;
    this.atomEmptyFlashTimer = 0;
    this.dashEmptyFlashTimer = 0;
    this.tsarEmptyFlashTimer = 0;
    this._atomReadyCalloutCount = 0;
    this._tsarReadyCalloutCount = 0;
    this.atomTutorialActive = false;
    this.atomTutorialTimer = 0;
    this._hasPickedPauseTabThisRun = false;
    this._toastQueue = [];
    this.player.reset(this.renderer.width / 2, this.renderer.height * 0.72);
    if (
      !isValid &&
      this.renderer?.width > 0 &&
      this.renderer?.height > this.renderer.width &&
      this.renderer.width < 640 &&
      !Storage.hasSeenRotateHint?.()
    ) {
      Storage.markRotateHintSeen?.();
      this._pendingPortraitHint = true;
    } else {
      this._pendingPortraitHint = false;
    }
    this.player.setSkin((isValid && saved.player?.skin) || Storage.getShipSkin?.() || 'cyan');
    this.player.applyHangarLoadout?.(Storage.getHangarLoadout?.() || {});

    const shipId = SHIP_IDENTITIES[this.shipIdentityId || 'interceptor'];
    if (shipId && !dailyChallengeMode) {
      this.player.maxHp = Math.max(25, Math.round(this.player.maxHp * shipId.hpMult));
      this.player.hp = this.player.maxHp;
      this.player.powerMultiplier = Math.min(2.75, Math.round(this.player.powerMultiplier * shipId.dmgMult * 100) / 100);
      this.player.speedMultiplier = Math.round((this.player.speedMultiplier || 1.0) * shipId.speedMult * 100) / 100;
      this.player.dashCooldownFactor = Math.round((this.player.dashCooldownFactor || 1.0) * shipId.dashCdMult * 100) / 100;
    }

    const activeSkin = this.player.skin || Storage.getShipSkin?.() || 'cyan';
    const mastery = Storage.getShipMastery?.(activeSkin) || { level: 1 };
    const masterySteps = Math.max(0, (mastery.level || 1) - 1);
    if (masterySteps > 0) {
      this.player.magnetMultiplier = Math.round(((this.player.magnetMultiplier || 1.0) * (1 + masterySteps * 0.03)) * 100) / 100;
      this.player.dashCooldownFactor = Math.round(((this.player.dashCooldownFactor || 1.0) * (1 - masterySteps * 0.03)) * 100) / 100;
    }

    const setBonus = !dailyChallengeMode ? Storage.getHangarSetBonus?.(Storage.getHangarLoadout?.() || {}, activeSkin) : null;
    this.activeSetBonus = setBonus || null;
    if (setBonus?.id) {
      if ((setBonus.dmgMult || 1) > 1) {
        this.player.powerMultiplier = Math.min(2.75, Math.round(((this.player.powerMultiplier || 1.0) * setBonus.dmgMult) * 100) / 100);
      }
      if (setBonus.id === 'phantom_velocity') {
        this.player.speedMultiplier = Math.round(((this.player.speedMultiplier || 1.0) * 1.08) * 100) / 100;
      }
      this.showToast?.(`✦ ${setBonus.name} (${setBonus.desc})`, '#38f2ff', 2.8, { queueIfBusy: true });
    }

    if (!dailyChallengeMode && this.gameMode === 'campaign' && !this.isPracticeMode) {
      this.heroicModifier = Storage.getHeroicModifier?.() || 'none';
    }
    if (!isValid && !dailyChallengeMode && this.gameMode === 'campaign' && !this.isPracticeMode && this.heroicModifier !== 'none') {
      if (this.heroicModifier === 'glass_hull') {
        this.player.maxHp = Math.max(15, Math.round((this.player.maxHp || 100) * 0.5));
        this.player.hp = this.player.maxHp;
        this.showToast?.('♦ HEROIC: GLASS HULL (-50% HP, +40% SCRAP)', '#fb7185', 2.8, { queueIfBusy: true });
      } else if (this.heroicModifier === 'hyper_swarm') {
        this.waveEnemySpeedMult = 1.25;
        this.showToast?.('♦ HEROIC: HYPER SWARM (+25% SPEED, +35% SCRAP)', '#fb7185', 2.8, { queueIfBusy: true });
      }
    }

    this.feverMeter = 0;
    this.feverTimer = 0;
    this._runStartBestScore = Storage.getBestScore?.() || 0;
    this._nearRecordNotified = false;
    this._newRecordAnnounced = false;
    this._comebackBoostApplied = false;
    if (!isValid && !this.isPracticeMode && !this.isTestFlight && !dailyChallengeMode && this.gameMode !== 'boss_rush' && Storage.consumeLossStreakBonus?.()) {
      this._comebackBoostApplied = true;
      this.player.maxHp = Math.min(240, (this.player.maxHp || 100) + 25);
      this.player.hp = this.player.maxHp;
      this.showToast?.('🛡 COMEBACK BOOST: +25 BONUS SHIELD — BACK IN THE FIGHT!', '#42ff9e', 2.6, { urgent: true });
    }

    const careerRunsLaunch = Storage.getCareerStats?.()?.totalRuns || 0;
    const isBeginnerRun = careerRunsLaunch < 3 && !dailyChallengeMode && !isValid;
    this.cadetShieldGranted = isBeginnerRun;
    this._cadetMaxProtectedWave = careerRunsLaunch === 0 ? 3 : 2;
    this.cadetShieldCharges = isBeginnerRun ? (careerRunsLaunch === 0 ? 2 : 1) : 0;
    this._cadetPrewarnShown = false;
    if (careerRunsLaunch === 0 && !dailyChallengeMode && !isValid && this.player) {
      this.player.dashCharges = (this.player.dashCharges || 2) + 1;
    }
    if (isBeginnerRun && this.player) {
      if (!startPaused && this.waveManager?.wave === 1) {
        // Strict exclusive sequence on W1 launch: Wave title -> Cadet Shield -> Drag coach (zero simultaneous stack)
        const bannerLeft = Math.max(0.95, this.waveManager?.bannerTimer || 1.8);
        this._pendingCadetBannerTimer = bannerLeft + 0.12;
        this._gestureWaitTimer = this.moveGestureHintTimer > 0 ? this._pendingCadetBannerTimer + 1.85 : 0;
      } else {
        this.showToast?.('🛡 CADET SHIELD ACTIVE (PROTECTS WAVES 1–2)', '#38f2ff', 2.4, { queueIfBusy: true });
      }
    }

    // Apply earned Campaign milestone reward tokens (bounded, deterministic; excluded from Daily Challenge)
    if (!dailyChallengeMode) {
      const rewardTokens = new Set(Storage.getCampaignProgress?.().rewardUnlocks || []);
      if (rewardTokens.has('weapon:pulse_shot')) {
        this.player.fireRateMult = Math.round(((this.player.fireRateMult || 1.0) + 0.04) * 100) / 100;
      }
      if (rewardTokens.has('perk:phase_shield')) {
        this.player.maxHp = Math.min(220, (this.player.maxHp || 100) + 8);
        this.player.hp = this.player.maxHp;
      }
      if (rewardTokens.has('ability:gravity_bomb_plus')) {
        this.player.atomRadiusMult = Math.round(((this.player.atomRadiusMult || 1.0) + 0.14) * 100) / 100;
      } else if (rewardTokens.has('ability:gravity_bomb')) {
        this.player.atomRadiusMult = Math.round(((this.player.atomRadiusMult || 1.0) + 0.08) * 100) / 100;
      }
      if (rewardTokens.has('weapon:chain_lightning_plus')) {
        this.player.powerMultiplier = Math.min(2.75, Math.round(((this.player.powerMultiplier || 1.0) + 0.07) * 100) / 100);
      } else if (rewardTokens.has('weapon:chain_lightning')) {
        this.player.powerMultiplier = Math.min(2.75, Math.round(((this.player.powerMultiplier || 1.0) + 0.04) * 100) / 100);
      }
      if (rewardTokens.has('ability:time_surge_plus')) {
        this.player.dashCooldownFactor = Math.max(0.55, Math.round((this.player.dashCooldownFactor || 1.0) * 0.90 * 100) / 100);
      } else if (rewardTokens.has('ability:time_surge')) {
        this.player.dashCooldownFactor = Math.max(0.55, Math.round((this.player.dashCooldownFactor || 1.0) * 0.94 * 100) / 100);
      }
      if (rewardTokens.has('weapon:repair_breaker') || rewardTokens.has('weapon:aether_plus')) {
        this.player.powerMultiplier = Math.min(2.75, Math.round(((this.player.powerMultiplier || 1.0) + 0.05) * 100) / 100);
      }
    }

    this.dailyChallenge = dailyChallengeMode ? (Storage.getDailyChallenge?.() || null) : null;
    if (this.dailyChallenge) {
      if (this.dailyChallenge.speedMult) {
        this.player.speedMultiplier = this.dailyChallenge.speedMult;
      }
      if (this.dailyChallenge.id === 'glass_cannon') {
        this.player.maxHp = 50;
        this.player.hp = 50;
        this.player.powerMultiplier = 1.5;
      }
      if (this.dailyChallenge.atomRadiusMult) {
        this.player.atomRadiusMult = Math.round(((this.player.atomRadiusMult || 1.0) * this.dailyChallenge.atomRadiusMult) * 100) / 100;
      }
      if (this.dailyChallenge.fireRateMult) {
        this.player.fireRateMult = Math.round(((this.player.fireRateMult || 1.0) * this.dailyChallenge.fireRateMult) * 100) / 100;
      }
      if (this.dailyChallenge.forceLaser) {
        this.player.forceLaserOnly = true;
        this.player.weaponMode = 'laser';
        this.player.laserTimer = Math.max(this.player.laserTimer || 0, 1.0);
      }
      if (this.dailyChallenge.extraPierce) {
        this.player.extraPierce = (this.player.extraPierce || 0) + this.dailyChallenge.extraPierce;
      }
      if (this.dailyChallenge.magnetMult) {
        this.player.magnetMultiplier = (this.player.magnetMultiplier || 1.0) * this.dailyChallenge.magnetMult;
      }
      if (this.dailyChallenge.dashCooldownFactor) {
        this.player.dashCooldownFactor = (this.player.dashCooldownFactor || 1.0) * this.dailyChallenge.dashCooldownFactor;
      }
      if (!isValid && !startPaused) {
        this.showToast(`⚡ DAILY MUTATOR: ${this.dailyChallenge.name} — ${this.dailyChallenge.desc}`, '#fbbf24', 3.4);
      }
    }
    if (isValid && saved.upgrades) {
      this.player.spreadTier = 0;
      this.player.extraSpreadShots = 0;
      if (typeof saved.upgrades.overdriveTier === 'number') {
        this.player.overdriveTier = saved.upgrades.overdriveTier;
      }
    }

    if (isValid && saved.player) {
      const sp = saved.player;
      const rw = Math.max(320, this.renderer.width || 640);
      const rh = Math.max(240, this.renderer.height || 480);
      if (typeof sp.x === 'number') this.player.x = Math.max(24, Math.min(rw - 24, sp.x));
      if (typeof sp.y === 'number') this.player.y = Math.max(24, Math.min(rh - 24, sp.y));
      if (typeof sp.maxHp === 'number') this.player.maxHp = Math.max(25, sp.maxHp);
      if (typeof sp.hp === 'number') this.player.hp = Math.max(1, Math.min(this.player.maxHp, sp.hp));
      this.player.storedHp = 0;
      this.player.spreadTier = 0;
      this.player.extraSpreadShots = 0;
      if (typeof sp.overdriveTier === 'number') this.player.overdriveTier = sp.overdriveTier;
      if (typeof sp.powerMultiplier === 'number') this.player.powerMultiplier = sp.powerMultiplier;
      if (typeof sp.bossKillPowerStacks === 'number') this.player.bossKillPowerStacks = sp.bossKillPowerStacks;
      if (sp.weaponMode) this.player.weaponMode = sp.weaponMode;
      if (typeof sp.doubleFireTimer === 'number') this.player.doubleFireTimer = sp.doubleFireTimer;
      if (typeof sp.missileTimer === 'number') this.player.missileTimer = sp.missileTimer;
      if (typeof sp.laserTimer === 'number') this.player.laserTimer = sp.laserTimer;
      if (typeof sp.nukeCount === 'number') this.player.nukeCount = sp.nukeCount;
      if (typeof sp.tsarBombaCount === 'number') this.player.tsarBombaCount = sp.tsarBombaCount;
      if (typeof sp.dashCharges === 'number') this.player.dashCharges = sp.dashCharges;
      if (typeof sp.atomCooldown === 'number') this.player.atomCooldown = sp.atomCooldown;
      if (typeof sp.atomWaveUsed === 'number') this.player.atomWaveUsed = sp.atomWaveUsed;
      if (typeof sp.atomRegenTimer === 'number') this.player.atomRegenTimer = sp.atomRegenTimer;
      if (typeof sp.extraPierce === 'number') this.player.extraPierce = sp.extraPierce;
      if (typeof sp.fireRateMult === 'number') this.player.fireRateMult = sp.fireRateMult;
      if (typeof sp.heatBuildupMult === 'number') this.player.heatBuildupMult = sp.heatBuildupMult;
      if (typeof sp.dashCooldownFactor === 'number') this.player.dashCooldownFactor = sp.dashCooldownFactor;
      if (typeof sp.collisionDamageMult === 'number') this.player.collisionDamageMult = sp.collisionDamageMult;
      if (typeof sp.magnetMultiplier === 'number') this.player.magnetMultiplier = sp.magnetMultiplier;
      if (typeof sp.comboDecayMult === 'number') this.player.comboDecayMult = sp.comboDecayMult;
      if (typeof sp.scannerBoost === 'boolean') this.player.scannerBoost = sp.scannerBoost;
      if (typeof sp.atomCooldownReduction === 'number') this.player.atomCooldownReduction = sp.atomCooldownReduction;
      if (typeof sp.overclockCoreRisk === 'boolean') this.player.overclockCoreRisk = sp.overclockCoreRisk;
      if (typeof sp.weaponOverclockWaves === 'number') this.player.weaponOverclockWaves = sp.weaponOverclockWaves;
      if (typeof sp.weaponOverclockBonus === 'number') this.player.weaponOverclockBonus = sp.weaponOverclockBonus;
      if (typeof sp.emergencyRepairUsed === 'boolean') this.player.emergencyRepairUsed = sp.emergencyRepairUsed;
    }

    if (resume) {
      this.player.perks = Array.isArray(saved?.player?.perks)
        ? [...saved.player.perks]
        : (Storage.getActivePerks?.() || []);
      Storage.setActivePerks?.(this.player.perks);
    } else {
      this.player.perks = [];
      this.perksReady = 0;
      this.perkDraftInputTimer = 0;
      this.perkResumeRampTimer = 0;
      this.perkRerollsLeft = 2;
      Storage.clearActivePerks?.();
    }

    if (dailyChallengeMode) {
      this.gameMode = 'daily';
    }
    if (options?.practiceMode && (options?.campaignLevelOverride || options?.waveOverride)) {
      this.gameMode = 'campaign';
    }
    const useCampaignLevel = Boolean(options?.useCampaignLevel);
    if (!isValid && !dailyChallengeMode && this.gameMode === 'campaign' && !useCampaignLevel) {
      this.campaignLevel = 1;
      this.campaignWorldView = 1;
      Storage.setSelectedLevel?.(1);
    }
    const startWave = isValid
      ? saved.wave
      : options?.waveOverride
        ? Math.max(1, Math.min(50, Number(options.waveOverride) || 1))
        : (this.gameMode === 'campaign' && useCampaignLevel)
          ? Math.max(1, Math.min(50, options?.campaignLevelOverride || this.campaignLevel || 1))
          : 1;
    if (!isValid && options?.campaignLevelOverride) {
      this.campaignLevel = startWave;
    }
    this.player.currentWave = startWave;
    if (!isValid) {
      this.player.resetWaveOrdnance?.(startWave);
      if (dailyChallengeMode && this.dailyChallenge?.extraAtoms) {
        this.player.nukeCount = (this.player.nukeCount || 0) + this.dailyChallenge.extraAtoms;
      }
      if (!this.isTestFlight && startWave === 1 && !this.isBossPractice) {
        this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, 1.0);
        if (!Storage.hasSeenAtomTip?.()) {
          this._pendingAtomLimitTip = true;
        }
      }
    }
    this.waveManager.setRunConfig?.(this.difficultyMode, this.gameMode);
    this.waveManager.reset();
    this.waveManager.startWave(startWave);
    this.renderer?.prewarmSectorSprites?.(startWave);
    if (!isValid && this.waveManager.directorEval?.atomCooldownMult) {
      this.player.atomDifficultyCooldownMult = this.waveManager.directorEval.atomCooldownMult;
    }
    this.waveStartAtomCount = this.player.nukeCount || 1;
    this._syncLevelObjectiveTotals();
    this._applyWaveIdentityPresentation?.(startWave, !startPaused && !this.isTestFlight);

    if (isValid && saved.waveState) {
      const ws = saved.waveState;
      this.waveManager.isBossWave = Boolean(ws.isBossWave);
      if (typeof ws.waveTimer === 'number') this.waveManager.waveTimer = ws.waveTimer;
      if (typeof ws.pressureSpikePending === 'boolean') this.waveManager.pressureSpikePending = ws.pressureSpikePending;
      if (typeof ws._bossSpawned === 'boolean') this.waveManager._bossSpawned = ws._bossSpawned;
      if (typeof ws._spawnTimer === 'number') this.waveManager._spawnTimer = ws._spawnTimer;
      if (typeof ws._waveMaxBatches === 'number') this.waveManager._waveMaxBatches = ws._waveMaxBatches;
      if (typeof ws.densityScale === 'number') this.waveManager.densityScale = ws.densityScale;
      if (Array.isArray(ws.spawnQueue)) {
        this.waveManager._spawnQueue = ws.spawnQueue.map((entry) => ({ ...entry }));
      }
      this.waveManager.bannerTimer = 0;
    }

    if (isValid && Array.isArray(saved.enemies)) {
      const rw = Math.max(320, this.renderer.width || 640);
      const rh = Math.max(240, this.renderer.height || 480);
      for (const se of saved.enemies) {
        if (!se || !se.type) continue;
        const ex = Math.max(24, Math.min(rw - 24, se.x ?? rw / 2));
        const ey = Math.max(24, Math.min(rh - 24, se.y ?? 120));
        const enemy = new Enemy(se.type, ex, ey, startWave, {
          ...(se.opts || {}),
          isElite: Boolean(se.isElite),
          eliteTitle: se.eliteTitle,
        });
        if (typeof se.maxHp === 'number') enemy.maxHp = se.maxHp;
        if (typeof se.hp === 'number') enemy.hp = Math.max(1, Math.min(enemy.maxHp, se.hp));
        if (typeof se.shieldHp === 'number') enemy.shieldHp = Math.max(0, se.shieldHp);
        if (typeof se.shieldMaxHp === 'number') enemy.shieldMaxHp = se.shieldMaxHp;
        if (typeof se.angle === 'number') enemy.angle = se.angle;
        if (enemy.warp) enemy.warp.timer = 0;
        this.enemies.push(enemy);
      }
    }

    if (isValid && saved.boss && saved.boss.hp > 0) {
      const b = new Boss(this.renderer.width, startWave, saved.boss.bossType || null, {
        difficulty: this.waveManager.tuning?.D,
        comboPeak: this.waveComboPeak || 1,
        scoreThisWave: Math.max(0, this.score - (this.waveStartScore || 0)),
        isBossRush: this.gameMode === 'boss_rush',
      });
      b.entering = false;
      b.y = saved.boss.y ?? b.targetY;
      b.x = Math.max(60, Math.min((this.renderer.width || 640) - 60, saved.boss.x ?? b.x));
      b.age = Math.max(6.0, b.age);
      if (typeof saved.boss.maxHp === 'number') b.maxHp = saved.boss.maxHp;
      b.hp = Math.max(1, Math.min(b.maxHp, saved.boss.hp));
      if (typeof saved.boss.phase === 'number') b.phase = saved.boss.phase;
      this.boss = b;
      this.bossArrivalTimer = 1.2;
      this._clearNonBossEnemiesForBoss();
    }

    if (!isValid) {
      Storage.clearActiveSession();
    } else {
      if (startPaused) {
        this.showToast(`MISSION RESTORED (WAVE ${startWave}) — TAP RESUME`, '#38f2ff', 2.6);
      }
      this._saveSession();
    }

    this.analytics?.onGameStart?.();
    this._restoredPausedLaunchPending = Boolean(isValid && startPaused);
    if (!startPaused) {
      this.sound?.unlock?.();
      this.sound?.playLoadingTransition?.({ resume: isValid, queueIfSuspended: true });
      if (!isValid && !this.isTestFlight && startWave > 1) {
        this.sound?.playArcadeStinger?.('launch');
        this.showArcadeCallout(
          this.gameMode === 'boss_rush' ? 'BOSS RUSH ENGAGED' : 'MISSION START',
          '#38f2ff',
          this.isPracticeMode ? `PRACTICE SECTOR ${startWave}` : `SECTOR ${startWave} // ALL SYSTEMS GO`,
          1.55
        );
      } else if (!isValid && !this.isTestFlight) {
        this.sound?.playArcadeStinger?.('launch');
      }
    }
    this._syncAudioState();
    this.renderer?.resize?.();
    if (this.renderer?.width > 0 && this.renderer?.height > 0) {
      this.background?.resize?.(this.renderer.width, this.renderer.height);
      this.particles?.setViewportBounds?.(this.renderer.width, this.renderer.height);
    }
    this.onHudSync?.();
    if (!startPaused) {
      try {
        this.renderer?.render?.(this, this.loop?.fps || 60);
      } catch (_) { }
    }
  }

  /**
   * Single Priority Message Bus (Priority 3: wave/boss announce, 2: urgent system, 1: reward, 0: flavor).
   * Prevents overlapping toast / callout banners across the single upper message lane.
   */
  pushMessage({ text, sub = '', color = '#ffd700', duration = 1.8, priority = 1, kind = 'toast', queueIfBusy = true } = {}) {
    if (!text) return;
    if (!this._msgQueue) this._msgQueue = [];
    if (this._activeMsg && !this.activeToast && !this.arcadeCallout) {
      this._activeMsg = null;
    }
    const dur = Math.max(0.25, Number(duration) || 1.8);
    const prio = Number(priority ?? 1);
    const item = {
      text: String(text),
      sub: String(sub || ''),
      color: color || '#ffd700',
      duration: dur,
      maxTimer: dur,
      timer: dur,
      priority: prio,
      kind: kind || 'toast',
      id: Date.now() + Math.random(),
    };
    const syncChannel = (active) => {
      if (!active || this.state === 'GAME_OVER') {
        this.activeToast = null;
        this.arcadeCallout = null;
        return;
      }
      if (active.kind === 'callout') {
        this.activeToast = null;
        this.arcadeCallout = {
          title: active.text,
          sub: active.sub,
          color: active.color,
          timer: active.timer,
          maxTimer: active.maxTimer,
        };
      } else {
        this.arcadeCallout = null;
        this.activeToast = {
          text: active.text,
          color: active.color,
          timer: active.timer,
          maxTimer: active.maxTimer,
        };
      }
    };

    if (this._activeMsg && item.priority > this._activeMsg.priority) {
      this._msgQueue.unshift(this._activeMsg);
      this._msgQueue.sort((a, b) => b.priority - a.priority);
      this._activeMsg = item;
      syncChannel(item);
      return;
    }
    if (!this._activeMsg || (!queueIfBusy && item.priority >= this._activeMsg.priority)) {
      this._activeMsg = item;
      syncChannel(item);
    } else {
      // Queue lower-priority or queued messages cleanly in descending priority order
      if (this._msgQueue.length >= 6) {
        this._msgQueue.pop();
      }
      this._msgQueue.push(item);
      this._msgQueue.sort((a, b) => b.priority - a.priority);
    }
  }

  getInstantRetryCost(wave = 1) {
    const w = Math.max(1, Math.floor(Number(wave) || 1));
    // Wave-tiered Instant Retry cost: 1,000 (<W10), 2,000 (W10-19), 3,000 (W20-29), ...
    return (Math.floor(w / 10) + 1) * 1000;
  }

  getMultiFireRebuyCost(_wave = this.waveManager?.wave || 1) {
    return Player.MULTI_FIRE_REBUY_COST || 500;
  }

  _getBombConfig(kind) {
    const isTsar = kind === 'tsar';
    return {
      isTsar,
      field: isTsar ? 'tsarBombaCount' : 'nukeCount',
      label: isTsar ? 'TSAR' : 'ATOM',
      cost: isTsar ? (Player.TSAR_REBUY_COST || 3000) : (Player.ATOM_REBUY_COST || 2000),
      getMax: (p, wave) => (isTsar ? p.getMaxTsarCharges?.(wave) : p.getMaxAtomCharges?.(wave)) || 1,
    };
  }

  _isBombVfxActive() {
    return Boolean(this.mushroomBlast || this.nuclearMissile || this.tsarBomba);
  }

  _canBuyBomb(kind) {
    const p = this.player;
    if (!p) return false;
    // During active bomb VFX, allow resupply only from pause to prevent mis-taps/races
    if (this._isBombVfxActive() && this.state !== 'PAUSED') return false;
    const cfg = this._getBombConfig(kind);
    const curCount = p[cfg.field] || 0;
    if (curCount > 0) return false;
    const wave = this.waveManager?.currentWave || this.waveManager?.wave || 1;
    const max = cfg.getMax(p, wave);
    if (curCount >= max) return false;
    return (Storage.getScrap?.() ?? 0) >= cfg.cost;
  }

  _buyBomb(kind) {
    if (this._buyingBombInFlight) return { ok: false, reason: 'in_flight' };
    this._buyingBombInFlight = true;
    try {
      const cfg = this._getBombConfig(kind);
      if (!this._canBuyBomb(kind)) return { ok: false, reason: 'unavailable' };
      const spend = Storage.spendScrap?.(cfg.cost);
      if (!spend?.ok) {
        return { ok: false, reason: 'no_scrap', scrap: spend?.scrap ?? (Storage.getScrap?.() ?? 0) };
      }
      const p = this.player;
      const wave = this.waveManager?.currentWave || this.waveManager?.wave || 1;
      const max = cfg.getMax(p, wave);
      p[cfg.field] = Math.min(max, (p[cfg.field] || 0) + 1);
      if (!cfg.isTsar) p.atomCooldown = 0;
      const msg = `${cfg.label} +1 (−${cfg.cost} scrap)`;
      this._pauseBombMsg = msg;
      this._pauseBombMsgColor = '#4ade80';
      this.sound?.playPrioritySfx?.(() => this.sound?.playArcadeStinger?.('multi_fire_activate'), { priority: 1 });
      this.announceA11y?.(msg);
      this._syncBombHud();
      this._toast(msg, cfg.isTsar ? '#fca5a5' : '#38f2ff', 1.8, { urgent: true });
      return { ok: true, scrap: spend.scrap, count: p[cfg.field] };
    } finally {
      this._buyingBombInFlight = false;
    }
  }

  canBuyAtom() {
    return this._canBuyBomb('atom');
  }

  buyAtom() {
    return this._buyBomb('atom');
  }

  canBuyTsar() {
    return this._canBuyBomb('tsar');
  }

  buyTsar() {
    return this._buyBomb('tsar');
  }

  _syncBombHud() {
    this.onHudSync?.();
  }

  _toast(text, color = '#ffd700', duration = 1.6, opts = {}) {
    return this.showToast?.(text, color, duration, opts);
  }

  requestBombResupply(kind) {
    const k = kind === 'tsar' ? 'tsar' : 'atom';
    const canBuy = k === 'tsar' ? this.canBuyTsar() : this.canBuyAtom();
    const cfg = this._getBombConfig(k);
    if (!canBuy) {
      const curCount = this.player?.[cfg.field] || 0;
      if (curCount <= 0) {
        const scrap = Storage.getScrap?.() ?? 0;
        const shortfall = Math.max(0, cfg.cost - scrap);
        this.sound?.playEmptyClick?.();
        if (shortfall > 0) {
          this._pauseBombMsg = `NEED ${shortfall.toLocaleString()} MORE SCRAP FOR ${cfg.label}`;
          this._pauseBombMsgColor = '#fbbf24';
          this.announceA11y?.(this._pauseBombMsg);
        }
      }
      this._syncBombHud();
      return false;
    }
    this._pendingBombBuy = k;
    this._pauseBombMsg = '';
    this.sound?.playUiClick?.();
    this._syncBombHud();
    return true;
  }

  confirmPendingBombBuy() {
    const k = this._pendingBombBuy;
    if (!k) return { ok: false, reason: 'none_pending' };
    this._pendingBombBuy = null;
    const res = k === 'tsar' ? this.buyTsar() : this.buyAtom();
    this._syncBombHud();
    return res;
  }

  cancelPendingBombBuy() {
    if (!this._pendingBombBuy) return false;
    this._pendingBombBuy = null;
    this.sound?.playUiClick?.();
    this._syncBombHud();
    return true;
  }

  tryInGameBuyBomb(kind = 'atom') {
    if (!this.player || this.state !== 'PLAYING') return { ok: false, reason: 'not_playing' };
    const k = kind === 'tsar' ? 'tsar' : 'atom';
    const cfg = this._getBombConfig(k);
    if ((this.player[cfg.field] || 0) > 0) {
      return { ok: false, reason: 'already_stocked' };
    }
    if (this._isBombVfxActive()) {
      this.sound?.playEmptyClick?.();
      this.particles?.spawnPopup?.(this.player.x, this.player.y - 34, `${cfg.label} BLAST ACTIVE`, '#94a3b8', 0.95);
      return { ok: false, reason: 'vfx_active' };
    }
    const canBuy = k === 'tsar' ? this.canBuyTsar() : this.canBuyAtom();
    if (canBuy) {
      const res = k === 'tsar' ? this.buyTsar() : this.buyAtom();
      if (res?.ok) {
        this.particles?.spawnShockwave?.(this.player.x, this.player.y, cfg.isTsar ? '#ff385c' : '#fbbf24', 76, 2.2);
        this.particles?.spawnPopup?.(
          this.player.x,
          this.player.y - 36,
          cfg.isTsar ? `☢ +1 TSAR (−${cfg.cost} ⬡)` : `⚛ +1 ATOM (−${cfg.cost} ⬡)`,
          cfg.isTsar ? '#fca5a5' : '#fde047',
          1.15
        );
      }
      return res;
    }
    const scrap = Storage.getScrap?.() ?? 0;
    const shortfall = Math.max(0, cfg.cost - scrap);
    if (cfg.isTsar) this.tsarEmptyFlashTimer = 0.5;
    else this.atomEmptyFlashTimer = 0.5;
    this.sound?.playEmptyClick?.();
    this.particles?.spawnPopup?.(
      this.player.x,
      this.player.y - 34,
      `${cfg.isTsar ? '☢' : '⚛'} NEED ${cfg.cost} SCRAP`,
      '#94a3b8',
      0.95
    );
    this.showToast?.(`NEED ${shortfall.toLocaleString()} MORE SCRAP FOR ${cfg.label}`, '#fbbf24', 1.6, { urgent: true });
    this._syncBombHud();
    return { ok: false, reason: 'no_scrap', shortfall };
  }

  tryRebuyMultiFire() {
    if (!this.player || this.state !== 'PLAYING') return false;
    if ((this.player.doubleFireTimer || 0) > 0) {
      this.showToast?.('2X ALREADY ACTIVE', '#94a3b8', 1.2, { queueIfBusy: true });
      return false;
    }
    const wave = this.waveManager?.wave || 1;
    const cost = this.getMultiFireRebuyCost(wave);
    const spent = Storage.spendScrap?.(cost);
    if (!spent?.ok) {
      this.sound?.playEmptyClick?.();
      this.sound?.playArcadeStinger?.('warning');
      this.showToast?.(`NEED ⬡ ${cost.toLocaleString()} FOR 2X BULLETS`, '#ff5277', 1.6, { urgent: true });
      return false;
    }
    this.player.doubleFireTimer = Player.MULTI_FIRE_DURATION || 30;
    this.player._multiFireWasActive = true;
    this.player._multiFireWarnLastSec = 0;
    this.sound?.playPrioritySfx?.(() => this.sound?.playArcadeStinger?.('multi_fire_activate'), { priority: 1 });
    this.showToast?.(`2X BULLETS · 30s (−⬡ ${cost})`, '#ffe638', 1.8, { urgent: true });
    this.onHudSync?.();
    return true;
  }

  showToast(text, color = '#ffd700', duration = 1.6, { urgent = false, queueIfBusy = false } = {}) {
    if (!text) return;
    if (this.state === 'GAME_OVER' || this.state === 'PAUSED') return;
    const tunedDur = urgent ? Math.min(2.0, duration) : Math.min(1.2, duration);
    this.pushMessage({
      text,
      color,
      duration: tunedDur,
      priority: urgent ? 2 : (queueIfBusy ? 0 : 1),
      kind: 'toast',
      queueIfBusy,
    });
  }

  showArcadeCallout(title, color = '#38f2ff', sub = '', duration = 1.65) {
    if (!title) return;
    if (this.state === 'GAME_OVER' || this.state === 'PAUSED') return;
    this.particles?.notifyCalloutActive?.(0.45);
    const isUrgentCallout = /EXPIRED|OFFLINE|CRITICAL|WARNING/i.test(String(title));
    this.pushMessage({
      text: String(title),
      sub: String(sub || ''),
      color,
      duration,
      priority: isUrgentCallout ? 2 : 0,
      kind: 'callout',
    });
  }

  setAppUpdateAvailable(available, detail = '', opts = {}) {
    const next = Boolean(available);
    const wasAvailable = Boolean(this.appUpdateAvailable);
    this.appUpdateAvailable = next;
    if (!next) {
      this.appUpdateVersion = '';
      this.appUpdateNotes = [];
      this.appUpdateMandatory = false;
      this.appUpdateStage = 'idle';
      this.appUpdateUrl = '';
      this.appUpdateModalOpen = false;
      this.appUpdateProgress = 0;
      this.appUpdateBytesLoaded = 0;
      this.appUpdateBytesTotal = 0;
      return;
    }
    const ver = String(detail || opts.versionName || this.appUpdateVersion || '').trim();
    const versionChanged = Boolean(ver && ver !== this.appUpdateVersion);
    this.appUpdateVersion = ver;
    if (opts.currentVersion) this.appUpdateCurrentVersion = String(opts.currentVersion);
    if (Array.isArray(opts.notes) && opts.notes.length > 0) {
      this.appUpdateNotes = opts.notes.slice(0, 3).map((n) => String(n));
    } else if (!Array.isArray(this.appUpdateNotes) || this.appUpdateNotes.length === 0) {
      this.appUpdateNotes = [
        'Performance & gameplay polish ready',
        'Improved wave pacing & mobile controls',
      ];
    }
    this.appUpdateMandatory = Boolean(opts.mandatory);
    this.appUpdateStage = opts.stage || (this.appUpdateStage !== 'idle' ? this.appUpdateStage : 'available');
    if (opts.apkUrl) this.appUpdateUrl = String(opts.apkUrl);
    if (typeof opts.progress === 'number' && Number.isFinite(opts.progress)) {
      const p = opts.progress > 1 ? opts.progress / 100 : opts.progress;
      this.appUpdateProgress = Math.max(0, Math.min(1, p));
    }
    if (typeof opts.bytesLoaded === 'number' && Number.isFinite(opts.bytesLoaded)) {
      this.appUpdateBytesLoaded = Math.max(0, opts.bytesLoaded);
    }
    if (typeof opts.bytesTotal === 'number' && Number.isFinite(opts.bytesTotal)) {
      this.appUpdateBytesTotal = Math.max(0, opts.bytesTotal);
    }

    const dismissedVer = Storage.getDismissedUpdateVersion?.() || '';
    const canAutoPrompt = this.appUpdateMandatory || (!ver || dismissedVer !== ver);
    if ((this.state === 'TITLE' || this.state === 'PAUSED' || this.state === 'GAME_OVER' || this.appUpdateMandatory) && (!wasAvailable || versionChanged || !this.appUpdateModalOpen) && canAutoPrompt) {
      this.appUpdateModalOpen = true;
    }
  }

  /**
   * Reveals any queued update notification once the player leaves active combat (TITLE, PAUSED, or GAME_OVER).
   */
  checkPendingAppUpdateModal() {
    if (!this.appUpdateAvailable) return false;
    if (this.state !== 'TITLE' && this.state !== 'PAUSED' && this.state !== 'GAME_OVER' && !this.appUpdateMandatory) return false;
    const ver = String(this.appUpdateVersion || '').trim();
    const dismissedVer = Storage.getDismissedUpdateVersion?.() || '';
    if (!this.appUpdateMandatory && ver && dismissedVer === ver) return false;
    this.appUpdateModalOpen = true;
    return true;
  }

  grantRandomPerk() {
    const available = Game.PERK_CATALOG.filter((p) => !this.player.hasPerk(p.id));
    if (available.length === 0) return null;
    const choice = available[Math.floor(Math.random() * available.length)];
    this.player.addPerk(choice.id);
    Storage.setActivePerks?.(this.player.perks);
    this.onHudSync?.();
    return choice;
  }

  queuePerkDraft() {
    // Popup draft removed: assign random perk seamlessly without pausing
    return this.grantRandomPerk();
  }

  openPerkDraft() {
    // Popup draft removed: assign random perk seamlessly without pausing
    return this.grantRandomPerk();
  }

  selectPerk(perkId) {
    const perk = Game.PERK_CATALOG.find((p) => p.id === perkId);
    if (perk) {
      this.player.addPerk(perk.id);
      Storage.setActivePerks?.(this.player.perks);
      this.showToast(`PERK EQUIPPED: ${perk.title}`, perk.color, 2.0);
      this.sound.playComboChime?.(6);
    }
    this.perksReady = 0;
    this.state = 'PLAYING';
    this.titleSubscreen = null;
    this.perkResumeRampTimer = 0;
    this.perkResumeRampDuration = 0;
    this._syncAudioState();
  }

  autoPickNextPerk() {
    return this.grantRandomPerk();
  }

  static WAVE_CHOICE_POOL = {
    repair: [
      { id: 'minor_repair', rarity: 'common', icon: '✚', title: 'MINOR REPAIR', desc: '+22 HP Hull Patch', color: '#42ff9e' },
      { id: 'full_check', rarity: 'rare', icon: '⚙', title: 'SYSTEM CHECK', desc: '+40 HP, +10% Foe Spd', color: '#42ff9e' },
      { id: 'emergency_patch', rarity: 'rare', icon: '🛡', title: 'EMERGENCY PATCH', desc: '+15 HP & +1 Dash', color: '#ffd700' },
      { id: 'shield_leech_card', rarity: 'rare', icon: '🩸', title: 'SHIELD LEECH', desc: '+12 Shield on Elite kill', color: '#ffd700' },
    ],
    offense: [
      { id: 'split_core', rarity: 'common', icon: '🔥', title: 'KINETIC CORE', desc: '+15% Primary Shot Damage', color: '#38f2ff' },
      { id: 'dual_shot_base', rarity: 'common', icon: '⚡', title: 'VELOCITY BARREL', desc: '+12% Fire Rate', color: '#38f2ff' },
      { id: 'weapon_overclock', rarity: 'rare', icon: '🔥', title: 'OVERCLOCK', desc: '+18% Damage (2 Waves)', color: '#ffd700' },
      { id: 'overcharge_shot', rarity: 'rare', icon: '☄', title: 'OVERCHARGE BLAST', desc: 'Hold fire for heavy blast', color: '#ffd700' },
      { id: 'rapid_fire', rarity: 'rare', icon: '⚡', title: 'RAPID FIRE', desc: '+25% Rate, +15% Heat', color: '#ffd700' },
      { id: 'piercing_rounds', rarity: 'rare', icon: '➔', title: 'PIERCE CORE', desc: '+1 Bullet Penetration', color: '#ffd700' },
      { id: 'wingman_drone', rarity: 'epic', icon: '🛸', title: 'ESCORT DRONE', desc: '+1 Orbiting Defense Drone', color: '#ff3df2' },
    ],
    defense: [
      { id: 'shield_capacitor', rarity: 'common', icon: '💠', title: 'SHIELD CAP', desc: '+15 Max Shield Layer', color: '#38f2ff' },
      { id: 'shield_regen_card', rarity: 'rare', icon: '💚', title: 'SHIELD REGEN', desc: '+2 HP/s Auto-Regen', color: '#42ff9e' },
      { id: 'phase_stabilizer', rarity: 'common', icon: '🌀', title: 'PHASE STABILIZER', desc: '-15% Dash Cooldown', color: '#38f2ff' },
      { id: 'reactive_armor', rarity: 'common', icon: '🛡', title: 'REACTIVE ARMOR', desc: '-20% Collision Dmg', color: '#38f2ff' },
      { id: 'phase_blade', rarity: 'rare', icon: '⚔', title: 'PHASE BLADE', desc: 'Dash cuts foes in wake', color: '#ffd700' },
      { id: 'afterimage_surge', rarity: 'epic', icon: '👻', title: 'AFTERIMAGE', desc: 'Dash unleashes EMP pulse', color: '#ff3df2' },
    ],
    utility: [
      { id: 'orb_magnet', rarity: 'common', icon: '🧲', title: 'ORB MAGNET', desc: '+40% Pickup Pull', color: '#38f2ff' },
      { id: 'combo_keeper', rarity: 'rare', icon: '⛓', title: 'COMBO KEEPER', desc: '-40% Combo Decay', color: '#ffd700' },
      { id: 'scanner_boost', rarity: 'rare', icon: '🎯', title: 'SCANNER BOOST', desc: 'Elite Lock +20% Pts', color: '#ffd700' },
      { id: 'nova_seed', rarity: 'epic', icon: '💥', title: 'NOVA SEED', desc: 'Combo x8+ triggers Nova', color: '#ff3df2' },
    ],
    risk: [
      { id: 'glass_protocol', rarity: 'epic', icon: '💎', title: 'GLASS PROTOCOL', desc: '+35% Dmg, -25% Max HP', color: '#ff3df2' },
      { id: 'overclock_core', rarity: 'epic', icon: '☢', title: 'OVERCLOCK CORE', desc: '-30% Atom CD, -12 HP', color: '#ff3df2' },
      { id: 'swarm_attract', rarity: 'epic', icon: '🔥', title: 'SWARM ATTRACT', desc: '+2x Combo, +25% Spawns', color: '#ff3df2' },
      { id: 'ascension_core', rarity: 'legendary', icon: '🌟', title: 'ASCENSION', desc: '+28% Pwr, +15% Rate & Aura', color: '#ffffff' },
    ],
  };

  generateWaveChoices(wave = 1) {
    const w = Math.max(1, wave || 1);
    const pool = [
      { type: 'repair', weight: Math.max(0.25, 1.35 - 0.05 * w) },
      { type: 'offense', weight: 1.05 + 0.03 * w + (w >= 10 ? 0.3 : 0) },
      { type: 'defense', weight: 1.1 },
      { type: 'utility', weight: 0.95 + 0.02 * w },
      { type: 'risk', weight: 0.5 + 0.04 * w + (w >= 10 ? 0.35 : 0) },
    ];

    const chosenTypes = [];
    const remaining = [...pool];
    while (chosenTypes.length < 3 && remaining.length > 0) {
      const totalW = remaining.reduce((acc, item) => acc + item.weight, 0);
      let roll = Math.random() * totalW;
      let pickedIdx = 0;
      for (let i = 0; i < remaining.length; i++) {
        roll -= remaining[i].weight;
        if (roll <= 0) {
          pickedIdx = i;
          break;
        }
      }
      chosenTypes.push(remaining.splice(pickedIdx, 1)[0].type);
    }

    const prevIds = new Set(this.lastWaveChoiceIds || []);
    const pickedSet = this.pickedWaveUpgradeIds || new Set();
    const choices = chosenTypes.map((cat) => {
      const baseList = Game.WAVE_CHOICE_POOL[cat];
      const eligible = baseList.filter((opt) => (opt.rarity !== 'legendary' || w >= 10) && !(opt.id === 'ascension_core' && pickedSet.has('ascension_core')));
      const poolList = eligible.length > 0 ? eligible : baseList;
      const filtered = poolList.filter((opt) => !prevIds.has(opt.id));
      const candidates = filtered.length > 0 ? filtered : poolList;
      const opt = candidates[Math.floor(Math.random() * candidates.length)];
      return { ...opt, category: cat };
    });

    // High-skill Skip / Bank 1500 score option replaces 3rd card ~22% of waves from Wave 2+
    if (w >= 2 && Math.random() < 0.22 && !prevIds.has('bank_score')) {
      choices[2] = {
        id: 'bank_score',
        rarity: 'common',
        icon: '⬡',
        category: 'skip',
        title: 'BANK +1,500 PTS',
        desc: 'Skip Upgrade for Score',
        color: '#38f2ff',
      };
    }

    this.lastWaveChoiceIds = choices.map((c) => c.id);
    return choices;
  }

  openWaveChoices(forceMilestoneChoice = false) {
    const choices = this.generateWaveChoices(this.waveManager.wave || 1);
    let explicitAutoPick = false;
    try {
      explicitAutoPick = localStorage.getItem(Storage.AUTO_PICK_PERKS_KEY) === 'true';
    } catch (_) {}
    const shouldAutoPick = Boolean(Storage.getAutoPickPerks?.()) && (!forceMilestoneChoice || explicitAutoPick);
    if (shouldAutoPick) {
      // Auto-assign a beneficial upgrade seamlessly when Auto-Pick is enabled
      const safePool = choices.filter((c) => c.category !== 'risk' && c.id !== 'bank_score');
      const pool = safePool.length > 0 ? safePool : choices.filter((c) => c.category !== 'risk');
      const hpRatio = (this.player?.hp || 100) / (this.player?.maxHp || 100);
      const repairOpt = hpRatio < 0.72 ? pool.find((c) => c.category === 'repair') : null;
      const picked = repairOpt || (pool.length > 0 ? pool[Math.floor(Math.random() * pool.length)] : choices[0]);
      this.waveChoiceOffer = null;
      if (picked) {
        this._applyWaveUpgrade(picked, true);
      }
      return picked || null;
    }

    // Non-blocking 3-Card Power Choice Showcase between waves (keys [1][2][3] or tap card)
    this.particles?.fadeForDraft?.();
    this.waveChoiceOffer = {
      choices,
      timer: 9.0,
      maxTimer: 9.0,
      elapsed: 0,
      rerolled: false,
      reviewPaused: false,
      selectedIndex: 1,
      wave: this.waveManager?.wave || 1,
    };
    if (this.player) {
      this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, 1.0);
    }
    this.renderer?.addShake?.(0, 1, 5);
    this.sound?.playWeaponSwitch?.('laser');
    this.announceA11y?.('Power upgrade available. Choose a card.');
    this.onHudSync?.();
    return this.waveChoiceOffer;
  }

  rerollWaveChoices() {
    if (!this.waveChoiceOffer || this.waveChoiceOffer.rerolled) return null;
    const choices = this.generateWaveChoices(this.waveManager?.wave || 1);
    this.waveChoiceOffer = {
      choices,
      timer: 9.0,
      maxTimer: 9.0,
      elapsed: 0.25,
      rerolled: true,
      reviewPaused: Boolean(this.waveChoiceOffer?.reviewPaused),
      selectedIndex: 1,
      wave: this.waveManager?.wave || 1,
    };
    this.sound?.playRerollSpin?.();
    this.triggerHaptic?.(12);
    this.onHudSync?.();
    return this.waveChoiceOffer;
  }

  selectWaveChoice(index, silent = false) {
    if (!this.waveChoiceOffer || !Array.isArray(this.waveChoiceOffer.choices)) return null;
    const picked = this.waveChoiceOffer.choices[index];
    this.waveChoiceOffer = null;
    if (!picked) return null;
    if (this.player) {
      this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, 1.0);
    }
    if (!silent && this.player) {
      const col = picked.color || '#38f2ff';
      this.waveChoiceAbsorb = { timer: 0.45, maxTimer: 0.45, color: col, title: picked.title };
      this.particles?.spawnShockwave?.(this.player.x, this.player.y, col, 95, 2.8);
      this.particles?.spawnSparks?.(this.player.x, this.player.y, col, 14, 240, 2.2);
      this.flashScreen?.(col, 0.08, 0.22);
      this.triggerHaptic?.(16);
    }
    return this._applyWaveUpgrade(picked, silent);
  }

  _applyWaveUpgrade(picked, silent = false) {
    if (!picked) return null;
    if (!this.pickedWaveUpgradeIds) this.pickedWaveUpgradeIds = new Set();
    this.pickedWaveUpgradeIds.add(picked.id);

    const pl = this.player;
    if (picked.id === 'minor_repair') {
      pl.heal(22);
    } else if (picked.id === 'full_check') {
      pl.heal(40);
      this.waveEnemySpeedMult = 1.1;
    } else if (picked.id === 'emergency_patch') {
      pl.heal(15);
      pl.dashCharges = Math.min((pl.dashMaxCharges || 3) + 1, (pl.dashCharges || 0) + 1);
    } else if (picked.id === 'weapon_overclock') {
      pl.weaponOverclockWaves = 2;
      pl.weaponOverclockBonus = 0.18;
      pl.powerMultiplier = Math.min(2.75, Math.round((pl.powerMultiplier + 0.18) * 100) / 100);
    } else if (picked.id === 'rapid_fire') {
      pl.fireRateMult = (pl.fireRateMult || 1.0) * 1.25;
      pl.heatBuildupMult = (pl.heatBuildupMult || 1.0) * 1.15;
    } else if (picked.id === 'piercing_rounds') {
      pl.extraPierce = (pl.extraPierce || 0) + 1;
    } else if (picked.id === 'wingman_drone') {
      if ((pl.wingmanDrones || 0) < 2) {
        pl.wingmanDrones = (pl.wingmanDrones || 0) + 1;
      } else {
        pl.overchargeTimer = Math.max(pl.overchargeTimer || 0, 5.0);
        this.score += 500;
      }
    } else if (picked.id === 'shield_capacitor') {
      pl.maxHp += 15;
      pl.heal(15);
    } else if (picked.id === 'shield_regen_card') {
      pl.shieldRegenPerSec = (pl.shieldRegenPerSec || 0) + 2;
    } else if (picked.id === 'dual_shot_base') {
      pl.fireRateMult = Math.min(2.0, Math.round(((pl.fireRateMult || 1.0) * 1.12) * 100) / 100);
    } else if (picked.id === 'phase_stabilizer') {
      pl.dashCooldownFactor = (pl.dashCooldownFactor || 1.0) * 0.85;
    } else if (picked.id === 'reactive_armor') {
      pl.collisionDamageMult = (pl.collisionDamageMult || 1.0) * 0.8;
    } else if (picked.id === 'orb_magnet') {
      pl.magnetMultiplier = (pl.magnetMultiplier || 1.0) * 1.4;
    } else if (picked.id === 'combo_keeper') {
      pl.comboDecayMult = (pl.comboDecayMult || 1.0) * 0.6;
    } else if (picked.id === 'scanner_boost') {
      pl.scannerBoost = true;
    } else if (picked.id === 'glass_protocol') {
      pl.powerMultiplier = Math.min(2.75, Math.round((pl.powerMultiplier + 0.35) * 100) / 100);
      pl.maxHp = Math.max(25, Math.round(pl.maxHp * 0.75));
      pl.hp = Math.min(pl.hp, pl.maxHp);
    } else if (picked.id === 'overclock_core') {
      pl.atomCooldownReduction = Math.min(0.6, (pl.atomCooldownReduction || 0) + 0.3);
      pl.overclockCoreRisk = true;
    } else if (picked.id === 'swarm_attract') {
      this.scoreMultiplierBonus = (this.scoreMultiplierBonus || 0) + 2;
      if (this.waveManager.tuning) {
        this.waveManager.tuning.spawnRate *= 1.25;
        this.waveManager.tuning.spawnInterval = 1 / this.waveManager.tuning.spawnRate;
      }
    } else if (picked.id === 'split_core') {
      pl.powerMultiplier = Math.min(2.75, Math.round(((pl.powerMultiplier || 1.0) + 0.15) * 100) / 100);
    } else if (picked.id === 'phase_blade') {
      pl.phaseBladeActive = true;
    } else if (picked.id === 'overcharge_shot') {
      pl.overchargeMode = true;
    } else if (picked.id === 'shield_leech_card') {
      pl.shieldLeechAmount = (pl.shieldLeechAmount || 0) + 12;
    } else if (picked.id === 'nova_seed') {
      pl.novaSeedActive = true;
    } else if (picked.id === 'afterimage_surge') {
      pl.dashEmpActive = true;
    } else if (picked.id === 'ascension_core') {
      pl.ascensionUnlocked = true;
      pl.powerMultiplier = Math.min(2.75, Math.round((pl.powerMultiplier + 0.28) * 100) / 100);
      pl.fireRateMult = (pl.fireRateMult || 1.0) * 1.15;
    } else if (picked.id === 'bank_score') {
      this.score += 1500;
    }

    if (!silent) {
      this.particles.spawnPopup(pl.x, pl.y - 30, picked.title, picked.color, 1.2);
      this.sound.playPowerUp?.(this.combo);
    }
    this._evaluateSynergies(silent);
    this.onHudSync?.();
    return picked;
  }

  /**
   * Grants major Wave Milestone Powers at Waves 5, 10, 15, 20, 25, 30, 40.
   * @param {number} wave
   */
  checkWaveMilestone(wave = 1) {
    const w = Math.floor(Number(wave) || 1);
    if (!this.unlockedMilestones) this.unlockedMilestones = new Set();
    if (this.unlockedMilestones.has(w)) return null;
    const pl = this.player;
    if (!pl) return null;

    let unlocked = null;
    if (w === 5) {
      pl.overchargeMode = true;
      unlocked = { wave: 5, title: 'ATOM+ & ARMOR I UNLOCKED', desc: '2 Atom missiles, longer shield + 10% dmg resist', color: '#ffd700' };
    } else if (w === 6) {
      unlocked = { wave: 6, title: 'TSAR MK.II UNLOCKED', desc: 'Expanded TSAR blast radius & +25% Boss power', color: '#ff385c' };
    } else if (w === 8) {
      pl.tsarMaxCharges = pl.getMaxTsarCharges?.(w) || 2;
      unlocked = { wave: 8, title: 'TSAR CAPACITY +1 (2 MAX)', desc: 'Max TSAR Bomba charges increased to 2!', color: '#ff385c' };
    } else if (w === 9) {
      unlocked = { wave: 9, title: '6 HEARTS & HULL REGEN', desc: 'Max HP upgraded + passive regeneration online', color: '#42ff9e' };
    } else if (w === 10) {
      pl.extraDashCharge = Math.max(pl.extraDashCharge || 0, 1);
      pl.dashExtraGrace = Math.max(pl.dashExtraGrace || 0, 0.14);
      pl.dashMaxCharges = pl.getMaxDashCharges?.(w) || 4;
      pl.dashCharges = pl.dashMaxCharges;
      unlocked = { wave: 10, title: 'ATOM PULSE + DASH SURGE', desc: 'Atom sweeps nearby bullets • +1 Dash Charge', color: '#38f2ff' };
    } else if (w === 12) {
      unlocked = { wave: 12, title: 'TSAR CHAIN UNLOCKED', desc: 'TSAR spawns secondary cluster chain blasts', color: '#ff385c' };
    } else if (w === 13) {
      unlocked = { wave: 13, title: 'ARMOR II & DASH SHIELD', desc: 'Faster regen + Phase Dash grants brief barrier', color: '#42ff9e' };
    } else if (w === 15) {
      if ((pl.nukeCount || 0) < (pl.atomMaxCharges || 3)) {
        pl.nukeCount = (pl.nukeCount || 0) + 1;
      }
      if ((pl.tsarBombaCount || 0) < 1) pl.tsarBombaCount = 1;
      unlocked = { wave: 15, title: 'ORDNANCE SURGE', desc: '+1 Atom Bomb & TSAR readiness online', color: '#ffbe4d' };
    } else if (w === 16) {
      pl.atomMaxCharges = pl.getMaxAtomCharges?.(w) || 3;
      pl.nukeCount = Math.min(pl.atomMaxCharges, (pl.nukeCount || 0) + 1);
      unlocked = { wave: 16, title: 'ATOM BARRAGE + 3 MAX CAP', desc: '3 Atom missiles • Max Atom capacity 3!', color: '#ffd700' };
    } else if (w === 18) {
      unlocked = { wave: 18, title: 'TSAR SHOCKWAVE UNLOCKED', desc: 'Wide projectile-clearing TSAR wave', color: '#00E5FF' };
    } else if (w === 19) {
      unlocked = { wave: 19, title: '7 HEARTS + 15% ARMOR', desc: 'Heavy hull capacity & enhanced shielding', color: '#42ff9e' };
    } else if (w === 20) {
      pl.phaseBladeActive = true;
      pl.tsarMaxCharges = pl.getMaxTsarCharges?.(w) || 3;
      unlocked = { wave: 20, title: 'PHASE BLADE & 3 TSAR CAP', desc: 'Dash energy wake • Max TSAR charges: 3', color: '#ff3df2' };
    } else if (w === 22) {
      unlocked = { wave: 22, title: 'ATOM NOVA UNLOCKED', desc: 'Atom detonates an instant defensive nova on cast', color: '#ffbe4d' };
    } else if (w === 25) {
      if ((pl.wingmanDrones || 0) < 2) {
        pl.wingmanDrones = (pl.wingmanDrones || 0) + 1;
      } else {
        pl.fireRateMult = (pl.fireRateMult || 1.0) * 1.15;
      }
      unlocked = { wave: 25, title: 'TSAR DOMINATOR + DRONE', desc: 'Extended slow-mo TSAR + Escort Drone', color: '#38bdf8' };
    } else if (w === 27 || w === 28) {
      pl.atomMaxCharges = pl.getMaxAtomCharges?.(w) || 4;
      if (w === 27) {
        pl.nukeCount = Math.min(pl.atomMaxCharges, (pl.nukeCount || 0) + 1);
        unlocked = { wave: 27, title: 'ATOM CAPACITY +1 (4 MAX)', desc: 'Max Atom capacity expanded to 4!', color: '#00E5FF' };
      }
    } else if (w === 30) {
      pl.novaSeedActive = true;
      unlocked = { wave: 30, title: 'ATOM OVERDRIVE & 8 HEARTS', desc: '0.8s Invuln on Atom • Nova x8 Combo Burst', color: '#ff3df2' };
    } else if (w === 31) {
      pl.tsarMaxCharges = pl.getMaxTsarCharges?.(w) || 4;
      unlocked = { wave: 31, title: 'TSAR CAPACITY +1 (4 MAX)', desc: 'Max TSAR Bomba capacity expanded to 4!', color: '#ff385c' };
    } else if (w === 35) {
      unlocked = { wave: 35, title: 'TSAR APOCALYPSE UNLOCKED', desc: 'Screen-wide annihilation + heavy Boss dmg', color: '#ff385c' };
    } else if (w === 36) {
      unlocked = { wave: 36, title: 'AEGIS EMERGENCY SHIELD', desc: 'Auto-barrier when HP drops <20% once/wave', color: '#42ff9e' };
    } else if (w === 40) {
      pl.ascensionUnlocked = true;
      pl.powerMultiplier = Math.min(2.75, Math.round((pl.powerMultiplier + 0.25) * 100) / 100);
      pl.fireRateMult = (pl.fireRateMult || 1.0) * 1.15;
      unlocked = { wave: 40, title: 'ASCENSION FORM', desc: '+25% Power, +15% Rate & Golden Aura', color: '#ffd700' };
    }

    if (!unlocked) return null;
    this.unlockedMilestones.add(w);
    this.milestoneUnlockBanner = { ...unlocked, timer: 3.2, maxTimer: 3.2 };
    this.particles?.spawnShockwave?.(pl.x, pl.y, unlocked.color, 130, 3.0);
    this.sound?.playHyperOverdrive?.();
    this.announceA11y?.(`New power unlocked: ${unlocked.title}`);
    this.onHudSync?.();
    return unlocked;
  }

  _computeSynergyStates(extraPickId = null) {
    const picks = new Set(this.pickedWaveUpgradeIds || []);
    if (extraPickId) picks.add(extraPickId);
    const pl = this.player;
    if (!pl) return [];
    const perks = new Set(Array.isArray(pl.perks) ? pl.perks : []);
    const droneCount = (pl.wingmanDrones || 0) + (extraPickId === 'wingman_drone' ? 1 : 0);

    return [
      {
        id: 'TESLA_ESCORT',
        short: '⚡TESLA',
        label: '⚡ SYNERGY: TESLA ESCORT (PIERCING DRONE ARCS)',
        color: '#a855f7',
        met:
          droneCount > 0 &&
          (picks.has('piercing_rounds') ||
            picks.has('weapon_overclock') ||
            pl.hangarWeapon === 'rail' ||
            perks.has('split_shot') ||
            perks.has('piercing_core')),
      },
      {
        id: 'PHASE_WAKE',
        short: '🌀WAKE',
        label: '🌀 SYNERGY: PHASE WAKE (DASH PLASMA MINES)',
        color: '#38f2ff',
        met:
          (picks.has('phase_stabilizer') || picks.has('emergency_patch') || pl.hangarDash === 'afterimage') &&
          (picks.has('rapid_fire') || picks.has('weapon_overclock') || perks.has('overcharge') || perks.has('dash_emp') || Boolean(pl.dashEmpActive)),
      },
      {
        id: 'MAGNETIC_HARVEST',
        short: '🧲HARVEST',
        label: '🧲 SYNERGY: MAGNETIC HARVEST (GRAZE PULL + CD)',
        color: '#42ff9e',
        met:
          picks.has('orb_magnet') &&
          (picks.has('combo_keeper') || picks.has('scanner_boost') || picks.has('rapid_fire')),
      },
      {
        id: 'PRISM_REFRACTOR',
        short: '💎PRISM',
        label: '💎 EVOLUTION: PRISM REFRACTOR (SPLITTING SHARDS)',
        color: '#38f2ff',
        met:
          (picks.has('piercing_rounds') || perks.has('piercing_core') || pl.hangarWeapon === 'rail') &&
          (picks.has('spread_module') || (pl.spreadTier || 0) >= 2 || perks.has('split_shot')),
      },
      {
        id: 'GATLING_NOVA',
        short: '🔥NOVA',
        label: '🔥 EVOLUTION: GATLING NOVA (CRIT TRACER EVERY 5TH SHOT)',
        color: '#fb923c',
        met:
          (picks.has('rapid_fire') || picks.has('weapon_overclock') || picks.has('fire_rate')) &&
          (picks.has('crit_chance') || picks.has('damage_boost') || perks.has('overcharge')),
      },
      {
        id: 'AEGIS_CAPACITOR',
        short: '🛡AEGIS',
        label: '🛡 SYNERGY: AEGIS CAPACITOR (+20% ATOM RECHARGE AT HIGH HP)',
        color: '#22d3ee',
        met:
          (picks.has('shield_recharge') || picks.has('phase_stabilizer')) &&
          (picks.has('atom_recharge') || picks.has('dash_cooldown')),
      },
      {
        id: 'GRAVITY_VORTEX',
        short: '🌌VORTEX',
        label: '🌌 EVOLUTION: GRAVITY VORTEX (+15% ATOM RADIUS & PULL)',
        color: '#c084fc',
        met:
          (pl.hangarAtomCore === 'gravity' || picks.has('orb_magnet') || picks.has('magnet_range')) &&
          (picks.has('atom_recharge') || picks.has('damage_boost')),
      },
      {
        id: 'OVERCLOCK_BARRAGE',
        short: '🚀BARRAGE',
        label: '🚀 EVOLUTION: OVERCLOCK BARRAGE (BONUS SEEKER SALVO)',
        color: '#facc15',
        met:
          (picks.has('damage_boost') || picks.has('weapon_overclock')) &&
          (picks.has('fire_rate') || picks.has('rapid_fire')),
      },
    ];
  }

  wouldUnlockSynergy(upgradeId) {
    if (!upgradeId) return null;
    const states = this._computeSynergyStates(upgradeId);
    for (const syn of states) {
      if (syn.met && !this.activeSynergies?.has(syn.id)) {
        return syn;
      }
    }
    return null;
  }

  _evaluateSynergies(silent = false) {
    if (!this.activeSynergies) this.activeSynergies = new Set();
    const pl = this.player;
    if (!pl) return;
    for (const syn of this._computeSynergyStates(null)) {
      if (syn.met && !this.activeSynergies.has(syn.id)) {
        this.activeSynergies.add(syn.id);
        if (syn.id === 'AEGIS_CAPACITOR') {
          pl.atomCooldownReduction = Math.min(0.55, (pl.atomCooldownReduction || 0) + 0.16);
        } else if (syn.id === 'GRAVITY_VORTEX') {
          pl.atomRadiusMult = Math.round(((pl.atomRadiusMult || 1.0) * 1.15) * 100) / 100;
        }
        if (!silent) {
          this.showToast(syn.label, syn.color, 2.6);
          this.sound.playComboChime?.(4);
          this.particles.spawnShockwave(pl.x, pl.y, syn.color, 85, 2.6);
        }
      }
    }
  }

  _buildSessionSnapshot() {
    if ((this.state !== 'PLAYING' && this.state !== 'PAUSED') || (this.player?.hp || 0) <= 0) {
      return null;
    }
    const pl = this.player;
    const wm = this.waveManager;
    return {
      version: 2,
      savedAt: Date.now(),
      state: this.state,
      difficultyMode: this.difficultyMode || 'normal',
      gameMode: this.gameMode || 'standard',
      campaignLevel: this.campaignLevel || 1,
      score: this.score,
      wave: wm.wave,
      combo: this.combo,
      comboTimer: this.comboTimer,
      maxCombo: this.maxCombo,
      waveStartScore: this.waveStartScore,
      waveComboPeak: this.waveComboPeak,
      enemiesKilledThisRun: this.enemiesKilledThisRun,
      bossKillsThisRun: this.bossKillsThisRun,
      perfectWavesThisRun: this.perfectWavesThisRun,
      nearMissCount: this.nearMissCount || 0,
      damageTakenThisRun: this.damageTakenThisRun || 0,
      bonusScrapEarned: this.bonusScrapEarned || 0,
      tsarChargeKills: this.tsarChargeKills || 0,
      dailyChallengeId: this.dailyChallenge?.id || null,
      upgrades: {
        spreadTier: pl.spreadTier,
        overdriveTier: pl.overdriveTier,
      },
      player: {
        x: pl.x,
        y: pl.y,
        hp: pl.hp,
        maxHp: pl.maxHp,
        storedHp: pl.storedHp || 0,
        skin: pl.skin,
        spreadTier: pl.spreadTier,
        overdriveTier: pl.overdriveTier,
        powerMultiplier: pl.powerMultiplier,
        bossKillPowerStacks: pl.bossKillPowerStacks || 0,
        weaponMode: pl.weaponMode,
        doubleFireTimer: pl.doubleFireTimer || 0,
        missileTimer: pl.missileTimer || 0,
        laserTimer: pl.laserTimer || 0,
        nukeCount: pl.nukeCount || 0,
        tsarBombaCount: pl.tsarBombaCount || 0,
        dashCharges: pl.dashCharges || 0,
        atomCooldown: pl.atomCooldown || 0,
        atomWaveUsed: pl.atomWaveUsed || 0,
        atomRegenTimer: pl.atomRegenTimer || 0,
        perks: Array.isArray(pl.perks) ? [...pl.perks] : [],
        extraPierce: pl.extraPierce || 0,
        fireRateMult: pl.fireRateMult || 1.0,
        heatBuildupMult: pl.heatBuildupMult || 1.0,
        dashCooldownFactor: pl.dashCooldownFactor || 1.0,
        collisionDamageMult: pl.collisionDamageMult || 1.0,
        magnetMultiplier: pl.magnetMultiplier || 1.0,
        comboDecayMult: pl.comboDecayMult || 1.0,
        scannerBoost: Boolean(pl.scannerBoost),
        atomCooldownReduction: pl.atomCooldownReduction || 0,
        overclockCoreRisk: Boolean(pl.overclockCoreRisk),
        weaponOverclockWaves: pl.weaponOverclockWaves || 0,
        weaponOverclockBonus: pl.weaponOverclockBonus || 0,
        emergencyRepairUsed: Boolean(pl.emergencyRepairUsed),
      },
      waveState: {
        isBossWave: Boolean(wm.isBossWave),
        waveTimer: wm.waveTimer || 0,
        pressureSpikePending: Boolean(wm.pressureSpikePending),
        _bossSpawned: Boolean(wm._bossSpawned),
        _spawnTimer: wm._spawnTimer || 0,
        _waveMaxBatches: wm._waveMaxBatches || 0,
        densityScale: wm.densityScale || 1.0,
        spawnQueue: Array.isArray(wm._spawnQueue) ? wm._spawnQueue.map((q) => ({ ...q })) : [],
      },
      enemies: this.enemies.slice(0, 40).map((e) => ({
        type: e.type,
        x: e.x,
        y: e.y,
        hp: e.hp,
        maxHp: e.maxHp,
        shieldHp: e.shieldHp || 0,
        shieldMaxHp: e.shieldMaxHp || 0,
        angle: e.angle || 0,
        isElite: Boolean(e.isElite),
        eliteTitle: e.eliteTitle || null,
        opts: e.opts || {},
      })),
      boss: this.boss
        ? {
          bossType: this.boss.bossType,
          hp: this.boss.hp,
          maxHp: this.boss.maxHp,
          phase: this.boss.phase,
          x: this.boss.x,
          y: this.boss.y,
        }
        : null,
    };
  }

  _saveSession() {
    if (this.isTestFlight || this.isPracticeMode) return;
    const snapshot = this._buildSessionSnapshot();
    if (snapshot) {
      Storage.saveActiveSession(snapshot);
    }
  }

  handleBackNavigation() {
    if (this.isDomModalOpen?.()) {
      this.onCloseDomModals?.();
      return true;
    }
    if (this.state === 'TITLE') {
      if (this.titleSubscreen) {
        this.titleSubscreen = null;
        this.onHudSync?.();
        return true;
      }
      this.onRequestExitConfirm?.();
      return true;
    }
    if (this.state === 'PLAYING') {
      this.togglePause();
      return true;
    }
    if (this.state === 'PAUSED') {
      this._saveSession();
      this.onRequestExitConfirm?.();
      return true;
    }
    if (this.state === 'GAME_OVER') {
      this.returnToTitle();
      return true;
    }
    this.onRequestExitConfirm?.();
    return true;
  }

  announceA11y(text) {
    const clean = String(text || '').trim();
    if (!clean || clean === this._lastSrAnnouncement) return;
    this._lastSrAnnouncement = clean;
    this.onScreenReaderAnnounce?.(clean);
  }

  hasActiveRunProgress() {
    return Boolean(
      (this.score || 0) > 0 ||
      (this.enemiesKilledThisRun || 0) > 0 ||
      (this.waveManager?.wave || 1) > 1
    );
  }

  pauseGame() {
    if (this.state !== 'PLAYING') return false;
    this.state = 'PAUSED';
    this.pauseScrollY = 0;
    this._abandonConfirmUntil = 0;
    this._pendingBombBuy = null;
    this._buyingBombInFlight = false;
    this._pauseBombMsg = '';
    // F5 / F10: Clear active combat banners/toasts so paused sheet stays clean
    this._activeMsg = null;
    this._msgQueue = [];
    this.activeToast = null;
    this.arcadeCallout = null;
    this.wingmanComms = null;
    if (!this._hasPickedPauseTabThisRun && (Storage.getCareerStats?.()?.totalRuns || 0) < 2) {
      this.pauseTab = 'controls';
      this.pauseSimpleMode = true;
    } else {
      this.pauseSimpleMode = false;
    }
    this.shotsFiredThisRun = 0;
    this.shotsHitThisRun = 0;
    this.dashUsesThisRun = 0;
    this.totalDashesAttempted = 0;
    this.input?.resetRunStartInput?.();
    this.sound?.stopHaptics?.();
    Storage.flushCombatStats?.();
    this._saveSession();
    this.announceA11y('Game paused');
    this._syncAudioState();
    this.onHudSync?.();
    this.checkPendingAppUpdateModal?.();
    return true;
  }

  resumeGame() {
    if (this.state !== 'PAUSED') return false;
    this.state = 'PLAYING';
    this._abandonConfirmUntil = 0;
    this._pendingBombBuy = null;
    this._buyingBombInFlight = false;
    this._pauseBombMsg = '';
    this.shotsFiredThisRun = 0;
    this.shotsHitThisRun = 0;
    this.dashUsesThisRun = 0;
    this.totalDashesAttempted = 0;
    this.titleSubscreen = null;
    if (typeof document !== 'undefined' && document.activeElement && document.activeElement !== this.input?.canvas) {
      try { document.activeElement.blur?.(); } catch (_) { }
    }
    this.input?.resetRunStartInput?.();
    this.input?.canvas?.focus?.({ preventScroll: true });
    this.sectorTransitionTimer = Math.max(this.sectorTransitionTimer || 0, 0.40);
    const hasLiveCombat = Boolean((this.enemies?.length || 0) > 0 || this.boss || (this.projectiles?.active?.length || 0) > 0);
    this.resumeCountdownTimer = hasLiveCombat ? 1.45 : 0;
    if (hasLiveCombat && this.player) {
      this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, 1.5);
    }
    if (this._pendingSpeedBoostArm) {
      this._pendingSpeedBoostArm = false;
      this.triggerSpeedBoost?.();
    }
    this._lastHealthyRenderAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.sound?.resume?.();
    this.loop?.setBackgrounded?.(false);
    this.loop?.resetTiming?.();
    this.loop?.ensureRunning?.();
    try {
      this.sound?.unlock?.();
      this.sound?.resume?.();
    } catch (_) { }
    if (this._restoredPausedLaunchPending) {
      this._restoredPausedLaunchPending = false;
      this.sound?.playLoadingTransition?.({ resume: true, queueIfSuspended: true });
    }
    this.announceA11y('Game resumed');
    this._syncAudioState();
    this.onHudSync?.();
    try {
      this.renderer?.render?.(this, 60);
    } catch (_) { }
    return true;
  }

  togglePause() {
    if (this.state === 'PLAYING') {
      return this.pauseGame();
    }
    if (this.state === 'PAUSED') {
      return this.resumeGame();
    }
    return false;
  }

  toggleMute() {
    const nextMuted = !this.sound.muted;
    this.sound.setMuted(nextMuted);
    Storage.saveAudioPrefs(nextMuted, this.sound.volume);
    this.onHudSync?.();
  }

  setVolume(vol) {
    this.sound.setVolume(vol);
    if (vol > 0 && this.sound.muted) {
      this.sound.setMuted(false);
    }
    Storage.saveAudioPrefs(this.sound.muted, this.sound.volume);
    this.onHudSync?.();
  }

  toggleAutoFire() {
    this.input.autoFire = !this.input.autoFire;
    if (this.input.autoFire) {
      this.input.touchFire = false;
    }
    Storage.setAutoFire?.(this.input.autoFire);
    this.showToast(
      `AUTO-FIRE: ${this.input.autoFire ? 'ON' : 'OFF (MANUAL)'}`,
      this.input.autoFire ? '#42ff9e' : '#ffb838'
    );
    this.onHudSync?.();
  }

  triggerSpeedBoost() {
    if (this.state !== 'PLAYING' || !this.player) return false;
    if (this.gameMode === 'daily' || this.gameMode === 'boss_rush') {
      this.showToast?.('SPEED BOOST DISABLED IN COMPETITIVE MODE', '#94a3b8', 1.8);
      return false;
    }
    if ((this.tacticalSpeedBoostTimer || 0) > 0) {
      this.showToast?.(`OVERDRIVE ACTIVE (${this.tacticalSpeedBoostTimer.toFixed(1)}s)`, '#42ff9e', 1.2);
      return false;
    }
    if ((this.tacticalSpeedCooldown || 0) > 0) {
      this.showToast?.(`SPEED OVERDRIVE RECHARGING (${Math.ceil(this.tacticalSpeedCooldown)}s)`, '#94a3b8', 1.4);
      return false;
    }
    this.tacticalSpeedBoostTimer = 6.0;
    this.tacticalSpeedCooldown = 14.0;
    this.player.speedBoostTimer = Math.max(this.player.speedBoostTimer || 0, 6.0);
    this.background?.setFlightSpeed?.(1.45);
    this.background?.triggerWarpSurge?.(1.2);
    this.particles?.spawnShockwave?.(this.player.x, this.player.y, '#42ff9e', 56, 2.2);
    this.sound?.playDashRecharge?.();
    this.triggerHaptic?.(14);
    this.showToast?.('⚡ THRUSTER OVERDRIVE 1.35X (6s)', '#42ff9e', 1.8);
    this.onHudSync?.();
    return true;
  }

  syncAfterImport() {
    this.highScores = Storage.getHighScores(this.difficultyMode);
    this.campaignLevel = Storage.getCampaignProgress?.().selectedLevel || 1;
    this.campaignWorldView = Math.max(1, Math.min(5, Math.ceil((this.campaignLevel || 1) / 10)));
    this.shipIdentityId = Storage.getShipIdentity?.() || 'interceptor';
    this.shipTrailId = Storage.getShipTrail?.() || 'ion_cyan';
    this.player?.setSkin?.(Storage.getShipSkin?.() || 'cyan');
    this.player?.applyHangarLoadout?.(Storage.getHangarLoadout?.() || {});
    this.loop.setTargetFps?.(Storage.getBatterySaver?.() ? 30 : 60);
    this.showToast('SAVE DATA RESTORED', '#42ff9e', 2.0);
  }

  returnToTitle() {
    const fromTestFlight = Boolean(this.isTestFlight);
    const fromPractice = Boolean(this.isPracticeMode);
    this.isTestFlight = false;
    this.isPracticeMode = false;
    if (!fromTestFlight && !fromPractice && (this.state === 'PLAYING' || this.state === 'PAUSED') && (this.player?.hp || 0) > 0) {
      const snapshot = this._buildSessionSnapshot();
      const banked = this._settleRunPoints?.() || 0;
      if (banked > 0) {
        this.analytics?.syncUpgrades?.({
          pendingPoints: Storage.getPendingScrapSync?.() || banked,
          hangarUnlocks: Storage.getHangarUnlocks?.() || [],
          hangarLoadout: Storage.getHangarLoadout?.() || null,
        });
      }
      if (snapshot) {
        snapshot.bankedScrap = this._alreadySettledScrap || banked || 0;
        this.suspendedRun = snapshot;
        Storage.saveActiveSession(snapshot);
      }
    } else if (!fromTestFlight && !fromPractice) {
      if (this.state === 'PLAYING' || this.state === 'PAUSED') {
        const banked = this._settleRunPoints?.() || 0;
        if (banked > 0) {
          this.analytics?.syncUpgrades?.({
            pendingPoints: Storage.getPendingScrapSync?.() || banked,
            hangarUnlocks: Storage.getHangarUnlocks?.() || [],
            hangarLoadout: Storage.getHangarLoadout?.() || null,
          });
        }
      }
      this.suspendedRun = null;
    }
    if (fromPractice) {
      this.campaignLevel = Storage.getCampaignProgress?.().selectedLevel || 1;
      this.suspendedRun = null;
    }
    this.state = 'TITLE';
    this._abandonConfirmUntil = 0;
    this.shotsFiredThisRun = 0;
    this.shotsHitThisRun = 0;
    this.dashUsesThisRun = 0;
    this.totalDashesAttempted = 0;
    this._lastSrAnnouncement = '';
    this.titleSubscreen = fromTestFlight ? 'hangar' : fromPractice ? 'campaign' : null;
    this.titleQuickLoadoutOpen = false;
    this.titleModeSelectOpen = false;
    this.menuSelectedIndex = 0;
    // A suspended run must survive returning to the title and a browser reload.
    if (!fromTestFlight && !this.suspendedRun) Storage.clearActiveSession();
    this._setupTitleDemo();
    this._syncAudioState();
    this.checkPendingAppUpdateModal?.();
    this.onHudSync?.();
  }

  _settleRunPoints() {
    if (this.isTestFlight || this.isPracticeMode) return 0;
    if (this._runPointsSettled) return 0;
    this._runPointsSettled = true;
    const hasProgress =
      (this.score || 0) > 0 ||
      (this.waveManager?.wave || 1) > 1 ||
      (this.enemiesKilledThisRun || 0) > 0 ||
      (this.runSurvivalSeconds || 0) >= 8 ||
      (this.bonusScrapEarned || 0) > 0;
    if (!hasProgress) return 0;

    const baseScrap = Storage.computeRunScrap?.(
      this.score || 0,
      this.waveManager?.wave || 1,
      this.perfectWavesThisRun || 0,
      this.maxCombo || 1
    ) || 0;
    // Early-progression salvage payout from kills/bosses + First-3-Runs Sortie Stipend
    // so new pilots unlock Orb Attractor (~850 Scrap) cleanly in <= 2 runs.
    const killSalvage = Math.round((this.enemiesKilledThisRun || 0) * 6 + (this.bossKillsThisRun || 0) * 180);
    const careerRuns = Storage.getCareerStats?.()?.totalRuns || 0;
    const starterStipend = careerRuns < 3 && (this.runSurvivalSeconds || 0) >= 6 ? 260 : 0;
    const prestigeMult = 1 + Math.min(1.0, (Storage.getPrestigeCount?.() || 0) * 0.05);
    const streakInfo = (this._alreadySettledScrap || 0) === 0
      ? (Storage.recordRunStreak?.() || { bonusPct: 0 })
      : (Storage.getRunStreak?.() || { bonusPct: 0 });
    const setScrapBonus = this.activeSetBonus?.scrapMult || 1.0;
    const clutchHpRatio = this.player ? (this.player.hp || 0) / Math.max(1, this.player.maxHp || 100) : 1;
    const clutchScrapMult = clutchHpRatio > 0 && clutchHpRatio <= 0.30 ? 1.25 : 1.0;
    const heroicScrapMult = this.heroicModifier === 'glass_hull' ? 1.4 : this.heroicModifier === 'hyper_swarm' ? 1.35 : 1.0;
    const totalMult = (prestigeMult + (streakInfo.bonusPct || 0) / 100) * (this.dailyChallenge?.scrapMult || 1.0) * setScrapBonus * clutchScrapMult * heroicScrapMult;
    const totalEarned = Math.max(0, Math.round((baseScrap + killSalvage + starterStipend + (this.bonusScrapEarned || 0)) * totalMult));
    const scrapEarned = Math.max(0, totalEarned - (this._alreadySettledScrap || 0));
    if ((this._runKillCountForMastery || 0) > 0 || (this._runBossCountForMastery || 0) > 0) {
      const mRes = Storage.recordShipMastery?.(
        this.player?.skin || Storage.getShipSkin?.() || 'cyan',
        this._runKillCountForMastery || 0,
        this._runBossCountForMastery || 0
      );
      this._runKillCountForMastery = 0;
      this._runBossCountForMastery = 0;
      if (mRes?.leveledUp) {
        this.showToast?.(`★ SHIP MASTERY LV.${mRes.level}! (+${(mRes.level - 1) * 3}% MAGNET & DASH)`, '#38f2ff', 3.0);
      }
    }
    if (scrapEarned > 0) {
      Storage.addScrap?.(scrapEarned);
      this._alreadySettledScrap = (this._alreadySettledScrap || 0) + scrapEarned;
    }
    this.lastScrapEarned = scrapEarned;
    if (!this.isPracticeMode) {
      if ((this.waveManager?.wave || 1) <= 4 && (this.bossKillsThisRun || 0) === 0) {
        Storage.recordLossStreak?.(true);
      } else {
        Storage.recordLossStreak?.(false);
      }
    }
    if (scrapEarned > 0) {
      Storage.recordDailyBountyProgress?.('scrap', scrapEarned);
    }
    this.bonusScrapEarned = 0;
    return scrapEarned;
  }

  expandHudTemporarily(duration = 3.0) {
    this.hudCompactState = 'FORCED_FULL';
    this.hudForceFullTimer = Math.max(this.hudForceFullTimer || 0, Number(duration) || 3.0);
    this.onHudSync?.();
  }

  _updateHudCompactState(dt = 0) {
    const prevState = this.hudCompactState;
    const prevLowLife = Boolean(this.hudLowLifeKeepVisible);
    const maxHp = Math.max(1, this.player?.maxHp || 100);
    this.hudLowLifeKeepVisible = (this.player?.hp || 0) / maxHp <= 0.25;

    const hudMode = Storage.getHudMode?.() || 'full';
    const forceFullEvent = Boolean(
      this.state !== 'PLAYING' ||
      this.boss ||
      this.waveManager?.isBossWave ||
      this.waveManager?.waveClearedData ||
      this.waveChoiceOffer ||
      (this.waveManager?.bannerTimer || 0) > 0
    );

    if (forceFullEvent || hudMode !== 'compact') {
      this.hudForceFullTimer = 0;
      this.hudCompactState = 'FULL';
    } else if (this.hudForceFullTimer > 0) {
      this.hudForceFullTimer = Math.max(0, this.hudForceFullTimer - dt);
      this.hudCompactState = this.hudForceFullTimer > 0 ? 'FORCED_FULL' : 'COMPACT';
    } else {
      this.hudCompactState = 'COMPACT';
    }

    if (prevState !== this.hudCompactState || prevLowLife !== this.hudLowLifeKeepVisible) {
      this.onHudSync?.();
    }
  }

  _setupTitleDemo() {
    this.hudCompactState = 'FULL';
    if (!Storage.hasSeenTitlePillTip?.()) {
      Storage.markTitlePillTipSeen?.();
    }
    this.sound?.stopHaptics?.();
    this.enemies.length = 0;
    this.boss = null;
    this.powerUps.length = 0;
    this.spawnPortals.length = 0;
    this.dangerZones.length = 0;
    this.bossBombs.length = 0;
    this.waveChoiceOffer = null;
    this.projectiles.clear();
    this.particles.clear();
    this.mushroomBlast = null;
    this.nuclearMissile = null;
    this.tsarBomba = null;
    this._buyingBombInFlight = false;
    this._pendingBombBuy = null;
    this._pauseBombMsg = '';
    this.tsarWakeFlash = 0;
    this.tsarAftermathTimer = 0;
    this.tsarImpactBannerTimer = 0;
    this.tsarChargeKills = 0;
    this.atomChargeTimer = 0;
    this.atomFiredFlashTimer = 0;
    this._usedAtomUsefully = false;
    this._bossBombPrimerGranted = false;
    this._recentAtomCasts = [];
    this._nearCollisionWarnCd = 0;
    this.atomResidualField = null;
    this._abilitySafeWindowTimer = 0;
    this._isOnboardingRun = ((Storage.getCareerStats?.()?.totalRuns || 0) <= 1);
    this._runTipsShown = new Set();
    this.chromaticTimer = 0;
    this.waveScanBurstTimer = 0;
    this.waveHeatHazeTimer = 0;
    this.eliteHerald = null;
    this._pendingUnlockThreatName = null;
    this._pendingUnlockThreatTimer = 0;
    this.weaponSwitchFlashTimer = 0;
    this.dashReadyFlashTimer = 0;
    this.atomReadyFlashTimer = 0;
    this.lowHpPulseTimer = 0;
    this.damageDirectionIndicator = null;
    this.pickupEdgeGlow = { timer: 0, maxTimer: 0.55, color: '#38f2ff' };
    this.comboEdgeGlow = { timer: 0, maxTimer: 0.42, color: '#00f0ff', intensity: 0 };
    this.comboPopScaleTimer = 0;
    this.comboTierPulseTimer = 0;
    this.perfectDodgeSlowMoTimer = 0;
    this.flowStateTimer = 0;
    this.feverMeter = 0;
    this.feverTimer = 0;
    this._runStartBestScore = 0;
    this._nearRecordNotified = false;
    this._newRecordAnnounced = false;
    this._comebackBoostApplied = false;
    this._flowSparkAccum = 0;
    this.dashBulletTimeTimer = 0;
    this.atomSlowZoneTimer = 0;
    this._atomSlowOrigin = null;
    this.combatQuietTimer = 1.5;
    this.combatUiAlpha = 1.0;
    this.screenFlash = { timer: 0, maxTimer: 0.08, color: '#00f0ff', alpha: 0 };
    this.waveFlashAlpha = 0;
    this.waveFlashColor = 'cyan';
    this.waveCompleteBanner = null;
    this.challengingStage = null;
    this._prevHpBelowMax = false;
    this.waveDisplayProgress = 0;
    this.killProgressPulse = 0;
    this._multiKillCount = 0;
    this._multiKillTimer = 0;
    this.waveCompleteSlowMoTimer = 0;
    this._waveCompletionTriggeredForWave = 0;
    this.dashSpeedLinesTimer = 0;
    this.atomSlowMoTimer = 0;
    this._slowMoCooldownUntil = 0;
    this._nearMissRewardCdUntil = 0;
    this.salvageVacuumTimer = 0;
    this.lastStandUsed = false;
    this.lastStandTimer = 0;
    this.styleScore = 0;
    this.tsarChargeKills = 0;
    this.wingmanComms = null;
    this.hangarEquipPulseTimer = 0;
    this._commsCooldownUntil = 0;
    this.goldenCourier = null;
    this._courierCooldown = 26;
    this.mysteryCrate = null;
    this._mysteryCrateCooldown = 34;
    this._shadowAceSpawnedThisRun = false;
    this._corruptedBountyTimer = 0;
    this._runKillCountForMastery = 0;
    this._runBossCountForMastery = 0;
    this.activeSetBonus = null;
    this.heroicModifier = 'none';
    this.levelExtractPortal = null;
    this.overchargePortal = null;
    this.overchargeNextWave = false;
    this.isTestFlight = false;
    this.nearMissCount = 0;
    this._nearMissStreak = 0;
    this._nearMissStreakTimer = 0;
    this.damageTakenThisRun = 0;
    this.bonusScrapEarned = 0;
    this.grazeArcs = [];
    this.plasmaWakes = [];
    this.phaseBlades = [];
    this.atomChainBlasts = [];
    this.unlockedMilestones = new Set();
    this.milestoneUnlockBanner = null;
    this.activeSynergies = new Set();
    this.pickedWaveUpgradeIds = new Set();
    this.envHazards = [];
    this.envHazardCooldown = 14.0;
    this.deathSeqTimer = 0;
    this.deathSeqMax = 0;
    this.bossKillSeqTimer = 0;
    this.scrapCountAnimTimer = 0;
    this._lastMusicLowHp = false;
    this._lastSrAnnouncement = '';
    this._abandonConfirmUntil = 0;
    this.shotsFiredThisRun = 0;
    this.shotsHitThisRun = 0;
    this.dashUsesThisRun = 0;
    this.totalDashesAttempted = 0;
    this.wave1MoveTime = 0;
    this.wave1Elapsed = 0;
    this._usedAtomUsefully = false;
    this._bossBombPrimerGranted = false;
    this._recentAtomCasts = [];
    this._nearCollisionWarnCd = 0;
    this.player._bombBayOpen = false;
    this.camera?.clearCinematicFocus?.();
    this.player.reset(this.renderer.width / 2, this.renderer.height * 0.65);
    this._demoSpawnTimer = 0.25;
  }

  flashScreen(color = '#00f0ff', duration = 0.08, alpha = 0.24) {
    if (Storage.getReducedMotion?.()) return;
    this.screenFlash = {
      timer: duration,
      maxTimer: Math.max(0.01, duration),
      color,
      alpha,
    };
  }

  _applyWaveIdentityPresentation(waveNumber = 1, playAudio = true) {
    const w = Math.max(1, Number(waveNumber) || 1);
    const id = this.waveManager?.identity || null;
    this.background?.setWave?.(w, id);
    if (playAudio && id?.stinger) {
      this.sound?.playWaveStinger?.(id.stinger);
    }
    if (!Storage.getReducedMotion?.() && id?.postProcess) {
      if (id.postProcess === 'chromatic') {
        this.chromaticTimer = Math.max(this.chromaticTimer || 0, 0.30);
      } else if (id.postProcess === 'scanlines') {
        this.waveScanBurstTimer = Math.max(this.waveScanBurstTimer || 0, 1.05);
      } else if (id.postProcess === 'heat_haze') {
        this.waveHeatHazeTimer = Math.max(this.waveHeatHazeTimer || 0, 1.45);
      }
    }
    const unlockKey = this.waveManager?.waveConfig?.unlockEnemy;
    if (w >= 2 && unlockKey && !this.isTestFlight) {
      const roleInfo = ENEMY_ROLE_INTROS[unlockKey] || ENEMY_ROLE_INTROS[String(unlockKey).replace(/-/g, '_')];
      if (roleInfo?.name) {
        this._pendingUnlockThreatName = roleInfo.name;
        this._pendingUnlockThreatTimer = 2.05;
      }
    }
    if (playAudio && (w === 1 || w % 5 === 0 || (this.gameMode === 'campaign' && w % 10 === 1))) {
      const brief = getSectorBriefing(Math.min(50, Math.max(1, w)));
      const rawLog = brief?.transmission || brief?.world?.log || '';
      const cleanLog = String(rawLog).replace(/^COMMS\s+LOG:\s*/i, '').trim();
      const accent = this.waveManager?.getWorldAccent?.(w)?.accent || brief?.world?.accent || '#43eaff';
      if (cleanLog) {
        this.triggerWingmanComms?.(cleanLog, accent, false, 1.85, { typewriter: true });
      }
    }
  }

  _triggerWaveClimaxPresentation(climaxEv, w = 640, h = 720) {
    if (!climaxEv) return;
    this.background?.triggerWarpSurge?.(1.15);
    this.camera?.addShake?.(climaxEv.cameraKick === 'medium' ? 0.45 : 0.24);
    this.sound?.playArcadeStinger?.(climaxEv.id === 'power_rain' ? 'weapon_max' : 'warning');
    if (!Storage.getReducedMotion?.()) {
      if (climaxEv.id === 'phase_rift' || climaxEv.id === 'pincer_surge') {
        this.chromaticTimer = Math.max(this.chromaticTimer || 0, 0.26);
      } else {
        this.waveScanBurstTimer = Math.max(this.waveScanBurstTimer || 0, 0.85);
      }
    }
    if (climaxEv.id === 'power_rain') {
      const dropTypes = ['spread', 'overdrive', 'coin'];
      dropTypes.forEach((t, idx) => {
        const px = Math.max(48, Math.min(w - 48, w * (0.28 + idx * 0.22)));
        const pu = new PowerUp(px, 68, t);
        pu.vx = 0;
        pu.vy = 48;
        this.powerUps.push(pu);
      });
      if (this.player) {
        this.player.overchargeTimer = Math.max(this.player.overchargeTimer || 0, 4.5);
      }
    } else if (climaxEv.id === 'phase_rift' && this.player) {
      const maxDc = this.player.getMaxDashCharges?.(this.waveManager?.wave || 1) || 2;
      this.player.dashCharges = Math.min(maxDc, (this.player.dashCharges || 0) + 1);
      this.player.dashCooldown = 0;
    }
  }

  /**
   * Full-screen neon wave completion flash (cyan normally, white every 5th milestone wave).
   */
  triggerWaveCompletionFlash(waveNumber = 1) {
    if (Storage.getReducedMotion?.()) {
      this.waveFlashAlpha = 0;
      return;
    }
    this.waveFlashAlpha = 0.75;
    this.waveFlashColor = waveNumber > 0 && waveNumber % 5 === 0 ? 'white' : 'cyan';
  }

  /**
   * Execute polished wave-clear feedback: flash, slow-mo, shockwave, geometric burst,
   * centered WAVE CLEARED + delayed HP repair banner, and cleanup of stray drones.
   */
  onWaveComplete(waveNumber, opts = {}) {
    const wNum = Math.max(1, Number(waveNumber) || this.waveManager.wave || 1);
    if (this._waveCompletionTriggeredForWave === wNum) return;
    this._waveCompletionTriggeredForWave = wNum;

    this.triggerWaveCompletionFlash(wNum);
    this.renderer.addShake(0, 1, 12);
    Storage.recordDailyBountyProgress?.('waves', 1);
    this.camera?.addShake?.(0.45);
    this.particles.spawnShockwave(this.player.x, this.player.y, '#00f0ff', 480, 3.8);
    this.particles.spawnGeometricExplosion?.(this.player.x, this.player.y, '#00f0ff', 22);
    // Celebratory multi-color hyper-casual confetti burst across screen on wave clear
    if (!Storage.getReducedMotion?.()) {
      const rw = this.renderer?.width || 640;
      const rh = this.renderer?.height || 480;
      const confettiCols = ['#00f0ff', '#42ff9e', '#ffd700', '#ff3df2', '#ffffff'];
      for (let ci = 0; ci < 4; ci++) {
        const cx = rw * (0.2 + ci * 0.2);
        const cy = rh * 0.28;
        this.particles.spawnSparks(cx, cy, confettiCols[ci % confettiCols.length], 6, 260, 2.0);
      }
    }
    this.waveCompleteSlowMoTimer = 0;
    this._triggerSlowMo('waveCompleteSlowMoTimer', opts.bossEliminated ? 0.35 : 0.32);

    const repairAmount = Math.max(12, 22 - wNum);
    const waveClearSec = this.waveManager?.waveTimer || 0;
    const splitInfo = waveClearSec > 0.2 ? Storage.recordWaveSplit?.(wNum, waveClearSec) : null;
    const perfectWave = !this.damageTakenThisWave;
    this.waveCompleteBanner = {
      wave: wNum,
      repairAmount,
      elapsed: 0,
      duration: opts.bossEliminated ? 2.2 : 2.1,
      healed: false,
      bossEliminated: Boolean(opts.bossEliminated),
      bossName: opts.bossName || '',
      splitInfo,
      perfectWave,
    };
    this.sound?.playArcadeStinger?.(
      opts.bossEliminated ? 'stage_clear' : perfectWave ? 'perfect_wave' : 'stage_clear'
    );
    if (opts.bossEliminated) {
      this.showArcadeCallout('TARGET DESTROYED', '#ffd700', `${String(opts.bossName || 'SECTOR BOSS').toUpperCase()} ELIMINATED`, 1.85);
    } else if (perfectWave || wNum === 3 || wNum % 5 === 0) {
      if (perfectWave && !Storage.getReducedMotion?.()) {
        this.particles.spawnSparks(this.player.x, this.player.y, '#ffd700', 14, 240, 2.2);
      }
      const nextGoal = Storage.getNextUnlockGoal?.();
      const subCallout = nextGoal
        ? `NEXT GOAL: ${String(nextGoal.title || '').toUpperCase()}`
        : `SECTOR BONUS +${repairAmount} HULL`;
      this.showArcadeCallout?.(
        perfectWave ? '★ PERFECT WAVE CLEAR' : `SECTOR MILESTONE • W${wNum}`,
        perfectWave ? '#ffd700' : '#42ff9e',
        subCallout,
        1.7
      );
    }

    // Vaporize remaining stray normal enemies & portals without re-entering kill triggers
    let strayVfx = 0;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const rem = this.enemies[i];
      if (!rem) continue;
      if (strayVfx < 5) {
        strayVfx += 1;
        this.particles.spawnExplosion(rem.x, rem.y, '#00f0ff', 0.9);
      }
      this.enemies.splice(i, 1);
    }
    this.spawnPortals.length = 0;

    if (opts.bossEliminated && wNum % 5 === 0 && this.gameMode !== 'boss_rush') {
      this.startChallengingStage(wNum);
    }
  }

  /**
   * Galaga-style zero-risk bonus convoy after Sector Bosses (W5, W10, W15...).
   */
  startChallengingStage(waveNum = 5) {
    const rw = this.renderer?.width || 640;
    const rh = this.renderer?.height || 640;
    const total = 8;
    this.challengingStage = {
      active: true,
      wave: waveNum,
      timer: 12.0,
      maxTimer: 12.0,
      total,
      killed: 0,
      bonusAwarded: false,
    };
    this.projectiles.forEachActive?.((p) => {
      if (!p.isPlayer) p.life = 0;
    });
    for (let i = 0; i < total; i++) {
      const fromLeft = i % 2 === 0;
      const row = Math.floor(i / 2);
      const sx = fromLeft ? 44 + row * 36 : rw - 44 - row * 36;
      const sy = Math.min(rh * 0.42, 110 + row * 36);
      const bonusDrone = new Enemy('scout', sx, sy, Math.max(1, waveNum), {
        passiveBonus: true,
        dirSign: fromLeft ? 1 : -1,
        baseY: sy,
        ribbonPhase: i * 0.75,
        isElite: false,
      });
      bonusDrone.color = '#fbbf24';
      bonusDrone.maxHp = Math.max(18, Math.round(bonusDrone.maxHp * 0.65));
      bonusDrone.hp = bonusDrone.maxHp;
      bonusDrone.score = 150;
      this.enemies.push(bonusDrone);
    }
    this.sound.playArcadeStinger?.('weapon_max');
    this.showToast?.('🎯 CHALLENGING STAGE — ZERO-RISK BONUS CONVOY (12s)!', '#fbbf24', 2.6);
  }

  createSpeedLines(duration = 0.25) {
    this.dashSpeedLinesTimer = Math.max(this.dashSpeedLinesTimer || 0, duration);
    this.background.triggerDash?.(duration);
    this.particles.speedLines?.(this.player.x, this.player.y, this.player.angle, 7);
    for (let k = 0; k < 6; k++) {
      this.background.spawnSpeedLine?.();
    }
  }

  _applyHudScalePref() {
    if (typeof document === 'undefined' || !document.body) return;
    const scaleMode = Storage.getHudScale?.() || 'normal';
    document.body.dataset.hudScale = scaleMode;
  }

  _triggerSlowMo(timerProp, durationSec, bypassCooldown = false) {
    if (Storage.getReducedMotion?.() || Storage.getSlowMotionEnabled?.() === false) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!bypassCooldown && now < (this._slowMoCooldownUntil || 0)) return false;
    const cappedDur = bypassCooldown ? durationSec : Math.min(0.40, Math.max(0.05, durationSec));
    this[timerProp] = Math.max(this[timerProp] || 0, cappedDur);
    if (!bypassCooldown) {
      this._slowMoCooldownUntil = now + 1500;
    }
    return true;
  }

  /**
   * Central Combat Feedback Event Bus (Spec 11.1):
   * Coordinates VFX, material hit flash, floating combat text, per-entity hitstop,
   * directional trauma shake, and spatially panned audio from a single dispatcher.
   */
  onCombatEvent(event) {
    if (!event) return;
    const {
      type,
      target = null,
      damage = 0,
      isCrit = false,
      isWeakPoint = false,
      damageType = 'hull',
      weaponId = 'standard',
      weaponKind = 'bullet',
      position = null,
      direction = null,
    } = event;
    const rw = Math.max(1, this.renderer?.width || 640);
    const sx = position?.x ?? target?.x ?? this.player?.x ?? rw * 0.5;
    const sy = position?.y ?? target?.y ?? this.player?.y ?? 200;
    const pan = Math.max(-0.6, Math.min(0.6, (sx / rw - 0.5) * 1.35));
    const flashMode = Storage.getHitFlashMode?.() || 'full';
    const dmgMode = Storage.getDamageNumberMode?.() || 'full';
    const flashDur = flashMode === 'off' ? 0 : flashMode === 'low' ? 0.045 : 0.085;
    const wProf = WEAPON_FEEDBACK_PROFILES[weaponId] || WEAPON_FEEDBACK_PROFILES[weaponKind] || WEAPON_FEEDBACK_PROFILES.standard;

    if (type === 'enemy_hit' || type === 'shield_break') {
      const isShield = damageType === 'shield' || type === 'shield_break';
      const isBreak = type === 'shield_break';
      const isOverkill = Boolean(
        target && target.hp <= 0 && damage >= Math.max(24, (target.maxHp || 30) * 0.75)
      );
      if (target) {
        target.hitFlash = Math.max(target.hitFlash || 0, isBreak ? flashDur * 1.35 : flashDur);
        target.hitFlashColor = isBreak || isCrit ? '#ffffff' : isShield ? '#00d4ff' : '#ff6b4a';
        const hsDur = isBreak ? 0.085 : isCrit ? 0.055 : Math.max(wProf.hitstopSec || 0, damage >= 38 ? 0.03 : 0);
        if (hsDur > 0) {
          if (typeof target.applyHitstop === 'function') {
            target.applyHitstop(hsDur);
          } else {
            target.hitstopTimer = Math.min(0.12, Math.max(target.hitstopTimer || 0, hsDur));
          }
        }
      }
      const hitAngle = direction ? Math.atan2(direction.y || -1, direction.x || 0) : -Math.PI / 2;
      this.particles.hitSparks?.(sx, sy, hitAngle, isBreak ? 12 : isCrit ? 9 : wProf.hitCount);
      this.particles.spawnHitMarker?.(
        sx,
        sy,
        Boolean(isCrit || isBreak || target?.isElite),
        isBreak ? '#ffffff' : isShield ? '#00d4ff' : isCrit ? '#facc15' : wProf.hitColor
      );
      if (isBreak) {
        this.particles.spawnShockwave(sx, sy, '#00d4ff', 54, 2.5);
        this.particles.spawnSparks(sx, sy, '#ffffff', 12, 240, 2.2);
        this.sound.playShieldBreak?.(pan);
        this.renderer.addTrauma?.(0.32, direction?.x || 0, direction?.y || 1, 'med');
      } else {
        this.particles.spawnSparks(
          sx,
          sy,
          isShield ? '#00d4ff' : isCrit ? '#facc15' : (wProf.hitColor || target?.color || '#ff6b4a'),
          isCrit ? 8 : wProf.hitCount,
          isCrit ? 220 : wProf.hitSpeed,
          isCrit ? 1.85 : wProf.hitSize
        );
        if (this.sound.playHitConfirm) {
          this.sound.playHitConfirm({ type: isShield ? 'shield' : 'hull', isCrit, isWeakPoint, pan, combo: this.combo || 1 });
        } else {
          this.sound.playHitTick?.(pan);
        }
        if (isCrit || target?.isElite) {
          this.renderer.addTrauma?.(isCrit ? 0.16 : 0.1, direction?.x || 0, direction?.y || 1, 'high');
          if (target?.isElite) {
            this.sound.playEliteHit?.();
          }
        }
      }
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const minDmgPop = (this.waveManager?.wave || 1) <= 3 ? 8 : 18;
      if (
        dmgMode !== 'off' &&
        damage > 0 &&
        (isCrit ||
          isBreak ||
          isOverkill ||
          (damage >= minDmgPop && (!target?._lastDmgPopAt || nowMs - target._lastDmgPopAt > 175)))
      ) {
        if (target) target._lastDmgPopAt = nowMs;
        const kind = isOverkill ? 'overkill' : isCrit ? 'crit' : isShield ? 'shield' : 'normal';
        const label = isOverkill ? `⚡${Math.round(damage)} EXECUTE` : String(Math.round(damage));
        const popScale = Math.min(1.25, 0.78 + damage / 85);
        if (this.particles.spawnCombatText) {
          this.particles.spawnCombatText(sx + (Math.random() - 0.5) * 14, sy - 10, label, {
            kind,
            mode: dmgMode,
            scale: popScale,
            numericAmount: damage,
          });
        } else {
          this.particles.spawnPopup(
            sx + (Math.random() - 0.5) * 14,
            sy - 10,
            label,
            isCrit ? '#fde047' : '#7df9ff',
            popScale
          );
        }
      }
    } else if (type === 'enemy_kill') {
      if (target?._wasShielded) {
        this.particles.spawnShockwave(sx, sy, '#ff6b4a', 62, 2.3);
        this.particles.spawnSparks(sx, sy, '#00d4ff', 10, 220, 1.8);
      }
    } else if (type === 'boss_hit') {
      if (this.boss) {
        this.boss.hitFlash = Math.max(this.boss.hitFlash || 0, flashDur);
        this.boss.hitFlashColor = isCrit || isWeakPoint ? '#ffffff' : '#ff6b4a';
        if (isWeakPoint) {
          this.boss.hitstopTimer = Math.min(0.12, Math.max(this.boss.hitstopTimer || 0, 0.065));
        }
      }
      if (this.sound.playHitConfirm) {
        this.sound.playHitConfirm({ type: 'hull', isCrit: Boolean(isCrit || isWeakPoint), isWeakPoint, pan, combo: this.combo || 1 });
      } else {
        this.sound.playHitTick?.(pan);
      }
    } else if (type === 'player_shield_break') {
      this.particles.spawnShockwave(sx, sy, '#00d4ff', 68, 2.8);
      this.particles.spawnSparks(sx, sy, '#ffffff', 16, 260, 2.4);
      this.particles.spawnPopup(sx, sy - 38, '⚡ SHIELD BROKEN!', '#00d4ff', 1.15);
      this.sound.playShieldBreak?.(0);
      this.renderer.addTrauma?.(0.45, direction?.x || 0, direction?.y || 1, 'med');
    } else if (type === 'ability_empty') {
      this.sound.playEmptyClick?.();
    } else if (type === 'ability_ready') {
      this.sound.playDashReady?.();
    }
  }

  onEnemyHit(enemy, proj = null, hitResult = null) {
    if (!enemy) return;
    if (proj?.isPlayer) {
      this.shotsHitThisRun = (this.shotsHitThisRun || 0) + 1;
    }
    const sx = proj ? proj.x : enemy.x;
    const sy = proj ? proj.y : enemy.y;
    const dmg = Math.round(hitResult?.effectiveDamage ?? proj?.damage ?? 0);
    const hitAngle = proj && typeof proj.angle === 'number'
      ? proj.angle
      : Math.atan2(enemy.y - this.player.y, enemy.x - this.player.x);
    const evtType = hitResult?.shieldBroke ? 'shield_break' : 'enemy_hit';
    const damageType = hitResult?.shieldDeflected ? 'shield' : 'hull';
    this.onCombatEvent({
      type: evtType,
      target: enemy,
      damage: dmg,
      isCrit: Boolean(proj?.isCrit),
      damageType,
      weaponId: proj?.weaponId || this.player?.hangarWeapon || proj?.kind || 'standard',
      weaponKind: proj?.kind || 'bullet',
      position: { x: sx, y: sy },
      direction: { x: Math.cos(hitAngle), y: Math.sin(hitAngle) },
    });
  }

  _syncAudioState() {
    this.sound.setHapticsEnabled?.(Storage.getHapticsEnabled?.() ?? true);
    this.sound.setMonoAudio?.(Storage.getMonoAudio?.() ?? false);
    this.sound.setMuteMusicOnly?.(Storage.getMuteMusicOnly?.() ?? false);
    this.sound.setImportantSfxOnly?.(Storage.getImportantSfxOnly?.() ?? false);
    const lowHp = Boolean(
      this.state === 'PLAYING' &&
      this.player &&
      this.player.hp > 0 &&
      (this.player.hp / (this.player.maxHp || 100)) < 0.40
    );
    this._lastMusicLowHp = lowHp;
    const bossOnScreen = this.state === 'PLAYING' && Boolean(this.boss || (this.bossArrivalTimer || 0) > 0);
    this.background?.setBossMode?.(bossOnScreen, this.boss?.accentColor || null);
    const activeWave = this.waveManager?.wave || 1;
    const activeWorld =
      this.levelManager?.getLevelConfig?.(this.campaignLevel)?.world ||
      1 + (Math.floor((activeWave - 1) / 10) % 5);
    this.sound.setMusicState({
      isBoss: this.state === 'PLAYING' && this.waveManager.isBossWave && Boolean(this.boss),
      bossPhase: this.boss?.phase || 1,
      hyperOverdrive: Boolean(this.player?.isHyperOverdrive),
      isPaused: this.state === 'PAUSED' || this.state === 'PERK_DRAFT',
      isTitle: this.state === 'TITLE' || this.state === 'GAME_OVER',
      combo: this.combo || 1,
      wave: activeWave,
      lowHp,
      world: activeWorld,
      bulletTime: Boolean(
        this.state === 'PLAYING' &&
        ((this.flowStateTimer || 0) > 0 || (this.dashBulletTimeTimer || 0) > 0 || (this.atomSlowZoneTimer || 0) > 0)
      ),
    });
    if (this.thrusterAudio) {
      this.thrusterAudio.setMuted(this.sound.muted, (this.sound.volume ?? 0.65) * (this.sound.sfxVolume ?? 1));
      if (this.state !== 'PLAYING') {
        this.thrusterAudio.stop();
      }
    }
  }

  _fixedUpdate(dt) {
    try {
      if (this.input.update) {
        this.input.update(dt);
      } else {
        this.input.updateMotion?.(dt);
      }
      if (this.state === 'GAME_OVER' || this.state === 'PAUSED') {
        this.activeToast = null;
        this.arcadeCallout = null;
        this._activeMsg = null;
        this._msgQueue = [];
      } else {
        const waveAnnounceBlocking = this.state === 'PLAYING' && (this.waveManager?.bannerTimer || 0) > 0;
        if (this._activeMsg && !waveAnnounceBlocking) {
          this._activeMsg.timer = (this._activeMsg.timer ?? this._activeMsg.duration) - dt;
          if (this._activeMsg.kind === 'callout' && this.arcadeCallout) {
            this.arcadeCallout.timer = this._activeMsg.timer;
          } else if (this.activeToast) {
            this.activeToast.timer = this._activeMsg.timer;
          }
          if (this._activeMsg.timer <= 0) {
            const nextMsg = this._msgQueue?.shift() || null;
            this._activeMsg = nextMsg;
            if (nextMsg) {
              nextMsg.timer = nextMsg.duration;
              if (nextMsg.kind === 'callout') {
                this.activeToast = null;
                this.arcadeCallout = { title: nextMsg.text, sub: nextMsg.sub, color: nextMsg.color, timer: nextMsg.timer, maxTimer: nextMsg.maxTimer };
              } else {
                this.arcadeCallout = null;
                this.activeToast = { text: nextMsg.text, color: nextMsg.color, timer: nextMsg.timer, maxTimer: nextMsg.maxTimer };
              }
            } else {
              this.activeToast = null;
              this.arcadeCallout = null;
            }
          }
        }
      }
      this._handleGlobalInputs();

      if (this.state === 'PLAYING' && this.loop?._running && !this._emptyCanvasWarned && (this.elapsedRunTime || 0) >= 2.2) {
        const nowRenderMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (nowRenderMs - (this._lastHealthyRenderAt || nowRenderMs) > 2200) {
          this._emptyCanvasWarned = true;
          this.recoverFromRenderFailure?.('empty_canvas_timeout');
          this.showToast?.('⚠ GRAPHICS STALLED — TRY LOWERING VFX QUALITY IN SETTINGS', '#ffbe4d', 3.2, { urgent: true });
        }
      }
      if (this.state === 'TITLE') {
        this._updateTitleDemo(dt);
        const titleModalBusy = Boolean(
          this.titleSubscreen ||
          this.titleModeSelectOpen ||
          this.titleQuickLoadoutOpen ||
          this.appUpdateModalOpen ||
          this.isDomModalOpen?.()
        );
        const hasTitleInput = Boolean(
          this.input?.pointerJustClicked ||
          this.input?.pointerDown ||
          this.input?.touchDragging ||
          (this.input?.keysJustPressed && this.input.keysJustPressed.size > 0) ||
          Math.abs(this.input?.wheelDeltaY || 0) > 0.1
        );
        if (titleModalBusy || hasTitleInput) {
          this.titleIdleTimer = 0;
          this.titleAttractFade = Math.max(0, (this.titleAttractFade || 0) - dt * 5.0);
        } else {
          this.titleIdleTimer = (this.titleIdleTimer || 0) + dt;
          if (this.titleIdleTimer >= 40.0) {
            this.titleAttractFade = Math.min(1, (this.titleAttractFade || 0) + dt * 0.9);
          } else {
            this.titleAttractFade = Math.max(0, (this.titleAttractFade || 0) - dt * 3.0);
          }
        }
        if ((this.hangarAtomPreviewTimer || 0) > 0) {
          this.hangarAtomPreviewTimer = Math.max(0, this.hangarAtomPreviewTimer - dt);
        }
        if ((this.hangarPreviewHitFlash || 0) > 0) {
          this.hangarPreviewHitFlash = Math.max(0, this.hangarPreviewHitFlash - dt);
        }
        if (this.hangarPreviewHits && this.hangarPreviewHits.length > 0) {
          for (let i = this.hangarPreviewHits.length - 1; i >= 0; i--) {
            const ph = this.hangarPreviewHits[i];
            ph.ox += ph.vx * dt;
            ph.oy += ph.vy * dt;
            ph.life -= dt;
            if (ph.life <= 0) this.hangarPreviewHits.splice(i, 1);
          }
        }
        if (this.hangarPreviewBolts && this.hangarPreviewBolts.length > 0) {
          for (let i = this.hangarPreviewBolts.length - 1; i >= 0; i--) {
            const pb = this.hangarPreviewBolts[i];
            pb.ox += pb.vx * dt;
            pb.oy += pb.vy * dt;
            pb.life -= dt;
            if (pb.ox >= 112 && !pb.hitDone) {
              pb.hitDone = true;
              this.hangarPreviewHitFlash = 0.14;
              if (!this.hangarPreviewHits) this.hangarPreviewHits = [];
              const ratingsHit = Storage.getBuildRatings?.(null, this.shipIdentityId || 'interceptor');
              const estHitDmg = Math.max(18, Math.round((ratingsHit?.estDps || 140) * 0.22));
              for (let s = 0; s < 4; s++) {
                const ang = Math.random() * Math.PI * 2;
                const spd = 45 + Math.random() * 85;
                this.hangarPreviewHits.push({
                  ox: 118,
                  oy: pb.oy * 0.45,
                  vx: Math.cos(ang) * spd,
                  vy: Math.sin(ang) * spd,
                  color: pb.color || '#38f2ff',
                  life: 0.34,
                  dmgLabel: s === 0 ? `-${estHitDmg} DPS` : '',
                });
              }
              this.hangarPreviewBolts.splice(i, 1);
              continue;
            }
            if (pb.life <= 0) this.hangarPreviewBolts.splice(i, 1);
          }
        }
      } else if (this.state === 'PLAYING') {
        this._updatePlaying(dt);
      } else if (this.state === 'GAME_OVER') {
        if ((this.deathSeqTimer || 0) > 0) {
          this.deathSeqTimer = Math.max(0, this.deathSeqTimer - dt);
          const deathDt = dt * 0.38;
          this.background.setFlightSpeed?.(0.45);
          this.background.update(deathDt, 0, -25);
          this.particles.update(deathDt);
          this.camera?.update?.(deathDt, { x: this.player.x, y: this.player.y, vx: 0, vy: 0, angle: this.player.angle }, 200);
          if (this.deathSeqTimer === 0) {
            this.camera?.clearCinematicFocus?.();
          }
        } else {
          this.scrapCountAnimTimer = Math.min(2.0, (this.scrapCountAnimTimer || 0) + dt);
          if (this.goTally && !this.goTally.skipped && this.goTally.timer < this.goTally.duration) {
            this.goTally.timer = Math.min(this.goTally.duration, this.goTally.timer + dt);
            const step = Math.floor((this.goTally.timer / this.goTally.duration) * 10);
            if (step !== this.goTally.lastTickStep) {
              this.goTally.lastTickStep = step;
              if (step >= 10) {
                this.sound?.playTallyChime?.(3);
              } else if (step % 2 === 0) {
                this.sound?.playScoreTick?.(step);
              }
            }
          }
          if ((this.continueOfferTimer || 0) > 0) {
            this.continueOfferTimer = Math.max(0, this.continueOfferTimer - dt);
            const secNow = Math.ceil(this.continueOfferTimer);
            if (secNow > 0 && secNow !== this._lastContinueTickSec && !this.enteringInitials) {
              this._lastContinueTickSec = secNow;
              this.sound?.playContinueTick?.(secNow);
            }
          }
          this.background.setFlightSpeed?.(0.65);
          this.background.update(dt, 0, -35);
          this.particles.update(dt);
        }
        this.renderer.updateShake(dt);
      }
      if (this.state === 'PLAYING' || this.state === 'GAME_OVER') {
        const targetDisp = Math.max(0, Math.round(this.score || 0));
        if ((this.displayScore || 0) < targetDisp) {
          const diff = targetDisp - (this.displayScore || 0);
          const step = Math.max(diff * Math.min(1, dt * 16), Math.ceil(diff * 0.2));
          this.displayScore = Math.min(targetDisp, (this.displayScore || 0) + step);
        } else {
          this.displayScore = targetDisp;
        }
      }
      // PAUSED leaves world frozen while still consuming input edge triggers & pause scroll
      if ((this.input?.outerTouchPulseTimer || 0) > 0) {
        this.input.outerTouchPulseTimer = Math.max(0, this.input.outerTouchPulseTimer - dt);
      }
      if (this.state === 'PAUSED' || (this.state === 'TITLE' && this.titleSubscreen === 'settings')) {
        const sb = this.renderer?._pauseScrollBounds;
        const rawScroll = (this.input?.wheelDeltaY || 0) + (this.input?.touchScrollDeltaY || 0);
        if (sb && Math.abs(rawScroll) > 0.25) {
          this.pauseScrollY = Math.max(0, Math.min(sb.maxScroll || 0, (this.pauseScrollY || 0) + rawScroll));
        }
      }
    } finally {
      this.input?.endTick?.();
    }
  }

  _handleGlobalInputs() {
    if (this.isDomModalOpen?.()) {
      return;
    }
    const typingInitials = this.state === 'GAME_OVER' && this.enteringInitials;

    if (!typingInitials) {
      if (this.input.wasPressed('KeyM')) {
        this.toggleMute();
      }
      if (this.input.wasPressed('KeyF')) {
        this.toggleAutoFire();
      }
      if (this.input.wasPressed('KeyB') && this.state === 'PLAYING') {
        this.tryRebuyMultiFire();
      }
      if (this.input.wasPressed('Slash') && this.state === 'PLAYING') {
        this.pauseTab = 'controls';
        this.pauseGame();
        return;
      }
      if (this.state === 'PAUSED' && (this.input.wasPressed('Slash') || this.input.wasPressed('KeyC'))) {
        this.pauseTab = this.pauseTab === 'controls' ? 'loadout' : 'controls';
        this.sound?.playUiClick?.();
        return;
      }
      if (this.input.wasPressed('KeyR') && (this.state === 'GAME_OVER' || this.state === 'PAUSED')) {
        this.deathSeqTimer = 0;
        this.camera?.clearCinematicFocus?.();
        this.startGame(false);
        return;
      }
      if (this.input.wasPressed('F3') || this.input.wasPressed('Backquote')) {
        this.debugDirectorOverlay = !this.debugDirectorOverlay;
        this.sound?.playUiClick?.();
        return;
      }
      if (this.debugDirectorOverlay && this.state === 'PLAYING' && this.input.wasPressed('F4')) {
        this.replayLastWaveSeed?.();
        return;
      }
      if (this.input.wasPausePressed()) {
        if (this.appUpdateModalOpen && this.appUpdateAvailable && !this.appUpdateMandatory && this.input.wasPressed('Escape')) {
          this.appUpdateModalOpen = false;
          Storage.setDismissedUpdateVersion?.(this.appUpdateVersion);
          return;
        }
        if (this.state === 'PLAYING' || this.state === 'PAUSED') {
          this.togglePause();
          return;
        }
        if (this.state === 'TITLE' && (this.titleQuickLoadoutOpen || this.titleModeSelectOpen) && this.input.wasPressed('Escape')) {
          if (this.titleModeSelectOpen && this._modeSelectPrev) {
            this.gameMode = this._modeSelectPrev.gameMode;
            this.difficultyMode = this._modeSelectPrev.difficultyMode;
            this._modeSelectPrev = null;
          }
          this.titleQuickLoadoutOpen = false;
          this.titleModeSelectOpen = false;
          return;
        }
        if (this.state === 'TITLE' && !this.titleSubscreen && this.input.wasPressed('Escape')) {
          this.onRequestExitConfirm?.();
          return;
        }
      }
      if (this.state === 'PLAYING' && this.waveChoiceOffer) {
        if (this.input.wasPressed('Digit1') || this.input.wasPressed('Numpad1')) {
          this.selectWaveChoice(0);
          return;
        }
        if (this.input.wasPressed('Digit2') || this.input.wasPressed('Numpad2')) {
          this.selectWaveChoice(1);
          return;
        }
        if (this.input.wasPressed('Digit3') || this.input.wasPressed('Numpad3')) {
          this.selectWaveChoice(2);
          return;
        }
        if (this.input.wasPressed('ArrowLeft') || this.input.wasPressed('KeyA')) {
          const curIdx = this.waveChoiceOffer.selectedIndex ?? 1;
          this.waveChoiceOffer.selectedIndex = (curIdx + 2) % 3;
          this.sound?.playMenuHover?.();
          return;
        }
        if (this.input.wasPressed('ArrowRight') || this.input.wasPressed('KeyD')) {
          const curIdx = this.waveChoiceOffer.selectedIndex ?? 1;
          this.waveChoiceOffer.selectedIndex = (curIdx + 1) % 3;
          this.sound?.playMenuHover?.();
          return;
        }
        if (this.input.wasPressed('Enter') || this.input.wasPressed('Space')) {
          this.selectWaveChoice(this.waveChoiceOffer.selectedIndex ?? 1);
          return;
        }
      }
    }

    if (
      this.state === 'TITLE' &&
      !this.titleSubscreen &&
      (this.titleAttractFade || 0) > 0.04 &&
      (
        this.input?.pointerJustClicked ||
        this.input?.pointerDown ||
        this.input?.touchDragging ||
        (this.input?.keysJustPressed && this.input.keysJustPressed.size > 0)
      )
    ) {
      const wasObscured = (this.titleAttractFade || 0) >= 0.35;
      this.titleIdleTimer = 0;
      this.titleAttractFade = 0;
      if (wasObscured) {
        this.sound?.playUiClick?.();
        return;
      }
    }

    // Update hover feedback for Canvas UI buttons
    const prevHoverHit = this.renderer.hoveredButtonId;
    const hoverHit = this.renderer.hitTestButton(this.input.mouseX, this.input.mouseY);
    this.renderer.hoveredButtonId = hoverHit;
    if (hoverHit && hoverHit !== prevHoverHit && this.state !== 'PLAYING' && !this.input.touchDragging) {
      this.titleKeyboardFocusActive = false;
      this.sound?.playMenuHover?.();
    }
    if (this.renderer.canvas?.style) {
      this.renderer.canvas.style.cursor =
        (this.state !== 'PLAYING' && hoverHit)
          || (hoverHit && (hoverHit.startsWith('wave_choice_') || hoverHit === 'bottom_weapon_switch' || hoverHit === 'tsar_bomba_btn' || hoverHit === 'sector_next' || hoverHit === 'sector_hangar' || hoverHit === 'dismiss_move_gesture' || hoverHit === 'dismiss_tutorial_tips'))
          ? 'pointer'
          : 'crosshair';
    }

    // Handle Canvas button clicks
    if (this.input.pointerJustClicked) {
      const hitId = hoverHit;
      if (hitId) {
        this.input?.notifyUiTap?.();
        this.renderer?.triggerButtonPress?.(hitId);
        if (this.state !== 'PLAYING') {
          this.triggerHaptic?.(8);
        }
      }
      if (hitId || this.state !== 'PLAYING') {
        const rippleCol =
          hitId === 'start' || hitId === 'resume_suspended' || hitId === 'retry'
            ? '#7df9ff'
            : hitId === 'hangar_test_flight'
              ? '#42ff9e'
              : '#38f2ff';
        this.renderer?.spawnTapRipple?.(this.input.mouseX, this.input.mouseY, rippleCol);
      }
      if (hitId && this.state !== 'PLAYING') {
        const isPrimaryAction = hitId === 'start' || hitId === 'resume_suspended' || hitId === 'start_campaign_level' || hitId === 'retry' || hitId === 'restart';
        this.sound?.playMenuClick?.(isPrimaryAction);
      }
      if (this.state === 'PAUSED' && this._pendingBombBuy) {
        if (hitId === 'confirm_buy_bomb') {
          this.confirmPendingBombBuy();
          return;
        }
        if (hitId === 'cancel_buy_bomb' || !hitId) {
          this.cancelPendingBombBuy();
          return;
        }
        return;
      }
      if (this.state === 'PLAYING' && hitId === 'tsar_bomba_btn') {
        this.detonateTsarBomba({ confirmIfEmpty: true });
        return;
      }
      if (this.state === 'PLAYING' && hitId === 'atom_btn') {
        this.detonateAtomicBomb({ confirmIfEmpty: true });
        return;
      }
      if (this.state === 'PLAYING' && hitId === 'bottom_weapon_switch') {
        this.input.triggerWeaponSwitchAction();
        return;
      }
      if (this.state === 'PLAYING' && hitId === 'dismiss_move_gesture') {
        Storage.setHideMoveGesture?.(true);
        Storage.setTutorialCompleted?.(true);
        this.tutorialCompleted = true;
        this.moveGestureHintTimer = 0;
        this.sound.playUiClick?.();
        this.showToast('LAUNCH GUIDE HIDDEN (RE-ENABLE IN CONTROLS)', '#94a3b8', 2.0);
        this.onHudSync?.();
        return;
      }
      if (hitId && hitId.startsWith('pause_tab_')) {
        const prevTab = this.pauseTab || 'loadout';
        const nextTab = hitId.replace('pause_tab_', '');
        this.pauseTab = nextTab;
        this.renderer?.triggerPauseTabSlide?.(nextTab, prevTab);
        this._hasPickedPauseTabThisRun = true;
        this.pauseScrollY = 0;
        this.pauseAdvancedOpen = false;
        return;
      }
      if (hitId === 'toggle_pause_advanced') {
        this.pauseAdvancedOpen = !this.pauseAdvancedOpen;
        this.pauseScrollY = 0;
        this.sound?.playUiClick?.();
        return;
      }
      if (this.state === 'PLAYING' && hitId === 'wave_choice_reroll') {
        this.rerollWaveChoices?.();
        return;
      }
      if (this.state === 'PLAYING' && hitId === 'wave_choice_hold' && this.waveChoiceOffer) {
        this.waveChoiceOffer.reviewPaused = !this.waveChoiceOffer.reviewPaused;
        this.sound?.playUiClick?.();
        return;
      }
      if (this.state === 'PLAYING' && hitId && hitId.startsWith('wave_choice_')) {
        const idx = parseInt(hitId.replace('wave_choice_', ''), 10);
        if (!Number.isNaN(idx)) this.selectWaveChoice(idx);
        return;
      }
      if (hitId === 'resume_suspended') {
        this.startGame(true, false, false);
        return;
      }
      if (hitId === 'instant_retry') {
        const lastWave = Math.max(1, this.waveManager?.wave || this.campaignLevel || 1);
        const cost = this.getInstantRetryCost(lastWave);
        const bal = Storage.getScrap?.() || 0;
        if (bal < cost) {
          this.sound?.playEmptyClick?.();
          this.sound?.playArcadeStinger?.('warning');
          this.pushMessage?.({
            text: `NEED ⬡ ${cost.toLocaleString()} SCRAP TO RETRY W${lastWave}`,
            color: '#ff5277',
            duration: 2.0,
            priority: 2,
          });
          return;
        }
        const spent = Storage.spendScrap?.(cost);
        if (!spent?.ok) {
          this.sound?.playEmptyClick?.();
          this.sound?.playArcadeStinger?.('warning');
          this.pushMessage?.({
            text: `NEED ⬡ ${cost.toLocaleString()} SCRAP`,
            color: '#ff5277',
            duration: 1.8,
            priority: 2,
          });
          return;
        }
        if (this.state === 'GAME_OVER' && this.enteringInitials) {
          this._commitInitials();
        }
        this.deathSeqTimer = 0;
        this.camera?.clearCinematicFocus?.();
        this.startGame(false, false, false, {
          waveOverride: lastWave,
          useCampaignLevel: this.gameMode === 'campaign',
          campaignLevelOverride: this.gameMode === 'campaign' ? this.campaignLevel : undefined,
          practiceMode: Boolean(this.isPracticeMode),
        });
        this.sound?.playPrioritySfx?.(() => this.sound?.playArcadeStinger?.('launch'), { priority: 2 });
        this.showToast?.(`⬡ ${cost.toLocaleString()} SPENT — INSTANT RETRY W${lastWave}`, '#42ff9e', 1.8, { urgent: true });
        return;
      }
      if (hitId === 'start' || hitId === 'retry' || hitId === 'restart') {
        if (hitId === 'restart' && this.state === 'PAUSED' && (!this._restartConfirmUntil || Date.now() > this._restartConfirmUntil)) {
          this._restartConfirmUntil = Date.now() + 4500;
          this.sound.playUiClick?.();
          this.showToast?.('Restart run? Current progress will reset. Tap CONFIRM RESTART.', '#ffbe4d', 2.6);
          return;
        }
        this._restartConfirmUntil = 0;
        const wasGameOver = this.state === 'GAME_OVER';
        const lastWave = this.waveManager?.wave || 1;
        this.deathSeqTimer = 0;
        this.camera?.clearCinematicFocus?.();
        if (wasGameOver && this.enteringInitials) {
          this._commitInitials();
        }
        this.startGame(
          false,
          false,
          false,
          wasGameOver && this.gameMode === 'campaign'
            ? (this.isPracticeMode ? { useCampaignLevel: true, practiceMode: true, campaignLevelOverride: this.campaignLevel } : { useCampaignLevel: true })
            : null
        );
        if (wasGameOver) {
          this.monetization?.maybeShowInterstitialAfterGameOver?.(lastWave);
        }
        return;
      }
      if (hitId === 'continue_scrap') {
        this.continueFromGameOverWithScrap();
        return;
      }
      if (hitId === 'ad_revive') {
        if (this.state === 'GAME_OVER' && !this.revivedThisRun) {
          this.monetization?.showRewardedAd?.('revive')?.then((res) => {
            if (res?.rewarded) {
              this.reviveFromGameOver();
            } else if (res?.reason === 'load_failed' || res?.reason === 'ads_unavailable') {
              this.showToast?.('NO VIDEO AD READY RIGHT NOW', '#ffbe4d', 1.8);
            }
          });
        }
        return;
      }
      if (hitId === 'ad_double_scrap') {
        if (this.state === 'GAME_OVER' && !this.scrapDoubledThisRun && (this.lastScrapEarned || 0) > 0) {
          this.monetization?.showRewardedAd?.('double_scrap')?.then((res) => {
            if (res?.rewarded) {
              this.doubleGameOverScrap();
            } else if (res?.reason === 'load_failed' || res?.reason === 'ads_unavailable') {
              this.showToast?.('NO VIDEO AD READY RIGHT NOW', '#ffbe4d', 1.8);
            }
          });
        }
        return;
      }
      if (hitId === 'open_store') {
        const wasGameOver = this.state === 'GAME_OVER';
        const lastWave = this.waveManager?.wave || 1;
        if (wasGameOver) {
          this.returnToTitle();
        }
        this.titleSubscreen = 'hangar';
        this.hangarTab = 'store';
        this.hangarSelectedId = Storage.STORE_CATALOG?.[0]?.id || 'free_scrap_ad';
        if (wasGameOver) {
          this.monetization?.maybeShowInterstitialAfterGameOver?.(lastWave);
        }
        return;
      }
      if (hitId === 'iap_restore') {
        this.monetization?.restorePurchases?.();
        return;
      }
      if (hitId === 'resume') {
        this.togglePause();
        return;
      }
      if (hitId === 'title') {
        const wasGameOver = this.state === 'GAME_OVER';
        if (this.state === 'PAUSED' && (!this._abandonConfirmUntil || Date.now() > this._abandonConfirmUntil)) {
          this._abandonConfirmUntil = Date.now() + 4500;
          this.sound.playUiClick?.();
          const hasProg = this.hasActiveRunProgress();
          this.showToast?.(
            hasProg
              ? 'Exit run? Progress will be lost. Tap CONFIRM or RESUME.'
              : 'Return to Main Menu? Loadout changes will be kept. Tap CONFIRM.',
            hasProg ? '#ffbe4d' : '#38f2ff',
            2.6
          );
          return;
        }
        this._abandonConfirmUntil = 0;
    this.shotsFiredThisRun = 0;
    this.shotsHitThisRun = 0;
    this.dashUsesThisRun = 0;
    this.totalDashesAttempted = 0;
        const lastWave = this.waveManager?.wave || 1;
        this.returnToTitle();
        if (wasGameOver) {
          this.monetization?.maybeShowInterstitialAfterGameOver?.(lastWave);
        }
        return;
      }
      if (hitId === 'sector_next') {
        this.sectorClearModal = null;
        this.openWaveChoices?.();
        return;
      }
      if (hitId === 'sector_hangar') {
        this.sectorClearModal = null;
        this.returnToTitle();
        this.titleSubscreen = 'hangar';
        return;
      }
      if (hitId === 'open_howto') {
        this.onOpenHowToPlay?.();
        return;
      }
      if (hitId === 'replay_tutorial') {
        Storage.setTutorialCompleted?.(false);
        this.tutorialCompleted = false;
        this.dashTutorialDone = false;
        this.dashTutorialSpawned = false;
        this.dashTutorialActive = false;
        this.tutorialStep = 0;
        this.sound.playUiClick?.();
        this.onOpenHowToPlay?.();
        this.showToast?.('FLIGHT BRIEFING RE-ENABLED FOR NEXT SORTIE', '#38f2ff', 2.2);
        return;
      }
      if (hitId === 'open_settings') {
        this.titleSubscreen = 'settings';
        this.pauseTab = 'controls';
        return;
      }
      if (hitId === 'open_hangar') {
        this.titleSubscreen = 'hangar';
        return;
      }
      if (hitId === 'open_upgrades') {
        this.hangarTab = 'passives';
        this.hangarSelectedId = Storage.HANGAR_CATALOG?.passives?.[0]?.id || 'hull_plating';
        this.hangarConfirmId = null;
        this.hangarReplacePassivePrompt = null;
        this.titleSubscreen = 'hangar';
        return;
      }
      if (hitId === 'open_atom_showcase') {
        this.sound.playUiClick?.();
        this.titleAbilityInfo = 'atom';
        return;
      }
      if (hitId === 'open_tsar_showcase') {
        this.sound.playUiClick?.();
        this.titleAbilityInfo = 'tsar';
        return;
      }
      if (hitId === 'open_dash_showcase') {
        this.sound.playUiClick?.();
        this.titleAbilityInfo = 'dash';
        return;
      }
      if (hitId === 'close_ability_info') {
        this.sound.playUiClick?.();
        this.titleAbilityInfo = null;
        return;
      }
      if (hitId === 'dismiss_title_onboarding') {
        this._titleOnboardingDismissed = true;
        Storage.setSeenTouchOverlay?.(true);
        this.sound.playUiClick?.();
        return;
      }
      if (hitId === 'open_suggestion') {
        const sug = Storage.getTacticalSuggestion?.({
          campaignLevel: this.campaignLevel || 1,
          gameMode: this.gameMode || 'standard',
        });
        this.hangarTab = sug?.tab || 'weapons';
        this.hangarSelectedId = sug?.moduleId || 'standard';
        this.hangarConfirmId = null;
        this.hangarReplacePassivePrompt = null;
        this.titleSubscreen = 'hangar';
        return;
      }
      if (hitId === 'toggle_quick_loadout') {
        this.titleModeSelectOpen = false;
        this.titleQuickLoadoutOpen = !this.titleQuickLoadoutOpen;
        return;
      }
      if (hitId === 'close_quick_loadout' || hitId === 'quick_loadout_backdrop') {
        this.titleQuickLoadoutOpen = false;
        return;
      }
      if (hitId === 'open_mode_select') {
        this.titleQuickLoadoutOpen = false;
        if (!this.titleModeSelectOpen) {
          this._modeSelectPrev = { gameMode: this.gameMode, difficultyMode: this.difficultyMode };
          this.titleModeSelectOpen = true;
          this.onScreenReaderAnnounce?.('Mission Mode and Threat Level dialog opened.');
        } else {
          this.titleModeSelectOpen = false;
        }
        return;
      }
      if (hitId === 'title_daily_quick') {
        this.titleQuickLoadoutOpen = false;
        this.titleAbilityInfo = null;
        this.titlePatchNotesOpen = false;
        this.gameMode = 'daily';
        this.titleModeSelectOpen = true;
        const dailyObj = Storage.getDailyChallenge?.();
        this.sound.playUiClick?.();
        this.showToast?.(
          dailyObj
            ? `⚡ DAILY OP (${dailyObj.name}): ${dailyObj.desc} (+25% BONUS SCRAP)`
            : '⚡ DAILY OP SELECTED (+25% BONUS SCRAP) — TAP CONFIRM THEN PLAY',
          '#c084fc',
          2.6
        );
        return;
      }
      if (hitId === 'dismiss_tutorial_tips') {
        Storage.setTutorialCompleted?.(true);
        Storage.setHideMoveGesture?.(true);
        this.tutorialCompleted = true;
        this.dashTutorialDone = true;
        this.dashTutorialActive = false;
        this.atomTutorialActive = false;
        this.activeTutorialHint = null;
        this.activeCombatTip = null;
        this.sound.playUiClick?.();
        this.showToast?.('TUTORIAL TIPS DISMISSED (REOPEN ANYTIME IN ? GUIDE)', '#42ff9e', 2.0);
        return;
      }
      if (hitId === 'open_patch_notes') {
        this.titleQuickLoadoutOpen = false;
        this.titleModeSelectOpen = false;
        this.titleAbilityInfo = null;
        this.titlePatchNotesOpen = true;
        this.sound.playUiClick?.();
        return;
      }
      if (hitId === 'close_patch_notes') {
        this.titlePatchNotesOpen = false;
        Storage.setSeenPatchNotesVersion?.(String(this.appUpdateCurrentVersion || '1.2.54').replace(/^v/i, ''));
        this.sound.playUiClick?.();
        return;
      }
      if (hitId === 'dismiss_daily_banner') {
        Storage.dismissDailyBannerToday?.();
        this.sound.playUiClick?.();
        return;
      }
      if (hitId === 'expand_pause_advanced') {
        this.pauseSimpleMode = false;
        this._hasPickedPauseTabThisRun = true;
        this.sound.playUiClick?.();
        return;
      }
      if (hitId === 'go_practice_wave') {
        const practiceW = Math.max(1, Math.min(50, this.waveManager?.wave || 1));
        this.deathSeqTimer = 0;
        this.camera?.clearCinematicFocus?.();
        this.startGame(false, false, false, { useCampaignLevel: true, practiceMode: true, waveOverride: practiceW, campaignLevelOverride: practiceW });
        this.showToast?.(`🎯 PRACTICE WAVE ${practiceW} — RISK-FREE DRILL`, '#38f2ff', 2.2);
        return;
      }
      if (hitId === 'close_mode_select_x' || hitId === 'mode_select_backdrop') {
        if (this._modeSelectPrev) {
          this.gameMode = this._modeSelectPrev.gameMode;
          this.difficultyMode = this._modeSelectPrev.difficultyMode;
          this._modeSelectPrev = null;
        }
        this.titleModeSelectOpen = false;
        this.sound.playUiClick?.();
        return;
      }
      if (hitId === 'close_mode_select') {
        this._modeSelectPrev = null;
        this.titleModeSelectOpen = false;
        this.sound.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Mission settings saved: ${this.gameMode} mode on ${this.difficultyMode}.`);
        return;
      }
      if (hitId === 'confirm_mode_launch') {
        this._modeSelectPrev = null;
        this.titleModeSelectOpen = false;
        this.deathSeqTimer = 0;
        this.camera?.clearCinematicFocus?.();
        this.startGame(false, this.gameMode === 'daily', false, {
          useCampaignLevel: this.gameMode === 'campaign',
        });
        return;
      }
      if (hitId === 'quick_start_campaign') {
        this.titleModeSelectOpen = false;
        this.titleQuickLoadoutOpen = false;
        this.gameMode = 'campaign';
        this.difficultyMode = 'normal';
        this.campaignLevel = Math.max(1, this.campaignLevel || 1);
        this.deathSeqTimer = 0;
        this.camera?.clearCinematicFocus?.();
        this.startGame(false, false, false, { useCampaignLevel: true });
        return;
      }
      if (hitId && hitId.startsWith('select_mode_')) {
        const nextMode = hitId.replace('select_mode_', '');
        this.gameMode = nextMode;
        const m = DifficultyDirector.getMode(this.gameMode);
        const extra = this.gameMode === 'campaign' ? ` [LV ${this.campaignLevel || 1}]` : '';
        this.showToast(`MODE: ${m.label}${extra} — ${m.desc}`, '#43eaff', 1.6);
        return;
      }
      if (hitId && hitId.startsWith('select_diff_')) {
        const nextDiff = hitId.replace('select_diff_', '');
        this.difficultyMode = nextDiff;
        this.scoresDifficultyTab = this.difficultyMode === 'easy' ? 'normal' : this.difficultyMode;
        this.highScores = Storage.getHighScores(this.scoresDifficultyTab);
        const p = DifficultyDirector.getPreset(this.difficultyMode);
        this.showToast(`DIFFICULTY: ${p.label} (${Math.round(p.scoreMult * 100)}% PTS) — ${p.desc || 'Balanced threat scaling'}`, p.accent, 2.0);
        return;
      }
      if (hitId === 'open_campaign') {
        this.titleSubscreen = 'campaign';
        this.campaignWorldView = Math.max(1, Math.min(5, Math.ceil((this.campaignLevel || 1) / 10)));
        return;
      }
      if (hitId === 'open_badges') {
        this.titleSubscreen = 'badges';
        this.badgesTab = this.badgesTab || 'roster';
        return;
      }
      if (hitId === 'open_bounties') {
        this.titleSubscreen = 'badges';
        this.badgesTab = 'bounties';
        return;
      }
      if (hitId === 'go_hangar') {
        const wasGameOver = this.state === 'GAME_OVER';
        const lastWave = this.waveManager?.wave || 1;
        this.returnToTitle();
        this.titleSubscreen = 'hangar';
        const nextGoal = Storage.getNextUnlockGoal?.();
        if (nextGoal?.kind === 'hangar' && nextGoal.ready && nextGoal.itemId) {
          this.hangarTab = nextGoal.category || 'weapons';
          this.hangarSelectedId = nextGoal.itemId;
        }
        if (wasGameOver) {
          this.monetization?.maybeShowInterstitialAfterGameOver?.(lastWave);
        }
        return;
      }
      if (hitId === 'badges_tab_ach' || hitId === 'badges_tab_roster' || hitId === 'badges_tab_bosses' || hitId === 'badges_tab_bounties') {
        this.badgesTab =
          hitId === 'badges_tab_roster'
            ? 'roster'
            : hitId === 'badges_tab_bosses'
              ? 'bosses'
              : hitId === 'badges_tab_bounties'
                ? 'bounties'
                : 'ach';
        return;
      }
      if (hitId === 'boss_gallery_prev') {
        const cur = this.bossGalleryPage || 0;
        this.bossGalleryPage = Math.max(0, cur - 1);
        this.sound.playUiClick?.();
        return;
      }
      if (hitId === 'boss_gallery_next') {
        const cur = this.bossGalleryPage || 0;
        const perPage = (this.renderer?.width || 400) >= 620 ? 8 : 6;
        const maxPage = Math.max(0, Math.ceil(50 / perPage) - 1);
        this.bossGalleryPage = Math.min(maxPage, cur + 1);
        this.sound.playUiClick?.();
        return;
      }
      if (hitId && hitId.startsWith('practice_boss_50_')) {
        const bNum = Number(hitId.replace('practice_boss_50_', ''));
        if (Number.isFinite(bNum) && bNum >= 1) {
          this.startBossPractice(bNum);
        }
        return;
      }
      if (hitId && hitId.startsWith('codex_select_')) {
        this.selectedCodexId = hitId.replace('codex_select_', '');
        this.sound.playUiClick?.();
        return;
      }
      if (hitId === 'practice_codex_boss') {
        this.startBossPractice(this.selectedCodexId || 'rift_sentinel');
        return;
      }
      if (hitId && hitId.startsWith('claim_bounty_')) {
        const bId = hitId.replace('claim_bounty_', '');
        const res = Storage.claimDailyBounty?.(bId);
        if (res?.ok) {
          this.sound.playPowerUp?.();
          this.showToast(`★ ${res.title}: +⬡ ${res.rewardScrap} CR • +${res.rewardXp} XP!`, '#42ff9e', 2.4);
          this.onHudSync?.();
        } else {
          this.showToast('COMPLETE BOUNTY OBJECTIVE TO CLAIM!', '#ffbe4d', 1.4);
        }
        return;
      }
      if (hitId === 'cycle_trail' || (hitId && hitId.startsWith('badges_trail_'))) {
        const trails = Storage.SHIP_TRAILS || [];
        const unlocked = new Set(Storage.getTrailUnlocks?.() || ['ion_cyan']);
        let targetTrail = null;
        if (hitId.startsWith('badges_trail_')) {
          targetTrail = trails.find((t) => t.id === hitId.replace('badges_trail_', ''));
        } else {
          const curIdx = trails.findIndex((t) => t.id === (this.shipTrailId || 'ion_cyan'));
          targetTrail = trails[(curIdx + 1) % trails.length];
        }
        if (targetTrail) {
          if (unlocked.has(targetTrail.id)) {
            this.shipTrailId = targetTrail.id;
            Storage.setShipTrail?.(targetTrail.id);
            this.showToast(`TRAIL EQUIPPED: ${targetTrail.name}`, targetTrail.color, 1.5);
          } else {
            const res = Storage.unlockShipTrail?.(targetTrail.id, targetTrail.cost || 0);
            if (res?.ok) {
              this.shipTrailId = targetTrail.id;
              Storage.setShipTrail?.(targetTrail.id);
              this.sound.playPowerUp?.(3);
              this.showToast(`UNLOCKED TRAIL: ${targetTrail.name}`, targetTrail.color, 1.8);
            } else {
              this.showToast(`NEED ⬡${targetTrail.cost} CR FOR ${targetTrail.name}`, '#ff5277', 1.6);
            }
          }
        }
        return;
      }
      if (hitId && hitId.startsWith('campaign_world_')) {
        const wId = parseInt(hitId.replace('campaign_world_', ''), 10);
        if (!Number.isNaN(wId)) {
          this.campaignWorldView = Math.max(1, Math.min(5, wId));
        }
        return;
      }
      if (hitId && hitId.startsWith('campaign_level_')) {
        const lvlId = parseInt(hitId.replace('campaign_level_', ''), 10);
        const prog = Storage.getCampaignProgress?.() || { highestUnlockedLevel: 1 };
        const maxReached = Math.max(1, prog.highestUnlockedLevel || 1);
        const practiceMax = Math.min(50, maxReached + 10);
        if (!Number.isNaN(lvlId)) {
          if (lvlId <= practiceMax) {
            this.campaignPracticeLevel = lvlId;
            if (lvlId <= maxReached) {
              this.campaignLevel = lvlId;
              Storage.setSelectedLevel?.(lvlId);
            }
          } else {
            this.showToast(`LOCKED — REACH LEVEL ${Math.max(1, lvlId - 10)} FOR +10 PRACTICE`, '#ff5277', 1.6);
          }
        }
        return;
      }
      if (hitId === 'practice_campaign_level') {
        const prog = Storage.getCampaignProgress?.() || { highestUnlockedLevel: 1, selectedLevel: 1 };
        const maxReached = Math.max(1, prog.highestUnlockedLevel || 1);
        const practiceMax = Math.min(50, maxReached + 10);
        const targetLvl = Math.max(1, Math.min(practiceMax, this.campaignPracticeLevel || this.campaignLevel || prog.selectedLevel || 1));
        this.gameMode = 'campaign';
        this.startGame(false, false, false, { useCampaignLevel: true, practiceMode: true, campaignLevelOverride: targetLvl });
        this.showToast(`🎯 PRACTICE MODE // LEVEL ${targetLvl} (NO REWARDS)`, '#38f2ff', 2.2);
        return;
      }
      if (hitId === 'start_campaign_level') {
        this.gameMode = 'campaign';
        this.startGame(false, false, false, { useCampaignLevel: true });
        return;
      }
      if (hitId === 'campaign_heroic_toggle') {
        const nextMod = Storage.cycleHeroicModifier?.() || 'none';
        this.sound?.playUiClick?.();
        const modLabels = {
          none: 'HEROIC MODIFIER: OFF (STANDARD)',
          glass_hull: '♦ HEROIC: GLASS HULL (-50% HP, +40% SCRAP)',
          hyper_swarm: '♦ HEROIC: HYPER SWARM (+25% SPEED, +35% SCRAP)',
        };
        this.showToast?.(modLabels[nextMod] || 'HEROIC MODIFIER UPDATED', nextMod === 'none' ? '#94a3b8' : '#fb7185', 2.4);
        return;
      }
      if (hitId === 'campaign_prestige') {
        const res = Storage.triggerPrestige?.();
        if (res?.ok) {
          this.campaignLevel = 1;
          this.campaignWorldView = 1;
          this.sound?.playLevelUp?.();
          this.showToast(
            `★ PRESTIGE P${res.prestigeCount} (+${res.bonusScrap} ⬡, +${res.prestigeCount * 5}% YIELD)`,
            '#ffe638',
            2.6
          );
        } else {
          this.showToast('CLEAR LEVEL 50 TO UNLOCK PRESTIGE', '#94a3b8', 1.6);
        }
        return;
      }
      if (hitId === 'open_scores') {
        this.titleSubscreen = 'scores';
        this.scoresDifficultyTab = this.difficultyMode || 'normal';
        this.highScores = Storage.getHighScores(this.scoresDifficultyTab);
        return;
      }
      if (hitId === 'report_feedback') {
        const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown';
        const diag = `Soldier of Galaxy Feedback | Wave=${this.waveManager?.wave || 1} | Mode=${this.gameMode || 'standard'} | Diff=${this.difficultyMode || 'normal'} | FPS=${this.renderer?.lastFps ?? 60} | View=${this.renderer?.width || 0}x${this.renderer?.height || 0} | UA=${ua}`;
        try {
          if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(diag).catch(() => {});
          }
        } catch (_) {}
        this.sound?.playUiClick?.();
        this.showToast('BUG DIAGNOSTICS COPIED TO CLIPBOARD — THANK YOU!', '#42ff9e', 2.4);
        return;
      }
      if (hitId === 'cycle_difficulty') {
        const order = ['cadet', 'easy', 'normal', 'hard', 'nightmare'];
        this.difficultyMode = order[(order.indexOf(this.difficultyMode) + 1) % order.length];
        this.scoresDifficultyTab = (this.difficultyMode === 'easy' || this.difficultyMode === 'cadet') ? 'normal' : this.difficultyMode;
        this.highScores = Storage.getHighScores(this.scoresDifficultyTab);
        const p = DifficultyDirector.getPreset(this.difficultyMode);
        this.showToast(`DIFFICULTY: ${p.label} (${Math.round(p.scoreMult * 100)}% PTS) — ${p.desc || 'Balanced threat scaling'}`, p.accent, 2.0);
        return;
      }
      if (hitId === 'cycle_mode') {
        const order = ['standard', 'campaign', 'survival', 'endless', 'boss_rush', 'daily'];
        this.gameMode = order[(order.indexOf(this.gameMode) + 1) % order.length];
        const m = DifficultyDirector.getMode(this.gameMode);
        const extra = this.gameMode === 'campaign' ? ` [LV ${this.campaignLevel || 1}]` : '';
        this.showToast(`MODE: ${m.label}${extra} — ${m.desc}`, '#43eaff', 1.6);
        return;
      }
      if (hitId === 'cycle_ship' || hitId === 'hangar_cycle_class') {
        const ships = ['interceptor', 'striker', 'phantom', 'tank'];
        const prevCfg = SHIP_IDENTITIES[this.shipIdentityId || 'interceptor'] || SHIP_IDENTITIES.interceptor;
        this.shipIdentityId = ships[(ships.indexOf(this.shipIdentityId || 'interceptor') + 1) % ships.length];
        Storage.setShipIdentity?.(this.shipIdentityId);
        const cfg = SHIP_IDENTITIES[this.shipIdentityId];
        this.player?.setSkin?.(cfg.skinId);
        Storage.setShipSkin?.(cfg.skinId);
        Storage.saveCurrentToSlot?.(null, { shipId: this.shipIdentityId, skin: cfg.skinId });
        this.showToast(`SHIP: ${prevCfg.name} ➔ ${cfg.name} (${cfg.tradeoff})`, cfg.accent, 2.4);
        return;
      }
      if (hitId === 'hangar_preview_fire') {
        const wKey = this.hangarTab === 'weapons' && this.hangarSelectedId ? this.hangarSelectedId : (Storage.getHangarLoadout?.().weapon || 'standard');
        const colMap = { standard: '#38bdf8', heavy_cannon: '#fbbf24', twin_linked: '#34d399', spread_shot: '#ff8822', rail_lance: '#e879f9' };
        const boltCol = colMap[wKey] || '#38bdf8';
        const offsets = wKey === 'spread_shot' ? [-0.3, -0.15, 0, 0.15, 0.3] : wKey === 'twin_linked' ? [-0.08, 0.08] : [0];
        if (!this.hangarPreviewBolts) this.hangarPreviewBolts = [];
        for (const ang of offsets) {
          this.hangarPreviewBolts.push({
            ox: 24,
            oy: ang * 35,
            vx: Math.cos(ang - 0.18) * 320,
            vy: Math.sin(ang - 0.18) * 320,
            angle: ang - 0.18,
            w: wKey === 'rail_lance' ? 14 : 7,
            h: wKey === 'heavy_cannon' ? 4 : 2.4,
            color: boltCol,
            life: 0.55,
          });
        }
        this.sound?.playMachineGun?.(wKey === 'rail_lance' ? 2 : 0);
        if (this.hangarTab === 'atomCore') {
          this.hangarAtomPreviewTimer = 0.75;
          this.sound?.playAtomCharge?.();
        }
        return;
      }
      if (hitId === 'campaign_level_step') {
        const prog = Storage.getCampaignProgress?.() || { highestUnlockedLevel: 1 };
        const maxLvl = Math.max(1, prog.highestUnlockedLevel || 1);
        this.campaignLevel = ((this.campaignLevel || 1) % maxLvl) + 1;
        Storage.setSelectedLevel?.(this.campaignLevel);
        this.showToast(`CAMPAIGN LEVEL ${this.campaignLevel} / ${maxLvl} SELECTED`, '#42ff9e', 1.4);
        return;
      }
      if (hitId && hitId.startsWith('scores_tab_')) {
        const nextTab = hitId.replace('scores_tab_', '');
        this.scoresDifficultyTab = nextTab;
        if (nextTab === 'global') {
          this.refreshGlobalLeaderboard();
        } else if (nextTab === 'daily') {
          this.highScores = Storage.getDailyScores?.() || [];
        } else {
          this.highScores = Storage.getHighScores(nextTab);
        }
        return;
      }
      if (hitId === 'dismiss_toast') {
        this.activeToast = null;
    this._activeMsg = null;
    this._msgQueue = [];
        this.sound.playUiClick?.();
        return;
      }
      if (hitId === 'close_settings') {
        this.titleSubscreen = null;
        return;
      }
      if (hitId === 'saveScore' || hitId === 'skip_initials') {
        this._commitInitials();
        return;
      }
      if (hitId && hitId.startsWith('init_preset_')) {
        const tag = hitId.replace('init_preset_', '').toUpperCase().slice(0, 3);
        if (tag) {
          this.playerInitials = tag;
          this.sound.playUiClick?.();
        }
        return;
      }
      if (hitId && (hitId.startsWith('init_up_') || hitId.startsWith('init_dn_') || hitId.startsWith('init_slot_'))) {
        const idx = parseInt(hitId.slice(-1), 10);
        if (!Number.isNaN(idx) && idx >= 0 && idx < 3) {
          const dir = hitId.startsWith('init_dn_') ? -1 : 1;
          this._cycleInitialChar(idx, dir);
        }
        return;
      }
      if (hitId === 'skip_go_tally') {
        if (this.goTally) {
          this.goTally.skipped = true;
          this.goTally.timer = this.goTally.duration;
          this.sound?.playTallyChime?.(3);
        }
        return;
      }
      if (hitId === 'toggle_death_replay') {
        this.deathReplayExpanded = !this.deathReplayExpanded;
        this.sound?.playUiClick?.();
        return;
      }

      if (hitId === 'toggle_tilt') {
        const next = this.input.toggleTilt();
        if (next) this.input.requestMotionPermission();
        Storage.saveTiltPrefs(this.input.tiltEnabled, this.input.tiltSensitivity);
        this.showToast(`GYRO TILT: ${next ? 'ACTIVATED' : 'DISABLED'}`, next ? '#42ff9e' : '#94a3b8');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_sens') {
        // Cycle sensitivity through 1.0 -> 1.5 -> 2.0 -> 2.5 -> 3.0 -> 1.0
        let cur = Math.round(this.input.tiltSensitivity * 2) / 2;
        cur += 0.5;
        if (cur > 3.0) cur = 1.0;
        this.input.setTiltSensitivity(cur);
        Storage.saveTiltPrefs(this.input.tiltEnabled, this.input.tiltSensitivity);
        this.showToast(`TILT SENSITIVITY: ${cur.toFixed(1)}x`, '#ffe638');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'recalibrate_tilt') {
        this.input.calibrateTilt();
        this.showToast('NEUTRAL TILT CALIBRATED', '#42ff9e');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_hand') {
        const curHand = Storage.getHandedness?.() || 'normal';
        const nextHand = curHand === 'mirrored' ? 'normal' : 'mirrored';
        Storage.setHandedness?.(nextHand);
        const overlay = document.getElementById('touchOverlay');
        if (overlay) overlay.classList.toggle('controls-mirrored', nextHand === 'mirrored');
        this.showToast(nextHand === 'mirrored' ? 'HAND: LEFT (MIRRORED)' : 'HAND: RIGHT (STANDARD)', '#ff3df2');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_perf') {
        const nextTier = Storage.cycleVfxTier?.() || 'MED';
        this.background.setPerformanceMode?.(nextTier === 'LOW');
        this.particles.setPerformanceMode?.(nextTier === 'LOW');
        this.renderer.setVfxTier?.(nextTier);
        this.showToast(`VFX QUALITY: ${nextTier}`, nextTier === 'ULTRA' ? '#42ff9e' : nextTier === 'MED' ? '#ffe638' : '#ff9f1c');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_adaptive_vfx') {
        const nextAd = Storage.toggleAdaptiveVfx?.();
        this.particles?.setVfxBudget?.(nextAd ? (this.loop.vfxBudgetScale || 1.0) : 1.0);
        this.showToast(`ADAPTIVE VFX: ${nextAd ? 'ON (AUTO-SCALE)' : 'OFF'}`, nextAd ? '#42ff9e' : '#94a3b8');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'open_save_privacy') {
        this.onOpenSavePrivacy?.();
        return;
      }
      if (hitId === 'toggle_battery_saver') {
        const nextSaver = Storage.toggleBatterySaver?.();
        this.loop.setTargetFps?.(nextSaver ? 30 : 60);
        this.showToast(nextSaver ? 'BATTERY SAVER: 30 FPS' : 'FRAME CAP: 60 FPS (STD)', nextSaver ? '#5ee6ae' : '#38f2ff');
        this.onHudSync?.();
        return;
      }
      if (hitId === 'toggle_sfx') {
        this.toggleMute();
        this.showToast(this.sound.muted ? 'AUDIO: MUTED' : 'AUDIO: ON', this.sound.muted ? '#ff385c' : '#42ff9e');
        return;
      }

      if (hitId === 'toggle_aim_mode') {
        const nextMode = this.input.toggleAimMode?.() || '360';
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(nextMode === 'classic' ? 'Aim mode: Classic vertical.' : 'Aim mode: 360 degree omni-aim.');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_key_preset') {
        const nextKb = Storage.cycleKeyPreset?.();
        this.input.setKeyBindings?.(nextKb);
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Key preset set to ${nextKb?.label || 'WASD + SHIFT'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'sound_test_cycle') {
        this.sound.ensureReady?.();
        const tracks = this.sound?.constructor?.SOUND_TEST_TRACKS || ['BOSS KLAXON', 'WEAPON MAX', 'SHIELD FULL', 'PHASE DASH', 'BONUS PERFECT', 'HYPER SURGE'];
        this._soundTestIdx = ((this._soundTestIdx ?? -1) + 1) % tracks.length;
        this.sound.playSoundTestSample?.(this._soundTestIdx);
        return;
      }

      if (hitId === 'cycle_shake') {
        const nextVal = Storage.cycleScreenShake?.() ?? 1.0;
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Screen shake ${Math.round(nextVal * 100)} percent.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_hit_flash') {
        const nextFlash = Storage.cycleHitFlashMode?.() || 'full';
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Hit flash ${nextFlash}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_dmg_numbers') {
        const nextDmg = Storage.cycleDamageNumberMode?.() || 'full';
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Damage numbers ${nextDmg}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_edge_warnings') {
        const nextEdge = Storage.toggleScreenEdgeWarnings?.() ?? true;
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Edge warnings ${nextEdge ? 'on' : 'off'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_hud_scale') {
        const nextScale = Storage.cycleHudScale?.() || 'normal';
        this._applyHudScalePref?.();
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`HUD scale ${nextScale}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_heartbeat') {
        const nextHb = Storage.toggleHeartbeatAudio?.() ?? true;
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Heartbeat audio ${nextHb ? 'on' : 'off'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_slow_motion') {
        const nextSm = Storage.toggleSlowMotion?.() ?? true;
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Slow motion ${nextSm ? 'on' : 'off'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_autopick') {
        const next = Storage.toggleAutoPickPerks?.();
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Auto-pick perks ${next ? 'activated' : 'disabled'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_gun') {
        this.input.triggerWeaponSwitchAction();
        return;
      }

      if (hitId === 'buy_atom') {
        this.requestBombResupply('atom');
        return;
      }

      if (hitId === 'buy_tsar') {
        this.requestBombResupply('tsar');
        return;
      }

      if (hitId === 'toggle_autofire') {
        this.toggleAutoFire();
        return;
      }

      if (hitId === 'toggle_speed_boost') {
        if (this.state === 'PAUSED') {
          if (this.gameMode === 'daily' || this.gameMode === 'boss_rush') {
            this.announceA11y('Speed overdrive disabled in competitive mode');
          } else if ((this.tacticalSpeedBoostTimer || 0) > 0 || (this.tacticalSpeedCooldown || 0) > 0) {
            this.announceA11y('Speed overdrive recharging or already active');
          } else {
            this._pendingSpeedBoostArm = !this._pendingSpeedBoostArm;
            this.sound?.playUiClick?.();
            this.announceA11y(this._pendingSpeedBoostArm ? 'Speed overdrive armed for resume' : 'Speed overdrive disarmed');
            this.onHudSync?.();
          }
        } else {
          this.triggerSpeedBoost();
        }
        return;
      }

      if (hitId === 'cycle_btn_size') {
        const nextSize = Storage.cycleTouchButtonSize?.() || 'M';
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Touch button size ${nextSize}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_compact') {
        const nextCompact = Storage.toggleCompactControls?.();
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Compact controls ${nextCompact ? 'on' : 'off'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_portrait_fit') {
        const nextFit = Storage.togglePortraitFitMode?.() || 'optimized';
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Portrait view ${nextFit}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_compact_hud') {
        const nextMode = Storage.cycleHudMode?.() || 'full';
        this.hudCompactState = nextMode === 'compact' ? 'COMPACT' : 'FULL';
        this.hudForceFullTimer = 0;
        const msgMap = {
          simple: 'HUD MODE: SIMPLE (CLEAN)',
          compact: 'HUD MODE: COMPACT',
          full: 'HUD MODE: ALWAYS FULL',
        };
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(msgMap[nextMode] || 'HUD MODE: ALWAYS FULL');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_expanded_hitbox') {
        const nextHb = Storage.toggleExpandedHitbox?.();
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Touch hitbox ${nextHb ? 'wide' : 'standard'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_dash_mode') {
        const nextDm = Storage.toggleDashInputMode?.() || 'tap';
        this.input.setDashInputMode?.(nextDm);
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Dash input ${nextDm}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_abs_hp') {
        const nextAbs = Storage.toggleShowAbsoluteHp?.();
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`HP display ${nextAbs ? 'exact numbers' : 'percentage'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_one_thumb') {
        const nextOt = Storage.toggleOneThumbMode?.();
        this.input.setOneThumbMode?.(nextOt);
        if (nextOt) Storage.saveAutoFire?.(true);
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`One-thumb mode ${nextOt ? 'on' : 'off'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_joy_sens') {
        const nextSens = Storage.cycleJoystickSensitivity?.() || 1.15;
        this.input.setJoystickSensitivity?.(nextSens);
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Joystick sensitivity ${nextSens.toFixed(2)}x.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_deadzone') {
        const nextDz = Storage.cycleJoystickDeadzone?.() || 5;
        this.input.setJoystickDeadzone?.(nextDz);
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Joystick deadzone ${nextDz} pixels.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_stick_mode') {
        const nextMode = Storage.toggleJoystickMode?.() || 'fixed';
        this.input.setJoystickMode?.(nextMode);
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Stick mode ${nextMode}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_touch_opacity') {
        const nextOp = Storage.cycleTouchOpacity?.() ?? 1.0;
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Touch opacity ${Math.round(nextOp * 100)} percent.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_touch_offset') {
        const nextOff = Storage.cycleTouchOffset?.() || 'std';
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Touch position ${nextOff}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_orientation_lock') {
        const nextOrient = Storage.cycleOrientationLock?.() || 'auto';
        this.onSetOrientationLock?.(nextOrient);
        this.sound?.playUiClick?.();
        this.showToast(`SCREEN ORIENTATION: ${nextOrient.toUpperCase()}`, '#38f2ff');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_two_finger_atom') {
        const nextTwo = Storage.toggleTwoFingerAtom?.();
        this.input?.setTwoFingerAtom?.(nextTwo);
        this.sound?.playUiClick?.();
        this.showToast(`2-FINGER ATOM TAP: ${nextTwo ? 'ON' : 'OFF'}`, nextTwo ? '#42ff9e' : '#94a3b8');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'open_touch_customizer') {
        this.sound.playUiClick?.();
        this.onOpenTouchCustomizer?.();
        return;
      }

      if (hitId === 'toggle_move_guide') {
        const nowHidden = Storage.toggleHideMoveGesture?.();
        if (nowHidden) {
          this.moveGestureHintTimer = 0;
        } else if (this.state === 'PLAYING') {
          this.moveGestureHintTimer = this.moveGestureMaxTimer || 6.5;
        }
        this.sound.playUiClick?.();
        this.showToast(nowHidden ? 'LAUNCH GUIDE: OFF' : 'LAUNCH GUIDE: ON', nowHidden ? '#94a3b8' : '#38f2ff');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'reset_hud_controls') {
        Storage.resetTouchControls?.();
        this.input.joystickSensitivity = 1.15;
        this.input.joystickDeadzone = 5;
        this.input.joystickMode = 'fixed';
        this.input.setDashInputMode?.('tap');
        this.input.setOneThumbMode?.(false);
        this.sound.playUiClick?.();
        this.showToast('HUD CONTROLS RESET TO DEFAULTS', '#42ff9e');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'reset_all_settings') {
        Storage.resetAllSettings?.();
        this.sound?.setMuted?.(false);
        this.sound?.setVolume?.(0.75);
        this.sound?.setSfxVolume?.(1.0);
        this.sound?.setMusicVolume?.(1.0);
        this.sound?.setHapticsEnabled?.(true);
        this.input.joystickSensitivity = 1.15;
        this.input.joystickDeadzone = 5;
        this.input.joystickMode = 'fixed';
        this.input.setDashInputMode?.('tap');
        this.input.setOneThumbMode?.(false);
        if (this.loop) this.loop.reducedMotion = false;
        this.renderer?.setVfxTier?.('MED');
        this.particles?.setJuiceLevel?.('balanced');
        this.particles?.setCleanUiMode?.(false);
        this.sound.playUiClick?.();
        this.showToast('↺ ALL SETTINGS RESET TO DEFAULT', '#42ff9e', 2.2);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_high_contrast') {
        const nextHc = Storage.toggleHighContrastShots?.();
        this.showToast(`HIGH-CONTRAST SHOTS: ${nextHc ? 'ON' : 'OFF'}`, nextHc ? '#42ff9e' : '#94a3b8');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_colorblind') {
        const nextCb = Storage.cycleColorblindMode?.() || 'off';
        this.showToast(`VISION PALETTE: ${nextCb.toUpperCase()}`, nextCb === 'off' ? '#94a3b8' : '#38f2ff');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_haptics') {
        const nextHap = Storage.cycleHapticProfile?.() || 'full';
        const lbl = nextHap.toUpperCase();
        this.showToast(`HAPTICS: ${lbl}`, nextHap === 'off' ? '#94a3b8' : '#42ff9e');
        if (nextHap !== 'off') this.triggerHaptic(nextHap === 'light' ? 14 : 22);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'restore_auto_perf') {
        if (this.loop) {
          this.loop.autoPerfActive = false;
          this.loop._lowFpsStreak = 0;
        }
        const userLow = (Storage.getVfxTier?.() || 'MED') === 'LOW';
        if (this.renderer) this.renderer.autoPerfReduced = false;
        this.background?.setPerformanceMode?.(userLow);
        this.particles?.setPerformanceMode?.(userLow);
        this.envFx?.setPerformanceMode?.(userLow);
        this.sound?.playUiClick?.();
        this.showToast?.('⚡ FULL GRAPHICS QUALITY RESTORED', '#42ff9e', 2.0);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_show_fps') {
        const nextFps = Storage.toggleShowFps?.();
        this.sound.playUiClick?.();
        this.showToast(`FPS COUNTER HUD: ${nextFps ? 'ON' : 'OFF'}`, nextFps ? '#42ff9e' : '#94a3b8');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'install_pwa') {
        Storage.dismissInstallBannerDays?.(14);
        this.pwaInstallBannerDismissed = true;
        this.onInstallPwa?.();
        return;
      }

      if (hitId === 'dismiss_pwa_banner') {
        Storage.dismissInstallBannerDays?.(7);
        this.pwaInstallBannerDismissed = true;
        this.sound.playUiClick?.();
        this.showToast?.('INSTALL BANNER HIDDEN FOR 7 DAYS (AVAILABLE IN SETTINGS)', '#94a3b8', 2.2);
        return;
      }

      if (this.appUpdateModalOpen && this.appUpdateAvailable) {
        if (this.input.wasPressed('Escape') && !this.appUpdateMandatory) {
          this.appUpdateModalOpen = false;
          Storage.setDismissedUpdateVersion?.(this.appUpdateVersion);
          return;
        }
      }

      if (hitId === 'update_sog') {
        this.appUpdateModalOpen = true;
        return;
      }
      if (hitId === 'check_app_update') {
        if (!this.isNativeApp) return;
        this.sound.playUiClick?.();
        if (this.appUpdateAvailable) {
          this.appUpdateModalOpen = true;
          return;
        }
        this.showToast?.('CHECKING FOR APP UPDATES...', '#38f2ff', 2.0);
        this.onCheckAppUpdate?.();
        return;
      }

      if (hitId === 'update_sog_confirm') {
        if (this.appUpdateStage !== 'ready') {
          this.appUpdateStage = 'downloading';
          this.appUpdateProgress = Math.max(this.appUpdateProgress || 0, 0.01);
        }
        this.onTriggerAppUpdate?.(this.appUpdateUrl);
        return;
      }

      if (hitId === 'update_sog_later') {
        if (!this.appUpdateMandatory) {
          this.appUpdateModalOpen = false;
          Storage.setDismissedUpdateVersion?.(this.appUpdateVersion);
        }
        return;
      }

      if (hitId === 'cycle_music_vol') {
        const cur = this.sound.musicVolume ?? 1.0;
        const next = cur >= 0.99 ? 0.65 : cur >= 0.6 ? 0.3 : cur >= 0.25 ? 0 : 1.0;
        this.sound.setMusicVolume?.(next);
        Storage.saveAudioPrefs(this.sound.muted, this.sound.volume, this.sound.sfxVolume, next);
        this.sound.playUiClick?.();
        this.showToast(`MUSIC VOLUME: ${Math.round(next * 100)}%`, next > 0 ? '#38f2ff' : '#94a3b8');
        this.onHudSync?.();
        return;
      }
      if (hitId === 'cycle_sfx_vol') {
        const cur = this.sound.sfxVolume ?? 1.0;
        const next = cur >= 0.99 ? 0.75 : cur >= 0.7 ? 0.5 : cur >= 0.45 ? 0.25 : 1.0;
        this.sound.setSfxVolume?.(next);
        Storage.saveAudioPrefs(this.sound.muted, this.sound.volume, next, this.sound.musicVolume);
        this.sound.playComboChime?.(3);
        this.showToast(`SFX VOLUME: ${Math.round(next * 100)}%`, '#42ff9e');
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_reduced_motion') {
        const reduced = Storage.toggleReducedMotion?.() || false;
        this.loop.reducedMotion = Boolean(reduced);
        if (reduced && (Storage.getScreenShake?.() ?? 1.0) > 0.25) {
          Storage.setScreenShake?.(0.25);
        }
        if (reduced && (Storage.getCrtMode?.() || 'off') !== 'off') {
          Storage.setCrtMode?.('off');
        }
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Reduced motion ${reduced ? 'on' : 'off'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_menu_ability_preview') {
        const isTouchEnv = Boolean(this.renderer?._isTouchPlatform?.());
        const showAb = Storage.toggleShowMenuAbilityPreview?.(isTouchEnv);
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Menu ability preview ${showAb ? 'on' : 'off'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_clean_ui') {
        const cleanUi = Storage.toggleCleanUi?.() || false;
        this.particles?.setCleanUiMode?.(cleanUi);
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Clean UI ${cleanUi ? 'on' : 'off'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_juice_level') {
        const lvl = Storage.cycleJuiceLevel?.() || 'minimal';
        this.particles?.setJuiceLevel?.(lvl);
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Combat feedback ${lvl}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_map_labels') {
        const on = Storage.toggleShowMapLabels?.() || false;
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Map labels ${on ? 'on' : 'off'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_crt_mode') {
        const nextCrt = Storage.cycleCrtMode?.() || 'off';
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`CRT display ${nextCrt}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_assist_proj') {
        const nextVal = Storage.cycleAssistProjSpeed?.() ?? 1.0;
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Enemy shot speed ${Math.round(nextVal * 100)} percent.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'cycle_assist_dmg') {
        const nextVal = Storage.cycleAssistDamageTaken?.() ?? 1.0;
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Damage taken ${Math.round(nextVal * 100)} percent.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_visual_cues') {
        const on = Storage.toggleVisualAudioCues?.() || false;
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Visual audio cues ${on ? 'on' : 'off'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_text_scale') {
        const largeText = Storage.toggleLargeText?.() || false;
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Text size ${largeText ? 'large' : 'standard'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_mono_audio') {
        const mono = Storage.toggleMonoAudio?.() || false;
        this.sound.setMonoAudio?.(mono);
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Audio mix ${mono ? 'mono' : 'stereo'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'toggle_haptics') {
        const hapticsOn = Storage.toggleHaptics?.() ?? true;
        this.sound.setHapticsEnabled?.(hapticsOn);
        if (hapticsOn) this.sound.triggerHaptic?.('light');
        this.sound?.playUiClick?.();
        this.onScreenReaderAnnounce?.(`Haptics ${hapticsOn ? 'on' : 'off'}.`);
        this.onHudSync?.();
        return;
      }

      if (hitId === 'shareIntel') {
        const shareUrl = typeof window !== 'undefined' && window.location?.href && !window.location.href.startsWith('about:')
          ? window.location.href
          : 'https://aether-drift.onrender.com';
        const rankName = Storage.getPilotRank?.()?.name || 'CADET';
        const skinName = (this.player?.skin || 'cyan').toUpperCase();
        const comboBest = this.maxCombo || 1;
        const challenge = `⚡ Soldier Of Galaxy (SOG) [${rankName} • ${skinName}]: ${this.score.toLocaleString('en-IN')} pts | Wave ${this.waveManager.wave} | Best Combo x${comboBest} | ${this.nearMissCount || 0} Near Misses! Can you beat my run? ${shareUrl}`;

        const sendTextShare = () => {
          if (typeof navigator !== 'undefined' && navigator.share) {
            navigator.share({
              title: 'Soldier Of Galaxy (SOG) Score Card',
              text: challenge,
              url: shareUrl,
            }).catch(() => {
              navigator.clipboard?.writeText?.(challenge).catch(() => { });
            });
          } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
            navigator.clipboard.writeText(challenge).catch(() => { });
          }
        };

        const cardBlobPromise = this.generateShareCardBlob?.({
          score: this.score || 0,
          wave: this.waveManager?.wave || 1,
          combo: comboBest,
          nearMisses: this.nearMissCount || 0,
          skin: skinName,
          rank: rankName,
        });
        if (cardBlobPromise && typeof navigator !== 'undefined' && navigator.share && typeof File !== 'undefined') {
          cardBlobPromise
            .then((blob) => {
              if (!blob) return sendTextShare();
              const file = new File([blob], 'sog-score-card.png', { type: 'image/png' });
              if (navigator.canShare?.({ files: [file] })) {
                return navigator.share({
                  title: 'Soldier Of Galaxy (SOG) Score Card',
                  text: challenge,
                  files: [file],
                });
              }
              return sendTextShare();
            })
            .catch(() => sendTextShare());
        } else {
          sendTextShare();
        }

        this.showToast('📋 SCORE CARD COPIED / SHARED!', '#42ff9e', 1.8);
        return;
      }
      if (hitId && hitId.startsWith('skin_')) {
        const skinName = hitId.replace('skin_', '');
        const unlockedSkins = Storage.getUnlockedSkins?.() || [];
        const target = unlockedSkins.find((s) => s.id === skinName);
        if (target && !target.unlocked) {
          this.showToast(`🔒 ${target.desc} — Earn Pilot XP by completing waves & bosses!`, '#fbbf24', 2.2);
          return;
        }
        this.player.setSkin(skinName);
        Storage.setShipSkin?.(skinName);
        this.showToast(`CHASSIS EQUIPPED: ${skinName.toUpperCase()}`, '#ffd700', 1.8);
        return;
      }
      if (hitId === 'hangar_cycle_skin' || hitId === 'hangar_next_skin' || hitId === 'hangar_prev_skin') {
        const skins = Storage.getUnlockedSkins?.() || [];
        const unlocked = skins.filter((s) => s.unlocked);
        if (unlocked.length > 0) {
          const curIdx = Math.max(0, unlocked.findIndex((s) => s.id === this.player.skin));
          const step = hitId === 'hangar_prev_skin' ? unlocked.length - 1 : 1;
          const next = unlocked[(curIdx + step) % unlocked.length];
          this.player.setSkin(next.id);
          Storage.setShipSkin?.(next.id);
          Storage.saveCurrentToSlot?.(null, { skin: next.id });
          this.showToast(`CHASSIS: ${next.name}`, next.color, 1.4);
        }
        return;
      }
      if (hitId && hitId.startsWith('hangar_slot_')) {
        const slotIdx = hitId === 'hangar_slot_cycle'
          ? ((Storage.getActiveLoadoutSlot?.() ?? 0) + 1) % 3
          : parseInt(hitId.replace('hangar_slot_', ''), 10);
        const res = Storage.selectLoadoutSlot?.(Number.isNaN(slotIdx) ? 0 : slotIdx);
        if (res) {
          this.shipIdentityId = res.shipId || 'interceptor';
          this.player?.setSkin?.(res.skin || 'cyan');
          this.player?.applyHangarLoadout?.(res.loadout || {});
          this.showToast(`LOADOUT SLOT ${res.slotIdx + 1} LOADED`, '#38f2ff', 1.4);
        }
        return;
      }
      if (hitId && hitId.startsWith('hangar_preset_')) {
        const presets = Storage.BUILD_ARCHETYPES || [];
        const pId = hitId === 'hangar_preset_cycle'
          ? presets[(((this._presetCycleIdx = ((this._presetCycleIdx ?? -1) + 1) % presets.length)))].id
          : hitId.replace('hangar_preset_', '');
        const res = Storage.applyArchetypePreset?.(pId);
        if (res?.ok) {
          this.shipIdentityId = res.shipId;
          this.player?.setSkin?.(res.skin);
          this.player?.applyHangarLoadout?.(res.loadout);
          const missTag = res.missingCount > 0 ? ` (${res.missingCount} LOCKED)` : '';
          this.showToast(`✓ BUILD: ${res.preset.name}${missTag}`, res.preset.accent || '#42ff9e', 1.8);
        }
        return;
      }
      if (hitId === 'hangar_test_flight') {
        this.startTestFlight();
        return;
      }
      if (hitId === 'hangar_launch') {
        this.startGame(false);
        return;
      }
      if (hitId && hitId.startsWith('hangar_tab_')) {
        const tab = hitId.replace('hangar_tab_', '');
        this.hangarTab = tab;
        this.hangarConfirmId = null;
        this.hangarReplacePassivePrompt = null;
        const list = tab === 'store' ? (Storage.STORE_CATALOG || []) : (Storage.HANGAR_CATALOG?.[tab] || []);
        if (list.length > 0) this.hangarSelectedId = list[0].id;
        return;
      }
      if (hitId && hitId.startsWith('hangar_loadout_')) {
        const cat = hitId.replace('hangar_loadout_', '');
        this.hangarTab = cat;
        this.hangarConfirmId = null;
        this.hangarReplacePassivePrompt = null;
        const list = Storage.HANGAR_CATALOG?.[cat] || [];
        if (list.length > 0) this.hangarSelectedId = list[0].id;
        return;
      }
      if (hitId === 'hangar_select_recommended') {
        const ratings = Storage.getBuildRatings?.(null, this.shipIdentityId || 'interceptor');
        if (ratings?.recommended) {
          const recCat = ratings.recommended.cat || 'weapons';
          const recId = ratings.recommended.id;
          this.hangarTab = recCat;
          this.hangarSelectedId = recId;
          this.hangarConfirmId = null;
          this.hangarReplacePassivePrompt = null;
          const unlocked = Storage.getHangarUnlocks?.() || [];
          if (unlocked.includes(recId) && Storage.equipHangarModule?.(recCat, recId)) {
            this.player?.applyHangarLoadout?.(Storage.getHangarLoadout?.() || {});
            this.sound?.playUpgrade?.();
            this.showToast?.(`✓ RECOMMENDED EQUIPPED: ${ratings.recommended.name || recId}`, '#42ff9e', 1.8);
          }
        }
        return;
      }
      if (hitId === 'hangar_next_affordable') {
        const goal = Storage.getNextUnlockGoal?.();
        if (goal?.kind === 'hangar' && goal.itemId) {
          this.hangarTab = goal.category || 'weapons';
          this.hangarSelectedId = goal.itemId;
          this.hangarConfirmId = null;
          this.hangarReplacePassivePrompt = null;
          this.sound?.playUiClick?.();
        }
        return;
      }
      if (hitId && hitId.startsWith('hangar_card_')) {
        this.hangarSelectedId = hitId.replace('hangar_card_', '');
        this.hangarConfirmId = null;
        this.hangarReplacePassivePrompt = null;
        return;
      }
      if (hitId === 'hangar_replace_cancel') {
        this.hangarReplacePassivePrompt = null;
        return;
      }
      if (hitId && hitId.startsWith('hangar_replace_')) {
        const slot = parseInt(hitId.replace('hangar_replace_', ''), 10);
        if (this.hangarReplacePassivePrompt) {
          Storage.equipHangarModule?.('passives', this.hangarReplacePassivePrompt, slot);
          const nextLoadout = Storage.getHangarLoadout?.() || {};
          this.player.applyHangarLoadout?.(nextLoadout);
          this.analytics?.syncUpgrades?.({
            pendingPoints: Storage.getPendingScrapSync?.() || 0,
            hangarUnlocks: Storage.getHangarUnlocks?.() || [],
            hangarLoadout: nextLoadout,
          });
          this.hangarEquipPulseTimer = 0.55;
          this.showToast('PASSIVE SLOT UPDATED', '#60a5fa', 1.6);
          this.hangarReplacePassivePrompt = null;
        }
        return;
      }
      if (hitId && hitId.startsWith('hangar_action_')) {
        const modId = hitId.replace('hangar_action_', '');
        const cat = this.hangarTab || 'weapons';
        if (cat === 'store') {
          const item = (Storage.STORE_CATALOG || []).find((m) => m.id === modId);
          if (!item) return;
          if (item.kind === 'ad') {
            this.monetization?.showRewardedAd?.('free_scrap')?.then((res) => {
              if (res?.rewarded) {
                Storage.addScrap?.(500);
                this.sound?.playPowerUp?.(4);
                this.showToast?.('+500 SCRAP SUPPLY DROP!', '#42ff9e', 2.0);
                this.onHudSync?.();
              } else {
                this.showToast?.('NO VIDEO AD READY RIGHT NOW', '#ffbe4d', 1.8);
              }
            });
            return;
          }
          if (item.sku === 'remove_ads_vip' && Storage.isAdsRemoved?.()) {
            this.showToast?.('NO ADS + VIP ALREADY ACTIVE', '#42ff9e', 1.8);
            return;
          }
          if (item.sku) {
            this.monetization?.purchaseProduct?.(item.sku);
          }
          return;
        }
        const mod = (Storage.HANGAR_CATALOG?.[cat] || []).find((m) => m.id === modId);
        if (!mod) return;
        const unlocked = Storage.getHangarUnlocks?.() || [];
        let didUnlock = false;
        if (!unlocked.includes(mod.id)) {
          const curScrap = Storage.getScrap?.() || 0;
          if (curScrap < mod.cost) {
            this.hangarConfirmId = null;
            this.sound.playEmptyClick?.();
            this.sound.playArcadeStinger?.('warning');
            this.renderer?.addShake?.(1, 0, 4);
            this.showToast(`NEED ⬡ ${mod.cost.toLocaleString('en-IN')} SCRAP`, '#ff385c', 1.8);
            return;
          }
          if (mod.cost > 0 && this.hangarConfirmId !== mod.id) {
            this.hangarConfirmId = mod.id;
            this.sound.playUiClick?.();
            this.showToast(`TAP CONFIRM TO SPEND ⬡ ${mod.cost.toLocaleString('en-IN')} ON ${mod.name}`, '#ffbe4d', 2.2);
            return;
          }
          const res = Storage.unlockHangarModule?.(mod.id, mod.cost);
          if (!res?.ok) {
            this.hangarConfirmId = null;
            this.sound.playEmptyClick?.();
            this.showToast(`NEED ⬡ ${mod.cost.toLocaleString('en-IN')} SCRAP`, '#ff385c', 1.8);
            return;
          }
          didUnlock = true;
          this.hangarConfirmId = null;
          this.sound.playPowerUp?.(4);
          this.showToast(`UNLOCKED: ${mod.name} — TAP ⚡ TEST TO TRY`, mod.accent || '#00f0ff', 2.4);
        }
        // Equip module
        const loadout = Storage.getHangarLoadout?.() || {};
        if (cat === 'passives' && loadout.passives?.length >= 2 && !loadout.passives.includes(mod.id)) {
          if (didUnlock) {
            this.analytics?.onUpgradeUnlocked?.(mod.id, loadout);
          }
          this.hangarReplacePassivePrompt = mod.id;
          return;
        }
        Storage.equipHangarModule?.(cat, mod.id);
        const updatedLoadout = Storage.getHangarLoadout?.() || {};
        this.player.applyHangarLoadout?.(updatedLoadout);
        if (didUnlock) {
          this.analytics?.onUpgradeUnlocked?.(mod.id, updatedLoadout);
        } else {
          this.analytics?.syncUpgrades?.({
            pendingPoints: Storage.getPendingScrapSync?.() || 0,
            hangarUnlocks: Storage.getHangarUnlocks?.() || [],
            hangarLoadout: updatedLoadout,
          });
        }
        this.hangarEquipPulseTimer = 0.55;
        this.sound.playComboChime?.(4);
        this.showToast(`EQUIPPED: ${mod.name}`, mod.accent || '#00f0ff', 1.6);
        return;
      }

      // Mobile friendly: Tapping anywhere on Game Over (auto-saving any pending Top-5 initials) restarts immediately
      if (this.state === 'GAME_OVER') {
        if (this.appUpdateModalOpen && this.appUpdateAvailable) {
          return;
        }
        if (this.enteringInitials) {
          this._commitInitials();
        }
        this.startGame(false);
        return;
      }
    }

    if (this.state === 'TITLE') {
      if (this.titleSubscreen) {
        if (this.input.wasPressed('Escape')) {
          this.titleSubscreen = null;
        }
        return;
      }
      if (this.input.wasPressed('KeyH')) {
        this.titleSubscreen = 'hangar';
        this.sound?.playMenuClick?.(false);
        return;
      }
      if (this.input.wasPressed('KeyG')) {
        this.titleSubscreen = 'campaign';
        this.campaignWorldView = Math.max(1, Math.min(5, Math.ceil((this.campaignLevel || 1) / 10)));
        this.sound?.playMenuClick?.(false);
        return;
      }
      if (this.input.wasPressed('KeyU')) {
        this.titleSubscreen = 'hangar';
        this.hangarTab = 'weapons';
        this.sound?.playMenuClick?.(false);
        return;
      }
      if (this.input.wasPressed('KeyO')) {
        this.titleSubscreen = 'settings';
        this.pauseTab = 'controls';
        this.sound?.playMenuClick?.(false);
        return;
      }
      if (this.input.wasPressed('Slash') || this.input.wasPressed('KeyI')) {
        this.onOpenHowToPlay?.();
        return;
      }
      const menuActions = [this.suspendedRun ? 'resume_suspended' : (Storage.getCampaignProgress().highestUnlockedLevel > 1 ? 'start_campaign_level' : 'start'), 'open_hangar', 'open_scores', 'open_howto', 'open_settings'];
      if (this.input.wasPressed('ArrowUp') || this.input.wasPressed('KeyW')) {
        this.menuSelectedIndex = (this.menuSelectedIndex - 1 + menuActions.length) % menuActions.length;
        this.titleKeyboardFocusActive = true;
        this.sound?.playMenuHover?.();
        return;
      }
      if (this.input.wasPressed('ArrowDown') || this.input.wasPressed('KeyS')) {
        this.menuSelectedIndex = (this.menuSelectedIndex + 1) % menuActions.length;
        this.titleKeyboardFocusActive = true;
        this.sound?.playMenuHover?.();
        return;
      }
      if (
        this.input.wasPressed('Enter') ||
        this.input.wasPressed('Space')
      ) {
        const chosen = menuActions[this.menuSelectedIndex] || 'start';
        if (chosen === 'resume_suspended') {
          this.startGame(true, false, false);
        } else if (chosen === 'start_campaign_level') {
          this.gameMode = 'campaign';
          this.startGame(false, false, false, { useCampaignLevel: true });
        } else if (chosen === 'start') {
          this.startGame(false);
        } else if (chosen === 'open_howto') {
          this.onOpenHowToPlay?.();
        } else if (chosen === 'open_hangar') {
          this.titleSubscreen = 'hangar';
        } else if (chosen === 'open_scores') {
          this.titleSubscreen = 'scores';
        } else if (chosen === 'open_settings') {
          this.titleSubscreen = 'settings';
        }
      }
      return;
    }

    if (this.state === 'GAME_OVER') {
      if (this.enteringInitials) {
        this._handleInitialsInput();
      } else if (
        this.input.wasPressed('Enter') ||
        this.input.wasPressed('Space')
      ) {
        const lastWave = this.waveManager?.wave || 1;
        this.startGame(
          false,
          false,
          false,
          this.gameMode === 'campaign'
            ? (this.isPracticeMode ? { useCampaignLevel: true, practiceMode: true, campaignLevelOverride: this.campaignLevel } : { useCampaignLevel: true })
            : null
        );
        this.monetization?.maybeShowInterstitialAfterGameOver?.(lastWave);
      } else if (this.input.wasPressed('KeyH')) {
        const lastWave = this.waveManager?.wave || 1;
        this.returnToTitle();
        this.titleSubscreen = 'hangar';
        this.monetization?.maybeShowInterstitialAfterGameOver?.(lastWave);
      } else if (this.input.wasPressed('Escape')) {
        this.returnToTitle();
      } else if (this.input.wasPressed('Slash')) {
        this.onOpenHowToPlay?.();
      }
    }
  }

  _handleInitialsInput() {
    for (const code of this.input.keysJustPressed) {
      if (code === 'Enter') {
        this._commitInitials();
        return;
      }
      if (code === 'Backspace') {
        this.playerInitials = this.playerInitials.slice(0, -1);
        continue;
      }
      if (this.playerInitials.length < 3) {
        if (code.startsWith('Key') && code.length === 4) {
          this.playerInitials += code.slice(3);
        } else if (code.startsWith('Digit') && code.length === 6) {
          this.playerInitials += code.slice(5);
        }
      }
    }
  }

  _cycleInitialChar(slotIndex, delta = 1) {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
    const cur = (this.playerInitials || 'ACE').toUpperCase().padEnd(3, 'A').slice(0, 3).split('');
    const pos = alphabet.indexOf(cur[slotIndex]);
    const nextIdx = (((pos >= 0 ? pos : 0) + delta) % alphabet.length + alphabet.length) % alphabet.length;
    cur[slotIndex] = alphabet[nextIdx];
    this.playerInitials = cur.join('');
    this.sound?.playScoreTick?.(slotIndex * 3 + 2);
  }

  _commitInitials() {
    const diff = this.difficultyMode || 'normal';
    const tag = this.playerInitials || Storage.getLastPilotTag?.() || 'ACE';
    Storage.setLastPilotTag?.(tag);
    this.highScores = Storage.saveHighScore(
      tag,
      this.score,
      this.waveManager.wave,
      diff
    );
    this.scoresDifficultyTab = diff;
    this.enteringInitials = false;
  }

  _updateTitleDemo(dt) {
    const w = this.renderer.width;
    const h = this.renderer.height;
    this._demoAngle += dt * 0.9;

    // Gentle autonomous figure-8 flight & firing for animated background demo
    const targetX = w / 2 + Math.cos(this._demoAngle) * Math.min(220, w * 0.28);
    const targetY = h * 0.65 + Math.sin(this._demoAngle * 2) * 55;
    const dx = targetX - this.player.x;
    const dy = targetY - this.player.y;
    const len = Math.max(1, Math.hypot(dx, dy));

    let aimAngle = -Math.PI / 2;
    if (this.enemies.length > 0) {
      const target = this.enemies[0];
      aimAngle = Math.atan2(target.y - this.player.y, target.x - this.player.x);
    }

    // Attract Mode Showcase: cycle weapons, trigger occasional Phase Dash & Mini-Atom visuals behind title screen
    this._demoActionTimer = (this._demoActionTimer ?? 3.5) - dt;
    const demoDashNow = this._demoActionTimer <= 0;
    if (demoDashNow) {
      this._demoActionTimer = 5.5 + Math.random() * 2.5;
      const demoModes = ['bullet', 'laser', 'shotgun'];
      const curIdx = demoModes.indexOf(this.player.weaponMode || 'bullet');
      this.player.weaponMode = demoModes[(curIdx + 1) % demoModes.length];
    }
    this._demoAtomTimer = (this._demoAtomTimer ?? 14.0) - dt;
    if (this._demoAtomTimer <= 0 && this.enemies.length >= 3) {
      this._demoAtomTimer = 16.0;
      this.particles.spawnShockwave(this.player.x, this.player.y, '#38f2ff', 140, 3.0);
      this.particles.spawnSparks(this.player.x, this.player.y, '#7df9ff', 10, 220, 2.0);
    }

    this.player.update(
      dt,
      {
        moveX: dx / len,
        moveY: dy / len,
        fireHeld: this.enemies.length > 0,
        dashPressed: demoDashNow,
        useMouseAim: true,
        mouseX: this.player.x + Math.cos(aimAngle) * 120,
        mouseY: this.player.y + Math.sin(aimAngle) * 120,
      },
      w,
      h,
      {
        onShoot: (shots) => {
          for (const s of shots) {
            const p = this.projectiles.acquire();
            initProjectile(p, {
              x: s.x,
              y: s.y,
              vx: s.vx,
              vy: s.vy,
              angle: s.angle,
              damage: s.damage,
              kind: this.player.weaponMode === 'laser' ? 'laser' : this.player.weaponMode === 'shotgun' ? 'shotgun' : 'bullet',
              isPlayer: true,
              color: this.player.weaponMode === 'laser' ? '#00ffe5' : this.player.weaponMode === 'shotgun' ? '#ff9f43' : '#38f2ff',
            });
          }
        },
        onDash: (px, py) => {
          this.particles.spawnShockwave(px, py, '#38f2ff', 52, 2.0);
        },
        onAfterimage: (x, y, ang) => {
          this.particles.spawnAfterimage?.(x, y, ang, '#38f2ff');
        },
      }
    );

    this._demoSpawnTimer -= dt;
    if (this._demoSpawnTimer <= 0 && this.enemies.length < 8) {
      this._demoSpawnTimer = 1.05;
      const pos = this._randomEdgePos(w, h);
      const demoPool = ['swarmer', 'scout', 'charger'];
      const dType = demoPool[Math.floor(Math.random() * demoPool.length)];
      this.enemies.push(new Enemy(dType, pos.x, pos.y, 1));
    }

    for (const e of this.enemies) {
      e.update(dt, this.player.x, this.player.y, w, h, () => { });
    }

    this.projectiles.update((p) => updateProjectile(p, dt, w, h));

    // Demo projectile vs demo enemy hits
    for (const p of this.projectiles.active) {
      if (!p.isPlayer || p.life <= 0) continue;
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (distSq(p.x, p.y, e.x, e.y) <= (p.radius + e.radius) ** 2) {
          p.life = 0;
          this.particles.spawnSparks(p.x, p.y, e.color, 5, 160);
          if (e.takeDamage(p.damage)) {
            this.particles.spawnExplosion(e.x, e.y, e.color, 0.85);
            this.enemies.splice(i, 1);
          }
          break;
        }
      }
    }

    this.background.setFlightSpeed?.(1.1);
    this.background.update(dt, this.player.vx, this.player.vy);
    this.particles.update(dt);
  }

  _updatePlaying(dt) {
    const w = this.renderer.width;
    const h = this.renderer.height;
    this.runSurvivalSeconds = (this.runSurvivalSeconds || 0) + dt;
    if (this.gameMode === 'survival') {
      const nextBeaconBucket = Math.floor(this.runSurvivalSeconds / 45);
      if (nextBeaconBucket > (this._survivalBeaconBucket || 0)) {
        this._survivalBeaconBucket = nextBeaconBucket;
        this.powerUps.push(new PowerUp(Math.max(48, Math.min(w - 48, w * (0.25 + Math.random() * 0.5))), -24, 'health'));
        this.showToast?.('🛠 SURVIVAL REPAIR BEACON INBOUND', '#42ff9e', 2.2);
      }
    }

    // Periodic background checkpoint so closing the tab/app mid-run preserves progress
    this._sessionSaveTimer -= dt;
    if (this._sessionSaveTimer <= 0) {
      this._sessionSaveTimer = 1.5;
      this._saveSession();
    }

    // Full 1.0x real-time simulation during normal play; slow-motion ONLY during Tsar Bomba cinematic scene
    if (this.bossArrivalTimer > 0) {
      this.bossArrivalTimer = Math.max(0, this.bossArrivalTimer - dt);
    }
    if (this._doomsdayBannerTimer > 0) {
      this._doomsdayBannerTimer = Math.max(0, this._doomsdayBannerTimer - dt);
    }
    if (this.defuseProtectedTimer > 0) {
      this.defuseProtectedTimer = Math.max(0, this.defuseProtectedTimer - dt);
    }
    const nextCinematicDim = Boolean(this.tsarBomba || this.bossArrivalTimer > 1.2 || this.waveChoiceOffer);
    if (nextCinematicDim !== Boolean(this.cinematicDimActive)) {
      this.cinematicDimActive = nextCinematicDim;
      this.onHudSync?.();
    }
    if (this.dashReadyFlashTimer > 0) {
      this.dashReadyFlashTimer = Math.max(0, this.dashReadyFlashTimer - dt);
      if (this.dashReadyFlashTimer === 0) this.onHudSync?.();
    }
    if ((this.atomReadyFlashTimer || 0) > 0) {
      this.atomReadyFlashTimer = Math.max(0, this.atomReadyFlashTimer - dt);
      if (this.atomReadyFlashTimer === 0) this.onHudSync?.();
    }
    if (this.player) {
      if ((this.player._atomLaunchFlash || 0) > 0) {
        this.player._atomLaunchFlash = Math.max(0, this.player._atomLaunchFlash - dt);
      }
      if ((this.player._tsarLaunchFlash || 0) > 0) {
        this.player._tsarLaunchFlash = Math.max(0, this.player._tsarLaunchFlash - dt);
      }
    }
    const atomCount = this.player?.nukeCount || 0;
    const atomCdCeil = Math.ceil(this.player?.atomCooldown || 0);
    const atomRegenSec = Math.floor(this.player?.atomRegenTimer || 0);
    if (
      atomCount !== (this._lastAtomCount ?? -1) ||
      atomCdCeil !== (this._lastAtomCdCeil || 0) ||
      atomRegenSec !== (this._lastAtomRegenSec || 0)
    ) {
      this._lastAtomCount = atomCount;
      this._lastAtomCdCeil = atomCdCeil;
      this._lastAtomRegenSec = atomRegenSec;
      this.onHudSync?.();
    }
    this._hudDomSyncAccum = (this._hudDomSyncAccum || 0) + dt;
    if (this._hudDomSyncAccum >= 0.08) {
      this._hudDomSyncAccum = 0;
      this.onHudSync?.();
    }
    if (this.damageDirectionIndicator) {
      this.damageDirectionIndicator.timer -= dt;
      if (this.damageDirectionIndicator.timer <= 0) {
        this.damageDirectionIndicator = null;
      }
    }
    if ((this.ambushEdgeTelegraph?.timer || 0) > 0) {
      this.ambushEdgeTelegraph.timer -= dt;
      if (this.ambushEdgeTelegraph.timer <= 0) {
        this.ambushEdgeTelegraph = null;
      }
    }
    if ((this._gestureWaitTimer || 0) > 0) {
      this._gestureWaitTimer = Math.max(0, this._gestureWaitTimer - dt);
    }
    if ((this._pendingCadetBannerTimer || 0) > 0) {
      if ((this.waveManager?.wave || 1) > 1) {
        this._pendingCadetBannerTimer = 0;
      } else {
        this._pendingCadetBannerTimer = Math.max(0, this._pendingCadetBannerTimer - dt);
        if (this._pendingCadetBannerTimer === 0 && !this.waveChoiceOffer) {
          const protRange = (this._cadetMaxProtectedWave || 2) >= 3 ? 'WAVES 1–3' : 'WAVES 1–2';
          this.showArcadeCallout?.('🛡 CADET SHIELD ACTIVE', '#38f2ff', `PROTECTS ${protRange} ON EARLY SORTIES`, 1.8);
        }
      }
    }
    if (this._pendingCadetExpiredBanner && !this.waveChoiceOffer && (this.waveManager?.bannerTimer || 0) <= 0.8) {
      this._pendingCadetExpiredBanner = false;
      this.showArcadeCallout?.('🛡 CADET SHIELD EXPIRED', '#ff385c', 'FULL DAMAGE ACTIVE — USE [SHIFT] / ATOM!', 2.4);
    }
    // Combat UI Fading (Section 4 & 9): fade planet labels & non-critical flavor text to ~28% during active fights, restore smoothly after 1.15s clear
    const inActiveCombat = (this.enemies && this.enemies.length > 0) || Boolean(this.boss);
    if (inActiveCombat) {
      this.combatQuietTimer = 0;
      this.combatUiAlpha = Math.max(0.28, (this.combatUiAlpha ?? 1.0) - dt * 2.4);
      if ((this.elapsedRunTime || 0) >= 6.0 && !this._juiceTipOffered && (Storage.getCareerStats?.()?.totalRuns || 0) === 0 && (this.waveManager?.wave || 1) === 1) {
        this._juiceTipOffered = true;
        this.showToast?.('💡 TOO MANY LABELS? PAUSE → JUICE: MINIMAL', '#7dd3fc', 2.4, { queueIfBusy: true });
      }
    } else {
      this.combatQuietTimer = (this.combatQuietTimer || 0) + dt;
      if (this.combatQuietTimer >= 1.15) {
        this.combatUiAlpha = Math.min(1.0, (this.combatUiAlpha ?? 0.28) + dt * 1.4);
      }
    }
    if ((this.comboPopScaleTimer || 0) > 0) {
      this.comboPopScaleTimer = Math.max(0, this.comboPopScaleTimer - dt);
    }
    if ((this.comboTierPulseTimer || 0) > 0) {
      this.comboTierPulseTimer = Math.max(0, this.comboTierPulseTimer - dt);
    }
    if ((this.perfectDodgeSlowMoTimer || 0) > 0) {
      this.perfectDodgeSlowMoTimer = Math.max(0, this.perfectDodgeSlowMoTimer - dt);
    }

    // Low-HP warning heartbeat pulse shake when at < 40% shield/hull integrity
    if ((this.player.hp / (this.player.maxHp || 100)) < 0.40 && this.state === 'PLAYING') {
      this.lowHpPulseTimer = (this.lowHpPulseTimer || 0) + dt;
      if (this.lowHpPulseTimer >= 0.7) {
        this.lowHpPulseTimer = 0;
        this.renderer.addShake(0, 1, 2.5);
      }
    } else {
      this.lowHpPulseTimer = 0;
    }
    if (this.pickupEdgeGlow && this.pickupEdgeGlow.timer > 0) {
      this.pickupEdgeGlow.timer = Math.max(0, this.pickupEdgeGlow.timer - dt);
    }
    if (this.comboEdgeGlow && this.comboEdgeGlow.timer > 0) {
      this.comboEdgeGlow.timer = Math.max(0, this.comboEdgeGlow.timer - dt);
    }
    if (this.screenFlash && this.screenFlash.timer > 0) {
      this.screenFlash.timer = Math.max(0, this.screenFlash.timer - dt);
    }
    if ((this.waveFlashAlpha || 0) > 0) {
      this.waveFlashAlpha = Math.max(0, this.waveFlashAlpha - dt * 1.8);
    }
    if ((this.killProgressPulse || 0) > 0) {
      this.killProgressPulse = Math.max(0, this.killProgressPulse - dt * 4.5);
    }
    const qTotal = Math.max(1, this.waveManager?.currentWaveQuota || 30);
    const qKills = Math.min(qTotal, this.waveManager?.currentWaveKills || 0);
    const qTarget = qKills / qTotal;
    this.waveDisplayProgress = (this.waveDisplayProgress || 0) + (qTarget - (this.waveDisplayProgress || 0)) * Math.min(1, 8 * dt);
    if (Math.abs(qTarget - this.waveDisplayProgress) < 0.001) {
      this.waveDisplayProgress = qTarget;
    }
    if ((this.waveCompleteSlowMoTimer || 0) > 0) {
      this.waveCompleteSlowMoTimer = Math.max(0, this.waveCompleteSlowMoTimer - dt);
    }
    if (this.waveCompleteBanner) {
      this.waveCompleteBanner.elapsed += dt;
      if (!this.waveCompleteBanner.healed && this.waveCompleteBanner.elapsed >= 0.4) {
        this.waveCompleteBanner.healed = true;
        this.player.heal(this.waveCompleteBanner.repairAmount || 12);
      }
      if (this.waveCompleteBanner.elapsed >= this.waveCompleteBanner.duration) {
        this.waveCompleteBanner = null;
      }
    }
    if (this.player) {
      if (this.player.hp < this.player.maxHp) {
        this._prevHpBelowMax = true;
      } else if (this._prevHpBelowMax && this.player.hp >= this.player.maxHp) {
        this._prevHpBelowMax = false;
        this.sound.playArcadeStinger?.('shield_recovered');
      }
    }
    if (this.challengingStage?.active) {
      const hasBonusDrones = this.enemies.some((fe) => fe?.opts?.passiveBonus);
      if ((this.waveManager?.wave || 1) !== this.challengingStage.wave || !hasBonusDrones) {
        this.challengingStage = null;
      } else {
        this.challengingStage.timer -= dt;
        if (this.challengingStage.timer <= 0) {
          for (let i = this.enemies.length - 1; i >= 0; i--) {
            if (this.enemies[i]?.opts?.passiveBonus) {
              this.particles.spawnShockwave(this.enemies[i].x, this.enemies[i].y, '#fbbf24', 36, 1.5);
              this.enemies.splice(i, 1);
            }
          }
          if (!this.challengingStage.bonusAwarded) {
            const hit = this.challengingStage.killed || 0;
            const partialScrap = hit * 30;
            if (partialScrap > 0) {
              this.bonusScrapEarned = (this.bonusScrapEarned || 0) + partialScrap;
              Storage.addScrap?.(partialScrap);
            }
            this.showToast?.(`CHALLENGING STAGE COMPLETE: ${hit}/${this.challengingStage.total} (+${partialScrap} ⬡)`, '#fbbf24', 2.2);
          }
          this.challengingStage = null;
        }
      }
    }
    if ((this.milestoneUnlockBanner?.timer || 0) > 0) {
      this.milestoneUnlockBanner.timer = Math.max(0, this.milestoneUnlockBanner.timer - dt);
      if (this.milestoneUnlockBanner.timer <= 0) this.milestoneUnlockBanner = null;
    }
    if (this.phaseBlades && this.phaseBlades.length > 0) {
      for (let i = this.phaseBlades.length - 1; i >= 0; i--) {
        const pb = this.phaseBlades[i];
        pb.timer -= dt;
        if (pb.timer <= 0) {
          this.phaseBlades.splice(i, 1);
          continue;
        }
        const hitR = pb.radius || 38;
        for (let j = this.enemies.length - 1; j >= 0; j--) {
          const e = this.enemies[j];
          if (!e || pb.hitSet.has(e)) continue;
          if (distSq(pb.x, pb.y, e.x, e.y) <= (hitR + (e.radius || 14)) ** 2) {
            pb.hitSet.add(e);
            const res = e.takeDamage(pb.damage, pb.angle);
            this.particles.spawnSparks(e.x, e.y, '#ffd700', 7, 210, 1.8);
            if (res.killed || (typeof res === 'boolean' && res)) {
              this._handleEnemyKilled(j, true);
            }
          }
        }
        if (this.boss && !pb.hitSet.has(this.boss) && distSq(pb.x, pb.y, this.boss.x, this.boss.y) <= (hitR + (this.boss.radius || 36)) ** 2) {
          pb.hitSet.add(this.boss);
          this._damageBossCore(pb.damage);
        }
      }
    }
    if (this.dashSpeedLinesTimer > 0) {
      this.dashSpeedLinesTimer = Math.max(0, this.dashSpeedLinesTimer - dt);
      const backAngle = this.player.angle + Math.PI + (Math.random() - 0.5) * 0.6;
      this.particles.spawnSparks(
        this.player.x + Math.cos(backAngle) * 14,
        this.player.y + Math.sin(backAngle) * 14,
        '#38f2ff',
        2,
        360,
        1.4
      );
      this.background.spawnSpeedLine?.();
    }
    if (this.atomSlowMoTimer > 0) {
      this.atomSlowMoTimer = Math.max(0, this.atomSlowMoTimer - dt);
    }
    if ((this.lastStandTimer || 0) > 0) {
      this.lastStandTimer = Math.max(0, this.lastStandTimer - dt);
    }
    if (this.wingmanComms) {
      this.wingmanComms.timer -= dt;
      this.wingmanComms.elapsed = (this.wingmanComms.elapsed || 0) + dt;
      if (this.wingmanComms.timer <= 0) this.wingmanComms = null;
    }
    if (this.hangarEquipPulseTimer > 0) {
      this.hangarEquipPulseTimer = Math.max(0, this.hangarEquipPulseTimer - dt);
    }
    if (this.state === 'PLAYING' && (this.styleScore || 0) > 0) {
      this.styleScore = Math.max(0, this.styleScore - dt * 3.8);
    }
    if ((this.salvageVacuumTimer || 0) > 0) {
      this.salvageVacuumTimer = Math.max(0, this.salvageVacuumTimer - dt);
    }
    this._combatFlushTimer = (this._combatFlushTimer || 0) + dt;
    if (this._combatFlushTimer >= 2.0) {
      this._combatFlushTimer = 0;
      Storage.flushCombatStats?.();
    }
    if ((this.atomChargeTimer || 0) > 0) {
      this.atomChargeTimer = Math.max(0, this.atomChargeTimer - dt);
    }
    if ((this.atomShakeTimer || 0) > 0) {
      this.atomShakeTimer = Math.max(0, this.atomShakeTimer - dt);
      this.renderer.addShake((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 9);
    }
    if ((this.tsarShakeTimer || 0) > 0) {
      this.tsarShakeTimer = Math.max(0, this.tsarShakeTimer - dt);
      this.renderer.addShake((Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 18);
    }
    if ((this.atomFiredFlashTimer || 0) > 0) {
      this.atomFiredFlashTimer = Math.max(0, this.atomFiredFlashTimer - dt);
    }
    if ((this.chromaticTimer || 0) > 0) {
      this.chromaticTimer = Math.max(0, this.chromaticTimer - dt);
    }
    if ((this.waveScanBurstTimer || 0) > 0) {
      this.waveScanBurstTimer = Math.max(0, this.waveScanBurstTimer - dt);
    }
    if ((this.waveHeatHazeTimer || 0) > 0) {
      this.waveHeatHazeTimer = Math.max(0, this.waveHeatHazeTimer - dt);
    }
    if (this.eliteHerald && this.eliteHerald.timer > 0) {
      this.eliteHerald.timer = Math.max(0, this.eliteHerald.timer - dt);
      if (this.eliteHerald.timer === 0) this.eliteHerald = null;
    }
    if ((this._pendingUnlockThreatTimer || 0) > 0) {
      this._pendingUnlockThreatTimer = Math.max(0, this._pendingUnlockThreatTimer - dt);
      if (this._pendingUnlockThreatTimer === 0 && this._pendingUnlockThreatName) {
        const threatName = this._pendingUnlockThreatName;
        this._pendingUnlockThreatName = null;
        this.showToast?.(`⚠ NEW THREAT UNLOCKED: ${threatName}`, '#fbbf24', 2.4, { queueIfBusy: true });
      }
    }
    if ((this.tsarAftermathTimer || 0) > 0) {
      this.tsarAftermathTimer = Math.max(0, this.tsarAftermathTimer - dt);
    }
    if ((this.tsarImpactBannerTimer || 0) > 0) {
      this.tsarImpactBannerTimer = Math.max(0, this.tsarImpactBannerTimer - dt);
    }
    if ((this.weaponSwitchFlashTimer || 0) > 0) {
      this.weaponSwitchFlashTimer = Math.max(0, this.weaponSwitchFlashTimer - dt);
    }
    if ((this.hullReinforceFlashTimer || 0) > 0) {
      this.hullReinforceFlashTimer = Math.max(0, this.hullReinforceFlashTimer - dt);
    }
    if ((this.shieldBreakFlashTimer || 0) > 0) {
      this.shieldBreakFlashTimer = Math.max(0, this.shieldBreakFlashTimer - dt);
    }
    if ((this.sectorTransitionTimer || 0) > 0) {
      this.sectorTransitionTimer = Math.max(0, this.sectorTransitionTimer - dt);
    }
    if ((this.cadetDepletedFlashTimer || 0) > 0) {
      this.cadetDepletedFlashTimer = Math.max(0, this.cadetDepletedFlashTimer - dt);
    }
    if ((this.atomEmptyFlashTimer || 0) > 0) {
      this.atomEmptyFlashTimer = Math.max(0, this.atomEmptyFlashTimer - dt);
    }
    if ((this.dashEmptyFlashTimer || 0) > 0) {
      this.dashEmptyFlashTimer = Math.max(0, this.dashEmptyFlashTimer - dt);
    }
    if ((this.tsarEmptyFlashTimer || 0) > 0) {
      this.tsarEmptyFlashTimer = Math.max(0, this.tsarEmptyFlashTimer - dt);
    }
    if ((this.newRecordFlashTimer || 0) > 0) {
      this.newRecordFlashTimer = Math.max(0, this.newRecordFlashTimer - dt);
    }
    if (this.arcadeCallout && this.arcadeCallout.timer > 0) {
      this.arcadeCallout.timer = Math.max(0, this.arcadeCallout.timer - dt);
      if (this.arcadeCallout.timer <= 0) this.arcadeCallout = null;
    }
    if (
      !this._newRecordAnnounced &&
      !this.isPracticeMode &&
      !this.isTestFlight &&
      (this._initialBestScore || 0) > 0 &&
      (this.score || 0) > this._initialBestScore
    ) {
      this._newRecordAnnounced = true;
      this.newRecordFlashTimer = 2.6;
      this.sound?.playArcadeStinger?.('new_record');
      this.showArcadeCallout('★ NEW HI-SCORE! ★', '#ffd700', 'GALACTIC RECORD SHATTERED', 2.1);
      this.onHudSync?.();
    }
    if ((this.tempAbsHpTimer || 0) > 0) {
      this.tempAbsHpTimer = Math.max(0, this.tempAbsHpTimer - dt);
      if (this.tempAbsHpTimer <= 0) this.onHudSync?.();
    }
    if (this.achievementBanner && this.achievementBanner.timer > 0) {
      this.achievementBanner.timer = Math.max(0, this.achievementBanner.timer - dt);
      if (this.achievementBanner.timer <= 0) this.achievementBanner = null;
    }
    if (this.grazeArcs && this.grazeArcs.length > 0) {
      for (let i = this.grazeArcs.length - 1; i >= 0; i--) {
        this.grazeArcs[i].age += dt;
        if (this.grazeArcs[i].age >= this.grazeArcs[i].maxAge) {
          this.grazeArcs.splice(i, 1);
        }
      }
    }
    if (this.plasmaWakes && this.plasmaWakes.length > 0) {
      for (let i = this.plasmaWakes.length - 1; i >= 0; i--) {
        const pw = this.plasmaWakes[i];
        pw.timer -= dt;
        let triggered = pw.timer <= 0;
        if (!triggered) {
          for (const e of this.enemies) {
            if (distSq(pw.x, pw.y, e.x, e.y) <= (e.radius + 34) ** 2) {
              triggered = true;
              break;
            }
          }
          if (!triggered && this.boss && distSq(pw.x, pw.y, this.boss.x, this.boss.y) <= (this.boss.radius + 34) ** 2) {
            triggered = true;
          }
        }
        if (triggered) {
          this.particles.spawnShockwave(pw.x, pw.y, '#38f2ff', 68, 2.4);
          this.particles.spawnSparks(pw.x, pw.y, '#38f2ff', 8, 200, 1.8);
          for (let j = this.enemies.length - 1; j >= 0; j--) {
            const e = this.enemies[j];
            if (!e) continue;
            if (distSq(pw.x, pw.y, e.x, e.y) <= (e.radius + 68) ** 2) {
              const res = e.takeDamage(pw.damage);
              if (res.killed || (typeof res === 'boolean' && res)) {
                this._handleEnemyKilled(j, true);
              }
            }
          }
          if (this.boss && distSq(pw.x, pw.y, this.boss.x, this.boss.y) <= (this.boss.radius + 68) ** 2) {
            this._damageBossCore(pw.damage);
          }
          this.plasmaWakes.splice(i, 1);
        }
      }
    }
    if ((this.bossKillSeqTimer || 0) > 0) {
      this.bossKillSeqTimer = Math.max(0, this.bossKillSeqTimer - dt);
      if (this.bossDeathQueue && this.bossDeathQueue.length > 0) {
        for (let bi = this.bossDeathQueue.length - 1; bi >= 0; bi--) {
          const bq = this.bossDeathQueue[bi];
          bq.delay -= dt;
          if (bq.delay <= 0) {
            this.particles.spawnExplosion(bq.x, bq.y, bq.color, bq.scale || 1.7);
            this.particles.spawnShockwave(bq.x, bq.y, bq.color, 95, 2.5);
            this.renderer.addShake(0, 1, 9);
            this.sound.playExplosion?.(1.3);
            this.bossDeathQueue.splice(bi, 1);
          }
        }
      }
      if (this.bossKillSeqTimer === 0 && !this.tsarBomba) {
        this.camera?.clearCinematicFocus?.();
      }
    }
    this.perkResumeRampTimer = 0;
    let timeScale = 1.0;
    if (this.tsarBomba) {
      if (this.tsarBomba.stage === 'release') {
        timeScale = 0.16;
      } else if (this.tsarBomba.stage === 'flight') {
        timeScale = 0.35;
      } else if (this.tsarBomba.stage === 'impact') {
        timeScale = 0.25;
      } else if (this.tsarBomba.stage === 'blast') {
        timeScale = this.tsarBomba.blastAge < 0.85 ? 0.22 : 0.42;
      }
    } else if (this.sectorClearModal) {
      timeScale = 0.0;
      this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, 0.25);
    } else if (this.waveCompleteSlowMoTimer > 0 && !Storage.getReducedMotion?.()) {
      timeScale = 0.32;
    } else if (this.atomSlowMoTimer > 0 && !Storage.getReducedMotion?.()) {
      timeScale = 0.32;
    } else if ((this.perfectDodgeSlowMoTimer || 0) > 0 && !Storage.getReducedMotion?.()) {
      timeScale = 0.35;
    } else if (this.waveChoiceOffer) {
      timeScale = 0.12;
      if (this.player) this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, 0.35);
    } else if (this.dashTutorialActive || this.atomTutorialActive) {
      timeScale = this.dashTutorialActive ? 0.55 : 0.65;
    } else if ((this.lastStandTimer || 0) > 0) {
      timeScale = 0.25;
    }
    if (this.resumeCountdownTimer > 0) {
      this.resumeCountdownTimer = Math.max(0, this.resumeCountdownTimer - dt);
      timeScale = Math.min(timeScale, this.resumeCountdownTimer > 0.35 ? 0.16 : 0.65);
    }
    const worldDt = dt * timeScale;
    const playerDt = dt;

    const wasBulletTimeActive = Boolean(
      (this.flowStateTimer || 0) > 0 || (this.dashBulletTimeTimer || 0) > 0 || (this.atomSlowZoneTimer || 0) > 0
    );
    if ((this.flowStateTimer || 0) > 0) {
      this.flowStateTimer = Math.max(0, this.flowStateTimer - playerDt);
      this._flowSparkAccum = (this._flowSparkAccum || 0) + playerDt;
      if (this._flowSparkAccum >= 0.125 && this.player) {
        this._flowSparkAccum = 0;
        this.particles.spawnFlowOrbitSpark?.(this.player.x, this.player.y);
      }
    } else {
      this._flowSparkAccum = 0;
    }
    if ((this.dashBulletTimeTimer || 0) > 0) {
      this.dashBulletTimeTimer = Math.max(0, this.dashBulletTimeTimer - playerDt);
    }
    if ((this.atomSlowZoneTimer || 0) > 0) {
      this.atomSlowZoneTimer = Math.max(0, this.atomSlowZoneTimer - playerDt);
    }
    if ((this.feverTimer || 0) > 0) {
      this.feverTimer = Math.max(0, this.feverTimer - playerDt);
      if (this.player) {
        this.player.feverBoostActive = this.feverTimer > 0;
        if (this.feverTimer === 0) this.player.feverBoostActive = false;
      }
    } else if (this.player?.feverBoostActive) {
      this.player.feverBoostActive = false;
    }
    this._checkLiveRecordProgress?.();
    const isBulletTimeActive = Boolean(
      (this.flowStateTimer || 0) > 0 || (this.dashBulletTimeTimer || 0) > 0 || (this.atomSlowZoneTimer || 0) > 0
    );
    if (wasBulletTimeActive !== isBulletTimeActive) {
      if (wasBulletTimeActive && !isBulletTimeActive) {
        this.sound.playTimeSnap?.();
      }
      this._syncAudioState();
    }

    // Combo decay timer (Combo Stabilizer / Combo Keeper slows decay)
    this.comboTimer = Math.max(0, this.comboTimer || 0);
    if (this.player) {
      this.player._comboDanger = Boolean(this.combo >= 8 && this.comboTimer > 0 && this.comboTimer <= 1.15);
    }
    if (this._abilitySafeWindowTimer > 0) {
      this._abilitySafeWindowTimer = Math.max(0, this._abilitySafeWindowTimer - worldDt);
    }
    if ((this._nearMissStreakTimer || 0) > 0) {
      this._nearMissStreakTimer = Math.max(0, this._nearMissStreakTimer - worldDt);
      if (this._nearMissStreakTimer <= 0) {
        this._nearMissStreak = 0;
      }
    }
    if ((this.tacticalSpeedBoostTimer || 0) > 0) {
      this.tacticalSpeedBoostTimer = Math.max(0, this.tacticalSpeedBoostTimer - worldDt);
      if (this.tacticalSpeedBoostTimer === 0) {
        this.background?.setFlightSpeed?.(1.0);
        this.onHudSync?.();
      }
    }
    if ((this.tacticalSpeedCooldown || 0) > 0) {
      const prevCdCeil = Math.ceil(this.tacticalSpeedCooldown);
      this.tacticalSpeedCooldown = Math.max(0, this.tacticalSpeedCooldown - worldDt);
      if (Math.ceil(this.tacticalSpeedCooldown) !== prevCdCeil) {
        this.onHudSync?.();
      }
    }
    if ((this._multiKillTimer || 0) > 0) {
      this._multiKillTimer = Math.max(0, this._multiKillTimer - worldDt);
      if (this._multiKillTimer <= 0) {
        this._multiKillCount = 0;
      }
    }
    if (this.combo > 1) {
      this.comboTimer -= worldDt * (this.player.comboDecayMult || 1.0);
      if (this.comboTimer <= 0) {
        const lostCombo = this.combo;
        this.combo = 1;
        this.comboTimer = 0;
        if (lostCombo >= 3 && this.player) {
          this.particles?.spawnPopup?.(this.player.x, this.player.y - 38, 'COMBO RESET', '#94a3b8', 0.9, { priority: 'medium' });
          this.sound?.playEmptyClick?.();
        }
        this._syncAudioState();
      }
    }

    // 2X Double Fire is player-activated from the bottom option for 500 scrap (30s) rather than auto-spawned every 22s.

    // Player update
    const isDrafting = this.state === 'PERK_DRAFT' || Boolean(this.waveChoiceOffer);
    const move = isDrafting ? { moveX: 0, moveY: 0, hasMove: false } : this.input.getMoveVector();
    const aim = isDrafting ? { aimAngle: this.player.angle, fireHeld: false, hasAim: false } : this.input.getAimState(this.player.x, this.player.y);
    const touch = isDrafting ? { hasTouchTarget: false } : this.input.getTouchTarget(this.player.x, this.player.y, w, h, this._touchFooterActive ? 54 : 42);

    if (isDrafting) {
      this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, 0.2);
    }

    if (!isDrafting && this.input.wasBombPressed()) {
      if ((this.player?.nukeCount || 0) <= 0) {
        this.tryInGameBuyBomb('atom');
      } else {
        this.detonateAtomicBomb({ confirmIfEmpty: true });
      }
      if (this.tutorialStep === 3) {
        this.tutorialStep = 4;
        Storage.setTutorialCompleted?.(true);
        this.tutorialCompleted = true;
      }
    }
    if (!isDrafting && this.input.wasTsarPressed()) {
      if ((this.player?.tsarBombaCount || 0) <= 0) {
        this.tryInGameBuyBomb('tsar');
      } else {
        this.detonateTsarBomba();
      }
    }
    if (!isDrafting && this.input.wasWeaponSwitchPressed()) {
      const mode = this.player.toggleWeapon();
      const labels = {
        bullet: 'BULLET VULCAN',
        laser: 'PIERCING LASER',
        shotgun: 'SCATTER SHOTGUN',
        seeker: 'PLASMA SEEKER',
      };
      const colors = {
        bullet: '#ffb703',
        laser: '#00ffe5',
        shotgun: '#ff8822',
        seeker: '#a855f7',
      };
      const label = labels[mode] || 'GUN';
      const col = colors[mode] || '#38f2ff';
      this.weaponSwitchFlashTimer = 0.36;
      this.weaponSwitchColor = col;
      this.sound.playWeaponSwitch?.(mode);
      this.particles.spawnShockwave(this.player.x, this.player.y, col, 48, 2.0);
      this.particles.spawnPopup(this.player.x, this.player.y - 28, label, col, 1.15);
      if (this.onHudSync) this.onHudSync();
    }

    // Record compact last-2.5s tactical replay buffer for Death Screen preview
    if (this.state === 'PLAYING' && this.player) {
      this._replaySampleTimer = (this._replaySampleTimer || 0) - playerDt;
      if (this._replaySampleTimer <= 0) {
        this._replaySampleTimer = 0.1;
        let threatX = this.boss ? this.boss.x : null;
        let threatY = this.boss ? this.boss.y : null;
        if (threatX === null && this.enemies?.length > 0) {
          let bestD = Infinity;
          for (const e of this.enemies) {
            const d = distSq(this.player.x, this.player.y, e.x, e.y);
            if (d < bestD) { bestD = d; threatX = e.x; threatY = e.y; }
          }
        }
        const nearBullets = [];
        for (const pr of this.projectiles.active) {
          if (!pr.isPlayer && pr.life > 0 && distSq(this.player.x, this.player.y, pr.x, pr.y) <= 240 * 240) {
            nearBullets.push([Math.round(pr.x), Math.round(pr.y)]);
            if (nearBullets.length >= 4) break;
          }
        }
        if (!Array.isArray(this.deathReplayFrames)) this.deathReplayFrames = [];
        this.deathReplayFrames.push({
          px: Math.round(this.player.x),
          py: Math.round(this.player.y),
          tx: threatX !== null ? Math.round(threatX) : null,
          ty: threatY !== null ? Math.round(threatY) : null,
          bullets: nearBullets,
        });
        if (this.deathReplayFrames.length > 26) {
          this.deathReplayFrames.shift();
        }
      }
    }

    // Contextual interactive tutorial hints on Wave 1 (auto-hides after movement or 16s so UI stays clean)
    if (this.waveManager.wave === 1) {
      this.wave1Elapsed = (this.wave1Elapsed || 0) + playerDt;
      if (move.hasMove || touch.hasTouchTarget) {
        this.wave1MoveTime = (this.wave1MoveTime || 0) + playerDt;
      }
    }
    if ((this.bossBombHintTimer || 0) > 0) {
      this.bossBombHintTimer = Math.max(0, this.bossBombHintTimer - playerDt);
      this.activeCombatTip =
        this.bossBombHintTimer > 0 && (this.bossBombs?.length > 0 || (this.boss?._bossBombTelegraph || 0) > 0)
          ? '💣 DOOMSDAY BOMB: ATOM/SHOOT TO DEFUSE OR DASH OUT OF BLAST!'
          : null;
    } else {
      this.activeCombatTip = null;
    }

    if (this.input?.lastInputType === 'keyboard' && this.moveGestureHintTimer > 0) {
      this.moveGestureHintTimer = 0;
      this._gestureWaitTimer = 0;
      this.desktopControlsTimer = Math.max(this.desktopControlsTimer || 0, 12.0);
      this.onHudSync?.();
    } else if (this.moveGestureHintTimer > 0) {
      const gestureElapsed = Math.max(0, (this.moveGestureMaxTimer || 6.5) - this.moveGestureHintTimer);
      if ((move.hasMove || touch.hasTouchTarget || (this.shotsFiredThisRun || 0) > 0) && gestureElapsed >= 0.45) {
        this.moveGestureHintTimer = 0;
        this.onHudSync?.();
      } else if ((this.dashUsesThisRun || 0) > 0) {
        this.moveGestureHintTimer = 0;
        this.onHudSync?.();
      } else {
        this.moveGestureHintTimer = Math.max(0, this.moveGestureHintTimer - playerDt);
        if (this.moveGestureHintTimer === 0) {
          this.onHudSync?.();
        }
      }
    }

    // Wave 1 first-time micro-tutorial: sequence Move Guide -> Forced Soft-Gate Dash -> Atom -> Combat
    if (!this.tutorialCompleted && this.waveManager.wave === 1 && !this.dashTutorialDone) {
      if (this.tutorialStep === 0 && (move.hasMove || touch.hasTouchTarget || (this.wave1MoveTime || 0) >= 2.2)) {
        this.tutorialStep = 1;
      }
      if (!this.dashTutorialSpawned && (this.wave1MoveTime || 0) >= 1.5 && (this.wave1Elapsed || 0) >= 4.0) {
        this.moveGestureHintTimer = 0;
        this._gestureWaitTimer = 0;
        this.dashTutorialSpawned = true;
        this.dashTutorialActive = true;
        this.dashReadyFlashTimer = Math.max(this.dashReadyFlashTimer || 0, 1.1);
        const isTouchPopup = this.input?.lastInputType !== 'keyboard' && typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || (this.renderer?.width || 1280) < 768);
        this.particles.spawnShockwave(this.player.x, this.player.y, '#38f2ff', 88, 2.4);
        this.particles.spawnPopup(this.player.x, this.player.y - 46, isTouchPopup ? '⚡ DOUBLE-TAP TO DASH!' : '⚡ HOLD MOVE + [SHIFT] TO DASH!', '#38f2ff', 1.2);
        const lineY = Math.max(70, this.player.y - 175);
        for (let bi = -2; bi <= 2; bi++) {
          const p = this.projectiles.acquire();
          initProjectile(p, {
            x: Math.max(36, Math.min(w - 36, this.player.x + bi * 54)),
            y: lineY,
            vx: 0,
            vy: 86,
            radius: 7,
            damage: 4,
            isPlayer: false,
            isTutorialBolt: true,
            kind: 'plasma',
            threatTier: 'normal',
            color: '#38f2ff',
          });
        }
      }
      if (this.dashTutorialActive) {
        const isTouchDevice = this.input?.lastInputType !== 'keyboard' && typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || (this.renderer?.width || 1280) < 768);
        this.activeTutorialHint = isTouchDevice
          ? 'DRILL 1/2: DOUBLE-TAP TO DASH THROUGH BULLETS (SAFE BUBBLE ACTIVE)'
          : 'DRILL 1/2: HOLD MOVE + [SHIFT] TO DASH THROUGH BULLETS (SAFE BUBBLE)';
      } else if (this.atomTutorialActive) {
        this.atomTutorialTimer = Math.max(0, (this.atomTutorialTimer || 0) - playerDt);
        const isTouchDevice = this.input?.lastInputType !== 'keyboard' && typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || (this.renderer?.width || 1280) < 768);
        this.activeTutorialHint = isTouchDevice
          ? 'DRILL 2/2: TAP ATOM BUTTON TO CLEAR SALVOS (FREE REFILL!)'
          : 'DRILL 2/2: PRESS [SPACE] TO FIRE ATOM BLAST (FREE REFILL!)';
        if (this.atomTutorialTimer <= 0 || (this.atomUsesThisRun || 0) > 0) {
          this.atomTutorialActive = false;
          this.tutorialCompleted = true;
          Storage.setTutorialCompleted?.(true);
        }
      } else {
        this.activeTutorialHint = null;
      }
    } else if (this.atomTutorialActive) {
      this.atomTutorialTimer = Math.max(0, (this.atomTutorialTimer || 0) - playerDt);
      const isTouchDevice = this.input?.lastInputType !== 'keyboard' && typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || (this.renderer?.width || 1280) < 768);
      this.activeTutorialHint = isTouchDevice
        ? 'DRILL 2/2: TAP ATOM BUTTON TO CLEAR SALVOS (FREE REFILL!)'
        : 'DRILL 2/2: PRESS [SPACE] TO FIRE ATOM BLAST (FREE REFILL!)';
      if (this.atomTutorialTimer <= 0 || (this.atomUsesThisRun || 0) > 0 || this.waveManager.wave > 1) {
        this.atomTutorialActive = false;
        this.tutorialCompleted = true;
        Storage.setTutorialCompleted?.(true);
        this.activeTutorialHint = null;
      }
    } else {
      this.activeTutorialHint = null;
    }

    if (
      this._pendingAtomLimitTip &&
      (this.waveManager?.wave || 1) === 1 &&
      !this.dashTutorialActive &&
      !this.atomTutorialActive &&
      this.moveGestureHintTimer <= 0 &&
      (this.dashTutorialDone || (this.wave1Elapsed || 0) >= 11.0)
    ) {
      this._pendingAtomLimitTip = false;
      Storage.markAtomTipSeen?.(true);
      this.showToast?.('⚛ ATOM IS LIMITED (1 CHARGE W1–4) — SAVE FOR BOSS BOMBS!', '#fbbf24', 2.4);
    }

    if (
      this._pendingPortraitHint &&
      !this._pendingAtomLimitTip &&
      (this.wave1Elapsed || 0) >= 14.5 &&
      !this.dashTutorialActive &&
      this.moveGestureHintTimer <= 0
    ) {
      this._pendingPortraitHint = false;
      this.showToast?.('⟳ Portrait mode · Rotate landscape anytime for wider dodge room!', '#38f2ff', 2.8);
    }

    if (this.moveGestureHintTimer <= 0) {
      if ((this.dashUsesThisRun || 0) > 0 && ((this.atomUsesThisRun || 0) > 0 || (this.player?.nukeCount || 0) === 0)) {
        this.desktopControlsTimer = 0;
      } else if ((this.dashUsesThisRun || 0) > 0 || (this.atomUsesThisRun || 0) > 0) {
        this.desktopControlsTimer = Math.min(this.desktopControlsTimer, 1.2);
      }
      if (move.hasMove || this.input.isFireHeld()) {
        this.desktopControlsTimer = Math.max(0, this.desktopControlsTimer - playerDt);
      } else {
        this.desktopControlsTimer = Math.max(0, this.desktopControlsTimer - playerDt * 0.5);
      }
    }

    const worldAim = this.camera ? this.camera.screenToWorld(this.input.mouseX, this.input.mouseY) : { x: this.input.mouseX, y: this.input.mouseY };
    this.player.update(
      playerDt,
      {
        moveX: move.x,
        moveY: move.y,
        hasMove: move.hasMove,
        isTiltActive: move.isTiltActive,
        tiltSensitivity: this.input.tiltSensitivity,
        targetEnemyAngle: this._getTargetEnemyAngle(),
        hasTouchTarget: touch.hasTouchTarget,
        touchTargetX: touch.targetX,
        touchTargetY: touch.targetY,
        hasAim: aim.hasAim,
        aimAngle: aim.aimAngle,
        fireHeld: aim.isFiring || this.input.isFireHeld(),
        dashPressed: this.input.wasDashPressed(),
        useMouseAim: this.input.useMouseAim,
        isFocused: this.input.isFocusHeld?.() || false,
        hasStragglers: Boolean(this.enemies.length > 0 && this.enemies.length <= 3 && this.waveManager._spawnQueue.length === 0),
        combo: this.combo,
        wave: this.waveManager.wave,
        mouseX: worldAim.x,
        mouseY: worldAim.y,
        bottomMargin: this._touchFooterActive ? 54 : 42,
      },
      w,
      h,
      {
        onShoot: (shots) => {
          const firstShot = shots[0];
          if (!firstShot) return;
          const nowShotMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
          const isBurstStart = !this._lastPlayerShotMs || (nowShotMs - this._lastPlayerShotMs) > 220;
          this._lastPlayerShotMs = nowShotMs;
          const shotPan = Math.max(-0.5, Math.min(0.5, ((this.player.x / Math.max(1, w)) - 0.5) * 0.75));
          if (firstShot.kind === 'laser') {
            if (this.sound.playRailShot) {
              this.sound.playRailShot(this.player.overdriveTier, { pan: shotPan });
            } else {
              this.sound.playLaser(this.player.overdriveTier, { isFirstShot: isBurstStart, pan: shotPan });
            }
          } else if (firstShot.kind === 'shotgun') {
            this.sound.playShotgun?.(this.player.overdriveTier, { pan: shotPan });
          } else if (firstShot.kind === 'seeker') {
            if (this.sound.playSeekerShot) {
              this.sound.playSeekerShot(this.player.overdriveTier, { pan: shotPan });
            } else {
              this.sound.playLaser(this.player.overdriveTier, { isFirstShot: isBurstStart, pan: shotPan });
            }
          } else {
            this.sound.playMachineGun(this.player.overdriveTier, { isFirstShot: isBurstStart, pan: shotPan });
          }

          this._playerShotCounter = (this._playerShotCounter || 0) + 1;
          this.shotsFiredThisRun = (this.shotsFiredThisRun || 0) + shots.length;
          const hasGatlingNova = Boolean(this.activeSynergies?.has('GATLING_NOVA')) && this._playerShotCounter % 5 === 0;
          const hasOverclockBarrage = Boolean(this.activeSynergies?.has('OVERCLOCK_BARRAGE')) && this._playerShotCounter % 10 === 0;
          if (hasOverclockBarrage) {
            const mp = this.projectiles.acquire();
            initProjectile(mp, {
              x: firstShot.x,
              y: firstShot.y,
              vx: Math.cos(this.player.angle) * 520,
              vy: Math.sin(this.player.angle) * 520,
              angle: this.player.angle,
              damage: Math.round((firstShot.damage || 16) * 1.45),
              isPlayer: true,
              kind: 'seeker',
              color: '#facc15',
              pierce: 0,
              isCrit: true,
            });
          }
          for (const s of shots) {
            const p = this.projectiles.acquire();
            let bulletColor;
            if (hasGatlingNova) {
              bulletColor = '#fb923c';
            } else if (s.color) {
              bulletColor = s.color;
            } else if (s.kind === 'laser') {
              bulletColor = this.player.overdriveTier >= 2 ? '#ff3df2' : '#00ffe5';
            } else if (s.kind === 'shotgun') {
              bulletColor = '#ff8822';
            } else if (s.kind === 'seeker') {
              bulletColor = '#a855f7';
            } else {
              bulletColor =
                this.player.doubleFireTimer > 0
                  ? '#ffe638'
                  : this.player.overdriveTier >= 2
                    ? '#ff9f1c'
                    : '#ffb703';
            }

            initProjectile(p, {
              x: s.x,
              y: s.y,
              vx: s.vx,
              vy: s.vy,
              angle: s.angle,
              damage: hasGatlingNova ? Math.round((s.damage || 14) * 1.65) : s.damage,
              isPlayer: true,
              kind: s.kind,
              weaponId: this.player.hangarWeapon || s.kind || 'standard',
              color: bulletColor,
              pierce: s.pierce || 0,
              isCrit: Boolean(s.isCrit || hasGatlingNova),
            });

            this.particles.spawnMuzzleFlash(s.x, s.y, s.angle, s.kind || 'bullet', bulletColor);
          }
        },
        onDash: () => {
          this.sound.playDash();
          this.triggerHaptic(16);
          this.createSpeedLines(0.25);
          this.flashScreen('#00E5FF', 0.08, 0.22);
          this.dashBulletTimeTimer = 0.35;
          this.chromaticTimer = Math.max(this.chromaticTimer || 0, 0.28);
          this.particles.spawnShockwave(
            this.player.x,
            this.player.y,
            '#00E5FF',
            90,
            3.0
          );
          this.particles.spawnDashSlashSparks?.(this.player.x, this.player.y, this.player.dashDirX || 0, this.player.dashDirY || -1);
          this.particles.spawnSparks(this.player.x, this.player.y, '#7DF9FF', 8, 220, 2.2);
          this.renderer.addShake(
            -this.player.dashDirX,
            -this.player.dashDirY,
            6.0
          );
          this.dashUsesThisRun = (this.dashUsesThisRun || 0) + 1;
          this.totalDashesAttempted = (this.totalDashesAttempted || 0) + 1;
          if ((this.player.dashCharges || 0) <= 0) {
            this.dashEmptyFlashTimer = 0.5;
          }

          // Thermal Vent Nova: Dashing at >=70% weapon heat vents all heat into a scorching blast!
          if ((this.player.weaponHeat || 0) >= 70) {
            this.player.weaponHeat = 0;
            this.player.isOverheated = false;
            this.particles.spawnShockwave(this.player.x, this.player.y, '#fb923c', 155, 3.2);
            this.particles.spawnSparks(this.player.x, this.player.y, '#fde047', 12, 260, 2.0);
            this.particles.spawnPopup(this.player.x, this.player.y - 68, '🔥 THERMAL VENT NOVA!', '#fb923c', 1.3);
            this.sound.playArcadeStinger?.('weapon_max');
            const ventDmg = Math.round(55 * (this.player.powerMultiplier || 1));
            for (let vi = this.enemies.length - 1; vi >= 0; vi--) {
              const vFoe = this.enemies[vi];
              if (!vFoe) continue;
              if (distSq(this.player.x, this.player.y, vFoe.x, vFoe.y) <= (155 + (vFoe.radius || 14)) ** 2) {
                const vRes = vFoe.takeDamage(ventDmg);
                if (vRes.killed || vRes === true) {
                  this._handleEnemyKilled(vi, true);
                }
              }
            }
          }

          // Timed Skill Dash: reward dashing right before a projectile/charger connects
          const px = this.player.x;
          const py = this.player.y;
          let timedThreatClose = false;
          for (const proj of this.projectiles.active) {
            if (!proj.isPlayer && proj.life > 0 && distSq(px, py, proj.x, proj.y) <= 58 * 58) {
              timedThreatClose = true;
              break;
            }
          }
          if (!timedThreatClose) {
            for (const fo of this.enemies) {
              if (distSq(px, py, fo.x, fo.y) <= (fo.radius + 42) ** 2) {
                timedThreatClose = true;
                break;
              }
            }
          }
          if (timedThreatClose) {
            this.player.triggerPerfectDodge?.();
            this.perfectDodgesThisRun = (this.perfectDodgesThisRun || 0) + 1;
            const bonus = 150 * (this.combo || 1);
            this.score += bonus;
            this.perfectDodgeSlowMoTimer = 0;
            this._triggerSlowMo('perfectDodgeSlowMoTimer', 0.14);
            this.flashScreen('#e0f7ff', 0.08, 0.24);
            this.comboTimer = Math.min(this.comboMaxTime || 4.0, (this.comboTimer || 0) + 0.65);
            this.comboPopScaleTimer = 0.24;
            this.triggerHaptic(12);
            this.particles.spawnPopup(px, py - 38, `⚡ PERFECT DODGE +${bonus}`, '#38f2ff', 1.15);
            const grazePan = Math.max(-0.6, Math.min(0.6, (p.x / Math.max(1, this.renderer?.width || 640) - 0.5) * 1.2));
            this.sound.playGraze?.(grazePan);
            // Asphalt-style near-miss micro-punch: light camera kick, brief chromatic rim & light haptic tick
            this.chromaticTimer = Math.max(this.chromaticTimer || 0, 0.14);
            this.renderer?.addTrauma?.(0.11);
            this.triggerHaptic?.(10);
            this.addStylePoints?.(6);
          }

          if (this.activeSynergies?.has('PHASE_WAKE')) {
            if (!this.plasmaWakes) this.plasmaWakes = [];
            if (this.plasmaWakes.length < 8) {
              this.plasmaWakes.push({ x: this.player.x, y: this.player.y, timer: 0.65, damage: 70 });
            }
          }
          if (this.tutorialStep === 2) this.tutorialStep = 3;
          if (this.dashTutorialActive && !this.dashTutorialDone) {
            this.dashTutorialDone = true;
            this.dashTutorialActive = false;
            this.tutorialCompleted = true;
            Storage.setTutorialCompleted?.(true);
            this.activeTutorialHint = null;
            this.particles.spawnPopup(this.player.x, this.player.y - 54, '⚡ PHASE DASH MASTERED!', '#38f2ff', 1.25);
            this.sound.playComboChime?.(4);
            if ((this.player?.nukeCount || 0) > 0 && (this.atomUsesThisRun || 0) === 0 && (Storage.getCareerStats?.()?.totalRuns || 0) === 0) {
              this.atomTutorialActive = true;
              this.atomTutorialTimer = 8.0;
            }
          }
        },
        onDashRecharged: () => {
          this.sound.playDashRecharge?.();
          this.onCombatEvent({ type: 'ability_ready' });
          this.dashReadyFlashTimer = 0.45;
          this.triggerHaptic(12);
          if (!this._tipFirstDashShown && (this.waveManager?.wave || 1) <= 3 && !this.isTestFlight) {
            this._tipFirstDashShown = true;
            const isTouch = this.renderer?._isTouchPlatform?.() && !this.input?.keyboardSessionDetected;
            this.showToast?.(
              isTouch
                ? '⚡ DASH CHARGED — Double-tap anywhere to blink through enemy fire!'
                : '⚡ DASH CHARGED — Double-tap or [Shift] to blink through enemy fire!',
              '#38f2ff',
              2.3,
              { queueIfBusy: true }
            );
          }
          this.onHudSync?.();
        },
        onMultiFireWarnTick: () => {
          this.sound?.playScoreTick?.(0);
        },
        onMultiFireExpire: () => {
          this.sound?.playPrioritySfx?.(() => this.sound?.playArcadeStinger?.('multi_fire_expire'), { priority: 1 });
          const cost = this.getMultiFireRebuyCost?.(this.waveManager?.wave || 1) || 500;
          this.showToast?.(`2X EXPIRED — TAP 2X (⬡${cost}) TO REBUY`, '#ff9f1c', 1.9, { urgent: true });
          this.onHudSync?.();
        },
        onAtomRecharged: () => {
          if (!this._tipFirstAtomShown && (this.player?.nukeCount || 0) > 0 && !this.isTestFlight) {
            this._tipFirstAtomShown = true;
            const isTouch = this.renderer?._isTouchPlatform?.() && !this.input?.keyboardSessionDetected;
            this.showToast?.(
              isTouch
                ? '⚛ ATOM READY — Hold for Boss Bombs or tap ATOM button to clear salvos!'
                : '⚛ ATOM READY — Hold for Boss Bombs or press [Space]/ATOM to clear salvos!',
              '#a855f7',
              2.4,
              { queueIfBusy: true }
            );
          }
          this.onHudSync?.();
        },
        onAtomCooldownReady: () => {
          if ((this.player.nukeCount || 0) > 0) {
            this.sound.playAtomReady?.();
            this.sound.playAbilityReady?.('atom');
            this.atomReadyFlashTimer = 0.55;
            if ((this._atomReadyCalloutCount || 0) < 2 && !this.isTestFlight) {
              this._atomReadyCalloutCount = (this._atomReadyCalloutCount || 0) + 1;
              this.showArcadeCallout?.('⚛ ATOM READY', '#a855f7', 'PRESS [SPACE] OR TAP ATOM BUTTON', 1.45);
            }
          }
          this.onHudSync?.();
        },
        onAtomShieldExpire: (pl) => {
          const pulseR = 125;
          this.particles.spawnShockwave(pl.x, pl.y, '#00E5FF', pulseR, 2.5);
          this.particles.spawnSparks(pl.x, pl.y, '#ffd700', 10, 210, 1.9);
          this.sound.playShieldDeflect?.();
          for (const p of this.projectiles.active) {
            if (!p.isPlayer && p.life > 0 && distSq(pl.x, pl.y, p.x, p.y) <= pulseR * pulseR) {
              p.life = 0;
            }
          }
          const pulseDmg = Math.round(45 * (pl.powerMultiplier || 1) * (pl.getBossPowerScale?.() || 1));
          for (let i = this.enemies.length - 1; i >= 0; i--) {
            const foe = this.enemies[i];
            if (!foe) continue;
            if (distSq(pl.x, pl.y, foe.x, foe.y) <= (pulseR + (foe.radius || 14)) ** 2) {
              const res = foe.takeDamage(pulseDmg);
              if (res.killed || (typeof res === 'boolean' && res)) {
                this._handleEnemyKilled(i, true);
              }
            }
          }
        },
        onAfterimage: (pl) => {
          this.particles.spawnAfterimage(pl.x, pl.y, pl.angle, pl.ascensionUnlocked ? '#ffd700' : '#38f2ff');
          if (pl.hangarDash === 'afterimage') {
            for (let i = this.enemies.length - 1; i >= 0; i--) {
              const e = this.enemies[i];
              if (!e) continue;
              if (distSq(pl.x, pl.y, e.x, e.y) <= (e.radius + 42) ** 2) {
                const res = e.takeDamage(12);
                this.particles.spawnSparks(e.x, e.y, '#bf5fff', 4, 140, 1.3);
                if (res.killed || (typeof res === 'boolean' && res)) {
                  this._handleEnemyKilled(i, true);
                }
              }
            }
          }
        },
        onPhaseBlade: (pl) => {
          if (!this.phaseBlades) this.phaseBlades = [];
          if (this.phaseBlades.length >= 10) this.phaseBlades.shift();
          this.phaseBlades.push({
            x: pl.x,
            y: pl.y,
            angle: Math.atan2(pl.dashDirY || -1, pl.dashDirX || 0),
            radius: 38,
            damage: Math.round(72 * (pl.powerMultiplier || 1) * (pl.getBossPowerScale?.() || 1)),
            timer: 0.42,
            maxTimer: 0.42,
            hitSet: new Set(),
          });
        },
        onOverchargeBlast: (shot) => {
          if (!shot) return;
          const p = this.projectiles.acquire();
          initProjectile(p, {
            ...shot,
            maxLife: 1.8,
            isPlayer: true,
          });
          this.particles.spawnShockwave(shot.x, shot.y, '#ffd700', 44, 2.2);
          this.particles.spawnSparks(shot.x, shot.y, '#ffd700', 8, 220, 1.8);
          this.sound.playRailShot?.(2);
          this.renderer.addShake(-Math.cos(shot.angle), -Math.sin(shot.angle), 4.2);
        },
        onDroneShoot: (droneCount, orbitAngle) => {
          const targetAngle = this._getTargetEnemyAngle();
          const tesla = Boolean(this.activeSynergies?.has('TESLA_ESCORT'));
          const droneSpeed = Math.round(620 * (tesla ? 1.35 : 1.2));
          const waveScale = this.player.getWavePowerScale?.() || 1;
          for (let d = 0; d < droneCount; d++) {
            const a = orbitAngle + d * Math.PI;
            const dx = this.player.x + Math.cos(a) * 30;
            const dy = this.player.y + Math.sin(a) * 30;
            const p = this.projectiles.acquire();
            initProjectile(p, {
              x: dx,
              y: dy,
              vx: Math.cos(targetAngle) * droneSpeed,
              vy: Math.sin(targetAngle) * droneSpeed,
              angle: targetAngle,
              speed: droneSpeed,
              damage: Math.round(9 * (tesla ? 1.35 : 1) * (this.player.powerMultiplier || 1) * waveScale * (this.player.getBossPowerScale?.() || 1)),
              radius: tesla ? 4.8 : 3.8,
              maxLife: 1.6,
              isPlayer: true,
              color: tesla ? '#a855f7' : '#38f2ff',
              kind: 'bullet',
              pierce: tesla ? 1 : 0,
            });
          }
        },
        onMicroMissiles: (missiles) => {
          this.sound.playMicroMissile?.();
          for (const m of missiles) {
            const p = this.projectiles.acquire();
            initProjectile(p, {
              x: m.x,
              y: m.y,
              vx: m.vx,
              vy: m.vy,
              angle: m.angle,
              speed: m.speed,
              damage: m.damage,
              radius: 4.5,
              maxLife: 3.2,
              isPlayer: true,
              color: '#38bdf8',
              kind: 'missile',
            });
          }
        },
        onMissile: (missiles) => {
          this.sound.playMissileLaunch();
          for (const m of missiles) {
            const p = this.projectiles.acquire();
            initProjectile(p, {
              x: m.x,
              y: m.y,
              vx: m.vx,
              vy: m.vy,
              angle: m.angle,
              speed: m.speed,
              damage: m.damage,
              radius: 6.5,
              maxLife: 3.4,
              isPlayer: true,
              color: '#ff7b29',
              kind: 'missile',
            });
          }
        },
      }
    );

    if ((this.player.thrustIntensity || 0) > 0.08) {
      const a = this.player.angle || -Math.PI / 2;
      this.particles.thruster?.(
        this.player.x - Math.cos(a) * 14,
        this.player.y - Math.sin(a) * 14,
        a,
        1 + (this.player.thrustIntensity || 0) * 0.5
      );
    }

    // Roguelite Perk: Dash EMP Nova Discharge
    if (this.player.empTriggered) {
      this.player.empTriggered = false;
      this.particles.spawnShockwave(this.player.x, this.player.y, '#38f2ff', 130, 2.4);
      this.sound.playShieldDeflect?.();
      this.renderer.addShake(0, 1, 3.5);
      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const e = this.enemies[i];
        if (!e) continue;
        if (distSq(this.player.x, this.player.y, e.x, e.y) <= 140 ** 2) {
          const res = e.takeDamage(40, Math.atan2(e.y - this.player.y, e.x - this.player.x));
          this.particles.spawnSparks(e.x, e.y, '#38f2ff', 8, 220, 2.2);
          if (res.killed || (typeof res === 'boolean' && res)) {
            this._handleEnemyKilled(i);
          }
        }
      }
    }

    // Low-health urgent warning alarm / cardiac heartbeat pulse + subtle shake + music muffle (<=25% HP)
    const hpRatio = this.player.hp > 0 ? this.player.hp / (this.player.maxHp || 100) : 0;
    const isLowHp = hpRatio > 0 && hpRatio <= 0.25;
    if (isLowHp !== Boolean(this._lastMusicLowHp)) {
      this._syncAudioState();
    }
    if (
      isLowHp &&
      Storage.getHeartbeatAudioEnabled?.() !== false &&
      !Storage.getReducedMotion?.()
    ) {
      this.lowHpAlarmTimer -= playerDt;
      if (this.lowHpAlarmTimer <= 0) {
        const isCritical = hpRatio <= 0.10;
        this.lowHpAlarmTimer = isCritical ? 0.50 : 0.72;
        this.sound.playHeartbeat?.(isCritical ? 1.5 : 1.0);
        this.renderer.addShake(0, 1, isCritical ? 2.8 : 2.0);
      }
    } else {
      this.lowHpAlarmTimer = 0;
    }

    // Update Nuclear Missile Rocket Flight & Exhaust Trail (0.00 - 0.38s)
    if (this.nuclearMissile) {
      const m = this.nuclearMissile;
      m.age += dt;
      const dur = Math.max(0.05, m.duration || 0.38);
      const prog = Math.min(1, m.age / dur);
      const eased = prog * prog * 0.45 + prog * 0.55;
      const startX = typeof m.startX === 'number' ? m.startX : m.x;
      const targetX = typeof m.targetX === 'number' ? m.targetX : startX;
      const startY = typeof m.startY === 'number' ? m.startY : m.y;
      const targetY = typeof m.targetY === 'number' ? m.targetY : startY - 180;
      m.x = startX + (targetX - startX) * eased;
      m.y = startY + (targetY - startY) * eased;
      m.vy = -(Math.abs(startY - targetY) / dur) * (0.55 + 0.9 * prog);
      if (!Array.isArray(m.trail)) m.trail = [];
      m.trail.push({ x: m.x + (Math.random() - 0.5) * 3, y: m.y + 20, age: 0 });
      if (m.trail.length > 10) m.trail.shift();
      for (const tr of m.trail) tr.age += dt;
      if (m._nextSparkAt === undefined) m._nextSparkAt = 0.05;
      if (m.age >= m._nextSparkAt) {
        m._nextSparkAt += 0.08;
        this._spawnAtomBudgetParticles(m.x, m.y + 22, '#ff9f1c', 1, 150, 2.3);
      }

      if (m.age >= dur) {
        const bx = m.x;
        const by = m.y;
        this.nuclearMissile = null;
        this._triggerAtomicBomb(bx, by);
      }
    }

    if (this.nukeFlashTimer > 0) {
      this.nukeFlashTimer = Math.max(0, this.nukeFlashTimer - dt);
    }
    if (this.mushroomBlast) {
      const mb = this.mushroomBlast;
      mb.age += dt;
      mb.simAge += worldDt;
      // Shockwave active 0.04s - 0.45s post-ignition (easeOutCubic, maxScale 1.75)
      if (mb.age >= 0.04) {
        const swProg = Math.min(1, (mb.age - 0.04) / 0.41);
        const eased = 1 - Math.pow(1 - swProg, 3);
        mb.waveRadius = 18 + (mb.maxWaveRadius - 18) * eased;
        this._updateMushroomBlastWave();
      }
      if (mb.age >= mb.duration) {
        this.mushroomBlast = null;
        this.nuclearMissile = null;
        this.player.atomShieldActive = false;
        const shieldRem = Math.max(0.45, (this.player.atomShieldDuration || 1.65) - mb.duration);
        this.player.atomShieldTimer = Math.max(this.player.atomShieldTimer || 0, shieldRem);
        this.salvageVacuumTimer = Math.max(this.salvageVacuumTimer || 0, 1.25);
        const aKills = this._currentAtomKills || 0;
        if (aKills >= 4) {
          const clearBonus = aKills * 120 * Math.max(1, this.combo || 1);
          this.score += clearBonus;
          this.player.weaponHeat = 0;
          this.player.isOverheated = false;
          this.player.refundDashCooldown?.(1.5);
          this.particles.spawnPopup(
            this.player.x,
            this.player.y - 46,
            `⚛ x${aKills} ATOM CLEAR! +${clearBonus.toLocaleString('en-IN')}`,
            '#ffd700',
            1.55
          );
          if (aKills >= 6) {
            const cdRefund = Math.min(2.5, aKills * 0.25);
            if ((this.player.atomCooldown || 0) > 0) {
              this.player.atomCooldown = Math.max(0.5, this.player.atomCooldown - cdRefund);
            }
            this.player.atomRegenTimer = (this.player.atomRegenTimer || 0) + Math.min(6, aKills * 0.45);
            this.particles.spawnPopup(this.player.x, this.player.y - 68, '⚛ COOLDOWN REFUNDED', '#00E5FF', 1.15);
          }
        } else if (aKills >= 1) {
          this.particles.spawnPopup(this.player.x, this.player.y - 40, `⚛ ATOM: ${aKills} CLEARED`, '#00E5FF', 1.15);
        }
      }
    }
    if (this.atomChainBlasts && this.atomChainBlasts.length > 0) {
      for (let i = this.atomChainBlasts.length - 1; i >= 0; i--) {
        this.atomChainBlasts[i].age += dt;
        if (this.atomChainBlasts[i].age >= this.atomChainBlasts[i].maxAge) {
          this.atomChainBlasts.splice(i, 1);
        }
      }
    }

    // Lingering Atom Residual Energy Field (~0.95s+ post-detonation hazard slowing & burning enemies)
    if (this.atomResidualField) {
      const af = this.atomResidualField;
      af.timer -= dt;
      af.tickTimer = (af.tickTimer || 0) - dt;
      const rSq = af.radius * af.radius;
      // Visible tactical slow zone pull/dampening while residual field persists
      for (let i = 0; i < this.enemies.length; i++) {
        const e = this.enemies[i];
        if (!e || distSq(e.x, e.y, af.x, af.y) > rSq) continue;
        e.x -= (e.vx || 0) * dt * 0.24;
        e.y -= (e.vy || 0) * dt * 0.24;
      }
      if (af.tickTimer <= 0) {
        af.tickTimer = 0.2;
        for (let i = this.enemies.length - 1; i >= 0; i--) {
          const e = this.enemies[i];
          if (!e || e.isElite || distSq(e.x, e.y, af.x, af.y) > rSq) continue;
          const res = e.takeDamage?.(24);
          this.particles.spawnSparks(e.x, e.y, af.color || '#38f2ff', 4, 140, 2.0);
          if (res?.killed || res === true) {
            this._handleEnemyKilled(i, false, { compactVfx: true });
          }
        }
      }
      if (af.timer <= 0) {
        this.atomResidualField = null;
      }
    }

    // Update Tsar Bomba Cinematic Sequence & 10-Second Seismic Vibration
    if (this.tsarWakeFlash > 0) {
      this.tsarWakeFlash = Math.max(0, this.tsarWakeFlash - dt);
    }
    if (this.tsarVibrationTimer > 0) {
      this.tsarVibrationTimer = Math.max(0, this.tsarVibrationTimer - dt);
      const vibFrac = Math.min(1, this.tsarVibrationTimer / 10.0);
      const vibAmp = 8 + 26 * vibFrac;
      this.renderer.addShake(
        Math.cos(this.tsarVibrationTimer * 39) * vibAmp,
        Math.sin(this.tsarVibrationTimer * 51) * vibAmp,
        vibAmp
      );
      this.camera?.addShake?.(0.16 * vibFrac + 0.04);
    }
    if (this.tsarBomba) {
      this._updateTsarBomba(dt, worldDt, w, h);
    }

    // Wave Director (paused cleanly during Tsar Bomba & Boss Doomsday Bomb clarity window)
    if (this.isTestFlight) {
      this.player.hp = Math.max(Math.ceil((this.player.maxHp || 100) * 0.5), this.player.hp);
      if (!this.nuclearMissile && !this.mushroomBlast) {
        if ((this.player.nukeCount || 0) < 2) this.player.nukeCount = 2;
        if ((this.player.atomCooldown || 0) > 0.6) this.player.atomCooldown = 0.6;
      }
      if (!this.tsarBomba && (this.player.tsarBombaCount || 0) < 1) {
        this.player.tsarBombaCount = 1;
      }
      if (this.enemies.length === 0 && this.spawnPortals.length === 0) {
        this._spawnTestFlightTargets(w, h);
      }
    }
    if (!this.isTestFlight && !this.tsarBomba && !this.isBossBombActive()) {
      this._updateHudCompactState(dt);
      this.timeSinceLastDamage = (this.timeSinceLastDamage || 0) + dt;
      if (this.player) {
        const hpFracClutch = (this.player.hp || 0) / Math.max(1, this.player.maxHp || 100);
        this.player.isClutchActive = hpFracClutch > 0 && hpFracClutch <= 0.30;
      }
      if (!this.isPracticeMode && this.enemies.length > 0 && (this.waveManager?.wave || 1) >= 2 && (this.bossArrivalTimer || 0) <= 0) {
        this._corruptedBountyTimer = (this._corruptedBountyTimer || 0) + dt;
        if (this._corruptedBountyTimer >= 15.0) {
          this._corruptedBountyTimer = 0;
          Storage.addScrap?.(500);
          this.bonusScrapEarned = (this.bonusScrapEarned || 0) + 500;
          this.sound?.playPowerUp?.(4);
          this.particles?.spawnShockwave?.(this.player.x, this.player.y, '#42ff9e', 110, 2.8);
          this.particles?.spawnPopup?.(this.player.x, this.player.y - 42, '✦ NO-HIT BOUNTY +500 ⬡!', '#42ff9e', 1.3);
        }
      }
      if (!Array.isArray(this._recentDamageEvents)) this._recentDamageEvents = [];
      const nowSec = this.runSurvivalSeconds || 0;
      while (this._recentDamageEvents.length > 0 && nowSec - this._recentDamageEvents[0].t > 10) {
        this._recentDamageEvents.shift();
      }
      this._adaptiveSampleTimer = (this._adaptiveSampleTimer || 0) - dt;
      if (this._adaptiveSampleTimer <= 0) {
        this._adaptiveSampleTimer = 0.6;
        let recentDmg10s = 0;
        for (const ev of this._recentDamageEvents) recentDmg10s += ev.amount || 0;
        const dashTries = Math.max(1, this.totalDashesAttempted || (this.perfectDodgeCount || 0) + 1);
        const dashRate = Math.max(0, Math.min(1, (this.perfectDodgeCount || 0) / dashTries));
        const recentAtomEff = Array.isArray(this._recentAtomCasts) && this._recentAtomCasts.length > 0
          ? this._recentAtomCasts.reduce((a, b) => a + b, 0) / this._recentAtomCasts.length
          : (this.waveManager.directorEval?.atomEfficiency ?? 1.0);
        const shotsFiredNow = Math.max(1, this.shotsFiredThisRun || 1);
        const accNow = Math.max(0, Math.min(1, (this.shotsHitThisRun || 0) / shotsFiredNow));
        this.waveManager.updateAdaptiveMetrics?.({
          healthRatio: (this.player.hp || 0) / Math.max(1, this.player.maxHp || 100),
          recentDamageTaken: recentDmg10s,
          dashSuccessRate: dashRate,
          atomEfficiency: recentAtomEff,
          timeSinceLastHurt: this.timeSinceLastDamage,
          modeId: this.gameMode || 'standard',
          combo: this.combo || 1,
          accuracy: accNow,
        }, 0.6);
      }

      this.waveManager.playerPowerFactor = Math.max(1.0, Math.min(1.18, this.player.powerMultiplier || 1.0));
      this.waveManager.setLiveCombatMetrics?.({
        hpRatio: (this.player.hp || 0) / Math.max(1, this.player.maxHp || 100),
        atomCount: this.player.nukeCount || 0,
        combo: this.combo || 1,
      });
      if (
        this.waveManager.specialtyObjective?.kind === 'courier_sprint' &&
        !this.waveManager.specialtyObjective.triggered &&
        this.waveManager.waveTimer >= 2.2 &&
        !this.goldenCourier &&
        !this.boss
      ) {
        this.waveManager.specialtyObjective.triggered = true;
        this.spawnGoldenCourier(w, h);
      } else if (
        this.waveManager.specialtyObjective?.kind === 'harvest_surge' &&
        !this.waveManager.specialtyObjective.triggered &&
        this.waveManager.waveTimer >= 1.8 &&
        !this.boss
      ) {
        this.waveManager.specialtyObjective.triggered = true;
        if (!this.goldenCourier) {
          this.spawnGoldenCourier(w, h);
        }
        for (let m = 0; m < 3; m++) {
          const fromLeft = m % 2 === 0;
          const my = Math.max(80, Math.min(h - 140, 110 + m * ((h - 240) / 2)));
          this.envHazards.push({
            kind: 'crystal_meteor',
            x: fromLeft ? -28 : w + 28,
            y: my,
            vx: (fromLeft ? 1 : -1) * (175 + m * 22),
            vy: (m - 1) * 18,
            radius: 26,
            hp: Math.round(36 + (this.waveManager.wave || 1) * 5),
            maxHp: Math.round(36 + (this.waveManager.wave || 1) * 5),
            warnTimer: 1.0 + m * 0.25,
            maxWarn: 1.0 + m * 0.25,
            life: 6.4,
            damage: 14,
            angle: 0,
            color: '#42ff9e',
          });
        }
        this.triggerWingmanComms?.('HARVEST SURGE — SHATTER CRYSTAL METEORS & COURIER!', '#42ff9e', false, 2.4);
      }
      const hadClearedBanner = Boolean(this.waveManager.waveClearedData);
      if (!this.challengingStage?.active) {
        this.waveManager.update(
        worldDt,
        this.enemies.length + this.spawnPortals.length,
        Boolean(this.boss),
        (entry) => this._spawnWaveEntry(entry, w, h),
        (nextWave, healBonus = 0) => {
          if (healBonus > 0) {
            this.player.heal(healBonus);
          }
          const hadWaveDamage = Boolean(this.damageTakenThisWave);
          const waveDmgAmount = Math.round(this.waveDamageTakenAmount || 0);
          const atomsUsedThisWave = this.player.atomWaveUsed || 0;
          const atomsAvailableAtStart = this.waveStartAtomCount || 1;
          const atomsRemaining = this.player.nukeCount || 0;
          const bossBombsNeutralized = this.waveBossBombsNeutralized || 0;
          const bossBombsMissed = this.waveBossBombsMissed || 0;
          if (!hadWaveDamage) {
            this.perfectWavesThisRun = (this.perfectWavesThisRun || 0) + 1;
            this.particles.spawnPopup(this.player.x, this.player.y - 56, '★ PERFECT WAVE (+40 SCRAP) ★', '#38f2ff', 1.25);
          }
          this.damageTakenThisWave = false;
          this.waveDamageTakenAmount = 0;
          this.waveBossBombsNeutralized = 0;
          this.waveBossBombsMissed = 0;
          this.waveManager.onWaveCompleted?.({
            wave: this.waveManager.wave || 1,
            healthRatio: (this.player.hp || 0) / Math.max(1, this.player.maxHp || 100),
            damageTaken: waveDmgAmount,
            clearTime: this.waveManager.waveTimer || 0,
          });
          this.waveEnemySpeedMult = this.overchargeNextWave ? 1.15 : 1.0;
          this.overchargeNextWave = false;
          if (this.player.weaponOverclockWaves > 0) {
            this.player.weaponOverclockWaves -= 1;
            if (this.player.weaponOverclockWaves === 0 && this.player.weaponOverclockBonus > 0) {
              this.player.powerMultiplier = Math.max(1.0, Math.round((this.player.powerMultiplier - this.player.weaponOverclockBonus) * 100) / 100);
              this.player.weaponOverclockBonus = 0;
            }
          }
          const clearedActIdx = Math.max(1, Math.min(5, Math.ceil((this.waveManager?.wave || 1) / 10)));
          this.sound.playWaveCleared?.(clearedActIdx);
          // Assign a random perk + open non-blocking 3-card between-wave decision banner
          const scoreThisWave = Math.max(0, this.score - (this.waveStartScore || 0));
          const comboPeak = this.waveComboPeak || this.combo || 1;
          this.waveStartScore = this.score;
          this.waveComboPeak = 1;
          const clearedWaveEarly = Math.max(1, (nextWave || 2) - 1);
          const careerRunsEarly = Storage.getCareerStats?.()?.totalRuns || 0;
          if (!this.isTestFlight && !this.isPracticeMode && clearedWaveEarly === 1) {
            this.onFirstSectorCleared?.();
          }
          if (!this.isTestFlight && !this.isPracticeMode && clearedWaveEarly <= 3 && careerRunsEarly < 4) {
            const waveSalvageBonus = clearedWaveEarly === 1 ? 160 : clearedWaveEarly === 2 ? 220 : 280;
            this.bonusScrapEarned = (this.bonusScrapEarned || 0) + waveSalvageBonus;
            this.particles.spawnPopup(this.player.x, this.player.y - 38, `+⬡${waveSalvageBonus} STARTER SALVAGE`, '#fbbf24', 1.15);
          }
          if (this.gameMode === 'survival' && nextWave > 1 && (nextWave - 1) % 5 === 0) {
            const endBonus = 50 * Math.max(1, Math.floor((nextWave - 1) / 5));
            this.bonusScrapEarned = (this.bonusScrapEarned || 0) + endBonus;
            Storage.addScrap?.(endBonus);
            this.showToast?.(`⏱ ENDURANCE W${nextWave - 1}: +⬡ ${endBonus} SURVIVAL SCRAP!`, '#fb923c', 2.5);
          }
          if (nextWave >= 15) {
            // Relative shield capacity & hull stabilization boost for late-game waves (15+, 25+)
            this.player.maxHp = Math.min(200, (this.player.maxHp || 100) + 4);
            if (this.gameMode !== 'survival') this.player.heal(10);
          }
          if (this.gameMode === 'campaign' && this.waveManager.currentLevelConfig) {
            const clearedCfg = this.waveManager.currentLevelConfig;
            if (this.isPracticeMode) {
              this.particles.spawnPopup(this.player.x, this.player.y - 64, `🎯 PRACTICE L${clearedCfg.id} CLEARED`, '#38f2ff', 1.25);
              if (clearedCfg.id < 50) {
                const prog = Storage.getCampaignProgress?.() || { highestUnlockedLevel: 1 };
                const practiceMax = Math.min(50, Math.max(1, prog.highestUnlockedLevel || 1) + 10);
                this.campaignPracticeLevel = Math.min(practiceMax, nextWave);
                this.campaignLevel = this.campaignPracticeLevel;
              }
            } else {
              const rew = RewardSystem.claimLevelRewards(clearedCfg, {
                noDamage: !hadWaveDamage,
                maxCombo: this.maxCombo || 1,
              });
              this.lastMissionReport = Storage.recordMissionReport?.({
                level: clearedCfg.id,
                score: scoreThisWave,
                stars: rew.starsEarned,
                credits: rew.credits,
                kills: this.waveManager.currentWaveKills || 0,
                firstClear: rew.isFirstClear,
                medals: {
                  clear: true,
                  noDamage: !hadWaveDamage && (waveDmgAmount || 0) === 0,
                  fastClear: (this.waveManager?.waveTimer || 999) <= 45,
                  bombCounter: (bossBombsNeutralized || 0) > 0,
                },
                unlocks: rew.newlyUnlocked,
              });
              if (rew.credits > 0) {
                const starBadge = rew.starsEarned ? `${'★'.repeat(rew.starsEarned)} ` : '';
                const tag = rew.isFirstClear ? 'FIRST CLEAR' : 'REPLAY';
                this.particles.spawnPopup(this.player.x, this.player.y - 64, `${starBadge}${tag} +${rew.credits} CREDITS`, '#fbbf24', 1.25);
              }
              if (rew.unlockedAchievements && rew.unlockedAchievements.length > 0) {
                const achNames = rew.unlockedAchievements.map((a) => `🏆 ${a.name}`).join(' · ');
                this.showToast(`BADGE UNLOCKED: ${achNames}`, '#facc15', 2.6);
              } else if (rew.newlyUnlocked && rew.newlyUnlocked.length > 0) {
                this.showToast(`UNLOCKED: ${clearedCfg.rewards?.milestone || rew.newlyUnlocked[0]}`, '#38f2ff', 2.4);
              }
              if (this.heroicModifier && this.heroicModifier !== 'none') {
                Storage.recordHeroicClear?.(clearedCfg.id);
                this.particles.spawnPopup(this.player.x, this.player.y - 88, '♦ HEROIC CLEAR STAMPED!', '#fb7185', 1.2);
              }
              this.spawnSplitWarpPortals(w, h);
              const bossCfgCleared = this.waveManager.currentBossConfig;
              if (clearedCfg.id >= 10 && clearedCfg.id % 10 === 0) {
                const clearedBrief = getSectorBriefing(clearedCfg.id);
                const nextBrief = clearedCfg.id < 50 ? getSectorBriefing(clearedCfg.id + 1) : null;
                const noDmg = !hadWaveDamage && (waveDmgAmount || 0) === 0;
                const grade = (noDmg && (this.nearMissCount || 0) >= 2) ? 'S' : ((waveDmgAmount || 0) <= 20 ? 'A' : 'B');
                const stars = grade === 'S' ? 3 : grade === 'A' ? 2 : 1;
                this.sectorClearModal = {
                  sector: Math.round(clearedCfg.id / 10),
                  sectorName: clearedBrief?.sector?.name || '',
                  level: clearedCfg.id,
                  bossName: bossCfgCleared?.name || 'SECTOR BOSS',
                  score: this.score || 0,
                  nearMisses: this.nearMissCount || 0,
                  kills: this.enemiesKilledThisRun || 0,
                  elapsedSec: Math.round(this.waveManager?.waveTimer || 0),
                  grade,
                  stars,
                  rewardCredits: rew.credits || 0,
                  unlockText: clearedCfg.rewards?.milestone || (clearedCfg.id >= 50 ? 'ALL SECTORS LIBERATED' : `SECTOR ${Math.round(clearedCfg.id / 10) + 1} UNLOCKED`),
                  nextSectorName: nextBrief?.sector?.name || '',
                  nextTransmission: nextBrief?.transmission || '',
                };
              }
              if (clearedCfg.id >= 50) {
                this.showToast('🏆 CAMPAIGN COMPLETE // AETHER PRIME DEFEATED! ENTERING ENDLESS+', '#ffd700', 3.5);
                this.gameMode = 'endless';
                this.waveManager.setRunConfig?.(this.difficultyMode, 'endless');
              } else {
                this.campaignLevel = Math.min(50, nextWave);
                Storage.setSelectedLevel?.(this.campaignLevel);
              }
            }
          }
          if (this.gameMode !== 'campaign' && this.bossKillsThisRun > 0 && nextWave > 1 && (nextWave - 1) % 5 === 0) {
            this.spawnSplitWarpPortals(w, h);
          }
          this.grantRandomPerk();
          this.waveManager.startWave(nextWave, {
            comboPeak,
            scoreThisWave,
            combo: this.combo,
            hpRatio: this.player.hp / (this.player.maxHp || 100),
            damageTakenThisWave: waveDmgAmount || (hadWaveDamage ? 30 : 0),
            atomsUsedThisWave,
            atomsAvailableAtStart,
            atomsRemaining,
            bossBombsNeutralized,
            bossBombsMissed,
            timeSec: Math.round((this.waveManager?.waveTimer || 0) * 10) / 10,
            killsThisWave: this.waveManager?.currentWaveKills || 0,
            tsarWaveGranted: this.player.tsarWaveGranted || 0,
            bossPhaseReached: this.boss?.phase || 0,
          });
          this.renderer?.prewarmSectorSprites?.(nextWave);
          const dirEval = this.waveManager.directorEval || {};
          this.player.resetWaveOrdnance?.(nextWave, {
            atomCooldownMult: dirEval.atomCooldownMult,
            atomChargeBias: dirEval.atomChargeBias,
          });
          // H4: Ensure early Sectors 1-5 grant 1 Atom safety charge entering a new wave if depleted
          if (nextWave <= 5 && this.gameMode !== 'daily' && this.gameMode !== 'boss_rush' && (this.player.nukeCount || 0) <= 0) {
            this.player.nukeCount = 1;
            this.showToast?.('⚛ SECTOR ATOM RECHARGED READY', '#42ff9e', 1.9, { queueIfBusy: true });
          }
          const hullGain = this.player?.lastHullReinforceGain || 0;
          if (hullGain > 0) {
            this.hullReinforceFlashTimer = 1.6;
            this.showToast?.(`🛡 HULL REINFORCED +${hullGain} MAX HP`, '#42ff9e', 2.4);
            this.particles?.spawnPopup?.(this.player.x, this.player.y - 48, `🛡 +${hullGain} MAX HP`, '#42ff9e', 1.2);
          }
          this.waveStartAtomCount = this.player.nukeCount || 1;
          if (atomsUsedThisWave > 0) {
            const eff = bossBombsNeutralized / atomsUsedThisWave;
            const dTag = eff >= 0.75 ? 'EXCELLENT' : eff >= 0.4 ? 'EFFICIENT' : 'WASTEFUL';
            const dCol = eff >= 0.75 ? '#42ff9e' : eff >= 0.4 ? '#38f2ff' : '#ff9f1c';
            this.particles.spawnPopup(this.player.x, this.player.y - 74, `⚛ ATOM DISCIPLINE: ${dTag}`, dCol, 1.15);
          }
          // Ceremonial rare milestone TSAR refills (Wave 15 clear & Wave 25 clear only, if holding 0)
          if ((nextWave === 16 || nextWave === 26) && (this.player.tsarBombaCount || 0) === 0) {
            this.player.tsarBombaCount = 1;
            this.showToast?.('☢ TSAR READY — MAKE IT COUNT [T]!', '#ff385c', 2.6);
          }
          this.onHudSync?.();
          this.waveDisplayProgress = 0;
          this.killProgressPulse = 0;
          this._waveCompletionTriggeredForWave = 0;
          this._syncLevelObjectiveTotals();
          this._applyWaveIdentityPresentation?.(nextWave, !this.isTestFlight);
          this.checkWaveMilestone?.(nextWave);
          if (!this.sectorClearModal) {
            const clearedWave = Math.max(1, (nextWave || 2) - 1);
            const isMilestoneWave = clearedWave === 3 || clearedWave === 5 || clearedWave % 5 === 0 || Boolean(this.bossKillsThisRun && clearedWave % 2 === 0);
            this.openWaveChoices(isMilestoneWave);
          }
          this._saveSession();
          this._syncAudioState();
          Storage.recordCareerProgress?.(
            nextWave - 1,
            this.enemiesKilledThisRun || 0,
            this.bossKillsThisRun || 0
          );
          const xpEarned = 250 + (nextWave - 1) * 100;
          this.awardPilotXp?.(xpEarned);
          if (nextWave > 1 && !this.tutorialCompleted && !this.atomTutorialActive) {
            Storage.setTutorialCompleted?.(true);
            this.tutorialCompleted = true;
            this.activeTutorialHint = null;
          }
          const expiryThreshold = (this._cadetMaxProtectedWave || 2) + 1;
          if (nextWave >= expiryThreshold && this.cadetShieldGranted && !this._cadetDepletedShown) {
            this._cadetDepletedShown = true;
            this.cadetShieldCharges = 0;
            this.cadetDepletedFlashTimer = 2.0;
            if (this.player) {
              this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, 1.0);
            }
            this._pendingCadetExpiredBanner = true;
            this.sound?.playShieldBreak?.(0);
            this.showArcadeCallout?.('🛡 CADET SHIELD OFFLINE', '#ff385c', `FULL DAMAGE ACTIVE FROM WAVE ${expiryThreshold}+`, 2.5);
          }
        }
        );
      }
      if (!hadClearedBanner && this.waveManager.waveClearedData) {
        // Sweep dropped shields/coins cleanly into the ship during wave intermission
        this.salvageVacuumTimer = Math.max(this.salvageVacuumTimer || 0, 1.5);
      }
      if (this.waveManager.pendingClimaxEvent) {
        const cEv = this.waveManager.pendingClimaxEvent;
        this.waveManager.pendingClimaxEvent = null;
        this._triggerWaveClimaxPresentation?.(cEv, w, h);
      }
      if (this.waveManager.activeWeather && !this.waveManager.activeWeather.announced) {
        const aw = this.waveManager.activeWeather;
        aw.announced = true;
        this.showArcadeCallout?.(`⚡ ${aw.label}`, aw.color, aw.desc, 2.0);
        this.sound?.playAbilityReady?.('tsar');
      }
    }

    // Update Spawn Warning Portals & Timed Golden Courier Loot Hunt
    if (
      this.state === 'PLAYING' &&
      !this.boss &&
      !this.tsarBomba &&
      !this.goldenCourier &&
      (this.waveManager.wave || 1) >= 2 &&
      this.enemies.length > 0
    ) {
      this._courierCooldown = (this._courierCooldown ?? 26) - worldDt;
      if (this._courierCooldown <= 0) {
        this._courierCooldown = 28 + Math.random() * 14;
        this.spawnGoldenCourier(w, h);
      }
    }
    if (this.goldenCourier) {
      const gc = this.goldenCourier;
      gc.age += worldDt;
      gc.timer -= worldDt;
      if (gc.hitFlash > 0) gc.hitFlash = Math.max(0, gc.hitFlash - dt);
      gc.x += gc.vx * worldDt;
      gc.y = gc.baseY + Math.sin(gc.age * 3.4) * 26;
      if ((gc.x < 64 && gc.vx < 0) || (gc.x > w - 64 && gc.vx > 0)) {
        gc.vx = -gc.vx;
      }
      if (gc.timer <= 0) {
        this.particles.spawnShockwave(gc.x, gc.y, '#fbbf24', 52, 2.0);
        this.particles.spawnPopup(gc.x, gc.y - 16, 'COURIER WARPED OUT!', '#94a3b8', 1.0);
        this.goldenCourier = null;
      }
    }

    // Mystery Salvage Crate & Secret Shadow Ace Intruder
    const curWaveLive = this.waveManager?.wave || 1;
    if (
      this.state === 'PLAYING' &&
      !this.boss &&
      !this.tsarBomba &&
      !this.mysteryCrate &&
      curWaveLive >= 3 &&
      this.enemies.length > 0
    ) {
      this._mysteryCrateCooldown = (this._mysteryCrateCooldown ?? 34) - worldDt;
      if (this._mysteryCrateCooldown <= 0) {
        this._mysteryCrateCooldown = 36 + Math.random() * 14;
        this.spawnMysteryCrate(w, h);
      }
    }
    if (this.mysteryCrate) {
      const mc = this.mysteryCrate;
      mc.age += worldDt;
      mc.timer -= worldDt;
      if (mc.hitFlash > 0) mc.hitFlash = Math.max(0, mc.hitFlash - dt);
      mc.y += mc.vy * worldDt;
      mc.x = mc.baseX + Math.sin(mc.age * 2.2) * 34;
      if (mc.timer <= 0 || mc.y > h + 40) {
        this.particles.spawnShockwave(mc.x, mc.y, '#38f2ff', 44, 1.8);
        this.mysteryCrate = null;
      }
    }
    if (
      this.state === 'PLAYING' &&
      !this.isPracticeMode &&
      !this._shadowAceSpawnedThisRun &&
      !this.boss &&
      !this.tsarBomba &&
      curWaveLive >= 6 &&
      (this.combo || 1) >= 6 &&
      this.enemies.length > 0
    ) {
      this._shadowAceSpawnedThisRun = true;
      this.enemies.push(new Enemy('sniper', w * 0.5, 92, curWaveLive, {
        isElite: true,
        isShadowAce: true,
        eliteTitle: 'SHADOW ACE RIVAL',
        eliteAffix: 'HASTE',
      }));
      this.particles.spawnShockwave(w * 0.5, 92, '#ff3df2', 120, 3.0);
      this.showArcadeCallout?.('♠ SHADOW ACE INTRUDER', '#ff3df2', 'DEFEAT RIVAL FOR +600 ⬡ BOUNTY', 2.4);
      this.sound?.playTelegraphWarning?.('sniper');
    }

    // Update Spawn Warning Portals (Neon slipspace rift + radial sparks)
    for (let i = this.spawnPortals.length - 1; i >= 0; i--) {
      const portal = this.spawnPortals[i];
      portal.timer -= worldDt;
      portal.warp?.update(worldDt);
      if (portal.timer <= 0) {
        const d = portal.enemyData;
        if (d && d.type) {
          const enemyOpts = {
            ...(d.opts || {}),
            difficulty: this.waveManager.tuning?.D,
            difficultyParams: d.opts?.difficultyParams || this.waveManager.getDifficultyParams?.(),
          };
          const spawnedEnemy = new Enemy(d.type, d.x, d.y, d.wave, enemyOpts);
          this.enemies.push(spawnedEnemy);
          this.particles.spawnShockwave(d.x, d.y, portal.color, 36, 2.2);
          this.particles.spawnSparks(d.x, d.y, portal.color, 4, 120, 1.2);
          if (enemyOpts.isElite && enemyOpts.eliteTitle && !this.boss && (!this.eliteHerald || this.eliteHerald.timer <= 0)) {
            const roleMeta = ENEMY_ROLE_INTROS[d.type];
            this.eliteHerald = {
              title: enemyOpts.eliteTitle,
              role: roleMeta?.name || String(d.type || 'ELITE').toUpperCase(),
              color: portal.color || '#fbbf24',
              timer: 2.3,
              maxTimer: 2.3,
            };
            const kick = this.waveManager?.identity?.cameraKick;
            this.camera?.addShake?.(kick === 'medium' ? 0.36 : 0.22);
          }
        }
        this.spawnPortals.splice(i, 1);
      }
    }

    if (this.waveChoiceAbsorb && this.waveChoiceAbsorb.timer > 0) {
      this.waveChoiceAbsorb.timer = Math.max(0, this.waveChoiceAbsorb.timer - dt);
      if (this.waveChoiceAbsorb.timer <= 0) this.waveChoiceAbsorb = null;
    }
    // Non-blocking Between-Wave Choice timer countdown
    if (this.waveChoiceOffer) {
      this.waveChoiceOffer.elapsed = (this.waveChoiceOffer.elapsed || 0) + dt;
      if (!this.waveChoiceOffer.reviewPaused) {
        this.waveChoiceOffer.timer -= dt;
        if (this.waveChoiceOffer.timer <= 0) {
          // Default to middle card if ignored so player never loses flow
          this.selectWaveChoice(1);
        }
      }
    }

    // Update Telegraphed Orbital Danger Zones (forces movement instead of static camping)
    for (let i = this.dangerZones.length - 1; i >= 0; i--) {
      const dz = this.dangerZones[i];
      dz.timer -= worldDt;
      if (dz.timer <= 0) {
        this.particles.spawnShockwave(dz.x, dz.y, dz.color || '#ff5277', dz.radius, 2.6);
        this.particles.spawnSparks(dz.x, dz.y, dz.color || '#ff5277', 10, 210, 2.0);
        this.sound.playExplosion?.(0.9);
        this.renderer.addProximityShake?.(dz.x, dz.y, this.player.x, this.player.y, 16, 440, 'low');
        if (distSq(dz.x, dz.y, this.player.x, this.player.y) <= dz.radius * dz.radius) {
          this._damagePlayer(dz.damage || 20, this.player.x - dz.x, this.player.y - dz.y, 'ORBITAL MORTAR ZONE');
        }
        this.dangerZones.splice(i, 1);
      }
    }

    // Update periodic environmental threats (crossing meteors, scanning beams, black hole gravity pulses)
    this._updateEnvHazards(worldDt, w, h);
    this._updateBossBombs(worldDt, w, h);

    // Update Split Risk/Reward Warp Portals (Safe Heal vs Crimson Overcharge Rift)
    const warpRadiusPad = (this.player.radius || 14) + 10;
    if (this.levelExtractPortal) {
      this.levelExtractPortal.timer -= dt;
      const pDist = Math.hypot(this.player.x - this.levelExtractPortal.x, this.player.y - this.levelExtractPortal.y);
      if (pDist <= this.levelExtractPortal.radius + warpRadiusPad) {
        this.score += 150 * this.combo;
        this.bonusScrapEarned = (this.bonusScrapEarned || 0) + 25;
        this.player.heal(10);
        this.particles.spawnShockwave(this.levelExtractPortal.x, this.levelExtractPortal.y, '#c084fc', 120, 3.0);
        this.particles.spawnPopup(this.levelExtractPortal.x, this.levelExtractPortal.y - 24, 'SAFE WARP +150 PTS / +25 CR', '#7df9ff', 1.3);
        this.sound.playPowerUp?.(4);
        this.levelExtractPortal = null;
        this.overchargePortal = null;
      } else if (this.levelExtractPortal.timer <= 0) {
        this.levelExtractPortal = null;
      }
    }
    if (this.overchargePortal) {
      const op = this.overchargePortal;
      op.timer -= dt;
      const oDist = Math.hypot(this.player.x - op.x, this.player.y - op.y);
      if (oDist <= op.radius + warpRadiusPad) {
        this.score += 300 * (this.combo || 1);
        this.bonusScrapEarned = (this.bonusScrapEarned || 0) + 80;
        Storage.addScrap?.(80);
        const riftAtomCap = (this.player.atomMaxCharges || 2) + 1;
        if ((this.player.nukeCount || 0) < riftAtomCap) {
          this.player.nukeCount = (this.player.nukeCount || 0) + 1;
        }
        this.player.atomCooldown = 0;
        this.onHudSync?.();
        this.overchargeNextWave = true;
        this.waveEnemySpeedMult = Math.max(this.waveEnemySpeedMult || 1.0, 1.15);
        this.addStylePoints?.(15);
        this._queueSpawnEnemy(
          'charger',
          Math.round(op.x),
          Math.max(85, Math.round(op.y)),
          { isElite: true, eliteTitle: 'CRIMSON VANGUARD' },
          0.9
        );
        this.particles.spawnShockwave(op.x, op.y, '#ff385c', 150, 3.4);
        this.particles.spawnPopup(op.x, op.y - 24, 'CRIMSON RIFT! +1 ATOM +80 ⬡', '#ff385c', 1.35);
        this.sound.playExplosion?.(1.1);
        this.overchargePortal = null;
        this.levelExtractPortal = null;
      } else if (op.timer <= 0) {
        this.overchargePortal = null;
      }
    }

    // Update Enemies (aggression scales progressively with high combo, risk modifiers & Commander buff aura)
    const comboAggr = 1 + Math.min(0.28, Math.max(0, (this.combo || 1) - 2) * 0.025);
    const safeBrake = (this._abilitySafeWindowTimer || 0) > 0 ? 0.45 : 1.0;
    const enemyDt = worldDt * comboAggr * (this.waveEnemySpeedMult || 1.0) * safeBrake;
    if (!this._commanderScratch) this._commanderScratch = [];
    this._commanderScratch.length = 0;
    for (let ci = 0; ci < this.enemies.length; ci++) {
      if (this.enemies[ci].type === 'commander') this._commanderScratch.push(this.enemies[ci]);
    }
    const commanders = this._commanderScratch;
    const isDenseSwarm = (this.enemies?.length || 0) >= 5;
    if (
      isDenseSwarm &&
      this._runTipsShown &&
      !this._runTipsShown.has('dense_atom') &&
      (this.player?.nukeCount || 0) > 0 &&
      (this.player?.atomCooldown || 0) <= 0 &&
      !this.boss
    ) {
      this._runTipsShown.add('dense_atom');
      this.showToast?.('⚛ DENSE PACK — GREAT MOMENT FOR AN ATOM [SPACE]!', '#38f2ff', 2.4);
    }
    const isEarlyWave1Fairness = this.waveManager.wave === 1 && (this.wave1Elapsed || 0) < 40;
    for (const e of this.enemies) {
      if (e.type === 'gravity_anchor' && e.hp > 0 && this.player && this.player.dashTimer <= 0) {
        const gDx = e.x - this.player.x;
        const gDy = e.y - this.player.y;
        const gDistSq = gDx * gDx + gDy * gDy;
        const gRad = e.gravityPullRadius || 220;
        if (gDistSq > 1600 && gDistSq < gRad * gRad) {
          const gDist = Math.sqrt(gDistSq);
          const pull = (e.gravityPullForce || 34) * (1 - gDist / gRad) * worldDt;
          this.player.x += (gDx / gDist) * pull;
          this.player.y += (gDy / gDist) * pull;
        }
      }
      let unitDt = isEarlyWave1Fairness ? enemyDt * 0.78 : enemyDt;
      if (e.type !== 'commander' && commanders.length > 0) {
        for (const cmd of commanders) {
          if (distSq(e.x, e.y, cmd.x, cmd.y) <= (cmd.buffRadius || 175) ** 2) {
            unitDt *= 1.18;
            break;
          }
        }
      }
      const remCleanup = Math.max(0, (this.waveManager.currentWaveQuota || 99) - (this.waveManager.currentWaveKills || 0));
      if (!this.boss && this.enemies.length <= 3 && remCleanup <= 3 && e.type !== 'turret' && e.type !== 'asteroid') {
        const pullX = w * 0.5 - e.x;
        const pullY = Math.min(h * 0.42, (this.player?.y || h * 0.78) * 0.62) - e.y;
        e.x += pullX * Math.min(0.45, unitDt * 0.42);
        e.y += pullY * Math.min(0.45, unitDt * 0.32);
      }
      e.update(
        unitDt,
        this.player.x,
        this.player.y,
        w,
        h,
        (projOpts) => {
          if (projOpts.isSummonDrone) {
            if (this.enemies.length < (this.waveManager.tuning?.maxEnemies || 20)) {
              this.enemies.push(new Enemy('swarm_drone', projOpts.x, projOpts.y, this.waveManager.wave));
              this.particles.spawnSparks(projOpts.x, projOpts.y, '#ff4fd8', 6, 150, 1.4);
            }
            return;
          }
          if (projOpts.isRepairPulse) {
            let bestTarget = null;
            let bestMissing = 0;
            for (const ally of this.enemies) {
              if (ally === e || ally.hp >= ally.maxHp) continue;
              if (distSq(e.x, e.y, ally.x, ally.y) <= (projOpts.radius || 190) ** 2) {
                const missing = ally.maxHp - ally.hp;
                if (missing > bestMissing) {
                  bestMissing = missing;
                  bestTarget = ally;
                }
              }
            }
            if (bestTarget) {
              bestTarget.hp = Math.min(bestTarget.maxHp, bestTarget.hp + (projOpts.amount || 18));
              this.particles.spawnSparks(bestTarget.x, bestTarget.y, '#34d399', 6, 120, 1.5);
            }
            return;
          }
          if (projOpts.isDangerZone) {
            if (this.dangerZones.length < 4) {
              this.dangerZones.push({
                x: Math.max(40, Math.min(w - 40, projOpts.x)),
                y: Math.max(60, Math.min(h - 40, projOpts.y)),
                radius: projOpts.radius || 52,
                timer: projOpts.delay || 1.15,
                maxTimer: projOpts.delay || 1.15,
                damage: projOpts.damage || 20,
                color: projOpts.color || '#ff5277',
              });
            }
            return;
          }
          const p = this.projectiles.acquire();
          const chronoMult = this.waveManager?.activeWeather?.id === 'chrono_drift' ? 0.84 : 1.0;
          const baseProjOpts = isEarlyWave1Fairness
            ? { ...projOpts, vx: (projOpts.vx || 0) * 0.76, vy: (projOpts.vy || 0) * 0.76 }
            : projOpts;
          const finalProjOpts = chronoMult < 1
            ? { ...baseProjOpts, vx: (baseProjOpts.vx || 0) * chronoMult, vy: (baseProjOpts.vy || 0) * chronoMult }
            : baseProjOpts;
          initProjectile(p, finalProjOpts);
          const shotAngle = Math.atan2(finalProjOpts.vy || 0, finalProjOpts.vx || 0);
          const worldAcc = this.waveManager?.getWorldAccent?.()?.accent;
          const shotColor = finalProjOpts.color || worldAcc || e.color || '#ff9a3d';
          const isElite = Boolean(e.isElite);
          const intensity = isElite ? 1.25 : 1.0;
          this.particles.spawnEnemyMuzzle?.(
            finalProjOpts.x,
            finalProjOpts.y,
            shotAngle,
            shotColor,
            intensity
          );
          p.baseTrailStrength = Math.max(p.baseTrailStrength || 0, isElite ? 0.55 : 0.35);
          p.trailStrength = Math.max(p.trailStrength || 0, p.baseTrailStrength);
          p.tintStrength = Math.max(p.tintStrength || 0, 0.3);
          const ePan = Math.max(-0.8, Math.min(0.8, ((projOpts.x / Math.max(1, w)) - 0.5) * 1.4));
          this.sound.playEnemyShot?.(projOpts.kind || 'plasma', ePan, e.type);
        },
        (enemy) => {
          this.sound.playTelegraphWarning?.(enemy.type);
          this.particles.spawnSparks(enemy.x, enemy.y, '#ff385c', 8, 140, 1.4);
          this.particles.spawnPreFireCharge?.(enemy.x, enemy.y, enemy.color || '#ff385c');
        }
      );
    }

    // Update Boss
    if (this.boss) {
      const bossHudClear = Math.max(
        this._bossHudClearanceY || 0,
        (this._domHeaderHeight || (w < 640 ? 78 : 86)) + 64
      );
      this.boss.syncArenaBounds?.(w, h, bossHudClear);
      const bossDt = worldDt * (this.waveDirectorEval?.bossPatternMult || 1.0);
      this.boss.update(
        bossDt,
        this.player.x,
        this.player.y,
        w,
        h,
        (projOpts) => {
          const p = this.projectiles.acquire();
          const dmgMult = this.boss?.damageMult || 1;
          initProjectile(p, {
            ...projOpts,
            damage: Math.round((projOpts.damage ?? 14) * dmgMult),
          });
          const shotAngle = Math.atan2(projOpts.vy || 0, projOpts.vx || 0);
          const shotColor = projOpts.color || this.boss?.color || '#ff4fd8';
          const kind = projOpts.kind || 'plasma';
          this.particles.spawnBossBulletBurst?.(
            projOpts.x,
            projOpts.y,
            shotAngle,
            shotColor,
            kind
          );
          p.baseTrailStrength = Math.max(p.baseTrailStrength || 0, 0.65);
          p.trailStrength = Math.max(p.trailStrength || 0, p.baseTrailStrength);
          p.tintStrength = Math.max(p.tintStrength || 0, 0.4);
        },
        (summonOpts) => {
          const maxAdds = this.boss?.getMaxConcurrentAdds?.() ?? 5;
          const activeAdds = (this.enemies?.length || 0) + (this.spawnPortals?.length || 0);
          if (
            this.boss &&
            !this.isBossBombActive() &&
            !this.boss.isMajorTelegraphActive?.() &&
            activeAdds < maxAdds
          ) {
            const room = Math.max(0, maxAdds - activeAdds);
            const cappedCount = Math.max(1, Math.min(room, summonOpts?.count || 1));
            this._spawnWaveEntry({ ...summonOpts, count: cappedCount, isBossSummon: true }, w, h);
          }
        },
        (evt) => this._handleBossEvent(evt)
      );
      if (this.boss && (this.boss.hp / Math.max(1, this.boss.maxHp)) < 0.35) {
        this._bossEmberTimer = (this._bossEmberTimer || 0) - worldDt;
        if (this._bossEmberTimer <= 0) {
          this._bossEmberTimer = 0.16;
          const r = (this.boss.radius || 40) * 0.65;
          const ex = this.boss.x + (Math.random() - 0.5) * r * 1.4;
          const ey = this.boss.y + (Math.random() - 0.5) * r;
          this.particles.spawnSparks(ex, ey, Math.random() < 0.5 ? '#ff7722' : '#ff385c', 3, 90, 2.0);
        }
      }
    }

    // Update Projectiles (with dynamic Flow/Dash/Atom/TSAR/Zone timeScale interpolation)
    const flowOn = (this.flowStateTimer || 0) > 0;
    const dashSlowOn = (this.dashBulletTimeTimer || 0) > 0;
    const atomZoneOn = (this.atomSlowZoneTimer || 0) > 0 && this._atomSlowOrigin;
    const tsarSlowOn = Boolean(this.tsarBomba && this.tsarBomba.stage === 'blast');
    const plX = this.player?.x || 0;
    const plY = this.player?.y || 0;
    const lerpRate = Math.min(1, playerDt * 12);

    this.projectiles.update((p) => {
      if (!p.isPlayer) {
        let targetTs = 1.0;
        let targetTrail = 0;
        let targetTint = 0;
        if (tsarSlowOn) {
          const dSqT = distSq(p.x, p.y, this.tsarBomba.x, this.tsarBomba.y);
          const tr = Math.max(320, (this.tsarBomba.waveRadius || 200) + 140);
          if (dSqT <= tr * tr) {
            targetTs = 0.30;
            targetTrail = 1.0;
            targetTint = 0.9;
          }
        } else if (dashSlowOn) {
          targetTs = 0.52;
          targetTrail = 0.85;
          targetTint = 0.7;
        } else if (atomZoneOn && distSq(p.x, p.y, this._atomSlowOrigin.x, this._atomSlowOrigin.y) <= 130 * 130) {
          targetTs = 0.40;
          targetTrail = 0.7;
          targetTint = 0.75;
        } else if (flowOn && distSq(p.x, p.y, plX, plY) <= 200 * 200) {
          targetTs = 0.74;
          targetTrail = 0.55;
          targetTint = 0.5;
          if (!p._flowSparked) {
            p._flowSparked = true;
            this.particles.spawnSparks(p.x, p.y, '#00E5FF', 2, 70, 1.4);
          }
        } else if (this.envHazards && this.envHazards.length > 0) {
          for (const hz of this.envHazards) {
            if (hz.kind === 'gravity_pulse' && hz.warnTimer <= 0 && distSq(p.x, p.y, hz.x, hz.y) <= hz.radius * hz.radius) {
              targetTs = hz.pullOut ? 1.42 : 0.50;
              targetTrail = hz.pullOut ? 0.8 : 0.6;
              targetTint = hz.pullOut ? 0 : 0.6;
              break;
            }
          }
        }
        if ((p.accelRate || 0) > 15 && targetTs >= 0.99) {
          targetTrail = Math.max(targetTrail, 0.5);
        }
        if ((p.baseTrailStrength || 0) > 0) {
          targetTrail = Math.max(targetTrail, p.baseTrailStrength);
        }
        p.timeScale = (p.timeScale ?? 1.0) + (targetTs - (p.timeScale ?? 1.0)) * lerpRate;
        p.trailStrength = (p.trailStrength ?? 0) + (targetTrail - (p.trailStrength ?? 0)) * lerpRate;
        p.tintStrength = (p.tintStrength ?? 0) + (targetTint - (p.tintStrength ?? 0)) * lerpRate;
      }
      const alive = updateProjectile(p, worldDt, w, h, this.enemies, this.boss, this.player);
      if (alive && !p.isPlayer && p.splitAfter > 0 && !p._didSplit && ((p.maxLife || 3) - p.life) >= p.splitAfter) {
        p._didSplit = true;
        const baseA = Math.atan2(p.vy, p.vx);
        const baseSpd = Math.max(120, Math.hypot(p.vx, p.vy) * 0.92);
        for (const off of [-0.55, 0.55]) {
          const sp = this.projectiles.acquire();
          initProjectile(sp, {
            x: p.x,
            y: p.y,
            vx: Math.cos(baseA + off) * baseSpd,
            vy: Math.sin(baseA + off) * baseSpd,
            isPlayer: false,
            damage: Math.max(8, Math.round((p.damage || 16) * 0.65)),
            color: '#e879f9',
            kind: 'crystal',
            radius: 4.5,
            maxLife: 2.2,
          });
        }
        this.particles.spawnSparks(p.x, p.y, '#e879f9', 5, 160, 2.0);
      }
      if (alive && p.kind === 'missile' && Math.random() < 0.6) {
        this.particles.spawnSparks(p.x, p.y, '#ff7b29', 1, 55, 1.8);
      }
      return alive;
    });

    // Continuous Mega Laser Beam damage
    if (this.player.laserActive) {
      this._updateLaserBeam(playerDt);
    }

    // Update PowerUps (Magnet boost + Pilot Rank progression pull + early-run comfort + post-bomb salvage vacuum)
    const earlyRunMagFloor = (Storage.getCareerStats?.()?.totalRuns || 0) < 3 ? 1.55 : 1.0;
    const rankMagBonus = Math.min(0.48, Math.max(0, ((Storage.getPilotRank?.()?.rank || 1) - 1) * 0.12));
    const vacMult = (this.salvageVacuumTimer || 0) > 0 ? 12.0 : 0;
    const weatherMagBoost = this.waveManager?.activeWeather?.id === 'ion_magnetism' ? 1.2 : 0;
    const feverMagMult = (this.feverTimer || 0) > 0 ? 12.0 : 1.0;
    const activeMagnetMult = Math.max(
      vacMult,
      feverMagMult,
      earlyRunMagFloor,
      (this.player.magnetMultiplier || 1.0) + rankMagBonus + ((this.player.magnetBoostTimer || 0) > 0 ? 1.85 : 0) + weatherMagBoost
    );
    this.player.comboTrailColor = this.combo >= 8
      ? '#ff6bff'
      : this.combo >= 5
        ? '#ff3df2'
        : this.combo >= 3
          ? '#ffd700'
          : null;
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      if (!this.powerUps[i].update(playerDt, this.player.x, this.player.y, activeMagnetMult, w, h)) {
        this.powerUps.splice(i, 1);
      }
    }

    // Resolve Collisions
    this._resolveCollisions();

    // Update Camera, GalaxyBackground (steady normal cruise speed), Procedural ThrusterAudio, Particles & Shake
    const targetFlightSpeed = this.tsarBomba ? 0.5 : 1.0;
    this.background.setFlightSpeed?.(targetFlightSpeed);

    this.camera?.update(
      worldDt,
      {
        x: this.player.x,
        y: this.player.y,
        vx: this.player.vx,
        vy: this.player.vy,
        angle: this.player.angle,
        isBoosting: this.player.dashTimer > 0,
      },
      380
    );
    const camLeadX = this.camera ? this.camera.lookOffsetX * 1.5 : 0;
    const camLeadY = this.camera ? this.camera.lookOffsetY * 1.5 : 0;
    this.background.update(worldDt, this.player.vx + camLeadX, this.player.vy + camLeadY, false);

    if (this.thrusterAudio) {
      if (this.sound.ctx && !this.thrusterAudio.isInitialized) {
        this.thrusterAudio.init(this.sound.ctx);
        this.thrusterAudio.setMuted(this.sound.muted, (this.sound.volume ?? 0.65) * (this.sound.sfxVolume ?? 1));
      }
      this.thrusterAudio.update(Math.hypot(this.player.vx, this.player.vy), 380, this.player.dashTimer > 0);
    }

    this.particles.update(worldDt);
    this._updateHudFlyers(dt);
    this.renderer.updateShake(dt);
  }

  _spawnHudFlyer(x, y, kind = 'score', color = '#38f2ff') {
    if (Storage.getReducedMotion?.()) return;
    if (!Array.isArray(this.hudFlyers)) this.hudFlyers = [];
    if (this.hudFlyers.length >= 24) return;
    const rw = this.renderer?.width || 640;
    const tx = Math.max(rw * 0.72, rw - 175);
    const ty = 26;
    const dur = 0.48 + Math.random() * 0.14;
    const spread = (Math.random() - 0.5) * 90;
    this.hudFlyers.push({
      sx: x,
      sy: y,
      cx: (x + tx) * 0.5 + spread,
      cy: Math.min(y, ty) - 45 - Math.random() * 35,
      tx,
      ty,
      x,
      y,
      t: 0,
      dur,
      kind,
      color,
      size: kind === 'scrap' ? 4.8 : 3.8,
    });
  }

  _updateHudFlyers(dt) {
    if (!Array.isArray(this.hudFlyers) || this.hudFlyers.length === 0) return;
    for (let i = this.hudFlyers.length - 1; i >= 0; i--) {
      const f = this.hudFlyers[i];
      f.t += dt / Math.max(0.1, f.dur);
      if (f.t >= 1) {
        if (this.renderer) {
          const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
          this.renderer._scorePopUntil = Math.max(this.renderer._scorePopUntil || 0, nowMs + 140);
        }
        this.hudFlyers.splice(i, 1);
        continue;
      }
      const u = f.t * f.t;
      const inv = 1 - u;
      f.x = inv * inv * f.sx + 2 * inv * u * f.cx + u * u * f.tx;
      f.y = inv * inv * f.sy + 2 * inv * u * f.cy + u * u * f.ty;
    }
  }

  _spawnDoubleFireBonus(w, h) {
    let activeDoubles = 0;
    for (const pu of this.powerUps) {
      if (pu.type === 'double') activeDoubles += 1;
    }
    if (activeDoubles >= 3) return;

    const padX = Math.min(110, w * 0.2);
    const padY = Math.min(110, h * 0.2);
    let sx = w / 2;
    let sy = h / 2;
    for (let attempt = 0; attempt < 8; attempt++) {
      sx = padX + Math.random() * Math.max(40, w - padX * 2);
      sy = padY + Math.random() * Math.max(40, h - padY * 2);
      if (distSq(sx, sy, this.player.x, this.player.y) >= 120 * 120) break;
    }

    const pu = new PowerUp(sx, sy, 'double');
    pu.vx = 0;
    pu.vy = 0;
    this.powerUps.push(pu);
    this.particles.spawnShockwave(sx, sy, '#ffe638', 48, 2.5);
  }

  replayLastWaveSeed() {
    if (!this.waveManager || this.waveManager.lastWaveSeed == null) return null;
    this.enemies.length = 0;
    this.spawnPortals.length = 0;
    const seed = this.waveManager.replayLastWaveSeed();
    if (seed != null) {
      this.showToast?.(`REPLAYING WAVE SEED #${seed}`, '#38f2ff', 2.0);
    }
    return seed;
  }

  _queueSpawnEnemy(type, x, y, opts = {}, warningDuration = 0.95) {
    const colors = {
      scout: '#42ff9e',
      swarmer: '#ff4fd8',
      charger: '#ff385c',
      heavy: '#c084fc',
      splitter: '#a855f7',
      sniper: '#ef4444',
      shielded: '#38bdf8',
      asteroid: '#94a3b8',
      orbiter: '#ffb838',
    };
    const portalColor = colors[type] || '#ff4fd8';
    this.spawnPortals.push({
      x,
      y,
      timer: warningDuration,
      maxTimer: warningDuration,
      type,
      color: portalColor,
      radius: 18,
      warp: new WarpPortal(x, y, portalColor, null, warningDuration),
      enemyData: { type, x, y, wave: this.waveManager.wave, opts },
    });
  }

  _syncLevelObjectiveTotals() {
    const cfg = this.waveManager?.currentLevelConfig;
    let total = 0;
    if (cfg && Array.isArray(cfg.waves)) {
      for (const sw of cfg.waves) {
        for (const en of sw.enemies || []) {
          total += en.count || 0;
        }
      }
      if (cfg.boss) total += 1;
    }
    this.levelEnemiesTotal = total;
    this.levelEnemiesKilled = 0;
    this.levelOrbsCollected = 0;
  }

  _updateEnvHazards(dt, w, h) {
    if (!this.envHazards) this.envHazards = [];
    const wave = this.waveManager?.wave || 1;
    const lvlHazards = (this.gameMode === 'campaign' && this.waveManager?.currentLevelConfig?.hazards) || [];
    const isHazardWave = this.waveManager?.encounterPattern === 'HAZARD';
    if ((wave >= 2 || lvlHazards.length > 0 || isHazardWave) && !this.tsarBomba && (this.bossArrivalTimer || 0) <= 0 && !this.isBossBombActive()) {
      this.envHazardCooldown = (this.envHazardCooldown ?? (lvlHazards.length > 0 || isHazardWave ? 7.5 : 14)) - dt * (isHazardWave ? 1.65 : 1.0);
      if (this.envHazardCooldown <= 0 && this.envHazards.length < 2) {
        this.envHazardCooldown = (lvlHazards.length > 0 ? 9.5 : 14) + Math.random() * 5;
        const worldTier = Math.min(5, Math.max(1, this.campaignLevel ? Math.ceil(this.campaignLevel / 10) : Math.ceil(wave / 6)));
        const worldPools = {
          1: ['meteor', 'crystal_meteor'],
          2: ['crystal_meteor', 'fuel_barrel', 'cryo_barrel', 'meteor', 'scan_beam'],
          3: ['scan_beam', 'fuel_barrel', 'cryo_barrel', 'crystal_meteor', 'gravity_pulse'],
          4: ['scan_beam', 'gravity_pulse', 'fuel_barrel', 'cryo_barrel', 'crystal_meteor'],
          5: ['gravity_pulse', 'scan_beam', 'fuel_barrel', 'cryo_barrel', 'crystal_meteor'],
        };
        const rawPool = lvlHazards.length > 0 ? lvlHazards : (worldPools[worldTier] || worldPools[2]);
        const picked = rawPool[Math.floor(Math.random() * rawPool.length)];
        const kind =
          picked === 'crystal_meteor'
            ? 'crystal_meteor'
            : picked === 'fuel_barrel'
              ? 'fuel_barrel'
              : picked === 'cryo_barrel'
                ? 'cryo_barrel'
                : picked === 'asteroid' || picked === 'meteor'
                  ? (wave >= 2 && Math.random() < 0.4 ? 'crystal_meteor' : 'meteor')
                  : picked;
        if (kind === 'meteor' || kind === 'crystal_meteor' || kind === 'fuel_barrel' || kind === 'cryo_barrel') {
          const isCrystal = kind === 'crystal_meteor';
          const isBarrel = kind === 'fuel_barrel';
          const isCryo = kind === 'cryo_barrel';
          const isCanister = isBarrel || isCryo;
          const fromLeft = Math.random() < 0.5;
          const y = 70 + Math.random() * Math.max(120, h - 180);
          const vx = (fromLeft ? 1 : -1) * ((isCanister ? 145 : isCrystal ? 215 : 270) + Math.min(isCrystal ? 95 : 120, wave * (isCrystal ? 5 : 6)));
          const vy = (Math.random() - 0.5) * (isCanister ? 35 : isCrystal ? 65 : 90);
          const maxHp = isCanister ? Math.round(30 + wave * 4) : isCrystal ? Math.round(42 + wave * 6) : 0;
          this.envHazards.push({
            kind,
            x: fromLeft ? -28 : w + 28,
            y,
            vx,
            vy,
            radius: isCrystal ? 25 : isCanister ? 21 : 22,
            hp: maxHp,
            maxHp,
            warnTimer: isCanister ? 0.9 : 1.35,
            maxWarn: isCanister ? 0.9 : 1.35,
            life: isCanister ? 7.2 : isCrystal ? 5.6 : 4.5,
            damage: isCanister ? 14 : isCrystal ? 16 : 18,
            angle: 0,
            color: isCryo ? '#7df9ff' : isBarrel ? '#f97316' : isCrystal ? '#38f2ff' : '#fb923c',
          });
          const meteorPan = fromLeft ? -0.65 : 0.65;
          this.sound.playTelegraphWarning?.('charger');
          this.sound.playHazardCue?.(kind, meteorPan);
        } else if (kind === 'scan_beam') {
          const isHorizontal = Math.random() < 0.5;
          const pos = isHorizontal
            ? 85 + Math.random() * Math.max(100, h - 180)
            : 60 + Math.random() * Math.max(100, w - 120);
          this.envHazards.push({
            kind: 'scan_beam',
            isHorizontal,
            pos,
            halfWidth: 22,
            warnTimer: 1.35,
            maxWarn: 1.35,
            activeTimer: 1.15,
            damage: 18,
            hitCooldown: 0,
            color: '#ff385c',
          });
          const beamPan = isHorizontal ? 0 : Math.max(-0.7, Math.min(0.7, ((pos / Math.max(1, w)) - 0.5) * 1.4));
          this.sound.playTelegraphWarning?.('sniper');
          this.sound.playHazardCue?.('scan_beam', beamPan);
        } else {
          const x = 90 + Math.random() * Math.max(80, w - 180);
          const y = 110 + Math.random() * Math.max(80, h - 240);
          this.envHazards.push({
            kind: 'gravity_pulse',
            x,
            y,
            radius: 130,
            warnTimer: 1.25,
            maxWarn: 1.25,
            activeTimer: 2.6,
            pullOut: Math.random() < 0.4,
            color: '#a855f7',
          });
          const gpPan = Math.max(-0.7, Math.min(0.7, ((x / Math.max(1, w)) - 0.5) * 1.4));
          this.sound.playHazardCue?.('gravity_pulse', gpPan);
        }
      }
    }

    for (let i = this.envHazards.length - 1; i >= 0; i--) {
      const hz = this.envHazards[i];
      if (hz.warnTimer > 0) {
        hz.warnTimer = Math.max(0, hz.warnTimer - dt);
        continue;
      }
      if (hz.kind === 'meteor' || hz.kind === 'crystal_meteor' || hz.kind === 'fuel_barrel' || hz.kind === 'cryo_barrel') {
        const isCrystal = hz.kind === 'crystal_meteor';
        const isBarrel = hz.kind === 'fuel_barrel';
        const isCryo = hz.kind === 'cryo_barrel';
        const isCanister = isBarrel || isCryo;
        hz.x += hz.vx * dt;
        hz.y += hz.vy * dt;
        hz.angle += (isCanister ? 1.6 : isCrystal ? 2.4 : 3.2) * dt;
        hz.life -= dt;
        if (Math.random() < (isCrystal || isCryo ? 0.35 : 0.45)) {
          this.particles.spawnSparks(hz.x, hz.y, isCryo ? '#7df9ff' : isCrystal ? '#38f2ff' : '#fb923c', 2, 70, 1.1);
        }
        if (distSq(hz.x, hz.y, this.player.x, this.player.y) <= (hz.radius + this.player.radius - 3) ** 2) {
          this._damagePlayer(hz.damage || 18, this.player.x - hz.x, this.player.y - hz.y, isCryo ? 'CRYO CANISTER' : isBarrel ? 'VOLATILE FUEL BARREL' : isCrystal ? 'VOLATILE CRYSTAL' : 'ROGUE METEOROID');
          this.particles.spawnExplosion(hz.x, hz.y, isCryo ? '#7df9ff' : isCrystal ? '#38f2ff' : '#fb923c', 1.4);
          this.envHazards.splice(i, 1);
          continue;
        }
        if (hz.life <= 0 || hz.x < -80 || hz.x > w + 80 || hz.y < -80 || hz.y > h + 80) {
          this.envHazards.splice(i, 1);
        }
      } else if (hz.kind === 'scan_beam') {
        hz.activeTimer -= dt;
        hz.hitCooldown = Math.max(0, (hz.hitCooldown || 0) - dt);
        hz.enemyHitCd = Math.max(0, (hz.enemyHitCd || 0) - dt);
        const distToLine = hz.isHorizontal
          ? Math.abs(this.player.y - hz.pos)
          : Math.abs(this.player.x - hz.pos);
        const hurtR = this._getPlayerHurtRadius(this.player);
        if (hz.hitCooldown <= 0 && distToLine <= hz.halfWidth + hurtR) {
          hz.hitCooldown = 0.45;
          this._damagePlayer(hz.damage || 18, hz.isHorizontal ? 0 : this.player.x - hz.pos, hz.isHorizontal ? this.player.y - hz.pos : 0, 'ORBITAL SCAN BEAM');
        }
        // Two-way arena hazard: Solar/Orbital beams also scorch enemies lured into the beam path
        if (hz.enemyHitCd <= 0) {
          hz.enemyHitCd = 0.28;
          for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
            const foe = this.enemies[ei];
            if (!foe) continue;
            const foeDist = hz.isHorizontal ? Math.abs(foe.y - hz.pos) : Math.abs(foe.x - hz.pos);
            if (foeDist <= hz.halfWidth + (foe.radius || 14)) {
              const res = foe.takeDamage(28);
              this.particles.spawnSparks(foe.x, foe.y, '#ffbe4d', 3, 120, 1.4);
              if (res.killed || res === true) this._handleEnemyKilled(ei, true);
            }
          }
        }
        if (hz.activeTimer <= 0) {
          this.envHazards.splice(i, 1);
        }
      } else if (hz.kind === 'gravity_pulse') {
        hz.activeTimer -= dt;
        const dx = hz.x - this.player.x;
        const dy = hz.y - this.player.y;
        const d = Math.hypot(dx, dy);
        if (d > 8 && d <= hz.radius) {
          const sign = hz.pullOut ? -1 : 1;
          const force = (1 - d / hz.radius) * 125 * dt * sign;
          this.player.x = Math.max(20, Math.min(w - 20, this.player.x + (dx / d) * force));
          this.player.y = Math.max(20, Math.min(h - 20, this.player.y + (dy / d) * force));
        }
        // Inward Black Hole core event horizon damage guard
        if (!hz.pullOut && d <= 18 && !this.player.isInvulnerable && (hz.coreHitCd || 0) <= 0) {
          hz.coreHitCd = 0.7;
          this._damagePlayer(14, this.player.x - hz.x, this.player.y - hz.y, 'BLACK HOLE SINGULARITY');
        }
        hz.coreHitCd = Math.max(0, (hz.coreHitCd || 0) - dt);
        if (hz.activeTimer <= 0) {
          this.envHazards.splice(i, 1);
        }
      }
    }
  }

  _announceFirstAppearance(rawType, isElite = false) {
    if (!rawType || rawType === 'asteroid' || rawType === 'boss') return;
    if ((this.waveManager?.wave || 1) <= 1) return;
    if (!this.seenEnemyTypes) this.seenEnemyTypes = new Set();

    const norm = String(rawType).replace(/-/g, '_');
    const lookupKey =
      norm === 'elite_drone' || (norm === 'scout' && isElite)
        ? 'elite_drone'
        : norm === 'elite_viper' || ((norm === 'charger' || norm === 'viper') && isElite)
          ? 'elite_viper'
          : norm === 'elite_destroyer' || ((norm === 'heavy' || norm === 'juggernaut' || norm === 'destroyer') && isElite)
            ? 'elite_destroyer'
            : norm === 'drone'
              ? 'scout'
              : norm === 'viper'
                ? 'charger'
                : norm === 'juggernaut' || norm === 'destroyer'
                  ? 'heavy'
                  : norm === 'phantom'
                    ? 'sniper'
                    : norm === 'swarm_drone' || norm === 'swarm'
                      ? 'swarmer'
                      : norm === 'shield_carrier'
                        ? 'shielded'
                        : norm;

    if (this.seenEnemyTypes.has(lookupKey)) return;
    this.seenEnemyTypes.add(lookupKey);

    const meta = ENEMY_ROLE_INTROS[lookupKey];
    if (meta) {
      const prefix = lookupKey.startsWith('elite_') ? 'ELITE ENEMY APPROACHING' : 'NEW THREAT DETECTED';
      this.showToast(`${prefix}: ${meta.name} — ${meta.role}`, meta.color || '#38f2ff', 2.8);
    }
  }

  _spawnWaveEntry(entry, w, h) {
    if (entry.type === 'boss') {
      const wave3MiniBoss = this.gameMode !== 'campaign' && this.gameMode !== 'boss_rush' && (this.waveManager?.wave || 1) === 3;
      const bossCfg = entry.bossId
        ? (getBossConfigById(entry.bossId) || getCatalogBossById(entry.bossId))
        : this.waveManager.currentBossConfig ||
        (wave3MiniBoss
          ? null
          : this.gameMode !== 'campaign'
            ? getCatalogBossForWave(this.waveManager.wave, this.gameMode === 'boss_rush')
            : BOSS_LIST[(this.waveManager.wave - 1) % BOSS_LIST.length]);
      const bossOverride = wave3MiniBoss ? 'fractal_warden' : (entry.bossId && !bossCfg ? entry.bossId : null);
      this.boss = new Boss(w, this.waveManager.wave, bossOverride, {
        bossConfig: bossCfg,
        difficulty: this.waveManager.tuning?.D,
        comboPeak: this.waveComboPeak || 1,
        scoreThisWave: Math.max(0, this.score - (this.waveStartScore || 0)),
        isBossRush: this.gameMode === 'boss_rush',
        bombPressureMult: this.waveManager?.directorEval?.bossBombPressure || 1.0,
      });
      Storage.recordBossEncounter?.(bossCfg?.id || this.boss.bossType);
      this._clearNonBossEnemiesForBoss();
      const bossHudClear = Math.max(
        this._bossHudClearanceY || 0,
        (this._domHeaderHeight || (w < 640 ? 78 : 86)) + 64
      );
      this.boss.syncArenaBounds?.(w, h, bossHudClear);
      this.bossArrivalTimer = 5.5; // 5-6 seconds of cinematic slow motion for player focus fire
      this.background?.setBossMode?.(true, this.boss?.accentColor || null);
      this._syncAudioState();
      this.bossAttemptsThisRun = (this.bossAttemptsThisRun || 0) + 1;
      this.atomSlowMoTimer = Math.max(this.atomSlowMoTimer || 0, 0.32);
      this.comboEdgeGlow = { timer: 0.85, maxTimer: 0.85, color: '#ff385c', intensity: 0.95 };
      this.sound.playBossWarningKlaxon?.();
      this.sound.playBossSting?.(this.waveManager.tuning?.isMiniBossWave);
      this.particles.spawnPopup(w * 0.5, Math.max(180, this.boss.targetY || 210), '⚠ BOSS ARRIVAL // FOCUS FIRE ⚠', '#ffd700', 1.5);
      // Story/onboarding Atom supply so new pilots who tested Atom on Wave 1 still get the Mini-Boss payoff
      const careerRunsBoss = Storage.getCareerStats?.()?.totalRuns || 0;
      if (
        (this.waveManager.wave || 1) <= 4 &&
        careerRunsBoss < 4 &&
        (this.player.nukeCount || 0) === 0 &&
        !this._miniBossAtomGrantedThisRun
      ) {
        this._miniBossAtomGrantedThisRun = true;
        this.player.nukeCount = 1;
        this.player.atomCooldown = 0;
        this.showToast?.('⚛ TACTICAL ATOM SUPPLIED — USE ON BOSS BOMBS OR ESCORTS!', '#38f2ff', 2.8);
        this.onHudSync?.();
      }
      this.renderer.addShake(0, 1, 10);
      this._syncAudioState();
      return;
    }

    if (this.boss || this.isBossBombActive()) return;

    if (entry.type === 'asteroid') {
      const pos = this._randomEdgePos(w, h, false);
      const angleIntoArena = Math.atan2(h / 2 - pos.y, w / 2 - pos.x) + (Math.random() - 0.5) * 0.8;
      const spd = 32 + Math.random() * 25;
      const ast = new Enemy('asteroid', pos.x, pos.y, this.waveManager.wave);
      ast.vx = Math.cos(angleIntoArena) * spd;
      ast.vy = Math.sin(angleIntoArena) * spd;
      this.enemies.push(ast);
      return;
    }

    const count = entry.count || 1;
    const isElite = Boolean(entry.isElite);
    const eliteTitle = entry.eliteTitle;
    const warning = entry.warningDuration || (entry.formation ? 1.1 : 0.95);
    const cardExtraOpts = {
      behavior: entry.behavior,
      attack: entry.attack,
      params: entry.params,
      difficultyParams: entry.difficultyParams || this.waveManager?.getDifficultyParams?.(),
    };
    if (isElite) {
      this._announceFirstAppearance(entry.type, isElite);
    }

    // Encounter-card exact spatial coordinates (from EnemyPatterns.expandCardToSpawns)
    if (Array.isArray(entry.coords) && entry.coords.length > 0) {
      for (let i = 0; i < count; i++) {
        const pt = entry.coords[Math.min(i, entry.coords.length - 1)];
        const jitterX = i >= entry.coords.length ? (i - entry.coords.length + 1) * 24 : 0;
        this._queueSpawnEnemy(
          entry.type,
          Math.max(24, Math.min(w - 24, (pt.x ?? w * 0.5) + jitterX)),
          pt.y ?? -24,
          {
            ...cardExtraOpts,
            phase: i * 0.65,
            flankSide: i % 2 === 0 ? -1 : 1,
            isElite: i === 0 && isElite,
            eliteTitle,
          },
          warning + i * 0.07
        );
      }
      return;
    }

    // Tactical formation spawns
    if (entry.formation === 'v-shape') {
      const anchor = this._randomEdgePos(w, h, entry.topOnly);
      const angle = Math.atan2(this.player.y - anchor.y, this.player.x - anchor.x);
      const perpX = -Math.sin(angle);
      const perpY = Math.cos(angle);
      const dirX = Math.cos(angle);
      const dirY = Math.sin(angle);

      const formationGroup = count >= 4 ? { total: count, killed: 0, done: false } : null;
      for (let i = 0; i < count; i++) {
        const wingDist = Math.abs(i - (count - 1) / 2);
        const wingSide = i < (count - 1) / 2 ? -1 : 1;
        const forwardOffset = -wingDist * 28;
        const sideOffset = wingDist * wingSide * 34;
        const sx = anchor.x + dirX * forwardOffset + perpX * sideOffset;
        const sy = anchor.y + dirY * forwardOffset + perpY * sideOffset;
        this._queueSpawnEnemy(
          entry.type,
          sx,
          sy,
          {
            ...cardExtraOpts,
            formationGroup,
            phase: i * 0.85,
            flankSide: i % 2 === 0 ? -1 : 1,
            isElite: i === 0 && isElite,
            eliteTitle,
          },
          warning + i * 0.08
        );
      }
      return;
    }

    if (entry.formation === 'wall') {
      const topOnly = entry.topOnly !== undefined ? entry.topOnly : true;
      const anchor = this._randomEdgePos(w, h, topOnly);
      const span = Math.min(w * 0.75, count * 48);
      const formationGroup = count >= 4 ? { total: count, killed: 0, done: false } : null;
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) / 2) * (span / Math.max(1, count - 1));
        const sx = anchor.x + offset;
        const sy = anchor.y;
        this._queueSpawnEnemy(
          entry.type,
          sx,
          sy,
          {
            formationGroup,
            phase: i * 0.5,
            isElite: i === 0 && isElite,
            eliteTitle,
          },
          warning + i * 0.05
        );
      }
      return;
    }

    if (entry.formation === 'pincer') {
      const half = Math.ceil(count / 2);
      for (let i = 0; i < count; i++) {
        const isLeft = i < half;
        const sx = isLeft ? 35 : w - 35;
        const sy = 90 + Math.random() * (h * 0.55);
        this._queueSpawnEnemy(
          entry.type,
          sx,
          sy,
          {
            isElite: i === 0 && isElite,
            eliteTitle,
          },
          warning + i * 0.1
        );
      }
      return;
    }

    if (entry.formation === 'circle') {
      // Upper Frontal Arc facing downward instead of enclosing the player from behind
      const cx = w * 0.5;
      const cy = Math.min(h * 0.34, Math.max(95, (this.player?.y || h * 0.72) - 180));
      const r = Math.min(w * 0.36, 175);
      for (let i = 0; i < count; i++) {
        const t = count === 1 ? 0.5 : i / (count - 1);
        const a = -Math.PI * 0.85 + t * (Math.PI * 0.70);
        const sx = cx + Math.cos(a) * r;
        const sy = Math.max(24, cy + Math.sin(a) * (r * 0.65));
        this._queueSpawnEnemy(
          entry.type,
          sx,
          sy,
          {
            isElite: i === 0 && isElite,
            eliteTitle,
          },
          warning + t * 0.18
        );
      }
      return;
    }

    if (entry.type === 'scout') {
      const anchor = this._randomEdgePos(w, h, entry.topOnly);
      for (let i = 0; i < count; i++) {
        const ox = (i - (count - 1) / 2) * 44;
        this._queueSpawnEnemy(
          'scout',
          anchor.x + ox,
          anchor.y,
          { isElite, eliteTitle, flankSide: i % 2 === 0 ? -1 : 1 },
          warning + i * 0.06
        );
      }
      return;
    }

    if (entry.type === 'swarmer') {
      const anchor = this._randomEdgePos(w, h, entry.topOnly);
      for (let i = 0; i < count; i++) {
        const ox = (i - (count - 1) / 2) * 30;
        const oy = (i % 2 === 0 ? -1 : 1) * 16;
        this._queueSpawnEnemy(
          'swarmer',
          anchor.x + ox,
          anchor.y + oy,
          {
            phase: i * 0.85,
            isElite: i === 0 && isElite,
            eliteTitle,
          },
          warning + i * 0.08
        );
      }
      return;
    }

    // Anchor the entire squad onto ONE readable corridor/lane rather than scattering all 4 sides
    const isAmbushEntry = Boolean(entry.ambushFlank) || this.waveManager?.encounterPattern === 'AMBUSH';
    const laneAnchor = isAmbushEntry && !entry.topOnly
      ? { x: Math.random() < 0.5 ? 28 : w - 28, y: 68 + Math.random() * Math.max(60, h * 0.30) }
      : this._randomEdgePos(w, h, entry.topOnly);
    const isSideLane = laneAnchor.x < 10 || laneAnchor.x > w - 10;
    if (isAmbushEntry && !entry.isBossSummon) {
      this.ambushEdgeTelegraph = {
        side: laneAnchor.x < w * 0.5 ? 'left' : 'right',
        y: Math.max(76, Math.min(h * 0.6, laneAnchor.y)),
        timer: 0.95,
        maxTimer: 0.95,
      };
      this.sound.playTelegraphWarning?.('charger');
      if (this._ambushStingWave !== (this.waveManager?.wave || 1)) {
        this._ambushStingWave = this.waveManager?.wave || 1;
        this.sound?.playArcadeStinger?.('warning');
        this.showArcadeCallout?.('⚠ AMBUSH INCOMING!', '#ff385c', 'FLANK SQUADS CLOSING FROM SIDES', 2.2);
      }
    }
    for (let i = 0; i < count; i++) {
      const spreadIdx = i - (count - 1) / 2;
      const sx = isSideLane
        ? laneAnchor.x
        : Math.max(32, Math.min(w - 32, laneAnchor.x + spreadIdx * 42));
      const sy = isSideLane
        ? Math.max(46, Math.min(h * 0.44, laneAnchor.y + spreadIdx * 34))
        : laneAnchor.y;
      this._queueSpawnEnemy(
        entry.type,
        sx,
        sy,
        {
          flankSide: i % 2 === 0 ? -1 : 1,
          isElite: i === 0 && isElite,
          eliteTitle,
        },
        warning + i * 0.08
      );
    }
  }

  _randomEdgePos(w, h, topOnly = false) {
    // In narrow portrait viewports, bias heavily toward top-lane entry so dodging stays fair horizontally
    const portraitTopBias = h > w * 1.15 && ((this.waveManager?.wave || 1) <= 1 || Math.random() < 0.80);
    return SpawnDirector.pickSafeEdgePos(w, h, this.player?.x, this.player?.y, topOnly || portraitTopBias, 165);
  }

  /**
   * Reference aim target for steady sensor orientation.
   * Prioritizes the Boss if present, or nearest active enemy.
   */
  _getTargetEnemyAngle() {
    const pl = this.player;
    if (!pl) return -Math.PI / 2;

    if (this.boss) {
      return Math.atan2(this.boss.y - pl.y, this.boss.x - pl.x);
    }

    let nearest = null;
    let nearestDistSq = Infinity;
    for (const e of this.enemies) {
      const dSq = distSq(pl.x, pl.y, e.x, e.y);
      if (dSq < nearestDistSq) {
        nearestDistSq = dSq;
        nearest = e;
      }
    }

    if (nearest) {
      return Math.atan2(nearest.y - pl.y, nearest.x - pl.x);
    }

    return -Math.PI / 2;
  }

  _getPlayerHurtRadius(pl = this.player) {
    if (!pl) return 13;
    const core = pl.hitboxRadius || 5.5;
    if (pl.isFocused) return core;
    return Math.max(core, (pl.radius || 14) - 1);
  }

  _resolveCollisions() {
    const pl = this.player;
    const useSpatialGrid = this.enemies.length >= 8 && this.projectiles.active.length >= 8;
    const gridCellSize = 96;
    const spatialCells = this._enemySpatialCells || (this._enemySpatialCells = new Map());
    if (useSpatialGrid) {
      for (const bucket of spatialCells.values()) {
        bucket.length = 0;
      }
      for (let ei = 0; ei < this.enemies.length; ei++) {
        const enemy = this.enemies[ei];
        if (!enemy || enemy.hp <= 0) continue;
        const cx = (enemy.x / gridCellSize) | 0;
        const cy = (enemy.y / gridCellSize) | 0;
        const cellKey = ((cx + 512) & 0x3ff) | (((cy + 512) & 0x3ff) << 10);
        let bucket = spatialCells.get(cellKey);
        if (!bucket) {
          bucket = [];
          spatialCells.set(cellKey, bucket);
        }
        bucket.push(enemy);
      }
    }

    // 1. Projectiles vs Entities
    for (const p of this.projectiles.active) {
      if (p.life <= 0) continue;

      if (p.isPlayer) {
        let consumed = false;

        // Check Boss Shield Nodes first, then Boss Core
        // Laser weapons deal +35% focused thermal penetration against heavy boss armor
        const effectiveBossDamage = p.kind === 'laser' ? p.damage * 1.35 : p.damage;

        if (this.boss) {
          const b = this.boss;

          // A. Oblivion Rail Destructible Side Turrets
          if (b.turrets) {
            for (const t of b.turrets) {
              if (!t.alive) continue;
              const tx = b.x + t.xOffset;
              const ty = b.y + t.yOffset;
              if (distSq(p.x, p.y, tx, ty) <= (p.radius + 18) ** 2) {
                p.life = 0;
                consumed = true;
                t.hp -= effectiveBossDamage;
                t.hitFlash = 0.08;
                this.particles.spawnSparks(p.x, p.y, '#ff385c', 6, 180);
                if (t.hp <= 0) {
                  t.alive = false;
                  this.particles.spawnExplosion(tx, ty, '#ff385c', 1.6);
                  this.particles.spawnPopup(tx, ty - 20, 'TURRET DESTROYED!', '#ff9f1c', 1.25);
                  this.sound.playExplosion(1.5);
                  if (b.turrets.every((other) => !other.alive)) {
                    b.staggerTimer = Math.max(b.staggerTimer || 0, 1.2);
                    b.triggerWeakPoint?.(3.2);
                    this.particles.spawnPopup(b.x, b.y - 36, '⚡ CORE STAGGERED! ⚡', '#ffd700', 1.35);
                  }
                  this._damageBossCore(200);
                }
                break;
              }
            }
          }

          // A2. Destructible Flank Pods (all non-Oblivion bosses)
          if (!consumed && b.subParts && b.subParts.length > 0) {
            for (const part of b.subParts) {
              if (!part.alive) continue;
              const px = b.x + part.xOffset;
              const py = b.y + part.yOffset;
              if (distSq(p.x, p.y, px, py) <= (p.radius + part.radius) ** 2) {
                p.life = 0;
                consumed = true;
                this.particles.spawnSparks(p.x, p.y, '#ff9f1c', 6, 180);
                this._damageBossSubPart(part, effectiveBossDamage);
                if (p.kind === 'missile') this._applyMissileSplash(p.x, p.y, p.damage);
                break;
              }
            }
          }

          // B. Helix Homing Plasma Orb
          if (!consumed && b.homingOrb) {
            const orb = b.homingOrb;
            if (distSq(p.x, p.y, orb.x, orb.y) <= (p.radius + orb.radius) ** 2) {
              p.life = 0;
              consumed = true;
              orb.hp -= effectiveBossDamage;
              this.particles.spawnSparks(p.x, p.y, '#f59e0b', 5, 160);
              if (orb.hp <= 0) {
                this.particles.spawnExplosion(orb.x, orb.y, '#f59e0b', 1.8);
                this.particles.spawnPopup(orb.x, orb.y - 20, 'ORB DESTROYED!', '#42ff9e', 1.2);
                this.sound.playExplosion(1.6);
                b.homingOrb = null;
              }
            }
          }

          // C. Vesper Echo Clones
          if (!consumed && b.echoClones && b.echoClones.length > 0) {
            for (let i = b.echoClones.length - 1; i >= 0; i--) {
              const clone = b.echoClones[i];
              if (distSq(p.x, p.y, clone.x, clone.y) <= (p.radius + 32) ** 2) {
                p.life = 0;
                consumed = true;
                this.particles.spawnSparks(p.x, p.y, '#c084fc', 8, 200);
                this.particles.spawnPopup(clone.x, clone.y - 15, 'DECOY DISSIPATED', '#c084fc', 1.1);
                b.echoClones.splice(i, 1);
                break;
              }
            }
          }

          // D. Rotating Shield Nodes (Fractal Warden & Dreadnought — Arc Rail deals +50% shield break)
          if (!consumed) {
            for (const node of b.shieldNodes) {
              if (!node.alive) continue;
              if (distSq(p.x, p.y, node.x, node.y) <= (p.radius + node.radius) ** 2) {
                p.life = 0;
                consumed = true;
                this.particles.spawnSparks(p.x, p.y, '#38f2ff', 6, 170);
                const nodeDmg = p.kind === 'laser' ? p.damage * 1.5 : effectiveBossDamage;
                this._damageBossNode(node, nodeDmg);
                if (p.kind === 'missile') this._applyMissileSplash(p.x, p.y, p.damage);
                break;
              }
            }
          }

          // E. Helix Segmented Curved Arc Shields
          if (!consumed && b.bossType === 'helix' && b.shieldSegments) {
            const hitAngle = Math.atan2(p.y - b.y, p.x - b.x);
            const hitDist = Math.hypot(p.x - b.x, p.y - b.y);
            if (hitDist <= b.shieldOrbitRadius + 14 && hitDist >= b.shieldOrbitRadius - 14) {
              for (const seg of b.shieldSegments) {
                const diff = Math.atan2(Math.sin(hitAngle - seg.angle), Math.cos(hitAngle - seg.angle));
                if (Math.abs(diff) <= seg.arc / 2) {
                  p.life = 0;
                  consumed = true;
                  this.particles.spawnSparks(p.x, p.y, '#f59e0b', 8, 220);
                  this.sound.playShieldDeflect?.();
                  b.shieldBoostTimer = 1.2;
                  break;
                }
              }
            }
          }

          // F. Boss Core & Telegraphed Weak-Point (2x Critical Hit)
          const wp = !consumed ? b.getWeakPointWorldPos?.() : null;
          const hitWeakPoint = Boolean(
            wp && wp.active && distSq(p.x, p.y, wp.x, wp.y) <= (p.radius + wp.radius) ** 2
          );
          if (
            !consumed &&
            (hitWeakPoint || distSq(p.x, p.y, b.x, b.y) <= (p.radius + b.radius) ** 2)
          ) {
            p.life = 0;
            consumed = true;
            this.particles.spawnSparks(
              p.x,
              p.y,
              hitWeakPoint ? '#ffd700' : b.accentColor || '#ff3df2',
              hitWeakPoint ? 9 : 5,
              hitWeakPoint ? 220 : 160
            );
            this.onCombatEvent({
              type: 'boss_hit',
              damage: hitWeakPoint ? effectiveBossDamage * 2.0 : effectiveBossDamage,
              isCrit: Boolean(p.isCrit || hitWeakPoint),
              isWeakPoint: hitWeakPoint,
              position: { x: p.x, y: p.y },
            });
            this.renderer.addShake(0, 1, hitWeakPoint ? 4.5 : 2.5);
            this._damageBossCore(
              hitWeakPoint ? effectiveBossDamage * 2.0 : effectiveBossDamage,
              hitWeakPoint ? { weakPoint: true, hitX: wp.x, hitY: wp.y } : undefined
            );
            if (p.kind === 'missile') this._applyMissileSplash(p.x, p.y, p.damage);
          }
        }

        // Golden Courier Loot Target Check
        if (!consumed && this.goldenCourier) {
          const gc = this.goldenCourier;
          if (distSq(p.x, p.y, gc.x, gc.y) <= (p.radius + gc.radius) ** 2) {
            p.life = 0;
            consumed = true;
            this.particles.spawnSparks(p.x, p.y, '#fbbf24', 6, 180);
            this._damageGoldenCourier(effectiveBossDamage);
            if (p.kind === 'missile') this._applyMissileSplash(p.x, p.y, p.damage);
          }
        }
        // Mystery Salvage Crate Target Check
        if (!consumed && this.mysteryCrate) {
          const mc = this.mysteryCrate;
          if (distSq(p.x, p.y, mc.x, mc.y) <= (p.radius + mc.radius) ** 2) {
            p.life = 0;
            consumed = true;
            this.particles.spawnSparks(p.x, p.y, '#38f2ff', 6, 180);
            this._damageMysteryCrate(effectiveBossDamage);
            if (p.kind === 'missile') this._applyMissileSplash(p.x, p.y, p.damage);
          }
        }
        // Volatile Crystal Meteor, Fuel Barrel & Cryo Barrel Target Check
        if (!consumed && this.envHazards && this.envHazards.length > 0) {
          for (let hi = this.envHazards.length - 1; hi >= 0; hi--) {
            const hz = this.envHazards[hi];
            if ((hz.kind !== 'crystal_meteor' && hz.kind !== 'fuel_barrel' && hz.kind !== 'cryo_barrel') || hz.warnTimer > 0) continue;
            if (distSq(p.x, p.y, hz.x, hz.y) <= (p.radius + hz.radius) ** 2) {
              p.life = 0;
              consumed = true;
              this.particles.spawnSparks(p.x, p.y, hz.kind === 'cryo_barrel' ? '#7df9ff' : hz.kind === 'fuel_barrel' ? '#f97316' : '#38f2ff', 5, 170);
              this._damageCrystalMeteor(hi, effectiveBossDamage);
              if (p.kind === 'missile') this._applyMissileSplash(p.x, p.y, p.damage);
              break;
            }
          }
        }
        if (consumed) continue;

        // Check Regular Enemies (Uniform Spatial Grid broad-phase when busy, direct scan when sparse)
        const applyRegularEnemyHit = (e, enemyIndexHint = -1) => {
          if (p.pierce && p.pierce > 0) {
            p.pierce -= 1;
          } else {
            p.life = 0;
          }
          if (p.isCrit) {
            this.particles.spawnSparks(p.x, p.y, '#ffd700', 10, 240, 2.3);
            this.particles.spawnShockwave(e.x, e.y, '#ffd700', 28, 1.8);
          }
          if (p.kind === 'missile') {
            this.onEnemyHit(e, p);
            this._applyMissileSplash(p.x, p.y, p.damage);
          } else {
            const hitAngle = Math.atan2(p.vy, p.vx);
            let effDmg = p.damage;
            if (this.waveManager?.activeWeather?.id === 'solar_overcharge') {
              effDmg = Math.round(effDmg * 1.2);
            }
            if (p.kind === 'laser' && e.shieldHp > 0) {
              effDmg = Math.round(p.damage * 1.5);
            } else if (p.kind === 'shotgun') {
              if (e.type === 'swarmer' || e.type === 'splitter' || e.type === 'mine_layer') {
                effDmg = Math.round(p.damage * 1.25);
              }
              e.y -= 8;
            }
            const res = e.takeDamage(effDmg, hitAngle);
            this.onEnemyHit(e, p, { ...res, effectiveDamage: effDmg });
            if (res.killed || (typeof res === 'boolean' && res)) {
              const killIdx = enemyIndexHint >= 0 && this.enemies[enemyIndexHint] === e
                ? enemyIndexHint
                : this.enemies.indexOf(e);
              if (killIdx !== -1) this._handleEnemyKilled(killIdx);
            }
            if (!p._isRefracted && this.activeSynergies?.has('PRISM_REFRACTOR')) {
              const refA = hitAngle + (Math.random() < 0.5 ? 0.42 : -0.42);
              const refP = this.projectiles.acquire();
              initProjectile(refP, {
                x: p.x,
                y: p.y,
                vx: Math.cos(refA) * 640,
                vy: Math.sin(refA) * 640,
                angle: refA,
                damage: Math.max(6, Math.round(effDmg * 0.45)),
                isPlayer: true,
                kind: 'laser',
                color: '#38f2ff',
                pierce: 0,
                _isRefracted: true,
              });
            }
          }
        };

        if (useSpatialGrid) {
          const pcx = (p.x / gridCellSize) | 0;
          const pcy = (p.y / gridCellSize) | 0;
          const queryId = (this._enemyGridQueryId = ((this._enemyGridQueryId || 0) + 1) | 0);
          let hitStopDone = false;
          for (let dx = -1; dx <= 1 && !hitStopDone; dx++) {
            for (let dy = -1; dy <= 1 && !hitStopDone; dy++) {
              const cellKey = ((pcx + dx + 512) & 0x3ff) | (((pcy + dy + 512) & 0x3ff) << 10);
              const bucket = spatialCells.get(cellKey);
              if (!bucket || bucket.length === 0) continue;
              for (let bi = 0; bi < bucket.length; bi++) {
                const e = bucket[bi];
                if (!e || e.hp <= 0 || e._gridQueryId === queryId) continue;
                e._gridQueryId = queryId;
                if (distSq(p.x, p.y, e.x, e.y) <= (p.radius + e.radius + 2) ** 2) {
                  applyRegularEnemyHit(e, -1);
                  hitStopDone = true;
                  break;
                }
              }
            }
          }
        } else {
          for (let i = this.enemies.length - 1; i >= 0; i--) {
            const e = this.enemies[i];
            if (!e) continue;
            if (distSq(p.x, p.y, e.x, e.y) <= (p.radius + e.radius + 2) ** 2) {
              applyRegularEnemyHit(e, i);
              break;
            }
          }
        }
      } else {
        // Enemy projectile vs Player or Asteroid Cover
        let absorbed = false;
        for (let i = this.enemies.length - 1; i >= 0; i--) {
          const e = this.enemies[i];
          if (!e) continue;
          if (e.type === 'asteroid' && distSq(p.x, p.y, e.x, e.y) <= (p.radius + e.radius) ** 2) {
            p.life = 0;
            absorbed = true;
            this.particles.spawnSparks(p.x, p.y, e.color, 4, 140);
            const res = e.takeDamage(p.damage);
            if (res.killed || (typeof res === 'boolean' && res)) {
              this._handleEnemyKilled(i);
            }
            break;
          }
        }
        if (!absorbed) {
          const dSq = distSq(p.x, p.y, pl.x, pl.y);
          if (pl.isDashing && dSq <= 36 * 36) {
            p.life = 0;
            const cancelPts = 15 * Math.max(1, this.combo || 1);
            this.score += cancelPts;
            this.coinsEarnedThisRun = (this.coinsEarnedThisRun || 0) + 5;
            Storage.addScrap?.(5);
            this.addFever?.(5);
            this._dashCancelCountRun = (this._dashCancelCountRun || 0) + 1;
            if (this._dashCancelCountRun % 4 === 0) this.addTsarChargeProgress?.(1);
            this.addStylePoints?.(4);
            pl.dashSurgeTimer = Math.max(pl.dashSurgeTimer || 0, 2.5);
            const nowCancelMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
            if (nowCancelMs >= (this._dashCancelFxUntil || 0)) {
              this._dashCancelFxUntil = nowCancelMs + 140;
              this.flashScreen('#38f2ff', 0.14, 0.20);
              this.renderer.addTrauma?.(0.20, 0, -1, 'high');
              this.sound.playShieldDeflect?.();
              this.sound.playGraze?.(0);
              this.particles.spawnShockwave(pl.x, pl.y, '#38f2ff', 58, 2.4);
            }
            if (!pl._dashSurgeNotified) {
              pl._dashSurgeNotified = true;
              this.particles.spawnPopup(pl.x, pl.y - 34, '⚡ +22% ROF & +5⬡/BULLET', '#38f2ff', 1.05);
            } else if (nowCancelMs >= (this._dashPhaseClearBannerAt || 0)) {
              this._dashPhaseClearBannerAt = nowCancelMs + 950;
              this.particles.spawnPopup(pl.x, pl.y - 32, '⚡ PHASE CLEAR! +5⬡', '#42ff9e', 1.08);
            }
            this.particles.spawnSparks(p.x, p.y, '#38f2ff', 7, 180, 1.7);
            if (nowCancelMs >= (this._dashCancelPopAt || 0)) {
              this._dashCancelPopAt = nowCancelMs + 480;
              this.particles.spawnPopup(p.x, p.y - 16, `⚡ CANCEL +${cancelPts} (+5⬡)`, '#7df9ff', 0.95, { bypassThrottle: true });
            }
            continue;
          }
          const hurtR = this._getPlayerHurtRadius(pl);
          const hasAtomDome = Boolean(pl.atomShieldActive || pl.atomShieldTimer > 0);
          const hitR = hasAtomDome ? Math.max(p.radius + hurtR, 38 + p.radius) : p.radius + hurtR;
          if (dSq <= hitR * hitR) {
            if (hasAtomDome) {
              p.life = 0;
              pl.atomShieldFlashTimer = 0.22;
              this.particles.spawnSparks(p.x, p.y, '#00ffff', 7, 190, 1.8);
              this.particles.spawnSparks(p.x, p.y, '#ffd700', 3, 130, 1.4);
              this.sound.playShieldDeflect?.();
              continue;
            }
            if (p.isTutorialBolt && this.dashTutorialActive) {
              p.life = 0;
              this.dashTutorialActive = false;
              this.dashTutorialDone = true;
              this.particles.spawnShockwave(pl.x, pl.y, '#38f2ff', 52, 1.8);
              this.showToast?.('💨 SAFE BUBBLE ABSORBED — NEXT TIME DASH THROUGH! ADVANCING TO ATOM', '#38f2ff', 2.4);
              if ((this.player?.nukeCount || 0) > 0 && (this.atomUsesThisRun || 0) === 0) {
                this.atomTutorialActive = true;
                this.atomTutorialTimer = 9.0;
              } else {
                this.tutorialCompleted = true;
                Storage.setTutorialCompleted?.(true);
              }
              continue;
            }
            const src =
              p.sourceName ||
              (p.kind === 'droplet' ? 'TITAN DREADNOUGHT VISOR' : 'HOSTILE PLASMA BOLT');
            if (this._damagePlayer(p.damage, p.x - pl.x, p.y - pl.y, src)) {
              p.life = 0;
            }
          } else if (
            !p.grazed &&
            dSq > (hurtR + 4) ** 2 &&
            dSq <= Math.max(28, p.radius + (pl.grazeRadius || 22)) ** 2 &&
            ((p.x - pl.x) * (p.vx || 0) + (p.y - pl.y) * (p.vy || 0)) >= 0
          ) {
            // Bullet hell graze system: near-miss grazes refund Dash, Atom cooldown & vent Weapon Heat (0.55s reward cooldown)
            p.grazed = true;
            const nowGrazeMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
            if (nowGrazeMs < (this._nearMissRewardCdUntil || 0)) {
              continue;
            }
            this._nearMissRewardCdUntil = nowGrazeMs + 550;
            this.nearMissCount = (this.nearMissCount || 0) + 1;
            this.addFever?.(12);
            this.flowStateTimer = Math.max(this.flowStateTimer || 0, 3.6);
            this.particles.spawnSparks(pl.x, pl.y, '#fde047', 4, 150, 1.8);
            if (this.particles.juiceLevel === 'full') {
              this.particles.spawnPopup(pl.x, pl.y - 26, '⚡ CLOSE!', '#fde047', 0.92, { priority: 'low', keepY: true });
            }
            if (this._isOnboardingRun && this._runTipsShown && !this._runTipsShown.has('dash_bullets')) {
              this._runTipsShown.add('dash_bullets');
              this.showToast?.('TIP: PHASE DASH [SHIFT / DOUBLE-TAP] CANCELS BULLETS!', '#67e8f9', 2.4);
            }
            const hasMagHarvest = Boolean(this.activeSynergies?.has('MAGNETIC_HARVEST'));
            pl.refundDashCooldown?.(hasMagHarvest ? 0.75 : 0.55);
            if (!this.grazeArcs) this.grazeArcs = [];
            if (this.grazeArcs.length >= 12) this.grazeArcs.shift();
            this.grazeArcs.push({ x1: pl.x, y1: pl.y, x2: p.x, y2: p.y, age: 0, maxAge: 0.24 });
            if (hasMagHarvest && this.powerUps) {
              for (const pu of this.powerUps) {
                const dxP = pl.x - pu.x;
                const dyP = pl.y - pu.y;
                const distP = Math.hypot(dxP, dyP);
                if (distP > 1 && distP <= 340) {
                  pu.x += (dxP / distP) * 90;
                  pu.y += (dyP / distP) * 90;
                }
              }
            }
            if ((pl.atomCooldown || 0) > 0) {
              pl.atomCooldown = Math.max(0, pl.atomCooldown - 0.75);
            } else {
              const curW = this.waveManager?.wave || 1;
              const budgetCap = pl.getAtomWaveBudgetCap?.(curW) ?? (curW <= 5 ? 1 : curW <= 10 ? 2 : curW <= 18 ? 3 : 4);
              const budgetOk = (pl.atomWaveUsed || 0) + (pl.nukeCount || 0) < budgetCap;
              if (budgetOk && (pl.nukeCount || 0) < (pl.atomMaxCharges || 2)) {
                pl.atomRegenTimer = (pl.atomRegenTimer || 0) + 0.75;
              }
            }
            if ((pl.weaponHeat || 0) > 0) {
              pl.weaponHeat = Math.max(0, pl.weaponHeat - 6.0);
              if (pl.isOverheated && pl.weaponHeat <= 35) pl.isOverheated = false;
            }
            if (this.nearMissCount % 4 === 0) {
              this.addTsarChargeProgress?.(1);
            }
            const grazePts = Math.max(25, 50 * this.combo);
            this.score += grazePts;
            this.comboTimer = Math.min(4.0, this.comboTimer + 0.35);
            this.particles.nearMiss?.(p.x, p.y);
            this.particles.spawnSparks((p.x + pl.x) * 0.5, (p.y + pl.y) * 0.5, '#ffbe4d', 6, 175, 1.5);
            this._spawnHudFlyer?.(pl.x, pl.y - 20, 'score', '#ffbe4d');
            this.flashScreen('#ffbe4d', 0.055, 0.16);
            this.renderer.addShake(p.x - pl.x, p.y - pl.y, 2.8, 'high');
            const grazePan = Math.max(-0.6, Math.min(0.6, (p.x / Math.max(1, this.renderer?.width || 640) - 0.5) * 1.2));
            this.sound.playGraze?.(grazePan);
            // Asphalt-style near-miss micro-punch: light camera kick, brief chromatic rim & light haptic tick
            this.chromaticTimer = Math.max(this.chromaticTimer || 0, 0.14);
            this.renderer?.addTrauma?.(0.11);
            this.triggerHaptic?.(10);
            this.addStylePoints?.(6);
            this._nearMissStreak = (this._nearMissStreak || 0) + 1;
            this._nearMissStreakTimer = 4.2;
            if (this._nearMissStreak >= 3) {
              this._nearMissStreak = 0;
              this.bonusScrapEarned = (this.bonusScrapEarned || 0) + 12;
              this.coinsEarnedThisRun = (this.coinsEarnedThisRun || 0) + 12;
              pl.heal?.(4);
              this.particles.spawnPopup(pl.x, pl.y - 54, '⚡ 3x GRAZE +12⬡', '#42ff9e', 1.24, { bypassThrottle: true });
              this.particles.spawnShockwave?.(pl.x, pl.y, '#42ff9e', 34, 1.8);
              this.sound.playPowerUp?.(1);
            } else {
              this.particles.spawnPopup(pl.x, pl.y - 38, `⚡ NEAR MISS! +${grazePts}`, '#ffbe4d', 1.24, { bypassThrottle: true });
            }
            if (this.nearMissCount % 10 === 0) {
              this.bonusScrapEarned = (this.bonusScrapEarned || 0) + 15;
              pl.applyPowerUp?.('overdrive');
            }
          }
        }
      }
    }

    // 2. Enemy Body Collisions vs Player (+ closing proximity bump warning cue)
    if ((this._nearCollisionWarnCd || 0) > 0) {
      this._nearCollisionWarnCd = Math.max(0, this._nearCollisionWarnCd - (typeof worldDt === 'number' ? worldDt : 0.016));
    }
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e) continue;
      const dSqE = distSq(e.x, e.y, pl.x, pl.y);
      const warnDist = (e.radius || 14) + (pl.radius || 14) + 42;
      if (
        (this._nearCollisionWarnCd || 0) <= 0 &&
        !pl.isInvulnerable &&
        dSqE > (e.radius + pl.radius - 2) ** 2 &&
        dSqE <= warnDist * warnDist
      ) {
        const closingDot = (pl.x - e.x) * (e.vx || 0) + (pl.y - e.y) * (e.vy || 0);
        if (closingDot > 0) {
          this._nearCollisionWarnCd = 0.85;
          this.particles.spawnShockwave(e.x, e.y, '#ffbe4d', (e.radius || 14) + 18, 1.8);
          this.particles.spawnPopup(e.x, e.y - 18, '⚠ DODGE!', '#ffbe4d', 0.88);
          this.sound.playTelegraphWarning?.('charger');
        }
      }
      if (dSqE <= (e.radius + pl.radius - 2) ** 2) {
        if (e.opts?.passiveBonus) {
          continue; // Zero-risk Challenging Stage bonus convoy cannot damage player
        }
        if (pl.atomShieldActive || pl.atomShieldTimer > 0) {
          // Atom barrier vaporizes colliding enemy on impact
          this.particles.spawnSparks(e.x, e.y, '#00ffff', 14, 260, 2.4);
          this.particles.spawnShockwave(e.x, e.y, '#ffd700', 50, 1.8);
          this.sound.playShieldDeflect?.();
          this._handleEnemyKilled(i, false);
          continue;
        }
        const src =
          e.type === 'charger' ? 'CHARGER DOCKING RAM' : `${e.type.toUpperCase()} HULL IMPACT`;
        const contactDmg = e.contactDamage || 16;
        if (this._damagePlayer(contactDmg, e.x - pl.x, e.y - pl.y, src)) {
          this.particles.spawnExplosion(e.x, e.y, e.color, 0.9);
          this.enemies.splice(i, 1);
        }
      }
    }

    // 3. Boss Body, Beams & Ring Collisions vs Player
    if (this.boss) {
      const b = this.boss;
      // Boss Body ram
      if (distSq(b.x, b.y, pl.x, pl.y) <= (b.radius + pl.radius) ** 2) {
        const ramDmg = b.chargeState === 'dash' ? 38 : 28;
        this._damagePlayer(
          ramDmg,
          b.x - pl.x,
          b.y - pl.y,
          b.chargeState === 'dash' ? 'TITAN CHARGE RUSH' : 'DREADNOUGHT HULL RAM'
        );
      }

      // Boss Rotating / Focused Energy Beams vs Player (skip non-damaging telegraphs)
      if (b.activeBeams && b.activeBeams.length > 0 && !pl.isInvulnerable) {
        const hurtR = this._getPlayerHurtRadius(pl);
        for (const beam of b.activeBeams) {
          if (beam.isTelegraph) continue;
          const dSq = pointToSegDistSq(pl.x, pl.y, beam.startX, beam.startY, beam.endX, beam.endY);
          const hitR = beam.width / 2 + hurtR;
          if (dSq <= hitR * hitR) {
            this._damagePlayer(27, pl.x - b.x, pl.y - b.y, 'TITAN ENERGY SWEEP');
            break;
          }
        }
      }

      // Boss Vesper Fading Afterimages vs Player (light damage if touched)
      if (b.afterimages && b.afterimages.length > 0 && !pl.isInvulnerable) {
        for (const img of b.afterimages) {
          if (distSq(pl.x, pl.y, img.x, img.y) <= (img.radius * 0.7 + pl.radius) ** 2) {
            this._damagePlayer(15, img.x - pl.x, img.y - pl.y, 'VESPER PHASE AFTERIMAGE');
            break;
          }
        }
      }

      // Boss Helix Residual Damaging Arcs vs Player
      if (b.lingeringArcs && b.lingeringArcs.length > 0 && !pl.isInvulnerable) {
        for (const la of b.lingeringArcs) {
          const d = Math.hypot(pl.x - la.x, pl.y - la.y);
          if (Math.abs(d - la.radius) <= 12) {
            const pAngle = Math.atan2(pl.y - la.y, pl.x - la.x);
            const diff = Math.atan2(Math.sin(pAngle - la.angle), Math.cos(pAngle - la.angle));
            if (Math.abs(diff) <= la.arc / 2) {
              this._damagePlayer(21, pl.x - la.x, pl.y - la.y, 'HELIX RESIDUAL PULSE ARC');
              break;
            }
          }
        }
      }

      // Boss Oblivion Rail Lingering Plasma Pools vs Player
      if (b.plasmaPools && b.plasmaPools.length > 0 && !pl.isInvulnerable) {
        const hurtR = this._getPlayerHurtRadius(pl);
        for (const pool of b.plasmaPools) {
          if (distSq(pl.x, pl.y, pool.x, pool.y) <= (pool.radius + hurtR) ** 2) {
            this._damagePlayer(12, pl.x - pool.x, pl.y - pool.y, 'OBLIVION PLASMA POOL');
            break;
          }
        }
      }

      // Boss Expanding Energy Ring vs Player (must Phase Dash through!)
      if (b.expandingRing && b.expandingRing.active && !pl.isInvulnerable) {
        const ringDist = Math.hypot(pl.x - b.x, pl.y - b.y);
        if (Math.abs(ringDist - b.expandingRing.radius) <= 14) {
          this._damagePlayer(33, pl.x - b.x, pl.y - b.y, 'OVERLORD EXPANDING RING');
        }
      }

      // Boss Vesper Slow Trail vs Player
      if (b.slowTrails && b.slowTrails.length > 0) {
        for (const st of b.slowTrails) {
          if (pointToSegDistSq(pl.x, pl.y, st.x1, st.y1, st.x2, st.y2) <= (pl.radius + 12) ** 2) {
            pl.speedMultiplier = 0.55;
            this.particles.spawnSparks(pl.x, pl.y, '#c084fc', 2, 80);
            break;
          }
        }
      }

      // Boss Helix Homing Orb vs Player
      if (b.homingOrb && !pl.isInvulnerable) {
        if (distSq(pl.x, pl.y, b.homingOrb.x, b.homingOrb.y) <= (pl.radius + b.homingOrb.radius) ** 2) {
          this._damagePlayer(28, b.homingOrb.x - pl.x, b.homingOrb.y - pl.y, 'HELIX OVERCHARGE ORB');
          this.particles.spawnExplosion(b.homingOrb.x, b.homingOrb.y, '#f59e0b', 1.8);
          b.homingOrb = null;
        }
      }

      // Boss Oblivion Rail Sweeping Charge Beam vs Player
      if (b.chargeBeam && b.chargeBeam.state === 'firing' && !pl.isInvulnerable) {
        if (Math.abs(pl.x - b.chargeBeam.x) <= b.chargeBeam.width / 2 + 5 && pl.y >= b.y + 20) {
          this._damagePlayer(30, 0, 1, 'OBLIVION SWEEPING CHARGE BEAM');
        }
      }
    }

    // 4. Player vs PowerUps (slightly broader pickup comfort on first 3 runs)
    const novicePullBonus = (Storage.getCareerStats?.()?.totalRuns || 0) < 3 ? 22 : 0;
    for (let i = this.powerUps.length - 1; i >= 0; i--) {
      const pu = this.powerUps[i];
      if (distSq(pu.x, pu.y, pl.x, pl.y) <= (pu.radius + pl.radius + 6 + novicePullBonus) ** 2) {
        const res = pl.applyPowerUp(pu.type, this.waveManager?.wave || 1);
        if (this.tutorialStep === 1) this.tutorialStep = 2;
        const cfg = PowerUp.CONFIG[pu.type];
        const iconMap = {
          shield: '🛡', heal: '💚', overdrive: '⚡', rapid: '🔥', speed: '»',
          spread: '⑂', missile: '🚀', laser: '🔦', bomb: '⚛', double_fire: '🔥',
          coin: '🪙', magnet: '🧲', drone: '🛸',
        };
        const pIcon = iconMap[pu.type] || '✦';
        this.levelOrbsCollected = (this.levelOrbsCollected || 0) + 1;
        this.score += res.bonusScore * this.combo;
        if (res.creditsBonus) {
          this.bonusScrapEarned = (this.bonusScrapEarned || 0) + res.creditsBonus;
          this.coinsEarnedThisRun = (this.coinsEarnedThisRun || 0) + res.creditsBonus;
          if (!this._tipFirstScrapShown && (Storage.getCareerStats?.()?.totalRuns || 0) < 2) {
            this._tipFirstScrapShown = true;
            this.showToast?.('⬡ SCRAP EARNED — SPEND IN HANGAR TO UPGRADE YOUR SHIP', '#fbbf24', 2.4, { queueIfBusy: true });
          }
        }
        this.particles.spawnShockwave(pu.x, pu.y, cfg.color, 54, 2.5);
        this.particles.spawnSparks?.(pu.x, pu.y, cfg.color || '#38f2ff', 6, 175, 1.9);
        const isEarlyScrapPop = (pu.type === 'coin' || Boolean(res.creditsBonus)) && (this._scrapPopCount || 0) < 3;
        if (isEarlyScrapPop) {
          this._scrapPopCount = (this._scrapPopCount || 0) + 1;
          this.particles.spawnPopup(
            pl.x,
            pl.y - 38,
            `🪙 SCRAP +${res.creditsBonus || 15} ⬡`,
            '#fbbf24',
            1.34,
            { priority: 'medium', keepY: true }
          );
        } else {
          this.particles.spawnPopup(pl.x, pl.y - 34, `${pIcon} ${res.label}`, cfg.color, 1.15);
        }
        if (res.isFullHealBonus) {
          this.sound.playPrioritySfx?.(() => this.sound.playArcadeStinger?.('shield_recovered', { gainScale: 0.6 }), { priority: 1 });
        } else if (pu.type === 'double') {
          this.sound.playPrioritySfx?.(() => this.sound.playArcadeStinger?.('weapon_max'), { priority: 1 });
          this.onHudSync?.();
        } else {
          this.sound.playPowerUp(this.combo);
        }
        this.powerUps.splice(i, 1);
        if (res.storedBomb || res.triggerBomb || res.isRiskBait || pu.type === 'heal' || pu.type === 'overdrive' || pu.type === 'laser') {
          this.pickupEdgeGlow = { timer: 0.52, maxTimer: 0.52, color: cfg?.color || '#38f2ff' };
          this.triggerHaptic(res.storedBomb || res.isRiskBait || pu.type === 'heal' ? 22 : 12);
        } else {
          this.triggerHaptic(10);
        }
        const careerRunsNow = Storage.getCareerStats?.()?.totalRuns || 0;
        if (!this._tipFirstCoinShown && pu.type === 'coin' && careerRunsNow <= 4 && !this.isTestFlight) {
          this._tipFirstCoinShown = true;
          this.showToast?.('🪙 COIN +15 CR — Spend Scrap in Hangar to unlock Weapons & Cores!', '#fbbf24', 2.2);
        }
        if (!this._tipFirstAtomShown && pu.type === 'bomb' && !this.isTestFlight) {
          this._tipFirstAtomShown = true;
          this.showToast?.('⚛ ATOM ARMED — Hold for Boss Bombs or clear dense salvos!', '#a855f7', 2.4);
        }
        if (res.storedBomb) {
          this.onHudSync?.();
        }
        if (res.triggerBomb) {
          this._triggerAtomicBomb();
        }
        if (res.isRiskBait) {
          // Risk/Reward Orb: draws hostiles & triggers a 2-ship hunter intercept flank
          const rw = this.renderer.width;
          const rh = this.renderer.height;
          this._spawnWaveEntry({ type: 'swarmer', count: 2, formation: 'v-shape', delay: 0.35 }, rw, rh);
        }
      }
    }
  }

  _damageBossNode(node, amount) {
    if (!this.boss || !node.alive) return;
    if (this.boss.damageNode(node, amount)) {
      this.particles.spawnExplosion(node.x, node.y, '#38f2ff', 1.3);
      this.particles.spawnPopup(node.x, node.y - 12, 'SHIELD DOWN', '#38f2ff', 1.1);
      this.renderer.addShake(node.x - this.player.x, node.y - this.player.y, 9);
      this.loop.triggerHitStop(2);
      this.sound.playExplosion(1.3);
      this._awardPoints(350, node.x, node.y);

      // Bullet cancel shockwave around shattered node
      for (const p of this.projectiles.active) {
        if (!p.isPlayer && p.life > 0 && distSq(p.x, p.y, node.x, node.y) <= 140 * 140) {
          p.life = 0;
          this.particles.spawnSparks(p.x, p.y, '#38f2ff', 3, 90, 1.5);
        }
      }
      if ((this.boss.activeShieldCount || 0) === 0) {
        this.boss.triggerWeakPoint?.(3.0);
      }
    }
  }

  _damageBossSubPart(part, amount) {
    if (!this.boss || !part || !part.alive) return;
    const px = this.boss.x + part.xOffset;
    const py = this.boss.y + part.yOffset;
    const res = this.boss.damageSubPart(part, amount);
    if (res.destroyed) {
      this.particles.spawnExplosion(px, py, '#ff9f1c', 1.45);
      this.particles.spawnPopup(px, py - 16, 'POD SHATTERED! +35 ⬡', '#fbbf24', 1.18);
      this.renderer.addShake(px - this.player.x, py - this.player.y, 9);
      this.loop.triggerHitStop(2);
      this.sound.playExplosion(1.35);
      Storage.addScrap?.(35);
      Storage.recordDailyBountyProgress?.('pods', 1);
      this.addFever?.(15);
      this._awardPoints(350, px, py);
      this.particles.spawnPopup(px, py - 24, '⚙ HARDPOINT DESTROYED! +350', '#fbbf24', 1.18);

      for (const p of this.projectiles.active) {
        if (!p.isPlayer && p.life > 0 && distSq(p.x, p.y, px, py) <= 110 * 110) {
          p.life = 0;
          this.particles.spawnSparks(p.x, p.y, '#fbbf24', 3, 95, 1.4);
        }
      }
      if (res.allSubPartsBroken && this.boss) {
        this.particles.spawnPopup(
          this.boss.x,
          this.boss.y - (this.boss.radius || 38) - 24,
          '⚡ WEAK POINT EXPOSED (2X)! ⚡',
          '#ffd700',
          1.35
        );
      }
      if (this.boss) {
        this._damageBossCore(Math.round(Math.max(150, this.boss.maxHp * 0.04)));
      }
    }
  }

  _handleBossEvent(evt) {
    if (!evt) return;
    if (evt.type === 'telegraph') {
      this.sound.playTelegraphWarning?.(evt.style || 'charger');
    } else if (evt.type === 'laser_beam') {
      this.sound.playLaserBeam?.();
    } else if (evt.type === 'dash') {
      this.sound.playDash?.();
    } else if (evt.type === 'boss_nova') {
      this.particles.spawnShockwave(evt.x, evt.y, '#00ffe5', 220, 4.5);
      this.renderer.addShake(0, 1, 12);
      this.sound.playExplosion?.(1.8);
    } else if (evt.type === 'swarm_warning') {
      if (!this.boss) {
        this.sound.playTelegraphWarning?.('sniper');
      }
    } else if (evt.type === 'boss_gravity_well') {
      const rw = Math.max(320, this.renderer.width || 640);
      const rh = Math.max(240, this.renderer.height || 480);
      this.envHazards.push({
        kind: 'gravity_pulse',
        x: Math.max(70, Math.min(rw - 70, evt.x || rw / 2)),
        y: Math.max(120, Math.min(rh - 110, evt.y || rh * 0.6)),
        radius: 135,
        warnTimer: 1.2,
        maxWarn: 1.2,
        activeTimer: 2.5,
        pullOut: false,
        color: '#a855f7',
      });
      this.sound.playTelegraphWarning?.('sniper');
    } else if (evt.type === 'boss_gravity_pull') {
      if (this.player) {
        const dx = (evt.x ?? this.player.x) - this.player.x;
        const dy = (evt.y ?? this.player.y) - this.player.y;
        const dist = Math.hypot(dx, dy) || 1;
        const pull = Math.min(260, evt.strength || 150);
        this.player.vx += (dx / dist) * pull;
        this.player.vy += (dy / dist) * pull;
        this.particles.spawnShockwave(evt.x ?? this.player.x, evt.y ?? this.player.y, '#7c3aed', 90, 2.5);
      }
    } else if (evt.type === 'boss_lane_sweep') {
      const rw = Math.max(320, this.renderer.width || 640);
      const rh = Math.max(240, this.renderer.height || 480);
      if (!this.envHazards) this.envHazards = [];
      this.envHazards.push({
        kind: 'laser_sweep',
        isHorizontal: true,
        pos: Math.round(rh * (0.48 + Math.random() * 0.28)),
        width: 26,
        warnTimer: 1.15,
        activeTimer: 1.35,
        damage: 20,
        color: evt.color || '#38f2ff',
      });
      this.sound.playTelegraphWarning?.('sniper');
    } else if (evt.type === 'boss_thermal_zone') {
      const rw = Math.max(320, this.renderer.width || 640);
      const rh = Math.max(240, this.renderer.height || 480);
      this.dangerZones.push({
        x: Math.max(60, Math.min(rw - 60, evt.x || rw / 2)),
        y: Math.max(110, Math.min(rh - 90, evt.y || rh * 0.65)),
        radius: 64,
        timer: 1.15,
        maxTimer: 1.15,
        damage: 20,
        color: '#f97316',
      });
      this.sound.playTelegraphWarning?.('charger');
    } else if (evt.type === 'boss_overdrive') {
      this.particles.spawnShockwave(evt.x, evt.y, '#ff385c', 260, 5.0);
      this.flashScreen('#ff385c', 0.14, 0.32);
      this.renderer.addShake(0, 1, 16);
      this.showToast('☠ AETHER PRIME // FINAL OVERDRIVE UNLEASHED ☠', '#ff385c', 2.6);
      this.sound.playBossSting?.(false);
    } else if (evt.type === 'boss_bomb_telegraph') {
      this._clearArenaForBossBomb();
      this._doomsdayBannerTimer = 1.5;
      this.sound.playTelegraphWarning?.('sniper');
      this.sound.playBombApproachBeep?.(0.85);
      this.particles.spawnShockwave(evt.x, evt.y, '#ff2d4a', 130, 3.6);
      if (!this._bossBombPrimerGranted && this.player && (this.player.nukeCount || 0) <= 0) {
        this._bossBombPrimerGranted = true;
        this.player.nukeCount = 1;
        this.player.atomCooldown = 0;
        this.sound?.playAtomReady?.();
        this.particles.spawnPopup(this.player.x, this.player.y - 44, '⚛ +1 ATOM PRIMER [SPACE]!', '#38f2ff', 1.25, { priority: 'critical' });
        this.onHudSync?.();
      }
      if (!Storage.isBombTipSeen?.()) {
        this.bossBombHintTimer = 6.0;
        Storage.setBombTipSeen?.(true);
      }
    } else if (evt.type === 'boss_bomb_throw') {
      this._clearArenaForBossBomb();
      const rw = Math.max(320, this.renderer.width || 640);
      const rh = Math.max(240, this.renderer.height || 480);
      const startX = Math.max(40, Math.min(rw - 40, evt.x ?? rw * 0.5));
      const startY = Math.max(48, Math.min(rh * 0.55, evt.y ?? 140));
      const aimX = Math.max(36, Math.min(rw - 36, evt.targetX ?? this.player?.x ?? rw * 0.5));
      if (!this.bossBombs) this.bossBombs = [];
      const curWave = this.waveManager?.wave || 1;
      const isSecondThrow = evt.remainingBombs === 0;
      const variant = (this.boss?.bossType === 'oblivion_rail' || curWave >= 15) && !isSecondThrow
        ? 'vortex'
        : (curWave >= 7 || isSecondThrow)
          ? 'seeker'
          : 'standard';
      const flightTime = variant === 'vortex' ? 3.65 : variant === 'seeker' ? 4.15 : 4.8;
      const gravity = Math.max(38, Math.min(68, rh * (variant === 'vortex' ? 0.105 : variant === 'seeker' ? 0.095 : 0.084)));
      const vx = Math.max(-130, Math.min(130, (aimX - startX) / flightTime));
      const vy = variant === 'vortex' ? -68 : -82;
      this.bossBombs.push({
        x: startX,
        y: startY,
        vx,
        vy,
        gravity,
        radius: 22,
        angle: 0,
        spin: (vx >= 0 ? 1 : -1) * 3.0,
        age: 0,
        variant,
        crackHp: 180,
        maxCrackHp: 180,
        parried: false,
        sparkTimer: 0,
        deflectToastCooldown: 0,
      });
      this.sound.playDash?.();
      this.sound.playTelegraphWarning?.('charger');
      this.particles.spawnExplosion(startX, startY, '#ff6a00', 1.2);
      const bombPopup = variant === 'seeker'
        ? '💣 SEEKER BOMB — DODGE OR ATOM!'
        : variant === 'vortex'
          ? '💣 VORTEX BOMB — DODGE OR ATOM!'
          : '💣 INCOMING BOMB — DODGE OR USE ATOM!';
      this.particles.spawnPopup(startX, startY - 26, bombPopup, '#ff385c', 1.45);
      if (this._isOnboardingRun && this._runTipsShown && !this._runTipsShown.has('atom_bomb')) {
        this._runTipsShown.add('atom_bomb');
        this.showToast?.('TIP: FIRE ATOM [SPACE] TO SHATTER FALLING BOSS BOMBS!', '#fbbf24', 2.6);
      }
      this.onHudSync?.();
    }
  }

  isBossBombActive() {
    return Boolean(
      (this.boss && (this.boss._bossBombTelegraph || 0) > 0) ||
      (this.bossBombs && this.bossBombs.length > 0)
    );
  }

  _clearNonBossEnemiesForBoss() {
    if (this.enemies && this.enemies.length > 0) {
      for (const e of this.enemies) {
        this.particles?.spawnSparks?.(e.x, e.y, e.color || '#38f2ff', 5, 120, 1.2);
      }
      this.enemies.length = 0;
    }
    if (this.spawnPortals) this.spawnPortals.length = 0;
  }

  _clearArenaForBossBomb() {
    if (this.enemies && this.enemies.length > 0) {
      for (const e of this.enemies) {
        this.particles?.spawnSparks?.(e.x, e.y, e.color || '#38f2ff', 6, 130, 1.3);
      }
      this.enemies.length = 0;
    }
    if (this.spawnPortals) this.spawnPortals.length = 0;
    if (this.dangerZones) this.dangerZones.length = 0;
    if (this.envHazards) this.envHazards.length = 0;
    this.projectiles?.update?.((p) => Boolean(p.isPlayer));
    if (this.boss) {
      if (this.boss.activeBeams) this.boss.activeBeams.length = 0;
      if (this.boss.residualShards) this.boss.residualShards.length = 0;
      if (this.boss.lingeringArcs) this.boss.lingeringArcs.length = 0;
      if (this.boss.plasmaPools) this.boss.plasmaPools.length = 0;
    }
  }

  neutralizeBossBombsInRadius(cx, cy, r = Infinity, label = '⚛ BOSS BOMB DESTROYED BY ATOM! ⚛') {
    if (!this.bossBombs || this.bossBombs.length === 0) return 0;
    let cleared = 0;
    const isAtomClear = String(label).includes('ATOM');
    for (let i = this.bossBombs.length - 1; i >= 0; i--) {
      const bomb = this.bossBombs[i];
      if (!bomb) continue;
      const hit = r === Infinity || distSq(bomb.x, bomb.y, cx, cy) <= (r + (bomb.radius || 22) + 36) ** 2;
      if (!hit) continue;
      this.bossBombs.splice(i, 1);
      cleared += 1;
      const bonusPts = (isAtomClear ? 1200 : 750) * Math.max(1, this.combo || 1);
      this.particles.spawnShockwave(bomb.x, bomb.y, '#00ffff', 170, 3.6);
      this.particles.spawnExplosion(bomb.x, bomb.y, '#ffbe4d', 2.0);
      this.particles.spawnPopup(bomb.x, bomb.y - 26, `${label} +${bonusPts}`, '#42ff9e', 1.45);
      this.sound.playExplosion?.(1.5);
      this.sound.playBombDefusalChime?.();
      this.score += bonusPts;
      this.addStylePoints?.(isAtomClear ? 14 : 8);
      Storage.recordDailyBountyProgress?.('bombs', 1);
      if (isAtomClear) {
        this.bossBombsNeutralizedThisRun = (this.bossBombsNeutralizedThisRun || 0) + 1;
        this.waveBossBombsNeutralized = (this.waveBossBombsNeutralized || 0) + 1;
        Storage.recordDailyBountyProgress?.('atom_bombs', 1);
      }
    }
    if (cleared > 0) {
      if (isAtomClear) {
        if (this.player) {
          this.player.atomCooldown = Math.max(0, (this.player.atomCooldown || 0) - 1.5);
        }
        this.addTsarChargeProgress?.(4 * cleared);
        this.showToast?.(`⚛ BOSS BOMB NEUTRALIZED — PERFECT TIMING! +${(1200 * Math.max(1, this.combo || 1)).toLocaleString('en-IN')} PTS!`, '#42ff9e', 2.2);
      }
      this.onHudSync?.();
    }
    return cleared;
  }

  _updateBossBombs(dt, w, h) {
    if (!this.bossBombs || this.bossBombs.length === 0) return;
    if (this.enemies && this.enemies.length > 0) {
      this.enemies.length = 0;
    }
    if (this.spawnPortals && this.spawnPortals.length > 0) {
      this.spawnPortals.length = 0;
    }
    const pl = this.player;
    const atomProtected = Boolean(
      pl?.atomShieldActive ||
      (pl?.atomShieldTimer || 0) > 0 ||
      this.nuclearMissile ||
      this.mushroomBlast ||
      this.tsarBomba
    );

    for (let i = this.bossBombs.length - 1; i >= 0; i--) {
      const bomb = this.bossBombs[i];
      bomb.age = (bomb.age || 0) + dt;
      if (bomb.parried) {
        if (this.boss) {
          const dxB = this.boss.x - bomb.x;
          const dyB = this.boss.y - bomb.y;
          const lenB = Math.max(1, Math.hypot(dxB, dyB));
          bomb.vx = (dxB / lenB) * 720;
          bomb.vy = (dyB / lenB) * 720;
        }
        bomb.x += bomb.vx * dt;
        bomb.y += bomb.vy * dt;
        bomb.angle = (bomb.angle || 0) + 12 * dt;
        this.particles.spawnSparks(bomb.x, bomb.y, '#38bdf8', 2, 160, 1.5);
        if (this.boss && distSq(bomb.x, bomb.y, this.boss.x, this.boss.y) <= ((bomb.radius || 22) + (this.boss.radius || 38) + 14) ** 2) {
          this.bossBombs.splice(i, 1);
          const parryDmg = Math.max(150, Math.round((this.boss.maxHp || 1000) * 0.14));
          this.boss.staggerTimer = Math.max(this.boss.staggerTimer || 0, 1.4);
          this.particles.spawnShockwave(bomb.x, bomb.y, '#38bdf8', 190, 4.0);
          this.particles.spawnExplosion(bomb.x, bomb.y, '#ffbe4d', 2.4);
          this.particles.spawnPopup(bomb.x, bomb.y - 26, '⚡ DASH PARRY COUNTER! (-14% HP) ⚡', '#38bdf8', 1.55);
          this.sound.playExplosion?.(2.0);
          this.renderer.addShake(0, -1, 14);
          this._damageBossCore(parryDmg);
          continue;
        }
        if (bomb.y < -60 || bomb.x < -60 || bomb.x > w + 60) {
          this.bossBombs.splice(i, 1);
        }
        continue;
      }

      if (bomb.variant === 'seeker' && pl) {
        const pull = Math.max(-44, Math.min(44, (pl.x - bomb.x) * 0.42));
        bomb.vx = Math.max(-135, Math.min(135, bomb.vx + pull * dt));
      } else if (bomb.variant === 'vortex') {
        bomb.vx = Math.max(-145, Math.min(145, bomb.vx + Math.cos(bomb.age * 3.6) * 110 * dt));
      }
      bomb.vy += (bomb.gravity || 210) * dt;
      bomb.x += bomb.vx * dt;
      bomb.y += bomb.vy * dt;
      bomb.angle = (bomb.angle || 0) + (bomb.spin || 4) * dt;
      if (bomb.deflectToastCooldown > 0) {
        bomb.deflectToastCooldown = Math.max(0, bomb.deflectToastCooldown - dt);
      }

      // Keep Fruit Ninja arc readable inside left/right screen borders
      const padX = (bomb.radius || 22) + 8;
      if (bomb.x < padX) {
        bomb.x = padX;
        bomb.vx = Math.abs(bomb.vx);
      } else if (bomb.x > w - padX) {
        bomb.x = w - padX;
        bomb.vx = -Math.abs(bomb.vx);
      }

      // Sizzling Fruit Ninja fuse sparks
      bomb.sparkTimer = (bomb.sparkTimer || 0) - dt;
      if (bomb.sparkTimer <= 0) {
        bomb.sparkTimer = 0.045;
        const fuseDist = (bomb.radius || 22) + 12;
        const fx = bomb.x + Math.sin(bomb.angle) * fuseDist;
        const fy = bomb.y - Math.cos(bomb.angle) * fuseDist;
        this.particles.spawnSparks(fx, fy, '#ffbe4d', 2, 110, 1.4);
      }

      // High-energy / Crit / Rail / Flak / Overdrive shots can crack Doomsday Bomb mid-flight
      let shatteredByShot = false;
      for (const p of this.projectiles.active) {
        if (!p.isPlayer || p.life <= 0) continue;
        if (distSq(p.x, p.y, bomb.x, bomb.y) <= ((bomb.radius || 22) + (p.radius || 4)) ** 2) {
          p.life = 0;
          const canCrack = Boolean(
            p.isCrit || p.kind === 'laser' || p.kind === 'shotgun' || p.kind === 'missile' || (pl && pl.overdriveTier >= 1)
          );
          if (canCrack && typeof bomb.crackHp === 'number') {
            bomb.crackHp -= Math.max(12, p.damage || 15);
            this.particles.spawnSparks(p.x, p.y, '#fbbf24', 4, 170, 1.4);
            if (bomb.crackHp <= 0) {
              this.bossBombs.splice(i, 1);
              this.particles.spawnShockwave(bomb.x, bomb.y, '#42ff9e', 150, 3.2);
              this.particles.spawnExplosion(bomb.x, bomb.y, '#ffbe4d', 1.8);
              this.particles.spawnPopup(bomb.x, bomb.y - 26, '💣 BOMB DEFUSED! +400', '#42ff9e', 1.35);
              this.sound.playExplosion?.(1.4);
              this.score += 400 * Math.max(1, this.combo || 1);
              Storage.recordDailyBountyProgress?.('bombs', 1);
              this.onHudSync?.();
              shatteredByShot = true;
              break;
            }
          } else {
            this.particles.spawnSparks(p.x, p.y, '#94a3b8', 2, 130, 1.1);
            if (bomb.deflectToastCooldown <= 0) {
              bomb.deflectToastCooldown = 1.4;
              this.particles.spawnPopup(bomb.x, bomb.y - 30, 'DASH PARRY, CRIT OR ATOM!', '#ffbe4d', 1.0);
            }
          }
        }
      }
      if (shatteredByShot) continue;

      // Collision vs Player Ship (plus bomb approach radar beep)
      if (pl && pl.hp > 0) {
        const bDistSq = distSq(bomb.x, bomb.y, pl.x, pl.y);
        if (bDistSq <= 240 * 240) {
          this.sound.playBombApproachBeep?.(1 - Math.sqrt(bDistSq) / 240);
        }
        const hitR = (bomb.radius || 22) * 0.85 + (pl.hitboxRadius || 7);
        if (bDistSq <= hitR * hitR) {
          const isDashing = Boolean(pl.dashTimer > 0 || pl.dashGraceTimer > 0);
          if (isDashing && this.boss) {
            // Timed Phase Dash Parry launches Doomsday Bomb right back into the Boss!
            bomb.parried = true;
            const dxB = this.boss.x - bomb.x;
            const dyB = this.boss.y - bomb.y;
            const lenB = Math.max(1, Math.hypot(dxB, dyB));
            bomb.vx = (dxB / lenB) * 720;
            bomb.vy = (dyB / lenB) * 720;
            this.score += 800 * Math.max(1, this.combo || 1);
            this.particles.spawnShockwave(bomb.x, bomb.y, '#38bdf8', 110, 2.8);
            this.particles.spawnPopup(bomb.x, bomb.y - 28, '⚡ PHASE DASH PARRY! +800', '#38bdf8', 1.45);
            this.sound.playShieldDeflect?.();
            this.triggerHaptic?.(28);
            this.onHudSync?.();
            continue;
          }
          if (atomProtected || isDashing) {
            this.bossBombs.splice(i, 1);
            this._doomsdayBannerTimer = 0;
            this.defuseProtectedTimer = 1.15;
            this.particles.spawnShockwave(bomb.x, bomb.y, '#42ff9e', 165, 3.2);
            this.particles.spawnPopup(
              bomb.x,
              bomb.y - 26,
              isDashing ? '⚡ SAFE // DASH DEFUSED!' : '⚛ SAFE // ATOM DEFUSED!',
              '#42ff9e',
              1.45,
              { priority: 'critical' }
            );
            this.sound.playShieldDeflect?.();
            this.score += 500 * Math.max(1, this.combo || 1);
            this.onHudSync?.();
            continue;
          }

          // Lethal Fruit-Ninja bomb hit -> instant kill & GAME OVER!
          this.bossBombs.splice(i, 1);
          this.lastDamageSource = 'BOSS DOOMSDAY BOMB';
          this.damageTakenThisWave = true;
          this.waveBossBombsMissed = (this.waveBossBombsMissed || 0) + 1;
          const fatalAmt = Math.max(100, pl.hp || 100);
          this.waveDamageTakenAmount = (this.waveDamageTakenAmount || 0) + fatalAmt;
          this.damageTakenThisRun = (this.damageTakenThisRun || 0) + fatalAmt;
          pl.hp = 0;
          this.particles.spawnExplosion(bomb.x, bomb.y, '#ff2d4a', 3.4);
          this.particles.spawnShockwave(bomb.x, bomb.y, '#ffbe4d', 280, 5.0);
          this.flashScreen('#ff2d4a', 0.16, 0.55);
          this.renderer.addShake(0, 1, 28);
          this.sound.playExplosion?.(3.0);
          this.onHudSync?.();
          this._triggerGameOver();
          return;
        }
      }

      // Bottom border reach: Seeker/Vortex variants detonate into rising shrapnel if not countered by Atom/Dash!
      if (bomb.y > h + (bomb.radius || 22) + 44) {
        this.bossBombs.splice(i, 1);
        if (bomb.variant === 'seeker' || bomb.variant === 'vortex') {
          this.waveBossBombsMissed = (this.waveBossBombsMissed || 0) + 1;
          const bx = Math.max(48, Math.min(w - 48, bomb.x));
          const by = h - 18;
          const bolts = bomb.variant === 'vortex' ? 5 : 3;
          this.particles.spawnShockwave(bx, by, '#ff385c', 180, 3.8);
          this.particles.spawnExplosion(bx, by, '#ff6a00', 2.1);
          this.particles.spawnPopup(bx, by - 28, '💣 UNCOUNTERED BOMB SHRAPNEL!', '#ff385c', 1.3);
          this.sound.playExplosion?.(1.6);
          this.renderer.addProximityShake?.(bx, by, pl?.x ?? bx, pl?.y ?? by, 20, 520, 'low');
          for (let k = 0; k < bolts; k++) {
            const frac = bolts === 1 ? 0 : (k / (bolts - 1) - 0.5);
            const ang = -Math.PI / 2 + frac * 1.15;
            const spd = bomb.variant === 'vortex' ? 235 : 205;
            const sp = this.projectiles?.acquire?.();
            if (sp) {
              initProjectile(sp, {
                x: bx,
                y: by - 8,
                vx: Math.cos(ang) * spd,
                vy: Math.sin(ang) * spd,
                angle: ang,
                radius: 5.5,
                damage: 14,
                color: '#ff385c',
                isPlayer: false,
                kind: 'plasma',
              });
            }
          }
          if (pl && pl.hp > 0 && distSq(bx, by, pl.x, pl.y) <= 135 * 135 && !atomProtected) {
            this._damagePlayer(18, 0, -1, 'BOSS BOMB SHRAPNEL');
          }
        } else {
          this.score += 300 * Math.max(1, this.combo || 1);
          this.particles.spawnPopup(
            Math.max(76, Math.min(w - 76, bomb.x)),
            Math.max(90, h - 54),
            'DODGED BOSS BOMB! +300',
            '#42ff9e',
            1.25
          );
          this.sound.playComboChime?.(3);
        }
        this.onHudSync?.();
      }
    }
  }

  _damageBossCore(amount, opts = null) {
    if (!this.boss) return;
    const isWeakPoint = Boolean(opts && opts.weakPoint);
    const isCritHit =
      isWeakPoint ||
      this.boss.staggerTimer > 0 ||
      this.boss.coreExposedTimer > 0 ||
      (this.boss.bossType === 'oblivion_rail' && this.boss.emergencyProtocol);
    const res = this.boss.damageCore(amount);
    if (res.deflected) {
      this.particles.spawnSparks(this.boss.x, this.boss.y, '#c084fc', 3, 120, 1.2);
      return;
    }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (isWeakPoint && (!this._lastWeakPointBountyAt || now - this._lastWeakPointBountyAt > 350)) {
      this._lastWeakPointBountyAt = now;
      Storage.recordDailyBountyProgress?.('weak_points', 1, { deferWrite: true });
      this.addStylePoints?.(8);
    }
    if (isCritHit && (!this._lastBossCritAt || now - this._lastBossCritAt > 320)) {
      this._lastBossCritAt = now;
      this.sound.playCritHit?.(isWeakPoint);
      this.particles.spawnPopup(
        opts?.hitX ?? this.boss.x + (Math.random() - 0.5) * 34,
        (opts?.hitY ?? this.boss.y - (this.boss.radius || 38) * 0.7) - 10,
        isWeakPoint ? 'WEAK POINT 2X!' : 'CRIT!',
        '#ffd700',
        isWeakPoint ? 1.25 : 1.15
      );
    }
    if (res.phaseChanged) {
      const title = this.boss.getPhaseTitle
        ? this.boss.getPhaseTitle(res.newPhase)
        : `⚠ PHASE ${res.newPhase} ⚠`;
      const color = this.boss.accentColor || '#ff385c';
      this.particles.spawnShockwave(this.boss.x, this.boss.y, color, 210, 4.8);
      this.particles.spawnShockwave(this.boss.x, this.boss.y, '#ffffff', 120, 3.2);
      this.particles.spawnSparks(this.boss.x, this.boss.y, color, 22, 320, 2.4);
      this.particles.spawnPopup(this.boss.x, this.boss.y - 54, title, color, 1.5);
      this.flashScreen?.(color, 0.14, 0.34);
      this.renderer.addShake(0, 1, 15);
      this.loop.triggerHitStop(3);
      this.sound.playExplosion(1.6);
      this.sound.playPhaseBreak?.();
      this.sound.duckMusic?.(0.68, 0.35);
      // Phase-break shockwave clears nearby hostile bullets for readable transition breathing room
      const bx = this.boss.x;
      const by = this.boss.y;
      for (const p of this.projectiles.active) {
        if (!p.isPlayer && p.life > 0 && distSq(bx, by, p.x, p.y) <= 300 * 300) {
          p.life = 0;
        }
      }
      this._syncAudioState();
      if (res.newPhase === 2 && !this.boss._p2SupportSpawned && this.gameMode !== 'boss_rush') {
        this.boss._p2SupportSpawned = true;
        const bw = this.renderer?.width || 640;
        const droneType = (this.waveManager?.wave || 1) >= 5 ? 'scout' : 'swarmer';
        this._queueSpawnEnemy?.(droneType, Math.max(42, bx - 110), Math.max(72, by + 20), { flankSide: -1 }, 0.45);
        this._queueSpawnEnemy?.(droneType, Math.min(bw - 42, bx + 110), Math.max(72, by + 20), { flankSide: 1 }, 0.45);
      }
      if (res.newPhase >= (this.boss.maxPhases || 1)) {
        this.triggerWingmanComms?.('BOSS CORE EXPOSED — PUSH NOW!', color, true, 2.0);
      }
    }
    if (res.killed) {
      this._handleBossKilled();
    }
  }

  spawnGoldenCourier(w, h) {
    const wave = this.waveManager?.wave || 1;
    const fromLeft = Math.random() < 0.5;
    const hp = Math.round(140 * (1 + Math.max(0, wave - 2) * 0.14));
    const baseY = Math.min(200, Math.max(105, h * 0.22));
    this.goldenCourier = {
      x: fromLeft ? 72 : w - 72,
      y: baseY,
      baseY,
      vx: (fromLeft ? 1 : -1) * 185,
      radius: 20,
      hp,
      maxHp: hp,
      timer: 10.5,
      maxTimer: 10.5,
      age: 0,
      hitFlash: 0,
    };
    this.sound.playTelegraphWarning?.('charger');
    this.triggerWingmanComms?.('GOLD COURIER ON RADAR — INTERCEPT!', '#fbbf24', false, 2.0);
    return this.goldenCourier;
  }

  _damageGoldenCourier(amount) {
    const gc = this.goldenCourier;
    if (!gc) return false;
    gc.hp -= amount;
    gc.hitFlash = 0.08;
    this.sound.playHitTick?.();
    if (gc.hp <= 0) {
      this.particles.spawnExplosion(gc.x, gc.y, '#fbbf24', 1.8);
      this.particles.spawnShockwave(gc.x, gc.y, '#ffd700', 110, 3.2);
      this.particles.spawnPopup(gc.x, gc.y - 20, '★ COURIER INTERCEPTED! +120 ⬡ ★', '#ffd700', 1.35);
      this.sound.playExplosion?.(1.4);
      this.sound.playPowerUp?.(4);
      Storage.addScrap?.(120);
      this.addFever?.(30);
      this._awardPoints(600, gc.x, gc.y);
      this.addStylePoints?.(20);
      this.powerUps.push(new PowerUp(gc.x - 16, gc.y, 'overdrive'));
      this.powerUps.push(new PowerUp(gc.x + 16, gc.y, 'coin'));
      this.goldenCourier = null;
      return true;
    }
    return false;
  }

  spawnMysteryCrate(w, h) {
    const wave = this.waveManager?.wave || 1;
    const hp = Math.round(90 * (1 + Math.max(0, wave - 3) * 0.12));
    const baseX = Math.max(70, Math.min(w - 70, w * (0.25 + Math.random() * 0.5)));
    this.mysteryCrate = {
      x: baseX,
      baseX,
      y: 78,
      vy: 38,
      radius: 20,
      hp,
      maxHp: hp,
      timer: 9.5,
      maxTimer: 9.5,
      age: 0,
      hitFlash: 0,
    };
    this.particles?.spawnShockwave?.(baseX, 78, '#38f2ff', 56, 2.0);
    return this.mysteryCrate;
  }

  _damageMysteryCrate(amount) {
    const mc = this.mysteryCrate;
    if (!mc) return false;
    mc.hp -= amount;
    mc.hitFlash = 0.08;
    this.sound.playHitTick?.();
    if (mc.hp <= 0) {
      const roll = Math.random();
      let label = '🎁 MYSTERY JACKPOT: +400 ⬡!';
      if (roll < 0.34) {
        Storage.addScrap?.(400);
        this.bonusScrapEarned = (this.bonusScrapEarned || 0) + 400;
      } else if (roll < 0.68) {
        Storage.addScrap?.(250);
        this.bonusScrapEarned = (this.bonusScrapEarned || 0) + 250;
        this.powerUps.push(new PowerUp(mc.x, mc.y, 'overdrive'));
        label = '🎁 OVERDRIVE + 250 ⬡!';
      } else {
        Storage.addScrap?.(200);
        this.bonusScrapEarned = (this.bonusScrapEarned || 0) + 200;
        if (this.player) this.player.nukeCount = Math.min(this.player.maxBombs || 5, (this.player.nukeCount || 0) + 1);
        label = '🎁 +1 ATOM + 200 ⬡!';
      }
      this.particles.spawnExplosion(mc.x, mc.y, '#38f2ff', 1.5);
      this.particles.spawnShockwave(mc.x, mc.y, '#a855f7', 110, 3.0);
      this.particles.spawnPopup(mc.x, mc.y - 20, label, '#ffd700', 1.3);
      this.sound.playPowerUp?.(4);
      this._awardPoints(450, mc.x, mc.y);
      this.mysteryCrate = null;
      return true;
    }
    return false;
  }

  _damageCrystalMeteor(idx, amount) {
    const hz = this.envHazards?.[idx];
    if (!hz || (hz.kind !== 'crystal_meteor' && hz.kind !== 'fuel_barrel' && hz.kind !== 'cryo_barrel')) return false;
    const isBarrel = hz.kind === 'fuel_barrel';
    const isCryo = hz.kind === 'cryo_barrel';
    hz.hp -= amount;
    this.sound.playHitTick?.();
    if (hz.hp <= 0) {
      const mx = hz.x;
      const my = hz.y;
      this.envHazards.splice(idx, 1);
      const col = isCryo ? '#7df9ff' : isBarrel ? '#f97316' : '#38f2ff';
      const shardRadius = isCryo ? 220 : 165;
      this.particles.spawnShockwave(mx, my, col, shardRadius, 3.2);
      this.particles.spawnSparks(mx, my, isCryo ? '#e0f2fe' : isBarrel ? '#fde047' : '#7df9ff', 8, 240);
      this.particles.spawnPopup(mx, my - 18, isCryo ? '❄ CRYO FREEZE! (3.5s SLOW)' : isBarrel ? '🔥 FUEL DETONATION!' : 'CRYSTAL SHATTER! +40 ⬡', col, 1.25);
      this.sound.playExplosion?.(isBarrel ? 1.5 : 1.15);
      this.renderer.addShake?.(0, 1, isBarrel ? 8.5 : 5.5);
      if (!isBarrel && !isCryo) {
        this.bonusScrapEarned = (this.bonusScrapEarned || 0) + 40;
        Storage.addScrap?.(40);
      }
      this._awardPoints(isCryo ? 200 : isBarrel ? 180 : 250, mx, my);
      this.addStylePoints?.(10);
      const shardDmg = (isCryo ? 35 : isBarrel ? 105 : 65) + (this.waveManager?.wave || 1) * (isCryo ? 4 : 8);
      for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
        const e = this.enemies[ei];
        if (!e) continue;
        if (distSq(mx, my, e.x, e.y) <= (shardRadius + e.radius) ** 2) {
          if (isCryo) {
            e.cryoTimer = Math.max(e.cryoTimer || 0, 3.5);
            e.hitFlash = 0.12;
          }
          const res = e.takeDamage(shardDmg);
          if (res.killed || (typeof res === 'boolean' && res)) {
            this._handleEnemyKilled(ei);
          }
        }
      }
      if (this.boss && distSq(mx, my, this.boss.x, this.boss.y) <= (shardRadius + this.boss.radius) ** 2) {
        this._damageBossCore(shardDmg);
      }
      return true;
    }
    return false;
  }

  startTestFlight() {
    const prevSuspended = this.suspendedRun;
    const prevMode = this.gameMode;
    this.startGame(false);
    this.suspendedRun = prevSuspended;
    this.gameMode = prevMode;
    this.isTestFlight = true;
    this._runPointsSettled = true;
    this.player.nukeCount = Math.max(this.player.nukeCount || 0, 2);
    this.player.tsarBombaCount = Math.max(this.player.tsarBombaCount || 0, 1);
    this.player.dashCharges = this.player.dashMaxCharges || 3;
    const w = this.renderer?.width || 480;
    const h = this.renderer?.height || 800;
    this._spawnTestFlightTargets(w, h);
    this.showToast('🧪 TEST FLIGHT RANGE — [Q/E] GUNS • [P] BACK TO HANGAR', '#42ff9e', 2.8);
    this.onHudSync?.();
  }

  _spawnTestFlightTargets(w = 480, h = 800) {
    const types = ['scout', 'charger', 'heavy'];
    for (let i = 0; i < types.length; i++) {
      const tx = Math.round(w * (0.24 + i * 0.26));
      const ty = Math.min(180, Math.max(105, Math.round(h * 0.2)));
      this.enemies.push(new Enemy(types[i], tx, ty, 2));
    }
  }

  spawnSplitWarpPortals(w = this.renderer?.width || 480, h = this.renderer?.height || 800) {
    const y = Math.max(96, Math.round(h * 0.24));
    this.levelExtractPortal = {
      x: Math.round(w * 0.33),
      y,
      radius: 40,
      timer: 4.5,
      maxTimer: 4.5,
      color: '#a855f7',
      kind: 'safe',
    };
    this.overchargePortal = {
      x: Math.round(w * 0.67),
      y,
      radius: 40,
      timer: 4.5,
      maxTimer: 4.5,
      color: '#ff385c',
      kind: 'overcharge',
    };
  }

  _applyMissileSplash(x, y, damage) {
    const splashRadius = 70;
    this.particles.spawnShockwave(x, y, '#ff7b29', splashRadius, 3);
    this.particles.spawnExplosion(x, y, '#ff7b29', 0.95);
    this.sound.playExplosion(0.8);

    if (this.boss) {
      for (const part of this.boss.subParts || []) {
        if (!part.alive) continue;
        const px = this.boss.x + part.xOffset;
        const py = this.boss.y + part.yOffset;
        if (distSq(x, y, px, py) <= (splashRadius + part.radius) ** 2) {
          this._damageBossSubPart(part, damage * 0.75);
        }
      }
      for (const node of this.boss.shieldNodes) {
        if (!node.alive) continue;
        if (distSq(x, y, node.x, node.y) <= (splashRadius + node.radius) ** 2) {
          this._damageBossNode(node, damage * 0.75);
        }
      }
      if (distSq(x, y, this.boss.x, this.boss.y) <= (splashRadius + this.boss.radius) ** 2) {
        this._damageBossCore(damage * 0.75);
      }
    }

    if (this.goldenCourier && distSq(x, y, this.goldenCourier.x, this.goldenCourier.y) <= (splashRadius + this.goldenCourier.radius) ** 2) {
      this._damageGoldenCourier(damage);
    }

    if (this.envHazards && this.envHazards.length > 0) {
      for (let hi = this.envHazards.length - 1; hi >= 0; hi--) {
        const hz = this.envHazards[hi];
        if (hz.kind === 'crystal_meteor' && hz.warnTimer <= 0 && distSq(x, y, hz.x, hz.y) <= (splashRadius + hz.radius) ** 2) {
          this._damageCrystalMeteor(hi, damage);
        }
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e) continue;
      if (distSq(x, y, e.x, e.y) <= (splashRadius + e.radius) ** 2) {
        const res = e.takeDamage(damage);
        if (res.killed || (typeof res === 'boolean' && res)) {
          this._handleEnemyKilled(i);
        }
      }
    }
  }

  _updateLaserBeam(dt) {
    const pl = this.player;
    const startX = pl.x + Math.cos(pl.angle) * 20;
    const startY = pl.y + Math.sin(pl.angle) * 20;
    const beamLen = 1200;
    const endX = startX + Math.cos(pl.angle) * beamLen;
    const endY = startY + Math.sin(pl.angle) * beamLen;
    const beamRadius = 15;
    const dps = 125 * pl.powerMultiplier * (pl.getWavePowerScale?.() || 1) * (pl.getBossPowerScale?.() || 1);
    const dmg = dps * dt;

    this._laserSparkTimer -= dt;
    const emitSparks = this._laserSparkTimer <= 0;
    if (emitSparks) {
      this._laserSparkTimer = 0.06;
      this.sound.playLaserBeam();
    }

    if (this.boss) {
      for (const part of this.boss.subParts || []) {
        if (!part.alive) continue;
        const px = this.boss.x + part.xOffset;
        const py = this.boss.y + part.yOffset;
        if (pointToSegDistSq(px, py, startX, startY, endX, endY) <= (beamRadius + part.radius) ** 2) {
          if (emitSparks) this.particles.spawnSparks(px, py, '#ff9f1c', 3, 150);
          this._damageBossSubPart(part, dmg);
        }
      }
      for (const node of this.boss.shieldNodes) {
        if (!node.alive) continue;
        if (pointToSegDistSq(node.x, node.y, startX, startY, endX, endY) <= (beamRadius + node.radius) ** 2) {
          if (emitSparks) this.particles.spawnSparks(node.x, node.y, '#00ffe5', 3, 150);
          this._damageBossNode(node, dmg);
        }
      }
      const wpLaser = this.boss?.getWeakPointWorldPos?.();
      const hitWpLaser = Boolean(
        wpLaser &&
        wpLaser.active &&
        pointToSegDistSq(wpLaser.x, wpLaser.y, startX, startY, endX, endY) <= (beamRadius + wpLaser.radius) ** 2
      );
      if (this.boss && (hitWpLaser || pointToSegDistSq(this.boss.x, this.boss.y, startX, startY, endX, endY) <= (beamRadius + this.boss.radius) ** 2)) {
        if (emitSparks) this.particles.spawnSparks(hitWpLaser ? wpLaser.x : this.boss.x, hitWpLaser ? wpLaser.y : this.boss.y, hitWpLaser ? '#ffd700' : '#00ffe5', 4, 160);
        this._damageBossCore(hitWpLaser ? dmg * 2.0 : dmg, hitWpLaser ? { weakPoint: true, hitX: wpLaser.x, hitY: wpLaser.y } : undefined);
      }
    }

    if (this.goldenCourier && pointToSegDistSq(this.goldenCourier.x, this.goldenCourier.y, startX, startY, endX, endY) <= (beamRadius + this.goldenCourier.radius) ** 2) {
      if (emitSparks) this.particles.spawnSparks(this.goldenCourier.x, this.goldenCourier.y, '#fbbf24', 3, 150);
      this._damageGoldenCourier(dmg);
    }

    if (this.envHazards && this.envHazards.length > 0) {
      for (let hi = this.envHazards.length - 1; hi >= 0; hi--) {
        const hz = this.envHazards[hi];
        if (
          hz.kind === 'crystal_meteor' &&
          hz.warnTimer <= 0 &&
          pointToSegDistSq(hz.x, hz.y, startX, startY, endX, endY) <= (beamRadius + hz.radius) ** 2
        ) {
          if (emitSparks) this.particles.spawnSparks(hz.x, hz.y, '#38f2ff', 3, 150);
          this._damageCrystalMeteor(hi, dmg);
        }
      }
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e) continue;
      if (pointToSegDistSq(e.x, e.y, startX, startY, endX, endY) <= (beamRadius + e.radius) ** 2) {
        if (emitSparks) this.particles.spawnSparks(e.x, e.y, '#00ffe5', 3, 150);
        const res = e.takeDamage(dmg);
        if (res.killed || (typeof res === 'boolean' && res)) {
          this._handleEnemyKilled(i);
        }
      }
    }
  }

  _getWeaponAccentColor() {
    const mode = this.player?.laserTimer > 0 ? 'laser' : (this.player?.weaponMode || 'bullet');
    const palette = {
      bullet: '#ffbe4d',
      laser: '#00ffe5',
      shotgun: '#ff8822',
      seeker: '#c084fc',
    };
    return palette[mode] || '#38f2ff';
  }

  detonateAtomicBomb({ confirmIfEmpty = false } = {}) {
    if (this.state !== 'PLAYING' || this.tsarBomba || this.nuclearMissile || this.mushroomBlast) {
      return false;
    }
    if (this.player.nukeCount <= 0) {
      this.onCombatEvent({ type: 'ability_empty' });
      this.atomEmptyFlashTimer = 0.5;
      const scrap = Storage.getScrap?.() ?? 0;
      const atomCost = Player.ATOM_REBUY_COST || 2000;
      const canBuyNow = scrap >= atomCost;
      const waveNum = Math.max(1, Number(this.waveManager?.wave) || 1);
      const budgetCap = this.player.getAtomWaveBudgetCap?.(waveNum) ?? (waveNum <= 5 ? 1 : waveNum <= 10 ? 2 : waveNum <= 18 ? 3 : 4);
      const waveLimitReached = ((this.player.atomWaveUsed || 0) + (this.player.nukeCount || 0)) >= budgetCap;
      if (!waveLimitReached && this.canBuyAtom()) {
        this.tryInGameBuyBomb('atom');
        return false;
      }
      if (canBuyNow) {
        this.showToast('OUT OF BOMBS — PAUSE TO RESUPPLY WITH SCRAP', '#fbbf24', 1.7, { urgent: true });
      }
      if (waveLimitReached && Number.isFinite(budgetCap)) {
        this.particles.spawnPopup(
          this.player.x,
          this.player.y - 32,
          canBuyNow ? `⚛ MAX ${budgetCap}/WAVE — PAUSE BUY` : `⚛ MAX ${budgetCap}/WAVE — NEXT WAVE`,
          canBuyNow ? '#fbbf24' : '#94a3b8',
          0.95
        );
      } else if (canBuyNow) {
        this.particles.spawnPopup(this.player.x, this.player.y - 34, '⚛ PAUSE TO BUY (2000)', '#fbbf24', 1.0);
      } else {
        const cycle = this.player.getAtomCooldown?.(waveNum) || 23;
        const rem = Math.max(1, Math.ceil(cycle - (this.player.atomRegenTimer || 0)));
        this.particles.spawnPopup(this.player.x, this.player.y - 32, `⚛ RECHARGING (${rem}s)`, '#94a3b8', 0.95);
      }
      return false;
    }
    if ((this.player.atomCooldown || 0) > 0) {
      this.onCombatEvent({ type: 'ability_empty' });
      this.atomEmptyFlashTimer = 0.5;
      const rem = Math.max(1, Math.ceil(this.player.atomCooldown));
      this.particles.spawnPopup(this.player.x, this.player.y - 32, `⚛ READY IN ${rem}s`, '#fbbf24', 0.95);
      return false;
    }
    const hasBossBombNow = Boolean(this.bossBombs && this.bossBombs.length > 0);
    const curAtomWave = this.waveManager?.wave || 1;
    const isScreenClear = this._isScreenClearOfThreats();
    const isLowThreatWave1 = curAtomWave === 1 && !hasBossBombNow && !this.boss && (this.enemies?.length || 0) <= 2;
    if (confirmIfEmpty && (isScreenClear || isLowThreatWave1)) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (!this._lastEmptyBombTapAt || now - this._lastEmptyBombTapAt > 1600) {
        this._lastEmptyBombTapAt = now;
        this.sound.playUiClick?.();
        const warnMsg = isScreenClear
          ? 'NO THREATS — TAP AGAIN'
          : '⚛ BOSS / SWARM ONLY — TAP AGAIN';
        this.particles.spawnPopup(this.player.x, this.player.y - 42, warnMsg, '#fde047', 1.12, { priority: 'critical' });
        return false;
      }
      this._lastEmptyBombTapAt = 0;
    }
    const heavyPressure = Boolean(
      this.boss ||
      this.enemies.length >= 4 ||
      this.projectiles.active.filter((p) => !p.isPlayer && p.life > 0).length >= 12
    );
    const usefulCast = Boolean(
      hasBossBombNow ||
      this.boss ||
      (this.spawnPortals && this.spawnPortals.length > 0) ||
      this.enemies.some((e) => e && distSq(e.x, e.y, this.player.x, this.player.y) <= 280 * 280) ||
      this.projectiles.active.some((p) => !p.isPlayer && p.life > 0 && distSq(p.x, p.y, this.player.x, this.player.y) <= 220 * 220)
    );
    if (this.mushroomBlast) {
      this.mushroomBlast = null;
    }
    this._lastAtomContext = {
      bossBomb: hasBossBombNow,
      heavyPressure: hasBossBombNow || heavyPressure,
    };
    // Soften early penalty: no +6s lockout penalty on Waves 1-4 so new pilots can learn ATOM without feeling punished
    const allowAtomPenalty = curAtomWave >= 5 && (Boolean(this._usedAtomUsefully) || (this.bossAttemptsThisRun || 0) > 0);
    if (!Array.isArray(this._recentAtomCasts)) this._recentAtomCasts = [];
    this._recentAtomCasts.push(hasBossBombNow ? 1.0 : usefulCast ? 0.85 : 0.0);
    if (this._recentAtomCasts.length > 4) this._recentAtomCasts.shift();
    if (usefulCast) {
      this._usedAtomUsefully = true;
    }
    const firedRes = this.player.onAtomFired
      ? this.player.onAtomFired({ useful: usefulCast, bossBomb: hasBossBombNow, allowPenalty: allowAtomPenalty })
      : (() => {
          this.player.nukeCount -= 1;
          this.player.atomWaveUsed = (this.player.atomWaveUsed || 0) + 1;
          const baseAtomCd = Math.max(4.5, 6.5 * (1 - Math.min(0.6, this.player.atomCooldownReduction || 0)));
          const penalized = !usefulCast && allowAtomPenalty;
          this.player.atomCooldown = baseAtomCd + (penalized ? 6.0 : 0);
          return { wasted: !usefulCast, penalized, wastePenalty: penalized ? 6.0 : 0 };
        })();
    this.atomUsesThisRun = (this.atomUsesThisRun || 0) + 1;
    this._currentAtomKills = 0;
    this.triggerHaptic([24, 20, 42]);
    if (firedRes.wasted) {
      this.sound.playUiClick?.();
      this.sound.playTelegraphWarning?.('charger');
      this.flashScreen('#ff9f1c', 0.14, 0.24);
      this.renderer.addShake(0, 1, 8, 'med');
      if (firedRes.penalized) {
        const penSec = Math.round(firedRes.wastePenalty || 6);
        this.showToast?.(`ATOM WASTED — +${penSec}s PENALTY! SAVE FOR BOSSES / BOMBS!`, '#ff9f1c', 2.4);
        this.particles.spawnPopup(this.player.x, this.player.y - 54, `⚠ ATOM WASTED (+${penSec}s PENALTY)`, '#ff9f1c', 1.15);
      } else {
        this.showToast?.('⚠ ATOM WASTED — SAVE FOR BOSS BOMBS OR DENSE WAVES!', '#ffbe4d', 2.4);
        this.particles.spawnPopup(this.player.x, this.player.y - 54, '⚠ ATOM WASTED — SAVE FOR BOSSES', '#ffbe4d', 1.05);
      }
    }
    if ((this.player.nukeCount || 0) <= 0 && !this._tipAtomZeroShown) {
      this._tipAtomZeroShown = true;
      this.showToast?.('⚛ ATOM x0 — DESTROY FOES, GRAB ORBS OR CLEAR WAVE TO RECHARGE', '#38f2ff', 2.6, { queueIfBusy: true });
    }
    this.onHudSync?.();

    // Overclock Core risk choice: casting Atom costs 12 self HP (non-lethal floor 1)
    if (this.player.overclockCoreRisk && this.player.hp > 1) {
      this.player.hp = Math.max(1, this.player.hp - 12);
      this.particles.spawnPopup(this.player.x, this.player.y - 12, '-12 HP OVERCLOCK', '#ff5277', 1.15);
    }

    // Launch distinct ATOM orbital warhead directly from Hero Ship's RIGHT Wing Pod, arcing into target center
    const startX = this.player.x + 21;
    const startY = this.player.y - 6;
    const targetX = this.player.x;
    const hSafe = Math.max(360, this.renderer?.height || 720);
    const targetY = Math.min(hSafe * 0.34, Math.max(105, this.player.y - 210));
    const travelDist = Math.max(110, startY - targetY);
    this.player._atomLaunchFlash = 0.50;
    const flightDuration = 0.38;
    const wCol = this._getWeaponAccentColor();

    this.nuclearMissile = {
      x: startX,
      y: startY,
      startX,
      startY,
      targetX,
      targetY,
      vx: 0,
      vy: -(travelDist / flightDuration) * 0.55,
      age: 0,
      duration: flightDuration,
      weaponColor: wCol,
      trail: [],
    };

    // ATOM (1.43s total): 0.00-0.38s Rocket Ascent & Launch Roar -> Detonation Mushroom Blast
    const atomEvo = this.player.getAtomEvolution?.(this.waveManager?.wave || 1) || {
      name: 'BASIC ATOM', missiles: 1, shieldBonus: 0, radiusMult: 1.0, pulseClear: false, novaBlast: false, overdriveInvuln: 0,
    };
    this._atomParticlesUsed = 0;
    this.atomChargeTimer = flightDuration;
    this.atomChargeColor = wCol;
    this.atomFiredFlashTimer = 0.45;
    if (this.atomTutorialActive) {
      this.atomTutorialActive = false;
      this.tutorialCompleted = true;
      Storage.setTutorialCompleted?.(true);
      this.activeTutorialHint = null;
      // Refund training Atom charge so practicing Step 2 never penalizes Wave 2-3 defense
      if ((this.waveManager?.wave || 1) === 1 && (this.player.nukeCount || 0) === 0) {
        this.player.nukeCount = 1;
        this.showToast?.('⚛ ATOM DRILL COMPLETE — CHARGE RESTORED!', '#42ff9e', 2.2, { queueIfBusy: true });
      }
      this.showArcadeCallout?.('CADET DRILL COMPLETE', '#42ff9e', "YOU'RE READY — GOOD LUCK, CADET!", 2.2);
    }
    this.atomSlowZoneTimer = 0.65;
    this._atomSlowOrigin = { x: startX, y: startY };
    let atomShatterLeft = 18;
    for (const p of this.projectiles.active) {
      if (!p.isPlayer && p.life > 0 && distSq(p.x, p.y, startX, startY) <= 125 * 125) {
        p.life = 0;
        if (atomShatterLeft > 0) {
          atomShatterLeft -= 1;
          this.particles.spawnBulletShatter?.(p.x, p.y);
        }
      }
    }
    const ctxShieldScale = this._lastAtomContext?.heavyPressure ? 1.0 : 0.90;
    const clampedShieldDur = Math.max(1.60, Math.min(1.95, ((this.player.atomShieldDuration || 1.6) + (atomEvo.shieldBonus || 0)) * ctxShieldScale));
    this.player.activateAtomShield(clampedShieldDur);
    this.flashScreen('#38f2ff', 0.16, 0.24);
    this.triggerHaptic?.([30, 18, 40]);
    if ((atomEvo.overdriveInvuln || 0) > 0) {
      this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, atomEvo.overdriveInvuln);
    }
    if (atomEvo.pulseClear) {
      const clearRSq = 215 * 215;
      for (const p of this.projectiles.active) {
        if (!p.isPlayer && p.life > 0 && distSq(p.x, p.y, startX, startY) <= clearRSq) {
          p.life = 0;
          this._spawnAtomBudgetParticles(p.x, p.y, '#00E5FF', 1, 130, 1.8);
        }
      }
    }
    if (atomEvo.novaBlast) {
      const baseNovaDmg = Math.round((this.player.getAtomDamage?.(this.waveManager?.wave || 1) || 85) * 0.65);
      const elitePct = atomEvo.eliteDmgPct || 0.40;
      this.particles.spawnShockwave(startX, startY, '#38f2ff', 155, 3.0);
      let novaKillCount = 0;
      for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
        const foe = this.enemies[ei];
        if (!foe) continue;
        if (distSq(foe.x, foe.y, startX, startY) <= (155 + (foe.radius || 14)) ** 2) {
          const dmg = foe.isElite
            ? Math.max(1, Math.round((foe.maxHp || foe.hp || 120) * elitePct))
            : Math.max(baseNovaDmg, (foe.hp || 60) + 10);
          foe.takeDamage(dmg);
          if ((foe.hp || 0) <= 0) {
            novaKillCount += 1;
            this._handleEnemyKilled(ei, false, { compactVfx: novaKillCount > 4 });
          }
        }
      }
    }
    if ((atomEvo.missiles || 1) >= 2 && this.projectiles?.acquire) {
      const wingAngles = atomEvo.missiles >= 3 ? [-Math.PI / 2 - 0.35, -Math.PI / 2 + 0.35] : [-Math.PI / 2 - 0.25];
      const extraDmg = Math.round(32 * (this.player.powerMultiplier || 1) * (this.player.getWaveFirepowerScale?.() || 1));
      for (const ang of wingAngles) {
        const mp = this.projectiles.acquire();
        initProjectile(mp, {
          x: startX,
          y: startY,
          vx: Math.cos(ang) * 440,
          vy: Math.sin(ang) * 440,
          angle: ang,
          radius: 7,
          damage: extraDmg,
          color: '#ffbe4d',
          isPlayer: true,
          kind: 'missile',
        });
      }
    }
    this.sound.playAtomShieldActivate?.();
    this.sound.playAtomCharge?.();
    this.sound.playNukeLaunch?.(flightDuration);
    this.atomSlowMoTimer = flightDuration;
    this.particles.spawnShockwave(startX, startY, '#38f2ff', 72, 2.3);
    this._spawnAtomBudgetParticles(startX, startY, '#38f2ff', 6, 230, 2.6);
    this._spawnAtomBudgetParticles(startX, startY, '#10b981', 4, 180, 2.2);
    this.renderer.addShake(0, 1, 5);
    this.particles.spawnPopup(startX, startY - 36, `☢ ${atomEvo.name} LAUNCH ☢`, '#38f2ff', 1.5);

    if (this.onHudSync) this.onHudSync();
    return true;
  }

  _spawnAtomBudgetParticles(x, y, color, desiredCount, speed = 220, size = 2.4) {
    const cap = 30;
    const rem = Math.max(0, cap - (this._atomParticlesUsed || 0));
    if (rem <= 0) return;
    const count = Math.min(rem, desiredCount);
    this._atomParticlesUsed = (this._atomParticlesUsed || 0) + count;
    this.particles.spawnSparks(x, y, color, count, speed, size);
  }

  _spawnTsarBudgetParticles(x, y, color, desiredCount, speed = 260, size = 2.6) {
    const cap = 48;
    const rem = Math.max(0, cap - (this._tsarParticlesUsed || 0));
    if (rem <= 0) return;
    const count = Math.min(rem, desiredCount);
    this._tsarParticlesUsed = (this._tsarParticlesUsed || 0) + count;
    this.particles.spawnSparks(x, y, color, count, speed, size);
  }

  _triggerAtomicBomb(customX = null, customY = null) {
    const w = this.renderer.width;
    const h = this.renderer.height;

    const blastX = customX !== null ? customX : this.player.x;
    const blastY = customY !== null ? customY : this.player.y;

    const atomEvoTrig = this.player.getAtomEvolution?.(this.waveManager?.wave || 1) || {
      shieldBonus: 0, radiusMult: 1.0, eliteDmgPct: 0.35,
    };
    const ctxTrig = this._lastAtomContext || { heavyPressure: true };
    const ctxShieldScaleTrig = ctxTrig.heavyPressure ? 1.0 : 0.88;
    const ctxRadScaleTrig = ctxTrig.heavyPressure ? 1.0 : 0.88;
    const trigShieldDur = Math.max(1.60, Math.min(1.95, ((this.player.atomShieldDuration || 1.6) + (atomEvoTrig.shieldBonus || 0)) * ctxShieldScaleTrig));
    this.player.activateAtomShield(trigShieldDur);
    this.flashScreen('#38f2ff', 0.16, 0.24);
    this.triggerHaptic?.([30, 18, 40]);
    this.sound.duckMusic?.(1.15, 0.25);
    this.sound.playAtomShieldActivate?.();
    this.sound.playAtomicBomb?.(0);

    // Ignition + Heavy Shake + Hit-Stop + Atomic Mushroom Detonation + Expanding Tactical Shockwave
    this.nukeFlashTimer = 0.14;
    this.atomShakeTimer = 0.42;
    this.atomSlowMoTimer = 0;
    this._triggerSlowMo('atomSlowMoTimer', 0.28);
    this.chromaticTimer = 0.26;
    this.loop?.triggerHitStop?.(4);
    this._abilitySafeWindowTimer = Math.max(this._abilitySafeWindowTimer || 0, trigShieldDur);
    this.flashScreen('#fff7ed', 0.14, 0.58);
    const wCol = this._getWeaponAccentColor();
    const radScale = (this.player.atomRadiusMult || 1.0) * (atomEvoTrig.radiusMult || 1.0) * ctxRadScaleTrig;
    const tacticalMaxR = Math.min(Math.max(w, h) * 0.50, Math.round(315 * radScale));
    this.particles.spawnShockwave(blastX, blastY, '#ffffff', 200, 3.4);
    this.particles.spawnShockwave(blastX, blastY, wCol, 145, 2.6);
    this.particles.spawnExplosion(blastX, blastY, '#ff9f1c', 2.2);
    this._spawnAtomBudgetParticles(blastX, blastY, '#ffd700', 6, 310, 2.8);
    this._spawnAtomBudgetParticles(blastX, blastY, '#00E5FF', 4, 250, 2.4);
    if (ctxTrig.heavyPressure && this.waveManager) {
      // High-value ATOM breather: pause next wave spawn briefly so the tactical relief lands
      this.waveManager._spawnTimer = Math.max(this.waveManager._spawnTimer || 0, 1.35);
    }
    this.atomResidualField = {
      x: blastX,
      y: blastY,
      radius: Math.round(165 * radScale),
      timer: 0.72,
      maxTimer: 0.72,
      tickTimer: 0.15,
      color: wCol,
    };
    this.mushroomBlast = {
      x: blastX,
      y: blastY,
      age: 0,
      simAge: 0,
      duration: 1.05,
      weaponColor: wCol,
      evo: atomEvoTrig,
      hitEnemyIds: new Set(),
      maxHeight: Math.min(h * 0.62, blastY + 45),
      maxCapRadius: Math.min(Math.max(w, h) * 0.44, Math.round(285 * radScale)),
      waveRadius: 18,
      maxWaveRadius: tacticalMaxR,
      waveDuration: 0.45,
      bossHit: false,
      shockHit: true,
      machHit: true,
      shards: Array.from({ length: 14 }, (_, idx) => ({
        ang: (idx / 14) * Math.PI * 2 + (idx % 2) * 0.14,
        shape: idx % 2 === 0 ? 'hex' : 'tri',
        speedMult: 0.72 + (idx % 3) * 0.22,
        size: 7 + (idx % 3) * 3,
      })),
    };
  }

  _isScreenClearOfThreats() {
    return (
      (!this.enemies || this.enemies.length === 0) &&
      !this.boss &&
      (!this.bossBombs || this.bossBombs.length === 0) &&
      (!this.spawnPortals || this.spawnPortals.length === 0) &&
      (!this.dangerZones || this.dangerZones.length === 0)
    );
  }

  detonateTsarBomba({ confirmIfEmpty = false } = {}) {
    if (this.state !== 'PLAYING' || this.tsarBomba) {
      return false;
    }
    if ((this.player.tsarBombaCount || 0) <= 0) {
      if (this.canBuyTsar()) {
        this.tryInGameBuyBomb('tsar');
        return false;
      }
      this.tsarEmptyFlashTimer = 0.5;
      const target = this.player.getTsarChargeTarget?.(this.waveManager?.wave || 1) || 100;
      const remKills = Math.max(1, target - (this.tsarChargeKills || 0));
      this.particles.spawnPopup(this.player.x, this.player.y - 34, `☢ ${remKills} KILLS TO TSAR`, '#fca5a5', 1.0);
      return false;
    }
    if (confirmIfEmpty && this._isScreenClearOfThreats()) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (!this._lastEmptyBombTapAt || now - this._lastEmptyBombTapAt > 1600) {
        this._lastEmptyBombTapAt = now;
        this.sound.playUiClick?.();
        this.particles.spawnPopup(this.player.x, this.player.y - 42, 'NO HOSTILES — TAP AGAIN FOR TSAR', '#fde047', 1.12, { priority: 'critical' });
        return false;
      }
      this._lastEmptyBombTapAt = 0;
    }
    // Emergency TSAR Priority Override: cancel in-progress Atom charge/blast immediately
    if (this.nuclearMissile || this.mushroomBlast) {
      this.nuclearMissile = null;
      this.mushroomBlast = null;
      this.atomChargeTimer = 0;
      this.nukeFlashTimer = 0;
    }

    const w = this.renderer.width;
    const h = this.renderer.height;
    this.player.tsarBombaCount -= 1;
    this._currentTsarKills = 0;
    this._tsarParticlesUsed = 0;
    const launchWave = this.waveManager.wave || 1;
    const tsarEvo = this.player.getTsarEvolution?.(launchWave) || {
      name: 'BASIC TSAR', radiusMult: 0.72, dmgMult: 1.0, eliteDmgPct: 0.60, invulnDur: 1.50, chainBlasts: 0, shockwaveClear: false, slowMoBonus: 0, screenWide: false,
    };
    // Launch TSAR Bomba directly from Hero Ship's LEFT Wing Pod
    const releaseX = this.player.x - 21;
    const releaseY = this.player.y - 6;

    const tsarInvuln = Math.max(1.5, Math.min(2.0, tsarEvo.invulnDur || 1.6));
    this.player.activateAtomShield(tsarInvuln);
    this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, tsarInvuln);
    this.player._bombBayOpen = true;
    this.player._tsarLaunchFlash = 0.50;
    this.tsarImpactBannerTimer = Math.max(this.tsarImpactBannerTimer || 0, 1.9);
    this.flashScreen('#ff385c', 0.22, 0.34);
    this.renderer.addShake(0, 1, 16);
    this.triggerHaptic?.([40, 25, 65]);
    this.sound.duckMusic?.(1.85, 0.18);
    this.sound.playTsarCharge?.();
    this.sound.playTsarRelease?.();

    const wColTsar = this._getWeaponAccentColor();
    const blastDur = 1.65 + (tsarEvo.slowMoBonus || 0);
    const maxR = tsarEvo.screenWide
      ? Math.hypot(w, h) * 0.96
      : Math.max(320, Math.max(w, h) * 0.76 * (tsarEvo.radiusMult || 0.72));
    // TSAR BOMBA Sequence scaled cleanly by TSAR evolution tier
    this.tsarBomba = {
      stage: 'release',
      age: 0,
      stageAge: 0,
      blastAge: 0,
      boosterIgnited: true,
      evo: tsarEvo,
      hitEnemyIds: new Set(),
      weaponColor: wColTsar,
      releaseDuration: 0.35,
      blastDuration: blastDur,
      launchWave,
      releaseX,
      releaseY,
      shipX: releaseX,
      shipY: releaseY,
      x: releaseX,
      y: releaseY,
      targetX: releaseX,
      targetY: Math.max(90, releaseY - 54),
      maxWaveRadius: maxR,
      coreSphereRadius: 0,
      waveRadius: 0,
      iceFlashAlpha: 0,
      scaleFactor: 2.0 * (tsarEvo.radiusMult || 0.72),
    };

    this.camera?.setCinematicFocus?.(this.player.x, this.player.y - 36, 1.28);
    this.particles.spawnShockwave(releaseX, releaseY, '#ff6b1a', 76, 2.4);
    this._spawnTsarBudgetParticles(releaseX, releaseY, '#ff9f1c', 8, 220, 2.4);
    this.particles.spawnPopup(releaseX, releaseY - 38, `☢ ${tsarEvo.name} LAUNCHED ☢`, '#ff7b29', 1.45);
    this.onHudSync?.();
    return true;
  }

  _updateTsarBomba(dt, worldDt, w, h) {
    const tb = this.tsarBomba;
    if (!tb) return;

    tb.age += dt;
    tb.stageAge = (tb.stageAge || 0) + dt;
    this.player.atomShieldActive = true;

    // Charge & Left-Wing Ascent (0.00 - 0.35s): rocket blasts upward out of Left Wing Pod
    if (tb.stage === 'release') {
      this.player._bombBayOpen = true;
      tb.shipX = this.player.x - 21;
      tb.shipY = this.player.y - 6;
      const rProg = Math.min(1, tb.stageAge / Math.max(0.1, tb.releaseDuration));
      const liftDist = (tb.releaseY - (tb.targetY ?? Math.max(90, tb.releaseY - 54)));
      const easedAscent = 1 - Math.pow(1 - rProg, 2);
      tb.x = tb.shipX;
      tb.y = tb.shipY - liftDist * easedAscent;
      if (Math.random() < 0.65) {
        this._spawnTsarBudgetParticles(tb.x, tb.y + 18, Math.random() > 0.4 ? '#ff9f1c' : '#ff385c', 1, 140, 2.2);
      }

      if (tb.stageAge >= tb.releaseDuration) {
        this.player._bombBayOpen = false;
        tb.stage = 'blast';
        tb.stageAge = 0;
        tb.blastAge = 0;
        tb.coreSphereRadius = 18;
        tb.waveRadius = 20;
        tb.iceFlashAlpha = 1.0;

        // Ignition (0.35 - 0.48s) + Shake (0.55 for 0.40s) + Star Warp + Camera Pullback
        this.tsarShakeTimer = 0.40;
        this.tsarVibrationTimer = 1.75;
        this.chromaticTimer = 0.25;
        this.tsarImpactBannerTimer = 1.65;
        this.loop?.triggerHitStop?.(3);
        this.background?.triggerWarpSurge?.(1.1);
        this.sound.playTsarBomba?.();
        this.camera?.setCinematicFocus?.(w * 0.5, h * 0.5, 0.86);
      }
      return;
    }

    // Blast / Shockwave / Residual Tint & Embers (0.35 - 2.10s, blastAge 0.00 - 1.75s)
    if (tb.stage === 'blast') {
      tb.blastAge += dt;

      // Ignition white flash (0.35 - 0.48s -> blastAge 0.00 - 0.13s)
      tb.iceFlashAlpha = tb.blastAge < 0.13 ? Math.max(0, 1 - tb.blastAge / 0.13) : 0;

      // Shockwave (0.42 - 1.25s -> blastAge 0.07 - 0.90s, duration 0.83s, easeOutQuart, maxScale 2.3)
      if (tb.blastAge >= 0.07) {
        const swProg = Math.min(1, (tb.blastAge - 0.07) / 0.83);
        const eased = 1 - Math.pow(1 - swProg, 4);
        tb.waveRadius = 20 + (tb.maxWaveRadius - 20) * eased;
        tb.coreSphereRadius = tb.waveRadius * 0.55;
        this._applyTsarDestructionWave();
        if (!tb._chainFired && tb.blastAge >= 0.25 && (tb.evo?.chainBlasts || 0) > 0) {
          tb._chainFired = true;
          const chainCount = tb.evo.chainBlasts;
          const chainR = 135;
          const chainElitePct = Math.min(0.20, (tb.evo?.eliteDmgPct || 0.65) * 0.22);
          for (let ci = 0; ci < chainCount; ci++) {
            const tx = 80 + Math.random() * Math.max(120, w - 160);
            const ty = 80 + Math.random() * Math.max(120, h - 180);
            this.particles.spawnExplosion(tx, ty, '#ff8c1a', 1.8);
            this.particles.spawnShockwave(tx, ty, '#ff385c', chainR, 2.2);
            let chainKillCount = 0;
            for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
              const ce = this.enemies[ei];
              if (!ce) continue;
              if (distSq(ce.x, ce.y, tx, ty) <= (chainR + (ce.radius || 14)) ** 2) {
                const cdmg = ce.isElite ? Math.round((ce.maxHp || 150) * chainElitePct) : Math.max(180, (ce.hp || 80) + 10);
                ce.takeDamage?.(cdmg);
                if ((ce.hp || 0) <= 0) {
                  chainKillCount += 1;
                  this._handleEnemyKilled(ei, false, { compactVfx: chainKillCount > 4 });
                }
              }
            }
          }
        }
      }

      // Residual Particles (1.10 - 2.00s global -> blastAge 0.75 - 1.65s): light red/orange embers
      if (tb.age >= 1.10 && tb.age <= 2.00 && Math.random() < 0.45) {
        this._spawnTsarBudgetParticles(
          Math.random() * w,
          Math.random() * h * 0.85,
          Math.random() > 0.4 ? '#FF2A00' : '#ff8c1a',
          1,
          65,
          2.1
        );
      }

      if (tb.blastAge >= tb.blastDuration) {
        this._completeTsarBombaWakeUp();
      }
      return;
    }
  }

  getTsarBossDamagePct(boss = this.boss) {
    const bossWave = Math.max(1, Number(boss?.wave || this.waveManager?.wave || 1));
    let basePct = bossWave <= 9 ? 0.25 : bossWave <= 19 ? 0.24 : bossWave <= 29 ? 0.225 : bossWave <= 39 ? 0.21 : 0.20;
    const hpScale = Math.max(1.0, Number(boss?.bossConfig?.hpScale || 1.0));
    if (hpScale > 1.25) {
      basePct = Math.max(0.20, basePct - 0.01);
    }
    return Math.max(0.20, Math.min(0.25, Math.round(basePct * 1000) / 1000));
  }

  _applyTsarDestructionWave() {
    const tb = this.tsarBomba;
    if (!tb) return;
    const r = tb.waveRadius;
    const rSq = r * r;
    const dmgScale = tb.evo?.dmgMult || 1.0;
    const elitePct = Math.max(0.60, Math.min(0.75, tb.evo?.eliteDmgPct || 0.65));
    const tsarDamage = Math.round(6 * (this.player.getAtomDamage?.(tb.launchWave) || 85) * dmgScale);

    for (const p of this.projectiles.active) {
      if (p.isPlayer || p.life <= 0) continue;
      if (tb.evo?.shockwaveClear || distSq(p.x, p.y, tb.x, tb.y) <= rSq) {
        p.life = 0;
        this._spawnTsarBudgetParticles(p.x, p.y, '#FF2A00', 1, 130, 1.6);
      }
    }

    for (let i = this.dangerZones.length - 1; i >= 0; i--) {
      if (distSq(this.dangerZones[i].x, this.dangerZones[i].y, tb.x, tb.y) <= rSq) {
        this.dangerZones.splice(i, 1);
      }
    }

    for (let i = this.spawnPortals.length - 1; i >= 0; i--) {
      const sp = this.spawnPortals[i];
      if (distSq(sp.x, sp.y, tb.x, tb.y) <= rSq) {
        this.spawnPortals.splice(i, 1);
      }
    }
    this.neutralizeBossBombsInRadius(tb.x, tb.y, r, '☢ TSAR BOMBA WIPED BOSS BOMB! ☢');

    if (!tb.hitEnemyIds) tb.hitEnemyIds = new Set();
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (i >= this.enemies.length) i = this.enemies.length - 1;
      if (i < 0) break;
      const e = this.enemies[i];
      if (!e || tb.hitEnemyIds.has(e)) continue;
      if (distSq(e.x, e.y, tb.x, tb.y) <= (r + e.radius) ** 2) {
        tb.hitEnemyIds.add(e);
        this._spawnTsarBudgetParticles(e.x, e.y, '#FF2A00', 3, 280, 2.8);
        if (e.isElite) {
          const eDmg = Math.max(1, Math.round((e.maxHp || e.hp || 180) * elitePct));
          e.takeDamage?.(eDmg);
          if ((e.hp || 0) <= 0) {
            this._currentTsarKills = (this._currentTsarKills || 0) + 1;
            this.biggestBombKills = Math.max(this.biggestBombKills || 0, this._currentTsarKills);
            tb._killVfxCount = (tb._killVfxCount || 0) + 1;
            this._handleEnemyKilled(i, false, { compactVfx: tb._killVfxCount > 5 });
          } else {
            this.particles.spawnPopup(e.x, e.y - 20, `☢ -${Math.round(elitePct * 100)}% HP!`, '#ff8c1a', 1.15);
          }
        } else {
          const regDmg = Math.max(tsarDamage, (e.hp || 80) + 25);
          e.takeDamage?.(regDmg);
          this._currentTsarKills = (this._currentTsarKills || 0) + 1;
          this.biggestBombKills = Math.max(this.biggestBombKills || 0, this._currentTsarKills);
          if (distSq(e.x, e.y, this.player.x, this.player.y) <= 210 * 210) {
            this.score += 250;
            if ((tb._killVfxCount || 0) < 4) {
              this.particles.spawnPopup(e.x, e.y - 18, '☢ POINT-BLANK +250!', '#ffbe4d', 1.25);
            }
          }
          tb._killVfxCount = (tb._killVfxCount || 0) + 1;
          this._handleEnemyKilled(i, false, { compactVfx: tb._killVfxCount > 5 });
        }
      }
    }

    if (this.boss && !tb.bossHit) {
      if (distSq(this.boss.x, this.boss.y, tb.x, tb.y) <= (r + this.boss.radius) ** 2) {
        tb.bossHit = true;
        const bx = this.boss.x;
        const by = this.boss.y;
        this.neutralizeBossBombsInRadius(bx, by, r, '☢ TSAR WIPED BOSS BOMBS! ☢');
        let brokeShield = false;
        for (const node of this.boss.shieldNodes || []) {
          if (node.alive) brokeShield = true;
          node.alive = false;
          node.hp = 0;
        }
        this.boss.isPhased = false;
        this.bossArrivalTimer = 0;
        this.boss.staggerTimer = Math.max(this.boss.staggerTimer || 0, 1.35);
        this.boss.triggerWeakPoint?.(3.2);
        this._spawnTsarBudgetParticles(bx, by, '#ffffff', 8, 320, 3.0);

        const targetPct = this.getTsarBossDamagePct(this.boss);
        const desiredDamage = Math.round((this.boss.maxHp || 4500) * targetPct);
        const coreInputDamage = Math.max(1, Math.round(desiredDamage / 1.5));
        this._bossKilledByAtom = true;
        this._damageBossCore(coreInputDamage, { hitX: bx, hitY: by });
        if (this.boss) {
          this._bossKilledByAtom = false;
          const pctLabel = Math.round(targetPct * 100);
          const shieldMsg = brokeShield ? 'SHIELD BROKEN · ' : '';
          this.particles.spawnPopup(bx, by - 58, `☢ ${shieldMsg}-${pctLabel}% BOSS HP! ☢`, '#ff8c1a', 1.6);
        } else {
          this.particles.spawnPopup(bx, by - 60, '☢ BOSS FINISHED BY TSAR! ☢', '#ffd700', 1.85);
        }
      }
    }
  }

  _drainRemainingEnemies(trackKind = null) {
    let guard = (this.enemies?.length || 0) + 32;
    while (this.enemies && this.enemies.length > 0 && guard > 0) {
      guard -= 1;
      const prevLen = this.enemies.length;
      const idx = prevLen - 1;
      if (!this.enemies[idx]) {
        this.enemies.pop();
        continue;
      }
      if (trackKind === 'atom') {
        this._currentAtomKills = (this._currentAtomKills || 0) + 1;
        this.biggestBombKills = Math.max(this.biggestBombKills || 0, this._currentAtomKills);
      } else if (trackKind === 'tsar') {
        this._currentTsarKills = (this._currentTsarKills || 0) + 1;
        this.biggestBombKills = Math.max(this.biggestBombKills || 0, this._currentTsarKills);
      }
      this._handleEnemyKilled(idx, false);
      if (this.enemies.length >= prevLen) {
        this.enemies.pop();
      }
    }
    if (this.enemies) this.enemies.length = 0;
  }

  _completeTsarBombaWakeUp() {
    const tb = this.tsarBomba;

    this.player._bombBayOpen = false;
    this.tsarWakeFlash = 0.85;
    this.tsarAftermathTimer = Math.max(this.tsarAftermathTimer || 0, 1.45);
    this.tsarImpactBannerTimer = Math.max(this.tsarImpactBannerTimer || 0, 1.75);
    this.camera?.clearCinematicFocus?.();

    const finR = tb?.maxWaveRadius || 360;
    this.neutralizeBossBombsInRadius(tb?.x || 0, tb?.y || 0, finR, '☢ TSAR BOMBA WIPED BOSS BOMB! ☢');
    for (const p of this.projectiles.active) {
      if (!p.isPlayer && (tb?.evo?.shockwaveClear || distSq(p.x, p.y, tb?.x || 0, tb?.y || 0) <= finR * finR)) {
        p.life = 0;
      }
    }

    const postInvuln = Math.max(1.5, Math.min(2.0, tb?.evo?.invulnDur || 1.6));
    this.tsarBomba = null;
    this.player.atomShieldActive = false;
    this.player.atomShieldTimer = postInvuln;
    this._abilitySafeWindowTimer = Math.max(this._abilitySafeWindowTimer || 0, postInvuln);
    this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, postInvuln);
    this.salvageVacuumTimer = Math.max(this.salvageVacuumTimer || 0, 1.5);
    const tKills = this._currentTsarKills || 0;
    if (tKills >= 10) {
      this.score += 500;
      this.particles.spawnPopup(this.player.x, this.player.y - 62, `☢ TITAN WIPE (${tKills}) +500!`, '#ffbe4d', 1.3);
    }

    if (this.waveManager) {
      this.waveManager._spawnTimer = Math.max(this.waveManager._spawnTimer || 0, 1.15);
    }
    this._syncAudioState();
    this.onHudSync?.();
  }

  /**
   * Percentage of Boss max HP dealt by Atom Bomb:
   * 50% on early bosses (Wave <= 5), decreasing smoothly as bosses grow stronger in later stages.
   * @param {object|null} [boss]
   * @returns {number}
   */
  getAtomBossDamagePct(boss = this.boss) {
    const bossWave = Math.max(1, Number(boss?.wave || this.waveManager?.wave || 1));
    let basePct = bossWave <= 9 ? 0.12 : bossWave <= 19 ? 0.105 : bossWave <= 29 ? 0.095 : bossWave <= 39 ? 0.09 : 0.08;
    const mult = Math.max(0.85, Math.min(1.15, Number(this.player?.atomDamageMult || 1.0)));
    return Math.max(0.08, Math.min(0.12, Math.round(basePct * mult * 1000) / 1000));
  }

  _applyAtomBossHit() {
    if (!this.boss) return;
    const bx = this.boss.x;
    const by = this.boss.y;
    this.neutralizeBossBombsInRadius(bx, by, 420, '⚛ BOSS BOMB DESTROYED BY ATOM! ⚛');
    for (const node of this.boss.shieldNodes || []) {
      if (!node.alive) continue;
      node.hp = (node.hp ?? node.maxHp ?? 100) - Math.round((node.maxHp || 100) * 0.40);
      if (node.hp <= 0) {
        node.hp = 0;
        node.alive = false;
      }
    }
    this.bossArrivalTimer = 0;
    this.boss.staggerTimer = Math.max(this.boss.staggerTimer || 0, 0.85);
    this.boss.triggerWeakPoint?.(2.2);
    this._spawnAtomBudgetParticles(bx, by, '#ffffff', 6, 260, 2.8);

    const effectivePct = this.getAtomBossDamagePct(this.boss);
    const desiredBossHpDamage = Math.round((this.boss.maxHp || 4500) * effectivePct);
    const atomBossDamage = Math.max(1, Math.round(desiredBossHpDamage / 1.5));

    this._bossKilledByAtom = true;
    this._damageBossCore(atomBossDamage, { hitX: bx, hitY: by });
    if (this.boss) {
      this._bossKilledByAtom = false;
      const pctLabel = Math.round(effectivePct * 100);
      this.particles.spawnPopup(bx, by - 58, `⚛ TACTICAL HIT · -${pctLabel}% BOSS HP! ⚛`, '#00E5FF', 1.45);
    } else {
      this.particles.spawnPopup(bx, by - 60, '⚛ BOSS ENEMY ELIMINATED ⚛', '#ffd700', 1.85);
    }
  }

  _updateMushroomBlastWave() {
    const b = this.mushroomBlast;
    if (!b) return;
    const r = b.waveRadius;

    // Keep atom barrier active while shockwave runs
    this.player.atomShieldActive = true;

    // Vaporize enemy projectiles sequentially as the shockwave front reaches them
    for (const p of this.projectiles.active) {
      if (p.isPlayer || p.life <= 0) continue;
      if (distSq(p.x, p.y, b.x, b.y) <= (r + p.radius) ** 2) {
        p.life = 0;
        this._spawnAtomBudgetParticles(p.x, p.y, '#00E5FF', 1, 110, 1.8);
      }
    }
    this.neutralizeBossBombsInRadius(b.x, b.y, r, '⚛ BOSS BOMB DESTROYED BY ATOM! ⚛');

    // Vaporize active spawn portals touched by shockwave so no enemies emerge
    for (let i = this.spawnPortals.length - 1; i >= 0; i--) {
      const sp = this.spawnPortals[i];
      if (distSq(sp.x, sp.y, b.x, b.y) <= (r + 50) ** 2) {
        this._spawnAtomBudgetParticles(sp.x, sp.y, '#00E5FF', 2, 180, 2.0);
        this.spawnPortals.splice(i, 1);
      }
    }

    // Sweep enemies inside limited tactical Atom blast radius (regular destroyed, elites 35-45% HP)
    if (!b.hitEnemyIds) b.hitEnemyIds = new Set();
    const atomElitePct = Math.max(0.35, Math.min(0.45, b.evo?.eliteDmgPct || 0.38));
    const atomRegDmg = Math.max(140, this.player.getAtomDamage?.(this.waveManager?.wave || 1) || 140);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (i >= this.enemies.length) i = this.enemies.length - 1;
      if (i < 0) break;
      const e = this.enemies[i];
      if (!e || b.hitEnemyIds.has(e)) continue;
      if (distSq(e.x, e.y, b.x, b.y) <= (r + e.radius) ** 2) {
        b.hitEnemyIds.add(e);
        this._spawnAtomBudgetParticles(e.x, e.y, '#00E5FF', 2, 230, 2.2);
        this._spawnAtomBudgetParticles(e.x, e.y, '#ffffff', 1, 190, 1.8);
        if (e.isElite) {
          const eDmg = Math.max(1, Math.round((e.maxHp || e.hp || 140) * atomElitePct));
          e.takeDamage?.(eDmg);
          if ((e.hp || 0) <= 0) {
            this._currentAtomKills = (this._currentAtomKills || 0) + 1;
            this.biggestBombKills = Math.max(this.biggestBombKills || 0, this._currentAtomKills);
            b._killVfxCount = (b._killVfxCount || 0) + 1;
            this._handleEnemyKilled(i, false, { compactVfx: b._killVfxCount > 5 });
          } else {
            this.particles.spawnPopup(e.x, e.y - 18, `⚛ -${Math.round(atomElitePct * 100)}% HP`, '#38f2ff', 1.0);
          }
          continue;
        }
        e.takeDamage?.(Math.max(atomRegDmg, (e.hp || 60) + 15));
        this._currentAtomKills = (this._currentAtomKills || 0) + 1;
        this.biggestBombKills = Math.max(this.biggestBombKills || 0, this._currentAtomKills);
        if (this._currentAtomKills >= 6 && !b._finisherTriggered) {
          b._finisherTriggered = true;
          this.loop?.triggerHitStop?.(3);
          this.addFever?.(25);
          this.particles.spawnPopup(b.x, Math.max(96, b.y - 42), `⚛ ${this._currentAtomKills} WIPED! FEVER +25`, '#fde047', 1.35);
        }
        if (this.player.atomChainReaction && Math.random() < 0.45) {
          this.score += 120;
          const chainR = 92;
          const chainDmg = Math.round(55 * (this.player.powerMultiplier || 1) * (this.player.atomDamageMult || 1));
          if (!this.atomChainBlasts) this.atomChainBlasts = [];
          if (this.atomChainBlasts.length < 8) {
            this.atomChainBlasts.push({ x: e.x, y: e.y, radius: chainR, age: 0, maxAge: 0.34 });
          }
          for (let j = this.enemies.length - 1; j >= 0; j--) {
            if (j >= this.enemies.length) j = this.enemies.length - 1;
            if (j < 0) break;
            const other = this.enemies[j];
            if (!other || other === e) continue;
            if (distSq(e.x, e.y, other.x, other.y) <= chainR * chainR) {
              const cres = other.takeDamage(chainDmg);
              if (cres.killed || (typeof cres === 'boolean' && cres)) {
                this._currentAtomKills = (this._currentAtomKills || 0) + 1;
                this.biggestBombKills = Math.max(this.biggestBombKills || 0, this._currentAtomKills);
                b._killVfxCount = (b._killVfxCount || 0) + 1;
                this._handleEnemyKilled(j, false, { compactVfx: b._killVfxCount > 5 });
                if (j < i) i -= 1;
              }
            }
          }
        }
        const curIdx = this.enemies.indexOf(e);
        if (curIdx >= 0) {
          b._killVfxCount = (b._killVfxCount || 0) + 1;
          this._handleEnemyKilled(curIdx, false, { compactVfx: b._killVfxCount > 5 });
          i = Math.min(i, this.enemies.length);
        }
      } else if (this.player.atomPullEnemies) {
        const pullDx = b.x - e.x;
        const pullDy = b.y - e.y;
        const pullLen = Math.max(1, Math.hypot(pullDx, pullDy));
        e.x += (pullDx / pullLen) * 6.5;
        e.y += (pullDy / pullLen) * 6.5;
      }
    }

    // Shatter Boss shields & deal heavy core damage when struck by Atom Bomb blast wave
    if (this.boss && !b.bossHit) {
      if (distSq(this.boss.x, this.boss.y, b.x, b.y) <= (r + this.boss.radius) ** 2) {
        b.bossHit = true;
        this._applyAtomBossHit();
      }
    }

    // Neutralize remaining boss bombs inside tactical blast radius only (no global screen drain)
    if (b.age >= 0.44) {
      this.neutralizeBossBombsInRadius(b.x, b.y, r, '⚛ BOSS BOMB DESTROYED BY ATOM! ⚛');
    }
  }

  _handleEnemyKilled(index, allowDrop = true, opts = {}) {
    const e = this.enemies[index];
    if (!e) {
      if (index >= 0 && index < this.enemies.length) {
        this.enemies.splice(index, 1);
      }
      return;
    }
    const compactVfx = Boolean(opts?.compactVfx);
    this.enemies.splice(index, 1);
    this.enemiesKilledThisRun = (this.enemiesKilledThisRun || 0) + 1;
    this.hudFirstKillSeen = true;
    this.addFever?.(e.isElite ? 15 : 6);
    this.addTsarChargeProgress(e.isElite ? 2.5 : 1, {
      isBossSummon: Boolean(e.isBossSummon),
      isChild: Boolean(e.isChild),
    });

    const waveAlreadyClearing = this._waveCompletionTriggeredForWave === this.waveManager?.wave;

    // Splitter archetype (or SPLITTER Elite affix) splits into 2 mini-swarmers upon destruction
    if ((e.type === 'splitter' || (e.isElite && e.eliteAffix === 'SPLITTER')) && !this.mushroomBlast && !this.tsarBomba && !waveAlreadyClearing) {
      for (const side of [-15, 15]) {
        const mini = new Enemy('swarmer', e.x + side, e.y, this.waveManager.wave, {
          isChild: true,
          phase: Math.random() * Math.PI,
        });
        this.enemies.push(mini);
      }
    }

    // Fractal Mite archetype spawns 3 crystalline micro-bolts in 120-deg arcs on death
    if ((e.detonatesMicroArcs || 0) > 0 && !this.mushroomBlast && !this.tsarBomba && !waveAlreadyClearing) {
      const arcs = e.detonatesMicroArcs || 3;
      const baseRot = e.age || 0;
      for (let m = 0; m < arcs; m++) {
        const ang = baseRot + (m / arcs) * Math.PI * 2;
        const spd = e.boltSpeed || 165;
        const p = this.projectiles.acquire();
        initProjectile(p, {
          x: e.x,
          y: e.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          isPlayer: false,
          damage: e.boltDamage || 10,
          color: '#34d399',
          kind: 'crystal',
          radius: 4.5,
          maxLife: 2.4,
        });
      }
    }

    // Volatile Mine / Carrier chain-reaction detonation (unless vaporized by Atom/TSAR or wave already clearing)
    if (e.detonatesOnDeath && !this.mushroomBlast && !this.tsarBomba && !waveAlreadyClearing) {
      const expRadius = e.explosionRadius || 160;
      const expDmg = e.explosionDamage || 65;
      this.particles.spawnShockwave(e.x, e.y, '#f59e0b', expRadius, 2.6);
      this.particles.spawnExplosion(e.x, e.y, '#fbbf24', 2.2);
      this.sound.playExplosion(2.2);
      this.renderer.addShake(e.x - this.player.x, e.y - this.player.y, 10.0);

      for (let i = this.enemies.length - 1; i >= 0; i--) {
        const other = this.enemies[i];
        if (!other) continue;
        if (distSq(e.x, e.y, other.x, other.y) <= expRadius * expRadius) {
          const res = other.takeDamage(expDmg);
          this.particles.spawnSparks(other.x, other.y, '#f59e0b', 6, 200, 2.0);
          if (res.killed || (typeof res === 'boolean' && res)) {
            this._handleEnemyKilled(i, true);
          }
        }
      }
    }

    // Swarmer death burst on wave 5+ (3 micro bullets in a small arc)
    if (e.type === 'swarmer' && this.waveManager.wave >= 5 && !e.opts.isChild && allowDrop) {
      for (let k = -1; k <= 1; k++) {
        const a = e.angle + k * 0.45;
        const p = this.projectiles.acquire();
        initProjectile(p, {
          x: e.x,
          y: e.y,
          vx: Math.cos(a) * 170,
          vy: Math.sin(a) * 170,
          isPlayer: false,
          damage: 8,
          color: '#ff4fd8',
          kind: 'plasma',
          radius: 4.0,
          maxLife: 2.0,
        });
      }
    }

    const scale = e.isElite
      ? 1.85
      : e.type === 'swarmer'
        ? 0.85
        : e.type === 'asteroid'
          ? 1.4
          : 1.25;
    const roleMetaKill = ENEMY_ROLE_INTROS[e.type];
    const worldAccent = this.waveManager?.getWorldAccent?.()?.accent || '#38f2ff';
    const deathColor = e.isElite ? '#fbbf24' : (roleMetaKill?.color || e.color || worldAccent);
    if (compactVfx) {
      this.particles.spawnSparks(e.x, e.y, deathColor, 3, 180, 1.8);
    } else {
      this.particles.spawnLayeredExplosion(e.x, e.y, deathColor, scale, e.isElite);
      if (e.isElite || scale >= 1.2 || Math.random() < 0.55) {
        this.particles.spawnDeathDissolve?.(e.x, e.y, (e.radius || 16) * scale, deathColor, worldAccent);
      }
      if (e.type === 'phase_enemy' || e.type === 'mirror_drone') {
        this.particles.spawnShockwave(e.x, e.y, deathColor, 54, 1.9);
      } else if (e.type === 'repair_drone' || e.type === 'commander') {
        this.particles.spawnSparks(e.x, e.y, deathColor, 8, 175, 1.6);
      }
      const isWeightyFoe = e.type === 'heavy' || e.type === 'carrier' || e.type === 'artillery';
      const shakeIntensity = e.isElite ? 14 : (isWeightyFoe ? 5.6 * scale : 4.5 * scale);
      this.renderer.addShake(e.x - this.player.x, e.y - this.player.y, shakeIntensity);
    }
    if (e._wasShielded && !compactVfx) {
      this.onCombatEvent({
        type: 'enemy_kill',
        target: e,
        position: { x: e.x, y: e.y },
      });
    }
    if (e.isElite && allowDrop) {
      this.loop.triggerHitStop(3);
    } else if (!compactVfx && allowDrop && (e.type === 'heavy' || e.type === 'carrier' || e.type === 'artillery') && !Storage.getReducedMotion?.()) {
      this.loop?.triggerHitStop?.(1);
    }
    if (allowDrop) {
      this.sound.playPrioritySfx?.(
        () => {
          this.sound.playExplosion(e.isElite ? 2.2 : scale);
          if (e.isElite) this.sound.playEliteKill?.();
        },
        { priority: e.isElite ? 2 : 1, duck: 0.16 }
      );
    }

    if (e.isElite) {
      this.particles.spawnShockwave(e.x, e.y, '#facc15', 85, 2.8);
      this.triggerHaptic(26);
      this.comboTimer = Math.min(this.comboMaxTime || 4.0, (this.comboTimer || 0) + 0.55);
      this.comboPopScaleTimer = 0.24;
      if (this.player.hasPerk('shield_leech')) {
        this.player.heal(15);
      }
      if ((this.player.shieldLeechAmount || 0) > 0) {
        this.player.heal(this.player.shieldLeechAmount);
      }
    }

    // Bullet cancel shockwave around defeated elite or heavy threat
    const cancelRadius = e.isElite ? 220 : e.type === 'heavy' ? 140 : 0;
    if (cancelRadius > 0) {
      for (const p of this.projectiles.active) {
        if (!p.isPlayer && p.life > 0 && distSq(p.x, p.y, e.x, e.y) <= cancelRadius * cancelRadius) {
          p.life = 0;
          this.particles.spawnSparks(p.x, p.y, '#38f2ff', 3, 90, 1.5);
        }
      }
    }

    this.levelEnemiesKilled = (this.levelEnemiesKilled || 0) + 1;
    this._runKillCountForMastery = (this._runKillCountForMastery || 0) + 1;
    if (e.opts?.isShadowAce) {
      Storage.addScrap?.(600);
      this.bonusScrapEarned = (this.bonusScrapEarned || 0) + 600;
      this.particles.spawnShockwave(e.x, e.y, '#ff3df2', 140, 3.2);
      this.particles.spawnPopup(e.x, e.y - 34, '♠ SHADOW ACE DEFEATED! +600 ⬡', '#ffd700', 1.4);
      this.sound?.playPowerUp?.(4);
    }
    if (e.opts?.passiveBonus && this.challengingStage?.active) {
      this.challengingStage.killed = (this.challengingStage.killed || 0) + 1;
      const hitCnt = this.challengingStage.killed;
      const totCnt = this.challengingStage.total || 8;
      this.particles.spawnPopup(e.x, e.y - 18, `🎯 BONUS ${hitCnt}/${totCnt}`, '#fbbf24', 1.1);
      if (hitCnt >= totCnt && !this.challengingStage.bonusAwarded) {
        this.challengingStage.bonusAwarded = true;
        const perfScrap = 500;
        const perfScore = 2500 * Math.max(1, this.combo || 1);
        this.bonusScrapEarned = (this.bonusScrapEarned || 0) + perfScrap;
        Storage.addScrap?.(perfScrap);
        this.score += perfScore;
        this.sound.playArcadeStinger?.('challenge_perfect');
        this.particles.spawnShockwave(this.player.x, this.player.y, '#fbbf24', 240, 3.6);
        this.particles.spawnPopup(e.x, e.y - 42, `★ PERFECT CHALLENGE! +${perfScrap} ⬡ ★`, '#42ff9e', 1.45);
        this.showToast?.(`🏆 PERFECT CHALLENGE! +${perfScrap} ⬡ & +${perfScore.toLocaleString('en-IN')} PTS!`, '#42ff9e', 3.0);
        this.challengingStage = null;
      }
    }
    if ((e.score || 0) >= (this.mostValuableKillScore || 0)) {
      this.mostValuableKillScore = e.score || 0;
      const eLabel = e.isElite ? `ELITE ${String(e.type || 'FOE').toUpperCase()}` : String(e.type || 'HOSTILE').toUpperCase();
      this.mostValuableKillName = eLabel;
    }
    this.killProgressPulse = 1.0;
    this._multiKillTimer = 1.0;
    this._multiKillCount = (this._multiKillCount || 0) + 1;
    if (!compactVfx && this._multiKillCount >= 3 && (this._multiKillCount === 3 || this._multiKillCount % 2 === 1)) {
      const mkBonus = 120 * Math.max(1, this.combo || 1);
      this.score += mkBonus;
      const mkLabel = this._multiKillCount >= 5
        ? `✦ MEGA WIPE x${this._multiKillCount}! +${mkBonus}`
        : `✦ TRIPLE STRIKE! +${mkBonus}`;
      this.particles.spawnShockwave(e.x, e.y, '#38f2ff', 68, 2.4);
      this.particles.spawnPopup(e.x, e.y - 26, mkLabel, '#ffd700', 1.2);
      this.addStylePoints?.(8);
      const nowMs = Date.now();
      if (this._multiKillCount >= 4 && !Storage.getReducedMotion?.() && nowMs > (this._slowMoCooldownUntil || 0)) {
        this._slowMoCooldownUntil = nowMs + 4500;
        this.loop?.triggerHitStop?.(2);
      }
    }
    Storage.recordDailyBountyProgress?.('kills', 1, { deferWrite: true });
    Storage.recordDailyBountyProgress?.('combo', this.combo || 1, { mode: 'max', deferWrite: true });
    Storage.recordCodexKill?.(e.type, false, { deferWrite: true });
    const heavySpecialCredit = e.isElite || ['heavy', 'artillery', 'commander', 'shielded', 'carrier'].includes(e.type) ? 2 : 1;
    const quotaRes = this.waveManager.registerKill?.(heavySpecialCredit);
    if (
      this.waveManager.wave === 2 &&
      this.cadetShieldGranted &&
      (this.cadetShieldCharges || 0) > 0 &&
      !this._cadetPrewarnShown &&
      !quotaRes?.reachedQuota &&
      ((this.waveManager.currentWaveQuota || 0) - (this.waveManager.currentWaveKills || 0)) <= 6
    ) {
      this._cadetPrewarnShown = true;
      const expW = (this._cadetMaxProtectedWave || 2) + 1;
      this.showArcadeCallout?.(
        '🛡 CADET SHIELD ENDING SOON',
        '#ffbe4d',
        `PROTECTION ENDS AFTER WAVE ${expW - 1} — STAY SHARP`,
        2.4
      );
    }
    if (
      this.waveManager.wave === 3 &&
      !this._miniBossPrewarnShown &&
      !quotaRes?.reachedQuota &&
      !this.boss &&
      ((this.waveManager.currentWaveQuota || 0) - (this.waveManager.currentWaveKills || 0)) <= 5
    ) {
      this._miniBossPrewarnShown = true;
      this.showArcadeCallout?.(
        '⚠ MINI-BOSS INBOUND SOON',
        '#ffbe4d',
        'WATCH GLOWING TELEGRAPHS & HOLD AN ATOM CHARGE',
        2.1
      );
    }
    if (
      quotaRes?.reachedQuota &&
      !this.waveManager.isBossWave &&
      this._waveCompletionTriggeredForWave !== this.waveManager.wave
    ) {
      this.onWaveComplete(this.waveManager.wave);
    }
    if (!compactVfx) {
      this.particles.spawnKillConfirm?.(e.x, e.y, e.isElite ? '#facc15' : '#38f2ff');
      const flyCount = e.isElite ? 3 : 1;
      for (let fc = 0; fc < flyCount; fc++) {
        this._spawnHudFlyer?.(
          e.x + (Math.random() - 0.5) * 14,
          e.y + (Math.random() - 0.5) * 14,
          e.isElite && fc === 0 ? 'scrap' : 'score',
          e.isElite ? '#ffd700' : '#38f2ff'
        );
      }
    }
    this._awardPoints(e.score, e.x, e.y);
    this.tryUnlockAchievement?.('first_blood');

    // Point-Blank Aggression Bonus (destroying an enemy within 125px)
    const isPointBlank = !compactVfx && !this.mushroomBlast && !this.tsarBomba && this.player && distSq(e.x, e.y, this.player.x, this.player.y) <= 125 * 125;
    if (isPointBlank) {
      const pbBonus = Math.round((e.score || 60) * 0.5);
      this.score += pbBonus;
      this.particles.spawnPopup(e.x, e.y - 16, `⚡ POINT BLANK +${pbBonus}`, '#fde047', 1.05);
      this.addStylePoints?.(5);
    }

    // Formation Clean-Sweep Bonus (wipe a 4+ V-shape or Wall squadron intact)
    const fg = e.opts?.formationGroup;
    if (fg && !fg.done && !this.mushroomBlast && !this.tsarBomba) {
      fg.killed = (fg.killed || 0) + 1;
      if (fg.killed >= fg.total) {
        fg.done = true;
        const formBonus = 400 * Math.max(1, this.combo || 1);
        this.score += formBonus;
        this.particles.spawnShockwave(e.x, e.y, '#fbbf24', 90, 2.6);
        this.particles.spawnPopup(e.x, e.y - 42, `★ FORMATION WIPE! +${formBonus} ★`, '#fbbf24', 1.35);
        this.sound.playComboChime?.(5);
        if (this.powerUps.length < 6) this.powerUps.push(new PowerUp(e.x, e.y, 'coin'));
      }
    }

    // Scarcer power-up drops scaled by wave formula
    if (!allowDrop || this.powerUps.length >= 4) return;
    const curW = this.waveManager.wave || 1;
    const baseDrop = this.waveManager.tuning?.dropChance ?? Math.max(0.09, 0.185 - 0.0075 * curW);
    const dropChance = e.isElite ? Math.min(0.85, baseDrop * 3) : e.type === 'swarmer' ? baseDrop * 0.65 : baseDrop;
    if (Math.random() < dropChance) {
      const canDropAtom = this._canSpawnAtomDrop(curW);
      this.powerUps.push(
        new PowerUp(e.x, e.y, PowerUp.pickRandomType(curW, () => this.waveManager.getDailyRandom(), canDropAtom))
      );
    } else if ((e.isElite || isPointBlank || Math.random() < 0.24) && this.powerUps.length < 4) {
      this.powerUps.push(new PowerUp(e.x, e.y, 'coin'));
    }
  }

  _canSpawnAtomDrop(wave = this.waveManager?.wave || 1) {
    const pl = this.player;
    if (!pl) return false;
    const w = Math.max(1, Number(wave) || 1);
    const maxCap = pl.getMaxAtomCharges?.(w) ?? 2;
    const budgetCap = pl.getAtomWaveBudgetCap?.(w) ?? 1;
    const held = pl.nukeCount || 0;
    const used = pl.atomWaveUsed || 0;
    const activeBombOrbs = (this.powerUps || []).reduce((acc, p) => acc + (p?.type === 'bomb' ? 1 : 0), 0);
    return held + activeBombOrbs < maxCap && used + held + activeBombOrbs < budgetCap;
  }

  _handleBossKilled() {
    const b = this.boss;
    const bossWave = b?.wave || this.waveManager.wave || 1;
    this.boss = null;
    if (this.bossBombs) this.bossBombs.length = 0;
    this.bossBombHintTimer = 0;
    if (this.dangerZones) this.dangerZones.length = 0;
    if (this.envHazards) this.envHazards.length = 0;
    // Bullet-to-Gold Conversion on Boss Kill: vaporize active hostile projectiles into magnetized coins & score
    let convertedBullets = 0;
    for (const p of this.projectiles.active) {
      if (!p.isPlayer && p.life > 0) {
        p.life = 0;
        if (convertedBullets < 16 && (this.powerUps?.length || 0) < 20) {
          this.powerUps.push(new PowerUp(p.x, p.y, 'coin'));
        }
        this.particles.spawnSparks(p.x, p.y, '#fbbf24', 3, 130, 1.5);
        convertedBullets += 1;
      }
    }
    if (convertedBullets > 0) {
      const cancelPts = convertedBullets * 50 * Math.max(1, this.combo || 1);
      this.score += cancelPts;
      this.salvageVacuumTimer = Math.max(this.salvageVacuumTimer || 0, 2.2);
      if (b) {
        this.particles.spawnPopup(b.x, b.y + 38, `🪙 BULLET CANCEL +${cancelPts.toLocaleString('en-IN')}`, '#fde047', 1.3);
      }
    }
    this.bossKillsThisRun = (this.bossKillsThisRun || 0) + 1;
    this._runBossCountForMastery = (this._runBossCountForMastery || 0) + 1;
    const masteryBossRes = Storage.recordShipMastery?.(
      this.player?.skin || Storage.getShipSkin?.() || 'cyan',
      this._runKillCountForMastery || 0,
      1
    );
    this._runKillCountForMastery = 0;
    this._runBossCountForMastery = 0;
    if (masteryBossRes?.leveledUp) {
      this.showToast?.(`★ SHIP MASTERY LV.${masteryBossRes.level}! (+${(masteryBossRes.level - 1) * 3}% MAGNET & DASH)`, '#38f2ff', 3.0);
    }
    const pbRes = Storage.recordSectorTime?.(bossWave, this.waveManager?.waveTimer || 0);
    if (pbRes?.isNewPb && pbRes.sec > 0) {
      this.particles.spawnPopup(b.x, b.y - 76, `⏱ NEW W${bossWave} PB: ${pbRes.sec.toFixed(1)}s!`, '#38f2ff', 1.25);
    }
    const careerStats = Storage.getCareerStats?.() || {};
    if ((careerStats.totalBossKills || 0) + this.bossKillsThisRun >= 5) {
      this.tryUnlockAchievement?.('boss_hunter');
    }
    if ((this.waveBossBombsNeutralized || 0) >= 3 || ((this.atomUsesThisRun || 0) > 0 && (this.atomFiredFlashTimer || 0) > 0)) {
      this.tryUnlockAchievement?.('atomic_expert');
    }
    if ((b?.score || 0) >= (this.mostValuableKillScore || 0)) {
      this.mostValuableKillScore = b?.score || 0;
      this.mostValuableKillName = String(b?.name || 'BOSS').split(' // ')[0];
    }
    this.killProgressPulse = 1.0;
    this.player.applyBossKillFirepowerBoost?.();
    const wasAtomKill = Boolean(this._bossKilledByAtom);
    this._bossKilledByAtom = false;
    if (!wasAtomKill) {
      const duelistScrap = Math.max(25, Math.round(bossWave * 6));
      this.bonusScrapEarned = (this.bonusScrapEarned || 0) + duelistScrap;
      this.particles.spawnPopup(b.x, b.y - 56, `★ DUELIST CLEAR (+${duelistScrap} SCRAP) ★`, '#42ff9e', 1.5);
    }
    Storage.recordDailyBountyProgress?.('bosses', 1, { deferWrite: true });
    Storage.recordCodexKill?.(b?.bossType || 'dreadnought', true, { deferWrite: true });
    Storage.flushCombatStats?.();
    this.waveManager.registerBossKill?.();
    this.onWaveComplete(bossWave, { bossEliminated: true, bossName: b?.name || 'BOSS' });
    this._syncAudioState();

    // Mirror hero-ship multi-stage catastrophic explosion + impact slow-mo onto killed Boss
    this.particles?.fadeForDraft?.();
    this.bossKillSeqTimer = 0.92;
    this.atomSlowMoTimer = Math.max(this.atomSlowMoTimer || 0, 0.72);
    this.bossDeathQueue = [
      { x: b.x - 24, y: b.y - 16, color: '#fbbf24', scale: 1.8, delay: 0.14 },
      { x: b.x + 26, y: b.y + 12, color: '#ff385c', scale: 1.9, delay: 0.28 },
      { x: b.x - 18, y: b.y + 22, color: '#38f2ff', scale: 2.0, delay: 0.44 },
      { x: b.x + 20, y: b.y - 24, color: '#ff3df2', scale: 2.1, delay: 0.60 },
      { x: b.x, y: b.y, color: '#ffffff', scale: 2.6, delay: 0.76 },
    ];
    this.camera?.setCinematicFocus?.(b.x, b.y, 1.38);
    this.particles.spawnExplosion(b.x, b.y, '#38f2ff', 2.8);
    this.particles.spawnExplosion(b.x + 16, b.y - 12, '#ff385c', 2.2);
    this.particles.spawnExplosion(b.x - 16, b.y + 10, '#ffd700', 2.0);
    this.particles.spawnShockwave(b.x, b.y, '#ff3df2', 220, 4.0);
    this.flashScreen('#7df9ff', 0.13, 0.34);
    this.renderer.addShake(0, 1, 24);
    this.loop.triggerHitStop(7);
    this.triggerHaptic([32, 20, 48]);
    this.sound.playPrioritySfx?.(() => this.sound.playExplosion(2.8), { priority: 3, duck: 0.22 });

    this._awardPoints(b.score, b.x, b.y, 1.4);
    this.addFever?.(35);
    Storage.recordLossStreak?.(false);

    if (this.player.hasPerk('shield_leech')) {
      this.player.heal(25);
      this.particles.spawnPopup(this.player.x, this.player.y - 28, '+25 BOSS DRAIN', '#42ff9e', 1.35);
    }

    // Rare major-boss milestone TSAR grant (first Wave 5/10 boss clear only when holding 0) + weighted Boss kill progress
    this.addTsarChargeProgress?.(12);
    if (!this._firstMajorBossTsarGranted && (bossWave === 5 || bossWave === 10) && !this.tsarBomba && (this.player.tsarBombaCount || 0) === 0) {
      this._firstMajorBossTsarGranted = true;
      this.player.tsarBombaCount = 1;
      this.particles.spawnShockwave(b.x, b.y, '#dc2626', 230, 4.5);
      this.showToast('☢ TSAR READY — MAKE IT COUNT [T]!', '#dc2626', 2.8);
      this.onHudSync?.();
    }

    // Guaranteed celebratory power-up drops (1 ATOM bomb reward only if ATOM limit is not full + 1 rotating upgrade on boss kill)
    const canHoldMoreAtom = this._canSpawnAtomDrop(bossWave);
    this.powerUps.push(new PowerUp(b.x - 28, b.y, canHoldMoreAtom ? 'bomb' : 'overdrive'));
    const secondaryType = PowerUp.TYPES[(b.tier + 1) % PowerUp.TYPES.length];
    this.powerUps.push(new PowerUp(b.x + 28, b.y, secondaryType === 'bomb' || secondaryType === 'double' ? 'overdrive' : secondaryType));
  }

  addTsarChargeProgress(kills = 1, opts = {}) {
    if (this.isTestFlight || this.state !== 'PLAYING' || !this.player) return 0;
    const curW = this.waveManager?.wave || 1;
    this.player.tsarChargeKills = this.tsarChargeKills || 0;
    const res = this.player.addTsarChargeProgress(kills, curW, opts);
    this.tsarChargeKills = res.progress;
    if (res.granted > 0) {
      this.particles.spawnShockwave(this.player.x, this.player.y, '#dc2626', 150, 3.2);
      if ((this._tsarReadyCalloutCount || 0) < 2 && !this.isTestFlight) {
        this._tsarReadyCalloutCount = (this._tsarReadyCalloutCount || 0) + 1;
        this.showArcadeCallout?.('☢ TSAR READY', '#ff5c38', 'PRESS [T] OR TAP TSAR BUTTON', 1.65);
      } else {
        this.showToast(`☢ TSAR READY — MAKE IT COUNT [T]! (${res.target} KILLS)`, '#ff385c', 2.6);
      }
      this.sound?.playAtomReady?.();
    }
    this.onHudSync?.();
    return res.granted;
  }

  getStyleRankInfo() {
    const s = Math.max(0, Math.min(100, this.styleScore || 0));
    if (s >= 90) return { rank: 'SSS', color: '#ff2d95', scoreMult: 1.35, frac: (s - 90) / 10 };
    if (s >= 74) return { rank: 'SS', color: '#ffd700', scoreMult: 1.25, frac: (s - 74) / 16 };
    if (s >= 58) return { rank: 'S', color: '#38f2ff', scoreMult: 1.15, frac: (s - 58) / 16 };
    if (s >= 40) return { rank: 'A', color: '#42ff9e', scoreMult: 1.10, frac: (s - 40) / 18 };
    if (s >= 24) return { rank: 'B', color: '#60a5fa', scoreMult: 1.05, frac: (s - 24) / 16 };
    if (s >= 10) return { rank: 'C', color: '#cbd5e1', scoreMult: 1.0, frac: (s - 10) / 14 };
    return { rank: 'D', color: '#64748b', scoreMult: 1.0, frac: s / 10 };
  }

  triggerWingmanComms(text, color = '#38f2ff', urgent = false, duration = 1.9, opts = {}) {
    if (!text) return null;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (!urgent && now < (this._commsCooldownUntil || 0)) return null;
    this._commsCooldownUntil = now + 2400;
    this.wingmanComms = {
      text: String(text),
      color,
      timer: duration,
      maxTimer: duration,
      elapsed: 0,
      typewriter: Boolean(opts?.typewriter),
    };
    this.sound?.playRadioChirp?.(urgent);
    return this.wingmanComms;
  }

  addStylePoints(pts) {
    const prevRank = this.getStyleRankInfo().rank;
    this.styleScore = Math.min(100, (this.styleScore || 0) + pts);
    const next = this.getStyleRankInfo();
    if (next.rank !== prevRank && (next.rank === 'S' || next.rank === 'SS' || next.rank === 'SSS')) {
      this.particles?.spawnPopup?.(this.player.x, this.player.y - 54, `★ RANK ${next.rank} ★`, next.color, 1.3);
      this.sound?.playComboChime?.(next.rank === 'SSS' ? 5 : 4);
    }
    return next;
  }

  _awardPoints(basePoints, x, y, popupScale = 1) {
    const prevCombo = this.combo || 1;
    const tierOf = (c) => (c >= 8 ? 4 : c >= 5 ? 3 : c >= 3 ? 2 : 1);
    this.combo = Math.min(16, this.combo + 1);
    this.waveComboPeak = Math.max(this.waveComboPeak || 1, this.combo);
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.comboTimer = this.comboMaxTime;
    this.comboPopScaleTimer = 0.24;
    if (tierOf(this.combo) > tierOf(prevCombo)) {
      this.comboTierPulseTimer = 0.50;
    }
    if (this.combo >= 12) this.tryUnlockAchievement?.('combo_12');
    if (this.combo >= 16) this.tryUnlockAchievement?.('combo_20');
    const styleInfo = this.addStylePoints(basePoints >= 250 ? 14 : 8);

    const edgeColor = this.combo >= 8 ? '#ff3df2' : this.combo >= 5 ? '#ff3df2' : this.combo >= 3 ? '#ffd700' : '#38f2ff';
    const edgeIntensity = this.combo >= 8 ? Math.min(1.0, 0.55 + this.combo / 24) : Math.min(0.65, this.combo / 15);
    this.comboEdgeGlow = { timer: 0.42, maxTimer: 0.42, color: edgeColor, intensity: edgeIntensity };

    if (this.combo === 3 || this.combo === 5 || this.combo === 10 || this.combo === 15 || this.combo === 20) {
      const highMilestone = this.combo >= 15;
      if (this.combo >= 3 && this.combo > prevCombo) {
        this.flashScreen(this.combo >= 10 ? '#ff3df2' : '#ffd700', this.combo >= 10 ? 0.09 : 0.06, 0.20);
        this.particles.spawnSparks(this.player.x, this.player.y, highMilestone ? '#ff3df2' : '#ffd700', highMilestone ? 12 : 8, 190, 1.9);
        this.perfectDodgeSlowMoTimer = Math.max(this.perfectDodgeSlowMoTimer || 0, this.combo === 3 ? 0.07 : 0.09);
        this.camera?.addShake?.(0.18);
      }
      this.particles.spawnPopup(
        this.player.x,
        this.player.y - 46,
        highMilestone ? `🔥 COMBO x${this.combo}! 🔥` : `COMBO x${this.combo}!`,
        highMilestone ? '#ffbe4d' : edgeColor,
        Math.min(1.9, 1.08 + this.combo * 0.05)
      );
      if (highMilestone) {
        this.particles.spawnShockwave(this.player.x, this.player.y, '#ff2d95', 75, 2.2);
      }
      if (this.combo === 5 || this.combo === 10 || this.combo === 12 || this.combo === 15 || this.combo === 20) {
        this.renderer.addShake(0, 1, 5);
      }
      if ((this.combo === 10 || this.combo === 16) && this.combo > prevCombo && this.player) {
        this.player.magnetBoostTimer = Math.max(this.player.magnetBoostTimer || 0, 3.2);
        this.salvageVacuumTimer = Math.max(this.salvageVacuumTimer || 0, 2.2);
        this.particles.spawnPopup(this.player.x, this.player.y - 64, '🧲 COMBO FEVER — ORB SWEEP!', '#a855f7', 1.25);
        this.sound.playComboChime?.(6);
      }
      this._syncAudioState();
    }

    // Trigger Hyper Overdrive at high combo
    if (this.combo >= 8 && !this.player.isHyperOverdrive) {
      this.player.isHyperOverdrive = true;
      this.sound.playHyperOverdrive?.();
      this.sound.playArcadeStinger?.('weapon_max');
      this.showArcadeCallout('⚡ HYPER OVERDRIVE', '#ffd700', 'MAX FIREPOWER ENGAGED', 1.55);
      this.pickupEdgeGlow = { timer: 0.65, maxTimer: 0.65, color: '#ffd700' };
      this.particles.spawnPopup(
        this.player.x,
        this.player.y - 36,
        '⚡ HYPER OVERDRIVE ⚡',
        '#ffd700',
        1.35
      );
      this.renderer.addShake(0, 1, 7);
    }
    if (this.combo > prevCombo) {
      const strong = this.combo === 5 || this.combo === 8 || this.combo % 5 === 0;
      this.triggerHaptic(strong ? 18 : 10);
    }

    // Nova Burst (Nova Seed / Wave 30 Milestone): combo milestone at x8+ triggers radial Nova blast
    if (this.player?.novaSeedActive && !this._insideNovaBurst && (this.combo === 8 || this.combo === 12 || this.combo === 16) && this.combo > prevCombo) {
      this._insideNovaBurst = true;
      try {
        const px = this.player.x;
        const py = this.player.y;
        const novaR = 230;
        const novaDmg = Math.round(105 * (this.player.powerMultiplier || 1) * (this.player.getBossPowerScale?.() || 1));
        this.particles.spawnShockwave(px, py, '#ff3df2', novaR, 3.6);
        this.particles.spawnShockwave(px, py, '#ffd700', Math.round(novaR * 0.72), 2.8);
        this.particles.spawnPopup(px, py - 54, '💥 NOVA BURST! 💥', '#ff3df2', 1.45);
        this.flashScreen('#ff3df2', 0.10, 0.25);
        this.renderer.addShake(0, 1, 9);
        this.sound.playExplosion?.(2.0);
        for (const p of this.projectiles.active) {
          if (!p.isPlayer && p.life > 0 && distSq(px, py, p.x, p.y) <= novaR * novaR) {
            p.life = 0;
          }
        }
        for (let i = this.enemies.length - 1; i >= 0; i--) {
          const foe = this.enemies[i];
          if (!foe) continue;
          if (distSq(px, py, foe.x, foe.y) <= novaR * novaR) {
            const res = foe.takeDamage(novaDmg);
            if (res.killed || (typeof res === 'boolean' && res)) {
              this._handleEnemyKilled(i, true);
            }
          }
        }
        if (this.boss && distSq(px, py, this.boss.x, this.boss.y) <= novaR * novaR) {
          this._damageBossCore(novaDmg);
        }
      } finally {
        this._insideNovaBurst = false;
      }
    }

    let gained = basePoints * (this.combo + (this.scoreMultiplierBonus || 0));
    if (this.player?.isClutchActive) {
      gained = Math.round(gained * 1.5);
    }
    if (this.player.scoreMultiplier && this.player.scoreMultiplier > 1) {
      gained = Math.round(gained * this.player.scoreMultiplier);
    }
    if (this.player.scannerBoost && basePoints >= 250) {
      gained = Math.round(gained * 1.2);
    }
    if (this.dailyChallenge && this.dailyChallenge.scoreMult) {
      gained = Math.round(gained * this.dailyChallenge.scoreMult);
    }
    if (styleInfo && styleInfo.scoreMult > 1) {
      gained = Math.round(gained * styleInfo.scoreMult);
    }
    const diffMult = DifficultyDirector.getPreset(this.difficultyMode || 'normal').scoreMult || 1.0;
    if (diffMult !== 1.0) {
      gained = Math.round(gained * diffMult);
    }
    this.score += gained;
    Storage.addPilotXp?.(Math.max(1, Math.floor(gained * 0.15)), { deferWrite: true });

    if (this.combo >= 2 && this.combo % 2 === 0) {
      const nowChime = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (nowChime - (this._lastComboChimeMs || 0) >= 75) {
        this._lastComboChimeMs = nowChime;
        this.sound.playComboChime(this.combo);
      }
    }
    if ((this.combo === 3 || this.combo === 5 || this.combo === 8) && (this._comboTierPulsed || 0) < this.combo && this.player) {
      this._comboTierPulsed = this.combo;
      const tierCol = this.combo >= 8 ? '#ff6bff' : this.combo >= 5 ? '#ff3df2' : '#ffd700';
      this.player.comboTrailColor = tierCol;
      this.comboTierPulseTimer = 0.55;
      this.comboEdgeGlow = {
        timer: 0.48,
        maxTimer: 0.48,
        color: tierCol,
        intensity: this.combo >= 8 ? 0.92 : this.combo >= 5 ? 0.72 : 0.52,
      };
      this.particles?.spawnShockwave?.(
        this.player.x,
        this.player.y,
        tierCol,
        this.combo >= 8 ? 96 : 76,
        this.combo >= 8 ? 2.5 : 2.0
      );
      this.sound?.playComboChime?.(this.combo + (this.combo >= 8 ? 3 : 1));
    }
  }

  triggerHaptic(pattern = 18) {
    const profile = Storage.getHapticProfile?.() || (Storage.getHapticsEnabled?.() === false ? 'off' : 'full');
    if (Storage.getReducedMotion?.() || profile === 'off') return;
    const nowHap = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (typeof pattern === 'number' && nowHap - (this._lastGameHapticMs || 0) < 65) {
      return;
    }
    this._lastGameHapticMs = nowHap;
    const rawDur = Array.isArray(pattern) ? Math.min(200, pattern.reduce((a, b) => a + Number(b || 0), 0)) : Math.max(14, Math.min(180, Number(pattern) || 18));
    const scale = profile === 'light' ? 0.45 : 1.0;
    const scaledDur = Math.max(10, Math.round(rawDur * scale));
    const outPattern = profile === 'light' ? scaledDur : pattern;
    const strength = Math.min(1, scaledDur / 70);
    this.input?.vibrateGamepad?.(scaledDur + 20, strength * 0.45, strength * 0.85);
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(outPattern);
      } catch (_) { }
    }
  }

  _damagePlayer(amount, dirX, dirY, sourceName = 'HOSTILE FIRE') {
    if (this.player.atomShieldActive || this.player.atomShieldTimer > 0) {
      this.particles.spawnSparks(this.player.x, this.player.y, '#00ffff', 6, 180, 2);
      this.particles.spawnShockwave(this.player.x, this.player.y, '#ffd700', 36, 1.2);
      this.sound.playShieldDeflect?.();
      return false;
    }
    this.lastDamageSource = sourceName;
    if ((dirX || 0) !== 0 || (dirY || 0) !== 0) {
      this.lastDamagePos = {
        x: Math.round(this.player.x - dirX * 72),
        y: Math.round(this.player.y - dirY * 72),
      };
    } else {
      this.lastDamagePos = { x: Math.round(this.player.x), y: Math.round(this.player.y) };
    }
    const hadShield = this.player.hp > 30;
    const isCollision =
      String(sourceName).includes('COLLISION') ||
      String(sourceName).includes('IMPACT') ||
      String(sourceName).includes('RAM');
    const curW = this.waveManager?.wave || 1;
    const earlyCollisionMult = !isCollision
      ? 1.0
      : curW <= 2
        ? 0.50
        : curW === 3
          ? 0.75
          : 1.0;
    const assistDmgMult = this.dailyChallenge ? 1.0 : (Storage.getAssistPrefs?.().damageTakenMult ?? 1.0);
    let stabilizedDamage = Math.max(
      1,
      Math.round(amount * (this.player.lifeStabilityMult ?? 0.75) * earlyCollisionMult * assistDmgMult)
    );
    if (isCollision && curW <= 2 && !String(sourceName).includes('TITAN')) {
      stabilizedDamage = Math.min(curW === 1 ? 7 : 9, stabilizedDamage);
    }
    if (
      (this.cadetShieldCharges || 0) > 0 &&
      curW <= 2 &&
      !this.player.isInvulnerable &&
      (this.player.hp - stabilizedDamage) <= 25
    ) {
      this.cadetShieldCharges -= 1;
      this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, 1.25);
      this.particles.spawnShockwave(this.player.x, this.player.y, '#38f2ff', 72, 2.4);
      this.particles.spawnPopup(this.player.x, this.player.y - 34, '🛡 CADET SHIELD SAVED YOU!', '#38f2ff', 1.2);
      this.sound.playShieldDeflect?.();
      this.flashScreen('#38f2ff', 0.14, 0.22);
      if (this.cadetShieldCharges <= 0 && !this._cadetDepletedShown) {
        this._cadetDepletedShown = true;
        this.cadetDepletedFlashTimer = 2.0;
        this.showToast?.('⚠ CADET SHIELD DEPLETED — FULL DAMAGE', '#ff385c', 2.6, { urgent: true });
      }
      return false;
    }
    if (!this.player.takeDamage(stabilizedDamage, isCollision)) return false;

    if (hadShield && this.player.hp <= 30 && this.player.hp > 0) {
      this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, 0.14);
      this.shieldBreakFlashTimer = 0.85;
      const sbPan = Math.max(-0.6, Math.min(0.6, ((this.player.x / Math.max(1, this.renderer?.width || 640)) - 0.5) * 1.2));
      this.sound.playShieldBreak?.(sbPan);
      this.onCombatEvent({
        type: 'player_shield_break',
        position: { x: this.player.x, y: this.player.y },
        direction: { x: dirX, y: dirY },
      });
    }

    if (this.player.lastWaveEmergencyShield) {
      this.player.lastWaveEmergencyShield = false;
      this.particles.spawnShockwave(this.player.x, this.player.y, '#42ff9e', 110, 2.4);
      this.showToast?.('🛡 WAVE AEGIS EMERGENCY SHIELD ACTIVATED!', '#42ff9e', 2.2);
    }

    this.triggerHaptic(hadShield ? 25 : [45, 20, 45]);
    this.onHudSync?.();

    this.damageTakenThisWave = true;
    this.waveDamageTakenAmount = (this.waveDamageTakenAmount || 0) + stabilizedDamage;
    this.damageTakenThisRun = (this.damageTakenThisRun || 0) + stabilizedDamage;
    this.timeSinceLastDamage = 0;
    this._corruptedBountyTimer = 0;
    if (!Array.isArray(this._recentDamageEvents)) this._recentDamageEvents = [];
    this._recentDamageEvents.push({ t: this.runSurvivalSeconds || 0, amount: stabilizedDamage });

    // Reset combo and drop Style Rank cleanly on damage
    this.combo = 1;
    this.comboTimer = 0;
    this.styleScore = Math.max(0, (this.styleScore || 0) - 28);
    this.player.isHyperOverdrive = false;
    this._syncAudioState();

    if (this.player.lastEmergencyHeal > 0) {
      this.particles.spawnPopup(this.player.x, this.player.y - 46, '+30 EMERGENCY REPAIR', '#42ff9e', 1.35);
      this.player.lastEmergencyHeal = 0;
    }

    const shakeMag = Math.min(28, Math.max(10, 7 + stabilizedDamage * 0.35));
    this.renderer.addShake(dirX, dirY, shakeMag);
    this.flashScreen('#ff2d4a', 0.12, 0.42);
    if (!Storage.getReducedMotion?.()) {
      this.chromaticTimer = Math.max(this.chromaticTimer || 0, 0.24);
    }
    if ((dirX || 0) !== 0 || (dirY || 0) !== 0) {
      this.player.shieldRippleTimer = 0.28;
      this.player.shieldRippleAngle = Math.atan2(dirY, dirX);
      this.damageDirectionIndicator = {
        angle: Math.atan2(dirY, dirX),
        timer: 0.52,
        maxTimer: 0.52,
        hadShield,
      };
    } else {
      this.player.shieldRippleTimer = 0.28;
      this.damageDirectionIndicator = {
        angle: -Math.PI / 2,
        timer: 0.42,
        maxTimer: 0.42,
        hadShield,
      };
    }
    this.loop.triggerHitStop(3);

    const plPan = Math.max(-0.6, Math.min(0.6, ((this.player.x / Math.max(1, this.renderer?.width || 640)) - 0.5) * 1.2));
    const shieldJustBroke = hadShield && this.player.hp <= 30 && this.player.hp > 0;
    this.player.hitFlashColor = shieldJustBroke ? '#ffffff' : hadShield ? '#00d4ff' : '#ff385c';
    if (hadShield) {
      // High shield deflection / shield-break feedback
      this.particles.spawnSparks(this.player.x, this.player.y, shieldJustBroke ? '#ffffff' : '#38f2ff', shieldJustBroke ? 18 : 14, 290, 2.7);
      this.particles.spawnShockwave(this.player.x, this.player.y, shieldJustBroke ? '#fb7185' : '#38f2ff', shieldJustBroke ? 68 : 38, 2.2);
      this.sound.playShieldDeflect?.(plPan);
      if (shieldJustBroke) {
        this.sound.playPrioritySfx?.(() => this.sound.playPlayerHit?.(plPan), { priority: 2, duck: 0.18 });
        this.particles.spawnPopup(this.player.x, this.player.y - 34, '⚠ SHIELD BROKEN!', '#fb7185', 1.2);
      }
    } else {
      // Critical hull breach: fiery red sparks
      this.particles.spawnSparks(this.player.x, this.player.y, '#ff385c', 18, 300, 3.0);
      this.sound.playPrioritySfx?.(() => this.sound.playPlayerHit(plPan), { priority: 2, duck: 0.18 });
    }

    const shortSource = String(sourceName || 'HOSTILE FIRE')
      .replace('HULL IMPACT', 'BUMP')
      .replace('DOCKING RAM', 'RAM')
      .slice(0, 18);
    this.particles.spawnPopup(
      this.player.x,
      this.player.y - 24,
      `-${stabilizedDamage} · ${shortSource}`,
      hadShield ? '#38f2ff' : '#ff385c',
      1.22
    );
    if (!this._firstHitDashHintShown && curW <= 3 && (this.player.dashCharges || 0) > 0 && this.player.hp > 0 && !this.isTestFlight) {
      this._firstHitDashHintShown = true;
      const isTouch = this.renderer?._isTouchPlatform?.() && !this.input?.keyboardSessionDetected;
      this.showToast?.(
        isTouch
          ? '💨 TIP: Double-tap Dash grants invulnerability & cancels bullets!'
          : '💨 TIP: [SHIFT] Phase Dash grants invulnerability & cancels bullets!',
        '#38f2ff',
        2.7,
        { queueIfBusy: true }
      );
    }

    if (this.player.hp <= 0) {
      this._triggerGameOver();
    } else if (
      !this.lastStandUsed &&
      this.player.hp <= (this.player.maxHp || 100) * 0.20
    ) {
      this.lastStandUsed = true;
      this.lastStandTimer = 0.85;
      this.player.invulnTimer = Math.max(this.player.invulnTimer || 0, 1.4);
      this.player.dashCharges = Math.min(
        (this.player.dashMaxCharges || 3) + 1,
        (this.player.dashCharges || 0) + 1
      );
      for (const p of this.projectiles.active) {
        if (!p.isPlayer && p.life > 0 && distSq(p.x, p.y, this.player.x, this.player.y) <= 190 * 190) {
          p.life = 0;
          this.particles.spawnSparks(p.x, p.y, '#a855f7', 3, 140, 1.5);
        }
      }
      this.sound?.playLevelUp?.();
      this.particles.spawnShockwave(this.player.x, this.player.y, '#a855f7', 190, 4.0);
      this.flashScreen('#a855f7', 0.14, 0.42);
      this.particles.spawnPopup(this.player.x, this.player.y - 48, '⚡ LAST STAND — 1.4s INVULN!', '#e879f9', 1.45);
    }
    return true;
  }

  reviveFromGameOver() {
    if (this.state !== 'GAME_OVER' || this.revivedThisRun || !this.player) return false;
    this.revivedThisRun = true;
    this.state = 'PLAYING';
    this.enteringInitials = false;
    this.deathSeqTimer = 0;
    this.deathSeqMax = 0;
    this.player.hp = Math.max(1, Math.ceil((this.player.maxHp || 3) * 0.6));
    this.player.invulnTimer = 3.2;
    this.bossBombs.length = 0;
    this.projectiles?.update?.((p) => Boolean(p.isPlayer));
    this.camera?.clearCinematicFocus?.();
    this.particles?.spawnExplosion?.(this.player.x, this.player.y, '#42ff9e', 2.0);
    this.sound?.playPowerUp?.(4);
    this.showToast?.('SECOND CHANCE ACTIVATED!', '#42ff9e', 2.2);
    this._syncAudioState();
    this.onHudSync?.();
    return true;
  }

  doubleGameOverScrap() {
    if (this.state !== 'GAME_OVER' || this.scrapDoubledThisRun || (this.lastScrapEarned || 0) <= 0) return 0;
    this.scrapDoubledThisRun = true;
    const bonus = Math.max(1, Math.round(this.lastScrapEarned));
    Storage.addScrap?.(bonus);
    this._alreadySettledScrap = (this._alreadySettledScrap || 0) + bonus;
    this.lastScrapEarned += bonus;
    this.analytics?.syncUpgrades?.({
      pendingPoints: Storage.getPendingScrapSync?.() || 0,
      hangarUnlocks: Storage.getHangarUnlocks?.() || [],
      hangarLoadout: Storage.getHangarLoadout?.() || null,
    });
    this.sound?.playComboChime?.(5);
    this.showToast?.(`+⬡ ${bonus.toLocaleString('en-IN')} 2× SCRAP BONUS!`, '#fbbf24', 2.2);
    this.onHudSync?.();
    return bonus;
  }

  continueFromGameOverWithScrap() {
    if (
      this.state !== 'GAME_OVER' ||
      this.continueUsedThisRun ||
      this.isPracticeMode ||
      this.isTestFlight ||
      !this.player ||
      (this.continueOfferTimer || 0) <= 0
    ) {
      return false;
    }
    const spent = Storage.spendScrap?.(150);
    if (!spent?.ok) {
      this.showToast?.('NEED 150 ⬡ SCRAP TO CONTINUE', '#ff5277', 1.8);
      return false;
    }
    this.continueUsedThisRun = true;
    this.continueOfferTimer = 0;
    this.state = 'PLAYING';
    this.enteringInitials = false;
    this.deathSeqTimer = 0;
    this.deathSeqMax = 0;
    this.player.hp = Math.max(1, Math.ceil((this.player.maxHp || 100) * 0.65));
    this.player.invulnTimer = 3.2;
    this.bossBombs.length = 0;
    this.projectiles?.update?.((p) => Boolean(p.isPlayer));
    this.camera?.clearCinematicFocus?.();
    this.particles?.spawnShockwave?.(this.player.x, this.player.y, '#38f2ff', 220, 4.0);
    this.particles?.spawnExplosion?.(this.player.x, this.player.y, '#42ff9e', 2.0);
    this.sound?.playPowerUp?.(4);
    this.showToast?.('⚡ INSERTED 150 ⬡ — CONTINUE ACTIVATED!', '#42ff9e', 2.4);
    this._syncAudioState();
    this.onHudSync?.();
    return true;
  }

  _triggerGameOver() {
    this.state = 'GAME_OVER';
    const eligibleContinue = Boolean(
      !this.continueUsedThisRun &&
      !this.isPracticeMode &&
      !this.isTestFlight &&
      (this.waveManager?.wave || 1) >= 2 &&
      (Storage.getScrap?.() || 0) >= 150
    );
    this.continueOfferTimer = eligibleContinue ? 10.0 : 0;
    this.sound?.stopHaptics?.();
    Storage.flushCombatStats?.();
    Storage.clearActiveSession();
    this.terminatedBy = this.lastDamageSource || 'HOSTILE COMBAT';
    Storage.setLastDeathSource?.(this.terminatedBy);
    this.announceA11y(`Signal lost. Score ${this.score || 0}, Wave ${this.waveManager?.wave || 1}`);

    // Settle run score & bonus salvage into persistent upgrade points cleanly (disabled in Practice Mode)
    const scrapEarned = this.isPracticeMode ? 0 : (this._settleRunPoints?.() || 0);

    if (!this.isPracticeMode) {
      // Telemetry: record run score, upgrade points, survival time, ability usage, and balance stats
      this.analytics?.onGameOver?.({
        score: this.score,
        wave: this.waveManager.wave,
        maxCombo: this.maxCombo,
        enemiesKilled: this.enemiesKilledThisRun || 0,
        bossKills: this.bossKillsThisRun || 0,
        difficulty: this.difficultyMode || 'normal',
        gameMode: this.gameMode || 'standard',
        dashUses: this.dashUsesThisRun || 0,
        perfectDodges: this.perfectDodgesThisRun || 0,
        atomUses: this.atomUsesThisRun || 0,
        damageTaken: this.damageTakenThisRun || 0,
        nearMisses: this.nearMissCount || 0,
        bossAttempts: this.bossAttemptsThisRun || 0,
        pointsEarned: scrapEarned,
        skin: this.player?.skin || 'cyan',
        perks: this.player?.perks || [],
        reason: this.terminatedBy,
      });

      Storage.recordBalanceTelemetry?.({
        survivalSeconds: this.runSurvivalSeconds || 0,
        damageTaken: this.damageTakenThisRun || 0,
        wavesCleared: Math.max(0, (this.waveManager.wave || 1) - 1),
        dashUses: this.dashUsesThisRun || 0,
        perfectDodges: this.perfectDodgesThisRun || 0,
        atomUses: this.atomUsesThisRun || 0,
        bossAttempts: this.bossAttemptsThisRun || 0,
        bossKills: this.bossKillsThisRun || 0,
        terminatedBy: this.terminatedBy,
      });
    }

    this.lastScrapEarned = scrapEarned;
    if (!this.isPracticeMode) {
      if ((this.waveManager?.wave || 1) <= 4 && (this.bossKillsThisRun || 0) === 0) {
        Storage.recordLossStreak?.(true);
      } else {
        Storage.recordLossStreak?.(false);
      }
    }
    if (!this.isPracticeMode && scrapEarned > 0) {
      Storage.recordDailyBountyProgress?.('scrap', scrapEarned);
    }
    this.deathSeqTimer = this.maxCombo >= 5 ? 1.55 : 1.15;
    this.deathSeqMax = this.deathSeqTimer;
    this.scrapCountAnimTimer = 0;
    const goShots = this.shotsFiredThisRun || 0;
    const goHits = Math.min(goShots, this.shotsHitThisRun || 0);
    const goAccPct = goShots > 0 ? Math.round((goHits / goShots) * 100) : 100;
    this.goTally = {
      accPct: goAccPct,
      nearMisses: this.nearMissCount || 0,
      bossKills: this.bossKillsThisRun || 0,
      maxCombo: this.maxCombo || 1,
      timer: 0,
      duration: 1.4,
      lastTickStep: -1,
      skipped: false,
    };
    this.camera?.setCinematicFocus?.(this.player.x, this.player.y, 1.38);

    if (!this.isPracticeMode) {
      Storage.recordCareerProgress?.(
        this.waveManager.wave,
        this.enemiesKilledThisRun || 0,
        this.bossKillsThisRun || 0
      );
      Storage.recordRunCompleted?.();
      Storage.updatePlayerSkillRating?.({
        waveReached: this.waveManager?.wave || 1,
        deaths: 1,
        avgCombo: this.maxCombo || 1,
        dmgTaken: this.damageTakenThisRun || 0,
      });
      const finalRunXp = Math.floor(this.score * 0.1);
      if (finalRunXp > 0) {
        this.awardPilotXp?.(finalRunXp);
      }
    }

    // Multi-stage catastrophic death explosion
    this.particles.spawnExplosion(this.player.x, this.player.y, '#38f2ff', 2.6);
    this.particles.spawnExplosion(this.player.x + 12, this.player.y - 10, '#ff385c', 2.0);
    this.particles.spawnExplosion(this.player.x - 14, this.player.y + 8, '#ffd700', 1.8);
    this.renderer.addShake(0, 1, 24);
    this.sound.playPrioritySfx?.(() => this.sound.playExplosion(2.8), { priority: 3, duck: 0.22 });

    const activeDiff = this.difficultyMode || 'normal';
    this.scoresDifficultyTab = activeDiff;
    if (!this.isPracticeMode && (this.score || 0) > 0) {
      const rankNow = this.getRunPerformanceRank?.()?.grade || 'C';
      const tagNow = Storage.getLastPilotTag?.() || 'ACE';
      Storage.recordDailyScore?.(tagNow, this.score, this.waveManager?.wave || 1, rankNow);
      this.dailyRankInfo = Storage.getDailyRankInfo?.(this.score);
    } else {
      this.dailyRankInfo = null;
    }
    this.highScores = Storage.getHighScores(activeDiff);
    this.enteringInitials = this.isPracticeMode ? false : Storage.isHighScore(this.score, activeDiff);
    this.playerInitials = this.enteringInitials ? (Storage.getLastPilotTag?.() || 'ACE') : '';
    this._syncAudioState();
    if (this.enteringInitials) {
      this.sound?.playNewBest?.();
    } else {
      if (!Storage.hasSeenSettingsTip?.() && (Storage.getCareerStats?.()?.totalRuns || 0) <= 1) {
        Storage.markSettingsTipSeen?.();
        this.showToast?.('⚙ TIP: Adjust volume, Auto-Fire & Clean HUD anytime in Settings [P]!', '#7dd3fc', 2.6, { queueIfBusy: true });
      }
      this.checkPendingAppUpdateModal?.();
    }
    this.onHudSync?.();
  }

  generateShareCardBlob({ score = 0, wave = 1, combo = 1, nearMisses = 0, skin = 'CYAN', rank = 'CADET' } = {}) {
    try {
      if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
        return Promise.resolve(null);
      }
      const c = document.createElement('canvas');
      c.width = 600;
      c.height = 320;
      const g = c.getContext?.('2d');
      if (!g) return Promise.resolve(null);
      g.fillStyle = '#070b18';
      g.fillRect(0, 0, 600, 320);
      g.strokeStyle = '#38f2ff';
      g.lineWidth = 4;
      g.strokeRect(10, 10, 580, 300);
      g.fillStyle = '#38f2ff';
      g.font = 'bold 20px monospace';
      g.fillText('SOLDIER OF GALAXY // MISSION CARD', 30, 52);
      g.fillStyle = '#ffffff';
      g.font = 'bold 46px monospace';
      g.fillText(`${Number(score).toLocaleString('en-IN')} PTS`, 30, 122);
      g.fillStyle = '#fbbf24';
      g.font = 'bold 22px monospace';
      g.fillText(`WAVE ${wave}   •   COMBO x${combo}   •   ${nearMisses} GRAZES`, 30, 180);
      g.fillStyle = '#42ff9e';
      g.font = 'bold 18px monospace';
      g.fillText(`RANK: ${rank}   •   CHASSIS: ${skin}`, 30, 232);
      g.fillStyle = '#94a3b8';
      g.font = '15px monospace';
      g.fillText('Play Soldier Of Galaxy — Beat this run!', 30, 282);
      return new Promise((resolve) => {
        if (typeof c.toBlob === 'function') c.toBlob((blob) => resolve(blob), 'image/png');
        else resolve(null);
      });
    } catch (_) {
      return Promise.resolve(null);
    }
  }

  /**
   * Launches a standalone Boss Practice duel for any Codex or Catalog-50 boss.
   */
  startBossPractice(bossKey = 'rift_sentinel') {
    const codexToBoss = {
      rift_sentinel: { type: 'fractal_warden', wave: 3 },
      chrono_warden: { type: 'vesper', wave: 5 },
      nebula_colossus: { type: 'helix', wave: 7 },
      aether_devourer: { type: 'oblivion_rail', wave: 10 },
      drift_overseer: { type: 'dreadnought', wave: 20 },
    };
    const mapped = codexToBoss[bossKey];
    const catCfg = !mapped ? (getBossConfigById(bossKey) || getCatalogBossById(bossKey)) : null;
    const waveNum = mapped?.wave || catCfg?.level || catCfg?.unlockWave || 5;

    this.startGame(false, false, false, { bossPractice: true });
    this.waveManager.startWave(waveNum);
    this.renderer?.prewarmSectorSprites?.(waveNum);
    this.waveManager._spawnQueue = [];
    this.waveManager._bossSpawned = true;
    this.enemies.length = 0;
    this.spawnPortals.length = 0;

    const w = this.renderer?.width || 640;
    this.boss = new Boss(w, waveNum, mapped?.type || null, {
      bossConfig: catCfg,
      difficulty: 1.0,
      isBossRush: true,
      bombPressureMult: this.waveManager?.directorEval?.bossBombPressure || 1.0,
    });
    this.boss.entering = false;
    this.boss.y = this.boss.targetY;
    this.boss.age = Math.max(this.boss.age || 0, 3.0);
    if (this.player) {
      this.player.nukeCount = Math.max(1, this.player.nukeCount || 0);
    }
    this.bossArrivalTimer = 1.5;
    Storage.recordBossEncounter?.(catCfg?.id || this.boss.bossType);
    this.showToast?.(`⚔ PRACTICE DUEL: ${this.boss.name}`, '#ffbe4d', 2.4);
    this.onHudSync?.();
    return this.boss;
  }

  getAtomDisciplineSummary() {
    const used = Math.max(0, this.atomUsesThisRun || 0);
    const neutralized = Math.max(0, this.bossBombsNeutralizedThisRun || 0);
    const waves = Math.max(1, this.waveManager?.wave || 1);
    const avgPerWave = Math.round((used / waves) * 100) / 100;
    let grade = 'A';
    let label = 'EFFICIENT';
    let color = '#38f2ff';
    let tip = 'Great discipline — hold ATOM for boss bombs & dense waves.';
    if (neutralized >= 2 || (used <= Math.max(1, Math.floor(waves * 0.65)) && waves >= 3)) {
      grade = 'S';
      label = 'EXCELLENT';
      color = '#42ff9e';
      tip = neutralized > 0 ? `Sharp boss-bomb counters (${neutralized}) kept waves stable.` : 'Strong ATOM discipline across waves.';
    } else if (used === 0 || avgPerWave <= 1.0) {
      grade = 'A';
      label = 'EFFICIENT';
      color = '#38f2ff';
      tip = used === 0 ? 'Tip: spend ATOM on boss bombs or 5+ enemy packs.' : 'Balanced ATOM timing — save 1 charge for bosses.';
    } else if (avgPerWave <= 1.55) {
      grade = 'B';
      label = 'ADEQUATE';
      color = '#fbbf24';
      tip = 'Dash through light volleys first; hold ATOM for heavy packs.';
    } else {
      grade = 'C';
      label = 'WASTEFUL';
      color = '#fb7185';
      tip = 'Avoid firing ATOM on isolated foes — triggers +6s penalty W5+.';
    }
    return { grade, label, color, tip, used, neutralized, avgPerWave };
  }

  /**
   * Returns a concise icon + 1-sentence tactical tip tailored to the cause of death.
   */
  getDeathTacticalTip(source = '') {
    const s = String(source || this.terminatedBy || '').toUpperCase();
    const w = this.waveManager?.wave || 1;
    if (s.includes('BOMB')) {
      return { icon: '💣', tip: 'TIP: Save an Atom [Space] or Tsar [T] to shatter Boss Doomsday Bombs.' };
    }
    if (s.includes('SNIPER') || s.includes('RAIL') || s.includes('BEAM') || s.includes('LASER')) {
      return { icon: '⚡', tip: 'TIP: Phase Dash [Shift] perpendicular as soon as sniper sights lock on.' };
    }
    if (s.includes('VOLATILE') || s.includes('MINE') || s.includes('BOMBER') || s.includes('MORTAR')) {
      return { icon: '💥', tip: 'TIP: Keep mid-range spacing so volatile blasts never catch your hull.' };
    }
    if (s.includes('CHARGER') || s.includes('RAM') || s.includes('BRUISER')) {
      return { icon: '🛡', tip: 'TIP: Bait rushers sideways, then Dash straight through them for bonus charges.' };
    }
    if (s.includes('SWARM')) {
      return { icon: '🛸', tip: 'TIP: Sweep laterally to clear swarm formations early; use [Q/E] Spread or Laser.' };
    }
    if (s.includes('SCOUT') || s.includes('IMPACT') || s.includes('COLLISION')) {
      return w <= 2
        ? { icon: '💨', tip: 'TIP: Hold movement keys + press [Shift] (or double-tap) to Phase Dash safely through foes!' }
        : { icon: '🛡', tip: 'TIP: Watch proximity ! cues and keep moving laterally so flankers never corner you.' };
    }
    if (s.includes('METEOR') || s.includes('BLACK HOLE') || s.includes('BURNER')) {
      return { icon: '☄', tip: 'TIP: Track environmental hazard lanes early and Dash clear of danger arcs.' };
    }
    if (s.includes('BOSS')) {
      return { icon: '☠', tip: 'TIP: Watch glowing phase telegraphs and save Atom charges for Pressure Spikes.' };
    }
    if (w <= 2 && (this.dashUsesThisRun || 0) <= 1) {
      return { icon: '💨', tip: 'TIP: Phase Dash ([SHIFT] / double-tap) grants full invulnerability and cancels bullets!' };
    }
    if ((this.player?.nukeCount || 0) > 0 && (this.atomUsesThisRun || 0) === 0) {
      return { icon: '⚛', tip: `TIP: You had ${this.player.nukeCount} unused Atom charge${this.player.nukeCount > 1 ? 's' : ''} — press [SPACE] or ATOM on dense waves!` };
    }
    if ((this.dashUsesThisRun || 0) === 0) {
      return { icon: '💨', tip: 'TIP: Phase Dash ([SHIFT] / double-tap) grants invulnerability frames cleanly through bullet walls.' };
    }
    if ((this.levelOrbsCollected || 0) === 0) {
      return { icon: '🪙', tip: 'TIP: Collect Gold Scrap & Health Orbs between volleys to unlock Hangar upgrades faster.' };
    }
    return { icon: '🛸', tip: 'TIP: Build Combos with close grazes & swap weapons ([Q/E]) to counter wave formations.' };
  }

  /**
   * Fetch global top-50 records from Analytics API with clean local merged fallback when offline.
   */
  refreshGlobalLeaderboard() {
    this.globalLeaderboardStatus = 'loading';
    const localMerged = [
      ...(Storage.getHighScores?.('normal') || []),
      ...(Storage.getHighScores?.('hard') || []),
      ...(Storage.getHighScores?.('nightmare') || []),
    ]
      .sort((a, b) => (b.score || 0) - (a.score || 0))
      .slice(0, 10);

    const req = this.analytics?.fetchLeaderboard?.(50);
    if (!req || typeof req.then !== 'function') {
      this.globalLeaderboard = localMerged;
      this.globalLeaderboardStatus = 'offline';
      return Promise.resolve(localMerged);
    }
    return req
      .then((rows) => {
        if (Array.isArray(rows) && rows.length > 0) {
          this.globalLeaderboard = rows;
          this.globalLeaderboardStatus = 'live';
        } else {
          this.globalLeaderboard = localMerged;
          this.globalLeaderboardStatus = 'offline';
        }
        return this.globalLeaderboard;
      })
      .catch(() => {
        this.globalLeaderboard = localMerged;
        this.globalLeaderboardStatus = 'offline';
        return localMerged;
      });
  }

  /**
   * Compute standout feat badge for Game Over MVP highlight display.
   */
  tryUnlockAchievement(id) {
    if (this.isPracticeMode || this.isTestFlight || !id) return false;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def || !Storage.unlockAchievement?.(id)) return false;
    if ((def.credits || 0) > 0) {
      Storage.addScrap?.(def.credits);
    }
    this.achievementBanner = {
      id: def.id,
      name: def.name,
      desc: def.desc,
      credits: def.credits || 0,
      timer: 2.8,
      maxTimer: 2.8,
    };
    this.sound?.playComboChime?.(5);
    this.onHudSync?.();
    return true;
  }

  /**
   * Computes S / A / B / C / D Mission Report performance grade from kills, waves,
   * combo peak, boss defeats, damage taken, and weapon accuracy.
   */
  getRunPerformanceRank() {
    const kills = this.enemiesKilledThisRun || 0;
    const wave = this.waveManager?.wave || 1;
    const maxCombo = this.maxCombo || 1;
    const bossKills = this.bossKillsThisRun || 0;
    const dmg = this.damageTakenThisRun || 0;
    const shotsFired = this.shotsFiredThisRun || 0;
    const shotsHit = Math.min(shotsFired, this.shotsHitThisRun || 0);
    const acc = shotsFired > 0 ? shotsHit / shotsFired : 0.75;

    let pts = 0;
    pts += Math.min(35, wave * 4);
    pts += Math.min(25, Math.floor(kills * 0.25));
    pts += Math.min(20, maxCombo * 1.5);
    pts += Math.min(20, bossKills * 12);
    pts += acc >= 0.65 ? 10 : acc >= 0.45 ? 5 : 0;
    pts -= Math.min(25, Math.floor(dmg / 12));

    if (pts >= 78) return { grade: 'S', color: '#ffd700', label: 'ACE COMMANDER' };
    if (pts >= 56) return { grade: 'A', color: '#38f2ff', label: 'ELITE PILOT' };
    if (pts >= 36) return { grade: 'B', color: '#42ff9e', label: 'VETERAN' };
    if (pts >= 18) return { grade: 'C', color: '#ffbe4d', label: 'CADET' };
    return { grade: 'D', color: '#94a3b8', label: 'ROOKIE' };
  }

  getCoachTip() {
    const curW = this.waveManager?.wave || 1;
    if ((this.dashUsesThisRun || 0) === 0) {
      return `Reached Wave ${curW} — Try Phase Dash (2× Tap / Shift) to cancel bullets & dodge!`;
    }
    const nextGoal = Storage.getNextUnlockGoal?.();
    if (nextGoal?.ready && nextGoal.title) {
      return `Reached Wave ${curW} — ${nextGoal.title} is ready to unlock in Hangar!`;
    }
    return `Reached Wave ${curW} — Aim for Boss Weak Points (2X DMG) & keep Combos alive!`;
  }

  getRunHighlight() {
    if ((this.bossKillsThisRun || 0) >= 2) return `👑 TITAN SLAYER (${this.bossKillsThisRun} BOSSES)`;
    if ((this.bossKillsThisRun || 0) === 1) return '⚔ BOSS BREAKER';
    if ((this.nearMissCount || 0) >= 10) return `⚡ GRAZE ACE (${this.nearMissCount} NEAR MISSES)`;
    if ((this.maxCombo || 1) >= 12) return `🔥 COMBO MASTER (x${this.maxCombo})`;
    if ((this.enemiesKilledThisRun || 0) >= 75) return `💥 SWARM CRUSHER (${this.enemiesKilledThisRun} KILLS)`;
    if ((this.waveManager?.wave || 1) >= 5 && !this.damageTakenThisWave) return '🛡 UNTOUCHABLE WAVE';
    return `🚀 SECTOR WAVE ${this.waveManager?.wave || 1} SURVIVOR`;
  }

  addFever(points = 0) {
    if (this.state !== 'PLAYING' || this.isTestFlight || !this.player || (this.feverTimer || 0) > 0) return false;
    this.feverMeter = Math.min(100, (this.feverMeter || 0) + Math.max(0, Number(points) || 0));
    if (this.feverMeter >= 100) {
      this.feverMeter = 0;
      this.feverTimer = 6.0;
      this.player.feverBoostActive = true;
      this.pickupEdgeGlow = { timer: 0.7, maxTimer: 0.7, color: '#ffd700' };
      this.sound?.playHyperOverdrive?.();
      this.triggerHaptic?.([18, 12, 26]);
      this.flashScreen?.('#ff3df2', 0.10, 0.25);
      this.renderer?.addTrauma?.(0.24);
      this.particles?.spawnShockwave?.(this.player.x, this.player.y, '#ffd700', 135, 3.0);
      this.particles?.spawnPopup?.(this.player.x, this.player.y - 44, '🔥 FEVER SURGE (6s)! FULL MAGNET +35% ROF', '#ffd700', 1.32, { priority: 'critical' });
      this.showToast?.('🔥 FEVER SURGE (6s)! FULL MAGNET +35% ROF', '#ffd700', 2.0, { urgent: true });
      return true;
    }
    return false;
  }

  _checkLiveRecordProgress() {
    if (this.state !== 'PLAYING' || this.isPracticeMode || this.isTestFlight) return;
    const targetBest = this._runStartBestScore || 0;
    const sc = this.score || 0;
    if (targetBest >= 500 && !this._newRecordAnnounced && sc > targetBest) {
      this._newRecordAnnounced = true;
      this._nearRecordNotified = true;
      this.sound?.playPrioritySfx?.(() => this.sound?.playArcadeStinger?.('bonus_perfect'), { priority: 2 });
      this.triggerHaptic?.([20, 15, 35]);
      if (this.player) this.particles?.spawnShockwave?.(this.player.x, this.player.y, '#ffd700', 140, 3.0);
      this.showArcadeCallout?.('🏆 NEW PERSONAL BEST!', '#ffd700', 'RECORD SHATTERED — KEEP PUSHING!', 1.8);
      return;
    }
    if (targetBest >= 1500 && !this._nearRecordNotified && sc >= targetBest * 0.9 && sc < targetBest) {
      this._nearRecordNotified = true;
      const diff = Math.max(1, Math.round(targetBest - sc));
      this.showToast?.(`🎯 ONLY ${diff.toLocaleString('en-IN')} PTS TO NEW RECORD!`, '#fde047', 2.0, { urgent: true });
    }
  }

  getSoCloseGoal() {
    const curW = this.waveManager?.wave || 1;
    const best = Storage.getBestScore?.() || 0;
    const sc = Math.round(this.score || 0);
    if (best >= 1500 && sc < best && sc >= best * 0.78) {
      return `🎯 SO CLOSE: ONLY ${(best - sc).toLocaleString('en-IN')} PTS AWAY FROM A NEW RECORD!`;
    }
    const nextGoal = Storage.getNextUnlockGoal?.();
    if (nextGoal && !nextGoal.ready && (nextGoal.need || 0) > 0 && nextGoal.need <= 2500) {
      return `⬡ SO CLOSE: JUST ${nextGoal.need.toLocaleString('en-IN')} SCRAP TO UNLOCK ${String(nextGoal.title || '').toUpperCase()}!`;
    }
    const nextBossW = curW < 3 ? 3 : Math.ceil(curW / 5) * 5;
    if (nextBossW > curW && nextBossW - curW <= 2) {
      return `⚔ SO CLOSE: JUST ${nextBossW - curW} MORE WAVE${nextBossW - curW > 1 ? 'S' : ''} TO BOSS SECTOR W${nextBossW}!`;
    }
    return null;
  }

  notifyRenderIssue(err) {
    this._renderErrorStreak = (this._renderErrorStreak || 0) + 1;
    if (this._renderErrorStreak >= 3) {
      this._renderErrorStreak = 0;
      this.recoverFromRenderFailure('render_error', err);
    }
  }

  onRenderHealthy() {
    this._renderErrorStreak = 0;
    this._lastHealthyRenderAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  }

  /**
   * Recover gracefully from canvas/WebGL context loss, overlay errors, or frame stalls
   * so players never remain trapped on a black/frozen frame (C1).
   */
  recoverFromRenderFailure(reason = 'watchdog', err = null) {
    this._renderRecoveryCount = (this._renderRecoveryCount || 0) + 1;
    console.warn(`[RenderRecovery] Restoring display state (${reason} #${this._renderRecoveryCount})`, err || '');
    try {
      this.renderer?.resize?.();
      this.renderer?.syncRenderDpr?.(this.state === 'PLAYING', true);
      if (this.renderer) {
        this.renderer._overlayFade = 1;
      }
      this.background?.resize?.(this.renderer?.width || 640, this.renderer?.height || 480);
      this.camera?.resize?.(this.renderer?.width || 640, this.renderer?.height || 480);
      this.titleQuickLoadoutOpen = false;
      this.titleModeSelectOpen = false;
      if (this._renderRecoveryCount >= 2 && this.state !== 'TITLE') {
        this.returnToTitle();
      }
      this.loop?.resetTiming?.();
      this.loop?.ensureRunning?.();
      if (this.state === 'PLAYING') {
        this.showToast?.('⚠ DISPLAY RECOVERED — FLIGHT SYSTEMS STABILIZED', '#ffbe4d', 2.8);
      }
    } catch (_) { }
  }

  awardPilotXp(xpEarned) {
    const amt = Math.max(0, Math.floor(xpEarned || 0));
    if (amt <= 0) return;
    const beforeRank = Storage.getPilotRank?.();
    Storage.addPilotXp?.(amt);
    const afterRank = Storage.getPilotRank?.();
    if (beforeRank && afterRank && afterRank.rank > beforeRank.rank) {
      this.sound?.playLevelUp?.();
      this.showArcadeCallout?.(
        `★ RANK UP: ${afterRank.name} ★`,
        '#ffd700',
        `RANK ${afterRank.rank} UNLOCKED • NEXT AT ${afterRank.nextXp.toLocaleString('en-IN')} XP`,
        3.4
      );
      this.showToast?.(`🎖 PROMOTED TO ${afterRank.badge} ${afterRank.name}!`, '#ffd700', 3.0);
    }
  }

  _render(_alpha, fps) {
    return this.renderer.render(this, fps);
  }
}

function distSq(ax, ay, bx, by) {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function pointToSegDistSq(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 0.0001) return distSq(px, py, ax, ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lenSq));
  return distSq(px, py, ax + abx * t, ay + aby * t);
}
