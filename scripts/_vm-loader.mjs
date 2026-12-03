import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

export function installTestBrowserGlobals() {
  const map = new Map();
  globalThis.localStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear(),
  };
  return map;
}

export function createVmLoader() {
  const mods = new Map();
  const links = new Map();
  async function loadMod(filePath) {
    const abs = path.resolve(filePath);
    if (mods.has(abs)) return mods.get(abs);
    if (links.has(abs)) return links.get(abs);
    const linkPromise = (async () => {
      const mod = new vm.SourceTextModule(fs.readFileSync(abs, 'utf8'), { identifier: abs });
      await mod.link(async (spec, ref) => loadMod(path.resolve(path.dirname(ref.identifier), spec)));
      mods.set(abs, mod);
      return mod;
    })();
    links.set(abs, linkPromise);
    const mod = await linkPromise;
    if (mod.status === 'linked') {
      await mod.evaluate();
    }
    return mod;
  }
  return loadMod;
}
