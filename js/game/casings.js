// Гильзы: вылетают из оружия, кувыркаются, звенят по полу и остаются лежать. Каждая — палочка с двумя шариками на концах: так она сама честно бьётся то одним концом, то другим, а потом ложится набок.
// Координаты игровые. Рисует их weapon-view.js.
import {add, sub, dot, len, norm, cross} from './combat.js';
const rnd = Math.random, sr = () => rnd() * 2 - 1, GR = 14.5;
// L — длина, r — радиус: метры; e — упругость, snd — звук удара, v — громкость, w — кувырок (рад/с)
export const CASE = {
  shell: {i: 0, L: 0.096, r: 0.0215, e: 0.42, snd: 'shellcase', v: 0.9, w: 13, cool: 1.1},     // капсула дробовика
  brass: {i: 1, L: 0.080, r: 0.0118, e: 0.50, snd: 'brass', v: 0.55, w: 22, cool: 2.0},      // гильза «Шквала»
  big: {i: 1, s: 1.55, L: 0.124, r: 0.0183, e: 0.46, snd: 'brassbig', v: 0.7, w: 17, cool: 1.7},      // гильза «Жерновов»
  rifle: {i: 1, s: 1.9, L: 0.152, r: 0.0224, e: 0.44, snd: 'brassbig', v: 0.9, w: 14, cool: 1.1},      // гильза винтовки
  cup: {i: 2, L: 0.060, r: 0.0210, e: 0.40, snd: 'shellcase', v: 0.5, w: 15, cool: 1.6},     // стакан ракеты «Роя»
  cell: {i: 3, L: 0.190, r: 0.0370, e: 0.32, snd: 'cellcase', v: 1.0, w: 7, cool: 0.7},      // пустая батарея плазменной пушки
  hull: {i: 5, L: 0.96, r: 0.33, e: 0.28, snd: 'barrelhit', v: 1.0, w: 4, cool: 0.35},      // корпус взорванной бочки
  small: {i: 4, L: 0.044, r: 0.0100, e: 0.45, snd: 'brass', v: 0.4, w: 22, cool: 1.6},      // ячейка пистолета
};
export function makeCasings(G){
  const list = []; let MAX = 160, KEEP = 20;
  const S = {list, get max(){ return MAX; }, set(max, keep){ MAX = max; KEEP = keep; while (list.length > MAX) list.shift(); },
    clear(){ list.length = 0; },
    /** Выбросить гильзу: k — вид (CASE), p — откуда, v — скорость, ax — куда смотрит дном. */
    eject(k, p, v, ax){
      const c = CASE[k]; if (!c || MAX < 1) return null; while (list.length >= MAX) list.shift(); const a = norm(ax), h = c.L / 2 - c.r, t = norm(cross(a, [sr(), sr(), sr()])), w = c.w * (0.55 + 0.9 * rnd()) * h, q = {c, k, a: add(p, a, -h), b: add(p, a, h), va: add(v, t, -w), vb: add(v, t, w), x: t, spin: sr() * 14, pl: [], t: 0, n: 0, still: 0, rest: false, fade: 1, chk: 0, air: 0}; list.push(q); return q;
    },
    /** Взрыв или удар рядом: лежащие гильзы подпрыгивают. */
    push(p, R, k){ for (const q of list){ const m = [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2, (q.a[2] + q.b[2]) / 2], d = sub(m, p), l = len(d); if (l > R) continue; const f = k * (1 - l / R), u = l > 0.05 ? norm([d[0], Math.max(0, d[1]) + 0.55 * l + 0.2, d[2]]) : [0, 1, 0]; q.rest = false; q.still = 0; q.pl.length = 0; q.air = 0; if (q.n > 3) q.n = 2; for (const s of ['va', 'vb']) q[s] = add(add(q[s], u, f * (0.7 + 0.6 * rnd())), [sr(), sr(), sr()], f * 0.18); } },
    tick(dt){
      if (dt <= 0) return; const n = Math.min(4, Math.max(1, Math.ceil(dt / 0.0125))), h = dt / n;
      for (let i = list.length - 1; i >= 0; i--){
        const q = list[i]; q.t += dt; const left = KEEP - q.t; if (left < 0){ list.splice(i, 1); continue; } q.fade = Math.min(1, left / 0.8); if (q.rest) continue; if (q.a[1] < -40){ list.splice(i, 1); continue; } for (let k = 0; k < n; k++) move(q, h);
      }
    }};
  const mid = q => [(q.a[0] + q.b[0]) / 2, (q.a[1] + q.b[1]) / 2, (q.a[2] + q.b[2]) / 2];
  function move(q, h){
    const c = q.c, r = c.r, H = c.L - 2 * r, m = mid(q), v = [(q.va[0] + q.vb[0]) / 2, (q.va[1] + q.vb[1]) / 2 - GR * h, (q.va[2] + q.vb[2]) / 2], s = len(v);
    // что впереди: луч по ходу; что под нами — проверяем, не кончился ли край
    if (s > 0.25){ const u = [v[0] / s, v[1] / s, v[2] / s], W = G.rays.ray(m, u, s * h + c.L * 0.5 + 0.03); if (W) plane(q, W.p.slice(), W.n.slice()); }
    if (q.pl.length && (q.chk += h) > 0.09){ q.chk = 0; q.pl = q.pl.filter(P => { const d = dot(sub(m, P.p), P.n); if (d > 0.5 || d < -0.3) return false; const W = G.rays.ray(m, [-P.n[0], -P.n[1], -P.n[2]], Math.abs(d) + 0.06); return !!W && dot(W.n, P.n) > 0.95; }); }
    const oa = q.a, ob = q.b; q.va[1] -= GR * h; q.vb[1] -= GR * h; let a = add(oa, q.va, h), b = add(ob, q.vb, h), hit = 0, touch = null; const ia = [], ib = [];
    for (let it = 0; it < 3; it++){
      const d = sub(b, a), l = len(d) || 1e-6, k = (l - H) / 2 / l; a = add(a, d, k); b = add(b, d, -k);
      for (const P of q.pl){ const pa = r - dot(sub(a, P.p), P.n), pb = r - dot(sub(b, P.p), P.n); if (pa > 0){ a = add(a, P.n, pa); if (!ia.includes(P)) ia.push(P); touch = P; } if (pb > 0){ b = add(b, P.n, pb); if (!ib.includes(P)) ib.push(P); touch = P; } }
    }
    const va = sub(a, oa).map(x => x / h), vb = sub(b, ob).map(x => x / h);
    for (const [w, old, I] of [[va, q.va, ia], [vb, q.vb, ib]]) for (const P of I){ const vn = dot(old, P.n), now = dot(w, P.n); if (vn < 0) hit = Math.max(hit, -vn); const up = vn < -0.55 ? -vn * c.e * (0.8 + 0.4 * rnd()) : 0; for (let j = 0; j < 3; j++) w[j] += P.n[j] * (up - now); const f = vn < -0.55 ? 0.62 : 1 - Math.min(0.9, 5.5 * h); const vt = dot(w, P.n); for (let j = 0; j < 3; j++) w[j] = P.n[j] * vt + (w[j] - P.n[j] * vt) * f; }
    q.a = a; q.b = b; q.va = va; q.vb = vb;
    // вращение вокруг своей оси: в воздухе — как закрутило, на полу — катится
    const z = norm(sub(b, a)); let x = add(q.x, z, -dot(q.x, z)); x = len(x) > 1e-3 ? norm(x) : norm(cross(z, Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])); if (touch){ const side = cross(touch.n, z), vs = (dot(va, side) + dot(vb, side)) / 2; q.spin += (vs / r - q.spin) * Math.min(1, h * 30); } const an = q.spin * h, y = cross(z, x), C = Math.cos(an), Q = Math.sin(an); q.x = [x[0] * C + y[0] * Q, x[1] * C + y[1] * Q, x[2] * C + y[2] * Q];
    if (hit > 0.75 && q.n < 4){ const g = Math.min(1, hit / 6) * c.v * (q.n ? 0.75 : 1); q.n++; if (g > 0.05) G.sfx.play(c.snd, m, g, 0.92 + 0.2 * rnd() + (3 - Math.min(3, hit)) * 0.03, 0.035); }
    const sp = Math.max(len(va), len(vb)); if (touch && touch.n[1] > 0.5 && sp < 0.30){ q.still += h; if (q.still > 0.22) q.rest = true; } else q.still = 0; if (touch && q.t > 6 && sp < 1.5) q.rest = true;
  }
  function plane(q, p, n){ for (const P of q.pl) if (dot(P.n, n) > 0.95 && Math.abs(dot(sub(p, P.p), n)) < 0.02){ P.p = p; return; } q.pl.push({p, n}); if (q.pl.length > 3) q.pl.shift(); }
  return S;
}
