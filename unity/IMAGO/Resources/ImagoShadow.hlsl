// IMAGO — тени. 1) Городская карта солнца (Arena/arena_sun, снята заранее): доходит ли до точки закат. 2) Живые тени врагов и кусков — обычные тени URP
// от солнца, их бросают только живые (дома уже в тени по-своему, свет запечён). Подключать после Lighting.hlsl. Включает и настраивает Scripts/Rendering/Gfx.cs.
#ifndef IMAGO_SHADOW_INCLUDED
#define IMAGO_SHADOW_INCLUDED

TEXTURE2D(_ImagoSunMap);          // высота вдоль солнца 0…1 (0 — пусто), 2048 × 2048
SAMPLER(sampler_ImagoSunMap);
float4 _ImagoSunX, _ImagoSunY, _ImagoSunZ;      // точка мира → место на карте и высота к солнцу
float4 _ImagoShK;                 // x — есть ли городская карта, y — живые тени, z — их сила

float ImagoSunOne(float2 uv, float z) { return SAMPLE_TEXTURE2D_LOD(_ImagoSunMap, sampler_ImagoSunMap, uv, 0.0).r > z ? 0.0 : 1.0; }

// 1 — солнце светит, 0 — тень дома; край сглажен по четырём точкам
float ImagoCity(float3 p)
{
    if (_ImagoShK.x < 0.5) return 1.0;
    float4 w = float4(p, 1.0);
    float2 u = float2(dot(_ImagoSunX, w), dot(_ImagoSunY, w));
    float z = dot(_ImagoSunZ, w) + 0.00107;
    if (min(u.x, u.y) < 0.0 || max(u.x, u.y) > 1.0) return 1.0;
    float2 q = u * 2048.0 - 0.5, f = frac(q), a = (floor(q) + 0.5) / 2048.0;
    float e = 1.0 / 2048.0;
    return lerp(lerp(ImagoSunOne(a, z), ImagoSunOne(a + float2(e, 0.0), z), f.x), lerp(ImagoSunOne(a + float2(0.0, e), z), ImagoSunOne(a + float2(e, e), z), f.x), f.y);
}

#if defined(IMAGO_RECEIVE)
TEXTURE2D(_ImagoCastMap);         // 256 × 256 на всю карту, вид вдоль солнца: 1 — сюда может лечь чья-то тень (Scripts/Rendering/Casters.cs)
SAMPLER(sampler_ImagoCastMap);
float _ImagoCastOn;               // 0 — карты нет, считать везде

// Может ли в точку упасть тень живого. Тень вдоль солнца не сдвигается, поэтому хватает одной пробы сверху; где пусто — мягкую тень
// (шестнадцать проб) не считаем вовсе: там всё равно вышла бы единица.
bool ImagoCast(float3 p)
{
    if (_ImagoCastOn < 0.5) return true;
    float4 w = float4(p, 1.0);
    float2 u = float2(dot(_ImagoSunX, w), dot(_ImagoSunY, w));
    if (min(u.x, u.y) < 0.0 || max(u.x, u.y) > 1.0) return true;
    return SAMPLE_TEXTURE2D_LOD(_ImagoCastMap, sampler_ImagoCastMap, u, 0.0).r > 0.0;
}

// тень живых: 1 — светло, 0 — темно; вдали плавно пропадает
float ImagoLiveSun(float3 p)
{
#if defined(_MAIN_LIGHT_SHADOWS) || defined(_MAIN_LIGHT_SHADOWS_CASCADE)
    if (_ImagoShK.y < 0.5) return 1.0;
    float s = MainLightRealtimeShadow(TransformWorldToShadowCoord(p));
    return lerp(s, 1.0, GetMainLightShadowFade(p));
#else
    return 1.0;
#endif
}
#endif
#endif
