// IMAGO — костры в бочках. Пламя растёт из углей: язык крупными «пикселями», 14 кадров в секунду, под ретро-картинку; плюс зарево и искры.
// Тот же расчёт — в приложении, js/map/flame.js. Углы четырёхугольников разводит вершинный шейдер, все вершины сетки стоят в одной точке.
Shader "IMAGO/Flame"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }

        Pass
        {
            Name "ImagoFlame"
            Tags { "LightMode"="UniversalForward" }
            Blend One OneMinusSrcAlpha
            ZWrite Off
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float2 corner     : TEXCOORD0;
                float4 kind       : TEXCOORD1;      // вид (0 пламя, 1 зарево, 2 искра), зерно, размер, номер
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv         : TEXCOORD0;
                float3 kind       : TEXCOORD1;
            };

            float H1(float n) { return frac(sin(n * 91.345) * 47453.5453); }
            float H2(float2 p) { return frac(sin(dot(p, float2(12.9898, 78.233))) * 43758.5453); }
            float Ns(float2 p)
            {
                float2 i = floor(p), f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                return lerp(lerp(H2(i), H2(i + float2(1, 0)), f.x), lerp(H2(i + float2(0, 1)), H2(i + float2(1, 1)), f.x), f.y);
            }

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 b = TransformObjectToWorld(v.positionOS.xyz), cam = GetCameraPositionWS(), p;
                float2 c = v.corner;
                float s = v.kind.z, k = 0.0, time = _Time.y;
                float3 to = cam - b;
                to.y = 0.0;
                float3 f = normalize(to + float3(1e-4, 0, 0)), r = float3(f.z, 0, -f.x), u = float3(0, 1, 0);
                if (v.kind.x < 0.5) p = b + r * c.x * 0.47 * s + u * (c.y * 0.5 + 0.5) * 1.45 * s;
                else if (v.kind.x < 1.5)
                {
                    float3 g = b + u * 0.45 * s, e = normalize(cam - g), r2 = normalize(cross(u, e)), u2 = cross(e, r2);
                    p = g + e * 0.35 + (r2 * c.x + u2 * c.y) * 1.25 * s;
                }
                else
                {
                    float n = v.kind.w + v.kind.y * 57.0, a = H1(n) * 6.283;
                    k = frac(time * (0.35 + 0.3 * H1(n + 3.0)) + H1(n + 7.0));
                    float3 d = float3(cos(a), 0, sin(a)) * (0.10 + 0.55 * k * H1(n + 11.0)) + u * (0.35 + 2.3 * k) + float3(sin(time * 2.3 + n), 0, cos(time * 1.9 + n)) * 0.12 * k;
                    p = b + d * s + (r * c.x + u * c.y) * 0.012 * s;
                }
                o.uv = c * 0.5 + 0.5;
                o.kind = float3(v.kind.x, v.kind.y, k);
                o.positionCS = TransformWorldToHClip(p);
                return o;
            }

            half3 ToTarget(float3 c)
            {
                #ifdef UNITY_COLORSPACE_GAMMA
                return c;
                #else
                return pow(max(c, 0.0), 2.2);       // цвета подобраны «как на экране»
                #endif
            }

            half4 frag(Varyings i) : SV_Target
            {
                if (i.kind.x > 1.5)
                {
                    float a0 = i.kind.z < 0.7 ? 1.0 : (1.0 - i.kind.z) / 0.3;
                    return half4(ToTarget(lerp(float3(1.0, 0.72, 0.25), float3(0.9, 0.22, 0.04), i.kind.z)) * a0, 0);
                }
                float t = floor(_Time.y * 14.0) / 14.0 + i.kind.y * 31.7;
                if (i.kind.x > 0.5)
                {
                    float d0 = length(i.uv - 0.5) * 2.0, a1 = max(0.0, 1.0 - d0);
                    return half4(ToTarget(float3(1.0, 0.36, 0.09)) * a1 * a1 * (0.36 + 0.07 * Ns(float2(t * 5.0, 1.0))), 0);
                }
                float2 grid = float2(24.0, 37.0), p = (floor(i.uv * grid) + 0.5) / grid;
                float y = p.y, x = (p.x - 0.5) * 2.0;
                x += (Ns(float2(t * 1.3, y * 1.6 - t * 1.1)) - 0.5) * 0.75 * y * y + (Ns(float2(7.0, y * 4.0 - t * 3.2)) - 0.5) * 0.30 * y;
                float n = Ns(float2(x * 2.1 + 5.0, y * 2.4 - t * 2.5)) * 0.62 + Ns(float2(x * 4.6, y * 5.2 - t * 4.3)) * 0.38;
                float w = 0.80 * pow(max(0.0, 1.0 - y), 0.62) * (0.72 + 0.28 * smoothstep(0.0, 0.16, y)), d = abs(x) / max(w, 0.02);
                float h = 1.02 - d * d * (0.55 + 0.45 * y) - y * 0.60 + (n - 0.5) * (0.35 + 1.75 * y);
                clip(h - 0.20);
                float3 c = h > 0.86 ? float3(1.0, 0.93, 0.62) : h > 0.66 ? float3(1.0, 0.74, 0.24) : h > 0.44 ? float3(1.0, 0.46, 0.09) : h > 0.30 ? float3(0.88, 0.22, 0.04) : float3(0.48, 0.08, 0.03);
                float a = h > 0.30 ? 0.96 : 0.62;
                return half4(ToTarget(c) * a, a * 0.92);
            }
            ENDHLSL
        }
    }
}
