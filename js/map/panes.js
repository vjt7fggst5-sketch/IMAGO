// Разбор arena/windows.bin и список створок города (без three.js — этим же файлом пользуется проверочный бот). Координаты игровые.
export function parseWindows(b){
  const dv = new DataView(b), n = dv.getUint32(4, true), ids = dv.getUint32(8, true), rooms = dv.getUint32(12, true); let o = 16; const take = (C, k) => { const a = new C(b.slice(o, o + n * k * C.BYTES_PER_ELEMENT)); o += n * k * C.BYTES_PER_ELEMENT; return a; };
  return {n, ids, rooms, O: take(Float32Array, 3), id: take(Uint32Array, 1), cell: take(Uint32Array, 1), U: take(Int16Array, 3), V: take(Int16Array, 3), R: take(Int16Array, 4), wh: take(Int16Array, 2), g: take(Int16Array, 2), lo: take(Uint8Array, 3), hi: take(Uint8Array, 3), st: take(Uint8Array, 1), fl: take(Uint8Array, 1)};
}
/** Створки: c — середина, o — угол, u и v — стороны, n — наружу, st — состояние (WIN), cell — комната. */
export function listPanes(w){
  const n = w.n, out = new Array(w.ids), S3 = (a, i, k) => [a[i] * k, a[i + n] * k, a[i + 2 * n] * k];
  for (let i = 0; i < n; i++){
    const o = S3(w.O, i, 1), u = S3(w.U, i, 1 / 2000), v = S3(w.V, i, 1 / 2000), W = Math.hypot(...u), H = Math.hypot(...v), id = w.id[i], P = out[id], f = w.fl[i] & 12; if (P && (P.lod !== f && (P.lod === 4 || f === 8) || P.lod === f && P.w * P.h >= W * H)) continue;      // за створку отвечает та, что видна вблизи
    out[id] = {id, i, lod: f, w: W, h: H, o, u: u.map(x => x / W), v: v.map(x => x / H), c: o.map((x, k) => x + (u[k] + v[k]) / 2), n: [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]].map(x => x / W / H), st: w.st[i] & 15, cell: w.cell[i], b: 0, lamp: 1};
  }
  return out;
}
/** Разбор arena/glass.bin — прозрачные стёкла (clear.js): c — середина, q — углы, e — углы в плоскости стекла, u, v, n — оси, kind — вид, st — состояние. */
export function parseGlass(b){
  const dv = new DataView(b), n = dv.getUint32(4, true); let o = 8; const P = new Float32Array(b.slice(o, o += n * 48)), L = new Uint8Array(b.slice(o, o += n * 12)), kind = new Uint8Array(b.slice(o, o += n)), st = new Uint8Array(b.slice(o, o += n)), ob = new Uint16Array(b.slice(o, o += n * 2)), out = [];
  for (let i = 0; i < n; i++){
    const c = [0, 1, 2, 3].map(k => [P[i * 12 + k * 3], P[i * 12 + k * 3 + 1], P[i * 12 + k * 3 + 2]]), mid = [0, 1, 2].map(k => (c[0][k] + c[1][k] + c[2][k] + c[3][k]) / 4), d = (a, b_) => a.map((x, k) => x - b_[k]), len = v => Math.hypot(...v);
    const U = [0, 1, 2].map(k => (c[3][k] - c[0][k] + c[2][k] - c[1][k]) / 2), V = [0, 1, 2].map(k => (c[1][k] - c[0][k] + c[2][k] - c[3][k]) / 2), w = len(U), h = len(V), u = U.map(x => x / w); let v = V.map(x => x / h); const nn = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]], nl = len(nn), N = nn.map(x => x / nl);
    v = [N[2] * u[1] - N[1] * u[2], N[0] * u[2] - N[2] * u[0], N[1] * u[0] - N[0] * u[1]];      // v ровно поперёк u
    const e = c.map(q => { const r = d(q, mid); return [r[0] * u[0] + r[1] * u[1] + r[2] * u[2], r[0] * v[0] + r[1] * v[1] + r[2] * v[2]]; });
    out.push({id: i, clear: true, c: mid, q: c, e, u, v, n: N, w, h, st: st[i], kind: kind[i], ob: ob[i], b: st[i] === 1 ? 1 : 0, light: [0, 1, 2, 3].map(k => [L[i * 12 + k * 3], L[i * 12 + k * 3 + 1], L[i * 12 + k * 3 + 2]])});
  }
  return out;
}
