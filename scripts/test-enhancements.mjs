import fs from 'fs';
import path from 'path';
import { createVmLoader, installTestBrowserGlobals } from './_vm-loader.mjs';

installTestBrowserGlobals();
const loadMod = createVmLoader();

const { Storage } = (await loadMod('src/engine/Storage.js')).namespace;
const { InputManager, computeStickResponse, applyTouchLayoutToOverlay } = (await loadMod('src/engine/InputManager.js')).namespace;
const { DifficultyDirector, AdaptiveDirector, getDifficultyParams } = (await loadMod('src/engine/DifficultyDirector.js')).namespace;
const { ENCOUNTER_CARDS, SeededRNG, expandCardToSpawns, generateWave } = (await loadMod('src/systems/EnemyPatterns.js')).namespace;
const { WaveManager, getWaveTuning } = (await loadMod('src/engine/WaveManager.js')).namespace;
const { getWaveConfig } = (await loadMod('src/data/waveConfigs.js')).namespace;
const { Enemy } = (await loadMod('src/entities/Enemy.js')).namespace;
const { ParticleSystem } = (await loadMod('src/render/ParticleSystem.js')).namespace;
const { BossPatterns } = (await loadMod('src/systems/BossPatterns.js')).namespace;
const { PowerUp } = (await loadMod('src/entities/PowerUp.js')).namespace;
const { Player } = (await loadMod('src/entities/Player.js')).namespace;
const { Renderer } = (await loadMod('src/render/Renderer.js')).namespace;

// 1. Touch Layout Persistence (Portrait vs Landscape) & Clamping + Stick Response Curve
Storage.resetTouchLayout();
Storage.setTouchLayout('portrait', { stickDx: 45, stickDy: -999, stickScale: 2.0 });
Storage.setTouchLayout('landscape', { stickDx: -30, clusterScale: 0.85 });
const pLayout = Storage.getTouchLayout('portrait');
const lLayout = Storage.getTouchLayout('landscape');
if (pLayout.stickDx !== 45 || pLayout.stickDy !== -260 || pLayout.stickScale !== 1.35) {
  throw new Error(`Touch layout portrait clamping failed: ${JSON.stringify(pLayout)}`);
}
if (lLayout.stickDx !== -30 || lLayout.clusterScale !== 0.85) {
  throw new Error(`Touch layout landscape isolation failed: ${JSON.stringify(lLayout)}`);
}
const mockOverlay = {
  style: {
    vars: {},
    setProperty(k, v) { this.vars[k] = v; },
  },
};
applyTouchLayoutToOverlay(mockOverlay, pLayout);
if (mockOverlay.style.vars['--stick-dx'] !== '45px' || mockOverlay.style.vars['--stick-scale'] !== '1.35') {
  throw new Error(`Overlay CSS var application failed: ${JSON.stringify(mockOverlay.style.vars)}`);
}

const insideDz = computeStickResponse(4, 60, 5, 1.15);
const edgeStick = computeStickResponse(60, 60, 5, 1.15);
if (insideDz.active !== false || insideDz.mag !== 0) {
  throw new Error('Expected deflection <= deadzone to stay inactive');
}
if (!edgeStick.active || edgeStick.mag !== 1) {
  throw new Error(`Expected full deflection to hit magnitude 1.0, got ${edgeStick.mag}`);
}

// 2. Adaptive VFX Budget Governor & P0 Priority Preservation + Off-screen Culling
const ps = new ParticleSystem();
ps.setViewportBounds(400, 700);
ps.setVfxBudget(0.35);
ps.spawnSparks(800, 200, '#38f2ff', 20, 200); // offscreen -> culled
if (ps.particles.active.length !== 0) {
  throw new Error(`Expected offscreen sparks to be culled, got ${ps.particles.active.length}`);
}
ps.spawnHitMarker(200, 300, true, '#facc15');
if (ps.hitMarkers.active.length !== 1) {
  throw new Error('Expected P0 hitMarkers never to be culled at low VFX budget');
}
ps.spawnLayeredExplosion(200, 300, '#ff6a00', 1.2, true);
if (ps.shockwaves.active.length < 1 || ps.particles.active.length < 2) {
  throw new Error('Expected layered explosion to emit shockwave + scaled debris under budget');
}

// 3. Accessibility Assist Clamping & Daily Isolation + Seeded RNG Determinism
const assist = Storage.setAssistPrefs({ enemyProjSpeedMult: 0.2, damageTakenMult: 0.75, visualAudioCues: true });
if (assist.enemyProjSpeedMult !== 0.65 || assist.damageTakenMult !== 0.75 || !assist.visualAudioCues) {
  throw new Error(`Assist prefs clamping failed: ${JSON.stringify(assist)}`);
}
const assistedEval = DifficultyDirector.evaluateWave(5, 'normal', 'standard', { assistPrefs: assist });
const dailyEval = DifficultyDirector.evaluateWave(5, 'normal', 'daily', { assistPrefs: assist });
if (!(assistedEval.projectileSpeed < dailyEval.projectileSpeed)) {
  throw new Error('Expected Daily Challenge to ignore assist slowdown while Standard applies it');
}
Storage.setAssistPrefs({ enemyProjSpeedMult: 1.0, damageTakenMult: 1.0, visualAudioCues: false });

const rngA = Storage.createSeededRng(20261219);
const rngB = Storage.createSeededRng(20261219);
const picksA = Array.from({ length: 6 }, () => PowerUp.pickRandomType(8, rngA));
const picksB = Array.from({ length: 6 }, () => PowerUp.pickRandomType(8, rngB));
if (JSON.stringify(picksA) !== JSON.stringify(picksB)) {
  throw new Error(`Expected deterministic seeded PowerUp picks, got ${picksA} vs ${picksB}`);
}

// 4. BossPatterns.safeLaneBarrage leaves guaranteed safe corridor
const fired = [];
BossPatterns.safeLaneBarrage({ x: 200, y: 90, age: 1.0, name: 'TestBoss', accentColor: '#38f2ff' }, 640, 210, (b) => fired.push(b));
if (fired.length !== 6) {
  throw new Error(`Expected 8-2=6 safeLaneBarrage bolts (2-column safe gap), got ${fired.length}`);
}

// 5. PowerUp edge containment keeps pickups inside arena bounds
const pu = new PowerUp(2, 10, 'double');
pu.vx = -200;
pu.vy = -200;
pu.update(0.2, 300, 400, 1.0, 600, 800);
if (pu.x < 24 || pu.y < 44) {
  throw new Error(`Expected PowerUp arena clamping inside margins, got (${pu.x}, ${pu.y})`);
}

// 6. ATOM & TSAR Inventory + Per-Wave Budget Caps
const capP = new Player(400, 500);
const atomBudgetOk =
  capP.getAtomWaveBudgetCap(1) === 1 &&
  capP.getAtomWaveBudgetCap(5) === 1 &&
  capP.getAtomWaveBudgetCap(6) === 1 &&
  capP.getAtomWaveBudgetCap(10) === 1 &&
  capP.getAtomWaveBudgetCap(11) === 2 &&
  capP.getAtomWaveBudgetCap(18) === 2 &&
  capP.getAtomWaveBudgetCap(19) === 3;
const atomMaxOk =
  capP.getMaxAtomCharges(1) === 2 &&
  capP.getMaxAtomCharges(15) === 2 &&
  capP.getMaxAtomCharges(16) === 3 &&
  capP.getMaxAtomCharges(26) === 3 &&
  capP.getMaxAtomCharges(27) === 4;
const tsarMaxOk =
  capP.getMaxTsarCharges(1) === 1 &&
  capP.getMaxTsarCharges(7) === 1 &&
  capP.getMaxTsarCharges(8) === 2 &&
  capP.getMaxTsarCharges(19) === 2 &&
  capP.getMaxTsarCharges(20) === 3 &&
  capP.getMaxTsarCharges(30) === 3 &&
  capP.getMaxTsarCharges(31) === 4;
if (!atomBudgetOk || !atomMaxOk || !tsarMaxOk) {
  throw new Error(`ATOM/TSAR cap check failed: atomBudget=${atomBudgetOk}, atomMax=${atomMaxOk}, tsarMax=${tsarMaxOk}`);
}

// 7. Do not drop 'bomb' when allowBomb is false (ATOM limit full)
const zeroRng = () => 0;
if (PowerUp.pickRandomType(12, zeroRng, true) !== 'bomb') {
  throw new Error('Expected allowBomb=true with 0 roll to allow bomb drop');
}
if (PowerUp.pickRandomType(12, zeroRng, false) === 'bomb') {
  throw new Error('Expected allowBomb=false never to drop bomb pickup when limit is full');
}

// 8. Astra-X7 Transparent Hero Sprites (RGBA) & 5-Tier Modular Ship Layer Rendering
for (const skin of ['cyan', 'crimson', 'gold', 'void']) {
  const pngBuf = fs.readFileSync(`assets/sprites/hero-${skin}.png`);
  const pngW = pngBuf.readUInt32BE(16);
  const pngH = pngBuf.readUInt32BE(20);
  const colorType = pngBuf[25];
  if (pngW <= 0 || pngH <= 0 || colorType !== 6) {
    throw new Error(`Invalid hero-${skin}.png metadata: ${pngW}x${pngH}, colorType=${colorType}`);
  }
}
const noop = () => { };
const mockCtx = {
  save: noop, restore: noop, translate: noop, rotate: noop, scale: noop, transform: noop, setTransform: noop,
  beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop, ellipse: noop,
  quadraticCurveTo: noop, bezierCurveTo: noop, clip: noop, rect: noop, roundRect: noop,
  fill: noop, stroke: noop, fillRect: noop, strokeRect: noop, clearRect: noop, setLineDash: noop,
  drawImage: noop, fillText: noop, strokeText: noop, measureText: (s = '') => ({ width: String(s).length * 7 }),
  createLinearGradient: () => ({ addColorStop: noop }),
  createRadialGradient: () => ({ addColorStop: noop }),
};
if (typeof globalThis.window === 'undefined') {
  globalThis.window = { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, matchMedia: () => ({ matches: false }) };
}
if (typeof globalThis.document === 'undefined') {
  globalThis.document = { createElement: () => ({ getContext: () => mockCtx, width: 1280, height: 720, style: {} }) };
}
const testRenderer = new Renderer({ getContext: () => mockCtx, width: 1280, height: 720, style: {} });
testRenderer.width = 1280;
testRenderer.height = 720;
const desktopSpan = testRenderer._getHeroVisualSpan('interceptor');
testRenderer.width = 390;
testRenderer.height = 844;
const mobileSpan = testRenderer._getHeroVisualSpan('interceptor');
if (desktopSpan < 80 || mobileSpan < 56) {
  throw new Error(`Expected enlarged Astra-X7 visual spans, got desktop=${desktopSpan}, mobile=${mobileSpan}`);
}
testRenderer.width = 1280;
testRenderer.height = 720;
const heroP = new Player(400, 300, 'cyan');
if (heroP.radius !== 14 || heroP.hitboxRadius !== 5.5) {
  throw new Error(`Expected independent collision radii unchanged, got ${heroP.radius}/${heroP.hitboxRadius}`);
}
heroP.atomShieldActive = true;
heroP.atomShieldTimer = 1.0;
heroP.dashTimer = 0.12;
heroP.recoilFlashTimer = 0.05;
for (let tier = 0; tier <= 4; tier++) {
  heroP.spreadTier = tier;
  heroP.overdriveTier = tier;
  heroP.weaponMode = tier % 2 === 0 ? 'bullet' : 'laser';
  testRenderer._renderPlayer(mockCtx, heroP, false, 'ion_cyan', 'interceptor', null);
}

// 9. Cadet Preset, One-Time Atom Tip Flag, Tooltips & Keyboard-Suppresses-Gesture-Card
const cadetEval = DifficultyDirector.evaluateWave(1, 'cadet', 'standard');
if (!cadetEval || cadetEval.hpMult >= 0.85 || cadetEval.projSpeedMult >= 0.90) {
  throw new Error(`Expected Cadet preset to soften Wave 1, got ${JSON.stringify(cadetEval)}`);
}
Storage.markAtomTipSeen(false);
if (Storage.hasSeenAtomTip()) {
  throw new Error('Expected hasSeenAtomTip() to start false after reset');
}
Storage.markAtomTipSeen(true);
if (!Storage.hasSeenAtomTip()) {
  throw new Error('Expected hasSeenAtomTip() to persist true');
}
testRenderer.buttons = [{ id: 'open_store', x: 100, y: 20, w: 80, h: 28 }];
testRenderer.hoveredButtonId = 'open_store';
testRenderer._setTooltip('open_store', 'Scrap Currency tooltip');
testRenderer._renderTooltipOverlay(mockCtx);
testRenderer._renderMoveGestureHint(mockCtx, { moveGestureHintTimer: 5, moveGestureMaxTimer: 6.5, input: { lastInputType: 'keyboard' } }, false, heroP);

// 10. Enemy & Boss Bullet Spawn VFX (Muzzle, Charge, Boss Burst, Trail Rendering)
const vfxPs = new ParticleSystem();
vfxPs.setViewportBounds(1280, 720);
vfxPs.spawnEnemyMuzzle(320, 220, Math.PI * 0.5, '#ff9a3d', 1.25);
vfxPs.spawnPreFireCharge(320, 220, '#ff385c');
vfxPs.spawnBossBulletBurst(640, 180, Math.PI * 0.5, '#ff4fd8', 'homing_enemy');
if (vfxPs.particles.active.length < 10 || vfxPs.shockwaves.active.length < 2) {
  throw new Error(`Expected enemy/boss spawn VFX particles and shockwaves, got p=${vfxPs.particles.active.length}, sw=${vfxPs.shockwaves.active.length}`);
}
testRenderer._renderProjectiles(mockCtx, [
  { x: 300, y: 300, vx: 0, vy: 220, radius: 5.5, color: '#ff9a3d', isPlayer: false, kind: 'plasma', trailStrength: 0.55, tintStrength: 0.3, timeScale: 1.0 },
  { x: 420, y: 300, vx: 0, vy: 260, radius: 6, color: '#ff4fd8', isPlayer: false, kind: 'spiral', trailStrength: 0.65, tintStrength: 0.4, timeScale: 0.74 },
]);

// 11. Screen Overhaul Helpers: 5 Distinct Galaxies, Showcase Fighter & Corner Brackets
for (let w = 1; w <= 5; w++) {
  testRenderer._drawGalaxyBackdrop(mockCtx, w, 100, 80, 640, 420, { accent: '#43d9ff', bgTint: '#0d2c48' });
}
testRenderer._drawCornerBrackets(mockCtx, 20, 20, 120, 40, 6, '#43d9ff', 1.5);
testRenderer._drawHeroShowcaseFighter(mockCtx, { player: heroP }, 640, 360, 1.1);

// 12. Consolidated TSAR Source of Truth, Boss-Summon Farm Guard & Danger Zone Shapes
const tsarP = new Player(400, 300, 'cyan');
tsarP.tsarBombaCount = 0;
tsarP.tsarChargeKills = 0;
for (const w of [1, 10, 30]) {
  if (tsarP.getTsarKillsNeeded(w) !== tsarP.getTsarChargeTarget(w)) {
    throw new Error(`Expected unified TSAR charge target on wave ${w}`);
  }
}
tsarP.onEnemyKilled(false, false, { isBossSummon: true });
tsarP.onEnemyKilled(false, false, { isChild: true });
if (tsarP.tsarChargeKills !== 0) {
  throw new Error(`Expected boss summons and splitter children to grant 0 TSAR progress, got ${tsarP.tsarChargeKills}`);
}
testRenderer._renderDangerZones(mockCtx, [{ x: 320, y: 240, radius: 52, timer: 0.6, maxTimer: 1.15, color: '#ff5277' }]);

// 6. Hybrid Procedural Encounter Cards + SeededRNG Determinism
const planA = generateWave({ stage: 1, waveNumber: 1, targetThreat: 9, seed: 424242, requiredTags: ['teaching'] });
const planB = generateWave({ stage: 1, waveNumber: 1, targetThreat: 9, seed: 424242, requiredTags: ['teaching'] });
if (!planA.spawns.length || JSON.stringify(planA.selectedCards) !== JSON.stringify(planB.selectedCards)) {
  throw new Error(`generateWave seed determinism failed: ${JSON.stringify(planA.selectedCards)}`);
}
const teachingCardIds = new Set(ENCOUNTER_CARDS.filter((c) => c.tags.includes('teaching')).map((c) => c.id));
if (!planA.selectedCards.every((c) => teachingCardIds.has(c.id))) {
  throw new Error(`Expected Stage 1 Wave 1 requiredTags ['teaching'] enforcement, got ${JSON.stringify(planA.selectedCards)}`);
}
const mirrorCard = ENCOUNTER_CARDS.find((c) => c.spawns.some((s) => s.side === 'left'));
const mirroredSpawns = expandCardToSpawns(mirrorCard, 'mirror', 99, 960, 640);
const leftIdx = mirrorCard.spawns.findIndex((s) => s.side === 'left');
if (mirroredSpawns[leftIdx].side !== 'right') {
  throw new Error(`Expected 'mirror' variant to flip left -> right, got ${mirroredSpawns[leftIdx].side}`);
}

// 7. AdaptiveDirector Aggression Lerp, Safety Rails & getDifficultyParams
const ad = new AdaptiveDirector();
ad.reset(12345);
for (let i = 0; i < 6; i++) {
  ad.update({ healthRatio: 0.96, recentDamageTaken: 0, dashSuccessRate: 0.85, timeSinceLastHurt: 24 }, 0.6);
}
if (!(ad.aggression > 0.25 && ad.aggression <= 1)) {
  throw new Error(`Expected positive adaptive aggression on strong play, got ${ad.aggression}`);
}
const strongReq = ad.getWaveRequest(2, 6);
ad.reset(12345);
for (let i = 0; i < 6; i++) {
  ad.update({ healthRatio: 0.22, recentDamageTaken: 55, dashSuccessRate: 0.1, timeSinceLastHurt: 1 }, 0.6);
}
if (!(ad.aggression < -0.25 && ad.aggression >= -1)) {
  throw new Error(`Expected negative adaptive aggression when low HP/heavy damage, got ${ad.aggression}`);
}
const weakReq = ad.getWaveRequest(2, 6);
if (!(weakReq.targetThreat < strongReq.targetThreat * 0.7)) {
  throw new Error(`Expected safety rail threat relief: weak=${weakReq.targetThreat} vs strong=${strongReq.targetThreat}`);
}
const s1w1Req = ad.getWaveRequest(1, 1);
if (!s1w1Req.requiredTags.includes('teaching') || !s1w1Req.forbiddenTags.includes('boss')) {
  throw new Error(`Missing Stage 1 safety rails: ${JSON.stringify(s1w1Req)}`);
}
const dpLow = getDifficultyParams(1, 1, -0.8);
const dpHigh = getDifficultyParams(3, 12, 0.9);
if (!(dpHigh.diveSpeed > dpLow.diveSpeed && dpHigh.telegraphTime < dpLow.telegraphTime)) {
  throw new Error(`getDifficultyParams scaling mismatch: low=${JSON.stringify(dpLow)} high=${JSON.stringify(dpHigh)}`);
}

// 8. WaveManager Replay Last Seed
const wmTest = new WaveManager();
wmTest.startWave(5);
const firstSeed = wmTest.lastWaveSeed;
const firstCards = JSON.stringify(wmTest.selectedCards);
const replayedSeed = wmTest.replayLastWaveSeed();
if (!firstSeed || replayedSeed !== firstSeed || JSON.stringify(wmTest.selectedCards) !== firstCards) {
  throw new Error(`WaveManager.replayLastWaveSeed mismatch: first=${firstSeed} replayed=${replayedSeed}`);
}

// 9. Enemy AI FSM Transitions (Scout strafe_and_dive, Swarmer cloud_encircle, Shielded keep_distance) & Shared Telegraph
const scoutEnemy = new Enemy('scout', 480, 140, 2, { difficultyParams: dpLow });
const seenScoutStates = new Set();
let scoutTelegraphs = 0;
for (let i = 0; i < 95; i++) {
  scoutEnemy.update(0.05, 480, 520, 960, 640, () => { }, () => { scoutTelegraphs += 1; });
  seenScoutStates.add(scoutEnemy.state);
}
if (!seenScoutStates.has('strafe') || !seenScoutStates.has('telegraph_dive') || !seenScoutStates.has('dive') || scoutTelegraphs < 1) {
  throw new Error(`Scout strafe_and_dive FSM incomplete: states=${[...seenScoutStates]} telegraphs=${scoutTelegraphs}`);
}

const swarmerEnemy = new Enemy('swarmer', 300, 140, 2, { difficultyParams: dpHigh });
const seenSwarmerStates = new Set();
for (let i = 0; i < 60; i++) {
  swarmerEnemy.update(0.05, 480, 420, 960, 640, () => { }, () => { });
  seenSwarmerStates.add(swarmerEnemy.state);
}
if (!seenSwarmerStates.has('drift') || !seenSwarmerStates.has('encircle')) {
  throw new Error(`Swarmer cloud_encircle FSM incomplete: states=${[...seenSwarmerStates]}`);
}

const shieldedEnemy = new Enemy('shielded', 480, 100, 2, { difficultyParams: dpLow });
let shieldTelegraphed = false;
shieldedEnemy.fireTimer = 0.35;
shieldedEnemy.update(0.05, 480, 500, 960, 640, () => { }, () => { shieldTelegraphed = true; });
if (shieldedEnemy.behavior !== 'keep_distance' || !shieldedEnemy.isTelegraphing || !shieldTelegraphed) {
  throw new Error(`Shielded keep_distance / startTelegraph failed: behavior=${shieldedEnemy.behavior}, tele=${shieldedEnemy.isTelegraphing}`);
}

// 10. Trauma & Proximity-Falloff Screen Shake
Storage.setScreenShake?.(1.0);
testRenderer._trauma = 0;
testRenderer._shakeMag = 0;
testRenderer.addProximityShake(0, 0, 900, 900, 20, 400);
if (testRenderer._trauma !== 0 || testRenderer._shakeMag !== 0) {
  throw new Error(`Expected far proximity shake to produce 0 trauma/mag, got ${testRenderer._trauma}`);
}
testRenderer.addProximityShake(100, 100, 180, 100, 20, 400, 'low');
if (!(testRenderer._trauma > 0 && testRenderer._shakeDirX > 0.9 && testRenderer._shakeFreq === 'low')) {
  throw new Error(`Expected directional close proximity shake trauma > 0, got trauma=${testRenderer._trauma} dirX=${testRenderer._shakeDirX}`);
}
const preDecayTrauma = testRenderer._trauma;
testRenderer.updateShake(0.12);
if (!(testRenderer._trauma < preDecayTrauma)) {
  throw new Error('Expected updateShake(dt) to smoothly decay trauma');
}

// 11. Premium UI Pass: Two-Tier HUD Score, Narrow-Phone Toolbar Stack & Game Over Final Score Hierarchy
const hudTexts = [];
const spyHudCtx = {
  ...mockCtx,
  measureText: (t) => ({ width: String(t).length * 7 }),
  fillText: (t) => hudTexts.push(String(t)),
};
const mockGameForUi = {
  state: 'PLAYING',
  score: 12345,
  maxCombo: 6,
  combo: 2,
  enemies: [],
  enemiesKilledThisRun: 8,
  nearMissCount: 2,
  damageTakenThisRun: 10,
  shotsFiredThisRun: 40,
  shotsHitThisRun: 30,
  dashUsesThisRun: 3,
  highScores: [],
  player: new Player(180, 420),
  waveManager: wmTest,
};
const origGetEl = globalThis.document?.getElementById;
try {
  globalThis.document.getElementById = (id) => (id === 'hudControls'
    ? { getBoundingClientRect: () => ({ top: 8, left: 160, bottom: 44, height: 36 }) }
    : origGetEl?.call(globalThis.document, id) || null);
  testRenderer._hudControlsRect = null;
  testRenderer._hudControlsRectAt = 0;
  testRenderer.width = 340;
  testRenderer.height = 640;
  testRenderer._renderHUD(spyHudCtx, mockGameForUi, 60);
} finally {
  globalThis.document.getElementById = origGetEl;
}
if (!hudTexts.includes('SCORE') || !hudTexts.includes('12,345')) {
  throw new Error(`Expected two-tier SCORE capsule text, got: ${hudTexts.join(' | ')}`);
}
const goTexts = [];
mockGameForUi.runSurvivalSeconds = 95;
mockGameForUi.getRunPerformanceRank = () => ({ grade: 'A', color: '#38f2ff', label: 'ACE' });
testRenderer._renderGameOverOverlay({ ...spyHudCtx, fillText: (t) => goTexts.push(String(t)) }, mockGameForUi);
if (!goTexts.includes('FINAL SCORE') || !goTexts.includes('12,345') || !goTexts.includes('MISSION REPORT') || !goTexts.includes('A')) {
  throw new Error(`Expected FINAL SCORE, MISSION REPORT, and Rank in Game Over overlay, got: ${goTexts.join(' | ')}`);
}

// 12. Concept Artwork Visual Primitives: Rank Shields, Achievement Medallions & ATOM/TSAR Core Emblems
const emblemGrades = [];
const spyEmblemCtx = { ...spyHudCtx, fillText: (t) => emblemGrades.push(String(t)) };
for (const g of ['S', 'A', 'B', 'C', 'D']) {
  testRenderer._drawRankShield(spyEmblemCtx, 100, 100, 22, g);
}
for (const achId of ['first_blood', 'combo_20', 'boss_hunter', 'atomic_expert', 'no_damage_level', 'campaign_complete']) {
  testRenderer._drawAchievementMedallion(spyEmblemCtx, 60, 60, 14, achId, true);
}
testRenderer._drawWeaponCoreEmblem(spyEmblemCtx, 40, 40, 14, 'atom', 0.8, true, 1.2);
testRenderer._drawWeaponCoreEmblem(spyEmblemCtx, 80, 40, 14, 'tsar', 0.6, true, 1.2);
if (['S', 'A', 'B', 'C', 'D'].some((g) => !emblemGrades.includes(g))) {
  throw new Error(`Expected all S/A/B/C/D rank shields to render, got: ${emblemGrades.join(', ')}`);
}

// 13. Responsive CSS Grid Gameplay Header (Zero Overlap) + Canvas HUD De-Duplication
const idxHeaderHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
const styleGridCss = fs.readFileSync(path.resolve('style.css'), 'utf8');
for (const id of ['gameplayHeader', 'hdrScoreVal', 'hdrSectorVal', 'hdrHealthFill', 'hdrShieldFill', 'hdrAtomBtn', 'hdrTsarBtn', 'hudControls']) {
  if (!idxHeaderHtml.includes(`id="${id}"`)) {
    throw new Error(`Expected index.html to include #${id} inside responsive header`);
  }
}
if (!styleGridCss.includes('.gameplay-header.is-playing-mode') || !styleGridCss.includes('grid-template-areas')) {
  throw new Error('Expected style.css to configure CSS Grid tracks and grid-template-areas for .gameplay-header');
}
const domHudTexts = [];
mockGameForUi._domHudActive = true;
mockGameForUi._domHeaderHeight = 82;
mockGameForUi.player.doubleFireTimer = 2.4;
mockGameForUi.player.laserTimer = 2.4;
testRenderer._renderHUD({ ...spyHudCtx, fillText: (t) => domHudTexts.push(String(t)) }, mockGameForUi, 60);
if (domHudTexts.includes('SCORE') || domHudTexts.includes('2X 2.4s') || !domHudTexts.includes('LSR 2.4s')) {
  throw new Error(`Expected _domHudActive HUD to skip duplicate Canvas SCORE/2X and render capped active buff below header, got: ${domHudTexts.join(' | ')}`);
}
mockGameForUi.player.laserTimer = 0;
mockGameForUi._domHudActive = false;

// 14. Dual-State Metallic Footer Console (With/Without Fire + Bottom-Center Weapon Selector)
if (!idxHeaderHtml.includes('id="touchWeaponSwitchBtn"') || !idxHeaderHtml.includes('footer-console-dock') || !idxHeaderHtml.includes('fire-bullet-svg')) {
  throw new Error('Expected metallic footer console dock, touchWeaponSwitchBtn, and bullet FIRE pad in index.html');
}
if (!styleGridCss.includes('.mobile-action-cluster.autofire-hidden') || !styleGridCss.includes('.mobile-action-cluster:not(.autofire-hidden) .mobile-fire-btn')) {
  throw new Error('Expected dual footer console states (with and without FIRE) in style.css');
}

// 15. Dash UI Removed + Hero Wing Ordnance Pods & Dual Launch Origins
if (!idxHeaderHtml.includes('id="btnMobileDash" class="mobile-action-btn mobile-dash-btn hidden"')) {
  throw new Error('Expected btnMobileDash to be hidden in index.html UI');
}
if (!styleGridCss.includes('.mobile-dash-btn {\r\n  display: none !important;') && !styleGridCss.includes('.mobile-dash-btn {\n  display: none !important;')) {
  throw new Error('Expected .mobile-dash-btn to have display: none !important in style.css');
}
mockGameForUi.player.nukeCount = 1;
mockGameForUi.player.tsarBombaCount = 1;
mockGameForUi.player._atomLaunchFlash = 0.3;
mockGameForUi.player._tsarLaunchFlash = 0.3;
testRenderer._renderHeroModules(spyHudCtx, mockGameForUi.player, 3, 1.0, 1.14, false, null, 1.0);

// 16. Enemy Attack Hit Reliability (Aimed Swarmer Shots & Balanced Post-Hit Invuln)
const swCheck = new Enemy('swarmer', 120, 140, 5);
swCheck.state = 'encircle';
swCheck.fireTimer = 0;
const swShots = [];
swCheck.update(0.016, 360, 540, 480, 720, (proj) => swShots.push(proj), null);
if (swShots.length < 1) {
  throw new Error('Expected wave-5 swarmer to fire when fireTimer <= 0');
}
const toPlX = 360 - swShots[0].x;
const toPlY = 540 - swShots[0].y;
if (swShots[0].vx * toPlX + swShots[0].vy * toPlY <= 0) {
  throw new Error(`Expected swarmer shot to aim toward player, got v=(${swShots[0].vx}, ${swShots[0].vy})`);
}
heroP.currentWave = 1;
heroP.invulnTimer = 0;
heroP.atomShieldActive = false;
heroP.atomShieldTimer = 0;
heroP.dashTimer = 0;
heroP.dashGraceTimer = 0;
heroP.hp = 100;
const tookDmg = heroP.takeDamage(20);
if (!tookDmg || heroP.hp !== 80 || heroP.invulnTimer > 1.66) {
  throw new Error(`Expected Player.takeDamage(20) -> hp=80 and bounded invuln<=1.66, got took=${tookDmg}, hp=${heroP.hp}, invuln=${heroP.invulnTimer}`);
}

// 17. Click Hitbox Padding, Hangar Early Economy & Replay Briefing Support
testRenderer.buttons = [
  { id: 'under_btn', x: 100, y: 100, w: 120, h: 40 },
  { id: 'top_btn', x: 100, y: 100, w: 80, h: 32 },
];
if (testRenderer.hitTestButton(110, 110) !== 'top_btn') {
  throw new Error('Expected exact top-most button priority in hitTestButton');
}
if (testRenderer.hitTestButton(96, 108) !== 'top_btn') {
  throw new Error('Expected generous edge padding fallback (<=7px) to catch slight boundary clicks');
}
const orbAttractor = Storage.HANGAR_CATALOG.passives.find((m) => m.id === 'orb_attractor');
const heavyCannon = Storage.HANGAR_CATALOG.weapons.find((m) => m.id === 'heavy_cannon');
if (!orbAttractor || orbAttractor.cost > 1500 || !heavyCannon || heavyCannon.cost > 2500) {
  throw new Error(`Expected accessible early-game Hangar costs, got orb=${orbAttractor?.cost}, heavy=${heavyCannon?.cost}`);
}

// 18. Softened Early ATOM Penalty (W1-4 Free of Lockout), Boss Bomb Primer & Breather
const { Game } = (await loadMod('src/engine/Game.js')).namespace;
const atomGame = new Game({ renderer: testRenderer, input: { update() { }, wasPressed() { return false; }, wasBombPressed() { return false; }, wasTsarPressed() { return false; }, wasWeaponSwitchPressed() { return false; }, resetRunStartInput() { } }, sound: { playAtomShieldActivate() { }, playAtomCharge() { }, playNukeLaunch() { }, playUiClick() { }, playTelegraphWarning() { }, playAtomReady() { }, playExplosion() { }, playComboChime() { }, setMusicState() { }, setHapticsEnabled() { }, setMonoAudio() { } }, onHudSync() { } });
atomGame.startGame(false);
atomGame.state = 'PLAYING';
atomGame._usedAtomUsefully = true;
atomGame.waveManager.wave = 3;
atomGame.enemies.length = 0;
atomGame.projectiles.clear();
atomGame.detonateAtomicBomb();
if ((atomGame.player.atomCooldown || 0) > 7.0) {
  throw new Error(`Expected Wave 1-4 ATOM cast to avoid +6s waste penalty, got cooldown=${atomGame.player.atomCooldown}`);
}
atomGame.player.nukeCount = 0;
atomGame.player.atomCooldown = 5;
atomGame._handleBossEvent?.({ type: 'boss_bomb_telegraph', x: 300, y: 120 });
if (atomGame.player.nukeCount !== 1 || atomGame.player.atomCooldown !== 0) {
  throw new Error(`Expected first Boss Bomb Primer to grant +1 ready ATOM, got nuke=${atomGame.player.nukeCount}, cd=${atomGame.player.atomCooldown}`);
}
const atomDiscObj = atomGame.getAtomDisciplineSummary();
if (!atomDiscObj?.tip) {
  throw new Error('Expected getAtomDisciplineSummary() to include tactical coaching tip');
}

// 19. Fast Opening Wave Pacing, Phase Dash Fire-Rate Surge, Multi-Kill Shockwave & UI Card/Telemetry Polish
atomGame.waveManager.startWave(2);
if (atomGame.waveManager._spawnTimer > 0.3) {
  throw new Error(`Expected non-boss waves to open quickly (<= 0.3s), got ${atomGame.waveManager._spawnTimer}`);
}
const surgePlayer = new Player(200, 300);
surgePlayer.fireTimer = 0;
surgePlayer.update(0.016, { moveX: 0, moveY: 0, fireHeld: true, hasAim: false, hasTouchTarget: false }, 600, 800, { onShoot() { } });
const baseInterval = surgePlayer.fireTimer;
surgePlayer.dashSurgeTimer = 2.5;
surgePlayer.fireTimer = 0;
surgePlayer.update(0.016, { moveX: 0, moveY: 0, fireHeld: true, hasAim: false, hasTouchTarget: false }, 600, 800, { onShoot() { } });
const surgeInterval = surgePlayer.fireTimer;
if (!(surgeInterval < baseInterval * 0.86)) {
  throw new Error(`Expected dashSurgeTimer to accelerate fire rate, got base=${baseInterval}, surge=${surgeInterval}`);
}
atomGame.startGame(false);
atomGame.state = 'PLAYING';
atomGame.player.dashTimer = 0.15;
const cancelBolt = atomGame.projectiles.acquire();
cancelBolt.x = atomGame.player.x + 8;
cancelBolt.y = atomGame.player.y;
cancelBolt.vx = 0;
cancelBolt.vy = 100;
cancelBolt.radius = 5;
cancelBolt.damage = 10;
cancelBolt.life = 2.0;
cancelBolt.isPlayer = false;
atomGame._resolveCollisions();
if ((atomGame.player.dashSurgeTimer || 0) < 2.0) {
  throw new Error(`Expected dash bullet cancel to activate dashSurgeTimer, got ${atomGame.player.dashSurgeTimer}`);
}
atomGame._multiKillCount = 0;
atomGame._multiKillTimer = 0;
const scoreBeforeMulti = atomGame.score;
for (let mk = 0; mk < 3; mk++) {
  atomGame.enemies.push(new Enemy('scout', 240 + mk * 20, 220, 1));
  atomGame._handleEnemyKilled(atomGame.enemies.length - 1, false, {});
}
if (atomGame._multiKillCount !== 3 || atomGame.score <= scoreBeforeMulti + 100) {
  throw new Error(`Expected 3 rapid kills to trigger multi-kill bonus, count=${atomGame._multiKillCount}, scoreGain=${atomGame.score - scoreBeforeMulti}`);
}
const rendererSrcForDeepDive = fs.readFileSync(path.join(process.cwd(), 'src/render/Renderer.js'), 'utf8');
if (
  !rendererSrcForDeepDive.includes('SKINS & WEAPONS') ||
  !rendererSrcForDeepDive.includes('RUN TELEMETRY:') ||
  !rendererSrcForDeepDive.includes("'LOCKED'")
) {
  throw new Error('Expected command card subtitles, Pause run telemetry, and locked frame badge in Renderer.js');
}

// 20. Combat Feedback Spec v1.0 (Per-Entity Hitstop, Material Flash, 48-Pool Combat Text, Two-Stage Shield Break, Audio Voice Cap & Safeguards)
if (Storage.cycleHitFlashMode() !== 'low' || Storage.cycleHitFlashMode() !== 'off' || Storage.cycleHitFlashMode() !== 'full') {
  throw new Error('Expected cycleHitFlashMode full -> low -> off -> full');
}
if (Storage.cycleDamageNumberMode() !== 'simple' || Storage.cycleDamageNumberMode() !== 'off' || Storage.cycleDamageNumberMode() !== 'full') {
  throw new Error('Expected cycleDamageNumberMode full -> simple -> off -> full');
}
if (Storage.toggleScreenEdgeWarnings() !== false || Storage.toggleScreenEdgeWarnings() !== true) {
  throw new Error('Expected toggleScreenEdgeWarnings true -> false -> true');
}

const hitstopFoe = new Enemy('shielded', 260, 180, 4);
const startYHitstop = hitstopFoe.y;
const shieldHitRes = hitstopFoe.takeDamage(10, Math.PI);
if (!shieldHitRes.shieldDeflected || hitstopFoe.hitFlashColor !== '#00d4ff') {
  throw new Error(`Expected frontal shield deflection flash #00d4ff, got ${hitstopFoe.hitFlashColor}`);
}
const hullHitRes = hitstopFoe.takeDamage(10, 0);
if (hullHitRes.shieldDeflected || hitstopFoe.hitFlashColor !== '#ff6b4a') {
  throw new Error(`Expected hull hit flash #ff6b4a, got ${hitstopFoe.hitFlashColor}`);
}
hitstopFoe.hitstopTimer = 0.08;
hitstopFoe.update(0.04, 260, 600, 600, 800, () => { });
if (hitstopFoe.y !== startYHitstop || Math.abs(hitstopFoe.hitstopTimer - 0.04) > 0.001) {
  throw new Error(`Expected per-entity hitstop to freeze enemy movement, y=${hitstopFoe.y}, rem=${hitstopFoe.hitstopTimer}`);
}

const combatPs = new ParticleSystem();
for (let i = 0; i < 65; i++) {
  combatPs.spawnCombatText(100, 100, String(i), { kind: i % 2 === 0 ? 'crit' : 'normal', mode: 'full' });
}
if (combatPs.popups.active.length > 48) {
  throw new Error(`Expected floating combat text pool capped at <= 48, got ${combatPs.popups.active.length}`);
}
combatPs.clear();
combatPs.spawnCombatText(100, 100, '99', { kind: 'crit', mode: 'off' });
if (combatPs.popups.active.length !== 0) {
  throw new Error('Expected damage number mode off to suppress combat text');
}
combatPs.spawnCombatText(100, 100, '99', { kind: 'crit', mode: 'simple' });
if (combatPs.popups.active.length !== 1 || combatPs.popups.active[0].color !== '#ffffff') {
  throw new Error('Expected simple damage number mode to emit white unstyled text');
}

const { SoundEngine } = (await loadMod('src/audio/SoundEngine.js')).namespace;
const voiceSfx = new SoundEngine();
for (let v = 0; v < 6; v++) voiceSfx._claimHitVoice(1, 500, 6);
if (voiceSfx._claimHitVoice(1, 500, 6) !== false || voiceSfx._claimHitVoice(3, 500, 6) !== true) {
  throw new Error('Expected SoundEngine _claimHitVoice to cap at 6 and steal lowest priority for higher priority crit');
}

atomGame.startGame(false);
atomGame.state = 'PLAYING';
atomGame.player.hp = 35;
atomGame.player.invulnTimer = 0;
atomGame._damagePlayer(15, 0, 1, 'HOSTILE PLASMA BOLT');
if (atomGame.player.hp > 30 && atomGame.player.invulnTimer > 0) {
  // Force crossing threshold if lifeStabilityMult left hp > 30
  atomGame._damagePlayer(20, 0, 1, 'HOSTILE PLASMA BOLT');
}
if (atomGame.player.hp > 30) {
  atomGame.player.invulnTimer = 0;
  atomGame._damagePlayer(20, 0, 1, 'HOSTILE PLASMA BOLT');
}
if (atomGame.player.hp <= 30 && atomGame.player.invulnTimer < 0.12) {
  throw new Error(`Expected two-stage player shield break to grant 100-150ms i-frames, got ${atomGame.player.invulnTimer}`);
}

const mainJsSrc = fs.readFileSync(path.join(process.cwd(), 'src/main.js'), 'utf8');
const styleCssSrc = fs.readFileSync(path.join(process.cwd(), 'style.css'), 'utf8');
if (
  !rendererSrcForDeepDive.includes('toggle_hit_flash') ||
  !rendererSrcForDeepDive.includes('cycle_dmg_numbers') ||
  !rendererSrcForDeepDive.includes('toggle_edge_warnings') ||
  !mainJsSrc.includes("'is-urgent'") ||
  !styleCssSrc.includes('.mobile-atom-btn.is-urgent')
) {
  throw new Error('Expected accessibility safeguard buttons and urgent Atom HUD indicator');
}

// 21. Phase A/B/C Complete Spec (C1 Weapon Profiles, B1 Anti-Lock Hitstop, A3 Anti-Stacking & Band Scale, C3 Slow-Mo Cooldown, C4 HUD Scale / Heartbeat / Slow-Mo Settings)
if (Storage.cycleHudScale() !== 'large' || Storage.cycleHudScale() !== 'small' || Storage.cycleHudScale() !== 'normal') {
  throw new Error('Expected cycleHudScale normal -> large -> small -> normal');
}
if (Storage.toggleHeartbeatAudio() !== false || Storage.toggleHeartbeatAudio() !== true) {
  throw new Error('Expected toggleHeartbeatAudio true -> false -> true');
}
if (Storage.toggleSlowMotion() !== false || Storage.toggleSlowMotion() !== true) {
  throw new Error('Expected toggleSlowMotion true -> false -> true');
}
hitstopFoe._hitstopLockout = 0;
hitstopFoe.hitstopTimer = 0;
hitstopFoe.applyHitstop(0.25);
if (hitstopFoe.hitstopTimer > 0.1201) {
  throw new Error(`Expected applyHitstop capped at 120ms, got ${hitstopFoe.hitstopTimer}`);
}
hitstopFoe.update(0.15, 260, 600, 600, 800, () => { });
hitstopFoe.applyHitstop(0.08);
if (hitstopFoe.hitstopTimer !== 0) {
  throw new Error('Expected hitstop anti-lockout cooldown to prevent immediate re-freeze');
}
const { WEAPON_FEEDBACK_PROFILES } = (await loadMod('src/render/ParticleSystem.js')).namespace;
if (!WEAPON_FEEDBACK_PROFILES?.heavy_cannon || !WEAPON_FEEDBACK_PROFILES?.rail_lance) {
  throw new Error('Expected WEAPON_FEEDBACK_PROFILES to define heavy_cannon and rail_lance');
}
combatPs.clear();
combatPs.spawnCombatText(150, 200, '8', { kind: 'normal', mode: 'full', numericAmount: 8 });
combatPs.spawnCombatText(150, 200, '60', { kind: 'crit', mode: 'full', numericAmount: 60 });
if (
  combatPs.popups.active.length !== 2 ||
  !(combatPs.popups.active[1].y < combatPs.popups.active[0].y) ||
  !(combatPs.popups.active[1].scale > combatPs.popups.active[0].scale)
) {
  throw new Error('Expected anti-stacking Y offset and damage-band/crit scaling on combat text');
}
atomGame._slowMoCooldownUntil = 0;
const firstSm = atomGame._triggerSlowMo('atomSlowMoTimer', 0.30);
const secondSm = atomGame._triggerSlowMo('atomSlowMoTimer', 0.30);
if (firstSm !== true || secondSm !== false) {
  throw new Error(`Expected 1.5s global slow-mo cooldown to block back-to-back triggers, first=${firstSm}, second=${secondSm}`);
}
if (
  !rendererSrcForDeepDive.includes('cycle_hud_scale') ||
  !rendererSrcForDeepDive.includes('toggle_heartbeat') ||
  !rendererSrcForDeepDive.includes('toggle_slow_motion') ||
  !rendererSrcForDeepDive.includes('player.hitFlashColor')
) {
  throw new Error('Expected Phase C4 HUD Scale / Heartbeat / Slow-Mo controls and player hitFlashColor in Renderer.js');
}

// 22. HD Sprite Resolution & Stepped Mipmap / Combat DPR Sharpness
const spriteDir = path.join(process.cwd(), 'assets/sprites');
for (const fname of fs.readdirSync(spriteDir)) {
  if (!fname.endsWith('.png')) continue;
  const buf = fs.readFileSync(path.join(spriteDir, fname));
  const sw = buf.readUInt32BE(16);
  const sh = buf.readUInt32BE(20);
  const minRequired = fname.startsWith('hero-') || fname.startsWith('boss-') ? 720 : 520;
  if (Math.max(sw, sh) < minRequired) {
    throw new Error(`Expected HD sprite ${fname} >= ${minRequired}px, got ${sw}x${sh}`);
  }
}
if (!rendererSrcForDeepDive.includes('20261225-combat-art-01') || !rendererSrcForDeepDive.includes('curW * 0.5 > bw * 1.15')) {
  throw new Error('Expected Renderer.js to use 20261225-combat-art-01 cache-buster and progressive 2x stepped mipmap scaling');
}

// 23. Playtest UX: Desktop HUD Dash + Radial Cooldown Rings, First-Atom Guard & Next-Unlock Clarity
const uxHtmlSrc = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
const uxMainJsSrc = fs.readFileSync(path.join(process.cwd(), 'src/main.js'), 'utf8');
const uxGameJsSrc = fs.readFileSync(path.join(process.cwd(), 'src/engine/Game.js'), 'utf8');
for (const token of ['id="hdrDashBtn"', 'id="hdrDashRing"', 'id="hdrAtomRing"', 'id="hdrTsarRing"']) {
  if (!uxHtmlSrc.includes(token)) {
    throw new Error(`Expected index.html HUD to contain ${token}`);
  }
}
for (const token of ['hdrDashBtn', 'hdrDashRing', 'hdrAtomRing', 'hdrTsarRing', 'triggerDashAction', 'getSectorBriefing']) {
  if (!uxMainJsSrc.includes(token)) {
    throw new Error(`Expected src/main.js HUD sync to wire ${token}`);
  }
}
if (!uxGameJsSrc.includes('this.detonateAtomicBomb({ confirmIfEmpty: true })')) {
  throw new Error('Expected keyboard Atom trigger in Game.js to pass { confirmIfEmpty: true }');
}
// Verify Wave 1 low-threat confirmation guard pauses first Space press and fires on second press
atomGame.state = 'PLAYING';
atomGame.waveManager.wave = 1;
atomGame.boss = null;
atomGame.bossBombs = [];
atomGame.nuclearMissile = null;
atomGame.mushroomBlast = null;
atomGame.tsarBomba = null;
atomGame.player.nukeCount = 1;
atomGame.player.atomCooldown = 0;
atomGame.enemies = [{ x: 300, y: 120, hp: 20 }];
atomGame._lastEmptyBombTapAt = 0;
const firstLowThreat = atomGame.detonateAtomicBomb({ confirmIfEmpty: true });
if (firstLowThreat !== false || atomGame.player.nukeCount !== 1) {
  throw new Error(`Expected Wave 1 low-threat confirmIfEmpty first press to warn without spending Atom, got=${firstLowThreat}`);
}
const secondLowThreat = atomGame.detonateAtomicBomb({ confirmIfEmpty: true });
if (secondLowThreat !== true) {
  throw new Error('Expected Wave 1 low-threat confirmIfEmpty second press within 1.6s to confirm and launch Atom');
}

// Verify Storage.getNextUnlockGoal exposes X / Y ⬡ format and itemId for Hangar highlight
localStorage.setItem(Storage.SCRAP_KEY, '200');
const nextUnlockGoal = Storage.getNextUnlockGoal();
if (
  !nextUnlockGoal ||
  nextUnlockGoal.kind !== 'hangar' ||
  !nextUnlockGoal.itemId ||
  !String(nextUnlockGoal.sub).includes('200 / ')
) {
  throw new Error(`Expected Storage.getNextUnlockGoal() to include itemId and X / Y progress string, got ${JSON.stringify(nextUnlockGoal)}`);
}
if (
  !rendererSrcForDeepDive.includes('EMPTY PASSIVES') ||
  !rendererSrcForDeepDive.includes('isNextTarget') ||
  !rendererSrcForDeepDive.includes('TRY IN TEST FLIGHT') ||
  !rendererSrcForDeepDive.includes('di.hadShield') ||
  !rendererSrcForDeepDive.includes('framed: true')
) {
  throw new Error('Expected Renderer.js to include Hangar empty-slot guidance, cheapest unlock highlight, Test Flight cue, shield/hull hit color differentiation, and framed Game Over leaderboard');
}

// 24. Mobile Responsiveness, WebAudio Voice Ceiling & Zero-Stall Render Hardening
const bgSrc = fs.readFileSync(path.join(process.cwd(), 'src/render/Background.js'), 'utf8');
const sndSrc = fs.readFileSync(path.join(process.cwd(), 'src/audio/SoundEngine.js'), 'utf8');
const loopSrc = fs.readFileSync(path.join(process.cwd(), 'src/engine/GameLoop.js'), 'utf8');
const cssSrc = fs.readFileSync(path.join(process.cwd(), 'style.css'), 'utf8');
if (!bgSrc.includes('_stamp') || !sndSrc.includes('_trackAudioNode') || !sndSrc.includes('_canSpawnVoice')) {
  throw new Error('Expected Background nebula stamp caching and SoundEngine active voice throttling');
}
if (!loopSrc.includes('maxSteps = (this.autoPerfActive || this.fps < 44) ? 2 : 4')) {
  throw new Error('Expected GameLoop catch-up step clamping under low FPS');
}
if (!cssSrc.includes('max-width: 380px') || !cssSrc.includes('100dvh') || !cssSrc.includes('.gh-cockpit-frame-svg')) {
  throw new Error('Expected narrow-phone <= 380px CSS rules and mobile SVG filter offload');
}
if (!uxMainJsSrc.includes('visualViewport') || !uxMainJsSrc.includes('scheduleViewportResize')) {
  throw new Error('Expected src/main.js to handle visualViewport resize transitions cleanly');
}

// 25. Pacing, Wave Taxonomy, Boss Phase Stance Contracts & Title Daily Pill
const { Boss: PacBoss } = (await loadMod('src/entities/Boss.js')).namespace;
const pacWm = new WaveManager();
pacWm.startWave(1);
if (pacWm.getWaveRoleLabel() !== 'TEACH') {
  throw new Error(`Expected Wave 1 waveRole to be TEACH, got ${pacWm.getWaveRoleLabel()}`);
}
pacWm.startWave(3);
if (pacWm.getWaveRoleLabel() !== 'MINI_BOSS') {
  throw new Error(`Expected Wave 3 waveRole to be MINI_BOSS, got ${pacWm.getWaveRoleLabel()}`);
}
const warden = new PacBoss(640, 3, 'fractal_warden');
if (warden.getPhaseShortName(1) !== 'SWEEP AUTHORITY' || warden.getPhaseShortName(2) !== 'CRYSTAL SPIRAL') {
  throw new Error(`Unexpected Fractal Warden phase short names: P1=${warden.getPhaseShortName(1)}, P2=${warden.getPhaseShortName(2)}`);
}
if (
  !uxGameJsSrc.includes('ambushEdgeTelegraph') ||
  !uxGameJsSrc.includes('_miniBossAtomGrantedThisRun') ||
  !uxGameJsSrc.includes('_p2SupportSpawned') ||
  !uxGameJsSrc.includes('title_daily_quick')
) {
  throw new Error('Expected Game.js to wire ambushEdgeTelegraph, Wave 3 Mini-Boss Atom supply, P2 support drones, and title_daily_quick');
}
if (
  !rendererSrcForDeepDive.includes('FLANK AMBUSH') ||
  !rendererSrcForDeepDive.includes('getPhaseShortName') ||
  !rendererSrcForDeepDive.includes('title_daily_quick') ||
  !rendererSrcForDeepDive.includes('TACTICAL PAUSE') ||
  !rendererSrcForDeepDive.includes('PILOT:') ||
  !rendererSrcForDeepDive.includes('RESUME MISSION')
) {
  throw new Error('Expected Renderer.js to render flank ambush telegraph, boss phase stance name, daily pill, and redesigned Tactical Pause screen');
}
for (const howToToken of ['TACTICAL FIELD MANUAL', 'COINS &amp; SCRAP', 'SHIELD &amp; HEALTH ORBS', 'ORB MAGNET &amp; DRONES', 'ATOM WARHEAD', 'TSAR BOMBA', '7 PASSIVE COMBAT PERKS']) {
  if (!uxHtmlSrc.includes(howToToken)) {
    throw new Error(`Expected index.html How To Play manual to include "${howToToken}"`);
  }
}
if (!uxMainJsSrc.includes('setHowToTab')) {
  throw new Error('Expected src/main.js to wire tabbed How To Play manual switching');
}

// 26. Real Arcade Mechanics: Continue Coin-Op, Boss Bullet-to-Coin, Formation Wipe, Point-Blank, Fuel Barrel & Medals
Storage.addScrap(500);
atomGame.state = 'PLAYING';
atomGame.isPracticeMode = false;
atomGame.isTestFlight = false;
atomGame.continueUsedThisRun = false;
atomGame.waveManager.wave = 3;
atomGame._triggerGameOver();
if ((atomGame.continueOfferTimer || 0) <= 0) {
  throw new Error('Expected Continue offer timer to start when eligible on Wave 2+ with >= 150 scrap');
}
const contOk = atomGame.continueFromGameOverWithScrap();
if (!contOk || atomGame.state !== 'PLAYING' || !atomGame.continueUsedThisRun) {
  throw new Error(`Expected continueFromGameOverWithScrap() to resume run cleanly, contOk=${contOk}, state=${atomGame.state}`);
}
Storage.recordMissionReport({
  level: 1,
  score: 12000,
  stars: 3,
  credits: 300,
  kills: 45,
  firstClear: true,
  medals: { clear: true, noDamage: true, fastClear: true, bombCounter: true },
});
const lvl1Medals = Storage.getLevelMedals(1);
if (!lvl1Medals.clear || !lvl1Medals.noDamage || !lvl1Medals.fastClear || !lvl1Medals.bombCounter) {
  throw new Error(`Expected 4 Campaign Stage Mastery medals to persist, got ${JSON.stringify(lvl1Medals)}`);
}
if (
  !uxGameJsSrc.includes('BULLET CANCEL') ||
  !uxGameJsSrc.includes('FORMATION WIPE!') ||
  !uxGameJsSrc.includes('POINT BLANK') ||
  !uxGameJsSrc.includes('COMBO FEVER') ||
  !uxGameJsSrc.includes('fuel_barrel') ||
  !rendererSrcForDeepDive.includes('continue_scrap')
) {
  throw new Error('Expected all 7 arcade upgrades wired in Game.js and Renderer.js');
}

// 27. Second Wave Arcade Upgrades: Boss Cut-In, Challenging Stage, Thermal Vent, Wave Splits, Gamepad Rumble, Key Presets & Jukebox
const splitA = Storage.recordWaveSplit(4, 24.5);
const splitB = Storage.recordWaveSplit(4, 21.0);
if (!splitA.isNewBest || !splitB.isNewBest || Math.abs(splitB.delta - (-3.5)) > 0.05 || Storage.getBestWaveSplit(4) !== 21.0) {
  throw new Error(`Expected Storage.recordWaveSplit fastest delta tracking, got ${JSON.stringify({ splitA, splitB })}`);
}
const kb0 = Storage.getKeyBindings();
const kb1 = Storage.cycleKeyPreset();
if (!kb0?.id || !kb1?.id || kb0.id === kb1.id) {
  throw new Error(`Expected Storage.cycleKeyPreset() to rotate key presets, got ${kb0?.id} -> ${kb1?.id}`);
}
const kbInput = new InputManager(null, () => { });
kbInput.setKeyBindings(kb1);
kbInput.keysJustPressed.add(kb1.dash);
if (!kbInput.wasDashPressed()) {
  throw new Error(`Expected custom key preset dash binding ${kb1.dash} to trigger wasDashPressed()`);
}
kbInput.keysJustPressed.clear();
const seTest = new SoundEngine();
if (
  typeof seTest.playBossWarningKlaxon !== 'function' ||
  typeof seTest.playArcadeStinger !== 'function' ||
  typeof seTest.playSoundTestSample !== 'function' ||
  !Array.isArray(SoundEngine.SOUND_TEST_TRACKS) ||
  SoundEngine.SOUND_TEST_TRACKS.length < 4
) {
  throw new Error('Expected SoundEngine boss klaxon, arcade stingers, and jukebox tracks');
}
atomGame.enemies.length = 0;
atomGame.startChallengingStage(5);
const bonusDrones = atomGame.enemies.filter((fe) => fe?.opts?.passiveBonus);
if (!atomGame.challengingStage?.active || bonusDrones.length !== 8) {
  throw new Error(`Expected startChallengingStage(5) to spawn 8 passive bonus drones, got ${bonusDrones.length}`);
}
let bonusFired = false;
bonusDrones[0].update(0.1, atomGame.player.x, atomGame.player.y, 480, 720, () => { bonusFired = true; });
if (bonusFired) {
  throw new Error('Expected passive Challenging Stage bonus drone never to fire');
}
const uxInputSrc = fs.readFileSync(path.resolve('src/engine/InputManager.js'), 'utf8');
if (
  !rendererSrcForDeepDive.includes('CAPITAL VESSEL APPROACHING') ||
  !rendererSrcForDeepDive.includes('CHALLENGING STAGE') ||
  !rendererSrcForDeepDive.includes('cycle_key_preset') ||
  !rendererSrcForDeepDive.includes('sound_test_cycle') ||
  !rendererSrcForDeepDive.includes('MEDALS:') ||
  !uxGameJsSrc.includes('THERMAL VENT NOVA!') ||
  !uxInputSrc.includes('vibrateGamepad')
) {
  throw new Error('Expected all 7 second-wave arcade upgrades in source files');
}

// 28. Mobile QA Consolidated Fix Checks: Sticky Manual Footer, Portrait Targets >=44px, Pause Clarity & Early Wave 1 Forgiveness
const cssSrcQa = fs.readFileSync(path.resolve('style.css'), 'utf8');
if (
  !uxHtmlSrc.includes('tutorial-footer-sticky') ||
  !uxHtmlSrc.includes('manual-touch-only') ||
  !cssSrcQa.includes('.tutorial-footer-sticky') ||
  !rendererSrcForDeepDive.includes('Exit run? Progress will be lost.') ||
  !rendererSrcForDeepDive.includes('ABILITY PREVIEW') ||
  rendererSrcForDeepDive.includes('TAP CONFIRM EXIT AGAIN') ||
  !uxGameJsSrc.includes('portraitTopBias')
) {
  throw new Error('Expected Mobile QA consolidated fixes across HTML, CSS, Game.js, and Renderer.js');
}

// 29. Toast Overlap Fix + Bounties Subscreen Route + Scroll Cue + Touch Customizer Quick Access
atomGame.state = 'TITLE';
atomGame.titleSubscreen = 'bounties';
testRenderer.buttons = [];
testRenderer.width = 390;
testRenderer.height = 844;
testRenderer._renderTitleOverlay(spyHudCtx, atomGame);
if (!testRenderer.buttons.some((b) => String(b.id).startsWith('claim_bounty_'))) {
  throw new Error(`Expected titleSubscreen="bounties" to render Daily Bounties screen directly, buttons=${JSON.stringify(testRenderer.buttons.map((b) => b.id))}`);
}
atomGame.titleSubscreen = null;
atomGame.showToast('DAY 1 LOGIN BONUS: +200 SCRAP!', '#fbbf24', 3.0);
testRenderer.buttons = [];
testRenderer._renderToast(spyHudCtx, atomGame);
const dismissBtn = testRenderer.buttons.find((b) => b.id === 'dismiss_toast');
if (!dismissBtn || dismissBtn.y > 100) {
  throw new Error(`Expected menu toast anchored cleanly above buttons (y <= 100) and dismissible, got ${JSON.stringify(dismissBtn)}`);
}
const origAtomInput = atomGame.input;
atomGame.input = kbInput;
kbInput.pointerJustClicked = true;
kbInput.mouseX = dismissBtn.x + dismissBtn.w / 2;
kbInput.mouseY = dismissBtn.y + dismissBtn.h / 2;
try {
  atomGame._fixedUpdate(0.016);
} finally {
  kbInput.pointerJustClicked = false;
  atomGame.input = origAtomInput;
}
if (atomGame.activeToast !== null) {
  throw new Error('Expected tapping menu toast dismiss button to clear activeToast');
}
if (
  !uxHtmlSrc.includes('howToScrollCue') ||
  !uxMainJsSrc.includes('updateHowToScrollCue') ||
  !rendererSrcForDeepDive.includes('🎮 TOUCH HUD')
) {
  throw new Error('Expected How-To scroll cue and Touch HUD quick button');
}

// 30. Combat Feel & Polish (Sprint 2-3): Soft Wave 1-4 Power Curve, Stationary Double-Tap Guard, Economy & Death Customizer
const earlyPl = new Player(200, 400);
const earlyOrb = earlyPl.applyPowerUp('spread', 1);
if (earlyPl.powerMultiplier !== 1.15 || !earlyOrb.label.includes('+15% PWR')) {
  throw new Error(`Expected Wave 1 applyPowerUp to step smoothly (+0.15 -> 1.15), got ${earlyPl.powerMultiplier} / ${earlyOrb.label}`);
}
for (let k = 0; k < 10; k++) earlyPl.applyPowerUp('overdrive', 2);
if (earlyPl.powerMultiplier > 2.0) {
  throw new Error(`Expected Wave 2 powerMultiplier soft-cap <= 2.0x, got ${earlyPl.powerMultiplier}`);
}
const orbAttr = Storage.HANGAR_CATALOG.passives.find((p) => p.id === 'orb_attractor');
const heavyCan = Storage.HANGAR_CATALOG.weapons.find((w) => w.id === 'heavy_cannon');
if (!orbAttr || orbAttr.cost !== 850 || !heavyCan || heavyCan.cost !== 1650) {
  throw new Error(`Expected softened early Hangar costs (850 / 1650), got ${orbAttr?.cost} / ${heavyCan?.cost}`);
}
if (
  !uxInputSrc.includes('_lastTapWasDrag') ||
  !uxGameJsSrc.includes('⚠ SHIELD BROKEN!') ||
  !rendererSrcForDeepDive.includes('🎮 TOUCH HUD')
) {
  throw new Error('Expected stationary double-tap guard, shield-break feedback, and Pause Controls touch customizer shortcut');
}

// 31. Hardware Tier Auto-Detect, Battery/Thermal VFX Saver, Move-Cooldown Dash Guard & Expanded Debug HUD
const prevShowFps = Storage.getShowFps?.();
Storage.toggleShowFps?.();
if (!Storage.getShowFps?.()) Storage.toggleShowFps?.();
const dbgTexts = [];
const spyDbgCtx = { ...spyHudCtx, fillText: (t) => dbgTexts.push(String(t)) };
mockGameForUi.particles = new ParticleSystem();
testRenderer._renderHUD(spyDbgCtx, mockGameForUi, 60);
if (!dbgTexts.some((t) => t.includes('FPS') && t.includes('P ')) || !dbgTexts.some((t) => t.includes('E ') && t.includes('@'))) {
  throw new Error(`Expected expanded Debug Telemetry HUD (FPS, Particles, Entities, Canvas@DPR), got: ${dbgTexts.join(' | ')}`);
}
if (!prevShowFps) Storage.toggleShowFps?.();
atomGame.setThermalBatterySaver?.(true);
if (!atomGame._thermalBatterySaver || (atomGame.particles?.vfxBudgetScale || 1) > 0.56) {
  throw new Error(`Expected setThermalBatterySaver(true) to throttle VFX budget <= 0.55, got ${atomGame.particles?.vfxBudgetScale}`);
}
atomGame.setThermalBatterySaver?.(false);
if (!uxInputSrc.includes('_lastMoveInputAt') || !uxMainJsSrc.includes('getBattery')) {
  throw new Error('Expected move-cooldown dash guard and battery thermal listener');
}

// 32. App Update Native Download Progress Bar (Game state, Java/SW Bridge & Renderer)
atomGame.setAppUpdateAvailable(true, '1.3.0', {
  currentVersion: '1.2.1',
  stage: 'downloading',
  progress: 42,
  bytesLoaded: 20160000,
  bytesTotal: 48000000,
  notes: ['Boss overhaul', 'FPS fixes', 'Native progress bar'],
});
if (Math.abs(atomGame.appUpdateProgress - 0.42) > 1e-6 || atomGame.appUpdateBytesLoaded !== 20160000 || atomGame.appUpdateBytesTotal !== 48000000) {
  throw new Error(`Expected setAppUpdateAvailable to normalize progress 42 -> 0.42 and preserve byte counts, got ${atomGame.appUpdateProgress} / ${atomGame.appUpdateBytesLoaded} / ${atomGame.appUpdateBytesTotal}`);
}
const updTexts = [];
const spyUpdCtx = {
  ...spyHudCtx,
  fillText: (t) => updTexts.push(String(t)),
};
atomGame.appUpdateModalOpen = true;
testRenderer.resize?.(390, 844);
testRenderer._renderAppUpdateModal(spyUpdCtx, atomGame);
if (!updTexts.some((t) => t.includes('19.2 MB / 45.8 MB')) || !updTexts.some((t) => t === '42%')) {
  throw new Error(`Expected _renderAppUpdateModal to render byte progress and percentage, got: ${updTexts.join(' | ')}`);
}
updTexts.length = 0;
atomGame.setAppUpdateAvailable(true, '1.3.0', { stage: 'downloading', progress: 0.35, bytesLoaded: 0, bytesTotal: 0 });
testRenderer._renderAppUpdateModal(spyUpdCtx, atomGame);
if (!updTexts.some((t) => t.includes('Downloading')) || !updTexts.some((t) => t === '35%')) {
  throw new Error(`Expected unknown-total indeterminate progress label & 35%, got: ${updTexts.join(' | ')}`);
}
atomGame.setAppUpdateAvailable(false);
if (atomGame.appUpdateProgress !== 0 || atomGame.appUpdateBytesLoaded !== 0 || atomGame.appUpdateBytesTotal !== 0) {
  throw new Error('Expected setAppUpdateAvailable(false) to reset download progress fields');
}
const mainActivityJavaSrc = fs.readFileSync(path.resolve('android/app/src/main/java/com/soldierofgalaxy/sog/MainActivity.java'), 'utf8');
if (!uxMainJsSrc.includes('swProgressTimerId') || !mainActivityJavaSrc.includes('bytesLoaded:%d,bytesTotal:%d')) {
  throw new Error('Expected SW download animation guard and Android MainActivity byte progress bridge');
}

// 33. Mobile 48px Hit Targets, Narrow Portrait 1+3 Menu, UI-Tap Dash Buffer & Interactive How-To Demo
testRenderer.width = 360;
testRenderer.height = 640;
testRenderer.buttons = [];
atomGame.state = 'TITLE';
atomGame.titleSubscreen = null;
testRenderer._renderTitleOverlay(spyUpdCtx, atomGame);
const playPortraitBtn = testRenderer.buttons.find((b) => b.id === 'start' || b.id === 'start_campaign_level');
const hangarPortraitBtn = testRenderer.buttons.find((b) => b.id === 'open_hangar');
const howToPortraitBtn = testRenderer.buttons.find((b) => b.id === 'open_howto');
if (!playPortraitBtn || playPortraitBtn.h < 48) {
  throw new Error(`Expected narrow portrait PLAY CTA >= 48px tall, got ${playPortraitBtn?.h}`);
}
if (!hangarPortraitBtn || hangarPortraitBtn.w < 300 || hangarPortraitBtn.h < 44 || !howToPortraitBtn || howToPortraitBtn.h < 44) {
  throw new Error(`Expected narrow portrait 1+3 Hangar card & >=44px How-To button, got ${JSON.stringify({ hangarPortraitBtn, howToPortraitBtn })}`);
}
if (testRenderer.hitTestButton(playPortraitBtn.x - 10, playPortraitBtn.y + 10) !== playPortraitBtn.id) {
  throw new Error('Expected generous >=12px hitPad slop on canvas menu buttons');
}
const safeResetLayout = Storage.resetTouchLayout();
if (safeResetLayout.stickDy >= 0 || safeResetLayout.clusterDy >= 0) {
  throw new Error(`Expected safe-area upward lift defaults on resetTouchLayout, got ${JSON.stringify(safeResetLayout)}`);
}
const tapBufCanvas = {
  clientWidth: 390,
  clientHeight: 844,
  tabIndex: -1,
  style: {},
  addEventListener: () => { },
  getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }),
  setPointerCapture: () => { },
};
const tapBufInput = new InputManager(tapBufCanvas, () => { });
if (typeof tapBufInput.notifyUiTap !== 'function' || !uxInputSrc.includes('_lastUiTapAt')) {
  throw new Error('Expected InputManager.notifyUiTap() UI-to-dash suppression buffer');
}
const mobAuditHtmlSrc = fs.readFileSync(path.resolve('index.html'), 'utf8');
const mobAuditCssSrc = fs.readFileSync(path.resolve('style.css'), 'utf8');
if (
  !mobAuditHtmlSrc.includes('htpGesturePractice') ||
  !mobAuditHtmlSrc.includes('btnHtpReducedMotion') ||
  !mobAuditCssSrc.includes('.gameplay-header.is-menu-mode .top-pause-btn') ||
  !uxMainJsSrc.includes('notes app or cloud folder') ||
  !uxGameJsSrc.includes('_tipFirstDashShown')
) {
  throw new Error('Expected interactive How-To gesture demo, menu pause hiding, save export instructions, and contextual tips');
}

// 34. Deep Report QA Fixes: Low-Score HighScore Guard, 7-Day Install Dismiss, Restart Confirm, Quick Start & Locked Ship XP
if (Storage.isHighScore(120, 'hard') || Storage.isHighScore(749, 'normal')) {
  throw new Error('Expected low scores (< 750) not to trigger NEW TOP-5 RECORD!');
}
if (!Storage.isHighScore(7500, 'normal')) {
  throw new Error('Expected competitive score (7500) to qualify for Top-5 leaderboard');
}
Storage.dismissInstallBannerDays(7);
if (!Storage.isInstallBannerDismissed()) {
  throw new Error('Expected 7-day install banner snooze to mark banner dismissed');
}
localStorage.removeItem(Storage.INSTALL_DISMISS_UNTIL_KEY);
if (Storage.isInstallBannerDismissed()) {
  throw new Error('Expected install banner snooze to clear when key removed');
}
const mobAuditHtml2 = fs.readFileSync(path.resolve('index.html'), 'utf8');
const mobAuditCss2 = fs.readFileSync(path.resolve('style.css'), 'utf8');
const mobAuditMain2 = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
const mobAuditGame2 = fs.readFileSync(path.resolve('src/engine/Game.js'), 'utf8');
const mobAuditRend2 = fs.readFileSync(path.resolve('src/render/Renderer.js'), 'utf8');
if (
  !mobAuditHtml2.includes('htpQuickStart') ||
  !mobAuditHtml2.includes('btnHowToExpandGuide') ||
  !mobAuditCss2.includes('--deck-safe-b: env(safe-area-inset-bottom, 0px);') ||
  !mobAuditCss2.includes('first-run-ghost') ||
  !mobAuditMain2.includes('hardWatchdog') ||
  !mobAuditGame2.includes('_restartConfirmUntil') ||
  !mobAuditGame2.includes('CADET SHIELD ACTIVE') ||
  !mobAuditRend2.includes('LOCAL TOP PILOTS · THIS DEVICE') ||
  !mobAuditRend2.includes('CONFIRM RESTART')
) {
  throw new Error('Expected Quick Start card, safe-area weapon bar lift, splash failsafe, restart confirm, Cadet Shield & local leaderboard label');
}

// 35. Full-Fledged Persistent HUD Mode + Dynamic Difficulty Scaling + Safe Layout Polish
if (Storage.getHudMode() !== 'full') {
  throw new Error(`Expected default HUD mode to be full, got ${Storage.getHudMode()}`);
}
if (Storage.cycleHudMode() !== 'compact' || Storage.cycleHudMode() !== 'simple' || Storage.cycleHudMode() !== 'full') {
  throw new Error('Expected cycleHudMode() to cycle full -> compact -> simple -> full');
}
if (Storage.setHudMode('auto') !== 'full') {
  throw new Error('Expected legacy auto HUD mode to upgrade to full');
}

// Verify HUD remains FULL during normal gameplay unless explicitly set to compact
atomGame.startGame(false);
atomGame.state = 'PLAYING';
if (atomGame.hudCompactState !== 'FULL') {
  throw new Error(`Expected HUD to start in FULL state, got ${atomGame.hudCompactState}`);
}
atomGame.hudFirstKillSeen = true;
atomGame.waveManager.bannerTimer = 0;
atomGame._updateHudCompactState(6.0);
if (atomGame.hudCompactState !== 'FULL') {
  throw new Error(`Expected HUD to stay FULL during gameplay in default full mode, got ${atomGame.hudCompactState}`);
}
Storage.setHudMode('compact');
atomGame._updateHudCompactState(0.05);
if (atomGame.hudCompactState !== 'COMPACT') {
  throw new Error(`Expected explicit compact mode to enter COMPACT, got ${atomGame.hudCompactState}`);
}
atomGame.expandHudTemporarily(3.0);
if (atomGame.hudCompactState !== 'FORCED_FULL') {
  throw new Error(`Expected expandHudTemporarily() to enter FORCED_FULL, got ${atomGame.hudCompactState}`);
}
atomGame.player.hp = Math.max(1, Math.floor(atomGame.player.maxHp * 0.2));
atomGame._updateHudCompactState(3.2);
if (atomGame.hudCompactState !== 'COMPACT' || !atomGame.hudLowLifeKeepVisible) {
  throw new Error(`Expected timer expiration back to COMPACT + low-life visibility flag, got state=${atomGame.hudCompactState}, lowLife=${atomGame.hudLowLifeKeepVisible}`);
}
atomGame.state = 'PAUSED';
atomGame._updateHudCompactState(0.05);
if (atomGame.hudCompactState !== 'FULL') {
  throw new Error(`Expected PAUSED state to force FULL HUD, got ${atomGame.hudCompactState}`);
}
Storage.setHudMode('full');
atomGame.state = 'PLAYING';
atomGame._updateHudCompactState(0.05);
if (atomGame.hudCompactState !== 'FULL') {
  throw new Error(`Expected restoring full mode to keep HUD FULL, got ${atomGame.hudCompactState}`);
}

// Verify Performance Score & 15s Rubber-Band + PlayerSkillRating persistence
const lowPerf = DifficultyDirector.computePerformanceScore({
  hpRatio: 0.15,
  recentDamageTaken: 55,
  dashSuccessRate: 0.1,
  combo: 1,
  accuracy: 0.15,
  atomEfficiency: 0.2,
});
const highPerf = DifficultyDirector.computePerformanceScore({
  hpRatio: 0.96,
  recentDamageTaken: 0,
  dashSuccessRate: 0.9,
  combo: 14,
  accuracy: 0.85,
  atomEfficiency: 1.0,
});
if (!(lowPerf < 35 && highPerf > 70)) {
  throw new Error(`Expected computePerformanceScore separation (<35 vs >70), got low=${lowPerf}, high=${highPerf}`);
}
const rbDir = new AdaptiveDirector();
rbDir.update({ healthRatio: 0.15, recentDamageTaken: 55, dashSuccessRate: 0.1, atomEfficiency: 0.2, combo: 1, accuracy: 0.15, modeId: 'survival' }, 15.0);
rbDir.update({ healthRatio: 0.15, recentDamageTaken: 55, dashSuccessRate: 0.1, atomEfficiency: 0.2, combo: 1, accuracy: 0.15, modeId: 'survival' }, 15.0);
if (!(rbDir.rubberBand.spawnMult < 1 && rbDir.rubberBand.projMult < 1 && rbDir.rubberBand.spawnMult >= 0.8)) {
  throw new Error(`Expected consecutive low performance checks to ease spawn/proj within bounds, got ${JSON.stringify(rbDir.rubberBand)}`);
}
localStorage.removeItem(Storage.PLAYER_SKILL_RATING_KEY);
const ratingAfterWin = Storage.updatePlayerSkillRating({ waveReached: 12, deaths: 0, avgCombo: 14, dmgTaken: 10 });
if (!(ratingAfterWin > 500 && ratingAfterWin <= 1000)) {
  throw new Error(`Expected updated PlayerSkillRating in (500, 1000], got ${ratingAfterWin}`);
}

// Verify Renderer portrait layout places mode chips BELOW PLAY & HTML/CSS expand affordance exists
if (
  !mobAuditHtml2.includes('btnHudExpand') ||
  !mobAuditCss2.includes('.gameplay-header.is-playing-mode.is-compact-hud') ||
  !mobAuditCss2.includes('is-low-life-hud') ||
  !mobAuditMain2.includes('expandHudTemporarily') ||
  !mobAuditRend2.includes('const mpY = playY + playH')
) {
  throw new Error('Expected compact HUD DOM/CSS wiring and portrait secondary mode chips below PLAY');
}

// 36. Mobile & First-Run UX Audit Fixes (Install Auto-Hide, Compact Quick Start, Scrollable Pause, Portrait Opt & Sequenced Tips)
localStorage.removeItem(Storage.INSTALL_SESSION_COUNT_KEY);
localStorage.removeItem(Storage.INSTALL_DISMISS_UNTIL_KEY);
Storage.bumpInstallSession();
if (!Storage.shouldShowInstallChip()) {
  throw new Error('Expected shouldShowInstallChip() true on session 1');
}
Storage.bumpInstallSession();
if (!Storage.shouldShowInstallChip()) {
  throw new Error('Expected shouldShowInstallChip() true on session 2');
}
Storage.bumpInstallSession();
if (Storage.shouldShowInstallChip()) {
  throw new Error('Expected shouldShowInstallChip() to auto-hide after 2 sessions');
}
localStorage.removeItem(Storage.INSTALL_SESSION_COUNT_KEY);

if (Storage.getPortraitFitMode() !== 'optimized' || Storage.togglePortraitFitMode() !== 'wide' || Storage.togglePortraitFitMode() !== 'optimized') {
  throw new Error('Expected Portrait Fit toggle optimized <-> wide');
}

const mobAuditInput36 = fs.readFileSync(path.resolve('src/engine/InputManager.js'), 'utf8');
if (
  !mobAuditMain2.includes('const expandInitially = Boolean(defaultTab);') ||
  !mobAuditHtml2.includes('gh-row1-frame') ||
  !mobAuditHtml2.includes('mobileDoubleFireBadge') ||
  !mobAuditCss2.includes('--bay-h: clamp(') ||
  !mobAuditCss2.includes('text-overflow: ellipsis;') ||
  !mobAuditCss2.includes('.gh-row1-frame') ||
  !mobAuditCss2.includes('.gh-vital-label') ||
  !mobAuditRend2.includes('ABILITY PREVIEW · TAP FOR INFO') ||
  !mobAuditRend2.includes('_pauseScrollBounds') ||
  !mobAuditRend2.includes('ACCESSIBILITY') ||
  !mobAuditRend2.includes('(TAP BAR)') ||
  !mobAuditRend2.includes('toggle_portrait_fit') ||
  !mobAuditGame2.includes('_pendingAtomLimitTip') ||
  !mobAuditGame2.includes('pauseScrollY') ||
  !mobAuditInput36.includes('outerTouchPulseTimer')
) {
  throw new Error('Expected Mobile & First-Run UX audit fixes across HTML/CSS/Game/Renderer/InputManager');
}

// 37. Concept HUD/Footer Upgrade, Balanced Speed Overdrive, Tactical Grid & Contrast Polish
atomGame.gameMode = 'endless';
atomGame.startGame(false);
atomGame.state = 'PLAYING';
if (typeof atomGame.triggerSpeedBoost !== 'function') {
  throw new Error('Expected Game.triggerSpeedBoost method');
}
const boostStarted = atomGame.triggerSpeedBoost();
if (!boostStarted || !(atomGame.tacticalSpeedBoostTimer > 0) || !(atomGame.tacticalSpeedCooldown > 0) || !(atomGame.player.speedBoostTimer > 0)) {
  throw new Error(`Expected triggerSpeedBoost() to grant temporary speed boost & cooldown in endless mode, got started=${boostStarted}`);
}
if (atomGame.triggerSpeedBoost() !== false) {
  throw new Error('Expected triggerSpeedBoost() to reject re-trigger while active or on cooldown');
}
atomGame.gameMode = 'daily';
atomGame.startGame(false);
atomGame.state = 'PLAYING';
if (atomGame.triggerSpeedBoost() !== false || atomGame.tacticalSpeedBoostTimer !== 0) {
  throw new Error('Expected triggerSpeedBoost() to remain locked in competitive daily mode');
}
atomGame.gameMode = 'boss_rush';
atomGame.startGame(false);
atomGame.state = 'PLAYING';
if (atomGame.triggerSpeedBoost() !== false) {
  throw new Error('Expected triggerSpeedBoost() to remain locked in boss_rush mode');
}

const conceptHtml = fs.readFileSync(path.resolve('index.html'), 'utf8');
const conceptCss = fs.readFileSync(path.resolve('style.css'), 'utf8');
const conceptMain = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
const conceptEnv = fs.readFileSync(path.resolve('src/render/EnvironmentEffects.js'), 'utf8');
const conceptGame = fs.readFileSync(path.resolve('src/engine/Game.js'), 'utf8');
if (
  !conceptHtml.includes('HI-SCORE:') ||
  !conceptHtml.includes('1UP:') ||
  !conceptHtml.includes('id="hdrWeaponTypeBtn"') ||
  !conceptHtml.includes('id="btnMobileSpeedBoost"') ||
  !conceptHtml.includes('footer-bottom-rail') ||
  !conceptHtml.includes('id="ftrLevelFill"') ||
  !conceptHtml.includes('id="ftrScrapVal"') ||
  !conceptCss.includes('.gh-segmented') ||
  !conceptCss.includes('.mobile-speed-btn') ||
  !conceptCss.includes('.footer-bottom-rail') ||
  !conceptMain.includes('btnMobileSpeedBoost') ||
  !conceptMain.includes('hdrWeaponTypeBtn') ||
  !conceptEnv.includes('Subtle Tactical Blueprint Grid') ||
  !conceptGame.includes('NEAR MISS! +')
) {
  throw new Error('Expected Concept HUD/Footer overhaul, Speed Overdrive, and Tactical Grid across HTML/CSS/main/Game/EnvironmentEffects');
}

// 38. Mobile Deep QA Report Fixes (Quick Start icons, W36+ doc, Hull Reinforce, Reserve HP, Atom 1.6s, Dash button_only, Abs HP, Recommended Goal)
Storage.setDashInputMode('tap');
if (Storage.toggleDashInputMode() !== 'hold' || Storage.toggleDashInputMode() !== 'button_only' || Storage.toggleDashInputMode() !== 'tap') {
  throw new Error('Expected toggleDashInputMode() to cycle tap -> hold -> button_only -> tap');
}
if (Storage.getShowAbsoluteHp() !== false || Storage.toggleShowAbsoluteHp() !== true || Storage.toggleShowAbsoluteHp() !== false) {
  throw new Error('Expected toggleShowAbsoluteHp() to toggle false <-> true');
}
atomGame.gameMode = 'endless';
atomGame.startGame(false);
atomGame.state = 'PLAYING';
if ((atomGame.player.atomShieldDuration || 0) < 1.6) {
  throw new Error(`Expected base atomShieldDuration >= 1.6s, got ${atomGame.player.atomShieldDuration}`);
}
atomGame.player.syncWaveLifeProgression(9);
if ((atomGame.player.lastHullReinforceGain || 0) <= 0) {
  throw new Error(`Expected Wave 9 hpMult bump to report positive lastHullReinforceGain, got ${atomGame.player.lastHullReinforceGain}`);
}
const qaRendSrc = fs.readFileSync(path.resolve('src/render/Renderer.js'), 'utf8');
const qaInputSrc = fs.readFileSync(path.resolve('src/engine/InputManager.js'), 'utf8');
if (
  !conceptHtml.includes('id="hdrReserveFill"') ||
  !conceptHtml.includes('WAVE AEGIS (W36+)') ||
  conceptHtml.includes('(<span class="manual-kbd-only">') ||
  !conceptCss.includes('.gh-reserve-fill') ||
  !conceptCss.includes('.is-shield-broken') ||
  !conceptCss.includes('.is-weapon-swapped') ||
  !conceptMain.includes('hdrReserveFill') ||
  !conceptMain.includes('syncHudUI();') ||
  !conceptGame.includes('HULL REINFORCED +') ||
  !qaInputSrc.includes("this.dashInputMode !== 'button_only'") ||
  !qaRendSrc.includes('REC: ${recUpgrade.name}')
) {
  throw new Error('Expected Mobile Deep QA Report fixes across HTML/CSS/main/Game/Player/InputManager/Renderer');
}

// 38. Coin-Op Arcade UI/UX Suite: CRT Mode, Initials Tumbler, Callouts, No-Miss Stamp, Live Record
if (Storage.getCrtMode() !== 'off') {
  throw new Error(`Expected default CRT mode to be off, got ${Storage.getCrtMode()}`);
}
if (
  Storage.cycleCrtMode() !== 'scanlines' ||
  Storage.cycleCrtMode() !== 'cabinet' ||
  Storage.cycleCrtMode() !== 'off'
) {
  throw new Error('Expected Storage.cycleCrtMode() to cycle off -> scanlines -> cabinet -> off');
}
atomGame.playerInitials = 'ACE';
atomGame._cycleInitialChar(0, 1);
atomGame._cycleInitialChar(2, -1);
if (atomGame.playerInitials !== 'BCD') {
  throw new Error(`Expected _cycleInitialChar to update initials to BCD, got ${atomGame.playerInitials}`);
}
atomGame.showArcadeCallout('★ NEW HI-SCORE! ★', '#ffd700', 'TEST RECORD', 1.5);
if (!atomGame.arcadeCallout || atomGame.arcadeCallout.title !== '★ NEW HI-SCORE! ★') {
  throw new Error('Expected showArcadeCallout to populate arcadeCallout');
}
atomGame.damageTakenThisWave = false;
atomGame._waveCompletionTriggeredForWave = 0;
atomGame.onWaveComplete(7);
if (!atomGame.waveCompleteBanner?.perfectWave) {
  throw new Error('Expected onWaveComplete without wave damage to mark perfectWave=true');
}
if (
  !conceptHtml.includes('id="crtOverlay"') ||
  !conceptCss.includes('.crt-overlay.is-cabinet') ||
  !conceptMain.includes('is-shield-break') ||
  !qaRendSrc.includes('init_up_') ||
  !qaRendSrc.includes('ATTRACT DEMO')
) {
  throw new Error('Expected Arcade UI/UX polish tokens across HTML/CSS/main/Renderer');
}

// 39. Boss Arena Visibility & Sleek Boss Threat Bar Clearance
const clearanceBoss = new PacBoss(390, 5, 'oblivion_rail');
clearanceBoss.syncArenaBounds(390, 844, 150);
if (clearanceBoss.targetY < 220 || clearanceBoss.targetY > 290) {
  throw new Error(`Expected mobile portrait boss targetY below header+BossBar (220..290), got ${clearanceBoss.targetY}`);
}
if (!qaRendSrc.includes('[PHASE ') || !qaRendSrc.includes('_bossHudClearanceY')) {
  throw new Error('Expected redesigned Boss Life Bar and dynamic _bossHudClearanceY in Renderer.js');
}

// 40. Second-Wave Arcade Juice: Weapon Bay Type/Lv, Peripheral Arcs, Draft Arrows, Hangar Drone, Route Dash, Dynamic BPM
const mainBaySrc = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
const sndSrc40 = fs.readFileSync(path.resolve('src/audio/SoundEngine.js'), 'utf8');
atomGame.state = 'PLAYING';
atomGame.openWaveChoices(true);
if (atomGame.waveChoiceOffer) {
  atomGame.waveChoiceOffer.selectedIndex = 1;
  const origWasPressed = atomGame.input.wasPressed;
  const origWasPausePressed = atomGame.input.wasPausePressed;
  atomGame.input.wasPressed = (code) => code === 'ArrowLeft';
  atomGame.input.wasPausePressed = () => false;
  try {
    atomGame._handleGlobalInputs();
  } finally {
    atomGame.input.wasPressed = origWasPressed;
    if (origWasPausePressed) atomGame.input.wasPausePressed = origWasPausePressed;
    else delete atomGame.input.wasPausePressed;
  }
  if (atomGame.waveChoiceOffer.selectedIndex !== 0) {
    throw new Error(`Expected ArrowLeft during waveChoiceOffer to move selectedIndex to 0, got ${atomGame.waveChoiceOffer.selectedIndex}`);
  }
  atomGame.waveChoiceOffer = null;
}
if (
  !mainBaySrc.includes('TYPE A') ||
  !qaRendSrc.includes('hangarPreviewHitFlash') ||
  !qaRendSrc.includes('1CC') ||
  !qaRendSrc.includes('Reactive Boss Thruster Plumes') ||
  !sndSrc40.includes('playRerollSpin') ||
  !sndSrc40.includes('phaseBpmBoost')
) {
  throw new Error('Expected second-wave arcade juice across main.js, Renderer.js, and SoundEngine.js');
}

// 41. Unified Responsive UI/UX Parity Across Web, PWA & Android App Screen Sizes
const respCss = fs.readFileSync(path.resolve('style.css'), 'utf8');
testRenderer.width = 390; testRenderer.height = 844;
if (testRenderer.getResponsiveTier() !== 'phone-sm') {
  throw new Error(`Expected 390px tier phone-sm, got ${testRenderer.getResponsiveTier()}`);
}
testRenderer.width = 768; testRenderer.height = 1024;
if (testRenderer.getResponsiveTier() !== 'phone' || testRenderer.width >= 769) {
  throw new Error(`Expected 768px tier phone, got ${testRenderer.getResponsiveTier()}`);
}
testRenderer.width = 960; testRenderer.height = 720;
if (testRenderer.getResponsiveTier() !== 'tablet') {
  throw new Error(`Expected 960px tier tablet, got ${testRenderer.getResponsiveTier()}`);
}
testRenderer.width = 1280; testRenderer.height = 720;
if (testRenderer.getResponsiveTier() !== 'desktop') {
  throw new Error(`Expected 1280px tier desktop, got ${testRenderer.getResponsiveTier()}`);
}
if (
  !mainBaySrc.includes('getResponsiveViewport') ||
  !mainBaySrc.includes('controls-touch-off') ||
  !respCss.includes('.touch-overlay.controls-touch-off .footer-console-dock') ||
  !respCss.includes('@media (min-width: 769px) and (max-width: 1024px)')
) {
  throw new Error('Expected unified responsive viewport, desktop/tablet footer parity, and breakpoints across main.js & style.css');
}

// 42. App/System Update Modal Strictly Restricted to Native App (Not Website/Browser)
if (
  !mainBaySrc.includes('isNativeAppPlatform') ||
  !mainBaySrc.includes('if (!isNativeAppPlatform()) return;') ||
  mainBaySrc.includes('swUpdateReady = true')
) {
  throw new Error('Expected main.js to restrict app/system update prompts to native app platform only');
}

// 43. Comprehensive UX Polish Suite (Frictionless Boot, Quick/Adv Pause, Hangar Diffs, Save UX, Lazy Sprites)
const htmlSrc43 = fs.readFileSync(path.resolve('index.html'), 'utf8');
const compDelta43 = Storage.getBuildComparison(
  { weapon: 'standard', dash: 'standard_phase', passives: [], atomCore: 'standard_atom' },
  'interceptor',
  'weapons',
  'rail_lance'
);
if (!compDelta43 || !compDelta43.hasDelta || compDelta43.dDps === 0) {
  throw new Error('Expected Storage.getBuildComparison to compute non-zero candidate DPS/PWR deltas');
}
if (
  mainBaySrc.includes("if (initVp.isTouchCapable && !Storage.hasSeenTouchOverlay?.() && touchTutorialModal)") ||
  !qaRendSrc.includes('toggle_pause_advanced') ||
  !qaRendSrc.includes('hangar_next_affordable') ||
  !qaRendSrc.includes('BUY IN HANGAR →') ||
  !qaRendSrc.includes('_loadCombatSpriteKey') ||
  !htmlSrc43.includes('saveSummaryBanner') ||
  !htmlSrc43.includes('btnPasteSave') ||
  !mainBaySrc.includes('saveSummaryBanner')
) {
  throw new Error('Expected all 5 comprehensive UX polish improvements across main.js, index.html, Storage.js, and Renderer.js');
}

// 44. Void Colossus Boss Fight Clarity, TSAR Edge-Only Tint, Clean UI, ATOM SAFE Counter & Draft Review
const { ParticleManager: PM44 } = (await loadMod('src/render/ParticleSystem.js')).namespace;
const pm44 = new PM44();
pm44.setCleanUiMode(true);
pm44.spawnPopup(100, 100, '+500', '#ffd700', 1.0, { priority: 'low' });
pm44.spawnPopup(100, 100, '★ MEGA WIPE x5!', '#ffd700', 1.2, { priority: 'low' });
if (pm44.popups.active.length !== 0) {
  throw new Error('Expected Clean UI mode to suppress low-priority decorative combat popups');
}
pm44.spawnPopup(100, 100, '⚛ SAFE // ATOM DEFUSED!', '#42ff9e', 1.4, { priority: 'critical' });
if (pm44.popups.active.length !== 1) {
  throw new Error('Expected Clean UI mode to preserve critical combat popups');
}
pm44.fadeForDraft();
if (pm44.popups.active.length !== 0) {
  throw new Error('Expected fadeForDraft() to clear lingering combat popups on boss clear / draft');
}
if (
  !qaRendSrc.includes('toggle_clean_ui') ||
  !qaRendSrc.includes('★ BOSS CORE EXPOSED ★') ||
  !qaRendSrc.includes('wave_choice_hold') ||
  !mainBaySrc.includes('atom-safe-counter')
) {
  throw new Error('Expected boss clarity, ATOM SAFE counter, Clean UI, and draft hold enhancements');
}

// 45. Fleet Dock Hangar Artwork & Unified Associated Subscreen UI System
if (
  !qaRendSrc.includes('_drawFleetDockHeader') ||
  !qaRendSrc.includes('_drawFleetDockBay') ||
  !qaRendSrc.includes('_drawUnderlineTabs') ||
  !qaRendSrc.includes('_drawModuleVectorIcon') ||
  !qaRendSrc.includes('_drawDeltaPillBadge') ||
  !qaRendSrc.includes('FLEET DOCK 04')
) {
  throw new Error('Expected Fleet Dock artwork UI helpers and subscreen unification in Renderer.js');
}

// 46. Main Menu Artwork Parity (Winged Crest, Twin RESUME + PLAY, 1+3 Portrait Hangar, Unified Modals)
testRenderer.width = 412;
testRenderer.height = 915;
atomGame.state = 'TITLE';
atomGame.titleSubscreen = null;
const gradMock46 = () => ({ addColorStop: () => { } });
const spyMenu46 = new Proxy({
  measureText: (s) => ({ width: String(s || '').length * 6 }),
  createRadialGradient: gradMock46,
  createLinearGradient: gradMock46,
}, { get: (t, k) => (k in t ? t[k] : () => { }) });
testRenderer.buttons = [];
testRenderer._renderTitleOverlay(spyMenu46, atomGame);
const bHangar412 = testRenderer.buttons.find((b) => b.id === 'open_hangar');
const bStart412 = testRenderer.buttons.find((b) => b.id === 'start');
if (!bHangar412 || bHangar412.w < 340 || !bStart412) {
  throw new Error(`Expected full-width HANGAR + PLAY CTA on 412x915 portrait, got hangarW=${bHangar412?.w}`);
}
testRenderer.width = 1280;
testRenderer.height = 720;
if (
  !qaRendSrc.includes('DEPLOYMENT BRIEFING') ||
  !qaRendSrc.includes('WEAPONS · SKINS · CORES')
) {
  throw new Error('Expected Mode Select Deployment Briefing header and unified Title labels in Renderer.js');
}

// 47. Responsive Winged Canopy Header Artwork & Breakpoints
const hdrHtml47 = fs.readFileSync(path.resolve('index.html'), 'utf8');
const hdrCss47 = fs.readFileSync(path.resolve('style.css'), 'utf8');
if (
  !hdrHtml47.includes('ghAmberGlow') ||
  !hdrHtml47.includes('>SCORE:<') ||
  !hdrCss47.includes('@media (max-width: 359px)') ||
  !hdrCss47.includes('.gh-shield-box .gh-bar-track.gh-segmented')
) {
  throw new Error('Expected winged cockpit header glow, SCORE label, segmented shield blocks, and <=359px breakpoint');
}

// 48. End-to-End Artwork Cohesion (Color-Coded Weapon Pills, Squadron Horizon, Sector Footer, Live Test DPS)
const game48Src = fs.readFileSync(path.resolve('src/engine/Game.js'), 'utf8');
if (
  !hdrCss47.includes('.footer-weapon-btn[data-weapon="shotgun"]') ||
  !hdrCss47.includes('.save-privacy-card') ||
  !qaRendSrc.includes('Flanking escort wingman') ||
  !qaRendSrc.includes('dmgLabel') ||
  !game48Src.includes('estHitDmg')
) {
  throw new Error('Expected color-coded weapon pills, Title squadron, unified DOM dialogs, and Hangar live DPS feedback');
}

// 49. Audit Report Fixes Verification (C1-C3, H1-H7, M1-M9, L1-L4, G2)
const loop49Src = fs.readFileSync(path.resolve('src/engine/GameLoop.js'), 'utf8');
const main49Src = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
if (
  !loop49Src.includes('onRenderWatchdogStall') ||
  !main49Src.includes('webglcontextlost') ||
  !main49Src.includes('onCheckAppUpdate') ||
  !game48Src.includes('check_app_update') ||
  !game48Src.includes('recoverFromRenderFailure') ||
  !game48Src.includes('this.titleIdleTimer >= 40.0') ||
  !game48Src.includes('awardPilotXp') ||
  !qaRendSrc.includes('PRESS ANY KEY OR TAP TO RETURN') ||
  !qaRendSrc.includes('dismiss_title_onboarding') ||
  !qaRendSrc.includes('LOADOUT ') ||
  !qaRendSrc.includes('LOADOUT') ||
  !qaRendSrc.includes('CONTROLS') ||
  !qaRendSrc.includes('AUDIO / VFX') ||
  !qaRendSrc.includes('close_ability_info') ||
  !qaRendSrc.includes('CHECK APP UPDATES')
) {
  throw new Error('Expected Audit Report P0/P1/P2 fixes and native-only App Update UI across GameLoop, main, Game, and Renderer');
}
// Verify App Update option renders strictly for native app, never web
atomGame.isNativeApp = false;
atomGame.state = 'PAUSED';
atomGame.pauseTab = 'audiovfx';
testRenderer.buttons = [];
testRenderer._renderPausedOverlay(spyMenu46, atomGame);
if (testRenderer.buttons.some((b) => b.id === 'check_app_update' || b.id === 'update_sog')) {
  throw new Error('Expected check_app_update/update_sog to stay hidden on website/browser');
}
atomGame.isNativeApp = true;
testRenderer.buttons = [];
testRenderer._renderPausedOverlay(spyMenu46, atomGame);
if (!testRenderer.buttons.some((b) => b.id === 'check_app_update')) {
  throw new Error('Expected CHECK APP UPDATES option to appear in Settings for native app');
}
atomGame.isNativeApp = false;

// 50. Round 2 Audit Fixes Verification (C1-C2, H1-H6, M1-M8)
const planet50Src = fs.readFileSync(path.resolve('src/render/PlanetRenderer.js'), 'utf8');
const particle50Src = fs.readFileSync(path.resolve('src/render/ParticleSystem.js'), 'utf8');
const waveMgr50Src = fs.readFileSync(path.resolve('src/engine/WaveManager.js'), 'utf8');
if (
  !game48Src.includes('sectorTransitionTimer') ||
  !game48Src.includes('atomTutorialActive') ||
  !game48Src.includes('cadetDepletedFlashTimer') ||
  !game48Src.includes('atomEmptyFlashTimer') ||
  !qaRendSrc.includes('ENGAGING SECTOR') ||
  !qaRendSrc.includes('primaryPlayLabel') ||
  !particle50Src.includes('nonCriticalDrawn >= drawCap') ||
  !planet50Src.includes('Number(nameplateAlpha) || 0) <= 0.04') ||
  (!waveMgr50Src.includes('2.25 : 1.85') && !waveMgr50Src.includes('2.8 : 2.5') && !waveMgr50Src.includes('2.1 : 1.6'))
) {
  throw new Error('Expected Round 2 Audit fixes across Game, Renderer, ParticleSystem, PlanetRenderer, and WaveManager');
}
// Verify empty ability flash and Cadet Shield expiry warning
atomGame.startGame(false);
atomGame.state = 'PLAYING';
atomGame.player.nukeCount = 0;
atomGame.detonateAtomicBomb();
if ((atomGame.atomEmptyFlashTimer || 0) < 0.45) {
  throw new Error(`Expected atomEmptyFlashTimer >= 0.45 on empty trigger, got ${atomGame.atomEmptyFlashTimer}`);
}
atomGame.cadetShieldGranted = true;
atomGame._cadetDepletedShown = false;
atomGame.cadetShieldCharges = 1;
atomGame.player.invulnTimer = 0;
atomGame.player.atomShieldTimer = 0;
atomGame.player.atomShieldActive = false;
atomGame.player.hp = 28;
atomGame.waveManager.wave = 1;
atomGame._damagePlayer(15, 0, 1, 'TEST');
if ((atomGame.cadetDepletedFlashTimer || 0) < 1.5) {
  throw new Error(`Expected Cadet Shield expiry to trigger 2s red edge flash, got ${atomGame.cadetDepletedFlashTimer}`);
}
// Verify Attract timeout does not fire at 15s and Rank-Up awardPilotXp promotes cleanly
atomGame.returnToTitle();
atomGame.titleIdleTimer = 15.0;
const origWasPause49 = atomGame.input.wasPausePressed;
const origEndTick49 = atomGame.input.endTick;
atomGame.input.wasPausePressed = () => false;
atomGame.input.endTick = () => { };
try {
  atomGame._fixedUpdate(0.016);
} finally {
  atomGame.input.wasPausePressed = origWasPause49;
  atomGame.input.endTick = origEndTick49;
}
if ((atomGame.titleAttractFade || 0) > 0) {
  throw new Error(`Expected attract fade to stay 0 at 15s idle (48s timeout), got ${atomGame.titleAttractFade}`);
}
Storage.setLastPlayedMode('endless');
if (Storage.getLastPlayedMode() !== 'endless') {
  throw new Error('Expected Storage lastPlayedMode persistence');
}
Storage.setLastPlayedMode('standard');

// 51. QA Report v1.2.3 Sprints 1-3: Juice Priority/Consolidation, Map Labels, Tutorial Dismiss, Cadet Pre-Warn, Controls Reset & Patch Notes
Storage.setJuiceLevel('balanced');
if (Storage.getJuiceLevel() !== 'balanced') {
  throw new Error(`Expected default juice level balanced, got ${Storage.getJuiceLevel()}`);
}
if (Storage.cycleJuiceLevel() !== 'minimal' || Storage.cycleJuiceLevel() !== 'off' || Storage.cycleJuiceLevel() !== 'full' || Storage.cycleJuiceLevel() !== 'balanced') {
  throw new Error('Expected juice level cycle balanced -> minimal -> off -> full -> balanced');
}
const ps50 = new ParticleSystem();
ps50.setViewportBounds(800, 600);
ps50.setJuiceLevel('balanced');
ps50.spawnPopup(400, 320, '+25', '#fbbf24', 1.0);
ps50.spawnPopup(400, 320, '+15 CR', '#fbbf24', 1.0);
if (ps50.popups.active.length !== 1 || !ps50.popups.active[0].text.includes('40')) {
  throw new Error(`Expected consecutive credit ticks to consolidate to +40 CREDITS, got ${JSON.stringify(ps50.popups.active.map((p) => p.text))}`);
}
if (ps50.popups.active[0].y > 125) {
  throw new Error(`Expected low-priority popup to zone cleanly into top feedback strip, got y=${ps50.popups.active[0].y}`);
}
ps50.spawnPopup(400, 320, 'TRIPLE KILL', '#38f2ff', 1.0, { priority: 'low' });
ps50.spawnPopup(400, 320, 'COMBO x5', '#38f2ff', 1.0, { priority: 'low' });
ps50.spawnPopup(400, 320, 'OVERDRIVE BARRAGE', '#f59e0b', 1.0, { priority: 'medium' });
if (ps50.popups.active.length > 3) {
  throw new Error(`Expected balanced mode to cap concurrent non-combat popups at 3, got ${ps50.popups.active.length}`);
}
ps50.popups.clear();
ps50.setJuiceLevel('off');
ps50.spawnPopup(400, 300, 'DECORATIVE BANNER', '#ffffff', 1.0, { priority: 'low' });
if (ps50.popups.active.length !== 0) {
  throw new Error('Expected juice level off to suppress low-priority decorative popups');
}
ps50.spawnPopup(400, 300, '⚛ CORE EXPOSED', '#42ff9e', 1.2, { priority: 'critical' });
if (ps50.popups.active.length !== 1) {
  throw new Error('Expected juice level off to preserve critical high-priority popups');
}

// Verify Map Labels default off + toggle
Storage.setShowMapLabels(false);
if (Storage.getShowMapLabels() !== false || Storage.toggleShowMapLabels() !== true) {
  throw new Error('Expected Storage map labels toggle to default false and toggle cleanly');
}
Storage.setShowMapLabels(false);

// Verify Tutorial dismiss & Patch Notes toggles via real button hitTest dispatch
const clickRenderedBtn51 = (btnId, renderFn) => {
  testRenderer.buttons = [];
  renderFn();
  const btn = testRenderer.buttons.find((b) => b.id === btnId);
  if (!btn) {
    throw new Error(`Expected button "${btnId}" to be rendered, got ${JSON.stringify(testRenderer.buttons.map((b) => b.id))}`);
  }
  const origIn51 = atomGame.input;
  const origAuto51 = atomGame.player?.autoFire;
  const origMg51 = atomGame.sound?.playMachineGun;
  if (atomGame.player) atomGame.player.autoFire = false;
  if (atomGame.sound && typeof atomGame.sound.playMachineGun !== 'function') {
    atomGame.sound.playMachineGun = () => { };
  }
  atomGame.input = kbInput;
  kbInput.autoFire = false;
  kbInput.pointerJustClicked = true;
  kbInput.mouseX = btn.x + btn.w * 0.5;
  kbInput.mouseY = btn.y + btn.h * 0.5;
  try {
    atomGame._fixedUpdate(0.016);
  } finally {
    kbInput.pointerJustClicked = false;
    atomGame.input = origIn51;
    if (atomGame.player && origAuto51 !== undefined) atomGame.player.autoFire = origAuto51;
    if (atomGame.sound && origMg51 === undefined) delete atomGame.sound.playMachineGun;
  }
};

atomGame.startGame(false, false, false);
Storage.setTutorialCompleted(false);
atomGame.tutorialCompleted = false;
atomGame.activeTutorialHint = 'DRAG TO STEER';
atomGame.activeCombatTip = null;
clickRenderedBtn51('dismiss_tutorial_tips', () => testRenderer._renderHUD(spyHudCtx, atomGame, 60));
if (!Storage.isTutorialCompleted() || atomGame.activeTutorialHint !== null) {
  throw new Error('Expected dismiss_tutorial_tips button to permanently dismiss tutorial hints');
}
atomGame.returnToTitle();
atomGame.titlePatchNotesOpen = false;
clickRenderedBtn51('open_patch_notes', () => testRenderer._renderTitleOverlay(spyHudCtx, atomGame));
if (!atomGame.titlePatchNotesOpen) {
  throw new Error('Expected open_patch_notes to open changelog modal');
}
clickRenderedBtn51('close_patch_notes', () => testRenderer._renderTitleOverlay(spyHudCtx, atomGame));
if (atomGame.titlePatchNotesOpen) {
  throw new Error('Expected close_patch_notes to dismiss changelog modal');
}

// Verify Wave 2 Cadet Shield pre-expiry warning before Wave 3
atomGame.startGame(false, false, false);
atomGame.cadetShieldGranted = true;
atomGame.cadetShieldCharges = 1;
atomGame._cadetPrewarnShown = false;
atomGame.waveManager.wave = 2;
atomGame.waveManager.currentWaveQuota = 12;
atomGame.waveManager.currentWaveKills = 7;
atomGame.arcadeCallout = null;
atomGame.enemies = [{ x: 200, y: 150, type: 'grunt', score: 50, color: '#38f2ff', opts: {} }];
atomGame._handleEnemyKilled(0, true);
if (!atomGame._cadetPrewarnShown || !atomGame.arcadeCallout?.title?.includes('ENDING SOON')) {
  throw new Error(`Expected Wave 2 Cadet Shield pre-expiry callout, got ${JSON.stringify(atomGame.arcadeCallout)}`);
}

const qaV123RendSrc = fs.readFileSync(path.resolve('src/render/Renderer.js'), 'utf8');
const qaV123HtmlSrc = fs.readFileSync(path.resolve('index.html'), 'utf8');
if (
  !qaV123RendSrc.includes('dismiss_tutorial_tips') ||
  !qaV123RendSrc.includes('↺ RESET CONTROLS') ||
  !qaV123RendSrc.includes('_renderPatchNotesModal') ||
  !qaV123RendSrc.includes('+25% SCRAP') ||
  !qaV123HtmlSrc.includes('SESSION AUTO-RESTORE')
) {
  throw new Error('Expected Renderer.js & index.html QA v1.2.3 clarity enhancements to be wired');
}

// 52. Mobile Call-Resume & Normal-Play Performance Hardening Checks
const { GameLoop: GL52 } = (await loadMod('src/engine/GameLoop.js')).namespace;
let loop52BudgetDrops = 0;
const gl52 = new GL52(() => { }, () => { });
gl52.onVfxBudgetChange = () => { loop52BudgetDrops += 1; };
const origRaf52 = globalThis.requestAnimationFrame;
const origCaf52 = globalThis.cancelAnimationFrame;
globalThis.requestAnimationFrame = () => 1;
globalThis.cancelAnimationFrame = () => { };
try {
  gl52._running = true;
  gl52._lastTime = 1000;
  gl52._tick(31000); // Simulate 30s incoming phone call stall
  if (gl52.fps !== 60 || gl52.vfxBudgetScale < 1.0 || loop52BudgetDrops !== 0) {
    throw new Error(`Expected 30s background/call delta not to poison FPS or VFX budget, got fps=${gl52.fps}, vfx=${gl52.vfxBudgetScale}`);
  }
  gl52.setBackgrounded(true);
  if (!gl52._backgrounded) {
    throw new Error('Expected GameLoop.setBackgrounded(true) to suspend rAF cleanly');
  }
  gl52.stop();
} finally {
  if (origRaf52 === undefined) delete globalThis.requestAnimationFrame;
  else globalThis.requestAnimationFrame = origRaf52;
  if (origCaf52 === undefined) delete globalThis.cancelAnimationFrame;
  else globalThis.cancelAnimationFrame = origCaf52;
}

const mainPerfSrc = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
const syncIdx = mainPerfSrc.indexOf('function syncHudUI()');
const syncEndMarker = mainPerfSrc.indexOf('// Register HUD expand & hold-inspect listeners ONCE', syncIdx);
const syncBody = syncIdx >= 0 && syncEndMarker > syncIdx ? mainPerfSrc.slice(syncIdx, syncEndMarker) : '';
if (!syncBody || syncBody.includes('.addEventListener(')) {
  throw new Error('Expected syncHudUI() not to leak DOM addEventListener calls on every HUD update');
}
const javaPerfSrc = fs.readFileSync(path.resolve('android/app/src/main/java/com/soldierofgalaxy/sog/MainActivity.java'), 'utf8');
if (!javaPerfSrc.includes('LAYER_TYPE_HARDWARE') || !javaPerfSrc.includes('notifyWebBackground')) {
  throw new Error('Expected MainActivity.java hardware acceleration and focus-loss background pause');
}

// 53. Dec 27 UI/UX & Gameplay Audit Report Verification
Storage.setLastPilotTag('SOL');
if (Storage.getLastPilotTag() !== 'SOL') {
  throw new Error(`Expected Storage.getLastPilotTag() to persist SOL, got ${Storage.getLastPilotTag()}`);
}
atomGame.startGame(false, false, false);
atomGame.atomUsesThisRun = 0;
atomGame.dashUsesThisRun = 3;
atomGame.player.nukeCount = 1;
const tipAtom53 = atomGame.getDeathTacticalTip('UNKNOWN');
if (!tipAtom53?.tip?.includes('unused Atom')) {
  throw new Error(`Expected unused Atom tactical tip when nukes unused, got ${JSON.stringify(tipAtom53)}`);
}
atomGame.player.invulnTimer = 0;
atomGame.player.atomShieldActive = false;
atomGame.player.atomShieldTimer = 0;
atomGame.player.hp = 100;
atomGame.player.dashCharges = 2;
atomGame.waveManager.wave = 1;
atomGame.activeToast = null;
atomGame.arcadeCallout = null;
atomGame._activeMsg = null;
atomGame._msgQueue = [];
atomGame._toastQueue = [];
atomGame._firstHitDashHintShown = false;
atomGame._damagePlayer(10, 0, 1, 'SCOUT FIRE');
if (!atomGame._firstHitDashHintShown || !atomGame.activeToast?.text?.includes('Dash grants invulnerability')) {
  throw new Error(`Expected first-hit Dash reminder toast on Wave 1, got ${JSON.stringify(atomGame.activeToast)}`);
}

const rend53Src = fs.readFileSync(path.resolve('src/render/Renderer.js'), 'utf8');
if (
  !rend53Src.includes('CAMPAIGN SECTORS (5 WORLDS)') ||
  !rend53Src.includes('TEST FLIGHT (FREE)') ||
  !rend53Src.includes('skip_initials') ||
  !rend53Src.includes('UNUSED ATOM CHARGE') ||
  !rend53Src.includes('segCount = 5')
) {
  throw new Error('Expected Renderer.js Dec 27 audit clarity improvements');
}

// 54. Dec 27 Round 2 Audit Verification: Sequential Intro, Simplified Pause, Safe Drill, Tag Presets & Patch Auto-Dismiss
Storage.dismissDailyBannerToday();
if (!Storage.getDailyBannerDismissedToday()) {
  throw new Error('Expected Storage.dismissDailyBannerToday() to suppress Daily Op banner for today');
}
Storage.setSeenPatchNotesVersion('1.2.3');
if (Storage.getSeenPatchNotesVersion() !== '1.2.3') {
  throw new Error('Expected seen patch notes version persistence');
}
atomGame.returnToTitle();
atomGame.pauseGame(); // safe no-op on title
atomGame.startGame(false, false, false);
if ((atomGame._pendingCadetBannerTimer || 0) <= 0) {
  throw new Error(`Expected sequential W1 start banner delay, got _pendingCadetBannerTimer=${atomGame._pendingCadetBannerTimer}`);
}
atomGame._hasPickedPauseTabThisRun = false;
atomGame.pauseGame();
if (!atomGame.pauseSimpleMode) {
  throw new Error('Expected newcomer pauseGame() to default to pauseSimpleMode=true');
}
clickRenderedBtn51('expand_pause_advanced', () => testRenderer._renderPausedOverlay(spyHudCtx, atomGame));
if (atomGame.pauseSimpleMode) {
  throw new Error('Expected expand_pause_advanced to expand full Pause tabs');
}
atomGame.resumeGame();
atomGame.enteringInitials = true;
atomGame.state = 'GAME_OVER';
testRenderer.width = 1280;
testRenderer.height = 720;
clickRenderedBtn51('init_preset_SOG', () => testRenderer._renderGameOverOverlay(spyHudCtx, atomGame));
if (atomGame.playerInitials !== 'SOG') {
  throw new Error(`Expected init_preset_SOG to set playerInitials=SOG, got ${atomGame.playerInitials}`);
}
atomGame.enteringInitials = false;
const enemy54Src = fs.readFileSync(path.resolve('src/entities/Enemy.js'), 'utf8');
if (!enemy54Src.includes('eWaveScout <= 3') || !rend53Src.includes('SAFE DRILL ZONE') || !rend53Src.includes('go_practice_wave')) {
  throw new Error('Expected early enemy telegraphs, Safe Drill Zone & Practice Wave button in Round 2 Audit');
}

// 55. Dec 27 Arcade Upgrade Guide Verification: Daily Board, Combo x8 Trail/Pulse, Attract Strip, Pause How-To & Rank Flash
Storage.recordDailyScore('ACE', 18500, 7, 'A');
Storage.recordDailyScore('SOG', 9200, 4, 'B');
const dailyBoard55 = Storage.getDailyScores();
const rankInfo55 = Storage.getDailyRankInfo(12000);
if (dailyBoard55.length < 2 || rankInfo55.rankPos !== 2 || Storage.getCadetPickModuleId() !== 'orb_attractor') {
  throw new Error(`Expected daily leaderboard rank #2 & orb_attractor Cadet Pick, got ${JSON.stringify(rankInfo55)}`);
}
atomGame.startGame(false, false, false);
atomGame.combo = 7;
atomGame._comboTierPulsed = 0;
atomGame._awardPoints(100, 300, 200);
if (atomGame.combo !== 8 || atomGame.player.comboTrailColor !== '#ff6bff' || (atomGame.comboEdgeGlow?.timer || 0) <= 0) {
  throw new Error(`Expected combo x8 trail color & edge glow, got combo=${atomGame.combo}, trail=${atomGame.player.comboTrailColor}`);
}
atomGame._hasPickedPauseTabThisRun = false;
atomGame.pauseGame();
testRenderer.buttons = [];
testRenderer._renderPausedOverlay(spyHudCtx, atomGame);
if (!testRenderer.buttons.some((b) => b.id === 'open_howto')) {
  throw new Error('Expected Simplified Pause view to surface open_howto (How to Play)');
}
if (
  !rend53Src.includes('PRESS PLAY / INSERT COIN') ||
  !rend53Src.includes('CADET PICK') ||
  !rend53Src.includes('CHANGE CLASS / LOADOUT') ||
  !game48Src.includes('CLOSE!')
) {
  throw new Error('Expected Arcade Upgrade Guide UI strings and CLOSE! near-miss popup');
}

// 56. Blank-Canvas Recovery Verification: isContextLost, NaN reticle, worldErr recovery & onRenderHealthy gating
testRenderer._renderReticle(spyHudCtx, Number.NaN, Number.NaN); // must safely no-op without throwing
const origBgRender56 = atomGame.background.render;
const origHealthy56 = atomGame.onRenderHealthy;
const origErr56 = console.error;
let healthyCalled56 = 0;
let renderIssues56 = 0;
atomGame.onRenderHealthy = () => { healthyCalled56 += 1; };
atomGame.notifyRenderIssue = () => { renderIssues56 += 1; };
atomGame.startGame(false, false, false);
healthyCalled56 = 0;
renderIssues56 = 0;
console.error = () => { };
atomGame.background.render = () => { throw new Error('simulated_world_fault'); };
try {
  const ok56 = testRenderer.render(atomGame, 60);
  if (ok56 !== false || healthyCalled56 !== 0 || renderIssues56 !== 1) {
    throw new Error(`Expected failed world render to return false without calling onRenderHealthy, got ok=${ok56}, healthy=${healthyCalled56}, issues=${renderIssues56}`);
  }
} finally {
  atomGame.background.render = origBgRender56;
  atomGame.onRenderHealthy = origHealthy56;
  console.error = origErr56;
}

// 57. Consolidated Flaw Resolution Verification: TODAY Tab, 1-Click Retry Priority, 40s Attract & Ambush Telegraph
atomGame.enteringInitials = true;
atomGame.state = 'GAME_OVER';
testRenderer.width = 1280;
testRenderer.height = 720;
testRenderer.buttons = [];
testRenderer._renderGameOverOverlay(spyHudCtx, atomGame);
const retryBtn57 = testRenderer.buttons.find((b) => b.id === 'retry');
const spinBtn57 = testRenderer.buttons.find((b) => b.id === 'init_up_0');
if (!retryBtn57 || !spinBtn57 || retryBtn57.y >= spinBtn57.y) {
  throw new Error(`Expected PLAY AGAIN (retry) to appear ABOVE tag spinners for 1-click retry, got retry.y=${retryBtn57?.y}, spinner.y=${spinBtn57?.y}`);
}
atomGame.enteringInitials = false;
atomGame.returnToTitle();
atomGame.titleSubscreen = 'scores';
atomGame.scoresDifficultyTab = 'daily';
testRenderer.buttons = [];
testRenderer._renderScoresSubscreen(spyHudCtx, atomGame);
if (!testRenderer.buttons.some((b) => b.id === 'scores_tab_daily')) {
  throw new Error('Expected Hall of Fame to expose TODAY (scores_tab_daily) Top-10 tab');
}
if (!game48Src.includes('AMBUSH INCOMING!') || !rend53Src.includes('ARCADE RUN')) {
  throw new Error('Expected Ambush Incoming callout and explicit ARCADE RUN CTA label');
}

// 58. Testing Report v1.2.6 Fixes: Mode Modal Cancel Restore, Confirm & Launch, Quick Start, Menu Ability Toggle & DOM A11y Dock
atomGame.returnToTitle();
atomGame.gameMode = 'standard';
atomGame.difficultyMode = 'normal';
atomGame.titleModeSelectOpen = false;
clickRenderedBtn51('open_mode_select', () => testRenderer._renderTitleOverlay(spyHudCtx, atomGame));
if (!atomGame.titleModeSelectOpen) {
  throw new Error('Expected open_mode_select to open Mission Mode modal');
}
clickRenderedBtn51('select_mode_boss_rush', () => testRenderer._renderTitleOverlay(spyHudCtx, atomGame));
testRenderer.buttons = [];
testRenderer._renderTitleOverlay(spyHudCtx, atomGame);
const origIn58 = atomGame.input;
atomGame.input = kbInput;
kbInput.pointerJustClicked = true;
kbInput.mouseX = 4;
kbInput.mouseY = 4;
atomGame._fixedUpdate(0.016);
kbInput.pointerJustClicked = false;
atomGame.input = origIn58;
if (atomGame.titleModeSelectOpen || atomGame.gameMode !== 'standard') {
  throw new Error(`Expected outside-click backdrop to close without changing selection, got open=${atomGame.titleModeSelectOpen}, mode=${atomGame.gameMode}`);
}
clickRenderedBtn51('open_mode_select', () => testRenderer._renderTitleOverlay(spyHudCtx, atomGame));
clickRenderedBtn51('select_mode_daily', () => testRenderer._renderTitleOverlay(spyHudCtx, atomGame));
clickRenderedBtn51('confirm_mode_launch', () => testRenderer._renderTitleOverlay(spyHudCtx, atomGame));
if (atomGame.state !== 'PLAYING' || atomGame.gameMode !== 'daily') {
  throw new Error(`Expected confirm_mode_launch to start run in selected mode, got state=${atomGame.state}, mode=${atomGame.gameMode}`);
}
atomGame.returnToTitle();
clickRenderedBtn51('quick_start_campaign', () => {
  testRenderer.buttons.push({ id: 'quick_start_campaign', x: 24, y: 200, w: 140, h: 48 });
});
if (atomGame.state !== 'PLAYING' || atomGame.gameMode !== 'campaign') {
  throw new Error('Expected quick_start_campaign to launch Campaign immediately without modal');
}
if (Storage.getShowMenuAbilityPreview(false) !== false || Storage.getShowMenuAbilityPreview(true) !== true) {
  throw new Error('Expected Desktop menu ability preview default OFF and touch default ON');
}
const html58 = fs.readFileSync(path.resolve('index.html'), 'utf8');
if (!html58.includes('id="domA11yDock"') || !rend53Src.includes('_firstMenuFrameDrawn')) {
  throw new Error('Expected DOM accessibility dock and _firstMenuFrameDrawn boot gate');
}

console.log('ENHANCEMENT SUITE PASSED:', {
  portraitLayout: pLayout,
  assistSlowdownApplied: assistedEval.assistProjMult,
  seededDailySample: picksA,
  safeLaneBolts: fired.length,
  encounterCardsCount: ENCOUNTER_CARDS.length,
  replayedSeed,
  scoutStates: [...seenScoutStates],
  swarmerStates: [...seenSwarmerStates],
});

{
  // Multi-viewport responsive Canvas + CSS regression checks
  const styleText = fs.readFileSync('style.css', 'utf8');
  if (!styleText.includes('.hud-controls .top-icon-btn:not(.top-pause-btn)') ||
    !styleText.includes('.gameplay-header:not(.is-playing-mode) .top-pause-btn') ||
    !/\.touch-customizer-card\s*\{\s*max-height:/m.test(styleText)) {
    throw new Error('Expected responsive scoped pause button and scrollable touch customizer rules in style.css');
  }
  if (/\.mobile-action-cluster\s*\{\s*bottom:\s*calc\(22px/m.test(styleText) ||
    /\.left-control-deck\s*\{\s*bottom:\s*max\(26px/m.test(styleText)) {
    throw new Error('Legacy fixed bottom override on touch deck/cluster must not remain in style.css');
  }
  const respRenderer = new Renderer({ getContext: () => mockCtx, width: 390, height: 844, style: {} });
  const respSound = new Proxy({}, { get: () => noop });
  const respInput = {
    update: noop, wasPressed: () => false, wasBombPressed: () => false, wasTsarPressed: () => false,
    wasWeaponSwitchPressed: () => false, resetRunStartInput: noop, hasTouch: true, tiltEnabled: false,
    tiltSensitivity: 1.0, autoFire: false, joystickSensitivity: 1.0, deadzone: 0.1,
  };
  const respGame = new Game({ renderer: respRenderer, input: respInput, sound: respSound, onHudSync: noop });
  respGame.waveChoiceOffer = {
    timer: 9, maxTimer: 9, rerollsLeft: 1,
    choices: [
      { id: 'c1', title: 'OVERCLOCK', desc: '+20% Rate', rarity: 'rare' },
      { id: 'c2', title: 'AEGIS', desc: '+1 Shield', rarity: 'epic' },
      { id: 'c3', title: 'TITAN', desc: '+30% Dmg', rarity: 'legendary' },
    ],
  };
  const viewports = [[320, 568], [360, 780], [390, 844], [667, 375], [844, 390], [768, 1024], [1280, 720]];
  const containerRe = /(_backdrop|_card|_noop|_panel|_modal|_overlay|_frame)$/i;
  for (const [vw, vh] of viewports) {
    respRenderer.width = vw;
    respRenderer.height = vh;
    respGame.width = vw;
    respGame.height = vh;
    for (const scr of ['TITLE', 'WAVE_CHOICE', 'PAUSED', 'GAME_OVER']) {
      if (scr === 'TITLE') {
        respGame.state = 'TITLE'; respGame.titleSubscreen = null;
      } else if (scr === 'WAVE_CHOICE') {
        respGame.state = 'PLAYING';
      } else if (scr === 'PAUSED') {
        respGame.state = 'PAUSED'; respGame.pauseTab = 'controls';
      } else {
        respGame.state = 'GAME_OVER';
      }
      respRenderer.render(respGame, 60);
      const btns = (respRenderer.buttons || []).filter((b) => b && b.w > 0 && b.h > 0 && !containerRe.test(b.id || ''));
      for (const b of btns) {
        if (b.x < -1 || b.y < -1 || b.x + b.w > vw + 1 || b.y + b.h > vh + 1) {
          throw new Error(`Out-of-bounds button ${b.id} on ${scr} @ ${vw}x${vh}: ${JSON.stringify(b)}`);
        }
      }
      for (let i = 0; i < btns.length; i++) {
        for (let j = i + 1; j < btns.length; j++) {
          const a = btns[i]; const b = btns[j];
          if (a.id === b.id) continue;
          const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
          const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
          if (ix > 4 && iy > 4) {
            throw new Error(`Overlapping buttons ${a.id} & ${b.id} on ${scr} @ ${vw}x${vh} (${ix}x${iy})`);
          }
        }
      }
    }
  }
  console.log('Responsive multi-viewport checks passed:', { viewportsTested: viewports.length });

  const hudHtml = fs.readFileSync('index.html', 'utf8');
  const mainText = fs.readFileSync('src/main.js', 'utf8');
  const playerText = fs.readFileSync('src/entities/Player.js', 'utf8');
  if (!hudHtml.includes('id="hdrMultPill"') ||
    !hudHtml.includes('touch-top-edge-toggles') ||
    !hudHtml.includes('id="touchWeaponLvlFill"') ||
    !styleText.includes('minmax(0, 0.98fr) minmax(0, 1.18fr) minmax(0, 0.98fr)') ||
    !mainText.includes('formatCompactArcadeNumber') ||
    !playerText.includes('bottomMargin')) {
    throw new Error('Expected consolidated header/edge toggles, compact number formatter, slim footer progress bar, and ship bottomMargin');
  }
  const testP = new Player(200, 700, 'cyan');
  testP.update(0.016, { moveX: 0, moveY: 1, hasMove: true, bottomMargin: 54 }, 400, 700, {});
  if (testP.y > 700 - 54) {
    throw new Error(`Expected Player bottomMargin clamp at height - 54, got y=${testP.y}`);
  }
}

{
  // GraphicsPipeline 10-stage verification + auto-disable 7, 8, 10 on frame rate drop
  const { GraphicsPipeline, HERO_HIGH_POLY_FACETS } = (await loadMod('src/render/GraphicsPipeline.js')).namespace;
  const gp = new GraphicsPipeline(390, 844);
  if (!Array.isArray(HERO_HIGH_POLY_FACETS) || HERO_HIGH_POLY_FACETS.length < 6) {
    throw new Error('Expected pre-computed high-polymesh facets');
  }
  const pbr = gp.computePbrShade(0.1, -0.35, 0.93, 0.24, 0.88);
  if (!(pbr.diffuse > 0 && pbr.specular >= 0 && pbr.fresnel >= 0)) {
    throw new Error(`Expected valid PBR lighting output, got ${JSON.stringify(pbr)}`);
  }
  gp.updatePerfMetrics(60, { autoPerfReduced: false, vfxTier: 'HIGH' });
  if (!gp.featureFlags.volumetricLight || !gp.featureFlags.planarReflections || !gp.featureFlags.motionBlur ||
    !gp.featureFlags.highPolymesh || !gp.featureFlags.pbrMaterials || !gp.featureFlags.emissiveBloom ||
    !gp.featureFlags.gpuInstancing || !gp.featureFlags.nightHdri) {
    throw new Error(`Expected all 10 graphics features active at 60 FPS, got ${JSON.stringify(gp.featureFlags)}`);
  }
  // Simulate frame rate drop on phone -> turns OFF #7 (volumetricLight), #8 (planarReflections), #10 (motionBlur)
  gp.updatePerfMetrics(36, {});
  gp.updatePerfMetrics(36, {});
  if (gp.featureFlags.volumetricLight || gp.featureFlags.planarReflections || gp.featureFlags.motionBlur) {
    throw new Error(`Expected Volumetric Light (7), Planar Reflections (8), and Motion Blur (10) OFF on FPS drop, got ${JSON.stringify(gp.featureFlags)}`);
  }
  if (!gp.featureFlags.highPolymesh || !gp.featureFlags.pbrMaterials || !gp.featureFlags.particleSystem) {
    throw new Error('Expected core polymesh/PBR/particles to remain active when throttling heavy passes');
  }
  // Verify recovery when FPS stabilizes cleanly back at 60
  for (let i = 0; i < 6; i++) gp.updatePerfMetrics(60, { autoPerfReduced: false });
  if (!gp.featureFlags.volumetricLight || !gp.featureFlags.planarReflections || !gp.featureFlags.motionBlur) {
    throw new Error(`Expected heavy passes (7, 8, 10) to recover at stable 60 FPS, got ${JSON.stringify(gp.featureFlags)}`);
  }
  // Exercise instance queue + post passes cleanly without errors
  gp.clearInstances();
  gp.queueInstance(120, 220, 8, 0.2, 0.9, 1.0, 0.4);
  gp.renderInstancedLayer(mockCtx);
  gp.renderPbrHullOverlay(mockCtx, 1.0, '#38f2ff', 0.1, 0.1);
  gp.renderNightHdriPass(mockCtx, { nebulaPrimary: [0, 180, 216] });
  gp.renderPostPasses(mockCtx, { state: 'PLAYING', player: { x: 195, y: 500, vx: 220, vy: 0, dashTimer: 0.1 } }, 1.2);
  console.log('GraphicsPipeline 10-stage + FPS throttle checks passed');
}

{
  // QA Report C1-C3, H1-H7, M2-M13 regression checks
  Storage.setHudMode('full');
  if (Storage.cycleHudMode() !== 'compact' || Storage.cycleHudMode() !== 'simple' || !Storage.getSimpleHud() || Storage.cycleHudMode() !== 'full') {
    throw new Error('Expected cycleHudMode() to cycle full -> compact -> simple -> full');
  }
  const qaStyle = fs.readFileSync('style.css', 'utf8');
  const qaMain = fs.readFileSync('src/main.js', 'utf8');
  const qaGame = fs.readFileSync('src/engine/Game.js', 'utf8');
  const qaRend = fs.readFileSync('src/render/Renderer.js', 'utf8');
  if (!qaStyle.includes('.gameplay-header.is-paused-mode') ||
    !qaStyle.includes('body.simple-hud-ui') ||
    !qaStyle.includes('.is-spent-pulse') ||
    !qaMain.includes('is-paused-mode') ||
    !qaMain.includes('isFirstLaunchGoal') ||
    !qaGame.includes('Exit run? Progress will be lost.') ||
    !qaGame.includes('HUD MODE: SIMPLE (CLEAN)') ||
    !qaGame.includes('PHASE CLEAR!') ||
    !qaRend.includes('topSafeTut')) {
    throw new Error('Expected QA report C2/H1/H2/H6/H7/M11/M13 implementations across Game/Renderer/main/style.css');
  }
  console.log('Deep QA Report fixes checks passed');
}

{
  // Strict single-stream baseline even with spreadTier / Act 2-5 HP/Boss durability balance checks
  const balP = new Player(400, 500);
  balP.spreadTier = 4;
  balP.extraSpreadShots = 2;
  balP.perks = ['split_shot'];
  const spreadShots = balP._buildShotPattern(25);
  if (spreadShots.length !== 1) {
    throw new Error(`Expected strictly 1 bullet without bottom 500-scrap 2X boost, got ${spreadShots.length}`);
  }
  balP.doubleFireTimer = 30;
  const boostShots = balP._buildShotPattern(25);
  if (boostShots.length !== 2) {
    throw new Error(`Expected 2 bullets when 30s 2X boost is active, got ${boostShots.length}`);
  }
  balP.currentWave = 50;
  if (balP.getWavePowerScale() > 2.50) {
    throw new Error(`Expected tapered W50 wave power scale <= 2.50x, got ${balP.getWavePowerScale()}`);
  }
  const wt10 = getWaveTuning(10);
  const wt50 = getWaveTuning(50);
  if (wt50.enemyHP < 700 || wt50.bossHP <= wt10.bossHP * 3) {
    throw new Error(`Expected ramped late-sector enemyHP (>=700) & bossHP (>3x W10), got W50 enemyHP=${wt50.enemyHP}, bossHP=${wt50.bossHP} vs W10=${wt10.bossHP}`);
  }
  console.log('Spread falloff & Wave 7-50 combat balance checks passed');
}

{
  // Wave Enhancement Plan: Identity Card, Visual Kits, Breathers & Climax Event dispatch checks
  const cfg1 = getWaveConfig(1);
  const cfg2 = getWaveConfig(2);
  const cfg6 = getWaveConfig(6);
  const cfg22 = getWaveConfig(22);
  if (cfg1.identity?.climaxEvent !== null || cfg1.identity?.accentColor !== '#38f2ff') {
    throw new Error(`Expected Wave 1 calm tutorial identity, got ${JSON.stringify(cfg1.identity)}`);
  }
  if (cfg2.identity?.climaxEvent !== 'pincer_surge' || cfg2.identity?.accentColor !== '#ff2d78') {
    throw new Error(`Expected Wave 2 AMBUSH identity + pincer_surge, got ${JSON.stringify(cfg2.identity)}`);
  }
  if (!cfg6.identity?.isBreather || cfg6.identity?.climaxEvent !== null || cfg6.identity?.stinger !== 'breather_calm') {
    throw new Error(`Expected Wave 6 breather identity to stay light, got ${JSON.stringify(cfg6.identity)}`);
  }
  if (!cfg22.identity?.accentColor || !cfg22.identity?.entryFX || !cfg22.identity?.climaxEvent) {
    throw new Error(`Expected Wave 22 late pool identity kit + climaxEvent, got ${JSON.stringify(cfg22.identity)}`);
  }
  const wmClimax = new WaveManager();
  wmClimax.startWave(2);
  wmClimax.bannerTimer = 0;
  wmClimax._spawnQueue = [];
  wmClimax.waveTimer = 9.0;
  wmClimax.update(0.1, 1, false, () => { }, () => { });
  if (!wmClimax.climaxTriggered || wmClimax.pendingClimaxEvent?.id !== 'pincer_surge' || !wmClimax.activeClimaxEvent) {
    throw new Error('Expected WaveManager to trigger mid-wave Climax Event + pendingClimaxEvent for Wave 2');
  }
  console.log('Wave Enhancement Identity + Climax checks passed');
}

{
  // Arcade-Polished Fixes Acceptance Tests (Sound, Hard HP Cap, Tiered Instant Retry, Msg Bus, Fixed 30s 2X + Rebuy)
  const { SoundEngine: SfxClass } = (await loadMod('src/audio/SoundEngine.js')).namespace;
  const sfxCheck = new SfxClass();
  sfxCheck.playPrioritySfx(() => { }, { priority: 2, duck: 0.18 });
  sfxCheck.playArcadeStinger('multi_fire_expire');

  // 1. Hard HP Cap: 5 health orbs at 100% stay capped at 100%, storedHp === 0, no HELD text
  const hpPl = new Player(300, 400);
  hpPl.hp = hpPl.maxHp;
  let orbScrapTotal = 0;
  for (let o = 0; o < 5; o++) {
    const r = hpPl.applyPowerUp('health');
    if (r.label.includes('HELD') || hpPl.hp !== hpPl.maxHp || hpPl.storedHp !== 0 || !(r.creditsBonus > 0)) {
      throw new Error(`Expected full-HP orb #${o + 1} to cap at 100% and award scrap, got ${JSON.stringify(r)}`);
    }
    orbScrapTotal += r.creditsBonus;
  }
  if (orbScrapTotal < 25) {
    throw new Error(`Expected meaningful overflow scrap total across 5 full-HP orbs, got ${orbScrapTotal}`);
  }

  // 2. Fixed 30s Multi-Fire ONLY via bottom 500-scrap option + expiry callback (pickups stay 1-stream)
  let expiredSignaled = 0;
  const mfPl = new Player(300, 400);
  mfPl.applyPowerUp('double');
  if (mfPl.doubleFireTimer !== 0) {
    throw new Error(`Expected double pickup not to auto-enable multi-fire, got ${mfPl.doubleFireTimer}`);
  }
  mfPl.doubleFireTimer = 0.05;
  mfPl._multiFireWasActive = true;
  mfPl.update(0.1, { moveX: 0, moveY: 0, hasMove: false, fireHeld: false, dashPressed: false, hasTouchTarget: false }, 600, 800, {
    onMultiFireExpire: () => { expiredSignaled += 1; },
  });
  if (expiredSignaled !== 1 || mfPl.doubleFireTimer !== 0) {
    throw new Error(`Expected onMultiFireExpire to fire once when timer hits 0, got count=${expiredSignaled}`);
  }

  // 3. Wave-Tiered Instant Retry Cost & Message Bus + Rebuy Integration
  const { Game: TestGameCls } = (await loadMod('src/engine/Game.js')).namespace;
  const { InputManager: TestInpCls } = (await loadMod('src/engine/InputManager.js')).namespace;
  const dummyCanvas = { width: 390, height: 844, style: {}, getContext: () => ({ save() { }, restore() { }, clearRect() { }, fillRect() { }, strokeRect() { }, rect() { }, beginPath() { }, closePath() { }, moveTo() { }, lineTo() { }, arc() { }, ellipse() { }, fill() { }, stroke() { }, clip() { }, translate() { }, scale() { }, rotate() { }, fillText() { }, strokeText() { }, measureText: () => ({ width: 30 }), createLinearGradient: () => ({ addColorStop() { } }), createRadialGradient: () => ({ addColorStop() { } }), setLineDash() { }, roundRect() { }, drawImage() { }, setTransform() { }, resetTransform() { } }), addEventListener() { }, getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }) };
  const dummyInp = new TestInpCls(dummyCanvas, () => { });
  const g5 = new TestGameCls({ renderer: new Renderer(dummyCanvas), input: dummyInp, sound: sfxCheck });
  if (g5.getInstantRetryCost(7) !== 1000 || g5.getInstantRetryCost(14) !== 2000 || g5.getInstantRetryCost(25) !== 3000) {
    throw new Error('Expected wave-tiered Instant Retry costs (W7=1000, W14=2000, W25=3000)');
  }
  g5.startGame(false);
  g5.state = 'PLAYING';
  localStorage.setItem(Storage.SCRAP_KEY, '0');
  if (g5.tryRebuyMultiFire() !== false) {
    throw new Error('Expected tryRebuyMultiFire to fail when scrap is 0');
  }
  localStorage.setItem(Storage.SCRAP_KEY, '0');
  Storage.addScrap(1200);
  if (!g5.tryRebuyMultiFire() || g5.player.doubleFireTimer !== 30 || Storage.getScrap() !== 700) {
    throw new Error(`Expected tryRebuyMultiFire to spend 500 scrap and grant 30s 2X, got rem=${Storage.getScrap()}, timer=${g5.player.doubleFireTimer}`);
  }
  const cleanP = new Player(200, 400);
  cleanP.applyHangarLoadout({ weapon: 'twin_linked' });
  const comboShots = cleanP._buildShotPattern(25) || [];
  if (comboShots.length !== 1) {
    throw new Error(`Expected combo/start bullet count without 2X option to stay 1, got ${comboShots.length}`);
  }
  g5.player.dashTimer = 0.2;
  g5._fixedUpdate(0.016);
  if (Math.abs((g5.background?.targetFlightSpeed ?? 1) - 1.0) > 0.05) {
    throw new Error(`Expected steady 1.0x background speed during play, got ${g5.background?.targetFlightSpeed}`);
  }
  g5._spawnWaveEntry({ type: 'boss' }, 390, 844);
  if (!g5.boss || g5.background?.effects?.bossActive !== true) {
    throw new Error('Expected boss background effect (bossActive=true) to activate immediately on boss arrival');
  }
  // Message bus priority preemption + GAME_OVER exclusion
  g5._activeMsg = null;
  g5._msgQueue = [];
  g5.pushMessage({ text: 'FLAVOR', priority: 0, duration: 2.0 });
  g5.pushMessage({ text: 'URGENT RETRY', priority: 2, duration: 1.5 });
  if (g5.activeToast?.text !== 'URGENT RETRY' || g5._msgQueue[0]?.text !== 'FLAVOR') {
    throw new Error('Expected Priority 2 message to preempt Priority 0 onto queue cleanly');
  }
  g5.state = 'GAME_OVER';
  g5.pushMessage({ text: 'SUPPRESSED', priority: 1, duration: 1.5 });
  g5._fixedUpdate(0.016);
  if (g5.activeToast !== null || g5.arcadeCallout !== null) {
    throw new Error('Expected GAME_OVER state to keep activeToast and arcadeCallout hidden');
  }

  // 4. App Update Manifest & Version Display Consistency Checks
  if (g5.appUpdateCurrentVersion !== '1.2.54') {
    throw new Error(`Expected default Game.appUpdateCurrentVersion to be '1.2.54', got '${g5.appUpdateCurrentVersion}'`);
  }
  g5.state = 'PAUSED';
  g5.appUpdateModalOpen = false;
  g5.setAppUpdateAvailable(true, '1.2.99', { currentVersion: '1.2.54', notes: ['Auto prompt on Pause'] });
  if (!g5.appUpdateModalOpen) {
    throw new Error('Expected setAppUpdateAvailable() on PAUSED to auto-open update modal');
  }
  g5.setAppUpdateAvailable(false);
  const mainEntrySrc = fs.readFileSync(path.resolve('src/main.js'), 'utf8');
  const mainActSrc = fs.readFileSync(path.resolve('android/app/src/main/java/com/soldierofgalaxy/sog/MainActivity.java'), 'utf8');
  if (!mainEntrySrc.includes('fetchManifestWithTimeout') || !mainEntrySrc.includes('!hasNativeOta && hasNewerWebBundle && safeApkUrl')) {
    throw new Error('Expected src/main.js to enforce bounded manifest fetch timeout and legacy APK fallback');
  }
  if (!mainEntrySrc.includes('timeoutMs = 9000') || !mainEntrySrc.includes("game.state !== 'PLAYING'")) {
    throw new Error('Expected src/main.js to use 9000ms manifest timeout and check/reveal updates outside PLAYING');
  }
  if (!mainActSrc.includes('clearCache(true)') || !mainActSrc.includes('setServerBasePath(reloadPath)')) {
    throw new Error('Expected MainActivity.java to clear WebView cache before switching OTA bundle path');
  }

  // 7. Wave & Graphics Enhancement Plan: Death Dissolve, Weather, Comms Typewriter & Audio Cues
  const psDeath = new ParticleSystem();
  psDeath.spawnDeathDissolve(320, 240, 22, '#38f2ff', '#c084fc');
  if (psDeath.particles.active.length < 4) {
    throw new Error(`Expected spawnDeathDissolve to spawn shards + core, got ${psDeath.particles.active.length}`);
  }
  const wmWeather = new WaveManager();
  wmWeather.setRunConfig?.('normal', 'campaign');
  wmWeather.startWave(3);
  wmWeather.waveTimer = 5.2;
  wmWeather.update(0.016, 2, false, () => { }, () => { });
  if (!wmWeather.activeWeather || !wmWeather.activeWeather.id) {
    throw new Error('Expected every 3rd non-boss wave after 5s to activate Power-Up Weather');
  }
  const secAcc = wmWeather.getWorldAccent(21);
  if (secAcc.worldIdx !== 2 || secAcc.accent !== '#c084fc') {
    throw new Error(`Expected World 3 accent '#c084fc', got ${JSON.stringify(secAcc)}`);
  }

  // Verify narrow mobile & landscape responsive bounds across all Title subscreens, Pause & Game Over
  const origG5Ctx = g5.renderer.ctx;
  const fullG5Ctx = new Proxy(origG5Ctx, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return () => { };
    },
  });
  for (const [mw, mh] of [[320, 568], [390, 844], [640, 360], [844, 390]]) {
    g5.renderer.width = mw;
    g5.renderer.height = mh;
    g5.state = 'TITLE';
    for (const sub of [null, 'campaign', 'hangar', 'badges', 'bounties', 'scores']) {
      g5.titleSubscreen = sub;
      g5.renderer.buttons = [];
      g5.renderer._renderTitleOverlay(fullG5Ctx, g5);
      for (const b of g5.renderer.buttons) {
        if (b.x < -1 || b.y < -1 || b.x + b.w > mw + 2 || b.y + b.h > mh + 2) {
          throw new Error(`Responsive overflow on ${sub || 'TITLE'} @ ${mw}x${mh} for button ${b.id}: ${JSON.stringify(b)}`);
        }
      }
    }
    g5.titleSubscreen = null;
    g5.state = 'PAUSED';
    g5.renderer.buttons = [];
    g5.renderer._renderPausedOverlay(fullG5Ctx, g5);
    for (const b of g5.renderer.buttons) {
      if (b.x < -1 || b.y < -1 || b.x + b.w > mw + 2 || b.y + b.h > mh + 2) {
        throw new Error(`Responsive overflow on PAUSED @ ${mw}x${mh} for button ${b.id}: ${JSON.stringify(b)}`);
      }
    }
    g5.state = 'GAME_OVER';
    g5.renderer.buttons = [];
    g5.renderer._renderGameOverOverlay(fullG5Ctx, g5);
    for (const b of g5.renderer.buttons) {
      if (b.x < -1 || b.y < -1 || b.x + b.w > mw + 2 || b.y + b.h > mh + 2) {
        throw new Error(`Responsive overflow on GAME_OVER @ ${mw}x${mh} for button ${b.id}: ${JSON.stringify(b)}`);
      }
    }
  }
  Storage.addScrap(250);
  Storage.setReducedMotion(true);
  Storage.resetAllSettings();
  if (Storage.getReducedMotion() !== false || Storage.getScrap() < 250) {
    throw new Error('Expected Storage.resetAllSettings() to reset settings while preserving Scrap progress');
  }

  // 5. Footer 2X Bullets Option, GAME_OVER Instant Retry Button, Sound Polish & Overlap Guards
  const htmlSrc = fs.readFileSync(path.resolve('index.html'), 'utf8');
  const cssSrc = fs.readFileSync(path.resolve('style.css'), 'utf8');
  const sndSrc = fs.readFileSync(path.resolve('src/audio/SoundEngine.js'), 'utf8');
  const renSrc = fs.readFileSync(path.resolve('src/render/Renderer.js'), 'utf8');
  if (!htmlSrc.includes('footerMultiFireBtn') || !htmlSrc.includes('footer-bullet-dock') || !cssSrc.includes('.footer-multifire-btn')) {
    throw new Error('Expected footer bullet options to include #footerMultiFireBtn inside .footer-bullet-dock');
  }
  if (!mainEntrySrc.includes('bindHdrTrigger(footerMultiFireBtn, () => game.tryRebuyMultiFire?.())')) {
    throw new Error('Expected src/main.js to bind #footerMultiFireBtn to game.tryRebuyMultiFire()');
  }
  if (!sndSrc.includes('arcadeSparkle') || !sndSrc.includes('multi_fire_activate')) {
    throw new Error('Expected SoundEngine to include arcadeSparkle master EQ and multi_fire_activate stinger');
  }
  if (renSrc.includes('RESERVE LIFE') || !renSrc.includes('bannerClearTut')) {
    throw new Error('Expected Renderer to eliminate RESERVE LIFE label and enforce bannerClearTut non-overlap lane');
  }
  const goTestGame = new TestGameCls({ renderer: new Renderer(dummyCanvas), input: dummyInp, sound: sfxCheck });
  goTestGame.startGame(false);
  goTestGame.waveManager.wave = 14;
  goTestGame.state = 'GAME_OVER';
  goTestGame.enteringInitials = false;
  goTestGame.renderer.width = 390;
  goTestGame.renderer.height = 844;
  goTestGame.renderer.buttons = [];
  goTestGame.renderer._renderGameOverOverlay(goTestGame.renderer.ctx, goTestGame);
  if (!goTestGame.renderer.buttons.some((b) => b.id === 'instant_retry')) {
    throw new Error('Expected GAME_OVER overlay to expose wave-tiered instant_retry button');
  }
  goTestGame.player.doubleFireTimer = 30;
  goTestGame.player.resetWaveOrdnance(15);
  if (goTestGame.player.doubleFireTimer !== 30) {
    throw new Error(`Expected 30s multi-fire timer to persist continuously across wave transition, got ${goTestGame.player.doubleFireTimer}`);
  }
  if (!renSrc.includes("id: 'iap_restore', label: '↻ RESTORE PURCHASES'")) {
    throw new Error('Expected Settings Audio/VFX tab to expose iap_restore button');
  }
  if (!cssSrc.includes('--motion-micro:') || !cssSrc.includes('--motion-ui:') || !renSrc.includes("game.state === 'PAUSED'")) {
    throw new Error('Expected standardized motion tokens in style.css and PAUSED toast/banner exclusivity in Renderer.js');
  }
  if (!htmlSrc.includes('footerWeaponDetail') || !mainEntrySrc.includes('game.state === \'PLAYING\' && !game.waveChoiceOffer && !game.appUpdateModalOpen')) {
    throw new Error('Expected redesigned footer weapon detail and strict gameplay-only Header/Footer gating');
  }
  const psSrcAudit = fs.readFileSync(path.resolve('src/render/ParticleSystem.js'), 'utf8');
  if (!psSrcAudit.includes('_lastLowPopupAt') || !psSrcAudit.includes('notifyCalloutActive') || !psSrcAudit.includes('hudTextScale')) {
    throw new Error('Expected ParticleSystem low-priority throttle, callout suppression window, and accessibility scaling');
  }
  // 6. UI Sharpness, Text Ellipsis Guard & Duplicate Control Removal Verification
  const prevWinDpr = globalThis.window?.devicePixelRatio;
  if (globalThis.window) globalThis.window.devicePixelRatio = 2;
  const sharpnessRend = new Renderer(dummyCanvas);
  sharpnessRend.width = 390;
  sharpnessRend.height = 844;
  sharpnessRend.syncRenderDpr(false, true);
  if (sharpnessRend.dpr < 1.9) {
    throw new Error(`Expected crisp Retina UI DPR >= 1.9 on 2x device, got ${sharpnessRend.dpr}`);
  }
  if (globalThis.window && prevWinDpr !== undefined) globalThis.window.devicePixelRatio = prevWinDpr;

  const fittedCalls = [];
  const fitCtx = new Proxy({
    measureText: (s) => ({ width: String(s || '').length * 8 }),
    fillText: (str, x, y, mw) => fittedCalls.push({ str: String(str), x, y, mw }),
  }, { get: (t, k) => (k in t ? t[k] : () => { }) });
  sharpnessRend._drawFittedText(fitCtx, 'VERY_LONG_CONTAINER_TEXT_THAT_WOULD_BLUR', 100.4, 50.6, 80, { maxSize: 12, minSize: 7 });
  if (!fittedCalls[0] || fittedCalls[0].mw !== 80 || !fittedCalls[0].str.endsWith('…') || fittedCalls[0].x !== 100 || fittedCalls[0].y !== 51) {
    throw new Error(`Expected pixel-snapped ellipsis truncation without fillText maxW distortion, got ${JSON.stringify(fittedCalls[0])}`);
  }

  g5.state = 'PAUSED';
  g5.pauseTab = 'loadout';
  g5.renderer.buttons = [];
  g5.renderer._renderPausedOverlay(fullG5Ctx, g5);
  const loBtns = new Set(g5.renderer.buttons.map((b) => b.id));
  if (loBtns.has('toggle_autofire') || loBtns.has('toggle_reduced_motion') || loBtns.has('open_touch_customizer')) {
    throw new Error('Expected duplicate controls removed from Pause Loadout tab');
  }
  g5.pauseTab = 'audiovfx';
  g5.renderer.buttons = [];
  g5.renderer._renderPausedOverlay(fullG5Ctx, g5);
  const avBtns = new Set(g5.renderer.buttons.map((b) => b.id));
  if (avBtns.has('toggle_haptics')) {
    throw new Error('Expected duplicate toggle_haptics removed from Pause Audio/VFX tab');
  }
  // 7. Font & UI Enhancement Spec Verification (--ui-text-scale, Unified Fonts, Practice Sparks, Title Ambient Fly-By)
  if (!cssSrc.includes('--ui-text-scale:') || !cssSrc.includes('@keyframes htpSparkBurst') || cssSrc.includes('ui-monospace, SFMono-Regular')) {
    throw new Error('Expected CSS --ui-text-scale, htpSparkBurst, and unified --ad-font-mono across style.css');
  }
  if (!renSrc.includes('_drawTitleAmbientFlyby') || !mainEntrySrc.includes('spawnPracticeSparks')) {
    throw new Error('Expected Title ambient fly-by and How-To practice pad spark feedback');
  }
  // 8. Header & Footer Cyber-HUD Redesign Spec Verification (Tokens, Alert Banner, Breakpoints, Connected Footer)
  if (
    !cssSrc.includes('--hud-bg:') ||
    !cssSrc.includes('--hud-border:') ||
    !cssSrc.includes('--hud-glow:') ||
    !cssSrc.includes('--alert-stripe:') ||
    !cssSrc.includes('.gh-alert-banner') ||
    !cssSrc.includes('@media (max-width: 480px)') ||
    !cssSrc.includes('@media (min-width: 481px) and (max-width: 768px)') ||
    !htmlSrc.includes('id="hdrAlertBanner"')
  ) {
    throw new Error('Expected Header & Footer Cyber-HUD design tokens, alert banner, and responsive breakpoints');
  }
  // 9. Consolidated Design Document & Gesture Steering Verification
  if (
    !htmlSrc.includes('id="hdrHealthGhost"') ||
    !cssSrc.includes('.gh-health-ghost') ||
    !cssSrc.includes('@keyframes modalSpringEnter') ||
    !cssSrc.includes('--joy-size: clamp(96px') ||
    !cssSrc.includes('--act-size: clamp(64px') ||
    !renSrc.includes('getDirectorTacticalComment') ||
    !renSrc.includes('presetMap')
  ) {
    throw new Error('Expected Asphalt HP damage ghost bar, 96px/64px touch defaults, presets, and Director tactical comments');
  }
  const newArchShots = [];
  for (const archType of ['pulse_beacon', 'gravity_anchor', 'rail_battery', 'swarm_queen', 'solar_flare', 'aegis_pair']) {
    const ae = new Enemy(archType, 200, 140, 18);
    ae.fireTimer = 0.01;
    ae.actionTimer = 0.01;
    ae.state = 'telegraph';
    ae.stateTimer = 0.01;
    ae.update(0.05, 200, 500, 400, 720, (s) => newArchShots.push({ archType, ...s }), () => { });
  }
  const firedArchs = new Set(newArchShots.map((s) => s.archType));
  for (const reqArch of ['pulse_beacon', 'gravity_anchor', 'rail_battery', 'swarm_queen', 'solar_flare', 'aegis_pair']) {
    if (!firedArchs.has(reqArch)) {
      throw new Error(`Expected new archetype "${reqArch}" to emit attacks, got ${JSON.stringify([...firedArchs])}`);
    }
  }
  const fmTest = new Enemy('fractal_mite', 200, 140, 5);
  if ((fmTest.detonatesMicroArcs || 0) !== 3) {
    throw new Error(`Expected fractal_mite detonatesMicroArcs=3, got ${fmTest.detonatesMicroArcs}`);
  }
  const wmDirCheck = g5.waveManager;
  if (typeof wmDirCheck?.getDirectorTacticalComment !== 'function' || !wmDirCheck.getDirectorTacticalComment({ accuracy: 85 })) {
    throw new Error('Expected WaveManager.getDirectorTacticalComment() to return tactical commentary');
  }
  dummyInp.touchDragging = true;
  dummyInp.isTouchDrag = true;
  dummyInp.touchStartClientX = 180;
  dummyInp.touchStartClientY = 400;
  dummyInp.touchCurrentClientX = 180;
  dummyInp.touchCurrentClientY = 820;
  dummyInp._touchNeedsAnchor = true;
  const clampedTouch = dummyInp.getTouchTarget(180, 620, 400, 700, 54);
  if (clampedTouch.targetY > 700 - 54) {
    throw new Error(`Expected getTouchTarget bottomMargin=54 clamp, got targetY=${clampedTouch.targetY}`);
  }
  dummyInp.touchDragging = false;

  // 10. Mobile Gamers Experience Suite (Resume Countdown, Orientation Lock, Two-Finger Atom, Ducking, Wake Lock, Sprite Cache)
  if (Storage.getOrientationLock() !== 'auto' || Storage.cycleOrientationLock() !== 'landscape' || Storage.cycleOrientationLock() !== 'portrait' || Storage.cycleOrientationLock() !== 'auto') {
    throw new Error('Expected orientation lock preference cycle auto -> landscape -> portrait -> auto');
  }
  if (Storage.getTwoFingerAtom() !== true || Storage.toggleTwoFingerAtom() !== false || Storage.toggleTwoFingerAtom() !== true) {
    throw new Error('Expected two-finger Atom gesture toggle in Storage');
  }
  if (typeof sfxCheck?.duckMusic !== 'function' || typeof g5.renderer._getProceduralArchetypeSprite !== 'function') {
    throw new Error('Expected SoundEngine.duckMusic and Renderer._getProceduralArchetypeSprite helpers');
  }
  if (!mainEntrySrc.includes('wakeLock') || !mainActSrc.includes('setOrientationLock')) {
    throw new Error('Expected Web Wake Lock API and Android setOrientationLock native bridge');
  }
  g5.state = 'PLAYING';
  g5.enemies.push(new Enemy('scout', 200, 120, 2));
  g5.pauseGame();
  g5.resumeGame();
  if ((g5.resumeCountdownTimer || 0) <= 0 || (g5.player.invulnTimer || 0) <= 0) {
    throw new Error(`Expected protective resumeCountdownTimer & invuln grace when unpausing active combat, got cd=${g5.resumeCountdownTimer}`);
  }
  // Verify drawPlayCta & Daily Op container bounds fit inside narrow desktop & mobile viewports
  const narrowTitleRend = new Renderer(dummyCanvas);
  narrowTitleRend.width = 780;
  narrowTitleRend.height = 560;
  const ctaOverflow = [];
  const ctaCtx = new Proxy({
    createLinearGradient: () => ({ addColorStop: () => { } }),
    createRadialGradient: () => ({ addColorStop: () => { } }),
    measureText: (s) => ({ width: String(s || '').length * 9 }),
    fillText: (str, x, y, mw) => {
      ctaOverflow.push({ str: String(str), x, mw });
    },
  }, { get: (t, k) => (k in t ? t[k] : () => { }) });
  g5.state = 'TITLE';
  g5.titleSubscreen = null;
  narrowTitleRend._renderTitleOverlay(ctaCtx, g5);
  const hasCtaFit = ctaOverflow.some((c) => c.mw !== undefined && (c.str.includes('QUICK') || c.str.includes('ARCADE') || c.str.includes('CAMPAIGN') || c.str.includes('PLAY')));
  if (!hasCtaFit) {
    throw new Error('Expected Title CTA labels to enforce container maxWidth fitting & clipping');
  }
  // Verify F1–F10 Slim Mobile Combat HUD, Single 2X Footer, Pop Cap <= 2, Pause Meta & Safe Areas
  if (
    !cssSrc.includes('.gameplay-header.is-playing-mode .gh-best-pill') ||
    !cssSrc.includes('.touch-top-edge-toggles') ||
    !cssSrc.includes('env(safe-area-inset-top') ||
    !cssSrc.includes('env(safe-area-inset-bottom') ||
    !cssSrc.includes('--deck-row-b: calc(max(12px, env(safe-area-inset-bottom, 0px)) + var(--bay-h) + 12px)')
  ) {
    throw new Error('Expected F1/F2/F3/F8 slim header, hidden AUTO/SPEED strip, safe-area insets & zero-overlap footer dock CSS');
  }
  if (!mainEntrySrc.includes('domA11yDock') || !mainEntrySrc.includes('a11yMenuActive')) {
    throw new Error('Expected H8 menu accessibility dock gating while in-run');
  }
  // F5: Non-combat floating pop cap <= 2 and Pause clears message bus cleanly
  g5.particles.popups.active = [];
  g5.particles.spawnPopup(180, 300, '⚡ NEAR MISS! +150', '#ffbe4d', 1.1);
  g5.particles.spawnPopup(180, 280, '⚡ CLOSE!', '#fde047', 1.0);
  g5.particles.spawnPopup(180, 260, '+⬡35 SALVAGE', '#fbbf24', 1.0);
  const nonCombatCount = g5.particles.popups.active.filter((p) => !p.isCombatText).length;
  if (nonCombatCount > 2) {
    throw new Error(`Expected <= 2 non-combat floating pops per F5, got ${nonCombatCount}`);
  }
  g5.state = 'PLAYING';
  g5.showToast('TEST BANNER', '#38f2ff', 1.5);
  g5.pauseGame();
  if (g5.activeToast !== null || g5.arcadeCallout !== null || g5._activeMsg !== null) {
    throw new Error('Expected pauseGame() to clear active combat toasts/banners per F5/F10');
  }
  // F10: Pause overlay renders relocated HI-SCORE & SCRAP meta + Speed toggle cleanly across mobile & desktop
  const pauseStrs = [];
  const pauseCtx = new Proxy({
    createLinearGradient: () => ({ addColorStop: () => { } }),
    createRadialGradient: () => ({ addColorStop: () => { } }),
    measureText: (s) => ({ width: String(s || '').length * 7 }),
    fillText: (str) => { pauseStrs.push(String(str)); },
  }, { get: (t, k) => (k in t ? t[k] : () => { }) });
  narrowTitleRend.width = 375;
  narrowTitleRend.height = 812;
  g5.pauseTab = 'controls';
  g5.pauseSimpleMode = false;
  narrowTitleRend._renderPausedOverlay(pauseCtx, g5, false);
  const hasPauseMeta = pauseStrs.some((s) => s.includes('HI-SCORE:') && s.includes('SCRAP:'));
  const hasPauseSpeed = pauseStrs.some((s) => s.includes('SPEED:'));
  if (!hasPauseMeta || !hasPauseSpeed) {
    throw new Error(`Expected Pause panel to expose HI-SCORE, SCRAP & SPEED control, got=${pauseStrs.slice(0, 12).join(' | ')}`);
  }
  g5.waveManager.startWave(1, 0, {});
  if ((g5.waveManager.bannerTimer || 0) > 2.0) {
    throw new Error(`Expected wave start bannerTimer <= 2.0s per F6/H4, got ${g5.waveManager.bannerTimer}`);
  }
  console.log('F1-F10 mobile/web HUD, footer dock, message bus & Pause meta checks passed');
  // Verify Deep Audit F01-F10 (banner 2-line wrap, >=48px targets, HTML Pause sheet, WebGL check, orientation classes, sticky How-To, one-hand presets)
  if (
    !htmlSrc.includes('id="domPauseSheet"') ||
    !htmlSrc.includes('id="portraitRotatePrompt"') ||
    !htmlSrc.includes('id="graphicsFallbackBanner"') ||
    !htmlSrc.includes('id="btnTcHandedness"') ||
    !htmlSrc.includes('id="btnTcCompactDeck"') ||
    !htmlSrc.includes('id="btnHtpSkipAllTutorials"')
  ) {
    throw new Error('Expected F04/F05/F07/F09/F10 HTML controls in index.html');
  }
  if (
    !cssSrc.includes('-webkit-line-clamp: 2') ||
    !cssSrc.includes('min-height: 48px !important') ||
    !cssSrc.includes('.dom-pause-sheet') ||
    !cssSrc.includes('body.is-portrait-mobile') ||
    !cssSrc.includes('.howto-tabs') ||
    !cssSrc.includes('position: sticky')
  ) {
    throw new Error('Expected F01/F02/F03/F06/F07 CSS responsive rules in style.css');
  }
  if (!mainEntrySrc.includes('canWebGL') || !mainEntrySrc.includes('domPauseSheet') || !mainEntrySrc.includes('syncOrientationPrompt')) {
    throw new Error('Expected F03/F04/F07/F10 runtime handlers in src/main.js');
  }
  // Verify F07 Renderer Pause respects _domPauseHeight reservation at 375x667
  g5._domPauseHeight = 96;
  narrowTitleRend.width = 375;
  narrowTitleRend.height = 667;
  narrowTitleRend.buttons = [];
  narrowTitleRend._renderPausedOverlay(pauseCtx, g5, false);
  const clippedByDomPause = narrowTitleRend.buttons.some((b) => b.y + b.h > 667 - 96);
  g5._domPauseHeight = 0;
  if (clippedByDomPause) {
    throw new Error('Expected Canvas Pause buttons to stay strictly above _domPauseHeight HTML recovery dock');
  }
  console.log('F01-F10 Deep Mobile UI/UX Audit resolution tests passed');
  // Verify Follow-up U01-U07 + Sound Mixer + Graphics Quality Settings
  if (
    !htmlSrc.includes('id="domSettingsModal"') ||
    !htmlSrc.includes('id="btnDomPauseSettings"') ||
    !htmlSrc.includes('id="btnGfxReload"') ||
    !htmlSrc.includes('id="btnGfxLowMode"') ||
    !htmlSrc.includes('id="btnLaunchFromTutorial"') ||
    !htmlSrc.includes('id="btnDsMuteMusic"') ||
    !htmlSrc.includes('id="btnDsImportantSfx"')
  ) {
    throw new Error('Expected U03/U07 HTML Settings modal, WebGL recovery actions & split How-To CTAs');
  }
  if (!cssSrc.includes('#btnMute') || !cssSrc.includes('inset: -10px') || !cssSrc.includes('.dom-settings-card')) {
    throw new Error('Expected U02/U03 mobile mute HUD hide, -10px hit area & DOM Settings modal CSS');
  }
  if (!htmlSrc.includes('id="btnDomPauseSound"') || !htmlSrc.includes('dom-pause-row-3') || !cssSrc.includes('is-playing-touch')) {
    throw new Error('Expected Option A Pause-only header, Pause SOUND toggle, and sticky touch joystick rules');
  }
  if (Storage.toggleMuteMusicOnly() !== true || Storage.toggleImportantSfxOnly() !== true) {
    throw new Error('Expected Storage MuteMusicOnly and ImportantSfxOnly toggles');
  }
  Storage.setMuteMusicOnly(false);
  Storage.setImportantSfxOnly(false);
  console.log('U01-U07 + Arcade Mute/Pause Option A + Pause Sound checks passed');
  // Verify Redesigned Tactical Pause Screen matching reference artwork across portrait phone & desktop
  const pauseArtTexts = [];
  const pauseArtCtx = new Proxy({
    createLinearGradient: () => ({ addColorStop: () => { } }),
    createRadialGradient: () => ({ addColorStop: () => { } }),
    measureText: (s) => ({ width: String(s || '').length * 7 }),
    fillText: (str) => { pauseArtTexts.push(String(str)); },
  }, { get: (t, k) => (k in t ? t[k] : () => { }) });
  for (const [vw, vh] of [[390, 844], [320, 568], [1280, 720]]) {
    narrowTitleRend.width = vw;
    narrowTitleRend.height = vh;
    narrowTitleRend.buttons = [];
    g5.pauseTab = 'loadout';
    g5.pauseSimpleMode = false;
    pauseArtTexts.length = 0;
    narrowTitleRend._renderPausedOverlay(pauseArtCtx, g5, false);
    const ids = new Set(narrowTitleRend.buttons.map((b) => b.id));
    for (const req of ['skin_cyan', 'skin_gold', 'skin_crimson', 'skin_void', 'toggle_gun', 'resume', 'open_howto', 'restart', 'pause_tab_controls', 'title']) {
      if (!ids.has(req)) {
        throw new Error(`Expected Redesigned Pause at ${vw}x${vh} to render "${req}" button`);
      }
    }
    if (!pauseArtTexts.some((s) => s.includes('LOADOUT & SHIP SELECT')) || !pauseArtTexts.some((s) => s.includes('CURRENT BUILD STATS'))) {
      throw new Error(`Expected Redesigned Pause at ${vw}x${vh} to include LOADOUT & SHIP SELECT and CURRENT BUILD STATS headers`);
    }
    if (vw === 390) {
      for (const qId of ['toggle_autofire', 'toggle_speed_boost', 'toggle_compact_hud']) {
        if (!ids.has(qId)) {
          throw new Error(`Expected 390x844 Tactical Pause quick toggle "${qId}"`);
        }
      }
    }
  }
  // Verify Compact Play/Pause Button, Scrap Below Wave Bar, and Strict Container Overflow Protection
  if (
    !cssSrc.includes('.gameplay-header.is-playing-mode .gh-credits-pill') ||
    !cssSrc.includes('width: clamp(24px, 6vw, 30px) !important') ||
    !cssSrc.includes('border-top: 1px solid rgba(56, 242, 255, 0.16)') ||
    !htmlSrc.includes('id="hdrWaveFill"') ||
    !htmlSrc.includes('id="hdrCreditsVal"')
  ) {
    throw new Error('Expected compact Play/Pause button and Scrap readout below Wave bar in style.css & index.html');
  }
  const playingHideRuleMatch = cssSrc.match(/(?:^|\n)\.gameplay-header\.is-playing-mode \.gh-best-pill[^}]*display:\s*none\s*!important/);
  if (playingHideRuleMatch && playingHideRuleMatch[0].includes('.gh-credits-pill')) {
    throw new Error('Expected .gh-credits-pill NOT to be hidden inside .gameplay-header.is-playing-mode');
  }
  const waveTrackPos = htmlSrc.indexOf('id="hdrWaveFill"');
  const creditsPos = htmlSrc.indexOf('id="hdrCreditsVal"');
  if (waveTrackPos < 0 || creditsPos < 0 || creditsPos <= waveTrackPos) {
    throw new Error('Expected Scrap readout (#hdrCreditsVal) directly below Wave progress bar (#hdrWaveFill) in index.html');
  }
  // Verify Popup Clamping, Wave Banner / Gesture Sequential Ordering, Title 3-Col Fit & Compact Pause Guide Label
  const partSysSrc = fs.readFileSync(path.resolve('src/render/ParticleSystem.js'), 'utf8');
  if (!partSysSrc.includes('maxPopW') || !partSysSrc.includes('halfPopW')) {
    throw new Error('Expected ParticleSystem.js to shrink and clamp wide popup labels inside viewport bounds');
  }
  const rendPolSrc = fs.readFileSync(path.resolve('src/render/Renderer.js'), 'utf8');
  if (
    !rendPolSrc.includes('Math.floor(this.height * 0.34)') ||
    !rendPolSrc.includes('const narrowCard = w < 130;') ||
    !rendPolSrc.includes("quadW < 88 ? '? GUIDE' : '? HOW TO PLAY'")
  ) {
    throw new Error('Expected non-overlapping Wave/gesture offset, compact Title 3-col icon padding, and ? GUIDE mobile Pause footer');
  }
  console.log('Compact Play/Pause, Scrap below Wave bar & HUD overflow guard checks passed');
  console.log('Popup Clamping, Sequential Onboarding & Title/Pause Polish checks passed');

  // Verify Live Inspection Audit Fixes (Monotonic Ship Card Order, Pre-Mission Exit Prompt, Shared Weapon Mapping)
  const pauseIdsOrdered = [];
  const origDrawChassis = narrowTitleRend._drawChassisCard.bind(narrowTitleRend);
  narrowTitleRend._drawChassisCard = (ctxA, sA, ...restA) => {
    pauseIdsOrdered.push(sA.id);
    return origDrawChassis(ctxA, sA, ...restA);
  };
  narrowTitleRend.width = 390;
  narrowTitleRend.height = 844;
  narrowTitleRend.buttons = [];
  g5.pauseTab = 'loadout';
  g5.pauseSimpleMode = false;
  pauseArtTexts.length = 0;
  narrowTitleRend._renderPausedOverlay(pauseArtCtx, g5, false);
  narrowTitleRend._drawChassisCard = origDrawChassis;
  if (JSON.stringify(pauseIdsOrdered) !== JSON.stringify(['skin_cyan', 'skin_crimson', 'skin_gold', 'skin_void'])) {
    throw new Error(`Expected monotonic ship card order cyan->crimson->gold->void, got ${JSON.stringify(pauseIdsOrdered)}`);
  }
  // Context-aware Main Menu exit prompt: neutral pre-mission vs strong mid-run
  g5.state = 'PAUSED';
  g5.score = 0;
  g5.enemiesKilledThisRun = 0;
  g5.waveManager.wave = 1;
  g5._abandonConfirmUntil = Date.now() + 4000;
  pauseArtTexts.length = 0;
  narrowTitleRend._renderPausedOverlay(pauseArtCtx, g5, false);
  if (!pauseArtTexts.some((t) => t.includes('Return to Main Menu? Loadout changes will be kept.'))) {
    throw new Error('Expected pre-mission neutral Main Menu confirm prompt');
  }
  g5.score = 500;
  pauseArtTexts.length = 0;
  narrowTitleRend._renderPausedOverlay(pauseArtCtx, g5, false);
  if (!pauseArtTexts.some((t) => t.includes('Exit run? Progress will be lost.'))) {
    throw new Error('Expected mid-run Exit run warning prompt when progress exists');
  }
  g5._abandonConfirmUntil = 0;
  if (typeof g5.getCoachTip !== 'function' || !g5.getCoachTip().includes('Reached Wave')) {
    throw new Error('Expected Game.getCoachTip() to return actionable Wave coaching copy');
  }
  if (
    !htmlSrc.includes('id="btnDsBatterySaver"') ||
    !htmlSrc.includes('id="btnDsOrientLock"') ||
    !htmlSrc.includes('id="btnDsHiVisProfile"')
  ) {
    throw new Error('Expected Battery Saver, Orientation Lock & 1-Tap Hi-Vis controls inside #domSettingsModal');
  }
  console.log('Mobile Re-Test & Best Experience Roadmap P0-P2 checks passed');
  // Verify Design System Audit Tokens (8pt Grid, 4-Role Type Scale, 3-Tier Glass, STYLE.md & Ambient Key Light)
  if (
    !cssSrc.includes('--s1: 8px;') ||
    !cssSrc.includes('--s8: 72px;') ||
    !cssSrc.includes('--r-sm: 8px;') ||
    !cssSrc.includes('--r-md: 16px;') ||
    !cssSrc.includes('--r-lg: 24px;') ||
    !cssSrc.includes('--type-display:') ||
    !cssSrc.includes('--type-caption:') ||
    !cssSrc.includes('--glass-far-bg:') ||
    !cssSrc.includes('--glass-mid-bg:') ||
    !cssSrc.includes('--glass-near-bg:')
  ) {
    throw new Error('Expected Design System 8pt spacing, 4-role type scale, and 3-tier glass tokens in style.css');
  }
  if (!fs.existsSync(path.resolve('STYLE.md')) || !rendPolSrc.includes('_drawAmbientSceneLight(')) {
    throw new Error('Expected STYLE.md design token docs and _drawAmbientSceneLight ambient glow in Renderer.js');
  }
  // Verify Website-only SW sync & tablet footer alignment without mutating App resize/input behavior
  const swSrc = fs.readFileSync(path.resolve('sw.js'), 'utf8');
  if (
    !swSrc.includes("cache: 'reload'") ||
    !swSrc.includes('ignoreSearch: true') ||
    !mainEntrySrc.includes('controllerchange') ||
    !mainEntrySrc.includes('triggerSafeWebReload') ||
    !mainEntrySrc.includes('is-web-platform') ||
    !cssSrc.includes('body.is-web-platform .touch-overlay.controls-touch-off .mobile-action-cluster')
  ) {
    throw new Error('Expected Web-scoped SW cache sync, controllerchange reload, and web-only tablet footer rule');
  }
  // Verify Mobile Deep Test Report fixes (no-wipe syncRenderDpr, CONTINUE S CTA, grouped Settings + Touch HUD button, >=46px Pause tap zone)
  if (
    !rendPolSrc.includes('if (this.canvas.width !== nextW) this.canvas.width = nextW;') ||
    !rendPolSrc.includes('CONTINUE S${') ||
    !htmlSrc.includes('id="btnDsCustomizeTouch"') ||
    !htmlSrc.includes('class="dom-settings-group-hdr"') ||
    !cssSrc.includes('inset: -11px !important;')
  ) {
    throw new Error('Expected Mobile Deep Test fixes: no-wipe resize, CONTINUE CTA, grouped Settings + Touch HUD button, and >=46px Pause tap zone');
  }
  // Verify Wave 3 Mini-Boss (Fractal Warden) spawns promptly after 6 vanguard kills in Standard mode
  const stdWm3 = new WaveManager();
  stdWm3.setRunConfig('normal', 'standard');
  stdWm3.startWave(3);
  if (!stdWm3.isBossWave) {
    throw new Error('Expected Standard Wave 3 to spawn Fractal Warden mini-boss');
  }
  g5.boss = null;
  g5.waveManager = stdWm3;
  g5.gameMode = 'standard';
  stdWm3.currentWaveKills = 6;
  stdWm3.update(0.1, 0, false, (e) => g5._spawnWaveEntry(e, 400, 720), () => { });
  for (let tick = 0; tick < 20 && !g5.boss; tick++) {
    stdWm3.update(0.1, 0, false, (e) => g5._spawnWaveEntry(e, 400, 720), () => { });
  }
  if (!g5.boss || g5.boss.bossType !== 'fractal_warden') {
    throw new Error(`Expected Standard Wave 3 to spawn fractal_warden after 6 kills, got ${g5.boss?.bossType}`);
  }
  g5.boss = null;

  // Section 11: ATOM & TSAR Scrap Buy Acceptance Tests
  if (Player.ATOM_REBUY_COST !== 2000 || Player.TSAR_REBUY_COST !== 3000) {
    throw new Error(`Expected ATOM=2000 & TSAR=3000 rebuy costs, got ATOM=${Player.ATOM_REBUY_COST}, TSAR=${Player.TSAR_REBUY_COST}`);
  }
  const resetScrapTo = (amt) => {
    const curS = Storage.getScrap();
    if (curS > 0) Storage.spendScrap(curS);
    if (amt > 0) Storage.addScrap(amt);
  };
  g5.startGame(false);
  g5.waveManager.wave = 5;
  g5.waveManager.currentWave = 5;
  // 1) Insufficient scrap for ATOM (< 2000) & TSAR (< 3000)
  g5.player.nukeCount = 0;
  g5.player.tsarBombaCount = 0;
  resetScrapTo(1999);
  if (g5.canBuyAtom() || g5.buyAtom().ok || g5.player.nukeCount !== 0 || Storage.getScrap() !== 1999) {
    throw new Error('Expected ATOM buy to fail safely below 2000 scrap');
  }
  resetScrapTo(2999);
  if (g5.canBuyTsar() || g5.buyTsar().ok || g5.player.tsarBombaCount !== 0 || Storage.getScrap() !== 2999) {
    throw new Error('Expected TSAR buy to fail safely below 3000 scrap');
  }
  // 2) Exact boundary ATOM buy (2000 -> 0) & never allow buy when count >= 1
  resetScrapTo(2000);
  if (!g5.canBuyAtom()) throw new Error('Expected canBuyAtom() === true at exact 2000 scrap');
  const atomExact = g5.buyAtom();
  if (!atomExact.ok || atomExact.count !== 1 || Storage.getScrap() !== 0 || g5.player.nukeCount !== 1) {
    throw new Error(`Expected exact ATOM buy to succeed, got ${JSON.stringify(atomExact)}`);
  }
  resetScrapTo(5000);
  if (g5.canBuyAtom() || g5.buyAtom().ok || Storage.getScrap() !== 5000) {
    throw new Error('Expected ATOM buy disallowed when nukeCount >= 1');
  }
  // 3) Exact boundary TSAR buy (3000 -> 0) & never allow buy when count >= 1
  resetScrapTo(3000);
  if (!g5.canBuyTsar()) throw new Error('Expected canBuyTsar() === true at exact 3000 scrap');
  const tsarExact = g5.buyTsar();
  if (!tsarExact.ok || tsarExact.count !== 1 || Storage.getScrap() !== 0 || g5.player.tsarBombaCount !== 1) {
    throw new Error(`Expected exact TSAR buy to succeed, got ${JSON.stringify(tsarExact)}`);
  }
  resetScrapTo(5000);
  if (g5.canBuyTsar() || g5.buyTsar().ok || Storage.getScrap() !== 5000) {
    throw new Error('Expected TSAR buy disallowed when tsarBombaCount >= 1');
  }
  // 4) In-flight double-tap guard & active VFX Pause-only guard
  g5.player.nukeCount = 0;
  g5._buyingBombInFlight = true;
  if (g5.buyAtom().ok || Storage.getScrap() !== 5000 || g5.player.nukeCount !== 0) {
    throw new Error('Expected concurrent buyAtom() rejected when _buyingBombInFlight is true');
  }
  g5._buyingBombInFlight = false;
  g5.mushroomBlast = { x: 200, y: 200, age: 0.1 };
  if (g5.canBuyAtom()) {
    throw new Error('Expected buyAtom disallowed during active bomb VFX in PLAYING state');
  }
  // 5) Pause -> confirm/cancel -> buy -> resume -> bomb fires cleanly
  g5.pauseGame();
  if (!g5.canBuyAtom()) {
    throw new Error('Expected ATOM buy allowed while PAUSED even if bomb VFX was finishing');
  }
  g5.mushroomBlast = null;
  g5.tsarBomba = null;
  g5.nuclearMissile = null;
  resetScrapTo(4000);
  g5.requestBombResupply('atom');
  g5.cancelPendingBombBuy();
  if (Storage.getScrap() !== 4000 || g5.player.nukeCount !== 0) {
    throw new Error('Expected confirm cancel to spend nothing');
  }
  g5.requestBombResupply('atom');
  const confRes = g5.confirmPendingBombBuy();
  if (!confRes.ok || g5.player.nukeCount !== 1 || Storage.getScrap() !== 2000) {
    throw new Error(`Expected pause confirm buy ATOM to succeed, got ${JSON.stringify(confRes)}`);
  }
  g5.resumeGame();
  g5.enemies.push({ x: 200, y: 120, radius: 18, hp: 10, maxHp: 10, takeDamage: () => ({ killed: true }) });
  const firedAfterBuy = g5.detonateAtomicBomb();
  if (firedAfterBuy === false) {
    throw new Error('Expected bought ATOM bomb to fire cleanly after resumeGame()');
  }
  // 6) Verify Canvas Pause & DOM Pause + HUD affordance markup
  if (
    !rendPolSrc.includes("this._drawButton(ctx, 'buy_atom'") ||
    !rendPolSrc.includes("this._drawButton(ctx, 'buy_tsar'") ||
    !rendPolSrc.includes("this._drawButton(ctx, 'confirm_buy_bomb'") ||
    !htmlSrc.includes('id="btnDomBuyAtom"') ||
    !htmlSrc.includes('id="domBombConfirmBox"') ||
    !mainEntrySrc.includes('can-buy-bomb') ||
    !mainEntrySrc.includes('BUY·2K')
  ) {
    throw new Error('Expected Pause/DOM resupply UI, confirm dialog, and HUD BUY·2K/3K affordances');
  }
  console.log('ATOM / TSAR Scrap Buy Acceptance Tests passed');

  // Asphalt-Level Mobile Upgrade Plan checks (Juice, 3-Tier Haptics, Weapon Personality, Hull Damage, Menu Showcase)
  if (typeof globalThis.localStorage?.removeItem === 'function') {
    globalThis.localStorage.removeItem(Storage.JUICE_LEVEL_KEY);
    globalThis.localStorage.removeItem(Storage.HAPTIC_PROFILE_KEY);
    globalThis.localStorage.removeItem(Storage.HAPTICS_KEY);
  }
  if (Storage.getJuiceLevel() !== 'balanced') {
    throw new Error(`Expected default Storage.getJuiceLevel() elevated to balanced, got ${Storage.getJuiceLevel()}`);
  }
  Storage.setHapticProfile('full');
  if (
    Storage.getHapticProfile() !== 'full' ||
    Storage.cycleHapticProfile() !== 'light' ||
    Storage.cycleHapticProfile() !== 'off' ||
    Storage.getHapticsEnabled() !== false ||
    Storage.cycleHapticProfile() !== 'full' ||
    Storage.getHapticsEnabled() !== true
  ) {
    throw new Error('Expected 3-tier Haptic Profile cycle (full -> light -> off -> full) synced with getHapticsEnabled');
  }
  const partSrc = fs.readFileSync(path.resolve('src/render/ParticleSystem.js'), 'utf8');
  if (
    !partSrc.includes("weaponKind = 'bullet'") ||
    !rendPolSrc.includes('hpRatio <= 0.40') ||
    !htmlSrc.includes('id="btnDsHaptics"') ||
    !mainEntrySrc.includes('game?.renderer?.resize?.();')
  ) {
    throw new Error('Expected weapon muzzle specialization, low-HP hull damage overlay, #btnDsHaptics, and splash-exit pre-composite render');
  }
  console.log('Asphalt-Level Mobile Upgrade checks passed');

  // Thrill & Addiction Update checks (Fever Surge, Live Record, So-Close Hook, Comeback Boost)
  g5.startGame(false);
  g5.feverMeter = 0;
  g5.feverTimer = 0;
  g5.addFever(100);
  if (g5.feverTimer !== 6.0 || !g5.player.feverBoostActive) {
    throw new Error(`Expected addFever(100) to activate 6s Fever Surge, got timer=${g5.feverTimer}, active=${g5.player.feverBoostActive}`);
  }
  g5._runStartBestScore = 2000;
  g5._nearRecordNotified = false;
  g5._newRecordAnnounced = false;
  g5.score = 1850;
  g5._checkLiveRecordProgress();
  if (!g5._nearRecordNotified || g5._newRecordAnnounced) {
    throw new Error('Expected 90%+ of personal best to trigger near-record notification');
  }
  g5.score = 2100;
  g5._checkLiveRecordProgress();
  if (!g5._newRecordAnnounced) {
    throw new Error('Expected beating _runStartBestScore to announce NEW PERSONAL BEST live');
  }
  g5.waveManager.wave = 4;
  if (!String(g5.getSoCloseGoal() || '').includes('W5')) {
    throw new Error(`Expected Wave 4 So-Close goal to tease Boss W5, got ${g5.getSoCloseGoal()}`);
  }
  Storage.recordLossStreak(false);
  Storage.recordLossStreak(true);
  Storage.recordLossStreak(true);
  g5.isPracticeMode = false;
  g5.isTestFlight = false;
  g5.gameMode = 'standard';
  g5.startGame(false);
  if (!g5._comebackBoostApplied || g5.player.maxHp < 125) {
    throw new Error(`Expected 2-loss streak to apply +25 Comeback Shield Boost, got maxHp=${g5.player.maxHp}`);
  }
  console.log('Thrill & Addiction Update checks passed');

  // Remove & Simplify Plan checks (No SUN/AU combat nameplates by default, single Drag-To-Steer cue, persistent skip, Pause legend gating)
  if (
    rendPolSrc.includes("fillText('OR JOYSTICK'") ||
    rendPolSrc.includes("fillText('DRAG BY HAND'") ||
    !rendPolSrc.includes("fillText('DRAG TO STEER'") ||
    !rendPolSrc.includes("else if (activeTab === 'controls')") ||
    !mainEntrySrc.includes('btnSkipTouchTutorial?.addEventListener')
  ) {
    throw new Error('Expected Remove & Simplify declutter rules across Renderer.js and main.js');
  }
  console.log('Remove & Simplify Plan checks passed');

  // UI/UX & Performance Improvement Plan checks (Lazy sprite load, sector prewarm, Restore Full Quality, color-blind bomb diamond)
  if (
    !rendPolSrc.includes('prewarmSectorSprites(') ||
    !rendPolSrc.includes("id: 'restore_auto_perf'") ||
    !swSrc.includes("hero-cyan.png?v=20261225-combat-art-01") ||
    swSrc.includes("boss-leviathan.png")
  ) {
    throw new Error('Expected lazy sprite loading, sector boss prewarming, Pause Restore Quality, and trimmed SW precache');
  }
  testRenderer.autoPerfReduced = true;
  g5.renderer.autoPerfReduced = true;
  g5.state = 'PAUSED';
  g5.pauseTab = 'audiovfx';
  g5.pauseAdvancedOpen = false;
  testRenderer.buttons = [];
  testRenderer._renderPausedOverlay(spyMenu46, g5);
  if (!testRenderer.buttons.some((b) => b.id === 'restore_auto_perf')) {
    throw new Error('Expected restore_auto_perf button in Pause Audio/VFX when autoPerfReduced is active');
  }
  testRenderer.autoPerfReduced = false;
  g5.renderer.autoPerfReduced = false;
  console.log('UI/UX & Performance Plan checks passed');
  // Verify Main Menu always renders version name string even when patch notes have been seen
  Storage.setSeenPatchNotesVersion('1.2.54');
  const titleVerTexts = [];
  const origFillTitleV = spyMenu46.fillText;
  spyMenu46.fillText = (txt, ...rest) => {
    titleVerTexts.push(String(txt));
    return origFillTitleV(txt, ...rest);
  };
  g5.state = 'TITLE';
  testRenderer.buttons = [];
  testRenderer._renderTitleOverlay(spyMenu46, g5);
  spyMenu46.fillText = origFillTitleV;
  if (!titleVerTexts.some((t) => t.includes('v1.2.54'))) {
    throw new Error(`Expected Title overlay to always show version name v1.2.54, got ${JSON.stringify(titleVerTexts.slice(-6))}`);
  }

  // v1.2.50 Thrill & Addiction Tier 2 acceptance tests
  // 1. Ship Mastery Lv.1-5 & Stat scaling
  const masteryInit = Storage.getShipMastery('void');
  if (masteryInit.level !== 1) {
    throw new Error(`Expected initial void mastery Lv.1, got ${masteryInit.level}`);
  }
  const masteryRes = Storage.recordShipMastery('void', 160, 2);
  if (masteryRes.level < 2 || !masteryRes.leveledUp) {
    throw new Error(`Expected 160 kills + 2 bosses to level Ship Mastery, got ${JSON.stringify(masteryRes)}`);
  }
  // 2. Hangar Synergy Set Bonus (Phantom Set = Void + afterimage dash / rail_lance / phase_blade)
  const phantomSet = Storage.getHangarSetBonus({ dash: 'afterimage', passives: ['phase_blade'] }, 'void');
  if (!phantomSet || phantomSet.id !== 'phantom_velocity') {
    throw new Error(`Expected Void + afterimage to trigger PHANTOM SET, got ${JSON.stringify(phantomSet)}`);
  }
  // 3. Day 3 / Day 7 Milestone Streak Crate (direct Storage test using local date key)
  const yDate = new Date(Date.now() - 86400000);
  const yesterday = `${yDate.getFullYear()}-${String(yDate.getMonth() + 1).padStart(2, '0')}-${String(yDate.getDate()).padStart(2, '0')}`;
  localStorage.setItem(Storage.DAILY_STREAK_KEY, JSON.stringify({ lastDate: yesterday, streak: 2 }));
  const day3 = Storage.claimDailyStreak();
  if (!day3.claimed || day3.streak !== 3 || day3.milestoneCrate !== 500 || day3.bonusScrap < 600) {
    throw new Error(`Expected Day 3 claim to award +500 milestone crate, got ${JSON.stringify(day3)}`);
  }
  // 4. Weekly Rank Bracket & Sector Speedrun PB
  if (Storage.getWeeklyRankBracket(30000).tier !== 'GOLD' || Storage.getWeeklyRankBracket(70000).tier !== 'APEX') {
    throw new Error('Expected Weekly Rank Bracket thresholds for GOLD (30k) and APEX (70k)');
  }
  const pbFirst = Storage.recordSectorTime(5, 42.3);
  const pbBetter = Storage.recordSectorTime(5, 36.8);
  const pbSlower = Storage.recordSectorTime(5, 40.0);
  if (!pbFirst.isNewPb || !pbBetter.isNewPb || pbSlower.isNewPb || Storage.getSectorPb(5) !== 36.8) {
    throw new Error(`Expected Sector Speedrun PB to keep fastest time 36.8, got ${Storage.getSectorPb(5)}`);
  }
  // 5. Heroic Campaign Modifier toggle & clear tracking
  Storage.setHeroicModifier('none');
  if (Storage.cycleHeroicModifier() !== 'glass_hull' || Storage.cycleHeroicModifier() !== 'hyper_swarm' || Storage.cycleHeroicModifier() !== 'none') {
    throw new Error('Expected Heroic modifier cycle none -> glass_hull -> hyper_swarm -> none');
  }
  Storage.recordHeroicClear(3);
  if (!Storage.getHeroicLevels().includes(3)) {
    throw new Error('Expected Heroic Campaign clear on level 3 to persist');
  }
  // 6. Cryo-Freeze Barrel slows Enemy.update() + Clutch Mode 1.5x Score + Mystery Crate jackpot
  const cryoFoe = new Enemy('scout', 200, 120, 4);
  cryoFoe.cryoTimer = 3.5;
  const baseY = cryoFoe.y;
  cryoFoe.update(0.1, 480, 800, 240, 600);
  if (cryoFoe.cryoTimer >= 3.5 || (cryoFoe.y - baseY) <= 0) {
    throw new Error('Expected cryoTimer to tick down and apply chill slowdown in Enemy.update');
  }
  g5.startGame(false);
  g5.state = 'PLAYING';
  g5.combo = 1;
  g5.score = 0;
  g5.player.isClutchActive = false;
  g5._awardPoints(100, 240, 300);
  const nonClutchDelta = g5.score;
  g5.combo = 1;
  g5.score = 0;
  g5.player.hp = Math.max(1, Math.floor(g5.player.maxHp * 0.2));
  g5.player.isClutchActive = true;
  g5._awardPoints(100, 240, 300);
  if (g5.score !== Math.round(nonClutchDelta * 1.5)) {
    throw new Error(`Expected Clutch Mode (<=30% HP) to apply 1.5x score multiplier (${Math.round(nonClutchDelta * 1.5)}), got ${g5.score}`);
  }
  g5.envHazards.push({ kind: 'cryo_barrel', x: 240, y: 200, vx: 0, vy: 0, radius: 21, hp: 10, maxHp: 10, warnTimer: 0 });
  const cryoTarget = new Enemy('heavy', 260, 200, 5);
  g5.enemies.push(cryoTarget);
  g5._damageCrystalMeteor(g5.envHazards.length - 1, 50);
  if ((cryoTarget.cryoTimer || 0) < 3.0) {
    throw new Error(`Expected cryo_barrel shatter to chill nearby enemies (cryoTimer >= 3.0), got ${cryoTarget.cryoTimer}`);
  }
  g5.spawnMysteryCrate(480, 800);
  if (!g5.mysteryCrate || !g5._damageMysteryCrate(999)) {
    throw new Error('Expected Mystery Salvage Crate to spawn and pop jackpot on defeat');
  }
  // 7. In-game click-to-buy ATOM (2000) & TSAR (3000) directly during PLAYING
  g5.startGame(false);
  g5.state = 'PLAYING';
  g5.player.nukeCount = 0;
  g5.player.tsarBombaCount = 0;
  g5.mushroomBlast = null;
  g5.nuclearMissile = null;
  g5.tsarBomba = null;
  resetScrapTo(6000);
  const liveBuyAtom = g5.tryInGameBuyBomb('atom');
  const liveBuyTsar = g5.tryInGameBuyBomb('tsar');
  if (!liveBuyAtom.ok || !liveBuyTsar.ok || g5.player.nukeCount !== 1 || g5.player.tsarBombaCount !== 1 || Storage.getScrap() !== 1000) {
    throw new Error(`Expected live in-game ATOM & TSAR click-to-buy to spend 5000 scrap and grant +1 each, got scrap=${Storage.getScrap()}`);
  }
  g5.player.nukeCount = 0;
  const shortAtom = g5.tryInGameBuyBomb('atom');
  if (shortAtom.ok || shortAtom.reason !== 'no_scrap' || Storage.getScrap() !== 1000 || g5.player.nukeCount !== 0) {
    throw new Error(`Expected insufficient scrap to block live ATOM buy cleanly, got ${JSON.stringify(shortAtom)}`);
  }
  console.log('v1.2.50 Thrill & Addiction Tier 2 checks passed');

  // v1.2.52 Honest Mobile Assessment Plan checks
  testRenderer.width = 390;
  testRenderer.height = 844;
  testRenderer.buttons = [];
  g5.state = 'TITLE';
  g5.titleSubscreen = null;
  testRenderer._renderTitleOverlay(spyMenu46, g5);
  const fullPortraitCta = testRenderer.buttons.find((b) => ['resume_suspended', 'start_campaign_level', 'quick_start_campaign', 'start'].includes(b.id));
  if (!fullPortraitCta || fullPortraitCta.w < 300 || fullPortraitCta.h < 50) {
    throw new Error(`Expected full-width primary mobile CTA (>=300x50), got ${JSON.stringify(fullPortraitCta)}`);
  }
  const portraitHeroSpan = testRenderer._getHeroVisualSpan('interceptor');
  if (portraitHeroSpan < 70) {
    throw new Error(`Expected boosted portrait hero span >= 70px on 390px phone, got ${portraitHeroSpan}`);
  }
  console.log('v1.2.52 Mobile Assessment Plan checks passed');

  // v1.2.53 Full Improvement Plan check: readable COMBO RESET feedback on high-combo expiry
  g5.startGame(false);
  g5.state = 'PLAYING';
  g5.combo = 5;
  g5.comboTimer = 0.01;
  g5.particles.clear();
  g5._fixedUpdate(0.05);
  if (g5.combo !== 1 || !g5.particles.popups.active.some((p) => String(p.text).includes('COMBO RESET'))) {
    throw new Error('Expected high combo decay (combo >= 3) to spawn COMBO RESET feedback');
  }
  console.log('v1.2.53 Full Improvement Plan checks passed');

  // v1.2.54 Mobile Optimization Guide checks (SpatialGrid >= 8 enemies, GameLoop frameMs/longFrames, lostpointercapture, steady combat DPR)
  g5.startGame(false);
  g5.state = 'PLAYING';
  g5.enemies = [];
  for (let gi = 0; gi < 10; gi++) {
    g5.enemies.push(new Enemy('scout', 100 + gi * 32, 160, 2));
  }
  const gpHit = g5.projectiles.acquire();
  Object.assign(gpHit, { x: g5.enemies[4].x, y: g5.enemies[4].y, vx: 0, vy: -500, damage: 999, life: 2, maxLife: 2, radius: 5, isPlayer: true, kind: 'bullet', pierce: 0 });
  g5._resolveCollisions();
  if (g5.enemies.length >= 10 || gpHit.life !== 0) {
    throw new Error(`Expected SpatialGrid broad-phase collision to hit target enemy inside >=8 enemy swarm, got len=${g5.enemies.length}`);
  }
  g5.loop._tick(g5.loop._lastTime + 70);
  if ((g5.loop.longFrames || 0) < 1 || !Number.isFinite(g5.loop.frameMs)) {
    throw new Error(`Expected GameLoop telemetry to track >50ms longFrames and frameMs, got ${g5.loop.longFrames} / ${g5.loop.frameMs}`);
  }
  if (!uxInputSrc.includes('lostpointercapture') || !uxMainJsSrc.includes('ResizeObserver')) {
    throw new Error('Expected lostpointercapture stick guard and ResizeObserver container reflow');
  }
  console.log('v1.2.54 Mobile Optimization Guide checks passed');

  console.log('Design System Audit (8pt Grid / 4-Role Type / 3-Tier Glass / Hierarchy) checks passed');
  console.log('Live UI/Options Audit P0-P2 fixes checks passed');

  console.log('Tactical Pause & System Settings reference design checks passed');
  console.log('Arcade-Polished Fixes acceptance tests passed');
}
