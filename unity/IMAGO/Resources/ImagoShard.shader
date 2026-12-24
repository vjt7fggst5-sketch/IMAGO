// IMAGO — осколки разбитых окон. Каждый летит по своей дуге: откуда, когда, с какой скоростью и когда ляжет — записано в вершинах (Scripts/World/City.cs), место считает видеокарта.
// TEXCOORD0: откуда и когда · TEXCOORD1: скорость и через сколько ляжет · TEXCOORD2: размер, зерно, наклон пола (x, z). То же — makeShards в js/map/windows.js.
Shader "IMAGO/Shard"
{
    Properties
    {
        _Now ("Time", Float) = 0
    }

    SubShader
    {
        Tags { "RenderType"="Transparent" "RenderPipeline"="UniversalPipeline" "Queue"="Transparent" }

        Pass
        {
            Name "ImagoForward"
            Tags { "LightMode"="UniversalForward" }
            Cull Off
            ZWrite Off
            Blend SrcAlpha OneMinusSrcAlpha

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoCity.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float _Now;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float4 a : TEXCOORD0;
                float4 b : TEXCOORD1;
                float4 c : TEXCOORD2;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 n : TEXCOORD0;
                float4 viewWS : TEXCOORD1;          // w — сколько ещё видно
            };

            float3 Turn(float3 v, float3 k, float t) { float C = cos(t), S = sin(t); return v * C + cross(k, v) * S + k * dot(k, v) * (1.0 - C); }

            Varyings vert(Attributes v)
            {
                Varyings o;
                float age = _Now - v.a.w, t = min(age, v.b.w), left = v.b.w + 5.0 + 3.0 * frac(v.c.y) - age;
                float k = age < 0.0 || v.c.x <= 0.0 ? 0.0 : clamp(left * 1.5, 0.0, 1.0);
                float3 ax = normalize(float3(sin(v.c.y * 7.0), cos(v.c.y * 11.0), sin(v.c.y * 13.0 + 1.0)));
                float3 n1 = normalize(float3(v.c.z, sqrt(max(0.0, 1.0 - v.c.z * v.c.z - v.c.w * v.c.w)), v.c.w));
                float an = v.c.y * 5.0 + t * (7.0 + 9.0 * frac(v.c.y * 3.7)), lay = age >= v.b.w ? 1.0 : 0.0;
                float3 p = v.positionOS.xyz;
                p.x *= 0.6 + 0.8 * frac(v.c.y * 5.3);
                float3 q = Turn(p, ax, an), n = Turn(float3(0.0, 0.0, 1.0), ax, an);
                if (lay > 0.5)                       // лёг на пол
                {
                    float3 tx = normalize(cross(n1, float3(sin(v.c.y), 0.1, cos(v.c.y)))), ty = cross(n1, tx);
                    q = tx * p.x + ty * p.y;
                    n = normalize(n1 + float3(sin(v.c.y * 3.0), 0.0, cos(v.c.y * 5.0)) * 0.10);
                }
                float3 w = v.a.xyz + v.b.xyz * t + float3(0.0, -7.5 * t * t, 0.0) + n1 * (0.012 * lay) + q * (v.c.x * (0.6 + 0.4 * k));
                o.positionCS = k > 0.0 ? TransformWorldToHClip(w) : float4(2.0, 2.0, 2.0, 1.0);
                o.n = n;
                o.viewWS = float4(w - GetCameraPositionWS(), k);
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float l = max(length(i.viewWS.xyz), 0.01);
                float3 e = -i.viewWS.xyz / l, n = normalize(i.n);
                if (dot(n, e) < 0.0) n = -n;
                float3 r = reflect(-e, n);
                float F = 0.16 + 0.84 * pow(1.0 - max(dot(n, e), 0.0), 4.0), s = pow(max(dot(r, _ImagoSun), 0.0), 90.0);
                float3 c = ImagoMirror(r, 0.12) * (0.35 + 1.3 * F) + float3(0.05, 0.075, 0.075) + float3(3.0, 1.8, 0.9) * s;
                float k = l * _ImagoFogDensity;
                c = lerp(c, _ImagoFogC, 1.0 - exp(-k * k));
                return half4(ImagoToLinear(c * 1.25 + 0.05), saturate(i.viewWS.w * (0.55 + 0.45 * F + s)));
            }
            ENDHLSL
        }
    }

    FallBack Off
}
