// Жизнь поверх клипов: то, что нельзя нарисовать заранее. Считается для каждого врага каждый кадр:
//   пружины — руки, голова, крылья отстают от тела, догоняют и чуть перелетают; наклон — разгон, торможение и поворот валят корпус;
//   взгляд — голова держит героя; попадание — пуля толкает туда, куда попала, плечо уходит назад; дрожь и дыхание — свои у каждого, толпа не дышит хором.
// Всё — в осях модели: +Z вперёд, +X лево, +Y вверх. Повороты — кватернионы [x, y, z, w]. Тот же расчёт — в Unity (Scripts/Enemies/Life.cs).
const clamp = (x, a, b) => x < a ? a : x > b ? b : x, D2R = Math.PI / 180;
export function qmul(o, oi, a, ai, b, bi){ const ax = a[ai], ay = a[ai + 1], az = a[ai + 2], aw = a[ai + 3], bx = b[bi], by = b[bi + 1], bz = b[bi + 2], bw = b[bi + 3]; o[oi] = aw * bx + ax * bw + ay * bz - az * by; o[oi + 1] = aw * by - ax * bz + ay * bw + az * bx; o[oi + 2] = aw * bz + ax * by - ay * bx + az * bw; o[oi + 3] = aw * bw - ax * bx - ay * by - az * bz; }
/** Поворот на вектор (x, y, z): направление — ось, длина — угол в радианах. */
export function qvec(o, oi, x, y, z){ const l = Math.hypot(x, y, z), s = l > 1e-5 ? Math.sin(l / 2) / l : 0.5; o[oi] = x * s; o[oi + 1] = y * s; o[oi + 2] = z * s; o[oi + 3] = Math.cos(l / 2); }
export function qrot(q, i, x, y, z, o){ const a = q[i], b = q[i + 1], c = q[i + 2], w = q[i + 3], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); o[0] = x + w * tx + b * tz - c * ty; o[1] = y + w * ty + c * tx - a * tz; o[2] = z + w * tz + a * ty - b * tx; return o; }

// пружины: [кость, жёсткость, гашение, отставание от своего движения, качание от разгона тела, предел °]
const ARM = (k, c, d, g) => ['R', 'L'].flatMap(s => [['UpperArm_' + s, k, c, d, g, 28], ['ForeArm_' + s, k * 0.9, c * 0.8, d * 1.5, g * 1.3, 34], ['Hand_' + s, k * 1.1, c * 0.7, d * 2, g * 1.6, 45]]);
export const LIVE = {
  pawn: {look: 0.55, lean: 1.0, hit: 1.8, noise: 1.6, twitch: 0.7, s: [['Spine', 210, 20, 0.05, 0.004, 24], ['Chest', 190, 18, 0.10, 0.006, 24], ['Head', 170, 15, 0.22, 0.010, 32], ...ARM(150, 14, 0.18, 0.012)]},
  agnec: {look: 0.75, lean: 0.8, hit: 1.45, noise: 0.9, twitch: 0, s: [['Spine', 120, 17, 0.05, 0.003, 18], ['Chest', 105, 15, 0.10, 0.005, 18], ['Head', 85, 12, 0.24, 0.008, 28], ...ARM(62, 9.5, 0.20, 0.012)]},
  mage: {look: 0.65, lean: 0.8, hit: 1.4, noise: 1.0, twitch: 0.12, s: [['Spine', 110, 16, 0.05, 0.003, 18], ['Chest', 95, 14, 0.10, 0.005, 18], ['Head', 80, 11, 0.26, 0.008, 28], ...ARM(55, 8.5, 0.22, 0.013), ...['R', 'L'].flatMap(s => [['Fingers_' + s, 90, 8, 0.5, 0, 30], ['Index_' + s, 90, 8, 0.4, 0, 24]])]},
  archer: {look: 0.80, lean: 0, hit: 1.4, noise: 0.8, twitch: 0, s: [['Spine', 120, 15, 0.06, 0.004, 20], ['Chest', 110, 14, 0.10, 0.006, 20], ['Head', 100, 13, 0.22, 0.008, 28], ...ARM(75, 9.5, 0.16, 0.012), ...['R', 'L'].flatMap(s => [['Thigh_' + s, 60, 7.5, 0.16, 0.014, 26], ['Shin_' + s, 52, 6.5, 0.30, 0.018, 34], ['Foot_' + s, 70, 7, 0.4, 0.012, 30], ['WingFore_' + s, 130, 12, 0.14, 0.004, 18], ['WingHand_' + s, 95, 9, 0.24, 0.006, 26], ['Prim1_' + s, 80, 7, 0.35, 0.008, 30], ['Prim2_' + s, 74, 6.6, 0.40, 0.009, 32], ['Prim3_' + s, 68, 6.2, 0.45, 0.010, 34]])]},
  hive: {look: 0.35, lean: 0, hit: 0.9, noise: 1.2, twitch: 0.45, s: [['Spine', 100, 13, 0.06, 0.004, 18], ['Chest', 90, 12, 0.10, 0.006, 18], ['Head', 60, 8.5, 0.25, 0.010, 26], ...ARM(58, 8, 0.20, 0.014), ...['R', 'L'].flatMap(s => [['Thigh_' + s, 46, 6.5, 0.18, 0.016, 28], ['Shin_' + s, 42, 5.5, 0.32, 0.020, 38], ['Foot_' + s, 60, 6, 0.4, 0.012, 30], ['Fingers_' + s, 80, 7, 0.5, 0, 30]])]},
};

export class Life {
  constructor(S, cfg){
    this.S = S; this.c = cfg; this.list = cfg.s.filter(q => q[0] in S.idx).map(q => ({b: S.idx[q[0]], k: q[1], c: q[2], d: q[3], g: q[4], m: q[5] * D2R, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, was: new Float32Array(4), on: false}));
    this.of = new Int16Array(S.nb).fill(-1); this.list.forEach((s, i) => { this.of[s.b] = i; }); const I = n => S.idx[n] === undefined ? -1 : S.idx[n]; this.neck = I('Neck'); this.head = I('Head'); this.chest = I('Chest'); this.spine = I('Spine'); this.hips = I('Hips');
    this.seed = Math.random() * 90; this.t = Math.random() * 20; this.lk = [0, 0]; this.lkw = 0; this.acc = [0, 0, 0]; this.ln = [0, 0]; this.dt = 0; this.look = null; this.lookW = 1; this.shake = 0; this.Q = new Float32Array(S.nb * 4); this.fly = false; this.amp = 1;
  }
  reset(){ for (const s of this.list){ s.on = false; s.x = s.y = s.z = s.vx = s.vy = s.vz = 0; } }
  /** Удар: at — точка (модель), d — куда летела пуля (модель), deg — сила в градусах. */
  hit(at, d, deg){
    const L = this.list, P = this.P, q = deg * D2R * 17 * this.c.hit; if (!P) return; const ux = d[2], uz = -d[0];      // верх корпуса уходит по ходу пули: ось = вверх × d
    for (const s of L){
      const w = s.b === this.spine ? 0.45 : s.b === this.chest ? 0.65 : s.b === this.head ? 0.8 : 0; if (w){ s.vx += ux * q * w; s.vz += uz * q * w; }
      if (s.b === this.chest || s.b === this.spine){ const o = s.b * 3, rx = at[0] - P[o], rz = at[2] - P[o + 2]; s.vy += clamp((rz * d[0] - rx * d[2]) * 5, -1, 1) * q * 0.9; }      // попал в плечо — оно уходит назад
      const n = this.S.names[s.b]; if (n.startsWith('UpperArm') || n.startsWith('Thigh')){ const o = s.b * 3, l = Math.hypot(at[0] - P[o], at[1] - P[o + 1], at[2] - P[o + 2]); if (l < 0.55){ s.vx += ux * q * 1.4; s.vz += uz * q * 1.4; } else { s.vx -= ux * q * 0.35; s.vz -= uz * q * 0.35; } }
    }
  }
  /** Собрать позу: q — местные повороты костей, off — сдвиг таза, M — куда (3×4 на кость). */
  solve(q, off, M){
    const S = this.S, dt = this.dt, Q = this.Q, P = this.P || (this.P = new Float32Array(S.nb * 3)), t = this.t += dt, T = this._t || (this._t = new Float32Array(4)), V = this._v || (this._v = [0, 0, 0]), n = this.c.noise * this.amp, a = this.acc, sd = this.seed, live = dt > 0;
    // наклон всего тела от разгона и поворота
    const lx = clamp(a[2] * 0.017, -0.24, 0.30) * this.c.lean, lz = clamp(-a[0] * 0.022, -0.30, 0.30) * this.c.lean, kl = Math.min(1, dt * 9); this.ln[0] += (lx - this.ln[0]) * kl; this.ln[1] += (lz - this.ln[1]) * kl;
    if (live && this.c.twitch && Math.random() < dt * this.c.twitch){ const g = 5 + 7 * Math.random(), n0 = Math.floor(Math.random() * this.list.length); for (let e = 0; e < 3; e++){ const s = this.list[(n0 + e) % this.list.length]; s.vx += (Math.random() - 0.5) * g; s.vy += (Math.random() - 0.5) * g; s.vz += (Math.random() - 0.5) * g; } }      // судорога: дёрнулась голова или рука
    for (const i of S.order){
      const p = S.par[i], o = i * 4;
      if (p < 0){
        P[i * 3] = S.rest[i * 3] + off[0]; P[i * 3 + 1] = S.rest[i * 3 + 1] + off[1]; P[i * 3 + 2] = S.rest[i * 3 + 2] + off[2]; for (let j = 0; j < 4; j++) Q[o + j] = q[o + j];
        if (Math.abs(this.ln[0]) + Math.abs(this.ln[1]) > 0.002){ qvec(T, 0, this.ln[0], 0, this.ln[1]); qmul(Q, o, T, 0, Q, o); if (!this.fly){ qrot(T, 0, P[i * 3], P[i * 3 + 1], P[i * 3 + 2], V); P[i * 3] = V[0]; P[i * 3 + 1] = V[1]; P[i * 3 + 2] = V[2]; } }
      } else { qmul(Q, o, Q, p * 4, q, o); qrot(Q, p * 4, S.rest[i * 3], S.rest[i * 3 + 1], S.rest[i * 3 + 2], V); P[i * 3] = P[p * 3] + V[0]; P[i * 3 + 1] = P[p * 3 + 1] + V[1]; P[i * 3 + 2] = P[p * 3 + 2] + V[2]; }
      if (i === this.neck || i === this.head) this.aim(i, dt);
      const k = this.of[i]; if (k >= 0) this.spring(this.list[k], i, dt, a, t, n, sd + k * 3.7, live, T);
      const x = Q[o], y = Q[o + 1], z = Q[o + 2], w = Q[o + 3], m = i * 12, X = S.at[i * 3], Y = S.at[i * 3 + 1], Z = S.at[i * 3 + 2], xx = x * x, yy = y * y, zz = z * z;
      M[m] = 1 - 2 * (yy + zz); M[m + 1] = 2 * (x * y - z * w); M[m + 2] = 2 * (x * z + y * w); M[m + 4] = 2 * (x * y + z * w); M[m + 5] = 1 - 2 * (xx + zz); M[m + 6] = 2 * (y * z - x * w); M[m + 8] = 2 * (x * z - y * w); M[m + 9] = 2 * (y * z + x * w); M[m + 10] = 1 - 2 * (xx + yy);
      for (let r = 0; r < 3; r++) M[m + r * 4 + 3] = P[i * 3 + r] - M[m + r * 4] * X - M[m + r * 4 + 1] * Y - M[m + r * 4 + 2] * Z;
    }
  }
  // взгляд: шея берёт на себя 40 % поворота, голова — остальное
  aim(i, dt){
    const Q = this.Q, o = i * 4, V = this._v, L = this.look, w = L ? this.c.look * this.lookW : 0; this.lkw += (w - this.lkw) * Math.min(1, dt * 5); if (this.lkw < 0.01) return;
    if (i === this.neck){ if (L){ const h = this.head * 3, P = this.P, hx = P[h] || 0, hy = P[h + 1] || 1.6, hz = P[h + 2] || 0, dx = L[0] - hx, dy = L[1] - hy, dz = L[2] - hz; qrot(Q, o, 0, 0, 1, V); const cy = Math.atan2(V[0], V[2]), cp = Math.asin(clamp(V[1], -1, 1)); let y = Math.atan2(dx, dz) - cy; y = y > Math.PI ? y - 2 * Math.PI : y < -Math.PI ? y + 2 * Math.PI : y; const p = Math.atan2(dy, Math.hypot(dx, dz)) - cp, back = Math.abs(y) > 2.3 ? 0 : 1, k = Math.min(1, dt * 8); this.lk[0] += (clamp(y, -1.15, 1.15) * back - this.lk[0]) * k; this.lk[1] += (clamp(p, -0.7, 0.7) * back - this.lk[1]) * k; } }
    const f = (i === this.neck ? 0.4 : 0.6) * this.lkw, y = this.lk[0] * f, p = this.lk[1] * f, T = this._t, c = Math.cos(this.lk[0]), s = Math.sin(this.lk[0]); qvec(T, 0, -p * c, y, p * s); qmul(Q, o, T, 0, Q, o);
  }
  spring(s, i, dt, a, t, n, sd, live, T){
    const Q = this.Q, o = i * 4, W = s.was; if (!s.on){ s.on = true; for (let j = 0; j < 4; j++) W[j] = Q[o + j]; }
    if (live){
      // насколько клип сам повернул кость с прошлого кадра
      const ax = -W[0], ay = -W[1], az = -W[2], aw = W[3], bx = Q[o], by = Q[o + 1], bz = Q[o + 2], bw = Q[o + 3]; let x = bw * ax + bx * aw + by * az - bz * ay, y = bw * ay - bx * az + by * aw + bz * ax, z = bw * az + bx * ay - by * ax + bz * aw, w = bw * aw - bx * ax - by * ay - bz * az; if (w < 0){ x = -x; y = -y; z = -z; } const r = Math.min(1, 0.45 / (Math.hypot(x, y, z) * 2 + 1e-6)) * 2 * s.d; s.x -= x * r; s.y -= y * r; s.z -= z * r;
      // висит и качается: ось = вниз × (−разгон)
      if (s.g){ s.vx += a[2] * s.g * 60 * dt * -1; s.vz += a[0] * s.g * 60 * dt; } if (this.shake > 0){ const h = this.shake * 26 * dt * 60; s.vx += (Math.random() - 0.5) * h; s.vy += (Math.random() - 0.5) * h; s.vz += (Math.random() - 0.5) * h; }
      const N = dt > 0.022 ? 2 : 1, h = dt / N; for (let e = 0; e < N; e++){ s.vx += (-s.k * s.x - s.c * s.vx) * h; s.vy += (-s.k * s.y - s.c * s.vy) * h; s.vz += (-s.k * s.z - s.c * s.vz) * h; s.x += s.vx * h; s.y += s.vy * h; s.z += s.vz * h; } const l = Math.hypot(s.x, s.y, s.z); if (l > s.m){ const g = s.m / l; s.x *= g; s.y *= g; s.z *= g; s.vx *= 0.6; s.vy *= 0.6; s.vz *= 0.6; }
    }
    for (let j = 0; j < 4; j++) W[j] = Q[o + j];
    const e = n * D2R, x = s.x + e * (Math.sin(t * 1.7 + sd) + 0.5 * Math.sin(t * 3.9 + sd * 2.1)) * 0.55, y = s.y + e * Math.sin(t * 1.1 + sd * 1.7) * 0.7, z = s.z + e * Math.sin(t * 1.4 + sd * 3.3) * 0.5; if (Math.abs(x) + Math.abs(y) + Math.abs(z) > 1e-4){ qvec(T, 0, x, y, z); qmul(Q, o, T, 0, Q, o); }
  }
}
