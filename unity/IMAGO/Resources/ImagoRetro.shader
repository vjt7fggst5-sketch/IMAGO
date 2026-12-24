// IMAGO — основной ретро-шейдер мира (URP).
// Свет "запечён" в цвет вершин (как в играх конца 90-х), текстура без сглаживания,
// альфа-канал текстуры = маска свечения (горящие окна, неон, фонари).
// Для движущихся объектов (враги) включается _RealtimeLight: солнце + небесный свет по вершинам.
Shader "IMAGO/Retro"
{
    Properties
    {
        _MainTex ("Atlas", 2D) = "white" {}
        _EmisTex ("Emission Mask", 2D) = "black" {}
        _EmisFromTex ("Use Emission Mask (0/1)", Float) = 0
        _Cutout ("Holes From Mask Green (0/1)", Float) = 0
        _Color ("Tint", Color) = (1,1,1,1)
        _EmissionStrength ("Emission From Alpha", Float) = 2
        _RealtimeLight ("Realtime Light (0/1)", Float) = 0
        _LightMix ("Realtime Light Mix", Range(0,1)) = 1
        _FlatLevel ("Flat Light Level", Float) = 1
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        TEXTURE2D(_MainTex);
        SAMPLER(sampler_MainTex);
        TEXTURE2D(_EmisTex);
        SAMPLER(sampler_EmisTex);

        CBUFFER_START(UnityPerMaterial)
            float4 _MainTex_ST;
            half4 _Color;
            half _EmissionStrength;
            half _EmisFromTex;
            half _Cutout;
            half _RealtimeLight;
            half _LightMix;
            half _FlatLevel;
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

            TEXTURE2D(_ImagoGrain);         // мелкий рисунок поверхности вблизи (Tex.GrainNoise)
            SAMPLER(sampler_ImagoGrain);
            float _ImagoGrainOff;           // 1 — зерно выключено в настройках
            TEXTURE2D(_ImagoLamps);         // 1024 × 1: горит ли лампа (1 — да, 0,5 — мигает, 0 — разбита)
            SAMPLER(sampler_ImagoLamps);

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
                float2 lamp       : TEXCOORD1;       // номер лампы + 1; 0 — не лампа (City.cs)
                half4  color      : COLOR;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv         : TEXCOORD0;
                half4  light      : TEXCOORD1;
                float3 viewWS     : TEXCOORD4;
            };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 posWS = TransformObjectToWorld(v.positionOS.xyz);
                float4 cs = TransformWorldToHClip(posWS);
                o.viewWS = posWS - GetCameraPositionWS();
                o.positionCS = ImagoSnap(cs);

                half3 lightCol = v.color.rgb;
                if (_RealtimeLight > 0.5)
                {
                    float3 nWS = TransformObjectToWorldNormal(v.normalOS);
                    Light mainLight = GetMainLight();
                    half ndl = saturate(dot(nWS, mainLight.direction));
                    half3 amb = lerp(_ImagoAmbGround.rgb, _ImagoAmbSky.rgb, nWS.y * 0.5 + 0.5);
                    half3 lit = amb + mainLight.color * ndl;
                    // _LightMix < 1: свет «нарисован» в текстуре, сцена лишь слегка его подкрашивает
                    lightCol = lerp(half3(_FlatLevel, _FlatLevel, _FlatLevel), lit, _LightMix) * v.color.rgb;
                }
                o.light = half4(lightCol * _Color.rgb, 1.0);
                if (v.lamp.x > 0.5) o.light.a = SAMPLE_TEXTURE2D_LOD(_ImagoLamps, sampler_ImagoLamps, float2((floor(v.lamp.x + 0.5) + 0.5) / 1024.0, 0.5), 0.0).r;
                o.uv = TRANSFORM_TEX(v.uv, _MainTex);
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                half4 tex = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv);
                half3 mask = SAMPLE_TEXTURE2D(_EmisTex, sampler_EmisTex, i.uv).rgb;
                if (_Cutout > 0.5) clip(0.62 - mask.g);                // дыры решёток
                half glow = _EmisFromTex > 0.5 ? mask.r : tex.a;
                float3 n = normalize(cross(ddy(i.viewWS), ddx(i.viewWS))), p = i.viewWS + GetCameraPositionWS();
                if (dot(n, i.viewWS) > 0.0) n = -n;
                // всё считаем «как на экране», ровно как приложение (js/map/map.js), и только в конце переводим в цвета проекта:
                // иначе слабый отсвет маски — край окна, дальний мип — в линейном проекте вспыхивал бы белой ниткой
                float dist = length(i.viewWS);
                float3 t = ImagoToScreen(tex.rgb), vl = ImagoToScreen(i.light.rgb), lv = ImagoLive(p, n) * 1.25, lt = vl + lv;
                float on = 1.0;
                if (_EmisFromTex > 0.5)
                {
                    if (i.light.a < 0.9)                                    // разбитая лампа мигает и гаснет, остаются серые мёртвые трубки
                    {
                        float2 cell = floor(p.xz * float2(0.5, -0.5));
                        on = i.light.a < 0.1 ? 0.0 : step(0.45, frac(sin(floor(_Time.y * 24.0) + cell.x + cell.y) * 43.7));
                        float k = smoothstep(0.03, 0.25, glow) * (1.0 - on);
                        float3 grey = dot(t, float3(0.33, 0.33, 0.33)) * float3(1.0, 1.0, 1.0);
                        t = lerp(t, lerp(grey, t, 0.22) * 0.30, k);
                        lt = lerp(lt, min(lt, 0.62), k);
                    }
                    if (dist < 15.0 && glow < 0.2 && _ImagoGrainOff < 0.5)      // вблизи — зерно, царапины и поры: размер в метрах
                    {
                        float3 a = abs(n);
                        float2 q = a.y > a.x && a.y > a.z ? p.xz : (a.x > a.z ? p.zy : p.xy);
                        float g = SAMPLE_TEXTURE2D(_ImagoGrain, sampler_ImagoGrain, q * 0.83).r * 0.55 + SAMPLE_TEXTURE2D(_ImagoGrain, sampler_ImagoGrain, q.yx * 2.9).g * 0.45;
                        t *= 1.0 + (g - 0.5) * 0.85 * smoothstep(15.0, 2.5, dist);
                    }
                    if (n.y > 0.94 && i.uv.y > 0.9 && i.uv.x < 0.375)       // асфальт: сырой после дождя, в низинах лужи (сами отражения — ImagoPuddle)
                    {
                        float2 w = ImagoWetness(p);
                        t *= 1.32 * lerp(1.0, 0.80, w.y) * lerp(1.0, 0.62, w.x);
                    }
                    float nl = dot(n, _ImagoSun);
                    if (_ImagoShK.y > 0.5 && dist < 95.0 && nl > 0.02)      // тень живых — только там, куда солнце и правда светит; остаётся свет неба
                    {
                        float shd = ImagoLiveSun(p);
                        if (shd < 0.995)
                        {
                            float3 dark = pow(float3(0.27, 0.32, 0.43), max(_ImagoShK.z, 0.01));
                            float a = (1.0 - shd) * smoothstep(0.02, 0.14, nl) * ImagoCity(p + n * 0.14) * smoothstep(0.16, 0.42, max(vl.r, max(vl.g, vl.b)));
                            float3 k = lerp(float3(1.0, 1.0, 1.0), dark, a);
                            lt = vl * k + lv * (0.55 + 0.45 * k);
                        }
                    }
                }
                // лампы карты (маска = 1) светят своим цветом, окна и вывески — рисунком
                float3 col = (_EmisFromTex > 0.5 && glow > 0.965) ? t * vl * lerp(0.085, 1.35, on) : t * (lt + glow * _EmissionStrength * on);
                // смог между глазом и точкой — тот же, что у неба
                float3 through, air = ImagoAirTint(i.viewWS, dist, through);
                col = col * through + air * (1.0 - through);
                if (glow < 0.2) col = min(col, 1.0 + lv * 0.3);             // стена сама не светится
                return half4(ImagoToLinear(col), 1.0);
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
            Cull Back

            HLSLPROGRAM
            #pragma vertex dvert
            #pragma fragment dfrag

            struct DA { float4 positionOS : POSITION; float2 uv : TEXCOORD0; };
            struct DV { float4 positionCS : SV_POSITION; float2 uv : TEXCOORD0; };

            DV dvert(DA v)
            {
                DV o;
                o.positionCS = ImagoSnap(TransformObjectToHClip(v.positionOS.xyz));
                o.uv = v.uv;
                return o;
            }

            half4 dfrag(DV i) : SV_Target
            {
                if (_Cutout > 0.5) clip(0.62 - SAMPLE_TEXTURE2D(_EmisTex, sampler_EmisTex, i.uv).g);
                return half4(i.positionCS.z, 0.0, 0.0, 0.0);
            }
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

            struct NA { float4 positionOS : POSITION; float3 normalOS : NORMAL; float2 uv : TEXCOORD0; };
            struct NV { float4 positionCS : SV_POSITION; float3 normalWS : TEXCOORD0; float2 uv : TEXCOORD1; };

            NV nvert(NA v)
            {
                NV o;
                o.positionCS = ImagoSnap(TransformObjectToHClip(v.positionOS.xyz));
                o.normalWS = TransformObjectToWorldNormal(v.normalOS);
                o.uv = v.uv;
                return o;
            }

            half4 nfrag(NV i) : SV_Target
            {
                if (_Cutout > 0.5) clip(0.62 - SAMPLE_TEXTURE2D(_EmisTex, sampler_EmisTex, i.uv).g);
                return half4(normalize(i.normalWS), 0.0);
            }
            ENDHLSL
        }
    }

    FallBack Off
}
