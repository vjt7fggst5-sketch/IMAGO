// Плавные ключи. Раньше тело замирало на каждой позе (разгон — остановка — разгон), отсюда «робот». Здесь движение проходит сквозь позы по дуге:
// скорость в ключе берётся по соседям и гаснет только там, где тело правда меняет направление. И всё тело не движется разом:
// сначала таз и ноги, потом спина, грудь, плечо, локоть — и последней кисть (LEAD: на сколько секунд часть тела опережает кисть).
// Метка ключа: 'hit' — удар: разгон до самого касания и мгновенная остановка; 'stay' — замереть.
export const LEAD = {Hips: 0.055, Spine: 0.045, Chest: 0.032, Neck: 0.03, Head: 0.03, Clavicle: 0.026, UpperArm: 0.017, ForeArm: 0.007, Hand: 0, Thigh: 0.055, Shin: 0.055, Foot: 0.055, Toe: 0.055};
const cache = new WeakMap(), ZERO = [0, 0, 0];
function build(keys){
  const names = new Set(); for (const [, P] of keys) for (const n in P) names.add(n); const n = keys.length, T = keys.map(k => k[0]), out = [];
  for (const b of names){
    const base = b.replace(/_[LR]$/, ''), V = keys.map(k => k[1][b] || ZERO), mi = [], mo = [];
    for (let i = 0; i < n; i++){
      const a = [0, 0, 0], tag = keys[i][2]; if (i > 0 && i < n - 1 && tag !== 'stay') for (let j = 0; j < 3; j++){
        const h0 = T[i] - T[i - 1], h1 = T[i + 1] - T[i], d0 = (V[i][j] - V[i - 1][j]) / h0, d1 = (V[i + 1][j] - V[i][j]) / h1; if (d0 * d1 > 0){ const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0; a[j] = (w0 + w1) / (w0 / d0 + w1 / d1); } }
      mo.push(tag === 'hit' ? [0, 0, 0] : a); mi.push(tag === 'hit' && i ? [0, 1, 2].map(j => (V[i][j] - V[i - 1][j]) / (T[i] - T[i - 1]) * 1.9) : a);
    }
    out.push({b, lead: LEAD[base] || 0, V, mi, mo});
  }
  return {T, out};
}
/** keys: [[время, поза, метка?]…] → поза в момент u. k — сила опережения (0 — всё разом). */
export function flow(keys, u, k = 1){
  let c = cache.get(keys); if (!c) cache.set(keys, c = build(keys)); const {T, out} = c, n = T.length, P = {};
  for (const {b, lead, V, mi, mo} of out){
    const x = Math.min(T[n - 1], Math.max(T[0], u + lead * k * (u < T[n - 1] - 0.12 ? 1 : Math.max(0, (T[n - 1] - u) / 0.12)))); let i = 0; while (i < n - 2 && x > T[i + 1]) i++;
    const h = T[i + 1] - T[i], s = (x - T[i]) / h, s2 = s * s, s3 = s2 * s, a = 2 * s3 - 3 * s2 + 1, d = s3 - 2 * s2 + s, e = -2 * s3 + 3 * s2, f = s3 - s2, A = V[i], B = V[i + 1], M = mo[i], N = mi[i + 1];
    P[b] = [0, 1, 2].map(j => a * A[j] + d * h * M[j] + e * B[j] + f * h * N[j]);
  }
  return P;
}
/** То же для одного числа: путь, высота. keys: [[время, значение]…] */
export function curve1(keys, u){ return flow1(keys.map(([t, v, g]) => [t, {x: [v, 0, 0]}, g]), keys, u); }
const c1 = new WeakMap(); function flow1(q, ref, u){ let r = c1.get(ref); if (!r) c1.set(ref, r = q); return flow(r, u, 0).x[0]; }

const D = Math.PI / 180, rot = ([x, y, z]) => { const a = Math.cos(x * D), b = Math.sin(x * D), c = Math.cos(y * D), d = Math.sin(y * D), e = Math.cos(z * D), f = Math.sin(z * D); return [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c]; };
const mul = (A, B) => { const o = []; for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) o.push(A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]); return o; };
/** Углы кости (XYZ, градусы), чтобы в осях модели она стояла как want, хотя родители повёрнуты на up — от таза и дальше. */
export function local(up, want){
  let H = [1, 0, 0, 0, 1, 0, 0, 0, 1]; for (const e of up) if (e) H = mul(H, rot(e)); const m = mul([H[0], H[3], H[6], H[1], H[4], H[7], H[2], H[5], H[8]], rot(want));
  return [Math.atan2(-m[5], m[8]) / D, Math.asin(Math.max(-1, Math.min(1, m[2]))) / D, Math.atan2(-m[1], m[0]) / D];
}
/** То же, но поза в осях модели задана цепочкой поворотов (сначала последний): бедро, вывернутое вокруг своей оси, а потом отведённое. */
export function localBy(up, list){ let H = [1, 0, 0, 0, 1, 0, 0, 0, 1], W = H; for (const e of up) if (e) H = mul(H, rot(e)); for (const e of list) W = mul(W, rot(e)); const m = mul([H[0], H[3], H[6], H[1], H[4], H[7], H[2], H[5], H[8]], W); return [Math.atan2(-m[5], m[8]) / D, Math.asin(Math.max(-1, Math.min(1, m[2]))) / D, Math.atan2(-m[1], m[0]) / D]; }
