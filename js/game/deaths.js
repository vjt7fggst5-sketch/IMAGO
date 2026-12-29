// Своя смерть под каждое оружие. Коротко: мелкие умирают сразу или за треть секунды, крупные — не дольше шести десятых. Урон и соседей не трогает: враг уже мёртв (dead), лечилки уже выпали, здесь только то, как он падает.
// H.by — чем убит (ставят weapons.js, chain.js, city.js, cars.js). Нет записи в BOOK, далеко, тесно или идёт обвал из многих тел — смерть обычная или без задержки. Куски — настоящие части модели (limbs.js). Перенос в Unity — Scripts/Enemies/Deaths.cs.
import {FAR, NONE} from './limb-data.js';
import {E, PAL} from './fx.js';
import {SHELLS} from './anatomy.js';
import {add, sub, dot, cross, len, norm, clamp, clamp01, range, smooth} from './combat.js';

const UP = [0, 1, 0], sr = () => Math.random() * 2 - 1, mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], ARMS = [0, 1], LEGS = [2, 3], WINGS = [4, 5];
const AMBER = [[1, 0.95, 0.72], [1, 0.50, 0.08]], VIOLET = [[1, 0.84, 1], [0.78, 0.14, 0.95]], CYAN = [[0.80, 0.97, 1], [0.12, 0.62, 1]], STEAM = [0.74, 0.70, 0.67], DUST = [0.66, 0.62, 0.58];

export function makeDeaths(G){
  const L = G.limb, g = G.gore; if (!L) return null; let rush = 0, was = 0;
  const at = (e, id, s) => L.end(e.kind, id, s, q => e.world(q), e.scale), T6 = e => L.tab(e.kind, 6).seg, llen = (e, id) => L.tab(e.kind, id).s1, copy = q => q.map(x => ({...x})), none = () => L.fresh().map(q => ({...q, lo: NONE, hi: -NONE}));
  const neckAt = e => { const q = T6(e); return q[2] + (q[3] - q[2]) * 0.62; }, whole = (e, id) => e.lim[id].lo < e.lim[id].hi && e.lim[id].hi > FAR, has = (e, id) => L.LB.kinds[e.kind].limbs.some(l => l.id === id);
  const tip = d => { const l = Math.hypot(d[0], d[2]) || 1; return [d[2] / l, 0, d[0] / l]; };      // ось, вокруг которой тело валится в сторону d (в осях падения x — наоборот)
  const say = (n, e, v = 1, p = 1) => G.sfx.play(n, e.center, v, p * range(0.94, 1.06) / Math.sqrt(e.scale), 0.04), near = e => len(sub(e.center, G.hero.eye)) < 30;

  // ---------------------------------------------------------------- из чего складываются смерти
  /** Мраморная крошка: n осколков из точки p в сторону d. */
  function chips(p, d, n, v = 3, r = 0.12, k = 1){ n = Math.round(n * (G.coarse ? 0.6 : 1)); for (let i = 0; i < n; i++) g.gib(add(p, [sr(), sr(), sr()], r), [d[0] * v + sr() * v * 0.6, d[1] * v + range(0.3, 1) * v * 0.6, d[2] * v + sr() * v * 0.6], range(0.04, 0.12) * k, 1); }
  /** На каком месте хребта пришлось попадание: там и разойдётся. */
  function height(e, p){ const q = T6(e), a = q[0] * 0.82, b = q[1] * 1.06; let m = 1e9, s = a; for (let i = 0; i <= 8; i++){ const x = a + (b - a) * i / 8, l = Math.abs(at(e, 6, x).p[1] - p[1]); if (l < m){ m = l; s = x; } } return clamp(s + sr() * 0.03 * e.scale, a, b); }
  /** Трещины на части: место и сила. */
  const crack = (e, id, s, k) => { const q = e.lim[id]; if (q.lo < q.hi){ q.at = Math.min(s, q.hi); q.crack = Math.max(q.hi < FAR ? 0.5 : 0, k); } };
  const crackAll = (e, k) => { crack(e, 6, T6(e)[1], k); for (const id of [0, 1, 2, 3, 4, 5]) if (has(e, id)) crack(e, id, llen(e, id) * 0.45, k); };
  /** Тело, как есть, валится: v — куда несёт, d — куда опрокидывается, w — как сильно. */
  function limp(e, v, d, w = 1.4){ const P = L.spawn(e, copy(e.lim), {v, w, ax: tip(d)}); if (P && e.giant) P.onHit = p => { thud(p, 1.5); return true; }; return P; }
  function thud(p, k){ for (let i = 0; i < 7; i++){ const a = i * 0.9; g.puff([p[0] + Math.cos(a) * 0.5 * k, p[1] + 0.1, p[2] + Math.sin(a) * 0.5 * k], 0.25 * k, 1.5 * k, DUST, 0.5, range(0.5, 0.8), [Math.cos(a) * 1.6, 0.4, Math.sin(a) * 1.6]); } G.sfx.play('bodyfall', p, 0.95, 0.85 / Math.sqrt(k)); const l = len(sub(G.hero.feet, p)); if (l < 18) G.hero.addShake(0.24 * k * (1 - l / 18)); }
  /** Рана на упавшем целом теле: с неё капает, под ней натекает лужа. */
  function wound(P, p, d, r = 0.10){ if (!P) return; const x = [-p[0], p[1], p[2]]; let b = 0, m = 1e9; P.B.forEach((q, i) => { const l = len(sub(q.x, x)) - q.size * 0.5; if (l < m){ m = l; b = i; } }); P.ends.push({b, l: sub(x, P.B[b].x), d: [-d[0], d[1], d[2]], r}); }
  /** Голову разнесло. */
  function pop(e, d){
    const s = neckAt(e), q = e.lim[6]; if (!whole(e, 6)) return; const p = at(e, 6, s).p, k = e.scale; q.hi = s; q.at = s; q.crack = 0.5; e.stumps.push({id: 6, s, t: 0, next: 0.25, big: 0.8 * k}); const c = add(p, UP, 0.16 * k);
    for (const [n, soft] of [['brain', 1], ['eye', 1], ['eye', 1], [SHELLS[0], 0], [SHELLS[1], 0], [SHELLS[2], 0]]) g.organ(n, c, [d[0] * range(2, 6) + sr() * 2, range(1.5, 4.5), d[2] * range(2, 6) + sr() * 2], 0.85 * Math.pow(k, 0.6), soft); chips(c, d, 9, 4, 0.12 * k, k); g.spray(c, d, 26, 9, 0.4, 0.05, 1.2); g.spray(c, UP, 14, 5, 0.6, 0.045); g.puff(c, 0.16 * k, 1.1 * k, [0.42, 0.014, 0.012], 0.85, 0.45, [d[0] * 2, 0.6, d[2] * 2]);
  }
  /** Голову срезало: летит сама по себе, из шеи бьёт. */
  function behead(e, v, w = 7){ const s = neckAt(e), q = e.lim[6]; if (!whole(e, 6)) return null; const f = none(); f[6] = {lo: s, hi: q.hi, crack: 0.5, at: s}; const P = L.spawn(e, f, {v, w}); q.hi = s; q.at = s; q.crack = 0.5; e.stumps.push({id: 6, s, t: 0, next: 0.1, big: 1.1 * e.scale}); return P; }
  /** Отделить руку, ногу или крыло на месте s. */
  function off(e, id, s, v, w = 6){ if (!has(e, id) || !whole(e, id)) return null; const q = e.lim[id], f = none(); f[id] = {lo: s, hi: q.hi, crack: 0.5, at: s}; const P = L.spawn(e, f, {v, w}); q.hi = s; q.at = s; q.crack = 0.5; return P; }
  /** Низ и верх врозь по месту s: списки того, что осталось каждому. */
  function parted(e, s){ const lo = copy(e.lim), up = copy(e.lim), q = e.lim[6]; lo[6] = {lo: q.lo, hi: s, crack: 0.5, at: s}; up[6] = {lo: s, hi: q.hi, crack: 0.5, at: s}; for (const i of [0, 1, 4, 5]){ lo[i].lo = NONE; lo[i].hi = -NONE; } for (const i of LEGS){ up[i].lo = NONE; up[i].hi = -NONE; } return [lo, up]; }
  /** Осыпаться на настоящие куски; возвращает их, чтобы раскалить или поджечь. */
  function crumble(e, o){ const M = L.made = []; L.nf = Math.min(L.nf - 1, 6); e.shatter(o.H || {dir: [0, 0, 0]}, {...o, n: G.coarse ? Math.max(2, o.n - 1) : o.n}); L.made = null; return M; }
  const glow = (P, k, rate) => { if (P){ P.born = k; P.hot = rate; } return P; };
  /** Хозяин ещё жив этой смертью — для эффектов. */
  const during = (e, S, fn) => G.fx.tie(() => e.dying === S && !e.gone, fn);
  const kneel = e => { const c = e.K.clips.knee; if (c && !e.low) e.poser.play(c, 0.07, 1.25, true); };
  /** Точки на теле: для игл, разрядов, пара. */
  function spots(e, n){ const A = []; for (let i = 0; i < n * 3 && A.length < n; i++){ const id = i % 5 < 2 ? 6 : Math.floor(Math.random() * 6); if (!has(e, id)) continue; const q = e.lim[id], hi = Math.min(q.hi, id === 6 ? T6(e)[3] : llen(e, id) * 0.95); if (q.lo >= q.hi || hi < 0.1) continue; const x = at(e, id, range(0.08, 0.98) * hi), r = norm(cross(x.d, norm([sr(), sr(), sr() + 0.01]))); A.push({p: add(x.p, r, x.r * 0.8), d: r}); } return A; }

  // ---------------------------------------------------------------- книга смертей. T — сколько длится [мелкий, крупный]; stand — только стоя; S: e, H, d — куда бьёт (по земле), k — доля времени, big, far
  const BOOK = {
    // пистолет: дыра во лбу, голова лопается, тело валится целым
    sokol: {T: [0, 0.42],
      start(e, S){ if (S.head && S.big) crack(e, 6, T6(e)[3], 1); if (!S.head) crack(e, 6, height(e, S.p), 0.55); if (S.big) kneel(e); },
      step(e, S){ e.animate(S.dt); if (S.head && S.t > 0.12 && !S.f){ S.f = 1; pop(e, S.H.dir); say('headshot', e, 0.8, 0.9); } },
      end(e, S){ if (S.head) pop(e, S.H.dir); const P = limp(e, add(mul(S.d, S.big ? 0.9 : 2.4), UP, S.big ? 0.2 : 0.9), S.d, S.big ? 1.0 : 2.4); if (!S.head){ wound(P, S.p, S.H.dir); g.spray(S.p, S.H.dir, 16, 7, 0.4, 0.05, 1.2); } chips(S.head ? at(e, 6, neckAt(e)).p : S.p, S.d, S.big ? 6 : 4, 2.5); }},
    // игломёт: иглы прорастают изнутри, статуя застыла — и осыпалась
    igla: {T: [0.24, 0.36],
      start(e, S){ const A = spots(e, S.big ? 24 : 15), z = e.scale, s = Math.random() * 90; say('stonecrack', e, 0.7, 1.2); during(e, S, (b, t) => A.forEach((q, i) => { const k = smooth((t - 0.10 * E.rnd(s + i)) / 0.10), l = (0.38 + 0.36 * E.rnd(s + i * 3)) * z * k; if (k <= 0) return; b.spark(add(q.p, q.d, l), q.d, l, 0.030 * z, 0.05, AMBER[0], AMBER[1], 1.6); b.sprite(q.p, 0.20 * z, E.K.GLOW, 0, 0, 0.8 * k, AMBER[0], AMBER[1]); })); S.A = A; },
      step(e, S){ crackAll(e, smooth(S.k * 1.5)); },
      end(e, S){ for (const q of (S.A || spots(e, 6)).slice(0, G.coarse ? 5 : 9)) G.fx.sparks(q.p, q.d, AMBER, 3, 6, 0.4); crumble(e, {n: S.big ? 6 : 3, pow: 0.45, up: 0.25, w: 0.5, waist: 0.9, neck: 0.4, p: 0.7, push: mul(S.d, 0.6)}); e.gibs(S.big ? 14 : 5, e.scale, [0, 0.5, 0], 0.5, 1); chips(e.center, UP, S.big ? 12 : 6, 2.4, 0.3 * e.scale, e.scale); say('shatter', e, S.big ? 0.7 : 0.45, 1.15); }},
    // электропистолет: выгибает и трясёт, в трещинах разряды, мрамор лопается по швам
    razryad: {T: [0.22, 0.40],
      start(e, S){ e.stunned = 1; const s = Math.random() * 90, n = S.big ? 5 : 3; let f0 = -1, A = []; during(e, S, (b, t) => { const f = Math.floor(t * 22); if (f !== f0){ f0 = f; A = spots(e, n * 2); } for (let i = 0; i + 1 < A.length; i += 2){ b.ribbon(E.boltPath(A[i].p, add(A[i + 1].p, A[i + 1].d, 0.12), s + f + i, 0.30, 3), () => 0.055 * e.scale, E.K.BOLT, 0.1, i * 0.2, 1.1, VIOLET[0], VIOLET[1]); b.sprite(A[i].p, 0.34 * e.scale, E.K.GLOW, 0, 0, 0.7, VIOLET[0], VIOLET[1]); } }); say('zaphit', e, 0.8, 0.9); },
      step(e, S){ if ((S.j = (S.j || 0) - S.dt) <= 0){ S.j = 0.055; e.poser.life.hit(e.toModel(at(e, 6, T6(e)[1]).p), e.toModel(norm([sr(), 0.5, sr()]), true), S.big ? 13 : 18); } e.animate(S.dt); crackAll(e, smooth(S.k * 1.2)); },
      end(e, S){ e.stunned = 0; const c = e.center; for (let i = 0; i < 3; i++) g.puff(add(c, [sr(), sr(), sr()], 0.3 * e.scale), 0.2, 1.3 * e.scale, STEAM, 0.35, range(0.6, 1), [0, 1.1, 0]); G.fx.sparks(c, UP, VIOLET, S.big ? 16 : 9, 7); crumble(e, {n: S.big ? 7 : 4, pow: 0.75, up: 0.7, waist: 1, neck: 0.8, p: 0.85, push: [0, 0.4, 0]}); e.gibs(S.big ? 18 : 7, e.scale, [0, 1, 0], 0.7, 1); }},
    // дробовик: в упор сносит всё выше пояса, ноги делают шаг и падают; издали — отбрасывает
    zalp: {T: [0.40, 0.46], stand: true, pick: (e, S) => S.far > 8.5 ? 'otlet' : null,
      start(e, S){
        const d = S.H.dir, s = T6(e)[0] * range(0.88, 1.08), arms = ARMS.filter(i => has(e, i) && whole(e, i)).sort(() => Math.random() - 0.5).slice(0, S.big ? 2 : 1); for (const i of arms) off(e, i, llen(e, i) * range(0.14, 0.34), [d[0] * range(4, 7) + sr() * 2, range(2.2, 4.2), d[2] * range(4, 7) + sr() * 2], 9); if (S.big && Math.random() < 0.6) behead(e, [d[0] * 5 + sr(), range(3, 5), d[2] * 5 + sr()], 9); e.gibs(S.big ? 24 : 10, e.scale * 1.1, mul(d, 6), S.big ? 1.6 : 1.1, 1);
        const [lo] = parted(e, s); e.lim = lo; e.stumps = [{id: 6, s, t: 0, next: 0.05, big: 1.2 * e.scale}]; if (S.T > 0) if (S.big) kneel(e); else e.loco(true); },
      step(e, S){ e.animate(S.dt); if (!S.big) e.ahead(1.9 * (1 - S.k), S.dt); },
      end(e, S){ limp(e, S.big ? mul(S.d, 0.8) : S.T > 0 ? mul(e.fwd, 0.7) : mul(S.d, 2), S.big ? S.d : S.T > 0 ? e.fwd : S.d, S.T > 0 ? 1.3 : 2.5); }},
    otlet: {T: [0, 0], end(e, S){ const P = limp(e, add(mul(S.d, S.big ? 2.6 : 5), UP, S.big ? 0.8 : 1.9), S.d, S.big ? 1.8 : 4); wound(P, S.p, S.H.dir, 0.14); chips(S.p, S.d, 7, 3.5); g.spray(S.p, S.H.dir, 22, 9, 0.4, 0.05, 1.2); say('gib', e, 0.7); }},
    // дробовик с меткой: грудь вылетает через спину, остальное падает там, где стояло
    metka: {T: [0, 0], end(e, S){
      const d = S.H.dir, q = T6(e), c = at(e, 6, q[1]).p, s = q[0] * 0.95, k = e.scale; for (const [n, soft] of [['heart', 1], ['lungL', 1], ['lungR', 1], ['ribs', 0], ['ribs', 0], ['spine', 0], ['meat1', 1], ['muscleB', 1]].slice(0, S.big ? 8 : 5)) g.organ(n, c, [d[0] * range(5, 11) + sr() * 1.6, d[1] * 5 + range(0.8, 4), d[2] * range(5, 11) + sr() * 1.6], Math.pow(k, 0.62), soft);
      g.spray(c, d, S.big ? 60 : 36, 13, 0.26, 0.06, 1.3); g.spray(c, d, 18, 7, 0.55, 0.05, 1.2); for (let i = 0; i < 4; i++) g.behind(c, norm(add(d, [sr(), sr(), sr()], 0.22)), range(0.5, 1.0) * k, 8); g.puff(c, 0.3 * k, 1.9 * k, [0.40, 0.013, 0.011], 0.85, 0.7, mul(d, 3)); chips(c, d, 10, 6, 0.2 * k, k);
      for (const i of ARMS) if (S.big || i === 0) off(e, i, llen(e, i) * 0.16, [d[0] * 0.8 + sr(), range(0.5, 1.6), d[2] * 0.8 + sr()], 3); const n = neckAt(e) - 0.04 * k; if (whole(e, 6)){ const f = none(); f[6] = {lo: n, hi: e.lim[6].hi, crack: 0.5, at: n}; L.spawn(e, f, {v: add(mul(d, 0.7), UP, 1.0), w: 3}); } e.lim = parted(e, s)[0]; limp(e, mul(S.d, 1.4), S.d, 1.6); e.gibs(S.big ? 8 : 3, k, mul(d, 3), 0.6, 1); say('gib', e, 1, 0.9); }},
    // дробовик с тяжёлой пулей: пробило насквозь, тело сломалось по дыре
    serdechnik: {T: [0, 0.20],
      start(e, S){ S.s = height(e, S.p); crack(e, 6, S.s, 1); const p = at(e, 6, S.s).p; g.spray(p, S.H.dir, 30, 12, 0.22, 0.06, 1.3); g.spray(p, mul(S.H.dir, -1), 12, 5, 0.4, 0.045); g.behind(p, S.H.dir, 1.0 * e.scale, 9); },
      step(e, S){ const p = at(e, 6, S.s).p; if (Math.random() < S.dt * 60){ g.spray(p, S.H.dir, 3, 8, 0.2, 0.05); g.spray(p, mul(S.H.dir, -1), 2, 5, 0.25, 0.045); } },
      end(e, S){ const [lo, up] = parted(e, S.s), k = S.big ? 0.62 : 1; L.spawn(e, up, {v: add(mul(S.d, 8 * k), UP, 2.6 * k), w: 6.5 * k, ax: tip(S.d)}); L.spawn(e, lo, {v: mul(S.d, 0.9), w: 1.2, ax: tip(S.d)}); e.gibs(S.big ? 14 : 6, e.scale, mul(S.H.dir, 5), 0.6, 1); say('gib', e, 1); }},
    // пулемёт: пули срывают мрамор, падает голое мясо
    shkval: {T: [0.17, 0.42],
      start(e, S){ if (S.big) kneel(e); S.j = 0; },
      step(e, S){ if ((S.j -= S.dt) <= 0){ S.j = 0.045; const q = spots(e, 1)[0], d = S.H.dir; if (q){ g.spray(q.p, d, 4, 7, 0.4, 0.045, 1.1); chips(q.p, mul(d, -1), 2, 3.2, 0.08, e.scale); } e.poser.life.hit(e.toModel(q ? q.p : S.p), e.toModel(norm(add(d, [sr(), 0, sr()], 0.7)), true), S.big ? 6 : 12); } e.animate(S.dt); crackAll(e, smooth(S.k * 1.3)); },
      end(e, S){ crackAll(e, 1); for (let i = 0; i < (S.big ? 7 : 3); i++) g.organ(SHELLS[i % 3], add(e.center, [sr(), sr(), sr()], 0.35 * e.scale), [S.d[0] * 2 + sr() * 2.4, range(1, 3.4), S.d[2] * 2 + sr() * 2.4], Math.pow(e.scale, 0.62), 0); chips(e.center, S.d, S.big ? 12 : 6, 3, 0.35 * e.scale, e.scale); const P = limp(e, add(mul(S.d, S.big ? 1.2 : 2.8), UP, 0.5), S.d, 1.8); wound(P, S.p, S.H.dir); g.puff(e.center, 0.4 * e.scale, 1.8 * e.scale, [0.50, 0.10, 0.09], 0.5, 0.6, mul(S.d, 1.2)); say('gib', e, 0.6, 1.1); }},
    // тяжёлый пулемёт и выброс пара: уносит; ударился о стену — на ней остаётся пятно
    zhernova: {T: [0, 0], end(e, S){
      const v = S.big ? e.giant ? 5 : 8 : 15, a = ARMS.filter(i => has(e, i) && whole(e, i)); if (a.length){ const i = a[Math.floor(Math.random() * a.length)]; off(e, i, llen(e, i) * range(0.2, 0.6), [S.d[0] * v * 0.5 + sr() * 3, range(3, 5), S.d[2] * v * 0.5 + sr() * 3], 9); } const P = limp(e, add(mul(S.d, v), UP, S.big ? 1.6 : 2.6), S.d, S.big ? 2.2 : 4.5); wound(P, S.p, S.H.dir, 0.14); if (P) P.onHit = (p, u) => splat(P, p, S.d, e.scale, e.giant); g.spray(S.p, S.H.dir, S.big ? 34 : 20, 10, 0.4, 0.055, 1.2); chips(S.p, S.d, 7, 4); g.puff(S.p, 0.25, 1.5 * e.scale, [0.42, 0.015, 0.012], 0.75, 0.5, mul(S.d, 3)); say('gib', e, 0.8, 0.95); }},
    // ракетница: в трещинах огонь, тело рвёт изнутри
    roy: {T: [0, 0.28],
      start(e, S){ e.hot = 0.01; },
      step(e, S){ e.hot = smooth(S.k); crackAll(e, smooth(S.k * 1.3)); e.poser.life.hit(e.toModel(e.center), [sr(), 0.3, sr()], 5); e.animate(S.dt); },
      end(e, S){ const c = e.center, s = Math.random() * 90, r = 0.75 * e.scale; e.hot = 0; G.fx.play(0.55, (b, t) => E.burst(b, c, UP, t, r, PAL.ember, s)); for (const P of crumble(e, {n: S.big ? 6 : 3, H: S.H, push: mul(S.d, 2.5), waist: 1, neck: 0.6, p: 0.7, pow: 1.35})) glow(P, S.big ? 0.85 : 0.6, 0.65); e.gibs(S.big ? 26 : 9, e.scale * 1.1, add(mul(S.d, 2), UP, 1.5), S.big ? 1.6 : 0.9, 1); G.sfx.play('popblast', c, 0.7, 0.8); say('gib', e, 0.8); if (S.big) G.hero.addShake(0.15); }},
    // дискомёт: распилен поперёк, половины разъезжаются по срезу
    pila: {T: [0, 0], pick: (e, S) => S.H.vol && S.H.vol.weak ? 'golova' : null, end(e, S){
      const s = height(e, S.p), x = at(e, 6, s), [lo, up] = parted(e, s), r = norm(cross(UP, S.d)), q = Math.random() < 0.5 ? 1 : -1, big = S.big ? 0.8 : 1; L.spawn(e, up, {v: add(add(mul(S.d, 1.5 * big), r, 1.4 * q * big), UP, 0.9), w: 1.9, ax: tip(add(S.d, r, 0.8 * q))}); L.spawn(e, lo, {v: mul(r, -0.4 * q), w: 0.9, ax: tip(add(mul(S.d, -1), r, -0.6 * q))});
      for (const u of [r, mul(r, -1), S.d]) g.spray(x.p, add(u, UP, 0.12), S.big ? 16 : 10, 8.5, 0.16, 0.05, 1.3); g.spray(x.p, UP, S.big ? 14 : 8, 4.5, 0.4, 0.045); g.behind(x.p, S.d, 0.8 * e.scale, 6); for (const n of S.big ? ['guts', 'gut', 'stomach', 'liver'] : ['guts', 'gut']) g.organ(n, x.p, [S.d[0] * 1.6 + sr() * 1.4, range(0.6, 2.2), S.d[2] * 1.6 + sr() * 1.4], Math.pow(e.scale, 0.62), 1); chips(x.p, S.d, 6, 3.4); say('gib', e, 0.75, 1.12); }},
    golova: {T: [0, 0.25], start(e, S){ behead(e, [S.d[0] * 2.4 + sr(), range(3, 4.4), S.d[2] * 2.4 + sr()]); if (S.big) kneel(e); }, step(e, S){ e.animate(S.dt); }, end(e, S){ limp(e, mul(S.d, S.big ? 0.8 : 1.6), S.d, 1.4); say('gib', e, 0.6, 1.15); }},
    // дискомёт с отскоком: голову срезало, тело ещё пробегает пару шагов, из шеи фонтан
    rikoshet: {T: [0.60, 0.55], stand: true,
      start(e, S){ behead(e, [S.d[0] * 2.6 + sr() * 1.2, range(3.6, 5), S.d[2] * 2.6 + sr() * 1.2], 8); say('gib', e, 0.6, 1.15); if (S.T > 0) if (S.big) S.f = 0; else e.loco(true); },
      step(e, S){ if (S.big){ if (S.t > 0.12 && !S.f){ S.f = 1; kneel(e); } } else { e.yaw += Math.sin(S.t * 9 + S.r) * 2.2 * S.dt; e.ahead(3.6 * (1 - 0.7 * S.k), S.dt); } e.animate(S.dt); },
      end(e, S){ const f = S.T > 0 && !S.big ? e.fwd : S.d; limp(e, mul(f, S.big ? 0.8 : 2.0), f, S.big ? 1.1 : 2.2); }},
    // большая пила: затягивает ногами вниз и стачивает
    melnica: {T: [0.34, 0.56], stand: true, pick: (e, S) => S.H.kind !== 'saw' || !whole(e, 2) || !whole(e, 3) ? 'pila' : null,
      start(e, S){ S.l = LEGS.map(i => llen(e, i)); S.j = 0; S.y = e.p[1]; say('sawbite', e, 1, 0.8); },
      step(e, S){ LEGS.forEach((id, i) => { const q = e.lim[id]; q.hi = S.l[i] * (1.02 - 0.92 * smooth(S.k)); q.at = q.hi; q.crack = 0.6; }); e.poser.life.hit(e.toModel(e.center), [sr(), 0.2, sr()], S.big ? 3 : 6); e.animate(S.dt); e.settle(S.dt * 2.5);
        if ((S.j -= S.dt) <= 0){ S.j = 0.035; const p = [e.p[0], e.p[1] + 0.18, e.p[2]], a = Math.random() * 6.283, d = [Math.cos(a), range(0.35, 1.1), Math.sin(a)]; g.spray(p, d, 5, 7.5, 0.22, 0.05, 1.2); chips(p, d, 1, 4, 0.2, e.scale); if (Math.random() < 0.35) g.organ(Math.random() < 0.5 ? 'meat2' : 'meat3', p, [d[0] * 4, range(3, 6), d[2] * 4], e.scale, 1); } },
      end(e, S){ if (S.T <= 0) LEGS.forEach((id, i) => { const q = e.lim[id]; q.hi = S.l[i] * 0.12; q.at = q.hi; q.crack = 0.6; }); const a = Math.random() * 6.283, d = [Math.cos(a), 0, Math.sin(a)]; limp(e, add(mul(d, 2.2), UP, 2.4), d, 5); e.gibs(S.big ? 14 : 5, e.scale, [0, 2, 0], 0.8, 1); say('gib', e, 0.9); }},
    // плазменная пушка: мрамор оплывает докрасна и за секунду сгорает, остаются кости
    solnce: {T: [0, 0], end(e, S){
      const c = e.center, k = e.scale, s = Math.random() * 90, r = 0.7 * k; for (const P of crumble(e, {n: S.big ? 6 : 3, H: S.H, push: mul(S.d, 1.8), pow: 0.8, up: 0.7, waist: 1, neck: 0.5, p: 0.7})){ glow(P, 0.86, 0.5); P.soon = true; P.life = range(0.75, 1.15); }
      for (const n of S.big ? ['ribs', 'spine', 'femur', 'femur', 'ribs'] : ['ribs', 'femur', 'spine']) g.organ(n, add(c, [sr(), sr(), sr()], 0.2 * k), [S.d[0] * 1.5 + sr() * 1.8, range(1.2, 3.4), S.d[2] * 1.5 + sr() * 1.8], Math.pow(k, 0.62), 0); g.spray(c, UP, 14, 5, 0.9, 0.05); g.behind(add(c, UP, 0.1), [0, -1, 0], 0.7 * k, 6);
      for (let i = 0; i < 4; i++) g.puff(add(c, [sr(), sr(), sr()], 0.35 * k), 0.4 * k, 2.1 * k, STEAM, 0.4, range(0.7, 1.2), [sr() * 0.8, range(1, 2), sr() * 0.8]); G.fx.play(1.0, (b, t) => E.embers(b, c, t, 1.0, s, G.coarse ? 8 : 16, r, PAL.ember)); G.sfx.play('burn', c, 0.7, 1.1 / Math.sqrt(k)); }},
    // пробивной луч: горячий чистый срез, верх съезжает
    kopyo: {T: [0.15, 0.30],
      start(e, S){ S.up = S.H.vol && S.H.vol.weak; S.s = S.up ? neckAt(e) : height(e, S.p); const x = at(e, 6, S.s), u = norm(cross(x.d, Math.abs(x.d[0]) > 0.8 ? [0, 0, 1] : [1, 0, 0])), v = cross(x.d, u), R = x.r * 1.06, pts = Array.from({length: 13}, (_, i) => { const a = i / 12 * 6.283; return add(add(x.p, u, Math.cos(a) * R), v, Math.sin(a) * R); }), w = 0.05 * e.scale; during(e, S, (b, t) => { b.ribbon(pts, () => w * 2.6, E.K.BEAM, 0.1, 0.3, 0.6, AMBER[1], AMBER[1]); b.ribbon(pts, () => w, E.K.BEAM, 0.05, 0.6, 1.5, AMBER[0], AMBER[1]); }); G.sfx.play('burn', x.p, 0.6, 1.3); },
      step(){},
      end(e, S){ const x = at(e, 6, S.s), [lo, up] = parted(e, S.s), q = S.d; if (S.up){ glow(behead(e, add(mul(q, 1.2), UP, 1.2), 3), 0.6, 0.6); e.stumps.length = 0; glow(limp(e, mul(q, 0.8), q, 1.2), 0.28, 0.6); } else { glow(L.spawn(e, up, {v: add(mul(q, 2.6), UP, 0.7), w: 1.7, ax: tip(q)}), 0.42, 0.55); glow(L.spawn(e, lo, {v: mul(q, -0.4), w: 0.9, ax: tip(mul(q, -1))}), 0.34, 0.55); } for (let i = 0; i < 3; i++) g.puff(x.p, 0.12, 1.0 * e.scale, STEAM, 0.45, range(0.6, 1.1), [sr() * 0.5, range(1, 1.8), sr() * 0.5]); G.fx.sparks(x.p, UP, AMBER, S.big ? 12 : 7, 5); g.spray(x.p, q, 6, 5, 0.5, 0.045); say('gib', e, 0.45, 1.2); }},
    // плазма с зарядкой: смяло в ком и разорвало кольцом
    sverhnovaya: {T: [0.18, 0.30],
      start(e, S){ S.z = e.scale; S.y = e.lift; e.stunned = 1; say('stonecrack', e, 0.8, 0.8); },
      step(e, S){ const k = 1 - 0.55 * S.k * S.k; e.scale = S.z * k; e.lift = S.y + 0.55 * e.height * (1 - k); crackAll(e, smooth(S.k * 1.6)); e.yaw += S.dt * 9 * S.k; },
      end(e, S){ e.scale = S.z; e.lift = S.y; e.stunned = 0; const c = e.center, k = e.scale, n = Math.round((S.big ? 34 : 15) * (G.coarse ? 0.6 : 1)), s = Math.random(), a0 = Math.random() * 6; for (let i = 0; i < n; i++){ const a = a0 + i / n * 6.283, v = range(8, 11); g.drop(add(c, [Math.cos(a), 0, Math.sin(a)], 0.2 * k), [Math.cos(a) * v, range(0.4, 1.8), Math.sin(a) * v], range(0.035, 0.075), 1.3); }
        G.fx.play(0.32, (b, t) => b.decal(c, (0.4 + 7 * t) * k, E.K.RING, t / 0.32, s, 0.9, VIOLET[0], VIOLET[1], 0.6)); crumble(e, {n: S.big ? 5 : 2, pow: 1.5, up: 0.6, waist: 1, neck: 0.6, p: 0.7, push: [0, 0.5, 0]}); e.gibs(S.big ? 22 : 8, k, [0, 0.5, 0], 0.9, 1); G.sfx.play('squash', c, 0.9, 1.1 / Math.sqrt(k)); }},
    // винтовка: головы нет, тело ещё стоит, трещины бегут сверху вниз — и осыпается
    prigovor: {T: [0.30, 0.55],
      start(e, S){ S.s = S.head ? neckAt(e) : height(e, S.p); if (S.head) pop(e, S.H.dir); else { crack(e, 6, S.s, 0.6); g.spray(S.p, S.H.dir, 30, 12, 0.25, 0.055, 1.3); g.behind(S.p, S.H.dir, 0.9 * e.scale, 9); } S.j = 0; },
      step(e, S){ const k = S.k; crack(e, 6, S.s * (1 - 0.75 * k), smooth(k * 2)); for (const i of ARMS.concat(WINGS)) if (has(e, i)) crack(e, i, llen(e, i) * (0.1 + 0.6 * clamp01(k * 1.6 - 0.3)), smooth(k * 2 - 0.45)); for (const i of LEGS) crack(e, i, llen(e, i) * (0.1 + 0.7 * clamp01(k * 1.8 - 0.7)), smooth(k * 2.2 - 0.9)); if ((S.j -= S.dt) <= 0 && k > 0.15){ S.j = 0.05; const q = spots(e, 1)[0]; if (q) chips(q.p, q.d, 1, 1.2, 0.05, e.scale); if (Math.random() < 0.4) G.sfx.play('stonecrack', e.center, 0.35, range(0.9, 1.3), 0.05); } },
      end(e, S){ crackAll(e, 1); crumble(e, {n: S.big ? 7 : 4, pow: 0.16, up: 0.05, w: 0.28, waist: 1, neck: 0.3, p: 0.95}); const c = e.center, k = e.scale; e.gibs(S.big ? 12 : 4, k, [0, -2, 0], 0.55, 1); for (let i = 0; i < 3; i++) g.puff(add(c, [sr() * 0.4 * k, -0.5 * k, sr() * 0.4 * k]), 0.4 * k, 1.9 * k, DUST, 0.45, range(0.7, 1.1), [sr(), 0.3, sr()]); chips(c, [0, -0.5, 0], S.big ? 20 : 9, 1.6, 0.45 * k, k); say('shatter', e, S.big ? 0.7 : 0.45, 1.05); }},
    // удар вниз: расплющило
    slam: {T: [0, 0], end(e, S){
      const c = e.center, k = e.scale, y = G.rays.ground(c[0], c[1], c[2], -999, 0.3, 5), o = norm([e.p[0] - G.hero.feet[0] + sr() * 0.1, 0, e.p[2] - G.hero.feet[2] + sr() * 0.1]); crumble(e, {n: S.big ? 6 : 3, H: S.H, pow: 1.25, up: 0.28, waist: 1, neck: 0.5, p: 0.8, push: mul(o, 2)}); e.gibs(S.big ? 24 : 9, k, [0, -3, 0], 1.1, 1); if (y > -900){ const q = [c[0], y, c[2]], n = S.big ? 9 : 6, a0 = Math.random() * 6; for (let i = 0; i < n; i++){ const a = a0 + i / n * 6.283 + sr() * 0.2, d = [Math.cos(a), 0, Math.sin(a)], r = range(0.55, 1.1) * k; g.mark(add(q, d, r), UP, range(0.28, 0.5) * k, 0, g.time + 0.03, range(1.9, 2.6), g.along(UP, d)); } g.mark(q, UP, 1.0 * k, 0); g.mark(q, UP, 0.8 * k, 1); } }},
    // бочка: рвёт в клочья, куски горят
    barrel: {T: [0, 0], end(e, S){
      const M = crumble(e, {n: S.big ? 7 : 4, H: S.H, push: add(mul(S.d, 5), UP, 1.5), waist: 1, neck: 0.7, p: 0.8, pow: 1.5}); M.forEach((P, i) => { glow(P, 0.8, 0.35); if (i < (G.coarse ? 2 : 3)) burn(P, i); }); e.gibs(S.big ? 26 : 9, e.scale, add(mul(S.d, 4), UP, 1), S.big ? 1.5 : 0.9, 1); say('gib', e, 0.9, 0.9); }},
    // машина: раздавило, наружу — одна рука, из-под кузова растекается кровь
    car: {T: [0, 0], end(e, S){
      const c = e.center, k = e.scale, u = S.H.from ? norm([c[0] - S.H.from[0] + sr() * 0.3, 0, c[2] - S.H.from[2] + sr() * 0.3]) : norm([sr(), 0, sr()]), id = [0, 1, 0, 1, 2, 3][Math.floor(Math.random() * 6)]; if (S.big) crumble(e, {n: 6, H: S.H, pow: 1.1, up: 0.4, waist: 1, neck: 0.6, p: 0.8, push: mul(u, 4)}); else off(e, id, llen(e, id) * range(0.10, 0.22), add(mul(u, 5.5), UP, 1.4), 4); e.gibs(S.big ? 24 : 7, k, mul(u, 5), 0.9, 1); for (let i = 0; i < 5; i++){ const p = add(c, add(u, [sr(), 0, sr()], 0.9), range(0.8, 2.2)), y = G.rays.ground(p[0], p[1], p[2], -999, 0.5, 4); if (y > -900) g.mark([p[0], y, p[2]], UP, range(0.4, 0.8) * k, 0, g.time + 0.2 + 0.12 * i, 1.3, g.along(UP, u)); } }},
  };
  /** Тело влетело в стену: пятно по его росту, подтёки, хруст. Возвращает true, когда дело сделано. */
  function splat(P, p, d, k, heavy){ const w = G.rays.ray(add(p, d, -0.5), d, 1.4); if (!w || Math.abs(w.n[1]) > 0.55){ if (heavy) thud(p, 1.5); return true; } const n = w.n.slice(), q = w.p.slice(), r = norm(cross(UP, n)); g.mark(q, n, 1.05 * k, 0); for (const [x, y, s] of [[0, 0.62, 0.42], [0.55, 0.18, 0.5], [-0.55, 0.12, 0.5], [0.22, -0.6, 0.55], [-0.24, -0.62, 0.55]]) if (!G.coarse || s > 0.45) g.mark(add(add(q, r, (x + sr() * 0.08) * k), UP, (y + sr() * 0.08) * k), n, s * k, 0, g.time + 0.02, 1.2); g.spray(q, n, 16, 5, 0.7, 0.045); chips(add(q, n, 0.1), n, 6, 3); g.puff(q, 0.3, 1.6 * k, DUST, 0.5, 0.6, n); G.sfx.play('squash', q, 0.8, range(0.85, 1)); if (heavy) thud(q, 1.4); return true; }
  /** Кусок горит полторы секунды: язычки и чёрный дым. */
  function burn(P, i){ const s = Math.random() * 90 + i; let sm = 0; G.fx.tie(() => P.t < 1.7 && !P.ash, (b, t) => { E.fire(b, add(P.c, UP, 0.05), t, 1.7, s, 5, 0.22 + 0.10 * P.bound, PAL.ember, 0.9, 0.8 * (1 - P.t / 1.8)); if (P.t > sm){ sm = P.t + 0.16; g.puff(P.c, 0.12, 0.8, [0.15, 0.13, 0.12], 0.4, 0.9, [0, 1.2, 0]); } }); }

  const D = {
    BOOK,
    /** Враг e убит ударом H. true — смерть взята на себя: и куски, и уборка врага. */
    start(e, H){
      let R = BOOK[H.by]; if (!R || e.boss || !e.poser || !L.LB.kinds[e.kind]) return false; const h = G.hero, far = len(sub(e.center, h.eye)), pawn = e.kind === 'pawn'; if (far > 70) return false; if (L.fr !== G.frame){ L.fr = G.frame; L.nf = 0; } if (L.nf >= 7) return false; L.nf++;
      const now = G.t; rush = Math.max(0, rush - (now - was) * 9); was = now; if (now < 0.01) rush = 0; rush++;
      let d = [H.dir[0], 0, H.dir[2]]; if (len(d) < 0.15) d = [e.p[0] - h.feet[0], 0, e.p[2] - h.feet[2]]; d = norm(d); if (len(d) < 0.5) d = e.fwd;
      const S = {H, d, p: H.point ? H.point.slice() : e.center, far, t: 0, k: 0, dt: 0, T: 0, big: !pawn, head: e.headKill, r: Math.random() * 6}; L.init(e); L.need(e); const alt = R.pick && R.pick(e, S); if (alt) R = BOOK[alt]; S.R = R; const y = e.flying ? -99 : G.rays.ground(e.p[0], e.p[1], e.p[2], -99, 0.6, 1.4), air = e.p[1] - y > 0.45, down = !!(e.low || e.ground || e.spared);
      S.T = air && R.stand || air && e.flying && R.step === undefined || down && R.stand || rush > 5 && pawn || far > 45 ? 0 : R.T[pawn ? 0 : 1]; if (air && !e.flying) S.T = Math.min(S.T, 0.12); if (e.L && e.lim) for (const id in e.L) e.lim[id].crack = Math.max(e.lim[id].crack, e.L[id].show);
      G.orbs.drop(e); e.dying = S; if (R.start) R.start(e, S); if (S.T <= 0) D.end(e); return true;
    },
    step(e, dt){ const S = e.dying; e.flash = Math.max(0, e.flash - dt * 7); S.t += dt; S.dt = dt; S.k = clamp01(S.t / S.T); if (S.R.step) S.R.step(e, S); if (S.t >= S.T) D.end(e); },
    end(e){ const S = e.dying; if (L.fr !== G.frame){ L.fr = G.frame; L.nf = 0; } if (S.T > 0) L.nf++; S.R.end(e, S); e.dying = null; e.remove(false); },
    /** Лучник сбит, но ещё падает: что с ним случилось в воздухе. false — разорвало сразу, как обычно. */
    air(e, H){
      const by = H.by; if (!BOOK[by] || !['sokol', 'igla', 'razryad', 'shkval', 'zhernova', 'prigovor', 'rikoshet', 'golova'].includes(by) && !(by === 'zalp' && len(sub(e.center, G.hero.eye)) > 8.5)) return false; L.init(e); L.need(e); const d = H.dir; if ((by === 'sokol' || by === 'prigovor') && e.headKill) pop(e, d); else if (by === 'rikoshet') behead(e, [d[0] * 2.4 + sr(), 3, d[2] * 2.4 + sr()]);
      if (by === 'shkval') crackAll(e, 0.8); if (by === 'igla'){ const A = spots(e, 14).map(q => ({a: e.attach(q.p), d: e.attach(add(q.p, q.d, 0.4 * e.scale))})); G.fx.tie(() => !e.gone, b => { for (const q of A){ const p = e.world(q.a), r = norm(sub(e.world(q.d), p)); b.spark(add(p, r, 0.42), r, 0.42, 0.020, 0.05, AMBER[0], AMBER[1], 1.2); } }); }
      if (by === 'razryad'){ e.stunned = 1; const s = Math.random() * 90; let f0 = -1, A = []; G.fx.tie(() => !e.gone, (b, t) => { const f = Math.floor(t * 16); if (f !== f0){ f0 = f; A = spots(e, 6); } for (let i = 0; i + 1 < A.length; i += 2) b.ribbon(E.boltPath(A[i].p, A[i + 1].p, s + f + i, 0.3, 3), () => 0.05, E.K.BOLT, 0.1, i * 0.2, 1, VIOLET[0], VIOLET[1]); }); } return true;
    },
    /** Лучник долетел до земли: крылья ломаются, тело остаётся. */
    wreck(e){
      if (!L.LB.kinds[e.kind]) return false; L.init(e); L.need(e); const k = e.scale; for (const id of WINGS) if (has(e, id) && whole(e, id)) off(e, id, llen(e, id) * range(0.16, 0.42), [sr() * 2.6, range(1.6, 3.4), sr() * 2.6], 5); if (Math.random() < 0.5) off(e, Math.random() < 0.5 ? 0 : 1, llen(e, 0) * range(0.2, 0.6), [sr() * 2, range(1.5, 3), sr() * 2], 6); const c = e.center; limp(e, [e.v[0] * 0.5, 1.0, e.v[2] * 0.5], norm([sr(), 0, sr()]), 2); e.gibs(11, 1.1, [0, 1, 0], 1.3, 1); chips(c, UP, 14, 3.6, 0.6 * k, 1.1); G.sfx.play('limbbig', c, 1, 0.95); G.sfx.play('gibbig', c, 0.7, 1.05); e.remove(); return true;
    },
  };
  return D;
}
