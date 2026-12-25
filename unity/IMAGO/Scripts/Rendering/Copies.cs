using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Много одинаковых фигур за кадр: органы, куски, гильзы, бочки. Рисуем по одной, а не общей командой RenderMeshInstanced:
    /// для неё шейдеру нужен особый вариант, а сборка выкидывает его, если материал создан в игре, — в редакторе всё видно, в готовой игре пусто.
    /// Каждая фигура сама отсекается по краю экрана.
    /// </summary>
    public static class Copies
    {
        static MaterialPropertyBlock own;

        /// <summary>own — свои четыре числа каждой фигуры (id — имя в шейдере). Тень бросают только те, кто ближе castFar.</summary>
        public static void Show(Mesh mesh, Material mat, Matrix4x4[] at, int n, int id, Vector4[] mine, ShadowCastingMode cast, float castFar, Vector3 eye, bool receive)
        {
            if (mesh == null || mat == null) return;
            if (own == null) own = new MaterialPropertyBlock();
            var rp = new RenderParams(mat) { matProps = mine != null ? own : null, shadowCastingMode = cast, receiveShadows = receive, lightProbeUsage = LightProbeUsage.Off };
            float rad = 0f;
            if (cast != ShadowCastingMode.Off) { Bounds b = mesh.bounds; rad = b.extents.magnitude + b.center.magnitude; }
            for (int i = 0; i < n; i++)
            {
                if (cast != ShadowCastingMode.Off)
                {
                    float x = at[i].m03 - eye.x, y = at[i].m13 - eye.y, z = at[i].m23 - eye.z;
                    bool dark = x * x + y * y + z * z < castFar * castFar;
                    rp.shadowCastingMode = dark ? cast : ShadowCastingMode.Off;
                    if (dark) Casters.Mark(new Vector3(at[i].m03, at[i].m13, at[i].m23), rad * Mathf.Max(at[i].GetColumn(0).magnitude, at[i].GetColumn(1).magnitude));
                }
                if (mine != null) own.SetVector(id, mine[i]);      // числа копируются в момент вызова
                Graphics.RenderMesh(rp, mesh, 0, at[i]);
            }
        }
    }
}
