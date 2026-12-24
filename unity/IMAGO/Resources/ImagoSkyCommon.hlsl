// IMAGO — общая дымка неба и мира (тот же расчёт, что FOG_GLSL в приложении: js/map/sky.js). Подключать после Core.hlsl.
// Цвета и направление на солнце задаёт Palette.Apply (глобальные _ImagoSun, _ImagoSunC, _ImagoFogC, в sRGB).
#ifndef IMAGO_SKY_COMMON_INCLUDED
#define IMAGO_SKY_COMMON_INCLUDED

float3 _ImagoSun;
float3 _ImagoSunC;
float3 _ImagoFogC;
float _ImagoFogDensity;
TEXTURE2D(_ImagoSmog);          // рисунок клубов: бесшовный шум в R и G (Tex.SmogNoise), без sRGB
SAMPLER(sampler_ImagoSmog);

// значения считаются «как на экране» (sRGB), в линейном проекте переводим
float3 ImagoToLinear(float3 c)
{
#if defined(UNITY_COLORSPACE_GAMMA)
    return c;
#else
    c = max(c, 0.0);
    return lerp(pow((c + 0.055) / 1.055, 2.4), c / 12.92, step(c, 0.04045));
#endif
}

float3 ImagoToScreen(float3 c)
{
#if defined(UNITY_COLORSPACE_GAMMA)
    return c;
#else
    c = max(c, 0.0);
    return lerp(1.055 * pow(c, 1.0 / 2.4) - 0.055, c * 12.92, step(c, 0.0031308));
#endif
}

// цвет дымки по направлению взгляда: к солнцу светлее и теплее (рассеяние вперёд), от солнца — серее
float3 ImagoFogTint(float3 d)
{
    float cs = dot(d, _ImagoSun), c0 = max(cs, 0.0);
    float2 sh = normalize(_ImagoSun.xz), dh = d.xz / max(length(d.xz), 1e-4);
    float tw = dot(dh, sh) * 0.5 + 0.5;
    float g = 0.78;
    float ph = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cs, 1.5) * 0.0796;
    float3 f = _ImagoFogC * (0.90 + 0.16 * tw);
    f += _ImagoSunC * (ph * 0.22 + pow(c0, 60.0) * 0.12 + pow(c0, 2.0) * 0.04);
    return f;
}

// Смог. Не ровная пелена, а воздух: у земли гуще, выше прозрачнее, по улицам плывут клубы. Вблизи он холодный и прозрачный, вдали тёплый и плотный,
// клубы светлее со стороны солнца, а вокруг солнца сквозь смог видны лучи.
float ImagoSmogBank(float3 p)
{
    p.z = -p.z;                     // в приложении ось z смотрит в другую сторону: так клубы, облака и лужи — на тех же местах
    float t = _Time.y;
    float2 w = float2(t * 1.3, t * 0.5) + 13.0 * sin(p.y * float2(0.050, 0.037) + p.zx * 0.031);      // изгиб — чтобы клубы не вытягивались в ровные полосы
    float n = SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, (p.xz + w + p.y * float2(0.80, 0.55)) / 210.0).r * 0.68
            + SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, (p.zx * float2(1.0, -1.0) + w * 1.9 + p.y * float2(-0.75, 0.70)) / 74.0).g * 0.32;
    return smoothstep(0.34, 0.68, n);
}

float ImagoSmogDensity(float3 p, float bank)
{
    float y = max(p.y, 0.0);
    return exp(-y / 70.0) * lerp(0.15, 1.55, bank) + 0.92 * exp(-y / 900.0);
}

// rd — от камеры до точки (не нормирован). Возвращает цвет воздуха (sRGB), в trans — сколько света точки дошло до глаза, по каналам
float3 ImagoAirTint(float3 rd, float len, out float3 trans)
{
    float3 cam = GetCameraPositionWS(), d = rd / max(len, 1e-3);
    float l = min(len, 420.0);
    float3 p0 = cam + d * l * 0.20, p1 = cam + d * l * 0.52, p2 = cam + d * l * 0.86;
    float b1 = ImagoSmogBank(p1);
    float k = ImagoSmogDensity(p0, ImagoSmogBank(p0)) + ImagoSmogDensity(p1, b1) + ImagoSmogDensity(p2, ImagoSmogBank(p2));
    float lit = clamp((b1 - ImagoSmogBank(p1 + _ImagoSun * float3(34.0, 0.0, 34.0))) * 1.3, -1.0, 1.0);      // со стороны солнца реже — клуб светлый, гуще — в тени

    float3 e = cam + rd;
    float tau = len * _ImagoFogDensity * k / 5.3;
    tau *= tau * (1.0 + 0.7 * smoothstep(190.0, 340.0, len));
    tau += smoothstep(108.0, 132.0, max(abs(e.x), abs(e.z))) * exp(-max(e.y, 0.0) / 26.0) * 6.0 * smoothstep(15.0, 80.0, len);      // за городом — море смога
    trans = exp(-tau * float3(0.90, 1.0, 1.13));

    float a = 1.0 - trans.g, c0 = max(dot(d, _ImagoSun), 0.0);
    float3 c = lerp(float3(0.37, 0.41, 0.49), ImagoFogTint(d), smoothstep(0.0, 0.62, a));
    c = c * (1.0 + lit * 0.26) + _ImagoSunC * max(lit, 0.0) * 0.07;

    float3 s1 = normalize(cross(_ImagoSun, float3(0.0, 1.0, 0.0))), s2 = cross(s1, _ImagoSun);      // лучи веером от солнца
    float h = dot(d, s2);
    float ray = SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, float2(abs(atan2(h, dot(d, s1))) * 0.95493, _Time.y * 0.0035 + h * 0.35)).g;
    return c + _ImagoSunC * smoothstep(0.50, 0.74, ray) * pow(c0, 7.0) * 0.21;
}

// col — цвет точки в цветах проекта; смешиваем «как на экране», чтобы вид совпал с приложением
float3 ImagoThroughAir(float3 col, float3 rd)
{
    float3 t, a = ImagoAirTint(rd, length(rd), t);
    return ImagoToLinear(ImagoToScreen(col) * t + a * (1.0 - t));
}
#endif
