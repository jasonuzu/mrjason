export class SoundEngine {
  constructor() {
    this.context = null;
    this.master = null;
    this.sfx = null;
    this.ambient = null;
    this.reverb = null;
    this.noiseBuffer = null;
    this.muted = false;
    this.scene = "title";
    this.phase = 1;
    this.beat = 0;
    this.nextBeat = 0;
    this.scheduler = 0;
    this.audioSeed = 91731;
    try { this.muted = localStorage.getItem("sixfold-muted") === "1"; } catch (_) { /* storage is optional */ }
  }

  random() {
    this.audioSeed = (this.audioSeed * 16807) % 2147483647;
    return (this.audioSeed - 1) / 2147483646;
  }

  ensure() {
    if (!this.context) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      const ctx = new AudioContext();
      this.context = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.52;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -18; compressor.knee.value = 16; compressor.ratio.value = 5;
      compressor.attack.value = 0.004; compressor.release.value = 0.22;
      this.master.connect(compressor); compressor.connect(ctx.destination);
      this.sfx = ctx.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
      this.ambient = ctx.createGain(); this.ambient.gain.value = 0.045; this.ambient.connect(this.master);

      this.reverb = ctx.createConvolver();
      const impulse = ctx.createBuffer(2, Math.floor(ctx.sampleRate * 1.65), ctx.sampleRate);
      for (let channel = 0; channel < 2; channel += 1) {
        const data = impulse.getChannelData(channel);
        for (let i = 0; i < data.length; i += 1) {
          const decay = Math.pow(1 - i / data.length, 3.2);
          data[i] = (this.random() * 2 - 1) * decay * 0.48;
        }
      }
      this.reverb.buffer = impulse;
      const reverbReturn = ctx.createGain(); reverbReturn.gain.value = 0.24;
      this.reverb.connect(reverbReturn); reverbReturn.connect(this.master);

      this.noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const noise = this.noiseBuffer.getChannelData(0);
      let previous = 0;
      for (let i = 0; i < noise.length; i += 1) {
        const white = this.random() * 2 - 1;
        previous = previous * 0.72 + white * 0.28;
        noise[i] = previous * 1.8;
      }
      this.createDrone();
      this.nextBeat = ctx.currentTime + 0.1;
      this.scheduler = window.setInterval(() => this.scheduleMusic(), 140);
    }
    if (this.context.state === "suspended") this.context.resume().catch(() => {});
  }

  createDrone() {
    const ctx = this.context;
    const filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 420; filter.Q.value = 1.2;
    filter.connect(this.ambient);
    [55, 82.41, 110.2].forEach((frequency, index) => {
      const oscillator = ctx.createOscillator(); const gain = ctx.createGain();
      oscillator.type = index === 0 ? "sine" : "triangle";
      oscillator.frequency.value = frequency; oscillator.detune.value = index === 2 ? 5 : -3;
      gain.gain.value = [0.25, 0.09, 0.035][index];
      oscillator.connect(gain); gain.connect(filter); oscillator.start();
    });
    const lfo = ctx.createOscillator(); const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.09; lfoGain.gain.value = 170;
    lfo.connect(lfoGain); lfoGain.connect(filter.frequency); lfo.start();
  }

  voice(frequency, options = {}) {
    if (!this.context || this.muted) return;
    const ctx = this.context;
    const when = options.when ?? ctx.currentTime;
    const duration = options.duration ?? 0.2;
    const attack = options.attack ?? 0.012;
    const volume = options.volume ?? 0.12;
    const oscillator = ctx.createOscillator(); const gain = ctx.createGain();
    oscillator.type = options.type || "sine";
    oscillator.frequency.setValueAtTime(Math.max(20, frequency), when);
    if (options.slide) oscillator.frequency.exponentialRampToValueAtTime(Math.max(20, options.slide), when + duration);
    oscillator.detune.value = options.detune || 0;
    let tail = oscillator;
    if (options.filter) {
      const filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = options.filter; filter.Q.value = options.q || 0.7;
      oscillator.connect(filter); tail = filter;
    }
    tail.connect(gain);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    let output = gain;
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner(); panner.pan.value = options.pan || 0;
      gain.connect(panner); output = panner;
    }
    output.connect(options.bus || this.sfx);
    if (options.reverb) {
      const send = ctx.createGain(); send.gain.value = options.reverb;
      output.connect(send); send.connect(this.reverb);
    }
    oscillator.start(when); oscillator.stop(when + duration + 0.06);
  }

  noise(options = {}) {
    if (!this.context || this.muted || !this.noiseBuffer) return;
    const ctx = this.context; const when = options.when ?? ctx.currentTime;
    const duration = options.duration ?? 0.12; const source = ctx.createBufferSource();
    source.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter(); filter.type = options.type || "bandpass";
    filter.frequency.value = options.frequency || 1200; filter.Q.value = options.q || 0.8;
    const gain = ctx.createGain(); gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(options.volume || 0.1, when + (options.attack || 0.008));
    gain.gain.exponentialRampToValueAtTime(0.0001, when + duration);
    source.connect(filter); filter.connect(gain);
    let output = gain;
    if (ctx.createStereoPanner) {
      const panner = ctx.createStereoPanner(); panner.pan.value = options.pan || 0;
      gain.connect(panner); output = panner;
    }
    output.connect(options.bus || this.sfx);
    if (options.reverb) { const send = ctx.createGain(); send.gain.value = options.reverb; output.connect(send); send.connect(this.reverb); }
    source.start(when, this.random()); source.stop(when + duration + 0.03);
  }

  bell(frequency, when, volume = 0.12, pan = 0) {
    this.voice(frequency, { when, duration: 1.15, attack: 0.006, volume, pan, reverb: 0.65 });
    this.voice(frequency * 2.01, { when, duration: 0.68, attack: 0.004, volume: volume * 0.36, pan, reverb: 0.5 });
    this.voice(frequency * 3.98, { when, duration: 0.32, attack: 0.003, volume: volume * 0.12, pan, reverb: 0.35 });
  }

  tone(frequency, duration = 0.12, type = "sine", volume = 0.18, delay = 0) {
    if (!this.context) return;
    this.voice(frequency, { duration, type, volume, when: this.context.currentTime + delay, reverb: 0.2 });
  }

  hover() {
    if (!this.context || this.muted || this.scene === "title") return;
    this.voice(880, { duration: 0.055, volume: 0.018, type: "sine", filter: 1800 });
  }

  startRitual() {
    this.ensure(); if (!this.context) return;
    const now = this.context.currentTime;
    this.noise({ when: now, duration: 1.1, volume: 0.15, frequency: 480, q: 0.45, reverb: 0.35 });
    this.voice(48, { when: now, duration: 1.15, volume: 0.3, slide: 92, type: "sawtooth", filter: 260, reverb: 0.35 });
    [146.83, 220, 293.66, 440].forEach((note, index) => this.bell(note, now + 0.18 + index * 0.12, 0.1, index % 2 ? 0.35 : -0.35));
    this.setScene("playing", 1);
  }

  rune(index, echo = false) {
    this.ensure(); if (!this.context) return;
    const scale = [293.66, 349.23, 392, 440, 523.25, 587.33];
    const now = this.context.currentTime;
    const pan = [-0.05, 0.6, 0.5, 0.05, -0.5, -0.6][index];
    this.bell(scale[index], now, echo ? 0.09 : 0.14, pan);
    this.noise({ when: now, duration: 0.09, volume: 0.035, frequency: 2400 + index * 180, pan, reverb: 0.3 });
  }

  click(index = 0) { this.ratchet(index, false); }

  ratchet(index = 0, aligned = false) {
    this.ensure(); if (!this.context) return;
    const now = this.context.currentTime; const pan = (index - 2.5) / 4;
    this.noise({ when: now, duration: 0.045, volume: 0.14, frequency: 1700 + index * 110, q: 2.2, pan });
    this.noise({ when: now + 0.045, duration: 0.04, volume: 0.08, frequency: 2600, q: 2, pan });
    this.voice(115 + index * 8, { when: now, duration: 0.13, volume: 0.12, slide: 72, type: "triangle", filter: 650, pan });
    if (aligned) this.bell([293.66, 349.23, 392, 440, 523.25, 587.33][index], now + 0.035, 0.085, pan);
  }

  charge(index, duration) {
    this.ensure(); if (!this.context) return;
    const now = this.context.currentTime; const pan = (index - 2.5) / 4;
    this.voice(120 + index * 22, { when: now, duration, volume: 0.09, slide: 480 + index * 55, type: "sawtooth", filter: 900, pan, reverb: 0.25 });
    this.noise({ when: now, duration, attack: duration * 0.35, volume: 0.055, frequency: 1100 + index * 150, q: 1.5, pan, reverb: 0.2 });
  }

  seal(index, count) {
    this.ensure(); if (!this.context) return;
    const now = this.context.currentTime; const pan = (index - 2.5) / 4;
    this.voice(72, { when: now, duration: 0.32, volume: 0.26, slide: 42, type: "sine", pan });
    this.noise({ when: now, duration: 0.19, volume: 0.17, frequency: 850, q: 0.65, pan, reverb: 0.35 });
    this.bell([293.66, 349.23, 392, 440, 523.25, 587.33][index] * (1 + count * 0.025), now + 0.02, 0.17, pan);
    this.voice(900 + count * 110, { when: now + 0.05, duration: 0.28, volume: 0.05, slide: 1600 + count * 120, pan, reverb: 0.55 });
  }

  error() {
    this.ensure(); if (!this.context) return;
    const now = this.context.currentTime;
    this.voice(150, { when: now, duration: 0.48, volume: 0.2, slide: 48, type: "sawtooth", filter: 540, q: 2 });
    this.voice(91, { when: now + 0.04, duration: 0.55, volume: 0.18, slide: 42, type: "square", filter: 260 });
    this.noise({ when: now, duration: 0.3, volume: 0.13, frequency: 240, q: 1.8, reverb: 0.15 });
  }

  success() {
    this.ensure(); if (!this.context) return;
    const now = this.context.currentTime;
    this.voice(55, { when: now, duration: 0.75, volume: 0.3, slide: 36, type: "sine", reverb: 0.4 });
    [220, 293.66, 349.23, 440, 587.33].forEach((note, index) => this.bell(note, now + index * 0.075, 0.12, (index - 2) * 0.24));
    this.noise({ when: now, duration: 0.8, volume: 0.1, frequency: 1400, q: 0.5, reverb: 0.65 });
  }

  stage() {
    this.ensure(); if (!this.context) return;
    const now = this.context.currentTime;
    this.noise({ when: now, duration: 1.15, volume: 0.18, frequency: 420, q: 0.55, reverb: 0.45 });
    this.voice(62, { when: now, duration: 1.1, volume: 0.26, slide: 110, type: "triangle", filter: 380, reverb: 0.4 });
    [196, 293.66, 392, 493.88].forEach((note, index) => this.bell(note, now + 0.15 + index * 0.11, 0.105, index % 2 ? 0.4 : -0.4));
  }

  steamRelease() {
    this.ensure(); if (!this.context) return;
    const now = this.context.currentTime;
    this.noise({ when: now, duration: 2.1, attack: 0.18, volume: 0.22, frequency: 620, q: 0.35, reverb: 0.5 });
    this.voice(74, { when: now, duration: 1.4, volume: 0.2, slide: 142, type: "sawtooth", filter: 520, reverb: 0.35 });
    [440, 587.33, 698.46, 880].forEach((note, index) => this.bell(note, now + 0.12 + index * 0.1, 0.08, index % 2 ? 0.55 : -0.55));
    for (let i = 0; i < 7; i += 1) this.electric(now + 0.08 + i * 0.13, (i % 3 - 1) * 0.6);
  }

  electric(when = this.context?.currentTime || 0, pan = 0) {
    this.ensure(); if (!this.context) return;
    this.noise({ when, duration: 0.055, volume: 0.065, frequency: 3900 + this.random() * 1800, q: 3.2, pan, reverb: 0.18 });
    this.voice(1900 + this.random() * 600, { when, duration: 0.065, volume: 0.025, slide: 480, type: "square", filter: 3200, pan });
  }

  reverse(direction) {
    this.ensure(); if (!this.context) return;
    const now = this.context.currentTime; const pan = direction * 0.45;
    this.noise({ when: now, duration: 0.42, volume: 0.13, frequency: 1200, q: 0.7, pan, reverb: 0.5 });
    this.voice(660, { when: now, duration: 0.38, volume: 0.11, slide: 165, type: "triangle", pan, reverb: 0.6 });
    this.bell(direction > 0 ? 392 : 349.23, now + 0.08, 0.1, pan);
  }

  win() {
    this.ensure(); if (!this.context) return;
    this.setScene("victory", 3);
    const now = this.context.currentTime;
    this.voice(42, { when: now, duration: 2.4, volume: 0.34, slide: 31, type: "sine", reverb: 0.6 });
    this.noise({ when: now, duration: 1.7, volume: 0.2, frequency: 950, q: 0.35, reverb: 0.8 });
    const chord = [146.83, 220, 293.66, 349.23, 440, 587.33, 698.46, 880];
    chord.forEach((note, index) => {
      this.bell(note, now + 0.06 + index * 0.11, 0.16, Math.sin(index * 1.7) * 0.75);
      this.voice(note / 2, { when: now + index * 0.07, duration: 2.5, volume: 0.035, type: "triangle", detune: index % 2 ? 6 : -6, reverb: 0.7 });
    });
    for (let i = 0; i < 10; i += 1) {
      this.voice(700 + i * 105, { when: now + 0.35 + i * 0.09, duration: 0.5, volume: 0.025, slide: 1300 + i * 120, pan: this.random() * 1.6 - 0.8, reverb: 0.75 });
    }
  }

  lose() {
    this.ensure(); if (!this.context) return;
    const now = this.context.currentTime;
    this.setScene("gameover", this.phase);
    [220, 174.61, 130.81, 82.41].forEach((note, index) => this.voice(note, { when: now + index * 0.2, duration: 0.65, volume: 0.13, slide: note * 0.72, type: "triangle", filter: 750, reverb: 0.5 }));
    this.noise({ when: now + 0.2, duration: 1.2, volume: 0.1, frequency: 180, q: 0.8, reverb: 0.35 });
  }

  setScene(scene, phase = this.phase) {
    this.scene = scene; this.phase = phase;
    if (!this.context || !this.ambient) return;
    const levels = { title: 0.018, playing: 0.065, paused: 0.015, victory: 0.045, gameover: 0.018 };
    this.ambient.gain.setTargetAtTime(levels[scene] ?? 0.04, this.context.currentTime, 0.18);
    this.nextBeat = this.context.currentTime + 0.08;
  }

  scheduleMusic() {
    const ctx = this.context;
    if (!ctx || ctx.state !== "running") return;
    if (this.muted || this.scene !== "playing") {
      this.nextBeat = ctx.currentTime + 0.1; return;
    }
    const durations = [0.64, 0.49, 0.35];
    const beatDuration = durations[this.phase - 1] || 0.55;
    const notes = [146.83, 174.61, 196, 220, 261.63, 293.66];
    const pattern = [0, 2, 4, 1, 3, 5, 2, 4, 1, 3, 0, 5];
    while (this.nextBeat < ctx.currentTime + 0.3) {
      const when = this.nextBeat; const step = this.beat;
      if (step % 4 === 0) {
        const bass = this.phase === 3 ? 73.42 : 55;
        this.voice(bass, { when, duration: beatDuration * 2.6, volume: 0.12, type: "sine", bus: this.ambient, reverb: 0.12 });
      }
      const playNote = this.phase === 1 ? step % 2 === 0 : true;
      if (playNote) {
        const note = notes[pattern[step % pattern.length]] * (this.phase === 3 && step % 4 === 3 ? 2 : 1);
        this.voice(note, { when, duration: beatDuration * 1.8, volume: this.phase === 1 ? 0.038 : 0.048, type: "triangle", filter: 900 + this.phase * 280, pan: Math.sin(step * 1.4) * 0.55, bus: this.ambient, reverb: 0.55 });
      }
      if (this.phase > 1) {
        this.noise({ when, duration: 0.035, volume: this.phase === 3 ? 0.026 : 0.016, frequency: step % 2 ? 3800 : 1500, q: 2.4, bus: this.ambient });
      }
      this.nextBeat += beatDuration; this.beat += 1;
    }
  }

  toggle() {
    this.muted = !this.muted; this.ensure();
    if (this.master) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.52, this.context.currentTime, 0.035);
    try { localStorage.setItem("sixfold-muted", this.muted ? "1" : "0"); } catch (_) { /* storage is optional */ }
    return this.muted;
  }
}
