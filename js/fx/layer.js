// Слой энергии на сцене three.js: один буфер, один шейдер (energy-glsl.js) и такой же слой искажений воздуха (Batch.bend).
// makeEnergy — для боя: сам решает glow.js, куда рисовать. makeLayer — для бестиария: прямо в сцену. Координаты игровые, z переворачивает шейдер.
import * as THREE from 'three';
import {Batch, STRIDE, BEND} from './energy.js';
import {FRAG, WARP} from './energy-glsl.js';
import {noiseData, NOISE} from './noise.js';

let tex = null, white = null;
export function noiseTex(){ if (tex) return tex; tex = new THREE.DataTexture(noiseData(), NOISE, NOISE, THREE.RGBAFormat); tex.colorSpace = THREE.NoColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true; return tex; }
function blank(){ if (white) return white; white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true; return white; }

/** Глубина кадра для мягких краёв. uSoft.x = 0 — глубины нет, работает обычная проверка видеокарты. Общие для всех прозрачных слоёв боя. */
export const makeSoft = () => ({uDepth: {value: blank()}, uSoft: {value: new THREE.Vector4(0, 0.3, 1, 0)}, uPix: {value: new THREE.Vector2(1, 1)}});
export const SOFT = `
  uniform highp sampler2D uDepth; uniform vec4 uSoft; uniform vec2 uPix;
  float behind(){ return uSoft.x < 0.5 ? 99.0 : uSoft.y / max(uSoft.z - textureLod(uDepth, gl_FragCoord.xy * uPix, 0.0).r, 1e-7) - 1.0 / gl_FragCoord.w; }`;      // сколько метров от точки до поверхности за ней
const LAY = [['position', 3, 0], ['uv', 2, 3], ['prm', 4, 5], ['cA', 3, 9], ['cB', 4, 12]];
function buffer(data, stride, list){ const ib = new THREE.InterleavedBuffer(data, stride), geo = new THREE.BufferGeometry(); ib.setUsage(THREE.DynamicDrawUsage); for (const [n, s, o] of list) geo.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, s, o)); geo.setDrawRange(0, 0); return {ib, geo, set(n){ geo.setDrawRange(0, n); if (n){ if (ib.clearUpdateRanges){ ib.clearUpdateRanges(); ib.addUpdateRange(0, n * stride); } ib.needsUpdate = true; } }}; }
const blend = {transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor};

/** B — буфер (Batch), soft — makeSoft(), sun — куда солнце (three.js), sunC — его цвет. */
export function makeEnergy(B, uT, soft, sun, sunC, flip = '-'){      // flip — знак z: в бою игра и three.js смотрят в разные стороны, в бестиарии — в одну
  const E = buffer(B.data, STRIDE, LAY), W = buffer(B.bends, BEND, LAY.slice(0, 3)), uN = {value: noiseTex()}, uCam = {value: new THREE.Vector3()}, uS = {value: new THREE.Vector3(0.3, 0.4, 0.86)}, uW = {value: sunC || new THREE.Vector3(1, 0.62, 0.36)}, T3 = new THREE.Vector3(), M = new THREE.Matrix4();
  const mesh = new THREE.Mesh(E.geo, new THREE.ShaderMaterial({...blend, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: {uT, uN, uCam, uS, uW, ...soft},
    vertexShader: `attribute vec4 prm; attribute vec3 cA; attribute vec4 cB; uniform vec3 uCam; varying vec2 vUv; varying vec4 vP; varying vec3 vA; varying vec4 vB; varying vec3 vV;
      void main(){ vUv = uv; vP = prm; vA = cA; vB = cB; vV = position - uCam; gl_Position = projectionMatrix * viewMatrix * vec4(position.xy, ${flip}position.z, 1.0); }`,
    fragmentShader: `uniform float uT; uniform sampler2D uN; uniform vec3 uS; uniform vec3 uW; varying vec2 vUv; varying vec4 vP; varying vec3 vA; varying vec4 vB; varying vec3 vV; ${SOFT}
      ${FRAG}
      void main(){
        float near = behind(), flat_ = step(50.0, vP.x), k = vP.x - flat_ * 100.0, s = 1.0, z = 1.0 / gl_FragCoord.w; vec4 P = vec4(k, vP.yzw);
        if (flat_ > 0.5 || (k > 13.5 && k < 14.5)){ if (near < -0.08 - z * 0.004) discard; }                                      // лежит на полу: край не смягчаем
        else if (k > 6.5 && k < 7.5 || k > 8.5 && k < 10.5){ if (near < -0.02) discard; s = clamp(near * 9.0 + 0.2, 0.0, 1.0); }      // кристаллы, искры, оболочки
        else { float px = length(vec2(dFdx(vUv.y), dFdy(vUv.y))), R = min(z * uSoft.w / max(px, 1e-5), 1.2); s = clamp((near + R * 0.45) / (R * 0.60 + 0.01), 0.0, 1.0); if (s <= 0.0) discard; }      // пятна — как объёмный шар: в стену входят мягко
        gl_FragColor = energy(vUv, P, vA, vB.rgb, vB.a, uT, vV, uS, uW, max(near, 0.0)) * s; }`}));
  const warp = new THREE.Mesh(W.geo, new THREE.ShaderMaterial({...blend, blendDst: THREE.OneFactor, depthTest: false, uniforms: {uT, uN, ...soft},
    vertexShader: `attribute vec4 prm; varying vec2 vUv; varying vec4 vP; void main(){ vUv = uv; vP = prm; gl_Position = projectionMatrix * viewMatrix * vec4(position.xy, ${flip}position.z, 1.0); }`,
    fragmentShader: `uniform float uT; uniform sampler2D uN; varying vec2 vUv; varying vec4 vP; ${SOFT} ${WARP}
      void main(){ float near = behind(); if (near < -0.15) discard; vec2 w = warp(vUv, vP, uT), gx = dFdx(vUv), gy = dFdy(vUv); float D = gx.x * gy.y - gx.y * gy.x; if (abs(D) < 1e-9) discard;
        vec2 px = vec2(w.x * gy.y - w.y * gy.x, w.y * gx.x - w.x * gx.y) / D; float l = length(px * uPix); if (l > 0.05) px *= 0.05 / l; gl_FragColor = vec4(px * uPix, 0.0, 0.0) * clamp(near + 1.0, 0.0, 1.0); }`}));      // из осей пятна — в доли экрана
  mesh.frustumCulled = warp.frustumCulled = false; mesh.renderOrder = 6; warp.visible = false;
  return {mesh, warp, uCam,
    /** Отдать накопленное видеокарте. */
    sync(cam){ E.set(B.n); mesh.visible = B.n > 0; W.set(B.nb); warp.visible = B.nb > 0; if (cam){ uCam.value.set(B.cam[0], B.cam[1], B.cam[2]); if (sun) uS.value.copy(T3.copy(sun).transformDirection(cam.matrixWorldInverse)); } }};
}

export function makeLayer(ctx, max = 40000){
  const b = new Batch(max, 64), uT = {value: 0}, L = makeEnergy(b, uT, makeSoft(), null, null, ''), {mesh} = L; ctx.scene.add(mesh);
  const c = new THREE.Vector3(), x = new THREE.Vector3(), y = new THREE.Vector3(), z = new THREE.Vector3();
  return {
    mesh, batch: b,
    begin(){
      if (ctx.camera){ ctx.camera.updateMatrixWorld(); ctx.camera.matrixWorld.extractBasis(x, y, z); c.setFromMatrixPosition(ctx.camera.matrixWorld); } else { c.set(0, 2, 10); x.set(1, 0, 0); y.set(0, 1, 0); }
      b.begin([c.x, c.y, c.z], [x.x, x.y, x.z], [y.x, y.y, y.z]); return b;
    },
    end(dt){ uT.value = (uT.value + dt) % 600; L.sync(ctx.camera); },
  };
}
export const V = v => [v.x, v.y, v.z];
