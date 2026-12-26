// Срезанные конечности: раненый враг с культёй, отлетевшая рука, половина тела — всё это одна и та же модель, у которой показан только нужный кусок.
// В ряду позы у каждой части (руки, ноги, крылья, хребет) записано, от какого и до какого места она есть. Дальше среза шейдер ничего не рисует, а на сам срез встаёт кольцо битого мрамора и слепленное мясо (models/limbs.bin).
// Целые враги рисуются по-старому (enemy-view.js): дыры в сплошном шейдере дорого стоят видеочипам Apple.
import * as THREE from 'three';
import {LIMBS, ROW, RIM_GLSL, ASH_GLSL} from './limb-glsl.js';
import {FAR, NONE, shape} from './limb-data.js';
import {LIVE_GLSL} from '../map/glow.js';
import {FOG_GLSL} from '../map/sky.js';
import {SHADOW_GLSL} from '../map/sunshade.js';
import {ORGAN_LOOK} from './organ-view.js';

// ---------------------------------------------------------------- срез: кольцо мрамора и мясо
const STUMP_VERT = `
  attribute vec4 aN; attribute vec4 aC; attribute float aM; attribute vec4 aA; attribute vec4 aB; uniform highp sampler2D uPose; uniform highp sampler2D uTab; uniform vec3 uSun; uniform vec3 uSunC;
  flat varying float vM; varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec3 vC; varying vec2 vU; varying float vA; flat varying vec4 vS; varying vec2 vL; varying float vZ; flat varying float vAsh;
  ${RIM_GLSL}
  vec4 px(int x, int y){ return texelFetch(uPose, ivec2(x, y), 0); }
  float rad(int y, float a){ a = fract(a) * 32.0; int i = int(a) & 31, j = (i + 1) & 31; float u = texelFetch(uTab, ivec2(4 + (i >> 2), y), 0)[i & 3], w = texelFetch(uTab, ivec2(4 + (j >> 2), y), 0)[j & 3]; return mix(u, w, fract(a)); }
  void main(){
    int y = int(aA.x + 0.5), t0 = int(aA.y + 0.5); vec3 p = position.xyz; float m = floor(aM + 0.5), sd = aB.x, amp = aB.y, side = aA.w, rs, ex = 0.0; vec2 dir = length(p.xy) > 1e-4 ? normalize(p.xy) : vec2(1.0, 0.0);
    vec4 c = texelFetch(uTab, ivec2(0, t0 + int(aA.z)), 0); rs = c.w; float z = p.z * rs * aB.w; if (m < 20.0) p.xy *= mix(0.86, 0.965, smoothstep(-0.55, 0.0, p.z));      // под кромкой мясо уже скорлупы и наружу не лезет
    vZ = aN.z;
    if (m > 20.0){                                             // кольцо: 21 снаружи внизу, 22 наружная кромка, 23 середина скола, 24 внутренняя кромка, 25 внутри внизу
      float k = m - 21.0, e = side * amp, r0 = rimH(dir, sd), r1 = rimH(dir, sd + 3.1), r2 = rimH(dir, sd + 8.7); z = k < 0.5 ? r0 * e - rs * 0.22 : k < 1.5 ? r0 * e : k < 2.5 ? mix(r0, r1, 0.65) * e + rs * 0.02 : k < 3.5 ? mix(r0, r2, 0.80) * e - rs * 0.07 : -rs * 0.75; ex = 1.0; }
    float sf = clamp(aA.z + side * z / aB.z, 0.0, 30.999); int i0 = int(sf); float f = sf - float(i0), a = atan(p.y, p.x) / 6.2831853; int y0 = t0 + i0;
    vec4 c0 = texelFetch(uTab, ivec2(0, y0), 0), c1 = texelFetch(uTab, ivec2(0, y0 + 1), 0), d0 = texelFetch(uTab, ivec2(1, y0), 0), u0 = texelFetch(uTab, ivec2(2, y0), 0), v0 = texelFetch(uTab, ivec2(3, y0), 0), v1 = texelFetch(uTab, ivec2(3, y0 + 1), 0);
    // за концом среза сечение не меняется: торчащая кость не расширяется вместе с рукой
    float R = mix(rad(y0, a), rad(y0 + 1, a), f); vec3 C = mix(c0.xyz, c1.xyz, f), q0 = C + (u0.xyz * p.x + v0.xyz * p.y) * R;
    float over = side * z / aB.z + aA.z - sf; q0 += d0.xyz * over * aB.z; float w = u0.w == texelFetch(uTab, ivec2(2, y0 + 1), 0).w ? mix(v0.w, v1.w, f) : v0.w;
    vec3 n0 = normalize(u0.xyz * aN.x + v0.xyz * aN.y + d0.xyz * aN.z * side), q, n, nn; vec4 q4 = vec4(q0, 1.0); q = n = vec3(0.0);
    for (int k = 0; k < 2; k++){ float g = k == 0 ? 1.0 - w : w; if (g < 0.004) continue; int b = ${ROW} + int((k == 0 ? d0.w : u0.w) + 0.5) * 3; vec4 r0 = px(b, y), r1 = px(b + 1, y), r2 = px(b + 2, y); q += vec3(dot(r0, q4), dot(r1, q4), dot(r2, q4)) * g; n += vec3(dot(r0.xyz, n0), dot(r1.xyz, n0), dot(r2.xyz, n0)) * g; }
    vec4 P = px(0, y), e = px(1, y), l = px(3, y); q *= P.w; vec3 W = vec3(-e.y * q.x + e.x * q.z + P.x, q.y + P.y, -(e.x * q.x + e.y * q.z) - P.z); vN = normalize(vec3(-e.y * n.x + e.x * n.z, n.y, -(e.x * n.x + e.y * n.z)));
    vW = W - cameraPosition; vO = vec3(p.xy, z / rs); vM = ex > 0.5 ? 30.0 : m; vC = aC.rgb; vU = uv * 16.0; vA = ex > 0.5 ? (m > 24.5 ? 0.25 : 1.0) : max(aN.w, 0.0); vS = vec4(sd, P.w * rs, e.z, 1.0); vL = l.xy; vAsh = l.w < -1.5 ? -l.w - 2.0 : 0.0; gl_Position = projectionMatrix * viewMatrix * vec4(W, 1.0);
  }`;
const STUMP_FRAG = `
  uniform vec3 uSun; uniform vec3 uSunC; uniform vec3 uFogC; uniform float uDens; uniform float uTime; uniform sampler2D uSmog; flat varying float vM; varying vec3 vN; varying vec3 vW; varying vec3 vO; varying vec3 vC; varying vec2 vU; varying float vA; flat varying vec4 vS; varying vec2 vL; varying float vZ; flat varying float vAsh; ${ASH_GLSL}
  ${LIVE_GLSL} ${FOG_GLSL} ${SHADOW_GLSL} ${ORGAN_LOOK}
  void main(){
    float left = 9.0; if (vAsh > 0.0){ left = ashLeft(vO * vS.y + vS.x, vAsh); if (left < 0.0) discard; } vec3 v = normalize(-vW), n = normalize(vN), w, bm, c; float s = vS.x, m = floor(vM + 0.5);
    if (m > 29.0){                                              // свежий скол мрамора: белый, зернистый, как сахар; к мясу — напитан кровью
      n = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(n, v) < 0.0) n = -n; float r = length(vO.xy), g = g3(vO * 26.0 + s) * 0.5 + g3(vO * 61.0 + s) * 0.5; n = normalize(n + (vec3(g3(vO * 40.0 + 3.0), g3(vO * 40.0 + 9.0), g3(vO * 40.0 + 17.0)) - 0.5) * 0.55);
      c = vec3(0.93, 0.92, 0.91) * (0.72 + 0.42 * g); c = mix(c, vec3(0.70, 0.71, 0.74), smoothstep(0.52, 0.66, g3(vO * 3.1 + s + 4.0)) * 0.35); float soak = smoothstep(1.0, 0.80, r + (g3(vO * 7.0 + s) - 0.5) * 0.30), drip = smoothstep(0.50, 0.66, g3(vec3(vO.xy * 5.0, vO.z * 1.2) + s * 1.3)); soak = clamp(soak * 0.85 + drip * 0.75, 0.0, 1.0); c = mix(c, vec3(0.42, 0.030, 0.024) * (0.7 + 0.6 * g), soak * 0.88); w = mix(vec3(0.30, 60.0, 0.0), vec3(1.15, 70.0, 0.08), soak);
    } else {
      c = flesh(vC, m, vO, vU, s, w, bm); if (m < 0.5){ float tp = smoothstep(0.40, 0.75, vZ); if (tp > 0.01){ vec3 w2, b2, c2 = flesh(vC * 1.12, m, vO, vec2(vO.y * 17.0, vO.x * 0.9), s, w2, b2); c = mix(c, c2, tp); bm = mix(bm, b2 * 0.5, tp); } }      // сверху волокна видны с торца
      if (abs(bm.x) > 0.001){ vec3 t = normalize(cross(dFdx(vW), n) * dFdy(vU.y) - cross(dFdy(vW), n) * dFdx(vU.y) + 1e-6); n = normalize(n + t * bm.x * 0.8); }
      float bl = smoothstep(0.50, 0.66, gn(vO.xy * 2.6 + s * 1.7) * 0.5 + gn(vO.yz * 4.9 + s) * 0.32 + gn(vO.zx * 9.0 + s) * 0.18) * (m > 5.5 && m < 6.5 ? 0.34 : 0.78); if (m > 5.5 && m < 6.5){ float gr = gn(vec2(atan(vN.x, vN.z) * 6.0 + vO.x * 31.0 + vO.y * 23.0, vO.z * 2.0)); c = mix(vec3(dot(c, vec3(0.34))), c, 0.62) * vec3(1.66, 1.60, 1.52) * (0.84 + 0.26 * gr); c = mix(c, vec3(0.46, 0.05, 0.035), smoothstep(0.22, -0.12, vO.z + 0.18 * (gr - 0.5)) * 0.75); w = vec3(0.26, 30.0, 0.10); } c = mix(c, vec3(0.30, 0.011, 0.010), bl); w = mix(w, vec3(1.35, 85.0, 0.06), bl * 0.8); if (dot(n, v) < 0.0) n = -n; }
    float nl = dot(n, uSun), sh = min(shCity(vW), shLive(vW, 0.16)) * vL.x, sun = max((nl + 0.30) / 1.30, 0.0) * sh, ao = 0.22 + 0.78 * vA; vec3 lv = live(vW, n), lit = lv + (mix(vec3(0.42, 0.34, 0.31), vec3(0.88, 0.88, 0.95), n.y * 0.5 + 0.5) * ao * mix(0.6, 1.0, vL.y) + uSunC * sun * (0.35 + 0.65 * vA));
    float bk = pow(max(dot(v, -uSun), 0.0), 3.0) * (1.0 - abs(dot(n, v))) * sh; c = c * lit + vec3(0.85, 0.12, 0.05) * w.z * bk * 0.9 * uSunC;
    vec3 h = normalize(uSun + v); float fr = pow(1.0 - max(dot(n, v), 0.0), 4.0), up = max(reflect(-v, n).y, 0.0); c += uSunC * pow(max(dot(n, h), 0.0), w.y) * w.x * sh * vA * 0.9 + (vec3(0.50, 0.54, 0.64) * (0.05 + 0.75 * fr + 0.62 * smoothstep(0.78, 0.98, up)) * smoothstep(0.1, 0.6, up) + lv * 0.10) * w.x * ao;
    c = mix(c, vec3(1.0, 0.86, 0.80), vS.z * 0.35); if (left < 0.2) c = ashLook(c, left, lit * 0.7, vO * vS.y); gl_FragColor = vec4(throughAir(c, vW, length(vW)), 1.0);
  }`;
const STUMP_DEPTH = 'uniform float uShY; varying vec3 vW; varying vec3 vO; flat varying vec4 vS; flat varying float vAsh; ' + ASH_GLSL + ' void main(){ if (vAsh > 0.0 && ashLeft(vO * vS.y + vS.x, vAsh) < 0.0) discard; gl_FragColor = vec4(vW.y + cameraPosition.y - uShY, 1.0, 0.0, 1.0); }';

/** Общая картинка поз для всех срезанных (виды вперемешку, ряды одного вида подряд). max — рядов. */
export function makeLimbView(group, U, kinds, L, max, sun = null){
  const wide = Math.max(...Object.values(kinds).map(k => k.S.nb)) * 3 + ROW, data = new Float32Array(wide * max * 4), tex = new THREE.DataTexture(data, wide, max, THREE.RGBAFormat, THREE.FloatType); tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
  // таблицы сечений — в одну картинку
  let rows = 0; for (const k in L.kinds) for (const l of L.kinds[k].limbs){ l.row = rows; rows += 32; } const td = new Float32Array(12 * rows * 4); for (const k in L.kinds) for (const l of L.kinds[k].limbs) td.set(l.T, l.row * 48); const tab = new THREE.DataTexture(td, 12, rows, THREE.RGBAFormat, THREE.FloatType); tab.minFilter = tab.magFilter = THREE.NearestFilter; tab.generateMipmaps = false; tab.colorSpace = THREE.NoColorSpace; tab.needsUpdate = true;
  const uTab = {value: tab}, uPose = {value: tex}, mat = new THREE.ShaderMaterial({uniforms: {...U, uPose, uTab}, vertexShader: STUMP_VERT, fragmentShader: STUMP_FRAG, side: THREE.DoubleSide}), dep = sun ? new THREE.ShaderMaterial({uniforms: {uPose, uTab, uShY: sun.uShY, uSun: U.uSun, uSunC: U.uSunC}, vertexShader: STUMP_VERT, fragmentShader: STUMP_DEPTH, side: THREE.DoubleSide}) : null, T = {}, SN = 72, CAP = max * 2;
  const addShape = (n, d) => {
    const g = new THREE.BufferGeometry(), nr = SN * 4 * 2 * 3, nv = d.nf * 3 + nr, P = new Float32Array(nv * 3), M = new Float32Array(nv), N = new Int8Array(nv * 4), C = new Uint8Array(nv * 4), W = new Int16Array(nv * 2);
    for (let f = 0; f < d.nf; f++){ const a = [0, 1, 2].map(k => d.idx[f * 3 + k]), m = a.map(i => d.pos[i * 4 + 3]), mt = m[0] === m[1] || m[0] === m[2] ? m[0] : m[1]; a.forEach((i, k) => { const o = f * 3 + k; for (let j = 0; j < 3; j++) P[o * 3 + j] = d.pos[i * 4 + j] / 16000; for (let j = 0; j < 4; j++){ N[o * 4 + j] = d.nrm[i * 4 + j]; C[o * 4 + j] = d.col[i * 4 + j]; } W[o * 2] = d.uv[i * 2]; W[o * 2 + 1] = d.uv[i * 2 + 1]; M[o] = mt; }); }
    let o = d.nf * 3; const RR = [0.90, 0.985, 0.90, 0.80, 0.74], ring = (k, i) => { const a = i / SN * 6.2831853; P[o * 3] = Math.cos(a) * RR[k]; P[o * 3 + 1] = Math.sin(a) * RR[k]; N[o * 4] = Math.round(Math.cos(a) * 127); N[o * 4 + 1] = Math.round(Math.sin(a) * 127); M[o] = 21 + k; o++; }; for (let i = 0; i < SN; i++) for (let k = 0; k < 4; k++){ ring(k, i); ring(k, i + 1); ring(k + 1, i); ring(k + 1, i); ring(k, i + 1); ring(k + 1, i + 1); }
    const at = (geo) => { geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('aM', new THREE.BufferAttribute(M, 1)); geo.setAttribute('aN', new THREE.BufferAttribute(N, 4, true)); geo.setAttribute('aC', new THREE.BufferAttribute(C, 4, true)); geo.setAttribute('uv', new THREE.BufferAttribute(W, 2, true)); };
    const ig = new THREE.InstancedBufferGeometry(); at(ig); const A = ['aA', 'aB'].map(k => { const a = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 4), 4); a.setUsage(THREE.DynamicDrawUsage); ig.setAttribute(k, a); return a; }); ig.instanceCount = 0; const me = new THREE.Mesh(ig, mat); me.frustumCulled = false; me.visible = false; me.name = 'stump-' + n; group.add(me); let sm = null; if (sun){ sm = new THREE.Mesh(ig, dep); sm.frustumCulled = false; sm.visible = false; sun.live.add(sm); } T[n] = {A, n: 0, g: ig, m: me, sm}; g.dispose();
  }; for (const n in L.stumps) addShape(n, L.stumps[n]);
  const seed = (id, at) => (at * 37.7 + id * 5.1) % 61, amp = (id, r) => id === 6 ? r * 0.17 : r * 0.34;
  return {
    data, tex, wide, max, T, L, uPose, n: 0, mat,
    begin(){ this.n = 0; for (const k in T) T[k].n = 0; },
    /** Ряд: q = {kind, M, p, lift, yaw, scale, flash, rage, joints, sun, sky, wounds, born, lim} — lim: по 12 чисел на часть (от, до, трещины, где трещины; высота зубцов и зерно каждого края). Возвращает номер ряда. */
    row(q){
      if (this.n >= max) return -1; const y = this.n++, d = data, o = y * wide * 4; d.fill(0, o, o + ROW * 4); let k = o; const c = q.com; for (let i = 0; i < 16; i++) d[k++] = c[i];
      const K = L.kinds[q.kind]; for (let i = 0; i < LIMBS; i++){ d[k++] = -NONE; d[k++] = NONE; for (let j = 0; j < 10; j++) d[k++] = 0; } d.set(q.M, o + ROW * 4);
      for (const l of K.limbs){ const s = q.lim[l.id]; if (!s) continue; const b = o + 16 + l.id * 12; d[b + 8] = l.T[14 * 48 + 3]; d[b + 9] = s.wet === undefined ? 1 : s.wet; d[b] = s.lo; d[b + 1] = s.hi; d[b + 2] = s.crack || 0; d[b + 3] = s.at || 0; const step = (l.s1 - l.s0) / 31, end = (at, side, sh) => { const sf = Math.max(0, Math.min(31, (at - l.s0) / step)), r = l.T[Math.min(31, Math.round(sf)) * 48 + 3], a = amp(l.id, r), t = T[sh]; if (t && t.n < CAP){ const j = t.n++ * 4; t.A[0].array.set([y, l.row, sf, side], j); t.A[1].array.set([seed(l.id, at), a, step, 1], j); } return a; };
        if (s.lo >= s.hi) continue; if (s.hi < FAR){ d[b + 4] = end(s.hi, 1, s.capHi || shape(q.kind, l, s.hi, 1)); d[b + 6] = seed(l.id, s.hi); } if (s.lo > -1){ d[b + 5] = end(s.lo, -1, s.capLo || shape(q.kind, l, s.lo, -1)); d[b + 7] = seed(l.id, s.lo); } }
      return y;
    },
    end(warm = false){ if (this.n) tex.needsUpdate = true; for (const k in T){ const t = T[k]; let n = t.n; if (warm && !n){ n = 1; t.A[0].array.set([0, 0, 0, 1], 0); t.A[1].array.set([0, 0, 1, 0], 0); } t.g.instanceCount = n; t.m.visible = n > 0; if (t.sm) t.sm.visible = n > 0; if (n) for (const a of t.A){ a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; } } },
  };
}
