// Прозрачное стекло: там, куда можно войти или заглянуть, — пустые этажи, Зал Совета, кабины машин, челнок. Сквозь него видно всё, что за ним; в нём отражается город; оно пыльное, трескается и бьётся.
// Где какое стекло — arena/glass.bin (arena/kit.py export_glass): четыре угла, свет, вид (0 дом, 1 машина, 2 кабина челнока), состояние (0 цело, 1 разбито, 2 в трещинах).
import * as THREE from 'three';
import {PROBE_GLSL, probeU} from './probes.js';
export {parseGlass} from './panes.js';
const VERT = `
  attribute vec3 c0, c1, c2, c3; attribute vec4 iL, iB, iK; uniform vec2 uSnap;
  varying vec3 vW; varying float vD; varying vec2 vQ; varying vec3 vLt; varying vec3 vX, vY; flat varying vec4 fB, fK; flat varying vec2 fS;
  void main(){
    vec2 q = position.xy; vec3 p = mix(mix(c0, c3, q.x), mix(c1, c2, q.x), q.y); fS = vec2(length(c3 - c0 + c2 - c1), length(c1 - c0 + c2 - c3)) * 0.5; vX = mix(c3 - c0, c2 - c1, q.y); vY = mix(c1 - c0, c2 - c3, q.x);
    vec4 mv = viewMatrix * vec4(p, 1.0); vD = length(mv.xyz); vW = p - cameraPosition; vQ = q; fB = iB; fK = iK; vLt = iL.rgb * 2.0; gl_Position = projectionMatrix * mv; if (uSnap.x > 0.0 && gl_Position.w > 0.0) gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;
  }`;
const FRAG = (FOG, LIVE) => `
  uniform sampler2D uSmog, uGrain; uniform vec3 uFogC, uSun, uSunC; uniform float uDens, uTime, uPx;
  varying vec3 vW; varying float vD; varying vec2 vQ; varying vec3 vLt; varying vec3 vX, vY; flat varying vec4 fB, fK; flat varying vec2 fS;
  ${FOG} ${LIVE} ${PROBE_GLSL}
  float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
  void main(){
    float kind = fK.x, st = fK.y, sd = fK.z, broke = fB.x; vec3 e = -vW / vD, X = normalize(vX), Y0 = normalize(vY), n = normalize(cross(X, Y0)), Y = cross(n, X); float face = dot(n, e) < 0.0 ? -1.0 : 1.0;
    float fp = vD * uPx / max(0.25, abs(dot(e, n))), pre = st > 0.5 && st < 1.5 ? 1.0 : 0.0, webbed = st > 1.5 ? 1.0 : 0.0; vec2 S = fS;
    // дыра с зубцами по раме — от места удара; у целого в трещинах — паутина без дыры
    vec2 a = (vQ - (broke > 0.0 ? fB.yz : vec2(0.28 + 0.44 * h1(sd), 0.32 + 0.36 * h1(sd + 1.0)))) * S; float rim = 0.0, crack = 0.0, milk = 0.0;
    if (broke > 0.0 || pre > 0.5 || webbed > 0.5){
      float am = max(broke, pre) * (kind > 0.5 ? 1.18 : 1.0), an = atan(a.y, a.x) / 6.2831853 + 0.5, N = kind > 0.5 ? 23.0 : 17.0, t6 = an * 6.2831853, k = mod(an * N + webbed * (0.42 * sin(t6 * 3.0 + sd) + 0.36 * sin(t6 * 7.0 + sd * 2.0) + 0.045 * sin(length(a) * 11.0 + sd * 3.0 + t6 * 5.0)), N), i = floor(k), f = k - i; vec4 g = vec4(h1(i + sd), h1(mod(i + 1.0, N) + sd), h1(i + sd + 50.0), h1(mod(i + 1.0, N) + sd + 50.0)); float md = 0.25 + 0.5 * g.z, R0 = 0.62 * min(S.x, S.y) + 0.38 * max(S.x, S.y), r = length(a);
      float r1 = R0 * (0.62 + 0.55 * g.x), r2 = R0 * (0.62 + 0.55 * g.y), rm = R0 * (0.20 + 0.42 * g.z), R = (f < md ? mix(r1, rm, f / md) : mix(rm, r2, (f - md) / (1.0 - md))) * am; float px = (r - R) / max(fwidth(r - R), 1e-5); if (max(broke, pre) > 0.0 && r < R) discard;
      float w = min(f, 1.0 - f) * 6.2831853 / N * r; rim = smoothstep(max(1.7, 0.010 / fp), 0.0, px) * max(broke, pre); crack = smoothstep(0.004 + fp * 1.1, 0.0, w) * 0.65;
      if (webbed > 0.5 && broke <= 0.0){ float rr = r / R0, q1 = sqrt(rr) * 5.0 + (h1(i + sd) - 0.5) * 1.3 + (f - 0.5) * (h1(i + sd + 9.0) - 0.5) * 1.6, ring = abs(fract(q1) - 0.5) * R0 * 0.30, keep = step(0.42, h1(floor(q1) * 7.0 + i * 3.0 + sd)), lng = step(rr, 0.25 + 1.1 * h1(i + sd + 17.0) * h1(i + sd + 23.0)); crack = (crack * (0.30 + 0.70 * lng) * smoothstep(0.0, 0.25, 0.22 + 1.5 * h1(i + sd + 31.0) * h1(i + sd + 37.0) - rr) + smoothstep(0.004 + fp, 0.0, ring) * 0.55 * keep * lng) * smoothstep(1.35, 0.10, rr); milk = smoothstep(0.13, 0.0, rr) * 0.5; }
    }
    vec3 N2 = n * face; float bul = kind > 1.5 ? 0.30 : kind > 0.5 ? 0.46 : 0.0;      // гнутое стекло машин и кабины: отражение едет по кривизне
    vec3 wob = vec3(h1(sd + 60.0) - 0.5, h1(sd + 61.0) - 0.5, h1(sd + 62.0) - 0.5) * 0.030; vec3 p = vW + cameraPosition; vec2 gq = vQ * S; vec4 sm = texture2D(uSmog, gq * 0.21 + sd * 0.13), gr = texture2D(uGrain, gq * vec2(1.3, 0.35) + sd); wob += (sm.rgb - 0.5) * 0.022;
    vec3 gn = normalize(N2 + (X * (vQ.x - 0.5) + Y * (vQ.y - 0.5) * 0.8) * bul * 2.0 * face + wob), r = reflect(-e, gn); float nv = clamp(dot(gn, e), 0.0, 1.0), F = 0.075 + 0.925 * pow(1.0 - nv, 5.0), lum = max(vLt.r, max(vLt.g, vLt.b)), occ = 0.25 + 0.75 * smoothstep(0.05, 0.35, lum);
    vec3 rf = city(r, 0.02); rf = rf * rf * 1.5 + rf * 0.12; float gs = max(dot(r, uSun), 0.0); vec3 glint = (vec3(3.4, 1.9, 0.85) * pow(gs, 900.0) + vec3(0.9, 0.42, 0.14) * pow(gs, 40.0) * 0.45) * smoothstep(0.30, 0.65, lum);
    float edge = min(min(vQ.x, 1.0 - vQ.x) * S.x, min(vQ.y, 1.0 - vQ.y) * S.y), low = smoothstep(0.55, 0.0, vQ.y), dirt = clamp(smoothstep(0.22, 0.0, edge) * 0.26 + smoothstep(0.42, 0.85, sm.r) * 0.30 + smoothstep(0.55, 0.9, gr.r) * 0.13 + low * 0.10 * sm.g, 0.0, 0.55);
    float base = kind > 1.5 ? 0.20 : kind > 0.5 ? 0.17 : 0.09, al = clamp(1.0 - (1.0 - base) * (1.0 - dirt * 0.72) * (1.0 - F * 0.75), 0.0, 0.97);      // сколько закрывает собой
    vec3 col = vec3(0.020, 0.034, 0.034) * base + vec3(0.33, 0.30, 0.265) * (vLt * 0.9 + 0.04) * dirt * 0.62 + (rf * F * 2.7 + glint * (0.25 + F)) * occ * (1.0 - dirt * 0.6);
    float ln = clamp(rim + crack, 0.0, 1.0) * smoothstep(0.055, 0.010, fp) + milk * 0.35; col += (rim * vec3(0.52, 0.66, 0.64) + (crack + milk * 0.5) * vec3(0.55, 0.66, 0.68)) * (0.28 + lum * 0.65 + rf * 1.1) * smoothstep(0.055, 0.010, fp); al = clamp(al + ln * 0.5, 0.0, 0.98);
    col += live(vW, N2) * (0.03 + dirt * 0.14); col = throughAir(col / al, vW, vD) * al; gl_FragColor = vec4(col, al);
  }`;
/** o: {FOG, LIVE, uniforms, panes}. Возвращает {group, mat, set(id, slot, v)}: slot 0 — разбито 0…1, 1 и 2 — куда попали. */
export function makeClear(scene, o){
  const mat = new THREE.ShaderMaterial({vertexShader: VERT, fragmentShader: FRAG(o.FOG, o.LIVE), uniforms: {...o.uniforms, ...probeU, uPx: {value: 0.001}}, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor});
  const quad = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3), index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1), group = new THREE.Group(), where = [], cells = new Map(); group.name = 'clear'; scene.add(group);
  for (const p of o.panes){ const k = Math.floor(p.c[0] / 20) + ',' + Math.floor(p.c[1] / 24) + ',' + Math.floor(p.c[2] / 20); let l = cells.get(k); if (!l) cells.set(k, l = []); l.push(p); }
  for (const L of cells.values()){
    const g = new THREE.InstancedBufferGeometry(), m = L.length, A = (k, C, norm) => new THREE.InstancedBufferAttribute(new C(m * k), k, norm), C = [0, 1, 2, 3].map(() => A(3, Float32Array)), iL = A(4, Uint8Array, true), iB = A(4, Uint8Array, true), iK = A(4, Float32Array), box = new THREE.Box3(), v = new THREE.Vector3(); iB.setUsage(THREE.DynamicDrawUsage);
    L.forEach((p, j) => { for (let k = 0; k < 4; k++){ C[k].setXYZ(j, p.q[k][0], p.q[k][1], -p.q[k][2]); box.expandByPoint(v.set(p.q[k][0], p.q[k][1], -p.q[k][2])); } for (let k = 0; k < 3; k++) iL.array[j * 4 + k] = (p.light[0][k] + p.light[1][k] + p.light[2][k] + p.light[3][k]) / 4; iK.setXYZW(j, p.kind, p.st, (p.id * 2654435761 >>> 0) % 4093 / 7, 0); where[p.id] = [iB, j]; });
    g.setAttribute('position', quad); g.setIndex(index); C.forEach((c, k) => g.setAttribute('c' + k, c)); g.setAttribute('iL', iL); g.setAttribute('iB', iB); g.setAttribute('iK', iK); g.instanceCount = m; g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    const M = new THREE.Mesh(g, mat); M.matrixAutoUpdate = false; M.renderOrder = 1; group.add(M);
  }
  const set = (id, k, v) => { const w = where[id]; if (!w) return; const [a, j] = w; a.array[j * 4 + k] = Math.max(0, Math.min(255, Math.round(v * 255))); a.addUpdateRange ? a.addUpdateRange(j * 4, 4) : 0; a.needsUpdate = true; };
  return {group, mat, set, meshes: cells.size, n: o.panes.length};
}
