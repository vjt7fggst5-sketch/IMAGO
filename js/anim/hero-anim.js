// Иконоборец (костюм 1, герой): анимации. Градусы (pitch, yaw, roll), порядок XYZ, поверх позы покоя.
// Корпус, плечи, ноги, миниганы — в осях мира: X — левая сторона героя, Y вверх, Z вперёд.
//   наклон вперёд — +pitch корпуса; бедро и плечо вперёд — −pitch; колено +pitch; стопа носком вниз — +pitch;
//   плечо в сторону — roll·sg (sg = +1 левая, −1 правая); поворот корпуса влево (левое плечо назад) — +yaw.
// Предплечье, кисть и пальцы — в осях руки (как на листах рук): сгиб локтя, кисти и пальцев к ладони — −pitch,
//   поворот предплечья вокруг своей оси — yaw, большой палец поперёк ладони — roll·(−sg).
// Ноги задаются углами бедра и стопы от вертикали мира: Thigh = th − hips, Foot = fg − th − kn.
export const A = {
  RUN_T: 0.62, JUMP_T: 1.7, DASH_T: 0.95, SLIDE_T: 1.6, SLAM_T: 2.1, CHAIN_T: 1.7, GUN_FOLD: -205, FOLD_T: 0.55,
  CHAIN_LEN: 9.0,
};
export const SIDES = [['L', 1], ['R', -1]];
const TAU = Math.PI * 2;
const pm = x => ((x % 1) + 1) % 1;
export const smooth = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
const seg = (u, a, b) => smooth((u - a) / (b - a));
export function curve(keys, p){              // замкнутая кривая Катмулла — Рома по ключам [фаза, значение]
  p = pm(p); const n = keys.length; let i = 0;
  while (i < n - 1 && keys[i + 1][0] <= p) i++;
  const k0 = keys[i], k1 = keys[(i + 1) % n], x0 = k0[0], x1 = k1[0] + (i === n - 1 ? 1 : 0), t = (p - x0) / (x1 - x0);
  const a = keys[(i - 1 + n) % n][1], b = k0[1], c = k1[1], d = keys[(i + 2) % n][1], t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
}
const FING = ['Index', 'Middle', 'Ring', 'Pinky'];
// кисть: curl — общий сгиб пальцев (0 — прямые, 90 — кулак), thumb — большой палец к ладони, spread — веер
export function hand(P, s, sg, curl, thumb = curl * 0.6, spread = 0){
  FING.forEach((f, i) => {
    const k = 1 + (i - 1.5) * 0.06;                       // мизинец сгибается чуть сильнее
    P[f + '1_' + s] = [-curl * 0.95 * k, 0, sg * spread * (i - 1.5) * 0.5];
    P[f + '2_' + s] = [-curl * 1.1 * k, 0, 0];
    P[f + '3_' + s] = [-curl * 0.75 * k, 0, 0];
  });
  P['Thumb1_' + s] = [-thumb * 0.35, 0, -sg * thumb * 0.55];
  P['Thumb2_' + s] = [-thumb * 0.55, 0, 0];
  P['Thumb3_' + s] = [-thumb * 0.6, 0, 0];
}
// рука: плечо (pitch, отведение), локоть, кисть (к ладони −), поворот предплечья
export function arm(P, s, sg, sh, ab, elbow, wrist = 0, twist = 0, shYaw = 0){
  P['UpperArm_' + s] = [sh, shYaw * sg, ab * sg];
  P['ForeArm_' + s] = [-elbow, twist * sg, 0];
  P['Hand_' + s] = [-wrist, 0, 0];
}
export function leg(P, s, hp, th, kn, fg, roll = 0, yaw = 0){
  P['Thigh_' + s] = [th - hp, yaw, roll];
  P['Shin_' + s] = [kn, 0, 0];
  P['Foot_' + s] = [fg - th - kn, 0, 0];
}
function mix(a, b, w){                     // смешать две позы
  const out = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])){
    const x = a[k] || [0, 0, 0], y = b[k] || [0, 0, 0];
    out[k] = [x[0] + (y[0] - x[0]) * w, x[1] + (y[1] - x[1]) * w, x[2] + (y[2] - x[2]) * w];
  }
  return out;
}
// ключевые позы по времени: keys = [[u, позa], ...], между ключами — плавно
function keyed(keys, u){
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++){
    const [u0, p0] = keys[i], [u1, p1] = keys[i + 1];
    if (u <= u1) return mix(p0, p1, smooth((u - u0) / (u1 - u0)));
  }
  return keys[keys.length - 1][1];
}
function keyedNum(keys, u){
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++){
    const [u0, a] = keys[i], [u1, b] = keys[i + 1];
    if (u <= u1) return a + (b - a) * smooth((u - u0) / (u1 - u0));
  }
  return keys[keys.length - 1][1];
}

// ---------------------------------------------------------------- стоит: дышит, вес с ноги на ногу, оглядывается
export function stance(t){
  const br = Math.sin(TAU * t / 3.8), sw = Math.sin(TAU * t / 6.2), lk = Math.sin(TAU * t / 9.1), nd = Math.sin(TAU * t / 7.3 + 1);
  const hp = 3 + 0.6 * br;
  const P = {Hips: [hp, 2 * sw, 1.2 * sw], Chest: [-2 + 1.3 * br, -1.6 * sw, -0.9 * sw], Neck: [1, 4 * lk, 0], Head: [-2 + 2.5 * nd, 9 * lk, -1.5 * sw]};
  for (const [s, sg] of SIDES){
    arm(P, s, sg, -5 + 1.5 * br + 1.5 * sg * sw, 4 + 0.8 * br, 18 + 2 * br, 8, 0);
    hand(P, s, sg, 22 + 3 * br, 16);
    leg(P, s, hp, -3 + 2.2 * sg * sw, 9 - 2 * sg * sw, 0, sg * 1.5);
    P['Gun_' + s] = [1.2 * br, 0, 0];
  }
  return {P, root: [0, 0, 0], ground: true};
}

// ---------------------------------------------------------------- бег 8,5 м/с: спринт, руки работают, корпус вперёд
const R_TH = [[0.0, -38], [0.12, -22], [0.3, 14], [0.4, 24], [0.5, 10], [0.65, -30], [0.8, -58], [0.92, -50]];
const R_KN = [[0.0, 18], [0.1, 38], [0.25, 22], [0.4, 48], [0.55, 118], [0.7, 112], [0.85, 55], [0.95, 20]];
const R_FG = [[0.0, -10], [0.1, 0], [0.28, 12], [0.4, 48], [0.55, 52], [0.72, 10], [0.88, -14]];
export function run(t){
  const p = t / A.RUN_T, hp = 14, b = Math.cos(TAU * 2 * p);
  const P = {Hips: [hp, 7 * Math.sin(TAU * p), 0], Chest: [4, -12 * Math.sin(TAU * p), 0], Neck: [-6, 0, 0], Head: [-6, 6 * Math.sin(TAU * p), 0]};
  for (const [s, sg] of SIDES){
    const q = p + (sg > 0 ? 0 : 0.5);
    leg(P, s, hp, curve(R_TH, q), curve(R_KN, q), curve(R_FG, q), sg * 2);
    const sw = Math.cos(TAU * (q - 0.9));                      // рука против своей ноги
    arm(P, s, sg, 52 * sw - 8, 10, 92 - 14 * sw, 10, -10);
    hand(P, s, sg, 92, 55);
    P['Gun_' + s] = [3 * b, 0, 0];
  }
  return {P, root: [0, -0.04 + 0.05 * b, 0], ground: true};
}

// ---------------------------------------------------------------- прыжок: присед — толчок — группировка — приземление
function crouchPose(depth){
  const P = {Hips: [22 * depth, 0, 0], Chest: [8 * depth, 0, 0], Head: [-14 * depth, 0, 0]};
  for (const [s, sg] of SIDES){ leg(P, s, 22 * depth, -42 * depth, 88 * depth, 0, sg * 3); arm(P, s, sg, 38 * depth, 10, 30, 10); hand(P, s, sg, 40, 30); }
  return P;
}
function pushPose(){
  const P = {Hips: [4, 0, 0], Chest: [-6, 0, 0], Head: [-4, 0, 0]};
  for (const [s, sg] of SIDES){ leg(P, s, 4, 6, 4, 38, sg * 2); arm(P, s, sg, -125, 18, 30, 0); hand(P, s, sg, 15, 10); }
  return P;
}
function airPose(k){
  const P = {Hips: [8, 0, 0], Chest: [6, 0, 0], Head: [-10, 0, 0]};
  for (const [s, sg] of SIDES){ leg(P, s, 8, -62 * k, 105 * k, 10, sg * 6); arm(P, s, sg, -40, 30, 70, 10); hand(P, s, sg, 60, 40); }
  return P;
}
export function jump(t){
  const u = t % A.JUMP_T;
  const P = keyed([[0, stance(t).P], [0.2, crouchPose(0.8)], [0.3, pushPose()], [0.55, airPose(1)], [0.95, airPose(0.85)],
                   [1.18, airPose(0.4)], [1.3, crouchPose(0.95)], [1.55, crouchPose(0.25)], [1.7, stance(t).P]], u);
  const air = u > 0.28 && u < 1.3 ? (u - 0.28) / 1.02 : -1;
  const y = air >= 0 ? 1.75 * 4 * air * (1 - air) : 0;
  return {P, root: [0, y, 0], ground: air < 0, land: u >= 1.3 && u < 1.36};
}

// ---------------------------------------------------------------- рывок: толчок соплами, корпус вперёд, руки назад
function dashPose(){
  const P = {Hips: [30, 0, 0], Chest: [12, 0, 0], Neck: [-14, 0, 0], Head: [-16, 0, 0]};
  leg(P, 'L', 30, 34, 58, 40, 2); leg(P, 'R', 30, -22, 80, 10, -3);
  for (const [s, sg] of SIDES){ arm(P, s, sg, 55, 14, 25, -12, 20); hand(P, s, sg, 12, 8, 6); P['Gun_' + s] = [-6, 0, 0]; }
  return P;
}
export function dash(t){
  const u = t % A.DASH_T;
  const P = keyed([[0, stance(t).P], [0.08, crouchPose(0.35)], [0.16, dashPose()], [0.4, dashPose()], [0.62, crouchPose(0.3)], [0.95, stance(t).P]], u);
  const z = keyedNum([[0, 0], [0.08, -0.05], [0.4, 1.1], [0.62, 1.25], [0.95, 0]], u);
  const jet = u > 0.1 && u < 0.42 ? Math.sin(Math.PI * (u - 0.1) / 0.32) : 0;
  return {P, root: [0, keyedNum([[0, 0], [0.16, 0.12], [0.4, 0.1], [0.62, 0], [0.95, 0]], u), z], ground: false, jet};
}

// ---------------------------------------------------------------- подкат: корпус назад, ведущая нога вперёд, рука по земле
function slidePose(k){
  const P = {Hips: [-28, 6, 4], Chest: [-6, 8, 0], Neck: [14, 0, 0], Head: [18, -8, 0]};
  leg(P, 'L', -28, -78, 12, -60, 4); leg(P, 'R', -28, 12, 118, 30, -10, -6);
  arm(P, 'R', -1, 42, 34, 8, -40, 30); hand(P, 'R', -1, 6, 4, 10);            // правая ладонь скользит по земле
  arm(P, 'L', 1, -55, 14, 70, 10, -10); hand(P, 'L', 1, 88, 55);              // левая — кулак перед собой
  for (const [s] of SIDES) P['Gun_' + s] = [-4 + 2 * k, 0, 0];
  return P;
}
export function slide(t){
  const u = t % A.SLIDE_T, buzz = Math.sin(t * 61) * 0.6;
  const P = keyed([[0, stance(t).P], [0.12, crouchPose(0.7)], [0.24, slidePose(buzz)], [1.15, slidePose(buzz)], [1.4, crouchPose(0.5)], [1.6, stance(t).P]], u);
  const y = keyedNum([[0, 0], [0.12, 0], [0.24, -0.62], [1.15, -0.62], [1.4, -0.12], [1.6, 0]], u);
  const z = keyedNum([[0, 0], [0.12, 0.1], [1.15, 2.2], [1.6, 2.3]], u) - 1.15;
  return {P, root: [0, y, z], ground: false, sparks: u > 0.24 && u < 1.15 ? 1 : 0};
}

// ---------------------------------------------------------------- удар вниз: прыжок — группировка — падение — удар кулаком
function plungePose(){
  const P = {Hips: [6, 0, 0], Chest: [10, 0, 0], Head: [12, 0, 0]};
  for (const [s, sg] of SIDES){ leg(P, s, 6, -8, 22, 24, sg * 2); arm(P, s, sg, -150, 12, 40, 0); hand(P, s, sg, 92, 55); }
  return P;
}
function impactPose(){
  const P = {Hips: [34, -8, 0], Chest: [26, -10, 0], Neck: [-10, 0, 0], Head: [-18, 0, 0]};
  leg(P, 'L', 34, -70, 112, 0, 6); leg(P, 'R', 34, 18, 110, 50, -8);
  arm(P, 'R', -1, -42, 16, 12, -8, 0); hand(P, 'R', -1, 95, 58);              // правый кулак — в землю
  arm(P, 'L', 1, 40, 38, 40, 8); hand(P, 'L', 1, 30, 20, 10);
  return P;
}
export function slam(t){
  const u = t % A.SLAM_T;
  const P = keyed([[0, stance(t).P], [0.15, crouchPose(0.7)], [0.25, pushPose()], [0.55, airPose(1)], [0.72, airPose(1.05)],
                   [0.86, plungePose()], [0.96, plungePose()], [1.02, impactPose()], [1.55, impactPose()], [1.85, crouchPose(0.3)], [2.1, stance(t).P]], u);
  let y = 0;
  if (u > 0.23 && u < 0.86) { const a = (u - 0.23) / 0.63; y = 2.4 * Math.sin(Math.PI * 0.5 * Math.min(1, a / 0.75)); }
  else if (u >= 0.86 && u < 1.0) y = 2.4 * (1 - (u - 0.86) / 0.14) ** 1.2;
  const impact = u >= 1.0 && u < 1.06;
  return {P, root: [0, y, 0], ground: u >= 1.0 || u < 0.23, impact, plunge: u >= 0.86 && u < 1.0};
}

// ---------------------------------------------------------------- цепь: левая рука вперёд, цепь из запястья, натяг, назад
function aimPose(){
  const P = {Hips: [4, -14, 0], Chest: [2, -16, 0], Neck: [0, 10, 0], Head: [-4, 18, 0]};
  arm(P, 'L', 1, -116.4, 16.3, 0, -28, 189.9, 16.0); hand(P, 'L', 1, 10, 10, 10);   // рука строго вперёд ладонью вниз, кисть отогнута вверх — цепь идёт под ладонью
  arm(P, 'R', -1, -10, 14, 40, 8); hand(P, 'R', -1, 60, 40);
  for (const [s, sg] of SIDES) leg(P, s, 4, sg > 0 ? -16 : 12, 12, 0, sg * 2);
  return P;
}
export function chain(t){
  const u = t % A.CHAIN_T, aim = aimPose();
  const pull = mix(aim, {...aim, Hips: [10, -14, 0], Chest: [8, -16, 0], 'UpperArm_L': [-108, 16.0, 16.3], 'ForeArm_L': [-18, 189.9, 0]}, 1);
  const P = keyed([[0, stance(t).P], [0.22, aim], [0.5, aim], [0.62, pull], [0.95, pull], [1.2, aim], [1.45, aim], [1.7, stance(t).P]], u);
  const len = keyedNum([[0, 0], [0.24, 0], [0.48, A.CHAIN_LEN], [0.95, A.CHAIN_LEN], [1.25, 0], [1.7, 0]], u);
  return {P, root: [0, 0, 0], ground: true, chain: len, taut: u > 0.5 && u < 0.95};
}

// миниганы: 0 — развёрнуты вперёд (как на картинке), 1 — сложены назад вдоль лопаток (через верх)
export function gunFold(P, k){ for (const [s] of SIDES){ const g = P['Gun_' + s] || [0, 0, 0]; P['Gun_' + s] = [g[0] + A.GUN_FOLD * smooth(k), 0, 0]; } }

// точки модели: подошвы (в осях костей стоп), жерло цепи (в осях левого предплечья, Y — вдоль руки к локтю)
export const T = {"SOLE":{"L":[["Foot_L",[-0.0105,-0.1951,-0.08]],["Foot_L",[-0.0024,-0.1954,0.259]],["Foot_L",[-0.0064,-0.1953,0.0895]]],"R":[["Foot_R",[0.0105,-0.1951,-0.08]],["Foot_R",[0.0024,-0.1954,0.259]],["Foot_R",[0.0064,-0.1953,0.0895]]]},"LAUNCH":[-0.0055,-0.288,0.055]};
