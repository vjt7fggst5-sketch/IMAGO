// Бой: здоровье героя, попадания лучом по капсулам врагов, снаряды врагов, волна по полу, стена мага. Перенос Combat.cs из Unity.
import {K, setDynBox} from '../map/phys.js';
import {E, PAL, palOf} from './fx.js';

export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const len = a => Math.hypot(a[0], a[1], a[2]), norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], flat = a => Math.hypot(a[0], a[2]);
export const clamp = (x, a, b) => x < a ? a : x > b ? b : x, clamp01 = x => clamp(x, 0, 1), toward = (a, b, d) => a + clamp(b - a, -d, d), range = (a, b) => a + (b - a) * Math.random(), smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
const UP = [0, 1, 0];

// ---------------------------------------------------------------- геометрия попаданий
/** Луч (o, d) против капсулы a–b радиуса r: расстояние или −1. */
export function rayCapsule(o, d, a, b, r){
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], ox = o[0] - a[0], oy = o[1] - a[1], oz = o[2] - a[2];
  const bb = bx * bx + by * by + bz * bz, bd = bx * d[0] + by * d[1] + bz * d[2], bo = bx * ox + by * oy + bz * oz, od = ox * d[0] + oy * d[1] + oz * d[2], oo = ox * ox + oy * oy + oz * oz;
  const A = bb - bd * bd; let B = bb * od - bo * bd, C = bb * oo - bo * bo - r * r * bb;
  if (A > 1e-9){ const h = B * B - A * C; if (h < 0) return -1; const t = (-B - Math.sqrt(h)) / A, y = bo + t * bd; if (y > 0 && y < bb) return t; const e = y <= 0 ? [ox, oy, oz] : [o[0] - b[0], o[1] - b[1], o[2] - b[2]]; B = d[0] * e[0] + d[1] * e[1] + d[2] * e[2]; C = e[0] * e[0] + e[1] * e[1] + e[2] * e[2] - r * r; const g = B * B - C; return g > 0 ? -B - Math.sqrt(g) : -1; }
  let best = -1; for (const e of [[ox, oy, oz], [o[0] - b[0], o[1] - b[1], o[2] - b[2]]]){ const q = dot(d, e), g = q * q - (dot(e, e) - r * r); if (g > 0){ const t = -q - Math.sqrt(g); if (t >= 0 && (best < 0 || t < best)) best = t; } } return best;
}
export function segSegDist(p1, q1, p2, q2){
  const d1 = sub(q1, p1), d2 = sub(q2, p2), r = sub(p1, p2), a = dot(d1, d1), e = dot(d2, d2), f = dot(d2, r); let s, t;
  if (a <= 1e-9 && e <= 1e-9) return len(r);
  if (a <= 1e-9){ s = 0; t = clamp01(f / e); } else { const c = dot(d1, r); if (e <= 1e-9){ t = 0; s = clamp01(-c / a); } else { const b = dot(d1, d2), den = a * e - b * b; s = den !== 0 ? clamp01((b * f - c * e) / den) : 0; t = (b * s + f) / e; if (t < 0){ t = 0; s = clamp01(-c / a); } else if (t > 1){ t = 1; s = clamp01((b - c) / a); } } }
  return len(sub(add(p1, d1, s), add(p2, d2, t)));
}
/** Скорость, чтобы попасть в движущуюся цель. */
export function lead(from, target, vel, speed, k){ let t = len(sub(target, from)) / Math.max(1, speed); for (let i = 0; i < 3; i++) t = len(sub(add(target, vel, t * k), from)) / Math.max(1, speed); return norm(sub(add(target, vel, t * k), from)).map(x => x * speed); }
export function rotateToward(v, want, maxRad){ const l = len(v), a = norm(v), b = norm(want), c = clamp(dot(a, b), -1, 1), an = Math.acos(c); if (an <= maxRad || an < 1e-5) return b.map(x => x * l); const k = maxRad / an, s = Math.sin(an), p = Math.sin((1 - k) * an) / s, q = Math.sin(k * an) / s; return norm([a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q]).map(x => x * l); }

// ---------------------------------------------------------------- герой: здоровье
export const HARD_PART = 0.35, HARD_RECOVER = 15;
export function makeHero(G, S){
  const h = {S, max: 100, hp: 100, hard: 0, hardWait: 0, dead: false, deadT: 0, god: false, shake: 0, flash: 0, healFlash: 0, psyFlash: 0, hurtDir: null, hurtT: 0, eye: [0, 0, 0], fwd: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0], taken: 0,
    get feet(){ return S.p; }, get vel(){ return S.v; }, get alive(){ return !h.dead; },
    get chest(){ return [S.p[0], S.p[1] + (S.sliding ? 0.55 : 1.2), S.p[2]]; }, get height(){ return S.sliding ? 0.9 : 1.8; },
    /** Урон герою; knock — отбрасывание м/с от точки from. Рывок неуязвим. */
    damage(n, from, knock = 0){
      if (h.dead || n <= 0 || S.iframe > 0 || G.over) return false;
      if (!h.god){ h.hp -= n; h.taken += n; h.hard = Math.min(h.max - 1, h.hard + n * HARD_PART); h.hardWait = 1 + n / 20; }
      h.flash = Math.min(1, h.flash + 0.35 + n * 0.02); h.shake = Math.min(1, h.shake + n * 0.03); h.hurtDir = from ? sub(from, S.p) : null; h.hurtT = 1;
      G.sfx.play('hurt', null, 0.9, range(0.92, 1.08)); G.stat('hurt', n);
      if (knock > 0 && from){ let d = [S.p[0] - from[0], 0, S.p[2] - from[2]]; if (dot(d, d) < 0.01) d = [-h.fwd[0], 0, -h.fwd[2]]; d = norm(d); h.knock([d[0] * knock, knock * 0.45, d[2] * knock]); }
      if (h.hp <= 0){ h.hp = 0; h.dead = true; h.deadT = 0; G.sfx.play('death', null, 1, 1); G.onDeath(); }
      return true;
    },
    heal(n){ const cap = h.max - h.hard; if (h.dead || n <= 0 || h.hp >= cap) return false; h.hp = Math.min(cap, h.hp + n); h.healFlash = 1; return true; },
    restore(){ h.hp = h.max; h.hard = 0; h.hardWait = 0; h.dead = false; h.deadT = 0; },
    addShake(k){ h.shake = Math.min(1, h.shake + k); },
    knock(v){ S.v[0] += v[0]; S.v[1] += v[1]; S.v[2] += v[2]; S.slam = false; S.dashT = 0; S.tether = null; if (v[1] > 0.5){ S.grounded = false; S.coyote = 0; S.sliding = false; } },
    shove(x, z){ const p = [S.p[0] + x, S.p[1] + 0.9, S.p[2] + z]; if (!G.rays.check(p, 0.42)){ S.p[0] += x; S.p[2] += z; } },
    tick(dt){
      h.flash = Math.max(0, h.flash - dt * 2.2); h.healFlash = Math.max(0, h.healFlash - dt * 2.5); h.psyFlash = Math.max(0, h.psyFlash - dt * 1.6); h.shake = Math.max(0, h.shake - dt * 3); h.hurtT = Math.max(0, h.hurtT - dt * 1.4);
      if (h.hardWait > 0) h.hardWait -= dt; else h.hard = Math.max(0, h.hard - HARD_RECOVER * dt); if (h.dead) h.deadT += dt;
    }};
  return h;
}

// ---------------------------------------------------------------- попадания лучом
/** Все враги (и сбиваемые снаряды) на луче, по порядку: [{t, e, vol, p} | {t, shot, p}]; world — попадание в карту или null. */
export function castEnemies(G, o, d, maxT, r = 0){
  const out = [];
  for (const e of G.enemies){
    if (e.dead || e.gone) continue; const c = e.center, bx = c[0] - o[0], by = c[1] - o[1], bz = c[2] - o[2], t = bx * d[0] + by * d[1] + bz * d[2], R = e.bound + r; if (t < -R || t > maxT + R) continue;
    const q = Math.max(0, t), x = bx - d[0] * q, y = by - d[1] * q, z = bz - d[2] * q; if (x * x + y * y + z * z > R * R) continue;
    let best = null, bk = 1e9; for (const v of e.vols){ const a = e.world(v.a), b = v.b ? e.world(v.b) : a, k = v.b ? rayCapsule(o, d, a, b, v.r * e.scale + r) : raySphere(o, d, a, v.r * e.scale + r); if (k < 0 || k > maxT) continue; const q = v.weak ? k - 0.75 * e.scale : k; if (q < bk){ bk = q; best = {t: k, e, vol: v, p: add(o, d, k)}; } }      // голова важнее: задел её — значит, в голову
    if (best) out.push(best);
  }
  for (const s of G.shots) if (s.shootHp > 0 && !s.dead){ const k = raySphere(o, d, s.p, s.hitR + r); if (k >= 0 && k <= maxT) out.push({t: k, shot: s, p: add(o, d, k)}); }
  return out.sort((a, b) => a.t - b.t);
}
export function raySphere(o, d, c, r){ const x = o[0] - c[0], y = o[1] - c[1], z = o[2] - c[2], b = x * d[0] + y * d[1] + z * d[2], q = x * x + y * y + z * z - r * r; if (q <= 0) return 0; const h = b * b - q; return h < 0 || b > 0 ? -1 : -b - Math.sqrt(h); }
/** Выстрел-луч: первое, во что попал. {t, p, n, e?, vol?, shot?, wall?, world} */
export function hitscan(G, o, d, maxT, r = 0){
  const w = G.rays.ray(o, d, maxT), W = w ? {t: w.t, p: w.p.slice(), n: w.n.slice(), world: true, wall: w.idx >= G.rays.W.n ? G.wallAt(w.idx - G.rays.W.n) : null} : null;
  const L = castEnemies(G, o, d, W ? W.t : maxT, r); return L.length ? L[0] : W;
}
/** Нанести урон тому, что вернул hitscan. */
export function strike(G, h, amount, d, kind = 'bullet', precise = false, by = ''){
  if (G.city && h.t > 0.5) G.city.pass(h.p, d, h.t, amount); const H = {amount, point: h.p, dir: d, kind, precise, vol: h.vol, by}; if (h.e) h.e.hit(H, h.vol ? h.vol.mult : 1, !!(h.vol && h.vol.weak)); else if (h.shot) h.shot.hit(H); else if (h.wall) h.wall.hit(H); else { if (h.world && G.city) G.city.hit(h.p, h.n || [0, 1, 0], amount, kind, d); return false; } return true;
}
/** Взрыв: урон всем в радиусе (к краю слабеет до edge). Возвращает, скольких задел. */
export function blast(G, p, R, dmg, o = {}){
  let n = 0; for (const e of G.enemies.slice()){ if (e.dead || e.gone || e === o.skip) continue; const c = e.center, v = sub(c, p), l = Math.max(0, len(v) - e.radius); if (l > R || (o.los !== false && !G.rays.clear(add(p, UP, 0.15), c))) continue; const d = norm(v); n++;
    e.hit({amount: dmg * (1 - (1 - (o.edge ?? 0.4)) * l / R), point: add(c, d, -e.radius), dir: d, kind: o.kind || 'blast', from: p, by: o.by || ''}, 1, e === o.weak); }
  if (G.city) G.city.blast(p, R, dmg); if (G.cars) G.cars.blast(p, R, dmg); if (G.shells) G.shells.push(p, R * 1.3, 5 + Math.min(5, dmg / 40)); if (G.limb) G.limb.push(p, R * 1.2, 4 + Math.min(6, dmg / 35));
  for (const w of G.walls.slice()) if (len(sub(w.p, p)) < R + 2) w.hit({amount: dmg, point: w.p, dir: UP, kind: 'blast'});
  for (const s of G.shots) if (s.shootHp > 0 && len(sub(s.p, p)) < R) s.hit({amount: 999});
  return n;
}

// ---------------------------------------------------------------- снаряды врагов
export class Shot {
  constructor(G, o){ Object.assign(this, {G, p: [0, 0, 0], v: [0, 0, 0], g: 0, r: 0.3, dmg: 15, knock: 4, life: 5, homing: 0, homingT: 0, splash: 0, shootHp: 0, hitR: 0.4, pal: PAL.ember, t: 0, dead: false, spin: null, shards: false, kind: ''}, o); G.shots.push(this);
    if (this.src){ const d = sub(this.p, this.src), l = len(d), w = l > 1e-3 ? G.rays.ray(this.src, d.map(x => x / l), l + 0.05) : null; if (w) this.p = add(this.src, d, Math.max(0, w.t - 0.15) / l); } }      // рука торчит за стеной — снаряд рождается по эту сторону
  hit(H){ if (this.shootHp <= 0 || this.dead) return; this.shootHp -= H.amount; this.G.sfx.play('tick', this.p, 0.6, 1.4); if (this.shootHp <= 0){ this.G.stat('shotdown'); this.explode(this.p, UP, false); } }
  tick(dt){
    const G = this.G, h = G.hero, v = this.v; this.t += dt;
    if (this.homing > 0 && this.t < this.homingT && h.alive) this.v = rotateToward(v, sub(h.chest, this.p), this.homing * Math.PI / 180 * dt);
    this.v[1] -= this.g * dt; const p0 = this.p, p1 = add(p0, this.v, dt), d = sub(p1, p0), l = len(d);
    if (h.alive){ const f = h.feet, a = add(f, UP, 0.4), b = add(f, UP, Math.max(0.45, h.height - 0.3)); if (segSegDist(p0, p1, a, b) < this.r + 0.45 && G.rays.clear(p0, [f[0], Math.min(b[1], Math.max(a[1], p0[1])), f[2]]) && h.damage(this.dmg, add(p0, norm(this.v), -2), this.knock)){ this.explode(p1, norm(this.v).map(x => -x), true); return; } }
    if (l > 1e-4){ const u = d.map(x => x / l), f = G.rays.ray(p0, u, l, this.r * 0.6), F = f ? {t: f.t, p: f.p.slice(), n: f.n.slice()} : null, z = G.rays.ray(p0, u, l), w = z && (!F || z.t < F.t) ? z : F; if (w){ const n = w.n.slice(), q = add(w.p, n, 0.1); this.explode(q, n, false); return; } }      // толстый луч не видит стену, в которой начался, — поэтому ещё и тонкий
    if (G.city && l > 1e-4) G.city.through(p0, d.map(x => x / l), l);
    this.p = p1; if (this.t > this.life || p1[1] < -60) this.explode(p1, UP, false);
  }
  explode(at, n, hero){
    if (this.dead) return; this.dead = true; const G = this.G, h = G.hero, p = at.slice(), sd = Math.random() * 90, C = this.pal; if (G.city && !hero) G.city.blast(p, this.splash > 0 ? this.splash * 0.8 : 0.7, this.dmg);
    if (this.splash > 0){
      if (!hero && len(sub(h.chest, p)) < this.splash + 0.5 && G.rays.clear(add(p, n, 0.3), h.chest)) h.damage(this.dmg * 0.6, p, this.knock); const R = this.splash;
      const own = hero || len(sub(h.eye, p)) < 2.6, q = hero ? h.feet.slice() : p;      // камень в самого героя: удар у ног, экран не закрывает
      G.fx.play(1.3, (b, t) => E.slam(b, q, t, R, 0.28, sd, C, 0.8, own)); if (!own) G.gore.puff(p, 0.8, R * 2.2, [0.35, 0.3, 0.28], 0.6, 0.9, [0, 0.8, 0]); else { const m = norm(n); G.fx.play(0.5, (b, t) => E.sparks(b, add(p, m, 0.4), m, t, 0.5, sd, 16, 7, C)); } G.sfx.play('rockhit', p, 1, range(0.9, 1.1));
    } else { const m = norm(n); if (hero) G.fx.play(0.5, (b, t) => E.sparks(b, add(p, m, 0.4), m, t, 0.5, sd, 14, 6, C)); else G.fx.play(0.6, (b, t) => E.arrowHit(b, p, m, t, sd, C)); G.sfx.play('zaphit', p, 0.55, range(0.9, 1.2)); }
    if (this.shards) for (let i = 0; i < 7; i++) G.gore.gib(p, [n[0] * 3 + range(-3, 3), n[1] * 3 + range(1, 5), n[2] * 3 + range(-3, 3)], range(0.12, 0.3), 1);
  }
}

// ---------------------------------------------------------------- волна по полу
export class Shockwave {
  constructor(G, p, speed, max, dmg, knock = 9, pal = PAL.ember){ this.G = G; this.p = p.slice(); this.speed = speed; this.max = max; this.dmg = dmg; this.knock = knock; this.r = 0.6; this.done = false; this.dead = false; G.waves2.push(this);
    const life = max / speed, sd = Math.random() * 90, size = clamp(max / 14, 0.8, 1.7), q = this.p; G.fx.play(life + 0.9, (b, t) => E.slam(b, q, t, max, life, sd, pal, size)); G.sfx.play('groundslam', p, 1, range(0.94, 1.05)); const d = len(sub(G.hero.feet, p)); if (d < 25) G.hero.addShake(0.45 * (1 - d / 25)); }
  tick(dt){ const h = this.G.hero, r0 = this.r; this.r += this.speed * dt; if (!this.done && h.alive){ const d = sub(h.feet, this.p), l = flat(d); if (l >= r0 - 0.7 && l <= this.r + 0.3 && d[1] > -0.8 && d[1] < 0.8) this.done = h.damage(this.dmg, this.p, this.knock) || this.done; } if (this.r >= this.max) this.dead = true; }
}

// ---------------------------------------------------------------- стена мага
export const WALL = {W: 4.4, H: 3.0, D: 0.6, RISE: 0.45, HOLD: 6, SINK: 0.7, HP: 160};
export class MageWall {
  constructor(G, p, dir){ this.G = G; this.base = p.slice(); this.dir = norm([dir[0], 0, dir[2]]); this.yaw = Math.atan2(this.dir[0], this.dir[2]); this.t = 0; this.hp = WALL.HP; this.up = 0; this.shake = 0; this.slot = -1; for (let i = 0; i < 16; i++) if (!G.walls.some(w => w.slot === i)){ this.slot = i; break; }
    this.p = add(p, UP, WALL.H / 2); G.walls.push(this); const q = this.base; G.fx.play(1.4, (b, t) => E.slam(b, q, t, 2.6, 0.5, 5, PAL.storm, 0.8)); G.sfx.play('wallrise', p, 1, 1); }
  hit(H){ if (this.dead) return; this.hp -= H.amount; this.shake = 0.12; this.G.fx.sparks(H.point, H.dir.map(x => -x), [0.95, 0.92, 0.88], 3, 4); this.G.gore.puff(H.point, 0.15, 0.7, [0.62, 0.58, 0.54], 0.5, 0.4); this.G.sfx.play('rocktick', H.point, 0.5, range(0.85, 1.15)); if (this.hp <= 0) this.shatter(); }
  shatter(){ setDynBox(this.G.rays.W, this.slot, null); const G = this.G, r = [this.dir[2], 0, -this.dir[0]]; for (let i = 0; i < 28; i++) G.gore.gib(add(add(this.base, r, range(-0.45, 0.45) * WALL.W), UP, range(0.2, WALL.H * this.up)), [this.dir[0] * range(-3, 3) + range(-3, 3), range(1, 5), this.dir[2] * range(-3, 3) + range(-3, 3)], range(0.2, 0.55), 1, 1); G.gore.puff(this.p, 1, 4, [0.6, 0.56, 0.52], 0.7, 1, [0, 0.5, 0]); G.sfx.play('shatter', this.p, 1, 0.85); this.kill(); }
  kill(){ this.dead = true; setDynBox(this.G.rays.W, this.slot, null); }
  tick(dt){ const T = WALL; this.t += dt; this.shake = Math.max(0, this.shake - dt); this.up = this.t < T.RISE ? smooth(this.t / T.RISE) : this.t < T.RISE + T.HOLD ? 1 : 1 - smooth((this.t - T.RISE - T.HOLD) / T.SINK); if (this.t >= T.RISE + T.HOLD + T.SINK){ this.kill(); return; }
    if (this.up > 0.3) setDynBox(this.G.rays.W, this.slot, [this.base[0], this.base[1] + T.H * (this.up - 0.5), this.base[2]], [this.dir[2], 0, -this.dir[0]], UP, this.dir, [T.W / 2, T.H / 2, T.D / 2]); else setDynBox(this.G.rays.W, this.slot, null); }
  blocks(x, z, r){ if (this.up < 0.4) return false; const dx = x - this.base[0], dz = z - this.base[2]; return Math.abs(dx * this.dir[2] - dz * this.dir[0]) < WALL.W / 2 + r && Math.abs(dx * this.dir[0] + dz * this.dir[2]) < WALL.D / 2 + r; }
}
