// Поиск дороги по земле: сетка 224×224 (клетка 1 м), та же, что в Unity (arena_nav.bytes). Бит 1 — Послушник, 2 — Агнец, 4 — Исполин и Маг.
// Поле расстояний до героя считается корзинами (цены 5 и 7 вместо 1 и √2) — в несколько раз быстрее кучи.
export const SMALL = 1, BIG = 2, HUGE = 4;
export function makeNav(buf){
  const dv = new DataView(buf), N = dv.getUint32(4, true), X0 = dv.getFloat32(12, true), Z0 = dv.getFloat32(16, true), C = dv.getFloat32(20, true), g = new Uint8Array(buf, 24, N * N), INF = 1 << 28;
  const F = {1: {d: new Int32Array(N * N).fill(INF), ok: false}, 2: {d: new Int32Array(N * N).fill(INF), ok: false}, 4: {d: new Int32Array(N * N).fill(INF), ok: false}}, order = [1, 2, 4];
  const Q = Array.from({length: 8}, () => new Int32Array(N * N)), qn = new Int32Array(8); let next = 0, timer = 0;
  const walk = (i, j, m) => i >= 0 && j >= 0 && i < N && j < N && (g[j * N + i] & m) !== 0, ci = x => Math.floor((x - X0) / C), cj = z => Math.floor((z - Z0) / C);
  const walkAt = (x, z, m) => walk(ci(x), cj(z), m);
  function line(ax, az, bx, bz, m){
    const dx = bx - ax, dz = bz - az, n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (C * 0.5))); for (let s = 0; s <= n; s++){ const k = s / n; if (!walkAt(ax + dx * k, az + dz * k, m)) return false; } return true;
  }
  function build(m, x, z){
    const f = F[m], d = f.d; d.fill(INF); qn.fill(0); let left = 0; const I = ci(x), J = cj(z), push = (k, v) => { d[k] = v; const b = v & 7; Q[b][qn[b]++] = k; left++; };
    for (let r = 0, ok = false; r <= 8 && !ok; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++){ if (Math.abs(di) !== r && Math.abs(dj) !== r) continue; if (!walk(I + di, J + dj, m)) continue; const v = Math.round(Math.hypot(di, dj) * 5) & 7; const k = (J + dj) * N + I + di; if (v < d[k]){ push(k, v); ok = true; } }
    for (let v = 0; left > 0; v++){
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
  const out = {x: 0, z: 0, len: 0};
  return {N, walkAt, line, build, F,
    tick(x, z, dt){ timer -= dt; if (timer > 0) return; timer = 0.1; build(order[next], x, z); next = (next + 1) % 3; },
    /** Куда идти из (x, z) к цели: единичный вектор и длина пути. */
    steer(x, z, tx, tz, m){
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
    around(x, z, r0, r1, m){ for (let t = 0; t < 24; t++){ const a = Math.random() * Math.PI * 2, r = r0 + (r1 - r0) * Math.random(), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (walkAt(px, pz, m)) return [px, pz]; } return null; },
  };
}
