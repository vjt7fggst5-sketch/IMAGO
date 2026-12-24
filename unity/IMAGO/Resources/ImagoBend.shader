// IMAGO — искажение воздуха: ударные волны, жар, линза, закрутка. Один квадрат на весь экран складывает сдвиги от всех пятен сразу (как буфер tW в js/map/glow.js)
// (рисуется перед лучами солнца: иначе сдвинутые столбы остались бы без дымки, чёрными) и прибавляет к кадру разницу «сдвинутое минус прямое» — поэтому кровь, лужи и тени в углах под ним остаются на месте, а наложенные волны не дают чёрных дыр.
// Пятна (до 32) выставляет Rendering/Energy.cs. Файл собран программой unity_export/mk_energy_shader.py из js/fx/energy-glsl.js (WARP).
Shader "IMAGO/Bend"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "Queue"="Transparent-5" "RenderPipeline"="UniversalPipeline" "IgnoreProjector"="True" }
        Pass
        {
            Name "ImagoBend"
            Tags { "LightMode"="UniversalForward" }
            Blend One One
            ZWrite Off
            ZTest Always
            Cull Off

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareDepthTexture.hlsl"
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/DeclareOpaqueTexture.hlsl"

            TEXTURE2D(_ImagoNoise);         // шум: облака, жилы, щели, случайные числа (EnergyNoise.cs)
            SAMPLER(sampler_ImagoNoise);
            float _ImagoEnergyT;
            static float elod = 0.0;        // какую уменьшенную копию шума читать

            float emod(float a, float b) { return a - b * floor(a / b); }

            // сколько метров от этой точки до поверхности за ней (по глубине кадра)
            float Behind(float4 pos) { return LinearEyeDepth(LoadSceneDepth(uint2(pos.xy)), _ZBufferParams) - pos.w; }

  float2 warp(float2 uv, float4 P, float T){
    float r = length(uv); if (r > 1.0) return float2(0.0, 0.0); float2 d = uv / max(r, 0.001); float q = clamp(1.0 - P.y, 0.0, 1.0) * P.w;
    if (P.x < 0.5){ float x = (r - 0.80) / 0.17; return d * (exp(-x * x) * -x * 1.15 * q * smoothstep(1.0, 0.94, r)); }
    if (P.x < 1.5){ float2 p = uv * 1.6 + float2(P.z * 17.0, -T * 1.6), n = float2(SAMPLE_TEXTURE2D_LOD(_ImagoNoise, sampler_ImagoNoise, p / 16.0, elod).r, SAMPLE_TEXTURE2D_LOD(_ImagoNoise, sampler_ImagoNoise, p / 16.0 + 0.37, elod).r) - 0.5; return n * (1.4 * q * smoothstep(1.0, 0.25, r)); }
    if (P.x < 2.5){ float e = smoothstep(1.0, 0.70, r); return d * (-q * 0.055 / (r * r + 0.055) * e * r); }
    return float2(-uv.y, uv.x) * (q * pow(1.0 - r, 2.0) * 2.0);
  }

            float4 _ImagoBendA[32];         // место на экране 0…1, половина ширины в долях экрана, глубина в метрах
            float4 _ImagoBendB[32];         // вид, жизнь 0…1, зерно, сила
            float4 _ImagoBendN;             // x — сколько пятен, y — ширина экрана к высоте

            struct Attributes { float4 positionOS : POSITION; };
            struct Varyings { float4 positionCS : SV_POSITION; };

            Varyings vert(Attributes v)
            {
                Varyings o;
                o.positionCS = float4(v.positionOS.xy * 2.0, 0.5, 1.0);      // квадрат сетки −0,5…0,5 → весь экран
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float2 one = 1.0 / _ScaledScreenParams.xy, uv = i.positionCS.xy * one, m = float2(0.0, 0.0), e = min(uv, 1.0 - uv);
                float z = LinearEyeDepth(LoadSceneDepth(uint2(i.positionCS.xy)), _ZBufferParams), zn = 1000.0;
                for (int k = 0; k < 32; k++)
                {
                    if (float(k) + 0.5 > _ImagoBendN.x) break;
                    float4 a = _ImagoBendA[k];
                    float2 h = float2(a.z, a.z * _ImagoBendN.y), q = (uv - a.xy) / h;
                    float near = z - a.w;                                            // сколько метров от пятна до поверхности за ним
                    if (max(abs(q.x), abs(q.y)) >= 1.0 || near < -0.15) continue;
                    m += warp(q, _ImagoBendB[k], _ImagoEnergyT) * h * clamp(near + 1.0, 0.0, 1.0);
                    zn = min(zn, a.w);
                }
                m *= smoothstep(0.0, 0.07, e.x) * smoothstep(0.0, 0.07, e.y);
                float l = length(m);
                clip(l - 0.00004);
                if (l > 0.045) m *= 0.045 / l;
                float2 to = clamp(uv + m, 0.001, 0.999);
                clip(LinearEyeDepth(LoadSceneDepth(uint2(to * _ScaledScreenParams.xy)), _ZBufferParams) - zn + 0.15);      // то, что ближе самой волны (оружие, руки), по картинке не размазываем
                float3 c = SampleSceneColor(to);
                return half4(min(c, 8.0) - min(SampleSceneColor(uv), 8.0), 0.0);
            }
            ENDHLSL
        }
    }
    FallBack Off
}
