import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as skeletonClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { attachSway } from './sway.js';

/*
  Model contract (any .glb can be dropped in):
  - Character faces +Z, feet at y = 0 (auto-fitted to the wizard's "height" from config, rotated by "yawDegrees").
  - Optional named nodes the game animates procedurally (case-insensitive):
      Body, Head, ArmL, ArmR, Staff, StaffTip,
      LegL/LegR (hips) > ShinL/ShinR (knees) > FootL/FootR (ankles); or FootL/FootR alone under a robe
    StaffTip is where spells leave the staff. Without it, a point in front of the chest is used.
  - Materials whose name contains "glow" pulse when casting.
  - Optional animation clips (case-insensitive names): Idle, Walk, Cast, Hit, Dodge, Die.
    If Idle or Walk exist they drive the body instead of the procedural limb motion.
*/

const loader = new GLTFLoader();
const cache = new Map();
export function loadModel(url) {
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url));
  return cache.get(url);
}

function findNode(root, name) {
  const n = name.toLowerCase();
  let hit = null;
  root.traverse(o => { if (!hit && o.name && o.name.toLowerCase() === n) hit = o; });
  return hit;
}

export function instantiate(source, wcfg) {
  // source: { scene, animations }
  const root = new THREE.Group();
  const rig = new THREE.Group();   // used for whole-body moves (roll, death fall)
  root.add(rig);
  const model = source.animations?.length ? skeletonClone(source.scene) : source.scene.clone(true);
  model.rotation.y = THREE.MathUtils.degToRad(wcfg.yawDegrees || 0);
  rig.add(model);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const h = Math.max(0.01, box.max.y - box.min.y);
  const s = (wcfg.height || 1.9) / h;
  const height = wcfg.height || 1.9;
  model.scale.multiplyScalar(s);
  model.position.y -= box.min.y * s;

  const glowMats = [], flashMats = [];
  model.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = true; o.receiveShadow = true;
    o.material = Array.isArray(o.material) ? o.material.map(m => m.clone()) : o.material.clone();
    for (const m of [].concat(o.material)) {
      if ((m.name || '').toLowerCase().includes('haircards')) { m.alphaToCoverage = false; m.alphaTest = Math.max(m.alphaTest || 0, 0.5); }
      if ((m.name || '').toLowerCase().includes('glow')) { m.userData.baseEmissive = m.emissiveIntensity ?? 1; glowMats.push(m); }
      else if (m.emissive) { m.userData.baseEmissiveColor = m.emissive.clone(); flashMats.push(m); }
    }
  });

  const nodes = {};
  for (const n of ['Body', 'Head', 'ArmL', 'ArmR', 'Staff', 'StaffTip', 'LegL', 'LegR', 'ShinL', 'ShinR', 'FootL', 'FootR']) {
    const o = findNode(model, n);
    if (o) nodes[n] = { o, rot: o.rotation.clone(), pos: o.position.clone() };
  }
  let tip = nodes.StaffTip?.o;
  if (!tip) { tip = new THREE.Object3D(); tip.position.set(-0.3, (wcfg.height || 1.9) * 0.78, 0.45); rig.add(tip); }

  const color = new THREE.Color(wcfg.color || '#ffffff');
  const staffLight = new THREE.PointLight(color, 2, 5, 2);
  tip.add(staffLight);

  let mixer = null; const clips = {};
  if (source.animations?.length) {
    mixer = new THREE.AnimationMixer(model);
    for (const c of source.animations) {
      const k = c.name.toLowerCase();
      for (const want of ['idle', 'walk', 'cast', 'hit', 'dodge', 'die']) if (k.includes(want) && !clips[want]) clips[want] = mixer.clipAction(c);
    }
    if (clips.idle) clips.idle.play();
    if (clips.walk) { clips.walk.play(); clips.walk.setEffectiveWeight(0); }
  }

  const sway = attachSway(model);
  // grey filter (frozen wizards): 0 = normal colours, 1 = the whole body turned to grey
  const grey = { value: 0 };
  model.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      if (m.userData.greyPatched) continue;
      m.userData.greyPatched = true;
      const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
      const hasPrev = prev && prev !== THREE.Material.prototype.onBeforeCompile;
      m.onBeforeCompile = (shader, renderer) => {
        if (hasPrev) prev.call(m, shader, renderer);
        shader.uniforms.uGrey = grey;
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform float uGrey;')
          .replace('#include <dithering_fragment>', '#include <dithering_fragment>\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(dot(gl_FragColor.rgb, vec3(0.299, 0.587, 0.114))) * 0.9 + 0.03, uGrey);');
      };
      const base = prevKey && prevKey !== THREE.Material.prototype.customProgramCacheKey ? prevKey.call(m) : '';
      m.customProgramCacheKey = () => base + '|grey';
      m.needsUpdate = true;
    }
  });
  return {
    grey,
    height, sway, root, rig, model, nodes, tip, staffLight, glowMats, flashMats, mixer, clips, color, weapon: wcfg.weapon || 'staff',
    tipWorld(v = new THREE.Vector3()) { return tip.getWorldPosition(v); },
  };
}

function rotN(n, x, y, z) { if (n) n.o.rotation.set(n.rot.x + x, n.rot.y + y, n.rot.z + z); }

const ZERO = new THREE.Vector3();
const qa = new THREE.Quaternion(), axis = new THREE.Vector3(), cvec = new THREE.Vector3();

// s: animation state from the game
export function animateRig(w, s, dt, time) {
  const N = w.nodes;
  // walk cycle locked to the real ground speed, so feet don't slide (one full cycle = two steps of ~0.75 m)
  const v = s.vel ? Math.hypot(s.vel.x, s.vel.z) : s.moveSpeed * 4;
  const amp = Math.min(1, v / 3.2);
  s.walkAmp = (s.walkAmp || 0) + (amp - (s.walkAmp || 0)) * Math.min(1, dt * 10);
  const spd = s.walkAmp;
  s.walkPhase += dt * Math.PI * v / 0.75;
  const sw = Math.sin(s.walkPhase) * spd;
  const wand = w.weapon === 'wand';
  // staff: a swinging thrust; wand: snap the arm straight out, hold, then lower
  const castK = s.castT > 0
    ? (wand ? Math.min(1, (0.4 - s.castT) / 0.07) * Math.min(1, s.castT / 0.12) : Math.sin(Math.min(1, (0.4 - s.castT) / 0.4) * Math.PI))
    : 0;
  const duelK = s.duelPose;
  const k = Math.max(castK, duelK);

  if (w.mixer && (w.clips.idle || w.clips.walk)) {
    if (w.clips.walk) { w.clips.walk.setEffectiveWeight(spd); w.clips.walk.setEffectiveTimeScale(0.6 + spd); }
    if (w.clips.idle) w.clips.idle.setEffectiveWeight(1 - spd);
    w.mixer.update(dt);
  } else {
    const breathe = Math.sin(time * 2 + s.seed) * 0.012;
    if (N.Body) {
      N.Body.o.position.set(N.Body.pos.x, N.Body.pos.y + Math.abs(Math.sin(s.walkPhase)) * 0.05 * spd + breathe + (duelK ? Math.sin(time * 40) * 0.006 * duelK : 0), N.Body.pos.z);
      rotN(N.Body, s.leanF * 0.12 + s.hitT * -0.35, Math.sin(s.walkPhase) * 0.05 * spd, sw * 0.04);
    }
    rotN(N.Head, Math.sin(time * 1.1 + s.seed) * 0.04 + (s.tuck || 0) * 0.6, Math.sin(time * 0.7 + s.seed) * 0.12, 0);
    // legs: right leg swings with sin(phase), left opposite; the knee bends during the forward swing; feet stay level
    const ph = s.walkPhase, tk = s.tuck || 0;
    for (const [L, sg] of [['R', 1], ['L', -1]]) {
      const sn = Math.sin(ph) * sg, cs = Math.cos(ph) * sg;
      const thigh = -0.42 * spd * sn - 1.25 * tk;
      const knee = spd * (0.12 + 0.75 * Math.max(0, cs)) + 2.1 * tk;
      if (N['Leg' + L]) {
        rotN(N['Leg' + L], thigh, 0, 0);
        rotN(N['Shin' + L], knee, 0, 0);
        rotN(N['Foot' + L], -(thigh + knee) * 0.85 + 0.25 * spd * Math.max(0, -cs), 0, 0);
      } else if (N['Foot' + L]) {
        // under a robe: the foot slides forward and back and lifts on the forward swing
        const F = N['Foot' + L];
        F.o.position.set(F.pos.x, F.pos.y + 0.05 * spd * Math.max(0, cs) + 0.06 * tk, F.pos.z + 0.13 * spd * sn - 0.05 * tk);
        rotN(F, -0.3 * spd * Math.max(0, cs), 0, 0);
      }
    }
    // ArmL sits on +X, ArmR on -X: outward z rotation has opposite signs
    rotN(N.ArmL, -sw * 0.5 - 1.2 * duelK - 0.9 * (s.tuck || 0), 0, 0.03 + Math.abs(sw) * 0.05 + 0.23 * duelK);
    const restX = sw * 0.35 - 0.25;
    if (wand) {
      // arm straight out in front, perpendicular to the body, wand aligned with the forearm
      const wandRest = N.Staff ? N.Staff.rot.x : 0;
      rotN(N.ArmR, restX * (1 - k) - (Math.PI / 2) * k, 0, -0.06 * (1 - k));
      rotN(N.Staff, (Math.PI - wandRest) * k, 0, 0);
    } else {
      rotN(N.ArmR, restX * (1 - k) - 1.45 * k, 0, -(0.06 - 0.1 * castK));
      rotN(N.Staff, 0.25 * (1 - k) + (duelK > castK ? 2.55 : 2.05) * k, 0, 0);
    }
  }

  // hair, beard and cloth trail behind the body's motion
  if (w.sway && w.sway.active) {
    w.sway.update(dt, s.vel || ZERO, s.kick || null); s.kick = null;
    if (s.rollT > 0) w.sway.uniforms.uSwayOff.value.multiplyScalar(0.15);
  }

  // whole-body roll (dodge) about the hips, plus death fall
  const rig = w.rig;
  rig.position.set(0, 0, 0); rig.quaternion.identity(); rig.scale.set(1, 1, 1);
  s.tuck = 0;
  if (s.rollT > 0) {
    const p = 1 - s.rollT / s.rollDur;               // 0..1
    const e = p * p * (3 - 2 * p);                   // ease in/out: crouch, tumble, come up
    const ang = e * Math.PI * 2;
    const bend = Math.sin(p * Math.PI);
    s.tuck = Math.min(1, bend * 1.4);
    axis.set(s.rollAxis.x, 0, s.rollAxis.z).normalize();
    qa.setFromAxisAngle(axis, ang);
    const sy = 1 - 0.45 * bend;                      // curled up: shorter along the body
    const c = (w.height || 1.8) * sy * 0.5;          // turn around the centre of the curled body
    cvec.set(0, c, 0).applyQuaternion(qa);
    rig.quaternion.copy(qa);
    rig.scale.set(1, sy, 1);
    rig.position.set(-cvec.x, c - cvec.y + 0.02 * bend, -cvec.z);
  }
  if (s.deathK > 0) {
    rig.rotation.x = -s.deathK * s.deathK * 1.45;
    rig.position.y = -s.deathK * 0.15;
  }

  // glow + hit flash
  const pulse = 1 + Math.sin(time * 5 + s.seed) * 0.25 + castK * 1.5 + duelK;
  for (const m of w.glowMats) m.emissiveIntensity = m.userData.baseEmissive * pulse * (1 - s.deathK);
  w.staffLight.intensity = (1.8 + castK * 6 + duelK * 4) * (1 - s.deathK);
  for (const m of w.flashMats) {
    const b = m.userData.baseEmissiveColor;
    m.emissive.setRGB(b.r + s.hitT * 1.2 + s.frost * 0.01, b.g + s.hitT * 0.15 + s.frost * 0.06, b.b + s.hitT * 0.05 + s.frost * 0.14);
  }
}
