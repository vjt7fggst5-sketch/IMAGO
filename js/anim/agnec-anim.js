// Агнец: игровая ходьба, стойка с дыханием, вытягивание рук — те же таблицы и формулы, что в игре (anim.py → C#).
import {curve} from './pawn-anim.js';
const TAU = Math.PI * 2;
const smooth = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
export const A = {"SOLE":{"R":[["Foot_R",[-0.00872,-0.30908,0.03496]],["Foot_R",[-0.0501,-0.30908,0.20095]],["Toe_R",[-0.02637,-0.04408,0.10577]]],"L":[["Foot_L",[0.00468,-0.30499,0.01878]],["Foot_L",[0.0501,-0.30499,0.20095]],["Toe_L",[0.02062,-0.03999,0.08271]]]},"REST":{"UpperArm_R":[-0.21847,-0.96352,-0.15458],"UpperArm_L":[0.24,-0.96724,-0.08276],"Thigh_R":[-0.07628,-0.99572,-0.05219],"Thigh_L":[0.07628,-0.99572,-0.05219]},"WALK_T":1.4,"REACH_T":3.6,"ROLL":3.0,"THIGH":[[0.0,-22],[0.1,-19],[0.25,-7],[0.4,8],[0.5,15],[0.6,10],[0.7,-4],[0.8,-18],[0.88,-25],[0.95,-24]],"KNEE":[[0.0,4],[0.08,17],[0.2,11],[0.35,5],[0.45,7],[0.55,26],[0.65,52],[0.74,62],[0.83,40],[0.92,7]],"FOOTG":[[0.0,-12],[0.08,0],[0.28,0],[0.4,12],[0.5,28],[0.6,32],[0.68,20],[0.8,0],[0.92,-10]],"TOE":[[0.0,-6],[0.08,0],[0.32,0],[0.42,-9],[0.5,-20],[0.58,-30],[0.64,-14],[0.72,0],[0.9,-6]]};

// идёт на тебя: тяжело, плечами вперёд, таз и грудь крутятся навстречу, руки висят и отстают; в каждый шаг тело оседает. Голова не качается — держит цель.
export function walkPose(time){
  const p = ((time / A.WALK_T) % 1 + 1) % 1, P = {}, w = x => Math.cos(TAU * (p - x)), n = x => Math.sin(TAU * (p - x));
  const c2 = Math.cos(2 * TAU * (p - 0.06)), c3 = Math.cos(2 * TAU * (p - 0.12)), br = Math.sin(time * TAU / 3.1), q = (p % 0.5) / 0.5, jolt = q < 0.3 ? Math.sin(Math.PI * q / 0.3) * (1 - q / 0.3) : 0;      // шаг отдаётся вверх по телу
  const hp = 9 + 1.6 * c2 + 2.5 * jolt, hy = -9 * w(0), hr = 5 * n(0.02);
  P.Hips = [hp, hy, hr];
  P.Spine = [6 + 1.4 * c3 + 2 * jolt, 6 * w(0.03), -3.5 * n(0.04)];
  P.Chest = [5 + 1.2 * br + 1.6 * c3 + 2.5 * jolt, 10 * w(0.06), -3.0 * n(0.07)];
  P.Neck = [-7 - 1.4 * c2 - 2.5 * jolt, -4 * w(0.06), 1.2 * n(0.06)];
  P.Head = [-9 - 1.4 * c3 - 3 * jolt, -3.5 * w(0.07), 0.8 * n(0.08)];
  for (const [side, ph] of [['L', p], ['R', (p + 0.5) % 1]]){
    const sg = side === 'L' ? 1 : -1;
    const th = curve(A.THIGH, ph), kn = curve(A.KNEE, ph), fg = curve(A.FOOTG, ph), to = curve(A.TOE, ph);
    P['Thigh_' + side] = [th - hp, -hy, -hr + sg * 2.5];
    P['Shin_' + side] = [kn, 0, 0];
    P['Foot_' + side] = [fg - th - kn, 0, 0];
    P['Toe_' + side] = [to, 0, 0];
  }
  for (const [side, off] of [['L', 0], ['R', 0.5]]){
    const sg = side === 'L' ? 1 : -1;
    const ca = w(0.09 - off), cf = w(0.17 - off), ch = w(0.25 - off);
    P['Clavicle_' + side] = [0, sg * 7 * ca - sg * 3, sg * (4 + 2 * ca - 4 * jolt)];
    P['UpperArm_' + side] = [-10 + 23 * ca, sg * 3, sg * (11 - 3 * ca)];
    P['ForeArm_' + side] = [-(26 - 15 * cf), 0, 0];
    P['Hand_' + side] = [6 + 11 * ch, 0, sg * 4];
  }
  return [P, 0.045 * n(0.02)];
}
// стоит: широко, чуть согнут, дышит грудью и плечами, вес медленно переходит с ноги на ногу, голова ищет
export function idlePose(time){
  const b = Math.sin(time * TAU / 4.2), b1 = Math.sin(time * TAU / 4.2 - 0.6), b2 = Math.sin(time * TAU / 4.2 - 1.2), l = Math.sin(time * TAU / 9), l1 = Math.sin(time * TAU / 9 - 0.5);
  const hr = 2.6 * l, hy = 3 * l, P = {Hips: [7 + 0.8 * b, hy, hr], Spine: [6 + 1.2 * b, -1.5 * l1, -1.5 * l1], Chest: [4 + 3.2 * b1, -3 * l1, -1.2 * l1],
             Neck: [-5 - 1.6 * b1, 4 * l1, 0.6 * l], Head: [-5 - 1.8 * b2, 10 * l1, 2 * l]};
  for (const side of ['L', 'R']){
    const sg = side === 'L' ? 1 : -1, k = 4 * sg * l;
    P['Clavicle_' + side] = [0, -sg * (3 + 1.5 * b1), sg * (4 + 3 * b1)];
    P['UpperArm_' + side] = [-6 + 2.5 * b2, sg * 3, sg * (11 + 2 * b1)];
    P['ForeArm_' + side] = [-24 - 4 * b2, 0, 0];
    P['Hand_' + side] = [4 + 3 * b2, 0, sg * 4];
    const th = (side === 'L' ? -12 : -4) - 0.5 * k, kn = (side === 'L' ? 20 : 16) + k;
    P['Thigh_' + side] = [th - P.Hips[0], -hy, sg * 4 - hr];
    P['Shin_' + side] = [kn, 0, 0];
    P['Foot_' + side] = [-th - kn, 0, 0];
    P['Toe_' + side] = [0, 0, 0];
  }
  return [P, 0.022 * l];
}
export function reachPose(time, idleTime){
  const t = time % A.REACH_T;
  const k = t < 1.1 ? smooth(t / 1.1) : t < 2.1 ? 1 : t < 3.2 ? 1 - smooth((t - 2.1) / 1.1) : 0;
  const tr = (t >= 1.1 && t < 2.1) ? Math.sin(time * 37) * 0.8 : 0;   // дрожь от напряжения
  const [P] = idlePose(idleTime);
  for (const side of ['L', 'R']){
    const sg = side === 'L' ? 1 : -1;
    P['Clavicle_' + side] = [0, -sg * 6 * k, sg * (0.8 + 7 * k)];
    P['UpperArm_' + side] = [2 - 84 * k + tr, sg * (3 - 3 * k), sg * (2 - 3 * k)];
    P['ForeArm_' + side] = [-8 + 4 * k, sg * 6 * k, 0];
    P['Hand_' + side] = [4 - 22 * k, 0, sg * 3];
    P['Shin_' + side] = [3 + 6 * k, 0, 0];
    P['Thigh_' + side] = [-2 - 4 * k, 0, sg];
    P['Foot_' + side] = [-2 - 2 * k, 0, 0];
  }
  P.Hips = [1 + 2 * k, 0, 0]; P.Spine = [3 * k, 0, 0]; P.Chest = [-1 + 2 * k, 0, 0];
  P.Neck = [1.5 - 4 * k, 0, 0]; P.Head = [4 - 8 * k + 0.3 * tr, 0, 0];
  return [P, 0];
}

export const BONES = ['Hips','Spine','Chest','Neck','Head','Clavicle_R','UpperArm_R','ForeArm_R','Hand_R','Clavicle_L','UpperArm_L','ForeArm_L','Hand_L',
               'Thigh_R','Shin_R','Foot_R','Toe_R','Thigh_L','Shin_L','Foot_L','Toe_L'];

