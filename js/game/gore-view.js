// Картинка крови, пятен, дыма и кусков. Записи делает gore.js, а летит и растекается всё в шейдере по времени — поэтому крови может быть очень много.
// Здесь же камни Агнцев, стена мага и общий слой энергии (игровые координаты, z переворачивает шейдер).
import * as THREE from 'three';
import * as E from '../fx/energy.js';
import {makeEnergy, makeSoft, noiseTex, SOFT} from '../fx/layer.js';
import {add, sub, dot, len, norm, WALL} from './combat.js';
import {imgTex} from './enemy-view.js';
import {LIVE_GLSL} from '../map/glow.js';
import {SHADOW_GLSL, DEPTH_FRAG} from '../map/sunshade.js';
import {slabGeo, marbleTex, slabFrag, SLAB_VERT, STONE} from '../map/marble.js';
import {fetchBuffer} from '../shared.js';
import {inflate} from '../map/arena-load.js';
import {parseOrgans, makeOrgans} from './organ-view.js';
const PAL = E.PAL, UP = [0, 1, 0];
const FOG = `uniform vec3 uFogC; uniform float uDens; vec3 haze(vec3 c, float d){ d *= uDens; return mix(uFogC, c, exp(-d * d)); }`;
const NOISE = `float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }`;

const QUAD = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), QI = [0, 1, 2, 0, 2, 3];
function ringMesh(ring, attrs, vs, fs, uniforms, order, extra = {}){      // кольцевой буфер → квадраты
  const ib = new THREE.InstancedInterleavedBuffer(ring.data, ring.st); ib.setUsage(THREE.DynamicDrawUsage); const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(QUAD, 3)); g.setIndex(QI); attrs.forEach((n, i) => g.setAttribute(n, new THREE.InterleavedBufferAttribute(ib, 4, i * 4))); g.instanceCount = 0;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, ...extra})); m.frustumCulled = false; m.renderOrder = order;
  m.sync = () => { g.instanceCount = ring.used; m.visible = ring.used > 0; if (ring.hi >= ring.lo){ if (ib.addUpdateRange){ if (ib.updateRanges.length > 6){ ib.clearUpdateRanges(); ring.lo = 0; ring.hi = ring.used - 1; } ib.addUpdateRange(ring.lo * ring.st, (ring.hi - ring.lo + 1) * ring.st); }      /* отправленное three.js стирает сам; кадр посчитан, но не нарисован — прошлая запись ждёт */ ib.needsUpdate = true; ring.lo = 1e9; ring.hi = -1; } }; return m;
}

// ---- гранёные куски: мясо, мрамор, кость. Форму каждому мнёт шейдер по зерну, грани считает по экрану
function lump(n){ let t = E.ICO0; if (n > 1){ const o = []; for (let i = 0; i < t.length; i += 9){ const a = t.slice(i, i + 3), b = t.slice(i + 3, i + 6), c = t.slice(i + 6, i + 9), h = (p, q) => p.map((x, k) => (x + q[k]) / 2), x = h(a, b), y = h(b, c), z = h(c, a); o.push(...a, ...x, ...z, ...x, ...b, ...y, ...z, ...y, ...c, ...x, ...y, ...z); } t = o; } const p = Float32Array.from(t); for (let i = 0; i < p.length; i += 3){ const l = Math.hypot(p[i], p[i + 1], p[i + 2]) || 1; p[i] /= l; p[i + 1] /= l; p[i + 2] /= l; } return p; }
const CHUNK_V = kind => `attribute vec4 aP; attribute vec4 aQ; attribute vec4 aS; varying vec3 vW; varying vec3 vO; varying vec4 vS;
  ${NOISE} vec3 rot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
  void main(){ vec3 p = position; float s = aS.x;
    ${kind === 2 ? 'float e = smoothstep(0.55, 0.95, abs(p.y)); p = vec3(p.x * (0.16 + 0.16 * e), p.y * 1.25, p.z * (0.16 + 0.12 * e)); p.x += 0.06 * sin(p.y * 2.0 + s);' :
    `float k = ${kind ? '0.62' : '0.45'}; p *= 1.0 - k * 0.5 + k * vec3(gh(floor(p.xy * 2.2 + 9.0) + s), gh(floor(p.yz * 2.2 + 9.0) + s * 1.3), gh(floor(p.zx * 2.2 + 9.0) + s * 1.7)); p *= vec3(1.0, 0.55 + 0.5 * gh(vec2(s, 3.0)), 0.6 + 0.5 * gh(vec2(s, 7.0)));${kind ? ' if (aS.y > 1.5) p *= vec3(1.35, 1.10, 0.42);' : ''}`}
    vO = p; vS = aS; p = rot(aQ, p * aP.w) + aP.xyz; p.z = -p.z; vW = p - cameraPosition; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
const CHUNK_F = kind => `uniform vec3 uSun; uniform vec3 uSunC; uniform sampler2D uTex; varying vec3 vW; varying vec3 vO; varying vec4 vS; ${FOG} ${NOISE} ${LIVE_GLSL} ${kind === 1 ? 'uniform sampler2D uStone; ' + STONE : ''}
  void main(){ vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(n, vW) > 0.0) n = -n; vec3 lit = live(vW, n) + mix(vec3(0.30, 0.25, 0.23), vec3(0.50, 0.53, 0.62), n.y * 0.5 + 0.5) + uSunC * 1.05 * max(dot(n, uSun), 0.0); float g = gn(vO.xy * 5.0 + vS.x) * 0.6 + gn(vO.zy * 11.0 + vS.x) * 0.4; vec3 c;
    ${kind === 0 ? `c = mix(vec3(0.34, 0.022, 0.018), vec3(0.62, 0.09, 0.065), g); float fb = gn(vec2(dot(vO, vec3(2.1, 1.3, 0.7)) * 9.0 + vS.x, dot(vO, vec3(-0.6, 0.9, 1.8)) * 2.2)); c *= 0.72 + 0.5 * fb; c = mix(c, vec3(0.66, 0.36, 0.27), smoothstep(0.80, 0.90, gn(vO.xz * 6.0 + vS.x * 2.3)) * 0.65); vec3 h = normalize(uSun - normalize(vW)); c = c * lit + (pow(max(dot(n, h), 0.0), 18.0) * 0.55 + pow(max(dot(n, normalize(vec3(0.0, 1.0, 0.0) - normalize(vW))), 0.0), 12.0) * 0.16) * vec3(1.0, 0.85, 0.8);` :
    kind === 1 ? `if (vS.y > 1.5){ vec3 h = normalize(uSun - normalize(vW)); c = mbl(texture2D(uStone, (vO.xy + vO.z * 0.5) * 0.40 * vS.z + fract(vS.x * 0.37)).r) * lit * 0.86 + uSunC * pow(max(dot(n, h), 0.0), 60.0) * 0.8; }      // осколок стены мага: тот же мрамор, без крови
    else { vec3 m = texture2D(uTex, vO.xy * 0.32 + vO.z * 0.21 + fract(vS.x * 0.37)).rgb; c = m * lit * 1.05; float b = smoothstep(0.50, 0.62, gn(vO.xy * 2.1 + vS.x * 3.0)) * vS.y; c = mix(c, vec3(0.36, 0.02, 0.016) * lit, b * 0.92); }` :
    `c = mix(vec3(0.86, 0.80, 0.68), vec3(0.45, 0.03, 0.02), smoothstep(0.42, 0.66, g)) * lit;`}
    gl_FragColor = vec4(haze(c, length(vW)), 1.0); }`;
function chunks(kind, max, U, uTex, more = {}){
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(lump(kind === 1 ? 1 : 2), 3)); const A = ['aP', 'aQ', 'aS'].map(n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); g.instanceCount = 0;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: {...U, uTex, ...more}, vertexShader: CHUNK_V(kind), fragmentShader: CHUNK_F(kind), side: THREE.DoubleSide})); m.frustumCulled = false; let n = 0;
  return {mesh: m, begin(){ n = 0; }, put(p, size, q, seed, bloody = 1){ if (n >= max) return; const o = n++ * 4; A[0].array.set([p[0], p[1], p[2], size], o); A[1].array.set(q, o); A[2].array.set([seed, bloody, size, 0], o); }, end(){ g.instanceCount = n; m.visible = n > 0; if (n) for (const a of A) a.needsUpdate = true; }};
}
export const quatAxis = (ax, a) => { const s = Math.sin(a / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(a / 2)]; };
export const quatMul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];

export async function makeGoreView(scene, U, G, fistBuf, sunMap = null){
  const uT = {value: 0}, UU = {...U, uT}, group = new THREE.Group(); group.name = 'gore'; scene.add(group);
  const soft = makeSoft(), fx = {scene: new THREE.Scene(), bends: new THREE.Scene(), soft, warp: () => B.nb > 0};
  // эффекты и клубы — отдельные сцены: их рисует glow.js поверх кадра, зная его глубину
  const B = new E.Batch(G.coarse ? 48000 : 90000, G.coarse ? 60 : 120), EN = makeEnergy(B, uT, soft, U.uSun.value, U.uSunC.value); fx.scene.add(EN.mesh); fx.bends.add(EN.warp);
  // ---- капли: штрих вдоль полёта
  const drops = ringMesh(G.gore.drops, ['a', 'b', 'c'], `attribute vec4 a, b, c; uniform float uT; varying vec2 vP; varying float vD; varying float vK;
    void main(){ float t = uT - a.w; vP = position.xy; vK = c.z; if (t < 0.0 || uT > b.w || c.x <= 0.0){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
      vec3 p = a.xyz + b.xyz * t - vec3(0.0, c.w * 0.5 * t * t, 0.0), v = b.xyz - vec3(0.0, c.w * t, 0.0); p.z = -p.z; v.z = -v.z; vec3 e = p - cameraPosition; float l = length(e), s = c.x * (1.0 + l * 0.018); vec3 d = normalize(v), x = normalize(cross(d, e));
      float st = 1.0 + min(length(v) * 0.24, 4.2); p += x * position.x * s * 0.62 + d * (position.y - 0.4) * s * st; vD = l; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    `varying vec2 vP; varying float vD; varying float vK; ${FOG} void main(){ float w = vP.y > 0.55 ? sqrt(max(0.0, 1.0 - pow((vP.y - 0.55) / 0.45, 2.0))) : pow(max(0.0, (vP.y + 1.0) / 1.55), 0.8); float m = smoothstep(w, w - 0.35, abs(vP.x)); if (m < 0.03) discard; vec3 c = vK > 0.5 ? vec3(0.8, 0.77, 0.72) : mix(vec3(0.50, 0.018, 0.014), vec3(0.24, 0.006, 0.006), smoothstep(0.1, 0.9, abs(vP.x))); c += vec3(0.75, 0.55, 0.5) * smoothstep(0.32, 0.05, length(vP - vec2(-0.15, 0.45))) * 0.55; gl_FragColor = vec4(haze(c, vD) * m, m); }`, UU, 3);
  // ---- пятна: растекаются, на стенах текут вниз, сохнут и под конец впитываются от краёв к середине. Рисунок — готовая картинка (models/blood.webp, собирает /home/claude/gore/atlas.py): считать его в каждой точке каждого слоя было дороже всего кадра
  const bt = await imgTex('models/blood.webp'); bt.colorSpace = THREE.NoColorSpace; bt.wrapS = bt.wrapT = THREE.ClampToEdgeWrapping; bt.magFilter = THREE.LinearFilter; bt.minFilter = THREE.LinearMipmapLinearFilter; bt.generateMipmaps = true; bt.anisotropy = 4; bt.needsUpdate = true; const uKeep = {value: 30};
  const marks = ringMesh(G.gore.marks, ['a', 'b', 'c'], `attribute vec4 a, b, c; uniform float uT; uniform float uKeep; varying vec2 vP; varying vec4 vC; varying float vD; varying float vT; varying vec2 vDn; varying vec2 vUV; flat varying vec2 vWall;
    void main(){ float t = uT - a.w, life = uKeep * (0.92 + 0.16 * fract(c.x * 7.31)); vC = c; vT = t; if (t < 0.0 || b.w <= 0.0 || t > life){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } vec3 n = b.xyz, u = abs(n.y) > 0.7 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), x = normalize(cross(u, n)), y = cross(n, x); float an = c.z, cs = cos(an), sn = sin(an);
      vec3 X = x * cs + y * sn, Y = y * cs - x * sn; float s = b.w * (0.45 + 0.55 * smoothstep(0.0, 0.16, t)), st = c.w > 1.5 ? 1.0 : c.y; vP = position.xy * 1.30; vec3 p = a.xyz + (X * vP.x * st + Y * vP.y) * s; vWall = vec2(c.w < 0.5 && abs(n.y) < 0.6 ? 1.0 : 0.0, smoothstep(life - min(5.0, uKeep * 0.3), life, t)); vDn = vec2(-X.y / st, -Y.y);
      float k = fract(c.x * 0.7313), id = b.w > 0.42 ? floor(k * 24.0) : b.w > 0.13 ? 24.0 + floor(k * 24.0) : 48.0 + floor(k * 16.0); vec2 q = vec2(fract(c.x * 3.17) > 0.5 ? -position.x : position.x, position.y) * 0.4921875 + 0.5; vUV = (vec2(mod(id, 8.0), floor(id / 8.0)) + q) / 8.0;
      p.z = -p.z; vD = length(p - cameraPosition); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); gl_Position.z -= 0.00035 * gl_Position.w; }`,
    `uniform sampler2D uBl; varying vec2 vP; varying vec4 vC; varying float vD; varying float vT; varying vec2 vDn; varying vec2 vUV; flat varying vec2 vWall; ${FOG} ${NOISE}
    void main(){ float sd = vC.x * 7.0; vec3 c, B = texture2D(uBl, vUV).rgb; float m;
      if (vC.w > 1.5){                                          // разрез от диска
        float w = 0.10 * sqrt(max(0.0, 1.0 - vP.x * vP.x)), d = abs(vP.y + 0.05 * sin(vP.x * 9.0 + sd)); m = smoothstep(w, w * 0.4, d) * step(abs(vP.x), 1.0); float hot = exp(-vT * 1.6); c = mix(vec3(0.03), vec3(1.0, 0.45, 0.12), hot); m *= 0.9 * (1.0 - vWall.y); }
      else if (vC.w > 0.5){ float r = length(vP); m = smoothstep(1.0, 0.15, r + (gn(vP * 3.0 + sd) - 0.5) * 0.6) * 0.72 * (1.0 - vWall.y); c = vec3(0.025, 0.02, 0.02) + vec3(0.9, 0.30, 0.06) * exp(-vT * 3.0) * smoothstep(0.6, 0.0, r); }
      else {
        float f = B.r - vWall.y * 0.52, w = clamp(fwidth(f) * 0.8, 0.035, 0.30), d = (f - 0.5) * 0.4; m = smoothstep(0.5 - w * 0.5, 0.5 + w, f);
        if (vWall.x > 0.5){ vec2 dn = normalize(vDn + 1e-5); float al = dot(vP, dn), ac = dot(vP, vec2(-dn.y, dn.x)), k = gh(vec2(floor(ac * 9.0), sd)), L = (0.3 + 1.0 * k) * (1.0 - exp(-vT * (0.25 + 0.9 * k))), v = abs(fract(ac * 9.0) - 0.5); if (k > 0.45 && abs(ac) < 0.52) m = max(m, smoothstep(0.34, 0.20, v + 0.18 * smoothstep(L - 0.25, L, al)) * step(0.0, al) * smoothstep(L + 0.30, L + 0.22, al) * smoothstep(1.30, 1.15, al) * (1.0 - vWall.y)); }
        if (m < 0.02) discard; float dry = 1.0 - exp(-vT * 0.05), th = smoothstep(0.0, 0.05, d) * (0.6 + 0.4 * B.g), lip = smoothstep(0.0, 0.03, d) * (1.0 - smoothstep(0.03, 0.09, d));
        c = mix(mix(vec3(0.27, 0.007, 0.006), vec3(0.15, 0.004, 0.004), smoothstep(0.3, 0.75, B.g)), vec3(0.075, 0.008, 0.007), dry); c *= 0.82 + 0.35 * th - 0.25 * lip; c += vec3(0.50, 0.30, 0.25) * B.b * (1.0 - 0.9 * dry) * 0.42 * m; m *= 0.94; }
      if (m < 0.02) discard; gl_FragColor = vec4(haze(c, vD) * m, m); }`, {...UU, uBl: {value: bt}, uKeep}, 1, {polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4});
  // ---- клубы
  const puffs = ringMesh(G.gore.puffs, ['a', 'b', 'c', 'd'], `attribute vec4 a, b, c, d; uniform float uT; varying vec2 vP; varying vec4 vC; varying float vK; varying float vS; varying float vD; varying float vR;
    void main(){ float t = uT - a.w, k = t / max(b.w, 0.001); vP = position.xy; vC = c; vK = k; vS = d.z; if (t < 0.0 || k > 1.0){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } vec3 p = a.xyz + b.xyz * t * (1.0 - 0.4 * k); p.z = -p.z; float s = mix(d.x, d.y, 1.0 - pow(1.0 - k, 2.0)) * 0.5, an = d.z + t * 0.4; vec4 v = viewMatrix * vec4(p, 1.0); vec2 q = vec2(position.x * cos(an) - position.y * sin(an), position.x * sin(an) + position.y * cos(an)); v.xy += q * s; vD = -v.z; vR = min(s, 1.2); gl_Position = projectionMatrix * v; }`,
    `uniform sampler2D uN; uniform vec3 uS; uniform vec3 uSunC; varying vec2 vP; varying vec4 vC; varying float vK; varying float vS; varying float vD; varying float vR; ${FOG} ${SOFT} float ef(vec2 p){ return texture2D(uN, p / 16.0).r; }
      void main(){ float r = length(vP), k = vK * 0.85; if (r > 1.0) discard; vec2 o = vec2(vS * 0.37, vS * 0.71 - vK * 0.35), w = vec2(ef(vP * 0.8 + o), ef(vP * 0.8 - o + 3.7)) - 0.5, p = vP * 1.15 + o + w * 0.55; float n = ef(p) * 0.66 + ef(p * 2.7 + 4.0) * 0.34, n2 = ef(p + uS.xy * 0.34) * 0.66 + ef(p * 2.7 + 4.0 + uS.xy * 0.45) * 0.34;
        float lo = ef(vP * 0.38 + o * 1.9 + 7.0) - 0.5, rr = r * (1.0 + lo * 1.5), den = (1.0 - rr * rr) * 1.15 + (n - 0.5) * 1.7 - 0.10 - k * 1.08, s = clamp((behind() + vR * 0.45) / (vR * 0.60 + 0.01), 0.0, 1.0), m = smoothstep(0.0, 0.70, den) * smoothstep(1.0, 0.65, r) * vC.a * smoothstep(0.25, 1.2, vD) * s; if (m < 0.006) discard;
        float z = sqrt(1.0 - r * r), dif = clamp((n - n2) * 1.9 + dot(vec3(vP * 0.9, z * 0.7), uS) * 0.55 + 0.38, 0.0, 1.2), thin = (1.0 - smoothstep(0.1, 0.9, den)) * max(-uS.z, 0.0); vec3 c = vC.rgb * (vec3(0.66, 0.68, 0.76) + uSunC * (dif * 0.75 + thin * 0.6)); gl_FragColor = vec4(haze(c, vD) * m, m); }`, {...UU, ...soft, uN: {value: noiseTex()}, uS: EN.mesh.material.uniforms.uS}, 4);
  fx.scene.add(puffs);
  const marble = await imgTex('models/mage-wall.jpg'); marble.wrapS = marble.wrapT = THREE.RepeatWrapping; marble.magFilter = THREE.LinearFilter; marble.needsUpdate = true; const uTex = {value: marble}, meat = chunks(0, 200, U, uTex), uStone = {value: marbleTex()}, stone = chunks(1, 260, U, uTex, {uStone}), bone = chunks(2, 60, U, uTex); const organs = makeOrgans(parseOrgans(await inflate(await fetchBuffer('models/organs.bin'))), U, uTex, 90, sunMap); group.add(marks, drops, meat.mesh, stone.mesh, bone.mesh, organs.group);

  // ---- стена мага: полированная плита мрамора со сколами; бросает тень
  const wg = slabGeo(await fetchBuffer('models/mage-wall.bin')), V3 = (x, y, z) => ({value: new THREE.Vector3(x, y, z)}), wu = {...U, uStone, uSkyC: V3(0.42, 0.43, 0.50), uGndC: V3(0.17, 0.145, 0.135), uHorC: V3(0.62, 0.44, 0.33), uAmbK: {value: 1}}, wf = slabFrag(`${FOG} ${LIVE_GLSL} ${sunMap ? SHADOW_GLSL : ''}`, sunMap ? 'sunShade(vW)' : '1.0', 'live(vW, n)', 'haze(c, far)');
  const wd = sunMap ? new THREE.ShaderMaterial({uniforms: {uShY: sunMap.uShY}, vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }', fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide}) : null;
  const walls = Array.from({length: 6}, () => { const m = new THREE.Mesh(wg, new THREE.ShaderMaterial({uniforms: {...wu, uBase: {value: 0}}, vertexShader: SLAB_VERT, fragmentShader: wf})); m.visible = false; m.frustumCulled = false; group.add(m); if (wd){ m.userData.sh = new THREE.Mesh(wg, wd); m.userData.sh.frustumCulled = false; m.userData.sh.visible = false; sunMap.live.add(m.userData.sh); } return m; });

  // ---- лечилки: синий стеклянный шарик, внутри светящийся плюс
  const og = new THREE.InstancedBufferGeometry(); og.setAttribute('position', new THREE.BufferAttribute(QUAD, 3)); og.setIndex(QI); const oa = new THREE.InstancedBufferAttribute(new Float32Array(64 * 4), 4); oa.setUsage(THREE.DynamicDrawUsage); og.setAttribute('a', oa); og.instanceCount = 0;
  const om = new THREE.Mesh(og, new THREE.ShaderMaterial({uniforms: UU, transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, vertexShader: `attribute vec4 a; uniform float uT; varying vec2 vP; varying float vA; varying float vS; void main(){ vP = position.xy; vA = fract(a.w) * 1.02; vS = floor(a.w); vec4 v = viewMatrix * vec4(a.xy, -a.z, 1.0); v.xy += position.xy * 0.25; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `uniform float uT; uniform vec3 uSunC; varying vec2 vP; varying float vA; varying float vS; void main(){ float r = length(vP); if (r > 1.0 || vA < 0.03) discard; float z = sqrt(1.0 - r * r), fr = pow(1.0 - z, 2.2), t = uT * 1.7 + vS; vec3 n = vec3(vP, z); vec3 c = mix(vec3(0.03, 0.17, 0.60), vec3(0.06, 0.34, 0.95), 0.5 + 0.5 * n.y); c += vec3(0.25, 0.65, 1.0) * fr * 1.25;
      vec2 q = vP * (1.0 + 0.10 * sin(t)) + n.xy * 0.10; float s = sin(t * 0.6) * 0.22; q = vec2(q.x * cos(s) - q.y * sin(s), q.x * sin(s) + q.y * cos(s)); vec2 u = abs(q); u = u.x > u.y ? u : u.yx; float d = max(u.x - 0.58, u.y - 0.185), p = smoothstep(0.035, -0.02, d), gl = exp(-max(d, 0.0) * 7.0); c += vec3(0.20, 0.55, 1.0) * gl * 0.55; c = mix(c, vec3(0.94, 0.99, 1.0), p); c += vec3(1.0) * smoothstep(0.24, 0.06, length(vP - vec2(-0.38, 0.46))) * 0.75 + vec3(0.5, 0.7, 1.0) * smoothstep(0.34, 0.20, abs(length(vP - vec2(0.05, -0.02)) - 0.80)) * smoothstep(0.1, -0.7, n.y) * 0.22;
      float e = smoothstep(1.0, 0.93, r) * vA; gl_FragColor = vec4(c * e, e * 0.93); }`})); om.frustumCulled = false; om.renderOrder = 5; group.add(om);
  // ---- слой энергии
  const F = (() => { const P = new Float32Array(fistBuf.slice(0)), n3 = P.length / 3, c = [0, 0, 0]; let r = 0; for (let i = 0; i < P.length; i++) c[i % 3] += P[i] / n3; for (let i = 0; i < P.length; i++) P[i] -= c[i % 3]; for (let i = 0; i < P.length; i += 3) r = Math.max(r, Math.hypot(P[i], P[i + 1], P[i + 2])); return {tris: P, r}; })();
  function drawShot(b, s, T){                                    // снаряды врагов
    const d = norm(s.v), far = len(sub(s.p, b.cam)); s.hist = s.hist || []; s.hist.unshift(s.p.slice()); if (s.hist.length > 12) s.hist.pop();
    if (s.kind === 'arrow') E.arrow(b, add(s.p, d, -1.1), d, 1.35, T, 1, s.seed || 3, true, s.t, PAL.blood, 1, 1.35);
    else if (s.kind === 'orb'){ E.orb(b, s.p, T, 1.05, s.v, s.seed || 1, PAL.psy); b.sprite(s.p, 1.9, E.K.GLOW, 0, 0, 0.8, PAL.psy[1], PAL.psy[1]); }
    else if (s.kind === 'fist'){                                  // кисть мага летит кулаком вперёд
      const k = (s.t < 0.12 ? 1 + 1.6 * (1 - Math.pow(1 - s.t / 0.12, 3)) : 2.6) * 1.05, x = norm(E.cross ? E.cross(UP, d) : [d[2], 0, -d[0]]), y = [d[1] * x[2] - d[2] * x[1], d[2] * x[0] - d[0] * x[2], d[0] * x[1] - d[1] * x[0]];
      E.fist(b, F.tris, q => add(add(add(s.p, x, q[0] * k), d, -q[1] * k), y, q[2] * k), s.p, d, s.t, F.r * k * 0.8, s.hist, PAL.ice, 1); }
    else if (s.kind === 'rock' && far < 60 && s.hist.length > 2) b.ribbon(s.hist, q => s.size * 0.5 * (1 - q), E.K.SMOKE, 0.45, 0.3, 0, [0.5, 0.45, 0.4], [0.32, 0.28, 0.26], 0.35);
  }
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), one = [1, 0, 0], two = [0, 1, 0];
  return {
    group, batch: B, uT, fx, warm: false, show(on){ group.visible = on; }, stone, meat, organs,
    /** extra(b, T) — оружие и всё, что рисует своё свечение. */
    update(cam, dt, extra){
      const T = uT.value = G.gore.time, gore = G.gore, warm = this.warm; uKeep.value = gore.keep; if (warm){ gore.puff([0, -99, 0], 0.01, 0.01, [0, 0, 0], 0.01, 9); gore.mark([0, -99, 0], UP, 0.01, 1); gore.drops.put(0, -99, 0, T, 0, 0, 0, T + 9, 0.001, 1, 0, 0); } drops.sync(); marks.sync(); puffs.sync(); meat.begin(); stone.begin(); bone.begin(); organs.begin();
      for (const q of gore.gibs){ if (q.o){ const k = Math.max(0, Math.min(1, (q.end - T) / 1.2)); organs.put(q.o, q.p, q.size * Math.sqrt(k), q.Q, q.seed, q.soft ? 1 : 0.85, q.sq * (0.4 + 0.6 * k)); continue; }      // под конец съёживается и впитывается
        const s = q.size * Math.min(1, (q.end - T) * 2) * (q.kind === 0 ? 0.62 : q.kind === 1 ? 0.62 : 0.8); (q.kind === 0 ? meat : q.kind === 1 ? stone : bone).put(q.p, s, quatAxis(q.ax, q.a), q.shape * 1.7 + q.a0, q.slab ? 2 : 1); }
      if (warm){ const o = [0, -99, 0], q = [0, 0, 0, 1]; for (const c of [meat, stone, bone]) c.put(o, 0, q, 1); for (const n of organs.names) organs.put(n, o, 0, q, 1); }
      for (const s of G.shots) if (s.kind === 'rock'){ const q = quatMul(quatAxis(one, s.t * s.spin[0]), quatAxis(two, s.t * s.spin[1])); stone.put(s.p, s.size * 0.95, q, s.shape * 1.7, 0); }
      for (const e of G.enemies) if (e.held && e.world){ const p = e.fist || e.world(e.K.handR); stone.put(p, e.held.size * 0.95, quatMul(quatAxis(one, e.held.rot[0]), quatAxis(two, e.held.rot[1])), e.held.shape * 1.7, 0); }
      walls.forEach((m, i) => { const w = G.walls[i]; m.visible = !!w; if (w){ const k = w.shake > 0 ? Math.sin(w.t * 90) * 0.03 : 0; m.position.set(w.base[0] + k, w.base[1] + WALL.H * (w.up - 0.5) - 0.02, -w.base[2]); m.rotation.y = Math.PI - w.yaw; m.material.uniforms.uBase.value = w.base[1] - cam.matrixWorld.elements[13]; } else if (warm && !i){ m.visible = true; m.position.set(0, -99, 0); } const s = m.userData.sh; if (s){ s.visible = m.visible && group.visible; s.position.copy(m.position); s.rotation.y = m.rotation.y; } });
      cam.updateMatrixWorld(); cam.matrixWorld.extractBasis(X, Y, Z); const e = cam.matrixWorld.elements; B.begin([e[12], e[13], -e[14]], [X.x, X.y, -X.z], [Y.x, Y.y, -Y.z]);
      if (warm){ B.sprite([0, -99, 0], 0.001, E.K.FIRE, 0, 0, 0, UP, UP); B.bend([0, -99, 0], 0.001, 0, 0, 0.01); }
      G.fx.draw(B); for (const s of G.shots) drawShot(B, s, T); G.orbs.draw(B, T); if (extra) extra(B, T);
      let on = 0; for (const q of G.orbs.list) if (q.at && on < 64){ oa.array.set([q.at[0], q.at[1], q.at[2], Math.floor(q.seed) + Math.min(0.98, q.show * 0.98)], on * 4); on++; } og.instanceCount = on; if (warm && !on){ oa.array.set([0, -99, 0, 0], 0); on = og.instanceCount = 1; } om.visible = on > 0; if (on) oa.needsUpdate = true;
      for (const c of [meat, stone, bone, organs]) c.end(); EN.sync(cam);
    },
  };
}
