// Город отвечает на бой: стёкла трескаются и сыплются по кускам (shatter.js), лампы и вывески гаснут, бочки взрываются. Здесь только правила; рисуют js/map/windows.js и js/map/map.js.
// panes — створки (js/map/panes.js), clear — прозрачные стёкла, сквозь которые видно и можно пролететь (js/map/clear.js), lights — приборы [{k, lo, hi, c, q}], tvs — телевизоры (js/map/tv.js), spots — бочки [[x, y, z, поворот°]]. Координаты игровые.
import {setDynBox} from '../map/phys.js';
import {Break, fromSet, makeSets, typeOf, TYPE} from './shatter.js';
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

export function makeCity(G, {panes = [], clear = [], lights = [], tvs = [], spots = [], pats = null} = {}, view = {}){
  const gp = grid(), gc = grid(), gl = grid(), gt = grid(), act = new Set(), later = [], used = new Set(), dead = new Set(), tele = new Set(); let zap = 3;
  for (const p of panes) if (p){ const a = p.u.map((x, i) => Math.abs(x) * p.w / 2 + Math.abs(p.v[i]) * p.h / 2 + 0.3); gp.put(p.c.map((x, i) => x - a[i]), p.c.map((x, i) => x + a[i]), p); }
  for (const p of clear){ p.o = p.c.map((x, i) => x - p.u[i] * p.w / 2 - p.v[i] * p.h / 2); p.home = p.b; gc.put([0, 1, 2].map(i => Math.min(...p.q.map(c => c[i])) - 0.3), [0, 1, 2].map(i => Math.max(...p.q.map(c => c[i])) + 0.3), p); }
  lights.forEach((l, i) => { l.i = i; l.hp = l.k ? 34 : 9; l.on = 1; l.mid = l.lo.map((x, k) => (x + l.hi[k]) / 2); gl.put(l.lo.map(x => x - 0.3), l.hi.map(x => x + 0.3), l); });
  const tvHp = p => Math.min(p.w > 9 ? 240 : 150, 26 + p.w * p.h * 6), COL = [[0.16, 0.76, 1], [1, 0.56, 0.14], [1, 0.68, 0.18], [1, 0.22, 0.52], [1, 0.18, 0.74], [1, 0.46, 0.14], [1, 0.2, 0.14], [0.16, 1, 0.44], [0.54, 0.32, 1]];
  for (const p of tvs){ p.hp = tvHp(p); p.out = p.st > 1; const a = [0, 1, 2].map(i => Math.abs(p.u[i]) * p.w / 2 + Math.abs(p.v[i]) * p.h / 2 + Math.abs(p.n[i]) * 0.2 + 0.2); gt.put(p.c.map((x, i) => x - a[i]), p.c.map((x, i) => x + a[i]), p); }
  const barrels = spots.slice(0, BARREL.max).map((s, i) => ({i, slot: BARREL.slot + i, p: [s[0], s[1], s[2]], yaw: (s[3] || 0) * Math.PI / 180, hp: BARREL.hp, live: false, fuse: 0, jet: 0, dead: false, t: 0}));
  const pane = (id, k, v) => view.pane && view.pane(id, k, v), show = (p, k, v) => p.clear ? view.glass && view.glass(p.id, k, v) : pane(p.id, k, v), lamp = (l, v) => view.lamp && view.lamp(l.i, v), big = !G.coarse;

  // ---------------------------------------------------------------- стёкла (как они ломаются — shatter.js)
  const sets = pats ? makeSets(pats) : null, F = view.frac || null, FALL = 15, big2 = !G.coarse; let chime = 0;
  for (const p of panes) if (p && p.st === 6) p.gone = true;
  const old = p => p.clear ? p.st > 0 : p.st === 5;
  // свет в комнате гаснет вместе с окном
  function darken(p, k){ if (!p.clear && (p.st === 1 || p.st === 2) && rnd() < k) for (const o of panes) if (o && o.cell === p.cell && o.lamp){ o.lamp = 0; used.add(o); pane(o.id, 3, 0.5); later.push({t: range(0.25, 0.8), f: () => pane(o.id, 3, 0)}); } }
  /** Удар по стеклу p в точку at вдоль d. mode: 0 — пуля, 1 — тяжёлое, 2 — тело, 3 — взрыв. Возвращает 0, если там уже дыра. */
  function strike(p, at, d, force = 1, mode = 0){
    if (p.gone) return 0; const r = sub(at, p.c), x = Math.max(-p.w / 2 + 0.01, Math.min(p.w / 2 - 0.01, dot(r, p.u))), y = Math.max(-p.h / 2 + 0.01, Math.min(p.h / 2 - 0.01, dot(r, p.v))), hit = add(add(p.c, p.u, x), p.v, y), cam = len(sub(hit, G.hero.eye)), area = p.w * p.h; let b = p.f, fresh = false;
    if (!pats){ p.b = 1; p.gone = true; used.add(p); show(p, 0, 1); G.sfx.play('window', hit, 0.8, 1, 0.05); darken(p, 0.6 * force); return 2; }
    if (!b){ b = old(p) ? p.spare || (p.spare = fromSet(p, pats, sets)) : new Break(p, pats, typeOf(p), x, y); fresh = true; if (old(p) && !b.at(x, y) && mode < 2) return 0; }
    const res = b.hit(x, y, d, force, mode, p.n[1] > 0.6 && !p.clear); if (!res) return 0;
    if (fresh){ p.f = b; p.b = 1; used.add(p); if (F && cam < 110) { if (F.open(b, G.hero.eye, G.t)) show(p, 0, 1); else show(p, 0, 1); if (old(p)) F.again(); } else show(p, 0, 1); b.fresh = false; } else if (b.fresh){ b.fresh = false; if (F) F.grow(b, G.t); }
    act.add(b); const far = cam > 60 ? 0.6 : 1;
    if (res === 2){ G.sfx.play('window', hit, Math.min(1.1, 0.55 + area * 0.16) * far, range(0.92, 1.12) * (area > 4 ? 0.9 : 1), 0.05); darken(p, 0.75); }
    else if (cam < 70){ G.sfx.play('glasshit', hit, (b.fell ? 0.55 : 0.85) * far, range(0.92, 1.14), 0.03); if (!b.fell && b.type !== TYPE.DICE) later.push({t: 0.04, f: () => G.sfx.play('glasscrk', hit, 0.55 * far, range(0.9, 1.15), 0.08)}); }
    if (cam < 40 && G.gore.puff) G.gore.puff(add(hit, p.n, 0.05), 0.05, 0.28 + 0.2 * force, [0.72, 0.74, 0.76], 0.16, 0.5, [d[0] * 0.8, d[1] * 0.8 + 0.2, d[2] * 0.8]);
    if (cam < 45 && view.shard) for (let i = 0, n = Math.round((big2 ? 7 : 3) * Math.min(1.5, force)); i < n; i++){ const s = p.clear ? 1 : -0.6; view.shard(add(add(hit, p.n, p.clear ? 0 : 0.06), [range(-0.05, 0.05), range(-0.05, 0.05), range(-0.05, 0.05)]), add(add(d.map(e => e * range(1.0, 4.5) * s), p.n, p.clear ? range(-0.8, 0.8) : range(0.6, 2)), [range(-1, 1), range(-0.3, 1.6), range(-1, 1)]), range(0.012, 0.045)); }
    return res;
  }
  // кусок c отвалился: куда летит, сколько лететь, что будет, когда упадёт
  function drop(b, c){
    const p = b.p, h = c.how, cen = add(add(p.c, p.u, c.c[0]), p.v, c.c[1]), cam = len(sub(cen, G.hero.eye)), size = Math.sqrt(c.A), m = h.mode, dx = c.c[0] - h.x, dy = c.c[1] - h.y, l = Math.hypot(dx, dy) || 1e-3, k = m === 4 ? 0 : h.force * Math.exp(-l * (m === 0 ? 5 : m === 1 ? 2.6 : m === 2 ? 1.2 : 0.5)), side = !p.clear ? 1 : h.dir ? (dot(h.dir, p.n) > 0 ? 1 : -1) * (rnd() < 0.8 ? 1 : -0.6) : rnd() < 0.5 ? 1 : -1;
    if (b.left <= 0) p.gone = true; if (cam > 95) return;
    let v = p.n.map(e => e * side * (0.12 + 0.55 * rnd() * rnd() + (m === 3 ? 2.6 : 1.1) * k)); if (h.dir) v = add(v, h.dir, k * [2.2, 3.4, 4.6, 6.0][m] * range(0.6, 1.2)); v = add(add(add(v, p.u, dx / l * k * range(0.4, 1.8)), p.v, dy / l * k * range(0.3, 1.5)), UP, -0.05 + 0.7 * k * rnd());
    if (!p.clear){ const o = dot(v, p.n); if (o < 0.3) v = add(v, p.n, 0.3 - o + 0.35 * rnd()); }      // комната за стеклом нарисована — кусок всегда падает на улицу
    const heavy = 1 / (1 + size * 2.2), w = add(add(p.u.map(e => e * (rnd() < 0.5 ? -1 : 1) * range(0.5, 2.6) * heavy), p.n, range(-1.6, 1.6) * heavy), [range(-1, 1), range(-1, 1), range(-1, 1)], k * 5 * heavy), start = p.clear ? cen : add(cen, p.n, 0.05), q = G.gore.arc ? G.gore.arc(start, v, FALL, 3) : null, T = q ? Math.max(0.04, q.t - 0.28 * size / Math.max(2.2, Math.abs(v[1] - FALL * q.t))) : 3;
    if (F) F.fall(b, c, G.t, v, w, T); if (!q || cam > 70) return;
    later.push({t: T, f: () => { const n = q.n || UP, dice = b.type === TYPE.DICE; if (chime <= 0){ chime = 0.035; if (c.A > 0.012) G.sfx.play('glassdrop', q.p, Math.min(1, 0.32 + size * 0.75) * (cam > 40 ? 0.6 : 1), range(0.88, 1.18) * (c.A > 0.12 ? 0.86 : 1), 0.02); else G.sfx.play('windowfall', q.p, 0.35, range(0.95, 1.25), 0.06); }
      if (view.bit && cam < 55) for (let i = 0, N = Math.round(Math.min(big2 ? 15 : 6, 2 + c.A * (dice ? 190 : 75)) * (cam > 30 ? 0.5 : 1)); i < N; i++){ const a = rnd() * 6.283, s = rnd() * size * 0.55, t1 = Math.abs(n[1]) > 0.7 ? [Math.cos(a), 0, Math.sin(a)] : norm([Math.cos(a) * (1 - Math.abs(n[0])), Math.sin(a), Math.cos(a) * (1 - Math.abs(n[2]))]); view.bit(add(add(q.p, t1, s), n, 0.03), add(t1.map(e => e * range(0.3, 2.3) + v[0] * 0), n, range(0.4, 2.0)), dice ? range(0.012, 0.028) : range(0.025, 0.05 + size * 0.22), n); } }});
  }
  // точка на стекле? d — на сколько метров от плоскости
  const onPane = (p, at, gap, pad = 0.06) => { const q = sub(at, p.o), d = dot(q, p.n), x = dot(q, p.u), y = dot(q, p.v); return Math.abs(d) < gap && x > -pad && x < p.w + pad && y > -pad && y < p.h + pad; };
  // прозрачное стекло: точка (в его плоскости) внутри рамы? стекло бывает косым четырёхугольником
  const inPane = (p, x, y, pad) => { let s = 0; for (let i = 0; i < 4; i++){ const a = p.e[i], b = p.e[(i + 1) % 4], ex = b[0] - a[0], ey = b[1] - a[1], l = Math.hypot(ex, ey) || 1, k = (ex * (y - a[1]) - ey * (x - a[0])) / l; if (!s) s = p.turn || (p.turn = Math.sign((p.e[1][0] - p.e[0][0]) * (p.e[2][1] - p.e[0][1]) - (p.e[1][1] - p.e[0][1]) * (p.e[2][0] - p.e[0][0])) || 1); if (k * s < -pad) return false; } return true; };
  /** Отрезок o + d·L пробивает прозрачные стёкла: бьются все, что на пути. */
  function through(o, d, L, force = 1, pad = 0.04, mode = 0){ for (const p of gc.along(o, d, L)) if (!p.gone){ const k = dot(d, p.n); if (Math.abs(k) < 1e-5) continue; const t = dot(sub(p.c, o), p.n) / k; if (t < 0 || t > L) continue; const q = add(o, d, t), r = sub(q, p.c); if (inPane(p, dot(r, p.u), dot(r, p.v), pad)) strike(p, q, d, force, mode); } }
  // тело проходит сквозь раму: шар радиусом r вокруг c, скорость v
  function body(c, r, v){ for (const p of gc.near(c, r + 0.2)) if (!p.gone && p.kind === 0){ const q = sub(c, p.c), k = dot(q, p.n); if (Math.abs(k) < r && inPane(p, dot(q, p.u), dot(q, p.v), 0.1)) strike(p, add(c, p.n, -k), len(v) > 0.5 ? norm(v) : p.n, 0.6 + Math.min(1, len(v) * 0.06), 2); } }
  let was = null, turn = 0;
  // ---------------------------------------------------------------- лампы и вывески
  function out(l, at){
    if (!l.on) return; l.on = 0; dead.add(l); lamp(l, 0.5); later.push({t: range(0.18, 0.55), f: () => lamp(l, 0)}); const p = at || l.mid, C = [l.c.map(x => Math.min(1, x * 0.6 + 0.45)), l.c]; G.sfx.play('lampbreak', p, l.k ? 1 : 0.75, range(0.9, 1.15), 0.05); G.fx.sparks(p, [0, -0.3, 0], C, big ? 16 : 8, 7); G.fx.sparks(p, UP, PAL.ember, big ? 10 : 5, 5); G.gore.puff(p, 0.12, 0.8, [0.34, 0.33, 0.35], 0.4, 1.1, [0, 0.8, 0]);
    for (const o of gl.near(l.mid, 1)) if (o !== l && o.on && o.k === l.k && o.k && Math.hypot(...sub(o.mid, l.mid)) < 0.6) { o.on = 0; dead.add(o); lamp(o, 0.5); later.push({t: 0.4, f: () => lamp(o, 0)}); }
  }
  // ---------------------------------------------------------------- телевизоры: сначала трещины и полосы, потом гаснет насовсем
  const TV = view.tv || null;
  function telly(p, at, d, dmg, big = false){
    if (!TV || p.at === shot && dmg < 40) return; p.at = shot; const r = sub(at, p.c), x = Math.max(-p.w / 2 + 0.03, Math.min(p.w / 2 - 0.03, dot(r, p.u))), y = Math.max(-p.h / 2 + 0.03, Math.min(p.h / 2 - 0.03, dot(r, p.v))), hit = add(add(add(p.c, p.u, x), p.v, y), p.n, 0.04), cam = len(sub(hit, G.hero.eye)), far = cam > 60 ? 0.6 : 1; tele.add(p); TV.hit(p.id, x, y, big || dmg > 40);
    G.sfx.play('glasshit', hit, 0.7 * far, range(0.72, 0.9), 0.04); if (cam < 70) G.fx.sparks(hit, p.n, [COL[p.prog], [1, 0.95, 0.85]], big ? 9 : 4, 5);
    if (cam < 45 && view.shard) for (let i = 0, n = big ? (G.coarse ? 5 : 12) : (G.coarse ? 1 : 3); i < n; i++) view.shard(add(hit, [range(-0.06, 0.06), range(-0.06, 0.06), range(-0.06, 0.06)]), add(p.n.map(e => e * range(0.6, 2.8)), [range(-1.2, 1.2), range(-0.3, 1.6), range(-1.2, 1.2)]), range(0.012, 0.045));
    if (p.out) return; p.hp -= dmg; if (p.hp > 0) return; p.out = true; TV.kill(p.id); const C = [[1, 0.97, 0.9], COL[p.prog]]; G.sfx.play('tvdie', hit, 1.05 * far, range(0.92, 1.08) * (p.w > 4 ? 0.85 : 1), 0.05); G.fx.sparks(hit, p.n, C, G.coarse ? 12 : 26, 8); G.gore.puff(hit, 0.2, 1.3, [0.26, 0.25, 0.27], 0.45, 1.6, [p.n[0] * 0.5, 0.9, p.n[2] * 0.5]);
    for (const l of gl.near(add(p.c, p.v, -p.h / 2), 1)) if (l.on && !l.k){ const q = sub(l.mid, p.c); if (Math.abs(dot(q, p.n)) < 0.5 && Math.abs(dot(q, p.u)) < p.w / 2 && Math.abs(dot(q, p.v)) < p.h / 2 + 0.3){ l.on = 0; dead.add(l); lamp(l, 0.5); later.push({t: 0.6, f: () => lamp(l, 0)}); } }
    if (p.w > 7.4) for (let i = 0; i < 9; i++) later.push({t: 0.1 + 0.19 * i, f: () => { const q = add(add(add(p.c, p.u, (rnd() - 0.5) * p.w * 0.92), p.v, (rnd() - 0.5) * p.h * 0.92), p.n, 0.12); G.fx.sparks(q, p.n, C, G.coarse ? 6 : 14, 8); if (i % 3 === 0) G.sfx.play('spark', q, 0.7 * far, range(0.7, 1.0), 0.05); }});      // большой щит гаснет блоками, каждый искрит
    later.push({t: range(0.35, 0.7), f: () => { const q = add(hit, p.v, -y - p.h / 2); G.fx.sparks(q, [0, -1, 0], C, 10, 5); G.sfx.play('spark', q, 0.4 * far, range(1, 1.3), 0.05); }});
  }
  const onTv = (p, at, gap) => { const q = sub(at, p.c); return Math.abs(dot(q, p.n) + (p.flat ? 0 : 0.015 * p.w)) < gap + 0.02 * p.w && Math.abs(dot(q, p.u)) < p.w / 2 + 0.05 && Math.abs(dot(q, p.v)) < p.h / 2 + 0.05; };
  let shot = 0; const knock = (l, p, n, dmg) => { l.at = shot; l.hp -= dmg; if (l.hp <= 0) out(l, p); else { lamp(l, 0.5); later.push({t: 0.15, f: () => { if (l.on) lamp(l, 1); }}); G.fx.sparks(p, n, PAL.ember, 4, 5); } };
  const near = (l, p, r) => { let s = 0; for (let k = 0; k < 3; k++){ const d = Math.max(l.lo[k] - p[k], 0, p[k] - l.hi[k]); s += d * d; } return s < r * r; };
  // ---------------------------------------------------------------- бочки
  function stand(b){ b.live = true; b.dead = false; b.hp = BARREL.hp; b.fuse = 0; b.jet = 0; b.t = 0; setDynBox(G.rays.W, b.slot, [b.p[0], b.p[1] + BARREL.h / 2, b.p[2]], [Math.cos(b.yaw), 0, -Math.sin(b.yaw)], UP, [Math.sin(b.yaw), 0, Math.cos(b.yaw)], [BARREL.r * 0.86, BARREL.h / 2, BARREL.r * 0.86]); }
  function gone(b){ b.live = false; b.dead = true; setDynBox(G.rays.W, b.slot, null); }
  function boom(b){
    if (!b.live) return; gone(b); const c = add(b.p, UP, 0.55), s = rnd() * 90, C = PAL.ember, h = G.hero; G.fx.play(E.BOOM_T, (B, t) => E.boom(B, c, t, 4.2, C, s, b.p[1])); G.sfx.play('blastbig', c, 0.95, range(1.05, 1.2)); G.gore.mark([b.p[0], b.p[1], b.p[2]], UP, 3.4, 1); for (let i = 0; i < 4; i++) G.gore.puff(add(c, [range(-0.8, 0.8), range(0, 0.8), range(-0.8, 0.8)]), 1.1, 3.6, [0.16, 0.14, 0.13], 0.55, range(1.2, 2.2), [range(-1, 1), range(1.4, 3), range(-1, 1)]);
    blast(G, c, BARREL.R, BARREL.d, {edge: 0.35, by: 'barrel'}); const v = sub(add(h.feet, UP, 0.9), c), l = len(v); if (h.alive && l < BARREL.R && G.rays.clear(c, h.eye)){ const k = 1 - 0.75 * l / BARREL.R, u = norm(v); h.damage(BARREL.hero * k, c, 0); h.knock([u[0] * 9 * k, 5 * k + 2, u[2] * 9 * k]); } h.addShake(0.8 / (1 + l * 0.09));
    const q = G.shells.eject('hull', c, [range(-2.2, 2.2), range(8, 11), range(-2.2, 2.2)], [range(-0.3, 0.3), 1, range(-0.3, 0.3)]); if (q) q.t = Math.max(0, q.t);
  }
  function light(b, t){ if (!b.live) return; if (b.fuse > 0) b.fuse = Math.min(b.fuse, t); else { b.fuse = t; b.t = 0; if (t > 0.35) G.sfx.play('vent', b.p, 0.8, 1.35); } }
  for (const b of barrels) b.hit = H => { if (!b.live) return; b.hp -= H.amount; G.sfx.play('barrelhit', b.p, 0.8, range(0.92, 1.12)); if (H.point) b.hole = H.point.slice(); if (H.amount >= 26 || H.kind === 'blast' || b.hp <= -20) light(b, 0.05); else if (b.hp <= 0) light(b, 0.75); else if (H.point) G.fx.sparks(H.point, norm(sub(H.point, add(b.p, UP, 0.5))), PAL.ember, 5, 5); };

  const S = {barrels, panes, lights,
    /** Пуля пролетела последние L метров до точки end по направлению d: лампы, что были на пути. Плафон её не останавливает. */
    pass(end, d, L, dmg = 10){ shot++; if (!(L > 0)) return; const o = add(end, d, -L); through(o, d, L + 0.25, Math.max(0.5, Math.min(1.3, 0.45 + dmg / 45)), 0.04, dmg > 40 ? 1 : 0); for (const l of gl.along(o, d, L)) if (l.on){ const t = slab(o, d, l.lo, l.hi, L, 0.035); if (t >= 0) knock(l, add(o, d, t), d.map(x => -x), dmg); } },
    /** Снаряд врага пролетел отрезок: стёкла на пути бьются. */
    through,
    /** Пуля, дробь, диск попали в стену. */
    hit(p, n, dmg = 10, kind = 'bullet', d = null){
      const dir = d || n.map(x => -x); for (const q of gp.near(p, 0.4)) if (!q.gone && onPane(q, p, 0.62) && dot(q.n, n) > 0.6){ strike(q, p, dir, kind === 'heavy' ? 1.3 : Math.max(0.5, Math.min(1.2, 0.45 + dmg / 45)), kind === 'heavy' || dmg > 40 ? 1 : 0); break; }
      for (const q of gc.near(p, 0.4)) if (!q.gone){ const r = sub(p, q.c); if (Math.abs(dot(r, q.n)) < (q.kind ? 0.34 : 0.12) && inPane(q, dot(r, q.u), dot(r, q.v), 0.05)) strike(q, p, dir, 0.8, kind === 'heavy' ? 1 : 0); }
      for (const q of gt.near(p, 0.6)) if (onTv(q, p, 0.60) && dot(q.n, n) > 0.5){ telly(q, p, dir, dmg, kind === 'heavy'); break; }
      for (const l of gl.near(p, 0.3)) if (l.on && l.at !== shot && near(l, p, l.k ? 0.16 : 0.14)) knock(l, p, n, dmg);
    },
    /** Взрыв рядом: волна идёт от середины, окна лопаются одно за другим. */
    blast(p, R, dmg = 50){
      const W = []; for (const q of gp.near(p, R * 1.35)) if (!q.gone){ const x = Math.max(0, Math.min(q.w, dot(sub(p, q.o), q.u))), y = Math.max(0, Math.min(q.h, dot(sub(p, q.o), q.v))), at = add(add(q.o, q.u, x), q.v, y), l = len(sub(at, p)); if (l < R * 1.35 && dot(sub(p, q.o), q.n) > -0.5) W.push([l, q, at]); }
      for (const q of gc.near(p, R * 1.35)) if (!q.gone){ const r = sub(p, q.c), x = Math.max(-q.w / 2, Math.min(q.w / 2, dot(r, q.u))), y = Math.max(-q.h / 2, Math.min(q.h / 2, dot(r, q.v))), at = add(add(q.c, q.u, x), q.v, y), l = len(sub(at, p)); if (l < R * 1.35) W.push([l, q, at]); }
      W.sort((a, b) => a[0] - b[0]); W.slice(0, big ? 16 : 9).forEach(([l, q, at]) => later.push({t: l / 55, f: () => strike(q, at, norm(add(sub(at, p), q.n, -0.2)), clamp01(1.25 - 0.7 * l / R) + 0.2, 3)}));
      for (const q of gt.near(p, R)) { const r = sub(p, q.c), x = Math.max(-q.w / 2, Math.min(q.w / 2, dot(r, q.u))), y = Math.max(-q.h / 2, Math.min(q.h / 2, dot(r, q.v))), at = add(add(q.c, q.u, x), q.v, y), l = len(sub(at, p)); if (l < R && dot(r, q.n) > -0.3) later.push({t: l / 55, f: () => { shot++; telly(q, at, norm(sub(at, p)), dmg * (1.1 - l / R), true); }}); }
      if (dmg > 15) for (const l of gl.near(p, R)) if (l.on && near(l, p, R * 0.95)) later.push({t: len(sub(l.mid, p)) / 55, f: () => out(l, null)});
      for (const b of barrels) if (b.live){ const l = len(sub(add(b.p, UP, 0.5), p)); if (l < R * 0.95 + 0.4 && (l < 1.2 || dmg > 15)) light(b, l < 1 ? 0.05 : range(0.12, 0.32)); }
    },
    /** Стекло машины высыпается целиком: кузов уехал, куски в раме висели бы в воздухе. */
    burst(p, v = null){
      if (p.gone) return; if (p.f){ act.delete(p.f); if (F && F.close) F.close(p.f); p.f = null; } p.b = 1; p.gone = true; used.add(p); show(p, 0, 1); const cam = len(sub(p.c, G.hero.eye)); G.sfx.play('window', p.c, Math.min(1, 0.5 + p.w * p.h * 0.3), range(0.95, 1.2), 0.05);
      if (cam < 60 && view.shard) for (let i = 0, n = Math.round((big ? 26 : 10) * Math.min(1.6, 0.5 + p.w * p.h)); i < n; i++) view.shard(add(add(p.c, p.u, (rnd() - 0.5) * p.w * 0.9), p.v, (rnd() - 0.5) * p.h * 0.9), add(v ? v.map(x => x * 0.25) : [0, 0, 0], [range(-4, 4), range(-0.5, 4.5), range(-4, 4)]), range(0.014, 0.05));
    },
    find(slot){ return slot >= BARREL.slot ? barrels[slot - BARREL.slot] || null : null; },
    /** Новый бой: всё цело. */
    reset(){ act.clear(); later.length = 0; for (const p of used){ p.b = p.clear ? p.home : 0; p.gone = !p.clear && p.st === 6; p.f = p.spare = null; show(p, 0, 0); if (!p.clear){ p.lamp = 1; pane(p.id, 3, 1); } } used.clear(); was = null; for (const l of dead) { l.on = 1; lamp(l, 1); } dead.clear(); for (const l of lights) l.hp = l.k ? 34 : 9; for (const p of tele){ p.hp = tvHp(p); p.out = p.st > 1; } if (tele.size && TV) TV.clear(); tele.clear(); for (const b of barrels) stand(b); if (view.clear) view.clear(); },
    /** Между группами врагов: бочки встают на место там, где герой не видит. */
    refill(){ const h = G.hero; for (const b of barrels) if (!b.live){ const v = sub(b.p, h.eye), l = len(v); if (l > 28 && (dot(v, h.fwd) < 0 || !G.rays.clear(h.eye, add(b.p, UP, 0.8)))) stand(b); } },
    off(){ for (const b of barrels) if (b.live) gone(b); },
    tick(dt){
      const h = G.hero; if (h.alive && clear.length){ const c = add(h.feet, UP, h.height * 0.5), v = h.vel; if (was){ const d = sub(c, was), l = len(d); if (l > 1e-3 && l < 6) through(was, norm(d), l, 1.1, 0.25, 2); } body(c, 0.5, v); was = c; } else was = null;
      if (clear.length && G.enemies.length){ turn = (turn + 1) % 3; G.enemies.forEach((e, i) => { if (i % 3 === turn && !e.dead && !e.rising && e.center) body(e.center, Math.min(1.1, e.radius * 0.7), e.v || [0, 0, 0]); }); }
      chime -= dt; for (const b of act) if (!b.tick(dt, c => drop(b, c))) act.delete(b);
      for (let i = later.length - 1; i >= 0; i--) if ((later[i].t -= dt) <= 0){ const q = later.splice(i, 1)[0]; q.f(); }
      for (const b of barrels) if (b.live && b.fuse > 0){ b.fuse -= dt; b.t += dt; b.jet -= dt; if (b.jet <= 0){ b.jet = 0.045; const o = b.hole || add(b.p, UP, 0.7), n = norm(add(sub(o, add(b.p, UP, 0.5)), UP, 0.3)); G.fx.sparks(o, n, PAL.ember, 5, 9); G.gore.puff(add(o, n, 0.1), 0.10, 0.55, [0.9, 0.42, 0.14], 0.55, 0.25, n.map(x => x * 4)); } if (b.fuse <= 0) boom(b); }
      // перебитый неон изредка искрит
      if (dead.size && (zap -= dt) <= 0){ zap = range(1.4, 4.5); const L = [...dead].filter(l => len(sub(l.mid, G.hero.eye)) < 26); if (L.length){ const l = L[Math.floor(rnd() * L.length)], p = l.lo.map((x, k) => x + (l.hi[k] - x) * rnd()); G.fx.sparks(p, [0, -0.6, 0], [[1, 0.95, 0.85], [0.6, 0.8, 1]], 9, 5); G.sfx.play('spark', p, 0.28, range(1.2, 1.6)); } }
    },
  };
  return S;
}
