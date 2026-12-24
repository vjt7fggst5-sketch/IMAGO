// СОБРАНО КОМАНДОЙ unity_export/mk_glass_shaders.py из js/map/frac.js приложения. Руками не править.
#ifndef IMAGO_FRAC_CORE
#define IMAGO_FRAC_CORE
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
TEXTURE2D(_Pan);
SAMPLER(sampler_Pan);
float4 PanTex(float2 t) { return SAMPLE_TEXTURE2D_LOD(_Pan, sampler_Pan, float2(t.x, 1.0 - t.y), 0.0); }
static float3 vW, vN, vTx, vTy, vLt, fE, vSx, vSy;
static float2 vq, vQ, vg, fC;
static float4 fA, fB;
static float vD, vRim, vFly;
float h1(float n){ return frac(sin(n * 12.9898) * 43758.5453); }
float3 pano(float3 r, float k){ float2 o = clamp(ImagoOcta(r) * 512.0, 1.0, 511.0) + float2(md(k, 4.0), floor(k / 4.0)) * 512.0; float3 v = PanTex(o / float2(2048.0, 1536.0)).rgb; return v * v * 4.0; }
float4 FracShade()
{
  float R = fA.y, kind = fA.z, front = fB.x, sd = fB.y, s2 = fB.z; float3 e = -vW / vD, N = normalize(vN), X = normalize(vTx), Y = normalize(vTy); float face = dot(N, e) < 0.0 ? -1.0 : 1.0, fp = vD * _ImagoPx / max(0.25, abs(dot(e, N))), pu = fp / R, lum = max(vLt.r, max(vLt.g, vLt.b)), close_ = smoothstep(0.050, 0.010, fp), hit = length(vq);
  // ---- рисунок трещин
  float2 pc = float2(md(fA.x, 3.0), floor(fA.x / 3.0)), t = (pc + clamp(vq * 0.5 + 0.5, 0.003, 0.997)) / float2(3.0, 2.0); float ln = 0.0, wall = 0.0, frost = 0.0, glint = 0.0, spec = 0.0, dice = step(4.5, fA.x); float2 g = float2(0.0, 0.0), tl = float2(0.0, 0.0);
  if (close_ > 0.0 && front > 0.0){
    float3 b = K3Tex(t).rgb; float age = b.r * 1.3, v = smoothstep(front + 0.02, front - 0.10, age);
    if (v > 0.0){
      float d0 = K1Tex(t).r, q = max(pu, 0.0010); float3 a = K2Tex(t).rgb; float2 E = float2(q / 6.0, q / 4.0); g = float2(K1Tex(t + float2(E.x, 0.0)).r - K1Tex(t - float2(E.x, 0.0)).r, K1Tex(t + float2(0.0, E.y)).r - K1Tex(t - float2(0.0, E.y)).r); float gl = length(g); g = gl > 0.002 ? g / gl : float2(0.0, 0.0);
      float d = (d0 * 2.0 - 1.0) * 0.024 + (1.0 - v) * 0.0045, aa = pu * 0.8, nr = exp(-max(d, 0.0) / 0.0055) * step(0.002, gl);
      ln = smoothstep(aa, -aa, d + pu * 0.10) * (0.40 + 0.60 * b.b) * v; tl = (a.rg * 2.0 - 1.0) * step(0.012, abs(a.r - 0.502) + abs(a.g - 0.502)) * v; wall = a.b * v * (1.0 - ln); frost = b.g * v; g *= nr * v;
      float2 sl = normalize(float2(dot(_ImagoSun, X), dot(_ImagoSun, Y)) + 1e-4); float ph = dot(g, sl) - (a.b * 1.5 - 0.55); spec = (a.b > 0.02 ? exp(-ph * ph * 26.0) * a.b : 0.0) * v * (1.0 - ln); glint = exp(-abs(d - 0.0016) / (0.0009 + pu * 0.5)) * v * (0.4 + 0.6 * b.b) * step(0.002, gl);
    }
  }
  // каждый кусок чуть повёрнут: отражение ломается на трещинах, как в разбитом зеркале
  float cracked = smoothstep(front + 0.06, front - 0.10, hit) * step(0.001, front); float2 own = (float2(h1(fA.w + 1.7), h1(fA.w + 8.3)) - 0.5) * 0.15 * cracked * (1.0 - dice * 0.6); float3 bend = X * (tl.x * 0.30 + own.x) + Y * (tl.y * 0.30 + own.y);
  // ---- само стекло: те же строки, что у целого (windows.js, clear.js), чтобы подмена не была видна
  float3 wob = float3(h1(s2 + 60.0) - 0.5, h1(s2 + 61.0) - 0.5, h1(s2 + 62.0) - 0.5) * 0.030; float4 sm = SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, vg * 0.21 + sd * 0.13), gr = SAMPLE_TEXTURE2D(_ImagoGrain, sampler_ImagoGrain, vg * float2(1.3, 0.35) + (kind > 0.5 ? sd : 0.0)); wob += (sm.rgb - 0.5) * 0.022; float bul = kind > 2.5 ? 0.30 : kind > 1.5 ? 0.46 : 0.0;
  float3 gn = normalize(N * face + (X * (vQ.x - 0.5) + Y * (vQ.y - 0.5) * 0.8) * bul * 2.0 * face + wob + bend), r = reflect(-e, gn); float nv = clamp(dot(gn, e), 0.0, 1.0), edge = min(min(vQ.x, 1.0 - vQ.x) * fC.x, min(vQ.y, 1.0 - vQ.y) * fC.y), gs = max(dot(r, _ImagoSun), 0.0), F, al; float3 col, rf = ImagoMirror(r, kind < 0.5 ? 0.05 : 0.02), sunny = float3(3.4, 1.9, 0.85) * pow(gs, 900.0) + float3(0.9, 0.42, 0.14) * pow(gs, 40.0) * 0.5;
  if (kind < 0.5){
    F = 0.10 + 0.90 * pow(1.0 - nv, 5.0); rf = lerp(pano(r, fB.w), rf, 0.12 + 0.88 * smoothstep(0.02, 0.10, fp)); rf = rf * rf * 1.5 + rf * 0.12; float dirt = clamp(smoothstep(0.30, 0.0, edge) * 0.35 + smoothstep(0.45, 0.85, sm.r) * 0.45 + smoothstep(0.55, 0.9, gr.r) * smoothstep(0.2, 0.9, vQ.y) * 0.22, 0.0, 0.75); float3 dc = float3(0.32, 0.29, 0.255) * vLt;
    col = rf * F * 3.2 + sunny * smoothstep(0.42, 0.75, lum) * (0.3 + F); al = 1.0 - (1.0 - F) * 0.82; float m = dirt * 0.42; col = lerp(col, dc, m); al = lerp(al, 1.0, m);
  } else {
    F = 0.075 + 0.925 * pow(1.0 - nv, 5.0); float occ = 0.25 + 0.75 * smoothstep(0.05, 0.35, lum), low = smoothstep(0.55, 0.0, vQ.y), dirt = clamp(smoothstep(0.22, 0.0, edge) * 0.26 + smoothstep(0.42, 0.85, sm.r) * 0.30 + smoothstep(0.55, 0.9, gr.r) * 0.13 + low * 0.10 * sm.g, 0.0, 0.55), base = kind > 2.5 ? 0.20 : kind > 1.5 ? 0.17 : 0.09; rf = rf * rf * 1.5 + rf * 0.12;
    al = clamp(1.0 - (1.0 - base) * (1.0 - dirt * 0.72) * (1.0 - F * 0.75), 0.0, 0.97); col = float3(0.020, 0.034, 0.034) * base + float3(0.33, 0.30, 0.265) * (vLt * 0.9 + 0.04) * dirt * 0.62 + (rf * F * 2.7 + sunny * smoothstep(0.30, 0.65, lum) * (0.25 + F)) * occ * (1.0 - dirt * 0.6);
  }
  if (vFly > 0.0){ float3 E = ImagoMirror(r, 0.18); float k = vFly * (0.20 + 0.10 * h1(fA.w + 4.0) + 0.50 * F); col = lerp(col, E * E * 1.7 + E * 0.35 + vLt * 0.05, k); al = lerp(al, 1.0, k * 0.8); }      // кусок летит и ловит свет со всех сторон
  // ---- трещина: стенка внутри стекла ловит город и солнце, щель тёмная, край блестит, у удара — толчёное стекло
  if (ln + wall + frost + glint > 0.002){
    float3 wn = normalize(N * face * 0.55 + X * g.x + Y * g.y), wr = reflect(-e, wn), E = ImagoMirror(wr, 0.12); E = E * E * 1.3 + E * 0.25; float3 A = vLt * 0.55 + ImagoMirror(N * face, 0.8) * 0.45, sc = _ImagoSunC * smoothstep(0.25, 0.60, lum); float li = dot(wn, _ImagoSun);
    float w = wall * (0.62 - 0.22 * dice) * close_; col = lerp(col, (E * 1.35 + A * 0.55) * (0.35 + 0.95 * wall), w); al = lerp(al, 1.0, w * 0.80); col += sc * spec * 1.25 * close_;
    float dk = ln * (0.80 - 0.45 * dice) * close_; col *= 1.0 - dk; al = lerp(al, 1.0, dk); float gt = glint * close_; col += (A * 0.60 + E * 0.70 + sc * 0.45 * max(li, 0.0)) * gt * (0.35 + 0.65 * smoothstep(-0.35, 0.85, dot(g, float2(0.45, 0.89)))); al = max(al, gt * 0.55);
    float f = smoothstep(0.0, 0.38, frost) * 0.86 * close_; col = lerp(col, A * (0.50 + 0.95 * frost) + sc * 0.50 * smoothstep(0.55, 1.0, frost), f); al = lerp(al, 1.0, f);
  }
  // голый край куска: стекло толстое, торец светится зеленоватым
  float rim = 0.0; if (fE.z > 0.0 && close_ > 0.0){
    float3 M = normalize(vSx * fE.x + vSy * fE.y); float d = vRim * fE.z, me = dot(e, M), ne = max(abs(dot(e, N)), 0.12), wide = min(0.007 * abs(me) / ne, 0.022), rip = SAMPLE_TEXTURE2D_LOD(_ImagoSmog, sampler_ImagoSmog, vg * 5.3 + fA.w, 0.0).g - 0.5, see = smoothstep(wide * (1.0 + rip * 0.7) + fp * 0.8, wide * (1.0 + rip * 0.7) - fp * 0.4, d), lip = smoothstep(fp * 1.7, fp * 0.5, d) + 0.7 * smoothstep(fp * 1.1, 0.0, abs(d - wide)) * step(fp * 1.5, wide);
    float3 wn = normalize(M * (me < 0.0 ? -1.0 : 1.0) + N * face * (0.25 + rip * 0.45)), E = ImagoMirror(reflect(-e, wn), 0.10); E = E * E * 1.4 + E * 0.22; float li = max(dot(M, _ImagoSun), 0.0) * smoothstep(0.25, 0.60, lum), up = 0.35 + 0.65 * smoothstep(-0.4, 0.9, abs(M.y) * 0.6 + rip);
    float w = see * 0.72; col = lerp(col, float3(0.10, 0.19, 0.17) * (vLt * 0.9 + 0.05) + E * (0.75 + 0.35 * rip) + _ImagoSunC * li * 0.30, w); al = lerp(al, 1.0, w * 0.85); float k = clamp(lip, 0.0, 1.0) * up; col += (float3(0.34, 0.46, 0.43) * (vLt * 0.8 + 0.04) + E * 0.9 + _ImagoSunC * li * 0.7) * k * (0.60 - 0.24 * vFly); al = max(al, k * 0.55); rim = max(w, k);
  }
  col += ImagoLive(vW + GetCameraPositionWS(), N * face) * (0.03 + 0.16 * (frost + wall * 0.6 + rim)) ; al = clamp(al, 0.02, 1.0); return float4(throughAir(col / al, vW, vD), al);
}
#endif
