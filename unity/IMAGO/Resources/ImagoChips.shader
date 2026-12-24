// IMAGO — осколки стекла кабины, отлетевшие от удара (HeroGlass.cs). Тот же расчёт — js/map/glass.js. Летят прямо в осях экрана: x от −ширина/высота до ширина/высота, y от −1 до 1.
Shader "IMAGO/Chips"
{
    Properties
    {
        _T ("Time", Float) = 0
        _Aspect ("Aspect", Float) = 1.78
        _KL ("Ambient", Vector) = (0.4,0.4,0.4,0)
        _KD ("To Sun", Vector) = (0,0,1,0)
        _KC ("Sun", Vector) = (1,0.7,0.5,0)
    }

    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Overlay" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }

        Pass
        {
            Name "ImagoChips"
            Tags { "LightMode"="UniversalForward" }
            Blend One OneMinusSrcAlpha
            ZWrite Off
            ZTest Always
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoSkyCommon.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float _T;
                float _Aspect;
                float4 _KL;
                float4 _KD;
                float4 _KC;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;       // xy — форма, z — номер угла
                float4 a          : TEXCOORD0;      // место, скорость
                float4 b          : TEXCOORD1;      // когда, размер, зерно, сколько живёт
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 corner     : TEXCOORD0;
                float3 n          : TEXCOORD1;
                float fade        : TEXCOORD2;
            };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float t = _T - v.b.x;
                o.corner = float3(v.positionOS.z < 0.5 ? 1.0 : 0.0, v.positionOS.z > 0.5 && v.positionOS.z < 1.5 ? 1.0 : 0.0, v.positionOS.z > 1.5 ? 1.0 : 0.0);
                o.n = float3(0.0, 0.0, 1.0); o.fade = 0.0;
                o.positionCS = float4(2.0, 2.0, 0.5, 1.0);
                if (t >= 0.0 && t <= v.b.w)
                {
                    o.fade = 1.0 - smoothstep(v.b.w * 0.55, v.b.w, t);
                    float f = frac(v.b.z * 7.13), g = frac(v.b.z * 3.77), w = (6.0 + 13.0 * f) * t + v.b.z * 9.0, u = (5.0 + 11.0 * g) * t + v.b.z * 5.0;
                    float cw = cos(w), sw = sin(w), cu = cos(u), su = sin(u);
                    float3 q = float3(v.positionOS.x * (0.55 + 0.7 * f), v.positionOS.y * (0.5 + 0.8 * g), 0.0);
                    float3 ex = float3(cw, sw, 0.0), ey = float3(-sw * cu, cw * cu, su);
                    q = ex * q.x + ey * q.y;
                    o.n = float3(sw * su, -cw * su, cu);
                    float2 p = v.a.xy + v.a.zw * (1.0 - exp(-t * 2.6)) / 2.6 - float2(0.0, 1.55 * t * t) + q.xy * v.b.y * (1.0 + 1.5 * t);
                    o.positionCS = float4(p.x / _Aspect, p.y * _ProjectionParams.x, 0.5, 1.0);
                }
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float3 n = normalize(i.n);
                if (n.z < 0.0) n = -n;
                float e = min(i.corner.x, min(i.corner.y, i.corner.z)), rim = smoothstep(0.16, 0.0, e), s = pow(max(dot(n, normalize(float3(_KD.xy, 0.55))), 0.0), 18.0), f = pow(1.0 - n.z, 2.0);
                float3 c = _KL.rgb * (0.30 + 0.95 * f + 0.30 * rim) + _KC.rgb * (s * 4.2 + rim * 0.10);
                float al = 0.26 + 0.34 * f + 0.10 * rim;
                return half4(ImagoToLinear(c) * i.fade, al * i.fade);
            }
            ENDHLSL
        }
    }

    FallBack Off
}
