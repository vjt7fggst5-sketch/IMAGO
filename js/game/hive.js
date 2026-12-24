// ПАСТЫРЬ — босс. Фаза 1: висит над площадью, 800 здоровья скорлупы, каждая треть откалывает кусок. Фаза 2: 1600, летает и бьёт подряд. Перенос HiveMind.cs.
import {A, hover1, hover2, temples, armUp, hit, transition, lean, act, ROCK_AT} from '../anim/hive-anim.js';
import {makeSkel} from './skel.js';
import {SMALL} from './nav.js';
import {E, PAL} from './fx.js';
import {Enemy, Pawn} from './enemies.js';
import {add, sub, dot, len, norm, flat, clamp01, range, smooth, Shot, Shockwave, segSegDist} from './combat.js';
const UP = [0, 1, 0]; export const SHELL_HP = 800, FLESH_HP = 1600;
// Атаки: длительность в фазах 1 и 2, урон, перезарядка (фаза 1, фаза 2). Каждую видно заранее: луч — тонкой линией и чертой на полу, хлопок — разведёнными руками, камни — пока висят, копья — кругами, падение — комком и криком.
export const ACT = {
  temples: {dur: [2.6, 1.5], cd: [5, 3]}, up: {dur: [1.9, 1.05], cd: [6.5, 0]},
  beam: {dur: [3.3, 2.7], cd: [8, 5], d: [18, 16], range: 46}, clap: {dur: [2.0, 1.5], cd: [9, 6], d: [22, 20], range: 26},
  rocks: {dur: [4.6, 3.8], cd: [12, 9], d: [16, 16], range: 44}, rain: {dur: [2.6, 2.6], cd: [99, 7], d: [22, 22], range: 40}, dive: {dur: [2.9, 2.9], cd: [99, 7], d: [26, 26], range: 26},
};
const BEAM = {from: 0.40, to: 0.80, half: 6.5, r: 0.55}, RAIN = {n: 7, r: 1.55, wait: 0.85, step: 0.14}, DIVE = {go: 0.27, end: 0.52, v: 36};

export function hiveKind(glb){
  const S = makeSkel(glb), v = [], L = (a, b, r) => v.push({a: S.pt(a), b: S.pt(b), r, mult: 1, weak: false}); v.push({a: S.pt('Hips'), b: S.pt('Chest', [0, 0.15, 0]), r: 0.32, mult: 1, weak: false});
  for (const s of ['L', 'R']){ L('UpperArm_' + s, 'ForeArm_' + s, 0.11); L('ForeArm_' + s, 'Hand_' + s, 0.1); L('Thigh_' + s, 'Shin_' + s, 0.13); L('Shin_' + s, 'Foot_' + s, 0.11); } v.push({a: S.pt('Head', A.BALL_C), b: null, r: 0.42, mult: 1.5, weak: true});
  const shells = glb.json.nodes.filter(n => (n.name || '').startsWith('Shell')).map(n => ({chunk: n.extras && n.extras.chunk !== undefined ? n.extras.chunk : -1, dir: norm((n.extras && n.extras.dir) || [0, 1, 0]), name: n.name}));
  return {S, vols: v, bound: 2.6, shells, head: S.pt('Head', A.BALL_C), chest: S.pt('Chest'), tipL: S.pt('Index_L', A.TIPS.Index_L), tipR: S.pt('Index_R', A.TIPS.Index_R)};
}
const blend = (P, Q, k) => { if (k <= 0) return P; const o = {...P}; for (const n in Q){ const a = P[n] || [0, 0, 0], b = Q[n]; o[n] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; } return o; };
const addP = (P, D) => { for (const n in D){ const a = P[n] || [0, 0, 0], d = D[n]; P[n] = [a[0] + d[0], a[1] + d[1], a[2] + d[2]]; } return P; };

export class Hive extends Enemy {
  constructor(G, pos, yaw){
    super(G, 'hive', add(pos, UP, 1.6), yaw); Object.assign(this, {title: 'ПАСТЫРЬ', hp: SHELL_HP + FLESH_HP, max: SHELL_HP + FLESH_HP, radius: 0.6, height: 3.1, boss: true, flying: true, orbs: [14, 1], blood: 1.4}); this.anchor = this.p.slice(); this.phase = 1; this.chunks = 0; this.trans = -1; this.w2 = 0; this.hitT = 99; this.atk = null; this.gap = 1.5; this.cd = {temples: 2, up: 4, beam: 6, clap: 3, rocks: 9, rain: 1.5, dive: 3}; this.last = ''; this.spears = []; this.t = 0; this.v = [0, 0, 0]; this.fa = 0; this.fr = 12; this.falt = 6; this.repick = 0; this.guards = []; this.open = [0, 0, 0]; this.goal = [0, 0, 0]; this.all = 0; this.shells = this.K.shells.map((s, i) => ({...s, i, broken: false, at: -1})); this.debris = []; this.glow = 0;
    this.poseNow(0); G.fx.tie(() => !this.gone, (b, t) => this.draw(b, t));
  }
  get center(){ return this.world(this.K.chest); }
  get eye(){ return this.world(this.K.head); }
  get headForAll(){ return true; }
  get chainAnchor(){ return this.eye; }
  modify(H, d, weak){ if (this.trans >= 0) return 0; if (this.exposed > 0) return Math.min(d * (weak ? 1.15 : 1), this.phase === 1 ? Math.max(0, this.hp - FLESH_HP) : 1e9); if (this.phase === 1) return Math.min(weak ? d : d * 0.35, Math.max(0, this.hp - FLESH_HP)); return weak ? d : d * 0.5; }
  onAlert(){ this.G.sfx.play('bossvoice', this.eye, 1, 1); }
  onHurt(){ if (this.phase !== 1 || this.trans >= 0) return; while (this.chunks < 3 && SHELL_HP + FLESH_HP - this.hp >= (this.chunks + 1) * SHELL_HP / 3 - 0.01) this.breakChunk(); }
  breakChunk(){
    const G = this.G, e = this.eye; for (const s of this.shells) if (s.chunk === this.chunks) this.breakShell(s, 1); this.goal[this.chunks] = 1; this.chunks++; this.atk = null; G.sfx.play('shellcrack', e, 1, 1); G.gore.spray(e, UP, 40, 7, 0.9, 0.055, 1.2); G.gore.puff(e, 0.4, 2, [0.42, 0.02, 0.02], 0.85, 0.8, [0, 0.6, 0]); G.orbs.burst(e, 4); G.hero.addShake(0.35);
    if (this.chunks === 3){ this.trans = 0; this.hitT = 99; this.invul = true; this.hp = FLESH_HP; for (const s of this.shells) if (s.chunk < 0) s.at = 0.10 + (1 - s.dir[1]) * 0.14 + Math.random() * 0.12; G.sfx.play('bossscream', e, 1, 1); G.onBossPhase(2); } else this.hitT = 0;
  }
  breakShell(s, power){ if (s.broken) return; s.broken = true; const S = this.K.S, o = S.idx.Head * 12, m = this.M, x = s.dir, d = [m[o] * x[0] + m[o + 1] * x[1] + m[o + 2] * x[2], m[o + 4] * x[0] + m[o + 5] * x[1] + m[o + 6] * x[2], m[o + 8] * x[0] + m[o + 9] * x[1] + m[o + 10] * x[2]], C = Math.cos(this.yaw), q = Math.sin(this.yaw), w = [-C * d[0] + q * d[2], d[1], q * d[0] + C * d[2]], k = 2.4 + Math.random() * 2 * power, e = this.eye;
    this.debris.push({i: s.i, M: this.M.slice(o, o + 12), yaw: this.yaw, p: [this.p[0], this.p[1] + this.lift, this.p[2]], v: [w[0] * k + range(-0.6, 0.6) + this.v[0] * 0.5, w[1] * k + range(1.6, 3.2), w[2] * k + range(-0.6, 0.6) + this.v[2] * 0.5], ax: norm([range(-1, 1), range(-1, 1), range(-1, 1)]), w: range(4, 11), a: 0, t: 0, c: add(e, w, 0.3), d: [0, 0, 0]}); }
  poseNow(dt){
    this.t += dt; const t = this.t; let P, off; if (this.trans >= 0) [P, off] = transition(this.trans, t); else { const [P1, o1] = hover1(t), [P2, o2] = hover2(t); P = blend(P1, P2, this.w2); off = [0, 1, 2].map(i => o1[i] + (o2[i] - o1[i]) * this.w2); }
    let k = 0; if (this.atk){ const u = this.atk.t / this.atk.dur, up = this.atk.type === 'up' ? 0.16 : 0.2; k = u < up ? smooth(u / up) : u > 0.7 ? smooth((1 - u) / 0.3) : 1; if (this.atk.type === 'temples' || this.atk.type === 'up') P = blend(P, this.atk.type === 'temples' ? temples(this.w2) : armUp(this.w2, this.atk.side), k); else { P = act(this.atk.type, u, this.w2, this.atk.side, t, P); k = smooth(u / 0.14) * (1 - smooth((u - 0.86) / 0.14)); if (this.atk.type === 'dive') off = [off[0], off[1] - 1.1 * smooth((u - 0.2) / 0.1) * (1 - smooth((u - 0.84) / 0.16)), off[2]]; } } this.glow = this.atk ? clamp01((k - 0.6) / 0.4) : 0;
    if (this.trans < 0){ P = addP({...P}, hit(this.hitT)); if (this.phase === 2){ const C = Math.cos(this.yaw), S = Math.sin(this.yaw), v = this.v; let l = [-C * v[0] + S * v[2], v[1], S * v[0] + C * v[2]]; const m = len(l); if (m > 4) l = l.map(x => x * 4 / m); addP(P, lean(l[0], l[1], l[2])); } }
    this.poser.set(P, off, dt); this.M = this.poser.M;
  }
  animate(dt){ this.feel(dt); this.poseNow(dt); }
  tick(dt){
    for (let i = this.debris.length - 1; i >= 0; i--) this.fly1(this.debris[i], dt, i); if (!this.base(dt)){ this.animate(dt); return; } const G = this.G, h = G.hero, to = sub(h.feet, this.p), dist = flat(to); this.hitT += dt;
    if (!this.alerted && h.alive){ this.seen = this.sees(55) ? this.seen + dt : 0; if (this.seen > 0.4 || dist < 20) this.alert(); }
    if (this.trans >= 0){
      this.trans += dt; for (const s of this.shells) if (!s.broken && s.at >= 0 && this.trans >= s.at) this.breakShell(s, 1.3); if (this.trans < 0.7 && Math.random() < dt * 40) G.gore.spray(this.eye, norm([range(-1, 1), range(0, 1), range(-1, 1)]), 6, 7, 0.5, 0.05); this.all = smooth((this.trans - 0.12) / 0.55); this.w2 = smooth((this.trans - 0.9) / 1.3);
      if (this.trans >= A.TRANS_T){ this.trans = -1; this.phase = 2; this.w2 = 1; this.invul = false; this.gap = 0.6; for (const e of G.enemies) if (e instanceof Pawn){ e.frenzy = true; e.guard = null; e.alert(); } this.fa = Math.atan2(this.p[2] - h.feet[2], this.p[0] - h.feet[0]); G.sfx.play('bossvoice', this.eye, 1, 1.25); }
    }
    for (let k = 0; k < 3; k++) this.open[k] += (this.goal[k] - this.open[k]) * Math.min(1, dt * 7);
    for (const k in this.cd) this.cd[k] -= dt; this.exposed = Math.max(0, (this.exposed || 0) - dt); this.tickSpears(dt);
    if (this.atk){ const a = this.atk; a.t += dt; const u = a.t / a.dur; if (a.type === 'temples' || a.type === 'up'){ if (!a.fired && u >= (a.type === 'temples' ? 0.5 : 0.42)){ a.fired = true; this.fire(a); } } else this['do_' + a.type](a, u, dt); if (a.t >= a.dur){ this.atk = null; this.gap = this.phase === 1 ? range(1.2, 2.2) : range(0.5, 1.05); } }
    else if (this.alerted && this.trans < 0 && h.alive){ this.gap -= dt; if (this.gap <= 0) this.choose(dist); }
    if (this.phase === 1 || this.trans >= 0){ this.v = [0, 0, 0]; const k = Math.min(1, dt * 2); for (let i = 0; i < 3; i++) this.p[i] += (this.anchor[i] - this.p[i]) * k; if (this.alerted) this.turn(to[0], to[2], this.atk && this.atk.type === 'beam' ? 22 : 50, dt); } else if (!(this.atk && this.atk.type === 'dive' && this.atk.fly)) this.soar(dt, to); this.animate(dt);
  }
  fly1(d, dt, i){ d.t += dt; d.v[1] -= 9.8 * dt; d.a += d.w * dt; for (let k = 0; k < 3; k++){ d.d[k] += d.v[k] * dt; } const c = add(d.c, d.d), g = this.G.rays.ground(c[0], c[1], c[2], -999, 0.5, 6); if (c[1] < g + 0.08 && d.v[1] < 0){ d.d[1] += g + 0.08 - c[1]; d.v[1] *= -0.3; d.v[0] *= 0.6; d.v[2] *= 0.6; d.w *= 0.5; } if (d.t > 5) this.debris.splice(i, 1); }
  choose(dist){
    const G = this.G, p = this.phase - 1, h = G.hero, low = h.feet[1] - G.rays.ground(h.feet[0], h.feet[1] + 0.3, h.feet[2], h.feet[1], 0.4, 3) < 1.5, see = this.sees(50), alive = this.guards.filter(g => !g.dead).length;
    const W = p === 0 ? {up: alive < 10 ? 3 : 0, temples: 2.2, beam: see ? 2.4 : 0, clap: low && dist < 22 ? 2 : 0, rocks: see ? 1.8 : 0} : {up: 2.6, temples: 1.5, beam: see ? 1.7 : 0, clap: low && dist < 22 ? 1.2 : 0, rocks: see ? 1.1 : 0, rain: 1.7, dive: see && low && dist > 5 ? 1.8 : 0};
    const L = Object.keys(W).filter(k => W[k] > 0 && this.cd[k] <= 0 && k !== this.last && (!ACT[k].range || dist < ACT[k].range)); if (!L.length){ if (p === 1) this.start('up', Math.random() < 0.5 ? 'L' : 'R'); else this.gap = 0.4; return; }
    let r = Math.random() * L.reduce((a, k) => a + W[k], 0); for (const k of L){ r -= W[k]; if (r <= 0){ this.start(k, Math.random() < 0.5 ? 'L' : 'R'); return; } }
  }
  start(type, side){
    const p = this.phase - 1, G = this.G, e = this.eye; this.atk = {type, side, t: 0, fired: false, n: 0, dur: ACT[type].dur[p]}; this.cd[type] = ACT[type].cd[p]; this.last = type === 'up' ? '' : type;
    if (type === 'temples') G.sfx.play('psycharge', e, 0.9, p ? 1.45 : 1); else if (type === 'up') G.sfx.play('charge2', e, 0.6, p ? 1.4 : 0.9); else if (type === 'beam') G.sfx.play('beamup', e, 1, p ? 1.15 : 1); else if (type === 'clap') G.sfx.play('clapup', e, 1, p ? 1.2 : 1); else if (type === 'rocks') G.sfx.play('rocklift', e, 1, 1); else if (type === 'rain') G.sfx.play('bossvoice', e, 0.8, 1.35); else if (type === 'dive') G.sfx.play('divescream', e, 1, 1);
  }
  // ---------------------------------------------------------------- «Перст»: тонкая линия ведёт взглядом, потом луч режет поперёк; фаза 2 — туда и обратно
  beamAt(a, s){ const G = this.G, o = this.tip(a.side), q = add(a.mid, a.dir, s * BEAM.half), d = norm(sub(q, o)), W = G.rays.ray(o, d, 70); return {o, d, end: W ? W.p.slice() : add(o, d, 70), n: W ? W.n.slice() : UP, l: W ? W.t : 70, hit: !!W}; }
  do_beam(a, u, dt){
    const G = this.G, h = G.hero, two = this.phase === 2, f = h.feet; if (!a.mid){ a.mid = add(f, UP, 0.35); const t = norm([f[0] - this.p[0], 0, f[2] - this.p[2]]), g = (a.side === 'L' ? 1 : -1); a.dir = [-t[2] * -g, 0, t[0] * -g]; a.last = -9; }      // ведёт от своей руки внутрь
    const k = u < BEAM.from ? Math.min(1, dt * 5) : Math.min(1, dt * 0.9); for (let i = 0; i < 3; i++) a.mid[i] += ((i === 1 ? f[1] + 0.35 : f[i]) - a.mid[i]) * k;      // пока целится — следит за героем, потом почти отпускает
    const w = clamp01((u - BEAM.from) / (BEAM.to - BEAM.from)); a.s = two ? (w < 0.5 ? -1 + 2 * smooth(w * 2) : 1 - 2 * smooth(w * 2 - 1)) : -1 + 2 * smooth(w); a.on = u >= BEAM.from && u < BEAM.to; if (a.on && !a.fired){ a.fired = true; G.sfx.play('beam', this.eye, 1, two ? 1.1 : 1); h.addShake(0.2); }
    if (!a.on) return; const B = this.beamAt(a, a.s); if (h.alive && G.t - a.last > 0.65 && segSegDist(B.o, B.end, add(f, UP, 0.3), add(f, UP, Math.max(0.4, h.height - 0.25))) < BEAM.r + 0.35 && h.damage(ACT.beam.d[this.phase - 1], B.o, 5)) a.last = G.t;
    a.m = (a.m || 0) - dt; if (a.m <= 0 && B.hit){ a.m = 0.045; G.gore.mark(B.end, B.n, 0.42, 1); G.fx.sparks(B.end, B.n, PAL.psy, 5, 7); G.gore.puff(B.end, 0.16, 0.9, [0.46, 0.34, 0.5], 0.5, 0.6, B.n.map(x => x * 1.6)); if (G.city) G.city.blast(B.end, 0.8, 12); }
  }
  // ---------------------------------------------------------------- «Хлопок»: кольцо по земле — перепрыгнуть
  do_clap(a, u){ if (a.fired || u < 0.475) return; a.fired = true; const G = this.G, c = this.center, f = this.fwdOf(), hands = add(add(c, f, 0.9), UP, 0.35), hy = G.rays.ground(G.hero.feet[0], G.hero.feet[1] + 0.3, G.hero.feet[2], -999, 0.4, 6), g0 = G.rays.ground(this.p[0], this.p[1], this.p[2], this.p[1] - 1.6, 1.6, 40), g = hy > -900 && Math.abs(hy - g0) < 4 ? hy : g0, p = this.phase - 1; new Shockwave(G, [this.p[0], g, this.p[2]], p ? 17 : 14, p ? 26 : 30, ACT.clap.d[p], 8, PAL.psy); const sd = Math.random() * 90; G.fx.play(0.8, (b, t) => E.burst(b, hands, f, t, 0.9, PAL.psy, sd)); G.fx.play(0.5, (b, t) => b.bend(hands, 2 + 26 * t, 0, t / 0.5, 0.10)); G.sfx.play('clap', c, 1, range(0.96, 1.04)); if (G.city) G.city.blast(c, 9, 10); G.shells.push([this.p[0], g, this.p[2]], 14, 5); G.hero.addShake(0.35); }
  fwdOf(){ return [Math.sin(this.yaw), 0, Math.cos(this.yaw)]; }
  // ---------------------------------------------------------------- «Камни»: поднимает обломки вокруг себя и бросает по одному; их можно сбить
  do_rocks(a, u, dt){
    const G = this.G, h = G.hero, p = this.phase - 1; if (!a.fired && u > 0.08){ a.fired = true; a.L = []; const y0 = this.p[1]; for (let i = 0; i < ROCK_AT.length; i++){ const an = i / ROCK_AT.length * 6.283 + 0.4, r = range(3.2, 5.2), x = this.p[0] + Math.cos(an) * r, z = this.p[2] + Math.sin(an) * r, g = G.rays.ground(x, y0, z, y0 - 1.6, 1, 30); const s = new Held(G, {kind: 'rock', p: [x, g - 0.3, z], v: [0, 0, 0], g: 9, r: 0.42, size: range(0.62, 0.85), dmg: ACT.rocks.d[p], knock: 6, splash: 2.1, life: 14, shards: true, pal: PAL.psy, shootHp: 26, hitR: 0.75, spin: [range(1.5, 3), range(1.5, 3)], shape: Math.floor(Math.random() * 6)}); s.an = an; s.r0 = r; s.from = [x, g - 0.3, z]; s.boss = this; s.wait = i * 0.05; a.L.push(s); G.gore.puff([x, g + 0.1, z], 0.5, 1.8, [0.46, 0.41, 0.38], 0.6, 0.9, [0, 1.2, 0]); G.gore.mark([x, g, z], UP, 0.9, 1); } if (G.city) G.shells.push([this.p[0], this.p[1] - 1.4, this.p[2]], 7, 2); }
    if (a.L) while (a.n < ROCK_AT.length && u >= ROCK_AT[a.n]){ const s = a.L[a.n]; a.n++; if (s.dead) continue; const v = 23 + 3 * p, c = add(h.chest, h.S.v, Math.min(0.5, len(sub(h.chest, s.p)) / v) * 0.55), d = sub(c, s.p), T = len(d) / v; s.throw([d[0] / T, d[1] / T + 0.5 * 9 * T, d[2] / T]); const from = s.p.slice(), sd = Math.random() * 30; G.fx.play(0.5, (b, t) => E.burst(b, from, norm(d), t, 0.42, PAL.psy, sd)); G.sfx.play('throw', from, 1, range(0.8, 0.95)); }
  }
  // ---------------------------------------------------------------- «Копья»: круги под ногами, потом копья с неба
  do_rain(a, u){
    if (a.n === 0 && u > 0.16){ a.n = 1; const G = this.G, h = G.hero, v = h.S.v; for (let i = 0; i < RAIN.n; i++){ const an = Math.random() * 6.283, r = i === 0 ? 0 : range(1.8, 7), x = h.feet[0] + (i < 2 ? v[0] * 0.5 : 0) + Math.cos(an) * r, z = h.feet[2] + (i < 2 ? v[2] * 0.5 : 0) + Math.sin(an) * r, y = G.rays.ground(x, h.feet[1] + 1, z, -999, 1, 14); if (y < -900) continue; this.spears.push({p: [x, y, z], t: -i * RAIN.step, T: RAIN.wait, seed: Math.random() * 90, done: false}); } G.sfx.play('spearmark', h.feet, 0.8, 1); }
  }
  tickSpears(dt){
    const G = this.G, h = G.hero; for (let i = this.spears.length - 1; i >= 0; i--){ const s = this.spears[i]; s.t += dt; if (!s.done && s.t >= s.T){ s.done = true; const p = s.p; G.sfx.play('spear', p, 0.9, range(0.92, 1.1), 0.04); G.gore.mark(p, UP, 1.3, 1); for (let k = 0; k < 5; k++) G.gore.gib(add(p, UP, 0.15), [range(-3.5, 3.5), range(2.5, 6), range(-3.5, 3.5)], range(0.07, 0.17), 1); G.gore.puff(add(p, UP, 0.2), 0.5, 2.0, [0.5, 0.42, 0.5], 0.5, 0.7, [0, 1.4, 0]); const d = sub(h.feet, p); if (h.alive && Math.hypot(d[0], d[2]) < RAIN.r + 0.2 && d[1] > -0.8 && d[1] < 2.6) h.damage(ACT.rain.d[1], p, 5); if (G.city) G.city.blast(add(p, UP, 0.8), 1.6, 14); h.addShake(0.22 / (1 + len(d) * 0.15)); } if (s.t > s.T + 0.7) this.spears.splice(i, 1); }
  }
  // ---------------------------------------------------------------- «Падение»: летит в героя; промахнулась — висит у земли открытая, бей
  do_dive(a, u, dt){
    const G = this.G, h = G.hero; if (u < DIVE.go){ this.v = this.v.map(x => x * Math.max(0, 1 - dt * 5)); this.v[1] += dt * 5; return; }
    if (!a.fired){ a.fired = true; a.fly = true; const t = add(add(h.feet, UP, 0.3), h.S.v, 0.18), c = this.p, d = sub(t, [c[0], c[1] - 0.2, c[2]]); a.d = norm(d); a.left = len(d) + 1.5; a.from = this.p.slice(); G.sfx.play('divego', this.eye, 1, 1); const s0 = this.eye, sd = Math.random() * 90; G.fx.play(0.4, (b, t2) => E.burst(b, s0, a.d, t2, 0.8, PAL.psy, sd)); this.yaw = Math.atan2(a.d[0], a.d[2]); }
    if (a.fly && !a.land){
      const s = Math.min(DIVE.v * dt, a.left), c = add(this.p, UP, 0.9), W = G.rays.ray(c, a.d, s + 0.5, 0.45); this.v = a.d.map(x => x * DIVE.v); a.left -= s; const body = this.center; if (!a.hit && h.alive && len(sub(h.chest, body)) < 2.0){ a.hit = true; h.damage(ACT.dive.d[1], body, 11); }
      const stop = !!W || a.left <= 0.01; if (!W) this.p = add(this.p, a.d, s); else this.p = add(this.p, a.d, Math.max(0, W.t - 0.5)); if (stop || u > DIVE.end){ a.land = true; const g = G.rays.ground(this.p[0], this.p[1] + 1, this.p[2], this.p[1] - 1, 0.5, 12), q = [this.p[0], g, this.p[2]]; this.v = [0, 0, 0]; if (this.p[1] - g < 4){ new Shockwave(G, q, 12, 7, 14, 7, PAL.psy); for (let i = 0; i < 12; i++){ const an = i * 0.52, v = range(3, 7); G.gore.gib(add(q, UP, 0.2), [Math.cos(an) * v, range(3, 7), Math.sin(an) * v], range(0.1, 0.24), 1); } if (G.city) G.city.blast(add(q, UP, 1), 4, 40); } a.t = Math.max(a.t, a.dur * DIVE.end); a.y = g + 0.15; this.exposed = a.dur * 0.36; }
      return;
    }
    // отдышаться у самой земли: здесь тело не защищено
    const k = Math.min(1, dt * 4); this.v = [0, 0, 0]; if (u < 0.86){ this.p[1] += (a.y - this.p[1]) * k; this.turn(h.feet[0] - this.p[0], h.feet[2] - this.p[2], 70, dt); if (Math.random() < dt * 16) G.gore.puff(this.eye, 0.1, 0.5, [0.5, 0.2, 0.6], 0.35, 0.7, [0, 0.9, 0]); } else a.fly = false;
  }
  tip(side){ return this.world(side === 'L' ? this.K.tipL : this.K.tipR); }
  fire(a){
    const G = this.G, h = G.hero, e = this.eye;
    if (a.type === 'temples'){ const fy = G.rays.ground(this.p[0], this.p[1], this.p[2], this.p[1] - 1.4, 1.6, 30); G.fx.play(0.9, (b, t) => E.scream(b, e, fy, t, 11, PAL.psy)); G.sfx.play('psyscream', e, 1, 1); if (this.sees(45)){ h.damage(this.phase === 1 ? 20 : 15, null, 0); h.psyFlash = 1; h.addShake(0.4); } for (const q of G.enemies) if (q instanceof Pawn && len(sub(q.p, this.p)) < 30) q.buff = Math.max(q.buff, 4); }
    else if (this.phase === 1){ let n = 0; for (let k = 0; k < 12 && n < 2; k++){ const q = G.nav.around(this.anchor[0], this.anchor[2], 4, 10, SMALL); if (!q) continue; const y = G.rays.ground(q[0], 0, q[1], 0), p = new Pawn(G, [q[0], y, q[1]], Math.atan2(h.feet[0] - q[0], h.feet[2] - q[1])); p.guard = this; p.crawl(); this.guards.push(p); n++; } const tp = this.tip(a.side); G.fx.play(0.55, (b, t) => E.burst(b, tp, UP, t, 0.5, PAL.blood, 3)); G.sfx.play('summon', tp, 1, 1); }
    else { const from = this.tip(a.side), d = norm(sub(h.chest, from)), sd = Math.random() * 30; new Shot(G, {kind: 'orb', p: from, src: this.center, v: norm(add(d, UP, 0.35)).map(x => x * 16), homing: 75, homingT: 2.6, dmg: 25, knock: 3, life: 6, r: 0.35, pal: PAL.psy, shootHp: 20, hitR: 0.6, seed: sd}); G.fx.play(0.55, (b, t) => E.burst(b, from, d, t, 0.3, PAL.psy, sd)); G.sfx.play('orbshot', from, 0.9, 1); }
  }
  soar(dt, to){
    const G = this.G, h = G.hero, hf = h.feet, gAt = (x, z) => G.rays.ground(x, hf[1] + 25, z, hf[1], 0, 60); this.repick -= dt;
    if (this.repick <= 0){ this.repick = range(1.8, 2.8); for (let i = 0; i < 6; i++){ const a = this.fa + range(0.7, 1.4) * (Math.random() < 0.5 ? -1 : 1), r = range(10, 14), al = range(4, 8), x = hf[0] + Math.cos(a) * r, z = hf[2] + Math.sin(a) * r, y = gAt(x, z) + al; if (G.rays.check([x, y + 1.6, z], 1.6) || !G.rays.clear([x, y + 2.6, z], h.chest)) continue; this.fa = a; this.fr = r; this.falt = al; break; } }
    const x = hf[0] + Math.cos(this.fa) * this.fr, z = hf[2] + Math.sin(this.fa) * this.fr, y = Math.max(gAt(x, z) + this.falt, hf[1] + 2); let w = sub([x, y, z], this.p).map(q => q * 2.2); const l = len(w); if (l > 14) w = w.map(q => q * 14 / l); if (this.atk) w = w.map(q => q * 0.35); const k = Math.min(1, dt * 2.5); for (let i = 0; i < 3; i++) this.v[i] += (w[i] - this.v[i]) * k;
    const s = len(this.v) * dt; if (s > 1e-4){ const q = G.rays.ray(add(this.p, UP, 1.6), norm(this.v), s + 0.1, 1); if (q){ const n = q.n, c = dot(this.v, n); if (c < 0) this.v = add(this.v, n, -c); this.repick = 0; } } this.p = add(this.p, this.v, dt); this.turn(to[0], to[2], 220, dt);
  }
  draw(b, t){
    if (this.gone) return; for (const s of this.spears) E.spear(b, s.p, s.t, s.T, RAIN.r, s.seed, PAL.psy); const a = this.atk; if (this.glow <= 0.02 || !a) return; const tp = d => this.tip(d);
    if (a.type === 'temples'){ E.psy(b, this.eye, [tp('L'), tp('R')], this.glow, t, 0.34, PAL.psy); return; }
    if (a.type === 'up'){ const p = tp(a.side); if (this.phase === 2 && !a.fired) E.orb(b, p, t, this.glow * 0.8, null, 1, PAL.psy); else E.muzzle(b, p, UP, Math.floor(t * 24), 1.5 * this.glow, PAL.blood); return; }
    const u = a.t / a.dur;
    if (a.type === 'beam' && a.mid && u < BEAM.to + 0.05){ const B = this.beamAt(a, a.s ?? -1), from = add(a.mid, a.dir, -BEAM.half), to = add(a.mid, a.dir, BEAM.half); E.bossRay(b, B.o, B.end, B.n, t, a.on ? 1 : 0, u < BEAM.from ? clamp01(u / BEAM.from) : 0.2, PAL.psy); if (!a.on && u < BEAM.from){ const g = q => { const y = this.G.rays.ground(q[0], q[1] + 1.4, q[2], q[1] - 0.3, 0.6, 4); return [q[0], y + 0.05, q[2]]; }; const L = []; for (let i = 0; i <= 10; i++) L.push(g(add(from, sub(to, from), i / 10))); E.sweepPath(b, L, t, clamp01((u - 0.08) / 0.25), PAL.psy); } }
    else if (a.type === 'clap' && u < 0.5){ const k = smooth(u / 0.3); for (const s of ['L', 'R']) E.orb(b, tp(s), t, k * 0.75, null, s === 'L' ? 1 : 5, PAL.psy); const c = add(add(this.center, this.fwdOf(), 0.7), UP, 0.3), P = E.boltPath(tp('L'), tp('R'), Math.floor(t * 22), 0.10, 4); b.ribbon(P, () => 0.05 * k, E.K.BOLT, 0.3, 0.2, 0.8 * k, PAL.psy[0], PAL.psy[1]); b.sprite(c, 1.6 * k, E.K.GLOW, 0, 0.3, 0.35 * k, PAL.psy[0], PAL.psy[1]); }
    else if (a.type === 'rocks'){ for (const s of ['L', 'R']) b.sprite(tp(s), 0.55 * this.glow, E.K.GLOW, 0, 0.4, 0.8 * this.glow, PAL.psy[0], PAL.psy[1]); if (a.L) for (const s of a.L) if (!s.dead && !s.free){ const P = E.boltPath(tp(s.an < 3.3 ? 'L' : 'R'), s.p, s.an * 9 + Math.floor(t * 12), 0.12, 4); b.ribbon(P, () => 0.022, E.K.BOLT, 0.4, 0.1, 0.45 * this.glow, PAL.psy[0], PAL.psy[1]); b.sprite(s.p, 1.5, E.K.GLOW, 0, 0.2, 0.32 * this.glow, PAL.psy[0], PAL.psy[1]); } }
    else if (a.type === 'rain' && u < 0.52){ const k = smooth((u - 0.05) / 0.2); for (const s of ['L', 'R']) E.orb(b, tp(s), t, k * 0.7, null, s === 'L' ? 2 : 6, PAL.psy); }
    else if (a.type === 'dive'){ if (u < DIVE.go) E.orb(b, this.eye, t, 0.5 + 1.1 * smooth(u / DIVE.go), null, 3, PAL.psy); else if (a.fly && !a.land){ const e = this.eye; for (let i = 0; i < 4; i++){ const o = [Math.sin(i * 1.7 + t * 9) * 0.5, Math.cos(i * 2.1 + t * 11) * 0.5, Math.sin(i * 2.9 + t * 7) * 0.5]; b.ribbon([add(e, o), add(add(e, o), a.d, -2.6), add(add(e, o), a.d, -5.5)], q => 0.28 * (1 - q), E.K.STREAK, 0.3, i * 0.2, 0.8, PAL.psy[0], PAL.psy[1]); } b.bend(add(e, a.d, 0.8), 1.6, 0, 0.3, 0.07); } }
  }
  die(H){ for (const s of this.shells) if (!s.broken) this.breakShell(s, 1.5); const G = this.G, e = this.eye; this.gibs(46, 1.5, H.dir.map(x => x * 2), 3); G.gore.spray(e, UP, 90, 10, 0.9, 0.07, 1.3); G.sfx.play('bossdie', null, 1, 1); G.hero.addShake(0.9); const c = this.center; G.fx.play(1.4, (b, t) => E.lightning(b, add(c, UP, 28), c, t, 7, PAL.psy, UP, 1.6, 2)); G.fx.play(0.9, (b, t) => E.scream(b, c, c[1] - 3, t, 16, PAL.blood)); this.remove(); }
}

/** Камень, который держит Пастырь: поднимается, кружит рядом с ней, потом летит как обычный. */
class Held extends Shot {
  tick(dt){
    if (this.free){ super.tick(dt); return; } this.t += dt; const b = this.boss; if (b.gone || b.dead || !b.atk || b.atk.type !== 'rocks'){ this.throw([0, 0, 0]); return; }
    const k = smooth((this.t - this.wait) / 1.1), a = this.an + this.t * 0.9, r = this.r0 * (1 - 0.35 * k), q = [b.p[0] + Math.cos(a) * r, b.p[1] + 1.9 + 0.35 * Math.sin(this.t * 2.3 + this.an * 3) + 0.5 * Math.sin(this.an * 5), b.p[2] + Math.sin(a) * r]; for (let i = 0; i < 3; i++) this.p[i] = this.from[i] + (q[i] - this.from[i]) * k; this.v = [0, 0, 0];
  }
  throw(v){ this.free = true; this.v = v; this.t = 0; this.life = 6; }
}
