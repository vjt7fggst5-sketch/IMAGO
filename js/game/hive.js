// ПАСТЫРЬ — босс. Фаза 1: висит над площадью, 800 здоровья скорлупы, каждая треть откалывает кусок. Фаза 2: 1600, летает и бьёт подряд. Перенос HiveMind.cs.
import {A, hover1, hover2, temples, armUp, hit, transition, lean} from '../anim/hive-anim.js';
import {makeSkel} from './skel.js';
import {SMALL} from './nav.js';
import {E, PAL} from './fx.js';
import {Enemy, Pawn} from './enemies.js';
import {add, sub, dot, len, norm, flat, clamp01, range, smooth, Shot} from './combat.js';
const UP = [0, 1, 0]; export const SHELL_HP = 800, FLESH_HP = 1600;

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
    super(G, 'hive', add(pos, UP, 1.6), yaw); Object.assign(this, {title: 'ПАСТЫРЬ', hp: SHELL_HP + FLESH_HP, max: SHELL_HP + FLESH_HP, radius: 0.6, height: 3.1, boss: true, flying: true, orbs: [14, 1], blood: 1.4}); this.anchor = this.p.slice(); this.phase = 1; this.chunks = 0; this.trans = -1; this.w2 = 0; this.hitT = 99; this.atk = null; this.gap = 1.5; this.templesCd = 2; this.upCd = 4; this.t = 0; this.v = [0, 0, 0]; this.fa = 0; this.fr = 12; this.falt = 6; this.repick = 0; this.guards = []; this.open = [0, 0, 0]; this.goal = [0, 0, 0]; this.all = 0; this.shells = this.K.shells.map((s, i) => ({...s, i, broken: false, at: -1})); this.debris = []; this.glow = 0;
    this.poseNow(0); G.fx.tie(() => !this.gone, (b, t) => this.draw(b, t));
  }
  get center(){ return this.world(this.K.chest); }
  get eye(){ return this.world(this.K.head); }
  get headForAll(){ return true; }
  get chainAnchor(){ return this.eye; }
  modify(H, d, weak){ if (this.trans >= 0) return 0; if (this.phase === 1) return Math.min(weak ? d : d * 0.35, Math.max(0, this.hp - FLESH_HP)); return weak ? d : d * 0.5; }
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
    let k = 0; if (this.atk){ const u = this.atk.t / this.atk.dur, up = this.atk.type === 'up' ? 0.16 : 0.2; k = u < up ? smooth(u / up) : u > 0.7 ? smooth((1 - u) / 0.3) : 1; P = blend(P, this.atk.type === 'temples' ? temples(this.w2) : armUp(this.w2, this.atk.side), k); } this.glow = this.atk ? clamp01((k - 0.6) / 0.4) : 0;
    if (this.trans < 0){ P = addP({...P}, hit(this.hitT)); if (this.phase === 2){ const C = Math.cos(this.yaw), S = Math.sin(this.yaw), v = this.v; let l = [-C * v[0] + S * v[2], v[1], S * v[0] + C * v[2]]; const m = len(l); if (m > 4) l = l.map(x => x * 4 / m); addP(P, lean(l[0], l[1], l[2])); } }
    const j = this.jolt; if (Math.abs(j[0]) + Math.abs(j[2]) > 0.3){ const C = Math.cos(this.yaw), S = Math.sin(this.yaw), ax = -C * j[0] + S * j[2], az = S * j[0] + C * j[2]; P = addP({...P}, {Spine: [-ax * 0.3, 0, -az * 0.3], Chest: [-ax * 0.3, 0, -az * 0.3]}); }
    if (!this.M) this.poser = {M: this.M = new Float32Array(this.K.S.nb * 12)}; this.K.S.solve(P, off, this.M);
  }
  animate(dt){ const j = this.jolt, v = this.joltV; for (let i = 0; i < 3; i += 2){ v[i] += (-j[i] * 160 - v[i] * 14) * dt; j[i] = Math.max(-22, Math.min(22, j[i] + v[i] * dt)); } this.poseNow(dt); }
  tick(dt){
    for (let i = this.debris.length - 1; i >= 0; i--) this.fly1(this.debris[i], dt, i); if (!this.base(dt)){ this.animate(dt); return; } const G = this.G, h = G.hero, to = sub(h.feet, this.p), dist = flat(to); this.hitT += dt;
    if (!this.alerted && h.alive){ this.seen = this.sees(55) ? this.seen + dt : 0; if (this.seen > 0.4 || dist < 20) this.alert(); }
    if (this.trans >= 0){
      this.trans += dt; for (const s of this.shells) if (!s.broken && s.at >= 0 && this.trans >= s.at) this.breakShell(s, 1.3); if (this.trans < 0.7 && Math.random() < dt * 40) G.gore.spray(this.eye, norm([range(-1, 1), range(0, 1), range(-1, 1)]), 6, 7, 0.5, 0.05); this.all = smooth((this.trans - 0.12) / 0.55); this.w2 = smooth((this.trans - 0.9) / 1.3);
      if (this.trans >= A.TRANS_T){ this.trans = -1; this.phase = 2; this.w2 = 1; this.invul = false; this.gap = 0.6; for (const e of G.enemies) if (e instanceof Pawn){ e.frenzy = true; e.guard = null; e.alert(); } this.fa = Math.atan2(this.p[2] - h.feet[2], this.p[0] - h.feet[0]); G.sfx.play('bossvoice', this.eye, 1, 1.25); }
    }
    for (let k = 0; k < 3; k++) this.open[k] += (this.goal[k] - this.open[k]) * Math.min(1, dt * 7);
    if (this.atk){ const a = this.atk; a.t += dt; if (!a.fired && a.t / a.dur >= (a.type === 'temples' ? 0.5 : 0.42)){ a.fired = true; this.fire(a); } if (a.t >= a.dur){ this.atk = null; this.gap = this.phase === 1 ? range(1.2, 2.2) : range(0.45, 1); } }
    else if (this.alerted && this.trans < 0 && h.alive){ this.gap -= dt; this.templesCd -= dt; this.upCd -= dt; if (this.gap <= 0) this.choose(dist); }
    if (this.phase === 1 || this.trans >= 0){ this.v = [0, 0, 0]; const k = Math.min(1, dt * 2); for (let i = 0; i < 3; i++) this.p[i] += (this.anchor[i] - this.p[i]) * k; if (this.alerted) this.turn(to[0], to[2], 50, dt); } else this.soar(dt, to); this.animate(dt);
  }
  fly1(d, dt, i){ d.t += dt; d.v[1] -= 9.8 * dt; d.a += d.w * dt; for (let k = 0; k < 3; k++){ d.d[k] += d.v[k] * dt; } const c = add(d.c, d.d), g = this.G.rays.ground(c[0], c[1], c[2], -999, 0.5, 6); if (c[1] < g + 0.08 && d.v[1] < 0){ d.d[1] += g + 0.08 - c[1]; d.v[1] *= -0.3; d.v[0] *= 0.6; d.v[2] *= 0.6; d.w *= 0.5; } if (d.t > 5) this.debris.splice(i, 1); }
  choose(dist){
    if (this.phase === 1){ const alive = this.guards.filter(g => !g.dead).length, sum = alive < 10 && this.upCd <= 0, scr = this.templesCd <= 0 && dist < 50; if (sum && (!scr || Math.random() < 0.5)) this.start('up', Math.random() < 0.5 ? 'L' : 'R'); else if (scr) this.start('temples', 'R'); else this.gap = 0.5; }
    else if (Math.random() < 0.4) this.start('temples', 'R'); else this.start('up', Math.random() < 0.5 ? 'L' : 'R');
  }
  start(type, side){ const p = this.phase === 2; this.atk = {type, side, t: 0, fired: false, dur: type === 'temples' ? (p ? 1.5 : 2.6) : p ? 1.05 : 1.9}; if (type === 'temples'){ this.templesCd = p ? 0 : 5; this.G.sfx.play('psycharge', this.eye, 0.9, p ? 1.45 : 1); } else { this.upCd = p ? 0 : 6.5; this.G.sfx.play('charge2', this.eye, 0.6, p ? 1.4 : 0.9); } }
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
  draw(b, t){ if (this.glow <= 0.02 || this.gone || !this.atk) return; if (this.atk.type === 'temples'){ E.psy(b, this.eye, [this.tip('L'), this.tip('R')], this.glow, t, 0.34, PAL.psy); return; } const p = this.tip(this.atk.side); if (this.phase === 2 && !this.atk.fired) E.orb(b, p, t, this.glow * 0.8, null, 1, PAL.psy); else E.muzzle(b, p, UP, Math.floor(t * 24), 1.5 * this.glow, PAL.blood); }
  die(H){ for (const s of this.shells) if (!s.broken) this.breakShell(s, 1.5); const G = this.G, e = this.eye; this.gibs(46, 1.5, H.dir.map(x => x * 2), 3); G.gore.spray(e, UP, 90, 10, 0.9, 0.07, 1.3); G.sfx.play('bossdie', null, 1, 1); G.hero.addShake(0.9); const c = this.center; G.fx.play(1.4, (b, t) => E.lightning(b, add(c, UP, 28), c, t, 7, PAL.psy, UP, 1.6, 2)); G.fx.play(0.9, (b, t) => E.scream(b, c, c[1] - 3, t, 16, PAL.blood)); this.remove(); }
}
