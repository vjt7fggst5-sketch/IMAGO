// IMAGO — краска машин и челнока, хром, фары, пластик, глухие тёмные стёкла: гладкие нормали, отражение города, пыль и царапины.
// Дневной свет запечён в цвет вершин, как у всей карты; TEXCOORD1 — своя краска без света и номер материала: по их отношению видно, насколько место освещено.
// Сетку строит Scripts/World/ArenaData.cs (куски с признаком 32). То же — js/map/gloss.js.
Shader "IMAGO/Gloss"
{
    Properties
    {
        _MainTex ("Atlas", 2D) = "white" {}
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        float _ImagoSnap;

        float4 GlossSnap(float4 cs)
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
            #pragma target 3.5
            #pragma multi_compile _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT
            #define IMAGO_RECEIVE 1
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"
            #include "ImagoCity.hlsl"
            #include "ImagoShadow.hlsl"

            TEXTURE2D(_MainTex);
            SAMPLER(sampler_MainTex);
            TEXTURE2D(_ImagoGrain);
            SAMPLER(sampler_ImagoGrain);

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS : NORMAL;
                float2 uv : TEXCOORD0;
                float4 paint : TEXCOORD1;               // краска без света, номер материала
                half4 color : COLOR;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv : TEXCOORD0;
                float3 light : TEXCOORD1;
                float3 viewWS : TEXCOORD2;
                float3 n : TEXCOORD3;
                nointerpolation float4 paint : TEXCOORD4;
            };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 p = TransformObjectToWorld(v.positionOS.xyz);
                o.positionCS = GlossSnap(TransformWorldToHClip(p));
                o.viewWS = p - GetCameraPositionWS();
                o.uv = v.uv;
                o.light = v.color.rgb;
                o.n = v.normalOS;
                o.paint = v.paint;
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float dist = max(length(i.viewWS), 0.01);
                float3 e = -i.viewWS / dist, n = normalize(i.n), g3 = normalize(cross(ddy(i.viewWS), ddx(i.viewWS))), p = i.viewWS + GetCameraPositionWS();
                if (dot(g3, e) < 0.0) g3 = -g3;
                if (dot(n, g3) < 0.0) n = g3;
                float nv0 = dot(n, e), m = i.paint.w;
                if (nv0 < 0.04) n = normalize(n + e * (0.04 - nv0));
                float3 alb = max(i.paint.rgb, 0.012), vl = ImagoToScreen(i.light), Lg = vl / alb, tx = ImagoToScreen(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).rgb);      // Lg — свет без краски

                // мелкий рисунок: пыль сверху, разводы по бокам, царапины вблизи
                float3 a = abs(n), pp = float3(p.xy, -p.z);
                float2 q = a.y > a.x && a.y > a.z ? pp.xz : (a.x > a.z ? pp.zy : pp.xy);
                float near = smoothstep(16.0, 3.0, dist), s1 = SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, q * 0.31).r, s2 = SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, q * float2(0.9, 0.23) + 0.4).g;
                float gr1 = SAMPLE_TEXTURE2D(_ImagoGrain, sampler_ImagoGrain, q * 0.83).r, gr2 = SAMPLE_TEXTURE2D(_ImagoGrain, sampler_ImagoGrain, q.yx * 2.9).g;
                float up = smoothstep(0.15, 0.95, n.y);
                float dust = clamp(up * (0.10 + 0.42 * smoothstep(0.34, 0.76, s1 * 0.75 + gr1 * 0.25)) + (1.0 - up) * (0.34 * smoothstep(0.54, 0.88, s2 * 0.8 + gr1 * 0.2)), 0.0, 0.7), fine = 1.0 + (gr1 * 0.55 + gr2 * 0.45 - 0.5) * (0.55 * near);

                float3 lv = ImagoLive(p, n) * 1.25;
                float nl = dot(n, _ImagoSun), sunny = smoothstep(0.55, 0.95, max(Lg.r, max(Lg.g, Lg.b)));
                if (_ImagoShK.y > 0.5 && dist < 95.0 && nl > 0.02)                 // тень живых
                {
                    float lit = smoothstep(0.02, 0.14, nl) * smoothstep(0.16, 0.42, max(Lg.r, max(Lg.g, Lg.b))), shd = 1.0;      // где света нет, тень ничего не меняет
                    if (lit > 0.0 && ImagoCast(p)) shd = ImagoLiveSun(p);
                    if (shd < 0.995)
                    {
                        float3 dark = pow(float3(0.27, 0.32, 0.43), max(_ImagoShK.z, 0.01));
                        float s = (1.0 - shd) * lit * ImagoCity(p + n * 0.14);
                        Lg *= lerp(float3(1.0, 1.0, 1.0), dark, s);
                        sunny *= shd;
                    }
                }
                float occ = smoothstep(0.03, 0.40, dot(Lg, float3(0.33, 0.33, 0.33)));
                float3 lt = Lg + lv, r = reflect(-e, n);
                float nv = clamp(dot(n, e), 0.0, 1.0), fr = pow(1.0 - nv, 5.0), gs = max(dot(r, _ImagoSun), 0.0);
                float3 c, sunCol = float3(3.2, 1.9, 0.95) * sunny, dustC = float3(0.36, 0.325, 0.28) * lt * (0.75 + 0.5 * gr1);

                if (m < 0.5)                       // краска: цвет, металлические чешуйки под лаком, лак с чистым отражением
                {
                    float chip = smoothstep(0.80, 0.84, SAMPLE_TEXTURE2D(_ImagoGrain, sampler_ImagoGrain, q * 0.47 + 0.2).r * 0.6 + s2 * 0.4) * near;
                    float3 rf = ImagoMirror(r, 0.05 + dust * 0.45), fl = ImagoMirror(r, 0.50);
                    rf = rf * rf * 1.25 + rf * 0.30;
                    c = alb * lt * (0.70 * fine) + alb * fl * (occ * (0.95 + 0.5 * gr2 * near));
                    c = lerp(c, float3(0.20, 0.19, 0.185) * lt, chip * 0.8);
                    c = lerp(c, dustC, dust * 0.62);
                    c += (rf * ((0.13 + 0.87 * fr) * 2.1 * occ) + sunCol * (pow(gs, 1100.0) * 2.2 + pow(gs, 60.0) * 0.10)) * ((1.0 - dust * 0.75) * (1.0 - chip));
                }
                else if (m < 1.5)                  // металл
                {
                    float3 rf = ImagoMirror(r, 0.20 + dust * 0.30 + 0.14 * gr2 * near);
                    c = rf * alb * tx * (1.35 * occ) + alb * tx * lt * (0.22 * fine) + sunCol * alb * (pow(gs, 90.0) * 0.55);
                    c = lerp(c, dustC, dust * 0.45);
                }
                else if (m < 2.5)                  // тёмный пластик и резина
                {
                    c = alb * tx * lt * fine + ImagoMirror(r, 0.42) * ((0.035 + 0.34 * fr) * occ) + sunCol * (pow(gs, 26.0) * 0.045);
                    c = lerp(c, dustC, dust * 0.38);
                }
                else if (m < 3.5)                  // обшивка челнока
                {
                    float soot = 1.0 - 0.17 * smoothstep(0.40, 0.80, s1 * 0.35 + s2 * 0.65) - 0.10 * smoothstep(0.5, 0.8, gr1);
                    float3 rf = ImagoMirror(r, 0.22 + dust * 0.35), al = alb * tx * soot;
                    c = al * lt * (fine * 0.92) + al * ImagoMirror(r, 0.60) * (occ * 0.30);
                    c = lerp(c, dustC, dust * 0.34);
                    c += (rf * ((0.075 + 0.75 * fr) * 1.4 * occ) + sunCol * (pow(gs, 70.0) * 0.16)) * (1.0 - dust * 0.6);
                }
                else if (m < 4.5 || m > 5.5)       // стекло фар; глухое тёмное стекло и погасшие экраны
                {
                    float3 rf = ImagoMirror(r, 0.03), v = refract(-e, n, 0.66);
                    float rib = m > 5.5 ? 0.0 : 0.5 + 0.5 * sin(dot(p, float3(61.0, 9.0, 61.0)) + v.x * 9.0 + v.z * 9.0);
                    rf = rf * rf * 1.3 + rf * 0.3;
                    c = alb * (lt * (0.30 + 0.45 * rib) + ImagoMirror(v, 0.35) * (0.5 * occ)) + rf * ((0.07 + 0.93 * fr) * 1.9 * occ) + sunCol * (pow(gs, 500.0) * 1.6);
                    c = lerp(c, dustC, dust * 0.30);
                }
                else                               // кожа, ткань, обивка
                {
                    c = alb * tx * (lt + 0.13) * lerp(1.0, fine, 0.45) + ImagoMirror(r, 0.6) * ((0.02 + 0.10 * fr) * occ);
                    c = lerp(c, dustC, up * dust * 0.5);
                }
                float3 through, air = ImagoAirTint(i.viewWS, dist, through);
                return half4(ImagoToLinear(c * through + air * (1.0 - through)), 1.0);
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

            struct DA { float4 positionOS : POSITION; };
            struct DV { float4 positionCS : SV_POSITION; };

            DV dvert(DA v) { DV o; o.positionCS = GlossSnap(TransformObjectToHClip(v.positionOS.xyz)); return o; }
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

            NV nvert(NA v) { NV o; o.positionCS = GlossSnap(TransformObjectToHClip(v.positionOS.xyz)); o.normalWS = TransformObjectToWorldNormal(v.normalOS); return o; }
            half4 nfrag(NV i) : SV_Target { return half4(normalize(i.normalWS), 0.0); }
            ENDHLSL
        }
    }

    FallBack Off
}
