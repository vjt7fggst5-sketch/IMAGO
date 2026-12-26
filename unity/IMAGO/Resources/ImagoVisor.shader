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
            #include "ImagoBlood.hlsl"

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
                float v = smoothstep(0.62, 1.35, length(vp * float2(0.82, 0.92)));
                float4 o = float4(0.0, 0.0, 0.0, 0.0);
                for (int k = 0; k < 8; k++)      // кровь на стекле: тот же рисунок, что на стенах, только на просвет и чуть не в фокусе; из клякс медленно ползут потёки
                {
                    float4 s = _Splat[k];
                    float t = _T - s.w;
                    if (s.z <= 0.0 || t < 0.0 || t > 9.0) continue;
                    float sd = frac((float)k * 0.377 + s.x * 5.31), f = 1.0 - smoothstep(4.0, 9.0, t), R = s.z * 1.25 * (0.6 + 0.4 * smoothstep(0.0, 0.08, t)), e = 0.0, h = 0.0;
                    float2 q = (p - float2(s.x * _Aspect, s.y)) / R, g = float2(0.0, 0.0);
                    q.y += 0.01 * t / R;
                    float an = sd * 6.283, cs = cos(an), sn = sin(an);
                    float2 w = float2(cs * q.x + sn * q.y, cs * q.y - sn * q.x);
                    if (max(abs(w.x), abs(w.y)) < 1.27)
                    {
                        float id = floor(sd * 15.99);
                        float2 u = (float2(id - 8.0 * floor(id / 8.0), 4.0 + floor(id / 8.0)) + 0.5 + w / 1.30 * 0.49219) * 0.125;
                        float4 B = SAMPLE_TEXTURE2D_LOD(_ImagoBlood, sampler_ImagoBlood, float2(u.x, 1.0 - u.y), 0.8);
                        e = B.r; h = B.g * B.g;
                        g = B.ba * 2.0 - 1.00392;
                        g = float2(cs * g.x - sn * g.y, sn * g.x + cs * g.y);
                    }
                    for (int j = 0; j < 2; j++)
                    {
                        float z = frac(sd * 7.7 + (float)j * 0.43), W = 0.16 + 0.10 * z, L = (0.5 + 1.9 * z) * (1.0 - exp(-t * (0.25 + 0.4 * z))), x = (q.x - (z - 0.5) * 0.7) / W, y = -q.y - 0.12, H = W * 2.46;
                        if (abs(x) > 1.0 || y < 0.0 || y > L) continue;
                        float d = L - y;
                        float2 u = float2(1536.0 + (floor(z * 3.99) + 0.5 + x * 0.484) * 128.0, 514.0 + 508.0 * (d < H ? 1.0 - d / (W * 8.19) : 0.70 * y / max(L - H, 0.001))) / 2048.0;
                        float4 B = SAMPLE_TEXTURE2D_LOD(_ImagoBlood, sampler_ImagoBlood, float2(u.x, 1.0 - u.y), 1.0);
                        float b = lerp(0.3, B.r, smoothstep(0.0, 0.10, y));
                        if (b > e) { e = b; h = max(h, B.g * B.g); g = float2(B.b, 1.0 - B.a) * 2.0 - 1.0; }
                    }
                    float m = smoothstep(0.44, 0.57, e - (1.0 - f) * 0.45 * (1.0 - h)) * f;
                    float3 n = normalize(float3(g * 1.2, 1.0));
                    float a = m * (0.42 + 0.46 * (1.0 - exp(-h * 2.4)));
                    float3 c = BloodTone(h * 0.75, 0.0) * 0.92 + float3(1.0, 0.85, 0.75) * (pow(max(dot(n, normalize(float3(-0.35, 0.62, 0.70))), 0.0), 48.0) * 0.42 * smoothstep(0.05, 0.3, h));
                    o = Over(o, c, a);
                }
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
