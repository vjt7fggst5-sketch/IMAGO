// IMAGO — отражения города. 128 мест сняты заранее настоящей картинкой игры: вывески, небо, фасады (Resources/Arena/probes.bytes).
// Каждое место — восьмигранная развёртка всего, что вокруг, и её размытые копии: зеркало 128, блеск 64, полуматт 32, матт 16, рассеянный свет 8.
// Какое место брать, каждый кадр говорит Scripts/Rendering/CityProbes.cs. Тот же расчёт — js/map/probes.js. Подключать после Core.hlsl.
#ifndef IMAGO_CITY_INCLUDED
#define IMAGO_CITY_INCLUDED

TEXTURE2D(_ImagoPr);
SAMPLER(sampler_ImagoPr);
float4 _ImagoPm3;                // место А, место Б, доля Б

float2 ImagoOcta(float3 r)
{
    r.z = -r.z;                  // снято в осях приложения
    r /= abs(r.x) + abs(r.y) + abs(r.z);
    float2 p = r.xz;
    if (r.y < 0.0) p = (1.0 - abs(r.zx)) * float2(r.x >= 0.0 ? 1.0 : -1.0, r.z >= 0.0 ? 1.0 : -1.0);
    return p * 0.5 + 0.5;
}

float3 ImagoPrOne(float place, float2 o, float l)
{
    float n = l < 0.5 ? 128.0 : l < 1.5 ? 64.0 : l < 2.5 ? 32.0 : l < 3.5 ? 16.0 : 8.0;
    float2 a = l < 0.5 ? float2(0.0, 0.0) : float2(128.0, l < 1.5 ? 0.0 : l < 2.5 ? 64.0 : l < 3.5 ? 96.0 : 112.0);
    float2 c = float2(place - 16.0 * floor(place / 16.0), floor(place / 16.0)) * float2(192.0, 128.0);
    float2 q = (c + a + clamp(o * n, 0.5, n - 0.5)) / float2(3072.0, 1024.0);
    float3 v = SAMPLE_TEXTURE2D_LOD(_ImagoPr, sampler_ImagoPr, float2(q.x, 1.0 - q.y), 0.0).rgb;
    return v * v * 4.0;
}

float3 ImagoPrTwo(float2 o, float l)
{
    float3 a = ImagoPrOne(_ImagoPm3.x, o, l);
    if (_ImagoPm3.z > 0.004) a = lerp(a, ImagoPrOne(_ImagoPm3.y, o, l), _ImagoPm3.z);
    return a;
}

// что видно в сторону r (оси Unity) при шероховатости k 0…1; цвет «как на экране»
float3 ImagoMirror(float3 r, float k)
{
    float2 o = ImagoOcta(r);
    float l = clamp(k * 4.6 - 0.35, 0.0, 3.0), f = floor(l);
    float3 a = ImagoPrTwo(o, f);
    if (l - f > 0.01) a = lerp(a, ImagoPrTwo(o, f + 1.0), l - f);
    return a;
}

float3 ImagoMirrorDif(float3 n) { return ImagoPrTwo(ImagoOcta(n), 4.0); }
#endif
