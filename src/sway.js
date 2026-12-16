import * as THREE from 'three';

/*
  Secondary motion for hair, beard and cloth.
  Models mark swaying vertices in their second UV set (glTF TEXCOORD_1):
    x = sway weight 0..1 (0 = pinned at the root, 1 = free tip)
    y = group: 0 hair, 1 beard and braids, 2 cloth
  A damped spring per character lags behind its movement; the vertex shader bends
  marked vertices by that lag plus a light breeze. Nothing else in the model is touched.
*/
export function attachSway(root) {
  const u = {
    uSwayOff: { value: new THREE.Vector3() },
    uSwayTime: { value: 0 },
    uSwayWind: { value: 1 },
  };
  const patched = new Set();
  root.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes.uv1) return;
    const arr = o.geometry.attributes.uv1.array;
    let any = false; for (let i = 0; i < arr.length; i += 2) if (arr[i] > 0) { any = true; break; }
    if (!any) return;
    for (const m of [].concat(o.material)) {
      if (patched.has(m)) continue;
      patched.add(m);
      m.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, u);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>
            #ifndef USE_UV1
              attribute vec2 uv1;
            #endif
            uniform vec3 uSwayOff; uniform float uSwayTime; uniform float uSwayWind;`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            {
              float w = uv1.x, grp = uv1.y;
              if (w > 0.0) {
                float k = grp > 1.5 ? 0.75 : (grp > 0.5 ? 0.85 : 1.0);
                float ph = uSwayTime * (1.3 + grp * 0.35) + position.y * 7.0 + position.x * 11.0 + position.z * 5.0;
                vec3 wind = vec3(sin(ph), 0.0, cos(ph * 0.83)) * 0.012 * uSwayWind * (grp > 1.5 ? 0.6 : 1.0);
                vec3 off = uSwayOff * k;
                vec3 dW = (wind + off) * pow(w, 1.3);
                dW.y += length(off.xz) * 0.45 * w * w;
                transformed += inverse(mat3(modelMatrix)) * dW;
              }
            }`);
      };
      m.customProgramCacheKey = () => 'sway-v1';
      m.needsUpdate = true;
    }
  });

  // damped spring trailing the character's motion
  const off = new THREE.Vector3(), vel = new THREE.Vector3(), target = new THREE.Vector3(), acc = new THREE.Vector3();
  return {
    active: patched.size > 0,
    uniforms: u,
    // worldVel: character velocity (m/s); impulse: optional kick (e.g. on cast or roll)
    update(dt, worldVel, impulse) {
      u.uSwayTime.value += dt;
      target.copy(worldVel).multiplyScalar(-0.03);
      if (impulse) vel.add(impulse);
      acc.subVectors(target, off).multiplyScalar(38).addScaledVector(vel, -5.5);
      vel.addScaledVector(acc, dt);
      off.addScaledVector(vel, dt);
      if (off.length() > 0.3) off.setLength(0.3);
      u.uSwayOff.value.copy(off);
    },
  };
}
