import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { fabricTexture, noise3, rng, fbm } from './textures.js';

function cloth(base, size = 512, fur = false) {
  const cv = document.createElement('canvas'); cv.width = cv.height = size;
  const c = cv.getContext('2d'); const img = c.createImageData(size, size); const col = new THREE.Color(base);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const k = fur ? 0.8 + fbm(x / 2.5, y / 9, 3) * 0.4 : 0.88 + fbm(x / 40, y / 40, 4) * 0.2 + fbm(x / 3, y / 3, 2) * 0.03;
    const i = (y * size + x) * 4;
    img.data[i] = Math.min(255, col.r * 255 * k); img.data[i + 1] = Math.min(255, col.g * 255 * k); img.data[i + 2] = Math.min(255, col.b * 255 * k); img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2, 2); t.anisotropy = 8;
  return t;
}

// Refined procedural wizards: slimmer human proportions, sculpted head, strand-built hair,
// pleated robes, articulated hands, carved staffs. Node names follow the game's model contract.

export const LOOKS = {
  ember: { robe: 0xa8421c, robe2: 0x5a2410, trim: 0xb07a3c, skin: 0xd59a78, hair: 0x9c5a30, brow: 0x844a28, leather: 0x4a2e1c, wood: 0x3b2516, glow: 0xff7a2a, iris: 0x4a2a12 },
  frost: { robe: 0x2f5c9e, robe2: 0x1a3263, trim: 0xe9eef3, skin: 0xe0b394, hair: 0xd8e6ef, brow: 0xc9d9e4, leather: 0x3a3430, wood: 0x6b665f, glow: 0x6fd6ff, iris: 0x3d6f92 },
};

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Tube along points with radius as function of t (0..1)
function tube(points, rFn, radial = 8, segs = 16, wobble = 0, seed = 0, closed = false) {
  const curve = new THREE.CatmullRomCurve3(points, closed);
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, closed);
  const p = g.attributes.position, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const ring = Math.floor(i / (radial + 1)), t = ring / segs;
    curve.getPointAt(Math.min(t, 1), c);
    v.fromBufferAttribute(p, i).sub(c);
    const n = wobble ? 1 + (noise3(v.x * 40 + seed, t * 9, v.z * 40) - 0.5) * wobble : 1;
    v.multiplyScalar(rFn(t) * n).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}
const taper = (r0, r1, pow = 1) => t => r0 + (r1 - r0) * Math.pow(t, pow);

// Collects geometry per (parent, material) and merges into few meshes
class Kit {
  constructor() { this.bins = new Map(); }
  add(parent, mat, geo, m4) {
    const g = geo.index ? geo : geo; if (m4) g.applyMatrix4(m4);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    const key = parent.uuid + '|' + mat.uuid;
    if (!this.bins.has(key)) this.bins.set(key, { parent, mat, geos: [] });
    this.bins.get(key).geos.push(g.index ? g : g.toNonIndexed());
  }
  build() {
    for (const { parent, mat, geos } of this.bins.values()) {
      const indexed = geos.filter(g => g.index), flat = geos.filter(g => !g.index);
      for (const set of [indexed, flat]) {
        if (!set.length) continue;
        const m = new THREE.Mesh(mergeGeometries(set, false), mat);
        m.castShadow = m.receiveShadow = true;
        parent.add(m);
      }
    }
  }
}
const M = (pos, rot, scl) => {
  const o = new THREE.Object3D();
  if (pos) o.position.copy(pos); if (rot) o.rotation.set(rot[0], rot[1], rot[2]); if (scl) o.scale.set(scl[0], scl[1], scl[2]);
  o.updateMatrix(); return o.matrix;
};

// ---------- sculpted head (center at origin, faces +Z) ----------
function headGeometry(bald) {
  const R = 0.1;
  const g = new THREE.SphereGeometry(R, 128, 96);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ny = y / R, nz = z / R;
    x *= 0.84; y *= 1.13; z *= 0.98;
    if (ny < 0) { const k = Math.pow(-ny, 1.4); x *= 1 - 0.3 * k; if (nz > 0) z *= 1 - 0.06 * k; else z *= 1 - 0.25 * k; }
    if (nz < 0 && ny > -0.2) z *= 1.07;                      // occiput
    if (nz > 0.2) {
      const front = sm(0.2, 0.7, nz);
      for (const s of [-1, 1]) {                             // eye sockets & cheekbones
        z -= 0.011 * front * Math.exp(-(((x - s * 0.031) / 0.019) ** 2) - (((y - 0.012) / 0.014) ** 2));
        z += 0.005 * front * Math.exp(-(((x - s * 0.047) / 0.017) ** 2) - (((y + 0.014) / 0.014) ** 2));
      }
      z += 0.006 * front * Math.exp(-(((y - 0.031) / 0.008) ** 2)) * sm(0.075, 0.02, Math.abs(x));   // brow ridge
      const ridge = Math.exp(-((x / 0.0105) ** 2));
      const along = sm(0.03, -0.022, y) * (y < -0.03 ? Math.exp(-(((y + 0.03) / 0.007) ** 2)) : 1);
      z += 0.021 * front * ridge * along;                    // nose bridge -> tip
      z += 0.007 * front * Math.exp(-((x / 0.016) ** 2) - (((y + 0.027) / 0.009) ** 2));   // tip & wings
      z -= 0.003 * front * Math.exp(-((x / 0.022) ** 2) - (((y + 0.052) / 0.004) ** 2));   // mouth line
      z += 0.004 * front * Math.exp(-((x / 0.02) ** 2) - (((y + 0.082) / 0.012) ** 2));    // chin
    }
    p.setXYZ(i, x, y, z);
  }
  g.computeVertexNormals();
  return g;
}

// point on the head surface at a given height and angle (0 = front), approx
function headPt(y, a, out = 0) {
  const ny = y / 0.113;
  let rx = 0.084 * Math.sqrt(Math.max(0.02, 1 - ny * ny)), rz = 0.098 * Math.sqrt(Math.max(0.02, 1 - ny * ny));
  if (ny < 0) rx *= 1 - 0.3 * Math.pow(-ny, 1.4);
  return V(Math.sin(a) * (rx + out), y, Math.cos(a) * (rz + out));
}

export function buildWizard2(look) {
  const L = LOOKS[look];
  const R = rng(look === 'ember' ? 11 : 23);
  const kit = new Kit();

  const robe = new THREE.MeshPhysicalMaterial({ map: cloth(L.robe), roughness: 0.82, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(L.robe).lerp(new THREE.Color(0xffffff), 0.45), side: THREE.DoubleSide });
  const robe2 = new THREE.MeshPhysicalMaterial({ map: cloth(L.robe2), roughness: 0.88, sheen: 0.8, sheenRoughness: 0.6, sheenColor: new THREE.Color(L.robe2).lerp(new THREE.Color(0xffffff), 0.4), side: THREE.DoubleSide });
  const trim = look === 'ember'
    ? new THREE.MeshStandardMaterial({ color: L.trim, metalness: 0.9, roughness: 0.38 })
    : new THREE.MeshStandardMaterial({ map: cloth(L.trim, 256, true), roughness: 1 });
  const skin = new THREE.MeshStandardMaterial({ color: L.skin, roughness: 0.58 });
  const hair = new THREE.MeshStandardMaterial({ map: cloth(L.hair, 128, true), roughness: 0.75 });
  const brow = new THREE.MeshStandardMaterial({ color: L.brow, roughness: 0.8 });
  const leather = new THREE.MeshStandardMaterial({ color: L.leather, roughness: 0.65 });
  const wood = new THREE.MeshStandardMaterial({ map: cloth(L.wood, 128, true), roughness: 0.75 });
  const metal = new THREE.MeshStandardMaterial({ color: look === 'ember' ? 0xc8a050 : 0xb8c4d0, metalness: 0.95, roughness: 0.3 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf1ece4, roughness: 0.25 });
  const iris = new THREE.MeshStandardMaterial({ color: L.iris, roughness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0a0807, roughness: 0.2 });
  const glow = new THREE.MeshStandardMaterial({ name: 'Glow', color: 0x000000, emissive: L.glow, emissiveIntensity: 4, roughness: 0.2 });
  const crystal = new THREE.MeshStandardMaterial({ name: 'GlowCrystal', color: 0xcdeeff, emissive: L.glow, emissiveIntensity: 1.4, roughness: 0.08, metalness: 0.1, flatShading: true });

  const root = new THREE.Group(); root.name = 'Wizard';
  const body = new THREE.Group(); body.name = 'Body'; root.add(body);

  // ---------- robe ----------
  const prof = [[0.33, 0], [0.325, 0.06], [0.29, 0.34], [0.245, 0.66], [0.205, 0.94], [0.192, 1.02], [0.2, 1.16], [0.205, 1.27], [0.19, 1.37], [0.15, 1.45], [0.085, 1.515], [0.055, 1.545]]
    .map(([r, y]) => new THREE.Vector2(r, y));
  const robeGeo = new THREE.LatheGeometry(prof, 96);
  {
    const p = robeGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.atan2(x, z);
      let r = Math.hypot(x, z);
      const amp = 0.06 * Math.pow(Math.max(0, 1 - y / 1.0), 1.15);
      const fold = Math.pow(0.5 + 0.5 * Math.sin(a * 9 + 0.7 * Math.sin(a * 3 + 1)), 2.2) - 0.3;
      r *= 1 + amp * fold + (noise3(x * 6, y * 3, z * 6) - 0.5) * 0.03;
      if (y > 1.08 && y < 1.4) r *= 1 + 0.07 * Math.max(0, Math.cos(a)) * Math.sin((y - 1.08) / 0.32 * Math.PI);  // chest
      const zs = y > 0.95 ? 0.7 : 0.7 + 0.15 * sm(0.95, 0.4, y);
      if (y < 0.001) y = 0.015 * Math.sin(a * 9) + 0.012;
      p.setXYZ(i, Math.sin(a) * r, y, Math.cos(a) * r * zs);
    }
    robeGeo.computeVertexNormals();
  }
  kit.add(body, robe, robeGeo);
  // front panel showing the under-robe
  const panelProf = prof.filter(v => v.y < 1.05).map(v => new THREE.Vector2(v.x * 1.01 + 0.002, v.y));
  const panel = new THREE.LatheGeometry(panelProf, 12, -0.32, 0.64);
  {
    const p = panel.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const zs = 0.7 + 0.15 * sm(0.95, 0.4, y);
      const a = Math.atan2(x, z), r = Math.hypot(x, z) * (1 + 0.06 * Math.pow(Math.max(0, 1 - y), 1.15) * 0.4);
      p.setXYZ(i, Math.sin(a) * r, Math.max(y, 0.03), Math.cos(a) * r * zs + 0.004);
    }
    panel.computeVertexNormals();
  }
  kit.add(body, robe2, panel);
  for (const s of [-1, 1]) {   // trim edges of the opening + V collar
    const pts = [];
    for (let k = 0; k <= 10; k++) {
      const y = 0.03 + k * 0.1; const r = 0.33 - (0.33 - 0.195) * sm(0, 1.0, y) * 1.0;
      pts.push(V(Math.sin(s * 0.32) * (r + 0.006), y, Math.cos(s * 0.32) * (r + 0.006) * (0.7 + 0.15 * sm(0.95, 0.4, y))));
    }
    kit.add(body, trim, tube(pts, () => 0.008, 6, 20));
    kit.add(body, trim, tube([V(s * 0.07, 1.52, 0.06), V(s * 0.06, 1.38, 0.135), V(s * 0.02, 1.2, 0.15), V(0, 1.06, 0.14)], () => 0.009, 6, 16));
  }
  // shoulders
  const sh = new THREE.CapsuleGeometry(0.068, 0.27, 8, 20);
  kit.add(body, robe, sh, M(V(0, 1.43, -0.005), [0, 0, Math.PI / 2], [1, 1, 0.82]));
  // belt, buckle, strap, pouch
  kit.add(body, leather, new THREE.TorusGeometry(0.197, 0.017, 8, 64), M(V(0, 1.0, 0), [Math.PI / 2, 0, 0], [1, 0.72, 0.6]));
  kit.add(body, metal, new THREE.BoxGeometry(0.06, 0.05, 0.012), M(V(0, 1.0, 0.142)));
  kit.add(body, leather, tube([V(0.015, 0.98, 0.145), V(0.02, 0.88, 0.16), V(0.012, 0.76, 0.18)], taper(0.012, 0.008), 5, 10), M(null, null, [1, 1, 1]));
  kit.add(body, leather, new THREE.CapsuleGeometry(0.035, 0.04, 6, 12), M(V(-0.17, 0.9, 0.08), [0, 0.5, 0.1], [1, 1, 0.55]));
  kit.add(body, metal, new THREE.SphereGeometry(0.008, 8, 6), M(V(-0.155, 0.93, 0.11)));
  // boots peeking from the hem
  for (const s of [-1, 1]) {
    kit.add(body, leather, new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), M(V(s * 0.085, 0.0, 0.2), [0, s * 0.08, 0], [0.055, 0.06, 0.11]));
  }

  // ---------- head ----------
  const head = new THREE.Group(); head.name = 'Head'; head.position.y = 1.655; body.add(head);
  kit.add(body, skin, new THREE.CylinderGeometry(0.042, 0.05, 0.12, 16), M(V(0, 1.57, -0.005)));
  kit.add(head, skin, headGeometry());
  for (const s of [-1, 1]) {
    // ears
    const ear = new THREE.SphereGeometry(0.022, 16, 12);
    const ep = ear.attributes.position;
    for (let i = 0; i < ep.count; i++) { const x = ep.getX(i); if (x * s < 0) ep.setX(i, x * 0.3); }
    ear.computeVertexNormals();
    kit.add(head, skin, ear, M(V(s * 0.08, 0.0, -0.008), [0, s * 0.35, 0], [0.45, 1.05, 0.7]));
    // eyes: ball, iris, pupil, lids
    const ec = V(s * 0.031, 0.011, 0.0715);
    kit.add(head, white, new THREE.SphereGeometry(0.0115, 16, 12), M(ec));
    kit.add(head, iris, new THREE.CircleGeometry(0.0074, 18), M(V(ec.x, ec.y - 0.001, ec.z + 0.0119)));
    kit.add(head, dark, new THREE.CircleGeometry(0.0032, 12), M(V(ec.x, ec.y - 0.001, ec.z + 0.0121)));
    kit.add(head, skin, new THREE.SphereGeometry(0.0123, 20, 8, 0, Math.PI * 2, 0, Math.PI * 0.46), M(ec, [0.12, 0, 0]));
    kit.add(head, skin, new THREE.SphereGeometry(0.0123, 16, 6, 0, Math.PI * 2, Math.PI * 0.78, Math.PI * 0.22), M(ec, [-0.2, 0, 0]));
    // eyebrows: a tapered mass plus loose hairs
    const bpts = [V(s * 0.011, 0.03, 0.1), V(s * 0.03, 0.036, 0.096), V(s * 0.048, 0.033, 0.086), V(s * 0.062, 0.025, 0.07)];
    kit.add(head, brow, tube(bpts, t => 0.0062 * (1 - t * 0.5) * (look === 'ember' ? 1.2 : 1), 8, 16, 0.3, s * 5));
    for (let k = 0; k < 16; k++) {
      const u = R(), p0 = new THREE.CatmullRomCurve3(bpts).getPointAt(u).add(V(0, (R() - 0.5) * 0.004, 0.002));
      const len = (look === 'ember' ? 0.012 : 0.02) * (0.6 + R() * 0.8);
      kit.add(head, brow, tube([p0, p0.clone().add(V(s * len * 0.7, len * (0.25 + (R() - 0.5) * 0.5), 0.003)), p0.clone().add(V(s * len * 1.2, len * (look === 'ember' ? 0.3 : -0.25), 0.001))], taper(0.0022, 0.0006), 5, 4));
    }
  }

  // hair & beard (strands)
  const strand = (pts, r0, r1, mat = hair, seg = 10) => kit.add(head, mat, tube(pts, taper(r0, r1, 0.9), 5, seg, 0.15, R() * 9));
  // mustache
  for (const s of [-1, 1]) for (let k = 0; k < 7; k++) {
    const o = k * 0.003;
    strand([V(s * 0.004, -0.04 - o * 0.3, 0.094), V(s * 0.022, -0.046 - o, 0.09), V(s * 0.038, -0.062 - o, 0.075), V(s * (0.045 + (look === 'ember' ? 0.015 : 0)), -0.085 - o * 2, 0.06)], 0.0055, 0.0012, hair, 8);
  }
  if (look === 'ember') {
    // short beard around the jaw
    const mass = new THREE.SphereGeometry(0.1, 40, 24, 0, Math.PI * 2, Math.PI * 0.6, Math.PI * 0.33);
    { const mp = mass.attributes.position; for (let i = 0; i < mp.count; i++) { const x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i); const n = noise3(x * 60, y * 60, z * 60) - 0.5; mp.setXYZ(i, x * 0.86 * (1 + n * 0.08), y * 1.05 - 0.004, z * (z > 0 ? 1.03 : 0.85) * (1 + n * 0.08)); } mass.computeVertexNormals(); }
    kit.add(head, hair, mass);
    for (let k = 0; k < 160; k++) {
      const a = (R() - 0.5) * 2.8, y = -0.02 - R() * 0.08;
      const r0 = headPt(y, a, -0.002);
      const dir = V(Math.sin(a) * 0.35, -1, Math.cos(a) * 0.45 + 0.25).normalize();
      const len = 0.025 + R() * 0.035;
      strand([r0, r0.clone().addScaledVector(dir, len * 0.5).add(V(0, 0, 0.006)), r0.clone().addScaledVector(dir, len)], 0.0042, 0.001, hair, 5);
    }
    // two braids (three twisted strands each) with bronze rings
    for (const s of [-1, 1]) {
      const c0 = V(s * 0.022, -0.1, 0.072), c1 = V(s * 0.03, -0.42, 0.11);
      for (let j = 0; j < 3; j++) {
        const pts = [];
        for (let k = 0; k <= 24; k++) {
          const u = k / 24, c = c0.clone().lerp(c1, u); c.z += Math.sin(u * Math.PI) * 0.03;
          const ph = u * Math.PI * 2 * 4.5 + j * Math.PI * 2 / 3, rr = 0.011 * (1 - u * 0.4);
          pts.push(c.add(V(Math.cos(ph) * rr, 0, Math.sin(ph) * rr)));
        }
        kit.add(head, hair, tube(pts, taper(0.0095, 0.006), 6, 60));
      }
      kit.add(head, trim, new THREE.TorusGeometry(0.012, 0.005, 8, 18), M(c1.clone().add(V(0, 0.01, 0)), [Math.PI / 2, 0, 0]));
      strand([c1.clone().add(V(0, -0.005, 0)), c1.clone().add(V(s * 0.006, -0.04, 0.004))], 0.008, 0.002, hair, 5);
    }
    // fringe of hair around the back of a bald crown
    for (let k = 0; k < 150; k++) {
      const a = Math.PI * (0.45 + R() * 1.1) * (R() < 0.5 ? 1 : -1), y = -0.005 + R() * 0.04;
      const r0 = headPt(y, a, -0.003);
      const out = V(Math.sin(a), 0, Math.cos(a));
      strand([r0, r0.clone().addScaledVector(out, 0.01).add(V(0, -0.02, 0)), r0.clone().addScaledVector(out, 0.006).add(V(0, -0.045 - R() * 0.025, 0))], 0.0045, 0.001, hair, 5);
    }
    // bronze circlet with ember gem
    kit.add(head, trim, new THREE.TorusGeometry(1, 0.06, 8, 64), M(V(0, 0.05, -0.004), [Math.PI / 2 - 0.12, 0, 0], [0.086, 0.1, 0.086]));
    kit.add(head, glow, new THREE.OctahedronGeometry(0.012), M(V(0, 0.066, 0.094), [0, 0, 0], [1, 1.4, 0.6]));
  } else {
    // full long beard: a shaped mass under many strands
    const bm = new THREE.SphereGeometry(0.1, 40, 30, 0, Math.PI * 2, Math.PI * 0.6, Math.PI * 0.4);
    { const mp = bm.attributes.position; for (let i = 0; i < mp.count; i++) { let x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i); const k2 = -y / 0.1; x *= 0.86 * (1 - 0.35 * k2); y = y * 2.6 - 0.01; z = (z > 0 ? z * (1 + 0.25 * k2) + 0.012 * k2 : z * 0.6) ; const n = noise3(x * 50, y * 20, z * 50) - 0.5; mp.setXYZ(i, x * (1 + n * 0.1), y, z * (1 + n * 0.1)); } bm.computeVertexNormals(); }
    kit.add(head, hair, bm);
    for (let k = 0; k < 180; k++) {
      const a = (R() - 0.5) * 2.9, y = -0.015 - R() * 0.08;
      const r0 = headPt(y, a, -0.004);
      const side = Math.sin(a);
      const L2 = 0.16 + (1 - Math.abs(side)) * 0.2 + R() * 0.06;
      const mid = r0.clone().add(V(side * 0.03, -L2 * 0.4, 0.035 + 0.02 * Math.cos(a)));
      const end = V(side * 0.06 + (R() - 0.5) * 0.03, r0.y - L2, 0.1 + R() * 0.03);
      strand([r0, mid, end], 0.0045 + R() * 0.004, 0.001, hair, 10);
    }
  }

  // hood (frost)
  if (look === 'frost') {
    const hg = new THREE.SphereGeometry(0.135, 48, 32, Math.PI / 2 + 0.62, Math.PI * 2 - 1.24, 0, Math.PI * 0.8);
    const p = hg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      x *= 0.9; y *= 1.08;
      if (z < 0 && y > 0) { z -= 0.07 * (y / 0.14) * (-z / 0.135); y -= 0.03 * (-z / 0.135) * (y / 0.14); }
      if (y < -0.03) { const k = (-0.03 - y) / 0.08; x *= 1 + k * 0.6; z = z * (1 + k * 0.5) - k * 0.01; }
      const n = noise3(x * 30, y * 30, z * 30) - 0.5;
      p.setXYZ(i, x * (1 + n * 0.05), y + 0.008, z * (1 + n * 0.05) + 0.004);
    }
    hg.computeVertexNormals();
    kit.add(head, robe2, hg);
    // fur trim around the opening
    const ring = [];
    for (let k = 0; k <= 40; k++) { const u = k / 40, a = -Math.PI * 0.95 + u * Math.PI * 1.9; ring.push(V(Math.sin(a) * 0.105, Math.cos(a) * 0.14 - 0.01, 0.07 + Math.cos(a) * 0.015)); }
    kit.add(head, trim, tube(ring, () => 0.011, 8, 60, 0.6, 7));
    const cone = new THREE.ConeGeometry(0.007, 0.014, 5);
    for (let k = 0; k < 260; k++) {
      const q = ring[Math.floor(R() * ring.length)].clone().add(V((R() - 0.5) * 0.012, (R() - 0.5) * 0.012, (R() - 0.5) * 0.01));
      const out = V(q.x, q.y + 0.01, 0.05).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), out.add(V((R() - 0.5) * 0.6, (R() - 0.5) * 0.6, 0.4)).normalize());
      const m = new THREE.Matrix4().compose(q, quat, V(1, 0.8 + R() * 0.6, 1));
      kit.add(head, trim, cone.clone(), m);
    }
    // fur mantle round the shoulders
    // fur mantle draped over the shoulders, with a tufted hem
    const fProf = [[0.06, 1.56], [0.12, 1.53], [0.2, 1.47], [0.26, 1.39], [0.29, 1.31], [0.295, 1.27]].reverse().map(([r, y]) => new THREE.Vector2(r, y));
    const fur = new THREE.LatheGeometry(fProf, 72);
    { const fp = fur.attributes.position;
      for (let i = 0; i < fp.count; i++) { let x = fp.getX(i), y = fp.getY(i), z = fp.getZ(i); const a = Math.atan2(x, z);
        const n = noise3(x * 30, y * 30, z * 30) - 0.5; if (y < 1.3) y -= 0.035 * Math.pow(Math.abs(Math.sin(a * 10)), 2) + n * 0.02;
        fp.setXYZ(i, x * (1 + n * 0.1), y, z * 0.8 * (1 + n * 0.1)); }
      fur.computeVertexNormals(); }
    kit.add(body, trim, fur);
    for (let k = 0; k < 420; k++) {
      const a = R() * Math.PI * 2, u = R();
      const y = 1.29 + u * 0.25, rr = 0.295 - u * 0.2;
      const q = V(Math.sin(a) * rr, y, Math.cos(a) * rr * 0.8);
      const out = V(Math.sin(a), 0.6 + u, Math.cos(a) * 0.8).normalize().add(V((R() - 0.5) * 0.5, (R() - 0.5) * 0.5, (R() - 0.5) * 0.5)).normalize();
      const quat = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), out);
      kit.add(body, trim, new THREE.ConeGeometry(0.01, 0.018 + R() * 0.014, 5), new THREE.Matrix4().compose(q, quat, V(1, 1, 1)));
    }
    // long back cape with folds
    const capeProf = [[0.15, 1.46], [0.24, 1.32], [0.27, 0.9], [0.31, 0.4], [0.35, 0.05]].map(([r, y]) => new THREE.Vector2(r, y));
    const cape = new THREE.LatheGeometry(capeProf, 48, Math.PI / 2 + 0.25, Math.PI - 0.5);
    {
      const cp = cape.attributes.position;
      for (let i = 0; i < cp.count; i++) {
        const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i), a = Math.atan2(x, z);
        const f = 1 + 0.05 * Math.sin(a * 11) * sm(1.3, 0.3, y);
        cp.setXYZ(i, x * f, y, z * f * 0.85 - 0.02);
      }
      cape.computeVertexNormals();
    }
    kit.add(body, robe2, cape);
    kit.add(body, crystal, new THREE.OctahedronGeometry(0.02), M(V(0, 1.27, 0.168), [0, 0, 0], [0.8, 1.7, 0.6]));
    kit.add(body, metal, new THREE.TorusGeometry(0.016, 0.003, 6, 16), M(V(0, 1.3, 0.165)));
  } else {
    // ember: short mantle + layered bronze pauldrons + chest clasp
    const mProf = [[0.06, 1.545], [0.15, 1.49], [0.25, 1.4], [0.285, 1.3], [0.29, 1.24]].reverse().map(([r, y]) => new THREE.Vector2(r, y));
    const mant = new THREE.LatheGeometry(mProf, 64);
    {
      const mp = mant.attributes.position;
      for (let i = 0; i < mp.count; i++) {
        const x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i), a = Math.atan2(x, z);
        const yy = y < 1.25 ? y - 0.04 * Math.pow(Math.abs(Math.sin(a * 6)), 3) : y;
        mp.setXYZ(i, x, yy, z * 0.8);
      }
      mant.computeVertexNormals();
    }
    kit.add(body, robe2, mant);
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
      const shell = new THREE.SphereGeometry(0.075 - k * 0.006, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.4);
      kit.add(body, trim, shell, M(V(s * (0.21 + k * 0.014), 1.44 - k * 0.04, 0), [0, 0, -s * (0.45 + k * 0.28)], [1, 0.42, 0.9]));
      kit.add(body, metal, new THREE.SphereGeometry(0.005, 8, 6), M(V(s * (0.245 + k * 0.022), 1.43 - k * 0.045, 0.05)));
    }
    kit.add(body, trim, new THREE.CylinderGeometry(0.03, 0.03, 0.01, 24), M(V(0, 1.37, 0.155), [Math.PI / 2 - 0.25, 0, 0]));
    kit.add(body, glow, new THREE.SphereGeometry(0.01, 10, 8), M(V(0, 1.372, 0.162)));
  }

  // ---------- arms & hands ----------
  function arm(side, holdsStaff) {
    const g = new THREE.Group(); g.position.set(side * 0.215, 1.43, -0.005); g.rotation.z = side * 0.08; body.add(g);
    const slv = tube([V(0, 0.02, 0), V(side * 0.01, -0.2, 0.005), V(side * 0.012, -0.4, 0.02), V(side * 0.008, -0.53, 0.03)], t => 0.058 + Math.pow(t, 1.6) * 0.06, 14, 20, 0.25, side * 3);
    kit.add(g, look === 'frost' ? robe2 : robe, slv);
    kit.add(g, trim, new THREE.TorusGeometry(0.118, 0.01, 6, 28), M(V(side * 0.008, -0.53, 0.03), [Math.PI / 2 + 0.1, 0, 0], [1, 1, 1]));
    kit.add(g, skin, new THREE.CylinderGeometry(0.024, 0.028, 0.1, 10), M(V(side * 0.006, -0.52, 0.03)));
    const hand = new THREE.Group(); hand.position.set(side * 0.006, -0.6, 0.035); g.add(hand);
    kit.add(hand, skin, new THREE.CapsuleGeometry(0.026, 0.035, 6, 12), M(V(0, 0.01, 0), [0, 0, 0], [1, 1, 0.55]));
    if (holdsStaff) {
      for (let f = 0; f < 4; f++) kit.add(hand, skin, new THREE.TorusGeometry(0.03, 0.009, 6, 12, Math.PI * 1.25), M(V(0, -0.006 - f * 0.017, 0.018), [Math.PI / 2, 0, Math.PI * (side > 0 ? 0.62 : -0.38)]));
      kit.add(hand, skin, new THREE.CapsuleGeometry(0.008, 0.03, 4, 8), M(V(side * -0.018, 0.012, 0.03), [0.4, 0, side * 0.6]));
    } else {
      for (let f = 0; f < 4; f++) {
        const x = (f - 1.5) * 0.013;
        kit.add(hand, skin, tube([V(x, -0.02, 0.004), V(x, -0.045, 0.01), V(x, -0.062, 0.018)], taper(0.0075, 0.006), 6, 6));
      }
      kit.add(hand, skin, new THREE.CapsuleGeometry(0.008, 0.025, 4, 8), M(V(side * -0.024, -0.005, 0.018), [0.5, 0, side * -0.6]));
    }
    return { g, hand };
  }
  const armL = arm(1, false), armR = arm(-1, true);
  armL.g.name = 'ArmL'; armR.g.name = 'ArmR';

  // ---------- staff ----------
  const staff = new THREE.Group(); staff.name = 'Staff'; staff.position.set(armR.hand.position.x, armR.hand.position.y - 0.02, armR.hand.position.z + 0.018); armR.g.add(staff);
  const sp = [];
  for (let k = 0; k <= 10; k++) { const t = k / 10; sp.push(V(Math.sin(t * 7 + 1) * 0.012, -0.83 + t * 1.86, Math.cos(t * 5) * 0.012)); }
  kit.add(staff, wood, tube(sp, t => 0.019 + t * 0.008 + 0.006 * Math.exp(-(((t - 0.3) / 0.03) ** 2)) + 0.005 * Math.exp(-(((t - 0.72) / 0.03) ** 2)), 10, 60, 0.35, 4));
  // leather grip wrap & metal ferrule
  const wrap = [];
  for (let k = 0; k <= 60; k++) { const u = k / 60, a = u * Math.PI * 2 * 7; wrap.push(V(Math.cos(a) * 0.026, -0.09 + u * 0.18, Math.sin(a) * 0.026)); }
  kit.add(staff, leather, tube(wrap, () => 0.0045, 5, 140));
  kit.add(staff, metal, new THREE.CylinderGeometry(0.022, 0.016, 0.06, 12), M(V(0.008, -0.8, 0.012)));
  const top = sp[10];
  const tip = new THREE.Object3D(); tip.name = 'StaffTip'; staff.add(tip);
  if (look === 'ember') {
    const antler = new THREE.MeshStandardMaterial({ color: 0xd9c9a8, roughness: 0.55 });
    for (const s of [-1, 1]) {
      const b0 = top.clone().add(V(0, -0.02, 0));
      const beam = [b0, b0.clone().add(V(s * 0.05, 0.06, 0.01)), b0.clone().add(V(s * 0.095, 0.15, 0)), b0.clone().add(V(s * 0.08, 0.25, -0.01))];
      kit.add(staff, antler, tube(beam, taper(0.013, 0.004), 7, 24));
      for (const [u, dx, dy, dz] of [[0.35, 0.05, 0.05, 0.03], [0.6, 0.06, 0.07, -0.03], [0.8, -0.03, 0.07, 0.02]]) {
        const c = new THREE.CatmullRomCurve3(beam).getPointAt(u);
        kit.add(staff, antler, tube([c, c.clone().add(V(s * dx * 0.5, dy * 0.6, dz * 0.5)), c.clone().add(V(s * dx, dy, dz))], taper(0.0075, 0.002), 6, 8));
      }
    }
    kit.add(staff, glow, new THREE.IcosahedronGeometry(0.045, 3), M(top.clone().add(V(0, 0.09, 0))));
    kit.add(staff, metal, new THREE.TorusGeometry(0.03, 0.005, 6, 20), M(top.clone().add(V(0, -0.005, 0)), [Math.PI / 2, 0, 0]));
    tip.position.copy(top).add(V(0, 0.09, 0));
  } else {
    // claw of three prongs holding a cluster of hexagonal crystals
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2;
      kit.add(staff, metal, tube([top.clone(), top.clone().add(V(Math.cos(a) * 0.035, 0.04, Math.sin(a) * 0.035)), top.clone().add(V(Math.cos(a) * 0.03, 0.09, Math.sin(a) * 0.03)), top.clone().add(V(Math.cos(a) * 0.015, 0.11, Math.sin(a) * 0.015))], taper(0.006, 0.002), 5, 12));
    }
    const hex = (h, r) => {
      const a = new THREE.CylinderGeometry(r, r, h, 6, 1, true); a.translate(0, h / 2, 0);
      const b = new THREE.ConeGeometry(r, r * 1.8, 6, 1, true); b.translate(0, h + r * 0.9, 0);
      const c = new THREE.CircleGeometry(r, 6); c.rotateX(Math.PI / 2);
      return mergeGeometries([a, b, c].map(g => g.toNonIndexed()), false);
    };
    const base = top.clone().add(V(0, 0.03, 0));
    [[0.14, 0.02, 0, 0], [0.09, 0.013, 0.45, 0.4], [0.08, 0.012, -0.4, 0.3], [0.07, 0.011, 0.2, -0.5], [0.06, 0.01, -0.3, -0.45]].forEach(([h, r, rx, rz]) => {
      kit.add(staff, crystal, hex(h, r), M(base, [rx, R() * 3, rz]));
    });
    kit.add(staff, glow, new THREE.IcosahedronGeometry(0.018, 1), M(base.clone().add(V(0, 0.04, 0))));
    tip.position.copy(base).add(V(0, 0.1, 0));
  }

  kit.build();
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { root, body, head, armL: { sh: armL.g }, armR: { sh: armR.g }, staff, tip, glowMat: glow };
}
