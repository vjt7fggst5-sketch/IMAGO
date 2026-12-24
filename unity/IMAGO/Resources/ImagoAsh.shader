// IMAGO — то, что летает в воздухе вокруг героя: хлопья пепла кувыркаются и падают, искры с хвостами тянет вверх, пыль видна только против солнца.
// Места считает видеокарта: коробка 44×24×44 м ездит за камерой, частицы в ней стоят в мире. Тот же расчёт — в приложении, js/map/ash.js. Сетку строит FxBuilder.Ash.
Shader "IMAGO/Ash"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }

        Pass
        {
            Name "ImagoAsh"
            Tags { "LightMode"="UniversalForward" }
            Blend One OneMinusSrcAlpha
            ZWrite Off
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoSkyCommon.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float2 corner     : TEXCOORD0;
                float4 seed       : TEXCOORD1;      // место в коробке 0…1; w: вид (0…1 пепел, 1…2 искра, 2…3 пыль), дробь — зерно
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv         : TEXCOORD0;
                float4 info       : TEXCOORD1;      // вид, зерно, какой стороной повёрнут, насколько против солнца
                float  alpha      : TEXCOORD2;
            };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float t = _Time.y, kind = floor(v.seed.w), z = frac(v.seed.w), s;
                float3 cam = GetCameraPositionWS(), B = float3(44.0, 24.0, 44.0), w = float3(0.9, 0.0, 0.35), vel, sw, ax = float3(0.0, 1.0, 0.0);
                float2 c = v.corner;
                if (kind < 0.5)
                {
                    vel = w * (0.7 + 0.6 * z) + float3(0.0, -0.35 - 0.45 * z, 0.0);
                    sw = float3(sin(t * (0.9 + z) + z * 40.0), 0.35 * sin(t * 1.7 + z * 17.0), cos(t * (0.7 + z) + z * 23.0)) * 0.32;
                    s = 0.030 + 0.055 * z * z;
                }
                else if (kind < 1.5)
                {
                    vel = w * 1.5 + float3(0.0, 0.45 + 0.7 * z, 0.0);
                    sw = float3(sin(t * 2.3 + z * 40.0), 0.5 * sin(t * 3.1 + z * 11.0), cos(t * 1.9 + z * 31.0)) * 0.22;
                    ax = normalize(vel + float3(2.3 * cos(t * 2.3 + z * 40.0), 1.55 * cos(t * 3.1 + z * 11.0), -1.9 * sin(t * 1.9 + z * 31.0)) * 0.22);      // искра вытянута по полёту
                    s = 0.030 + 0.018 * z;
                    c.y *= 4.0;
                }
                else
                {
                    vel = w * 0.25 + float3(0.0, -0.03, 0.0);
                    sw = float3(sin(t * 0.5 + z * 40.0), sin(t * 0.4 + z * 9.0), cos(t * 0.45 + z * 21.0)) * 0.25;
                    s = 0.016;
                }
                float3 org = cam - B * 0.5, q = v.seed.xyz * B + vel * t - org;
                float3 p = org + q - B * floor(q / B) + sw, to = p - cam;
                float d = length(to);
                float3 dir = to / max(d, 1e-3), r = normalize(cross(dir, ax)), u = cross(r, dir);
                float a = kind < 0.5 ? t * (0.6 + 1.6 * z) + z * 60.0 : 0.0, fl = kind < 0.5 ? cos(t * (1.3 + 2.1 * z) + z * 90.0) : 1.0;
                c.x *= max(abs(fl), 0.16);
                c = float2(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a));
                p += (r * c.x + u * c.y) * s * (1.0 + d * 0.035);      // вдали чуть крупнее, чтобы не рябили
                o.uv = v.corner * 0.5 + 0.5;
                o.info = float4(kind, z, fl, pow(max(dot(dir, _ImagoSun), 0.0), 5.0));
                o.alpha = smoothstep(0.55, 1.9, d) * (1.0 - smoothstep(13.0, 21.0, d));
                o.positionCS = TransformWorldToHClip(p);
                return o;
            }

            float Hash2(float2 p)
            {
                float3 q = frac(p.xyx * 0.1031);
                q += dot(q, q.yzx + 33.33);
                return frac((q.x + q.y) * q.z);
            }

            half4 frag(Varyings i) : SV_Target
            {
                clip(i.alpha - 0.01);
                float kind = i.info.x, z = i.info.y, sun = i.info.w, t = _Time.y;
                if (kind < 0.5)
                {
                    // хлопок пепла: рваный кусочек 8×8 пикселей, у каждого свой
                    float2 c = floor(i.uv * 8.0);
                    float n = Hash2(c + floor(z * 997.0)), e = length(c - 3.5) / 3.9 + (n - 0.5) * 0.62;
                    clip(0.80 - e);
                    float l = (0.34 + 0.26 * Hash2(c * 3.1 + z * 71.0)) * (i.info.z > 0.0 ? 1.0 : 0.62);
                    float3 k = lerp(float3(0.95, 0.90, 0.88), float3(1.25, 0.92, 0.68), sun) * l * (1.0 + 1.3 * sun);
                    if (z > 0.80 && e > 0.52) k = lerp(float3(0.75, 0.13, 0.03), float3(1.0, 0.55, 0.14), 0.5 + 0.5 * sin(t * 6.0 + z * 300.0 + n * 3.0));      // у каждого пятого ещё тлеет край
                    return half4(ImagoToLinear(k) * i.alpha, i.alpha);
                }
                if (kind < 1.5)
                {
                    // искра: белая головка и рыжий хвост, 5×20 пикселей, мерцает
                    float2 c = floor(i.uv * float2(5.0, 20.0));
                    float x = abs(c.x - 2.0), y = c.y / 19.0, f = 0.65 + 0.35 * sin(t * (9.0 + 9.0 * z) + z * 90.0);
                    float tail = pow(max(y, 0.0), 1.6) * step(x, y * 1.3) * (y < 0.96 || x < 0.5 ? 1.0 : 0.0), head = smoothstep(0.78, 0.90, y) * step(x, 1.0);
                    float3 k = lerp(float3(0.80, 0.14, 0.02), float3(1.0, 0.56, 0.14), y * y) * tail * (x < 0.5 ? 1.0 : 0.55) + float3(0.55, 0.50, 0.38) * head * (x < 0.5 ? 1.0 : 0.3);
                    return half4(ImagoToLinear(k * f * i.alpha), 0.0);
                }
                float g = max(0.0, 1.0 - length(i.uv - 0.5) * 2.0);
                return half4(ImagoToLinear(float3(1.0, 0.74, 0.50) * g * g * (0.05 + 0.85 * sun) * i.alpha), 0.0);      // пылинка в луче
            }
            ENDHLSL
        }
    }
}
