// Sound table: every sound the game plays is a named event, set in config.json -> "sounds".
// An event with a file plays that file; an event without one (or whose file failed to load)
// falls back to the generated sound in fx.js (Sfx). Change a sound = drop a file in the
// sounds folder and point the event at it.
export class SoundBank {
  constructor(sfx, builtins) {
    this.sfx = sfx;               // owns the AudioContext and master gain
    this.builtins = builtins;     // event name -> (opts) => void   (generated fallback)
    this.cfg = { folder: 'sounds/', events: {} };
    this.buffers = {};            // file -> AudioBuffer
    this.listener = null;         // (pos) => { pan, gain } for positioned sounds
    this.loops = new Set();
  }
  configure(cfg) {
    this.cfg = Object.assign({ folder: 'sounds/', events: {} }, cfg || {});
    this.masterVolume = this.cfg.masterVolume ?? 1;
  }
  ev(name) { return (this.cfg.events || {})[name]; }

  // Decode every file up front (no AudioContext needed yet: AudioBuffers work in any context).
  async load(onProgress) {
    const files = [...new Set(Object.values(this.cfg.events || {}).map(e => e && e.file).filter(Boolean))];
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    if (!Off) return;
    const dec = new Off(2, 1, 44100);
    let done = 0;
    await Promise.all(files.map(async f => {
      try {
        const r = await fetch(this.cfg.folder + f);
        if (!r.ok) throw new Error(r.status);
        const data = await r.arrayBuffer();
        this.buffers[f] = await new Promise((res, rej) => dec.decodeAudioData(data, res, rej));
      } catch (e) {
        console.warn(`[Duelcraft] sound "${f}" could not be loaded; the built-in sound is used instead.`, e);
      }
      onProgress && onProgress(++done, files.length);
    }));
  }

  _chain(e, opts) {
    const ctx = this.sfx.ctx;
    const g = ctx.createGain();
    let gain = (e.volume ?? 1) * (opts.volume ?? 1) * (this.masterVolume ?? 1);
    let pan = opts.pan ?? 0;
    if (opts.pos && this.listener && e.spatial !== false) { const l = this.listener(opts.pos); pan = l.pan; gain *= l.gain; }
    g.gain.value = gain;
    let out = g;
    if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); out = p; g.panner = p; }
    out.connect(this.sfx.master);
    return g;
  }

  // one-shot; returns true if something played
  play(name, opts = {}) {
    if (!name) return false;                      // "" = deliberately silent
    if (!this.sfx.ctx) return false;
    const e = this.ev(name);
    const buf = e && e.file && this.buffers[e.file];
    if (!buf) { const b = this.builtins[name]; if (b) { b(opts); return true; } return false; }
    const ctx = this.sfx.ctx;
    const src = ctx.createBufferSource(); src.buffer = buf;
    const v = e.pitchVariation || 0;
    src.playbackRate.value = (opts.rate ?? 1) * (1 + (Math.random() * 2 - 1) * v);
    const g = this._chain(e, opts);
    src.connect(g); src.start();
    src.onended = () => { try { g.disconnect(); } catch (_) {} };
    return true;
  }

  // looping sound; returns a handle { setGain(k), setPan(p), stop(fade) } or null (no file -> caller decides)
  loop(name, opts = {}) {
    if (!name || !this.sfx.ctx) return null;
    const e = this.ev(name);
    const buf = e && e.file && this.buffers[e.file];
    if (!buf) return null;
    const ctx = this.sfx.ctx, t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const g = this._chain(e, opts);
    const base = g.gain.value, fadeIn = opts.fadeIn ?? 0.15;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(base, t + fadeIn);
    src.connect(g); src.start(t, Math.random() * buf.duration);
    const h = {
      setGain: k => { const n = ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(Math.max(0, base * k), n, 0.03); },
      setPan: p => { if (g.panner) g.panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, p)), ctx.currentTime, 0.05); },
      stop: (fade = 0.15) => {
        if (h.stopped) return; h.stopped = true; this.loops.delete(h);
        const n = ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setValueAtTime(g.gain.value, n); g.gain.linearRampToValueAtTime(0.0001, n + fade);
        src.stop(n + fade + 0.02);
      },
    };
    this.loops.add(h);
    return h;
  }
  stopAll() { for (const h of [...this.loops]) h.stop(0.1); }

  // a generated tone that follows the struggle (the low growl between the two beams)
  growl() {
    const ctx = this.sfx.ctx; if (!ctx) return null;
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 62;
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400;
    const g = ctx.createGain(); g.gain.value = 0;
    let out = g; let p = null;
    if (ctx.createStereoPanner) { p = ctx.createStereoPanner(); g.connect(p); out = p; }
    out.connect(this.sfx.master); o.connect(f); f.connect(g); o.start();
    const vol = (this.ev('struggleGrowl')?.volume ?? 1) * (this.masterVolume ?? 1);
    return {
      set: (freq, gain, pan) => { const n = ctx.currentTime; o.frequency.setTargetAtTime(freq, n, 0.05); g.gain.setTargetAtTime(gain * vol, n, 0.03); if (p) p.pan.setTargetAtTime(pan, n, 0.05); },
      stop: () => { const n = ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0, n, 0.08); o.stop(n + 0.5); },
    };
  }
}

// Background music, set in config.json -> sounds -> music. The file is streamed (not decoded up front),
// so a long track costs nothing at start. tick(wanted) runs every frame: the track fades in while
// `wanted` is true (the menus) and fades out and pauses when it turns false (a duel starts); it then
// carries on from the same point when the menus come back.
export class Music {
  constructor(sfx) { this.sfx = sfx; this.el = null; this.gain = null; this.on = false; this.starting = false; this.cfg = null; }
  configure(soundsCfg) {
    const m = soundsCfg && soundsCfg.music && soundsCfg.music.menu;
    this.cfg = m && m.file ? { folder: soundsCfg.music.folder || 'music/', volume: m.volume ?? 0.5, fade: m.fade ?? 1.2, file: m.file, master: soundsCfg.masterVolume ?? 1 } : null;
  }
  _setup() {
    const ctx = this.sfx.ctx;
    this.el = new Audio(this.cfg.folder + this.cfg.file);
    this.el.loop = true; this.el.preload = 'auto'; this.el.crossOrigin = 'anonymous';
    this.el.addEventListener('error', () => { console.warn('[Duelcraft] menu music could not be loaded:', this.cfg.file); this.cfg = null; });
    try {
      const src = ctx.createMediaElementSource(this.el);
      this.gain = ctx.createGain(); this.gain.gain.value = 0;
      src.connect(this.gain); this.gain.connect(ctx.destination);   // not through the effects master, so effect volume and music stay independent
    } catch (e) { this.gain = null; this.el.volume = 0; }
  }
  tick(wanted) {
    const ctx = this.sfx.ctx;
    if (!this.cfg || !ctx || ctx.state !== 'running') return;   // waits for the first click / key / gamepad press
    if (!this.el) this._setup();
    if (!this.cfg) return;
    const target = wanted ? this.cfg.volume * this.cfg.master : 0;
    if (wanted !== this.on) {
      this.on = wanted;
      if (this.gain) this.gain.gain.setTargetAtTime(target, ctx.currentTime, this.cfg.fade / 3);
      this.offAt = wanted ? 0 : performance.now() + this.cfg.fade * 1000 + 200;
    }
    if (!this.gain) this.el.volume += (target - this.el.volume) * 0.05;
    if (wanted && this.el.paused && !this.starting) {
      this.starting = true;
      this.el.play().catch(() => {}).finally(() => { this.starting = false; });
    }
    if (!wanted && !this.el.paused && this.offAt && performance.now() > this.offAt) this.el.pause();
  }
}
