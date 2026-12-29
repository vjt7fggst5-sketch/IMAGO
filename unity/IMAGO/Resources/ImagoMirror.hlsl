// IMAGO — что отражает гладкий пол в точке: ищем лучом по экрану, а чего на экране нет — закатное небо. Общий для луж (ImagoPuddle) и крови (ImagoBloodMirror).
// Нужны картинка и глубина камеры (RetroCamera включает их сам). Тот же расчёт — mirror() в js/map/glow.js. Подключать после DeclareDepthTexture, DeclareOpaqueTexture и ImagoSkyCommon.
#ifndef IMAGO_MIRROR_INCLUDED
#define IMAGO_MIRROR_INCLUDED

float4 _ImagoMirror;                 // x — шагов луча, y — во сколько раз растёт шаг

// место на экране 0…1 по точке в пространстве кадра
float2 ScreenOf(float4 c) { return float2(c.x, c.y * _ProjectionParams.x) / c.w * 0.5 + 0.5; }

// глубина точки экрана в метрах (читаем точкой: в цикле обычная выборка запрещена)
float EyeAt(float2 uv) { return LinearEyeDepth(LoadSceneDepth(uint2(saturate(uv) * (_ScaledScreenParams.xy - 1.0))), _ZBufferParams); }

float3 Dusk(float3 d)
{
    float m = max(d.y, 0.0), t = max(dot(d, _ImagoSun), 0.0);
    float3 c = lerp(float3(0.50, 0.40, 0.36), float3(0.24, 0.28, 0.38), smoothstep(0.02, 0.55, m));
    return c + _ImagoSunC * (pow(t, 4.0) * 0.28 + pow(t, 40.0) * 0.6);
}

// цвет отражения «как на экране»: posWS — точка пола, view — от глаза к ней, wave — сила ряби
float3 ImagoReflection(float3 posWS, float4 scr, float3 view, float wave)
{
    float t0 = _Time.y;
    float2 rp = (float2(SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, posWS.xz * 0.21 + t0 * 0.021).r, SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, posWS.zx * 0.23 - t0 * 0.017).g) - 0.5) * wave;
    float3 n = normalize(float3(rp.x * 0.075, 1.0, rp.y * 0.075)), r = normalize(reflect(view, n));
    r.y = max(r.y, 0.012);

    float dt = 0.18, t = 0.14, hit = 0.0;
    float2 uv = ScreenOf(scr);
    int steps = int(_ImagoMirror.x);
    float4 c0 = TransformWorldToHClip(posWS), cr = mul(UNITY_MATRIX_VP, float4(r, 0.0));      // место на экране вдоль луча — прямая: начало и шаг на метр
    for (int s = 0; s < steps; s++)
    {
        float4 c = c0 + cr * t;
        float2 u = ScreenOf(float4(c.xyz, max(c.w, 0.01)));
        if (c.w < 0.2 || u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) { hit = 0.0; break; }      // луч ушёл за край кадра — там небо; место последнего шага брать нельзя: рвётся на куски
        float z = EyeAt(u), over = z < 0.6 || z > 1200.0 ? 0.0 : c.w - z;      // руки и оружие в лужах не отражаем
        uv = u;
        hit = z > 1200.0 ? 0.6 : (over > 0.02 ? 0.5 : 0.0);
        if (t > 6.0)
        {
            // вдали шаг длиннее самих вещей: где луч на глубине того, что видно в этой точке, — считаем сразу и проверяем, там ли оно
            if (z < 1200.0 && cr.w > 0.02)
            {
                float a = (z - c0.w) / cr.w;
                if (a > t - dt && a < t + dt * _ImagoMirror.y)
                {
                    float4 c2 = c0 + cr * a;
                    float z2 = EyeAt(ScreenOf(c2));
                    a = clamp((z2 - c0.w) / cr.w, t - dt, t + dt * _ImagoMirror.y);
                    c2 = c0 + cr * a;
                    float2 u2 = ScreenOf(c2);
                    if (abs(EyeAt(u2) - c2.w) < 0.06 + 0.006 * c2.w) { uv = u2; hit = 1.0; break; }
                }
            }
        }
        else if (over > 0.02 && over < 0.35 + dt * 2.0)
        {
            float a = t - dt, b = t;
            for (int q = 0; q < 4; q++)
            {
                float m = (a + b) * 0.5;
                float4 c2 = c0 + cr * m;
                float2 u2 = ScreenOf(c2);
                if (EyeAt(u2) < c2.w) { b = m; uv = u2; } else a = m;
            }
            hit = 1.0;
            break;
        }
        dt *= _ImagoMirror.y;
        t += dt;
    }
    float2 e = smoothstep(float2(0.0, 0.0), float2(0.10, 0.12), uv) * smoothstep(float2(0.0, 0.0), float2(0.10, 0.06), 1.0 - uv);
    float inside = hit > 0.0 ? e.x * e.y : 0.0, sp = 0.006 + 0.012 * min(t / 20.0, 1.0);
    float3 col = (SampleSceneColor(uv) * 2.0 + SampleSceneColor(uv + float2(0.0, sp)) + SampleSceneColor(uv - float2(0.0, sp))) * 0.25;
    return lerp(Dusk(r) * 0.8, min(ImagoToScreen(col), 2.5), inside);
}
#endif
