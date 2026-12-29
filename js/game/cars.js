// Машины на весу (Двор, стоянка): стоят на откидных площадках, снизу их держат два красных упора; фургон — на крюке крана. Сбил упор — площадка откидывается, машина съезжает с неё, падает и давит тех, кто внизу. Здесь только правила и физика, рисует js/map/cars.js.
// Место, поворот, зажимы — arena/hang.txt (arena/parking.py, take). Координаты игровые. В одном бою каждая падает один раз.
import {cellList} from '../map/phys.js';
import {CAR, PLATE, SHAPE, mul, inv, plateR, carBoxes, freshCar} from '../map/hang.js';
export {CAR, parseHang} from '../map/hang.js';
import {E, PAL} from './fx.js';
import {add, sub, dot, len, norm, cross, clamp, clamp01, range} from './combat.js';
import {Pawn} from './enemies.js';
const UP = [0, 1, 0], rnd = Math.random;
export function makeCars(G, hang = [], glass = [], view = {}){
  const W = G.rays.W, cars = hang.map(freshCar), base = hang; let busy = 0;
  // стёкла этих машин: пока висит — обычные стёкла города, при падении едут вместе с кузовом
  for (const c of cars){ const S = SHAPE[c.kind], hy = S[2][1] + S[3][1]; c.glass = glass.filter(p => { if (p.kind !== 1) return false; const q = inv(c.R, sub(p.c, c.p)); return Math.abs(q[0]) < 1.5 && q[1] > 0 && q[1] < hy + 0.35 && Math.abs(q[2]) < 2.8; }).map(p => ({p, c0: p.c, q0: p.q, u0: p.u, v0: p.v, n0: p.n, o0: p.o, c: inv(c.R, sub(p.c, c.p)), q: p.q.map(x => inv(c.R, sub(x, c.p))), u: inv(c.R, p.u), v: inv(c.R, p.v), n: inv(c.R, p.n)})); }
  const carry = c => { for (const g of c.glass) if (!g.p.gone){ const p = g.p; p.c = add(c.p, mul(c.R, g.c)); p.q = g.q.map(x => add(c.p, mul(c.R, x))); p.u = mul(c.R, g.u); p.v = mul(c.R, g.v); p.n = mul(c.R, g.n); p.o = add(add(p.c, p.u, -p.w / 2), p.v, -p.h / 2); if (view.move) view.move(p); } };
  const back = c => { for (const g of c.glass){ const p = g.p; p.c = g.c0; p.q = g.q0; p.u = g.u0; p.v = g.v0; p.n = g.n0; p.o = g.o0; if (view.move) view.move(p); } };

  // ---------------------------------------------------------------- попадания
  function hurt(c, amount, at, locked){
    if (c.st !== 'hang') return; c.hp -= amount * (locked ? 1 : CAR.body); c.shake = Math.min(1, c.shake + amount * 0.02); if (c.hp <= 0) release(c, at); else if (c.hp < CAR.hp * 0.55 && !c.warned){ c.warned = true; G.sfx.play('cargroan', c.lock[0], 0.9, range(0.95, 1.08)); for (const L of c.lock) G.fx.sparks(L, c.out, PAL.ember, 6, 4); }
  }
  for (const c of cars){ c.owner = [0, 1].map(k => ({car: c, get dead(){ return c.st === 'fall'; }, hit: H => {
    if (H.point){ const n = H.dir ? H.dir.map(x => -x) : UP; G.sfx.play('barrelhit', H.point, k ? 0.75 : 0.5, range(k ? 1.15 : 0.8, k ? 1.35 : 0.95)); G.fx.sparks(H.point, norm(add(n, UP, 0.2)), PAL.ember, k ? 6 : 3, 5); if (!k) G.gore.puff(H.point, 0.08, 0.4, [0.5, 0.48, 0.46], 0.35, 0.35, n); }
    hurt(c, H.amount, H.point, !!k); }})); }

  /** Зажим сломан: машина пошла вниз. */
  function release(c, at = null){
    if (c.st !== 'hang') return; const h = G.hero, S = SHAPE[c.kind]; c.st = 'fall'; c.t = 0; c.still = 0; c.tip = !c.hook; c.hits = new Set(); c.dents = []; c.big = 0; c.scr = 0; busy++;
    c.cm = [0, c.kind === 1 ? 0.72 : 0.58, 0]; c.x = add(c.p, mul(c.R, c.cm)); c.v = [0, c.tip ? 0 : -0.4, 0]; c.th = c.om = c.sl = c.sv = 0; c.swing = c.tip; c.knock = 0; c.w = c.tip ? [0, 0, 0] : add(c.R[0].map(x => x * range(-0.9, 0.9)), c.R[2], range(-0.8, 0.8));
    // точки, которыми кузов бьётся о город: углы днища, пояс, крыша
    const P = c.pts = [], [b, bh, k, kh] = S; for (const x of [-1, 1]) for (const z of [-1, 1]){ P.push([x * bh[0] * 0.94, b[1] - bh[1], z * bh[2] * 0.86], [x * bh[0] * 0.86, b[1] + bh[1] * 0.3, z * bh[2]], [x * kh[0], k[1] + kh[1], k[2] + z * kh[2] * 0.9]); } for (const x of [-1, 1]) P.push([x * bh[0], b[1], 0], [0, b[1] + 0.1, x * bh[2] * 1.03], [x * bh[0], b[1] + bh[1], x * 1.2]); P.push([0, k[1] + kh[1], k[2]], [0, b[1] - bh[1], 0]);
    // зажим разлетается пополам
    c.bits = c.hook ? [bit(c, c.lp, 0)] : [bit(c, c.lp, -1), bit(c, c.lp, 1)]; for (const L of c.lock){ G.fx.sparks(L, norm(add(c.out, UP, 0.5)), PAL.ember, G.coarse ? 10 : 22, 9); G.gore.puff(L, 0.2, 1.2, [0.5, 0.46, 0.42], 0.5, 0.6, c.out.map(x => x * 1.5)); }
    G.sfx.play('carsnap', c.lock[0], 1.1, range(0.94, 1.06)); G.sfx.play('cargroan', c.p, 0.8, range(0.8, 0.9)); const l = len(sub(h.eye, c.p)); h.addShake(0.22 / (1 + l * 0.05)); carBoxes(W, c);
    for (const g of c.glass) if (g.p.f && G.city) G.city.burst(g.p);      // треснувшее высыпается от рывка, целое держится до удара
  }
  const bit = (c, p, side) => ({side, p: p.slice(), R: c.lR.map(a => a.slice()), m: side ? [side * 1.25, -1.02, 1.73] : inv(c.lR, sub(c.lock[0], c.lp)), v: [c.out[0] * range(1.5, 3.5) + side * c.lR[0][0] * 1.6, range(1.5, 4), c.out[2] * range(1.5, 3.5) + side * c.lR[0][2] * 1.6], w: [range(-7, 7), range(-5, 5), range(-7, 7)], rest: false, n: 0});
  const spin = (R, w, h) => { for (let k = 0; k < 3; k++) R[k] = add(R[k], cross(w, R[k]), h); R[0] = norm(R[0]); R[1] = norm(add(R[1], R[0], -dot(R[0], R[1]))); R[2] = cross(R[0], R[1]); };
  function flyBit(b, h){      // половинка зажима: летит, кувыркаясь, стукнулась — легла
    if (b.rest) return; b.v[1] -= 24 * h; let c = add(b.p, mul(b.R, b.m)); const d = b.v.map(x => x * h), l = len(d), H = l > 1e-5 ? G.rays.ray(c, d.map(x => x / l), l + 0.14) : null;
    if (H){ const n = H.n.slice(), k = dot(b.v, n), v = Math.abs(k); if (b.n++ < 4 && v > 1.5) G.sfx.play('barrelhit', c, Math.min(0.8, v * 0.06), range(1.2, 1.5)); b.v = add(b.v, n, -1.32 * k).map(x => x * 0.62); b.w = b.w.map(x => x * 0.55); if (n[1] > 0.6 && (v < 2.2 || b.n > 8)){ b.rest = true; return; } } else c = add(c, d);
    spin(b.R, b.w, h); b.p = sub(c, mul(b.R, b.m));
  }

  // ---------------------------------------------------------------- твёрдое тело
  /** Коробки города, до которых машина может достать за этот кадр. */
  function around(c, dt){
    const R = 3.3 + len(c.v) * dt, out = [], seen = new Set(), B = W.B; for (const dx of [-R, 0, R]) for (const dz of [-R, 0, R]) for (const i of cellList(W, c.x[0] + dx, c.x[2] + dz)){ if (seen.has(i) || W.F[i] & 4) continue; seen.add(i); add1(i); }
    for (const i of W.dyn){ const s = i - W.n; if (s >= CAR.slot && Math.floor((s - CAR.slot) / CAR.per) !== c.i) add1(i); } return out;
    function add1(i){ const o = i * 15, d = [c.x[0] - B[o], c.x[1] - B[o + 1], c.x[2] - B[o + 2]]; let s = 0; for (let k = 0; k < 3; k++){ const q = Math.max(0, Math.abs(d[0] * B[o + 3 + k * 3] + d[1] * B[o + 4 + k * 3] + d[2] * B[o + 5 + k * 3]) - B[o + 12 + k]); s += q * q; } if (s < R * R) out.push(o); }
  }
  /** Точка внутри коробки? Глубина и нормаль ближайшей грани. */
  const N = [0, 0, 0]; function depth(p, L){ const B = W.B; let best = 0; for (const o of L){ const x = p[0] - B[o], y = p[1] - B[o + 1], z = p[2] - B[o + 2]; let m = 1e9, a = 0, sg = 1; for (let k = 0; k < 3; k++){ const j = o + 3 + k * 3, q = x * B[j] + y * B[j + 1] + z * B[j + 2], e = B[o + 12 + k] - Math.abs(q); if (e <= 0){ m = -1; break; } if (e < m){ m = e; a = k; sg = q < 0 ? -1 : 1; } } if (m > best){ best = m; const j = o + 3 + a * 3; N[0] = B[j] * sg; N[1] = B[j + 1] * sg; N[2] = B[j + 2] * sg; } } return best; }
  const I = [1 / 2.45, 1 / 2.85, 1 / 0.72], turn = (c, t) => { const q = inv(c.R, t); return mul(c.R, [q[0] * I[0], q[1] * I[1], q[2] * I[2]]); };
  /** Толчок в точке r (от центра масс) по нормали n; mu — трение, e — отскок. Возвращает, с какой скоростью ударилась. */
  function push(c, r, n, mu, e){
    const u = add(c.v, cross(c.w, r)), vn = dot(u, n); if (vn >= 0) return 0; const a = cross(r, n), k = 1 + dot(cross(turn(c, a), r), n), j = -(1 + e) * vn / k; c.v = add(c.v, n, j); c.w = add(c.w, turn(c, a), j);
    const t = add(u, n, -vn), l = len(t); if (l > 1e-4){ const d = t.map(x => x / l), b = cross(r, d), kt = 1 + dot(cross(turn(c, b), r), d), f = Math.min(mu * j, l / kt); c.v = add(c.v, d, -f); c.w = add(c.w, turn(c, b), -f); } return -vn;
  }
  function body(c, L, h){
    let top = 0, at = null, nn = null;
    if (c.tip){      // стоит на площадке, пока та откидывается: сползает к краю, а когда площадка уходит из-под неё — летит сама
      const Q = plateR(c.lR, c.th), r = PLATE.at + c.sl; c.sv += (CAR.g * Math.sin(c.th) * 0.9 + c.om * c.om * r) * h; c.sl += c.sv * h; c.R = Q; c.p = add(add(c.lp, Q[2], r), Q[1], 0.012); c.x = add(c.p, mul(c.R, c.cm));
      c.w = Q[0].map(x => x * c.om); c.v = add(Q[2].map(x => x * c.sv), Q[1], -c.om * r);
      if (r > 4.15 || c.th > 1.1){ c.tip = false; const k = range(0.34, 0.74); c.w = add(c.w.map(x => x * k), Q[2], range(-0.9, 0.9)); c.v = add(c.v, c.out, range(3.2, 5.2)); }
      c.scr -= h; if (c.scr <= 0){ c.scr = 0.05; G.fx.sparks(add(c.lp, Q[0], range(-1.5, 1.5)), norm(add(c.out, UP, -0.6)), PAL.ember, 3, 5); } return null;
    } c.v[1] -= CAR.g * h; {
      let out = null, od = 0; for (const p of c.pts){ const r = mul(c.R, sub(p, c.cm)), q = add(c.x, r), d = depth(q, L); if (d <= 0) continue; const n = N.slice(), v = push(c, r, n, 0.55, 0.12); if (v > top){ top = v; at = q; nn = n; c.hitP = p; } if (d > od){ od = d; out = n; } }
      if (od > 0.008) c.x = add(c.x, out, (od - 0.008) * 0.45); if (out){ const k = Math.exp(-h * 2.2); c.w = c.w.map(x => x * k); c.v = c.v.map(x => x * Math.exp(-h * 0.5)); }
    }
    c.x = add(c.x, c.v, h); spin(c.R, c.w, h); c.p = sub(c.x, mul(c.R, c.cm)); return top > 0 ? {v: top, p: at, n: nn} : null;
  }
  /** Кузов мнётся там, чем ударился: и на картинке, и в точках, которыми он касается земли. */
  function dent(c, v, n){
    const p = c.hitP.slice(), d = inv(c.R, n), k = clamp((v - 4) * 0.019, 0, 0.46); if (k < 0.05) return; let q = c.dents.find(e => len(sub(e.p, p)) < 1.1); if (!q){ if (c.dents.length >= 4) return; c.dents.push(q = {p, d, k: 0, r: range(1.15, 1.6)}); } const was = q.k; q.k = Math.min(0.55, q.k + k); const g = q.k - was; for (const e of c.pts){ const s = Math.exp(-((len(sub(e, q.p)) / q.r) ** 2)) * g; for (let i = 0; i < 3; i++) e[i] += q.d[i] * s; }
  }
  // ---------------------------------------------------------------- кого задела
  /** Насколько точка далека от кузова (0 — внутри) и где ближайшее место. */
  function reach(c, p){ const q = inv(c.R, sub(p, c.p)), S = SHAPE[c.kind]; let b = 1e9; for (let k = 0; k < 2; k++){ const m = S[k * 2], h = S[k * 2 + 1], x = Math.max(0, Math.abs(q[0] - m[0]) - h[0]), y = Math.max(0, Math.abs(q[1] - m[1]) - h[1]), z = Math.max(0, Math.abs(q[2] - m[2]) - h[2]); b = Math.min(b, Math.hypot(x, y, z)); } return b; }
  const speed = (c, p) => len(add(c.v, cross(c.w, sub(p, c.x))));
  function crush(c){
    for (const e of G.enemies.slice()){ if (e.dead || e.gone || c.hits.has(e)) continue; const q = e.center; if (len(sub(q, c.x)) > 3.6 + e.bound) continue; let P = null; for (const y of [0.15, 0.5, 0.88]){ const p = [e.p[0], e.p[1] + (e.lift || 0) + e.height * y, e.p[2]]; if (reach(c, p) < e.radius * 0.85){ P = p; break; } } if (!P) continue; const v = speed(c, P); if (v < 5) continue; c.hits.add(e);
      const pawn = e instanceof Pawn; e.hit({amount: pawn ? 999 : CAR.d * clamp(v / CAR.v, 0.3, 1), point: P, dir: norm(c.v), kind: 'heavy', from: c.x.slice(), by: 'car'}, 1, false); if (e.dead){ const g = G.rays.ground(P[0], P[1], P[2], P[1] - 1, 0.5, 6); for (let k = 0; k < 7; k++){ const a = k * 0.9; G.gore.spray([P[0], g + 0.25, P[2]], [Math.cos(a), 0.25, Math.sin(a)], 6, 9, 0.3, 0.05, 1.2); } G.sfx.play('squash', P, 1, range(0.85, 1.0)); } }
    const h = G.hero; if (h.alive && !c.hits.has(h) && len(sub(h.chest, c.x)) < 5) for (const y of [0.2, 0.9, h.height - 0.2]){ const p = add(h.feet, UP, y); if (reach(c, p) > 0.38) continue; const v = speed(c, p); if (v < 5) break; c.hits.add(h); const d = norm([p[0] - c.x[0] || 0.1, 0, p[2] - c.x[2]]); if (h.damage(CAR.hero * clamp(v / 18, 0.4, 1), add(p, d, -1), 0)) h.knock([d[0] * 10, 4, d[2] * 10]); break; }
  }
  /** Машина легла: кто остался в ней — выходит вбок. */
  function clear(c, p, r, top){ const at = q => { let b = 1e9; for (const y of [0.2, 0.9, 1.6]) b = Math.min(b, reach(c, [q[0], q[1] + y, q[2]])); return b; }; if (at(p) > r) return null; for (let R = 0.4; R < 5; R += 0.4) for (let k = 0; k < 16; k++){ const a = k / 16 * 6.283, q = [p[0] + Math.cos(a) * R, p[1], p[2] + Math.sin(a) * R]; if (at(q) > r + 0.05 && !G.rays.check(add(q, UP, 0.95), Math.min(0.42, r)) && Math.abs(G.rays.ground(q[0], q[1], q[2], -99, 1.2, 3) - p[1]) < 0.7) return q; } return null; }

  // ---------------------------------------------------------------- удар о землю
  function bang(c, H){
    const h = G.hero, l = len(sub(h.eye, H.p)), first = c.big === 0, k = clamp01((H.v - 5) / 20); c.big = G.t; dent(c, H.v, H.n);
    if (!first){ G.sfx.play('carbump', H.p, 0.35 + 0.65 * k, range(0.9, 1.12)); G.fx.sparks(H.p, H.n, PAL.ember, 8, 6); G.gore.puff(H.p, 0.4, 2, [0.45, 0.42, 0.38], 0.45, 0.8, [0, 0.8, 0]); h.addShake(0.25 * k / (1 + l * 0.08)); return; }
    G.sfx.play('carcrash', H.p, 1.25, range(0.93, 1.05)); const g = G.rays.ground(c.x[0], H.p[1] + 0.4, c.x[2], H.p[1], 0.6, 3), q = [c.x[0], g, c.x[2]], s = rnd() * 90; G.fx.play(1.3, (b, t) => E.slam(b, q, t, 6, 0.38, s, PAL.dust, 1.25)); G.gore.mark(q, UP, 2.6, 1); h.addShake(0.95 / (1 + l * 0.07));
    for (let i = 0, n = G.coarse ? 8 : 14; i < n; i++){ const a = i / n * 6.283 + rnd() * 0.3, d = [Math.cos(a), 0, Math.sin(a)]; G.gore.puff(add([q[0], g + 0.25, q[2]], d, 1.6), 0.7, range(2.6, 4), [0.46, 0.42, 0.38], 0.6, range(0.8, 1.5), [d[0] * range(3, 6), range(0.5, 1.4), d[2] * range(3, 6)]); } G.fx.sparks(H.p, H.n, PAL.ember, G.coarse ? 14 : 34, 11);
    for (const e of c.glass) if (G.city) G.city.burst(e.p, c.v); if (G.city) G.city.blast(add(q, UP, 0.8), 4.6, 40); if (G.shells) G.shells.push(q, 7, 6); if (G.limb) G.limb.push(q, 6, 6);
    for (const e of G.enemies){ if (e.dead || c.hits.has(e) || e.rising || e.flying) continue; const d = [e.p[0] - q[0], 0, e.p[2] - q[2]], r = len(d); if (r > 5.5 || Math.abs(e.p[1] - g) > 1.5) continue; if (e instanceof Pawn) e.launch(9 * (1 - r / 9), norm(d).map(x => x * 3)); }      // кто рядом — подлетает, без урона
    for (const w of G.walls.slice()) if (len(sub(w.p, c.x)) < 4) w.hit({amount: 999, point: w.p, dir: [0, -1, 0], kind: 'heavy'});
  }
  function rest(c){
    c.st = 'down'; c.ghost = false; busy--; carBoxes(W, c); const h = G.hero; if (h.alive){ const top = h.feet[1] > c.x[1] + 0.4, q = top ? null : clear(c, h.feet, 0.44); if (q){ h.S.p[0] = q[0]; h.S.p[2] = q[2]; } else if (reach(c, add(h.feet, UP, 0.3)) < 0.2){ h.S.p[1] = Math.max(h.S.p[1], c.x[1] + 1.3); } }
    for (const e of G.enemies) if (!e.dead && !e.flying && !e.rising && len(sub(e.p, c.x)) < 6){ const q = clear(c, e.p, e.radius); if (q){ e.p[0] = q[0]; e.p[2] = q[2]; } }
    if (G.nav.block) G.nav.block((x, z, r) => c.p[1] < 1.4 && Math.min(reach(c, [x, 0.5, z]), reach(c, [x, 1.2, z])) < r, [c.x[0] - 5, c.x[2] - 5, c.x[0] + 5, c.x[2] + 5]);
  }
  /** Площадка на петле: откидывается, бьётся о раму под этажом, качается и замирает. */
  function swing(c, dt){
    const n = clamp(Math.ceil(dt * 200), 1, 8), h = dt / n; for (let i = 0; i < n && c.swing; i++){ c.om += 1.5 * CAR.g / PLATE.l * Math.cos(c.th) * h; c.th += c.om * h; if (c.th > PLATE.stop){ c.th = PLATE.stop; const v = c.om; c.om = -v * 0.34;
      if (v > 0.8){ const p = add(c.lp, UP, -1.9), k = Math.min(1, v / 4); G.sfx.play(c.knock++ ? 'barrelhit' : 'carbump', p, 0.25 + 0.6 * k, range(0.6, 0.72)); G.fx.sparks(p, c.out, PAL.ember, Math.round(12 * k), 7); G.gore.puff(p, 0.25, 1.2, [0.46, 0.43, 0.40], 0.4 * k, 0.7, c.out.map(x => x * 1.4)); } else { c.om = 0; c.swing = false; } } }
  }
  function tickCar(c, dt){
    if (c.swing){ if (!c.tip) swing(c, dt); if (c.st !== 'fall') carBoxes(W, c); }
    if (c.shake > 0) c.shake = Math.max(0, c.shake - dt * 3); if (c.bits) for (const b of c.bits) flyBit(b, dt); if (c.st !== 'fall') return;
    c.t += dt; const near = G.hero.alive && reach(c, G.hero.chest) < 1.9, n = clamp(Math.ceil(dt * 200), 1, 8), h = dt / n, L = around(c, dt); let H = null; for (let i = 0; i < n; i++){ if (c.tip) swing(c, h); const q = body(c, L, h); if (q && (!H || q.v > H.v)) H = q; crush(c); }
    if (H && H.v > (c.big ? 3.5 : 7) && (!c.big || G.t - c.big > 0.09)) bang(c, H); c.lit = Math.min(1, c.lit + dt * (c.t > 0.35 ? 1.6 : 0)); carry(c); c.ghost = near; carBoxes(W, c);      // рядом с героем кузов на лету не твёрдый: иначе вдавит в пол
    if (len(c.v) < 0.9 && len(c.w) < 0.7) c.still += dt; else c.still = 0; if (c.big && c.still > 0.22 || c.t > 7 || c.x[1] < -30) rest(c);
  }
  const onPlate = (c, p) => { if (c.hook) return false; const q = inv(c.lR, sub(p, c.lp)); return Math.abs(q[0]) < PLATE.w / 2 && Math.abs(q[1]) < 0.4 && q[2] > 0 && q[2] < PLATE.l; };
  const S = {cars, CAR,
    /** Кому принадлежит твёрдая коробка с этим номером. */
    find(slot){ const s = slot - CAR.slot, k = s % CAR.per; if (s < 0) return null; const c = cars[Math.floor(s / CAR.per)]; return c ? c.owner[k === 2 || k === 3 ? 1 : 0] : null; },
    release, reach,
    blast(p, R, dmg){ for (const c of cars) if (c.st === 'hang'){ let l = reach(c, p), k = false; for (const L of c.lock){ const d = len(sub(L, p)); if (d - 0.3 < l){ l = Math.max(0, d - 0.3); k = true; } } if (l < R) hurt(c, dmg * CAR.blast * (1 - 0.6 * l / R), null, k); } },
    /** Не открывать круг врага там, где лежит машина. */
    covers(p, r = 1){ for (const c of cars) if (c.st === 'down' && Math.abs(p[0] - c.x[0]) + Math.abs(p[2] - c.x[2]) < 8 && reach(c, add(p, UP, 0.6)) < r) return true; return false; },
    /** Новый бой: все висят. */
    reset(){ if (G.nav.unblock) G.nav.unblock(); busy = 0; for (const c of cars){ const was = c.st !== 'hang', h = base[c.i]; Object.assign(c, {p: h.p.slice(), R: h.R.map(a => a.slice()), st: 'hang', hp: CAR.hp, lit: 0, shake: 0, dents: [], ghost: false, bits: null, warned: false, tip: false, th: 0, om: 0, swing: false}); if (was) back(c); carBoxes(W, c); } },
    tick(dt){
      if (dt <= 0) return; const s = G.hero.S; if (s.events && s.events.includes('slamland')) for (const c of cars) if (c.st === 'hang' && (reach(c, add(G.hero.feet, UP, 0.1)) < 0.5 || onPlate(c, G.hero.feet))) release(c);      // удар вниз на машину или на её площадку
      for (const c of cars) if (c.st === 'fall' || c.bits || c.shake > 0 || c.swing) tickCar(c, dt);
    }};
  for (const c of cars) carBoxes(W, c);
  return S;
}
