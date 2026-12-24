// Разбор данных арены IMAGO. Координаты в файле как в Unity (x восток, y вверх, z север);
// для three.js ось z переворачивается, поэтому треугольники квада идут как (0,2,1) и (0,3,2) — так лицевая сторона смотрит наружу.

export function b64buf(s) {
  const bin = atob(s), n = bin.length, u = new Uint8Array(n);
  for (let i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
  return u.buffer;
}

// Распаковка gzip своими силами — для старых Safari, где нет DecompressionStream.
export function gunzip(src) {
  const s = new Uint8Array(src); let p = 10; const fl = s[3];
  if (fl & 4) p += 2 + s[p] + 256 * s[p + 1];
  if (fl & 8) while (s[p++]);
  if (fl & 16) while (s[p++]);
  if (fl & 2) p += 2;
  const n = s.length, size = (s[n - 4] | s[n - 3] << 8 | s[n - 2] << 16 | s[n - 1] << 24) >>> 0, out = new Uint8Array(size);
  let bit = 0, buf = 0, o = 0;
  const need = k => { while (bit < k) { buf |= s[p++] << bit; bit += 8; } };
  const bits = k => { if (!k) return 0; need(k); const v = buf & ((1 << k) - 1); buf >>>= k; bit -= k; return v; };
  const tree = len => {
    const cnt = new Uint16Array(16), off = new Uint16Array(16), sym = new Uint16Array(len.length);
    for (const l of len) cnt[l]++;
    cnt[0] = 0; for (let i = 1; i < 16; i++) off[i] = off[i - 1] + cnt[i - 1];
    for (let i = 0; i < len.length; i++) if (len[i]) sym[off[len[i]]++] = i;
    // быстрая таблица на 10 бит: символ и длина; длинные коды — по одному биту
    const fast = new Int32Array(1024).fill(-1); let code = 0, k = 0;
    for (let l = 1; l <= 10; l++) { for (let i = 0; i < cnt[l]; i++, code++, k++) { let r = 0; for (let b = 0; b < l; b++) if (code & (1 << b)) r |= 1 << (l - 1 - b); for (let q = r; q < 1024; q += 1 << l) fast[q] = sym[k] << 4 | l; } code <<= 1; }
    return { cnt, sym, fast };
  };
  const next = t => {
    while (bit < 15 && p < n) { buf |= s[p++] << bit; bit += 8; }
    const f = t.fast[buf & 1023];
    if (f >= 0) { const l = f & 15; buf >>>= l; bit -= l; return f >> 4; }
    let code = 0, first = 0, idx = 0;
    for (let l = 1; l < 16; l++) { code |= buf & 1; buf >>>= 1; bit--; const c = t.cnt[l]; if (code - c < first) return t.sym[idx + code - first]; idx += c; first = (first + c) << 1; code <<= 1; }
    throw new Error('gzip: испорченные данные');
  };
  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  let fixL = null, fixD = null;
  for (let last = 0; !last;) {
    last = bits(1); const type = bits(2); let L, D;
    if (type === 0) { p -= bit >> 3; bit = 0; buf = 0; const len = s[p] | s[p + 1] << 8; p += 4; out.set(s.subarray(p, p + len), o); p += len; o += len; continue; }
    if (type === 1) {
      if (!fixL) { const a = new Uint8Array(288); a.fill(8, 0, 144); a.fill(9, 144, 256); a.fill(7, 256, 280); a.fill(8, 280); fixL = tree(a); fixD = tree(new Uint8Array(30).fill(5)); }
      L = fixL; D = fixD;
    } else {
      const hl = bits(5) + 257, hd = bits(5) + 1, hc = bits(4) + 4, cl = new Uint8Array(19);
      [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15].slice(0, hc).forEach(i => { cl[i] = bits(3); });
      const T = tree(cl), ln = new Uint8Array(hl + hd);
      for (let i = 0; i < hl + hd;) { const c = next(T); if (c < 16) ln[i++] = c; else { const v = c === 16 ? ln[i - 1] : 0; let r = c === 16 ? 3 + bits(2) : c === 17 ? 3 + bits(3) : 11 + bits(7); while (r--) ln[i++] = v; } }
      L = tree(ln.subarray(0, hl)); D = tree(ln.subarray(hl));
    }
    for (;;) {
      const c = next(L);
      if (c < 256) { out[o++] = c; continue; }
      if (c === 256) break;
      const len = LB[c - 257] + bits(LE[c - 257]), d = next(D), dist = DB[d] + bits(DE[d]);
      for (let i = 0; i < len; i++, o++) out[o] = out[o - dist];
    }
  }
  return out.buffer;
}

export async function inflate(buf) {
  if (typeof DecompressionStream !== 'undefined') {
    try { return await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); } catch (e) { console.warn('DecompressionStream не справился, распаковываю сам', e); }
  }
  return gunzip(buf);
}

export const NEAR = 4, FAR = 8, VIEWER = 2, CUT = 16, GLOSS = 32;      // CUT — решётка со сквозными дырами, GLOSS — краска, хром и стекловидный корпус со своими нормалями (gloss.js)

// Сетка IMA2 (пишет arena/kit.py export). Возвращает { chunks: [{ flags, nQuads, origin, scale, cell, min, max, pos Uint16 x4, uv Uint16 x2 (0…1), light Uint8 x4 (0…1) }], maxQuads }.
// Настоящее место вершины = origin + pos * scale (уже с перевёрнутой z).
export function parseMesh(buf) {
  const dv = new DataView(buf), U = new Uint8Array(buf), magic = String.fromCharCode(U[0], U[1], U[2], U[3]);
  if (magic !== 'IMA2') throw new Error('arena mesh: неверный заголовок ' + magic);
  const nC = dv.getUint32(4, true), N = dv.getUint32(12, true), aw = dv.getUint16(8, true) * 16, ah = (dv.getUint16(10, true) || dv.getUint16(8, true)) * 16, H = [];      // aw, ah — размер атласа в шагах рисунка
  let o = 16;
  for (let c = 0; c < nC; c++, o += 52) H.push({ flags: dv.getUint32(o, true), n: dv.getUint32(o + 4, true), org: [8, 12, 16].map(k => dv.getFloat32(o + k, true)), sc: dv.getFloat32(o + 20, true), cell: dv.getInt16(o + 24, true) * 4096 + dv.getInt16(o + 26, true), lo: [28, 32, 36].map(k => dv.getFloat32(o + k, true)), hi: [40, 44, 48].map(k => dv.getFloat32(o + k, true)) });
  // слои: p0 p1 p3 p2 (по 3 числа, 2 байта), u0 u1 u3 u2 (по 2 числа, 2 байта), c0 c1 c3 c2 (по 3 числа, 1 байт)
  const wide = d => { const b = o; o += N * d * 2; return (i, k) => { const j = b + k * N + i, z = U[j] | U[j + N * d] << 8; return (z >> 1) ^ -(z & 1); }; };
  const slim = d => { const b = o; o += N * d; return b; };
  const p = [wide(3), wide(3), wide(3), wide(3)], u = [wide(2), wide(2), wide(2), wide(2)], c = [slim(3), slim(3), slim(3), slim(3)];
  // хвост: у блестящих граней — нормали четырёх углов (восьмигранник, 2 × 16 бит), материал и своя краска
  let gN = 0, gA = 0, gM = 0, gT = 0, gi = 0;
  if (o < buf.byteLength && String.fromCharCode(U[o], U[o + 1], U[o + 2], U[o + 3]) === 'GLSS') { gN = dv.getUint32(o + 4, true); gA = o + 8; gM = gA + gN * 16; gT = gM + gN; o = gT + gN * 3; }
  if (o !== buf.byteLength) throw new Error('arena mesh: длина файла не сходится');
  const chunks = []; let q0 = 0, mx = 0;
  for (const h of H) {
    const n = h.n, pos = new Uint16Array(n * 16), uv = new Uint16Array(n * 8), light = new Uint8Array(n * 16); mx = Math.max(mx, n);
    for (let k = 0; k < 3; k++) {
      let a = 0; const flip = k === 2;
      for (let i = 0; i < n; i++) {
        const j = q0 + i, w = i * 16 + k; a = (a + p[0](j, k)) & 65535; const d1 = p[1](j, k), d3 = p[2](j, k), v1 = a + d1, v3 = a + d3, v2 = a + d1 + d3 + p[3](j, k);
        if (flip) { pos[w] = 65535 - a; pos[w + 4] = 65535 - v1; pos[w + 8] = 65535 - v2; pos[w + 12] = 65535 - v3; } else { pos[w] = a; pos[w + 4] = v1; pos[w + 8] = v2; pos[w + 12] = v3; }
      }
    }
    for (let k = 0; k < 2; k++) {
      let a = 0; const f = k ? v => 65535 - Math.min(65535, Math.round(v * 65535 / ah)) : v => Math.min(65535, Math.round(v * 65535 / aw));
      for (let i = 0; i < n; i++) { const j = q0 + i, w = i * 8 + k; a = (a + u[0](j, k)) & 65535; const d1 = u[1](j, k), d3 = u[2](j, k); uv[w] = f(a); uv[w + 2] = f(a + d1); uv[w + 4] = f(a + d1 + d3 + u[3](j, k)); uv[w + 6] = f(a + d3); }
    }
    const A = [0, 0, 0], V = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], s8 = v => v << 24 >> 24;
    for (let i = 0; i < n; i++) {
      const j = q0 + i, w = i * 16;
      for (let k = 0; k < 3; k++) { const t = k * N + j, wrap = k ? s8 : v => v & 255; const a = A[k] = wrap(A[k] + U[c[0] + t]), d1 = U[c[1] + t], d3 = U[c[2] + t]; V[k] = a; V[3 + k] = wrap(a + d1); V[6 + k] = wrap(a + d1 + d3 + U[c[3] + t]); V[9 + k] = wrap(a + d3); }
      for (let v = 0; v < 4; v++) { const y = V[v * 3] * 2, co = V[v * 3 + 1] * 2, cg = V[v * 3 + 2] * 2, t = y - cg, g = y + cg, r = t + co, b = t - co, e = w + v * 4; light[e] = r < 0 ? 0 : r > 255 ? 255 : r; light[e + 1] = g < 0 ? 0 : g > 255 ? 255 : g; light[e + 2] = b < 0 ? 0 : b > 255 ? 255 : b; light[e + 3] = 255; }
    }
    let nrm = null, tint = null;
    if (h.flags & GLOSS) { nrm = new Int16Array(n * 8); tint = new Uint8Array(n * 16);
      for (let i = 0; i < n; i++, gi++) for (let v = 0; v < 4; v++) { const e = (i * 4 + v) * 4; for (let k = 0; k < 2; k++) nrm[(i * 4 + v) * 2 + k] = dv.getInt16(gA + ((v * 2 + k) * gN + gi) * 2, true); for (let k = 0; k < 3; k++) tint[e + k] = U[gT + k * gN + gi]; tint[e + 3] = U[gM + gi]; } }
    chunks.push({ nrm, tint, flags: h.flags, nQuads: n, origin: [h.org[0], h.org[1], -h.org[2] - 65535 * h.sc], scale: h.sc, cell: h.cell, min: [h.lo[0], h.lo[1], -h.hi[2]], max: [h.hi[0], h.hi[1], -h.lo[2]], pos, uv, light }); q0 += n;
  }
  return { chunks, maxQuads: mx };
}

// Один список треугольников на все куски: рисунок у всех одинаковый.
export function quadIndex(n) {
  const index = new Uint32Array(n * 6);
  for (let q = 0; q < n; q++) { const a = q * 4, k = q * 6; index[k] = a; index[k + 1] = a + 2; index[k + 2] = a + 1; index[k + 3] = a; index[k + 4] = a + 3; index[k + 5] = a + 2; }
  return index;
}

// Направление на солнце и цвета неба — те же числа, что в запекании света.
export const SKY = {
  toSun: [0.4063, 0.2756, 0.8712],            // в координатах Unity
  sun: [1, 0.64, 0.42], fog: [0.52, 0.41, 0.36], horizon: [0.66, 0.47, 0.36], mid: [0.31, 0.30, 0.36], zenith: [0.08, 0.10, 0.15],
  density: 0.0058, emission: 2.4,
};
