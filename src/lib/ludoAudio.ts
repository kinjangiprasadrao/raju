import { soundFx } from './sound';

// Dedicated Web Audio Synthesizer for Ludo (Dice Roll, Token Hop, Deploy, Capture, Bonus 6, Turn, Home, Victory, Optional Ambient Music)

class LudoAudioEngine {
  private ctx: AudioContext | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;
  public sfxEnabled = true;
  public musicEnabled = false;

  private canPlaySfx(): boolean {
    return this.sfxEnabled && soundFx.enabled;
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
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

  public setSfx(enabled: boolean) {
    this.sfxEnabled = enabled;
  }

  public setMusic(enabled: boolean) {
    this.musicEnabled = enabled;
    if (enabled) {
      this.startMusic();
    } else {
      this.stopMusic();
    }
  }

  private playNote(
    freq: number,
    duration = 0.12,
    type: OscillatorType = 'triangle',
    volume = 0.07,
    delay = 0
  ) {
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      const startAt = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, startAt);
      gain.gain.setValueAtTime(0.001, startAt);
      gain.gain.linearRampToValueAtTime(volume, startAt + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0008, startAt + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(startAt);
      osc.stop(startAt + duration + 0.01);
    } catch {
      // Ignore autoplay blocks
    }
  }

  public playDiceRoll() {
    if (!this.canPlaySfx()) return;
    const ticks = [240, 310, 270, 350, 420];
    ticks.forEach((f, idx) => {
      this.playNote(f, 0.045, 'square', 0.035, idx * 0.055);
    });
  }

  public playTokenHop(stepIndex = 0) {
    if (!this.canPlaySfx()) return;
    const base = 440 + Math.min(stepIndex, 6) * 32;
    this.playNote(base, 0.065, 'sine', 0.07, 0);
  }

  public playTokenDeploy() {
    if (!this.canPlaySfx()) return;
    this.playNote(523.25, 0.09, 'triangle', 0.08, 0);
    this.playNote(659.25, 0.14, 'triangle', 0.08, 0.07);
  }

  public playBonusSix() {
    if (!this.canPlaySfx()) return;
    this.playNote(587.33, 0.08, 'triangle', 0.065, 0);
    this.playNote(880, 0.16, 'sine', 0.075, 0.065);
  }

  public playCapture() {
    if (!this.canPlaySfx()) return;
    this.playNote(392, 0.09, 'sawtooth', 0.06, 0);
    this.playNote(293.66, 0.11, 'sawtooth', 0.06, 0.07);
    this.playNote(587.33, 0.18, 'triangle', 0.08, 0.14);
  }

  public playTurnChange() {
    if (!this.canPlaySfx()) return;
    this.playNote(493.88, 0.07, 'sine', 0.045, 0);
  }

  public playNoMove() {
    if (!this.canPlaySfx()) return;
    this.playNote(280, 0.1, 'sine', 0.05, 0);
    this.playNote(220, 0.14, 'sine', 0.05, 0.09);
  }

  public playHomeCrown() {
    if (!this.canPlaySfx()) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.playNote(f, 0.14, 'triangle', 0.075, idx * 0.065);
    });
  }

  public playWinFanfare() {
    if (!this.canPlaySfx()) return;
    const melody = [
      { f: 523.25, d: 0.12, t: 0 },
      { f: 659.25, d: 0.12, t: 0.11 },
      { f: 783.99, d: 0.14, t: 0.22 },
      { f: 1046.5, d: 0.24, t: 0.34 },
      { f: 783.99, d: 0.12, t: 0.56 },
      { f: 1046.5, d: 0.38, t: 0.68 },
    ];
    melody.forEach((n) => this.playNote(n.f, n.d, 'triangle', 0.09, n.t));
  }

  public playGoodMove() {
    if (!this.canPlaySfx()) return;
    this.playNote(659.25, 0.08, 'triangle', 0.065, 0);
    this.playNote(830.61, 0.14, 'sine', 0.075, 0.06);
  }

  public playBadMove() {
    if (!this.canPlaySfx()) return;
    this.playNote(293.66, 0.1, 'sawtooth', 0.045, 0);
    this.playNote(220.0, 0.18, 'triangle', 0.065, 0.08);
  }

  public startMusic() {
    if (this.musicTimer || typeof window === 'undefined') return;
    const progression = [
      [261.63, 329.63, 392.0],
      [220.0, 261.63, 329.63],
      [174.61, 220.0, 261.63],
      [196.0, 246.94, 293.66],
    ];
    const playBar = () => {
      if (!this.musicEnabled) return;
      const chord = progression[this.musicStep % progression.length];
      chord.forEach((f, idx) => {
        this.playNote(f, 0.85, 'sine', 0.018, idx * 0.22);
      });
      this.musicStep += 1;
    };
    playBar();
    this.musicTimer = setInterval(playBar, 1400);
  }

  public stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const ludoAudio = new LudoAudioEngine();
