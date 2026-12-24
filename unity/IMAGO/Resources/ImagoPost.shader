// IMAGO — последняя обработка кадра: свечение вокруг ярких мест, контраст и цвет (тот же расчёт — js/map/glow.js). Вызывает RetroCamera через Graphics.Blit.
// Проходы: 0 — что светится, 1 — уменьшить, 2 — увеличить и сложить, 3 — итог.
Shader "IMAGO/Post"
{
    Properties
    {
        _MainTex ("Frame", 2D) = "black" {}
        _AddTex ("Add", 2D) = "black" {}
        _K ("Strength", Float) = 1
        _Smooth ("Smooth Edges", Float) = 0
        _Tone ("Bright, Contrast, Color, Sharp", Vector) = (1,1,1,0)
        _KN ("Cracks", Float) = 0
        _K1 ("Crack Lines", 2D) = "white" {}
        _K2 ("Crack Tilt", 2D) = "grey" {}
        _K3 ("Crack Age", 2D) = "black" {}
    }

    CGINCLUDE
    #include "UnityCG.cginc"
    sampler2D _MainTex;
    sampler2D _AddTex;
    float4 _MainTex_TexelSize;
    float _K;
    float _Smooth;
    float4 _Tone;

    float3 ToScreen(float3 c)
    {
    #if defined(UNITY_COLORSPACE_GAMMA)
        return c;
    #else
        c = max(c, 0.0);
        return lerp(1.055 * pow(c, 1.0 / 2.4) - 0.055, c * 12.92, step(c, 0.0031308));
    #endif
    }
    float3 ToProject(float3 c)
    {
    #if defined(UNITY_COLORSPACE_GAMMA)
        return c;
    #else
        c = max(c, 0.0);
        return lerp(pow((c + 0.055) / 1.055, 2.4), c / 12.92, step(c, 0.04045));
    #endif
    }
    float h1(float2 p) { float3 q = frac(float3(p.x, p.y, p.x) * 0.1031); q += dot(q, q.yzx + 33.33); return frac((q.x + q.y) * q.z); }

    float3 Hot(float2 uv)
    {
        float3 c = min(ToScreen(tex2D(_MainTex, uv).rgb), 6.0);
        if (!(c.r + c.g + c.b < 20.0)) return float3(0.0, 0.0, 0.0);
        float m = max(c.r, max(c.g, c.b)), s = m - min(c.r, min(c.g, c.b));
        return c * smoothstep(1.0, 1.7, m + s * 0.42);      // светится то, что ярче белого, и сочный неон
    }

    float4 fragBright(v2f_img i) : SV_Target
    {
        float2 p = _MainTex_TexelSize.xy * 0.5;
        return float4((Hot(i.uv + float2(-p.x, -p.y)) + Hot(i.uv + float2(p.x, -p.y)) + Hot(i.uv + float2(-p.x, p.y)) + Hot(i.uv + p)) * 0.25, 1.0);
    }

    float4 fragDown(v2f_img i) : SV_Target
    {
        float2 p = _MainTex_TexelSize.xy;
        float3 c = tex2D(_MainTex, i.uv).rgb * 4.0;
        c += tex2D(_MainTex, i.uv + p).rgb + tex2D(_MainTex, i.uv - p).rgb + tex2D(_MainTex, i.uv + float2(p.x, -p.y)).rgb + tex2D(_MainTex, i.uv - float2(p.x, -p.y)).rgb;
        return float4(c / 8.0, 1.0);
    }

    float4 fragUp(v2f_img i) : SV_Target
    {
        float2 h = _MainTex_TexelSize.xy * 0.5;
        float3 c = tex2D(_MainTex, i.uv + float2(-2.0 * h.x, 0.0)).rgb + tex2D(_MainTex, i.uv + float2(2.0 * h.x, 0.0)).rgb + tex2D(_MainTex, i.uv + float2(0.0, -2.0 * h.y)).rgb + tex2D(_MainTex, i.uv + float2(0.0, 2.0 * h.y)).rgb;
        c += (tex2D(_MainTex, i.uv + float2(-h.x, h.y)).rgb + tex2D(_MainTex, i.uv + h).rgb + tex2D(_MainTex, i.uv + float2(h.x, -h.y)).rgb + tex2D(_MainTex, i.uv - h).rgb) * 2.0;
        return float4(tex2D(_AddTex, i.uv).rgb + c / 12.0 * _K, 1.0);
    }

    float3 Frame(float2 uv) { return ToScreen(min(tex2Dlod(_MainTex, float4(uv, 0.0, 0.0)).rgb, 60.0)); }
    float Luma(float3 c) { return min(dot(c, float3(0.30, 0.59, 0.11)), 1.0); }

    // сглаживание лесенок по яркости соседей (как FXAA)
    float3 Edges(float2 uv, float3 m)
    {
        float2 p = _MainTex_TexelSize.xy;
        float a = Luma(Frame(uv + float2(-p.x, -p.y))), b = Luma(Frame(uv + float2(p.x, -p.y))), c = Luma(Frame(uv + float2(-p.x, p.y))), d = Luma(Frame(uv + p)), l = Luma(m);
        float lo = min(l, min(min(a, b), min(c, d))), hi = max(l, max(max(a, b), max(c, d)));
        if (hi - lo < max(0.045, hi * 0.125)) return m;
        float2 dir = float2(-((a + b) - (c + d)), (a + c) - (b + d));
        float k = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((a + b + c + d) * 0.03125, 0.0078));
        dir = clamp(dir * k, -6.0, 6.0) * p;
        float3 r1 = 0.5 * (Frame(uv - dir * 0.1667) + Frame(uv + dir * 0.1667)), r2 = r1 * 0.5 + 0.25 * (Frame(uv - dir * 0.5) + Frame(uv + dir * 0.5));
        float l2 = Luma(r2);
        return l2 < lo || l2 > hi ? r1 : r2;
    }

    // ---- стекло кабины: трещины (HeroGlass.cs; тот же расчёт — js/map/glass.js, стенд /home/claude/glass)
    sampler2D _K1;                 // линии: далеко ли до трещины
    sampler2D _K2;                 // наклон осколка, стенка трещины
    sampler2D _K3;                 // когда доходит трещина, крошка, сила
    float4 _KR[3];                 // место x, y, радиус, поворот
    float4 _KP[3];                 // фронт, сила, вид, зеркало
    float4 _KL;                    // свет вокруг
    float4 _KD;                    // куда солнце в осях экрана
    float4 _KC;                    // цвет солнца
    float4 _KS;                    // ширина/высота, точек в высоте
    float _KN;
    struct Crack { float2 off; float3 add; float dark; float frost; float rib; float glint; float spec; float2 n; };

    Crack Whole()                  // стекло целое
    {
        Crack k;
        k.off = float2(0.0, 0.0); k.add = float3(0.0, 0.0, 0.0); k.dark = 0.0; k.frost = 0.0; k.rib = 0.0; k.glint = 0.0; k.spec = 0.0; k.n = float2(0.0, 0.0);
        return k;
    }

    // где и как треснуло в этой точке экрана: сдвиг картинки и что нарисовать сверху
    Crack CrackAt(float2 uv)
    {
        Crack k = Whole();
        float2 s = (uv * 2.0 - 1.0) * float2(_KS.x, 1.0);
        for (int i = 0; i < 3; i++)
        {
            float2 p = (s - _KR[i].xy) / max(_KR[i].z, 0.01);
            if (_KP[i].y > 0.001 && dot(p, p) < 0.98)
            {
                float cs = cos(_KR[i].w), sn = sin(_KR[i].w), m = _KP[i].w;
                float2 q = float2(p.x * cs + p.y * sn, p.y * cs - p.x * sn);
                q.x *= m;
                float2 t = float2((q.x * 0.5 + 0.5 + _KP[i].z) * 0.5, q.y * 0.5 + 0.5);
                float px = 2.0 / (_KS.y * _KR[i].z), e = max(px, 0.0010);
                float d0 = tex2Dlod(_K1, float4(t, 0.0, 0.0)).r;
                float3 a = tex2Dlod(_K2, float4(t, 0.0, 0.0)).rgb, b = tex2Dlod(_K3, float4(t, 0.0, 0.0)).rgb;
                float age = b.r * 1.3, v = smoothstep(_KP[i].x + 0.02, _KP[i].x - 0.16, age) * smoothstep(0.0, 0.30, _KP[i].y) * smoothstep(0.05, 0.21, length(s));      // у прицела стекло целое
                if (v > 0.0)
                {
                    float2 g = float2(tex2Dlod(_K1, float4(t + float2(e * 0.25, 0.0), 0.0, 0.0)).r - tex2Dlod(_K1, float4(t - float2(e * 0.25, 0.0), 0.0, 0.0)).r, tex2Dlod(_K1, float4(t + float2(0.0, e * 0.5), 0.0, 0.0)).r - tex2Dlod(_K1, float4(t - float2(0.0, e * 0.5), 0.0, 0.0)).r);
                    float gl = length(g), has = step(0.002, gl);
                    g = g / max(gl, 0.002) * has;
                    float d = (d0 * 2.0 - 1.0) * 0.024 + (1.0 - v) * 0.0045, aa = px * 0.8, ln = smoothstep(aa, -aa, d + px * 0.10) * (0.35 + 0.65 * b.b), edge = exp(-max(d, 0.0) / 0.0055) * has;
                    float2 tl = (a.rg * 2.0 - 1.0) * step(0.012, abs(a.r - 0.502) + abs(a.g - 0.502)), of = tl * 0.075 + g * edge * 0.012 * b.b;
                    of.x *= m; g.x *= m;
                    float2 back = float2(of.x * cs - of.y * sn, of.x * sn + of.y * cs), gn = float2(g.x * cs - g.y * sn, g.x * sn + g.y * cs), tw = float2(tl.x * m * cs - tl.y * sn, tl.x * m * sn + tl.y * cs);
                    float ph = dot(gn, _KD.xy) - (a.b * 1.5 - 0.55), sp = exp(-ph * ph * 26.0);
                    k.spec = max(k.spec, (a.b > 0.02 ? sp * a.b : 0.0) * v * (1.0 - ln));      // у каждой стенки свой угол: поворачиваешься — вспыхивают другие
                    k.off += back * v * _KR[i].z; k.n += gn * edge * v;
                    k.dark = max(k.dark, ln * v); k.frost = max(k.frost, b.g * v); k.rib = max(k.rib, a.b * v * (1.0 - ln));
                    k.glint = max(k.glint, exp(-abs(d - 0.0016) / (0.0009 + px * 0.5)) * v * (0.4 + 0.6 * b.b) * has);
                    k.add += float3(tw, length(tl)) * v;
                }
            }
        }
        return k;
    }

    float3 Soft(float2 u)
    {
        float2 r = float2(0.030 / _KS.x, 0.030), q = float2(r.x, -r.y);
        return (min(Frame(u), 1.6) + min(Frame(u + r), 1.6) + min(Frame(u - r), 1.6) + min(Frame(u + q), 1.6) + min(Frame(u - q), 1.6)) * 0.2;
    }

    // цвет треснувшего стекла: c — картинка за ним (уже преломлённая)
    float3 GlassShade(float3 c, Crack k, float2 uv)
    {
        float2 as = float2(1.0 / _KS.x, 1.0);
        float tl = min(k.add.z * 1.3, 1.0), fr = k.frost;
        if (tl > 0.004)                                        // осколок повёрнут: в нём отражается другое место
        {
            float fl = 0.5 + 0.5 * dot(k.add.xy, _KD.xy);
            float3 F = Soft(clamp(uv + k.add.xy * as * 0.30, 0.01, 0.99));
            c = lerp(c, c * 0.86 + F * 0.22 * fl + _KC.rgb * 0.05 * fl * fl, tl);
        }
        if (k.dark + fr + k.rib + k.glint < 0.003) return c;
        float3 E = min(Frame(clamp(uv + k.n * as * 0.17, 0.002, 0.998)), 2.0), A = Soft(uv) * 0.6 + _KL.rgb * 0.40;
        float li = dot(k.n, normalize(_KD.xy + float2(0.0, 0.35)));
        c = lerp(c, (E * 0.70 + A * 0.45) * (0.45 + 0.85 * k.rib), k.rib * 0.66) + _KC.rgb * k.spec * 1.15;      // стенка трещины и вспышка солнца на ней
        c *= 1.0 - 0.74 * k.dark;                             // сама щель тёмная, край ловит свет
        c += (A * 0.9 + E * 0.5 + _KC.rgb * 0.35 * max(li, 0.0)) * k.glint * smoothstep(-0.35, 0.85, li);
        float3 f = (A * 0.95 + _KL.rgb * 0.30) * (0.45 + 1.15 * fr) + _KC.rgb * 0.55 * smoothstep(0.72, 1.0, fr);
        return lerp(c, f, smoothstep(0.0, 0.35, fr) * 0.80);      // пыль и крошка
    }

    float4 fragFinal(v2f_img i) : SV_Target
    {
        float2 uv = i.uv;
        Crack k = Whole();
        if (_KN > 0.5) { k = CrackAt(uv); uv = clamp(uv + k.off * float2(0.5 / _KS.x, 0.5), 0.001, 0.999); }
        float3 c = Frame(uv);
        if (_Smooth > 0.5) c = Edges(uv, c);
        if (!(c.r + c.g + c.b < 9999.0)) c = float3(0.0, 0.0, 0.0);
        if (_KN > 0.5 && dot(k.off, k.off) > 1e-7)             // преломление чуть расслаивает цвет
        {
            float2 q2 = k.off * float2(0.05 / _KS.x, 0.05);
            c.r = Frame(clamp(uv + q2, 0.001, 0.999)).r; c.b = Frame(clamp(uv - q2, 0.001, 0.999)).b;
        }
        if (_Tone.w > 0.005)                                   // резкость
        {
            float2 p = _MainTex_TexelSize.xy;
            float3 nb = min(Frame(uv + float2(p.x, 0.0)), 2.0) + min(Frame(uv - float2(p.x, 0.0)), 2.0) + min(Frame(uv + float2(0.0, p.y)), 2.0) + min(Frame(uv - float2(0.0, p.y)), 2.0);
            if (nb.r + nb.g + nb.b < 99.0) c = max(c + clamp((min(c, 2.0) - nb * 0.25) * _Tone.w * 0.55, -0.10, 0.10), 0.0);
        }
        if (_KN > 0.5) c = GlassShade(c, k, i.uv);
        c += tex2D(_AddTex, i.uv).rgb * _K;
        float m = max(c.r, max(c.g, c.b));
        if (m > 1.0) c = lerp(c / m, float3(1.0, 1.0, 1.0), smoothstep(1.0, 3.6, m) * 0.75);      // слишком яркое белеет, а не сереет
        float l = dot(c, float3(0.30, 0.59, 0.11));
        c = max(lerp(float3(l, l, l), c, 1.13 * _Tone.z), 0.0);                                             // цвет чуть сочнее
        float3 q = c * c * (3.0 - 2.0 * c);
        c = lerp(c, q, 0.24);
        c = lerp(c, c * float3(0.93, 0.98, 1.09), (1.0 - smoothstep(0.0, 0.42, l)) * 0.7) * float3(1.03, 1.0, 0.985);      // контраст, холодные тени, тёплый свет
        c = max((c - 0.42) * _Tone.y + 0.42, 0.0) * _Tone.x;
        c += (h1(i.uv * _MainTex_TexelSize.zw + frac(_Time.y) * 61.0) - 0.5) / 200.0;
        return float4(ToProject(saturate(c)), 1.0);
    }
    ENDCG

    SubShader
    {
        Cull Off ZWrite Off ZTest Always
        Pass
        {
            CGPROGRAM
            #pragma target 3.0
            #pragma vertex vert_img
            #pragma fragment fragBright
            ENDCG
        }
        Pass
        {
            CGPROGRAM
            #pragma target 3.0
            #pragma vertex vert_img
            #pragma fragment fragDown
            ENDCG
        }
        Pass
        {
            CGPROGRAM
            #pragma target 3.0
            #pragma vertex vert_img
            #pragma fragment fragUp
            ENDCG
        }
        Pass
        {
            CGPROGRAM
            #pragma target 3.5
            #pragma vertex vert_img
            #pragma fragment fragFinal
            ENDCG
        }
    }

    FallBack Off
}
