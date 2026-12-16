import * as THREE from 'three';
import { buildWizard3 } from '../src/wizard3.js';
import { instantiate, animateRig } from '../src/rig.js';
import { attachSway } from '../src/sway.js';

const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(960, 540); r.setPixelRatio(1);
r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = true;
document.body.appendChild(r.domElement);
const s = new THREE.Scene(); s.background = new THREE.Color(0x1f2430);
s.add(new THREE.HemisphereLight(0xb0c0e8, 0x4a3828, 1.3));
const d = new THREE.DirectionalLight(0xffd0a0, 3); d.position.set(3, 5, 6); d.castShadow = true; d.shadow.bias = -0.0004; d.shadow.normalBias = 0.02; d.shadow.mapSize.set(2048, 2048); s.add(d);
const rim = new THREE.DirectionalLight(0x88aaff, 1.5); rim.position.set(-4, 3, -5); s.add(rim);
const g = new THREE.Mesh(new THREE.CircleGeometry(12, 48), new THREE.MeshStandardMaterial({ color: 0x4a4744 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; s.add(g);

const built = buildWizard3('ember', { weapon: 'wand' });
const box = new THREE.Box3().setFromObject(built.root);
const w = instantiate({ scene: built.root, animations: [] }, { height: box.max.y - box.min.y, color: '#ff8a3a', weapon: 'wand' });
s.add(w.root);
const sway = attachSway(w.root);
const st = { moveSpeed: 0, walkPhase: 0, seed: 1, leanF: 0, castT: 0, hitT: 0, duelPose: 0, rollT: 0, rollDur: 0.5, rollAxis: new THREE.Vector3(1, 0, 0), deathK: 0, frost: 0 };
const cam = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 50);
let t = 0; const pos = new THREE.Vector3(), prev = new THREE.Vector3();
window.step = (dt) => {
  t += dt; prev.copy(pos);
  // 0-2.6s strafe left/right, 2.6-3.2 stop, 3.2 cast, 4.2 walk toward camera then stop
  let vx = 0, vz = 0;
  if (t < 2.6) vx = Math.cos(t * 2.4) * 3.2;
  else if (t > 4.2 && t < 5.0) vz = 2.6;
  pos.x += vx * dt; pos.z += vz * dt;
  const v = new THREE.Vector3(vx, 0, vz);
  st.moveSpeed = Math.min(1, v.length() / 5.6) * 1.4;
  st.leanF = vz / 5.6;
  if (t > 3.2 && t - dt <= 3.2) st.castT = 0.4;
  let impulse = null;
  if (st.castT > 0) { st.castT -= dt; if (st.castT > 0.25) impulse = new THREE.Vector3(0, 0.05, -0.35).multiplyScalar(dt * 30); }
  w.root.position.copy(pos);
  animateRig(w, st, dt, t);
  sway.update(dt, v, impulse);
  cam.position.set(pos.x * 0.6 + 2.2, 1.6, pos.z + 3.4); cam.lookAt(pos.x * 0.85, 1.15, pos.z);
  r.render(s, cam);
  return t;
};
window.ready = 1;
