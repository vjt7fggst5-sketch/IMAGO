// Приборы на табло кабины: колба с кровью (здоровье), плазменная труба (оружие), батареи рывков, сопла прыжков, звенья цепи, буквы.
// Всё рисует один шейдер на своём маленьком холсте в полной чёткости экрана; блики на стекле берут свет вокруг героя у рамы (cockpit.js).
// В Unity тот же шейдер собирается из этого файла: cockpit/dials/unity.py → ImagoDials.shader, раскладка — HeroHud.cs.
import {tr} from '../lang.js';
import {DF} from './dials-font.js';

export const DIAL_FS = `
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
float fb(vec2 p){ return ns(p) * 0.55 + ns(p * 2.13 + 7.7) * 0.29 + ns(p * 4.31 + 3.1) * 0.16; }
float bx(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float cv(float d){ return clamp(0.5 - d * _Px, 0.0, 1.0); }
float sq(float a){ return a * a; }
float ga(float x, float w){ x /= w; return exp(-x * x); }
vec3 enc(vec3 c){ c = max(c, 0.0); c = c / (1.0 + max(max(c.r, max(c.g, c.b)) - 0.8, 0.0) * 0.75); float m = max(c.r, max(c.g, c.b)); c = mix(c, vec3(m), smoothstep(0.80, 1.8, m) * 0.22); return pow(c, vec3(0.4545)); }
vec3 room(){ return _Front.rgb * 0.45 + (_LeftL.rgb + _RightL.rgb) * 0.22 + vec3(0.20, 0.21, 0.25); }
// сталь вдоль: y поперёк от -1 до 1
vec3 steel(float y, float g){ float s = ga(y + 0.50, 0.16) * 1.15 + ga(y - 0.18, 0.30) * 0.16 + ga(y - 0.86, 0.12) * 0.30; return room() * (0.055 + s * 0.62) * vec3(1.0, 0.97, 0.94) * (0.82 + 0.36 * g); }
// блики на стекле трубы: верхний с разрывами, нижний мягкий, края
vec3 shine(float x, float y, float sd){ float z = sqrt(max(1.0 - y * y, 0.0)), a = ns(vec2(x * 0.42 + sd, sd)), k = smoothstep(0.20, 0.42, a) * (0.55 + 0.45 * ns(vec2(x * 1.7, 4.0 + sd))); return room() * (ga(y + 0.56, 0.085) * k * 1.30 + ga(y + 0.30, 0.16) * 0.10 + ga(y - 0.70, 0.13) * 0.20 + (1.0 - z) * (1.0 - z) * 0.30); }

vec4 blood(vec2 p, vec2 b, vec3 v, vec4 q){          // v: здоровье, след потерянного, запёкшееся; q: наклон, волна, тревога, удар
  float cap = 0.85, r = b.y, X = b.x - cap * 0.55, x0 = -b.x + cap, L = 2.0 * (b.x - cap), y = p.y / (r * 0.90), hs = 0.5 / _Px; vec3 c = vec3(0.0); float al = 0.0, gl = 0.0;
  float xe = x0 + L * v.x, e = xe - p.x + q.x * y * r + y * y * 0.16 + sin(y * 4.0 + _T * 3.1) * 0.05 * (0.4 + abs(q.x)) + q.y * sin(p.x * 1.4 + _T * 9.0) * 0.12; if (v.x > 0.995) e = 9.0;
  float tube = cv(max(abs(p.x) - X, abs(p.y) - r));
  if (tube > 0.0){
    float yc = clamp(y, -1.0, 1.0), z = sqrt(1.0 - yc * yc), sx = p.x - x0;
    c = vec3(0.020, 0.0085, 0.008) * (0.35 + z) + vec3(0.10, 0.012, 0.008) * z * z * 0.26;                                       // пустая часть: тёмное стекло с подсветкой
    float film = fb(vec2(p.x * 1.1, y * 2.2 + 3.0)); c += vec3(0.20, 0.010, 0.005) * smoothstep(0.52, 0.78, film) * exp(min(e, 0.0) * 0.34) * z;           // на стекле остались подтёки
    float inl = smoothstep(-hs, hs, e) * step(0.0005, v.x);
    float w = fb(vec2(sx * 0.42 - _T * 0.16, y * 1.05 + 1.7 * fb(vec2(sx * 0.30 + _T * 0.05, y * 0.8 - _T * 0.07)))), beat = exp(-sq((fract(sx / L * 0.85 - q.w) - 0.5) * 7.0));
    float sw = smoothstep(0.30, 0.72, w); vec3 bl = mix(vec3(0.050, 0.0004, 0.0012), vec3(0.62, 0.008, 0.005), z * z * z * (0.30 + 0.85 * sw)); bl += vec3(0.95, 0.050, 0.014) * ga(yc - 0.44, 0.27) * (0.12 + 0.62 * sw); bl *= 0.95 + 0.75 * beat * (0.5 + q.z); bl += vec3(1.0, 0.13, 0.03) * (exp(-max(e, 0.0) * 4.2) * 0.60 * z);
    for (int i = 0; i < 6; i++){ float k = float(i), s = h21(vec2(k, 3.7)), ph = fract(s * 7.0 + _T * (0.018 + 0.03 * s) * (1.0 + q.y * 3.0)), br = 0.10 + 0.13 * h21(vec2(k, 9.1)); vec2 o = vec2(sx - ph * L * max(v.x, 0.02), y * r - (sin(_T * 0.7 + k * 2.3) * 0.30 - 0.12) * r); float d = length(o) - br; bl = mix(bl, bl * 0.55 + vec3(0.9, 0.10, 0.05) * smoothstep(-0.2, 1.0, o.y / br) * 0.8, cv(d) * 0.75); bl += vec3(1.0, 0.72, 0.62) * cv(length(o + br * vec2(0.35, 0.40)) - br * 0.28) * 0.75; }
    c = mix(c, bl, inl);
    float lg = smoothstep(-hs, hs, x0 + L * v.y - p.x) * (1.0 - inl); c = mix(c, vec3(1.0, 0.24, 0.045) * (0.10 + 2.1 * sq(fb(vec2(p.x * 1.6 + _T * 2.0, y * 2.0)))) * z * z + vec3(1.0, 0.72, 0.40) * exp(-abs(x0 + L * v.y - p.x) * 5.0) * z * 0.7, lg * 0.92);                         // только что потерянное — выгорает
    float hx = p.x - (x0 + L * (1.0 - v.z)) + (fb(vec2(y * 2.0, 5.0)) - 0.5) * 0.9; if (v.z > 0.005){ float cr = fb(vec2(p.x * 1.9, y * 2.6)), cl = smoothstep(0.03, 0.0, abs(cr - 0.5)); c = mix(c, vec3(0.055, 0.020, 0.016) * (0.5 + cr * 1.5) * (0.4 + z) + vec3(0.30, 0.03, 0.01) * cl * z, smoothstep(-hs, hs, hx)); }   // запёкшееся: пока не вылечить
    float tk = abs(fract(sx / L * 10.0 + 0.5) - 0.5) * L / 10.0, half5 = step(abs(abs(sx / L - 0.5) - 0.0), 0.02) , ln = mix(0.42, 0.95, half5); c += room() * 0.55 * cv(tk - 0.045) * step(ln * -1.0 + 1.0, -yc) * step(0.2, sx) * step(sx, L - 0.2);                    // деления на стекле
    c += shine(p.x, yc, 1.3) + vec3(1.0, 0.30, 0.18) * q.z * 0.05; c *= smoothstep(1.02, 0.86, abs(y)) * 0.82 + 0.18; al = tube;
    gl = 0.0;
  }
  float dc = bx(vec2(abs(p.x) - (b.x - cap * 0.5), p.y), vec2(cap * 0.5, r * 1.12), 0.22), cc = cv(dc);
  if (cc > 0.0){ float yc = p.y / (r * 1.12), xx = abs(p.x) - (b.x - cap); vec3 m = steel(yc, h21(floor(vec2(p.x * 22.0, 1.0)))); m *= 0.55 + 0.45 * smoothstep(0.02, 0.10, abs(xx - 0.30)); m *= smoothstep(0.0, 0.16, -dc) * 0.6 + 0.4; m += vec3(0.9, 0.06, 0.02) * ga(xx, 0.16) * 0.35 * step(p.x, 0.0) * step(0.01, v.x); c = mix(c, m, cc); al = max(al, cc); }
  float dg = bx(vec2(p.x - (x0 - b.x * 0.0 + L * v.x * 0.5), p.y), vec2(L * v.x * 0.5, r), 0.5); vec3 g = vec3(1.0, 0.13, 0.06) * exp(-max(dg, 0.0) * 1.35) * 0.20 * (0.8 + 0.5 * q.z) * step(0.004, v.x);
  return vec4(enc(c) * al + g * (1.0 - al), al);
}

vec4 plasma(vec2 p, vec2 b, vec3 v, vec4 col){       // v: сколько, жар, только что выстрелил
  float cap = 0.85, r = b.y, x0 = -b.x + cap, L = 2.0 * (b.x - cap), y = p.y / (r * 0.90), hs = 0.5 / _Px, sx = p.x - x0, al = 0.0; vec3 c = vec3(0.0), k = mix(col.rgb, vec3(1.0, 0.20, 0.05), v.y); float e = L * v.x - sx, tube = cv(max(abs(p.x) - (b.x - cap * 0.55), abs(p.y) - r));
  float fl = 1.0 + v.z * 1.2, pit = L / floor(L / 2.15 + 0.5), cx = (fract(sx / pit) - 0.5) * pit, sp = 1.0 + v.y * 1.6;
  if (tube > 0.0){
    float yc = clamp(y, -1.0, 1.0), z = sqrt(1.0 - yc * yc); c = vec3(0.010, 0.010, 0.013) * (0.4 + z) + k * z * z * 0.022;
    float on = smoothstep(-hs * 2.0, hs * 2.0, e) * step(0.002, v.x), am = 0.30 + 0.25 * v.y;
    float a1 = (fb(vec2(sx * 0.75 - _T * 2.3 * sp, _T * 0.9)) - 0.5) * 2.0 * am, a2 = (fb(vec2(sx * 1.05 - _T * 3.1 * sp, 9.0 - _T * 1.3)) - 0.5) * 2.4 * am, a3 = (fb(vec2(sx * 0.55 + _T * 1.4 * sp, 21.0 + _T * 0.7)) - 0.5) * 2.6 * am;
    float body = fb(vec2(sx * 0.55 - _T * 1.1 * sp, y * 1.3 + _T * 0.25)); vec3 pl = k * z * z * (0.05 + 0.95 * body * body) + k * (0.060 / (abs(yc - a1) + 0.055) + 0.034 / (abs(yc - a2) + 0.05) + 0.030 / (abs(yc - a3) + 0.05)) * 0.50; pl += vec3(1.0, 0.96, 0.92) * (ga(yc - a1, 0.075) * 0.85 + ga(yc - a2, 0.05) * 0.40); pl += k * exp(-max(e, 0.0) * 1.7) * z * 1.2 + vec3(1.0) * exp(-max(e, 0.0) * 6.0) * ga(yc, 0.55) * 0.9;
    c = mix(c, pl * fl, on); c += k * exp(min(e, 0.0) * 1.1) * (1.0 - on) * z * 0.30 * step(0.002, v.x); c += shine(p.x, yc, 5.1) * 0.85; c *= smoothstep(1.02, 0.86, abs(y)) * 0.82 + 0.18; al = tube;
    if (sx > pit * 0.25 && sx < L - pit * 0.25){ float ex = min(cx + pit * 0.5, pit * 0.5 - cx), w = 0.26, rg = cv(ex - w), yy = p.y / r; vec3 m = steel(yy, 0.5) * (0.55 + 0.45 * smoothstep(w, w * 0.45, ex)); float lit = step(0.0, e) * step(0.002, v.x); m += k * lit * (smoothstep(w * 0.45, w, ex) * 0.55 + 0.05) * (1.0 - yy * yy * 0.6); c = mix(c * (0.62 + 0.38 * smoothstep(w, w + 0.30, ex)), m, rg); }       // кольца-катушки: они же деления
  }
  float dc = bx(vec2(abs(p.x) - (b.x - cap * 0.5), p.y), vec2(cap * 0.5, r * 1.14), 0.22), cc = cv(dc);
  if (cc > 0.0){ float xx = abs(p.x) - (b.x - cap); vec3 m = steel(p.y / (r * 1.14), h21(floor(vec2(p.x * 22.0, 2.0)))); m *= 0.50 + 0.50 * smoothstep(0.02, 0.10, abs(xx - 0.30)); m *= smoothstep(0.0, 0.16, -dc) * 0.6 + 0.4; m += k * ga(xx - 0.30, 0.06) * (p.x < 0.0 ? 1.0 : step(0.99, v.x)) * 1.1 * step(0.002, v.x); c = mix(c, m, cc); al = max(al, cc); }
  float dg = bx(vec2(p.x - (x0 + L * v.x * 0.5), p.y), vec2(L * v.x * 0.5, r), 0.5); vec3 g = k * exp(-max(dg, 0.0) * 1.35) * 0.17 * fl * step(0.004, v.x);
  return vec4(enc(c) * al + g * (1.0 - al), al);
}

vec4 cell(vec2 p, vec2 b, vec3 v, vec4 col){         // батарея рывка: заряд, вспышка «готово», зерно
  float r = b.y, tip = 0.36, d = bx(p, vec2(b.x, r * 0.62), 0.12), dg = bx(p, vec2(b.x - tip, r), 0.30), hs = 0.5 / _Px, L = 2.0 * (b.x - tip), sx = p.x + b.x - tip, y = p.y / r, full = step(0.995, v.x); vec3 c = steel(p.y / (r * 0.62), 0.6), k = col.rgb; float al = cv(d), a2 = cv(dg);
  if (a2 > 0.0){
    float yc = clamp(y / 0.92, -1.0, 1.0), z = sqrt(1.0 - yc * yc), e = L * v.x - sx + sin(yc * 3.0 + _T * 4.0 + v.z) * 0.05 + yc * yc * 0.10; if (full > 0.5) e = 3.0; float on = smoothstep(-hs, hs, e) * step(0.01, v.x), w = fb(vec2(sx * 1.2 - _T * 0.55 + v.z * 5.0, yc * 1.1 + v.z)); vec3 q = vec3(0.016, 0.012, 0.012) * (0.4 + z) + k * z * 0.018;
    vec3 f = k * (0.05 + z * z * (0.14 + 1.15 * w * w)) * mix(0.60, 1.15, full); f += k * 0.75 * ga(yc - (w - 0.5) * 0.9, 0.34) * mix(0.4, 1.0, full) + vec3(1.0, 0.80, 0.46) * ga(yc - (w - 0.5) * 0.9, 0.13) * mix(0.15, 0.85, full); f += vec3(1.0, 0.80, 0.50) * exp(-max(e, 0.0) * 7.0) * 0.8 * (1.0 - full); q = mix(q, f, on); q += vec3(1.0, 0.85, 0.6) * v.y * 1.6 * z; q += shine(p.x * 1.6, yc, v.z * 3.0 + 2.0) * 0.9; q *= smoothstep(0.0, 0.14, -dg) * 0.75 + 0.25; c = mix(c, q, a2); al = max(al, a2);
  }
  vec3 g = k * exp(-max(dg, 0.0) * 2.1) * (0.07 * v.x + 0.13 * full + 0.5 * v.y); return vec4(enc(c) * al + g * (1.0 - al), al);
}

vec4 jet(vec2 p, vec2 b, vec3 v, vec4 col){          // сопло прыжка: горит ли, вспышка, зерно
  float r = b.x, l = length(p), al = cv(l - r), an = atan(p.y, p.x), rr = r * 0.74; vec2 n = p / max(l, 0.001); vec3 k = col.rgb, c = room() * (0.05 + 0.62 * sq(max(dot(n, vec2(-0.55, -0.83)), 0.0)) + 0.16 * sq(max(dot(n, vec2(0.5, 0.86)), 0.0))) * (0.7 + 0.3 * smoothstep(r, r * 0.92, l)); float q = l / rr, in_ = cv(l - rr);
  if (in_ > 0.0){ float bl = 0.5 + 0.5 * sin(an * 7.0 + q * 2.4 - _T * mix(0.4, 7.0, v.x)); vec3 i0 = room() * (0.018 + 0.10 * bl * q * (1.0 - q * 0.4)) * smoothstep(1.0, 0.86, q) + vec3(0.008), f = k * (1.25 * exp(-q * q * 2.6) + 0.42 * (0.6 + 0.4 * bl) * smoothstep(1.05, 0.55, q)) + vec3(1.0, 0.90, 0.72) * exp(-q * q * 9.0) * (0.95 + 0.15 * sin(_T * 21.0 + v.z * 2.0)); f += k * ga(q - 0.90, 0.07) * 0.55; i0 = mix(i0, f, v.x) + vec3(1.0, 0.62, 0.26) * v.y * exp(-q * 2.4) * 1.1; i0 += room() * cv(length(p - vec2(-0.30, -0.36) * r) - r * 0.11) * 0.35; c = mix(c, i0, in_); }
  vec3 g = k * exp(-max(l - r, 0.0) * 2.0) * (0.17 * v.x + 0.5 * v.y); return vec4(enc(c) * al + g * (1.0 - al), al);
}

vec4 chainlink(vec2 p, vec2 b, vec3 v, vec4 col){         // звено цепи: заряд, летит ли, зерно
  float w = b.y * 0.27, ox = b.x * 0.40; vec2 a = vec2(b.x - ox - w, b.y - w); float d1 = abs(bx(p + vec2(ox, 0.0), a, a.y)) - w, d2 = abs(bx(p - vec2(ox, 0.0), a, a.y)) - w, ov = step(p.y, 0.0), dd = ov > 0.5 ? d2 : d1, du = ov > 0.5 ? d1 : d2; float al = 0.0, hs = 0.5 / _Px; vec3 c = vec3(0.0), k = mix(col.rgb, vec3(1.0, 0.92, 0.82), v.y * (0.6 + 0.4 * sin(_T * 26.0)));
  float e = (p.x + b.x) / (2.0 * b.x), on = smoothstep(-0.03, 0.03, v.x * 1.06 - 0.03 - e);
  for (int i = 0; i < 2; i++){ float d = i == 0 ? du : dd, m = cv(d), h = clamp(-d / w, 0.0, 1.0), rnd = sqrt(1.0 - sq(1.0 - h)); vec3 s = room() * (0.05 + 0.30 * rnd * smoothstep(0.7, -0.9, p.y / b.y)) , f = k * (0.30 + 0.95 * rnd) + vec3(1.0, 0.88, 0.66) * smoothstep(0.55, 1.0, h) * 0.75; if (i == 1) { c *= mix(1.0, 0.30, cv(d - 0.14)); } c = mix(c, mix(s, f, on), m); al = max(al, m); }
  float dm = min(d1, d2); vec3 g = k * exp(-max(dm, 0.0) * 2.2) * 0.17 * on * (1.0 + v.y); return vec4(enc(c) * al + g * (1.0 - al), al);
}

vec4 keycap(vec2 p, vec2 b, vec3 v, vec4 col){       // клавиша: готовность бежит по краю; готово — горит вся
  float d = bx(p, b, 0.42), al = cv(d), in_ = cv(d + 0.30), a = fract(atan(p.x, -p.y) / 6.2831853 + 1.0), on = smoothstep(0.012, -0.012, a - v.x * 1.02), rd = step(0.995, v.x), y = p.y / b.y; vec3 k = col.rgb, ed = mix(room() * (0.10 + 0.16 * smoothstep(0.5, -1.0, y)), k * 1.15 + vec3(0.35, 0.26, 0.14), max(on, rd) * step(0.01, v.x)), fc = mix(vec3(0.026, 0.020, 0.020) + room() * 0.05 * smoothstep(0.2, -1.0, y), k * (0.62 + 0.42 * smoothstep(1.0, -1.0, y)) + vec3(0.22, 0.15, 0.06) * smoothstep(0.1, -1.0, y), rd);
  fc *= 0.72 + 0.28 * smoothstep(0.0, 0.35, -d - 0.30); fc += vec3(1.0, 0.85, 0.6) * v.y; vec3 c = mix(ed, fc, in_), g = k * exp(-max(d, 0.0) * 2.0) * (0.17 * rd + 0.45 * v.y); return vec4(enc(c) * al + g * (1.0 - al), al);
}

vec4 panel(vec2 p, vec2 b, vec3 v){                  // глубина табло: тёмное стекло, мелкая сетка, отсвет, блик, который ползёт при повороте
  float d = bx(p, b, 0.35), al = cv(d), i = -d; vec2 u = p / b; vec3 c = vec3(0.0105, 0.0070, 0.0072) + vec3(0.085, 0.024, 0.010) * exp(-sq((u.y - 1.25) * 1.35)) * (0.75 + 0.25 * cos(u.x * 1.5)) * mix(1.0, 1.6, v.z);
  vec2 g = abs(fract(p / 0.62) - 0.5) * 0.62; c += vec3(0.20, 0.075, 0.035) * cv(length(g) - 0.055) * 0.30 * (0.35 + 0.65 * smoothstep(-1.0, 1.0, u.y)); c *= 0.30 + 0.70 * smoothstep(0.0, 1.1, i); c += vec3(0.55, 0.20, 0.08) * ga(i - 0.10, 0.07) * 0.22;
  float s = p.x + p.y * 0.62 + v.x, a = smoothstep(-6.2, -6.0, s) * smoothstep(-0.9, -1.1, s) + smoothstep(-0.2, 0.0, s) * smoothstep(1.3, 1.1, s) * 0.7; c += room() * a * 0.020 * (1.1 - u.y); return vec4(enc(c) * 0.93 * al, 0.93 * al);
}

vec4 letter(vec2 q, vec3 m, vec3 v, vec4 col){       // q: место в картинке; m: размер в единицах, вид (0 светится, 1 краска, 2 большие цифры), высота 0–1; v: сияние, сбой
  float s = (texture2D(_Fnt, q).r - 0.5) * 2.0 * FPAD * m.x, al = cv(-s), y = m.z; if (m.y > 0.5 && m.y < 1.5) return vec4(col.rgb * al * col.a, al * col.a);
  float th = 0.058 * m.x, h = clamp(s / th, 0.0, 1.0), big = step(1.5, m.y); float gy = smoothstep(0.05, 0.80, y); vec3 c = col.rgb * mix(vec3(1.0), mix(vec3(1.0, 0.66, 0.44), vec3(1.06), gy), 0.35 + 0.65 * big); c = mix(c * mix(vec3(1.0), vec3(1.0, 0.72, 0.55), 0.85), c, smoothstep(0.0, 0.55, h)); c += vec3(1.0, 0.93, 0.86) * smoothstep(0.45, 1.0, h) * 0.14 * (1.0 + big * gy); c *= 1.0 - big * 0.10 * smoothstep(9.0, 15.0, _Px) * smoothstep(0.2, 0.5, abs(fract(y * m.x * 0.72 * 2.3) - 0.5));
  float o = max(-s, 0.0); vec3 g = mix(col.rgb, vec3(1.0, 0.34, 0.12), 0.62) * (exp(-o * 3.6 / max(m.x * 0.16, 0.42)) * mix(0.22, 0.34, big) + exp(-o * 1.4 / max(m.x * 0.16, 0.42)) * 0.11) * v.x * smoothstep(1.0, 0.72, o / (FPAD * m.x));
  return vec4(min(c, 1.25) * al * col.a + g * (1.0 - al) * col.a, al * col.a);
}

vec4 dial(float kind, vec2 p, vec3 b, vec3 v, vec4 c){
  if (kind < 0.5) return letter(p, b, v, c);
  if (kind < 1.5) return blood(p, b.xy, v, _Bl);
  if (kind < 2.5) return plasma(p, b.xy, v, c);
  if (kind < 3.5) return cell(p, b.xy, v, c);
  if (kind < 4.5) return jet(p, b.xy, v, c);
  if (kind < 5.5) return chainlink(p, b.xy, v, c);
  if (kind < 6.5) return keycap(p, b.xy, v, c);
  if (kind < 7.5) return panel(p, b.xy, v);
  float d = max(abs(p.x) - b.x, abs(p.y) - b.y); return vec4(c.rgb * c.a, 0.0) * smoothstep(1.0, 0.15, abs(p.y) / b.y);      // тонкая черта
}
`;
const FS = `#version 300 es
precision highp float; precision highp int;
#define texture2D texture
#define FPAD ${(DF.pad / DF.em).toFixed(6)}
uniform float _T, _Px, _On; uniform vec4 _Front, _LeftL, _RightL, _Bl; uniform sampler2D _Fnt; in vec3 a, b, d; in vec4 c; out vec4 o;
${DIAL_FS}
void main(){ o = dial(floor(a.z + 0.5), a.xy, b, d, c); }`;
const VS = `#version 300 es
in vec3 aP, aA, aB, aD; in vec4 aC; uniform vec2 _Size; out vec3 a, b, d; out vec4 c; void main(){ a = aA; b = aB; d = aD; c = aC; gl_Position = vec4(aP.x / _Size.x * 2.0 - 1.0, 1.0 - aP.y / _Size.y * 2.0, 0.0, 1.0); }`;

const N = 16, MAXQ = 160, CREAM = [1, 0.955, 0.90], SOFT = [1, 0.62, 0.42], GOLD = [1, 0.36, 0.055], RED = [1, 0.30, 0.17], DIM = [0.62, 0.42, 0.33], INK = [0.09, 0.035, 0.015];
/** Цвет плазмы в трубе — как свечение самого оружия в руках: по видам (TINT в weapons.js), у «Шквала» — огонь. */
export const PLASMA = [[0.12, 0.58, 1.0], [1.0, 0.40, 0.06], [0.66, 0.16, 1.0], [1.0, 0.25, 0.05], [0.04, 0.92, 0.36]];

/** Складывает приборы в список прямоугольников. x, y — в единицах рамы от левого верхнего угла табло. */
export function dialBook(){
  const V = new Float32Array(MAXQ * 6 * N); let n = 0, X = 0, Y = 0, U = 1, A = 1;
  const vert = (x, y, p, q, k, b, v, c) => { const o = n * N; V[o] = x; V[o + 1] = y; V[o + 2] = 0; V[o + 3] = p; V[o + 4] = q; V[o + 5] = k; V[o + 6] = b[0]; V[o + 7] = b[1]; V[o + 8] = b[2]; V[o + 9] = v[0]; V[o + 10] = v[1]; V[o + 11] = v[2]; V[o + 12] = c[0]; V[o + 13] = c[1]; V[o + 14] = c[2]; V[o + 15] = c[3]; n++; };
  const B = {V, get n(){ return n; }, clear(){ n = 0; }, at(x, y, u, a){ X = x; Y = y; U = u; A = a; },
    /** Прибор: середина, полуразмеры, числа; m — запас вокруг под сияние. */
    put(k, x, y, hw, hh, v, c = CREAM, m = 1.6){ if (A < 0.02 || n > MAXQ * 6 - 6) return; const b = [hw, hh, 0], C = [c[0], c[1], c[2], A], P = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]; for (const [i, j] of P){ const p = i * (hw + m), q = j * (hh + m); vert(X + (x + p) * U, Y + (y + q) * U, p, q, k, b, v, C); } },
    wide(s, z, ls = 0){ let w = 0; for (const c of s) w += ((DF.g[c] || DF.g[' '])[6] + ls) * z; return w - ls * z; },
    /** Строка: левый край, нижняя линия, размер шрифта, цвет, вид, сияние. */
    say(x, y, s, z, c, kind = 0, glow = 1, ls = 0, a = 1){ const C = [c[0], c[1], c[2], A * a]; for (const ch of s){ const g = DF.g[ch] || DF.g[' ']; if (g[2] && n < MAXQ * 6 - 6){ const x0 = x + g[4] * z, y0 = y - g[5] * z, x1 = x0 + g[2] / DF.em * z, y1 = y0 + g[3] / DF.em * z, u0 = g[0] / DF.w, v0 = g[1] / DF.h, u1 = (g[0] + g[2]) / DF.w, v1 = (g[1] + g[3]) / DF.h, t0 = g[5] / 0.7, t1 = (g[5] - g[3] / DF.em) / 0.7, v = [glow, 0, 0]; const q = (px, py, u, w, t) => vert(X + px * U, Y + py * U, u, w, 0, [z, kind, t], v, C); q(x0, y0, u0, v0, t0); q(x1, y0, u1, v0, t0); q(x1, y1, u1, v1, t1); q(x0, y0, u0, v0, t0); q(x1, y1, u1, v1, t1); q(x0, y1, u0, v1, t1); } x += (g[6] + ls) * z; } return x; }};
  return B;
}

const W_ = tr({d: 'РЫВКИ', j: 'ПРЫЖКИ', e: 'ВРАГОВ', c: 'ЦЕПЬ'});
/** Раскладка всех табло. s — состояние: hp, lag, hard, st, jf[3], sf[3], jumps, low, red, gun {w, n, slot, k, hot, shot}, ab {t, k, f}, arms [{k, on}], left, slosh, refl, on [3]. */
export function dialSet(B, L, s, touch){
  const O = L.screens, u = L.u, hp = O.hp, gn = O.gun, tp = O.top, W = hp.w / u, H = hp.h / u, num = String(Math.ceil(s.hp)), nc = s.low ? RED : CREAM.map((v, i) => v + ([1, 0.42, 0.28][i] - v) * s.red);
  B.at(hp.x, hp.y - s.top, u, s.on[0]); B.put(7, W / 2, H / 2, W / 2, H / 2, [s.refl, 0, Math.max(s.red, s.low ? 1 : 0)], CREAM, 0.05);
  if (touch){
    B.say(0.95, 7.95, num, 9.4, nc, 2, 1.15, -0.01); const x0 = 18.9, x1 = W - 1.0; B.put(1, (x0 + x1) / 2, 2.72, (x1 - x0) / 2, 1.62, [s.hp / 100, s.lag / 100, s.hard / 100]);
    for (let i = 0; i < 3; i++) B.put(3, x0 + 2.35 + i * 5.05, 6.92, 2.35, 1.24, [s.st[i], s.sf[i], i * 1.7 + 0.4], GOLD); for (let i = 0; i < 3; i++) B.put(4, x1 - 1.3 - (2 - i) * 3.0, 6.92, 1.36, 1.36, [s.jumps[i], s.jf[i], i], GOLD);
  } else {
    B.say(0.75, 5.86, num, 7.5, nc, 2, 1.1, -0.015); B.put(1, W / 2, 7.84, W / 2 - 0.75, 1.32, [s.hp / 100, s.lag / 100, s.hard / 100]); const x0 = W - 15.7;
    B.say(x0, 2.75, W_.d, 1.8, SOFT, 0, 0.8, 0.03); B.say(x0, 5.52, W_.j, 1.8, SOFT, 0, 0.8, 0.03); for (let i = 0; i < 3; i++) B.put(3, W - 1.98 - (2 - i) * 2.72, 2.10, 1.30, 0.90, [s.st[i], s.sf[i], i * 1.7 + 0.4], GOLD); for (let i = 0; i < 3; i++) B.put(4, W - 1.98 - (2 - i) * 2.72, 4.88, 1.10, 1.10, [s.jumps[i], s.jf[i], i], GOLD);
  }
  const g = s.gun, GW = gn.w / u; B.at(gn.x, gn.y - s.top, u, s.on[1]); B.put(7, GW / 2, H / 2, GW / 2, H / 2, [s.refl + 9, 0, 0], CREAM, 0.05); const pc = PLASMA[g.slot === 5 ? 4 : g.slot === 2 && g.v === 0 ? 3 : g.v];
  if (touch){
    const x1 = GW - 13.6; let z = 4.6; const w = B.wide(g.w, z); if (w > x1 - 1.8) z *= (x1 - 1.8) / w; B.say(0.95, 4.05, g.w, z, CREAM, 0, 1); B.put(2, (0.9 + x1) / 2, 6.88, (x1 - 0.9) / 2, 1.46, [g.k, g.hot, g.shot], pc);
    B.put(8, GW - 12.4, H / 2, 0.07, 3.9, [0, 0, 0], [1, 0.45, 0.2, 0.55], 0); const t = String(s.left), cx = GW - 6.3; B.say(cx - B.wide(t, 6.4) / 2, 5.25, t, 6.3, CREAM, 2, 1); B.say(cx - B.wide(W_.e, 2.35) / 2, 8.15, W_.e, 2.35, SOFT, 0, 0.8);
  } else {
    B.say(0.85, 3.12, g.w, 3.55, CREAM, 0, 1); B.say(GW - 0.95 - B.wide(g.n, 2.0, 0.04), 3.12, g.n, 2.0, SOFT, 0, 0.8, 0.04); B.put(2, GW / 2, 4.98, GW / 2 - 0.75, 1.22, [g.k, g.hot, g.shot], pc);
    const a = s.ab, r = a.k >= 1; B.put(6, 2.0, 7.82, 1.18, 1.10, [a.k, a.f, 0], GOLD); B.say(2.0 - B.wide('E', 1.75) / 2, 8.42, 'E', 1.75, r ? INK : SOFT, r ? 1 : 0, 0.6); B.say(3.85, 8.55, a.t, 2.05, r ? CREAM : DIM, 0, r ? 0.9 : 0.35);
    const cx = GW - 1.0; for (let i = 0; i < 2; i++) B.put(5, cx - 1.05 - (1 - i) * 2.75, 7.82, 1.22, 0.80, [s.arms[i].k, s.arms[i].on, i], GOLD); const cw = B.wide(W_.c, 2.05), x = cx - 5.55 - cw, rd = s.arms[0].k >= 1 || s.arms[1].k >= 1; B.say(x, 8.55, W_.c, 2.05, rd ? CREAM : DIM, 0, 0.9); B.put(6, x - 1.75, 7.82, 1.18, 1.10, [Math.max(s.arms[0].k, s.arms[1].k), 0, 0], GOLD); B.say(x - 1.75 - B.wide('Q', 1.75) / 2, 8.42, 'Q', 1.75, rd ? INK : SOFT, rd ? 1 : 0, 0.6);
  }
}
/** Верхнее табло ноутбука: сколько врагов. */
export function dialTop(B, w, h, u, left, refl, on){
  const t = String(left), W = w / u, H = h / u, a = B.wide(W_.e, 1.95, 0.05), b = B.wide(t, 2.9), x = (W - a - b - 1.3) / 2; B.at(0, 0, u, on); B.put(7, W / 2, H / 2, W / 2, H / 2, [refl, 0, 0], CREAM, 0); B.say(x, H / 2 + 0.72, W_.e, 1.95, SOFT, 0, 0.8, 0.05); B.say(x + a + 1.3, H / 2 + 1.03, t, 2.9, CREAM, 0, 1);
}

/** Холст приборов: полоса, на которой лежат левое и правое табло, и отдельная картинка верхнего. */
export function makeDials(box, touch){
  const cv = document.createElement('canvas'), tc = document.createElement('canvas'), dpr = Math.min(3, devicePixelRatio || 1); cv.className = 'fh-dl'; tc.className = 'fh-dl'; cv.setAttribute('aria-hidden', 'true'); tc.setAttribute('aria-hidden', 'true'); box.prepend(cv, tc);
  let gl = null, P = null, loc = {}, buf = null, tex = null, ready = false, flat = null, L = null, S = null, topKey = '', im = new Image(); const B = dialBook();
  const sh = (t, s) => { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('приборы: ' + gl.getShaderInfoLog(h)); return h; };
  const init = () => {
    P = gl.createProgram(); gl.attachShader(P, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(P, sh(gl.FRAGMENT_SHADER, FS)); ['aP', 'aA', 'aB', 'aD', 'aC'].forEach((n, i) => gl.bindAttribLocation(P, i, n)); gl.linkProgram(P); gl.useProgram(P); for (const n of ['_T', '_Px', '_Front', '_LeftL', '_RightL', '_Bl', '_Fnt', '_Size']) loc[n] = gl.getUniformLocation(P, n);
    buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, B.V.byteLength, gl.DYNAMIC_DRAW); [3, 3, 3, 3, 4].reduce((o, k, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, k, gl.FLOAT, false, N * 4, o * 4); return o + k; }, 0);
    tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, im); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clearColor(0, 0, 0, 0); ready = true; topKey = '';
  };
  const load = new Promise((ok, bad) => { im.onload = () => { try { gl = cv.getContext('webgl2', {alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance'}); if (!gl) throw new Error('приборы: нет второго холста WebGL'); init(); ok(); } catch (e){ bad(e); } }; im.onerror = () => bad(new Error('не открылись буквы приборов')); im.src = 'img/dials.png'; });
  load.catch(e => { console.error(e); flat = cv.getContext('2d'); fit(L); }); cv.addEventListener('webglcontextlost', e => { e.preventDefault(); ready = false; }); cv.addEventListener('webglcontextrestored', () => { init(); fit(L); });
  const flush = (w, h) => { gl.viewport(0, cv.height - h, w, h); gl.uniform2f(loc._Size, w / dpr, h / dpr); gl.bufferSubData(gl.ARRAY_BUFFER, 0, B.V.subarray(0, B.n * N)); gl.drawArrays(gl.TRIANGLES, 0, B.n); };
  function fit(l){
    L = l; if (!L) return; const a = L.screens.hp, t = L.screens.top, m = L.u * 0.5, y = a.y - m, h = a.h + m * 2; S = {y, h}; cv.width = Math.round(L.W * dpr); cv.height = Math.round(h * dpr); cv.style.cssText = `left:0;top:${y.toFixed(3)}px;width:${(cv.width / dpr).toFixed(3)}px;height:${(cv.height / dpr).toFixed(3)}px`; tc.style.display = t ? '' : 'none'; topKey = '';
    if (t){ tc.width = Math.round(t.w * dpr); tc.height = Math.round(t.h * dpr); tc.style.cssText = `left:${t.x.toFixed(3)}px;top:${t.y.toFixed(3)}px;width:${t.w.toFixed(3)}px;height:${t.h.toFixed(3)}px`; }
  }
  // второй холст WebGL не дали — простые приборы, но они есть
  function plain(s){ const c = flat, u = L.u, put = (r, a, k, col, b) => { const x = r.x + u, y = r.y - S.y, w = r.w - u * 2; c.fillStyle = '#fff1e4'; c.font = `${r.h * 0.5}px Pribor,sans-serif`; c.fillText(a, x, y + r.h * 0.48); c.textAlign = 'right'; c.fillText(b, x + w, y + r.h * 0.48); c.textAlign = 'left'; c.fillStyle = 'rgba(255,255,255,.14)'; c.fillRect(x, y + r.h * 0.68, w, r.h * 0.2); c.fillStyle = col; c.fillRect(x, y + r.h * 0.68, w * Math.min(1, k), r.h * 0.2); }; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, L.W, L.H); put(L.screens.hp, String(Math.ceil(s.hp)), s.hp / 100, '#f0301a', '◆'.repeat(Math.floor(s.st[0] + s.st[1] + s.st[2]))); put(L.screens.gun, s.gun.w, s.gun.k, '#ffa63f', String(s.left)); }
  return {load, fit, get ready(){ return ready; }, canvas: cv,
    draw(s, lights){
      if (flat && L){ plain(s); return; } if (!ready || !L) return; const c4 = (n, v) => gl.uniform4f(loc[n], v.x, v.y, v.z, 1); gl.uniform1f(loc._T, s.t % 1000); gl.uniform1f(loc._Px, L.u * dpr); c4('_Front', lights.uFront.value); c4('_LeftL', lights.uLeft.value); c4('_RightL', lights.uRight.value); gl.uniform4f(loc._Bl, s.tilt, s.wave, s.low ? 1 : 0, s.beat);
      const t = L.screens.top; if (t){ const k = [s.left, Math.round(s.on[2] * 20), Math.round(s.refl * 3), Math.round(lights.uFront.value.x * 6)].join(); if (k !== topKey){ topKey = k; B.clear(); dialTop(B, t.w, t.h, L.u, s.left, s.refl, s.on[2]); gl.clear(gl.COLOR_BUFFER_BIT); flush(tc.width, Math.min(tc.height, cv.height)); const x = tc.getContext('2d'); x.clearRect(0, 0, tc.width, tc.height); x.drawImage(cv, 0, 0, tc.width, tc.height, 0, 0, tc.width, tc.height); } }
      B.clear(); s.top = S.y; dialSet(B, L, s, touch); gl.clear(gl.COLOR_BUFFER_BIT); flush(cv.width, cv.height);
    }};
}
