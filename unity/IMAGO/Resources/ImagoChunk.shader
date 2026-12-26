// IMAGO — летящие куски: мясо, мрамор, кость, осколок стены мага (_Kind 0–3). Форму и грани делает Gore.cs, здесь — рисунок и свет. Рисуются пачками.
// TEXCOORD0: точка на куске (до поворота) и зерно.
Shader "IMAGO/Chunk"
{
    Properties
    {
        _MainTex ("Marble", 2D) = "white" {}
        _Kind ("Kind", Float) = 0
        [HideInInspector] _Copy ("Copies", Vector) = (0,0,0,0)
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }
        Pass
        {
            Name "ImagoChunk"
            Tags { "LightMode"="UniversalForward" }
            Cull Back
            ZWrite On

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoCopies.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"

            TEXTURE2D(_MainTex);
            SAMPLER(sampler_MainTex);
            CBUFFER_START(UnityPerMaterial)
                float4 _MainTex_ST;
                float _Kind;
            CBUFFER_END

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS : NORMAL;
                float4 at : TEXCOORD0;
                uint id : SV_InstanceID;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float4 at : TEXCOORD0;
                float3 normalWS : TEXCOORD1;
                float3 viewWS : TEXCOORD2;
            };

            float gh(float2 p) { float3 q = frac(float3(p.x, p.y, p.x) * 0.1031); q += dot(q, float3(q.y, q.z, q.x) + 33.33); return frac((q.x + q.y) * q.z); }
            float gn(float2 p)
            {
                float2 i = floor(p), f = frac(p);
                f = f * f * (3.0 - 2.0 * f);
                return lerp(lerp(gh(i), gh(i + float2(1.0, 0.0)), f.x), lerp(gh(i + float2(0.0, 1.0)), gh(i + float2(1.0, 1.0)), f.x), f.y);
            }

            Varyings vert(Attributes v)
            {
                Varyings o;
                CopyAt k = CopyOf(v.id);
                float3 p = CopyPoint(k, v.positionOS.xyz);
                o.positionCS = TransformWorldToHClip(p);
                o.normalWS = CopyTurn(k, v.normalOS);
                o.viewWS = p - GetCameraPositionWS();
                o.at = v.at;
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float3 n = normalize(i.normalWS), p = i.at.xyz, e = normalize(-i.viewWS), c;
                float s = i.at.w;
                float3 lit = lerp(float3(0.30, 0.25, 0.23), float3(0.50, 0.53, 0.62), n.y * 0.5 + 0.5) + _ImagoSunC * 1.05 * max(dot(n, _ImagoSun), 0.0) + ImagoLive(i.viewWS + GetCameraPositionWS(), n);
                float g = gn(p.xy * 5.0 + s) * 0.6 + gn(p.zy * 11.0 + s) * 0.4;
                if (_Kind < 0.5)                    // мясо: волокна, жир, влажный блеск
                {
                    c = lerp(float3(0.34, 0.022, 0.018), float3(0.62, 0.09, 0.065), g);
                    c *= 0.72 + 0.5 * gn(float2(dot(p, float3(2.1, 1.3, 0.7)) * 9.0 + s, dot(p, float3(-0.6, 0.9, 1.8)) * 2.2));
                    c = lerp(c, float3(0.66, 0.36, 0.27), smoothstep(0.80, 0.90, gn(p.xz * 6.0 + s * 2.3)) * 0.65);
                    c = c * lit + (pow(max(dot(n, normalize(_ImagoSun + e)), 0.0), 18.0) * 0.55 + pow(max(dot(n, normalize(float3(0.0, 1.0, 0.0) + e)), 0.0), 12.0) * 0.16) * float3(1.0, 0.85, 0.8);
                }
                else if (_Kind < 1.5)               // мрамор: рисунок статуй и кровь на сколах
                {
                    float3 m = ImagoToScreen(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, p.xy * 0.32 + p.z * 0.21 + frac(s * 0.37)).rgb);
                    c = lerp(m * lit * 1.05, float3(0.36, 0.02, 0.016) * lit, smoothstep(0.50, 0.62, gn(p.xy * 2.1 + s * 3.0)) * 0.92);
                }
                else if (_Kind < 2.5) c = lerp(float3(0.86, 0.80, 0.68), float3(0.45, 0.03, 0.02), smoothstep(0.42, 0.66, g)) * lit;
                else                                // осколок стены мага: тот же мрамор, без крови
                {
                    float v = 0.10 + 0.90 * ImagoToScreen(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, (p.xy + p.z * 0.5) * 0.14 + frac(s * 0.37)).rgb).r;
                    c = v * lerp(float3(0.88, 0.93, 1.04), float3(1.0, 0.985, 0.96), smoothstep(0.35, 0.85, v)) * lit * 0.92 + _ImagoSunC * pow(max(dot(n, normalize(_ImagoSun + e)), 0.0), 60.0) * 0.8;
                }
                return half4(ImagoThroughAir(ImagoToLinear(c), i.viewWS), 1.0);
            }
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
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoCopies.hlsl"

            struct DA { float4 positionOS : POSITION; uint id : SV_InstanceID; };
            struct DV { float4 positionCS : SV_POSITION; };

            DV dvert(DA v)
            {
                DV o;
                CopyAt k = CopyOf(v.id);
                o.positionCS = TransformWorldToHClip(CopyPoint(k, v.positionOS.xyz));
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
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoCopies.hlsl"

            struct NA { float4 positionOS : POSITION; float3 normalOS : NORMAL; uint id : SV_InstanceID; };
            struct NV { float4 positionCS : SV_POSITION; float3 normalWS : TEXCOORD0; };

            NV nvert(NA v)
            {
                NV o;
                CopyAt k = CopyOf(v.id);
                o.positionCS = TransformWorldToHClip(CopyPoint(k, v.positionOS.xyz));
                o.normalWS = CopyTurn(k, v.normalOS);
                return o;
            }

            half4 nfrag(NV i) : SV_Target { return half4(normalize(i.normalWS), 0.0); }
            ENDHLSL
        }
    }

    FallBack Off
}
