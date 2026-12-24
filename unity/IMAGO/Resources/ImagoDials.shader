// IMAGO — приборы кабины: колба с кровью, плазменная труба, батареи рывков, сопла прыжков, звенья цепи, клавиши, буквы.
// Файл собран из шейдера приложения (js/game/dials.js) скриптом cockpit/dials/unity.py — вид один и тот же. Рисует HeroHud.cs из OnGUI, цвета — как на экране.
// TEXCOORD0: место на приборе (или в картинке букв) и вид; TEXCOORD1: размер; TEXCOORD2: числа; TEXCOORD3: цвет; прозрачность — в цвете вершины.
Shader "IMAGO/Dials"
{
    Properties { _Fnt ("Letters", 2D) = "black" {} }
    SubShader
    {
        Tags { "Queue"="Overlay" }
        Cull Off ZWrite Off ZTest Always
        Blend One OneMinusSrcAlpha
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            #include "ImagoScreen.hlsl"
            #define FPAD 0.194444
            sampler2D _Fnt;
            float4 _Front;
            float4 _LeftL;
            float4 _RightL;
            float4 _Bl;
            float _T;
            float _Px;

            struct appdata { float4 vertex : POSITION; float4 color : COLOR; float3 a : TEXCOORD0; float3 b : TEXCOORD1; float3 d : TEXCOORD2; float3 c : TEXCOORD3; };
            struct v2f { float4 pos : SV_POSITION; float4 color : COLOR; float3 a : TEXCOORD0; float3 b : TEXCOORD1; float3 d : TEXCOORD2; float3 c : TEXCOORD3; };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.color = v.color; o.a = v.a; o.b = v.b; o.d = v.d; o.c = v.c;
                return o;
            }

            float h21(float2 p){ p = frac(p * float2(123.34, 345.45)); p += dot(p, p + 34.345); return frac(p.x * p.y); }
            float ns(float2 p){ float2 i = floor(p), f = frac(p); f = f * f * (3.0 - 2.0 * f); return lerp(lerp(h21(i), h21(i + float2(1.0, 0.0)), f.x), lerp(h21(i + float2(0.0, 1.0)), h21(i + float2(1.0, 1.0)), f.x), f.y); }
            float fb(float2 p){ return ns(p) * 0.55 + ns(p * 2.13 + 7.7) * 0.29 + ns(p * 4.31 + 3.1) * 0.16; }
            float bx(float2 p, float2 b, float r){ float2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
            float cv(float d){ return clamp(0.5 - d * _Px, 0.0, 1.0); }
            float sq(float a){ return a * a; }
            float ga(float x, float w){ x /= w; return exp(-x * x); }
            float3 enc(float3 c){ c = max(c, 0.0); c = c / (1.0 + max(max(c.r, max(c.g, c.b)) - 0.8, 0.0) * 0.75); float m = max(c.r, max(c.g, c.b)); c = lerp(c, ((float3)(m)), smoothstep(0.80, 1.8, m) * 0.22); return pow(c, ((float3)(0.4545))); }
            float3 room(){ return _Front.rgb * 0.45 + (_LeftL.rgb + _RightL.rgb) * 0.22 + float3(0.20, 0.21, 0.25); }
            // сталь вдоль: y поперёк от -1 до 1
            float3 steel(float y, float g){ float s = ga(y + 0.50, 0.16) * 1.15 + ga(y - 0.18, 0.30) * 0.16 + ga(y - 0.86, 0.12) * 0.30; return room() * (0.055 + s * 0.62) * float3(1.0, 0.97, 0.94) * (0.82 + 0.36 * g); }
            // блики на стекле трубы: верхний с разрывами, нижний мягкий, края
            float3 shine(float x, float y, float sd){ float z = sqrt(max(1.0 - y * y, 0.0)), a = ns(float2(x * 0.42 + sd, sd)), k = smoothstep(0.20, 0.42, a) * (0.55 + 0.45 * ns(float2(x * 1.7, 4.0 + sd))); return room() * (ga(y + 0.56, 0.085) * k * 1.30 + ga(y + 0.30, 0.16) * 0.10 + ga(y - 0.70, 0.13) * 0.20 + (1.0 - z) * (1.0 - z) * 0.30); }

            float4 blood(float2 p, float2 b, float3 v, float4 q){          // v: здоровье, след потерянного, запёкшееся; q: наклон, волна, тревога, удар
              float cap = 0.85, r = b.y, X = b.x - cap * 0.55, x0 = -b.x + cap, L = 2.0 * (b.x - cap), y = p.y / (r * 0.90), hs = 0.5 / _Px; float3 c = ((float3)(0.0)); float al = 0.0, gl = 0.0;
              float xe = x0 + L * v.x, e = xe - p.x + q.x * y * r + y * y * 0.16 + sin(y * 4.0 + _T * 3.1) * 0.05 * (0.4 + abs(q.x)) + q.y * sin(p.x * 1.4 + _T * 9.0) * 0.12; if (v.x > 0.995) e = 9.0;
              float tube = cv(max(abs(p.x) - X, abs(p.y) - r));
              if (tube > 0.0){
                float yc = clamp(y, -1.0, 1.0), z = sqrt(1.0 - yc * yc), sx = p.x - x0;
                c = float3(0.020, 0.0085, 0.008) * (0.35 + z) + float3(0.10, 0.012, 0.008) * z * z * 0.26;                                       // пустая часть: тёмное стекло с подсветкой
                float film = fb(float2(p.x * 1.1, y * 2.2 + 3.0)); c += float3(0.20, 0.010, 0.005) * smoothstep(0.52, 0.78, film) * exp(min(e, 0.0) * 0.34) * z;           // на стекле остались подтёки
                float inl = smoothstep(-hs, hs, e) * step(0.0005, v.x);
                float w = fb(float2(sx * 0.42 - _T * 0.16, y * 1.05 + 1.7 * fb(float2(sx * 0.30 + _T * 0.05, y * 0.8 - _T * 0.07)))), beat = exp(-sq((frac(sx / L * 0.85 - q.w) - 0.5) * 7.0));
                float sw = smoothstep(0.30, 0.72, w); float3 bl = lerp(float3(0.050, 0.0004, 0.0012), float3(0.62, 0.008, 0.005), z * z * z * (0.30 + 0.85 * sw)); bl += float3(0.95, 0.050, 0.014) * ga(yc - 0.44, 0.27) * (0.12 + 0.62 * sw); bl *= 0.95 + 0.75 * beat * (0.5 + q.z); bl += float3(1.0, 0.13, 0.03) * (exp(-max(e, 0.0) * 4.2) * 0.60 * z);
                for (int i = 0; i < 6; i++){ float k = float(i), s = h21(float2(k, 3.7)), ph = frac(s * 7.0 + _T * (0.018 + 0.03 * s) * (1.0 + q.y * 3.0)), br = 0.10 + 0.13 * h21(float2(k, 9.1)); float2 o = float2(sx - ph * L * max(v.x, 0.02), y * r - (sin(_T * 0.7 + k * 2.3) * 0.30 - 0.12) * r); float d = length(o) - br; bl = lerp(bl, bl * 0.55 + float3(0.9, 0.10, 0.05) * smoothstep(-0.2, 1.0, o.y / br) * 0.8, cv(d) * 0.75); bl += float3(1.0, 0.72, 0.62) * cv(length(o + br * float2(0.35, 0.40)) - br * 0.28) * 0.75; }
                c = lerp(c, bl, inl);
                float lg = smoothstep(-hs, hs, x0 + L * v.y - p.x) * (1.0 - inl); c = lerp(c, float3(1.0, 0.24, 0.045) * (0.10 + 2.1 * sq(fb(float2(p.x * 1.6 + _T * 2.0, y * 2.0)))) * z * z + float3(1.0, 0.72, 0.40) * exp(-abs(x0 + L * v.y - p.x) * 5.0) * z * 0.7, lg * 0.92);                         // только что потерянное — выгорает
                float hx = p.x - (x0 + L * (1.0 - v.z)) + (fb(float2(y * 2.0, 5.0)) - 0.5) * 0.9; if (v.z > 0.005){ float cr = fb(float2(p.x * 1.9, y * 2.6)), cl = smoothstep(0.03, 0.0, abs(cr - 0.5)); c = lerp(c, float3(0.055, 0.020, 0.016) * (0.5 + cr * 1.5) * (0.4 + z) + float3(0.30, 0.03, 0.01) * cl * z, smoothstep(-hs, hs, hx)); }   // запёкшееся: пока не вылечить
                float tk = abs(frac(sx / L * 10.0 + 0.5) - 0.5) * L / 10.0, half5 = step(abs(abs(sx / L - 0.5) - 0.0), 0.02) , ln = lerp(0.42, 0.95, half5); c += room() * 0.55 * cv(tk - 0.045) * step(ln * -1.0 + 1.0, -yc) * step(0.2, sx) * step(sx, L - 0.2);                    // деления на стекле
                c += shine(p.x, yc, 1.3) + float3(1.0, 0.30, 0.18) * q.z * 0.05; c *= smoothstep(1.02, 0.86, abs(y)) * 0.82 + 0.18; al = tube;
                gl = 0.0;
              }
              float dc = bx(float2(abs(p.x) - (b.x - cap * 0.5), p.y), float2(cap * 0.5, r * 1.12), 0.22), cc = cv(dc);
              if (cc > 0.0){ float yc = p.y / (r * 1.12), xx = abs(p.x) - (b.x - cap); float3 m = steel(yc, h21(floor(float2(p.x * 22.0, 1.0)))); m *= 0.55 + 0.45 * smoothstep(0.02, 0.10, abs(xx - 0.30)); m *= smoothstep(0.0, 0.16, -dc) * 0.6 + 0.4; m += float3(0.9, 0.06, 0.02) * ga(xx, 0.16) * 0.35 * step(p.x, 0.0) * step(0.01, v.x); c = lerp(c, m, cc); al = max(al, cc); }
              float dg = bx(float2(p.x - (x0 - b.x * 0.0 + L * v.x * 0.5), p.y), float2(L * v.x * 0.5, r), 0.5); float3 g = float3(1.0, 0.13, 0.06) * exp(-max(dg, 0.0) * 1.35) * 0.20 * (0.8 + 0.5 * q.z) * step(0.004, v.x);
              return float4(enc(c) * al + g * (1.0 - al), al);
            }

            float4 plasma(float2 p, float2 b, float3 v, float4 col){       // v: сколько, жар, только что выстрелил
              float cap = 0.85, r = b.y, x0 = -b.x + cap, L = 2.0 * (b.x - cap), y = p.y / (r * 0.90), hs = 0.5 / _Px, sx = p.x - x0, al = 0.0; float3 c = ((float3)(0.0)), k = lerp(col.rgb, float3(1.0, 0.20, 0.05), v.y); float e = L * v.x - sx, tube = cv(max(abs(p.x) - (b.x - cap * 0.55), abs(p.y) - r));
              float fl = 1.0 + v.z * 1.2, pit = L / floor(L / 2.15 + 0.5), cx = (frac(sx / pit) - 0.5) * pit, sp = 1.0 + v.y * 1.6;
              if (tube > 0.0){
                float yc = clamp(y, -1.0, 1.0), z = sqrt(1.0 - yc * yc); c = float3(0.010, 0.010, 0.013) * (0.4 + z) + k * z * z * 0.022;
                float on = smoothstep(-hs * 2.0, hs * 2.0, e) * step(0.002, v.x), am = 0.30 + 0.25 * v.y;
                float a1 = (fb(float2(sx * 0.75 - _T * 2.3 * sp, _T * 0.9)) - 0.5) * 2.0 * am, a2 = (fb(float2(sx * 1.05 - _T * 3.1 * sp, 9.0 - _T * 1.3)) - 0.5) * 2.4 * am, a3 = (fb(float2(sx * 0.55 + _T * 1.4 * sp, 21.0 + _T * 0.7)) - 0.5) * 2.6 * am;
                float body = fb(float2(sx * 0.55 - _T * 1.1 * sp, y * 1.3 + _T * 0.25)); float3 pl = k * z * z * (0.05 + 0.95 * body * body) + k * (0.060 / (abs(yc - a1) + 0.055) + 0.034 / (abs(yc - a2) + 0.05) + 0.030 / (abs(yc - a3) + 0.05)) * 0.50; pl += float3(1.0, 0.96, 0.92) * (ga(yc - a1, 0.075) * 0.85 + ga(yc - a2, 0.05) * 0.40); pl += k * exp(-max(e, 0.0) * 1.7) * z * 1.2 + ((float3)(1.0)) * exp(-max(e, 0.0) * 6.0) * ga(yc, 0.55) * 0.9;
                c = lerp(c, pl * fl, on); c += k * exp(min(e, 0.0) * 1.1) * (1.0 - on) * z * 0.30 * step(0.002, v.x); c += shine(p.x, yc, 5.1) * 0.85; c *= smoothstep(1.02, 0.86, abs(y)) * 0.82 + 0.18; al = tube;
                if (sx > pit * 0.25 && sx < L - pit * 0.25){ float ex = min(cx + pit * 0.5, pit * 0.5 - cx), w = 0.26, rg = cv(ex - w), yy = p.y / r; float3 m = steel(yy, 0.5) * (0.55 + 0.45 * smoothstep(w, w * 0.45, ex)); float lit = step(0.0, e) * step(0.002, v.x); m += k * lit * (smoothstep(w * 0.45, w, ex) * 0.55 + 0.05) * (1.0 - yy * yy * 0.6); c = lerp(c * (0.62 + 0.38 * smoothstep(w, w + 0.30, ex)), m, rg); }       // кольца-катушки: они же деления
              }
              float dc = bx(float2(abs(p.x) - (b.x - cap * 0.5), p.y), float2(cap * 0.5, r * 1.14), 0.22), cc = cv(dc);
              if (cc > 0.0){ float xx = abs(p.x) - (b.x - cap); float3 m = steel(p.y / (r * 1.14), h21(floor(float2(p.x * 22.0, 2.0)))); m *= 0.50 + 0.50 * smoothstep(0.02, 0.10, abs(xx - 0.30)); m *= smoothstep(0.0, 0.16, -dc) * 0.6 + 0.4; m += k * ga(xx - 0.30, 0.06) * (p.x < 0.0 ? 1.0 : step(0.99, v.x)) * 1.1 * step(0.002, v.x); c = lerp(c, m, cc); al = max(al, cc); }
              float dg = bx(float2(p.x - (x0 + L * v.x * 0.5), p.y), float2(L * v.x * 0.5, r), 0.5); float3 g = k * exp(-max(dg, 0.0) * 1.35) * 0.17 * fl * step(0.004, v.x);
              return float4(enc(c) * al + g * (1.0 - al), al);
            }

            float4 cell(float2 p, float2 b, float3 v, float4 col){         // батарея рывка: заряд, вспышка «готово», зерно
              float r = b.y, tip = 0.36, d = bx(p, float2(b.x, r * 0.62), 0.12), dg = bx(p, float2(b.x - tip, r), 0.30), hs = 0.5 / _Px, L = 2.0 * (b.x - tip), sx = p.x + b.x - tip, y = p.y / r, full = step(0.995, v.x); float3 c = steel(p.y / (r * 0.62), 0.6), k = col.rgb; float al = cv(d), a2 = cv(dg);
              if (a2 > 0.0){
                float yc = clamp(y / 0.92, -1.0, 1.0), z = sqrt(1.0 - yc * yc), e = L * v.x - sx + sin(yc * 3.0 + _T * 4.0 + v.z) * 0.05 + yc * yc * 0.10; if (full > 0.5) e = 3.0; float on = smoothstep(-hs, hs, e) * step(0.01, v.x), w = fb(float2(sx * 1.2 - _T * 0.55 + v.z * 5.0, yc * 1.1 + v.z)); float3 q = float3(0.016, 0.012, 0.012) * (0.4 + z) + k * z * 0.018;
                float3 f = k * (0.05 + z * z * (0.14 + 1.15 * w * w)) * lerp(0.60, 1.15, full); f += k * 0.75 * ga(yc - (w - 0.5) * 0.9, 0.34) * lerp(0.4, 1.0, full) + float3(1.0, 0.80, 0.46) * ga(yc - (w - 0.5) * 0.9, 0.13) * lerp(0.15, 0.85, full); f += float3(1.0, 0.80, 0.50) * exp(-max(e, 0.0) * 7.0) * 0.8 * (1.0 - full); q = lerp(q, f, on); q += float3(1.0, 0.85, 0.6) * v.y * 1.6 * z; q += shine(p.x * 1.6, yc, v.z * 3.0 + 2.0) * 0.9; q *= smoothstep(0.0, 0.14, -dg) * 0.75 + 0.25; c = lerp(c, q, a2); al = max(al, a2);
              }
              float3 g = k * exp(-max(dg, 0.0) * 2.1) * (0.07 * v.x + 0.13 * full + 0.5 * v.y); return float4(enc(c) * al + g * (1.0 - al), al);
            }

            float4 jet(float2 p, float2 b, float3 v, float4 col){          // сопло прыжка: горит ли, вспышка, зерно
              float r = b.x, l = length(p), al = cv(l - r), an = atan2(p.y, p.x), rr = r * 0.74; float2 n = p / max(l, 0.001); float3 k = col.rgb, c = room() * (0.05 + 0.62 * sq(max(dot(n, float2(-0.55, -0.83)), 0.0)) + 0.16 * sq(max(dot(n, float2(0.5, 0.86)), 0.0))) * (0.7 + 0.3 * smoothstep(r, r * 0.92, l)); float q = l / rr, in_ = cv(l - rr);
              if (in_ > 0.0){ float bl = 0.5 + 0.5 * sin(an * 7.0 + q * 2.4 - _T * lerp(0.4, 7.0, v.x)); float3 i0 = room() * (0.018 + 0.10 * bl * q * (1.0 - q * 0.4)) * smoothstep(1.0, 0.86, q) + ((float3)(0.008)), f = k * (1.25 * exp(-q * q * 2.6) + 0.42 * (0.6 + 0.4 * bl) * smoothstep(1.05, 0.55, q)) + float3(1.0, 0.90, 0.72) * exp(-q * q * 9.0) * (0.95 + 0.15 * sin(_T * 21.0 + v.z * 2.0)); f += k * ga(q - 0.90, 0.07) * 0.55; i0 = lerp(i0, f, v.x) + float3(1.0, 0.62, 0.26) * v.y * exp(-q * 2.4) * 1.1; i0 += room() * cv(length(p - float2(-0.30, -0.36) * r) - r * 0.11) * 0.35; c = lerp(c, i0, in_); }
              float3 g = k * exp(-max(l - r, 0.0) * 2.0) * (0.17 * v.x + 0.5 * v.y); return float4(enc(c) * al + g * (1.0 - al), al);
            }

            float4 chainlink(float2 p, float2 b, float3 v, float4 col){         // звено цепи: заряд, летит ли, зерно
              float w = b.y * 0.27, ox = b.x * 0.40; float2 a = float2(b.x - ox - w, b.y - w); float d1 = abs(bx(p + float2(ox, 0.0), a, a.y)) - w, d2 = abs(bx(p - float2(ox, 0.0), a, a.y)) - w, ov = step(p.y, 0.0), dd = ov > 0.5 ? d2 : d1, du = ov > 0.5 ? d1 : d2; float al = 0.0, hs = 0.5 / _Px; float3 c = ((float3)(0.0)), k = lerp(col.rgb, float3(1.0, 0.92, 0.82), v.y * (0.6 + 0.4 * sin(_T * 26.0)));
              float e = (p.x + b.x) / (2.0 * b.x), on = smoothstep(-0.03, 0.03, v.x * 1.06 - 0.03 - e);
              for (int i = 0; i < 2; i++){ float d = i == 0 ? du : dd, m = cv(d), h = clamp(-d / w, 0.0, 1.0), rnd = sqrt(1.0 - sq(1.0 - h)); float3 s = room() * (0.05 + 0.30 * rnd * smoothstep(0.7, -0.9, p.y / b.y)) , f = k * (0.30 + 0.95 * rnd) + float3(1.0, 0.88, 0.66) * smoothstep(0.55, 1.0, h) * 0.75; if (i == 1) { c *= lerp(1.0, 0.30, cv(d - 0.14)); } c = lerp(c, lerp(s, f, on), m); al = max(al, m); }
              float dm = min(d1, d2); float3 g = k * exp(-max(dm, 0.0) * 2.2) * 0.17 * on * (1.0 + v.y); return float4(enc(c) * al + g * (1.0 - al), al);
            }

            float4 keycap(float2 p, float2 b, float3 v, float4 col){       // клавиша: готовность бежит по краю; готово — горит вся
              float d = bx(p, b, 0.42), al = cv(d), in_ = cv(d + 0.30), a = frac(atan2(p.x, -p.y) / 6.2831853 + 1.0), on = smoothstep(0.012, -0.012, a - v.x * 1.02), rd = step(0.995, v.x), y = p.y / b.y; float3 k = col.rgb, ed = lerp(room() * (0.10 + 0.16 * smoothstep(0.5, -1.0, y)), k * 1.15 + float3(0.35, 0.26, 0.14), max(on, rd) * step(0.01, v.x)), fc = lerp(float3(0.026, 0.020, 0.020) + room() * 0.05 * smoothstep(0.2, -1.0, y), k * (0.62 + 0.42 * smoothstep(1.0, -1.0, y)) + float3(0.22, 0.15, 0.06) * smoothstep(0.1, -1.0, y), rd);
              fc *= 0.72 + 0.28 * smoothstep(0.0, 0.35, -d - 0.30); fc += float3(1.0, 0.85, 0.6) * v.y; float3 c = lerp(ed, fc, in_), g = k * exp(-max(d, 0.0) * 2.0) * (0.17 * rd + 0.45 * v.y); return float4(enc(c) * al + g * (1.0 - al), al);
            }

            float4 panel(float2 p, float2 b, float3 v){                  // глубина табло: тёмное стекло, мелкая сетка, отсвет, блик, который ползёт при повороте
              float d = bx(p, b, 0.35), al = cv(d), i = -d; float2 u = p / b; float3 c = float3(0.0105, 0.0070, 0.0072) + float3(0.085, 0.024, 0.010) * exp(-sq((u.y - 1.25) * 1.35)) * (0.75 + 0.25 * cos(u.x * 1.5)) * lerp(1.0, 1.6, v.z);
              float2 g = abs(frac(p / 0.62) - 0.5) * 0.62; c += float3(0.20, 0.075, 0.035) * cv(length(g) - 0.055) * 0.30 * (0.35 + 0.65 * smoothstep(-1.0, 1.0, u.y)); c *= 0.30 + 0.70 * smoothstep(0.0, 1.1, i); c += float3(0.55, 0.20, 0.08) * ga(i - 0.10, 0.07) * 0.22;
              float s = p.x + p.y * 0.62 + v.x, a = smoothstep(-6.2, -6.0, s) * smoothstep(-0.9, -1.1, s) + smoothstep(-0.2, 0.0, s) * smoothstep(1.3, 1.1, s) * 0.7; c += room() * a * 0.020 * (1.1 - u.y); return float4(enc(c) * 0.93 * al, 0.93 * al);
            }

            float4 letter(float2 q, float3 m, float3 v, float4 col){       // q: место в картинке; m: размер в единицах, вид (0 светится, 1 краска, 2 большие цифры), высота 0–1; v: сияние, сбой
              float s = (tex2D(_Fnt, q).r - 0.5) * 2.0 * FPAD * m.x, al = cv(-s), y = m.z; if (m.y > 0.5 && m.y < 1.5) return float4(col.rgb * al * col.a, al * col.a);
              float th = 0.058 * m.x, h = clamp(s / th, 0.0, 1.0), big = step(1.5, m.y); float gy = smoothstep(0.05, 0.80, y); float3 c = col.rgb * lerp(((float3)(1.0)), lerp(float3(1.0, 0.66, 0.44), ((float3)(1.06)), gy), 0.35 + 0.65 * big); c = lerp(c * lerp(((float3)(1.0)), float3(1.0, 0.72, 0.55), 0.85), c, smoothstep(0.0, 0.55, h)); c += float3(1.0, 0.93, 0.86) * smoothstep(0.45, 1.0, h) * 0.14 * (1.0 + big * gy); c *= 1.0 - big * 0.10 * smoothstep(9.0, 15.0, _Px) * smoothstep(0.2, 0.5, abs(frac(y * m.x * 0.72 * 2.3) - 0.5));
              float o = max(-s, 0.0); float3 g = lerp(col.rgb, float3(1.0, 0.34, 0.12), 0.62) * (exp(-o * 3.6 / max(m.x * 0.16, 0.42)) * lerp(0.22, 0.34, big) + exp(-o * 1.4 / max(m.x * 0.16, 0.42)) * 0.11) * v.x * smoothstep(1.0, 0.72, o / (FPAD * m.x));
              return float4(min(c, 1.25) * al * col.a + g * (1.0 - al) * col.a, al * col.a);
            }

            float4 dialOf(float kind, float2 p, float3 b, float3 v, float4 c){
              if (kind < 0.5) return letter(p, b, v, c);
              if (kind < 1.5) return blood(p, b.xy, v, _Bl);
              if (kind < 2.5) return plasma(p, b.xy, v, c);
              if (kind < 3.5) return cell(p, b.xy, v, c);
              if (kind < 4.5) return jet(p, b.xy, v, c);
              if (kind < 5.5) return chainlink(p, b.xy, v, c);
              if (kind < 6.5) return keycap(p, b.xy, v, c);
              if (kind < 7.5) return panel(p, b.xy, v);
              float d = max(abs(p.x) - b.x, abs(p.y) - b.y); return float4(c.rgb * c.a, 0.0) * smoothstep(1.0, 0.15, abs(p.y) / b.y);      // тонкая черта
            }

            float4 frag(v2f i) : SV_Target
            {
                float4 c = dialOf(floor(i.a.z + 0.5), i.a.xy, i.b, i.d, float4(i.c, i.color.a));
                return ImagoOver(c.rgb, saturate(c.a), 0.12);
            }
            ENDCG
        }
    }

    FallBack Off
}
