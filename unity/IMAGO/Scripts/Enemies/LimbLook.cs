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
    /// Вид раненого врага. Кожа — та же модель, но другим шейдером (IMAGO/AgnecCut): за границами частей он ничего не рисует.
    /// На сам срез встаёт мясо с кольцом битого мрамора (IMAGO/Stump, рисует LimbRows пачками). Целые враги рисуются по-старому: дыры в сплошном шейдере дорого стоят видеочипам Apple.
    /// То же — js/game/limb-view.js.
    /// </summary>
    public class LimbLook
    {
        static Shader cutShader;
        static readonly int[] A = Ids("_La"), B = Ids("_Lb"), C = Ids("_Lc");
        static int[] Ids(string n) { var a = new int[LimbData.Count]; for (int i = 0; i < a.Length; i++) a[i] = Shader.PropertyToID(n + i); return a; }

        readonly LimbData.Kind K;
        readonly Transform[] bones;
        readonly float scale;
        readonly List<Material> mats;
        readonly List<Cap> caps = new List<Cap>();
        readonly List<int> need = new List<int>();
        int row = -1;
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

        // общий материал кусков: у каждого вида кожи один на все тела
        struct Tone { public Texture tex; public Color col; public float w; public Material mat; }
        static readonly List<Tone> tones = new List<Tone>();
        static readonly int MainId = Shader.PropertyToID("_MainTex"), ColId = Shader.PropertyToID("_Color"), WideId = Shader.PropertyToID("_CrackWidth");
        public static Material Shared(Material src)
        {
            if (src == null) return null;
            Texture t = src.GetTexture(MainId);
            Color c = src.GetColor(ColId);
            float w = src.GetFloat(WideId);
            for (int i = 0; i < tones.Count; i++) if (tones[i].mat != null && tones[i].tex == t && Mathf.Abs(tones[i].w - w) < 1e-4f && Mathf.Abs(tones[i].col.r - c.r) + Mathf.Abs(tones[i].col.g - c.g) + Mathf.Abs(tones[i].col.b - c.b) < 0.02f) return tones[i].mat;
            Material m = Cut(src);
            m.name = "IMAGO_Piece" + tones.Count;
            m.SetVector("_Fx", Vector4.zero); m.SetFloat("_Born", 0f); m.SetFloat("_Hurt", 0.4f); m.SetVector("_Open", new Vector4(0.35f, 0.35f, 0.35f, 0.35f));
            tones.Add(new Tone { tex = t, col = c, w = w, mat = m });
            return m;
        }

        static float Seed(int id, float at) { return (at * 37.7f + id * 5.1f) % 61f; }
        static float Rim(int id, float r) { return id == LimbData.Spine ? r * 0.17f : r * 0.34f; }
        static float Row(LimbData.Limb l, float s) { return Mathf.Clamp((s - l.s0) / l.Step, 0f, 31f); }
        static float Radius(LimbData.Limb l, float s) { return l.F(Mathf.Min(31, Mathf.RoundToInt(Row(l, s))), 3); }

        /// <summary>Срез: какой формы, где по таблице, на какой кости держится.</summary>
        public struct Cap { public Mesh mesh; public Vector4 at, sd; public int bone; public Vector3 mid; public float r; }

        /// <summary>Границы части id для шейдера; срезы дописываются в caps, а кости, на которых они держатся, — в need.</summary>
        public static void Bounds(LimbData.Kind K, int id, LimbSpan q, float scale, out Vector4 a, out Vector4 b, out Vector4 c, List<Cap> caps, List<int> need)
        {
            LimbData.Limb l = K.limbs[id];
            a = new Vector4(q.lo, q.hi, q.crack, q.at); b = Vector4.zero; c = new Vector4(0.1f, 1f, 0f, 0f);
            if (l == null) return;
            c.x = l.F(14, 3);
            if (q.Empty) return;
            if (q.hi < LimbData.Far) { b.x = Rim(id, Radius(l, q.hi)); b.z = Seed(id, q.hi); End(l, q.hi, 1f, b.x, scale, caps, need); }
            if (q.lo > -1f) { b.y = Rim(id, Radius(l, q.lo)); b.w = Seed(id, q.lo); End(l, q.lo, -1f, b.y, scale, caps, need); }
        }
        static void End(LimbData.Limb l, float s, float side, float amp, float scale, List<Cap> caps, List<int> need)
        {
            string shape = LimbData.Shape(l, s, side);
            Mesh mesh = LimbData.StumpMesh(shape);
            if (mesh == null) { Debug.LogError("IMAGO: нет среза «" + shape + "»"); return; }
            float row = Row(l, s);
            int r = Mathf.RoundToInt(row);
            Holds(l, s, need);
            caps.Add(new Cap { mesh = mesh, at = new Vector4(l.row, row, side, amp), sd = new Vector4(Seed(l.id, s), l.Step, 0f, 1f), bone = Mathf.RoundToInt(l.F(r, 7)), mid = l.V(r, 0), r = 0.75f * scale });
        }

        /// <summary>Границы частей изменились (или трещины подросли).</summary>
        public void Set(LimbSpan[] lim)
        {
            caps.Clear(); need.Clear();
            for (int id = 0; id < LimbData.Count; id++)
            {
                Vector4 a, b, c;
                Bounds(K, id, lim[id], scale, out a, out b, out c, caps, need);
                for (int i = 0; i < mats.Count; i++) { mats[i].SetVector(A[id], a); mats[i].SetVector(B[id], b); mats[i].SetVector(C[id], c); }
            }
            if (caps.Count > 0 && row < 0) row = LimbRows.Take(bones.Length);
        }

        /// <summary>Срезы едут за костями. Звать каждый кадр после того, как кости встали на место.</summary>
        public void Follow()
        {
            if (row < 0 || caps.Count == 0) return;
            for (int i = 0; i < need.Count; i++)
            {
                int b = need[i];
                if (bones[b] == null) return;                          // тело уже убрано
                Matrix4x4 m = bones[b].localToWorldMatrix * Matrix4x4.Translate(-K.rest[b]);
                LimbRows.Bone(row, b, m.GetRow(0), m.GetRow(1), m.GetRow(2));
            }
            for (int i = 0; i < caps.Count; i++)
            {
                Cap q = caps[i];
                Vector3 p = bones[q.bone].TransformPoint(q.mid - K.rest[q.bone]);
                if (!Copies.Seen(p, q.r, 24f)) continue;
                q.sd.z = flash; q.sd.w = sky;
                LimbRows.Stump(q.mesh, q.at, q.sd, row, p, q.r, true);
            }
        }

        public void Free() { LimbRows.Free(ref row); caps.Clear(); need.Clear(); }

        /// <summary>На каких костях держится срез части l на месте s: этим костям нужны настоящие места.</summary>
        public static void Holds(LimbData.Limb l, float s, List<int> to)
        {
            int r = Mathf.RoundToInt(Row(l, s));
            for (int i = Mathf.Max(0, r - 9); i <= Mathf.Min(31, r + 9); i++)
            {
                int a = Mathf.RoundToInt(l.F(i, 7)), b = Mathf.RoundToInt(l.F(i, 11));
                float w = l.F(i, 15);
                if (w < 0.996f && !to.Contains(a)) to.Add(a);
                if (w > 0.004f && !to.Contains(b)) to.Add(b);
            }
        }

        // ---------------------------------------------------------------- кусок модели: только грани нужных частей

        /// <summary>Сетка из граней, у которых хоть один угол на частях из набора mask. used — кости, на которых они держатся.</summary>
        public class Piece { public Mesh mesh; public int[] used; }
        static readonly Dictionary<Mesh, Dictionary<int, Piece>> cache = new Dictionary<Mesh, Dictionary<int, Piece>>();

        /// <summary>bone и at — для жёстких вещей (ветки мага): на какой кости висят и как стоят относительно модели в покое.</summary>
        public static Piece Slice(Mesh full, short[] cut, int mask, int bone = -1, Matrix4x4 at = default(Matrix4x4))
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
            bool stiff = bone >= 0;
            var V = new Vector3[m]; var N = new Vector3[m]; var U = new Vector2[m]; var S = new Vector2[m]; var C = new Color32[m]; var T = new int[m];
            var R = new List<Vector3>(m); var L = new List<Vector4>(m); var I = new List<Vector4>(m); var W = new List<Vector4>(m);
            var bones = new List<int>();
            for (int k = 0; k < m; k++)
            {
                int i = keep[k];
                V[k] = stiff ? at.MultiplyPoint3x4(v[i]) : v[i]; N[k] = stiff ? at.MultiplyVector(nr[i]).normalized : nr[i]; U[k] = uv[i]; S[k] = uv2[i]; C[k] = col[i]; T[k] = k;
                R.Add(V[k]); L.Add(new Vector4(cut[i * 4] / 32767f * 8f, cut[i * 4 + 1] / 32767f, cut[i * 4 + 2] / 32767f, cut[i * 4 + 3]));
                if (stiff || !skin) { int b = stiff ? bone : 0; I.Add(new Vector4(b, 0f, 0f, 0f)); W.Add(new Vector4(1f, 0f, 0f, 0f)); Use(bones, b, 1f); continue; }
                BoneWeight w = bw[i];
                I.Add(new Vector4(w.boneIndex0, w.boneIndex1, w.boneIndex2, w.boneIndex3)); W.Add(new Vector4(w.weight0, w.weight1, w.weight2, w.weight3));      // кости ставит шейдер (LimbRows)
                Use(bones, w.boneIndex0, w.weight0); Use(bones, w.boneIndex1, w.weight1); Use(bones, w.boneIndex2, w.weight2); Use(bones, w.boneIndex3, w.weight3);
            }
            var mesh = new Mesh { name = full.name + "_" + mask };
            mesh.indexFormat = m > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16;
            mesh.vertices = V; mesh.normals = N; mesh.uv = U; mesh.uv2 = S; mesh.SetUVs(2, R); mesh.SetUVs(3, L); mesh.SetUVs(4, I); mesh.SetUVs(5, W); mesh.colors32 = C;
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
