// Атаки Послушника и Агнца — те же позы и тайминги, что в игре (Python moves.py → клипы Unity).
// Углы в градусах (pitch, yaw, roll), порядок XYZ; модель смотрит на +Z, L = +X; ноги — углы от вертикали мира.
import {A as PA, curve} from './pawn-anim.js';

const TAU = Math.PI * 2;
const SIDES = [['L', 1], ['R', -1]];
export const smooth = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };

function legs(P, hp, side, th, kn, fg, to = 0, roll = 0, yaw = 0){
  P['Thigh_' + side] = [th - hp, yaw, roll];
  P['Shin_' + side] = [kn, 0, 0];
  P['Foot_' + side] = [fg - th - kn, 0, 0];
  P['Toe_' + side] = [to, 0, 0];
}

export function mix(A, B, k){
  const out = {};
  for (const n of new Set([...Object.keys(A), ...Object.keys(B)])){
    const a = A[n] || [0, 0, 0], b = B[n] || [0, 0, 0];
    out[n] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }
  return out;
}

function keyed(keys, u){
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++){
    const [t0, A] = keys[i], [t1, B, mode] = keys[i + 1];
    if (u <= t1){
      const x = (u - t0) / (t1 - t0);
      const k = mode === 'snap' ? 1 - (1 - x) ** 3 : (mode === 'lin' ? x : smooth(x));
      return mix(A, B, k);
    }
  }
  return keys[keys.length - 1][1];
}

// torso: Hips, Spine, Chest, Neck, Head; arms: {side: [clav, upper, fore, hand]}; legsSpec: {side: [th, kn, fg, to, roll]}
function pose(torso, arms, legsSpec){
  const P = {};
  for (const k in torso) P[k] = torso[k];
  const hp = torso.Hips[0];
  for (const [side] of SIDES){
    const [c, u, f, h] = arms[side];
    P['Clavicle_' + side] = c; P['UpperArm_' + side] = u; P['ForeArm_' + side] = f; P['Hand_' + side] = h;
    const [th, kn, fg, to, ro] = legsSpec[side];
    legs(P, hp, side, th, kn, fg, to, ro);
  }
  return P;
}

// одинаково для обеих рук (рыскание и крен зеркалятся)
function sym(c, u, f, h){
  const m = (v, sg) => [v[0], sg * v[1], sg * v[2]];
  const out = {};
  for (const [s, sg] of SIDES) out[s] = [m(c, sg), m(u, sg), m(f, sg), m(h, sg)];
  return out;
}

const T = (h, s, c, n, hd) => ({Hips: [h, 0, 0], Spine: [s, 0, 0], Chest: [c, 0, 0], Neck: [n, 0, 0], Head: [hd, 0, 0]});

// ======================= ПОСЛУШНИК: прыжок-бросок
export const PAWN_ATTACK_T = 0.78, PAWN_ATTACK_HIT = 0.34, PAWN_LEAP = 2.4;

export function pawnAttack(u){
  const neutral = pose(T(24, 12, 10, -22, -18), sym([0, -6, 8], [-26, -8, 8], [-60, -8, 0], [-6, 0, 0]),
                       {L: [-30, 50, 6, 0, 4], R: [-6, 42, 24, -20, -4]});
  const coil = pose(T(38, 16, 12, -30, -24), sym([0, 8, 16], [34, -10, 34], [-96, -10, 0], [-34, 0, 0]),
                    {L: [-58, 104, 12, -10, 6], R: [-40, 98, 20, -16, -6]});
  const leap = pose(T(56, 10, 6, -40, -30), sym([0, -14, 12], [-150, -6, 22], [-26, -6, 0], [-24, 0, 0]),
                    {L: [30, 24, 70, 0, 4], R: [40, 30, 76, 0, -4]});
  const rip = pose(T(46, 18, 14, -34, -26), sym([0, -10, 4], [-62, -4, 14], [-48, -6, 0], [-10, 0, 0]),
                   {L: [-52, 92, 6, -6, 6], R: [-26, 84, 24, -18, -6]});
  const keys = [[0, neutral, 'smooth'], [0.14, coil, 'smooth'], [0.30, leap, 'snap'], [0.42, rip, 'snap'], [0.58, rip, 'smooth'],
                [PAWN_ATTACK_T, neutral, 'smooth']];
  const P = keyed(keys, u);
  const fwd = PAWN_LEAP * smooth((u - 0.16) / 0.30);
  const lift = 0.45 * Math.sin(Math.PI * Math.min(Math.max((u - 0.18) / 0.26, 0), 1));
  return [P, fwd, lift];
}

// ======================= ПОСЛУШНИК: удары вблизи (три варианта)
export const PAWN_STRIKE_T = 0.62, PAWN_STRIKE_HIT = 0.30, PAWN_STEP = 0.35;

export function mirrorPose(P){
  const out = {};
  for (const n in P){
    const m = n.endsWith('_L') ? n.slice(0, -1) + 'R' : (n.endsWith('_R') ? n.slice(0, -1) + 'L' : n);
    const v = P[n];
    out[m] = [v[0], -v[1], -v[2]];
  }
  return out;
}

function pawnLegsStrike(P, hp, lunge){
  legs(P, hp, 'L', -30 - 12 * lunge, 50 + 14 * lunge, 6, 0, 4);
  legs(P, hp, 'R', -6 + 14 * lunge, 42 + 6 * lunge, 24 + 10 * lunge, -20, -4);
}

export function pawnSwipeR(u){
  const make = (tw, armR, armL, headY, lunge, hp = 20) => {
    const P = {Hips: [hp, 0.4 * tw, 0], Spine: [10, 0.8 * tw, 0], Chest: [9, 0.8 * tw, 0],
               Neck: [-18, headY * 0.5, 0], Head: [-14, headY * 0.5, 0]};
    for (const [side, a] of [['R', armR], ['L', armL]]){
      P['Clavicle_' + side] = a[0]; P['UpperArm_' + side] = a[1]; P['ForeArm_' + side] = a[2]; P['Hand_' + side] = a[3];
    }
    pawnLegsStrike(P, hp, lunge);
    return P;
  };
  const guardL = [[0, 7, 10], [-34, -10, 8], [-70, -8, 0], [-8, 0, 0]];
  const neutral = make(0, [[0, -6, -8], [-26, 8, -8], [-60, 8, 0], [-6, 0, 0]], [[0, -6, 8], [-26, -8, 8], [-60, -8, 0], [-6, 0, 0]], 0, 0);
  const wind = make(-24, [[0, 10, -16], [-51.5, -26.8, -63.1], [-34.6, 0, 0], [10, 0, -20]], guardL, 26, 0.2);
  const hit = make(26, [[0, -14, -10], [-48.2, 45.5, -60.2], [-24.3, 0, 0], [-8, 0, 10]], guardL, -24, 1);
  const follow = make(32, [[0, -16, -6], [-34.4, 79.7, -49.7], [-25.1, 0, 0], [-14, 0, 14]], guardL, -28, 1);
  const keys = [[0, neutral, 'smooth'], [0.17, wind, 'smooth'], [PAWN_STRIKE_HIT, hit, 'snap'], [0.38, follow, 'snap'],
                [0.46, follow, 'smooth'], [PAWN_STRIKE_T, neutral, 'smooth']];
  return [keyed(keys, u), PAWN_STEP * smooth((u - 0.12) / 0.22), 0];
}

export function pawnSwipeL(u){
  const [P, fwd, lift] = pawnSwipeR(u);
  return [mirrorPose(P), fwd, lift];
}

export function pawnOverhead(u){
  const make = (torso, arm, lunge) => {
    const P = {Hips: torso[0], Spine: torso[1], Chest: torso[2], Neck: torso[3], Head: torso[4]};
    const A = sym(...arm);
    for (const side of ['L', 'R']){
      P['Clavicle_' + side] = A[side][0]; P['UpperArm_' + side] = A[side][1]; P['ForeArm_' + side] = A[side][2]; P['Hand_' + side] = A[side][3];
    }
    pawnLegsStrike(P, torso[0][0], lunge);
    return P;
  };
  const neutral = make([[20, 0, 0], [10, 0, 0], [9, 0, 0], [-18, 0, 0], [-14, 0, 0]], [[0, -6, 8], [-26, -8, 8], [-60, -8, 0], [-6, 0, 0]], 0);
  const up = make([[-2, 0, 0], [-6, 0, 0], [-8, 0, 0], [-4, 0, 0], [-6, 0, 0]], [[0, 6, 20], [-168, -6, 14], [-36, 0, 0], [16, 0, 0]], 0.15);
  const hit = make([[40, 0, 0], [20, 0, 0], [14, 0, 0], [-30, 0, 0], [-24, 0, 0]], [[0, -12, 4], [-136.5, -32.7, 7.8], [-6.9, 0, 0], [-22, 0, 0]], 1);
  const low = make([[44, 0, 0], [22, 0, 0], [14, 0, 0], [-32, 0, 0], [-24, 0, 0]], [[0, -12, 4], [-95.5, -27.7, 8.7], [-5, 0, 0], [-26, 0, 0]], 1);
  const keys = [[0, neutral, 'smooth'], [0.19, up, 'smooth'], [PAWN_STRIKE_HIT, hit, 'snap'], [0.38, low, 'snap'],
                [0.46, low, 'smooth'], [PAWN_STRIKE_T, neutral, 'smooth']];
  return [keyed(keys, u), PAWN_STEP * smooth((u - 0.12) / 0.22), 0];
}

// ======================= АГНЕЦ: удар об пол, бросок, таран
export const AG_SLAM_T = 1.55, AG_SLAM_HIT = 0.80;
export const AG_THROW_T = 1.75, AG_THROW_GRAB = 0.48, AG_THROW_HIT = 1.12;
export const AG_CHARGE_T = 2.2, AG_CHARGE_GO = 0.45, AG_CHARGE_STOP = 1.41, AG_RUN_T = 0.48, AG_RUN_V = 11.5;

function agIdle(){
  return pose(T(1, 0, -1, 1.5, 4), sym([0, 0, 0.8], [2, 3, 2], [-8, 0, 0], [4, 0, 3]), {L: [-2, 3, -1, 0, 1], R: [-2, 3, -1, 0, -1]});
}

export function agnecSlam(u){
  const I = agIdle();
  const up = pose(T(-4, -6, -8, -6, -8), sym([0, 6, 22], [-172, -10, -6], [-44, 0, 0], [-10, 0, 0]), {L: [-6, 14, 0, 0, 4], R: [4, 10, 0, 0, -4]});
  const smash = pose(T(36, 16, 12, -20, -16), sym([0, -10, 2], [-74, -6, 6], [-12, 0, 0], [-20, 0, 0]), {L: [-56, 92, 0, 0, 6], R: [-30, 84, 6, 0, -6]});
  return keyed([[0, I, 'smooth'], [0.55, up, 'smooth'], [0.66, up, 'smooth'], [AG_SLAM_HIT, smash, 'snap'], [1.08, smash, 'smooth'],
                [AG_SLAM_T, I, 'smooth']], u);
}

export function agnecThrow(u){
  const I = agIdle();
  const grab = pose({Hips: [34, -8, 0], Spine: [18, -6, 0], Chest: [12, -4, 0], Neck: [-18, 4, 0], Head: [-16, 6, 0]},
                    {L: [[0, 0, 4], [-20, 4, 16], [-30, 0, 0], [0, 0, 4]], R: [[0, 6, -6], [-66, 6, -14], [-10, 0, 0], [-16, 0, 0]]},
                    {L: [-50, 80, 0, 0, 4], R: [-26, 70, 8, 0, -6]});
  const wind = pose({Hips: [2, -24, 0], Spine: [-2, -14, 0], Chest: [-6, -12, 0], Neck: [-4, 24, 0], Head: [-4, 26, 0]},
                    {L: [[0, -8, 6], [-96, -20, 20], [-6, 0, 0], [0, 0, 0]], R: [[0, -12, -10], [-150, 30, -40], [-96, 0, 0], [-20, 0, 0]]},
                    {L: [-18, 14, 0, 0, 6], R: [10, 10, 0, 0, -6]});
  const thr = pose({Hips: [18, 22, 0], Spine: [10, 16, 0], Chest: [8, 14, 0], Neck: [-12, -22, 0], Head: [-10, -24, 0]},
                   {L: [[0, 6, 4], [-30, 10, 18], [-40, 0, 0], [0, 0, 0]], R: [[0, 14, -8], [-84, -10, -10], [-8, 0, 0], [-10, 0, 0]]},
                   {L: [-34, 28, 0, 0, 6], R: [16, 18, 10, 0, -6]});
  return keyed([[0, I, 'smooth'], [AG_THROW_GRAB, grab, 'smooth'], [0.58, grab, 'smooth'], [0.98, wind, 'smooth'], [AG_THROW_HIT, thr, 'snap'],
                [1.35, thr, 'smooth'], [AG_THROW_T, I, 'smooth']], u);
}

function runLegs(P, hp, hy, hr, p){
  for (const [side, ph] of [['L', p], ['R', (p + 0.5) % 1]]){
    const sg = side === 'L' ? 1 : -1;
    const th = curve(PA.R_THIGH, ph), kn = curve(PA.R_KNEE, ph), fg = curve(PA.R_FOOTG, ph), to = curve(PA.R_TOE, ph);
    P['Thigh_' + side] = [th - hp, -hy, -hr + sg * 2];
    P['Shin_' + side] = [kn, 0, 0];
    P['Foot_' + side] = [fg - th - kn, 0, 0];
    P['Toe_' + side] = [to, 0, 0];
  }
}

// бег-таран: корпус завален вперёд, голова опущена, кулаки у подбородка; ноги — тяжёлый спринт
export function agnecRamRun(p){
  const c = Math.cos(TAU * p), s = Math.sin(TAU * p), c2 = Math.cos(2 * TAU * p);
  const hp = 24 + 1.5 * c2, hy = -6 * c, hr = 2.5 * s;
  const P = {Hips: [hp, hy, hr], Spine: [11 + c2, 5 * c, -2 * s], Chest: [9 + c2, 4 * c, -1.5 * s],
             Neck: [-12 - 2 * c2, -2 * c, 0], Head: [-6 - 1.5 * c2, -2 * c, 0]};
  runLegs(P, hp, hy, hr, p);
  for (const [side, off] of [['L', 0], ['R', 0.5]]){
    const sg = side === 'L' ? 1 : -1;
    const ca = Math.cos(TAU * (p - 0.04 + off));
    P['Clavicle_' + side] = [0, -sg * (8 + 3 * ca), sg * 14];
    P['UpperArm_' + side] = [-46 + 16 * ca, -sg * 14, sg * 26];
    P['ForeArm_' + side] = [-112 - 8 * ca, -sg * 8, 0];
    P['Hand_' + side] = [-10, 0, -sg * 8];
  }
  return P;
}

export function agnecCharge(u){
  const I = agIdle();
  const set = pose(T(30, 12, 8, -16, -8), sym([0, -10, 14], [-40, -14, 26], [-112, -8, 0], [-10, 0, -8]),
                   {L: [-46, 70, 0, 0, 4], R: [12, 52, 30, -24, -4]});
  const brake = pose(T(12, -2, -4, -6, -2), sym([0, -4, 12], [-26, -12, 24], [-52, -6, 0], [-8, 0, -6]),
                     {L: [-40, 18, -14, 0, 6], R: [18, 58, 34, -20, -6]});
  const G = AG_CHARGE_GO, S = AG_CHARGE_STOP;
  if (u < G) return keyed([[0, I, 'smooth'], [0.36, set, 'smooth'], [G, set, 'smooth']], u);
  if (u < S) return mix(set, agnecRamRun((u - G) / AG_RUN_T), smooth((u - G) / 0.10));
  const R = agnecRamRun((S - G) / AG_RUN_T);
  return keyed([[S, R, 'smooth'], [S + 0.18, brake, 'snap'], [S + 0.40, brake, 'smooth'], [AG_CHARGE_T, I, 'smooth']], u);
}

// путь тарана вперёд (м, для роста 3 м): как в клипе Unity — разгон 0.15 с, бег 11.5 м/с, торможение юзом 0.3 с
export function agnecChargePath(u){
  const G = AG_CHARGE_GO, S = AG_CHARGE_STOP, V = AG_RUN_V;
  if (u <= G) return 0;
  const ramp = 0.15;
  // интеграл скорости V * smooth((t - G) / ramp) на [G, min(u, S)]
  const run = x => {
    const a = Math.min(x - G, ramp) / ramp;       // доля разгона
    const accel = V * ramp * (a ** 3 - 0.5 * a ** 4);   // ∫ smooth = s^3 - s^4/2
    return accel + V * Math.max(0, x - G - ramp);
  };
  if (u <= S) return run(u);
  const tb = Math.min(u - S, 0.3);
  return run(S) + V * (tb - tb * tb / 0.6);
}
