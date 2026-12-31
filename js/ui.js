// Star Wars: Rogue Raptor — UI Controller: Title Screen, Rebel Hangar, Starfighter Bay,
// 4-Act Mission Map, Weapon & Defense Store, In-Game HUD, Debrief & Settings

import {
  SECTORS,
  SECTOR_BY_ID,
  HERO_SHIPS,
  HERO_BY_ID,
  SHOP_ITEMS,
  ITEM_BY_ID,
  ENEMY_TYPES,
  DIFFICULTIES,
  WEAPON_TIER_LABELS,
  getWeaponUpgradeCost,
} from './data.js?v=8';

export class GameUI {
  constructor(sprites, audio, actions) {
    this.sprites = sprites;
    this.audio = audio;
    this.actions = actions;

    this.activeTab = 'missions';
    this.selectedSector = 'act1';
    this.selectedWave = 1;
    this.bannerTimeout = null;
    this.displayedCash = 15000;
    this.targetCash = 15000;
    this.lastProfile = null;
    this.bayAnimTime = 0;
    this.dustMotes = Array.from({ length: 14 }, (_, i) => ({
      x: (i * 37) % 216,
      y: (i * 53) % 162,
      vx: 5 + (i % 4) * 3,
      vy: 2 + (i % 3) * 2,
      r: 1 + (i % 2) * 0.8,
    }));

    this._cacheDom();
    this._bindEvents();
    this._renderTitleShip();
    this._startAmbientUiLoop();
  }

  _startAmbientUiLoop() {
    let last = performance.now();
    const tick = (now) => {
      requestAnimationFrame(tick);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      this.bayAnimTime += dt;

      for (const m of this.dustMotes) {
        m.x = (m.x + m.vx * dt) % 216;
        m.y = (m.y + m.vy * dt) % 162;
      }

      if (!this.el.screenTitle.classList.contains('hidden')) {
        this._renderTitleShip(this.bayAnimTime);
      } else if (!this.el.screenHangar.classList.contains('hidden') && this.lastProfile) {
        this._renderHangarShip(this.lastProfile, this.bayAnimTime);
      }

      if (!this.el.hud.classList.contains('hidden') && this.displayedCash !== this.targetCash) {
        const diff = this.targetCash - this.displayedCash;
        const step = Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) * Math.min(1, dt * 11)));
        this.displayedCash += step;
        if (Math.sign(this.targetCash - this.displayedCash) !== Math.sign(diff)) {
          this.displayedCash = this.targetCash;
        }
        this.el.hudCash.textContent = `${String(Math.max(0, Math.round(this.displayedCash))).padStart(8, '0')} CR`;
      }
    };
    requestAnimationFrame(tick);
  }

  _cacheDom() {
    this.el = {
      hud: document.getElementById('hud'),
      hullFill: document.getElementById('hud-hull-fill'),
      hullVal: document.getElementById('hud-hull-val'),
      critLed: document.getElementById('hud-crit-led'),
      shieldPips: document.getElementById('hud-shield-pips'),
      hudCash: document.getElementById('hud-cash'),
      hudCombo: document.getElementById('hud-combo'),
      hudWave: document.getElementById('hud-wave'),
      bossHud: document.getElementById('boss-hud'),
      bossName: document.getElementById('boss-name'),
      bossPct: document.getElementById('boss-pct'),
      bossFill: document.getElementById('boss-bar-fill'),
      trenchHud: document.getElementById('trench-hud'),
      trenchDist: document.getElementById('trench-dist'),
      comlinkBox: document.getElementById('comlink-box'),
      comlinkSpeaker: document.getElementById('comlink-speaker'),
      comlinkCallsign: document.getElementById('comlink-callsign'),
      comlinkLine: document.getElementById('comlink-line'),
      banner: document.getElementById('center-banner'),
      bannerSub: document.getElementById('banner-sub'),
      bannerMain: document.getElementById('banner-main'),
      bannerHint: document.getElementById('banner-hint'),
      btnCycleWeapon: document.getElementById('btn-cycle-weapon'),
      hudWeaponIcon: document.getElementById('hud-weapon-icon'),
      hudWeaponName: document.getElementById('hud-weapon-name'),
      btnMegaBomb: document.getElementById('btn-mega-bomb'),
      hudBombIcon: document.getElementById('hud-bomb-icon'),
      hudBombCount: document.getElementById('hud-bomb-count'),
      btnShipAbility: document.getElementById('btn-ship-ability'),
      hudAbilityName: document.getElementById('hud-ability-name'),
      btnBarrelRoll: document.getElementById('btn-barrel-roll'),
      hudRollVal: document.getElementById('hud-roll-val'),
      hudShdCharge: document.getElementById('hud-shd-charge'),
      btnModeSurvival: document.getElementById('btn-mode-survival'),
      btnModeBossRush: document.getElementById('btn-mode-bossrush'),
      btnMute: document.getElementById('btn-mute'),
      btnPause: document.getElementById('btn-pause'),

      screenTitle: document.getElementById('screen-title'),
      titleShipCanvas: document.getElementById('title-ship-preview'),
      btnContinue: document.getElementById('btn-continue'),
      btnNewGame: document.getElementById('btn-new-game'),
      btnHowTo: document.getElementById('btn-how-to'),

      screenHangar: document.getElementById('screen-hangar'),
      hangarRank: document.getElementById('hangar-rank'),
      hangarCash: document.getElementById('hangar-cash'),
      hangarShipCanvas: document.getElementById('hangar-ship-canvas'),
      hangarHull: document.getElementById('hangar-hull'),
      hangarShields: document.getElementById('hangar-shields'),
      hangarBombs: document.getElementById('hangar-bombs'),
      hangarShipName: document.getElementById('hangar-ship-name'),
      tabMissions: document.getElementById('tab-missions'),
      tabShips: document.getElementById('tab-ships'),
      tabShop: document.getElementById('tab-shop'),
      sectorDesc: document.getElementById('sector-desc'),
      waveGrid: document.getElementById('wave-grid'),
      waveDetail: document.getElementById('wave-detail'),
      shipsList: document.getElementById('ships-list'),
      shopHint: document.getElementById('shop-hint'),
      shopList: document.getElementById('shop-list'),
      btnLaunchWave: document.getElementById('btn-launch-wave'),
      btnHangarSettings: document.getElementById('btn-hangar-settings'),

      screenDebrief: document.getElementById('screen-debrief'),
      debriefKicker: document.getElementById('debrief-kicker'),
      debriefTitle: document.getElementById('debrief-title'),
      debriefStats: document.getElementById('debrief-stats'),
      btnDebriefHangar: document.getElementById('btn-debrief-hangar'),
      btnDebriefNext: document.getElementById('btn-debrief-next'),

      screenPause: document.getElementById('screen-pause'),
      optSensitivity: document.getElementById('opt-sensitivity'),
      btnResume: document.getElementById('btn-resume'),
      btnAbort: document.getElementById('btn-abort'),
      btnResetSave: document.getElementById('btn-reset-save'),

      screenHowTo: document.getElementById('screen-howto'),
      btnCloseHowTo: document.getElementById('btn-close-howto'),
    };
  }

  _bindEvents() {
    document.querySelectorAll('#difficulty-picker .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playUiClick();
        this.actions.setDifficulty(btn.dataset.diff);
      });
    });

    this.el.btnContinue.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.actions.openHangar();
    });

    this.el.btnNewGame.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.actions.startNewOrOpenHangar();
    });

    this.el.btnHowTo.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.el.screenHowTo.classList.remove('hidden');
    });

    this.el.btnCloseHowTo.addEventListener('click', () => {
      this.audio.playUiClick();
      this.el.screenHowTo.classList.add('hidden');
    });

    document.querySelectorAll('.hangar-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playUiClick();
        this.activeTab = btn.dataset.tab;
        document.querySelectorAll('.hangar-tabs .tab-btn').forEach((b) =>
          b.classList.toggle('active', b === btn)
        );
        this.actions.refreshHangar();
      });
    });

    document.querySelectorAll('#sector-selector .sector-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playUiClick();
        this.selectedSector = btn.dataset.sector;
        this.actions.onSectorSelected(this.selectedSector);
      });
    });

    this.el.btnLaunchWave.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.actions.launchWave(this.selectedSector, this.selectedWave);
    });

    this.el.btnHangarSettings.addEventListener('click', () => {
      this.audio.playUiClick();
      this.actions.openSettings(false);
    });

    this.el.btnCycleWeapon.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlock();
      this.actions.cycleSecondaryWeapon();
    });

    this.el.btnMegaBomb.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlock();
      this.actions.triggerMegaBomb();
    });

    document.querySelectorAll('.power-btn').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        this.audio.unlock();
        this.actions.setPowerMode?.(btn.dataset.pwr);
      });
    });

    this.el.btnShipAbility?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlock();
      this.actions.triggerShipAbility?.();
    });

    this.el.btnBarrelRoll?.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlock();
      this.actions.triggerBarrelRoll?.();
    });

    this.el.btnModeSurvival?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.actions.launchSpecialMode?.('survival');
    });

    this.el.btnModeBossRush?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.actions.launchSpecialMode?.('boss_rush');
    });

    this.el.btnPause.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.actions.openSettings(true);
    });

    this.el.btnMute.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.audio.unlock();
      this.actions.toggleMuteQuick();
    });

    this.el.btnDebriefHangar.addEventListener('click', () => {
      this.audio.playUiClick();
      this.actions.openHangar();
    });

    this.el.btnDebriefNext.addEventListener('click', () => {
      this.audio.playUiClick();
      this.actions.launchNextWave();
    });

    document.querySelectorAll('[data-ctrl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playUiClick();
        this.actions.setControlMode(btn.dataset.ctrl);
      });
    });

    document.querySelectorAll('[data-audio]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.actions.setAudioMode(btn.dataset.audio);
      });
    });

    document.querySelectorAll('[data-pause-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.playUiClick();
        this.actions.setDifficulty(btn.dataset.pauseDiff);
      });
    });

    this.el.optSensitivity.addEventListener('input', () => {
      this.actions.setSensitivity(parseFloat(this.el.optSensitivity.value));
    });

    this.el.btnResume.addEventListener('click', () => {
      this.audio.playUiClick();
      this.actions.closeSettings();
    });

    this.el.btnAbort.addEventListener('click', () => {
      this.audio.playUiClick();
      this.actions.abortToHangar();
    });

    this.el.btnResetSave.addEventListener('click', () => {
      if (confirm('Reset all credits, weapons, starfighters, and unlocked missions?')) {
        this.actions.resetSave();
      }
    });
  }

  refreshShipPreviews(profile) {
    this._renderTitleShip();
    this._renderHudBombIcon();
    if (!this.el.screenHangar.classList.contains('hidden')) {
      this.renderHangar(profile);
    }
  }

  _renderHudBombIcon() {
    const c = this.el.hudBombIcon;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, c.width, c.height);
    const ic = this.sprites.icons.seismic_charge || this.sprites.icons.bomb_emblem;
    if (ic) ctx.drawImage(ic, 0, 0, c.width, c.height);
  }

  _drawBayAmbiance(ctx, c, t) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const cx = c.width / 2;
    const cy = c.height / 2;
    const rx = c.width * 0.255;
    const ry = c.height * 0.34;
    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * Math.PI * 2;
      const pulse = Math.max(0, Math.sin(t * 3.4 - i * 0.55));
      if (pulse < 0.15) continue;
      const lx = cx + Math.cos(ang) * rx;
      const ly = cy + Math.sin(ang) * ry;
      const g = ctx.createRadialGradient(lx, ly, 1, lx, ly, 7);
      g.addColorStop(0, `rgba(255, 215, 130, ${pulse * 0.85})`);
      g.addColorStop(1, 'rgba(255, 140, 45, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lx, ly, 7, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const m of this.dustMotes) {
      ctx.fillStyle = 'rgba(255, 238, 210, 0.22)';
      ctx.beginPath();
      ctx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _getPreviewShipId(profile) {
    if (this.activeTab === 'missions') {
      const sec = SECTOR_BY_ID[this.selectedSector];
      const wd = sec?.waves?.[this.selectedWave - 1];
      if (wd?.forcedShip) return wd.forcedShip;
    }
    return profile?.selectedShip || 'xwing';
  }

  _renderTitleShip(t = 0) {
    const c = this.el.titleShipCanvas;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, c.width, c.height);

    if (this.sprites.ui?.hangarBayCanvas) {
      ctx.drawImage(this.sprites.ui.hangarBayCanvas, 0, 0, c.width, c.height);
    }
    this._drawBayAmbiance(ctx, c, t);

    // Rotating Cyan Holographic Wireframe Azimuth Ring under Hangar Turntable Ship!
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(c.width / 2, c.height / 2 + 6);
    ctx.strokeStyle = 'rgba(72, 224, 255, 0.38)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 68, 46, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = 'rgba(72, 224, 255, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 56, 36, t * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Sweeping hologram reticle ticks
    for (let i = 0; i < 4; i++) {
      const a = t * 0.75 + (i * Math.PI) / 2;
      ctx.strokeStyle = 'rgba(255, 198, 72, 0.55)';
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 58, Math.sin(a) * 38);
      ctx.lineTo(Math.cos(a) * 72, Math.sin(a) * 48);
      ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = '#ffb636';
    ctx.fillRect(5, 5, 14, 2); ctx.fillRect(5, 5, 2, 14);
    ctx.fillRect(c.width - 19, 5, 14, 2); ctx.fillRect(c.width - 7, 5, 2, 14);
    ctx.fillRect(5, c.height - 7, 14, 2); ctx.fillRect(5, c.height - 19, 2, 14);
    ctx.fillRect(c.width - 19, c.height - 7, 14, 2); ctx.fillRect(c.width - 7, c.height - 19, 2, 14);

    const ship = this.sprites.heroHiRes.xwing || this.sprites.heroShips.xwing[0];
    const scale = Math.min(130 / ship.width, 122 / ship.height);
    const dw = Math.round(ship.width * scale);
    const dh = Math.round(ship.height * scale);
    const ox = Math.round((c.width - dw) / 2);
    const oy = Math.round((c.height - dh) / 2) - 4;

    const flamePulse = 18 + Math.sin(t * 14) * 5;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const frac of [-0.14, 0.14]) {
      const gx = c.width / 2 + dw * frac;
      const gy = oy + Math.round(dh * 0.96);
      const g = ctx.createLinearGradient(gx, gy, gx, gy + flamePulse);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.32, '#ff5566');
      g.addColorStop(0.75, 'rgba(255, 80, 35, 0.78)');
      g.addColorStop(1, 'rgba(255, 30, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(gx - 3.6, gy);
      ctx.lineTo(gx + 3.6, gy);
      ctx.lineTo(gx, gy + flamePulse);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetX = 7;
    ctx.shadowOffsetY = 9;
    ctx.drawImage(ship, ox, oy, dw, dh);
    ctx.restore();
  }

  _renderHangarShip(profile, t = 0) {
    this.lastProfile = profile;
    const c = this.el.hangarShipCanvas;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, c.width, c.height);

    if (this.sprites.ui?.hangarBayCanvas) {
      ctx.drawImage(this.sprites.ui.hangarBayCanvas, 0, 0, c.width, c.height);
    }
    this._drawBayAmbiance(ctx, c, t);

    // Rotating Cyan Holographic Wireframe Azimuth Ring under Hangar Turntable Ship!
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.translate(c.width / 2, c.height / 2 + 6);
    ctx.strokeStyle = 'rgba(72, 224, 255, 0.38)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 68, 46, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([7, 6]);
    ctx.strokeStyle = 'rgba(72, 224, 255, 0.55)';
    ctx.beginPath();
    ctx.ellipse(0, 0, 56, 36, t * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Sweeping hologram reticle ticks
    for (let i = 0; i < 4; i++) {
      const a = t * 0.75 + (i * Math.PI) / 2;
      ctx.strokeStyle = 'rgba(255, 198, 72, 0.55)';
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 58, Math.sin(a) * 38);
      ctx.lineTo(Math.cos(a) * 72, Math.sin(a) * 48);
      ctx.stroke();
    }
    ctx.restore();

    const previewId = this._getPreviewShipId(profile);
    const ship = this.sprites.heroHiRes[previewId] || this.sprites.heroHiRes.xwing;
    const scale = Math.min(138 / ship.width, 122 / ship.height);
    const dw = Math.round(ship.width * scale);
    const dh = Math.round(ship.height * scale);
    const ox = Math.round((c.width - dw) / 2);
    const oy = Math.round((c.height - dh) / 2);

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.85)';
    ctx.shadowBlur = 12;
    ctx.shadowOffsetX = 7;
    ctx.shadowOffsetY = 9;
    ctx.drawImage(ship, ox, oy, dw, dh);
    ctx.restore();

    // Live weapon hardpoint & deflector shield aura (ZERO GREEN!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    if (profile.shields > 0) {
      const sp = 0.55 + Math.sin(t * 4) * 0.25;
      ctx.strokeStyle = `rgba(62,230,255,${sp})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(c.width / 2, c.height / 2, 58, 64, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (profile.ownedPrimary.includes('plasma_cannons')) {
      ctx.fillStyle = '#ffaa28';
      ctx.fillRect(ox + Math.round(dw * 0.18), oy + Math.round(dh * 0.48), 5, 11);
      ctx.fillRect(ox + Math.round(dw * 0.82) - 5, oy + Math.round(dh * 0.48), 5, 11);
    }
    if (profile.ownedPrimary.includes('proton_torpedos')) {
      ctx.fillStyle = '#ff3878';
      ctx.fillRect(ox + Math.round(dw * 0.08), oy + Math.round(dh * 0.56), 5, 11);
      ctx.fillRect(ox + Math.round(dw * 0.92) - 5, oy + Math.round(dh * 0.56), 5, 11);
    }
    const secColors = {
      concussion_a2a: '#38dcff',
      concussion_a2g: '#ffae2e',
      proton_rockets: '#ff5228',
      scatterpack_pod: '#ff4ab2',
      auto_laser: '#ff3434',
      ion_cannon: '#2ea4ff',
      auto_plasma: '#ff9818',
      heavy_pulse: '#ff6424',
      beam_cannon: '#ff264c',
      twin_beam: '#1ca8ff',
    };
    const sc = secColors[profile.activeSecondary];
    if (sc) {
      const pulse = 0.65 + Math.sin(t * 6) * 0.35;
      ctx.globalAlpha = pulse;
      ctx.fillStyle = sc;
      ctx.beginPath();
      ctx.arc(c.width / 2, oy + Math.round(dh * 0.18), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  showScreen(name) {
    this.el.screenTitle.classList.toggle('hidden', name !== 'title');
    this.el.screenHangar.classList.toggle('hidden', name !== 'hangar');
    this.el.screenDebrief.classList.toggle('hidden', name !== 'debrief');
    this.el.hud.classList.toggle('hidden', name !== 'hud');
  }

  renderTitle(profile, hasExistingSave) {
    this.showScreen('title');
    this.el.btnContinue.classList.toggle('hidden', !hasExistingSave);
    this.el.btnNewGame.textContent = hasExistingSave ? 'NEW CAMPAIGN' : 'LAUNCH CAMPAIGN';
    document.querySelectorAll('#difficulty-picker .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.diff === profile.difficulty);
    });
  }

  renderHangar(profile) {
    this.showScreen('hangar');
    const diffLabel = DIFFICULTIES[profile.difficulty]?.label || 'ROGUE';
    const activeShip = HERO_BY_ID[profile.selectedShip] || HERO_BY_ID.xwing;
    const previewId = this._getPreviewShipId(profile);
    const previewShip = HERO_BY_ID[previewId] || activeShip;

    this.el.hangarRank.textContent = `${diffLabel} • RED SQUADRON • ${activeShip.model}`;
    this.el.hangarCash.textContent = `${profile.cash.toLocaleString()} CR`;
    this.el.hangarHull.textContent = `${profile.hull}%`;
    this.el.hangarShields.textContent = `${profile.shields} / 5`;
    this.el.hangarBombs.textContent = `${profile.bombs} / 5`;
    this.el.hangarShipName.textContent = previewId === 'snowspeeder' ? 'T-47 (HOTH)' : activeShip.shortName;
    this._renderHangarShip(profile);

    this.el.tabMissions.classList.toggle('hidden', this.activeTab !== 'missions');
    this.el.tabShips.classList.toggle('hidden', this.activeTab !== 'ships');
    this.el.tabShop.classList.toggle('hidden', this.activeTab === 'missions' || this.activeTab === 'ships');

    if (this.activeTab === 'missions') {
      this._renderMissionsTab(profile);
    } else if (this.activeTab === 'ships') {
      this._renderShipsTab(profile);
    } else {
      this._renderShopTab(profile, this.activeTab);
    }

    const sec = SECTOR_BY_ID[this.selectedSector];
    const wd = sec.waves[this.selectedWave - 1];
    this.el.btnLaunchWave.textContent = `LAUNCH: ${wd.title.toUpperCase()} ▶`;
  }

  _renderMissionsTab(profile) {
    const sec = SECTOR_BY_ID[this.selectedSector];
    const unlockedMax = profile.unlockedWaves[sec.id] || 1;
    const clearedSet = new Set(profile.clearedWaves[sec.id] || []);
    if (this.selectedWave > unlockedMax) this.selectedWave = unlockedMax;

    document.querySelectorAll('#sector-selector .sector-btn').forEach((btn) => {
      const sid = btn.dataset.sector;
      btn.classList.toggle('active', sid === sec.id);
      const sObj = SECTOR_BY_ID[sid];
      const progEl = document.getElementById(`prog-${sid}`);
      if (progEl && sObj) {
        const cCount = (profile.clearedWaves[sid] || []).length;
        progEl.textContent = `${cCount}/${sObj.waves.length}`;
        progEl.classList.toggle('complete', cCount >= sObj.waves.length);
      }
    });

    this.el.sectorDesc.textContent = `${sec.name} (${sec.era}): ${sec.desc}`;
    this.el.waveGrid.innerHTML = '';

    for (const wd of sec.waves) {
      const unlocked = wd.wave <= unlockedMax;
      const cleared = clearedSet.has(wd.wave);
      const tile = document.createElement('button');
      tile.className = 'wave-tile';
      if (wd.wave === this.selectedWave) tile.classList.add('selected');
      if (cleared) tile.classList.add('cleared');
      if (!unlocked) tile.classList.add('locked');

      const bossDef = wd.boss ? ENEMY_TYPES[wd.boss] : null;
      const badge = bossDef
        ? `<span class="boss-tag">${bossDef.isMiniBoss ? 'MINI' : '★BOSS'}</span>`
        : wd.forcedShip
          ? `<span class="snow-tag">T-47</span>`
          : cleared
            ? '<span class="cleared-tag">✓</span>'
            : '';

      const mKey = `${sec.id}_${wd.wave}`;
      const stars = profile.missionMedals?.[mKey] || 0;
      const starHtml = stars > 0
        ? `<span class="medal-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</span>`
        : '';

      tile.innerHTML = `
        <div class="wave-tile-top"><span>M${wd.wave} • ${wd.env === 'space' ? 'SPACE' : wd.env === 'trench' ? 'TRENCH' : 'PLANET'}</span>${badge}</div>
        <div class="wave-tile-sub">${wd.title} ${starHtml}</div>
      `;

      if (unlocked) {
        tile.addEventListener('click', () => {
          this.audio.playUiClick();
          this.selectedWave = wd.wave;
          this.renderHangar(profile);
        });
      }
      this.el.waveGrid.appendChild(tile);
    }

    const curWave = sec.waves[this.selectedWave - 1];
    const thumbStyle = curWave.env === 'space'
      ? `background-image: url('./assets/planet_${curWave.mapId}.png?v=5'), url('./assets/bg_${curWave.mapId}.jpg?v=5'); background-size: cover, cover; background-position: center 35%, center;`
      : `background-image: url('./assets/bg_${curWave.mapId}.jpg?v=8'); background-size: cover; background-position: center 75%;`;
    this.el.waveDetail.innerHTML = `
      <div class="mission-brief-row">
        <div class="mission-recon-thumb" style="${thumbStyle}">
          <span class="recon-tag">${curWave.env === 'space' ? 'ORBIT' : curWave.env === 'trench' ? 'TRENCH' : 'RECON'}</span>
        </div>
        <div class="mission-brief-text">
          <div class="mission-brief-title"><strong>${curWave.title}</strong></div>
          <div class="mission-brief-sub">${curWave.subtitle} • <span style="color:#ffd86b">${curWave.bonus.toLocaleString()} CR</span></div>
          ${curWave.forcedShip ? '<div style="color:#5ae6ff;margin-top:3px">❄ T-47 Snowspeeder auto-deployed (full loadout kept)</div>' : ''}
          ${curWave.bossNote ? `<div style="color:#ff8a80;margin-top:3px">⚠ ${curWave.bossNote}</div>` : `<div style="color:#9cb4cf;margin-top:3px">${curWave.briefNote || ''}</div>`}
        </div>
      </div>
    `;
  }

  _renderShipsTab(profile) {
    this.el.shipsList.innerHTML = '';

    const barHtml = (count, col) =>
      Array.from({ length: 5 }, (_, i) =>
        `<span class="stat-pip" style="background:${i < count ? col : '#1d2b3c'}"></span>`
      ).join('');

    for (const ship of HERO_SHIPS) {
      const unlocked = profile.unlockedShips.includes(ship.id);
      const selected = profile.selectedShip === ship.id;
      const card = document.createElement('div');
      card.className = 'shop-card ship-card';
      if (unlocked) card.classList.add('owned');
      if (selected) card.classList.add('equipped');
      if (!unlocked) card.classList.add('locked-ship');

      const iconWrap = document.createElement('div');
      iconWrap.className = 'shop-icon-wrap ship-thumb-wrap';
      const cv = document.createElement('canvas');
      cv.width = 96;
      cv.height = 96;
      cv.className = 'shop-pixel-icon';
      const ctx = cv.getContext('2d');
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      const spr = this.sprites.heroHiRes[ship.id];
      if (spr) {
        const sc = Math.min(82 / spr.width, 82 / spr.height);
        const dw = Math.round(spr.width * sc);
        const dh = Math.round(spr.height * sc);
        if (!unlocked) ctx.globalAlpha = 0.35;
        ctx.drawImage(spr, Math.round((96 - dw) / 2), Math.round((96 - dh) / 2), dw, dh);
        ctx.globalAlpha = 1;
      }
      iconWrap.appendChild(cv);

      const info = document.createElement('div');
      info.className = 'shop-info';
      info.innerHTML = `
        <div class="shop-name-row">
          <span class="shop-name">${ship.name}</span>
          <span class="role-badge ${selected ? 'both' : ''}">${ship.model}</span>
        </div>
        <div class="shop-desc">${ship.desc}</div>
        <div class="ship-stat-bars">
          <div class="ship-stat-line"><span>AGILITY</span><div class="stat-pips">${barHtml(ship.speedBars, '#3ee6ff')}</div></div>
          <div class="ship-stat-line"><span>ATTACK</span><div class="stat-pips">${barHtml(ship.attackBars, '#ff6842')}</div></div>
        </div>
        <div class="ship-ability-note">⚡ <strong>${ship.abilityName}</strong>: ${ship.abilityDesc}</div>
        <div class="shop-price" style="color:${unlocked ? '#ffd86b' : '#ff808c'}">${unlocked ? (selected ? 'ACTIVE STARFIGHTER' : 'READY FOR DEPLOYMENT') : `🔒 ${ship.unlockText}`}</div>
      `;

      const cta = document.createElement('div');
      cta.className = 'shop-cta';
      const btn = document.createElement('button');
      btn.className = selected ? 'shop-btn equip' : 'shop-btn buy';
      btn.textContent = !unlocked ? 'LOCKED' : selected ? 'ACTIVE' : 'SELECT';
      btn.disabled = !unlocked || selected;
      btn.addEventListener('click', () => this.actions.selectShip(ship.id));
      cta.appendChild(btn);

      card.appendChild(iconWrap);
      card.appendChild(info);
      card.appendChild(cta);
      this.el.shipsList.appendChild(card);
    }

    // Informational note for Hoth Snowspeeder
    const note = document.createElement('div');
    note.className = 'shop-hint';
    note.style.marginTop = '4px';
    note.textContent = '❄ T-47 Snowspeeder deploys automatically on Hoth — Echo Base while keeping all equipped weapons & upgrades.';
    this.el.shipsList.appendChild(note);
  }

  _renderShopTab(profile, category) {
    const hints = {
      primary: 'Always-equipped Rebel primaries fire AUTOMATICALLY alongside your active secondary weapon!',
      secondary: 'Selectable weapons autofire continuously. Tap SEC WEAPON in flight to cycle owned systems.',
      defense: 'Simplified Rebel Support: Astromech Hull Repair, Deflector Shields, and Seismic Charges. Boss Targeting Computer is built-in!',
    };
    this.el.shopHint.textContent = hints[category] || '';
    this.el.shopList.innerHTML = '';

    const items = SHOP_ITEMS.filter((it) => it.category === category);
    for (const item of items) {
      const card = document.createElement('div');
      card.className = 'shop-card';

      let owned = false;
      let qty = 0;
      let isEquipped = false;
      let canBuy = profile.cash >= item.price;
      let canSell = false;
      let statusLine = `${item.price.toLocaleString()} CR`;

      if (category === 'primary') {
        owned = profile.ownedPrimary.includes(item.id);
        if (owned) {
          card.classList.add('owned');
          canBuy = false;
          canSell = item.sellable;
          statusLine = item.sellable
            ? `INSTALLED • Sell ${Math.floor(item.price * 0.5).toLocaleString()} CR`
            : 'STANDARD ISSUE';
        }
      } else if (category === 'secondary') {
        owned = profile.ownedSecondary.includes(item.id);
        isEquipped = profile.activeSecondary === item.id;
        if (owned) {
          card.classList.add('owned');
          if (isEquipped) card.classList.add('equipped');
          canBuy = false;
          canSell = item.sellable;
          statusLine = `${isEquipped ? 'ACTIVE' : 'OWNED'} • Sell ${Math.floor(item.price * 0.5).toLocaleString()} CR`;
        }
      } else {
        if (item.id === 'astromech_repair') {
          canBuy = profile.cash >= item.price && profile.hull < 100;
          statusLine = profile.hull >= 100 ? 'HULL AT 100%' : `${item.price.toLocaleString()} CR (Hull ${profile.hull}%)`;
        } else if (item.id === 'deflector_shield') {
          qty = profile.shields;
          canBuy = profile.cash >= item.price && qty < item.maxQty;
          canSell = qty > 0;
          statusLine = `${item.price.toLocaleString()} CR • Stock: ${qty}/${item.maxQty}`;
        } else if (item.id === 'seismic_charge') {
          qty = profile.bombs;
          canBuy = profile.cash >= item.price && qty < item.maxQty;
          canSell = qty > 0;
          statusLine = `${item.price.toLocaleString()} CR • Stock: ${qty}/${item.maxQty}`;
        }
      }

      const badgeCls = item.target === 'ground' ? 'ground' : item.target === 'both' ? 'both' : '';

      const iconWrap = document.createElement('div');
      iconWrap.className = 'shop-icon-wrap';
      const iconCanvas = document.createElement('canvas');
      iconCanvas.width = 112;
      iconCanvas.height = 112;
      iconCanvas.className = 'shop-pixel-icon';
      const ictx = iconCanvas.getContext('2d');
      ictx.imageSmoothingEnabled = true;
      ictx.imageSmoothingQuality = 'high';
      if (this.sprites.icons[item.id]) {
        ictx.drawImage(this.sprites.icons[item.id], 0, 0, 112, 112);
      }
      iconWrap.appendChild(iconCanvas);

      const tier = profile.weaponTiers?.[item.id] || 1;
      const upgCost = (owned && (category === 'primary' || category === 'secondary'))
        ? getWeaponUpgradeCost(item, tier)
        : null;
      const tierBadge = (owned && (category === 'primary' || category === 'secondary'))
        ? `<span class="tier-badge mk${tier}">${WEAPON_TIER_LABELS[tier - 1]}</span>`
        : '';

      const info = document.createElement('div');
      info.className = 'shop-info';
      info.innerHTML = `
        <div class="shop-name-row">
          <span class="shop-name">${item.name} ${tierBadge}</span>
          <span class="role-badge ${badgeCls}">${item.roleLabel}</span>
        </div>
        <div class="shop-desc">${item.desc}</div>
        <div class="shop-price">${statusLine}</div>
      `;

      const cta = document.createElement('div');
      cta.className = 'shop-cta';

      if (category === 'secondary' && owned) {
        const eqBtn = document.createElement('button');
        eqBtn.className = 'shop-btn equip';
        eqBtn.textContent = isEquipped ? 'ACTIVE' : 'EQUIP';
        eqBtn.disabled = isEquipped;
        eqBtn.addEventListener('click', () => this.actions.equipSecondary(item.id));
        cta.appendChild(eqBtn);
      } else if (!owned || category === 'defense') {
        const buyBtn = document.createElement('button');
        buyBtn.className = 'shop-btn buy';
        buyBtn.textContent = item.id === 'astromech_repair' ? 'REPAIR' : 'BUY';
        buyBtn.disabled = !canBuy;
        buyBtn.addEventListener('click', () => this.actions.buyItem(item.id));
        cta.appendChild(buyBtn);
      }

      if (upgCost !== null) {
        const upgBtn = document.createElement('button');
        upgBtn.className = 'shop-btn upgrade';
        upgBtn.textContent = `MK ${tier + 1} (${Math.round(upgCost / 1000)}K)`;
        upgBtn.disabled = profile.cash < upgCost;
        upgBtn.title = `Upgrade to Mk ${tier + 1} for ${upgCost.toLocaleString()} CR`;
        upgBtn.addEventListener('click', () => this.actions.upgradeWeapon(item.id));
        cta.appendChild(upgBtn);
      }

      if (canSell) {
        const sellBtn = document.createElement('button');
        sellBtn.className = 'shop-btn sell';
        sellBtn.textContent = 'SELL';
        sellBtn.addEventListener('click', () => this.actions.sellItem(item.id));
        cta.appendChild(sellBtn);
      }

      card.appendChild(iconWrap);
      card.appendChild(info);
      card.appendChild(cta);
      this.el.shopList.appendChild(card);
    }
  }

  updateHud(data) {
    const hull = Math.max(0, Math.min(100, data.hull));
    this.el.hullFill.style.width = `${hull}%`;
    this.el.hullVal.textContent = `${hull}`;
    const isCritical = hull > 0 && hull <= 25;
    this.el.hud.classList.toggle('hull-critical', isCritical);
    this.el.critLed?.classList.toggle('hidden', !isCritical);

    // Rebel Amber/Cyan/Red hull bar (keeps Imperial green strictly for enemies!)
    if (hull > 55) {
      this.el.hullFill.style.background = 'linear-gradient(90deg, #1ea0e6, #6ef2ff)';
    } else if (hull > 25) {
      this.el.hullFill.style.background = 'linear-gradient(90deg, #d9821f, #ffd86b)';
    } else {
      this.el.hullFill.style.background = 'linear-gradient(90deg, #c92434, #ff6b74)';
    }

    if (this.el.shieldPips.children.length !== 5) {
      this.el.shieldPips.innerHTML = '';
      for (let i = 0; i < 5; i++) {
        const pip = document.createElement('div');
        pip.className = 'shield-pip';
        this.el.shieldPips.appendChild(pip);
      }
    }
    Array.from(this.el.shieldPips.children).forEach((pip, idx) => {
      pip.classList.toggle('active', idx < data.shields);
    });

    if (Math.abs(data.cash - this.displayedCash) > 250000 || this.el.hudCash.textContent === '0 CR') {
      this.displayedCash = data.cash;
      this.el.hudCash.textContent = `${String(data.cash).padStart(8, '0')} CR`;
    }
    this.targetCash = data.cash;
    this.el.hudWave.textContent = `${data.waveLabel} • ${data.shipLabel || 'X-WING'}`;

    this.el.hudBombCount.textContent = `${data.bombs} / 5`;
    this.el.btnMegaBomb.classList.toggle('empty', data.bombs <= 0);
    this._renderHudBombIcon();

    const secItem = data.activeSecondary ? ITEM_BY_ID[data.activeSecondary] : null;
    this.el.hudWeaponName.textContent = secItem ? secItem.shortName : 'NONE';
    const wctx = this.el.hudWeaponIcon.getContext('2d');
    wctx.imageSmoothingEnabled = true;
    wctx.imageSmoothingQuality = 'high';
    wctx.clearRect(0, 0, 56, 56);
    if (secItem && this.sprites.icons[secItem.id]) {
      wctx.drawImage(this.sprites.icons[secItem.id], 0, 0, 56, 56);
    } else if (this.sprites.icons.laser_cannons) {
      wctx.globalAlpha = 0.35;
      wctx.drawImage(this.sprites.icons.laser_cannons, 0, 0, 56, 56);
      wctx.globalAlpha = 1;
    }

    if (data.bossInfo) {
      this.el.bossHud.classList.remove('hidden');
      this.el.bossHud.classList.add('scanner-active');
      this.el.bossName.textContent = data.bossInfo.name;
      this.el.bossPct.textContent = data.bossInfo.inView ? `${data.bossInfo.pct}%` : 'INCOMING';
      this.el.bossFill.style.width = `${data.bossInfo.pct}%`;
    } else {
      this.el.bossHud.classList.add('hidden');
    }

    // Combo multiplier badge
    if (this.el.hudCombo) {
      const showCombo = (data.comboMult || 1) > 1.01;
      this.el.hudCombo.classList.toggle('hidden', !showCombo);
      if (showCombo) this.el.hudCombo.textContent = `x${data.comboMult.toFixed(1)}`;
    }

    // Death Star / DS2 Targeting Computer Countdown
    if (this.el.trenchHud) {
      this.el.trenchHud.classList.toggle('hidden', !data.trenchActive);
      if (data.trenchActive && this.el.trenchDist) {
        this.el.trenchDist.textContent = `${Number(data.trenchDist || 0).toLocaleString()}m`;
      }
    }

    // Power Shunt & Shield Regen Strip
    document.querySelectorAll('.power-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.pwr === data.powerMode);
    });
    if (this.el.hudShdCharge) {
      this.el.hudShdCharge.style.width = `${Math.max(0, Math.min(100, data.shieldRegenProg || 0))}%`;
    }

    // Ship Signature Ability & Barrel Roll Buttons
    if (this.el.btnShipAbility && this.el.hudAbilityName) {
      const cd = data.abilityCd || 0;
      this.el.btnShipAbility.classList.toggle('cooling', cd > 0);
      this.el.hudAbilityName.textContent = cd > 0 ? `${Math.ceil(cd)}s` : (data.abilityShort || 'ABILITY');
    }
    if (this.el.btnBarrelRoll && this.el.hudRollVal) {
      const rcd = data.rollCd || 0;
      this.el.btnBarrelRoll.classList.toggle('cooling', rcd > 0);
      this.el.hudRollVal.textContent = rcd > 0 ? `${rcd.toFixed(1)}s` : 'ROLL';
    }
  }

  setCutsceneVisible(inCutscene) {
    this.el.hud.classList.toggle('cutscene-hide', Boolean(inCutscene));
  }

  showComlink(speaker, callsign, line, seconds = 3.8) {
    if (!this.el.comlinkBox) return;
    this.el.comlinkSpeaker.textContent = speaker || 'RED LEADER';
    this.el.comlinkCallsign.textContent = callsign || 'COMLINK';
    this.el.comlinkLine.textContent = line || '';
    this.el.comlinkBox.classList.remove('hidden');
    if (this.comlinkTimeout) clearTimeout(this.comlinkTimeout);
    this.comlinkTimeout = setTimeout(() => {
      this.el.comlinkBox.classList.add('hidden');
    }, seconds * 1000);
  }

  updateMuteIcon(audioMode) {
    this.el.btnMute.textContent = audioMode === 'off' ? '🔇' : audioMode === 'sfx' ? '🔉' : '🔊';
  }

  showBanner(sub, main, hint, seconds = 2.4) {
    this.el.bannerSub.textContent = sub;
    this.el.bannerMain.textContent = main;
    this.el.bannerHint.textContent = hint || '';
    this.el.banner.classList.remove('hidden');
    if (this.bannerTimeout) clearTimeout(this.bannerTimeout);
    this.bannerTimeout = setTimeout(() => {
      this.el.banner.classList.add('hidden');
    }, seconds * 1000);
  }

  showDebrief(result, hasNextWave) {
    this.showScreen('debrief');
    const sec = SECTOR_BY_ID[result.sectorId];
    this.el.debriefKicker.textContent = result.victory ? 'REBEL MISSION ACCOMPLISHED' : 'STARFIGHTER LOST — SALVAGE COMPLETE';
    this.el.debriefTitle.textContent = result.victory
      ? `${(result.title || '').toUpperCase()} CLEARED`
      : `${(result.title || '').toUpperCase()} FAILED`;

    const unlockBanner = result.newlyUnlockedShip
      ? `<div class="unlock-callout">★ NEW STARFIGHTER UNLOCKED: ${result.newlyUnlockedShip.name.toUpperCase()} (${result.newlyUnlockedShip.model}) ★</div>`
      : '';

    const stars = result.starCount || 0;
    const medalStrip = (!result.specialMode && result.victory)
      ? `<div class="debrief-medals">
          <div class="medal-big">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
          <div class="medal-sub">
            ${result.medals?.cleared ? '✓ Mission Cleared' : ''}
            ${result.medals?.ace ? ' • ✓ Ace Pilot' : ' • ○ Ace (<30 dmg)'}
            ${result.medals?.destruction ? ' • ✓ Heavy Strike' : ' • ○ Heavy Strike'}
          </div>
          ${result.medalBonus > 0 ? `<div class="medal-bonus">FIRST-TIME MEDAL BONUS +${result.medalBonus.toLocaleString()} CR</div>` : ''}
        </div>`
      : '';

    this.el.debriefStats.innerHTML = `
      ${unlockBanner}
      ${medalStrip}
      <div class="debrief-row"><span>Imperial Fighters Destroyed</span><strong>${result.stats.airKills}</strong></div>
      <div class="debrief-row"><span>Walkers, Turrets &amp; Escorts</span><strong>${result.stats.groundKills}</strong></div>
      <div class="debrief-row"><span>Squadron Wipes Achieved</span><strong>${result.stats.squadWipes || 0}</strong></div>
      ${result.escortBonus > 0 ? `<div class="debrief-row"><span>Escort Survival Bonus</span><strong style="color:#6fe8ff">+${result.escortBonus.toLocaleString()} CR</strong></div>` : ''}
      <div class="debrief-row"><span>Alliance Mission Bounty</span><strong>${result.bonus.toLocaleString()} CR</strong></div>
      <div class="debrief-row"><span>Total Credits Earned</span><strong style="color:#ffd86b">+${result.stats.cashEarned.toLocaleString()} CR</strong></div>
    `;

    const maxWaves = sec ? sec.waves.length : 4;
    this.el.btnDebriefNext.classList.toggle('hidden', !result.victory || !hasNextWave);
    this.el.btnDebriefNext.textContent = result.wave < maxWaves
      ? 'NEXT MISSION ▶'
      : 'NEXT ACT ▶';
  }

  openPauseModal(profile, inFlight) {
    this.el.screenPause.classList.remove('hidden');
    this.el.btnAbort.classList.toggle('hidden', !inFlight);
    this.el.btnResume.textContent = inFlight ? 'RESUME SORTIE' : 'CLOSE';
    this.el.optSensitivity.value = String(profile.sensitivity || 1.0);

    document.querySelectorAll('[data-ctrl]').forEach((b) =>
      b.classList.toggle('active', b.dataset.ctrl === profile.controlMode)
    );
    document.querySelectorAll('[data-audio]').forEach((b) =>
      b.classList.toggle('active', b.dataset.audio === profile.audioMode)
    );
    document.querySelectorAll('[data-pause-diff]').forEach((b) =>
      b.classList.toggle('active', b.dataset.pauseDiff === profile.difficulty)
    );
  }

  closePauseModal() {
    this.el.screenPause.classList.add('hidden');
  }
}
