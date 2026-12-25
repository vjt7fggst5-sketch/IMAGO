// Падение тяжёлых кусков: каждая кость — твёрдое тело, суставы держат и гнутся не дальше положенного. Метод — position based dynamics (Müller, «Detailed Rigid Body Simulation with XPBD»): просто и не взрывается.
// Координаты E: игровые, но x с обратным знаком — так модель и мир повёрнуты одинаково, без зеркала. Тот же расчёт — в Unity (Scripts/Enemies/Ragdoll.cs).
const GR = 15, cl = (x, a, b) => x < a ? a : x > b ? b : x;
export const qm = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qr = (q, v) => { const x = q[0], y = q[1], z = q[2], w = q[3], a = 2 * (y * v[2] - z * v[1]), b = 2 * (z * v[0] - x * v[2]), c = 2 * (x * v[1] - y * v[0]); return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a]; };
const qi = q => [-q[0], -q[1], -q[2], q[3]], cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dt3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], ln = a => Math.hypot(a[0], a[1], a[2]);
function inv3(m){ const [a, b, c, d, e, f, g, h, i] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = 1 / (a * A + b * B + c * C); return [A * D, (c * h - b * i) * D, (b * f - c * e) * D, B * D, (a * i - c * g) * D, (c * d - a * f) * D, C * D, (b * g - a * h) * D, (a * e - b * d) * D]; }

/** pts: [[x, y, z, r]] в координатах E, m — масса. Тело в покое: поворот единичный. */
export function body(pts, m){
  const x = [0, 0, 0]; for (const p of pts) for (let i = 0; i < 3; i++) x[i] += p[i] / pts.length; const L = pts.map(p => [p[0] - x[0], p[1] - x[1], p[2] - x[2], p[3]]), I = [0, 0, 0, 0, 0, 0, 0, 0, 0], k = m / L.length; let size = 0;
  for (const p of L){ const [a, b, c, r] = p, e = 0.4 * k * Math.max(r * r, 0.0009); I[0] += k * (b * b + c * c) + e; I[4] += k * (a * a + c * c) + e; I[8] += k * (a * a + b * b) + e; I[1] -= k * a * b; I[2] -= k * a * c; I[5] -= k * b * c; size = Math.max(size, Math.hypot(a, b, c) + r); } I[3] = I[1]; I[6] = I[2]; I[7] = I[5];
  return {x, q: [0, 0, 0, 1], v: [0, 0, 0], w: [0, 0, 0], im: 1 / m, J: inv3(I), L, size, x0: x.slice(), px: x.slice(), pq: [0, 0, 0, 1], pl: L.map(() => [null, null]), wall: null};
}
const iw = (b, v) => { const a = qr(qi(b.q), v), J = b.J; return qr(b.q, [J[0] * a[0] + J[1] * a[1] + J[2] * a[2], J[3] * a[0] + J[4] * a[1] + J[5] * a[2], J[6] * a[0] + J[7] * a[1] + J[8] * a[2]]); };
const spin = (b, w, h) => { const q = b.q, d = qm([w[0], w[1], w[2], 0], q); let l = 0; for (let i = 0; i < 4; i++){ q[i] += d[i] * h * 0.5; l += q[i] * q[i]; } l = 1 / Math.sqrt(l); for (let i = 0; i < 4; i++) q[i] *= l; };
const gm = (b, r, n) => { const c = cr(r, n); return b.im + dt3(c, iw(b, c)); };           // насколько легко сдвинуть точку r вдоль n
const push = (b, r, n, k) => { for (let i = 0; i < 3; i++) b.x[i] += n[i] * k * b.im; spin(b, iw(b, cr(r, [n[0] * k, n[1] * k, n[2] * k])), 1); };

/** joints: [{a, b — номера тел, la, lb — место сустава в осях тел, max — предел угла}]. ray(o, d, l) → {t, n} или null, всё в координатах E. */
export function simulate(B, joints, dt, ray, frame){
  let hit = 0, at = null, n = cl(Math.ceil(dt / 0.0055), 1, 5); const h = dt / n;
  // что рядом: пол под каждой точкой и стена между серединой тела и точкой — по очереди через кадр
  for (const b of B){
    const s = ln(b.v); b.wall = null; if (s > 1.5){ const u = [b.v[0] / s, b.v[1] / s, b.v[2] / s], W = ray(b.x, u, s * dt + b.size + 0.05); if (W) b.wall = plane(b.x, u, W); }
    for (let i = 0; i < b.L.length; i++){ const L = b.L[i], r = qr(b.q, L), p = [b.x[0] + r[0], b.x[1] + r[1], b.x[2] + r[2]];
      if ((frame + i) % 2 || !b.pl[i][0]){ const up = cl(b.x[1] - p[1] + 0.06, 0.06, 0.7), W = ray([p[0], p[1] + up, p[2]], [0, -1, 0], up + L[3] + 0.10 + Math.max(0, -b.v[1]) * dt * 2.5); b.pl[i][0] = W ? plane([p[0], p[1] + up, p[2]], [0, -1, 0], W) : null; }
      if (!((frame + i) % 2)){ const l = ln(r); if (l > 0.05){ const u = [r[0] / l, r[1] / l, r[2] / l], W = ray(b.x, u, l + L[3] + 0.03); b.pl[i][1] = W ? plane(b.x, u, W) : null; } } }
  }
  for (let e = 0; e < n; e++){
    for (const b of B){ b.px = b.x.slice(); b.pq = b.q.slice(); b.v[1] -= GR * h; b.vn = null; for (let i = 0; i < 3; i++) b.x[i] += b.v[i] * h; spin(b, b.w, h); }
    for (let it = 0; it < 2; it++) for (const j of joints){
      const a = B[j.a], b = B[j.b], lim = j.max; if (lim < 3){ const r = qm(qi(a.q), b.q), s = r[3] < 0 ? -1 : 1, an = 2 * Math.acos(Math.min(1, Math.abs(r[3]))); if (an > lim){ const l = Math.hypot(r[0], r[1], r[2]) || 1, ax = qr(a.q, [r[0] * s / l, r[1] * s / l, r[2] * s / l]), wa = dt3(ax, iw(a, ax)), wb = dt3(ax, iw(b, ax)), k = (an - lim) / (wa + wb); spin(a, iw(a, [ax[0] * k, ax[1] * k, ax[2] * k]), 1); spin(b, iw(b, [-ax[0] * k, -ax[1] * k, -ax[2] * k]), 1); } }
      const ra = qr(a.q, j.la), rb = qr(b.q, j.lb), d = [b.x[0] + rb[0] - a.x[0] - ra[0], b.x[1] + rb[1] - a.x[1] - ra[1], b.x[2] + rb[2] - a.x[2] - ra[2]], c = ln(d); if (c < 1e-6) continue; const N = [d[0] / c, d[1] / c, d[2] / c], k = c / (gm(a, ra, N) + gm(b, rb, N)); push(a, ra, N, k); push(b, rb, N, -k);
    }
    for (const b of B){ for (let i = 0; i < b.L.length; i++) for (const P of [b.pl[i][0], b.pl[i][1], b.wall]) if (P){
      const L = b.L[i], r = qr(b.q, L), nn = P.n, y = b.x[0] * nn[0] + b.x[1] * nn[1] + b.x[2] * nn[2] + dt3(r, nn) - P.d - L[3]; if (y >= 0 || y < -0.5) continue; const k = Math.min(-y, 0.06) / gm(b, r, nn), deep = Math.max(0, -y - 0.012) / -y, x0 = b.x[0], x1 = b.x[1], x2 = b.x[2]; push(b, r, nn, k); if (deep > 0){ b.px[0] += (b.x[0] - x0) * deep; b.px[1] += (b.x[1] - x1) * deep; b.px[2] += (b.x[2] - x2) * deep; }      // глубоко утонул — вынести без толчка
      const r1 = qr(b.q, L), r0 = qr(b.pq, L), m = [b.x[0] + r1[0] - b.px[0] - r0[0], b.x[1] + r1[1] - b.px[1] - r0[1], b.x[2] + r1[2] - b.px[2] - r0[2]], z = dt3(m, nn), f = [m[0] - nn[0] * z, m[1] - nn[1] * z, m[2] - nn[2] * z], l = ln(f); if (l > 1e-6){ const u = [f[0] / l, f[1] / l, f[2] / l], g = l / gm(b, r1, u); push(b, r1, u, -Math.min(g, 0.75 * k)); }
      (b.vn = b.vn || []).push([i, P]); } }
    for (const b of B){
      const v0 = b.v, w0 = b.w, q = qm(b.q, qi(b.pq)), s = q[3] < 0 ? -2 / h : 2 / h; b.v = [(b.x[0] - b.px[0]) / h, (b.x[1] - b.px[1]) / h, (b.x[2] - b.px[2]) / h]; b.w = [q[0] * s, q[1] * s, q[2] * s]; if (b.vn) for (const [i, P] of b.vn){ const r = qr(b.q, b.L[i]), c = cr(w0, r), was = (v0[0] + c[0]) * P.n[0] + (v0[1] + c[1]) * P.n[1] + (v0[2] + c[2]) * P.n[2]; if (was < -0.9){ if (-was > hit){ hit = -was; at = [b.x[0] + r[0], b.x[1] + r[1], b.x[2] + r[2]]; } if (was < -2.2){ const k = -was * 0.16 / b.vn.length / gm(b, r, P.n), J = [P.n[0] * k, P.n[1] * k, P.n[2] * k]; for (let j = 0; j < 3; j++) b.v[j] += J[j] * b.im; const dw = iw(b, cr(r, J)); for (let j = 0; j < 3; j++) b.w[j] += dw[j]; } } }
      const kv = b.vn ? 1 - Math.min(0.5, 1.6 * h) : 1 - 0.12 * h, kw = b.vn ? 1 - Math.min(0.5, 5 * h) : 1 - 0.5 * h; for (let j = 0; j < 3; j++){ b.v[j] *= kv; b.w[j] *= kw; } const sp = ln(b.v), sw = ln(b.w); if (sp > 30) for (let j = 0; j < 3; j++) b.v[j] *= 30 / sp; if (sw > 26) for (let j = 0; j < 3; j++) b.w[j] *= 26 / sw; }
    for (const j of joints){ const a = B[j.a], b = B[j.b], k = Math.min(0.5, 6 * h); for (let i = 0; i < 3; i++){ const d = (b.w[i] - a.w[i]) * k, s = a.im / (a.im + b.im); a.w[i] += d * s; b.w[i] -= d * (1 - s); } }      // мясо и сухожилия вяжут суставы
  }
  return {hit, at};
}
const plane = (o, u, W) => { const n = [W.n[0], W.n[1], W.n[2]], p = [o[0] + u[0] * W.t, o[1] + u[1] * W.t, o[2] + u[2] * W.t]; return {n, d: dt3(p, n)}; };
/** Матрица 3×4 тела: куда ушла точка, которая в покое была в координатах E. */
export function mat(b, o){ const [x, y, z, w] = b.q, xx = x * x, yy = y * y, zz = z * z; o[0] = 1 - 2 * (yy + zz); o[1] = 2 * (x * y - z * w); o[2] = 2 * (x * z + y * w); o[4] = 2 * (x * y + z * w); o[5] = 1 - 2 * (xx + zz); o[6] = 2 * (y * z - x * w); o[8] = 2 * (x * z - y * w); o[9] = 2 * (y * z + x * w); o[10] = 1 - 2 * (xx + yy); for (let r = 0; r < 3; r++) o[r * 4 + 3] = b.x[r] - o[r * 4] * b.x0[0] - o[r * 4 + 1] * b.x0[1] - o[r * 4 + 2] * b.x0[2]; return o; }
