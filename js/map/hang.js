// Машины на весу: что о них известно карте — место, поворот, упоры, откидная площадка и твёрдые коробки. Падение — js/game/cars.js, вид — js/map/cars.js.
import {setDynBox} from './phys.js';
const UP = [0, 1, 0], add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const CAR = {slot: 64, per: 5, hp: 30, body: 0.30, blast: 0.8, d: 280, v: 20, hero: 38, g: 32};      // hp — запас зажима; body — какая доля урона по кузову доходит до зажима; d — урон врагу при скорости v
// твёрдое тело машины: нижняя половина и кабина — середина и половины размеров
export const SHAPE = [[[0, 0.42, 0], [1.30, 0.36, 2.58], [0, 1.08, -0.10], [0.80, 0.29, 0.85]], [[0, 0.42, 0], [1.30, 0.36, 2.58], [0, 1.46, -0.40], [1.20, 0.71, 1.95]], [[0, 0.56, 0], [1.34, 0.50, 2.60], [0, 1.30, 0.26], [0.84, 0.36, 0.72]]];
export const mul = (R, q) => [R[0][0] * q[0] + R[1][0] * q[1] + R[2][0] * q[2], R[0][1] * q[0] + R[1][1] * q[1] + R[2][1] * q[2], R[0][2] * q[0] + R[1][2] * q[1] + R[2][2] * q[2]], inv = (R, q) => [dot(R[0], q), dot(R[1], q), dot(R[2], q)];

// откидная площадка: ширина, длина, толщина; upr — упор от нижнего конца к верхнему (вверх, наружу); at — где на ней стоит машина; stop — на каком угле повисает. Те же числа — PL в arena/parking.py
export const PLATE = {w: 3.44, l: 5.95, t: 0.14, upr: [1.56, 3.43], at: 2.98, stop: 1.42};
/** Оси площадки, наклонённой на угол th: вправо, вверх, наружу. */
export const plateR = (lR, th) => { const c = Math.cos(th), s = Math.sin(th); return [lR[0], add(lR[1].map(x => x * c), lR[2], s), add(lR[2].map(x => x * c), lR[1], -s)]; };

/** Разбор hang.txt: [{kind, hook, p, R (три оси машины), lp (петля площадки), lR, out, lock: [точки]}]. */
export function parseHang(text){
  return text.trim().split('\n').filter(l => l).map((l, i) => { const a = l.trim().split(/\s+/).map(Number), v = k => a.slice(k, k + 3), n = a[35]; return {i, kind: a[0], hook: !!a[1], p: v(2), R: [v(5), v(8), v(11)], lp: v(14), lR: [v(17), v(20), v(23)], out: v(26), lock: Array.from({length: n}, (_, k) => v(36 + k * 3))}; });
}
/** Твёрдые коробки машины, упоров и площадки: 0 — низ, 1 — кабина, 2 и 3 — упоры, 4 — площадка. */
export function carBoxes(W, c){
  const s = CAR.slot + c.i * CAR.per, S = SHAPE[c.kind]; for (let k = 0; k < 2; k++) setDynBox(W, s + k, c.st === 'fall' && c.ghost ? null : add(c.p, mul(c.R, S[k * 2])), c.R[0], c.R[1], c.R[2], S[k * 2 + 1]);
  for (let k = 0; k < 2; k++){ const L = c.lock[k]; if (c.st !== 'hang' || !L) setDynBox(W, s + 2 + k, null); else if (c.hook) setDynBox(W, s + 2 + k, L, [1, 0, 0], UP, [0, 0, 1], [0.24, 0.42, 0.24]); else { const [a, b] = PLATE.upr, l = Math.hypot(a, b), f = add(c.lR[1].map(x => x * a / l), c.lR[2], b / l), u = add(c.lR[1].map(x => x * b / l), c.lR[2], -a / l); setDynBox(W, s + 2 + k, L, c.lR[0], u, f, [0.15, 0.15, l / 2 - 0.05]); } }
  if (c.hook) setDynBox(W, s + 4, null); else { const R = plateR(c.lR, c.th || 0); setDynBox(W, s + 4, add(add(c.lp, R[2], PLATE.l / 2), R[1], -0.10), R[0], R[1], R[2], [PLATE.w / 2, 0.10, PLATE.l / 2]); }
}
export const freshCar = h => ({...h, p: h.p.slice(), R: h.R.map(a => a.slice()), st: 'hang', hp: CAR.hp, lit: 0, shake: 0, dents: [], ghost: false, dead: false, bits: null, th: 0, om: 0, swing: false});

