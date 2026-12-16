// Procedural PBR-ish textures drawn on canvas: colour map + normal map (from a height map).
// Each texture covers `meters` metres, so meshes with world-space UVs (1 uv = 1 m) set repeat = 1 / meters.
import * as THREE from 'three';

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

function normalFromHeight(h, S, strength) {
  const out = new Uint8ClampedArray(S * S * 4);
  const H = (x, y) => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength, dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    out[i] = (-dx / l * 0.5 + 0.5) * 255; out[i + 1] = (dy / l * 0.5 + 0.5) * 255; out[i + 2] = (1 / l * 0.5 + 0.5) * 255; out[i + 3] = 255;
  }
  const c = document.createElement('canvas'); c.width = c.height = S;
  c.getContext('2d').putImageData(new ImageData(out, S, S), 0, 0);
  return c;
}

function finish(colorCanvas, heightArr, S, meters, strength, aniso) {
  const map = new THREE.CanvasTexture(colorCanvas); map.colorSpace = THREE.SRGBColorSpace;
  const nmap = new THREE.CanvasTexture(normalFromHeight(heightArr, S, strength));
  for (const t of [map, nmap]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / meters, 1 / meters); t.anisotropy = aniso; }
  return { map, normalMap: nmap };
}

// value noise for weathering
function noiseField(S, cell, R) {
  const g = (cell + 1) * (cell + 1), v = new Float32Array(g); for (let i = 0; i < g; i++) v[i] = R();
  const f = new Float32Array(S * S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const fx = x / S * cell, fy = y / S * cell, ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const a = v[iy * (cell + 1) + ix], b = v[iy * (cell + 1) + (ix + 1) % (cell + 1)], c = v[((iy + 1) % (cell + 1)) * (cell + 1) + ix], d = v[((iy + 1) % (cell + 1)) * (cell + 1) + (ix + 1) % (cell + 1)];
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    f[y * S + x] = (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
  }
  return f;
}

// coursed stone blocks (ashlar). colors: array of [r,g,b]
export function stoneTexture({ seed = 1, S = 1024, meters = 4, rowH = 0.32, minW = 0.4, maxW = 1.0, colors, mortar = [70, 64, 58], grime = 0.35, streaks = 0, strength = 2.2, aniso = 8 }) {
  const R = rng(seed);
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const img = g.createImageData(S, S), px = img.data;
  const h = new Float32Array(S * S);
  const n1 = noiseField(S, 8, R), n2 = noiseField(S, 32, R), n3 = noiseField(S, 96, R);
  const ppm = S / meters, rowPx = Math.round(rowH * ppm), rows = Math.round(S / rowPx);
  const blockOf = new Int32Array(S * S).fill(-1); const blocks = [];
  // lay out blocks row by row
  for (let r = 0; r < rows; r++) {
    let x = Math.floor(R() * maxW * ppm);
    const y0 = r * Math.round(S / rows), y1 = (r + 1) * Math.round(S / rows);
    const start = x;
    while (x < start + S) {
      const w = Math.round((minW + R() * (maxW - minW)) * ppm);
      const col = colors[Math.floor(R() * colors.length)], jit = 0.85 + R() * 0.3;
      blocks.push({ col: col.map(v => v * jit), bump: R() * 0.25 });
      const id = blocks.length - 1;
      for (let yy = y0; yy < y1; yy++) for (let xx = x; xx < Math.min(x + w, start + S); xx++) blockOf[yy * S + (xx % S)] = id;
      x += w;
    }
  }
  const mortarPx = Math.max(2, Math.round(0.012 * ppm));
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = y * S + x, id = blockOf[i];
    // distance to block edge (approx): check neighbours
    let edge = 99;
    for (let d = 1; d <= mortarPx + 4; d++) {
      if (blockOf[y * S + (x + d) % S] !== id || blockOf[y * S + (x - d + S) % S] !== id || blockOf[((y + d) % S) * S + x] !== id || blockOf[((y - d + S) % S) * S + x] !== id) { edge = d; break; }
    }
    const isM = edge <= mortarPx * 0.5 || id < 0;
    const nn = n1[i] * 0.5 + n2[i] * 0.3 + n3[i] * 0.2;
    let col, ht;
    if (isM) { col = mortar.map(v => v * (0.8 + n3[i] * 0.4)); ht = 0.05 + n3[i] * 0.05; }
    else {
      const b = blocks[id]; const bev = Math.min(1, (edge - mortarPx * 0.5) / 4);
      const chip = n3[i] > 0.82 ? 0.75 : 1;
      col = b.col.map(v => v * (0.78 + nn * 0.4) * chip * (0.85 + 0.15 * bev));
      ht = 0.45 + b.bump + nn * 0.35 * 0.6 + bev * 0.2 - (chip < 1 ? 0.12 : 0);
    }
    // weathering: dark grime at the bottom of the tile and random vertical streaks
    const gr = grime * Math.max(0, n1[i] - 0.45) * 1.6;
    const st = streaks ? streaks * Math.max(0, noiseField.cache ? 0 : 0) : 0;
    const k = 1 - gr - st;
    px[i * 4] = col[0] * k; px[i * 4 + 1] = col[1] * k; px[i * 4 + 2] = col[2] * k; px[i * 4 + 3] = 255;
    h[i] = ht;
  }
  if (streaks) {   // rain streaks running down
    const sn = noiseField(S, 40, R);
    for (let x = 0; x < S; x++) { const sx = sn[x]; if (sx < 0.62) continue; const a = (sx - 0.62) * streaks * 2.2; for (let y = 0; y < S; y++) { const i = (y * S + x) * 4, f = 1 - a * (0.6 + 0.4 * n2[y * S + x]); px[i] *= f; px[i + 1] *= f; px[i + 2] *= f; } }
  }
  g.putImageData(img, 0, 0);
  return finish(c, h, S, meters, strength, aniso);
}

// slate roof: overlapping rows of rectangular tiles
export function slateTexture({ seed = 5, S = 512, meters = 3, aniso = 8 }) {
  const R = rng(seed);
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const img = g.createImageData(S, S), px = img.data, h = new Float32Array(S * S);
  const rows = 12, rowPx = S / rows, tiles = 10, tPx = S / tiles, n = noiseField(S, 48, R);
  const shade = []; for (let r = 0; r < rows; r++) { shade[r] = []; for (let t = 0; t <= tiles; t++) shade[r][t] = 0.75 + R() * 0.4; }
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const r = Math.floor(y / rowPx), fy = (y % rowPx) / rowPx, off = (r % 2) * tPx / 2, t = Math.floor(((x + off) % S) / tPx), fx = ((x + off) % tPx) / tPx;
    const gap = fx < 0.03 || fx > 0.97;
    const s = shade[r][t] * (0.85 + n[y * S + x] * 0.3), i = (y * S + x) * 4;
    const base = gap ? [20, 22, 26] : [58 * s, 64 * s, 74 * s];
    const k = 0.75 + 0.25 * fy;   // darker under the overlapping row
    px[i] = base[0] * k; px[i + 1] = base[1] * k; px[i + 2] = base[2] * k; px[i + 3] = 255;
    h[y * S + x] = gap ? 0 : 0.3 + fy * 0.6 + n[y * S + x] * 0.1;
  }
  g.putImageData(img, 0, 0);
  return finish(c, h, S, meters, 3.0, aniso);
}

// paving: small rectangular setts in running bond
export function pavingTexture({ seed = 9, S = 1024, meters = 4, aniso = 8 }) {
  const R = rng(seed);
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const img = g.createImageData(S, S), px = img.data, h = new Float32Array(S * S);
  const ppm = S / meters, bw = 0.3 * ppm, bh = 0.15 * ppm, rows = Math.round(S / bh), cols = Math.round(S / bw);
  const n1 = noiseField(S, 6, R), n2 = noiseField(S, 64, R);
  const shade = []; for (let r = 0; r < rows; r++) { shade[r] = []; for (let t = 0; t <= cols; t++) shade[r][t] = [0.8 + R() * 0.35, R()]; }
  const BH = S / rows, BW = S / cols;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const r = Math.floor(y / BH), off = (r % 2) * BW / 2, xx = (x + off) % S, t = Math.floor(xx / BW);
    const fx = (xx % BW) / BW, fy = (y % BH) / BH, e = Math.min(fx, 1 - fx, fy * 2, (1 - fy) * 2);
    const i = y * S + x, [s, hue] = shade[r][t];
    const joint = e < 0.05;
    const base = hue < 0.5 ? [150, 142, 128] : [132, 130, 124];
    const k = joint ? 0.42 : s * (0.85 + n2[i] * 0.25) * (0.9 + n1[i] * 0.2);
    px[i * 4] = base[0] * k; px[i * 4 + 1] = base[1] * k; px[i * 4 + 2] = base[2] * k; px[i * 4 + 3] = 255;
    h[i] = joint ? 0 : 0.4 + Math.min(1, e * 5) * 0.4 + n2[i] * 0.15;
  }
  g.putImageData(img, 0, 0);
  return finish(c, h, S, meters, 2.5, aniso);
}

// wooden door planks with iron straps
export function woodTexture({ seed = 13, S = 512, meters = 2, aniso = 8 }) {
  const R = rng(seed);
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d');
  const img = g.createImageData(S, S), px = img.data, h = new Float32Array(S * S), n = noiseField(S, 24, R);
  const planks = 8, pw = S / planks; const ps = []; for (let k = 0; k < planks; k++) ps.push(0.75 + R() * 0.35);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const p = Math.floor(x / pw), fx = (x % pw) / pw, i = y * S + x;
    const grain = 0.85 + 0.15 * Math.sin((x * 0.9 + n[i] * 40) * 0.6);
    const strap = (y % (S / 2)) < S * 0.04;
    let col = strap ? [38, 36, 34] : [74 * ps[p] * grain, 50 * ps[p] * grain, 32 * ps[p] * grain];
    if (!strap && (fx < 0.04 || fx > 0.96)) col = col.map(v => v * 0.4);
    px[i * 4] = col[0]; px[i * 4 + 1] = col[1]; px[i * 4 + 2] = col[2]; px[i * 4 + 3] = 255;
    h[i] = strap ? 1 : (fx < 0.04 || fx > 0.96) ? 0.1 : 0.5 + grain * 0.1;
  }
  g.putImageData(img, 0, 0);
  return finish(c, h, S, meters, 2.0, aniso);
}

// soft round sprite for particles
export function dotSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
