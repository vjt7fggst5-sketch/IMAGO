// IMAGO — как выглядит кровь: общий расчёт для луж, брызг, потёков, капель в воздухе, стекла шлема и крови на телах. Рисунки собирает /home/claude/gore.
// Цвет — от толщины: тонкая плёнка алая и просвечивает, глубокая лужа тёмная. Блеск — от настоящей поверхности: небо, солнце, вспышки. Тот же расчёт — в приложении (js/game/blood.js).
// Подключать после ImagoSkyCommon.hlsl и ImagoLive.hlsl. Цвета — «как на экране».
#ifndef IMAGO_BLOOD_INCLUDED
#define IMAGO_BLOOD_INCLUDED

TEXTURE2D(_ImagoBlood);           // край, √толщины, наклон поверхности по x и y (вниз по картинке)
SAMPLER(sampler_ImagoBlood);
TEXTURE2D(_ImagoBloodBody);       // кровь на теле, плитка 1,2 м: край, очередь раны, наклон
SAMPLER(sampler_ImagoBloodBody);

// thin = exp(−2,6 · толщина)
float3 BloodCol(float thin, float dry) { return lerp(lerp(float3(0.218, 0.0056, 0.0070), float3(0.490, 0.022, 0.014), thin), float3(0.120, 0.016, 0.012), dry * 0.55); }
float3 BloodTone(float d, float dry) { return BloodCol(exp(-d * 2.6), dry); }

float3 BloodSky(float3 r, float3 S, float3 C)
{
    float m = max(r.y, 0.0), t = max(dot(r, S), 0.0);
    return lerp(float3(0.50, 0.40, 0.36), float3(0.24, 0.28, 0.38), smoothstep(0.02, 0.55, m)) * smoothstep(-0.35, 0.10, r.y) + C * (t * t * t * t * 0.28);
}

// мокрый блеск: n — поверхность, v — к глазу, sun и sky — видно ли их отсюда
float3 BloodWet(float3 n, float3 v, float sun, float sky)
{
    float nv = max(dot(n, v), 0.0), f = 1.0 - nv, f2 = f * f, F = 0.045 + 0.955 * f2 * f2 * f;
    float3 r = reflect(-v, n);
    float t = pow(max(dot(r, _ImagoSun), 0.0), 40.0), t2 = t * t, t4 = t2 * t2;
    return BloodSky(r, _ImagoSun, _ImagoSunC * sun) * (F * 1.5 * sky) + _ImagoSunC * (sun * (t4 * t4 * 1.8 + t * (0.045 + 0.9 * F)));
}

// мазок крови поверх цвета c: m — сколько закрыто, d — толщина, w — точка от глаза
float3 BloodOn(float3 c, float m, float d, float3 n, float3 w, float3 L, float sun)
{
    float3 v = -normalize(w), wet = BloodWet(n, v, sun, 0.9);
    c = lerp(c, BloodTone(d, 0.0) * L * 1.12, m * (1.0 - 0.60 * exp(-d * 7.0)));
    return c + wet / (1.0 + 0.6 * max(wet.r, max(wet.g, wet.b))) * (m * smoothstep(0.0, 0.25, d));
}

float4 BodyMap(float2 u) { return SAMPLE_TEXTURE2D(_ImagoBloodBody, sampler_ImagoBloodBody, float2(u.x, 1.0 - u.y)); }

// кровь на теле: раны открываются одна за другой, потёки ползут ниже, пока убывает здоровье. x — место на модели в покое
float3 BodyBlood(float3 c, float3 x, float3 w, float3 N, float3 L, float hurt, float sun)
{
    float3 r = abs(cross(ddx(x), ddy(x)));
    float side = smoothstep(0.40, 0.60, r.x / max(r.x + r.z, 1e-9));
    float2 uf = float2(x.x, -x.y) / 1.2 + 0.13, us = float2(x.z, -x.y) / 1.2 + float2(0.61, 0.37), fx = ddx(uf), fy = ddy(uf), sx = ddx(us), sy = ddy(us);
    float4 F = BodyMap(uf), S = BodyMap(us);
    float3 p1 = ddx(w), p2 = ddy(w);
    float ef = min(F.r - 0.5, (hurt - F.g) * 4.0) - side * 0.5, es = min(S.r - 0.5, (hurt - S.g) * 4.0) - (1.0 - side) * 0.5, k = es > ef ? 1.0 : 0.0;
    float4 B = lerp(F, S, k);
    float2 d1 = lerp(fx, sx, k), d2 = lerp(fy, sy, k), s = (B.ba * 2.0 - 1.00392) * 1.3;
    float e = max(ef, es), a = max(length(d1), length(d2)) * 60.0;
    if (e < -a) return c;
    float3 q1 = cross(p2, N), q2 = cross(N, p1);
    float hand = dot(p1, q1) < 0.0 ? -1.0 : 1.0;            // экран у разных видеокарт смотрит вверх или вниз
    float3 T = (q1 * d1.x + q2 * d2.x) * hand, Y = (q1 * d1.y + q2 * d2.y) * hand;
    float3 n = normalize(N + (T * s.x + Y * s.y) / sqrt(max(max(dot(T, T), dot(Y, Y)), 1e-20)));
    return BloodOn(c, saturate(e / max(a, 0.02) + 0.5), clamp(e * 2.6, 0.0, 1.2), n, w, L, sun);
}
#endif
