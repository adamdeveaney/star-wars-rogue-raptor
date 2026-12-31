// Star Wars: Rogue Raptor — 20 Lore-Accurate Mission Backdrops
// - 12 Planetary/Trench maps: 540x4200 seamlessly stitched non-repeating terrains (zero repeat!)
// - 8 Space maps: Seamless deep starfield + separate slow-drifting high-res planet overlay!

const MAP_W = 540;
const CLOUD_H = 1920;

const MAP_CONFIG = {
  ferrix_docks: { env: 'surface', crater: 'dirt', fallback: '#463326', grade: 'rgba(255, 178, 110, 0.05)', clouds: 'dust' },
  aldhani_dam: { env: 'surface', crater: 'dirt', fallback: '#2c3d2e', grade: 'rgba(130, 215, 225, 0.055)', clouds: 'mist' },
  lothal_city: { env: 'surface', crater: 'metal', fallback: '#66583a', grade: 'rgba(255, 210, 130, 0.05)', clouds: 'light' },
  atollon_space: { env: 'space', crater: 'none', hasPlanet: true, fallback: '#110d1b', grade: 'rgba(180, 105, 165, 0.045)', clouds: 'stars' },

  scarif_space: { env: 'space', crater: 'none', hasPlanet: true, fallback: '#071422', grade: 'rgba(70, 215, 255, 0.05)', clouds: 'stars' },
  scarif_beach: { env: 'surface', crater: 'sand', fallback: '#1a6c88', grade: 'rgba(145, 235, 255, 0.045)', clouds: 'tropical' },
  tantive_space: { env: 'space', crater: 'none', hasPlanet: true, fallback: '#100d0b', grade: 'rgba(255, 196, 125, 0.04)', clouds: 'stars' },
  death_star_trench: { env: 'trench', crater: 'metal', fallback: '#2b3038', grade: 'rgba(145, 175, 215, 0.04)', clouds: 'none' },
  yavin_jungle: { env: 'surface', crater: 'dirt', fallback: '#1d3620', grade: 'rgba(165, 225, 145, 0.045)', clouds: 'mist' },
  yavin_space: { env: 'space', crater: 'none', hasPlanet: true, fallback: '#180c09', grade: 'rgba(255, 130, 68, 0.05)', clouds: 'stars' },
  hoth_surface: { env: 'surface', crater: 'snow', fallback: '#bfd2e4', grade: 'rgba(165, 218, 255, 0.055)', clouds: 'snow' },
  hoth_space: { env: 'space', crater: 'none', hasPlanet: true, fallback: '#0a121f', grade: 'rgba(145, 210, 255, 0.045)', clouds: 'stars' },

  bespin_clouds: { env: 'surface', crater: 'none', fallback: '#b86852', grade: 'rgba(255, 168, 105, 0.065)', clouds: 'sunset' },
  sullust_lava: { env: 'surface', crater: 'lava', fallback: '#261816', grade: 'rgba(255, 96, 36, 0.07)', clouds: 'embers' },
  endor_space: { env: 'space', crater: 'none', hasPlanet: true, fallback: '#08120e', grade: 'rgba(95, 190, 215, 0.035)', clouds: 'stars' },
  ds2_superstructure: { env: 'trench', crater: 'metal', fallback: '#1b2029', grade: 'rgba(255, 150, 72, 0.05)', clouds: 'embers' },

  kuat_shipyards: { env: 'space', crater: 'none', hasPlanet: true, fallback: '#0c1220', grade: 'rgba(115, 185, 255, 0.045)', clouds: 'stars' },
  coruscant_liberation: { env: 'surface', crater: 'metal', fallback: '#111626', grade: 'rgba(110, 175, 255, 0.05)', clouds: 'none' },
  mandalore_ruins: { env: 'surface', crater: 'glass', fallback: '#1c2a2e', grade: 'rgba(90, 195, 200, 0.05)', clouds: 'mist' },
  peridea_chimaera: { env: 'space', crater: 'none', hasPlanet: true, fallback: '#140f1c', grade: 'rgba(210, 168, 105, 0.05)', clouds: 'stars' },
};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildFallbackGround(mapId) {
  const cfg = MAP_CONFIG[mapId] || MAP_CONFIG.ferrix_docks;
  const c = makeCanvas(MAP_W, 960);
  const ctx = c.getContext('2d');
  ctx.fillStyle = cfg.fallback;
  ctx.fillRect(0, 0, MAP_W, 960);
  return c;
}

function buildOverlayPair(kind, seed) {
  if (kind === 'none') return { clouds: null, cloudShadows: null };
  const cloudC = makeCanvas(MAP_W, CLOUD_H);
  const cctx = cloudC.getContext('2d');
  const rng = makeRng(seed * 199 + 13);

  if (kind === 'stars') {
    for (let i = 0; i < 115; i++) {
      const x = Math.floor(rng() * MAP_W);
      const y = Math.floor(rng() * CLOUD_H);
      const r = rng() < 0.2 ? 1.8 : 1.0;
      const col = i % 5 === 0 ? 'rgba(180,225,255,0.52)' : i % 7 === 0 ? 'rgba(255,220,175,0.45)' : 'rgba(255,255,255,0.48)';
      cctx.fillStyle = col;
      cctx.beginPath();
      cctx.arc(x, y, r, 0, Math.PI * 2);
      cctx.fill();
    }
    return { clouds: cloudC, cloudShadows: null };
  }

  if (kind === 'embers') {
    for (let i = 0; i < 85; i++) {
      const x = Math.floor(rng() * MAP_W);
      const y = Math.floor(rng() * CLOUD_H);
      const r = rng() < 0.25 ? 2.2 : 1.2;
      cctx.fillStyle = i % 2 === 0 ? 'rgba(255, 145, 55, 0.55)' : 'rgba(255, 225, 130, 0.45)';
      cctx.beginPath();
      cctx.arc(x, y, r, 0, Math.PI * 2);
      cctx.fill();
    }
    return { clouds: cloudC, cloudShadows: null };
  }

  if (kind === 'snow') {
    for (let i = 0; i < 130; i++) {
      const x = Math.floor(rng() * MAP_W);
      const y = Math.floor(rng() * CLOUD_H);
      const r = rng() < 0.22 ? 2.0 : 1.1;
      cctx.fillStyle = 'rgba(245, 252, 255, 0.45)';
      cctx.beginPath();
      cctx.arc(x, y, r, 0, Math.PI * 2);
      cctx.fill();
    }
    return { clouds: cloudC, cloudShadows: null };
  }

  const shadowC = makeCanvas(MAP_W, CLOUD_H);
  const sctx = shadowC.getContext('2d');
  const puffRgb =
    kind === 'sunset' ? '255, 210, 175'
    : kind === 'dust' ? '245, 218, 192'
    : kind === 'mist' ? '230, 245, 240'
    : '242, 250, 255';
  const count = kind === 'sunset' ? 11 : 8;

  for (let i = 0; i < count; i++) {
    const cx = Math.floor(rng() * MAP_W);
    const cy = Math.floor(rng() * CLOUD_H);
    const puffs = 4 + Math.floor(rng() * 3);
    for (let p = 0; p < puffs; p++) {
      const ox = Math.round((rng() - 0.5) * 115);
      const oy = Math.round((rng() - 0.5) * 52);
      const r = 28 + Math.floor(rng() * 32);

      const drawAt = (wy) => {
        const cg = cctx.createRadialGradient(cx + ox - 5, wy + oy - 5, r * 0.1, cx + ox, wy + oy, r);
        cg.addColorStop(0, `rgba(${puffRgb}, 0.15)`);
        cg.addColorStop(0.55, `rgba(${puffRgb}, 0.08)`);
        cg.addColorStop(1, `rgba(${puffRgb}, 0)`);
        cctx.fillStyle = cg;
        cctx.beginPath();
        cctx.arc(cx + ox, wy + oy, r, 0, Math.PI * 2);
        cctx.fill();

        const sx = cx + ox + 38;
        const sy = wy + oy + 44;
        const sg = sctx.createRadialGradient(sx, sy, r * 0.1, sx, sy, r * 1.05);
        sg.addColorStop(0, 'rgba(0, 6, 14, 0.20)');
        sg.addColorStop(0.6, 'rgba(0, 6, 14, 0.10)');
        sg.addColorStop(1, 'rgba(0, 6, 14, 0)');
        sctx.fillStyle = sg;
        sctx.beginPath();
        sctx.arc(sx, sy, r * 1.05, 0, Math.PI * 2);
        sctx.fill();
      };

      drawAt(cy);
      if (cy < 180) drawAt(cy + CLOUD_H);
      if (cy > CLOUD_H - 180) drawAt(cy - CLOUD_H);
    }
  }
  return { clouds: cloudC, cloudShadows: shadowC };
}

export class BackdropCache {
  constructor() {
    this.images = {};
    this.planets = {};
    this.loading = {};
    this.fallbacks = {};
    this.overlays = {};

    for (const kind of ['none', 'stars', 'embers', 'snow', 'dust', 'mist', 'light', 'tropical', 'sunset']) {
      this.overlays[kind] = buildOverlayPair(kind, kind.charCodeAt(0) * 19 + kind.length * 7);
    }

    this.ensureLoaded('ferrix_docks');
    this.ensureLoaded('scarif_space');
  }

  ensureLoaded(mapId) {
    const id = MAP_CONFIG[mapId] ? mapId : 'ferrix_docks';
    if (this.loading[id]) return;
    this.loading[id] = true;

    const url = new URL(`../assets/bg_${id}.jpg?v=8`, import.meta.url).href;
    const img = new Image();
    const bake = () => {
      if (!img.naturalWidth || this.images[id]) return;
      const c = makeCanvas(img.naturalWidth, img.naturalHeight);
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      this.images[id] = c;
    };
    img.onload = bake;
    img.decoding = 'async';
    img.src = url;
    if (img.complete && img.naturalWidth > 0) bake();

    // Space maps also load a separate slow-drifting transparent high-res planet overlay!
    if (MAP_CONFIG[id].hasPlanet) {
      const pUrl = new URL(`../assets/planet_${id}.png?v=5`, import.meta.url).href;
      const pImg = new Image();
      const bakeP = () => {
        if (!pImg.naturalWidth || this.planets[id]) return;
        const c = makeCanvas(pImg.naturalWidth, pImg.naturalHeight);
        const ctx = c.getContext('2d');
        ctx.drawImage(pImg, 0, 0);
        this.planets[id] = c;
      };
      pImg.onload = bakeP;
      pImg.decoding = 'async';
      pImg.src = pUrl;
      if (pImg.complete && pImg.naturalWidth > 0) bakeP();
    }
  }

  get(mapId) {
    const id = MAP_CONFIG[mapId] ? mapId : 'ferrix_docks';
    this.ensureLoaded(id);
    if (!this.fallbacks[id]) {
      this.fallbacks[id] = buildFallbackGround(id);
    }
    const cfg = MAP_CONFIG[id];
    const ov = this.overlays[cfg.clouds] || { clouds: null, cloudShadows: null };
    return {
      ground: this.images[id] || this.fallbacks[id],
      planet: this.planets[id] || null,
      craterKind: cfg.crater || 'dirt',
      clouds: ov.clouds,
      cloudShadows: ov.cloudShadows,
      env: cfg.env,
      atmos: {
        gradeColor: cfg.grade,
        gradeOp: 'screen',
        isSpace: cfg.env === 'space' || cfg.env === 'trench',
      },
    };
  }
}
