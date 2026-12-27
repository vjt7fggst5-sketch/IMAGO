// Машины на весу и упавшие (Двор, стоянка): сетка каждой в своих осях, видеокарта ставит её на место, мнёт там, чем ударилась, и меняет свет «на весу» на свет «на земле».
// Данные: arena/cars.bin (сетка IMA2: клетка 24 м по x — машина, по z — строка: 0 вблизи, 1 издали, 2 упоры, 3 и 4 — свет строк 0 и 1 на земле, 5 — откидная площадка, 6 — машина со среднего расстояния, 7 — она же на земле). Правила падения — js/game/cars.js. Координаты сетки — three.js (z с минусом).
import * as THREE from 'three';
import {quadIndex} from './arena-load.js';
import {makeGlossCar} from './gloss.js';
import {plateR} from './hang.js';
const CELL = 24, X0 = -288;
/** Каков свет на лежащей машине сверху, с боков и снизу (без краски): нужен, если она легла на бок или на крышу. */
function around(parts){
  const S = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]; for (const c of parts) for (let v = 0; v < c.nQuads * 4; v++){ const x = c.nrm[v * 2] / 32767, z = c.nrm[v * 2 + 1] / 32767, y = 1 - Math.abs(x) - Math.abs(z), k = y > 0.6 ? 0 : y > -0.25 ? 1 : 2, s = S[k]; for (let i = 0; i < 3; i++) s[i] += Math.min(2.5, c.light[v * 4 + i] / Math.max(6, c.tint[v * 4 + i])); s[3]++; }
  return S.map((s, k) => new THREE.Vector3(...[0, 1, 2].map(i => s[3] ? s[i] / s[3] * (k === 2 ? 0.8 : 1) : 0.2)));
}

/** chunks — разобранный cars.bin, hang — машины (js/game/cars.js, parseHang), o — {FOG, LIVE, SHADOW, uniforms} блестящего материала. */
export function makeCarView(scene, chunks, hang, o){
  const T = new Map(), group = new THREE.Group(); group.name = 'машины'; scene.add(group); let list = hang; const index = new THREE.BufferAttribute(quadIndex(Math.max(...chunks.map(c => c.nQuads))), 1);
  for (const c of chunks){ const i = Math.floor(((c.min[0] + c.max[0]) / 2 - X0) / CELL), r = Math.floor((-(c.min[2] + c.max[2]) / 2 - X0) / CELL), k = i + ',' + r; if (!T.has(k)) T.set(k, []); T.get(k).push(c); }
  const flip = (m, R) => m.set(R[0][0], R[1][0], -R[2][0], R[0][1], R[1][1], -R[2][1], -R[0][2], -R[1][2], R[2][2]);      // оси игры → three: z меняет знак с обеих сторон
  const cars = hang.map((h, i) => {
    const [top, wall, belly] = around(T.get(i + ',4') || []), sky = {uTop: {value: top}, uWall: {value: wall}, uBelly: {value: belly}, uTurn: {value: 0}}, U = {...sky, uR: {value: new THREE.Matrix3()}, uP: {value: new THREE.Vector3()}, uLit: {value: 0}, uSide: {value: 0}, uDa: {value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 1))}, uDb: {value: [0, 1, 2, 3].map(() => new THREE.Vector4())}}, none = {value: [0, 1, 2, 3].map(() => new THREE.Vector4())};
    const row = (r, r2, uni) => (T.get(i + ',' + r) || []).map((c, j) => {
      const d = r2 === undefined ? c : (T.get(i + ',' + r2) || [])[j] || c, g = new THREE.BufferGeometry(), at = (n, a, k, norm) => g.setAttribute(n, new THREE.BufferAttribute(a, k, norm)); at('place', c.pos, 4, false); at('uv', c.uv, 2, true); at('light', c.light, 4, true); at('nrm', c.nrm, 2, true); at('tint', c.tint, 4, true);
      const l2 = d === c ? g.attributes.light : new THREE.BufferAttribute(d.light, 4, true); g.setAttribute('light2', l2); g.setIndex(index); g.setDrawRange(0, c.nQuads * 6); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
      const org = {value: new THREE.Vector4(c.origin[0] - (X0 + CELL * (i + 0.5)), c.origin[1], c.origin[2] + (X0 + CELL * (r + 0.5)), c.scale)}, m = new THREE.Mesh(g, makeGlossCar(o, {...uni, uOrgL: org})); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; group.add(m); return m; });
    const L = side => ({...sky, uTurn: {value: 0}, uR: {value: new THREE.Matrix3()}, uP: {value: new THREE.Vector3()}, uLit: {value: 0}, uSide: {value: side}, uDa: U.uDa, uDb: none}), bits = [L(0), L(-1), L(1)].slice(0, h.hook ? 1 : 3), pl = L(0);
    return {U, near: row(0, 3, U), mid: row(6, 7, U), far: row(1, 4, U), locks: bits.map(u => ({u, m: row(2, undefined, u)})), plate: {u: pl, m: h.hook ? [] : row(5, undefined, pl)}, ball: new THREE.Sphere(new THREE.Vector3(), 3.6), ball2: new THREE.Sphere(new THREE.Vector3(h.lp[0] + h.out[0] * 2.5, h.lp[1] - 1.5, -h.lp[2] - h.out[2] * 2.5), 5.5)};
  });
  const smooth = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const pose = (u, R, p) => { flip(u.uR.value, R); u.uP.value.set(p[0], p[1], -p[2]); };
  return {group, n: hang.length, warm: false,      // warm — прогрев: показать всё, чтобы шейдер собрался до боя
    /** Откуда брать, где сейчас машины: список из боя или исходный (прогулка по карте). */
    use(cars2){ list = cars2 || hang; },
    /** Перед каждым кадром. F — что видит камера, nearD — до какой дальности подробно, sees(x, z) — не закрыто ли место домами. */
    cull(camera, F, nearD, sees, t){
      cars.forEach((v, i) => {
        const c = list[i], p = c.p, st = c.st || 'hang'; v.ball.center.set(p[0], p[1] + 0.6, -p[2]); const d = v.ball.center.distanceTo(camera.position), on = this.warm || F.intersectsSphere(v.ball) && (sees(p[0], p[2]) || sees(p[0] + 4, p[2] + 4) || sees(p[0] - 4, p[2] - 4)), lod = d < nearD * 0.45 ? 0 : d < nearD * 1.15 && v.mid.length ? 1 : 2;      // вплотную — вся, с салоном; дальше — без него; совсем далеко — самая простая
        for (const m of v.near) m.visible = on && (lod === 0 || this.warm); for (const m of v.mid) m.visible = on && lod === 1; for (const m of v.far) m.visible = on && lod === 2;
        if (on){ let q = p; if (c.shake > 0){ const s = c.shake * 0.02; q = [p[0] + Math.sin(t * 61 + i) * s, p[1] + Math.sin(t * 83) * s, p[2] + Math.sin(t * 71 + 2) * s]; } pose(v.U, c.R, q); v.U.uLit.value = c.lit || 0; v.U.uTurn.value = (c.lit || 0) * smooth(0.12, 0.75, 1 - c.R[1][1]); const D = c.dents || []; for (let k = 0; k < 4; k++){ const e = D[k], a = v.U.uDa.value[k], b = v.U.uDb.value[k]; if (e){ a.set(e.p[0], e.p[1], -e.p[2], e.r); b.set(e.d[0], e.d[1], -e.d[2], e.k); } else b.w = 0; } }
        const d2 = v.ball2.center.distanceTo(camera.position), on2 = v.plate.m.length && (this.warm || F.intersectsSphere(v.ball2) && (sees(c.lp[0] + c.out[0] * 4, c.lp[2] + c.out[2] * 4) || sees(c.lp[0], c.lp[2]))); for (const m of v.plate.m) m.visible = !!on2; if (on2) pose(v.plate.u, plateR(c.lR, c.th || 0), c.lp);
        const B = st === 'hang' ? null : c.bits; v.locks.forEach((l, k) => { const b = !B ? k === 0 ? {p: c.lp, R: c.lR} : null : B.find(x => x.side === l.u.uSide.value) || null, vis = !!b && (B ? d2 < nearD * 1.6 : (on || on2) && d2 < nearD * 3); for (const m of l.m) m.visible = !!vis; if (vis) pose(l.u, b.R, b.p); });
      });
    }};
}
