// Кровь, мясо, осколки, дым. Полёт каждой капли считается один раз — в момент выстрела: дуга, во что и когда попадёт, какое там останется пятно.
// Дальше всё рисует видеокарта по времени (gore-view.js), поэтому крови может быть очень много. Координаты игровые.
import {SIZE, HALF} from './anatomy.js';
const G = 14;                                                  // капли падают медленнее героя — их успеваешь разглядеть
const rnd = Math.random, sr = () => rnd() * 2 - 1;
function ball(k = 1){ let x, y, z; do { x = sr(); y = sr(); z = sr(); } while (x * x + y * y + z * z > 1); return [x * k, y * k, z * k]; }

class Ring {                                                    // кольцевой буфер: новые записи затирают самые старые
  constructor(max, stride){ this.max = this.cap = max; this.st = stride; this.data = new Float32Array(max * stride); this.i = 0; this.lo = 1e9; this.hi = -1; this.used = 0; }
  put(...v){ const k = this.i, o = k * this.st; for (let j = 0; j < v.length; j++) this.data[o + j] = v[j]; this.i = (k + 1) % this.max; this.used = Math.min(this.max, this.used + 1); if (k < this.lo) this.lo = k; if (k > this.hi) this.hi = k; }
  limit(n){ n = Math.min(this.cap, Math.max(8, Math.round(n))); if (n !== this.max){ this.max = this.cap; this.clear(); this.max = n; } }
  clear(){ this.data.fill(0); this.lo = 0; this.hi = this.cap - 1; this.i = 0; this.used = 0; }
}

// Пятна не копятся слоями: на одном месте их не больше LAY, новое встаёт вместо самого старого, которое оно закрывает. Раньше в гуще боя их ложилось по триста одно на другое:
// видно только верхние, а видеокарта рисует все. Больших луж на месте — две. Клетка — 0,45 м на полу или стене; каждое пятно помнит, в каких клетках лежит его середина.
const LAY = 5, BIG = 0.42, CELL = 0.45;
class Marks extends Ring {
  constructor(max){ super(max, 12); this.at = Array.from({length: max}, () => ({on: [], x: 0, y: 0, z: 0, size: 0, t: 0})); this.map = new Map(); }
  drop(i){ const m = this.at[i]; for (const k of m.on){ const a = this.map.get(k); if (!a) continue; const j = a.indexOf(i); if (j >= 0){ a[j] = a[a.length - 1]; a.pop(); } if (!a.length) this.map.delete(k); } m.on.length = 0; m.size = 0; }
  key(ax, u, v, w){ return ax + (Math.round(u / CELL) + 2048) * 4 + (Math.round(v / CELL) + 2048) * 16384 + (Math.round(w / 0.6) + 512) * 67108864; }
  /** Есть ли место пятну: номер ячейки, −1 — новая, −2 — под ним и так всё в крови. */
  room(p, n, size, now, keep){
    const ax = Math.abs(n[1]) > 0.7 ? 0 : Math.abs(n[0]) > Math.abs(n[2]) ? 1 : 2, [u, v, w] = ax === 0 ? [p[0], p[2], p[1]] : ax === 1 ? [p[1], p[2], p[0]] : [p[0], p[1], p[2]], a = this.map.get(this.key(ax, u, v, w)); this.ax = ax; this.u = u; this.v = v; this.w = w; if (!a) return -1;
    let old = -1, n0 = 0, n1 = 0, o1 = -1; for (let j = a.length - 1; j >= 0; j--){ const i = a[j], m = this.at[i]; if (now - m.t > keep * 1.1){ this.drop(i); continue; } const l = Math.hypot(m.x - p[0], m.y - p[1], m.z - p[2]); if (m.size < size * 0.5 && l < size * 0.4){ this.drop(i); this.wipe(i); continue; } n0++; if (m.size >= BIG){ n1++; if (o1 < 0 || m.t < this.at[o1].t) o1 = i; } if (m.size <= size * 1.5 && l < (size + m.size) * 0.5 && (old < 0 || m.t < this.at[old].t)) old = i; }
    return size >= BIG && n1 >= 2 ? o1 : n0 < LAY ? -1 : old < 0 ? -2 : old;
  }
  wipe(i){ this.data[i * 12 + 7] = 0; if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i; }
  set(i, now, p, size, v){                                       // i из room()
    if (i < 0){ i = this.i; this.i = (i + 1) % this.max; this.used = Math.min(this.max, this.used + 1); } this.drop(i); const o = i * 12; for (let j = 0; j < 12; j++) this.data[o + j] = v[j]; if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
    const m = this.at[i], R = size * 0.75, c = Math.min(4, Math.floor(R / CELL)); m.x = p[0]; m.y = p[1]; m.z = p[2]; m.size = size; m.t = now; for (let a = -c; a <= c; a++) for (let b = -c; b <= c; b++){ if ((a * a + b * b) * CELL * CELL > R * R) continue; const k = this.key(this.ax, this.u + a * CELL, this.v + b * CELL, this.w); let q = this.map.get(k); if (!q) this.map.set(k, q = []); q.push(i); m.on.push(k); }
  }
  clear(){ super.clear(); if (this.map) this.map.clear(); if (this.at) for (const m of this.at){ m.on.length = 0; m.size = 0; } }
}

export function makeGore(rays, big = true){
  let K = big ? 1 : 0.6, KEEP = 9;                              // сколько крови и сколько секунд лежат куски (настройки графики)
  // капли: p0.xyz, t0 · v0.xyz, tEnd · размер, зерно, вид (0 кровь, 1 мраморная крошка), g
  const drops = new Ring(4500, 12);
  // пятна: p.xyz, t0 · n.xyz, размер · зерно, вытянутость, угол, вид (0 кровь, 3 потёк по стене; дробь — насколько закрыто небо)
  const marks = new Marks(4500);
  // следы оружия: та же запись; вид 1 — скол, прожог или подрыв (что из них — по размеру), 2 — рез диском (размер — полдлины, угол — куда шёл диск). Лежат дольше крови и её не вытесняют
  const scars = new Marks(1400);
  // клубы: p.xyz, t0 · v.xyz, жизнь · r, g, b, a · s0, s1, зерно, 0
  const puffs = new Ring(700, 16);
  const gibs = []; let MAXG = big ? 260 : 150;                     // куски: летят по дугам, отскакивают
  const g = {drops, marks, scars, scarT: -9, puffs, gibs, splats: [], slap: null, time: 0, count: 0, get max(){ return MAXG; }, get keep(){ return KEEP; }, get keepScar(){ return Math.max(60, KEEP); },
    /** Настройка: доля крови, сколько кусков и пятен держать, сколько секунд куски лежат. */
    set(blood, pieces, keep){ K = blood; MAXG = pieces; KEEP = keep; drops.limit(1200 + 2400 * blood); marks.limit(1400 + 1400 * blood); puffs.limit(220 + 240 * blood); while (gibs.length > MAXG * 1.2) gibs.shift(); },
    puff(p, s0, s1, col, a, life, v = [0, 0, 0]){ puffs.put(p[0], p[1], p[2], g.time, v[0], v[1], v[2], life, col[0], col[1], col[2], a, s0, s1, rnd() * 90, 0); },
    mark(p, n, size, kind = 0, at = g.time, stretch = 1, ang = rnd() * 6.28){ const scar = kind === 1 || kind === 2, M = scar ? scars : marks; if (kind !== 3 && size > 0.22) size = fit(p, n, size); const i = M.room(p, n, size, g.time, scar ? g.keepScar : KEEP); if (i === -2) return; if (scar) g.scarT = g.time; M.set(i, at, p, size, [p[0] + n[0] * 0.012, p[1] + n[1] * 0.012, p[2] + n[2] * 0.012, at, n[0], n[1], n[2], size, rnd() * 90, stretch, ang, kind ? kind : shut(p, n)]);
      if (kind === 0 && size > 0.15 && Math.abs(n[1]) < 0.6) for (let k = 1 + Math.floor(rnd() * 1.4 + Math.min(4, size * 5.5)); k > 0; k--) drip(p, n, size, at); },
    /** Одна капля: летит, шлёпается пятном. */
    drop(p, v, size, spot = 1, kind = 0){
      const h = arc(p, v, G, 2.4); drops.put(p[0], p[1], p[2], g.time, v[0], v[1], v[2], g.time + (h ? h.t : 2.4), size, rnd() * 90, kind, G);
      if (h && spot > 0 && kind === 0){                         // косой удар — пятно вытянуто по ходу
        const vn = Math.hypot(h.v[0], h.v[1], h.v[2]) || 1, c = Math.abs(h.v[0] * h.n[0] + h.v[1] * h.n[1] + h.v[2] * h.n[2]) / vn;
        g.mark(h.p, h.n, size * spot * (4 + 4.5 * rnd()), 0, g.time + h.t, 1 + (1 - c) * 1.5, along(h.n, h.v));
      }
    },
    /** Струя крови из раны: n капель по конусу вокруг dir. */
    spray(p, dir, n, speed, spread = 0.5, size = 0.045, spot = 1){
      n = Math.round(n * K); for (let i = 0; i < n; i++){ const s = speed * (0.35 + 0.75 * rnd()), q = ball(spread); g.drop([p[0] + q[0] * 0.1, p[1] + q[1] * 0.1, p[2] + q[2] * 0.1], [(dir[0] + q[0]) * s, (dir[1] + q[1]) * s + 1.2, (dir[2] + q[2]) * s], size * (0.5 + 1.1 * rnd() * rnd()), rnd() < 0.62 ? spot : 0); }
    },
    /** Кровь прямо на стену за раной (выстрел навылет) — если стена близко. */
    behind(p, d, size, max = 5){ const h = rays.ray(p, d, max); if (h) g.mark(h.p, h.n, size * (0.7 + 0.6 * rnd()) * (1 - h.t / max * 0.4), 0, g.time + h.t / 30, 1.15); },
    /** Мясо или мрамор: kind 0 — мясо, 1 — мрамор, 2 — кость. */
    gib(p, v, size, kind, slab = 0){ spare(); const q = {kind, size, slab, shape: Math.floor(rnd() * 6), p0: p.slice(), v0: v.slice(), t0: g.time, end: g.time + (kind === 1 ? 5 + rnd() * 4 : KEEP * (0.92 + 0.16 * rnd())), ax: norm(ball()), w: 5 + rnd() * 12, a0: rnd() * 6, n: 0, rest: false, hit: null, p: p.slice(), a: 0, trail: kind === 0 ? g.time + 0.05 : 1e9}; next(q); gibs.push(q); },
    /** Орган, мышца, кость или осколок скорлупы (имя формы — anatomy.js). */
    organ(name, p, v, scale, soft){ spare(); const size = SIZE[name] * scale * (0.88 + 0.24 * rnd()), q = {kind: soft ? 0 : 1, o: name, soft, size, shape: 0, seed: rnd() * 60, p0: p.slice(), v0: v.slice(), t0: g.time, end: g.time + KEEP * (0.92 + 0.16 * rnd()), ax: norm(ball()), w: 3 + rnd() * 9, a0: rnd() * 6, n: 0, rest: false, hit: null, p: p.slice(), a: 0, Q: [0, 0, 0, 1], sq: 1, trail: soft ? g.time + 0.05 : g.time + 0.1}; q.a = q.a0; next(q); gibs.push(q); },
    /** Каждый кадр: только куски — у них отскоки. */
    tick(dt){
      g.time += dt; const T = g.time;
      for (let i = gibs.length - 1; i >= 0; i--){
        const q = gibs[i]; if (T > q.end){ gibs.splice(i, 1); continue; } if (q.rest){ if (q.o && q.lie < 1) settle(q, dt); continue; }
        let k = 0; while (q.hit && T >= q.t0 + q.hit.t && k++ < 3) bounce(q); if (q.rest) continue;
        const u = T - q.t0; q.p[0] = q.p0[0] + q.v0[0] * u; q.p[1] = q.p0[1] + q.v0[1] * u - G * u * u / 2; q.p[2] = q.p0[2] + q.v0[2] * u; q.a = q.a0 + q.w * u; if (q.o){ turn(q.ax, q.a, q.Q); q.sq += (1 - q.sq) * Math.min(1, dt * 11); }
        if (T > q.trail && q.n < 2){ q.trail = T + 0.045; const s = 0.018 + 0.02 * rnd(); g.drop(q.p, [q.v0[0] * 0.25 + sr() * 0.5, (q.v0[1] - G * u) * 0.25, q.v0[2] * 0.25 + sr() * 0.5], s, rnd() < 0.45 ? 1 : 0); }
      }
    },
    along: (n, v) => along(n, v),
    /** Дуга до первого столкновения: {t, p, n, v} или null. */
    arc: (p, v, gr = G, T = 2.4) => arc(p, v, gr, T),
    clear(){ drops.clear(); marks.clear(); scars.clear(); g.scarT = -9; puffs.clear(); gibs.length = 0; },
  };
  // места больше нет: самый старый кусок не пропадает разом, а съёживается
  function spare(){ if (gibs.length < MAXG) return; for (const q of gibs) if (q.end > g.time + 1.2){ q.end = g.time + 1.2; break; } while (gibs.length > MAXG * 1.2) gibs.shift(); }
  const turn = (x, a, o) => { const s = Math.sin(a / 2); o[0] = x[0] * s; o[1] = x[1] * s; o[2] = x[2] * s; o[3] = Math.cos(a / 2); return o; }, mul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  // упал: валится на плоский бок и чуть оплывает, а не стоит на ребре
  function lay(q, n){
    q.lie = 0; q.n0 = n.slice(); q.q0 = q.Q.slice(); const [x, y, z, w] = q.Q; let u = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)], d = u[0] * n[0] + u[1] * n[1] + u[2] * n[2]; if (d < 0){ u = u.map(k => -k); d = -d; }
    const c = [u[1] * n[2] - u[2] * n[1], u[2] * n[0] - u[0] * n[2], u[0] * n[1] - u[1] * n[0]], l = Math.hypot(c[0], c[1], c[2], 1 + d) || 1; q.q1 = mul([c[0] / l, c[1] / l, c[2] / l, (1 + d) / l], q.Q); if (q.q1.reduce((s, k, i) => s + k * q.q0[i], 0) < 0) q.q1 = q.q1.map(k => -k);
    q.pa = q.p.slice(); q.pb = q.at0.map((k, i) => k + n[i] * q.size * HALF[q.o] * (q.soft ? 0.74 : 0.92)); if (q.soft) g.mark(q.at0, n, q.size * (1.7 + rnd()), 0, g.time + 0.1, 1 + 0.3 * rnd());
  }
  function settle(q, dt){ q.lie = Math.min(1, q.lie + dt * 5.5); const k = q.lie * q.lie * (3 - 2 * q.lie); let l = 0; for (let i = 0; i < 4; i++){ q.Q[i] = q.q0[i] + (q.q1[i] - q.q0[i]) * k; l += q.Q[i] * q.Q[i]; } l = Math.sqrt(l) || 1; for (let i = 0; i < 4; i++) q.Q[i] /= l; for (let i = 0; i < 3; i++) q.p[i] = q.pa[i] + (q.pb[i] - q.pa[i]) * k; q.sq = q.soft ? 1 - 0.18 * k - 0.16 * Math.sin(k * 3.14) : 1; }
  const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  function along(n, v){                                         // угол вытянутости в осях пятна (те же оси строит шейдер)
    const ux = Math.abs(n[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0], x = norm([ux[1] * n[2] - ux[2] * n[1], ux[2] * n[0] - ux[0] * n[2], ux[0] * n[1] - ux[1] * n[0]]), y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]];
    return Math.atan2(v[0] * y[0] + v[1] * y[1] + v[2] * y[2], v[0] * x[0] + v[1] * x[1] + v[2] * x[2]);
  }
  // дуга: 5 отрезков луча; {t, p, n, v} первого попадания
  function arc(p, v, gr, T){
    const N = 5; let a = p.slice(), t0 = 0;
    for (let i = 1; i <= N; i++){
      const t = T * Math.pow(i / N, 1.25), b = [p[0] + v[0] * t, p[1] + v[1] * t - gr * t * t / 2, p[2] + v[2] * t], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(d[0], d[1], d[2]) || 1e-6, h = rays.ray(a, [d[0] / l, d[1] / l, d[2] / l], l);
      if (h){ const u = t0 + (t - t0) * h.t / l; return {t: u, p: h.p.slice(), n: h.n.slice(), v: [v[0], v[1] - gr * u, v[2]]}; }
      a = b; t0 = t;
    }
    return null;
  }
  // большое пятно не должно свисать с края: ужимаем, пока под ним не окажется опора
  function fit(p, n, s){
    const ux = Math.abs(n[1]) > 0.7 ? [1, 0, 0] : [0, 1, 0], x = norm([ux[1] * n[2] - ux[2] * n[1], ux[2] * n[0] - ux[0] * n[2], ux[0] * n[1] - ux[1] * n[0]]), y = [n[1] * x[2] - n[2] * x[1], n[2] * x[0] - n[0] * x[2], n[0] * x[1] - n[1] * x[0]], m = [-n[0], -n[1], -n[2]];
    for (let i = 0; i < 3; i++){ let ok = true; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]){ const r = s * 0.85, q = [0, 1, 2].map(k => p[k] + n[k] * 0.12 + (x[k] * a + y[k] * b) * r), h = rays.ray(q, m, 0.34); if (!h || h.n[0] * n[0] + h.n[1] * n[1] + h.n[2] * n[2] < 0.8){ ok = false; break; } } if (ok) return s; s *= 0.62; }
    return s;
  }
  // насколько закрыто небо над этим местом: 0 — открыто, 0,45 — под крышей. Спрашиваем один раз на клетку 1,5 м
  const roof = new Map();
  function shut(p, n){ const k = Math.round(p[0] / 1.5) + 512 + (Math.round(p[2] / 1.5) + 512) * 1024 + (Math.round(p[1] / 2) + 64) * 1048576; let v = roof.get(k); if (v === undefined){ const h = rays.ray([p[0] + n[0] * 0.15, p[1] + n[1] * 0.15 + 0.05, p[2] + n[2] * 0.15], [0, 1, 0], 40); v = h ? 0.45 - 0.28 * Math.min(1, h.t / 25) : 0; if (roof.size > 4000) roof.clear(); roof.set(k, v); } return v; }
  // потёк по стене из-под пятна: ниже стены не свисает
  function drip(p, n, size, at){
    const l = Math.hypot(n[0], n[2]) || 1, x = [n[2] / l, 0, -n[0] / l], y = norm([n[0] * n[1], n[1] * n[1] - 1, n[2] * n[1]]), a = (rnd() + rnd() - 1) * 0.52 * size, b = (0.05 + 0.25 * rnd()) * size, w = 0.020 + 0.022 * rnd() + 0.018 * Math.min(1, size), o = [0, 1, 2].map(i => p[i] + x[i] * a + y[i] * b); let L = (0.22 + 0.45 * rnd() + 0.9 * rnd() ** 3) * Math.min(1.5, 0.45 + size * 1.3), ok = false;
    for (let i = 0; i < 4 && !ok; i++){ const e = [0, 1, 2].map(j => o[j] + y[j] * (L + 0.04) + n[j] * 0.12), h = rays.ray(e, [-n[0], -n[1], -n[2]], 0.3); ok = !!h && h.n[0] * n[0] + h.n[1] * n[1] + h.n[2] * n[2] > 0.8; if (!ok) L *= 0.55; } if (!ok) return;
    if (marks.room(o, n, 0.01, g.time, KEEP) === -2) return; marks.set(-1, at + 0.15, o, 0.01, [o[0] + n[0] * 0.013, o[1] + n[1] * 0.013, o[2] + n[2] * 0.013, at + 0.15 + 0.5 * rnd(), n[0], n[1], n[2], w, rnd() * 90, L, 0, 3]);
  }
  function next(q){ q.hit = arc(q.p0, q.v0, G, 3); }
  function bounce(q){
    const h = q.hit, v = h.v, n = h.n, vn = v[0] * n[0] + v[1] * n[1] + v[2] * n[2], e = q.kind === 0 ? 0.22 : 0.36, f = q.kind === 0 ? 0.55 : 0.72; q.a0 += q.w * h.t; q.a = q.a0;
    if (g.slap && q.n < 2 && -vn > 2) g.slap(h.p, q.kind, q.size, -vn); if (q.kind === 0 && q.n < 3 && -vn > 1) g.mark(h.p, n, q.size * (1.9 + rnd() * 1.4), 0, g.time, 1 + 0.4 * rnd());
    q.at0 = h.p.slice(); if (q.soft) q.sq = Math.max(0.6, 1 + vn * 0.05); const nv = [(v[0] - n[0] * vn) * f - n[0] * vn * e, (v[1] - n[1] * vn) * f - n[1] * vn * e, (v[2] - n[2] * vn) * f - n[2] * vn * e]; q.n++;
    q.p0 = [h.p[0] + n[0] * (0.03 + q.size * 0.25), h.p[1] + n[1] * (0.03 + q.size * 0.25), h.p[2] + n[2] * (0.03 + q.size * 0.25)]; q.p = q.p0.slice(); q.t0 += h.t; q.w *= 0.5;
    if (n[1] > 0.6 && Math.hypot(...nv) < 1.6 || q.n > 6){ q.rest = true; q.hit = null; if (q.o) lay(q, n); return; } q.v0 = nv; next(q); if (!q.hit) return; if (q.hit.t < 0.02){ q.rest = true; q.hit = null; if (q.o) lay(q, n); }
  }
  return g;
}
export {ball};
