// IMAGO — кровь: капли, пятна, клубы. Записи делает Gore.cs, а летит, растекается и сохнет всё здесь, по времени _ImagoGoreT.
// _Kind: 0 — капли (штрих вдоль полёта), 1 — пятна (кровь, копоть, разрез от диска), 2 — клубы. Рисунок — тот же, что в приложении (js/game/gore-view.js).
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

            CBUFFER_START(UnityPerMaterial)
                float _Kind;
                float _ZT;
            CBUFFER_END
            float _ImagoGoreT, _ImagoGoreKeep;      // часы крови; сколько секунд она лежит
            TEXTURE2D(_ImagoBlood);         // 64 готовых пятна (собирает /home/claude/gore/atlas.py): R — край, G — тон, B — мокрый блик
            SAMPLER(sampler_ImagoBlood);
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
                float4 k : TEXCOORD2;       // капли: вид · пятна: возраст, на стене ли, куда вниз · клубы: доля жизни, зерно, глубина
                float3 viewWS : TEXCOORD3;
                float2 uv : TEXCOORD4;      // пятно в картинке
                nointerpolation float gone : TEXCOORD5;      // 0…1 — впитывается под конец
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
                o.uv = float2(0.0, 0.0); o.gone = 0.0;
                if (_Kind < 0.5)
                {
                    off = t < 0.0 || _ImagoGoreT > v.b.w || v.c.x <= 0.0;
                    p = v.a.xyz + v.b.xyz * t - float3(0.0, v.c.w * 0.5 * t * t, 0.0);
                    float3 vel = v.b.xyz - float3(0.0, v.c.w * t, 0.0), e = p - cam;
                    float l = length(e), s = v.c.x * (1.0 + l * 0.018);
                    float3 d = normalize(vel + float3(0.0, 1e-5, 0.0)), x = normalize(cross(d, e));
                    float st = 1.0 + min(length(vel) * 0.24, 4.2);
                    p += x * q.x * s * 0.62 + d * (q.y - 0.4) * s * st;
                    o.k.x = v.c.z;
                }
                else if (_Kind < 1.5)
                {
                    float life = _ImagoGoreKeep * (0.92 + 0.16 * frac(v.c.x * 7.31));
                    off = t < 0.0 || v.b.w <= 0.0 || t > life;
                    o.gone = smoothstep(life - min(5.0, _ImagoGoreKeep * 0.3), life, t);
                    float pk = frac(v.c.x * 0.7313), id = v.b.w > 0.42 ? floor(pk * 24.0) : v.b.w > 0.13 ? 24.0 + floor(pk * 24.0) : 48.0 + floor(pk * 16.0);      // большие — лужи, средние — кляксы, мелкие — капли
                    o.uv = (float2(id - 8.0 * floor(id / 8.0), floor(id / 8.0)) + float2(frac(v.c.x * 3.17) > 0.5 ? -q.x : q.x, q.y) * 0.4921875 + 0.5) / 8.0;
                    o.uv.y = 1.0 - o.uv.y;
                    float3 n = v.b.xyz, u = abs(n.y) > 0.7 ? float3(1.0, 0.0, 0.0) : float3(0.0, 1.0, 0.0);
                    float3 x = normalize(cross(u, n)), y = cross(n, x);
                    float cs = cos(v.c.z), sn = sin(v.c.z);
                    float3 X = x * cs + y * sn, Y = y * cs - x * sn;
                    float s = v.b.w * (0.45 + 0.55 * smoothstep(0.0, 0.16, t)), st = v.c.w > 1.5 ? 1.0 : max(v.c.y, 0.01);
                    o.p = q * 1.30;
                    p = v.a.xyz + (X * o.p.x * st + Y * o.p.y) * s;
                    o.k = float4(t, (v.c.w < 0.5 && abs(n.y) < 0.6) ? 1.0 : 0.0, -X.y / st, -Y.y);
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
                    float w = P.y > 0.55 ? sqrt(max(0.0, 1.0 - pow(abs((P.y - 0.55) / 0.45), 2.0))) : pow(max(0.0, (P.y + 1.0) / 1.55), 0.8);
                    m = smoothstep(w, w - 0.35, abs(P.x));
                    clip(m - 0.03);
                    c = i.k.x > 0.5 ? float3(0.8, 0.77, 0.72) : lerp(float3(0.50, 0.018, 0.014), float3(0.24, 0.006, 0.006), smoothstep(0.1, 0.9, abs(P.x)));
                    c += float3(0.75, 0.55, 0.5) * smoothstep(0.32, 0.05, length(P - float2(-0.15, 0.45))) * 0.55;
                }
                else if (_Kind < 1.5)
                {
                    float T = i.k.x, sd = i.c.x * 7.0, r = length(P);
                    float3 B = SAMPLE_TEXTURE2D(_ImagoBlood, sampler_ImagoBlood, i.uv).rgb;
                    float f = B.r - i.gone * 0.52, fw = clamp(fwidth(f) * 0.8, 0.035, 0.30);
                    if (i.c.w > 1.5)                            // разрез от диска: сначала раскалён
                    {
                        float w = 0.10 * sqrt(max(0.0, 1.0 - P.x * P.x)), d = abs(P.y + 0.05 * sin(P.x * 9.0 + sd));
                        m = smoothstep(w, w * 0.4, d) * step(abs(P.x), 1.0) * 0.9 * (1.0 - i.gone);
                        c = lerp(float3(0.03, 0.03, 0.03), float3(1.0, 0.45, 0.12), exp(-T * 1.6));
                    }
                    else if (i.c.w > 0.5)                       // копоть
                    {
                        m = smoothstep(1.0, 0.15, r + (gn(P * 3.0 + sd) - 0.5) * 0.6) * 0.72 * (1.0 - i.gone);
                        c = float3(0.025, 0.02, 0.02) + float3(0.9, 0.30, 0.06) * exp(-T * 3.0) * smoothstep(0.6, 0.0, r);
                    }
                    else                                        // кровь: край и блик — из картинки, на стене потёки, со временем темнеет и впитывается
                    {
                        float d = (f - 0.5) * 0.4;
                        m = smoothstep(0.5 - fw * 0.5, 0.5 + fw, f);
                        if (i.k.y > 0.5)
                        {
                            float2 dn = normalize(i.k.zw + 1e-5);
                            float al = dot(P, dn), ac = dot(P, float2(-dn.y, dn.x)), k = gh(float2(floor(ac * 9.0), sd));
                            float L = (0.3 + 1.0 * k) * (1.0 - exp(-T * (0.25 + 0.9 * k))), w = abs(frac(ac * 9.0) - 0.5);
                            if (k > 0.45 && abs(ac) < 0.52) m = max(m, smoothstep(0.34, 0.20, w + 0.18 * smoothstep(L - 0.25, L, al)) * step(0.0, al) * smoothstep(L + 0.30, L + 0.22, al) * smoothstep(1.30, 1.15, al) * (1.0 - i.gone));
                        }
                        float dry = 1.0 - exp(-T * 0.05), th = smoothstep(0.0, 0.05, d) * (0.6 + 0.4 * B.g), lip = smoothstep(0.0, 0.03, d) * (1.0 - smoothstep(0.03, 0.09, d));
                        c = lerp(lerp(float3(0.27, 0.007, 0.006), float3(0.15, 0.004, 0.004), smoothstep(0.3, 0.75, B.g)), float3(0.075, 0.008, 0.007), dry);
                        c *= 0.82 + 0.35 * th - 0.25 * lip;
                        c += float3(0.50, 0.30, 0.25) * B.b * (1.0 - 0.9 * dry) * 0.42 * m;
                        m *= 0.94;
                    }
                    clip(m - 0.02);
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
