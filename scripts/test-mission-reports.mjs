import { createVmLoader, installTestBrowserGlobals } from './_vm-loader.mjs';
import assert from 'node:assert/strict';
const map = installTestBrowserGlobals();
const load = createVmLoader();
const { Storage } = (await load('src/engine/Storage.js')).namespace;
map.clear();
assert.equal(Storage.recordMissionReport({level: 0}), null);
const report = Storage.recordMissionReport({level: 3, score: 450, stars: 2, credits: 100, kills: 8, firstClear: true, unlocks: ['weapon:test']});
assert.equal(report.nextLevel, 4);
assert.equal(Storage.getCampaignProgress().lastMissionReport.score, 450);
assert.equal(Storage.getScrap(), 0, 'report must not award credits again');
const code = Storage.exportSaveData();
map.clear();
assert.equal(Storage.importSaveData(code).ok, true);
assert.equal(Storage.getCampaignProgress().lastMissionReport.stars, 2);

// Verify World Map +10 Practice Window & Practice Mode (no persistent progression/credits)
globalThis.window = globalThis.window || { innerWidth: 960, innerHeight: 640, devicePixelRatio: 1, addEventListener: () => {} };
const { Game } = (await load('src/engine/Game.js')).namespace;
const { Renderer } = (await load('src/render/Renderer.js')).namespace;
map.clear();
Storage.markLevelCompleted(1, 1, 2); // highestUnlockedLevel is now 2
Storage.setSelectedLevel(2);
const ctxBase = {
  measureText: (t) => ({ width: String(t).length * 7 }),
  createLinearGradient: () => ({ addColorStop: () => {} }),
  createRadialGradient: () => ({ addColorStop: () => {} }),
};
const fakeCtx = new Proxy(ctxBase, { get: (t, k) => (k in t ? t[k] : () => {}) });
const fakeCanvas = { width: 960, height: 640, style: {}, getContext: () => fakeCtx };
const noopProxy = new Proxy({}, { get: () => () => {} });
const g = new Game({ renderer: new Renderer(fakeCanvas), input: noopProxy, sound: noopProxy });
// Selecting level 12 (2 + 10) is allowed in Practice Window, level 13 is blocked
g.campaignPracticeLevel = 1;
g.state = 'TITLE';
g.titleSubscreen = 'campaign';
const drawnMapTexts = [];
const spyCtxMap = new Proxy({ ...ctxBase, fillText: (t) => drawnMapTexts.push(String(t)) }, {
  get: (t, k) => (k in t ? t[k] : () => {}),
});
g.renderer._renderCampaignSubscreen(spyCtxMap, g);
assert.equal(drawnMapTexts.some((t) => t.startsWith('PRACTICE L')), true, 'World Map must show PRACTICE action instead of LAUNCH');
assert.equal(drawnMapTexts.includes('PRACTICE'), true, 'Levels within +10 of reached must show PRACTICE');
assert.equal(drawnMapTexts.includes('🔒 LOCKED'), false, 'Levels 1..10 in World 1 must all be within +10 of L2');
g.campaignWorldView = 2;
drawnMapTexts.length = 0;
g.renderer._renderCampaignSubscreen(spyCtxMap, g);
assert.equal(drawnMapTexts.includes('PRACTICE'), true, 'L11-L12 in World 2 must be PRACTICE-unlocked when reached=L2');
assert.equal(drawnMapTexts.includes('🔒 LOCKED'), true, 'L13+ in World 2 must remain LOCKED when reached=L2');
g.startGame(false, false, false, { useCampaignLevel: true, practiceMode: true, campaignLevelOverride: 12 });
assert.equal(g.isPracticeMode, true);
assert.equal(g.waveManager.wave, 12);
g.score = 5000;
assert.equal(g._settleRunPoints(), 0, 'Practice Mode must not grant persistent Scrap');
g.returnToTitle();
assert.equal(g.isPracticeMode, false);
assert.equal(Storage.getCampaignProgress().highestUnlockedLevel, 2, 'Practice Mode must not advance campaign unlock');
assert.equal(g.campaignLevel, 2, 'Returning from practice must restore real campaign selectedLevel');
console.log('TEST PASSED: mission report persistence, +10 World Map practice window & backup');
