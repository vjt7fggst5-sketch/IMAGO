// IMAGO — битое стекло: трещины, куски, которые отваливаются и летят, острые края в раме. Рисунок трещин — Resources/Arena/frac_1…3, куски — настоящие многоугольники по этим трещинам.
// Сетку строит Scripts/World/CityFrac.cs. Сам рисунок — ImagoFracCore.hlsl (собран из js/map/frac.js приложения командой unity_export/mk_glass_shaders.py).
// NORMAL: наружу · TANGENT: ось узора, отражён ли · COLOR: свет, a — середина куска · 0: место в узоре, место на стекле · 1: узор, метров в единице, вид, зерно · 2: докуда трещины, зёрна окна, вид улицы
// 3: ширина, высота, место для пыли · 4: сторона куска — куда смотрит, сколько до середины (минус — за ней ещё стекло) · 5: скорость и когда отвалился · 6: вращение и сколько лететь · 7: середина куска
Shader "IMAGO/Frac"
{
    Properties
    {
        _K1 ("Cracks", 2D) = "gray" {}
        _K2 ("Crack Tilt", 2D) = "gray" {}
        _K3 ("Crack Age", 2D) = "black" {}
        _Pan ("Street Views", 2D) = "gray" {}
        _Grow ("Front", Vector) = (0, 0, 0, 0)
        _Live ("Live", Float) = 0
    }

    SubShader
    {
        Tags { "RenderType"="Transparent" "RenderPipeline"="UniversalPipeline" "Queue"="Transparent-19" }

        Pass
        {
            Name "ImagoForward"
            Tags { "LightMode"="UniversalForward" }
            Cull Off
            ZWrite Off
            Offset -2, -4
            Blend One OneMinusSrcAlpha

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"
            #include "ImagoCity.hlsl"

            TEXTURE2D(_ImagoGrain);
            SAMPLER(sampler_ImagoGrain);
            float _ImagoPx;                     // сколько метров в одной точке экрана на расстоянии метра
            float _ImagoSnap;
            float _ImagoGlassT;                 // часы стекла (CityFrac)

            CBUFFER_START(UnityPerMaterial)
                float4 _Grow;                   // трещины растут: когда начали, откуда, докуда, как быстро
                float _Live;
            CBUFFER_END

            #include "ImagoFracCore.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS : NORMAL;
                float4 tangentOS : TANGENT;
                float4 color : COLOR;
                float4 q0 : TEXCOORD0;
                float4 q1 : TEXCOORD1;
                float4 q2 : TEXCOORD2;
                float4 q3 : TEXCOORD3;
                float4 q4 : TEXCOORD4;
                float4 q5 : TEXCOORD5;
                float4 q6 : TEXCOORD6;
                float4 q7 : TEXCOORD7;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float4 view : TEXCOORD0;                        // w — сколько ещё видно
                float4 q : TEXCOORD1;                           // место в узоре, место на стекле
                float4 light : TEXCOORD2;                       // w — ближе к середине куска
                float4 n : TEXCOORD3;                           // w — летит
                float3 tx : TEXCOORD4;
                float3 ty : TEXCOORD5;
                nointerpolation float4 a : TEXCOORD6;
                nointerpolation float4 b : TEXCOORD7;
                nointerpolation float4 side : TEXCOORD8;
                float4 g : TEXCOORD9;                           // место для пыли, ширина и высота стекла
            };

            float3 Turn(float3 v, float3 k, float t) { float C = cos(t), S = sin(t); return v * C + cross(k, v) * S + k * (dot(k, v) * (1.0 - C)); }

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 p = v.positionOS.xyz, N = v.normalOS, X = v.tangentOS.xyz, Y = cross(X, N), M = v.q4.xyz;
                X *= v.tangentOS.w;
                float a = _Live > 0.5 ? _ImagoGlassT - v.q5.w : -1.0, fly = a > 0.0 ? 1.0 : 0.0, fade = 1.0;
                if (fly > 0.5)
                {
                    float w = length(v.q6.xyz);
                    if (w > 1e-3)
                    {
                        float3 k = v.q6.xyz / w;
                        float an = w * a * min(1.0, a * 3.0 + 0.15);
                        p = v.q7.xyz + Turn(p - v.q7.xyz, k, an);
                        N = Turn(N, k, an); X = Turn(X, k, an); Y = Turn(Y, k, an); M = Turn(M, k, an);
                    }
                    p += v.q5.xyz * a - float3(0.0, 7.5 * a * a, 0.0);
                }
                float d = length(p - GetCameraPositionWS());
                if (_Live < 0.5) fade = 1.0 - smoothstep(47.0, 60.0, d);
                if (v.q1.z < 0.5) p += N * ((0.012 + min(d * 0.0013, 0.055)) * fade);         // у окон с комнатами куски чуть впереди нарисованного проёма
                float4 cs = TransformWorldToHClip(p);
                if (_ImagoSnap > 0.5 && cs.w > 0.001)
                {
                    float2 grid = float2(_ImagoSnap * (_ScreenParams.x / _ScreenParams.y), _ImagoSnap);
                    cs.xy = round(cs.xy / cs.w * grid) / grid * cs.w;
                }
                o.positionCS = fade <= 0.0 || (_Live > 0.5 && a > v.q6.w) ? float4(2.0, 2.0, 2.0, 1.0) : cs;
                o.view = float4(p - GetCameraPositionWS(), fade);
                o.q = v.q0;
                o.light = float4(v.color.rgb * 2.0, v.color.a);
                o.n = float4(N, fly);
                o.tx = X;
                o.ty = Y;
                o.a = v.q1;
                o.b = float4(_Live > 0.5 ? min(_Grow.z, _Grow.y + max(_ImagoGlassT - _Grow.x, 0.0) * _Grow.w) : v.q2.x, v.q2.yzw);
                o.side = float4(M, fly > 0.5 ? abs(v.q4.w) : v.q4.w);
                o.g = float4(v.q3.zw, v.q3.xy);
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                vW = i.view.xyz; vD = max(length(vW), 0.01); vN = i.n.xyz; vTx = i.tx; vTy = i.ty; vLt = i.light.rgb; vq = i.q.xy; vQ = i.q.zw; vg = i.g.xy; vRim = i.light.w; vFly = i.n.w;
                fA = i.a; fB = i.b; fC = i.g.zw; vSx = i.side.xyz; vSy = float3(0.0, 0.0, 0.0); fE = float3(1.0, 0.0, i.side.w);
                float4 c = FracShade();
                float al = saturate(c.a * i.view.w);
            #if defined(UNITY_COLORSPACE_GAMMA)
                return half4(c.rgb * al, al);
            #else
                float keepB = pow(1.0 - al, 2.2);                                    // в линейном проекте смешивание другое: доля, при которой глаз видит то же, что в приложении
                return half4(ImagoToLinear(c.rgb) * (1.0 - keepB), 1.0 - keepB);
            #endif
            }
            ENDHLSL
        }
    }

    FallBack Off
}
