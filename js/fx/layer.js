// Слой энергии на сцене three.js: один буфер на персонажа, один шейдер (energy.js). Каждый кадр: b = layer.begin(); эффекты…; layer.end(dt).
import * as THREE from 'three';
import {Batch, FRAG, STRIDE} from './energy.js';

export function makeLayer(ctx, max = 26000){
  const b = new Batch(max), ib = new THREE.InterleavedBuffer(b.data, STRIDE); ib.setUsage(THREE.DynamicDrawUsage);
  const geo = new THREE.BufferGeometry();
  for (const [n, size, off] of [['position', 3, 0], ['uv', 2, 3], ['prm', 4, 5], ['cA', 3, 9], ['cB', 4, 12]]) geo.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, size, off));
  geo.setDrawRange(0, 0);
  const uT = {value: 0};
  const mat = new THREE.ShaderMaterial({
    uniforms: {uT}, transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 prm; attribute vec3 cA; attribute vec4 cB; varying vec2 vUv; varying vec4 vP; varying vec3 vA; varying vec4 vB;
      void main(){ vUv = uv; vP = prm; vA = cA; vB = cB; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT; varying vec2 vUv; varying vec4 vP; varying vec3 vA; varying vec4 vB;
      ${FRAG}
      void main(){ gl_FragColor = energy(vUv, vP, vA, vB.rgb, vB.a, uT); }`});
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 6; ctx.scene.add(mesh);
  const c = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  return {
    mesh, batch: b,
    begin(){
      if (ctx.camera){ ctx.camera.updateMatrixWorld(); ctx.camera.matrixWorld.extractBasis(x, y, z); c.setFromMatrixPosition(ctx.camera.matrixWorld); } else { c.set(0, 2, 10); x.set(1, 0, 0); y.set(0, 1, 0); }
      b.begin([c.x, c.y, c.z], [x.x, x.y, x.z], [y.x, y.y, y.z]); return b;
    },
    end(dt){
      uT.value = (uT.value + dt) % 600; geo.setDrawRange(0, b.n); mesh.visible = b.n > 0;
      if (b.n){ if (ib.clearUpdateRanges){ ib.clearUpdateRanges(); ib.addUpdateRange(0, b.n * STRIDE); } ib.needsUpdate = true; }
    },
  };
}
export const V = v => [v.x, v.y, v.z];
