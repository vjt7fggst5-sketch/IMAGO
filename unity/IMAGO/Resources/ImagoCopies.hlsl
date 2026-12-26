// Много одинаковых фигур одной командой (Copies.cs, Graphics.RenderMeshPrimitives): органы, куски, гильзы, бочки, тела. Где стоит каждая, лежит в общей картинке _ImagoCopies.
// Номер фигуры приходит от видеокарты (SV_InstanceID), поэтому особый вариант шейдера не нужен: его сборка Unity выкидывала, и в готовой игре было пусто.
#ifndef IMAGO_COPIES
#define IMAGO_COPIES
TEXTURE2D(_ImagoCopies);
#ifndef IMAGO_COPY_IN_BUFFER
float4 _Copy;                                    // x — первая точка пачки, y — точек на фигуру, z — 1: пачка, 0 — обычный предмет сцены
#endif
float4 CopyTexel(uint id, int k)
{
    int i = int(_Copy.x + 0.5) + int(id) * int(_Copy.y + 0.5) + k;
    return LOAD_TEXTURE2D(_ImagoCopies, int2(i & 511, i >> 9));
}
struct CopyAt { float4 x, y, z, own; };          // три строки матрицы и свои четыре числа
CopyAt CopyOf(uint id)
{
    CopyAt c;
    if (_Copy.z > 0.5) { c.x = CopyTexel(id, 0); c.y = CopyTexel(id, 1); c.z = CopyTexel(id, 2); c.own = CopyTexel(id, 3); }
    else
    {
        float3 o = TransformObjectToWorld(float3(0.0, 0.0, 0.0)), a = TransformObjectToWorld(float3(1.0, 0.0, 0.0)) - o, b = TransformObjectToWorld(float3(0.0, 1.0, 0.0)) - o, d = TransformObjectToWorld(float3(0.0, 0.0, 1.0)) - o;
        c.x = float4(a.x, b.x, d.x, o.x); c.y = float4(a.y, b.y, d.y, o.y); c.z = float4(a.z, b.z, d.z, o.z); c.own = float4(0.0, 0.0, 0.0, 0.0);
    }
    return c;
}
float3 CopyPoint(CopyAt c, float3 p) { float4 q = float4(p, 1.0); return float3(dot(c.x, q), dot(c.y, q), dot(c.z, q)); }
float3 CopyDir(CopyAt c, float3 d) { return normalize(float3(dot(c.x.xyz, d), dot(c.y.xyz, d), dot(c.z.xyz, d))); }
float3 CopyTurn(CopyAt c, float3 n)              // нормаль: сплюснутая фигура — оси делим на квадрат длины
{
    float3 k = float3(c.x.x * c.x.x + c.y.x * c.y.x + c.z.x * c.z.x, c.x.y * c.x.y + c.y.y * c.y.y + c.z.y * c.z.y, c.x.z * c.x.z + c.y.z * c.y.z + c.z.z * c.z.z);
    return CopyDir(c, n / max(k, float3(1e-10, 1e-10, 1e-10)));
}
#endif
