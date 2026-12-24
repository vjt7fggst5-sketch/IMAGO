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
import {VERT, FRAG, NP, loadSkin} from './gun-mat.js';
import {probeU, loadProbes, probeTick} from '../map/probes.js';
export const MODELS = [['sokol', 'igla', 'razryad'], ['zalp', 'metka', 'serdechnik'], ['shkval', 'zhernova', 'roy'], ['pila', 'rikoshet', 'melnica'], ['solnce', 'kopyo', 'sverhnovaya']];
const HOLD = ['grip', 'long', null, 'saw', 'can'], D2R = Math.PI / 180;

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

export async function loadGuns(U, coarse = false, renderer = null){
  const [raw, det, dec] = await Promise.all([fetchBuffer('models/guns.bin').then(inflate), tex('models/guns-det.png'), tex(LANG === 'en' ? 'models/guns-dec_en.png' : 'models/guns-dec.png'), loadProbes(renderer).catch(e => console.warn('отражения', e))]), data = parseGuns(raw), geo = {}, uCam = {value: new THREE.Matrix4()}, uSunK = {value: 1}, skins = {}, blank = new THREE.DataTexture(new Uint8Array([128, 128, 255, 128]), 1, 1); blank.needsUpdate = true;
  const geoOf = n => { if (geo[n]) return geo[n]; const d = data[n], g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(d.pos, 4)); g.setAttribute('aN', new THREE.BufferAttribute(d.nrm, 4, true)); g.setAttribute('aC', new THREE.BufferAttribute(d.col, 4, true)); g.setAttribute('aE', new THREE.BufferAttribute(Float32Array.from(d.ext, (x, i) => i % 4 > 1 ? x : x / 255), 4)); g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2)); g.setIndex(new THREE.BufferAttribute(d.idx, 1)); return geo[n] = g; };
  const material = (def, tint = TINT[0], name = '') => new THREE.ShaderMaterial({defines: def, vertexShader: VERT, fragmentShader: FRAG, uniforms: {uPm: {value: partRows(null, {}, new Float32Array(NP * 12))}, ...probeU, uSunK, uTC: {value: blank}, uTN: {value: blank}, uHas: {value: 0}, uVar: {value: data[name] && data[name].var || 0}, uRc: {value: [0, 1, 2, 3].map(i => new THREE.Vector4(...(data[name] && data[name].skin && data[name].skin[i] || [0, 0, 0, 0])))}, uMz: {value: new THREE.Vector3(...(data[name] && data[name].points.muzzle || [0, 0, 0.5]))}, uW: {value: new Float32Array(12)}, uVm: {value: new THREE.Vector3(1, 1, 0)}, uCam, uDet: {value: det}, uDec: {value: dec}, uSun: U.uSun, uSunC: U.uSunC, uAmb: U.uAmb || {value: new THREE.Vector3()}, uFogC: U.uFogC || {value: new THREE.Vector3()}, uDens: U.uDens || {value: 0}, uA: {value: new THREE.Vector3(...tint[0])}, uB: {value: new THREE.Vector3(...tint[1])}, uT: {value: 0}, uAb: {value: 1}, uGa: {value: 1}, uPw: {value: 1}, uFl: {value: 0}, uHot: {value: 0}, uChg: {value: 0}, uMark: {value: 1}}});
  // рисунок модели грузится, когда она понадобилась; пока его нет — общий металл
  const skin = (name, mats) => { if (!data[name] || !data[name].skin) return Promise.resolve(); const put = s => { for (const m of mats){ const u = m.uniforms; u.uTC.value = s.c; u.uTN.value = s.n; u.uHas.value = 1; } }; return (skins[name] = skins[name] || loadSkin(name, coarse)).then(put).catch(e => { delete skins[name]; console.warn('рисунок оружия', name, e); }); };
  const drop = keep => { for (const k in skins) if (!keep.includes(k)){ const q = skins[k]; delete skins[k]; q.then(s => { s.c.dispose(); s.n.dispose(); }).catch(() => {}); } };
  return {data, geoOf, material, uCam, uSunK, skin, drop};
}

export async function makeWeaponView(X, U, coarse){
  const L = await loadGuns(U, coarse, X.renderer), {scene, camera} = X, group = new THREE.Group(); group.name = 'weapon'; scene.add(group); let G = null, on = true;
  const items = {}; for (let s = 0; s < 5; s++) for (let v = 0; v < 3; v++){ const n = MODELS[s][v]; if (!L.data[n]) continue; const list = s === 2 ? [0, 1] : [0]; items[s * 3 + v] = {n, d: L.data[n], m: list.map(() => { const m = new THREE.Mesh(L.geoOf(n), L.material({FP: 1}, TINT[v], n)); m.frustumCulled = false; m.renderOrder = -5; m.visible = false; group.add(m); return m; })}; }
  // диски в полёте и во врагах
  const DN = ['disc1', 'disc2', 'disc3'], discs = DN.map((n, k) => { if (!L.data[n]) return null; const m = new THREE.InstancedMesh(L.geoOf(n), L.material({}, TINT[k], n), 48); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; scene.add(m); return m; });
  const chains = [null, null]; fetchBuffer('models/hero-chain.bin').then(b => { for (let i = 0; i < 2; i++) chains[i] = makeChain(scene, b, 33); }).catch(e => console.warn('цепь не загрузилась', e));
  const D = {kick: 0, spin: 0, charge: 0, pump: 0, ready: 1, time: 0, disc: 1, mark: 1, saw: 0}, W = new Float32Array(12), B = new Float32Array(12), p3 = new THREE.Vector3(), v = {hold: null, two: false, chain: null, gunsOut: true, bracing: false, vent: 0, spin: 0, heat: 0, pump: 0, kickZ: 0, kickR: 0, kickY: 0, drop: 0, rise: 0, flashC: null, ownGuns: false}; let kv = 0, kz = 0, krv = 0, kr = 0, ky = 0, kyv = 0, T = 0, sawA = 0, pumpT = 9, lastShot = 0, cur = null, ring = 0, fitted = '', fitting = Promise.resolve();
  const mul = (a, b, out) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) out[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c] + (c === 3 ? a[r * 4 + 3] : 0); return out; }, pt = (M, p) => [0, 1, 2].map(r => M[r * 4] * p[0] + M[r * 4 + 1] * p[1] + M[r * 4 + 2] * p[2] + M[r * 4 + 3]);
  const toGame = q => [q.x, q.y, -q.z], item = () => items[G.guns.kind];
  const view = Object.assign(v, {
    bind(g){ G = g; }, L,
    changed(){ if (!G) return; pumpT = 9; },
    /** Рисунки моделей для выбранной пятёрки; остальные из видеопамяти уходят. */
    fit(){ const k = G.guns.vars.join(''); if (k === fitted) return fitting; fitted = k; const keep = [], jobs = []; for (let s = 0; s < 5; s++){ const it = items[s * 3 + G.guns.vars[s]]; if (it){ keep.push(it.n); jobs.push(L.skin(it.n, it.m.map(m => m.material))); } } const d = discs[G.guns.vars[3]]; if (d){ keep.push(DN[G.guns.vars[3]]); jobs.push(L.skin(DN[G.guns.vars[3]], [d.material])); } L.drop(keep); return fitting = Promise.all(jobs); },
    show(o){ on = o; group.visible = o; if (!o){ for (const m of discs) if (m) m.count = 0; for (const c of chains) if (c) c.hide(); } },
    /** Дуло в мире (игровые координаты): 0 — правая рука или левый миниган, 1 — правый миниган. */
    muzzle(i = 0){
      const h = X.hero, s = G.guns.slot, it = item(); if (!h) return add(add(G.hero.eye, G.hero.fwd, 0.7), G.hero.right, 0.2); if (s === 2){ const own = v.ownGuns && it; return toGame(h.muzzle(i, camera, p3, own ? it.d.points.muzzle[2] : 0.33)); }
      if (!it || !h.gunMatrix(W)) return add(add(G.hero.eye, G.hero.fwd, 0.7), G.hero.right, 0.2); const q = G.guns.kind === 4 && G.guns.charge > 0 && it.d.points.muzzle2 || it.d.points.muzzle; return toGame(h.toWorld(pt(W, q), camera, p3)); },
    launch(i){ return X.hero ? toGame(X.hero.launch(i, camera, p3)) : add(G.hero.eye, G.hero.fwd, 0.5); },
    kick(k){ const it = item(), q = it && it.d.points.kick || [0.05, 6]; kv -= 0; kz = Math.min(0.12, kz + q[0] * k * 0.9); kr = Math.min(16, kr + q[1] * k * 0.8); kyv += (Math.random() - 0.5) * 60 * k; ring = 1; if (G.guns.slot === 1) pumpT = 0; },
    /** Перед расчётом рук: что держим, отдача, раскрутка. */
    before(dt){
      const g = G.guns, s = g.slot; T += dt; view.hold = HOLD[s]; view.two = s === 1 || s === 3 || s === 4; view.gunsOut = s === 2; view.bracing = s === 2 && (g.firing || g.brace > 0); view.vent = g.vent; view.spin = g.spin; view.heat = g.vars[2] === 0 ? g.heat[0] : 0; view.ownGuns = !!items[6 + g.vars[2]]; view.chain = G.chain.arms;
      kz += (0 - kz) * Math.min(1, dt * 11); kr += (0 - kr) * Math.min(1, dt * 9); kyv += (-ky * 240 - kyv * 20) * dt; ky += kyv * dt; const ch = g.slot === 1 && g.v === 2 || g.slot === 4 ? Math.min(1, g.charge) : 0, sh = ch * ch * 0.0035; view.kickZ = kz + ch * 0.018 + (Math.random() - 0.5) * sh; view.kickR = kr + (Math.random() - 0.5) * sh * 160; view.kickY = ky + (Math.random() - 0.5) * sh * 120; view.rise = kr * D2R * 0.16; view.drop = Math.pow(1 - smooth(g.swap), 1.2);
      pumpT += dt; const pk = s === 1 ? smooth((pumpT - 0.22) / 0.13) * (1 - smooth((pumpT - 0.42) / 0.16)) : 0; if (s === 1 && pumpT > 0.22 && pumpT - dt <= 0.22) G.sfx.play('pump', null, 1.25, g.v === 2 ? 0.9 : 1); view.pump = pk; const fl = g.flash, C = g.pal[1]; view.flashC = fl > 0.02 ? C.map(x => x * fl * 0.085) : null;
      D.kick = clamp01(kz / 0.055); D.pump = pk; D.charge = ch; D.time = T; D.ready = clamp01(g.gauge.k); D.spin = g.spin; const rdy = g.cds[3][g.vars[3]] < 0.16 ? 1 : 0; D.disc += (rdy - D.disc) * Math.min(1, dt * 26); sawA += dt * (s === 3 ? 420 + 900 * (g.firing ? 1 : 0) + 1500 * D.kick : 60); D.saw = sawA; D.mark = !g.mark && g.alt[1][1] <= 0 ? 1 : 0; ring = Math.max(0, ring - dt * 5);
    },
    /** После расчёта рук: ставим модели, цепи, диски. */
    after(dt, cam){
      const h = X.hero, g = G.guns; if (!h) return; view.fit(); probeTick(G.hero.eye, dt || 0.016, (a, b) => G.rays.clear(a, b)); L.uCam.value.copy(cam.matrixWorld); const kind = g.kind, gat = items[6 + g.vars[2]]; for (const k in items){ const it = items[k], sh = +k >= 6 && +k < 9, act = on && (sh ? view.ownGuns && it === gat && (g.slot === 2 || h.fold < 0.98) : +k === kind); for (const m of it.m) m.visible = act; if (!act) continue;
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
    picture(kind, w = 352, h = 176, skin = null){
      const it = items[kind]; if (!it) return null; const r = X.renderer, rt = new THREE.WebGLRenderTarget(w, h, {samples: 4}), sc = new THREE.Scene(), m = new THREE.Mesh(L.geoOf(it.n), L.material({}, TINT[kind % 3], it.n)), box = it.box || (it.box = (() => { const P = it.d.pos, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < P.length; i += 4) for (let j = 0; j < 3; j++){ lo[j] = Math.min(lo[j], P[i + j] / 20000); hi[j] = Math.max(hi[j], P[i + j] / 20000); } return {lo, hi}; })()); m.frustumCulled = false; sc.add(m); const {lo, hi} = box, c = [0, 1, 2].map(i => (lo[i] + hi[i]) / 2), a = w / h, H = Math.max((hi[1] - lo[1]) * 0.58, (hi[2] - lo[2]) * 0.54 / a), cam = new THREE.OrthographicCamera(-H * a, H * a, H, -H, 0.01, 9); cam.position.set(c[0] - 2, c[1] + 0.55, c[2] + 0.35); cam.up.set(0, 1, 0); cam.lookAt(c[0], c[1], c[2]); cam.updateMatrixWorld();
      const keep = L.uCam.value.clone(), fog = m.material.uniforms; if (skin){ fog.uTC.value = skin.c; fog.uTN.value = skin.n; fog.uHas.value = 1; } L.uCam.value.copy(cam.matrixWorld); fog.uDens = {value: 0}; partRows(it.d.parts, {disc: 1, mark: 1, time: 0}, fog.uPm.value); const old = r.getRenderTarget(), cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setRenderTarget(rt); r.setClearColor(0x000000, 0); r.clear(); r.render(sc, cam); const buf = new Uint8Array(w * h * 4); r.readRenderTargetPixels(rt, 0, 0, w, h, buf); r.setRenderTarget(old); r.setClearColor(cc, ca); L.uCam.value.copy(keep); rt.dispose();
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const x = cv.getContext('2d'), im = x.createImageData(w, h); for (let y = 0; y < h; y++) im.data.set(buf.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); for (let i = 0; i < im.data.length; i += 4) if (im.data[i + 3]) for (let j = 0; j < 3; j++) im.data[i + j] = Math.min(255, im.data[i + j] * 1.25 + 8); x.putImageData(im, 0, 0); return cv; },
/** Картинки всех 15 видов: лист img/guns.webp, снят с этих же моделей (tools/gunpics.py). */
    async icons(hud){ view.pics = {}; const im = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('img/guns.webp')); i.src = 'img/guns.webp'; }), w = im.width / 5, h = im.height / 3; for (let k = 0; k < 15; k++){ const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, (k / 3 | 0) * w, k % 3 * h, w, h, 0, 0, w, h); view.pics[k] = c; } hud.pics = view.pics; hud.gunChanged(); },
  });
  return view;
}
