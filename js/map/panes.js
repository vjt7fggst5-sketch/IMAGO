// Разбор arena/windows.bin и список створок города (без three.js — этим же файлом пользуется проверочный бот). Координаты игровые.
export function parseWindows(b){
  const dv = new DataView(b), n = dv.getUint32(4, true), ids = dv.getUint32(8, true), rooms = dv.getUint32(12, true); let o = 16; const take = (C, k) => { const a = new C(b.slice(o, o + n * k * C.BYTES_PER_ELEMENT)); o += n * k * C.BYTES_PER_ELEMENT; return a; };
  return {n, ids, rooms, O: take(Float32Array, 3), id: take(Uint32Array, 1), cell: take(Uint32Array, 1), U: take(Int16Array, 3), V: take(Int16Array, 3), R: take(Int16Array, 4), wh: take(Int16Array, 2), g: take(Int16Array, 2), lo: take(Uint8Array, 3), hi: take(Uint8Array, 3), st: take(Uint8Array, 1), fl: take(Uint8Array, 1)};
}
/** Створки: c — середина, o — угол, u и v — стороны, n — наружу, st — состояние (WIN), cell — комната. */
export function listPanes(w){
  const n = w.n, out = new Array(w.ids), S3 = (a, i, k) => [a[i] * k, a[i + n] * k, a[i + 2 * n] * k];
  for (let i = 0; i < n; i++){
    const o = S3(w.O, i, 1), u = S3(w.U, i, 1 / 2000), v = S3(w.V, i, 1 / 2000), W = Math.hypot(...u), H = Math.hypot(...v), id = w.id[i], P = out[id]; if (P && P.w * P.h >= W * H) continue;
    out[id] = {id, w: W, h: H, o, u: u.map(x => x / W), v: v.map(x => x / H), c: o.map((x, k) => x + (u[k] + v[k]) / 2), n: [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]].map(x => x / W / H), st: w.st[i] & 15, cell: w.cell[i], b: 0, lamp: 1};
  }
  return out;
}
