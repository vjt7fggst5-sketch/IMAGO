// IMAGO — кровь: капли, пятна, клубы. Записи делает Gore.cs, а летит, растекается и сохнет всё здесь, по времени _ImagoGoreT.
// _Kind: 0 — капли (штрих вдоль полёта), 1 — пятна (кровь, копоть, разрез от диска, потёк по стене), 2 — клубы. Рисунок — тот же, что в приложении (js/game/blood.js, gore-view.js).
Shader "IMAGO/Gore"
{
    Properties
    {
        _Kind ("Kind", Float) = 0
        _ZT ("Depth Test", Float) = 4
    }

    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }
        Pass
        {
            Name "ImagoGore"
            Tags { "LightMode"="UniversalForward" }
            Blend One OneMinusSrcAlpha
            ZWrite Off
            ZTest [_ZT]
            Cull Off
            Offset -2, -4

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"
            #include "ImagoShadow.hlsl"
            #include "ImagoBlood.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float _Kind;
                float _ZT;
            CBUFFER_END
            float _ImagoGoreT, _ImagoGoreKeep;      // часы крови; сколько секунд она лежит
            TEXTURE2D(_ImagoGrain);         // зерно асфальта: кровь ложится по нему, бугорки просвечивают
            SAMPLER(sampler_ImagoGrain);
            TEXTURE2D(_ImagoNoise);         // шум эффектов (EnergyNoise.cs)
            SAMPLER(sampler_ImagoNoise);
            float ef(float2 p) { return SAMPLE_TEXTURE2D_LOD(_ImagoNoise, sampler_ImagoNoise, p / 16.0, 0.5).r; }

            struct Attributes
            {
                float4 corner : POSITION;
                float4 a : TEXCOORD0;
                float4 b : TEXCOORD1;
                float4 c : TEXCOORD2;
                float4 d : TEXCOORD3;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 p : TEXCOORD0;
                float4 c : TEXCOORD1;
                float4 k : TEXCOORD2;       // капли: вид, густота · пятна: возраст, впитывается, вид, — · клубы: доля жизни, зерно, глубина
                float3 viewWS : TEXCOORD3;
                float4 uv : TEXCOORD4;      // место в картинке; место на поверхности в метрах — для зерна
                float4 lit : TEXCOORD5;     // вспышки боя; видно ли солнце
                nointerpolation float4 N : TEXCOORD6;      // куда смотрит поверхность; видно ли небо
                nointerpolation float4 X : TEXCOORD7;      // ось картинки вправо; во сколько раз круче валик у большой лужи
                nointerpolation float4 Y : TEXCOORD8;      // ось картинки вниз; насколько зерно рвёт край
                nointerpolation float2 S : TEXCOORD9;      // потёк: длина и полширины
            };

            float gh(float2 p) { float3 q = frac(float3(p.x, p.y, p.x) * 0.1031); q += dot(q, float3(q.y, q.z, q.x) + 33.33); return frac((q.x + q.y) * q.z); }
            float gn(float2 p)
            {
                float2 i = floor(p), f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                return lerp(lerp(gh(i), gh(i + float2(1.0, 0.0)), f.x), lerp(gh(i + float2(0.0, 1.0)), gh(i + float2(1.0, 1.0)), f.x), f.y);
            }

            Varyings vert(Attributes v)
            {
                Varyings o;
                float t = _ImagoGoreT - v.a.w;
                float2 q = v.corner.xy;
                float3 cam = GetCameraPositionWS(), p = v.a.xyz;
                bool off = false;
                o.p = q; o.c = v.c; o.k = float4(0.0, 0.0, 0.0, 0.0);
                float pull = 0.0;
                o.uv = float4(0.0, 0.0, 0.0, 0.0); o.lit = float4(0.0, 0.0, 0.0, 0.0); o.N = float4(0.0, 1.0, 0.0, 1.0); o.X = float4(1.0, 0.0, 0.0, 1.0); o.Y = float4(0.0, 0.0, 1.0, 0.0); o.S = float2(0.0, 0.0);
                if (_Kind < 0.5)
                {
                    off = t < 0.0 || _ImagoGoreT > v.b.w || v.c.x <= 0.0;
                    p = v.a.xyz + v.b.xyz * t - float3(0.0, v.c.w * 0.5 * t * t, 0.0);
                    float3 vel = v.b.xyz - float3(0.0, v.c.w * t, 0.0), e = p - cam;
                    float l = length(e), sp = length(vel), k = frac(v.c.y * 0.7313), fy = frac(v.c.y * 3.17) > 0.5 ? -1.0 : 1.0;
                    float clot = v.c.x > 0.034 && k > 0.35 && v.c.z < 0.5 ? 1.0 : 0.0, s = v.c.x * (1.0 + l * 0.010) * lerp(1.10, 2.15, clot);      // мелкие — капли, крупные — рваные сгустки; хвост тянется назад
                    float3 d = normalize(vel + float3(0.0, 1e-5, 0.0)), x = normalize(cross(d, e));
                    float id = 16.0 + floor(frac(k * 7.7) * (clot > 0.5 ? 8.0 : 16.0)), st = clot > 0.5 ? 1.0 + min(sp * 0.085, 1.2) : 1.0 + min(sp * 0.16, 2.4);
                    float2 u = clot > 0.5 ? (float2(id - 16.0, 6.0) + 0.5 + q * float2(1.0, fy) * 0.49219) * 0.125 : (float2(id - 16.0, 15.0) + 0.5 + q * float2(1.0, fy) * 0.48438) * 0.0625;
                    o.uv = float4(u.x, 1.0 - u.y, 0.0, 0.0);
                    p += (x * q.y - d * (q.x * st)) * s;
                    o.N = float4(-normalize(e), 1.0); o.X = float4(-d, 1.0); o.Y = float4(x * fy, 0.0);
                    o.k = float4(v.c.z, lerp(0.55, 1.0, clot), 0.0, 0.0);
                    o.lit = float4(ImagoLive(p, o.N.xyz), 1.0);
                }
                else if (_Kind < 1.5)
                {
                    float life = _ImagoGoreKeep * (0.92 + 0.16 * frac(v.c.x * 7.31)), kind = floor(v.c.w), size = v.b.w;
                    off = t < 0.0 || size <= 0.0 || t > life;
                    float3 n = v.b.xyz, X, Y;
                    float k = frac(v.c.x * 0.7313), thin = 1.0, fx = frac(v.c.x * 3.17) > 0.5 ? -1.0 : 1.0;
                    float2 u = float2(0.0, 0.0);
                    if (kind > 2.5)                             // потёк по стене: растёт вниз, на конце — тяжёлая капля
                    {
                        Y = normalize(float3(0.0, -1.0, 0.0) + n * n.y);
                        X = cross(Y, n);
                        float L = v.c.y * (1.0 - exp(-t * (0.55 + 0.9 * frac(k * 5.3)))) + size * 1.2;
                        o.p = float2(q.x, (q.y * 0.5 + 0.5) * L);
                        p = v.a.xyz + X * (o.p.x * size) + Y * o.p.y;
                        o.S = float2(L, size);
                        u = float2((1536.0 + (floor(k * 4.0) + 0.5 + q.x * fx * 0.484) * 128.0) / 2048.0, 0.0);
                        X *= fx;
                    }
                    else
                    {
                        float3 h = abs(n.y) > 0.7 ? float3(1.0, 0.0, 0.0) : float3(0.0, 1.0, 0.0), x = normalize(cross(h, n)), y = cross(n, x);
                        float cs = cos(v.c.z), sn = sin(v.c.z), st = kind > 1.5 ? 1.0 : max(v.c.y, 0.01);
                        X = x * cs + y * sn; Y = y * cs - x * sn;
                        o.p = q * 1.30;
                        float2 g = float2(fx * q.x, q.y);
                        if (size > 0.42 && abs(n.y) > 0.6)      // много крови на полу — лужа
                        {
                            float id = floor(k * 7.0);
                            u = (float2(id - 4.0 * floor(id / 4.0), floor(id / 4.0)) + 0.5 + g * 0.49609) * 0.25;
                            thin = max(1.0, size / 0.38); st = min(st, 1.25); X *= fx;
                        }
                        else                                    // средние — шлепки, мелкие — капли; летело вбок — вытянутый с хвостом
                        {
                            float side = st > 1.35 ? 1.0 : 0.0, id = floor(k * 16.0);
                            if (side > 0.5) { g = float2(q.x, fx * q.y); st = 1.0 + (st - 1.35) * 0.45; o.p.y *= fx; Y *= fx; id = 16.0 + floor(k * (size > 0.12 ? 8.0 : 16.0)); }
                            else { X *= fx; o.p.x *= fx; }
                            u = size > 0.12 ? (float2(id - 8.0 * floor(id / 8.0), 4.0 + floor(id / 8.0)) + 0.5 + g * 0.49219) * 0.125 : (float2(id - 16.0 * floor(id / 16.0), 14.0 + floor(id / 16.0)) + 0.5 + g * 0.48438) * 0.0625;
                        }
                        p = v.a.xyz + (X * (o.p.x * st) + Y * o.p.y) * (size * (0.45 + 0.55 * smoothstep(0.0, 0.16, t)));
                        X /= st;
                    }
                    float3 e = abs(n);
                    o.uv = float4(u, e.y > e.x && e.y > e.z ? float2(p.x, -p.z) : (e.x > e.z ? float2(-p.z, p.y) : p.xy));
                    if (kind < 0.5 || kind > 2.5) o.lit = float4(ImagoLive(p, n), ImagoCity(p + n * 0.14));
                    o.N = float4(n, 1.0 - frac(v.c.w) * 2.0); o.X = float4(X, thin);
                    o.Y = float4(Y, kind > 2.5 ? 0.12 : clamp((size > 0.12 ? 0.060 : 0.030) / max(size, 0.001), 0.03, 0.24));
                    o.k = float4(t, smoothstep(life - min(5.0, _ImagoGoreKeep * 0.3), life, t), kind, 0.0);
                    pull = 0.012;
                }
                else
                {
                    float k = t / max(v.b.w, 0.001);
                    off = t < 0.0 || k > 1.0;
                    p = v.a.xyz + v.b.xyz * t * (1.0 - 0.4 * k);
                    float s = lerp(v.d.x, v.d.y, 1.0 - (1.0 - k) * (1.0 - k)) * 0.5, an = v.d.z + t * 0.4;
                    float2 r = float2(q.x * cos(an) - q.y * sin(an), q.x * sin(an) + q.y * cos(an));
                    float3 right = normalize(UNITY_MATRIX_V[0].xyz), up = normalize(UNITY_MATRIX_V[1].xyz);
                    p += (right * r.x + up * r.y) * s;
                    o.k = float4(k, v.d.z, dot(p - cam, -normalize(UNITY_MATRIX_V[2].xyz)), min(s, 1.2));
                }
                o.viewWS = p - cam;
                if (pull > 0.0) p -= normalize(o.viewWS) * min(pull, length(o.viewWS) * 0.02);      // чуть ближе к глазу — чтобы не мерцало на стене
                o.positionCS = off ? float4(2.0, 2.0, 2.0, 1.0) : TransformWorldToHClip(p);
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float3 c = float3(0.0, 0.0, 0.0);
                float m = 0.0;
                float2 P = i.p;
                if (_Kind < 0.5)
                {
                    float4 B = SAMPLE_TEXTURE2D(_ImagoBlood, sampler_ImagoBlood, i.uv.xy);
                    float w = max(fwidth(B.r) * 0.75, 0.012);
                    if (i.k.x > 0.5)                            // каменная крошка
                    {
                        m = smoothstep(1.0, 0.7, abs(P.x) + abs(P.y));
                        clip(m - 0.03);
                        c = float3(0.8, 0.77, 0.72);
                    }
                    else
                    {
                        float far = length(i.viewWS), h = B.g * B.g, back = max(dot(i.viewWS, _ImagoSun) / far, 0.0);
                        m = saturate((B.r - 0.5) / w * 0.5 + 0.5);
                        clip(m - 0.03);
                        float2 s = (B.ba * 2.0 - 1.00392) * 1.5;
                        float3 n = normalize(i.N.xyz + i.X.xyz * s.x + i.Y.xyz * s.y), wet = BloodWet(n, -i.viewWS / far, 1.0, 1.0);
                        c = BloodTone(h * i.k.y, 0.0) * (lerp(float3(0.42, 0.36, 0.33), float3(0.68, 0.71, 0.80), n.y * 0.5 + 0.5) + _ImagoSunC * (0.9 * max(dot(n, _ImagoSun), 0.0)) + i.lit.rgb) + float3(0.42, 0.018, 0.008) * _ImagoSunC * (back * back * exp(-h * 2.2) * 0.55);      // на просвет против солнца тонкая кровь загорается алым
                        c += wet / (1.0 + 0.5 * max(wet.r, max(wet.g, wet.b)));
                        m *= 1.0 - 0.45 * exp(-h * 7.0);
                    }
                }
                else if (_Kind < 1.5)
                {
                    float T = i.k.x, gone = i.k.y, kind = i.k.z, sd = i.c.x * 7.0, r = length(P), far = length(i.viewWS), run = kind > 2.5 ? 1.0 : 0.0;
                    float2 uv = i.uv.xy, g2 = i.uv.zw;
                    float H = i.S.y * 2.46, d0 = i.S.x - P.y;   // потёк: след тянется, капля на конце — нет
                    uv.y = run > 0.5 ? (514.0 + 508.0 * (d0 < H ? 1.0 - d0 / max(i.S.y * 8.19, 0.001) : 0.70 * P.y / max(i.S.x - H, 0.001))) / 2048.0 : uv.y;
                    float4 B = SAMPLE_TEXTURE2D(_ImagoBlood, sampler_ImagoBlood, float2(uv.x, 1.0 - uv.y));      // выборки и производные — до ветвлений
                    float edge = max(fwidth(B.r) * 0.75, 0.012), g = (SAMPLE_TEXTURE2D(_ImagoGrain, sampler_ImagoGrain, g2 * 0.83).r - 0.52) * smoothstep(16.0, 10.0, far);
                    if (kind > 1.5 && kind < 2.5)               // разрез от диска: сначала раскалён
                    {
                        float w = 0.10 * sqrt(max(0.0, 1.0 - P.x * P.x)), d = abs(P.y + 0.05 * sin(P.x * 9.0 + sd));
                        m = smoothstep(w, w * 0.4, d) * step(abs(P.x), 1.0) * 0.9 * (1.0 - gone);
                        c = lerp(float3(0.03, 0.03, 0.03), float3(1.0, 0.45, 0.12), exp(-T * 1.6));
                        clip(m - 0.02);
                    }
                    else if (kind > 0.5 && kind < 1.5)          // копоть
                    {
                        m = smoothstep(1.0, 0.15, r + (gn(P * 3.0 + sd) - 0.5) * 0.6) * 0.72 * (1.0 - gone);
                        c = float3(0.025, 0.02, 0.02) + float3(0.9, 0.30, 0.06) * exp(-T * 3.0) * smoothstep(0.6, 0.0, r);
                        clip(m - 0.02);
                    }
                    else                                        // кровь
                    {
                        float top = run > 0.5 ? 1.0 - smoothstep(0.0, 0.10, P.y) : 0.0;      // потёк выходит из пятна, а не начинается поверх него
                        clip(B.r - 0.2);
                        float lo = 0.5 + 0.17 * sin(g2.x * 5.3 + 2.1 * sin(g2.y * 3.7)) + 0.13 * sin(g2.y * 9.1 + 1.7 * sin(g2.x * 6.3));      // пол неровный: в ямках глубже
                        float h0 = B.g * B.g, q = max(1.0 - h0, 0.0), qk = i.X.w > 1.0 ? pow(q, i.X.w - 1.0) : 1.0, h = 1.0 - qk * q, left = h - gone * 1.12;      // большая лужа не толще малой: валик у берега той же ширины в метрах
                        m = saturate((B.r - 0.5 + g * i.Y.w) / edge * 0.5 + 0.5) * smoothstep(0.0, 0.05, left + 0.05 * (1.0 - step(0.001, gone)));
                        clip(m - 0.02);
                        float d = max(max(left, 0.0) * (0.35 + 1.25 * lo) - g * 0.30, 0.0) + top * 1.5, dry = min(T * 0.014, 0.5), thin = exp(-d * 2.6);
                        float2 s = (B.ba * 2.0 - 1.00392) * (1.35 * qk);
                        float3 n = normalize(i.N.xyz + i.X.xyz * s.x + i.Y.xyz * s.y), v = -i.viewWS / far;
                        float3 L = lerp(float3(0.42, 0.36, 0.33), float3(0.68, 0.71, 0.80), n.y * 0.5 + 0.5) * lerp(0.55, 1.0, i.N.w) + _ImagoSunC * (1.25 * max(dot(n, _ImagoSun), 0.0) * i.lit.a) + i.lit.rgb * 1.2;
                        c = BloodCol(thin, dry) * L;
                        float3 wet = BloodWet(n, v, i.lit.a, i.N.w), rf = reflect(-v, n), pw = i.viewWS + GetCameraPositionWS();
                        for (int z = 0; z < 16; z++)            // блики от вспышек
                        {
                            if (float(z) + 0.5 > _ImagoLN) break;
                            float3 l = _ImagoLP[z].xyz - pw;
                            float k = max(1.0 - dot(l, l) * _ImagoLP[z].w, 0.0);
                            if (k > 0.0) wet += _ImagoLC[z].rgb * (k * k * pow(max(dot(rf, l) / max(length(l), 0.001), 0.0), 60.0) * 0.9);
                        }
                        wet /= 1.0 + 0.35 * max(wet.r, max(wet.g, wet.b));
                        c += wet * ((1.0 - 0.6 * dry) * smoothstep(0.0, 0.10, h));
                        m *= (1.0 - 0.80 * thin * thin * thin) * (1.0 - top * top);
                    }
                }
                else
                {
                    // клуб — как объёмный шар: освещён закатом с нужной стороны, край на просвет светится, в стены и пол входит мягко
                    float k = i.k.x * 0.85, s = i.k.y, r = length(P);
                    clip(1.0 - r);
                    float3 S = mul((float3x3)UNITY_MATRIX_V, _ImagoSun);
                    float2 o = float2(s * 0.37, s * 0.71 - i.k.x * 0.35), w = float2(ef(P * 0.8 + o), ef(P * 0.8 - o + 3.7)) - 0.5, p = P * 1.15 + o + w * 0.55;
                    float n = ef(p) * 0.66 + ef(p * 2.7 + 4.0) * 0.34, n2 = ef(p + S.xy * 0.34) * 0.66 + ef(p * 2.7 + 4.0 + S.xy * 0.45) * 0.34;
                    float near = LinearEyeDepth(LoadSceneDepth(uint2(i.positionCS.xy)), _ZBufferParams) - i.positionCS.w;
                    float lo = ef(P * 0.38 + o * 1.9 + 7.0) - 0.5, rr = r * (1.0 + lo * 1.5);           // край рваный с первого мига: клуб — не кружок
                    float den = (1.0 - rr * rr) * 1.15 + (n - 0.5) * 1.7 - 0.10 - k * 1.08, soft = clamp((near + i.k.w * 0.45) / (i.k.w * 0.60 + 0.01), 0.0, 1.0);
                    m = smoothstep(0.0, 0.70, den) * smoothstep(1.0, 0.65, r) * i.c.a * smoothstep(0.25, 1.2, i.k.z) * soft;
                    clip(m - 0.006);
                    float z = sqrt(max(1.0 - r * r, 0.0)), dif = clamp((n - n2) * 1.9 + dot(float3(P * 0.9, z * 0.7), S) * 0.55 + 0.38, 0.0, 1.2), thin = (1.0 - smoothstep(0.1, 0.9, den)) * max(-S.z, 0.0);
                    c = i.c.rgb * (float3(0.66, 0.68, 0.76) + _ImagoSunC * (dif * 0.75 + thin * 0.6));
                }
                c = ImagoThroughAir(ImagoToLinear(c), i.viewWS);
                return half4(c * m, m);
            }
            ENDHLSL
        }
    }

    FallBack Off
}
