// Рисунок поверх готового кадра (прицел, приборы, рама): цвета задуманы «как на экране», а экран проекта Universal 3D линейный — железо само переводит их
// при записи, и выключить это на Mac нельзя (GL.sRGBWrite там не слушают). Поэтому переводим сами. То же для GUI — Ink.Gui() в Scripts/Hero/Ink.cs.
#ifndef IMAGO_SCREEN
#define IMAGO_SCREEN

float3 ImagoLin(float3 c)
{
    c = max(c, 0.0);
    return lerp(pow((c + 0.055) / 1.055, 2.4), c / 12.92, step(c, 0.04045));
}

float3 ImagoScreen(float3 c)
{
#if defined(UNITY_COLORSPACE_GAMMA)
    return c;
#else
    return ImagoLin(c);
#endif
}

// Цвет, уже умноженный на прозрачность, под Blend One OneMinusSrcAlpha. back — какой яркости то, что под рисунком: на нём смешивание совпадает с задуманным точно
float4 ImagoOver(float3 c, float al, float back)
{
#if defined(UNITY_COLORSPACE_GAMMA)
    return float4(c, al);
#else
    c = min(c, 1.0);
    float3 l = ImagoLin(c), b = ImagoLin(float3(back, back, back)), m = ImagoLin(min(c + (1.0 - al) * back, 1.0));
    return float4(l, saturate(1.0 - dot(m - l, float3(0.3333, 0.3333, 0.3333)) / b.x));
#endif
}

#endif
