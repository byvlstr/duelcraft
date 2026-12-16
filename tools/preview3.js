import * as THREE from 'three';
import { buildWizard2 } from '../src/wizard2.js';
import { buildWizard3 } from '../src/wizard3.js';
const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(1600, 900); r.setPixelRatio(1);
r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(r.domElement);
const s = new THREE.Scene(); s.background = new THREE.Color(0x1f2430);
s.add(new THREE.HemisphereLight(0xb0c0e8, 0x4a3828, 1.3));
const d = new THREE.DirectionalLight(0xffd0a0, 3); d.position.set(3, 5, 6); d.castShadow = true; d.shadow.bias = -0.0004; d.shadow.normalBias = 0.02; d.shadow.mapSize.set(2048, 2048); s.add(d);
const rim = new THREE.DirectionalLight(0x88aaff, 1.5); rim.position.set(-4, 3, -5); s.add(rim);
const g = new THREE.Mesh(new THREE.CircleGeometry(8, 48), new THREE.MeshStandardMaterial({ color: 0x4a4744 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; s.add(g);
const list = [[buildWizard2('ember'), -1.6], [buildWizard3('ember'), 0], [buildWizard3('ember', { weapon: 'wand' }), 1.6]];
for (const [w, x] of list) { w.root.position.x = x; w.root.rotation.y = -0.3; s.add(w.root); }
const cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 50);
window.shot = (mode) => {
  if (mode === 'all') { cam.position.set(0, 1.15, 6.2); cam.lookAt(0, 0.98, 0); }
  if (mode === 'face') { cam.position.set(0.25, 1.62, 0.95); cam.lookAt(0.02, 1.5, 0); }
  if (mode === 'side') { cam.position.set(2.6, 1.3, 2.6); cam.lookAt(1.6, 1.0, 0); }
  if (mode === 'back') { cam.position.set(-0.8, 1.6, -2.6); cam.lookAt(0, 1.1, 0); }
  r.render(s, cam); return 1;
};
window.ready = 1;
