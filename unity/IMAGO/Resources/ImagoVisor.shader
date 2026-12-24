// IMAGO — стекло шлема изнутри: кровь на стекле, вспышки урона, лечения и крика, тёмные края при малом здоровье, замедление, смерть.
// Один прозрачный прямоугольник перед камерой (HeroVisor). TEXCOORD0 — место на экране, −1..1. Рисунок — как в приложении (js/game/visor.js).
Shader "IMAGO/Visor"
{
    Properties
    {
        _T ("Time", Float) = 0
        _Aspect ("Aspect", Float) = 1.6
        _State ("Hurt, Heal, Psychic, Low", Vector) = (0,0,0,0)
        _State2 ("Slow, Death", Vector) = (0,0,0,0)
        [HideInInspector] _Loose ("Array Material", Float) = 0
    }

    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Overlay" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }
        Pass
        {
            Name "ImagoVisor"
            Tags { "LightMode"="UniversalForward" }
            Blend One OneMinusSrcAlpha
            ZWrite Off
            ZTest Always
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoSkyCommon.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float _T;
                float _Aspect;
                float4 _State;
                float4 _State2;
            CBUFFER_END
            float4 _Splat[8];                    // место на экране, размер, когда брызнуло
            float _Loose;                        // вне общего буфера нарочно: иначе быстрый путь URP не передал бы массив материала

            struct Attributes { float4 positionOS : POSITION; float2 uv : TEXCOORD0; };
            struct Varyings { float4 positionCS : SV_POSITION; float2 p : TEXCOORD0; };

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
                o.positionCS = TransformObjectToHClip(v.positionOS.xyz);
                o.p = v.uv * (1.0 + _Loose);
                return o;
            }

            float4 Over(float4 o, float3 c, float a) { return o * (1.0 - a) + float4(ImagoToLinear(c), 1.0) * a; }

            half4 frag(Varyings i) : SV_Target
            {
                float2 vp = i.p, p = float2(vp.x * _Aspect, vp.y);
                float v = smoothstep(0.62, 1.35, length(vp * float2(0.82, 0.92))), bl = 0.0, sh = 0.0;
                for (int k = 0; k < 8; k++)
                {
                    float4 s = _Splat[k];
                    float t = _T - s.w;
                    if (s.z <= 0.0 || t < 0.0 || t > 9.0) continue;
                    float sd = (float)k * 7.3 + s.x * 13.0, f = 1.0 - smoothstep(4.0, 9.0, t);
                    float2 q = p - float2(s.x * _Aspect, s.y);
                    q.y += 0.01 * t;
                    float an = atan2(q.y, q.x), R = s.z * (0.6 + 0.4 * smoothstep(0.0, 0.08, t)), r = length(q) / R;
                    float ed = 0.58 + 0.30 * (gn(float2(cos(an) * 1.7 + sd, sin(an) * 1.7 + sd)) - 0.4) + 0.22 * pow(gn(float2(cos(an) * 5.0 + sd, sin(an) * 5.0)), 3.0) + 0.2 * (gn(q / R * 4.0 + sd) - 0.5);
                    float b = smoothstep(ed, ed - 0.16, r);
                    float2 g = q / R * 4.0 + sd, gi = floor(g), gf = frac(g) - 0.5;
                    float h = gh(gi);
                    b = max(b, smoothstep(0.32 * h, 0.32 * h - 0.1, length(gf)) * step(0.70, h) * smoothstep(1.9, 0.7, r));
                    float x = q.x / R * 5.0, kx = gh(float2(floor(x), sd)), L = (0.4 + 2.4 * kx) * (1.0 - exp(-t * 0.35));        // потёки вниз
                    b = max(b, smoothstep(0.30, 0.14, abs(frac(x) - 0.5)) * step(0.55, kx) * step(abs(x), 2.4) * step(q.y, 0.0) * smoothstep(L + 0.1, L, -q.y / R));
                    bl = max(bl, b * f);
                    sh = max(sh, b * f * smoothstep(ed, ed - 0.5, r) * gn(q / R * 3.0 + sd));
                }
                float a = bl * (0.50 + 0.28 * sh);
                float4 o = float4(ImagoToLinear(lerp(float3(0.17, 0.002, 0.003), float3(0.36, 0.010, 0.010), sh)) * a, a);
                o = Over(o, float3(0.0, 0.0, 0.0), v * 0.30);
                float lo = _State.w * (0.55 + 0.25 * sin(_T * 5.0));
                o = Over(o, float3(0.62, 0.02, 0.015), clamp(v * (_State.x * 0.70 + lo * 0.65) + _State.x * 0.035, 0.0, 0.85));
                float heal = clamp(v * _State.y * 0.55, 0.0, 1.0);
                o = o * (1.0 - heal * 0.5) + float4(ImagoToLinear(float3(0.08, 0.42, 0.95)), 0.5) * heal;
                o = Over(o, float3(0.55, 0.06, 0.42), clamp(_State.z * (0.09 + 0.42 * v), 0.0, 0.8));
                o = Over(o, float3(0.22, 0.10, 0.02), _State2.x * (0.10 + 0.32 * v));
                o = Over(o, float3(0.10 * (1.0 - _State2.y * 0.6), 0.004, 0.004), saturate(_State2.y));
                return o;
            }
            ENDHLSL
        }
    }

    FallBack Off
}
