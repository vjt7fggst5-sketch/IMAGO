// IMAGO — органы, мышцы, кости и осколки скорлупы: мокрые, с волокнами, сосудами и кровью (тот же вид — js/game/organ-view.js).
// Сетки строит Anatomy.cs: TEXCOORD0.xy — вдоль и поперёк волокон, .z — вид поверхности; COLOR — свой цвет, a — впадины. Много кусков одним вызовом (Gore.cs).
Shader "IMAGO/Organ"
{
    Properties
    {
        _MainTex ("Marble", 2D) = "white" {}
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }

        Pass
        {
            Name "ImagoOrgan"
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

            UNITY_INSTANCING_BUFFER_START(Props)
                UNITY_DEFINE_INSTANCED_PROP(float4, _Org)      // зерно, сколько крови
            UNITY_INSTANCING_BUFFER_END(Props)

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float4 color      : COLOR;
                float4 uv         : TEXCOORD0;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 n          : TEXCOORD0;
                float3 viewWS     : TEXCOORD1;
                float3 o          : TEXCOORD2;
                float4 c          : TEXCOORD3;
                float3 u          : TEXCOORD4;       // волокна и вид поверхности (у всех трёх углов грани он один)
                float2 s          : TEXCOORD5;
            };

            float gh(float2 p) { float3 q = frac(float3(p.x, p.y, p.x) * 0.1031); q += dot(q, float3(q.y, q.z, q.x) + 33.33); return frac((q.x + q.y) * q.z); }
            float gn(float2 p)
            {
                float2 i = floor(p), f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                return lerp(lerp(gh(i), gh(i + float2(1.0, 0.0)), f.x), lerp(gh(i + float2(0.0, 1.0)), gh(i + float2(1.0, 1.0)), f.x), f.y);
            }
            float g3(float3 p) { return (gn(p.xy + p.z * 0.31) + gn(p.yz + 5.3 + p.x * 0.27) + gn(p.zx + 11.7 + p.y * 0.29)) / 3.0; }
            float cell(float2 p)
            {
                float2 i = floor(p), f = frac(p);
                float a = 9.0, b = 9.0;
                for (int y = -1; y <= 1; y++)
                    for (int x = -1; x <= 1; x++)
                    {
                        float2 g = float2(float(x), float(y)), e = g + float2(gh(i + g), gh(i + g + 17.3)) - f;
                        float d = dot(e, e);
                        if (d < a) { b = a; a = d; } else if (d < b) b = d;
                    }
                return sqrt(b) - sqrt(a);
            }

            // цвет c, вид m, место o, волокна u, зерно s → цвет; w: блеск, резкость блика, просвет; bump: неровность вдоль волокон
            float3 Flesh(float3 c, float m, float3 o, float2 u, float s, out float3 w, out float bump)
            {
                bump = 0.0; w = float3(0.75, 38.0, 0.30);
                if (m < 0.5 || (m > 9.5 && m < 10.5))      // мышца, рваное мясо
                {
                    float k = m < 0.5 ? 1.0 : 0.55, a = gn(float2(u.y * 44.0, u.x * 2.3 + s)), b = gn(float2(u.y * 104.0 + 7.0, u.x * 5.0 + s)), f = a * 0.62 + b * 0.38;
                    float f2 = gn(float2(u.y * 44.0 + 0.55, u.x * 2.3 + s)) * 0.62 + gn(float2(u.y * 104.0 + 7.9, u.x * 5.0 + s)) * 0.38;
                    if (m > 0.5) f = lerp(f, g3(o * 9.0 + s), 0.55);
                    c *= 0.50 + 0.98 * f;
                    c = lerp(c, float3(0.80, 0.47, 0.38), smoothstep(0.76, 0.92, f) * 0.45 * k);
                    bump = (f - f2) * 1.6 * k; w = float3(0.80, 30.0, 0.22);
                }
                else if (m < 1.5) { c *= 0.80 + 0.40 * g3(o * 6.0 + s); w = float3(1.15, 70.0, 0.20); }      // печень, почка
                else if (m < 2.5)                          // лёгкое: дольки
                {
                    float2 r = o.xz * 12.0 + o.y * 3.0 + s;
                    r += 0.6 * float2(gn(r * 0.9), gn(r * 0.9 + 9.0));
                    c *= 0.80 + 0.26 * smoothstep(0.0, 0.40, cell(r)) - 0.10 * smoothstep(0.35, 0.0, cell(o.xz * 3.6 + s));
                    c *= 0.86 + 0.30 * g3(o * 5.0 + s);
                    c = lerp(c, float3(0.30, 0.07, 0.09), smoothstep(0.58, 0.72, g3(o * 3.6 + s + 4.0)) * 0.45);
                    w = float3(0.75, 34.0, 0.42);
                }
                else if (m < 4.5)                          // кишка, желудок, мозг: сетка сосудов
                {
                    float2 q = m < 3.5 ? float2(u.x * 2.6, u.y * 2.0) : o.xz * 3.4;
                    q += 0.7 * float2(gn(q * 1.7 + s), gn(q * 1.7 + s + 8.0));
                    float r1 = 1.0 - abs(gn(q * 1.6 + s) - 0.5) * 2.0, r2 = 1.0 - abs(gn(q * 3.7 + s + 3.0) - 0.5) * 2.0, v = max(smoothstep(0.90, 0.985, r1), smoothstep(0.92, 0.99, r2) * 0.6);
                    c *= 0.84 + 0.30 * g3(o * 7.0 + s);
                    c = lerp(c, float3(0.52, 0.045, 0.06), v * (m < 3.5 ? 0.62 : 0.72));
                    if (m < 3.5) bump = cos(u.x * 26.0) * 0.10;
                    w = float3(1.20, 62.0, 0.46);
                }
                else if (m < 5.5) { c *= 0.80 + 0.28 * smoothstep(0.0, 0.25, cell(o.xz * 9.0 + o.yy * 3.0 + s)); w = float3(0.85, 44.0, 0.50); }      // жир
                else if (m < 6.5)                          // кость
                {
                    c *= 0.80 + 0.32 * g3(o * float3(9.0, 9.0, 3.0) + s);
                    c = lerp(c, float3(0.46, 0.20, 0.12), smoothstep(0.52, 0.74, g3(o * 4.2 + s + 2.0)) * 0.55);
                    w = float3(0.42, 40.0, 0.12);
                }
                else if (m < 7.5) w = float3(1.7, 190.0, 0.25);      // глаз
                else if (m < 8.5) { c *= 0.86 + 0.28 * g3(o * 9.0 + s); w = float3(1.05, 60.0, 0.34); }
                else if (m < 9.5) { c *= 0.78 + 0.36 * gn(float2(u.y * 70.0, u.x * 3.0)); w = float3(0.95, 52.0, 0.36); }      // сухожилие
                else if (m < 11.5) w = float3(0.30, 30.0, 0.0);      // мрамор
                else { c *= 0.55 + 0.80 * cell(o.xz * 16.0 + s); w = float3(0.70, 40.0, 0.2); }      // костный мозг
                return c;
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
                o.c = v.color;
                o.u = v.uv.xyz;
                o.s = UNITY_ACCESS_INSTANCED_PROP(Props, _Org).xy;
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float3 p = i.viewWS + GetCameraPositionWS(), n = normalize(i.n), v = normalize(-i.viewWS), w;
                float s = i.s.x, m = floor(i.u.z + 0.5), bm, va = i.c.a;
                float3 c = Flesh(i.c.rgb, m, i.o, i.u.xy, s, w, bm);
                if (m > 10.5 && m < 11.5) c *= ImagoToScreen(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.o.xz * 0.45 + s * 0.37).rgb) * 1.12;
                if (abs(bm) > 0.001)
                {
                    float3 t = normalize(cross(ddx(i.viewWS), n) * ddy(i.u.y) - cross(ddy(i.viewWS), n) * ddx(i.u.y) + 1e-6);
                    n = normalize(n + t * bm * 0.8);
                }
                float bl = smoothstep(0.56, 0.68, gn(i.o.xz * 2.4 + s * 1.7) * 0.55 + gn(i.o.yx * 4.6 + s) * 0.30 + gn(i.o.zy * 9.0 + s) * 0.15) * (m > 6.5 && m < 7.5 ? 0.25 : 0.72) * i.s.y;
                c = lerp(c, float3(0.27, 0.010, 0.009), bl);      // кровь сверху
                w = lerp(w, float3(1.25, 80.0, 0.06), bl * 0.8);
                float nl = dot(n, _ImagoSun), sh = ImagoCity(p + n * 0.05);
                if (sh > 0.0) sh = min(sh, ImagoLiveSun(p + n * 0.03));      // в тени дома живую тень не считаем
                float sun = max((nl + 0.30) / 1.30, 0.0) * sh, ao = 0.25 + 0.75 * va;
                float3 lv = ImagoLive(p, n), lit = lv + lerp(float3(0.40, 0.31, 0.28), float3(0.86, 0.86, 0.94), n.y * 0.5 + 0.5) * ao + _ImagoSunC * sun * (0.35 + 0.65 * va);
                float bk = pow(max(dot(v, -_ImagoSun), 0.0), 3.0) * (1.0 - abs(dot(n, v))) * sh;
                c = c * lit + float3(0.85, 0.12, 0.05) * w.z * bk * 0.9 * _ImagoSunC;      // тонкие края просвечивают на закате
                float3 h = normalize(_ImagoSun + v);
                float fr = pow(1.0 - max(dot(n, v), 0.0), 4.0), up = max(reflect(-v, n).y, 0.0);
                c += _ImagoSunC * pow(max(dot(n, h), 0.0), w.y) * w.x * sh * va * 0.9;
                c += (float3(0.50, 0.54, 0.64) * (0.05 + 0.75 * fr + 0.62 * smoothstep(0.78, 0.98, up)) * smoothstep(0.1, 0.6, up) + lv * 0.10) * w.x * ao;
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
