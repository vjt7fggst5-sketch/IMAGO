using System;
using System.Collections.Generic;
using System.Text;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Что у статуй внутри: настоящие формы органов, мышц, костей и осколков скорлупы (Resources/Hero/organs — вылеплены заранее)
    /// и порядок, в котором они вылетают. То же — js/game/anatomy.js и organ-view.js.
    /// </summary>
    public static class Anatomy
    {
        public class Part
        {
            public string name, bone;
            public bool soft;
            public Part(string n, string b, bool s) { name = n; bone = b; soft = s; }
        }

        public class Shape { public string name; public Mesh mesh; public float size, half; }

        // первые вылетают всегда, остальные — вразнобой, пока хватает кусков
        static readonly Part[] First = { new Part("guts", "Hips", true), new Part("heart", "Chest", true), new Part("lungL", "Chest", true), new Part("brain", "Head", true) };
        static readonly Part[] Rest =
        {
            new Part("liver", "Spine", true), new Part("lungR", "Chest", true), new Part("ribs", "Chest", false), new Part("muscleA", "UpperArm_R", true), new Part("muscleB", "Thigh_L", true), new Part("stomach", "Spine", true), new Part("spine", "Spine", false), new Part("steak", "Thigh_R", true),
            new Part("eye", "Head", true), new Part("femur", "Thigh_R", false), new Part("kidney", "Spine", true), new Part("gut", "Hips", true), new Part("meat1", "Thigh_L", true), new Part("muscleA", "Thigh_R", true), new Part("meat2", "UpperArm_L", true), new Part("muscleB", "Chest", true), new Part("kidney", "Spine", true), new Part("meat3", "Shin_R", true), new Part("ribs", "Chest", false), new Part("eye", "Head", true), new Part("femur", "Shin_L", false), new Part("gut", "Spine", true), new Part("meat1", "Chest", true), new Part("meat2", "Shin_L", true)
        };
        static readonly Part Eye = new Part("eye", "Head", true);
        static readonly Part[] Shells = { new Part("shell1", "", false), new Part("shell2", "", false), new Part("shell3", "", false) };

        static readonly Dictionary<string, float> Size = new Dictionary<string, float>
        {
            { "heart", 0.155f }, { "lungL", 0.25f }, { "lungR", 0.25f }, { "liver", 0.25f }, { "stomach", 0.215f }, { "guts", 0.33f }, { "gut", 0.3f }, { "kidney", 0.115f }, { "brain", 0.18f }, { "eye", 0.068f }, { "muscleA", 0.29f }, { "muscleB", 0.27f }, { "steak", 0.215f }, { "ribs", 0.29f }, { "spine", 0.28f }, { "femur", 0.36f }, { "meat1", 0.19f }, { "meat2", 0.165f }, { "meat3", 0.135f }, { "shell1", 0.23f }, { "shell2", 0.185f }, { "shell3", 0.14f }
        };
        // половина толщины лежащей формы, в долях размера
        static readonly Dictionary<string, float> Half = new Dictionary<string, float>
        {
            { "heart", 0.40f }, { "lungL", 0.40f }, { "lungR", 0.40f }, { "liver", 0.28f }, { "stomach", 0.40f }, { "guts", 0.23f }, { "gut", 0.12f }, { "kidney", 0.31f }, { "brain", 0.43f }, { "eye", 0.51f }, { "muscleA", 0.27f }, { "muscleB", 0.25f }, { "steak", 0.30f }, { "ribs", 0.21f }, { "spine", 0.42f }, { "femur", 0.18f }, { "meat1", 0.34f }, { "meat2", 0.33f }, { "meat3", 0.29f }, { "shell1", 0.27f }, { "shell2", 0.24f }, { "shell3", 0.32f }
        };

        /// <summary>n кусков: что полетит. head — убит в голову: мозг и глаза обязательно.</summary>
        public static List<Part> Carve(int n, bool head)
        {
            int ns = Mathf.RoundToInt(n * 0.30f), no = n - ns;
            var list = new List<Part>();
            if (head) { list.Add(First[3]); list.Add(Eye); list.Add(Eye); list.Add(First[0]); list.Add(First[1]); }
            else list.AddRange(First);
            var rest = (Part[])Rest.Clone();
            for (int i = rest.Length - 1; i > 0; i--)
            {
                int j = Mathf.Min(rest.Length - 1, Mathf.FloorToInt(UnityEngine.Random.value * (i < 8 ? i + 1 : Mathf.Min(i + 1, rest.Length))));
                Part q = rest[i]; rest[i] = rest[j]; rest[j] = q;
            }
            while (list.Count < no) for (int i = 0; i < rest.Length && list.Count < no; i++) list.Add(rest[i]);
            if (list.Count > no) list.RemoveRange(no, list.Count - no);
            for (int i = 0; i < ns; i++) list.Add(Shells[UnityEngine.Random.Range(0, 3)]);
            return list;
        }

        // ---------------------------------------------------------------- формы

        [Serializable] class Head { public Item[] list; }
        [Serializable] class Item { public string n; public float size, half; public int nv, nf, at; }

        static Shape[] shapes;
        static readonly Dictionary<string, int> index = new Dictionary<string, int>();

        public static int Count { get { Load(); return shapes.Length; } }
        public static Shape At(int i) { Load(); return shapes[i]; }
        public static int Find(string name) { Load(); int i; return index.TryGetValue(name, out i) ? i : -1; }

        static void Load()
        {
            if (shapes != null) return;
            shapes = new Shape[0]; index.Clear();
            var ta = Resources.Load<TextAsset>("Hero/organs");
            if (ta == null) { Debug.LogError("IMAGO: нет Resources/Hero/organs.bytes — вместо органов будут простые куски."); return; }
            byte[] b = ta.bytes;
            int n = BitConverter.ToInt32(b, 4), start = 8 + n;
            var head = JsonUtility.FromJson<Head>("{\"list\":" + Encoding.UTF8.GetString(b, 8, n) + "}");
            shapes = new Shape[head.list.Length];
            for (int i = 0; i < shapes.Length; i++)
            {
                Item h = head.list[i];
                float s, f;
                shapes[i] = new Shape { name = h.n, mesh = Build(b, start + h.at, h), size = Size.TryGetValue(h.n, out s) ? s : h.size, half = Half.TryGetValue(h.n, out f) ? f : h.half };
                index[h.n] = i;
            }
        }

        // точки: место int16×4 (/32000, w — вид поверхности), нормаль int8×4 (w — впадины), цвет, вдоль и поперёк волокон int16×2 (/2048), потом грани.
        // У каждой грани свой вид поверхности, поэтому вершины у граней не общие.
        static Mesh Build(byte[] b, int at, Item h)
        {
            int oN = at + h.nv * 8, oC = oN + h.nv * 4, oU = oC + h.nv * 4, oF = oU + h.nv * 4, c = h.nf * 3;
            var v = new Vector3[c]; var n = new Vector3[c]; var col = new Color32[c]; var uv = new List<Vector4>(c); var t = new int[c];
            for (int f = 0; f < h.nf; f++)
            {
                int i0 = BitConverter.ToUInt16(b, oF + f * 6), i1 = BitConverter.ToUInt16(b, oF + f * 6 + 2), i2 = BitConverter.ToUInt16(b, oF + f * 6 + 4);
                int k0 = BitConverter.ToInt16(b, at + i0 * 8 + 6), k1 = BitConverter.ToInt16(b, at + i1 * 8 + 6), k2 = BitConverter.ToInt16(b, at + i2 * 8 + 6);
                int kind = k0 == k1 || k0 == k2 ? k0 : k1;
                for (int q = 0; q < 3; q++)
                {
                    int i = q == 0 ? i0 : q == 1 ? i1 : i2, o = f * 3 + q, p = at + i * 8;
                    v[o] = new Vector3(BitConverter.ToInt16(b, p) / 32000f, BitConverter.ToInt16(b, p + 2) / 32000f, BitConverter.ToInt16(b, p + 4) / 32000f);
                    n[o] = new Vector3((sbyte)b[oN + i * 4] / 127f, (sbyte)b[oN + i * 4 + 1] / 127f, (sbyte)b[oN + i * 4 + 2] / 127f);
                    col[o] = new Color32(b[oC + i * 4], b[oC + i * 4 + 1], b[oC + i * 4 + 2], (byte)(Mathf.Max(0, (int)(sbyte)b[oN + i * 4 + 3]) * 2));
                    uv.Add(new Vector4(BitConverter.ToInt16(b, oU + i * 4) / 2048f, BitConverter.ToInt16(b, oU + i * 4 + 2) / 2048f, kind, 0f));
                    t[o] = o;
                }
            }
            var m = new Mesh { name = "IMAGO_Organ_" + h.n };
            m.vertices = v; m.normals = n; m.colors32 = col; m.SetUVs(0, uv); m.triangles = t;
            m.bounds = new Bounds(Vector3.zero, Vector3.one * 2.6f);
            return m;
        }
    }
}
