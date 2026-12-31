/**
 * Checkpoint soundscape engine:
 * - Real pre-generated neural voice MP3 clips in Hebrew (he) and English (en)
 *   (2 distinct male voices + 1 female booth-guard voice)
 * - 5 distinct synthesized car/truck horn types with periodic ambient traffic honking
 * - Clean mute/unmute control synced with both Topbar and Settings sidebar
 */
export class SoundFX {
  constructor() {
    this.muted = false;
    this.ctx = null;
    this.activeVoiceAudio = null;
    this.ambientTimer = null;
    this.ambientRunning = false;
    this.audioCache = new Map();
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

  setMuted(isMuted) {
    this.muted = Boolean(isMuted);
    if (this.muted) {
      if (this.activeVoiceAudio) {
        this.activeVoiceAudio.pause();
        this.activeVoiceAudio.currentTime = 0;
      }
      this.stopAmbientHonks();
    }
    return this.muted;
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  /** Start periodic random car/truck honks every 3.2 - 6.8 seconds. */
  startAmbientHonks() {
    if (this.muted || this.ambientRunning) return;
    this.ambientRunning = true;
    const scheduleNext = () => {
      if (!this.ambientRunning || this.muted) return;
      const delayMs = 3200 + Math.random() * 3600;
      this.ambientTimer = setTimeout(() => {
        if (!this.ambientRunning || this.muted) return;
        const types = [
          "sedan_short",
          "suv_mid",
          "impatient_triple",
          "truck_airhorn",
          "angry_long",
        ];
        const chosen = types[Math.floor(Math.random() * types.length)];
        this.playHonk(chosen, 0.55);
        scheduleNext();
      }, delayMs);
    };
    scheduleNext();
  }

  stopAmbientHonks() {
    this.ambientRunning = false;
    if (this.ambientTimer) {
      clearTimeout(this.ambientTimer);
      this.ambientTimer = null;
    }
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

  /**
   * Play one of 5 distinct realistic car/truck horns:
   * - "sedan_short"      : high compact car beep-beep
   * - "suv_mid"          : warm mid-tone dual-horn
   * - "impatient_triple" : rapid bip-bip-bip!
   * - "angry_long"       : sustained annoyed horn
   * - "truck_airhorn"    : deep dual-tone truck air horn
   */
  playHonk(style = "sedan_short", volumeScale = 1.0) {
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const blast = (offset, dur, f1, f2, vol, filterHz = 950) => {
      const scaledVol = Math.max(0.005, vol * volumeScale);
      [f1, f2].forEach((freq) => {
        const now = ctx.currentTime + offset;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, now);
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(filterHz, now);
        filter.Q.setValueAtTime(1.6, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(scaledVol, now + 0.018);
        gain.gain.setValueAtTime(scaledVol * 0.85, now + Math.max(0.025, dur - 0.025));
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      });
    };

    switch (style) {
      case "angry_long":
        blast(0, 0.44, 365, 460, 0.052, 880);
        break;
      case "suv_mid":
        blast(0, 0.24, 330, 415, 0.048, 780);
        break;
      case "impatient_triple":
        blast(0, 0.08, 440, 554, 0.04, 1100);
        blast(0.11, 0.08, 440, 554, 0.04, 1100);
        blast(0.22, 0.13, 440, 554, 0.045, 1100);
        break;
      case "truck_airhorn":
        blast(0, 0.52, 185, 233, 0.06, 480);
        break;
      case "sedan_short":
      default:
        blast(0, 0.1, 415, 523, 0.042, 1020);
        blast(0.14, 0.13, 415, 523, 0.042, 1020);
        break;
    }
  }

  /**
   * Play real pre-generated neural voice MP3 matching the active UI language ("he" or "en"):
   * - "license": Male #1 ("מי נתן לך רישיון?!" / "Who gave you a driver license?!")
   * - "yalla":   Male #2 ("יאללה סע אח שלי!" / "Come on buddy, let us move!")
   * - "pass":    Female guard ("אדוני, אתה יכול לנסוע!" / "Sir, you are clear to go!")
   */
  playVoice(kind, lang = "en") {
    if (this.muted) return;
    const safeLang = lang === "he" ? "he" : "en";
    const key = `${safeLang}_${kind}`;
    const url = `/api/voice/${safeLang}/${kind}`;

    try {
      if (this.activeVoiceAudio) {
        this.activeVoiceAudio.pause();
        this.activeVoiceAudio.currentTime = 0;
      }
      let audio = this.audioCache.get(key);
      if (!audio) {
        audio = new Audio(url);
        audio.preload = "auto";
        this.audioCache.set(key, audio);
      }
      audio.volume = 0.92;
      audio.currentTime = 0;
      this.activeVoiceAudio = audio;
      audio.play().catch(() => {});
    } catch {
      // Ignore autoplay blocks gracefully
    }
  }

  playSwitch(hasPenalty) {
    this._tone(hasPenalty ? 420 : 560, 0.055, "triangle", 0.055, 0);
    this._tone(hasPenalty ? 340 : 700, 0.06, "triangle", 0.05, 0.065);
    if (hasPenalty) this.playHonk("sedan_short", 0.9);
  }

  playBlocked() {
    this.playHonk("angry_long", 0.9);
  }

  playCommitLock() {
    this._tone(520, 0.08, "sine", 0.05, 0);
    this._tone(390, 0.12, "sine", 0.05, 0.09);
  }

  playCheckAlert() {
    this._tone(680, 0.07, "square", 0.025, 0);
    this._tone(520, 0.09, "square", 0.025, 0.08);
    this.playHonk("impatient_triple", 0.85);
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
