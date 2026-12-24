// IMAGO — живой свет боя: вспышки, взрывы, молнии и снаряды освещают город, врагов и руки (тот же расчёт — LIVE_GLSL в js/map/glow.js).
// Лампочки каждый кадр выставляет Scripts/Rendering/Live.cs. Подключать после ImagoSkyCommon.hlsl. Цвета — «как на экране».
#ifndef IMAGO_LIVE_INCLUDED
#define IMAGO_LIVE_INCLUDED

float4 _ImagoLP[16];     // место относительно мира, w = 1 / радиус²
float4 _ImagoLC[16];     // цвет × сила
float _ImagoLN;
float4 _ImagoLAmb;       // сколько света падает на самого героя

float3 ImagoLive(float3 posWS, float3 n)
{
    float3 s = float3(0.0, 0.0, 0.0);
    for (int i = 0; i < 16; i++)
    {
        if (float(i) + 0.5 > _ImagoLN) break;
        float3 d = _ImagoLP[i].xyz - posWS;
        float k = max(0.0, 1.0 - dot(d, d) * _ImagoLP[i].w);
        s += _ImagoLC[i].rgb * (k * k * (0.30 + 0.70 * max(dot(n, d) / max(length(d), 0.001), 0.0)));
    }
    return s / (1.0 + 0.42 * max(s.r, max(s.g, s.b)));      // вплотную не выжигает
}

// свет поверхности light (цвета проекта) плюс живой свет
float3 ImagoAddLive(float3 light, float3 live) { return ImagoToLinear(ImagoToScreen(light) + live); }

// сырость асфальта: x — лужа 0…1, y — сырость 0…1
float2 ImagoWetness(float3 p)
{
    p.z = -p.z;                     // лужи — там же, где в приложении
    float w = SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, p.xz / 23.0).r * 0.72 + SAMPLE_TEXTURE2D(_ImagoSmog, sampler_ImagoSmog, p.zx / 7.3 + 0.37).g * 0.28;
    return float2(smoothstep(0.535, 0.605, w), smoothstep(0.40, 0.56, w));
}
#endif
