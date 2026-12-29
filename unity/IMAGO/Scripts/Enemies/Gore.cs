using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Кровь, мясо, мраморные осколки, дым. Полёт каждой капли считается один раз — в момент выстрела: дуга, во что и когда попадёт, какое там
    /// останется пятно. Дальше всё рисует видеокарта по времени (шейдер IMAGO/Gore), поэтому крови может быть очень много.
    /// Те же числа, что в приложении (js/game/gore.js).
    /// Из врагов вылетают настоящие органы, мышцы и кости (Anatomy.cs, шейдер IMAGO/Organ): падают на плоский бок и чуть оплывают.
    /// </summary>
    public class Gore : MonoBehaviour
    {
        public const float G = 14f;                                 // капли падают медленнее героя — их успеваешь разглядеть
        const int MaxDrops = 6000, MaxMarks = 4500, MaxScars = 1400, MaxPuffs = 700, MaxGibs = 720, PerShape = 160;
        public enum Bit { Meat, Stone, Bone, Slab }      // Slab — осколок стены мага: плоский, без крови
        public enum Spot { Blood = 0, Soot = 1, Cut = 2 }

        static Gore inst;
        public static Gore I
        {
            get
            {
                if (inst == null) { var go = new GameObject("IMAGO_Gore"); inst = go.AddComponent<Gore>(); inst.Setup(); }
                return inst;
            }
        }
        public static bool Alive { get { return inst != null; } }

        // ---------------------------------------------------------------- кольцевой буфер квадратов: новые затирают самые старые

        [StructLayout(LayoutKind.Sequential)]
        struct Vtx { public Vector3 corner; public Vector4 a, b, c, d; }

        // настройки графики (Gfx.cs): доля крови, сколько кусков держать, сколько секунд они лежат
        static float blood = 1f, keep = 30f;
        static int pieces = 260;

        public static void Set(float amount, int count, float seconds)
        {
            blood = amount; pieces = Mathf.Clamp(count, 20, 600); keep = seconds;
            if (inst != null) inst.Limits();
        }

        void Limits()
        {
            drops.Limit(Mathf.RoundToInt(1200f + 2400f * blood)); marks.Limit(Mathf.RoundToInt(1400f + 1400f * blood)); places.Clear(); Shader.SetGlobalFloat(KeepId, keep); Shader.SetGlobalFloat(ScarKeepId, ScarKeep); puffs.Limit(Mathf.RoundToInt(220f + 240f * blood));
            while (gibs.Count > pieces * 1.2f) gibs.RemoveAt(0);
        }

        class Ring
        {
            /// <summary>Сколько мест в круге и куда ляжет следующая запись.</summary>
            public int Max { get { return max; } }
            public int Next { get { return i; } }
            readonly int cap;
            int max;
            readonly Vtx[] v;
            readonly Mesh mesh;
            int i, lo = int.MaxValue, hi = -1, used;
            readonly MeshRenderer mr;

            public Ring(string name, int max, Material mat, Transform parent)
            {
                this.max = cap = max;
                v = new Vtx[max * 4];
                mesh = new Mesh { name = name };
                mesh.MarkDynamic();
                mesh.SetVertexBufferParams(max * 4, new VertexAttributeDescriptor(VertexAttribute.Position, VertexAttributeFormat.Float32, 3),
                    new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.Float32, 4), new VertexAttributeDescriptor(VertexAttribute.TexCoord1, VertexAttributeFormat.Float32, 4),
                    new VertexAttributeDescriptor(VertexAttribute.TexCoord2, VertexAttributeFormat.Float32, 4), new VertexAttributeDescriptor(VertexAttribute.TexCoord3, VertexAttributeFormat.Float32, 4));
                var t = new int[max * 6];
                for (int k = 0; k < max; k++)
                {
                    v[k * 4].corner = new Vector3(-1f, -1f, 0f); v[k * 4 + 1].corner = new Vector3(1f, -1f, 0f); v[k * 4 + 2].corner = new Vector3(1f, 1f, 0f); v[k * 4 + 3].corner = new Vector3(-1f, 1f, 0f);
                    t[k * 6] = k * 4; t[k * 6 + 1] = k * 4 + 1; t[k * 6 + 2] = k * 4 + 2; t[k * 6 + 3] = k * 4; t[k * 6 + 4] = k * 4 + 2; t[k * 6 + 5] = k * 4 + 3;
                }
                mesh.SetVertexBufferData(v, 0, 0, v.Length, 0, MeshUpdateFlags.DontRecalculateBounds);
                mesh.SetIndexBufferParams(max * 6, IndexFormat.UInt32);
                mesh.SetIndexBufferData(t, 0, 0, t.Length, MeshUpdateFlags.DontRecalculateBounds);
                mesh.subMeshCount = 1;
                mesh.SetSubMesh(0, new SubMeshDescriptor(0, 0), MeshUpdateFlags.DontRecalculateBounds);
                mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 4000f);
                var go = new GameObject(name);
                go.transform.SetParent(parent, false);
                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = mat; mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false;
            }

            /// <summary>Нарисовать те же записи ещё раз другим материалом.</summary>
            public void Also(Material mat)
            {
                var go = new GameObject(mat.name);
                go.transform.SetParent(mr.transform, false);
                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                var r2 = go.AddComponent<MeshRenderer>();
                r2.sharedMaterial = mat; r2.shadowCastingMode = ShadowCastingMode.Off; r2.receiveShadows = false;
            }

            /// <summary>Переписать запись на её месте.</summary>
            public void Set(int k, Vector4 a, Vector4 b, Vector4 c, Vector4 d)
            {
                for (int q = 0; q < 4; q++) { int o = k * 4 + q; v[o].a = a; v[o].b = b; v[o].c = c; v[o].d = d; }
                if (k < lo) lo = k;
                if (k > hi) hi = k;
            }
            public void Wipe(int k) { Set(k, Vector4.zero, Vector4.zero, Vector4.zero, Vector4.zero); }

            public void Put(Vector4 a, Vector4 b, Vector4 c, Vector4 d)
            {
                Set(i, a, b, c, d);
                i = (i + 1) % max;
                if (used < max) { used++; mesh.SetSubMesh(0, new SubMeshDescriptor(0, used * 6), MeshUpdateFlags.DontRecalculateBounds | MeshUpdateFlags.DontValidateIndices); }
            }

            public void Flush()
            {
                if (hi < lo) return;
                mesh.SetVertexBufferData(v, lo * 4, lo * 4, (hi - lo + 1) * 4, 0, MeshUpdateFlags.DontRecalculateBounds);
                lo = int.MaxValue; hi = -1;
            }

            public void Clear()
            {
                for (int k = 0; k < v.Length; k++) { v[k].a = v[k].b = v[k].c = v[k].d = Vector4.zero; }
                lo = 0; hi = cap - 1; i = 0;
            }

            /// <summary>Сколько держать одновременно; лишнее стирается.</summary>
            public void Limit(int n)
            {
                n = Mathf.Clamp(n, 8, cap);
                if (n == max) return;
                Clear();
                max = n; used = 0;
                mesh.SetSubMesh(0, new SubMeshDescriptor(0, 0), MeshUpdateFlags.DontRecalculateBounds | MeshUpdateFlags.DontValidateIndices);
            }
        }

        // Пятна не копятся слоями: на одном месте их не больше Lay, новое встаёт вместо самого старого, которое оно закрывает; больших луж на месте — три. Раньше в гуще боя их ложилось до трёхсот пятидесяти одно на другое:
        // видно только верхние, а видеокарта рисует все. Клетка — 0,45 м на полу или стене; каждое пятно помнит, в каких клетках лежит его середина. То же — js/game/gore.js.
        class Places
        {
            const int Lay = 5;
            const float Big = 0.42f, Cell = 0.45f;
            class One { public readonly List<long> on = new List<long>(); public Vector3 p; public float size, t; }
            readonly One[] at;
            readonly Dictionary<long, List<int>> map = new Dictionary<long, List<int>>();
            readonly Stack<List<int>> spare = new Stack<List<int>>();
            int ax; float u, v, w;

            public Places(int max) { at = new One[max]; for (int i = 0; i < at.Length; i++) at[i] = new One(); }
            static long Key(int ax, float u, float v, float w) { return ax + ((long)Mathf.RoundToInt(u / Cell) + 2048L) * 4L + ((long)Mathf.RoundToInt(v / Cell) + 2048L) * 16384L + ((long)Mathf.RoundToInt(w / 0.6f) + 512L) * 67108864L; }

            void Drop(int i)
            {
                One m = at[i];
                for (int k = 0; k < m.on.Count; k++)
                {
                    List<int> a;
                    if (!map.TryGetValue(m.on[k], out a)) continue;
                    int j = a.IndexOf(i);
                    if (j >= 0) { a[j] = a[a.Count - 1]; a.RemoveAt(a.Count - 1); }
                    if (a.Count == 0) { map.Remove(m.on[k]); spare.Push(a); }
                }
                m.on.Clear(); m.size = 0f;
            }

            /// <summary>Есть ли место пятну: номер записи, −1 — новая, −2 — там и так всё в крови.</summary>
            public int Room(Vector3 p, Vector3 n, float size, float now, float keep, Ring ring)
            {
                ax = Mathf.Abs(n.y) > 0.7f ? 0 : Mathf.Abs(n.x) > Mathf.Abs(n.z) ? 1 : 2;
                u = ax == 1 ? p.y : p.x; v = ax == 2 ? p.y : p.z; w = ax == 0 ? p.y : ax == 1 ? p.x : p.z;
                List<int> a;
                if (!map.TryGetValue(Key(ax, u, v, w), out a)) return -1;
                int old = -1, n0 = 0, n1 = 0, o1 = -1;
                for (int j = a.Count - 1; j >= 0; j--)
                {
                    if (j >= a.Count) continue;
                    int i = a[j];
                    One m = at[i];
                    if (now - m.t > keep * 1.1f) { Drop(i); continue; }
                    float l = (m.p - p).magnitude;
                    if (m.size < size * 0.5f && l < size * 0.4f) { Drop(i); ring.Wipe(i); continue; }
                    n0++;
                    if (m.size >= Big) { n1++; if (o1 < 0 || m.t < at[o1].t) o1 = i; }
                    if (m.size <= size * 1.5f && l < (size + m.size) * 0.5f && (old < 0 || m.t < at[old].t)) old = i;
                }
                return size >= Big && n1 >= 2 ? o1 : n0 < Lay ? -1 : old < 0 ? -2 : old;
            }

            /// <summary>Записать пятно i на место, которое только что смотрел Room.</summary>
            public void Set(int i, Vector3 p, float size, float now)
            {
                Drop(i);
                One m = at[i];
                float R = size * 0.75f;
                int c = Mathf.Min(4, Mathf.FloorToInt(R / Cell));
                m.p = p; m.size = size; m.t = now;
                for (int a = -c; a <= c; a++)
                    for (int b = -c; b <= c; b++)
                    {
                        if ((a * a + b * b) * Cell * Cell > R * R) continue;
                        long k = Key(ax, u + a * Cell, v + b * Cell, w);
                        List<int> q;
                        if (!map.TryGetValue(k, out q)) map[k] = q = spare.Count > 0 ? spare.Pop() : new List<int>(8);
                        q.Add(i); m.on.Add(k);
                    }
            }

            public void Clear() { foreach (var q in map) { q.Value.Clear(); spare.Push(q.Value); } map.Clear(); for (int i = 0; i < at.Length; i++) { at[i].on.Clear(); at[i].size = 0f; } }
        }
        readonly Places places = new Places(MaxMarks), scarPlaces = new Places(MaxScars);

        class Gib
        {
            public Bit kind; public int shape, n; public float size, t0, end, w, a0, a, trail; public Vector3 p0, v0, ax, p;
            public bool rest, hasHit; public ArcHit hit; public Quaternion turn;
            // орган: номер формы (−1 — простой кусок), мягкий ли, как лежит
            public int organ = -1; public bool soft; public float seed, lie, sq = 1f, half; public Quaternion Q = Quaternion.identity, q0, q1; public Vector3 pa, pb, at0;
        }
        struct ArcHit { public float t; public Vector3 p, n, v; }

        // следы оружия — отдельно от крови: лежат дольше и её не вытесняют; рисует IMAGO/Scars
        Ring drops, marks, puffs, scars;
        static float ScarKeep { get { return Mathf.Max(60f, keep); } }
        readonly List<Gib> gibs = new List<Gib>();
        float time;
        static readonly int TimeId = Shader.PropertyToID("_ImagoGoreT"), KeepId = Shader.PropertyToID("_ImagoGoreKeep"), ScarKeepId = Shader.PropertyToID("_ImagoScarKeep");
        const int Shapes = 6, Kinds = 4;
        Mesh[][] lumps;
        Material[] lumpMats;
        readonly Matrix4x4[][] batch = new Matrix4x4[Kinds * Shapes][];
        readonly int[] batchN = new int[Kinds * Shapes];
        Material organMat;
        Matrix4x4[][] organM;
        Vector4[][] organK;
        int[] organN;

        void Setup()
        {
            Shader.SetGlobalTexture("_ImagoNoise", EnergyNoise.Get());
            var bl = Resources.Load<TextAsset>("Hero/blood");              // готовые пятна: считать их в каждой точке каждого слоя было дороже всего кадра
            if (bl == null) Debug.LogError("IMAGO: нет картинки крови (Hero/blood)");
            else
            {
                var tb = new Texture2D(2, 2, TextureFormat.RGBA32, true, true) { name = "IMAGO_Blood", wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Trilinear, anisoLevel = 4 };
                tb.LoadImage(bl.bytes, true);
                Shader.SetGlobalTexture("_ImagoBlood", tb);
            }
            bl = Resources.Load<TextAsset>("Hero/scars");                  // следы оружия: копоть, скол, высота, тон
            if (bl == null) Debug.LogError("IMAGO: нет картинки следов (Hero/scars)");
            else
            {
                var tb = new Texture2D(2, 2, TextureFormat.RGBA32, true, true) { name = "IMAGO_Scars", wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Trilinear, anisoLevel = 4 };
                tb.LoadImage(bl.bytes, true);
                Shader.SetGlobalTexture("_ImagoScars", tb);
            }
            bl = Resources.Load<TextAsset>("Hero/blood_body");             // раны и потёки на телах
            if (bl == null) Debug.LogError("IMAGO: нет картинки крови на телах (Hero/blood_body)");
            else
            {
                var tb = new Texture2D(2, 2, TextureFormat.RGBA32, true, true) { name = "IMAGO_BloodBody", wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Trilinear, anisoLevel = 4 };
                tb.LoadImage(bl.bytes, true);
                Shader.SetGlobalTexture("_ImagoBloodBody", tb);
            }
            Shader sh = Shader.Find("IMAGO/Gore"), cs = Shader.Find("IMAGO/Chunk");
            if (sh == null || cs == null) { Debug.LogError("IMAGO: не найдены шейдеры крови (IMAGO/Gore, IMAGO/Chunk)"); sh = sh != null ? sh : Shader.Find("Universal Render Pipeline/Unlit"); cs = cs != null ? cs : Shader.Find("Universal Render Pipeline/Unlit"); }
            marks = new Ring("Gore marks", MaxMarks, Layer(sh, 1f, 2990), transform);
            Shader ms = Shader.Find("IMAGO/BloodMirror");                  // мокрая кровь отражает город — поверх пятен
            if (ms == null) Debug.LogError("IMAGO: не найден шейдер IMAGO/BloodMirror"); else marks.Also(new Material(ms) { name = "IMAGO_BloodMirror", renderQueue = 2991 });
            Shader ss = Shader.Find("IMAGO/Scars");
            if (ss == null) { Debug.LogError("IMAGO: не найден шейдер IMAGO/Scars"); ss = sh; }
            scars = new Ring("Scars", MaxScars, ScarMat(ss, false), transform);
            scars.Also(ScarMat(ss, true));
            drops = new Ring("Gore drops", MaxDrops, Layer(sh, 0f, 3004), transform);
            puffs = new Ring("Gore puffs", MaxPuffs, Layer(sh, 2f, 3006), transform);
            lumps = new Mesh[Kinds][]; lumpMats = new Material[Kinds];
            Texture2D marble = null;
            var ta = Resources.Load<TextAsset>("Mage/wall_tex");
            if (ta != null) { marble = new Texture2D(2, 2, TextureFormat.RGB24, true, false); marble.LoadImage(ta.bytes, false); marble.wrapMode = TextureWrapMode.Repeat; }
            for (int k = 0; k < Kinds; k++)
            {
                lumps[k] = new Mesh[Shapes];
                for (int s = 0; s < Shapes; s++) { lumps[k][s] = Lump((Bit)k, s); batch[k * Shapes + s] = new Matrix4x4[MaxGibs]; }
                var m = new Material(cs) { name = "IMAGO_Chunk" + k };
                m.SetFloat("_Kind", k);
                if (k == (int)Bit.Slab) m.SetTexture("_MainTex", MageWall.Stone()); else if (marble != null) m.SetTexture("_MainTex", marble);
                lumpMats[k] = m;
            }
            int no = Anatomy.Count;
            organM = new Matrix4x4[no][]; organK = new Vector4[no][]; organN = new int[no];
            for (int i = 0; i < no; i++) { organM[i] = new Matrix4x4[PerShape]; organK[i] = new Vector4[PerShape]; }
            Shader os = Shader.Find("IMAGO/Organ");
            if (os == null) Debug.LogError("IMAGO: не найден шейдер IMAGO/Organ");
            organMat = new Material(os != null ? os : cs) { name = "IMAGO_Organ" };
            if (marble != null) organMat.SetTexture("_MainTex", marble);
            Limits();
        }

        // первый проход умножает цвет стены, второй прибавляет свечение раскалённого дна
        static Material ScarMat(Shader sh, bool hot)
        {
            var m = new Material(sh) { name = hot ? "IMAGO_ScarsHot" : "IMAGO_Scars", renderQueue = hot ? 2992 : 2988 };
            m.SetFloat("_Hot", hot ? 1f : 0f);
            m.SetFloat("_SrcB", (float)(hot ? BlendMode.One : BlendMode.DstColor));
            m.SetFloat("_DstB", (float)(hot ? BlendMode.One : BlendMode.SrcAlpha));
            return m;
        }

        static Material Layer(Shader sh, float kind, int queue)
        {
            var m = new Material(sh) { name = "IMAGO_Gore" + kind, renderQueue = queue };
            m.SetFloat("_Kind", kind);
            m.SetFloat("_ZT", kind > 1.5f ? 8f : 4f);      // клубы сами смотрят глубину кадра: края мягкие
            return m;
        }

        /// <summary>Одеть предмет гранёным куском мрамора (камни Пастыря): полуразмер около 0,8.</summary>
        public static void Rock(GameObject go)
        {
            go.AddComponent<MeshFilter>().sharedMesh = I.lumps[(int)Bit.Stone][Random.Range(0, Shapes)];
            var r = go.AddComponent<MeshRenderer>();
            r.sharedMaterial = I.lumpMats[(int)Bit.Stone]; r.shadowCastingMode = ShadowCastingMode.On;
            Casters.Add(r);
        }

        // гранёный кусок: многогранник, помятый по зерну; у каждой грани своя нормаль
        static Mesh Lump(Bit kind, int seed)
        {
            float g = (1f + Mathf.Sqrt(5f)) * 0.5f;
            Vector3[] p = { new Vector3(-1, g, 0), new Vector3(1, g, 0), new Vector3(-1, -g, 0), new Vector3(1, -g, 0), new Vector3(0, -1, g), new Vector3(0, 1, g), new Vector3(0, -1, -g), new Vector3(0, 1, -g), new Vector3(g, 0, -1), new Vector3(g, 0, 1), new Vector3(-g, 0, -1), new Vector3(-g, 0, 1) };
            int[] f = { 0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1 };
            var tri = new List<Vector3>();
            for (int i = 0; i < f.Length; i += 3)
            {
                Vector3 a = p[f[i]].normalized, b = p[f[i + 1]].normalized, c = p[f[i + 2]].normalized;
                if (kind == Bit.Stone || kind == Bit.Slab) { tri.Add(a); tri.Add(b); tri.Add(c); continue; }
                Vector3 x = ((a + b) * 0.5f).normalized, y = ((b + c) * 0.5f).normalized, z = ((c + a) * 0.5f).normalized;
                tri.AddRange(new[] { a, x, z, x, b, y, z, y, c, x, y, z });
            }
            float s = seed * 1.7f + 0.31f;
            var v = new Vector3[tri.Count]; var n = new Vector3[tri.Count]; var o = new Vector4[tri.Count]; var t = new int[tri.Count];
            for (int i = 0; i < v.Length; i++)
            {
                Vector3 q = tri[i];
                if (kind == Bit.Bone)
                {
                    float e = Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0.55f, 0.95f, Mathf.Abs(q.y)));
                    q = new Vector3(q.x * (0.16f + 0.16f * e) + 0.06f * Mathf.Sin(q.y * 2f + s), q.y * 1.25f, q.z * (0.16f + 0.12f * e));
                }
                else
                {
                    float k = kind == Bit.Meat ? 0.45f : 0.62f;
                    var m = new Vector3(Hash(Mathf.Floor(q.x * 2.2f + 9f) + s, Mathf.Floor(q.y * 2.2f + 9f) + s), Hash(Mathf.Floor(q.y * 2.2f + 9f) + s * 1.3f, Mathf.Floor(q.z * 2.2f + 9f) + s * 1.3f), Hash(Mathf.Floor(q.z * 2.2f + 9f) + s * 1.7f, Mathf.Floor(q.x * 2.2f + 9f) + s * 1.7f));
                    q = Vector3.Scale(q, Vector3.one * (1f - k * 0.5f) + m * k);
                    q = Vector3.Scale(q, new Vector3(1f, 0.55f + 0.5f * Hash(s, 3f), 0.6f + 0.5f * Hash(s, 7f)));
                    if (kind == Bit.Slab) q = Vector3.Scale(q, new Vector3(1.35f, 1.10f, 0.42f));
                }
                v[i] = q; o[i] = new Vector4(q.x, q.y, q.z, s); t[i] = i;
            }
            for (int i = 0; i < v.Length; i += 3)
            {
                Vector3 nn = Vector3.Cross(v[i + 1] - v[i], v[i + 2] - v[i]).normalized;
                if (Vector3.Dot(nn, v[i] + v[i + 1] + v[i + 2]) < 0f) { nn = -nn; t[i + 1] = i + 2; t[i + 2] = i + 1; }
                n[i] = n[i + 1] = n[i + 2] = nn;
            }
            var mesh = new Mesh { name = "IMAGO_Lump" + kind + seed };
            mesh.vertices = v; mesh.normals = n; mesh.SetUVs(0, new List<Vector4>(o)); mesh.triangles = t;
            mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 3f);
            return mesh;
        }

        static float Hash(float x, float y)
        {
            Vector3 q = new Vector3(Frac(x * 0.1031f), Frac(y * 0.1031f), Frac(x * 0.1031f));
            float d = q.x * (q.y + 33.33f) + q.y * (q.z + 33.33f) + q.z * (q.x + 33.33f);
            q += Vector3.one * d;
            return Frac((q.x + q.y) * q.z);
        }
        static float Frac(float x) { return x - Mathf.Floor(x); }

        // ---------------------------------------------------------------- что можно пролить

        /// <summary>Клуб дыма или кровавой дымки.</summary>
        public static void Puff(Vector3 p, float s0, float s1, Color col, float life, Vector3 v)
        {
            I.puffs.Put(new Vector4(p.x, p.y, p.z, I.time), new Vector4(v.x, v.y, v.z, life), new Vector4(col.r, col.g, col.b, col.a), new Vector4(s0, s1, Random.value * 90f, 0f));
        }

        /// <summary>Пятно на поверхности: кровь, след от выстрела или рез диска (размер — полдлины). later — через сколько секунд проступит.</summary>
        public static void Mark(Vector3 p, Vector3 n, float size, Spot kind = Spot.Blood, float later = 0f, float stretch = 1f, float angle = -1f)
        {
            Gore g = I;
            float now = g.time + later;
            bool scar = kind != Spot.Blood;
            Places pl = scar ? g.scarPlaces : g.places;
            Ring ring = scar ? g.scars : g.marks;
            if (size > 0.22f) size = Fit(p, n, size);
            int at = pl.Room(p, n, size, g.time, scar ? ScarKeep : keep, ring);
            if (at == -2) return;
            Vector3 q = p + n * 0.012f;
            Vector4 a = new Vector4(q.x, q.y, q.z, now), b = new Vector4(n.x, n.y, n.z, size), c = new Vector4(Random.value * 90f, stretch, angle < 0f ? Random.value * 6.28f : angle, kind == Spot.Blood ? g.Shut(p, n) : (float)kind);
            if (at < 0) { at = ring.Next; ring.Put(a, b, c, Vector4.zero); } else ring.Set(at, a, b, c, Vector4.zero);
            pl.Set(at, p, size, now);
            if (kind == Spot.Blood && size > 0.15f && Mathf.Abs(n.y) < 0.6f)
                for (int k = 1 + Mathf.FloorToInt(Random.value * 1.4f + Mathf.Min(4f, size * 5.5f)); k > 0; k--) g.Drip(p, n, size, now);
        }

        // насколько закрыто небо над местом: 0 — открыто, 0,45 — под крышей. Спрашиваем один раз на клетку 1,5 м
        readonly Dictionary<long, float> roof = new Dictionary<long, float>();
        float Shut(Vector3 p, Vector3 n)
        {
            long k = Mathf.RoundToInt(p.x / 1.5f) + 512L + (Mathf.RoundToInt(p.z / 1.5f) + 512L) * 1024L + (Mathf.RoundToInt(p.y / 2f) + 64L) * 1048576L;
            float v;
            if (roof.TryGetValue(k, out v)) return v;
            RaycastHit h;
            v = Physics.Raycast(p + n * 0.15f + Vector3.up * 0.05f, Vector3.up, out h, 40f, Layers.WorldMask, QueryTriggerInteraction.Ignore) ? 0.45f - 0.28f * Mathf.Min(1f, h.distance / 25f) : 0f;
            if (roof.Count > 4000) roof.Clear();
            roof[k] = v;
            return v;
        }

        // потёк по стене из-под пятна: ниже стены не свисает. Вид 3: размер — полширины, вытянутость — длина
        void Drip(Vector3 p, Vector3 n, float size, float when)
        {
            Vector3 x = new Vector3(n.z, 0f, -n.x).normalized, y = (Vector3.down + n * n.y).normalized;
            float a = (Random.value + Random.value - 1f) * 0.52f * size, b = (0.05f + 0.25f * Random.value) * size, w = 0.020f + 0.022f * Random.value + 0.018f * Mathf.Min(1f, size), c = Random.value;
            Vector3 o = p + x * a + y * b;
            float L = (0.22f + 0.45f * Random.value + 0.9f * c * c * c) * Mathf.Min(1.5f, 0.45f + size * 1.3f);
            bool ok = false;
            for (int i = 0; i < 4 && !ok; i++)
            {
                RaycastHit h;
                ok = Physics.Raycast(o + y * (L + 0.04f) + n * 0.12f, -n, out h, 0.3f, Layers.WorldMask, QueryTriggerInteraction.Ignore) && Vector3.Dot(h.normal, n) > 0.8f;
                if (!ok) L *= 0.55f;
            }
            if (!ok || places.Room(o, n, 0.01f, time, keep, marks) == -2) return;
            Vector3 q = o + n * 0.013f;
            int at = marks.Next;
            marks.Put(new Vector4(q.x, q.y, q.z, when + 0.15f + 0.5f * Random.value), new Vector4(n.x, n.y, n.z, w), new Vector4(Random.value * 90f, L, 0f, 3f), Vector4.zero);
            places.Set(at, o, 0.01f, when + 0.15f);
        }

        /// <summary>Каменная крошка: падает и пропадает, следа не оставляет.</summary>
        public static void Crumb(Vector3 p, Vector3 v, float size)
        {
            ArcHit h;
            bool hit = Arc(p, v, 1.2f, out h);
            I.drops.Put(new Vector4(p.x, p.y, p.z, I.time), new Vector4(v.x, v.y, v.z, I.time + (hit ? h.t : 1.2f)), new Vector4(size, Random.value * 90f, 1f, G), Vector4.zero);
        }

        /// <summary>Одна капля: летит и шлёпается пятном.</summary>
        public static void Drop(Vector3 p, Vector3 v, float size, float spot)
        {
            ArcHit h;
            bool hit = Arc(p, v, 2.4f, out h);
            I.drops.Put(new Vector4(p.x, p.y, p.z, I.time), new Vector4(v.x, v.y, v.z, I.time + (hit ? h.t : 2.4f)), new Vector4(size, Random.value * 90f, 0f, G), Vector4.zero);
            if (!hit || spot <= 0f) return;
            float c = Mathf.Abs(Vector3.Dot(h.v, h.n)) / Mathf.Max(0.01f, h.v.magnitude);      // косой удар — пятно вытянуто по ходу
            Mark(h.p, h.n, size * spot * (4f + 4.5f * Random.value), Spot.Blood, h.t, 1f + (1f - c) * 1.5f, Along(h.n, h.v));
        }

        /// <summary>Струя крови из раны: n капель по конусу вокруг dir.</summary>
        public static void Spray(Vector3 p, Vector3 dir, float n, float speed, float spread = 0.5f, float size = 0.045f, float spot = 1f)
        {
            int c = Mathf.RoundToInt(n * blood);
            for (int i = 0; i < c; i++)
            {
                float s = speed * (0.35f + 0.75f * Random.value);
                Vector3 q = Random.insideUnitSphere * spread;
                float r = Random.value;
                Drop(p + q * 0.1f, (dir + q) * s + Vector3.up * 1.2f, size * (0.5f + 1.1f * r * Random.value), Random.value < 0.62f ? spot : 0f);
            }
        }

        /// <summary>Кровь прямо на стену за раной (выстрел навылет) — если стена близко.</summary>
        public static void Behind(Vector3 p, Vector3 d, float size, float max = 5f)
        {
            RaycastHit h;
            if (Physics.Raycast(p, d, out h, max, Layers.WorldMask, QueryTriggerInteraction.Ignore))
                Mark(h.point, h.normal, size * (0.7f + 0.6f * Random.value) * (1f - h.distance / max * 0.4f), Spot.Blood, h.distance / 30f, 1.15f);
        }

        // места больше нет: самый старый кусок не пропадает разом, а съёживается
        void Spare()
        {
            if (gibs.Count < pieces) return;
            for (int i = 0; i < gibs.Count; i++) if (gibs[i].end > time + 1.2f) { gibs[i].end = time + 1.2f; break; }
            while (gibs.Count > pieces * 1.2f) gibs.RemoveAt(0);
        }

        /// <summary>Кусок: мясо, мрамор или кость. Летит по дугам, отскакивает; мясо пачкает всё, чего коснётся.</summary>
        public static void Throw(Vector3 p, Vector3 v, float size, Bit kind)
        {
            Gore g = I;
            g.Spare();
            var q = new Gib
            {
                kind = kind, size = size, shape = Random.Range(0, Shapes), p0 = p, p = p, v0 = v, t0 = g.time, end = g.time + (kind == Bit.Stone || kind == Bit.Slab ? 5f + Random.value * 4f : keep * (0.92f + 0.16f * Random.value)),
                ax = Random.onUnitSphere, w = 5f + Random.value * 12f, a0 = Random.value * 6f, trail = kind == Bit.Meat ? g.time + 0.05f : float.MaxValue, turn = Random.rotation
            };
            q.hasHit = Arc(q.p0, q.v0, 3f, out q.hit);
            g.gibs.Add(q);
        }

        /// <summary>Сколько кусков помещается и сколько уже лежит — чтобы толпа не разлеталась на тысячи.</summary>
        public static int Room { get { return pieces; } }
        public static int Lying { get { return inst != null ? inst.gibs.Count : 0; } }

        /// <summary>Орган, мышца, кость или осколок скорлупы: имя формы — в Anatomy.cs.</summary>
        public static void Organ(string name, bool soft, Vector3 p, Vector3 v, float scale)
        {
            int id = Anatomy.Find(name);
            if (id < 0) { Throw(p, v, 0.22f * scale, soft ? Bit.Meat : Bit.Stone); return; }
            Gore g = I;
            g.Spare();
            Anatomy.Shape sh = Anatomy.At(id);
            var q = new Gib
            {
                kind = soft ? Bit.Meat : Bit.Stone, organ = id, soft = soft, half = sh.half, size = sh.size * scale * (0.88f + 0.24f * Random.value), seed = Random.value * 60f, p0 = p, p = p, v0 = v, t0 = g.time,
                end = g.time + keep * (0.92f + 0.16f * Random.value), ax = Random.onUnitSphere, w = 3f + Random.value * 9f, a0 = Random.value * 6f, trail = g.time + (soft ? 0.05f : 0.1f), turn = Random.rotation
            };
            q.a = q.a0;
            q.hasHit = Arc(q.p0, q.v0, 3f, out q.hit);
            g.gibs.Add(q);
        }

        // упал: валится на плоский бок и чуть оплывает, а не стоит на ребре
        void Lay(Gib q, Vector3 n)
        {
            q.lie = 0f; q.q0 = q.Q;
            Vector3 u = q.Q * Vector3.up;
            if (Vector3.Dot(u, n) < 0f) u = -u;
            q.q1 = Quaternion.FromToRotation(u, n) * q.Q;
            q.pa = q.p; q.pb = q.at0 + n * (q.size * q.half * (q.soft ? 0.74f : 0.92f));
            if (q.soft) Mark(q.at0, n, q.size * (1.7f + Random.value), Spot.Blood, 0.1f, 1f + 0.3f * Random.value);
        }

        void Settle(Gib q, float dt)
        {
            q.lie = Mathf.Min(1f, q.lie + dt * 5.5f);
            float k = q.lie * q.lie * (3f - 2f * q.lie);
            q.Q = Quaternion.Slerp(q.q0, q.q1, k);
            q.p = Vector3.Lerp(q.pa, q.pb, k);
            q.sq = q.soft ? 1f - 0.18f * k - 0.16f * Mathf.Sin(k * 3.14f) : 1f;
        }

        public static void Clear()
        {
            if (inst == null) return;
            inst.drops.Clear(); inst.marks.Clear(); inst.puffs.Clear(); inst.gibs.Clear(); inst.places.Clear(); inst.scars.Clear(); inst.scarPlaces.Clear();
        }

        // ---------------------------------------------------------------- расчёт дуг

        static bool Arc(Vector3 p, Vector3 v, float T, out ArcHit h)
        {
            const int N = 5;
            h = new ArcHit();
            Vector3 a = p;
            float t0 = 0f;
            for (int i = 1; i <= N; i++)
            {
                float t = T * Mathf.Pow(i / (float)N, 1.25f);
                Vector3 b = p + v * t + Vector3.down * (G * t * t * 0.5f), d = b - a;
                float l = Mathf.Max(1e-5f, d.magnitude);
                RaycastHit r;
                if (Physics.Raycast(a, d / l, out r, l, Layers.WorldMask, QueryTriggerInteraction.Ignore))
                {
                    float u = t0 + (t - t0) * r.distance / l;
                    h.t = u; h.p = r.point; h.n = r.normal; h.v = v + Vector3.down * (G * u);
                    return true;
                }
                a = b; t0 = t;
            }
            return false;
        }

        // оси пятна на поверхности — те же строит шейдер
        static void Axes(Vector3 n, out Vector3 x, out Vector3 y)
        {
            Vector3 u = Mathf.Abs(n.y) > 0.7f ? Vector3.right : Vector3.up;
            x = Vector3.Cross(u, n).normalized; y = Vector3.Cross(n, x);
        }

        /// <summary>Под каким углом вытянуть пятно на поверхности n, чтобы оно шло вдоль v.</summary>
        public static float Along(Vector3 n, Vector3 v)
        {
            Vector3 x, y;
            Axes(n, out x, out y);
            float a = Mathf.Atan2(Vector3.Dot(v, y), Vector3.Dot(v, x));
            return a < 0f ? a + 6.2831853f : a;
        }

        // большое пятно не должно свисать с края: ужимаем, пока под ним не окажется опора
        static float Fit(Vector3 p, Vector3 n, float s)
        {
            Vector3 x, y;
            Axes(n, out x, out y);
            for (int i = 0; i < 3; i++)
            {
                float r = s * 0.85f;
                if (On(p, n, x * r) && On(p, n, x * -r) && On(p, n, y * r) && On(p, n, y * -r)) return s;
                s *= 0.62f;
            }
            return s;
        }

        static bool On(Vector3 p, Vector3 n, Vector3 off)
        {
            RaycastHit h;
            return Physics.Raycast(p + n * 0.12f + off, -n, out h, 0.34f, Layers.WorldMask, QueryTriggerInteraction.Ignore) && Vector3.Dot(h.normal, n) > 0.8f;
        }

        void Bounce(Gib q)
        {
            ArcHit h = q.hit;
            float vn = Vector3.Dot(h.v, h.n), e = q.kind == Bit.Meat ? 0.22f : 0.36f, f = q.kind == Bit.Meat ? 0.55f : 0.72f;
            q.a0 += q.w * h.t; q.a = q.a0;
            // куски звучат редко и только крупные: частая россыпь коротких шлепков слышится как пузыри
            if (q.n < 2 && -vn > 2f && q.size > (q.kind == Bit.Meat ? 0.17f : 0.2f))
                Snd.At(q.kind == Bit.Meat ? "guts" : "shard", h.p, Mathf.Min(1f, -vn / 9f) * (q.kind == Bit.Meat ? 0.6f : 0.3f), Mathf.Max(0.7f, 1.25f - q.size * 1.2f) * Random.Range(0.92f, 1.08f), q.kind == Bit.Meat ? 0.24f : 0.3f);
            if (q.kind == Bit.Meat && q.n < 3 && -vn > 1f) Mark(h.p, h.n, q.size * (1.9f + Random.value * 1.4f), Spot.Blood, 0f, 1f + 0.4f * Random.value);
            q.at0 = h.p;
            if (q.soft) q.sq = Mathf.Max(0.6f, 1f + vn * 0.05f);
            Vector3 nv = (h.v - h.n * vn) * f - h.n * vn * e;
            q.n++;
            q.p0 = h.p + h.n * (0.03f + q.size * 0.25f); q.p = q.p0; q.t0 += h.t; q.w *= 0.5f;
            if ((h.n.y > 0.6f && nv.magnitude < 1.6f) || q.n > 6) { q.rest = true; q.hasHit = false; if (q.organ >= 0) Lay(q, h.n); return; }
            q.v0 = nv;
            q.hasHit = Arc(q.p0, q.v0, 3f, out q.hit);
            if (q.hasHit && q.hit.t < 0.02f) { q.rest = true; q.hasHit = false; if (q.organ >= 0) Lay(q, h.n); }
        }

        // ---------------------------------------------------------------- каждый кадр

        void LateUpdate()
        {
            time += Time.deltaTime;
            Shader.SetGlobalFloat(TimeId, time);
            for (int i = 0; i < batchN.Length; i++) batchN[i] = 0;
            for (int i = 0; i < organN.Length; i++) organN[i] = 0;
            float dt = Time.deltaTime;
            for (int i = gibs.Count - 1; i >= 0; i--)
            {
                Gib q = gibs[i];
                if (time > q.end) { gibs.RemoveAt(i); continue; }
                if (q.rest) { if (q.organ >= 0 && q.lie < 1f) Settle(q, dt); }
                else
                {
                    int k = 0;
                    while (q.hasHit && time >= q.t0 + q.hit.t && k++ < 3) Bounce(q);
                    if (!q.rest)
                    {
                        float u = time - q.t0;
                        q.p = q.p0 + q.v0 * u + Vector3.down * (G * u * u * 0.5f); q.a = q.a0 + q.w * u;
                        if (q.organ >= 0) { q.Q = Quaternion.AngleAxis(q.a * Mathf.Rad2Deg, q.ax) * q.turn; q.sq += (1f - q.sq) * Mathf.Min(1f, dt * 11f); }
                        if (time > q.trail && q.n < 2)
                        {
                            q.trail = time + 0.045f;
                            Drop(q.p, new Vector3(q.v0.x * 0.25f + Random.Range(-0.5f, 0.5f), (q.v0.y - G * u) * 0.25f, q.v0.z * 0.25f + Random.Range(-0.5f, 0.5f)), 0.018f + 0.02f * Random.value, Random.value < 0.45f ? 1f : 0f);
                        }
                    }
                }
                if (q.organ >= 0)
                {
                    int o = q.organ, m = organN[o];
                    if (m >= PerShape) continue;
                    float left = Mathf.Clamp01((q.end - time) / 1.2f), w = q.size * Mathf.Sqrt(left), sq = q.sq * (0.4f + 0.6f * left), xz = w * (1f + (1f - q.sq) * 0.45f);      // под конец съёживается и впитывается
                    organM[o][m] = Matrix4x4.TRS(q.p, q.Q, new Vector3(xz, w * sq, xz));
                    organK[o][m] = new Vector4(q.seed, q.soft ? 1f : 0.85f, 0f, 0f);
                    organN[o] = m + 1;
                    continue;
                }
                int b = (int)q.kind * Shapes + q.shape;
                float s = q.size * Mathf.Min(1f, (q.end - time) * 2f) * (q.kind == Bit.Bone ? 0.8f : 0.62f);
                batch[b][batchN[b]++] = Matrix4x4.TRS(q.p, Quaternion.AngleAxis(q.a * Mathf.Rad2Deg, q.ax) * q.turn, new Vector3(s, s, s));
            }
            for (int b = 0; b < batch.Length; b++)
                if (batchN[b] > 0) Copies.Show(lumps[b / Shapes][b % Shapes], lumpMats[b / Shapes], batch[b], batchN[b], null, false, 0f, false);
            for (int o = 0; o < organN.Length; o++)
            {
                if (organN[o] > 0) Copies.Show(Anatomy.At(o).mesh, organMat, organM[o], organN[o], organK[o], Gfx.RealShadows, 22f, true);
            }
            drops.Flush(); marks.Flush(); puffs.Flush(); scars.Flush();
        }

        void OnDestroy() { if (inst == this) inst = null; }
    }
}
