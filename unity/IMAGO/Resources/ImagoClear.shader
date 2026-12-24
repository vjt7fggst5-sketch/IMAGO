// IMAGO — прозрачное стекло: пустые этажи, Зал Совета, кабины машин, челнок. Сквозь него видно всё, что за ним; в нём отражается город; оно пыльное, трескается и бьётся.
// Сетку строит Scripts/World/CityGlass.cs, там же картинка состояния _ImagoClear. То же — js/map/clear.js.
// TEXCOORD0: место на стекле 0…1, размер (м) · TEXCOORD1: вид (0 дом, 1 машина, 2 кабина челнока), состояние (0 цело, 1 разбито, 2 в трещинах), зерно, номер · TEXCOORD2, 3: стороны
Shader "IMAGO/Clear"
{
    SubShader
    {
        Tags { "RenderType"="Transparent" "RenderPipeline"="UniversalPipeline" "Queue"="Transparent-20" }

        Pass
        {
            Name "ImagoForward"
            Tags { "LightMode"="UniversalForward" }
            Cull Off
            ZWrite Off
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
            TEXTURE2D(_ImagoClear);             // 64 × 64: разбито ли, куда попали
            SAMPLER(sampler_ImagoClear);
            float _ImagoPx;                     // сколько метров в одной точке экрана на расстоянии метра
            float _ImagoSnap;

            struct Attributes
            {
                float4 positionOS : POSITION;
                float4 color : COLOR;
                float4 q : TEXCOORD0;
                float4 kind : TEXCOORD1;
                float4 ax : TEXCOORD2;
                float4 ay : TEXCOORD3;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 viewWS : TEXCOORD0;
                float2 q : TEXCOORD1;
                float3 light : TEXCOORD2;
                float3 ax : TEXCOORD3;
                float3 ay : TEXCOORD4;
                nointerpolation float4 kind : TEXCOORD5;
                nointerpolation float4 hit : TEXCOORD6;
                nointerpolation float2 s : TEXCOORD7;
            };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 p = TransformObjectToWorld(v.positionOS.xyz);
                float4 cs = TransformWorldToHClip(p);
                if (_ImagoSnap > 0.5 && cs.w > 0.001)
                {
                    float2 grid = float2(_ImagoSnap * (_ScreenParams.x / _ScreenParams.y), _ImagoSnap);
                    cs.xy = round(cs.xy / cs.w * grid) / grid * cs.w;
                }
                o.positionCS = cs;
                o.viewWS = p - GetCameraPositionWS();
                o.q = v.q.xy;
                o.s = v.q.zw;
                o.light = v.color.rgb * 2.0;
                o.ax = v.ax.xyz;
                o.ay = v.ay.xyz;
                o.kind = v.kind;
                float id = floor(v.kind.w + 0.5), row = floor(id / 64.0);
                o.hit = SAMPLE_TEXTURE2D_LOD(_ImagoClear, sampler_ImagoClear, float2((id - row * 64.0 + 0.5) / 64.0, (row + 0.5) / 64.0), 0.0);
                return o;
            }

            float h1(float n) { return frac(sin(n * 12.9898) * 43758.5453); }
            float md(float a, float b) { return a - b * floor(a / b); }

            half4 frag(Varyings i) : SV_Target
            {
                float dist = max(length(i.viewWS), 0.01), kind = i.kind.x, st = i.kind.y, sd = i.kind.z, broke = i.hit.x;
                float3 e = -i.viewWS / dist, X = normalize(i.ax), n = normalize(cross(i.ay, i.ax)), Y = cross(X, n);
                float face = dot(n, e) < 0.0 ? -1.0 : 1.0, fp = dist * _ImagoPx / max(0.25, abs(dot(e, n))), pre = st > 0.5 && st < 1.5 ? 1.0 : 0.0, web = st > 1.5 ? 1.0 : 0.0;
                float2 S = i.s;

                // дыра с зубцами по раме — от места удара; у целого в трещинах — паутина без дыры
                float2 a = (i.q - (broke > 0.0 ? i.hit.yz : float2(0.28 + 0.44 * h1(sd), 0.32 + 0.36 * h1(sd + 1.0)))) * S;
                float rim = 0.0, crack = 0.0, milk = 0.0;
                if (broke > 0.0 || pre > 0.5 || web > 0.5)
                {
                    float hard = max(broke, pre), am = hard * (kind > 0.5 ? 1.18 : 1.0), an = atan2(a.y, a.x) / 6.2831853 + 0.5, N = kind > 0.5 ? 23.0 : 17.0, t6 = an * 6.2831853, r = length(a);
                    float k = md(an * N + web * (0.42 * sin(t6 * 3.0 + sd) + 0.36 * sin(t6 * 7.0 + sd * 2.0) + 0.045 * sin(r * 11.0 + sd * 3.0 + t6 * 5.0)), N), j = floor(k), f = k - j;
                    float g0 = h1(j + sd), g1 = h1(md(j + 1.0, N) + sd), g2 = h1(j + sd + 50.0), m = 0.25 + 0.5 * g2, R0 = 0.62 * min(S.x, S.y) + 0.38 * max(S.x, S.y);
                    float r1 = R0 * (0.62 + 0.55 * g0), r2 = R0 * (0.62 + 0.55 * g1), rm = R0 * (0.20 + 0.42 * g2), R = (f < m ? lerp(r1, rm, f / m) : lerp(rm, r2, (f - m) / (1.0 - m))) * am;
                    float px = (r - R) / max(fwidth(r - R), 1e-5);
                    if (hard > 0.0) clip(r - R);
                    float w = min(f, 1.0 - f) * 6.2831853 / N * r;
                    rim = smoothstep(max(1.7, 0.010 / fp), 0.0, px) * hard;
                    crack = smoothstep(0.004 + fp * 1.1, 0.0, w) * 0.65;
                    if (web > 0.5 && broke <= 0.0)
                    {
                        float rr = r / R0, q1 = sqrt(rr) * 5.0 + (h1(j + sd) - 0.5) * 1.3 + (f - 0.5) * (h1(j + sd + 9.0) - 0.5) * 1.6, ring = abs(frac(q1) - 0.5) * R0 * 0.30;
                        float keep = step(0.42, h1(floor(q1) * 7.0 + j * 3.0 + sd)), lng = step(rr, 0.25 + 1.1 * h1(j + sd + 17.0) * h1(j + sd + 23.0));
                        crack = (crack * (0.30 + 0.70 * lng) * smoothstep(0.0, 0.25, 0.22 + 1.5 * h1(j + sd + 31.0) * h1(j + sd + 37.0) - rr) + smoothstep(0.004 + fp, 0.0, ring) * 0.55 * keep * lng) * smoothstep(1.35, 0.10, rr);
                        milk = smoothstep(0.13, 0.0, rr) * 0.5;
                    }
                }

                float3 N2 = n * face, wob = float3(h1(sd + 60.0) - 0.5, h1(sd + 61.0) - 0.5, h1(sd + 62.0) - 0.5) * 0.030;
                float bul = kind > 1.5 ? 0.30 : kind > 0.5 ? 0.46 : 0.0;                 // гнутое стекло машин и кабины: отражение едет по кривизне
                float2 gq = i.q * S;
                float4 sm = SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, gq * 0.21 + sd * 0.13), gr = SAMPLE_TEXTURE2D(_ImagoGrain, sampler_ImagoGrain, gq * float2(1.3, 0.35) + sd);
                wob += (sm.rgb - 0.5) * 0.022;
                float3 gn = normalize(N2 + (X * (i.q.x - 0.5) + Y * (i.q.y - 0.5) * 0.8) * (bul * 2.0 * face) + wob), r3 = reflect(-e, gn);
                float nv = clamp(dot(gn, e), 0.0, 1.0), F = 0.075 + 0.925 * pow(1.0 - nv, 5.0), lum = max(i.light.r, max(i.light.g, i.light.b)), occ = 0.25 + 0.75 * smoothstep(0.05, 0.35, lum);
                float3 rf = ImagoMirror(r3, 0.02);
                rf = rf * rf * 1.5 + rf * 0.12;
                float gs = max(dot(r3, _ImagoSun), 0.0);
                float3 glint = (float3(3.4, 1.9, 0.85) * pow(gs, 900.0) + float3(0.9, 0.42, 0.14) * (pow(gs, 40.0) * 0.45)) * smoothstep(0.30, 0.65, lum);
                float edge = min(min(i.q.x, 1.0 - i.q.x) * S.x, min(i.q.y, 1.0 - i.q.y) * S.y), low = smoothstep(0.55, 0.0, i.q.y);
                float dirt = clamp(smoothstep(0.22, 0.0, edge) * 0.26 + smoothstep(0.42, 0.85, sm.r) * 0.30 + smoothstep(0.55, 0.9, gr.r) * 0.13 + low * 0.10 * sm.g, 0.0, 0.55);
                float base = kind > 1.5 ? 0.20 : kind > 0.5 ? 0.17 : 0.09, al = clamp(1.0 - (1.0 - base) * (1.0 - dirt * 0.72) * (1.0 - F * 0.75), 0.0, 0.97);      // сколько закрывает собой
                float3 col = float3(0.020, 0.034, 0.034) * base + float3(0.33, 0.30, 0.265) * (i.light * 0.9 + 0.04) * (dirt * 0.62) + (rf * (F * 2.7) + glint * (0.25 + F)) * (occ * (1.0 - dirt * 0.6));
                float thin = smoothstep(0.055, 0.010, fp), ln = clamp(rim + crack, 0.0, 1.0) * thin + milk * 0.35;
                col += (rim * float3(0.52, 0.66, 0.64) + (crack + milk * 0.5) * float3(0.55, 0.66, 0.68)) * (0.28 + lum * 0.65 + rf * 1.1) * thin;
                al = clamp(al + ln * 0.5, 0.0, 0.98);
                col += ImagoLive(i.viewWS + GetCameraPositionWS(), N2) * (0.03 + dirt * 0.14);
                float3 through, air = ImagoAirTint(i.viewWS, dist, through);
                col = col / al * through + air * (1.0 - through);
            #if defined(UNITY_COLORSPACE_GAMMA)
                return half4(col * al, al);
            #else
                float keepB = pow(1.0 - al, 2.2);                                    // в линейном проекте смешивание другое: доля, при которой глаз видит то же, что в приложении
                return half4(ImagoToLinear(col) * (1.0 - keepB), 1.0 - keepB);
            #endif
            }
            ENDHLSL
        }
    }

    FallBack Off
}
