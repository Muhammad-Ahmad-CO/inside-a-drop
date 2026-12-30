// Generated ambience. Every sound is synthesized with Web Audio, no files.
// Layers crossfade with depth: rain at the surface, muffled water inside,
// a drone and heartbeat in the deep, a warm chord at the core, birds at dawn.

const PENTA = [146.83, 174.61, 196.0, 220.0, 261.63, 293.66, 349.23, 392.0];

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.level = 0.8;
    this.nextBeat = 0;
    this.beatPeriod = 1.4;
  }

  get time() { return this.ctx ? this.ctx.currentTime : performance.now() / 1000; }

  start() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!this.ctx) {
      try { this.ctx = new AC({ latencyHint: 'playback' }); } catch (e) { this.ctx = new AC(); }
      this._build();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    this.out.gain.cancelScheduledValues(this.ctx.currentTime);
    this.out.gain.setTargetAtTime(this.muted ? 0 : this.level, this.ctx.currentTime, 0.8);
    return true;
  }

  setMuted(m) {
    this.muted = m;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(m ? 0 : this.level, t, 0.15);
    if (!m && this.ctx.state === 'suspended') this.ctx.resume();
  }

  pause() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended' && !this.muted) this.ctx.resume(); }

  _noiseBuffer(seconds, brown) {
    const c = this.ctx, len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
    }
    return buf;
  }

  _impulse(seconds, decay) {
    const c = this.ctx, len = Math.floor(c.sampleRate * seconds);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay);
    }
    return buf;
  }

  _loop(buf) { const s = this.ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; }
  _gain(v = 0) { const g = this.ctx.createGain(); g.gain.value = v; return g; }
  _filter(type, f, q = 0.7) { const b = this.ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  _osc(type, f, detune = 0) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; o.start(); return o; }

  _build() {
    const c = this.ctx;
    this.out = this._gain(0);
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 3; comp.attack.value = 0.02; comp.release.value = 0.4;
    this.out.connect(comp).connect(c.destination);

    this.verb = c.createConvolver();
    this.verb.buffer = this._impulse(3.2, 2.4);
    const verbOut = this._gain(0.55);
    this.verb.connect(verbOut).connect(this.out);

    this.white = this._noiseBuffer(2.5, false);
    const brown = this._noiseBuffer(4, true);

    // rain patter bed
    this.rainG = this._gain(0);
    this._loop(this.white).connect(this._filter('highpass', 1100)).connect(this._filter('lowpass', 6500)).connect(this.rainG).connect(this.out);

    // muffled underwater bed with slow swell
    this.uwG = this._gain(0);
    const uwLP = this._filter('lowpass', 360, 0.9);
    const lfo = this._osc('sine', 0.06); const lfoG = this._gain(150); lfo.connect(lfoG).connect(uwLP.frequency);
    this._loop(brown).connect(uwLP).connect(this.uwG);
    this.uwG.connect(this.out); this.uwG.connect(this.verb);

    // deep drone
    this.deepG = this._gain(0);
    const dLP = this._filter('lowpass', 170, 1.2);
    this._osc('sine', 48.99).connect(dLP);
    this._osc('triangle', 49.4).connect(dLP);
    const d3 = this._gain(0.25); this._osc('sine', 98.3).connect(d3).connect(dLP);
    dLP.connect(this.deepG).connect(this.out);

    // core chord + shimmer
    this.coreG = this._gain(0);
    const cLP = this._filter('lowpass', 650, 0.8);
    const cl = this._osc('sine', 0.05); const clG = this._gain(250); cl.connect(clG).connect(cLP.frequency);
    [[73.42, -4], [110, 3], [146.83, -2], [220, 5]].forEach(([f, dt]) => this._osc('triangle', f, dt).connect(cLP));
    const shimmer = this._gain(0.12); const trem = this._osc('sine', 0.27); const tremG = this._gain(0.08);
    trem.connect(tremG).connect(shimmer.gain);
    this._osc('sine', 880).connect(shimmer); this._osc('sine', 1318.5).connect(shimmer);
    shimmer.connect(cLP);
    cLP.connect(this.coreG); this.coreG.connect(this.out); this.coreG.connect(this.verb);

    // dawn pad
    this.dawnG = this._gain(0);
    const pLP = this._filter('lowpass', 1100, 0.6);
    [[146.83, -6], [185.0, 4], [220, -3], [293.66, 7]].forEach(([f, dt]) => this._osc('sawtooth', f, dt).connect(pLP));
    pLP.connect(this.dawnG); this.dawnG.connect(this.out); this.dawnG.connect(this.verb);

    // whoosh for the pull-back
    this.whG = this._gain(0);
    this.whBP = this._filter('bandpass', 400, 1.1);
    this._loop(this.white).connect(this.whBP).connect(this.whG).connect(this.out);
  }

  _set(param, v, tc = 0.35) { param.setTargetAtTime(v, this.ctx.currentTime, tc); }

  // s: { rain, ocean, bubbles, deep, pulse, core, dawn, warp }
  update(s, dt) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, now = c.currentTime;
    this._set(this.rainG.gain, 0.16 * s.rain);
    this._set(this.uwG.gain, 0.55 * s.ocean * (1 - s.dawn));
    this._set(this.deepG.gain, 0.34 * s.deep);
    this._set(this.coreG.gain, 0.085 * s.core);
    this._set(this.dawnG.gain, 0.028 * s.dawn, 0.8);
    this._set(this.whG.gain, 0.4 * s.warp, 0.1);
    this._set(this.whBP.frequency, 300 + s.warp * 2600, 0.1);

    const r = (rate) => Math.random() < rate * dt;
    if (r(7 * s.rain + 1.4 * s.dawn)) this._drip(now + Math.random() * 0.05, s.dawn > 0.5 ? 0.6 : 1);
    if (r(1.8 * s.bubbles)) this._bubble(now);
    if (r(0.22 * s.ocean * (1 - s.core) * (1 - s.dawn))) this._bell(now);
    if (r(0.8 * s.dawn)) this._bird(now);

    // heartbeat, scheduled slightly ahead on the audio clock (the visuals use the same clock)
    if (this.nextBeat < now) this.nextBeat = Math.ceil(now / this.beatPeriod) * this.beatPeriod;
    if (now + 0.12 > this.nextBeat) {
      if (s.pulse > 0.02) {
        this._thump(this.nextBeat, 0.55 * s.pulse);
        this._thump(this.nextBeat + 0.2 * this.beatPeriod, 0.33 * s.pulse);
      }
      this.nextBeat += this.beatPeriod;
    }
  }

  _env(g, t, peak, atk, dec) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t + atk + dec);
  }

  _pan(x) {
    if (this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = x; return p; }
    return this._gain(1);
  }

  _drip(t, vol) {
    const c = this.ctx, f = 1700 + Math.random() * 2800;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.07);
    const g = this._gain(0); this._env(g, t, (0.02 + Math.random() * 0.05) * vol, 0.003, 0.09);
    const p = this._pan(Math.random() * 1.6 - 0.8);
    o.connect(g).connect(p); p.connect(this.out); p.connect(this.verb);
    o.start(t); o.stop(t + 0.15);
  }

  _bubble(t) {
    const c = this.ctx, f = 240 + Math.random() * 320;
    const o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 2.6, t + 0.09);
    const g = this._gain(0); this._env(g, t, 0.04 + Math.random() * 0.03, 0.005, 0.1);
    const p = this._pan(Math.random() * 1.4 - 0.7);
    o.connect(g).connect(p); p.connect(this.out); p.connect(this.verb);
    o.start(t); o.stop(t + 0.15);
  }

  _bell(t) {
    const c = this.ctx, f = PENTA[Math.floor(Math.random() * PENTA.length)];
    const lp = this._filter('lowpass', 1100);
    const g = this._gain(0);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.045, t + 1.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 6.5);
    [1, 2.01].forEach((m, i) => { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * m; const og = this._gain(i ? 0.25 : 1); o.connect(og).connect(lp); o.start(t); o.stop(t + 6.6); });
    const p = this._pan(Math.random() * 1.2 - 0.6);
    lp.connect(g).connect(p); p.connect(this.verb); p.connect(this.out);
  }

  _thump(t, vol) {
    const c = this.ctx, o = c.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(72, t); o.frequency.exponentialRampToValueAtTime(36, t + 0.22);
    const g = this._gain(0); this._env(g, t, vol, 0.012, 0.38);
    o.connect(g).connect(this.out); o.start(t); o.stop(t + 0.45);
  }

  _bird(t) {
    const c = this.ctx;
    const p = this._pan(Math.random() * 1.8 - 0.9);
    const vol = this._gain(0.5 + Math.random() * 0.5);
    vol.connect(p); p.connect(this.out); p.connect(this.verb);
    const syll = 2 + Math.floor(Math.random() * 4), base = 2400 + Math.random() * 2600;
    const up = Math.random() < 0.5;
    let tt = t;
    for (let i = 0; i < syll; i++) {
      const d = 0.05 + Math.random() * 0.08, f = base * (0.9 + Math.random() * 0.25);
      const o = c.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(f, tt);
      o.frequency.exponentialRampToValueAtTime(f * (up ? 1.35 : 0.68), tt + d);
      const mod = c.createOscillator(); mod.frequency.value = 30 + Math.random() * 40;
      const mg = this._gain(120 + Math.random() * 200); mod.connect(mg).connect(o.frequency);
      const g = this._gain(0); this._env(g, tt, 0.018 + Math.random() * 0.015, 0.008, d);
      o.connect(g).connect(vol);
      o.start(tt); o.stop(tt + d + 0.03); mod.start(tt); mod.stop(tt + d + 0.03);
      tt += d + 0.04 + Math.random() * 0.09;
    }
  }

  // passing through the drop's skin
  plunge(inward) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const c = this.ctx, t = c.currentTime;
    const s = c.createBufferSource(); s.buffer = this.white;
    const lp = this._filter('lowpass', inward ? 5000 : 300, 2);
    lp.frequency.setValueAtTime(inward ? 5000 : 300, t);
    lp.frequency.exponentialRampToValueAtTime(inward ? 260 : 5000, t + 0.7);
    const g = this._gain(0); this._env(g, t, 0.22, 0.02, 0.8);
    s.connect(lp).connect(g); g.connect(this.out); g.connect(this.verb);
    s.start(t); s.stop(t + 0.9);
    this._thump(t + 0.02, 0.35);
  }
}
