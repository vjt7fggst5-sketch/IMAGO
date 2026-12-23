// Энергия IMAGO: все светящиеся эффекты боя одним способом. Каждый кадр эффект «рисует» себя в общий буфер (Batch) ленточками,
// гранями и пятнами, а один шейдер придаёт им вид по номеру kind: рваная молния с нитями, вспышка, дым, волна, трещины, руны, кристалл.
// Здесь нет three.js: тот же расчёт переписан в Unity (Scripts/Rendering/Energy.cs, ImagoEnergy.shader) — меняешь тут, меняй и там.
// Эффекты зависят только от времени t и зерна seed, поэтому их можно остановить и отмотать.
export const K = {BOLT: 0, GLOW: 1, FLASH: 2, SMOKE: 3, RING: 4, CRACK: 5, RUNE: 6, CRYSTAL: 7, PLUS: 8, SPARK: 9, SHELL: 10};
export const STRIDE = 16;      // x y z  u v  kind life seed power  A.rgb  B.rgb  alpha
const TAU = Math.PI * 2;

export const FRAG = `
  float eh(vec2 p){ vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031); q += dot(q, vec3(q.y, q.z, q.x) + 33.33); return fract((q.x + q.y) * q.z); }
  float en(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(eh(i), eh(i + vec2(1.0, 0.0)), u.x), mix(eh(i + vec2(0.0, 1.0)), eh(i + vec2(1.0, 1.0)), u.x), u.y); }
  float ef(vec2 p){ return en(p) * 0.55 + en(p * 2.13 + 7.1) * 0.30 + en(p * 4.31 + 3.7) * 0.15; }
  float eline(float d, float w){ return clamp(1.0 - abs(d) / w, 0.0, 1.0); }
  // результат: rgb уже умножен на прозрачность, a — сколько закрывает фон (0 — чистое свечение)
  vec4 energy(vec2 uv, vec4 P, vec3 A, vec3 B, float al, float T){
    float k = P.x, life = P.y, sd = P.z, pw = P.w; vec3 c = vec3(0.0, 0.0, 0.0); float a = 0.0;
    if (k < 0.5){                                       // молния: ядро блуждает поперёк ленты, рядом тонкие нити, края рваные; al — насколько темнит фон под собой, чтобы было видно и на светлом
      float u = uv.x, v = uv.y, w = (en(vec2(u * 5.0 + sd * 31.0, T * 13.0)) - 0.5) * 0.75;
      float w2 = (en(vec2(u * 8.0 - sd * 17.0, T * 19.0 + 5.0)) - 0.5) * 1.5;
      float n = ef(vec2(u * 3.2 + sd * 9.0, v * 1.6 + T * 5.0));
      float er = smoothstep(life - 0.12, life + 0.10, n * 0.86 + 0.10);
      float core = pow(eline(v - w, 0.20), 1.3), fil = pow(eline(v - w2, 0.10), 2.0) * 0.75;
      float halo = pow(max(0.0, 1.0 - abs(v)), 2.4) * (0.22 + 0.85 * n);
      c = (A * (core * 1.35 + fil * 0.8) + B * (halo * 0.95 + core * 0.4 + fil * 0.7)) * er; a = clamp(pow(max(0.0, 1.0 - abs(v)), 1.5) * er * al, 0.0, 1.0);
    } else if (k < 1.5){                                // свечение: горячая середина и мягкий ореол
      float r = length(uv), h = max(0.0, 1.0 - r); c = B * pow(h, 2.6) * 0.75 + A * pow(h, 9.0);
    } else if (k < 2.5){                                // вспышка: лучи разной длины
      float r = length(uv), an = atan(uv.y, uv.x) * 1.5915;
      float s1 = en(vec2(an * 1.0 + 50.0, sd * 13.0)), s2 = en(vec2(an * 2.6 + 90.0, sd * 29.0));
      float len = 0.16 + 0.84 * pow(s1, 2.2) * (0.55 + 0.45 * s2); float f = clamp(1.0 - r / len, 0.0, 1.0);
      float hot = pow(max(0.0, 1.0 - r * 1.9), 3.0); float q = clamp(1.0 - life, 0.0, 1.0);
      c = (A * (smoothstep(0.30, 0.95, f) + hot * 1.5) + B * f * 0.95) * q;
    } else if (k < 3.5){                                // дым и пламя: клубы, которые разъедает
      float r = length(uv); float n = ef(uv * 1.9 + vec2(sd * 23.0, sd * 11.0 - T * 0.35));
      float m = clamp((1.0 - r) * 1.7, 0.0, 1.0) * smoothstep(life - 0.16, life + 0.22, n * 0.9 + 0.08);
      float hot = smoothstep(0.50, 0.85, n) * (1.0 - life);
      vec3 q = mix(B, A, hot * clamp(pw, 0.0, 1.0)); float shade = 0.72 + 0.5 * en(uv * 3.1 + sd * 5.0) + uv.y * 0.14;
      a = m * al; c = q * shade * m * mix(1.0, al, step(0.001, al));
    } else if (k < 4.5){                                // волна: яркий рваный гребень, за ним тающий хвост (al — насколько он короткий)
      float r = length(uv), an = atan(uv.y, uv.x); vec2 dn = uv / max(r, 0.001);
      float n = ef(dn * 5.0 + sd * 7.0 + r * 2.0), e = 0.86 + (n - 0.5) * 0.14;
      float crest = eline(r - e, 0.055), tail = smoothstep(mix(0.30, 0.74, al), 0.86, r) * mix(1.0, 0.65, al) * step(r, e) * (0.35 + 0.9 * ef(dn * 9.0 + vec2(r * 7.0, sd * 3.0) - r * 3.0));
      float q = clamp(1.0 - life, 0.0, 1.0); c = (A * pow(crest, 1.6) * 1.2 + B * (tail * 0.8 + crest * 0.8)) * q * step(r, 1.0);
    } else if (k < 5.5){                                // трещины в полу: лучи от удара, раскалённые и остывающие
      float r = length(uv), an = atan(uv.y, uv.x); vec2 q = vec2(an * 1.2732, pow(r, 0.62) * 3.1) ; float n1 = en(uv * 3.0 + sd * 19.0) + 0.5 * en(uv * 7.0 + sd * 7.0);
      vec2 g = uv * (3.0 + sd * 1.5) + sd * 19.0; g += (en(g * 1.7) - 0.5) * 0.35; vec2 ci = floor(g), cf = fract(g); float f1 = 9.0, f2 = 9.0;   // ячейки камня: щель — где два ближайших центра одинаково близки
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){ vec2 o = vec2(float(x), float(y)); vec2 h = vec2(eh(ci + o), eh(ci + o + 37.0)); float d = length(o + h * 0.9 - cf); if (d < f1){ f2 = f1; f1 = d; } else if (d < f2) f2 = d; }
      float spoke = abs(fract(q.x * 0.875 + (n1 - 0.75) * 0.30 + sd) - 0.5) * 2.0; float wd = 0.085 * (1.0 - r) + 0.018;
      float cr = max(smoothstep(wd * 1.5, wd * 0.3, f2 - f1), smoothstep(1.0 - 0.10 * (1.0 - r) / max(r, 0.12), 1.0, spoke) * step(0.02, r));
      float edge = smoothstep(1.0, 0.62, r + (n1 - 0.75) * 0.35) * smoothstep(1.0, 0.88, r); cr *= edge; float heat = clamp(1.0 - life * 1.25, 0.0, 1.0);
      float gl = pow(max(0.0, 1.0 - r * 1.15), 2.0) * heat * heat; float dark = edge * (1.0 - r) * 0.55 * (1.0 - smoothstep(0.7, 1.0, life));
      c = (A * cr * pow(heat, 1.8) * 1.3 + B * cr * heat * 1.2 + B * gl * 0.35) * 1.0; a = max(cr * 0.85 * (1.0 - smoothstep(0.65, 1.0, life)), dark) * al;
    } else if (k < 6.5){                                // рунный круг: кольца, засечки, звезда; крутятся в разные стороны
      float r = length(uv), an = atan(uv.y, uv.x); float w = 0.012 + 0.004 * pw;
      float s = eline(r - 0.96, w * 1.4) + eline(r - 0.86, w) + eline(r - 0.55, w);
      float t1 = fract((an + T * 0.35) * 5.7296); s += step(0.86, r) * step(r, 0.96) * eline(t1 - 0.5, 0.14) * step(0.35, en(vec2(floor((an + T * 0.35) * 5.7296), sd * 9.0)));
      float t2 = an - T * 0.6; for (int i = 0; i < 2; i++){ float o = t2 + float(i) * 1.0472; float m = mod(o, 2.0944) - 1.0472; float d = r * cos(m) - 0.275; s += eline(d, w * 1.2) * step(r, 0.56); }
      float t3 = fract((an - T * 0.5) * 1.9099); s += eline(r - 0.70, 0.045) * step(0.16, t3) * step(t3, 0.42) * 0.8;
      float fl = 0.75 + 0.35 * en(vec2(an * 4.0, T * 3.0)); float fillv = pow(clamp(r, 0.0, 1.0), 3.0) * step(r, 0.96) * 0.16; float ap = smoothstep(0.0, 1.0, (1.0 - life) * 2.4 - r);
      c = (A * clamp(s, 0.0, 1.4) * 0.75 * fl + B * (clamp(s, 0.0, 1.2) * 0.8 + fillv)) * ap;
    } else if (k < 7.5){                                // кристалл: плоские грани, светлый край, внутри течёт энергия
      float rim = pow(1.0 - clamp(uv.x, 0.0, 1.0), 1.6); float n = ef(vec2(uv.y * 5.0 + sd * 7.0, T * 1.6 + uv.x * 2.0));
      float er = smoothstep(life - 0.10, life + 0.08, n * 0.9 + 0.08); float f = 0.30 + 0.70 * eh(vec2(floor(uv.x * 23.0), sd * 57.0));
      c = (B * (0.30 + 0.55 * f + 0.4 * n) + A * (rim * 0.85 + smoothstep(0.58, 0.82, n) * 0.6 * pw)) * er; a = al * er;
    } else if (k < 8.5){                                // плюс: гранёный, со светлой кромкой
      vec2 q = abs(uv); q = q.x > q.y ? q : vec2(q.y, q.x); float d = max(q.x - 0.78, q.y - 0.27); float m = smoothstep(0.03, -0.03, d);
      float ed = smoothstep(-0.13, -0.02, d) * m; float f = uv.x + uv.y > 0.0 ? 1.0 : 0.72; float g = pow(max(0.0, 1.0 - length(uv)), 2.0) * 0.5;
      float q2 = clamp(1.0 - life, 0.0, 1.0); c = (B * (m * f * 0.95 + g) + A * (ed * 0.9 + m * 0.18)) * q2;
    } else if (k < 9.5){                                // искра: горячая голова, тонкий хвост
      float u = clamp(uv.x, 0.0, 1.0), w = eline(uv.y, 0.15 + 0.85 * u); c = (A * pow(w, 2.0) * pow(u, 3.0) * 1.4 + B * w * u) * clamp(1.0 - life, 0.0, 1.0);
    } else {                                            // оболочка: полосы звука по сфере, видна по краю
      float rim = pow(1.0 - clamp(uv.x, 0.0, 1.0), 2.2); float n = ef(vec2(uv.y * 4.0 + sd * 5.0, T * 2.4)); float bd = pow(abs(sin(uv.y * 26.0 + n * 5.0 - T * 9.0)), 6.0);
      float q = clamp(1.0 - life, 0.0, 1.0); float er = smoothstep(life - 0.2, life + 0.15, n + 0.12); c = (B * (rim * 1.25 + bd * 0.30 * (0.35 + rim)) + A * pow(rim, 3.0) * 0.8) * q * er;
    }
    return vec4(c * (k > 2.5 && k < 3.5 ? 1.0 : pw), a);
  }`;

// ---------------------------------------------------------------- числа и векторы
export const rnd = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, sm = x => { x = cl(x); return x * x * (3 - 2 * x); };
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, lerp = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const basis = d => { const x = norm(Math.abs(d[1]) > 0.94 ? cross([1, 0, 0], d) : cross([0, 1, 0], d)); return [x, cross(d, x), d]; };       // x, y, z = d
const at = (o, b, x, y, z) => [o[0] + b[0][0] * x + b[1][0] * y + b[2][0] * z, o[1] + b[0][1] * x + b[1][1] * y + b[2][1] * z, o[2] + b[0][2] * x + b[1][2] * y + b[2][2] * z];
const sph = (s, i) => { const z = rnd(s + i * 3.17) * 2 - 1, a = rnd(s + i * 5.31 + 0.5) * TAU, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), z, r * Math.sin(a)]; };

// ---------------------------------------------------------------- буфер
export class Batch {
  constructor(max = 24000){ this.max = max; this.data = new Float32Array(max * STRIDE); this.n = 0; this.cam = [0, 0, 1]; this.right = [1, 0, 0]; this.up = [0, 1, 0]; this.lamps = []; this.nl = 0; this.dark = false; }
  begin(cam, right, up){ this.n = 0; this.nl = 0; this.dark = false; this.cam = cam; this.right = right; this.up = up; }
  v(p, u, w, kind, life, seed, pow, A, B, al){
    if (this.n >= this.max) return; const d = this.data, o = this.n++ * STRIDE;
    d[o] = p[0]; d[o + 1] = p[1]; d[o + 2] = p[2]; d[o + 3] = u; d[o + 4] = w; d[o + 5] = kind; d[o + 6] = life; d[o + 7] = seed; d[o + 8] = pow;
    d[o + 9] = A[0]; d[o + 10] = A[1]; d[o + 11] = A[2]; d[o + 12] = B[0]; d[o + 13] = B[1]; d[o + 14] = B[2]; d[o + 15] = al;
  }
  quad(a, b, c, d, kind, life, seed, pow, A, B, al = 0){
    const q = [[a, -1, -1], [b, -1, 1], [c, 1, 1], [a, -1, -1], [c, 1, 1], [d, 1, -1]]; for (const [p, u, w] of q) this.v(p, u, w, kind, life, seed, pow, A, B, al);
  }
  /** Лампочка: свет этого эффекта ляжет на стены, пол и врагов (js/map/glow.js). size — размер вспышки в метрах, k — сила. */
  lit(p, size, k, C){
    if (k < 0.05) return; const r = Math.min(19, 2.6 + size * 2.5), L = this.lamps;
    for (let i = 0; i < this.nl; i++){ const l = L[i], x = l.x - p[0], y = l.y - p[1], z = l.z - p[2]; if (x * x + y * y + z * z < 1.7){ const q = k * r * r > l.k * l.r * l.r ? 0.7 : 0.3; for (let j = 0; j < 3; j++) l.c[j] += (C[j] - l.c[j]) * q; if (q > 0.5){ l.x = p[0]; l.y = p[1]; l.z = p[2]; } l.k = Math.max(l.k, k); l.r = Math.max(l.r, r); return; } }
    if (this.nl >= 48) return; const l = L[this.nl] || (L[this.nl] = {c: [0, 0, 0]}); this.nl++; l.x = p[0]; l.y = p[1]; l.z = p[2]; l.r = r; l.k = k; l.c[0] = C[0]; l.c[1] = C[1]; l.c[2] = C[2];
  }
  // пятно лицом к камере
  sprite(p, size, kind, life, seed, pow, A, B, al = 0, rot = 0){
    if ((kind === K.FLASH || kind === K.GLOW) && !this.dark) this.lit(p, size, kind === K.FLASH ? pow * (1 - life) * 1.15 : pow * 0.8, B);
    const h = size / 2, c = Math.cos(rot) * h, s = Math.sin(rot) * h, R = this.right, U = this.up;
    const x = [R[0] * c + U[0] * s, R[1] * c + U[1] * s, R[2] * c + U[2] * s], y = [U[0] * c - R[0] * s, U[1] * c - R[1] * s, U[2] * c - R[2] * s];
    this.quad(add(add(p, x, -1), y, -1), add(add(p, x, -1), y), add(add(p, x), y), add(add(p, x), y, -1), kind, life, seed, pow, A, B, al);
  }
  // пятно на плоскости (пол): n — нормаль
  decal(p, r, kind, life, seed, pow, A, B, al = 0, n = [0, 1, 0]){
    const b = basis(n), x = b[0].map(q => q * r), y = b[1].map(q => q * r);
    this.quad(add(add(p, x, -1), y, -1), add(add(p, x, -1), y), add(add(p, x), y), add(add(p, x), y, -1), kind, life, seed, pow, A, B, al);
  }
  // лента по точкам, всегда ребром от камеры: width(k 0..1) — полуширина
  ribbon(pts, width, kind, life, seed, pow, A, B, al = 0){
    let u = 0, pl = null, pr = null, pu = 0; const n = pts.length;
    for (let i = 0; i < n; i++){
      const p = pts[i], t = sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]), s = norm(cross(t, sub(this.cam, p))), w = width(i / (n - 1)); if (i) u += len(sub(p, pts[i - 1]));
      const l = add(p, s, -w), r = add(p, s, w);
      if (i){ this.v(pl, pu, -1, kind, life, seed, pow, A, B, al); this.v(pr, pu, 1, kind, life, seed, pow, A, B, al); this.v(r, u, 1, kind, life, seed, pow, A, B, al);
              this.v(pl, pu, -1, kind, life, seed, pow, A, B, al); this.v(r, u, 1, kind, life, seed, pow, A, B, al); this.v(l, u, -1, kind, life, seed, pow, A, B, al); }
      pl = l; pr = r; pu = u;
    }
  }
  spark(p, dir, l, w, life, A, B, pow = 1){          // штрих: p — голова
    const q = add(p, dir, -l), s = norm(cross(dir, sub(this.cam, p))), a = add(q, s, -w), b = add(q, s, w), c = add(p, s, w), d = add(p, s, -w), k = K.SPARK;
    this.v(a, 0, -1, k, life, 0, pow, A, B, 0); this.v(b, 0, 1, k, life, 0, pow, A, B, 0); this.v(c, 1, 1, k, life, 0, pow, A, B, 0);
    this.v(a, 0, -1, k, life, 0, pow, A, B, 0); this.v(c, 1, 1, k, life, 0, pow, A, B, 0); this.v(d, 1, -1, k, life, 0, pow, A, B, 0);
  }
  // гранёное тело: tris — плоский массив точек; f(p) → мир; у каждой грани свой «поворот к камере», свет плоский
  mesh(tris, f, kind, life, seed, pow, A, B, al = 0, smooth = false, ctr = null){
    for (let i = 0; i < tris.length; i += 9){
      const la = [tris[i], tris[i + 1], tris[i + 2]], lb = [tris[i + 3], tris[i + 4], tris[i + 5]], lc = [tris[i + 6], tris[i + 7], tris[i + 8]], P = [f(la), f(lb), f(lc)], L = [la, lb, lc];
      const n = norm(cross(sub(P[1], P[0]), sub(P[2], P[0])));
      for (let j = 0; j < 3; j++){ const vn = smooth && ctr ? norm(sub(P[j], ctr)) : n, e = norm(sub(this.cam, P[smooth ? j : 0])); this.v(P[j], Math.abs(dot(vn, e)), L[j][1], kind, life, seed, pow, A, B, al); }
    }
  }
}

// ---------------------------------------------------------------- тела
function ico(level){
  const g = (1 + Math.sqrt(5)) / 2, V = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(norm);
  const F = [0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1];
  let T = []; for (let i = 0; i < F.length; i += 3) T.push([V[F[i]], V[F[i + 1]], V[F[i + 2]]]);
  for (let l = 0; l < level; l++){ const N = []; for (const [a, b, c] of T){ const x = norm(add(a, b)), y = norm(add(b, c)), z = norm(add(c, a)); N.push([a, x, z], [x, b, y], [z, y, c], [x, y, z]); } T = N; }
  return T.flat(2);
}
const solid = (V, F) => F.flatMap(i => V[i]);
export const ICO0 = ico(0), ICO2 = ico(2), ICO3 = ico(3);
const OCTA = solid([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], [0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5]);
// наконечник стрелы: длинный четырёхгранный клинок с двумя оттянутыми назад зубьями (остриё +Z)
const HEAD = solid([[0, 0, 0.34], [0.062, 0, 0], [0, 0.026, 0.02], [-0.062, 0, 0], [0, -0.026, 0.02], [0.105, 0, -0.13], [-0.105, 0, -0.13], [0, 0, -0.06]],
  [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 1, 5, 2, 1, 4, 5, 3, 2, 6, 3, 6, 4, 2, 5, 7, 2, 7, 6, 4, 7, 5, 4, 6, 7]);

// ломаная молния: деление отрезка пополам со сдвигом
export function boltPath(a, b, seed, rough = 0.16, lv = 5){
  let P = [a, b], d = len(sub(b, a)) * rough, s = seed * 97.3;
  for (let l = 0; l < lv; l++){
    const N = [P[0]]; for (let i = 0; i < P.length - 1; i++){ const m = lerp(P[i], P[i + 1], 0.5 + (rnd(s += 1.37) - 0.5) * 0.3), r = sph(s, i); N.push(add(m, r, d * (0.35 + rnd(s + 0.7)) * 0.75), P[i + 1]); }
    P = N; d *= 0.52;
  }
  return P;
}
export const PAL = {                                  // пары: горячая середина, край
  storm: [[1, 0.97, 0.86], [1, 0.62, 0.16]], blood: [[1, 0.88, 0.80], [0.95, 0.10, 0.05]], psy: [[1, 0.80, 0.92], [0.80, 0.07, 0.30]],
  ice: [[0.88, 0.97, 1], [0.16, 0.52, 1]], life: [[0.93, 1, 0.82], [0.22, 0.85, 0.34]], ember: [[1, 0.90, 0.62], [1, 0.36, 0.08]], dust: [[0.80, 0.74, 0.68], [0.42, 0.37, 0.33]],
};
const Q0 = 0;

// ---------------------------------------------------------------- общие куски
export function sparks(b, p, n, t, dur, seed, cnt, v0, C, spread = 0.9, g = 11, w = 0.014, floor = -1e9){
  if (t < 0 || t > dur) return;
  for (let i = 0; i < cnt; i++){
    const lf = dur * (0.45 + 0.55 * rnd(seed + i * 1.7)); if (t > lf) continue;
    const d = norm(add(n, sph(seed + 3, i), spread)), v = v0 * (0.35 + 0.65 * rnd(seed + i * 2.9)), q = add(add(p, d, v * t * (1 - 0.35 * t / dur)), [0, -1, 0], g * t * t / 2);
    if (q[1] < floor) continue; const vel = add([d[0] * v, d[1] * v, d[2] * v], [0, -1, 0], g * t), s = len(vel) || 1;
    b.spark(q, [vel[0] / s, vel[1] / s, vel[2] / s], cl(s * 0.045, 0.05, 0.5), w * (1 - 0.5 * t / lf), Math.pow(t / lf, 2), C[0], C[1]);
  }
}
function smoke(b, p, t, dur, seed, cnt, r, C, al, up = 0.8, hot = 0, out = 1){
  if (t < 0 || t > dur) return;
  for (let i = 0; i < cnt; i++){ const a = i / cnt * TAU + rnd(seed + i) * 1.3, k = t / dur, q = [p[0] + Math.cos(a) * r * (0.35 + 0.9 * k) * out, p[1] + r * 0.25 + up * k * (0.5 + rnd(seed + i * 3)), p[2] + Math.sin(a) * r * (0.35 + 0.9 * k) * out];
    b.sprite(q, r * (0.9 + 1.5 * k) * (0.7 + 0.6 * rnd(seed + i * 5)), K.SMOKE, 0.12 + 0.85 * k, rnd(seed + i * 7), hot, C[0], C[1], al * (1 - k * 0.4) * Math.min(1, k * 5), rnd(seed + i) * 6); }
}

// ---------------------------------------------------------------- МОЛНИЯ МАГА. t < 0 — копится на пальце (−0.55…0), 0 — удар, живёт до 1.3 с
export function lightning(b, from, to, t, seed, C = PAL.storm, floorN = [0, 1, 0], scale = 1, thick = 1){
  const [A, B] = C, L = len(sub(to, from));
  if (t < 0 && t > -0.6){
    const k = sm((t + 0.6) / 0.6), st = Math.floor((t + 2) * 28);
    b.sprite(from, (0.35 + 0.75 * k) * scale, K.GLOW, 0, 0, 0.5 + 0.7 * k, A, B); b.sprite(from, (0.25 + 0.5 * k) * scale, K.FLASH, 0.25, rnd(st), 0.9 * k, A, B, 0, st);
    for (let i = 0; i < 6; i++){ if (rnd(st + i * 9) > 0.35 + 0.6 * k) continue; const e = add(from, sph(st, i), (0.16 + 0.42 * k * rnd(st + i)) * scale); b.ribbon(boltPath(from, e, st + i * 3.3, 0.30, 3), q => 0.045 * scale * (1 - 0.75 * q), K.BOLT, 0.05, rnd(st + i), 1, A, B); }
    for (let i = 0; i < 9; i++){ const u = (rnd(seed + i * 4) + t * 1.9 + 9) % 1, d = sph(seed + 5, i); b.spark(add(from, d, (1 - u) * 0.95 * scale), [-d[0], -d[1], -d[2]], 0.16 * scale, 0.010 * scale, 1 - u * k, A, B); }
    return;
  }
  if (t < 0 || t > 1.4) return;
  const ST = [0, 0.085, 0.16];                        // три удара подряд, каждый своей дорогой
  ST.forEach((s, j) => {                              // сначала мягкие подложки всех трёх, потом ядра — иначе подложка гасит чужое ядро
    const u = t - s, dur = j === 2 ? 0.34 : 0.13; if (u < 0 || u > dur) return; const lf = Math.pow(u / dur, 1.4), sd = seed + j * 13.7, P = boltPath(from, to, sd, 0.075), pw = j === 2 ? 1.15 : 0.9;
    b.ribbon(P.filter((_, i) => i % 4 === 0), q => 0.80 * scale * thick * (1 - 0.5 * lf) * Math.min(1, 0.30 + q * 2.2, 0.35 + (1 - q) * 3), K.BOLT, 0.25 + lf * 0.7, rnd(sd + 2), 0.38 * pw, B, B, 0.7);
  });
  ST.forEach((s, j) => {
    const u = t - s, dur = j === 2 ? 0.34 : 0.13; if (u < 0 || u > dur) return; const lf = Math.pow(u / dur, 1.4), sd = seed + j * 13.7, P = boltPath(from, to, sd, 0.075), pw = j === 2 ? 1.15 : 0.9;
    b.ribbon(P, q => (0.30 + 0.06 * Math.sin(q * 9 + sd)) * scale * thick * (1 - 0.35 * lf), K.BOLT, lf * 0.95, rnd(sd), pw, A, B);
    for (let i = 0; i < 7; i++){                       // ветви: уходят вбок по ходу и быстро тоньшают
      const id = 3 + Math.floor(rnd(sd + i * 5) * (P.length - 8)), dir = norm(add(norm(sub(to, from)), sph(sd, i), 0.95)), l = L * (0.09 + 0.17 * rnd(sd + i * 7)), Q = boltPath(P[id], add(P[id], dir, l), sd + i * 2.1, 0.20, 4);
      b.ribbon(Q, q => 0.15 * scale * thick * (1 - q) + 0.012, K.BOLT, Math.min(1, lf * 1.15 + 0.03), rnd(sd + i), 0.95, A, B);
    }
  });
  if (t < 0.16){ const k = t / 0.16; b.sprite(from, (0.7 + 0.8 * k) * scale, K.FLASH, k, rnd(seed), 1.2, A, B, 0, seed); b.sprite(from, 1.3 * scale, K.GLOW, 0, 0, 1 - k, A, B); }
  // место удара
  const g = add(to, floorN, 0.02);
  b.decal(g, 1.75 * scale, K.CRACK, cl(t / 1.35), 0.2 + rnd(seed) * 0.6, 1, A, B, 0.9, floorN);
  if (t < 0.5) b.decal(add(to, floorN, 0.05), (0.4 + 3.0 * (1 - Math.pow(1 - t / 0.5, 2.6))) * scale, K.RING, sm(t / 0.5), rnd(seed), 1.1, A, B, 0, floorN);
  if (t < 0.32){ const k = t / 0.32, f = 0.75 + 0.25 * Math.sin(t * 130); b.sprite(add(to, floorN, 0.25 * scale), (2.6 + 1.2 * k) * scale, K.FLASH, k, rnd(seed + Math.floor(t * 30)), 1.25 * f, A, B, 0, seed * 3); b.sprite(add(to, floorN, 0.3 * scale), 4.2 * scale, K.GLOW, 0, 0, (1 - k) * 0.95, A, B); }
  sparks(b, add(to, floorN, 0.08), floorN, t, 0.85, seed + 40, 34, 7.5 * scale, C, 0.85, 12, 0.020 * scale, to[1] - 0.02); smoke(b, to, t - 0.05, 1.2, seed + 7, 7, 0.62 * scale, PAL.dust, 0.42, 0.9);
}

// ---------------------------------------------------------------- СТРЕЛА ЛУЧНИКА. nock — хвост, dir, l — длина; k — натяжение 0..1; flying — летит (хвост пламени), age — сколько летит
export function arrow(b, nock, dir, l, t, k, seed = 1, flying = false, age = 0, C = PAL.blood, fade = 1, big = 1){   // big — толще и ярче (в игре она летит издалека)
  if (k <= 0.01) return; const [A, B] = C, bs = basis(dir), w = (0.55 + 0.45 * k) * 1.55 * big, tip = add(nock, dir, l);
  const line = []; for (let i = 0; i <= 10; i++) line.push(add(nock, dir, l * i / 10));
  b.ribbon(line, q => 0.050 * w * (0.7 + 0.3 * q), K.BOLT, 1 - fade * 0.97, seed * 0.37, 1.25 * k * fade, A, B);
  for (let h = 0; h < 3; h++){                         // три жгута обвивают древко
    const H = []; for (let i = 0; i <= 22; i++){ const q = i / 22, a = q * 13 + h * TAU / 3 - t * 16, r = (0.052 - 0.030 * q) * (1 + 0.35 * Math.sin(q * 9 - t * 11)) * w; H.push(at(nock, bs, Math.cos(a) * r, Math.sin(a) * r, l * q)); }
    b.ribbon(H, q => 0.016 * w * (0.4 + 0.6 * q), K.BOLT, 1 - fade * 0.95, 0.2 + h * 0.31, 0.95 * k * fade, A, B);
  }
  const hs = (0.95 + 0.85 * k) * big, sp = t * (flying ? 9 : 2.2), cs = Math.cos(sp), sn = Math.sin(sp);
  b.mesh(HEAD, p => at(tip, bs, (p[0] * cs - p[1] * sn) * hs, (p[0] * sn + p[1] * cs) * hs, (p[2] - 0.05) * hs), K.CRYSTAL, 1 - fade, seed * 0.11, 1.15 * (0.4 + 0.6 * k), A, B, 0.55 * fade);
  b.sprite(tip, (0.42 + 0.35 * k) * big * (0.92 + 0.08 * Math.sin(t * 47)), K.GLOW, 0, 0, 0.75 * k * fade, A, B);
  for (let f = 0; f < 3; f++){                         // оперение — языки пламени назад
    const a = f * TAU / 3 + sp * 0.5, c = Math.cos(a), s = Math.sin(a), F = []; for (let i = 0; i <= 6; i++){ const q = i / 6, o = (0.03 + 0.13 * Math.sin(q * 2.4)) * w * (1 + 0.2 * Math.sin(t * 31 + f * 2 + q * 5)); F.push(at(nock, bs, c * o, s * o, l * 0.20 - q * (flying ? 0.75 : 0.34) * w)); }
    b.ribbon(F, q => 0.055 * w * (1 - q) + 0.004, K.BOLT, 1 - fade * 0.93, 0.6 + f * 0.17, 0.9 * k * fade, A, B);
  }
  if (!flying){                                        // пока тянет — искры сходятся к наконечнику
    for (let i = 0; i < 10; i++){ const u = (rnd(seed + i * 3.1) + t * 1.6) % 1, d = sph(seed, i); b.spark(add(tip, d, (1 - u) * 0.75), [-d[0], -d[1], -d[2]], 0.13, 0.009, 1 - u * k, A, B); }
    return;
  }
  const tl = Math.min(5.5, age * 38 * 0.75);           // хвост: лента, которую разъедает, и отлетающие угли
  if (tl > 0.3){
    const T = []; for (let i = 0; i <= 16; i++){ const q = i / 16, a = q * 7 - t * 21; T.push(at(nock, bs, Math.cos(a) * 0.05 * q, Math.sin(a) * 0.05 * q, -tl * q)); }
    b.sprite(tip, 1.7 * big, K.GLOW, 0, 0, 0.55 * fade, B, B); b.ribbon(T, q => 0.17 * big * (1 - q * 0.72), K.BOLT, 0.35 + 0.65 * (1 - fade), rnd(seed), 0.62 * fade, B, B, 0.7 * fade); b.ribbon(T, q => 0.065 * big * (1 - q), K.BOLT, 0.12 + 0.88 * (1 - fade), rnd(seed + 4), 1.0 * fade, A, B);
    for (let i = 0; i < 14; i++){ const u = (rnd(seed + i * 1.3) + t * 2.6) % 1, d = sph(seed + 8, i); b.spark(add(add(nock, dir, -tl * u), d, 0.06 + 0.34 * u), norm(add(dir, d, 0.35)), 0.20 * (1 - u), 0.011, u + (1 - fade), A, B); }
  }
}
// попадание стрелы: вспышка, волна, осколки света
export function arrowHit(b, p, n, t, seed, C = PAL.blood){
  if (t < 0 || t > 0.6) return; const [A, B] = C;
  if (t < 0.2) b.sprite(p, 1.5 + 3 * t, K.FLASH, t / 0.2, rnd(seed), 1.2, A, B, 0, seed); if (t < 0.35) b.decal(add(p, n, 0.03), 0.3 + 3.2 * t, K.RING, t / 0.35, rnd(seed), 1, A, B, 0, n);
  b.decal(add(p, n, 0.02), 0.65, K.CRACK, t / 0.6, 0.4, 1, A, B, 0.6, n); sparks(b, add(p, n, 0.05), n, t, 0.6, seed, 16, 6, C, 0.8);
}

// ---------------------------------------------------------------- ПАСТЫРЬ: пальцы к вискам. head — центр головы, tips — кончики пальцев, k — сила 0..1
export function psy(b, head, tips, k, t, r = 0.34, C = PAL.psy){
  if (k <= 0.01) return; const [A, B] = C, st = Math.floor(t * 22);
  tips.forEach((p, i) => {
    const d = norm(sub(p, head)), e = add(head, d, r * 0.72);          // дуги бьют из пальцев в висок
    for (let j = 0; j < 3; j++) b.ribbon(boltPath(p, add(e, sph(st, j + i * 4), r * 0.28), st + j * 5 + i, 0.30, 4), q => 0.050 * (1 - 0.5 * q), K.BOLT, 0.08, rnd(st + j), k, A, B);
    b.sprite(p, 0.40 * k, K.GLOW, 0, 0, 0.9 * k, A, B); b.sprite(p, 0.34 * k, K.FLASH, 0.2, rnd(st + i), k, A, B, 0, st);
  });
  for (let i = 0; i < 6; i++){                          // «вены» мысли ползают по черепу
    const s = Math.floor(t * 9 + i * 0.37), a = sph(s, i), c = norm(add(a, sph(s + 3, i), 0.9)), P = []; for (let q = 0; q <= 7; q++){ const m = norm(lerp(a, c, q / 7)); P.push(add(head, m, r * (1.03 + 0.07 * rnd(s + q)))); }
    b.ribbon(P, q => 0.030 * Math.sin(Math.PI * cl(q, 0.04, 0.96)), K.BOLT, 0.15, rnd(s + i), 0.95 * k, A, B);
  }
  for (let i = 0; i < 3; i++){                          // оболочки звука расходятся от головы одна за другой
    const u = (t * 0.85 + i / 3) % 1, R = r * (1.15 + 3.6 * u); b.mesh(ICO2, p => add(head, p, R), K.SHELL, 0.15 + 0.85 * u, i * 0.31, 0.62 * k, A, B, 0, true, head);
  }
  b.sprite(head, r * 6.5, K.GLOW, 0, 0, 0.42 * k * (0.85 + 0.15 * Math.sin(t * 26)), B, B);
  for (let i = 0; i < 14; i++){ const u = (rnd(i * 2.3) + t * 0.9) % 1, d = sph(77, i), R = r * (5.2 - 4.2 * u); b.spark(add(head, d, R), [-d[0], -d[1], -d[2]], 0.22 * u + 0.05, 0.010, 1 - u * k, A, B); }
}
// крик: удар волной во все стороны (t от начала, ~0.8 с)
export function scream(b, head, floorY, t, R = 7, C = PAL.psy){
  if (t < 0 || t > 0.85) return; const [A, B] = C;
  for (let i = 0; i < 3; i++){ const u = (t - i * 0.09) / 0.6; if (u > 0 && u < 1){ const r = R * (1 - Math.pow(1 - u, 2.2)); b.mesh(ICO3, p => add(head, p, 0.3 + r * 0.7), K.SHELL, u, i * 0.4, 0.46, A, B, 0, true, head); b.decal([head[0], floorY + 0.03 + i * 0.01, head[2]], 0.5 + r * 1.15, K.RING, u, i * 0.3, 0.85 - i * 0.2, A, B, 0.85); } }
  if (t < 0.22) b.sprite(head, 2.2 + 5 * t, K.FLASH, t / 0.22, 0.37, 1.25, A, B, 0, 1);
}
// сгусток с пальца: гранёное ядро, оболочка, осколки на орбите, щупальца. k — вырос ли, vel — направление полёта (null — ещё на пальце)
export function orb(b, p, t, k, vel = null, seed = 1, C = PAL.psy){
  if (k <= 0.01) return; const [A, B] = C, a1 = t * 3.1, a2 = t * 1.9, c1 = Math.cos(a1), s1 = Math.sin(a1), c2 = Math.cos(a2), s2 = Math.sin(a2), pu = 1 + 0.10 * Math.sin(t * 17), st = Math.floor(t * 20);
  const rot = q => { const x = q[0] * c1 + q[2] * s1, z = -q[0] * s1 + q[2] * c1; return [x, q[1] * c2 - z * s2, q[1] * s2 + z * c2]; };
  b.mesh(ICO0, q => add(p, rot(q), 0.155 * k * pu), K.CRYSTAL, 0, seed * 0.3, 1.2, A, B, 0.85); b.mesh(ICO2, q => add(p, rot(q), 0.30 * k), K.SHELL, 0.25, seed * 0.2, 0.95, A, B, 0, true, p);
  for (let i = 0; i < 6; i++){ const a = t * (3.4 + i * 0.35) + i * TAU / 6, ti = i * 1.1, o = [Math.cos(a) * 0.40, Math.sin(a) * Math.sin(ti) * 0.36, Math.sin(a) * Math.cos(ti) * 0.40], c = add(p, o, k), z = 0.030 + 0.022 * rnd(seed + i); b.mesh(OCTA, q => add(c, rot([q[0] * z, q[1] * z * 1.9, q[2] * z]), k), K.CRYSTAL, 0, i * 0.17, 1.1, A, B, 0.8); }
  for (let i = 0; i < 5; i++){ if (rnd(st + i * 3) > 0.6) continue; b.ribbon(boltPath(add(p, sph(st, i), 0.12 * k), add(p, sph(st + 2, i), 0.55 * k), st + i, 0.32, 3), q => 0.034 * (1 - q) + 0.004, K.BOLT, 0.1, rnd(st + i), 0.95, A, B); }
  b.sprite(p, 1.25 * k * pu, K.GLOW, 0, 0, 0.7, A, B);
  if (vel){ const d = norm(vel), bs = basis(d); for (let j = 0; j < 3; j++){ const T = []; for (let i = 0; i <= 14; i++){ const q = i / 14, a = q * 6 + j * TAU / 3 - t * 9; T.push(at(p, bs, Math.cos(a) * 0.20 * Math.sin(q * 2.6), Math.sin(a) * 0.20 * Math.sin(q * 2.6), -1.9 * q)); } b.ribbon(T, q => 0.075 * (1 - q), K.BOLT, 0.30, j * 0.3, 0.8, A, B); }
    for (let i = 0; i < 10; i++){ const u = (rnd(seed + i * 1.9) + t * 1.7) % 1, q = sph(seed, i); b.spark(add(add(p, d, -1.7 * u), q, 0.10 + 0.25 * u), d, 0.16 * (1 - u), 0.012, u, A, B); } }
}
// рука вверх: из земли бьют кроваво-красные трещины и столбы — оттуда лезут Послушники
export function summon(b, p, t, dur, seed, C = PAL.blood){
  if (t < 0 || t > dur) return; const [A, B] = C, k = sm(t / 0.35) * (1 - sm((t - dur + 0.5) / 0.5)), u = t / dur;
  b.decal([p[0], p[1] + 0.02, p[2]], 1.35, K.CRACK, 0.1 + 0.85 * sm((u - 0.45) / 0.55), 0.3 + rnd(seed) * 0.5, k, A, B, 0.9); b.decal([p[0], p[1] + 0.03, p[2]], 1.15, K.RUNE, 1 - k, rnd(seed), 0.8 * k, A, B);
  for (let i = 0; i < 6; i++){ const a = i * TAU / 6 + rnd(seed + i), r = 0.35 + 0.5 * rnd(seed + i * 3), q = [p[0] + Math.cos(a) * r, p[1], p[2] + Math.sin(a) * r], h = (0.7 + 1.3 * rnd(seed + i * 5)) * k, st = Math.floor(t * 12 + i); b.ribbon(boltPath(q, [q[0] + 0.15 * (rnd(st) - 0.5), q[1] + h, q[2] + 0.15 * (rnd(st + 1) - 0.5)], st + i, 0.12, 3), w => 0.10 * (1 - w) + 0.01, K.BOLT, 0.22, rnd(st), 0.95 * k, A, B); }
  for (let i = 0; i < 12; i++){ const v = (rnd(seed + i * 2) + t * 0.9) % 1, a = rnd(seed + i) * TAU, r = 0.9 * rnd(seed + i * 7); b.spark([p[0] + Math.cos(a) * r, p[1] + 1.6 * v, p[2] + Math.sin(a) * r], [0, 1, 0], 0.16, 0.012, 1 - k * (1 - v), A, B); }
}

// ---------------------------------------------------------------- ЛЕЧЕНИЕ МАГА: рунный круг, спирали, гранёные плюсы
// Появление врага из магии (волны): круг рисуется → сходятся искры, бьют разряды → столб света, враг встаёт из круга → всё гаснет.
// t — с начала (тело выходит с PORTAL_OUT), size — радиус круга, h — рост врага. Вдали рисуется проще: виден только круг и столб.
export const PORTAL_T = 2.0, PORTAL_OUT = 0.75;
export function portal(b, p, t, size, h, seed, C = PAL.blood){
  if (t < 0 || t > PORTAL_T) return; const [A, B] = C, UP = [0, 1, 0], out = PORTAL_OUT, far = len(sub(p, b.cam)), P = y => [p[0], p[1] + y, p[2]];
  const grow = sm(t / 0.5), gone = 1 - sm((t - 1.35) / 0.6), k = grow * gone, u = (t - out) / 0.6, r = size;
  b.decal(P(0.04), r, K.RUNE, 1 - k, 0.2 + rnd(seed) * 0.6, 1.25 * k, A, B); b.decal(P(0.03), r * 1.35, K.GLOW, 0, 0, 0.75 * k, B, B);
  // столб света: вспыхивает в миг выхода, тает вверх; виден через всю карту
  const ck = t < out ? 0.35 * sm((t - 0.25) / 0.5) : Math.pow(1 - cl((t - out) / 0.95), 1.6), H = (h * 1.6 + 5 + Math.min(16, far * 0.16)) * (0.6 + 0.4 * sm(t / out));
  if (ck > 0.01){
    const w = Math.max(r, far * 0.022) * (t < out ? 0.30 : 0.62 - 0.34 * cl(u)), col = []; for (let i = 0; i <= 10; i++) col.push(P(0.05 + H * i / 10));
    b.ribbon(col, q => w * (1 - 0.75 * q) + 0.02, K.BOLT, 0.10 + 0.55 * (1 - ck), rnd(seed), 0.85 * ck, A, B, 0.45 * ck); b.ribbon(col, q => w * 2.1 * (1 - 0.8 * q) + 0.03, K.BOLT, 0.30, rnd(seed + 2), 0.38 * ck, B, B);
  }
  if (far > 95) return;
  b.decal(P(0.02), r * 1.12, K.CRACK, cl(0.08 + t / PORTAL_T * 0.92), 0.2 + rnd(seed) * 0.6, k, A, B, 0.85);
  // две спирали поднимаются вокруг тела
  if (t > 0.2) for (let j = 0; j < 2; j++){ const T = [], hk = h * 1.15 * sm((t - 0.2) / 0.9); for (let i = 0; i <= 18; i++){ const q = i / 18, a = q * 6.5 + j * Math.PI + t * 5.5, rr = r * (0.92 - 0.35 * q); T.push([p[0] + Math.cos(a) * rr, p[1] + 0.05 + hk * q, p[2] + Math.sin(a) * rr]); }
    b.ribbon(T, q => (0.05 + 0.05 * r) * Math.sin(Math.PI * cl(q * 0.93 + 0.05)), K.BOLT, 0.15 + 0.7 * (1 - gone), j * 0.37, 0.95 * k, A, B); }
  // разряды по краю круга
  const st = Math.floor(t * 14); if (t < 1.25) for (let i = 0; i < 5; i++){ if (rnd(st + i * 7 + seed) > 0.62) continue; const a = i * TAU / 5 + rnd(seed + i), e = a + 0.5 + rnd(st + i) * 0.9, hh = h * (0.25 + 0.75 * rnd(st * 1.7 + i)) * sm(t / 0.6);
    b.ribbon(boltPath([p[0] + Math.cos(a) * r, p[1] + 0.03, p[2] + Math.sin(a) * r], [p[0] + Math.cos(e) * r * 0.5, p[1] + hh, p[2] + Math.sin(e) * r * 0.5], st + i * 3.1 + seed, 0.20, 4), q => 0.075 * (1 - 0.8 * q), K.BOLT, 0.08, rnd(st + i), 1.0 * k, A, B); }
  // искры сходятся к кругу, потом бьют вверх
  if (t < out) for (let i = 0; i < 16; i++){ const v = (rnd(seed + i * 2.3) + t * 1.5) % 1, d = sph(seed + 2, i), y = Math.abs(d[1]); b.spark([p[0] + d[0] * r * 2.4 * (1 - v), p[1] + 0.1 + y * h * 0.8 * (1 - v), p[2] + d[2] * r * 2.4 * (1 - v)], norm([-d[0], -y * 0.4, -d[2]]), 0.30, 0.014, 1 - v * k, A, B); }
  else {
    const v = t - out;
    if (v < 0.20) b.sprite(P(h * 0.35), (2.2 + 6 * v) * r, K.FLASH, v / 0.20, rnd(seed), 1.1, A, B, 0, seed);
    if (v < 0.45) b.decal(P(0.07), r * (0.8 + 3.2 * (1 - Math.pow(1 - v / 0.45, 2.4))), K.RING, v / 0.45, rnd(seed), 1.0, A, B, 0.6);
    sparks(b, P(0.1), UP, v, 0.8, seed + 9, 18, 4.5 + h * 1.4, C, 0.55, 9, 0.017); smoke(b, p, v, 1.1, seed + 4, 6, r * 0.7, PAL.dust, 0.42, 1.0);
  }
}
export function heal(b, p, t, k, R = 2.3, H = 2.6, C = PAL.life){
  if (k <= 0.01) return; const [A, B] = C;
  b.decal([p[0], p[1] + 0.03, p[2]], R, K.RUNE, 1 - k, 0.4, 0.95 * k, A, B); b.decal([p[0], p[1] + 0.02, p[2]], R * 1.25, K.GLOW, 0, 0, 0.35 * k, B, B);
  for (let j = 0; j < 3; j++){ const T = []; for (let i = 0; i <= 26; i++){ const q = i / 26, a = q * 5.2 + j * TAU / 3 + t * 1.5, r = R * 0.93 * (1 - 0.62 * q); T.push([p[0] + Math.cos(a) * r, p[1] + 0.05 + H * Math.pow(q, 1.15), p[2] + Math.sin(a) * r]); } b.ribbon(T, q => 0.15 * Math.sin(Math.PI * cl(q * 0.93 + 0.05)), K.BOLT, 0.18, j * 0.29, 0.85 * k, A, B); }
  for (let i = 0; i < 16; i++){ const u = (rnd(i * 3.3) + t * (0.38 + 0.14 * rnd(i))) % 1, a = rnd(i * 5.7) * TAU + t * 0.5, r = R * (0.25 + 0.65 * rnd(i * 1.9)), z = Math.sin(Math.PI * u); b.sprite([p[0] + Math.cos(a) * r, p[1] + 0.15 + H * 1.05 * u, p[2] + Math.sin(a) * r], (0.20 + 0.17 * rnd(i * 7.7)) * (0.6 + 0.4 * z), K.PLUS, 1 - z * k, 0, 1.05, A, B, 0, 0.18 * Math.sin(t * 2 + i)); }
  for (let i = 0; i < 14; i++){ const u = (rnd(i * 4.1) + t * 0.8) % 1, a = rnd(i * 2.2) * TAU, r = R * 0.95 * Math.sqrt(rnd(i * 6.1)); b.spark([p[0] + Math.cos(a) * r, p[1] + H * u, p[2] + Math.sin(a) * r], [0, 1, 0], 0.20, 0.011, 1 - Math.sin(Math.PI * u) * k, A, B); }
}
export function healLink(b, a, c, t, seed, C = PAL.life){   // луч от мага к раненому
  const P = [], d = sub(c, a), l = len(d), bs = basis(norm(d)); for (let i = 0; i <= 18; i++){ const q = i / 18, w = Math.sin(Math.PI * q) * 0.22, an = q * 7 - t * 8 + seed; P.push(at(a, bs, Math.cos(an) * w, Math.sin(an) * w + Math.sin(Math.PI * q) * l * 0.06, l * q)); }
  b.ribbon(P, () => 0.12, K.BOLT, 0.12, rnd(seed), 0.9, C[0], C[1]); b.sprite(c, 1.2, K.GLOW, 0, 0, 0.5, C[0], C[1]);
}

// ---------------------------------------------------------------- МАГИЧЕСКИЙ КУЛАК: tris — сетка кулака, f — в мир; hist — [точка…] от новой к старой
export function fist(b, tris, f, p, dir, t, size, hist, C = PAL.ice, fade = 1){
  const [A, B] = C, bs = basis(dir), st = Math.floor(t * 24);
  b.mesh(tris, f, K.CRYSTAL, 1 - fade, 0.3, 0.62, A, B, 0.35 * fade);
  b.sprite(p, size * 3.2, K.GLOW, 0, 0, 0.55 * fade, A, B); for (let i = 0; i < 4; i++) if (rnd(st + i) < 0.6) b.ribbon(boltPath(add(p, sph(st, i), size * 0.5), add(p, sph(st + 5, i), size * 1.15), st + i, 0.3, 3), q => 0.045 * size * 1.6 * (1 - q) + 0.004, K.BOLT, 0.1, rnd(st + i), fade, A, B);
  if (hist && hist.length > 2) for (let j = 0; j < 5; j++){ const a = j * TAU / 5 + 0.3, r = size * 0.42, T = hist.map((h, i) => { const q = i / (hist.length - 1); return at(h, bs, Math.cos(a + q * 1.6) * r * (1 - 0.6 * q), Math.sin(a + q * 1.6) * r * (1 - 0.6 * q), 0); }); b.ribbon(T, q => size * 0.17 * (1 - q), K.BOLT, 0.28 + 0.72 * (1 - fade), j * 0.21, 0.85 * fade, A, B); }
  for (let i = 0; i < 12; i++){ const u = (rnd(i * 2.7) + t * 2.1) % 1, d = sph(9, i); b.spark(add(add(p, dir, -size * 3.4 * u), d, size * (0.3 + 0.6 * u)), dir, 0.24 * (1 - u), 0.013, u + 1 - fade, A, B); }
}
export function burst(b, p, dir, t, r, C, seed = 1){         // запуск или разрыв: вспышка, кольцо поперёк полёта, искры
  if (t < 0 || t > 0.55) return; const [A, B] = C; if (t < 0.2) b.sprite(p, r * (1.4 + 5 * t), K.FLASH, t / 0.2, rnd(seed), 1.2, A, B, 0, seed);
  if (t < 0.4) b.decal(p, r * (0.4 + 4.2 * (1 - Math.pow(1 - t / 0.4, 2.4))), K.RING, t / 0.4, rnd(seed), 1, A, B, 0, dir); sparks(b, p, dir, t, 0.55, seed, 18, 5.5 * Math.sqrt(r), C, 1.0, 6);
}

// ---------------------------------------------------------------- УДАР ОБ ПОЛ (Агнец, удар вниз героя): трещины, каменная волна, пыль. R — докуда идёт волна
export function slam(b, p, t, R, dur, seed = 1, C = PAL.ember, size = 1){
  if (t < 0 || t > dur + 0.9) return; const [A, B] = C, u = t / dur;
  b.decal([p[0], p[1] + 0.02, p[2]], 2.4 * size, K.CRACK, cl(t / (dur + 0.8)), 0.25 + rnd(seed) * 0.4, 0.85, A, B, 0.9);
  if (u < 1){ const r = Math.max(0.3, R * u); b.decal([p[0], p[1] + 0.05, p[2]], r / 0.86, K.RING, u * u, rnd(seed), 0.9, A, B, cl(r / 5));
    const n = 26; for (let i = 0; i < n; i++){ const a = i / n * TAU + rnd(seed + i) * 0.2, q = rnd(seed + i * 3); b.sprite([p[0] + Math.cos(a) * r * 0.97, p[1] + 0.16 * size + 0.22 * q, p[2] + Math.sin(a) * r * 0.97], (0.55 + 0.6 * q + 0.7 * u) * size, K.SMOKE, 0.12 + 0.75 * u, rnd(seed + i * 5), 0, PAL.dust[0], PAL.dust[1], 0.55 * (1 - u * 0.6), a); } }
  if (t < 0.22) b.sprite([p[0], p[1] + 0.25, p[2]], (2.2 + 5 * t) * size, K.FLASH, t / 0.22, rnd(seed), 1, A, B, 0, seed); sparks(b, [p[0], p[1] + 0.1, p[2]], [0, 1, 0], t, 0.9, seed, 26, 7 * size, C, 0.9, 12, 0.02, p[1]); smoke(b, p, t, 1.1, seed + 3, 9, 0.95 * size, PAL.dust, 0.5, 1.2);
}

// ---------------------------------------------------------------- ДУЛО: вспышка и языки пламени вперёд (t 0…0.06)
export function muzzle(b, p, dir, seed, size = 1, C = PAL.ember, near = 0){     // near > 0 — вид от первого лица: ядро рисуется ближе к камере, поверх стволов
  const [A, B] = C, bs = basis(dir), v = sub(p, b.cam), z = Math.abs(dot(v, cross(b.right, b.up))), k = near && z > near ? near / z : 1, c = add(b.cam, v, k); if (near){ b.lit(add(p, dir, 0.6), 1.6 + 1.5 * size, 1.0, B); b.dark = true; }
  b.sprite(add(c, dir, 0.03 * size * k), (0.42 + 0.22 * rnd(seed)) * size * k, K.FLASH, 0.05, rnd(seed), 1.25, A, B, 0, seed * 7); b.sprite(c, 0.85 * size * k, K.GLOW, 0, 0, 0.55, A, B);
  for (let i = 0; i < 5; i++){ const a = i * TAU / 5 + rnd(seed) * 6, l = (i ? 0.16 + 0.16 * rnd(seed + i) : 0.42) * size, o = i ? 0.75 : 0, d = norm([bs[2][0] + (bs[0][0] * Math.cos(a) + bs[1][0] * Math.sin(a)) * o, bs[2][1] + (bs[0][1] * Math.cos(a) + bs[1][1] * Math.sin(a)) * o, bs[2][2] + (bs[0][2] * Math.cos(a) + bs[1][2] * Math.sin(a)) * o]); b.ribbon([p, add(p, d, l * 0.35), add(p, d, l * 0.7), add(p, d, l)], q => 0.085 * size * (1 - q) * (0.4 + 1.6 * q) + 0.004, K.BOLT, 0.05, rnd(seed + i), 1, A, B); }
  b.dark = false;
}
// сопло: пламя рывка. dir — куда бьёт струя
export function jet(b, p, dir, t, k, size = 1, C = PAL.ember){
  if (k <= 0.02) return; const [A, B] = C, bs = basis(dir); for (let j = 0; j < 3; j++){ const P = []; for (let i = 0; i <= 6; i++){ const q = i / 6, w = 0.05 * q * Math.sin(t * 40 + j * 2 + q * 6); P.push(at(p, bs, w, w * 0.7 * (j - 1), 0.75 * size * k * q * (1 - 0.15 * j))); } b.ribbon(P, q => (0.19 - 0.035 * j) * size * (1 - q) * (0.6 + q), K.BOLT, 0.10, j * 0.3 + Math.floor(t * 30) * 0.13 % 1, k, A, B); }
  b.sprite(p, 0.55 * size * k, K.GLOW, 0, 0, 0.8 * k, A, B); for (let i = 0; i < 6; i++){ const u = (rnd(i) + t * 5) % 1, d = sph(3, i); b.spark(add(add(p, dir, 0.9 * size * u), d, 0.12 * u), dir, 0.14, 0.010, u, A, B, k); }
}
