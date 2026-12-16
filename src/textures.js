import * as THREE from 'three';

// ---------- deterministic random + value noise ----------
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0; s ^= s >> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

const perm = new Uint8Array(512);
{
  const r = rng(1337);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
}
const fade = t => t * t * (3 - 2 * t);
function hash2(x, y) { return perm[(perm[x & 255] + y) & 255] / 255; }
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = fade(xf), v = fade(yf);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, y, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * noise2(x * f, y * f); f *= 2; a *= 0.5; }
  return s;
}
export function noise3(x, y, z) {
  return (noise2(x + z * 17.3, y - z * 9.1) + noise2(y * 1.3 + z * 5.7, x * 0.7 - z * 3.3)) * 0.5;
}

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

function toTex(c, srgb = true, repeat = 1) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}

// Apply per-pixel noise grain over a canvas (multiplicative-ish)
function grain(ctx, w, h, scale, amt, seedOff = 0) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = fbm(x / scale + seedOff, y / scale - seedOff, 4) - 0.5;
    const k = 1 + n * amt + (Math.random() - 0.5) * amt * 0.35;
    const i = (y * w + x) * 4;
    d[i] = Math.min(255, d[i] * k); d[i + 1] = Math.min(255, d[i + 1] * k); d[i + 2] = Math.min(255, d[i + 2] * k);
  }
  ctx.putImageData(img, 0, 0);
}

// ---------- arena floor: circular flagstones with a rune circle ----------
export function floorTextures(size = 2048) {
  const col = canvas(size), bmp = canvas(size), rough = canvas(size);
  const c = col.getContext('2d'), b = bmp.getContext('2d'), r = rough.getContext('2d');
  const R = rng(42);
  const cx = size / 2;
  c.fillStyle = '#2a2a22'; c.fillRect(0, 0, size, size);
  b.fillStyle = '#000'; b.fillRect(0, 0, size, size);
  r.fillStyle = '#fff'; r.fillRect(0, 0, size, size);

  // concentric rings of stones
  const ringW = size * 0.045;
  for (let ring = 0; ring * ringW < cx * 1.42; ring++) {
    const r0 = ring * ringW + (ring === 0 ? 0 : 3), r1 = (ring + 1) * ringW - 3;
    if (ring === 0) {
      // center disc
      const g = 120 + R() * 30;
      c.fillStyle = `rgb(${g * 0.95},${g * 0.93},${g * 0.85})`;
      c.beginPath(); c.arc(cx, cx, r1, 0, Math.PI * 2); c.fill();
      b.fillStyle = '#bbb'; b.beginPath(); b.arc(cx, cx, r1, 0, Math.PI * 2); b.fill();
      continue;
    }
    const circ = 2 * Math.PI * (r0 + r1) / 2;
    const n = Math.max(6, Math.round(circ / (ringW * (1.2 + R() * 0.6))));
    const off = R() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const a0 = off + (i / n) * Math.PI * 2 + 0.004 * size / r1;
      const a1 = off + ((i + 1) / n) * Math.PI * 2 - 0.004 * size / r1;
      const tone = 95 + R() * 60;
      const warm = R() * 12;
      const mossy = R() < 0.18;
      const path = (ctx) => {
        ctx.beginPath();
        ctx.arc(cx, cx, r1 - R() * 2, a0, a1);
        ctx.arc(cx, cx, r0 + R() * 2, a1, a0, true);
        ctx.closePath();
      };
      c.fillStyle = mossy
        ? `rgb(${tone * 0.7},${tone * 0.82},${tone * 0.55})`
        : `rgb(${tone + warm},${tone + warm * 0.6},${tone * 0.88})`;
      path(c); c.fill();
      const h = 150 + R() * 100;
      b.fillStyle = `rgb(${h},${h},${h})`; path(b); b.fill();
      const ro = 170 + R() * 70;
      r.fillStyle = `rgb(${ro},${ro},${ro})`; path(r); r.fill();
    }
  }
  // rune circle
  const runeR = ringW * 5.5;
  c.save(); c.translate(cx, cx);
  c.strokeStyle = 'rgba(255,190,110,0.95)'; c.lineWidth = size * 0.004;
  c.shadowColor = 'rgba(255,160,60,0.9)'; c.shadowBlur = size * 0.008;
  c.beginPath(); c.arc(0, 0, runeR, 0, Math.PI * 2); c.stroke();
  c.beginPath(); c.arc(0, 0, runeR * 0.86, 0, Math.PI * 2); c.stroke();
  c.lineWidth = size * 0.0025;
  for (let i = 0; i < 24; i++) {
    c.save(); c.rotate((i / 24) * Math.PI * 2); c.translate(0, -runeR * 0.93);
    c.beginPath();
    const k = i % 4;
    if (k === 0) { c.moveTo(0, -14); c.lineTo(0, 14); c.moveTo(-8, -6); c.lineTo(8, 6); }
    else if (k === 1) { c.moveTo(-8, 12); c.lineTo(0, -12); c.lineTo(8, 12); c.moveTo(-5, 3); c.lineTo(5, 3); }
    else if (k === 2) { c.arc(0, 0, 9, 0, Math.PI * 1.6); c.moveTo(0, -14); c.lineTo(0, 14); }
    else { c.moveTo(-9, -12); c.lineTo(9, 12); c.moveTo(9, -12); c.lineTo(-9, 12); }
    c.stroke(); c.restore();
  }
  // star inside
  c.beginPath();
  for (let i = 0; i <= 7; i++) {
    const a = (i * 3 / 7) * Math.PI * 2 - Math.PI / 2;
    const p = [Math.cos(a) * runeR * 0.84, Math.sin(a) * runeR * 0.84];
    i ? c.lineTo(...p) : c.moveTo(...p);
  }
  c.stroke();
  c.restore();

  // dirt / grime
  grain(c, size, size, size / 40, 0.55, 3);
  // cracks
  c.strokeStyle = 'rgba(20,18,14,0.6)'; c.lineWidth = 1.5;
  for (let i = 0; i < 160; i++) {
    let x = R() * size, y = R() * size; c.beginPath(); c.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += (R() - 0.5) * 40; y += (R() - 0.5) * 40; c.lineTo(x, y); }
    c.stroke();
  }
  // moss creeping in gaps around the outside
  const img = c.getImageData(0, 0, size, size), d = img.data;
  const bd = b.getImageData(0, 0, size, size).data;
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const i = (y * size + x) * 4;
    const dist = Math.hypot(x - cx, y - cx) / cx;
    const m = fbm(x / 60, y / 60, 4);
    const gap = bd[i] < 40;
    const mossAmt = (gap ? 0.85 : 0.0) + Math.max(0, (dist - 0.55)) * 1.4 * (m > 0.52 ? 1 : 0.2);
    if (mossAmt > 0.3) {
      const t = Math.min(1, mossAmt) * (0.6 + m * 0.5);
      d[i] = d[i] * (1 - t) + 48 * t; d[i + 1] = d[i + 1] * (1 - t) + 70 * t; d[i + 2] = d[i + 2] * (1 - t) + 30 * t;
    }
  }
  c.putImageData(img, 0, 0);
  grain(b, size, size, size / 90, 0.5, 9);

  // emissive map: only the rune circle
  const em = canvas(1024); const e = em.getContext('2d');
  e.fillStyle = '#000'; e.fillRect(0, 0, 1024, 1024);
  e.drawImage(col, 0, 0, 1024, 1024);
  const ed = e.getImageData(0, 0, 1024, 1024); const ee = ed.data;
  for (let i = 0; i < ee.length; i += 4) {
    const isRune = ee[i] > 170 && ee[i] - ee[i + 2] > 70;
    if (!isRune) { ee[i] = ee[i + 1] = ee[i + 2] = 0; }
  }
  e.putImageData(ed, 0, 0);

  return {
    map: toTex(col), bumpMap: toTex(bmp, false), roughnessMap: toTex(rough, false), emissiveMap: toTex(em),
  };
}

// ---------- generic stone blocks ----------
export function stoneTexture(size = 512, tint = [1, 1, 1]) {
  const col = canvas(size), bmp = canvas(size);
  const c = col.getContext('2d'), b = bmp.getContext('2d');
  const img = c.createImageData(size, size), bi = b.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = fbm(x / 48, y / 48, 5);
    const n2 = fbm(x / 9 + 50, y / 9, 3);
    const moss = Math.max(0, fbm(x / 80 + 9, y / 80, 4) - 0.55) * 3;
    let v = 70 + n * 90 + n2 * 30;
    const i = (y * size + x) * 4;
    img.data[i] = (v * tint[0]) * (1 - moss) + 50 * moss;
    img.data[i + 1] = (v * 0.96 * tint[1]) * (1 - moss) + 72 * moss;
    img.data[i + 2] = (v * 0.86 * tint[2]) * (1 - moss) + 34 * moss;
    img.data[i + 3] = 255;
    const h = (n * 0.7 + n2 * 0.3) * 255;
    bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = h; bi.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0); b.putImageData(bi, 0, 0);
  return { map: toTex(col), bumpMap: toTex(bmp, false) };
}

// ---------- bark ----------
export function barkTexture(size = 512) {
  const col = canvas(size), bmp = canvas(size);
  const c = col.getContext('2d'), b = bmp.getContext('2d');
  const img = c.createImageData(size, size), bi = b.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const warp = fbm(x / 120, y / 40, 3) * 30;
    const ridge = Math.abs(Math.sin((y + warp) / size * Math.PI * 22));
    const n = fbm(x / 60, y / 14, 4);
    const v = Math.pow(ridge, 0.6) * 0.6 + n * 0.5;
    const moss = Math.max(0, fbm(x / 70 + 3, y / 50, 4) - 0.5) * 2.5;
    const i = (y * size + x) * 4;
    const base = 35 + v * 70;
    img.data[i] = base * 0.92 * (1 - moss) + 55 * moss;
    img.data[i + 1] = base * 0.82 * (1 - moss) + 78 * moss;
    img.data[i + 2] = base * 0.7 * (1 - moss) + 32 * moss;
    img.data[i + 3] = 255;
    bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = v * 255; bi.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0); b.putImageData(bi, 0, 0);
  return { map: toTex(col), bumpMap: toTex(bmp, false) };
}

// ---------- leaf cluster card (alpha) ----------
export function leafTexture(size = 256) {
  const cv = canvas(size); const c = cv.getContext('2d');
  c.clearRect(0, 0, size, size);
  const R = rng(7);
  for (let i = 0; i < 70; i++) {
    const x = size * (0.15 + R() * 0.7), y = size * (0.15 + R() * 0.7);
    const a = R() * Math.PI * 2, L = size * (0.06 + R() * 0.06);
    const g = 60 + R() * 70;
    c.save(); c.translate(x, y); c.rotate(a);
    c.fillStyle = `rgb(${g * 0.55},${g},${g * 0.35})`;
    c.beginPath(); c.moveTo(-L, 0); c.quadraticCurveTo(0, -L * 0.5, L, 0); c.quadraticCurveTo(0, L * 0.5, -L, 0); c.fill();
    c.strokeStyle = `rgba(30,45,15,0.6)`; c.lineWidth = 1;
    c.beginPath(); c.moveTo(-L, 0); c.lineTo(L, 0); c.stroke();
    c.restore();
  }
  return toTex(cv);
}

// ---------- fabric ----------
export function fabricTexture(base, size = 256, fur = false) {
  const cv = canvas(size); const c = cv.getContext('2d');
  const img = c.createImageData(size, size);
  const col = new THREE.Color(base);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let k;
    if (fur) {
      k = 0.75 + fbm(x / 3, y / 14, 3) * 0.5;
    } else {
      const weave = ((x % 4 < 2) ^ (y % 4 < 2)) ? 1.04 : 0.96;
      k = weave * (0.8 + fbm(x / 30, y / 30, 4) * 0.4);
    }
    const i = (y * size + x) * 4;
    img.data[i] = Math.min(255, col.r * 255 * k);
    img.data[i + 1] = Math.min(255, col.g * 255 * k);
    img.data[i + 2] = Math.min(255, col.b * 255 * k);
    img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  return toTex(cv, true, 3);
}

// ---------- soft glow sprite ----------
export function glowTexture(size = 128) {
  const cv = canvas(size); const c = cv.getContext('2d');
  const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.2, 'rgba(255,255,255,0.6)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.15)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function grassTexture(size = 512) {
  const cv = canvas(size); const c = cv.getContext('2d');
  const img = c.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const n = fbm(x / 30, y / 30, 5), n2 = fbm(x / 4, y / 4, 2);
    const i = (y * size + x) * 4;
    const dirt = Math.max(0, fbm(x / 90 + 5, y / 90, 3) - 0.55) * 2.5;
    img.data[i] = (30 + n * 30 + n2 * 15) * (1 - dirt) + 70 * dirt;
    img.data[i + 1] = (45 + n * 45 + n2 * 20) * (1 - dirt) + 58 * dirt;
    img.data[i + 2] = (18 + n * 15) * (1 - dirt) + 38 * dirt;
    img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  return toTex(cv, true, 14);
}

export function grassCardTexture(size = 256) {
  const cv = canvas(size); const c = cv.getContext('2d');
  const R = rng(99);
  for (let i = 0; i < 60; i++) {
    const x = size * (0.1 + R() * 0.8), h = size * (0.45 + R() * 0.5), lean = (R() - 0.5) * size * 0.35;
    const g = 70 + R() * 80;
    c.strokeStyle = `rgb(${g * 0.6},${g},${g * 0.3})`; c.lineWidth = 2 + R() * 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x, size); c.quadraticCurveTo(x + lean * 0.3, size - h * 0.6, x + lean, size - h); c.stroke();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}
