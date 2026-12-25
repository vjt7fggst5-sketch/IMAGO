using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Где у моделей руки, ноги, крылья и хребет (Resources/Hero/limbs, собирает /home/claude/limbs/pack_unity.py): место вдоль части, сечения, твёрдые куски для падения,
    /// формы мяса на сколах. Номера частей: 0 левая рука, 1 правая, 2 левая нога, 3 правая, 4 левое крыло, 5 правое, 6 хребет с головой.
    /// s — метры вдоль части от плеча, бедра или таза. Те же данные, что в приложении (js/game/limb-data.js).
    /// </summary>
    public static class LimbData
    {
        /// <summary>Far — всё, что целиком на дальнем конце (голова); None — «среза нет».</summary>
        public const float Far = 7.5f, None = 9f;
        public const int Count = 7, Rows = 32, Stride = 48, Spine = 6;

        /// <summary>Часть тела: длины звеньев, где начинается и кончается, таблица сечений (32 ряда: середина и радиус, ось и кость, u и вторая кость, v и её вес, 32 радиуса по кругу).</summary>
        public class Limb
        {
            public int id, row;
            public float[] seg, T;
            public float s0, s1;
            /// <summary>Длина звена: 0 — верхнее, 1 — нижнее (у крыла — всё, что дальше первого).</summary>
            public float Len(int k) { return id > 3 && k == 1 ? seg[1] + (id < 6 ? seg[2] : 0f) : seg[k]; }
            public float Step { get { return (s1 - s0) / (Rows - 1); } }
            public Vector3 V(int row, int at) { int o = row * Stride + at; return new Vector3(T[o], T[o + 1], T[o + 2]); }
            public float F(int row, int at) { return T[row * Stride + at]; }
        }

        /// <summary>Твёрдый кусок для падения: одна кость или несколько, что едут вместе.</summary>
        public class Group
        {
            public string name;
            public int limb, bone, parent;
            public int[] bones;
            public Vector3 joint;
            public float mass, s0, s1;
            public Vector3[] at;                 // точки касания пола: место, радиус, где вдоль части
            public float[] r, s;
        }

        public class Kind
        {
            public string name;
            public string[] boneNames;
            public Vector3[] rest;               // кости в покое, в осях модели
            public readonly Limb[] limbs = new Limb[Count];
            public Group[] groups;
            public int[] groupOf;                // кость → кусок
            public readonly Dictionary<string, short[]> cut = new Dictionary<string, short[]>();
            public bool Has(int id) { return limbs[id] != null; }
        }

        static readonly Dictionary<string, Kind> kinds = new Dictionary<string, Kind>();
        static readonly Dictionary<string, Mesh> stumps = new Dictionary<string, Mesh>();
        static bool loaded;
        static Texture2D table;

        static string Str(BinaryReader br) { int n = br.ReadInt32(); return Encoding.UTF8.GetString(br.ReadBytes(n)); }
        static float[] Floats(BinaryReader br, int n) { var a = new float[n]; for (int i = 0; i < n; i++) a[i] = br.ReadSingle(); return a; }
        static Vector3 Vec(BinaryReader br) { float x = br.ReadSingle(), y = br.ReadSingle(), z = br.ReadSingle(); return new Vector3(x, y, z); }

        /// <summary>Вид врага: pawn, agnec, mage, archer. Нет данных — null: тогда всё как раньше, без отстрела.</summary>
        public static Kind Get(string kind)
        {
            Load();
            Kind k;
            return kinds.TryGetValue(kind, out k) ? k : null;
        }

        /// <summary>Таблицы сечений всех частей одной картинкой — для шейдера среза.</summary>
        public static Texture2D Table { get { Load(); return table; } }

        static void Load()
        {
            if (loaded) return;
            loaded = true;
            var ta = Resources.Load<TextAsset>("Hero/limbs");
            if (ta == null) { Debug.LogError("IMAGO: нет Hero/limbs — руки и ноги отстреливаться не будут. Скопируй папку IMAGO из архива заново."); return; }
            using (var br = new BinaryReader(new MemoryStream(ta.bytes)))
            {
                if (Encoding.ASCII.GetString(br.ReadBytes(4)) != "ILU1") { Debug.LogError("IMAGO: файл Hero/limbs повреждён (нужен формат ILU1)."); return; }
                int nk = br.ReadInt32(), rows = 0;
                for (int q = 0; q < nk; q++)
                {
                    var K = new Kind { name = Str(br) };
                    int nb = br.ReadInt32();
                    K.boneNames = new string[nb]; K.rest = new Vector3[nb]; K.groupOf = new int[nb];
                    for (int i = 0; i < nb; i++) K.boneNames[i] = Str(br);
                    for (int i = 0; i < nb; i++) K.rest[i] = Vec(br);
                    int nl = br.ReadInt32();
                    for (int i = 0; i < nl; i++)
                    {
                        var l = new Limb { id = br.ReadInt32(), seg = Floats(br, 4) };
                        l.s0 = br.ReadSingle(); l.s1 = br.ReadSingle(); l.T = Floats(br, Rows * Stride);
                        l.row = rows; rows += Rows;
                        K.limbs[l.id] = l;
                    }
                    int ng = br.ReadInt32();
                    K.groups = new Group[ng];
                    for (int i = 0; i < ng; i++)
                    {
                        var g = new Group { name = Str(br) };
                        g.limb = br.ReadInt32(); g.bone = br.ReadInt32(); g.parent = br.ReadInt32();
                        g.bones = new int[br.ReadInt32()];
                        for (int j = 0; j < g.bones.Length; j++) { g.bones[j] = br.ReadInt32(); K.groupOf[g.bones[j]] = i; }
                        g.joint = Vec(br); g.mass = br.ReadSingle(); g.s0 = br.ReadSingle(); g.s1 = br.ReadSingle();
                        int np = br.ReadInt32();
                        g.at = new Vector3[np]; g.r = new float[np]; g.s = new float[np];
                        for (int j = 0; j < np; j++) { g.at[j] = Vec(br); g.r[j] = br.ReadSingle(); g.s[j] = br.ReadSingle(); }
                        K.groups[i] = g;
                    }
                    int nm = br.ReadInt32();
                    for (int i = 0; i < nm; i++)
                    {
                        string part = Str(br);
                        var a = new short[br.ReadInt32() * 4];
                        for (int j = 0; j < a.Length; j++) a[j] = br.ReadInt16();
                        K.cut[part] = a;
                    }
                    kinds[K.name] = K;
                }
                int ns = br.ReadInt32();
                for (int i = 0; i < ns; i++) { string n = Str(br); stumps[n] = Stump(n, br); }
                var px = new float[12 * rows * 4];
                foreach (Kind K in kinds.Values)
                    for (int i = 0; i < Count; i++)
                        if (K.limbs[i] != null) System.Array.Copy(K.limbs[i].T, 0, px, K.limbs[i].row * Stride, Rows * Stride);
                table = new Texture2D(12, rows, TextureFormat.RGBAFloat, false, true) { name = "IMAGO_Limbs", filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
                table.SetPixelData(px, 0);
                table.Apply(false, false);
            }
        }

        /// <summary>Вписать в сетку модели, где на какой части стоит каждая вершина (набор координат 3: место вдоль, точка сечения, номер части).</summary>
        public static void Mark(Mesh mesh, string kind, string part)
        {
            Kind K = Get(kind);
            short[] a = null;
            if (K != null) K.cut.TryGetValue(part, out a);
            int n = mesh.vertexCount;
            if (a == null || a.Length != n * 4)
            {
                if (K != null) Debug.LogWarning("IMAGO: у модели " + kind + " / " + part + " нет разметки частей тела.");
                return;
            }
            var v = new List<Vector4>(n);
            for (int i = 0; i < n; i++) v.Add(new Vector4(a[i * 4] / 32767f * 8f, a[i * 4 + 1] / 32767f, a[i * 4 + 2] / 32767f, a[i * 4 + 3]));
            mesh.SetUVs(3, v);
        }

        public static Mesh StumpMesh(string shape) { Load(); Mesh m; return stumps.TryGetValue(shape, out m) ? m : null; }

        /// <summary>Какая форма мяса встаёт на срез. side: 1 — культя на теле, −1 — конец отлетевшего куска.</summary>
        public static string Shape(Limb l, float s, float side)
        {
            string e = side > 0f ? "" : "2";
            if (l.id < 2) return (s < l.seg[0] ? "arm" : "fore") + e;
            if (l.id < 4) return (s < l.seg[0] ? "thigh" : "shin") + e;
            if (l.id < 6) return "wing" + e;
            return (s < l.seg[1] ? "waist" : "neck") + e;
        }

        // форма мяса и кольцо битого мрамора вокруг: место — в долях радиуса, расставляет их по телу шейдер IMAGO/Stump
        static Mesh Stump(string name, BinaryReader br)
        {
            const int SN = 72;
            int nv = br.ReadInt32(), nf = br.ReadInt32();
            var pos = new short[nv * 4]; for (int i = 0; i < pos.Length; i++) pos[i] = br.ReadInt16();
            var nrm = new sbyte[nv * 4]; for (int i = 0; i < nrm.Length; i++) nrm[i] = br.ReadSByte();
            byte[] col = br.ReadBytes(nv * 4);
            var uv = new short[nv * 2]; for (int i = 0; i < uv.Length; i++) uv[i] = br.ReadInt16();
            var idx = new int[nf * 3]; for (int i = 0; i < idx.Length; i++) idx[i] = br.ReadUInt16();
            int n = nf * 3 + SN * 4 * 6;
            var V = new Vector3[n]; var N = new Vector3[n]; var C = new Color32[n]; var U = new List<Vector4>(n); var T = new int[n];
            for (int f = 0; f < nf; f++)
            {
                int a = idx[f * 3], b = idx[f * 3 + 1], c = idx[f * 3 + 2];
                int ma = pos[a * 4 + 3], mb = pos[b * 4 + 3], mc = pos[c * 4 + 3], m = ma == mb || ma == mc ? ma : mb;      // вид ткани у грани один
                for (int k = 0; k < 3; k++)
                {
                    int i = idx[f * 3 + k], o = f * 3 + k;
                    V[o] = new Vector3(pos[i * 4] / 16000f, pos[i * 4 + 1] / 16000f, pos[i * 4 + 2] / 16000f);
                    N[o] = new Vector3(nrm[i * 4] / 127f, nrm[i * 4 + 1] / 127f, nrm[i * 4 + 2] / 127f);
                    C[o] = new Color32(col[i * 4], col[i * 4 + 1], col[i * 4 + 2], (byte)Mathf.Clamp(nrm[i * 4 + 3] * 2, 0, 255));
                    U.Add(new Vector4(uv[i * 2] / 2048f, uv[i * 2 + 1] / 2048f, m, 0f));
                }
            }
            float[] R = { 0.90f, 0.985f, 0.90f, 0.80f, 0.74f };
            int[] qk = { 0, 0, 1, 1, 0, 1 }, qi = { 0, 1, 0, 0, 1, 1 };
            int at = nf * 3;
            for (int i = 0; i < SN; i++)
                for (int k = 0; k < 4; k++)
                    for (int e = 0; e < 6; e++)
                    {
                        int kk = k + qk[e];
                        float a = (i + qi[e]) / (float)SN * 6.2831853f, x = Mathf.Cos(a), y = Mathf.Sin(a);
                        V[at] = new Vector3(x * R[kk], y * R[kk], 0f); N[at] = new Vector3(x, y, 0f); C[at] = new Color32(255, 255, 255, 255);
                        U.Add(new Vector4(0f, 0f, 21 + kk, 0f));
                        at++;
                    }
            for (int i = 0; i < n; i++) T[i] = i;
            var mesh = new Mesh { name = "IMAGO_Stump_" + name };
            mesh.indexFormat = n > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16;
            mesh.vertices = V; mesh.normals = N; mesh.colors32 = C; mesh.SetUVs(0, U); mesh.triangles = T;
            mesh.bounds = new Bounds(new Vector3(0f, 1.5f, 0f), Vector3.one * 6f);      // место считает шейдер; настоящие границы даёт LimbLook
            return mesh;
        }
    }
}
