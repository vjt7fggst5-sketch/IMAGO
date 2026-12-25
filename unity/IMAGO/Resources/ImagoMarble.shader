// IMAGO — мрамор стены мага (тот же расчёт — js/map/marble.js). Лицо и спина полированные: прожилки, блик солнца, отражение неба и домов; края — свежий скол: рыхлый, с искрами кристаллов.
// Плиту строит MageWall (Enemies/MageAI.cs) из Mage/wall_mesh. TEXCOORD0: xy — рисунок, z — скол 0/1, w — тень в раковинах.
Shader "IMAGO/Marble"
{
    Properties
    {
        _MainTex ("Marble", 2D) = "white" {}
        _Floor ("Floor Y", Float) = 0
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }

        Pass
        {
            Name "ImagoMarble"
            Tags { "LightMode"="UniversalForward" }
            Cull Back
            ZWrite On

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #pragma multi_compile_instancing
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #define IMAGO_RECEIVE 1
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"
            #include "ImagoShadow.hlsl"

            TEXTURE2D(_MainTex);
            SAMPLER(sampler_MainTex);
            CBUFFER_START(UnityPerMaterial)
                float4 _MainTex_ST;
                float _Floor;
            CBUFFER_END

            static const float3 SkyC = float3(0.42, 0.43, 0.50), GndC = float3(0.17, 0.145, 0.135), HorC = float3(0.62, 0.44, 0.33);

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float4 uv         : TEXCOORD0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float4 uv         : TEXCOORD0;
                float3 viewWS     : TEXCOORD1;
                float3 o          : TEXCOORD2;
                float3 n          : TEXCOORD3;
            };

            float mh(float2 p) { float3 q = frac(float3(p.x, p.y, p.x) * 0.1031); q += dot(q, float3(q.y, q.z, q.x) + 33.33); return frac((q.x + q.y) * q.z); }
            float mn(float2 p)
            {
                float2 i = floor(p), f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                return lerp(lerp(mh(i), mh(i + float2(1.0, 0.0)), f.x), lerp(mh(i + float2(0.0, 1.0)), mh(i + float2(1.0, 1.0)), f.x), f.y);
            }
            // цвет мрамора по яркости: белое тёплое, прожилки серо-синие
            float3 Stone(float v) { v = 0.10 + 0.90 * v; return v * lerp(float3(0.88, 0.93, 1.04), float3(1.0, 0.985, 0.96), smoothstep(0.35, 0.85, v)) * 1.06; }

            // что видно в полировке: закат, тёмные дома, пол
            float3 Around(float3 r)
            {
                float a = atan2(r.x, -r.z) * 5.1, h = 0.12 + 0.34 * mh(float2(floor(a), 3.0)) + 0.14 * mh(float2(floor(a * 2.7), 9.0)), y = r.y;
                float s = max(dot(normalize(float3(r.x, max(r.y, 0.0) * 0.6, r.z)), normalize(float3(_ImagoSun.x, _ImagoSun.y * 0.6, _ImagoSun.z))), 0.0);
                float3 sky = lerp(HorC, SkyC, smoothstep(0.0, 0.75, y)) + _ImagoSunC * (0.75 * pow(s, 5.0)), dom = GndC * 1.1 + HorC * 0.06 + _ImagoSunC * 0.10 * pow(s, 3.0);
                float3 c = lerp(dom, sky, smoothstep(h - 0.012, h + 0.012, y));
                return lerp(GndC * 0.8, c, smoothstep(-0.03, 0.02, y));
            }

            Varyings vert(Attributes v)
            {
                Varyings o;
                UNITY_SETUP_INSTANCE_ID(v);
                float3 p = TransformObjectToWorld(v.positionOS.xyz);
                o.positionCS = TransformWorldToHClip(p);
                o.viewWS = p - GetCameraPositionWS();
                o.n = TransformObjectToWorldNormal(v.normalOS);
                o.o = v.positionOS.xyz;
                o.uv = v.uv;
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float3 p = i.viewWS + GetCameraPositionWS(), v = normalize(i.viewWS), n = normalize(i.n);
                float dist = length(i.viewWS), rough = i.uv.z, close = smoothstep(7.0, 1.5, dist), tone = ImagoToScreen(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv.xy).rgb).r;
                float2 q = float2(i.o.x - i.o.z * 0.93, i.o.y - i.o.z * 1.07);
                {
                    float2 e = q * 300.0;
                    float w = smoothstep(0.9, 0.3, max(fwidth(e.x), fwidth(e.y)));
                    tone += (mh(floor(e)) - 0.5) * 0.05 * w * smoothstep(0.55, 0.8, tone);      // кристаллы вплотную
                }
                if (rough > 0.5)                              // скол: зерно мнёт грань, цвет светлее и суше
                {
                    float2 e = q * 70.0, e2 = q * 13.0;
                    float a = mn(e), b = mn(e + float2(0.35, 0.0)), c1 = mn(e + float2(0.0, 0.35)), a2 = mn(e2), b2 = mn(e2 + float2(0.3, 0.0)), c2 = mn(e2 + float2(0.0, 0.3));
                    float3 t = normalize(cross(n, abs(n.y) > 0.8 ? float3(1.0, 0.0, 0.0) : float3(0.0, 1.0, 0.0))), s = cross(n, t);
                    n = normalize(n + (t * (a - b) + s * (a - c1)) * 1.1 * close + (t * (a2 - b2) + s * (a2 - c2)) * 1.3);
                    tone = lerp(tone, 0.94, 0.30) * (0.88 + 0.14 * a * close + 0.10 * a2);
                }
                float3 base = Stone(tone);
                float d = dot(n, _ImagoSun), sd = ImagoCity(p + n * 0.05), up = n.y * 0.5 + 0.5, high = saturate((p.y - _Floor) / 0.9);
                if (sd > 0.0) sd = min(sd, ImagoLiveSun(p + n * 0.03));      // в тени дома живую тень не считаем
                float ao = i.uv.w * lerp(0.50, 1.0, smoothstep(0.0, 0.55, high)) * lerp(0.86, 1.0, high), dif = max(d, 0.0);
                float3 amb = (rough > 0.5 ? lerp(float3(0.40, 0.385, 0.39), float3(0.80, 0.80, 0.83), up) : lerp(float3(0.42, 0.40, 0.42), float3(0.76, 0.79, 0.88), up)) * ao, l = ImagoLive(p, n);
                float3 c = base * (amb + _ImagoSunC * dif * sd * 0.60 + l * lerp(0.75, 1.0, ao));
                c += base * _ImagoSunC * pow(max(dot(v, _ImagoSun), 0.0), 3.0) * (rough > 0.5 ? 0.05 : 0.02) * sd;      // тонкий край светится насквозь
                float3 h = normalize(_ImagoSun - v);
                float nh = max(dot(n, h), 0.0);
                if (rough > 0.5)                              // искры кристаллов
                {
                    float2 k = q * 330.0, id = floor(k);
                    float3 r = float3(mh(id), mh(id + 17.3), mh(id + 41.7)) * 2.0 - 1.0, m = normalize(n + r * 0.9);
                    float s = pow(max(dot(m, h), 0.0), 60.0) * sd + pow(max(dot(m, normalize(float3(-_ImagoSun.x, 1.2, -_ImagoSun.z) - v)), 0.0), 90.0) * 0.30;
                    c += (_ImagoSunC * 0.6 + 0.08) * s * smoothstep(4.0, 1.0, dist) * smoothstep(0.5, 0.2, length(frac(k) - 0.5));
                }
                else
                {
                    float3 w = float3(mn(q * 0.9) - 0.5, mn(q * 0.9 + 7.0) - 0.5, 0.0) * 0.012, r = reflect(v, normalize(n + w));
                    float f = 0.075 + 0.925 * pow(1.0 - max(dot(-v, n), 0.0), 3.6);
                    f = min(f * 1.35, 0.80) * lerp(0.75, 1.0, smoothstep(0.35, 0.8, tone));      // прожилки чуть матовее
                    c = lerp(c, Around(r) * lerp(0.6, 1.0, ao), f);
                    c += _ImagoSunC * sd * (pow(nh, 420.0) * 5.5 + pow(nh, 46.0) * 0.16) * step(0.0, d) + l * f * 0.9;
                }
                return half4(ImagoThroughAir(ImagoToLinear(c), i.viewWS), 1.0);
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
            #pragma target 3.5
            #pragma multi_compile_instancing
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            float3 _LightDirection;

            struct SA { float4 positionOS : POSITION; float3 normalOS : NORMAL; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct SV { float4 positionCS : SV_POSITION; };

            SV svert(SA v)
            {
                SV o;
                UNITY_SETUP_INSTANCE_ID(v);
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
            #pragma target 3.5
            #pragma multi_compile_instancing
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct DA { float4 positionOS : POSITION; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct DV { float4 positionCS : SV_POSITION; };

            DV dvert(DA v)
            {
                DV o;
                UNITY_SETUP_INSTANCE_ID(v);
                o.positionCS = TransformObjectToHClip(v.positionOS.xyz);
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
            #pragma target 3.5
            #pragma multi_compile_instancing
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

            struct NA { float4 positionOS : POSITION; float3 normalOS : NORMAL; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct NV { float4 positionCS : SV_POSITION; float3 normalWS : TEXCOORD0; };

            NV nvert(NA v)
            {
                NV o;
                UNITY_SETUP_INSTANCE_ID(v);
                o.positionCS = TransformObjectToHClip(v.positionOS.xyz);
                o.normalWS = TransformObjectToWorldNormal(v.normalOS);
                return o;
            }

            half4 nfrag(NV i) : SV_Target { return half4(normalize(i.normalWS), 0.0); }
            ENDHLSL
        }
    }

    FallBack Off
}
