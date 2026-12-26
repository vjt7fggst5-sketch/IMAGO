using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Тела и срезы рисуются пачками: все куски одной формы — одной командой, без предметов сцены, костей и своих материалов. Раньше каждая смерть создавала до трёхсот предметов сразу, а каждый лежащий кусок стоил
    /// нескольких команд в каждом проходе. У каждого куска (и у раненого врага — ради срезов) свой ряд в картинке _ImagoRows:
    /// точка 0 — насколько истлел; 4…24 — границы частей, по три точки; с 25-й — кости, по три строки матрицы «точка в покое → мир». Читают ImagoAgnecCut.shader и ImagoStump.shader. То же — js/game/limb-view.js.
    /// </summary>
    public static class LimbRows
    {
        const int Rows = 112, First = 25;
        static int wide;
        static Vector4[] data;
        static Texture2D tex;
        static bool dirty;
        static readonly bool[] used = new bool[Rows];
        static readonly int RowsId = Shader.PropertyToID("_ImagoRows");

        class Batch { public Mesh mesh; public Material mat; public int step, n; public Vector4[] at = new Vector4[24]; public Vector3 lo, hi; public bool cast; }
        static readonly List<Batch> all = new List<Batch>();
        static readonly Dictionary<Mesh, Batch>[] by = { new Dictionary<Mesh, Batch>(), new Dictionary<Mesh, Batch>() };      // без тени и с тенью
        static Material stump;
        static bool lost;

        /// <summary>Свободный ряд. −1 — все заняты.</summary>
        public static int Take(int bones)
        {
            if (data == null) { wide = First + 3 * 64; data = new Vector4[wide * Rows]; }
            if (bones > 64) { Debug.LogError("IMAGO: у модели больше 64 костей"); return -1; }
            for (int i = 0; i < Rows; i++) if (!used[i]) { used[i] = true; Head(i, 0f); return i; }
            return -1;
        }
        public static void Free(ref int row) { if (row >= 0) used[row] = false; row = -1; }
        public static void Head(int row, float ash) { data[row * wide] = new Vector4(ash, 0f, 0f, 0f); dirty = true; }
        public static void Limit(int row, int id, Vector4 a, Vector4 b, Vector4 c) { int k = row * wide + 4 + id * 3; data[k] = a; data[k + 1] = b; data[k + 2] = c; dirty = true; }
        public static void Bone(int row, int b, Vector4 x, Vector4 y, Vector4 z) { int k = row * wide + First + b * 3; data[k] = x; data[k + 1] = y; data[k + 2] = z; dirty = true; }

        static Batch For(Mesh mesh, Material mat, int step, bool cast)
        {
            Batch b;
            Dictionary<Mesh, Batch> d = by[cast ? 1 : 0];
            if (!d.TryGetValue(mesh, out b)) { b = new Batch { mesh = mesh, step = step, cast = cast }; d[mesh] = b; all.Add(b); }
            b.mat = mat;
            if (b.n == 0) { b.lo = new Vector3(1e9f, 1e9f, 1e9f); b.hi = -b.lo; }
            if ((b.n + 1) * step > b.at.Length) { var t = new Vector4[b.at.Length * 2]; System.Array.Copy(b.at, 0, t, 0, b.at.Length); b.at = t; }
            return b;
        }
        static void Grow(Batch b, Vector3 p, float r) { var e = new Vector3(r, r, r); b.lo = Vector3.Min(b.lo, p - e); b.hi = Vector3.Max(b.hi, p + e); b.n++; }

        /// <summary>Кусок: сетка нужных граней, ряд, где он и какого размера.</summary>
        public static void Skin(Mesh mesh, Material mat, int row, Vector3 p, float r, bool cast)
        {
            if (mesh == null || mat == null) return;
            Batch b = For(mesh, mat, 1, cast);
            b.at[b.n] = new Vector4(row, 0f, 0f, 0f);
            Grow(b, p, r);
        }

        /// <summary>Срез: at — ряд таблицы, место, сторона, высота зубцов; sd — зерно, шаг таблицы, вспышка, небо.</summary>
        public static void Stump(Mesh mesh, Vector4 at, Vector4 sd, int row, Vector3 p, float r, bool cast)
        {
            if (mesh == null) return;
            if (stump == null)
            {
                Shader sh = Shader.Find("IMAGO/Stump");
                if (sh == null) { if (!lost) Debug.LogError("IMAGO: не найден шейдер IMAGO/Stump"); lost = true; return; }
                stump = new Material(sh) { name = "IMAGO_Stump" };
                stump.SetTexture("_Tab", LimbData.Table);
            }
            Batch b = For(mesh, stump, 3, cast);
            int k = b.n * 3;
            b.at[k] = at; b.at[k + 1] = sd; b.at[k + 2] = new Vector4(row, 0f, 0f, 0f);
            Grow(b, p, r);
        }

        /// <summary>Отдать накопленное за кадр. Зовёт Limbs, когда все кости встали на место.</summary>
        public static void Flush()
        {
            for (int i = 0; i < all.Count; i++)
            {
                Batch b = all[i];
                if (b.n == 0) continue;
                int m = b.n * b.step, first = Copies.Take(m);
                if (first >= 0)
                {
                    System.Array.Copy(b.at, 0, Copies.Data, first, m);
                    var box = new Bounds();
                    box.SetMinMax(b.lo, b.hi);
                    Copies.Draw(b.mesh, b.mat, first, b.step, b.n, box, b.cast, true);
                }
                b.n = 0;
            }
        }

        public static void Send()
        {
            if (data == null) return;
            if (tex == null)
            {
                tex = new Texture2D(wide, Rows, TextureFormat.RGBAFloat, false, true) { name = "IMAGO_Rows", filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp, hideFlags = HideFlags.HideAndDontSave };
                Shader.SetGlobalTexture(RowsId, tex); dirty = true;
            }
            if (!dirty) return;
            dirty = false;
            tex.SetPixelData(data, 0);
            tex.Apply(false, false);
        }

        public static void Clear() { for (int i = 0; i < Rows; i++) used[i] = false; for (int i = 0; i < all.Count; i++) all[i].n = 0; }
    }
}
