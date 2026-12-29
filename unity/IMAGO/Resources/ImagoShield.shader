// IMAGO — карантинный щит на границе карты, выше крыш крайних домов. Издалека видна только светящаяся кромка, вблизи поле загорается: два слоя сот в глубину,
// по рёбрам бежит ток, от игрока расходятся круги. Тот же расчёт — в приложении, js/map/shield.js. Меняешь здесь — поменяй и там.
Shader "IMAGO/Shield"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent+10" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }

        Pass
        {
            Name "ImagoShield"
            Tags { "LightMode"="UniversalForward" }
            Blend One OneMinusSrcAlpha, Zero One
            ZWrite Off
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoSkyCommon.hlsl"

            struct Attributes { float4 positionOS : POSITION; float2 uv : TEXCOORD0; };      // uv.x — низ щита, метры
            struct Varyings { float4 positionCS : SV_POSITION; float3 positionWS : TEXCOORD0; float low : TEXCOORD1; };

            Varyings vert(Attributes v)
            {
                Varyings o;
                o.positionWS = TransformObjectToWorld(v.positionOS.xyz);
                o.low = v.uv.x;
                o.positionCS = TransformWorldToHClip(o.positionWS);
                return o;
            }

            float2 Wrap(float2 a, float2 b) { return a - b * floor(a / b); }
            float H1(float2 p) { float3 q = frac(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return frac((q.x + q.y) * q.z); }
            float Vn(float2 p)
            {
                float2 i = floor(p), f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                return lerp(lerp(H1(i), H1(i + float2(1.0, 0.0)), f.x), lerp(H1(i + float2(0.0, 1.0)), H1(i + float2(1.0, 1.0)), f.x), f.y);
            }
            // сота: x — расстояние до ребра (0 на ребре, 0.5 в середине), y — номер ячейки
            float2 Hex(float2 p)
            {
                float2 r = float2(1.0, 1.7320508), h = r * 0.5, a = Wrap(p, r) - h, b = Wrap(p - h, r) - h, g = dot(a, a) < dot(b, b) ? a : b, q = abs(g);
                return float2(0.5 - max(dot(q, h), q.x), dot(p - g, float2(1.0, 57.0)));
            }

            half4 frag(Varyings i) : SV_Target
            {
                float3 cam = GetCameraPositionWS(), w = i.positionWS, v = w - cam, gx = ddx(w), gy = ddy(w);
                float d = length(v), up = w.y - i.low, far = 1.0 - smoothstep(18.0, 52.0, d), near = 1.0 - smoothstep(2.0, 27.0, d);
                bool alongX = abs(gx.x) + abs(gy.x) > abs(gx.z) + abs(gy.z);
                float2 p = float2(alongX ? w.x : w.z, w.y), eye = float2(alongX ? cam.x : cam.z, cam.y), wd = fwidth(p);
                clip(far - 0.0005);
                v /= max(d, 1e-3);
                float2 dir = float2(alongX ? v.x : v.z, v.y);
                float face = max(abs(alongX ? v.z : v.x), 0.08), t = _Time.y, r = length(p - eye), S = 1.45, wa = max(wd.x + wd.y, 1e-4) / S;
                float2 A = Hex(p / S), B = Hex((p + dir / face * min(0.55, 1.2 * face)) / (S * 0.5) + 0.37);      // второй слой — мельче и на полметра глубже
                float id = H1(float2(A.y, 3.0)), ib = H1(float2(B.y, 7.0));
                float cloud = Vn(p * 0.45 + float2(t * 0.22, -t * 0.35)) * 0.6 + Vn(p * 1.3 + float2(-t * 0.5, t * 0.3)) * 0.4;
                float ln = 1.0 - smoothstep(0.004, 0.020 + wa, A.x), gl = exp(-A.x * 13.0), l2 = (1.0 - smoothstep(0.010, 0.045 + wa * 2.0, B.x)) * (1.0 - smoothstep(6.0, 16.0, d));
                float run = pow(0.5 + 0.5 * sin(dot(p, float2(1.9, 1.1)) - t * 2.6 + id * 6.2832), 6.0), blink = smoothstep(0.72, 1.0, 0.5 + 0.5 * sin(t * (0.5 + id) + id * 40.0));      // ток по рёбрам; отдельные ячейки дышат
                float w1 = frac(r * 0.11 - t * 0.42), wave = smoothstep(0.62, 0.97, w1) * (1.0 - smoothstep(0.97, 1.0, w1)) * exp(-r * 0.16), touch = exp(-r * r * 0.10) * (1.0 - smoothstep(1.5, 9.0, d));      // круги от игрока; там, где он рядом, ячейки горят сильнее
                float cell = (0.030 + 0.075 * cloud * cloud + 0.11 * blink * (0.5 + cloud) + 0.16 * touch * (0.4 + 0.6 * id)) * (1.0 - 0.55 * smoothstep(0.0, 0.42, A.x)), g1 = 1.0 - min(face, 1.0), graze = 1.0 + 1.6 * g1 * g1 * g1;
                float e = cell + gl * (0.10 + 0.20 * run + 0.30 * wave + 0.22 * touch) + l2 * (0.05 + 0.10 * ib + 0.12 * wave), hot = ln * (0.16 + 0.75 * run * (0.35 + cloud) + 0.70 * wave + 0.45 * touch);
                float edge = exp(-up * 3.2) * (0.55 + 0.45 * Vn(float2(p.x * 2.6 - t * 3.0, t * 2.0))) + exp(-abs(up - 0.05) * 26.0) * 1.1, rise = exp(-up * 0.55) * (0.30 + 0.70 * Vn(float2(p.x * 1.7, up * 0.9 - t * 1.6))) * 0.30;      // кромка внизу: отсюда поле поднимается
                float3 c = (float3(0.02, 0.20, 0.62) * (e * 1.5 + rise) + float3(0.10, 0.62, 1.0) * (hot + e * 0.45) + float3(0.75, 0.96, 1.0) * (hot * hot * 0.65)) * (graze * near * near);
                c += float3(0.06, 0.50, 1.0) * ((edge * 0.55 + rise * 0.5) * far) + float3(0.8, 0.97, 1.0) * (edge * edge * 0.30 * far);
                return half4(ImagoToLinear(c), min(0.30, (e * 0.9 + 0.05) * near * near));
            }
            ENDHLSL
        }
    }

    FallBack Off
}
