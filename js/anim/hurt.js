// Раненые: без руки, без ноги, без крыла. Удар одной рукой, ползком, на колене, падение, вздрогнул от потери — для Агнца, Послушника, Мага и Лучника.
// Углы как в moves.js: градусы (наклон, поворот, крен), модель смотрит на +Z, лево +X. Все позы — для потери ПРАВОЙ стороны или удара ПРАВОЙ рукой; левая — зеркало (mirrorPose).
import {curve} from './pawn-anim.js';
import {flow, local, localBy} from './flow.js';
import {pose, sym, body, AG, PN, mirrorPose, mix, smooth} from './moves.js';
import * as MA from './mage-anim.js';
import * as LA from './archer-anim.js';
import * as AA from './agnec-anim.js';
const TAU = Math.PI * 2, SIDES = [['L', 1], ['R', -1]], pm = x => ((x % 1) + 1) % 1;

// рука и нога в осях мира: наклон (0 — вниз, −90 — вперёд, −180 — вверх), поворот, крен наружу
const arm = (P, s, w, el, ha = [0, 0, 0], cl = [0, 0, 0]) => { P['Clavicle_' + s] = cl; P['UpperArm_' + s] = local([P.Hips, P.Spine, P.Chest, cl], w); P['ForeArm_' + s] = [el, 0, 0]; P['Hand_' + s] = ha; return P; };
const leg = (P, s, th, kn, ro, ft = 40, yaw = 0) => { P['Thigh_' + s] = local([P.Hips], [th, yaw, ro]); P['Shin_' + s] = [kn, 0, 0]; P['Foot_' + s] = [ft, 0, 0]; P['Toe_' + s] = [0, 0, 0]; return P; };

// соседние ключи — ближайшими равными углами: иначе рука между «сверху» и «сзади» крутнулась бы через весь круг
function near(K){ for (let i = 1; i < K.length; i++){ const A = K[i - 1][1], B = {...K[i][1]}; for (const n in B){ const a = A[n] || [0, 0, 0], v = B[n]; let best = null, bd = 1e9; for (const c of [v, [v[0] + 180, 180 - v[1], v[2] + 180]]){ const q = c.map((x, j) => x + 360 * Math.round((a[j] - x) / 360)), d = Math.abs(q[0] - a[0]) + Math.abs(q[1] - a[1]) + Math.abs(q[2] - a[2]); if (d < bd - 1e-6){ bd = d; best = q; } } B[n] = best; } K[i] = [K[i][0], B, K[i][2]]; } return K; }

// ======================= ползёт
export const CRAWL_T = 1.5, CRAWL_V = {two: 1.75, one: 1.05, none: 0.42};
// плечо: занёс вперёд — положил предплечье на пол — тянет, локоть уходит назад. Нога подтягивается вбок, по-лягушачьи, и толкает
const UP = [[0, 36], [0.12, 2], [0.24, -60], [0.33, -100], [0.42, -74], [0.6, -36], [0.8, 6], [0.93, 34]], EL = [[0, -120], [0.12, -112], [0.24, -72], [0.33, -20], [0.42, -8], [0.6, -46], [0.8, -92], [0.93, -118]], RO = [[0, 34], [0.12, 50], [0.24, 46], [0.33, 26], [0.42, 16], [0.6, 24], [0.8, 34], [0.93, 34]], HA = [[0, 20], [0.2, 26], [0.33, -10], [0.42, -16], [0.6, -8], [0.85, 6]];
const KN = [[0, 6], [0.2, 48], [0.38, 108], [0.5, 100], [0.7, 44], [0.88, 8]], RL = [[0, 5], [0.2, 30], [0.38, 74], [0.5, 66], [0.7, 26], [0.88, 7]], TW = [[0, 66], [0.2, 82], [0.38, 86], [0.5, 86], [0.7, 82], [0.88, 68]];
const frog = (P, s, g, a, tw, kn, ft, th = 87) => { P['Thigh_' + s] = localBy([P.Hips], [[th, 0, g * a], [0, g * tw, 0]]); P['Shin_' + s] = [kn, 0, 0]; P['Foot_' + s] = [ft, 0, 0]; P['Toe_' + s] = [0, 0, 0]; return P; };
/** arms: 'two' — перебирает руками, 'one' — тянет себя одной правой, 'none' — извивается. p — доля шага. */
export function crawl(p, arms = 'two'){
  const w = (x, n = 1) => Math.cos(TAU * n * (p - x)), P = {};
  if (arms === 'none'){
    const a = w(0.1), b = w(0.32), c = w(0.55); Object.assign(P, {Hips: [80 + 9 * a, 0, 6 * b], Spine: [-4 - 12 * b, 5 * c, -9 * c], Chest: [-10 - 12 * c, -6 * a, -8 * a], Neck: [-26 + 8 * c, 0, 7 * c], Head: [-30 + 6 * a, 0, 6 * a]}); for (const [s, g] of SIDES) arm(P, s, [18 + 12 * a, 0, g * (26 + 8 * b)], -30, [10, 0, 0]);
  } else {
    const one = arms === 'one', k = one ? 1.25 : 1; Object.assign(P, {Hips: [77 + 2 * w(0.2, one ? 1 : 2), -5 * w(0.62) * k, 8 * w(0.42) * k], Spine: [-7 - (one ? 5 * w(0.38) : 2 * w(0.1, 2)), 6 * w(0.40) * k, -9 * w(0.40) * k], Chest: [-15 - (one ? 7 * w(0.36) : 3 * w(0.12, 2)), 8 * w(0.38) * k, -11 * w(0.38) * k], Neck: [-27 + 3 * w(0.3, 2), 0, 9 * w(0.38) * k], Head: [-31 + 3 * w(0.36, 2), 4 * w(0.5), 7 * w(0.40) * k]});
    for (const [s, g] of SIDES){ const q = pm(p + (g > 0 && !one ? 0.5 : 0)); if (one && g > 0){ arm(P, s, [6 + 14 * w(0.5), 0, 40 + 10 * w(0.6)], -40, [12, 0, 0]); continue; } arm(P, s, [curve(UP, q), 0, g * curve(RO, q)], curve(EL, q), [curve(HA, q), 0, 0], [0, -g * 10 * Math.cos(TAU * (q - 0.36)), g * (6 + 8 * Math.cos(TAU * (q - 0.2)))]); }
  }
  for (const [s, g] of SIDES){ const q = pm(p + (g > 0 ? 0 : 0.5) + 0.12), kk = arms === 'none' ? 0.8 : 1; frog(P, s, g, curve(RL, q) * kk, curve(TW, q), curve(KN, q) * kk, 46 - 40 * Math.max(0, Math.cos(TAU * (q - 0.5)))); }
  return P;
}
/** Путь за время t: тянет рывками. */
export function crawlRoot(t, T, V, one = false){ const n = one ? 1 : 2, A = one ? 0.92 : 0.5, f = -TAU * (one ? 0.47 : 0.37 * 2 - 0.0); return V * (t + A * T / (TAU * n) * (Math.cos(f) - Math.cos(TAU * n * t / T + f))); }

// ======================= упал: ноги больше нет — подломился на её сторону, полетел вперёд, принял удар руками
const armsW = (t, l, le, r, re) => { const P = {...t}; arm(P, 'L', l, le); arm(P, 'R', r, re); const o = {}; for (const s of ['L', 'R']) o[s] = [P['Clavicle_' + s], P['UpperArm_' + s], P['ForeArm_' + s], P['Hand_' + s]]; return o; };
export const FALL_T = 1.15, FALL_HIT = 0.56, LIE = crawl(0.40);
const FALL = near([[0, AG],
  [0.12, pose({Hips: [14, 8, 14], Spine: [2, 4, -10], Chest: [-4, 4, -12], Neck: [0, -8, 4], Head: [14, -16, 2]}, {L: [[0, -6, 16], [-54, -10, 74], [-30, 0, 0], [16, 0, 0]], R: [[0, 8, -16], [-34, 8, -66], [-24, 0, 0], [20, 0, 0]]}, {L: [-20, 42, 6, 0, 12], R: [-34, 58, 30, 0, -10]})],
  [0.32, pose({Hips: [40, 10, 20], Spine: [8, 4, -12], Chest: [2, 2, -10], Neck: [-26, -8, 0], Head: [-20, -10, 0]}, {L: [[0, -8, 14], [-104, -8, 52], [-34, 0, 0], [22, 0, 0]], R: [[0, 6, -14], [-112, 6, -34], [-22, 0, 0], [30, 0, 0]]}, {L: [-6, 66, 44, -20, 16], R: [16, 60, 80, 0, -12]})],
  [FALL_HIT, pose({Hips: [76, 4, 8], Spine: [2, 0, -6], Chest: [-6, 0, -4], Neck: [-28, 0, 0], Head: [-26, 0, 0]}, armsW({Hips: [76, 4, 8], Spine: [2, 0, -6], Chest: [-6, 0, -4]}, [-52, 0, 30], -36, [-54, 0, -26], -34), {L: [62, 50, 130, -20, 14], R: [70, 34, 130, 0, -12]}), 'hit'],
  [0.70, pose({Hips: [83, 0, 2], Spine: [6, 0, -2], Chest: [2, 0, 0], Neck: [-14, 6, 0], Head: [-4, 12, 0]}, armsW({Hips: [83, 0, 2], Spine: [6, 0, -2], Chest: [2, 0, 0]}, [-14, 0, 62], -86, [-16, 0, -58], -88), {L: [80, 22, 132, -20, 12], R: [82, 14, 132, 0, -10]})],
  [FALL_T, LIE]]);
export function fall(u, from = null){ if (!from) return flow(FALL, u); return flow(from, u); }
export const fallKeys = A0 => near(FALL.map((k, i) => i ? k : [0, A0]));

// ======================= лёжа: поднялся на одной руке, занёс другую — и в пол
export const CSLAM_T = 1.5, CSLAM_HIT = 0.84;
const lieT = (h, s, c, tw, bend) => ({Hips: [h, tw * 0.2, bend * 0.4], Spine: [s, tw * 0.4, bend * 0.5], Chest: [c, tw * 0.4, bend * 0.6]});
const L1 = (t, n, hd, R, Lf, fl) => { const P = {...t, Neck: n, Head: hd}; arm(P, 'R', R[0], R[1], R[2], R[3]); arm(P, 'L', Lf[0], Lf[1], Lf[2], Lf[3]); frog(P, 'L', 1, ...fl[0]); frog(P, 'R', -1, ...fl[1]); return P; };
const F0 = [[40, 84, 70, 10], [14, 80, 12, 44]], F1 = [[58, 86, 92, 6, 84], [18, 80, 16, 44]], F2 = [[16, 80, 20, 44], [10, 80, 8, 46]];      // нога: отведена, вывернута, колено, стопа
const CSL = near([[0, LIE],
  [0.26, L1(lieT(66, -12, -20, -14, 6), [-22, 0, 0], [-24, 0, 0], [[10, 0, -46], -112, [10, 0, 0], [0, 12, -8]], [[-26, 0, 20], -44, [-20, 0, 0], [0, -4, 8]], F0)],
  [0.56, L1(lieT(54, -20, -28, -40, 10), [-14, 14, 0], [-18, 20, 0], [[-184, 0, -26], -70, [26, 0, 0], [0, 10, -26]], [[-20, 0, 20], -26, [-40, 0, 0], [0, -8, 10]], F1)],
  [0.70, L1(lieT(51, -22, -31, -46, 11), [-12, 16, 0], [-16, 22, 0], [[-196, 0, -28], -84, [34, 0, 0], [0, 12, -28]], [[-18, 0, 20], -24, [-42, 0, 0], [0, -8, 10]], F1), 'stay'],
  [CSLAM_HIT, L1(lieT(77, 2, 0, 24, -8), [-30, -6, 0], [-28, -8, 0], [[-78, 0, -4], -6, [-10, 0, 0], [0, -16, 0]], [[14, 0, 52], -100, [0, 0, 0], [0, 8, 8]], F2), 'hit'],
  [1.02, L1(lieT(78, 0, -4, 20, -6), [-34, -4, 0], [-32, -6, 0], [[-74, 0, -6], -12, [-12, 0, 0], [0, -12, 0]], [[12, 0, 50], -100, [0, 0, 0], [0, 6, 8]], F2)],
  [CSLAM_T, LIE]]);
export function crawlSlam(u){ return flow(CSL, u); }

// лёжа: выломал кусок асфальта, приподнялся и метнул
export const CTHROW_T = 1.85, CTHROW_GRAB = 0.46, CTHROW_HIT = 1.14;
const CTH = near([[0, LIE],
  [0.24, L1(lieT(74, -6, -10, 10, -4), [-26, 4, 0], [-22, 6, 0], [[-40, 0, -24], -50, [-20, 0, 0], [0, -8, 0]], [[-14, 0, 30], -70, [-10, 0, 0], [0, -4, 8]], F2)],
  [CTHROW_GRAB, L1(lieT(79, 0, -4, 16, -6), [-20, 8, 0], [-14, 12, 0], [[-62, 0, -12], -22, [-36, 0, 0], [0, -14, 2]], [[-6, 0, 38], -84, [0, 0, 0], [0, -4, 8]], F2), 'stay'],
  [0.76, L1(lieT(60, -16, -24, -26, 8), [-20, 10, 0], [-22, 14, 0], [[-30, 0, -70], -104, [-10, 0, 0], [0, 14, -12]], [[-22, 0, 20], -34, [-30, 0, 0], [0, -6, 10]], F1)],
  [0.98, L1(lieT(53, -20, -29, -48, 11), [-14, 20, 0], [-18, 26, 0], [[-150, 0, -56], -108, [30, 0, 0], [0, 18, -24]], [[-18, 0, 18], -22, [-42, 0, 0], [0, -8, 10]], F1)],
  [1.07, L1(lieT(60, -12, -18, -8, 2), [-22, 4, 0], [-22, 6, 0], [[-152, 0, -44], -88, [36, 0, 0], [0, 6, -22]], [[-14, 0, 26], -44, [-30, 0, 0], [0, -4, 10]], F1)],
  [CTHROW_HIT, L1(lieT(68, -4, -8, 34, -10), [-28, -10, 0], [-26, -14, 0], [[-106, 0, -12], -8, [6, 0, 0], [0, -20, -10]], [[4, 0, 46], -92, [0, 0, 0], [0, 10, 8]], F0)],
  [1.28, L1(lieT(77, 2, 0, 44, -12), [-32, -14, 0], [-28, -18, 0], [[-58, 0, 12], -20, [-10, 0, 0], [0, -20, 0]], [[14, 0, 52], -100, [0, 0, 0], [0, 12, 8]], F2)],
  [CTHROW_T, LIE]]);
export function crawlThrow(u){ return flow(CTH, u); }

// ======================= Агнец без левой руки: бьёт об пол одной правой, всем корпусом
export const ONE_T = 1.6, ONE_HIT = 0.82;
const ONE = near([[0, AG],
  [0.24, pose(body(24, 12, 8, -24, 6), {L: [[0, -8, 10], [-34, -8, 40], [-60, 0, 0], [0, 0, 0]], R: [[0, 14, -8], [34, -4, -34], [-52, 0, 0], [-12, 0, 0]]}, {L: [-48, 80, 4, 0, 7], R: [-18, 70, 14, -8, -7]})],
  [0.50, pose(body(-8, -10, -12, -40, 10), {L: [[0, -12, 14], [-78, -12, 36], [-30, 0, 0], [0, 0, 0]], R: [[0, 10, -26], [-172, -14, -34], [-78, 0, 0], [26, 0, 0]]}, {L: [-36, 28, -10, 6, 7], R: [8, 16, 36, -28, -6]})],
  [0.68, pose(body(-13, -14, -17, -50, 12), {L: [[0, -14, 16], [-88, -14, 34], [-24, 0, 0], [0, 0, 0]], R: [[0, 14, -30], [-190, -16, -34], [-96, 0, 0], [38, 0, 0]]}, {L: [-42, 30, -16, 8, 7], R: [10, 12, 44, -34, -6]}), 'stay'],
  [0.755, pose(body(10, 2, -2, -8, -2), {L: [[0, 0, 12], [-40, -10, 44], [-50, 0, 0], [0, 0, 0]], R: [[0, 0, -20], [-160, -8, -22], [-52, 0, 0], [30, 0, 0]]}, {L: [-58, 54, -4, 2, 7], R: [6, 48, 38, -28, -6]})],
  [ONE_HIT, pose(body(50, 26, 18, 30, -12), {L: [[0, 14, 8], [34, -10, 46], [-70, 0, 0], [-10, 0, 0]], R: [[0, -20, 2], [-90, 6, -4], [-4, 0, 0], [-16, 0, 0]]}, {L: [-78, 108, 2, 0, 10], R: [-6, 108, 62, -42, -8]}), 'hit'],
  [0.94, pose(body(45, 23, 15, 26, -10), {L: [[0, 10, 8], [26, -10, 42], [-64, 0, 0], [-10, 0, 0]], R: [[0, -16, 2], [-84, 6, -2], [-14, 0, 0], [-10, 0, 0]]}, {L: [-72, 100, 2, 0, 9], R: [-5, 102, 60, -40, -8]})],
  [1.16, pose({...body(47, 24, 16, 22, -8), Neck: [-46, -14, 0], Head: [-38, -16, 0]}, {L: [[0, 8, 8], [14, -10, 38], [-60, 0, 0], [-6, 0, 0]], R: [[0, -14, 2], [-82, 6, -2], [-10, 0, 0], [-14, 0, 0]]}, {L: [-74, 103, 2, 0, 9], R: [-6, 104, 60, -40, -8]})],
  [1.38, pose(body(26, 13, 9, 4, 2), {L: [[0, 0, 6], [-10, -6, 26], [-40, 0, 0], [0, 0, 0]], R: [[0, 4, -4], [-30, 4, -14], [-34, 0, 0], [6, 0, 0]]}, {L: [-46, 68, 2, 0, 6], R: [-12, 62, 24, -16, -5]})],
  [ONE_T, AG]]);
export function oneSlam(u){ return flow(ONE, u); }

// ======================= вздрогнул: правую руку оторвало — плечо рвануло назад, согнулся, уцелевшая рука зажимает культю, голова смотрит туда. Поверх любой позы (маска от спины)
export const TEAR_T = 1.0;
const TR = k => near([[0, {Spine: [6, 0, 0], Chest: [4, 0, 0], Neck: [-5, 0, 0], Head: [-5, 0, 0], Clavicle_L: [0, -3, 4], UpperArm_L: [-6, 3, 11], ForeArm_L: [-24, 0, 0], Hand_L: [4, 0, 4], Clavicle_R: [0, 3, -4], UpperArm_R: [-6, -3, -11], ForeArm_R: [-24, 0, 0], Hand_R: [4, 0, -4]}],
  [0.08, {Spine: [-10 * k, -20 * k, 6], Chest: [-16 * k, -26 * k, 8], Neck: [10, 14, 0], Head: [16, 10, -8], Clavicle_L: [0, -14, 14], UpperArm_L: [-64, -10, 58], ForeArm_L: [-34, 0, 0], Hand_L: [26, 0, 0], Clavicle_R: [0, 20, -16], UpperArm_R: [40, 0, -60], ForeArm_R: [-20, 0, 0], Hand_R: [0, 0, 0]}],
  [0.24, {Spine: [16 * k, -12 * k, -6], Chest: [18 * k, -14 * k, -8], Neck: [6, -14, 0], Head: [16, -30, 0], Clavicle_L: [0, -16, 6], UpperArm_L: [-62, -46, -14], ForeArm_L: [-104, 0, 0], Hand_L: [-10, 0, 0], Clavicle_R: [0, -4, -12], UpperArm_R: [-26, 6, -30], ForeArm_R: [-40, 0, 0], Hand_R: [0, 0, 0]}],
  [0.52, {Spine: [18 * k, -8 * k, -5], Chest: [20 * k, -10 * k, -6], Neck: [2, -12, 0], Head: [12, -26, 0], Clavicle_L: [0, -15, 6], UpperArm_L: [-58, -46, -14], ForeArm_L: [-108, 0, 0], Hand_L: [-10, 0, 0], Clavicle_R: [0, -2, -10], UpperArm_R: [-20, 6, -26], ForeArm_R: [-40, 0, 0], Hand_R: [0, 0, 0]}],
  [0.74, {Spine: [-8 * k, 0, 0], Chest: [-14 * k, 2, 0], Neck: [-12, 0, 0], Head: [-20, 0, 4], Clavicle_L: [0, 6, 10], UpperArm_L: [-10, 10, 44], ForeArm_L: [-50, 0, 0], Hand_L: [20, 0, 0], Clavicle_R: [0, -6, -12], UpperArm_R: [6, 0, -48], ForeArm_R: [-30, 0, 0], Hand_R: [0, 0, 0]}],
  [TEAR_T, {Spine: [6, 0, 0], Chest: [4, 0, 0], Neck: [-5, 0, 0], Head: [-5, 0, 0], Clavicle_L: [0, -3, 4], UpperArm_L: [-6, 3, 11], ForeArm_L: [-24, 0, 0], Hand_L: [4, 0, 4], Clavicle_R: [0, 3, -4], UpperArm_R: [-6, -3, -11], ForeArm_R: [-24, 0, 0], Hand_R: [4, 0, -4]}]]);
const T1 = TR(1), T2 = TR(0.6); export function tear(u, soft = false){ return flow(soft ? T2 : T1, u); }

// ======================= Маг на коленях: уцелевшая нога подвёрнута под ним, культя упёрта в пол
export const KFALL_T = 1.2, KFALL_HIT = 0.50;
export function kneel(t){
  const [S] = MA.stance(t), P = {...S}, br = Math.sin(TAU * t / 4.6), l = Math.sin(TAU * t / 5.6); P.Hips = [8 + br, 0, 2.5 * l]; P.Spine = [16 + br, 0, -1.6 * l]; P.Chest = [15 + 1.6 * br, 0, -1.2 * l]; P.Neck = [-10, 2 * l, 0]; P.Head = [-18, 5 * l, 0];
  P.Thigh_L = local([P.Hips], [-84, 0, 12]); P.Shin_L = [160, 0, 0]; P.Foot_L = [18, 0, 0]; P.Toe_L = [0, 0, 0]; P.Thigh_R = local([P.Hips], [-66, 0, -18]); P.Shin_R = [142, 0, 0]; P.Foot_R = [30, 0, 0]; P.Toe_R = [0, 0, 0];
  for (const [s, g] of SIDES){ P['UpperArm_' + s] = [-30 + 2 * br, g * 6, g * 22]; P['ForeArm_' + s] = [-72 - 2 * br, g * 20, 0]; } return P;
}
let KF = null; export function kneelFall(u){
  if (!KF){ const [B] = MA.stance(0), K0 = kneel(0), m = (o) => ({...B, ...o});
    const a = m({Hips: [18, 8, 12], Spine: [10, 4, -8], Chest: [6, 4, -10], Neck: [-2, -6, 0], Head: [2, -10, 0], Clavicle_L: [0, -6, 14], UpperArm_L: [-50, -8, 60], ForeArm_L: [-30, 0, 0], Clavicle_R: [0, 8, -14], UpperArm_R: [-36, 8, -56], ForeArm_R: [-26, 0, 0], Thigh_L: local([[18, 8, 12]], [-34, 0, 10]), Shin_L: [74, 0, 0], Foot_L: [-34, 0, 0], Thigh_R: local([[18, 8, 12]], [-30, 0, -10]), Shin_R: [76, 0, 0], Foot_R: [10, 0, 0]});
    const b = m({Hips: [30, 2, 4], Spine: [26, 0, -3], Chest: [22, 0, -3], Neck: [-4, 0, 0], Head: [6, 0, 0], Clavicle_L: [0, 0, 4], UpperArm_L: [-66, -4, 26], ForeArm_L: [-30, 0, 0], Hand_L: [-30, 0, 0], Clavicle_R: [0, 0, -4], UpperArm_R: [-64, 4, -26], ForeArm_R: [-30, 0, 0], Hand_R: [-30, 0, 0], Thigh_L: local([[30, 2, 4]], [-80, 0, 14]), Shin_L: [158, 0, 0], Foot_L: [16, 0, 0], Thigh_R: local([[30, 2, 4]], [-64, 0, -18]), Shin_R: [140, 0, 0], Foot_R: [28, 0, 0]});
    const c = {...b, Hips: [34, 0, 2], Spine: [30, 0, 0], Chest: [25, 0, 0], Head: [12, 0, 0]}; for (const k of ['Thigh_L', 'Thigh_R']) c[k] = local([c.Hips], k === 'Thigh_L' ? [-80, 0, 14] : [-64, 0, -18]); KF = near([[0, B], [0.20, a], [KFALL_HIT, b, 'hit'], [0.66, c], [0.86, c, 'stay'], [KFALL_T, K0]]); }
  return flow(KF, u);
}

// ======================= пуля в голову не убила: голова рвётся назад, ноги подламываются, правое колено бьёт в пол; одна рука держит голову, другая висит на колене, потом встаёт. B — с какой стойки и в какую
export const KNEE_T = 1.75, KNEE_HIT = 0.32;
export const kneeKeys = (B, k = 1) => {
  const m = (torso, L, R, lt, lk, rt, rk, lf, rf) => { const P = {...B, ...torso}; arm(P, 'L', ...L); arm(P, 'R', ...R); leg(P, 'L', lt[0], lk, lt[1], lf); leg(P, 'R', rt[0], rk, rt[1], rf); return P; };
  const snap = m({Hips: [-7, 5, -3], Spine: [-13 * k, 4, 3], Chest: [-17 * k, 5, 4], Neck: [-22, 4, 4], Head: [-36, 10, 10]}, [[-34, 0, 46], -34, [16, 0, 0], [0, -4, 10]], [[-22, 0, -52], -30, [16, 0, 0], [0, 6, -12]], [-16, 7], 20, [8, -7], 24, -6, 4);
  const drop = m({Hips: [3, 2, 0], Spine: [2, 0, 2], Chest: [-2, 0, 2], Neck: [-14, 2, 2], Head: [-22, 6, 6]}, [[-26, 0, 38], -44, [10, 0, 0], [0, -4, 8]], [[-34, 0, -38], -70, [10, 0, 0], [0, 6, -8]], [-56, 8], 66, [-14, -8], 72, -8, 24);
  const hit = m({Hips: [17, 4, 3], Spine: [22 * k, 0, -2], Chest: [22 * k, -4, -2], Neck: [10, -4, 0], Head: [24, -8, 0]}, [[-4, 0, 22], -30, [0, 0, 0], [0, -4, 0]], [[-48, 36, 4], -104, [-8, 0, 0], [0, 10, 4]], [-88, 10], 90, [2, -8], 92, -2, 44);
  const hold = m({Hips: [13, 5, 3], Spine: [20 * k, 2, -2], Chest: [21 * k, -2, -2], Neck: [12, -6, 0], Head: [22, -12, -4]}, [[-14, -4, 14], -38, [18, 0, 0], [0, -4, -2]], [[-62, 52, 14], -112, [-24, 0, 0], [0, 14, 6]], [-88, 11], 90, [2, -8], 92, -2, 44);
  const hold2 = {...hold, Head: [15, 6, -3], Neck: [8, 0, 0], Spine: [18 * k, 0, -1]};
  const up = m({Hips: [24, 4, 2], Spine: [16 * k, 0, 0], Chest: [12 * k, 0, 0], Neck: [-12, 0, 0], Head: [-18, 0, 0]}, [[-16, 0, 20], -46, [4, 0, 0], [0, -2, 2]], [[-24, 0, -22], -58, [4, 0, 0], [0, 4, -2]], [-62, 9], 74, [-8, -8], 58, -10, 14);
  return near([[0, B], [0.07, snap], [0.19, drop], [KNEE_HIT, hit, 'hit'], [0.52, hold], [0.92, hold2, 'stay'], [1.22, hold, 'stay'], [1.46, up], [KNEE_T, B]]); };
export function knee(K, u){ return flow(K, u); }

// ======================= Лучник без крыла
const wingRest = (P, t, k = 0) => LA.wings(P, 0.5, t, {amp: 0, bias: -36 + 3 * Math.sin(TAU * t / 4.2) + 8 * k, twist: 50, fold: 58, sweep: 30, spread: -4, flutter: 1.2 + 5 * k}), hands = P => { for (const [s, g] of SIDES){ P['Fingers_' + s] = [0, 0, -g * 22]; P['Fingers2_' + s] = [0, 0, -g * 30]; P['Index_' + s] = [0, 0, -g * 14]; P['Thumb_' + s] = [0, -g * 3, -g * 10]; } return P; };
export function groundIdle(t){ const [P, sx] = AA.idlePose(t); return [wingRest(hands(P), t), sx]; }
export function groundWalk(t){ const [P, sx] = AA.walkPose(t); return [wingRest(hands(P), t, 0.4), sx]; }
// падает штопором: одно крыло ещё бьётся
export const SPIN_T = 0.8;
export function spin(t){ const w = TAU * t / SPIN_T, a = Math.sin(w), b = Math.cos(w), P = hands({Hips: [-34 + 8 * a, 0, 14 * b], Spine: [-12 + 8 * b, 0, 6 * a], Chest: [-10 + 8 * a, 0, 5 * b], Neck: [10 + 6 * b, 0, 0], Head: [12 - 8 * a, 14 * b, 0]}); for (const [s, g] of SIDES){ const c = Math.sin(w + (g > 0 ? 0 : 2.2)), d = Math.cos(w + (g > 0 ? 0 : 2.2)); P['Clavicle_' + s] = [0, 0, g * 14]; P['UpperArm_' + s] = [-60 + 46 * c, g * 6, g * (56 + 18 * d)]; P['ForeArm_' + s] = [-46 - 22 * d, 0, 0]; P['Hand_' + s] = [16 * c, 0, 0]; P['Thigh_' + s] = [-24 - 26 * c, 0, g * 10]; P['Shin_' + s] = [54 + 28 * d, 0, 0]; P['Foot_' + s] = [34, 0, 0]; P['Toe_' + s] = [0, 0, 0]; } return LA.wings(P, t / SPIN_T * 2, t, {amp: 0.9, bias: 24, twist: 34, fold: 22, sweep: 8, spread: 8, flutter: 10}); }
// встал после падения
export const GUP_T = 1.5; let GU = null; export function groundUp(u){ if (!GU){ const L = LA.A.LAND, q = x => LA.down(x, x, 0)[0]; GU = near([[0, q(L + 0.12)], [0.22, q(L + 0.3)], [0.62, q(LA.A.TAKE - 0.7)], [0.95, q(LA.A.TAKE - 0.08)], [GUP_T, groundIdle(0)[0]]]); } return flow(GU, u); }
// пикирует: сложил крылья, тело струной, руки назад; перед этим завис и сжался
export const DIVE_WIND = 0.55, DIVE_T = 1.9; let DV = null; export function dive(u, t){
  if (!DV){ const p = 0.5, tuck = LA.body(0, p, 0.1, -10), line = LA.body(0, p, 0, 58, 0, 0, 1), line2 = LA.body(0, p, 0, 64, 0, 0, 1), flare = LA.body(0, p, 0.1, -26); for (const [s, g] of SIDES){ tuck['UpperArm_' + s] = [-46, g * 8, g * 30]; tuck['ForeArm_' + s] = [-86, 0, 0]; tuck['Thigh_' + s] = [-64, 0, g * 6]; tuck['Shin_' + s] = [96, 0, 0]; for (const q of [line, line2]){ q['UpperArm_' + s] = [36, g * 4, g * 22]; q['ForeArm_' + s] = [-10, 0, 0]; q['Thigh_' + s] = [14, 0, g * 3]; q['Shin_' + s] = [10, 0, 0]; } flare['Thigh_' + s] = [-58, 0, g * 8]; flare['Shin_' + s] = [34, 0, 0]; flare['UpperArm_' + s] = [-30, g * 6, g * 44]; }
    DV = near([[0, LA.body(0, p)], [0.30, tuck], [DIVE_WIND - 0.06, tuck, 'stay'], [DIVE_WIND + 0.14, line], [1.35, line2], [1.60, flare], [DIVE_T, LA.body(0, p)]]); }
  const A = LA.A, w = [[0, A.HW], [0.30, {amp: 0.05, bias: 56, twist: 78, fold: 6, sweep: -6, spread: 6, flutter: 0}], [DIVE_WIND - 0.04, {amp: 0.02, bias: 62, twist: 82, fold: 6, sweep: -8, spread: 6, flutter: 0}], [DIVE_WIND + 0.12, {amp: 0.02, bias: -60, twist: 40, fold: 26, sweep: 20, spread: -6, flutter: 2}], [1.35, {amp: 0.02, bias: -62, twist: 40, fold: 28, sweep: 20, spread: -6, flutter: 3}], [1.55, {amp: 0.05, bias: 34, twist: 86, fold: 0, sweep: -10, spread: 8, flutter: 2}], [DIVE_T, A.HW]]; let i = 0; while (i < w.length - 2 && u > w[i + 1][0]) i++; const k = smooth((u - w[i][0]) / (w[i + 1][0] - w[i][0])), W = {}; for (const n in A.HW) W[n] = (w[i][1][n] ?? 0) + ((w[i + 1][1][n] ?? 0) - (w[i][1][n] ?? 0)) * k;
  return LA.wings(flow(DV, u), 0.5, t, W);
}
export {mirrorPose, mix};
