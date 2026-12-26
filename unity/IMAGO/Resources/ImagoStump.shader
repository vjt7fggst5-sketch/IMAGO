// СОБРАНО КОМАНДОЙ unity_export/mk_limb_shaders.py (образец — stump.tpl; мясо — из ImagoOrgan.shader; тот же вид — js/game/limb-view.js). Руками не править.
// IMAGO — срез оторванной руки, ноги, крыла или хребта: кольцо свежего битого мрамора и слепленное мясо с костью. Ставится по таблице сечений (_Tab): в точку среза, по толщине
// и форме этого места, на те же кости, что и кожа, — поэтому стык не расходится при движении. Сетки и таблицу готовит LimbLook.cs.
Shader "IMAGO/Stump"
{
    Properties
    {
        _Tab ("Limb Sections", 2D) = "black" {}
        [HideInInspector] _Copy ("Copies", Vector) = (0,0,0,0)
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry" }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
        #include "ImagoLimbCore.hlsl"

        TEXTURE2D(_Tab);

        // Все срезы одной формы — одной командой. Три точки на срез: ряд таблицы, место, сторона, высота зубцов · зерно, шаг таблицы, вспышка, небо · ряд костей в _ImagoRows. Пишет LimbRows.cs.
        #include "ImagoCopies.hlsl"
        TEXTURE2D(_ImagoRows);
        float4 RowTexel(int x, int y) { return LOAD_TEXTURE2D(_ImagoRows, int2(x, y)); }

        // ряд таблицы: 0 — середина и средний радиус, 1 — ось и первая кость, 2 — u и вторая кость, 3 — v и её вес, 4…11 — радиусы по кругу
        float4 Tab(int x, int y) { return LOAD_TEXTURE2D(_Tab, int2(x, y)); }
        float Rad(int y, float a)
        {
            a = frac(a) * 32.0;
            int i = int(a) & 31, j = (i + 1) & 31;
            float4 p = Tab(4 + (i >> 2), y), q = Tab(4 + (j >> 2), y);
            int m = i & 3, n = j & 3;
            float u = m == 0 ? p.x : m == 1 ? p.y : m == 2 ? p.z : p.w, w = n == 0 ? q.x : n == 1 ? q.y : n == 2 ? q.z : q.w;
            return lerp(u, w, frac(a));
        }
        void Bone(float id, int row, out float4 x, out float4 y, out float4 z) { int k = 25 + int(id + 0.5) * 3; x = RowTexel(k, row); y = RowTexel(k + 1, row); z = RowTexel(k + 2, row); }

        // p — точка формы (поперёк в долях радиуса, вдоль — в долях среднего радиуса), m — что это за ткань (21…25 — кольцо мрамора) → место в мире, нормаль, точка для рисунка
        void Place(float3 p, float3 n, float m, uint id, out float3 W, out float3 N, out float3 o, out float4 look, out float rad)
        {
            float4 _At = CopyTexel(id, 0), _Sd = CopyTexel(id, 1);
            int row = int(CopyTexel(id, 2).x + 0.5);
            int y = int(_At.x + 0.5);
            float side = _At.z, amp = _At.w, sd = _Sd.x, st = _Sd.y;
            float2 dir = length(p.xy) > 1e-4 ? normalize(p.xy) : float2(1.0, 0.0);
            float rs = Tab(0, y + int(_At.y)).w, z = p.z * rs;
            if (m < 20.0) p.xy *= lerp(0.86, 0.965, smoothstep(-0.55, 0.0, p.z));      // под кромкой мясо уже скорлупы и наружу не лезет
            else                                             // кольцо: 21 снаружи внизу, 22 наружная кромка, 23 середина скола, 24 внутренняя кромка, 25 внутри внизу
            {
                float k = m - 21.0, e = side * amp, r0 = rimH(dir, sd), r1 = rimH(dir, sd + 3.1), r2 = rimH(dir, sd + 8.7);
                z = k < 0.5 ? r0 * e - rs * 0.22 : k < 1.5 ? r0 * e : k < 2.5 ? lerp(r0, r1, 0.65) * e + rs * 0.02 : k < 3.5 ? lerp(r0, r2, 0.80) * e - rs * 0.07 : -rs * 0.75;
            }
            float sf = clamp(_At.y + side * z / st, 0.0, 30.999), a = atan2(p.y, p.x) / 6.2831853;
            int i0 = int(sf), y0 = y + i0;
            float f = sf - float(i0);
            float4 c0 = Tab(0, y0), c1 = Tab(0, y0 + 1), d0 = Tab(1, y0), u0 = Tab(2, y0), v0 = Tab(3, y0), v1 = Tab(3, y0 + 1);
            float R = lerp(Rad(y0, a), Rad(y0 + 1, a), f);
            float3 q0 = lerp(c0.xyz, c1.xyz, f) + (u0.xyz * p.x + v0.xyz * p.y) * R;
            q0 += d0.xyz * ((side * z / st + _At.y - sf) * st);      // за концом таблицы сечение не меняется: торчащая кость не расширяется вместе с рукой
            float w = abs(u0.w - Tab(2, y0 + 1).w) < 0.5 ? lerp(v0.w, v1.w, f) : v0.w;
            float3 n0 = normalize(u0.xyz * n.x + v0.xyz * n.y + d0.xyz * n.z * side);
            float4 q4 = float4(q0, 1.0), ax, ay, az, bx, by, bz;
            Bone(d0.w, row, ax, ay, az);
            Bone(u0.w, row, bx, by, bz);
            W = float3(dot(ax, q4), dot(ay, q4), dot(az, q4)) * (1.0 - w) + float3(dot(bx, q4), dot(by, q4), dot(bz, q4)) * w;
            N = normalize(float3(dot(ax.xyz, n0), dot(ay.xyz, n0), dot(az.xyz, n0)) * (1.0 - w) + float3(dot(bx.xyz, n0), dot(by.xyz, n0), dot(bz.xyz, n0)) * w);
            o = float3(p.xy, z / rs);
            look = float4(sd, _Sd.z, _Sd.w, RowTexel(0, row).x);      // зерно, вспышка, небо, насколько истлел
            if (look.w > 0.0) W += ashCurl(o * rs, look.w);
            rad = rs;
        }
        float Ash(float4 at) { return at.w > 0.0 ? ashLeft(at.xyz, at.w) : 1.0; }
        ENDHLSL

        Pass
        {
            Name "ImagoStump"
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
                float4 color      : COLOR;
                float4 uv         : TEXCOORD0;       // волокна, вид ткани
                uint   id         : SV_InstanceID;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 n          : TEXCOORD0;
                float3 viewWS     : TEXCOORD1;
                float3 o          : TEXCOORD2;
                float4 c          : TEXCOORD3;
                float2 u          : TEXCOORD4;
                float  top        : TEXCOORD5;       // насколько ткань смотрит с торца
                nointerpolation float2 m : TEXCOORD6;       // вид ткани, радиус в метрах
                nointerpolation float4 look : TEXCOORD7;
            };

        float gh(float2 p) { float3 q = frac(float3(p.x, p.y, p.x) * 0.1031); q += dot(q, float3(q.y, q.z, q.x) + 33.33); return frac((q.x + q.y) * q.z); }
        float gn(float2 p)
        {
            float2 i = floor(p), f = frac(p);
            f = f * f * (3.0 - 2.0 * f);
            return lerp(lerp(gh(i), gh(i + float2(1.0, 0.0)), f.x), lerp(gh(i + float2(0.0, 1.0)), gh(i + float2(1.0, 1.0)), f.x), f.y);
        }
        float g3(float3 p) { return (gn(p.xy + p.z * 0.31) + gn(p.yz + 5.3 + p.x * 0.27) + gn(p.zx + 11.7 + p.y * 0.29)) / 3.0; }
        float cell(float2 p)
        {
            float2 i = floor(p), f = frac(p);
            float a = 9.0, b = 9.0;
            for (int y = -1; y <= 1; y++)
                for (int x = -1; x <= 1; x++)
                {
                    float2 g = float2(float(x), float(y)), e = g + float2(gh(i + g), gh(i + g + 17.3)) - f;
                    float d = dot(e, e);
                    if (d < a) { b = a; a = d; } else if (d < b) b = d;
                }
            return sqrt(b) - sqrt(a);
        }

        // цвет c, вид m, место o, волокна u, зерно s → цвет; w: блеск, резкость блика, просвет; bump: неровность вдоль волокон
        float3 Flesh(float3 c, float m, float3 o, float2 u, float s, out float3 w, out float bump)
        {
            bump = 0.0; w = float3(0.75, 38.0, 0.30);
            if (m < 0.5 || (m > 9.5 && m < 10.5))      // мышца, рваное мясо
            {
                float k = m < 0.5 ? 1.0 : 0.55, a = gn(float2(u.y * 44.0, u.x * 2.3 + s)), b = gn(float2(u.y * 104.0 + 7.0, u.x * 5.0 + s)), f = a * 0.62 + b * 0.38;
                float f2 = gn(float2(u.y * 44.0 + 0.55, u.x * 2.3 + s)) * 0.62 + gn(float2(u.y * 104.0 + 7.9, u.x * 5.0 + s)) * 0.38;
                if (m > 0.5) f = lerp(f, g3(o * 9.0 + s), 0.55);
                c *= 0.50 + 0.98 * f;
                c = lerp(c, float3(0.80, 0.47, 0.38), smoothstep(0.76, 0.92, f) * 0.45 * k);
                bump = (f - f2) * 1.6 * k; w = float3(0.80, 30.0, 0.22);
            }
            else if (m < 1.5) { c *= 0.80 + 0.40 * g3(o * 6.0 + s); w = float3(1.15, 70.0, 0.20); }      // печень, почка
            else if (m < 2.5)                          // лёгкое: дольки
            {
                float2 r = o.xz * 12.0 + o.y * 3.0 + s;
                r += 0.6 * float2(gn(r * 0.9), gn(r * 0.9 + 9.0));
                c *= 0.80 + 0.26 * smoothstep(0.0, 0.40, cell(r)) - 0.10 * smoothstep(0.35, 0.0, cell(o.xz * 3.6 + s));
                c *= 0.86 + 0.30 * g3(o * 5.0 + s);
                c = lerp(c, float3(0.30, 0.07, 0.09), smoothstep(0.58, 0.72, g3(o * 3.6 + s + 4.0)) * 0.45);
                w = float3(0.75, 34.0, 0.42);
            }
            else if (m < 4.5)                          // кишка, желудок, мозг: сетка сосудов
            {
                float2 q = m < 3.5 ? float2(u.x * 2.6, u.y * 2.0) : o.xz * 3.4;
                q += 0.7 * float2(gn(q * 1.7 + s), gn(q * 1.7 + s + 8.0));
                float r1 = 1.0 - abs(gn(q * 1.6 + s) - 0.5) * 2.0, r2 = 1.0 - abs(gn(q * 3.7 + s + 3.0) - 0.5) * 2.0, v = max(smoothstep(0.90, 0.985, r1), smoothstep(0.92, 0.99, r2) * 0.6);
                c *= 0.84 + 0.30 * g3(o * 7.0 + s);
                c = lerp(c, float3(0.52, 0.045, 0.06), v * (m < 3.5 ? 0.62 : 0.72));
                if (m < 3.5) bump = cos(u.x * 26.0) * 0.10;
                w = float3(1.20, 62.0, 0.46);
            }
            else if (m < 5.5) { c *= 0.80 + 0.28 * smoothstep(0.0, 0.25, cell(o.xz * 9.0 + o.yy * 3.0 + s)); w = float3(0.85, 44.0, 0.50); }      // жир
            else if (m < 6.5)                          // кость
            {
                c *= 0.80 + 0.32 * g3(o * float3(9.0, 9.0, 3.0) + s);
                c = lerp(c, float3(0.46, 0.20, 0.12), smoothstep(0.52, 0.74, g3(o * 4.2 + s + 2.0)) * 0.55);
                w = float3(0.42, 40.0, 0.12);
            }
            else if (m < 7.5) w = float3(1.7, 190.0, 0.25);      // глаз
            else if (m < 8.5) { c *= 0.86 + 0.28 * g3(o * 9.0 + s); w = float3(1.05, 60.0, 0.34); }
            else if (m < 9.5) { c *= 0.78 + 0.36 * gn(float2(u.y * 70.0, u.x * 3.0)); w = float3(0.95, 52.0, 0.36); }      // сухожилие
            else if (m < 11.5) w = float3(0.30, 30.0, 0.0);      // мрамор
            else { c *= 0.55 + 0.80 * cell(o.xz * 16.0 + s); w = float3(0.70, 40.0, 0.2); }      // костный мозг
            return c;
        }

            Varyings vert(Attributes v)
            {
                Varyings o;
                float m = floor(v.uv.z + 0.5);
                float3 W, N, q;
                float rad;
                Place(v.positionOS.xyz, v.normalOS, m, v.id, W, N, q, o.look, rad);
                o.positionCS = TransformWorldToHClip(W);
                o.viewWS = W - GetCameraPositionWS();
                o.n = N; o.o = q; o.top = v.normalOS.z;
                o.c = float4(v.color.rgb, m > 20.0 ? (m > 24.5 ? 0.25 : 1.0) : v.color.a);
                o.u = v.uv.xy;
                o.m = float2(m > 20.0 ? 30.0 : m, rad);
                return o;
            }

            half4 frag(Varyings i) : SV_Target
            {
                float3 p = i.viewWS + GetCameraPositionWS(), n = normalize(i.n), v = normalize(-i.viewWS), w, c, o = i.o;
                float s = i.look.x, m = floor(i.m.x + 0.5), va = i.c.a, bm = 0.0, left = 9.0;
                if (i.look.w > 0.0) { left = ashLeft(o * i.m.y + s, i.look.w); if (left < 0.0) discard; }
                if (m > 29.0)                              // свежий скол мрамора: белый, зернистый, как сахар; к мясу — напитан кровью
                {
                    n = normalize(cross(ddx(i.viewWS), ddy(i.viewWS)));
                    if (dot(n, v) < 0.0) n = -n;
                    float r = length(o.xy), g = g3(o * 26.0 + s) * 0.5 + g3(o * 61.0 + s) * 0.5;
                    n = normalize(n + (float3(g3(o * 40.0 + 3.0), g3(o * 40.0 + 9.0), g3(o * 40.0 + 17.0)) - 0.5) * 0.55);
                    c = float3(0.93, 0.92, 0.91) * (0.72 + 0.42 * g);
                    c = lerp(c, float3(0.70, 0.71, 0.74), smoothstep(0.52, 0.66, g3(o * 3.1 + s + 4.0)) * 0.35);
                    float soak = smoothstep(1.0, 0.80, r + (g3(o * 7.0 + s) - 0.5) * 0.30), drip = smoothstep(0.50, 0.66, g3(float3(o.xy * 5.0, o.z * 1.2) + s * 1.3));
                    soak = saturate(soak * 0.85 + drip * 0.75);
                    c = lerp(c, float3(0.42, 0.030, 0.024) * (0.7 + 0.6 * g), soak * 0.88);
                    w = lerp(float3(0.30, 60.0, 0.0), float3(1.15, 70.0, 0.08), soak);
                }
                else
                {
                    c = Flesh(i.c.rgb, m, o, i.u, s, w, bm);
                    if (m < 0.5)                           // сверху волокна видны с торца
                    {
                        float tp = smoothstep(0.40, 0.75, i.top), b2;
                        if (tp > 0.01)
                        {
                            float3 w2, c2 = Flesh(i.c.rgb * 1.12, m, o, float2(o.y * 17.0, o.x * 0.9), s, w2, b2);
                            c = lerp(c, c2, tp); bm = lerp(bm, b2 * 0.5, tp);
                        }
                    }
                    if (abs(bm) > 0.001)
                    {
                        float3 t = normalize(cross(ddx(i.viewWS), n) * ddy(i.u.y) - cross(ddy(i.viewWS), n) * ddx(i.u.y) + 1e-6);
                        n = normalize(n + t * bm * 0.8);
                    }
                    bool bone = m > 5.5 && m < 6.5;
                    float bl = smoothstep(0.50, 0.66, gn(o.xy * 2.6 + s * 1.7) * 0.5 + gn(o.yz * 4.9 + s) * 0.32 + gn(o.zx * 9.0 + s) * 0.18) * (bone ? 0.34 : 0.78);
                    if (bone)
                    {
                        float gr = gn(float2(atan2(i.n.x, i.n.z) * 6.0 + o.x * 31.0 + o.y * 23.0, o.z * 2.0)), gy = dot(c, float3(0.34, 0.34, 0.34));
                        c = lerp(float3(gy, gy, gy), c, 0.62) * float3(1.66, 1.60, 1.52) * (0.84 + 0.26 * gr);
                        c = lerp(c, float3(0.46, 0.05, 0.035), smoothstep(0.22, -0.12, o.z + 0.18 * (gr - 0.5)) * 0.75);
                        w = float3(0.26, 30.0, 0.10);
                    }
                    c = lerp(c, float3(0.30, 0.011, 0.010), bl);
                    w = lerp(w, float3(1.35, 85.0, 0.06), bl * 0.8);
                    if (dot(n, v) < 0.0) n = -n;
                }
                float nl = dot(n, _ImagoSun), sh = ImagoCity(p + n * 0.05);
                if (sh > 0.0) sh = min(sh, ImagoLiveSun(p + n * 0.03));      // в тени дома живую тень не считаем
                float sun = max((nl + 0.30) / 1.30, 0.0) * sh, ao = 0.22 + 0.78 * va;
                float3 lv = ImagoLive(p, n), lit = lv + lerp(float3(0.42, 0.34, 0.31), float3(0.88, 0.88, 0.95), n.y * 0.5 + 0.5) * ao * lerp(0.6, 1.0, i.look.z) + _ImagoSunC * sun * (0.35 + 0.65 * va);
                float bk = pow(max(dot(v, -_ImagoSun), 0.0), 3.0) * (1.0 - abs(dot(n, v))) * sh;
                c = c * lit + float3(0.85, 0.12, 0.05) * w.z * bk * 0.9 * _ImagoSunC;
                float3 h = normalize(_ImagoSun + v);
                float fr = pow(1.0 - max(dot(n, v), 0.0), 4.0), up = max(reflect(-v, n).y, 0.0);
                c += _ImagoSunC * pow(max(dot(n, h), 0.0), w.y) * w.x * sh * va * 0.9;
                c += (float3(0.50, 0.54, 0.64) * (0.05 + 0.75 * fr + 0.62 * smoothstep(0.78, 0.98, up)) * smoothstep(0.1, 0.6, up) + lv * 0.10) * w.x * ao;
                c = lerp(c, float3(1.0, 0.86, 0.80), i.look.y * 0.35);
                if (left < 0.2) c = ashLook(c, left, lit * 0.7, o * i.m.y);
                return half4(ImagoThroughAir(ImagoToLinear(c), i.viewWS), 1.0);
            }
            ENDHLSL
        }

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

            struct SA { float4 positionOS : POSITION; float3 normalOS : NORMAL; float4 uv : TEXCOORD0; uint id : SV_InstanceID; };
            struct SV { float4 positionCS : SV_POSITION; float4 at : TEXCOORD0; };

            SV svert(SA v)
            {
                SV o;
                float3 W, N, q;
                float rad;
                float4 look;
                Place(v.positionOS.xyz, v.normalOS, floor(v.uv.z + 0.5), v.id, W, N, q, look, rad);
                o.at = float4(q * rad + look.x, look.w);
                o.positionCS = TransformWorldToHClip(ApplyShadowBias(W, N, _LightDirection));
            #if UNITY_REVERSED_Z
                o.positionCS.z = min(o.positionCS.z, UNITY_NEAR_CLIP_VALUE);
            #else
                o.positionCS.z = max(o.positionCS.z, UNITY_NEAR_CLIP_VALUE);
            #endif
                return o;
            }

            half4 sfrag(SV i) : SV_Target { clip(Ash(i.at)); return 0; }
            ENDHLSL
        }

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

            struct DA { float4 positionOS : POSITION; float3 normalOS : NORMAL; float4 uv : TEXCOORD0; uint id : SV_InstanceID; };
            struct DV { float4 positionCS : SV_POSITION; float4 at : TEXCOORD0; };

            DV dvert(DA v)
            {
                DV o;
                float3 W, N, q;
                float rad;
                float4 look;
                Place(v.positionOS.xyz, v.normalOS, floor(v.uv.z + 0.5), v.id, W, N, q, look, rad);
                o.at = float4(q * rad + look.x, look.w);
                o.positionCS = TransformWorldToHClip(W);
                return o;
            }

            half4 dfrag(DV i) : SV_Target { clip(Ash(i.at)); return half4(i.positionCS.z, 0.0, 0.0, 0.0); }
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

            struct NA { float4 positionOS : POSITION; float3 normalOS : NORMAL; float4 uv : TEXCOORD0; uint id : SV_InstanceID; };
            struct NV { float4 positionCS : SV_POSITION; float3 normalWS : TEXCOORD0; float4 at : TEXCOORD1; };

            NV nvert(NA v)
            {
                NV o;
                float3 W, N, q;
                float rad;
                float4 look;
                Place(v.positionOS.xyz, v.normalOS, floor(v.uv.z + 0.5), v.id, W, N, q, look, rad);
                o.at = float4(q * rad + look.x, look.w);
                o.positionCS = TransformWorldToHClip(W);
                o.normalWS = N;
                return o;
            }

            half4 nfrag(NV i) : SV_Target { clip(Ash(i.at)); return half4(normalize(i.normalWS), 0.0); }
            ENDHLSL
        }
    }

    FallBack Off
}
