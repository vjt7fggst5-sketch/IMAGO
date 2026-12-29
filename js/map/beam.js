// Грави-лифт: столб энергии. Витки, кольца и искры с хвостами плывут вверх ровно, без шагов по времени и без крупных пикселей; раз в несколько секунд проходит волна.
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
  float thread(float d, float w){ d /= w; return exp(-d * d) + 0.22 / (1.0 + d * d * 0.55); }                          // тонкая нить с мягким сиянием
  // искры: столбцы по кругу, в каждом своя скорость; голова яркая, за ней хвост. Место считается без шагов — плывут ровно
  vec2 motes(float a, float y, float n, float k, float v, float t, float per){
    float u = a * n, c = mod(floor(u), n), r = h2(vec2(c, k)), yy = y * 0.30 - t * v * (0.65 + 0.75 * r) + r * 57.0, j = floor(yy), g = h2(vec2(c + 31.0, j + k)); if (g < 0.42) return vec2(0.0);
    float fx = (fract(u) - 0.5 - (h2(vec2(c + 7.0, j)) - 0.5) * 0.55) * per / n, fy = fract(yy), w = 0.030 + 0.035 * g, up = (fy - 0.86) / 0.30;     // up — метры от головы вверх
    float tail = exp(-fx * fx / (w * w * 0.30)) * smoothstep(0.05, 0.86, fy) * step(fy, 0.86), head = exp(-(fx * fx + up * up * 0.30) / (w * w)); return vec2(tail * tail * 0.55 + head * 0.8, head) * (0.55 + 0.75 * g); }
  void main(){
    float t = uTime, H = vT.z, core = vT.w, a = vT.x, y = vT.y;
    vec3 v = cameraPosition - vP; float dist = length(v); v /= dist; float rim = max(0.0, 1.0 - abs(dot(normalize(vec3(v.x, 0.0, v.z) + 1e-4), vN)));
    float e = 0.0, hot = 0.0, per = 6.2832 * distance(vP.xz, vA.xz), w = fract(y / 15.0 - t * 0.55), pulse = smoothstep(0.55, 0.985, w) * smoothstep(1.0, 0.985, w); pulse *= pulse;      // волна снизу вверх с хвостом
    float ring = 0.0; { float q = fract(y / 5.0 - t * 1.05) * 5.0 - 2.5; ring = exp(-q * q * 42.0) + 0.20 * exp(-max(-q, 0.0) * 2.2) * step(q, 0.0); }                              // кольца поднимаются одно за другим
    if (core < 0.5) {
      float s1 = ns(vec2(a * 22.0, y * 0.16 - t * 1.5), 22.0), s2 = ns(vec2(a * 57.0, y * 0.30 - t * 2.7), 57.0), veil = ns(vec2(a * 6.0, y * 0.10 - t * 0.55), 6.0);
      float jets = smoothstep(0.52, 1.0, s1 * 0.62 + s2 * 0.38) * (0.4 + 0.9 * veil);                                    // струи: длинные, тянутся без рывков
      float p1 = fract(a * 3.0 - y * 0.075 + t * 0.34), p2 = fract(-a * 2.0 - y * 0.050 + t * 0.23), run = fract(y * 0.045 - t * 0.62), gl = 0.35 + 0.9 * smoothstep(0.35, 1.0, run) * smoothstep(1.0, 0.97, run);
      float h1 = thread((abs(p1 - 0.5)) * per / 3.0, 0.045), h2_ = thread((abs(p2 - 0.5)) * per / 2.0, 0.030);             // три витка навстречу двум
      vec2 m = motes(a, y, 13.0, 3.0, 1.15, t, per) + motes(a + 0.031, y, 21.0, 11.0, 0.80, t, per) * 0.7;
      e = 0.030 + 0.26 * pow(rim, 2.4) + 0.10 * pow(rim, 0.8) * veil + jets * 0.30 + h2_ * 0.26 + h1 * 0.28 * gl + m.x * 0.55 + ring * 0.34 + pulse * 0.30; hot = h1 * h1 * 0.62 * gl + m.y * 0.75 + ring * ring * 0.32 + pulse * 0.32;
    } else {
      float n1 = ns(vec2(a * 5.0, y * 0.22 - t * 2.6), 5.0), n2 = ns(vec2(a * 11.0, y * 0.55 - t * 5.2), 11.0), f = smoothstep(0.38, 0.95, n1 * 0.6 + n2 * 0.4);      // сердцевина: быстрый поток
      e = f * 0.42 + 0.05 + pulse * 0.45 + ring * 0.12; hot = f * f * 0.55 + pulse * 0.35;
    }
    float ends = smoothstep(0.0, 1.2, vT.y) * smoothstep(0.0, 3.0, H - vT.y), foot = exp(-vT.y * 0.45);
    float inside = smoothstep(0.0, 1.6, distance(cameraPosition.xz, vA.xz) - 1.7);                                      // внутри столба — тише, чтобы не слепило
    vec3 c = vec3(0.04, 0.40, 0.62) * e + vec3(0.16, 0.80, 0.98) * (hot + e * e * 0.6) + vec3(0.75, 1.0, 1.0) * hot * hot * 0.50; c += vec3(0.05, 0.50, 0.62) * foot * 0.35 * (1.0 - core);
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
