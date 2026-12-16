import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { floorTextures, stoneTexture, barkTexture, leafTexture, grassTexture, grassCardTexture, rng, noise3 } from './textures.js';

export const ARENA_R = 17;        // playable radius
export const WALL_R = 18.6;

// Tapered, gnarled tube along a curve
function taperedTube(curve, segs, radial, r0, r1, wobble, seed) {
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, false);
  const pos = g.attributes.position;
  const v = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const ring = Math.floor(i / (radial + 1));
    const t = ring / segs;
    curve.getPointAt(t, c);
    v.fromBufferAttribute(pos, i).sub(c);
    const ang = Math.atan2(v.z, v.x);
    const n = noise3(Math.cos(ang) * 2 + seed, t * 6, Math.sin(ang) * 2);
    const rad = (r0 + (r1 - r0) * Math.pow(t, 0.8)) * (1 + (n - 0.5) * wobble);
    v.multiplyScalar(rad).add(c);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

function makeTree(R, barkMat, leafData, scale = 1, seed = 0) {
  const group = new THREE.Group();
  const H = (5.5 + R() * 2.5) * scale;
  const lean = new THREE.Vector2(R() - 0.5, R() - 0.5).multiplyScalar(1.4 * scale);
  const pts = [];
  for (let i = 0; i <= 6; i++) {
    const t = i / 6;
    pts.push(new THREE.Vector3(
      lean.x * t * t + Math.sin(t * 5 + seed) * 0.35 * scale,
      t * H,
      lean.y * t * t + Math.cos(t * 4 + seed) * 0.35 * scale));
  }
  const trunkCurve = new THREE.CatmullRomCurve3(pts);
  const baseR = (0.75 + R() * 0.25) * scale;
  const trunk = new THREE.Mesh(taperedTube(trunkCurve, 28, 14, baseR, baseR * 0.35, 0.55, seed), barkMat);
  trunk.castShadow = trunk.receiveShadow = true;
  group.add(trunk);

  // flared roots
  const nRoots = 5 + Math.floor(R() * 3);
  for (let i = 0; i < nRoots; i++) {
    const a = (i / nRoots) * Math.PI * 2 + R() * 0.5;
    const len = (1.4 + R() * 1.2) * scale;
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * baseR * 0.3, 1.0 * scale, Math.sin(a) * baseR * 0.3),
      new THREE.Vector3(Math.cos(a) * baseR * 1.0, 0.35 * scale, Math.sin(a) * baseR * 1.0),
      new THREE.Vector3(Math.cos(a + 0.2) * (baseR + len * 0.6), 0.05, Math.sin(a + 0.2) * (baseR + len * 0.6)),
      new THREE.Vector3(Math.cos(a + 0.3) * (baseR + len), -0.15, Math.sin(a + 0.3) * (baseR + len)),
    ]);
    const m = new THREE.Mesh(taperedTube(c, 10, 8, baseR * 0.45, 0.04, 0.4, seed + i), barkMat);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }

  // branches + leaf clusters
  const clusters = [];
  const nBr = 5 + Math.floor(R() * 3);
  for (let i = 0; i < nBr; i++) {
    const t = 0.5 + (i / nBr) * 0.45;
    const start = trunkCurve.getPointAt(t);
    const a = R() * Math.PI * 2;
    const L = (2.2 + R() * 2.2) * scale;
    const mid = start.clone().add(new THREE.Vector3(Math.cos(a) * L * 0.5, L * 0.25 + R() * 0.6, Math.sin(a) * L * 0.5));
    const end = start.clone().add(new THREE.Vector3(Math.cos(a + 0.3) * L, L * 0.45 + R() * 0.8, Math.sin(a + 0.3) * L));
    const c = new THREE.CatmullRomCurve3([start, mid, end]);
    const m = new THREE.Mesh(taperedTube(c, 10, 7, baseR * 0.33 * (1 - t * 0.5), 0.05, 0.3, seed + i * 3), barkMat);
    m.castShadow = true;
    group.add(m);
    clusters.push(end, mid.clone().lerp(end, 0.4));
  }
  const top = trunkCurve.getPointAt(1);
  clusters.push(top.clone().add(new THREE.Vector3(0, 0.6, 0)));

  // leaf cards around cluster centers
  const dummy = new THREE.Object3D();
  for (const cpos of clusters) {
    const rad = (1.3 + R() * 0.9) * scale;
    for (let k = 0; k < 26; k++) {
      const dir = new THREE.Vector3(R() - 0.5, (R() - 0.35) * 0.8, R() - 0.5).normalize();
      dummy.position.copy(cpos).addScaledVector(dir, rad * Math.cbrt(R()));
      dummy.rotation.set(R() * Math.PI, R() * Math.PI, R() * Math.PI);
      const s = (1.3 + R() * 0.9) * scale;
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      leafData.push({ m: dummy.matrix.clone(), group, shade: 0.55 + R() * 0.5 });
    }
  }
  return { group, height: H, radius: baseR * 0.95 };
}

export function buildWorld(scene) {
  const R = rng(2024);
  const out = { trees: [], braziers: [], flickerLights: [] };

  // ---------- sky ----------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position.z = gl_Position.w; }`,
    fragmentShader: `
      varying vec3 vDir; uniform float uTime;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      void main(){
        float y = vDir.y;
        vec3 horizon = vec3(1.0, 0.52, 0.26);
        vec3 mid = vec3(0.42, 0.28, 0.42);
        vec3 zen = vec3(0.05, 0.08, 0.20);
        vec3 col = mix(horizon, mid, smoothstep(0.0, 0.18, y));
        col = mix(col, zen, smoothstep(0.15, 0.7, y));
        col = mix(col, vec3(0.12,0.10,0.10), smoothstep(0.0, -0.2, y));
        // sun glow
        vec3 sunDir = normalize(vec3(-0.75, 0.12, -0.65));
        float s = max(dot(vDir, sunDir), 0.0);
        col += vec3(1.0, 0.6, 0.3) * pow(s, 18.0) * 0.9 + vec3(1.0,0.85,0.6) * pow(s, 600.0) * 6.0;
        // stars
        vec2 g = floor(vDir.xz / (vDir.y + 0.4) * 180.0);
        float st = step(0.997, h(g)) * smoothstep(0.25, 0.6, y);
        col += vec3(st) * (0.6 + 0.4 * sin(uTime * 2.0 + h(g) * 50.0));
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), skyMat);
  scene.add(sky);
  out.sky = skyMat;
  scene.fog = new THREE.FogExp2(0x6a4a52, 0.018);

  // ---------- lights ----------
  const hemi = new THREE.HemisphereLight(0x9fb2e0, 0x4a3828, 1.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffb27a, 3.2);
  sun.position.set(-30, 16, -26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -26; sc.right = 26; sc.top = 26; sc.bottom = -26; sc.near = 1; sc.far = 90;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0x7f9cff, 0.7);
  rim.position.set(20, 12, 25);
  scene.add(rim);

  // ---------- ground ----------
  const ft = floorTextures(1536);
  const floorMat = new THREE.MeshStandardMaterial({
    map: ft.map, bumpMap: ft.bumpMap, bumpScale: 2.2, roughnessMap: ft.roughnessMap,
    roughness: 0.95, metalness: 0, emissive: 0xffa040, emissiveMap: ft.emissiveMap, emissiveIntensity: 0.4,
  });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(WALL_R + 0.4, 96), floorMat);
  floor.rotation.x = -Math.PI / 2;
  // remap UVs from circle to texture (circle geometry uvs are already 0..1)
  floor.receiveShadow = true;
  scene.add(floor);
  out.floorMat = floorMat;

  const grass = new THREE.Mesh(new THREE.RingGeometry(WALL_R + 0.2, 160, 64, 4),
    new THREE.MeshStandardMaterial({ map: grassTexture(), roughness: 1 }));
  grass.rotation.x = -Math.PI / 2; grass.position.y = -0.02;
  grass.receiveShadow = true;
  scene.add(grass);

  // ---------- ring wall of stone blocks ----------
  const st = stoneTexture(512);
  const stoneMat = new THREE.MeshStandardMaterial({ map: st.map, bumpMap: st.bumpMap, bumpScale: 3, roughness: 0.92 });
  const blockGeo = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2);
  {
    const p = blockGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      p.setXYZ(i, p.getX(i) * (1 + (Math.random() - 0.5) * 0.08), p.getY(i) * (1 + (Math.random() - 0.5) * 0.08), p.getZ(i) * (1 + (Math.random() - 0.5) * 0.08));
    }
    blockGeo.computeVertexNormals();
  }
  const blocks = [];
  const nB = 76;
  for (let layer = 0; layer < 3; layer++) {
    for (let i = 0; i < nB; i++) {
      const a = (i + layer * 0.5) / nB * Math.PI * 2;
      // gaps / ruined sections
      const ruin = Math.sin(a * 3 + 1) + Math.sin(a * 7) * 0.5;
      if (layer === 2 && ruin > -0.2) continue;
      if (layer === 1 && ruin > 0.9) continue;
      if (R() < 0.05 * layer) continue;
      const w = (2 * Math.PI * WALL_R) / nB * 0.97;
      const h = 0.55 + R() * 0.1;
      blocks.push({ a, x: Math.cos(a) * (WALL_R + (R() - 0.5) * 0.1), z: Math.sin(a) * (WALL_R + (R() - 0.5) * 0.1), y: layer * 0.58 + h / 2, w, h, d: 0.9, rot: (R() - 0.5) * 0.06 });
    }
  }
  // tumbled blocks
  for (let i = 0; i < 16; i++) {
    const a = R() * Math.PI * 2, r = WALL_R + 0.8 + R() * 1.5;
    blocks.push({ a: a + R(), x: Math.cos(a) * r, z: Math.sin(a) * r, y: 0.25, w: 1.4, h: 0.55, d: 0.9, rot: R() * 0.6, tilt: R() * 0.4 });
  }
  const wall = new THREE.InstancedMesh(blockGeo, stoneMat, blocks.length);
  const d = new THREE.Object3D();
  blocks.forEach((b, i) => {
    d.position.set(b.x, b.y, b.z);
    d.rotation.set(b.tilt || 0, -b.a + Math.PI / 2 + b.rot, 0);
    d.scale.set(b.w, b.h, b.d);
    d.updateMatrix(); wall.setMatrixAt(i, d.matrix);
    const t = 0.75 + R() * 0.35; wall.setColorAt(i, new THREE.Color(t, t * 0.98, t * 0.93));
  });
  wall.castShadow = wall.receiveShadow = true;
  scene.add(wall);

  // ---------- pillars, some broken, two with braziers ----------
  const pillarMat = stoneMat;
  const nP = 10;
  for (let i = 0; i < nP; i++) {
    const a = (i / nP) * Math.PI * 2 + 0.31;
    const broken = i % 3 === 1;
    const h = broken ? 1.6 + R() * 1.6 : 4.6 + R() * 0.8;
    const g = new THREE.Group();
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.5), pillarMat);
    base.position.y = 0.25; g.add(base);
    const colGeo = new THREE.CylinderGeometry(0.52, 0.6, h, 16, 6);
    // fluting + erosion
    const p = colGeo.attributes.position;
    for (let k = 0; k < p.count; k++) {
      const x = p.getX(k), z = p.getZ(k), y = p.getY(k);
      const ang = Math.atan2(z, x);
      const f = 1 - 0.04 * Math.pow(Math.abs(Math.cos(ang * 6)), 3) - noise3(x * 2, y * 1.5 + i, z * 2) * 0.12;
      p.setX(k, x * f); p.setZ(k, z * f);
      if (broken && y > h / 2 - 0.01) p.setY(k, y - noise3(x * 3, i, z * 3) * 0.7);
    }
    colGeo.computeVertexNormals();
    const col = new THREE.Mesh(colGeo, pillarMat);
    col.position.y = 0.5 + h / 2; g.add(col);
    if (!broken) {
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.4, 1.4), pillarMat);
      cap.position.y = 0.5 + h + 0.2; g.add(cap);
    }
    g.position.set(Math.cos(a) * (WALL_R + 1.0), 0, Math.sin(a) * (WALL_R + 1.0));
    g.rotation.y = -a;
    g.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
    scene.add(g);
    if (!broken && (i === 2 || i === 7 || i === 4 || i === 9)) {
      const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.3, 0.4, 16, 1, true),
        new THREE.MeshStandardMaterial({ color: 0x3b2a1a, metalness: 0.8, roughness: 0.45, side: THREE.DoubleSide }));
      bowl.position.y = 0.5 + h + 0.6; g.add(bowl);
      const coal = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: 0x220800, emissive: 0xff5a10, emissiveIntensity: 2.5 }));
      coal.position.y = 0.5 + h + 0.55; g.add(coal);
      const wp = new THREE.Vector3(); g.updateMatrixWorld(true); coal.getWorldPosition(wp);
      out.braziers.push(wp.clone().add(new THREE.Vector3(0, 0.15, 0)));
      if (i === 2 || i === 7) {
        const L = new THREE.PointLight(0xff8a3a, 30, 22, 1.6);
        L.position.copy(wp).add(new THREE.Vector3(0, 0.6, 0));
        scene.add(L);
        out.flickerLights.push({ L, base: 30, seed: R() * 10 });
      }
    }
  }

  // ---------- old trees ----------
  const bt = barkTexture(512);
  bt.map.repeat.set(3, 2); bt.bumpMap.repeat.set(3, 2);
  const barkMat = new THREE.MeshStandardMaterial({ map: bt.map, bumpMap: bt.bumpMap, bumpScale: 4, roughness: 0.95 });
  const leafTex = leafTexture(256);
  const leafData = [];
  const arenaTrees = [[-5.5, 5.5], [5.5, -5.5], [-8.5, -7.5], [8.5, 7.5], [0.5, 11.5], [-0.5, -11.5], [-11.5, 3], [11.5, -3]];
  arenaTrees.forEach(([x, z], i) => {
    const t = makeTree(R, barkMat, leafData, 0.9 + R() * 0.2, i * 3.7);
    t.group.position.set(x, 0, z);
    t.group.rotation.y = R() * Math.PI * 2;
    scene.add(t.group);
    out.trees.push({ x, z, r: t.radius + 0.1, h: t.height });
  });
  // backdrop forest
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + R() * 0.2;
    const r = WALL_R + 6 + R() * 14;
    const t = makeTree(R, barkMat, leafData, 1.3 + R() * 0.7, 100 + i);
    t.group.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    t.group.rotation.y = R() * 6;
    scene.add(t.group);
  }
  // merge every bark mesh into a single draw call
  {
    const geos = [], groups = [];
    scene.updateMatrixWorld(true);
    scene.traverse(o => { if (o.isMesh && o.material === barkMat) { const g = o.geometry.clone().applyMatrix4(o.matrixWorld); geos.push(g); groups.push(o); } });
    const merged = mergeGeometries(geos, false);
    groups.forEach(o => o.parent.remove(o));
    const bark = new THREE.Mesh(merged, barkMat);
    bark.castShadow = bark.receiveShadow = true;
    scene.add(bark);
  }
  const leafMat = new THREE.MeshStandardMaterial({
    map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85,
    color: 0xffffff,
  });
  // leaves right in front of a camera are cut away so foliage never blinds a player's view
  leafMat.onBeforeCompile = sh => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
      { float dcam = length(vViewPosition); if (dcam < 2.6) { float h = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453); if (h > (dcam - 1.6)) discard; } }`);
  };
  const leafGeo = new THREE.PlaneGeometry(1, 1);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, leafData.length);
  const tmp = new THREE.Matrix4();
  leafData.forEach((l, i) => {
    l.group.updateMatrixWorld(true);
    tmp.multiplyMatrices(l.group.matrixWorld, l.m);
    leaves.setMatrixAt(i, tmp);
    const s = l.shade;
    leaves.setColorAt(i, new THREE.Color(s * 0.95, s, s * 0.7));
  });
  leaves.castShadow = true; leaves.receiveShadow = true;
  scene.add(leaves);
  out.leaves = leaves;

  // grass tufts / ferns along inner wall edge
  const tuftGeo = new THREE.PlaneGeometry(1, 0.7);
  tuftGeo.translate(0, 0.35, 0);
  const t2 = tuftGeo.clone().rotateY(Math.PI / 2);
  const t3 = tuftGeo.clone().rotateY(Math.PI / 4);
  const merged = new THREE.BufferGeometry();
  {
    const geos = [tuftGeo, t2, t3];
    const pos = [], uv = [], nor = [], idx = []; let off = 0;
    for (const g of geos) {
      pos.push(...g.attributes.position.array); uv.push(...g.attributes.uv.array);
      for (let k = 0; k < g.attributes.position.count; k++) nor.push(0, 1, 0);
      idx.push(...Array.from(g.index.array, v => v + off)); off += g.attributes.position.count;
    }
    merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    merged.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    merged.setIndex(idx);
  }
  const tufts = new THREE.InstancedMesh(merged, new THREE.MeshStandardMaterial({ map: grassCardTexture(), alphaTest: 0.4, roughness: 1, side: THREE.DoubleSide }), 420);
  for (let i = 0; i < 420; i++) {
    const a = R() * Math.PI * 2;
    const inner = i < 260;
    const r = inner ? WALL_R - 0.5 - Math.pow(R(), 2) * 2.2 : WALL_R + 0.8 + R() * 10;
    d.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    d.rotation.set((R() - 0.5) * 0.2, R() * 3, (R() - 0.5) * 0.2);
    const s = 0.6 + R() * 1.0; d.scale.set(s, s * (0.7 + R()), s);
    d.updateMatrix(); tufts.setMatrixAt(i, d.matrix);
    const g = 0.6 + R() * 0.5; tufts.setColorAt(i, new THREE.Color(g, g, g * 0.8));
  }
  tufts.receiveShadow = true;
  scene.add(tufts);

  // mushrooms & small rocks near trees
  const rockGeo = new THREE.DodecahedronGeometry(0.4, 1);
  const rocks = new THREE.InstancedMesh(rockGeo, stoneMat, 40);
  for (let i = 0; i < 40; i++) {
    const t = out.trees[i % out.trees.length];
    const a = R() * Math.PI * 2, r = t.r + 1.2 + R() * 1.5;
    d.position.set(t.x + Math.cos(a) * r, 0.05, t.z + Math.sin(a) * r);
    d.rotation.set(R() * 3, R() * 3, R() * 3);
    const s = 0.3 + R() * 0.6; d.scale.set(s, s * 0.6, s);
    d.updateMatrix(); rocks.setMatrixAt(i, d.matrix);
  }
  rocks.castShadow = rocks.receiveShadow = true;
  scene.add(rocks);

  out.update = (t) => {
    skyMat.uniforms.uTime.value = t;
    for (const f of out.flickerLights) {
      f.L.intensity = f.base * (0.8 + 0.2 * Math.sin(t * 13 + f.seed) * Math.sin(t * 7.3 + f.seed * 2) + Math.random() * 0.08);
    }
    floorMat.emissiveIntensity = 0.3 + 0.12 * Math.sin(t * 1.3);
  };
  return out;
}
