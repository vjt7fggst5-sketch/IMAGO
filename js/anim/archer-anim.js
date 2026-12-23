// Лучник: анимации — те же формулы, что archer_anim.py. Градусы (pitch, yaw, roll), порядок XYZ; модель смотрит на +Z, L = +X.
// Крыло: WingRoot — взмах (roll) и вынос (yaw), WingArm — поворот плоскости (pitch), WingFore/WingHand — изгиб (yaw) и складка (roll), Prim1..6 — веер маховых.
export const A = {"SOLE":{"R":[["Foot_R",[-0.00872,-0.30908,0.03496]],["Foot_R",[-0.0501,-0.30908,0.20095]],["Toe_R",[-0.02637,-0.04408,0.10577]]],"L":[["Foot_L",[0.00468,-0.30499,0.01878]],["Foot_L",[0.0501,-0.30499,0.20095]],["Toe_L",[0.02062,-0.03999,0.08271]]]},"REST":{"UpperArm_R":[-0.21847,-0.96352,-0.15458],"UpperArm_L":[0.24,-0.96724,-0.08276],"Thigh_R":[-0.07628,-0.99572,-0.05219],"Thigh_L":[0.07628,-0.99572,-0.05219]},"GRIP":[-0.0296,-0.1106,0.0267],"NOCK":[0.1305,-0.2247,0.05],"HOVER_Y":2.6,"DOWN":0.55,"FLAP_A":38.0,"PERIOD":{"hover":1.15,"fly":0.82,"climb":0.7},"TORSO":{"Hips":[6.0,-22.0,0.0],"Spine":[3.0,-18.0,-4.0],"Chest":[2.0,-16.0,-5.0],"Neck":[2.0,24.0,0.0],"Head":[4.0,30.0,0.0],"Clavicle_L":[0.0,-6.0,4.0],"Clavicle_R":[0.0,8.0,-6.0]},"BOW_ARM":{"UpperArm_L":[30.0,-27.03,107.44],"ForeArm_L":[0.0,0.0,0.0],"Hand_L":[0.0,0.0,0.0]},"NOCK_ARM":{"UpperArm_R":[-17.31,100.0,-84.73],"ForeArm_R":[-71.98,-47.56,0.0],"Hand_R":[0.0,0.0,0.0]},"DRAW_ARM":{"UpperArm_R":[-8.5,83.79,-82.74],"ForeArm_R":[-117.81,-23.9,0.0],"Hand_R":[10.0,0.0,0.0]},"REL_ARM":{"UpperArm_R":[-8.5,91.79,-70.74],"ForeArm_R":[-140.0,-23.9,0.0],"Hand_R":[16.0,0.0,0.0]},"SHOT_T":2.5,"SHOT_NOCK":0.42,"SHOT_FULL":1.02,"SHOT_FIRE":1.32,"VOLLEY_T":3.4,"VOLLEY":[[0.36,0.76,0.82],[0.92,1.28,1.34],[1.44,1.8,1.86]],"DASH_T":1.35,"DOWN_T":6.0,"HIT_T":0.16,"LAND":0.95,"TAKE":2.75,"HW":{"amp":1.0,"bias":4.0,"twist":52.0,"fold":0.0,"sweep":4.0,"spread":0.0,"flutter":0.0},"FW":{"amp":1.15,"bias":2.0,"twist":84.0,"fold":0.0,"sweep":10.0,"spread":0.0,"flutter":0.0},"GW":{"amp":0.1,"bias":22.0,"twist":22.0,"fold":2.0,"sweep":2.0,"spread":9.0,"flutter":0.0},"PW":{"amp":0.3,"bias":-22.0,"twist":96.0,"fold":0.0,"sweep":2.0,"spread":0.0,"flutter":0.0},"DASH_X":2.0};
import {flow} from './flow.js';
export const BONES = ["Hips", "Spine", "Chest", "Neck", "Head", "Clavicle_R", "UpperArm_R", "ForeArm_R", "Hand_R", "Clavicle_L", "UpperArm_L", "ForeArm_L", "Hand_L", "Thigh_R", "Shin_R", "Foot_R", "Toe_R", "Thigh_L", "Shin_L", "Foot_L", "Toe_L", "Index_R", "Fingers_R", "Thumb_R", "Index_L", "Fingers_L", "Thumb_L", "Fingers2_R", "Fingers2_L", "WingRoot_L", "WingArm_L", "WingFore_L", "WingHand_L", "Prim1_L", "Prim2_L", "Prim3_L", "Prim4_L", "Prim5_L", "Prim6_L", "WingRoot_R", "WingArm_R", "WingFore_R", "WingHand_R", "Prim1_R", "Prim2_R", "Prim3_R", "Prim4_R", "Prim5_R", "Prim6_R"];
const TAU = Math.PI * 2;
const SIDES = [['L', 1], ['R', -1]];
const pm = x => ((x % 1) + 1) % 1;
export const smooth = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
const clamp01 = x => Math.min(Math.max(x, 0), 1);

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
const merge = (P, D) => Object.assign({}, P, D);
function mix(Pa, Pb, k){
  const out = {};
  for (const n of new Set([...Object.keys(Pa), ...Object.keys(Pb)])){
    const a = Pa[n] || [0, 0, 0], b = Pb[n] || [0, 0, 0];
    out[n] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }
  return out;
}
function mixv(Pa, Pb, k){ const out = {}; for (const n in Pa) out[n] = Pa[n] + (Pb[n] - Pa[n]) * k; return out; }
const ease = (mode, x) => mode === 'snap' ? 1 - Math.pow(1 - x, 3) : mode === 'lin' ? x : smooth(x);
function keyed(keys, u, mixf = mix){
  if (mixf === mix) return flow(keys.map(([t, P, m]) => [t, P, m === 'snap' ? 'hit' : undefined]), u, 0.8);      // тело — плавно сквозь позы (flow.js); крылья ниже — по своим правилам
  if (u <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++){
    const [t0, Pa] = keys[i], [t1, Pb, mode] = keys[i + 1];
    if (u <= t1) return mixf(Pa, Pb, ease(mode, (u - t0) / (t1 - t0)));
  }
  return keys[keys.length - 1][1];
}

// ---------- взмах: e — высота крыла (1 вверху, −1 внизу), d — рабочий ход вниз, u — подъём
export function flapShape(p){
  p = pm(p);
  if (p < A.DOWN) return [Math.cos(Math.PI * p / A.DOWN), Math.sin(Math.PI * p / A.DOWN), 0];
  const q = (p - A.DOWN) / (1 - A.DOWN);
  return [-Math.cos(Math.PI * q), 0, Math.sin(Math.PI * q)];
}
const FLAP_A = A.FLAP_A;
// крылья по фазе взмаха и параметрам: амплитуда, наклон, поворот плоскости (twist), складка, вынос, веер маховых, дрожь
export function wings(P, p, t, w, lr = [1, 1]){
  const [e, d, u] = flapShape(p), e1 = flapShape(p - 0.07)[0], e2 = flapShape(p - 0.13)[0];
  for (const [side, sg] of SIDES){
    const a = w.amp * (sg > 0 ? lr[0] : lr[1]);
    const fl = w.flutter * Math.sin(t * 47 + (sg > 0 ? 0 : 1.7)) * (0.7 + 0.3 * Math.sin(t * 13));
    const roll = w.bias + FLAP_A * a * e + fl, yaw = w.sweep + a * (8 * u - 6 * d);
    P['WingRoot_' + side] = [0, sg * yaw, sg * roll];
    P['WingArm_' + side] = [w.twist + a * (10 * d - 26 * u) + fl * 0.8, 0, 0];
    const F = w.fold + a * 34 * u;
    P['WingFore_' + side] = [0, sg * 0.30 * FLAP_A * a * (e1 - e), -sg * 0.55 * F];
    P['WingHand_' + side] = [0, sg * 0.35 * FLAP_A * a * (e2 - e1), -sg * 0.75 * F];
    const S = w.spread + a * 7 * u;
    for (let k = 1; k <= 6; k++) P['Prim' + k + '_' + side] = [-a * (4 + 2.5 * k) * u, 0, sg * S * (k - 3.5) / 2.5];
  }
  return P;
}

// ---------- тело: висит на крыльях, тело и конечности отстают от взмаха; ноги свисают носками вниз
export function body(t, p, amp = 1, lean = 0, bank = 0, turn = 0, trail = 0){
  const el = flapShape(p - 0.18)[0], br = Math.sin(TAU * t / 3.3), look = Math.sin(TAU * t / 6.7);
  const hp = 9 + 2 * amp * el + lean;
  const P = {Hips: [hp, turn * 0.5, 1.2 * Math.sin(TAU * t / 4.1) + bank * 0.8],
             Spine: [3 + 1.5 * amp * el + lean * 0.25, turn * 0.25, bank * 0.15],
             Chest: [2 - 2 * amp * el + 0.8 * br, turn * 0.25, 0],
             Neck: [-6 - 1.5 * amp * el - lean * 0.55, 3 * look - turn * 0.4, -bank * 0.45],
             Head: [-7 - lean * 0.45, 6 * Math.sin(TAU * t / 6.7 + 0.5) - turn * 0.5, -bank * 0.35]};
  for (const [side, sg] of SIDES){
    const la = flapShape(p - 0.25)[0];
    P['Clavicle_' + side] = [0, -sg * 2, sg * (3 - 2.5 * amp * la)];
    P['UpperArm_' + side] = [-10 + 4 * amp * la + 22 * trail, sg * 4, sg * (12 + 3 * amp * la)];
    P['ForeArm_' + side] = [-22 - 6 * amp * flapShape(p - 0.32)[0] + 8 * trail, 0, 0];
    P['Hand_' + side] = [12, 0, sg * 4];
    fingers(P, side, sg, 22, 14, 10);
    const ll = flapShape(p - (sg > 0 ? 0.33 : 0.28))[0];
    const th = (sg > 0 ? -16 : -9) + 3.5 * amp * ll + 30 * trail;
    const kn = (sg > 0 ? 30 : 21) + 7 * amp * flapShape(p - 0.38)[0] + 8 * trail;
    const fg = 44 + 6 * amp * flapShape(p - 0.45)[0] + 30 * trail;
    legs(P, hp, side, th, kn, fg, 12, -bank * 0.5);
  }
  return P;
}
export const bob = (p, amp = 1) => -0.075 * amp * Math.cos(TAU * (p - 0.08));

export function hover(t, p){ const P = body(t, p); return [wings(P, p, t, A.HW), A.HW, [0, bob(p), 0]]; }

// летает: наклон вперёд, ноги и руки тянутся назад, крен в повороте; внешнее крыло машет сильнее
export function fly(t, p, bank, turn, speed){
  const P = body(t, p, 1.15, 14 + 6 * speed, bank, turn, 0.6 + 0.4 * speed);
  const w = Object.assign({}, A.FW), k = Math.max(-1, Math.min(1, bank / 25));
  return [wings(P, p, t, w, [1 + 0.18 * k, 1 - 0.18 * k]), w, [0, bob(p, 1.15), 0]];
}

// ---------- лук
function aimPose(kind, t){
  const P = merge(merge(A.TORSO, A.BOW_ARM), {nock: A.NOCK_ARM, draw: A.DRAW_ARM, rel: A.REL_ARM}[kind]);
  for (const k in P) P[k] = P[k].slice();
  fingers(P, 'L', 1, 88, 82, 46);
  if (kind === 'rel') fingers(P, 'R', -1, 8, 6, 8); else fingers(P, 'R', -1, 58, 52, 34);
  if (kind === 'draw'){
    const tr = 0.7 * Math.sin(t * 81) + 0.4 * Math.sin(t * 53);
    P.UpperArm_R = [P.UpperArm_R[0] + tr, P.UpperArm_R[1], P.UpperArm_R[2]];
    P.UpperArm_L = [P.UpperArm_L[0], P.UpperArm_L[1] + tr * 0.5, P.UpperArm_L[2]];
  }
  return P;
}
function aimBody(t, p, kind, amp = 0.16){
  const out = Object.assign(body(t, p, amp, -4), aimPose(kind, t));
  const hp = out.Hips[0];
  for (const [side, sg] of SIDES) legs(out, hp, side, sg > 0 ? -14 : -6, sg > 0 ? 34 : 22, 46, 12);
  return out;
}
export function shot(u, t, p){
  const H = body(t, p);
  const keys = [[0, H, 'smooth'], [A.SHOT_NOCK, aimBody(t, p, 'nock'), 'smooth'], [A.SHOT_FULL, aimBody(t, p, 'draw'), 'smooth'],
                [A.SHOT_FIRE, aimBody(t, p, 'draw'), 'smooth'], [A.SHOT_FIRE + 0.05, aimBody(t, p, 'rel'), 'snap'],
                [1.62, aimBody(t, p, 'rel', 0.6), 'smooth'], [A.SHOT_T, H, 'smooth']];
  const wk = [[0, A.HW, 'smooth'], [0.45, A.GW, 'smooth'], [A.SHOT_FIRE, A.GW, 'smooth'], [A.SHOT_FIRE + 0.12, A.PW, 'snap'],
              [1.78, A.HW, 'smooth'], [A.SHOT_T, A.HW, 'smooth']];
  const w = keyed(wk, u, mixv);
  return [wings(keyed(keys, u), p, t, w), w, [0, bob(p, w.amp), 0]];
}
export function volley(u, t, p){
  const H = body(t, p);
  const keys = [[0, H, 'smooth']], wk = [[0, A.HW, 'smooth'], [0.36, A.GW, 'smooth']];
  A.VOLLEY.forEach(([a, b, f], i) => {
    keys.push([a, aimBody(t, p, 'nock'), 'smooth'], [b, aimBody(t, p, 'draw'), 'smooth'], [f, aimBody(t, p, 'draw'), 'smooth'],
              [f + 0.04, aimBody(t, p, 'rel'), 'snap']);
    if (i < 2) wk.push([f, A.GW, 'smooth'], [f + 0.08, merge(A.GW, {bias: 16}), 'snap'], [f + 0.22, A.GW, 'smooth']);
  });
  keys.push([2.2, aimBody(t, p, 'rel', 0.6), 'smooth'], [A.VOLLEY_T, H, 'smooth']);
  const f = A.VOLLEY[2][2];
  wk.push([f, A.GW, 'smooth'], [f + 0.12, A.PW, 'snap'], [2.35, A.HW, 'smooth'], [A.VOLLEY_T, A.HW, 'smooth']);
  const w = keyed(wk, u, mixv);
  return [wings(keyed(keys, u), p, t, w), w, [0, bob(p, w.amp), 0]];
}
export function dash(u, t, p, s){
  const H = body(t, p), tuck = body(t, p, 0.1, -6);
  for (const [side, sg] of SIDES){
    legs(tuck, tuck.Hips[0], side, -40, 70, 30, 10);
    tuck['UpperArm_' + side] = [-30, sg * 6, sg * 18]; tuck['ForeArm_' + side] = [-60, 0, 0];
  }
  tuck.Hips = [tuck.Hips[0], tuck.Hips[1], s * 10];
  const thr = body(t, p, 0.1, 6, -s * 30, 0, 0.4);
  for (const [side, sg] of SIDES){
    legs(thr, thr.Hips[0], side, -4 + 10 * sg * s, 24, 50, 10, s * 14);
    thr['UpperArm_' + side] = [-6, sg * 4, sg * 26 + s * 18];
  }
  const keys = [[0, H, 'smooth'], [0.22, tuck, 'smooth'], [0.42, thr, 'snap'], [0.8, body(t, p, 1, 0, -s * 10), 'smooth'], [A.DASH_T, H, 'smooth']];
  const wk = [[0, A.HW, 'smooth'], [0.22, {amp: 0.05, bias: 58, twist: 72, fold: 18, sweep: -6, spread: 4, flutter: 0}, 'smooth'],
              [0.42, merge(A.PW, {amp: 0.05, bias: -38}), 'snap'], [0.66, merge(A.HW, {amp: 0.6, bias: -8}), 'smooth'], [A.DASH_T, A.HW, 'smooth']];
  const w = keyed(wk, u, mixv);
  const k = smooth((u - 0.24) / 0.5), lift = 0.35 * Math.sin(Math.PI * clamp01((u - 0.24) / 0.6));
  return [wings(keyed(keys, u), p, t, w), w, [s * A.DASH_X * k, bob(p, w.amp) + lift, 0]];
}
export function down(u, t, p){
  const H = body(t, p), hitP = body(t, p, 0, -24);
  for (const [side, sg] of SIDES){ hitP['UpperArm_' + side] = [-30, sg * 10, sg * 42]; hitP['ForeArm_' + side] = [-20, 0, 0]; }
  hitP.Head = [-26, 0, 6];
  const fall = body(t, p, 0, -30);
  for (const [side, sg] of SIDES){
    fall['UpperArm_' + side] = [-50 + 10 * Math.sin(t * 9 + sg), sg * 10, sg * (60 + 8 * Math.sin(t * 7))];
    fall['ForeArm_' + side] = [-45, 0, 0];
    legs(fall, fall.Hips[0], side, -40 + 6 * sg, 72, 24, 10);
  }
  const land = {Hips: [30, 0, 0], Spine: [14, 0, 0], Chest: [10, 0, 0], Neck: [-22, 0, 0], Head: [-24, 0, 0],
                Clavicle_L: [0, 0, 8], Clavicle_R: [0, 0, -4], UpperArm_L: [14, 0, 48], ForeArm_L: [-30, 0, 0], Hand_L: [0, 0, 0],
                UpperArm_R: [-58, 0, -12], ForeArm_R: [-8, 0, 0], Hand_R: [-50, 0, 0]};
  fingers(land, 'L', 1, 30, 24, 14); fingers(land, 'R', -1, 10, 6, 10);
  legs(land, 30, 'R', -84, 122, 0, -14); legs(land, 30, 'L', -96, 132, 0, -18);
  const rest = merge(land, {Hips: [26, 0, 0], Chest: [6 + 2 * Math.sin(t * 4.2), 0, 0], Neck: [-18, 0, 0]});
  legs(rest, 26, 'R', -84, 122, 0, -14); legs(rest, 26, 'L', -96, 132, 0, -18);
  const prep = merge(land, {Hips: [36, 0, 0], Spine: [18, 0, 0]});
  legs(prep, 36, 'R', -92, 132, 0, -16); legs(prep, 36, 'L', -100, 138, 0, -20);
  const jump = body(t, p, 0.2, 10, 0, 0, 0.7);
  for (const [side] of SIDES) legs(jump, jump.Hips[0], side, 10, 10, 60, 14);
  const keys = [[0, H, 'smooth'], [A.HIT_T, hitP, 'snap'], [0.5, fall, 'smooth'], [A.LAND, fall, 'smooth'], [A.LAND + 0.16, land, 'snap'],
                [A.LAND + 0.5, land, 'smooth'], [A.TAKE - 0.6, rest, 'smooth'], [A.TAKE, prep, 'smooth'], [A.TAKE + 0.3, jump, 'smooth'],
                [A.TAKE + 1.4, body(t, p, 1.3), 'smooth'], [A.DOWN_T, H, 'smooth']];
  const limp = {amp: 0, bias: 50, twist: 30, fold: 30, sweep: 12, spread: 10, flutter: 9};
  const brace = {amp: 0, bias: -26, twist: 18, fold: 0, sweep: -10, spread: 12, flutter: 0};
  const calm = {amp: 0, bias: 14, twist: 58, fold: 26, sweep: 14, spread: 0, flutter: 0};
  const high = {amp: 0, bias: 62, twist: 82, fold: 8, sweep: -4, spread: 4, flutter: 0};
  const climb = merge(A.HW, {amp: 1.3, bias: 4});
  const wk = [[0, A.HW, 'smooth'], [A.HIT_T, merge(A.HW, {amp: 0, bias: 42, flutter: 6}), 'snap'], [0.45, limp, 'smooth'],
              [A.LAND - 0.05, limp, 'smooth'], [A.LAND + 0.1, brace, 'snap'], [A.LAND + 0.7, brace, 'smooth'], [A.TAKE - 0.6, calm, 'smooth'],
              [A.TAKE, high, 'smooth'], [A.TAKE + 0.22, merge(A.PW, {amp: 0.1, bias: -36}), 'snap'], [A.TAKE + 0.55, climb, 'smooth'],
              [A.TAKE + 1.9, climb, 'smooth'], [A.DOWN_T, A.HW, 'smooth']];
  const w = keyed(wk, u, mixv);
  let air, fallk;
  if (u < A.HIT_T){ air = 1; fallk = 0; }
  else if (u < A.LAND){ air = 1; fallk = Math.pow((u - A.HIT_T) / (A.LAND - A.HIT_T), 2); }
  else if (u < A.TAKE + 0.15){ air = 0; fallk = 1; }
  else { air = smooth((u - A.TAKE - 0.15) / 1.5); fallk = 1; }
  return [wings(keyed(keys, u), p, t, w), w, [air, fallk, bob(p, w.amp)]];
}
