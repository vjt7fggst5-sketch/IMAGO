// Битое стекло: трещины и куски. Рисунок трещин — arena/frac-1…3.webp (та же кухня, что у трещин кабины: стенд /home/claude/glass/frac.py), куски — настоящие многоугольники, стороны которых лежат на этих трещинах.
// Две части: slots — стёкла, которые бьют сейчас (каждый кусок может отвалиться, лететь и вращаться — считает видеокарта), и sets — давно разбитые и треснувшие, заготовками. Правила — js/game/shatter.js.
import * as THREE from 'three';
import {PROBE_GLSL, probeU} from './probes.js';
import {setOf, NOM} from '../game/shatter.js';
export const FALL = 15;                                                // ускорение падения кусков, м/с²
const SHADE = (FOG, LIVE) => `
  uniform sampler2D uSmog, uGrain, uPan, uK1, uK2, uK3; uniform vec3 uFogC, uSun, uSunC; uniform float uDens, uTime, uPx;
  varying vec3 vW; varying float vD; varying vec3 vN, vTx, vTy, vLt; varying vec2 vq, vQ, vg; varying float vRim, vFade, vFly; varying vec3 vSx, vSy; flat varying vec4 fA, fB; flat varying vec2 fC; flat varying vec3 fE;      // fA: узор, метров в единице, вид, зерно куска · fB: фронт трещин, зерно окна ×2, вид улицы · fC: ширина, высота · fE: у стороны куска — куда смотрит (в плоскости стекла), сколько до середины куска, со знаком минус — за ней ещё стекло или рама
  ${FOG} ${LIVE} ${PROBE_GLSL}
  float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
  vec3 pano(vec3 r, float k){ vec2 o = clamp(octa(r) * 512.0, 1.0, 511.0) + vec2(mod(k, 4.0), floor(k / 4.0)) * 512.0; vec3 v = textureLod(uPan, o / vec2(2048.0, 1536.0), 0.0).rgb; return v * v * 4.0; }
  void main(){
    float R = fA.y, kind = fA.z, front = fB.x, sd = fB.y, s2 = fB.z; vec3 e = -vW / vD, N = normalize(vN), X = normalize(vTx), Y = normalize(vTy); float face = dot(N, e) < 0.0 ? -1.0 : 1.0, fp = vD * uPx / max(0.25, abs(dot(e, N))), pu = fp / R, lum = max(vLt.r, max(vLt.g, vLt.b)), near = smoothstep(0.050, 0.010, fp), hit = length(vq);
    // ---- рисунок трещин
    vec2 pc = vec2(mod(fA.x, 3.0), floor(fA.x / 3.0)), t = (pc + clamp(vq * 0.5 + 0.5, 0.003, 0.997)) / vec2(3.0, 2.0); float ln = 0.0, wall = 0.0, frost = 0.0, glint = 0.0, spec = 0.0, dice = step(4.5, fA.x); vec2 g = vec2(0.0), tl = vec2(0.0);
    if (near > 0.0 && front > 0.0){
      vec3 b = textureLod(uK3, t, 0.0).rgb; float age = b.r * 1.3, v = smoothstep(front + 0.02, front - 0.10, age);
      if (v > 0.0){
        float d0 = textureLod(uK1, t, 0.0).r, q = max(pu, 0.0010); vec3 a = textureLod(uK2, t, 0.0).rgb; vec2 E = vec2(q / 6.0, q / 4.0); g = vec2(textureLod(uK1, t + vec2(E.x, 0.0), 0.0).r - textureLod(uK1, t - vec2(E.x, 0.0), 0.0).r, textureLod(uK1, t + vec2(0.0, E.y), 0.0).r - textureLod(uK1, t - vec2(0.0, E.y), 0.0).r); float gl = length(g); g = gl > 0.002 ? g / gl : vec2(0.0);
        float d = (d0 * 2.0 - 1.0) * 0.024 + (1.0 - v) * 0.0045, aa = pu * 0.8, nr = exp(-max(d, 0.0) / 0.0055) * step(0.002, gl);
        ln = smoothstep(aa, -aa, d + pu * 0.10) * (0.40 + 0.60 * b.b) * v; tl = (a.rg * 2.0 - 1.0) * step(0.012, abs(a.r - 0.502) + abs(a.g - 0.502)) * v; wall = a.b * v * (1.0 - ln); frost = b.g * v; g *= nr * v;
        vec2 sl = normalize(vec2(dot(uSun, X), dot(uSun, Y)) + 1e-4); float ph = dot(g, sl) - (a.b * 1.5 - 0.55); spec = (a.b > 0.02 ? exp(-ph * ph * 26.0) * a.b : 0.0) * v * (1.0 - ln); glint = exp(-abs(d - 0.0016) / (0.0009 + pu * 0.5)) * v * (0.4 + 0.6 * b.b) * step(0.002, gl);
      }
    }
    // каждый кусок чуть повёрнут: отражение ломается на трещинах, как в разбитом зеркале
    float cracked = smoothstep(front + 0.06, front - 0.10, hit) * step(0.001, front); vec2 own = (vec2(h1(fA.w + 1.7), h1(fA.w + 8.3)) - 0.5) * 0.15 * cracked * (1.0 - dice * 0.6); vec3 bend = X * (tl.x * 0.30 + own.x) + Y * (tl.y * 0.30 + own.y);
    // ---- само стекло: те же строки, что у целого (windows.js, clear.js), чтобы подмена не была видна
    vec3 wob = vec3(h1(s2 + 60.0) - 0.5, h1(s2 + 61.0) - 0.5, h1(s2 + 62.0) - 0.5) * 0.030; vec4 sm = texture2D(uSmog, vg * 0.21 + sd * 0.13), gr = texture2D(uGrain, vg * vec2(1.3, 0.35) + (kind > 0.5 ? sd : 0.0)); wob += (sm.rgb - 0.5) * 0.022; float bul = kind > 2.5 ? 0.30 : kind > 1.5 ? 0.46 : 0.0;
    vec3 gn = normalize(N * face + (X * (vQ.x - 0.5) + Y * (vQ.y - 0.5) * 0.8) * bul * 2.0 * face + wob + bend), r = reflect(-e, gn); float nv = clamp(dot(gn, e), 0.0, 1.0), edge = min(min(vQ.x, 1.0 - vQ.x) * fC.x, min(vQ.y, 1.0 - vQ.y) * fC.y), gs = max(dot(r, uSun), 0.0), F, al; vec3 col, rf = city(r, kind < 0.5 ? 0.05 : 0.02), sunny = vec3(3.4, 1.9, 0.85) * pow(gs, 900.0) + vec3(0.9, 0.42, 0.14) * pow(gs, 40.0) * 0.5;
    if (kind < 0.5){
      F = 0.10 + 0.90 * pow(1.0 - nv, 5.0); rf = mix(pano(r, fB.w), rf, 0.12 + 0.88 * smoothstep(0.02, 0.10, fp)); rf = rf * rf * 1.5 + rf * 0.12; float dirt = clamp(smoothstep(0.30, 0.0, edge) * 0.35 + smoothstep(0.45, 0.85, sm.r) * 0.45 + smoothstep(0.55, 0.9, gr.r) * smoothstep(0.2, 0.9, vQ.y) * 0.22, 0.0, 0.75); vec3 dc = vec3(0.32, 0.29, 0.255) * vLt;
      col = rf * F * 3.2 + sunny * smoothstep(0.42, 0.75, lum) * (0.3 + F); al = 1.0 - (1.0 - F) * 0.82; float m = dirt * 0.42; col = mix(col, dc, m); al = mix(al, 1.0, m);
    } else {
      F = 0.075 + 0.925 * pow(1.0 - nv, 5.0); float occ = 0.25 + 0.75 * smoothstep(0.05, 0.35, lum), low = smoothstep(0.55, 0.0, vQ.y), dirt = clamp(smoothstep(0.22, 0.0, edge) * 0.26 + smoothstep(0.42, 0.85, sm.r) * 0.30 + smoothstep(0.55, 0.9, gr.r) * 0.13 + low * 0.10 * sm.g, 0.0, 0.55), base = kind > 2.5 ? 0.20 : kind > 1.5 ? 0.17 : 0.09; rf = rf * rf * 1.5 + rf * 0.12;
      al = clamp(1.0 - (1.0 - base) * (1.0 - dirt * 0.72) * (1.0 - F * 0.75), 0.0, 0.97); col = vec3(0.020, 0.034, 0.034) * base + vec3(0.33, 0.30, 0.265) * (vLt * 0.9 + 0.04) * dirt * 0.62 + (rf * F * 2.7 + sunny * smoothstep(0.30, 0.65, lum) * (0.25 + F)) * occ * (1.0 - dirt * 0.6);
    }
    if (vFly > 0.0){ vec3 E = city(r, 0.18); float k = vFly * (0.20 + 0.10 * h1(fA.w + 4.0) + 0.50 * F); col = mix(col, E * E * 1.7 + E * 0.35 + vLt * 0.05, k); al = mix(al, 1.0, k * 0.8); }      // кусок летит и ловит свет со всех сторон
    // ---- трещина: стенка внутри стекла ловит город и солнце, щель тёмная, край блестит, у удара — толчёное стекло
    if (ln + wall + frost + glint > 0.002){
      vec3 wn = normalize(N * face * 0.55 + X * g.x + Y * g.y), wr = reflect(-e, wn), E = city(wr, 0.12); E = E * E * 1.3 + E * 0.25; vec3 A = vLt * 0.55 + city(N * face, 0.8) * 0.45, sc = uSunC * smoothstep(0.25, 0.60, lum); float li = dot(wn, uSun);
      float w = wall * (0.62 - 0.22 * dice) * near; col = mix(col, (E * 1.35 + A * 0.55) * (0.35 + 0.95 * wall), w); al = mix(al, 1.0, w * 0.80); col += sc * spec * 1.25 * near;
      float dk = ln * (0.80 - 0.45 * dice) * near; col *= 1.0 - dk; al = mix(al, 1.0, dk); float gt = glint * near; col += (A * 0.60 + E * 0.70 + sc * 0.45 * max(li, 0.0)) * gt * (0.35 + 0.65 * smoothstep(-0.35, 0.85, dot(g, vec2(0.45, 0.89)))); al = max(al, gt * 0.55);
      float f = smoothstep(0.0, 0.38, frost) * 0.86 * near; col = mix(col, A * (0.50 + 0.95 * frost) + sc * 0.50 * smoothstep(0.55, 1.0, frost), f); al = mix(al, 1.0, f);
    }
    // голый край куска: стекло толстое, торец светится зеленоватым
    float rim = 0.0; if (fE.z > 0.0 && near > 0.0){
      vec3 M = normalize(vSx * fE.x + vSy * fE.y); float d = vRim * fE.z, me = dot(e, M), ne = max(abs(dot(e, N)), 0.12), wide = min(0.007 * abs(me) / ne, 0.022), rip = textureLod(uSmog, vg * 5.3 + fA.w, 0.0).g - 0.5, see = smoothstep(wide * (1.0 + rip * 0.7) + fp * 0.8, wide * (1.0 + rip * 0.7) - fp * 0.4, d), lip = smoothstep(fp * 1.7, fp * 0.5, d) + 0.7 * smoothstep(fp * 1.1, 0.0, abs(d - wide)) * step(fp * 1.5, wide);
      vec3 wn = normalize(M * (me < 0.0 ? -1.0 : 1.0) + N * face * (0.25 + rip * 0.45)), E = city(reflect(-e, wn), 0.10); E = E * E * 1.4 + E * 0.22; float li = max(dot(M, uSun), 0.0) * smoothstep(0.25, 0.60, lum), up = 0.35 + 0.65 * smoothstep(-0.4, 0.9, abs(M.y) * 0.6 + rip);
      float w = see * 0.72; col = mix(col, vec3(0.10, 0.19, 0.17) * (vLt * 0.9 + 0.05) + E * (0.75 + 0.35 * rip) + uSunC * li * 0.30, w); al = mix(al, 1.0, w * 0.85); float k = clamp(lip, 0.0, 1.0) * up; col += (vec3(0.34, 0.46, 0.43) * (vLt * 0.8 + 0.04) + E * 0.9 + uSunC * li * 0.7) * k * (0.60 - 0.24 * vFly); al = max(al, k * 0.55); rim = max(w, k);
    }
    col += live(vW, N * face) * (0.03 + 0.16 * (frost + wall * 0.6 + rim)) ; al = clamp(al, 0.02, 1.0); col = throughAir(col / al, vW, vD) * al; gl_FragColor = vec4(col, al) * vFade;
  }`;
const OUT = `
  varying vec3 vW; varying float vD; varying vec3 vN, vTx, vTy, vLt; varying vec2 vq, vQ, vg; varying float vRim, vFade, vFly; varying vec3 vSx, vSy; flat varying vec4 fA, fB; flat varying vec2 fC; flat varying vec3 fE; uniform vec2 uSnap;
  void place(vec3 w){ w.z = -w.z; vN.z = -vN.z; vTx.z = -vTx.z; vTy.z = -vTy.z; vSx.z = -vSx.z; vSy.z = -vSy.z; vW = w - cameraPosition; vec4 mv = viewMatrix * vec4(w, 1.0); vD = length(mv.xyz); if (fA.z < 0.5){ vec3 n = vec3(vN); w += n * (0.012 + min(vD * 0.0013, 0.055)) * vFade; mv = viewMatrix * vec4(w, 1.0); } gl_Position = projectionMatrix * mv; if (uSnap.x > 0.0 && gl_Position.w > 0.0) gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w; }`;
const LIVEV = `
  attribute vec4 v0, v1, v2, v3, v4, v5; uniform sampler2D uSlot; uniform float uT; ${OUT}
  vec3 turn(vec3 v, vec3 k, float t){ float C = cos(t), S = sin(t); return v * C + cross(k, v) * S + k * dot(k, v) * (1.0 - C); }
  vec4 S(int k){ return texelFetch(uSlot, ivec2(k, int(floor(v1.w / 8.0) + 0.5)), 0); }
  void main(){
    vec4 s0 = S(0), s1 = S(1), s2 = S(2), s3 = S(3), s4 = S(4), s5 = S(5); float a = uT - v3.w, cs = cos(s1.w), sn = sin(s1.w); if (a > v4.w || s3.x <= 0.0){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec3 N = s0.xyz, U = s1.xyz, V = cross(U, N), p = v0.xyz, X = (U * cs + V * sn) * s2.w, Y = V * cs - U * sn, u1 = U, v1_ = V; vFade = 1.0; vFly = step(0.0, a); vec3 q = p - s2.xyz; vQ = vec2(dot(q, U) / s3.z, dot(q, V) / s3.w) + 0.5; vg = s0.w < 0.5 ? vec2(dot(p * vec3(1.0, 1.0, -1.0), U * vec3(1.0, 1.0, -1.0)), v5.w) : vQ * s3.zw;
    if (a > 0.0){ float w = length(v4.xyz); if (w > 1e-3){ vec3 k = v4.xyz / w; float an = w * (a + 0.0) * min(1.0, a * 3.0 + 0.15); p = v1.xyz + turn(p - v1.xyz, k, an); N = turn(N, k, an); X = turn(X, k, an); Y = turn(Y, k, an); u1 = turn(u1, k, an); v1_ = turn(v1_, k, an); } p += v3.xyz * a - vec3(0.0, ${(FALL / 2).toFixed(2)} * a * a, 0.0); }
    float code = v2.w, fl = step(9.0, code); code -= fl * 10.0; vSx = u1; vSy = v1_; fE = vec3(cos(code), sin(code), (v1.w - floor(v1.w / 8.0) * 8.0) * (fl > 0.5 || a > 0.0 ? 1.0 : -1.0)); vN = N; vTx = X; vTy = Y; vq = v2.xy; vLt = v5.rgb; vRim = v0.w; fA = vec4(s3.y, s3.x, s0.w, v2.z); fB = vec4(min(s4.z, s4.y + max(uT - s4.x, 0.0) * s4.w), s5.x, s5.y, s5.z); fC = s3.zw; place(p);
  }`;
const SETV = `
  attribute vec4 a0; attribute vec4 a1; attribute vec3 c0, c1, c2, c3; attribute vec4 iA, iB, iC; uniform vec4 uSet; uniform float uFront, uFar; ${OUT}
  void main(){
    float x = 0.5 + a0.x * iB.z, y = 0.5 + a0.y, m = uSet.z * iB.z, cs = cos(uSet.y), sn = sin(uSet.y); vec3 p = mix(mix(c0, c3, x), mix(c1, c2, x), y), U = normalize(c3 - c0 + c2 - c1), V0 = c1 - c0 + c2 - c3, N = normalize(cross(V0, U)), V = cross(U, N); vec2 S = vec2(length(c3 - c0 + c2 - c1), length(V0)) * 0.5; vFly = 0.0; float ph = iB.z;
    vQ = vec2(x, y); vq = a1.xy; vN = N; vTx = (U * cs * ph + V * sn) * uSet.z; vTy = V * cs - U * sn * ph; vLt = iC.rgb; vSx = U; vSy = V; vRim = a0.w; { vec2 m = normalize(vec2(cos(a1.z) * ph / S.x, sin(a1.z) / S.y)); fE = vec3(m, a1.w * min(S.x / ${NOM[0].toFixed(1)}, S.y / ${NOM[1].toFixed(1)})); } fA = vec4(uSet.x, uSet.w * sqrt(S.x * S.y / ${(NOM[0] * NOM[1]).toFixed(2)}), iA.x, a0.z + iA.y); fB = vec4(uFront, iA.y, iA.z, iA.w); fC = S;
    vg = iA.x < 0.5 ? vec2(dot(p, U), mix(iB.x, iB.y, y)) : vQ * S; vFade = 1.0 - smoothstep(uFar * 0.78, uFar, iB.w); if (vFade <= 0.0){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } place(p);
  }`;
const pic = (url, one, half) => new Promise((ok, bad) => { const im = new Image(); im.onload = () => { let s = im; if (half){ const c = document.createElement('canvas'); c.width = im.width / 2; c.height = im.height / 2; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); s = c; } const t = new THREE.Texture(s); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; if (one) t.format = THREE.RedFormat; t.needsUpdate = true; ok(t); }; im.onerror = () => bad(new Error('не открылась ' + url)); im.src = url; });
export const fracU = {uK1: {value: null}, uK2: {value: null}, uK3: {value: null}};
export const loadFrac = () => fracU.uK1.value ? Promise.resolve() : Promise.all([pic('arena/frac-1.webp', true), pic('arena/frac-2.webp'), pic('arena/frac-3.webp')]).then(([a, b, c]) => { fracU.uK1.value = a; fracU.uK2.value = b; fracU.uK3.value = c; });

/** o: {FOG, LIVE, uniforms, uPan, sets (makeSets), rooms — створки с комнатами, clear — прозрачные, small}. Стёкла: те же объекты, что в js/map/panes.js. */
export function makeFrac(scene, o){
  const SL = o.small ? 28 : 64, VM = 2100, IM = VM * 2, F = 24, U = {...o.uniforms, ...probeU, ...fracU, uPan: o.uPan, uPx: {value: 0.001}, uT: {value: 0}, uFar: {value: o.small ? 40 : 60}}, blend = {transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4}, group = new THREE.Group(); group.name = 'frac'; scene.add(group);
  // ---- стёкла, которые бьют
  const D = new Float32Array(SL * VM * F), ib = new THREE.InterleavedBuffer(D, F), idx = new THREE.BufferAttribute(new Uint32Array(SL * IM), 1), geo = new THREE.BufferGeometry(), sd = new Float32Array(SL * 8 * 4), slotT = new THREE.DataTexture(sd, 8, SL, THREE.RGBAFormat, THREE.FloatType); ib.setUsage(THREE.DynamicDrawUsage); idx.setUsage(THREE.DynamicDrawUsage); slotT.needsUpdate = true;
  geo.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); for (let k = 0; k < 6; k++) geo.setAttribute('v' + k, new THREE.InterleavedBufferAttribute(ib, 4, k * 4)); geo.setIndex(idx); const mat = new THREE.ShaderMaterial({vertexShader: LIVEV, fragmentShader: SHADE(o.FOG, o.LIVE), uniforms: {...U, uSlot: {value: slotT}}, ...blend}), mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.matrixAutoUpdate = false; mesh.visible = false; group.add(mesh);
  const slots = Array.from({length: SL}, (_, i) => ({i, b: null, at: null})); let live = 0;
  const texel = (s, k, v) => { sd.set(v, (s * 8 + k) * 4); slotT.needsUpdate = true; }, W = (p, x, y) => [0, 1, 2].map(k => p.c[k] + p.u[k] * x + p.v[k] * y), upd = (a, from, n) => { a.addUpdateRange(from, n); a.needsUpdate = true; };
  const light = (p, x, y) => { if (p.clear){ const s = clamp(0.5 + x / p.w), t = clamp(0.5 + y / p.h), L = p.light; return [0, 1, 2].map(k => ((L[0][k] * (1 - s) + L[3][k] * s) * (1 - t) + (L[1][k] * (1 - s) + L[2][k] * s) * t) / 127.5); } const t = clamp(0.5 + y / p.h), k = p.look; return [0, 1, 2].map(i => (k.lo[i] * (1 - t) + k.hi[i] * t) / 127.5); }, clamp = v => Math.min(1, Math.max(0, v));
  /** Стороны куска: угол наружу, расстояние от середины, кто за ней (−1 — рама). */
  const sides = (b, c) => c.sides || (c.sides = c.P.map((a, j) => { const q = c.P[(j + 1) % c.P.length], ex = q[0] - a[0], ey = q[1] - a[1], l = Math.hypot(ex, ey) || 1e-6, nx = ey / l, ny = -ex / l, mx = (a[0] + q[0]) / 2 + nx * 0.004, my = (a[1] + q[1]) / 2 + ny * 0.004; let who = -1; for (const k of c.nb){ const d = b.cells[k]; if (d && inside(d.P, mx, my)){ who = k; break; } } return {a: Math.atan2(ny, nx) + (ny < 0 ? Math.PI * 2 : 0), h: Math.min(7.9, Math.max(0.001, (a[0] - c.c[0]) * nx + (a[1] - c.c[1]) * ny)), who}; })), inside = (P, x, y) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) r = !r; return r; };
  const kindOf = p => p.clear ? p.kind + 1 : 0, look = p => p.look || (p.look = !p.clear && o.look ? o.look(p) : {sd: (p.id * 2654435761 >>> 0) % 4093 / 7, s2: (p.id * 2654435761 >>> 0) % 4093 / 7, view: 0, y0: 0, y1: 1});
  function free(s){ if (!s.b) return; const b = s.b; b.slot = null; s.b = null; live--; texel(s.i, 3, [0, 0, 0, 0]); idx.array.fill(0, s.i * IM, (s.i + 1) * IM); upd(idx, s.i * IM, IM); if (o.lost) o.lost(b); mesh.visible = live > 0; }
  /** Занять место под разлом b. eye — глаза: если мест нет, забираем у самого дальнего, где всё уже улеглось. */
  function open(b, eye, now){
    let s = slots.find(q => !q.b); if (!s){ let far = -1; for (const q of slots){ if (q.b.wait.length || now - q.t < 2) continue; const d = Math.hypot(q.at[0] - eye[0], q.at[1] - eye[1], q.at[2] - eye[2]); if (d > far){ far = d; s = q; } } if (!s) return false; free(s); }
    const p = b.p, k = look(p), base = s.i * VM; let v = 0, t = 0; const I = idx.array, i0 = s.i * IM; I.fill(0, i0, i0 + IM);
    for (const c of b.cells) if (c){
      const n = c.P.length; if (v + n * 2 + 1 > VM){ c.v = -1; continue; } c.v = v; const cen = W(p, c.c[0], c.c[1]), seed = (c.i * 7.13 + p.id * 0.37) % 89, gone = c.st === 2, S = sides(b, c); let qx = 0, qy = 0; for (const a of c.P){ qx += a[2] / n; qy += a[3] / n; }
      const put = (a, w1, e, k_) => { const w = W(p, a[0], a[1]), L = light(p, a[0], a[1]); D.set([w[0], w[1], w[2], w1, cen[0], cen[1], cen[2], s.i * 8 + e.h, a[2], a[3], seed, e.a, 0, 0, 0, gone ? -1e6 : 1e6, 0, 0, 0, gone ? -1 : 3, L[0], L[1], L[2], k.y0 + (k.y1 - k.y0) * (0.5 + a[1] / p.h)], (base + v + k_) * F); };
      for (let j = 0; j < n; j++){ put(c.P[j], 0, S[j], j * 2); put(c.P[(j + 1) % n], 0, S[j], j * 2 + 1); I[i0 + t++] = base + v + j * 2; I[i0 + t++] = base + v + n * 2; I[i0 + t++] = base + v + j * 2 + 1; } put([c.c[0], c.c[1], qx, qy], 1, S[0], n * 2); v += n * 2 + 1;
    }
    upd(ib, base * F, v * F); upd(idx, i0, IM); texel(s.i, 0, [...p.n, kindOf(p)]); texel(s.i, 1, [...p.u, b.rot * (b.flip || 1)]); texel(s.i, 2, [...p.c, b.mir]); texel(s.i, 3, [b.R, b.pat, p.w, p.h]); texel(s.i, 5, [k.sd, k.s2, k.view, 0]); s.b = b; s.at = p.c; s.t = now; b.slot = s; live++; mesh.visible = true; grow(b, now); for (const c of b.cells) if (c && c.st < 2) bare(b, c); return true;
  }
  /** Трещины пошли дальше. */
  const grow = (b, now) => { if (b.slot) texel(b.slot.i, 4, [now, b.f0, b.lim, b.spd]); };
  // за стороной куска теперь дыра: виден торец
  function bare(b, c){ if (!b.slot || c.v < 0) return; const S = sides(b, c), f = (b.slot.i * VM + c.v) * F; let any = false; S.forEach((e, j) => { if (e.who >= 0 && !e.open && b.cells[e.who].st === 2){ e.open = any = true; D[f + j * 2 * F + 11] += 10; D[f + (j * 2 + 1) * F + 11] += 10; } }); if (any) upd(ib, f, (c.P.length * 2 + 1) * F); }
  /** Кусок отвалился: скорость v, вращение w (ось·рад/с), сколько лететь. */
  function fall(b, c, now, v, w, T){ if (!b.slot || c.v < 0) return; const f = (b.slot.i * VM + c.v) * F; for (let j = 0, n = c.P.length * 2 + 1; j < n; j++) D.set([v[0], v[1], v[2], now, w[0], w[1], w[2], T], f + j * F + 12); upd(ib, f, (c.P.length * 2 + 1) * F); for (const j of c.nb){ const d = b.cells[j]; if (d && d.st < 2) bare(b, d); } }

  // ---- давно разбитые и треснувшие: заготовки, рисуются рядом с героем
  const sets = [], where = new Map(), MAXI = o.small ? 160 : 360;
  for (const [web, L] of [[false, o.sets.old], [true, o.sets.web]]) L.forEach((A, T) => A.forEach((b, k) => {
    const P = [], Q = [], I = []; for (const c of b.cells) if (c && c.st < 2){ const n = c.P.length, s = P.length / 4, seed = (c.i * 7.13) % 89, S = sides(b, c); let qx = 0, qy = 0; for (const a of c.P){ qx += a[2] / n; qy += a[3] / n; } for (let j = 0; j < n; j++){ const e = S[j], h = e.who >= 0 && b.cells[e.who].st === 2 ? e.h : -e.h; for (const a of [c.P[j], c.P[(j + 1) % n]]){ P.push(a[0] / NOM[0], a[1] / NOM[1], seed, 0); Q.push(a[2], a[3], e.a, h); } I.push(s + j * 2, s + n * 2, s + j * 2 + 1); } P.push(c.c[0] / NOM[0], c.c[1] / NOM[1], seed, 1); Q.push(qx, qy, 0, 1); }
    const g = new THREE.InstancedBufferGeometry(), att = {}; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P.length / 4 * 3), 3)); g.setAttribute('a0', new THREE.BufferAttribute(new Float32Array(P), 4)); g.setAttribute('a1', new THREE.BufferAttribute(new Float32Array(Q), 4)); g.setIndex(I); for (const [n, s] of [['c0', 3], ['c1', 3], ['c2', 3], ['c3', 3], ['iA', 4], ['iB', 4], ['iC', 4]]){ const a = att[n] = new THREE.InstancedBufferAttribute(new Float32Array(MAXI * s), s); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); } g.instanceCount = 0;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({vertexShader: SETV, fragmentShader: mat.fragmentShader, uniforms: {...U, uSet: {value: new THREE.Vector4(b.pat, b.rot, b.mir, b.R)}, uFront: {value: b.lim}}, ...blend})); m.frustumCulled = false; m.renderOrder = 2; m.matrixAutoUpdate = false; m.visible = false; group.add(m); const S = {m, g, att, near: []}; where.set((web ? 'w' : 'o') + T + '.' + k, S); sets.push(S);
  }));
  const cells = new Map(), CELL = 16, key = (x, y, z) => x + ',' + y + ',' + z;
  for (const p of [...o.rooms, ...o.clear]){ const q = setOf(p, o.sets); p.set = where.get((q.web ? 'w' : 'o') + q.T + '.' + q.k); p.flip = q.flip; const k = key(...p.c.map(v => Math.floor(v / CELL))); let a = cells.get(k); if (!a) cells.set(k, a = []); a.push(p); }
  let last = null, wait = 0;
  function gather(eye, dt, force){
    wait -= dt; if (!force && last && wait > 0 && Math.hypot(eye[0] - last[0], eye[1] - last[1], eye[2] - last[2]) < 2.5) return; last = [...eye]; wait = 0.5; const R = U.uFar.value, c = eye.map(v => Math.floor(v / CELL)), n = Math.ceil(R / CELL); for (const s of sets) s.near.length = 0;
    for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) for (let z = -n; z <= n; z++){ const a = cells.get(key(c[0] + x, c[1] + y, c[2] + z)); if (a) for (const p of a){ if (p.f) continue; const d = Math.hypot(p.c[0] - eye[0], p.c[1] - eye[1], p.c[2] - eye[2]); if (d < R) p.set.near.push([d, p]); } }
    for (const s of sets){ const L = s.near; if (L.length > MAXI){ L.sort((a, b) => a[0] - b[0]); L.length = MAXI; } const A = s.att; L.forEach(([d, p], i) => { const q = p.q || (p.q = [[-1, -1], [-1, 1], [1, 1], [1, -1]].map(([a, b]) => W(p, a * p.w / 2, b * p.h / 2))), k = look(p), l = light(p, 0, 0); for (let j = 0; j < 4; j++) A['c' + j].array.set(q[j], i * 3); A.iA.array.set([kindOf(p), k.sd, k.s2, k.view], i * 4); A.iB.array.set([k.y0, k.y1, p.flip, d], i * 4); A.iC.array.set([l[0], l[1], l[2], 0], i * 4); }); s.g.instanceCount = L.length; s.m.visible = L.length > 0; for (const [n, a] of Object.entries(A)){ a.clearUpdateRanges(); a.addUpdateRange(0, L.length * a.itemSize); a.needsUpdate = true; } }
  }
  return {group, mat, U, open, grow, fall, close(b){ if (b.slot) free(b.slot); }, clear(){ for (const s of slots) free(s); last = null; }, again(){ last = null; }, tick(eye, dt, now){ U.uT.value = now; gather(eye, dt, false); }, slots, sets, get live(){ return live; }};
}
