// IMAGO — мясо головы Пастыря под скорлупой: пучки мышц с бороздами и жилами, мокрый блеск. Тот же расчёт — js/game/head-flesh.js; меняешь здесь — поменяй и там.
// Рисунок — Resources/Hive/head_flesh.bytes (собирает /home/claude/hive/head/flesh.py): верхняя половина — цвет, нижняя — высота (R) и блеск (G).
// Сетка — шар: NORMAL — направление из середины, uv2.x — радиус, TANGENT.xyz — гладкая нормаль (считает HiveMind). Вершины двигает видеокарта: шар дышит, в проломах вспухает (_Open), без скорлупы раздут целиком (_All).
Shader "IMAGO/HeadFlesh"
{
    Properties
    {
        _MainTex ("Flesh (top — colour, bottom — height, gloss)", 2D) = "white" {}
        _Open ("Chunks Open", Vector) = (0,0,0,0)
        _All ("Shell Gone (0..1)", Float) = 0
        _In ("Radius Under Shell", Float) = 0.83
        _T ("Clock", Float) = 0
        _C ("Ball Center", Vector) = (0,0.21,0.04,0)
        _D0 ("Chunk 0", Vector) = (0,1,0,0)
        _D1 ("Chunk 1", Vector) = (0,1,0,0)
        _D2 ("Chunk 2", Vector) = (0,1,0,0)
        _Fx ("Hit Flash", Vector) = (0,0,0,0)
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
            float4 _Open;
            float4 _C;
            float4 _D0;
            float4 _D1;
            float4 _D2;
            float4 _Fx;
            float _All;
            float _In;
            float _T;
        CBUFFER_END

        struct Ball
        {
            float4 positionOS : POSITION;
            float3 normalOS   : NORMAL;
            float4 tangentOS  : TANGENT;
            float2 uv         : TEXCOORD0;
            float2 uv2        : TEXCOORD1;
        };

        // место вершины сейчас; pulse — толчок крови 0…1
        float3 BallPoint(Ball v, out float pulse)
        {
            float3 d = normalize(v.normalOS), m = float3(-d.x, d.y, d.z);      // m — в осях приложения: x зеркален
            float ex = saturate(_Open.x * smoothstep(0.80, 0.97, dot(d, _D0.xyz)) + _Open.y * smoothstep(0.80, 0.97, dot(d, _D1.xyz)) + _Open.z * smoothstep(0.80, 0.97, dot(d, _D2.xyz)));
            float e = max(ex, _All);
            float w1 = sin(_T * 5.0 + dot(m, float3(3.1, 2.3, 1.7)) * 2.5), w2 = sin(_T * 2.3 + dot(m, float3(-1.3, 2.9, 0.7)) * 3.0);
            float f = lerp(_In + (0.975 - _In) * ex, 1.02, _All) + (0.6 * w1 + 0.4 * w2) * (0.008 + 0.03 * e);
            pulse = 0.5 + 0.5 * w1;
            return _C.xyz + d * v.uv2.x * f;
        }
        ENDHLSL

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
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"
            #include "ImagoShadow.hlsl"

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv         : TEXCOORD0;
                float3 viewWS     : TEXCOORD1;
                float3 nWS        : TEXCOORD2;
                float3 tWS        : TEXCOORD3;
                float3 bWS        : TEXCOORD4;
                float3 fx         : TEXCOORD5;      // толчок крови, ширина круга на этой широте, солнце
            };

            Varyings vert(Ball v)
            {
                Varyings o;
                float pulse;
                float3 d = normalize(v.normalOS), posWS = TransformObjectToWorld(BallPoint(v, pulse));
                float s = max(sqrt(1.0 - d.y * d.y), 0.08);
                o.positionCS = TransformWorldToHClip(posWS);
                o.viewWS = posWS - GetCameraPositionWS();
                o.nWS = TransformObjectToWorldNormal(v.tangentOS.xyz);
                o.tWS = TransformObjectToWorldDir(float3(-d.z, 0.0, d.x) / s);      // куда растёт u
                o.bWS = TransformObjectToWorldDir((d * d.y - float3(0.0, 1.0, 0.0)) / s);
                o.uv = float2(v.uv.x, v.uv.y * 2.0);
                o.fx = float3(pulse, s, ImagoCity(posWS + _ImagoSun * 0.4));
                return o;
            }

            // верх картинки в Unity — v = 1
            float2 At(float2 p, float low) { return float2(p.x, 1.0 - 0.5 * low - clamp(p.y, 0.003, 0.997) * 0.5); }
            float Hgt(float2 p) { return SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, At(p, 1.0)).r; }

            half4 frag(Varyings i) : SV_Target
            {
                float2 e = float2(1.0 / 1024.0, 1.0 / 512.0), hg = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, At(i.uv, 1.0)).rg;
                float3 a = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, At(i.uv, 0.0)).rgb, posWS = i.viewWS + GetCameraPositionWS(), n0 = normalize(i.nWS);
                float gx = (Hgt(i.uv + float2(e.x, 0.0)) - Hgt(i.uv - float2(e.x, 0.0))) * 3.0 / i.fx.y, gy = (Hgt(i.uv + float2(0.0, e.y)) - Hgt(i.uv - float2(0.0, e.y))) * 3.0;
                float3 n = normalize(n0 - normalize(i.tWS) * gx - normalize(i.bWS) * gy), v = normalize(i.viewWS), r = reflect(v, n);
                float cav = lerp(0.50, 1.0, smoothstep(0.10, 0.62, hg.r)), nv = saturate(-dot(n, v)), q = 1.0 - nv, fr = 0.055 + 0.62 * q * q * q * q;
                float3 lo = float3(0.38, 0.31, 0.29), hi = float3(0.70, 0.73, 0.84), sunC = _ImagoSunC * i.fx.z, add = ImagoLive(posWS, n0);
                if (_ImagoShK.y > 0.5 && dot(n0, _ImagoSun) > 0.0 && i.fx.z > 0.01) sunC *= lerp(0.35, 1.0, ImagoLiveSun(posWS + n0 * 0.05));
                float3 L = lerp(lo, hi, n.y * 0.5 + 0.5) + sunC * (1.25 * max(dot(n, _ImagoSun), 0.0)) + add * 0.6;
                float3 c = a * L * cav * (0.92 + 0.20 * i.fx.x) * 1.10 + float3(0.085, 0.008, 0.007) * (q * q * cav);      // край просвечивает красным
                float sp = pow(max(dot(r, _ImagoSun), 0.0), 32.0);                                                           // мокрое: небо и солнце в бликах
                c += (lerp(lo, hi * 1.15, smoothstep(-0.15, 0.55, r.y)) * fr + sunC * sp * 0.9 + add * 0.12) * (hg.g * cav);
                c = lerp(c, float3(1.0, 0.7, 0.62), _Fx.x * 0.4);
                float3 t, w = ImagoAirTint(i.viewWS, length(i.viewWS), t);
                return half4(ImagoToLinear(c * t + w * (1.0 - t)), 1.0);
            }
            ENDHLSL
        }

        Pass
        {
            Name "ShadowCaster"
            Tags { "LightMode"="ShadowCaster" }
            ZWrite On
            ZTest LEqual
            ColorMask 0
            Cull Off

            HLSLPROGRAM
            #pragma vertex svert
            #pragma fragment sfrag
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            float3 _LightDirection;

            struct SV { float4 positionCS : SV_POSITION; };

            SV svert(Ball v)
            {
                SV o;
                float pulse;
                float3 p = TransformObjectToWorld(BallPoint(v, pulse)), n = TransformObjectToWorldNormal(v.normalOS);
                o.positionCS = TransformWorldToHClip(ApplyShadowBias(p, n, _LightDirection));
            #if UNITY_REVERSED_Z
                o.positionCS.z = min(o.positionCS.z, UNITY_NEAR_CLIP_VALUE);
            #else
                o.positionCS.z = max(o.positionCS.z, UNITY_NEAR_CLIP_VALUE);
            #endif
                return o;
            }

            half4 sfrag(SV i) : SV_Target { return 0; }
            ENDHLSL
        }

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

            struct DV { float4 positionCS : SV_POSITION; };

            DV dvert(Ball v)
            {
                DV o;
                float pulse;
                o.positionCS = TransformObjectToHClip(BallPoint(v, pulse));
                return o;
            }

            half4 dfrag(DV i) : SV_Target { return half4(i.positionCS.z, 0.0, 0.0, 0.0); }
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

            struct NV { float4 positionCS : SV_POSITION; float3 normalWS : TEXCOORD0; };

            NV nvert(Ball v)
            {
                NV o;
                float pulse;
                o.positionCS = TransformObjectToHClip(BallPoint(v, pulse));
                o.normalWS = TransformObjectToWorldNormal(v.tangentOS.xyz);
                return o;
            }

            half4 nfrag(NV i) : SV_Target { return half4(normalize(i.normalWS), 0.0); }
            ENDHLSL
        }
    }

    FallBack Off
}
