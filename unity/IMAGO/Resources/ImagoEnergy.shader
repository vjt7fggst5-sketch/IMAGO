// IMAGO — энергия: молнии, огонь, дым, волны, руны, провалы. Файл собран из шейдера приложения (js/fx/energy-glsl.js) программой unity_export/mk_energy_shader.py — вид один и тот же.
// Вершины: POSITION, TEXCOORD0 (u, v), TEXCOORD1 (вид, распад, зерно, сила), TEXCOORD2 (середина), TEXCOORD3 (край, закрывает ли фон). К виду того, что лежит на полу, прибавлено 100.
Shader "IMAGO/Energy"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent+10" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }
        Pass
        {
            Name "ImagoEnergy"
            Tags { "LightMode"="UniversalForward" }
            Blend One OneMinusSrcAlpha
            ZWrite Off
            ZTest Always
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"
            #include "ImagoSkyCommon.hlsl"

            TEXTURE2D(_ImagoNoise);         // шум: облака, жилы, щели, случайные числа (EnergyNoise.cs)
            SAMPLER(sampler_ImagoNoise);
            float _ImagoEnergyT;
            static float elod = 0.0;        // какую уменьшенную копию шума читать

            float emod(float a, float b) { return a - b * floor(a / b); }

            // сколько метров от этой точки до поверхности за ней (по глубине кадра)
            float Behind(float4 pos) { return LinearEyeDepth(LoadSceneDepth(uint2(pos.xy)), _ZBufferParams) - pos.w; }

  float en(float2 p){ float2 i = floor(p), f = frac(p); f = f * f * (3.0 - 2.0 * f); return SAMPLE_TEXTURE2D_LOD(_ImagoNoise, sampler_ImagoNoise, (i + f + 0.5) / 256.0, max(elod - 4.0, 0.0)).a; }
  float eh(float2 p){ return SAMPLE_TEXTURE2D_LOD(_ImagoNoise, sampler_ImagoNoise, (floor(p) + 0.5) / 256.0, max(elod - 4.0, 0.0)).a; }
  float ef(float2 p){ return SAMPLE_TEXTURE2D_LOD(_ImagoNoise, sampler_ImagoNoise, p / 16.0, elod).r; }
  float ev(float2 p){ return SAMPLE_TEXTURE2D_LOD(_ImagoNoise, sampler_ImagoNoise, p / 16.0, elod).g; }
  float ec(float2 p){ return SAMPLE_TEXTURE2D_LOD(_ImagoNoise, sampler_ImagoNoise, p / 8.0, elod + 1.0).b; }
  float ev0(float2 p){ return SAMPLE_TEXTURE2D_LOD(_ImagoNoise, sampler_ImagoNoise, p / 16.0, 0.0).g; }              // по кругу (через atan) — без уменьшенных копий, иначе шов
  float ef0(float2 p){ return SAMPLE_TEXTURE2D_LOD(_ImagoNoise, sampler_ImagoNoise, p / 16.0, 0.0).r; }
  float e01(float x, float y){ return SAMPLE_TEXTURE2D_LOD(_ImagoNoise, sampler_ImagoNoise, (floor(float2(x, y)) + 0.5) / 256.0, 0.0).a; }
  float ering(float x, float n, float y){ float i = floor(x), f = x - i; f = f * f * (3.0 - 2.0 * f); return lerp(e01(emod(i, n), y), e01(emod(i + 1.0, n), y), f); }      // шум по кругу из n отрезков
  float eline(float d, float w){ return clamp(1.0 - abs(d) / w, 0.0, 1.0); }
  // раскалённое: 0 — тёмный край, 0.5 — цвет, 1 — горячая середина ярче белого
  float3 ehot(float h, float3 A, float3 B){ float3 c = lerp(B * 0.10, B * 1.15, smoothstep(0.0, 0.38, h)); c = lerp(c, A * 1.55, smoothstep(0.34, 0.74, h)); return c + A * 2.2 * smoothstep(0.72, 1.12, h); }
  float4 energy(float2 uv, float4 P, float3 A, float3 B, float al, float T, float3 V, float3 S, float3 W, float near){
    float k = P.x, life = P.y, sd = P.z, pw = P.w; float3 c = float3(0.0, 0.0, 0.0); float a = 0.0, q1 = clamp(1.0 - life, 0.0, 1.0);
    if (k < 0.5){                                       // молния: белое ядро блуждает поперёк ленты, рядом нити и мелкие волоски; al — насколько темнит фон под собой, чтобы было видно и на светлом
      float u = uv.x, v = uv.y, w = (en(float2(u * 5.0 + sd * 31.0, T * 13.0)) - 0.5) * 0.72, w2 = (en(float2(u * 8.0 - sd * 17.0, T * 19.0 + 5.0)) - 0.5) * 1.5;
      float n = ef(float2(u * 3.2 + sd * 9.0, v * 1.6 + T * 5.0)), er = smoothstep(life - 0.12, life + 0.10, n * 0.86 + 0.10), ed = clamp((1.0 - abs(v)) * 3.0, 0.0, 1.0);
      float d = abs(v - w), core = pow(eline(d, 0.24), 1.5), hot = 0.030 / (d + 0.030) * ed, fil = pow(eline(v - w2, 0.11), 2.0) * 0.8, hair = pow(ev(float2(u * 2.3 + sd * 13.0, v * 1.4 - T * 3.0)), 3.0) * ed;
      float halo = pow(max(0.0, 1.0 - abs(v)), 2.3) * (0.16 + 0.80 * n);
      c = (A * (core * 1.6 + hot * 0.9 + fil * 0.9 + hair * 0.35) + B * (halo * 0.95 + core * 0.4 + fil * 0.7 + hair * 0.65 + hot * 0.5)) * er; a = clamp(pow(max(0.0, 1.0 - abs(v)), 1.5) * er * al, 0.0, 1.0);
    } else if (k < 1.5){                                // свечение: горячая середина и мягкий ореол
      float r = length(uv), h = max(0.0, 1.0 - r); c = B * pow(h, 2.7) * 0.75 + A * (pow(h, 8.0) + pow(h, 26.0) * 1.2);
    } else if (k < 2.5){                                // вспышка: лучи разной длины, тонкие иглы и рваный огненный венец вокруг белой середины
      float r = length(uv), an = atan2(uv.y, uv.x) * 0.159155 + 0.5; float2 dn = uv / max(r, 0.001);
      float s1 = ering(an * 10.0, 10.0, sd * 251.0), s2 = ering(an * 26.0, 26.0, sd * 179.0 + 7.0), s3 = ering(an * 70.0, 70.0, sd * 113.0 + 3.0);
      float len = 0.16 + 0.84 * pow(s1, 2.2) * (0.55 + 0.45 * s2), f = clamp(1.0 - r / len, 0.0, 1.0), nd = pow(clamp(1.0 - r / (0.25 + 0.75 * s3 * s2), 0.0, 1.0), 2.0) * step(0.55, s3);
      float cr = smoothstep(0.62, 0.10, r + (ef(dn * 2.4 + sd * 9.0 + r * 3.0) - 0.5) * 0.62 + life * 0.35), hot = pow(max(0.0, 1.0 - r * 1.9), 3.0);
      c = (A * (smoothstep(0.30, 0.95, f) * 1.2 + hot * 2.6 + nd * 0.8) + B * (f * 0.95 + nd * 0.6) + ehot(cr * 0.95 - life * 0.3, A, B) * cr * 0.55) * q1;
    } else if (k < 3.5){                                // дым и пыль: клубы освещены закатом с нужной стороны, край на просвет светится; pw — сколько в них огня
      float r = length(uv); float2 o = float2(sd * 23.0, sd * 11.0 - T * 0.20), w = float2(ef(uv * 0.8 + o), ef(uv * 0.8 - o + 3.7)) - 0.5, p = uv * 1.15 + o + w * 0.55;
      float n = ef(p) * 0.66 + ef(p * 2.7 + 4.0) * 0.34, n2 = ef(p + S.xy * 0.34) * 0.66 + ef(p * 2.7 + 4.0 + S.xy * 0.45) * 0.34, den = (1.0 - r * r) * 1.15 + (n - 0.5) * 1.25 - 0.08 - life * 1.15, m = smoothstep(0.0, 0.80, den) * smoothstep(1.0, 0.65, r);
      float z = sqrt(max(0.0, 1.0 - r * r)), dif = clamp((n - n2) * 1.9 + dot(float3(uv * 0.9, z * 0.7), S) * 0.55 + 0.38, 0.0, 1.2), thin = (1.0 - smoothstep(0.1, 0.9, den)) * max(-S.z, 0.0);
      float3 q = lerp(B, A, dif * 0.8) * (float3(0.50, 0.52, 0.60) + W * (dif * 0.80 + thin * 0.75)); float hot = smoothstep(0.42, 0.75, n + den * 0.12) * q1 * clamp(pw, 0.0, 1.0);
      a = m * al; c = lerp(q, ehot(0.35 + 0.6 * hot, A, B), hot) * m * lerp(1.0, al, step(0.001, al));
    } else if (k < 4.5){                                // волна: яркий рваный гребень, перед ним тонкая кромка, за ним тающие струи (al — насколько короткие)
      float r = length(uv); float2 dn = uv / max(r, 0.001);
      float n = ef(dn * 3.4 + sd * 7.0 + r * 1.4), e = 0.86 + (n - 0.5) * 0.12, d = r - e, crest = eline(d, 0.050), lip = eline(d - 0.055, 0.016) * 0.7;
      float st = ev(float2(dn.x * 4.0 + sd * 3.0, dn.y * 4.0 - r * 1.6 + T * 0.4)), tail = smoothstep(lerp(0.25, 0.70, al), 0.86, r) * step(d, 0.0) * (0.16 + 1.15 * st * st);
      c = (A * (pow(crest, 1.8) * 1.7 + lip + tail * st * 0.35) + B * (tail * 0.85 + crest * 0.8)) * q1 * step(r, 1.0);
    } else if (k < 5.5){                                // трещины в полу: лучи от удара и плитки вокруг; раскалены, свет плещется по щелям и остывает
      float r = length(uv), an = atan2(uv.y, uv.x); float n1 = en(uv * 3.0 + sd * 19.0) + 0.5 * en(uv * 7.0 + sd * 7.0);
      float2 g = uv * (3.0 + sd * 1.5) + sd * 19.0; g += (ef(g * 1.3) - 0.5) * 0.55; float cell = ec(g), fine = ec(g * 2.3 + 3.0), wd = 0.10 * (1.0 - r) + 0.022;
      float spoke = abs(frac(an * 1.1141 + (n1 - 0.75) * 0.34 + sd) - 0.5) * 2.0, sp = smoothstep(1.0 - 0.10 * (1.0 - r) / max(r, 0.12), 1.0, spoke) * step(0.02, r);
      float cr = max(max(smoothstep(wd * 1.5, wd * 0.3, cell), smoothstep(wd * 0.8, wd * 0.2, fine) * smoothstep(0.62, 0.25, r) * 0.8), sp), gw = smoothstep(wd * 5.0, 0.0, cell) * 0.35 + smoothstep(0.80, 1.0, spoke) * 0.30;
      float edge = smoothstep(1.0, 0.62, r + (n1 - 0.75) * 0.35) * smoothstep(1.0, 0.88, r); cr *= edge; float heat = clamp(1.0 - life * 1.25, 0.0, 1.0), flow = 0.60 + 0.80 * ef0(float2(r * 5.0 - T * 1.7, an * 2.54648 + sd * 5.0));
      float gl = pow(max(0.0, 1.0 - r * 1.15), 2.0) * heat * heat, dark = edge * (1.0 - r) * 0.60 * (1.0 - smoothstep(0.7, 1.0, life));
      c = (A * cr * pow(heat, 1.8) * 1.9 + B * cr * heat * 1.3 + B * gw * edge * heat * heat * 0.75) * flow + B * gl * 0.35; a = max(cr * 0.88 * (1.0 - smoothstep(0.65, 1.0, life)), dark) * al;
    } else if (k < 6.5){                                // рунный круг: кольца, пояс знаков, в середине — закрученный зрачок из пяти дуг (звёзд здесь быть не должно); рисуется по дуге, крутится в разные стороны
      float r = length(uv), an = atan2(uv.y, uv.x), w = 0.010 + 0.004 * pw, a1 = an + T * 0.35;
      float s = eline(r - 0.965, w * 1.5) + eline(r - 0.835, w) + eline(r - 0.555, w) + eline(r - 0.520, w * 0.6) * 0.7;
      float2 g = float2(a1 * 5.7296, (r - 0.9) / 0.052), f = float2(frac(g.x) - 0.5, g.y); float id = emod(floor(g.x), 36.0), h1 = e01(id, sd * 91.0), h2 = e01(id + 60.0, sd * 91.0), h3 = e01(id + 120.0, sd * 91.0), gl = 0.0;      // знак: палка, перекладина с краю, косая ветка — крестов и звёздочек не бывает
      if (abs(f.y) < 0.95 && abs(f.x) < 0.42){ gl += eline(f.x - (h1 - 0.5) * 0.5, 0.075) * step(abs(f.y), 0.80); gl += eline(f.y - (h2 > 0.6 ? 0.62 : -0.62), 0.19) * step(abs(f.x), 0.30) * step(0.25, h2); gl += eline(f.x * 1.9 + f.y * (h3 > 0.72 ? 0.9 : -0.9), 0.17) * step(abs(f.y), 0.78) * step(0.0, f.y * (h2 > 0.6 ? -1.0 : 1.0)) * step(0.45, h3); }
      s += clamp(gl, 0.0, 1.0) * 0.95; float t2 = an - T * 0.6 + r * 2.7, m2 = emod(t2, 1.25664) - 0.62832, m3 = emod(t2 + 0.44 - r * 0.9, 1.25664) - 0.62832; s += (eline(r * sin(m2), w * 1.5 * (0.5 + r)) + eline(r * sin(m3), w * 0.9) * 0.55 * step(0.36, r)) * step(0.215, r) * step(r, 0.520) + eline(r - 0.215, w * 1.1) + eline(r - 0.150, w * 0.8) * step(0.35, frac(an * 0.79577 + T * 0.4)) + eline(r - 0.375, w * 0.8) * step(0.5, frac((an + T * 0.9) * 2.38732)) * 0.8;
      float t3 = frac((an - T * 0.5) * 1.9099); s += eline(r - 0.70, 0.045) * step(0.16, t3) * step(t3, 0.42) * 0.8; s += eline(r - 0.70, 0.006) * 0.6 + eline(length(float2(frac((an - T * 0.5) * 1.9099 + 0.21) - 0.5, (r - 0.70) * 2.6)) - 0.10, 0.030);
      float fl = 0.70 + 0.55 * ef0(float2(an * 2.54648 + sd * 7.0, T * 1.6)), fillv = pow(clamp(r, 0.0, 1.0), 3.0) * step(r, 0.965) * (0.10 + 0.22 * ev(uv * 2.4 + float2(T * 0.10, sd * 5.0))), rv = smoothstep(0.0, 0.10, q1 * 1.15 - frac(an * 0.15915 + 0.5 + sd)), ap = smoothstep(0.0, 1.0, q1 * 2.6 - r) * max(rv, smoothstep(0.80, 1.0, q1));
      c = (A * clamp(s, 0.0, 1.5) * 0.95 * fl + B * (clamp(s, 0.0, 1.2) * 0.8 + fillv)) * ap;
    } else if (k < 7.5){                                // кристалл: плоские грани, светлый край, внутри текут жилы
      float rim = pow(1.0 - clamp(uv.x, 0.0, 1.0), 1.6), n = ef(float2(uv.y * 5.0 + sd * 7.0, T * 1.6 + uv.x * 2.0)), vn = ev(float2(uv.y * 6.0 + sd * 11.0, uv.x * 3.0 - T * 0.9));
      float er = smoothstep(life - 0.10, life + 0.08, n * 0.9 + 0.08), f = 0.30 + 0.70 * eh(float2(floor(uv.x * 23.0), sd * 57.0));
      c = (B * (0.26 + 0.55 * f + 0.4 * n) + A * (rim * 0.95 + pow(vn, 2.5) * 1.1 * pw + smoothstep(0.62, 0.86, n) * 0.5 * pw)) * er; a = al * er;
    } else if (k < 8.5){                                // плюс: гранёный, со светлой кромкой
      float2 q = abs(uv); q = q.x > q.y ? q : float2(q.y, q.x); float d = max(q.x - 0.78, q.y - 0.27), m = smoothstep(0.03, -0.03, d), ed = smoothstep(-0.13, -0.02, d) * m, f = uv.x + uv.y > 0.0 ? 1.0 : 0.72, g = pow(max(0.0, 1.0 - length(uv)), 2.0) * 0.5;
      c = (B * (m * f * 0.95 + g) + A * (ed * 1.3 + m * 0.25)) * q1;
    } else if (k < 9.5){                                // искра: белая голова, хвост остывает от горячего к цвету края
      float u = clamp(uv.x, 0.0, 1.0), w = eline(uv.y, 0.15 + 0.85 * u); c = (A * pow(w, 2.0) * pow(u, 2.6) * (1.0 + 1.7 * q1) + B * w * u) * smoothstep(0.0, 0.35, q1);
    } else if (k < 10.5){                               // оболочка: жилы бегут по сфере, край светится; где она касается земли и стен — яркая линия
      float rim = pow(1.0 - clamp(uv.x, 0.0, 1.0), 2.4), n = ef(float2(uv.y * 4.0 + sd * 5.0, T * 2.4)), vn = ev(float2(uv.y * 5.0 + sd * 9.0 - T * 0.9, uv.x * 2.6 + sd)), bd = pow(abs(sin(uv.y * 26.0 + n * 5.0 - T * 9.0)), 6.0);
      float er = smoothstep(life - 0.2, life + 0.15, n + 0.12), hit = smoothstep(0.45, 0.0, near);
      c = (B * (rim * 1.25 + (bd * 0.18 + vn * vn * 0.55) * (0.25 + rim) + hit * 1.2) + A * (pow(rim, 3.0) * 1.1 + pow(vn, 4.0) * rim * 1.2 + hit * hit * 1.1)) * q1 * er;
    } else if (k < 11.5){                               // огонь: объёмный клуб — белая сердцевина, цвет, тёмная сажа; al — насколько он плотный
      float r = length(uv); float2 o = float2(sd * 37.0, sd * 19.0), p = uv * 1.35 + o - float2(0.0, T * 0.55), w = float2(ef(p * 1.2), ef(p * 1.2 + 5.3)) - 0.5; p = p * 1.7 + w * 1.9;
      float n = ef(p) * 0.72 + ev(p * 0.8 + 2.0) * 0.36, n2 = ef(p + S.xy * 0.6), den = (1.0 - r * r) * 1.35 + (n - 0.5) * 1.75 - 0.30 - life * 1.15, m = smoothstep(0.0, 0.34, den) * smoothstep(1.0, 0.80, r);
      float h = clamp(den * (1.22 - life * 1.05), 0.0, 1.3) * smoothstep(1.02, 0.30, life + (n - 0.5) * 0.30); float3 soot = lerp(float3(0.055, 0.048, 0.048), float3(0.24, 0.20, 0.19), clamp((n - n2) * 2.4 + 0.35, 0.0, 1.0)) * (float3(0.7, 0.7, 0.8) + W * 0.8);
      c = lerp(soot * al, ehot(h, A, B), smoothstep(0.05, 0.30, h)) * m; a = m * al * (1.0 - 0.45 * smoothstep(0.55, 1.0, h));
    } else if (k < 12.5){                               // луч: ровный белый стержень, по нему бегут жилы и сгустки; uv.x — метры
      float u = uv.x, v = uv.y, av = abs(v), n = ev(float2(u * 0.55 - T * 5.0 + sd * 9.0, v * 0.9 + sd * 3.0)), lump = ef(float2(u * 0.9 - T * 9.0, sd * 7.0)), er = smoothstep(life - 0.18, life + 0.12, ef(float2(u * 1.3 + sd * 11.0, v * 1.2 + T * 1.5)) * 0.9 + 0.08);
      float core = exp(-v * v * 95.0) * (0.75 + 0.6 * lump), body = exp(-v * v * 9.0) * (1.0 - av), s1 = eline(v - 0.52 * sin(u * 2.6 - T * 21.0 + sd * 6.0), 0.10), s2 = eline(v + 0.52 * sin(u * 2.1 - T * 17.0 + sd * 9.0), 0.08);
      c = (A * (core * 2.6 + n * n * body * 0.9 + (s1 + s2) * 0.40 * (1.0 - av)) + B * (body * (0.45 + 0.8 * n) + (s1 + s2) * 0.75 * (1.0 - av))) * er; a = clamp(body * er * al, 0.0, 1.0);
    } else if (k < 13.5){                               // провал в земле: настоящая глубина — видны стенки колодца, снизу поднимается свет; pw — радиус в метрах
      float3 rd = normalize(V); float r = length(uv), an = atan2(uv.y, uv.x), open = 1.0 - life, e = open * (0.90 + (ef(float2(cos(an), sin(an)) * 1.8 + sd * 9.0) - 0.5) * 0.26), in1 = smoothstep(e + 0.012, e - 0.012, r);
      float2 d = float2(rd.z, rd.x) / max(pw, 0.05), o = uv; float dy = max(-rd.y, 0.03), qa = max(dot(d, d), 0.0001), qb = dot(o, d), qc = dot(o, o) - e * e, t = (-qb + sqrt(max(qb * qb - qa * qc, 0.0))) / qa, dp = min(t * dy, 6.0); float2 hit = o + d * t; float ha = atan2(hit.y, hit.x);
      float vein = ev0(float2(ha * 2.54648 + ef0(float2(ha * 2.54648, dp)) * 0.6, dp * 1.1 + T * 0.55 + sd * 5.0)), ring = pow(abs(sin(dp * 5.0 + T * 3.0)), 14.0) * 0.30, deep = smoothstep(0.0, 3.2, dp), fog = ef(float2(o.x * 1.6 + T * 0.35, o.y * 1.6 - T * 0.25) + sd);
      float3 wall = B * (0.05 + 0.10 * ef0(float2(ha * 5.09296, dp * 3.0))) + ehot(pow(vein, 1.8) * (0.42 + 0.55 * deep) + ring * deep, A, B) * (0.30 + 0.75 * deep) + B * deep * deep * (0.75 + 0.6 * fog) + A * deep * deep * deep * 0.55;
      float lip = eline(r - e, 0.045), burn = smoothstep(0.34, 0.0, r - e) * (1.0 - in1); c = wall * in1 + (A * pow(lip, 1.6) * 1.8 + B * lip * 1.2 + B * burn * burn * (0.35 + 0.9 * ev(uv * 2.8 + sd * 7.0))) * smoothstep(0.0, 0.12, open); a = max(in1, burn * 0.55) * smoothstep(0.0, 0.08, open);
    } else if (k < 14.5){                               // блик: тонкая горизонтальная полоса света, как на объективе
      float x = max(0.0, 1.0 - abs(uv.x)), y = abs(uv.y); c = (A * exp(-y * 26.0) * pow(x, 4.0) * 1.6 + B * exp(-y * 9.0) * pow(x, 2.2) * 0.55) * q1;
    } else if (k < 15.5){                               // плазменный шар: поверхность кипит, жилы, яркий край, вокруг корона
      float r = length(uv) / 0.70, rr = min(r, 1.0), z = sqrt(max(0.0, 1.0 - rr * rr)); float2 p = uv / 0.70 * (0.62 + 0.38 * rr * rr), o = float2(T * 0.55 + sd * 9.0, sd * 21.0 - T * 0.30), w = float2(ef(p * 2.0 + o), ef(p * 2.0 - o)) - 0.5;
      float vn = ev(p * 2.3 + w * 1.7 + o * 0.7), n = ef(p * 1.5 - o + w), rim = pow(1.0 - z, 2.0), h = pow(vn, 1.7) * 0.75 + n * 0.30 + rim * 0.40 + pow(z, 5.0) * 0.28, body = smoothstep(1.02, 0.97, r), er = smoothstep(life - 0.12, life + 0.10, n * 0.9 + 0.08);
      float an = atan2(uv.y, uv.x), cor = max(0.0, 1.0 - (length(uv) - 0.66) / 0.34) * step(0.97, r), fl = ev0(float2(an * 2.54648 + sd * 5.0, r * 1.5 - T * 1.3)); c = (ehot(h, A, B) * body + (B * cor * cor * (0.35 + 1.3 * fl) + A * pow(cor, 3.0) * fl * 0.9)) * er; a = body * al * er;
    } else {                                            // водоворот: рукава закручены к середине, у центра горячо; al — насколько закрывает фон
      float r = length(uv), lr = log(max(r, 0.02)), an = atan2(uv.y, uv.x) * 0.63662, arm = ev0(float2(an * 4.0 + lr * 3.2 - T * 1.7, lr * 2.6 + T * 1.4 + sd * 7.0)), big = ef0(float2(an * 4.0 + lr * 4.4 - T * 2.3 + sd * 4.0, lr * 1.1 + T * 0.9)), hole = smoothstep(0.13, 0.19, r), edge = smoothstep(1.0, 0.45, r);
      float h = (arm * arm * 0.9 + big * 0.55) * edge * hole; h *= 0.55 + 0.75 * smoothstep(0.75, 0.16, r); c = (ehot(h, A, B) * smoothstep(0.02, 0.30, h) + A * eline(r - 0.175, 0.028) * 1.7) * q1; a = max(1.0 - hole, h * 0.5) * al * edge * q1;
    }
    return float4(c * (k > 2.5 && k < 3.5 || k > 12.5 && k < 13.5 ? 1.0 : pw), a);
  }

            struct Attributes { float4 positionOS : POSITION; float2 uv : TEXCOORD0; float4 prm : TEXCOORD1; float3 cA : TEXCOORD2; float4 cB : TEXCOORD3; };
            struct Varyings { float4 positionCS : SV_POSITION; float2 uv : TEXCOORD0; nointerpolation float4 prm : TEXCOORD1; float3 cA : TEXCOORD2; float4 cB : TEXCOORD3; float3 viewWS : TEXCOORD4; };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 ws = TransformObjectToWorld(v.positionOS.xyz);
                o.positionCS = TransformWorldToHClip(ws);
                o.uv = v.uv; o.prm = v.prm; o.cA = v.cA; o.cB = v.cB;
                o.viewWS = ws - GetCameraPositionWS();
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float lies = step(50.0, i.prm.x), k = i.prm.x - lies * 100.0, s = 1.0, z = i.positionCS.w, near = Behind(i.positionCS);
                float2 dx = ddx(i.uv), dy = ddy(i.uv);
                float px = length(float2(dx.y, dy.y));
                elod = max(0.0, 0.5 * log2(max(dot(dx, dx), dot(dy, dy)) * 1024.0 + 1e-9));
                if (lies > 0.5 || (k > 13.5 && k < 14.5)) clip(near + 0.08 + z * 0.004);                        // лежит на полу: край не смягчаем
                else if ((k > 6.5 && k < 7.5) || (k > 8.5 && k < 10.5)) { clip(near + 0.02); s = clamp(near * 9.0 + 0.2, 0.0, 1.0); }      // кристаллы, искры, оболочки
                else                                                                                           // пятна — как объёмный шар: в стену входят мягко
                {
                    float R = min(z * 2.0 / (abs(UNITY_MATRIX_P[1][1]) * _ScaledScreenParams.y) / max(px, 1e-5), 1.2);
                    s = clamp((near + R * 0.45) / (R * 0.60 + 0.01), 0.0, 1.0);
                    clip(s - 0.001);
                }
                float3 S = mul((float3x3)UNITY_MATRIX_V, _ImagoSun);                                             // солнце в осях экрана
                float4 c = energy(i.uv, float4(k, i.prm.yzw), i.cA, i.cB.rgb, i.cB.a, _ImagoEnergyT, i.viewWS, S, _ImagoSunC, max(near, 0.0)) * s;
                float d = length(i.viewWS) * 0.0045;                                                           // дымка гасит далёкое свечение слабее, чем мир
                c *= exp(-d * d);
                float m = max(c.r, max(c.g, c.b));
                if (m > 0.7) c.rgb *= (0.7 + (m - 0.7) / (1.0 + (m - 0.7) * 0.62)) / m;                          // где огня много, цвет не выгорает в белое
                return half4(ImagoToLinear(max(c.rgb, 0.0)), saturate(c.a));
            }
            ENDHLSL
        }
    }
    FallBack Off
}
