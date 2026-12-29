// IMAGO — следы оружия: сколы, прожоги, подрывы, резы дисков. Рисунок — Hero/scars (копоть, скол, высота, тон): в каждом следе настоящая ямка с глубиной и наклоном стенок.
// След не красит стену, а умножает её цвет: свет, тень и рисунок самой стены остаются. _Hot = 1 — второй проход: раскалённое дно светится первые секунды.
// Записи делает Gore.cs. Тот же расчёт — в приложении, js/game/scars.js. Меняешь здесь — поменяй и там.
Shader "IMAGO/Scars"
{
    Properties
    {
        _Hot ("Hot", Float) = 0
        _SrcB ("Src", Float) = 2
        _DstB ("Dst", Float) = 5
    }

    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }
        Pass
        {
            Name "ImagoScars"
            Tags { "LightMode"="UniversalForward" }
            Blend [_SrcB] [_DstB], Zero One
            ZWrite Off
            Cull Off
            Offset -2, -4

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoShadow.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float _Hot;
                float _SrcB;
                float _DstB;
            CBUFFER_END
            float _ImagoGoreT, _ImagoScarKeep;
            TEXTURE2D(_ImagoScars);
            SAMPLER(sampler_ImagoScars);

            struct Attributes
            {
                float4 corner : POSITION;
                float4 a : TEXCOORD0;       // место, когда
                float4 b : TEXCOORD1;       // куда смотрит поверхность, размер
                float4 c : TEXCOORD2;       // зерно, вытянутость, угол, вид: 1 — от выстрела (мелкий — пуля, средний — прожог, большой — подрыв), 2 — рез (размер — полдлины)
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 p : TEXCOORD0;
                float3 viewWS : TEXCOORD1;                 // от глаза к точке
                float3 eye : TEXCOORD2;                    // взгляд в осях следа
                nointerpolation float4 R : TEXCOORD3;      // клетка на листе: середина, полразмера
                nointerpolation float4 D : TEXCOORD4;      // глубина ямки в долях полуширины, возраст, остывание или угасание, точек в клетке
                nointerpolation float4 N : TEXCOORD5;      // поверхность; видно ли солнце
                nointerpolation float3 X : TEXCOORD6;
                nointerpolation float3 Y : TEXCOORD7;
                nointerpolation float3 lit : TEXCOORD8;    // единица, делённая на свет ровной стены
            };

            float3 Amb(float3 n) { return lerp(float3(0.34, 0.27, 0.24), float3(0.74, 0.77, 0.88), n.y * 0.5 + 0.5); }

            Varyings vert(Attributes v)
            {
                Varyings o;
                float t = _ImagoGoreT - v.a.w, life = _ImagoScarKeep * (0.92 + 0.16 * frac(v.c.x * 7.31)), size = v.b.w, kind = floor(v.c.w);
                bool off = t < 0.0 || size <= 0.0 || t > (_Hot > 0.5 ? min(life, 2.6) : life);
                float3 cam = GetCameraPositionWS(), n = v.b.xyz, u = abs(n.y) > 0.7 ? float3(1.0, 0.0, 0.0) : float3(0.0, 1.0, 0.0), x = normalize(cross(u, n) + float3(1e-6, 0.0, 0.0)), y = cross(n, x);
                float k = frac(v.c.x * 0.7313), cs = cos(v.c.z), sn = sin(v.c.z), h, turn = frac(v.c.x * 3.17) > 0.5 ? -1.0 : 1.0;
                float3 X = x * cs + y * sn, Y = y * cs - x * sn;
                float2 q = v.corner.xy;
                if (kind > 1.5)
                {
                    float id = floor(k * 8.0);
                    Y *= turn;
                    o.R = float4((id - 4.0 * floor(id / 4.0) + 0.5) * 0.25, 0.8125 + 0.125 * floor(id / 4.0), 0.125, 0.0625);
                    q.y *= 0.5; h = size;
                    o.D = float4(0.17, t, 1.9, 512.0);
                }
                else
                {
                    h = size * (size < 0.22 ? 2.1 : 1.45);
                    X *= turn;
                    float id = floor(k * 16.0), i4 = floor(k * 4.0);
                    o.R = size < 0.22 ? float4((id - 8.0 * floor(id / 8.0) + 0.5) * 0.125, 0.5625 + 0.125 * floor(id / 8.0), 0.0625, 0.0625) : float4((i4 + 0.5) * 0.25, size < 0.70 ? 0.375 : 0.125, 0.125, 0.125);
                    o.D = size < 0.22 ? float4(0.26, t, 3.4, 256.0) : size < 0.70 ? float4(0.20, t, 1.10, 512.0) : float4(0.13, t, 1.35, 512.0);
                }
                float3 p = v.a.xyz + (X * q.x + Y * q.y) * h;
                o.p = q; o.X = X; o.Y = Y;
                o.viewWS = p - cam;
                o.eye = float3(dot(-o.viewWS, X), dot(-o.viewWS, Y), dot(-o.viewWS, n));
                float sun = _Hot > 0.5 ? 0.0 : ImagoCity(p + n * 0.14);
                o.N = float4(n, sun);
                o.lit = 1.0 / (Amb(n) + _ImagoSunC * (1.25 * max(dot(n, _ImagoSun), 0.0) * sun));
                if (_Hot < 0.5) o.D.z = 1.0 - smoothstep(life - 4.0, life, t);
                p -= normalize(o.viewWS + float3(0.0, 1e-5, 0.0)) * min(0.011, length(o.viewWS) * 0.02);      // чуть ближе к глазу — чтобы не мерцало на стене
                o.positionCS = off ? float4(2.0, 2.0, 2.0, 1.0) : TransformWorldToHClip(p);
                return o;
            }

            float4 Tap(float2 q, float2 lo, float2 hi, float2 dx, float2 dy)
            {
                q = clamp(q, lo, hi);
                return SAMPLE_TEXTURE2D_GRAD(_ImagoScars, sampler_ImagoScars, float2(q.x, 1.0 - q.y), float2(dx.x, -dx.y), float2(dy.x, -dy.y));
            }

            half4 frag(Varyings i) : SV_Target
            {
                float far = length(i.viewWS);
                float2 lo = i.R.xy - i.R.zw + 0.0012, hi = i.R.xy + i.R.zw - 0.0012, uv = i.R.xy + i.p * i.R.z, dx = ddx(uv), dy = ddy(uv);
                float2 sh = -i.eye.xy / max(i.eye.z, 0.28 * length(i.eye)) * i.D.x * i.R.z, q = uv;      // взгляд сбоку: дно ямки уходит за край
                if (far < 14.0) for (int j = 0; j < 4; j++) q = lerp(q, uv + sh * (1.0 - Tap(q, lo, hi, dx, dy).b), 0.7);
                q = clamp(q, lo, hi);
                float4 T = Tap(q, lo, hi, dx, dy);
                float D = 1.0 - T.b, k = far * _ImagoFogDensity;
                if (_Hot > 0.5)                                 // раскалённое дно: остывает от краёв ко дну
                {
                    float H = smoothstep(0.26, 0.96, D) * (0.74 + 0.9 * T.a + 0.45 * T.r) - i.D.y * i.D.z * 0.62;
                    clip(H - 0.01);
                    H = min(H, 1.0);
                    float H2 = H * H;
                    float3 c = float3(1.0, 0.15, 0.020) * (H * 0.75) + float3(1.0, 0.42, 0.09) * (H2 * 1.15) + float3(1.0, 0.84, 0.55) * (H2 * H2 * 0.9);
                    return half4(ImagoToLinear(c * exp(-k * k)), 0.0);
                }
                float e = 1.5 / 2048.0;
                float2 g = float2(Tap(q + float2(e, 0.0), lo, hi, dx, dy).b - Tap(q - float2(e, 0.0), lo, hi, dx, dy).b, Tap(q + float2(0.0, e), lo, hi, dx, dy).b - Tap(q - float2(0.0, e), lo, hi, dx, dy).b) * (i.D.x * i.D.w / 6.0);
                float3 n = normalize(i.N.xyz - i.X * g.x - i.Y * g.y), L = Amb(n) + _ImagoSunC * (1.25 * max(dot(n, _ImagoSun), 0.0) * i.N.w);
                float3 f = lerp(float3(1.0, 1.0, 1.0), L * i.lit * (T.a * 2.55), T.g) * (1.0 - T.r * 0.92);
                f = max(lerp(float3(1.0, 1.0, 1.0), f, exp(-k * k) * i.D.z), 0.0);
            #if !defined(UNITY_COLORSPACE_GAMMA)
                f = pow(f, 2.2);                                // множитель «как на экране» → множитель для линейного цвета
            #endif
                float m = min(1.0, min(f.r, min(f.g, f.b)));
                return half4(f - m, m);
            }
            ENDHLSL
        }
    }

    FallBack Off
}
