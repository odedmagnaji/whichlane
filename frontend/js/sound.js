/**
 * Web Audio synthesized car honks & UI SFX + Hebrew Web Speech API comic voice lines
 * (2 distinct male voices + 1 female booth-guard voice).
 */
export class SoundFX {
  constructor() {
    this.muted = false;
    this.ctx = null;
    this.voices = [];
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      const loadVoices = () => {
        this.voices = window.speechSynthesis.getVoices() || [];
      };
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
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
    if (this.muted && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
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

  /** Realistic dual-tone car horn (short beep-beep or angry long honk). */
  playHonk(style = "short") {
    const ctx = this._ensureCtx();
    if (!ctx) return;

    const triggerChord = (startOffset, dur, f1, f2, vol) => {
      [f1, f2].forEach((freq) => {
        const now = ctx.currentTime + startOffset;
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(freq, now);
        filter.type = "bandpass";
        filter.frequency.setValueAtTime(900, now);
        filter.Q.setValueAtTime(1.8, now);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(vol, now + 0.018);
        gain.gain.setValueAtTime(vol * 0.85, now + Math.max(0.03, dur - 0.03));
        gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.02);
      });
    };

    if (style === "angry") {
      triggerChord(0, 0.42, 370, 466, 0.055);
    } else if (style === "ambient") {
      triggerChord(0, 0.14, 415, 523, 0.025);
      triggerChord(0.18, 0.12, 415, 523, 0.022);
    } else {
      triggerChord(0, 0.11, 392, 494, 0.042);
      triggerChord(0.15, 0.14, 392, 494, 0.042);
    }
  }

  /**
   * Speak one of the 3 funny Hebrew checkpoint lines with distinct voices:
   * - "license": Male #1 ("מי נתן לך רישיון?!")
   * - "yalla":   Male #2 ("יאללה סע אח שלי!")
   * - "pass":    Female guard ("אדוני, אתה יכול לנסוע!")
   */
  speakLine(kind) {
    const lines = {
      license: {
        text: "מי נתן לך רישיון?!",
        gender: "male1",
        pitch: 0.76,
        rate: 1.12,
      },
      yalla: {
        text: "יאללה סע אח שלי!",
        gender: "male2",
        pitch: 0.96,
        rate: 1.08,
      },
      pass: {
        text: "אדוני, אתה יכול לנסוע!",
        gender: "female",
        pitch: 1.28,
        rate: 1.02,
      },
    };
    const spec = lines[kind];
    if (!spec) return "";

    if (!this.muted && typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(spec.text);
        utter.lang = "he-IL";
        utter.pitch = spec.pitch;
        utter.rate = spec.rate;
        utter.volume = 0.9;

        const heVoices = this.voices.filter((v) =>
          (v.lang || "").toLowerCase().startsWith("he")
        );
        if (heVoices.length > 0) {
          if (spec.gender === "female") {
            const fem = heVoices.find((v) =>
              /hila|carmit|female|woman|girl|google/i.test(v.name)
            );
            utter.voice = fem || heVoices[0];
          } else if (spec.gender === "male1") {
            const male = heVoices.find((v) =>
              /avri|asaf|male|man/i.test(v.name)
            );
            utter.voice = male || heVoices[0];
          } else {
            // Second distinct male voice or alternate Hebrew voice
            const maleAlt = heVoices.find(
              (v) => /asaf|avri|male/i.test(v.name) && v !== heVoices[0]
            );
            utter.voice = maleAlt || heVoices[heVoices.length - 1];
          }
        }
        window.speechSynthesis.speak(utter);
      } catch {
        // Gracefully ignore if browser blocks TTS
      }
    }

    return spec.text;
  }

  playSwitch(hasPenalty) {
    this._tone(hasPenalty ? 420 : 560, 0.055, "triangle", 0.055, 0);
    this._tone(hasPenalty ? 340 : 700, 0.06, "triangle", 0.05, 0.065);
    if (hasPenalty) {
      this.playHonk("short");
    }
  }

  playBlocked() {
    this.playHonk("angry");
  }

  playCommitLock() {
    this._tone(520, 0.08, "sine", 0.05, 0);
    this._tone(390, 0.12, "sine", 0.05, 0.09);
  }

  playCheckAlert() {
    this._tone(680, 0.07, "square", 0.025, 0);
    this._tone(520, 0.09, "square", 0.025, 0.08);
    this.playHonk("ambient");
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
