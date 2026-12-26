// СОБРАНО КОМАНДОЙ unity_export/mk_limb_shaders.py из ImagoAgnec.shader. Руками не править.
// Раненый враг и отлетевший кусок: та же статуя, у которой показаны только уцелевшие части. Отдельный шейдер, потому что discard в сплошном дорого стоит видеочипам Apple.
// IMAGO — шейдер Агнца: тот же ретро-свет, что у мира, плюс трещины с мясом у плеч и бёдер.
// uv2.x — маска шва (1 у сустава, 0 дальше), uv2.y — номер сустава (0 плечо R, 1 плечо L, 2 бедро R, 3 бедро L).
// _Open — насколько раскрыт каждый сустав (0..1), выставляет AgnecAnimator каждый кадр.
// Альфа _FleshTex — расстояние до трещины: мясо видно там, где оно меньше ширины трещины.
// _Hurt 0..1 — насколько ранен: по мрамору идут трещины с мясом и потёки крови. _Fx — вспышка от попадания, ярость, оглушение.
// Весь расчёт — в цветах «как на экране» (sRGB), в точности как js/game/enemy-view.js: так статуи такие же, как в приложении; в цвета проекта переводим в конце.
// TEXCOORD2 — точка тела в покое: рисунок ран держится за тело, а не плывёт при движении.
Shader "IMAGO/AgnecCut"
{
    Properties
    {
        _MainTex ("Atlas", 2D) = "white" {}
        _Color ("Tint", Color) = (1,1,1,1)
        _EmissionStrength ("Emission From Alpha", Float) = 2
        _RealtimeLight ("Realtime Light (0/1)", Float) = 0
        _LightMix ("Realtime Light Mix", Range(0,1)) = 1
        _FlatLevel ("Flat Light Level", Float) = 1
        _FleshTex ("Flesh (A = crack distance)", 2D) = "black" {}
        _Open ("Joint Open (R arm, L arm, R leg, L leg)", Vector) = (0,0,0,0)
        _CrackWidth ("Max Crack Width", Float) = 0.3125
        _Hurt ("Wounded (0..1)", Float) = 0
        _Fx ("Hit Flash, Rage, Stun", Vector) = (0,0,0,0)
        _Stone ("Plain Stone (0/1)", Float) = 0
        _Born ("Fresh From The Rift (0..1)", Float) = 0
        [HideInInspector] _Copy ("Copies", Vector) = (0,0,0,0)
        [HideInInspector] _La0 ("Limb", Vector) = (-9,9,0,0)
        [HideInInspector] _Lb0 ("Limb", Vector) = (0,0,0,0)
        [HideInInspector] _Lc0 ("Limb", Vector) = (0.1,1,0,0)
        [HideInInspector] _La1 ("Limb", Vector) = (-9,9,0,0)
        [HideInInspector] _Lb1 ("Limb", Vector) = (0,0,0,0)
        [HideInInspector] _Lc1 ("Limb", Vector) = (0.1,1,0,0)
        [HideInInspector] _La2 ("Limb", Vector) = (-9,9,0,0)
        [HideInInspector] _Lb2 ("Limb", Vector) = (0,0,0,0)
        [HideInInspector] _Lc2 ("Limb", Vector) = (0.1,1,0,0)
        [HideInInspector] _La3 ("Limb", Vector) = (-9,9,0,0)
        [HideInInspector] _Lb3 ("Limb", Vector) = (0,0,0,0)
        [HideInInspector] _Lc3 ("Limb", Vector) = (0.1,1,0,0)
        [HideInInspector] _La4 ("Limb", Vector) = (-9,9,0,0)
        [HideInInspector] _Lb4 ("Limb", Vector) = (0,0,0,0)
        [HideInInspector] _Lc4 ("Limb", Vector) = (0.1,1,0,0)
        [HideInInspector] _La5 ("Limb", Vector) = (-9,9,0,0)
        [HideInInspector] _Lb5 ("Limb", Vector) = (0,0,0,0)
        [HideInInspector] _Lc5 ("Limb", Vector) = (0.1,1,0,0)
        [HideInInspector] _La6 ("Limb", Vector) = (-9,9,0,0)
        [HideInInspector] _Lb6 ("Limb", Vector) = (0,0,0,0)
        [HideInInspector] _Lc6 ("Limb", Vector) = (0.1,1,0,0)
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        TEXTURE2D(_MainTex);
        SAMPLER(sampler_MainTex);
        TEXTURE2D(_FleshTex);
        SAMPLER(sampler_FleshTex);

        CBUFFER_START(UnityPerMaterial)
            float4 _MainTex_ST;
            half4 _Color;
            half _EmissionStrength;
            half _RealtimeLight;
            half _LightMix;
            half _FlatLevel;
            float4 _Open;
            float _CrackWidth;
            float _Hurt;
            float4 _Fx;
            float _Born;
            float _Stone;
            float4 _Copy;
            float4 _La0, _Lb0, _Lc0, _La1, _Lb1, _Lc1, _La2, _Lb2, _Lc2, _La3, _Lb3, _Lc3, _La4, _Lb4, _Lc4, _La5, _Lb5, _Lc5, _La6, _Lb6, _Lc6;
        CBUFFER_END
        #define IMAGO_COPY_IN_BUFFER 1
        #include "ImagoCopies.hlsl"

        // Глобальные значения выставляются из скриптов (RetroCamera, Palette).
        float _ImagoSnap;
        half4 _ImagoAmbSky;
        half4 _ImagoAmbGround;

        #include "ImagoLimbCore.hlsl"
        // Что осталось от части номер id (0 левая рука, 1 правая, 2 левая нога, 3 правая, 4 левое крыло, 5 правое, 6 хребет с головой)
        float4 LimbA(float id) { int i = int(id + 0.5); return i == 0 ? _La0 : i == 1 ? _La1 : i == 2 ? _La2 : i == 3 ? _La3 : i == 4 ? _La4 : i == 5 ? _La5 : _La6; }
        float4 LimbB(float id) { int i = int(id + 0.5); return i == 0 ? _Lb0 : i == 1 ? _Lb1 : i == 2 ? _Lb2 : i == 3 ? _Lb3 : i == 4 ? _Lb4 : i == 5 ? _Lb5 : _Lb6; }
        float4 LimbC(float id) { int i = int(id + 0.5); return i == 0 ? _Lc0 : i == 1 ? _Lc1 : i == 2 ? _Lc2 : i == 3 ? _Lc3 : i == 4 ? _Lc4 : i == 5 ? _Lc5 : _Lc6; }
        static const float4 Nowhere = float4(2.0, 2.0, 2.0, 1.0);      // этой части у куска нет

        // Отлетевший кусок: таких в кадре десятки, поэтому рисуются пачкой. У каждого свой ряд в _ImagoRows: истлел ли, границы частей (по три точки) и кости (по три строки матрицы). Пишет LimbRows.cs.
        TEXTURE2D(_ImagoRows);
        float4 RowTexel(int x, int y) { return LOAD_TEXTURE2D(_ImagoRows, int2(x, y)); }
        struct CutAt { float3 p, n; float4 a, b, c; float ash; };
        void CutBone(float b, float w, int y, inout float4 x0, inout float4 x1, inout float4 x2)
        {
            if (w < 0.004) return;
            int k = 25 + int(b + 0.5) * 3;
            x0 += RowTexel(k, y) * w; x1 += RowTexel(k + 1, y) * w; x2 += RowTexel(k + 2, y) * w;
        }
        CutAt CutPoint(float3 p, float3 n, float4 cut, float4 bi, float4 bw, uint id)
        {
            CutAt o;
            if (_Copy.z > 0.5)
            {
                int y = int(CopyTexel(id, 0).x + 0.5), l = 4 + int(cut.w + 0.5) * 3;
                float4 x0 = float4(0.0, 0.0, 0.0, 0.0), x1 = x0, x2 = x0;
                o.a = RowTexel(l, y); o.b = RowTexel(l + 1, y); o.c = RowTexel(l + 2, y); o.ash = RowTexel(0, y).x;
                CutBone(bi.x, bw.x, y, x0, x1, x2); CutBone(bi.y, bw.y, y, x0, x1, x2); CutBone(bi.z, bw.z, y, x0, x1, x2); CutBone(bi.w, bw.w, y, x0, x1, x2);
                float4 q = float4(o.ash > 0.0 ? p + ashCurl(p, o.ash) : p, 1.0);
                o.p = float3(dot(x0, q), dot(x1, q), dot(x2, q)); o.n = normalize(float3(dot(x0.xyz, n), dot(x1.xyz, n), dot(x2.xyz, n)));
            }
            else { o.p = TransformObjectToWorld(p); o.n = TransformObjectToWorldNormal(n); o.a = LimbA(cut.w); o.b = LimbB(cut.w); o.c = LimbC(cut.w); o.ash = 0.0; }
            return o;
        }
        // всё, чего здесь нет: за краем среза и там, где уже истлело. left — сколько осталось до дыры
        bool CutGone(float4 cs, float4 ca, float4 cb, float3 rest, out float away, out float left)
        {
            left = 9.0;
            if (!LimbCut(cs.xyz, ca, cb, away)) return true;
            if (cs.w > 0.0) { left = ashLeft(rest, cs.w); if (left < 0.0) return true; }
            return false;
        }

        // Дрожание вершин в духе PS1: позиция привязывается к сетке пикселей экрана.
        float4 ImagoSnap(float4 cs)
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
            Cull Off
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
            #include "ImagoShadow.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS   : NORMAL;
                float2 uv         : TEXCOORD0;
                float2 uv2        : TEXCOORD1;
                float3 rest       : TEXCOORD2;
                float4 cut        : TEXCOORD3;       // место вдоль части, точка сечения, номер части
                float4 bi         : TEXCOORD4;       // у кусков: кости и их веса
                float4 bw         : TEXCOORD5;
                uint   id         : SV_InstanceID;
                half4  color      : COLOR;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float2 uv         : TEXCOORD0;
                half4  light      : TEXCOORD1;
                float3 viewWS     : TEXCOORD4;
                float2 seam       : TEXCOORD3;
                float3 rest       : TEXCOORD5;
                float3 normalWS   : TEXCOORD6;
                float  sun        : TEXCOORD7;
                float3 tint       : TEXCOORD8;
                float4 cs         : TEXCOORD2;       // w — насколько истлел
                nointerpolation float4 ca : TEXCOORD9;
                nointerpolation float4 cb : TEXCOORD10;
                nointerpolation float4 cc : TEXCOORD11;
            };

            float h3(float3 p) { p = frac(p * 0.3183 + float3(0.1, 0.23, 0.37)); p *= 17.0; return frac(p.x * p.y * p.z * (p.x + p.y + p.z)); }
            float n3(float3 x)
            {
                float3 i = floor(x), f = frac(x);
                f = f * f * (3.0 - 2.0 * f);
                return lerp(lerp(lerp(h3(i), h3(i + float3(1.0, 0.0, 0.0)), f.x), lerp(h3(i + float3(0.0, 1.0, 0.0)), h3(i + float3(1.0, 1.0, 0.0)), f.x), f.y),
                            lerp(lerp(h3(i + float3(0.0, 0.0, 1.0)), h3(i + float3(1.0, 0.0, 1.0)), f.x), lerp(h3(i + float3(0.0, 1.0, 1.0)), h3(i + float3(1.0, 1.0, 1.0)), f.x), f.y), f.z);
            }

            Varyings vert(Attributes v)
            {
                Varyings o;
                CutAt k = CutPoint(v.positionOS.xyz, v.normalOS, v.cut, v.bi, v.bw, v.id);
                float3 posWS = k.p;
                float4 cs = TransformWorldToHClip(posWS);
                o.viewWS = posWS - GetCameraPositionWS();
                o.positionCS = ImagoSnap(cs);

                float3 L = v.color.rgb;                          // свет — «как на экране», множитель рисунка
                o.sun = ImagoCity(posWS + _ImagoSun * 0.4);      // дома закрывают закат — в их тени статуя темнее
                if (_RealtimeLight > 0.5)
                {
                    float3 nWS = k.n;
                    float ndl = saturate(dot(nWS, _ImagoSun)) * o.sun, up = nWS.y * 0.5 + 0.5;
                    if (_Stone > 0.5) L *= lerp(float3(0.42, 0.36, 0.33), float3(0.62, 0.64, 0.72), up) + _ImagoSunC * 0.9 * ndl;      // стена мага, камни
                    else
                    {
                        // _LightMix < 1: свет «нарисован» в текстуре, сцена лишь слегка его подкрашивает
                        float3 lit = lerp(_ImagoAmbGround.rgb, _ImagoAmbSky.rgb, up) * 1.15 + _ImagoSunC * 1.25 * ndl;
                        L *= lerp(float3(_FlatLevel, _FlatLevel, _FlatLevel), lit, _LightMix);
                    }
                }
                o.light = half4(L * ImagoToScreen(_Color.rgb), 1.0);
                o.tint = v.color.rgb;
                o.uv = TRANSFORM_TEX(v.uv, _MainTex);
                o.seam = v.uv2;
                o.rest = v.rest;
                o.normalWS = k.n;
                o.cs = float4(v.cut.xyz, k.ash); o.ca = k.a; o.cb = k.b; o.cc = k.c;
                if (o.ca.x >= o.ca.y) o.positionCS = Nowhere;
                return o;
            }

            float3 h33(float3 p){ p = frac(p * float3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return frac((p.xxy + p.yxx) * p.zyx); }
            // клетки разлома: x — до границы, y — номер клетки
            float2 shard(float3 x){ float3 i = floor(x - 0.5), f = x - i; float a = 9.0, b = 9.0, id = 0.0; for (int k = 0; k < 8; k++){ float3 g = float3(float(k & 1), float((k >> 1) & 1), float(k >> 2)), h = h33(i + g), r = g + 0.18 + h * 0.64 - f; float d = dot(r, r); if (d < a){ b = a; a = d; id = h.x + h.y * 3.0; } else if (d < b) b = d; } return float2(sqrt(b) - sqrt(a), frac(id * 7.31)); }

            // трещины, пока часть ещё держится; у среза мрамор потрескан и залит кровью
            float3 CutLook(float3 c, float away, float3 vCs, float4 vCa, float4 vCc, float3 vP, float3 vL, float3 vW, float3 vN, float4 vFx, bool back)
            {
                float R = vCc.x, k = 0.0, wide = 0.0; float3 wc = vP / (R * 1.25); wc += (float3(n3(wc * 1.7), n3(wc * 1.7 + 5.0), n3(wc * 1.7 + 11.0)) - 0.5) * 0.9 + (float3(n3(wc * 5.0), n3(wc * 5.0 + 5.0), n3(wc * 5.0 + 11.0)) - 0.5) * 0.22; float3 bl3 = float3(0.30, 0.012, 0.010) * vL;
                if (vCa.z > 0.0){ k = vCa.z * smoothstep(R * (1.2 + 3.4 * vCa.z), R * 0.3, abs(vCs.x - vCa.w)); } if (away < 1.0) k = max(k, 0.62 * smoothstep(R * 1.9, R * 0.1, away));      // у среза мрамор тоже потрескан
                if (k > 0.02){ float2 s1 = shard(wc), s2 = shard(wc * 2.3 + 7.0); wide = lerp(0.02, 0.15, k); float gone = step(s1.y, k * k * 0.42 - 0.04) * step(0.25, k), d1 = s1.x + (n3(vP / R * 9.0) - 0.5) * 0.05, l1 = 1.0 - smoothstep(wide * 0.45, wide, d1), l2 = (1.0 - smoothstep(0.02, 0.05 + 0.05 * k, s2.x)) * smoothstep(0.35, 0.8, k) * 0.8;
                float2 gd = float2(ddx(d1), ddy(d1)); float em = clamp(dot(normalize(gd + 1e-5), float2(-0.6, 0.8)), -1.0, 1.0); float chipE = smoothstep(wide * 2.6, wide * 1.1, d1) * (1.0 - l1); c *= 1.0 + 0.40 * em * chipE;      // кромки трещин ловят свет
                float3 fl = lerp(float3(0.44, 0.045, 0.036), float3(0.20, 0.012, 0.012), smoothstep(0.3, 0.7, n3(float3(vCs.yz / R * 3.0, vCs.x / R * 0.6) * 4.0))) * (0.8 + 0.5 * n3(vP / R * 14.0)) * vL; float sh = smoothstep(0.0, 0.32, s1.x);
                c = lerp(c, fl * (0.35 + 0.75 * sh), gone * smoothstep(0.015, 0.05, s1.x)); c = lerp(c, float3(0.10, 0.006, 0.006) * (0.5 + vL * 0.7), max(l1 * (1.0 - gone * 0.5), l2)); float gl = pow(max(dot(normalize(normalize(-vW) + _ImagoSun), normalize(vN)), 0.0), 40.0); c += gone * gl * float3(0.7, 0.55, 0.5); }
                float so = 0.0; if (away < R * 2.6 || k > 0.02){ float st2 = n3(float3(vCs.yz / R * 4.2, vCs.x / R * 0.9) + 3.0) * 0.62 + n3(float3(vCs.yz / R * 11.0, vCs.x / R * 2.2)) * 0.38, big = n3(vP / R * 1.7 + 9.0), dr = n3(vP / R * 13.0), dp = n3(vP / R * 6.0 + 4.0), near = away < 9.0 ? 1.0 - clamp(away / (min(R, 0.13) * (0.10 + 2.3 * big * big * 1.4)), 0.0, 1.0) : 0.0;
                so = smoothstep(0.0, 0.05, near * 0.8 + (st2 - 0.60) * 1.5) * step(0.001, near); so = max(so, near > 0.0 ? 1.0 - smoothstep(0.03, 0.10, away / R) : 0.0); so = max(so, away < R * 2.6 ? smoothstep(0.76, 0.80, dp + 0.10 * smoothstep(R * 2.0, 0.0, away)) * step(away, R * 2.6) : 0.0);      // у среза залито, дальше — потёки и брызги с чётким краем
                so = max(so, k * smoothstep(0.62, 0.66, st2 + k * 0.10)); float3 bn = normalize(normalize(vN) + (float3(dr, dp, st2) - 0.5) * 0.35); c = lerp(c, float3(0.34, 0.010, 0.009) * (0.45 + 0.75 * st2 + 0.25 * dr) * vL, so * 0.94); c += so * (pow(max(dot(normalize(normalize(-vW) + _ImagoSun), bn), 0.0), 60.0) * float3(1.0, 0.8, 0.7) * vFx.w + 0.10 * pow(1.0 - max(dot(bn, normalize(-vW)), 0.0), 3.0)); }

                if (back) c = float3(0.16, 0.012, 0.011) * (0.4 + vL * 0.6);
                return c;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float away, left;
                if (CutGone(i.cs, i.ca, i.cb, i.rest, away, left)) discard;
                float3 posWS = i.viewWS + GetCameraPositionWS(), n = normalize(i.normalWS), e = normalize(-i.viewWS);
                float3 gn = cross(ddx(i.viewWS), ddy(i.viewWS));
                bool back = dot(gn, n) * dot(gn, e) < 0.0;       // видна изнанка
                float3 L = i.light.rgb + ImagoLive(posWS, n) * i.tint * (_Stone > 0.5 ? 1.0 : 0.9);      // вспышки боя
                float3 c = ImagoToScreen(SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv).rgb) * L;
                if (_ImagoShK.y > 0.5)                           // тень от соседа и от собственной руки
                {
                    float nl = dot(n, _ImagoSun);
                    if (nl > 0.0 && i.sun > 0.01) c *= lerp(float3(1.0, 1.0, 1.0), float3(0.62, 0.66, 0.76), (1.0 - ImagoLiveSun(posWS + n * 0.05)) * smoothstep(0.0, 0.2, nl) * i.sun);
                }
                float j = i.seam.y;
                float op = j < 0.5 ? _Open.x : (j < 1.5 ? _Open.y : (j < 2.5 ? _Open.z : _Open.w));
                float cw = i.seam.x * op * _CrackWidth;
                if (_Hurt > 0.01 && _CrackWidth > 0.001) cw = max(cw, smoothstep(0.62 - 0.5 * _Hurt, 0.9 - 0.45 * _Hurt, n3(i.rest * 5.0 + 3.0)) * (0.05 + 0.20 * _Hurt));
                if (cw > 0.03)      // тоньше видимой ширины щель не рисуем — иначе рваные «провода»
                {
                    float4 fl = SAMPLE_TEXTURE2D(_FleshTex, sampler_FleshTex, i.uv);
                    float fade = saturate((cw - 0.03) / 0.05), edge = 1.0 - fade * 0.45 * (1.0 - saturate((fl.a - cw) / 0.08));
                    c = fl.a < cw ? ImagoToScreen(fl.rgb) * L * 1.05 : c * edge;
                }
                if (_Hurt > 0.01)    // кровь на мраморе: потёки сверху вниз, чем сильнее ранен — тем больше
                {
                    float k = n3(i.rest * 2.7 + 5.0) * 0.65 + n3(i.rest * 6.5) * 0.35;
                    float st = n3(float3(i.rest.x * 26.0, i.rest.y * 2.4, i.rest.z * 26.0) + 11.0) * 0.7 + n3(float3(i.rest.x * 60.0, i.rest.y * 5.0, i.rest.z * 60.0)) * 0.3;
                    float w = smoothstep(0.80 - 0.34 * _Hurt, 0.95 - 0.34 * _Hurt, k), m = smoothstep(0.66 - 0.34 * w, 0.72 - 0.30 * w, st) * smoothstep(0.02, 0.25, w);
                    c = lerp(c, float3(0.30, 0.014, 0.012) * L * (0.85 + 0.5 * st), m * 0.9);
                    c += m * pow(max(dot(normalize(e + _ImagoSun), n), 0.0), 24.0) * float3(0.50, 0.42, 0.40);
                }
                c = CutLook(c, away, i.cs.xyz, i.ca, i.cc, i.rest, L, i.viewWS, n, float4(0.0, 0.0, 0.0, i.sun), back);
                if (left < 0.2) c = ashLook(c, left, L, i.rest);
                float rm = 1.0 - abs(dot(n, e)), rim = rm * rm;
                c = lerp(c, float3(1.0, 0.10, 0.05) * (0.35 + 0.9 * dot(c, float3(0.33, 0.33, 0.33))), _Fx.y * 0.42) + float3(1.0, 0.08, 0.03) * rim * _Fx.y * 0.7;      // ярость
                c = lerp(c, float3(1.0, 0.86, 0.80), _Fx.x * 0.55) + float3(0.62, 0.20, 0.95) * rim * _Fx.z;      // попадание; оглушение
                if (_Born > 0.004)   // только что из провала: мрамор раскалён докрасна и остывает пятнами
                {
                    float b = _Born, k = n3(i.rest * 6.0 + 2.0) * 0.62 + n3(i.rest * 15.0) * 0.38 + 0.12, at = 1.05 - b * 1.15;
                    float h = smoothstep(at, at + 0.40, k), ed = smoothstep(0.10, 0.0, abs(k - at)) * smoothstep(0.0, 0.2, b);
                    float3 g = lerp(float3(0.80, 0.045, 0.012), float3(1.20, 0.46, 0.13), h * b);
                    c = lerp(c, g * (0.35 + 0.95 * dot(c, float3(0.33, 0.33, 0.33)) + 0.5 * h * (0.4 + n3(i.rest * 9.0 + 7.0))), saturate(max(h, b * 0.55) * 1.1) * smoothstep(0.0, 0.25, b)) + float3(1.2, 0.32, 0.08) * (ed * 0.8 + rim * b * 0.9);
                }
                // смог между глазом и точкой — тот же, что у неба
                float3 t, a = ImagoAirTint(i.viewWS, length(i.viewWS), t);
                return half4(ImagoToLinear(c * t + a * (1.0 - t)), 1.0);
            }
            ENDHLSL
        }

        // Тень от солнца: её бросают враги (дома — нет, их свет уже запечён)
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
            #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

            float3 _LightDirection;

            struct SA { float4 positionOS : POSITION; float3 normalOS : NORMAL; float4 cut : TEXCOORD3; float4 bi : TEXCOORD4; float4 bw : TEXCOORD5; uint id : SV_InstanceID; };
            struct SV { float4 positionCS : SV_POSITION; float4 cs : TEXCOORD0; nointerpolation float4 ca : TEXCOORD1; nointerpolation float4 cb : TEXCOORD2; float3 rest : TEXCOORD3; };

            SV svert(SA v)
            {
                SV o;
                CutAt k = CutPoint(v.positionOS.xyz, v.normalOS, v.cut, v.bi, v.bw, v.id);
                float3 p = k.p, n = k.n;
                o.positionCS = TransformWorldToHClip(ApplyShadowBias(p, n, _LightDirection));
            #if UNITY_REVERSED_Z
                o.positionCS.z = min(o.positionCS.z, UNITY_NEAR_CLIP_VALUE);
            #else
                o.positionCS.z = max(o.positionCS.z, UNITY_NEAR_CLIP_VALUE);
            #endif
                o.cs = float4(v.cut.xyz, k.ash); o.ca = k.a; o.cb = k.b; o.rest = v.positionOS.xyz;
                if (o.ca.x >= o.ca.y) o.positionCS = Nowhere;
                return o;
            }

            half4 sfrag(SV i) : SV_Target { float away, left; if (CutGone(i.cs, i.ca, i.cb, i.rest, away, left)) discard; return 0; }
            ENDHLSL
        }

        // Нужны, если в настройках URP включены depth prepass / depth priming / SSAO.
        Pass
        {
            Name "DepthOnly"
            Tags { "LightMode"="DepthOnly" }
            ZWrite On
            ColorMask R
            Cull Off

            HLSLPROGRAM
            #pragma vertex dvert
            #pragma fragment dfrag
            #pragma target 3.5

            struct DA { float4 positionOS : POSITION; float4 cut : TEXCOORD3; float4 bi : TEXCOORD4; float4 bw : TEXCOORD5; uint id : SV_InstanceID; };
            struct DV { float4 positionCS : SV_POSITION; float4 cs : TEXCOORD0; nointerpolation float4 ca : TEXCOORD1; nointerpolation float4 cb : TEXCOORD2; float3 rest : TEXCOORD3; };

            DV dvert(DA v)
            {
                DV o;
                CutAt k = CutPoint(v.positionOS.xyz, float3(0.0, 1.0, 0.0), v.cut, v.bi, v.bw, v.id);
                o.positionCS = ImagoSnap(TransformWorldToHClip(k.p));
                o.cs = float4(v.cut.xyz, k.ash); o.ca = k.a; o.cb = k.b; o.rest = v.positionOS.xyz;
                if (o.ca.x >= o.ca.y) o.positionCS = Nowhere;
                return o;
            }

            half4 dfrag(DV i) : SV_Target { float away, left; if (CutGone(i.cs, i.ca, i.cb, i.rest, away, left)) discard; return half4(i.positionCS.z, 0.0, 0.0, 0.0); }
            ENDHLSL
        }

        Pass
        {
            Name "DepthNormals"
            Tags { "LightMode"="DepthNormals" }
            ZWrite On
            Cull Off

            HLSLPROGRAM
            #pragma vertex nvert
            #pragma fragment nfrag
            #pragma target 3.5

            struct NA { float4 positionOS : POSITION; float3 normalOS : NORMAL; float4 cut : TEXCOORD3; float4 bi : TEXCOORD4; float4 bw : TEXCOORD5; uint id : SV_InstanceID; };
            struct NV { float4 positionCS : SV_POSITION; float3 normalWS : TEXCOORD0; float4 cs : TEXCOORD1; nointerpolation float4 ca : TEXCOORD2; nointerpolation float4 cb : TEXCOORD3; float3 rest : TEXCOORD4; };

            NV nvert(NA v)
            {
                NV o;
                CutAt k = CutPoint(v.positionOS.xyz, v.normalOS, v.cut, v.bi, v.bw, v.id);
                o.positionCS = ImagoSnap(TransformWorldToHClip(k.p));
                o.normalWS = k.n;
                o.cs = float4(v.cut.xyz, k.ash); o.ca = k.a; o.cb = k.b; o.rest = v.positionOS.xyz;
                if (o.ca.x >= o.ca.y) o.positionCS = Nowhere;
                return o;
            }

            half4 nfrag(NV i) : SV_Target { float away, left; if (CutGone(i.cs, i.ca, i.cb, i.rest, away, left)) discard; return half4(normalize(i.normalWS), 0.0); }
            ENDHLSL
        }
    }

    FallBack Off
}
