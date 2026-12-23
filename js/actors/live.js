// Жизнь поверх поз в бестиарии: тот же расчёт, что в бою (js/game/life.js) — руки и голова отстают и догоняют, взгляд держит камеру.
// После applyPoses: live(dt, на что смотреть — точка в осях модели или null).
import {Life, LIVE} from '../game/life.js';
export function makeLive(B, BONES, kind){
  const names = BONES.filter(n => B[n]), nb = names.length, idx = {}; names.forEach((n, i) => { idx[n] = i; });
  const par = names.map(n => { let p = B[n].parent; while (p && !(p.name in idx && B[p.name] === p)) p = p.parent; return p ? idx[p.name] : -1; }), rest = new Float32Array(nb * 3), order = [], at = new Float32Array(nb * 3), M = new Float32Array(nb * 12), q = new Float32Array(nb * 4);
  names.forEach((n, i) => { const p = B[n].position; rest.set([p.x, p.y, p.z], i * 3); }); const seen = new Set(), add = i => { if (seen.has(i)) return; if (par[i] >= 0) add(par[i]); seen.add(i); order.push(i); }; for (let i = 0; i < nb; i++) add(i);
  const L = new Life({nb, names, idx, par, rest, order, at}, {...LIVE[kind], lean: 0}), Q = L.Q;
  return (dt, look = null, k = 1) => {
    for (let i = 0; i < nb; i++){ const e = B[names[i]].quaternion; q[i * 4] = e.x; q[i * 4 + 1] = e.y; q[i * 4 + 2] = e.z; q[i * 4 + 3] = e.w; } L.dt = Math.min(dt, 0.05); L.look = look; L.lookW = k; L.solve(q, [0, 0, 0], M);
    for (const i of order){ const o = i * 4, p = par[i] * 4, b = B[names[i]].quaternion; if (p < 0){ b.set(Q[o], Q[o + 1], Q[o + 2], Q[o + 3]); continue; } const ax = -Q[p], ay = -Q[p + 1], az = -Q[p + 2], aw = Q[p + 3], bx = Q[o], by = Q[o + 1], bz = Q[o + 2], bw = Q[o + 3]; b.set(aw * bx + ax * bw + ay * bz - az * by, aw * by - ax * bz + ay * bw + az * bx, aw * bz + ax * by - ay * bx + az * bw, aw * bw - ax * bx - ay * by - az * bz); }
  };
}
