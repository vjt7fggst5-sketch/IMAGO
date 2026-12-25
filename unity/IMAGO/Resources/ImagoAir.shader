// IMAGO — воздух и углы: то, что считается по глубине кадра. Квадрат на весь экран перед камерой, два материала (Scripts/Rendering/AirView.cs):
// _Kind 0 — тени в углах: сколько вокруг точки того, что её загораживает; _Kind 1 — лучи заката в дымке: идём от глаза вглубь и спрашиваем
// у городской карты солнца, освещён ли там воздух. Тот же расчёт — AO и RAYS в js/map/glow.js. Нужны картинка и глубина камеры (их включает RetroCamera).
Shader "IMAGO/Air"
{
    Properties
    {
        _Kind ("Kind", Float) = 0
        _Taps ("Samples", Float) = 16
        _Src ("Src", Float) = 2
        _Dst ("Dst", Float) = 0
    }

    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }
        Pass
        {
            Name "ImagoAir"
            Tags { "LightMode"="UniversalForward" }
            Blend [_Src] [_Dst]
            ZWrite Off
            ZTest Always
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareOpaqueTexture.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoShadow.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float _Kind;
                float _Taps;
                float _Src;
                float _Dst;
            CBUFFER_END

            struct Attributes { float4 positionOS : POSITION; };
            // луч глаза в любой точке экрана — прямая функция её места: место в мире = (r0 + rx·u + ry·v) × глубина. Обратную матрицу на каждую пробу не считаем
            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                nointerpolation float3 r0 : TEXCOORD0;
                nointerpolation float3 rx : TEXCOORD1;
                nointerpolation float3 ry : TEXCOORD2;
            };

            float3 Edge(float2 uv, float d, float z)
            {
            #if !UNITY_REVERSED_Z
                d = lerp(UNITY_NEAR_CLIP_VALUE, 1.0, d);
            #endif
                return (ComputeWorldSpacePosition(uv, d, UNITY_MATRIX_I_VP) - GetCameraPositionWS()) / z;
            }

            Varyings vert(Attributes v)
            {
                Varyings o;
                o.positionCS = float4(v.positionOS.xy * 2.0, 0.5, 1.0);      // квадрат сетки −0,5…0,5 → весь экран
                float z = 50.0, d = (1.0 / z - _ZBufferParams.w) / _ZBufferParams.z;
                o.r0 = Edge(float2(0.0, 0.0), d, z);
                o.rx = Edge(float2(1.0, 0.0), d, z) - o.r0;
                o.ry = Edge(float2(0.0, 1.0), d, z) - o.r0;
                return o;
            }

            float Raw(float2 uv) { return LoadSceneDepth(uint2(saturate(uv) * (_ScaledScreenParams.xy - 1.0))); }

            // точка мира относительно глаза; w — глубина в метрах
            float4 At(Varyings i, float2 uv)
            {
                float z = LinearEyeDepth(Raw(uv), _ZBufferParams);
                return float4((i.r0 + i.rx * uv.x + i.ry * uv.y) * z, z);
            }

            float Ign(float2 p) { return frac(52.9829189 * frac(dot(p, float2(0.06711056, 0.00583715)))); }

            // среднее по четвёрке соседних точек экрана — зерна вчетверо меньше, а стоит ничего
            float Quad(float v, float2 px)
            {
                float2 s = 0.5 - fmod(floor(px), 2.0);
                v += ddx(v) * s.x;
                return v + ddy(v) * s.y;
            }

            float Corners(Varyings i, float2 px, float2 uv, float2 one)
            {
                float4 c = At(i, uv);
                float o = 0.0;
                if (c.w > 0.65 && c.w < 90.0)
                {
                    float3 p = c.xyz;
                    float2 ex = float2(one.x * 2.0, 0.0), ey = float2(0.0, one.y * 2.0);
                    float4 r = At(i, uv + ex), l = At(i, uv - ex), t = At(i, uv + ey), b = At(i, uv - ey);
                    float3 dx = abs(r.w - c.w) < abs(l.w - c.w) ? r.xyz - p : p - l.xyz, dy = abs(t.w - c.w) < abs(b.w - c.w) ? t.xyz - p : p - b.xyz;
                    float3 n = normalize(cross(dx, dy));
                    if (dot(n, p) > 0.0) n = -n;
                    float R = 0.85, rad = min(R * abs(UNITY_MATRIX_P[1][1]) * 0.5 / c.w, 0.16), a = Ign(px) * 6.2832;
                    float2 k = float2(one.x / one.y, 1.0) * rad, h = float2(cos(a), sin(a));
                    int taps = int(_Taps);
                    for (int j = 0; j < taps; j++, h = float2(h.x * -0.7373667 - h.y * 0.6754927, h.x * 0.6754927 + h.y * -0.7373667))      // каждая проба — поворот на 2,39996
                    {
                        float q = (float(j) + 0.5) / float(taps);
                        float4 e = At(i, uv + h * k * q);
                        if (e.w < 0.65 || e.w > 1200.0) continue;      // руки и оружие углов не темнят
                        float3 v = e.xyz - p;
                        float vv = dot(v, v);
                        o += max(dot(v, n) - 0.030 - c.w * 0.0020, 0.0) / (vv + 0.030) * max(1.0 - vv / (R * R * 1.3), 0.0);
                    }
                    o = pow(clamp(1.0 - o * 0.80 / float(taps), 0.0, 1.0), 2.4);
                }
                else o = 1.0;
                return Quad(o, px);
            }

            float Rays(Varyings i, float2 px, float2 uv)
            {
                float4 c = At(i, uv);
                bool sky = c.w > 1200.0;
                float len = max(length(c.xyz), 0.01), L = min(len, 110.0), j = Ign(px), a = 0.0, m = 0.0;
                float3 w = c.xyz / len, eye = GetCameraPositionWS();
                // место на карте солнца вдоль луча меняется ровно: начало и шаг на метр
                float4 e4 = float4(eye, 1.0);
                float3 m0 = float3(dot(_ImagoSunX, e4), dot(_ImagoSunY, e4), dot(_ImagoSunZ, e4) + 0.00107), md = float3(dot(_ImagoSunX.xyz, w), dot(_ImagoSunY.xyz, w), dot(_ImagoSunZ.xyz, w));
                int taps = int(_Taps);
                for (int q = 0; q < taps; q++)
                {
                    float u = (float(q) + j) / float(taps), t = L * u * u * 0.6 + L * u * 0.4, dt = L / float(taps) * (1.2 * u + 0.4);
                    float k = dt * exp(-t * 0.010) * lerp(0.35, 1.0, exp(-max(eye.y + w.y * t, 0.0) / 26.0));
                    m += k;
                    float3 g = m0 + md * t;
                    float lit = 1.0;
                    if (min(g.x, g.y) >= 0.0 && max(g.x, g.y) <= 1.0) lit = ImagoSunOne(g.xy, g.z);
                    a += k * lit;
                }
                float s = max(dot(w, _ImagoSun), 0.0), ph = 0.10 + 0.34 * s * s + 0.80 * pow(s, 9.0);
                return Quad((a - 0.56 * m) * 0.0340 * ph * (sky ? 0.45 : 1.0), px);
            }

            half4 frag(Varyings i) : SV_Target
            {
                float2 px = i.positionCS.xy, one = 1.0 / _ScaledScreenParams.xy, uv = px * one;
                float3 c = min(ImagoToScreen(SampleSceneColor(uv)), 4.0);
                float hi = max(c.r, max(c.g, c.b));
                if (_Kind < 0.5)
                {
                    float o = Corners(i, px, uv, one);
                    float3 k = lerp(lerp(float3(0.80, 0.86, 1.0) * o, float3(1.0, 1.0, 1.0), o), float3(1.0, 1.0, 1.0), smoothstep(0.85, 1.4, hi));      // горящие окна не темнеют
                #if !defined(UNITY_COLORSPACE_GAMMA)
                    k = pow(k, 2.2);
                #endif
                    return half4(k, 1.0);
                }
                if (_ImagoShK.x < 0.5) return half4(0.0, 0.0, 0.0, 1.0);
                float r = Rays(i, px, uv);
                float3 col = float3(1.0, 0.62, 0.36);
                if (r > 0.0)
                {
                    // свечение считается по готовому кадру, поэтому луч не должен сам перейти его порог (ImagoPost, Hot): иначе небо у солнца выгорает добела.
                    // Оттенок луча остаётся, яркость прижимается; итог — новая добавка плюс прежний цвет × a
                    float3 t = c + col * r / (1.0 + hi * 0.9);
                    float gc = hi + (hi - min(c.r, min(c.g, c.b))) * 0.42, tm = max(t.r, max(t.g, t.b)), gt = tm + (tm - min(t.r, min(t.g, t.b))) * 0.42;
                    float3 was = ImagoToLinear(c), now = ImagoToLinear(t * min(1.0, max(gc, 1.06) / max(gt, 1e-3)));
                    float3 k = now / max(was, 1e-5);
                    float a = saturate(min(k.r, min(k.g, k.b)));
                    return half4(max(now - was * a, 0.0), a);
                }
                float3 dk = ImagoToLinear(max(c + col * r * 0.55, c * 0.80));
                return half4(0.0, 0.0, 0.0, saturate((dk.r + dk.g + dk.b + 1e-4) / (dot(ImagoToLinear(c), float3(1.0, 1.0, 1.0)) + 1e-4)));      // в тени воздух темнее
            }
            ENDHLSL
        }
    }

    FallBack Off
}
