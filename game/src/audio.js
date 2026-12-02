// Audio: real SFX files (earshot, under sounds/) with a WebAudio synth fallback,
// plus a small adaptive music sequencer, all synthesized live.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.musicGain = null;
    this.enabled = true;
    this.musicOn = true;
    this.files = {};
    this.musicTimer = null;
    this.musicStep = 0;
    // A bright pentatonic line over a soft bass; intensity rises with the chain.
    this.melody = [0, 2, 4, 7, 9, 12, 9, 7, 4, 2, 0, -3, 0, 4, 7, 9];
    this.bass = [0, 0, -5, -3];
  }

  // Call from the first user gesture; browsers block audio before one.
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.5;
      this.master.connect(this.ctx.destination);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.9;
      this.sfxGain.connect(this.master);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.16;
      this.musicGain.connect(this.master);
      this.loadFiles();
    } catch {
      this.ctx = null;
    }
  }

  loadFiles() {
    for (const name of ['tap', 'valid', 'invalid', 'chain', 'win']) {
      const audio = new Audio(`sounds/${name}.ogg`);
      audio.preload = 'auto';
      this.files[name] = audio;
    }
  }

  // One synth blip, used when a file is missing or has not loaded yet.
  blip(freq, dur, type = 'sine', vol = 0.2) {
    if (!this.ctx || !this.enabled) return;
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(vol, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + dur);
      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start();
      osc.stop(this.ctx.currentTime + dur);
    } catch {
      // Audio is decoration: never let it break the game.
    }
  }

  play(name) {
    if (!this.enabled) return;
    const file = this.files[name];
    if (file) {
      try {
        file.currentTime = 0;
        const played = file.play();
        if (played && played.catch) played.catch(() => this.blip(660, 0.08, 'sine', 0.15));
        return;
      } catch {
        // Fall through to the synth fallback.
      }
    }
    const fallback = { tap: [520, 0.06], valid: [880, 0.12], invalid: [160, 0.2], chain: [1040, 0.15], win: [784, 0.3] };
    const [freq, dur] = fallback[name] || [440, 0.1];
    this.blip(freq, dur, name === 'invalid' ? 'sawtooth' : 'sine', 0.15);
  }

  startMusic() {
    if (!this.ctx || this.musicTimer || !this.musicOn) return;
    // A look-ahead scheduler, not setInterval-driven notes: steps are scheduled
    // on the audio clock so the tempo holds even when the tab is busy.
    let nextTime = this.ctx.currentTime + 0.1;
    const stepDur = 0.22;
    this.musicTimer = setInterval(() => {
      if (!this.ctx) return;
      while (nextTime < this.ctx.currentTime + 0.4) {
        this.scheduleStep(this.musicStep, nextTime);
        this.musicStep += 1;
        nextTime += stepDur;
      }
    }, 100);
  }

  stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  scheduleStep(step, when) {
    if (!this.ctx) return;
    const root = 220;
    const melodyNote = this.melody[step % this.melody.length];
    const bassNote = this.bass[Math.floor(step / 4) % this.bass.length];
    this.note(root * Math.pow(2, melodyNote / 12), when, 0.2, 'triangle', 0.5);
    if (step % 4 === 0) this.note(root * Math.pow(2, bassNote / 12) * 0.5, when, 0.8, 'sine', 0.8);
  }

  note(freq, when, dur, type, vol) {
    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.exponentialRampToValueAtTime(vol * 0.5, when + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start(when);
      osc.stop(when + dur + 0.05);
    } catch {
      // Music is decoration: never let it break the game.
    }
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.5 : 0;
  }
}
