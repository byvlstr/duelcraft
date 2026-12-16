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
const look = new URLSearchParams(location.search).get('look') || 'halvard';
const hv = buildWizard3(look, { weapon: new URLSearchParams(location.search).get('weapon') || 'staff' }); s.add(hv.root);
hv.root.updateMatrixWorld(true);
const box = new THREE.Box3().setFromObject(hv.root);
window.info = { height: +(box.max.y - box.min.y).toFixed(3), top: +box.max.y.toFixed(3) };
const cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 50);
window.shot = (mode) => {
  const a = { front: 0, three: 0.6, side: Math.PI / 2, back: Math.PI }[mode] ?? 0;
  if (mode === 'face') { cam.position.set(0.35, 1.75, 1.05); cam.lookAt(0, 1.72, 0); }
  else { cam.position.set(Math.sin(a) * 6.2, 1.25, Math.cos(a) * 6.2); cam.lookAt(0, 1.08, 0); }
  r.render(s, cam); return 1;
};
window.ready = 1;
