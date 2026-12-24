// IMAGO — карантинный щит на границе карты, выше крыш крайних домов. Издалека его не видно, вблизи загорается сотами.
// Тот же расчёт — в приложении, js/map/shield.js. Меняешь здесь — поменяй и там.
Shader "IMAGO/Shield"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent+10" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }

        Pass
        {
            Name "ImagoShield"
            Tags { "LightMode"="UniversalForward" }
            Blend One One
            ZWrite Off
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct Attributes { float4 positionOS : POSITION; };
            struct Varyings { float4 positionCS : SV_POSITION; float3 positionWS : TEXCOORD0; };

            Varyings vert(Attributes v)
            {
                Varyings o;
                o.positionWS = TransformObjectToWorld(v.positionOS.xyz);
                o.positionCS = TransformWorldToHClip(o.positionWS);
                return o;
            }

            float2 Wrap(float2 a, float2 b) { return a - b * floor(a / b); }

            half4 frag(Varyings i) : SV_Target
            {
                float3 w = i.positionWS;
                float d = distance(w, GetCameraPositionWS()), a = 1.0 - smoothstep(2.0, 16.0, d);
                clip(a - 0.002);
                float2 p = float2(w.x + w.z, w.y) / 1.25, r = float2(1.0, 1.7320508), h = r * 0.5;     // соты: одна из координат x, z вдоль стены постоянна
                float2 q1 = Wrap(p, r) - h, q2 = Wrap(p - h, r) - h, g = abs(dot(q1, q1) < dot(q2, q2) ? q1 : q2);
                float e = max(dot(g, float2(0.5, 0.8660254)), g.x);                                  // 0 в середине соты, 0.5 на ребре
                float ln = smoothstep(0.42, 0.49, e), wave = 0.5 + 0.5 * sin(w.y * 1.7 - _Time.y * 3.0 + d * 0.9);
                float3 c = float3(0.30, 0.90, 1.0) * (ln * (0.55 + 0.45 * wave) + 0.07 + 0.10 * wave);
                return half4(c * a, 1.0);
            }
            ENDHLSL
        }
    }

    FallBack Off
}
