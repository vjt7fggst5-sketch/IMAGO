// Маг: анимации — те же формулы, что mage_anim.py (Python → JS → C#).
// Градусы (pitch, yaw, roll), порядок XYZ; модель смотрит на +Z, L = +X; наклон вперёд — +pitch корпуса;
// бедро/плечо вперёд — −pitch; колено +, локоть −; левое плечо назад — +yaw; крен вправо — +roll;
// пальцы к ладони — roll = −sg·угол. Ноги — углы бедра и стопы от вертикали мира: Thigh = th − hips, Foot = fg − th − kn.
export const A = {"SOLE":{"R":[["Foot_R",[-0.04448,-0.47547,0.14548]],["Foot_R",[-0.06689,-0.47547,0.2188]],["Toe_R",[-0.0426,-0.08564,0.13933]]],"L":[["Foot_L",[0.0446,-0.47171,0.14588]],["Foot_L",[0.06689,-0.47171,0.2188]],["Toe_L",[0.04258,-0.08187,0.13927]]]},"REST":{"UpperArm_R":[-0.23021,-0.97163,-0.05417],"UpperArm_L":[0.26733,-0.95905,-0.09357],"Thigh_R":[-0.05602,-0.99785,-0.03395],"Thigh_L":[0.05602,-0.99785,-0.03395]},"TIPS":{"Index_L":[-0.032,-0.2318,0.0261],"Index_R":[0.0192,-0.231,0.0414]},"WALK_T":1.9,"THIGH":[[0.0,-26],[0.1,-22],[0.25,-9],[0.4,9],[0.5,17],[0.6,12],[0.7,-6],[0.8,-22],[0.88,-30],[0.95,-29]],"KNEE":[[0.0,16],[0.08,30],[0.2,25],[0.35,19],[0.45,22],[0.55,46],[0.65,78],[0.74,86],[0.83,58],[0.92,20]],"FOOTG":[[0.0,-12],[0.08,0],[0.28,0],[0.4,12],[0.5,28],[0.6,34],[0.68,22],[0.8,2],[0.92,-10]],"TOE":[[0.0,-6],[0.08,0],[0.32,0],[0.42,-9],[0.5,-20],[0.58,-30],[0.64,-14],[0.72,0],[0.9,-6]],"LIGHTNING_T":2.4,"LIGHTNING_HIT":0.97,"WALL_T":2.5,"WALL_HIT":0.72,"HEAL_T":3.2,"FIST_T":1.95,"FIST_HIT":0.93,"SWAY_T":5.6,"NOD_T":3.7,"LOOK_T":8.3,"TH_W":2.33,"KNEE_W":-4.62,"SWAY_X":-0.057,"WALL_RISE":0.45,"FIST_CURL":[115.0,112.0,60.0]};
import {flow, local} from './flow.js';
export const BONES = ['Hips','Spine','Chest','Neck','Head','Clavicle_R','UpperArm_R','ForeArm_R','Hand_R','Clavicle_L','UpperArm_L','ForeArm_L','Hand_L',
  'Thigh_R','Shin_R','Foot_R','Toe_R','Thigh_L','Shin_L','Foot_L','Toe_L','Index_R','Fingers_R','Thumb_R','Index_L','Fingers_L','Thumb_L','Fingers2_R','Fingers2_L'];
const TAU = Math.PI * 2;
const SIDES = [['L', 1], ['R', -1]];
const pm = x => ((x % 1) + 1) % 1;
export function curve(keys, p){
  p = pm(p); const n = keys.length; let i = 0;
  while (i < n - 1 && keys[i + 1][0] <= p) i++;
  const k0 = keys[i], k1 = keys[(i + 1) % n], x0 = k0[0], x1 = k1[0] + (i === n - 1 ? 1 : 0), t = (p - x0) / (x1 - x0);
  const a = keys[(i - 1 + n) % n][1], b = k0[1], c = k1[1], d = keys[(i + 2) % n][1], t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
}
export const smooth = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
export function hash01(i, seed){ const x = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453; return x - Math.floor(x); }

function fingers(P, side, sg, curl, index, thumb){
  P['Fingers_' + side] = [0, 0, -sg * curl * 0.8];
  P['Fingers2_' + side] = [0, 0, -sg * curl * 1.1];
  P['Index_' + side] = [0, 0, -sg * index];
  P['Thumb_' + side] = [0, -sg * 0.3 * thumb, -sg * thumb];
}
function legs(P, hp, side, th, kn, fg, to = 0, roll = 0, yaw = 0){
  P['Thigh_' + side] = [th - hp, yaw, roll];
  P['Shin_' + side] = [kn, 0, 0];
  P['Foot_' + side] = [fg - th - kn, 0, 0];
  P['Toe_' + side] = [to, 0, 0];
}

// стоит согнувшись — привык, что во весь рост нельзя; дышит медленно и всё время ловит равновесие — плавно, без рывков:
// вес переходит с ноги на ногу, корпус компенсирует, руки-маятники чуть отстают; стопы стоят на месте (TH_W, KNEE_W, SWAY_X)
export function stance(t){
  const br = Math.sin(TAU * t / 4.6), l = Math.sin(TAU * t / A.SWAY_T), la = Math.sin(TAU * (t - 0.5) / A.SWAY_T);
  const f = Math.sin(TAU * t / A.NOD_T + 0.8), fa = Math.sin(TAU * (t - 0.4) / A.NOD_T + 0.8), lk = Math.sin(TAU * t / A.LOOK_T);
  const hp = 14 + 1.2 * f, hy = 1.5 * l, hr = 2.4 * l;
  const P = {Hips: [hp, hy, hr], Spine: [17 + 0.8 * br - 0.5 * f, -0.8 * l, -1.4 * l], Chest: [16 + 1.5 * br - 0.5 * f, -0.7 * l, -1.0 * l],
             Neck: [-8 - 0.6 * br, 2 * lk, -0.4 * l], Head: [-18 + 0.6 * f, 5 * lk, 0.6 * l]};
  const lean = hp + 17 + 16;
  for (const [side, sg] of SIDES){
    P['Clavicle_' + side] = [0, -sg * 5, sg * (4 + 1 * br)];
    P['UpperArm_' + side] = [-lean * 0.75 + 2.5 * fa, sg * 3, sg * (7 + 0.6 * br) + 2.2 * la];
    P['ForeArm_' + side] = [-12 - 1.5 * br - 1.5 * fa, 0, 0];
    P['Hand_' + side] = [8, 0, sg * 3 + 1.5 * la];
    fingers(P, side, sg, 24, 14, 8);
    legs(P, hp, side, -6 + A.TH_W * sg * l, 22 + A.KNEE_W * sg * l, 0, 0, sg * 3 - 0.6 * hr, -hy);
  }
  return [P, A.SWAY_X * l];
}

// идёт тяжело и странно: сгорблен, колени не разгибает, ноги заносит дугой наружу и высоко, таз переваливается
export function walk(t){
  const p = pm(t / A.WALK_T), c = Math.cos(TAU * p), s = Math.sin(TAU * p), c2 = Math.cos(2 * TAU * p);
  const hp = 14 + 2 * c2, hy = -8 * c, hr = 5 * s;
  const P = {Hips: [hp, hy, hr], Spine: [14 + 1.5 * c2, 6 * c, -3.5 * s], Chest: [13 + 2 * Math.cos(2 * TAU * (p - 0.06)), 4 * c, -2 * s],
             Neck: [-6 - 2 * Math.cos(2 * TAU * (p - 0.12)), -3 * c, 2 * s], Head: [-14 - 1.5 * Math.cos(2 * TAU * (p - 0.16)), -3 * c, 1 * s]};
  for (const [side, ph] of [['L', p], ['R', pm(p + 0.5)]]){
    const sg = side === 'L' ? 1 : -1;
    const swing = Math.pow(Math.sin(Math.PI * Math.min(Math.max((ph - 0.5) / 0.45, 0), 1)), 2);
    legs(P, hp, side, curve(A.THIGH, ph), curve(A.KNEE, ph), curve(A.FOOTG, ph), curve(A.TOE, ph), -hr + sg * (3 + 9 * swing), -hy);
  }
  const lean = hp + 14 + 13;
  for (const [side, off] of [['L', 0], ['R', 0.5]]){
    const sg = side === 'L' ? 1 : -1;
    const ca = Math.cos(TAU * (p - 0.14 + off)), cf = Math.cos(TAU * (p - 0.22 + off));
    P['Clavicle_' + side] = [0, sg * 3 * ca - sg * 5, sg * 4];
    P['UpperArm_' + side] = [-lean * 0.75 + 12 * ca, sg * 3, sg * (8 + 3 * Math.abs(s))];
    P['ForeArm_' + side] = [-14 - 8 * Math.max(0, -cf), 0, 0];
    P['Hand_' + side] = [8 + 6 * Math.sin(TAU * (p - 0.28 + off)), 0, sg * 3];
    fingers(P, side, sg, 24, 14, 8);
  }
  return [P, 0.03 * s];
}

// движение проходит сквозь позы без остановок, корпус опережает руки, пальцы — последними (flow.js); 'snap' — резкая остановка в цели
const keyed = (keys, u) => flow(keys.map(([t, P, m]) => [t, P, m === 'snap' ? 'hit' : undefined]), u, 0.85);
const merge = (P, D) => Object.assign({}, P, D);

// замах молнии: правая нога назад, сильнее сгибается, торс назад-вправо — сжимается, будто хочет отвернуться
function coilPose(depth){
  const hp = 8;
  const P = {Hips: [hp, 6 * depth, 4 * depth], Spine: [18 + 4 * depth, 10 * depth, 3 * depth], Chest: [17 + 5 * depth, 12 * depth, 3 * depth],
             Neck: [6 * depth, -14 * depth, 0], Head: [4 * depth, -22 * depth, -6 * depth],
             Clavicle_L: [0, 8, 8], UpperArm_L: [-38, -10, -6], ForeArm_L: [-118, 0, 0], Hand_L: [-18, 0, 0],
             Clavicle_R: [0, 6, -6], UpperArm_R: [6, 0, -10], ForeArm_R: [-22, 0, 0], Hand_R: [10, 0, -3]};
  fingers(P, 'L', 1, 70, 50, 20); fingers(P, 'R', -1, 30, 18, 8);
  legs(P, hp, 'L', -14, 30 + 6 * depth, 0, 0, 3);
  legs(P, hp, 'R', 24 + 4 * depth, 34 + 6 * depth, 18, -24, -3);
  return P;
}
const point = (P, down, yaw) => local([P.Hips, P.Spine, P.Chest, P.Clavicle_L], [-90 + down, 0, yaw]);
// удар: резко левую сторону торса вперёд и в тот же миг левую руку вперёд, указательный палец на цель
function strikePose(){
  const hp = 16;
  const P = {Hips: [hp, -10, -2], Spine: [12, -14, -2], Chest: [8, -16, -1], Neck: [-6, 8, 0], Head: [-12, 14, 0],
             Clavicle_L: [0, -14, 10], UpperArm_L: [-112, 6, 4], ForeArm_L: [-4, 0, 0], Hand_L: [-6, 0, 0],
             Clavicle_R: [0, 8, -4], UpperArm_R: [28, 0, -14], ForeArm_R: [-30, 0, 0], Hand_R: [12, 0, -3]};
  P.UpperArm_L = point(P, 3, -2);      // рука ровно на цель, как бы ни был развёрнут корпус
  fingers(P, 'L', 1, 90, 0, 15); fingers(P, 'R', -1, 30, 18, 8);
  legs(P, hp, 'L', -20, 32, 0, 0, 3);
  legs(P, hp, 'R', 26, 30, 20, -26, -3);
  return P;
}
export function lightning(u, t){
  const [base] = stance(t), S = strikePose(), hold = Object.assign({}, S);
  hold.Hips = [S.Hips[0] - 2, S.Hips[1], S.Hips[2]]; const over = Object.assign({}, S, {Hips: [S.Hips[0] + 5, S.Hips[1] - 5, S.Hips[2]], Spine: [15, -18, -2], Chest: [11, -20, -1], Hand_L: [6, 0, 0], UpperArm_R: [40, 0, -18]}); over.UpperArm_L = point(over, 8, -4);
  return keyed([[0, base, 'smooth'], [0.42, coilPose(0.8), 'smooth'], [0.86, coilPose(1.25), 'smooth'],
                [0.97, S, 'snap'], [1.10, over, 'smooth'], [1.35, hold, 'smooth'], [A.LIGHTNING_T, base, 'smooth']], u);
}
// стена: низко наклоняется, руки к полу ладонями вверх — и тяжело ведёт их снизу вверх, выпрямляясь;
// стена встаёт ровно в такт рукам (WALL_HIT … WALL_HIT + WALL_RISE, то же сглаживание)
export function wall(u, t){
  const [base] = stance(t);
  const low = {Hips: [22, 0, 0], Spine: [24, 0, 0], Chest: [18, 0, 0], Neck: [-14, 0, 0], Head: [-18, 0, 0]};
  const high = {Hips: [8, 0, 0], Spine: [7, 0, 0], Chest: [3, 0, 0], Neck: [-8, 0, 0], Head: [-16, 0, 0]};
  for (const [side, sg] of SIDES){
    low['Clavicle_' + side] = [0, -sg * 4, sg * 2]; low['UpperArm_' + side] = [-46, -sg * 4, sg * 8];
    low['ForeArm_' + side] = [-20, sg * 65, 0]; low['Hand_' + side] = [-10, 0, 0];
    fingers(low, side, sg, 20, 14, 6);
    high['Clavicle_' + side] = [0, -sg * 6, sg * 2]; high['UpperArm_' + side] = [-128, -sg * 4, -sg * 2];
    high['ForeArm_' + side] = [-10, sg * 65, 0]; high['Hand_' + side] = [-24, 0, 0];
    fingers(high, side, sg, 8, 6, 4);
    legs(low, 22, side, -8, 40, 0, 0, sg * 3);
    legs(high, 8, side, -4, 16, 0, 0, sg * 3);
  }
  const L = merge(base, low), H = merge(base, high);
  return keyed([[0, base, 'smooth'], [0.62, L, 'smooth'], [A.WALL_HIT, L, 'smooth'], [A.WALL_HIT + A.WALL_RISE, H, 'smooth'],
                [1.6, H, 'smooth'], [A.WALL_T, base, 'smooth']], u);
}
// лечение: длинные руки разведены и опущены, ладони вверх, голова чуть запрокинута
export function heal(u, t){
  const [base] = stance(t), w = Math.sin(TAU * t / 1.6);
  const op = {Hips: [12, 0, 0], Spine: [12, 0, 0], Chest: [5 + 1.5 * w, 0, 0], Neck: [-12, 0, 0], Head: [-18 - 2 * w, 0, 0]};
  for (const [side, sg] of SIDES){
    op['Clavicle_' + side] = [0, sg * 6, sg * 6];
    op['UpperArm_' + side] = [-44, sg * 6, sg * (40 + 3 * w)];
    op['ForeArm_' + side] = [-30, sg * 80, 0];
    op['Hand_' + side] = [-16, 0, sg * 6];
    fingers(op, side, sg, 14, 10, 6);
  }
  return keyed([[0, base, 'smooth'], [0.6, merge(base, op), 'smooth'], [2.5, merge(base, op), 'smooth'], [A.HEAL_T, base, 'smooth']], u);
}
// вторая фаза — кулак: правая рука плавно уходит назад (правое плечо назад, локоть назад, кулак у плеча), замах
// дотягивается — и удар вперёд, быстрый, но не мгновенный («вжих»): из кулака вылетает его увеличенная копия
export function fist(u, t){
  const [base] = stance(t);
  const wind = {Hips: [12, -8, 2], Spine: [16, -10, 0], Chest: [14, -12, 0], Neck: [-8, 8, 0], Head: [-16, 12, 0],
                Clavicle_R: [0, -10, -6], UpperArm_R: [64, 0, -16], ForeArm_R: [-108, 0, 0], Hand_R: [0, 0, 0]};
  fingers(wind, 'R', -1, ...A.FIST_CURL);
  const wind2 = {Hips: [13, -11, 3], Spine: [17, -13, 0], Chest: [15, -16, 0], Neck: [-8, 11, 0], Head: [-16, 16, 0],
                 Clavicle_R: [0, -13, -7], UpperArm_R: [72, 0, -18], ForeArm_R: [-116, 0, 0], Hand_R: [4, 0, 0]};
  fingers(wind2, 'R', -1, ...A.FIST_CURL);
  const hitp = {Hips: [18, 12, -2], Spine: [12, 14, 0], Chest: [8, 16, 0], Neck: [-6, -12, 0], Head: [-12, -18, 0],
                Clavicle_R: [0, 4, -10], UpperArm_R: [-108, -4, -32], ForeArm_R: [-6, 0, 0], Hand_R: [0, 0, 0]};
  fingers(hitp, 'R', -1, ...A.FIST_CURL);
  const settle = Object.assign({}, hitp, {Hips: [17, 10, -2], UpperArm_R: [-104, -4, -32]});
  return keyed([[0, base, 'smooth'], [0.5, merge(base, wind), 'smooth'], [0.72, merge(base, wind2), 'smooth'],
                [1.0, merge(base, hitp), 'whip'], [1.3, merge(base, settle), 'smooth'], [A.FIST_T, base, 'smooth']], u);
}
