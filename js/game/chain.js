// Цепи костюма (Q): две, по одной в каждом запястье. Стена и крупный враг — летишь к ним, лёгкий враг — летит к тебе. Перенос HeroChain.cs.
// И удар героя вниз по врагам (HeroSlam.cs).
import {K} from '../map/phys.js';
import {Pawn} from './enemies.js';
import {E, PAL} from './fx.js';
import {add, sub, len, norm, dot, flat, clamp01, toward, range, lerp3, castEnemies} from './combat.js';
const UP = [0, 1, 0]; export const RANGE = 30, SPEED = 80, RECHARGE = 3, MISS = 1;

export function makeChain(G){
  const h = G.hero, S = h.S, arm = () => ({st: 'idle', charge: 1, rate: 1 / RECHARGE, aim: 0, pull: 0, wave: 0, tip: [0, 0, 0], target: [0, 0, 0], dir: [0, 0, 1], e: null, at: null, miss: true, wall: null});
  const c = {arms: [arm(), arm()], active: -1, boost: 0, block: 0, click: 0, get tethered(){ return !!S.tether; }};
  const ready = i => c.arms[i].charge >= 1 && c.arms[i].st === 'idle', from = i => G.view.launch(i);
  function shoot(){
    const i = ready(0) ? 0 : ready(1) ? 1 : -1; if (i < 0){ G.sfx.play('dry', null, 0.6, 0.8); return; } if (c.active >= 0) release(c.active);
    const a = c.arms[i], o = h.eye, d = h.fwd; Object.assign(a, {charge: 0, e: null, at: null, miss: true, wall: null, target: add(o, d, RANGE)}); const W = G.rays.ray(o, d, RANGE); let t = RANGE; if (W){ t = W.t; a.miss = false; a.target = W.p.slice(); a.wall = W.idx >= G.rays.W.n ? G.wallAt(W.idx - G.rays.W.n) : null; }
    const L = castEnemies(G, o, d, t, G.coarse ? 0.9 : 0.5).filter(x => x.e); if (L.length){ a.e = L[0].e; a.miss = false; a.target = L[0].p; a.at = a.e.attach(L[0].p); }
    a.rate = 1 / (a.miss ? MISS : RECHARGE); a.st = 'fly'; a.wave = 1; a.aim = Math.max(a.aim, 0.6); a.tip = from(i); a.dir = norm(sub(a.target, a.tip)); c.active = i; c.block = 0; G.sfx.play('chainshot', null, 0.9, range(0.95, 1.08)); h.addShake(0.12);
  }
  function release(i){ const a = c.arms[i]; if (a.st === 'self') S.tether = null; if (a.st === 'reel' && a.e) a.e.chainFree(); if (['fly', 'self', 'reel'].includes(a.st)){ a.st = 'back'; a.wave = 0.7; } if (c.active === i) c.active = -1; }
  function bite(i, a){
    G.sfx.play('chainhit', a.tip, 1, range(0.9, 1.05)); if (a.e){ a.e.hit({amount: 5, point: a.tip, dir: a.dir, kind: 'bullet'}, 1, false); if (a.e.dead){ release(i); return; } if (a.e.chainLight){ a.st = 'reel'; return; } } else { G.fx.sparks(a.tip, a.dir.map(x => -x), [1, 0.8, 0.5], 7, 6); G.gore.puff(a.tip, 0.15, 0.8, [0.5, 0.46, 0.42], 0.5, 0.4, a.dir.map(x => -x * 0.6)); G.gore.mark(a.tip, a.dir.map(x => -x), 0.3, 1); }
    a.st = 'self'; c.block = 0; const p = a.e ? a.e.chainAnchor : a.target; S.tether = p.slice(); S.slam = false; S.sliding = false; S.dashT = 0; S.airJumps = K.AIRJUMPS; S.wallJumps = 0; S.clingT = 0;
  }
  c.tick = (dt, held, press) => {
    c.boost -= dt; const can = h.alive && !G.frozen; if (c.active >= 0 && !(can && held)) release(c.active); if (can && press) shoot();
    c.arms.forEach((a, i) => {
      if (a.st === 'idle' || a.st === 'back') a.charge = Math.min(1, a.charge + a.rate * dt); if (a.st !== 'back' && a.st !== 'idle'){ if (a.e){ if (a.e.gone || a.e.dead) release(i); else a.target = a.e.world(a.at); } else if (a.wall && a.wall.dead) release(i); }
      if (a.st === 'fly'){ const t = sub(a.target, a.tip), l = len(t), s = SPEED * dt; a.wave = toward(a.wave, 0.35, dt * 1.5); if (l > s){ a.dir = t.map(x => x / l); a.tip = add(a.tip, a.dir, s); } else { a.tip = a.target.slice(); if (a.miss) release(i); else bite(i, a); } }
      else if (a.st === 'self'){
        a.tip = a.target.slice(); a.wave = toward(a.wave, 0, dt * 6); if (!S.tether){ a.st = 'back'; a.wave = 0.7; if (c.active === i) c.active = -1; return; } const p = a.e ? a.e.chainAnchor : a.target; S.tether = p.slice(); const ch = add(S.p, UP, 1.1), v = sub(p, ch), d = len(v);
        if (a.e){ if (d < 8.4 + a.e.radius) c.boost = 0.3; if (d < a.e.radius + 1.7){ S.tether = null; for (let k = 0; k < 3; k++) S.v[k] *= 0.25; S.v[1] = Math.max(S.v[1], 7); S.grounded = false; S.coyote = 0; S.airSlide = true; a.st = 'back'; if (c.active === i) c.active = -1; return; } }
        if (d > 1.6 && G.rays.ray(ch, v.map(x => x / d), d - 0.6)) c.block += dt; else c.block = 0; if (c.block > 0.35) release(i); rattle(dt);
      } else if (a.st === 'reel'){ a.tip = a.target.slice(); a.wave = toward(a.wave, 0, dt * 6); const f = norm([h.fwd[0], 0, h.fwd[2]]), hold = add(add(h.eye, f, 0.4), UP, -0.5); if (!a.e || a.e.chainPull(hold, dt)) release(i); rattle(dt); }
      else if (a.st === 'back'){ const t = sub(from(i), a.tip), l = len(t), s = SPEED * 1.15 * dt + 0.02; a.wave = toward(a.wave, 0.2, dt * 2); if (l <= s + 0.15){ a.st = 'idle'; a.e = null; G.sfx.play('clank', null, 0.25, 1.9); } else a.tip = add(a.tip, t.map(x => x / l), s); }
      const out = ['fly', 'self', 'reel'].includes(a.st); a.aim = toward(a.aim, out ? 1 : 0, dt * (out ? 14 : 4.5)); a.pull = toward(a.pull, a.st === 'reel' ? 1 : a.st === 'self' ? 0.45 : 0, dt * 7);
    });
  };
  function rattle(dt){ c.click -= dt; if (c.click > 0) return; c.click = 0.17; G.sfx.play('reel', null, 0.35, range(0.92, 1.08)); }
  c.reset = () => { c.arms.forEach((a, i) => { release(i); Object.assign(a, arm()); }); c.active = -1; S.tether = null; };
  return c;
}

export function makeSlam(G){
  const h = G.hero, S = h.S, hit = new Set(); let was = false, top = 0; const power = m => Math.min(100, 40 + 3 * m);
  function through(m){
    for (const e of G.enemies.slice()){ if (e.dead || hit.has(e)) continue; const c = e.center, d = [c[0] - S.p[0], c[1] - S.p[1] - 0.9, c[2] - S.p[2]]; if (Math.hypot(d[0], d[2]) > e.radius + 0.75 || Math.abs(d[1]) > e.height * 0.55 + 1.1) continue; hit.add(e);
      e.hit({amount: power(m), point: [S.p[0], c[1], S.p[2]], dir: [0, -1, 0], kind: 'heavy', by: 'slam'}, 1, false); if (e.dead){ for (let k = 0; k < 7; k++){ const a = k * 0.9; G.gore.spray(add(S.p, UP, 0.25), [Math.cos(a), 0.25, Math.sin(a)], 6, 8, 0.3, 0.05, 1.2); } G.sfx.play('squash', null, 1, range(0.92, 1.08)); } else e.launch(0, [0, 0, 0]); }
  }
  const near = (e, r) => !e.rising && !e.flying && e.p[1] - S.p[1] > -1.6 && e.p[1] - S.p[1] < 2 && flat(sub(e.p, S.p)) < r + e.radius;
  return () => {
    const ev = S.events, p = S.p.slice(); if (S.slam){ if (!was){ hit.clear(); top = p[1]; } was = true; through(Math.max(0, top - p[1])); }
    if (ev.includes('slamland')){ if (!was) hit.clear(); through(S.slamH); const k = clamp01(S.slamH / 14), r = 3 + 2 * k, sd = Math.random() * 90, R = 3.5 + 4 * k; G.fx.play(1.3, (b, t) => E.slam(b, p, t, R, 0.4, sd, PAL.ember, 0.85 + 0.35 * k)); G.shells.push(p, r + 2, 3.5 + 2.5 * k); G.sfx.play('slamland', null, 0.8 + 0.2 * k, 1.05 - 0.15 * k); for (let i = 0; i < 8; i++){ const a = i * Math.PI / 4, d = [Math.cos(a), 0, Math.sin(a)]; G.gore.puff(add(add(p, d, 1.1), UP, 0.15), 0.5, 1.8 + k, [0.45, 0.4, 0.37], 0.55, 0.6, [d[0] * 3, 0.7, d[2] * 3]); }
      for (const e of G.enemies.slice()){ if (e.dead || hit.has(e) || !near(e, r)) continue; hit.add(e); const a = norm([e.p[0] - p[0], 0, e.p[2] - p[2]]), light = e instanceof Pawn; e.hit({amount: light ? 5 : power(S.slamH) * 0.5, point: e.center, dir: a, kind: 'bullet', by: 'slam'}, 1, false); if (light && !e.dead) e.launch(9.5 + 3.5 * k, a.map(x => x * 2.5)); } }
    if (ev.includes('slamwave')){ const k = clamp01(S.slamH / 14), r = 6 + 2 * k, sd = Math.random(); G.fx.play(0.45, (b, t) => b.decal(add(p, UP, 0.08), 1 + r / 0.86 * (t / 0.45), E.K.RING, t / 0.45, sd, 1.1, PAL.ember[0], PAL.ember[1], 0.7)); G.sfx.play('slamwave', null, 0.7, 1); for (const e of G.enemies) if (!e.dead && e instanceof Pawn && near(e, r)) e.launch(12, norm([e.p[0] - p[0], 0, e.p[2] - p[2]]).map(x => x * 2)); }
    if (!S.slam) was = false;
  };
}
