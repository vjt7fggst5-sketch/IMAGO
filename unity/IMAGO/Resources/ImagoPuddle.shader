// IMAGO — лужи и мокрый асфальт: отражают то, что на экране, а чего на экране нет — закатное небо. Второй материал на кусках карты с дорогой.
// Нужны картинка и глубина камеры (RetroCamera включает их сам). Тот же расчёт — mirror() в js/map/glow.js.
Shader "IMAGO/Puddle"
{
    Properties { _MainTex ("Unused", 2D) = "white" {} }

    SubShader
    {
        Tags { "RenderType"="Transparent" "RenderPipeline"="UniversalPipeline" "Queue"="Transparent-200" }
        Pass
        {
            Name "ImagoPuddle"
            Tags { "LightMode"="UniversalForward" }
            Cull Back
            ZWrite Off
            ZTest LEqual
            Offset -1, -1
            Blend SrcAlpha OneMinusSrcAlpha

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareOpaqueTexture.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"

            float _ImagoSnap;
            float _ImagoWet;
            float4 _ImagoMirror;                 // x — шагов луча, y — во сколько раз растёт шаг

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
                half4  color      : COLOR;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv         : TEXCOORD0;
                float3 light      : TEXCOORD1;
                float3 posWS      : TEXCOORD2;
                float  up         : TEXCOORD3;
                float4 scr        : TEXCOORD4;
            };

            // место на экране 0…1 по точке в пространстве кадра
            float2 ScreenOf(float4 c) { return float2(c.x, c.y * _ProjectionParams.x) / c.w * 0.5 + 0.5; }

            // глубина точки экрана в метрах (читаем точкой: в цикле обычная выборка запрещена)
            float EyeAt(float2 uv) { return LinearEyeDepth(LoadSceneDepth(uint2(saturate(uv) * (_ScaledScreenParams.xy - 1.0))), _ZBufferParams); }

            float3 Dusk(float3 d)
            {
                float m = max(d.y, 0.0), t = max(dot(d, _ImagoSun), 0.0);
                float3 c = lerp(float3(0.50, 0.40, 0.36), float3(0.24, 0.28, 0.38), smoothstep(0.02, 0.55, m));
                return c + _ImagoSunC * (pow(t, 4.0) * 0.28 + pow(t, 40.0) * 0.6);
            }

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 p = TransformObjectToWorld(v.positionOS.xyz);
                float4 cs = TransformWorldToHClip(p);
                if (_ImagoSnap > 0.5 && cs.w > 0.001)
                {
                    float2 grid = float2(_ImagoSnap * (_ScreenParams.x / _ScreenParams.y), _ImagoSnap);
                    cs.xy = round(cs.xy / cs.w * grid) / grid * cs.w;
                }
                o.positionCS = cs;
                o.scr = cs;
                o.uv = v.uv;
                o.light = v.color.rgb;
                o.posWS = p;
                o.up = TransformObjectToWorldNormal(v.normalOS).y;
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                // только верх асфальта: первые три ячейки атласа
                clip(_ImagoWet > 0.5 && i.up > 0.94 && i.uv.y > 0.9 && i.uv.x < 0.375 ? 1.0 : -1.0);
                float3 view = i.posWS - GetCameraPositionWS();
                float dist = length(view);
                view /= max(dist, 0.001);
                float2 w = ImagoWetness(i.posWS);
                float f = 1.0 - max(-view.y, 0.0), lum = max(i.light.r, max(i.light.g, i.light.b));
                lum = ImagoToScreen(float3(lum, lum, lum)).r;
                float k = (w.x * (0.42 + 0.58 * f * f) + (1.0 - w.x) * w.y * 0.22 * f * f * f) * smoothstep(75.0, 30.0, dist) * lerp(0.30, 1.0, smoothstep(0.12, 0.36, lum));
                clip(k - 0.02);

                float t0 = _Time.y;
                float2 rp = float2(SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, i.posWS.xz * 0.21 + t0 * 0.021).r, SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, i.posWS.zx * 0.23 - t0 * 0.017).g) - 0.5;
                float3 n = normalize(float3(rp.x * 0.075, 1.0, rp.y * 0.075)), r = normalize(reflect(view, n));
                r.y = max(r.y, 0.012);

                float dt = 0.18, t = 0.14, hit = 0.0;
                float2 uv = ScreenOf(i.scr);
                int steps = int(_ImagoMirror.x);
                for (int s = 0; s < steps; s++)
                {
                    float4 c = TransformWorldToHClip(i.posWS + r * t);
                    if (c.w < 0.2) break;
                    float2 u = ScreenOf(c);
                    if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) break;
                    float z = EyeAt(u), over = z < 0.6 ? 0.0 : c.w - z;      // руки и оружие в лужах не отражаем
                    uv = u;
                    hit = z > 1200.0 ? 0.6 : (over > 0.02 ? 0.5 : 0.0);
                    if (over > 0.02 && over < 0.35 + dt * 2.0)
                    {
                        float a = t - dt, b = t;
                        for (int q = 0; q < 4; q++)
                        {
                            float m = (a + b) * 0.5;
                            float4 c2 = TransformWorldToHClip(i.posWS + r * m);
                            float2 u2 = ScreenOf(c2);
                            if (EyeAt(u2) < c2.w) { b = m; uv = u2; } else a = m;
                        }
                        hit = 1.0;
                        break;
                    }
                    dt *= _ImagoMirror.y;
                    t += dt;
                }
                float2 e = smoothstep(float2(0.0, 0.0), float2(0.10, 0.12), uv) * smoothstep(float2(0.0, 0.0), float2(0.10, 0.06), 1.0 - uv);
                float inside = hit > 0.0 ? e.x * e.y : 0.0, sp = 0.006 + 0.012 * min(t / 20.0, 1.0);
                float3 col = (SampleSceneColor(uv) * 2.0 + SampleSceneColor(uv + float2(0.0, sp)) + SampleSceneColor(uv - float2(0.0, sp))) * 0.25;
                col = lerp(Dusk(r) * 0.8, min(ImagoToScreen(col), 2.5), inside);
                return half4(ImagoToLinear(col), min(k, 0.92));
            }
            ENDHLSL
        }
    }

    FallBack Off
}
