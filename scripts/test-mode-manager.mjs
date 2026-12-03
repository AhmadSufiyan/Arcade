import { createVmLoader, installTestBrowserGlobals } from './_vm-loader.mjs';

installTestBrowserGlobals();
const loadMod = createVmLoader();

const { ModeManager } = (await loadMod('src/engine/ModeManager.js')).namespace;
const { WaveManager } = (await loadMod('src/engine/WaveManager.js')).namespace;

const mm = new ModeManager();
const modes = ModeManager.listModes().map((m) => m.id);
for (const id of ['campaign', 'endless', 'boss_rush', 'daily']) {
  if (!modes.includes(id)) throw new Error(`Missing required game mode: ${id}`);
}

// Verify Daily Challenge deterministic fixed seed
mm.setMode('daily', '2026-12-03');
const seqA = [mm.nextRandom(), mm.nextRandom(), mm.nextRandom()];
mm.setMode('daily', '2026-12-03');
const seqB = [mm.nextRandom(), mm.nextRandom(), mm.nextRandom()];
if (seqA.some((v, i) => v !== seqB[i]) || mm.isAdaptiveAllowed()) {
  throw new Error('Expected Daily Challenge mode to be fixed-seed deterministic and non-adaptive');
}

// Verify shared WaveManager lifecycle across all 4 modes
const wm = new WaveManager();
for (const id of ['campaign', 'endless', 'boss_rush', 'daily']) {
  wm.setRunConfig('normal', id, '2026-12-03');
  wm.startWave(id === 'campaign' ? 5 : 1);
  if (wm._spawnQueue.length === 0) {
    throw new Error(`Expected mode "${id}" to produce valid wave spawn queue`);
  }
}

console.log('TEST PASSED: mode-manager (campaign, endless, boss_rush, daily)');
