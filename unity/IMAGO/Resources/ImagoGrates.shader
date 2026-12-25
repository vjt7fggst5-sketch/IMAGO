// IMAGO — решётки города со сквозными дырами. Весь расчёт — в ImagoWorld.hlsl.
Shader "IMAGO/Grates"
{
    Properties
    {
        _MainTex ("Atlas", 2D) = "white" {}
        _EmisTex ("Emission Mask", 2D) = "black" {}
        _Color ("Tint", Color) = (1,1,1,1)
        _EmissionStrength ("Emission", Float) = 2
    }

    SubShader
    {
        Tags { "RenderType"="TransparentCutout" "RenderPipeline"="UniversalPipeline" "Queue"="AlphaTest" }

        Pass
        {
            Name "ImagoForward"
            Tags { "LightMode"="UniversalForward" }
            Cull Back
            ZWrite On

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #define IMAGO_RECEIVE 1
            #define IMAGO_CUT 1
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"
            #include "ImagoShadow.hlsl"
            #include "ImagoWorld.hlsl"
            ENDHLSL
        }

        // Нужны, если в настройках URP включена глубина отдельным проходом.
        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ZWrite On
            ColorMask R
            Cull Back

            HLSLPROGRAM
            #pragma vertex dvert
            #pragma fragment dfrag
            #define IMAGO_CUT 1
            #define IMAGO_WORLD_DEPTH 1
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoWorld.hlsl"
            ENDHLSL
        }

        Pass
        {
            Name "DepthNormals"
            Tags { "LightMode"="DepthNormals" }
            ZWrite On
            Cull Back

            HLSLPROGRAM
            #pragma vertex dvert
            #pragma fragment dfrag
            #define IMAGO_NORMALS 1
            #define IMAGO_CUT 1
            #define IMAGO_WORLD_DEPTH 1
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoWorld.hlsl"
            ENDHLSL
        }
    }

    FallBack Off
}
