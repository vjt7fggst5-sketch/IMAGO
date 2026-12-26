// IMAGO — лужи и мокрый асфальт: отражают то, что на экране, а чего на экране нет — закатное небо. Второй материал на асфальте карты.
// Нужны картинка и глубина камеры (RetroCamera включает их сам). Тот же расчёт — mirror() в js/map/glow.js.
Shader "IMAGO/Puddle"
{
    Properties { _MainTex ("Unused", 2D) = "white" {} }

    SubShader
    {
        Tags { "RenderType"="Transparent" "RenderPipeline"="UniversalPipeline" "Queue"="Transparent-200" }
        Pass
        {
            Name "ImagoPuddle"
            Tags { "LightMode"="UniversalForward" }
            Cull Back
            ZWrite Off
            ZTest LEqual
            Offset -1, -1
            Blend SrcAlpha OneMinusSrcAlpha

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareOpaqueTexture.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"
            #include "ImagoMirror.hlsl"

            float _ImagoSnap;
            float _ImagoWet;

            struct Attributes
            {
                float4 positionOS : POSITION;
                half4  color      : COLOR;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 light      : TEXCOORD1;
                float3 posWS      : TEXCOORD2;
                float4 scr        : TEXCOORD4;
            };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 p = TransformObjectToWorld(v.positionOS.xyz);
                float4 cs = TransformWorldToHClip(p);
                if (_ImagoSnap > 0.5 && cs.w > 0.001)
                {
                    float2 grid = float2(_ImagoSnap * (_ScreenParams.x / _ScreenParams.y), _ImagoSnap);
                    cs.xy = round(cs.xy / cs.w * grid) / grid * cs.w;
                }
                o.positionCS = cs;
                o.scr = cs;
                o.light = v.color.rgb;
                o.posWS = p;
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                // сюда попадает только верх асфальта: ArenaData кладёт его отдельной частью сетки
                clip(_ImagoWet - 0.5);
                float3 view = i.posWS - GetCameraPositionWS();
                float dist = length(view);
                view /= max(dist, 0.001);
                float2 w = ImagoWetness(i.posWS);
                float f = 1.0 - max(-view.y, 0.0), lum = max(i.light.r, max(i.light.g, i.light.b));
                lum = ImagoToScreen(float3(lum, lum, lum)).r;
                float k = (w.x * (0.42 + 0.58 * f * f) + (1.0 - w.x) * w.y * 0.22 * f * f * f) * smoothstep(75.0, 30.0, dist) * lerp(0.30, 1.0, smoothstep(0.12, 0.36, lum));
                clip(k - 0.02);

                return half4(ImagoToLinear(ImagoReflection(i.posWS, i.scr, view, 1.0)), min(k, 0.92));
            }
            ENDHLSL
        }
    }

    FallBack Off
}
