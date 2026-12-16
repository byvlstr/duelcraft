import * as THREE from 'three';
import { fabricTexture, noise3 } from './textures.js';

export const WIZARDS = {
  ember: {
    id: 'ember',
    name: 'Ignatius Emberhorn',
    title: 'Sage of the Ashen Peaks',
    spell: 'Ember Bolt',
    robe: 0xb04a20, robe2: 0x6a2a12, trim: 0xc8873a, skin: 0xd9a07c, beard: 0xb5552a,
    glow: new THREE.Color(1.0, 0.45, 0.12), glowHex: 0xff7a2a, core: new THREE.Color(1, 0.85, 0.5),
  },
  frost: {
    id: 'frost',
    name: 'Halvard Rimecloak',
    title: 'Hermit of the Frozen Fen',
    spell: 'Rime Lance',
    robe: 0x3462a8, robe2: 0x1f3a70, trim: 0xe8eef5, skin: 0xe3b79a, beard: 0xcfe3f0,
    glow: new THREE.Color(0.35, 0.8, 1.0), glowHex: 0x6fd6ff, core: new THREE.Color(0.85, 0.97, 1),
  },
};

function noisy(geo, amt, freq, seed = 0) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = noise3(x * freq + seed, y * freq, z * freq) - 0.5;
    const len = Math.hypot(x, z) || 1;
    p.setXYZ(i, x + (x / len) * n * amt, y, z + (z / len) * n * amt);
  }
  geo.computeVertexNormals();
  return geo;
}

export function buildWizard(type) {
  const cfg = WIZARDS[type];
  const root = new THREE.Group();     // positioned on ground, yaw
  const body = new THREE.Group();     // bobbing / leaning
  root.add(body);

  const robeMat = new THREE.MeshPhysicalMaterial({ map: fabricTexture(cfg.robe, 256, false), roughness: 0.85, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(cfg.robe).lerp(new THREE.Color(0xffffff), 0.5) });
  const robe2Mat = new THREE.MeshPhysicalMaterial({ map: fabricTexture(cfg.robe2, 256, false), roughness: 0.9, sheen: 0.8, sheenRoughness: 0.6, sheenColor: new THREE.Color(cfg.robe2).lerp(new THREE.Color(0xffffff), 0.4) });
  const trimMat = type === 'ember'
    ? new THREE.MeshStandardMaterial({ color: 0xa8743a, metalness: 0.9, roughness: 0.42 })
    : new THREE.MeshStandardMaterial({ map: fabricTexture(cfg.trim, 256, true), roughness: 1 });
  const skinMat = new THREE.MeshStandardMaterial({ color: cfg.skin, roughness: 0.62 });
  const beardMat = new THREE.MeshStandardMaterial({ map: fabricTexture(cfg.beard, 128, true), roughness: 0.95 });
  const woodMat = new THREE.MeshStandardMaterial({ color: type === 'ember' ? 0x3e2716 : 0x5d5a55, roughness: 0.8 });
  const glowMat = new THREE.MeshStandardMaterial({ name: 'Glow', color: 0x000000, emissive: cfg.glowHex, emissiveIntensity: 4, roughness: 0.2 });
  const mats = [robeMat, robe2Mat, trimMat, skinMat, beardMat];

  // ---- robe (lathe with folds) ----
  const prof = [
    [0.47, 0.0], [0.44, 0.12], [0.38, 0.45], [0.31, 0.8], [0.26, 1.05], [0.25, 1.2], [0.27, 1.32], [0.24, 1.42], [0.12, 1.5], [0.0, 1.52],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const robeGeo = new THREE.LatheGeometry(prof, 36);
  {
    const p = robeGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = Math.atan2(z, x);
      const f = 1 + Math.sin(a * 11) * 0.045 * Math.max(0, 1 - y / 1.0) + (noise3(x * 3, y * 3, z * 3) - 0.5) * 0.08;
      p.setXYZ(i, x * f, y, z * f * (y > 0.9 ? 0.82 : 0.92));
    }
    robeGeo.computeVertexNormals();
  }
  const robe = new THREE.Mesh(robeGeo, robeMat);
  body.add(robe);
  // inner layer showing at front
  const front = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.36, 1.15, 16, 1, true, -0.6, 1.2), robe2Mat);
  front.position.set(0, 0.6, 0.08); front.scale.z = 1.12;
  body.add(front);

  // hem
  const hem = new THREE.Mesh(new THREE.TorusGeometry(0.47, 0.022, 6, 48), trimMat);
  hem.rotation.x = Math.PI / 2; hem.position.y = 0.03; hem.scale.y = 0.92; body.add(hem);
  // belt
  const belt = new THREE.Mesh(new THREE.TorusGeometry(0.255, 0.035, 8, 32), type === 'ember' ? trimMat : new THREE.MeshStandardMaterial({ color: 0x3a2a1e, roughness: 0.7 }));
  belt.rotation.x = Math.PI / 2; belt.position.y = 1.0; belt.scale.y = 0.85;
  body.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.03), new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 0.9, roughness: 0.3 }));
  buckle.position.set(0, 1.0, 0.235); body.add(buckle);
  // pouch
  const pouch = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshStandardMaterial({ color: 0x4a3322, roughness: 0.8 }));
  pouch.scale.set(1, 1.2, 0.7); pouch.position.set(0.2, 0.9, 0.12); body.add(pouch);

  // shoulders / mantle
  if (type === 'ember') {
    const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.4, 0.26, 24, 1, true), robe2Mat);
    mantle.position.y = 1.36; mantle.scale.z = 0.8; body.add(mantle);
    const mt = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.02, 6, 32), trimMat);
    mt.rotation.x = Math.PI / 2; mt.position.y = 1.235; mt.scale.y = 0.8; body.add(mt);
    // bronze pauldrons
    for (const s of [-1, 1]) {
      const pd = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2.4), trimMat);
      pd.position.set(s * 0.27, 1.38, 0); pd.rotation.z = -s * 0.6; pd.scale.set(1, 0.6, 1.1); body.add(pd);
    }
  } else {
    const collar = new THREE.Mesh(noisy(new THREE.TorusGeometry(0.25, 0.1, 10, 28), 0.07, 9, 2), trimMat);
    collar.rotation.x = Math.PI / 2; collar.position.y = 1.4; collar.scale.y = 0.85; body.add(collar);
    const cape = new THREE.Mesh(noisy(new THREE.CylinderGeometry(0.3, 0.5, 1.3, 24, 6, true, Math.PI * 0.6, Math.PI * 0.8), 0.05, 6, 4), robe2Mat);
    cape.position.set(0, 0.75, -0.04); body.add(cape);
    cape.material = robe2Mat.clone(); cape.material.side = THREE.DoubleSide;
  }

  // ---- head ----
  const head = new THREE.Group();
  head.position.y = 1.62;
  body.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.135, 24, 18), skinMat);
  skull.scale.set(0.95, 1.08, 1.0); head.add(skull);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.08, 8), skinMat);
  nose.rotation.x = Math.PI / 2 + 0.35; nose.position.set(0, -0.005, 0.135); head.add(nose);
  const ears = new THREE.SphereGeometry(0.03, 8, 6);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(ears, skinMat); ear.scale.set(0.5, 1.2, 0.8); ear.position.set(s * 0.128, 0, 0); head.add(ear);
    const eyeW = new THREE.Mesh(new THREE.SphereGeometry(0.019, 10, 8), new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.3 }));
    eyeW.position.set(s * 0.045, 0.03, 0.112); head.add(eyeW);
    const iris = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 6), new THREE.MeshStandardMaterial({ color: type === 'ember' ? 0x3a2410 : 0x3a6a8a, emissive: type === 'ember' ? 0x000000 : 0x0a2030, roughness: 0.2 }));
    iris.position.set(s * 0.045, 0.03, 0.128); head.add(iris);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.018, 0.03), beardMat);
    brow.position.set(s * 0.048, 0.068, 0.118); brow.rotation.z = s * -0.25; head.add(brow);
  }

  if (type === 'ember') {
    // bald crown with bronze circlet & ember gem
    const circ = new THREE.Mesh(new THREE.TorusGeometry(0.138, 0.012, 6, 32), trimMat);
    circ.rotation.x = Math.PI / 2 - 0.12; circ.position.y = 0.06; head.add(circ);
    const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.022), glowMat);
    gem.position.set(0, 0.08, 0.14); head.add(gem);
    // side hair tufts
    for (const s of [-1, 1]) {
      const tuft = new THREE.Mesh(noisy(new THREE.SphereGeometry(0.06, 10, 8), 0.03, 20), beardMat);
      tuft.position.set(s * 0.115, -0.01, -0.04); tuft.scale.set(0.6, 1, 1.2); head.add(tuft);
    }
    // mustache
    const mus = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.016, 6, 16, Math.PI), beardMat);
    mus.position.set(0, -0.055, 0.12); mus.rotation.z = Math.PI; head.add(mus);
    // two braided beards (chains of beads)
    for (const s of [-0.03, 0.03]) {
      for (let i = 0; i < 9; i++) {
        const r = 0.04 - i * 0.0028;
        const bead = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), beardMat);
        bead.scale.set(1, 1.25, 0.9);
        bead.position.set(s * (1 + i * 0.05), -0.1 - i * 0.055, 0.11 + Math.sin(i * 0.5) * 0.02 - i * 0.004);
        head.add(bead);
      }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.008, 6, 16), trimMat);
      ring.position.set(s * 1.25, -0.42, 0.085); ring.rotation.x = Math.PI / 2; head.add(ring);
    }
    const chin = new THREE.Mesh(noisy(new THREE.SphereGeometry(0.1, 14, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55), 0.03, 18), beardMat);
    chin.position.set(0, -0.02, 0.02); head.add(chin);
  } else {
    // fur-lined hood
    const hood = new THREE.Mesh(noisy(new THREE.SphereGeometry(0.19, 24, 18, Math.PI * 0.15, Math.PI * 1.7), 0.03, 8, 5), robe2Mat.clone());
    hood.material.side = THREE.DoubleSide;
    hood.rotation.y = Math.PI / 2; hood.position.set(0, 0.03, -0.02); hood.scale.set(1, 1.12, 1.05);
    head.add(hood);
    const rimGeo = noisy(new THREE.TorusGeometry(0.15, 0.04, 8, 28), 0.04, 14, 7);
    const rimM = new THREE.Mesh(rimGeo, trimMat);
    rimM.position.set(0, 0.02, 0.13); rimM.scale.set(1, 1.2, 1); head.add(rimM);
    // short full frosty beard
    const beard = new THREE.Mesh(noisy(new THREE.SphereGeometry(0.13, 18, 14, 0, Math.PI * 2, Math.PI * 0.42, Math.PI * 0.58), 0.05, 14, 3), beardMat);
    beard.position.set(0, -0.04, 0.03); beard.scale.set(1, 1.5, 1.05); head.add(beard);
    const mus = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.018, 6, 16, Math.PI), beardMat);
    mus.position.set(0, -0.05, 0.122); mus.rotation.z = Math.PI; head.add(mus);
    // ice charm on chest
    const charm = new THREE.Mesh(new THREE.OctahedronGeometry(0.035), glowMat);
    charm.position.set(0, 1.22, 0.24); charm.scale.y = 1.6; body.add(charm);
  }

  // ---- arms ----
  function arm(side) {
    const sh = new THREE.Group();
    sh.position.set(side * 0.27, 1.38, 0);
    body.add(sh);
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.13, 0.6, 14, 1, true), robeMat.clone());
    sleeve.material.side = THREE.DoubleSide;
    sleeve.position.y = -0.3; sh.add(sleeve);
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.125, 0.018, 6, 20), trimMat);
    cuff.rotation.x = Math.PI / 2; cuff.position.y = -0.59; sh.add(cuff);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 12, 10), skinMat);
    hand.scale.set(0.9, 1.1, 0.8); hand.position.y = -0.64; sh.add(hand);
    sh.rotation.z = side * 0.12;
    return { sh, hand };
  }
  const armL = arm(1), armR = arm(-1); // model faces +Z, so its right hand is on -X
  armL.sh.name = 'ArmL'; armR.sh.name = 'ArmR';

  // ---- staff (in right hand) ----
  const staff = new THREE.Group();
  staff.position.set(0, -0.64, 0.02);
  armR.sh.add(staff);
  const pts = [];
  for (let i = 0; i <= 8; i++) pts.push(new THREE.Vector3(Math.sin(i * 1.7) * 0.02, -0.6 + i * 0.24, Math.cos(i * 1.3) * 0.02));
  const shaftCurve = new THREE.CatmullRomCurve3(pts);
  const shaft = new THREE.Mesh(new THREE.TubeGeometry(shaftCurve, 32, 0.026, 8), woodMat);
  staff.add(shaft);
  const tipPos = new THREE.Vector3(0, 1.42, 0);
  const tip = new THREE.Object3D(); tip.position.copy(tipPos); staff.add(tip);
  let orb;
  if (type === 'ember') {
    // antler crown cradling an ember orb
    const antlerMat = new THREE.MeshStandardMaterial({ color: 0xd8c8a8, roughness: 0.6 });
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + 0.4;
      const c = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 1.32, 0),
        new THREE.Vector3(Math.cos(a) * 0.09, 1.42, Math.sin(a) * 0.09),
        new THREE.Vector3(Math.cos(a) * 0.12, 1.55, Math.sin(a) * 0.12),
        new THREE.Vector3(Math.cos(a + 0.3) * 0.08, 1.66, Math.sin(a + 0.3) * 0.08),
      ]);
      staff.add(new THREE.Mesh(new THREE.TubeGeometry(c, 12, 0.012, 6), antlerMat));
      const tine = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.09, 5), antlerMat);
      tine.position.set(Math.cos(a) * 0.13, 1.52, Math.sin(a) * 0.13); tine.rotation.z = -Math.cos(a) * 0.8; tine.rotation.x = Math.sin(a) * 0.8;
      staff.add(tine);
    }
    orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.075, 2), glowMat);
    orb.position.y = 1.47;
  } else {
    // crystal cluster
    const cryMat = new THREE.MeshStandardMaterial({ name: 'GlowCrystal', color: 0xbfe8ff, emissive: cfg.glowHex, emissiveIntensity: 1.6, roughness: 0.1, metalness: 0.1 });
    for (let k = 0; k < 5; k++) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), cryMat);
      c.scale.set(0.6, 2.2 - k * 0.25, 0.6);
      const a = k * 1.3;
      c.position.set(Math.cos(a) * 0.035 * (k ? 1 : 0), 1.48 + (k ? -0.02 : 0.04), Math.sin(a) * 0.035 * (k ? 1 : 0));
      c.rotation.set(Math.cos(a) * 0.35 * (k ? 1 : 0), a, Math.sin(a) * 0.35 * (k ? 1 : 0));
      staff.add(c);
    }
    const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.01, 6, 14), new THREE.MeshStandardMaterial({ color: 0xa8b8c8, metalness: 0.9, roughness: 0.3 }));
    wrap.rotation.x = Math.PI / 2; wrap.position.y = 1.38; staff.add(wrap);
    orb = new THREE.Mesh(new THREE.IcosahedronGeometry(0.04, 1), glowMat);
    orb.position.y = 1.48;
  }
  staff.add(orb);
  root.name = 'Wizard'; body.name = 'Body'; head.name = 'Head'; staff.name = 'Staff'; tip.name = 'StaffTip'; orb.name = 'StaffOrb';
  tip.position.y = 1.5;

  root.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  // flash material for hits
  const flashables = [robeMat, robe2Mat, skinMat];
  return {
    cfg, root, body, head, armL, armR, staff, tip, orb, glowMat, flashables,
    tipWorld(v = new THREE.Vector3()) { return tip.getWorldPosition(v); },
  };
}

