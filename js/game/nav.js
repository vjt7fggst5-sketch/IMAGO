// Поиск дороги по земле: сетка 224×224 (клетка 1 м), та же, что в Unity (arena_nav.bytes). Бит 1 — Послушник, 2 — Агнец, 4 — Исполин и Маг.
// Метро и всё, куда можно подняться пешком (плита у старта, постамент, башни, монорельс, Зал), — отдельный слой: узлы с высотой пола и связями
// (arena/under.bin, делает arenaview/mkunder.mjs). Лестницы связывают его с улицей, поэтому Послушники бегут за героем вниз и вверх. Крупные наверх не лезут,
// а в метро их переносит круг (waves.js, strays).
// Поле расстояний до героя считается корзинами (цены 5 и 7 вместо 1 и √2) — в несколько раз быстрее кучи.
export const SMALL = 1, BIG = 2, HUGE = 4;
export function makeNav(buf, ubuf){
  const dv = new DataView(buf), N = dv.getUint32(4, true), X0 = dv.getFloat32(12, true), Z0 = dv.getFloat32(16, true), C = dv.getFloat32(20, true), g = new Uint8Array(buf, 24, N * N), INF = 1 << 28;
  const F = {1: {d: new Int32Array(N * N).fill(INF), ok: false}, 2: {d: new Int32Array(N * N).fill(INF), ok: false}, 4: {d: new Int32Array(N * N).fill(INF), ok: false}}, order = [1, 2, 4];
  const Q = Array.from({length: 8}, () => new Int32Array(N * N)), qn = new Int32Array(8); let next = 0, timer = 0;
  const walk = (i, j, m) => i >= 0 && j >= 0 && i < N && j < N && (g[j * N + i] & m) !== 0, ci = x => Math.floor((x - X0) / C), cj = z => Math.floor((z - Z0) / C);
  /** Можно ли стоять в (x, z). y — высота ног, если враг может быть под улицей. */
  const walkAt = (x, z, m, y = 0) => { const i = ci(x), j = cj(z); if (y > -1.3 && y < 1.05 && walk(i, j, m)) return true; const L = at.get(j * N + i); if (!L) return false; const up = y > -0.3 && y < 1.05 ? 0.9 : 1.3; for (const k of L){ const d = uy[k] - y; if (d < up && d > -1.3 && (ub[k] & m)) return true; } return false; };
  /** На каком узле стоит враг: −1 — на улице. У края пандуса в самой клетке может быть только нижний этаж — тогда берём соседнюю. */
  function on(x, z, y, m){ const I = ci(x), J = cj(z); if (y > -0.9 && y < 1.05 && walk(I, J, m)) return -1; let k = node(I, J, y, 0.8); if (k >= 0) return k; let bd = 1e9; for (let e = 0; e < 8; e++){ const t = node(I + DI[e], J + DJ[e], y, 0.8); if (t < 0) continue; const d = Math.hypot(X0 + (ui[t] + 0.5) * C - x, Z0 + (uj[t] + 0.5) * C - z); if (d < bd){ bd = d; k = t; } } return k >= 0 ? k : node(I, J, y, 1.6); }
  function line(ax, az, bx, bz, m, y = 0, both = false){
    if (n && (both || y < -0.3 || y > 0.9 || !walk(ci(ax), cj(az), m))){ const dx = bx - ax, dz = bz - az, c = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (C * 0.4))); let h = y, was = -1; for (let s = 0; s <= c; s++){ const x = ax + dx * s / c, z = az + dz * s / c, k = node(ci(x), cj(z), h, 0.8); if (k >= 0 && (ub[k] & m)){ if (was >= 0 && k !== was && !linked(was, k)) return false; h = uy[k]; was = k; } else if (h > -0.9 && h < 1.05 && walk(ci(x), cj(z), m)){ h = 0; was = -1; } else return false; } return true; }
    const dx = bx - ax, dz = bz - az, c = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (C * 0.5))); for (let s = 0; s <= c; s++){ const k = s / c; if (!walk(ci(ax + dx * k), cj(az + dz * k), m)) return false; } return true;
  }
  // ---- слой метро
  const n = ubuf ? new DataView(ubuf).getUint32(4, true) : 0, ub = new Uint8Array(n), uup = new Uint8Array(n), ui = new Uint8Array(n), uj = new Uint8Array(n), uy = new Float32Array(n), nb = new Int32Array(n * 8), at = new Map(), DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1], doors = [];
  for (let k = 0; k < n; k++){ const o = 8 + k * 24, dv2 = new DataView(ubuf, o, 24); ui[k] = dv2.getUint8(0); uj[k] = dv2.getUint8(1); ub[k] = dv2.getUint8(2); uup[k] = dv2.getUint8(3); uy[k] = dv2.getInt16(4, true) / 100; for (let q = 0; q < 8; q++){ const t = dv2.getUint16(8 + q * 2, true); nb[k * 8 + q] = t === 0xffff ? -1 : t; } const c = uj[k] * N + ui[k]; if (at.has(c)) at.get(c).push(k); else at.set(c, [k]); if (uup[k]) doors.push(k); }
  const U = {1: new Int32Array(n).fill(INF), 2: new Int32Array(n).fill(INF), 4: new Int32Array(n).fill(INF)}, SURF = -0.34, down = new Map(); for (const k of doors) for (let q = 0; q < 8; q++) if (uup[k] >> q & 1){ const c = (uj[k] + DJ[q]) * N + ui[k] + DI[q]; if (down.has(c)) down.get(c).push(k); else down.set(c, [k]); }
  const cost = q => q < 4 ? 5 : 7, H = {1: -1, 2: -1, 4: -1};        // H — узел под героем для каждого размера, −1 — герой на улице
  const linked = (a, b) => { for (let e = 0; e < 8; e++) if (nb[a * 8 + e] === b) return true; return false; };      // между клетками есть проход, а не перила соседнего марша
  function node(i, j, y, tol){ const L = at.get(j * N + i); if (!L) return -1; let b = -1, bd = tol; for (const k of L){ const d = Math.abs(uy[k] - y); if (d < bd){ bd = d; b = k; } } return b; }
  /** Узел под героем: пол не выше ног, в клетке или рядом (стоит на перилах). Выше улицы — только если пол узла ближе, чем сама улица. */
  function under(x, y, z, m){ if (!n) return -1; const I = ci(x), J = cj(z), hi = y > SURF; let b = -1, bd = 1e9; for (let r = 0; r <= 3; r++){ for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++){ if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; if (hi && walk(I + di, J + dj, m) && y + 0.6 + r < bd){ bd = y + 0.6 + r; b = -2; } for (const k of at.get((J + dj) * N + I + di) || []){ if (hi && !(ub[k] & m)) continue; const d = y + 0.6 - uy[k]; if (d >= 0 && d + r < bd){ bd = d + r; b = k; } } } if (b >= 0 && !hi) return b; } return b < 0 ? -1 : b; }
  function flood(m, L){ const u = U[m]; const q = []; for (const [k, v] of L) if ((ub[k] & m) && v < u[k]){ u[k] = v; q.push(k); } for (let h = 0; h < q.length && h < 60000; h++){ const k = q[h], v = u[k]; for (let e = 0; e < 8; e++){ const t = nb[k * 8 + e]; if (t < 0 || !(ub[t] & m)) continue; const w = v + cost(e) + (Math.abs(uy[t] - uy[k]) > 0.9 ? 6 : 0); if (w < u[t]){ u[t] = w; q.push(t); } } } }
  function build(m, x, z, y = 0){
    const u = U[m]; u.fill(INF); const k = H[m] = under(x, y, z, m); if (k < 0){ surface(m, x, z, null); const L = []; for (const e of doors) for (let q = 0; q < 8; q++) if (uup[e] >> q & 1){ const v = F[m].d[(uj[e] + DJ[q]) * N + ui[e] + DI[q]]; if (v < INF) L.push([e, v + cost(q)]); } if (L.length) flood(m, L.sort((a, b) => a[1] - b[1])); return; }
    const S0 = [[k, 0]]; if (!(ub[k] & m)) for (let r = 0, L = [k], seen = new Set(L); r < 5 && S0.length < 2; r++){ const M = []; for (const c of L) for (let e = 0; e < 8; e++){ const t = nb[c * 8 + e]; if (t >= 0 && !seen.has(t)){ seen.add(t); M.push(t); if (ub[t] & m) S0.push([t, (r + 1) * 5]); } } L = M; }
    flood(m, S0); const L = []; for (const e of doors) if (u[e] < INF) for (let q = 0; q < 8; q++) if (uup[e] >> q & 1){ const c = (uj[e] + DJ[q]) * N + ui[e] + DI[q]; if (g[c] & m) L.push([c, u[e] + cost(q)]); } surface(m, x, z, L.sort((a, b) => a[1] - b[1])); const D = [], d = F[m].d; for (const e of doors) for (let q = 0; q < 8; q++) if (uup[e] >> q & 1){ const v = d[(uj[e] + DJ[q]) * N + ui[e] + DI[q]] + cost(q); if (v < u[e]) D.push([e, v]); } if (D.length) flood(m, D.sort((a, b) => a[1] - b[1]));      // и с улицы — в другие дома: оттуда к герою тоже есть дорога, вниз и снова вверх
  }
  function surface(m, x, z, L){
    const f = F[m], d = f.d; d.fill(INF); qn.fill(0); let left = 0, s0 = 0; const I = ci(x), J = cj(z), push = (k, v) => { d[k] = v; const b = v & 7; Q[b][qn[b]++] = k; left++; };
    if (!L) for (let r = 0, ok = false; r <= 8 && !ok; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++){ if (Math.abs(di) !== r && Math.abs(dj) !== r) continue; if (!walk(I + di, J + dj, m)) continue; const v = Math.round(Math.hypot(di, dj) * 5) & 7; const k = (J + dj) * N + I + di; if (v < d[k]){ push(k, v); ok = true; } }
    for (let v = L && L.length ? L[0][1] : 0; left > 0 || (L && s0 < L.length); v++){
      if (L){ if (!left) v = Math.max(v, L[s0][1]); while (s0 < L.length && L[s0][1] <= v){ if (d[L[s0][0]] > v) push(L[s0][0], v); s0++; } }
      const b = v & 7; for (let h = 0; h < qn[b]; h++){
        const k = Q[b][h]; left--; if (d[k] !== v) continue; const i = k % N, j = (k / N) | 0;
        const l = i > 0 && (g[k - 1] & m), r = i < N - 1 && (g[k + 1] & m), u = j > 0 && (g[k - N] & m), w = j < N - 1 && (g[k + N] & m);
        if (l && d[k - 1] > v + 5) push(k - 1, v + 5); if (r && d[k + 1] > v + 5) push(k + 1, v + 5); if (u && d[k - N] > v + 5) push(k - N, v + 5); if (w && d[k + N] > v + 5) push(k + N, v + 5);
        if (l && u && (g[k - N - 1] & m) && d[k - N - 1] > v + 7) push(k - N - 1, v + 7); if (r && u && (g[k - N + 1] & m) && d[k - N + 1] > v + 7) push(k - N + 1, v + 7);
        if (l && w && (g[k + N - 1] & m) && d[k + N - 1] > v + 7) push(k + N - 1, v + 7); if (r && w && (g[k + N + 1] & m) && d[k + N + 1] > v + 7) push(k + N + 1, v + 7);
      }
      qn[b] = 0;
    }
    f.ok = true;
  }
  const out = {x: 0, z: 0, len: 0}, shut = [], ROOM = {1: 0.42, 2: 0.9, 4: 1.2};
  return {N, walkAt, line, build, F,
    /** Перекрыть клетки, где лежит упавшая машина: hit(x, z, r) — занято ли место для тела радиусом r; box — где искать [x0, z0, x1, z1]. */
    block(hit, box){ for (let j = Math.max(0, cj(box[1])); j <= Math.min(N - 1, cj(box[3])); j++) for (let i = Math.max(0, ci(box[0])); i <= Math.min(N - 1, ci(box[2])); i++){ const k = j * N + i; let v = g[k]; for (const m of order) if (v & m && hit(X0 + (i + 0.5) * C, Z0 + (j + 0.5) * C, ROOM[m])) v &= ~m; if (v !== g[k]){ shut.push(k, g[k]); g[k] = v; } } },
    /** Новый бой: дороги снова открыты. */
    unblock(){ while (shut.length){ const v = shut.pop(); g[shut.pop()] = v; } },
    tick(x, z, dt, y = 0){ timer -= dt; if (timer > 0) return; timer = 0.1; build(order[next], x, z, y); next = (next + 1) % 3; },
    /** Герой на узле (наверху или в метро), и к нему есть лестница. */
    high(m){ return H[m] >= 0; },
    /** Есть ли у врага дорога до героя. */
    reach(x, z, m, y = 0){ const i = ci(x), j = cj(z), k = on(x, z, y, m); if (k >= 0) return U[m][k] < INF; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) if (walk(i + di, j + dj, m) && F[m].d[(j + dj) * N + i + di] < INF) return true; return false; },
    /** Куда идти из (x, z) к цели: единичный вектор и длина пути. y, ty — высоты, если кто-то под улицей. */
    steer(x, z, tx, tz, m, y = 0, ty = 0){
      const k0 = n ? on(x, z, y, m) : -1; if (n && (k0 >= 0 || H[m] >= 0 || y < SURF)){
        const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz), I = ci(x), J = cj(z), u = U[m], d = F[m].d; out.len = l; out.x = l > 1e-3 ? dx / l : 0; out.z = l > 1e-3 ? dz / l : 0; if (Math.abs(ty - y) < 1.4 && line(x, z, tx, tz, m, y, true)) return out;
        let k = k0, c = k < 0 ? J * N + I : -1, ax = x, az = z, got = false; if (k < 0 && !walk(I, J, m)) return out;
        for (let s = 0; s < 8; s++){
          let bd = k >= 0 ? u[k] : d[c], bk = -1, bc = -1; if (bd >= INF){ if (!s){ out.x = out.z = 0; out.len = 1e9; } break; }
          if (!s) out.len = bd / 5; if (k >= 0){ for (let e = 0; e < 8; e++){ const t = nb[k * 8 + e]; if (t >= 0 && u[t] < bd){ bd = u[t]; bk = t; bc = -1; } if (uup[k] >> e & 1){ const q = (uj[k] + DJ[e]) * N + ui[k] + DI[e]; if (d[q] < bd){ bd = d[q]; bc = q; bk = -1; } } } }
          else { const i = c % N, j = (c / N) | 0; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++){ const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= N || b >= N) continue; if (d[b * N + a] < bd){ bd = d[b * N + a]; bc = b * N + a; bk = -1; } } for (const t of down.get(c) || []) if (u[t] < bd){ bd = u[t]; bk = t; bc = -1; } }
          if (bk < 0 && bc < 0) break; const i = bk >= 0 ? ui[bk] : bc % N, j = bk >= 0 ? uj[bk] : (bc / N) | 0, cx = X0 + (i + 0.5) * C, cz = Z0 + (j + 0.5) * C; if (s < 1 || line(x, z, cx, cz, m, y, true)){ ax = cx; az = cz; got = true; } else break; k = bk; c = bc;
        }
        if (got){ const ex = ax - x, ez = az - z, el = Math.hypot(ex, ez); if (el > 1e-3){ out.x = ex / el; out.z = ez / el; } } return out;
      }
      const dx = tx - x, dz = tz - z, l = Math.hypot(dx, dz); out.len = l; out.x = l > 1e-3 ? dx / l : 0; out.z = l > 1e-3 ? dz / l : 0;
      const f = F[m], I = ci(x), J = cj(z); if (!f.ok || !walk(I, J, m) || line(x, z, tx, tz, m)) return out;
      const here = f.d[J * N + I]; if (here >= INF) return out; out.len = here / 5 * C;
      let i = I, j = J, ax = X0 + (I + 0.5) * C, az = Z0 + (J + 0.5) * C;
      for (let s = 0; s < 10; s++){
        let bi = i, bj = j, bd = f.d[j * N + i]; for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++){ const ni = i + di, nj = j + dj; if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue; const nd = f.d[nj * N + ni]; if (nd < bd){ bd = nd; bi = ni; bj = nj; } }
        if (bi === i && bj === j) break; i = bi; j = bj; const cx = X0 + (i + 0.5) * C, cz = Z0 + (j + 0.5) * C; if (s < 1 || line(x, z, cx, cz, m)){ ax = cx; az = cz; } else break;
      }
      const ex = ax - x, ez = az - z, el = Math.hypot(ex, ez); if (el > 1e-3){ out.x = ex / el; out.z = ez / el; } return out;
    },
    around(x, z, r0, r1, m, y = 0){ for (let t = 0; t < 24; t++){ const a = Math.random() * Math.PI * 2, r = r0 + (r1 - r0) * Math.random(), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (walkAt(px, pz, m, y)) return [px, pz]; } return null; },
  };
}
