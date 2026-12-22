// Скелеты врагов без three.js: разбор GLB, «выпечка» клипов из тех же формул поз, что в бестиарии, и проигрыватель с плавными переходами.
// Поза врага — по матрице 3×4 на кость (уже умножена на обратную матрицу покоя): точка модели в покое → точка модели сейчас. Модель смотрит на +Z, лево +X.
const D2R = Math.PI / 180;

export function parseGlb(buf){
  const dv = new DataView(buf), jl = dv.getUint32(12, true), json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jl))), b0 = 28 + jl;
  const T = {5126: Float32Array, 5123: Uint16Array, 5121: Uint8Array, 5125: Uint32Array}, N = {SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16};
  const acc = i => {
    const a = json.accessors[i], v = json.bufferViews[a.bufferView], n = N[a.type], C = T[a.componentType], o = b0 + (v.byteOffset || 0) + (a.byteOffset || 0), st = v.byteStride;
    if (!st || st === n * C.BYTES_PER_ELEMENT) return new C(buf.slice(o, o + a.count * n * C.BYTES_PER_ELEMENT));
    const out = new C(a.count * n); for (let k = 0; k < a.count; k++) out.set(new C(buf.slice(o + k * st, o + k * st + n * C.BYTES_PER_ELEMENT)), k * n); return out;
  };
  const image = i => { const im = json.images[i], v = json.bufferViews[im.bufferView]; return new Blob([new Uint8Array(buf, b0 + (v.byteOffset || 0), v.byteLength)], {type: im.mimeType}); };
  return {json, acc, image};
}

export function mul34(o, oi, a, ai, b, bi){                  // o = a · b, матрицы 3×4 по строкам
  for (let r = 0; r < 12; r += 4){
    const x = a[ai + r], y = a[ai + r + 1], z = a[ai + r + 2], w = a[ai + r + 3];
    o[oi + r] = x * b[bi] + y * b[bi + 4] + z * b[bi + 8]; o[oi + r + 1] = x * b[bi + 1] + y * b[bi + 5] + z * b[bi + 9];
    o[oi + r + 2] = x * b[bi + 2] + y * b[bi + 6] + z * b[bi + 10]; o[oi + r + 3] = x * b[bi + 3] + y * b[bi + 7] + z * b[bi + 11] + w;
  }
}
function euler34(o, oi, ex, ey, ez, px, py, pz){             // порядок XYZ, как в three.js
  const a = Math.cos(ex * D2R), b = Math.sin(ex * D2R), c = Math.cos(ey * D2R), d = Math.sin(ey * D2R), e = Math.cos(ez * D2R), f = Math.sin(ez * D2R), ae = a * e, af = a * f, be = b * e, bf = b * f;
  o[oi] = c * e; o[oi + 1] = -c * f; o[oi + 2] = d; o[oi + 3] = px;
  o[oi + 4] = af + be * d; o[oi + 5] = ae - bf * d; o[oi + 6] = -b * c; o[oi + 7] = py;
  o[oi + 8] = bf - ae * d; o[oi + 9] = be + af * d; o[oi + 10] = a * c; o[oi + 11] = pz;
}

export function makeSkel(glb){
  const J = glb.json, skin = J.skins[0], ids = skin.joints, nb = ids.length, names = ids.map(i => J.nodes[i].name.replace(/[.]/g, '_')), par = new Int32Array(nb).fill(-1), rest = new Float32Array(nb * 3), idx = {};
  names.forEach((n, i) => { idx[n] = i; });
  ids.forEach((id, i) => { const nd = J.nodes[id]; rest.set(nd.translation || [0, 0, 0], i * 3); for (const c of nd.children || []){ const k = ids.indexOf(c); if (k >= 0) par[k] = i; } });
  // кости покоя: только сдвиги, поэтому «покой» — сумма сдвигов, а обратная матрица — вычитание
  const at = new Float32Array(nb * 3), done = new Uint8Array(nb), order = [];
  const place = i => { if (done[i]) return; if (par[i] >= 0) place(par[i]); for (let k = 0; k < 3; k++) at[i * 3 + k] = rest[i * 3 + k] + (par[i] >= 0 ? at[par[i] * 3 + k] : 0); done[i] = 1; order.push(i); };
  for (let i = 0; i < nb; i++) place(i);
  const L = new Float32Array(12), G = new Float32Array(nb * 12);
  /** P — {кость: [x, y, z]} в градусах, off — добавка к положению таза. out — nb матриц. */
  function solve(P, off, out, oi = 0){
    for (const i of order){
      const e = P[names[i]], p = par[i]; let x = rest[i * 3], y = rest[i * 3 + 1], z = rest[i * 3 + 2]; if (p < 0){ x += off[0]; y += off[1]; z += off[2]; }
      if (e) euler34(L, 0, e[0], e[1], e[2], x, y, z); else euler34(L, 0, 0, 0, 0, x, y, z);
      if (p < 0) G.set(L, i * 12); else mul34(G, i * 12, G, p * 12, L, 0);
      const o = oi + i * 12, g = i * 12, ax = at[i * 3], ay = at[i * 3 + 1], az = at[i * 3 + 2];
      for (let r = 0; r < 12; r += 4){ const a = G[g + r], b = G[g + r + 1], c = G[g + r + 2]; out[o + r] = a; out[o + r + 1] = b; out[o + r + 2] = c; out[o + r + 3] = G[g + r + 3] - a * ax - b * ay - c * az; }
    }
  }
  /** Точка в осях кости (в покое) → точка модели в покое: такую можно потом двигать любой позой. */
  const pt = (bone, l = [0, 0, 0]) => { const i = idx[bone]; if (i === undefined) throw new Error('нет кости ' + bone); return {b: i, p: [at[i * 3] + l[0], at[i * 3 + 1] + l[1], at[i * 3 + 2] + l[2]]}; };
  const kids = root => { const s = new Set([idx[root]]); for (const i of order) if (par[i] >= 0 && s.has(par[i])) s.add(i); return [...s]; };
  return {nb, names, par, idx, rest, at, order, solve, pt, kids};
}

const _q = [0, 0, 0];
export function apply34(M, o, p, out = _q){ const x = p[0], y = p[1], z = p[2]; out[0] = M[o] * x + M[o + 1] * y + M[o + 2] * z + M[o + 3]; out[1] = M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7]; out[2] = M[o + 8] * x + M[o + 9] * y + M[o + 10] * z + M[o + 11]; return out; }

// Клип: fn(t) → {P, off: [x, y, z] к тазу, root: путь вперёд, lift: добавка к высоте, aux}. sole — таблица подошв: стопа ставится на пол.
export function bakeClip(S, def, fps = 30){
  const loop = !!def.loop, n = loop ? Math.max(2, Math.round(def.T * fps)) : Math.round(def.T * fps) + 1, st = loop ? def.T / n : 1 / fps, nb = S.nb;
  const data = new Float32Array(n * nb * 12), root = new Float32Array(n + 1), aux = [], soles = [];
  if (def.sole) for (const s of ['R', 'L']) for (const [b, p] of def.sole[s]) soles.push(S.pt(b, p));
  let prev = null;
  for (let f = 0; f <= (loop ? n : n - 1); f++){
    const r = def.fn(f * st), off = (r.off || [0, 0, 0]).slice(), F = f < n ? f : 0, tmp = f < n ? data : new Float32Array(nb * 12), o = f < n ? f * nb * 12 : 0;
    S.solve(r.P, off, tmp, o);
    if (soles.length){
      let low = 1e9, key = 0; const z = soles.map((q, k) => { const v = apply34(tmp, o + q.b * 12, q.p, [0, 0, 0]); if (v[1] < low){ low = v[1]; key = k; } return v[2]; });
      if (def.ground !== false){ const dy = -low + (r.lift || 0); for (let b = 0; b < nb; b++) tmp[o + b * 12 + 7] += dy; }
      if (def.walk && prev) root[f] = root[f - 1] + Math.max(0, prev[key] - z[key]);         // опорная стопа не скользит: тело идёт ровно на её ход назад
      prev = z;
    }
    if (r.root !== undefined) root[f] = r.root;
    if (r.aux && f < n) aux.push(r.aux);
  }
  return {name: def.name, n, nb, fps: 1 / st, T: loop ? n * st : (n - 1) * st, loop, data, root, aux, events: def.events || [], path: loop ? root[n] : root[n - 1]};
}

export class Poser {                                         // проигрыватель: дорожки с весами, события, шаг корня вперёд
  constructor(skel){ this.S = skel; this.M = new Float32Array(skel.nb * 12); this.tr = []; this.step = 0; this.on = null; }
  track(c){ for (const t of this.tr) if (t.c === c) return t; return null; }
  play(c, fade = 0.15, speed = 1, restart = false){          // этот — главный, остальные (кроме ручных) уходят
    let t = this.track(c); if (!t){ t = {c, t: 0, w: 0, goal: 1, rate: 1, speed, manual: false}; this.tr.push(t); } else if (restart){ if (t.w > 0.25){ this.tr.splice(this.tr.indexOf(t), 1, {...t, ghost: true, goal: 0, rate: 1 / fade}); t = {c, t: 0, w: 0, goal: 1, rate: 1, speed, manual: false}; this.tr.push(t); } else t.t = 0; }
    t.goal = 1; t.speed = speed; t.manual = false; t.rate = fade > 0 ? 1 / fade : 1e3; if (fade <= 0) t.w = 1;
    for (const q of this.tr) if (q !== t && !q.manual){ q.goal = 0; q.rate = t.rate; if (fade <= 0) q.w = 0; }
    return t;
  }
  hold(c, time, w){ let t = this.track(c); if (!t){ t = {c, t: 0, w: 0, goal: 0, rate: 0, speed: 0, manual: true}; this.tr.push(t); } t.manual = true; t.t = time; t.w = w; }
  time(c){ const t = this.track(c); return t && !t.ghost ? t.t : -1; }
  weight(c){ const t = this.track(c); return t ? t.w : 0; }
  playing(c){ const t = this.track(c); return !!t && t.goal > 0; }
  stop(fade = 0.1){ for (const q of this.tr) if (!q.manual){ q.goal = 0; q.rate = 1 / fade; } }
  tick(dt){
    this.step = 0; const T = this.tr;
    for (let i = T.length - 1; i >= 0; i--){
      const q = T[i]; if (q.manual) continue;
      q.w += Math.max(-q.rate * dt, Math.min(q.rate * dt, q.goal - q.w)); if (q.w <= 0 && q.goal <= 0){ T.splice(i, 1); continue; }
      const c = q.c, a = q.t; let b = a + dt * q.speed; const end = c.T;
      if (!c.loop && b > end) b = end;
      if (!q.ghost && this.on) for (const [te, nm] of c.events) if (te > a && te <= b || (a === 0 && te === 0 && b > 0)) this.on(c, nm);
      const P = x => { const f = Math.min(c.n, x * c.fps), i0 = Math.floor(f), k = f - i0, i1 = Math.min(c.loop ? c.n : c.n - 1, i0 + 1); return c.root[Math.min(i0, c.root.length - 1)] * (1 - k) + c.root[i1] * k; };
      if (c.path){ let d = P(Math.min(b, end)) - P(a); if (c.loop && b >= end) d += P(b - end); this.step += d * q.w; }
      q.t = c.loop && b >= end ? b - end : b;
    }
  }
  /** Собрать позу из дорожек в this.M. */
  pose(){
    const M = this.M, T = this.tr; let sum = 0; for (const q of T) sum += q.w; if (sum <= 1e-4) return M; let first = true;
    for (const q of T){
      if (q.w <= 1e-3) continue; const c = q.c, D = c.data, L = c.nb * 12, f = Math.max(0, q.t * c.fps); let a = Math.floor(f), k = f - a, b; if (c.loop){ a %= c.n; b = (a + 1) % c.n; } else { a = Math.min(a, c.n - 1); b = Math.min(a + 1, c.n - 1); }
      const wa = q.w / sum * (1 - k), wb = q.w / sum * k, oa = a * L, ob = b * L;
      if (first){ for (let i = 0; i < L; i++) M[i] = D[oa + i] * wa + D[ob + i] * wb; first = false; } else for (let i = 0; i < L; i++) M[i] += D[oa + i] * wa + D[ob + i] * wb;
    }
    return M;
  }
}
