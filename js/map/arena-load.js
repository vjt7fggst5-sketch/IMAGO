// Разбор данных арены IMAGO. Координаты в файле как в Unity (x восток, y вверх, z север);
// для three.js ось z переворачивается, поэтому треугольники квада идут как (0,2,1) и (0,3,2) — так лицевая сторона смотрит наружу.

export function b64buf(s) {
  const bin = atob(s), n = bin.length, u = new Uint8Array(n);
  for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}

// Возвращает список кусков: { flags, nQuads, pos Float32Array, uv Float32Array, light Uint8Array(rgba), index Uint32Array }
export function parseMesh(buf) {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== 'IMAR') throw new Error('arena mesh: неверный заголовок ' + magic);
  const nChunks = dv.getUint32(8, true), ps = dv.getFloat32(12, true), atlas = dv.getUint32(16, true);
  let o = 20; const chunks = [];
  for (let c = 0; c < nChunks; c++) {
    const flags = dv.getUint32(o, true), nq = dv.getUint32(o + 4, true); o += 32;
    const nv = nq * 4, pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), light = new Uint8Array(nv * 4), index = new Uint32Array(nq * 6);
    for (let i = 0; i < nv; i++, o += 16) {
      pos[i * 3] = dv.getInt16(o, true) / ps; pos[i * 3 + 1] = dv.getInt16(o + 2, true) / ps; pos[i * 3 + 2] = -dv.getInt16(o + 4, true) / ps;
      uv[i * 2] = dv.getUint16(o + 8, true) / 16 / atlas; uv[i * 2 + 1] = 1 - dv.getUint16(o + 10, true) / 16 / atlas;
      light[i * 4] = dv.getUint8(o + 12); light[i * 4 + 1] = dv.getUint8(o + 13); light[i * 4 + 2] = dv.getUint8(o + 14); light[i * 4 + 3] = 255;
    }
    for (let q = 0; q < nq; q++) {
      const a = q * 4, k = q * 6;
      index[k] = a; index[k + 1] = a + 2; index[k + 2] = a + 1; index[k + 3] = a; index[k + 4] = a + 3; index[k + 5] = a + 2;
    }
    chunks.push({ flags, nQuads: nq, pos, uv, light, index });
  }
  if (o !== buf.byteLength) throw new Error('arena mesh: длина файла не сходится');
  return chunks;
}

// Направление на солнце и цвета неба — те же числа, что в запекании света.
export const SKY = {
  toSun: [0.4063, 0.2756, 0.8712],            // в координатах Unity
  sun: [1, 0.64, 0.42], fog: [0.52, 0.41, 0.36], horizon: [0.66, 0.47, 0.36], mid: [0.31, 0.30, 0.36], zenith: [0.08, 0.10, 0.15],
  density: 0.0058, emission: 2.4,
  ringN: [-0.7094, 0.5736, 0.4096],          // нормаль плоскости обломков орбитального кольца Ковчега (координаты Unity)
};
