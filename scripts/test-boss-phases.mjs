import { createVmLoader, installTestBrowserGlobals } from './_vm-loader.mjs';

installTestBrowserGlobals();
const loadMod = createVmLoader();

const { BOSS_LIST } = (await loadMod('src/data/bossConfigs.js')).namespace;
const { Boss } = (await loadMod('src/entities/Boss.js')).namespace;

if (BOSS_LIST.length !== 10) {
  throw new Error(`Expected exactly 10 campaign boss specs, got ${BOSS_LIST.length}`);
}

for (const cfg of BOSS_LIST) {
  const b = new Boss(1000, cfg.level, null, { bossConfig: cfg });
  b.entering = false;
  for (const s of b.shieldNodes) s.alive = false;
  if (b.name !== cfg.name || b.phase !== 1) {
    throw new Error(`Boss "${cfg.id}" failed initialization`);
  }

  // Phase 2 at 65% HP
  b.hp = b.maxHp * 0.65;
  b.damageCore(1);
  if (b.phase !== 2) {
    throw new Error(`Boss "${cfg.id}" failed Phase 2 threshold at <70% HP, got phase=${b.phase}`);
  }

  // Phase 3 at 35% HP
  b.hp = b.maxHp * 0.35;
  b.damageCore(1);
  if (b.phase !== 3) {
    throw new Error(`Boss "${cfg.id}" failed Phase 3 threshold at <=40% HP, got phase=${b.phase}`);
  }

  // Phase 4 Enraged below 15% HP
  b.hp = b.maxHp * 0.12;
  b.damageCore(1);
  if (b.phase !== 4) {
    throw new Error(`Boss "${cfg.id}" failed Phase 4 Enraged threshold at <15% HP, got phase=${b.phase}`);
  }
}

console.log('TEST PASSED: boss-phases (all 10 bosses x 4 phases)');
