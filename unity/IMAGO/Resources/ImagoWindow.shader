// IMAGO — окна города: за каждым стеклом — комната с глубиной (стены, мебель, лампа, шторы, жалюзи), в стекле — отражение улицы и закат, стекло бьётся.
// Комнаты сняты заранее настоящим расчётом света: лист 4 × 2 (_RoomL — горит лампа, _RoomS — свет из окна). Луч взгляда пересекает стены комнаты прямо здесь, мебели в сцене нет.
// Сетку строит Scripts/World/CityWindows.cs, там же картинка состояния створок _ImagoPane. То же — js/map/windows.js.
// TEXCOORD0: место на створке 0…1, её размер (м) · TEXCOORD1: ширина и высота комнаты, зерно, номер вида улицы · TEXCOORD2: место на стене комнаты (м), номер створки, что с ней · TEXCOORD3: ось вдоль окна, край.
Shader "IMAGO/Window"
{
    Properties
    {
        _RoomL ("Rooms, Lamp", 2D) = "black" {}
        _RoomS ("Rooms, Sky", 2D) = "black" {}
        _Pan ("Street Views", 2D) = "gray" {}
    }

    SubShader
    {
        Tags { "RenderType"="Opaque" "RenderPipeline"="UniversalPipeline" "Queue"="Geometry+1" }

        HLSLINCLUDE
        #include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"

        float _ImagoSnap;

        float4 WinSnap(float4 cs)
        {
            if (_ImagoSnap > 0.5 && cs.w > 0.001)
            {
                float2 grid = float2(_ImagoSnap * (_ScreenParams.x / _ScreenParams.y), _ImagoSnap);
                cs.xy = round(cs.xy / cs.w * grid) / grid * cs.w;
            }
            return cs;
        }

        // створка чуть впереди стены — издали заметнее, чтобы не мерцала
        float3 WinPlace(float3 p, float3 n) { float d = length(p - GetCameraPositionWS()); return p + n * (0.008 + min(d * 0.0012, 0.05)); }
        ENDHLSL

        Pass
        {
            Name "ImagoForward"
            Tags { "LightMode"="UniversalForward" }
            Cull Back
            ZWrite On
            Offset -1, -2

            HLSLPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.5
            #include "ImagoSkyCommon.hlsl"
            #include "ImagoLive.hlsl"
            #include "ImagoCity.hlsl"

            TEXTURE2D(_RoomL);
            SAMPLER(sampler_RoomL);
            TEXTURE2D(_RoomS);
            SAMPLER(sampler_RoomS);
            TEXTURE2D(_Pan);
            SAMPLER(sampler_Pan);
            TEXTURE2D(_ImagoGrain);
            SAMPLER(sampler_ImagoGrain);
            TEXTURE2D(_ImagoPane);              // 192 × 192: разбита ли, куда попали, горит ли лампа
            SAMPLER(sampler_ImagoPane);
            float _ImagoPx;                     // сколько метров в одной точке экрана на расстоянии метра

            struct Attributes
            {
                float4 positionOS : POSITION;
                float3 normalOS : NORMAL;
                float4 color : COLOR;
                float4 q : TEXCOORD0;
                float4 room : TEXCOORD1;
                float4 at : TEXCOORD2;
                float4 ax : TEXCOORD3;
            };

            struct Varyings
            {
                float4 positionCS : SV_POSITION;
                float3 viewWS : TEXCOORD0;
                float4 q : TEXCOORD1;                           // место на створке, место на стене комнаты (м)
                float3 light : TEXCOORD2;
                nointerpolation float4 ax : TEXCOORD3;
                nointerpolation float3 n : TEXCOORD4;
                nointerpolation float4 room : TEXCOORD5;        // ширина, высота, зерно, что со створкой
                nointerpolation float4 hit : TEXCOORD6;
                nointerpolation float4 s : TEXCOORD7;           // размер створки, вид окна, вид улицы
            };

            Varyings vert(Attributes v)
            {
                Varyings o;
                float3 p = WinPlace(TransformObjectToWorld(v.positionOS.xyz), v.normalOS);
                o.positionCS = WinSnap(TransformWorldToHClip(p));
                o.viewWS = p - GetCameraPositionWS();
                o.q = float4(v.q.xy, v.at.xy);
                o.light = v.color.rgb * 2.0;
                o.ax = v.ax;
                o.n = v.normalOS;
                float id = floor(v.at.z + 0.5), st = floor(v.at.w + 0.5), kind = floor(st / 16.0), row = floor(id / 192.0);
                o.room = float4(v.room.xyz, st - kind * 16.0);
                o.hit = SAMPLE_TEXTURE2D_LOD(_ImagoPane, sampler_ImagoPane, float2((id - row * 192.0 + 0.5) / 192.0, (row + 0.5) / 192.0), 0.0);
                o.s = float4(v.q.zw, kind, v.room.w);
                return o;
            }

            float h1(float n) { return frac(sin(n * 12.9898) * 43758.5453); }
            float md(float a, float b) { return a - b * floor(a / b); }

            half4 frag(Varyings i) : SV_Target
            {
                float dist = max(length(i.viewWS), 0.01);
                float3 fX = i.ax.xyz, fN = i.n, e = -i.viewWS / dist, Y = cross(fX, fN), vLt = i.light, sun = _ImagoSun;
                float2 vQ = i.q.xy, vP = i.q.zw, fS = i.s.xy;
                float fT = i.s.z, sd = i.room.z, st = i.room.w, W = i.room.x, H = i.room.y, D = W * (1.05 + 0.5 * h1(sd + 3.0));
                float3 d = float3(dot(-e, fX), dot(-e, Y), dot(-e, -fN));
                d.z = max(d.z, 0.02);
                float fp = dist * _ImagoPx / max(0.25, dot(e, fN)), broke = i.hit.x, pre = st > 4.5 ? 1.0 : 0.0, seed2 = sd * 7.0 + i.ax.w * 31.0;      // fp — метров в точке экрана

                // ---- стекло: дыра с зубцами от места удара
                float2 a = (vQ - (broke > 0.0 ? i.hit.yz : float2(0.35 + 0.3 * h1(seed2), 0.4 + 0.3 * h1(seed2 + 1.0)))) * fS;
                float rim = 0.0, hole = 0.0, crack = 0.0;
                if (broke > 0.0 || pre > 0.5)
                {
                    float am = max(broke, st > 5.5 ? 2.0 : pre), an = atan2(a.y, a.x) / 6.2831853 + 0.5, n = 17.0, k = an * n, j = floor(k), f = k - j;
                    float g0 = h1(j + seed2), g1 = h1(md(j + 1.0, n) + seed2), g2 = h1(j + seed2 + 50.0), m = 0.25 + 0.5 * g2;
                    float R0 = 0.62 * min(fS.x, fS.y) + 0.38 * max(fS.x, fS.y), r1 = R0 * (0.62 + 0.55 * g0), r2 = R0 * (0.62 + 0.55 * g1), rm = R0 * (0.20 + 0.42 * g2);
                    float R = (f < m ? lerp(r1, rm, f / m) : lerp(rm, r2, (f - m) / (1.0 - m))) * am, r = length(a);
                    hole = smoothstep(-0.004, 0.004, R - r);
                    rim = (1.0 - hole) * smoothstep(0.018 + fp * 1.6, 0.0, r - R);
                    float w = min(f, 1.0 - f) * 6.2831853 / n * r;
                    crack = (1.0 - hole) * smoothstep(0.004 + fp * 1.1, 0.0, w) * 0.6;
                    if (st > 5.5) { hole = 1.0; rim = 0.0; crack = 0.0; }
                }

                // ---- комната: куда упирается взгляд
                float3 p = float3(clamp(vP.x, 0.0, W), vP.y, 0.0);
                float3 inv = 1.0 / float3(abs(d.x) < 1e-4 ? 1e-4 : d.x, abs(d.y) < 1e-4 ? 1e-4 : d.y, d.z);
                float t = min(min(((d.x > 0.0 ? W : 0.0) - p.x) * inv.x, ((d.y > 0.0 ? H : 0.0) - p.y) * inv.y), D * inv.z);
                float3 q = p + d * max(t, 0.0);
                float zn = clamp(q.z / D, 0.0, 1.0);
                float2 xy = float2(q.x / W, q.y / H) * 2.0 - 1.0;
                float mir = h1(sd + 11.0) < 0.5 ? -1.0 : 1.0;
                float2 uv = 0.5 + 0.5 * float2(xy.x * mir, xy.y) / (1.0 + zn);
                bool shop = fT > 0.5 && fT < 1.5;
                float id = shop ? floor(h1(sd + 5.0) * 4.0) : floor(h1(sd + 5.0) * 5.0);
                id = shop ? (id < 1.0 ? 3.0 : id < 2.0 ? 4.0 : id < 3.0 ? 7.0 : 5.0) : (id < 3.0 ? id : id < 4.0 ? 6.0 : 5.0);
                if (pre > 0.5 && h1(sd + 6.0) < 0.55) id = 6.0;
                float lod = max(0.0, log2((dist + t) * _ImagoPx * 512.0 * 0.62 / W)), pad = 0.5 / 512.0 * exp2(min(lod, 5.0));
                float2 cell = float2(md(id, 4.0), floor(id / 4.0)), tuv = (cell + clamp(float2(uv.x, 1.0 - uv.y), pad, 1.0 - pad)) / float2(4.0, 2.0);
                tuv.y = 1.0 - tuv.y;                            // у Unity картинка снизу вверх
                float3 rs = SAMPLE_TEXTURE2D_LOD(_RoomS, sampler_RoomS, tuv, lod).rgb, rl = SAMPLE_TEXTURE2D_LOD(_RoomL, sampler_RoomL, tuv, lod).rgb;
                rs *= rs; rl *= rl;
                float lum = max(vLt.r, max(vLt.g, vLt.b)), face = dot(sun, fN), sunny = smoothstep(0.02, 0.12, face) * smoothstep(0.62, 0.95, lum);
                float3 sky = vLt * 0.62 + float3(0.10, 0.10, 0.12);

                // пятно заката на стене: от точки в комнате назад к солнцу — попали ли в проём
                float3 sl = float3(dot(sun, fX), dot(sun, Y), face);
                float spot = 0.0;
                if (sunny > 0.01)
                {
                    float2 o = q.xy + sl.xy * (q.z / max(sl.z, 0.05));
                    float sf = 0.02 + q.z * 0.02;
                    float4 wr = fT < 0.5 ? float4(0.15, 0.22, 0.85, 0.78) : fT < 1.5 ? float4(0.03, 0.19, 0.97, 0.98) : float4(0.12, 0.25, 0.84, 0.82);
                    wr *= float4(W, H, W, H);
                    spot = smoothstep(wr.x - sf, wr.x + sf, o.x) * smoothstep(wr.z + sf, wr.z - sf, o.x) * smoothstep(wr.y - sf, wr.y + sf, o.y) * smoothstep(wr.w + sf, wr.w - sf, o.y) * smoothstep(0.03, 0.05, abs(o.x - W * 0.5)) * sunny;
                }
                float3 sr = rs * (sky * 1.5 + float3(1.45, 0.86, 0.47) * spot);
                float on = st > 0.5 && st < 2.5 ? 1.0 : 0.0;
                if (st < 0.5 && h1(sd + 21.0) < 0.035) on = 0.55;
                if (on > 0.0)
                {
                    float w = i.hit.w;
                    on *= w > 0.99 ? 0.94 + 0.06 * sin(_Time.y * 9.0 + sd) * step(0.8, h1(sd + 2.0)) : w < 0.01 ? 0.0 : step(0.45, frac(sin(floor(_Time.y * 22.0) + sd) * 43.7));
                }
                float3 tintL = st > 1.5 && st < 2.5 ? float3(0.62, 0.92, 1.25) : (id > 2.5 && id < 5.0) || id > 6.5 ? float3(0.95, 1.0, 1.05) : float3(1.22, 0.95, 0.62);
                float3 room = sr + min(rl * 1.55, 1.0) * tintL * (on * 1.15);

                // ---- шторы и жалюзи сразу за стеклом
                float2 c = p.xy + d.xy / d.z * 0.10;
                float cx = c.x / W, cv = 0.0, glow = on * (0.55 + 0.45 * smoothstep(1.0, 0.0, abs(cx - 0.5) * 1.6));
                float3 cc = float3(0.0, 0.0, 0.0);
                if ((st > 2.5 && st < 3.5) || (st < 1.5 && h1(sd + 31.0) < 0.45))
                {
                    float gap = st > 2.5 ? 0.03 : 0.16 + 0.24 * h1(sd + 32.0), sag = 0.02 * sin(c.y * 3.0 + sd), x = abs(cx - 0.5) + sag;
                    cv = smoothstep(gap, gap + 0.012 + lod * 0.006, x);
                    float fo = sin(c.x * 34.0 + 1.8 * sin(c.x * 9.0 + sd) + c.y * 1.2), fq = 0.62 + 0.38 * fo * smoothstep(0.05, 0.012, fp);
                    float3 cl = h1(sd + 33.0) < 0.4 ? float3(0.34, 0.30, 0.25) : h1(sd + 33.0) < 0.7 ? float3(0.24, 0.10, 0.08) : float3(0.13, 0.16, 0.18);
                    cc = cl * (vLt * 0.75 + 0.05) * fq + cl * tintL * (glow * (1.3 + 0.5 * fo) * 1.6);
                }
                if ((st > 3.5 && st < 5.5) || (on > 0.0 && h1(sd + 41.0) < 0.45 && cv < 0.5) || (st < 0.5 && h1(sd + 41.0) < 0.16))
                {
                    float down = st > 3.5 ? (pre > 0.5 ? 0.35 + 0.5 * h1(seed2 + 9.0) : 1.0) : 0.18 + 0.4 * h1(sd + 42.0), top = H * (shop ? 0.99 : 0.79);
                    float y = top - c.y + (pre > 0.5 ? (c.x / W - 0.5) * (h1(seed2 + 8.0) - 0.5) * 0.7 : 0.012 * sin(c.x * 5.0 + sd)), full = H * 0.62, per = 0.055, k = y / per, f = frac(k);
                    float slat = 1.0 - (0.30 + 0.9 * clamp(d.y, -0.4, 0.4)), aa = smoothstep(0.12, 0.45, fp / per), cov = lerp(smoothstep(0.0, 0.08, f) * smoothstep(slat + 0.08, slat, f), slat, aa);
                    if (y > 0.0 && y < down * full)
                    {
                        float s = lerp(1.15 - 0.55 * f, 0.85, aa);
                        float3 bc = float3(0.30, 0.295, 0.285) * (vLt * 0.85 + 0.04) * s * (0.85 + 0.3 * h1(floor(k) + sd)) + float3(0.30, 0.28, 0.25) * tintL * (glow * 0.9);
                        cc = lerp(cc, bc, cov); cv = max(cv, cov);
                    }
                }
                room = lerp(room, cc, cv);

                // ---- само стекло
                float3 wob = float3(h1(seed2 + 60.0) - 0.5, h1(seed2 + 61.0) - 0.5, h1(seed2 + 62.0) - 0.5) * 0.030;
                float2 gq = float2(dot(i.viewWS + GetCameraPositionWS(), fX), vP.y);
                float4 sm = SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, gq * 0.21 + sd * 0.13), gr = SAMPLE_TEXTURE2D(_ImagoGrain, sampler_ImagoGrain, gq * float2(1.3, 0.35));
                wob += (sm.rgb - 0.5) * 0.022;
                float3 gn = normalize(fN + wob), r = reflect(-e, gn);
                float nv = clamp(dot(gn, e), 0.0, 1.0), F = 0.10 + 0.90 * pow(1.0 - nv, 5.0);
                float2 po = clamp(ImagoOcta(r) * 512.0, 1.0, 511.0) + float2(md(i.s.w, 4.0), floor(i.s.w / 4.0)) * 512.0;
                po /= float2(2048.0, 1536.0);
                float3 street = SAMPLE_TEXTURE2D_LOD(_Pan, sampler_Pan, float2(po.x, 1.0 - po.y), 0.0).rgb;
                float3 rf = lerp(street * street * 4.0, ImagoMirror(r, 0.05), 0.12 + 0.88 * smoothstep(0.02, 0.10, fp));
                rf = rf * rf * 1.5 + rf * 0.12;
                float gs = max(dot(r, sun), 0.0);
                float3 glint = (float3(3.4, 1.9, 0.85) * pow(gs, 900.0) + float3(0.9, 0.42, 0.14) * (pow(gs, 40.0) * 0.55)) * smoothstep(0.42, 0.75, lum);
                float edge = min(min(vQ.x, 1.0 - vQ.x) * fS.x, min(vQ.y, 1.0 - vQ.y) * fS.y);
                float dirt = clamp(smoothstep(0.30, 0.0, edge) * 0.35 + smoothstep(0.45, 0.85, sm.r) * 0.45 + smoothstep(0.55, 0.9, gr.r) * smoothstep(0.2, 0.9, vQ.y) * 0.22, 0.0, 0.75);
                float3 gls = room * (1.0 - F) * float3(0.80, 0.84, 0.82) + rf * (F * 3.2) + glint * (0.3 + F);
                gls = lerp(gls, float3(0.32, 0.29, 0.255) * vLt, dirt * 0.42);
                gls += (rim * float3(0.75, 0.95, 0.92) + crack * float3(0.55, 0.66, 0.68)) * (0.30 + lum * 0.7 + rf * 1.2) * smoothstep(0.055, 0.010, fp);
                float3 col = lerp(gls, room * 1.05, hole);
                col *= 0.35 + 0.65 * smoothstep(0.0, 0.03, edge);
                col += ImagoLive(i.viewWS + GetCameraPositionWS(), fN) * ((0.05 + dirt * 0.12) * (1.0 - hole));
                if (dist > 24.0 && fT < 1.5)                                                                     // переплёт: вблизи он настоящий
                {
                    float bar = fT < 0.5 ? smoothstep(0.035, 0.025, abs(vQ.y - 0.64) * fS.y) : smoothstep(0.045, 0.035, abs(vQ.y - 0.42) * fS.y);
                    col = lerp(col, float3(0.12, 0.125, 0.14) * vLt, bar);
                }
                float3 through, air = ImagoAirTint(i.viewWS, dist, through);
                return half4(ImagoToLinear(col * through + air * (1.0 - through)), 1.0);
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
            Offset -1, -2

            HLSLPROGRAM
            #pragma vertex dvert
            #pragma fragment dfrag

            struct DA { float4 positionOS : POSITION; float3 normalOS : NORMAL; };
            struct DV { float4 positionCS : SV_POSITION; };

            DV dvert(DA v) { DV o; o.positionCS = WinSnap(TransformWorldToHClip(WinPlace(TransformObjectToWorld(v.positionOS.xyz), v.normalOS))); return o; }
            half4 dfrag(DV i) : SV_Target { return half4(i.positionCS.z, 0.0, 0.0, 0.0); }
            ENDHLSL
        }

        Pass
        {
            Name "DepthNormals"
            Tags { "LightMode"="DepthNormals" }
            ZWrite On
            Cull Back
            Offset -1, -2

            HLSLPROGRAM
            #pragma vertex nvert
            #pragma fragment nfrag

            struct NA { float4 positionOS : POSITION; float3 normalOS : NORMAL; };
            struct NV { float4 positionCS : SV_POSITION; float3 normalWS : TEXCOORD0; };

            NV nvert(NA v) { NV o; o.positionCS = WinSnap(TransformWorldToHClip(WinPlace(TransformObjectToWorld(v.positionOS.xyz), v.normalOS))); o.normalWS = v.normalOS; return o; }
            half4 nfrag(NV i) : SV_Target { return half4(normalize(i.normalWS), 0.0); }
            ENDHLSL
        }
    }

    FallBack Off
}
