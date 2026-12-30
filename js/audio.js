// Star Wars: Rogue Raptor — Synthesized Galactic Audio Engine
// Includes: Rebel lasers, Ion zaps, Seismic Charge BWOOOONG, TIE Fighter twin-ion howl,
// R2 Astromech warbles, Hyperspace jump/drop-out boom, Imperial klaxon, & heroic synth tracks.

export class RetroAudio {
  constructor() {
    this.ctx = null;
    this.mode = 'on'; // 'on' | 'sfx' | 'off'
    this.lastShotAt = {};
    this.musicTimer = null;
    this.musicStep = 0;
    this.currentTrack = null;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMode(mode) {
    this.mode = mode;
    if (mode !== 'on') {
      this.stopMusic();
    } else if (this.currentTrack !== null) {
      this.startMusic(this.currentTrack.key, this.currentTrack.boss);
    }
  }

  _canSfx() {
    return this.mode !== 'off' && this.ctx && this.ctx.state === 'running';
  }

  _tone(freq, endFreq, dur, type = 'square', vol = 0.08, delay = 0) {
    if (!this._canSfx()) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), t0 + dur);
    }
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
    osc.connect(gain);
    gain.connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.01);
  }

  _noise(dur, vol = 0.1, cutoff = 180, delay = 0) {
    if (!this._canSfx()) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.floor(this.ctx.sampleRate * dur);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, t0);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(t0);
  }

  playShot(kind) {
    if (!this._canSfx()) return;
    const now = performance.now();
    const minGap = kind === 'beam' ? 110 : kind === 'laser' ? 75 : 70;
    if (now - (this.lastShotAt[kind] || 0) < minGap) return;
    this.lastShotAt[kind] = now;

    if (kind === 'laser') {
      this._tone(1340, 220, 0.072, 'sawtooth', 0.034);
      this._tone(900, 160, 0.058, 'triangle', 0.018);
    } else if (kind === 'plasma') {
      this._tone(740, 185, 0.088, 'sawtooth', 0.042);
      this._tone(360, 110, 0.075, 'square', 0.02);
    } else if (kind === 'missile') {
      this._noise(0.1, 0.046, 1200);
      this._tone(420, 140, 0.095, 'triangle', 0.036);
    } else if (kind === 'ion') {
      this._tone(980, 1520, 0.05, 'sine', 0.044);
      this._tone(1460, 420, 0.085, 'sawtooth', 0.03, 0.025);
    } else if (kind === 'beam') {
      this._tone(195, 242, 0.095, 'sawtooth', 0.036);
      this._tone(390, 360, 0.095, 'triangle', 0.02);
    }
  }

  // Iconic TIE Fighter Twin-Ion Engine Flyby Howl!
  playTieHowl() {
    if (!this._canSfx()) return;
    const now = performance.now();
    if (now - (this.lastShotAt.tieHowl || 0) < 3800) return;
    this.lastShotAt.tieHowl = now;
    this._tone(920, 420, 0.42, 'sawtooth', 0.024);
    this._tone(955, 440, 0.42, 'sawtooth', 0.02);
    this._noise(0.32, 0.022, 1600, 0.04);
  }

  // Authentic R2 Astromech Warbles & Beeps!
  playDroidChirp() {
    if (!this._canSfx()) return;
    const now = performance.now();
    if (now - (this.lastShotAt.droid || 0) < 350) return;
    this.lastShotAt.droid = now;
    this._tone(1420, 2180, 0.065, 'sine', 0.045, 0);
    this._tone(1860, 1120, 0.07, 'sine', 0.042, 0.075);
    this._tone(1280, 2420, 0.085, 'triangle', 0.042, 0.155);
  }

  // Hyperspace Jump Acceleration & Realspace Drop-Out Boom!
  playHyperspaceJump() {
    if (!this._canSfx()) return;
    this._tone(120, 1680, 0.65, 'sawtooth', 0.055, 0);
    this._tone(240, 2240, 0.62, 'sine', 0.04, 0.02);
    this._noise(0.55, 0.065, 2200, 0.05);
    this._tone(180, 40, 0.36, 'triangle', 0.11, 0.64);
  }

  // Capital Ship Hyperspace Drop-Out Snap!
  playHyperspaceDrop() {
    if (!this._canSfx()) return;
    this._tone(1400, 62, 0.38, 'sawtooth', 0.09, 0);
    this._tone(95, 32, 0.55, 'triangle', 0.14, 0.04);
    this._noise(0.45, 0.14, 620, 0.03);
  }

  // Barrel Roll / Evade & Ship Ability SFX
  playBarrelRoll() {
    if (!this._canSfx()) return;
    this._noise(0.18, 0.055, 1900);
    this._tone(540, 280, 0.16, 'triangle', 0.045);
  }

  playAbility() {
    if (!this._canSfx()) return;
    this._tone(360, 960, 0.14, 'sawtooth', 0.055, 0);
    this._tone(720, 1440, 0.18, 'triangle', 0.055, 0.07);
  }

  playSquadWipe() {
    if (!this._canSfx()) return;
    this._tone(659, 659, 0.06, 'triangle', 0.05, 0);
    this._tone(880, 880, 0.07, 'triangle', 0.055, 0.055);
    this._tone(1174, 1174, 0.11, 'triangle', 0.06, 0.11);
  }

  playExplosion(large = false) {
    if (!this._canSfx()) return;
    this._noise(large ? 0.42 : 0.19, large ? 0.15 : 0.08, large ? 480 : 840);
    this._tone(large ? 110 : 165, 28, large ? 0.36 : 0.16, 'sawtooth', large ? 0.095 : 0.05);
  }

  // Iconic Star Wars Seismic Charge: eerie silent beat -> resonant metallic bass BWOOOOOONG!
  playMegaBomb() {
    if (!this._canSfx()) return;
    this._tone(1800, 120, 0.06, 'sine', 0.04, 0);
    this._tone(165, 42, 0.85, 'sawtooth', 0.16, 0.09);
    this._tone(82, 34, 0.92, 'triangle', 0.16, 0.09);
    this._tone(330, 88, 0.65, 'square', 0.06, 0.1);
    this._noise(0.68, 0.18, 420, 0.09);
  }

  playShieldHit() {
    this._tone(980, 380, 0.14, 'sine', 0.08);
    this._tone(540, 920, 0.1, 'triangle', 0.05, 0.03);
  }

  playPlayerHit() {
    this._noise(0.14, 0.12, 600);
    this._tone(180, 55, 0.16, 'square', 0.09);
  }

  playPickup() {
    this._tone(587, 587, 0.07, 'square', 0.055, 0);
    this._tone(880, 880, 0.1, 'square', 0.06, 0.06);
  }

  playBuy() {
    this._tone(440, 440, 0.06, 'square', 0.06, 0);
    this._tone(660, 660, 0.09, 'square', 0.06, 0.055);
  }

  playUiClick() {
    this._tone(540, 440, 0.035, 'triangle', 0.04);
  }

  // Classic Imperial Alert Klaxon (Star Destroyer / Death Star alarm!)
  playBossWarning() {
    if (!this._canSfx()) return;
    for (let i = 0; i < 3; i++) {
      this._tone(520, 520, 0.13, 'sawtooth', 0.065, i * 0.28);
      this._tone(390, 310, 0.13, 'sawtooth', 0.065, i * 0.28 + 0.13);
    }
  }

  playVictory() {
    const notes = [523, 659, 784, 1046];
    notes.forEach((n, idx) => this._tone(n, n, 0.15, 'triangle', 0.07, idx * 0.11));
  }

  startMusic(sectorKey = 0, boss = false) {
    this.currentTrack = { key: sectorKey, boss };
    this.stopMusic(false);
    if (this.mode !== 'on') return;

    const bassLines = [
      [146.8, 146.8, 164.8, 146.8, 196.0, 174.6, 130.8, 146.8],
      [174.6, 174.6, 220.0, 174.6, 261.6, 233.1, 196.0, 174.6],
      [130.8, 130.8, 155.6, 196.0, 130.8, 174.6, 146.8, 116.5],
    ];

    const bossBass = [110, 110, 110, 87.3, 130.8, 110, 87.3, 130.8];
    const seq = boss ? bossBass : bassLines[sectorKey % bassLines.length];
    const tempoMs = boss ? 145 : 165;

    this.musicStep = 0;
    this.musicTimer = setInterval(() => {
      if (this.mode !== 'on' || !this.ctx || this.ctx.state !== 'running') return;
      const step = this.musicStep++;
      const root = seq[step % seq.length];
      this._tone(root, root * 0.99, 0.11, 'sawtooth', 0.03);
      if (step % 2 === 0) {
        this._tone(root * 2, root * 2, 0.06, 'triangle', 0.02);
      }
      if (step % 4 === 2) {
        this._noise(0.035, 0.018, 2200);
      }
    }, tempoMs);
  }

  stopMusic(clearTrack = true) {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (clearTrack) this.currentTrack = null;
  }
}
