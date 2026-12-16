import * as THREE from 'three';
import { buildWizard } from '../src/wizard.js';
import { buildWizard2 } from '../src/wizard2.js';
const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(1600, 900); r.setPixelRatio(1);
r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = true;
document.body.appendChild(r.domElement);
const s = new THREE.Scene(); s.background = new THREE.Color(0x2a2530);
s.add(new THREE.HemisphereLight(0xb0c0e8, 0x4a3828, 1.4));
const d = new THREE.DirectionalLight(0xffd0a0, 3); d.position.set(3, 5, 6); d.castShadow = true; d.shadow.bias = -0.0004; d.shadow.normalBias = 0.02; d.shadow.mapSize.set(2048, 2048); s.add(d);
const rim = new THREE.DirectionalLight(0x88aaff, 1.2); rim.position.set(-4, 3, -5); s.add(rim);
const g = new THREE.Mesh(new THREE.CircleGeometry(8, 48), new THREE.MeshStandardMaterial({ color: 0x5a5550 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; s.add(g);
const items = [['old', 'ember', -2.4], ['new', 'ember', -0.8], ['old', 'frost', 0.8], ['new', 'frost', 2.4]];
for (const [v, look, x] of items) {
  const w = v === 'old' ? buildWizard(look) : buildWizard2(look);
  const box = new THREE.Box3().setFromObject(w.root); const h = box.max.y - box.min.y;
  if (v === 'old') w.root.scale.setScalar(1.95 / h); // old models were auto-fitted in game too
  w.root.position.x = x; w.root.rotation.y = -0.25; s.add(w.root);
}
const cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 50);
window.shot = (mode) => {
  if (mode === 'all') { cam.position.set(0, 1.2, 7.2); cam.lookAt(0, 1.0, 0); }
  if (mode === 'faceE') { cam.position.set(-0.75, 1.68, 0.75); cam.lookAt(-0.8, 1.55, 0); }
  if (mode === 'faceF') { cam.position.set(2.35, 1.68, 0.75); cam.lookAt(2.4, 1.55, 0); }
  r.render(s, cam); return 1;
};
window.ready = 1;
