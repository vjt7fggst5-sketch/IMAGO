// СОБРАНО КОМАНДОЙ unity_export/mk_glass_shaders.py из js/map/tv.js приложения. Руками не править.
#ifndef IMAGO_TV_CORE
#define IMAGO_TV_CORE
float md(float a, float b) { return a - b * floor(a / b); }
float3 throughAir(float3 c, float3 w, float d) { float3 tr, air = ImagoAirTint(w, d, tr); return c * tr + air * (1.0 - tr); }
TEXTURE2D(_K1);
SAMPLER(sampler_K1);
TEXTURE2D(_K2);
SAMPLER(sampler_K2);
TEXTURE2D(_K3);
SAMPLER(sampler_K3);
float4 K1Tex(float2 t) { return SAMPLE_TEXTURE2D_LOD(_K1, sampler_K1, float2(t.x, 1.0 - t.y), 0.0); }      // у Unity картинка снизу вверх
float4 K2Tex(float2 t) { return SAMPLE_TEXTURE2D_LOD(_K2, sampler_K2, float2(t.x, 1.0 - t.y), 0.0); }
float4 K3Tex(float2 t) { return SAMPLE_TEXTURE2D_LOD(_K3, sampler_K3, float2(t.x, 1.0 - t.y), 0.0); }
TEXTURE2D(_Tv);
SAMPLER(sampler_Tv);
float4 TvTex(float2 t, float2 gx, float2 gy) { return SAMPLE_TEXTURE2D_GRAD(_Tv, sampler_Tv, float2(t.x, 1.0 - t.y), gx, gy); }
static float3 vW, fX, fY, fL, fZ;
static float2 vQ;
static float4 fS, fA, fB, fC, fD, fE;

static const float2 SHEET = float2(2048.0, 3136.0);
float h1(float n){ return frac(sin(n * 12.9898) * 43758.5453); }
float sq(float x){ return x * x; }                                   // не pow(x, 2): у Apple степень отрицательного числа — не число
float h2(float2 p){ return frac(sin(dot(p, float2(12.9898, 78.233))) * 43758.5453); }
// p — точки от середины слова (y вниз); up — буквы столбиком
float3 word(float k, float2 p, float up, float2 gx, float2 gy){ float2 c = up > 0.5 ? float2(256.0, 1024.0) : float2(1024.0, 256.0), o = up > 0.5 ? float2(k * 256.0, 1536.0) : float2(md(k, 2.0) * 1024.0, floor(k * 0.5) * 256.0), q = p + c * 0.5; float m = clamp(max(length(gx), length(gy)) * 0.75, 1.0, 24.0); if (q.x < m || q.y < m || q.x > c.x - m || q.y > c.y - m) return float3(0.0, 0.0, 0.0); return TvTex((o + q) / SHEET, gx / SHEET, gy / SHEET).rgb; }
float3 tint(float k){ return k < 0.5 ? float3(0.10, 0.74, 1.0) : k < 1.5 ? float3(1.0, 0.52, 0.08) : k < 2.5 ? float3(1.0, 0.66, 0.12) : k < 3.5 ? float3(1.0, 0.16, 0.50) : k < 4.5 ? float3(1.0, 0.10, 0.72) : k < 5.5 ? float3(1.0, 0.40, 0.07) : k < 6.5 ? float3(1.0, 0.13, 0.09) : k < 7.5 ? float3(0.10, 1.0, 0.40) : float3(0.50, 0.26, 1.0); }
// горит ли буква n: изредка моргнёт, у неисправного экрана часть букв мертва
float glow(float n, float t, float sd, float bad){ float s = floor(t / 6.0) + n * 7.0 + sd, f = frac(t / 6.0) * 6.0, on = 1.0; if (h1(s) > 0.93 && f < 0.5) on = step(0.5, h1(floor(f * 22.0) + s)) * 0.85 + 0.10; if (bad > 0.5){ float a = h1(n * 3.7 + sd); if (a < 0.30) on = 0.0; else if (a < 0.55) on *= step(0.42, h1(floor(t * 9.0) + n + sd)) * 0.7 + 0.3 * step(0.6, h1(floor(t * 1.3) + n)); } return on * (0.985 + 0.015 * sin(t * 90.0 + n)); }
// m — метры от левого верхнего угла, d — сдвиг дальней стены, w — слово, точек в метре, столбиком ли, половина длины слова
float3 show(float4 w, float2 m, float2 d, float t, float2 S, float2 mx, float2 my, float sd, float bad){
  float2 p = (m - S * 0.5) * w.y, r = p + d * w.y; float3 C = tint(w.x), a = word(w.x, p, w.z, mx * w.y, my * w.y), b = word(w.x, r + float2(0.0, 7.0), w.z, mx * w.y, my * w.y); float R = 8.0, u = (1.0 - a.r) * 60.0 / R, v = (1.0 - b.r) * 60.0 / R, aa = max(length(mx) * w.y / R, 0.04), on = glow(floor(a.g * 10.625), t, sd, bad), on2 = glow(floor(b.g * 10.625), t, sd, bad), part_ = bad > 0.5 ? 0.50 : 1.0;
  // стена за вывеской, освещённая неоном
  float2 hb = w.z > 0.5 ? float2(75.0, w.w) : float2(w.w, 75.0), g = r - clamp(r, -hb, hb); float far_ = length(g), lamp = 1.0 / (1.0 + sq(far_ / 95.0)); float2 q = float2(md(r.x * 1.25 + sd * 131.0, 1022.0) + 1.0, md(r.y * 1.25 + 288.0, 574.0) + 1.0); float3 k = TvTex((float2(0.0, 2560.0) + q) / SHEET, mx * w.y * 1.25 / SHEET, my * w.y * 1.25 / SHEET).rgb; float2 n = k.gb * 2.0 - 1.0, to = -(g / max(far_, 30.0)) - float2(0.0, r.y / 160.0) * exp(-far_ / 40.0);
  float rel = clamp(1.0 + dot(n, to) * -2.6, 0.12, 2.6); float3 c = k.r * (C * (lamp * 0.52 + b.b * 0.70) * part_ * rel + float3(0.030, 0.034, 0.048) * (1.0 - n.y * 0.8));
  c += C * k.r * exp(-max(v - 0.8, 0.0) * 0.55) * 0.55 * lerp(on2, part_, 0.5) * step(0.004, b.r); c *= 1.0 - 0.60 * smoothstep(1.7, 0.8, v) * (1.0 - on2 * 0.6);      // тень трубки на стене
  float body = smoothstep(1.0 + aa, 1.0 - aa, u); c += C * exp(-max(u - 0.9, 0.0) * 1.25) * 0.46 * on * step(0.004, a.r);      // свечение у самой трубки
  float3 tube_ = lerp(C * (1.25 - 0.40 * smoothstep(0.55, 1.0, u)), float3(1.0, 1.0, 1.0) + C * 0.16, exp(-u * u * 3.2) * 0.86), off = float3(0.085, 0.088, 0.096) * (1.35 - u) + C * 0.03; return lerp(c, lerp(off, tube_, on), body);
}
// один удар: трещины, наклон осколков, белая крошка, чернота вокруг и мёртвые полосы
void crack(float4 H, float2 q, float px, inout float ln, inout float wall, inout float frost, inout float gl, inout float sp, inout float2 tl, inout float ink, inout float3 bar){
  if (H.w < 0.0) return; float pat = floor(H.w), ang = (H.w - pat) * 6.28318, R = clamp(0.62 * fZ.y, 0.30, 1.05), age = max(_ImagoGlassT - H.z, 0.0), front = min(1.35, 0.10 + age * 9.0); float2 d = q - H.xy, v = d / R, w = float2(v.x * cos(ang) - v.y * sin(ang), v.x * sin(ang) + v.y * cos(ang)); float hit = length(w), sd = H.w * 7.13 + fS.z;
  // матрица: у удара черно, по краю пятна цвета, вверх и вниз уходят мёртвые столбцы
  float3 n = SAMPLE_TEXTURE2D_LOD(_ImagoSmog, sampler_ImagoSmog, d * 0.55 / R + sd, 0.0).rgb; float grow = min(1.0, 0.25 + age * 1.6), blot = hit + (n.r - 0.5) * 0.62 + (n.g - 0.5) * 0.25; ink = max(ink, smoothstep(0.27 * grow, 0.20 * grow, blot)); float ring = exp(-sq((blot - 0.27 * grow) / 0.030)); bar += (0.5 + 0.5 * cos(6.28318 * (blot * 4.0 + float3(0.0, 0.33, 0.67)))) * ring * 0.9;
  float pw = max(fZ.y / 192.0, 0.004), ci = floor(q.x / pw), cx = abs(d.x) / (R * 0.62), hc = h1(ci + sd * 3.0); if (cx < 1.0 && hc > 0.55 + 0.42 * cx && (h1(ci + sd) < 0.6 ? d.y > 0.0 : d.y < 0.0 || h1(ci + 5.0) < 0.35)){ float z = h1(ci * 1.7 + sd); float3 k = z < 0.42 ? float3(0.0, 0.0, 0.0) : z < 0.56 ? float3(0.1, 1.0, 0.35) : z < 0.70 ? float3(1.0, 0.12, 0.75) : z < 0.85 ? float3(0.15, 0.65, 1.0) : float3(1.0, 1.0, 1.0); float on = step(0.12, h1(ci + floor(_ImagoGlassT * (3.0 + 9.0 * z))));  if (z < 0.42) ink = 1.0; else bar += k * on * 0.85 * min(1.0, age * 8.0); }
  if (hit > 1.0) return; float2 pc = float2(md(pat, 3.0), floor(pat / 3.0)), t = (pc + clamp(w * 0.5 + 0.5, 0.003, 0.997)) / float2(3.0, 2.0); float pu = px / R; float3 b = K3Tex(t).rgb; float a0 = b.r * 1.3, vis = smoothstep(front + 0.02, front - 0.10, a0) * smoothstep(1.0, 0.86, hit); if (vis <= 0.0) return;
  float d0 = K1Tex(t).r, e = max(pu, 0.0010); float3 a = K2Tex(t).rgb; float2 E = float2(e / 6.0, e / 4.0), g = float2(K1Tex(t + float2(E.x, 0.0)).r - K1Tex(t - float2(E.x, 0.0)).r, K1Tex(t + float2(0.0, E.y)).r - K1Tex(t - float2(0.0, E.y)).r); float l = length(g); g = l > 0.002 ? g / l : float2(0.0, 0.0);
  float dd = (d0 * 2.0 - 1.0) * 0.024 + (1.0 - vis) * 0.0045 + 0.0010, aa = pu * 0.8, L = smoothstep(aa, -aa, dd + pu * 0.10) * (0.40 + 0.60 * b.b) * vis; ln = max(ln, L); float2 u = (a.rg * 2.0 - 1.0) * step(0.012, abs(a.r - 0.502) + abs(a.g - 0.502)) * vis; tl += u + (float2(h1(floor(a.r * 40.0) + sd), h1(floor(a.g * 40.0) + sd)) - 0.5) * 0.25 * vis * step(0.02, a.r + a.g); wall = max(wall, a.b * vis * (1.0 - L)); frost = max(frost, b.g * vis); gl = max(gl, exp(-abs(dd - 0.0014) / (0.0006 + pu * 0.42)) * vis * (0.25 + 0.75 * b.b) * step(0.002, l) * (0.12 + 0.88 * smoothstep(-0.25, 0.85, dot(float2(g.x * cos(ang) + g.y * sin(ang), g.y * cos(ang) - g.x * sin(ang)), float2(0.45, 0.89)))));
  float2 sl_ = normalize(float2(dot(_ImagoSun, fX), dot(_ImagoSun, fY)) + 1e-4); float ph = dot(g, sl_) - (a.b * 1.5 - 0.55); sp = max(sp, (a.b > 0.02 ? exp(-ph * ph * 26.0) * a.b : 0.0) * vis * (1.0 - L));
}
float3 TvShade()
{
  float vD = length(vW);      // по точке, а не между углами: экран большой, вблизи разница в разы
  float2 S = fZ.xy, q = (vQ - 0.5) * S; float cx = vQ.x * 2.0 - 1.0, prog = fS.x, st = fS.y, sd = fS.z, t = _ImagoGlassT + sd * 0.37; float3 e = -vW / vD, N0 = normalize(cross(fY, fX)), N = normalize(N0 - fX * (4.0 * fZ.z * cx / S.x)); float nv = clamp(dot(N, e), 0.0, 1.0), fp = vD * _ImagoPx / max(0.20, nv), face = step(0.0, dot(N0, e));
  float2 mx = ddx(q) * float2(1.0, -1.0), my = ddy(q) * float2(1.0, -1.0); float lum = max(fL.r, max(fL.g, fL.b)), rr = min(min(S.x, S.y) * 0.035, 0.05), bz = min(0.007 + 0.0062 * min(S.x, S.y), 0.034); float2 cr = abs(q) - S * 0.5 + rr + bz; float edge = length(max(cr, 0.0)) + min(max(cr.x, cr.y), 0.0) - rr, on = smoothstep(fp * 0.7, -fp * 0.7, edge);      // чёрный кант со скруглёнными углами
  // ---- удары
  float ln = 0.0, wall = 0.0, frost = 0.0, gl = 0.0, sp = 0.0, ink = 0.0; float2 tl = float2(0.0, 0.0); float3 bar = float3(0.0, 0.0, 0.0); crack(fA, q, fp, ln, wall, frost, gl, sp, tl, ink, bar); crack(fB, q, fp, ln, wall, frost, gl, sp, tl, ink, bar); crack(fC, q, fp, ln, wall, frost, gl, sp, tl, ink, bar); crack(fD, q, fp, ln, wall, frost, gl, sp, tl, ink, bar); float close_ = smoothstep(0.060, 0.012, fp); wall *= close_; frost *= close_; gl *= close_; sp *= close_; ln *= close_; tl *= close_;
  // ---- картинка
  float dead = fS.w > 0.0 ? max(_ImagoGlassT - fS.w, 0.0) + 1e-3 : 0.0, live0 = st > 1.5 ? 0.0 : 1.0; if (dead > 0.0) live0 = dead < 0.07 ? 1.7 : dead < 0.75 ? step(0.45 + dead * 0.5, h1(floor(dead * 24.0) + sd)) : 0.0; float3 pic = float3(0.0, 0.0, 0.0);
  if (live0 > 0.0 && on > 0.0){
    float2 m = float2(q.x + S.x * 0.5, S.y * 0.5 - q.y) + tl * float2(0.05, -0.05), pit = float2(1.0, 1.0) * clamp(S.y / 320.0, 0.0034, 0.020); float led = smoothstep(pit.x * 0.80, pit.x * 0.26, fp); float2 mm = lerp(m, (floor(m / pit) + 0.5) * pit, smoothstep(0.0, 0.6, led)); float bad = st > 0.5 && st < 1.5 ? 1.0 : 0.0;
    float rough = dead > 0.0 ? 1.0 : fA.w >= 0.0 ? 0.45 * exp(-max(_ImagoGlassT - max(max(fA.z, fB.z), max(fC.z, fD.z)), 0.0) * 2.2) + 0.08 : 0.0; float2 blk = float2(0.0, 0.0); float tn = floor(t * 13.0);
    if (rough > 0.02){ float row = floor(m.y / S.y * 26.0 + h1(tn) * 5.0), a = h2(float2(row, tn)); if (a > 1.0 - rough * 0.62) mm.x += (h2(float2(row, tn + 3.0)) - 0.5) * S.x * 0.22 * rough; blk = floor(m / S * float2(20.0, 11.0)); }      // помехи после удара
    float2 dp = -float2(dot(e, fX), -dot(e, fY)) / max(nv, 0.38) * min(S.y, S.x) * 0.085; pic = show(fE, mm, dp, t, S, mx, my, sd, bad); if (rough > 0.02 && h2(blk + tn * 1.7) > 1.0 - rough * 0.16) pic *= 0.10;
    if (S.x > 7.4){ float2 nm = max(float2(1.0, 1.0), floor(S / 1.28 + 0.5)), a = m / S * nm, id = floor(a), f = abs(frac(a) - 0.5) * S / nm; float hs = h2(id + sd); pic *= 0.965 + 0.07 * h2(id * 1.7 + sd); if (st > 0.5 && hs > 0.955) pic *= hs > 0.98 ? 0.03 : 0.55; float sm = max(f.x - S.x / nm.x * 0.5, f.y - S.y / nm.y * 0.5); pic *= 1.0 - 0.75 * smoothstep(-0.004 - fp, -0.002, sm) * smoothstep(0.03, 0.006, fp);      // большой щит собран из блоков
      for (int i = 0; i < 4; i++){ float4 H = i == 0 ? fA : i == 1 ? fB : i == 2 ? fC : fD; if (H.w >= 0.0){ float2 o = (id + 0.5) / nm * S - float2(H.x + S.x * 0.5, S.y * 0.5 - H.y); if (length(o) < 1.9 * (0.55 + 0.6 * h2(id + H.w))) pic *= step(0.86, h2(float2(floor(_ImagoGlassT * 11.0), id.x + id.y * 7.0))) * 0.7 * exp(-max(_ImagoGlassT - H.z, 0.0)); } } }
    // сама матрица: чёрное чуть светится подсветкой, у краёв просвет, сбоку краски бледнеют, по экрану ползёт полоса развёртки; вблизи видны красный, зелёный и синий столбики
    float2 ed = min(m, S - m); float bl = SAMPLE_TEXTURE2D_LOD(_ImagoSmog, sampler_ImagoSmog, m * 0.16 + sd, 0.0).r; pic += float3(0.016, 0.021, 0.034) * (0.55 + 0.9 * bl + 1.3 * exp(-min(ed.x, ed.y) / 0.045)); float gr1 = dot(pic, float3(0.3, 0.59, 0.11)); pic = lerp(float3(gr1, gr1, gr1) * float3(0.95, 1.0, 1.10) + 0.012, pic, 0.45 + 0.55 * smoothstep(0.10, 0.62, nv)); pic *= 1.0 + 0.045 * sin((m.y / S.y * 1.5 - t * 0.40) * 6.28318) + 0.030 * (h1(floor(t * 24.0) + sd) - 0.5);
    if (led > 0.0){ float2 f = frac(m / pit), w = float2(0.045, 0.06) + fp / pit.x * 0.45; float3 x3 = abs(float3(f.x, f.x, f.x) - float3(0.19, 0.50, 0.81)); float3 rgb = smoothstep(float3(0.135 + w.x, 0.135 + w.x, 0.135 + w.x), float3(0.135 - w.x, 0.135 - w.x, 0.135 - w.x), x3) * smoothstep(0.43 + w.y, 0.43 - w.y, abs(f.y - 0.5)); float hi = max(pic.r, max(pic.g, pic.b)), g = min(3.3, 1.35 / max(hi, 0.05)); pic *= lerp(float3(1.0, 1.0, 1.0), rgb * g + max(1.0 - 0.28 * g, 0.03), led * 0.94); }
    pic *= live0;
  }
  pic *= 1.0 - ink; float after = dead > 0.0 ? 0.75 * exp(-max(dead - 0.7, 0.0) * 0.22) + 0.10 * step(0.55, h1(floor(_ImagoGlassT * 7.0) + sd)) : st > 2.5 ? (h1(sd + 2.0) > 0.45 ? 0.26 * step(0.25, h1(floor(_ImagoGlassT * 5.0) + sd)) : 0.0) : st > 1.5 ? 0.0 : 1.0; pic += bar * after * (1.0 - ln);
  // ---- стекло поверх: город в отражении, пыль, трещины
  float4 sm = SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, q * 0.21 + sd * 0.13), gr = SAMPLE_TEXTURE2D(_ImagoGrain, sampler_ImagoGrain, q * float2(1.3, 0.35) + sd); float3 gn = normalize(N + (sm.r - 0.5) * 0.018 * fX + (sm.g - 0.5) * 0.018 * fY + (fX * tl.x + fY * tl.y) * 0.30), r = reflect(-e, gn); float nv2 = clamp(dot(gn, e), 0.0, 1.0), F = 0.045 + 0.955 * pow(1.0 - nv2, 5.0), occ = 0.25 + 0.75 * smoothstep(0.05, 0.35, lum), gs = max(dot(r, _ImagoSun), 0.0);
  float3 rf = ImagoMirror(r, 0.03); rf = rf * rf * 1.5 + rf * 0.12; float3 sun = (float3(3.4, 1.9, 0.85) * pow(gs, 900.0) + float3(0.9, 0.42, 0.14) * pow(gs, 40.0) * 0.45) * smoothstep(0.30, 0.65, lum); float low = smoothstep(0.30, 0.0, vQ.y), old = st > 1.5 ? 1.0 : 0.45, dirt = clamp((smoothstep(0.42, 0.85, sm.r) * 0.24 + smoothstep(0.55, 0.9, gr.r) * 0.12 + low * 0.30 * sm.g + smoothstep(0.05, 0.0, -edge) * 0.12) * old, 0.0, 0.5);
  float3 dust = float3(0.33, 0.30, 0.265) * (fL * 0.9 + 0.03), frame = float3(0.020, 0.021, 0.024) + fL * 0.030 + float3(0.10, 0.105, 0.115) * (0.4 + lum) * (smoothstep(0.0035 + fp, 0.0, abs(edge - 0.0025)) * 0.7 + smoothstep(0.004 + fp, 0.0, abs(edge - bz)) * 0.35), col = lerp(frame, pic * (1.0 - dirt * 0.45) + float3(0.006, 0.007, 0.009) + fL * 0.006, on) + dust * dirt * 0.36 + (rf * F * 2.5 + sun * (0.22 + F)) * occ * (1.0 - dirt * 0.5);
  if (ln + wall + frost + gl > 0.002){
    float3 wn = normalize(N * 0.55 + fX * tl.x + fY * tl.y), E = ImagoMirror(reflect(-e, wn), 0.12); E = E * E * 1.3 + E * 0.25; float3 A = fL * 0.45 + 0.05 + pic * 0.25, sc = _ImagoSunC * smoothstep(0.25, 0.60, lum); float w = wall * 0.55; col = lerp(col, (E * 1.2 + A * 0.4) * (0.35 + 0.95 * wall) + pic * 0.7, w); col += sc * sp * 1.0; col *= 1.0 - ln * 0.82; col += (A * 0.55 + E * 0.65 + pic * 0.35) * gl; float f = smoothstep(0.0, 0.38, frost) * 0.80; col = lerp(col, A * (0.45 + 0.9 * frost) + sc * 0.45 * smoothstep(0.55, 1.0, frost), f); }
  col += ImagoLive(vW + GetCameraPositionWS(), N) * (0.02 + dirt * 0.14 + frost * 0.14); if (face < 0.5) col = float3(0.02, 0.02, 0.02); return throughAir(col, vW, vD);
}
#endif
