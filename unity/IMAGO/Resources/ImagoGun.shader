// IMAGO — оружие героя, летящие диски, гильзы и бочки. У каждой вершины модели (Resources/Arsenal/guns.bytes) записаны материал, стёртая кромка, тень, номер подвижной части и сторона рисунка.
// Рисунок у каждой модели свой, запечён по её форме (Resources/Arsenal/Skins): _TC цвет, _TN наклон и тень, _TM металл и шероховатость. Свет считается в линейных цветах, в металле отражается город вокруг (ImagoCity.hlsl).
// COLOR: оттенок и материал (0 сталь, 1 светлая, 2 красная эмаль, 3 резина, 4 огни и шкалы, 5 колба с плазмой, 6–7 латунь, 8 наклейка).
// TEXCOORD0 — наклейка, TEXCOORD1 — кромка, тень, часть, сторона рисунка. _Pm — матрицы частей (по 3 строки), их каждый кадр считает GunModel.
// Модель хранится «лицом к себе», по x зеркалится здесь (_Mirror) — как и руки героя. Рисунок — тот же, что в приложении (js/game/gun-mat.js).
Shader "IMAGO/Gun"
{
    Properties
    {
        _Det ("Wear", 2D) = "gray" {}
        _Dec ("Decals", 2D) = "black" {}
        _TC ("Skin Color", 2D) = "gray" {}
        _TN ("Skin Slope", 2D) = "gray" {}
        _TM ("Skin Metal", 2D) = "gray" {}
        _Has ("Has Skin", Float) = 0
        _Var ("Finish 0..2", Float) = 0
        _A ("Plasma Core", Vector) = (0.8, 0.97, 1, 0)
        _B ("Plasma Glow", Vector) = (0.12, 0.62, 1, 0)
        _Fc ("Flash Color", Vector) = (0.12, 0.62, 1, 0)
        _Mz ("Muzzle", Vector) = (0, 0, 0.5, 0)
        _R0 ("Side", Vector) = (0, 0, 0, 0)
        _R1 ("Top", Vector) = (0, 0, 0, 0)
        _R2 ("Back", Vector) = (0, 0, 0, 0)
        _R3 ("Barrels", Vector) = (0, 0, 0, 0)
        _T ("Time", Float) = 0
        _Ab ("Ability 0..1", Float) = 1
        _Ga ("Gauge 0..1", Float) = 1
        _Pw ("Plasma Power", Float) = 1
        _Fl ("Muzzle Flash", Float) = 0
        _Hot ("Overheat", Float) = 0
        _Chg ("Charge", Float) = 0
        _ViewModel ("First Person (0/1)", Float) = 0
        _World ("In World (0/1)", Float) = 0
        _Kind ("0 Gun, 1 Case, 2 Hull, 3 Drum", Float) = 0
        _Mirror ("Mirror X (-1/1)", Float) = -1
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull", Float) = 2
        [HideInInspector] _Loose ("Array Material", Float) = 0
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        TEXTURE2D(_Det);
        SAMPLER(sampler_Det);
        TEXTURE2D(_Dec);
        SAMPLER(sampler_Dec);
        TEXTURE2D(_TC);
        SAMPLER(sampler_TC);
        TEXTURE2D(_TN);
        SAMPLER(sampler_TN);
        TEXTURE2D(_TM);
        SAMPLER(sampler_TM);

        CBUFFER_START(UnityPerMaterial)
            float4 _A;
            float4 _B;
            float4 _Fc;
            float4 _Mz;
            float4 _R0;
            float4 _R1;
            float4 _R2;
            float4 _R3;
            float _Has;
            float _Var;
            float _T;
            float _Ab;
            float _Ga;
            float _Pw;
            float _Fl;
            float _Hot;
            float _Chg;
            float _ViewModel;
            float _World;
            float _Kind;
            float _Mirror;
        CBUFFER_END
        float4 _Pm[42];
        float _Loose;                        // вне общего буфера нарочно: иначе быстрый путь URP не передал бы массив материала
        float _ImagoVmScale;

        UNITY_INSTANCING_BUFFER_START(Props)
            UNITY_DEFINE_INSTANCED_PROP(float4, _Heat)      // гильза: жар, доля «ещё цела»; бочка: вот-вот рванёт, стоит ли на солнце
        UNITY_INSTANCING_BUFFER_END(Props)

        float4 GunClip(float4 cs)
        {
            if (_ViewModel > 0.5)
            {
                cs.xy *= max(_ImagoVmScale, 0.1);
            #if UNITY_REVERSED_Z
                cs.z = cs.w - 0.4 * (cs.w - 0.035);
            #else
                cs.z = -cs.w + 0.8 * (cs.w - 0.035);
            #endif
            }
            return cs;
        }

        float3 GunPoint(float3 v, float part)
        {
            int k = (int)(part + 0.5) * 3;
            float4 p = float4(v, 1.0 + _Loose);
            return float3(_Mirror * dot(_Pm[k], p), dot(_Pm[k + 1], p), dot(_Pm[k + 2], p));
        }

        float3 GunDir(float3 v, float part)
        {
            int k = (int)(part + 0.5) * 3;
            return float3(_Mirror * dot(_Pm[k].xyz, v), dot(_Pm[k + 1].xyz, v), dot(_Pm[k + 2].xyz, v));
        }
        ENDHLSL

        Pass
        {
            Name "ImagoForward"
            Tags { "LightMode"="UniversalForward" }
            Cull [_Cull]
            ZWrite On

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #pragma multi_compile_instancing
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"
            #include "ImagoCity.hlsl"

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS : NORMAL;
                float4 color : COLOR;
                float2 uv : TEXCOORD0;
                float4 ext : TEXCOORD1;
                UNITY_VERTEX_INPUT_INSTANCE_ID
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float4 uv : TEXCOORD0;              // zw — жар и доля (гильзы, бочки)
                float3 at : TEXCOORD1;
                float3 nat : TEXCOORD2;
                float3 viewWS : TEXCOORD3;
                float4 col : TEXCOORD4;
                float3 ext : TEXCOORD5;             // кромка, тень, сторона рисунка
                float3 m0 : TEXCOORD6;              // куда в мире смотрят оси модели
                float3 m1 : TEXCOORD7;
                float3 m2 : TEXCOORD8;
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
                UNITY_SETUP_INSTANCE_ID(v);
                float4 heat = UNITY_ACCESS_INSTANCED_PROP(Props, _Heat);
                float3 p = TransformObjectToWorld(GunPoint(v.positionOS.xyz, v.ext.z));
                o.positionCS = GunClip(TransformWorldToHClip(p));
                o.m0 = TransformObjectToWorldDir(GunDir(float3(1.0, 0.0, 0.0), v.ext.z));
                o.m1 = TransformObjectToWorldDir(GunDir(float3(0.0, 1.0, 0.0), v.ext.z));
                o.m2 = TransformObjectToWorldDir(GunDir(float3(0.0, 0.0, 1.0), v.ext.z));
                o.viewWS = p - GetCameraPositionWS();
                o.at = v.positionOS.xyz;
                o.nat = v.normalOS;
                o.uv = float4(v.uv, heat.xy);
                o.col = float4(v.color.rgb * 1.59375, v.color.a * 255.0);
                o.ext = float3(v.ext.xy, v.ext.w);
                return o;
            }

            float3 Lin(float3 c) { return pow(max(c, 0.0), 2.2); }
            float3 Soft(float3 c)                               // плёнка: светлое уплотняется, оттенок остаётся
            {
                c = pow(max(c, 0.0), 1.0 / 2.2);
                float m = max(c.r, max(c.g, c.b));
                return m > 0.60 ? c * ((0.60 + 0.46 * (1.0 - exp(-(m - 0.60) / 0.52))) / m) : c;
            }

            float3 Air(float3 c, float3 view)
            {
                float3 l = ImagoToLinear(c);
                if (_World > 0.5) l = ImagoThroughAir(l, view);
                return l;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float mt = floor(i.col.a + 0.5), flag = floor(i.ext.z + 0.5);
                bool small = _Kind > 0.5 && _Kind < 2.5, drum = _Kind > 2.5;
                float2 heat = i.uv.zw;
                float3 vn = normalize(i.m0 * i.nat.x + i.m1 * i.nat.y + i.m2 * i.nat.z), n = vn, e = normalize(-i.viewWS), col = i.col.rgb, at = i.at, na = abs(i.nat);
                float2 q = na.x > na.y && na.x > na.z ? at.zy : na.y > na.z ? float2(at.z, at.x) : at.xy;
                float dcal = 0.0;
                float4 dc = SAMPLE_TEXTURE2D(_Dec, sampler_Dec, i.uv.xy);
                if (mt > 7.5)                                   // наклейка: краска поверх той же поверхности
                {
                    dcal = 1.0;
                    if (_Has < 0.5 || flag < 0.5) { clip(dc.a - 0.5); dcal = 2.0; }
                    mt = 2.0;
                }
                if (mt > 3.5 && mt < 4.5)                       // огни: общий свет или ячейка шкалы
                {
                    float on = 1.0;
                    float3 a = _A.rgb, b = _B.rgb;
                    if (col.b < 0.25) on = smoothstep(col.g - 0.02, col.g + 0.02, _Ab * 1.05);
                    else if (col.b < 0.75)
                    {
                        on = smoothstep(col.g - 0.02, col.g + 0.02, _Ga * 1.05);
                        if (_Hot > 0.5) { a = float3(1.0, 0.75, 0.5); b = float3(1.0, 0.16, 0.05); }
                    }
                    float f = (0.84 + 0.12 * sin(_T * 7.0 + at.z * 60.0)) * (0.80 + 0.40 * gn(float2(at.z * 210.0 - _T * 1.6, (at.x + at.y) * 210.0 + _T * 0.7))), fr = pow(max(dot(n, e), 0.0), 0.7);
                    float3 g = lerp(b * 0.10, lerp(b, a, fr * 0.85) * f * (0.95 + 0.35 * _Fl + 0.4 * _Chg), on);
                    if (small || drum) g *= 0.05 + 0.95 * heat.x;
                    return half4(Air(g, i.viewWS), 1.0);
                }
                if (mt > 4.5 && mt < 5.5)                       // колба: плазма течёт за стеклом
                {
                    float lv = col.b < 0.75 ? smoothstep(col.g - 0.05, col.g + 0.05, _Ga * 1.08) : 1.0, pw = lerp(0.12, 1.0, lv) * _Pw, fr = 1.0 - max(dot(n, e), 0.0);
                    if (small || drum) pw *= 0.07 + 0.93 * heat.x;
                    float2 p = na.z > 0.72 ? at.xy * 95.0 : float2(at.z * 42.0 + (i.nat.x + at.y * 20.0), atan2(i.nat.y, i.nat.x) * 1.6 + at.y * 30.0);
                    float a = gn(p * 1.3 + float2(-_T * 3.1, _T * 0.7)) * 0.6 + gn(p * 3.1 + float2(-_T * 6.0, -_T * 1.3)) * 0.4, v = pow(max(0.0, 1.0 - abs(a * 2.0 - 1.0)), 3.5);
                    float3 g = _B.rgb * (0.10 + 0.55 * a) * pw + _A.rgb * (v * 0.95 + pow(max(dot(n, e), 0.0), 3.0) * 0.42) * pw;
                    g += ImagoMirror(reflect(-e, n), 0.02) * (0.06 + 0.80 * pow(fr, 4.0));
                    g += _B.rgb * pow(fr, 2.0) * 0.35 * pw;
                    return half4(Air(g, i.viewWS), 1.0);
                }

                float4 d = SAMPLE_TEXTURE2D(_Det, sampler_Det, q * 3.9), d2 = SAMPLE_TEXTURE2D(_Det, sampler_Det, q * 1.07 + 0.37);
                float metal = 0.85, rough = 0.40, ao = i.ext.y, gm0 = d2.a;
                float3 base = float3(0.375, 0.400, 0.445);
                if (_Has > 0.5 && flag > 0.5)                   // свой рисунок модели
                {
                    float k = flag - 1.0;
                    float4 R = k < 0.5 ? _R0 : k < 1.5 ? _R1 : k < 2.5 ? _R2 : _R3;
                    float3 O = at, u = k > 1.5 && k < 2.5 ? i.m0 : i.m2, v = k > 0.5 && k < 1.5 ? i.m0 : i.m1;
                    if (k > 2.5)                                // вращающиеся стволы: рисунок один, повторён по кругу
                    {
                        float an = (k - 3.0) * 1.0471976, cs = cos(an), sn = sin(an);
                        O.y = cs * at.y - sn * at.x;
                        v = i.m1 * cs - i.m0 * sn;
                    }
                    float2 p = k > 0.5 && k < 1.5 ? O.zx : k > 1.5 && k < 2.5 ? O.xy : O.zy, t = p * R.xz + R.yw;
                    t.y = 1.0 - t.y;                            // у Unity картинка снизу вверх
                    float3 tn = SAMPLE_TEXTURE2D(_TN, sampler_TN, t).rgb;
                    float2 tm = SAMPLE_TEXTURE2D(_TM, sampler_TM, t).rg, s = (tn.rg - 0.50196) * 2.0;
                    base = SAMPLE_TEXTURE2D(_TC, sampler_TC, t).rgb;
                    n = normalize(n + u * s.x + v * s.y);
                    metal = tm.x; rough = tm.y;
                    ao = min(tn.b, lerp(1.0, ao, 0.35));
                }
                else                                            // общий металл: мелочь без своего рисунка
                {
                    float sc = d.b, gm = d2.a;
                    float3 fin = _Var < 0.5 ? float3(0.375, 0.400, 0.445) : _Var < 1.5 ? float3(0.455, 0.385, 0.300) : float3(0.270, 0.262, 0.305);
                    bool sx = na.x > na.y && na.x > na.z, sy = na.y > na.z;
                    float3 un = sx || sy ? i.m2 : i.m0, wn = sx ? i.m1 : sy ? i.m0 : i.m1;
                    float2 s = (d.rg - 0.50196) * 2.0;
                    n = normalize(n + (un * s.x + wn * s.y) * 0.45);
                    metal = 0.85; rough = 0.40 + 0.20 * gm;
                    if (mt < 0.5) base = fin;
                    else if (mt < 1.5 || mt > 6.5) { base = float3(0.72, 0.72, 0.735); rough = 0.24 + 0.18 * gm; metal = 1.0; }
                    else if (mt < 2.5) { base = float3(0.56, 0.062, 0.045); metal = 0.0; rough = 0.30 + 0.14 * gm; }
                    else if (mt < 3.5) { base = float3(0.175, 0.170, 0.172); metal = 0.0; rough = 0.74; }
                    else if (small || drum) { base = float3(0.80, 0.66, 0.40); rough = 0.16 + 0.22 * gm; metal = 1.0; }
                    else { base = float3(0.86, 0.62, 0.31); rough = 0.26 + 0.20 * gm; metal = 1.0; }
                    bool rub = mt > 2.5 && mt < 3.5;
                    base *= clamp(col, 0.0, 1.25) * (0.74 + 0.40 * gm) * (0.92 + 0.16 * d.a);
                    if (_Var > 1.5 && mt < 0.5) base *= 1.0 + (gm - 0.5) * float3(0.30, -0.10, 0.45);
                    float ed = clamp(i.ext.x * smoothstep(0.38, 0.62, d.a * 0.6 + gm * 0.5) * 0.7 + smoothstep(0.22, 0.75, sc) * 0.75, 0.0, 1.0) * (rub ? 0.12 : 1.0);
                    base = lerp(base, _Var > 0.5 && _Var < 1.5 ? float3(0.80, 0.68, 0.50) : float3(0.70, 0.70, 0.72), ed);
                    metal = lerp(metal, 1.0, ed); rough = lerp(rough, 0.27, ed);
                    float gr = clamp(smoothstep(0.70, 0.25, ao + (d.a - 0.5) * 0.30) + smoothstep(0.62, 0.88, gm) * 0.45, 0.0, 1.0);
                    base = lerp(base, float3(0.105, 0.085, 0.070), gr * 0.72);
                    metal *= 1.0 - gr * 0.7; rough = lerp(rough, 0.86, gr * 0.7);
                }
                if (drum)                                       // бочка: краска выгорела, внизу ржавчина
                {
                    if (metal < 0.5 && base.r > base.g * 2.0) { base *= float3(0.60, 0.52, 0.50) * (0.80 + 0.35 * d2.a); rough = min(1.0, rough + 0.16); }
                    float ds = smoothstep(0.30, 0.0, at.y) * 0.5 + smoothstep(0.55, 0.85, d2.a) * 0.45;
                    base = lerp(base, float3(0.16, 0.10, 0.065), clamp(ds, 0.0, 0.7)); rough = lerp(rough, 0.9, ds * 0.7);
                }
                if (_Kind > 1.5 && _Kind < 2.5)                 // обгоревший корпус взорванной бочки
                {
                    base = lerp(base * 0.30, float3(0.045, 0.040, 0.038), 0.45 + 0.45 * smoothstep(-0.2, 0.6, at.z) * d.a);
                    rough = 0.85; metal *= 0.4;
                }
                if (dcal > 0.5)
                {
                    float k = dcal > 1.5 ? 1.0 : smoothstep(0.30, 0.62, dc.a + (d.a - 0.5) * 0.30) * 0.94;
                    if (dcal > 1.5) n = vn;
                    base = lerp(base, dc.rgb * col * (0.84 + 0.22 * d.a), k);
                    metal *= 1.0 - k; rough = lerp(rough, 0.50, k);
                }

                // ---- свет: закатное солнце, рассеянный свет и отражения города
                float3 r = reflect(-e, n);
                float nv = clamp(dot(n, e), 0.001, 1.0), nl = max(dot(n, _ImagoSun), 0.0);
                rough = clamp(rough, 0.10, 1.0);
                float3 al = Lin(base), F0 = lerp(float3(0.045, 0.045, 0.045), al, metal), dif = al * (1.0 - metal), amb = Lin(_ImagoLAmb.rgb);
                float3 irr = Lin(ImagoMirrorDif(n)) * 1.35 + Lin(float3(0.24, 0.25, 0.29)) + amb * 1.2;
                float4 q4 = rough * float4(-1.0, -0.0275, -0.572, 0.022) + float4(1.0, 0.0425, 1.04, -0.04);
                float a4 = min(q4.x * q4.x, exp2(-9.28 * nv)) * q4.x + q4.y;
                float2 AB = float2(-1.04, 1.04) * a4 + q4.zw;
                float so = clamp(pow(max(nv + ao, 0.0), exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
                float3 L = dif * irr * ao * 2.2 + (Lin(ImagoMirror(r, rough)) * 2.6 + amb * 0.6) * (F0 * AB.x + AB.y) * so;
                float3 h = normalize(e + _ImagoSun);
                float a2 = rough * rough;
                a2 *= a2;
                float nh = max(dot(n, h), 0.0), dn = nh * nh * (a2 - 1.0) + 1.0, D = a2 / (3.1416 * dn * dn);
                float Vv = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-4);
                float3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(h, e), 0.0), 5.0);
                float3 S = Lin(_ImagoSunC) * 2.6 * lerp(0.35, 1.0, ao);
                if (drum) S *= heat.y;
                L += (dif + min(D * Vv, 14.0) * F * 0.8) * nl * S;
                // вспышка у дула и накопленный заряд освещают само оружие
                float3 lp = _Mz.xyz - at;
                float dd = length(lp), fa = 1.0 / (1.0 + dd * dd * 90.0);
                float ln = max(dot(n, normalize(i.m0 * lp.x + i.m1 * lp.y + i.m2 * lp.z)), 0.0) * 0.75 + 0.25;
                L += Lin(_Fc.rgb) * (_Fl * 9.0 + _Chg * 2.2 * (0.6 + 0.4 * sin(_T * 23.0))) * fa * ln * ao * (dif + F0 * 0.7 + 0.015);
                if (small && mt > 6.5) L += float3(1.0, 0.20, 0.03) * heat.x * heat.x * 2.4 * (0.5 + 0.5 * gm0);      // горячая латунь остывает
                if (drum) L += float3(1.0, 0.16, 0.02) * heat.x * (0.10 + 0.30 * d.a);                                // вот-вот рванёт
                float3 c = Soft(L * 2.35);
                if (_World > 0.5) c += _B.rgb * _Chg * i.ext.x * 0.8;
                return half4(Air(c, i.viewWS), 1.0);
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
            Cull [_Cull]

            HLSLPROGRAM
            #pragma vertex dvert
            #pragma multi_compile_instancing
            #pragma fragment dfrag
            #pragma target 3.5

            struct DA { float4 positionOS : POSITION; float4 ext : TEXCOORD1; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct DV { float4 positionCS : SV_POSITION; };

            DV dvert(DA v) { DV o; UNITY_SETUP_INSTANCE_ID(v); o.positionCS = GunClip(TransformObjectToHClip(GunPoint(v.positionOS.xyz, v.ext.z))); return o; }
            half4 dfrag(DV i) : SV_Target { return half4(i.positionCS.z, 0.0, 0.0, 0.0); }
            ENDHLSL
        }

        Pass
        {
            Name "DepthNormals"
            Tags { "LightMode"="DepthNormals" }
            ZWrite On
            Cull [_Cull]

            HLSLPROGRAM
            #pragma vertex nvert
            #pragma multi_compile_instancing
            #pragma fragment nfrag
            #pragma target 3.5

            struct NA { float4 positionOS : POSITION; float3 normalOS : NORMAL; float4 ext : TEXCOORD1; UNITY_VERTEX_INPUT_INSTANCE_ID };
            struct NV { float4 positionCS : SV_POSITION; float3 normalWS : TEXCOORD0; };

            NV nvert(NA v)
            {
                NV o;
                UNITY_SETUP_INSTANCE_ID(v);
                o.positionCS = GunClip(TransformObjectToHClip(GunPoint(v.positionOS.xyz, v.ext.z)));
                o.normalWS = TransformObjectToWorldNormal(GunDir(v.normalOS, v.ext.z));
                return o;
            }

            half4 nfrag(NV i) : SV_Target { return half4(normalize(i.normalWS), 0.0); }
            ENDHLSL
        }
    }

    FallBack Off
}
