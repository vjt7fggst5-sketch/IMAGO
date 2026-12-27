// Прозрачное стекло: там, куда можно войти или заглянуть, — пустые этажи, Зал Совета, кабины машин, челнок. Сквозь него видно всё, что за ним; в нём отражается город; оно пыльное и бьётся (js/map/frac.js).
// Где какое стекло — arena/glass.bin (arena/kit.py export_glass): четыре угла, свет, вид (0 дом, 1 машина, 2 кабина челнока), состояние (0 цело, 1 разбито, 2 в трещинах).
import * as THREE from 'three';
import {PROBE_GLSL, probeU} from './probes.js';
export {parseGlass} from './panes.js';
const VERT = `
  attribute float iN; uniform highp sampler2D uGD; uniform sampler2D uGB; uniform vec2 uSnap;      // iN — номер стекла; углы, свет и вид — в картинке uGD, цело ли — в uGB
  varying vec3 vW; varying float vD; varying vec2 vQ; varying vec3 vLt; varying vec3 vX, vY; flat varying vec4 fB, fK; flat varying vec2 fS;
  void main(){
    int gi = int(iN + 0.5), gy = gi / 128, gx = gi % 128; vec4 iK = texelFetch(uGD, ivec2(gx * 6 + 5, gy), 0), iL = texelFetch(uGD, ivec2(gx * 6 + 4, gy), 0), iB = texelFetch(uGB, ivec2(gx, gy), 0); vec3 c0 = texelFetch(uGD, ivec2(gx * 6, gy), 0).xyz, c1 = texelFetch(uGD, ivec2(gx * 6 + 1, gy), 0).xyz, c2 = texelFetch(uGD, ivec2(gx * 6 + 2, gy), 0).xyz, c3 = texelFetch(uGD, ivec2(gx * 6 + 3, gy), 0).xyz;
    vec2 q = position.xy; vec3 p = mix(mix(c0, c3, q.x), mix(c1, c2, q.x), q.y); fS = vec2(length(c3 - c0 + c2 - c1), length(c1 - c0 + c2 - c3)) * 0.5; vX = mix(c3 - c0, c2 - c1, q.y); vY = mix(c1 - c0, c2 - c3, q.x);
    vec4 mv = viewMatrix * vec4(p, 1.0); vD = length(mv.xyz); vW = p - cameraPosition; vQ = q; fB = iB; fK = iK; vLt = iL.rgb * 2.0; gl_Position = projectionMatrix * mv; if (uSnap.x > 0.0 && gl_Position.w > 0.0) gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;
  }`;
const FRAG = (FOG, LIVE) => `
  uniform sampler2D uSmog, uGrain; uniform vec3 uFogC, uSun, uSunC; uniform float uDens, uTime, uPx;
  varying vec3 vW; varying vec2 vQ; varying vec3 vLt; varying vec3 vX, vY; flat varying vec4 fB, fK; flat varying vec2 fS;
  ${FOG} ${LIVE} ${PROBE_GLSL}
  float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
  void main(){
    float vD = length(vW), kind = fK.x, st = fK.y, sd = fK.z, broke = fB.x; vec3 e = -vW / vD, X = normalize(vX), Y0 = normalize(vY), n = normalize(cross(X, Y0)), Y = cross(n, X); float face = dot(n, e) < 0.0 ? -1.0 : 1.0;
    float fp = vD * uPx / max(0.25, abs(dot(e, n))); vec2 S = fS;
    if (broke > 0.0) discard;      // разбито: дальше куски (frac.js)
    vec3 N2 = n * face; float bul = kind > 1.5 ? 0.30 : kind > 0.5 ? 0.46 : 0.0;      // гнутое стекло машин и кабины: отражение едет по кривизне
    vec3 wob = vec3(h1(sd + 60.0) - 0.5, h1(sd + 61.0) - 0.5, h1(sd + 62.0) - 0.5) * 0.030; vec3 p = vW + cameraPosition; vec2 gq = vQ * S; vec4 sm = texture2D(uSmog, gq * 0.21 + sd * 0.13), gr = texture2D(uGrain, gq * vec2(1.3, 0.35) + sd); wob += (sm.rgb - 0.5) * 0.022;
    vec3 gn = normalize(N2 + (X * (vQ.x - 0.5) + Y * (vQ.y - 0.5) * 0.8) * bul * 2.0 * face + wob), r = reflect(-e, gn); float nv = clamp(dot(gn, e), 0.0, 1.0), F = 0.075 + 0.925 * pow(1.0 - nv, 5.0), lum = max(vLt.r, max(vLt.g, vLt.b)), occ = 0.25 + 0.75 * smoothstep(0.05, 0.35, lum);
    vec3 rf = city(r, 0.02); rf = rf * rf * 1.5 + rf * 0.12; float gs = max(dot(r, uSun), 0.0); vec3 glint = (vec3(3.4, 1.9, 0.85) * pow(gs, 900.0) + vec3(0.9, 0.42, 0.14) * pow(gs, 40.0) * 0.45) * smoothstep(0.30, 0.65, lum);
    float edge = min(min(vQ.x, 1.0 - vQ.x) * S.x, min(vQ.y, 1.0 - vQ.y) * S.y), low = smoothstep(0.55, 0.0, vQ.y), dirt = clamp(smoothstep(0.22, 0.0, edge) * 0.26 + smoothstep(0.42, 0.85, sm.r) * 0.30 + smoothstep(0.55, 0.9, gr.r) * 0.13 + low * 0.10 * sm.g, 0.0, 0.55);
    float base = kind > 1.5 ? 0.20 : kind > 0.5 ? 0.17 : 0.09, al = clamp(1.0 - (1.0 - base) * (1.0 - dirt * 0.72) * (1.0 - F * 0.75), 0.0, 0.97);      // сколько закрывает собой
    vec3 col = vec3(0.020, 0.034, 0.034) * base + vec3(0.33, 0.30, 0.265) * (vLt * 0.9 + 0.04) * dirt * 0.62 + (rf * F * 2.7 + glint * (0.25 + F)) * occ * (1.0 - dirt * 0.6);
    col += live(vW, N2) * (0.03 + dirt * 0.14); col = throughAir(col / al, vW, vD) * al; gl_FragColor = vec4(col, al);
  }`;
/** o: {FOG, LIVE, uniforms, panes}. Возвращает {group, mat, set(id, slot, v)}: slot 0 — разбито 0…1, 1 и 2 — куда попали. */
export function makeClear(scene, o){
  const mat = new THREE.ShaderMaterial({vertexShader: VERT, fragmentShader: FRAG(o.FOG, o.LIVE), uniforms: {...o.uniforms, ...probeU, uPx: {value: 0.001}}, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor});
  const quad = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3), index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1), group = new THREE.Group(), where = [], home = [], cells = new Map(); group.name = 'clear'; scene.add(group);
  for (const p of o.panes) if (p.st === 0){ const k = Math.floor(p.c[0] / 20) + ',' + Math.floor(p.c[1] / 24) + ',' + Math.floor(p.c[2] / 20); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(p); }
  // все стёкла — один вызов: данные лежат в картинках, а номера идут списком. Стёкла просвечивают друг сквозь друга, поэтому пачки каждый кадр ставятся от дальних к ближним
  const m = o.panes.length, rows = Math.max(1, Math.ceil(m / 128)), D = new Float32Array(768 * rows * 4), B = new Uint8Array(128 * rows * 4), data = (a, W, type) => { const t = new THREE.DataTexture(a, W, rows, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t; }, v = new THREE.Vector3(), packs = [...cells.values()].map((L, k) => {
    const box = new THREE.Box3(), ids = new Float32Array(L.length); L.forEach((p, j) => { const i = p.id, a = ((i >> 7) * 768 + (i & 127) * 6) * 4; for (let c = 0; c < 4; c++){ v.set(p.q[c][0], p.q[c][1], -p.q[c][2]); D.set([v.x, v.y, v.z, 0], a + c * 4); box.expandByPoint(v); } for (let c = 0; c < 3; c++) D[a + 16 + c] = Math.trunc((p.light[0][c] + p.light[1][c] + p.light[2][c] + p.light[3][c]) / 4) / 255; D.set([p.kind, p.st, (i * 2654435761 >>> 0) % 4093 / 7, 0], a + 20); ids[j] = i; where[i] = true; }); for (const p of L) home[p.id] = k; return {k, ids, ball: box.getBoundingSphere(new THREE.Sphere()), z: 0}; });
  const tB = data(B, 128, THREE.UnsignedByteType), g = new THREE.InstancedBufferGeometry(), iN = new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, m)), 1); const tD = data(D, 768, THREE.FloatType); mat.uniforms.uGD = {value: tD}; mat.uniforms.uGB = {value: tB}; iN.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', quad); g.setAttribute('iN', iN); g.setIndex(index); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const M = new THREE.Mesh(g, mat); M.matrixAutoUpdate = false; M.frustumCulled = false; M.renderOrder = 1; group.add(M); const list = [];
  /** Перед каждым кадром: какие пачки в кадре и в каком порядке. S — матрица «мир → экран», F — что видит камера. */
  const cull = (S, F) => { list.length = 0; for (const p of packs) if (F.intersectsSphere(p.ball)){ p.z = v.copy(p.ball.center).applyMatrix4(S).z; list.push(p); } list.sort((a, b) => b.z - a.z || a.k - b.k); let k = 0; for (const p of list){ iN.array.set(p.ids, k); k += p.ids.length; } g.instanceCount = k; M.visible = k > 0; if (iN.clearUpdateRanges){ iN.clearUpdateRanges(); iN.addUpdateRange(0, k); } iN.needsUpdate = true; };
  const set = (id, k, x) => { if (!where[id]) return; B[id * 4 + k] = Math.max(0, Math.min(255, Math.round(x * 255))); tB.needsUpdate = true; };
  /** Стекло уехало вместе с машиной (cars.js): p — створка с новыми углами. */
  const move = p => { if (!where[p.id]) return; const a = ((p.id >> 7) * 768 + (p.id & 127) * 6) * 4, S = packs[home[p.id]].ball; for (let c = 0; c < 4; c++){ v.set(p.q[c][0], p.q[c][1], -p.q[c][2]); D[a + c * 4] = v.x; D[a + c * 4 + 1] = v.y; D[a + c * 4 + 2] = v.z; S.radius = Math.max(S.radius, S.center.distanceTo(v)); } tD.needsUpdate = true; };
  return {group, mat, set, cull, move, n: m};
}
