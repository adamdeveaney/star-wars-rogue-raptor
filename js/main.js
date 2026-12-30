// Star Wars: Rogue Raptor — Main Bootstrap, Persistent Save Profile, Ship Unlocks & Coordinator

import {
  SECTORS,
  SECTOR_BY_ID,
  HERO_SHIPS,
  HERO_BY_ID,
  SHOP_ITEMS,
  ITEM_BY_ID,
  ENEMY_TYPES,
  getWeaponUpgradeCost,
} from './data.js?v=7';
import { createSpriteBank } from './sprites.js?v=7';
import { RetroAudio } from './audio.js?v=7';
import { FlightInput } from './input.js?v=7';
import { RaptorGame } from './game.js?v=7';
import { GameUI } from './ui.js?v=7';

const SAVE_KEY = 'star_wars_raptor_save_v1';

function createDefaultProfile(difficulty = 'veteran') {
  return {
    difficulty,
    cash: 4000,
    hull: 100,
    shields: 0,
    bombs: 1,
    selectedShip: 'xwing',
    unlockedShips: ['xwing'],
    ownedPrimary: ['laser_cannons'],
    ownedSecondary: [],
    activeSecondary: null,
    weaponTiers: {},
    missionMedals: {},
    unlockedWaves: { act1: 1, act2: 1, act3: 1, act4: 1 },
    clearedWaves: { act1: [], act2: [], act3: [], act4: [] },
    controlMode: 'joystick',
    sensitivity: 1.0,
    audioMode: 'on',
  };
}

function loadProfile() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const base = createDefaultProfile();
    const merged = {
      ...base,
      ...parsed,
      weaponTiers: { ...(parsed.weaponTiers || {}) },
      missionMedals: { ...(parsed.missionMedals || {}) },
      unlockedWaves: { ...base.unlockedWaves, ...(parsed.unlockedWaves || {}) },
      clearedWaves: { ...base.clearedWaves, ...(parsed.clearedWaves || {}) },
    };
    if (!Array.isArray(merged.unlockedShips) || !merged.unlockedShips.includes('xwing')) {
      merged.unlockedShips = ['xwing'];
    }
    if (!merged.unlockedShips.includes(merged.selectedShip)) {
      merged.selectedShip = 'xwing';
    }
    return merged;
  } catch {
    return null;
  }
}

function saveProfile(profile) {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(profile));
  } catch {}
}

// Register PWA service worker cleanly
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    window.location.reload();
  });
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js')
      .then((reg) => reg.update().catch(() => {}))
      .catch(() => {});
  });
}

const saved = loadProfile();
let hasSave = Boolean(saved);
let profile = saved || createDefaultProfile('veteran');
let inFlightSettings = false;
let lastMission = { sectorId: 'act1', wave: 1 };

const canvas = document.getElementById('game-canvas');
let game = null;
let ui = null;

const sprites = createSpriteBank(
  Object.keys(ENEMY_TYPES),
  SHOP_ITEMS.map((i) => i.id),
  () => {
    ui?.refreshShipPreviews(profile);
  }
);
const audio = new RetroAudio();
audio.setMode(profile.audioMode);

const input = new FlightInput(canvas, {
  isPlaying: () => game && game.state === 'playing',
  isCutscene: () => game && game.state === 'cutscene',
  onUserInteract: () => audio.unlock(),
  onSkipCutscene: () => game?.skipCutscene(),
  onCycleWeapon: () => cycleSecondaryWeapon(),
  onMegaBomb: () => triggerMegaBomb(),
  onPowerMode: (mode) => game?.setPowerMode(mode),
  onShipAbility: () => game?.triggerShipAbility(),
  onBarrelRoll: () => game?.triggerBarrelRoll(),
  onPause: () => openSettings(true),
});
input.setMode(profile.controlMode);
input.setSensitivity(profile.sensitivity);

function cycleSecondaryWeapon() {
  if (!profile.ownedSecondary.length) return;
  const idx = profile.ownedSecondary.indexOf(profile.activeSecondary);
  const next = profile.ownedSecondary[(idx + 1) % profile.ownedSecondary.length];
  profile.activeSecondary = next;
  saveProfile(profile);
  audio.playUiClick();
  if (game && game.state === 'playing') {
    const item = ITEM_BY_ID[next];
    ui.showBanner('WEAPON SWITCHED', item.name.toUpperCase(), item.roleLabel, 1.0);
  }
}

function triggerMegaBomb() {
  if (game && game.state === 'playing') {
    if (game.triggerMegaBomb()) {
      saveProfile(profile);
    }
  }
}

function openSettings(fromFlight) {
  inFlightSettings = fromFlight;
  if (fromFlight && game && game.state === 'playing') {
    game.pause();
  }
  ui.openPauseModal(profile, fromFlight);
}

function closeSettings() {
  ui.closePauseModal();
  if (inFlightSettings && game && game.state === 'paused') {
    game.resume();
  }
  inFlightSettings = false;
}

game = new RaptorGame(canvas, sprites, audio, input, {
  onHudUpdate: (data) => ui.updateHud(data),
  onBanner: (sub, main, hint, sec) => ui.showBanner(sub, main, hint, sec),
  onComlink: (speaker, callsign, line, sec) => ui.showComlink(speaker, callsign, line, sec),
  onCutsceneState: (inCutscene) => ui.setCutsceneVisible(inCutscene),
  onWaveEnd: (result) => {
    let newlyUnlockedShip = null;
    let medalBonus = 0;

    if (!result.specialMode) {
      const sec = SECTOR_BY_ID[result.sectorId];
      const maxWaves = sec ? sec.waves.length : 4;

      if (result.victory) {
        const cleared = profile.clearedWaves[result.sectorId] || [];
        if (!cleared.includes(result.wave)) cleared.push(result.wave);
        profile.clearedWaves[result.sectorId] = cleared;
        const curUnlocked = profile.unlockedWaves[result.sectorId] || 1;
        if (result.wave < maxWaves && result.wave + 1 > curUnlocked) {
          profile.unlockedWaves[result.sectorId] = result.wave + 1;
        }

        // Record 3-Star Commendation Medals & award +2,500 CR per newly earned star!
        const mKey = `${result.sectorId}_${result.wave}`;
        const prevStars = profile.missionMedals[mKey] || 0;
        const newStars = Math.max(prevStars, result.starCount || 1);
        if (newStars > prevStars) {
          medalBonus = (newStars - prevStars) * 2500;
          profile.missionMedals[mKey] = newStars;
          profile.cash += medalBonus;
          result.stats.cashEarned += medalBonus;
        }

        // Check Starfighter Unlocks:
        if (result.wave === maxWaves && sec?.unlockReward) {
          const rewardId = sec.unlockReward;
          if (!profile.unlockedShips.includes(rewardId)) {
            profile.unlockedShips.push(rewardId);
            newlyUnlockedShip = HERO_BY_ID[rewardId] || null;
          }
        }
      }

      hasSave = true;
      saveProfile(profile);

      const secIdx = SECTORS.findIndex((s) => s.id === result.sectorId);
      const hasNext = result.wave < maxWaves || secIdx < SECTORS.length - 1;
      lastMission = { sectorId: result.sectorId, wave: result.wave };
      ui.showDebrief({ ...result, newlyUnlockedShip, medalBonus }, hasNext);
    } else {
      hasSave = true;
      saveProfile(profile);
      ui.showDebrief({ ...result, newlyUnlockedShip: null, medalBonus: 0 }, false);
    }
  },
});

ui = new GameUI(sprites, audio, {
  setDifficulty: (diff) => {
    profile.difficulty = diff;
    saveProfile(profile);
    if (!ui.el.screenTitle.classList.contains('hidden')) {
      ui.renderTitle(profile, hasSave);
    }
    if (!ui.el.screenPause.classList.contains('hidden')) {
      ui.openPauseModal(profile, inFlightSettings);
    }
    if (!ui.el.screenHangar.classList.contains('hidden')) {
      ui.renderHangar(profile);
    }
  },

  openHangar: () => {
    ui.renderHangar(profile);
  },

  startNewOrOpenHangar: () => {
    if (hasSave) {
      if (!confirm('Start a brand-new Rebel campaign? Your current saved progress will be overwritten.')) {
        return;
      }
      const keepDiff = profile.difficulty;
      const keepCtrl = profile.controlMode;
      const keepSens = profile.sensitivity;
      const keepAudio = profile.audioMode;
      profile = createDefaultProfile(keepDiff);
      profile.controlMode = keepCtrl;
      profile.sensitivity = keepSens;
      profile.audioMode = keepAudio;
    }
    hasSave = true;
    saveProfile(profile);
    ui.selectedSector = 'act1';
    ui.selectedWave = 1;
    ui.renderHangar(profile);
  },

  refreshHangar: () => {
    ui.renderHangar(profile);
  },

  onSectorSelected: (sectorId) => {
    ui.selectedSector = sectorId;
    ui.selectedWave = profile.unlockedWaves[sectorId] || 1;
    const sec = SECTOR_BY_ID[sectorId];
    if (sec) {
      for (const w of sec.waves) game.backdrops.ensureLoaded(w.mapId);
    }
    ui.renderHangar(profile);
  },

  selectShip: (shipId) => {
    if (!profile.unlockedShips.includes(shipId)) return;
    profile.selectedShip = shipId;
    audio.playUiClick();
    saveProfile(profile);
    ui.renderHangar(profile);
  },

  buyItem: (itemId) => {
    const item = ITEM_BY_ID[itemId];
    if (!item || profile.cash < item.price) return;

    if (item.category === 'primary') {
      if (profile.ownedPrimary.includes(itemId)) return;
      profile.cash -= item.price;
      profile.ownedPrimary.push(itemId);
    } else if (item.category === 'secondary') {
      if (profile.ownedSecondary.includes(itemId)) return;
      profile.cash -= item.price;
      profile.ownedSecondary.push(itemId);
      profile.activeSecondary = itemId;
    } else if (itemId === 'astromech_repair') {
      if (profile.hull >= 100) return;
      profile.cash -= item.price;
      profile.hull = Math.min(100, profile.hull + 35);
    } else if (itemId === 'deflector_shield') {
      if (profile.shields >= item.maxQty) return;
      profile.cash -= item.price;
      profile.shields += 1;
    } else if (itemId === 'seismic_charge') {
      if (profile.bombs >= item.maxQty) return;
      profile.cash -= item.price;
      profile.bombs += 1;
    }

    audio.playBuy();
    saveProfile(profile);
    ui.renderHangar(profile);
  },

  sellItem: (itemId) => {
    const item = ITEM_BY_ID[itemId];
    if (!item || !item.sellable) return;
    const refund = Math.floor(item.price * 0.5);

    if (item.category === 'primary') {
      const idx = profile.ownedPrimary.indexOf(itemId);
      if (idx === -1) return;
      profile.ownedPrimary.splice(idx, 1);
      profile.cash += refund;
    } else if (item.category === 'secondary') {
      const idx = profile.ownedSecondary.indexOf(itemId);
      if (idx === -1) return;
      profile.ownedSecondary.splice(idx, 1);
      profile.cash += refund;
      if (profile.activeSecondary === itemId) {
        profile.activeSecondary = profile.ownedSecondary[0] || null;
      }
    } else if (itemId === 'deflector_shield' && profile.shields > 0) {
      profile.shields -= 1;
      profile.cash += refund;
    } else if (itemId === 'seismic_charge' && profile.bombs > 0) {
      profile.bombs -= 1;
      profile.cash += refund;
    } else {
      return;
    }

    audio.playUiClick();
    saveProfile(profile);
    ui.renderHangar(profile);
  },

  equipSecondary: (itemId) => {
    if (!profile.ownedSecondary.includes(itemId)) return;
    profile.activeSecondary = itemId;
    audio.playUiClick();
    saveProfile(profile);
    ui.renderHangar(profile);
  },

  upgradeWeapon: (itemId) => {
    const item = ITEM_BY_ID[itemId];
    if (!item) return;
    const curTier = profile.weaponTiers[itemId] || 1;
    const cost = getWeaponUpgradeCost(item, curTier);
    if (!cost || profile.cash < cost) return;
    profile.cash -= cost;
    profile.weaponTiers[itemId] = curTier + 1;
    audio.playBuy();
    saveProfile(profile);
    ui.renderHangar(profile);
  },

  launchSpecialMode: (modeId) => {
    ui.showScreen('hud');
    ui.updateMuteIcon(profile.audioMode);
    game.startSpecialMode(profile, modeId);
  },

  setPowerMode: (mode) => game?.setPowerMode(mode),
  triggerShipAbility: () => game?.triggerShipAbility(),
  triggerBarrelRoll: () => game?.triggerBarrelRoll(),

  launchWave: (sectorId, waveNum) => {
    lastMission = { sectorId, wave: waveNum };
    ui.showScreen('hud');
    ui.updateMuteIcon(profile.audioMode);
    game.startWave(profile, sectorId, waveNum);
  },

  launchNextWave: () => {
    let { sectorId, wave } = lastMission;
    const sec = SECTOR_BY_ID[sectorId];
    const maxWaves = sec ? sec.waves.length : 4;
    if (wave < maxWaves) {
      wave += 1;
    } else {
      const secIdx = SECTORS.findIndex((s) => s.id === sectorId);
      if (secIdx >= 0 && secIdx < SECTORS.length - 1) {
        sectorId = SECTORS[secIdx + 1].id;
        wave = 1;
      }
    }
    ui.selectedSector = sectorId;
    ui.selectedWave = wave;
    ui.showScreen('hud');
    ui.updateMuteIcon(profile.audioMode);
    game.startWave(profile, sectorId, wave);
  },

  cycleSecondaryWeapon,
  triggerMegaBomb,
  openSettings,
  closeSettings,

  toggleMuteQuick: () => {
    const order = ['on', 'sfx', 'off'];
    const next = order[(order.indexOf(profile.audioMode) + 1) % order.length];
    profile.audioMode = next;
    audio.setMode(next);
    ui.updateMuteIcon(next);
    saveProfile(profile);
  },

  setControlMode: (mode) => {
    profile.controlMode = mode;
    input.setMode(mode);
    saveProfile(profile);
    ui.openPauseModal(profile, inFlightSettings);
  },

  setAudioMode: (mode) => {
    profile.audioMode = mode;
    audio.setMode(mode);
    ui.updateMuteIcon(mode);
    saveProfile(profile);
    ui.openPauseModal(profile, inFlightSettings);
  },

  setSensitivity: (val) => {
    profile.sensitivity = val;
    input.setSensitivity(val);
    saveProfile(profile);
  },

  abortToHangar: () => {
    closeSettings();
    game.stopToMenu();
    saveProfile(profile);
    ui.renderHangar(profile);
  },

  resetSave: () => {
    localStorage.removeItem(SAVE_KEY);
    profile = createDefaultProfile('veteran');
    hasSave = false;
    input.setMode(profile.controlMode);
    input.setSensitivity(profile.sensitivity);
    audio.setMode(profile.audioMode);
    closeSettings();
    game.stopToMenu();
    ui.renderTitle(profile, false);
  },
});

// Expose debug helper for testing/verification cleanly
window.__swRaptor = {
  getProfile: () => profile,
  getGame: () => game,
  getUI: () => ui,
  HERO_SHIPS,
};

game.startLoop();
ui.updateMuteIcon(profile.audioMode);
ui.renderTitle(profile, hasSave);
