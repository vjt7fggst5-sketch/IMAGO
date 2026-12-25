// IMAGO — стены, дороги, предметы города (URP). Общий текст двух шейдеров: ImagoRetro (сплошное) и ImagoGrates (решётки с дырами, IMAGO_CUT).
// Разделено ради скорости: видеокарта Apple пропускает всё, что закрыто другим, только у шейдера без «clip». Одна строчка с дырами в общем шейдере —
// и она рисует целиком каждую стену, даже ту, которой не видно за домом (25.12).
// Свет запечён в цвет вершин, маска свечения — отдельная картинка: красный — сила, зелёный — сквозные дыры.
#ifndef IMAGO_WORLD_INCLUDED
#define IMAGO_WORLD_INCLUDED

TEXTURE2D(_MainTex);
SAMPLER(sampler_MainTex);
TEXTURE2D(_EmisTex);
SAMPLER(sampler_EmisTex);

CBUFFER_START(UnityPerMaterial)
    float4 _MainTex_ST;
    half4 _Color;
    half _EmissionStrength;
CBUFFER_END

float _ImagoSnap;               // RetroCamera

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

#if defined(IMAGO_WORLD_DEPTH)
struct DA { float4 positionOS : POSITION; float3 normalOS : NORMAL; float2 uv : TEXCOORD0; };
struct DV { float4 positionCS : SV_POSITION; float3 normalWS : TEXCOORD0; float2 uv : TEXCOORD1; };

DV dvert(DA v)
{
    DV o;
    o.positionCS = ImagoSnap(TransformObjectToHClip(v.positionOS.xyz));
    o.normalWS = TransformObjectToWorldNormal(v.normalOS);
    o.uv = v.uv * _MainTex_ST.xy + _MainTex_ST.zw;
    return o;
}

half4 dfrag(DV i) : SV_Target
{
#if defined(IMAGO_CUT)
    clip(0.62 - SAMPLE_TEXTURE2D(_EmisTex, sampler_EmisTex, i.uv).g);
#endif
#if defined(IMAGO_NORMALS)
    return half4(normalize(i.normalWS), 0.0);
#else
    return half4(i.positionCS.z, 0.0, 0.0, 0.0);
#endif
}
#else
TEXTURE2D(_ImagoGrain);         // мелкий рисунок поверхности вблизи (Tex.GrainNoise)
SAMPLER(sampler_ImagoGrain);
float _ImagoGrainOff;           // 1 — зерно выключено в настройках
TEXTURE2D(_ImagoLamps);         // 1024 × 1: горит ли лампа (1 — да, 0,5 — мигает, 0 — разбита)
SAMPLER(sampler_ImagoLamps);

struct Attributes
{
    float4 positionOS : POSITION;        // w — номер лампы + 1, доля от 65535; 0 — не лампа (City.cs, ArenaData.Corner)
    float2 uv         : TEXCOORD0;
    half4  color      : COLOR;
};

struct Varyings
{
    float4 positionCS : SV_POSITION;
    float2 uv         : TEXCOORD0;
    half4  light      : TEXCOORD1;
    float3 viewWS     : TEXCOORD4;
};

Varyings vert(Attributes v)
{
    Varyings o;
    float3 posWS = TransformObjectToWorld(v.positionOS.xyz);
    o.viewWS = posWS - GetCameraPositionWS();
    o.positionCS = ImagoSnap(TransformWorldToHClip(posWS));
    o.light = half4(v.color.rgb * _Color.rgb, 1.0);
    float lamp = floor(v.positionOS.w * 65535.0 + 0.5);
    if (lamp > 0.5) o.light.a = SAMPLE_TEXTURE2D_LOD(_ImagoLamps, sampler_ImagoLamps, float2((lamp + 0.5) / 1024.0, 0.5), 0.0).r;
    o.uv = v.uv * _MainTex_ST.xy + _MainTex_ST.zw;
    return o;
}

half4 frag(Varyings i) : SV_Target
{
    half4 tex = SAMPLE_TEXTURE2D(_MainTex, sampler_MainTex, i.uv);
    half3 mask = SAMPLE_TEXTURE2D(_EmisTex, sampler_EmisTex, i.uv).rgb;
#if defined(IMAGO_CUT)
    clip(0.62 - mask.g);                // дыры решёток
#endif
    half glow = mask.r;
    float3 n = normalize(cross(ddy(i.viewWS), ddx(i.viewWS))), p = i.viewWS + GetCameraPositionWS();
    if (dot(n, i.viewWS) > 0.0) n = -n;
    // всё считаем «как на экране», ровно как приложение (js/map/map.js), и только в конце переводим в цвета проекта:
    // иначе слабый отсвет маски — край окна, дальний мип — в линейном проекте вспыхивал бы белой ниткой
    float dist = length(i.viewWS);
    float3 t = ImagoToScreen(tex.rgb), vl = ImagoToScreen(i.light.rgb), lv = ImagoLive(p, n) * 1.25, lt = vl + lv;
    float on = 1.0;
    if (i.light.a < 0.9)                                    // разбитая лампа мигает и гаснет, остаются серые мёртвые трубки
    {
        float2 cell = floor(p.xz * float2(0.5, -0.5));
        on = i.light.a < 0.1 ? 0.0 : step(0.45, frac(sin(floor(_Time.y * 24.0) + cell.x + cell.y) * 43.7));
        float k = smoothstep(0.03, 0.25, glow) * (1.0 - on);
        float3 grey = dot(t, float3(0.33, 0.33, 0.33)) * float3(1.0, 1.0, 1.0);
        t = lerp(t, lerp(grey, t, 0.22) * 0.30, k);
        lt = lerp(lt, min(lt, 0.62), k);
    }
    if (dist < 15.0 && glow < 0.2 && _ImagoGrainOff < 0.5)      // вблизи — зерно, царапины и поры: размер в метрах
    {
        float3 a = abs(n);
        float2 q = a.y > a.x && a.y > a.z ? p.xz : (a.x > a.z ? p.zy : p.xy);
        float g = SAMPLE_TEXTURE2D(_ImagoGrain, sampler_ImagoGrain, q * 0.83).r * 0.55 + SAMPLE_TEXTURE2D(_ImagoGrain, sampler_ImagoGrain, q.yx * 2.9).g * 0.45;
        t *= 1.0 + (g - 0.5) * 0.85 * smoothstep(15.0, 2.5, dist);
    }
    if (n.y > 0.94 && i.uv.y > 0.9 && i.uv.x < 0.375)       // асфальт: сырой после дождя, в низинах лужи (сами отражения — ImagoPuddle)
    {
        float2 w = ImagoWetness(p);
        t *= 1.32 * lerp(1.0, 0.80, w.y) * lerp(1.0, 0.62, w.x);
    }
    float nl = dot(n, _ImagoSun);
    if (_ImagoShK.y > 0.5 && dist < 95.0 && nl > 0.02)      // тень живых — только там, куда солнце и правда светит; остаётся свет неба
    {
        // сначала дешёвое: где света и так нет, тень ничего не меняет — её не считаем
        float a = smoothstep(0.02, 0.14, nl) * smoothstep(0.16, 0.42, max(vl.r, max(vl.g, vl.b)));
        if (a > 0.0 && ImagoCast(p))
        {
            float shd = ImagoLiveSun(p);
            if (shd < 0.995)
            {
                float3 dark = pow(float3(0.27, 0.32, 0.43), max(_ImagoShK.z, 0.01));
                float3 k = lerp(float3(1.0, 1.0, 1.0), dark, (1.0 - shd) * a * ImagoCity(p + n * 0.14));
                lt = vl * k + lv * (0.55 + 0.45 * k);
            }
        }
    }
    // лампы карты (маска = 1) светят своим цветом, окна и вывески — рисунком
    float3 col = glow > 0.965 ? t * vl * lerp(0.085, 1.35, on) : t * (lt + glow * _EmissionStrength * on);
    // смог между глазом и точкой — тот же, что у неба
    float3 through, air = ImagoAirTint(i.viewWS, dist, through);
    col = col * through + air * (1.0 - through);
    if (glow < 0.2) col = min(col, 1.0 + lv * 0.3);             // стена сама не светится
    return half4(ImagoToLinear(col), 1.0);
}
#endif
#endif
