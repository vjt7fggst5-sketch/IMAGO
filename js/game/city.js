// Город отвечает на бой: окна лопаются, лампы и вывески гаснут, бочки взрываются. Здесь только правила; рисуют js/map/windows.js и js/map/map.js.
// panes — створки (js/map/panes.js), clear — прозрачные стёкла, сквозь которые видно и можно пролететь (js/map/clear.js), lights — приборы [{k, lo, hi, c, q}], spots — бочки [[x, y, z, поворот°]]. Координаты игровые.
import {setDynBox} from '../map/phys.js';
import {E, PAL} from './fx.js';
import {add, sub, dot, len, norm, blast, clamp01, range} from './combat.js';
const UP = [0, 1, 0], CELL = 6, rnd = Math.random;
export const BARREL = {hp: 30, r: 0.36, h: 1.02, R: 4.8, d: 105, hero: 24, slot: 16, max: 48};
const grid = () => { const m = new Map(), k = (x, y, z) => (Math.floor(x / CELL) + 512) * 1048576 + (Math.floor(y / CELL) + 512) * 1024 + Math.floor(z / CELL) + 512; return {
  put(lo, hi, q){ for (let x = Math.floor(lo[0] / CELL); x <= Math.floor(hi[0] / CELL); x++) for (let y = Math.floor(lo[1] / CELL); y <= Math.floor(hi[1] / CELL); y++) for (let z = Math.floor(lo[2] / CELL); z <= Math.floor(hi[2] / CELL); z++){ const i = k(x * CELL, y * CELL, z * CELL); let a = m.get(i); if (!a) m.set(i, a = []); a.push(q); } },
  near(p, r){ const out = new Set(); for (let x = Math.floor((p[0] - r) / CELL); x <= Math.floor((p[0] + r) / CELL); x++) for (let y = Math.floor((p[1] - r) / CELL); y <= Math.floor((p[1] + r) / CELL); y++) for (let z = Math.floor((p[2] - r) / CELL); z <= Math.floor((p[2] + r) / CELL); z++){ const a = m.get(k(x * CELL, y * CELL, z * CELL)); if (a) for (const q of a) out.add(q); } return out; },
  // ящики, через клетки которых проходит отрезок o + d·L
  along(o, d, L){ const out = new Set(); let last = -1; for (let t = 0; ; t += CELL / 3){ const u = Math.min(t, L), i = k(o[0] + d[0] * u, o[1] + d[1] * u, o[2] + d[2] * u); if (i !== last){ last = i; const a = m.get(i); if (a) for (const q of a) out.add(q); } if (u >= L) return out; } }}; };
const slab = (o, d, lo, hi, L, pad) => { let a = 0, b = L; for (let k = 0; k < 3; k++){ if (Math.abs(d[k]) < 1e-6){ if (o[k] < lo[k] - pad || o[k] > hi[k] + pad) return -1; continue; } const x = (lo[k] - pad - o[k]) / d[k], y = (hi[k] + pad - o[k]) / d[k]; a = Math.max(a, Math.min(x, y)); b = Math.min(b, Math.max(x, y)); } return a <= b ? a : -1; };

export function makeCity(G, {panes = [], clear = [], lights = [], spots = []} = {}, view = {}){
  const gp = grid(), gc = grid(), gl = grid(), act = [], later = [], used = new Set(), dead = new Set(); let zap = 3;
  for (const p of panes) if (p){ const a = p.u.map((x, i) => Math.abs(x) * p.w / 2 + Math.abs(p.v[i]) * p.h / 2 + 0.3); gp.put(p.c.map((x, i) => x - a[i]), p.c.map((x, i) => x + a[i]), p); }
  for (const p of clear){ p.o = p.c.map((x, i) => x - p.u[i] * p.w / 2 - p.v[i] * p.h / 2); p.home = p.b; gc.put([0, 1, 2].map(i => Math.min(...p.q.map(c => c[i])) - 0.3), [0, 1, 2].map(i => Math.max(...p.q.map(c => c[i])) + 0.3), p); }
  lights.forEach((l, i) => { l.i = i; l.hp = l.k ? 34 : 9; l.on = 1; l.mid = l.lo.map((x, k) => (x + l.hi[k]) / 2); gl.put(l.lo.map(x => x - 0.3), l.hi.map(x => x + 0.3), l); });
  const barrels = spots.slice(0, BARREL.max).map((s, i) => ({i, slot: BARREL.slot + i, p: [s[0], s[1], s[2]], yaw: (s[3] || 0) * Math.PI / 180, hp: BARREL.hp, live: false, fuse: 0, jet: 0, dead: false, t: 0}));
  const pane = (id, k, v) => view.pane && view.pane(id, k, v), show = (p, k, v) => p.clear ? view.glass && view.glass(p.id, k, v) : pane(p.id, k, v), lamp = (l, v) => view.lamp && view.lamp(l.i, v), big = !G.coarse;

  // ---------------------------------------------------------------- окна
  function smash(p, at, d, force = 1){
    if (p.b) return; p.b = 1; used.add(p); const q = sub(at, p.o), x = clamp01(dot(q, p.u) / p.w), y = clamp01(dot(q, p.v) / p.h), hit = add(add(p.o, p.u, x * p.w), p.v, y * p.h); show(p, 1, x); show(p, 2, y); act.push({p, t: 0}); const area = p.w * p.h, cam = len(sub(hit, G.hero.eye));
    G.sfx.play('window', hit, Math.min(1.1, 0.55 + area * 0.16) * (cam > 60 ? 0.6 : 1), range(0.92, 1.12) * (area > 4 ? 0.9 : 1), 0.05);
    if (cam < 90 && view.shard){ const n = Math.round(Math.min(big ? 46 : 18, 8 + area * (big ? 9 : 4)) * (cam > 40 ? 0.5 : 1)), out = dot(d, p.n) > 0 ? 1 : -0.35; let floor = null;
      for (let i = 0; i < n; i++){ const a = rnd(), b = rnd(), s = add(add(p.o, p.u, a * p.w), p.v, b * p.h), r = sub(s, hit), l = len(r) || 1, k = force * (2.6 / (0.5 + l)); const v = add(add(add(r.map(e => e / l * k * 0.6), p.n, (out < 0 && i % 3 ? 1.1 : 1.6 * out) * (0.5 + rnd()) * (0.6 + k * 0.5)), d, i % 3 === 0 ? 2.2 * force : 0.3), UP, range(-0.4, 1.0)); const e = view.shard(add(s, p.n, 0.05), v, p.kind === 1 ? range(0.035, 0.085) * (i % 5 ? 1 : 1.8) : range(0.07, 0.20) * (i % 4 ? 1 : 2.1)); if (e && (!floor || e.t < floor.t)) floor = e; }
      if (floor) later.push({t: floor.t + 0.03, f: () => G.sfx.play('windowfall', floor.p, 0.5 + 0.1 * area, range(0.9, 1.15), 0.06)}); }
    if (!p.clear && (p.st === 1 || p.st === 2)) if (rnd() < 0.6 * force) for (const o of panes) if (o && o.cell === p.cell && o.lamp){ o.lamp = 0; used.add(o); pane(o.id, 3, 0.5); later.push({t: range(0.25, 0.8), f: () => pane(o.id, 3, 0)}); }
  }
  // точка на стекле? d — на сколько метров от плоскости
  const onPane = (p, at, gap, pad = 0.06) => { const q = sub(at, p.o), d = dot(q, p.n), x = dot(q, p.u), y = dot(q, p.v); return Math.abs(d) < gap && x > -pad && x < p.w + pad && y > -pad && y < p.h + pad; };
  // прозрачное стекло: точка (в его плоскости) внутри рамы? стекло бывает косым четырёхугольником
  const inPane = (p, x, y, pad) => { let s = 0; for (let i = 0; i < 4; i++){ const a = p.e[i], b = p.e[(i + 1) % 4], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1, k = (ex * (y - a[1]) - ey * (x - a[0])) / l; if (!s) s = p.turn || (p.turn = Math.sign((p.e[1][0] - p.e[0][0]) * (p.e[2][1] - p.e[0][1]) - (p.e[1][1] - p.e[0][1]) * (p.e[2][0] - p.e[0][0])) || 1); if (k * s < -pad) return false; } return true; };
  /** Отрезок o + d·L пробивает прозрачные стёкла: бьются все, что на пути. */
  function through(o, d, L, force = 1, pad = 0.04){ for (const p of gc.along(o, d, L)) if (!p.b){ const k = dot(d, p.n); if (Math.abs(k) < 1e-5) continue; const t = dot(sub(p.c, o), p.n) / k; if (t < 0 || t > L) continue; const q = add(o, d, t), r = sub(q, p.c); if (inPane(p, dot(r, p.u), dot(r, p.v), pad)) smash(p, q, d, force); } }
  // тело проходит сквозь раму: шар радиусом r вокруг c, скорость v
  function body(c, r, v){ for (const p of gc.near(c, r + 0.2)) if (!p.b && p.kind === 0){ const q = sub(c, p.c), k = dot(q, p.n); if (Math.abs(k) < r && inPane(p, dot(q, p.u), dot(q, p.v), 0.1)) smash(p, add(c, p.n, -k), len(v) > 0.5 ? norm(v) : p.n, 0.6 + Math.min(1, len(v) * 0.06)); } }
  let was = null, turn = 0;
  // ---------------------------------------------------------------- лампы и вывески
  function out(l, at){
    if (!l.on) return; l.on = 0; dead.add(l); lamp(l, 0.5); later.push({t: range(0.18, 0.55), f: () => lamp(l, 0)}); const p = at || l.mid, C = [l.c.map(x => Math.min(1, x * 0.6 + 0.45)), l.c]; G.sfx.play('lampbreak', p, l.k ? 1 : 0.75, range(0.9, 1.15), 0.05); G.fx.sparks(p, [0, -0.3, 0], C, big ? 16 : 8, 7); G.fx.sparks(p, UP, PAL.ember, big ? 10 : 5, 5); G.gore.puff(p, 0.12, 0.8, [0.34, 0.33, 0.35], 0.4, 1.1, [0, 0.8, 0]);
    for (const o of gl.near(l.mid, 1)) if (o !== l && o.on && o.k === l.k && o.k && Math.hypot(...sub(o.mid, l.mid)) < 0.6) { o.on = 0; dead.add(o); lamp(o, 0.5); later.push({t: 0.4, f: () => lamp(o, 0)}); }
  }
  let shot = 0; const knock = (l, p, n, dmg) => { l.at = shot; l.hp -= dmg; if (l.hp <= 0) out(l, p); else { lamp(l, 0.5); later.push({t: 0.15, f: () => { if (l.on) lamp(l, 1); }}); G.fx.sparks(p, n, PAL.ember, 4, 5); } };
  const near = (l, p, r) => { let s = 0; for (let k = 0; k < 3; k++){ const d = Math.max(l.lo[k] - p[k], 0, p[k] - l.hi[k]); s += d * d; } return s < r * r; };
  // ---------------------------------------------------------------- бочки
  function stand(b){ b.live = true; b.dead = false; b.hp = BARREL.hp; b.fuse = 0; b.jet = 0; b.t = 0; setDynBox(G.rays.W, b.slot, [b.p[0], b.p[1] + BARREL.h / 2, b.p[2]], [Math.cos(b.yaw), 0, -Math.sin(b.yaw)], UP, [Math.sin(b.yaw), 0, Math.cos(b.yaw)], [BARREL.r * 0.86, BARREL.h / 2, BARREL.r * 0.86]); }
  function gone(b){ b.live = false; b.dead = true; setDynBox(G.rays.W, b.slot, null); }
  function boom(b){
    if (!b.live) return; gone(b); const c = add(b.p, UP, 0.55), s = rnd() * 90, C = PAL.ember, h = G.hero; G.fx.play(E.BOOM_T, (B, t) => E.boom(B, c, t, 4.2, C, s, b.p[1])); G.sfx.play('blastbig', c, 0.95, range(1.05, 1.2)); G.gore.mark([b.p[0], b.p[1], b.p[2]], UP, 3.4, 1); for (let i = 0; i < 4; i++) G.gore.puff(add(c, [range(-0.8, 0.8), range(0, 0.8), range(-0.8, 0.8)]), 1.1, 3.6, [0.16, 0.14, 0.13], 0.55, range(1.2, 2.2), [range(-1, 1), range(1.4, 3), range(-1, 1)]);
    blast(G, c, BARREL.R, BARREL.d, {edge: 0.35}); const v = sub(add(h.feet, UP, 0.9), c), l = len(v); if (h.alive && l < BARREL.R && G.rays.clear(c, h.eye)){ const k = 1 - 0.75 * l / BARREL.R, u = norm(v); h.damage(BARREL.hero * k, c, 0); h.knock([u[0] * 9 * k, 5 * k + 2, u[2] * 9 * k]); } h.addShake(0.8 / (1 + l * 0.09));
    const q = G.shells.eject('hull', c, [range(-2.2, 2.2), range(8, 11), range(-2.2, 2.2)], [range(-0.3, 0.3), 1, range(-0.3, 0.3)]); if (q) q.t = Math.max(0, q.t);
  }
  function light(b, t){ if (!b.live) return; if (b.fuse > 0) b.fuse = Math.min(b.fuse, t); else { b.fuse = t; b.t = 0; if (t > 0.35) G.sfx.play('vent', b.p, 0.8, 1.35); } }
  for (const b of barrels) b.hit = H => { if (!b.live) return; b.hp -= H.amount; G.sfx.play('barrelhit', b.p, 0.8, range(0.92, 1.12)); if (H.point) b.hole = H.point.slice(); if (H.amount >= 26 || H.kind === 'blast' || b.hp <= -20) light(b, 0.05); else if (b.hp <= 0) light(b, 0.75); else if (H.point) G.fx.sparks(H.point, norm(sub(H.point, add(b.p, UP, 0.5))), PAL.ember, 5, 5); };

  const S = {barrels, panes, lights,
    /** Пуля пролетела последние L метров до точки end по направлению d: лампы, что были на пути. Плафон её не останавливает. */
    pass(end, d, L, dmg = 10){ shot++; if (!(L > 0)) return; const o = add(end, d, -L); through(o, d, L + 0.25, dmg > 40 ? 1.2 : 0.8); for (const l of gl.along(o, d, L)) if (l.on){ const t = slab(o, d, l.lo, l.hi, L, 0.035); if (t >= 0) knock(l, add(o, d, t), d.map(x => -x), dmg); } },
    /** Снаряд врага пролетел отрезок: стёкла на пути бьются. */
    through,
    /** Пуля, дробь, диск попали в стену. */
    hit(p, n, dmg = 10, kind = 'bullet', d = null){
      const dir = d || n.map(x => -x); for (const q of gp.near(p, 0.4)) if (!q.b && onPane(q, p, 0.62) && dot(q.n, n) > 0.6){ smash(q, p, dir, kind === 'heavy' ? 1.3 : 0.8); break; }
      for (const q of gc.near(p, 0.4)) if (!q.b){ const r = sub(p, q.c); if (Math.abs(dot(r, q.n)) < (q.kind ? 0.34 : 0.12) && inPane(q, dot(r, q.u), dot(r, q.v), 0.05)) smash(q, p, dir, 0.8); }
      for (const l of gl.near(p, 0.3)) if (l.on && l.at !== shot && near(l, p, l.k ? 0.16 : 0.14)) knock(l, p, n, dmg);
    },
    /** Взрыв рядом: волна идёт от середины, окна лопаются одно за другим. */
    blast(p, R, dmg = 50){
      const W = []; for (const q of gp.near(p, R * 1.35)) if (!q.b && q.st < 6){ const x = Math.max(0, Math.min(q.w, dot(sub(p, q.o), q.u))), y = Math.max(0, Math.min(q.h, dot(sub(p, q.o), q.v))), at = add(add(q.o, q.u, x), q.v, y), l = len(sub(at, p)); if (l < R * 1.35 && dot(sub(p, q.o), q.n) > -0.5) W.push([l, q, at]); }
      for (const q of gc.near(p, R * 1.35)) if (!q.b){ const r = sub(p, q.c), x = Math.max(-q.w / 2, Math.min(q.w / 2, dot(r, q.u))), y = Math.max(-q.h / 2, Math.min(q.h / 2, dot(r, q.v))), at = add(add(q.c, q.u, x), q.v, y), l = len(sub(at, p)); if (l < R * 1.35) W.push([l, q, at]); }
      W.sort((a, b) => a[0] - b[0]); W.slice(0, big ? 16 : 9).forEach(([l, q, at]) => later.push({t: l / 55, f: () => smash(q, at, norm(add(sub(at, p), q.n, -0.2)), clamp01(1.25 - 0.7 * l / R) + 0.2)}));
      if (dmg > 15) for (const l of gl.near(p, R)) if (l.on && near(l, p, R * 0.95)) later.push({t: len(sub(l.mid, p)) / 55, f: () => out(l, null)});
      for (const b of barrels) if (b.live){ const l = len(sub(add(b.p, UP, 0.5), p)); if (l < R * 0.95 + 0.4 && (l < 1.2 || dmg > 15)) light(b, l < 1 ? 0.05 : range(0.12, 0.32)); }
    },
    find(slot){ return slot >= BARREL.slot ? barrels[slot - BARREL.slot] || null : null; },
    /** Новый бой: всё цело. */
    reset(){ act.length = later.length = 0; for (const p of used){ p.b = 0; show(p, 0, 0); if (!p.clear){ p.lamp = 1; pane(p.id, 3, 1); } } used.clear(); was = null; for (const l of dead) { l.on = 1; lamp(l, 1); } dead.clear(); for (const l of lights) l.hp = l.k ? 34 : 9; for (const b of barrels) stand(b); if (view.clear) view.clear(); },
    /** Между группами врагов: бочки встают на место там, где герой не видит. */
    refill(){ const h = G.hero; for (const b of barrels) if (!b.live){ const v = sub(b.p, h.eye), l = len(v); if (l > 28 && (dot(v, h.fwd) < 0 || !G.rays.clear(h.eye, add(b.p, UP, 0.8)))) stand(b); } },
    off(){ for (const b of barrels) if (b.live) gone(b); },
    tick(dt){
      const h = G.hero; if (h.alive && clear.length){ const c = add(h.feet, UP, h.height * 0.5), v = h.vel; if (was){ const d = sub(c, was), l = len(d); if (l > 1e-3 && l < 6) through(was, norm(d), l, 1.1, 0.25); } body(c, 0.5, v); was = c; } else was = null;
      if (clear.length && G.enemies.length){ turn = (turn + 1) % 3; G.enemies.forEach((e, i) => { if (i % 3 === turn && !e.dead && !e.rising && e.center) body(e.center, Math.min(1.1, e.radius * 0.7), e.v || [0, 0, 0]); }); }
      for (let i = act.length - 1; i >= 0; i--){ const a = act[i]; a.t += dt; const k = clamp01(a.t / 0.085); show(a.p, 0, (0.35 + 0.65 * k) * (a.p.n[1] > 0.6 ? 0.24 : 1)); if (k >= 1) act.splice(i, 1); }
      for (let i = later.length - 1; i >= 0; i--) if ((later[i].t -= dt) <= 0){ const q = later.splice(i, 1)[0]; q.f(); }
      for (const b of barrels) if (b.live && b.fuse > 0){ b.fuse -= dt; b.t += dt; b.jet -= dt; if (b.jet <= 0){ b.jet = 0.045; const o = b.hole || add(b.p, UP, 0.7), n = norm(add(sub(o, add(b.p, UP, 0.5)), UP, 0.3)); G.fx.sparks(o, n, PAL.ember, 5, 9); G.gore.puff(add(o, n, 0.1), 0.10, 0.55, [0.9, 0.42, 0.14], 0.55, 0.25, n.map(x => x * 4)); } if (b.fuse <= 0) boom(b); }
      // перебитый неон изредка искрит
      if (dead.size && (zap -= dt) <= 0){ zap = range(1.4, 4.5); const L = [...dead].filter(l => len(sub(l.mid, G.hero.eye)) < 26); if (L.length){ const l = L[Math.floor(rnd() * L.length)], p = l.lo.map((x, k) => x + (l.hi[k] - x) * rnd()); G.fx.sparks(p, [0, -0.6, 0], [[1, 0.95, 0.85], [0.6, 0.8, 1]], 9, 5); G.sfx.play('spark', p, 0.28, range(1.2, 1.6)); } }
    },
  };
  return S;
}
