// IMAGO — шейдер Агнца: тот же ретро-свет, что у мира, плюс трещины с мясом у плеч и бёдер.
// uv2.x — маска шва (1 у сустава, 0 дальше), uv2.y — номер сустава (0 плечо R, 1 плечо L, 2 бедро R, 3 бедро L).
// _Open — насколько раскрыт каждый сустав (0..1), выставляет AgnecAnimator каждый кадр.
// Альфа _FleshTex — расстояние до трещины: мясо видно там, где оно меньше ширины трещины.
// _Hurt 0..1 — насколько ранен: по мрамору идут трещины с мясом и потёки крови. _Fx — вспышка от попадания, ярость, оглушение.
// Весь расчёт — в цветах «как на экране» (sRGB), в точности как js/game/enemy-view.js: так статуи такие же, как в приложении; в цвета проекта переводим в конце.
// TEXCOORD2 — точка тела в покое: рисунок ран держится за тело, а не плывёт при движении.
Shader "IMAGO/Agnec"
{
    Properties
    {
        _MainTex ("Atlas", 2D) = "white" {}
        _Color ("Tint", Color) = (1,1,1,1)
        _EmissionStrength ("Emission From Alpha", Float) = 2
        _RealtimeLight ("Realtime Light (0/1)", Float) = 0
        _LightMix ("Realtime Light Mix", Range(0,1)) = 1
        _FlatLevel ("Flat Light Level", Float) = 1
        _FleshTex ("Flesh (A = crack distance)", 2D) = "black" {}
        _Open ("Joint Open (R arm, L arm, R leg, L leg)", Vector) = (0,0,0,0)
        _CrackWidth ("Max Crack Width", Float) = 0.3125
        _Hurt ("Wounded (0..1)", Float) = 0
        _Fx ("Hit Flash, Rage, Stun", Vector) = (0,0,0,0)
        _Stone ("Plain Stone (0/1)", Float) = 0
        _Born ("Fresh From The Rift (0..1)", Float) = 0
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        TEXTURE2D(_MainTex);
        SAMPLER(sampler_MainTex);
        TEXTURE2D(_FleshTex);
        SAMPLER(sampler_FleshTex);

        CBUFFER_START(UnityPerMaterial)
            float4 _MainTex_ST;
            half4 _Color;
            half _EmissionStrength;
            half _RealtimeLight;
            half _LightMix;
            half _FlatLevel;
            float4 _Open;
            float _CrackWidth;
            float _Hurt;
            float4 _Fx;
            float _Born;
            float _Stone;
        CBUFFER_END

        // Глобальные значения выставляются из скриптов (RetroCamera, Palette).
        float _ImagoSnap;
        half4 _ImagoAmbSky;
        half4 _ImagoAmbGround;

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

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
                float2 uv2        : TEXCOORD1;
                float3 rest       : TEXCOORD2;
                half4  color      : COLOR;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv         : TEXCOORD0;
                half4  light      : TEXCOORD1;
                float3 viewWS     : TEXCOORD4;
                float2 seam       : TEXCOORD3;
                float3 rest       : TEXCOORD5;
                float3 normalWS   : TEXCOORD6;
                float  sun        : TEXCOORD7;
                float3 tint       : TEXCOORD8;
            };

            float h3(float3 p) { p = frac(p * 0.3183 + float3(0.1, 0.23, 0.37)); p *= 17.0; return frac(p.x * p.y * p.z * (p.x + p.y + p.z)); }
            float n3(float3 x)
            {
                float3 i = floor(x), f = frac(x);
                f = f * f * (3.0 - 2.0 * f);
                return lerp(lerp(lerp(h3(i), h3(i + float3(1.0, 0.0, 0.0)), f.x), lerp(h3(i + float3(0.0, 1.0, 0.0)), h3(i + float3(1.0, 1.0, 0.0)), f.x), f.y),
                            lerp(lerp(h3(i + float3(0.0, 0.0, 1.0)), h3(i + float3(1.0, 0.0, 1.0)), f.x), lerp(h3(i + float3(0.0, 1.0, 1.0)), h3(i + float3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
            }

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 posWS = TransformObjectToWorld(v.positionOS.xyz);
                float4 cs = TransformWorldToHClip(posWS);
                o.viewWS = posWS - GetCameraPositionWS();
                o.positionCS = ImagoSnap(cs);

                float3 L = v.color.rgb;                          // свет — «как на экране», множитель рисунка
                o.sun = ImagoCity(posWS + _ImagoSun * 0.4);      // дома закрывают закат — в их тени статуя темнее
                if (_RealtimeLight > 0.5)
                {
                    float3 nWS = TransformObjectToWorldNormal(v.normalOS);
                    float ndl = saturate(dot(nWS, _ImagoSun)) * o.sun, up = nWS.y * 0.5 + 0.5;
                    if (_Stone > 0.5) L *= lerp(float3(0.42, 0.36, 0.33), float3(0.62, 0.64, 0.72), up) + _ImagoSunC * 0.9 * ndl;      // стена мага, камни
                    else
                    {
                        // _LightMix < 1: свет «нарисован» в текстуре, сцена лишь слегка его подкрашивает
                        float3 lit = lerp(_ImagoAmbGround.rgb, _ImagoAmbSky.rgb, up) * 1.15 + _ImagoSunC * 1.25 * ndl;
                        L *= lerp(float3(_FlatLevel, _FlatLevel, _FlatLevel), lit, _LightMix);
                    }
                }
                o.light = half4(L * ImagoToScreen(_Color.rgb), 1.0);
                o.tint = v.color.rgb;
                o.uv = TRANSFORM_TEX(v.uv, _MainTex);
                o.seam = v.uv2;
                o.rest = v.rest;
                o.normalWS = TransformObjectToWorldNormal(v.normalOS);
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float3 posWS = i.viewWS + GetCameraPositionWS(), n = normalize(i.normalWS), e = normalize(-i.viewWS);
                float3 L = i.light.rgb + ImagoLive(posWS, n) * i.tint * (_Stone > 0.5 ? 1.0 : 0.9);      // вспышки боя
                float3 c = ImagoToScreen(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).rgb) * L;
                if (_ImagoShK.y > 0.5)                           // тень от соседа и от собственной руки
                {
                    float nl = dot(n, _ImagoSun);
                    if (nl > 0.0 && i.sun > 0.01) c *= lerp(float3(1.0, 1.0, 1.0), float3(0.62, 0.66, 0.76), (1.0 - ImagoLiveSun(posWS + n * 0.05)) * smoothstep(0.0, 0.2, nl) * i.sun);
                }
                float j = i.seam.y;
                float op = j < 0.5 ? _Open.x : (j < 1.5 ? _Open.y : (j < 2.5 ? _Open.z : _Open.w));
                float cw = i.seam.x * op * _CrackWidth;
                if (_Hurt > 0.01 && _CrackWidth > 0.001) cw = max(cw, smoothstep(0.62 - 0.5 * _Hurt, 0.9 - 0.45 * _Hurt, n3(i.rest * 5.0 + 3.0)) * (0.05 + 0.20 * _Hurt));
                if (cw > 0.03)      // тоньше видимой ширины щель не рисуем — иначе рваные «провода»
                {
                    float4 fl = SAMPLE_TEXTURE2D(_FleshTex, sampler_FleshTex, i.uv);
                    float fade = saturate((cw - 0.03) / 0.05), edge = 1.0 - fade * 0.45 * (1.0 - saturate((fl.a - cw) / 0.08));
                    c = fl.a < cw ? ImagoToScreen(fl.rgb) * L * 1.05 : c * edge;
                }
                if (_Hurt > 0.01)    // кровь на мраморе: потёки сверху вниз, чем сильнее ранен — тем больше
                {
                    float k = n3(i.rest * 2.7 + 5.0) * 0.65 + n3(i.rest * 6.5) * 0.35;
                    float st = n3(float3(i.rest.x * 26.0, i.rest.y * 2.4, i.rest.z * 26.0) + 11.0) * 0.7 + n3(float3(i.rest.x * 60.0, i.rest.y * 5.0, i.rest.z * 60.0)) * 0.3;
                    float w = smoothstep(0.80 - 0.34 * _Hurt, 0.95 - 0.34 * _Hurt, k), m = smoothstep(0.66 - 0.34 * w, 0.72 - 0.30 * w, st) * smoothstep(0.02, 0.25, w);
                    c = lerp(c, float3(0.30, 0.014, 0.012) * L * (0.85 + 0.5 * st), m * 0.9);
                    c += m * pow(max(dot(normalize(e + _ImagoSun), n), 0.0), 24.0) * float3(0.50, 0.42, 0.40);
                }
                float rm = 1.0 - abs(dot(n, e)), rim = rm * rm;
                c = lerp(c, float3(1.0, 0.10, 0.05) * (0.35 + 0.9 * dot(c, float3(0.33, 0.33, 0.33))), _Fx.y * 0.42) + float3(1.0, 0.08, 0.03) * rim * _Fx.y * 0.7;      // ярость
                c = lerp(c, float3(1.0, 0.86, 0.80), _Fx.x * 0.55) + float3(0.62, 0.20, 0.95) * rim * _Fx.z;      // попадание; оглушение
                if (_Born > 0.004)   // только что из провала: мрамор раскалён докрасна и остывает пятнами
                {
                    float b = _Born, k = n3(i.rest * 6.0 + 2.0) * 0.62 + n3(i.rest * 15.0) * 0.38 + 0.12, at = 1.05 - b * 1.15;
                    float h = smoothstep(at, at + 0.40, k), ed = smoothstep(0.10, 0.0, abs(k - at)) * smoothstep(0.0, 0.2, b);
                    float3 g = lerp(float3(0.80, 0.045, 0.012), float3(1.20, 0.46, 0.13), h * b);
                    c = lerp(c, g * (0.35 + 0.95 * dot(c, float3(0.33, 0.33, 0.33)) + 0.5 * h * (0.4 + n3(i.rest * 9.0 + 7.0))), saturate(max(h, b * 0.55) * 1.1) * smoothstep(0.0, 0.25, b)) + float3(1.2, 0.32, 0.08) * (ed * 0.8 + rim * b * 0.9);
                }
                // смог между глазом и точкой — тот же, что у неба
                float3 t, a = ImagoAirTint(i.viewWS, length(i.viewWS), t);
                return half4(ImagoToLinear(c * t + a * (1.0 - t)), 1.0);
            }
            ENDHLSL
        }

        // Тень от солнца: её бросают враги (дома — нет, их свет уже запечён)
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

            struct SA { float4 positionOS : POSITION; float3 normalOS : NORMAL; };
            struct SV { float4 positionCS : SV_POSITION; };

            SV svert(SA v)
            {
                SV o;
                float3 p = TransformObjectToWorld(v.positionOS.xyz), n = TransformObjectToWorldNormal(v.normalOS);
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

        // Нужны, если в настройках URP включены depth prepass / depth priming / SSAO.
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

            struct DA { float4 positionOS : POSITION; };
            struct DV { float4 positionCS : SV_POSITION; };

            DV dvert(DA v)
            {
                DV o;
                o.positionCS = ImagoSnap(TransformObjectToHClip(v.positionOS.xyz));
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

            struct NA { float4 positionOS : POSITION; float3 normalOS : NORMAL; };
            struct NV { float4 positionCS : SV_POSITION; float3 normalWS : TEXCOORD0; };

            NV nvert(NA v)
            {
                NV o;
                o.positionCS = ImagoSnap(TransformObjectToHClip(v.positionOS.xyz));
                o.normalWS = TransformObjectToWorldNormal(v.normalOS);
                return o;
            }

            half4 nfrag(NV i) : SV_Target { return half4(normalize(i.normalWS), 0.0); }
            ENDHLSL
        }
    }

    FallBack Off
}
