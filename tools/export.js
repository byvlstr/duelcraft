import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { buildWizard3 } from '../src/wizard3.js';
const out = {}, info = {};
const ex = new GLTFExporter();
async function run() {
  for (const [look, opts, file] of JSON.parse(new URLSearchParams(location.search).get('list') || '[]')) {
    const w = buildWizard3(look, opts);
    w.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(w.root);
    let tris = 0; w.root.traverse(o => { if (o.isMesh) tris += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3; });
    const json = await ex.parseAsync(w.root, { binary: false, maxTextureSize: 1024 });
    out[file] = JSON.stringify(json);
    info[file] = { height: +(box.max.y - box.min.y).toFixed(3), minY: +box.min.y.toFixed(3), tris: Math.round(tris), meshes: json.meshes.length, images: json.images ? json.images.length : 0 };
  }
  window.__glb = out; window.__info = info;
}
run().catch(e => { window.__glbErr = String(e && e.stack || e); });
