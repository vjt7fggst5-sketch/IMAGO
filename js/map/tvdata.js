// Список телевизоров города: arena/tv.bin (arena/kit.py export_tv). Без three.js: этим же файлом пользуются боты.
/** ITV2 (дописывает /home/claude/tv/neon.py place): в конце — номер вывески у каждого экрана, число вывесок и клетки: x, y, ширина, высота на листе, как горит. Раньше них n, углы 4×3 float32 (низ-лево, верх-лево, верх-право, низ-право для зрителя), свет 4×3 байта, слово (+16 — плоский), состояние. */
export function parseTv(buf){
  const d = new DataView(buf), n = d.getUint32(4, true), P = new Float32Array(buf.slice(8, 8 + n * 48)), C = new Uint8Array(buf, 8 + n * 48, n * 12), K = new Uint8Array(buf, 8 + n * 60, n), S = new Uint8Array(buf, 8 + n * 61, n), at = 8 + n * 63, cell = k => [0, 1, 2, 3, 4].map(j => d.getUint16(at + 1 + k * 10 + j * 2, true)), look = new Uint8Array(buf, 8 + n * 62, n), out = [];
  for (let i = 0; i < n; i++){
    const q = [0, 1, 2, 3].map(k => [P[i * 12 + k * 3], P[i * 12 + k * 3 + 1], P[i * 12 + k * 3 + 2]]), e = k => (q[3][k] - q[0][k] + q[2][k] - q[1][k]) / 2, f = k => (q[1][k] - q[0][k] + q[2][k] - q[3][k]) / 2, U = [e(0), e(1), e(2)], V = [f(0), f(1), f(2)], w = Math.hypot(...U), h = Math.hypot(...V), u = U.map(x => x / w), v = V.map(x => x / h);
    out.push({id: i, q, c: [0, 1, 2].map(k => (q[0][k] + q[1][k] + q[2][k] + q[3][k]) / 4), w, h, u, v, n: [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]], light: [0, 1, 2].map(k => (C[i * 12 + k] + C[i * 12 + 3 + k] + C[i * 12 + 6 + k] + C[i * 12 + 9 + k]) / 4), prog: K[i] & 15, flat: K[i] >> 4 & 1, st: S[i], cell: cell(look[i])});
  }
  return out;
}
