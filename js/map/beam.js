// Грави-лифт: столб энергии. Витки бегут вверх, стрелки показывают, куда несёт, раз в несколько секунд проходит волна. Рисунок крупными пикселями — как пламя.
// META.lifts: [x, низ, z, радиус, верх, скорость, запас] в координатах игры. Тот же расчёт — в Unity, Resources/ImagoBeam.shader.
import * as THREE from 'three';

export const BEAM_VERT = `
  attribute vec3 aAxis; attribute vec4 aTube;                    // aAxis — низ оси; aTube: угол 0…1, высота, полная высота, слой (0 оболочка, 1 сердцевина)
  varying vec4 vT; varying vec3 vN; varying vec3 vP; varying vec3 vA;
  void main(){ vT = aTube; vN = normalize(vec3(position.x - aAxis.x, 0.0, position.z - aAxis.z)); vP = position; vA = aAxis; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const BEAM_FRAG = `
  uniform float uTime; uniform float uDens;
  varying vec4 vT; varying vec3 vN; varying vec3 vP; varying vec3 vA;
  float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float ns(vec2 p, float w){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = mod(i.x, w), b = mod(i.x + 1.0, w); return mix(mix(h2(vec2(a, i.y)), h2(vec2(b, i.y)), f.x), mix(h2(vec2(a, i.y + 1.0)), h2(vec2(b, i.y + 1.0)), f.x), f.y); }
  float strand(float ph, float w){ float d = abs(fract(ph) - 0.5) * 2.0; return smoothstep(w, w * 0.25, d); }
  void main(){
    float t = uTime, H = vT.z, core = vT.w;
    vec2 g = vec2(core > 0.5 ? 26.0 : 96.0, 7.5), q = vec2((floor(vT.x * g.x) + 0.5) / g.x, (floor(vT.y * g.y) + 0.5) / g.y);      // пиксель столба
    float a = q.x, y = q.y, s = floor(t * 20.0) / 20.0;
    vec3 v = cameraPosition - vP; float dist = length(v); v /= dist; float rim = max(0.0, 1.0 - abs(dot(normalize(vec3(v.x, 0.0, v.z) + 1e-4), vN))), up = abs(v.y);
    float e = 0.0, hot = 0.0;
    float wave = fract(y / 17.0 - s * 0.62), pulse = smoothstep(0.80, 1.0, wave) * step(wave, 0.995);                      // волна снизу вверх с хвостом
    if (core < 0.5) {
      float fl = ns(vec2(a * 32.0, y * 0.55 - s * 5.2), 32.0); fl = smoothstep(0.62, 0.95, fl);                           // струи
      float gate = step(0.30, ns(vec2(floor(a * 3.0 - y * 0.085 + s * 0.42) * 3.7, y * 0.9 - s * 6.0), 64.0));
      float h1 = strand(a * 3.0 - y * 0.085 + s * 0.42, 0.075) * gate, h2_ = strand(-a * 2.0 - y * 0.055 + s * 0.30, 0.045);   // три витка навстречу двум
      float c = fract(y * 0.36 - s * 1.15 + abs(fract(a * 8.0) - 0.5) * 0.9), ch = step(0.80, c) * step(0.30, abs(fract(a * 4.0) - 0.5) + 0.32 * step(0.5, fract(a * 2.0)));      // стрелки вверх
      e = 0.055 + 0.30 * pow(rim, 2.2) + fl * 0.26 + h2_ * 0.30 + ch * 0.20 * (1.0 - rim) + pulse * 0.42; hot = h1 * 0.95 + pulse * smoothstep(0.93, 1.0, wave) * 0.8;
    } else {
      float w = ns(vec2(a * 13.0, y * 0.8 - s * 9.0), 13.0), sp = step(0.90, h2(vec2(floor(a * 13.0), floor(y * 2.2 - s * 15.0))));      // сердцевина: быстрый поток и искры
      e = smoothstep(0.45, 0.9, w) * 0.34 + pulse * 0.5; hot = sp * 0.75;
    }
    float ends = smoothstep(0.0, 1.2, vT.y) * smoothstep(0.0, 3.0, H - vT.y), foot = exp(-vT.y * 0.45);
    float inside = smoothstep(0.0, 1.6, distance(cameraPosition.xz, vA.xz) - 1.7);                                      // внутри столба — тише, чтобы не слепило
    vec3 c = vec3(0.05, 0.46, 0.60) * e + vec3(0.20, 0.86, 0.96) * (hot + e * e * 0.7) + vec3(0.75, 1.0, 1.0) * hot * hot * 0.45; c += vec3(0.05, 0.50, 0.62) * foot * 0.35 * (1.0 - core);
    float d = dist * uDens; gl_FragColor = vec4(c * ends * mix(0.34, 1.0, inside) * exp(-d * d), 0.0);
  }`;

export function beamArrays(lifts){
  const S = 32, pos = [], axis = [], tube = [], idx = [];
  for (const L of lifts) for (let k = 0; k < 2; k++){
    const h = L[4] - L[1], r = k ? L[3] * 0.30 : L[3] * 0.985, b = pos.length / 3, n = Math.max(1, Math.round(h / 12));
    for (let j = 0; j <= n; j++) for (let i = 0; i <= S; i++){ const a = i / S * Math.PI * 2, y = h * j / n; pos.push(L[0] + Math.cos(a) * r, L[1] + y, -L[2] + Math.sin(a) * r); axis.push(L[0], L[1], -L[2]); tube.push(i / S, y, h, k); }
    for (let j = 0; j < n; j++) for (let i = 0; i < S; i++){ const p = b + j * (S + 1) + i, q = p + S + 1; idx.push(p, q, q + 1, p, q + 1, p + 1); }
  }
  return {position: [new Float32Array(pos), 3], aAxis: [new Float32Array(axis), 3], aTube: [new Float32Array(tube), 4], index: new Uint16Array(idx)};
}
export function fxMesh(arrays, vertexShader, fragmentShader, uniforms, order){
  const g = new THREE.BufferGeometry();
  for (const k in arrays) if (k === 'index') g.setIndex(new THREE.BufferAttribute(arrays.index, 1)); else g.setAttribute(k, new THREE.BufferAttribute(arrays[k][0], arrays[k][1]));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, fog: false}));
  m.frustumCulled = false; m.renderOrder = order; return m;
}
export const makeBeams = (lifts, uniforms) => lifts.length ? fxMesh(beamArrays(lifts), BEAM_VERT, BEAM_FRAG, uniforms, 2) : null;
