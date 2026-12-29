// Мясо головы Пастыря под скорлупой: пучки мышц с бороздами и жилами, мокрый блеск. Рисунок — models/head-flesh.webp (собирает /home/claude/hive/head/flesh.py): верх — цвет, низ — высота и блеск.
// Один на бой (enemy-view.js) и на бестиарий (actors/hive.js). Тот же расчёт — в Unity, Resources/ImagoHeadFlesh.shader. Меняешь здесь — поменяй и там.
import * as THREE from 'three';

let tex = null;
export function headTex(){ if (!tex){ tex = new THREE.TextureLoader().load('models/head-flesh.webp'); tex.colorSpace = THREE.NoColorSpace; tex.flipY = false; tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping; tex.anisotropy = 4; } return tex; }

/** Гладкие нормали помятого шара: у сетки в normal лежит направление из середины, а не наклон поверхности. */
export function headNormals(geo, rad){
  const d = geo.getAttribute('normal'), n = d.count, key = new Array(n), S = new Map(), p = i => { const r = rad.getX(i); return [d.getX(i) * r, d.getY(i) * r, d.getZ(i) * r]; };
  for (let i = 0; i < n; i++) key[i] = Math.round(d.getX(i) * 4e3) + '_' + Math.round(d.getY(i) * 4e3) + '_' + Math.round(d.getZ(i) * 4e3);
  for (let i = 0; i < n; i += 3){ const a = p(i), b = p(i + 1), c = p(i + 2), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], s = q[0] * a[0] + q[1] * a[1] + q[2] * a[2] < 0 ? -1 : 1; for (let k = 0; k < 3; k++){ const o = S.get(key[i + k]) || [0, 0, 0]; o[0] += q[0] * s; o[1] += q[1] * s; o[2] += q[2] * s; S.set(key[i + k], o); } }
  const N = new Float32Array(n * 3); for (let i = 0; i < n; i++){ const o = S.get(key[i]), l = Math.hypot(...o) || 1; N[i * 3] = o[0] / l; N[i * 3 + 1] = o[1] / l; N[i * 3 + 2] = o[2] / l; } geo.setAttribute('nrm', new THREE.BufferAttribute(N, 3));
}

/** Вершины: шар дышит, в проломах вспухает (uOpen), без скорлупы раздут целиком (uAll). */
export const HEAD_VERT = `attribute float rad; attribute vec3 nrm; uniform float uTime, uAll, uIn; uniform vec3 uOpen, uC, uD0, uD1, uD2; varying float vPulse; varying vec2 vUv; varying vec3 vW, vN, vT, vB; varying float vS;
  void main(){ vec3 d = normalize(normal); float ex = clamp(uOpen.x * smoothstep(0.80, 0.97, dot(d, uD0)) + uOpen.y * smoothstep(0.80, 0.97, dot(d, uD1)) + uOpen.z * smoothstep(0.80, 0.97, dot(d, uD2)), 0.0, 1.0), e = max(ex, uAll);
    float w1 = sin(uTime * 5.0 + dot(d, vec3(3.1, 2.3, 1.7)) * 2.5), w2 = sin(uTime * 2.3 + dot(d, vec3(-1.3, 2.9, 0.7)) * 3.0), pulse = (0.6 * w1 + 0.4 * w2) * (0.008 + 0.03 * e), f = mix(uIn + (0.975 - uIn) * ex, 1.02, uAll) + pulse;
    vec4 w = modelMatrix * vec4(uC + d * rad * f, 1.0); mat3 M = mat3(modelMatrix); vS = max(sqrt(1.0 - d.y * d.y), 0.08); vN = M * nrm; vT = M * (vec3(d.z, 0.0, -d.x) / vS); vB = M * ((d * d.y - vec3(0.0, 1.0, 0.0)) / vS); vPulse = 0.5 + 0.5 * w1; vUv = vec2(uv.x, uv.y * 2.0); vW = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** Цвет мяса: наклон от рисунка высоты, тень в бороздах, свет, мокрый блеск. LIGHT(n) — свет места, SUN и SUNC — солнце. */
export const HEAD_GLSL = `varying float vPulse; varying vec2 vUv; varying vec3 vW, vN, vT, vB; varying float vS; uniform sampler2D map;
  float hh(vec2 p){ return texture2D(map, vec2(p.x, 0.5 + clamp(p.y, 0.003, 0.997) * 0.5)).r; }
  vec3 headFlesh(vec3 sun, vec3 sunC, vec3 lo, vec3 hi, vec3 add){
    vec2 e = vec2(1.0 / 1024.0, 1.0 / 512.0), hg = texture2D(map, vec2(vUv.x, 0.5 + clamp(vUv.y, 0.003, 0.997) * 0.5)).rg; vec3 a = texture2D(map, vec2(vUv.x, clamp(vUv.y, 0.003, 0.997) * 0.5)).rgb;
    float gx = (hh(vUv + vec2(e.x, 0.0)) - hh(vUv - vec2(e.x, 0.0))) * 3.0 / vS, gy = (hh(vUv + vec2(0.0, e.y)) - hh(vUv - vec2(0.0, e.y))) * 3.0; vec3 n = normalize(normalize(vN) - normalize(vT) * gx - normalize(vB) * gy), v = normalize(vW), r = reflect(v, n);
    float cav = mix(0.50, 1.0, smoothstep(0.10, 0.62, hg.r)), nv = clamp(-dot(n, v), 0.0, 1.0), fr = 0.055 + 0.62 * (1.0 - nv) * (1.0 - nv) * (1.0 - nv) * (1.0 - nv); vec3 L = mix(lo, hi, n.y * 0.5 + 0.5) + sunC * (1.25 * max(dot(n, sun), 0.0)) + add * 0.6;
    vec3 c = a * L * cav * (0.92 + 0.20 * vPulse) * 1.10; c += vec3(0.085, 0.008, 0.007) * ((1.0 - nv) * (1.0 - nv) * cav);      // край просвечивает красным
    float g = hg.g, sp = max(dot(r, sun), 0.0); sp *= sp; sp *= sp; sp *= sp; sp *= sp; sp *= sp;                                      // мокрое: небо и солнце в бликах
    return c + (mix(lo, hi * 1.15, smoothstep(-0.15, 0.55, r.y)) * fr + sunC * sp * 0.9 + add * 0.12) * (g * cav); }`;
