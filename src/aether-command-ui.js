/**
 * AETHER COMMAND UI
 * XSS-safe DOM overlay layer built cleanly with DOM APIs (zero innerHTML).
 * Connects cleanly to Game, InputManager, SoundEngine, and Storage progression.
 */

function el(tag, className = '', attrs = {}, text = null) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  for (const [k, v] of Object.entries(attrs)) {
    if (v === true) node.setAttribute(k, '');
    else if (v !== false && v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  if (text !== null && text !== undefined) node.textContent = String(text);
  return node;
}

function makeBtn(label, className, attrs = {}) {
  return el('button', className, { type: 'button', ...attrs }, label);
}

export class AetherCommandUI {
  constructor(host, callbacks = {}) {
    if (!host) throw new Error('AetherCommandUI requires a host element containing the game canvas.');
    this.host = host;
    this.callbacks = callbacks;
    this.level = 1;
    this.maxUnlockedLevel = Math.max(1, Number(callbacks.getMaxUnlockedLevel?.()) || 1);
    this.selectedUpgrade = 'power';
    this.toastTimer = null;

    this.root = el('div', '', { id: 'ac-ui' });
    this._buildDOM();
    if (!this.host.style.position) {
      this.host.style.position = 'relative';
    }
    this.host.appendChild(this.root);
    this.bind();

    const startScreen = callbacks.initialScreen !== undefined ? callbacks.initialScreen : null;
    this.showScreen(startScreen);
    this.updateHUD({});
  }

  _buildDOM() {
    // 1. Main Menu Screen
    const menuScreen = el('section', 'ac-screen', { 'data-screen': 'menu', hidden: true });
    const menuPanel = el('div', 'ac-panel ac-menu-layout');
    const menuCopy = el('div', 'ac-menu-copy');
    menuCopy.appendChild(el('div', 'ac-logo-mark', {}, 'SHIP OF THE GALAXY // SYSTEM ONLINE'));
    const h1 = el('h1');
    h1.append('ShipOfThe', document.createElement('br'));
    h1.appendChild(el('span', 'ac-title-accent', {}, 'Galaxy'));
    menuCopy.appendChild(h1);
    menuCopy.appendChild(el('p', 'ac-subtitle', {}, 'Defend • Drift • Conquer'));
    const menuActions = el('div', 'ac-menu-actions');
    menuActions.appendChild(makeBtn('▶  Start Campaign', 'ac-btn primary', { 'data-action': 'start', 'data-mode': 'campaign' }));
    menuActions.appendChild(makeBtn('∞  Endless', 'ac-btn', { 'data-action': 'start', 'data-mode': 'endless' }));
    menuActions.appendChild(makeBtn('✦  Boss Rush', 'ac-btn', { 'data-action': 'start', 'data-mode': 'boss_rush' }));
    menuActions.appendChild(makeBtn('▦  Select Level', 'ac-btn ghost', { 'data-action': 'screen', 'data-target': 'campaign' }));
    menuActions.appendChild(makeBtn('⚙  Settings', 'ac-btn ghost', { 'data-action': 'screen', 'data-target': 'settings' }));
    menuCopy.appendChild(menuActions);

    const menuArt = el('div', 'ac-menu-art');
    menuArt.appendChild(el('div', 'ac-ship'));
    menuArt.appendChild(el('div', 'ac-art-label', {}, 'INTERCEPTOR // FLIGHT READY'));
    menuPanel.append(menuCopy, menuArt);
    menuScreen.appendChild(menuPanel);

    // 2. Campaign Sector / Level Screen (real unlock progression)
    const campScreen = el('section', 'ac-screen', { 'data-screen': 'campaign', hidden: true });
    const campPanel = el('div', 'ac-panel');
    campPanel.appendChild(el('div', 'ac-kicker', {}, 'Mission archive / 01–50'));
    campPanel.appendChild(el('h2', '', {}, 'SELECT SECTOR'));
    campPanel.appendChild(el('p', 'ac-subtitle', {}, 'Choose your next deployment'));
    const sectorGrid = el('div', 'ac-grid');
    const sectorCards = [
      ['01 — OUTER FRONTIER', 'First contact. Learn enemy formations and survive the frontier.'],
      ['02–05 — RIFT TO MOON', 'Phantom snipers, heavy armor, mine corridors, and carrier wings.'],
      ['06–10 — AETHER CORE', 'Phase distortions, bio-repair fleets, and final Citadel assault.'],
    ];
    for (const [title, desc] of sectorCards) {
      const tile = el('div', 'ac-tile');
      tile.appendChild(el('strong', '', {}, title));
      tile.appendChild(el('small', '', {}, desc));
      sectorGrid.appendChild(tile);
    }
    campPanel.appendChild(sectorGrid);
    const levelGrid = el('div', 'ac-level', { 'data-level-grid': '' });
    campPanel.appendChild(levelGrid);
    const campActions = el('div', 'ac-actions');
    campActions.appendChild(makeBtn('Back', 'ac-btn ghost', { 'data-action': 'screen', 'data-target': 'menu' }));
    const deployBtn = el('button', 'ac-btn primary', { type: 'button', 'data-action': 'start', 'data-mode': 'campaign' });
    deployBtn.append('Deploy Level ', el('span', '', { 'data-level-label': '' }, '01'));
    campActions.appendChild(deployBtn);
    campPanel.appendChild(campActions);
    campScreen.appendChild(campPanel);

    // 3. Settings Screen
    const settingsScreen = el('section', 'ac-screen', { 'data-screen': 'settings', hidden: true });
    const settingsPanel = el('div', 'ac-panel');
    settingsPanel.appendChild(el('div', 'ac-kicker', {}, 'System configuration'));
    settingsPanel.appendChild(el('h2', '', {}, 'SETTINGS'));
    const settingsList = [
      ['Music', 'music', true],
      ['Sound effects', 'sfx', true],
      ['Screen shake', 'screenShake', true],
      ['Auto fire', 'autoFire', true],
    ];
    for (const [labelText, settingKey, checkedDefault] of settingsList) {
      const row = el('div', 'ac-setting');
      row.appendChild(el('span', '', {}, labelText));
      const inp = el('input', '', { type: 'checkbox', 'data-setting': settingKey });
      inp.checked = Boolean(checkedDefault);
      row.appendChild(inp);
      settingsPanel.appendChild(row);
    }
    const settingsActions = el('div', 'ac-actions');
    settingsActions.appendChild(makeBtn('Done', 'ac-btn primary', { 'data-action': 'screen', 'data-target': 'menu' }));
    settingsPanel.appendChild(settingsActions);
    settingsScreen.appendChild(settingsPanel);

    // 4. Pause Screen
    const pauseScreen = el('section', 'ac-screen', { 'data-screen': 'pause', hidden: true });
    const pausePanel = el('div', 'ac-panel ac-panel-compact');
    pausePanel.appendChild(el('div', 'ac-kicker', {}, 'Flight suspended'));
    pausePanel.appendChild(el('h2', '', {}, 'PAUSED'));
    pausePanel.appendChild(el('p', 'ac-subtitle', {}, 'Your mission is on hold'));
    const pauseActions = el('div', 'ac-menu-actions ac-center');
    pauseActions.appendChild(makeBtn('▶  Resume', 'ac-btn primary', { 'data-action': 'resume' }));
    pauseActions.appendChild(makeBtn('⚙  Settings', 'ac-btn', { 'data-action': 'screen', 'data-target': 'settings' }));
    pauseActions.appendChild(makeBtn('↻  Restart', 'ac-btn danger', { 'data-action': 'restart' }));
    pauseActions.appendChild(makeBtn('⌂  Main Menu', 'ac-btn ghost', { 'data-action': 'main-menu' }));
    pausePanel.appendChild(pauseActions);
    pauseScreen.appendChild(pausePanel);

    // 5. Upgrade Choice Screen
    const upgradeScreen = el('section', 'ac-screen', { 'data-screen': 'upgrade', hidden: true });
    const upgradePanel = el('div', 'ac-panel');
    upgradePanel.appendChild(el('div', 'ac-kicker', {}, 'Combat adaptation'));
    upgradePanel.appendChild(el('h2', '', {}, 'CHOOSE YOUR UPGRADE'));
    const upgradesGrid = el('div', 'ac-upgrades');
    const upgrades = [
      ['power', '✦ POWER SHOT', '+20% Damage', 'Increase primary weapon output.', 'true'],
      ['shield', '⬡ SHIELD BOOST', '+25% Shield', 'Improve survivability.', 'false'],
      ['rapid', '» RAPID FIRE', '+15% Fire Rate', 'Shorten weapon intervals.', 'false'],
    ];
    for (const [id, title, bonus, desc, pressed] of upgrades) {
      const btn = el('button', 'ac-upgrade', { type: 'button', 'data-upgrade': id, 'aria-pressed': pressed });
      btn.appendChild(el('span', '', {}, title));
      btn.appendChild(el('b', '', {}, bonus));
      btn.appendChild(el('p', 'ac-subtitle', {}, desc));
      upgradesGrid.appendChild(btn);
    }
    upgradePanel.appendChild(upgradesGrid);
    const upgradeActions = el('div', 'ac-actions');
    upgradeActions.appendChild(makeBtn('Confirm Upgrade', 'ac-btn primary', { 'data-action': 'confirm-upgrade' }));
    upgradePanel.appendChild(upgradeActions);
    upgradeScreen.appendChild(upgradePanel);

    // 6. Results Screen
    const resultsScreen = el('section', 'ac-screen', { 'data-screen': 'results', hidden: true });
    const resultsPanel = el('div', 'ac-panel ac-panel-results');
    resultsPanel.appendChild(el('div', 'ac-kicker', { 'data-result-kicker': '' }, 'Mission complete'));
    resultsPanel.appendChild(el('h2', '', { 'data-result-title': '' }, 'VICTORY'));
    resultsPanel.appendChild(el('p', 'ac-subtitle', { 'data-result-subtitle': '' }, 'Sector secured'));
    const resGrid = el('div', 'ac-grid');
    for (const [attr, label] of [
      ['data-result-score', 'Score'],
      ['data-result-wave', 'Wave reached'],
      ['data-result-reward', 'Credits earned'],
    ]) {
      const tile = el('div', 'ac-tile');
      tile.appendChild(el('strong', '', { [attr]: '' }, attr === 'data-result-wave' ? '1' : '0'));
      tile.appendChild(el('small', '', {}, label));
      resGrid.appendChild(tile);
    }
    resultsPanel.appendChild(resGrid);
    const resActions = el('div', 'ac-actions ac-center');
    resActions.appendChild(makeBtn('↻ Retry', 'ac-btn primary', { 'data-action': 'restart' }));
    resActions.appendChild(makeBtn('⌂ Main Menu', 'ac-btn ghost', { 'data-action': 'main-menu' }));
    resultsPanel.appendChild(resActions);
    resultsScreen.appendChild(resultsPanel);

    // 7. HUD Overlay + Boss Bar + Mobile Quick Triggers + Toast
    const hud = el('div', 'ac-hud', { 'data-hud': '', hidden: true });
    const hudLeft = el('div', 'ac-hud-card');
    hudLeft.appendChild(el('div', 'ac-hud-label', {}, 'Hull integrity'));
    const hpVal = el('div', 'ac-hud-value');
    hpVal.append(el('span', '', { 'data-hp-text': '' }, '100'), '%');
    hudLeft.appendChild(hpVal);
    const bars = el('div', 'ac-bars');
    const hpBar = el('div', 'ac-bar');
    hpBar.appendChild(el('i', '', { 'data-hp-bar': '' }));
    const shBar = el('div', 'ac-bar shield');
    shBar.appendChild(el('i', '', { 'data-shield-bar': '' }));
    bars.append(hpBar, shBar);
    hudLeft.appendChild(bars);
    hudLeft.appendChild(el('div', 'ac-hud-label ac-mt', {}, 'Shield'));

    const hudCenter = el('div', 'ac-hud-card ac-center-card');
    hudCenter.appendChild(el('div', 'ac-hud-label', {}, 'Wave'));
    const wVal = el('div', 'ac-hud-value');
    wVal.appendChild(el('span', '', { 'data-wave': '' }, '1'));
    hudCenter.appendChild(wVal);
    const scLabel = el('div', 'ac-hud-label ac-mt');
    scLabel.append('Score ', el('b', '', { 'data-score': '' }, '0'));
    hudCenter.appendChild(scLabel);

    const hudRight = el('div', 'ac-hud-right');
    hudRight.appendChild(makeBtn('Ⅱ', 'ac-pause-hud', { 'data-action': 'pause', 'aria-label': 'Pause game' }));
    const hiCard = el('div', 'ac-hud-card');
    hiCard.appendChild(el('div', 'ac-hud-label', {}, 'High score'));
    hiCard.appendChild(el('div', 'ac-hud-value', { 'data-high-score': '' }, '0'));
    hudRight.appendChild(hiCard);
    hud.append(hudLeft, hudCenter, hudRight);

    const bossBox = el('div', 'ac-boss', { 'data-boss': '', hidden: true });
    const bossLabel = el('div', 'ac-hud-label');
    bossLabel.append('Hostile signature // ', el('b', '', { 'data-boss-name': '' }, 'UNKNOWN'));
    const bossBar = el('div', 'ac-bar');
    bossBar.appendChild(el('i', '', { 'data-boss-bar': '' }));
    bossBox.append(bossLabel, bossBar);

    const mobileActs = el('div', 'ac-mobile-actions', { 'data-mobile': '', hidden: true });
    mobileActs.appendChild(makeBtn('FIRE', '', { 'data-mobile-action': 'fire' }));
    mobileActs.appendChild(makeBtn('ATOM', '', { 'data-mobile-action': 'atom' }));
    mobileActs.appendChild(makeBtn('DASH', '', { 'data-mobile-action': 'dash' }));

    const toast = el('div', 'ac-toast', { 'data-toast': '', 'aria-live': 'polite' });

    this.root.replaceChildren(
      menuScreen,
      campScreen,
      settingsScreen,
      pauseScreen,
      upgradeScreen,
      resultsScreen,
      hud,
      bossBox,
      mobileActs,
      toast
    );
  }

  bind() {
    this.root.addEventListener('click', (e) => {
      const actionEl = e.target.closest?.('[data-action]');
      const upgradeEl = e.target.closest?.('[data-upgrade]');
      const mobileEl = e.target.closest?.('[data-mobile-action]');
      if (upgradeEl) {
        this.selectedUpgrade = upgradeEl.dataset.upgrade;
        this.root.querySelectorAll('[data-upgrade]').forEach((item) => {
          item.setAttribute('aria-pressed', String(item === upgradeEl));
        });
      }
      if (mobileEl) {
        this.emit('onMobileAction', mobileEl.dataset.mobileAction);
      }
      if (!actionEl) return;
      const action = actionEl.dataset.action;
      if (action === 'screen') {
        if (actionEl.dataset.target === 'campaign') {
          this.syncUnlockedLevels(this.callbacks.getMaxUnlockedLevel?.() ?? this.maxUnlockedLevel);
        }
        this.showScreen(actionEl.dataset.target);
      }
      if (action === 'start') {
        const mode = actionEl.dataset.mode || 'campaign';
        this.emit('onStart', { mode, level: this.level });
        this.showScreen(null);
        this.setGameplayVisible(true);
      }
      if (action === 'pause') {
        this.emit('onPause');
        this.showScreen('pause');
      }
      if (action === 'resume') {
        this.emit('onResume');
        this.showScreen(null);
        this.setGameplayVisible(true);
      }
      if (action === 'restart') {
        this.emit('onRestart');
        this.showScreen(null);
        this.setGameplayVisible(true);
      }
      if (action === 'main-menu') {
        this.emit('onMainMenu');
        this.showScreen('menu');
      }
      if (action === 'confirm-upgrade') {
        this.emit('onUpgradeSelected', this.selectedUpgrade);
        this.showScreen(null);
      }
    });

    this.root.addEventListener('change', (e) => {
      const settingEl = e.target.closest?.('[data-setting]');
      if (settingEl) {
        this.emit('onSettingChange', settingEl.dataset.setting, settingEl.checked);
      }
    });

    this.renderLevels(this.maxUnlockedLevel);
  }

  emit(name, ...args) {
    if (typeof this.callbacks[name] === 'function') this.callbacks[name](...args);
    if (typeof CustomEvent === 'function') {
      this.root.dispatchEvent(new CustomEvent(`aether:${name}`, { detail: args }));
    }
  }

  syncUnlockedLevels(maxUnlocked = 1) {
    this.maxUnlockedLevel = Math.max(1, Math.min(50, Number(maxUnlocked) || 1));
    this.renderLevels(this.maxUnlockedLevel);
  }

  showScreen(name) {
    this.root.querySelectorAll('[data-screen]').forEach((item) => {
      item.hidden = item.dataset.screen !== name;
    });
    const inGame = name === null && Boolean(this._hudEnabled);
    this.root.querySelector('[data-hud]').hidden = !inGame;
    this.root.querySelector('[data-mobile]').hidden = !inGame;
    if (name !== null) this.root.querySelector('[data-boss]').hidden = true;
  }

  setGameplayVisible(visible) {
    this._hudEnabled = Boolean(visible);
    this.root.querySelector('[data-hud]').hidden = !this._hudEnabled;
    this.root.querySelector('[data-mobile]').hidden = !this._hudEnabled;
    if (this._hudEnabled) {
      this.root.querySelectorAll('[data-screen]').forEach((item) => {
        item.hidden = true;
      });
    }
  }

  renderLevels(maxUnlocked = this.maxUnlockedLevel) {
    const grid = this.root.querySelector('[data-level-grid]');
    if (!grid) return;
    const unlockedLimit = Math.max(1, Math.min(50, Number(maxUnlocked) || 1));
    const buttons = [];
    for (let i = 1; i <= 50; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = i === this.level ? 'current' : '';
      b.disabled = i > unlockedLimit;
      b.appendChild(el('b', '', {}, String(i).padStart(2, '0')));
      b.appendChild(el('small', '', {}, i % 5 === 0 ? 'BOSS' : 'LEVEL'));
      b.addEventListener('click', () => {
        this.level = i;
        const lbl = this.root.querySelector('[data-level-label]');
        if (lbl) lbl.textContent = String(i).padStart(2, '0');
        grid.querySelectorAll('button').forEach((item, idx) => item.classList.toggle('current', idx + 1 === i));
      });
      buttons.push(b);
    }
    grid.replaceChildren(...buttons);
  }

  updateHUD(data = {}) {
    const setText = (selector, value) => {
      if (value !== undefined && value !== null) {
        const node = this.root.querySelector(selector);
        if (node) node.textContent = value;
      }
    };
    const setBar = (selector, value) => {
      if (value !== undefined && value !== null) {
        const node = this.root.querySelector(selector);
        if (node) node.style.width = `${Math.max(0, Math.min(100, Number(value)))}%`;
      }
    };
    setText('[data-hp-text]', data.hp);
    setBar('[data-hp-bar]', data.hp);
    setBar('[data-shield-bar]', data.shield);
    setText('[data-wave]', data.wave);
    if (data.score !== undefined && data.score !== null) {
      setText('[data-score]', Number(data.score).toLocaleString('en-IN'));
    }
    if (data.highScore !== undefined && data.highScore !== null) {
      setText('[data-high-score]', Number(data.highScore).toLocaleString('en-IN'));
    }
  }

  updateBoss({ name = 'HOSTILE', hp = 100, visible = true } = {}) {
    const boss = this.root.querySelector('[data-boss]');
    if (!boss) return;
    boss.hidden = !visible;
    const n = this.root.querySelector('[data-boss-name]');
    const b = this.root.querySelector('[data-boss-bar]');
    if (n) n.textContent = name;
    if (b) b.style.width = `${Math.max(0, Math.min(100, hp))}%`;
  }

  showResults({ victory = true, score = 0, wave = 1, reward = 0 } = {}) {
    const setT = (sel, txt) => {
      const node = this.root.querySelector(sel);
      if (node) node.textContent = txt;
    };
    setT('[data-result-kicker]', victory ? 'Mission complete' : 'Signal lost');
    setT('[data-result-title]', victory ? 'VICTORY' : 'GAME OVER');
    setT('[data-result-subtitle]', victory ? 'Sector secured' : 'Your ship was destroyed');
    setT('[data-result-score]', Number(score).toLocaleString('en-IN'));
    setT('[data-result-wave]', String(wave));
    setT('[data-result-reward]', Number(reward).toLocaleString('en-IN'));
    this.showScreen('results');
  }

  showUpgrade() {
    this.showScreen('upgrade');
  }

  notify(message, duration = 1800) {
    const toast = this.root.querySelector('[data-toast]');
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => toast.classList.remove('visible'), duration);
  }

  destroy() {
    clearTimeout(this.toastTimer);
    this.root.remove();
  }
}
