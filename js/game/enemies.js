// Враги: общая основа, Послушник, Агнец и Исполин, Маг, Лучник. Перенос из Unity (Scripts/Enemies) — те же числа и время.
import {Poser, apply34} from './skel.js';
import {Life, LIVE} from './life.js';
import {SMALL, BIG, HUGE} from './nav.js';
import {E, PAL} from './fx.js';
import {carve} from './anatomy.js';
import {lowest} from './limb-data.js';
import {DIVE_WIND} from '../anim/hurt.js';
import {add, sub, dot, len, norm, flat, clamp, clamp01, toward, range, smooth, lead, Shot, Shockwave, MageWall} from './combat.js';

const UP = [0, 1, 0], D2R = Math.PI / 180, _p = [0, 0, 0];
const angDiff = (a, b) => { const d = (b - a) % (Math.PI * 2); return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; };

export class Enemy {
  constructor(G, kind, pos, yaw, scale = 1){
    this.G = G; this.K = G.kinds[kind]; this.kind = kind; this.p = pos.slice(); this.yaw = yaw; this.scale = scale; this.lift = 0; this.poser = this.K.S ? new Poser(this.K.S, new Life(this.K.S, LIVE[kind])) : null; this.wasP = pos.slice(); this.wasV = [0, 0, 0]; this.wasY = yaw; this.owed = 0; if (this.poser) this.poser.on = (c, e) => this.onClip(c, e);
    this.title = ''; this.hp = this.max = 100; this.dead = false; this.gone = false; this.invul = false; this.boss = false; this.flying = false; this.radius = 0.4; this.height = 2; this.mask = SMALL; this.alerted = false; this.alertIn = -1; this.orbs = [1, 0.5]; this.blood = 1;
    this.flash = 0; this.recent = 0; this.lastHurt = -99; this.rage = 0; this.riseT = -1; this.vols = this.K.vols || []; this.bound = (this.K.bound || 1.5) * scale; this.safe = pos.slice(); this.seen = 0; this.life = 0; this.id = G.nextId++;
    this.saws = []; this.lod = 0; this.skip = Math.floor(Math.random() * 4); this.wetT = 0; G.enemies.push(this);
  }
  get center(){ return this.low ? this.world(this.K.mid) : [this.p[0], this.p[1] + this.lift + this.height * 0.55, this.p[2]]; }
  get eye(){ if (this.low){ const c = this.world(this.K.mid); c[1] += 0.35 * this.scale; return c; } return [this.p[0], this.p[1] + this.lift + this.height * 0.9, this.p[2]]; }
  get fwd(){ return [Math.sin(this.yaw), 0, Math.cos(this.yaw)]; }
  get rising(){ return this.riseT >= 0; }
  /** Точка модели (из Skel.pt) в мире, с учётом позы. */
  world(q, out){ apply34(this.poser.M, q.b * 12, q.p, _p); const s = this.scale, S = Math.sin(this.yaw), C = Math.cos(this.yaw), x = _p[0] * s, z = _p[2] * s, o = out || [0, 0, 0]; o[0] = this.p[0] - C * x + S * z; o[1] = this.p[1] + this.lift + _p[1] * s; o[2] = this.p[2] + S * x + C * z; return o; }
  /** Обратно: точка мира → к кости (для застрявших дисков и цепи): {b, p} в покое. */
  attach(w){ const S = Math.sin(this.yaw), C = Math.cos(this.yaw), dx = w[0] - this.p[0], dy = w[1] - this.p[1] - this.lift, dz = w[2] - this.p[2], m = [(-C * dx + S * dz) / this.scale, dy / this.scale, (S * dx + C * dz) / this.scale], M = this.poser.M; let best = 1e9, r = null;
    for (const v of this.vols){ const a = this.world(v.a), b = v.b ? this.world(v.b) : a, q = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], l = len(sub(q, w)) - v.r * this.scale; if (l < best){ best = l; r = v; } }
    const i = r ? r.a.b : 0, o = i * 12, x = m[0] - M[o + 3], y = m[1] - M[o + 7], z = m[2] - M[o + 11]; return {b: i, p: [M[o] * x + M[o + 4] * y + M[o + 8] * z, M[o + 1] * x + M[o + 5] * y + M[o + 9] * z, M[o + 2] * x + M[o + 6] * y + M[o + 10] * z]}; }

  // ---------------------------------------------------------------- урон
  hit(H, mult = 1, weak = false){
    if (this.dead || this.gone) return; const G = this.G; if (!H.precise){ mult = 1; if (!this.headForAll) weak = false; } this.alert(); const back = [-H.dir[0], -H.dir[1], -H.dir[2]];
    if (this.invul){ G.fx.sparks(H.point, back, [0.9, 0.9, 1], 4, 6); G.sfx.play('tick', H.point, 0.5, 0.6); return; }
    const dmg = this.modify(H, H.amount * mult, weak); if (dmg <= 0) return; this.hp -= dmg; this.recent += dmg; this.lastHurt = G.t; G.stat('dmg', Math.min(dmg, dmg + Math.min(0, this.hp)));
    const LM = G.limb, spare = this.hp <= 0 && LM && this.spare(H); if (spare) this.hp = 1; this.flash = Math.min(1, this.flash + (H.kind === 'saw' ? 0.18 : 0.6)); if (H.kind !== 'saw') G.marker(weak, this.hp <= 0);
    this.bleed(H, dmg, weak); const h = G.hero; if (len(sub(h.chest, H.point)) < 4.5) h.heal(dmg * (H.heal || (H.precise ? 0.25 : 0.12)));
    this.kick(H.dir, clamp(dmg * (H.kind === 'heavy' ? 0.6 : 0.35), 2, 22) * (H.kind === 'saw' ? 0.35 : 1), H.point); this.onHurt(H, dmg, weak); if (LM && !spare && this.hp > 0) LM.hurt(this, H, dmg);
    if (this.hp <= 0 && !this.dead){ this.headKill = weak; this.hp = 0; this.dead = true; G.stat('kill', this); this.die(H); }
  }
  modify(H, d){ return d; }
  /** Смертельное попадание, после которого он ещё немного живёт (Послушник без ноги ползёт). */
  spare(){ return false; }
  /** Куда пришёл последний удар: в какую руку или ногу — там и оторвёт при смерти. */
  where(H){ const v = H.vol || H.limbs && H.limbs.length && H.limbs.reduce((a, b) => b[1] > a[1] ? b : a)[0]; if (!v || v.limb === undefined || !this.G.limb) return null; const p = H.limbs && H.limbs.length ? H.limbs.find(q => q[0] === v)[2] : H.point; return {id: v.limb, seg: v.seg, s: this.G.limb.along(this, v, p)}; }
  /** Разлетелся на настоящие части модели. */
  shatter(H, o){ const L = this.G.limb; return L ? L.shatter(this, {hit: this.where(H), head: this.headKill, ...o}) : 0; }
  onHurt(){}
  get headForAll(){ return false; }
  bleed(H, dmg, weak){                                          // кровь: брызги назад к стрелку, струя навылет, пятно на стене за врагом
    const g = this.G.gore, k = clamp(dmg / 20, 0.12, 4) * this.blood, back = H.dir.map(x => -x), saw = H.kind === 'saw'; if (saw){ if (Math.random() < 0.7) g.spray(H.point, add(back, UP, 0.8), 2 + 2 * Math.random(), 4, 0.8, 0.032); return; }
    const small = dmg < 8; if (!small || Math.random() < 0.45){ g.spray(H.point, back, small ? 2 : 4 + 6 * k, 3.4, 0.7, 0.036); g.spray(H.point, H.dir, small ? 3 : 5 + 9 * k, 7.5, 0.35, 0.044, 1.15); }
    if (!small || Math.random() < 0.3) g.behind(H.point, H.dir, small ? 0.35 : 0.5 + 0.28 * Math.min(3, k)); if (!small || Math.random() < 0.35) g.puff(H.point, 0.14, 0.55 + 0.28 * k, [0.42, 0.015, 0.012], 0.75, 0.34, add(back, UP, 0.4)); if (weak) g.spray(H.point, UP, 8 + 8 * k, 6, 0.6, 0.04);
    this.G.sfx.play(weak ? 'headshot' : 'flesh', H.point, small ? 0.35 : 0.8, range(0.9, 1.15), 0.035);
  }
  kick(d, deg, at){ if (this.poser && this.poser.life) this.poser.life.hit(this.toModel(at || this.center), this.toModel(d, true), deg); }
  /** Разорвало: куски мяса и мрамора, фонтан крови, лужи. */
  gibs(n, scale, push = [0, 0, 0], bloody = 1, real = 0){ if (real) n = Math.round(n * 0.62);
    const G = this.G, g = G.gore, S = this.K.S, c = this.poser ? this.world({b: 0, p: S.at.subarray ? [S.at[0], S.at[1], S.at[2]] : [0, 1, 0]}) : this.center, big = Math.min(1, g.max * 0.30 / Math.max(1, g.gibs.length));
    const near = len(sub(c, G.hero.eye)); if (near < 4.2 && G.hero.alive){ const m = near < 2.4 ? 3 : near < 3.2 ? 2 : 1; for (let i = 0; i < m; i++) g.splats.push([range(-0.95, 0.95), range(-0.8, 0.9), range(0.07, 0.20) * (1.5 - near / 8)]); }      // брызнуло на стекло шлема
    n = Math.round(n * (0.40 + 0.60 * big) * (0.5 + 0.5 * Math.min(2, g.max / 260))); const at = b => { if (!this.poser) return add(c, [range(-0.25, 0.25), range(-0.4, 0.5), range(-0.25, 0.25)], this.scale); const i = b && S.idx[b] !== undefined ? S.idx[b] : Math.floor(Math.random() * S.nb), q = this.world({b: i, p: [S.at[i * 3], S.at[i * 3 + 1], S.at[i * 3 + 2]]}); return add(q, [range(-0.1, 0.1), range(-0.08, 0.12), range(-0.1, 0.1)], this.scale); };
    for (const [name, bone, soft] of carve(n, this.headKill)){ const q = at(bone), o = norm(sub(q, add(c, UP, -0.15))), s = range(1.6, 5.8), k = name === 'guts' || name === 'liver' ? 0.7 : 1; g.organ(name, add(q, UP, 0.05), [o[0] * s * k + push[0] * k + range(-1.2, 1.2), o[1] * s * 0.6 + push[1] + range(2, 6) * k, o[2] * s * k + push[2] * k + range(-1.2, 1.2)], Math.pow(scale, 0.62), soft); }
    g.spray(c, UP, 34 * bloody * scale, 6.5, 1.0, 0.055, 1.2); g.spray(c, norm(add(push, UP, 2)), 22 * bloody * scale, 9, 0.6, 0.06, 1.2);
    for (let i = 0; i < 6; i++){ const a = Math.random() * 6.28, d = norm([Math.cos(a), range(-0.5, 0.7), Math.sin(a)]); g.behind(c, d, (0.8 + 0.5 * Math.random()) * scale * bloody, 6); } g.behind(add(c, UP, 0.1), [0, -1, 0], (1.35 + 0.5 * Math.random()) * scale * Math.min(1.4, bloody), 9);
    for (let i = 0; i < (bloody < 0.7 ? 1 : 4); i++) g.puff(add(c, [range(-0.4, 0.4), range(-0.3, 0.5), range(-0.4, 0.4)], scale), 0.45 * scale, 2.3 * scale, [0.38, 0.012, 0.01], 0.85, range(0.55, 0.95), [push[0] * 0.3 + range(-1, 1), 0.8, push[2] * 0.3 + range(-1, 1)]); g.puff(c, 0.6 * scale, 2.6 * scale, [0.62, 0.58, 0.54], 0.4, 0.9, [0, 0.7, 0]);
  }
  /** Смерть под оружие, которым убит (deaths.js); false — обычная. */
  perish(H){ return !!this.G.deaths && this.G.deaths.start(this, H); }
  die(H){ const p = H.dir.map(x => x * 4); this.gibs(16, 1, p, 1, this.shatter(H, {n: 4, push: p})); this.remove(); }
  /** Убран с карты: лечилки, отметки. */
  remove(drop = true){ if (this.gone) return; this.gone = true; this.dead = true; if (drop) this.G.orbs.drop(this); this.G.onGone(this); }
  kill(){ if (this.dead) return; this.hp = 0; this.dead = true; this.die({amount: 999, point: this.center, dir: [0, -1, 0], kind: 'blast'}); }

  // ---------------------------------------------------------------- цепь, подброс
  get chainLight(){ return false; }
  get chainAnchor(){ return this.center; }
  chainPull(){ return true; }
  chainFree(){}
  launch(){}
  pullStep(to, stop, dt){ const c = this.center, d = sub(to, c), l = len(d); if (l <= stop) return true; const u = d.map(x => x / l), s = Math.min(26 * dt, l - stop); if (this.G.rays.ray(c, u, s + 0.1, 0.25)) return true; this.p = add(this.p, u, s); return l - s <= stop + 0.02; }

  // ---------------------------------------------------------------- появление, тревога
  /** Раскалён после выхода из провала: 1 — только вышел, 0 — остыл. */
  get born(){ return this.hot > 0 ? this.hot : this.bornAt === undefined ? 0 : this.rising ? 1 : Math.max(0, 1 - (this.G.t - this.bornAt - this.riseDur) / 1.5); }
  emerge(depth, dur){ const r = this.K.clips && this.K.clips.rise; if (r) this.poser.play(r, 0, 0.56 / dur, true); this.bornAt = this.G.t; this.riseTo = this.p.slice(); this.depth = depth; this.riseDur = Math.max(0.05, dur); this.riseT = 0; this.p = add(this.p, UP, -depth); }
  alert(){ if (this.alerted) return; this.alerted = true; this.alertIn = -1; this.onAlert(); for (const e of this.G.enemies){ if (e === this || e.alerted || e.dead) continue; const d = len(sub(e.p, this.p)); if (d < 18 && (e.alertIn < 0 || e.alertIn > 0.25 + d * 0.03)) e.alertIn = 0.25 + d * 0.03; } }
  onAlert(){}
  /** Пуля винтовки в голову, но не насмерть: удар срывается, крупный падает на колено. T — сколько не дерётся. */
  knee(){}
  onClip(){}
  sees(max){ const h = this.G.hero; if (!h.alive) return false; const a = this.eye, b = h.chest; return len(sub(b, a)) < max && this.G.rays.clear(a, b); }
  base(dt){
    this.life += dt; this.flash = Math.max(0, this.flash - dt * 7); this.recent = Math.max(0, this.recent - dt * 30);
    if (this.alertIn >= 0 && !this.alerted){ this.alertIn -= dt; if (this.alertIn <= 0) this.alert(); }
    if (this.riseT >= 0){ this.riseT += dt; const k = clamp01(this.riseT / this.riseDur); this.p = add(this.riseTo, UP, -this.depth * (1 - k) * (1 - k)); if (k < 1) return false; this.riseT = -1; this.p = this.riseTo.slice(); this.alert(); }
    if (this.stunned > 0){ this.stunned -= dt; return false; }
    return !this.G.frozen;
  }

  // ---------------------------------------------------------------- шаг по земле
  turn(dx, dz, rate, dt){ if (dx * dx + dz * dz < 1e-8) return; this.yaw += clamp(angDiff(this.yaw, Math.atan2(dx, dz)), -rate * D2R * dt, rate * D2R * dt); }
  yawTo(p){ return angDiff(this.yaw, Math.atan2(p[0] - this.p[0], p[2] - this.p[2])) / D2R; }
  free(x, z){ const n = this.G.nav, y = this.p[1]; if (!n.walkAt(x, z, this.mask, y) && n.walkAt(this.p[0], this.p[2], this.mask, y)) return false; for (const w of this.G.walls) if (w.blocks(x, z, this.radius)) return false; return true; }
  move(dx, dz){ const p = this.p; if (this.free(p[0] + dx, p[2] + dz)){ p[0] += dx; p[2] += dz; } else if (this.free(p[0] + dx, p[2])) p[0] += dx; else if (this.free(p[0], p[2] + dz)) p[2] += dz; }
  ahead(k, dt){ this.move(Math.sin(this.yaw) * k * dt, Math.cos(this.yaw) * k * dt); }
  floor(p = this.p, fb = p[1], up = 1.6, l = 5){ return this.G.rays.ground(p[0], p[1], p[2], fb, up, l); }
  snap(dt, rate){ const p = this.p, g = this.floor(); if (Math.abs(g - p[1]) <= 2.5) p[1] += (g - p[1]) * Math.min(1, dt * rate); if (this.G.nav.walkAt(p[0], p[2], this.mask, p[1])) this.safe = p.slice(); }

  // ---------------------------------------------------------------- поза: дорожки, поверх — жизнь (life.js): пружины, взгляд, наклон, отдача от пуль
  animate(dt){
    const P = this.poser; if (!P) return; P.tick(dt); this.owed += dt; if (this.lod > 1 && (this.G.frame + this.skip) % this.lod) return; this.feel(this.owed); P.pose(this.owed); if (this.low) this.settle(this.owed); this.owed = 0;
  }
  // ---------------------------------------------------------------- без руки, без ноги
  /** Лежит, ползёт или стоит на колене: опустить тело так, чтобы оно касалось пола самой низкой уцелевшей точкой. */
  settle(dt){ const y = -lowest(this.G.limb.LB.kinds[this.kind], this.lim, this.poser.M, this.kind === 'mage') * this.scale; this.lift += (y - this.lift) * Math.min(1, dt * 16); }
  /** Цела ли часть: 0 левая рука, 1 правая, 2 левая нога, 3 правая, 4 левое крыло, 5 правое. */
  has(id){ return !this.L || !this.L[id] || !this.L[id].lost; }
  /** Драться больше нечем — истекает кровью; затих — остаётся лежать целиком. */
  bleedOut(dt, k = 0.09){ if (this.dead) return; this.hp -= this.max * k * dt; if ((this.dripT = (this.dripT || 0) - dt) <= 0){ this.dripT = 0.22; const c = this.center, g = this.G.rays.ground(c[0], c[1], c[2], -999, 0.3, 3); if (g > -900) this.G.gore.mark([c[0] + range(-0.2, 0.2), g, c[2] + range(-0.2, 0.2)], UP, range(0.10, 0.24) * this.scale, 0); } if (this.hp <= 0) this.expire(); }
  expire(){ if (this.dead) return; this.hp = 0; this.dead = true; this.G.stat('kill', this); this.G.sfx.play('bodyfall', this.center, 0.7, 0.9); if (this.G.limb){ this.lim = this.lim || null; this.G.limb.need(this); this.G.limb.spawn(this, this.lim.map(q => ({...q})), {v: [0, 0.2, 0], w: 0.5}); } this.remove(); }
  /** Кровавый след за ползущим. */
  smear(s){ if ((this.smearS = (this.smearS || 0) + s) < 0.34 * this.scale) return; this.smearS = 0; const c = this.world({b: 0, p: [this.K.S.at[0], this.K.S.at[1], this.K.S.at[2]]}), g = this.G.rays.ground(c[0], c[1], c[2], -999, 0.4, 3), G = this.G.gore; if (g > -900) G.mark([c[0] + range(-0.12, 0.12), g, c[2] + range(-0.12, 0.12)], UP, range(0.20, 0.34) * this.scale, 0, G.time, 2.2, G.along(UP, this.fwd)); }

  /** Точка или направление мира → в оси модели. */
  toModel(v, dir = false){ const S = Math.sin(this.yaw), C = Math.cos(this.yaw), x = dir ? v[0] : v[0] - this.p[0], y = dir ? v[1] : v[1] - this.p[1] - this.lift, z = dir ? v[2] : v[2] - this.p[2], k = dir ? 1 : 1 / this.scale; return [(-C * x + S * z) * k, y * k, (S * x + C * z) * k]; }
  /** Как тело движется на самом деле: разгон — в осях модели, куда смотреть, дрожь. */
  feel(dt){
    const L = this.poser.life, p = this.p, h = this.G.hero; if (dt <= 0) return; const v = [(p[0] - this.wasP[0]) / dt, (p[1] - this.wasP[1]) / dt, (p[2] - this.wasP[2]) / dt], jump = Math.hypot(v[0], v[1], v[2]) > 60; this.wasP = p.slice(); if (jump || this.rising){ this.wasV = [0, 0, 0]; L.acc[0] *= 0.8; L.acc[2] *= 0.8; }
    else { const k = Math.min(1, dt * 16), a = [0, 1, 2].map(i => { const w = this.wasV[i]; this.wasV[i] += (v[i] - w) * k; return (this.wasV[i] - w) / dt; }), m = this.toModel(a, true), c = Math.min(1, dt * 14); for (let i = 0; i < 3; i++) L.acc[i] += (clamp(m[i], -40, 40) - L.acc[i]) * c; }
    L.look = h.alive && this.alerted && !this.rising ? this.toModel(h.eye) : null; L.shake = this.stunned > 0 ? 1 : 0; L.fly = this.flying;
  }
}

// ==================================================================== ПОСЛУШНИК
export class Pawn extends Enemy {
  constructor(G, pos, yaw){ super(G, 'pawn', pos, yaw); Object.assign(this, {title: 'Послушник', hp: 10, max: 10, radius: 0.4, height: 2, mask: SMALL, orbs: [1, 0.42]}); this.st = 'idle'; this.stT = 0; this.cd = range(0, 0.4); this.last = -1; this.wRun = 0; this.buff = 0; this.frenzy = false; this.guard = null; this.spot = null; this.repick = 0; this.sig = Math.random() * 6; const c = this.K.clips; this.strikes = [c.swipeR, c.swipeL, c.overhead]; this.gait = [c.run, c.run, c.run1, c.run1, c.run2][Math.floor(Math.random() * 5)]; this.loco(false, 0); this.poser.track(c.stance).t = this.sig; this.poser.pose(); }
  loco(run, fade){ const c = this.K.clips; if (this.running === run && fade !== 0) return; this.running = run; const t = this.poser.play(run ? this.gait : c.stance, fade ?? (run ? 0.14 : 0.26), run ? this.pace : 1); if (run && t.w <= 0) t.t = Math.random() * this.gait.T; }
  /** Одно движение целиком (вылез, пошатнулся, кувыркается): from — с какой секунды. */
  move1(c, fade = 0.1, speed = 1, from = 0){ this.running = null; this.poser.play(c, fade, speed, true).t = from; }
  get pace(){ return 1.2 * (this.frenzy ? 1.1 : 1) * (this.buff > 0 ? 1.15 : 1); }
  /** Лезет из-под земли (призыв Пастыря). */
  crawl(){ this.move1(this.K.clips.rise, 0, 0.8); this.st = 'rise'; this.stT = 0; this.p[1] -= 2.1; this.alerted = true; const at = add(this.p, UP, 2.1), sd = Math.random() * 90; this.G.fx.play(2, (b, t) => E.summon(b, at, t, 2, sd, PAL.blood)); this.G.gore.puff(at, 0.8, 2.6, [0.45, 0.4, 0.36], 0.7, 0.9, [0, 0.8, 0]); }
  onAlert(){ if (this.st === 'idle') this.st = 'chase'; if (Math.random() < 0.3) this.G.sfx.play('pawnscream', this.eye, 0.55, range(0.85, 1.25), 0.25); }
  onHurt(H){ if ((H.kind === 'heavy' || H.kind === 'blast') && !this.dead && !this.low && !['rise', 'hooked', 'drop'].includes(this.st)){ this.st = 'stagger'; this.stT = 0; this.stun = 0.4; this.cur = null; this.move1(this.K.clips.stagger, 0.06); const k = H.kind === 'blast' ? 3 : 1.2; this.move(H.dir[0] * k, H.dir[2] * k); } }
  /** Выстрелили в ногу: через раз не умирает сразу — валится и ползёт, пока не истечёт. */
  spare(H){ const w = this.low || H.kind !== 'bullet' || !['idle', 'chase', 'attack', 'stagger'].includes(this.st) ? null : this.where(H), G = this.G; if (!w || w.id < 2 || w.id > 3 || Math.random() < 0.4 || G.enemies.filter(e => e.low && e.kind === 'pawn').length > 3) return false; if (!G.limb.sever(this, w.id, w.seg, w.s, H)) return false;
    const c = this.K.clips; this.low = true; this.st = 'fall'; this.stT = 0; this.cur = null; this.leak = range(2.4, 3.8); this.bit = 0.6; this.height = 0.7; this.move1(w.id === 2 ? c.fallL : c.fallR, 0.05, 1.5); return true; }
  get chainLight(){ return true; }
  chainPull(to, dt){ if (this.dead) return true; if (this.st !== 'hooked'){ this.st = 'hooked'; this.cur = null; this.move1(this.K.clips.air, 0.1); } this.stT = 0; this.turn(to[0] - this.p[0], to[2] - this.p[2], 900, dt); return this.pullStep(to, 1.7, dt); }
  chainFree(){ if (this.dead || this.st !== 'hooked') return; if (this.low){ this.st = 'crawl'; this.stT = 9; return; } this.st = 'drop'; this.stT = 0; this.dropV = 0; this.side = [0, 0, 0]; }
  launch(up, away){ if (this.dead || this.rising || this.low || this.st === 'rise' || this.st === 'hooked') return; this.st = 'drop'; this.stT = 0; this.dropV = -up; this.side = away; this.cur = null; this.move1(this.K.clips.air, 0.1); }
  onClip(c, ev){
    if (c !== this.cur || ev !== 'hit' || this.done) return; this.done = true; const G = this.G, h = G.hero; if (!h.alive) return; const leap = c === this.K.clips.leap, to = sub(h.feet, this.p), dy = to[1], d = flat(to), f = this.fwd, cone = leap ? 0.2 : c === this.strikes[2] ? 0.3 : -0.15;
    if (d < (leap ? 2 : 1.9) && dy > -1 && dy < 1.9 && (to[0] * f[0] + to[2] * f[2]) / Math.max(d, 1e-3) > cone){ if (h.damage(leap ? 25 : 20, this.p, leap ? 6 : 4)) G.gore.puff(h.chest, 0.3, 1.2, [0.5, 0.03, 0.02], 0.6, 0.3); G.sfx.play('claw', h.chest, 0.9, range(0.9, 1.1)); }
    G.sfx.play('swing', this.center, 0.6, leap ? 0.9 : range(1.1, 1.3));
  }
  tick(dt){
    if (!this.base(dt)){ this.animate(dt); return; } const G = this.G, h = G.hero, to = sub(h.feet, this.p), dy = to[1], dist = flat(to), c = this.K.clips; this.stT += dt; this.cd -= dt; this.buff -= dt;
    if (!this.alerted && h.alive){ this.seen = this.sees(40) ? this.seen + dt : 0; if (this.seen > 0.15 || dist < 6) this.alert(); }
    switch (this.st){
      case 'idle': this.loco(false); break;
      case 'rise': { const k = clamp01(this.stT / 0.7), g = G.rays.ground(this.p[0], this.p[1] + 2.2, this.p[2], this.p[1] + 2.1); this.p[1] = g - 2.1 * (1 - k) * (1 - k); this.turn(to[0], to[2], 360, dt); if (k >= 1){ this.st = 'chase'; this.cd = 0.3; } this.animate(dt); return; }
      case 'stagger': if (this.stT > this.stun) this.st = 'chase'; break;
      case 'hooked': if (this.stT > 0.2) this.chainFree(); this.animate(dt); return;
      case 'drop': {
        this.dropV += 28 * dt; this.move(this.side[0] * dt, this.side[2] * dt); const g = G.rays.ground(this.p[0], this.p[1], this.p[2], -999, 1, 120); this.p[1] -= this.dropV * dt;
        if (g < -900){ if (this.stT > 3) this.kill(); } else if (this.dropV >= 0 && this.p[1] <= g + 0.02){ this.p[1] = g; this.st = 'stagger'; this.stT = 0; this.stun = 0.6; this.move1(c.leap, 0.07, 0.6, 0.42); if (this.dropV > 9) G.sfx.play('bodyfall', this.p, 0.6, 1.1); }
        this.animate(dt); return; }
      case 'chase': this.chase(dt, to, dy, dist); break;
      case 'fall': if (this.poser.time(this.K.clips.fallR) < 0 && this.poser.time(c.fallL) < 0 || this.stT > 0.75){ this.st = 'crawl'; this.stT = 0; } this.leak -= dt; break;
      case 'crawl': {
        this.poser.play(c.crawl, 0.15, 1); this.turn(to[0], to[2], 150, dt); const s = this.poser.step; if (dist > 0.8){ this.move(Math.sin(this.yaw) * s, Math.cos(this.yaw) * s); this.smear(s); } this.bit -= dt; if (this.bit <= 0 && dist < 1.35 && Math.abs(dy) < 1 && h.alive){ this.bit = 0.9; if (h.damage(10, this.p, 2)) G.sfx.play('claw', h.feet, 0.7, range(1, 1.2)); } this.leak -= dt; if (this.leak <= 0){ this.expire(); return; } break; }
      case 'attack': {
        const u = this.poser.time(this.cur), leap = this.cur === c.leap; if (u < (leap ? 0.3 : 0.26) && dist > 0.1) this.turn(to[0], to[2], leap ? 540 : 720, dt);
        const s = this.poser.step; if (!(dist < 0.9 && s > 0)) this.move(Math.sin(this.yaw) * s, Math.cos(this.yaw) * s);
        if (!this.poser.playing(this.cur) || u >= this.cur.T - 0.02){ this.st = 'chase'; this.cd = leap ? 0.6 : 0.5; this.cur = null; this.running = null; this.loco(false, 0.16); } break; }
    }
    this.snap(dt, 14); this.animate(dt);
  }
  chase(dt, to, dy, dist){
    const G = this.G, h = G.hero, c = this.K.clips; if (!h.alive){ this.loco(false); return; }
    if (this.guard && !this.frenzy){                               // охрана: пока герой далеко от Пастыря — держится возле него
      const gc = this.guard.p, r = Math.hypot(h.feet[0] - gc[0], h.feet[2] - gc[2]); if (r > 18){ this.repick -= dt; if (this.repick <= 0 || !this.spot){ this.repick = range(2, 4); this.spot = G.nav.around(gc[0], gc[2], 3, 9, this.mask) || [this.p[0], this.p[2]]; } const gx = this.spot[0] - this.p[0], gz = this.spot[1] - this.p[2]; if (Math.hypot(gx, gz) > 1.2){ const s = G.nav.steer(this.p[0], this.p[2], this.spot[0], this.spot[1], this.mask); this.run(s.x, s.z, dt, 0.8); } else { this.loco(false); this.turn(to[0], to[2], 240, dt); this.wRun = 0; } return; } }
    if (dist < 3.6 && dy > -1 && dy < 1.6 && this.cd <= 0 && G.rays.clear(this.eye, h.chest) && G.turn('melee')){
      let a = c.leap; if (dist < 2){ let i = Math.floor(Math.random() * 3); if (i === this.last) i = (i + 1 + Math.floor(Math.random() * 2)) % 3; this.last = i; a = this.strikes[i]; }
      this.st = 'attack'; this.stT = 0; this.done = false; this.cur = a; this.wRun = 0; this.running = null; this.poser.play(a, a === c.leap ? 0.06 : 0.08, (this.frenzy ? 1.15 : 1) * (this.buff > 0 ? 1.15 : 1), true); G.sfx.play(Math.random() < 0.5 ? 'pawnattack' : 'swing', this.eye, 0.55, range(0.9, 1.15)); return;
    }
    if (dist < 1 && dy > -1.6 && (dy < 1.6 || !G.nav.high(this.mask))){ this.loco(false); this.turn(to[0], to[2], 540, dt); this.wRun = 0; return; } const s = G.nav.steer(this.p[0], this.p[2], h.feet[0], h.feet[2], this.mask, this.p[1], h.feet[1]); this.run(s.x, s.z, dt, 1);
  }
  run(dx, dz, dt, k){ this.loco(true); const t = this.poser.track(this.gait); if (t) t.speed = this.pace; this.turn(dx, dz, 540, dt); this.wRun += (1 - this.wRun) * Math.min(1, dt * 9); const al = clamp01((Math.sin(this.yaw) * dx + Math.cos(this.yaw) * dz) * 0.5 + 0.6); this.ahead(this.K.runV * this.pace * k * this.wRun * al, dt); }
  die(H){ if (this.perish(H)) return; const bl = H.kind === 'blast', p = H.dir.map(x => x * (bl ? 7 : 4.5)); this.gibs(H.kind === 'saw' ? 9 : 13, 0.95, p, bl ? 1.25 : 1, this.shatter(H, {n: this.G.coarse ? 3 : 4, push: p.map(x => x * 0.7), p: bl ? 0.7 : 0.42, waist: bl ? 1 : 0.7, pow: bl ? 1.35 : 0.9})); this.G.sfx.play('gib', this.center, 1.2, range(0.86, 1.08), 0.05); this.remove(); }
}

/** Тяжёлое тело рухнуло: пыль, крошка, дрожь. */
function G_thud(G, c, k){ const g = G.rays.ground(c[0], c[1], c[2], -999, 0.5, 4); if (g < -900) return; const q = [c[0], g, c[2]]; for (let i = 0; i < 7; i++){ const a = i * 0.9; G.gore.puff([q[0] + Math.cos(a) * 0.5 * k, g + 0.1, q[2] + Math.sin(a) * 0.5 * k], 0.25 * k, 1.5 * k, [0.52, 0.47, 0.42], 0.5, range(0.5, 0.8), [Math.cos(a) * 1.6, 0.4, Math.sin(a) * 1.6]); G.gore.gib(add(q, UP, 0.1), [Math.cos(a) * 2.4, range(1.4, 3), Math.sin(a) * 2.4], range(0.05, 0.12) * k, 1); } G.sfx.play('bodyfall', q, 0.95, 0.85 / Math.sqrt(k)); const d = len(sub(G.hero.feet, q)); if (d < 16) G.hero.addShake(0.22 * k * (1 - d / 16)); }

// ==================================================================== АГНЕЦ и ИСПОЛИН
export class Agnec extends Enemy {
  constructor(G, pos, yaw, giant = false){
    super(G, 'agnec', pos, yaw, giant ? 4.5 / 3.03 : 3 / 3.03); this.giant = giant; const k = giant ? 1.5 : 1; Object.assign(this, {title: giant ? 'Исполин' : 'Агнец', hp: giant ? 880 : 440, max: giant ? 880 : 440, radius: 0.75 * k, height: 3 * k, mask: giant ? HUGE : BIG, orbs: giant ? [9, 1] : [5, 1]});
    this.k = k; this.act = giant ? 0.85 : 1; this.st = 'idle'; this.stT = 0; this.slamCd = range(0.5, 1.5); this.throwCd = range(1, 2.5); this.chargeCd = range(1.5, 3); this.wWalk = 0; this.enraged = false; this.held = null; this.glide = false; this.stepS = 0; this.poser.play(this.K.clips.idle, 0); this.poser.track(this.K.clips.idle).t = Math.random() * 9; this.poser.pose(); this.fixed = false; this.checked = false;
  }
  get cdK(){ return this.enraged ? 0.6 : 1; }
  roar(k = 1){ if (this.low || this.hurtT > 0) return; this.poser.play(this.K.clips.roar, 0.16, k, true); }
  onAlert(){ if (this.st === 'idle') this.st = 'engage'; this.roar(); this.G.sfx.play('agnecroar', this.eye, 0.7, (this.giant ? 0.72 : 1) * range(0.92, 1.08), 0.4); }
  enrage(){ if (this.enraged || this.dead) return; this.enraged = true; this.act *= 1.3; this.rage = 1; if (this.st === 'engage' || this.st === 'idle') this.roar(1.15); this.slamCd = Math.min(this.slamCd, 0.5); this.throwCd = Math.min(this.throwCd, 0.6); this.chargeCd = Math.min(this.chargeCd, 1); const c = this.center, sd = Math.random() * 90, s = 1.3 * this.k; this.G.fx.play(0.55, (b, t) => E.burst(b, c, UP, t, s, PAL.blood, sd)); this.G.sfx.play('agnecroar', c, 1, this.giant ? 0.65 : 0.85); }
  /** Оторвало руку — вздрогнул и дерётся другой; ногу — рухнул и дальше ползёт. */
  onSever(id){
    const C = this.K.clips, G = this.G, s = id % 2 ? 'R' : 'L', r = this.poser.track(C.roar); if (r){ r.goal = 0; r.rate = 10; } this.held = null; this.glide = false; this.wWalk = 0;
    if (id > 1){ if (this.low) return; this.low = true; this.height *= 0.42; this.st = 'fall'; this.stT = 0; this.cur = C['fall' + s]; this.poser.play(this.cur, 0.07, this.giant ? 0.82 : 1, true); G.sfx.play('agnecroar', this.eye, 0.8, (this.giant ? 0.8 : 1.15) * range(0.95, 1.05)); return; }
    if (this.st === 'fall') return; this.st = 'engage'; this.hurtT = 0.72; this.cur = null; this.poser.play(this.low ? this.crawlClip() : C.idle, 0.12, this.low ? 0.12 : 1); this.poser.play(C['tear' + s], 0.05, 1, true); this.slamCd = Math.max(this.slamCd, 0.4); this.throwCd = Math.max(this.throwCd, 0.8); this.chargeCd = Math.max(this.chargeCd, 0.8); if (!this.has(0) && !this.has(1)) this.chargeCd = Math.min(this.chargeCd, 1); G.sfx.play('agnecroar', this.eye, 0.75, (this.giant ? 0.8 : 1.2) * range(0.95, 1.05));
  }
  knee(T){
    if (this.dead || this.gone || this.rising || this.st === 'fall') return; const C = this.K.clips, G = this.G, r = this.poser.track(C.roar); if (r){ r.goal = 0; r.rate = 10; }
    if (this.held){ const q = this.fist; for (let i = 0; i < 5; i++) G.gore.gib(q, [range(-1.5, 1.5), range(0, 2), range(-1.5, 1.5)], range(0.10, 0.20) * this.k, 1); G.sfx.play('rockhit', q, 0.5, 1.2); }
    this.held = null; this.glide = false; this.wWalk = 0; this.stT = 0; this.kneeT = T; this.slamCd = Math.max(this.slamCd, T + 0.3); this.throwCd = Math.max(this.throwCd, T + 0.6); this.chargeCd = Math.max(this.chargeCd, T + 0.6); G.sfx.play('agnecroar', this.eye, 0.7, (this.giant ? 0.8 : 1.25) * range(0.96, 1.04));
    if (this.low){ this.st = 'engage'; this.hurtT = T; this.cur = null; this.poser.play(this.crawlClip(), 0.12, 0.12); return; } this.st = 'knee'; this.cur = C.knee; this.poser.play(this.cur, 0.06, 1, true);
  }
  crawlClip(){ const C = this.K.clips, l = this.has(0), r = this.has(1); return l && r ? C.crawl : r ? C.crawl1R : l ? C.crawl1L : C.crawl0; }
  /** Лёжа: ползёт к герою, вблизи бьёт кулаком в пол, издали бросает камень. */
  engageLow(dt, to, dy, dist){
    const G = this.G, C = this.K.clips, h = G.hero, l = this.has(0), r = this.has(1), c = this.crawlClip(), any = l || r; if (!any || this.lost2) this.bleedOut(dt, any ? 0.14 : 0.09); if (this.dead) return; if (!h.alive){ this.poser.play(c, 0.3, 0.12); return; } const see = G.rays.clear(this.eye, h.chest), ya = Math.abs(this.yawTo(h.feet)); this.hand = r && (!l || Math.random() < 0.6) ? 1 : 0; const s = this.hand ? 'R' : 'L';
    if (any && dist < 4.2 * this.k && dy > -1.5 && dy < 2.5 * this.k && ya < 50 && this.slamCd <= 0){ this.begin('slam', C['cslam' + s]); G.sfx.play('agnecwind', this.eye, 0.6, this.giant ? 0.85 : 1.1); return; }
    if (any && dist > 6 && dist < 45 && this.throwCd <= 0 && see && ya < 40 && G.turn('ranged')){ this.begin('throw', C['cthrow' + s]); return; }
    if (this.fixed || dist < 2.0 * this.k){ this.turn(to[0], to[2], 55, dt); this.poser.play(c, 0.3, ya > 12 ? 0.55 : 0.12); const w = this.poser.track(c); if (w) w.speed = ya > 12 ? 0.55 : 0.12; return; }
    const n = G.nav.steer(this.p[0], this.p[2], h.feet[0], h.feet[2], this.mask, this.p[1], h.feet[1]), pb = this.enraged ? 1.45 : 1.15; this.poser.play(c, 0.25, pb); const w = this.poser.track(c); if (w) w.speed = pb; this.turn(n.x, n.z, 70, dt); const al = clamp01((Math.sin(this.yaw) * n.x + Math.cos(this.yaw) * n.z) * 0.7 + 0.4), st = this.poser.step * this.scale * al; this.move(Math.sin(this.yaw) * st, Math.cos(this.yaw) * st); this.smear(st); this.stepS += st; if (this.stepS > 0.9 * this.scale){ this.stepS = 0; G.sfx.play('drag', this.p, 0.5, range(0.88, 1.1) / Math.sqrt(this.scale), 0.08); }
  }
  onClip(c, ev){ const C = this.K.clips; if (ev === 'thud'){ const q = this.center; G_thud(this.G, q, this.k); return; } if (c === this.cur && this.st === 'slam' && ev === 'hit') this.doSlam(); else if (c === this.cur && this.st === 'throw' && ev === 'grab') this.grab(); else if (c === this.cur && this.st === 'throw' && ev === 'throw') this.toss(); else if (c === C.charge && ev === 'go'){ this.glide = true; this.hitDone = false; this.G.sfx.play('charge', this.center, 1, this.giant ? 0.8 : 1); } else if (c === C.charge && ev === 'stop') this.glide = false; }
  begin(st, c){ const r = this.poser.track(this.K.clips.roar); if (r){ r.goal = 0; r.rate = 8; } this.cur = c; this.st = st; this.stT = 0; this.slamDone = false; this.wWalk = 0; this.poser.play(c, 0.18, this.act, true); }
  /** Шаг внутри удара: тело идёт за опорной ногой, но не сквозь героя. */
  lunge(dist){ const s = this.poser.step * this.scale; if (s > 0 && dist > this.radius + 0.9 && !this.fixed) this.move(Math.sin(this.yaw) * s, Math.cos(this.yaw) * s); }
  /** Нога встала: пыль и крошка из-под стопы. */
  thud(k){ this.side = !this.side; const q = this.world(this.K.foot[this.side ? 0 : 1]), g = [q[0], this.p[1] + 0.05, q[2]]; if (len(sub(g, this.G.hero.feet)) > 45) return; for (let i = 0; i < 3; i++) this.G.gore.puff(add(g, [range(-0.2, 0.2), 0, range(-0.2, 0.2)]), 0.16 * this.k, 0.85 * this.k * k, [0.52, 0.47, 0.42], 0.42, range(0.5, 0.8), [range(-0.7, 0.7), 0.35, range(-0.7, 0.7)]); if (k > 1 || this.giant) this.G.gore.gib(g, [range(-1.2, 1.2), range(1, 2.4), range(-1.2, 1.2)], range(0.05, 0.10) * this.k, 1); }
  done(c){ const t = this.poser.time(c); return t < 0 || t >= c.T - 0.02; }
  tick(dt){
    if (!this.checked){ this.checked = true; const q = this.riseTo || this.p; this.fixed = !this.G.nav.walkAt(q[0], q[2], this.mask, q[1]); }
    if (!this.base(dt)){ this.animate(dt); return; } const G = this.G, C = this.K.clips, h = G.hero, to = sub(h.feet, this.p), dy = to[1], dist = flat(to); this.stT += dt; this.slamCd -= dt; this.throwCd -= dt; this.chargeCd -= dt; if (this.hurtT > 0) this.hurtT -= dt;
    if (!this.alerted && h.alive){ this.seen = this.sees(48) ? this.seen + dt : 0; if (this.seen > 0.3 || dist < 9) this.alert(); }
    switch (this.st){
      case 'idle': this.poser.play(C.idle, 0.3); break;
      case 'engage': if (this.hurtT > 0){ this.turn(to[0], to[2], 60, dt); break; } if (this.low) this.engageLow(dt, to, dy, dist); else this.engage(dt, to, dy, dist); if (this.gone) return; break;
      case 'fall': if (this.done(this.cur)){ this.st = 'engage'; this.slamCd = Math.max(this.slamCd, 0.3); } break;
      case 'slam': this.lunge(dist); if (this.poser.time(this.cur) < 0.55) this.turn(to[0], to[2], this.low ? 70 : 160, dt); if (this.done(this.cur)){ this.st = 'engage'; this.slamCd = range(2.4, 3.2) * this.cdK * (this.has(0) && this.has(1) ? 1 : 1.3); } break;
      case 'throw': this.lunge(dist); if (this.poser.time(this.cur) < 1) this.turn(to[0], to[2], this.low ? 80 : 150, dt); if (this.done(this.cur)){ this.st = 'engage'; this.throwCd = range(2, 2.8) * this.cdK; this.held = null; } break;
      case 'charge': this.charging(dt, to, dist); break;
      case 'knee': if (this.stT >= this.kneeT || this.done(this.cur)) this.st = 'engage'; break;
    }
    if (!this.fixed) this.snap(dt, 10); this.animate(dt);
  }
  engage(dt, to, dy, dist){
    const G = this.G, C = this.K.clips, h = G.hero; if (!h.alive){ this.poser.play(C.idle, 0.3); return; } const see = G.rays.clear(this.eye, h.chest), R = 5.5 * this.k, l = this.has(0), r = this.has(1), any = l || r; this.hand = r ? 1 : 0;
    if (any && dist < R && dy > -1.5 && dy < 4 * this.k && this.slamCd <= 0){ this.begin('slam', l && r ? C.slam : r ? C.oneR : C.oneL); G.sfx.play('agnecwind', this.eye, 0.7, this.giant ? 0.75 : 1); return; }
    if (!this.fixed && dist > (any ? 7 : 2.6) && dist < 22 && Math.abs(dy) < 2 && this.chargeCd <= 0 && see && Math.abs(this.yawTo(h.feet)) < 70 && G.nav.line(this.p[0], this.p[2], h.feet[0], h.feet[2], this.mask, this.p[1])){ this.begin('charge', C.charge); this.glide = false; G.sfx.play('agnecwind', this.eye, 0.8, this.giant ? 0.8 : 1.15); return; }
    if (any && dist > 8 && dist < 55 && this.throwCd <= 0 && see && Math.abs(this.yawTo(h.feet)) < 50 && G.turn('ranged')){ this.begin('throw', r ? C.throw : C.throwL); return; }
    if (this.fixed || dist < R * 0.75){ if (Math.abs(this.yawTo(h.feet)) > 14){ this.poser.play(C.walk, 0.22, 1.35); const w = this.poser.track(C.walk); if (w) w.speed = 1.35; } else this.poser.play(C.idle, 0.35); this.wWalk = 0; this.turn(to[0], to[2], 140, dt); return; }
    const s = G.nav.steer(this.p[0], this.p[2], h.feet[0], h.feet[2], this.mask, this.p[1], h.feet[1]), pb = (this.giant ? 1.6 : 2) * (this.enraged ? 1.3 : 1); this.poser.play(C.walk, 0.3, pb); const w = this.poser.track(C.walk); if (w) w.speed = pb; this.turn(s.x, s.z, 120, dt);
    this.wWalk += (1 - this.wWalk) * Math.min(1, dt * pb * 3.5); const al = clamp01((Math.sin(this.yaw) * s.x + Math.cos(this.yaw) * s.z) * 0.6 + 0.5), st = this.poser.step * this.scale * al; this.move(Math.sin(this.yaw) * st, Math.cos(this.yaw) * st);
    this.stepS += st; if (this.stepS > 1.15 * this.scale){ this.stepS = 0; this.thud(1); G.sfx.play('stomp', this.p, this.giant ? 0.75 : 0.45, (this.giant ? 0.75 : 1) * range(0.9, 1.1), 0.06); if (dist < 16) h.addShake((this.giant ? 0.14 : 0.06) * (1 - dist / 16)); }
  }
  doSlam(){
    if (this.slamDone) return; this.slamDone = true; const G = this.G, h = G.hero, g = this.giant, l = this.has(0), r = this.has(1), a = this.world(this.K.handL), b = this.world(this.K.handR), one = this.cur !== this.K.clips.slam, rt = one ? /R$/.test(this.cur.name) : true, q = !one ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] : (rt ? b : a).slice(); q[1] = G.rays.ground(q[0], q[1], q[2], this.p[1]);
    // двумя руками — в полную силу; одной — волна короче и слабее; лёжа — ещё меньше
    const f = !one ? [g ? 12 : 14, g ? 22 : 16, g ? 30 : 25, g ? 30 : 25] : this.low ? [g ? 10 : 12, g ? 11 : 7.5, g ? 20 : 15, g ? 24 : 18] : [g ? 12 : 14, g ? 16 : 11, g ? 24 : 18, g ? 27 : 21], w = new Shockwave(G, q, f[0], f[1], f[2]);
    for (let i = 0; i < 7; i++) G.gore.gib(add(q, UP, 0.2), [range(-4, 4), range(3, 7), range(-4, 4)], range(0.15, 0.32) * this.k, 1); const d = len(sub(h.feet, q)); if (d < (one ? 2.2 : 2.6) * this.k) w.done = h.damage(f[3], q, 12) || w.done; if (d < 30) h.addShake(0.6 * (1 - d / 30));
  }
  get fist(){ return this.world(this.hand ? this.K.handR : this.K.handL); }
  grab(){ this.held = {rot: [Math.random() * 6, Math.random() * 6], shape: Math.floor(Math.random() * 6), size: 0.5 * this.scale}; const q = this.fist, g = [q[0], this.floor(q, this.p[1]), q[2]]; this.G.gore.puff(add(g, UP, 0.2), 0.6 * this.k, 2 * this.k, [0.5, 0.45, 0.4], 0.7, 0.8, [0, 0.6, 0]); for (let i = 0; i < 4; i++) this.G.gore.gib(add(g, UP, 0.1), [range(-2, 2), range(2, 4), range(-2, 2)], 0.14 * this.k, 1); this.G.sfx.play('rockgrab', g, 0.8, range(0.95, 1.1)); }
  toss(){
    const G = this.G, h = G.hero, from = this.fist; this.held = null; if (!h.alive) return; const g = this.giant, sp = g ? 26 : 30, gr = 9, tg = add(h.chest, UP, -0.3), v = [h.vel[0], 0, h.vel[2]]; let T = len(sub(tg, from)) / sp; for (let i = 0; i < 2; i++) T = len(sub(add(tg, v, T * 0.8), from)) / sp; const aim = add(tg, v, T * 0.8), V = sub(aim, from).map(x => x / T); V[1] += 0.5 * gr * T;
    new Shot(G, {kind: 'rock', p: from, src: this.center, v: V, g: gr, r: 0.35 * this.k, size: 0.6 * this.k, dmg: g ? 30 : 20, knock: 7, splash: 2.5, life: 6, shards: true, spin: [range(4, 8), range(4, 8)], shape: Math.floor(Math.random() * 6)}); G.sfx.play('throw', from, 0.9, g ? 0.8 : 1);
  }
  charging(dt, to, dist){
    const G = this.G, C = this.K.clips, h = G.hero, t = this.poser.time(C.charge); if (!this.glide && t < 0.45) this.turn(to[0], to[2], 420, dt); if (this.glide && dist > 2) this.turn(to[0], to[2], 40, dt); const s = this.poser.step * this.scale, x = this.p[0], z = this.p[2]; this.move(Math.sin(this.yaw) * s, Math.cos(this.yaw) * s);
    if (this.glide){
      if (s > 0.05 && Math.hypot(this.p[0] - x, this.p[2] - z) < s * 0.3){ this.glide = false; const q = add(this.center, this.fwd, this.radius); G.gore.puff(q, 0.8, 2.5, [0.5, 0.45, 0.4], 0.7, 0.7, [0, 0.5, 0]); G.sfx.play('rockhit', q, 0.8, 1); }
      if (Math.random() < dt * 20) G.gore.puff(add(this.p, UP, 0.2), 0.4, 1.4, [0.55, 0.5, 0.45], 0.5, 0.5, [0, 0.4, 0]); this.stepS += s; if (this.stepS > 1.6 * this.scale){ this.stepS = 0; this.thud(1.6); G.sfx.play('stomp', this.p, 0.7, range(1.1, 1.3)); }
      if (!this.hitDone && h.alive){ const d = sub(h.feet, this.p); if (flat(d) < this.radius + 0.9 && d[1] > -1 && d[1] < this.height){ this.hitDone = h.damage(this.giant ? 35 : 25, add(this.p, this.fwd, -1), 15); if (this.hitDone) h.addShake(0.7); } }
    }
    if (this.done(C.charge)){ this.st = 'engage'; this.glide = false; this.chargeCd = range(4, 5.5) * this.cdK * (this.has(0) || this.has(1) ? 1 : 0.55); }
  }
  die(H){
    this.held = null; const G = this.G, near = G.enemies.filter(a => a instanceof Agnec && a !== this && !a.dead && !a.enraged && a.alerted && len(sub(a.p, this.p)) < 70).sort((a, b) => len(sub(a.p, this.p)) - len(sub(b.p, this.p))); for (const a of near.slice(0, 2)) a.enrage();
    if (this.perish(H)){ G.hero.addShake(0.2); G.sfx.play('agnecdie', this.center, 0.95, this.giant ? 0.75 : 1); return; }
    this.gibs(this.giant ? 44 : 32, this.scale * 1.35, H.dir.map(x => x * 3.5), 2.2, this.shatter(H, {n: this.G.coarse ? 5 : 7, push: H.dir.map(x => x * 3), waist: 0.95, neck: 0.65, p: 0.6})); G.hero.addShake(0.35); G.sfx.play('agnecdie', this.center, 1, this.giant ? 0.75 : 1); G.sfx.play('gibbig', this.center, 1, range(0.92, 1.05)); this.remove();
  }
}

// ==================================================================== МАГ
export class Mage extends Enemy {
  constructor(G, pos, yaw){ super(G, 'mage', pos, yaw); Object.assign(this, {title: 'Маг', hp: 400, max: 400, radius: 0.6, height: 4, mask: HUGE, orbs: [6, 1]}); this.st = 'idle'; this.cast = null; this.lightCd = 1.5; this.wallCd = 0; this.healCd = 4; this.fistCd = 2; this.speed = 1; this.healing = false; this.healHurt = 0; this.phase2 = false; this.at = [0, 0, 0]; this.healK = 0; this.targets = []; this.poser.play(this.K.clips.stance, 0); this.poser.track(this.K.clips.stance).t = Math.random() * 16; this.poser.pose(); G.fx.tie(() => !this.gone, (b, t) => this.draw(b, t)); }
  get eye(){ return this.world(this.K.head); }
  get tip(){ return this.world(this.K.tipL); }
  /** Покой: стоит или сидит на подогнутой ноге. */
  rest(fade){ const C = this.K.clips; this.poser.play(this.low ? this.sit : C.stance, fade); }
  is(n){ const C = this.K.clips; return !!this.cast && (this.cast === C[n] || this.cast.base === C[n]); }
  /** Без левой руки нет молнии, без правой — кулака, без любой — стены и лечения. Без ноги оседает на колено и дальше не ходит. */
  onSever(id){
    const C = this.K.clips, G = this.G, s = id % 2 ? 'R' : 'L'; G.sfx.play('magebreak', this.center, 0.8, 0.8); if (this.healing) this.healCd = 6; this.healing = false; this.cast = null; this.hurtT = 0.7; this.lightCd = Math.max(this.lightCd, 0.6); this.fistCd = Math.min(this.fistCd, 1.2);
    if (id > 1){ if (this.low) return; this.low = true; this.height *= 0.55; this.sit = C['kneel' + s]; this.st = 'fall'; this.poser.stop(0.1); this.cur = C['kfall' + s]; this.poser.play(this.cur, 0.08, 1, true); return; }
    if (this.st === 'fall') return; this.st = 'engage'; this.rest(0.15); this.poser.play(C['tear' + s], 0.05, 1, true);
  }
  /** Заклинание сорвано, падает на колено; без ноги и так на колене — просто не колдует. */
  knee(T){
    if (this.dead || this.gone || this.rising || this.st === 'fall') return; const C = this.K.clips, c = this.center; if (this.healing) this.healCd = 6; if (this.cast){ this.G.fx.play(0.55, (b, t) => E.burst(b, c, UP, t, 0.9, PAL.storm, 7)); if (this.cast.mask){ const t = this.poser.track(this.cast); if (t){ t.goal = 0; t.rate = 9; } } }
    this.healing = false; this.cast = null; this.kneeT = T; this.lightCd = Math.max(this.lightCd, T + 0.5); this.fistCd = Math.max(this.fistCd, T + 0.5); this.wallCd = Math.max(this.wallCd, T + 0.4); this.G.sfx.play('magebreak', c, 0.9, 0.9);
    if (this.low){ this.st = 'engage'; this.hurtT = T; this.rest(0.15); return; } this.st = 'knee'; this.cur = C.knee; this.poser.play(this.cur, 0.06, 1, true);
  }
  onAlert(){ if (this.st === 'idle') this.st = 'engage'; this.G.sfx.play('magehum', this.p, 0.6, 1, 0.5); }
  onHurt(H, dmg){
    if (this.healing) this.healHurt += dmg; const c = this.center;
    if (this.healing && this.healHurt >= 60){ this.healing = false; if (this.cast && this.cast.mask){ const t = this.poser.track(this.cast); if (t){ t.goal = 0; t.rate = 7; } } this.rest(0.15); this.st = 'engage'; this.cast = null; this.healCd = 6; this.G.fx.play(0.55, (b, t) => E.burst(b, c, UP, t, 0.9, PAL.life, 7)); this.G.sfx.play('magebreak', c, 0.9, 1); }
    if (!this.phase2 && this.hp < this.max * 0.5 && this.hp > 0){ this.phase2 = true; this.speed = 1.15; this.G.fx.play(0.55, (b, t) => E.burst(b, c, UP, t, 1.4, PAL.ice, 5)); this.G.sfx.play('magerage', c, 1, 1); }
  }
  onClip(c0, ev){ const C = this.K.clips, c = c0.base || c0; if (ev === 'thud'){ G_thud(this.G, this.world({b: 0, p: [this.K.S.at[0], this.K.S.at[1], this.K.S.at[2]]}), 1.2); return; } if (c0 !== this.cast) return; if (c === C.lightning && ev === 'hit') this.strike(); else if (c === C.wall && ev === 'hit') this.raise(); else if (c === C.heal && ev === 'on'){ this.healing = true; this.healHurt = 0; } else if (c === C.heal && ev === 'off') this.healing = false; else if (c === C.fist && ev === 'hit') this.punch(); }
  tick(dt){
    const C = this.K.clips; if (!this.base(dt)){ this.animate(dt); return; } const G = this.G, h = G.hero, to = sub(h.feet, this.p), dist = flat(to); this.lightCd -= dt; this.wallCd -= dt; this.healCd -= dt; this.fistCd -= dt; this.healK = toward(this.healK, this.healing ? 1 : 0, dt * 3.5);
    if (!this.alerted && h.alive){ this.seen = this.sees(50) ? this.seen + dt : 0; if (this.seen > 0.3 || dist < 10) this.alert(); } if (this.healing) this.doHeal(dt);
    if (this.hurtT > 0) this.hurtT -= dt; if (this.st === 'idle') this.rest(0.3); else if (this.st === 'engage'){ if (this.hurtT > 0) this.turn(to[0], to[2], 50, dt); else this.engage(dt, to, dist); if (this.gone) return; } else if (this.st === 'fall'){ const u = this.poser.time(this.cur); if (u < 0 || u >= this.cur.T - 0.02){ this.st = 'engage'; this.rest(0.2); } }
    else if (this.st === 'knee'){ const u = this.poser.time(this.cur); this.kneeT -= dt; if (this.kneeT <= 0 || u < 0 || u >= this.cur.T - 0.02){ this.st = 'engage'; this.rest(0.3); } }
    else if (this.st === 'cast'){ const u = this.poser.time(this.cast), until = this.is('lightning') ? 0.6 : this.is('fist') ? 0.8 : 0.5; if (u < until) this.turn(to[0], to[2], this.low ? 90 : 160, dt); if (u < 0 || u >= this.cast.T - 0.02){ this.st = 'engage'; this.cast = null; this.healing = false; this.rest(0.25); } }
    this.snap(dt, 10); this.animate(dt);
  }
  engage(dt, to, dist){
    const G = this.G, C = this.K.clips, h = G.hero, l = this.has(0), r = this.has(1), both = l && r; if (!l && !r || this.lost2){ this.bleedOut(dt, this.low ? 0.12 : 0.07); if (this.dead) return; } if (!h.alive){ this.rest(0.3); return; } const see = G.rays.clear(this.eye, h.chest), ya = Math.abs(this.yawTo(h.feet));
    if (both && this.wallCd <= 0 && (dist < 9 || this.recent >= 60) && ya < 80){ this.begin(C.wall); this.wallCd = 10; return; }
    if (both && !this.phase2 && this.healCd <= 0 && G.enemies.some(e => e !== this && !e.dead && !e.boss && e.hp < e.max * 0.7 && len(sub(e.p, this.p)) < 16)){ this.begin(C.heal); this.healCd = 9; return; }
    if (see && dist < 45){ if (r && (this.phase2 || !l) && this.fistCd <= 0 && dist < 40 && ya < 40 && G.turn('ranged')){ this.begin(C.fist); this.fistCd = 3.5; return; } if (l && this.lightCd <= 0 && ya < 60 && G.turn('ranged')){ this.begin(C.lightning); this.lightCd = this.phase2 ? range(2.4, 2.9) : range(3, 3.5); return; } }
    if (this.low){ this.rest(0.3); this.turn(to[0], to[2], 60, dt); return; } let goal = null; if (dist < (both ? 11 : 14)){ const a = dist > 0.1 ? [-to[0] / dist, -to[2] / dist] : [-Math.sin(this.yaw), -Math.cos(this.yaw)]; goal = [this.p[0] + a[0] * 8, this.p[2] + a[1] * 8]; if (!G.nav.walkAt(goal[0], goal[1], this.mask, this.p[1])) goal = G.nav.around(this.p[0], this.p[2], 5, 9, this.mask, this.p[1]) || goal; goal[2] = this.p[1]; } else if (dist > 24 || !see) goal = [h.feet[0], h.feet[2], h.feet[1]];
    if (goal){ const s = G.nav.steer(this.p[0], this.p[2], goal[0], goal[1], this.mask, this.p[1], goal[2]); this.poser.play(C.walk, 0.25, 2.2); this.turn(s.x, s.z, 200, dt); const al = clamp01((Math.sin(this.yaw) * s.x + Math.cos(this.yaw) * s.z) * 0.7 + 0.4), st = this.poser.step * this.scale * al; this.move(Math.sin(this.yaw) * st, Math.cos(this.yaw) * st); this.stepS = (this.stepS || 0) + st; if (this.stepS > 1.3){ this.stepS = 0; G.sfx.play('stomp', this.p, 0.4, range(1.05, 1.2), 0.06); } }
    else { this.rest(0.3); this.turn(to[0], to[2], 140, dt); }
  }
  begin(c){
    const C = this.K.clips, G = this.G, h = G.hero; if (this.low) this.rest(0.2); this.st = 'cast'; this.cast = this.low ? C[c.name + 'K'] : c; this.poser.play(this.cast, 0.2, this.speed, true);
    if (c === C.lightning){ const th = c.events[0][0] / this.speed, a = add(h.feet, [h.vel[0], 0, h.vel[2]], th * 0.85); a[1] = G.rays.ground(a[0], a[1] + 2, a[2], h.feet[1], 1.6, 8); this.at = a; G.fx.play(th + 0.03, (b, t) => { if (!this.gone && this.is('lightning')) target(b, a, clamp01(t / th), t, 2.4, PAL.blood); }); G.sfx.play('charge2', this.eye, 0.7, 1 / this.speed); }
    else if (c === C.heal){ const p = add(this.p, UP, 0.06); G.fx.play(1.2, (b, t) => b.decal(p, 0.6 + 16 / 0.86 * (t / 1.2), E.K.RING, t / 1.2, 0.4, 0.8, PAL.life[0], PAL.life[1], 0.9)); G.sfx.play('heal', this.p, 0.8, 1); }
  }
  strike(){
    const G = this.G, h = G.hero; let at = this.at; const sky = add(add(at, UP, 30), [range(-2, 2), 0, range(-2, 2)]), direct = G.rays.clear(this.tip, add(at, UP, 0.6)), sd = Math.random() * 90; let from = direct ? this.tip : sky; if (!direct){ const d = sub(at, sky), l = len(d), w = G.rays.ray(sky, d.map(x => x / l), l - 0.3); if (w) at = w.p.slice(); }      // над героем крыша — молния с неба бьёт в крышу
    G.fx.play(1.4, (b, t) => { if (direct && t < 0.55 && !this.gone) from = this.tip; E.lightning(b, from, at, t, sd, PAL.storm, UP, 1.25, 1.7); }); G.sfx.play('thunder', at, 1, range(0.92, 1.06)); G.gore.mark(at, UP, 2.2, 1);
    if (h.alive){ const d = sub(h.feet, at); if (flat(d) < 2.4 && d[1] > -0.5 && d[1] < 3) h.damage(30, at, 6); const l = len(d); if (l < 20) h.addShake(0.35 * (1 - l / 20)); }
  }
  raise(){ const h = this.G.hero, d = norm([h.feet[0] - this.p[0], 0, h.feet[2] - this.p[2]]), q = add(this.p, d, 4.2); q[1] = this.floor(q, this.p[1]); new MageWall(this.G, q, d); }
  doHeal(dt){ this.targets = []; for (const e of this.G.enemies){ if (e === this || e.dead || e.boss || len(sub(e.p, this.p)) > 16) continue; this.targets.push(e); if (e.hp < e.max) e.hp = Math.min(e.max, e.hp + e.max * 0.5 * dt / 2.05); } }
  draw(b, t){
    if (this.gone) return; const C = this.K.clips; if (this.st === 'cast' && this.is('lightning')){ const u = this.poser.time(this.cast), hit = C.lightning.events[0][0]; if (u >= 0 && u < hit) E.lightning(b, this.tip, this.tip, u - hit, 5, PAL.storm); }
    if (this.healK <= 0.01) return; E.heal(b, this.p, t, this.healK, 2.3, 2.6, PAL.life); if (!this.healing) return; const R = this.world(this.K.handR), L = this.world(this.K.handL); this.targets.forEach((e, i) => { if (e.dead) return; const c = e.center; E.healLink(b, len(sub(R, c)) < len(sub(L, c)) ? R : L, c, t, i * 1.7, PAL.life); });
  }
  punch(){ const G = this.G, h = G.hero, c = this.world(this.K.handR), v = lead(c, h.chest, h.vel, 18, 0.6); new Shot(G, {kind: 'fist', p: c, src: this.center, v, homing: 60, homingT: 1.5, dmg: 30, knock: 8, life: 5, r: 0.45, pal: PAL.ice, shootHp: 20, hitR: 0.85, yaw: this.yaw, hist: []}); const d = norm(v); G.fx.play(0.55, (b, t) => E.burst(b, c, d, t, 0.28, PAL.ice, 3)); G.sfx.play('magefist', c, 1, 1); }
  die(H){ this.healing = false; if (this.perish(H)){ this.G.sfx.play('magedie', this.center, 0.95, 1); this.G.hero.addShake(0.15); return; } this.gibs(34, 1.5, H.dir.map(x => x * 3.2), 1.9, this.shatter(H, {n: this.G.coarse ? 5 : 7, push: H.dir.map(x => x * 2.8), waist: 0.9, neck: 0.65, p: 0.6})); this.G.sfx.play('magedie', this.center, 1, 1); this.G.sfx.play('gibbig', this.center, 1, 1); this.G.hero.addShake(0.25); this.remove(); }
}
/** Красный круг под ногами: сжимается к мигу удара. */
export function target(b, p, k, t, r, C){ const q = add(p, UP, 0.05), [A, B] = C; b.decal(q, r * (1.55 - 0.55 * smooth(k)), E.K.RUNE, 0.05, 0.35, 0.55 + 0.75 * k, A, B); b.decal(add(p, UP, 0.04), r, E.K.GLOW, 0, 0, 0.35 + 0.8 * k, B, B); b.decal(add(p, UP, 0.06), Math.max(0.05, r * (1 - k)), E.K.RING, 0.15, 0.6, 0.9, A, B, 0.9); }

// ==================================================================== ЛУЧНИК
export class Archer extends Enemy {
  constructor(G, pos, yaw){ super(G, 'archer', pos, yaw); Object.assign(this, {title: 'Лучник', hp: 200, max: 200, radius: 1.2, height: 3, orbs: [4, 1]}); this.flying = true; this.lift = this.extra = this.K.HOVER_Y; this.st = 'idle'; this.phase = Math.random() * 6; this.ww = 0; this.bank = 0; this.py = yaw; this.shotCd = range(1.5, 2.6); this.volleyCd = range(4, 7); this.dashCd = 0; this.acc = 0; this.accT = 0; this.repick = 0; this.v = [0, 0, 0]; this.oa = Math.random() * 6.28; this.or = 20; this.oalt = 4; this.inHand = false; this.holdK = 0; this.act = null; this.dc = null; this.downT = 0; this.downV = 0; this.loco(0); this.poser.pose(); G.fx.tie(() => !this.gone, (b, t) => this.draw(b, t)); }
  get center(){ return this.world(this.K.chest); }
  get eye(){ return this.world(this.K.head); }
  onAlert(){ if (this.st === 'idle'){ this.st = 'fly'; this.repick = 0; } this.G.sfx.play('archercry', this.eye, 0.6, range(0.95, 1.1), 0.4); }
  /** Видит ли грудь героя: ни стены между ними, ни тела внутри стены. */
  open(){ const c = this.center; return this.G.rays.clear(c, this.G.hero.chest) && !this.G.rays.check(c, 0.1); }
  giveUp(){ if (this.dead) return; this.st = this.ground ? 'ground' : 'fly'; this.act = null; this.inHand = false; this.repick = 0; if (!this.ground) this.poser.stop(0.2); this.shotCd = Math.max(this.shotCd, 0.5); }
  get bow(){ return this.has(0) && this.has(1); }
  /** Крыло — падает и дальше ходит по земле. Рука — из лука больше не выстрелить: в воздухе пикирует на героя, на земле бьёт уцелевшей. Нога — на земле ползёт. */
  onSever(id){
    const C = this.K.clips, G = this.G, s = id % 2 ? 'R' : 'L'; this.inHand = false; this.act = this.dc = null; this.acc = 0; G.sfx.play('archercry', this.eye, 0.8, range(1.05, 1.2));
    if (id > 3){ if (this.ground) return; this.ground = true; this.st = 'plunge'; this.downV = -3.5; this.downT = 0; this.sp = id === 4 ? 1 : -1; const f = this.footing(26); if (f){ const T = 1.1, k = Math.min(1, 15 * T / Math.max(0.1, Math.hypot(f[0] - this.p[0], f[1] - this.p[2]))); this.v = [(f[0] - this.p[0]) / T * k * 1.6, 0, (f[1] - this.p[2]) / T * k * 1.6]; } this.poser.stop(0.1); this.poser.play(C.spin, 0.12, 1, true); G.sfx.play('wings', this.center, 0.9, 0.8); return; }
    if (this.st === 'plunge') return; if (this.ground){ if (id > 1 && !this.crip){ this.crip = true; this.height = 1.1; this.st = 'topple'; this.cur = C['fall' + s]; this.poser.play(this.cur, 0.08, 1, true); return; } if (this.st === 'topple' || this.st === 'gup') return; this.st = 'ground'; } else if (this.st === 'act' || this.st === 'dash'){ this.st = 'fly'; this.repick = 0; this.poser.stop(0.15); }
    this.hurtT = 0.7; if (id < 2) this.poser.play(C['tear' + s], 0.05, 1, true); this.diveCd = 1.4;
  }
  onHurt(H, d){ this.acc += d; this.accT = 1.2; if (!this.ground && !['fall', 'dash', 'hooked', 'down', 'dive'].includes(this.st) && this.acc >= 50 && this.dashCd <= 0 && !this.dead) this.startDash(); }
  onClip(c, ev){ const C = this.K.clips; if (ev === 'thud'){ G_thud(this.G, this.center, 0.9); return; } if (c === this.cur && ev === 'hit' && this.st === 'claw'){ this.clawHit(); return; } if (this.dead || c !== C.shot && c !== C.volley && c !== C.shotK || c !== this.act) return; if (!this.open()){ this.giveUp(); return; } if (ev === 'nock'){ this.inHand = true; this.holdK = 0; this.G.sfx.play('bowdraw', this.eye, 0.6, c !== C.volley ? 1 : 1.35); } else if (ev === 'fire'){ this.inHand = false; if (c !== C.volley) this.fire(25, 0.9); else this.fire(15, [0.9, 1.3, 0.45][Math.min(this.fired, 2)]); this.fired++; } }
  get chainLight(){ return true; }
  chainPull(to, dt){ if (this.dead || this.st === 'fall') return true; if (this.st !== 'hooked'){ this.st = 'hooked'; if (!this.ground) this.poser.stop(0.1); this.act = this.dc = null; this.inHand = false; this.v = [0, 0, 0]; } this.downT = 0; this.turn(to[0] - this.p[0], to[2] - this.p[2], 720, dt); return this.pullStep(to, 2.6, dt); }
  chainFree(){ if (this.dead || this.st !== 'hooked') return; this.st = 'down'; this.downT = 0; this.downV = 0; }
  launch(){ if (this.dead || this.rising || this.ground || this.st === 'fall' || this.st === 'hooked') return; this.st = 'down'; this.downT = 0; this.downV = 14; this.poser.stop(0.1); this.act = this.dc = null; this.inHand = false; this.v = [0, 0, 0]; }
  downed(dt){ this.downT += dt; const p = this.p, u = Math.max(1.5, this.lift + this.height * 0.5), g = this.floor(p, -999, u, 160); if (g < -900){ if (this.downT > 3) this.burst([0, 1, 0]); } else if (g > p[1]){ this.extra = Math.max(0.1, this.extra - (g - p[1])); p[1] = g; }   // цепь притянула ниже пола — встаёт на пол
    this.downV += 30 * dt; const was = p[1] > g + 0.05; p[1] = Math.max(g, p[1] - this.downV * dt); if (p[1] <= g + 0.05){ if (was && this.downV > 4){ this.G.gore.puff(add(p, UP, 0.4), 0.8, 3, [0.5, 0.45, 0.4], 0.6, 0.7, [0, 0.5, 0]); this.G.sfx.play('bodyfall', p, 0.9, 0.85); this.downT = 0; } this.downV = 0; } this.lift = this.extra = toward(this.extra, 0.1, dt * 9); if (this.downT > 1 && this.downV <= 0){ if (this.ground){ this.st = 'ground'; return; } this.st = 'fly'; this.repick = 0; this.dashCd = 1.5; this.v = [0, 6, 0]; } }
  // ---------------------------------------------------------------- без крыла: штопор, удар о землю, дальше пешком
  walkAI(dt){
    const think = this.base(dt), G = this.G, h = G.hero, C = this.K.clips; if (!think){ this.animate(dt); return; } const to = sub(h.feet, this.p), dist = flat(to), dy = to[1]; this.downT += dt; if (this.hurtT > 0) this.hurtT -= dt; this.shotCd -= dt; this.clawCd = (this.clawCd || 0) - dt;
    if (this.st === 'plunge'){ const p = this.p, g = this.floor(p, -999, Math.max(1.5, this.lift + this.height * 0.5), 160); this.downV += 24 * dt; this.yaw += this.sp * 9 * dt; this.v = this.v.map(x => x * (1 - Math.min(1, dt * 1.2))); const q = add(p, [this.v[0], 0, this.v[2]], dt); if (!G.rays.check(add(this.center, sub(q, p), 3), 0.7)) this.p = q; this.p[1] -= this.downV * dt; if ((this.bl = (this.bl || 0) - dt) <= 0){ this.bl = 0.06; G.gore.spray(this.center, UP, 3, 2, 0.8, 0.045); }
      const low = this.p[1] + this.lift + (this.poser ? this.under() : 0); if (g > -900 && low <= g + 0.05 && this.downV > 0){ this.p[1] = g; this.lift = this.extra = 0; this.low = true; this.flying = false; this.radius = 0.7; this.mask = BIG; this.st = 'gup'; this.v = [0, 0, 0]; this.settleNow = true; this.poser.play(C.gup, 0.07, 1, true); const n = this.footing(7); if (n){ this.p[0] = n[0]; this.p[2] = n[1]; this.p[1] = n[2]; } else if (n === undefined) this.lost2 = true; G_thud(G, [this.p[0], g + 0.3, this.p[2]], 1.3); G.gore.mark([this.p[0], g, this.p[2]], UP, 0.7, 0); } else if (g < -900 && this.downT > 4) this.burst([0, 1, 0]); if (!this.gone) this.animate(dt); return; }
    if (this.st === 'hooked'){ if (this.downT > 0.2) this.chainFree(); this.animate(dt); return; } if (this.st === 'down'){ this.downed(dt); this.animate(dt); return; }
    const end = c => { const u = this.poser.time(c); return u < 0 || u >= c.T - 0.02; }, l = this.has(0), r = this.has(1); if (this.st === 'gup'){ if (end(C.gup)){ this.st = 'ground'; if (!this.has(2) || !this.has(3)){ this.crip = true; this.st = 'topple'; this.cur = C[this.has(3) ? 'fallL' : 'fallR']; this.poser.play(this.cur, 0.1, 1, true); } } this.snap(dt, 10); this.animate(dt); return; }
    if (this.st === 'topple'){ if (end(this.cur)) this.st = 'ground'; this.animate(dt); return; }
    if (this.st === 'gact'){ this.turn(to[0], to[2], 160, dt); this.poser.play(C.gidle, 0.2); this.holdK = this.inHand ? Math.min(1, this.holdK + dt * 2.4) : 0; if (!this.act || end(this.act)){ this.st = 'ground'; this.act = null; this.inHand = false; } this.snap(dt, 10); this.animate(dt); return; }
    if (this.st === 'claw'){ const s = this.poser.step; if (dist > 1.4) this.move(Math.sin(this.yaw) * s, Math.cos(this.yaw) * s); if (this.poser.time(this.cur) < 0.6) this.turn(to[0], to[2], 170, dt); if (end(this.cur)){ this.st = 'ground'; this.clawCd = range(0.7, 1.2); } this.snap(dt, 10); this.animate(dt); return; }
    // ходит: с луком держится поодаль, без руки идёт бить уцелевшей, без обеих или без ноги — истекает
    if (this.crip || this.lost2 || !l && !r) this.bleedOut(dt, this.crip ? 0.11 : 0.08); if (this.dead) return; if (this.hurtT > 0){ this.turn(to[0], to[2], 60, dt); this.poser.play(this.crip ? this.crawlC() : C.gidle, 0.15, this.crip ? 0.12 : 1); this.animate(dt); return; }
    if (this.crip){ const c = this.crawlC(); this.poser.play(c, 0.2, 1); if (dist > 1.2){ this.turn(to[0], to[2], 70, dt); const s = this.poser.step; this.move(Math.sin(this.yaw) * s, Math.cos(this.yaw) * s); this.smear(s); } this.animate(dt); return; }
    const see = h.alive && this.open(); let goal = null; if (this.bow){ if (see && dist < 42 && dist > 5 && this.shotCd <= 0 && Math.abs(this.yawTo(h.feet)) < 45 && G.turn('ranged')){ this.st = 'gact'; this.act = C.shotK; this.fired = 0; this.shotCd = range(3.6, 4.6); this.poser.play(C.gidle, 0.2); this.poser.play(C.shotK, 0.2, 1, true); this.animate(dt); return; }
      if (dist < 9){ this.repick -= dt; if (!this.spot || this.repick <= 0){ this.repick = 1.4; const k = 1 / Math.max(0.1, dist), a = [this.p[0] - to[0] * k * 9, this.p[2] - to[2] * k * 9]; this.spot = G.nav.walkAt(a[0], a[1], this.mask, this.p[1]) ? a : G.nav.around(this.p[0], this.p[2], 5, 11, this.mask, this.p[1]); } goal = this.spot; } else if (dist > 26 || !see) goal = [h.feet[0], h.feet[2], h.feet[1]]; }
    else if (l || r){ if (h.alive && dist < 2.9 && Math.abs(dy) < 2 && this.clawCd <= 0 && G.turn('melee')){ this.st = 'claw'; this.cur = r ? C.oneR : C.oneL; this.poser.play(this.cur, 0.15, 1.25, true); G.sfx.play('archercry', this.eye, 0.5, 0.9); this.animate(dt); return; } if (dist > 2) goal = [h.feet[0], h.feet[2], h.feet[1]]; } else goal = this.spot && Math.hypot(this.spot[0] - this.p[0], this.spot[1] - this.p[2]) > 1.5 ? this.spot : this.spot = G.nav.around(this.p[0], this.p[2], 4, 10, this.mask, this.p[1]);
    if (goal && h.alive){ const n = G.nav.steer(this.p[0], this.p[2], goal[0], goal[1], this.mask, this.p[1], goal[2] ?? this.p[1]), v = this.bow ? 1.9 : 2.5; this.poser.play(C.gwalk, 0.22, v); const w = this.poser.track(C.gwalk); if (w) w.speed = v; this.turn(n.x, n.z, 200, dt); const al = clamp01((Math.sin(this.yaw) * n.x + Math.cos(this.yaw) * n.z) * 0.7 + 0.4), s = this.poser.step * al; this.move(Math.sin(this.yaw) * s, Math.cos(this.yaw) * s); } else { this.poser.play(C.gidle, 0.25); this.turn(to[0], to[2], 150, dt); } this.snap(dt, 10); this.animate(dt);
  }
  /** Ближайшее место, где можно ходить (упал на крышу машины, в клумбу — тянет туда). */
  footing(R){ const n = this.G.nav, p = this.p; if (n.walkAt(p[0], p[2], BIG, p[1])) return null; for (let r = 0.8; r < R; r += 0.8) for (let i = 0, a = Math.random() * 6.28; i < 10; i++, a += 0.628){ const x = p[0] + Math.cos(a) * r, z = p[2] + Math.sin(a) * r, g = this.G.rays.ground(x, p[1], z, -999, 1, 60); if (g > -900 && n.walkAt(x, z, BIG, g)) return [x, z, g]; } return undefined; }
  /** Самая низкая точка тела, пока падает. */
  under(){ return lowest(this.G.limb.LB.kinds.archer, this.lim, this.poser.M); }
  crawlC(){ const C = this.K.clips, l = this.has(0), r = this.has(1); return l && r ? C.crawl : r ? C.crawl1R : l ? C.crawl1L : C.crawl0; }
  clawHit(){ const G = this.G, h = G.hero, to = sub(h.feet, this.p), f = this.fwd, q = this.world(this.cur === this.K.clips.oneR ? this.K.nock : this.K.grip); G.sfx.play('swing', this.center, 0.8, 0.8); G.gore.puff(q, 0.3, 1.2, [0.5, 0.45, 0.4], 0.5, 0.5, [0, 0.5, 0]); if (h.alive && flat(to) < 2.9 && Math.abs(to[1]) < 2 && to[0] * f[0] + to[2] * f[2] > 0) h.damage(18, this.p, 7); }
  // ---------------------------------------------------------------- без руки в воздухе: завис, крикнул — и камнем на героя
  startDive(){ const C = this.K.clips; this.st = 'dive'; this.act = null; this.dv = null; this.diveHit = false; this.poser.play(C.dive, 0.12, 1, true); this.G.sfx.play('archercry', this.eye, 1, 0.85); }
  diving(dt, to){
    const G = this.G, h = G.hero, C = this.K.clips.dive, u = this.poser.time(C); if (u < 0 || u >= C.T - 0.02){ this.st = 'fly'; this.repick = 0; this.diveCd = range(2.6, 3.8); this.poser.stop(0.2); return; }
    if (u < DIVE_WIND){ this.turn(to[0], to[2], 300, dt); for (let i = 0; i < 3; i++) this.v[i] *= 1 - Math.min(1, dt * 5); this.v[1] += 3 * dt; return; }
    if (!this.dv){ const c = this.center, t = add(h.chest, h.vel, Math.min(0.5, len(sub(h.chest, c)) / 26) * 0.7); this.dv = norm(sub(t, c)); this.ends = false; G.sfx.play('wings', c, 1, 1.25); }
    if (u < 1.35 && !this.ends){ this.v = this.dv.map(x => x * 25); this.turn(this.dv[0], this.dv[2], 720, dt); const c = this.center; if (!this.diveHit && h.alive && len(sub(h.chest, c)) < 1.75){ this.diveHit = true; if (h.damage(22, add(c, this.dv, -2), 11)) G.gore.puff(h.chest, 0.3, 1.2, [0.5, 0.03, 0.02], 0.6, 0.3); this.ends = true; } if (dot(sub(h.chest, c), this.dv) < -1.5) this.ends = true; if (this.ends){ const t = this.poser.track(C); if (t) t.t = Math.max(t.t, 1.30); } }
    else { const k = Math.min(1, dt * 4); this.v[0] *= 1 - k; this.v[2] *= 1 - k; this.v[1] += (6.5 - this.v[1]) * k; }
  }
  tick(dt){ if (this.ground && this.st !== 'fall'){ this.walkAI(dt); return; } this.fly(dt); if (this.gone || this.dead || this.rising || this.st === 'fall' || this.st === 'hooked' || this.st === 'down') this.ok = null; else this.guard(dt); }
  /** Сквозь стены не летает: шагнул в стену — остаётся, где был; оказался внутри — выбирается к ближайшему свободному месту. */
  guard(dt){
    const G = this.G, c = this.center, R = 0.85; if (this.ok){ const d = sub(c, this.ok), l = len(d); if (l > 3 || (!G.rays.check(c, R) && G.rays.clear(this.ok, c))){ this.ok = l > 3 ? null : c; return; } this.p = sub(this.p, d); this.v = this.v.map(x => x * -0.2); this.repick = Math.min(this.repick, 0.15); return; }
    if (!G.rays.check(c, R)){ this.ok = c; return; } let b = null, bd = 1e9; for (let i = 0; i < 40; i++){ const r = 1 + 0.35 * i, a = Math.random() * 6.283, y = range(-0.6, 1), q = add(c, [Math.cos(a) * r, y * r, Math.sin(a) * r]); if (r < bd && !G.rays.check(q, R + 0.1)){ bd = r; b = q; } } if (b){ const d = sub(b, c), l = len(d) || 1; this.p = add(this.p, d, Math.min(1, 12 * dt / l)); }
  }
  fly(dt){
    const think = this.base(dt), G = this.G, h = G.hero, C = this.K.clips; if (this.st === 'fall'){ this.falling(dt); return; } if (!think){ this.phase += dt / 1.15; this.loco(dt); this.animate(dt); return; }
    if (this.st === 'hooked' || this.st === 'down'){ this.phase += dt / 0.82; if (this.st === 'down') this.downed(dt); else if ((this.downT += dt) > 0.2) this.chainFree(); this.loco(dt); this.animate(dt); return; }
    if (this.extra < this.K.HOVER_Y - 0.01 && this.st === 'fly') this.lift = this.extra = toward(this.extra, this.K.HOVER_Y, dt * 5);
    this.shotCd -= dt; this.volleyCd -= dt; this.dashCd -= dt; this.accT -= dt; if (this.accT <= 0) this.acc = 0; const to = sub(h.feet, this.p), dist = len(sub(h.chest, this.center));
    if (!this.alerted && h.alive){ this.seen = this.sees(60) ? this.seen + dt : 0; if (this.seen > 0.3 || dist < 25) this.alert(); } this.phase += dt / (1.15 + (0.82 - 1.15) * this.ww); const slow = k => { const q = Math.min(1, dt * k); for (let i = 0; i < 3; i++) this.v[i] *= 1 - q; };
    if (this.hurtT > 0) this.hurtT -= dt; if (this.st === 'idle') slow(2); else if (this.st === 'fly') this.orbit(dt, dist); else if (this.st === 'dive') this.diving(dt, to);
    else if (this.st === 'act'){ slow(3); this.turn(to[0], to[2], 220, dt); this.holdK = this.inHand ? Math.min(1, this.holdK + dt * 2.4) : 0; const u = this.poser.time(this.act); this.blind = this.open() ? 0 : (this.blind || 0) + dt; if (this.blind > 0.25) this.giveUp(); else if (u < 0 || u >= this.act.T - 0.02){ this.st = 'fly'; this.act = null; this.inHand = false; this.repick = 0; this.poser.stop(0.25); } }
    else if (this.st === 'dash'){ slow(3); const u = this.poser.time(this.dc), k = smooth((u - 0.24) / 0.5) * this.K.DASH_X * 2, s = (k - this.dk) * this.ds; this.dk = k; const r = [Math.cos(this.yaw), 0, -Math.sin(this.yaw)], q = add(this.p, r, s); if (!G.rays.check(add(this.center, r, s * 3), 0.8)) this.p = q; if (u < 0 || u >= this.dc.T - 0.02){ this.st = 'fly'; this.dc = null; this.repick = 0; this.poser.stop(0.2); } }
    const l = len(this.v) * dt; if (l > 1e-4){ const w = G.rays.ray(this.center, norm(this.v), l + 0.1, 1.3); if (w){ const n = w.n, k = dot(this.v, n); if (k < 0) this.v = add(this.v, n, -k); this.repick = 0; } } this.p = add(this.p, this.v, dt); this.loco(dt); this.animate(dt);
  }
  orbit(dt, dist){
    const G = this.G, h = G.hero, hf = h.feet, C = this.K.clips; this.repick -= dt; const gAt = (x, z) => G.rays.ground(x, hf[1] + 25, z, hf[1], 0, 60);
    if (this.repick <= 0){ this.repick = range(2.5, 3.6); for (let i = 0; i < 8; i++){ const a = this.oa + range(0.6, 1.3) * (Math.random() < 0.5 ? -1 : 1), r = range(16, 24), al = range(2.5, 6), x = hf[0] + Math.cos(a) * r, z = hf[2] + Math.sin(a) * r, c = [x, Math.max(gAt(x, z), hf[1] - 2) + al + 4, z]; if (G.rays.check(c, 2.2) || !G.rays.clear(c, h.chest)) continue; this.oa = a; this.or = r; this.oalt = al; break; } }
    const x = hf[0] + Math.cos(this.oa) * this.or, z = hf[2] + Math.sin(this.oa) * this.or, t = [x, Math.max(gAt(x, z), hf[1] - 2) + this.oalt, z]; let w = (this.way(t, dt) || sub(t, this.p)).map(q => q * 1.2); const l = len(w); if (l > 9) w = w.map(q => q * 9 / l); const k = Math.min(1, dt * 2); for (let i = 0; i < 3; i++) this.v[i] += (w[i] - this.v[i]) * k;
    if (this.ww > 0.45 && Math.hypot(this.v[0], this.v[2]) > 2) this.turn(this.v[0], this.v[2], 150, dt); else this.turn(hf[0] - this.p[0], hf[2] - this.p[2], 200, dt); if (!h.alive) return; if (dist < 7 && this.dashCd <= 0){ this.startDash(); return; }
    if (!this.bow){ this.diveCd = (this.diveCd || 0) - dt; if (this.diveCd <= 0 && dist > 7 && dist < 30 && !(this.hurtT > 0) && this.open() && G.turn('melee')) this.startDive(); return; }
    if (dist < 45 && (this.volleyCd <= 0 || this.shotCd <= 0) && this.open()){ if (this.volleyCd <= 0 && dist > 12 && G.turn('ranged')){ this.start(C.volley); this.volleyCd = range(5.5, 7); this.shotCd = Math.max(this.shotCd, 1.2); } else if (this.shotCd <= 0 && G.turn('ranged')){ this.start(C.shot); this.shotCd = range(1.9, 2.6); } }
  }
  /** Облёт. До места t напрямик не пролететь — поднимается, пока поверх крыш не станет чисто, а под потолком сворачивает туда, где свободнее. Возвращает, куда лететь (сдвиг), или null — путь прямой. */
  way(t, dt){
    if ((this.wayT = (this.wayT || 0) - dt) > 0) return this.wp ? sub(this.wp, this.p) : null; this.wayT = range(0.35, 0.55); const G = this.G, c = this.center, d = sub(t, this.p), l = len(d), R = 1.25, free = (o, u, L) => { const h = G.rays.ray(o, u, L, R); return h ? h.t : L; }, go = (u, k) => { this.wd = u; this.wp = add(this.p, u, k); return sub(this.wp, this.p); };
    if (l < 2.5 || free(c, norm(d), Math.min(l, 24)) >= Math.min(l, 24) - 0.4){ this.wp = this.wd = null; return null; }
    const hd = flat(d), f = norm([d[0], 0, d[2]]), L = Math.min(hd, 26), top = free(c, UP, 36); if (hd > 2) for (let y = 0; y < top - 0.5; y += 2.5) if (free(add(c, UP, y), f, L) >= L - 0.4) return y > 0.1 ? go(UP, y + 1) : go(f, L);
    let b = null, bs = -1e9; for (let i = 0; i < 14; i++){ const a = Math.atan2(d[0], d[2]) + (i % 2 ? 1 : -1) * (0.45 + 0.42 * (i >> 1)), y = i % 3 === 0 ? 0.5 : i % 3 === 1 ? 0 : -0.3, u = norm([Math.sin(a), y, Math.cos(a)]), q = free(c, u, 14); if (q < 2) continue; const v = q * (1 + 0.35 * dot(u, f)) + (this.wd ? 9 * dot(u, this.wd) : 0); if (v > bs){ bs = v; b = [u, q]; } }
    if (!b){ this.wp = this.wd = null; return null; } return go(b[0], Math.max(1.5, b[1] - 0.8));
  }
  start(c){ this.st = 'act'; this.act = c; this.fired = 0; this.blind = 0; this.poser.play(c, 0.25, 1, true); }
  startDash(){ const h = this.G.hero, r = [Math.cos(this.yaw), 0, -Math.sin(this.yaw)]; let s = dot(r, h.right) > 0 ? 1 : -1; if (Math.random() < 0.35) s = -s; if (this.G.rays.check(add(this.center, r, s * 4), 1.6)) s = -s; this.dc = s > 0 ? this.K.clips.dashR : this.K.clips.dashL; this.ds = s; this.dk = 0; this.st = 'dash'; this.dashCd = 3; this.acc = 0; this.inHand = false; this.act = null; this.poser.play(this.dc, 0.08, 1, true); this.G.sfx.play('wings', this.center, 0.9, range(0.95, 1.1)); }
  draw(b, t){ if (!this.inHand || this.gone) return; const g = this.world(this.K.grip), n = this.world(this.K.nock), d = sub(g, n), l = len(d); if (l < 0.01) return; E.arrow(b, n, d.map(x => x / l), l + 0.45, t, 0.25 + 0.75 * this.holdK, 3, false, 0, PAL.blood, 1, 1.3); }
  fire(dmg, ld){ const G = this.G, h = G.hero; if (!h.alive) return; const from = this.world(this.K.grip), v = lead(from, h.chest, h.vel, 48, ld), sd = Math.random() * 90; new Shot(G, {kind: 'arrow', p: from, src: this.center, v, dmg, knock: 4, life: 3, r: 0.22, pal: PAL.blood, seed: sd}); const d = norm(v); G.fx.play(0.55, (b, t) => E.burst(b, from, d, t, 0.24, PAL.blood, sd)); G.sfx.play('arrow', from, 0.85, dmg > 20 ? 1 : 1.2); }
  loco(dt){                                                       // полёт: парение и три крена, веса по скорости и повороту
    const C = this.K.clips, P = this.poser, sp = Math.hypot(this.v[0], this.v[2]), goal = this.st === 'fly' ? clamp01((sp - 2) / 4) : 0; this.ww += (goal - this.ww) * Math.min(1, dt * 1.6); const rate = dt > 0 ? angDiff(this.py, this.yaw) / D2R / Math.max(1e-4, dt) : 0; this.py = this.yaw; this.bank += (clamp(rate / 60, -1, 1) - this.bank) * Math.min(1, dt * 3);
    const act = clamp01(P.weight(C.shot) + P.weight(C.volley) + P.weight(C.dashL) + P.weight(C.dashR) + P.weight(C.down) + P.weight(C.dive)), f = 1 - act, bl = Math.max(0, this.bank), br = Math.max(0, -this.bank), tf = (this.phase % 8) * 0.82; P.hold(C.hover, (this.phase % 6) * 1.15, (1 - this.ww) * f + 1e-4); P.hold(C.flyL, tf, this.ww * f * bl); P.hold(C.fly, tf, this.ww * f * (1 - bl - br)); P.hold(C.flyR, tf, this.ww * f * br);
  }
  die(H){ this.lastH = H; const D = this.G.deaths, down = !!D && !this.ground && D.air(this, H); if (!down && this.perish(H)){ this.G.sfx.play('archerdie', this.center, 0.9, 1); return; } if (this.ground){ this.burst(H.dir.map(x => x * 3.5)); return; } if (!down && (H.kind === 'blast' && H.amount >= 60 || H.kind === 'heavy' && H.amount >= 90)){ this.burst(H.dir.map(x => x * 4)); return; } this.st = 'fall'; this.inHand = false; this.y0 = this.p[1]; this.poser.play(this.K.clips.down, 0.06, 1, true); this.v = [this.v[0] * 0.5 + H.dir[0] * 2, 0, this.v[2] * 0.5 + H.dir[2] * 2]; this.G.sfx.play('archerdie', this.center, 1, 1); this.G.gore.spray(this.center, H.dir, 26, 7, 0.6, 0.05); this.bl = 0; }
  burst(push){ this.gibs(30, 1.25, push, 1.8, this.shatter(this.lastH || {dir: [0, 1, 0]}, {n: this.G.coarse ? 5 : 7, push: push.map(x => x * 0.8), waist: 0.8, p: 0.6})); this.G.sfx.play('gibbig', this.center, 1, 1.05); this.remove(); }
  falling(dt){                                                     // падает, истекая кровью, и разбивается
    const C = this.K.clips.down, K = this.K; let u = this.poser.time(C); if (u < 0) u = C.T; const a = C.aux[Math.min(C.aux.length - 1, Math.round(u * C.fps))], [, fk, bob, g] = a, p = this.p; p[0] += this.v[0] * dt; p[2] += this.v[2] * dt; const s = 1 - Math.min(1, dt * 1.5); this.v[0] *= s; this.v[2] *= s; const gr = this.G.rays.ground(p[0], this.y0 + 1, p[2], 0, 0, 120);
    let y; if (u < K.HIT_T){ y = K.HOVER_Y + bob; this.dy = y; } else if (u < K.LAND){ y = this.dy + (g - this.dy) * fk; p[1] = this.y0 + (gr - this.y0) * fk; } else { y = g; p[1] = gr; } this.lift = y; this.bl -= dt; if (this.bl <= 0 && u < K.LAND){ this.bl = 0.05; this.G.gore.spray(this.center, UP, 3, 2, 0.8, 0.045); }
    this.loco(dt); this.animate(dt); if (u >= K.LAND + 0.1 && !this.gone){ const c = [p[0], gr, p[2]], sd = Math.random() * 90; this.G.fx.play(1.5, (b, t) => E.slam(b, c, t, 4, 0.6, sd, PAL.dust, 0.9)); const d = len(sub(this.G.hero.feet, c)); if (d < 20) this.G.hero.addShake(0.4 * (1 - d / 20)); if (!this.G.deaths || !this.G.deaths.wreck(this)) this.burst([0, 1, 0]); }
  }
}
