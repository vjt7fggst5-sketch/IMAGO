// Оружие в руках, летящие диски и цепи. Модели — models/guns.bin (guns/build.py): у каждой вершины материал, стёртая кромка, тень и номер подвижной части.
import * as THREE from 'three';
import {LANG} from '../lang.js';
import {fetchBuffer} from '../shared.js';
import {inflate} from '../map/arena-load.js';
import {makeChain} from '../actors/hero-chain.js';
import {TINT} from './weapons.js';
import {PAL} from './fx.js';
import {add, sub, cross, dot, len, norm, clamp01, clamp, smooth} from './combat.js';
import {quatAxis} from './gore-view.js';
export const MODELS = [['sokol', 'igla', 'razryad'], ['zalp', 'metka', 'serdechnik'], ['shkval', 'zhernova', 'roy'], ['pila', 'rikoshet', 'melnica'], ['solnce', 'kopyo', 'sverhnovaya']];
const HOLD = ['grip', 'long', null, 'saw', 'can'], NP = 14, D2R = Math.PI / 180;

const VERT = `
  attribute vec4 aN; attribute vec4 aC; attribute vec4 aE; uniform vec4 uPm[${NP * 3}]; uniform float uMark;
  varying vec2 vUv; varying vec3 vO; varying vec3 vNo; varying vec3 vN; varying vec3 vV; varying vec4 vC; varying vec3 vE;
  #ifdef FP
  uniform vec4 uW[3]; uniform vec3 uVm;
  #endif
  void main(){
    int k = int(aE.z + 0.5) * 3; vec4 p = vec4(position.xyz / 20000.0, 1.0); vec3 n = aN.xyz; vO = p.xyz; vNo = n; vC = vec4(aC.rgb * 1.59375, aC.a * 255.0); vE = vec3(aE.x, aE.y, aE.z); vUv = uv / 4096.0;
    vec4 a = uPm[k], b = uPm[k + 1], c = uPm[k + 2]; p = vec4(dot(a, p), dot(b, p), dot(c, p), 1.0); n = vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n));
    #ifdef FP
      vec3 v = vec3(dot(uW[0], p), dot(uW[1], p), dot(uW[2], p)); n = normalize(vec3(dot(uW[0].xyz, n), dot(uW[1].xyz, n), dot(uW[2].xyz, n))); float w = -v.z; gl_Position = vec4(v.x * uVm.x, v.y * uVm.y + uVm.z * w, -w + 0.8 * (w - 0.035), w); vV = v; vN = n;
    #else
      #ifdef USE_INSTANCING
      p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
      #endif
      vec4 v = viewMatrix * modelMatrix * p; vV = v.xyz; vN = normalize(mat3(viewMatrix) * mat3(modelMatrix) * n); gl_Position = projectionMatrix * v;
    #endif
  }`;
const FRAG = `
  uniform sampler2D uDet, uDec; uniform mat4 uCam; uniform vec3 uSun, uSunC, uA, uB; uniform float uT, uAb, uGa, uPw, uFl, uHot, uChg; uniform vec3 uAmb; uniform vec3 uFogC; uniform float uDens;
  varying vec2 vUv; varying vec3 vO; varying vec3 vNo; varying vec3 vN; varying vec3 vV; varying vec4 vC; varying vec3 vE;
  float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }
  vec3 env(vec3 r){                                             // что отражает металл: тёмная земля, полоса заката, холодное небо, пара «ламп»
    float y = r.y; vec3 c = mix(vec3(0.045, 0.036, 0.034), vec3(0.62, 0.40, 0.28), smoothstep(-0.30, 0.02, y)); c = mix(c, vec3(0.20, 0.23, 0.31), smoothstep(0.02, 0.45, y)); c = mix(c, vec3(0.42, 0.47, 0.56), smoothstep(0.62, 0.95, y)); float s = max(dot(r, uSun), 0.0); c += uSunC * (pow(s, 6.0) * 0.55 + pow(s, 60.0) * 2.2); return c; }
  void main(){
    float mt = floor(vC.a + 0.5); vec3 n = normalize(vN), e = normalize(-vV), col = vC.rgb, no = abs(vNo); vec2 q = no.x > no.y && no.x > no.z ? vO.zy : no.y > no.z ? vec2(vO.z, vO.x) : vO.xy;
    if (mt > 7.5){ vec4 d = texture2D(uDec, vUv); if (d.a < 0.5) discard; vec3 w = mat3(uCam) * n; vec3 l = mix(vec3(0.30, 0.25, 0.23), vec3(0.50, 0.53, 0.62), w.y * 0.5 + 0.5) + uSunC * 0.9 * max(dot(w, uSun), 0.0); gl_FragColor = vec4(d.rgb * col * l * 0.95, 1.0); return; }
    if (mt > 3.5 && mt < 4.5){                                    // огни: общий или ячейка шкалы
      float on = 1.0; vec3 a = uA, b = uB; if (col.b < 0.25) on = smoothstep(col.g - 0.02, col.g + 0.02, uAb * 1.05); else if (col.b < 0.75){ on = smoothstep(col.g - 0.02, col.g + 0.02, uGa * 1.05); if (uHot > 0.5){ a = vec3(1.0, 0.75, 0.5); b = vec3(1.0, 0.16, 0.05); } }
      float f = 0.88 + 0.12 * sin(uT * 7.0 + vO.z * 60.0), fr = pow(max(dot(n, e), 0.0), 0.7); vec3 c = mix(b * 0.10, mix(b, a, fr * 0.85) * f * (0.95 + 0.35 * uFl + 0.4 * uChg), on); gl_FragColor = vec4(c, 1.0); return; }
    if (mt > 4.5 && mt < 5.5){                                    // колба: плазма течёт за стеклом
      float lv = col.b < 0.75 ? smoothstep(col.g - 0.05, col.g + 0.05, uGa * 1.08) : 1.0, pw = mix(0.12, 1.0, lv) * uPw, fr = 1.0 - max(dot(n, e), 0.0); vec2 p = abs(vNo.z) > 0.72 ? vO.xy * 95.0 : vec2(vO.z * 42.0 + (vNo.x + vO.y * 20.0), atan(vNo.y, vNo.x) * 1.6 + vO.y * 30.0); float a = gn(p * 1.3 + vec2(-uT * 3.1, uT * 0.7)) * 0.6 + gn(p * 3.1 + vec2(-uT * 6.0, -uT * 1.3)) * 0.4, v = pow(1.0 - abs(a * 2.0 - 1.0), 3.5);
      vec3 c = uB * (0.10 + 0.55 * a) * pw + uA * (v * 0.95 + pow(max(dot(n, e), 0.0), 3.0) * 0.42) * pw; vec3 w = mat3(uCam) * n, r = reflect(-(mat3(uCam) * e), w); c += env(r) * (0.05 + 0.75 * pow(fr, 4.0)); c += uB * pow(fr, 2.0) * 0.35 * pw; gl_FragColor = vec4(c, 1.0); return; }
    vec4 d = texture2D(uDet, q * 3.4), d2 = texture2D(uDet, q * 11.0 + 0.37); float metal = 1.0, gloss = 0.55; vec3 base;
    if (mt < 0.5) base = vec3(0.235, 0.250, 0.285); else if (mt < 1.5){ base = vec3(0.56, 0.57, 0.60); gloss = 0.8; } else if (mt < 2.5){ base = vec3(0.44, 0.085, 0.055); metal = 0.25; gloss = 0.42; } else if (mt < 3.5){ base = vec3(0.085, 0.082, 0.086); metal = 0.0; gloss = 0.16; } else { base = vec3(0.68, 0.44, 0.19); gloss = 0.7; }
    base *= col; float grime = d.r, scr = d.g, chip = d2.a;
    float edge = vE.x * smoothstep(0.30, 0.62, chip * 0.6 + d.r * 0.5); if (mt > 1.5 && mt < 2.5) edge = max(edge * 1.1, smoothstep(0.80, 0.86, chip * 0.55 + d.a * 0.5) * 0.9); else if (mt < 0.5) edge = max(edge * 0.85, smoothstep(0.86, 0.95, d.a) * 0.35); if (mt > 2.5 && mt < 3.5) edge *= 0.25;
    base = mix(base, vec3(0.66, 0.66, 0.68), clamp(edge, 0.0, 1.0) * 0.72); metal = mix(metal, 1.0, clamp(edge, 0.0, 1.0)); base *= 0.70 + 0.55 * grime; base += metal * (scr - 0.30) * 0.055; gloss *= 0.72 + 0.5 * scr; float ao = vE.y; base = mix(base * vec3(0.62, 0.52, 0.45), base, smoothstep(0.10, 0.62, ao));
    vec3 w = normalize(mat3(uCam) * n + (d2.rgb - 0.5) * 0.05), ew = mat3(uCam) * e, r = reflect(-ew, w); float nv = max(dot(w, ew), 0.0), sd = max(dot(w, uSun), 0.0);
    vec3 dif = mix(vec3(0.44, 0.37, 0.34), vec3(0.78, 0.82, 0.95), w.y * 0.5 + 0.5) * ao + uSunC * 1.25 * sd * mix(0.45, 1.0, ao); vec3 c = base * dif * (1.0 - 0.45 * metal);
    vec3 F = mix(vec3(0.035), base * 1.5 + 0.06, metal); F += (1.0 - F) * pow(1.0 - nv, 5.0) * 0.55; c += env(normalize(r + (d.rgb - 0.5) * 0.10 * (1.0 - gloss))) * F * gloss * 2.0 * ao; vec3 h = normalize(ew + uSun); c += uSunC * pow(max(dot(w, h), 0.0), mix(12.0, 70.0, gloss)) * gloss * (0.25 + metal * 0.9) * ao;
    c += uB * uFl * (0.35 + 0.65 * max(-n.z * 0.4 + n.y * 0.4 + 0.3, 0.0)) * (base * 3.0 + 0.10) * smoothstep(0.02, 0.42, vO.z) * 1.3; c += uB * uChg * smoothstep(0.06, 0.36, vO.z) * (base * 1.6 + 0.02) * (0.6 + 0.4 * sin(uT * 23.0));
    c += base * uAmb * 1.6 * ao;
    c = min(c, 0.62 + (c - 0.62) * 0.35);                        // блики не выжигают картинку
    #ifndef FP
      float dd = length(vV) * uDens; c = mix(uFogC, c, exp(-dd * dd)); c += uB * uChg * vE.x * 0.8;
    #endif
    gl_FragColor = vec4(c, 1.0);
  }`;

export function parseGuns(buf){ const dv = new DataView(buf); const jl = dv.getUint32(4, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, jl))), b0 = 8 + jl, out = {};
  for (const h of H){ let o = b0 + h.at; const take = (C, n) => { const a = new C(buf.slice(o, o + n * C.BYTES_PER_ELEMENT)); o += n * C.BYTES_PER_ELEMENT; return a; }; out[h.n] = {...h, pos: take(Int16Array, h.nv * 4), nrm: take(Int8Array, h.nv * 4), col: take(Uint8Array, h.nv * 4), ext: take(Uint8Array, h.nv * 4), uv: take(Int16Array, h.nv * 2), idx: take(h.w === 2 ? Uint16Array : Uint32Array, h.ni)}; } return out; }
const tex = url => new Promise((ok, bad) => { const i = new Image(); i.onload = () => { const t = new THREE.Texture(i); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.premultiplyAlpha = false; t.needsUpdate = true; ok(t); }; i.onerror = () => bad(new Error('не открылась текстура оружия')); i.src = url; });

/** Матрицы частей модели по «приводам»: kick, spin, charge, pump, ready, time — см. parts в guns/models.py. */
export function partRows(parts, D, out){
  for (let i = 0; i < NP; i++){ const o = i * 12, P = parts && parts[i]; out.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], o); if (!P) continue; let a = 0, m = 0, sc = 1; for (const k in P.r || {}) a += P.r[k] * (D[k] || 0); for (const k in P.m || {}) m += P.m[k] * (D[k] || 0); if (P.show) sc = D[P.show] ?? 1; if (P.grow) sc *= 1 + P.grow * (D.charge || 0);
    const t = P.t || [0, 0, 0], c = P.o || [0, 0, 0], ax = P.ax || [0, 0, 1], an = a * D2R, C = Math.cos(an), S = Math.sin(an), k = 1 - C, [x, y, z] = ax, R = [C + x * x * k, x * y * k - z * S, x * z * k + y * S, y * x * k + z * S, C + y * y * k, y * z * k - x * S, z * x * k - y * S, z * y * k + x * S, C + z * z * k];
    for (let r = 0; r < 3; r++){ for (let q = 0; q < 3; q++) out[o + r * 4 + q] = R[r * 3 + q] * sc; out[o + r * 4 + 3] = c[r] + t[r] * m - sc * (R[r * 3] * c[0] + R[r * 3 + 1] * c[1] + R[r * 3 + 2] * c[2]); } }
  return out;
}

export async function loadGuns(U){
  const [raw, det, dec] = await Promise.all([fetchBuffer('models/guns.bin').then(inflate), tex('models/guns-det.png'), tex(LANG === 'en' ? 'models/guns-dec_en.png' : 'models/guns-dec.png')]), data = parseGuns(raw), geo = {}, uCam = {value: new THREE.Matrix4()};
  const geoOf = n => { if (geo[n]) return geo[n]; const d = data[n], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(d.pos, 4)); g.setAttribute('aN', new THREE.BufferAttribute(d.nrm, 4, true)); g.setAttribute('aC', new THREE.BufferAttribute(d.col, 4, true)); g.setAttribute('aE', new THREE.BufferAttribute(Float32Array.from(d.ext, (x, i) => i % 4 === 2 ? x : x / 255), 4)); g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2)); g.setIndex(new THREE.BufferAttribute(d.idx, 1)); return geo[n] = g; };
  const material = (def, tint = TINT[0]) => new THREE.ShaderMaterial({defines: def, vertexShader: VERT, fragmentShader: FRAG, uniforms: {uPm: {value: partRows(null, {}, new Float32Array(NP * 12))}, uW: {value: new Float32Array(12)}, uVm: {value: new THREE.Vector3(1, 1, 0)}, uCam, uDet: {value: det}, uDec: {value: dec}, uSun: U.uSun, uSunC: U.uSunC, uAmb: U.uAmb || {value: new THREE.Vector3()}, uFogC: U.uFogC || {value: new THREE.Vector3()}, uDens: U.uDens || {value: 0}, uA: {value: new THREE.Vector3(...tint[0])}, uB: {value: new THREE.Vector3(...tint[1])}, uT: {value: 0}, uAb: {value: 1}, uGa: {value: 1}, uPw: {value: 1}, uFl: {value: 0}, uHot: {value: 0}, uChg: {value: 0}, uMark: {value: 1}}});
  return {data, geoOf, material, uCam};
}

export async function makeWeaponView(X, U, coarse){
  const L = await loadGuns(U), {scene, camera} = X, group = new THREE.Group(); group.name = 'weapon'; scene.add(group); let G = null, on = true;
  const items = {}; for (let s = 0; s < 5; s++) for (let v = 0; v < 3; v++){ const n = MODELS[s][v]; if (!L.data[n]) continue; const list = s === 2 ? [0, 1] : [0]; items[s * 3 + v] = {n, d: L.data[n], m: list.map(() => { const m = new THREE.Mesh(L.geoOf(n), L.material({FP: 1}, TINT[v])); m.frustumCulled = false; m.renderOrder = -5; m.visible = false; group.add(m); return m; })}; }
  // диски в полёте и во врагах
  const DN = ['disc1', 'disc2', 'disc3'], discs = DN.map((n, k) => { if (!L.data[n]) return null; const m = new THREE.InstancedMesh(L.geoOf(n), L.material({}, TINT[k]), 48); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; scene.add(m); return m; });
  const chains = [null, null]; fetchBuffer('models/hero-chain.bin').then(b => { for (let i = 0; i < 2; i++) chains[i] = makeChain(scene, b, 33); }).catch(e => console.warn('цепь не загрузилась', e));
  const D = {kick: 0, spin: 0, charge: 0, pump: 0, ready: 1, time: 0, disc: 1, mark: 1, saw: 0}, W = new Float32Array(12), B = new Float32Array(12), p3 = new THREE.Vector3(), v = {hold: null, two: false, chain: null, gunsOut: true, bracing: false, vent: 0, spin: 0, heat: 0, pump: 0, kickZ: 0, kickR: 0, kickY: 0, drop: 0, rise: 0, flashC: null, ownGuns: false}; let kv = 0, kz = 0, krv = 0, kr = 0, ky = 0, kyv = 0, T = 0, sawA = 0, pumpT = 9, lastShot = 0, cur = null, ring = 0;
  const mul = (a, b, out) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0); return out; }, pt = (M, p) => [0, 1, 2].map(r => M[r * 4] * p[0] + M[r * 4 + 1] * p[1] + M[r * 4 + 2] * p[2] + M[r * 4 + 3]);
  const toGame = q => [q.x, q.y, -q.z], item = () => items[G.guns.kind];
  const view = Object.assign(v, {
    bind(g){ G = g; }, L,
    changed(){ if (!G) return; pumpT = 9; },
    show(o){ on = o; group.visible = o; if (!o){ for (const m of discs) if (m) m.count = 0; for (const c of chains) if (c) c.hide(); } },
    /** Дуло в мире (игровые координаты): 0 — правая рука или левый миниган, 1 — правый миниган. */
    muzzle(i = 0){
      const h = X.hero, s = G.guns.slot, it = item(); if (!h) return add(add(G.hero.eye, G.hero.fwd, 0.7), G.hero.right, 0.2); if (s === 2){ const own = v.ownGuns && it; return toGame(h.muzzle(i, camera, p3, own ? it.d.points.muzzle[2] : 0.33)); }
      if (!it || !h.gunMatrix(W)) return add(add(G.hero.eye, G.hero.fwd, 0.7), G.hero.right, 0.2); const q = G.guns.kind === 4 && G.guns.charge > 0 && it.d.points.muzzle2 || it.d.points.muzzle; return toGame(h.toWorld(pt(W, q), camera, p3)); },
    launch(i){ return X.hero ? toGame(X.hero.launch(i, camera, p3)) : add(G.hero.eye, G.hero.fwd, 0.5); },
    kick(k){ const it = item(), q = it && it.d.points.kick || [0.05, 6]; kv -= 0; kz = Math.min(0.12, kz + q[0] * k * 0.9); kr = Math.min(16, kr + q[1] * k * 0.8); kyv += (Math.random() - 0.5) * 60 * k; ring = 1; if (G.guns.slot === 1) pumpT = 0; },
    /** Перед расчётом рук: что держим, отдача, раскрутка. */
    before(dt){
      const g = G.guns, s = g.slot; T += dt; view.hold = HOLD[s]; view.two = s === 1 || s === 3 || s === 4; view.gunsOut = s === 2; view.bracing = s === 2 && (g.firing || g.brace > 0); view.vent = g.vent; view.spin = g.spin; view.heat = g.vars[2] === 0 ? g.heat[0] : 0; view.ownGuns = g.vars[2] > 0 && !!items[6 + g.vars[2]]; view.chain = G.chain.arms;
      kz += (0 - kz) * Math.min(1, dt * 11); kr += (0 - kr) * Math.min(1, dt * 9); kyv += (-ky * 240 - kyv * 20) * dt; ky += kyv * dt; const ch = g.slot === 1 && g.v === 2 || g.slot === 4 ? Math.min(1, g.charge) : 0, sh = ch * ch * 0.0035; view.kickZ = kz + ch * 0.018 + (Math.random() - 0.5) * sh; view.kickR = kr + (Math.random() - 0.5) * sh * 160; view.kickY = ky + (Math.random() - 0.5) * sh * 120; view.rise = kr * D2R * 0.16; view.drop = Math.pow(1 - smooth(g.swap), 1.2);
      pumpT += dt; const pk = s === 1 ? smooth((pumpT - 0.22) / 0.13) * (1 - smooth((pumpT - 0.42) / 0.16)) : 0; if (s === 1 && pumpT > 0.22 && pumpT - dt <= 0.22) G.sfx.play('pump', null, 1.25, g.v === 2 ? 0.9 : 1); view.pump = pk; const fl = g.flash, C = g.pal[1]; view.flashC = fl > 0.02 ? C.map(x => x * fl * 0.085) : null;
      D.kick = clamp01(kz / 0.055); D.pump = pk; D.charge = ch; D.time = T; D.ready = clamp01(g.gauge.k); D.spin = g.spin; const rdy = g.cds[3][g.vars[3]] < 0.16 ? 1 : 0; D.disc += (rdy - D.disc) * Math.min(1, dt * 26); sawA += dt * (s === 3 ? 420 + 900 * (g.firing ? 1 : 0) + 1500 * D.kick : 60); D.saw = sawA; D.mark = !g.mark && g.alt[1][1] <= 0 ? 1 : 0; ring = Math.max(0, ring - dt * 5);
    },
    /** После расчёта рук: ставим модели, цепи, диски. */
    after(dt, cam){
      const h = X.hero, g = G.guns; if (!h) return; L.uCam.value.copy(cam.matrixWorld); const kind = g.kind, gat = items[6 + g.vars[2]]; for (const k in items){ const it = items[k], sh = +k >= 6 && +k < 9, act = on && (sh ? view.ownGuns && it === gat && (g.slot === 2 || h.fold < 0.98) : +k === kind); for (const m of it.m) m.visible = act; if (!act) continue;
        it.m.forEach((m, i) => { const u = m.material.uniforms; if (sh){ h.boneMatrix(i ? 'Gun_R' : 'Gun_L', B); mul(B, [1, 0, 0, i ? -0.005 : 0.005, 0, 1, 0, 0.082, 0, 0, 1, 0.170], u.uW.value); D.spin = (i ? -1 : 1) * g.spin; } else if (!h.gunMatrix(u.uW.value)) m.visible = false; partRows(it.d.parts, D, u.uPm.value); u.uVm.value.copy(h.uVm.value); u.uT.value = T; u.uAb.value = clamp01(g.altReady); const q = g.gauge; u.uGa.value = sh ? g.heat[g.vars[2]] : g.slot === 1 || g.slot === 0 ? q.k : q.k; u.uHot.value = q.hot ? 1 : 0; u.uPw.value = (g.slot === 4 ? 0.25 + 0.95 * q.k : 0.95) + 0.8 * D.charge; u.uFl.value = g.flash * (sh ? 0.35 : 0.8); u.uChg.value = D.charge; }); }
      // цепи
      for (let i = 0; i < 2; i++){ const c = chains[i], a = G.chain.arms[i]; if (!c) continue; if (a.st === 'idle' || !on){ c.hide(); continue; } const o = h.launch(i, cam, p3).clone(), d = new THREE.Vector3(a.tip[0], a.tip[1], -a.tip[2]).sub(o), l = d.length(); if (l < 0.25){ c.hide(); continue; } c.set(o, d.divideScalar(l), l, a.wave * Math.min(0.35, l * 0.03), T); }
      const n = [0, 0, 0], M = new THREE.Matrix4(), xa = new THREE.Vector3(), ya = new THREE.Vector3(), za = new THREE.Vector3();
      for (const q of g.discs){ const m = discs[q.kind]; if (!m || n[q.kind] >= 48) continue; if (!q.ax) q.ax = norm(cross(q.side || G.hero.right, norm(q.v))); let ax = q.ax; if (q.st === 'loose'){ q.ax = ax = norm(add(ax, [Math.sin(q.seed), Math.cos(q.seed * 2), Math.sin(q.seed * 3)], dt * 3)); } else if ((q.st === 'plant' || q.st === 'wall') && Math.abs(dot(ax, q.n)) > 0.3){ const t = sub(ax, q.n.map(x => x * dot(ax, q.n))); q.ax = ax = len(t) > 0.1 ? norm(t) : norm(cross(q.n, G.hero.right)); }
        const k = q.size * 1.0 * (q.st === 'loose' ? clamp01((1.6 - q.t) * 3) : 1), u0 = Math.abs(ax[1]) < 0.9 ? norm(cross([0, 1, 0], ax)) : norm(cross([1, 0, 0], ax)), w0 = cross(ax, u0), c = Math.cos(q.a), s = Math.sin(q.a); xa.set(ax[0], ax[1], -ax[2]).multiplyScalar(k); const y = [0, 1, 2].map(i => u0[i] * c + w0[i] * s), z = cross(ax, y); ya.set(y[0], y[1], -y[2]).multiplyScalar(k); za.set(z[0], z[1], -z[2]).multiplyScalar(k); M.makeBasis(xa, ya, za).setPosition(q.p[0], q.p[1], -q.p[2]); m.setMatrixAt(n[q.kind]++, M); }
      discs.forEach((m, i) => { if (!m) return; m.count = n[i]; m.visible = on && n[i] > 0; if (n[i]) m.instanceMatrix.needsUpdate = true; m.material.uniforms.uT.value = T; m.material.uniforms.uChg.value = 0.6; m.material.side = THREE.DoubleSide; });
      if (view.warm){ for (const k in items) for (const m of items[k].m) if (!m.visible){ m.material.uniforms.uW.value.fill(0); m.visible = true; } for (const m of discs) if (m && !m.count){ M.makeScale(0, 0, 0); m.setMatrixAt(0, M); m.instanceMatrix.needsUpdate = true; m.count = 1; m.visible = true; } }
    }, warm: false,
    draw(b, t){},
    /** Картинка оружия сбоку: рисуется один раз настоящей моделью. */
    picture(kind, w = 352, h = 176){
      const it = items[kind]; if (!it) return null; const r = X.renderer, rt = new THREE.WebGLRenderTarget(w, h, {samples: 4}), sc = new THREE.Scene(), m = new THREE.Mesh(L.geoOf(it.n), L.material({}, TINT[kind % 3])), box = it.box || (it.box = (() => { const P = it.d.pos, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 4) for (let j = 0; j < 3; j++){ lo[j] = Math.min(lo[j], P[i + j] / 20000); hi[j] = Math.max(hi[j], P[i + j] / 20000); } return {lo, hi}; })()); m.frustumCulled = false; sc.add(m); const {lo, hi} = box, c = [0, 1, 2].map(i => (lo[i] + hi[i]) / 2), a = w / h, H = Math.max((hi[1] - lo[1]) * 0.58, (hi[2] - lo[2]) * 0.54 / a), cam = new THREE.OrthographicCamera(-H * a, H * a, H, -H, 0.01, 9); cam.position.set(c[0] - 2, c[1] + 0.55, c[2] + 0.35); cam.up.set(0, 1, 0); cam.lookAt(c[0], c[1], c[2]); cam.updateMatrixWorld();
      const keep = L.uCam.value.clone(), fog = m.material.uniforms; L.uCam.value.copy(cam.matrixWorld); fog.uDens = {value: 0}; partRows(it.d.parts, {disc: 1, mark: 1, time: 0}, fog.uPm.value); const old = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(sc, cam); const buf = new Uint8Array(w * h * 4); r.readRenderTargetPixels(rt, 0, 0, w, h, buf); r.setRenderTarget(old); r.setClearColor(cc, ca); L.uCam.value.copy(keep); rt.dispose();
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'), im = x.createImageData(w, h); for (let y = 0; y < h; y++) im.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); for (let i = 0; i < im.data.length; i += 4) if (im.data[i + 3]) for (let j = 0; j < 3; j++) im.data[i + j] = Math.min(255, im.data[i + j] * 1.25 + 8); x.putImageData(im, 0, 0); return cv; },
    icons(hud){ view.pics = {}; for (let k = 0; k < 15; k++) if (items[k]) view.pics[k] = view.picture(k); hud.pics = view.pics; hud.gunChanged(); },
  });
  return view;
}
