// Лучи и шары по коробкам карты: то, что в Unity делает физика (Raycast, SphereCast, CheckSphere). Координаты игровые: x восток, y вверх, z север.
// Невидимую стену границы (флаг 4) пули и цепь пролетают, как в Unity (слой Ignore Raycast).
import {cellList, overlaps, rayDown} from '../map/phys.js';

const _n = [0, 0, 0];
export function makeRays(W){
  const B = W.B, F = W.F, stamp = new Uint32Array(W.n + 16); let st = 0;
  const hit = {t: 0, n: [0, 1, 0], p: [0, 0, 0], idx: -1};
  let best, bi, ox, oy, oz, dx, dy, dz, R;
  function box(i){
    const o = i * 15, x = ox - B[o], y = oy - B[o + 1], z = oz - B[o + 2]; let t0 = 0, t1 = best, ax = -1, sg = 0;
    for (let a = 0; a < 3; a++){
      const k = o + 3 + a * 3, lo = x * B[k] + y * B[k + 1] + z * B[k + 2], ld = dx * B[k] + dy * B[k + 1] + dz * B[k + 2], h = B[o + 12 + a] + R;
      if (ld < 1e-9 && ld > -1e-9){ if (lo < -h || lo > h) return; continue; }
      let p = (-h - lo) / ld, q = (h - lo) / ld, s = -1; if (p > q){ const w = p; p = q; q = w; s = 1; }
      if (p > t0){ t0 = p; ax = a; sg = s; } if (q < t1) t1 = q; if (t0 > t1) return;
    }
    if (ax < 0) return;                                       // начало луча внутри коробки — как Raycast в Unity, такую не замечаем
    best = t0; bi = i; const k = o + 3 + ax * 3; _n[0] = B[k] * sg; _n[1] = B[k + 1] * sg; _n[2] = B[k + 2] * sg;
  }
  /** Луч из o по направлению d (единичному) до len; r — толщина (0 — точка). Возвращает hit {t, p, n} или null. Объект один на всех — копировать. */
  function ray(o, d, len, r = 0){
    ox = o[0]; oy = o[1]; oz = o[2]; dx = d[0]; dy = d[1]; dz = d[2]; R = r; best = len; bi = -1; st++;
    const CS = W.CS, G0 = W.G0, GN = W.GN;
    let cx = Math.floor((ox - G0) / CS), cz = Math.floor((oz - G0) / CS), t = 0;
    const sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1, ix = Math.abs(dx) > 1e-9 ? CS / Math.abs(dx) : 1e9, iz = Math.abs(dz) > 1e-9 ? CS / Math.abs(dz) : 1e9;
    let tx = Math.abs(dx) > 1e-9 ? ((G0 + (cx + (sx > 0 ? 1 : 0)) * CS) - ox) / dx : 1e9, tz = Math.abs(dz) > 1e-9 ? ((G0 + (cz + (sz > 0 ? 1 : 0)) * CS) - oz) / dz : 1e9;
    for (let g = 0; g < 90 && t <= best; g++){
      if (cx >= 0 && cz >= 0 && cx < GN && cz < GN){ const L = W.cells[cz * GN + cx]; for (let i = 0; i < L.length; i++){ const q = L[i]; if (stamp[q] === st) continue; stamp[q] = st; if (F[q] & 4) continue; box(q); } }
      else if ((cx < 0 && sx < 0) || (cz < 0 && sz < 0) || (cx >= GN && sx > 0) || (cz >= GN && sz > 0)) break;
      if (tx < tz){ t = tx; tx += ix; cx += sx; } else { t = tz; tz += iz; cz += sz; }
    }
    for (let i = 0; i < W.dyn.length; i++) box(W.dyn[i]);
    if (bi < 0) return null;
    hit.t = best; hit.idx = bi; hit.n[0] = _n[0]; hit.n[1] = _n[1]; hit.n[2] = _n[2]; hit.p[0] = ox + dx * best; hit.p[1] = oy + dy * best; hit.p[2] = oz + dz * best;
    return hit;
  }
  const _d = [0, 0, 0], _h = {ny: 0};
  /** Чисто ли между точками. */
  function clear(a, b){
    _d[0] = b[0] - a[0]; _d[1] = b[1] - a[1]; _d[2] = b[2] - a[2]; const l = Math.hypot(_d[0], _d[1], _d[2]); if (l < 1e-4) return true; _d[0] /= l; _d[1] /= l; _d[2] /= l; return !ray(a, _d, l);
  }
  /** Высота пола под точкой: луч вниз с высоты y + up на len. Нет пола — fb. */
  function ground(x, y, z, fb, up = 1.6, len = 5){ const g = rayDown(W, x, y + up, z, len, _h); return g > -1e8 ? g : fb; }
  const check = (p, r) => overlaps(W, p[0], p[1], p[2], r);
  return {W, ray, clear, ground, check};
}
