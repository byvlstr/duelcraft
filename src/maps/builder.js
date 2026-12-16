// Generic Duelcraft map builder: turns a map file (maps/<id>.json) into a ready-to-add THREE.Group,
// with its lights, colliders, spawn points and a per-frame update. Loaded on demand (see registry.js).
//
// Contract returned by buildMap(def, { renderer, quality }):
//   group            THREE.Group to add to the scene (sky, lights, geometry, effects)
//   apply(scene)     sets scene.environment, fog and tone-mapping exposure for this map
//   colliders        { circles:[{x,z,r,move,spells}], boxes:[{x,z,hx,hz,ang,move,spells}] }
//   collide(p, r)    pushes a {x,z} position out of every movement collider and keeps it inside bounds
//   groundY(x, z)    floor height (terraces, steps)
//   spawns, bounds, cameraBounds, name, id
//   update(dt, time)  animated parts (water, particles, lights)
//   perView(camera)   per-camera tweaks before a view renders (fading roofs)
//   far, bloom        camera far plane and bloom settings wanted by the map
//   setQuality(hq)   shadow map size
//   dispose()
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { stoneTexture, slateTexture, pavingTexture, woodTexture, dotSprite } from './textures.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const D2R = Math.PI / 180;
const MX = (pos = V(), ry = 0, rx = 0, rz = 0, s = V(1, 1, 1)) => new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), s);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const rng = (seed) => { let s = (seed * 2654435761) >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); };

// ------------------------------------------------------------------ arch helpers
function archPts(x0, x1, ys, ratio = 0.8, n = 14) {
  const w = x1 - x0, r = w * ratio, out = [];
  const apexY = Math.sqrt(r * r - (r - w / 2) ** 2);
  for (let i = 0; i <= n; i++) { const x = x0 + (w / 2) * (i / n); out.push(new THREE.Vector2(x, ys + Math.sqrt(Math.max(0, r * r - (x - (x0 + r)) ** 2)))); }
  for (let i = n - 1; i >= 0; i--) { const p = out[i]; out.push(new THREE.Vector2(x1 - (p.x - x0), p.y)); }
  out.apexY = ys + apexY;
  return out;
}
function openingPath(x0, x1, yb, ys, ratio = 0.8, Cls = THREE.Path) {
  const a = archPts(x0, x1, ys, ratio); const p = new Cls();
  p.moveTo(x0, yb); p.lineTo(x1, yb); for (let i = a.length - 1; i >= 0; i--) p.lineTo(a[i].x, a[i].y); p.lineTo(x0, yb);
  return p;
}
function trefoil(cx, cy, r, Cls = THREE.Path) {
  const c = new Cls();
  for (let i = 0; i <= 30; i++) { const t = i / 30 * Math.PI * 2, rr = r * (0.78 + 0.22 * Math.abs(Math.cos(1.5 * t))); i ? c.lineTo(cx + Math.cos(t) * rr, cy + Math.sin(t) * rr) : c.moveTo(cx + Math.cos(t) * rr, cy + Math.sin(t) * rr); }
  return c;
}
function tracery(x0, x1, ys, ratio = 0.8) {
  const w = x1 - x0, e = Math.max(0.06, w * 0.045), yb = ys - 0.28;
  const sh = openingPath(x0, x1, yb, ys, ratio, THREE.Shape);
  const xm = (x0 + x1) / 2, ws = (w - 3 * e) / 2;
  sh.holes.push(openingPath(x0 + e, x0 + e + ws, yb + e, ys, 0.75), openingPath(x1 - e - ws, x1 - e, yb + e, ys, 0.75));
  const subApex = archPts(x0 + e, x0 + e + ws, ys, 0.75).apexY, mainApex = archPts(x0, x1, ys, ratio).apexY;
  const cy = (subApex + mainApex) / 2 - e * 0.2, cr = Math.min((mainApex - subApex) / 2 - e * 1.2, ws * 0.42);
  if (cr > 0.06) sh.holes.push(trefoil(xm, cy, cr));
  return sh;
}
const extrude = (shape, depth) => { const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 12 }); g.translate(0, 0, -depth / 2); return g; };

// world-space box UVs: 1 uv = 1 m
function boxUV(g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ay >= ax && ay >= az) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i); }
    else if (ax >= az) { uv[i * 2] = p.getZ(i); uv[i * 2 + 1] = p.getY(i); }
    else { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getY(i); }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

// ------------------------------------------------------------------ materials from the map file
function makeMaterials(defs, aniso) {
  const tex = {}, M = {};
  const texFor = (k) => {
    if (tex[k]) return tex[k];
    const d = defs[k];
    if (d.kind === 'stone') tex[k] = stoneTexture({ ...d, aniso });
    else if (d.kind === 'paving') tex[k] = pavingTexture({ aniso });
    else if (d.kind === 'slate') tex[k] = slateTexture({ aniso });
    else if (d.kind === 'wood') tex[k] = woodTexture({ aniso });
    else if (d.kind === 'same') tex[k] = texFor(d.as);
    return tex[k];
  };
  for (const [k, d] of Object.entries(defs)) {
    if (d.kind === 'plain') { M[k] = new THREE.MeshStandardMaterial({ color: d.color, metalness: d.metalness ?? 0, roughness: d.roughness ?? 0.9 }); continue; }
    const t = texFor(k);
    M[k] = new THREE.MeshStandardMaterial({ map: t.map, normalMap: t.normalMap, roughness: d.roughness ?? 0.92, color: d.tint ?? 0xffffff });
  }
  return { M, tex };
}

// ------------------------------------------------------------------ element builders
// Each receives (e, ctx) where ctx = { add, addMesh, M, collide:{circle, box}, onUpdate, ground, rand }
const B = {};

B.ground = (e, { add, M }) => {
  add(M.pave, box(e.width, 0.4, e.depth), MX(V(0, -0.2, 0)));
  const r = e.rock; if (r) add(M.base, box(r.width, r.height, r.depth), MX(V(r.x ?? 0, -0.4 - r.height / 2, r.z ?? 0)));
};

B.arcade = (e, { add, M, collide }) => {
  const t = e.thickness ?? 0.9, H = e.height ?? 6.1, ys = e.springing ?? 3.35, hp = (e.pillarWidth ?? 0.9) / 2;
  const P = e.pillars.list ?? Array.from({ length: e.pillars.count }, (_, i) => e.pillars.from + e.pillars.step * i);
  const sills = new Set(e.sills ?? []), ang = (e.angle ?? 0) * D2R, origin = V(e.origin[0], 0, e.origin[1]);
  const m = MX(origin, ang), at = (x, y, z) => m.clone().multiply(MX(V(x, y, z)));
  const L0 = P[0] - hp, L1 = P[P.length - 1] + hp;
  const sh = new THREE.Shape(); sh.moveTo(L0, 0); sh.lineTo(L1, 0); sh.lineTo(L1, H); sh.lineTo(L0, H); sh.lineTo(L0, 0);
  const bays = [];
  for (let i = 0; i < P.length - 1; i++) { const x0 = P[i] + hp, x1 = P[i + 1] - hp, yb = sills.has(i) ? 0.9 : 0; sh.holes.push(openingPath(x0, x1, yb, ys)); bays.push({ x0, x1, yb }); }
  add(M.lime, extrude(sh, t), m);
  const cos = Math.cos(ang), sin = Math.sin(ang), W = (lx) => ({ x: origin.x + lx * cos, z: origin.z - lx * sin });
  for (const b of bays) {
    add(M.carved, extrude(tracery(b.x0, b.x1, ys), 0.14), m);
    if (b.yb > 0) {   // parapet sill: blocks walking, spells pass over
      add(M.carved, box(b.x1 - b.x0 + 0.1, 0.12, t + 0.16), at((b.x0 + b.x1) / 2, 0.96, 0));
      const c = W((b.x0 + b.x1) / 2); collide.box(c.x, c.z, (b.x1 - b.x0) / 2 + 0.1, t / 2 + 0.05, ang, { spells: false });
    }
    for (const side of [-1, 1]) {
      const a = archPts(b.x0 - 0.12, b.x1 + 0.12, ys - 0.02);
      add(M.carved, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(a.map(p => V(p.x, p.y, side * (t / 2 + 0.04)))), 24, 0.065, 6, false), m);
    }
  }
  for (const px of P) {
    for (const side of [-1, 1]) {
      add(M.carved, new THREE.CylinderGeometry(0.15, 0.15, ys - 0.5, 12), at(px, (ys - 0.5) / 2 + 0.3, side * t / 2));
      add(M.carved, box(0.62, 0.3, 0.2), at(px, 0.15, side * (t / 2 + 0.05)));
      add(M.carved, new THREE.CylinderGeometry(0.26, 0.17, 0.28, 12), at(px, ys - 0.12, side * t / 2));
      add(M.carved, box(0.5, 0.1, 0.5), at(px, ys + 0.04, side * t / 2));
    }
    const c = W(px); collide.circle(c.x, c.z, hp + 0.15);
  }
  add(M.carved, box(L1 - L0 + 0.4, 0.28, t + 0.36), at((L0 + L1) / 2, H + 0.14, 0));
  { const c = W((L0 + L1) / 2); collide.box(c.x, c.z, (L1 - L0) / 2, t / 2, ang, { move: false, spells: false, camera: true }); }   // follow cameras stay on the wizard's side of the arcade
  add(M.carved, box(L1 - L0 + 0.2, 0.12, t + 0.2), at((L0 + L1) / 2, H - 0.5, 0));
  if (e.corbels !== false) for (const px of P) add(M.carved, box(0.35, 0.4, 0.5), at(px, H - 0.15, -(t / 2 + 0.2)));
};

B.outerWall = (e, { add, M, collide }) => {
  const len = e.length, H = e.height ?? 8.2, t = e.thickness ?? 0.9, ang = (e.angle ?? 0) * D2R;
  const m = MX(V(e.origin[0], 0, e.origin[1]), ang), at = (x, y, z) => m.clone().multiply(MX(V(x, y, z)));
  const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(len, 0); sh.lineTo(len, H); sh.lineTo(0, H); sh.lineTo(0, 0);
  const wins = [];
  for (let x = 3; x < len - 1.5; x += 3) { const x0 = x - 0.7, x1 = x + 0.7; sh.holes.push(openingPath(x0, x1, 2.4, 5.2, 0.85)); wins.push([x0, x1]); }
  add(M.flemish, extrude(sh, t), m);
  for (const [x0, x1] of wins) {
    add(M.carved, extrude(tracery(x0, x1, 5.2, 0.85), 0.12), m);
    add(M.carved, box(0.1, 2.8, 0.12), at((x0 + x1) / 2, 3.8, 0));
    add(M.carved, box(x1 - x0 + 0.2, 0.12, t + 0.2), at((x0 + x1) / 2, 2.34, 0));
  }
  add(M.flemish, box(len + 0.3, 0.35, t + 0.3), at(len / 2, H + 0.17, 0));
  const c = V(len / 2, 0, 0).applyMatrix4(m); collide.box(c.x, c.z, len / 2 + 0.3, t / 2 + 0.05, ang);
};

B.roof = (e, { add, addMesh, M, onView, sharedTex }) => {
  const mat = new THREE.MeshStandardMaterial({ map: sharedTex.slate.map, normalMap: sharedTex.slate.normalMap, roughness: 0.6, transparent: true });
  const dy = 8.4 - 6.3, run = 5.8, tilt = Math.atan2(dy, run), ang = (e.angle ?? 0) * D2R, len = e.length;
  const mid = V(e.mid[0], 7.35, e.mid[1]), slopeL = Math.hypot(run, dy);
  const g = box(len, 0.22, slopeL + 0.6); g.applyMatrix4(MX(mid, ang, tilt)); boxUV(g);
  addMesh(new THREE.Mesh(g, mat));
  // timber ceiling and beams: their own mesh, so they fade with the slates when a camera is under the roof
  const tg = [box(len, 0.06, slopeL + 0.2).applyMatrix4(MX(mid.clone().add(V(0, -0.2, 0)), ang, tilt))];
  for (let i = -len / 2 + 1.5; i < len / 2; i += 3) tg.push(box(0.22, 0.3, slopeL).applyMatrix4(MX(mid.clone().add(V(Math.cos(ang) * i, -0.35, -Math.sin(ang) * i)), ang, tilt)));
  const timber = mergeGeometries(tg.map(g => g.toNonIndexed())); boxUV(timber);
  const tmat = M.ceiling.clone(); tmat.transparent = true;
  addMesh(new THREE.Mesh(timber, tmat));
  const f = e.fadeWhen;
  if (f) {   // per camera (split screen): each view eases its own opacity, applied just before that view renders
    const seen = new WeakMap();
    onView((cam) => {
      const v = cam.position[f.axis], under = cam.position.y < 8.6 && (f.above !== undefined ? v > f.above : v < f.below);
      const o = seen.get(cam) ?? 1, n = o + ((under ? 0.12 : 1) - o) * 0.18; seen.set(cam, n);
      mat.opacity = tmat.opacity = n; mat.depthWrite = tmat.depthWrite = n > 0.95;
    });
  }
};

B.tower = (e, { add, M }) => {
  const { x, z } = e, H = e.height ?? 11, r = e.radius ?? 3;
  add(M.flemish, new THREE.CylinderGeometry(r, r + 0.2, H, 28), MX(V(x, H / 2, z)));
  add(M.flemish, new THREE.CylinderGeometry(r + 0.25, r + 0.25, 0.5, 28), MX(V(x, H + 0.1, z)));
  for (let k = 0; k < 14; k++) { const a = k / 14 * Math.PI * 2; add(M.flemish, box(0.9, 0.9, 0.5), MX(V(x + Math.cos(a) * r, H + 0.75, z + Math.sin(a) * r), -a + Math.PI / 2)); }
};

B.castleFront = (e, { add, M, collide, ground }) => {
  const X = e.x, H = e.height, D = e.depth, PW = e.portal.width, PS = e.portal.springing, rot = -Math.PI / 2;
  const sh = new THREE.Shape(); sh.moveTo(-26, 0); sh.lineTo(26, 0); sh.lineTo(26, H); sh.lineTo(-26, H); sh.lineTo(-26, 0);
  sh.holes.push(openingPath(-PW / 2, PW / 2, 0, PS, 0.82));
  add(M.flemish, extrude(sh, D), MX(V(X + D / 2, 0, 0), rot));
  for (let k = 1; k <= 4; k++) {   // archivolts
    const wO = PW - (k - 1) * 0.5, wI = PW - k * 0.5;
    const frame = new THREE.Shape(), ao = archPts(-wO / 2, wO / 2, PS, 0.82), ai = archPts(-wI / 2, wI / 2, PS, 0.82);
    frame.moveTo(-wO / 2, 0); for (const p of ao) frame.lineTo(p.x, p.y); frame.lineTo(wO / 2, 0); frame.lineTo(wI / 2, 0);
    for (let i = ai.length - 1; i >= 0; i--) frame.lineTo(ai[i].x, ai[i].y); frame.lineTo(-wI / 2, 0); frame.lineTo(-wO / 2, 0);
    const xd = X + 0.35 + (k - 1) * 0.7;
    add(M.carved, extrude(frame, 0.7), MX(V(xd, 0, 0), rot));
    for (const s of [-1, 1]) add(M.carved, new THREE.CylinderGeometry(0.1, 0.1, PS, 10), MX(V(xd - 0.3, PS / 2, s * (wI / 2 + 0.12))));
  }
  const wD = PW - 2;
  add(M.wood, extrude(openingPath(-wD / 2, wD / 2, 0, PS, 0.82, THREE.Shape), 0.2), MX(V(X + 0.35 + 2.8 - 0.1, 0, 0), rot));
  for (const s of [-1, 1]) add(M.iron, new THREE.TorusGeometry(0.18, 0.035, 8, 20), MX(V(X + 2.9, 2.1, s * 0.45), Math.PI / 2));
  const gab = new THREE.Shape(); gab.moveTo(-3.4, 0); gab.lineTo(3.4, 0); gab.lineTo(0, 4.6); gab.lineTo(-3.4, 0);
  gab.holes.push(trefoil(0, 1.6, 0.9));
  add(M.carved, extrude(gab, 0.5), MX(V(X - 0.25, PS + 2.6, 0), rot));
  add(M.dark, new THREE.CircleGeometry(0.9, 24), MX(V(X + 0.02, PS + 4.2, 0), rot));
  for (const s of [-1, 1]) {
    add(M.carved, box(0.6, 12.5, 0.6), MX(V(X - 0.4, 6.25, s * 3.7)));
    add(M.carved, new THREE.ConeGeometry(0.5, 2.2, 4), MX(V(X - 0.4, 13.6, s * 3.7), Math.PI / 4));
    for (let y = 2; y < 12; y += 3.2) add(M.carved, box(0.75, 0.15, 0.75), MX(V(X - 0.4, y, s * 3.7)));
  }
  add(M.carved, box(0.5, 0.25, 7.6), MX(V(X - 0.25, PS + 2.55, 0)));
  for (const z of e.buttressZ) {
    add(M.flemish, box(1.6, 16, 1.8), MX(V(X - 0.8, 8, z))); add(M.flemish, box(1.0, 5, 1.6), MX(V(X - 0.55, 18, z)));
    add(M.flemish, box(2.0, 0.4, 2.2), MX(V(X - 0.9, 0.2, z))); collide.box(X - 0.8, z, 1.2, 1.3, 0);
  }
  for (const y of [9, 16.5]) add(M.flemish, box(0.4, 0.3, 52), MX(V(X - 0.15, y, 0)));
  for (const z of [-13, -6, 6, 13]) for (const y of [11.5, 18.8]) add(M.dark, box(0.4, 2.0, 0.35), MX(V(X - 0.1, y, z)));
  for (let z = -25.5; z <= 25.5; z += 1.6) add(M.flemish, box(1.2, 1.3, 0.9), MX(V(X + 0.8, H + 0.65, z)));
  add(M.flemish, box(D, 0.4, 52), MX(V(X + D / 2, H + 0.2, 0)));
  add(M.flemish, box(10, H, 52), MX(V(X + D + 5, H / 2, 0)));
  collide.box(X + 0.2, 0, 0.3, 30, 0);
  const t = e.terrace;
  if (t) {
    const w = t.x1 - t.x0, sw = 0.45;
    add(M.lime, box(w, t.height, t.z1 - t.z0), MX(V((t.x0 + t.x1) / 2, t.height / 2, (t.z0 + t.z1) / 2)));
    for (let k = 0; k < t.steps; k++) { const h = t.height * (1 - k / t.steps); add(M.lime, box(sw, h, t.z1 - t.z0 + 0.1), MX(V(t.x0 - sw * k - sw / 2, h / 2, (t.z0 + t.z1) / 2))); }
    const rampStart = t.x0 - sw * t.steps;
    ground.push((x, z) => (z > t.z0 && z < t.z1 && x > rampStart) ? (x >= t.x0 ? t.height : (x - rampStart) / (t.x0 - rampStart) * t.height) : 0);
  }
};

B.fountain = (e, { add, addMesh, M, collide, onUpdate, sharedTex }) => {
  const ox = e.x, oz = e.z, O = (x, y, z) => V(ox + x, y, oz + z);
  const oct = (r) => { const s = new THREE.Shape(); for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI * 2 + Math.PI / 8; i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } return s; };
  const ring = (ro, ri) => { const s = oct(ro); s.holes.push(new THREE.Path(oct(ri).getPoints())); return s; };
  const up = (g, y) => { g.rotateX(-Math.PI / 2); g.translate(ox, y, oz); return g; };
  add(M.lime, up(extrude(ring(2.85, 2.35), 0.78), 0.39));
  add(M.carved, up(extrude(ring(3.05, 2.25), 0.14), 0.85));
  add(M.lime, up(extrude(ring(3.2, 2.9), 0.18), 0.09));
  add(M.lime, up(extrude(oct(2.4), 0.1), 0.15));
  const PH = 4.6, P = 1.55;
  for (const [x, z] of [[P, P], [-P, P], [P, -P], [-P, -P]]) {
    add(M.carved, box(0.55, 0.9, 0.55), MX(O(x, 0.45, z)));
    for (const [dx, dz] of [[0.12, 0], [-0.12, 0], [0, 0.12], [0, -0.12]]) add(M.carved, new THREE.CylinderGeometry(0.08, 0.08, PH - 0.9, 10), MX(O(x + dx, 0.9 + (PH - 0.9) / 2, z + dz)));
    add(M.carved, new THREE.CylinderGeometry(0.11, 0.11, PH - 0.9, 10), MX(O(x, 0.9 + (PH - 0.9) / 2, z)));
    add(M.carved, box(0.5, 0.25, 0.5), MX(O(x, PH, z)));
    add(M.carved, box(0.36, 1.6, 0.36), MX(O(x, PH + 2.4, z)));
    add(M.carved, new THREE.ConeGeometry(0.3, 1.5, 4), MX(O(x, PH + 3.95, z), Math.PI / 4));
  }
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2, ap = archPts(-1.32, 1.32, PH + 0.15, 0.78), top = PH + 1.6, pos = O(Math.sin(a) * P, 0, Math.cos(a) * P);
    const s = new THREE.Shape(); s.moveTo(-1.75, PH); s.lineTo(-1.32, PH); for (const p of ap) s.lineTo(p.x, p.y); s.lineTo(1.32, PH); s.lineTo(1.75, PH); s.lineTo(1.75, top); s.lineTo(-1.75, top); s.lineTo(-1.75, PH);
    add(M.carved, extrude(s, 0.3), MX(pos, a));
    add(M.carved, extrude(tracery(-1.32, 1.32, PH + 0.15, 0.78), 0.1), MX(pos, a));
    const g = new THREE.Shape(); g.moveTo(-1.6, 0); g.lineTo(1.6, 0); g.lineTo(0, 1.6); g.lineTo(-1.6, 0);
    add(M.carved, extrude(g, 0.22), MX(O(Math.sin(a) * P, PH + 1.6, Math.cos(a) * P), a));
  }
  add(M.carved, box(3.8, 0.3, 3.8), MX(O(0, PH + 1.75, 0)));
  add(M.carved, new THREE.ConeGeometry(1.45, 4.6, 4), MX(O(0, PH + 4.2, 0), Math.PI / 4));
  add(M.carved, new THREE.SphereGeometry(0.18, 12, 8), MX(O(0, PH + 6.6, 0)));
  add(M.carved, new THREE.CylinderGeometry(0.18, 0.28, 1.4, 12), MX(O(0, 0.8, 0)));
  add(M.carved, new THREE.CylinderGeometry(0.55, 0.25, 0.25, 16), MX(O(0, 1.55, 0)));
  collide.circle(ox, oz, e.radius ?? 3.25);
  // water surface
  const wn = sharedTex.pave.normalMap.clone(); wn.repeat.set(0.6, 0.6);
  const water = new THREE.Mesh(new THREE.CircleGeometry(2.38, 8, Math.PI / 8), new THREE.MeshStandardMaterial({ color: 0x1d3340, roughness: 0.08, metalness: 0.2, normalMap: wn, normalScale: new THREE.Vector2(0.15, 0.15), transparent: true, opacity: 0.92 }));
  water.rotation.x = -Math.PI / 2; water.position.set(ox, e.waterY, oz); water.castShadow = false;
  addMesh(water, false);
  // jet particles
  const N = 420, pos = new Float32Array(N * 3), vel = new Float32Array(N * 3);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: dotSprite(), size: 0.09, color: 0xcfe6f2, transparent: true, opacity: 0.75, depthWrite: false }));
  pts.frustumCulled = false; addMesh(pts, false);
  const respawn = (i) => { const a = Math.random() * Math.PI * 2, s = 0.35 + Math.random() * 0.55; pos.set([ox + Math.cos(a) * 0.05, 1.7, oz + Math.sin(a) * 0.05], i * 3); vel.set([Math.cos(a) * s, 2.6 + Math.random() * 0.8, Math.sin(a) * s], i * 3); };
  const step = (i, dt) => { const j = i * 3; vel[j + 1] -= 9.8 * dt; pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt; if (pos[j + 1] < e.waterY) respawn(i); };
  for (let i = 0; i < N; i++) { respawn(i); for (let k = 0; k < Math.random() * 40; k++) step(i, 0.016); }
  onUpdate((dt, time) => { for (let i = 0; i < N; i++) step(i, dt); geo.attributes.position.needsUpdate = true; wn.offset.set(time * 0.03, time * 0.02); });
};

// A big decorated fir: serrated tiers with snow on the branches, baubles, a spiral of lights, a star, a planter and presents.
const treeShared = {};
function tierGeometry(r, h, n, droop, rand) {
  const g = new THREE.ConeGeometry(r, h, n * 2, 3, true);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), f = (h / 2 - y) / h;   // 0 at the tip, 1 at the base
    const k = Math.round(Math.atan2(p.getX(i), p.getZ(i)) / (Math.PI / n));   // alternate tips and notches
    const notch = (((k % 2) + 2) % 2) ? 0.78 : 1, jit = 0.92 + rand() * 0.16;
    const s = 1 + (notch * jit - 1) * f;
    p.setX(i, p.getX(i) * s); p.setZ(i, p.getZ(i) * s);
    p.setY(i, y - droop * f * f * (notch < 1 ? 0.4 : 1));
  }
  g.computeVertexNormals();
  return g;
}
B.christmasTree = (e, { addMesh, add, M, collide, onUpdate }) => {
  const rand = rng(e.seed ?? 1), H = e.height ?? 7, R0 = e.radius ?? 1.85, X = e.x, Z = e.z, base = 0.55;
  if (!treeShared.fir) {
    treeShared.fir = new THREE.MeshStandardMaterial({ color: 0x1f3d26, roughness: 0.85, vertexColors: true, side: THREE.DoubleSide });
    treeShared.snow = new THREE.MeshStandardMaterial({ color: 0xc9d1da, roughness: 0.9, side: THREE.DoubleSide });
    treeShared.bark = new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 1 });
    treeShared.bauble = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.85, roughness: 0.22 });
    treeShared.bulb = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveIntensity: 1 });
    treeShared.star = new THREE.MeshStandardMaterial({ color: 0xffd36a, emissive: 0xffb02e, emissiveIntensity: 7, metalness: 0.6, roughness: 0.3 });
    treeShared.ribbon = new THREE.MeshStandardMaterial({ color: 0xd8b04a, metalness: 0.5, roughness: 0.35 });
  }
  const T = treeShared, g = new THREE.Group(); g.position.set(X, 0, Z);
  // planter of carved stone filled with snow
  add(M.carved, new THREE.CylinderGeometry(R0 * 0.82, R0 * 0.88, base, 8), MX(V(X, base / 2, Z), Math.PI / 8));
  add(M.carved, new THREE.CylinderGeometry(R0 * 0.9, R0 * 0.9, 0.1, 8), MX(V(X, base, Z), Math.PI / 8));
  const snowTop = new THREE.Mesh(new THREE.CylinderGeometry(R0 * 0.78, R0 * 0.78, 0.06, 8), T.snow); snowTop.position.y = base + 0.04; snowTop.rotation.y = Math.PI / 8; g.add(snowTop);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 1.6, 10), T.bark); trunk.position.y = base + 0.6; g.add(trunk);
  // tiers
  const tiers = 7, foliageTop = H - 0.4, foliageBase = base + 0.9;
  const tierGeos = [], snowGeos = [];
  for (let k = 0; k < tiers; k++) {
    const f = k / (tiers - 1), r = R0 * (1 - f * 0.82), y0 = foliageBase + (foliageTop - foliageBase) * f * 0.86, h = (foliageTop - y0) * (k === tiers - 1 ? 1 : 0.62) + 0.4;
    const geo = tierGeometry(r, h, 9 + Math.round((1 - f) * 5), 0.18 * r, rand); geo.rotateY(rand() * Math.PI); geo.translate(0, y0 + h / 2, 0);
    const col = new Float32Array(geo.attributes.position.count * 3);   // darker inside, lighter at the tips
    for (let i = 0; i < col.length / 3; i++) { const yy = geo.attributes.position.getY(i), t = THREE.MathUtils.clamp((y0 + h - yy) / h, 0, 1), v = 0.55 + 0.5 * t + rand() * 0.1; col[i * 3] = v * 0.9; col[i * 3 + 1] = v; col[i * 3 + 2] = v * 0.9; }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    tierGeos.push(geo);
    const sg = tierGeometry(r * 0.72, h * 0.34, 9 + Math.round((1 - f) * 5), 0.12 * r, rand); sg.rotateY(rand() * Math.PI); sg.translate(0, y0 + h - h * 0.34 / 2 - h * 0.08, 0);
    snowGeos.push(sg);
  }
  const fir = new THREE.Mesh(mergeGeometries(tierGeos), T.fir), snow = new THREE.Mesh(mergeGeometries(snowGeos), T.snow);
  for (const o of [fir, snow, trunk, snowTop]) { o.castShadow = true; o.receiveShadow = true; }
  snow.position.y = 0.06; g.add(fir, snow);
  const surf = (y) => { const f = (y - foliageBase) / (foliageTop - foliageBase); return R0 * (1 - Math.max(0, Math.min(1, f)) * 0.95); };
  // baubles
  const colours = [0xb3121e, 0xd9a520, 0xc8ccd4, 0x1c3f9e, 0xb3121e, 0xd9a520];
  const nB = 46, baubles = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 14, 10), T.bauble, nB);
  const m4 = new THREE.Matrix4(), c = new THREE.Color();
  for (let i = 0; i < nB; i++) {
    const y = foliageBase + 0.3 + rand() * (foliageTop - foliageBase - 1.2), a = rand() * Math.PI * 2, r = surf(y) * (0.78 + rand() * 0.12), s = 0.1 + rand() * 0.09 * (1.2 - (y - foliageBase) / (foliageTop - foliageBase));
    baubles.setMatrixAt(i, m4.compose(V(Math.cos(a) * r, y - 0.15, Math.sin(a) * r), new THREE.Quaternion(), V(s, s, s)));
    baubles.setColorAt(i, c.set(colours[i % colours.length]));
  }
  baubles.castShadow = true; g.add(baubles);
  // spiral of warm lights
  const nL = 150, bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), T.bulb, nL), phase = [];
  for (let i = 0; i < nL; i++) {
    const t = i / nL, y = foliageBase + 0.1 + t * (foliageTop - foliageBase - 0.4), a = t * Math.PI * 2 * 5.5 + (e.seed ?? 0), r = surf(y) * 0.86;
    bulbs.setMatrixAt(i, m4.makeTranslation(Math.cos(a) * r, y - 0.1, Math.sin(a) * r));
    bulbs.setColorAt(i, c.setRGB(10, 6.5, 2.6)); phase.push(rand() * 6.28);
  }
  bulbs.userData.noShadow = true; g.add(bulbs);
  // star
  const st = new THREE.Shape();
  for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.2 : 0.48; i ? st.lineTo(Math.cos(a) * r, Math.sin(a) * r) : st.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const star = new THREE.Mesh(new THREE.ExtrudeGeometry(st, { depth: 0.12, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 1 }), T.star);
  star.geometry.center(); star.position.y = H + 0.15; g.add(star);
  const glow = new THREE.PointLight(0xffb85a, 6, 9, 1.8); glow.position.y = H * 0.55; g.add(glow);
  // presents around the planter
  const giftCols = [0x8e1b22, 0x1f5b3a, 0xe8e2d4, 0x24407a, 0x8e1b22];
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2, d = R0 * 0.95 + 0.35, w = 0.35 + rand() * 0.25, h = 0.25 + rand() * 0.25;
    const p = new THREE.Group(); p.position.set(Math.cos(a) * d, h / 2, Math.sin(a) * d); p.rotation.y = rand() * 3;
    const bx = new THREE.Mesh(box(w, h, w * (0.8 + rand() * 0.4)), new THREE.MeshStandardMaterial({ color: giftCols[i], roughness: 0.6 }));
    const r1 = new THREE.Mesh(box(w + 0.01, h + 0.01, 0.06), T.ribbon), r2 = new THREE.Mesh(box(0.06, h + 0.01, w * 1.3), T.ribbon);
    for (const o of [bx, r1, r2]) { o.castShadow = true; o.receiveShadow = true; }
    p.add(bx, r1, r2); g.add(p);
  }
  addMesh(g, true);
  collide.circle(X, Z, R0 * 0.95 + 0.1);   // blocks movement and spells
  onUpdate((dt, time) => {
    for (let i = 0; i < nL; i++) { const k = 0.55 + 0.45 * Math.max(0, Math.sin(time * 2.2 + phase[i])); bulbs.setColorAt(i, c.setRGB(10 * k, 6.5 * k, 2.6 * k)); }
    bulbs.instanceColor.needsUpdate = true; star.rotation.y = time * 0.6;
  });
};

B.brokenWall = (e, { add, M, collide }) => {
  const { x, z, length: len } = e, ang = e.angle * D2R;
  const s = new THREE.Shape(); s.moveTo(-len / 2, 0); s.lineTo(len / 2, 0);
  for (const [px, py] of [[len / 2, 1.1], [len * 0.35, 1.55], [len * 0.2, 1.35], [0.1, 1.8], [-len * 0.15, 1.5], [-len * 0.3, 1.95], [-len / 2, 1.7]]) s.lineTo(px, py);
  s.lineTo(-len / 2, 0);
  add(M.flemish, extrude(s, 0.7), MX(V(x, 0, z), ang));
  add(M.carved, box(len * 0.55, 0.16, 0.85), MX(V(x - Math.cos(ang) * len * 0.2, 1.2, z + Math.sin(ang) * len * 0.2), ang));
  for (let k = 0; k < 6; k++) { const d = (k - 2.5) * 0.7; add(M.flemish, box(0.4 + (k % 3) * 0.1, 0.25, 0.3), MX(V(x + Math.cos(ang) * d + 0.6 * Math.sin(ang), 0.12, z - Math.sin(ang) * d + 0.7 * Math.cos(ang)), k * 0.7, 0, 0.1 * k)); }
  collide.box(x, z, len / 2, 0.45, ang);
};

// Snow lying on the ground: a mask painted from the listed patches with ragged, noisy edges.
B.snow = (e, { addMesh }) => {
  const A = e.area, ppm = 22, W = Math.round((A.x1 - A.x0) * ppm), Hh = Math.round((A.z1 - A.z0) * ppm), rand = rng(e.seed ?? 1);
  const cell = 2.2, gw = Math.ceil((A.x1 - A.x0) / cell) + 2, gh = Math.ceil((A.z1 - A.z0) / cell) + 2, grid = new Float32Array(gw * gh).map(() => rand());
  const grid2 = new Float32Array(gw * 4 * gh * 4).map(() => rand());
  const vn = (gx, gy, G, w) => { const ix = Math.floor(gx), iy = Math.floor(gy), tx = gx - ix, ty = gy - iy, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty), q = (a, b) => G[b * w + a];
    return (q(ix, iy) * (1 - sx) + q(ix + 1, iy) * sx) * (1 - sy) + (q(ix, iy + 1) * (1 - sx) + q(ix + 1, iy + 1) * sx) * sy; };
  const cv = document.createElement('canvas'); cv.width = W; cv.height = Hh; const ctx = cv.getContext('2d'), img = ctx.createImageData(W, Hh), px = img.data;
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const x = A.x0 + i / ppm, z = A.z0 + j / ppm;
    let f = 0; for (const p of e.patches) { const d = Math.hypot(x - p.x, z - p.z) / p.r; if (d < 1.6) f = Math.max(f, 1 - d * d * 0.5); }
    if (f <= 0) continue;
    const n = vn((x - A.x0) / cell, (z - A.z0) / cell, grid, gw) * 0.6 + vn((x - A.x0) / cell * 4, (z - A.z0) / cell * 4, grid2, gw * 4) * 0.4;
    const v = f + (n - 0.5) * 0.55, a = THREE.MathUtils.smoothstep(v, 0.42, 0.5), k = (j * W + i) * 4;
    const shade = 212 + n * 22;
    px[k] = shade; px[k + 1] = shade + 2; px[k + 2] = Math.min(255, shade + 8); px[k + 3] = a * 255 * Math.min(1, 0.65 + (v - 0.42) * 2.5);
  }
  ctx.putImageData(img, 0, 0);
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const mat = new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(A.x1 - A.x0, A.z1 - A.z0), mat);
  mesh.rotation.x = -Math.PI / 2; mesh.position.set((A.x0 + A.x1) / 2, 0.012, (A.z0 + A.z1) / 2); mesh.receiveShadow = true;
  // after the rotation, v = 1 lies at z0, which is canvas row 0 (CanvasTexture flips Y)
  addMesh(mesh, false);
};

B.backdrop = (e, { addMesh }) => {
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial({ color: e.seaColor, roughness: 0.35, metalness: 0.1 }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = e.seaY; addMesh(sea, false, false);
  const hillMat = new THREE.MeshStandardMaterial({ color: e.hillColor, roughness: 1, flatShading: true }), R = rng(e.seed ?? 99);
  for (let k = 0; k < (e.hills ?? 14); k++) {
    const a = k / e.hills * Math.PI * 2 + R(), d = 380 + R() * 500;
    const h = new THREE.Mesh(new THREE.ConeGeometry(120 + R() * 160, 70 + R() * 90, 7), hillMat);
    h.position.set(Math.cos(a) * d, e.seaY + 20, Math.sin(a) * d); addMesh(h, false, false);
  }
};

// ------------------------------------------------------------------ main entry
export function buildMap(def, { renderer, quality = 'high' } = {}) {
  const group = new THREE.Group(); group.name = 'map:' + def.id;
  const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const { M, tex } = makeMaterials(def.materials, aniso);
  const atm = def.atmosphere;
  // sky, sun, ambient
  const sunDir = V(...atm.sunDirection).normalize();
  const sky = new Sky(); sky.scale.setScalar(4500);
  for (const [k, v] of Object.entries(atm.sky)) sky.material.uniforms[k].value = v;
  sky.material.uniforms.sunPosition.value.copy(sunDir).multiplyScalar(4000);
  group.add(sky);
  const pm = new THREE.PMREMGenerator(renderer), skyScene = new THREE.Scene(), s2 = new Sky(); s2.scale.setScalar(4500);
  for (const k of Object.keys(sky.material.uniforms)) if (s2.material.uniforms[k]) s2.material.uniforms[k].value = sky.material.uniforms[k].value;
  skyScene.add(s2); const envRT = pm.fromScene(skyScene, 0, 0.1, 5000); pm.dispose();
  const sun = new THREE.DirectionalLight(atm.sun.color, atm.sun.intensity);
  sun.position.copy(sunDir).multiplyScalar(90); sun.target.position.set(2, 0, 0); sun.castShadow = true;
  const [ex, ez] = atm.sun.shadowExtent, sc = sun.shadow.camera; sc.left = -ex; sc.right = ex; sc.top = ez; sc.bottom = -ez; sc.near = 10; sc.far = 220;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = 2;
  group.add(sun, sun.target, new THREE.HemisphereLight(atm.hemisphere.sky, atm.hemisphere.ground, atm.hemisphere.intensity));

  // batching of static geometry per material
  const bins = new Map(), updates = [], colliders = { circles: [], boxes: [] }, ground = [];
  const add = (mat, geo, m) => {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (m) g.applyMatrix4(m);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.normal.array, P = g.attributes.position.array;   // degenerate normals become NaN, which bloom spreads over the screen
    for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i], n[i + 1], n[i + 2]); if (!(l > 1e-6)) { n[i] = 0; n[i + 1] = 1; n[i + 2] = 0; } else { n[i] /= l; n[i + 1] /= l; n[i + 2] /= l; } }
    for (let i = 0; i < P.length; i++) if (!Number.isFinite(P[i])) P[i] = 0;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    boxUV(g);
    if (!bins.has(mat)) bins.set(mat, []);
    bins.get(mat).push(g);
  };
  const addMesh = (o, cast = true, recv = true) => { o.traverse(c => { if (c.isMesh && !c.userData.noShadow) { c.castShadow = cast; c.receiveShadow = recv; } }); group.add(o); };
  const collide = {
    circle: (x, z, r, o = {}) => colliders.circles.push({ x, z, r, h: o.h ?? 99, move: o.move ?? true, spells: o.spells ?? true }),
    box: (x, z, hx, hz, ang = 0, o = {}) => colliders.boxes.push({ x, z, hx, hz, ang, h: o.h ?? 99, move: o.move ?? true, spells: o.spells ?? true, camera: o.camera ?? false }),
  };
  const views = [];
  const ctx = { add, addMesh, M, collide, ground, onUpdate: f => updates.push(f), onView: f => views.push(f), sharedTex: tex };
  for (const e of def.elements) {
    const fn = B[e.type];
    if (!fn) { console.warn('[map] unknown element type', e.type); continue; }
    fn(e, ctx);
  }
  for (const [mat, geos] of bins) { const mesh = new THREE.Mesh(mergeGeometries(geos), mat); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); }

  const bounds = def.bounds, pr = def.playerRadius ?? 0.42;
  function collidePoint(p, r = pr) {
    for (const c of colliders.circles) { if (!c.move) continue; const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r; if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; } }
    for (const b of colliders.boxes) {
      if (!b.move) continue;
      const cs = Math.cos(b.ang), sn = Math.sin(b.ang), dx = p.x - b.x, dz = p.z - b.z;
      const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qz = Math.max(-b.hz, Math.min(b.hz, lz));
      let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
      if (d < r) {
        if (d < 1e-4) { const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz); if (px < pz) { ex = Math.sign(lx) || 1; ez = 0; } else { ex = 0; ez = Math.sign(lz) || 1; } d = 0; }
        else { ex /= d; ez /= d; }
        const nx = lx + ex * (r - d), nz = lz + ez * (r - d);
        p.x = b.x + nx * cs + nz * sn; p.z = b.z - nx * sn + nz * cs;
      }
    }
    p.x = Math.max(bounds.x0, Math.min(bounds.x1, p.x)); p.z = Math.max(bounds.z0, Math.min(bounds.z1, p.z));
    return p;
  }
  function setQuality(hq) {
    const s = hq ? 4096 : 2048;
    if (sun.shadow.mapSize.x !== s) { sun.shadow.mapSize.set(s, s); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  }
  setQuality(quality === 'high');
  return {
    id: def.id, name: def.name, group, colliders, spawns: def.spawns, bounds, cameraBounds: def.cameraBounds ?? bounds, sun,
    collide: collidePoint,
    groundY: (x, z) => ground.reduce((h, f) => Math.max(h, f(x, z)), 0),
    apply(scene) {
      scene.environment = envRT.texture; scene.environmentIntensity = atm.environmentIntensity ?? 0.35;
      scene.fog = new THREE.FogExp2(atm.fog.color, atm.fog.density);
      if (atm.exposure) renderer.toneMappingExposure = atm.exposure;
    },
    update(dt, time, camera) { for (const f of updates) f(dt, time, camera); },
    perView(camera) { for (const f of views) f(camera); },
    far: atm.cameraFar ?? 600, bloom: atm.bloom ?? null,
    setQuality,
    dispose() {
      group.traverse(o => { if (o.geometry) o.geometry.dispose(); const m = o.material; if (m) for (const mm of [].concat(m)) mm.dispose(); });
      for (const t of Object.values(tex)) { t.map.dispose(); t.normalMap.dispose(); }
      envRT.dispose(); group.removeFromParent();
    },
  };
}
