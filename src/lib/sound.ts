import type { MomentTone } from '../components/MomentSubtitle';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private lastClackAt = 0;
  private lastMomentAt = 0;
  private lastQualityAt = 0;
  public enabled = true;

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  public tone(
    freq: number,
    duration = 0.08,
    type: OscillatorType = 'sine',
    gainVal = 0.08,
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(30, freq), t0);
      if (endFreq && endFreq > 20) {
        osc.frequency.exponentialRampToValueAtTime(endFreq, t0 + duration);
      }
      gain.gain.setValueAtTime(0.0008, t0);
      gain.gain.linearRampToValueAtTime(gainVal, t0 + Math.min(0.012, duration * 0.2));
      gain.gain.exponentialRampToValueAtTime(0.0006, t0 + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + duration + 0.015);
    } catch {
      // Ignore audio errors when autoplay is blocked
    }
  }

  public noise(
    duration = 0.14,
    filterFreq = 1200,
    gainVal = 0.06,
    delay = 0,
    filterType: BiquadFilterType = 'bandpass',
    q = 1.2,
    endFilterFreq?: number
  ) {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const t0 = ctx.currentTime + delay;
      const src = ctx.createBufferSource();
      src.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(filterFreq, t0);
      if (endFilterFreq) {
        filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFilterFreq), t0 + duration);
      }
      filter.Q.setValueAtTime(q, t0);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0008, t0);
      gain.gain.linearRampToValueAtTime(gainVal, t0 + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0005, t0 + duration);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      src.start(t0);
      src.stop(t0 + duration + 0.02);
    } catch {
      // Ignore audio errors when autoplay is blocked
    }
  }

  // Generic primitives (kept backwards-compatible)
  public move() {
    this.tone(440, 0.06, 'triangle', 0.06, 0, 390);
  }

  public score() {
    this.tone(660, 0.09, 'sine', 0.07, 0);
    this.tone(880, 0.12, 'sine', 0.065, 0.06);
  }

  public win() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.tone(f, idx === 3 ? 0.28 : 0.13, 'triangle', 0.08, idx * 0.075);
    });
  }

  public lose() {
    [310, 250, 185].forEach((f, idx) => {
      this.tone(f, 0.16, 'sawtooth', 0.045, idx * 0.095, f * 0.92);
    });
  }

  // Unified Moment Stingers matching MomentSubtitleBar tones
  public moment(tone: MomentTone) {
    const now = performance.now();
    if (now - this.lastMomentAt < 220) return;
    this.lastMomentAt = now;

    if (tone === 'good') {
      this.tone(587.33, 0.09, 'triangle', 0.055, 0);
      this.tone(783.99, 0.14, 'sine', 0.06, 0.06);
    } else if (tone === 'great') {
      this.tone(523.25, 0.1, 'triangle', 0.06, 0);
      this.tone(659.25, 0.1, 'triangle', 0.065, 0.065);
      this.tone(783.99, 0.12, 'triangle', 0.07, 0.13);
      this.tone(1046.5, 0.24, 'sine', 0.075, 0.19);
    } else if (tone === 'clutch') {
      this.tone(369.99, 0.11, 'triangle', 0.06, 0);
      this.tone(554.37, 0.12, 'triangle', 0.065, 0.055);
      this.tone(739.99, 0.22, 'sine', 0.075, 0.11);
    } else if (tone === 'danger') {
      this.tone(240, 0.14, 'sawtooth', 0.045, 0, 175);
      this.tone(175, 0.18, 'triangle', 0.055, 0.1, 130);
    } else {
      this.tone(620, 0.06, 'sine', 0.035, 0, 740);
    }
  }

  // Move-Quality Feedback Cues (Good Move / Brilliant / Bad Move / Blunder)
  public goodMove() {
    const now = performance.now();
    if (now - this.lastQualityAt < 180) return;
    this.lastQualityAt = now;
    this.tone(659.25, 0.085, 'triangle', 0.065, 0);
    this.tone(830.61, 0.145, 'sine', 0.075, 0.055);
  }

  public brilliantMove() {
    const now = performance.now();
    if (now - this.lastQualityAt < 180) return;
    this.lastQualityAt = now;
    this.tone(659.25, 0.08, 'triangle', 0.065, 0);
    this.tone(830.61, 0.08, 'triangle', 0.07, 0.055);
    this.tone(987.77, 0.09, 'sine', 0.07, 0.11);
    this.tone(1318.51, 0.22, 'sine', 0.08, 0.165);
  }

  public badMove() {
    const now = performance.now();
    if (now - this.lastQualityAt < 180) return;
    this.lastQualityAt = now;
    this.tone(293.66, 0.1, 'triangle', 0.065, 0, 250);
    this.tone(233.08, 0.17, 'sawtooth', 0.045, 0.075, 196);
  }

  public blunder() {
    const now = performance.now();
    if (now - this.lastQualityAt < 180) return;
    this.lastQualityAt = now;
    this.tone(311.13, 0.11, 'sawtooth', 0.05, 0, 265);
    this.tone(261.63, 0.12, 'sawtooth', 0.055, 0.09, 215);
    this.tone(196.0, 0.24, 'triangle', 0.075, 0.18, 155);
  }

  // === Chess Blitz Moments ===
  public chessMove() {
    this.tone(185, 0.055, 'triangle', 0.075, 0, 115);
    this.noise(0.035, 950, 0.04, 0, 'lowpass', 1);
  }

  public chessCapture() {
    this.tone(220, 0.09, 'triangle', 0.09, 0, 95);
    this.noise(0.06, 1600, 0.075, 0, 'bandpass', 1.5);
    this.tone(540, 0.07, 'sine', 0.045, 0.02);
  }

  public chessCheck() {
    this.tone(523.25, 0.09, 'sawtooth', 0.04, 0);
    this.tone(783.99, 0.2, 'triangle', 0.07, 0.055);
  }

  public chessCastle() {
    this.chessMove();
    setTimeout(() => this.chessMove(), 85);
  }

  public chessPromote() {
    [523.25, 659.25, 783.99, 987.77, 1046.5].forEach((f, idx) => {
      this.tone(f, 0.14, 'triangle', 0.07, idx * 0.055);
    });
  }

  // === Pool & Carrom Physics Moments ===
  public cueStrike(power = 0.7) {
    const p = Math.max(0.2, Math.min(1, power));
    this.tone(260 + p * 120, 0.06, 'triangle', 0.06 + p * 0.04, 0, 110);
    this.noise(0.045, 1900 + p * 800, 0.045 + p * 0.035, 0, 'bandpass', 2);
  }

  public clack(intensity = 0.6) {
    const now = performance.now();
    if (now - this.lastClackAt < 45) return;
    this.lastClackAt = now;
    const vol = Math.max(0.015, Math.min(0.07, intensity * 0.06));
    this.tone(1450 + intensity * 450, 0.028, 'triangle', vol, 0, 900);
    this.noise(0.02, 3200, vol * 0.7, 0, 'highpass', 1.4);
  }

  public pocketDrop(special = false) {
    this.tone(180, 0.11, 'sine', 0.08, 0, 95);
    this.tone(660, 0.1, 'triangle', 0.06, 0.04);
    this.tone(880, 0.16, 'sine', 0.065, 0.095);
    if (special) {
      this.tone(1174.66, 0.24, 'triangle', 0.07, 0.15);
    }
  }

  public foulBuzzer() {
    this.tone(190, 0.14, 'sawtooth', 0.045, 0, 140);
    this.tone(150, 0.22, 'sawtooth', 0.045, 0.11, 110);
  }

  // === Snake Battle Moments ===
  public orbPop(mega = false) {
    if (mega) {
      this.tone(620, 0.07, 'sine', 0.065, 0, 920);
      this.tone(980, 0.11, 'triangle', 0.055, 0.05);
    } else {
      this.tone(520 + Math.random() * 140, 0.055, 'sine', 0.045, 0, 760);
    }
  }

  public slipstreamWhoosh() {
    this.noise(0.24, 500, 0.06, 0, 'bandpass', 1.4, 2400);
    this.tone(360, 0.18, 'sine', 0.055, 0.02, 860);
  }

  public powerup(kind: 'magnet' | 'shield' | 'frenzy') {
    if (kind === 'magnet') {
      this.tone(420, 0.1, 'sine', 0.06, 0, 680);
      this.tone(680, 0.16, 'triangle', 0.065, 0.07, 940);
    } else if (kind === 'shield') {
      this.tone(392, 0.12, 'triangle', 0.065, 0);
      this.tone(587.33, 0.18, 'sine', 0.07, 0.06);
    } else {
      [587.33, 739.99, 880, 1174.66].forEach((f, i) =>
        this.tone(f, 0.12, 'triangle', 0.065, i * 0.045)
      );
    }
  }

  public shieldDeflect() {
    this.tone(540, 0.08, 'triangle', 0.075, 0, 820);
    this.noise(0.09, 2200, 0.05, 0, 'bandpass', 2);
  }

  public snakeKo() {
    this.noise(0.14, 700, 0.075, 0, 'lowpass', 1, 180);
    [523.25, 659.25, 987.77].forEach((f, idx) =>
      this.tone(f, 0.14, 'triangle', 0.07, 0.04 + idx * 0.055)
    );
  }

  public wallWarn() {
    this.tone(320, 0.08, 'square', 0.025, 0);
    this.tone(260, 0.09, 'square', 0.025, 0.09);
  }

  // === Asphalt Legends Moments ===
  public nearMissWhoosh(combo = 1) {
    this.noise(0.16, 1800, 0.055, 0, 'bandpass', 1.8, 420);
    const base = 540 + Math.min(combo, 5) * 95;
    this.tone(base, 0.09, 'sine', 0.055, 0.03, base * 1.25);
  }

  public nitroBoost() {
    this.tone(130, 0.25, 'sawtooth', 0.035, 0, 380);
    this.noise(0.24, 900, 0.06, 0, 'bandpass', 1.2, 2600);
  }

  public rampJump() {
    this.tone(340, 0.18, 'triangle', 0.07, 0, 880);
    this.tone(680, 0.14, 'sine', 0.055, 0.08, 1080);
  }

  public takedownCrash(combo = 1) {
    this.noise(0.18, 850, 0.085, 0, 'lowpass', 1, 180);
    this.tone(160, 0.14, 'sawtooth', 0.05, 0, 75);
    const top = 660 + Math.min(combo, 5) * 90;
    this.tone(top, 0.16, 'triangle', 0.07, 0.06, top * 1.2);
  }

  public carHit() {
    this.noise(0.2, 550, 0.09, 0, 'lowpass', 1, 140);
    this.tone(140, 0.18, 'sawtooth', 0.06, 0, 65);
  }

  // === UNO Cards Moments ===
  public cardPlay() {
    this.noise(0.055, 2200, 0.055, 0, 'bandpass', 1.5);
    this.tone(480, 0.065, 'triangle', 0.055, 0, 620);
  }

  public cardDraw() {
    this.noise(0.07, 1400, 0.04, 0, 'highpass', 1);
    this.tone(360, 0.06, 'sine', 0.04, 0, 440);
  }

  public cardAction(kind: 'skip' | 'reverse' | 'draw2' | 'wild4' | 'wild') {
    if (kind === 'reverse') {
      this.tone(520, 0.09, 'triangle', 0.06, 0, 320);
      this.tone(320, 0.11, 'triangle', 0.06, 0.07, 560);
    } else if (kind === 'skip') {
      this.tone(640, 0.07, 'square', 0.03, 0, 320);
      this.tone(420, 0.09, 'triangle', 0.055, 0.05);
    } else if (kind === 'draw2' || kind === 'wild4') {
      this.noise(0.09, 1400, 0.065, 0, 'bandpass', 1.3);
      this.tone(440, 0.1, 'sawtooth', 0.045, 0, 260);
      this.tone(kind === 'wild4' ? 880 : 660, 0.16, 'triangle', 0.07, 0.08);
    } else {
      [523.25, 659.25, 783.99].forEach((f, i) =>
        this.tone(f, 0.11, 'sine', 0.05, i * 0.045)
      );
    }
  }

  public unoShout() {
    this.tone(587.33, 0.11, 'triangle', 0.08, 0);
    this.tone(880, 0.12, 'triangle', 0.085, 0.08);
    this.tone(1174.66, 0.24, 'sine', 0.085, 0.16);
  }

  // === Battleship Armada Moments ===
  public sonarPing() {
    this.tone(1280, 0.26, 'sine', 0.06, 0, 1250);
    this.tone(1280, 0.22, 'sine', 0.025, 0.2);
  }

  public waterSplash() {
    this.noise(0.24, 1500, 0.075, 0, 'bandpass', 0.9, 320);
    this.tone(240, 0.1, 'sine', 0.045, 0, 120);
  }

  public cannonHit() {
    this.noise(0.25, 750, 0.1, 0, 'lowpass', 1, 140);
    this.tone(145, 0.2, 'sawtooth', 0.06, 0, 58);
    this.tone(520, 0.1, 'triangle', 0.055, 0.04);
  }

  public shipSunk() {
    this.cannonHit();
    setTimeout(() => {
      this.noise(0.32, 600, 0.1, 0, 'lowpass', 0.9, 110);
      [392, 523.25, 659.25, 783.99].forEach((f, idx) =>
        this.tone(f, 0.18, 'triangle', 0.065, 0.08 + idx * 0.06)
      );
    }, 110);
  }

  // === Tic Tac Toe & Rock Paper Scissors Moments ===
  public rpsCountdown() {
    this.tone(330, 0.05, 'triangle', 0.045, 0);
    this.tone(392, 0.05, 'triangle', 0.045, 0.13);
    this.tone(440, 0.06, 'triangle', 0.055, 0.26);
  }

  public rpsClash(result: 'win' | 'loss' | 'draw') {
    this.noise(0.06, 1800, 0.055, 0, 'bandpass', 1.4);
    if (result === 'win') {
      this.tone(587.33, 0.1, 'triangle', 0.07, 0.02);
      this.tone(880, 0.18, 'sine', 0.075, 0.09);
    } else if (result === 'loss') {
      this.tone(240, 0.14, 'sawtooth', 0.045, 0.02, 160);
    } else {
      this.tone(480, 0.09, 'sine', 0.05, 0.02);
      this.tone(480, 0.09, 'sine', 0.045, 0.11);
    }
  }

  public clutchBlock() {
    this.tone(460, 0.07, 'triangle', 0.07, 0);
    this.tone(690, 0.14, 'sine', 0.065, 0.05);
  }

  public forkThreat() {
    this.tone(523.25, 0.08, 'triangle', 0.065, 0);
    this.tone(783.99, 0.14, 'triangle', 0.07, 0.06);
  }
}

export const soundFx = new SoundEngine();
