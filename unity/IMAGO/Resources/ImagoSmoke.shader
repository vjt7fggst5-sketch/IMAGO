// IMAGO — столбы дыма вдали: девять мягких клубов поднимаются, растут и уходят по ветру. Тот же расчёт — в приложении, js/map/map.js (puffs).
// Углы четырёхугольников разводит вершинный шейдер, все вершины клуба стоят у основания столба.
Shader "IMAGO/Smoke"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }

        Pass
        {
            Name "ImagoSmoke"
            Tags { "LightMode"="UniversalForward" }
            Blend SrcAlpha OneMinusSrcAlpha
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
                float4 seed       : TEXCOORD1;      // фаза, сдвиг по x и z, размер столба
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv         : TEXCOORD0;
                float2 k          : TEXCOORD1;      // видимость, расстояние вглубь экрана
            };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float k = frac(_Time.y * 0.07 + v.seed.x), size = v.seed.w * (1.2 + 3.5 * k) * 0.5;
                float3 p = TransformObjectToWorld(v.positionOS.xyz) + float3(v.seed.y * 3.0 + k * 26.0, k * 70.0, v.seed.z * 3.0 + k * 10.0);
                float3 right = normalize(UNITY_MATRIX_V[0].xyz), up = normalize(UNITY_MATRIX_V[1].xyz);
                p += (right * v.corner.x + up * v.corner.y) * size;
                o.uv = v.corner;
                o.k = float2(0.42 * (1.0 - k) * min(1.0, k * 8.0), dot(p - GetCameraPositionWS(), -normalize(UNITY_MATRIX_V[2].xyz)));
                o.positionCS = TransformWorldToHClip(p);
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float d = length(i.uv);
                float a = (d < 0.5 ? lerp(0.9, 0.45, d * 2.0) : lerp(0.45, 0.0, saturate(d * 2.0 - 1.0))) * i.k.x;
                float fog = 1.0 - exp(-_ImagoFogDensity * _ImagoFogDensity * i.k.y * i.k.y);
                float3 c = lerp(float3(0.169, 0.145, 0.137), _ImagoFogC, fog);
                #ifndef UNITY_COLORSPACE_GAMMA
                a = 1.0 - pow(1.0 - a, 2.2);         // смешивание идёт в линейном цвете, а густота подобрана «как на экране»
                #endif
                return half4(ImagoToLinear(c), a);
            }
            ENDHLSL
        }
    }
}
