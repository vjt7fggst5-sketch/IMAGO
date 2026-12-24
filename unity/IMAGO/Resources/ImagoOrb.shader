// IMAGO — лечилка: синий стеклянный шарик, внутри светится белый плюс. Прямоугольник всегда лицом к камере, шар рисуется в нём.
// POSITION — середина, TEXCOORD0 — угол (−1..1), TEXCOORD1 — зерно и насколько виден.
Shader "IMAGO/Orb"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent+8" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }
        Pass
        {
            Name "ImagoOrb"
            Tags { "LightMode"="UniversalForward" }
            Blend One OneMinusSrcAlpha
            ZWrite On
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoSkyCommon.hlsl"

            float _ImagoGoreT;

            struct Attributes { float4 center : POSITION; float2 corner : TEXCOORD0; float2 a : TEXCOORD1; };
            struct Varyings { float4 positionCS : SV_POSITION; float2 p : TEXCOORD0; float2 a : TEXCOORD1; };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 right = normalize(UNITY_MATRIX_V[0].xyz), up = normalize(UNITY_MATRIX_V[1].xyz);
                o.positionCS = TransformWorldToHClip(v.center.xyz + (right * v.corner.x + up * v.corner.y) * 0.25);
                o.p = v.corner;
                o.a = v.a;
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float r = length(i.p);
                clip(1.0 - r);
                clip(i.a.y - 0.03);
                float z = sqrt(max(0.0, 1.0 - r * r)), fr = pow(1.0 - z, 2.2), t = _ImagoGoreT * 1.7 + i.a.x;
                float3 n = float3(i.p, z), c = lerp(float3(0.03, 0.17, 0.60), float3(0.06, 0.34, 0.95), 0.5 + 0.5 * n.y);
                c += float3(0.25, 0.65, 1.0) * fr * 1.25;
                float2 q = i.p * (1.0 + 0.10 * sin(t)) + n.xy * 0.10;
                float s = sin(t * 0.6) * 0.22;
                q = float2(q.x * cos(s) - q.y * sin(s), q.x * sin(s) + q.y * cos(s));
                float2 u = abs(q);
                u = u.x > u.y ? u : float2(u.y, u.x);
                float d = max(u.x - 0.58, u.y - 0.185), p = smoothstep(0.035, -0.02, d), gl = exp(-max(d, 0.0) * 7.0);
                c += float3(0.20, 0.55, 1.0) * gl * 0.55;
                c = lerp(c, float3(0.94, 0.99, 1.0), p);
                c += float3(1.0, 1.0, 1.0) * smoothstep(0.24, 0.06, length(i.p - float2(-0.38, 0.46))) * 0.75;
                c += float3(0.5, 0.7, 1.0) * smoothstep(0.34, 0.20, abs(length(i.p - float2(0.05, -0.02)) - 0.80)) * smoothstep(0.1, -0.7, n.y) * 0.22;
                float e = smoothstep(1.0, 0.93, r) * saturate(i.a.y);
                return half4(ImagoToLinear(c) * e, e * 0.93);
            }
            ENDHLSL
        }
    }

    FallBack Off
}
