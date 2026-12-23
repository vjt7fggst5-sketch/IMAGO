// Рисунок шума для эффектов: одна картинка 256×256, которая бесшовно повторяется. Видеокарта читает её вместо тысяч вычислений на точку.
// R — облака (4 слоя), G — жилы (складчатый шум), B — щели между плитками (ячейки), A — случайное число в каждой точке.
// Тот же расчёт — в Unity (Scripts/Rendering/EnergyNoise.cs): те же числа, тот же рисунок.
export const NOISE = 256;
const h = (x, y, s) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177) | 0; n = Math.imul(n ^ n >>> 13, 1103515245); n = n ^ n >>> 16; return (n >>> 0) % 65536 / 65535; };
/** Плавный шум с шагом сетки 256 / cells точек: в узлах — случайные наклоны (без «клеточек»). Значения около −0.7…0.7. */
function layer(cells, s){
  const o = new Float32Array(NOISE * NOISE), k = cells / NOISE, gx = new Float32Array(cells * cells), gy = new Float32Array(cells * cells);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++){ const a = h(i, j, s) * Math.PI * 2; gx[j * cells + i] = Math.cos(a); gy[j * cells + i] = Math.sin(a); }
  for (let y = 0; y < NOISE; y++) for (let x = 0; x < NOISE; x++){
    const X = (x + 0.5) * k, Y = (y + 0.5) * k, i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j, u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10), a = i % cells, b = j % cells * cells, c = (i + 1) % cells, d = (j + 1) % cells * cells;
    o[y * NOISE + x] = ((gx[b + a] * fx + gy[b + a] * fy) * (1 - u) + (gx[b + c] * (fx - 1) + gy[b + c] * fy) * u) * (1 - v) + ((gx[d + a] * fx + gy[d + a] * (fy - 1)) * (1 - u) + (gx[d + c] * (fx - 1) + gy[d + c] * (fy - 1)) * u) * v; }
  return o;
}
export function noiseData(){
  const L = [16, 32, 64, 128].map((c, i) => layer(c, i + 1)), R = [16, 32, 64, 128].map((c, i) => layer(c, i + 11)), D = new Uint8Array(NOISE * NOISE * 4), C = 8, S = NOISE / C, P = [];
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) P.push([i + 0.1 + 0.8 * h(i, j, 31), j + 0.1 + 0.8 * h(i, j, 32)]);
  const put = v => Math.max(0, Math.min(255, Math.round(v * 255))), fold = v => Math.max(0, 1 - Math.abs(v) * 2.6);
  for (let y = 0; y < NOISE; y++) for (let x = 0; x < NOISE; x++){
    const k = y * NOISE + x, X = (x + 0.5) / S, Y = (y + 0.5) / S, ci = Math.floor(X), cj = Math.floor(Y); let f1 = 9, f2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++){ const a = ci + i, b = cj + j, q = P[(b + C) % C * C + (a + C) % C], d = Math.hypot(q[0] + (a - (a + C) % C) - X, q[1] + (b - (b + C) % C) - Y); if (d < f1){ f2 = f1; f1 = d; } else if (d < f2) f2 = d; }
    let g = fold(R[0][k]), r = g * g * 0.58, w = 0.35 + 0.65 * g; for (let i = 1; i < 4; i++){ g = fold(R[i][k]); g *= g; r += g * w * [0, 0.28, 0.13, 0.05][i]; w = w * (0.4 + 0.6 * g); }
    D[k * 4] = put(L[0][k] * 0.62 + L[1][k] * 0.34 + L[2][k] * 0.19 + L[3][k] * 0.10 + 0.5); D[k * 4 + 1] = put(r); D[k * 4 + 2] = put(f2 - f1); D[k * 4 + 3] = put(h(x, y, 77));
  }
  return D;
}
