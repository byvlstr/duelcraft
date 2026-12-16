import * as THREE from 'three';

// Big impact visuals for area spells: firestorm, earthquake, thunder. Purely visual for now.
const V = (x, y, z) => new THREE.Vector3(x, y, z);

function decalTexture(kind) {
  const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
  const c = cv.getContext('2d');
  if (kind === 'blood') {
    // an irregular dark-red pool with satellite drops and a few short splash streaks
    const blob = (x, y, r, col) => { c.fillStyle = col; c.beginPath(); for (let i = 0; i <= 24; i++) { const a = i / 24 * Math.PI * 2, rr = r * (0.75 + Math.random() * 0.4); c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } c.fill(); };
    for (let k = 0; k < 9; k++) blob(S / 2 + (Math.random() - 0.5) * S * 0.26, S / 2 + (Math.random() - 0.5) * S * 0.26, S * (0.11 + Math.random() * 0.1), 'rgba(128,8,14,0.95)');
    blob(S / 2, S / 2, S * 0.15, 'rgba(96,4,9,0.97)');
    for (let k = 0; k < 30; k++) { const a = Math.random() * 6.28, d = S * (0.2 + Math.random() * 0.26); blob(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, 3 + Math.random() * 7, 'rgba(120,7,12,0.92)'); }
    c.strokeStyle = 'rgba(115,6,11,0.9)'; c.lineCap = 'round';
    for (let k = 0; k < 6; k++) { const a = Math.random() * 6.28, d0 = S * 0.14, d1 = S * (0.3 + Math.random() * 0.14); c.lineWidth = 3 + Math.random() * 4; c.beginPath(); c.moveTo(S / 2 + Math.cos(a) * d0, S / 2 + Math.sin(a) * d0); c.lineTo(S / 2 + Math.cos(a) * d1, S / 2 + Math.sin(a) * d1); c.stroke(); }
  } else if (kind === 'scorch') {
    const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, 'rgba(10,6,4,0.95)'); g.addColorStop(0.55, 'rgba(25,12,6,0.7)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, S, S);
    c.fillStyle = 'rgba(0,0,0,0.5)';
    for (let k = 0; k < 40; k++) { const a = Math.random() * 6.28, r = S * (0.2 + Math.random() * 0.25); c.beginPath(); c.arc(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r, 3 + Math.random() * 8, 0, 7); c.fill(); }
  } else {
    c.strokeStyle = 'rgba(15,12,10,0.95)'; c.lineCap = 'round';
    for (let k = 0; k < 9; k++) {
      let a = (k / 9) * Math.PI * 2 + Math.random() * 0.4, x = S / 2, y = S / 2, w = 7;
      c.beginPath(); c.moveTo(x, y);
      for (let j = 0; j < 9; j++) {
        a += (Math.random() - 0.5) * 0.8; x += Math.cos(a) * S * 0.055; y += Math.sin(a) * S * 0.055;
        c.lineWidth = w; c.lineTo(x, y); c.stroke(); c.beginPath(); c.moveTo(x, y); w *= 0.82;
        if (Math.random() < 0.25) { const b = a + (Math.random() - 0.5) * 2; c.lineWidth = w * 0.6; c.lineTo(x + Math.cos(b) * 18, y + Math.sin(b) * 18); c.stroke(); c.beginPath(); c.moveTo(x, y); }
      }
    }
    const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S * 0.18);
    g.addColorStop(0, 'rgba(20,16,12,0.8)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, S, S);
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class AreaFX {
  constructor(scene, particles, smoke) {
    this.scene = scene; this.particles = particles; this.smoke = smoke || particles; this.items = [];
    this.tex = { scorch: decalTexture('scorch'), cracks: decalTexture('cracks'), blood: decalTexture('blood') };
    this.lights = [0, 1].map(() => { const L = new THREE.PointLight(0xffffff, 0, 18, 1.4); scene.add(L); return L; });
    this.rockGeo = new THREE.DodecahedronGeometry(0.12, 0);
    this.rockMat = new THREE.MeshStandardMaterial({ color: 0x77716a, roughness: 0.95 });
    this.boltMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.95, 0.6).multiplyScalar(6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    this.boltGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.8, 0.2).multiplyScalar(2), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
    this.ringMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uA: { value: 1 }, uColor: { value: new THREE.Color(0x8a837a) } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec2 vUv; uniform float uA; uniform vec3 uColor; void main(){ float e = smoothstep(0.0, 0.5, vUv.y) * smoothstep(1.0, 0.5, vUv.y); gl_FragColor = vec4(uColor, e * uA * 0.75); }',
    });
    this.onShake = null;   // (pos, strength) => void
    this.onSound = null;   // (type) => void
  }
  light(color, pos, intensity) {
    const L = this.lights.reduce((a, b) => (a.intensity <= b.intensity ? a : b));
    L.color.set(color); L.position.copy(pos); L.intensity = intensity;
    return L;
  }
  decal(kind, x, z, size, life) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: this.tex[kind], transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, opacity: 0.95 }));
    m.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28); m.position.set(x, 0.015, z);
    this.scene.add(m);
    this.items.push({ t: 0, life, update: (it) => { m.material.opacity = 0.95 * Math.min(1, (it.life - it.t) / 1.2); }, dispose: () => { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); } });
  }
  // a wizard struck by a bleeding spell: blood spreads on the ground at their feet, drops fall, it fades after a while
  blood(pos) {
    const size = 1.5 + Math.random() * 0.3;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: this.tex.blood, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, opacity: 0.95 }));
    m.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28); m.position.set(pos.x, 0.017, pos.z); m.scale.setScalar(0.3);
    this.scene.add(m);
    this.items.push({ t: 0, life: 6, update: (it) => { m.scale.setScalar(0.3 + 0.7 * Math.min(1, it.t / 0.4)); m.material.opacity = 0.95 * Math.min(1, (it.life - it.t) / 1.5); }, dispose: () => { this.scene.remove(m); m.geometry.dispose(); m.material.dispose(); } });
    for (let k = 0; k < 24; k++) {
      const a = Math.random() * 6.28, s2 = 0.6 + Math.random() * 1.6;
      this.particles.emit(V(pos.x, 0.9 + Math.random() * 0.6, pos.z), V(Math.cos(a) * s2, 0.5 + Math.random() * 1.5, Math.sin(a) * s2), new THREE.Color(0.32, 0.01, 0.02), 0.05 + Math.random() * 0.05, 0.55, 1, -9);
    }
  }
  trigger(type, pos, color) {
    const P = this.particles, D = this.smoke, col = new THREE.Color(color);
    const ground = V(pos.x, 0, pos.z);
    if (type === 'firestorm') {
      const L = this.light(0xff5a18, ground.clone().setY(1.2), 30);
      this.decal('scorch', pos.x, pos.z, 3.2, 5);
      this.onSound && this.onSound('firestorm');
      const flame = [new THREE.Color(1, 0.25, 0.04), new THREE.Color(1, 0.55, 0.1), new THREE.Color(1, 0.85, 0.4)];
      this.items.push({ t: 0, life: 1.7, update: (it, dt) => {
        const k = 1 - it.t / it.life;
        L.intensity = 30 * k * (0.75 + Math.random() * 0.5);
        const n = Math.round(18 * k + 4);
        for (let i = 0; i < n; i++) {
          const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * 1.4 * (0.6 + 0.4 * (1 - k));
          const p = V(ground.x + Math.cos(a) * r, 0.05 + Math.random() * 0.3, ground.z + Math.sin(a) * r);
          const swirl = V(-Math.sin(a), 0, Math.cos(a)).multiplyScalar(2.5 + Math.random() * 2);
          const v = swirl.add(V(-Math.cos(a) * 0.8, 2.5 + Math.random() * 4.5, -Math.sin(a) * 0.8));
          P.emit(p, v, flame[(Math.random() * 3) | 0].clone().multiplyScalar(0.35 + Math.random() * 0.35), 0.45 + Math.random() * 0.55, 0.5 + Math.random() * 0.6, 0.55, 1.5);
        }
        for (let s = 0; s < 2; s++) D.emit(ground.clone().add(V((Math.random() - 0.5) * 2, 0.4 + Math.random(), (Math.random() - 0.5) * 2)), V((Math.random() - 0.5), 2 + Math.random() * 2, (Math.random() - 0.5)), new THREE.Color(0.12, 0.1, 0.09), 1.4 + Math.random(), 1.6, 0.6, 0.4);
      }, dispose: () => { L.intensity = 0; } });
    } else if (type === 'earthquake') {
      this.decal('cracks', pos.x, pos.z, 4.2, 6);
      this.onShake && this.onShake(ground, 1.3);
      this.onSound && this.onSound('earthquake');
      const L = this.light(0xd8cfc0, ground.clone().setY(0.6), 6);
      const rings = [0, 0.18].map(delay => {
        const m = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 64, 1), this.ringMat.clone());
        m.rotation.x = -Math.PI / 2; m.position.set(ground.x, 0.08, ground.z); m.scale.setScalar(0.1);
        this.scene.add(m); return { m, delay };
      });
      const rocks = [];
      for (let i = 0; i < 14; i++) {
        const m = new THREE.Mesh(this.rockGeo, this.rockMat); m.castShadow = true;
        const a = Math.random() * 6.28, sp = 2 + Math.random() * 4;
        m.position.set(ground.x + Math.cos(a) * 0.4, 0.1, ground.z + Math.sin(a) * 0.4);
        m.scale.setScalar(0.5 + Math.random() * 1.4);
        this.scene.add(m);
        rocks.push({ m, v: V(Math.cos(a) * sp, 4 + Math.random() * 5, Math.sin(a) * sp), w: V(Math.random() * 9, Math.random() * 9, Math.random() * 9) });
      }
      const dust = new THREE.Color(0.55, 0.5, 0.44);
      for (let i = 0; i < 80; i++) { const a = Math.random() * 6.28, s = 2 + Math.random() * 5; D.emit(ground.clone().add(V(0, 0.15, 0)), V(Math.cos(a) * s, 0.6 + Math.random() * 1.8, Math.sin(a) * s), dust.clone().multiplyScalar(0.8 + Math.random() * 0.4), 1.0 + Math.random() * 0.9, 1.2 + Math.random() * 0.8, 0.3, -0.3); }
      this.items.push({ t: 0, life: 1.8, update: (it, dt) => {
        L.intensity = 6 * Math.max(0, 1 - it.t * 3);
        for (const r of rings) {
          const tt = Math.max(0, it.t - r.delay), k = Math.min(1, tt / 0.7);
          r.m.scale.setScalar(0.1 + k * 4.5); r.m.material.uniforms.uA.value = (1 - k) * (tt > 0 ? 1 : 0);
        }
        for (const r of rocks) {
          r.v.y -= 18 * dt; r.m.position.addScaledVector(r.v, dt);
          if (r.m.position.y < 0.06) { r.m.position.y = 0.06; r.v.multiplyScalar(0.35); r.v.y = Math.abs(r.v.y) * 0.4; }
          r.m.rotation.x += r.w.x * dt; r.m.rotation.y += r.w.y * dt;
          if (it.t > 1.3) r.m.scale.multiplyScalar(0.9);
        }
      }, dispose: () => { L.intensity = 0; for (const r of rings) { this.scene.remove(r.m); r.m.material.dispose(); } for (const r of rocks) this.scene.remove(r.m); } });
    } else if (type === 'thunder') {
      this.decal('scorch', pos.x, pos.z, 1.8, 4);
      this.onShake && this.onShake(ground, 0.7);
      this.onSound && this.onSound('thunder');
      const L = this.light(0xfff0a0, ground.clone().setY(3), 140);
      const group = new THREE.Group(); this.scene.add(group);
      const bolt = (from, to, segs, width, mat) => {
        let prev = from.clone();
        const pts = [prev];
        for (let i = 1; i <= segs; i++) {
          const t = i / segs, p = from.clone().lerp(to, t);
          if (i < segs) p.add(V((Math.random() - 0.5) * 1.1 * (1 - t * 0.6), 0, (Math.random() - 0.5) * 1.1 * (1 - t * 0.6)));
          pts.push(p);
        }
        for (let i = 0; i < pts.length - 1; i++) {
          const a = pts[i], b = pts[i + 1], L2 = a.distanceTo(b);
          const g = new THREE.CylinderGeometry(width, width, L2, 5, 1, true); g.translate(0, L2 / 2, 0);
          const m = new THREE.Mesh(g, mat);
          m.position.copy(a); m.quaternion.setFromUnitVectors(V(0, 1, 0), b.clone().sub(a).normalize());
          group.add(m);
        }
        return pts;
      };
      const build = () => {
        group.children.forEach(c => c.geometry.dispose()); group.clear();
        const top = ground.clone().add(V((Math.random() - 0.5) * 3, 26, (Math.random() - 0.5) * 3));
        const pts = bolt(top, ground.clone().setY(0.05), 22, 0.045, this.boltMat);
        bolt(top, ground.clone().setY(0.05), 22, 0.16, this.boltGlowMat);
        for (let k = 0; k < 3; k++) { const s = pts[4 + ((Math.random() * 12) | 0)]; bolt(s, s.clone().add(V((Math.random() - 0.5) * 5, -3 - Math.random() * 4, (Math.random() - 0.5) * 5)), 7, 0.025, this.boltMat); }
      };
      build();
      const spark = new THREE.Color(1, 0.9, 0.35);
      for (let i = 0; i < 70; i++) { const a = Math.random() * 6.28, s = 3 + Math.random() * 7; P.emit(ground.clone().add(V(0, 0.15, 0)), V(Math.cos(a) * s, 2 + Math.random() * 5, Math.sin(a) * s), spark.clone().multiplyScalar(1.5 + Math.random()), 0.18 + Math.random() * 0.2, 0.5 + Math.random() * 0.4, 0.4, -9); }
      this.items.push({ t: 0, life: 0.55, flick: 0, update: (it, dt) => {
        it.flick += dt;
        if (it.flick > 0.09) { it.flick = 0; group.visible = !group.visible || Math.random() < 0.5; if (group.visible && Math.random() < 0.6) build(); }
        L.intensity = group.visible ? 140 * (1 - it.t / it.life) : 20;
      }, dispose: () => { L.intensity = 0; group.children.forEach(c => c.geometry.dispose()); this.scene.remove(group); } });
    }
  }
  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i]; it.t += dt;
      if (it.t >= it.life) { it.dispose(); this.items.splice(i, 1); continue; }
      it.update(it, dt);
    }
  }
  clear() { for (const it of this.items) it.dispose(); this.items.length = 0; }
}
