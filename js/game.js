// Star Wars: Rogue Raptor — Core Game Simulation & 2x Hyperrealistic Canvas Renderer
// Strictly enforces:
//   - All Hero weapons use Star Wars laser bolts / laser-haloed torpedoes & missiles (ZERO GREEN!)
//   - All Imperial enemy fire uses elongated Star Wars laser bolts in shades of Imperial GREEN!
//   - Hero Starfighter maneuverability & attack multipliers + forced Snowspeeder skin on Hoth Surface!

import {
  LOGICAL_WIDTH,
  LOGICAL_HEIGHT,
  DIFFICULTIES,
  HERO_BY_ID,
  ITEM_BY_ID,
  ENEMY_TYPES,
  SECTOR_BY_ID,
  SPECIAL_MODES,
  getWeaponTierStats,
} from './data.js?v=8';
import { BackdropCache } from './backdrop.js?v=8';
import { MAP_LAYOUTS } from './map_layouts.js?v=8';
import { LaunchCutscene } from './cutscene.js?v=8';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function rand(lo, hi) {
  return lo + Math.random() * (hi - lo);
}

function getShadowOffset(id, isBoss) {
  if (isBoss) return { ox: 26, oy: 34 };
  if (id === 'arquitens_cruiser' || id === 'gozanti_cruiser' || id === 'lambda_shuttle') return { ox: 20, oy: 26 };
  if (id === 'tie_bomber' || id === 'tie_defender') return { ox: 17, oy: 22 };
  return { ox: 14, oy: 18 };
}

export class RaptorGame {
  constructor(canvas, sprites, audio, input, hooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = sprites;
    this.audio = audio;
    this.input = input;
    this.hooks = hooks;
    this.backdrops = new BackdropCache();
    this.cutscene = new LaunchCutscene(sprites, this.backdrops, audio);

    this.state = 'idle'; // 'idle' | 'cutscene' | 'playing' | 'paused' | 'victory_delay' | 'dead_delay'
    this.specialMode = null; // null | 'survival' | 'boss_rush'
    this.survivalWave = 1;
    this.bossRushIdx = 0;
    this.profile = null;
    this.sector = null;
    this.waveDef = null;
    this.diff = DIFFICULTIES.veteran;
    this.activeShipId = 'xwing';
    this.activeShipDef = HERO_BY_ID.xwing;
    this.attackMult = 1.0;
    this.speedMult = 1.0;

    // Power Shunt, Signature Abilities, Barrel Roll & Combo State
    this.powerMode = 'bal'; // 'bal' | 'eng' | 'wpn' | 'shd'
    this.shieldRegenProg = 0;
    this.abilityCooldown = 0;
    this.abilityMaxCooldown = 14;
    this.xwingBarrageTimer = 0;
    this.phaseBoostTimer = 0;
    this.bwingOverdriveTimer = 0;
    this.towCable = null;
    this.sFoilTimer = 0;
    this.afterimages = [];
    this.comboMult = 1.0;
    this.comboTimer = 0;
    this.nextSquadId = 1;
    this.squadTrack = new Map();
    this.wingmen = [];
    this.wingmanTimer = 18;
    this.alliedEscort = null;
    this.aceSpawned = false;
    this.trenchWallsAlpha = 0;
    this.trenchDist = 10000;
    this.tieHowlCooldown = 0;
    this.weatherDrops = [];
    this.lightningAlpha = 0;
    this.bgFleetShots = [];
    this.fgObstacles = [];
    this.shockRings = [];
    this.cannonAlt = 0;

    this.scrollY = 0;
    this.scrollSpeed = 40;
    this.waveTime = 0;
    this.trenchAlertShown = false;
    this.bossSpawned = false;
    this.bossDefeated = false;
    this.endDelay = 0;
    this.screenShake = 0;
    this.flashAlpha = 0;
    this.flashColor = '255, 245, 215';
    this.hitstopTimer = 0;
    this.bombWave = null;

    this.player = null;
    this.enemies = [];
    this.dyingBosses = [];
    this.wrecks = [];
    this.playerBullets = [];
    this.enemyBullets = [];
    this.beams = [];
    this.muzzleFlashes = [];
    this.groundLights = [];
    this.explosions = [];
    this.particles = [];
    this.pickups = [];
    this.popups = [];
    this.lockedTargets = [];
    this.leftContrail = [];
    this.rightContrail = [];
    this.weaponTimers = {};

    this.airSpawnTimer = 1.0;
    this.groundSpawnTimer = 2.0;
    this.activeLayout = [];
    this.layoutCursor = 0;
    this.enemyFireStagger = 0;
    this.hudTick = 0;

    this.stats = {
      cashEarned: 0,
      airKills: 0,
      groundKills: 0,
      buildingsDestroyed: 0,
      damageTaken: 0,
    };

    this.lastTime = 0;
    this.rafId = null;
    this._loop = this._loop.bind(this);
  }

  startLoop() {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this._loop);
  }

  startWave(profile, sectorId, waveNum) {
    this.specialMode = null;
    const sec = SECTOR_BY_ID[sectorId];
    const wd = sec.waves[waveNum - 1];
    this._initMission(profile, sec, wd, true);
  }

  startSpecialMode(profile, modeId) {
    const mode = SPECIAL_MODES[modeId];
    if (!mode) return;
    this.specialMode = modeId;
    this.survivalWave = 1;
    this.bossRushIdx = 0;
    const fakeSector = {
      id: modeId,
      name: mode.title,
      short: modeId === 'survival' ? 'SURVIVAL' : 'BOSS RUSH',
      musicKey: modeId === 'boss_rush' ? 2 : 1,
      waves: [],
    };
    const fakeWave = modeId === 'survival'
      ? {
          wave: 1,
          mapId: mode.mapId,
          env: 'space',
          title: 'Galactic Survival',
          subtitle: 'Endless Imperial Waves',
          duration: 99999,
          bonus: 0,
          airPool: ['tie_fighter', 'tie_interceptor', 'tie_striker', 'tie_bomber', 'tie_advanced', 'tie_defender', 'gozanti_cruiser', 'arquitens_cruiser'],
          groundPool: ['reactor_node', 'lancer_frigate'],
          intensity: 1.4,
          fleetBattle: true,
          crawlLine: 'Survive escalating Imperial waves above Endor. Every wave cleared increases your credit multiplier!',
          comlinkIntro: { speaker: 'WEDGE', callsign: 'ROGUE LEADER', line: 'Imperial reinforcements incoming on all vectors! Hold the line as long as you can!' },
        }
      : {
          wave: 1,
          mapId: mode.mapId,
          env: 'space',
          title: 'Imperial Boss Rush',
          subtitle: '8 Capital Bosses Back-to-Back',
          duration: 3,
          bonus: 65000,
          airPool: ['tie_interceptor'],
          groundPool: [],
          intensity: 2.2,
          fleetBattle: true,
          boss: mode.bossOrder[0],
          crawlLine: 'Eight legendary Imperial capital ships and command walkers stand in your path. Destroy them all!',
          comlinkIntro: { speaker: 'ACKBAR', callsign: 'HOME ONE', line: 'Multiple Imperial capital signatures dropping out of hyperspace! Engage at will!' },
        };
    this._initMission(profile, fakeSector, fakeWave, true);
  }

  _initMission(profile, sector, waveDef, playCutscene = true) {
    this.profile = profile;
    this.sector = sector;
    this.waveDef = waveDef;
    this.diff = DIFFICULTIES[profile.difficulty] || DIFFICULTIES.veteran;

    // Resolve hero ship skin vs stats (Hoth Surface forces Snowspeeder skin while keeping full loadout!)
    const selectedShip = HERO_BY_ID[profile.selectedShip] || HERO_BY_ID.xwing;
    const isHothForced = this.waveDef.forcedShip === 'snowspeeder';
    this.activeShipId = isHothForced ? 'snowspeeder' : selectedShip.id;
    this.activeShipDef = HERO_BY_ID[this.activeShipId] || selectedShip;
    this.speedMult = isHothForced ? HERO_BY_ID.snowspeeder.speedMult : selectedShip.speedMult;
    this.attackMult = selectedShip.attackMult;

    this.backdrops.ensureLoaded(this.waveDef.mapId);

    this.scrollY = 0;
    // Calibrate planetary/trench scroll speed so the 4200px (1620 logical px travel) map lasts the ENTIRE mission without repeating ONCE!
    const nonRepeatSpd = Math.min(36, Math.max(24, 1580 / Math.max(36, this.waveDef.duration || 48)));
    this.scrollSpeed = this.waveDef.env === 'space' ? 32 : nonRepeatSpd;
    this.waveTime = 0;
    this.trenchAlertShown = false;
    this.trenchWallsAlpha = 0;
    this.trenchDist = 10000;
    this.bossSpawned = false;
    this.bossDefeated = false;
    this.endDelay = 0;
    this.screenShake = 0;
    this.flashAlpha = 0;
    this.flashColor = '255, 245, 215';
    this.hitstopTimer = 0;
    this.bombWave = null;

    this.powerMode = 'bal';
    this.shieldRegenProg = 0;
    this.abilityMaxCooldown = this.activeShipDef.abilityCooldown || 14;
    this.abilityCooldown = 0;
    this.xwingBarrageTimer = 0;
    this.phaseBoostTimer = 0;
    this.bwingOverdriveTimer = 0;
    this.towCable = null;
    this.sFoilTimer = 0.6;
    this.afterimages = [];
    this.comboMult = 1.0;
    this.comboTimer = 0;
    this.nextSquadId = 1;
    this.squadTrack = new Map();
    this.wingmen = [];
    this.wingmanTimer = 16;
    this.aceSpawned = false;
    this.tieHowlCooldown = 1.5;
    this.lightningAlpha = 0;
    this.bgFleetShots = [];
    this.shockRings = [];
    this.cannonAlt = 0;

    // Allied Escort Ship (Tantive IV CR90 Corvette / Hoth GR-75 Transport)
    this.alliedEscort = this.waveDef.hasEscort
      ? {
          kind: this.waveDef.hasEscort,
          name: this.waveDef.hasEscort === 'corvette' ? 'TANTIVE IV' : 'GR-75 TRANSPORT',
          x: LOGICAL_WIDTH * 0.5,
          y: LOGICAL_HEIGHT - 125,
          hp: 220,
          maxHp: 220,
          flash: 0,
          dead: false,
          fireTimer: 1.4,
        }
      : null;

    // Atmospheric Weather Particles (Snow / Rain / Embers / Haze)
    this.weatherDrops = [];
    const wx = this.waveDef.weather;
    if (wx) {
      const cnt = wx === 'snow' ? 68 : wx === 'rain' ? 58 : wx === 'embers' ? 40 : 22;
      for (let i = 0; i < cnt; i++) {
        this.weatherDrops.push({
          x: rand(0, LOGICAL_WIDTH),
          y: rand(0, LOGICAL_HEIGHT),
          spd: wx === 'rain' ? rand(240, 340) : wx === 'snow' ? rand(55, 115) : wx === 'embers' ? -rand(32, 68) : rand(24, 48),
          vx: wx === 'snow' ? rand(-26, -8) : wx === 'rain' ? -42 : rand(-14, 14),
          size: wx === 'snow' ? rand(1.4, 3.2) : wx === 'embers' ? rand(1.5, 3.2) : rand(1.2, 2.2),
        });
      }
    }

    // Foreground Parallax Asteroids / Shipyard Girders
    this.fgObstacles = [];
    if (this.waveDef.asteroids) {
      for (let i = 0; i < 6; i++) {
        this.fgObstacles.push({
          x: rand(12, LOGICAL_WIDTH - 12),
          y: rand(-120, LOGICAL_HEIGHT),
          r: rand(11, 22),
          rot: rand(0, Math.PI * 2),
          spin: rand(-0.7, 0.7),
          spd: rand(72, 110),
          isGirder: this.waveDef.mapId === 'kuat_shipyards',
        });
      }
    }

    this.enemies = [];
    this.dyingBosses = [];
    this.wrecks = [];
    this.playerBullets = [];
    this.enemyBullets = [];
    this.beams = [];
    this.muzzleFlashes = [];
    this.groundLights = [];
    this.explosions = [];
    this.particles = [];
    this.pickups = [];
    this.popups = [];
    this.lockedTargets = [];
    this.leftContrail = [];
    this.rightContrail = [];
    this.weaponTimers = {};

    this.stats = {
      cashEarned: 0,
      airKills: 0,
      groundKills: 0,
      buildingsDestroyed: 0,
      damageTaken: 0,
      squadWipes: 0,
      escortSurvived: Boolean(this.alliedEscort),
    };

    this.player = {
      x: LOGICAL_WIDTH / 2,
      y: LOGICAL_HEIGHT - 74,
      w: 22,
      h: 26,
      bank: 0,
      bankSmooth: 0,
      hull: Math.max(20, profile.hull),
      maxHull: 100,
      shields: profile.shields,
      shieldHitFlash: 0,
      invuln: 1.5,
      hitFlash: 0,
      thrusterAnim: 0,
      damageSmokeTimer: 0,
      rollTimer: 0,
      rollCooldown: 0,
    };

    this.airSpawnTimer = 0.85;
    this.groundSpawnTimer = 2.0;
    this.activeLayout = this.specialMode ? [] : (MAP_LAYOUTS[this.waveDef.mapId] || []);
    this.layoutCursor = 0;
    this.enemyFireStagger = 0;
    this.input.reset();

    const beginCombat = () => {
      this.state = 'playing';
      this.sFoilTimer = 0.6;
      this.hooks.onCutsceneState?.(false);
      this.audio.startMusic(this.sector.musicKey, this.specialMode === 'boss_rush');
      const hint = isHothForced
        ? 'T-47 SNOWSPEEDER • USE [F] TOW-CABLE ON WALKERS • [R] ROLL'
        : (this.waveDef.bossNote || 'ALL WINGS REPORT IN • [1/2/3] POWER • [F] ABILITY • [R] ROLL');
      this.hooks.onBanner?.(
        `${this.sector.short} • ${this.waveDef.subtitle.toUpperCase()}`,
        this.waveDef.title.toUpperCase(),
        hint,
        2.5
      );
      if (this.waveDef.comlinkIntro) {
        const c = this.waveDef.comlinkIntro;
        this.hooks.onComlink?.(c.speaker, c.callsign, c.line, 4.4);
      }
      this._emitHud();
    };

    if (playCutscene) {
      this.state = 'cutscene';
      this.hooks.onCutsceneState?.(true);
      this.cutscene.start(this.sector, this.waveDef, this.activeShipId, beginCombat);
    } else {
      beginCombat();
    }
  }

  skipCutscene() {
    if (this.state === 'cutscene') {
      this.cutscene.skip();
    }
  }

  setPowerMode(mode) {
    if (this.state !== 'playing') return;
    const order = ['bal', 'eng', 'wpn', 'shd'];
    if (mode === 'cycle') {
      this.powerMode = order[(order.indexOf(this.powerMode) + 1) % order.length];
    } else if (order.includes(mode)) {
      this.powerMode = this.powerMode === mode ? 'bal' : mode;
    }
    this.audio.playUiClick();
    const labels = {
      bal: 'POWER BALANCED',
      eng: 'POWER TO ENGINES (+22% SPEED)',
      wpn: 'POWER TO LASERS (+20% FIRE / +15% DMG)',
      shd: 'POWER TO SHIELDS (RECHARGING)',
    };
    this.popups.push({
      x: this.player.x,
      y: this.player.y - 24,
      text: labels[this.powerMode],
      life: 1.0,
      maxLife: 1.0,
      color: this.powerMode === 'wpn' ? '#ff6a42' : this.powerMode === 'shd' ? '#3ee6ff' : '#ffd86b',
    });
    this._emitHud();
  }

  triggerBarrelRoll() {
    if (this.state !== 'playing' || !this.player) return false;
    if (this.player.rollCooldown > 0 || this.player.rollTimer > 0) return false;
    this.player.rollTimer = 0.48;
    this.player.rollCooldown = this.powerMode === 'eng' ? 2.4 : 3.2;
    this.player.invuln = Math.max(this.player.invuln, 0.52);
    this.audio.playBarrelRoll();
    this._spawnSparks(this.player.x, this.player.y, '#6fe8ff', 8);
    this._emitHud();
    return true;
  }

  triggerShipAbility() {
    if (this.state !== 'playing' || !this.player || this.abilityCooldown > 0) return false;
    const p = this.player;
    this.abilityCooldown = this.abilityMaxCooldown;
    this.audio.playAbility();

    if (this.activeShipId === 'xwing') {
      this.xwingBarrageTimer = 4.0;
      this.hooks.onComlink?.('R2-D2', 'ASTROMECH', 'S-Foils overcharged! Quad-Lock Laser Barrage active!', 2.6);
    } else if (this.activeShipId === 'ywing') {
      const dmg = Math.round(58 * this.attackMult);
      for (const a of [-0.42, -0.21, 0, 0.21, 0.42]) {
        this.playerBullets.push({
          x: p.x + Math.sin(a) * 14,
          y: p.y - 10,
          vx: Math.sin(a) * 195,
          vy: -Math.cos(a) * 285,
          dmg,
          target: 'both',
          kind: 'ion',
          stun: 3.8,
          r: 7,
        });
      }
      this.screenShake = Math.max(this.screenShake, 5);
      this.hooks.onComlink?.('GOLD FIVE', 'Y-WING BOMBER', 'Ion carpet away! Imperial systems are fried!', 2.6);
    } else if (this.activeShipId === 'awing') {
      this.phaseBoostTimer = 2.4;
      p.invuln = Math.max(p.invuln, 1.15);
      this.hooks.onComlink?.('GREEN LEADER', 'RZ-1 INTERCEPTOR', 'Sublight injectors maxed—breaking radar lock!', 2.4);
    } else if (this.activeShipId === 'bwing') {
      this.bwingOverdriveTimer = 2.1;
      this.screenShake = Math.max(this.screenShake, 6);
      this.hooks.onComlink?.('BLADE LEADER', 'B-WING PROTOTYPE', 'Composite beam online—cut right through their hull!', 2.6);
    } else if (this.activeShipId === 'snowspeeder') {
      const tgt = this._findNearestTarget('ground', 360) || this._findNearestTarget('both', 360);
      if (tgt) {
        this.towCable = { target: tgt, timer: 1.5, angle: 0 };
        const dmg = Math.round(195 * this.attackMult);
        this._damageEnemy(tgt, dmg, false);
        tgt.stunTimer = Math.max(tgt.stunTimer || 0, 2.5);
        this.screenShake = Math.max(this.screenShake, 7);
        this.hooks.onComlink?.('DAK', 'ROGUE GUNNER', 'Harpoon connected! Tow-cable wrapped—that armor is going down!', 3.0);
      } else {
        this.abilityCooldown = 3;
        this.popups.push({ x: p.x, y: p.y - 20, text: 'NO TARGET IN RANGE', life: 0.9, maxLife: 0.9, color: '#ff9068' });
      }
    }
    this._emitHud();
    return true;
  }

  pause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      this.input.reset();
    }
  }

  resume() {
    if (this.state === 'paused') {
      this.state = 'playing';
      this.lastTime = performance.now();
    }
  }

  stopToMenu() {
    this.state = 'idle';
    this.cutscene.active = false;
    this.hooks.onCutsceneState?.(false);
    this.input.reset();
    this.audio.stopMusic();
  }

  // Star Wars Seismic Charge! Blue-white horizontal sonic slice + expanding shock ring
  triggerMegaBomb() {
    if (this.state !== 'playing' || !this.profile || this.profile.bombs <= 0) return false;
    this.profile.bombs -= 1;
    this.audio.playMegaBomb();
    this.screenShake = 15;
    this.flashAlpha = 0.85;
    this.flashColor = '140, 225, 255';
    this.hitstopTimer = 0.04;
    this.bombWave = { x: this.player.x, y: this.player.y, r: 8, maxR: 420, age: 0 };
    this._addGroundLight(this.player.x, this.player.y, 195, 'rgba(72, 205, 255, 0.8)', 0.6);
    this.enemyBullets = [];

    for (const e of this.enemies) {
      if (e.dead || e.y < -40 || e.y > LOGICAL_HEIGHT + 40) continue;
      if (e.isBoss) {
        // Bosses & mini-bosses are strictly invulnerable until fully in view!
        if (!e.inView) continue;
        this._damageEnemy(e, Math.round(270 * this.attackMult), true);
        if (e.turrets) {
          for (const t of e.turrets) {
            if (!t.dead) {
              t.hp -= Math.round(185 * this.attackMult);
              if (t.hp <= 0) this._destroyBossTurret(e, t);
            }
          }
        }
      } else {
        this._damageEnemy(e, 9999, true);
      }
    }
    this._emitHud();
    return true;
  }

  _addGroundLight(x, y, r, color, life = 0.16) {
    if (this.groundLights.length > 36) this.groundLights.shift();
    this.groundLights.push({ x, y, r, color, life, maxLife: life });
  }

  _loop(now) {
    this.rafId = requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.state === 'idle') {
      this.scrollY += 16 * dt;
      this._renderBackdropIdle();
      return;
    }

    if (this.state === 'cutscene') {
      this.cutscene.update(dt);
      const S = this.sprites.scale || 2;
      this.cutscene.render(this.ctx, LOGICAL_WIDTH * S, LOGICAL_HEIGHT * S);
      return;
    }

    if (this.state === 'paused') {
      this._render();
      return;
    }

    this._update(dt);
    this._render();
  }

  _update(dt) {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    if (this.waveDef?.env !== 'space') {
      // Smoothly advance through the 4200px non-repeating map and hold steadily at the Imperial Citadel/Dam/Core (scrollY = 1620)!
      const maxLogicalScroll = 1620;
      if (this.bossSpawned) {
        this.scrollSpeed = Math.max(0, this.scrollSpeed - 22 * dt);
      }
      this.scrollY = Math.min(maxLogicalScroll, this.scrollY + this.scrollSpeed * dt);
    } else {
      this.scrollY += this.scrollSpeed * dt;
    }
    this.waveTime += dt;
    if (this.enemyFireStagger > 0) this.enemyFireStagger = Math.max(0, this.enemyFireStagger - dt);
    if (this.tieHowlCooldown > 0) this.tieHowlCooldown = Math.max(0, this.tieHowlCooldown - dt);
    if (this.sFoilTimer > 0) this.sFoilTimer = Math.max(0, this.sFoilTimer - dt);
    if (this.abilityCooldown > 0) this.abilityCooldown = Math.max(0, this.abilityCooldown - dt);
    if (this.xwingBarrageTimer > 0) this.xwingBarrageTimer = Math.max(0, this.xwingBarrageTimer - dt);
    if (this.phaseBoostTimer > 0) this.phaseBoostTimer = Math.max(0, this.phaseBoostTimer - dt);
    if (this.bwingOverdriveTimer > 0) this.bwingOverdriveTimer = Math.max(0, this.bwingOverdriveTimer - dt);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.comboMult = 1.0;
    }
    if (this.lightningAlpha > 0) this.lightningAlpha = Math.max(0, this.lightningAlpha - 2.8 * dt);

    // Power-to-Shields recharge mechanic (+1 Shield every ~15s while SHD mode active)
    if (this.state === 'playing' && this.player && this.powerMode === 'shd' && this.player.shields < 5) {
      this.shieldRegenProg += dt * 6.8;
      if (this.shieldRegenProg >= 100) {
        this.shieldRegenProg = 0;
        this.player.shields += 1;
        this.profile.shields = this.player.shields;
        this.audio.playDroidChirp();
        this.popups.push({ x: this.player.x, y: this.player.y - 18, text: 'R2: +1 SHIELD', life: 1.0, maxLife: 1.0, color: '#3ee6ff' });
      }
    }

    // Update Snowspeeder Harpoon Tow-Cable tether
    if (this.towCable) {
      this.towCable.timer -= dt;
      this.towCable.angle += dt * 11;
      if (this.towCable.timer <= 0 || !this.towCable.target || this.towCable.target.dead) {
        this.towCable = null;
      }
    }

    // Update A-Wing phase afterimages & concentric heat shock rings
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }
    for (let i = this.shockRings.length - 1; i >= 0; i--) {
      const sr = this.shockRings[i];
      sr.age += dt;
      sr.r += sr.spd * dt;
      if (sr.age >= sr.dur) this.shockRings.splice(i, 1);
    }

    // Update Weather Particles (Hoth snow, Aldhani/Mandalore rain+lightning, Sullust embers)
    if (this.weatherDrops.length > 0) {
      const wx = this.waveDef?.weather;
      if (wx === 'rain' && Math.random() < 0.004) this.lightningAlpha = 0.42;
      for (const d of this.weatherDrops) {
        d.x += d.vx * dt;
        d.y += d.spd * dt;
        if (d.y > LOGICAL_HEIGHT + 12) { d.y = -10; d.x = rand(0, LOGICAL_WIDTH); }
        if (d.y < -12) { d.y = LOGICAL_HEIGHT + 10; d.x = rand(0, LOGICAL_WIDTH); }
        if (d.x < -10) d.x = LOGICAL_WIDTH + 8;
        if (d.x > LOGICAL_WIDTH + 10) d.x = -8;
      }
    }

    // Distant background Star Wars capital fleet skirmishes on epic space maps
    if (this.waveDef?.fleetBattle) {
      if (Math.random() < 0.16 && this.bgFleetShots.length < 18) {
        const fromLeft = Math.random() < 0.5;
        this.bgFleetShots.push({
          x: fromLeft ? rand(10, 65) : rand(LOGICAL_WIDTH - 65, LOGICAL_WIDTH - 10),
          y: rand(35, LOGICAL_HEIGHT * 0.65),
          vx: (fromLeft ? 1 : -1) * rand(110, 175),
          vy: rand(-22, 22),
          color: fromLeft ? '#ff3a3a' : '#38ff5a',
          life: rand(0.45, 0.85),
        });
      }
      for (let i = this.bgFleetShots.length - 1; i >= 0; i--) {
        const s = this.bgFleetShots[i];
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        s.life -= dt;
        if (s.life <= 0) this.bgFleetShots.splice(i, 1);
      }
    }

    // Foreground parallax asteroids / shipyard girders (visual depth layer)
    for (const ob of this.fgObstacles) {
      ob.y += ob.spd * dt;
      ob.rot += ob.spin * dt;
      if (ob.y > LOGICAL_HEIGHT + 55) {
        ob.y = -55;
        ob.x = rand(12, LOGICAL_WIDTH - 12);
      }
    }

    // Allied Wingmen Fly-Bys (Red Two & Red Three swooping in to assist!)
    if (this.state === 'playing' && !this.specialMode) {
      this.wingmanTimer -= dt;
      if (this.wingmanTimer <= 0 && !this.bossSpawned) {
        this.wingmanTimer = 24;
        const wingId = this.activeShipId === 'snowspeeder' ? 'snowspeeder' : 'xwing';
        this.wingmen.push(
          { shipId: wingId, x: 42, y: LOGICAL_HEIGHT + 30, vy: -125, fireTimer: 0.25 },
          { shipId: wingId, x: LOGICAL_WIDTH - 42, y: LOGICAL_HEIGHT + 48, vy: -125, fireTimer: 0.35 }
        );
        this.hooks.onComlink?.('WEDGE', 'RED TWO', 'Copy Rogue Leader—swooping in on your flanks to clear the skies!', 2.8);
      }
    }
    for (let i = this.wingmen.length - 1; i >= 0; i--) {
      const wm = this.wingmen[i];
      wm.y += wm.vy * dt;
      wm.fireTimer -= dt;
      if (wm.fireTimer <= 0 && wm.y > 40 && wm.y < LOGICAL_HEIGHT - 30) {
        wm.fireTimer = 0.24;
        this.playerBullets.push(
          { x: wm.x - 8, y: wm.y - 10, vx: 0, vy: -420, dmg: Math.round(14 * this.attackMult), target: 'both', kind: 'laser', r: 3 },
          { x: wm.x + 8, y: wm.y - 10, vx: 0, vy: -420, dmg: Math.round(14 * this.attackMult), target: 'both', kind: 'laser', r: 3 }
        );
      }
      if (wm.y < -50) this.wingmen.splice(i, 1);
    }

    // Allied Escort Corvette / Transport (Tantive IV & Hoth Escape)
    if (this.alliedEscort && !this.alliedEscort.dead) {
      const es = this.alliedEscort;
      if (es.flash > 0) es.flash = Math.max(0, es.flash - dt);
      es.x = LOGICAL_WIDTH * 0.5 + Math.sin(this.waveTime * 0.42) * 58;
      es.y = LOGICAL_HEIGHT - 132 + Math.cos(this.waveTime * 0.6) * 8;
      es.fireTimer -= dt;
      if (this.state === 'playing' && es.fireTimer <= 0) {
        es.fireTimer = 1.1;
        this.playerBullets.push({ x: es.x, y: es.y - 26, vx: 0, vy: -380, dmg: 16, target: 'both', kind: 'laser', r: 3.2 });
      }
    }

    // Mid-mission dramatic Star Wars callouts & Canyon Walls + Distance Countdown on Trench / DS2 runs
    if (this.waveDef?.env === 'trench') {
      const trenchStart = this.waveDef.duration * 0.46;
      if (this.waveTime > trenchStart) {
        this.trenchWallsAlpha = clamp((this.waveTime - trenchStart) / 1.4, 0, 1);
        const remFrac = clamp(1 - (this.waveTime - trenchStart) / Math.max(1, this.waveDef.duration - trenchStart), 0, 1);
        this.trenchDist = Math.max(0, Math.round(remFrac * 10000));
      }
      if (!this.trenchAlertShown && this.waveTime > trenchStart) {
        this.trenchAlertShown = true;
        if (this.waveDef.mapId === 'death_star_trench') {
          this.hooks.onBanner?.('RED LEADER', 'STAY ON TARGET', 'DIVING DOWN THE EQUATORIAL TRENCH • WATCH FOR TIE ADVANCED', 2.2);
          this.hooks.onComlink?.('OBI-WAN', 'FORCE SPIRIT', 'Use the Force, Luke. Let go—trust your feelings down the trench!', 3.8);
        } else {
          this.hooks.onBanner?.('GOLD LEADER', 'ENTERING SUPERSTRUCTURE', 'HEADING FOR THE MAIN REACTOR CORE', 2.2);
          this.hooks.onComlink?.('LANDO', 'MILLENNIUM FALCON', 'Watch those superstructure pylons! We’re splitting up to head for the core!', 3.6);
        }
      }
    }

    if (this.screenShake > 0) this.screenShake = Math.max(0, this.screenShake - 28 * dt);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - 2.4 * dt);

    if (this.bombWave) {
      this.bombWave.age += dt;
      this.bombWave.r += 720 * dt;
      if (this.bombWave.r >= this.bombWave.maxR) this.bombWave = null;
    }

    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      const w = this.wrecks[i];
      w.y += this.scrollSpeed * dt;
      w.age += dt;
      if (w.kind === 'oil_fire' && Math.random() < 0.25) {
        this.particles.push({
          x: w.x + rand(-7, 7),
          y: w.y + rand(-5, 5),
          vx: rand(-6, 6),
          vy: -rand(12, 26),
          life: 0.45,
          maxLife: 0.45,
          size: rand(4, 7),
          smoke: true,
          color: '#191b20',
        });
      }
      if (w.y > LOGICAL_HEIGHT + 45) this.wrecks.splice(i, 1);
    }

    // Staggered dramatic boss chain-destruction
    for (let i = this.dyingBosses.length - 1; i >= 0; i--) {
      const db = this.dyingBosses[i];
      db.age += dt;
      db.y += 14 * dt;
      db.blastTimer -= dt;
      if (db.blastTimer <= 0) {
        db.blastTimer = 0.14;
        const bx = db.x + rand(-db.w * 0.42, db.w * 0.42);
        const by = db.y + rand(-db.h * 0.42, db.h * 0.42);
        this._spawnExplosion(bx, by, rand(1.0, 1.55), true);
        this._addGroundLight(bx, by, 72, 'rgba(255, 145, 45, 0.65)', 0.28);
        this.audio.playExplosion(true);
        this.screenShake = Math.max(this.screenShake, 7.5);
      }
      if (db.age >= db.dur) {
        this._spawnExplosion(db.x, db.y, 2.8, true);
        this._addGroundLight(db.x, db.y, 165, 'rgba(255, 180, 75, 0.9)', 0.55);
        this.flashAlpha = 0.72;
        this.flashColor = '255, 235, 195';
        this.screenShake = 15;
        this.audio.playExplosion(true);
        this.dyingBosses.splice(i, 1);
        this.bossDefeated = true;
      }
    }

    this.beams = [];
    this.lockedTargets = [];

    if (this.state === 'playing') {
      this._updatePlayer(dt);
      this._updateAutofire(dt);
      this._updateSpawners(dt);
    }

    this._updatePlayerBullets(dt);
    this._updateEnemies(dt);
    this._updateEnemyBullets(dt);
    this._updatePickups(dt);
    this._updateParticles(dt);

    if (this.state === 'playing') {
      if (this.specialMode === 'survival') {
        const nextThresh = this.survivalWave * 28;
        if (this.waveTime >= nextThresh) {
          this.survivalWave += 1;
          this.waveDef.intensity = Math.min(5.2, 1.4 + this.survivalWave * 0.35);
          const waveBonus = this.survivalWave * 4500;
          this._awardCash(waveBonus, LOGICAL_WIDTH / 2, LOGICAL_HEIGHT * 0.35);
          this.hooks.onBanner?.('SURVIVAL WAVE', `WAVE ${this.survivalWave}`, `ESCALATION BONUS +${waveBonus.toLocaleString()} CR`, 2.0);
          if (this.survivalWave % 3 === 0) {
            const bosses = SPECIAL_MODES.boss_rush.bossOrder;
            this._spawnBoss(bosses[(Math.floor(this.survivalWave / 3) - 1) % bosses.length]);
          }
        }
      } else if (this.specialMode === 'boss_rush') {
        if (this.bossSpawned && this.bossDefeated && this.dyingBosses.length === 0) {
          this.bossRushIdx += 1;
          const order = SPECIAL_MODES.boss_rush.bossOrder;
          if (this.bossRushIdx >= order.length) {
            this._beginVictory();
          } else {
            this.bossSpawned = false;
            this.bossDefeated = false;
            this.waveDef.boss = order[this.bossRushIdx];
            this.waveDef.duration = this.waveTime + 2.4;
            this.player.hull = Math.min(100, this.player.hull + 30);
            this.audio.playDroidChirp();
            this.hooks.onComlink?.('R2-D2', 'ASTROMECH', `Boss defeated! Hull patched +30%. Next capital target inbound (${this.bossRushIdx + 1}/${order.length})!`, 3.0);
          }
        }
      } else {
        const timeDone = this.waveTime >= this.waveDef.duration;
        if (this.waveDef.boss) {
          if (this.bossSpawned && this.bossDefeated && this.dyingBosses.length === 0) {
            this._beginVictory();
          }
        } else if (timeDone && this.enemies.length === 0) {
          this._beginVictory();
        }
      }
    } else if (this.state === 'victory_delay') {
      this.player.y -= 115 * dt;
      this.endDelay -= dt;
      if (this.endDelay <= 0) this._finishWave(true);
    } else if (this.state === 'dead_delay') {
      this.endDelay -= dt;
      if (this.endDelay <= 0) this._finishWave(false);
    }

    this.hudTick += dt;
    if (this.hudTick >= 0.08) {
      this.hudTick = 0;
      this._emitHud();
    }
  }

  _beginVictory() {
    this.state = 'victory_delay';
    this.endDelay = 1.9;
    this.enemyBullets = [];
    this.audio.stopMusic();
    this.audio.playVictory();
    this.hooks.onBanner?.(
      'MISSION ACCOMPLISHED',
      `${this.waveDef.title.toUpperCase()} CLEARED`,
      `ALLIANCE BOUNTY +$${this.waveDef.bonus.toLocaleString()}`,
      1.9
    );
  }

  _finishWave(victory) {
    this.state = 'idle';
    this.input.reset();
    let escortBonus = 0;
    if (victory) {
      if (this.alliedEscort && !this.alliedEscort.dead) {
        escortBonus = 12000;
        this.stats.escortSurvived = true;
      } else {
        this.stats.escortSurvived = false;
      }
      this.profile.cash += this.waveDef.bonus + escortBonus;
      this.stats.cashEarned += this.waveDef.bonus + escortBonus;
      this.profile.hull = Math.max(20, Math.round(this.player.hull));
    } else {
      this.profile.hull = 50;
    }
    this.profile.shields = this.player.shields;

    // 3-Star Commendation Medals: Cleared, Ace Pilot (low damage), Destruction Specialist
    const medals = victory
      ? {
          cleared: true,
          ace: this.stats.damageTaken < 30,
          destruction: (this.stats.groundKills + this.stats.buildingsDestroyed >= 4) || this.stats.airKills >= 16,
        }
      : { cleared: false, ace: false, destruction: false };
    const starCount = (medals.cleared ? 1 : 0) + (medals.ace ? 1 : 0) + (medals.destruction ? 1 : 0);

    this.hooks.onWaveEnd?.({
      victory,
      specialMode: this.specialMode,
      survivalWave: this.survivalWave,
      sectorId: this.sector.id,
      wave: this.waveDef.wave,
      title: this.waveDef.title,
      stats: { ...this.stats },
      bonus: victory ? this.waveDef.bonus + escortBonus : 0,
      escortBonus,
      medals,
      starCount,
    });
  }

  _updatePlayer(dt) {
    const p = this.player;
    const move = this.input.consumeMovement(dt);
    // Apply Hero Starfighter maneuverability + Power-to-Engines (+22%) + A-Wing Phase Boost (+38%)
    const powerSpd = this.powerMode === 'eng' ? 1.22 : 1.0;
    const phaseSpd = this.phaseBoostTimer > 0 ? 1.38 : 1.0;
    const effSpd = this.speedMult * powerSpd * phaseSpd;
    const minX = this.trenchWallsAlpha > 0.35 ? 30 : 16;
    const maxX = this.trenchWallsAlpha > 0.35 ? LOGICAL_WIDTH - 30 : LOGICAL_WIDTH - 16;
    p.x = clamp(p.x + move.dx * effSpd, minX, maxX);
    p.y = clamp(p.y + move.dy * effSpd, 48, LOGICAL_HEIGHT - 44);

    if (p.rollTimer > 0) p.rollTimer = Math.max(0, p.rollTimer - dt);
    if (p.rollCooldown > 0) p.rollCooldown = Math.max(0, p.rollCooldown - dt);

    if (this.phaseBoostTimer > 0 && Math.random() < 0.65) {
      this.afterimages.push({ x: p.x, y: p.y, bank: p.bank, life: 0.24, maxLife: 0.24 });
    }

    p.bankSmooth += (move.vxNorm * 2.2 - p.bankSmooth) * Math.min(1, dt * 14);
    p.bank = clamp(Math.round(p.bankSmooth), -2, 2);

    p.thrusterAnim += dt * 24;
    if (p.invuln > 0) p.invuln = Math.max(0, p.invuln - dt);
    if (p.hitFlash > 0) p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (p.shieldHitFlash > 0) p.shieldHitFlash = Math.max(0, p.shieldHitFlash - dt);

    // Wingtip atmospheric contrails (only on atmospheric surface planets!)
    const isAtmo = this.waveDef?.env === 'surface';
    const bankMag = Math.abs(p.bankSmooth);
    const wingSpan = 16 * (1 - Math.abs(p.bank) * 0.1);
    const activeAlpha = isAtmo && bankMag > 0.45 ? clamp((bankMag - 0.45) * 0.55, 0, 0.42) : 0;
    this.leftContrail.push({ x: p.x - wingSpan, y: p.y + 8, a: activeAlpha });
    this.rightContrail.push({ x: p.x + wingSpan, y: p.y + 8, a: activeAlpha });
    if (this.leftContrail.length > 14) this.leftContrail.shift();
    if (this.rightContrail.length > 14) this.rightContrail.shift();
    for (let i = 0; i < this.leftContrail.length; i++) {
      this.leftContrail[i].y += 72 * dt;
      this.rightContrail[i].y += 72 * dt;
      this.leftContrail[i].a *= 0.88;
      this.rightContrail[i].a *= 0.88;
    }

    // Progressive battle damage smoke below 50% hull
    if (p.hull < 50) {
      p.damageSmokeTimer -= dt;
      if (p.damageSmokeTimer <= 0) {
        p.damageSmokeTimer = p.hull < 25 ? 0.055 : 0.11;
        this.particles.push({
          x: p.x + rand(-5, 5),
          y: p.y + 8,
          vx: rand(-14, 14),
          vy: rand(42, 75),
          life: 0.45,
          maxLife: 0.45,
          size: p.hull < 25 ? 6 : 4,
          smoke: true,
          color: '#181a1f',
        });
        if (p.hull < 30 && Math.random() < 0.45) {
          this._spawnSparks(p.x + rand(-6, 6), p.y + 2, '#ffae36', 2);
        }
      }
    }

    // Subtle ion-engine heat haze
    if (Math.random() < 0.3) {
      this.particles.push({
        x: p.x + rand(-4, 4),
        y: p.y + 20,
        vx: rand(-5, 5),
        vy: rand(55, 90),
        life: 0.2,
        maxLife: 0.2,
        size: rand(3.5, 5.5),
        haze: true,
      });
    }
  }

  _updateAutofire(dt) {
    const p = this.player;
    const prof = this.profile;

    // Lock-on reticle highlights (strictly NO green on hero HUD!)
    const secId = prof.activeSecondary;
    if (secId === 'concussion_a2g') {
      const tgt = this._findNearestTarget('ground', 360);
      if (tgt) this.lockedTargets.push({ e: tgt, color: '#ffb636', label: 'A2G' });
    } else if (secId === 'auto_laser') {
      const tgt = this._findNearestTarget('air', 380);
      if (tgt) this.lockedTargets.push({ e: tgt, color: '#ff4242', label: 'LOCK' });
    } else if (secId === 'auto_plasma') {
      const tgt = this._findNearestTarget('air', 380);
      if (tgt) this.lockedTargets.push({ e: tgt, color: '#ffaa28', label: 'LOCK' });
    } else if (secId === 'concussion_a2a') {
      const tgt = this._findNearestTarget('air', 380);
      if (tgt) this.lockedTargets.push({ e: tgt, color: '#3ee6ff', label: 'A2A' });
    }

    // B-Wing Composite Overdrive continuous crimson-gold superbeam!
    if (this.bwingOverdriveTimer > 0) {
      const ovDmg = Math.max(12, Math.round(32 * this.attackMult));
      this._firePiercingBeam(p.x, p.y - 16, 18, ovDmg, '#ff3458', '#fff2cc', 11);
      this._addGroundLight(p.x, p.y - 80, 95, 'rgba(255, 76, 48, 0.34)', 0.08);
    }

    const wpnCdMult = this.powerMode === 'wpn' ? 0.82 : 1.0;

    for (const wid of prof.ownedPrimary) {
      const def = ITEM_BY_ID[wid];
      if (!def) continue;
      const tier = prof.weaponTiers?.[wid] || 1;
      const tStats = getWeaponTierStats(def, tier);
      const barrageBoost = wid === 'laser_cannons' && this.xwingBarrageTimer > 0 ? 0.62 : 1.0;
      this.weaponTimers[wid] = (this.weaponTimers[wid] || 0) - dt;
      if (this.weaponTimers[wid] <= 0) {
        this.weaponTimers[wid] = tStats.cooldown * wpnCdMult * barrageBoost;
        this._fireWeapon(wid, { ...def, damage: tStats.damage }, p);
      }
    }

    if (secId && prof.ownedSecondary.includes(secId)) {
      const def = ITEM_BY_ID[secId];
      if (def) {
        const tier = prof.weaponTiers?.[secId] || 1;
        const tStats = getWeaponTierStats(def, tier);
        this.weaponTimers[secId] = (this.weaponTimers[secId] || 0) - dt;
        if (this.weaponTimers[secId] <= 0) {
          this.weaponTimers[secId] = tStats.cooldown * wpnCdMult;
          this._fireWeapon(secId, { ...def, damage: tStats.damage }, p);
        }
      }
    }
  }

  _findNearestTarget(layerFilter, maxDist = 420) {
    const p = this.player;
    let best = null;
    let bestD = maxDist;
    for (const e of this.enemies) {
      if (e.dead || e.y < -10 || e.y > LOGICAL_HEIGHT - 10) continue;
      if (e.isBoss && !e.inView) continue;
      if (layerFilter === 'air' && e.layer !== 'air' && !e.isBoss) continue;
      if (layerFilter === 'ground' && e.layer !== 'ground' && !e.isBoss) continue;
      // On bosses with active hardpoints, lock homing weapons cleanly onto the nearest intact anatomical hardpoint!
      if (e.isBoss && e.turrets) {
        let foundHp = false;
        for (const t of e.turrets) {
          if (t.dead) continue;
          foundHp = true;
          const tx = e.x + t.ox;
          const ty = e.y + t.oy;
          const d = Math.hypot(tx - p.x, ty - p.y);
          if (d < bestD) {
            bestD = d;
            best = { x: tx, y: ty, w: (t.r || 16) * 2, h: (t.r || 16) * 2, dead: false, isHardpoint: true };
          }
        }
        if (foundHp) continue;
        // All hardpoints destroyed -> lock directly onto boss Main Core!
        const cx = e.x + (e.coreOffset?.ox || 0);
        const cy = e.y + (e.coreOffset?.oy || 0);
        const d = Math.hypot(cx - p.x, cy - p.y);
        if (d < bestD) {
          bestD = d;
          best = { x: cx, y: cy, w: 34, h: 34, dead: false };
        }
        continue;
      }
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = e;
      }
    }
    return best;
  }

  _fireWeapon(id, def, p) {
    // Apply Hero Starfighter attack multiplier + Power-to-Weapons (+15%)!
    const wpnDmgMult = this.powerMode === 'wpn' ? 1.15 : 1.0;
    const dmg = Math.max(1, Math.round(def.damage * this.attackMult * wpnDmgMult));
    const shipDef = this.activeShipDef || HERO_BY_ID.xwing;

    switch (id) {
      // 1. Laser Cannons — Wingtip-aligned Star Wars RED laser bolts (ZERO green!)
      case 'laser_cannons': {
        const fracs = shipDef.cannonXFracs || [-0.36, 0.36];
        const halfSpan = 28;
        let useFracs = fracs;
        if (fracs.length === 4 && this.xwingBarrageTimer <= 0) {
          // X-Wing alternates outer & inner S-foil laser cannon pairs for authentic Star Wars cadence!
          this.cannonAlt = (this.cannonAlt + 1) % 2;
          useFracs = this.cannonAlt === 0 ? [fracs[0], fracs[3]] : [fracs[1], fracs[2]];
        }
        const yOff = Math.round((shipDef.cannonYFrac || -0.3) * 32);
        for (const f of useFracs) {
          const bx = p.x + f * halfSpan;
          this.playerBullets.push({ x: bx, y: p.y + yOff, vx: 0, vy: -415, dmg, target: 'both', kind: 'laser', r: 3 });
          this.muzzleFlashes.push({ x: bx, y: p.y + yOff - 2, r: 7, color: '#ff3838', life: 0.06, maxLife: 0.06 });
        }
        this._addGroundLight(p.x, p.y - 12, 34, 'rgba(255, 52, 52, 0.22)', 0.08);
        this.audio.playShot('laser');
        break;
      }

      // 2. Plasma Cannons — Twin AMBER-ORANGE Star Wars plasma laser bolts
      case 'plasma_cannons':
        this.playerBullets.push(
          { x: p.x - 11, y: p.y - 7, vx: -5, vy: -400, dmg, target: 'air', kind: 'plasma', r: 3.8 },
          { x: p.x + 11, y: p.y - 7, vx: 5, vy: -400, dmg, target: 'air', kind: 'plasma', r: 3.8 }
        );
        this.muzzleFlashes.push(
          { x: p.x - 11, y: p.y - 9, r: 9, color: '#ff9e24', life: 0.08, maxLife: 0.08 },
          { x: p.x + 11, y: p.y - 9, r: 9, color: '#ff9e24', life: 0.08, maxLife: 0.08 }
        );
        this._addGroundLight(p.x, p.y - 12, 42, 'rgba(255, 160, 36, 0.26)', 0.1);
        this.audio.playShot('plasma');
        break;

      // 3. Proton Torpedos — Homing crimson-magenta laser-haloed Star Wars proton torpedoes
      case 'proton_torpedos':
        this.playerBullets.push(
          { x: p.x - 12, y: p.y - 2, vx: -36, vy: -225, speed: 275, turn: 7.5, dmg, target: 'air', kind: 'torpedo', homing: true, r: 3.8 },
          { x: p.x + 12, y: p.y - 2, vx: 36, vy: -225, speed: 275, turn: 7.5, dmg, target: 'air', kind: 'torpedo', homing: true, r: 3.8 }
        );
        this.audio.playShot('missile');
        break;

      // 4. Concussion Missiles (Air-to-Air) — Cyan laser-haloed homing missiles
      case 'concussion_a2a':
        this.playerBullets.push(
          { x: p.x - 11, y: p.y - 4, vx: -20, vy: -235, speed: 295, turn: 6.6, dmg, target: 'air', kind: 'a2a', homing: true, r: 4.2 },
          { x: p.x + 11, y: p.y - 4, vx: 20, vy: -235, speed: 295, turn: 6.6, dmg, target: 'air', kind: 'a2a', homing: true, r: 4.2 }
        );
        this.audio.playShot('missile');
        break;

      // 5. Concussion Missiles (Air-to-Ground) — Amber-gold laser-haloed ground missiles
      case 'concussion_a2g':
        this.playerBullets.push(
          { x: p.x - 9, y: p.y - 4, vx: -14, vy: -200, speed: 248, turn: 7.6, dmg, target: 'ground', kind: 'a2g', homing: true, r: 4.5 },
          { x: p.x + 9, y: p.y - 4, vx: 14, vy: -200, speed: 248, turn: 7.6, dmg, target: 'ground', kind: 'a2g', homing: true, r: 4.5 }
        );
        this.audio.playShot('missile');
        break;

      // 6. Proton Rockets — Straight crimson-gold laser-sheathed twin rockets
      case 'proton_rockets':
        this.playerBullets.push(
          { x: p.x - 9, y: p.y - 8, vx: 0, vy: -335, dmg, target: 'both', kind: 'rocket', r: 4.6 },
          { x: p.x + 9, y: p.y - 8, vx: 0, vy: -335, dmg, target: 'both', kind: 'rocket', r: 4.6 }
        );
        this.audio.playShot('missile');
        break;

      // 7. Scatterpack Pod — 4-warhead magenta-red laser-haloed fan spread
      case 'scatterpack_pod': {
        const angles = [-0.42, -0.15, 0.15, 0.42];
        for (const a of angles) {
          this.playerBullets.push({
            x: p.x + Math.sin(a) * 14,
            y: p.y - 6,
            vx: Math.sin(a) * 235,
            vy: -Math.cos(a) * 235,
            speed: 285,
            turn: 7.2,
            dmg,
            target: 'air',
            kind: 'scatter',
            homing: true,
            r: 3.6,
          });
        }
        this.audio.playShot('missile');
        break;
      }

      // 8. Auto Track Laser Cannon — Matches RED Laser Cannon visual!
      case 'auto_laser': {
        const tgt = this._findNearestTarget('air', 380);
        let vx = 0;
        let vy = -430;
        if (tgt) {
          const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
          vx = Math.cos(ang) * 435;
          vy = Math.sin(ang) * 435;
        }
        this.playerBullets.push({
          x: p.x + rand(-2, 2),
          y: p.y - 8,
          vx,
          vy,
          dmg,
          target: 'air',
          kind: 'laser', // Exact visual match to Laser Cannons!
          r: 3,
        });
        this.muzzleFlashes.push({ x: p.x, y: p.y - 9, r: 7, color: '#ff3838', life: 0.055, maxLife: 0.055 });
        this.audio.playShot('laser');
        break;
      }

      // 9. Ion Cannon — Electric BLUE laser bolt that EMP-stuns enemy weapon systems!
      case 'ion_cannon':
        this.playerBullets.push({
          x: p.x,
          y: p.y - 14,
          vx: 0,
          vy: -365,
          dmg,
          target: 'air',
          kind: 'ion',
          stun: 2.9,
          r: 5.5,
        });
        this.muzzleFlashes.push({ x: p.x, y: p.y - 14, r: 10, color: '#2ca8ff', life: 0.085, maxLife: 0.085 });
        this._addGroundLight(p.x, p.y - 14, 46, 'rgba(42, 168, 255, 0.34)', 0.1);
        this.audio.playShot('ion');
        break;

      // 10. Auto Track Plasma Cannon — Matches AMBER-ORANGE Plasma Cannon visual!
      case 'auto_plasma': {
        const tgt = this._findNearestTarget('air', 380);
        let vx = 0;
        let vy = -415;
        if (tgt) {
          const ang = Math.atan2(tgt.y - p.y, tgt.x - p.x);
          vx = Math.cos(ang) * 425;
          vy = Math.sin(ang) * 425;
        }
        this.playerBullets.push({
          x: p.x + rand(-2, 2),
          y: p.y - 8,
          vx,
          vy,
          dmg,
          target: 'air',
          kind: 'plasma', // Exact visual match to Plasma Cannons!
          r: 3.8,
        });
        this.muzzleFlashes.push({ x: p.x, y: p.y - 9, r: 9, color: '#ff9e24', life: 0.075, maxLife: 0.075 });
        this._addGroundLight(p.x, p.y - 10, 38, 'rgba(255, 160, 36, 0.24)', 0.08);
        this.audio.playShot('plasma');
        break;
      }

      // 11. Heavy Pulse Cannon — Heavy crimson-orange rapid pulse blasts (ZERO green!)
      case 'heavy_pulse':
        this.playerBullets.push(
          { x: p.x - 8, y: p.y - 10, vx: 0, vy: -395, dmg, target: 'both', kind: 'pulse', r: 5 },
          { x: p.x + 8, y: p.y - 10, vx: 0, vy: -395, dmg, target: 'both', kind: 'pulse', r: 5 }
        );
        this.muzzleFlashes.push(
          { x: p.x - 8, y: p.y - 11, r: 10, color: '#ff6424', life: 0.08, maxLife: 0.08 },
          { x: p.x + 8, y: p.y - 11, r: 10, color: '#ff6424', life: 0.08, maxLife: 0.08 }
        );
        this._addGroundLight(p.x, p.y - 14, 48, 'rgba(255, 100, 36, 0.28)', 0.1);
        this.audio.playShot('plasma');
        break;

      // 12. Beam Cannon — Piercing crimson-red composite Star Wars beam
      case 'beam_cannon':
        this._firePiercingBeam(p.x, p.y - 14, 14, dmg, '#ff264c', '#fff4f6', 7);
        this._addGroundLight(p.x, p.y - 70, 75, 'rgba(255, 42, 78, 0.26)', 0.09);
        this.audio.playShot('beam');
        break;

      // 13. Twin Beam Cannon — Dual piercing azure-blue composite Star Wars beams
      case 'twin_beam':
        this._firePiercingBeam(p.x - 10, p.y - 10, 10, Math.round(dmg * 0.62), '#1ca8ff', '#e4fbff', 5);
        this._firePiercingBeam(p.x + 10, p.y - 10, 10, Math.round(dmg * 0.62), '#1ca8ff', '#e4fbff', 5);
        this._addGroundLight(p.x, p.y - 70, 82, 'rgba(30, 175, 255, 0.28)', 0.09);
        this.audio.playShot('beam');
        break;
    }
  }

  _firePiercingBeam(bx, by, halfWidth, dmg, color, core, width) {
    const impacts = [];
    for (const e of this.enemies) {
      if (e.dead || e.y > by) continue;
      if (e.isBoss && !e.inView) continue;
      if (!e.isBoss && e.y + e.h * 0.5 < 0) continue;
      if (Math.abs(e.x - bx) <= e.w * 0.5 + halfWidth) {
        this._damageEnemy(e, dmg, false);
        const iy = e.y + e.h * 0.25;
        impacts.push({ x: bx, y: iy });
        this._spawnSparks(bx, iy, color, 3, Math.PI / 2);
      }
      if (e.isBoss && e.turrets) {
        for (const t of e.turrets) {
          if (t.dead) continue;
          const tx = e.x + t.ox;
          const ty = e.y + t.oy;
          if (ty <= by && Math.abs(tx - bx) <= (t.r || 16) + halfWidth) {
            t.hp -= dmg;
            t.flash = 0.08;
            impacts.push({ x: tx, y: ty });
            this._spawnSparks(tx, ty, color, 3, Math.PI / 2);
            if (t.hp <= 0) this._destroyBossTurret(e, t);
          }
        }
      }
    }
    this.beams.push({ x1: bx, y1: by, x2: bx, y2: 0, color, core, width, impacts, rippled: true });
  }

  _updateSpawners(dt) {
    const wd = this.waveDef;
    if (wd.boss && !this.bossSpawned && this.waveTime >= wd.duration) {
      this.bossSpawned = true;
      this._spawnBoss(wd.boss);
      return;
    }
    if (this.specialMode === 'boss_rush') return;
    if (this.waveTime >= wd.duration) return;

    // Mid-mission Named Imperial Ace Encounter (clean straight center attack run!)
    if (!this.aceSpawned && wd.aceEncounter && this.waveTime >= wd.duration * 0.54) {
      this.aceSpawned = true;
      const ace = wd.aceEncounter;
      const e = this._spawnEnemy(ace.id, LOGICAL_WIDTH / 2, -28, 'straight', 0, false);
      if (e) {
        e.isAce = true;
        e.aceName = ace.name;
        e.speed = Math.max(40, e.speed * 0.58);
        e.vx = 0;
        e.vy = e.speed;
        e.hp = Math.round(e.hp * 3.2);
        e.maxHp = e.hp;
        e.cash = Math.round(e.cash * 3.5);
        e.dropChance = 1.0;
      }
      this.audio.playTieHowl();
      this.hooks.onComlink?.(ace.callsign || 'RED FIVE', 'ACE WARNING', ace.warning, 4.0);
      this.hooks.onBanner?.('IMPERIAL ACE INBOUND', ace.name, 'HIGH-VALUE BOUNTY TARGET', 2.0);
    }

    // High-density satisfying Imperial air squadrons (with controlled bullet budget!)
    this.airSpawnTimer -= dt;
    if (this.airSpawnTimer <= 0) {
      const rate = Math.max(0.95, 2.2 - wd.intensity * 0.2);
      this.airSpawnTimer = rate * rand(0.8, 1.18);
      this._spawnAirFormation();
    }

    // Deterministic map-authored ground & orbital placements PIXEL-LOCKED to crafted foundation pads!
    while (this.layoutCursor < this.activeLayout.length) {
      const item = this.activeLayout[this.layoutCursor];
      if (this.scrollY < item.scrollDist) break;
      this.layoutCursor++;
      this._spawnEnemy(item.type, item.x, -26, 'ground', 0);
    }
  }

  _spawnAirFormation() {
    const pool = this.waveDef.airPool;
    const typeId = pool[Math.floor(Math.random() * pool.length)];
    const def = ENEMY_TYPES[typeId];
    if (!def) return;
    const patternRoll = Math.random();

    if (typeId.startsWith('tie_') && this.tieHowlCooldown <= 0 && Math.random() < 0.42) {
      this.tieHowlCooldown = 5.5;
      this.audio.playTieHowl();
    }

    // STRICTLY ONE-DIRECTION LINEAR FLIGHT PATTERNS (straight top-to-bottom OR diagonal across screen — ZERO back-and-forth sweeping!)
    if (def.hp <= 85 && patternRoll < 0.52) {
      // Crisp 3-4 TIE V/chevron squadron flying straight top-to-bottom!
      const count = this.waveDef.intensity < 1.5 ? 3 : 4;
      const squadId = this.nextSquadId++;
      this.squadTrack.set(squadId, { total: count, killed: 0, baseCash: def.cash });
      const startX = rand(56, LOGICAL_WIDTH - 56);
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) / 2) * 24;
        const isWingmanOnly = count >= 3 && i % 2 === 1;
        this._spawnEnemy(
          typeId,
          clamp(startX + offset, 20, LOGICAL_WIDTH - 20),
          -20 - Math.abs(offset) * 0.8 - i * 10,
          'straight',
          0,
          isWingmanOnly,
          squadId
        );
      }
    } else if (patternRoll < 0.88) {
      // Crisp 3-ship diagonal flyby echelon (either top-left -> bottom-right OR top-right -> bottom-left!)
      const goRight = Math.random() < 0.5;
      const count = def.hp <= 85 ? 3 : 2;
      const squadId = this.nextSquadId++;
      this.squadTrack.set(squadId, { total: count, killed: 0, baseCash: def.cash });
      const diagAngle = rand(0.32, 0.52); // ~18 to 30 degrees clean diagonal vector
      const baseX = goRight ? rand(24, 92) : rand(LOGICAL_WIDTH - 92, LOGICAL_WIDTH - 24);
      const motion = goRight ? 'diag_right' : 'diag_left';
      for (let i = 0; i < count; i++) {
        const sx = baseX + (goRight ? -i * 18 : i * 18);
        const sy = -20 - i * 26;
        this._spawnEnemy(typeId, sx, sy, motion, diagAngle, i > 0, squadId);
      }
    } else {
      // Heavy escort or cruiser gliding straight down its corridor
      this._spawnEnemy(typeId, rand(46, LOGICAL_WIDTH - 46), -30, 'straight', 0, false);
    }
  }

  _spawnEnemy(typeId, x, y, motion, phase = 0, passiveWingman = false, squadId = null) {
    const def = ENEMY_TYPES[typeId];
    if (!def) return null;
    const hpScale = this.diff.hpMult * (1 + (this.waveDef.intensity - 1) * 0.12);
    const maxHp = Math.round(def.hp * hpScale);
    const baseRate = (def.fireRate || 2.4) / this.diff.fireRateMult;

    // Precompute clean linear velocity & flight heading (ZERO horizontal oscillation!)
    let vx = 0;
    let vy = def.speed;
    let heading = Math.PI / 2;
    if (motion === 'diag_right') {
      const ang = phase || 0.4;
      vx = Math.sin(ang) * def.speed;
      vy = Math.cos(ang) * def.speed;
      heading = Math.atan2(vy, vx);
    } else if (motion === 'diag_left') {
      const ang = phase || 0.4;
      vx = -Math.sin(ang) * def.speed;
      vy = Math.cos(ang) * def.speed;
      heading = Math.atan2(vy, vx);
    }

    const enemy = {
      id: typeId,
      name: def.name,
      layer: def.layer,
      isBuilding: Boolean(def.isBuilding),
      isBoss: false,
      isAce: false,
      squadId,
      x,
      y,
      vx,
      vy,
      heading,
      baseX: x,
      w: def.w,
      h: def.h,
      hp: maxHp,
      maxHp,
      cash: Math.round(def.cash * this.diff.cashMult),
      speed: def.speed,
      motion,
      phase,
      age: 0,
      aimAngle: Math.PI / 2,
      recoil: 0,
      fireTimer: passiveWingman ? rand(2.8, 4.6) : rand(0.95, Math.max(1.6, def.fireRate || 2.0)),
      fireRate: passiveWingman ? baseRate * 1.9 : baseRate,
      firePattern: def.firePattern || 'none',
      bulletSpeed: (def.bulletSpeed || 140) * this.diff.bulletSpeedMult,
      bulletDmg: Math.round((def.bulletDmg || 10) * this.diff.damageMult),
      laserShade: def.laserShade || '#38ff5a',
      dropChance: def.dropChance || 0,
      flash: 0,
      stunTimer: 0,
      smokeTimer: 0,
      dead: false,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  _spawnBoss(bossId) {
    const def = ENEMY_TYPES[bossId];
    if (!def) return;
    const maxHp = Math.round(def.hp * this.diff.hpMult);
    const turrets = (def.turrets || []).map((t) => ({
      ...t,
      hp: Math.round(t.hp * this.diff.hpMult),
      maxHp: Math.round(t.hp * this.diff.hpMult),
      dead: false,
      flash: 0,
      aimAngle: Math.PI / 2,
      recoil: 0,
      fireTimer: rand(0.8, 1.7),
    }));

    const isSpaceCapital = this.waveDef?.env === 'space' && def.layer === 'air';
    const hasShieldDomes = ['boss_interdictor', 'boss_isd', 'boss_executor', 'boss_chimaera'].includes(bossId);
    const startY = -Math.max(115, Math.round(def.h * 0.62));
    // Giant bosses glide straight down the exact center into majestic upper-arena view (ZERO horizontal sweeping!)
    const targetY = Math.max(108, Math.min(148, Math.round(def.h * 0.45 + 32)));
    this.enemies.push({
      id: bossId,
      name: def.name,
      layer: def.layer,
      isBuilding: false,
      isBoss: true,
      isMiniBoss: Boolean(def.isMiniBoss),
      hasShieldDomes,
      coreOffset: def.coreOffset || { ox: 0, oy: 0 },
      coreName: def.coreName || 'MAIN CORE',
      coreExposedAlerted: false,
      hyperspaceTimer: isSpaceCapital ? 0.78 : 0,
      scars: [],
      inView: false,
      x: LOGICAL_WIDTH / 2,
      y: startY,
      targetY,
      baseX: LOGICAL_WIDTH / 2,
      w: def.w,
      h: def.h,
      hp: maxHp,
      maxHp,
      cash: Math.round(def.cash * this.diff.cashMult),
      speed: 0,
      motion: 'boss',
      phase: 0,
      age: 0,
      aimAngle: Math.PI / 2,
      recoil: 0,
      fireTimer: 1.5,
      fireRate: def.fireRate / this.diff.fireRateMult,
      firePattern: def.firePattern,
      bulletSpeed: def.bulletSpeed * this.diff.bulletSpeedMult,
      bulletDmg: Math.round(def.bulletDmg * this.diff.damageMult),
      laserShade: def.laserShade || '#2eff62',
      turrets,
      flash: 0,
      stunTimer: 0,
      smokeTimer: 0,
      dead: false,
    });

    this.audio.startMusic(this.sector.musicKey, true);
    if (isSpaceCapital) {
      this.audio.playHyperspaceDrop();
      this.flashAlpha = 0.45;
      this.flashColor = '165, 232, 255';
    }
    this.audio.playBossWarning();
    const kicker = def.isMiniBoss ? 'WARNING • IMPERIAL MINI-BOSS' : 'WARNING • IMPERIAL CAPITAL BOSS';
    const bossHint = `DESTROY ALL HARDPOINTS FIRST — THEN FINISH THE ${def.coreName || 'MAIN CORE'}!`;
    this.hooks.onBanner?.(kicker, def.name, bossHint, 2.8);
    this.hooks.onComlink?.('ACKBAR', 'FLEET COMMAND', `${def.name} dead ahead! Take out her marked hardpoints first to expose the ${def.coreName || 'main core'}!`, 4.2);
  }

  _updatePlayerBullets(dt) {
    for (let i = this.playerBullets.length - 1; i >= 0; i--) {
      const b = this.playerBullets[i];

      if (b.homing) {
        const tgt = this._findNearestTarget(b.target, 340);
        if (tgt) {
          const desired = Math.atan2(tgt.y - b.y, tgt.x - b.x);
          const cur = Math.atan2(b.vy, b.vx);
          let diff = desired - cur;
          while (diff > Math.PI) diff -= Math.PI * 2;
          while (diff < -Math.PI) diff += Math.PI * 2;
          const nextAng = cur + clamp(diff, -b.turn * dt, b.turn * dt);
          b.vx = Math.cos(nextAng) * b.speed;
          b.vy = Math.sin(nextAng) * b.speed;
        }
        if (Math.random() < 0.65) {
          // Glowing Star Wars plasma trail behind homing torpedoes/missiles (NO green!)
          const trailCol =
            b.kind === 'a2a' ? '#5ae2ff'
            : b.kind === 'a2g' ? '#ffaa44'
            : b.kind === 'scatter' ? '#ff5cb8'
            : '#ff4888';
          this.particles.push({
            x: b.x + rand(-1.5, 1.5),
            y: b.y + 4,
            vx: rand(-10, 10),
            vy: rand(16, 36),
            life: 0.24,
            maxLife: 0.24,
            size: rand(2.2, 3.8),
            spark: true,
            color: trailCol,
          });
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (b.y < -20 || b.y > LOGICAL_HEIGHT + 20 || b.x < -20 || b.x > LOGICAL_WIDTH + 20) {
        this.playerBullets.splice(i, 1);
        continue;
      }

      let hit = false;
      const ricochetAng = Math.atan2(-b.vy, -b.vx);

      for (const e of this.enemies) {
        if (e.dead) continue;
        // Bosses & mini-bosses are strictly invulnerable until fully in view!
        if (e.isBoss && !e.inView) continue;
        if (!e.isBoss && e.y + e.h * 0.5 < 0) continue;

        if (e.isBoss && e.turrets) {
          const canHitBossLayer = b.target === 'both' || b.target === e.layer || e.isBoss;
          if (canHitBossLayer) {
            for (const t of e.turrets) {
              if (t.dead) continue;
              const tx = e.x + t.ox;
              const ty = e.y + t.oy;
              const hitR = (t.r || 16) + b.r;
              if (Math.hypot(b.x - tx, b.y - ty) <= hitR) {
                t.hp -= b.dmg;
                t.flash = 0.08;
                this._spawnSparks(b.x, b.y, b.kind === 'ion' ? '#3ee6ff' : '#ffd86b', 6, ricochetAng);
                this._addGroundLight(b.x, b.y, 26, b.kind === 'ion' ? 'rgba(62, 215, 255, 0.42)' : 'rgba(255, 180, 70, 0.38)', 0.08);
                if (t.hp <= 0) this._destroyBossTurret(e, t);
                hit = true;
                break;
              }
            }
          }
          if (hit) break;
        }

        if (!e.isBoss) {
          if (b.target === 'air' && e.layer !== 'air') continue;
          if (b.target === 'ground' && e.layer !== 'ground') continue;
        } else {
          if (b.target === 'ground' && e.layer === 'air') continue;
        }

        if (Math.abs(b.x - e.x) <= e.w * 0.5 + b.r && Math.abs(b.y - e.y) <= e.h * 0.5 + b.r) {
          let dmg = b.dmg;
          if (e.isBoss && e.layer === 'ground' && b.target === 'air') {
            dmg = Math.max(2, Math.round(dmg * 0.45));
          }
          if (b.stun) e.stunTimer = Math.max(e.stunTimer, b.stun);
          this._damageEnemy(e, dmg, false);
          this._spawnSparks(b.x, b.y, b.kind === 'ion' ? '#3ee6ff' : '#ffb636', 6, ricochetAng);
          this._addGroundLight(b.x, b.y, 24, b.kind === 'ion' ? 'rgba(62, 215, 255, 0.42)' : 'rgba(255, 165, 65, 0.35)', 0.09);
          hit = true;
          break;
        }
      }

      if (hit) this.playerBullets.splice(i, 1);
    }
  }

  _destroyBossTurret(boss, turret) {
    if (turret.dead) return;
    turret.dead = true;
    const tx = boss.x + turret.ox;
    const ty = boss.y + turret.oy;
    this._spawnExplosion(tx, ty, 1.35, true);
    this._addGroundLight(tx, ty, 64, 'rgba(255, 140, 40, 0.6)', 0.28);
    this.audio.playExplosion(true);
    this.screenShake = Math.max(this.screenShake, 5.5);
    const bonus = Math.round(1600 * this.diff.cashMult);
    this._awardCash(bonus, tx, ty);

    // Two-Stage Boss Encounter: When ALL integrated hardpoints fall, expose the Main Body/Core for the finish!
    if (!boss.coreExposedAlerted && boss.turrets.every((t) => t.dead)) {
      boss.coreExposedAlerted = true;
      this.flashAlpha = 0.42;
      this.flashColor = '255, 196, 92';
      this.hooks.onComlink?.('WEDGE', 'RED LEADER', `All hardpoints neutralized! ${boss.coreName || 'Main Core'} is wide open—concentrate all fire and finish it!`, 4.0);
      this.popups.push({
        x: boss.x + (boss.coreOffset?.ox || 0),
        y: boss.y + (boss.coreOffset?.oy || 0) - 18,
        text: 'CORE EXPOSED!',
        life: 1.5,
        maxLife: 1.5,
        color: '#ffe078',
      });
    }
  }

  _damageEnemy(e, dmg, fromBomb) {
    if (e.dead) return;
    if (e.isBoss && !e.inView) return; // Hard safety guard: never kill or damage a boss offscreen!

    // Two-Stage Boss Armor: While ANY anatomical hardpoint is still active, main hull armor deflects most fire (18% chip)
    // so destroying the unique hardpoints first followed by the main body is clear and rewarding!
    let finalDmg = dmg;
    if (e.isBoss && e.turrets?.some((t) => !t.dead)) {
      finalDmg = Math.max(1, Math.round(dmg * 0.18));
      e.shieldDeflectFlash = 0.14;
    }

    e.hp -= finalDmg;
    e.flash = 0.08;

    // Persistent glowing molten scorch scars on damaged bosses!
    if (e.isBoss && e.scars && e.scars.length < 14 && Math.random() < 0.22) {
      e.scars.push({ ox: rand(-e.w * 0.35, e.w * 0.35), oy: rand(-e.h * 0.32, e.h * 0.32), r: rand(3.5, 7) });
    }

    if (e.hp <= 0) {
      e.dead = true;
      if (e.isBoss) {
        this.dyingBosses.push({
          id: e.id,
          x: e.x,
          y: e.y,
          w: e.w,
          h: e.h,
          age: 0,
          dur: 1.5,
          blastTimer: 0.02,
        });
        this.enemyBullets = [];
      } else {
        const isFuelTarget = e.id === 'fuel_depot' || e.id === 'reactor_node';
        const isArmor = e.id === 'at_st' || e.id === 'at_at' || e.id === 'tx225_tank' || e.id === 'shield_bunker';
        const exScale = isFuelTarget ? 1.7 : e.w > 26 ? 1.25 : 0.9;
        this._spawnExplosion(e.x, e.y, exScale, isFuelTarget || e.w >= 28);
        this._addGroundLight(e.x, e.y, isFuelTarget ? 95 : 54, 'rgba(255, 145, 42, 0.6)', isFuelTarget ? 0.42 : 0.25);
        this.audio.playExplosion(isFuelTarget || e.w > 26);

        if (isFuelTarget) {
          this.screenShake = Math.max(this.screenShake, 6);
          this.shockRings.push({ x: e.x, y: e.y, r: 8, spd: 210, age: 0, dur: 0.42, color: '#ffae42' });
          for (const other of this.enemies) {
            if (other === e || other.dead || other.layer !== 'ground') continue;
            if (Math.hypot(other.x - e.x, other.y - e.y) < 68) {
              this._damageEnemy(other, 38, true);
            }
          }
        }

        // Leave scorched wreckage only on surface/trench worlds (not floating in open space!)
        if (e.layer === 'ground' && this.waveDef?.env !== 'space') {
          if (isFuelTarget) {
            this.wrecks.push({ x: e.x, y: e.y, kind: 'oil_fire', age: 0 });
          } else if (isArmor) {
            this.wrecks.push({ x: e.x, y: e.y, kind: 'armor_husk', age: 0 });
          } else {
            this.wrecks.push({ x: e.x, y: e.y, kind: 'crater', age: 0 });
          }
        }
      }

      // Apply Squadron Wipe Combo multiplier to cash rewards!
      const cashGain = Math.round(e.cash * this.comboMult);
      this._awardCash(cashGain, e.x, e.y);

      if (e.isAce) {
        this.hooks.onComlink?.('WEDGE', 'RED TWO', `${e.aceName || 'Imperial Ace'} down! Incredible flying!`, 3.2);
        this.popups.push({ x: e.x, y: e.y - 22, text: 'ACE ELIMINATED!', life: 1.4, maxLife: 1.4, color: '#ffe078' });
      }

      // Check Squadron Wipe Combo!
      if (e.squadId && this.squadTrack.has(e.squadId)) {
        const sq = this.squadTrack.get(e.squadId);
        sq.killed += 1;
        if (sq.killed >= sq.total) {
          this.squadTrack.delete(e.squadId);
          this.stats.squadWipes += 1;
          this.comboMult = Math.min(2.0, Number((this.comboMult + 0.15).toFixed(2)));
          this.comboTimer = 6.5;
          const wipeBonus = Math.round(sq.baseCash * 0.65 * this.comboMult);
          this.audio.playSquadWipe();
          this._awardCash(wipeBonus, e.x, e.y - 16);
          this.popups.push({
            x: e.x,
            y: e.y - 30,
            text: `SQUAD WIPE! x${this.comboMult.toFixed(1)}`,
            life: 1.25,
            maxLife: 1.25,
            color: '#6fe8ff',
          });
        }
      }

      if (e.isBuilding) this.stats.buildingsDestroyed += 1;
      else if (e.layer === 'ground') this.stats.groundKills += 1;
      else this.stats.airKills += 1;

      if (!fromBomb && e.dropChance > 0 && Math.random() < e.dropChance) {
        const roll = Math.random();
        const kind = roll < 0.5 ? 'cash' : roll < 0.82 ? 'hull' : 'shield';
        this.pickups.push({ x: e.x, y: e.y, vy: 52, kind, age: 0, pulled: false });
      }
    }
  }

  _awardCash(amount, x, y) {
    this.profile.cash += amount;
    this.stats.cashEarned += amount;
    this.popups.push({
      x,
      y: y - 6,
      text: `+${amount.toLocaleString()} CR`,
      life: 0.9,
      maxLife: 0.9,
      color: '#ffd86b',
    });
  }

  _updateEnemies(dt) {
    const p = this.player;
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.dead) {
        this.enemies.splice(i, 1);
        continue;
      }

      e.age += dt;
      if (e.flash > 0) e.flash = Math.max(0, e.flash - dt);
      if (e.stunTimer > 0) e.stunTimer = Math.max(0, e.stunTimer - dt);
      if (e.recoil > 0) e.recoil = Math.max(0, e.recoil - 18 * dt);
      if (e.shieldDeflectFlash > 0) e.shieldDeflectFlash = Math.max(0, e.shieldDeflectFlash - dt);
      if (e.hyperspaceTimer > 0) e.hyperspaceTimer = Math.max(0, e.hyperspaceTimer - dt);

      if (p && (e.id === 'turbolaser_tower' || e.id === 'aa_emplacement')) {
        const desired = Math.atan2(p.y - e.y, p.x - e.x);
        let diff = desired - e.aimAngle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        e.aimAngle += clamp(diff, -2.6 * dt, 2.6 * dt);
      }

      if (e.motion === 'ground') {
        e.y += this.scrollSpeed * dt;
      } else if (e.motion === 'straight' || e.motion === 'diag_right' || e.motion === 'diag_left') {
        // Strictly linear one-direction flight vector (top-to-bottom OR diagonal — ZERO sweeping back and forth!)
        e.x += (e.vx || 0) * dt;
        e.y += (e.vy || e.speed) * dt;
      } else if (e.motion === 'boss') {
        // Giant unique bosses descend straight down the exact middle of the screen and hold center!
        e.x = LOGICAL_WIDTH / 2;
        if (e.y < e.targetY) {
          const dropSpd = e.hyperspaceTimer > 0 ? 235 : 54;
          e.y = Math.min(e.targetY, e.y + dropSpd * dt);
          if (e.y >= e.targetY - 12) e.inView = true;
        } else {
          e.inView = true;
          // Subtle heavy capital-ship vertical idle breath only (ZERO side-to-side sweeping!)
          e.y = e.targetY + Math.sin(e.age * 0.9) * 3.5;
        }
      }

      if (!e.isBoss && (e.y > LOGICAL_HEIGHT + 52 || e.x < -48 || e.x > LOGICAL_WIDTH + 48)) {
        this.enemies.splice(i, 1);
        continue;
      }

      if (!e.isBuilding && e.hp < e.maxHp * 0.5) {
        e.smokeTimer -= dt;
        if (e.smokeTimer <= 0) {
          e.smokeTimer = e.isBoss ? 0.065 : 0.14;
          const sx = e.x + rand(-e.w * 0.3, e.w * 0.3);
          const sy = e.y + rand(-e.h * 0.2, e.h * 0.2);
          this.particles.push({
            x: sx,
            y: sy,
            vx: rand(-10, 10),
            vy: -rand(12, 28),
            life: 0.45,
            maxLife: 0.45,
            size: e.isBoss ? rand(6, 10) : rand(3.5, 6),
            smoke: true,
            color: '#1b1d22',
          });
          if (e.hp < e.maxHp * 0.28 && Math.random() < 0.4) {
            this._spawnSparks(sx, sy, '#ffae36', 2);
          }
        }
      }

      if (this.state === 'playing' && e.stunTimer <= 0 && e.firePattern !== 'none' && (!e.isBoss || e.inView) && e.y > 22 && e.y < LOGICAL_HEIGHT - 85) {
        const bulletCap = (this.diff.maxBullets || 13) + (e.isBoss ? 6 : 0);
        e.fireTimer -= dt;
        if (e.fireTimer <= 0) {
          if (this.enemyBullets.length >= bulletCap || (!e.isBoss && this.enemyFireStagger > 0)) {
            // Smoothly defer instead of dumping a bullet-hell wall on the same frame
            e.fireTimer = rand(0.35, 0.75);
          } else {
            e.fireTimer = e.fireRate * rand(0.9, 1.25);
            e.recoil = 3.5;
            if (!e.isBoss) this.enemyFireStagger = 0.26;
            this._enemyFire(e);
          }
        }
        if (e.isBoss && e.turrets) {
          for (const t of e.turrets) {
            if (t.dead) continue;
            if (t.flash > 0) t.flash = Math.max(0, t.flash - dt);
            if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - 18 * dt);
            if (p) {
              const tx = e.x + t.ox;
              const ty = e.y + t.oy;
              const desired = Math.atan2(p.y - ty, p.x - tx);
              let diff = desired - t.aimAngle;
              while (diff > Math.PI) diff -= Math.PI * 2;
              while (diff < -Math.PI) diff += Math.PI * 2;
              t.aimAngle += clamp(diff, -3.0 * dt, 3.0 * dt);
            }
            t.fireTimer -= dt;
            if (t.fireTimer <= 0) {
              if (this.enemyBullets.length >= bulletCap) {
                t.fireTimer = rand(0.45, 0.85);
              } else {
                t.fireTimer = (2.35 / this.diff.fireRateMult) * rand(0.85, 1.25);
                t.recoil = 4;
                const tx = e.x + t.ox;
                const ty = e.y + t.oy;
                const mx = tx + Math.cos(t.aimAngle) * 10;
                const my = ty + Math.sin(t.aimAngle) * 10;
                this.muzzleFlashes.push({ x: mx, y: my, r: 8, color: '#42ff64', life: 0.08, maxLife: 0.08 });
                this._fireAimedBullet(mx, my, e.bulletSpeed * 0.92, e.bulletDmg, '#36ff5c', 3.4);
              }
            }
          }
        }
      }

      if (this.state === 'playing' && p && e.layer === 'air' && p.invuln <= 0) {
        const colScale = e.isBoss ? 0.25 : 0.36;
        if (Math.abs(p.x - e.x) < (p.w + e.w) * colScale && Math.abs(p.y - e.y) < (p.h + e.h) * colScale) {
          this._damagePlayer(22);
          if (!e.isBoss) this._damageEnemy(e, 45, false);
        }
      }
    }
  }

  _fireAimedBullet(x, y, speed, dmg, color = '#38ff5a', r = 3) {
    const p = this.player;
    if (!p) return;
    const ang = Math.atan2(p.y - y, p.x - x);
    this.enemyBullets.push({
      x, y,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      dmg,
      color,
      r,
    });
  }

  // ALL ENEMY FIRE IS VARIOUS SHADES OF IMPERIAL GREEN STAR WARS LASER BOLTS!
  _enemyFire(e) {
    const x = e.x;
    const y = e.y + e.h * 0.4;
    const spd = e.bulletSpeed;
    const dmg = e.bulletDmg;
    const gCol = e.laserShade || '#38ff5a';

    this.muzzleFlashes.push({ x, y, r: e.isBoss ? 13 : 8, color: gCol, life: 0.08, maxLife: 0.08 });
    this._addGroundLight(x, y, e.isBoss ? 48 : 26, 'rgba(60, 255, 95, 0.24)', 0.09);

    switch (e.firePattern) {
      case 'single':
        this.enemyBullets.push({ x, y, vx: 0, vy: spd, dmg, color: '#38ff5a', r: 3 });
        break;
      case 'aimed':
        this._fireAimedBullet(x, y, spd, dmg, '#4cff68', 3);
        break;
      case 'twin':
        this.enemyBullets.push(
          { x: x - 7, y, vx: 0, vy: spd, dmg, color: '#64ff44', r: 3 },
          { x: x + 7, y, vx: 0, vy: spd, dmg, color: '#64ff44', r: 3 }
        );
        break;
      case 'twin_aimed':
        this._fireAimedBullet(x - 6, y, spd, dmg, '#24ff76', 3.2);
        this._fireAimedBullet(x + 6, y, spd, dmg, '#24ff76', 3.2);
        break;
      case 'spread3':
        for (const a of [-0.28, 0, 0.28]) {
          this.enemyBullets.push({ x, y, vx: Math.sin(a) * spd, vy: Math.cos(a) * spd, dmg, color: '#8eff3a', r: 3.3 });
        }
        break;
      case 'spread5':
        for (const a of [-0.45, -0.22, 0, 0.22, 0.45]) {
          this.enemyBullets.push({ x, y, vx: Math.sin(a) * spd, vy: Math.cos(a) * spd, dmg, color: '#3eff7a', r: 3.3 });
        }
        break;
      case 'laser_burst':
        this._fireAimedBullet(x, y, spd * 1.12, dmg, '#1cff84', 3.5);
        break;
      case 'boss_battery':
        for (const a of [-0.36, 0, 0.36]) {
          this.enemyBullets.push({ x, y, vx: Math.sin(a) * spd, vy: Math.cos(a) * spd, dmg, color: '#6eff42', r: 3.6 });
        }
        break;
      case 'boss_aegis':
        this._fireAimedBullet(x, y, spd, dmg, '#1eff82', 3.5);
        for (const a of [-0.38, 0.38]) {
          this.enemyBullets.push({ x, y, vx: Math.sin(a) * spd * 0.9, vy: Math.cos(a) * spd * 0.9, dmg, color: '#4cff58', r: 3.5 });
        }
        break;
      case 'boss_valkyrie':
        for (const a of [-0.46, -0.16, 0.16, 0.46]) {
          this.enemyBullets.push({ x, y, vx: Math.sin(a) * spd, vy: Math.cos(a) * spd, dmg, color: '#38ff60', r: 3.6 });
        }
        break;
      case 'boss_shadow': {
        const spin = Math.sin(e.age * 2.1) * 0.28;
        for (const a of [-0.48, -0.16, 0.16, 0.48]) {
          this.enemyBullets.push({
            x, y,
            vx: Math.sin(a + spin) * spd,
            vy: Math.cos(a + spin) * spd,
            dmg,
            color: '#22ff6e',
            r: 3.8,
          });
        }
        this._fireAimedBullet(x, y, spd * 1.04, dmg, '#8cff3a', 3.6);
        break;
      }
    }
  }

  _updateEnemyBullets(dt) {
    const p = this.player;
    for (let i = this.enemyBullets.length - 1; i >= 0; i--) {
      const b = this.enemyBullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -15 || b.y > LOGICAL_HEIGHT + 15 || b.x < -15 || b.x > LOGICAL_WIDTH + 15) {
        this.enemyBullets.splice(i, 1);
        continue;
      }
      if (this.state === 'playing' && p && p.invuln <= 0) {
        if (Math.abs(b.x - p.x) <= 8 + b.r && Math.abs(b.y - p.y) <= 10 + b.r) {
          this.enemyBullets.splice(i, 1);
          this._damagePlayer(b.dmg);
          continue;
        }
      }
      if (this.state === 'playing' && this.alliedEscort && !this.alliedEscort.dead) {
        const es = this.alliedEscort;
        if (Math.abs(b.x - es.x) <= 18 + b.r && Math.abs(b.y - es.y) <= 28 + b.r) {
          this.enemyBullets.splice(i, 1);
          es.hp = Math.max(0, es.hp - Math.round(b.dmg * 0.55));
          es.flash = 0.12;
          this._spawnSparks(b.x, b.y, '#6fe8ff', 4);
          if (es.hp <= 0) {
            es.dead = true;
            this._spawnExplosion(es.x, es.y, 1.9, true);
            this.audio.playExplosion(true);
            this.hooks.onComlink?.('CONTROL', 'ESCORT LOST', `${es.name} destroyed! Escort bonus forfeited—finish the mission!`, 3.6);
          }
        }
      }
    }
  }

  _damagePlayer(dmg) {
    const p = this.player;
    if (!p || p.invuln > 0) return;

    this.stats.damageTaken += dmg;
    this.screenShake = Math.max(this.screenShake, 5);

    if (p.shields > 0) {
      p.shields -= 1;
      this.profile.shields = p.shields;
      p.shieldHitFlash = 0.45;
      p.invuln = 0.7;
      this._spawnSparks(p.x, p.y, '#3ee6ff', 12);
      this._addGroundLight(p.x, p.y, 65, 'rgba(62, 230, 255, 0.5)', 0.25);
      this.audio.playShieldHit();
      return;
    }

    p.hull -= dmg;
    p.hitFlash = 0.16;
    p.invuln = 0.25;
    this._spawnSparks(p.x, p.y, '#ff6633', 8);
    this.audio.playPlayerHit();

    if (p.hull <= 0) {
      p.hull = 0;
      this.state = 'dead_delay';
      this.endDelay = 1.8;
      this.screenShake = 14;
      this.flashAlpha = 0.7;
      this.flashColor = '255, 195, 145';
      this.hitstopTimer = 0.032;
      this._spawnExplosion(p.x, p.y, 1.8);
      this.audio.playExplosion(true);
      this.hooks.onBanner?.('MAYDAY • STARFIGHTER LOST', 'MISSION FAILED', 'RETURNING TO REBEL HANGAR WITH SALVAGED CREDITS', 1.8);
    }
  }

  _updatePickups(dt) {
    const p = this.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.age = (pk.age || 0) + dt;
      pk.y += pk.vy * dt;
      pk.pulled = false;

      if (this.state === 'playing' && p) {
        const dx = p.x - pk.x;
        const dy = p.y - pk.y;
        const d = Math.hypot(dx, dy);
        if (d < 64) {
          pk.pulled = true;
          pk.x += (dx / Math.max(1, d)) * 165 * dt;
          pk.y += (dy / Math.max(1, d)) * 165 * dt;
        }
        if (d < 18) {
          this.audio.playPickup();
          if (pk.kind === 'cash') {
            this._awardCash(1800, pk.x, pk.y);
          } else if (pk.kind === 'hull') {
            p.hull = Math.min(100, p.hull + 25);
            this.popups.push({ x: pk.x, y: pk.y, text: '+25 HULL', life: 0.9, maxLife: 0.9, color: '#ff8a66' });
          } else if (pk.kind === 'shield') {
            if (p.shields < 5) {
              p.shields += 1;
              this.profile.shields = p.shields;
              this.popups.push({ x: pk.x, y: pk.y, text: '+1 SHIELD', life: 0.9, maxLife: 0.9, color: '#3ee6ff' });
            } else {
              this._awardCash(2500, pk.x, pk.y);
            }
          }
          this.pickups.splice(i, 1);
          continue;
        }
      }

      if (pk.y > LOGICAL_HEIGHT + 20) this.pickups.splice(i, 1);
    }
  }

  _spawnSparks(x, y, color, count, normalAngle = null) {
    for (let i = 0; i < count; i++) {
      const ang = normalAngle !== null
        ? normalAngle + rand(-0.75, 0.75)
        : rand(0, Math.PI * 2);
      const spd = rand(40, 145);
      this.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: rand(0.14, 0.3),
        maxLife: 0.3,
        size: rand(1.4, 2.4),
        spark: true,
        color: i === 0 ? '#ffffff' : color,
      });
    }
  }

  _spawnExplosion(x, y, scale = 1, fuelAir = false) {
    const puffs = [];
    const puffCount = Math.max(4, Math.round(5 + scale * 3));
    for (let i = 0; i < puffCount; i++) {
      const ang = rand(0, Math.PI * 2);
      const dist = rand(0, 11 * scale);
      puffs.push({
        ox: Math.cos(ang) * dist,
        oy: Math.sin(ang) * dist,
        vx: Math.cos(ang) * rand(8, 34 * scale),
        vy: Math.sin(ang) * rand(8, 34 * scale),
        r: rand(9, 17) * scale,
        delay: rand(0, 0.09),
      });
    }
    this.explosions.push({ x, y, scale, age: 0, dur: 0.58 + scale * 0.14, puffs });

    const colors = ['#ffffff', '#fff3a8', '#ffae36', '#ff521c'];
    const count = Math.round(14 * scale);
    for (let i = 0; i < count; i++) {
      const ang = rand(0, Math.PI * 2);
      const spd = rand(36, 155 * scale);
      const life = rand(0.24, 0.56);
      this.particles.push({
        x: x + rand(-4, 4) * scale,
        y: y + rand(-4, 4) * scale,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life,
        maxLife: life,
        size: Math.max(1.5, rand(1.5, 3.2) * scale),
        spark: true,
        color: colors[Math.floor(Math.random() * colors.length)],
      });
    }

    if (fuelAir) {
      for (let i = 0; i < 6; i++) {
        const ang = rand(0, Math.PI * 2);
        const spd = rand(45, 110);
        this.particles.push({
          x, y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          ang: rand(0, Math.PI * 2),
          spin: rand(-10, 10),
          life: rand(0.55, 0.85),
          maxLife: 0.85,
          size: rand(5, 8),
          girder: true,
        });
      }
    }

    for (let i = 0; i < Math.round((fuelAir ? 9 : 5) * scale); i++) {
      const ang = rand(0, Math.PI * 2);
      const spd = rand(8, 28 * scale);
      const life = rand(0.6, 1.05);
      this.particles.push({
        x: x + rand(-8, 8) * scale,
        y: y + rand(-8, 8) * scale,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd + this.scrollSpeed * 0.35,
        life,
        maxLife: life,
        size: rand(7, 14) * scale,
        smoke: true,
        color: '#1b1d21',
      });
    }
  }

  _updateParticles(dt) {
    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].life -= dt;
      if (this.muzzleFlashes[i].life <= 0) this.muzzleFlashes.splice(i, 1);
    }
    for (let i = this.groundLights.length - 1; i >= 0; i--) {
      const gl = this.groundLights[i];
      gl.life -= dt;
      gl.y += this.scrollSpeed * 0.35 * dt;
      if (gl.life <= 0) this.groundLights.splice(i, 1);
    }
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const ex = this.explosions[i];
      ex.age += dt;
      ex.y += this.scrollSpeed * 0.25 * dt;
      if (ex.age >= ex.dur) this.explosions.splice(i, 1);
    }
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      if (pt.girder) pt.ang += pt.spin * dt;
      pt.life -= dt;
      if (pt.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pp = this.popups[i];
      pp.y -= 26 * dt;
      pp.life -= dt;
      if (pp.life <= 0) this.popups.splice(i, 1);
    }
  }

  _emitHud() {
    if (!this.player || !this.profile) return;
    const boss = this.enemies.find((e) => e.isBoss && !e.dead) || null;
    let bossInfo = null;
    if (boss) {
      let curHp = Math.max(0, boss.hp);
      let maxHp = boss.maxHp;
      if (boss.turrets) {
        for (const t of boss.turrets) {
          curHp += Math.max(0, t.hp);
          maxHp += t.maxHp;
        }
      }
      bossInfo = {
        name: boss.name,
        pct: Math.max(0, Math.min(100, Math.round((curHp / Math.max(1, maxHp)) * 100))),
        inView: Boolean(boss.inView),
        hasScanner: true, // Built-in Rebel Targeting Computer!
      };
    }

    const waveLabel = this.specialMode === 'survival'
      ? `SURV W${this.survivalWave}`
      : this.specialMode === 'boss_rush'
        ? `RUSH ${this.bossRushIdx + 1}/${SPECIAL_MODES.boss_rush.bossOrder.length}`
        : `${this.sector.short} M${this.waveDef.wave}`;

    this.hooks.onHudUpdate?.({
      hull: Math.round(this.player.hull),
      shields: this.player.shields,
      cash: this.profile.cash,
      bombs: this.profile.bombs,
      waveLabel,
      shipLabel: this.activeShipDef.shortName,
      activeSecondary: this.profile.activeSecondary,
      bossInfo,
      powerMode: this.powerMode,
      shieldRegenProg: Math.round(this.shieldRegenProg),
      abilityCd: this.abilityCooldown,
      abilityMaxCd: this.abilityMaxCooldown,
      abilityShort: this.activeShipDef.abilityShort || 'ABILITY',
      rollCd: this.player.rollCooldown || 0,
      comboMult: this.comboMult,
      trenchActive: this.trenchWallsAlpha > 0.25 && !this.bossSpawned,
      trenchDist: this.trenchDist,
    });
  }

  // === HYPERREALISTIC 540x960 RENDER PIPELINE ===
  _renderBackdropIdle() {
    const ctx = this.ctx;
    const S = this.sprites.scale || 2;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    this._renderTerrain(ctx, 'scarif_space');
    ctx.fillStyle = 'rgba(4, 8, 16, 0.42)';
    ctx.fillRect(0, 0, LOGICAL_WIDTH * S, LOGICAL_HEIGHT * S);
  }

  _renderTerrain(ctx, mapId) {
    const S = this.sprites.scale || 2;
    const W = LOGICAL_WIDTH * S;
    const H = LOGICAL_HEIGHT * S;
    const { ground, planet, env } = this.backdrops.get(mapId);
    const mapH = ground.height;

    if (env === 'space') {
      const scrollPx = Math.floor((this.scrollY * S * 0.45) % mapH);
      const srcStart = ((mapH - scrollPx) % mapH + mapH) % mapH;
      const firstChunk = Math.min(H, mapH - srcStart);
      ctx.drawImage(ground, 0, srcStart, ground.width, firstChunk, 0, 0, W, firstChunk);
      if (firstChunk < H) {
        const rem = H - firstChunk;
        ctx.drawImage(ground, 0, 0, ground.width, rem, 0, firstChunk, W, rem);
      }
    } else {
      // NON-REPEATING PLANETARY / TRENCH MAP: glides seamlessly from bottom (mapH - H) to top (0) and NEVER repeats!
      const maxScrollPx = Math.max(0, mapH - H);
      const scrollPx = Math.min(maxScrollPx, Math.floor(this.scrollY * S));
      const srcStart = Math.max(0, maxScrollPx - scrollPx);
      ctx.drawImage(ground, 0, srcStart, ground.width, Math.min(H, mapH - srcStart), 0, 0, W, H);
    }

    // Space maps: majestic planet drifts VERY slowly so it stays visible for the entire mission!
    if (planet) {
      const drift = this.state === 'idle'
        ? Math.sin(this.scrollY * 0.01) * 18
        : Math.min(310, this.waveTime * 4.6);
      const py = Math.round(-75 + drift);
      ctx.drawImage(planet, 0, py, W, planet.height);
    }
  }

  _renderParallaxLayer(ctx, img, mult) {
    const S = this.sprites.scale || 2;
    const W = LOGICAL_WIDTH * S;
    const H = LOGICAL_HEIGHT * S;
    const mapH = img.height;
    const scrollPx = Math.floor((this.scrollY * S * mult) % mapH);
    const srcStart = (mapH - scrollPx) % mapH;
    const firstChunk = Math.min(H, mapH - srcStart);
    ctx.drawImage(img, 0, srcStart, W, firstChunk, 0, 0, W, firstChunk);
    if (firstChunk < H) {
      const rem = H - firstChunk;
      ctx.drawImage(img, 0, 0, W, rem, 0, firstChunk, W, rem);
    }
  }

  _render() {
    const ctx = this.ctx;
    const S = this.sprites.scale || 2;
    const W = LOGICAL_WIDTH * S;
    const H = LOGICAL_HEIGHT * S;
    const mapId = this.waveDef ? this.waveDef.mapId : 'ferrix_docks';
    const { clouds, cloudShadows, atmos, env } = this.backdrops.get(mapId);

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.save();
    if (this.screenShake > 0.2) {
      ctx.translate(
        Math.round(rand(-this.screenShake, this.screenShake) * S),
        Math.round(rand(-this.screenShake, this.screenShake) * S)
      );
    }

    // 1) Unique Lore-Accurate Mission Backdrop + Distant Fleet Skirmish
    this._renderTerrain(ctx, mapId);
    if (this.waveDef?.fleetBattle) this._renderBgFleetBattle(ctx, S, W, H);

    // 2) Dynamic Weapon & Blast Illumination Pools
    if (this.groundLights.length > 0 || (this.player && this.state !== 'dead_delay')) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (this.player && this.state !== 'dead_delay') {
        const lx = this.player.x * S;
        const ly = (this.player.y + 18) * S;
        const pg = ctx.createRadialGradient(lx, ly, 2, lx, ly, 44);
        pg.addColorStop(0, 'rgba(255, 110, 95, 0.16)');
        pg.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = pg;
        ctx.beginPath();
        ctx.arc(lx, ly, 44, 0, Math.PI * 2);
        ctx.fill();
      }
      for (const gl of this.groundLights) {
        const a = clamp(gl.life / gl.maxLife, 0, 1);
        const gx = gl.x * S;
        const gy = gl.y * S;
        const gr = gl.r * S;
        const g = ctx.createRadialGradient(gx, gy, 2, gx, gy, gr);
        g.addColorStop(0, gl.color);
        g.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.globalAlpha = a;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(gx, gy, gr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3) Biome-stylized craters & scorched wreckage on surface worlds
    this._renderWrecks(ctx, S, mapId);

    // 4) Ground/Lower-Plane units (AT-ATs, AT-STs, Turbolasers, Frigates, Nodes)
    for (const e of this.enemies) {
      if (e.layer !== 'ground') continue;
      this._drawEnemy(ctx, e, S);
    }

    // 5) Cloud Shadows & Clouds / Parallax Stars / Embers
    if (cloudShadows) this._renderParallaxLayer(ctx, cloudShadows, 1.55);
    if (clouds) this._renderParallaxLayer(ctx, clouds, 1.55);

    // 6) Drop Shadows on planetary surface / trench worlds (subtle in deep space)
    if (env !== 'space') {
      for (const e of this.enemies) {
        if (e.layer !== 'air') continue;
        const sh = this.sprites.enemyShadows[e.id];
        if (sh) {
          const off = getShadowOffset(e.id, e.isBoss);
          ctx.drawImage(sh, Math.round(e.x * S - sh.width / 2 + off.ox), Math.round(e.y * S - sh.height / 2 + off.oy));
        }
      }
      if (this.player && this.state !== 'dead_delay') {
        const pSh = this.sprites.heroShadows[this.activeShipId]?.[this.player.bank];
        if (pSh) {
          const bankShift = -this.player.bank * 3;
          ctx.drawImage(pSh, Math.round(this.player.x * S - pSh.width / 2 + 22 + bankShift), Math.round(this.player.y * S - pSh.height / 2 + 28));
        }
      }
    }

    // 7) Pickups, Contrails, Beams, Hero Projectiles
    this._renderPickups(ctx, S);
    this._renderContrails(ctx, S);
    this._renderBeams(ctx, S);
    this._renderPlayerBullets(ctx, S);

    // 8) Dying Bosses
    for (const db of this.dyingBosses) {
      const spr = this.sprites.enemies[db.id];
      if (!spr) continue;
      ctx.save();
      ctx.translate(Math.round(db.x * S), Math.round(db.y * S));
      ctx.rotate(Math.sin(db.age * 8) * 0.08);
      ctx.globalAlpha = clamp(1 - (db.age / db.dur) * 0.45, 0.3, 1);
      ctx.drawImage(spr, -spr.width / 2, -spr.height / 2);
      ctx.restore();
    }

    // 9) Airborne Imperial Fighters & Capital Bosses
    for (const e of this.enemies) {
      if (e.layer !== 'air') continue;
      this._drawEnemy(ctx, e, S);
    }

    // 10) Targeting Lock-On Brackets (ZERO green!)
    this._renderLockOnBrackets(ctx, S);

    // 10.5) Allied Escort Ship & Wingmen Fly-Bys
    this._renderAlliedUnits(ctx, S);

    // 11) Rebel Hero Starfighter (X-Wing / Y-Wing / A-Wing / B-Wing / Snowspeeder) + Tow-Cable
    if (this.player && this.state !== 'dead_delay') {
      this._drawPlayer(ctx, this.player, S);
    }
    this._renderTowCable(ctx, S);

    // 12) Muzzle Flashes
    if (this.muzzleFlashes.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const mf of this.muzzleFlashes) {
        const a = clamp(mf.life / mf.maxLife, 0, 1);
        const mx = mf.x * S;
        const my = mf.y * S;
        const mr = mf.r * S * (0.7 + a * 0.5);
        const g = ctx.createRadialGradient(mx, my, 1, mx, my, mr);
        g.addColorStop(0, `rgba(255,255,255,${a})`);
        g.addColorStop(0.45, mf.color);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = a;
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(mx, my, mr, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 13) ALL IMPERIAL ENEMY FIRE — Elongated Star Wars Green Laser Bolts!
    this._renderEnemyBullets(ctx, S);

    // 14) Iconic Blue-White Star Wars Seismic Charge Shockwave!
    if (this.bombWave) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bx = this.bombWave.x * S;
      const by = this.bombWave.y * S;
      const br = this.bombWave.r * S;
      // Razor-sharp horizontal blue-white seismic cutting flash
      if (this.bombWave.age < 0.35) {
        const sa = 1 - this.bombWave.age / 0.35;
        ctx.fillStyle = `rgba(110, 225, 255, ${sa * 0.7})`;
        ctx.fillRect(0, by - 14 * sa, W, 28 * sa);
        ctx.fillStyle = `rgba(245, 253, 255, ${sa})`;
        ctx.fillRect(0, by - 4 * sa, W, 8 * sa);
      }
      // Outer cyan-blue expanding ring
      ctx.strokeStyle = 'rgba(55, 195, 255, 0.45)';
      ctx.lineWidth = 24;
      ctx.beginPath();
      ctx.arc(bx, by, br + 14, 0, Math.PI * 2);
      ctx.stroke();
      // Main bright electric blue-white sonic shockwave ring
      ctx.strokeStyle = 'rgba(130, 232, 255, 0.85)';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(245, 254, 255, 0.98)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(2, br - 3), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 15) Volumetric Smoke, Explosions, Concentric Heat Shock Rings & Sparks
    this._renderSmokeAndHaze(ctx, S);
    this._renderVolumetricExplosions(ctx, S);
    this._renderShockRings(ctx, S);
    this._renderSparkParticles(ctx, S);

    // 15.5) Trench Canyon Side Walls, Foreground Parallax Obstacles & Dynamic Weather Layer
    if (this.trenchWallsAlpha > 0.02) this._renderTrenchWalls(ctx, W, H);
    if (this.fgObstacles.length > 0) this._renderFgObstacles(ctx, S);
    if (this.weatherDrops.length > 0 || this.lightningAlpha > 0.01) this._renderWeather(ctx, S, W, H);

    // 16) Subtle Atmospheric Color Grade
    if (atmos) {
      ctx.save();
      ctx.globalCompositeOperation = atmos.gradeOp;
      ctx.fillStyle = atmos.gradeColor;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }

    // 17) Crisp Credit & Repair Popups
    ctx.font = 'bold 15px Consolas, monospace';
    ctx.textAlign = 'center';
    for (const pp of this.popups) {
      ctx.globalAlpha = clamp(pp.life / pp.maxLife, 0, 1);
      ctx.fillStyle = '#000000';
      ctx.fillText(pp.text, Math.round(pp.x * S) + 2, Math.round(pp.y * S) + 2);
      ctx.fillStyle = pp.color || '#ffd86b';
      ctx.fillText(pp.text, Math.round(pp.x * S), Math.round(pp.y * S));
    }
    ctx.globalAlpha = 1;

    if (this.flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(${this.flashColor}, ${this.flashAlpha})`;
      ctx.fillRect(0, 0, W, H);
    }

    ctx.restore();
  }

  _renderWrecks(ctx, S, mapId) {
    const { craterKind } = this.backdrops.get(mapId || 'ferrix_docks');
    if (craterKind === 'none') return;
    const cr = this.sprites.craters?.[craterKind] || this.sprites.crater;
    for (const w of this.wrecks) {
      const wx = Math.round(w.x * S);
      const wy = Math.round(w.y * S);
      if (cr) ctx.drawImage(cr, wx - cr.width / 2, wy - cr.height / 2);
      if (w.kind === 'oil_fire') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const flicker = 0.75 + Math.sin(this.waveTime * 22 + w.x) * 0.25;
        const fg = ctx.createRadialGradient(wx, wy, 2, wx, wy, 22 * flicker);
        fg.addColorStop(0, 'rgba(255, 240, 160, 0.85)');
        fg.addColorStop(0.45, 'rgba(255, 110, 20, 0.55)');
        fg.addColorStop(1, 'rgba(255, 40, 0, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(wx, wy, 22 * flicker, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (w.kind === 'armor_husk') {
        ctx.fillStyle = craterKind === 'snow' ? 'rgba(28, 36, 48, 0.78)' : 'rgba(20, 22, 26, 0.82)';
        ctx.fillRect(wx - 11, wy - 9, 22, 18);
        ctx.fillStyle = 'rgba(255, 120, 30, 0.55)';
        ctx.fillRect(wx - 4, wy - 3, 8, 6);
      }
    }
  }

  _renderPickups(ctx, S) {
    for (const pk of this.pickups) {
      const px0 = pk.x * S;
      const py0 = pk.y * S;
      const pulse = 1 + Math.sin((pk.age || 0) * 9) * 0.14;
      const glowCol = pk.kind === 'cash' ? 'rgba(255, 182, 54, 0.45)' : pk.kind === 'hull' ? 'rgba(255, 92, 92, 0.45)' : 'rgba(62, 230, 255, 0.5)';

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(px0, py0, 2, px0, py0, 22 * pulse);
      g.addColorStop(0, glowCol);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px0, py0, 22 * pulse, 0, Math.PI * 2);
      ctx.fill();

      if (pk.pulled && this.player) {
        ctx.strokeStyle = glowCol;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(px0, py0);
        ctx.lineTo(this.player.x * S, this.player.y * S);
        ctx.stroke();
      }
      ctx.restore();

      const spr = this.sprites.pickups[pk.kind];
      if (spr) ctx.drawImage(spr, Math.round(px0 - spr.width / 2), Math.round(py0 - spr.height / 2));
    }
  }

  _renderContrails(ctx, S) {
    const drawTrail = (pts) => {
      if (pts.length < 2) return;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i].a;
        if (a < 0.02) continue;
        ctx.strokeStyle = `rgba(235, 245, 255, ${a})`;
        ctx.lineWidth = 2.5 * (i / pts.length);
        ctx.beginPath();
        ctx.moveTo(pts[i - 1].x * S, pts[i - 1].y * S);
        ctx.lineTo(pts[i].x * S, pts[i].y * S);
        ctx.stroke();
      }
    };
    drawTrail(this.leftContrail);
    drawTrail(this.rightContrail);
  }

  _renderBeams(ctx, S) {
    if (!this.beams.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const bm of this.beams) {
      const x1 = bm.x1 * S;
      const y1 = bm.y1 * S;
      const x2 = bm.x2 * S;
      const y2 = bm.y2 * S;

      ctx.strokeStyle = bm.color;
      ctx.globalAlpha = 0.36;
      ctx.lineWidth = bm.width * S + 16;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.globalAlpha = 0.9;
      ctx.lineWidth = bm.width * S + 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      ctx.strokeStyle = bm.core;
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(2.5, bm.width * S - 5);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      if (bm.rippled) {
        const spacing = 46;
        const phase = (this.waveTime * 540) % spacing;
        for (let ry = y1 - phase; ry > y2; ry -= spacing) {
          ctx.fillStyle = bm.core;
          ctx.globalAlpha = 0.72;
          ctx.beginPath();
          ctx.ellipse(x1, ry, bm.width * S * 0.75, 4, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.globalAlpha = 1;
      const fg = ctx.createRadialGradient(x1, y1, 2, x1, y1, bm.width * S + 18);
      fg.addColorStop(0, '#ffffff');
      fg.addColorStop(0.4, bm.color);
      fg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(x1, y1, bm.width * S + 18, 0, Math.PI * 2);
      ctx.fill();

      if (bm.impacts) {
        for (const imp of bm.impacts) {
          const ix = imp.x * S;
          const iy = imp.y * S;
          const ig = ctx.createRadialGradient(ix, iy, 2, ix, iy, 22);
          ig.addColorStop(0, '#ffffff');
          ig.addColorStop(0.4, bm.color);
          ig.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = ig;
          ctx.beginPath();
          ctx.arc(ix, iy, 22, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  _renderLockOnBrackets(ctx, S) {
    if (!this.lockedTargets.length) return;
    ctx.save();
    for (const lk of this.lockedTargets) {
      const e = lk.e;
      if (!e || e.dead) continue;
      const cx = e.x * S;
      const cy = e.y * S;
      const pad = Math.max(e.w, e.h) * S * 0.52 + Math.sin(this.waveTime * 12) * 3;
      const arm = 9;
      ctx.strokeStyle = lk.color;
      ctx.lineWidth = 2;
      ctx.globalAlpha = 0.88;
      ctx.beginPath();
      ctx.moveTo(cx - pad, cy - pad + arm); ctx.lineTo(cx - pad, cy - pad); ctx.lineTo(cx - pad + arm, cy - pad);
      ctx.moveTo(cx + pad - arm, cy - pad); ctx.lineTo(cx + pad, cy - pad); ctx.lineTo(cx + pad, cy - pad + arm);
      ctx.moveTo(cx - pad, cy + pad - arm); ctx.lineTo(cx - pad, cy + pad); ctx.lineTo(cx - pad + arm, cy + pad);
      ctx.moveTo(cx + pad - arm, cy + pad); ctx.lineTo(cx + pad, cy + pad); ctx.lineTo(cx + pad, cy + pad - arm);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ALL HERO PROJECTILES — Crisp Star Wars Laser Bolts & Laser-Haloed Missiles/Torpedos (ZERO GREEN!)
  _renderPlayerBullets(ctx, S) {
    for (const b of this.playerBullets) {
      const x = b.x * S;
      const y = b.y * S;
      const ang = Math.atan2(b.vy, b.vx) + Math.PI / 2;

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.globalCompositeOperation = 'lighter';

      if (b.kind === 'laser') {
        // Classic Star Wars RED Laser Bolt (shared by Laser Cannons & Auto Track Laser Cannon!)
        const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 14);
        glow.addColorStop(0, 'rgba(255, 65, 65, 0.92)');
        glow.addColorStop(0.55, 'rgba(255, 25, 25, 0.45)');
        glow.addColorStop(1, 'rgba(255, 0, 0, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(0, 2, 7.5, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff2a2a';
        ctx.beginPath();
        ctx.roundRect(-2.6, -16, 5.2, 32, 2.6);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(-1.2, -14, 2.4, 26, 1.2);
        ctx.fill();
      } else if (b.kind === 'plasma') {
        // Star Wars AMBER-ORANGE Plasma Laser Bolt (shared by Plasma Cannons & Auto Track Plasma Cannon!)
        const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 17);
        glow.addColorStop(0, 'rgba(255, 210, 95, 0.95)');
        glow.addColorStop(0.45, 'rgba(255, 132, 20, 0.7)');
        glow.addColorStop(1, 'rgba(255, 70, 0, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(0, 2, 10, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ff9818';
        ctx.beginPath();
        ctx.roundRect(-3.4, -15, 6.8, 30, 3.4);
        ctx.fill();
        ctx.fillStyle = '#fff9d6';
        ctx.beginPath();
        ctx.roundRect(-1.6, -13, 3.2, 24, 1.6);
        ctx.fill();
      } else if (b.kind === 'ion') {
        // Electric BLUE Star Wars Ion Cannon Laser!
        const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 20);
        glow.addColorStop(0, '#ffffff');
        glow.addColorStop(0.32, '#4cc4ff');
        glow.addColorStop(0.7, 'rgba(24, 128, 255, 0.58)');
        glow.addColorStop(1, 'rgba(0, 80, 255, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 24, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#2ea4ff';
        ctx.beginPath();
        ctx.roundRect(-3.6, -17, 7.2, 34, 3.6);
        ctx.fill();
        ctx.fillStyle = '#eefbff';
        ctx.beginPath();
        ctx.roundRect(-1.6, -15, 3.2, 28, 1.6);
        ctx.fill();
        // Crackling blue ion halo ring
        ctx.strokeStyle = 'rgba(150, 232, 255, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, -3, 8.5, 0, Math.PI * 2);
        ctx.stroke();
      } else if (b.kind === 'pulse') {
        // Heavy Pulse Cannon — Intense Crimson-Orange Star Wars Heavy Pulse Blast (ZERO green!)
        const g = ctx.createRadialGradient(0, 0, 2, 0, 0, 19);
        g.addColorStop(0, '#ffffff');
        g.addColorStop(0.32, '#ff8e38');
        g.addColorStop(0.7, 'rgba(255, 52, 24, 0.65)');
        g.addColorStop(1, 'rgba(220, 20, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 20, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff0d2';
        ctx.beginPath();
        ctx.ellipse(0, -2, 4.2, 11, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // ALL Missiles, Torpedos & Rockets surrounded with vivid Star Wars laser-colored energy glow!
        const palette =
          b.kind === 'a2a' ? { aura: 'rgba(48, 215, 255, 0.85)', core: '#38dcff', outer: 'rgba(16, 145, 255, 0)' }
          : b.kind === 'a2g' ? { aura: 'rgba(255, 162, 36, 0.85)', core: '#ffae2e', outer: 'rgba(255, 92, 0, 0)' }
          : b.kind === 'rocket' ? { aura: 'rgba(255, 76, 36, 0.88)', core: '#ff5228', outer: 'rgba(255, 28, 0, 0)' }
          : b.kind === 'scatter' ? { aura: 'rgba(255, 58, 168, 0.85)', core: '#ff4ab2', outer: 'rgba(220, 16, 120, 0)' }
          : { aura: 'rgba(255, 42, 118, 0.9)', core: '#ff347a', outer: 'rgba(255, 0, 75, 0)' }; // proton_torpedos

        // Vivid Star Wars laser energy sheath surrounding the entire torpedo/missile/rocket!
        const auraG = ctx.createRadialGradient(0, -2, 2, 0, 0, 18);
        auraG.addColorStop(0, '#ffffff');
        auraG.addColorStop(0.32, palette.aura);
        auraG.addColorStop(0.72, palette.core);
        auraG.addColorStop(1, palette.outer);
        ctx.fillStyle = auraG;
        ctx.beginPath();
        ctx.ellipse(0, 1, 11, 20, 0, 0, Math.PI * 2);
        ctx.fill();

        // Crisp glowing warhead core + nosecone + Star Wars thruster plume
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = '#dce6f2';
        ctx.fillRect(-2.4, -7, 4.8, 14);
        ctx.fillStyle = palette.core;
        ctx.beginPath();
        ctx.moveTo(0, -13);
        ctx.lineTo(3, -6);
        ctx.lineTo(-3, -6);
        ctx.closePath();
        ctx.fill();

        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = palette.core;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, -1, 5.2, 12.5, 0, 0, Math.PI * 2);
        ctx.stroke();

        const flameLen = 11 + Math.random() * 7;
        const fg = ctx.createLinearGradient(0, 7, 0, 7 + flameLen);
        fg.addColorStop(0, '#ffffff');
        fg.addColorStop(0.4, palette.core);
        fg.addColorStop(1, palette.outer);
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.moveTo(-3.2, 7);
        ctx.lineTo(3.2, 7);
        ctx.lineTo(0, 7 + flameLen);
        ctx.closePath();
        ctx.fill();
      }

      ctx.restore();
    }
  }

  // ALL ENEMY PROJECTILES — Elongated Star Wars Imperial Green Laser Bolts!
  _renderEnemyBullets(ctx, S) {
    for (const b of this.enemyBullets) {
      const x = b.x * S;
      const y = b.y * S;
      const ang = Math.atan2(b.vy, b.vx) + Math.PI / 2;
      const len = (b.r * 4.2 + 8);
      const col = b.color || '#38ff5a';

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);

      // Subtle dark contrast backing so green Imperial lasers pop cleanly even over bright Hoth snow!
      ctx.fillStyle = 'rgba(0, 20, 6, 0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 0, b.r * 1.45 + 2, len * 0.58 + 2, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalCompositeOperation = 'lighter';
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, len * 0.65);
      glow.addColorStop(0, '#f2fff5');
      glow.addColorStop(0.35, col);
      glow.addColorStop(1, 'rgba(0, 255, 60, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.ellipse(0, 0, b.r * 2.1 + 3, len * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();

      // Razor-crisp green Star Wars laser bolt body + white-hot core
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.roundRect(-b.r * 0.72, -len * 0.5, b.r * 1.44, len, b.r * 0.72);
      ctx.fill();
      ctx.fillStyle = '#f4fff6';
      ctx.beginPath();
      ctx.roundRect(-b.r * 0.34, -len * 0.42, b.r * 0.68, len * 0.84, b.r * 0.34);
      ctx.fill();

      ctx.restore();
    }
  }

  _renderSmokeAndHaze(ctx, S) {
    for (const pt of this.particles) {
      if (pt.haze) {
        const t = clamp(pt.life / pt.maxLife, 0, 1);
        const r = pt.size * S * (1.4 - t * 0.4);
        const g = ctx.createRadialGradient(pt.x * S, pt.y * S, 0, pt.x * S, pt.y * S, r);
        g.addColorStop(0, `rgba(255, 225, 190, ${t * 0.14})`);
        g.addColorStop(1, 'rgba(255, 225, 190, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(pt.x * S, pt.y * S, r, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      if (pt.girder) {
        const t = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.save();
        ctx.translate(pt.x * S, pt.y * S);
        ctx.rotate(pt.ang);
        ctx.globalAlpha = t;
        ctx.fillStyle = '#2d333b';
        ctx.fillRect(-pt.size * S * 0.6, -2.5, pt.size * S * 1.2, 5);
        ctx.fillStyle = '#ff9838';
        ctx.fillRect(-pt.size * S * 0.5, -1, pt.size * S * 0.45, 2);
        ctx.restore();
        continue;
      }
      if (!pt.smoke) continue;
      const t = clamp(pt.life / pt.maxLife, 0, 1);
      const px0 = pt.x * S;
      const py0 = pt.y * S;
      const r = pt.size * S * (1.45 - t * 0.5);
      const g = ctx.createRadialGradient(px0, py0, r * 0.1, px0, py0, r);
      g.addColorStop(0, `rgba(28, 30, 36, ${t * 0.44})`);
      g.addColorStop(0.65, `rgba(42, 46, 54, ${t * 0.22})`);
      g.addColorStop(1, 'rgba(42, 46, 54, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(px0, py0, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  _renderSparkParticles(ctx, S) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const pt of this.particles) {
      if (!pt.spark) continue;
      const t = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.globalAlpha = t;
      ctx.strokeStyle = pt.color || '#ffd86b';
      ctx.lineWidth = Math.max(1.5, pt.size * 1.2);
      ctx.beginPath();
      ctx.moveTo(pt.x * S, pt.y * S);
      ctx.lineTo((pt.x - pt.vx * 0.032) * S, (pt.y - pt.vy * 0.032) * S);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderVolumetricExplosions(ctx, S) {
    if (!this.explosions.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const ex of this.explosions) {
      const exX = ex.x * S;
      const exY = ex.y * S;
      const t = clamp(ex.age / ex.dur, 0, 1);

      if (t < 0.32) {
        const ringR = (10 + t * 145) * ex.scale;
        ctx.strokeStyle = `rgba(255, 224, 155, ${(1 - t / 0.32) * 0.72})`;
        ctx.lineWidth = 3.5 * (1 - t / 0.32) + 1;
        ctx.beginPath();
        ctx.arc(exX, exY, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (t < 0.25) {
        const fa = 1 - t / 0.25;
        const fr = 38 * ex.scale * (0.6 + t * 2);
        const fg = ctx.createRadialGradient(exX, exY, 2, exX, exY, fr);
        fg.addColorStop(0, `rgba(255, 255, 255, ${fa})`);
        fg.addColorStop(0.45, `rgba(255, 215, 115, ${fa * 0.8})`);
        fg.addColorStop(1, 'rgba(255, 110, 20, 0)');
        ctx.fillStyle = fg;
        ctx.beginPath();
        ctx.arc(exX, exY, fr, 0, Math.PI * 2);
        ctx.fill();
      }

      for (const pf of ex.puffs) {
        const age = ex.age - pf.delay;
        if (age <= 0) continue;
        const pt = clamp(age / (ex.dur - pf.delay), 0, 1);
        const px0 = exX + (pf.ox + pf.vx * age) * S;
        const py0 = exY + (pf.oy + pf.vy * age) * S;
        const rad = pf.r * S * (0.45 + Math.sin(pt * Math.PI * 0.85) * 0.85);
        const alpha = (1 - pt) * (1 - pt * 0.45);
        const g = ctx.createRadialGradient(px0, py0, rad * 0.05, px0, py0, rad);
        if (pt < 0.38) {
          g.addColorStop(0, `rgba(255, 255, 240, ${alpha})`);
          g.addColorStop(0.32, `rgba(255, 205, 85, ${alpha * 0.92})`);
          g.addColorStop(0.7, `rgba(255, 92, 18, ${alpha * 0.62})`);
          g.addColorStop(1, 'rgba(180, 24, 0, 0)');
        } else {
          g.addColorStop(0, `rgba(255, 145, 45, ${alpha * 0.82})`);
          g.addColorStop(0.55, `rgba(185, 48, 12, ${alpha * 0.48})`);
          g.addColorStop(1, 'rgba(40, 10, 6, 0)');
        }
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px0, py0, rad, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawEnemy(ctx, e, S) {
    const spr = e.flash > 0 ? this.sprites.enemyFlashes[e.id] : this.sprites.enemies[e.id];
    const ex = Math.round(e.x * S);
    const ey = Math.round(e.y * S);

    if (spr) {
      if (e.layer === 'ground' && this.waveDef?.env !== 'space' && this.sprites.enemyShadows[e.id]) {
        const sh = this.sprites.enemyShadows[e.id];
        ctx.drawImage(sh, Math.round(ex - sh.width / 2 + 5), Math.round(ey - sh.height / 2 + 7));
      }

      const swivels = e.id === 'turbolaser_tower' || e.id === 'aa_emplacement';
      const isAngledFlyer = e.layer === 'air' && !e.isBoss && typeof e.heading === 'number' && Math.abs(e.heading - Math.PI / 2) > 0.04;
      const rx = -Math.cos(e.aimAngle) * (e.recoil || 0) * S * 0.6;
      const ry = -Math.sin(e.aimAngle) * (e.recoil || 0) * S * 0.6;

      if (swivels || isAngledFlyer) {
        const rot = swivels ? (e.aimAngle - Math.PI / 2) : (e.heading - Math.PI / 2);
        ctx.save();
        ctx.translate(ex + rx, ey + ry);
        ctx.rotate(rot);
        ctx.drawImage(spr, -spr.width / 2, -spr.height / 2);
        ctx.restore();
      } else {
        ctx.drawImage(spr, Math.round(ex + rx - spr.width / 2), Math.round(ey + ry - spr.height / 2));
      }

      // Unmistakable crimson rear Twin-Ion Engine exhaust vents aligned cleanly with TIE flight heading!
      if (e.id.startsWith('tie_')) {
        ctx.save();
        ctx.translate(ex + rx, ey + ry);
        if (isAngledFlyer) ctx.rotate(e.heading - Math.PI / 2);
        ctx.globalCompositeOperation = 'lighter';
        const rearY = -Math.round(spr.height * 0.28);
        const twinOff = e.id === 'tie_bomber' ? [-11, 11] : [-4, 4];
        const pulse = 0.72 + Math.sin(e.age * 24 + e.x) * 0.28;
        for (const tx of twinOff) {
          const g = ctx.createRadialGradient(tx, rearY, 0.5, tx, rearY - 4, 8 * pulse);
          g.addColorStop(0, '#fff2ee');
          g.addColorStop(0.38, 'rgba(255, 72, 48, 0.9)');
          g.addColorStop(1, 'rgba(255, 30, 10, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.ellipse(tx, rearY - 2, 4.5, 8.5 * pulse, 0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }

    // Imperial GREEN laser fire telegraph glint before firing!
    if (e.stunTimer <= 0 && e.firePattern !== 'none' && e.fireTimer > 0 && e.fireTimer < 0.16 && e.y > 6) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const ty = ey + (e.h * S) * 0.4;
      const tProg = 1 - e.fireTimer / 0.16;
      const g = ctx.createRadialGradient(ex, ty, 1, ex, ty, 10 * tProg + 3);
      g.addColorStop(0, '#f2fff5');
      g.addColorStop(0.5, e.laserShade || '#38ff5a');
      g.addColorStop(1, 'rgba(0, 255, 60, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(ex, ty, 10 * tProg + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Boss core pulse, entry invulnerability shimmer & green turbolaser salvo charge-up ring
    if (e.isBoss) {
      if (!e.inView) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const rad = Math.max(e.w, e.h) * S * 0.55;
        const pulse = 0.45 + Math.sin(e.age * 14) * 0.25;
        ctx.strokeStyle = `rgba(92, 224, 255, ${pulse})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(ex, ey, e.w * S * 0.56, e.h * S * 0.56, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      if (e.id === 'boss_ds2_reactor' || e.id === 'boss_shield_gate') {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const p = 0.68 + Math.sin(e.age * 6) * 0.32;
        const g = ctx.createRadialGradient(ex, ey, 4, ex, ey, 40 * p);
        if (e.id === 'boss_shield_gate') {
          g.addColorStop(0, 'rgba(170, 245, 255, 0.58)');
          g.addColorStop(0.5, 'rgba(42, 195, 255, 0.25)');
        } else {
          g.addColorStop(0, 'rgba(255, 210, 130, 0.62)');
          g.addColorStop(0.5, 'rgba(255, 110, 35, 0.28)');
        }
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ex, ey, 40 * p, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      if (e.fireTimer > 0 && e.fireTimer < 0.38) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const t = 1 - e.fireTimer / 0.38;
        ctx.strokeStyle = `rgba(72, 255, 110, ${t * 0.68})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(ex, ey + 14, (1 - t) * 34 + 8, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Named Imperial Ace Crimson-Gold Halo & Boss Hyperspace Drop-In Streak
    if (e.isAce) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const pulse = 0.65 + Math.sin(e.age * 10) * 0.35;
      ctx.strokeStyle = `rgba(255, 68, 68, ${pulse})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(ex, ey, Math.max(e.w, e.h) * S * 0.58, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (e.isBoss && e.hyperspaceTimer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const ht = e.hyperspaceTimer / 0.78;
      const wg = ctx.createLinearGradient(ex, 0, ex, ey + e.h * S * 0.5);
      wg.addColorStop(0, `rgba(180, 240, 255, ${ht * 0.85})`);
      wg.addColorStop(0.6, `rgba(60, 170, 255, ${ht * 0.55})`);
      wg.addColorStop(1, 'rgba(60, 170, 255, 0)');
      ctx.fillStyle = wg;
      ctx.fillRect(ex - e.w * S * 0.42, 0, e.w * S * 0.84, ey + e.h * S * 0.4);
      ctx.restore();
    }

    // Persistent Molten Hull Scorch Scars on Damaged Bosses
    if (e.isBoss && e.scars && e.scars.length > 0) {
      ctx.save();
      for (const sc of e.scars) {
        const sx = ex + sc.ox * S;
        const sy = ey + sc.oy * S;
        ctx.fillStyle = 'rgba(18, 12, 10, 0.78)';
        ctx.beginPath();
        ctx.arc(sx, sy, sc.r * S * 0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.fillStyle = 'rgba(255, 118, 32, 0.65)';
        ctx.beginPath();
        ctx.arc(sx, sy, sc.r * S * 0.34, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.restore();
    }

    // Star Destroyer Deflector Shield Dome Field (shimmers blue while turrets still stand!)
    if (e.isBoss && e.hasShieldDomes && e.turrets?.some((t) => !t.dead)) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const fa = e.shieldDeflectFlash > 0 ? 0.82 : 0.24 + Math.sin(e.age * 5) * 0.08;
      ctx.strokeStyle = `rgba(72, 224, 255, ${fa})`;
      ctx.lineWidth = e.shieldDeflectFlash > 0 ? 4 : 2;
      ctx.beginPath();
      ctx.ellipse(ex, ey, e.w * S * 0.54, e.h * S * 0.52, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Multi-Branch Crackling Electric-Blue Ion Cannon Stun Web!
    if (e.stunTimer > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const hw = (e.w * S) * 0.5;
      const hh = (e.h * S) * 0.5;
      for (let arc = 0; arc < 3; arc++) {
        ctx.strokeStyle = arc === 0 ? '#d6f7ff' : '#3ec8ff';
        ctx.lineWidth = arc === 0 ? 2.4 : 1.5;
        ctx.beginPath();
        let lx = ex - hw + rand(0, hw * 0.4);
        let ly = ey + rand(-hh, hh);
        ctx.moveTo(lx, ly);
        for (let seg = 1; seg <= 3; seg++) {
          lx = ex - hw + (hw * 2 * seg) / 3 + rand(-5, 5);
          ly = ey + rand(-hh * 0.85, hh * 0.85);
          ctx.lineTo(lx, ly);
        }
        ctx.stroke();
      }
      ctx.restore();
    }

    // INTEGRATED ANATOMICAL BOSS HARDPOINTS (ZERO pasted generic turret sprites!)
    // Highlights each unique built-in hull dome, turbolaser trench, hangar bay, or pylon cleanly,
    // leaving burning hull breaches when destroyed and unlocking the Main Core once all hardpoints fall!
    if (e.isBoss && e.turrets) {
      let anyAlive = false;
      for (const t of e.turrets) {
        const tx = Math.round((e.x + t.ox) * S);
        const ty = Math.round((e.y + t.oy) * S);
        const rad = Math.round((t.r || 16) * S * 0.72);

        if (t.dead) {
          // Charred destroyed hull breach + glowing molten embers right on the dead hardpoint!
          ctx.save();
          ctx.fillStyle = 'rgba(12, 10, 10, 0.86)';
          ctx.beginPath();
          ctx.arc(tx, ty, rad * 0.82, 0, Math.PI * 2);
          ctx.fill();
          ctx.globalCompositeOperation = 'lighter';
          const flick = 0.68 + Math.sin(e.age * 19 + t.ox) * 0.32;
          const fg = ctx.createRadialGradient(tx, ty, 1, tx, ty, rad * 0.88 * flick);
          fg.addColorStop(0, 'rgba(255, 224, 130, 0.85)');
          fg.addColorStop(0.45, 'rgba(255, 96, 24, 0.62)');
          fg.addColorStop(1, 'rgba(255, 30, 0, 0)');
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(tx, ty, rad * 0.88 * flick, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
          continue;
        }

        anyAlive = true;
        // Subtle diegetic energy signature matching the hardpoint's real Star Wars anatomy
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const pulse = 0.62 + Math.sin(e.age * 6 + t.ox) * 0.32;
        const glowCol =
          t.kind === 'dome' ? 'rgba(68, 224, 255, 0.48)'
          : t.kind === 'hangar' || t.kind === 'pylon' ? 'rgba(255, 178, 52, 0.46)'
          : 'rgba(255, 92, 68, 0.40)';
        const hg = ctx.createRadialGradient(tx, ty, 2, tx, ty, rad * 1.15);
        hg.addColorStop(0, t.flash > 0 ? 'rgba(255,255,255,0.9)' : glowCol);
        hg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = hg;
        ctx.beginPath();
        ctx.arc(tx, ty, rad * 1.15, 0, Math.PI * 2);
        ctx.fill();

        // Crisp Star Wars Rebel targeting brackets around active hardpoint (ZERO green!)
        const brkCol = t.kind === 'dome' ? '#5ae6ff' : '#ffb84d';
        ctx.strokeStyle = brkCol;
        ctx.globalAlpha = e.inView ? 0.84 * pulse : 0.25;
        ctx.lineWidth = 1.8;
        const b = Math.max(12, rad * 0.82);
        const arm = 6;
        ctx.beginPath();
        ctx.moveTo(tx - b, ty - b + arm); ctx.lineTo(tx - b, ty - b); ctx.lineTo(tx - b + arm, ty - b);
        ctx.moveTo(tx + b - arm, ty - b); ctx.lineTo(tx + b, ty - b); ctx.lineTo(tx + b, ty - b + arm);
        ctx.moveTo(tx - b, ty + b - arm); ctx.lineTo(tx - b, ty + b); ctx.lineTo(tx - b + arm, ty + b);
        ctx.moveTo(tx + b - arm, ty + b); ctx.lineTo(tx + b, ty + b); ctx.lineTo(tx + b, ty + b - arm);
        ctx.stroke();
        ctx.restore();

        // Compact mini integrity bar beneath active hardpoint when damaged or in view
        if (e.inView) {
          const pct = clamp(t.hp / Math.max(1, t.maxHp), 0, 1);
          const bw = 28;
          ctx.fillStyle = 'rgba(6, 10, 18, 0.8)';
          ctx.fillRect(tx - bw / 2, ty + b + 3, bw, 4);
          ctx.fillStyle = t.kind === 'dome' ? '#48dcff' : '#ff9c36';
          ctx.fillRect(tx - bw / 2 + 1, ty + b + 4, Math.round((bw - 2) * pct), 2);
        }
      }

      // PHASE 2: ALL HARDPOINTS DESTROYED -> Pulsing Crimson-Gold MAIN CORE TARGETING LOCK!
      if (!anyAlive && e.inView) {
        const cx = Math.round((e.x + (e.coreOffset?.ox || 0)) * S);
        const cy = Math.round((e.y + (e.coreOffset?.oy || 0)) * S);
        const pulse = 1 + Math.sin(e.age * 11) * 0.14;
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34 * pulse);
        cg.addColorStop(0, 'rgba(255, 240, 180, 0.72)');
        cg.addColorStop(0.5, 'rgba(255, 72, 48, 0.45)');
        cg.addColorStop(1, 'rgba(255, 40, 0, 0)');
        ctx.fillStyle = cg;
        ctx.beginPath();
        ctx.arc(cx, cy, 34 * pulse, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#ff5242';
        ctx.lineWidth = 2.4;
        const cb = Math.round(24 * pulse);
        ctx.beginPath();
        ctx.arc(cx, cy, cb, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = '#ffe078';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(cx - cb - 6, cy); ctx.lineTo(cx - cb + 6, cy);
        ctx.moveTo(cx + cb - 6, cy); ctx.lineTo(cx + cb + 6, cy);
        ctx.moveTo(cx, cy - cb - 6); ctx.lineTo(cx, cy - cb + 6);
        ctx.moveTo(cx, cy + cb - 6); ctx.lineTo(cx, cy + cb + 6);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  _drawPlayer(ctx, p, S) {
    const bankFrames = this.sprites.heroShips[this.activeShipId] || this.sprites.heroShips.xwing;
    const spr = bankFrames[p.bank] || bankFrames[0];
    const shipDef = this.activeShipDef || HERO_BY_ID.xwing;
    const px0 = Math.round(p.x * S);
    const py0 = Math.round(p.y * S);
    const x = Math.round(px0 - spr.width / 2);
    const y = Math.round(py0 - spr.height / 2);

    // Authentic pixel-aligned Rebel sublight engine wash (exact nozzle X-fractions & Y-fractions per ship!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const flameLen = 18 + (Math.floor(p.thrusterAnim) % 3) * 5 + rand(-2, 3);
    const nozzleY = py0 + Math.round(spr.height * (shipDef.engineYFrac - 0.5));
    const gimbal = -p.bankSmooth * 1.3;
    const xFracs = shipDef.engineXFracs || [-0.14, 0.14];
    for (const frac of xFracs) {
      const nx = px0 + spr.width * frac;
      const g = ctx.createLinearGradient(nx, nozzleY, nx + gimbal, nozzleY + flameLen);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.28, shipDef.engineColor || '#ff5a66');
      g.addColorStop(0.7, 'rgba(255, 88, 36, 0.72)');
      g.addColorStop(1, 'rgba(255, 40, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(nx - 3.8, nozzleY);
      ctx.lineTo(nx + 3.8, nozzleY);
      ctx.lineTo(nx + gimbal, nozzleY + flameLen);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // A-Wing Phase Boost holographic afterimages
    for (const ai of this.afterimages) {
      const aSpr = bankFrames[ai.bank] || bankFrames[0];
      ctx.save();
      ctx.globalAlpha = clamp(ai.life / ai.maxLife, 0, 1) * 0.48;
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(aSpr, Math.round(ai.x * S - aSpr.width / 2), Math.round(ai.y * S - aSpr.height / 2));
      ctx.restore();
    }

    // Barrel Roll 360-degree horizontal spin & S-foil opening flair!
    const rollScaleX = p.rollTimer > 0
      ? Math.max(0.18, Math.abs(Math.cos((1 - p.rollTimer / 0.48) * Math.PI * 2)))
      : 1.0;
    const sFoilScale = this.sFoilTimer > 0 ? 1 + Math.sin((this.sFoilTimer / 0.6) * Math.PI) * 0.08 : 1.0;

    if (p.invuln > 0 && Math.floor(p.invuln * 20) % 2 === 0 && p.shieldHitFlash <= 0 && p.rollTimer <= 0) {
      ctx.globalAlpha = 0.65;
    }
    ctx.save();
    ctx.translate(px0, py0);
    ctx.scale(rollScaleX * sFoilScale, sFoilScale);
    ctx.drawImage(spr, -spr.width / 2, -spr.height / 2);
    ctx.restore();
    ctx.globalAlpha = 1;

    if (Math.abs(p.bankSmooth) > 0.7) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const gx = px0 + (p.bankSmooth > 0 ? -10 : 10);
      const gy = py0 + 4;
      const sg = ctx.createRadialGradient(gx, gy, 1, gx, gy, 18);
      sg.addColorStop(0, 'rgba(255, 252, 235, 0.32)');
      sg.addColorStop(1, 'rgba(255, 252, 235, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(gx, gy, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (p.hitFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const hg = ctx.createRadialGradient(px0, py0, 4, px0, py0, 36);
      hg.addColorStop(0, 'rgba(255, 120, 60, 0.75)');
      hg.addColorStop(1, 'rgba(255, 40, 10, 0)');
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(px0, py0, 36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Cyan-blue Rebel Deflector Shield aura
    if (p.shields > 0 || p.shieldHitFlash > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const sg = ctx.createRadialGradient(px0, py0, 26, px0, py0, 48);
      sg.addColorStop(0, 'rgba(62, 230, 255, 0)');
      sg.addColorStop(0.75, p.shieldHitFlash > 0 ? 'rgba(255,255,255,0.55)' : 'rgba(62, 230, 255, 0.28)');
      sg.addColorStop(0.92, p.shieldHitFlash > 0 ? 'rgba(255,255,255,0.9)' : 'rgba(140, 245, 255, 0.55)');
      sg.addColorStop(1, 'rgba(62, 230, 255, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.ellipse(px0, py0, 44, 48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _renderBgFleetBattle(ctx, S, W, H) {
    // Distant Star Wars Capital Ship silhouettes + tiny far-field red/green turbolaser exchanges!
    ctx.save();
    ctx.globalAlpha = 0.34;
    // Left distant Mon Calamari MC80 Cruiser silhouette
    ctx.fillStyle = '#253952';
    ctx.beginPath();
    ctx.ellipse(46, 210, 14, 58, 0.14, 0, Math.PI * 2);
    ctx.fill();
    // Right distant Imperial Star Destroyer wedge silhouette
    ctx.fillStyle = '#2d3746';
    ctx.beginPath();
    ctx.moveTo(W - 56, 130);
    ctx.lineTo(W - 18, 260);
    ctx.lineTo(W - 94, 248);
    ctx.closePath();
    ctx.fill();

    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.55;
    for (const sh of this.bgFleetShots) {
      ctx.strokeStyle = sh.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sh.x * S, sh.y * S);
      ctx.lineTo((sh.x - sh.vx * 0.05) * S, (sh.y - sh.vy * 0.05) * S);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderAlliedUnits(ctx, S) {
    // Allied Escort Corvette / Transport
    if (this.alliedEscort && !this.alliedEscort.dead) {
      const es = this.alliedEscort;
      const spr = this.sprites.allies?.[es.kind];
      const ex = Math.round(es.x * S);
      const ey = Math.round(es.y * S);
      if (spr) {
        ctx.save();
        if (es.flash > 0) ctx.filter = 'brightness(1.8)';
        ctx.drawImage(spr, Math.round(ex - spr.width / 2), Math.round(ey - spr.height / 2));
        ctx.restore();
      }
      // Subtle cyan Escort Integrity Bar
      const bw = 64;
      const pct = clamp(es.hp / es.maxHp, 0, 1);
      ctx.fillStyle = 'rgba(5, 12, 22, 0.78)';
      ctx.fillRect(ex - bw / 2, ey + 66, bw, 6);
      ctx.fillStyle = pct > 0.4 ? '#3ee6ff' : '#ff6842';
      ctx.fillRect(ex - bw / 2 + 1, ey + 67, Math.round((bw - 2) * pct), 4);
      ctx.font = 'bold 10px Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#9eefff';
      ctx.fillText(es.name, ex, ey + 83);
    }

    // Allied Wingmen Fly-Bys (Red Two & Red Three)
    for (const wm of this.wingmen) {
      const spr = this.sprites.heroShips[wm.shipId]?.[0];
      if (!spr) continue;
      const dw = Math.round(spr.width * 0.84);
      const dh = Math.round(spr.height * 0.84);
      ctx.drawImage(spr, Math.round(wm.x * S - dw / 2), Math.round(wm.y * S - dh / 2), dw, dh);
    }
  }

  _renderTowCable(ctx, S) {
    if (!this.towCable || !this.player || !this.towCable.target || this.towCable.target.dead) return;
    const p = this.player;
    const t = this.towCable.target;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = '#6fe8ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(p.x * S, p.y * S);
    ctx.lineTo(t.x * S, t.y * S);
    ctx.stroke();
    // Glowing snare loop tightening around walker legs!
    const rad = Math.max(t.w, t.h) * S * (0.45 + Math.sin(this.towCable.angle) * 0.08);
    ctx.strokeStyle = '#ffe078';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(t.x * S, t.y * S, rad, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  _renderShockRings(ctx, S) {
    if (!this.shockRings.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const sr of this.shockRings) {
      const a = clamp(1 - sr.age / sr.dur, 0, 1);
      ctx.strokeStyle = sr.color || '#ffb636';
      ctx.globalAlpha = a * 0.85;
      ctx.lineWidth = 5 * a + 1.5;
      ctx.beginPath();
      ctx.arc(sr.x * S, sr.y * S, sr.r * S, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  _renderTrenchWalls(ctx, W, H) {
    const a = this.trenchWallsAlpha;
    const wallW = Math.round(44 * a);
    ctx.save();
    // Armored Death Star trench canyon walls flanking left & right edges
    const lg = ctx.createLinearGradient(0, 0, wallW, 0);
    lg.addColorStop(0, '#10161f');
    lg.addColorStop(0.75, '#2b3646');
    lg.addColorStop(1, '#58697e');
    ctx.fillStyle = lg;
    ctx.fillRect(0, 0, wallW, H);

    const rg = ctx.createLinearGradient(W, 0, W - wallW, 0);
    rg.addColorStop(0, '#10161f');
    rg.addColorStop(0.75, '#2b3646');
    rg.addColorStop(1, '#58697e');
    ctx.fillStyle = rg;
    ctx.fillRect(W - wallW, 0, wallW, H);

    // Scrolling armored trench bulkhead ribs
    const ribOff = Math.floor((this.scrollY * 2.4) % 72);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    for (let y = ribOff - 72; y < H; y += 72) {
      ctx.fillRect(0, y, wallW, 8);
      ctx.fillRect(W - wallW, y, wallW, 8);
    }
    ctx.restore();
  }

  _renderFgObstacles(ctx, S) {
    ctx.save();
    ctx.globalAlpha = 0.46;
    for (const ob of this.fgObstacles) {
      ctx.save();
      ctx.translate(ob.x * S, ob.y * S);
      ctx.rotate(ob.rot);
      if (ob.isGirder) {
        ctx.fillStyle = '#334254';
        ctx.fillRect(-ob.r * S * 1.4, -5, ob.r * S * 2.8, 10);
        ctx.strokeStyle = '#6c85a3';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-ob.r * S * 1.4, -5, ob.r * S * 2.8, 10);
      } else {
        ctx.fillStyle = '#3b3735';
        ctx.beginPath();
        ctx.moveTo(-ob.r * S, -ob.r * S * 0.4);
        ctx.lineTo(-ob.r * S * 0.3, -ob.r * S);
        ctx.lineTo(ob.r * S * 0.8, -ob.r * S * 0.6);
        ctx.lineTo(ob.r * S, ob.r * S * 0.5);
        ctx.lineTo(0, ob.r * S * 0.9);
        ctx.lineTo(-ob.r * S * 0.85, ob.r * S * 0.4);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  _renderWeather(ctx, S, W, H) {
    const wx = this.waveDef?.weather;
    ctx.save();
    if (wx === 'snow') {
      ctx.fillStyle = 'rgba(235, 248, 255, 0.72)';
      for (const d of this.weatherDrops) {
        ctx.beginPath();
        ctx.arc(d.x * S, d.y * S, d.size, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (wx === 'rain') {
      ctx.strokeStyle = 'rgba(170, 215, 255, 0.48)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (const d of this.weatherDrops) {
        ctx.moveTo(d.x * S, d.y * S);
        ctx.lineTo((d.x - 3.5) * S, (d.y + 13) * S);
      }
      ctx.stroke();
      if (this.lightningAlpha > 0.02) {
        ctx.fillStyle = `rgba(215, 240, 255, ${this.lightningAlpha})`;
        ctx.fillRect(0, 0, W, H);
      }
    } else if (wx === 'embers') {
      ctx.globalCompositeOperation = 'lighter';
      for (const d of this.weatherDrops) {
        ctx.fillStyle = d.size > 2.4 ? 'rgba(255, 198, 72, 0.8)' : 'rgba(255, 92, 28, 0.72)';
        ctx.beginPath();
        ctx.arc(d.x * S, d.y * S, d.size * 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (wx === 'haze') {
      ctx.fillStyle = 'rgba(255, 232, 185, 0.09)';
      for (const d of this.weatherDrops) {
        ctx.beginPath();
        ctx.ellipse(d.x * S, d.y * S, 46, 16, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }
}
