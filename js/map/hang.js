// Машины на весу: что о них известно карте — место, поворот, зажимы и твёрдые коробки. Падение — js/game/cars.js, вид — js/map/cars.js.
import {setDynBox} from './phys.js';
const UP = [0, 1, 0], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const CAR = {slot: 64, per: 4, hp: 30, body: 0.30, blast: 0.8, d: 280, v: 20, hero: 38, g: 32};      // hp — запас зажима; body — какая доля урона по кузову доходит до зажима; d — урон врагу при скорости v
// твёрдое тело машины: нижняя половина и кабина — середина и половины размеров
export const SHAPE = [[[0, 0.42, 0], [1.30, 0.36, 2.58], [0, 1.08, -0.10], [0.80, 0.29, 0.85]], [[0, 0.42, 0], [1.30, 0.36, 2.58], [0, 1.46, -0.40], [1.20, 0.71, 1.95]], [[0, 0.56, 0], [1.34, 0.50, 2.60], [0, 1.30, 0.26], [0.84, 0.36, 0.72]]];
export const mul = (R, q) => [R[0][0] * q[0] + R[1][0] * q[1] + R[2][0] * q[2], R[0][1] * q[0] + R[1][1] * q[1] + R[2][1] * q[2], R[0][2] * q[0] + R[1][2] * q[1] + R[2][2] * q[2]], inv = (R, q) => [dot(R[0], q), dot(R[1], q), dot(R[2], q)];

/** Разбор hang.txt: [{kind, hook, p, R (три оси машины), lp, lR, out, lock: [точки]}]. */
export function parseHang(text){
  return text.trim().split('\n').filter(l => l).map((l, i) => { const a = l.trim().split(/\s+/).map(Number), v = k => a.slice(k, k + 3), n = a[35]; return {i, kind: a[0], hook: !!a[1], p: v(2), R: [v(5), v(8), v(11)], lp: v(14), lR: [v(17), v(20), v(23)], out: v(26), lock: Array.from({length: n}, (_, k) => v(36 + k * 3))}; });
}
/** Твёрдые коробки машины и зажима. */
export function carBoxes(W, c){
  const s = CAR.slot + c.i * CAR.per, S = SHAPE[c.kind]; for (let k = 0; k < 2; k++) setDynBox(W, s + k, c.st === 'fall' && c.ghost ? null : add(c.p, mul(c.R, S[k * 2])), c.R[0], c.R[1], c.R[2], S[k * 2 + 1]);
  for (let k = 0; k < 2; k++){ const L = c.lock[k]; if (c.st !== 'hang' || !L) setDynBox(W, s + 2 + k, null); else if (c.hook) setDynBox(W, s + 2 + k, L, [1, 0, 0], UP, [0, 0, 1], [0.24, 0.42, 0.24]); else setDynBox(W, s + 2 + k, add(add(L, c.lR[2], 0.62), UP, -0.08), c.lR[0], c.lR[1], c.lR[2], [0.17, 0.36, 0.86]); }
}
export const freshCar = h => ({...h, p: h.p.slice(), R: h.R.map(a => a.slice()), st: 'hang', hp: CAR.hp, lit: 0, shake: 0, dents: [], ghost: false, dead: false, bits: null});

