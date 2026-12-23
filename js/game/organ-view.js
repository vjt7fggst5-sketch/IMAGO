// Органы, мышцы, кости и осколки скорлупы: настоящие формы (models/organs.bin, вылеплены в /home/claude/organs), мокрые, с волокнами, сосудами и кровью.
// Каждая форма рисуется одним вызовом на все свои куски. Тот же вид — в Unity (Resources/ImagoOrgan.shader).
import * as THREE from 'three';
import {LIVE_GLSL} from '../map/glow.js';
import {SHADOW_GLSL, DEPTH_FRAG} from '../map/sunshade.js';

export function parseOrgans(buf){
  const d = new DataView(buf), n = d.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), b0 = 8 + n, out = {};
  for (const h of head){ let o = b0 + h.at; const take = (C, k) => { const a = new C(buf.slice(o, o + k * C.BYTES_PER_ELEMENT)); o += k * C.BYTES_PER_ELEMENT; return a; }; out[h.n] = {...h, pos: take(Int16Array, h.nv * 4), nrm: take(Int8Array, h.nv * 4), col: take(Uint8Array, h.nv * 4), uv: take(Int16Array, h.nv * 2), idx: take(Uint16Array, h.nf * 3)}; }
  return out;
}
export const ORGAN_VERT = `
  attribute vec4 aN; attribute vec4 aC; attribute float aM; attribute vec4 aP; attribute vec4 aQ; attribute vec4 aS; flat varying float vM; varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec3 vC; varying vec2 vU; varying float vA; flat varying vec2 vS;
  vec3 rot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  void main(){ vec3 p = position.xyz / 32000.0; vO = p; vM = aM; vC = aC.rgb; vU = uv * 16.0; vA = max(aN.w, 0.0); vS = aS.xy;
    p.y *= aS.z; p.xz *= 1.0 + (1.0 - aS.z) * 0.45; vec3 n = normalize(vec3(aN.x, aN.y / max(aS.z, 0.3), aN.z)); vN = rot(aQ, n); vN.z = -vN.z; p = rot(aQ, p * aP.w) + aP.xyz; p.z = -p.z; vW = p - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
// у каждой грани свой вид поверхности (vM), поэтому вершины у граней не общие; z переворачивается, и обход грани — тоже
export const ORGAN_LOOK = `
  float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1.0, 0.0)), f.x), mix(gh(i + vec2(0.0, 1.0)), gh(i + vec2(1.0, 1.0)), f.x), f.y); }
  float g3(vec3 p){ return (gn(p.xy + p.z * 0.31) + gn(p.yz + 5.3 + p.x * 0.27) + gn(p.zx + 11.7 + p.y * 0.29)) / 3.0; }
  float cell(vec2 p){ vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){ vec2 g = vec2(float(x), float(y)), o = vec2(gh(i + g), gh(i + g + 17.3)); float d = dot(g + o - f, g + o - f); if (d < a){ b = a; a = d; } else if (d < b) b = d; } return sqrt(b) - sqrt(a); }
  // цвет c, вид m, место o, вдоль и поперёк волокон u, зерно s → цвет; w: блеск, резкость блика, просвет; n: неровность
  vec3 flesh(vec3 c, float m, vec3 o, vec2 u, float s, out vec3 w, out vec3 bump){
    bump = vec3(0.0); w = vec3(0.75, 38.0, 0.30);
    if (m < 0.5 || (m > 9.5 && m < 10.5)){                        // мышца, рваное мясо
      float k = m < 0.5 ? 1.0 : 0.55, a = gn(vec2(u.y * 44.0, u.x * 2.3 + s)), b = gn(vec2(u.y * 104.0 + 7.0, u.x * 5.0 + s)), f = a * 0.62 + b * 0.38, f2 = gn(vec2(u.y * 44.0 + 0.55, u.x * 2.3 + s)) * 0.62 + gn(vec2(u.y * 104.0 + 7.9, u.x * 5.0 + s)) * 0.38; if (m > 0.5) f = mix(f, g3(o * 9.0 + s), 0.55);
      c *= 0.50 + 0.98 * f; c = mix(c, vec3(0.80, 0.47, 0.38), smoothstep(0.76, 0.92, f) * 0.45 * k); bump = vec3((f - f2) * 1.6 * k); w = vec3(0.80, 30.0, 0.22); }
    else if (m < 1.5){ c *= 0.80 + 0.40 * g3(o * 6.0 + s); w = vec3(1.15, 70.0, 0.20); }                                              // печень, почка
    else if (m < 2.5){ vec2 r = o.xz * 12.0 + o.y * 3.0 + s; r += 0.6 * vec2(gn(r * 0.9), gn(r * 0.9 + 9.0)); float q = cell(r); c *= 0.80 + 0.26 * smoothstep(0.0, 0.40, q) - 0.10 * smoothstep(0.35, 0.0, cell(o.xz * 3.6 + s)); c *= 0.86 + 0.30 * g3(o * 5.0 + s); c = mix(c, vec3(0.30, 0.07, 0.09), smoothstep(0.58, 0.72, g3(o * 3.6 + s + 4.0)) * 0.45); w = vec3(0.75, 34.0, 0.42); }      // лёгкое: дольки
    else if (m < 4.5){                                            // кишка, желудок, мозг: сетка сосудов
      vec2 q = m < 3.5 ? vec2(u.x * 2.6, u.y * 2.0) : o.xz * 3.4; q += 0.7 * vec2(gn(q * 1.7 + s), gn(q * 1.7 + s + 8.0)); float r1 = 1.0 - abs(gn(q * 1.6 + s) - 0.5) * 2.0, r2 = 1.0 - abs(gn(q * 3.7 + s + 3.0) - 0.5) * 2.0, v = max(smoothstep(0.90, 0.985, r1), smoothstep(0.92, 0.99, r2) * 0.6);
      c *= 0.84 + 0.30 * g3(o * 7.0 + s); c = mix(c, vec3(0.52, 0.045, 0.06), v * (m < 3.5 ? 0.62 : 0.72)); if (m < 3.5) bump = vec3(cos(u.x * 26.0) * 0.10); w = vec3(1.20, 62.0, 0.46); }
    else if (m < 5.5){ float q = cell(o.xz * 9.0 + o.yy * 3.0 + s); c *= 0.80 + 0.28 * smoothstep(0.0, 0.25, q); w = vec3(0.85, 44.0, 0.50); }           // жир
    else if (m < 6.5){ float q = g3(o * vec3(9.0, 9.0, 3.0) + s); c *= 0.80 + 0.32 * q; c = mix(c, vec3(0.46, 0.20, 0.12), smoothstep(0.52, 0.74, g3(o * 4.2 + s + 2.0)) * 0.55); w = vec3(0.42, 40.0, 0.12); }      // кость
    else if (m < 7.5){ w = vec3(1.7, 190.0, 0.25); }              // глаз
    else if (m < 8.5){ c *= 0.86 + 0.28 * g3(o * 9.0 + s); w = vec3(1.05, 60.0, 0.34); }
    else if (m < 9.5){ float f = gn(vec2(u.y * 70.0, u.x * 3.0)); c *= 0.78 + 0.36 * f; w = vec3(0.95, 52.0, 0.36); }              // сухожилие
    else if (m < 11.5){ w = vec3(0.30, 30.0, 0.0); }              // мрамор: рисунок добавит вызывающий
    else { c *= 0.55 + 0.80 * cell(o.xz * 16.0 + s); w = vec3(0.70, 40.0, 0.2); }                                                    // костный мозг
    return c; }
`;
const FRAG = `
  uniform vec3 uSun; uniform vec3 uSunC; uniform sampler2D uTex; uniform vec3 uFogC; uniform float uDens; flat varying float vM; varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec3 vC; varying vec2 vU; varying float vA; flat varying vec2 vS;
  ${LIVE_GLSL} ${SHADOW_GLSL} ${ORGAN_LOOK}
  void main(){
    vec3 n = normalize(vN), v = normalize(-vW), w, bm; float s = vS.x, m = floor(vM + 0.5); vec3 c = flesh(vC, m, vO, vU, s, w, bm); if (m > 10.5 && m < 11.5) c *= texture2D(uTex, vO.xz * 0.45 + s * 0.37).rgb * 1.12;
    if (abs(bm.x) > 0.001){ vec3 t = normalize(cross(dFdx(vW), n) * dFdy(vU.y) - cross(dFdy(vW), n) * dFdx(vU.y) + 1e-6); n = normalize(n + t * bm.x * 0.8); }
    float bl = smoothstep(0.56, 0.68, gn(vO.xz * 2.4 + s * 1.7) * 0.55 + gn(vO.yx * 4.6 + s) * 0.30 + gn(vO.zy * 9.0 + s) * 0.15) * (m > 6.5 && m < 7.5 ? 0.25 : 0.72) * vS.y; c = mix(c, vec3(0.27, 0.010, 0.009), bl); w = mix(w, vec3(1.25, 80.0, 0.06), bl * 0.8);      // кровь сверху
    float nl = dot(n, uSun), sh = sunShade(vW), sun = max((nl + 0.30) / 1.30, 0.0) * sh, ao = 0.25 + 0.75 * vA; vec3 lv = live(vW, n), lit = lv + (mix(vec3(0.40, 0.31, 0.28), vec3(0.86, 0.86, 0.94), n.y * 0.5 + 0.5) * ao + uSunC * sun * (0.35 + 0.65 * vA));
    float bk = pow(max(dot(v, -uSun), 0.0), 3.0) * (1.0 - abs(dot(n, v))) * sh; c = c * lit + vec3(0.85, 0.12, 0.05) * w.z * bk * 0.9 * uSunC;      // тонкие края просвечивают на закате
    vec3 h = normalize(uSun + v); float fr = pow(1.0 - max(dot(n, v), 0.0), 4.0), up = max(reflect(-v, n).y, 0.0); c += uSunC * pow(max(dot(n, h), 0.0), w.y) * w.x * sh * vA * 0.9 + (vec3(0.50, 0.54, 0.64) * (0.05 + 0.75 * fr + 0.62 * smoothstep(0.78, 0.98, up)) * smoothstep(0.1, 0.6, up) + lv * 0.10) * w.x * ao;
    float d = length(vW) * uDens; gl_FragColor = vec4(mix(uFogC, c, exp(-d * d)), 1.0); }`;

/** Рисовальщик: begin → put(...) → end каждый кадр. L — parseOrgans, max — кусков каждого вида. */
export function makeOrgans(L, U, uTex, max, sunScene = null){
  const group = new THREE.Group(), T = {}, mat = new THREE.ShaderMaterial({uniforms: {...U, uTex}, vertexShader: ORGAN_VERT, fragmentShader: FRAG}), dep = sunScene ? new THREE.ShaderMaterial({uniforms: {}, vertexShader: ORGAN_VERT, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide}) : null;
  for (const n in L){
    const d = L[n], g = new THREE.InstancedBufferGeometry(), at = (k, a, s, u) => g.setAttribute(k, new THREE.BufferAttribute(a, s, u)); const P = new Int16Array(d.nf * 9), M = new Float32Array(d.nf * 3), N = new Int8Array(d.nf * 12), C = new Uint8Array(d.nf * 12), W = new Int16Array(d.nf * 6);
    for (let f = 0; f < d.nf; f++){ const a = [0, 2, 1].map(k => d.idx[f * 3 + k]), m = a.map(i => d.pos[i * 4 + 3]), mt = m[0] === m[1] || m[0] === m[2] ? m[0] : m[1]; a.forEach((i, k) => { const o = f * 3 + k; for (let j = 0; j < 3; j++) P[o * 3 + j] = d.pos[i * 4 + j]; for (let j = 0; j < 4; j++){ N[o * 4 + j] = d.nrm[i * 4 + j]; C[o * 4 + j] = d.col[i * 4 + j]; } W[o * 2] = d.uv[i * 2]; W[o * 2 + 1] = d.uv[i * 2 + 1]; M[o] = mt; }); }
    at('position', P, 3, false); at('aM', M, 1, false); at('aN', N, 4, true); at('aC', C, 4, true); at('uv', W, 2, true);
    const A = ['aP', 'aQ', 'aS'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }); g.instanceCount = 0; const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.visible = false; m.name = 'organ-' + n; group.add(m); let sm = null; if (sunScene){ sm = new THREE.Mesh(g, dep); sm.frustumCulled = false; sm.visible = false; sunScene.add(sm); } T[n] = {g, m, sm, A, n: 0, size: d.size, half: d.half};
  }
  return {group, T, mat, names: Object.keys(T), begin(){ for (const k in T) T[k].n = 0; },
    put(k, p, size, q, seed, blood = 1, squash = 1){ const t = T[k]; if (!t || t.n >= max) return; const o = t.n++ * 4; t.A[0].array.set([p[0], p[1], p[2], size], o); t.A[1].array.set(q, o); t.A[2].array.set([seed, blood, squash, 0], o); },
    end(){ for (const k in T){ const t = T[k]; t.g.instanceCount = t.n; t.m.visible = t.n > 0; if (t.sm) t.sm.visible = t.n > 0; if (t.n) for (const a of t.A){ if (a.clearUpdateRanges){ a.clearUpdateRanges(); a.addUpdateRange(0, t.n * 4); } a.needsUpdate = true; } } }};
}
