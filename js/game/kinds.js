// Виды врагов: скелет, клипы (выпекаются из формул бестиария), тела для попаданий.
import {makeSkel, bakeClip} from './skel.js';
import * as PA from '../anim/pawn-anim.js';
import * as AA from '../anim/agnec-anim.js';
import * as MA from '../anim/mage-anim.js';
import * as LA from '../anim/archer-anim.js';
import * as MV from '../anim/moves.js';

export const MODELS = ['pawn', 'agnec', 'mage', 'archer', 'hive'];

// человекоподобное тело: таз–грудь, голова (слабое место), руки и ноги (×1,5 для точного оружия)
function human(S, torso, head, limb, headMul){
  const v = [], L = (a, b, r, m = 1.5) => v.push({a: S.pt(a), b: S.pt(b), r, mult: m, weak: false});
  v.push({a: S.pt('Hips'), b: S.pt('Chest', [0, torso * 0.5, 0]), r: torso, mult: 1, weak: false});
  if (head > 0) v.push({a: S.pt('Head', [0, head * 0.6, 0.02]), b: null, r: head, mult: headMul, weak: true});
  for (const s of ['L', 'R']){ L('UpperArm_' + s, 'ForeArm_' + s, limb); L('ForeArm_' + s, 'Hand_' + s, limb * 0.85); L('Thigh_' + s, 'Shin_' + s, limb * 1.2); L('Shin_' + s, 'Foot_' + s, limb); }
  return v;
}
const atkClip = (S, name, fn, T, hit, sole) => bakeClip(S, {name, T, sole, events: [[hit, 'hit']], fn: u => { const [P, fwd, lift] = fn(u); return {P, root: fwd, lift}; }}, 60);

export function makeKinds(glbs){
  const K = {}, sk = n => makeSkel(glbs[n]);
  { // ---- Послушник
    const S = sk('pawn'), sole = PA.A.SOLE, c = {};
    c.stance = bakeClip(S, {name: 'stance', T: 6.9, loop: true, sole, fn: t => ({P: PA.stancePose(t)[0]})});      // 6,9 с = 3 покачивания; дыхание почти в такт
    for (const v of [0, 1, 2]) c[v ? 'run' + v : 'run'] = bakeClip(S, {name: v ? 'run' + v : 'run', T: PA.A.RUN_T, loop: true, fn: t => { const [P, sx, dy] = PA.runPose(t, v); return {P, off: [sx, dy, 0]}; }}, 50);
    const strike = (name, fn) => bakeClip(S, {name, T: MV.PAWN_STRIKE_T, sole, walk: true, events: [[MV.PAWN_STRIKE_HIT, 'hit']], fn: u => { const [P, , lift] = fn(u); return {P, lift}; }}, 60);      // шаг — по опорной ноге, стопа не скользит
    c.rise = bakeClip(S, {name: 'rise', T: MV.PAWN_RISE_T, sole, fn: u => ({P: MV.pawnRise(u)})}, 40); c.stagger = bakeClip(S, {name: 'stagger', T: MV.PAWN_STAG_T, sole, fn: u => ({P: MV.pawnStagger(u)})}, 40); c.air = bakeClip(S, {name: 'air', T: MV.PAWN_AIR_T, loop: true, sole, fn: u => ({P: MV.pawnAir(u)})}, 40);
    c.leap = atkClip(S, 'leap', MV.pawnAttack, MV.PAWN_ATTACK_T, MV.PAWN_ATTACK_HIT, sole);
c.swipeR = strike('swipeR', MV.pawnSwipeR); c.swipeL = strike('swipeL', MV.pawnSwipeL); c.overhead = strike('overhead', MV.pawnOverhead);
    const vols = human(S, 0.34, 0.2, 0.09, 2); K.pawn = {S, clips: c, vols, bound: 1.35, runV: PA.A.RUN_V, bend: ['Spine', 'Chest', 'Head']};
  }
  { // ---- Агнец и Исполин
    const S = sk('agnec'), sole = AA.A.SOLE, c = {};
    c.idle = bakeClip(S, {name: 'idle', T: 12.6, loop: true, sole, fn: t => { const [P, sx] = AA.idlePose(t * (9 * 1.4) / 12.6); return {P, off: [sx, 0, 0]}; }}, 15);
    c.walk = bakeClip(S, {name: 'walk', T: AA.A.WALK_T, loop: true, sole, walk: true, fn: t => { const [P, sx] = AA.walkPose(t); return {P, off: [sx, 0, 0]}; }}, 40);
    c.slam = bakeClip(S, {name: 'slam', T: MV.AG_SLAM_T, sole, events: [[MV.AG_SLAM_HIT, 'hit']], walk: true, fn: u => ({P: MV.agnecSlam(u)})}, 40); c.roar = bakeClip(S, {name: 'roar', T: MV.AG_ROAR_T, mask: {Spine: 0.9}, fn: u => ({P: MV.agnecRoar(u)})}, 40);
    c.throw = bakeClip(S, {name: 'throw', T: MV.AG_THROW_T, sole, events: [[MV.AG_THROW_GRAB, 'grab'], [MV.AG_THROW_HIT, 'throw']], walk: true, fn: u => ({P: MV.agnecThrow(u)})}, 40);
    c.charge = bakeClip(S, {name: 'charge', T: MV.AG_CHARGE_T, sole, events: [[MV.AG_CHARGE_GO, 'go'], [MV.AG_CHARGE_STOP, 'stop']], fn: u => ({P: MV.agnecCharge(u), root: MV.agnecChargePath(u)})}, 50);
    c.rise = bakeClip(S, {name: 'rise', T: MV.PAWN_RISE_T, sole, fn: u => ({P: MV.agnecRise(u)})}, 40);
    K.agnec = {S, foot: [S.pt('Foot_L', [0, -0.25, 0.1]), S.pt('Foot_R', [0, -0.25, 0.1])], clips: c, vols: human(S, 0.5, 0.25, 0.14, 2), bound: 2.2, handR: S.pt('Hand_R', [0, -0.2, 0.05]), handL: S.pt('Hand_L', [0, -0.2, 0.05]), bend: ['Spine', 'Chest', 'Head']};
  }
  { // ---- Маг
    const S = sk('mage'), A = MA.A, sole = A.SOLE, c = {}, foot = sole.L.map(([b, p]) => S.pt(b, p)), M = new Float32Array(S.nb * 12);
    const footAt = P => { S.solve(P, [0, 0, 0], M); let x = 0, z = 0; for (const q of foot){ const o = q.b * 12, p = q.p; x += M[o] * p[0] + M[o + 1] * p[1] + M[o + 2] * p[2] + M[o + 3]; z += M[o + 8] * p[0] + M[o + 9] * p[1] + M[o + 10] * p[2] + M[o + 11]; } return [x / foot.length, z / foot.length]; };
    c.stance = bakeClip(S, {name: 'stance', T: 16.8, loop: true, sole, fn: t => { const [P, sx] = MA.stance(t); return {P, off: [sx, 0, 0]}; }}, 15);
    c.walk = bakeClip(S, {name: 'walk', T: A.WALK_T, loop: true, sole, walk: true, fn: t => { const [P, sx] = MA.walk(t); return {P, off: [sx, 0, 0]}; }});
    const act = (name, fn, T, events) => { let ref = null; c[name] = bakeClip(S, {name, T, sole, events, fn: u => { const P = fn(u, u), f = footAt(P); ref = ref || f; return {P, off: [ref[0] - f[0], 0, ref[1] - f[1]]}; }}); };
    act('lightning', MA.lightning, A.LIGHTNING_T, [[A.LIGHTNING_HIT, 'hit']]); act('wall', MA.wall, A.WALL_T, [[A.WALL_HIT, 'hit']]); act('heal', MA.heal, A.HEAL_T, [[0.55, 'on'], [2.6, 'off']]); act('fist', MA.fist, A.FIST_T, [[A.FIST_HIT, 'hit']]);
    { const u0 = A.WALL_HIT - 0.1; act('rise', u => MA.wall(Math.min(A.WALL_T, u0 + u), u), A.WALL_T - u0, []); }      // встаёт из провала, поднимая себя руками
    K.mage = {S, clips: c, vols: human(S, 0.3, 0.22, 0.1, 2), bound: 2.6, tipL: S.pt('Index_L', A.TIPS.Index_L), handL: S.pt('Hand_L'), handR: S.pt('Hand_R'), head: S.pt('Head', [0, 0.1, 0]), bend: ['Spine', 'Chest', 'Head']};
  }
  { // ---- Лучник
    const S = sk('archer'), A = LA.A, H = A.PERIOD.hover, F = A.PERIOD.fly, c = {}, W = r => ({P: r[0], off: [0, r[2][1], 0]});
    c.hover = bakeClip(S, {name: 'hover', T: 6 * H, loop: true, fn: t => W(LA.hover(t, t / H))});
    for (const [n, b, q] of [['flyL', 22, 10], ['fly', 0, 0], ['flyR', -22, -10]]) c[n] = bakeClip(S, {name: n, T: 8 * F, loop: true, fn: t => W(LA.fly(t, t / F, b, q, 0.8))});
    c.shot = bakeClip(S, {name: 'shot', T: A.SHOT_T, events: [[A.SHOT_NOCK, 'nock'], [A.SHOT_FIRE, 'fire']], fn: u => W(LA.shot(u, u, u / H))});
    c.volley = bakeClip(S, {name: 'volley', T: A.VOLLEY_T, events: A.VOLLEY.flatMap(([a, , f]) => [[a, 'nock'], [f, 'fire']]), fn: u => W(LA.volley(u, u, u / H))});
    c.dashL = bakeClip(S, {name: 'dashL', T: A.DASH_T, fn: u => W(LA.dash(u, u, u / H, 1))}); c.dashR = bakeClip(S, {name: 'dashR', T: A.DASH_T, fn: u => W(LA.dash(u, u, u / H, -1))});
    const soles = ['R', 'L'].flatMap(s => A.SOLE[s].map(([b, p]) => S.pt(b, p))), M = new Float32Array(S.nb * 12);
    const gdy = P => { S.solve(P, [0, 0, 0], M); let low = 1e9; for (const q of soles){ const o = q.b * 12 + 4, p = q.p; low = Math.min(low, M[o] * p[0] + M[o + 1] * p[1] + M[o + 2] * p[2] + M[o + 3]); } return -low; };
    c.down = bakeClip(S, {name: 'down', T: 1.6, fn: u => { const [P, , [air, fk, bb]] = LA.down(u, u, u / H); return {P, aux: [air, fk, bb, gdy(P)]}; }}, 60);
    const vols = human(S, 0.3, 0.2, 0.1, 2); for (const s of ['L', 'R']) for (const [a, b, r] of [['WingArm_', 'WingFore_', 0.16], ['WingFore_', 'WingHand_', 0.16], ['WingHand_', 'Prim3_', 0.2]]) if ((a + s) in S.idx && (b + s) in S.idx) vols.push({a: S.pt(a + s), b: S.pt(b + s), r, mult: 0.6, weak: false});
    K.archer = {S, clips: c, vols, bound: 3.4, grip: S.pt('Hand_L', A.GRIP), nock: S.pt('Hand_R', A.NOCK), chest: S.pt('Chest'), head: S.pt('Head'), bend: ['Spine', 'Chest', 'Head'], HOVER_Y: A.HOVER_Y, HIT_T: A.HIT_T, LAND: A.LAND, DASH_X: A.DASH_X};
  }
  return K;
}
