// Руки, ноги, крылья и голова отдельно от общего здоровья: у каждой части свой запас. Кончился — часть отлетает там, куда попали, падает по-настоящему (ragdoll.js) и остаётся лежать, а враг дерётся тем, что осталось.
// Общее здоровье не меняется: оторвать руку — это обезоружить, а не убить быстрее. Где что у модели — limb-data.js; как это выглядит — limb-view.js.
import {apply34} from './skel.js';
import {FAR, NONE} from './limb-data.js';
import {body, simulate, mat, qr} from './ragdoll.js';
import {add, sub, len, norm, clamp, clamp01, range} from './combat.js';

const UP = [0, 1, 0], sr = () => Math.random() * 2 - 1, KIDS = {0: 'arm', 1: 'arm', 2: 'leg', 3: 'leg', 4: 'wing', 5: 'wing'};
// запас части: [верхнее звено, нижнее]. 20 — один выстрел револьвера; в руку и ногу точное оружие бьёт в полтора раза сильнее
export const LIMB = {
  agnec: {arm: [138, 104], leg: [155, 120]},
  mage: {arm: [125, 92], leg: [152, 118]},
  archer: {arm: [78, 57], leg: [86, 67], wing: [65, 53]},
};
const WIN = [[0.30, 0.80], [0.16, 0.78]];                        // где на звене может пройти скол (доля длины): не на суставе

const ASH = 1.7;                                                // секунд истлевает тело
export function makeLimbs(G, LB){
  const parts = []; let MAX = 24, KEEP = 25; const fresh = () => Array.from({length: 7}, () => ({lo: -NONE, hi: NONE, crack: 0, at: 0})), tab = (kind, id) => LB.kinds[kind].limbs.find(l => l.id === id), segLen = (l, k) => l.id > 3 && k === 1 ? l.seg[1] + (l.seg[2] || 0) : l.seg[k];
  const L = {
    list: parts, LB, fresh, made: null, get max(){ return MAX; }, set(max, keep){ MAX = max; KEEP = keep; }, clear(){ parts.length = 0; }, tab,
    /** Новому врагу: целые части, свой список тел для попаданий. */
    init(e){ if (e.ready) return; e.ready = true; const C = LIMB[e.kind], k = e.giant ? 2 : 1; e.lim = e.lim || null; e.stumps = e.stumps || []; if (!C) return; e.L = {}; for (let id = 0; id < 6; id++) if (C[KIDS[id]] && tab(e.kind, id)) e.L[id] = {hp: C[KIDS[id]].map(x => x * k), max: C[KIDS[id]].map(x => x * k), lost: 0, crack: 0, show: 0, at: 0}; e.vols = e.K.vols.slice(); },
    /** Урон d пришёл: каким частям он достался. Возвращает true, если что-то оторвало. */
    hurt(e, H, d){
      this.init(e); if (!e.L || e.dead || e.gone || e.rising) return false; const T = []; if (H.limbs){ const k = d / Math.max(1e-6, H.amount); for (const [v, q, p] of H.limbs) if (v.limb !== undefined) T.push([v, q * k, p]); }
      else if (H.vol){ if (H.vol.limb !== undefined) T.push([H.vol, d, H.point]); else if (!H.vol.weak) spill(H.point, d); }
      else { const from = H.from || H.point, N = e.vols.map(v => [v, this.dist(e, v, from)]).sort((a, b) => a[1] - b[1]); if (H.from){ const l = N.filter(q => q[0].limb !== undefined); if (l[0]) T.push([l[0][0], d * 0.45, from]); if (l[1] && l[1][0].limb !== l[0][0].limb && l[1][1] < l[0][1] + 0.7 * e.scale) T.push([l[1][0], d * 0.24, from]); } else if (N[0] && N[0][1] < 0.22 && N[0][0].limb !== undefined) T.push([N[0][0], d, from]); }
      if (H.limbs) for (const [v, q, p] of H.limbs) if (v.limb === undefined && !v.weak) spill(p, q * d / Math.max(1e-6, H.amount));
      function spill(p, q){ let b = null, m = (e.hp < e.max * 0.5 ? 0.42 : 0.24) * e.scale; for (const v of e.vols) if (v.seg === 0){ const r = e.world(v.a), l = Math.hypot(r[0] - p[0], r[1] - p[1], r[2] - p[2]) - v.r * e.scale; if (l < m){ m = l; b = v; } } if (b) T.push([b, q * 0.32, p]); }      // попал в плечо или в таз у самой ноги — часть удара достаётся и ей
      // залп в упор рвёт ту часть, которой досталось больше всех; у побитого мрамор держится хуже
      if (H.limbs && H.amount >= 60 && T.length){ let b = 0; T.forEach((q, i) => { if (q[1] > T[b][1]) b = i; }); T[b][1] += d * 0.19; } const weak = (e.hp < e.max * 0.5 ? 1.5 : 1);
      let torn = false; for (const [v, q, p] of T){ const a = e.L[v.limb]; if (!a || !e.vols.includes(v)) continue; const s = this.along(e, v, p), n = a.max[v.seg]; a.hp[v.seg] -= q * weak * (H.precise && v.mult <= 1 ? 1.5 : 1); const k = clamp01(1 - a.hp[v.seg] / n); a.at = a.crack > 0.02 && a.seg === v.seg ? a.at + (s - a.at) * 0.35 : s; a.seg = v.seg; if (k > a.crack + 0.12 || a.crack === 0 && k > 0.05){ G.sfx.play('stonecrack', p, 0.35 + 0.45 * k, range(0.9, 1.15) / Math.sqrt(e.scale), 0.05); for (let i = 0; i < 1 + 3 * k; i++) G.gore.gib(p, [H.dir[0] * -2 + sr() * 2, 1.5 + 2 * Math.random(), H.dir[2] * -2 + sr() * 2], range(0.03, 0.08) * e.scale, 1); }
        a.crack = Math.max(a.crack * (a.hp[v.seg] > 0 ? 1 : 0), k); this.need(e); if (a.hp[v.seg] <= 0){ this.sever(e, v.limb, v.seg, s, H); torn = true; } }
      return torn;
    },
    need(e){ if (!e.lim) e.lim = fresh(); e.cut = 1; },
    dist(e, v, p){ const a = e.world(v.a), b = v.b ? e.world(v.b) : a, d = sub(b, a), l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], t = l > 1e-9 ? clamp01(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l) : 0; return len(sub(add(a, d, t), p)) - v.r * e.scale; },
    along(e, v, p){ const a = e.world(v.a), b = e.world(v.b), d = sub(b, a), l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2], t = l > 1e-9 ? clamp01(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / l) : 0; return v.s0 + (v.s1 - v.s0) * t; },
    /** Срез на месте s: {p — середина, d — наружу, r — радиус} в мире. M — функция «точка кости → мир». */
    end(kind, id, s, world, scale = 1){ const l = tab(kind, id), f = clamp((s - l.s0) / (l.s1 - l.s0) * 31, 0, 31), i = Math.round(f), T = l.T, o = i * 48, w = T[o + 15], k = (s - (l.s0 + (l.s1 - l.s0) * i / 31)), P = [T[o] + T[o + 4] * k, T[o + 1] + T[o + 5] * k, T[o + 2] + T[o + 6] * k], Q = [P[0] + T[o + 4] * 0.1, P[1] + T[o + 5] * 0.1, P[2] + T[o + 6] * 0.1], at = q => { const a = world({b: T[o + 7], p: q}), b = w > 0.01 ? world({b: T[o + 11], p: q}) : a; return [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w]; }, p = at(P); return {p, d: norm(sub(at(Q), p)), r: T[o + 3] * scale}; },
    /** Оторвать: id — часть, seg — звено, s — где попали. */
    sever(e, id, seg, s, H = null, quiet = false){
      this.init(e); this.need(e); const l = tab(e.kind, id), q = e.lim[id], a = e.L && e.L[id], base = seg ? l.seg[0] : 0, n = segLen(l, seg), W = WIN[seg], prev = q.hi; s = clamp(s, base + n * W[0], base + n * W[1]); if (s > prev - 0.05) return null;
      const lim = fresh(); lim.forEach((x, i) => { if (i !== id){ x.lo = NONE; x.hi = -NONE; } }); lim[id].lo = s; lim[id].hi = prev; const dir = H ? H.dir : [0, 0, 0], E = this.end(e.kind, id, s, x => e.world(x), e.scale), pow = H ? clamp(H.amount / 60, 0.4, 2.2) : 1, big = e.scale * (id > 1 && id < 4 ? 1.25 : 1);
      const P = this.spawn(e, lim, {v: add(add(dir.map(x => x * range(2.2, 3.6) * pow), E.d, range(0.6, 1.4)), UP, range(1.4, 2.8)), w: 4.5 + 3 * pow}); q.hi = s; q.crack = 0.55; q.at = s; if (a){ a.lost = seg ? Math.max(a.lost, 1) : 2; a.crack = a.show = 0; if (!seg) a.hp[1] = 0; }
      e.stumps = e.stumps.filter(x => x.id !== id); e.stumps.push({id, s, t: 0, next: 0.32, big}); e.vols = e.vols.map(v => { if (v.limb !== id) return v; if (v.s0 >= s) return null; if (v.s1 <= s) return v; const k = (s - v.s0) / (v.s1 - v.s0); return {...v, s1: s, b: {b: v.a.b, p: v.a.p.map((x, i) => x + (v.b.p[i] - x) * k)}, src: v}; }).filter(Boolean);
      this.burst(E, dir, big, e.blood); if (!quiet){ G.sfx.play(id > 1 && id < 4 || e.giant ? 'limbbig' : 'limbtear', E.p, 1.1, range(0.92, 1.08) / Math.sqrt(e.scale)); G.stat('limb', e); if (e.kind !== 'pawn') G.hitstop = Math.max(G.hitstop, 0.045); G.hero.addShake(0.10); } G.guns.offPart(e, q => this.gone(e, id, s, q)); if (e.onSever) e.onSever(id, seg, H); return P;
    },
    /** Точка q = {b, p} (из attach) уехала вместе с оторванной частью? */
    gone(e, id, s, q){ const g = LB.kinds[e.kind].groups.find(g => g.b.includes(q.b)); if (!g || g.l !== id) return false; const l = tab(e.kind, id); let k = 0, m = 1e9; for (let i = 0; i < 32; i++){ const o = i * 48, d = Math.hypot(l.T[o] - q.p[0], l.T[o + 1] - q.p[1], l.T[o + 2] - q.p[2]); if (d < m){ m = d; k = i; } } return g.s0 >= s || l.s0 + (l.s1 - l.s0) * k / 31 >= s; },
    /** Кровь и каменная крошка в миг отрыва. */
    burst(E, dir, k, bl = 1){
      const g = G.gore, near = len(sub(E.p, G.hero.eye)) < 26; g.spray(E.p, E.d, 26 * k * bl, 7.5, 0.42, 0.055, 1.2); g.spray(E.p, add(E.d.map(x => -x * 0.4), UP, 0.7), 12 * k * bl, 4.5, 0.8, 0.045); if (len(dir) > 0.1){ g.spray(E.p, dir, 18 * k * bl, 9, 0.35, 0.05, 1.2); g.behind(E.p, dir, 0.75 * k, 6); }
      for (let i = 0; i < (near ? 9 : 4) * k; i++) g.gib(add(E.p, [sr(), sr(), sr()], E.r * 0.8), [E.d[0] * 2 + dir[0] * 2 + sr() * 3, range(1, 4.5), E.d[2] * 2 + dir[2] * 2 + sr() * 3], range(0.045, 0.13) * k, 1); for (const n of ['meat3', 'shell3', 'shell2']) g.organ(n, E.p, [E.d[0] * 2.4 + dir[0] * 2 + sr() * 2, range(2, 4.5), E.d[2] * 2.4 + dir[2] * 2 + sr() * 2], 0.8 * k, n[0] === 'm' ? 1 : 0);
      g.puff(E.p, 0.10 * k, 0.95 * k, [0.44, 0.014, 0.012], 0.85, 0.5, [E.d[0], 0.5, E.d[2]]); g.puff(E.p, 0.14 * k, 1.1 * k, [0.70, 0.66, 0.62], 0.5, 0.6, [dir[0] * 1.4, 0.8, dir[2] * 1.4]);
    },
    // ---------------------------------------------------------------- отлетевшие куски
    /** Кусок модели врага e: lim — что от неё осталось. o: v — скорость, w — кувырок. */
    spawn(e, lim, o = {}){
      const K = LB.kinds[e.kind], S = e.K.S, nb = S.nb, M = e.poser.M, sc = e.scale, C = Math.cos(e.yaw), Sn = Math.sin(e.yaw), W = new Float32Array(nb * 12), R = [[C * sc, 0, -Sn * sc, -e.p[0]], [0, sc, 0, e.p[1] + e.lift], [Sn * sc, 0, C * sc, e.p[2]]];
      for (let b = 0; b < nb; b++) for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) W[b * 12 + r * 4 + c] = R[r][0] * M[b * 12 + c] + R[r][1] * M[b * 12 + 4 + c] + R[r][2] * M[b * 12 + 8 + c] + (c === 3 ? R[r][3] : 0);
      const at = (b, p) => apply34(W, b * 12, p, [0, 0, 0]), G0 = K.groups, live = G0.map(g => { const q = lim[g.l], a = Math.max(g.s0, q.lo), b = Math.min(g.s1 > FAR ? g.s0 + 0.3 : g.s1, q.hi), n = (g.s1 > FAR ? g.s0 + 0.3 : g.s1) - g.s0; return q.lo < q.hi && b - a > Math.max(0.02, n * 0.36); });
      const of = G0.map(() => -1), B = [], J = [], owner = (id, s) => { let k = -1, m = 1e9; G0.forEach((g, i) => { if (!live[i] || g.l !== id) return; const d = s < g.s0 ? g.s0 - s : s > g.s1 ? s - g.s1 : 0; if (d < m){ m = d; k = i; } }); return k; }; let mass = 0; G0.forEach((g, i) => { if (!live[i]) return; const q = lim[g.l], P = []; for (const [x, y, z, r, s] of g.pts) if (s > q.lo - 0.02 && s < q.hi + 0.02) P.push([...at(g.r, [x, y, z]), r * sc]);
        for (const [s, side] of [[q.lo, -1], [q.hi, 1]]) if (s > -1 && s < FAR && owner(g.l, s) === i){ const x = this.end(e.kind, g.l, s, w => at(w.b, w.p), sc); if (g.l === 6){ for (let k = 0; k < 4; k++) P.push([x.p[0] + Math.cos(k * 1.571 + 0.7) * x.r * 0.85, x.p[1], x.p[2] + Math.sin(k * 1.571 + 0.7) * x.r * 0.85, 0.03 * sc]); } else P.push([...x.p, x.r * 0.9]); }
        if (P.length < 2) P.push([P[0] ? P[0][0] + 0.05 : 0, P[0] ? P[0][1] : 0, P[0] ? P[0][2] : 0, 0.04]); const m = g.m * sc * sc * sc * 10; mass += m; of[i] = B.length; B.push(body(P, m)); });
      if (!B.length) return null;
      // мёртвые звенья едут вместе с ближайшим живым
      const near = i => { let k = i; while (k >= 0){ if (live[k]) return of[k]; k = G0[k].p; } const q = [i]; while (q.length){ const a = q.shift(); if (live[a]) return of[a]; G0.forEach((g, j) => { if (g.p === a) q.push(j); }); } return 0; }; const own = new Int16Array(nb).fill(0); G0.forEach((g, i) => { const k = near(i); for (const b of g.b) own[b] = k; });
      G0.forEach((g, i) => { if (!live[i] || g.p < 0 || !live[g.p]) return; const j = at(g.r, g.j), a = B[of[g.p]], b = B[of[i]], ow = at(G0[g.p].r, g.j), m = [(j[0] + ow[0]) / 2, (j[1] + ow[1]) / 2, (j[2] + ow[2]) / 2]; J.push({a: of[g.p], b: of[i], la: sub(m, a.x), lb: sub(m, b.x), max: g.n[0] === 'w' ? 0.55 : g.n === 'head' ? 0.6 : g.n === 'chest' ? 0.7 : /^(ha|ft)/.test(g.n) ? 0.75 : 0.95}); });
      const v = o.v || [0, 0, 0], ev = e.wasV || [0, 0, 0], w = o.w || 5, ax = o.ax || norm([sr(), sr() * 0.5, sr()]), c0 = [0, 0, 0]; for (const b of B) for (let i = 0; i < 3; i++) c0[i] += b.x[i] / B.length; for (const b of B){ const r = sub(b.x, c0), a = ax.map(x => x * w); b.v = [-(v[0] + ev[0] * 0.5) + a[1] * r[2] - a[2] * r[1], v[1] + a[2] * r[0] - a[0] * r[2], v[2] + ev[2] * 0.5 + a[0] * r[1] - a[1] * r[0]]; b.w = a.map(x => x + sr() * w * 0.35); }
      const ends = []; for (let id = 0; id < 7; id++) for (const [k, side] of [['lo', -1], ['hi', 1]]){ const s = lim[id][k]; if (lim[id].lo >= lim[id].hi || s < -1 || s >= FAR) continue; const x = this.end(e.kind, id, s, q => at(q.b, q.p), sc), i = owner(id, s), b = i < 0 ? 0 : of[i]; ends.push({b, l: sub(x.p, B[b].x), d: x.d.map(q => q * side), r: x.r}); }
      const P = {kind: e.kind, W, own, B, J, ends, lim, M: new Float32Array(W), p: [0, 0, 0], lift: 0, scale: 1, yaw: 0, flash: 0, max: 100, hp: 55, born: 0, sun: e.sun, sky: e.sky, t: 0, still: 0, rest: false, land: false, hot: 0, soon: false, onHit: null, bound: 0.5, c: [0, 0, 0], drip: 0, chk: 0.6, was: null, pool: 0, slide: 0, life: KEEP * range(0.94, 1.08), ash: 0, dust: 0, n: 0, big: B.length > 4, m: mass};
      this.pose(P); parts.push(P); if (this.made) this.made.push(P); let more = parts.length - MAX; for (const q of parts){ if (more <= 0) break; if (!q.ash) q.life = Math.min(q.life, q.t); more--; } while (parts.length > MAX * 1.4){ let k = parts.findIndex(q => q.rest && !this.seen(q)); if (k < 0) k = 0; parts.splice(k, 1); } return P;      // тесно — самые старые истлевают раньше срока
    },
    seen(P){ const h = G.hero, v = sub(P.c, h.eye), l = len(v); return l < 3 || l < 60 && (v[0] * h.fwd[0] + v[1] * h.fwd[1] + v[2] * h.fwd[2]) / l > 0.45; },
    pose(P){ const T = P.B.map(b => mat(b, new Float32Array(12))), W = P.W, M = P.M, n = P.own.length; for (let b = 0; b < n; b++){ const t = T[P.own[b]], o = b * 12; for (let r = 0; r < 12; r += 4) for (let c = 0; c < 4; c++) M[o + r + c] = t[r] * W[o + c] + t[r + 1] * W[o + 4 + c] + t[r + 2] * W[o + 8 + c] + (c === 3 ? t[r + 3] : 0); } let x = 0, y = 0, z = 0; for (const b of P.B){ x += b.x[0]; y += b.x[1]; z += b.x[2]; } const k = 1 / P.B.length; P.c = [-x * k, y * k, z * k]; let R = 0; for (const b of P.B) R = Math.max(R, Math.hypot(b.x[0] + P.c[0], b.x[1] - P.c[1], b.x[2] - P.c[2]) + b.size); P.bound = R; },
    /** Взрыв рядом: лежащие куски подбрасывает. */
    push(p, R, f){ for (const P of parts){ if (P.ash) continue; let on = false; for (const b of P.B){ const d = [b.x[0] + p[0], b.x[1] - p[1], b.x[2] - p[2]], l = len(d); if (l > R) continue; const k = f * (1 - l / R), u = norm([d[0], Math.max(0, d[1]) + 0.6 * l + 0.2, d[2]]); for (let i = 0; i < 3; i++){ b.v[i] += u[i] * k; b.w[i] += sr() * k * 1.2; } on = true; } if (on){ P.rest = false; P.still = 0; P.n = Math.min(P.n, 1); } } },
    ray: (o, d, l) => { const W = G.rays.ray([-o[0], o[1], o[2]], [-d[0], d[1], d[2]], l); return W ? {t: W.t, n: [-W.n[0], W.n[1], W.n[2]]} : null; },
    // ---------------------------------------------------------------- каждый кадр
    tick(dt){
      if (dt <= 0) return; for (const e of G.enemies) if (e.stumps && e.stumps.length || e.lim) this.wounds(e, dt);
      for (let i = parts.length - 1; i >= 0; i--){
        const P = parts[i]; P.t += dt; if (P.hot) P.born = Math.max(0, P.born - dt * P.hot); if (P.t > P.life && (P.ash > 0 || P.rest || P.soon || P.t > P.life + 4)){ P.ash += dt / ASH; if (P.ash >= 1 || !this.seen(P)){ parts.splice(i, 1); continue; } P.born = 2 + P.ash; this.dust(P, dt); continue; }      // истлевает весь сразу и пропадает
        if (P.rest){ if (P.pool < 3 && P.t > P.pools[P.pool]) this.puddle(P); continue; }
        const r = simulate(P.B, P.J, Math.min(dt, 0.034), this.ray, G.frame + i); this.pose(P); if (P.c[1] < -40){ parts.splice(i, 1); continue; }
        if (r.hit > 1.6 && P.onHit && P.onHit([-r.at[0], r.at[1], r.at[2]], r.hit)) P.onHit = null;
        if (r.hit > 1.6 && P.n < 5 && P.t > (P.last || 0) + 0.09){ P.last = P.t; P.n++; const p = [-r.at[0], r.at[1], r.at[2]], v = Math.min(1, r.hit / 8); G.sfx.play(P.m > 6 ? 'limbfallbig' : 'limbfall', p, (P.n === 1 ? 0.95 : 0.55) * v + 0.1, range(0.9, 1.12), 0.05); if (P.n < 3){ G.gore.puff(p, 0.10, 0.75 * (0.6 + v), [0.52, 0.47, 0.43], 0.4, 0.5, [0, 0.4, 0]); for (let k = 0; k < 3 * v; k++) G.gore.gib(p, [sr() * 1.6, range(1, 2.6), sr() * 1.6], range(0.03, 0.07), 1); } }
        // кровь: в полёте хлещет с оторванного конца, на полу мажет
        P.drip -= dt; for (const e of P.ends){ const b = P.B[e.b], q = qr(b.q, e.l), d = qr(b.q, e.d), p = [-(b.x[0] + q[0]), b.x[1] + q[1], b.x[2] + q[2]], v = [-b.v[0], b.v[1], b.v[2]], s = len(v); e.p = p; if (P.t < 2.4 && P.drip <= 0){ const k = 1 - P.t / 2.6; for (let j = 0; j < (P.t < 0.5 ? 2 : 1); j++) G.gore.drop(p, [v[0] * 0.35 + -d[0] * 2.4 * k + sr() * 0.7, v[1] * 0.3 + d[1] * 2.4 * k + 0.4, v[2] * 0.35 + d[2] * 2.4 * k + sr() * 0.7], range(0.018, 0.045), Math.random() < 0.6 ? 1 : 0); }
          if (b.vn && s > 0.9 && (e.sl = (e.sl || 0) + s * dt) > 0.22 && P.slide < 22){ e.sl = 0; P.slide++; const n = b.vn[0][1].n; G.gore.mark([p[0], p[1] - e.r * 0.9 + 0.02, p[2]], [-n[0], n[1], n[2]], e.r * range(1.1, 1.8), 0, G.gore.time, 1.8, G.gore.along ? G.gore.along([-n[0], n[1], n[2]], v) : 0); } } if (P.drip <= 0) P.drip = 0.035 + P.t * 0.05;
        let mv = 0; for (const b of P.B) mv = Math.max(mv, len(b.v) + 0.25 * len(b.w)); P.still = mv < 0.30 ? P.still + dt : 0; if ((P.chk -= dt) <= 0){ if (P.was && len(sub(P.c, P.was)) < 0.10 && P.t > 1.4) P.still = 1; P.was = P.c.slice(); P.chk = 0.6; } if (P.still > 0.30 || P.t > 7 && mv < 1.5){ P.rest = true; P.pool = 0; P.pools = [P.t + 0.1, P.t + 0.7, P.t + 1.7]; }
      }
    },
    /** Над истлевающим — лёгкая пыль и последние крошки. */
    dust(P, dt){ if ((P.dust -= dt) > 0 || len(sub(P.c, G.hero.eye)) > 26) return; P.dust = 0.30 / Math.sqrt(P.B.length); const b = P.B[Math.floor(Math.random() * P.B.length)], p = [-b.x[0] + sr() * b.size * 0.6, b.x[1] + sr() * b.size * 0.3, b.x[2] + sr() * b.size * 0.6]; G.gore.puff(p, 0.06, range(0.30, 0.55), [0.74, 0.70, 0.66], 0.15 * Math.sin(P.ash * 3.1), range(0.7, 1.1), [sr() * 0.18, range(0.25, 0.55), sr() * 0.18]); if (Math.random() < 0.6) G.gore.drop(p, [sr() * 0.5, range(0.2, 0.9), sr() * 0.5], range(0.006, 0.013), 0, 1); },
    /** Лужа натекает под срезом. */
    puddle(P){ const k = P.pool++; for (const e of P.ends){ if (!e.p) continue; const g = G.rays.ground(e.p[0], e.p[1], e.p[2], -999, 0.15, 1.2); if (g < -900 || e.p[1] - g > 0.8) continue; G.gore.mark([e.p[0] + sr() * 0.06, g, e.p[2] + sr() * 0.06], UP, (0.16 + 0.15 * k) * (0.7 + e.r * 5), 0, G.gore.time, 1.2); } },
    /** Раненый: трещины ползут, культя бьёт кровью в такт сердцу и слабеет. */
    wounds(e, dt){
      if (e.L && e.lim && !e.dying) for (const id in e.L){ const a = e.L[id], q = e.lim[id]; a.show += (a.crack - a.show) * Math.min(1, dt * 14); if (a.crack > 0){ q.crack = a.show; q.at = a.at; } else if (q.hi < FAR){ q.at = q.hi; q.crack = 0.55; } }
      for (const s of e.stumps){ s.t += dt; s.next -= dt; const near = len(sub(e.p, G.hero.eye)) < 40; if (s.t < 0.5 && Math.random() < dt * 40){ const E = this.end(e.kind, s.id, s.s, x => e.world(x), e.scale); G.gore.spray(E.p, E.d, 3, 6, 0.3, 0.05); } if (s.next > 0) continue; const f = Math.max(0.12, 1 - s.t / 7); s.next = 0.72 + 0.05 * s.t; if (!near) continue; const E = this.end(e.kind, s.id, s.s, x => e.world(x), e.scale), n = Math.round((3 + 9 * f) * (s.big || 1)); G.gore.spray(E.p, add(E.d, UP, 0.25), n, 2.2 + 4.2 * f, 0.22, 0.046, 1.1); if (f > 0.5) G.gore.puff(E.p, 0.05, 0.4, [0.44, 0.014, 0.012], 0.6 * f, 0.35, E.d.map(x => x * 1.5)); }
    },
    // ---------------------------------------------------------------- смерть: тело распадается на свои настоящие части
    /** n — сколько кусков можно, push — куда несёт, up и w — насколько подбрасывает и кувыркает (0 — осыпается вниз). head — голову разнесло. Рассыпались все разом — настоящие куски только у первых семи. */
    shatter(e, o = {}){
      if (!LB.kinds[e.kind] || !e.poser) return 0; if (this.fr !== G.frame){ this.fr = G.frame; this.nf = 0; } if (++this.nf > 7) return 0; const K = LB.kinds[e.kind], lim = (e.lim || fresh()).map(q => ({...q})), T = tab(e.kind, 6), has = id => K.limbs.some(l => l.id === id), can = Math.min(o.n || 6, Math.max(1, Math.round(MAX * 0.6))), push = o.push || [0, 0, 0], c = e.center, all = [], off = () => { const f = fresh(); f.forEach(q => { q.lo = NONE; q.hi = -NONE; }); return f; };
      const cutAt = (id, s, keep = true) => { const l = tab(e.kind, id), q = lim[id]; if (s >= q.hi - 0.06 || s <= q.lo) return; const f = off(); f[id] = {lo: s, hi: q.hi, crack: 0.5, at: s}; if (keep) all.push([f, 'limb']); q.hi = s; q.crack = 0.5; q.at = s; }, rs = (id, seg) => { const l = tab(e.kind, id); return (seg ? l.seg[0] : 0) + segLen(l, seg) * range(WIN[seg][0], WIN[seg][1]); };
      const J = o.hit; let left = can - 1; if (J && has(J.id) && left > 0){ cutAt(J.id, clamp(J.s, (J.seg ? tab(e.kind, J.id).seg[0] : 0) + segLen(tab(e.kind, J.id), J.seg) * WIN[J.seg][0], (J.seg ? tab(e.kind, J.id).seg[0] : 0) + segLen(tab(e.kind, J.id), J.seg) * WIN[J.seg][1])); left--; }
      const waist = T.seg[0] * range(0.80, 1.12), neck = T.seg[2] + (T.seg[3] - T.seg[2]) * range(0.55, 0.8), split = left > 0 && Math.random() < (o.waist ?? 0.85); if (split) left--;
      if (o.head) cutAt(6, neck, false); else if (left > 0 && Math.random() < (o.neck ?? 0.5)){ const n0 = all.length; cutAt(6, neck); if (all.length > n0){ all[n0][1] = 'head'; left--; } }
      for (const id of [0, 1, 2, 3, 4, 5].sort(() => Math.random() - 0.5)) if (has(id) && lim[id].hi > FAR && left > 0 && Math.random() < (o.p ?? 0.55)){ cutAt(id, rs(id, Math.random() < 0.6 ? 0 : 1)); left--; }
      if (split){ const lo = lim.map(q => ({...q})), up = lim.map(q => ({...q})); lo[6] = {lo: lim[6].lo, hi: waist, crack: 0.5, at: waist}; up[6] = {lo: waist, hi: lim[6].hi, crack: 0.5, at: waist}; for (const i of [0, 1, 4, 5]){ lo[i].lo = NONE; lo[i].hi = -NONE; } for (const i of [2, 3]){ up[i].lo = NONE; up[i].hi = -NONE; } all.push([lo, 'low'], [up, 'top']); } else all.push([lim, 'body']);
      for (const [f, w] of all){ const m = w === 'low' ? 0.55 : w === 'top' ? 0.9 : w === 'body' ? 0.6 : 1.15, id = f.findIndex(q => q.lo < q.hi), l = w === 'limb' || w === 'head' ? this.end(e.kind, id, f[id].lo, x => e.world(x), e.scale).p : add(c, UP, w === 'low' ? -0.5 : 0.5), u = norm(add(sub(l, add(c, UP, -0.3)), [sr(), sr(), sr()], 0.25)), k = range(2.2, 4.8) * m * (o.pow || 1); this.spawn(e, f, {v: [u[0] * k + push[0] * m, (Math.abs(u[1]) * k * 0.5 + range(1.6, 4.2) * m) * (o.up ?? 1) + push[1], u[2] * k + push[2] * m], w: range(3, 8) * m * (o.w ?? 1)}); }
      return all.length;
    },
  };
  return L;
}
