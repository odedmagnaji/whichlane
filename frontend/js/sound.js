/**
 * Lightweight Web Audio API synthesized sound effects (no external audio assets).
 */
export class SoundFX {
  constructor() {
    this.muted = false;
    this.ctx = null;
  }

  _ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  toggleMute() {
    this.muted = !this.muted;
    return this.muted;
  }

  _tone(freq, duration, type = "sine", gainVal = 0.06, delay = 0) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainVal, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSwitch(hasPenalty) {
    // Crisp turn-signal double click
    this._tone(hasPenalty ? 420 : 540, 0.055, "triangle", 0.05, 0);
    this._tone(hasPenalty ? 340 : 660, 0.06, "triangle", 0.045, 0.065);
  }

  playBlocked() {
    this._tone(180, 0.11, "sawtooth", 0.045, 0);
  }

  playCommitLock() {
    this._tone(520, 0.08, "sine", 0.05, 0);
    this._tone(390, 0.12, "sine", 0.05, 0.09);
  }

  playCheckAlert() {
    this._tone(680, 0.07, "square", 0.025, 0);
    this._tone(520, 0.09, "square", 0.025, 0.08);
  }

  playFinish(isOptimal) {
    if (isOptimal) {
      this._tone(523.25, 0.12, "triangle", 0.06, 0);
      this._tone(659.25, 0.12, "triangle", 0.06, 0.09);
      this._tone(783.99, 0.22, "triangle", 0.065, 0.18);
    } else {
      this._tone(440, 0.12, "triangle", 0.05, 0);
      this._tone(554.37, 0.16, "triangle", 0.05, 0.1);
    }
  }
}
