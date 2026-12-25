using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>Что осталось от части тела: от какого и до какого места она есть, насколько потрескалась и где.</summary>
    public struct LimbSpan
    {
        public float lo, hi, crack, at;
        public static LimbSpan Whole { get { return new LimbSpan { lo = -LimbData.None, hi = LimbData.None }; } }
        public static LimbSpan Nothing { get { return new LimbSpan { lo = LimbData.None, hi = -LimbData.None }; } }
        public bool Empty { get { return lo >= hi; } }
        public static LimbSpan[] All(LimbSpan v) { var a = new LimbSpan[LimbData.Count]; for (int i = 0; i < a.Length; i++) a[i] = v; return a; }
    }

    /// <summary>
    /// Вид раненого врага или отлетевшего куска. Кожа — та же модель, но другим шейдером (IMAGO/AgnecCut): за границами частей он ничего не рисует.
    /// На сам срез встаёт мясо с кольцом битого мрамора (IMAGO/Stump). Целые враги рисуются по-старому: дыры в сплошном шейдере дорого стоят видеочипам Apple.
    /// То же — js/game/limb-view.js.
    /// </summary>
    public class LimbLook
    {
        static Shader cutShader, stumpShader;
        static readonly int[] A = Ids("_La"), B = Ids("_Lb"), C = Ids("_Lc");
        static int[] Ids(string n) { var a = new int[LimbData.Count]; for (int i = 0; i < a.Length; i++) a[i] = Shader.PropertyToID(n + i); return a; }

        readonly LimbData.Kind K;
        readonly Transform[] bones;
        readonly float scale;
        readonly List<Material> mats;
        readonly Stump[] hi = new Stump[LimbData.Count], lo = new Stump[LimbData.Count];
        /// <summary>Вспышка от попадания и сколько неба видно — срез подсвечивается вместе с телом.</summary>
        public float flash, sky = 1f;

        public LimbLook(LimbData.Kind kind, Transform[] bones, float scale, List<Material> mats) { K = kind; this.bones = bones; this.scale = scale; this.mats = mats; }

        /// <summary>Такой же материал, но с границами частей.</summary>
        public static Material Cut(Material src)
        {
            if (cutShader == null) cutShader = Shader.Find("IMAGO/AgnecCut");
            if (cutShader == null) { Debug.LogError("IMAGO: не найден шейдер IMAGO/AgnecCut"); return new Material(src); }
            var m = new Material(cutShader) { name = src.name + "_Cut" };
            m.CopyPropertiesFromMaterial(src);
            return m;
        }

        static float Seed(int id, float at) { return (at * 37.7f + id * 5.1f) % 61f; }
        static float Rim(int id, float r) { return id == LimbData.Spine ? r * 0.17f : r * 0.34f; }

        /// <summary>Границы частей изменились (или трещины подросли).</summary>
        public void Set(LimbSpan[] lim)
        {
            for (int id = 0; id < LimbData.Count; id++)
            {
                LimbSpan q = lim[id];
                LimbData.Limb l = K.limbs[id];
                Vector4 b = Vector4.zero, c = new Vector4(0.1f, 1f, 0f, 0f);
                if (l != null)
                {
                    c.x = l.F(14, 3);
                    bool full = !q.Empty;
                    if (full && q.hi < LimbData.Far) { b.x = Rim(id, Radius(l, q.hi)); b.z = Seed(id, q.hi); End(ref hi[id], l, q.hi, 1f, b.x); } else Drop(ref hi[id]);
                    if (full && q.lo > -1f) { b.y = Rim(id, Radius(l, q.lo)); b.w = Seed(id, q.lo); End(ref lo[id], l, q.lo, -1f, b.y); } else Drop(ref lo[id]);
                }
                var a = new Vector4(q.lo, q.hi, q.crack, q.at);
                for (int i = 0; i < mats.Count; i++) { mats[i].SetVector(A[id], a); mats[i].SetVector(B[id], b); mats[i].SetVector(C[id], c); }
            }
        }

        static float Row(LimbData.Limb l, float s) { return Mathf.Clamp((s - l.s0) / l.Step, 0f, 31f); }
        static float Radius(LimbData.Limb l, float s) { return l.F(Mathf.Min(31, Mathf.RoundToInt(Row(l, s))), 3); }

        void End(ref Stump st, LimbData.Limb l, float s, float side, float amp)
        {
            string shape = LimbData.Shape(l, s, side);
            if (st != null && (st.shape != shape || Mathf.Abs(st.at - s) > 1e-4f)) Drop(ref st);
            if (st != null) return;
            st = Stump.Take(shape);
            if (st != null) st.Put(K, l, s, side, bones, scale, amp, Seed(l.id, s));
        }
        static void Drop(ref Stump st) { if (st != null) { st.Free(); st = null; } }

        /// <summary>Срезы едут за костями. Звать после того, как кости встали на место.</summary>
        public void Follow() { for (int i = 0; i < hi.Length; i++) { if (hi[i] != null) hi[i].Follow(flash, sky); if (lo[i] != null) lo[i].Follow(flash, sky); } }

        public void Free() { for (int i = 0; i < hi.Length; i++) { Drop(ref hi[i]); Drop(ref lo[i]); } }

        /// <summary>На каких костях держится срез части l на месте s — этим костям нужны настоящие места.</summary>
        public static void Holds(LimbData.Limb l, float s, List<int> to)
        {
            int r = Mathf.RoundToInt(Row(l, s));
            for (int d = 0; d < 10; d++)
                for (int g = 0; g < 2; g++)
                {
                    int i = g == 0 ? r - d : r + d;
                    if (i < 0 || i > 31 || to.Count >= 4) continue;
                    int a = Mathf.RoundToInt(l.F(i, 7)), b = Mathf.RoundToInt(l.F(i, 11));
                    float w = l.F(i, 15);
                    if (w < 0.996f && !to.Contains(a)) to.Add(a);
                    if (w > 0.004f && to.Count < 4 && !to.Contains(b)) to.Add(b);
                }
        }

        // ---------------------------------------------------------------- срез

        class Stump
        {
            static readonly Dictionary<string, Stack<Stump>> pool = new Dictionary<string, Stack<Stump>>();
            static readonly int AtId = Shader.PropertyToID("_At"), SdId = Shader.PropertyToID("_Sd"), IdId = Shader.PropertyToID("_Id");
            static readonly int[] Bx = { Shader.PropertyToID("_B0x"), Shader.PropertyToID("_B1x"), Shader.PropertyToID("_B2x"), Shader.PropertyToID("_B3x") };
            static readonly int[] By = { Shader.PropertyToID("_B0y"), Shader.PropertyToID("_B1y"), Shader.PropertyToID("_B2y"), Shader.PropertyToID("_B3y") };
            static readonly int[] Bz = { Shader.PropertyToID("_B0z"), Shader.PropertyToID("_B1z"), Shader.PropertyToID("_B2z"), Shader.PropertyToID("_B3z") };

            public string shape;
            public float at;
            GameObject go;
            Material mat;
            MeshRenderer mr;
            readonly Transform[] on = new Transform[4];
            readonly Vector3[] rest = new Vector3[4];
            Vector3 mid;
            Vector4 sd;
            int n;

            public static Stump Take(string shape)
            {
                Stack<Stump> s;
                if (pool.TryGetValue(shape, out s))
                    while (s.Count > 0) { Stump q = s.Pop(); if (q.go != null) { q.go.SetActive(true); return q; } }      // сцену могли перезапустить
                Mesh mesh = LimbData.StumpMesh(shape);
                if (stumpShader == null) stumpShader = Shader.Find("IMAGO/Stump");
                if (mesh == null || stumpShader == null) { Debug.LogError("IMAGO: нет среза «" + shape + "»"); return null; }
                var r = new Stump { shape = shape, go = new GameObject("Stump " + shape) };
                r.go.transform.SetParent(Limbs.Root, false);
                r.go.AddComponent<MeshFilter>().sharedMesh = mesh;
                r.mat = new Material(stumpShader) { name = "IMAGO_Stump" };
                r.mat.SetTexture("_Tab", LimbData.Table);
                r.mr = r.go.AddComponent<MeshRenderer>();
                r.mr.sharedMaterial = r.mat; r.mr.shadowCastingMode = ShadowCastingMode.On;
                return r;
            }

            public void Put(LimbData.Kind K, LimbData.Limb l, float s, float side, Transform[] bones, float scale, float amp, float seed)
            {
                at = s;
                float row = Row(l, s);
                var b = new List<int>(4);
                Holds(l, s, b);
                n = b.Count;
                var id = new Vector4(-9f, -9f, -9f, -9f);
                for (int i = 0; i < n; i++) { on[i] = bones[b[i]]; rest[i] = K.rest[b[i]]; id[i] = b[i]; }
                mid = l.V(Mathf.RoundToInt(row), 0);
                sd = new Vector4(seed, l.Step, 0f, 1f);
                mat.SetVector(AtId, new Vector4(l.row, row, side, amp));
                mat.SetVector(IdId, id);
                mr.localBounds = new Bounds(Vector3.zero, Vector3.one * (1.5f * scale));      // место считает шейдер по костям; предмет стоит рядом только ради отсечения
                Follow(0f, 1f);
            }

            public void Follow(float flash, float sky)
            {
                for (int i = 0; i < n; i++)
                {
                    if (on[i] == null) return;                      // тело уже убрано
                    Matrix4x4 m = on[i].localToWorldMatrix * Matrix4x4.Translate(-rest[i]);
                    mat.SetVector(Bx[i], m.GetRow(0)); mat.SetVector(By[i], m.GetRow(1)); mat.SetVector(Bz[i], m.GetRow(2));
                    if (i == 0) go.transform.position = m.MultiplyPoint3x4(mid);
                }
                sd.z = flash; sd.w = sky;
                mat.SetVector(SdId, sd);
            }

            public void Free()
            {
                for (int i = 0; i < 4; i++) on[i] = null;
                if (go == null) return;
                go.SetActive(false);
                Stack<Stump> s;
                if (!pool.TryGetValue(shape, out s)) pool[shape] = s = new Stack<Stump>();
                s.Push(this);
            }
        }

        // ---------------------------------------------------------------- кусок модели: только грани нужных частей

        /// <summary>Сетка из граней, у которых хоть один угол на частях из набора mask. used — кости, на которых они держатся.</summary>
        public class Piece { public Mesh mesh; public int[] used; }
        static readonly Dictionary<Mesh, Dictionary<int, Piece>> cache = new Dictionary<Mesh, Dictionary<int, Piece>>();

        public static Piece Slice(Mesh full, short[] cut, int mask)
        {
            Dictionary<int, Piece> d;
            if (!cache.TryGetValue(full, out d)) cache[full] = d = new Dictionary<int, Piece>();
            Piece p;
            if (d.TryGetValue(mask, out p)) return p;
            d[mask] = p = new Piece();
            int n = full.vertexCount;
            var keep = new List<int>();
            if (cut != null && cut.Length == n * 4)
                for (int i = 0; i + 2 < n; i += 3)
                    if (((1 << cut[i * 4 + 3] | 1 << cut[i * 4 + 7] | 1 << cut[i * 4 + 11]) & mask) != 0) { keep.Add(i); keep.Add(i + 1); keep.Add(i + 2); }
            int m = keep.Count;
            if (m == 0) { p.used = new int[0]; return p; }
            Vector3[] v = full.vertices, nr = full.normals;
            Vector2[] uv = full.uv, uv2 = full.uv2;
            Color32[] col = full.colors32;
            BoneWeight[] bw = full.boneWeights;
            bool skin = bw != null && bw.Length == n;
            var V = new Vector3[m]; var N = new Vector3[m]; var U = new Vector2[m]; var S = new Vector2[m]; var C = new Color32[m]; var W = new BoneWeight[skin ? m : 0]; var T = new int[m];
            var R = new List<Vector3>(m); var L = new List<Vector4>(m);
            var bones = new List<int>();
            for (int k = 0; k < m; k++)
            {
                int i = keep[k];
                V[k] = v[i]; N[k] = nr[i]; U[k] = uv[i]; S[k] = uv2[i]; C[k] = col[i]; T[k] = k;
                R.Add(v[i]); L.Add(new Vector4(cut[i * 4] / 32767f * 8f, cut[i * 4 + 1] / 32767f, cut[i * 4 + 2] / 32767f, cut[i * 4 + 3]));
                if (!skin) continue;
                BoneWeight w = W[k] = bw[i];
                Use(bones, w.boneIndex0, w.weight0); Use(bones, w.boneIndex1, w.weight1); Use(bones, w.boneIndex2, w.weight2); Use(bones, w.boneIndex3, w.weight3);
            }
            var mesh = new Mesh { name = full.name + "_" + mask };
            mesh.indexFormat = m > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16;
            mesh.vertices = V; mesh.normals = N; mesh.uv = U; mesh.uv2 = S; mesh.SetUVs(2, R); mesh.SetUVs(3, L); mesh.colors32 = C;
            if (skin) { mesh.boneWeights = W; mesh.bindposes = full.bindposes; }
            mesh.triangles = T;
            mesh.RecalculateBounds();
            p.mesh = mesh; p.used = bones.ToArray();
            return p;
        }
        // ---- прогрев: сетки кусков готовятся по одной за кадр, пока на экране меню, — чтобы первая смерть не дёрнула кадр
        struct Job { public Mesh mesh; public short[] cut; public int mask; }
        static readonly Queue<Job> jobs = new Queue<Job>();
        static readonly int[] Masks = { 1, 2, 4, 8, 16, 32, 64, 4 | 8 | 64, 1 | 2 | 16 | 32 | 64, 127 };      // рука, нога, крыло, голова; низ, верх и всё тело

        /// <summary>Поставить модель в очередь.</summary>
        public static void Queue(GameObject model, string kind)
        {
            LimbData.Kind K = LimbData.Get(kind);
            if (K == null || model == null) return;
            foreach (SkinnedMeshRenderer r in model.GetComponentsInChildren<SkinnedMeshRenderer>(true))
            {
                short[] cut;
                if (!K.cut.TryGetValue(r.name, out cut)) continue;
                for (int i = 0; i < Masks.Length; i++)
                {
                    int m = Masks[i], real = 0;                    // у бескрылых в наборе нет крыльев — ключ должен быть тот же, что в бою
                    for (int id = 0; id < LimbData.Count; id++) if ((m >> id & 1) != 0 && K.Has(id)) real |= 1 << id;
                    if (real != 0) jobs.Enqueue(new Job { mesh = r.sharedMesh, cut = cut, mask = real });
                }
            }
        }
        /// <summary>Приготовить одну сетку. false — очередь пуста.</summary>
        public static bool Cook()
        {
            if (jobs.Count == 0) return false;
            Job j = jobs.Dequeue();
            if (j.mesh != null) Slice(j.mesh, j.cut, j.mask);
            return true;
        }

        static void Use(List<int> l, int b, float w) { if (w > 0.002f && !l.Contains(b)) l.Add(b); }
    }
}
