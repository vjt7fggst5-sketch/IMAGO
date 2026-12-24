// IMAGO — грави-лифт: столб энергии. Витки бегут вверх, стрелки показывают, куда несёт, раз в пару секунд проходит волна.
// Рисунок крупными «пикселями», под ретро-картинку. Тот же расчёт — в приложении, js/map/beam.js. Сетку строит FxBuilder.LiftBeams.
Shader "IMAGO/Beam"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }

        Pass
        {
            Name "ImagoBeam"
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
                float3 axis       : TEXCOORD0;      // низ оси столба
                float4 tube       : TEXCOORD1;      // угол 0…1, высота, полная высота, слой (0 оболочка, 1 сердцевина)
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float4 tube       : TEXCOORD0;
                float3 normalWS   : TEXCOORD1;
                float3 positionWS : TEXCOORD2;
                float3 axis       : TEXCOORD3;
            };

            Varyings vert(Attributes v)
            {
                Varyings o;
                o.positionWS = v.positionOS.xyz;      // сетка уже в координатах мира
                o.normalWS = normalize(float3(v.positionOS.x - v.axis.x, 0.0, v.positionOS.z - v.axis.z));
                o.axis = v.axis;
                o.tube = v.tube;
                o.positionCS = TransformWorldToHClip(o.positionWS);
                return o;
            }

            float Hash2(float2 p)
            {
                float3 q = frac(p.xyx * 0.1031);
                q += dot(q, q.yzx + 33.33);
                return frac((q.x + q.y) * q.z);
            }
            float Wrap(float a, float w) { return a - w * floor(a / w); }
            float Ns(float2 p, float w)       // шум, замкнутый по окружности: период w
            {
                float2 i = floor(p), f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                float a = Wrap(i.x, w), b = Wrap(i.x + 1.0, w);
                return lerp(lerp(Hash2(float2(a, i.y)), Hash2(float2(b, i.y)), f.x), lerp(Hash2(float2(a, i.y + 1.0)), Hash2(float2(b, i.y + 1.0)), f.x), f.y);
            }
            float Strand(float ph, float w) { return 1.0 - smoothstep(w * 0.25, w, abs(frac(ph) - 0.5) * 2.0); }

            half4 frag(Varyings i) : SV_Target
            {
                float height = i.tube.z, core = i.tube.w;
                float2 g = float2(core > 0.5 ? 26.0 : 96.0, 7.5);
                float a = (floor(i.tube.x * g.x) + 0.5) / g.x, y = (floor(i.tube.y * g.y) + 0.5) / g.y, s = floor(_Time.y * 20.0) / 20.0;
                float3 cam = GetCameraPositionWS(), v = cam - i.positionWS;
                float dist = length(v);
                v /= max(dist, 1e-3);
                float rim = 1.0 - abs(dot(normalize(float3(v.x, 0.0, v.z) + 1e-4), i.normalWS));
                float e, hot;
                float wave = frac(y / 17.0 - s * 0.62), pulse = smoothstep(0.80, 1.0, wave) * step(wave, 0.995);      // волна снизу вверх с хвостом
                if (core < 0.5)
                {
                    float fl = smoothstep(0.62, 0.95, Ns(float2(a * 32.0, y * 0.55 - s * 5.2), 32.0));                 // струи
                    float gate = step(0.30, Ns(float2(floor(a * 3.0 - y * 0.085 + s * 0.42) * 3.7, y * 0.9 - s * 6.0), 64.0));
                    float up = Strand(a * 3.0 - y * 0.085 + s * 0.42, 0.075) * gate, back = Strand(-a * 2.0 - y * 0.055 + s * 0.30, 0.045);      // три витка навстречу двум
                    float c0 = frac(y * 0.36 - s * 1.15 + abs(frac(a * 8.0) - 0.5) * 0.9);
                    float arrow = step(0.80, c0) * step(0.30, abs(frac(a * 4.0) - 0.5) + 0.32 * step(0.5, frac(a * 2.0)));                       // стрелки вверх
                    e = 0.055 + 0.30 * pow(max(rim, 0.0), 2.2) + fl * 0.26 + back * 0.30 + arrow * 0.20 * (1.0 - rim) + pulse * 0.42;
                    hot = up * 0.95 + pulse * smoothstep(0.93, 1.0, wave) * 0.8;
                }
                else
                {
                    float w = Ns(float2(a * 13.0, y * 0.8 - s * 9.0), 13.0), sp = step(0.90, Hash2(float2(floor(a * 13.0), floor(y * 2.2 - s * 15.0))));      // сердцевина: быстрый поток и искры
                    e = smoothstep(0.45, 0.9, w) * 0.34 + pulse * 0.5;
                    hot = sp * 0.75;
                }
                float ends = smoothstep(0.0, 1.2, i.tube.y) * smoothstep(0.0, 3.0, height - i.tube.y), foot = exp(-i.tube.y * 0.45);
                float inside = smoothstep(0.0, 1.6, distance(cam.xz, i.axis.xz) - 1.7);      // внутри столба — тише, чтобы не слепило
                float3 c = float3(0.05, 0.46, 0.60) * e + float3(0.20, 0.86, 0.96) * (hot + e * e * 0.7) + float3(0.75, 1.0, 1.0) * hot * hot * 0.45;
                c += float3(0.05, 0.50, 0.62) * foot * 0.35 * (1.0 - core);
                float d = dist * _ImagoFogDensity;
                return half4(ImagoToLinear(c * ends * lerp(0.34, 1.0, inside) * exp(-d * d)), 0.0);
            }
            ENDHLSL
        }
    }
}
