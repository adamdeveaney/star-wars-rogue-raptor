// Star Wars: Rogue Raptor — Full-Quality Pre-Mission Launch Cinematic Engine
// Plays a crisp 4.2s skippable Star Wars launch sequence before every stage:
//   - Space Missions: Leaving MC80 Flagship Hangar -> Blast Doors Open -> Chosen Ship & Wingmen Launch -> 3D Hyperspace Jump -> Planet Arrival!
//   - Planetary / Trench Missions: Act / Location Crawl -> Atmospheric / Echo Base Hangar Fly-In -> Wingmen Peel-Off -> S-Foils Lock!

import { HERO_BY_ID } from './data.js?v=8';

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp(t, 0, 1), 3);
}

function easeInOutQuad(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2;
}

export class LaunchCutscene {
  constructor(sprites, backdrops, audio) {
    this.sprites = sprites;
    this.backdrops = backdrops;
    this.audio = audio;

    this.active = false;
    this.time = 0;
    this.duration = 4.3;
    this.sector = null;
    this.waveDef = null;
    this.shipId = 'xwing';
    this.onDone = null;
    this.hyperSfxPlayed = false;
    this.dropSfxPlayed = false;

    // 3D hyperspace starfield particles
    this.stars = Array.from({ length: 130 }, (_, i) => {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const dist = 0.08 + ((i * 73) % 100) / 100;
      return {
        ang,
        dist,
        speed: 0.7 + ((i * 37) % 100) / 70,
        hue: i % 4 === 0 ? '#a8e8ff' : i % 7 === 0 ? '#ffe5b8' : '#ffffff',
      };
    });
  }

  start(sector, waveDef, shipId, onDone) {
    this.active = true;
    this.time = 0;
    this.duration = waveDef.env === 'space' ? 4.4 : 4.0;
    this.sector = sector;
    this.waveDef = waveDef;
    this.shipId = shipId || 'xwing';
    this.onDone = onDone;
    this.hyperSfxPlayed = false;
    this.dropSfxPlayed = false;
    this.backdrops.ensureLoaded(waveDef.mapId);
    this.audio.playDroidChirp();
  }

  skip() {
    if (!this.active) return;
    this.active = false;
    const cb = this.onDone;
    this.onDone = null;
    cb?.();
  }

  update(dt) {
    if (!this.active) return;
    this.time += dt;

    if (this.waveDef?.env === 'space') {
      if (!this.hyperSfxPlayed && this.time >= 1.95) {
        this.hyperSfxPlayed = true;
        this.audio.playHyperspaceJump();
      }
      if (!this.dropSfxPlayed && this.time >= 3.25) {
        this.dropSfxPlayed = true;
        this.audio.playHyperspaceDrop();
      }
    } else if (!this.dropSfxPlayed && this.time >= 1.8) {
      this.dropSfxPlayed = true;
      this.audio.playBarrelRoll();
    }

    if (this.time >= this.duration) {
      this.skip();
    }
  }

  render(ctx, W, H) {
    if (!this.active || !this.waveDef) return;
    const t = this.time;
    const env = this.waveDef.env;

    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (env === 'space') {
      this._renderSpaceLaunch(ctx, W, H, t);
    } else {
      this._renderPlanetaryApproach(ctx, W, H, t);
    }

    // Cinematic letterbox bars that smoothly retract at the very end into live combat!
    const barRetract = clamp((t - (this.duration - 0.55)) / 0.55, 0, 1);
    const barH = Math.round(62 * (1 - easeOutCubic(barRetract)));
    if (barH > 0) {
      ctx.fillStyle = '#03060c';
      ctx.fillRect(0, 0, W, barH);
      ctx.fillRect(0, H - barH, W, barH);
      ctx.fillStyle = 'rgba(255, 182, 54, 0.45)';
      ctx.fillRect(0, barH - 1, W, 1);
      ctx.fillRect(0, H - barH, W, 1);
    }

    // Classic Star Wars Location / Act Crawl Title Overlay (0.2s -> 3.6s)
    const textFadeIn = clamp((t - 0.15) / 0.45, 0, 1);
    const textFadeOut = clamp((this.duration - 0.55 - t) / 0.45, 0, 1);
    const textAlpha = Math.min(textFadeIn, textFadeOut);
    if (textAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = textAlpha;
      ctx.textAlign = 'center';

      // Subtle translucent banner backing
      const gy = 115;
      const bgG = ctx.createLinearGradient(0, gy - 32, 0, gy + 106);
      bgG.addColorStop(0, 'rgba(4, 8, 16, 0)');
      bgG.addColorStop(0.25, 'rgba(4, 8, 16, 0.78)');
      bgG.addColorStop(0.75, 'rgba(4, 8, 16, 0.78)');
      bgG.addColorStop(1, 'rgba(4, 8, 16, 0)');
      ctx.fillStyle = bgG;
      ctx.fillRect(0, gy - 32, W, 140);

      ctx.fillStyle = '#6fe8ff';
      ctx.font = '700 13px Orbitron, Consolas, monospace';
      ctx.fillText(`${this.sector.name} • ${this.waveDef.subtitle.toUpperCase()}`, W / 2, gy);

      ctx.fillStyle = '#ffe082';
      ctx.font = '900 26px Orbitron, Consolas, monospace';
      ctx.fillText(this.waveDef.title.toUpperCase(), W / 2, gy + 34);

      const crawl = this.waveDef.crawlLine || this.waveDef.bossNote || this.waveDef.briefNote || '';
      ctx.fillStyle = '#d4e6fb';
      ctx.font = '600 13px Rajdhani, Consolas, sans-serif';
      this._drawWrapped(ctx, crawl, W / 2, gy + 60, W - 76, 17);
      ctx.restore();
    }

    // Pulsing Skip Prompt in bottom letterbox bar
    if (barH > 24) {
      const sp = 0.55 + Math.sin(t * 7) * 0.35;
      ctx.fillStyle = `rgba(180, 224, 255, ${sp})`;
      ctx.font = '600 11px "Share Tech Mono", Consolas, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('TAP OR PRESS SPACE TO SKIP LAUNCH', W / 2, H - 22);
    }

    ctx.restore();
  }

  _renderSpaceLaunch(ctx, W, H, t) {
    const { ground, planet } = this.backdrops.get(this.waveDef.mapId);

    // Phase 1 (0.0 -> 2.1s): Inside MC80 Flagship Hangar Bay -> Blast Doors Slide Open -> Launch!
    if (t < 2.15) {
      // Deep space visible through opening blast doors
      ctx.drawImage(ground, 0, 0, W, Math.min(H, ground.height), 0, 0, W, H);

      // Flagship Hangar Deck scrolling backward rapidly as ship accelerates out!
      const accel = Math.pow(clamp((t - 0.55) / 1.5, 0, 1), 2.3);
      const deckY = Math.round(accel * H * 1.15);
      const bay = this.sprites.ui?.hangarBayCanvas;
      if (bay && deckY < H) {
        ctx.drawImage(bay, 0, deckY, W, H);
        // Illuminated amber launch runway chevron lights!
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        for (let i = 0; i < 6; i++) {
          const ly = deckY + 120 + i * 135;
          if (ly > H + 40) continue;
          const pulse = Math.max(0.15, Math.sin(t * 11 - i * 0.8));
          ctx.fillStyle = `rgba(255, 178, 52, ${pulse * 0.72})`;
          ctx.fillRect(48, ly, 16, 46);
          ctx.fillRect(W - 64, ly, 16, 46);
          ctx.fillStyle = `rgba(72, 220, 255, ${pulse * 0.45})`;
          ctx.fillRect(W / 2 - 4, ly, 8, 28);
        }
        ctx.restore();
      }

      // Heavy Armored Hangar Blast Doors sliding open horizontally (0.1 -> 1.1s)
      const doorOpen = easeInOutQuad(clamp((t - 0.1) / 1.0, 0, 1));
      const doorW = Math.round((W / 2) * (1 - doorOpen));
      if (doorW > 2) {
        ctx.fillStyle = '#141c28';
        ctx.fillRect(0, 0, doorW, H);
        ctx.fillRect(W - doorW, 0, doorW, H);
        ctx.fillStyle = '#3b4e68';
        ctx.fillRect(doorW - 8, 0, 8, H);
        ctx.fillRect(W - doorW, 0, 8, H);
        // Hazard yellow stripes on door edge
        ctx.fillStyle = '#e59a24';
        for (let sy = 40; sy < H; sy += 64) {
          ctx.fillRect(doorW - 6, sy, 4, 24);
          ctx.fillRect(W - doorW + 2, sy, 4, 24);
        }
      }

      // Chosen Hero Starfighter + 2 Red Squadron Wingmen accelerating up the launch deck!
      const shipY = H * 0.74 - accel * (H * 0.56);
      const wingY = shipY + 72 + accel * 40;
      this._drawLaunchShip(ctx, this.shipId, W / 2, shipY, 1.12, 1.2 + accel * 1.4, t);
      this._drawLaunchShip(ctx, 'xwing', W / 2 - 118, wingY, 0.84, 1.0 + accel, t);
      this._drawLaunchShip(ctx, 'xwing', W / 2 + 118, wingY, 0.84, 1.0 + accel, t);

      // Blue-white hyperspace ignition flash at end of Phase 1
      if (t > 1.85) {
        const fa = clamp((t - 1.85) / 0.3, 0, 1);
        ctx.fillStyle = `rgba(175, 238, 255, ${fa * 0.85})`;
        ctx.fillRect(0, 0, W, H);
      }
      return;
    }

    // Phase 2 (2.15 -> 3.3s): 3D HYPERSPACE STARLINE TUNNEL!
    if (t < 3.3) {
      const ht = (t - 2.15) / 1.15;
      ctx.fillStyle = '#030816';
      ctx.fillRect(0, 0, W, H);
      // Swirling blue hyperspace nebula tunnel glow
      const tg = ctx.createRadialGradient(W / 2, H * 0.42, 18, W / 2, H * 0.42, W * 0.88);
      tg.addColorStop(0, 'rgba(210, 248, 255, 0.42)');
      tg.addColorStop(0.35, 'rgba(48, 152, 255, 0.28)');
      tg.addColorStop(1, 'rgba(5, 16, 48, 0)');
      ctx.fillStyle = tg;
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const s of this.stars) {
        const d1 = ((s.dist + ht * s.speed * 1.9) % 1.0);
        const d0 = Math.max(0.02, d1 - 0.26 * s.speed);
        const r0 = Math.pow(d0, 1.7) * W * 1.05;
        const r1 = Math.pow(d1, 1.7) * W * 1.05;
        ctx.strokeStyle = s.hue;
        ctx.lineWidth = 1.2 + d1 * 2.8;
        ctx.globalAlpha = clamp(d1 * 1.25, 0.15, 0.95);
        ctx.beginPath();
        ctx.moveTo(W / 2 + Math.cos(s.ang) * r0, H * 0.42 + Math.sin(s.ang) * r0);
        ctx.lineTo(W / 2 + Math.cos(s.ang) * r1, H * 0.42 + Math.sin(s.ang) * r1);
        ctx.stroke();
      }
      ctx.restore();

      // Chosen ship riding the hyperspace stream!
      const jitterX = Math.sin(t * 44) * 2.2;
      this._drawLaunchShip(ctx, this.shipId, W / 2 + jitterX, H * 0.72, 1.05, 2.2, t);

      // Snap-out flash into realspace
      if (ht > 0.82) {
        const fa = (ht - 0.82) / 0.18;
        ctx.fillStyle = `rgba(220, 248, 255, ${fa})`;
        ctx.fillRect(0, 0, W, H);
      }
      return;
    }

    // Phase 3 (3.3 -> 4.4s): Drop out of Hyperspace directly over the Mission Planet into combat position!
    const rt = clamp((t - 3.3) / (this.duration - 3.3), 0, 1);
    const e = easeOutCubic(rt);
    ctx.drawImage(ground, 0, 0, W, Math.min(H, ground.height), 0, 0, W, H);
    if (planet) {
      ctx.drawImage(planet, 0, Math.round(-75), W, planet.height);
    }

    // Hero ship snaps in from bottom-center right to starting combat Y (H - 148)!
    const targetY = H - 148;
    const curY = H + 90 + (targetY - (H + 90)) * e;
    const scale = 1.0 + (1 - e) * 0.28;
    this._drawLaunchShip(ctx, this.shipId, W / 2, curY, scale, 1.8 - e * 0.8, t);

    // Wingmen peeling off left & right
    const peel = e * 210;
    this._drawLaunchShip(ctx, 'xwing', W / 2 - 95 - peel, curY + 40 - e * 140, 0.82, 1.2, t);
    this._drawLaunchShip(ctx, 'xwing', W / 2 + 95 + peel, curY + 40 - e * 140, 0.82, 1.2, t);

    // Fading realspace snap flash
    if (rt < 0.35) {
      ctx.fillStyle = `rgba(215, 246, 255, ${(1 - rt / 0.35) * 0.85})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  _renderPlanetaryApproach(ctx, W, H, t) {
    const { ground, clouds } = this.backdrops.get(this.waveDef.mapId);
    const mapH = ground.height;
    // Fast dramatic cinematic fly-in decelerating smoothly into normal mission scroll at mapH - H!
    const prog = clamp(t / this.duration, 0, 1);
    const baseStart = Math.max(0, mapH - H);
    const extraOffset = Math.round((1 - easeOutCubic(prog)) * 340);
    const srcStart = (baseStart + extraOffset) % mapH;
    const firstChunk = Math.min(H, mapH - srcStart);
    ctx.drawImage(ground, 0, srcStart, ground.width, firstChunk, 0, 0, W, firstChunk);
    if (firstChunk < H) {
      ctx.drawImage(ground, 0, 0, ground.width, H - firstChunk, 0, firstChunk, W, H - firstChunk);
    }
    if (clouds) {
      const cy = Math.floor((t * 160) % clouds.height);
      const cs = (clouds.height - cy) % clouds.height;
      const fc = Math.min(H, clouds.height - cs);
      ctx.drawImage(clouds, 0, cs, W, fc, 0, 0, W, fc);
      if (fc < H) ctx.drawImage(clouds, 0, 0, W, H - fc, 0, fc, W, H - fc);
    }

    // On Hoth Surface: Echo Base icy blast doors slide open at t=0..1.1s for the T-47 Snowspeeder!
    if (this.waveDef.mapId === 'hoth_surface' && t < 1.25) {
      const dOpen = easeInOutQuad(clamp(t / 1.15, 0, 1));
      const dw = Math.round((W / 2) * (1 - dOpen));
      ctx.fillStyle = '#9bb2c9';
      ctx.fillRect(0, 0, dw, H);
      ctx.fillRect(W - dw, 0, dw, H);
      ctx.fillStyle = '#536b84';
      ctx.fillRect(dw - 10, 0, 10, H);
      ctx.fillRect(W - dw, 0, 10, H);
    }

    // Hero craft roars in from bottom into exact combat start position (H - 148)!
    const enter = easeOutCubic(clamp((t - 0.55) / 2.2, 0, 1));
    const targetY = H - 148;
    const shipY = H + 110 + (targetY - (H + 110)) * enter;
    // Slight wing-waggle / S-foil lock-in flair at t ~ 2.6s
    const sFoilPop = t > 2.4 && t < 3.1 ? Math.sin(((t - 2.4) / 0.7) * Math.PI) * 0.08 : 0;
    this._drawLaunchShip(ctx, this.shipId, W / 2, shipY, 1.0 + sFoilPop, 1.5 - enter * 0.4, t);

    // Two Red Squadron wingmen flanking then peeling off!
    const peel = easeInOutQuad(clamp((t - 2.1) / 1.5, 0, 1));
    const wingShip = this.shipId === 'snowspeeder' ? 'snowspeeder' : 'xwing';
    const wy = shipY + 55 - peel * 320;
    this._drawLaunchShip(ctx, wingShip, W / 2 - 110 - peel * 185, wy, 0.84, 1.3, t);
    this._drawLaunchShip(ctx, wingShip, W / 2 + 110 + peel * 185, wy, 0.84, 1.3, t);
  }

  _drawLaunchShip(ctx, shipId, cx, cy, scale, flameMult, t) {
    const spr = this.sprites.heroShips[shipId]?.[0] || this.sprites.heroHiRes[shipId];
    if (!spr) return;
    const def = HERO_BY_ID[shipId] || HERO_BY_ID.xwing;
    const dw = Math.round(spr.width * scale);
    const dh = Math.round(spr.height * scale);

    // Aligned sublight engine cones
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const flameLen = (24 + Math.sin(t * 36) * 6) * flameMult;
    const nozzleY = cy + Math.round(dh * (def.engineYFrac - 0.5));
    for (const frac of def.engineXFracs || [-0.14, 0.14]) {
      const nx = cx + dw * frac;
      const g = ctx.createLinearGradient(nx, nozzleY, nx, nozzleY + flameLen);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.3, def.engineColor || '#ff5566');
      g.addColorStop(0.75, 'rgba(255, 80, 30, 0.75)');
      g.addColorStop(1, 'rgba(255, 40, 0, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(nx - 4.2 * scale, nozzleY);
      ctx.lineTo(nx + 4.2 * scale, nozzleY);
      ctx.lineTo(nx, nozzleY + flameLen);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.drawImage(spr, Math.round(cx - dw / 2), Math.round(cy - dh / 2), dw, dh);
  }

  _drawWrapped(ctx, text, cx, y, maxW, lineH) {
    const words = String(text).split(' ');
    let line = '';
    let ly = y;
    for (const w of words) {
      const test = line ? `${line} ${w}` : w;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, cx, ly);
        line = w;
        ly += lineH;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, cx, ly);
  }
}
