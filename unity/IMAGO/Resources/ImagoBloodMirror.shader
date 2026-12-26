// IMAGO — мокрая кровь на полу отражает город: второй проход по тем же пятнам (Gore.cs), поверх их цвета. Чем положе смотришь, тем сильнее.
// Каждая точка экрана считается один раз, сколько бы пятен там ни лежало: первое, что попало, ставит метку. Нужны картинка и глубина камеры — как лужам.
Shader "IMAGO/BloodMirror"
{
    Properties
    {
        _Kind ("Unused", Float) = 1
    }

    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }
        Pass
        {
            Name "ImagoBloodMirror"
            Tags { "LightMode"="UniversalForward" }
            Blend SrcAlpha OneMinusSrcAlpha
            ZWrite Off
            ZTest LEqual
            Cull Off
            Offset -2, -4
            Stencil
            {
                Ref 8
                ReadMask 8
                WriteMask 8
                Comp NotEqual
                Pass Replace
            }

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareOpaqueTexture.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoMirror.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float _Kind;
            CBUFFER_END
            float _ImagoGoreT, _ImagoGoreKeep, _ImagoWet;
            TEXTURE2D(_ImagoBlood);
            SAMPLER(sampler_ImagoBlood);

            struct Attributes
            {
                float4 corner : POSITION;
                float4 a : TEXCOORD0;
                float4 b : TEXCOORD1;
                float4 c : TEXCOORD2;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv : TEXCOORD0;
                float3 posWS : TEXCOORD1;
                float4 scr : TEXCOORD2;
                float2 k : TEXCOORD3;       // впитывается; во сколько раз круче валик
            };

            // место пятна — как в ImagoGore.shader: меняешь там — поменяй и тут
            Varyings vert(Attributes v)
            {
                Varyings o;
                float t = _ImagoGoreT - v.a.w, life = _ImagoGoreKeep * (0.92 + 0.16 * frac(v.c.x * 7.31)), size = v.b.w;
                float3 cam = GetCameraPositionWS(), n = v.b.xyz;
                bool off = _ImagoWet < 0.5 || _ImagoMirror.x < 1.0 || t < 0.0 || size < 0.10 || t > life || v.c.w >= 1.0 || n.y < 0.9 || length(v.a.xyz - cam) > 40.0;      // только пол, мелочь и даль не считаем
                float2 q = v.corner.xy, g, P = q * 1.30, u;
                float k = frac(v.c.x * 0.7313), fx = frac(v.c.x * 3.17) > 0.5 ? -1.0 : 1.0, cs = cos(v.c.z), sn = sin(v.c.z), st = max(v.c.y, 0.01), thin = 1.0;
                float3 x = normalize(cross(float3(1.0, 0.0, 0.0), n)), y = cross(n, x), X = x * cs + y * sn, Y = y * cs - x * sn;
                g = float2(fx * q.x, q.y);
                if (size > 0.42)
                {
                    float id = floor(k * 7.0);
                    u = (float2(id - 4.0 * floor(id / 4.0), floor(id / 4.0)) + 0.5 + g * 0.49609) * 0.25;
                    thin = max(1.0, size / 0.38); st = min(st, 1.25);
                }
                else
                {
                    float side = st > 1.35 ? 1.0 : 0.0, id = floor(k * 16.0);
                    if (side > 0.5) { g = float2(q.x, fx * q.y); st = 1.0 + (st - 1.35) * 0.45; P.y *= fx; id = 16.0 + floor(k * (size > 0.12 ? 8.0 : 16.0)); }
                    else P.x *= fx;
                    u = size > 0.12 ? (float2(id - 8.0 * floor(id / 8.0), 4.0 + floor(id / 8.0)) + 0.5 + g * 0.49219) * 0.125 : (float2(id - 16.0 * floor(id / 16.0), 14.0 + floor(id / 16.0)) + 0.5 + g * 0.48438) * 0.0625;
                }
                float3 p = v.a.xyz + (X * (P.x * st) + Y * P.y) * (size * (0.45 + 0.55 * smoothstep(0.0, 0.16, t)));
                o.uv = float2(u.x, 1.0 - u.y);
                o.k = float2(smoothstep(life - min(5.0, _ImagoGoreKeep * 0.3), life, t), thin);
                float3 w = p - cam;
                p -= normalize(w) * min(0.012, length(w) * 0.02);
                o.posWS = p;
                o.positionCS = off ? float4(2.0, 2.0, 2.0, 1.0) : TransformWorldToHClip(p);
                o.scr = TransformWorldToHClip(p);
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float4 B = SAMPLE_TEXTURE2D(_ImagoBlood, sampler_ImagoBlood, i.uv);
                float h = 1.0 - pow(max(1.0 - B.g * B.g, 0.0), i.k.y), m = smoothstep(0.52, 0.60, B.r) * smoothstep(0.10, 0.45, h - i.k.x * 1.12);
                float3 view = i.posWS - GetCameraPositionWS();
                float dist = length(view);
                view /= max(dist, 0.001);
                float f = 1.0 - max(-view.y, 0.0), k = m * (0.03 + 0.62 * f * f * f) * smoothstep(40.0, 22.0, dist);
                clip(k - 0.02);
                return half4(ImagoToLinear(ImagoReflection(i.posWS, i.scr, view, 0.30)), min(k, 0.92));
            }
            ENDHLSL
        }
    }

    FallBack Off
}
