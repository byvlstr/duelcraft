import * as THREE from 'three';
import { buildWizard3 } from '../src/wizard3.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
const r = new THREE.WebGLRenderer({ antialias: true }); r.setSize(1600, 900); r.setPixelRatio(1);
r.toneMapping = THREE.ACESFilmicToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.shadowMap.enabled = true;
document.body.appendChild(r.domElement);
const s = new THREE.Scene(); s.background = new THREE.Color(0x1f2430);
const pm = new THREE.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; s.environmentIntensity = 0.35;
s.add(new THREE.HemisphereLight(0xb0c0e8, 0x4a3828, 1.3));
const d = new THREE.DirectionalLight(0xffd0a0, 3); d.position.set(3, 5, 6); d.castShadow = true; d.shadow.bias = -0.0004; d.shadow.normalBias = 0.02; d.shadow.mapSize.set(2048, 2048); s.add(d);
const rim = new THREE.DirectionalLight(0x88aaff, 1.5); rim.position.set(-4, 3, -5); s.add(rim);
const g = new THREE.Mesh(new THREE.CircleGeometry(8, 48), new THREE.MeshStandardMaterial({ color: 0x4a4744 })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; s.add(g);
const ig = buildWizard3('ember', { weapon: 'wand' }); ig.root.position.x = -0.8; ig.root.rotation.y = 0.25; s.add(ig.root);
const ha = buildWizard3('umbra', { weapon: 'wand' }); ha.root.position.x = 0.8; ha.root.rotation.y = -0.25; s.add(ha.root);
const hv = buildWizard3('halvard'); hv.root.position.x = 2.4; hv.root.rotation.y = -0.4; s.add(hv.root); ig.root.position.x = -0.8;
const cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 50);
window.shot = (mode) => {
  if (mode === 'all') { cam.position.set(0.8, 1.15, 6.6); cam.lookAt(0.8, 1.0, 0); }
  if (mode === 'face') { cam.position.set(0.55, 1.62, 0.95); cam.lookAt(0.82, 1.5, 0); }
  if (mode === 'side') { cam.position.set(1.5, 0.45, 1.6); cam.lookAt(0.85, 0.2, 0); }
  if (mode === 'hand') { cam.position.set(0.25, 1.0, 0.75); cam.lookAt(0.62, 0.84, 0.05); }
  if (mode === 'back') { cam.position.set(1.8, 1.5, -2.4); cam.lookAt(0.8, 1.0, 0); }
  r.render(s, cam); return 1;
};
window.ready = 1;
