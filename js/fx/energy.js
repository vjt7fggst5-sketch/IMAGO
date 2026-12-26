// Энергия IMAGO: все светящиеся эффекты боя одним способом. Каждый кадр эффект «рисует» себя в общий буфер (Batch) ленточками,
// гранями и пятнами, а один шейдер (energy-glsl.js) придаёт им вид по номеру kind. Рядом второй буфер — искажения воздуха (bend).
// Здесь нет three.js: тот же расчёт переписан в Unity (Scripts/Rendering/Energy.cs, ImagoEnergy.shader) — меняешь тут, меняй и там.
// Эффекты зависят только от времени t и зерна seed, поэтому их можно остановить и отмотать.
export const K = {BOLT: 0, GLOW: 1, FLASH: 2, SMOKE: 3, RING: 4, CRACK: 5, RUNE: 6, CRYSTAL: 7, PLUS: 8, SPARK: 9, SHELL: 10, FIRE: 11, BEAM: 12, VOID: 13, STREAK: 14, PLASMA: 15, SWIRL: 16};
export const WAVE = 0, HEAT = 1, LENS = 2, TWIST = 3;          // виды искажения воздуха
export const STRIDE = 16, BEND = 9;      // x y z  u v  kind life seed power  A.rgb  B.rgb  alpha; у искажений — первые девять
const TAU = Math.PI * 2;

// ---------------------------------------------------------------- числа и векторы
export const rnd = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, sm = x => { x = cl(x); return x * x * (3 - 2 * x); };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const basis = d => { const x = norm(Math.abs(d[1]) > 0.94 ? cross([1, 0, 0], d) : cross([0, 1, 0], d)); return [x, cross(d, x), d]; };       // x, y, z = d
const at = (o, b, x, y, z) => [o[0] + b[0][0] * x + b[1][0] * y + b[2][0] * z, o[1] + b[0][1] * x + b[1][1] * y + b[2][1] * z, o[2] + b[0][2] * x + b[1][2] * y + b[2][2] * z];
const sph = (s, i) => { const z = rnd(s + i * 3.17) * 2 - 1, a = rnd(s + i * 5.31 + 0.5) * TAU, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), z, r * Math.sin(a)]; };

// ---------------------------------------------------------------- буфер
export class Batch {
  constructor(max = 24000, bends = 80){ this.max = max; this.data = new Float32Array(max * STRIDE); this.n = 0; this.maxB = bends * 6; this.bends = new Float32Array(this.maxB * BEND); this.nb = 0; this.cam = [0, 0, 1]; this.right = [1, 0, 0]; this.up = [0, 1, 0]; this.lamps = []; this.nl = 0; this.dark = false; }
  begin(cam, right, up){ this.n = 0; this.nb = 0; this.nl = 0; this.dark = false; this.cam = cam; this.right = right; this.up = up; }
  v(p, u, w, kind, life, seed, pow, A, B, al){
    if (this.n >= this.max) return; const d = this.data, o = this.n++ * STRIDE;
    d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = u; d[o + 4] = w; d[o + 5] = kind; d[o + 6] = life; d[o + 7] = seed; d[o + 8] = pow;
    d[o + 9] = A[0]; d[o + 10] = A[1]; d[o + 11] = A[2]; d[o + 12] = B[0]; d[o + 13] = B[1]; d[o + 14] = B[2]; d[o + 15] = al;
  }
  quad(a, b, c, d, kind, life, seed, pow, A, B, al = 0){
    const q = [[a, -1, -1], [b, -1, 1], [c, 1, 1], [a, -1, -1], [c, 1, 1], [d, 1, -1]]; for (const [p, u, w] of q) this.v(p, u, w, kind, life, seed, pow, A, B, al);
  }
  /** Лампочка: свет этого эффекта ляжет на стены, пол и врагов (js/map/glow.js). size — размер вспышки в метрах, k — сила. */
  lit(p, size, k, C){
    if (k < 0.05) return; const r = Math.min(19, 2.6 + size * 2.5), L = this.lamps;
    for (let i = 0; i < this.nl; i++){ const l = L[i], x = l.x - p[0], y = l.y - p[1], z = l.z - p[2]; if (x * x + y * y + z * z < 1.7){ const q = k * r * r > l.k * l.r * l.r ? 0.7 : 0.3; for (let j = 0; j < 3; j++) l.c[j] += (C[j] - l.c[j]) * q; if (q > 0.5){ l.x = p[0]; l.y = p[1]; l.z = p[2]; } l.k = Math.max(l.k, k); l.r = Math.max(l.r, r); return; } }
    if (this.nl >= 48) return; const l = L[this.nl] || (L[this.nl] = {c: [0, 0, 0]}); this.nl++; l.x = p[0]; l.y = p[1]; l.z = p[2]; l.r = r; l.k = k; l.c[0] = C[0]; l.c[1] = C[1]; l.c[2] = C[2];
  }
  // пятно лицом к камере
  sprite(p, size, kind, life, seed, pow, A, B, al = 0, rot = 0){
    if ((kind === K.FLASH || kind === K.GLOW || kind === K.PLASMA) && !this.dark) this.lit(p, size, kind === K.FLASH ? pow * (1 - life) * 1.15 : pow * 0.8, B);
    const h = size / 2, c = Math.cos(rot) * h, s = Math.sin(rot) * h, R = this.right, U = this.up;
    const x = [R[0] * c + U[0] * s, R[1] * c + U[1] * s, R[2] * c + U[2] * s], y = [U[0] * c - R[0] * s, U[1] * c - R[1] * s, U[2] * c - R[2] * s];
    this.quad(add(add(p, x, -1), y, -1), add(add(p, x, -1), y), add(add(p, x), y), add(add(p, x), y, -1), kind, life, seed, pow, A, B, al);
  }
  // полоса блика: w, h — полуразмеры по экрану
  streak(p, w, h, life, pow, A, B){ const R = this.right, U = this.up, x = [R[0] * w, R[1] * w, R[2] * w], y = [U[0] * h, U[1] * h, U[2] * h]; this.quad(add(add(p, x, -1), y, -1), add(add(p, x, -1), y), add(add(p, x), y), add(add(p, x), y, -1), K.STREAK, life, 0, pow, A, B, 0); }
  /** Искажение воздуха лицом к камере: size — размер в метрах, k — сила. */
  bend(p, size, kind, life, k, seed = 0){ const h = size / 2, R = this.right, U = this.up; this.warp(p, [R[0] * h, R[1] * h, R[2] * h], [U[0] * h, U[1] * h, U[2] * h], kind, life, k, seed); }
  /** То же на полу или стене. */
  bendFlat(p, r, kind, life, k, n = [0, 1, 0]){ const b = basis(n); this.warp(p, b[0].map(q => q * r), b[1].map(q => q * r), kind, life, k, 0); }
  warp(p, x, y, kind, life, k, seed){
    const w = len(x) / Math.max(0.2, len(sub(p, this.cam))); if (w > 0.5) k *= 0.5 / w;      // вплотную не гнём весь экран
    if (this.nb + 6 > this.maxB || k * (1 - life) < 0.004) return; for (const [u, w] of [[-1, -1], [-1, 1], [1, 1], [-1, -1], [1, 1], [1, -1]]){ const o = this.nb++ * BEND, d = this.bends; for (let j = 0; j < 3; j++) d[o + j] = p[j] + x[j] * u + y[j] * w; d[o + 3] = u; d[o + 4] = w; d[o + 5] = kind; d[o + 6] = life; d[o + 7] = seed; d[o + 8] = k; }
  }
  // пятно на плоскости (пол): n — нормаль
  decal(p, r, kind, life, seed, pow, A, B, al = 0, n = [0, 1, 0]){
    kind += 100; const b = basis(n), x = b[0].map(q => q * r), y = b[1].map(q => q * r);
    this.quad(add(add(p, x, -1), y, -1), add(add(p, x, -1), y), add(add(p, x), y), add(add(p, x), y, -1), kind, life, seed, pow, A, B, al);
  }
  // лента по точкам, всегда ребром от камеры: width(k 0..1) — полуширина
  ribbon(pts, width, kind, life, seed, pow, A, B, al = 0){
    let u = 0, pl = null, pr = null, pu = 0; const n = pts.length;
    for (let i = 0; i < n; i++){
      const p = pts[i], t = sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]), s = norm(cross(t, sub(this.cam, p))), w = width(i / (n - 1)); if (i) u += len(sub(p, pts[i - 1]));
      const l = add(p, s, -w), r = add(p, s, w);
      if (i){ this.v(pl, pu, -1, kind, life, seed, pow, A, B, al); this.v(pr, pu, 1, kind, life, seed, pow, A, B, al); this.v(r, u, 1, kind, life, seed, pow, A, B, al);
              this.v(pl, pu, -1, kind, life, seed, pow, A, B, al); this.v(r, u, 1, kind, life, seed, pow, A, B, al); this.v(l, u, -1, kind, life, seed, pow, A, B, al); }
      pl = l; pr = r; pu = u;
    }
  }
  spark(p, dir, l, w, life, A, B, pow = 1){          // штрих: p — голова
    const q = add(p, dir, -l), s = norm(cross(dir, sub(this.cam, p))), a = add(q, s, -w), b = add(q, s, w), c = add(p, s, w), d = add(p, s, -w), k = K.SPARK;
    this.v(a, 0, -1, k, life, 0, pow, A, B, 0); this.v(b, 0, 1, k, life, 0, pow, A, B, 0); this.v(c, 1, 1, k, life, 0, pow, A, B, 0);
    this.v(a, 0, -1, k, life, 0, pow, A, B, 0); this.v(c, 1, 1, k, life, 0, pow, A, B, 0); this.v(d, 1, -1, k, life, 0, pow, A, B, 0);
  }
  // гранёное тело: tris — плоский массив точек; f(p) → мир; у каждой грани свой «поворот к камере», свет плоский
  mesh(tris, f, kind, life, seed, pow, A, B, al = 0, smooth = false, ctr = null){
    for (let i = 0; i < tris.length; i += 9){
      const la = [tris[i], tris[i + 1], tris[i + 2]], lb = [tris[i + 3], tris[i + 4], tris[i + 5]], lc = [tris[i + 6], tris[i + 7], tris[i + 8]], P = [f(la), f(lb), f(lc)], L = [la, lb, lc];
      const n = norm(cross(sub(P[1], P[0]), sub(P[2], P[0])));
      for (let j = 0; j < 3; j++){ const vn = smooth && ctr ? norm(sub(P[j], ctr)) : n, e = norm(sub(this.cam, P[smooth ? j : 0])); this.v(P[j], Math.abs(dot(vn, e)), L[j][1], kind, life, seed, pow, A, B, al); }
    }
  }
}

// ---------------------------------------------------------------- тела
function ico(level){
  const g = (1 + Math.sqrt(5)) / 2, V = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(norm);
  const F = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  let T = []; for (let i = 0; i < F.length; i += 3) T.push([V[F[i]], V[F[i + 1]], V[F[i + 2]]]);
  for (let l = 0; l < level; l++){ const N = []; for (const [a, b, c] of T){ const x = norm(add(a, b)), y = norm(add(b, c)), z = norm(add(c, a)); N.push([a, x, z], [x, b, y], [z, y, c], [x, y, z]); } T = N; }
  return T.flat(2);
}
const solid = (V, F) => F.flatMap(i => V[i]);
export const ICO0 = ico(0), ICO2 = ico(2), ICO3 = ico(3);
const OCTA = solid([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], [0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5]);
// наконечник стрелы: длинный четырёхгранный клинок с двумя оттянутыми назад зубьями (остриё +Z)
const HEAD = solid([[0, 0, 0.34], [0.062, 0, 0], [0, 0.026, 0.02], [-0.062, 0, 0], [0, -0.026, 0.02], [0.105, 0, -0.13], [-0.105, 0, -0.13], [0, 0, -0.06]],
  [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 1, 5, 2, 1, 4, 5, 3, 2, 6, 3, 6, 4, 2, 5, 7, 2, 7, 6, 4, 7, 5, 4, 6, 7]);

// ломаная молния: деление отрезка пополам со сдвигом
export function boltPath(a, b, seed, rough = 0.16, lv = 5){
  let P = [a, b], d = len(sub(b, a)) * rough, s = seed * 97.3;
  for (let l = 0; l < lv; l++){
    const N = [P[0]]; for (let i = 0; i < P.length - 1; i++){ const m = lerp(P[i], P[i + 1], 0.5 + (rnd(s += 1.37) - 0.5) * 0.3), r = sph(s, i); N.push(add(m, r, d * (0.35 + rnd(s + 0.7)) * 0.75), P[i + 1]); }
    P = N; d *= 0.52;
  }
  return P;
}
export const PAL = {                                  // пары: горячая середина, край
  storm: [[1, 0.97, 0.86], [1, 0.62, 0.16]], blood: [[1, 0.74, 0.54], [0.95, 0.08, 0.035]], psy: [[1, 0.64, 0.76], [0.80, 0.035, 0.24]],
  ice: [[0.88, 0.97, 1], [0.16, 0.52, 1]], life: [[0.93, 1, 0.82], [0.22, 0.85, 0.34]], ember: [[1, 0.90, 0.62], [1, 0.36, 0.08]], hell: [[1, 0.76, 0.46], [1, 0.15, 0.03]], dust: [[0.80, 0.74, 0.68], [0.42, 0.37, 0.33]], soot: [[0.36, 0.31, 0.29], [0.13, 0.115, 0.115]],
};

// ---------------------------------------------------------------- общие куски
export function sparks(b, p, n, t, dur, seed, cnt, v0, C, spread = 0.9, g = 11, w = 0.014, floor = -1e9){
  if (t < 0 || t > dur) return;
  for (let i = 0; i < cnt; i++){
    const lf = dur * (0.45 + 0.55 * rnd(seed + i * 1.7)); if (t > lf) continue;
    const d = norm(add(n, sph(seed + 3, i), spread)), v = v0 * (0.35 + 0.65 * rnd(seed + i * 2.9)), q = add(add(p, d, v * t * (1 - 0.35 * t / dur)), [0, -1, 0], g * t * t / 2);
    if (q[1] < floor) continue; const vel = add([d[0] * v, d[1] * v, d[2] * v], [0, -1, 0], g * t), s = len(vel) || 1;
    b.spark(q, [vel[0] / s, vel[1] / s, vel[2] / s], cl(s * 0.045, 0.05, 0.5), w * (1 - 0.5 * t / lf), Math.pow(t / lf, 2), C[0], C[1]);
  }
}
// дым и пыль: клубы расходятся и поднимаются
export function smoke(b, p, t, dur, seed, cnt, r, C, al, up = 0.8, hot = 0, out = 1){
  if (t < 0 || t > dur) return;
  for (let i = 0; i < cnt; i++){ const a = i / cnt * TAU + rnd(seed + i) * 1.3, k = t / dur, q = [p[0] + Math.cos(a) * r * (0.35 + 0.9 * k) * out, p[1] + r * 0.25 + up * k * (0.5 + rnd(seed + i * 3)), p[2] + Math.sin(a) * r * (0.35 + 0.9 * k) * out];
    b.sprite(q, r * (1.2 + 1.8 * k) * (0.7 + 0.6 * rnd(seed + i * 5)), K.SMOKE, 0.02 + 0.92 * k, rnd(seed + i * 7), hot, C[0], C[1], al * Math.min(1, k * 7), (rnd(seed + i) - 0.5) * 1.2); }
}
// огонь: клубы рождаются один за другим, раздуваются, тянутся вверх и остывают в сажу
export function fire(b, p, t, dur, seed, cnt, r, C, up = 1, al = 0.9, pow = 1){
  if (t < 0 || t > dur) return; const [A, B] = C;
  for (let i = 0; i < cnt; i++){
    const dl = 0.16 * dur * rnd(seed + i * 2.1), u = (t - dl) / (dur * (0.55 + 0.45 * rnd(seed + i * 3.7)) - dl * 0.5); if (u <= 0 || u >= 1) continue;
    const e = 1 - Math.pow(1 - u, 3), d = sph(seed + 11, i), q = [p[0] + d[0] * r * (0.12 + 0.72 * e), p[1] + (d[1] * 0.75 + 0.2) * r * (0.12 + 0.72 * e) + up * u * u, p[2] + d[2] * r * (0.12 + 0.72 * e)];
    b.sprite(q, r * (0.95 + 0.75 * rnd(seed + i * 5.3)) * (0.42 + 0.78 * e), K.FIRE, u, rnd(seed + i * 7.9), pow, A, B, al, (rnd(seed + i * 1.3) - 0.5) * 2.4);
  }
}
// угли: медленно всплывают, петляют и мерцают
export function embers(b, p, t, dur, seed, cnt, r, C, rise = 1.4){
  if (t < 0 || t > dur) return;
  for (let i = 0; i < cnt; i++){ const lf = dur * (0.5 + 0.5 * rnd(seed + i * 1.9)), u = t / lf; if (u > 1) continue; const d = sph(seed + 21, i), e = 1 - Math.pow(1 - u, 2.4), f = i * 2.4, q = [p[0] + d[0] * r * e + 0.16 * Math.sin(t * 3.1 + f), p[1] + Math.abs(d[1]) * r * 0.6 * e + rise * u * (0.5 + 0.8 * rnd(seed + i * 4.1)), p[2] + d[2] * r * e + 0.16 * Math.cos(t * 2.7 + f)];
    b.sprite(q, (0.07 + 0.09 * rnd(seed + i * 6.7)) * (0.6 + 0.4 * Math.sin(t * 19 + f)) * (1 - u * u), K.GLOW + 0.001, 0, 0, 1.6, C[0], C[1]); }
}
// разряды, ползущие по полу от удара
function crawl(b, p, t, dur, seed, cnt, R, C, w = 0.07){
  if (t < 0 || t > dur) return; const st = Math.floor(t * 24), k = t / dur;
  for (let i = 0; i < cnt; i++){ if (rnd(st + i * 7 + seed) > 0.75 - 0.35 * k) continue; const a = i / cnt * TAU + rnd(seed + i) * 0.8 + 0.3 * Math.sin(st + i), r0 = R * 0.12, r1 = R * (0.45 + 0.55 * rnd(st + i * 3)) * Math.min(1, 0.35 + k * 3), c = Math.cos(a), s = Math.sin(a), a2 = a + (rnd(st * 1.3 + i) - 0.5) * 0.9;
    const P = boltPath([p[0] + c * r0, p[1] + 0.05, p[2] + s * r0], [p[0] + Math.cos(a2) * r1, p[1] + 0.05, p[2] + Math.sin(a2) * r1], st + i * 3.3 + seed, 0.17, 4); for (const q of P) q[1] = p[1] + 0.04 + Math.abs(q[1] - p[1] - 0.05) * 0.8; b.ribbon(P, q => w * (1 - 0.8 * q), K.BOLT, 0.08 + 0.5 * k, rnd(st + i), 1.1 * (1 - k * k), C[0], C[1]); }
}
// звезда вспышки с полосой блика
function star(b, p, size, k, seed, pow, C){ b.sprite(p, size * (1 + 0.5 * k), K.FLASH, k, rnd(seed), pow, C[0], C[1], 0, seed); b.streak(p, size * 1.5, size * 0.34, Math.pow(k, 0.7), pow * 0.75, C[0], C[1]); }

// ---------------------------------------------------------------- МОЛНИЯ МАГА. t < 0 — копится на пальце (−0.55…0), 0 — удар, живёт до 1.4 с
export function lightning(b, from, to, t, seed, C = PAL.storm, floorN = [0, 1, 0], scale = 1, thick = 1){
  const [A, B] = C, L = len(sub(to, from));
  if (t < 0 && t > -0.6){
    const k = sm((t + 0.6) / 0.6), st = Math.floor((t + 2) * 28), s = scale;      // шар плазмы растёт, вокруг бьют разряды, воздух стягивается к нему
    b.sprite(from, (0.12 + 0.42 * k) * s * (1 + 0.06 * Math.sin(t * 60)), K.PLASMA, 0, rnd(seed), 1.0 + 0.5 * k, A, B, 0.7); b.sprite(from, (0.5 + 1.3 * k) * s, K.GLOW, 0, 0, 0.45 + 0.6 * k, A, B); b.streak(from, (0.4 + 1.3 * k) * s, 0.20 * s, 0, 0.8 * k, A, B); b.bend(from, 2.2 * s * k, LENS, 0, 0.35 * k);
    for (let i = 0; i < 8; i++){ if (rnd(st + i * 9) > 0.35 + 0.6 * k) continue; const e = add(from, sph(st, i), (0.18 + 0.55 * k * rnd(st + i)) * s); b.ribbon(boltPath(from, e, st + i * 3.3, 0.30, 3), q => 0.045 * s * (1 - 0.75 * q), K.BOLT, 0.05, rnd(st + i), 1.15, A, B); }
    for (let i = 0; i < 16; i++){ const u = (rnd(seed + i * 4) + t * 1.9 + 9) % 1, d = sph(seed + 5, i), sw = add(d, cross([0, 1, 0], d), 0.8 * (1 - u)); b.spark(add(from, sw, (1 - u) * 1.15 * s), norm([-d[0], -d[1], -d[2]]), 0.22 * s, 0.011 * s, 1 - u * k, A, B); }
    return;
  }
  if (t < 0 || t > 1.4) return;
  const ST = [0, 0.085, 0.16];                        // три удара подряд, каждый своей дорогой
  ST.forEach((s, j) => {                              // сначала мягкие подложки всех трёх, потом ядра — иначе подложка гасит чужое ядро
    const u = t - s, dur = j === 2 ? 0.40 : 0.13; if (u < 0 || u > dur) return; const lf = Math.pow(u / dur, 1.4), sd = seed + j * 13.7, P = boltPath(from, to, sd, 0.10), pw = j === 2 ? 1.15 : 0.9;
    b.ribbon(P.filter((_, i) => i % 4 === 0), q => 0.70 * scale * thick * (1 - 0.5 * lf) * Math.min(1, 0.30 + q * 2.2, 0.35 + (1 - q) * 3), K.BOLT, 0.25 + lf * 0.7, rnd(sd + 2), 0.36 * pw, B, B, 0.7);
  });
  ST.forEach((s, j) => {
    const u = t - s, dur = j === 2 ? 0.40 : 0.13; if (u < 0 || u > dur) return; const lf = Math.pow(u / dur, 1.4), sd = seed + j * 13.7, P = boltPath(from, to, sd, 0.10), pw = j === 2 ? 1.25 : 1.0;
    b.ribbon(P, q => (0.21 + 0.05 * Math.sin(q * 9 + sd)) * scale * thick * (1 - 0.35 * lf), K.BOLT, lf * 0.95, rnd(sd), pw, A, B);
    for (let i = 0; i < 10; i++){                      // ветви: уходят вбок по ходу, быстро тоньшают, на концах дробятся
      const id = 2 + Math.floor(rnd(sd + i * 5) * (P.length - 6)), dir = norm(add(norm(sub(to, from)), sph(sd, i), 0.95)), l = L * (0.09 + 0.20 * rnd(sd + i * 7)), e = add(P[id], dir, l), Q = boltPath(P[id], e, sd + i * 2.1, 0.20, 4);
      b.ribbon(Q, q => 0.17 * scale * thick * (1 - q) + 0.012, K.BOLT, Math.min(1, lf * 1.15 + 0.03), rnd(sd + i), 1.0, A, B); if (i % 2 === 0){ const m = Q[Math.floor(Q.length * 0.6)]; b.ribbon(boltPath(m, add(m, norm(add(dir, sph(sd + 4, i), 1.2)), l * 0.45), sd + i * 6.1, 0.24, 3), q => 0.075 * scale * (1 - q) + 0.008, K.BOLT, Math.min(1, lf * 1.25 + 0.06), rnd(sd + i * 3), 0.9, A, B); }
    }
  });
  if (t < 0.18){ const k = t / 0.18; star(b, from, (0.8 + 0.8 * k) * scale, k, seed, 1.2, C); b.sprite(from, 1.6 * scale, K.GLOW, 0, 0, 1 - k, A, B); }
  // место удара: вспышка, огненный клуб, волна, разряды по земле, дым с искрами
  const g = add(to, floorN, 0.02), up = floorN[1] > 0.7;
  b.decal(g, 1.9 * scale, K.CRACK, cl(t / 1.35), 0.2 + rnd(seed) * 0.6, 1.1, A, B, 0.9, floorN);
  if (t < 0.5) b.decal(add(to, floorN, 0.05), (0.4 + 3.3 * (1 - Math.pow(1 - t / 0.5, 2.6))) * scale, K.RING, sm(t / 0.5), rnd(seed), 1.15, A, B, 0.3, floorN);
  if (t < 0.34){ const k = t / 0.34, f = 0.75 + 0.25 * Math.sin(t * 130), c = add(to, floorN, 0.25 * scale); star(b, c, (2.7 + 1.1 * k) * scale, k, seed + Math.floor(t * 30), 1.25 * f, C); b.sprite(add(to, floorN, 0.3 * scale), 4.6 * scale, K.GLOW, 0, 0, (1 - k) * 1.05, A, B); b.bend(c, (1.5 + 7 * k) * scale, WAVE, k, 0.16); }
  fire(b, add(to, floorN, 0.20 * scale), t, 0.55, seed + 60, 6, 0.95 * scale, C, 0.9); if (up) crawl(b, to, t - 0.03, 0.75, seed + 5, 9, 2.9 * scale, C, 0.075 * scale);
  sparks(b, add(to, floorN, 0.08), floorN, t, 0.95, seed + 40, 40, 8.5 * scale, C, 0.85, 12, 0.022 * scale, to[1] - 0.02); embers(b, to, t, 1.35, seed + 90, 10, 1.3 * scale, C); smoke(b, to, t - 0.05, 1.3, seed + 7, 8, 0.70 * scale, PAL.dust, 0.55, 1.3, 0.35 * (1 - cl(t * 3)));
}

// ---------------------------------------------------------------- СТРЕЛА ЛУЧНИКА. nock — хвост, dir, l — длина; k — натяжение 0..1; flying — летит (хвост пламени), age — сколько летит
export function arrow(b, nock, dir, l, t, k, seed = 1, flying = false, age = 0, C = PAL.blood, fade = 1, big = 1){   // big — толще и ярче (в игре она летит издалека)
  if (k <= 0.01) return; const [A, B] = C, bs = basis(dir), w = (0.55 + 0.45 * k) * 1.55 * big, tip = add(nock, dir, l), f1 = 1 - fade;
  b.ribbon([nock, add(nock, dir, l * 0.5), tip], q => 0.085 * w * (0.65 + 0.35 * q), K.BEAM, f1, seed * 0.37, 1.15 * k * fade, A, B);
  for (let h = 0; h < 3; h++){                         // три жгута обвивают древко
    const H = []; for (let i = 0; i <= 22; i++){ const q = i / 22, a = q * 13 + h * TAU / 3 - t * 16, r = (0.056 - 0.032 * q) * (1 + 0.35 * Math.sin(q * 9 - t * 11)) * w; H.push(at(nock, bs, Math.cos(a) * r, Math.sin(a) * r, l * q)); }
    b.ribbon(H, q => 0.019 * w * (0.4 + 0.6 * q), K.BOLT, 1 - fade * 0.95, 0.2 + h * 0.31, 1.05 * k * fade, A, B);
  }
  const hs = (0.95 + 0.85 * k) * big, sp = t * (flying ? 9 : 2.2), cs = Math.cos(sp), sn = Math.sin(sp);
  b.mesh(HEAD, p => at(tip, bs, (p[0] * cs - p[1] * sn) * hs, (p[0] * sn + p[1] * cs) * hs, (p[2] - 0.05) * hs), K.CRYSTAL, f1, seed * 0.11, 1.25 * (0.4 + 0.6 * k), A, B, 0.55 * fade);
  b.sprite(tip, (0.46 + 0.35 * k) * big * (0.92 + 0.08 * Math.sin(t * 47)), K.GLOW, 0, 0, 0.8 * k * fade, A, B); b.streak(tip, (0.35 + 0.75 * k) * big, 0.10 * big, f1, 0.75 * k * k, A, B);
  for (let f = 0; f < 3; f++){                         // оперение — языки пламени назад
    const a = f * TAU / 3 + sp * 0.5, c = Math.cos(a), s = Math.sin(a), F = []; for (let i = 0; i <= 6; i++){ const q = i / 6, o = (0.03 + 0.13 * Math.sin(q * 2.4)) * w * (1 + 0.2 * Math.sin(t * 31 + f * 2 + q * 5)); F.push(at(nock, bs, c * o, s * o, l * 0.20 - q * (flying ? 0.75 : 0.34) * w)); }
    b.ribbon(F, q => 0.055 * w * (1 - q) + 0.004, K.BOLT, 1 - fade * 0.93, 0.6 + f * 0.17, 0.95 * k * fade, A, B);
  }
  if (!flying){                                        // пока тянет — искры по спирали сходятся к наконечнику, вокруг него сжимается кольцо
    const u = (t * 1.3) % 1; if (k > 0.3) b.decal(add(tip, dir, 0.02), (0.62 - 0.50 * u) * big, K.RING, 0.35 + 0.4 * (1 - u), seed * 0.3, 0.8 * k, A, B, 0.9, dir);
    for (let i = 0; i < 18; i++){ const u = (rnd(seed + i * 3.1) + t * 1.6) % 1, d = sph(seed, i), e = norm(add(d, cross(dir, d), 1.2 * (1 - u))); b.spark(add(tip, e, (1 - u) * 0.85), norm([-d[0], -d[1], -d[2]]), 0.15, 0.010, 1 - u * k, A, B); }
    return;
  }
  const tl = Math.min(6.5, age * 38 * 0.75);           // хвост: лента, которую разъедает, клубы пламени и отлетающие угли
  if (tl > 0.3){
    const T = []; for (let i = 0; i <= 16; i++){ const q = i / 16, a = q * 7 - t * 21; T.push(at(nock, bs, Math.cos(a) * 0.05 * q, Math.sin(a) * 0.05 * q, -tl * q)); }
    b.sprite(tip, 1.9 * big, K.GLOW, 0, 0, 0.6 * fade, B, B); b.ribbon(T, q => 0.19 * big * (1 - q * 0.72), K.BOLT, 0.35 + 0.65 * f1, rnd(seed), 0.62 * fade, B, B, 0.7 * fade); b.ribbon(T, q => 0.075 * big * (1 - q), K.BEAM, 0.05 + 0.95 * f1, rnd(seed + 4), 1.0 * fade, A, B);
    for (let i = 0; i < 6; i++){ const u = (i / 6 + t * 3.1) % 1; if (tl * u < 0.2) continue; b.sprite(at(nock, bs, 0.05 * Math.sin(i * 2.1), 0.05 * Math.cos(i * 3.7), -tl * 0.62 * u), (0.20 + 0.34 * u) * big, K.FIRE, 0.18 + 0.80 * u, rnd(seed + i), 0.95 * fade, A, B, 0.5 * fade, i * 1.7); }
    for (let i = 0; i < 16; i++){ const u = (rnd(seed + i * 1.3) + t * 2.6) % 1, d = sph(seed + 8, i); b.spark(add(add(nock, dir, -tl * u), d, 0.06 + 0.38 * u), norm(add(dir, d, 0.35)), 0.24 * (1 - u), 0.012, u + f1, A, B); }
  }
}
// попадание стрелы: вспышка, волна, огонь, осколки света, раскалённые трещины
export function arrowHit(b, p, n, t, seed, C = PAL.blood){
  if (t < 0 || t > 0.6) return; const [A, B] = C, c = add(p, n, 0.12);
  if (t < 0.2){ const k = t / 0.2; star(b, c, 1.5 + 0.6 * k, k, seed, 1.25, C); b.sprite(c, 2.0, K.GLOW, 0, 0, 0.8 * (1 - k), A, B); b.bend(c, 0.8 + 3.2 * k, WAVE, k, 0.12); } if (t < 0.35) b.decal(add(p, n, 0.03), 0.3 + 3.4 * t, K.RING, t / 0.35, rnd(seed), 1.1, A, B, 0.2, n);
  b.decal(add(p, n, 0.02), 0.75, K.CRACK, t / 0.6, 0.4, 1.1, A, B, 0.6, n); fire(b, c, t, 0.42, seed + 3, 4, 0.42, C, 0.35); sparks(b, add(p, n, 0.05), n, t, 0.6, seed, 22, 7, C, 0.8); smoke(b, c, t - 0.04, 0.56, seed + 5, 3, 0.26, PAL.dust, 0.45, 0.5);
}

// ---------------------------------------------------------------- ВЗРЫВ. R — радиус, floor — высота пола под ним (null — в воздухе). Живёт BOOM_T секунд
export const BOOM_T = 2.0;
export function boom(b, p, t, R, C, seed = 1, floor = null){
  if (t < 0 || t > BOOM_T) return; const [A, B] = C, UP = [0, 1, 0], far = len(sub(p, b.cam)), lod = far > 55 ? 0.5 : 1;
  if (t < 0.10){ const k = t / 0.10; b.sprite(p, R * (1.5 + 1.0 * k), K.GLOW, 0, 0, 2.4 * (1 - k), [1, 1, 1], A); }      // первый миг — белое пятно
  if (t < 0.30){ const k = t / 0.30; star(b, p, R * (1.7 + 0.7 * k), k, seed, 1.5, C); b.streak(p, R * (3.2 - 1.2 * k), R * 0.22, k, 1.1, A, B); }
  if (t < 0.55) b.sprite(p, R * 2.7, K.GLOW, 0, 0, Math.pow(1 - t / 0.55, 1.5) * 1.35, A, B);
  const e = 1 - Math.pow(1 - cl(t / 0.42), 3); if (t < 0.42) b.mesh(ICO3, x => add(p, x, R * (0.22 + 0.82 * e)), K.SHELL, Math.pow(t / 0.42, 1.3), rnd(seed), 1.15, A, B, 0, true, p);
  if (t < 0.45){ const k = t / 0.45; b.bend(p, R * (1.0 + 3.4 * (1 - Math.pow(1 - k, 2.2))), WAVE, k, 0.24); } if (t < 1.2) b.bend(add(p, UP, R * 0.4 * t), R * 1.7, HEAT, t / 1.2, 0.10, rnd(seed));
  smoke(b, add(p, UP, -R * 0.12), t - 0.10, BOOM_T - 0.10, seed + 31, Math.round(9 * lod), R * 0.46, PAL.soot, 0.80, R * 0.62, 0, 1.15);
  fire(b, p, t, 0.95, seed, Math.round(15 * lod), R * 0.72, C, R * 0.30, 0.95, 1.1);
  for (let i = 0; i < 7 * lod; i++){                  // горящие осколки: летят по дугам, за каждым — хвост огня и дыма
    const d = norm(add(sph(seed + 51, i), UP, 0.75)), v = R * (1.5 + 1.5 * rnd(seed + i * 2.7)), T = 0.75 + 0.5 * rnd(seed + i * 4.3); if (t > T) continue; const q = u => add(add(p, d, v * u * (1 - 0.28 * u)), UP, -4.6 * u * u); if (floor !== null && q(t)[1] < floor) continue;
    for (let j = 0; j < 7; j++){ const u = t - 0.028 * j * (1 + t); if (u < 0.01) break; b.sprite(q(u), R * (0.10 + 0.030 * j), K.FIRE, cl(0.10 + 0.11 * j + 0.45 * t / T), rnd(seed + i * 3 + j), 1.0, A, B, 0.75, j + i); } b.sprite(q(t), R * 0.11, K.GLOW, 0, 0, 1.3 * (1 - t / T), A, B);
  }
  sparks(b, p, UP, t, 1.0, seed + 5, Math.round(46 * lod), R * 2.5, C, 1.3, 12, 0.012 + 0.0035 * R, floor === null ? -1e9 : floor); embers(b, p, t, 1.9, seed + 71, Math.round(22 * lod), R * 0.75, C, R * 0.4);
  if (floor !== null){ const g = [p[0], floor, p[2]], k = cl(t / 0.5), r = R * (0.25 + 1.15 * (1 - Math.pow(1 - k, 2.4)));
    b.decal([g[0], floor + 0.02, g[2]], R * 0.80, K.CRACK, cl(t / 1.9), 0.25 + rnd(seed) * 0.4, 1.0, A, B, 0.9); if (k < 1){ b.decal([g[0], floor + 0.05, g[2]], r, K.RING, k, rnd(seed), 1.05, A, B, 0.35); dust(b, g, r * 0.9, k, seed, Math.round(20 * lod), 0.10 * R + 0.35, 0.5); } }
}
// кольцо пыли вдоль пола: r — где сейчас, k — возраст 0..1
function dust(b, p, r, k, seed, n, size, al){ for (let i = 0; i < n; i++){ const a = i / n * TAU + rnd(seed + i) * 0.25, q = rnd(seed + i * 3); b.sprite([p[0] + Math.cos(a) * r, p[1] + size * (0.30 + 0.35 * q + 0.5 * k), p[2] + Math.sin(a) * r], size * (1.3 + 1.2 * q + 1.7 * k), K.SMOKE, 0.04 + 0.86 * k, rnd(seed + i * 5), 0, PAL.dust[0], PAL.dust[1], al * Math.min(1, k * 8), (q - 0.5) * 2); } }

// ---------------------------------------------------------------- ПАСТЫРЬ: пальцы к вискам. head — центр головы, tips — кончики пальцев, k — сила 0..1
export function psy(b, head, tips, k, t, r = 0.34, C = PAL.psy){
  if (k <= 0.01) return; const [A, B] = C, st = Math.floor(t * 22);
  b.sprite(head, r * (5.2 + 1.6 * k), K.SWIRL, 1 - 0.75 * k, 0.3, 0.75, A, B, 0.55, t * 0.4); b.bend(head, r * 9 * k, TWIST, 0, 0.10 * k); b.bend(head, r * 7, HEAT, 0, 0.08 * k, 0.4);      // за головой закручивается воздух
  tips.forEach((p, i) => {
    const d = norm(sub(p, head)), e = add(head, d, r * 0.72);          // дуги бьют из пальцев в висок
    for (let j = 0; j < 4; j++) b.ribbon(boltPath(p, add(e, sph(st, j + i * 4), r * 0.30), st + j * 5 + i, 0.30, 4), q => 0.052 * (1 - 0.5 * q), K.BOLT, 0.08, rnd(st + j), 1.1 * k, A, B);
    b.sprite(p, 0.44 * k, K.GLOW, 0, 0, 0.95 * k, A, B); star(b, p, 0.42 * k, 0.2, st + i, k, C);
  });
  for (let i = 0; i < 8; i++){                          // «вены» мысли ползают по черепу
    const s = Math.floor(t * 9 + i * 0.37), a = sph(s, i), c = norm(add(a, sph(s + 3, i), 0.9)), P = []; for (let q = 0; q <= 7; q++){ const m = norm(lerp(a, c, q / 7)); P.push(add(head, m, r * (1.03 + 0.07 * rnd(s + q)))); }
    b.ribbon(P, q => 0.034 * Math.sin(Math.PI * cl(q, 0.04, 0.96)), K.BOLT, 0.12, rnd(s + i), 1.05 * k, A, B);
  }
  for (let i = 0; i < 3; i++){                          // оболочки звука расходятся от головы одна за другой, воздух за ними плывёт
    const u = (t * 0.85 + i / 3) % 1, R = r * (1.15 + 4.2 * u); b.mesh(ICO2, p => add(head, p, R), K.SHELL, 0.15 + 0.85 * u, i * 0.31, 0.66 * k, A, B, 0, true, head); b.bend(head, R * 2.35, WAVE, u, 0.055 * k);
  }
  b.sprite(head, r * 6.5, K.GLOW, 0, 0, 0.45 * k * (0.85 + 0.15 * Math.sin(t * 26)), B, B);
  for (let i = 0; i < 22; i++){ const u = (rnd(i * 2.3) + t * 0.9) % 1, d = sph(77, i), e = norm(add(d, cross([0, 1, 0], d), 1.1 * (1 - u))), R = r * (6.2 - 5.2 * u); b.spark(add(head, e, R), norm([-d[0], -d[1], -d[2]]), 0.24 * u + 0.05, 0.011, 1 - u * k, A, B); }
}
// крик: удар волной во все стороны (t от начала, ~0.9 с) — воздух идёт кругами, по земле бежит кольцо с пылью
export function scream(b, head, floorY, t, R = 7, C = PAL.psy){
  if (t < 0 || t > 0.9) return; const [A, B] = C;
  for (let i = 0; i < 4; i++){ const u = (t - i * 0.075) / 0.62; if (u > 0 && u < 1){ const r = R * (1 - Math.pow(1 - u, 2.2)); if (i < 3) b.mesh(ICO3, p => add(head, p, 0.3 + r * 0.7), K.SHELL, u, i * 0.4, 0.50, A, B, 0, true, head); b.bend(head, 1 + r * 1.75, WAVE, u, 0.20 - 0.03 * i); if (i < 3) b.decal([head[0], floorY + 0.03 + i * 0.01, head[2]], 0.5 + r * 1.15, K.RING, u, i * 0.3, 0.9 - i * 0.2, A, B, 0.75); if (i === 0) dust(b, [head[0], floorY, head[2]], 0.5 + r, u, 5, 22, 0.55, 0.40); } }
  if (t < 0.24){ const k = t / 0.24; star(b, head, 2.3 + 1.2 * k, k, 0.37, 1.35, C); b.sprite(head, 5.5, K.GLOW, 0, 0, 1.1 * (1 - k), A, B); } sparks(b, head, [0, 1, 0], t, 0.7, 3, 30, R * 1.3, C, 3, 0, 0.018);
}
// сгусток с пальца: кипящий шар, гранёные осколки на орбите, щупальца, линза. k — вырос ли, vel — направление полёта (null — ещё на пальце)
export function orb(b, p, t, k, vel = null, seed = 1, C = PAL.psy){
  if (k <= 0.01) return; const [A, B] = C, a1 = t * 3.1, a2 = t * 1.9, c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(a2), s2 = Math.sin(a2), pu = 1 + 0.10 * Math.sin(t * 17), st = Math.floor(t * 20);
  const rot = q => { const x = q[0] * c1 + q[2] * s1, z = -q[0] * s1 + q[2] * c1; return [x, q[1] * c2 - z * s2, q[1] * s2 + z * c2]; };
  if (vel){ const d = norm(vel), bs = basis(d); for (let j = 0; j < 3; j++){ const T = []; for (let i = 0; i <= 14; i++){ const q = i / 14, a = q * 6 + j * TAU / 3 - t * 9; T.push(at(p, bs, Math.cos(a) * 0.20 * k * Math.sin(q * 2.6), Math.sin(a) * 0.20 * k * Math.sin(q * 2.6), -2.1 * k * q)); } b.ribbon(T, q => 0.085 * k * (1 - q), K.BOLT, 0.25, j * 0.3, 0.9, A, B); }
    for (let i = 0; i < 6; i++){ const u = (i / 6 + t * 1.9) % 1; b.sprite(add(p, d, -1.7 * k * u), (0.42 + 0.30 * u) * k, K.FIRE, 0.22 + 0.76 * u, rnd(seed + i), 0.85, A, B, 0.4, i * 2.1 + t); }
    for (let i = 0; i < 14; i++){ const u = (rnd(seed + i * 1.9) + t * 1.7) % 1, q = sph(seed, i); b.spark(add(add(p, d, -2.0 * k * u), q, (0.10 + 0.28 * u) * k), d, 0.18 * (1 - u), 0.013, u, A, B); } }
  b.sprite(p, 1.35 * k * pu, K.GLOW, 0, 0, 0.7, A, B); b.sprite(p, 0.62 * k * pu, K.PLASMA, 0, rnd(seed), 1.05, A, B, 0.9, t * 0.7); b.streak(p, 0.9 * k, 0.12 * k, 0.2, 0.7, A, B); b.bend(p, 1.7 * k, LENS, 0, 0.30);
  for (let i = 0; i < 7; i++){ const a = t * (3.4 + i * 0.35) + i * TAU / 7, ti = i * 1.1, o = [Math.cos(a) * 0.42, Math.sin(a) * Math.sin(ti) * 0.38, Math.sin(a) * Math.cos(ti) * 0.42], c = add(p, o, k), z = 0.032 + 0.024 * rnd(seed + i); b.mesh(OCTA, q => add(c, rot([q[0] * z, q[1] * z * 1.9, q[2] * z]), k), K.CRYSTAL, 0, i * 0.17, 1.2, A, B, 0.8); }
  for (let i = 0; i < 6; i++){ if (rnd(st + i * 3) > 0.65) continue; b.ribbon(boltPath(add(p, sph(st, i), 0.18 * k), add(p, sph(st + 2, i), 0.64 * k), st + i, 0.32, 3), q => (0.036 * (1 - q) + 0.004) * Math.min(1, k), K.BOLT, 0.08, rnd(st + i), 1.05, A, B); }
}
// рука вверх: земля трескается, раскрывается провал, оттуда лезут Послушники
export function summon(b, p, t, dur, seed, C = PAL.blood){
  if (t < 0 || t > dur) return; const [A, B] = C, k = sm(t / 0.35) * (1 - sm((t - dur + 0.5) / 0.5)), u = t / dur, g = y => [p[0], p[1] + y, p[2]];
  b.decal(g(0.02), 1.55, K.CRACK, 0.1 + 0.85 * sm((u - 0.45) / 0.55), 0.3 + rnd(seed) * 0.5, k, A, B, 0.9); b.decal(g(0.035), 1.25, K.RUNE, 1 - k, rnd(seed), 0.9 * k, A, B); b.decal(g(0.045), 0.82, K.VOID, 1 - k, rnd(seed), 0.82, A, B); b.sprite(g(0.3), 2.4, K.GLOW, 0, 0, 0.55 * k, B, B); b.bend(g(0.9), 2.2, HEAT, 1 - k, 0.09, rnd(seed));
  for (let i = 0; i < 6; i++){ const a = i * TAU / 6 + rnd(seed + i), r = 0.55 + 0.4 * rnd(seed + i * 3), q = [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r], h = (0.7 + 1.3 * rnd(seed + i * 5)) * k, st = Math.floor(t * 12 + i); b.ribbon(boltPath(q, [q[0] + 0.15 * (rnd(st) - 0.5), q[1] + h, q[2] + 0.15 * (rnd(st + 1) - 0.5)], st + i, 0.12, 3), w => 0.11 * (1 - w) + 0.01, K.BOLT, 0.20, rnd(st), 1.0 * k, A, B); }
  for (let i = 0; i < 5; i++){ const v = (i / 5 + t * 1.1) % 1, a = i * 2.4 + rnd(seed + i); b.sprite([p[0] + Math.cos(a) * 0.55, p[1] + 0.1 + 1.0 * v, p[2] + Math.sin(a) * 0.55], 0.45 + 0.35 * v, K.FIRE, 0.15 + 0.85 * v, rnd(seed + i), 0.9 * k, A, B, 0.6 * k, a); }
  for (let i = 0; i < 18; i++){ const v = (rnd(seed + i * 2) + t * 0.9) % 1, a = rnd(seed + i) * TAU + v, r = 0.9 * rnd(seed + i * 7); b.spark([p[0] + Math.cos(a) * r, p[1] + 1.8 * v, p[2] + Math.sin(a) * r], [0, 1, 0], 0.18, 0.013, 1 - k * (1 - v), A, B); } smoke(b, p, t - 0.1, dur - 0.1, seed + 9, 5, 0.55, PAL.dust, 0.45, 1.1);
}

// ---------------------------------------------------------------- ПОЯВЛЕНИЕ ВРАГА (волны). t — с начала (тело выходит с PORTAL_OUT), size — радиус круга, h — рост врага.
// 0–0.45 по земле бежит рунный круг и трещины, воздух тянет вниз → 0.3–0.75 земля проваливается, виден горящий колодец → выброс: огонь, волна, столб света, искры → 1.4–2.0 провал стягивается.
// Вдали рисуется проще: круг, зарево и столб — их видно через всю карту.
export const PORTAL_T = 2.0, PORTAL_OUT = 0.75;
export function portal(b, p, t, size, h, seed, C = PAL.blood){
  if (t < 0 || t > PORTAL_T) return; const [A, B] = C, UP = [0, 1, 0], out = PORTAL_OUT, far = len(sub(p, b.cam)), P = y => [p[0], p[1] + y, p[2]];
  const grow = sm(t / 0.5), gone = 1 - sm((t - 1.45) / 0.5), k = grow * gone, u = (t - out) / 0.6, r = size, v = t - out, sd = rnd(seed);
  if (far <= 95) b.decal(P(0.02), r * 1.75, K.CRACK, cl(0.04 + (t < out ? 0 : v / (PORTAL_T - out)) * 0.96), 0.2 + sd * 0.6, 1.1 * sm(t / 0.35), A, B, 0.9);
  b.decal(P(0.04), r * 1.42, K.RUNE, 1 - k, 0.2 + sd * 0.6, 1.25 * k, A, B); b.decal(P(0.03), r * 1.9, K.GLOW, 0, 0, 0.8 * k, B, B);
  const open = sm((t - 0.28) / 0.42) * gone; if (open > 0.02 && far <= 95) b.decal(P(0.055), r * 1.12, K.VOID, 1 - open, sd, r * 1.12, A, B);
  // столб света: вспыхивает в миг выхода, тает вверх; виден через всю карту
  const ck = t < out ? 0.30 * sm((t - 0.25) / 0.5) : Math.pow(1 - cl(v / 0.95), 1.6), H = (h * 1.6 + 5 + Math.min(16, far * 0.16)) * (0.6 + 0.4 * sm(t / out));
  if (ck > 0.01){
    const w = Math.max(r, far * 0.022) * (t < out ? 0.34 : 0.72 - 0.40 * cl(u)), col = [P(0.05), P(H * 0.33), P(H * 0.66), P(H)], zig = []; for (let i = 0; i <= 10; i++) zig.push(P(0.05 + H * i / 10));
    b.ribbon(col, q => w * 2.3 * (1 - 0.8 * q) + 0.03, K.BOLT, 0.30, rnd(seed + 2), 0.30 * ck, B, B); b.ribbon(col, q => w * 1.35 * (1 - 0.7 * q) + 0.03, K.BEAM, 0.12 + 0.55 * (1 - ck), sd, 0.55 * ck, A, B, 0.35 * ck); b.ribbon(zig, q => w * 0.8 * (1 - 0.75 * q) + 0.02, K.BOLT, 0.10 + 0.55 * (1 - ck), sd, 0.45 * ck, A, B, 0.3 * ck);
  }
  if (far > 95) return; const near = far < 45 ? 1 : 0.5;
  // пламя из колодца: до выхода — языки по краю, после — рваный столб вокруг тела
  for (let i = 0; i < 7 * near; i++){ const q = (i / 7 + t * 1.25 + sd) % 1, a = i * 2.399 + sd * 6, e = Math.min(1, open * 1.4) * (1 - sm((t - 1.25) / 0.35)); if (e < 0.05) continue; b.sprite([p[0] + Math.cos(a) * r * 0.82, p[1] + 0.08 + q * h * (t < out ? 0.35 : 0.65), p[2] + Math.sin(a) * r * 0.82], r * (0.55 + 0.55 * q), K.FIRE, 0.12 + 0.86 * q, rnd(seed + i), 0.95 * e, A, B, 0.7 * e, a); }
  b.bend(P(h * 0.45), h * 1.5, HEAT, 1 - k, 0.10, sd);
  // две спирали поднимаются вокруг тела
  if (t > 0.2) for (let j = 0; j < 2; j++){ const T = [], hk = h * 1.15 * sm((t - 0.2) / 0.9); for (let i = 0; i <= 18; i++){ const q = i / 18, a = q * 6.5 + j * Math.PI + t * 5.5, rr = r * (1.0 - 0.35 * q); T.push([p[0] + Math.cos(a) * rr, p[1] + 0.05 + hk * q, p[2] + Math.sin(a) * rr]); }
    b.ribbon(T, q => (0.05 + 0.05 * r) * Math.sin(Math.PI * cl(q * 0.93 + 0.05)), K.BOLT, 0.15 + 0.7 * (1 - gone), j * 0.37, 1.0 * k, A, B); }
  // разряды с края провала
  const st = Math.floor(t * 14); if (t < 1.25) for (let i = 0; i < 6; i++){ if (rnd(st + i * 7 + seed) > 0.62) continue; const a = i * TAU / 6 + rnd(seed + i), e = a + 0.5 + rnd(st + i) * 0.9, hh = h * (0.25 + 0.75 * rnd(st * 1.7 + i)) * sm(t / 0.6);
    b.ribbon(boltPath([p[0] + Math.cos(a) * r * 1.1, p[1] + 0.03, p[2] + Math.sin(a) * r * 1.1], [p[0] + Math.cos(e) * r * 0.5, p[1] + hh, p[2] + Math.sin(e) * r * 0.5], st + i * 3.1 + seed, 0.20, 4), q => 0.08 * (1 - 0.8 * q), K.BOLT, 0.08, rnd(st + i), 1.1 * k, A, B); }
  if (t < 0.9 && near === 1) crawl(b, p, t, 0.9, seed + 3, 7, r * 2.1, C, 0.05);
  // искры и пыль по спирали уходят в провал, потом бьют вверх
  if (t < out){ for (let i = 0; i < 24 * near; i++){ const q = (rnd(seed + i * 2.3) + t * 1.5) % 1, d = sph(seed + 2, i), y = Math.abs(d[1]), a = 1.6 * (1 - q), c = Math.cos(a), s = Math.sin(a), x = d[0] * c - d[2] * s, z = d[0] * s + d[2] * c; b.spark([p[0] + x * r * 2.6 * (1 - q), p[1] + 0.1 + y * h * 0.8 * (1 - q), p[2] + z * r * 2.6 * (1 - q)], norm([-x, -y * 0.4, -z]), 0.32, 0.014, 1 - q * k, A, B); } }
  else {
    const c = P(h * 0.30); if (v < 0.24){ star(b, c, (2.4 + 1.4 * v / 0.24) * r, v / 0.24, seed, 1.2, C); b.sprite(c, r * 4.5, K.GLOW, 0, 0, 1.1 * (1 - v / 0.24), A, B); }
    if (v < 0.5){ const q = 1 - Math.pow(1 - v / 0.5, 2.4); b.decal(P(0.07), r * (0.9 + 3.4 * q), K.RING, v / 0.5, sd, 1.1, A, B, 0.5); b.bend(P(h * 0.3), r * (2 + 7 * q), WAVE, v / 0.5, 0.15); dust(b, p, r * (0.9 + 2.9 * q), v / 0.5, seed, Math.round(14 * near), 0.30 + 0.22 * r, 0.45); }
    fire(b, P(0.2), v, 0.7, seed + 8, Math.round(7 * near), r * 0.95, C, h * 0.55, 0.8); sparks(b, P(0.1), UP, v, 0.9, seed + 9, Math.round(26 * near), 4.5 + h * 1.5, C, 0.55, 9, 0.018); embers(b, P(0.2), v, PORTAL_T - out, seed + 15, Math.round(12 * near), r * 1.1, C, h * 0.7);
  }
}
// ---------------------------------------------------------------- ЛЕЧЕНИЕ МАГА: рунный круг, столб мягкого света, спирали, гранёные плюсы
export function heal(b, p, t, k, R = 2.3, H = 2.6, C = PAL.life){
  if (k <= 0.01) return; const [A, B] = C, pl = 0.8 + 0.2 * Math.sin(t * 5);
  b.decal([p[0], p[1] + 0.03, p[2]], R, K.RUNE, 1 - k, 0.4, 0.85 * k, A, B); b.decal([p[0], p[1] + 0.02, p[2]], R * 1.35, K.GLOW, 0, 0, 0.45 * k * pl, B, B); b.decal([p[0], p[1] + 0.04, p[2]], R * 0.62, K.SWIRL, 1 - 0.55 * k, 0.6, 0.6, A, B, 0);
  const w = (t * 0.7) % 1; b.decal([p[0], p[1] + 0.05, p[2]], R * (0.3 + 1.25 * w), K.RING, 0.35 + 0.65 * w, 0.2, 0.75 * k, A, B, 0.4); b.sprite([p[0], p[1] + H * 0.45, p[2]], R * 2.3, K.GLOW, 0, 0, 0.34 * k * pl, B, B);
  for (let j = 0; j < 7; j++){ const a = j * TAU / 7 + t * 0.35, r = R * 0.88, h = H * (0.65 + 0.35 * Math.sin(t * 1.7 + j * 2.1)), q = [p[0] + Math.cos(a) * r, p[1] + 0.03, p[2] + Math.sin(a) * r]; b.ribbon([q, [q[0], q[1] + h * 0.5, q[2]], [q[0], q[1] + h, q[2]]], u => 0.20 * (1 - 0.8 * u), K.BEAM, 0.30, j * 0.13, 0.42 * k, A, B); }      // занавес из лучей по кругу
  for (let j = 0; j < 3; j++){ const T = []; for (let i = 0; i <= 26; i++){ const q = i / 26, a = q * 5.2 + j * TAU / 3 + t * 1.5, r = R * 0.93 * (1 - 0.62 * q); T.push([p[0] + Math.cos(a) * r, p[1] + 0.05 + H * Math.pow(q, 1.15), p[2] + Math.sin(a) * r]); } b.ribbon(T, q => 0.15 * Math.sin(Math.PI * cl(q * 0.93 + 0.05)), K.BOLT, 0.15, j * 0.29, 0.95 * k, A, B); }
  for (let i = 0; i < 16; i++){ const u = (rnd(i * 3.3) + t * (0.38 + 0.14 * rnd(i))) % 1, a = rnd(i * 5.7) * TAU + t * 0.5, r = R * (0.25 + 0.65 * rnd(i * 1.9)), z = Math.sin(Math.PI * u); b.sprite([p[0] + Math.cos(a) * r, p[1] + 0.15 + H * 1.05 * u, p[2] + Math.sin(a) * r], (0.20 + 0.17 * rnd(i * 7.7)) * (0.6 + 0.4 * z), K.PLUS, 1 - z * k, 0, 1.2, A, B, 0, 0.18 * Math.sin(t * 2 + i)); }
  for (let i = 0; i < 24; i++){ const u = (rnd(i * 4.1) + t * 0.8) % 1, a = rnd(i * 2.2) * TAU + u * 0.8, r = R * 0.95 * Math.sqrt(rnd(i * 6.1)); b.spark([p[0] + Math.cos(a) * r, p[1] + H * 1.1 * u, p[2] + Math.sin(a) * r], [0, 1, 0], 0.22, 0.012, 1 - Math.sin(Math.PI * u) * k, A, B); }
}
export function healLink(b, a, c, t, seed, C = PAL.life){   // луч от мага к раненому
  const P = [], Q = [], d = sub(c, a), l = len(d), bs = basis(norm(d)); for (let i = 0; i <= 18; i++){ const q = i / 18, w = Math.sin(Math.PI * q) * 0.22, an = q * 7 - t * 8 + seed, y = Math.sin(Math.PI * q) * l * 0.06; P.push(at(a, bs, Math.cos(an) * w, Math.sin(an) * w + y, l * q)); Q.push(at(a, bs, -Math.cos(an) * w * 0.7, -Math.sin(an) * w * 0.7 + y, l * q)); }
  b.ribbon(P, () => 0.13, K.BEAM, 0.05, rnd(seed), 0.9, C[0], C[1]); b.ribbon(Q, () => 0.07, K.BOLT, 0.12, rnd(seed + 1), 0.8, C[0], C[1]); b.sprite(c, 1.4 + 0.2 * Math.sin(t * 9), K.GLOW, 0, 0, 0.55, C[0], C[1]); b.sprite(a, 0.7, K.GLOW, 0, 0, 0.8, C[0], C[1]);
  for (let i = 0; i < 5; i++){ const u = (i / 5 + t * 0.9) % 1, n = u * 18, j = Math.min(17, Math.floor(n)); b.sprite(lerp(P[j], P[j + 1], n - j), 0.26, K.PLUS, 0.15, 0, 1.0, C[0], C[1]); }
}

// ---------------------------------------------------------------- МАГИЧЕСКИЙ КУЛАК: tris — сетка кулака, f — в мир; hist — [точка…] от новой к старой
export function fist(b, tris, f, p, dir, t, size, hist, C = PAL.ice, fade = 1){
  const [A, B] = C, bs = basis(dir), st = Math.floor(t * 24), f1 = 1 - fade;
  if (hist && hist.length > 2){ for (let j = 0; j < 5; j++){ const a = j * TAU / 5 + 0.3, r = size * 0.42, T = hist.map((h, i) => { const q = i / (hist.length - 1); return at(h, bs, Math.cos(a + q * 1.6) * r * (1 - 0.6 * q), Math.sin(a + q * 1.6) * r * (1 - 0.6 * q), 0); }); b.ribbon(T, q => size * 0.19 * (1 - q), K.BOLT, 0.24 + 0.76 * f1, j * 0.21, 0.9 * fade, A, B); }
    for (let i = 0; i < 7; i++){ const u = (i / 7 + t * 2.3) % 1, n = u * (hist.length - 1), j = Math.min(hist.length - 2, Math.floor(n)); b.sprite(add(lerp(hist[j], hist[j + 1], n - j), sph(3, i), size * 0.22), size * (1.15 + 0.5 * u), K.FIRE, 0.16 + 0.82 * u, rnd(i * 3.1), 0.85 * fade, A, B, 0.4 * fade, i * 1.9 + t); } }
  b.sprite(p, size * 3.6, K.GLOW, 0, 0, 0.6 * fade, A, B); b.streak(p, size * 2.4, size * 0.35, 0.2 + 0.8 * f1, 0.8, A, B); b.bend(p, size * 3.4, LENS, f1, 0.22);
  b.mesh(tris, f, K.CRYSTAL, f1, 0.3, 0.70, A, B, 0.35 * fade); const w = (t * 2.6) % 1; b.decal(add(p, dir, size * (0.9 - 1.6 * w)), size * (0.75 + 1.1 * w), K.RING, 0.25 + 0.75 * w, 0.4, 0.8 * fade, A, B, 0.8, dir);
  for (let i = 0; i < 6; i++) if (rnd(st + i) < 0.65) b.ribbon(boltPath(add(p, sph(st, i), size * 0.5), add(p, sph(st + 5, i), size * 1.25), st + i, 0.3, 3), q => 0.045 * size * 1.6 * (1 - q) + 0.004, K.BOLT, 0.1, rnd(st + i), 1.05 * fade, A, B);
  for (let i = 0; i < 18; i++){ const u = (rnd(i * 2.7) + t * 2.1) % 1, d = sph(9, i); b.spark(add(add(p, dir, -size * 3.6 * u), d, size * (0.3 + 0.6 * u)), dir, 0.28 * (1 - u), 0.014, u + f1, A, B); }
}
export function burst(b, p, dir, t, r, C, seed = 1){         // запуск или разрыв: вспышка, кольцо поперёк полёта, огонь, искры
  if (t < 0 || t > 0.55) return; const [A, B] = C; if (t < 0.2){ const k = t / 0.2; star(b, p, r * (1.6 + 1.0 * k), k, seed, 1.25, C); b.sprite(p, r * 3.2, K.GLOW, 0, 0, 0.8 * (1 - k), A, B); b.bend(p, r * (1.2 + 4.6 * k), WAVE, k, 0.13); }
  if (t < 0.4) b.decal(p, r * (0.4 + 4.4 * (1 - Math.pow(1 - t / 0.4, 2.4))), K.RING, t / 0.4, rnd(seed), 1.05, A, B, 0.2, dir); fire(b, p, t, 0.45, seed + 2, 5, r * 0.85, C, r * 0.4, 0.6); sparks(b, p, dir, t, 0.55, seed, 24, 6 * Math.sqrt(r), C, 1.0, 6);
}

// ---------------------------------------------------------------- УДАР ОБ ПОЛ (Агнец, удар вниз героя): трещины, вал пыли, огонь из щелей, камешки. R — докуда идёт волна
export function slam(b, p, t, R, dur, seed = 1, C = PAL.ember, size = 1, own = false){      // own — у самых глаз героя: без вспышки и клубов, чтобы не слепило
  if (t < 0 || t > dur + 1.1) return; const [A, B] = C, u = t / dur, g = y => [p[0], p[1] + y, p[2]];
  b.decal(g(0.02), 2.6 * size, K.CRACK, cl(t / (dur + 0.9)), 0.25 + rnd(seed) * 0.4, 1.0, A, B, 0.9); b.decal(g(0.03), 3.0 * size, K.GLOW, 0, 0, 0.8 * Math.pow(1 - cl(t / 0.8), 2), B, B);
  if (u < 1){ const r = Math.max(0.3, R * u); b.decal(g(0.05), r / 0.86, K.RING, u * u, rnd(seed), 1.35, A, B, cl(r / 5)); dust(b, p, r * 0.97, u, seed, Math.round(cl(R * 3.6, 16, 40)), 0.52 * size, 0.62); if (!own) dust(b, p, r * 0.62, cl(u * 1.15), seed + 3, Math.round(cl(R * 2, 10, 22)), 0.42 * size, 0.45); b.bend(g(0.4 * size), 2 * r + 1.2, WAVE, u, 0.10); }
  if (t < 0.26 && !own){ const k = t / 0.26; star(b, g(0.35), (3.1 + 1.5 * k) * size, k, seed, 1.35, C); b.sprite(g(0.3), 5.5 * size, K.GLOW, 0, 0, 1.4 * (1 - k), A, B); } if (!own) fire(b, g(0.1), t, 0.6, seed + 77, 7, 1.15 * size, C, 1.3 * size);
  for (let i = 0; i < 7; i++){ const a = i / 7 * TAU + rnd(seed + i) * 0.7, l = (0.5 + 1.2 * rnd(seed + i * 3)) * size * (own ? 1.8 : 1), q = cl((t - 0.05 * i * rnd(seed + i * 5)) / 0.55); if (q > 0 && q < 1) b.sprite([p[0] + Math.cos(a) * l, p[1] + (0.12 + 0.75 * q) * size, p[2] + Math.sin(a) * l], (0.55 + 0.6 * q) * size, K.FIRE, 0.10 + 0.90 * q, rnd(seed + i), 0.95, A, B, 0.8, (rnd(i) - 0.5) * 1.5); }      // пламя вырывается из трещин
  for (let i = 0; i < 16; i++){ const d = norm(add(sph(seed + 41, i), [0, 1, 0], 1.3)), v = (3.2 + 4.2 * rnd(seed + i * 2.2)) * Math.sqrt(size), q = add(add(p, d, v * t), [0, -1, 0], 6.5 * t * t), z = (0.035 + 0.055 * rnd(seed + i * 3.9)) * size, a = t * (6 + 9 * rnd(seed + i)), c = Math.cos(a), s = Math.sin(a); if (q[1] < p[1] || t > 1.1) continue; b.mesh(OCTA, x => [q[0] + (x[0] * c - x[1] * s) * z, q[1] + (x[0] * s + x[1] * c) * z, q[2] + x[2] * z * 1.4], K.CRYSTAL, 0, rnd(i), 0.12, [0.62, 0.56, 0.52], [0.24, 0.21, 0.20], 1); }      // камешки
  sparks(b, g(0.1), [0, 1, 0], t, 0.9, seed, 34, 8 * size, C, 0.9, 12, 0.021, p[1]); embers(b, g(0.1), t, 1.3, seed + 13, 12, 1.5 * size, C, 1.3); if (!own) smoke(b, p, t, 1.5, seed + 3, 11, 1.05 * size, PAL.dust, 0.62, 2.0);
}

// ---------------------------------------------------------------- ДУЛО: вспышка и языки пламени вперёд (t 0…0.06)
export function muzzle(b, p, dir, seed, size = 1, C = PAL.ember, near = 0){     // near > 0 — вид от первого лица: ядро рисуется ближе к камере, поверх стволов
  const [A, B] = C, bs = basis(dir), v = sub(p, b.cam), z = Math.abs(dot(v, cross(b.right, b.up))), k = near && z > near ? near / z : 1, c = add(b.cam, v, k); if (near){ b.lit(add(p, dir, 0.6), 1.6 + 1.5 * size, 1.0, B); b.dark = true; }
  b.sprite(c, 0.95 * size * k, K.GLOW, 0, 0, 0.60, A, B); b.sprite(add(c, dir, 0.03 * size * k), (0.46 + 0.22 * rnd(seed)) * size * k, K.FLASH, 0.05, rnd(seed), 1.3, A, B, 0, seed * 7); b.streak(c, 0.62 * size * k, 0.085 * size * k, 0, 0.8, A, B);
  for (let i = 0; i < 3; i++){ const q = (i + 0.4) / 3; b.sprite(add(p, dir, (0.10 + 0.36 * q) * size), (0.30 + 0.10 * i) * size * (0.8 + 0.4 * rnd(seed + i * 3)), K.FIRE, 0.04 + 0.16 * i, rnd(seed + i * 5), 1.0, A, B, 0.25, seed * 5 + i * 2); }      // струя пламени вперёд
  for (let i = 0; i < 5; i++){ const a = i * TAU / 5 + rnd(seed) * 6, l = (i ? 0.17 + 0.17 * rnd(seed + i) : 0.46) * size, o = i ? 0.75 : 0, d = norm([bs[2][0] + (bs[0][0] * Math.cos(a) + bs[1][0] * Math.sin(a)) * o, bs[2][1] + (bs[0][1] * Math.cos(a) + bs[1][1] * Math.sin(a)) * o, bs[2][2] + (bs[0][2] * Math.cos(a) + bs[1][2] * Math.sin(a)) * o]); b.ribbon([p, add(p, d, l * 0.35), add(p, d, l * 0.7), add(p, d, l)], q => 0.090 * size * (1 - q) * (0.4 + 1.6 * q) + 0.004, K.BOLT, 0.05, rnd(seed + i), 1.05, A, B); }
  b.dark = false;
}
// дымок из ствола после выстрела: тонкая струйка, которая закручивается и тает
export function wisp(b, p, t, dur, seed, size = 1){
  if (t < 0 || t > dur) return; const k = t / dur; for (let i = 0; i < 4; i++){ const q = i / 4, u = cl(k * 1.4 - q * 0.4); if (u <= 0) continue; b.sprite([p[0] + 0.05 * size * Math.sin(u * 5 + i + seed), p[1] + (0.02 + 0.28 * u + 0.05 * i) * size, p[2] + 0.05 * size * Math.cos(u * 4 + i * 2 + seed)], (0.05 + 0.20 * u) * size, K.SMOKE, 0.15 + 0.80 * k, rnd(seed + i), 0, PAL.dust[0], PAL.dust[1], 0.30 * (1 - k), i); }
}
// трасса выстрела: a → c; яркая голова с бликом, раскалённый след, который распадается; speed — м/с
export const tracerT = (l, speed = 220) => Math.min(0.45, l / speed + 0.16);
export function tracer(b, a, c, t, C, size = 1, speed = 220, seed = 1){
  const v = sub(c, a), l = len(v), d = norm(v), q = Math.min(l, t * speed), T = Math.min(q, 6 * size + 2), k = cl((t - l / speed) / 0.16), h = add(a, d, q); if (l < 0.3) return;
  if (q < l){ b.sprite(h, 0.55 * size, K.GLOW, 0, 0, 1.1, C[0], C[1]); b.streak(h, 0.7 * size, 0.08 * size, 0, 0.7, C[0], C[1]); } if (k < 1) b.spark(h, d, T, 0.055 * size, k, C[0], C[1], 1.4); const f = Math.min(1, t * 5.5); b.ribbon([a, add(a, d, q * 0.33), add(a, d, q * 0.66), h], () => 0.050 * size * (1 - 0.4 * f), K.BEAM, 0.12 + 0.88 * f, rnd(seed), 0.75 * (1 - f * f), C[0], C[1]);
}
// пуля в стену: искры, вспышка, раскалённая точка и пыль
export const HIT_T = 0.75;
export function hitWall(b, p, n, t, C, size = 1, seed = 1){
  if (t < 0 || t > HIT_T) return; const [A, B] = C, c = add(p, n, 0.05); if (t < 0.12) b.sprite(c, (0.55 + 2.5 * t) * size, K.FLASH, t / 0.12, rnd(seed), 1.15, A, B, 0, seed);
  b.decal(add(p, n, 0.012), 0.17 * size, K.GLOW, 0, 0, 1.8 * Math.pow(1 - t / HIT_T, 2), A, B, 0, n); sparks(b, p, n, t, 0.42, seed, 9, 5.5 * size, C, 0.9, 14, 0.011);
  if (t < 0.6){ const k = t / 0.6; for (let i = 0; i < 2; i++) b.sprite(add(c, n, (0.10 + 0.50 * k * (1 + i * 0.6)) * size), (0.22 + 0.55 * k) * size * (1 + 0.3 * i), K.SMOKE, 0.08 + 0.85 * k, rnd(seed + i), 0, PAL.dust[0], PAL.dust[1], 0.5 * Math.min(1, k * 8), i + seed); }
}
// сопло: пламя рывка. dir — куда бьёт струя
export function jet(b, p, dir, t, k, size = 1, C = PAL.ember){
  if (k <= 0.02) return; const [A, B] = C, bs = basis(dir), s = size; b.ribbon([p, add(p, dir, 0.35 * s * k), add(p, dir, 0.80 * s * k)], q => (0.17 - 0.12 * q) * s, K.BEAM, 0.15, Math.floor(t * 30) * 0.13 % 1, 0.9 * k, A, B);
  for (let j = 0; j < 3; j++){ const P = []; for (let i = 0; i <= 6; i++){ const q = i / 6, w = 0.05 * q * Math.sin(t * 40 + j * 2 + q * 6); P.push(at(p, bs, w, w * 0.7 * (j - 1), 0.75 * s * k * q * (1 - 0.15 * j))); } b.ribbon(P, q => (0.19 - 0.035 * j) * s * (1 - q) * (0.6 + q), K.BOLT, 0.10, j * 0.3 + Math.floor(t * 30) * 0.13 % 1, k, A, B); }
  for (let i = 0; i < 5; i++){ const u = (i / 5 + t * 6) % 1; b.sprite(add(p, dir, (0.15 + 0.95 * u) * s * k), (0.20 + 0.26 * u) * s, K.FIRE, 0.12 + 0.86 * u, rnd(i + Math.floor(t * 6)), k, A, B, 0.4 * k, i * 2 + t * 3); }
  b.sprite(p, 0.6 * s * k, K.GLOW, 0, 0, 0.85 * k, A, B); b.bend(add(p, dir, 0.5 * s), 1.3 * s, HEAT, 0, 0.12 * k); for (let i = 0; i < 9; i++){ const u = (rnd(i) + t * 5) % 1, d = sph(3, i); b.spark(add(add(p, dir, 1.1 * s * u), d, 0.14 * u), dir, 0.16, 0.011, u, A, B, k); }
}

// ---------------------------------------------------------------- ПЛАЗМЕННАЯ ПУШКА: летящий шар. k — размер (1 — радиус 0.75 м), dir — куда летит
export function plasma(b, p, dir, t, k, seed, C){
  const [A, B] = C, st = Math.floor(t * 22), r = 0.75 * k, bs = basis(dir);
  for (let i = 0; i < 12; i++){ const u = (i / 12 + t * 1.7) % 1, q = at(p, bs, Math.cos(i * 2.4) * r * 0.35 * (1 - u), Math.sin(i * 2.4) * r * 0.35 * (1 - u), -r * 6.2 * u); b.sprite(q, r * (1.75 - 0.6 * u), K.FIRE, 0.10 + 0.88 * u, rnd(seed + i), 1.0, A, B, 0.6, i * 2.1); }
  for (let j = 0; j < 4; j++){ const T = []; for (let i = 0; i <= 14; i++){ const q = i / 14, a = q * 5 + j * TAU / 4 - t * 11; T.push(at(p, bs, Math.cos(a) * r * (0.95 - 0.5 * q), Math.sin(a) * r * (0.95 - 0.5 * q), -r * 5.5 * q)); } b.ribbon(T, q => 0.13 * k * (1 - q), K.BOLT, 0.22, j * 0.3, 0.9, A, B); }
  b.sprite(p, r * 6.4, K.GLOW, 0, 0, 1.0, A, B); b.sprite(p, r * 2.9 * (1 + 0.04 * Math.sin(t * 31)), K.PLASMA, 0, rnd(seed), 1.35, A, B, 0.95, t); b.sprite(p, r * 1.5, K.GLOW, 0, 0, 1.3, [1, 1, 1], A); b.streak(p, r * 4.6, r * 0.45, 0, 1.0, A, B); b.bend(p, r * 5.2, LENS, 0, 0.42);
  for (let i = 0; i < 7; i++) if (rnd(st + i * 3) < 0.7) b.ribbon(boltPath(add(p, sph(st, i), r * 0.8), add(p, sph(st + 2, i), r * (1.5 + 1.1 * rnd(st + i))), st + i, 0.30, 4), q => 0.075 * k * (1 - q) + 0.005, K.BOLT, 0.06, rnd(st + i), 1.15, A, B);
  for (let i = 0; i < 26; i++){ const u = (rnd(seed + i * 1.9) + t * 1.6) % 1, q = sph(seed, i); b.spark(add(add(p, dir, -r * 7 * u), q, r * (0.7 + 0.7 * u)), dir, 0.55 * k * (1 - u), 0.022 * k, u, A, B); }
}
// луч копья: толстый белый стержень, витки, облако ионов; t 0…LANCE_T
export const LANCE_T = 1.0;
export function lance(b, a, c, t, seed, C){
  if (t < 0 || t > LANCE_T) return; const [A, B] = C, v = sub(c, a), l = len(v), d = norm(v), bs = basis(d), k = t / LANCE_T, P = [], n = Math.min(60, Math.ceil(l / 1.6)); for (let i = 0; i <= 12; i++) P.push(add(a, d, l * i / 12));
  b.ribbon(P, () => 1.5 * (1 - k), K.BOLT, 0.3 + 0.7 * k, rnd(seed + 1), 0.40 * (1 - k), B, B); if (k < 0.75) b.ribbon(P, () => 0.62 * Math.pow(1 - k / 0.75, 0.7), K.BEAM, Math.pow(k / 0.75, 1.6) * 0.95, rnd(seed), 1.6, A, B, 0.4);
  if (t < 0.16) b.ribbon(P, () => 0.16 * (1 - t / 0.16), K.BEAM, 0, 0.2, 3.0, [1, 1, 1], A);
  for (let j = 0; j < 2; j++){ const H = []; for (let i = 0; i <= n; i++){ const q = i / n, an = q * l * 0.9 + j * Math.PI - t * 9, r = 0.28 + 0.75 * k; H.push(at(a, bs, Math.cos(an) * r, Math.sin(an) * r, l * q)); } b.ribbon(H, () => 0.075 * (1 - k), K.BOLT, 0.12 + 0.85 * k, j * 0.4, 1.0, A, B); }
  for (let i = 0; i < 4; i++){ const q = 1.2 + i * 2.6; if (q < l) b.decal(add(a, d, q + 5 * t), 0.35 + (1.3 - 0.2 * i) * k, K.RING, k, i * 0.3, 1.0, A, B, 0.6, d); }      // кольца у ствола
  for (let i = 0; i < 30; i++){ const q = l * rnd(seed + i * 3.3) * (i < 12 ? 0.25 : 1), o = sph(seed + 4, i), e = add(add(a, d, q), o, 0.10 + 0.9 * k); b.sprite(e, 0.12 * (1 - k), K.GLOW, 0, 0, 1.3 * (1 - k), A, B); } if (t < 0.5) for (let i = 0; i < 5; i++) b.bend(add(a, d, Math.min(l, 1.5 + i * i * 1.4)), 1.6 + i * 0.7, HEAT, t / 0.5, 0.16, i * 0.2);
}
// след винтовки: тонкая белая нить, вокруг зелёный свет, вдоль неё расходятся кольца сжатого воздуха, потом нить рвётся на искры; t 0…RAIL_T
export const RAIL_T = 0.95;
export function rail(b, a, c, t, seed, C){
  if (t < 0 || t > RAIL_T) return; const [A, B] = C, v = sub(c, a), l = len(v), d = norm(v), bs = basis(d), k = t / RAIL_T; if (l < 0.3) return; const P = []; for (let i = 0; i <= 12; i++) P.push(add(a, d, l * i / 12));
  if (t < 0.14) b.ribbon(P, () => 0.13 * (1 - t / 0.14), K.BEAM, 0, 0.2, 3.0, [1, 1, 1], A); if (t < 0.5) b.ribbon(P, () => 0.34 * Math.pow(1 - t / 0.5, 0.8), K.BEAM, Math.pow(t / 0.5, 1.5) * 0.92, rnd(seed), 1.25, A, B, 0.3); b.ribbon(P, () => 0.80 * (1 - k), K.BOLT, 0.42 + 0.58 * k, rnd(seed + 1), 0.30 * (1 - k), B, B);
  { const n = Math.min(48, Math.ceil(l / 1.2)), H = []; for (let i = 0; i <= n; i++){ const q = i / n, w = 0.16 * sm(t / 0.5) * Math.min(1, q * l * 0.4); H.push(at(a, bs, w * Math.sin(q * l * 1.9 + seed) + 0.5 * w * Math.sin(q * l * 4.3 + seed * 2), w * Math.cos(q * l * 1.6 + seed * 3), l * q)); } b.ribbon(H, () => 0.050 * (1 - k * k), K.BOLT, 0.10 + 0.88 * k, rnd(seed + 3), 1.35, A, B); }
  for (let i = 0; i < 9; i++){ const q = 1.1 + i * 1.5 + i * i * 0.62, u = cl((t - 0.012 * i) / (0.34 + 0.03 * i)); if (q > l || u <= 0 || u >= 1) continue; b.decal(add(a, d, q), 0.10 + (0.75 + 0.05 * i) * Math.pow(u, 0.6), K.RING, 0.15 + 0.85 * u, i * 0.3, 0.95 * (1 - u), A, B, 0.35, d); }      // кольца сжатого воздуха
  for (let i = 0; i < 34; i++){ const q = l * (i < 14 ? 0.22 : 1) * rnd(seed + i * 3.3), o = sph(seed + 4, i), u = cl(t / (0.35 + 0.6 * rnd(seed + i))); if (u >= 1) continue; b.spark(add(add(a, d, q), o, 0.05 + 0.55 * u), norm(add(d, o, 0.5)), 0.30 * (1 - 0.6 * u), 0.012, u, A, B, 1.2); }
  if (t < 0.45) for (let i = 0; i < 5; i++) b.bend(add(a, d, Math.min(l, 1.2 + i * i * 1.5)), 1.1 + i * 0.6, HEAT, t / 0.45, 0.15, i * 0.2);
}
// пуля винтовки в голову: звезда на входе, кольцо поперёк полёта и конус осколков света навылет; d — куда летела
export const PIERCE_T = 0.42;
export function pierce(b, p, d, t, size, C, seed){
  if (t < 0 || t > PIERCE_T) return; const [A, B] = C, k = t / PIERCE_T, bs = basis(d), z0 = cl(len(sub(p, b.cam)) / 9, 0.12, 1); size *= z0;      // вплотную вспышка маленькая: не слепит
  if (t < 0.12){ const u = t / 0.12; b.sprite(p, (1.1 + 1.7 * u) * size, K.FLASH, u, rnd(seed), 1.3, A, B, 0, seed); b.streak(p, 2.6 * size * (1 - 0.4 * u), 0.10 * size, u, 1.3, A, B); } b.sprite(p, 1.3 * size, K.GLOW, 0, 0, 1.0 * Math.pow(1 - k, 3), A, B);
  b.decal(p, (0.20 + 0.85 * Math.pow(k, 0.5)) * size, K.RING, k, rnd(seed + 1), 1.0 * (1 - k), A, B, 0.45, d); b.decal(add(p, d, 0.8 * size), (0.12 + 0.55 * Math.pow(k, 0.5)) * size, K.RING, k, rnd(seed + 2), 0.8 * (1 - k), A, B, 0.45, d);
  for (let i = 0; i < 26; i++){ const a = rnd(seed + i * 2.1) * TAU, r = 0.10 + 0.34 * rnd(seed + i * 1.7), v = (9 + 15 * rnd(seed + i * 3.9)) * size, u = cl(t / (0.18 + 0.34 * rnd(seed + i))); if (u >= 1) continue; const q = norm(at([0, 0, 0], bs, Math.cos(a) * r, Math.sin(a) * r, 1)), z = v * t * (1 - 0.45 * u); b.spark(add(p, q, z), q, 0.55 * (1 - u) * size, 0.018 * size, u, A, B, 1.3); }
  if (t < 0.3) b.bend(add(p, d, 0.4), 2.2 * size, WAVE, t / 0.3, 0.22);
}
// колодец: чёрная дыра. Диск вокруг неё, загнутый свет, всё падает внутрь. k — раскрылся ли, R — откуда тянет
export function well(b, p, t, k, R, seed, C){
  if (k <= 0.01) return; const [A, B] = C, st = Math.floor(t * 18), n1 = norm([0.35 * Math.sin(t * 0.7), 1, 0.35 * Math.cos(t * 0.9)]);
  const Z = [0, 0, 0], r = 0.62 * k * (1 + 0.03 * Math.sin(t * 13)); b.sprite(p, 7.0 * k, K.GLOW, 0, 0, 0.34, B, B); b.sprite(p, 5.2 * k, K.SWIRL, 0.10, rnd(seed), 0.62, A, B, 0.95, -t * 0.8); b.decal(p, 3.0 * k, K.SWIRL, 0.15, rnd(seed + 2), 0.75, A, B, 0.4, n1); b.sprite(p, r * 4.4, K.GLOW, 0, 0, 0.9, A, A);
  b.mesh(ICO3, x => add(p, x, r), K.CRYSTAL, 0, 0, 0, Z, Z, 1, true, p); b.streak(p, 4.6 * k, 0.22 * k, 0.1, 0.9, A, B);      // сама дыра чёрная, по краю — загнутый свет
  { const T = []; for (let i = 0; i <= 40; i++){ const a = i / 40 * TAU; T.push(add(add(p, b.right, Math.cos(a) * r * 1.10), b.up, Math.sin(a) * r * 1.10)); } b.ribbon(T, () => 0.11 * k, K.BEAM, 0, rnd(seed + 5), 1.7, A, B); }
  { const T = []; for (let i = 0; i <= 40; i++){ const a = i / 40 * TAU, x = Math.cos(a), z = Math.sin(a), q = basis(n1); T.push(add(add(p, q[0], x * r * 1.9), q[1], z * r * 1.9)); } b.ribbon(T, () => 0.13 * k, K.BEAM, 0.05, rnd(seed), 1.2, A, B); }
  b.bend(p, 6.5 * k, LENS, 0, 0.85); b.bend(p, 9 * k, TWIST, 0, 0.18);
  for (let i = 0; i < 4; i++){ const u = 1 - (t * 0.9 + i / 4) % 1; b.mesh(ICO2, x => add(p, x, 1.3 + R * 0.50 * u), K.SHELL, 0.35 + 0.63 * u, i * 0.2, 0.26 * k, A, B, 0, true, p); }
  for (let i = 0; i < 44; i++){ const u = (rnd(i * 2.7) + t * (0.7 + 0.5 * rnd(i * 3.1))) % 1, a = rnd(i * 1.3) * 6.28 + u * u * 7, r = R * 0.85 * Math.pow(1 - u, 1.3) + 0.8, z = (rnd(i * 5.1) - 0.3) * 3.4 * (1 - u); b.spark([p[0] + Math.cos(a) * r, p[1] + z, p[2] + Math.sin(a) * r], norm([-Math.sin(a) - Math.cos(a) * 0.8, -z * 0.2, Math.cos(a) - Math.sin(a) * 0.8]), 0.5 + 0.6 * u, 0.026, 1 - u * k, A, B); }
  for (let i = 0; i < 6; i++) if (rnd(st + i * 3) < 0.6){ const q = add(p, norm(add(sph(st, i), [0, -0.6, 0])), 1.6 + 2.2 * rnd(st + i)); b.ribbon(boltPath(q, add(p, norm(sub(q, p)), 0.85), st + i, 0.24, 4), w => 0.08 * w + 0.01, K.BOLT, 0.08, rnd(st + i), 1.1 * k, A, B); }
}

// ================================================================ ПАСТЫРЬ: новые атаки
// Луч из пальца. on 0 — целится (тонкая дрожащая нить, свет копится на пальце, aim 0…1), on 1 — режет
export function bossRay(b, a, c, n, t, on, aim, C = PAL.psy){
  const [A, B] = C, v = sub(c, a), l = len(v), d = norm(v), bs = basis(d), st = Math.floor(t * 30), P = []; for (let i = 0; i <= 14; i++) P.push(add(a, d, l * i / 14));
  if (!on){ const k = aim * aim; b.sprite(a, 0.5 + 1.1 * k, K.GLOW, 0, 0, 0.5 + 0.7 * k, A, B); b.streak(a, 1.8 * k, 0.12 * k, 0, 0.8, A, B); for (let i = 0; i < 14; i++){ const u = (rnd(i * 3.1) + t * 1.8) % 1, o = sph(4, i); b.spark(add(a, o, 1.5 * (1 - u) * (0.4 + 0.6 * k)), o.map(x => -x), 0.22 * (1 - u), 0.014, u * 0.6, A, B); }
    if (aim > 0.25){ const w = cl((aim - 0.25) / 0.3) * (0.7 + 0.3 * rnd(st)); b.ribbon(P, () => 0.020 + 0.028 * k, K.BEAM, 0.15, 0.3, 0.85 * w, A, B, 0.2); b.sprite(c, 0.45 * w, K.GLOW, 0, 0, 0.9 * w, A, B); } return; }
  b.ribbon(P, () => 0.52 + 0.10 * rnd(st), K.BOLT, 0.40, rnd(st), 0.26, B, B); b.ribbon(P, () => 0.20 + 0.03 * Math.sin(t * 70), K.BEAM, 0.12, rnd(3), 1.35, A, B, 0.4); b.ribbon(P, () => 0.055, K.BEAM, 0, 0.2, 2.2, [1, 1, 1], A);
  for (let j = 0; j < 3; j++){ const H = [], m = Math.min(70, Math.ceil(l / 0.7)); for (let i = 0; i <= m; i++){ const q = i / m, an = q * l * 1.25 + j * TAU / 3 - t * 24, r = 0.17 + 0.05 * Math.sin(q * l * 2 + t * 13 + j); H.push(at(a, bs, Math.cos(an) * r, Math.sin(an) * r, l * q)); } b.ribbon(H, () => 0.030, K.BOLT, 0.20, j * 0.3, 0.85, A, B); }
  b.sprite(a, 1.3, K.GLOW, 0, 0, 0.9, A, B); star(b, a, 0.7 + 0.2 * rnd(st), 0.3, st, 1.0, C); b.streak(a, 3.4, 0.24, 0, 1.0, A, B); for (let i = 0; i < 3; i++) b.decal(add(a, d, 0.5 + ((t * 5 + i / 3) % 1) * 3.2), 0.35 + 0.5 * ((t * 5 + i / 3) % 1), K.RING, (t * 5 + i / 3) % 1, i * 0.3, 0.8, A, B, 0.5, d);
  const g = add(c, n, 0.06); b.decal(g, 1.7 + 0.2 * rnd(st), K.CRACK, 0.25, 0.3, 1.1, A, B, 0.5, n); b.decal(g, 2.1, K.GLOW, 0, 0, 0.9, A, B, 0, n); star(b, add(c, n, 0.15), 1.7 + 0.5 * rnd(st + 1), 0.35, st + 3, 1.2, C); b.sprite(add(c, n, 0.2), 3.0, K.GLOW, 0, 0, 0.9, A, B);
  for (let i = 0; i < 7; i++){ const u = (rnd(i * 5.7) + t * 2.6) % 1, o = norm(add(sph(7, i), n, 1.1)); b.sprite(add(c, o, 0.2 + 1.5 * u), 0.55 + 0.7 * u, K.FIRE, 0.12 + 0.86 * u, rnd(i), 0.95, A, B, 0.6, i * 1.7); } for (let i = 0; i < 26; i++){ const u = (rnd(i * 2.3) + t * 2.2) % 1, o = norm(add(sph(9 + Math.floor(t * 2.2 + rnd(i * 2.3)), i), n, 0.9)); b.spark(add(add(c, o, 3.0 * u), [0, -1, 0], 2.4 * u * u), o, 0.34 * (1 - u), 0.022, u, A, B); }
  b.bend(add(c, n, 0.4), 2.6, HEAT, 0.3, 0.16); for (let i = 1; i < 5; i++) b.bend(add(a, d, l * i / 5), 1.1, HEAT, 0.3, 0.10, i * 0.2);
}
// Черта на полу: где пройдёт луч. L — точки на полу по порядку, k 0…1 — насколько проступила; по ней бегут метки в ту сторону, куда поведёт
export function sweepPath(b, L, t, k, C = PAL.psy){
  if (k <= 0.01) return; const [A, B] = C, n = L.length - 1; b.ribbon(L, q => (0.16 + 0.05 * Math.sin(t * 14)) * cl((k * 1.3 - q) * 6), K.BEAM, 0.25, 0.2, 0.75 * k, A, B, 0.2); b.ribbon(L, q => 0.75 * cl((k * 1.3 - q) * 6), K.BOLT, 0.45, 0.4, 0.28 * k, B, B);
  for (let i = 0; i < 4; i++){ const u = ((t * 1.1 + i / 4) % 1) * n, j = Math.min(n - 1, Math.floor(u)), f = u - j, p = L[j].map((x, m) => x + (L[j + 1][m] - x) * f); b.sprite([p[0], p[1] + 0.12, p[2]], 0.5, K.GLOW, 0, 0, 0.9 * k, A, B); b.decal([p[0], p[1] + 0.03, p[2]], 0.42, K.RING, 0.4, i * 0.2, 0.9 * k, A, B); }
}
// Копьё с неба: t < 0 — ещё не видно, 0…T — круг на полу стягивается, T — удар
export function spear(b, p, t, T, R, seed, C = PAL.psy){
  if (t < 0) return; const [A, B] = C, g = y => [p[0], p[1] + y, p[2]];
  if (t < T){ const k = t / T, s = Math.pow(1 - k, 1.6), f = cl(k * 6); b.decal(g(0.04), R / 0.86, K.RING, 0.42, rnd(seed), 1.15 * f, A, B, 0.45); b.decal(g(0.05), R * (0.25 + 1.0 * s) / 0.86, K.RING, 0.2, rnd(seed + 1), 1.0 * f, A, B, 0.3); b.decal(g(0.03), R * 1.05, K.RUNE, 0.35, rnd(seed), 0.75 * f, A, B, 0.3); b.decal(g(0.03), R * 0.95, K.GLOW, 0, 0, 0.35 * f + 0.65 * k * k, B, B);
    const w = 0.03 + 0.05 * k * k; b.ribbon([g(0), g(9), g(26)], () => w, K.BEAM, 0.3, 0.1, 0.35 + 0.6 * k, A, B, 0.1); for (let i = 0; i < 6; i++){ const u = (rnd(seed + i) + t * 1.4) % 1, a = rnd(seed + i * 3) * TAU; b.spark([p[0] + Math.cos(a) * R * 0.85, p[1] + 1.8 * u, p[2] + Math.sin(a) * R * 0.85], [0, 1, 0], 0.22, 0.014, u, A, B); }
    if (k > 0.80){ const q = (k - 0.80) / 0.20, y = 26 * (1 - q * q); shard(b, g(y), 1, C, seed); } return; }
  const u = t - T; if (u > 0.75) return; const k = u / 0.75; b.ribbon([g(0), g(8), g(20)], q => 0.85 * Math.pow(1 - k, 1.5) * (1 - 0.6 * q), K.BEAM, Math.pow(k, 0.7) * 0.95, rnd(seed), 1.5, A, B, 0.3); if (u < 0.14) b.ribbon([g(0), g(10), g(24)], () => 0.30 * (1 - u / 0.14), K.BEAM, 0, 0.2, 2.8, [1, 1, 1], A);
  if (u < 0.35) shard(b, g(0.2 - 0.6 * (u / 0.35)), 1 - u / 0.35, C, seed); b.decal(g(0.04), R * 1.5, K.CRACK, k, rnd(seed), 1.1, A, B, 0.7); b.decal(g(0.05), R * (0.6 + 2.2 * (1 - Math.pow(1 - k, 2))) / 0.86, K.RING, k, rnd(seed + 2), 1.1, A, B, 0.2); b.decal(g(0.03), R * 1.6, K.GLOW, 0, 0, 0.9 * (1 - k), A, B);
  if (u < 0.22){ star(b, g(0.4), 2.4 * (0.7 + u * 3), u / 0.22, seed, 1.25, C); b.sprite(g(0.5), 4.2, K.GLOW, 0, 0, 1.2 * (1 - u / 0.22), A, B); } fire(b, g(0.1), u, 0.55, seed + 4, 6, 0.85, C, 1.4); sparks(b, g(0.1), [0, 1, 0], u, 0.7, seed, 26, 8, C, 0.8, 12, 0.020, p[1]); b.bend(g(0.5), 1.4 + 6 * u, WAVE, Math.min(1, u / 0.4), 0.12);
}
// гранёное остриё с хвостом (копьё в полёте)
function shard(b, p, k, C, seed){ const [A, B] = C, f = 1.9; b.mesh(OCTA, x => [p[0] + x[0] * 0.17 * k, p[1] + f * 0.5 + x[1] * f * 0.5, p[2] + x[2] * 0.17 * k], K.CRYSTAL, 0, rnd(seed), 0.9, A, B, 0.9); b.ribbon([[p[0], p[1] + 0.4, p[2]], [p[0], p[1] + 5, p[2]], [p[0], p[1] + 11, p[2]]], q => 0.36 * k * (1 - q), K.STREAK, 0.2, rnd(seed), 1.0, A, B); b.sprite(p, 1.5 * k, K.GLOW, 0, 0, 1.0 * k, A, B); }
