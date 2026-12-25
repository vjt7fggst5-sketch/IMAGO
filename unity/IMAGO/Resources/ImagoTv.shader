// IMAGO — телевизоры города: гнутый экран с настоящими пикселями и подсветкой, на нём неоновая вывеска; трещины от пуль и погасшие экраны.
// Сетку строит Scripts/World/CityTv.cs. Сам рисунок — ImagoTvCore.hlsl (собран из js/map/tv.js приложения командой unity_export/mk_glass_shaders.py).
// NORMAL: вправо для зрителя · TANGENT: вверх, прогиб (м) · COLOR: свет · 0: место на экране 0…1, ширина, высота · 1: как горит, состояние, зерно, когда разбит · 2–5: удары — x, y от середины, когда, рисунок и поворот · 6: клетка вывески на листе — x, y, ширина, высота
Shader "IMAGO/Tv"
{
    Properties
    {
        _Tv ("Neon Signs", 2D) = "black" {}
        _TvN ("Letter Numbers", 2D) = "black" {}
        _K1 ("Cracks", 2D) = "gray" {}
        _K2 ("Crack Tilt", 2D) = "gray" {}
        _K3 ("Crack Age", 2D) = "black" {}
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry+1" }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        float _ImagoSnap;

        float4 TvSnap(float4 cs)
        {
            if (_ImagoSnap > 0.5 && cs.w > 0.001)
            {
                float2 grid = float2(_ImagoSnap * (_ScreenParams.x / _ScreenParams.y), _ImagoSnap);
                cs.xy = round(cs.xy / cs.w * grid) / grid * cs.w;
            }
            return cs;
        }
        ENDHLSL

        Pass
        {
            Name "ImagoForward"
            Tags { "LightMode"="UniversalForward" }
            Cull Off
            ZWrite On

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"
            #include "ImagoCity.hlsl"

            TEXTURE2D(_ImagoGrain);
            SAMPLER(sampler_ImagoGrain);
            float _ImagoPx;                     // сколько метров в одной точке экрана на расстоянии метра
            float _ImagoGlassT;                 // часы стекла (CityFrac)

            #include "ImagoTvCore.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS : NORMAL;
                float4 tangentOS : TANGENT;
                float4 color : COLOR;
                float4 q : TEXCOORD0;
                float4 s : TEXCOORD1;
                float4 a : TEXCOORD2;
                float4 b : TEXCOORD3;
                float4 c : TEXCOORD4;
                float4 d : TEXCOORD5;
                float4 e : TEXCOORD6;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float4 view : TEXCOORD0;                        // w — высота клетки
                float4 q : TEXCOORD1;                           // место на экране, ширина, высота
                nointerpolation float4 x : TEXCOORD2;           // вправо, прогиб
                nointerpolation float4 y : TEXCOORD3;           // вверх, ширина клетки
                nointerpolation float4 l : TEXCOORD4;           // свет, место клетки: x + y * 4096
                nointerpolation float4 s : TEXCOORD5;
                nointerpolation float4 a : TEXCOORD6;
                nointerpolation float4 b : TEXCOORD7;
                nointerpolation float4 c : TEXCOORD8;
                nointerpolation float4 d : TEXCOORD9;
            };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 p = TransformObjectToWorld(v.positionOS.xyz);
                o.positionCS = TvSnap(TransformWorldToHClip(p));
                o.view = float4(p - GetCameraPositionWS(), v.e.w);
                o.q = v.q;
                o.x = float4(v.normalOS, v.tangentOS.w);
                o.y = float4(v.tangentOS.xyz, v.e.z);
                o.l = float4(v.color.rgb * 2.0, v.e.x + v.e.y * 4096.0);
                o.s = v.s;
                o.a = v.a;
                o.b = v.b;
                o.c = v.c;
                o.d = v.d;
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float row = floor(i.l.w / 4096.0);
                vW = i.view.xyz; vQ = i.q.xy; fZ = float3(i.q.zw, i.x.w); fX = i.x.xyz; fY = i.y.xyz; fL = i.l.rgb; fS = i.s; fA = i.a; fB = i.b; fC = i.c; fD = i.d; fE = float4(i.l.w - row * 4096.0, row, i.y.w, i.view.w);
                return half4(ImagoToLinear(TvShade()), 1.0);
            }
            ENDHLSL
        }

        // Нужны, если в настройках URP включены depth prepass / depth priming / SSAO.
        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ZWrite On
            ColorMask R
            Cull Off

            HLSLPROGRAM
            #pragma vertex dvert
            #pragma fragment dfrag

            struct DA { float4 positionOS : POSITION; };
            struct DV { float4 positionCS : SV_POSITION; };

            DV dvert(DA v) { DV o; o.positionCS = TvSnap(TransformWorldToHClip(TransformObjectToWorld(v.positionOS.xyz))); return o; }
            half4 dfrag(DV i) : SV_Target { return half4(i.positionCS.z, 0.0, 0.0, 0.0); }
            ENDHLSL
        }

        Pass
        {
            Name "DepthNormals"
            Tags { "LightMode"="DepthNormals" }
            ZWrite On
            Cull Off

            HLSLPROGRAM
            #pragma vertex nvert
            #pragma fragment nfrag

            struct NA { float4 positionOS : POSITION; float3 normalOS : NORMAL; float4 tangentOS : TANGENT; };
            struct NV { float4 positionCS : SV_POSITION; float3 normalWS : TEXCOORD0; };

            NV nvert(NA v) { NV o; o.positionCS = TvSnap(TransformWorldToHClip(TransformObjectToWorld(v.positionOS.xyz))); o.normalWS = cross(v.tangentOS.xyz, v.normalOS); return o; }
            half4 nfrag(NV i) : SV_Target { return half4(normalize(i.normalWS), 0.0); }
            ENDHLSL
        }
    }

    FallBack Off
}
