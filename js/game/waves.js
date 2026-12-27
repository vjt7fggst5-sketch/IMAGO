// Бой раз в неделю: статуи выходят из рунных кругов по всей карте; перебил всех — выходят другие, в конце Пастырь (перенос WaveDirector.cs). И лечилки: синие шарики с плюсом.
// В коде группа зовётся wave — игроку это слово не показываем: по сюжету волн нет.
import {Pawn, Agnec, Mage, Archer} from './enemies.js';
import {Hive} from './hive.js';
import {E, PAL} from './fx.js';
import {add, sub, len, flat, range, clamp01, smooth} from './combat.js';
const UP = [0, 1, 0];
//                         Послушники, Агнцы, Исполины, Маги, Лучники
export const WAVES = [[24, 2, 0, 0, 0], [32, 3, 0, 0, 3], [40, 4, 0, 2, 4], [48, 5, 1, 3, 5], [56, 6, 2, 3, 6]], BOSS_CROWD = [20, 2, 0, 0, 2];
const HIVE_AT = [0, 0, 60], BREAK = 2.6;
const INFO = {pawn: [1.0, 2, PAL.blood, 1], agnec: [1.4, 3, PAL.hell, 2], giant: [2.2, 4.5, PAL.hell, 4], mage: [1.7, 4, PAL.storm, 4], archer: [1.4, 3, PAL.ice, 8], hive: [4.5, 6, PAL.psy, 0]};

export function parsePoints(txt){ const out = []; for (const l of txt.split('\n')){ if (l.length < 5 || l[0] === '#') continue; const a = l.trim().split(' '); out.push({p: [+a[0], +a[1], +a[2]], bits: +a[3]}); } return out; }

export function makeWaves(G, points, crowd = 1, maxAlive = 70){
  const w = {st: 'wait', wave: -1, t: 0, clock: 0, orders: [], boss: null, banner: null, WAVES, maxAlive, crowd,
    get isBoss(){ return w.wave >= WAVES.length; }, get left(){ return G.enemies.length + w.orders.length; },
    reset(from = 0){ w.st = 'wait'; w.wave = from - 1; w.t = 0; w.clock = 0; w.orders.length = 0; w.boss = null; w.fallen = []; w.start = G.hero.feet.slice(); },
    tick(dt){
      w.t += dt; w.clock += dt; const h = G.hero;
      if (w.st === 'wait'){ if (w.t > 3.5 || (w.t > 1.2 && flat(sub(h.feet, w.start)) > 5)) w.next(); }
      else if (w.st === 'break'){ if (w.t > BREAK) w.next(); }
      else if (w.st === 'fight'){ open(); born(); strays(dt); if (w.isBoss && w.boss && w.boss.dead){ w.st = 'fall'; w.t = 0; w.fallT = 1.1; w.orders.length = 0; w.fallen = G.enemies.filter(e => !e.dead).sort((a, b) => len(sub(b.p, HIVE_AT)) - len(sub(a.p, HIVE_AT))); return; } if (!w.orders.length && !G.enemies.length && w.t > 1) cleared(); }
      else if (w.st === 'fall'){ w.fallT -= dt; if (w.fallT <= 0){ w.fallT = 0.07; while (w.fallen.length){ const e = w.fallen.pop(); if (!e.dead){ e.kill(); break; } } if (!w.fallen.length && !G.enemies.length){ w.st = 'won'; w.t = 0; G.onWin(); } } }
    },
    next(){
      w.wave++; w.st = 'fight'; w.t = 0; w.clock = 0; w.orders.length = 0; centers.length = 0; used.clear(); const c = w.isBoss ? BOSS_CROWD : WAVES[w.wave], many = n => n <= 0 ? 0 : Math.max(1, Math.round(n * w.crowd)); let nP = many(c[0]); const all = nP; let packs = 0;
      while (nP > 0){ let n = Math.min(nP, 3 + Math.floor(Math.random() * 4)); if (nP - n < 3) n = nP; pack(n, packs * 4.5 < all / 3, range(0, 4.5)); nP -= n; packs++; }
      for (let i = 0; i < many(c[1]); i++) single('agnec', 24, 100, range(0.8, 5)); for (let i = 0; i < c[2]; i++) single('giant', 35, 110, range(2, 6)); for (let i = 0; i < many(c[3]); i++) single('mage', 28, 85, range(1.5, 6)); for (let i = 0; i < many(c[4]); i++) single('archer', 24, 90, range(1, 6));
      if (w.isBoss) w.orders.push({kind: 'hive', p: HIVE_AT, at: 1.2}); const names = ['Послушники', 'Агнцы', 'Исполины', 'Маги', 'Лучники'], ro = c.map((n, i) => n ? names[i] + ' ' + (i === 2 ? n : many(n)) : '').filter(Boolean).join(' · ');
      G.onWave(w.wave, w.isBoss, ro); G.hero.addShake(w.isBoss ? 0.6 : 0.35);
    }};
  const centers = [], used = new Set();
  function cleared(){ const h = G.hero; if (h.alive) h.restore(); if (G.city) G.city.refill(); w.st = 'break'; w.t = 0; G.onCleared(w.wave); }
  // точка появления: на улице — только уличные; если герой в метро — сначала метро, в запас улица (Послушники сбегут по лестнице сами)
  const DEEP = -1.2, deep = () => G.hero.feet[1] < DEEP;
  function pick(bits, r0, r1, strict = false){
    const h = G.hero.feet, dn = deep(); if (dn) r0 *= 0.55; let best = -1, bs = -1;
    for (let pass = 0; pass < (strict ? 1 : 2) && best < 0; pass++) for (let i = 0; i < (strict ? 160 : 60); i++){
      const k = Math.floor(Math.random() * points.length), P = points[k]; if (!(P.bits & bits) || used.has(k) || G.cars && G.cars.covers(P.p)) continue; const u = P.p[1] < DEEP; if (dn ? !u && pass === 0 && r1 < 100 && !(bits & 8) : u) continue;
      const d = flat(sub(P.p, h)); if (d < r0 || (pass === 0 && d > r1)) continue; let s = 70; for (const c of centers) s = Math.min(s, flat(sub(P.p, c))); s += Math.random() * 6; if (s > bs){ bs = s; best = k; }
    } return best; }
  function single(kind, r0, r1, at){ const k = pick(INFO[kind][3], r0, r1); if (k < 0) return; used.add(k); centers.push(points[k].p); w.orders.push({kind, p: points[k].p, at}); }
  function pack(n, near, at){ const k = pick(1, near ? 18 : 30, near ? 55 : 400); if (k < 0) return; const c = points[k].p; centers.push(c); for (let m = 0; m < n; m++){ let b = -1, bd = 14; for (let i = 0; i < points.length; i++){ if (used.has(i) || G.cars && G.cars.covers(points[i].p)) continue; const d = flat(sub(points[i].p, c)) + (Math.abs(points[i].p[1] - c[1]) > 2 ? 99 : 0); if (d < bd){ bd = d; b = i; } } if (b < 0) break; used.add(b); w.orders.push({kind: 'pawn', p: points[b].p, at: at + m * 0.13}); } }
  function open(){
    let n = 0, wait = 0; for (const o of w.orders) if (o.opened) wait++; const h = G.hero.feet;
    for (const o of w.orders){ if (n >= 3) break; if (o.opened || w.clock < o.at) continue; if (o.kind !== 'hive' && G.enemies.length + wait >= w.maxAlive) continue; const I = INFO[o.kind]; if (o.kind !== 'hive' && flat(sub(o.p, h)) < 11){ const k = pick(I[3], 20, 80); if (k >= 0){ used.add(k); o.p = points[k].p; } }
      o.opened = true; o.born = w.clock + E.PORTAL_OUT; n++; wait++; const p = o.p, sd = Math.random() * 90, d = flat(sub(p, h)); G.fx.play(E.PORTAL_T, (b, t) => E.portal(b, p, t, I[0], I[1], sd, I[2])); if (d < 60) G.sfx.play(o.kind === 'pawn' ? 'portal' : 'portalbig', p, o.kind === 'pawn' ? 0.45 : 0.8, range(0.92, 1.1), 0.05); }
  }
  function born(){ let n = 0; for (let i = 0; i < w.orders.length && n < 2; i++){ const o = w.orders[i]; if (!o.opened || w.clock < o.born) continue; w.orders.splice(i--, 1); n++; make(o); } }
  // заблудился: последние враги, которые долго далеко и не видят героя, уходят в круг и выходят ближе — искать их по всей карте не надо. Кто уже ползает — истекает кровью
  let look = 0, quiet = 0;
  function strays(dt){
    look -= dt; if (look > 0) return; look = 1; if (!G.hero.alive) return; const h = G.hero, dn = deep(); let moved = 0;
    quiet = h.hurtT > 0 || G.enemies.some(e => G.t - (e.lastHurt ?? -9) < 1.6) ? 0 : quiet + 1; const dull = quiet > 25;                 // полминуты никто никого не бьёт — пора свести
    for (const e of G.enemies.slice()){
      if (moved >= 3) break; if (e.dead || e.boss || e.rising || e.guard && e.kind !== 'archer') continue; const down = e.low || e.ground, air = e.flying && !down;
      let stuck = false; if (!down && w.left <= 14){ if (!e.stay || flat(sub(e.p, e.stay)) > 2.5 || G.rays.clear(e.eye, h.chest)){ e.stay = e.p.slice(); e.idle = 0; } else stuck = ++e.idle > 20; }                                             // двадцать секунд топчется на месте и не видит героя — к нему отсюда не пройти
      if (!stuck && !down && (e.cast || !['chase', 'engage', 'idle', 'fly'].includes(e.st)) && !(e.lost > 14)) continue;
      const d = flat(sub(e.p, h.feet)), ed = e.p[1] < DEEP, cut = dn !== ed && !G.nav.reach(e.p[0], e.p[2], e.mask, e.p[1]);        // герой в метро, а этому туда не пролезть (или наоборот)
      if (stuck) e.lost = 15; else if (air || down){ if (w.left > 8 && !cut) continue; e.lost = G.rays.clear(e.eye, h.chest) ? 0 : (e.lost || 0) + (dull || cut ? 2 : 1); if (down){ if (e.lost > 24) e.lost2 = true; continue; } if (e.lost < 16) continue; } else if (cut) e.lost = (e.lost || 0) + 1.7; else if (w.left > 8) continue; else if (dull && !G.rays.clear(e.eye, h.chest)) e.lost = 15; else e.lost = d > 60 || (d > 26 && !G.rays.clear(e.eye, h.chest)) ? (e.lost || 0) + 1 : Math.max(0, (e.lost || 0) - 2);
      if (e.lost < 9) continue; const kind = e.giant ? 'giant' : e.kind, ey = e.height * 0.8; let k = -1; for (let i = 0; i < 14; i++){ const q = pick(INFO[kind][3], 14, dn ? 45 : e.lost > 16 ? 75 : 38, true); if (q < 0) break; k = q; if (G.rays.clear(add(points[q].p, UP, ey), h.chest)) break; } if (k < 0) continue; moved++;      // лучше туда, откуда видно героя
      const p = e.p.slice(), sd = Math.random() * 90, I = INFO[kind]; G.fx.play(E.PORTAL_T, (b, t) => E.portal(b, p, t, I[0], I[1], sd, I[2])); w.orders.push({kind, p: points[k].p, at: 0, hp: e.hp, rage: e.enraged, cut: e.cut ? {ready: true, cut: 1, L: e.L, lim: e.lim, stumps: e.stumps, vols: e.vols} : null}); e.remove(false);
    }
  }
  // лучник появляется в воздухе: не в стене и не в козырьке
  function make(o){ const h = G.hero.feet, yaw = Math.atan2(h[0] - o.p[0], h[2] - o.p[2]); let e; if (o.kind === 'pawn'){ e = new Pawn(G, o.p, yaw); e.emerge(2.2, 0.5); } else if (o.kind === 'agnec' || o.kind === 'giant'){ const g = o.kind === 'giant'; e = new Agnec(G, o.p, yaw, g); e.emerge((g ? 4.5 : 3) + 0.3, g ? 0.95 : 0.7); } else if (o.kind === 'mage'){ e = new Mage(G, o.p, yaw); e.emerge(4.3, 0.75); } else if (o.kind === 'archer'){ e = new Archer(G, add(o.p, UP, range(3.5, 6)), yaw); for (let i = 0; i < 16 && G.rays.check(e.center, 1); i++) e.p = add(o.p, [range(-2, 2), range(1, 8), range(-2, 2)]); e.emerge(11, 0.85); } else { e = w.boss = new Hive(G, o.p, yaw); e.emerge(7, 1.6); G.onBoss(e); } if (o.hp){ e.hp = o.hp; if (o.rage && e.enrage) e.enrage(); if (o.cut) Object.assign(e, o.cut); } return e; }
  w.make = make; return w;
}

// ---------------------------------------------------------------- лечилки
// Выпадают из убитых, подпрыгивают, висят над полом. Ближе 6 м тянутся к герою, если он ранен; живут 16 с, под конец мигают.
export const ORB = {HP: 8, PULL: 6, TAKE: 1.1, LIFE: 16};
export function makeOrbs(G){
  const list = [], o = {list,
    add(p, v){ if (list.length > 60) list.shift(); list.push({p: p.slice(), v, t: 0, seed: Math.random() * 90, rest: false, pull: 0}); },
    burst(p, n){ for (let i = 0; i < n; i++){ const a = Math.random() * 6.28, s = range(1.5, 4); o.add(p, [Math.cos(a) * s, range(3, 6), Math.sin(a) * s]); } },
    drop(e){ const [n, k] = e.orbs; if (Math.random() < k) o.burst(e.center, n); },
    tick(dt){
      const h = G.hero, c = [h.feet[0], h.feet[1] + 0.9, h.feet[2]], need = h.alive && h.hp < h.max - h.hard - 0.01;
      for (let i = list.length - 1; i >= 0; i--){
        const q = list[i]; q.t += dt; if (q.t > ORB.LIFE){ list.splice(i, 1); continue; } const d = sub(c, q.p), l = len(d);
        if (need && q.t > 0.35 && l < ORB.PULL + q.pull * 3){ q.pull = Math.min(3, q.pull + dt * 3.5); q.rest = false; const s = 5 + 14 * q.pull, k = Math.min(1, dt * 9); for (let j = 0; j < 3; j++) q.v[j] += (d[j] / l * s - q.v[j]) * k; if (l < ORB.TAKE + Math.min(0.5, s * dt)){ list.splice(i, 1); h.hard = Math.max(0, h.hard - ORB.HP * 0.5); h.heal(ORB.HP); G.sfx.play('orb', null, 0.75, range(0.95, 1.12), 0.03); G.stat('orb'); const p = q.p.slice(), sd = q.seed; G.fx.play(0.35, (b, t) => E.sparks(b, p, UP, t, 0.35, sd, 8, 3, PAL.ice, 1, 4)); continue; } q.p = add(q.p, q.v, dt); continue; }
        q.pull = Math.max(0, q.pull - dt * 2); if (q.rest) continue; q.v[1] -= 15 * dt; const s = len(q.v) * dt; if (s > 1e-5){ const w = G.rays.ray(q.p, q.v.map(x => x * dt / s), s + 0.02, 0.2); if (w){ const n = w.n, vn = q.v[0] * n[0] + q.v[1] * n[1] + q.v[2] * n[2]; if (vn < 0) for (let j = 0; j < 3; j++) q.v[j] = (q.v[j] - n[j] * vn) * 0.7 - n[j] * vn * 0.45; if (n[1] > 0.6 && Math.abs(q.v[1]) < 1.1){ q.rest = true; q.v = [0, 0, 0]; } continue; } } q.p = add(q.p, q.v, dt); if (q.p[1] < -30) list.splice(i, 1);
      }
    },
    draw(b, time){
      for (const q of list){ const far = len(sub(q.p, b.cam)); if (far > 70) continue; const bl = q.t > ORB.LIFE - 3.5 ? 0.35 + 0.65 * Math.abs(Math.sin(q.t * 7)) : 1, g = smooth(q.t / 0.25) * bl, p = [q.p[0], q.p[1] + 0.28 + Math.sin(time * 2.6 + q.seed) * 0.07, q.p[2]], pu = 1 + 0.08 * Math.sin(time * 6 + q.seed), A = [0.86, 0.97, 1], B = [0.10, 0.45, 1];
        q.show = g; q.at = p; b.sprite(p, 1.15 * pu, E.K.GLOW, 0, 0, 0.62 * g, B, B); if (far < 26){ for (let i = 0; i < 3; i++){ const a = time * (2.2 + i * 0.5) + q.seed + i * 2.09, r = 0.33; b.spark([p[0] + Math.cos(a) * r, p[1] + Math.sin(a * 1.3) * 0.14, p[2] + Math.sin(a) * r], [-Math.sin(a), 0, Math.cos(a)], 0.14, 0.010, 1 - g, A, B); } }
        if (q.pull > 0.1) b.spark(p, q.v.map(x => x / (len(q.v) || 1)), 0.5, 0.05, 0.2, A, B, 0.9); }
    },
    clear(){ list.length = 0; }};
  return o;
}
