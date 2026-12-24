// IMAGO — небо: дымный закат над мегаполисом. Считается по направлению взгляда, как в приложении (js/map/sky.js):
// рассеяние у горизонта и вокруг солнца, кучевые облака с подсветкой со стороны солнца, перистые полосы, солнце.
// У горизонта — ровно та же дымка, что на дальних башнях (ImagoSkyCommon.hlsl), поэтому шва нет.
Shader "IMAGO/SkyProc"
{
    Properties { }

    SubShader
    {
        Tags { "RenderType"="Opaque" "Queue"="Background" "RenderPipeline"="UniversalPipeline" "PreviewType"="Skybox" }

        Pass
        {
            Name "ImagoSkyProc"
            Tags { "LightMode"="UniversalForward" }
            ZWrite Off
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoSkyCommon.hlsl"

            struct Attributes { float4 positionOS : POSITION; };
            struct Varyings { float4 positionCS : SV_POSITION; float3 dir : TEXCOORD0; };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 ws = TransformObjectToWorld(v.positionOS.xyz);
                o.positionCS = TransformWorldToHClip(ws);
                o.dir = ws - GetCameraPositionWS();
                return o;
            }

            float ImagoHash(float2 p)
            {
                float3 p3 = frac(p.xyx * 0.1031);
                p3 += dot(p3, p3.yzx + 33.33);
                return frac((p3.x + p3.y) * p3.z);
            }
            float ImagoNoise(float2 p)
            {
                float2 i = floor(p), f = frac(p);
                float2 u = f * f * (3.0 - 2.0 * f);
                return lerp(lerp(ImagoHash(i), ImagoHash(i + float2(1, 0)), u.x), lerp(ImagoHash(i + float2(0, 1)), ImagoHash(i + float2(1, 1)), u.x), u.y);
            }
            float2 Rot(float2 p) { return float2(1.6 * p.x - 1.2 * p.y, 1.2 * p.x + 1.6 * p.y); }
            // 6 октав облака; в lo — только первые 3 (крупная форма, для освещения)
            float Fbm6(float2 p, out float lo)
            {
                float s = 0.0, a = 0.5; lo = 0.0;
                [unroll] for (int k = 0; k < 6; k++) { s += a * ImagoNoise(p); if (k == 2) lo = s / 0.875; p = Rot(p); a *= 0.5; }
                return s / 0.984375;
            }
            float Fbm3(float2 p)
            {
                float s = 0.0, a = 0.5;
                [unroll] for (int k = 0; k < 3; k++) { s += a * ImagoNoise(p); p = Rot(p); a *= 0.5; }
                return s / 0.875;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float3 d = normalize(i.dir);
                float t = _Time.y;
                float mu = d.y, m = max(mu, 0.0);
                float cs = dot(d, _ImagoSun);
                float2 sunH = normalize(_ImagoSun.xz);
                float2 dh = d.xz / max(length(d.xz), 1e-4);
                float tw = dot(dh, sunH) * 0.5 + 0.5;
                float3 haze = ImagoFogTint(d);
                float3 hor = lerp(haze, float3(0.80, 0.56, 0.40), tw * tw * 0.5);
                float3 mid = lerp(float3(0.40, 0.41, 0.46), float3(0.54, 0.46, 0.43), tw * tw * 0.6);
                float3 zen = float3(0.15, 0.21, 0.32);
                float3 col = lerp(hor, mid, 1.0 - exp(-m * 5.0));
                col = lerp(col, zen, smoothstep(0.22, 1.0, m));
                float g = 0.78;
                float ph = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cs, 1.5) * 0.0796;
                col += _ImagoSunC * ph * 0.28 * (0.45 + 0.55 * exp(-m * 3.0));
                col += float3(0.50, 0.24, 0.10) * pow(tw, 4.0) * exp(-m * 6.0) * 0.45;
                float dens = 0.0;
                float2 sm = float2(sunH.x, -sunH.y), dm = float2(d.x, -d.z);      // облака — те же, что в приложении (там ось z смотрит в другую сторону)
                if (mu > 0.0)
                {
                    float2 uv = dm / (mu + 0.12) * 1.25 + float2(t * 0.006, t * 0.0025);
                    float2 q = float2(Fbm3(uv * 0.7 + float2(1.7, 9.2)), Fbm3(uv * 0.7 + float2(8.3, 2.8)));
                    float2 cp = uv * 1.3 + q * 0.95;
                    float lo;
                    float n = Fbm6(cp, lo);
                    n -= (1.0 - smoothstep(0.45, 0.80, n)) * Fbm3(cp * 6.0) * 0.26;
                    float cov = 0.50 + (ImagoNoise(uv * 0.18 + 3.1) - 0.5) * 0.22;
                    dens = smoothstep(cov, cov + 0.09, n);
                    float lo2 = Fbm3(cp + sm * 0.16);
                    float lit = saturate(0.50 + (lo - lo2) * 3.4);
                    float thick = smoothstep(cov + 0.05, cov + 0.45, n);
                    float3 dark = float3(0.22, 0.19, 0.20);
                    float3 bright = lerp(float3(0.84, 0.68, 0.56), _ImagoSunC, 0.35);
                    float3 cc = lerp(dark, bright, lit * (1.0 - thick * 0.45));
                    cc *= 0.80 + clamp((n - lo) * 3.0 + 0.35, 0.0, 0.45);
                    cc += _ImagoSunC * pow(max(cs, 0.0), 10.0) * (1.0 - thick) * 1.1;
                    cc = lerp(cc, hor, exp(-m * 6.5) * 0.85);
                    dens *= smoothstep(0.0, 0.12, m);
                    col = lerp(col, cc, dens * 0.94);
                    float2 cu = dm / (mu + 0.06);
                    cu = float2(cu.x * 0.80 + cu.y * 0.60, -cu.x * 0.60 + cu.y * 0.80) * float2(0.35, 1.7) + float2(t * 0.004, 0.0);
                    float ci = smoothstep(0.60, 0.90, Fbm3(cu)) * smoothstep(0.06, 0.35, m) * (1.0 - dens) * 0.22;
                    col = lerp(col, lerp(float3(0.86, 0.77, 0.70), _ImagoSunC, 0.35), ci);
                }
                else
                {
                    col = lerp(hor, haze * 0.78, saturate(-mu * 3.0));
                }
                float disk = smoothstep(0.99978, 0.99988, cs);
                float bloom = pow(max(cs, 0.0), 600.0) * 0.5 + pow(max(cs, 0.0), 60.0) * 0.18;
                col += (float3(1.0, 0.92, 0.78) * disk * 1.6 + _ImagoSunC * bloom) * (1.0 - dens * 0.88) * smoothstep(-0.02, 0.02, mu);
                float al = mu < -0.02 ? min(420.0, (max(GetCameraPositionWS().y, 0.0) + 6.0) / -mu) : 420.0;      // вниз — до земли: море смога лежит плоско, а не висит занавесом
                float3 at, air = ImagoAirTint(d * al, al, at);
                col = lerp(col, air, exp(-m * 11.0) * (1.0 - at.g * 0.6));      // у горизонта — тот же плывущий смог, что между башнями
                col += (ImagoHash(i.positionCS.xy) - 0.5) / 255.0;
                return half4(ImagoToLinear(min(col, 1.0)), 1.0);      // не ярче белого: иначе свечение съедает силуэты башен
            }
            ENDHLSL
        }

        // Страховка на случай включённого depth priming в настройках URP.
        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ZWrite On
            ColorMask R
            Cull Off

            HLSLPROGRAM
            #pragma vertex dvert
            #pragma fragment dfrag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            struct DA { float4 positionOS : POSITION; };
            struct DV { float4 positionCS : SV_POSITION; };
            DV dvert(DA v) { DV o; o.positionCS = TransformObjectToHClip(v.positionOS.xyz); return o; }
            half4 dfrag(DV i) : SV_Target { return half4(i.positionCS.z, 0.0, 0.0, 0.0); }
            ENDHLSL
        }

        Pass
        {
            Name "DepthNormals"
            Tags { "LightMode"="DepthNormals" }
            ZWrite On
            Cull Off

            HLSLPROGRAM
            #pragma vertex nvert
            #pragma fragment nfrag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            struct NA { float4 positionOS : POSITION; };
            struct NV { float4 positionCS : SV_POSITION; };
            NV nvert(NA v) { NV o; o.positionCS = TransformObjectToHClip(v.positionOS.xyz); return o; }
            half4 nfrag(NV i) : SV_Target { return half4(0, 1, 0, 0); }
            ENDHLSL
        }
    }

    FallBack Off
}
