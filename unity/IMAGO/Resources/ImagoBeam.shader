// IMAGO — грави-лифт: столб энергии. Витки, кольца и искры с хвостами плывут вверх ровно, без шагов по времени; раз в несколько секунд проходит волна.
// Тот же расчёт — в приложении, js/map/beam.js. Сетку строит FxBuilder.LiftBeams.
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
            float Thread(float d, float w) { d /= w; return exp(-d * d) + 0.22 / (1.0 + d * d * 0.55); }      // тонкая нить с мягким сиянием

            // искры: столбцы по кругу, в каждом своя скорость; голова яркая, за ней хвост. Место считается без шагов — плывут ровно
            float2 Motes(float a, float y, float n, float k, float v, float t, float per)
            {
                float u = a * n, c = Wrap(floor(u), n), r = Hash2(float2(c, k)), yy = y * 0.30 - t * v * (0.65 + 0.75 * r) + r * 57.0, j = floor(yy), g = Hash2(float2(c + 31.0, j + k));
                float fx = (frac(u) - 0.5 - (Hash2(float2(c + 7.0, j)) - 0.5) * 0.55) * per / n, fy = frac(yy), w = 0.030 + 0.035 * g, up = (fy - 0.86) / 0.30;      // up — метры от головы вверх
                float tail = exp(-fx * fx / (w * w * 0.30)) * smoothstep(0.05, 0.86, fy) * step(fy, 0.86), head = exp(-(fx * fx + up * up * 0.30) / (w * w));
                return g < 0.42 ? float2(0.0, 0.0) : float2(tail * tail * 0.55 + head * 0.8, head) * (0.55 + 0.75 * g);
            }

            half4 frag(Varyings i) : SV_Target
            {
                float t = _Time.y, height = i.tube.z, core = i.tube.w, a = i.tube.x, y = i.tube.y;
                float3 cam = GetCameraPositionWS(), v = cam - i.positionWS;
                float dist = length(v);
                v /= max(dist, 1e-3);
                float rim = max(0.0, 1.0 - abs(dot(normalize(float3(v.x, 0.0, v.z) + 1e-4), i.normalWS)));
                float e, hot, per = 6.2832 * distance(i.positionWS.xz, i.axis.xz);
                float w = frac(y / 15.0 - t * 0.55), pulse = smoothstep(0.55, 0.985, w) * (1.0 - smoothstep(0.985, 1.0, w));      // волна снизу вверх с хвостом
                pulse *= pulse;
                float q = frac(y / 5.0 - t * 1.05) * 5.0 - 2.5, ring = exp(-q * q * 42.0) + 0.20 * exp(-max(-q, 0.0) * 2.2) * step(q, 0.0);      // кольца поднимаются одно за другим
                if (core < 0.5)
                {
                    float s1 = Ns(float2(a * 22.0, y * 0.16 - t * 1.5), 22.0), s2 = Ns(float2(a * 57.0, y * 0.30 - t * 2.7), 57.0), veil = Ns(float2(a * 6.0, y * 0.10 - t * 0.55), 6.0);
                    float jets = smoothstep(0.52, 1.0, s1 * 0.62 + s2 * 0.38) * (0.4 + 0.9 * veil);                       // струи: длинные, тянутся без рывков
                    float p1 = frac(a * 3.0 - y * 0.075 + t * 0.34), p2 = frac(-a * 2.0 - y * 0.050 + t * 0.23), run = frac(y * 0.045 - t * 0.62);
                    float gl = 0.35 + 0.9 * smoothstep(0.35, 1.0, run) * (1.0 - smoothstep(0.97, 1.0, run));
                    float h1 = Thread(abs(p1 - 0.5) * per / 3.0, 0.045), h2 = Thread(abs(p2 - 0.5) * per / 2.0, 0.030);     // три витка навстречу двум
                    float2 m = Motes(a, y, 13.0, 3.0, 1.15, t, per) + Motes(a + 0.031, y, 21.0, 11.0, 0.80, t, per) * 0.7;
                    e = 0.030 + 0.26 * pow(max(rim, 1e-4), 2.4) + 0.10 * pow(max(rim, 1e-4), 0.8) * veil + jets * 0.30 + h2 * 0.26 + h1 * 0.28 * gl + m.x * 0.55 + ring * 0.34 + pulse * 0.30;
                    hot = h1 * h1 * 0.62 * gl + m.y * 0.75 + ring * ring * 0.32 + pulse * 0.32;
                }
                else
                {
                    float n1 = Ns(float2(a * 5.0, y * 0.22 - t * 2.6), 5.0), n2 = Ns(float2(a * 11.0, y * 0.55 - t * 5.2), 11.0), f = smoothstep(0.38, 0.95, n1 * 0.6 + n2 * 0.4);      // сердцевина: быстрый поток
                    e = f * 0.42 + 0.05 + pulse * 0.45 + ring * 0.12;
                    hot = f * f * 0.55 + pulse * 0.35;
                }
                float ends = smoothstep(0.0, 1.2, i.tube.y) * smoothstep(0.0, 3.0, height - i.tube.y), foot = exp(-i.tube.y * 0.45);
                float inside = smoothstep(0.0, 1.6, distance(cam.xz, i.axis.xz) - 1.7);      // внутри столба — тише, чтобы не слепило
                float3 c = float3(0.04, 0.40, 0.62) * e + float3(0.16, 0.80, 0.98) * (hot + e * e * 0.6) + float3(0.75, 1.0, 1.0) * (hot * hot * 0.50);
                c += float3(0.05, 0.50, 0.62) * (foot * 0.35 * (1.0 - core));
                float d = dist * _ImagoFogDensity;
                return half4(ImagoToLinear(c * ends * lerp(0.34, 1.0, inside) * exp(-d * d)), 0.0);
            }
            ENDHLSL
        }
    }
}
