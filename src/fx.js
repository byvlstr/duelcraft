import * as THREE from 'three';
import { glowTexture } from './textures.js';

// ---------- CPU particle system rendered as additive points ----------
export class Particles {
  constructor(scene, max = 4000, normal = false) {
    this.max = max; this.n = 0;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.size0 = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: normal ? THREE.NormalBlending : THREE.AdditiveBlending,
      uniforms: { uScale: { value: 600 } },
      defines: { NORMAL_MODE: normal ? 'true' : 'false' },
      vertexShader: `
        attribute float size; attribute float alpha; attribute vec3 color;
        varying vec3 vC; varying float vA; uniform float uScale;
        void main(){ vC = color; vA = alpha;
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = clamp(size * uScale / max(-mv.z, 0.05), 0.0, 256.0);
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `
        varying vec3 vC; varying float vA;
        void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d);
          float a = smoothstep(0.5, 0.0, r); a *= a;
          gl_FragColor = NORMAL_MODE ? vec4(vC, a * vA * 0.85) : vec4(vC * a * vA, 1.0); }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
    scene.add(this.points);
  }
  emit(p, v, color, size, life, drag = 1, grav = 0) {
    if (this.n >= this.max) return;
    const i = this.n++;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
    this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
    this.size0[i] = size; this.size[i] = size;
    this.life[i] = life; this.maxLife[i] = life;
    this.drag[i] = drag; this.grav[i] = grav; this.alpha[i] = 1;
  }
  update(dt) {
    let i = 0;
    while (i < this.n) {
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        // swap-remove
        const j = --this.n;
        if (i !== j) {
          for (let k = 0; k < 3; k++) {
            this.pos[i * 3 + k] = this.pos[j * 3 + k]; this.vel[i * 3 + k] = this.vel[j * 3 + k]; this.col[i * 3 + k] = this.col[j * 3 + k];
          }
          this.size0[i] = this.size0[j]; this.life[i] = this.life[j]; this.maxLife[i] = this.maxLife[j];
          this.drag[i] = this.drag[j]; this.grav[i] = this.grav[j];
        }
        continue;
      }
      const t = this.life[i] / this.maxLife[i];
      const dr = Math.pow(this.drag[i], dt);
      this.vel[i * 3] *= dr; this.vel[i * 3 + 1] = this.vel[i * 3 + 1] * dr + this.grav[i] * dt; this.vel[i * 3 + 2] *= dr;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alpha[i] = Math.min(1, t * 2.2);
      this.size[i] = this.size0[i] * (0.3 + 0.7 * t);
      i++;
    }
    this.geo.setDrawRange(0, this.n);
    for (const a of ['position', 'color', 'size', 'alpha']) this.geo.attributes[a].needsUpdate = true;
  }
  clear() { this.n = 0; }
}

const GLOW = glowTexture();
export function glowSprite(color, scale) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
  s.scale.setScalar(scale);
  return s;
}

// ---------- spell bolt: a travelling streak of light ----------
export function makeBoltMesh(spell) {
  const g = new THREE.Group();
  const col = new THREE.Color(spell.color), core = new THREE.Color(spell.core || '#ffffff');
  const L = spell.length || 2.4, W = spell.width || 0.1;
  const geo = new THREE.CylinderGeometry(1, 0.35, 1, 12, 1, true);
  geo.translate(0, -0.5, 0); geo.rotateX(Math.PI / 2); // head at z=0, tail toward -z
  const inner = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: core.clone().multiplyScalar(4), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
  inner.scale.set(W * 0.45, W * 0.45, L);
  const outer = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(2.6), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  outer.scale.set(W * 1.6, W * 1.6, L * 1.1);
  const head = new THREE.Mesh(new THREE.SphereGeometry(W * 1.5, 12, 8), new THREE.MeshBasicMaterial({ color: core.clone().multiplyScalar(5) }));
  g.add(inner, outer, head, glowSprite(col, 1.6));
  g.userData = { inner, outer, W, L };
  return g;
}
export function animateBolt(mesh, time, spellId) {
  const u = mesh.userData;
  const wild = spellId === 'finisanima' || spellId === 'caladgur';
  const f = wild ? 0.6 + Math.random() * 0.9 : 0.85 + Math.sin(time * 60) * 0.15;
  u.outer.scale.x = u.outer.scale.y = u.W * 1.6 * f;
  if (wild) u.outer.rotation.z = Math.random() * 6;
}

// ---------- Protego bubble ----------
export function makeShield(color) {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uAlpha: { value: 0 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-mv.xyz); vP = position; gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP; uniform vec3 uColor; uniform float uTime; uniform float uAlpha;
      void main(){ float fr = pow(clamp(1.0 - abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0), 2.2);
        float hex = 0.5 + 0.5 * sin(vP.y * 22.0 + uTime * 4.0) * sin(atan(vP.z, vP.x) * 14.0);
        float i = fr * 1.1 + 0.035 + hex * 0.1 * fr;
        gl_FragColor = vec4(uColor * i * 0.65 * uAlpha, 1.0); }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), mat);
  m.visible = false;
  m.renderOrder = 5;
  return m;
}

// ---------- beam (duel) ----------
export function makeBeam(color) {
  const geo = new THREE.CylinderGeometry(1, 1, 1, 16, 1, true);
  geo.translate(0, 0.5, 0);
  geo.rotateX(Math.PI / 2); // along +z from 0..1
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(color) }, uDir: { value: 1 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `
      varying vec2 vUv; uniform float uTime; uniform vec3 uColor; uniform float uDir;
      float h(float x){ return fract(sin(x*91.3)*47453.1); }
      void main(){
        float edge = abs(vUv.x - 0.5) * 2.0;   // around circumference: fake core
        float s = sin(vUv.y * 40.0 * uDir - uTime * 30.0) * 0.5 + 0.5;
        float s2 = sin(vUv.y * 13.0 * uDir - uTime * 14.0 + vUv.x * 12.0) * 0.5 + 0.5;
        float i = 0.55 + 0.45 * s * s2;
        gl_FragColor = vec4(uColor * i * 2.6, 1.0);
      }`,
  });
  const outer = new THREE.Mesh(geo, mat);
  const coreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1).multiplyScalar(3), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
  const core = new THREE.Mesh(geo, coreMat);
  const g = new THREE.Group();
  g.add(outer); g.add(core);
  g.userData = { outer, core, mat };
  g.visible = false;
  return g;
}

export function placeBeam(beam, from, to, width, time) {
  const L = from.distanceTo(to);
  beam.position.copy(from);
  beam.lookAt(to);
  const w = width * (1 + Math.sin(time * 50) * 0.12);
  beam.userData.outer.scale.set(w, w, L);
  beam.userData.core.scale.set(w * 0.35, w * 0.35, L);
  beam.userData.mat.uniforms.uTime.value = time;
}

// ---------- synth audio ----------
export class Sfx {
  constructor() { this.ctx = null; }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); return; }
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.master = this.ctx.createGain(); this.master.gain.value = 0.55; this.master.connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 2;
      this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      if (this.onReady) this.onReady(); else this.startAmbience();   // the sound table decides: ambience file or built-in wind
    } catch (e) { this.ctx = null; }
  }
  noise(dur, f0, f1, q, gain, type = 'bandpass', when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }
  tone(dur, f0, f1, gain, type = 'sine', when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + dur + 0.05);
  }
  cast(id) {
    if (id === 'infernotus') { this.noise(0.6, 300, 2600, 1.2, 0.55); this.tone(0.4, 160, 70, 0.18, 'sawtooth'); }
    else if (id === 'exarmare') { this.noise(0.3, 1800, 900, 3, 0.35); this.tone(0.25, 900, 300, 0.12, 'square'); }
    else if (id === 'impellere') { this.noise(0.45, 200, 900, 1, 0.5); this.tone(0.35, 240, 120, 0.2, 'sine'); }
    else if (id === 'lanthir') { this.tone(0.35, 1600, 2400, 0.09, 'sine'); this.tone(0.35, 2400, 3600, 0.05, 'sine', 0.03); this.noise(0.25, 5000, 8000, 3, 0.15); }
    else if (id === 'bregodru') { this.noise(0.5, 150, 500, 1, 0.5); this.tone(0.45, 70, 45, 0.3, 'sawtooth'); }
    else if (id === 'caladgur') { this.noise(0.35, 4000, 1500, 2, 0.4); this.tone(0.2, 1200, 2400, 0.08, 'square'); }
    else if (id === 'finisanima' || id === 'deadus') { this.noise(0.7, 200, 1600, 4, 0.5); this.tone(0.6, 110, 55, 0.3, 'sawtooth'); this.tone(0.6, 166, 83, 0.15, 'square'); }
    else if (id === 'protecto' || id === 'protego') { this.tone(0.6, 520, 780, 0.12, 'sine'); this.tone(0.6, 780, 1170, 0.07, 'sine', 0.04); this.noise(0.3, 2000, 5000, 2, 0.15); }
    else if (id === 'inferno') { this.noise(0.5, 400, 2400, 1.2, 0.5); this.tone(0.35, 180, 90, 0.15, 'sawtooth'); }
    else if (id === 'deadus') { this.noise(0.7, 200, 1600, 4, 0.5); this.tone(0.6, 110, 55, 0.3, 'sawtooth'); this.tone(0.6, 166, 83, 0.15, 'square'); }
    else if (id === 'protego') { this.tone(0.6, 520, 780, 0.12, 'sine'); this.tone(0.6, 780, 1170, 0.07, 'sine', 0.04); this.noise(0.3, 2000, 5000, 2, 0.15); }
    else { this.noise(0.4, 3000, 7000, 3, 0.35); this.tone(0.3, 1400, 2600, 0.08, 'triangle'); this.tone(0.4, 2100, 3200, 0.05, 'sine', 0.05); }
  }
  area(type) {
    if (type === 'firestorm') { this.noise(1.6, 200, 1200, 0.7, 0.7, 'lowpass'); this.noise(1.2, 900, 3000, 1, 0.25); }
    if (type === 'earthquake') { this.noise(1.6, 120, 40, 0.8, 0.9, 'lowpass'); this.tone(1.4, 48, 30, 0.6, 'sawtooth'); }
    if (type === 'thunder') { this.noise(0.15, 6000, 2000, 1, 0.9); this.noise(2.2, 900, 50, 0.7, 0.9, 'lowpass', 0.08); this.tone(1.5, 60, 35, 0.4, 'sine', 0.08); }
  }
  block() { this.tone(0.25, 1200, 600, 0.15, 'triangle'); this.noise(0.25, 4000, 1500, 2, 0.3); }
  roll() { this.noise(0.35, 300, 120, 1, 0.3, 'lowpass'); }
  kill() { this.tone(1.6, 220, 40, 0.5, 'sawtooth'); this.noise(1.4, 1500, 80, 1, 0.7, 'lowpass'); }
  impact(big = false) { this.noise(big ? 1.1 : 0.6, 900, 60, 0.8, big ? 0.9 : 0.6, 'lowpass'); this.tone(big ? 0.8 : 0.4, 120, 35, big ? 0.6 : 0.4, 'sine'); }
  thud() { this.noise(0.4, 600, 80, 1, 0.35, 'lowpass'); }
  clash() { this.noise(1.2, 300, 3000, 2, 0.6); this.tone(1.0, 70, 140, 0.4, 'sawtooth'); }
  push(p) { this.tone(0.07, 300 + p * 500, 260 + p * 480, 0.06, 'square'); }
  beamStart() {
    if (!this.ctx || this.beam) return;
    const t = this.ctx.currentTime;
    const o1 = this.ctx.createOscillator(), o2 = this.ctx.createOscillator();
    o1.type = 'sawtooth'; o2.type = 'sawtooth'; o1.frequency.value = 82; o2.frequency.value = 83.5;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
    const g = this.ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.3);
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.master); o1.start(); o2.start();
    this.beam = { o1, o2, g, f };
  }
  beamSet(tension) { if (this.beam) { this.beam.f.frequency.value = 500 + tension * 1500; this.beam.o1.frequency.value = 80 + tension * 30; } }
  beamStop() {
    if (!this.beam) return; const t = this.ctx.currentTime; const b = this.beam; this.beam = null;
    b.g.gain.cancelScheduledValues(t); b.g.gain.setValueAtTime(b.g.gain.value, t); b.g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    b.o1.stop(t + 0.35); b.o2.stop(t + 0.35);
  }
  fanfare() { [392, 523, 659, 784].forEach((f, i) => this.tone(0.6, f, f, 0.12, 'triangle', i * 0.14)); }
  countdown(last) { this.tone(last ? 0.6 : 0.18, last ? 660 : 440, last ? 660 : 440, 0.15, 'triangle'); }
  startAmbience() {
    // soft wind
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = 0.6;
    const g = this.ctx.createGain(); g.gain.value = 0.05;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.09; const lg = this.ctx.createGain(); lg.gain.value = 220;
    lfo.connect(lg); lg.connect(f.frequency); lfo.start();
    src.connect(f); f.connect(g); g.connect(this.master); src.start();
  }
}
