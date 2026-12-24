// IMAGO — тени под врагами и героем: мягкое пятно у ног и длинная тень от закатного солнца (Scripts/Rendering/Shade.cs, js/game/shade.js).
Shader "IMAGO/Shade"
{
    Properties { _MainTex ("Unused", 2D) = "white" {} }

    SubShader
    {
        Tags { "RenderType"="Transparent" "RenderPipeline"="UniversalPipeline" "Queue"="Transparent-150" }
        Pass
        {
            Name "ImagoShade"
            Tags { "LightMode"="UniversalForward" }
            Cull Off
            ZWrite Off
            Offset -1, -2
            Blend Zero OneMinusSrcAlpha

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct Attributes { float4 positionOS : POSITION; float4 k : TEXCOORD0; };      // k: место на пятне −1…1, сила, вид (0 — пятно, 1 — длинная тень)
            struct Varyings { float4 positionCS : SV_POSITION; float4 k : TEXCOORD0; };

            Varyings vert(Attributes v)
            {
                Varyings o;
                o.positionCS = TransformWorldToHClip(v.positionOS.xyz);
                o.k = v.k;
                o.k.z *= smoothstep(70.0, 40.0, length(v.positionOS.xyz - GetCameraPositionWS()));
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float m;
                if (i.k.w < 0.5) m = 1.0 - smoothstep(0.05, 1.0, length(i.k.xy));
                else
                {
                    float u = i.k.x * 0.5 + 0.5, y = abs(i.k.y);
                    float w = u < 0.42 ? lerp(0.34, 0.62, u / 0.42) : (u < 0.80 ? lerp(0.62, 0.70, (u - 0.42) / 0.38) : 0.42 * sqrt(max(0.0, 1.0 - (u - 0.88) * (u - 0.88) * 69.0)));
                    float s = lerp(0.08, 0.30, u), leg = u < 0.42 ? smoothstep(0.02, 0.10 + 0.05 * u, y) : 1.0;      // ноги, тело, голова; дальше от ног — мягче
                    m = smoothstep(w + s, w - s, y) * lerp(1.0, leg, 0.75) * smoothstep(0.0, 0.03, u) * (1.0 - 0.55 * u);
                }
                m = saturate(m * i.k.z);
                clip(m - 0.004);
            #if !defined(UNITY_COLORSPACE_GAMMA)
                m = 1.0 - pow(1.0 - m, 2.2);                 // темнит так же, как на экране приложения
            #endif
                return half4(0.0, 0.0, 0.0, m);
            }
            ENDHLSL
        }
    }

    FallBack Off
}
