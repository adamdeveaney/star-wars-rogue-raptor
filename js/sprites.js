// Star Wars: Rogue Raptor — HD Sprite Atlas Loader (5 Rebel Starfighters + 27 Imperial Units/Bosses)
// Loads assets/sprites_sw.png, assets/ui_icons_sw.jpg, and assets/ui_hangar_bay.jpg seamlessly!

import { HD_ATLAS_RECTS } from './atlas_data.js?v=5';
import { BOSS_ATLAS_RECTS } from './boss_atlas_data.js?v=8';
import { UI_ICON_RECTS } from './ui_atlas_data.js?v=6';
import { ENEMY_TYPES } from './data.js?v=8';

const HD_ATLAS_URL = new URL('../assets/sprites_sw.png?v=5', import.meta.url).href;
const BOSS_ATLAS_URL = new URL('../assets/sprites_bosses.png?v=8', import.meta.url).href;
const UI_ICONS_URL = new URL('../assets/ui_icons_sw.jpg?v=6', import.meta.url).href;
const UI_BAY_URL = new URL('../assets/ui_hangar_bay.jpg?v=1', import.meta.url).href;

const HERO_IDS = ['xwing', 'ywing', 'awing', 'bwing', 'snowspeeder'];

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function makeSoftShadow(src) {
  const pad = 8;
  const c = makeCanvas(src.width + pad * 2, src.height + pad * 2);
  const ctx = c.getContext('2d');
  ctx.filter = 'blur(3px)';
  ctx.drawImage(src, pad, pad);
  ctx.filter = 'none';
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.54)';
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

function makeFlash(src) {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

function makeBankedShip(heroCanvas, bank, targetH = 86) {
  // Smooth 3D horizontal foreshortening & sunlit banking sheen (-2..+2)
  const scale = targetH / Math.max(heroCanvas.height, heroCanvas.width * 0.82);
  const baseW = Math.round(heroCanvas.width * scale);
  const baseH = Math.round(heroCanvas.height * scale);
  const compress = 1 - Math.abs(bank) * 0.11;
  const w = Math.max(24, Math.round(baseW * compress));
  const h = Math.max(24, baseH);
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(heroCanvas, 0, 0, w, h);

  if (bank !== 0) {
    ctx.globalCompositeOperation = 'source-atop';
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    if (bank < 0) {
      grad.addColorStop(0, 'rgba(0,0,0,0.22)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0)');
      grad.addColorStop(1, 'rgba(255,255,255,0.16)');
    } else {
      grad.addColorStop(0, 'rgba(255,255,255,0.16)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0)');
      grad.addColorStop(1, 'rgba(0,0,0,0.22)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  return c;
}

function makeDeadTurret(src) {
  const c = makeCanvas(src.width, src.height);
  const ctx = c.getContext('2d');
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(18, 12, 10, 0.8)';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = 'rgba(255, 95, 25, 0.48)';
  ctx.beginPath();
  ctx.arc(c.width / 2, c.height / 2, 6, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function buildFallbackShip(color = '#d2dbe6') {
  const c = makeCanvas(56, 68);
  const ctx = c.getContext('2d');
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(28, 4);
  ctx.lineTo(52, 58);
  ctx.lineTo(28, 48);
  ctx.lineTo(4, 58);
  ctx.closePath();
  ctx.fill();
  return c;
}

function buildFallbackEnemy(w = 48, h = 48) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#6f7c8c';
  ctx.beginPath();
  ctx.arc(w / 2, h / 2, Math.min(w, h) * 0.36, 0, Math.PI * 2);
  ctx.fill();
  return c;
}

function buildPickupSprite(kind) {
  const c = makeCanvas(34, 34);
  const ctx = c.getContext('2d');
  const cx = 17, cy = 17;

  if (kind === 'cash') {
    // Authentic Imperial/Alliance Beskar Credit Data Chip (beveled gold & slate ingot)
    ctx.fillStyle = '#182230';
    ctx.strokeStyle = '#ffcb52';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(6, 4, 22, 26, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffb636';
    ctx.fillRect(10, 8, 14, 5);
    ctx.fillStyle = '#ffe99a';
    ctx.fillRect(10, 15, 6, 4);
    ctx.fillRect(18, 15, 6, 4);
    ctx.fillStyle = '#ff8a24';
    ctx.fillRect(10, 21, 14, 5);
  } else if (kind === 'hull') {
    // Classic R2 Astromech Repair Droid Dome! (Silver + Royal Blue + Crimson sensor eye)
    ctx.fillStyle = '#dce6f2';
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#485e78';
    ctx.lineWidth = 2;
    ctx.stroke();
    // Blue R2 dome panels
    ctx.fillStyle = '#1c6bd6';
    ctx.fillRect(cx - 8, cy - 10, 16, 6);
    ctx.fillRect(cx - 10, cy + 4, 6, 5);
    ctx.fillRect(cx + 4, cy + 4, 6, 5);
    // Dark photoreceptor & red logic indicator
    ctx.fillStyle = '#0e141c';
    ctx.beginPath();
    ctx.arc(cx, cy - 7, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff3838';
    ctx.beginPath();
    ctx.arc(cx + 5, cy, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3ee6ff';
    ctx.fillRect(cx - 5, cy - 1, 7, 2.5);
  } else {
    // Glowing Cyan-Blue Coaxium / Deflector Shield Energy Cell
    ctx.fillStyle = '#2d3f54';
    ctx.fillRect(9, 4, 16, 5);
    ctx.fillRect(9, 25, 16, 5);
    const g = ctx.createLinearGradient(10, 9, 24, 25);
    g.addColorStop(0, '#c8fbff');
    g.addColorStop(0.5, '#26c8ff');
    g.addColorStop(1, '#1066c4');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(10, 9, 14, 16, 3);
    ctx.fill();
    ctx.strokeStyle = '#a4f5ff';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(15, 11, 3, 12);
  }
  return c;
}

function buildAlliedCorvette() {
  // Crisp Top-Down CR90 Corellian Corvette (Tantive IV Blockade Runner)
  const c = makeCanvas(72, 136);
  const ctx = c.getContext('2d');
  // 11-engine rectangular rear thruster block
  ctx.fillStyle = '#b4c2d1';
  ctx.fillRect(14, 96, 44, 30);
  ctx.fillStyle = '#5c6c80';
  ctx.fillRect(16, 98, 40, 26);
  // Central spine & Rebel crimson command stripe
  ctx.fillStyle = '#dce5ef';
  ctx.fillRect(26, 26, 20, 74);
  ctx.fillStyle = '#b8282e';
  ctx.fillRect(32, 34, 8, 56);
  // Side escape pod modules
  ctx.fillStyle = '#c5d2e0';
  ctx.fillRect(18, 48, 36, 18);
  ctx.fillStyle = '#8b9db2';
  ctx.fillRect(22, 52, 28, 10);
  // Iconic hammerhead bridge bow
  ctx.fillStyle = '#e6eef7';
  ctx.beginPath();
  ctx.roundRect(12, 8, 48, 22, 8);
  ctx.fill();
  ctx.fillStyle = '#b8282e';
  ctx.fillRect(16, 14, 40, 5);
  ctx.fillStyle = '#182536';
  ctx.fillRect(26, 10, 20, 4);
  // Glowing blue engine exhaust nozzles
  ctx.fillStyle = '#7ceeff';
  for (let i = 0; i < 5; i++) {
    ctx.fillRect(17 + i * 8, 125, 5, 7);
  }
  return c;
}

function buildAlliedTransport() {
  // Crisp Top-Down GR-75 Rebel Medium Transport (Hoth Evacuation)
  const c = makeCanvas(64, 118);
  const ctx = c.getContext('2d');
  // Armored clam-shell dorsal hull
  const g = ctx.createLinearGradient(12, 0, 52, 0);
  g.addColorStop(0, '#8d9cae');
  g.addColorStop(0.5, '#dbe4ee');
  g.addColorStop(1, '#8494a6');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(32, 56, 22, 48, 0, 0, Math.PI * 2);
  ctx.fill();
  // Ribbed hull armor plates
  ctx.strokeStyle = '#536478';
  ctx.lineWidth = 2;
  for (let y = 26; y <= 84; y += 12) {
    ctx.beginPath();
    ctx.moveTo(14, y);
    ctx.lineTo(50, y);
    ctx.stroke();
  }
  // Rear command tower & crimson Alliance stripe
  ctx.fillStyle = '#c4362c';
  ctx.fillRect(28, 24, 8, 54);
  ctx.fillStyle = '#4b5c70';
  ctx.fillRect(24, 84, 16, 14);
  // Sublight glow ports
  ctx.fillStyle = '#ff9842';
  ctx.fillRect(20, 102, 8, 6);
  ctx.fillRect(36, 102, 8, 6);
  return c;
}

function buildFallbackIcon() {
  const c = makeCanvas(56, 56);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#152030';
  ctx.fillRect(0, 0, 56, 56);
  ctx.strokeStyle = '#486282';
  ctx.strokeRect(2, 2, 52, 52);
  return c;
}

function buildFallbackBay() {
  const c = makeCanvas(216, 162);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#141a24';
  ctx.fillRect(0, 0, 216, 162);
  return c;
}

export function createSpriteBank(enemyIds, itemIds, onHdLoaded) {
  const bank = {
    scale: 2,
    hdReady: false,
    heroHiRes: {},
    heroShips: {},       // heroShips[shipId][bank]
    heroShadows: {},     // heroShadows[shipId][bank]
    // Convenience aliases kept synced to active ship
    player: {},
    playerShadow: {},
    enemies: {},
    enemyShadows: {},
    enemyFlashes: {},
    bossTurret: buildFallbackEnemy(36, 36),
    bossTurretDead: buildFallbackEnemy(36, 36),
    crater: buildFallbackEnemy(56, 56),
    craters: {},
    pickups: {
      cash: buildPickupSprite('cash'),
      hull: buildPickupSprite('hull'),
      shield: buildPickupSprite('shield'),
    },
    allies: {
      corvette: buildAlliedCorvette(),
      transport: buildAlliedTransport(),
    },
    icons: {},
    ui: {
      hangarBayCanvas: buildFallbackBay(),
    },
  };

  // Populate instant fallbacks for all 5 Hero Ships
  for (const sid of HERO_IDS) {
    const fb = buildFallbackShip();
    bank.heroHiRes[sid] = fb;
    bank.heroShips[sid] = {};
    bank.heroShadows[sid] = {};
    for (let b = -2; b <= 2; b++) {
      const f = makeBankedShip(fb, b);
      bank.heroShips[sid][b] = f;
      bank.heroShadows[sid][b] = makeSoftShadow(f);
    }
  }
  bank.player = bank.heroShips.xwing;
  bank.playerShadow = bank.heroShadows.xwing;

  for (const id of enemyIds) {
    const fb = buildFallbackEnemy(48, 48);
    bank.enemies[id] = fb;
    bank.enemyShadows[id] = makeSoftShadow(fb);
    bank.enemyFlashes[id] = makeFlash(fb);
  }

  for (const id of itemIds) {
    bank.icons[id] = buildFallbackIcon();
  }
  bank.icons.bomb_emblem = buildFallbackIcon();

  // Load Star Wars HD sprite atlas asynchronously
  const atlasImg = new Image();
  const unpackAtlas = () => {
    if (!atlasImg.naturalWidth || bank.hdReady) return;
    const slice = (name) => {
      const r = HD_ATLAS_RECTS[name];
      if (!r) return null;
      const c = makeCanvas(r.w, r.h);
      const ctx = c.getContext('2d');
      ctx.drawImage(atlasImg, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
      return c;
    };

    for (const sid of HERO_IDS) {
      const raw = slice(`hero_${sid}`);
      if (raw) {
        bank.heroHiRes[sid] = raw;
        const targetH = sid === 'bwing' ? 76 : sid === 'awing' ? 76 : sid === 'ywing' ? 92 : 86;
        for (let b = -2; b <= 2; b++) {
          const frame = makeBankedShip(raw, b, targetH);
          bank.heroShips[sid][b] = frame;
          bank.heroShadows[sid][b] = makeSoftShadow(frame);
        }
      }
    }
    bank.player = bank.heroShips.xwing;
    bank.playerShadow = bank.heroShadows.xwing;

    for (const id of enemyIds) {
      if (BOSS_ATLAS_RECTS[id]) continue; // Giant unique ILM bosses load from dedicated sprites_bosses.png!
      const def = ENEMY_TYPES[id];
      const baseKey = def?.spriteId || id;
      const raw = slice(baseKey);
      if (raw) {
        let hd = raw;
        const sc = def?.spriteScale || 1;
        if (sc !== 1) {
          const nw = Math.max(12, Math.round(raw.width * sc));
          const nh = Math.max(12, Math.round(raw.height * sc));
          const scaled = makeCanvas(nw, nh);
          const sctx = scaled.getContext('2d');
          sctx.imageSmoothingEnabled = true;
          sctx.imageSmoothingQuality = 'high';
          sctx.drawImage(raw, 0, 0, nw, nh);
          hd = scaled;
        }
        bank.enemies[id] = hd;
        bank.enemyShadows[id] = makeSoftShadow(hd);
        bank.enemyFlashes[id] = makeFlash(hd);
      }
    }

    const hdTurret = slice('boss_turret');
    if (hdTurret) {
      bank.bossTurret = hdTurret;
      bank.bossTurretDead = makeDeadTurret(hdTurret);
    }

    const hdCrater = slice('crater');
    if (hdCrater) bank.crater = hdCrater;
    for (const bk of ['snow', 'sand', 'metal', 'lava', 'glass', 'dirt']) {
      const bc = slice(`crater_${bk}`);
      if (bc) bank.craters[bk] = bc;
    }

    bank.hdReady = true;
    onHdLoaded?.();
  };

  atlasImg.onload = unpackAtlas;
  atlasImg.decoding = 'async';
  atlasImg.src = HD_ATLAS_URL;
  if (atlasImg.complete && atlasImg.naturalWidth > 0) unpackAtlas();

  // Load Dedicated High-Res Giant Star Wars Boss Atlas (18 Unique ILM Studio Bosses!)
  const bossImg = new Image();
  let bossesUnpacked = false;
  const unpackBosses = () => {
    if (!bossImg.naturalWidth || bossesUnpacked) return;
    bossesUnpacked = true;
    for (const [id, r] of Object.entries(BOSS_ATLAS_RECTS)) {
      const c = makeCanvas(r.w, r.h);
      const ctx = c.getContext('2d');
      ctx.drawImage(bossImg, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
      bank.enemies[id] = c;
      bank.enemyShadows[id] = makeSoftShadow(c);
      bank.enemyFlashes[id] = makeFlash(c);
    }
    onHdLoaded?.();
  };
  bossImg.onload = unpackBosses;
  bossImg.decoding = 'async';
  bossImg.src = BOSS_ATLAS_URL;
  if (bossImg.complete && bossImg.naturalWidth > 0) unpackBosses();

  // Load 16 Star Wars weapon & utility icons
  const iconsImg = new Image();
  let iconsUnpacked = false;
  const unpackIcons = () => {
    if (!iconsImg.naturalWidth || iconsUnpacked) return;
    iconsUnpacked = true;
    for (const [id, r] of Object.entries(UI_ICON_RECTS)) {
      const c = makeCanvas(r.w, r.h);
      const ctx = c.getContext('2d');
      ctx.drawImage(iconsImg, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
      bank.icons[id] = c;
    }
    onHdLoaded?.();
  };
  iconsImg.onload = unpackIcons;
  iconsImg.decoding = 'async';
  iconsImg.src = UI_ICONS_URL;
  if (iconsImg.complete && iconsImg.naturalWidth > 0) unpackIcons();

  // Load Rebel Alliance Hangar Bay Turntable
  const bayImg = new Image();
  let bayLoaded = false;
  const unpackBay = () => {
    if (!bayImg.naturalWidth || bayLoaded) return;
    bayLoaded = true;
    const c = makeCanvas(bayImg.naturalWidth, bayImg.naturalHeight);
    const ctx = c.getContext('2d');
    ctx.drawImage(bayImg, 0, 0);
    bank.ui.hangarBayCanvas = c;
    onHdLoaded?.();
  };
  bayImg.onload = unpackBay;
  bayImg.decoding = 'async';
  bayImg.src = UI_BAY_URL;
  if (bayImg.complete && bayImg.naturalWidth > 0) unpackBay();

  return bank;
}
