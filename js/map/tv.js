// Телевизоры города: сплошное гнутое стекло, на нём неоновое слово на чёрном; трещины от пуль и погасшие экраны.
// Где какой экран — arena/tv.bin (arena/tvset.py, kit.export_tv); слова — arena/tv.webp (стенд /home/claude/tv/neon.py: расстояние до трубки, номер буквы, зарево); рисунок трещин общий с окнами (arena/frac-*.webp). Тот же расчёт в Unity — ImagoTv.shader и CityTv.cs.
import * as THREE from 'three';
import {PROBE_GLSL, probeU} from './probes.js';
import {fracU} from './frac.js';
export {parseTv} from './tvdata.js';
export const SAG = 0.030;                                              // насколько края гнутого экрана ближе к зрителю, доля ширины (= arena/tvset.py)
const VERT = `
  attribute vec3 c0, c1, c2, c3; attribute vec4 iL, iS, iA, iB, iC, iD, iE; flat varying vec4 fE; uniform vec2 uSnap;
  varying vec3 vW; varying float vD; varying vec2 vQ; flat varying vec3 fX, fY, fL; flat varying vec4 fS, fA, fB, fC, fD; flat varying vec3 fZ;
  void main(){
    vec2 q = position.xy; vec3 U = (c3 - c0 + c2 - c1) * 0.5, V = (c1 - c0 + c2 - c3) * 0.5; float w = length(U), h = length(V), c = q.x * 2.0 - 1.0; fX = U / w; fY = V / h; fZ = vec3(w, h, iL.a > 0.5 || w < 1.17 ? 0.0 : w * ${(SAG * .985).toFixed(5)}); vec3 N = normalize(cross(fX, fY)), p = mix(mix(c0, c3, q.x), mix(c1, c2, q.x), q.y) - N * fZ.z * (1.0 - c * c);
    vec4 mv = viewMatrix * vec4(p, 1.0); vD = length(mv.xyz); vW = p - cameraPosition; vQ = q; fL = iL.rgb * 2.0; fS = iS; fA = iA; fB = iB; fC = iC; fD = iD; fE = iE; gl_Position = projectionMatrix * mv; if (uSnap.x > 0.0 && gl_Position.w > 0.0) gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;
  }`;
// какое слово на каком экране (номера — WORDS в /home/claude/tv/neon.py) и его ширина и высота букв на листе
export const SIZE = {ru: [[759, 150], [675, 150], [900, 135], [651, 150], [372, 150], [522, 150], [708, 150], [786, 150], [510, 150]], en: [[372, 150], [678, 150], [900, 134], [639, 150], [375, 150], [720, 150], [900, 146], [900, 123], [567, 150]]};
export const wordOf = p => p.h > p.w && p.prog > 7 ? 3 : p.prog;
/** Общая часть с Unity: неон. Размеры — точки листа. */
export const SHOW_GLSL = `
  const vec2 SHEET = vec2(2048.0, 2560.0);
  float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
  float sq(float x){ return x * x; }                                   // не pow(x, 2): у Apple степень отрицательного числа — не число
  float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  // p — точки от середины слова (y вниз); up — буквы столбиком
  vec3 word(float k, vec2 p, float up, vec2 gx, vec2 gy){ vec2 c = up > 0.5 ? vec2(256.0, 1024.0) : vec2(1024.0, 256.0), o = up > 0.5 ? vec2(k * 256.0, 1536.0) : vec2(mod(k, 2.0) * 1024.0, floor(k * 0.5) * 256.0), q = p + c * 0.5; float m = clamp(max(length(gx), length(gy)) * 0.75, 1.0, 24.0); if (q.x < m || q.y < m || q.x > c.x - m || q.y > c.y - m) return vec3(0.0); return textureGrad(uTv, (o + q) / SHEET, gx / SHEET, gy / SHEET).rgb; }
  vec3 tint(float k){ return k < 0.5 ? vec3(0.10, 0.74, 1.0) : k < 1.5 ? vec3(1.0, 0.52, 0.08) : k < 2.5 ? vec3(1.0, 0.66, 0.12) : k < 3.5 ? vec3(1.0, 0.16, 0.50) : k < 4.5 ? vec3(1.0, 0.10, 0.72) : k < 5.5 ? vec3(1.0, 0.40, 0.07) : k < 6.5 ? vec3(1.0, 0.13, 0.09) : k < 7.5 ? vec3(0.10, 1.0, 0.40) : vec3(0.50, 0.26, 1.0); }
  // горит ли буква n: изредка моргнёт, у неисправного экрана часть букв мертва
  float glow(float n, float t, float sd, float bad){ float s = floor(t / 6.0) + n * 7.0 + sd, f = fract(t / 6.0) * 6.0, on = 1.0; if (h1(s) > 0.93 && f < 0.5) on = step(0.5, h1(floor(f * 22.0) + s)) * 0.85 + 0.10; if (bad > 0.5){ float a = h1(n * 3.7 + sd); if (a < 0.30) on = 0.0; else if (a < 0.55) on *= step(0.42, h1(floor(t * 9.0) + n + sd)) * 0.7 + 0.3 * step(0.6, h1(floor(t * 1.3) + n)); } return on * (0.985 + 0.015 * sin(t * 90.0 + n)); }
  // m — метры от левого верхнего угла, w — слово, точек в метре, столбиком ли, половина длины слова. Фон — просто чёрный
  vec3 show(vec4 w, vec2 m, float t, vec2 S, vec2 mx, vec2 my, float sd, float bad){
    vec2 p = (m - S * 0.5) * w.y; vec3 C = tint(w.x), a = word(w.x, p, w.z, mx * w.y, my * w.y); float R = 8.0, u = (1.0 - a.r) * 60.0 / R, aa = max(length(mx) * w.y / R, 0.04), on = glow(floor(a.g * 10.625), t, sd, bad);
    vec3 c = C * on * (exp(-max(u - 0.9, 0.0) * 1.25) * 0.46 * step(0.004, a.r) + a.b * a.b * 0.085);      // свечение у самой трубки и слабый ореол
    float body = smoothstep(1.0 + aa, 1.0 - aa, u); vec3 tube_ = mix(C * (1.25 - 0.40 * smoothstep(0.55, 1.0, u)), vec3(1.0) + C * 0.16, exp(-u * u * 3.2) * 0.86), off = vec3(0.085, 0.088, 0.096) * (1.35 - u) + C * 0.03; return mix(c, mix(off, tube_, on), body);
  }`;
const FRAG = (FOG, LIVE) => `
  flat varying vec4 fE; uniform sampler2D uSmog, uGrain, uTv, uK1, uK2, uK3; uniform vec3 uFogC, uSun, uSunC; uniform float uDens, uTime, uPx;
  varying vec3 vW; varying vec2 vQ; flat varying vec3 fX, fY, fL; flat varying vec4 fS, fA, fB, fC, fD; flat varying vec3 fZ;      // fS: передача, состояние, зерно, когда разбит (0 — цел) · fA…fD: удары — x, y от середины в метрах, когда, рисунок и поворот · fZ: ширина, высота, прогиб
  ${FOG} ${LIVE} ${PROBE_GLSL} ${SHOW_GLSL}
  // один удар: трещины, наклон осколков, белая крошка, чернота вокруг и мёртвые полосы
  void crack(vec4 H, vec2 q, float px, inout float ln, inout float wall, inout float frost, inout float gl, inout float sp, inout vec2 tl, inout float ink, inout vec3 bar){
    if (H.w < 0.0) return; float pat = floor(H.w), ang = (H.w - pat) * 6.28318, R = clamp(0.62 * fZ.y, 0.30, max(1.05, 0.20 * fZ.y)), age = max(uTime - H.z, 0.0), front = min(1.35, 0.10 + age * 9.0); vec2 d = q - H.xy, v = d / R, w = vec2(v.x * cos(ang) - v.y * sin(ang), v.x * sin(ang) + v.y * cos(ang)); float hit = length(w), sd = H.w * 7.13 + fS.z;
    // матрица: у удара черно, по краю пятна цвета, вверх и вниз уходят мёртвые столбцы
    vec3 n = textureLod(uSmog, d * 0.55 / R + sd, 0.0).rgb; float grow = min(1.0, 0.25 + age * 1.6), blot = hit + (n.r - 0.5) * 0.62 + (n.g - 0.5) * 0.25; ink = max(ink, smoothstep(0.27 * grow, 0.20 * grow, blot)); float ring = exp(-sq((blot - 0.27 * grow) / 0.030)); bar += (0.5 + 0.5 * cos(6.28318 * (blot * 4.0 + vec3(0.0, 0.33, 0.67)))) * ring * 0.9;
    float pw = max(fZ.y / 192.0, 0.004), ci = floor(q.x / pw), cx = abs(d.x) / (R * 0.62), hc = h1(ci + sd * 3.0); if (cx < 1.0 && hc > 0.55 + 0.42 * cx && (h1(ci + sd) < 0.6 ? d.y > 0.0 : d.y < 0.0 || h1(ci + 5.0) < 0.35)){ float z = h1(ci * 1.7 + sd); vec3 k = z < 0.42 ? vec3(0.0) : z < 0.56 ? vec3(0.1, 1.0, 0.35) : z < 0.70 ? vec3(1.0, 0.12, 0.75) : z < 0.85 ? vec3(0.15, 0.65, 1.0) : vec3(1.0); float on = step(0.12, h1(ci + floor(uTime * (3.0 + 9.0 * z))));  if (z < 0.42) ink = 1.0; else bar += k * on * 0.85 * min(1.0, age * 8.0); }
    if (hit > 1.0) return; vec2 pc = vec2(mod(pat, 3.0), floor(pat / 3.0)), t = (pc + clamp(w * 0.5 + 0.5, 0.003, 0.997)) / vec2(3.0, 2.0); float pu = px / R; vec3 b = textureLod(uK3, t, 0.0).rgb; float a0 = b.r * 1.3, vis = smoothstep(front + 0.02, front - 0.10, a0) * smoothstep(1.0, 0.86, hit); if (vis <= 0.0) return;
    float d0 = textureLod(uK1, t, 0.0).r, e = max(pu, 0.0010); vec3 a = textureLod(uK2, t, 0.0).rgb; vec2 E = vec2(e / 6.0, e / 4.0), g = vec2(textureLod(uK1, t + vec2(E.x, 0.0), 0.0).r - textureLod(uK1, t - vec2(E.x, 0.0), 0.0).r, textureLod(uK1, t + vec2(0.0, E.y), 0.0).r - textureLod(uK1, t - vec2(0.0, E.y), 0.0).r); float l = length(g); g = l > 0.002 ? g / l : vec2(0.0);
    float dd = (d0 * 2.0 - 1.0) * 0.024 + (1.0 - vis) * 0.0045 + 0.0010, aa = pu * 0.8, L = smoothstep(aa, -aa, dd + pu * 0.10) * (0.40 + 0.60 * b.b) * vis; ln = max(ln, L); vec2 u = (a.rg * 2.0 - 1.0) * step(0.012, abs(a.r - 0.502) + abs(a.g - 0.502)) * vis; tl += u + (vec2(h1(floor(a.r * 40.0) + sd), h1(floor(a.g * 40.0) + sd)) - 0.5) * 0.25 * vis * step(0.02, a.r + a.g); wall = max(wall, a.b * vis * (1.0 - L)); frost = max(frost, b.g * vis); gl = max(gl, exp(-abs(dd - 0.0014) / (0.0006 + pu * 0.42)) * vis * (0.25 + 0.75 * b.b) * step(0.002, l) * (0.12 + 0.88 * smoothstep(-0.25, 0.85, dot(vec2(g.x * cos(ang) + g.y * sin(ang), g.y * cos(ang) - g.x * sin(ang)), vec2(0.45, 0.89)))));
    vec2 sl_ = normalize(vec2(dot(uSun, fX), dot(uSun, fY)) + 1e-4); float ph = dot(g, sl_) - (a.b * 1.5 - 0.55); sp = max(sp, (a.b > 0.02 ? exp(-ph * ph * 26.0) * a.b : 0.0) * vis * (1.0 - L));
  }
  void main(){
    float vD = length(vW);      // по точке, а не между углами: экран большой, вблизи разница в разы
    vec2 S = fZ.xy, q = (vQ - 0.5) * S; float cx = vQ.x * 2.0 - 1.0, prog = fS.x, st = fS.y, sd = fS.z, t = uTime + sd * 0.37; vec3 e = -vW / vD, N0 = normalize(cross(fX, fY)), N = normalize(N0 - fX * (4.0 * fZ.z * cx / S.x)); float nv = clamp(dot(N, e), 0.0, 1.0), fp = vD * uPx / max(0.20, nv), face = step(0.0, dot(N0, e));
    vec2 mx = dFdx(q) * vec2(1.0, -1.0), my = dFdy(q) * vec2(1.0, -1.0); float lum = max(fL.r, max(fL.g, fL.b)), rr = min(min(S.x, S.y) * 0.035, 0.05), bz = min(0.007 + 0.0062 * min(S.x, S.y), 0.034); vec2 cr = abs(q) - S * 0.5 + rr + bz; float edge = length(max(cr, 0.0)) + min(max(cr.x, cr.y), 0.0) - rr, on = smoothstep(fp * 0.7, -fp * 0.7, edge);      // чёрный кант со скруглёнными углами
    // ---- удары
    float ln = 0.0, wall = 0.0, frost = 0.0, gl = 0.0, sp = 0.0, ink = 0.0; vec2 tl = vec2(0.0); vec3 bar = vec3(0.0); crack(fA, q, fp, ln, wall, frost, gl, sp, tl, ink, bar); crack(fB, q, fp, ln, wall, frost, gl, sp, tl, ink, bar); crack(fC, q, fp, ln, wall, frost, gl, sp, tl, ink, bar); crack(fD, q, fp, ln, wall, frost, gl, sp, tl, ink, bar); float near = smoothstep(0.060, 0.012, fp); wall *= near; frost *= near; gl *= near; sp *= near; ln *= near; tl *= near;
    // ---- картинка
    float dead = fS.w > 0.0 ? max(uTime - fS.w, 0.0) + 1e-3 : 0.0, live0 = st > 1.5 ? 0.0 : 1.0; if (dead > 0.0) live0 = dead < 0.07 ? 1.7 : dead < 0.75 ? step(0.45 + dead * 0.5, h1(floor(dead * 24.0) + sd)) : 0.0; if (dead > 0.0 && S.x > 7.4){ vec2 nb = max(vec2(1.0), floor(S / 1.28 + 0.5)), ib = floor(vQ * nb); float own = dead - 1.7 * h2(ib + sd) - 0.05; live0 = own < 0.0 ? (dead < 0.07 ? 1.6 : 1.0) : own < 0.35 ? step(0.5, h2(ib + floor(dead * 26.0))) : 0.0; } vec3 pic = vec3(0.0);
    if (live0 > 0.0 && on > 0.0){
      vec2 m = vec2(q.x + S.x * 0.5, S.y * 0.5 - q.y) + tl * vec2(0.05, -0.05), pit = vec2(1.0) * clamp(S.y / 320.0, 0.0034, 0.020); float led = smoothstep(pit.x * 0.80, pit.x * 0.26, fp); vec2 mm = mix(m, (floor(m / pit) + 0.5) * pit, smoothstep(0.0, 0.6, led)); float bad = st > 0.5 && st < 1.5 ? 1.0 : 0.0;
      float rough = dead > 0.0 ? 1.0 : fA.w >= 0.0 ? 0.45 * exp(-max(uTime - max(max(fA.z, fB.z), max(fC.z, fD.z)), 0.0) * 2.2) + 0.08 : 0.0; vec2 blk = vec2(0.0); float tn = floor(t * 13.0);
      if (rough > 0.02){ float row = floor(m.y / S.y * 26.0 + h1(tn) * 5.0), a = h2(vec2(row, tn)); if (a > 1.0 - rough * 0.62) mm.x += (h2(vec2(row, tn + 3.0)) - 0.5) * S.x * 0.22 * rough; blk = floor(m / S * vec2(20.0, 11.0)); }      // помехи после удара
      pic = show(fE, mm, t, S, mx, my, sd, bad); if (rough > 0.02 && h2(blk + tn * 1.7) > 1.0 - rough * 0.16) pic *= 0.10;
      if (S.x > 7.4){ vec2 nm = max(vec2(1.0), floor(S / 1.28 + 0.5)), a = m / S * nm, id = floor(a), f = abs(fract(a) - 0.5) * S / nm; float hs = h2(id + sd); pic *= 0.965 + 0.07 * h2(id * 1.7 + sd); if (st > 0.5 && hs > 0.955) pic *= hs > 0.98 ? 0.03 : 0.55; float sm = max(f.x - S.x / nm.x * 0.5, f.y - S.y / nm.y * 0.5); pic *= 1.0 - 0.75 * smoothstep(-0.004 - fp, -0.002, sm) * smoothstep(0.03, 0.006, fp);      // большой щит собран из блоков
        for (int i = 0; i < 4; i++){ vec4 H = i == 0 ? fA : i == 1 ? fB : i == 2 ? fC : fD; if (H.w >= 0.0){ vec2 o = (id + 0.5) / nm * S - vec2(H.x + S.x * 0.5, S.y * 0.5 - H.y); if (length(o) < 1.9 * (0.55 + 0.6 * h2(id + H.w))) pic *= step(0.86, h2(vec2(floor(uTime * 11.0), id.x + id.y * 7.0))) * 0.7 * exp(-max(uTime - H.z, 0.0)); } } }
      // сама матрица: чёрное чуть светится подсветкой, у краёв просвет, сбоку краски бледнеют, по экрану ползёт полоса развёртки; вблизи видны красный, зелёный и синий столбики
      vec2 ed = min(m, S - m); float bl = textureLod(uSmog, m * 0.16 + sd, 0.0).r; pic += vec3(0.0030, 0.0036, 0.0050) * (0.55 + 0.9 * bl + 1.3 * exp(-min(ed.x, ed.y) / 0.045)); float gr1 = dot(pic, vec3(0.3, 0.59, 0.11)); pic = mix(vec3(gr1) * vec3(0.95, 1.0, 1.10) + 0.003, pic, 0.45 + 0.55 * smoothstep(0.10, 0.62, nv)); pic *= 1.0 + 0.045 * sin((m.y / S.y * 1.5 - t * 0.40) * 6.28318) + 0.030 * (h1(floor(t * 24.0) + sd) - 0.5);
      if (led > 0.0){ vec2 f = fract(m / pit), w = vec2(0.045, 0.06) + fp / pit.x * 0.45; vec3 x3 = abs(vec3(f.x) - vec3(0.19, 0.50, 0.81)); vec3 rgb = smoothstep(vec3(0.135 + w.x), vec3(0.135 - w.x), x3) * smoothstep(0.43 + w.y, 0.43 - w.y, abs(f.y - 0.5)); float hi = max(pic.r, max(pic.g, pic.b)), g = min(3.3, 1.35 / max(hi, 0.05)); pic *= mix(vec3(1.0), rgb * g + max(1.0 - 0.28 * g, 0.03), led * 0.94); }
      pic *= live0;
    }
    pic *= 1.0 - ink; float after = dead > 0.0 ? 0.75 * exp(-max(dead - 0.7, 0.0) * 0.22) + 0.10 * step(0.55, h1(floor(uTime * 7.0) + sd)) : st > 2.5 ? (h1(sd + 2.0) > 0.45 ? 0.26 * step(0.25, h1(floor(uTime * 5.0) + sd)) : 0.0) : st > 1.5 ? 0.0 : 1.0; pic += bar * after * (1.0 - ln);
    // ---- стекло поверх: город в отражении, пыль, трещины
    vec4 sm = texture2D(uSmog, q * 0.21 + sd * 0.13), gr = texture2D(uGrain, q * vec2(1.3, 0.35) + sd); vec3 gn = normalize(N + (sm.r - 0.5) * 0.018 * fX + (sm.g - 0.5) * 0.018 * fY + (fX * tl.x + fY * tl.y) * 0.30), r = reflect(-e, gn); float nv2 = clamp(dot(gn, e), 0.0, 1.0), F = 0.045 + 0.955 * pow(1.0 - nv2, 5.0), occ = 0.25 + 0.75 * smoothstep(0.05, 0.35, lum), gs = max(dot(r, uSun), 0.0);
    vec3 rf = city(r, 0.03); rf = rf * rf * 1.5 + rf * 0.12; vec3 sun = (vec3(3.4, 1.9, 0.85) * pow(gs, 900.0) + vec3(0.9, 0.42, 0.14) * pow(gs, 40.0) * 0.45) * smoothstep(0.30, 0.65, lum); float low = smoothstep(0.30, 0.0, vQ.y), old = st > 1.5 ? 1.0 : 0.45, dirt = clamp((smoothstep(0.42, 0.85, sm.r) * 0.24 + smoothstep(0.55, 0.9, gr.r) * 0.12 + low * 0.30 * sm.g + smoothstep(0.05, 0.0, -edge) * 0.12) * old, 0.0, 0.5);
    vec3 dust = vec3(0.33, 0.30, 0.265) * (fL * 0.9 + 0.03), frame = vec3(0.020, 0.021, 0.024) + fL * 0.030 + vec3(0.10, 0.105, 0.115) * (0.4 + lum) * (smoothstep(0.0035 + fp, 0.0, abs(edge - 0.0025)) * 0.7 + smoothstep(0.004 + fp, 0.0, abs(edge - bz)) * 0.35), col = mix(frame, pic * (1.0 - dirt * 0.45) + vec3(0.006, 0.007, 0.009) + fL * 0.006, on) + dust * dirt * 0.36 + (rf * F * 2.5 + sun * (0.22 + F)) * occ * (1.0 - dirt * 0.5);
    if (ln + wall + frost + gl > 0.002){
      vec3 wn = normalize(N * 0.55 + fX * tl.x + fY * tl.y), E = city(reflect(-e, wn), 0.12); E = E * E * 1.3 + E * 0.25; vec3 A = fL * 0.45 + 0.05 + pic * 0.25, sc = uSunC * smoothstep(0.25, 0.60, lum); float w = wall * 0.55; col = mix(col, (E * 1.2 + A * 0.4) * (0.35 + 0.95 * wall) + pic * 0.7, w); col += sc * sp * 1.0; col *= 1.0 - ln * 0.82; col += (A * 0.55 + E * 0.65 + pic * 0.35) * gl; float f = smoothstep(0.0, 0.38, frost) * 0.80; col = mix(col, A * (0.45 + 0.9 * frost) + sc * 0.45 * smoothstep(0.55, 1.0, frost), f); }
    col += live(vW, N) * (0.02 + dirt * 0.14 + frost * 0.14); if (face < 0.5) col = vec3(0.02); gl_FragColor = vec4(throughAir(col, vW, vD), 1.0);
  }`;
/** k — уменьшить лист (телефону хватает трёх четвертей: видеопамять 15 МБ вместо 27). */
export const loadTvPic = (url, k = 1) => new Promise((ok, bad) => { const im = new Image(); im.onload = () => { let s = im; if (k < 1){ s = document.createElement('canvas'); s.width = im.width * k; s.height = im.height * k; const x = s.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, s.width, s.height); } const t = new THREE.Texture(s); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; ok(t); }; im.onerror = () => bad(new Error('не открылась ' + url)); im.src = url; });

/** o: {FOG, LIVE, uniforms, tvs, pic, size — SIZE[язык]}. hit(i, x, y, t, k) — удар в точку (метры от середины), kill(i, t) — погас насовсем, clear() — снова целые. */
export function makeTv(scene, o){
  const U = {...o.uniforms, ...probeU, ...fracU, uTv: {value: o.pic}, uPx: {value: 0.001}}, mat = new THREE.ShaderMaterial({vertexShader: VERT, fragmentShader: FRAG(o.FOG, o.LIVE), uniforms: U, side: THREE.DoubleSide}), group = new THREE.Group(), at = []; group.name = 'tv'; scene.add(group);
  const strip = n => { const g = new THREE.InstancedBufferGeometry(), P = [], I = []; for (let i = 0; i <= n; i++) P.push(i / n, 0, 0, i / n, 1, 0); for (let i = 0; i < n; i++) I.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I); return g; };
  // давно разбитые: удар на месте, которое не меняется от запуска к запуску
  const h = (i, k) => { const v = Math.sin((i + 1) * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); }, home = p => p.st === 3 ? [[(h(p.id, 1) - 0.5) * p.w * 0.55, (h(p.id, 2) - 0.5) * p.h * 0.55, -100, 4 + h(p.id, 3) * 0.99], h(p.id, 4) > 0.45 ? [(h(p.id, 5) - 0.5) * p.w * 0.8, (h(p.id, 6) - 0.5) * p.h * 0.7, -100, Math.floor(h(p.id, 7) * 3.99) + h(p.id, 8) * 0.99] : null, null, null] : [null, null, null, null];
  for (const wide of [0, 1]){
    const L = o.tvs.filter(p => (p.w >= 4.95 ? 1 : 0) === wide), m = L.length; if (!m) continue; const g = strip(wide ? 10 : 6), A = (k, C, nm) => new THREE.InstancedBufferAttribute(new C(m * k), k, nm), C = [0, 1, 2, 3].map(() => A(3, Float32Array)), iL = A(4, Uint8Array, true), iS = A(4, Float32Array), iE = A(4, Float32Array), hits = [0, 1, 2, 3].map(() => A(4, Float32Array));
    L.forEach((p, j) => { for (let k = 0; k < 4; k++) C[k].setXYZ(j, p.q[k][0], p.q[k][1], -p.q[k][2]); for (let k = 0; k < 3; k++) iL.array[j * 4 + k] = p.light[k]; iL.array[j * 4 + 3] = p.flat ? 255 : 0; iS.setXYZW(j, p.prog, p.st, (p.id * 2654435761 >>> 0) % 997 / 7, 0); const k = wordOf(p), up = p.h > p.w, z = (o.size || SIZE.ru)[k]; iE.setXYZW(j, k, up ? 1000 / (0.86 * p.h) : Math.max(z[0] / (0.80 * p.w), z[1] / ((p.w > 4 * p.h ? 0.60 : 0.44) * p.h)), up ? 1 : 0, up ? 440 : z[0] / 2); at[p.id] = {p, j, iS, hits, n: 0}; });
    g.setAttribute('iL', iL); g.setAttribute('iS', iS); g.setAttribute('iE', iE); C.forEach((c, k) => g.setAttribute('c' + k, c)); hits.forEach((a, k) => g.setAttribute('i' + 'ABCD'[k], a)); g.instanceCount = m; const M = new THREE.Mesh(g, mat); M.frustumCulled = false; M.matrixAutoUpdate = false; group.add(M);
  }
  const put = (q, k, v) => { q.hits[k].setXYZW(q.j, ...(v || [0, 0, -1e4, -1])); q.hits[k].needsUpdate = true; }, fresh = q => { home(q.p).forEach((v, k) => put(q, k, v)); q.iS.setW(q.j, 0); q.iS.needsUpdate = true; q.n = 0; }; at.forEach(fresh);
  return {group, mat, U, n: o.tvs.length,
    hit(i, x, y, t, big = false){ const q = at[i]; if (!q) return; const d = q.hits; for (let k = 0; k < Math.min(q.n, 4); k++) if (Math.hypot(d[k].getX(q.j) - x, d[k].getY(q.j) - y) < Math.min(0.32, q.p.h * 0.16)) return; if (q.p.st === 3 && !q.n) q.n = 2; if (q.n > 3) return; put(q, q.n, [x, y, t, (big ? 4 : Math.floor(Math.random() * 3.99)) + Math.random() * 0.99]); q.n++; },
    kill(i, t){ const q = at[i]; if (q && q.p.st < 2){ q.iS.setW(q.j, Math.max(t, 0.01)); q.iS.needsUpdate = true; } },
    clear(){ at.forEach(fresh); }};
}
