// Сборка боя: мир, герой, враги, оружие, группы врагов, очки. Без three.js — этим же файлом играет проверочный бот.
import {K, makeWorld, newState, step} from '../map/phys.js';
import {makeRays} from './world.js';
import {makeNav} from './nav.js';
import {makeKinds} from './kinds.js';
import {hiveKind} from './hive.js';
import {makeFx, E} from './fx.js';
import {makeGore} from './gore.js';
import {makeHero, add, sub, len, norm, cross, flat, clamp} from './combat.js';
import {makeWaves, makeOrbs, parsePoints} from './waves.js';
import {makeWeapons} from './weapons.js';
import {makeCasings} from './casings.js';
import {makeCity} from './city.js';
import {makeCars} from './cars.js';
import {makeLimbs} from './limbs.js';
import {makeDeaths} from './deaths.js';
import {makeChain, makeSlam} from './chain.js';

// Сложность: урон по герою и толпа
export const DIFF = [{n: 'ЛЕГКО', dmg: 0.5, crowd: 0.7}, {n: 'НОРМА', dmg: 0.8, crowd: 0.9}, {n: 'ЖЕСТЬ', dmg: 1, crowd: 1}];
const RANKS = [[0, 'D', 'ДРЕМОТА'], [260, 'C', 'СКОЛ'], [620, 'B', 'ТРЕЩИНА'], [1100, 'A', 'РАСКОЛ'], [1800, 'S', 'ОСКВЕРНЕНИЕ'], [2800, 'SS', 'БОЙНЯ'], [4200, 'SSS', 'ИКОНОБОРЕЦ']];

/** data: {boxes, meta, nav, spawn (текст), glbs: {pawn, agnec, mage, archer, hive}}; ui — чем показывать и чем звучать. */
export function createGame(data, ui = {}){
  const W = data.world || makeWorld(data.boxes, data.meta.lifts || [], data.meta.pads || []), kinds = makeKinds(data.glbs); kinds.hive = hiveKind(data.glbs.hive); const at = data.meta.player || [0, 5.2, -108, 0];
  const S = newState(at[0], at[1] + 0.1, at[2], (at[3] || 0) * Math.PI / 180), qMelee = [-99, -99, -99], qRanged = [-99, -99, -99];
  const G = {wheel: false, t: 0, frame: 0, rdt: 0, dt: 0, scale: 1, hit: 0, nextId: 1, enemies: [], shots: [], waves2: [], walls: [], kinds, rays: makeRays(W), nav: makeNav(data.nav, data.under), fx: makeFx(), gore: null, sfx: ui.sfx || {play(){}, tick(){}}, frozen: false, over: false, coarse: !!ui.coarse, diff: DIFF[1], view: ui.view || {muzzle: i => add(add(add(G.hero.eye, G.hero.fwd, 0.6), G.hero.right, i ? 0.25 : 0.18), [0, 1, 0], -0.15), launch: i => add(add(G.hero.eye, G.hero.fwd, 0.5), G.hero.right, i ? 0.2 : -0.2), kick(){}},
    stats: {kills: 0, shots: 0, dmg: 0, hurt: 0, orbs: 0, time: 0, by: {}}, score: 0, style: 0, styleT: 0, combo: 0, comboT: 0, feed: [], hitstop: 0};
  G.gore = makeGore(G.rays, !G.coarse); G.gore.slap = (p, kind, size, v) => { if (kind === 0 ? size < 0.17 : size < 0.2) return; G.sfx.play(kind === 0 ? 'guts' : 'shard', p, Math.min(1, v / 9) * (kind === 0 ? 0.6 : 0.3), Math.max(0.7, 1.25 - size * 1.2) * (0.92 + Math.random() * 0.16), kind === 0 ? 0.24 : 0.3); }; G.hero = makeHero(G, S); const dmg0 = G.hero.damage; G.hero.damage = (n, f, k) => dmg0(n * G.diff.dmg, f, k); G.points = parsePoints(data.spawn);
  G.turn = q => { const a = q === 'melee' ? qMelee : qRanged, win = q === 'melee' ? 0.7 : 1; let o = 0; for (let i = 0; i < 3; i++) if (a[i] < a[o]) o = i; if (G.t - a[o] < win) return false; a[o] = G.t; return true; };       // не больше трёх ударов за 0,7 с и трёх выстрелов в секунду на всю толпу
  G.marker = (weak, kill) => ui.marker && ui.marker(weak, kill);
  // ---- стиль: за что хвалят
  const addStyle = (n, txt) => { G.style = Math.min(6000, G.style + n); G.score += n; if (txt){ G.feed.unshift({txt, t: 0, n}); if (G.feed.length > 5) G.feed.pop(); } };
  G.stat = (k, v) => { const s = G.stats; if (k === 'dmg') s.dmg += v; else if (k === 'hurt'){ s.hurt += v; G.style *= 0.72; } else if (k === 'orb') s.orbs++; else if (k === 'shotdown') addStyle(90, 'СБИТ СНАРЯД'); else if (k === 'limb') addStyle(60, null);
    else if (k === 'kill'){ s.kills++; s.by[v.kind] = (s.by[v.kind] || 0) + 1; G.comboT = 2.2; G.combo++; const base = {pawn: 30, agnec: 180, mage: 220, archer: 150, hive: 1500}[v.kind] * (v.giant ? 2 : 1), air = !S.grounded, fast = Math.hypot(S.v[0], S.v[2]) > 14; const name = {agnec: v.giant ? 'ИСПОЛИН' : 'АГНЕЦ', mage: 'МАГ', archer: 'ЛУЧНИК', hive: 'ПАСТЫРЬ ПОВЕРЖЕН'}[v.kind]; addStyle(base * (air ? 1.4 : 1) * (fast ? 1.25 : 1), name ? name + (air ? ' С ЛЁТУ' : '') : null); const c = {2: 'ДВОЙНОЕ', 3: 'ТРОЙНОЕ', 4: 'ЧЕТЫРЕ', 6: 'РЕЗНЯ', 10: 'МЯСОРУБКА', 16: 'ПОТОП'}[G.combo]; if (c) addStyle(40 * G.combo, c); if (v.kind !== 'pawn') G.hitstop = Math.max(G.hitstop, v.kind === 'hive' ? 0.35 : 0.06); } };
  G.rank = () => { let r = RANKS[0]; for (const q of RANKS) if (G.style >= q[0]) r = q; const i = RANKS.indexOf(r), n = RANKS[i + 1]; return {i, l: r[1], n: r[2], k: n ? (G.style - r[0]) / (n[0] - r[0]) : 1}; };
  G.onGone = e => { const i = G.enemies.indexOf(e); if (i >= 0) G.enemies.splice(i, 1); G.guns.onGone(e); };
  for (const n of ['onWave', 'onCleared', 'onWin', 'onDeath', 'onBoss', 'onBossPhase', 'onWeapon']) G[n] = (...a) => { if (n === 'onDeath' || n === 'onWin') G.ended = true; if (ui[n]) ui[n](...a); };
  G.shells = makeCasings(G); G.limb = data.limbs ? makeLimbs(G, data.limbs) : null; G.parts = G.limb; G.deaths = makeDeaths(G); G.wallAt = i => G.walls.find(q => q.slot === i) || (G.city ? G.city.find(i) : null) || (G.cars ? G.cars.find(i) : null); G.city = makeCity(G, data.city, ui.city); G.cars = makeCars(G, data.cars, data.city ? data.city.clear : [], ui.cars); G.orbs = makeOrbs(G); G.waves = makeWaves(G, G.points, 1, G.coarse ? 46 : 70); G.chain = makeChain(G); G.guns = makeWeapons(G); G.guns.assist = G.coarse ? 0.26 : 0.07; const slam = makeSlam(G);
  G.nearSprite = (b, p, size, kind, pow, C) => { const v = sub(p, b.cam), f = cross(b.right, b.up), z = Math.abs(v[0] * f[0] + v[1] * f[1] + v[2] * f[2]), k = z > 0.2 ? 0.2 / z : 1; b.sprite(add(b.cam, v, k), size * k * 1.0, kind, kind === E.K.FLASH ? 0.2 : 0, Math.random(), pow, C[0], C[1]); };

  G.setAim = (yaw, pitch, eye) => { const h = G.hero, c = Math.cos(pitch), s = Math.sin(pitch), a = Math.sin(yaw), b = Math.cos(yaw); h.yaw = yaw; h.pitch = pitch; h.fwd = [a * c, s, b * c]; h.right = [b, 0, -a]; h.up = [-a * s, c, -b * s]; if (eye) h.eye = eye; };
  G.start = (from = 0, diff = 1) => {
    for (const e of G.enemies.slice()) e.remove(false); G.enemies.length = G.shots.length = G.waves2.length = 0; for (const w of G.walls) w.kill(); G.walls.length = 0; G.fx.clear(); G.gore.clear(); G.shells.clear(); if (G.limb) G.limb.clear(); G.city.reset(); G.cars.reset(); G.orbs.clear(); G.guns.reset(); G.chain.reset(); G.diff = DIFF[diff]; G.waves.crowd = G.diff.crowd; const n = newState(at[0], at[1] + 0.1, at[2], (at[3] || 0) * Math.PI / 180); Object.assign(S, n); G.hero.restore(); G.hero.shake = G.hero.flash = 0; G.over = false; G.ended = false; G.wheel = false; G.t = 0; qMelee.fill(-99); qRanged.fill(-99); G.stats = {kills: 0, shots: 0, dmg: 0, hurt: 0, orbs: 0, time: 0, by: {}}; G.score = G.style = G.combo = 0; G.feed.length = 0; G.hero.hurtT = 0; G.setAim(S.yaw, 0, add(S.p, [0, 1, 0], K.EYE)); G.waves.reset(from);
  };
  const enemyNear = () => { for (const e of G.enemies){ if (e.dead) continue; const dx = e.p[0] - S.p[0], dz = e.p[2] - S.p[2], r = e.radius + 1.6; if (dx * dx + dz * dz < r * r && S.p[1] < e.p[1] + e.lift + e.height + 0.6 && S.p[1] + K.H > e.p[1] + e.lift - 0.3) return true; } return false; };
  function separate(dt){                                          // враги не налезают друг на друга и расталкивают героя
    const A = G.enemies, k = Math.min(1, dt * 10); for (let i = 0; i < A.length; i++){ const a = A[i]; if (a.dead || a.flying || a.rising) continue; for (let j = i + 1; j < A.length; j++){ const b = A[j]; if (b.dead || b.flying || b.rising) continue; const dx = b.p[0] - a.p[0], dz = b.p[2] - a.p[2], m = a.radius + b.radius; if (dx > m || dx < -m || dz > m || dz < -m || Math.abs(b.p[1] - a.p[1]) > 2) continue; const l = Math.hypot(dx, dz); if (l >= m || l < 1e-4) continue; const q = (m - l) * k / l, wa = b.radius / m, wb = a.radius / m; if (a.free(a.p[0] - dx * q * wa, a.p[2] - dz * q * wa)){ a.p[0] -= dx * q * wa; a.p[2] -= dz * q * wa; } if (b.free(b.p[0] + dx * q * wb, b.p[2] + dz * q * wb)){ b.p[0] += dx * q * wb; b.p[2] += dz * q * wb; } } }
    if (!G.hero.alive) return; for (const e of A){ if (e.dead || e.flying || e.rising || S.dashT > 0) continue; const dx = S.p[0] - e.p[0], dz = S.p[2] - e.p[2], dy = S.p[1] - e.p[1], m = e.radius + K.R; if (dy < -1.5 || dy > e.height * 0.9) continue; const l = Math.hypot(dx, dz); if (l >= m || l < 1e-4) continue; const q = (m - l) * Math.min(1, dt * 14) / l; G.hero.shove(dx * q, dz * q); }
  }
  /** Один кадр. I: {mx, mz, yaw, jump, dash, slide, fire, firePress, alt, altPress, rel, chain, chainPress}; look(S, dt) ставит глаз и прицел после шага героя. */
  G.tick = (real, I, look) => {
    G.frame++; let ts = 1; if (G.guns.slow > 0) ts = G.guns.slowTo; if (G.wheel) ts = 0.1; if (G.hitstop > 0){ G.hitstop -= real; ts = Math.min(ts, 0.12); } if (G.hero.dead) ts = Math.min(ts, 0.35); G.scale += (ts - G.scale) * Math.min(1, real * (ts < G.scale ? 30 : 9)); const dt = real * G.scale; G.dt = dt; G.rdt = real; G.t += dt; if (!G.ended) G.stats.time += real;
    const a = G.hero.alive; step(S, a ? {mx: I.mx, mz: I.mz, yaw: I.yaw, jump: I.jump, dash: I.dash, slide: I.slide, enemyNear: I.jump && !S.grounded && enemyNear()} : {mx: 0, mz: 0, yaw: I.yaw, jump: false, dash: false, slide: false}, dt, W);
    if (S.dead){ S.dead = false; const p = G.safe || [at[0], at[1], at[2]]; Object.assign(S, newState(p[0], p[1] + 0.3, p[2], I.yaw), {stamina: S.stamina}); G.hero.damage(20, null, 0); } else if (S.grounded && S.p[1] > -9) G.safe = S.p.slice();
    look(S, dt); G.hero.tick(dt); if (a){ G.chain.tick(dt, I.chain, I.chainPress); G.guns.tick(dt, I); slam(); } else G.guns.tick(dt, {});
    G.nav.tick(S.p[0], S.p[2], dt, S.p[1]); G.waves.tick(dt); const ex = G.hero.eye, f = G.hero.fwd; for (const e of G.enemies.slice()){ const v = sub(e.p, ex), l = len(v), behind = v[0] * f[0] + v[1] * f[1] + v[2] * f[2] < -4; e.lod = l > 75 ? 4 : l > 45 || (behind && l > 12) ? 3 : l > 24 ? 2 : 1; e.dist = l; if (!e.gone) if (e.dying) G.deaths.step(e, dt); else e.tick(dt); }
    separate(dt); for (const s of G.shots) s.tick(dt); G.shots = G.shots.filter(s => !s.dead); for (const s of G.waves2) s.tick(dt); G.waves2 = G.waves2.filter(s => !s.dead); for (const w of G.walls) w.tick(dt); G.walls = G.walls.filter(w => !w.dead);
    G.orbs.tick(dt); if (G.limb) G.limb.tick(dt); G.shells.tick(dt); G.city.tick(dt); G.cars.tick(dt); G.gore.tick(dt); G.fx.tick(dt); if (G.comboT > 0){ G.comboT -= dt; if (G.comboT <= 0) G.combo = 0; } G.style = Math.max(0, G.style - dt * (22 + G.style * 0.055)); for (const q of G.feed) q.t += real; G.feed = G.feed.filter(q => q.t < 4);
  };
  return G;
}
