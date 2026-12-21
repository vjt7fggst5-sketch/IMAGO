// Агнец: игровая ходьба, стойка с дыханием, вытягивание рук — те же таблицы и формулы, что в игре (anim.py → C#).
import {curve} from './pawn-anim.js';
const TAU = Math.PI * 2;
const smooth = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
export const A = {"SOLE":{"R":[["Foot_R",[-0.00872,-0.30908,0.03496]],["Foot_R",[-0.0501,-0.30908,0.20095]],["Toe_R",[-0.02637,-0.04408,0.10577]]],"L":[["Foot_L",[0.00468,-0.30499,0.01878]],["Foot_L",[0.0501,-0.30499,0.20095]],["Toe_L",[0.02062,-0.03999,0.08271]]]},"REST":{"UpperArm_R":[-0.21847,-0.96352,-0.15458],"UpperArm_L":[0.24,-0.96724,-0.08276],"Thigh_R":[-0.07628,-0.99572,-0.05219],"Thigh_L":[0.07628,-0.99572,-0.05219]},"WALK_T":1.4,"REACH_T":3.6,"ROLL":3.0,"THIGH":[[0.0,-22],[0.1,-19],[0.25,-7],[0.4,8],[0.5,15],[0.6,10],[0.7,-4],[0.8,-18],[0.88,-25],[0.95,-24]],"KNEE":[[0.0,4],[0.08,17],[0.2,11],[0.35,5],[0.45,7],[0.55,26],[0.65,52],[0.74,62],[0.83,40],[0.92,7]],"FOOTG":[[0.0,-12],[0.08,0],[0.28,0],[0.4,12],[0.5,28],[0.6,32],[0.68,20],[0.8,0],[0.92,-10]],"TOE":[[0.0,-6],[0.08,0],[0.32,0],[0.42,-9],[0.5,-20],[0.58,-30],[0.64,-14],[0.72,0],[0.9,-6]]};

export function walkPose(time){
  const p = ((time / A.WALK_T) % 1 + 1) % 1, P = {};
  const c = Math.cos(TAU * p), s = Math.sin(TAU * p), c2 = Math.cos(2 * TAU * p);
  const look = Math.sin(time * TAU / 7.3), br = Math.sin(time * TAU / 3.1);
  const hp = 4 + 1.2 * c2, hy = -6 * c, hr = A.ROLL * s;
  P.Hips = [hp, hy, hr];
  P.Spine = [-1.5 + 1.0 * c2, 5 * c, -2.5 * s];
  P.Chest = [-1.5 + 0.8 * br, 5 * c, -1.5 * s];
  P.Neck = [1.0 - 0.6 * c2, -2 * c, 0.8 * s];
  P.Head = [3.0 + 0.8 * c2, -1.5 * c + 6 * look, 0.5 * s];
  for (const [side, ph] of [['L', p], ['R', (p + 0.5) % 1]]){
    const sg = side === 'L' ? 1 : -1;
    const th = curve(A.THIGH, ph), kn = curve(A.KNEE, ph), fg = curve(A.FOOTG, ph), to = curve(A.TOE, ph);
    P['Thigh_' + side] = [th - hp, -hy, -hr + sg * 1.5];
    P['Shin_' + side] = [kn, 0, 0];
    P['Foot_' + side] = [fg - th - kn, 0, 0];
    P['Toe_' + side] = [to, 0, 0];
  }
  for (const [side, off] of [['L', 0], ['R', 0.5]]){
    const sg = side === 'L' ? 1 : -1;
    const ca = Math.cos(TAU * (p - 0.06 + off)), cf = Math.cos(TAU * (p - 0.12 + off));
    P['Clavicle_' + side] = [0, sg * 3 * ca, sg * 1.2 * Math.abs(ca)];
    P['UpperArm_' + side] = [3 + 20 * ca, sg * 4, sg * 3];
    P['ForeArm_' + side] = [-(10 + 18 * Math.max(0, -cf)), 0, 0];
    P['Hand_' + side] = [4 + 6 * Math.sin(TAU * (p - 0.18 + off)), 0, sg * 3];
  }
  return [P, 0.035 * s];
}
export function idlePose(time){
  const b = Math.sin(time * TAU / 4.2), l = Math.sin(time * TAU / 9);
  const P = {Hips: [1, 0, 0.6 * l], Spine: [0.5 * b, 0, -0.3 * l], Chest: [-1 + 1.2 * b, 0, 0],
             Neck: [1.5 - 0.4 * b, 3 * l, 0], Head: [4 - 0.6 * b, 8 * l, 0]};
  for (const side of ['L', 'R']){
    const sg = side === 'L' ? 1 : -1;
    P['Clavicle_' + side] = [0, 0, sg * (0.8 + 0.8 * b)];
    P['UpperArm_' + side] = [2 + b, sg * 3, sg * (2 + 0.6 * b)];
    P['ForeArm_' + side] = [-8 - 1.5 * b, 0, 0];
    P['Hand_' + side] = [4, 0, sg * 3];
    P['Thigh_' + side] = [-2, 0, sg - 0.6 * l];
    P['Shin_' + side] = [3, 0, 0];
    P['Foot_' + side] = [-2, 0, 0];
    P['Toe_' + side] = [0, 0, 0];
  }
  return [P, 0.010 * l];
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

