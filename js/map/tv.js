// Телевизоры города: сплошное гнутое стекло, картинка в два слоя (сцена глубже, надписи на стекле), живые передачи, помехи, трещины от пуль и погасшие экраны.
// Где какой экран — arena/tv.bin (arena/tvset.py, kit.export_tv); передачи — arena/tv.webp (стенд /home/claude/tv); рисунок трещин общий с окнами (arena/frac-*.webp). Тот же расчёт в Unity — ImagoTv.shader и CityTv.cs.
import * as THREE from 'three';
import {PROBE_GLSL, probeU} from './probes.js';
import {fracU} from './frac.js';
export {parseTv} from './tvdata.js';
export const SAG = 0.030;                                              // насколько края гнутого экрана ближе к зрителю, доля ширины (= arena/tvset.py)
const VERT = `
  attribute vec3 c0, c1, c2, c3; attribute vec4 iL, iS, iA, iB, iC, iD; uniform vec2 uSnap;
  varying vec3 vW; varying float vD; varying vec2 vQ; flat varying vec3 fX, fY, fL; flat varying vec4 fS, fA, fB, fC, fD; flat varying vec3 fZ;
  void main(){
    vec2 q = position.xy; vec3 U = (c3 - c0 + c2 - c1) * 0.5, V = (c1 - c0 + c2 - c3) * 0.5; float w = length(U), h = length(V), c = q.x * 2.0 - 1.0; fX = U / w; fY = V / h; fZ = vec3(w, h, iL.a > 0.5 ? 0.0 : w * ${(SAG * .985).toFixed(5)}); vec3 N = normalize(cross(fX, fY)), p = mix(mix(c0, c3, q.x), mix(c1, c2, q.x), q.y) - N * fZ.z * (1.0 - c * c);
    vec4 mv = viewMatrix * vec4(p, 1.0); vD = length(mv.xyz); vW = p - cameraPosition; vQ = q; fL = iL.rgb * 2.0; fS = iS; fA = iA; fB = iB; fC = iC; fD = iD; gl_Position = projectionMatrix * mv; if (uSnap.x > 0.0 && gl_Position.w > 0.0) gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;
  }`;
/** Общая часть с Unity: передачи. Все размеры — точки листа (экран 1024×576). */
export const SHOW_GLSL = `
  const vec2 SHEET = vec2(2048.0, 3584.0);
  float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
  float sq(float x){ return x * x; }                                   // не pow(x, 2): у Apple степень отрицательного числа — не число
  float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec4 cell(float k, vec2 p, vec2 gx, vec2 gy, float y0){ float m = clamp(max(length(gx), length(gy)) * 0.75, 0.75, 48.0); p = clamp(p, vec2(m), vec2(1024.0, 576.0) - m); return textureGrad(uTv, (vec2(mod(k, 2.0) * 1024.0, floor(k * 0.5) * 576.0 + y0) + p) / SHEET, gx / SHEET, gy / SHEET); }
  vec4 line(float x, float y, float y0, vec2 gx, vec2 gy){ return textureGrad(uTv, vec2(fract(x / 2048.0), (y0 + clamp(y, 1.5, 46.5)) / SHEET.y), gx / SHEET, gy / SHEET); }
  float sl(float x, float w, float s){ return x < s ? x : x > w - (1024.0 - s) ? x - w + 1024.0 : s; }      // широкий экран: левая часть у левого края, правая у правого, между ними тянется пустая полоска
  // m — метры от левого верхнего угла, d — сдвиг дальнего слоя (стекло толщиной в комнату), t — время, S — ширина и высота экрана
  vec3 show(float k, vec2 m, vec2 d, float t, vec2 S, vec2 mx, vec2 my){
    float A = S.x / S.y; vec3 c; vec4 u;
    if (k > 6.5){                                                      // нет сигнала: знак Альянса дышит в темноте
      vec2 p = m / S - 0.5; float s = 116.0 * 2.6 / S.y; vec2 q = (p * S) * s; c = mix(vec3(0.012, 0.030, 0.052), vec3(0.030, 0.075, 0.120), exp(-dot(p, p) * 7.0)); c *= 0.92 + 0.08 * sin(m.y / S.y * 260.0); c += vec3(0.05, 0.12, 0.17) * exp(-abs(fract(m.y / S.y * 0.6 - t * 0.11) - 0.5) * 60.0);
      if (abs(q.x) < 60.0 && abs(q.y) < 60.0){ u = cell(2.0, vec2(108.0, 118.0) + q, mx * s, my * s, 0.0); c = mix(c, vec3(0.36, 0.86, 1.0), smoothstep(0.35, 0.8, u.g) * u.a * (0.55 + 0.35 * sin(t * 1.7))); } return c;
    }
    if (k > 5.5){                                                      // длинная вывеска метро: шапка от щита
      float s = 121.0 / S.y, w = S.x * s; vec2 p = m * s; float x = p.x < w * 0.5 ? min(p.x, 345.0) : max(p.x - w + 1024.0, 738.0); u = cell(5.0, vec2(x, p.y + 0.5), mx * s, my * s, 0.0); c = u.rgb;
      float g = smoothstep(300.0, 420.0, p.x) * smoothstep(300.0, 420.0, w - p.x); if (g > 0.0){ float a = abs(p.y - 60.0), r = fract((p.x + a * 0.55) / 44.0 - t * 0.9); c += vec3(1.0, 0.66, 0.16) * g * smoothstep(24.0, 22.0, a) * smoothstep(0.68, 0.73, r) * smoothstep(1.0, 0.95, r) * (0.10 + 0.24 * smoothstep(0.55, 1.0, fract(p.x / w * 1.5 - t * 0.5))); } return c;
    }
    vec2 p, b, gx, gy, bx, by; float wide = step(1.9, A), tall = step(A, 1.25);
    if (wide > 0.5){ float s = 576.0 / S.y, w = S.x * s; p = m * s; gx = bx = mx * s; gy = by = my * s; float su = k < 1.5 ? 800.0 : k < 2.5 ? 640.0 : k < 3.5 ? 512.0 : k < 4.5 ? 440.0 : p.y < 128.0 ? 540.0 : 820.0, sb = k < 1.5 ? 512.0 : k < 2.5 ? 495.0 : k < 4.5 ? 440.0 : 512.0; b = p + d * s; if (k < 1.5 || (k > 2.5 && k < 3.5)){ float z = 1024.0 / w; b = vec2(b.x, b.y) * z + vec2(0.0, (1.0 - z) * 260.0); bx *= z; by *= z; } else b.x = sl(b.x, w, sb); if (k > 3.5 && k < 4.5 && (p.y < 18.5 || p.y > 557.5)) p.x = mod(p.x, 40.0) + 80.0; else p.x = sl(p.x, w, su); }
    else if (tall > 0.5){ float s = (k > 2.5 && k < 3.5 ? 830.0 : 592.0) / S.x, hh = S.y * s; p = m * s; gx = mx * s; gy = my * s; if (k > 2.5 && k < 3.5){ p.x += 97.0; p.y = p.y < hh * 0.5 ? min(p.y, 230.0) : max(p.y - hh + 576.0, 400.0); } else { p.y -= hh - 576.0; if (p.y < 1.0) p = vec2(1000.0, 200.0); }
      float z = 576.0 / S.y; b = vec2((m.x - S.x * 0.5) * z + (k < 1.5 ? 520.0 : k < 2.5 ? 700.0 : k < 3.5 ? 500.0 : 740.0), m.y * z) + d * z; bx = mx * z; by = my * z; }
    else { vec2 s = vec2(1024.0, 576.0) / S; p = m * s; b = p + d * s; gx = bx = mx * s; gy = by = my * s; }
    // дальний слой: у каждой передачи своя жизнь
    float cam = k < 0.5 || (k > 2.5 && k < 3.5) ? 1.0 : 0.0; if (cam > 0.5){ float z = 1.0 / (1.17 + 0.03 * sin(t * 0.13)); b = (b - vec2(512.0, 288.0)) * z + vec2(512.0, 288.0) + vec2(sin(t * 0.09) * 18.0, cos(t * 0.071) * 8.0); bx *= z; by *= z; }
    if (k > 0.5 && k < 1.5){ b = p + vec2(0.0, step(0.985, h1(floor(t * 9.0))) * 3.0); if (tall > 0.5) b.x += 240.0; }
    c = cell(k, b, bx, by, 1728.0).rgb;
    if (k > 4.5) c = mix(vec3(0.045, 0.060, 0.095), vec3(0.018, 0.022, 0.038), p.y / 576.0);
    if (k > 2.5 && k < 3.5){ float q = (b.x + b.y * 0.55 - fract(t * 0.13) * 2600.0 + 300.0) / 70.0; c += c * c * 1.3 * exp(-q * q) * smoothstep(0.45, 0.8, c.r - c.b * 0.6); }      // блик проходит по кузову
    if (k > 1.5 && k < 2.5){ float r = exp(-sq((b.y - 288.0 - sin(t * 0.8) * 330.0) / 26.0)); c += vec3(0.10, 0.42, 0.62) * r * smoothstep(0.09, 0.30, c.r); float a = fract(b.y / 576.0 * 0.5 + t * 0.03 * (0.6 + h1(floor(b.x / 16.0)))); c += vec3(0.16, 0.62, 0.86) * step(0.93, h1(floor(b.x / 16.0) + 4.0)) * smoothstep(0.012, 0.0, abs(a - 0.5)) * smoothstep(7.0, 2.0, abs(mod(b.x, 16.0) - 8.0)); }
    if (k > 3.5 && k < 4.5 && b.x > 448.0){ vec2 q = b - vec2(735.0, 288.0); float a = fract(atan(q.y, q.x) / 6.28318 - t * 0.16), r = length(q); c += vec3(0.85, 0.42, 0.08) * (pow(a, 7.0) * 0.40 + smoothstep(0.992, 1.0, a) * 0.35) * step(r, 300.0); q = b - vec2(700.0, 250.0); r = length(q); float w = fract(t * 0.45); c += vec3(1.0, 0.20, 0.08) * smoothstep(5.0, 0.0, abs(r - 74.0 - w * 90.0)) * (1.0 - w) * 0.8; }
    if (k > 0.5 && k < 1.5){ c *= 0.94 + 0.06 * h2(floor(p * 0.5) + floor(t * 14.0)) + 0.05 * exp(-abs(fract(p.y / 576.0 - t * 0.21) - 0.5) * 30.0); }
    // надписи на самом стекле, под ними мягкая тень на дальнем слое
    float mv = 0.0; if (k > 3.5 && k < 4.5 && (p.y < 18.5 || p.y > 557.5)) p.x = mod(p.x + t * 16.0, 40.0) + 120.0;
    u = cell(k, p, gx, gy, 0.0);
    if (k < 0.5 && p.x > 850.0 && p.y < 92.0) u.a *= 0.72 + 0.28 * step(0.45, fract(t * 0.8));
    if (k > 0.5 && k < 1.5 && p.y > 380.0) u.rgb += vec3(0.25, -0.05, -0.05) * u.a * (0.5 + 0.5 * sin(t * 5.2)) * step(p.y, 520.0);
    if (k > 4.5){ if (p.y > 478.0) u.a *= 0.55 + 0.45 * smoothstep(-0.3, 0.3, sin(t * 2.6)); vec2 q = p - vec2(512.0, 372.0); float r = length(q), w = fract(t * 0.5); u.rgb = mix(u.rgb, vec3(1.0, 0.25, 0.18), smoothstep(4.0, 0.0, abs(r - 20.0 - w * 34.0)) * (1.0 - w)); u.a = max(u.a, smoothstep(4.0, 0.0, abs(r - 20.0 - w * 34.0)) * (1.0 - w)); }
    c = mix(c, u.rgb, u.a);
    if (k < 0.5 && p.y > 525.0){ float x0 = smoothstep(158.0, 176.0, p.x); float s = 1024.0 / S.x; vec4 l = line(m.x * (wide > 0.5 ? 576.0 / S.y : s) + t * 92.0, p.y - 526.0, 3464.0, gx, gy); c = mix(c, l.rgb, x0); }
    if (k > 0.5 && k < 1.5 && p.y > 530.5){ vec4 l = line(p.x + t * 150.0, p.y - 529.5, 3524.0, gx, gy); c = l.rgb; }
    return c;
  }`;
const FRAG = (FOG, LIVE) => `
  uniform sampler2D uSmog, uGrain, uTv, uK1, uK2, uK3; uniform vec3 uFogC, uSun, uSunC; uniform float uDens, uTime, uPx;
  varying vec3 vW; varying float vD; varying vec2 vQ; flat varying vec3 fX, fY, fL; flat varying vec4 fS, fA, fB, fC, fD; flat varying vec3 fZ;      // fS: передача, состояние, зерно, когда разбит (0 — цел) · fA…fD: удары — x, y от середины в метрах, когда, рисунок и поворот · fZ: ширина, высота, прогиб
  ${FOG} ${LIVE} ${PROBE_GLSL} ${SHOW_GLSL}
  // один удар: трещины, наклон осколков, белая крошка, чернота вокруг и мёртвые полосы
  void crack(vec4 H, vec2 q, float px, inout float ln, inout float wall, inout float frost, inout float gl, inout float sp, inout vec2 tl, inout float ink, inout vec3 bar){
    if (H.w < 0.0) return; float pat = floor(H.w), ang = (H.w - pat) * 6.28318, R = clamp(0.62 * fZ.y, 0.30, 1.05), age = max(uTime - H.z, 0.0), front = min(1.35, 0.10 + age * 9.0); vec2 d = q - H.xy, v = d / R, w = vec2(v.x * cos(ang) - v.y * sin(ang), v.x * sin(ang) + v.y * cos(ang)); float hit = length(w), sd = H.w * 7.13 + fS.z;
    // матрица: у удара черно, по краю пятна цвета, вверх и вниз уходят мёртвые столбцы
    vec3 n = textureLod(uSmog, d * 0.55 / R + sd, 0.0).rgb; float grow = min(1.0, 0.25 + age * 1.6), blot = hit + (n.r - 0.5) * 0.62 + (n.g - 0.5) * 0.25; ink = max(ink, smoothstep(0.27 * grow, 0.20 * grow, blot)); float ring = exp(-sq((blot - 0.27 * grow) / 0.030)); bar += (0.5 + 0.5 * cos(6.28318 * (blot * 4.0 + vec3(0.0, 0.33, 0.67)))) * ring * 0.9;
    float pw = max(fZ.y / 192.0, 0.004), ci = floor(q.x / pw), cx = abs(d.x) / (R * 0.62), hc = h1(ci + sd * 3.0); if (cx < 1.0 && hc > 0.55 + 0.42 * cx && (h1(ci + sd) < 0.6 ? d.y > 0.0 : d.y < 0.0 || h1(ci + 5.0) < 0.35)){ float z = h1(ci * 1.7 + sd); vec3 k = z < 0.42 ? vec3(0.0) : z < 0.56 ? vec3(0.1, 1.0, 0.35) : z < 0.70 ? vec3(1.0, 0.12, 0.75) : z < 0.85 ? vec3(0.15, 0.65, 1.0) : vec3(1.0); float on = step(0.12, h1(ci + floor(uTime * (3.0 + 9.0 * z))));  if (z < 0.42) ink = 1.0; else bar += k * on * 0.85 * min(1.0, age * 8.0); }
    if (hit > 1.0) return; vec2 pc = vec2(mod(pat, 3.0), floor(pat / 3.0)), t = (pc + clamp(w * 0.5 + 0.5, 0.003, 0.997)) / vec2(3.0, 2.0); float pu = px / R; vec3 b = textureLod(uK3, t, 0.0).rgb; float a0 = b.r * 1.3, vis = smoothstep(front + 0.02, front - 0.10, a0) * smoothstep(1.0, 0.86, hit); if (vis <= 0.0) return;
    float d0 = textureLod(uK1, t, 0.0).r, e = max(pu, 0.0010); vec3 a = textureLod(uK2, t, 0.0).rgb; vec2 E = vec2(e / 6.0, e / 4.0), g = vec2(textureLod(uK1, t + vec2(E.x, 0.0), 0.0).r - textureLod(uK1, t - vec2(E.x, 0.0), 0.0).r, textureLod(uK1, t + vec2(0.0, E.y), 0.0).r - textureLod(uK1, t - vec2(0.0, E.y), 0.0).r); float l = length(g); g = l > 0.002 ? g / l : vec2(0.0);
    float dd = (d0 * 2.0 - 1.0) * 0.024 + (1.0 - vis) * 0.0045 + 0.0010, aa = pu * 0.8, L = smoothstep(aa, -aa, dd + pu * 0.10) * (0.40 + 0.60 * b.b) * vis; ln = max(ln, L); vec2 u = (a.rg * 2.0 - 1.0) * step(0.012, abs(a.r - 0.502) + abs(a.g - 0.502)) * vis; tl += u + (vec2(h1(floor(a.r * 40.0) + sd), h1(floor(a.g * 40.0) + sd)) - 0.5) * 0.25 * vis * step(0.02, a.r + a.g); wall = max(wall, a.b * vis * (1.0 - L)); frost = max(frost, b.g * vis); gl = max(gl, exp(-abs(dd - 0.0014) / (0.0006 + pu * 0.42)) * vis * (0.25 + 0.75 * b.b) * step(0.002, l) * (0.12 + 0.88 * smoothstep(-0.25, 0.85, dot(vec2(g.x * cos(ang) + g.y * sin(ang), g.y * cos(ang) - g.x * sin(ang)), vec2(0.45, 0.89)))));
    vec2 sl_ = normalize(vec2(dot(uSun, fX), dot(uSun, fY)) + 1e-4); float ph = dot(g, sl_) - (a.b * 1.5 - 0.55); sp = max(sp, (a.b > 0.02 ? exp(-ph * ph * 26.0) * a.b : 0.0) * vis * (1.0 - L));
  }
  void main(){
    vec2 S = fZ.xy, q = (vQ - 0.5) * S; float cx = vQ.x * 2.0 - 1.0, prog = fS.x, st = fS.y, sd = fS.z, t = uTime + sd * 0.37; vec3 e = -vW / vD, N0 = normalize(cross(fX, fY)), N = normalize(N0 - fX * (4.0 * fZ.z * cx / S.x)); float nv = clamp(dot(N, e), 0.0, 1.0), fp = vD * uPx / max(0.20, nv), face = step(0.0, dot(N0, e));
    vec2 mx = dFdx(q) * vec2(1.0, -1.0), my = dFdy(q) * vec2(1.0, -1.0); float lum = max(fL.r, max(fL.g, fL.b)), rr = min(min(S.x, S.y) * 0.035, 0.05), bz = min(0.004 + 0.0032 * min(S.x, S.y), 0.022); vec2 cr = abs(q) - S * 0.5 + rr + bz; float edge = length(max(cr, 0.0)) + min(max(cr.x, cr.y), 0.0) - rr, on = smoothstep(fp * 0.7, -fp * 0.7, edge);      // чёрный кант со скруглёнными углами
    // ---- удары
    float ln = 0.0, wall = 0.0, frost = 0.0, gl = 0.0, sp = 0.0, ink = 0.0; vec2 tl = vec2(0.0); vec3 bar = vec3(0.0); crack(fA, q, fp, ln, wall, frost, gl, sp, tl, ink, bar); crack(fB, q, fp, ln, wall, frost, gl, sp, tl, ink, bar); crack(fC, q, fp, ln, wall, frost, gl, sp, tl, ink, bar); crack(fD, q, fp, ln, wall, frost, gl, sp, tl, ink, bar); float near = smoothstep(0.060, 0.012, fp); wall *= near; frost *= near; gl *= near; sp *= near; ln *= near; tl *= near;
    // ---- картинка
    float dead = fS.w > 0.0 ? max(uTime - fS.w, 0.0) + 1e-3 : 0.0, live0 = st > 1.5 ? 0.0 : 1.0; if (dead > 0.0) live0 = dead < 0.07 ? 1.7 : dead < 0.75 ? step(0.45 + dead * 0.5, h1(floor(dead * 24.0) + sd)) : 0.0; vec3 pic = vec3(0.0);
    if (live0 > 0.0 && on > 0.0){
      vec2 m = vec2(q.x + S.x * 0.5, S.y * 0.5 - q.y) + tl * vec2(0.05, -0.05), pit = vec2(max(S.y / 576.0, 0.0016)); float led = smoothstep(pit.x * 0.55, pit.x * 0.20, fp); vec2 g0 = floor(m / pit), mm = mix(m, (g0 + 0.5) * pit, led);
      float k = prog, T = 19.0, slot = floor(t / T), ph = fract(t / T) * T, cut = 0.0, A = S.x / S.y; if (prog < 3.5 && A < 1.9 && A > 1.25){ if (mod(slot + floor(sd), 2.0) > 0.5) k = floor(h1(slot + sd) * 3.999); cut = smoothstep(0.42, 0.0, ph) + smoothstep(T - 0.12, T, ph); }      // меняет передачи
      float rough = max(cut, max(dead > 0.0 ? 1.0 : 0.0, fA.w >= 0.0 ? 0.45 * exp(-max(uTime - max(max(fA.z, fB.z), max(fC.z, fD.z)), 0.0) * 2.2) + 0.10 : 0.0)); if (st > 0.5 && st < 1.5) rough = max(rough, smoothstep(0.62, 0.70, h1(floor(t * 1.1) + sd * 3.0)) * (0.35 + 0.65 * h1(floor(t * 1.1) + sd)));
      vec2 blk = vec2(0.0); float tn = floor(t * 13.0); if (rough > 0.02){ float row = floor(m.y / S.y * 26.0 + h1(tn) * 5.0), a = h2(vec2(row, tn)); if (a > 1.0 - rough * 0.62) mm.x += (h2(vec2(row, tn + 3.0)) - 0.5) * S.x * 0.22 * rough; blk = floor(m / S * vec2(20.0, 11.0)); }
      vec2 dp = -vec2(dot(e, fX), -dot(e, fY)) / max(nv, 0.38) * S.y * (k > 0.5 && k < 1.5 ? 0.0 : k > 1.5 && k < 2.5 ? 0.055 : 0.075); dp = clamp(dp, -S.y * 0.07, S.y * 0.07); mm = clamp(mm, vec2(0.0), S); pic = show(k, mm, dp, t, S, mx, my);
      if (rough > 0.02){ float a = h2(blk + tn * 1.7); if (a > 1.0 - rough * 0.20){ pic = a > 1.0 - rough * 0.07 ? floor(pic.gbr * 3.0 + 0.5) / 3.0 * 1.2 : pic * 0.12; } pic *= 1.0 - 0.25 * rough * step(0.5, fract(m.y / S.y * 90.0)); }
      if (S.x > 7.4){ vec2 nm = max(vec2(1.0), floor(S / 1.28 + 0.5)), a = m / S * nm, id = floor(a), f = abs(fract(a) - 0.5) * S / nm; float hs = h2(id + sd); pic *= 0.965 + 0.07 * h2(id * 1.7 + sd); if (st > 0.5 && hs > 0.955) pic *= hs > 0.98 ? 0.03 : 0.55; float sm = max(f.x - S.x / nm.x * 0.5, f.y - S.y / nm.y * 0.5); pic *= 1.0 - 0.75 * smoothstep(-0.004 - fp, -0.002, sm) * smoothstep(0.03, 0.006, fp);      // большой щит собран из блоков
        for (int i = 0; i < 4; i++){ vec4 H = i == 0 ? fA : i == 1 ? fB : i == 2 ? fC : fD; if (H.w >= 0.0){ vec2 o = (id + 0.5) / nm * S - vec2(H.x + S.x * 0.5, S.y * 0.5 - H.y); if (length(o) < 1.9 * (0.55 + 0.6 * h2(id + H.w))) pic *= step(0.86, h2(vec2(floor(uTime * 11.0), id.x + id.y * 7.0))) * 0.7 * exp(-max(uTime - H.z, 0.0)); } } }
      if (led > 0.0){ vec2 f = fract(m / pit); vec3 rgb = vec3(smoothstep(0.17, 0.12, abs(f.x - 0.20)), smoothstep(0.17, 0.12, abs(f.x - 0.50)), smoothstep(0.17, 0.12, abs(f.x - 0.80))) * smoothstep(0.46, 0.38, abs(f.y - 0.5)); pic *= mix(vec3(1.0), rgb * 3.3, led * 0.62); }      // вплотную видно сами светодиоды
      float lm = dot(pic, vec3(0.3, 0.55, 0.15)); pic *= 1.10 + 0.45 * lm; float hi = max(pic.r, max(pic.g, pic.b)); if (hi > 1.0) pic = mix(pic / hi, vec3(1.0), clamp((hi - 1.0) * 0.30, 0.0, 0.30)) * (1.0 + 0.30 * (hi - 1.0) / hi); pic *= live0;
    }
    pic *= 1.0 - ink; float after = dead > 0.0 ? 0.75 * exp(-max(dead - 0.7, 0.0) * 0.22) + 0.10 * step(0.55, h1(floor(uTime * 7.0) + sd)) : st > 2.5 ? (h1(sd + 2.0) > 0.45 ? 0.26 * step(0.25, h1(floor(uTime * 5.0) + sd)) : 0.0) : st > 1.5 ? 0.0 : 1.0; pic += bar * after * (1.0 - ln);
    // ---- стекло поверх: город в отражении, пыль, трещины
    vec4 sm = texture2D(uSmog, q * 0.21 + sd * 0.13), gr = texture2D(uGrain, q * vec2(1.3, 0.35) + sd); vec3 gn = normalize(N + (sm.r - 0.5) * 0.018 * fX + (sm.g - 0.5) * 0.018 * fY + (fX * tl.x + fY * tl.y) * 0.30), r = reflect(-e, gn); float nv2 = clamp(dot(gn, e), 0.0, 1.0), F = 0.045 + 0.955 * pow(1.0 - nv2, 5.0), occ = 0.25 + 0.75 * smoothstep(0.05, 0.35, lum), gs = max(dot(r, uSun), 0.0);
    vec3 rf = city(r, 0.03); rf = rf * rf * 1.5 + rf * 0.12; vec3 sun = (vec3(3.4, 1.9, 0.85) * pow(gs, 900.0) + vec3(0.9, 0.42, 0.14) * pow(gs, 40.0) * 0.45) * smoothstep(0.30, 0.65, lum); float low = smoothstep(0.30, 0.0, vQ.y), old = st > 1.5 ? 1.0 : 0.45, dirt = clamp((smoothstep(0.42, 0.85, sm.r) * 0.24 + smoothstep(0.55, 0.9, gr.r) * 0.12 + low * 0.30 * sm.g + smoothstep(0.05, 0.0, -edge) * 0.12) * old, 0.0, 0.5);
    vec3 dust = vec3(0.33, 0.30, 0.265) * (fL * 0.9 + 0.03), col = pic * on * (1.0 - dirt * 0.45) + vec3(0.010, 0.011, 0.013) + fL * 0.006 + dust * dirt * 0.36 + (rf * F * 2.5 + sun * (0.22 + F)) * occ * (1.0 - dirt * 0.5);
    if (ln + wall + frost + gl > 0.002){
      vec3 wn = normalize(N * 0.55 + fX * tl.x + fY * tl.y), E = city(reflect(-e, wn), 0.12); E = E * E * 1.3 + E * 0.25; vec3 A = fL * 0.45 + 0.05 + pic * 0.25, sc = uSunC * smoothstep(0.25, 0.60, lum); float w = wall * 0.55; col = mix(col, (E * 1.2 + A * 0.4) * (0.35 + 0.95 * wall) + pic * 0.7, w); col += sc * sp * 1.0; col *= 1.0 - ln * 0.82; col += (A * 0.55 + E * 0.65 + pic * 0.35) * gl; float f = smoothstep(0.0, 0.38, frost) * 0.80; col = mix(col, A * (0.45 + 0.9 * frost) + sc * 0.45 * smoothstep(0.55, 1.0, frost), f); }
    col += live(vW, N) * (0.02 + dirt * 0.14 + frost * 0.14); if (face < 0.5) col = vec3(0.02); gl_FragColor = vec4(throughAir(col, vW, vD), 1.0);
  }`;
/** k — уменьшить лист (телефону хватает трёх четвертей: видеопамять 22 МБ вместо 39). */
export const loadTvPic = (url, k = 1) => new Promise((ok, bad) => { const im = new Image(); im.onload = () => { let s = im; if (k < 1){ s = document.createElement('canvas'); s.width = im.width * k; s.height = im.height * k; const x = s.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, s.width, s.height); } const t = new THREE.Texture(s); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; ok(t); }; im.onerror = () => bad(new Error('не открылась ' + url)); im.src = url; });

/** o: {FOG, LIVE, uniforms, tvs, pic}. hit(i, x, y, t, k) — удар в точку (метры от середины), kill(i, t) — погас насовсем, clear() — снова целые. */
export function makeTv(scene, o){
  const U = {...o.uniforms, ...probeU, ...fracU, uTv: {value: o.pic}, uPx: {value: 0.001}}, mat = new THREE.ShaderMaterial({vertexShader: VERT, fragmentShader: FRAG(o.FOG, o.LIVE), uniforms: U, side: THREE.DoubleSide}), group = new THREE.Group(), at = []; group.name = 'tv'; scene.add(group);
  const strip = n => { const g = new THREE.InstancedBufferGeometry(), P = [], I = []; for (let i = 0; i <= n; i++) P.push(i / n, 0, 0, i / n, 1, 0); for (let i = 0; i < n; i++) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); return g; };
  // давно разбитые: удар на месте, которое не меняется от запуска к запуску
  const h = (i, k) => { const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); }, home = p => p.st === 3 ? [[(h(p.id, 1) - 0.5) * p.w * 0.55, (h(p.id, 2) - 0.5) * p.h * 0.55, -100, 4 + h(p.id, 3) * 0.99], h(p.id, 4) > 0.45 ? [(h(p.id, 5) - 0.5) * p.w * 0.8, (h(p.id, 6) - 0.5) * p.h * 0.7, -100, Math.floor(h(p.id, 7) * 3.99) + h(p.id, 8) * 0.99] : null, null, null] : [null, null, null, null];
  for (const wide of [0, 1]){
    const L = o.tvs.filter(p => (p.w >= 4.95 ? 1 : 0) === wide), m = L.length; if (!m) continue; const g = strip(wide ? 10 : 6), A = (k, C, nm) => new THREE.InstancedBufferAttribute(new C(m * k), k, nm), C = [0, 1, 2, 3].map(() => A(3, Float32Array)), iL = A(4, Uint8Array, true), iS = A(4, Float32Array), hits = [0, 1, 2, 3].map(() => A(4, Float32Array));
    L.forEach((p, j) => { for (let k = 0; k < 4; k++) C[k].setXYZ(j, p.q[k][0], p.q[k][1], -p.q[k][2]); for (let k = 0; k < 3; k++) iL.array[j * 4 + k] = p.light[k]; iL.array[j * 4 + 3] = p.flat ? 255 : 0; iS.setXYZW(j, p.prog, p.st, (p.id * 2654435761 >>> 0) % 997 / 7, 0); at[p.id] = {p, j, iS, hits, n: 0}; });
    g.setAttribute('iL', iL); g.setAttribute('iS', iS); C.forEach((c, k) => g.setAttribute('c' + k, c)); hits.forEach((a, k) => g.setAttribute('i' + 'ABCD'[k], a)); g.instanceCount = m; const M = new THREE.Mesh(g, mat); M.frustumCulled = false; M.matrixAutoUpdate = false; group.add(M);
  }
  const put = (q, k, v) => { q.hits[k].setXYZW(q.j, ...(v || [0, 0, -1e4, -1])); q.hits[k].needsUpdate = true; }, fresh = q => { home(q.p).forEach((v, k) => put(q, k, v)); q.iS.setW(q.j, 0); q.iS.needsUpdate = true; q.n = 0; }; at.forEach(fresh);
  return {group, mat, U, n: o.tvs.length,
    hit(i, x, y, t, big = false){ const q = at[i]; if (!q) return; const d = q.hits; for (let k = 0; k < Math.min(q.n, 4); k++) if (Math.hypot(d[k].getX(q.j) - x, d[k].getY(q.j) - y) < Math.min(0.32, q.p.h * 0.16)) return; if (q.p.st === 3 && !q.n) q.n = 2; if (q.n > 3) return; put(q, q.n, [x, y, t, (big ? 4 : Math.floor(Math.random() * 3.99)) + Math.random() * 0.99]); q.n++; },
    kill(i, t){ const q = at[i]; if (q && q.p.st < 2){ q.iS.setW(q.j, Math.max(t, 0.01)); q.iS.needsUpdate = true; } },
    clear(){ at.forEach(fresh); }};
}
