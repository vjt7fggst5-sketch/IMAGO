// IMAGO — шейдер героя. Мир — как у врагов: рисованный металл плюс живой свет солнца и неба, холодный блик на гранях.
// _ViewModel = 1 — руки и миниганы от первого лица: свой угол обзора (_ImagoVmScale из HeroView) и своя глубина,
// поэтому они не растягиваются на скорости и не проваливаются в стены.
// uv2.x — где металл краснеет от нагрева (_Heat 0..1). _ClipZ > 0 — цепь: звенья дальше этой длины не рисуются.
Shader "IMAGO/Hero"
{
    Properties
    {
        _MainTex ("Atlas", 2D) = "white" {}
        _Color ("Tint", Color) = (1,1,1,1)
        _EmissionStrength ("Emission From Alpha", Float) = 2
        _RealtimeLight ("Realtime Light (0/1)", Float) = 0
        _LightMix ("Realtime Light Mix", Range(0,1)) = 1
        _FlatLevel ("Flat Light Level", Float) = 1
        _Spec ("Metal Highlight", Float) = 0.35
        _Heat ("Heat (0..1)", Float) = 0
        _ViewModel ("First Person (0/1)", Float) = 0
        _ClipZ ("Chain Length (object Z)", Float) = 0
        _Wave ("Chain Wave", Float) = 0
        [HideInInspector] _Cull ("Cull", Float) = 2
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        TEXTURE2D(_MainTex);
        SAMPLER(sampler_MainTex);

        CBUFFER_START(UnityPerMaterial)
            float4 _MainTex_ST;
            half4 _Color;
            half _EmissionStrength;
            half _RealtimeLight;
            half _LightMix;
            half _FlatLevel;
            half _Spec;
            half _Heat;
            float _ViewModel;
            float _ClipZ;
            float _Wave;
        CBUFFER_END

        // Глобальные значения выставляются из скриптов (RetroCamera, Palette).
        float _ImagoSnap;
        half4 _ImagoAmbSky;
        half4 _ImagoAmbGround;
        float _ImagoVmScale;

        // цепь в полёте чуть волнится; концы стоят на месте
        float3 HeroObject(float3 p)
        {
            if (_ClipZ > 0.0 && _Wave > 0.0)
            {
                float k = saturate(p.z / _ClipZ), e = sin(k * 3.14159) * _Wave;
                p.x += sin(p.z * 2.1 + _Time.y * 38.0) * e;
                p.y += cos(p.z * 1.7 + _Time.y * 31.0) * e * 0.8;
            }
            return p;
        }

        // руки от первого лица: свой угол обзора и глубина ближе всего мира
        float4 HeroClip(float4 cs)
        {
            if (_ViewModel > 0.5)
            {
                cs.xy *= max(_ImagoVmScale, 0.1);
            #if UNITY_REVERSED_Z
                cs.z = cs.w - 0.4 * (cs.w - 0.035);
            #else
                cs.z = -cs.w + 0.8 * (cs.w - 0.035);
            #endif
            }
            return cs;
        }

        // Дрожание вершин в духе PS1: позиция привязывается к сетке пикселей экрана.
        float4 ImagoSnap(float4 cs)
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
            Cull [_Cull]
            ZWrite On

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
                float2 uv2        : TEXCOORD1;
                half4  color      : COLOR;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv         : TEXCOORD0;
                half4  light      : TEXCOORD1;
                float3 viewWS     : TEXCOORD4;
                float3 extra      : TEXCOORD3;   // нагрев, блик, z вдоль цепи
            };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 posWS = TransformObjectToWorld(HeroObject(v.positionOS.xyz));
                float4 cs = TransformWorldToHClip(posWS);
                o.viewWS = posWS - GetCameraPositionWS();
                o.positionCS = _ViewModel > 0.5 ? HeroClip(cs) : ImagoSnap(cs);

                float3 L = v.color.rgb;                              // свет — «как на экране», множитель рисунка (как HERO_VERT в js/map/hero-view.js)
                float spec = 0.0;
                if (_RealtimeLight > 0.5)
                {
                    float3 nWS = normalize(TransformObjectToWorldNormal(v.normalOS)), e = normalize(-o.viewWS);
                    float3 lit = lerp(_ImagoAmbGround.rgb, _ImagoAmbSky.rgb, nWS.y * 0.5 + 0.5) + _ImagoSunC * 1.25 * saturate(dot(nWS, _ImagoSun));
                    // _LightMix < 1: свет «нарисован» в текстуре, сцена лишь слегка его подкрашивает
                    L *= lerp(float3(_FlatLevel, _FlatLevel, _FlatLevel), lit, _LightMix);
                    // холодный блик: от солнца и от светлого неба сверху
                    spec = (pow(saturate(dot(nWS, normalize(e + _ImagoSun))), 14.0) * 0.55
                          + pow(saturate(dot(nWS, normalize(e + float3(0.0, 1.0, 0.0)))), 10.0) * 0.22) * _Spec;
                }
                o.light = half4(L * ImagoToScreen(_Color.rgb), 1.0);
                o.uv = TRANSFORM_TEX(v.uv, _MainTex);
                o.extra = float3(v.uv2.x, spec, v.positionOS.z);
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                if (_ClipZ > 0.0) clip(_ClipZ - i.extra.z);
                float3 t = ImagoToScreen(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).rgb);
                float3 c = t * i.light.rgb + float3(0.80, 0.90, 1.05) * i.extra.y * (0.35 + 1.6 * t.g);
                // нагрев: сначала тёмно-красный, потом оранжевый, у дул почти жёлтый
                float h = saturate(_Heat * i.extra.x * 1.25), hot = smoothstep(0.28, 1.0, h);
                c = c * (1.0 - 0.45 * hot) + float3(smoothstep(0.28, 0.75, h) * 0.95, smoothstep(0.45, 1.0, h) * 0.42, smoothstep(0.8, 1.0, h) * 0.12) * (0.12 + 1.5 * t.r);
                c += t * _ImagoLAmb.rgb * 0.8 * _RealtimeLight;      // вспышки боя
                float3 k, a = ImagoAirTint(i.viewWS, length(i.viewWS), k);      // смог — тот же, что у неба
                return half4(ImagoToLinear(c * k + a * (1.0 - k)), 1.0);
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
            Cull [_Cull]

            HLSLPROGRAM
            #pragma vertex dvert
            #pragma fragment dfrag

            struct DA { float4 positionOS : POSITION; };
            struct DV { float4 positionCS : SV_POSITION; float z : TEXCOORD0; };

            DV dvert(DA v)
            {
                DV o;
                float4 cs = TransformObjectToHClip(HeroObject(v.positionOS.xyz));
                o.positionCS = _ViewModel > 0.5 ? HeroClip(cs) : ImagoSnap(cs);
                o.z = v.positionOS.z;
                return o;
            }

            half4 dfrag(DV i) : SV_Target { if (_ClipZ > 0.0) clip(_ClipZ - i.z); return half4(i.positionCS.z, 0.0, 0.0, 0.0); }
            ENDHLSL
        }

        Pass
        {
            Name "DepthNormals"
            Tags { "LightMode"="DepthNormals" }
            ZWrite On
            Cull Back

            HLSLPROGRAM
            #pragma vertex nvert
            #pragma fragment nfrag

            struct NA { float4 positionOS : POSITION; float3 normalOS : NORMAL; };
            struct NV { float4 positionCS : SV_POSITION; float3 normalWS : TEXCOORD0; float z : TEXCOORD1; };

            NV nvert(NA v)
            {
                NV o;
                float4 cs = TransformObjectToHClip(HeroObject(v.positionOS.xyz));
                o.positionCS = _ViewModel > 0.5 ? HeroClip(cs) : ImagoSnap(cs);
                o.z = v.positionOS.z;
                o.normalWS = TransformObjectToWorldNormal(v.normalOS);
                return o;
            }

            half4 nfrag(NV i) : SV_Target { if (_ClipZ > 0.0) clip(_ClipZ - i.z); return half4(normalize(i.normalWS), 0.0); }
            ENDHLSL
        }
    }

    FallBack Off
}
