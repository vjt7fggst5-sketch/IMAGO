using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Битое стекло на экране: трещины и куски, которые отваливаются, летят и вращаются (считает видеокарта, шейдер IMAGO/Frac). Две части: стёкла, которые бьют сейчас
    /// (у каждого своя сетка), и давно разбитые и треснувшие — они собираются кусками города рядом с героем. Правила — GlassBreak, City. Перенос js/map/frac.js.
    /// </summary>
    public class CityFrac : MonoBehaviour
    {
        public static CityFrac I;
        public const float Gravity = 15f, Far = 60f;
        const int MaxLive = 64;
        const float Side = 16f;

        class Live
        {
            public GlassBreak b;
            public Mesh mesh;
            public Material mat;
            public GameObject go;
            public float t;
            public int[] first;                                  // с какой вершины начинается кусок
            public List<Vector4> edge, vel, spin;
            public bool dirty;
        }
        class Patch { public List<CityWindows.Pane> panes = new List<CityWindows.Pane>(); public GameObject go; public Mesh mesh; public bool built, dirty; public Vector3 mid; }

        public GlassBreak.Pattern[] Pats;
        public GlassBreak.Sets Sets;
        readonly List<Live> live = new List<Live>();
        readonly Dictionary<GlassBreak, Live> of = new Dictionary<GlassBreak, Live>();
        readonly Dictionary<int, Patch> patches = new Dictionary<int, Patch>();
        Material still;
        Shader shader;
        Texture2D k1, k2, k3, pan;
        static readonly int GrowId = Shader.PropertyToID("_Grow"), LiveId = Shader.PropertyToID("_Live"), NowId = Shader.PropertyToID("_ImagoGlassT");

        public bool Build(CityWindows win, CityGlass glass)
        {
            I = this;
            shader = Shader.Find("IMAGO/Frac");
            var ta = Resources.Load<TextAsset>("Arena/arena_frac");
            if (shader == null || ta == null) { Debug.LogError("IMAGO: нет битого стекла (шейдер IMAGO/Frac или Resources/Arena/arena_frac.bytes)"); return false; }
            Pats = GlassBreak.Parse(ta.bytes);
            Sets = GlassBreak.Make(Pats);
            k1 = HeroGlass.Grey("Arena/frac_1", 3072, 2048); k2 = CityProbes.Picture("Arena/frac_2", false); k3 = CityProbes.Picture("Arena/frac_3", false);
            pan = win.Pan;
            still = Dress("IMAGO_FracOld", 0f);
            foreach (CityWindows.Pane p in win.Panes) if (p != null && p.st == 5 && Mathf.Abs(p.c.x) < 124f && Mathf.Abs(p.c.z) < 124f) Keep(p);
            foreach (CityWindows.Pane p in glass.Panes) if (p != null && p.st > 0) Keep(p);
            return true;
        }

        Material Dress(string name, float on)
        {
            var m = new Material(shader) { name = name };
            Cracks(m);
            m.SetTexture("_Pan", pan);
            m.SetFloat(LiveId, on);
            return m;
        }

        /// <summary>Рисунок трещин — в материал (им же пользуются телевизоры).</summary>
        public void Cracks(Material m) { m.SetTexture("_K1", k1); m.SetTexture("_K2", k2); m.SetTexture("_K3", k3); }

        static int Key(Vector3 c) { return ((Mathf.FloorToInt(c.x / Side) + 64) * 128 + Mathf.FloorToInt(c.y / Side) + 32) * 128 + Mathf.FloorToInt(c.z / Side) + 64; }

        void Keep(CityWindows.Pane p)
        {
            int k = Key(p.c);
            Patch q;
            if (!patches.TryGetValue(k, out q)) patches[k] = q = new Patch { mid = new Vector3(Mathf.Floor(p.c.x / Side) + 0.5f, Mathf.Floor(p.c.y / Side) + 0.5f, Mathf.Floor(p.c.z / Side) + 0.5f) * Side };
            q.panes.Add(p);
        }

        // ---------------------------------------------------------------- вершины

        class Pack
        {
            public readonly List<Vector3> pos = new List<Vector3>(), nor = new List<Vector3>();
            public readonly List<Vector4> tan = new List<Vector4>(), q0 = new List<Vector4>(), q1 = new List<Vector4>(), q2 = new List<Vector4>(), q3 = new List<Vector4>(), q4 = new List<Vector4>(), q5 = new List<Vector4>(), q6 = new List<Vector4>(), q7 = new List<Vector4>();
            public readonly List<Color32> col = new List<Color32>();
            public readonly List<int> tri = new List<int>();
        }

        static Color32 LightAt(CityWindows.Pane p, float x, float y)
        {
            float s = Mathf.Clamp01(0.5f + x / p.w), t = Mathf.Clamp01(0.5f + y / p.h);
            if (p.clear) return Color32.Lerp(Color32.Lerp(p.li[0], p.li[3], s), Color32.Lerp(p.li[1], p.li[2], s), t);
            return Color32.Lerp(p.li[0], p.li[1], t);
        }

        // куски разлома b на стекле p; moving — записать и то, что нужно для полёта
        static void Add(Pack a, CityWindows.Pane p, GlassBreak b, bool moving, int[] first)
        {
            Vector3 N = p.n, V = Vector3.Cross(p.u, N);
            float cs = Mathf.Cos(b.rot * b.flip), sn = Mathf.Sin(b.rot * b.flip);
            Vector3 X = p.u * cs + V * sn;
            var tan = new Vector4(X.x, X.y, X.z, b.mir);
            float kind = p.clear ? p.kind + 1f : 0f;
            for (int i = 0; i < b.cells.Length; i++)
            {
                if (first != null) first[i] = -1;
                GlassBreak.Cell c = b.cells[i];
                if (c == null || (!moving && c.st == 2)) continue;
                GlassBreak.Side[] S = b.Sides(c);
                int n = c.P.Length, at = a.pos.Count;
                if (first != null) first[i] = at;
                float seed = (c.i * 7.13f + p.id * 0.37f) % 89f;
                Vector3 cen = p.c + p.u * c.c.x + p.v * c.c.y;
                Vector2 mid = Vector2.zero;
                foreach (Vector4 q in c.P) mid += new Vector2(q.z, q.w) / n;
                for (int j = 0; j <= n * 2; j++)
                {
                    bool centre = j == n * 2;
                    Vector4 q = centre ? new Vector4(c.c.x, c.c.y, mid.x, mid.y) : c.P[(j / 2 + j % 2) % n];
                    GlassBreak.Side s = S[centre ? 0 : j / 2];
                    if (s.who >= 0 && b.cells[s.who].st == 2) s.open = true;
                    Vector3 w = p.c + p.u * q.x + p.v * q.y, M = p.u * Mathf.Cos(s.a) + p.v * Mathf.Sin(s.a);
                    float qx = q.x / p.w + 0.5f, qy = q.y / p.h + 0.5f;
                    Color32 l = LightAt(p, q.x, q.y);
                    l.a = centre ? (byte)255 : (byte)0;
                    a.pos.Add(w); a.nor.Add(N); a.tan.Add(tan); a.col.Add(l);
                    a.q0.Add(new Vector4(q.z, q.w, qx, qy));
                    a.q1.Add(new Vector4(b.pat, b.R, kind, seed));
                    a.q2.Add(new Vector4(b.Front(), p.sd, p.s2, p.view));
                    a.q3.Add(p.clear ? new Vector4(p.w, p.h, qx * p.w, qy * p.h) : new Vector4(p.w, p.h, Vector3.Dot(w, p.u), Mathf.Lerp(p.y0, p.y1, qy)));
                    a.q4.Add(new Vector4(M.x, M.y, M.z, s.open ? s.h : -s.h));
                    if (!moving) continue;
                    a.q5.Add(new Vector4(0f, 0f, 0f, c.st == 2 ? -1e6f : 1e6f));
                    a.q6.Add(new Vector4(0f, 0f, 0f, c.st == 2 ? -1f : 3f));
                    a.q7.Add(new Vector4(cen.x, cen.y, cen.z, 0f));
                }
                for (int j = 0; j < n; j++) { a.tri.Add(at + j * 2); a.tri.Add(at + n * 2); a.tri.Add(at + j * 2 + 1); }
            }
        }

        GameObject Put(Pack a, string name, Material m, bool moving, out Mesh mesh)
        {
            mesh = new Mesh { name = name, indexFormat = a.pos.Count > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16 };
            if (moving) mesh.MarkDynamic();
            mesh.SetVertices(a.pos); mesh.SetNormals(a.nor); mesh.SetTangents(a.tan); mesh.SetColors(a.col);
            mesh.SetUVs(0, a.q0); mesh.SetUVs(1, a.q1); mesh.SetUVs(2, a.q2); mesh.SetUVs(3, a.q3); mesh.SetUVs(4, a.q4);
            if (moving) { mesh.SetUVs(5, a.q5); mesh.SetUVs(6, a.q6); mesh.SetUVs(7, a.q7); }
            mesh.SetTriangles(a.tri, 0);
            mesh.RecalculateBounds();
            if (moving) { Bounds q = mesh.bounds; q.Expand(60f); mesh.bounds = q; }               // куски улетают далеко за раму
            var go = new GameObject(name);
            go.transform.SetParent(transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = m; mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false; mr.lightProbeUsage = LightProbeUsage.Off; mr.reflectionProbeUsage = ReflectionProbeUsage.Off;
            return go;
        }

        // ---------------------------------------------------------------- стёкла, которые бьют

        /// <summary>Нарисовать разлом b. Если мест нет, забираем у самого дальнего, где всё уже улеглось.</summary>
        public bool Open(GlassBreak b, Vector3 eye)
        {
            if (live.Count >= MaxLive)
            {
                Live old = null;
                float far = -1f;
                foreach (Live q in live)
                {
                    if (q.b.wait.Count > 0 || Time.time - q.t < 2f) continue;
                    float d = (q.b.p.c - eye).magnitude;
                    if (d > far) { far = d; old = q; }
                }
                if (old == null) return false;
                Free(old);
            }
            var s = new Live { b = b, t = Time.time, first = new int[b.cells.Length], mat = Dress("IMAGO_Frac", 1f) };
            var a = new Pack();
            Add(a, b.p, b, true, s.first);
            if (a.pos.Count == 0) return false;
            s.go = Put(a, "Broken Pane", s.mat, true, out s.mesh);
            s.edge = a.q4; s.vel = a.q5; s.spin = a.q6;
            live.Add(s); of[b] = s;
            Grow(b);
            return true;
        }

        /// <summary>Трещины пошли дальше.</summary>
        public void Grow(GlassBreak b) { Live s; if (of.TryGetValue(b, out s)) s.mat.SetVector(GrowId, new Vector4(Time.time, b.f0, b.lim, b.spd)); }

        // за стороной куска теперь дыра: виден торец
        void Bare(Live s, GlassBreak.Cell c)
        {
            int at = s.first[c.i];
            if (at < 0) return;
            GlassBreak.Side[] S = s.b.Sides(c);
            for (int j = 0; j < S.Length; j++)
            {
                if (S[j].who < 0 || S[j].open || s.b.cells[S[j].who].st != 2) continue;
                S[j].open = true; s.dirty = true;
                for (int k = 0; k < 2; k++) { Vector4 q = s.edge[at + j * 2 + k]; q.w = S[j].h; s.edge[at + j * 2 + k] = q; }
            }
        }

        /// <summary>Кусок отвалился: скорость v, вращение w (ось · рад/с), сколько лететь.</summary>
        public void Fall(GlassBreak b, GlassBreak.Cell c, Vector3 v, Vector3 w, float T)
        {
            Live s;
            if (!of.TryGetValue(b, out s) || s.first[c.i] < 0) return;
            Vector4 A = new Vector4(v.x, v.y, v.z, Time.time), B = new Vector4(w.x, w.y, w.z, T);
            for (int j = 0, at = s.first[c.i]; j <= c.P.Length * 2; j++) { s.vel[at + j] = A; s.spin[at + j] = B; }
            s.dirty = true;
            foreach (int k in c.nb) { GlassBreak.Cell d = b.cells[k]; if (d != null && d.st < 2) Bare(s, d); }
        }

        /// <summary>Убрать куски этого стекла.</summary>
        public void Close(GlassBreak b) { Live s; if (of.TryGetValue(b, out s)) Free(s); }

        void Free(Live s) { live.Remove(s); of.Remove(s.b); Destroy(s.go); Destroy(s.mesh); Destroy(s.mat); }

        /// <summary>Стекло p теперь бьют по-настоящему: убрать его из заготовок.</summary>
        public void Again(CityWindows.Pane p) { Patch q; if (patches.TryGetValue(Key(p.c), out q)) q.dirty = true; }

        public void Clear()
        {
            while (live.Count > 0) Free(live[live.Count - 1]);
            foreach (Patch q in patches.Values) if (q.dirty || q.built) q.dirty = true;
        }

        // ---------------------------------------------------------------- давно разбитые рядом с героем

        void Compose(Patch q)
        {
            Drop(q);
            q.built = true; q.dirty = false;
            var a = new Pack();
            foreach (CityWindows.Pane p in q.panes)
            {
                if (p.f != null) continue;
                if (p.spare == null) p.spare = GlassBreak.FromSet(p, Sets);
                Add(a, p, p.spare, false, null);
            }
            if (a.pos.Count > 0) { q.go = Put(a, "Old Glass", still, false, out q.mesh); q.mesh.UploadMeshData(true); }
        }

        void Drop(Patch q) { if (q.go != null) { Destroy(q.go); Destroy(q.mesh); } q.go = null; q.mesh = null; q.built = false; }

        void LateUpdate()
        {
            Shader.SetGlobalFloat(NowId, Time.time);
            foreach (Live s in live)
            {
                if (!s.dirty) continue;
                s.dirty = false;
                s.mesh.SetUVs(4, s.edge); s.mesh.SetUVs(5, s.vel); s.mesh.SetUVs(6, s.spin);
            }
            Camera cam = Camera.main;
            if (cam == null || Sets == null) return;
            Vector3 eye = cam.transform.position;
            int made = 0;
            foreach (Patch q in patches.Values)                                                    // по одному куску города за кадр: никакого рывка
            {
                float d = Mathf.Max(0f, (q.mid - eye).magnitude - Side * 0.87f);
                if (q.built && d > Far + 24f) Drop(q);
                else if (d < Far && (!q.built || q.dirty) && made < (Time.time < 4f ? 4 : 1)) { Compose(q); made++; }
            }
        }

        void OnDestroy() { if (I == this) I = null; }
    }
}
