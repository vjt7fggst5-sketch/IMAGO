// СОБРАНО КОМАНДОЙ unity_export/mk_limb_shaders.py из js/game/limb-glsl.js и enemy-view.js приложения. Руками не править.
// Рисунок сколов: где кончается часть тела (ломаный край), трещины, кровь у среза. Край мрамора на теле и кольцо на культе считает одна и та же функция — поэтому они совпадают.
#ifndef IMAGO_LIMB_CORE
#define IMAGO_LIMB_CORE
float gmod(float a, float b) { return a - b * floor(a / b); }
float rh(float n){ n = frac(n * 0.1031 + 0.173); n *= n + 33.33; n *= n + n; return frac(n); }      // без синуса: вершинный и точечный шейдеры обязаны получить одно и то же, иначе кольцо разойдётся с краем кожи
float rimLine(float x, float n, float sd){ float i = floor(x), a, b; a = i + (rh(gmod(i, n) + sd) - 0.5) * 0.62; if (x < a) i -= 1.0; else { b = i + 1.0 + (rh(gmod(i + 1.0, n) + sd) - 0.5) * 0.62; if (x >= b) i += 1.0; }
float i0 = gmod(i + n, n), i1 = gmod(i + 1.0 + n, n); a = i + (rh(i0 + sd) - 0.5) * 0.62; b = i + 1.0 + (rh(i1 + sd) - 0.5) * 0.62; return lerp(rh(i0 * 1.7 + sd * 2.3 + 11.0), rh(i1 * 1.7 + sd * 2.3 + 11.0), clamp((x - a) / (b - a), 0.0, 1.0)) * 2.0 - 1.0; }
float rimH(float2 d, float sd){ float a = atan2(d.y, d.x) / 6.2831853 + 0.5; return rimLine(a * 8.0, 8.0, sd) * 0.80 + rimLine(a * 21.0, 21.0, sd + 5.7) * 0.20; }

// v.x — метры вдоль части, v.yz — точка сечения; a — от и до какого места часть есть, трещины, где они; b — высота зубцов и зерно краёв
// false — за краем: здесь ничего нет. away — сколько метров до ближайшего края
bool LimbCut(float3 vCs, float4 vCa, float4 vCb, out float away)
{
    away = 9.0;
    float cr = length(vCs.yz); if (cr > 0.004){ float2 cd = vCs.yz / cr; float h = vCa.y < 7.4 ? vCa.y + rimH(cd, vCb.z) * vCb.x - vCs.x : 9.0, g = vCa.x > -1.0 ? vCs.x - vCa.x - rimH(cd, vCb.w) * vCb.y : 9.0; if (min(h, g) < 0.0) return false; away = min(h, g); } else if (vCs.x > vCa.y || vCs.x < vCa.x) return false;
    return true;
}
#endif
