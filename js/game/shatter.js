// Как бьётся стекло: кусками по трещинам. Узоры разлома — arena/frac.bin (стенд /home/claude/glass/frac.py); здесь только правила, рисует js/map/frac.js. Без three.js: этим же файлом пользуются боты.
// Обычное стекло: первая пуля — дырка и трещины, дальше куски вываливаются один за другим, в раме остаются острые края. Закалённое (бока машин): всё сразу сетью кубиков и осыпается. Многослойное (лобовые, кабина челнока): паутина, держится долго.
// Координаты куска — метры в плоскости стекла от его середины: x вдоль u, y вдоль v.
export const TYPE = {PLAIN: 0, SHEET: 1, DICE: 2}, NOM = [1.2, 1.6];      // NOM — для какой рамы сделаны заготовки давно разбитых окон
const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function parseFrac(b){
  const v = new DataView(b), out = []; let o = 8; const n = v.getUint32(4, true);
  for (let k = 0; k < n; k++){
    const kind = v.getUint8(o), m = v.getUint8(o + 1), cells = []; o += 4;
    for (let i = 0; i < m; i++){ const a = v.getUint8(o), c = v.getUint8(o + 1), P = new Float32Array(a * 2), N = new Uint8Array(c), L = new Float32Array(c); o += 2; for (let j = 0; j < a * 2; j++, o += 2) P[j] = v.getInt16(o, true) / 28000; for (let j = 0; j < c; j++, o += 2){ N[j] = v.getUint8(o); L[j] = v.getUint8(o + 1) / 200; } cells.push({P, N, L}); }
    out.push({kind, cells});
  }
  return out;
}
/** Какое это стекло: у машин стоячие стёкла закалённые, наклонные — многослойные; кабина челнока — многослойная. */
export const typeOf = p => !p.clear || p.kind === 0 ? TYPE.PLAIN : p.kind === 1 && Math.abs(p.n[1]) < 0.5 ? TYPE.DICE : TYPE.SHEET;
/** Углы рамы в плоскости стекла, против часовой, если смотреть снаружи. */
export function frame(p){ if (p.ring) return p.ring; const e = p.e || [[-p.w / 2, -p.h / 2], [-p.w / 2, p.h / 2], [p.w / 2, p.h / 2], [p.w / 2, -p.h / 2]], s = (e[1][0] - e[0][0]) * (e[2][1] - e[0][1]) - (e[1][1] - e[0][1]) * (e[2][0] - e[0][0]); return p.ring = s > 0 ? e : [e[3], e[2], e[1], e[0]]; }
// обрезать многоугольник рамой; у точек с собой место в узоре
function clip(P, Q){
  for (let i = 0; i < 4 && P.length; i++){
    const a = Q[i], b = Q[(i + 1) % 4], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1, D = P.map(p => (ex * (p[1] - a[1]) - ey * (p[0] - a[0])) / l), R = [];
    for (let j = 0; j < P.length; j++){ const k = (j + 1) % P.length, p = P[j], q = P[k], dp = D[j], dq = D[k]; if (dp >= -1e-5) R.push(p); if (dp > 1e-5 && dq < -1e-5 || dp < -1e-5 && dq > 1e-5){ const t = dp / (dp - dq); R.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t, p[3] + (q[3] - p[3]) * t]); } }
    P = R;
  }
  return P;
}
const measure = c => { let A = 0, x = 0, y = 0; const P = c.P, n = P.length; for (let i = 0; i < n; i++){ const p = P[i], q = P[(i + 1) % n], k = p[0] * q[1] - q[0] * p[1]; A += k; x += (p[0] + q[0]) * k; y += (p[1] + q[1]) * k; } c.A = Math.abs(A) / 2; c.c = c.A > 1e-7 ? [x / A / 3, y / A / 3] : [P[0][0], P[0][1]]; };
// сколько сторон куска лежит на раме: всего, снизу, сверху. up — куда в плоскости стекла смотрит верх
function touch(c, Q, up){ c.f = c.fb = c.ft = 0; const n = c.P.length; for (let i = 0; i < 4; i++){ const a = Q[i], b = Q[(i + 1) % 4], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1, side = (ey * up[0] - ex * up[1]) / l; for (let j = 0; j < n; j++){ const p = c.P[j], q = c.P[(j + 1) % n]; if (Math.abs(ex * (p[1] - a[1]) - ey * (p[0] - a[0])) / l < 2e-3 && Math.abs(ex * (q[1] - a[1]) - ey * (q[0] - a[0])) / l < 2e-3){ const m = Math.hypot(q[0] - p[0], q[1] - p[1]); c.f += m; if (side < -0.5) c.fb += m; else if (side > 0.5) c.ft += m; } } } }
const inside = (P, x, y) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > y !== P[j][1] > y && x < (P[j][0] - P[i][0]) * (y - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) r = !r; return r; };

/** Разлом одного стекла: удар в (x, y), узор pat, повёрнут на rot, mir = −1 — отражён. */
export class Break {
  constructor(p, pats, type, x, y, rnd = Math.random, pat = -1){
    this.p = p; this.type = type; this.x = x; this.y = y; this.rnd = rnd; this.pat = pat >= 0 ? pat : type === TYPE.PLAIN ? Math.floor(rnd() * 4) : type === TYPE.SHEET ? 4 : 5; this.rot = rnd() * TAU; this.mir = rnd() < 0.5 ? -1 : 1;
    const Q = frame(p), cs = Math.cos(this.rot), sn = Math.sin(this.rot); let R = 0; for (const q of Q) R = Math.max(R, Math.hypot(q[0] - x, q[1] - y)); this.R = R *= 1.01; this.up = [p.u[1], p.v[1]];
    this.cells = pats[this.pat].cells.map((s, i) => { const P = []; for (let j = 0; j < s.P.length; j += 2){ const a = s.P[j], b = s.P[j + 1], m = a * this.mir; P.push([x + R * (m * cs - b * sn), y + R * (m * sn + b * cs), a, b]); } if (this.mir < 0) P.reverse(); const c = {i, P: clip(P, Q), nb: s.N, nl: s.L, st: 2, t: 0, how: null}; if (c.P.length < 3) return null; measure(c); if (c.A < 6e-5) return null; touch(c, Q, this.up); c.r = Math.hypot(c.c[0] - x, c.c[1] - y) / R; c.st = 0; return c; });
    this.dmg = 0; this.now = 0; this.f0 = 0; this.t0 = 0; this.lim = 0; this.spd = 1; this.fell = false; this.wait = []; this.loose = false; this.left = this.cells.reduce((n, c) => n + (c ? 1 : 0), 0); this.whole = this.left;
  }
  /** Докуда уже дошли трещины, в долях R. */
  front(){ return Math.min(this.lim, this.f0 + (this.now - this.t0) * this.spd); }
  grow(lim, spd){ this.f0 = this.front(); this.t0 = this.now; this.lim = Math.max(this.lim, lim); this.spd = spd; this.fresh = true; }
  at(x, y){ for (const c of this.cells) if (c && c.st < 2 && inside(c.P, x, y)) return c; return null; }
  drop(c, delay, how){ if (c.st === 2) return; const t = this.now + delay; if (c.st === 1){ if (t < c.t){ c.t = t; c.how = how; } return; } c.st = 1; c.t = t; c.how = how; this.wait.push(c); }
  // остаётся ли кусок в раме, когда всё стекло посыпалось
  holds(c, k = 1){ if (c.f < 0.012) return false; const w = c.f / Math.sqrt(c.A + 1e-4), big = 1 / (1 + c.A * 5), base = c.fb > c.f * 0.4 ? 0.62 : c.ft > c.f * 0.4 ? 0.20 : 0.36; return this.rnd() < base * Math.min(1.4, w) * big * k; }
  /** Всё стекло сыплется: волной от места удара, верхние куски — позже, как гильотина. */
  fall(x, y, how, quick = 1){
    if (this.fell) return false; this.fell = true; const r = this.rnd, T = this.type; this.grow(1.4, T === TYPE.PLAIN ? 5.5 : 8);
    for (const c of this.cells) if (c && c.st === 0){ if (T === TYPE.SHEET ? r() < 0.35 && c.f > 0 : this.holds(c, T === TYPE.DICE ? 0.55 : 1)) continue; const d = Math.hypot(c.c[0] - x, c.c[1] - y), hang = c.ft > 0.05 && r() < 0.30; this.drop(c, quick * (T === TYPE.DICE ? 0.10 + d * 0.28 + 0.38 * r() * r() : 0.03 + d * 0.26 + 0.62 * Math.pow(r(), 2.2)) + (hang ? 0.5 + 2.1 * r() : 0), how); }
    return true;
  }
  /** Удар в точку. mode: 0 — пуля, 1 — тяжёлое, 2 — тело, 3 — взрыв. Возвращает 0 — мимо (там уже дыра), 1 — задело, 2 — всё посыпалось. */
  hit(x, y, dir, force, mode, small = false){
    const r = this.rnd, T = this.type, first = this.dmg === 0, how = {dir, force, mode, x, y}, rad = mode === 3 ? 1.5 * force : mode === 2 ? 0.55 : mode === 1 ? 0.17 : 0.035 + 0.035 * force, near = []; const on = this.at(x, y);
    for (const c of this.cells) if (c && c.st < 2 && (c === on || Math.hypot(c.c[0] - x, c.c[1] - y) - Math.sqrt(c.A) * 0.45 < rad)) near.push(c);
    if (!on && (mode < 2 || !near.length)) return 0;
    this.dmg += force * (mode === 0 ? 1 : mode === 1 ? 2.2 : 4);
    if (small){ this.grow(0.20 + 0.05 * this.dmg, 4); for (const c of near) if (c.r < 0.07) this.drop(c, 0.02 * r(), how); return 1; }      // лежачее окно под ногами: пробоина и трещины, но не провал
    for (const c of near) if (T !== TYPE.SHEET || mode > 1 || c.r < 0.045 || c.A < 0.004) this.drop(c, 0.015 * r() + (mode === 3 ? c.r * 0.03 : 0), how);
    if (T === TYPE.DICE){ if (first || !this.fell) this.fall(x, y, how); return first ? 2 : 1; }
    const lim = T === TYPE.SHEET ? 0.34 + 0.16 * this.dmg : 0.50 + 0.30 * this.dmg; if (lim > this.lim) this.grow(lim, first ? 6 : 4);
    if (this.dmg > (T === TYPE.SHEET ? 9 : 2.1)) return this.fall(x, y, how, mode > 1 ? 0.55 : 1) ? 2 : 1;
    if (T === TYPE.PLAIN) for (const c of this.cells) if (c && c.st === 0 && c.r > 0.03 && c.r < 0.42 && r() < 0.16 * force * (first ? 0.7 : 1.5)) this.drop(c, 0.10 + 0.9 * r(), how);
    return 1;
  }
  // куски, которые больше ни за что не держатся
  support(){
    const S = this.cells, ok = new Uint8Array(S.length), q = []; for (const c of S) if (c && c.st === 0 && c.f > 0.02){ ok[c.i] = 1; q.push(c); }
    while (q.length){ const c = q.pop(); for (let k = 0; k < c.nb.length; k++){ const d = S[c.nb[k]]; if (d && d.st === 0 && !ok[d.i] && c.nl[k] * this.R > 0.015){ ok[d.i] = 1; q.push(d); } } }
    for (const c of S) if (c && c.st === 0 && !ok[c.i]) this.drop(c, 0.02 + 0.30 * this.rnd(), {dir: null, force: 0, mode: 4, x: this.x, y: this.y});
  }
  /** Шаг времени; out(c) — кусок отвалился. Возвращает false, когда больше ничего не происходит. */
  tick(dt, out){
    this.now += dt; const F = this.front(); for (let i = this.wait.length - 1; i >= 0; i--){ const c = this.wait[i]; if (c.t > this.now || c.r > F + 0.02 && c.r < this.lim) continue; this.wait.splice(i, 1); c.st = 2; this.left--; this.loose = true; out(c); }
    if (this.loose){ this.loose = false; this.support(); }
    return this.wait.length > 0 || F < this.lim;
  }
  /** Давно разбитое окно: осталось то, что держится в раме. */
  old(){ this.lim = this.f0 = 1.4; this.dmg = 9; this.fell = true; for (const c of this.cells) if (c && !this.holds(c, 1.25)){ c.st = 2; this.left--; } for (;;){ this.support(); if (!this.wait.length) break; for (const c of this.wait){ c.st = 2; this.left--; } this.wait.length = 0; } return this; }
  /** Треснуло, но стоит. */
  web(lim){ this.lim = this.f0 = lim; this.dmg = 0.9; for (const c of this.cells) if (c && c.r < 0.045 && this.type === TYPE.PLAIN && this.rnd() < 0.6){ c.st = 2; this.left--; } return this; }
}
const seeded = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
/** Заготовки разбитых с самого начала окон: по нескольку на вид стекла, для рамы NOM; на своё окно ложатся растянутыми. old[type][k], web[type][k]. */
export function makeSets(pats){
  const Q = {w: NOM[0], h: NOM[1], u: [1, 0, 0], v: [0, 1, 0]}, one = (T, k, web) => { const r = seeded(1000 + T * 100 + k * 7 + (web ? 50 : 0)), b = new Break(Q, pats, T, (r() - 0.5) * 0.5, (r() - 0.5) * 0.7, r); web ? b.web(0.55 + 0.4 * r()) : b.old(); return b; };
  return {old: [0, 1, 2].map(T => [0, 1, 2, 3].map(k => one(T, k, false))), web: [0, 1].map(T => [0, 1, 2].map(k => one(T, k, true)))};
}
/** Какая заготовка у стекла p (st: 1 и 5 — разбито, 2 — в трещинах) и отражена ли она. */
export function setOf(p, sets){ const T = typeOf(p), h = (p.id * 2654435761 >>> 0), web = p.clear && p.st === 2, L = web ? sets.web[T === TYPE.DICE ? 1 : T] : sets.old[T]; return {b: L[h % L.length], flip: (h >>> 8) & 1 ? -1 : 1, k: h % L.length, web, T: web && T === TYPE.DICE ? 1 : T}; }
/** Заготовка → настоящий разлом этого стекла, чтобы по нему можно было стрелять дальше. */
export function fromSet(p, pats, sets, rnd = Math.random){
  const {b, flip} = setOf(p, sets), e = p.e || [[-p.w / 2, -p.h / 2], [-p.w / 2, p.h / 2], [p.w / 2, p.h / 2], [p.w / 2, -p.h / 2]], put = (x, y) => { const s = clamp(0.5 + flip * x / NOM[0], 0, 1), t = clamp(0.5 + y / NOM[1], 0, 1); return [0, 1].map(k => (e[0][k] * (1 - s) + e[3][k] * s) * (1 - t) + (e[1][k] * (1 - s) + e[2][k] * s) * t); };
  const n = Object.create(Break.prototype); Object.assign(n, {p, type: b.type, rnd, pat: b.pat, rot: b.rot, mir: b.mir * flip, flip, up: [p.u[1], p.v[1]], dmg: b.dmg, now: 0, f0: b.f0, t0: 0, lim: b.lim, spd: 1, fell: b.fell, wait: [], loose: false, left: b.left, whole: b.whole, R: b.R * Math.sqrt(p.w * p.h / NOM[0] / NOM[1])}); [n.x, n.y] = put(b.x, b.y); const Q = frame(p);
  n.cells = b.cells.map(c => { if (!c) return null; const q = {i: c.i, P: c.P.map(a => [...put(a[0], a[1]), a[2], a[3]]), nb: c.nb, nl: c.nl, st: c.st, r: c.r, t: 0, how: null}; measure(q); touch(q, Q, n.up); return q; }); return n;
}
