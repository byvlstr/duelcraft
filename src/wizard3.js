import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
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
  t.userData.mimeType = 'image/jpeg';
  return t;
}

// Refined procedural wizards: slimmer human proportions, sculpted head, strand-built hair,
// pleated robes, articulated hands, carved staffs. Node names follow the game's model contract.

export const LOOKS = {
  ember: { robe: 0x7c1a10, robe2: 0x1c1716, band: 0x2e0e09, thread: 0xd2a85a, ash: 0xb3b6bb, lip: 0xa8645a, trim: 0xb07a3c, skin: 0xd8a283, hair: 0xd8d3c9, brow: 0xe6e2da, leather: 0x4a2e1c, wood: 0x3b2516, glow: 0xff7a2a, iris: 0x4a2a12 },
  halvard: { robe: 0x8f9296, robe2: 0x878a8e, band: 0x8a8d91, hat: 0x9a9da1, thread: 0xfbf9f3, ash: 0xb8bcc2, lip: 0xae6f62, trim: 0xefebe3, skin: 0xdcae90, hair: 0xdad6ce, brow: 0xe6e3dc, leather: 0x141212, wood: 0x6b665f, glow: 0x6fd6ff, iris: 0x4a7a9a },
  umbra: { robe: 0x2a2d33, robe2: 0x23262b, band: 0x18191c, thread: 0xa3a7ae, ash: 0x8d8f94, lip: 0xa86a5c, trim: 0x55575c, skin: 0xd6a689, hair: 0x6b6460, brow: 0x9a928a, leather: 0xf2f0ec, wood: 0xd8c49b, glow: 0x6fff8a, iris: 0x4e4436 },
  iron: { robe: 0x141416, robe2: 0x2e3035, band: 0x141416, thread: 0x141416, ash: 0x3a3c40, lip: 0x8a5a50, trim: 0x2a2b2e, skin: 0xcfa08a, hair: 0x202022, brow: 0x202022, leather: 0x9aa0a8, wood: 0x3a3d42, glow: 0x9a0d0d, iris: 0x222222 },
  rowan: { robe: 0x1a1b1f, robe2: 0x1a1b1f, band: 0x16171a, thread: 0x3a3c40, ash: 0x4a4038, lip: 0xb07468, trim: 0xa0343a, skin: 0xdcae92, hair: 0x3e342d, brow: 0x2a221d, leather: 0x121012, wood: 0x6a4a2e, glow: 0xffc27a, iris: 0x4a3a2c },
  mira: { robe: 0x3b3d42, robe2: 0x3b3d42, band: 0x34363b, thread: 0x55575c, ash: 0x80583a, lip: 0xb4645c, trim: 0xa0343a, skin: 0xe0b096, hair: 0x6e4a2e, brow: 0x4a3020, leather: 0x121012, wood: 0x6a4a2e, glow: 0xffb24a, iris: 0x4e3a2a },
  noir: { robe: 0x2a2d33, robe2: 0x23262b, band: 0x18191c, thread: 0xa3a7ae, ash: 0x40342b, lip: 0xa0564f, trim: 0x55575c, skin: 0xdba68a, hair: 0x3e342d, brow: 0x1c1714, leather: 0x121012, wood: 0x111012, glow: 0xc9b6ff, iris: 0x4a3426 },
  pale: { robe: 0xf1eee8, robe2: 0xebe8e1, band: 0xf3f0ea, thread: 0xd8c28a, ash: 0xbfc2c7, lip: 0xae6f62, trim: 0xf6f4ef, skin: 0xdcae90, hair: 0xe2ded6, brow: 0xe6e3dc, leather: 0x7e8085, wood: 0xf3eee2, glow: 0xb99aff, iris: 0x5b6f86 },
  sylva: { robe: 0x0f2418, robe2: 0x0d1f14, band: 0x0d2416, hat: 0x0f2418, thread: 0x3a4a40, ash: 0x8c8a88, lip: 0xa66e68, trim: 0x2a3a30, skin: 0xdcae95, hair: 0xa3a19e, brow: 0xa29e9a, leather: 0x161412, wood: 0x2b2522, glow: 0x7ee0b0, iris: 0x5d7464 },
  frost: { band: 0x14284f, thread: 0xdfe8f0, ash: 0xc0ccd6, lip: 0xb27565, robe: 0x2f5c9e, robe2: 0x1a3263, trim: 0xe9eef3, skin: 0xe0b394, hair: 0xd8e6ef, brow: 0xc9d9e4, leather: 0x3a3430, wood: 0x6b665f, glow: 0x6fd6ff, iris: 0x3d6f92 },
};


function canvasTex(w, h, draw, srgb = true, repeat = [1, 1], alpha = false) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], repeat[1]); t.anisotropy = 8;
  if (!alpha) t.userData.mimeType = 'image/jpeg';
  return t;
}

// Worn heavy cloth: weave, fading, grime toward the hem, scuffs, creases (+ matching bump)
function wornCloth(base, seed = 1, grimeOn = true) {
  const S = 1024, col = new THREE.Color(base);
  const Rr = rng(seed);
  const creases = [];
  for (let k = 0; k < 140; k++) { const x = Rr() * S, y = Rr() * S, L = 20 + Rr() * 90, a = -Math.PI / 2 + (Rr() - 0.5) * 0.8; creases.push([x, y, x + Math.cos(a) * L, y + Math.sin(a) * L, 0.6 + Rr() * 1.6]); }
  const scuffs = []; for (let k = 0; k < 90; k++) scuffs.push([Rr() * S, Rr() * S, 2 + Rr() * 10]);
  const map = canvasTex(S, S, (c) => {
    const img = c.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const weave = (((x >> 1) + (y >> 1)) & 1 ? 1.03 : 0.97) * (0.96 + 0.08 * Math.abs(Math.sin(x * 0.9 + fbm(x / 3, y / 3, 1) * 2)));
      const mott = 0.84 + fbm(x / 90 + seed, y / 90, 4) * 0.3;
      const fade = 1 + Math.max(0, fbm(x / 160 + 9, y / 200 + seed, 3) - 0.55) * 0.5;
      const grime = !grimeOn ? 1 : 1 - 0.35 * Math.pow(Math.max(0, (y / S - 0.82) / 0.18), 1.5) * (0.7 + fbm(x / 20, y / 20, 2) * 0.6);
      const k = weave * mott * fade * grime;
      d[i] = Math.min(255, col.r * 255 * k * (grime < 1 ? 0.97 : 1)); d[i + 1] = Math.min(255, col.g * 255 * k); d[i + 2] = Math.min(255, col.b * 255 * k * (grime < 1 ? 0.92 : 1)); d[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    c.lineCap = 'round';
    for (const [x0, y0, x1, y1, w] of creases) { c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = w * 2; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); c.strokeStyle = 'rgba(255,240,220,0.08)'; c.lineWidth = w; c.beginPath(); c.moveTo(x0 + 2, y0); c.lineTo(x1 + 2, y1); c.stroke(); }
    for (const [x, y, r] of scuffs) { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,235,210,0.18)'); g.addColorStop(1, 'rgba(255,235,210,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); }
  }, true, [2, 2]);
  const bump = canvasTex(S, S, (c) => {
    const img = c.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4; const v = 128 + (((x >> 1) + (y >> 1)) & 1 ? 18 : -18) + (fbm(x / 6, y / 6, 2) - 0.5) * 50; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    c.putImageData(img, 0, 0);
    c.lineCap = 'round';
    for (const [x0, y0, x1, y1, w] of creases) { c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = w * 2.5; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); }
  }, false, [2, 2]);
  return { map, bump };
}

// Sway weights go in the second UV set (TEXCOORD_1): x = weight 0..1, y = group (0 hair, 1 beard, 2 cloth)
function withSway(geo, fn) {
  const p = geo.attributes.position, a = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const [w, g] = fn(p.getX(i), p.getY(i), p.getZ(i), i); a[i * 2] = w; a[i * 2 + 1] = g; }
  geo.setAttribute('uv1', new THREE.Float32BufferAttribute(a, 2));
  return geo;
}
// Hair-card texture: many fine strands on a transparent strip, root at the top
function hairCardTexture(color, seed) {
  const Rr = rng(seed), base = new THREE.Color(color);
  return canvasTex(256, 512, (c, W, H) => {
    c.clearRect(0, 0, W, H);
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,255,255,0.3)'); g.addColorStop(0.75, 'rgba(255,255,255,0.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(W * 0.2, 0, W * 0.6, H);
    c.globalCompositeOperation = 'source-atop'; c.fillStyle = '#' + base.clone().multiplyScalar(0.85).getHexString(); c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'source-over'; c.lineCap = 'round';
    for (let k = 0; k < 240; k++) {
      const x0 = W * (0.08 + Rr() * 0.84), len = H * (0.62 + Rr() * 0.36), wav = (Rr() - 0.5) * 14, sh = 0.75 + Rr() * 0.4;
      const col = base.clone().multiplyScalar(sh);
      const steps = 12;
      for (let j = 0; j < steps; j++) {
        const t0 = j / steps, t1 = (j + 1) / steps;
        const fadeA = t1 < 0.9 ? 0.95 : 0.6;   // crisp, staggered ends: no faint leftovers below the cutoff
        c.strokeStyle = `rgba(${Math.min(255, col.r * 255) | 0},${Math.min(255, col.g * 255) | 0},${Math.min(255, col.b * 255) | 0},${fadeA.toFixed(2)})`;
        c.lineWidth = 3.6 * (1 - t0 * 0.2);
        c.beginPath();
        c.moveTo(x0 + Math.sin(t0 * 3 + k) * wav + (x0 - W / 2) * t0 * -0.25, len * t0);
        c.lineTo(x0 + Math.sin(t1 * 3 + k) * wav + (x0 - W / 2) * t1 * -0.25, len * t1);
        c.stroke();
      }
    }
  }, true, [1, 1], true);
}
// A hair card: a strip following points, facing `outward(p)`, width tapering root->tip, sway weight rising toward the tip
function hairCard(points, w0, w1, outward, group, swayPow = 1.3, swayRoot = 0) {
  const curve = new THREE.CatmullRomCurve3(points);
  const N = 14, pos = [], uv = [], uv1 = [], idx = [];
  const p = new THREE.Vector3(), t = new THREE.Vector3(), side = new THREE.Vector3();
  for (let i = 0; i <= N; i++) {
    const u = i / N; curve.getPointAt(u, p); curve.getTangentAt(u, t);
    side.crossVectors(t, outward(p)).normalize().multiplyScalar((w0 + (w1 - w0) * u) / 2);
    pos.push(p.x - side.x, p.y - side.y, p.z - side.z, p.x + side.x, p.y + side.y, p.z + side.z);
    uv.push(0, 1 - u, 1, 1 - u);
    const w = swayRoot + (1 - swayRoot) * Math.pow(u, swayPow);
    uv1.push(w, group, w, group);
    if (i < N) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// Light cotton: fine plain weave, faint slubs, soft mottling, very few creases
function cottonCloth(base, seed = 1, exact = false) {
  // exact: use the colour as written (sRGB); the older wizards were tuned with the linear value
  const S = 1024, col = new THREE.Color(base), Rr = rng(seed);
  if (exact) col.getRGB(col, THREE.SRGBColorSpace);   // r,g,b now hold the sRGB values the canvas expects
  const slubs = []; for (let k = 0; k < 220; k++) slubs.push([Rr() * S, Rr() * S, 10 + Rr() * 50]);
  const map = canvasTex(S, S, (c) => {
    const img = c.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = (y * S + x) * 4;
      const weave = ((x + y) & 1 ? 1.018 : 0.982) * (0.985 + 0.03 * Math.sin(y * 1.9));
      const k = weave * (0.955 + fbm(x / 120 + seed, y / 120, 3) * 0.09);
      d[i] = Math.min(255, col.r * 255 * k); d[i + 1] = Math.min(255, col.g * 255 * k); d[i + 2] = Math.min(255, col.b * 255 * k); d[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    for (const [x, y, L] of slubs) { c.strokeStyle = 'rgba(255,255,255,0.10)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(x, y); c.lineTo(x + L, y + (Rr() - 0.5) * 2); c.stroke(); }
  }, true, [3, 3]);
  const bump = canvasTex(S, S, (c) => {
    const img = c.createImageData(S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4; const v = 128 + ((x + y) & 1 ? 14 : -14) + Math.sin(y * 1.9) * 8; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; }
    c.putImageData(img, 0, 0);
  }, false, [3, 3]);
  return { map, bump };
}
// Embroidered band: borders + repeating flame scrolls in metallic thread
function embroidery(base, thread) {
  const b = '#' + new THREE.Color(base).getHexString(), th = new THREE.Color(thread);
  const gold = '#' + th.getHexString(), dark = '#' + th.clone().multiplyScalar(0.45).getHexString();
  const motif = (c, w, h, col, lw, ofs = 0) => {
    c.strokeStyle = col; c.lineCap = 'round'; c.lineJoin = 'round';
    c.lineWidth = lw; for (const y of [9, h - 9]) { c.beginPath(); c.moveTo(0, y + ofs); c.lineTo(w, y + ofs); c.stroke(); }
    c.lineWidth = lw * 0.5; for (const y of [17, h - 17]) { c.beginPath(); for (let x = 4; x < w; x += 10) { c.moveTo(x, y + ofs); c.arc(x, y + ofs, 1.2, 0, 7); } c.stroke(); }
    c.lineWidth = lw;
    for (let x0 = 0; x0 < w; x0 += 128) {
      const cx = x0 + 64, cy = h / 2 + ofs;
      c.beginPath(); c.moveTo(cx - 62, cy); c.bezierCurveTo(cx - 40, cy - 40, cx - 8, cy - 40, cx, cy); c.bezierCurveTo(cx + 8, cy + 40, cx + 40, cy + 40, cx + 62, cy); c.stroke();
      for (const sgn of [-1, 1]) { c.beginPath(); c.arc(cx + sgn * 34, cy - sgn * 14, 10, 0, Math.PI * 1.6); c.stroke(); }
      c.beginPath(); c.moveTo(cx - 10, cy - 4); c.quadraticCurveTo(cx - 14, cy - 26, cx, cy - 38); c.quadraticCurveTo(cx + 2, cy - 22, cx + 10, cy - 30); c.quadraticCurveTo(cx + 12, cy - 14, cx + 4, cy - 4); c.stroke();
    }
  };
  const map = canvasTex(1024, 128, (c, w, h) => {
    c.fillStyle = b; c.fillRect(0, 0, w, h);
    const img = c.getImageData(0, 0, w, h);
    for (let i = 0; i < img.data.length; i += 4) { const k = 0.85 + Math.random() * 0.25; img.data[i] *= k; img.data[i + 1] *= k; img.data[i + 2] *= k; }
    c.putImageData(img, 0, 0);
    motif(c, w, h, dark, 7, 1.5); motif(c, w, h, gold, 5);
  });
  const bump = canvasTex(1024, 128, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); motif(c, w, h, '#fff', 5); }, false);
  return new THREE.MeshStandardMaterial({ map, bumpMap: bump, bumpScale: 2.5, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide });
}
// Skin with mottling, flushed cheeks and nose, and age lines (sphere UV: front at u = 0.25)
function skinMaterial(color, old) {
  const lines = (c, W, H, col, a) => {
    c.strokeStyle = col; c.globalAlpha = a; c.lineCap = 'round';
    c.lineWidth = 1.6;
    for (const r of [0.315, 0.345, 0.375]) { c.beginPath(); c.moveTo(W * 0.19, H * (r + 0.01)); c.quadraticCurveTo(W * 0.25, H * (r - 0.008), W * 0.31, H * (r + 0.01)); c.stroke(); }
    c.lineWidth = 1.2;
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(W * (0.25 + s * 0.095), H * (0.465 + k * 0.012)); c.lineTo(W * (0.25 + s * 0.118), H * (0.455 + k * 0.022)); c.stroke(); }
      c.beginPath(); c.moveTo(W * (0.25 + s * 0.03), H * 0.575); c.quadraticCurveTo(W * (0.25 + s * 0.055), H * 0.62, W * (0.25 + s * 0.05), H * 0.67); c.stroke();
      c.beginPath(); c.moveTo(W * (0.25 + s * 0.035), H * 0.5); c.quadraticCurveTo(W * (0.25 + s * 0.06), H * 0.515, W * (0.25 + s * 0.085), H * 0.5); c.stroke();
    }
    c.lineWidth = 1.4; c.beginPath(); c.moveTo(W * 0.245, H * 0.41); c.lineTo(W * 0.247, H * 0.44); c.moveTo(W * 0.255, H * 0.41); c.lineTo(W * 0.253, H * 0.44); c.stroke();
    c.lineWidth = 1.1;
    for (const s of [-1, 1]) {
      for (let k = 0; k < 3; k++) { c.beginPath(); c.moveTo(W * (0.25 + s * 0.04), H * (0.485 + k * 0.008)); c.quadraticCurveTo(W * (0.25 + s * 0.065), H * (0.5 + k * 0.01), W * (0.25 + s * 0.09), H * (0.483 + k * 0.009)); c.stroke(); }
      for (let k = 0; k < 4; k++) { c.beginPath(); c.moveTo(W * (0.25 + s * (0.075 + k * 0.006)), H * 0.53); c.quadraticCurveTo(W * (0.25 + s * (0.08 + k * 0.006)), H * 0.56, W * (0.25 + s * (0.078 + k * 0.007)), H * 0.6); c.stroke(); }
    }
    for (const r of [0.29, 0.3, 0.33, 0.36, 0.39]) { c.lineWidth = 0.9; c.beginPath(); c.moveTo(W * 0.2, H * (r + 0.006)); c.quadraticCurveTo(W * 0.25, H * (r - 0.006), W * 0.3, H * (r + 0.006)); c.stroke(); }
    c.globalAlpha = 1;
  };
  const base = new THREE.Color(color);
  const map = canvasTex(1024, 512, (c, W, H) => {
    c.fillStyle = '#' + base.getHexString(); c.fillRect(0, 0, W, H);
    const img = c.getImageData(0, 0, W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; const k = 0.94 + fbm(x / 9, y / 9, 3) * 0.1; img.data[i] *= k; img.data[i + 1] *= k * 0.99; img.data[i + 2] *= k * 0.98; }
    c.putImageData(img, 0, 0);
    const blush = (u, v, r, a) => { const g = c.createRadialGradient(W * u, H * v, 0, W * u, H * v, W * r); g.addColorStop(0, `rgba(200,70,60,${a})`); g.addColorStop(1, 'rgba(200,70,60,0)'); c.fillStyle = g; c.fillRect(0, 0, W, H); };
    blush(0.19, 0.53, 0.04, 0.22); blush(0.31, 0.53, 0.04, 0.22); blush(0.25, 0.565, 0.018, 0.25); blush(0.25, 0.37, 0.05, 0.06);
    if (old) { c.fillStyle = 'rgba(120,70,40,0.35)'; for (let k = 0; k < 26; k++) { c.beginPath(); c.arc(W * (0.1 + Math.random() * 0.3), H * (0.05 + Math.random() * 0.22), 1.5 + Math.random() * 3, 0, 7); c.fill(); } }
    lines(c, W, H, 'rgba(150,90,70,1)', old ? 0.28 : 0.18);
  });
  const bump = canvasTex(1024, 512, (c, W, H) => { c.fillStyle = '#808080'; c.fillRect(0, 0, W, H); lines(c, W, H, '#404040', old ? 0.7 : 0.4); }, false);
  return new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 1.6, roughness: 0.55, sheen: 0.35, sheenRoughness: 0.6, sheenColor: new THREE.Color(0xffd8c0) });
}
// Reverse a geometry's faces and normals (used for linings seen from inside)
function flipped(geo) {
  const g = geo.clone();
  const idx = g.index.array;
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
  const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return g;
}
// Ribbon from two rails of points (left/right), uv u along length
function ribbon(left, right, uScale = 1) {
  const n = left.length, pos = [], uv = [], idx = [];
  let acc = 0;
  for (let i = 0; i < n; i++) {
    if (i) acc += left[i].distanceTo(left[i - 1]);
    pos.push(left[i].x, left[i].y, left[i].z, right[i].x, right[i].y, right[i].z);
    uv.push(acc * uScale, 0, acc * uScale, 1);
    if (i < n - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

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
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'uv1'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv1) g.setAttribute('uv1', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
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
function headGeometry(bald, fem = false, age = 1) {
  const fm = fem ? 0.55 : 1;   // softer, smaller features for the witch
  const R = 0.1;
  const g = new THREE.SphereGeometry(R, 160, 128);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const ny = y / R, nz = z / R;
    x *= 0.84; y *= 1.13; z *= 0.98;
    if (ny < 0) { const k = Math.pow(-ny, 1.4); x *= 1 - (fem ? 0.36 : 0.3) * k; if (nz > 0) z *= 1 - 0.06 * k; else z *= 1 - 0.25 * k; }
    if (nz < 0 && ny > -0.2) z *= 1.07;                      // occiput
    if (nz > 0.2) {
      const front = sm(0.2, 0.7, nz);
      for (const s of [-1, 1]) {                             // eye sockets & cheekbones
        z -= 0.011 * front * Math.exp(-(((x - s * 0.031) / 0.019) ** 2) - (((y - 0.012) / 0.014) ** 2));
        z += 0.005 * front * Math.exp(-(((x - s * 0.047) / 0.017) ** 2) - (((y + 0.014) / 0.014) ** 2));
      }
      z += 0.006 * fm * front * Math.exp(-(((y - 0.031) / 0.008) ** 2)) * sm(0.075, 0.02, Math.abs(x));   // brow ridge
      const ridge = Math.exp(-((x / 0.0105) ** 2));
      const along = sm(0.03, -0.022, y) * (y < -0.03 ? Math.exp(-(((y + 0.03) / 0.007) ** 2)) : 1);
      z += 0.021 * (fem ? 0.72 : 1) * front * ridge * along;                    // nose bridge -> tip
      z += 0.009 * (fem ? 0.75 : 1) * front * Math.exp(-((x / 0.017) ** 2) - (((y + 0.027) / 0.009) ** 2));   // tip & wings
      z -= 0.003 * front * Math.exp(-((x / 0.022) ** 2) - (((y + 0.052) / 0.004) ** 2));   // mouth line
      z += 0.004 * fm * front * Math.exp(-((x / 0.02) ** 2) - (((y + 0.082) / 0.012) ** 2));    // chin
      // ageing: eye bags, cheek hollows, nasolabial folds, forehead furrows, brow-to-nose creases
      for (const s of [-1, 1]) {
        z += 0.003 * age * front * Math.exp(-(((x - s * 0.031) / 0.015) ** 2) - (((y + 0.005) / 0.0055) ** 2));
        z -= 0.0016 * age * front * Math.exp(-(((x - s * 0.031) / 0.016) ** 2) - (((y + 0.0125) / 0.0028) ** 2));
        z -= 0.0028 * age * front * Math.exp(-(((x - s * 0.05) / 0.014) ** 2) - (((y + 0.04) / 0.016) ** 2));
        const ax = s * 0.018, ay = -0.024, bx = s * 0.034, by = -0.062;
        const vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
        const u = Math.max(0, Math.min(1, ((x - ax) * vx + (y - ay) * vy) / L2));
        const dd = Math.hypot(x - ax - vx * u, y - ay - vy * u);
        z -= 0.0018 * age * front * Math.exp(-((dd / 0.003) ** 2));
        z += 0.0012 * age * front * Math.exp(-(((dd - 0.006) / 0.004) ** 2)) * ((x - ax) * s > 0 ? 1 : 0);
        z -= 0.0016 * age * front * Math.exp(-(((x - s * 0.007) / 0.0022) ** 2) - (((y - 0.03) / 0.008) ** 2));
      }
      if (y > 0.04 && y < 0.085) z -= 0.0008 * age * front * Math.max(0, Math.sin((y - 0.04) / 0.011 * Math.PI * 2)) * sm(0.06, 0.02, Math.abs(x));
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

export function buildWizard3(look, opts = {}) {
  const weapon = opts.weapon || 'staff';
  const L = LOOKS[look];
  const R = rng(look === 'ember' ? 11 : look === 'halvard' ? 31 : 23);
  const kit = new Kit();

  const T = look === 'umbra';                    // the bald wizard with the monocle
  const F = look === 'sylva';                    // the witch: Corvin's cloak, Halvard's hat, female face
  const TC = T || F || look === 'noir' || look === 'mira' || look === 'rowan';   // Corvin's plain cloak family (no embroidery, belt or beard)
  const PB = look === 'pale';                     // the white-robed elder: Halvard's robe in white, steel staff, violet orb
  const DV = look === 'noir';                     // the dark lady: Corvin's cloak cut as a dress, long curly black hair
  const MO = look === 'mira';                     // the modern witch: Selene's head and curls (brown, shorter), no robe
  const FEM = F || DV || MO;
  const RW = look === 'rowan';                    // the young man: Mira's outfit, longer and much darker coat, short black hair, dark red scarf
  const OUT = MO || RW;
  const IR = look === 'iron';                     // the armoured one: Ignatius's coat in black (no embroidery), plate armour, closed spiked helm, black gloves                           // no robe: shirt, trousers and a knit coat
  const H = look === 'halvard' || TC || PB, HV = look === 'halvard' || PB, v3 = look !== 'frost', thin = FEM ? 0.84 : H ? 0.88 : 1;
  const wc1 = H ? cottonCloth(L.robe, 3, F || PB || OUT) : wornCloth(L.robe, 3), wc2 = H ? cottonCloth(L.robe2, 7, F || PB || OUT) : wornCloth(L.robe2, 7);
  const robe = new THREE.MeshPhysicalMaterial({ map: wc1.map, bumpMap: wc1.bump, bumpScale: H ? 0.5 : 1.6, roughness: H ? 0.95 : 0.86, sheen: IR ? 0.12 : TC ? 0.35 : 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(L.robe).lerp(new THREE.Color(0xffffff), IR ? 0.12 : TC ? 0.25 : 0.45), side: THREE.DoubleSide });
  const robe2 = IR ? new THREE.MeshStandardMaterial({ name: 'Mail', map: cloth(0x2e3035, 256, true), metalness: 0.75, roughness: 0.45 }) : new THREE.MeshPhysicalMaterial({ map: wc2.map, bumpMap: wc2.bump, bumpScale: H ? 0.5 : 1.6, roughness: 0.92, sheen: 0.8, sheenRoughness: 0.6, sheenColor: new THREE.Color(L.robe2).lerp(new THREE.Color(0xffffff), 0.4), side: THREE.DoubleSide });
  const trim = look === 'ember'
    ? new THREE.MeshStandardMaterial({ color: L.trim, metalness: 0.9, roughness: 0.38 })
    : new THREE.MeshStandardMaterial({ map: cloth(L.trim, 256, true), roughness: 1 });
  const skinFace = skinMaterial(L.skin, !T && !OUT);   // old faces get wrinkle lines (Corvin is the smooth one)
  const skin = new THREE.MeshStandardMaterial({ color: L.skin, roughness: 0.58 });
  const ash = new THREE.MeshStandardMaterial({ map: cloth(L.ash, 128, true), roughness: 0.75 });
  const band = embroidery(L.band, L.thread);
  const hair = new THREE.MeshStandardMaterial({ map: cloth(L.hair, 128, true), roughness: 0.75 });
  const brow = new THREE.MeshStandardMaterial({ map: cloth(L.brow, 128, true), roughness: 0.8 });
  const outer = robe.clone(); outer.side = THREE.FrontSide;
  const lining = new THREE.MeshPhysicalMaterial({ color: OUT ? new THREE.Color(L.robe).multiplyScalar(0.55).getHex() : IR ? 0x0d0d0f : look === 'ember' ? 0x6b4a1c : T ? 0x3a3c42 : F ? 0x24382c : H ? 0x9db8cf : 0x9aa8b8, roughness: 0.45, sheen: 1, sheenRoughness: 0.3, sheenColor: new THREE.Color(IR || OUT ? 0x2a2a30 : H ? 0xdff0ff : 0xffe2a8), side: OUT ? THREE.DoubleSide : THREE.FrontSide });   // the knit coats are seen from inside during a roll
  const edgeMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(L.robe).multiplyScalar(0.6), roughness: 0.8 });
  const cardMat = (col, seed) => new THREE.MeshPhysicalMaterial({ name: 'HairCards', map: hairCardTexture(col, seed), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55, sheen: RW ? 0.15 : DV ? 0.55 : MO ? 0.4 : 0.35, sheenRoughness: 0.4, sheenColor: new THREE.Color(DV || RW ? 0x6a6a7a : MO ? 0xb08c68 : 0xe8eef5), alphaToCoverage: true });   // black hair: a cool dark sheen instead of a silvery one
  const hairCards = cardMat(L.hair, 5), ashCards = cardMat(L.ash, 9);
  const combed = (rep, seed) => { const m = cardMat(L.hair, seed); m.map.repeat.set(rep, 1); m.alphaTest = 0.12; m.alphaToCoverage = false; return m; };
  const beardMass = combed(10, 13), scalp = combed(16, 17);
  scalp.alphaTest = 0.02;
  const lipMat = new THREE.MeshStandardMaterial({ color: L.lip, roughness: 0.45 });
  const mouthDark = new THREE.MeshStandardMaterial({ color: 0x2a1210, roughness: 0.6 });
  const armorTex = IR ? (() => {
    // magical plate: angular panel seams, chevron plates, rivets, and etched runes that glow faintly
    const Rr = rng(77);
    const seams = [], runes = [], rivets = [];
    for (let k = 0; k < 7; k++) { const y = 40 + k * 140 + Rr() * 30; seams.push(['chev', y, 30 + Rr() * 40]); }
    for (let k = 0; k < 10; k++) seams.push(['vert', 60 + Rr() * 900, Rr() * 1024, 80 + Rr() * 200]);
    for (let k = 0; k < 40; k++) rivets.push([Rr() * 1024, Rr() * 1024]);
    for (let k = 0; k < 18; k++) runes.push([60 + Rr() * 900, 60 + Rr() * 900, 14 + Rr() * 16, Math.floor(Rr() * 4)]);
    const draw = (mode) => canvasTex(1024, 1024, (c, W, Hh) => {
      if (mode === 'map') { c.fillStyle = '#5a5f67'; c.fillRect(0, 0, W, Hh); for (let k = 0; k < 2500; k++) { c.fillStyle = `rgba(${Rr() < 0.5 ? '255,255,255' : '0,0,0'},0.05)`; c.fillRect(Rr() * W, Rr() * Hh, 2 + Rr() * 30, 1 + Rr() * 2); } }
      else if (mode === 'bump') { c.fillStyle = '#808080'; c.fillRect(0, 0, W, Hh); }
      else { c.fillStyle = '#000'; c.fillRect(0, 0, W, Hh); }
      const seamCol = mode === 'map' ? '#24272c' : mode === 'bump' ? '#1a1a1a' : null;
      c.lineCap = 'round'; c.lineJoin = 'miter';
      if (seamCol) for (const sm2 of seams) {
        c.strokeStyle = seamCol; c.lineWidth = 5; c.beginPath();
        if (sm2[0] === 'chev') { const [, y, d] = sm2; c.moveTo(0, y); c.lineTo(W / 2, y + d); c.lineTo(W, y); }
        else { const [, x, y0, L2] = sm2; c.moveTo(x, y0); c.lineTo(x + 20, y0 + L2); }
        c.stroke();
        if (mode === 'map') { c.strokeStyle = '#8a9098'; c.lineWidth = 2; c.stroke(); }   // bright bevel along each seam
      }
      if (mode !== 'glow') for (const [x, y] of rivets) { c.fillStyle = mode === 'map' ? '#80868e' : '#e0e0e0'; c.beginPath(); c.arc(x, y, 5, 0, Math.PI * 2); c.fill(); }
    }, mode !== 'bump');
    return { map: draw('map'), bump: draw('bump'), glow: draw('glow') };
  })() : null;
  const armor = IR ? new THREE.MeshStandardMaterial({ name: 'Armor', map: armorTex.map, bumpMap: armorTex.bump, bumpScale: 4, metalness: 0.88, roughness: 0.26 }) : null;
  const emberMat = IR ? new THREE.MeshStandardMaterial({ name: 'EmberGlow', color: 0x1a0000, emissive: 0x5a0406, emissiveIntensity: 1.6, roughness: 0.6 }) : null;   // dark red fire inside the armour
  const glove = IR ? new THREE.MeshStandardMaterial({ name: 'Gauntlets', map: armorTex.map, bumpMap: armorTex.bump, bumpScale: 2, color: 0x9aa0a8, metalness: 0.9, roughness: 0.25 }) : null;
  const leather = IR ? armor : new THREE.MeshStandardMaterial({ color: L.leather, roughness: 0.65 });
  const wood = new THREE.MeshStandardMaterial({ map: cloth(L.wood, 128, true), roughness: 0.75 });
  const metal = new THREE.MeshStandardMaterial({ color: look === 'ember' ? 0xc8a050 : 0xb8c4d0, metalness: 0.95, roughness: 0.3 });
  const white = new THREE.MeshPhysicalMaterial({ color: 0xeee6dc, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03 });
  const iris = new THREE.MeshStandardMaterial({ color: L.iris, roughness: 0.2 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x0a0807, roughness: 0.2 });
  const glow = new THREE.MeshStandardMaterial({ name: 'Glow', color: 0x000000, emissive: L.glow, emissiveIntensity: 4, roughness: 0.2 });
  const crystal = new THREE.MeshStandardMaterial({ name: 'GlowCrystal', color: look === 'pale' ? 0xe0d0ff : 0xcdeeff, emissive: L.glow, emissiveIntensity: 1.4, roughness: 0.08, metalness: 0.1, flatShading: true });

  const root = new THREE.Group(); root.name = 'Wizard';
  const body = new THREE.Group(); body.name = 'Body'; root.add(body);

  // ---------- robe ----------
  const prof = [[0.33, 0], [0.325, 0.06], [0.29, 0.34], [0.245, 0.66], [0.205, 0.94], [0.192, 1.02], [0.2, 1.16], [0.205, 1.27], [0.19, 1.37], [0.15, 1.45], [0.085, 1.515], [0.055, 1.545]]
    .map(([r, y]) => new THREE.Vector2(r * (y < 1.5 ? thin : 1) * (DV ? 1 - 0.08 * Math.exp(-(((y - 1.04) / 0.12) ** 2)) : 1), y));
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
      const shf = 1 + 0.32 * Math.exp(-(((y - 1.41) / 0.09) ** 2)) * Math.pow(Math.abs(Math.sin(a)), 1.5);
      p.setXYZ(i, Math.sin(a) * r * shf, y, Math.cos(a) * r * zs);
    }
    robeGeo.computeVertexNormals();
  }
  withSway(robeGeo, (x, y) => [0.6 * Math.pow(sm(0.7, 0.0, y), 1.3), 2]);
  if (!OUT && !IR) kit.add(body, v3 ? robe2 : robe, robeGeo);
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
  if (!v3) kit.add(body, robe2, panel);
  if (!v3) for (const s of [-1, 1]) {   // trim edges of the opening + V collar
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

  // belt, buckle, strap, pouch
  if (!v3) kit.add(body, leather, new THREE.TorusGeometry(0.197, 0.017, 8, 64), M(V(0, 1.0, 0), [Math.PI / 2, 0, 0], [1, 0.72, 0.6]));
  if (!TC && !IR) {
  kit.add(body, metal, new THREE.BoxGeometry(0.06, 0.05, 0.012), M(V(0, 1.0, 0.142)));
  kit.add(body, leather, tube([V(0.015, 0.98, 0.145), V(0.02, 0.88, 0.16), V(0.012, 0.76, 0.18)], taper(0.012, 0.008), 5, 10), M(null, null, [1, 1, 1]));
  kit.add(body, leather, new THREE.CapsuleGeometry(0.035, 0.04, 6, 12), M(V(-0.17, 0.9, 0.08), [0, 0.5, 0.1], [1, 1, 0.55]));
  kit.add(body, metal, new THREE.SphereGeometry(0.008, 8, 6), M(V(-0.155, 0.93, 0.11)));
  }
  // ---------- leg joints for walking. Trousers/armour: LegL/R (hip) > ShinL/R (knee) > FootL/R (ankle). Robes: FootL/R only.
  const LEGGED = OUT || IR;
  const joints = {};
  const absOf = g => { const v = V(0, 0, 0); for (let o = g; o && o !== body; o = o.parent) v.add(o.position); return v; };
  const addAt = (g, mat, geo, m) => { const a = absOf(g); kit.add(g, mat, geo, new THREE.Matrix4().makeTranslation(-a.x, -a.y, -a.z).multiply(m || new THREE.Matrix4())); };
  const legJ = (s) => {
    const k = s > 0 ? 'L' : 'R';
    if (joints[k]) return joints[k];
    const J = {};
    if (LEGGED) {
      J.hip = new THREE.Group(); J.hip.name = 'Leg' + k; J.hip.position.set(s * (IR ? 0.082 : 0.07), 0.93, 0); body.add(J.hip);
      J.shin = new THREE.Group(); J.shin.name = 'Shin' + k; J.shin.position.set(0, -0.455, 0.01); J.hip.add(J.shin);
      J.foot = new THREE.Group(); J.foot.name = 'Foot' + k; J.foot.position.set(0, -0.405, -0.005); J.shin.add(J.foot);
    } else {
      J.foot = new THREE.Group(); J.foot.name = 'Foot' + k; J.foot.position.set(s * 0.085, 0.07, 0.15); body.add(J.foot);
    }
    return (joints[k] = J);
  };
  // boots peeking from the hem
  if (T || PB || DV || OUT || IR) {
    // signature leather shoes (white; black for the dark lady), pointed toes poking well out from the hem
    const shoeMat = IR ? glove : new THREE.MeshPhysicalMaterial({ name: DV || OUT ? 'BlackShoes' : 'WhiteShoes', color: DV || OUT ? 0x141214 : 0xf6f4f0, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.25 });
    for (const s of [-1, 1]) {
      const g = new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI / 2);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (z > 0) p.setZ(i, z * (1 + 0.25 * z)); p.setY(i, p.getY(i) * (1 - 0.2 * Math.max(0, z))); }
      g.computeVertexNormals();
      const sz = OUT || IR ? 0.06 : 0.2;   // under the trouser legs for the modern witch, poking from the hem for the robed ones
      const sx = OUT ? 0.075 : 0.085;
      const F = legJ(s).foot;
      addAt(F, shoeMat, g, M(V(s * sx, 0.0, sz), [0, s * 0.1, 0], [0.058, 0.07, 0.14]));
      addAt(F, shoeMat, new THREE.CylinderGeometry(0.056, 0.06, 0.012, 24), M(V(s * sx, 0.006, sz + 0.015), [0, s * 0.1, 0], [1, 1, 2.1]));
    }
  } else for (const s of [-1, 1]) {
    addAt(legJ(s).foot, leather, new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), M(V(s * 0.085, 0.0, 0.2), [0, s * 0.08, 0], [0.055, 0.06, 0.11]));
  }

  // ---------- head ----------
  const head = new THREE.Group(); head.name = 'Head'; head.position.y = 1.655; body.add(head);
  kit.add(body, IR ? armor : skin, new THREE.CylinderGeometry(0.042, 0.05, 0.12, 16), M(V(0, 1.57, -0.005)));
  if (!IR) kit.add(head, skinFace, headGeometry(false, FEM, DV ? 0.85 : OUT ? 0.0 : 1));
  if (!IR) for (const s of [-1, 1]) {
    // ears
    const ear = new THREE.SphereGeometry(0.022, 16, 12);
    const ep = ear.attributes.position;
    for (let i = 0; i < ep.count; i++) { const x = ep.getX(i); if (x * s < 0) ep.setX(i, x * 0.3); }
    ear.computeVertexNormals();
    kit.add(head, skin, ear, M(V(s * 0.08, -0.004, -0.008), [0, s * 0.35, 0], [0.5, 1.25, 0.8]));
    // eyes: ball, iris, pupil, lids
    const ec = V(s * 0.031, 0.011, 0.0715);
    kit.add(head, white, new THREE.SphereGeometry(0.0115, 16, 12), M(ec));
    kit.add(head, iris, new THREE.CircleGeometry(0.0074, 18), M(V(ec.x, ec.y - 0.001, ec.z + 0.0119)));
    kit.add(head, dark, new THREE.CircleGeometry(0.0032, 12), M(V(ec.x, ec.y - 0.001, ec.z + 0.0121)));
    kit.add(head, skin, new THREE.SphereGeometry(0.0124, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), M(ec, [0.22, 0, 0]));
    kit.add(head, skin, new THREE.SphereGeometry(0.0123, 16, 6, 0, Math.PI * 2, Math.PI * 0.78, Math.PI * 0.22), M(ec, [-0.2, 0, 0]));
    { // upper-lid crease and lashes
      const lid = []; for (let k = 0; k <= 10; k++) { const u = k / 10 * 2 - 1; lid.push(V(ec.x + u * 0.0118, ec.y + 0.0062 - u * u * 0.0045, ec.z + 0.0105 - u * u * 0.006)); }
      kit.add(head, skin, tube(lid.map(p => p.clone().add(V(0, 0.0032, -0.001))), () => 0.0016, 5, 16));
      const lash = new THREE.MeshStandardMaterial({ color: DV || RW ? 0x0c0a09 : MO ? 0x1e140c : F ? 0x3a3532 : 0xd8d2c8, roughness: 0.8 });
      kit.add(head, lash, tube(lid.map(p => p.clone().add(V(0, -0.0005, 0.0008))), () => FEM ? 0.0011 : 0.0007, 4, 16));
    }
    if (T && s < 0) {
      const rim = new THREE.MeshPhysicalMaterial({ name: 'MonocleRim', color: 0xf4f2ee, roughness: 0.3, clearcoat: 0.8 });
      const glass = new THREE.MeshPhysicalMaterial({ name: 'MonocleGlass', color: 0xffffff, roughness: 0.02, metalness: 0, transparent: true, opacity: 0.18, clearcoat: 1 });
      const mc = V(ec.x, ec.y - 0.001, ec.z + 0.021);
      kit.add(head, rim, new THREE.TorusGeometry(0.0165, 0.0021, 8, 40), M(mc));
      kit.add(head, glass, new THREE.CircleGeometry(0.0162, 32), M(mc.clone().add(V(0, 0, 0.0004))));
    }
    // eyebrows: a tapered mass plus loose hairs (none for the bald wizard)
    if (!T) {
    const bpts = [V(s * 0.011, 0.03, 0.1), V(s * 0.03, 0.036, 0.096), V(s * 0.048, 0.033, 0.086), V(s * 0.062, 0.025, 0.07)];
    kit.add(head, brow, tube(bpts, t => 0.0062 * (1 - t * 0.5) * (FEM ? 0.38 : RW ? 0.8 : T ? 0.75 : v3 ? 1.2 : 1), 8, 16, 0.3, s * 5));
    for (let k = 0; k < (FEM || RW ? 0 : 16); k++) {
      const u = R(), p0 = new THREE.CatmullRomCurve3(bpts).getPointAt(u).add(V(0, (R() - 0.5) * 0.004, 0.002));
      const len = (v3 ? 0.012 : 0.02) * (0.6 + R() * 0.8);
      kit.add(head, brow, tube([p0, p0.clone().add(V(s * len * 0.7, len * (0.25 + (R() - 0.5) * 0.5), 0.003)), p0.clone().add(V(s * len * 1.2, len * (v3 ? 0.3 : -0.25), 0.001))], taper(0.0022, 0.0006), 5, 4));
    }
    }
  }

  // hair & beard (strands)
  const strand = (pts, r0, r1, mat = hair, seg = 10) => kit.add(head, mat, tube(pts, taper(r0, r1, 0.9), 5, seg, 0.15, R() * 9));
  // lips and mouth, visible between moustache and beard
  if (!IR) {
    const lipPts = (y, zOff, w) => { const pts = []; for (let k = 0; k <= 8; k++) { const u = k / 8 * 2 - 1, x = u * w; const p = headPt(y + Math.abs(u) * 0.003, Math.asin(Math.max(-1, Math.min(1, x / 0.075))), 0.0); p.z += zOff - Math.abs(u) * 0.004; pts.push(p); } return pts; };
    kit.add(head, lipMat, tube(lipPts(-0.049, 0.007, 0.021), t => 0.0042 * (FEM ? 1.08 : 1) * Math.sin(Math.PI * (0.08 + 0.84 * t)), 8, 20));
    kit.add(head, lipMat, tube(lipPts(-0.059, 0.008, 0.018), t => 0.0052 * (FEM ? 1.15 : 1) * Math.sin(Math.PI * (0.08 + 0.84 * t)), 8, 20));
    kit.add(head, mouthDark, tube(lipPts(-0.0535, 0.0035, 0.02), t => 0.0022 * Math.sin(Math.PI * (0.05 + 0.9 * t)), 6, 16));
  }
  // mustache
  for (const s of [-1, 1]) for (let k = 0; k < 7; k++) {
    const o = k * 0.003;
    const mp = [V(s * 0.004, -0.037 - o * 0.3, 0.1), V(s * 0.02, -0.04 - o * 0.6, 0.098), V(s * 0.034, -0.05 - o, 0.088), V(s * 0.044, -0.07 - o * 2, 0.076), V(s * 0.05, -0.095 - o * 3, 0.07)];
    if (TC || IR) { /* clean-shaven */ }
    else if (v3) kit.add(head, hairCards, hairCard(mp, 0.012, 0.004, p => V(p.x * 0.6, 0.15, p.z).normalize(), 1, 2, 0));
    else if (!T) strand(mp, 0.005, 0.0012, hair, 10);
  }
  if (v3) {
    const bf = PB ? 1.2 : HV ? 0.6 : 1;   // Halvard's beard is 40% shorter; the elder's is longer than Ignatius'
    if (!TC && !IR) {
    // long full beard: shaped mass + copper and ash strands, ending in two braids
    const bm = new THREE.SphereGeometry(0.1, 48, 36, 0, Math.PI * 2, Math.PI * 0.6, Math.PI * 0.4);
    { const mp = bm.attributes.position;
      for (let i = 0; i < mp.count; i++) {
        let x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i); const k2 = Math.max(0, -y / 0.1);
        x *= 0.88 * (1 - 0.42 * k2 * k2); const yn = y * 4.4 * bf - 0.005;
        z = (z > 0 ? z * (1 + 0.15 * k2) : z * 0.55) + Math.max(0, -yn - 0.06) * 0.5;
        const n = noise3(x * 50, yn * 20, z * 50) - 0.5;
        let yn2 = yn; const nx = Math.exp(-((x / 0.034) ** 2)); if (z > 0.03 && yn > -0.072) yn2 = yn - (yn + 0.072) * nx;
        mp.setXYZ(i, x * (1 + n * 0.12), yn2, z * (1 + n * 0.06));
      }
      bm.computeVertexNormals(); }
    withSway(bm, (x, y) => [sm(-0.06, -0.44 * bf, y) * 0.8, 1]);
    kit.add(head, beardMass, bm);
    for (let k = 0; k < 340; k++) {
      const a = k >= 270 ? (R() - 0.5) * 0.8 : (R() - 0.5) * 2.9; let y = -0.015 - R() * 0.08; if (Math.abs(a) < 0.55) y = Math.min(y, -0.07 - R() * 0.025);
      const r0 = headPt(y, a, -0.003);
      const side = Math.sin(a), cen = 1 - Math.abs(side);
      const L2 = (0.16 + cen * 0.32 + R() * 0.06) * bf;
      const mid = r0.clone().add(V(side * 0.025, -L2 * 0.4, 0.06 + 0.06 * cen));
      const end = V(side * 0.04 * (0.5 + R() * 0.6), r0.y - L2, 0.1 + cen * 0.16 + R() * 0.025);
      kit.add(head, R() < 0.18 ? ashCards : hairCards, hairCard([r0, mid, end], 0.016 + R() * 0.01, 0.007, p => V(p.x, 0, p.z + 0.03).normalize(), 1, 1.4, 0));
    }
    // long white hair: a sculpted cap following the skull, then strands flowing back over the collar
    {
      const cap = new THREE.SphereGeometry(0.1, 64, 40, 0, Math.PI * 2, 0, Math.PI * 0.66);
      const cp = cap.attributes.position;
      for (let i = 0; i < cp.count; i++) {
        let x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
        const nz = z / 0.1;
        x *= 0.84 * 1.075; y *= 1.13 * 1.05; z *= 0.98 * 1.07;
        if (nz < 0) z *= 1.07;
        if (nz > 0.35 && y < 0.06) { const k = sm(0.35, 0.8, nz); y = y + (0.06 - y) * k * 0.92; z -= 0.004 * k; }   // hairline above the forehead
        if (nz > -0.2 && nz <= 0.35 && y < 0.0) { const k = sm(-0.2, 0.35, nz); y = y + (0.0 - y) * k * 0.6; }        // clear the ears
        const n = noise3(x * 70, y * 70, z * 70) - 0.5;
        cp.setXYZ(i, x * (1 + n * 0.03), y, z * (1 + n * 0.03));
      }
      cap.computeVertexNormals();
      kit.add(head, scalp, cap);
      kit.add(head, hair, cap.clone().scale(0.985, 0.985, 0.985));
    }
    for (let k = 0; k < 280; k++) {
      const back = R() < 0.72;
      const a = back ? Math.PI * (0.55 + R() * 0.9) * (R() < 0.5 ? 1 : -1) : (0.9 + R() * 0.6) * (R() < 0.5 ? 1 : -1);
      const sx = Math.sin(a), cz = Math.cos(a);
      const r0 = V(sx * 0.03 * R(), 0.118, -0.01 + cz * 0.02);           // from the crown
      const r1 = headPt(0.07, a * 0.8, 0.008);
      const r2 = headPt(0.0, a, 0.012);
      const len = (0.46 + R() * 0.16) * (PB ? 1.35 : 1);
      const fall = back
        ? V(sx * 0.1, -len, -0.21 - Math.abs(cz) * 0.04 - R() * 0.03)
        : V(Math.sign(sx) * (0.12 + R() * 0.04), -len * 0.8, 0.07 + R() * 0.05);
      const r3 = V(r2.x * 1.15 + fall.x * 0.4, -0.12, Math.min(r2.z, back ? -0.11 : 0.03) + (back ? -0.03 : 0));
      const r4 = back ? V(fall.x * 0.85, -0.28, -0.175 - Math.abs(cz) * 0.03) : V(fall.x * 0.95, -0.26, 0.04);
      kit.add(head, R() < 0.22 ? ashCards : hairCards, hairCard([r0, r1, r2, r3, r4, fall], 0.022 + R() * 0.012, 0.012, p => V(p.x, Math.max(0, p.y) * 0.8, p.z - 0.01).normalize(), 0, 1.6, 0));
    }
    }
    // bronze circlet with ember gem (Ignatius only)
    if (!H && !T && !IR) kit.add(head, trim, new THREE.TorusGeometry(1, 0.06, 8, 64), M(V(0, 0.062, -0.004), [Math.PI / 2 - 0.14, 0, 0], [0.092, 0.106, 0.092]));
    if (!H && !T && !IR) kit.add(head, glow, new THREE.OctahedronGeometry(0.012), M(V(0, 0.08, 0.1), [0, 0, 0], [1, 1.4, 0.6]));
  } else {
    // full long beard: a shaped mass under many strands
    const bm = new THREE.SphereGeometry(0.1, 40, 30, 0, Math.PI * 2, Math.PI * 0.6, Math.PI * 0.4);
    { const mp = bm.attributes.position; for (let i = 0; i < mp.count; i++) { let x = mp.getX(i), y = mp.getY(i), z = mp.getZ(i); const k2 = -y / 0.1; x *= 0.86 * (1 - 0.35 * k2); y = y * 2.6 - 0.01; z = (z > 0 ? z * (1 + 0.25 * k2) + 0.012 * k2 : z * 0.6) ; const n = noise3(x * 50, y * 20, z * 50) - 0.5; const yn = y; let yn2 = yn; const nx = Math.exp(-((x / 0.034) ** 2)); if (z > 0.03 && yn > -0.072) yn2 = yn - (yn + 0.072) * nx; mp.setXYZ(i, x * (1 + n * 0.1), yn2, z * (1 + n * 0.1)); } bm.computeVertexNormals(); }
    kit.add(head, hair, bm);
    for (let k = 0; k < 180; k++) {
      const a = (R() - 0.5) * 2.9; let y = -0.015 - R() * 0.08; if (Math.abs(a) < 0.55) y = Math.min(y, -0.07 - R() * 0.02);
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
  } else if (!OUT) {
    // ember: long open coat-robe with embroidered lapels and collar over a charcoal under-robe
    const profR = y => { for (let i = 1; i < prof.length; i++) if (y <= prof[i].y) { const p0 = prof[i - 1], p1 = prof[i]; return p0.x + (p1.x - p0.x) * (y - p0.y) / (p1.y - p0.y); } return prof[prof.length - 1].x; };
    const zsF = y => y > 0.95 ? 0.7 : 0.7 + 0.15 * sm(0.95, 0.4, y);
    const keys = [[0.02, 0.44], [0.6, 0.36], [0.98, 0.28], [1.2, 0.27], [1.36, 0.36], [1.46, 0.56], [1.53, 0.62]];
    const aE = y => { if (H) return 0; for (let i = 1; i < keys.length; i++) if (y <= keys[i][0]) { const [y0, a0] = keys[i - 1], [y1, a1] = keys[i]; return a0 + (a1 - a0) * sm(0, 1, (y - y0) / (y1 - y0)); } return keys[keys.length - 1][1]; };
    const rC = y => profR(Math.min(y, 1.53)) + (0.016 + 0.03 * sm(0.95, 0.05, y)) * thin;
    const P = (a, y, extra = 0, fold = true) => {
      let r = rC(y) + extra;
      if (fold) { const amp = (H ? 0.095 : 0.075) * Math.pow(Math.max(0, 1 - y / 1.05), 1.05); r *= 1 + amp * (Math.pow(0.5 + 0.5 * Math.sin(a * (H ? 11 : 8) + 0.6 * Math.sin(a * 3) + y * 0.8), 2.4) - 0.3) + 0.012 * Math.sin(a * 19 + y * 6) * Math.max(0, 1 - y / 1.2) + 0.01 * Math.sin(a * 13 - y * 4) * sm(0.9, 1.3, y) * sm(1.45, 1.3, y) + (noise3(Math.sin(a) * 3, y * 3, Math.cos(a) * 3) - 0.5) * 0.03; }
      const shf = 1 + 0.32 * Math.exp(-(((y - 1.41) / 0.09) ** 2)) * Math.pow(Math.abs(Math.sin(a)), 1.5);
      return V(Math.sin(a) * r * shf, y, Math.cos(a) * r * zsF(y));
    };
    const neckCut = a => { const da = Math.min(Math.abs(a), Math.abs(Math.PI * 2 - a)); return 1.425 + 0.105 * Math.pow(Math.min(1, da / 0.55), 1.7); };   // the dress's small scooped neckline
    { // coat body
      const rows = 70, cols = 80, pos = [], uv = [], idx = [];
      for (let j = 0; j <= rows; j++) {
        const y = 0.015 + (1.53 - 0.015) * j / rows, e = aE(y);
        for (let i = 0; i <= cols; i++) {
          const a = e + (Math.PI * 2 - 2 * e) * i / cols;
          const p = P(a, y);
          if (j === 0) p.y += 0.012 * Math.sin(a * 8) + 0.008 + (noise3(a * 4, 3.3, 1.1) - 0.5) * 0.03;
          if (j === 1) p.y += (noise3(a * 4, 3.3, 1.1) - 0.5) * 0.012;
          if (DV && y > neckCut(a)) p.copy(P(a, neckCut(a)));
          pos.push(p.x, p.y, p.z); uv.push(i / cols * 3, y * 2);
        }
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a0 = j * (cols + 1) + i, a1 = a0 + cols + 1; idx.push(a0, a0 + 1, a1, a0 + 1, a1 + 1, a1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      const gs = withSway(g, (x, y) => [Math.pow(sm(0.8, 0.0, y), 1.2), 2]);
      kit.add(body, outer, gs);
      kit.add(body, lining, flipped(gs));
      // rolled edges give the cloth thickness: down both front edges and round the hem
      if (!H) for (const s2 of [-1, 1]) {
        const ep = []; for (let j = 0; j <= 40; j++) { const y = 0.02 + 1.5 * j / 40; ep.push(P(s2 * aE(y), y, 0.002)); }
        kit.add(body, edgeMat, withSway(tube(ep, () => 0.0055, 6, 80), (x, y) => [Math.pow(sm(0.8, 0.0, y), 1.2), 2]));
      }
      const hp = []; const e0 = aE(0.03);
      for (let i = 0; i <= 120; i++) { const a = e0 + (Math.PI * 2 - 2 * e0) * i / 120; const p = P(a, 0.015, 0.002); p.y += 0.012 * Math.sin(a * 8) + 0.008 + (noise3(a * 4, 3.3, 1.1) - 0.5) * 0.03; hp.push(p); }
      kit.add(body, edgeMat, withSway(tube(hp, () => 0.006, 6, 240), () => [1, 2]));
      if (DV) {
        // skin of the upper chest, just under the cloth, and a rolled edge along the neckline
        const cols2 = 30, rows2 = 12, sp2 = [], si2 = [];
        for (let j = 0; j <= rows2; j++) for (let i = 0; i <= cols2; i++) { const a = -0.7 + 1.4 * i / cols2, y = 1.37 + 0.155 * j / rows2; const q = P(a, y, -0.006, false); sp2.push(q.x, q.y, q.z); }
        for (let j = 0; j < rows2; j++) for (let i = 0; i < cols2; i++) { const a0 = j * (cols2 + 1) + i, a1 = a0 + cols2 + 1; si2.push(a0, a0 + 1, a1, a0 + 1, a1 + 1, a1); }
        const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(sp2, 3)); cg.setIndex(si2); cg.computeVertexNormals();
        cg.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(sp2.length / 3 * 2), 2));
        kit.add(body, skin, cg);
        const np = []; for (let k = 0; k <= 40; k++) { const a = -0.55 + 1.1 * k / 40; np.push(P(a, neckCut(a), 0.0015)); }
        kit.add(body, edgeMat, tube(np, () => 0.0045, 6, 60));
        // black necklace with a violet stone, lying on the skin of the neckline
        const cordMat = new THREE.MeshStandardMaterial({ name: 'BlackCord', color: 0x0d0c0e, roughness: 0.35, metalness: 0.3 });
        const cord = [];
        for (let k = 0; k < 48; k++) {
          const a = -Math.PI + Math.PI * 2 * k / 48, y = 1.537 - 0.082 * Math.pow(Math.max(0, Math.cos(a)), 2.5);
          const q = P(a, Math.min(y, 1.53), -0.0035, false); q.y = y;
          const rr = Math.hypot(q.x, q.z), want = Math.max(rr, 0.053);
          q.x *= want / rr; q.z *= want / rr; cord.push(q);
        }
        kit.add(body, cordMat, tube(cord, () => 0.0019, 5, 120, 0, 0, true));
        const pc = P(0, 1.452, -0.001, false);
        kit.add(body, cordMat, new THREE.TorusGeometry(0.0085, 0.0018, 6, 20), M(pc.clone().add(V(0, 0.001, 0.001))));
        const stoneMat = new THREE.MeshPhysicalMaterial({ name: 'VioletStone', color: 0x8d55e0, emissive: 0x3a1670, emissiveIntensity: 0.6, roughness: 0.08, clearcoat: 1, flatShading: true });
        kit.add(body, stoneMat, new THREE.OctahedronGeometry(0.0085, 0), M(pc.clone().add(V(0, -0.0005, 0.0035)), [0, Math.PI / 4, 0], [0.85, 1.25, 0.6]));
      }
    }
    if (IR) {
      // breastplate, gorget and layered waist plates (faulds) under the open black coat
      const plate = (y0, y1, a0, a1, extra, rows = 24, cols = 48) => {
        const pos = [], uv = [], idx = [];
        for (let j = 0; j <= rows; j++) { const y = y0 + (y1 - y0) * j / rows;
          for (let i = 0; i <= cols; i++) { const a = a0 + (a1 - a0) * i / cols; const r = profR(Math.min(y, 1.53)) * thin + extra(a, y);
            const chest = 1 + 0.06 * Math.max(0, Math.cos(a)) * Math.exp(-(((y - 1.28) / 0.1) ** 2));
            pos.push(Math.sin(a) * r * chest, y, Math.cos(a) * r * chest * zsF(y) + 0.004); uv.push(i / cols, (y - y0) / (y1 - y0)); } }
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const q0 = j * (cols + 1) + i, q1 = q0 + cols + 1; idx.push(q0, q0 + 1, q1, q0 + 1, q1 + 1, q1); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g;
      };
      kit.add(body, armor, plate(0.95, 1.5, -1.25, 1.25, (a, y) => 0.012 + 0.006 * Math.exp(-((a / 0.05) ** 2))));   // breastplate with a centre ridge
      kit.add(body, armor, plate(0.84, 0.97, -Math.PI, Math.PI, () => 0.01, 8, 64));   // hip plate, all round
      // sculpted relief: domed pectoral plates, overlapping abdominal lames, a raised spine ridge, rims and rivets
      const bell = (u) => Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, u)))), 0.45);
      const surf = (a, y, extra) => { const r = profR(Math.min(y, 1.53)) * thin + extra; const chest = 1 + 0.06 * Math.max(0, Math.cos(a)) * Math.exp(-(((y - 1.28) / 0.1) ** 2)); return V(Math.sin(a) * r * chest, y, Math.cos(a) * r * chest * zsF(y) + 0.004); };
      for (const s2 of [-1, 1]) {
        const a0 = s2 > 0 ? 0.09 : -1.05, a1 = s2 > 0 ? 1.05 : -0.09, y0 = 1.21, y1 = 1.45;
        kit.add(body, armor, plate(y0, y1, a0, a1, (a, y) => 0.014 + 0.03 * bell((a - a0) / (a1 - a0)) * bell((y - y0) / (y1 - y0)), 20, 30));
        const rim = []; for (let k = 0; k <= 30; k++) { const u = k / 30; rim.push(surf(a0 + (a1 - a0) * u, y0 + 0.004, 0.02)); }
        kit.add(body, armor, tube(rim, () => 0.006, 6, 40));
        kit.add(body, emberMat, tube(rim.map(q => q.clone().add(V(0, -0.008, -0.003))), () => 0.003, 5, 40));
        for (let k = 0; k < 5; k++) kit.add(body, armor, new THREE.SphereGeometry(0.006, 10, 8), M(surf(a0 + (a1 - a0) * (0.1 + k * 0.2), y0 + 0.02, 0.026)));
        for (let k = 0; k < 3; k++) {   // angled ribs on the flanks
          const yy = 1.05 + k * 0.06; const pts = [surf(s2 * 0.85, yy, 0.02), surf(s2 * 1.15, yy + 0.05, 0.022)];
          kit.add(body, armor, tube(pts, () => 0.007, 6, 6));
        }
      }
      for (let k = 0; k < 4; k++) {   // abdominal lames, each overlapping the one below
        const y0 = 0.97 + k * 0.058, y1 = y0 + 0.064;
        kit.add(body, armor, plate(y0, y1, -1.0, 1.0, (a, y) => 0.016 + 0.014 * (y1 - y) / (y1 - y0) * bell((a + 1) / 2), 8, 40));
        const edge = []; for (let i = 0; i <= 30; i++) { const a = -1 + 2 * i / 30; edge.push(surf(a, y0 + 0.002, 0.016 + 0.014 * bell((a + 1) / 2))); }
        kit.add(body, armor, tube(edge, () => 0.004, 5, 40));
        kit.add(body, emberMat, tube(edge.map(q => q.clone().add(V(0, -0.006, -0.004))), () => 0.0028, 5, 40));   // glowing seam under each lame
      }
      { const sp3 = []; for (let k = 0; k <= 20; k++) { const y = 0.98 + 0.48 * k / 20; sp3.push(surf(0, y, 0.036 + 0.008 * Math.sin(k / 20 * Math.PI))); }
        kit.add(body, armor, tube(sp3, t => 0.009 - 0.003 * t, 6, 30));
        for (const s2 of [-1, 1]) kit.add(body, emberMat, tube(sp3.map(q => q.clone().add(V(s2 * 0.012, 0, -0.006))), () => 0.0022, 4, 30)); }   // spine ridge with glowing edges
      for (const y of [1.505, 1.545]) kit.add(body, armor, new THREE.TorusGeometry(0.075 - (y - 1.5) * 0.4, 0.006, 6, 32), M(V(0, y, 0), [Math.PI / 2, 0, 0], [1, 0.85, 1]));   // gorget rims
      for (const s2 of [-1, 1]) {   // armoured trousers: plated legs with knee guards
        const J = legJ(s2), rY = y => 0.074 - 0.022 * (0.94 - y) / 0.89;
        addAt(J.hip, armor, tube([V(s2 * 0.08, 0.96, 0), V(s2 * 0.082, 0.72, 0.006), V(s2 * 0.084, 0.47, 0.012)], t => rY(0.96 - 0.49 * t), 16, 24, 0.0, 0));
        addAt(J.shin, armor, tube([V(s2 * 0.084, 0.5, 0.012), V(s2 * 0.085, 0.22, 0.006), V(s2 * 0.086, 0.05, 0.01)], t => rY(0.5 - 0.45 * t), 16, 24, 0.0, 0));
        addAt(J.shin, armor, new THREE.SphereGeometry(rY(0.475), 18, 12), M(V(s2 * 0.084, 0.475, 0.012)));
        const knee = new THREE.SphereGeometry(0.05, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.55); knee.scale(1, 1.3, 0.7);
        addAt(J.shin, armor, knee, M(V(s2 * 0.085, 0.47, 0.06), [Math.PI / 2 - 0.2, 0, 0]));
        for (const y of [0.9, 0.84, 0.78, 0.72, 0.66, 0.6, 0.36, 0.3, 0.24, 0.12]) { const LG = y > 0.5 ? J.hip : J.shin; addAt(LG, armor, new THREE.TorusGeometry(0.073 - (0.92 - y) * 0.03, 0.006, 6, 28), M(V(s2 * 0.084, y, 0.008 + 0.01 * Math.sin(y * 6)), [Math.PI / 2, 0, 0])); addAt(LG, emberMat, new THREE.TorusGeometry(0.071 - (0.92 - y) * 0.03, 0.0025, 4, 28), M(V(s2 * 0.084, y - 0.01, 0.008 + 0.01 * Math.sin(y * 6)), [Math.PI / 2, 0, 0])); }   // overlapping lames with glowing gaps
        addAt(J.shin, armor, tube([V(s2 * 0.085, 0.42, 0.075), V(s2 * 0.086, 0.26, 0.07), V(s2 * 0.087, 0.1, 0.066)], t => 0.012 - 0.005 * t, 6, 12));   // shin ridge
        addAt(J.hip, armor, tube([V(s2 * 0.083, 0.86, 0.08), V(s2 * 0.084, 0.62, 0.082)], () => 0.008, 6, 10));   // thigh ridge
      }
      { const g = new THREE.CylinderGeometry(0.062, 0.088, 0.07, 32, 1, true); kit.add(body, armor, g, M(V(0, 1.535, 0.0))); }   // gorget
    }
    if (H && !TC) { // closed robe: embroidered placket down the front
      const Lr = [], Rr = [];
      for (let j = 0; j <= 60; j++) { const y = 0.03 + (1.5 - 0.03) * j / 60, w = 0.028 / rC(y); Lr.push(P(-w, y, 0.005)); Rr.push(P(w, y, 0.005)); }
      kit.add(body, band, withSway(ribbon(Rr, Lr, 8), (x, y) => [Math.pow(sm(0.8, 0.0, y), 1.2), 2]));
    }
    if (!H && !IR) for (const s of [-1, 1]) { // embroidered lapels running down the opening
      const Lr = [], Rr = [];
      for (let j = 0; j <= 60; j++) {
        const y = 0.02 + (1.52 - 0.02) * j / 60, e = aE(y), w = 0.05 + 0.04 * sm(1.05, 1.3, y) - 0.02 * sm(1.42, 1.52, y);
        Lr.push(P(s * e, y, 0.006)); Rr.push(P(s * (e + w / rC(y)), y, 0.006));
      }
      kit.add(body, band, withSway(s > 0 ? ribbon(Lr, Rr, 8) : ribbon(Rr, Lr, 8), (x, y) => [Math.pow(sm(0.8, 0.0, y), 1.2), 2]));
    }
    if (!TC && !IR) { // standing collar round the back of the neck
      const Lr = [], Rr = [], e = aE(1.52);
      for (let i = 0; i <= 50; i++) { const a = e + (Math.PI * 2 - 2 * e) * i / 50; Lr.push(P(a, 1.5, 0.002, false)); Rr.push(P(a, T ? 1.545 : 1.565, T ? 0.004 : 0.018, false)); }
      kit.add(body, band, ribbon(Lr, Rr, 8));
    }
    if (!TC && !IR) { // embroidered hem band
      const Lr = [], Rr = [], e = aE(0.03);
      for (let i = 0; i <= 120; i++) { const a = e + (Math.PI * 2 - 2 * e) * i / 120; const p0 = P(a, 0.02, 0.004), p1 = P(a, 0.1, 0.004); const dy = 0.012 * Math.sin(a * 8) + 0.008 + (noise3(a * 4, 3.3, 1.1) - 0.5) * 0.03; p0.y += dy + 0.004; p1.y += dy; Lr.push(p0); Rr.push(p1); }
      kit.add(body, band, withSway(ribbon(Lr, Rr, 8), (x, y) => [Math.pow(sm(0.8, 0.0, y), 1.2), 2]));
    }
    if (!H && !IR) { // embroidered band down the under-robe
      const Lr = [], Rr = [];
      for (let j = 0; j <= 40; j++) { const y = 0.03 + 1.38 * j / 40, r = profR(y) + 0.004, w = 0.022 / r, zs = zsF(y);
        Lr.push(V(Math.sin(-w) * r, y, Math.cos(-w) * r * zs + 0.003)); Rr.push(V(Math.sin(w) * r, y, Math.cos(w) * r * zs + 0.003)); }
      kit.add(body, band, ribbon(Lr, Rr, 6));
    }
    // bronze medallion clasps joined by a sagging chain (Ignatius)
    if (!H && !IR) {
    const cy = 1.3, ce = aE(cy);
    const cL = P(-ce - 0.06, cy, 0.012, false), cR = P(ce + 0.06, cy, 0.012, false);
    for (const c of [cL, cR]) {
      kit.add(body, trim, new THREE.CylinderGeometry(0.022, 0.022, 0.008, 24), M(c, [Math.PI / 2 - 0.2, 0, 0]));
      kit.add(body, glow, new THREE.SphereGeometry(0.007, 10, 8), M(c.clone().add(V(0, 0, 0.006))));
    }
    const chain = [];
    for (let k = 0; k <= 14; k++) { const u = k / 14; const p = cL.clone().lerp(cR, u); p.y -= Math.sin(u * Math.PI) * 0.05; p.z += 0.01 + Math.sin(u * Math.PI) * 0.015; chain.push(p); }
    for (let k = 0; k < 14; k++) kit.add(body, metal, new THREE.TorusGeometry(0.006, 0.0018, 5, 10), M(chain[k].clone().lerp(chain[k + 1], 0.5), [k % 2 ? Math.PI / 2 : 0, Math.atan2(chain[k + 1].x - chain[k].x, chain[k + 1].z - chain[k].z) + Math.PI / 2, 0]));
    }
    if (HV) {
      // fur collar over the shoulders
      const fProf = [[0.06, 1.565], [0.11, 1.54], [0.16, 1.5], [0.19, 1.46], [0.2, 1.435]].reverse().map(([r, y]) => new THREE.Vector2(r, y));
      const fur = new THREE.LatheGeometry(fProf, 72);
      { const fp = fur.attributes.position;
        for (let i = 0; i < fp.count; i++) { let x = fp.getX(i), y = fp.getY(i), z = fp.getZ(i); const a = Math.atan2(x, z);
          const n = noise3(x * 30, y * 30, z * 30) - 0.5; if (y < 1.45) y -= 0.006 * Math.pow(Math.abs(Math.sin(a * 9)), 2) + n * 0.005;
          const shf = 1 + 0.25 * Math.pow(Math.abs(Math.sin(a)), 1.5);
          fp.setXYZ(i, x * shf * (1 + n * 0.1), y, z * 0.78 * (1 + n * 0.1)); }
        fur.computeVertexNormals(); }
      kit.add(body, trim, fur);
      { const rp = []; for (let i = 0; i <= 96; i++) { const a = i / 96 * Math.PI * 2, shf = 1 + 0.25 * Math.pow(Math.abs(Math.sin(a)), 1.5), n = noise3(Math.sin(a) * 4, 1.7, Math.cos(a) * 4) - 0.5;
          rp.push(V(Math.sin(a) * 0.203 * shf * (1 + n * 0.04), 1.432 - 0.006 * Math.pow(Math.abs(Math.sin(a * 9)), 2) + n * 0.006, Math.cos(a) * 0.203 * 0.78 * (1 + n * 0.04))); }
        kit.add(body, trim, tube(rp, () => 0.011, 8, 192, 0.4, 4, true)); }
      for (let k = 0; k < 300; k++) {
        const a = R() * Math.PI * 2, u = R();
        const y = 1.43 + u * 0.13, rr = (0.205 - u * 0.14) * (1 + 0.25 * Math.pow(Math.abs(Math.sin(a)), 1.5));
        const q = V(Math.sin(a) * rr, y, Math.cos(a) * (0.205 - u * 0.14) * 0.78);
        const out = V(Math.sin(a), 0.6 + u, Math.cos(a) * 0.8).normalize().add(V((R() - 0.5) * 0.5, (R() - 0.5) * 0.5, (R() - 0.5) * 0.5)).normalize();
        kit.add(body, trim, new THREE.ConeGeometry(0.006, 0.009 + R() * 0.006, 5), new THREE.Matrix4().compose(q, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), out), V(1, 1, 1)));
      }
      // black leather belt with a steel buckle
      kit.add(body, leather, new THREE.TorusGeometry(0.196, 0.016, 10, 72), M(V(0, 1.0, 0), [Math.PI / 2, 0, 0], [1, 0.7, 1.2]));
      kit.add(body, metal, new THREE.TorusGeometry(0.022, 0.005, 6, 4), M(V(0, 1.0, 0.146), [0, 0, Math.PI / 4], [1.2, 0.9, 1]));
      kit.add(body, leather, tube([V(0.012, 0.99, 0.15), V(0.03, 0.93, 0.155), V(0.035, 0.84, 0.165)], taper(0.012, 0.01), 5, 10), M(null, null, [1, 1, 1]));

    }
  }
  if (OUT) {
    // ---------- the modern witch (and the young man): no robe. Slim trousers, white shirt with a stand collar, fitted waistcoat, long open knit coat
    const trouserMat = new THREE.MeshPhysicalMaterial({ ...(() => { const c = cottonCloth(RW ? 0x24252a : 0x3b3d42, 21, true); return { map: c.map, bumpMap: c.bump }; })(), bumpScale: 0.6, roughness: 0.85, sheen: 0.4, sheenRoughness: 0.6, sheenColor: new THREE.Color(0x6a6d74) });
    const shirtMat = new THREE.MeshPhysicalMaterial({ ...(() => { const c = cottonCloth(0xf3f1ec, 23, true); return { map: c.map, bumpMap: c.bump }; })(), bumpScale: 0.4, roughness: 0.75, sheen: 0.5, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffffff) });
    const vestMat = new THREE.MeshPhysicalMaterial({ ...(() => { const c = cottonCloth(0x24252a, 25, true); return { map: c.map, bumpMap: c.bump }; })(), bumpScale: 0.5, roughness: 0.6, sheen: 0.6, sheenRoughness: 0.4, sheenColor: new THREE.Color(0x55565e) });
    const knitMat = outer;                        // the coat: grey heathered knit (the look's robe colour)
    const rib = new THREE.MeshStandardMaterial({ map: cloth(L.trim, 128, true), roughness: 1 });
    const button = new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.3, metalness: 0.4 });
    // torso profile (radius by height) and the same shoulder flare the robes use
    const tProf = RW ? [[0.86, 0.155], [0.95, 0.152], [1.04, 0.15], [1.12, 0.156], [1.24, 0.166], [1.32, 0.17], [1.39, 0.162], [1.45, 0.128], [1.5, 0.082], [1.535, 0.052]]
                     : [[0.86, 0.15], [0.95, 0.142], [1.04, 0.13], [1.12, 0.138], [1.24, 0.158], [1.32, 0.16], [1.39, 0.15], [1.45, 0.12], [1.5, 0.08], [1.535, 0.05]];
    const slim = 0.9;   // Mira and Rowan: slimmer build
    const rT = y => slim * rT0(y) * (1 - 0.12 * sm(1.12, 1.4, y));   // chest and shoulders narrower still
    const rT0 = y => { if (y <= tProf[0][0]) return tProf[0][1]; for (let i = 1; i < tProf.length; i++) if (y <= tProf[i][0]) { const [y0, r0] = tProf[i - 1], [y1, r1] = tProf[i]; return r0 + (r1 - r0) * (y - y0) / (y1 - y0); } return tProf[tProf.length - 1][1]; };
    const TP = (a, y, extra = 0) => {
      const shf = 1 + (RW ? 0.07 : 0.12) * Math.exp(-(((y - 1.41) / 0.09) ** 2)) * Math.pow(Math.abs(Math.sin(a)), 1.5);   // Rowan: narrower shoulders
      const chest = 1 + (RW ? 0.02 : 0.08) * Math.max(0, Math.cos(a)) * Math.exp(-(((y - 1.27) / 0.07) ** 2));
      const r = (rT(y) + extra) * chest; return V(Math.sin(a) * r * shf, y, Math.cos(a) * r * 0.74);
    };
    const shell = (mat, y0, y1, eFn, extraFn, rows = 40, cols = 64, sway = null) => {   // a wrapped surface with a front opening of half-angle eFn(y)
      const pos = [], uv = [], idx = [];
      for (let j = 0; j <= rows; j++) { const y = y0 + (y1 - y0) * j / rows, e = eFn(y);
        for (let i = 0; i <= cols; i++) { const a = e + (Math.PI * 2 - 2 * e) * i / cols; const p = extraFn(a, y); pos.push(p.x, p.y, p.z); uv.push(i / cols * 3, y * 2); } }
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const a0 = j * (cols + 1) + i, a1 = a0 + cols + 1; idx.push(a0, a0 + 1, a1, a0 + 1, a1 + 1, a1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
      if (sway) withSway(g, sway);
      kit.add(body, mat, g); return g;
    };
    // trousers: hips and two slim legs down to the shoes
    shell(trouserMat, 0.84, 1.0, () => 0, (a, y) => TP(a, y, 0.004), 10, 48);
    for (const s2 of [-1, 1]) {
      const J = legJ(s2), rY = y => 0.066 - 0.026 * (0.95 - y) / 0.905;
      addAt(J.hip, trouserMat, tube([V(s2 * 0.068, 0.97, 0), V(s2 * 0.07, 0.72, 0.005), V(s2 * 0.0715, 0.47, 0.011)], t => rY(0.97 - 0.5 * t), 18, 24, 0.06, s2 * 3));
      addAt(J.shin, trouserMat, tube([V(s2 * 0.0715, 0.5, 0.011), V(s2 * 0.074, 0.22, 0.004), V(s2 * 0.075, 0.045, 0.01)], t => rY(0.5 - 0.455 * t) - 0.002, 18, 24, 0.06, s2 * 3));
      addAt(J.shin, trouserMat, new THREE.SphereGeometry(rY(0.475), 18, 12), M(V(s2 * 0.0715, 0.475, 0.011)));   // knee joint
    }
    // shirt (closed) and its stand collar
    shell(shirtMat, 0.9, 1.535, () => 0, (a, y) => TP(a, y, 0), 36, 64);
    { const Lr = [], Rr = []; for (let i = 0; i <= 48; i++) { const a = 0.06 + (Math.PI * 2 - 0.12) * i / 48; Lr.push(V(Math.sin(a) * 0.051, 1.525, Math.cos(a) * 0.05)); Rr.push(V(Math.sin(a) * 0.049, 1.585, Math.cos(a) * 0.048)); }
      kit.add(body, shirtMat, ribbon(Lr, Rr, 4)); kit.add(body, shirtMat, ribbon(Rr, Lr, 4)); }
    for (let k = 0; k < 4; k++) { const p = TP(0, 1.42 + k * 0.03, 0.003); kit.add(body, button, new THREE.SphereGeometry(0.0045, 8, 6), M(p, null, [1, 1, 0.5])); }
    const hemY = RW ? 0.33 : 0.5;   // Mira's coat stops at the knee, his falls to the ankles
    // knit coat, knee length, closed over the belly (open above to show the shirt, parting slightly towards the hem)
    const cE = y => 0.03 + 0.5 * sm(1.18, 1.48, y) + (RW ? 0.22 * sm(0.9, 0.4, y) : 0);   // his parts below the waist   // closed from the belly down to the hem
    const cR = (a, y) => { const flare = 0.035 + (RW ? 0.045 : 0.11) * Math.pow(sm(1.05, 0.3, y), 1.1); const fold = 0.012 * Math.sin(a * 9 + y * 2) * sm(1.0, 0.4, y); return TP(a, Math.max(y, 0.86), 0.022 - 0.008 * sm(1.1, 1.4, y) + flare + fold).setY(y); };
    shell(knitMat, hemY, 1.535, cE, cR, 60, 72, (x, y) => [Math.pow(sm(0.9, 0.3, y), 1.2) * 0.8, 2]);
    shell(lining, hemY, 1.535, cE, (a, y) => { const p = cR(a, y); return V(p.x * 0.96, y, p.z * 0.96); }, 60, 72);
    for (const s2 of [-1, 1]) { const ep = []; for (let j = 0; j <= 50; j++) { const y = hemY + (1.535 - hemY) * j / 50; ep.push(cR(s2 * cE(y), y)); } kit.add(body, rib, withSway(tube(ep, () => 0.011, 7, 80), (x, y) => [Math.pow(sm(0.9, 0.3, y), 1.2) * 0.8, 2])); }
    { const hp = []; const e0 = cE(hemY); for (let i = 0; i <= 80; i++) { const a = e0 + (Math.PI * 2 - 2 * e0) * i / 80; hp.push(cR(a, hemY + 0.005)); } kit.add(body, rib, withSway(tube(hp, () => 0.012, 7, 120), () => [Math.pow(sm(0.9, 0.3, hemY), 1.2) * 0.8, 2])); }
    for (const y of [0.98, 1.1]) kit.add(body, button, new THREE.SphereGeometry(0.008, 12, 8), M(cR(0, y).add(V(0, 0, 0.012)), null, [1, 1, 0.45]));   // the closure over the belly
    if (RW) {
      // dark red knit scarf: wrapped twice round the neck, both ends hanging down the front
      const sc = cottonCloth(0x320a0e, 31, true);
      const scarf = new THREE.MeshPhysicalMaterial({ name: 'Scarf', map: sc.map, bumpMap: sc.bump, bumpScale: 1.2, roughness: 0.95, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new THREE.Color(0x5a1e24), side: THREE.DoubleSide });
      for (const [y, rx, rz, tr, ph] of [[1.515, 0.112, 0.104, 0.022, 0], [1.548, 0.1, 0.094, 0.019, 1.3]]) {   // loosely draped, not tight on the neck
        const ring = []; for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; ring.push(V(Math.sin(a) * rx, y + 0.008 * Math.sin(a * 2 + ph), Math.cos(a) * rz)); }
        kit.add(body, scarf, tube(ring, () => tr, 10, 80, 0.25, ph * 3, true));
      }
      for (const s2 of [-1, 1]) {
        const Lr = [], Rr = []; const w = 0.045;
        for (let j = 0; j <= 24; j++) {
          const u = j / 24, y = 1.52 - u * (s2 > 0 ? 0.46 : 0.38);
          const a = -0.3 + s2 * (0.1 + 0.03 * u);   // both ends fall to his right
          const c = cR(a, Math.max(y, hemY)); c.z += 0.016 + 0.012 * (1 - u); c.x += s2 * 0.01 * Math.sin(u * 3);
          const tw = 0.15 * Math.sin(u * 2.2) * s2;
          Lr.push(c.clone().add(V(-w * Math.cos(tw), 0, -w * Math.sin(tw)))); Rr.push(c.clone().add(V(w * Math.cos(tw), 0, w * Math.sin(tw))));
        }
        const strip = withSway(ribbon(Lr, Rr, 3), (x, y) => [sm(1.45, 1.05, y) * 0.6, 2]);
        kit.add(body, scarf, strip);
        const last = Lr.length - 1;   // a short fringe on each end
        for (let k = 0; k <= 6; k++) { const q = Lr[last].clone().lerp(Rr[last], k / 6); kit.add(body, scarf, tube([q, q.clone().add(V(0, -0.035, 0.004))], () => 0.0035, 4, 3)); }
      }
    }
    { const cp = []; for (let i = 0; i <= 50; i++) { const a = cE(1.53) + (Math.PI * 2 - 2 * cE(1.53)) * i / 50; const p = cR(a, 1.535); p.y += 0.012; cp.push(p); } kit.add(body, rib, tube(cp, () => 0.016, 8, 80)); }   // rolled knit collar
  }


  // ---------- the witch's hair: grey, mostly hidden under the hat (a cap and a few locks tucked at the nape)
  if (F) {
    const cap = new THREE.SphereGeometry(0.1, 48, 32, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const cp = cap.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      let x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i); const nz = z / 0.1;
      x *= 0.84 * 1.09; y *= 1.13 * 1.04; z *= 0.98 * 1.08; if (nz < 0) z *= 1.07;
      if (nz > 0.35 && y < 0.066) { const k = sm(0.35, 0.8, nz); y = y + (0.066 - y) * k * 0.95; }   // hairline tucked up under the brim
      if (nz > -0.2 && nz <= 0.35 && y < 0.0) { const k = sm(-0.2, 0.35, nz); y = y + (0.0 - y) * k * 0.6; }
      cp.setXYZ(i, x, y, z);
    }
    cap.computeVertexNormals();
    kit.add(head, scalp, cap); kit.add(head, hair, cap.clone().scale(0.985, 0.985, 0.985));
    for (let k = 0; k < 110; k++) {   // locks swept back from under the brim to the nape (behind the ears only)
      const a = (R() < 0.5 ? 1 : -1) * (1.75 + R() * 1.39);
      const r0 = headPt(0.05, a, 0.004), r1 = headPt(0.022, a, 0.009);
      const r2 = V(r1.x * 0.93, -0.004 - R() * 0.012, Math.min(r1.z, -0.02) - 0.012);   // short: ends about ear level
      kit.add(head, R() < 0.25 ? ashCards : hairCards, hairCard([r0, r1, r2], 0.018 + R() * 0.01, 0.012, p => V(p.x, 0.2, p.z).normalize(), 0, 1.6, 0));
    }
  }
  // ---------- the armoured one's closed helm: long angular steel shell narrowing to a pointed chin piece with two breathing slots,
  //            oval eye holes, a few wide triangular blades on top; etched runes glow faintly
  if (IR) {
    const shell = new THREE.SphereGeometry(0.118, 64, 48, 0, Math.PI * 2, 0, Math.PI * 0.9);
    const shapeHelm = (geo) => { const sp2 = geo.attributes.position;
    for (let i = 0; i < sp2.count; i++) {
      let x = sp2.getX(i), y = sp2.getY(i), z = sp2.getZ(i); const ny = y / 0.118;
      x *= 0.84; y *= 1.3; z *= 1.0;
      if (ny < 0.1) { const k = Math.pow(Math.max(0, 0.1 - ny) / 1.1, 1.0); x *= 1 - 0.55 * k; y -= 0.07 * k * k; if (z > 0) z = z * (1 - 0.15 * k) + 0.03 * k; else z *= 1 - 0.3 * k; }   // long, tapering down to the point
      x = Math.sign(x) * Math.pow(Math.abs(x) / 0.1, 0.85) * 0.1;           // flatter, more faceted sides
      if (z > 0) z += 0.012 * Math.exp(-((x / 0.01) ** 2)) * Math.max(0, z / 0.12);   // centre ridge
      sp2.setXYZ(i, x, y + 0.01, z);
    }
    };
    shapeHelm(shell);
    const sp2 = shell.attributes.position;
    shell.computeVertexNormals();
    const facet = new THREE.SphereGeometry(0.118, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.9); shapeHelm(facet);
    const facetGeo = facet.toNonIndexed(); facetGeo.computeVertexNormals();   // hard flat facets
    kit.add(head, armor, facetGeo);
    const holeMat = emberMat;   // eye holes and breathing slots glow dark red
    for (const s2 of [-1, 1]) {   // oval eye holes
      const eg = new THREE.CircleGeometry(0.016, 28); eg.scale(1.25, 0.8, 1);
      kit.add(head, holeMat, eg, M(V(s2 * 0.034, 0.016, 0.116), [0, s2 * 0.32, 0]));
      kit.add(head, armor, new THREE.TorusGeometry(0.016, 0.0022, 6, 28), M(V(s2 * 0.034, 0.016, 0.1165), [0, s2 * 0.32, 0], [1.25, 0.8, 1]));
    }
    // the shell itself ends in a long pointed chin over the gorget; two vertical breathing slots are cut into its front
    { let best = null;
      for (let i = 0; i < sp2.count; i++) { const x = sp2.getX(i), y = sp2.getY(i), z = sp2.getZ(i); if (Math.abs(x) < 0.012 && y > -0.105 && y < -0.07 && (!best || z > best.z)) best = V(x, y, z); }
      const lowest = (() => { let m = 1; for (let i = 0; i < sp2.count; i++) m = Math.min(m, sp2.getY(i)); return m; })();
      if (best) for (const s2 of [-1, 1]) {
        const slot = new THREE.BoxGeometry(0.006, 0.034, 0.008);
        kit.add(head, holeMat, slot, M(V(s2 * 0.012, best.y + 0.002, best.z - 0.0015), [-0.35, 0, 0]));
      }
    }
    // sculpted face: brow ridge, raised centre ridge down to the chin, layered lames over the lower face, cheek ribs, rivets
    const front = []; for (let i = 0; i < sp2.count; i++) if (sp2.getZ(i) > 0.02) front.push(V(sp2.getX(i), sp2.getY(i), sp2.getZ(i)));
    const surfH = (x, y, off) => { let best = null, bd = 1e9; for (const q of front) { const d = (q.x - x) ** 2 + (q.y - y) ** 2; if (d < bd) { bd = d; best = q; } } return best.clone().add(best.clone().normalize().multiplyScalar(off)); };
    { const br = []; for (let k = 0; k <= 16; k++) { const x = -0.075 + 0.15 * k / 16; br.push(surfH(x, 0.042 - 0.012 * (x / 0.075) ** 2, 0.006)); } kit.add(head, armor, tube(br, t => 0.012 * (0.45 + 0.55 * Math.sin(Math.PI * t)), 6, 30)); }
    { const cr = []; for (let k = 0; k <= 16; k++) cr.push(surfH(0, 0.1 - 0.17 * k / 16, 0.009)); kit.add(head, armor, tube(cr, t => 0.0075 - 0.003 * t, 6, 30)); }
    for (let k = 0; k < 4; k++) {
      const y = -0.008 - k * 0.019, w = 0.07 - k * 0.012, lm = [];
      for (let i = 0; i <= 14; i++) { const x = -w + 2 * w * i / 14; if (Math.abs(x) < 0.02 && y < -0.05) continue; lm.push(surfH(x, y - 0.006 * (x / w) ** 2, 0.004 + k * 0.0015)); }
      if (lm.length > 3) kit.add(head, armor, tube(lm, () => 0.0038, 5, 24));
      for (const s2 of [-1, 1]) kit.add(head, armor, new THREE.SphereGeometry(0.0042, 8, 6), M(surfH(s2 * w, y, 0.006)));
    }
    for (const s2 of [-1, 1]) for (let k = 0; k < 3; k++) kit.add(head, armor, tube([surfH(s2 * (0.045 + k * 0.01), 0.0 - k * 0.012, 0.005), surfH(s2 * (0.078 + k * 0.004), -0.05 - k * 0.012, 0.005)], () => 0.0035, 5, 8));
    // long black crystal shards sweeping back from the temples (option B), two large and two medium on each side
    { const headShard = new THREE.MeshPhysicalMaterial({ name: 'BlackCrystalHelm', color: 0x0a090d, roughness: 0.08, metalness: 0.2, clearcoat: 1, flatShading: true });
      const hpS = (p2, psi) => { const u = V(Math.sin(p2) * Math.sin(psi), Math.cos(p2), Math.sin(p2) * Math.cos(psi)); return V(u.x * 0.118 * 0.84, u.y * 0.118 * 1.3 + 0.01, u.z * 0.118); };
      for (const s2 of [-1, 1]) for (const [p2, psi, len, w, up, out] of [[1.2, 1.45, 0.3, 0.022, 0.25, 0.55], [0.85, 1.15, 0.26, 0.02, 0.5, 0.45], [1.45, 1.75, 0.18, 0.016, 0.1, 0.6], [0.6, 1.0, 0.17, 0.015, 0.75, 0.3]]) {
        const base = hpS(p2, s2 * psi).multiplyScalar(0.96);
        const shard = new THREE.ConeGeometry(w, len, 5, 1); shard.translate(0, len / 2, 0);
        const dir = V(s2 * out, up, -1).normalize();
        kit.add(head, headShard, shard, new THREE.Matrix4().compose(base, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir), V(1, 1, 0.55)));
      }
    }
    // blade crest: small blades from the start of the forehead, growing over the top of the head to the large blades at the back
    const hp = (p2, psi) => { const u = V(Math.sin(p2) * Math.sin(psi), Math.cos(p2), Math.sin(p2) * Math.cos(psi)); return V(u.x * 0.118 * 0.84, u.y * 0.118 * 1.3 + 0.01, u.z * 0.118); };
    for (let k = 0; k <= 12; k++) {
      const t = k / 12;                                           // 0 = forehead, 1 = back of the crown
      const sgn = 0.95 - t * 1.75, p2 = Math.abs(sgn), psiC = sgn >= 0 ? 0 : Math.PI;
      for (const off of (t < 0.25 ? [0] : [-0.42, 0, 0.42])) {
        const psi = psiC + off * (sgn >= 0 ? 1 : -1);
        const base = hp(p2 * (1 - Math.abs(off) * 0.1), psi).multiplyScalar(0.97);
        const size = 0.02 + 0.11 * Math.pow(t, 1.4) * (off === 0 ? 1 : 0.72) + R() * 0.01;
        const w = 0.02 + 0.035 * t;
        const shape = new THREE.Shape(); shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(R() * 0.004, size); shape.closePath();
        const blade = new THREE.ExtrudeGeometry(shape, { depth: 0.005, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 1 }); blade.translate(0, 0, -0.0025);
        const n2 = V(base.x / 0.0099, (base.y - 0.01) / 0.0235, base.z / 0.0139).normalize();
        const dir = n2.clone().add(V(0, 0.15, -0.9 - 0.4 * t)).normalize();   // low, fanned back
        const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir);
        kit.add(head, armor, blade, new THREE.Matrix4().compose(base, q.multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), psi * 0.5)), V(1, 1, 1)));
      }
    }
  }
  // ---------- the young man's thin round glasses
  if (RW) {
    const frame = new THREE.MeshStandardMaterial({ name: 'GlassesFrame', color: 0x2a2622, metalness: 0.7, roughness: 0.35 });
    const lens = new THREE.MeshPhysicalMaterial({ name: 'GlassesLens', color: 0xffffff, roughness: 0.02, transparent: true, opacity: 0.12, clearcoat: 1 });
    const z0 = 0.0915, r0 = 0.0165;
    for (const s2 of [-1, 1]) {
      const c = V(s2 * 0.032, 0.01, z0);
      kit.add(head, frame, new THREE.TorusGeometry(r0, 0.0011, 6, 40), M(c));
      kit.add(head, lens, new THREE.CircleGeometry(r0, 32), M(c.clone().add(V(0, 0, -0.0005))));
      // arm from the outer edge of the rim back to the ear
      kit.add(head, frame, tube([V(s2 * (0.032 + r0), 0.012, z0 - 0.002), V(s2 * 0.07, 0.014, 0.07), V(s2 * 0.083, 0.012, 0.02), V(s2 * 0.084, 0.0, -0.004)], () => 0.0011, 5, 16));
    }
    kit.add(head, frame, tube([V(-0.0155, 0.014, z0 + 0.001), V(0, 0.019, z0 + 0.004), V(0.0155, 0.014, z0 + 0.001)], () => 0.0011, 5, 10));   // bridge
  }
  // ---------- the young man's hair: short, black, swept back
  if (RW) {
    const cap = new THREE.SphereGeometry(0.1, 56, 36, 0, Math.PI * 2, 0, Math.PI * 0.62);
    const cp = cap.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      let x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i); const nz = z / 0.1;
      x *= 0.84 * 1.08; y *= 1.13 * 1.07; z *= 0.98 * 1.08; if (nz < 0) z *= 1.06;
      if (nz > 0.35 && y < 0.07) { const k = sm(0.35, 0.8, nz); y = y + (0.07 - y) * k * 0.95; }        // hairline
      if (nz > -0.2 && nz <= 0.35 && y < 0.02) { const k = sm(-0.2, 0.35, nz); y = y + (0.02 - y) * k * 0.8; }   // short above the ears
      const n = noise3(x * 70, y * 70, z * 70) - 0.5;
      cp.setXYZ(i, x * (1 + n * 0.04), y + Math.max(0, n) * 0.005, z * (1 + n * 0.04));
    }
    cap.computeVertexNormals();
    kit.add(head, scalp, cap); kit.add(head, hair, cap.clone().scale(0.985, 0.985, 0.985));
    const rwComb = combed(5, 41);   // dense combed strands: smooth straight hair, no see-through flecks
    for (let k = 0; k < 260; k++) {   // short straight locks lying back over the crown
      const a = (R() - 0.5) * 2 * Math.PI, y0 = 0.02 + R() * 0.1;
      if (Math.cos(a) > 0.3 && y0 < 0.07) continue;
      const r0 = headPt(y0, a, 0.007);
      // straight: each lock lies flat along the skull, combed back the same way
      const len = 0.06 + R() * 0.03;
      const pts = [r0];
      for (let k = 1; k <= 4; k++) {
        const prev = pts[k - 1], o2 = prev.clone().normalize();
        const dir = V(0, -0.25 - 0.15 * k / 4, -1).sub(o2.clone().multiplyScalar(V(0, -0.3, -1).dot(o2))).normalize();   // tangent to the head, backwards
        const q = prev.clone().addScaledVector(dir, len / 4);
        pts.push(q.setLength(Math.max(q.length(), prev.length() - 0.001) ));
      }
      kit.add(head, rwComb, hairCard(pts, 0.026 + R() * 0.008, 0.016, p => p.clone().normalize(), 0, 1.6, 0));
    }
  }
  // ---------- Selene's hair: long, curly, black (the modern witch wears it brown, half the length)
  if (DV || MO) {
    const cap = new THREE.SphereGeometry(0.1, 56, 36, 0, Math.PI * 2, 0, Math.PI * 0.64);
    const cp = cap.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      let x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i); const nz = z / 0.1;
      x *= 0.84 * 1.16; y *= 1.13 * 1.1; z *= 0.98 * 1.13; if (nz < 0) z *= 1.08;
      if (x > 0) { x *= 1.07; y += 0.006 * sm(0, 0.08, y); }   // fuller on her left, from the side parting
      if (nz > 0.35 && y < 0.074) { const k = sm(0.35, 0.8, nz); y = y + (0.074 - y) * k * 0.95; }   // forehead clear, hair swept back
      if (nz > -0.2 && nz <= 0.35 && y < 0.0) { const k = sm(-0.2, 0.35, nz); y = y + (0.0 - y) * k * 0.6; }
      const n = noise3(x * 60, y * 60, z * 60) - 0.5;
      cp.setXYZ(i, x * (1 + n * 0.06), y + Math.abs(n) * 0.006, z * (1 + n * 0.06));
    }
    cap.computeVertexNormals();
    kit.add(head, scalp, cap); kit.add(head, hair, cap.clone().scale(0.985, 0.985, 0.985));
    const curl = (path, amp0, amp1, turns, ph) => {   // wind a lock round its path in a widening spiral
      const c = new THREE.CatmullRomCurve3(path), out = [];
      for (let k = 0; k <= 22; k++) {
        const u = k / 22, p0 = c.getPointAt(u), t = c.getTangentAt(u);
        const side = V(-t.z, 0, t.x).normalize(), fwd = new THREE.Vector3().crossVectors(t, side).normalize();
        const amp = (amp0 + (amp1 - amp0) * u) * sm(0.0, 0.06, u), ang = ph + u * turns * Math.PI * 2;
        out.push(p0.add(side.multiplyScalar(Math.cos(ang) * amp)).add(fwd.multiplyScalar(Math.sin(ang) * amp)));
      }
      return out;
    };
    for (let k = 0; k < 360; k++) {
      // asymmetric: a side parting; her left (+x) carries the big mass of curls over the shoulder, her right is swept back behind the ear
      const left = R() < 0.6;
      const sgn = left ? 1 : -1;
      const back = left ? R() < 0.45 : R() < 0.92;
      const a = sgn * (back ? Math.PI * (0.55 + R() * 0.45) : (0.75 + R() * 0.7));
      const sx = Math.sin(a), cz = Math.cos(a);
      const vol = left ? 1.35 : 0.85;                                  // how far the curls stand off the head
      const r0 = headPt(0.105 + R() * 0.012, a * 0.6, 0.004);             // rooted on the scalp
      const r1 = headPt(0.07, a * 0.85, 0.02 * vol), r2 = headPt(0.0, a, 0.04 * vol);
      const len = ((left ? 0.5 : 0.4) + R() * 0.18) * (MO ? 0.5 : 1);
      const fall = back ? V(sx * 0.16 * vol, -len, -0.2 - Math.abs(cz) * 0.05 - R() * 0.06)
                        : V(sgn * (0.15 + R() * 0.07) * vol, -len * 0.8, 0.08 + R() * 0.07);
      const r3 = V(r2.x * 1.3 + fall.x * 0.3, -0.11, Math.min(r2.z, back ? -0.11 : 0.04) + (back ? -0.04 : 0));
      const r4 = back ? V(fall.x * 0.95, -0.27, -0.19 - Math.abs(cz) * 0.035) : V(fall.x, -0.25, 0.06);
      const pts = curl(MO ? [r0, r1, r2, fall] : [r0, r1, r2, r3, r4, fall], 0.012 * vol, 0.048 * vol, 6 + R() * 4, R() * 6.28);   // the whole lock curls, from the root
      kit.add(head, R() < 0.2 ? ashCards : hairCards, hairCard(pts, 0.03 + R() * 0.016, 0.018, p => V(p.x, Math.max(0, p.y) * 0.8, p.z - 0.01).normalize(), 0, 1.6, 0));
    }
    for (let k = 0; k < 150; k++) {   // small springy curls covering the crown so the roots are curly too; at the front they spring up and back, off the face
      const a = (R() - 0.5) * 2 * Math.PI, y0 = 0.06 + R() * 0.065;
      const front = Math.cos(a) > 0.4;
      const r0 = headPt(y0, a, 0.004), out = r0.clone().normalize();
      const dir = front ? V(0, 0.6, -0.8).normalize() : V(out.x * 0.6, -0.5, out.z * 0.6).normalize();
      const end = r0.clone().addScaledVector(out, 0.025 + R() * 0.02).addScaledVector(dir, 0.04 + R() * 0.04);
      const pts = curl([r0, r0.clone().lerp(end, 0.5).addScaledVector(out, 0.015), end], 0.006, 0.016 * (Math.sin(a) > 0 ? 1.25 : 0.95), 1.5 + R() * 1.5, R() * 6.28);
      kit.add(head, R() < 0.25 ? ashCards : hairCards, hairCard(pts, 0.024, 0.015, p => p.clone().normalize(), 0, 1.6, 0));
    }
  }
  // ---------- Halvard's hat (the witch wears it in black): felt cone with a soft backward tilt and drooping tip, embroidered band, clasp
  if ((HV && !PB) || F) {
    const felt = new THREE.MeshStandardMaterial({ map: F ? cottonCloth(L.hat, 9, true).map : cloth(L.hat, 256, true), roughness: 1 });   // Sylva's hat: the same dark green as her cloak
    const hatG = new THREE.Group(); hatG.position.set(0, 0.052, -0.006); hatG.rotation.x = -0.14; head.add(hatG);
    // crown: a lathe cone, bent back towards the tip
    const prof = []; for (let i = 0; i <= 40; i++) { const u = i / 40; prof.push(new THREE.Vector2(Math.max(0.0015, 0.117 * Math.pow(1 - u, 1.2)), u * 0.36)); }
    const crown = new THREE.LatheGeometry(prof, 64);
    { const cp = crown.attributes.position;
      for (let i = 0; i < cp.count; i++) {
        let x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i); const u = y / 0.36;
        const n = noise3(x * 40, y * 40, z * 40) - 0.5;
        x *= 0.93 * (1 + n * 0.04); z *= 1.04 * (1 + n * 0.04);
        z -= 0.07 * u * u + 0.06 * sm(0.72, 1.0, u) * u;      // leans back, then the tip droops
        y -= 0.035 * sm(0.75, 1.0, u) * u;
        cp.setXYZ(i, x, y, z);
      }
      crown.computeVertexNormals(); }
    kit.add(hatG, felt, crown);
    // brim: a thin, slightly drooping ring with a little wave in it
    const bp = [[0.104, 0.006], [0.16, 0.0], [0.205, -0.014], [0.209, -0.02], [0.16, -0.008], [0.104, -0.003]].map(([r, y]) => new THREE.Vector2(r, y));
    const brim = new THREE.LatheGeometry(bp, 96);
    { const pp = brim.attributes.position;
      for (let i = 0; i < pp.count; i++) { const x = pp.getX(i), z = pp.getZ(i), a = Math.atan2(x, z), r = Math.hypot(x, z);
        const w = sm(0.13, 0.21, r) * (0.008 * Math.sin(a * 3 + 0.6) + 0.006 * (noise3(Math.sin(a) * 3, 0.4, Math.cos(a) * 3) - 0.5));
        pp.setXYZ(i, x * 0.95, pp.getY(i) + w, z * 1.06); }
      brim.computeVertexNormals(); }
    kit.add(hatG, felt, brim);
    // white embroidered band round the base of the crown
    { const Lr = [], Rr = [];
      for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2; const r0 = 0.1185, r1 = 0.1085;
        Lr.push(V(Math.sin(a) * r0 * 0.93, 0.002, Math.cos(a) * r0 * 1.04 - 0.0)); Rr.push(V(Math.sin(a) * r1 * 0.93, 0.032, Math.cos(a) * r1 * 1.04 - 0.0022)); }
      kit.add(hatG, band, ribbon(Lr, Rr, 8)); }
    // frost clasp on the band, matching the staff
    kit.add(hatG, glow, new THREE.OctahedronGeometry(0.011, 0), M(V(0, 0.017, 0.123), [0, Math.PI / 4, 0], [0.8, 1.3, 0.5]));
    kit.add(hatG, metal, new THREE.TorusGeometry(0.0125, 0.0022, 6, 20), M(V(0, 0.017, 0.12)));
  }

  // ---------- arms & hands ----------
  function arm(side, holdsStaff) {
    const g = new THREE.Group(); g.position.set(side * 0.215 * (RW ? 0.74 : MO ? 0.75 : H ? 0.92 : 1), 1.43, -0.005); g.rotation.z = side * 0.08; body.add(g);
    const ember = v3;
    const rEnd = DV || OUT ? (RW ? 0.046 : 0.04) : ember ? (H ? 0.12 : 0.135) : 0.118;   // Selene's sleeves are slim-fit
    const slv = tube([V(side * -0.025, -0.015, 0), V(side * 0.01, -0.2, 0.005), V(side * 0.012, -0.4, 0.02), V(side * 0.008, -0.55, 0.03)], t => (DV || OUT ? (RW ? 0.047 - 0.006 * t : MO ? 0.043 - 0.005 * t : 0.05 - 0.011 * t) : 0.056 - 0.006 * sm(0, 0.2, t) + Math.pow(t, 2.6) * (rEnd - 0.05)) * (1 + 0.05 * Math.sin(t * 46) * Math.exp(-(((t - 0.45) / 0.12) ** 2))), 20, 40, 0.28, side * 3);
    if (ember) { kit.add(g, outer, slv); kit.add(g, lining, flipped(slv)); kit.add(g, edgeMat, new THREE.TorusGeometry(rEnd * 0.95, 0.006, 6, 40), M(V(side * 0.008, -0.556, 0.03), [Math.PI / 2, 0, 0])); }
    else kit.add(g, look === 'frost' ? robe2 : robe, slv);
    if (IR) {
      // layered pauldron over the cloak's shoulder, and a ridged vambrace at the wrist
      for (let k = 0; k < 3; k++) {
        const d = new THREE.SphereGeometry(0.1 - k * 0.012, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.5);
        kit.add(g, armor, d, M(V(side * (0.012 + k * 0.006), 0.02 - k * 0.045, 0.0), [0, 0, side * (0.35 + k * 0.12)], [1, 0.75 - k * 0.1, 1.05]));
        kit.add(g, armor, new THREE.TorusGeometry(0.1 - k * 0.012, 0.005, 6, 32), M(V(side * (0.012 + k * 0.006), 0.02 - k * 0.045, 0.0), [Math.PI / 2, side * (0.35 + k * 0.12), 0], [1, 1.05, 1]));
      }
      kit.add(g, armor, new THREE.SphereGeometry(0.014, 12, 8), M(V(side * 0.04, 0.085, 0.0)));
      for (let k = 0; k < 2; k++) kit.add(g, emberMat, new THREE.TorusGeometry(0.092 - k * 0.012, 0.0028, 4, 32), M(V(side * (0.015 + k * 0.006), -0.005 - k * 0.045, 0.0), [Math.PI / 2, side * (0.35 + k * 0.12), 0], [1, 1.05, 1]));
      const shardMat = new THREE.MeshPhysicalMaterial({ name: 'BlackCrystal', color: 0x0a090d, roughness: 0.08, metalness: 0.2, clearcoat: 1, flatShading: true });
      for (const [len, w, up, back, out, y0] of [[0.32, 0.034, 0.45, 0.85, 0.75, 0.05], [0.25, 0.03, 0.25, 0.95, 0.9, 0.02], [0.2, 0.026, 0.7, 0.6, 0.45, 0.07], [0.15, 0.022, 0.15, 1, 0.6, -0.01]]) {
        const shard = new THREE.ConeGeometry(w, len, 5, 1); shard.translate(0, len / 2, 0);
        const dir = V(side * out, up, -back).normalize();
        const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir);
        kit.add(g, shardMat, shard, new THREE.Matrix4().compose(V(side * 0.05, y0, -0.02), q, V(1, 1, 0.55)));
      }
      kit.add(g, glove, new THREE.CylinderGeometry(0.036, 0.032, 0.13, 20), M(V(side * 0.007, -0.49, 0.028)));
      for (const y of [-0.44, -0.5, -0.555]) kit.add(g, glove, new THREE.TorusGeometry(0.036, 0.004, 6, 20), M(V(side * 0.007, y, 0.028), [Math.PI / 2, 0, 0]));
      kit.add(g, glove, tube([V(side * 0.007, -0.43, 0.064), V(side * 0.007, -0.555, 0.06)], () => 0.007, 6, 6));
    }
    else if (ember && !T) kit.add(g, OUT ? trim : band, new THREE.CylinderGeometry(rEnd * (DV || OUT ? 1.18 : 1.03), rEnd * (DV || OUT ? 1.1 : 0.94), 0.085, 48, 1, true), M(V(side * 0.008, -0.515, 0.028), [0.0, 0, 0]));
    else kit.add(g, trim, new THREE.TorusGeometry(0.118, 0.01, 6, 28), M(V(side * 0.008, -0.53, 0.03), [Math.PI / 2 + 0.1, 0, 0], [1, 1, 1]));
    kit.add(g, IR ? glove : skin, new THREE.CylinderGeometry(0.024, 0.028, 0.1, 10), M(V(side * 0.006, -0.52, 0.03)));
    const hand = new THREE.Group(); hand.position.set(side * 0.006, -0.585, 0.035); g.add(hand);
    // wrist
    kit.add(hand, IR ? glove : skin, tube([V(0, 0.05, 0), V(0, 0.0, 0.002), V(0, -0.02, 0.003)], t => 0.022 - t * 0.003, 12, 6), M(null, null, [1, 1, 1.1]));
    // palm: rounded block; palm faces the body (normal n), fingers hang down (-y), thumb toward +z
    const n = V(-side, 0, 0);
    if (holdsStaff && weapon === 'staff' && v3) {
      // fist around an upright staff: hand bent forward at the wrist, knuckles stacked vertically,
      // fingers wrapping horizontally round the shaft, thumb closing over from behind
      kit.add(hand, IR ? glove : skin, new RoundedBoxGeometry(0.026, 0.07, 0.08, 3, 0.011), M(V(0, -0.035, 0.03)));
      const cx = n.x * 0.04, cz = 0.075, rr = 0.041;
      const arc = (y, a0, a1, steps = 10) => { const pts = []; for (let k = 0; k <= steps; k++) { const a = a0 + (a1 - a0) * k / steps; pts.push(V(cx + Math.cos(a) * rr * n.x, y - k * 0.0006, cz + Math.sin(a) * rr)); } return pts; };
      [[-0.012, 0.0085], [-0.031, 0.009], [-0.049, 0.0086], [-0.065, 0.0076]].forEach(([y, rad], fi) => {
        const pts = [V(n.x * 0.004, y, 0.068), ...arc(y, Math.PI * 0.95, -Math.PI * (0.2 - fi * 0.03))];
        kit.add(hand, IR ? glove : skin, tube(pts, t => rad * (1 - t * 0.2) * (1 + 0.12 * Math.exp(-(((t - 0.3) / 0.05) ** 2)) + 0.1 * Math.exp(-(((t - 0.62) / 0.05) ** 2))), 8, 30));
        kit.add(hand, IR ? glove : skin, new THREE.SphereGeometry(rad * 1.1, 10, 8), M(pts[0]));
        kit.add(hand, IR ? glove : skin, new THREE.SphereGeometry(rad * 0.95, 10, 8), M(pts[pts.length - 1]));
      });
      const th = [V(n.x * 0.012, 0.004, 0.035), ...arc(0.006, -Math.PI * 0.95, -Math.PI * 0.45, 6)];
      kit.add(hand, IR ? glove : skin, tube(th, t => 0.0098 * (1 - t * 0.25), 8, 16));
      kit.add(hand, IR ? glove : skin, new THREE.SphereGeometry(0.0074, 10, 8), M(th[th.length - 1]));
      return { g, hand, grip: V(hand.position.x + cx, hand.position.y - 0.035, hand.position.z + cz) };
    }
    kit.add(hand, IR ? glove : skin, new RoundedBoxGeometry(0.026, 0.085, 0.068, 3, 0.011), M(V(0, -0.055, 0.004), [0, 0, side * (holdsStaff ? 0.0 : 0.05)]));
    const curlFor = holdsStaff ? [1.25, 1.35, 1.2] : [0.18, 0.28, 0.22];
    const fingers = [[0.027, 0.04, 0.026, 0.02, 0.0078], [0.009, 0.044, 0.028, 0.021, 0.0080], [-0.009, 0.041, 0.026, 0.02, 0.0076], [-0.026, 0.032, 0.021, 0.017, 0.0068]];
    fingers.forEach(([z, l1, l2, l3, rad], fi) => {
      let p = V(n.x * 0.002, -0.094, z + 0.004), dir = V(0, -1, 0);
      const pts = [p.clone()];
      const curl = curlFor.map(c => c * (holdsStaff ? 1 : 0.8 + fi * 0.12));
      [l1, l2, l3].forEach((len, j) => {
        dir = dir.clone().multiplyScalar(Math.cos(curl[j])).addScaledVector(n, Math.sin(curl[j])).normalize();
        // rotate the running direction: combine down with toward-palm bend progressively
        const d2 = V(0, -1, 0).multiplyScalar(Math.cos(curl.slice(0, j + 1).reduce((s2, c) => s2 + c, 0))).addScaledVector(n, Math.sin(curl.slice(0, j + 1).reduce((s2, c) => s2 + c, 0)));
        p = p.clone().addScaledVector(d2, len); pts.push(p.clone());
      });
      kit.add(hand, IR ? glove : skin, tube(pts, t => rad * (1 - t * 0.28) * (1 + 0.12 * Math.exp(-(((t - 0.36) / 0.06) ** 2)) + 0.1 * Math.exp(-(((t - 0.7) / 0.06) ** 2))), 8, 18));
      kit.add(hand, IR ? glove : skin, new THREE.SphereGeometry(rad * 0.98, 10, 8), M(pts[3]));
      kit.add(hand, IR ? glove : skin, new THREE.SphereGeometry(rad * 1.12, 10, 8), M(pts[0]));
    });
    // thumb: from the palm's front edge, angled forward and down, curling toward the palm
    {
      const tc = holdsStaff ? 0.9 : 0.3;
      const t0 = V(n.x * 0.006, -0.03, 0.03), t1 = t0.clone().add(V(n.x * 0.012 * (1 + tc), -0.03, 0.022)), t2 = t1.clone().add(V(n.x * 0.018 * (1 + tc), -0.022, 0.006 - tc * 0.012));
      kit.add(hand, IR ? glove : skin, tube([t0, t1, t2], t => 0.0105 * (1 - t * 0.3), 8, 14));
      kit.add(hand, IR ? glove : skin, new THREE.SphereGeometry(0.0075, 10, 8), M(t2));
    }
    return { g, hand };
  }
  const armL = arm(1, false), armR = arm(-1, true);
  armL.g.name = 'ArmL'; armR.g.name = 'ArmR';

  // ---------- staff ----------
  const staff = new THREE.Group(); staff.name = 'Staff'; staff.position.set(armR.hand.position.x + 0.026, armR.hand.position.y - 0.105, armR.hand.position.z + 0.004); armR.g.add(staff);
  if (armR.grip) staff.position.copy(armR.grip).add(V(0.0099, 0, 0.0073));   // centre the shaft (which wobbles slightly) in the fist
  if (weapon === 'wand') {
    // carved wand held loosely, pointing forward and down
    staff.rotation.x = 2.25;
    const wp = [];
    for (let k = 0; k <= 8; k++) { const t = k / 8; wp.push(V(Math.sin(t * 4) * 0.004, -0.07 + t * 0.42, Math.cos(t * 3) * 0.003)); }
    const bone = new THREE.MeshStandardMaterial({ map: cloth(T ? 0xdccdaa : F || DV || OUT ? L.wood : 0xe9e2d0, 128, true), roughness: 0.45 });
    kit.add(staff, bone, tube(wp, t => (t < 0.32 ? 0.0105 + 0.002 * Math.sin(t * 60) : 0.0075 - (t - 0.32) * 0.0068), 10, 48, 0.2, 2));
    const wRing = TC ? metal : trim;
    kit.add(staff, wRing, new THREE.SphereGeometry(0.012, 14, 10), M(V(0, -0.075, 0)));
    for (const y of [0.0, 0.06]) kit.add(staff, wRing, new THREE.TorusGeometry(0.0115, 0.0025, 6, 18), M(V(0, y, 0), [Math.PI / 2, 0, 0]));
    const tip = new THREE.Object3D(); tip.name = 'StaffTip'; tip.position.copy(wp[8]); staff.add(tip);
    kit.add(staff, glow, new THREE.SphereGeometry(0.004, 8, 6), M(wp[8]));
    kit.build();
    root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    return { root, body, head, armL: { sh: armL.g }, armR: { sh: armR.g }, staff, tip, glowMat: glow };
  }
  const sp = [];
  for (let k = 0; k <= 10; k++) { const t = k / 10; sp.push(V(Math.sin(t * 7 + 1) * 0.012, -0.83 + t * 1.86, Math.cos(t * 5) * 0.012)); }
  const sWood = IR ? new THREE.MeshStandardMaterial({ name: 'SteelStaff', color: 0x4a4d53, metalness: 0.7, roughness: 0.3 }) : PB ? new THREE.MeshStandardMaterial({ name: 'SteelStaff', color: 0xc9ced5, metalness: 0.6, roughness: 0.26 }) : H ? new THREE.MeshStandardMaterial({ map: cloth(0xeeebe4, 128, true), roughness: 0.5 }) : wood;
  const sWrap = IR ? glove : PB ? new THREE.MeshStandardMaterial({ color: 0xb3b8bf, metalness: 0.6, roughness: 0.32 }) : H ? new THREE.MeshStandardMaterial({ color: 0xf3f0ea, roughness: 0.7 }) : leather;
  const sMetal = IR ? new THREE.MeshStandardMaterial({ color: 0x55585e, metalness: 0.75, roughness: 0.25 }) : PB ? new THREE.MeshStandardMaterial({ color: 0xd2d6dc, metalness: 0.65, roughness: 0.2 }) : H ? new THREE.MeshStandardMaterial({ color: 0xe8ecf0, metalness: 0.6, roughness: 0.3 }) : metal;
  kit.add(staff, sWood, tube(sp, t => 0.019 + t * 0.008 + 0.006 * Math.exp(-(((t - 0.3) / 0.03) ** 2)) + 0.005 * Math.exp(-(((t - 0.72) / 0.03) ** 2)), 10, 60, 0.35, 4));
  // leather grip wrap & metal ferrule
  const wrap = [];
  for (let k = 0; k <= 60; k++) { const u = k / 60, a = u * Math.PI * 2 * 7; wrap.push(V(Math.cos(a) * 0.026, -0.09 + u * 0.18, Math.sin(a) * 0.026)); }
  if (H) kit.add(staff, sWrap, new THREE.CylinderGeometry(0.028, 0.028, 0.11, 18), M(V(-0.0099, -0.005, -0.0073)));
  else kit.add(staff, sWrap, tube(wrap, () => 0.0045, 5, 140));
  kit.add(staff, sMetal, new THREE.CylinderGeometry(0.022, 0.016, 0.06, 12), M(V(0.008, -0.8, 0.012)));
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
    const cs = PB || IR ? 1.6 : 1;   // the elder's crystal is much larger
    const SC = new THREE.Matrix4().makeTranslation(top.x, top.y, top.z).multiply(new THREE.Matrix4().makeScale(cs, cs, cs)).multiply(new THREE.Matrix4().makeTranslation(-top.x, -top.y, -top.z));
    const addC = (mat, geo, m) => { if (m) geo.applyMatrix4(m); kit.add(staff, mat, geo, SC); };
    // claw of three prongs holding a cluster of hexagonal crystals
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2;
      addC(sMetal, tube([top.clone(), top.clone().add(V(Math.cos(a) * 0.035, 0.04, Math.sin(a) * 0.035)), top.clone().add(V(Math.cos(a) * 0.03, 0.09, Math.sin(a) * 0.03)), top.clone().add(V(Math.cos(a) * 0.015, 0.11, Math.sin(a) * 0.015))], taper(0.006, 0.002), 5, 12));
    }
    const hex = (h, r) => {
      const a = new THREE.CylinderGeometry(r, r, h, 6, 1, true); a.translate(0, h / 2, 0);
      const b = new THREE.ConeGeometry(r, r * 1.8, 6, 1, true); b.translate(0, h + r * 0.9, 0);
      const c = new THREE.CircleGeometry(r, 6); c.rotateX(Math.PI / 2);
      return mergeGeometries([a, b, c].map(g => g.toNonIndexed()), false);
    };
    const base = top.clone().add(V(0, 0.03, 0));
    if (PB || IR) {
      // the elder: a smooth light-violet crystal sphere cradled in the steel claw (the armoured one: black crystal)
      const orbMat = new THREE.MeshPhysicalMaterial({ name: 'GlowCrystal', color: IR ? 0x050506 : 0xdac9ff, emissive: IR ? 0x000000 : L.glow, emissiveIntensity: IR ? 0 : 1.0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 });
      const oc = top.clone().add(V(0, 0.064, 0));
      addC(orbMat, new THREE.SphereGeometry(0.031, 40, 28), M(oc));
      if (!IR) addC(glow, new THREE.SphereGeometry(0.012, 16, 12), M(oc));
      tip.position.copy(oc).sub(top).multiplyScalar(cs).add(top);
    } else {
    [[0.14, 0.02, 0, 0], [0.09, 0.013, 0.45, 0.4], [0.08, 0.012, -0.4, 0.3], [0.07, 0.011, 0.2, -0.5], [0.06, 0.01, -0.3, -0.45]].forEach(([h, r, rx, rz]) => {
      addC(crystal, hex(h, r), M(base, [rx, R() * 3, rz]));
    });
    addC(glow, new THREE.IcosahedronGeometry(0.018, 1), M(base.clone().add(V(0, 0.04, 0))));
    tip.position.copy(base).add(V(0, 0.1, 0)).sub(top).multiplyScalar(cs).add(top);
    }
  }

  kit.build();
  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return { root, body, head, armL: { sh: armL.g }, armR: { sh: armR.g }, staff, tip, glowMat: glow };
}
