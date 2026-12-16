// Arenas: one interface for every battlefield, so the game code never needs to know which map is on.
//   blockers:   circles [{x,z,r,h,move,spells}] and boxes [{x,z,hx,hz,ang,h,move,spells}]
//   collideMove(pos, r)          push a walker out of obstacles and keep it inside the map
//   spellHit(pos)                true when a spell at pos hits the map (obstacle, wall, ground)
//   segBlocked(ax,az,bx,bz,pad)  line of sight for spells
//   cover                        obstacles the AI may hide behind
//   aiInward(pos, out)           vector pushing the AI away from the edges (or zero)
//   clampCamera(pos)             keeps a follow camera inside the walls
//   camBlockers                  circles a follow camera pulls in front of
//   spawns, update(t, dt), perView(cam), activate(scene), far, bloom, braziers, group, dispose()
import * as THREE from 'three';
import { ARENA_R, WALL_R } from './world.js';

function pushOutCircles(p, circles, r) {
  for (const c of circles) {
    if (!c.move) continue;
    const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
    if (d < m && d > 1e-4) { p.x = c.x + dx / d * m; p.z = c.z + dz / d * m; }
  }
}
function pushOutBoxes(p, boxes, r) {
  for (const b of boxes) {
    if (!b.move) continue;
    const cs = Math.cos(b.ang), sn = Math.sin(b.ang), dx = p.x - b.x, dz = p.z - b.z;
    const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
    const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qz = Math.max(-b.hz, Math.min(b.hz, lz));
    let ex = lx - qx, ez = lz - qz, d = Math.hypot(ex, ez);
    if (d >= r) continue;
    if (d < 1e-4) { const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz); if (px < pz) { ex = Math.sign(lx) || 1; ez = 0; } else { ex = 0; ez = Math.sign(lz) || 1; } d = 0; }
    else { ex /= d; ez /= d; }
    const nx = lx + ex * (r - d), nz = lz + ez * (r - d);
    p.x = b.x + nx * cs + nz * sn; p.z = b.z - nx * sn + nz * cs;
  }
}
// segment vs circle / oriented box (in the ground plane), for line of sight
function segHitsCircle(ax, az, bx, bz, c, pad) {
  const dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz || 1;
  let u = ((c.x - ax) * dx + (c.z - az) * dz) / L2; u = Math.max(0, Math.min(1, u));
  const px = ax + dx * u - c.x, pz = az + dz * u - c.z;
  return px * px + pz * pz < (c.r + pad) ** 2;
}
function segHitsBox(ax, az, bx, bz, b, pad) {
  const cs = Math.cos(b.ang), sn = Math.sin(b.ang);
  const loc = (x, z) => { const dx = x - b.x, dz = z - b.z; return [dx * cs - dz * sn, dx * sn + dz * cs]; };
  const [x0, z0] = loc(ax, az), [x1, z1] = loc(bx, bz), hx = b.hx + pad, hz = b.hz + pad;
  let t0 = 0, t1 = 1;
  for (const [p, d, h] of [[x0, x1 - x0, hx], [z0, z1 - z0, hz]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) > h) return false; continue; }
    let ta = (-h - p) / d, tb = (h - p) / d; if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return false;
  }
  return true;
}
// entry fraction (0..1) of segment a->b into box b, or 1 if it does not cross it
function segEnterBox(ax, az, bx, bz, b, pad) {
  const cs = Math.cos(b.ang), sn = Math.sin(b.ang);
  const loc = (x, z) => { const dx = x - b.x, dz = z - b.z; return [dx * cs - dz * sn, dx * sn + dz * cs]; };
  const [x0, z0] = loc(ax, az), [x1, z1] = loc(bx, bz), hx = b.hx + pad, hz = b.hz + pad;
  let t0 = 0, t1 = 1;
  for (const [p, d, h] of [[x0, x1 - x0, hx], [z0, z1 - z0, hz]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) > h) return 1; continue; }
    let ta = (-h - p) / d, tb = (h - p) / d; if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) return 1;
  }
  return t0;
}
function inBox(x, z, b, pad) {
  const cs = Math.cos(b.ang), sn = Math.sin(b.ang), dx = x - b.x, dz = z - b.z;
  return Math.abs(dx * cs - dz * sn) < b.hx + pad && Math.abs(dx * sn + dz * cs) < b.hz + pad;
}

function common(a) {
  const spellC = a.circles.filter(c => c.spells), spellB = a.boxes.filter(b => b.spells);
  a.segBlocked = (ax, az, bx, bz, pad = 0) => spellC.some(c => segHitsCircle(ax, az, bx, bz, c, pad)) || spellB.some(b => segHitsBox(ax, az, bx, bz, b, pad));
  a.obstacleHit = (pos) => spellC.some(c => pos.y < c.h && (pos.x - c.x) ** 2 + (pos.z - c.z) ** 2 < (c.r + 0.15) ** 2) || spellB.some(b => pos.y < b.h && inBox(pos.x, pos.z, b, 0.15));
  a.spellHit = (pos) => pos.y < 0.1 || a.outside(pos) || a.obstacleHit(pos);
  const camB = a.boxes.filter(b => b.camera);
  a.camWallT = (ax, az, bx, bz) => camB.reduce((m, b) => Math.min(m, segEnterBox(ax, az, bx, bz, b, 0.3)), 1);
  return a;
}

// The Ring: the original circular arena, built once at start (it is also the menu background).
export function ringArena(world, group, fog) {
  const circles = world.trees.map(t => ({ x: t.x, z: t.z, r: t.r, h: t.h, move: true, spells: true }));
  return common({
    id: 'ring', group, fog, circles, boxes: [], cover: circles, camBlockers: circles,
    spawns: [new THREE.Vector3(-13.5, 0, 0.5), new THREE.Vector3(13.5, 0, -0.5)],
    braziers: world.braziers, far: 600, bloom: null, exposure: 1.05,
    environment: null, environmentIntensity: 0.22,
    collideMove(p, r = 0.42) { pushOutCircles(p, circles, r); const d = Math.hypot(p.x, p.z); if (d > ARENA_R) { p.x *= ARENA_R / d; p.z *= ARENA_R / d; } },
    outside: (pos) => pos.x * pos.x + pos.z * pos.z > (WALL_R - 0.4) ** 2,
    aiInward(p, out) { const r = Math.hypot(p.x, p.z); return r > ARENA_R - 2.5 ? out.set(-p.x / r, 0, -p.z / r).multiplyScalar((r - (ARENA_R - 2.5)) * 0.8) : out.set(0, 0, 0); },
    clampCamera(o) { const r = Math.hypot(o.x, o.z); if (r > WALL_R - 0.6) { o.x *= (WALL_R - 0.6) / r; o.z *= (WALL_R - 0.6) / r; o.y += (r - WALL_R + 0.6) * 0.5; } },
    groundY: () => 0,
    update(t) { world.update(t); }, perView() {},
  });
}

// Any map built from a map file (see maps/builder.js).
export function builtArena(m) {
  const { circles, boxes } = m.colliders, B = m.bounds, C = m.cameraBounds;
  const tall = circles.filter(c => c.spells && c.r >= 0.5);
  return common({
    id: m.id, name: m.name, group: m.group, circles, boxes, cover: tall, camBlockers: circles.filter(c => c.spells),
    spawns: m.spawns.map(s => new THREE.Vector3(s.x, 0, s.z)),
    braziers: [], far: m.far, bloom: m.bloom, built: m,
    collideMove(p, r = 0.42) { m.collide(p, r); },
    outside: (pos) => pos.x < B.x0 - 0.35 || pos.x > B.x1 + 0.35 || pos.z < B.z0 - 0.35 || pos.z > B.z1 + 0.35,
    aiInward(p, out) {
      const e = 2.5; out.set(0, 0, 0);
      if (p.x < B.x0 + e) out.x += (B.x0 + e - p.x) * 0.8; if (p.x > B.x1 - e) out.x -= (p.x - B.x1 + e) * 0.8;
      if (p.z < B.z0 + e) out.z += (B.z0 + e - p.z) * 0.8; if (p.z > B.z1 - e) out.z -= (p.z - B.z1 + e) * 0.8;
      return out;
    },
    clampCamera(o) { o.x = Math.max(C.x0, Math.min(C.x1, o.x)); o.z = Math.max(C.z0, Math.min(C.z1, o.z)); },
    groundY: (x, z) => m.groundY(x, z),
    update(t, dt) { m.update(dt, t); }, perView(cam) { m.perView(cam); },
    dispose() { m.dispose(); },
  });
}

// Keep the number of each kind of light identical in every arena, by adding switched-off lights where
// one has fewer. Three.js compiles shaders per light count, so this makes switching maps instant afterwards.
export function equalizeLights(groups) {
  const kinds = { DirectionalLight: 0, PointLight: 0, SpotLight: 0, HemisphereLight: 0 }, shadowDir = {};
  const count = g => { const c = { ...kinds, shadow: 0 }; g.traverse(o => { if (o.isLight && o.type in c) { c[o.type]++; if (o.isDirectionalLight && o.castShadow) c.shadow++; } }); return c; };
  const counts = groups.map(count), max = {};
  for (const k of [...Object.keys(kinds), 'shadow']) max[k] = Math.max(...counts.map(c => c[k]));
  groups.forEach((g, i) => {
    const c = counts[i];
    for (let k = c.shadow; k < max.shadow; k++) { const L = new THREE.DirectionalLight(0, 0); L.castShadow = true; L.shadow.mapSize.set(16, 16); g.add(L); c.DirectionalLight++; }
    for (let k = c.DirectionalLight; k < max.DirectionalLight; k++) g.add(new THREE.DirectionalLight(0, 0));
    for (let k = c.PointLight; k < max.PointLight; k++) { const L = new THREE.PointLight(0, 0, 1); L.position.y = -500; g.add(L); }
    for (let k = c.SpotLight; k < max.SpotLight; k++) g.add(new THREE.SpotLight(0, 0));
    for (let k = c.HemisphereLight; k < max.HemisphereLight; k++) g.add(new THREE.HemisphereLight(0, 0, 0));
  });
  void shadowDir;
}
