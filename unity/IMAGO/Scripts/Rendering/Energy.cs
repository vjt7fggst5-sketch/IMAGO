using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Энергия: все светящиеся эффекты боя одним способом (как js/fx/energy.js в приложении — меняешь там, меняй и тут).
    /// Каждый кадр эффекты рисуют себя в общий буфер ленточками, гранями и пятнами, а шейдер IMAGO/Energy придаёт им вид.
    /// Рядом второй буфер — искажения воздуха: волны от взрывов, жар, линзы (шейдер IMAGO/Bend).
    /// Energy.Play — эффект на время; Energy.Attach — постоянный, живёт вместе с хозяином.
    /// </summary>
    [DefaultExecutionOrder(200)]
    public class Energy : MonoBehaviour
    {
        class Item { public float t, dur; public Action<EnergyBatch, float> draw; public Component owner; public bool attached; }

        static Energy inst;
        readonly List<Item> items = new List<Item>();
        EnergyBatch batch;
        Mesh mesh, warp;
        MeshRenderer mr, wr;
        static readonly Bounds Everywhere = new Bounds(Vector3.zero, Vector3.one * 4000f);
        static readonly int TimeId = Shader.PropertyToID("_ImagoEnergyT");
        const MeshUpdateFlags Quiet = MeshUpdateFlags.DontRecalculateBounds | MeshUpdateFlags.DontValidateIndices | MeshUpdateFlags.DontNotifyMeshUsers;

        static Energy I
        {
            get
            {
                if (inst == null)
                {
                    var go = new GameObject("IMAGO_Energy");
                    inst = go.AddComponent<Energy>();
                }
                return inst;
            }
        }

        /// <summary>Нарисовать эффект один раз: draw(буфер, время с начала), dur секунд. delay — начать позже.</summary>
        public static void Play(float dur, Action<EnergyBatch, float> draw, float delay = 0f)
        {
            I.items.Add(new Item { t = -delay, dur = dur, draw = draw });
        }

        /// <summary>Рисовать каждый кадр, пока жив хозяин. Время — с момента привязки.</summary>
        public static void Attach(Component owner, Action<EnergyBatch, float> draw)
        {
            I.items.Add(new Item { dur = float.MaxValue, draw = draw, owner = owner, attached = true });
        }

        void Awake()
        {
            batch = new EnergyBatch();
            Shader.SetGlobalTexture("_ImagoNoise", EnergyNoise.Get());
            mesh = Buffer("IMAGO_Energy", EnergyBatch.Max);
            mr = Layer(gameObject, mesh, "IMAGO/Energy");
            warp = Screenful();
            var go = new GameObject("IMAGO_Bend");
            go.transform.SetParent(transform, false);
            wr = Layer(go, warp, "IMAGO/Bend");
        }

        static Mesh Buffer(string name, int max)
        {
            var m = new Mesh { name = name };
            m.MarkDynamic();
            m.SetVertexBufferParams(max,
                new VertexAttributeDescriptor(VertexAttribute.Position, VertexAttributeFormat.Float32, 3),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.Float32, 2),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord1, VertexAttributeFormat.Float32, 4),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord2, VertexAttributeFormat.Float32, 3),
                new VertexAttributeDescriptor(VertexAttribute.TexCoord3, VertexAttributeFormat.Float32, 4));
            var idx = new uint[max];
            for (int i = 0; i < idx.Length; i++) idx[i] = (uint)i;
            m.SetIndexBufferParams(idx.Length, IndexFormat.UInt32);
            m.SetIndexBufferData(idx, 0, 0, idx.Length);
            m.subMeshCount = 1;
            m.bounds = Everywhere;
            return m;
        }

        /// <summary>Квадрат на весь экран: шейдер IMAGO/Bend сам растягивает его и складывает на нём все искажения.</summary>
        static Mesh Screenful()
        {
            var m = new Mesh { name = "IMAGO_Bend" };
            m.vertices = new[] { new Vector3(-0.5f, -0.5f, 0f), new Vector3(0.5f, -0.5f, 0f), new Vector3(0.5f, 0.5f, 0f), new Vector3(-0.5f, 0.5f, 0f) };
            m.triangles = new[] { 0, 2, 1, 0, 3, 2 };
            m.bounds = Everywhere;
            return m;
        }

        const int Bends = 32;
        readonly Vector4[] bendA = new Vector4[Bends], bendB = new Vector4[Bends];
        readonly float[] bendW = new float[Bends];
        static readonly int BendAId = Shader.PropertyToID("_ImagoBendA"), BendBId = Shader.PropertyToID("_ImagoBendB"), BendNId = Shader.PropertyToID("_ImagoBendN");

        /// <summary>Искажения воздуха — на экран: место, размер, глубина. Больше 32 сразу — остаются самые заметные.</summary>
        void SendBends(Camera cam, Transform ct)
        {
            int n = 0;
            float ty = Mathf.Tan(cam.fieldOfView * 0.5f * Mathf.Deg2Rad), tx = ty * cam.aspect;
            for (int i = 0; i < batch.BendCount; i++)
            {
                EnergyBatch.Spot q = batch.Bends[i];
                Vector3 v = ct.InverseTransformPoint(q.p);
                if (v.z < 0.05f) continue;
                float sx = q.h / (v.z * tx) * 0.5f, sy = q.h / (v.z * ty) * 0.5f, x = v.x / (v.z * tx) * 0.5f + 0.5f, y = v.y / (v.z * ty) * 0.5f + 0.5f, w = q.prm.w * (1f - q.prm.y) * sx;
                if (x + sx < 0f || x - sx > 1f || y + sy < 0f || y - sy > 1f) continue;
                int at = n;
                if (n < Bends) n++;
                else
                {
                    at = 0;
                    for (int k = 1; k < Bends; k++) if (bendW[k] < bendW[at]) at = k;
                    if (bendW[at] >= w) continue;
                }
                bendA[at] = new Vector4(x, y, sx, v.z); bendB[at] = q.prm; bendW[at] = w;
            }
            wr.enabled = n > 0 && wr.sharedMaterial != null;
            if (n == 0) return;
            Shader.SetGlobalVectorArray(BendAId, bendA); Shader.SetGlobalVectorArray(BendBId, bendB);
            Shader.SetGlobalVector(BendNId, new Vector4(n, cam.aspect, 0f, 0f));
        }

        static MeshRenderer Layer(GameObject go, Mesh m, string shader)
        {
            go.AddComponent<MeshFilter>().sharedMesh = m;
            var r = go.AddComponent<MeshRenderer>();
            Shader sh = Shader.Find(shader);
            if (sh == null) Debug.LogError("IMAGO: не найден шейдер " + shader);
            else r.sharedMaterial = new Material(sh) { name = shader };
            r.shadowCastingMode = ShadowCastingMode.Off;
            r.receiveShadows = false;
            return r;
        }

        static void Send(Mesh m, MeshRenderer r, EnergyBatch.V[] data, int n)
        {
            r.enabled = n > 0 && r.sharedMaterial != null;
            if (n == 0) return;
            m.SetVertexBufferData(data, 0, 0, n, 0, Quiet);
            m.SetSubMesh(0, new SubMeshDescriptor(0, n) { firstVertex = 0, vertexCount = n, bounds = Everywhere }, Quiet);
            m.bounds = Everywhere;                    // эффекты бывают где угодно — не отсекать
        }

        void LateUpdate()
        {
            Camera cam = Camera.main;
            if (cam == null || mr.sharedMaterial == null) return;
            float dt = Time.deltaTime;
            Transform ct = cam.transform;
            batch.Begin(ct.position, ct.right, ct.up);
            batch.bends = Gfx.Warp;
            for (int i = items.Count - 1; i >= 0; i--)
            {
                Item it = items[i];
                it.t += dt;
                if (it.attached ? it.owner == null : it.t > it.dur) { items.RemoveAt(i); continue; }
                if (it.t < 0f) continue;
                try { it.draw(batch, it.t); }
                catch (MissingReferenceException) { items.RemoveAt(i); }      // хозяин эффекта исчез посреди кадра
            }
            Live.Set(batch, ct);
            Send(mesh, mr, batch.Data, batch.Count);
            SendBends(cam, ct);
            Shader.SetGlobalFloat(TimeId, Mathf.Repeat(Time.time, 600f));
        }

        void OnDestroy() { Live.Clear(); if (inst == this) inst = null; if (mesh != null) Destroy(mesh); if (warp != null) Destroy(warp); }
    }

    /// <summary>Пара цветов: горячая середина и край.</summary>
    public struct EnergyPal
    {
        public Vector3 a, b;
        public EnergyPal(float r, float g, float bl, float r2, float g2, float b2) { a = new Vector3(r, g, bl); b = new Vector3(r2, g2, b2); }
        public static EnergyPal From(Color c) { return new EnergyPal(Mathf.Lerp(c.r, 1f, 0.75f), Mathf.Lerp(c.g, 1f, 0.75f), Mathf.Lerp(c.b, 1f, 0.75f), c.r, c.g, c.b); }
        public static readonly EnergyPal
            Storm = new EnergyPal(1f, 0.97f, 0.86f, 1f, 0.62f, 0.16f), Blood = new EnergyPal(1f, 0.74f, 0.54f, 0.95f, 0.08f, 0.035f),
            Psy = new EnergyPal(1f, 0.64f, 0.76f, 0.80f, 0.035f, 0.24f), Ice = new EnergyPal(0.88f, 0.97f, 1f, 0.16f, 0.52f, 1f),
            Life = new EnergyPal(0.93f, 1f, 0.82f, 0.22f, 0.85f, 0.34f), Ember = new EnergyPal(1f, 0.90f, 0.62f, 1f, 0.36f, 0.08f),
            Hell = new EnergyPal(1f, 0.76f, 0.46f, 1f, 0.15f, 0.03f), Dust = new EnergyPal(0.80f, 0.74f, 0.68f, 0.42f, 0.37f, 0.33f), Soot = new EnergyPal(0.36f, 0.31f, 0.29f, 0.13f, 0.115f, 0.115f);
    }

    /// <summary>Буфер кадра: ленты, пятна, грани, искры и искажения воздуха.</summary>
    public class EnergyBatch
    {
        public const int Max = 120000, MaxBend = 128;
        public const float Bolt = 0f, Glow = 1f, Flash = 2f, Smoke = 3f, Ring = 4f, Crack = 5f, Rune = 6f, Crystal = 7f, Plus = 8f, SparkK = 9f, Shell = 10f, FireK = 11f, Beam = 12f, Void = 13f, StreakK = 14f, Plasma = 15f, Swirl = 16f;
        // виды искажения воздуха
        public const float Wave = 0f, Heat = 1f, Lens = 2f, Twist = 3f;

        public struct V { public Vector3 p; public Vector2 uv; public Vector4 prm; public Vector3 a; public Vector4 b; }

        /// <summary>Искажение воздуха: место, половина размера, (вид, жизнь, зерно, сила).</summary>
        public struct Spot { public Vector3 p; public float h; public Vector4 prm; }
        public readonly V[] Data = new V[Max];
        public readonly Spot[] Bends = new Spot[MaxBend];
        public int Count, BendCount;
        public Vector3 cam, right, up;
        /// <summary>Искажения воздуха включены.</summary>
        public bool bends = true;

        /// <summary>Лампочка эффекта: место, цвет, сила, радиус.</summary>
        public struct Lamp { public Vector3 p, c; public float k, r; }
        public const int MaxLamps = 48;
        public readonly Lamp[] Lamps = new Lamp[MaxLamps];
        public int LampCount;
        /// <summary>Не собирать свет (вспышка у дула кладёт свою лампочку сама).</summary>
        public bool dark;

        public void Begin(Vector3 c, Vector3 r, Vector3 u) { Count = 0; BendCount = 0; LampCount = 0; dark = false; cam = c; right = r; up = u; EnergyFx.Recycle(); }

        /// <summary>Свет эффекта ляжет на стены, пол и врагов (Live, ImagoLive.hlsl). size — размер вспышки в метрах, k — сила.</summary>
        public void Lit(Vector3 p, float size, float k, Vector3 c)
        {
            if (k < 0.05f) return;
            float r = Mathf.Min(19f, 2.6f + size * 2.5f);
            for (int i = 0; i < LampCount; i++)
            {
                if ((Lamps[i].p - p).sqrMagnitude > 1.7f) continue;
                bool main = k * r * r > Lamps[i].k * Lamps[i].r * Lamps[i].r;
                Lamps[i].c = Vector3.Lerp(Lamps[i].c, c, main ? 0.7f : 0.3f);
                if (main) Lamps[i].p = p;
                Lamps[i].k = Mathf.Max(Lamps[i].k, k);
                Lamps[i].r = Mathf.Max(Lamps[i].r, r);
                return;
            }
            if (LampCount >= MaxLamps) return;
            Lamps[LampCount].p = p; Lamps[LampCount].c = c; Lamps[LampCount].k = k; Lamps[LampCount].r = r;
            LampCount++;
        }

        public void Add(Vector3 p, float u, float w, float kind, float life, float seed, float pow, Vector3 a, Vector3 b, float al)
        {
            if (Count >= Max) return;
            Data[Count].p = p; Data[Count].uv = new Vector2(u, w); Data[Count].prm = new Vector4(kind, life, seed, pow);
            Data[Count].a = a; Data[Count].b = new Vector4(b.x, b.y, b.z, al);
            Count++;
        }

        void Quad(Vector3 p0, Vector3 p1, Vector3 p2, Vector3 p3, float kind, float life, float seed, float pow, Vector3 a, Vector3 b, float al)
        {
            if (Count + 6 > Max) return;
            Add(p0, -1f, -1f, kind, life, seed, pow, a, b, al); Add(p1, -1f, 1f, kind, life, seed, pow, a, b, al); Add(p2, 1f, 1f, kind, life, seed, pow, a, b, al);
            Add(p0, -1f, -1f, kind, life, seed, pow, a, b, al); Add(p2, 1f, 1f, kind, life, seed, pow, a, b, al); Add(p3, 1f, -1f, kind, life, seed, pow, a, b, al);
        }

        /// <summary>Пятно лицом к камере.</summary>
        public void Sprite(Vector3 p, float size, float kind, float life, float seed, float pow, Vector3 a, Vector3 b, float al = 0f, float rot = 0f)
        {
            if (!dark && (kind == Flash || kind == Glow || kind == Plasma)) Lit(p, size, kind == Flash ? pow * (1f - life) * 1.15f : pow * 0.8f, b);
            float h = size * 0.5f, c = Mathf.Cos(rot) * h, s = Mathf.Sin(rot) * h;
            Vector3 x = right * c + up * s, y = up * c - right * s;
            Quad(p - x - y, p - x + y, p + x + y, p + x - y, kind, life, seed, pow, a, b, al);
        }

        /// <summary>Полоса блика: w, h — полуразмеры по экрану.</summary>
        public void Streak(Vector3 p, float w, float h, float life, float pow, EnergyPal c)
        {
            Vector3 x = right * w, y = up * h;
            Quad(p - x - y, p - x + y, p + x + y, p + x - y, StreakK, life, 0f, pow, c.a, c.b, 0f);
        }

        /// <summary>Искажение воздуха лицом к камере: size — размер в метрах, k — сила.</summary>
        public void Bend(Vector3 p, float size, float kind, float life, float k, float seed = 0f)
        {
            float h = size * 0.5f, w = h / Mathf.Max(0.2f, (p - cam).magnitude);
            if (w > 0.5f) k *= 0.5f / w;                       // вплотную не гнём весь экран
            if (!bends || BendCount >= MaxBend || k * (1f - life) < 0.004f) return;
            Bends[BendCount++] = new Spot { p = p, h = h, prm = new Vector4(kind, life, seed, k) };
        }

        /// <summary>Пятно на плоскости с нормалью n.</summary>
        public void Decal(Vector3 p, float r, float kind, float life, float seed, float pow, Vector3 a, Vector3 b, float al, Vector3 n)
        {
            Vector3 x, y;
            Basis(n, out x, out y);
            x *= r; y *= r;
            Quad(p - x - y, p - x + y, p + x + y, p + x - y, kind + 100f, life, seed, pow, a, b, al);
        }

        /// <summary>Лента по точкам, всегда лицом к камере; width(0..1) — полуширина.</summary>
        public void Ribbon(List<Vector3> pts, Func<float, float> width, float kind, float life, float seed, float pow, Vector3 a, Vector3 b, float al = 0f)
        {
            int n = pts.Count;
            if (n < 2 || Count + (n - 1) * 6 > Max) return;
            float u = 0f, pu = 0f;
            Vector3 pl = Vector3.zero, pr = Vector3.zero;
            for (int i = 0; i < n; i++)
            {
                Vector3 p = pts[i], t = pts[Mathf.Min(n - 1, i + 1)] - pts[Mathf.Max(0, i - 1)];
                Vector3 s = Vector3.Cross(t, cam - p).normalized * width(i / (float)(n - 1));
                if (i > 0) u += (p - pts[i - 1]).magnitude;
                Vector3 l = p - s, r = p + s;
                if (i > 0)
                {
                    Add(pl, pu, -1f, kind, life, seed, pow, a, b, al); Add(pr, pu, 1f, kind, life, seed, pow, a, b, al); Add(r, u, 1f, kind, life, seed, pow, a, b, al);
                    Add(pl, pu, -1f, kind, life, seed, pow, a, b, al); Add(r, u, 1f, kind, life, seed, pow, a, b, al); Add(l, u, -1f, kind, life, seed, pow, a, b, al);
                }
                pl = l; pr = r; pu = u;
            }
        }

        /// <summary>Искра-штрих: p — голова, dir — куда летит.</summary>
        public void Spark(Vector3 p, Vector3 dir, float l, float w, float life, EnergyPal c, float pow = 1f)
        {
            if (Count + 6 > Max) return;
            Vector3 q = p - dir * l, s = Vector3.Cross(dir, cam - p).normalized * w;
            Add(q - s, 0f, -1f, SparkK, life, 0f, pow, c.a, c.b, 0f); Add(q + s, 0f, 1f, SparkK, life, 0f, pow, c.a, c.b, 0f); Add(p + s, 1f, 1f, SparkK, life, 0f, pow, c.a, c.b, 0f);
            Add(q - s, 0f, -1f, SparkK, life, 0f, pow, c.a, c.b, 0f); Add(p + s, 1f, 1f, SparkK, life, 0f, pow, c.a, c.b, 0f); Add(p - s, 1f, -1f, SparkK, life, 0f, pow, c.a, c.b, 0f);
        }

        /// <summary>Гранёное тело: tris — точки подряд по три; f переводит в мир. smooth — оболочка с центром ctr.</summary>
        public void Body(Vector3[] tris, Func<Vector3, Vector3> f, float kind, float life, float seed, float pow, Vector3 a, Vector3 b, float al, bool smooth, Vector3 ctr)
        {
            if (Count + tris.Length > Max) return;
            for (int i = 0; i + 2 < tris.Length; i += 3)
            {
                Vector3 p0 = f(tris[i]), p1 = f(tris[i + 1]), p2 = f(tris[i + 2]);
                Vector3 n = Vector3.Cross(p1 - p0, p2 - p0).normalized;
                float d = Mathf.Abs(Vector3.Dot(n, (cam - p0).normalized));
                Add(p0, smooth ? Facing(p0, ctr) : d, tris[i].y, kind, life, seed, pow, a, b, al);
                Add(p1, smooth ? Facing(p1, ctr) : d, tris[i + 1].y, kind, life, seed, pow, a, b, al);
                Add(p2, smooth ? Facing(p2, ctr) : d, tris[i + 2].y, kind, life, seed, pow, a, b, al);
            }
        }

        float Facing(Vector3 p, Vector3 ctr) { return Mathf.Abs(Vector3.Dot((p - ctr).normalized, (cam - p).normalized)); }

        public static void Basis(Vector3 d, out Vector3 x, out Vector3 y)
        {
            x = (Mathf.Abs(d.y) > 0.94f ? Vector3.Cross(Vector3.right, d) : Vector3.Cross(Vector3.up, d)).normalized;
            y = Vector3.Cross(d, x);
        }
    }

    /// <summary>Готовые эффекты. Зависят только от времени t и зерна seed. Порядок и числа — как в js/fx/energy.js.</summary>
    public static class EnergyFx
    {
        const float TAU = Mathf.PI * 2f, Pi = Mathf.PI;
        static readonly Vector3 Up = Vector3.up, White = Vector3.one;

        public static float Rnd(float n) { float s = Mathf.Sin(n * 127.1f + 311.7f) * 43758.5453f; return s - Mathf.Floor(s); }
        static float Sm(float x) { x = Mathf.Clamp01(x); return x * x * (3f - 2f * x); }
        static float Cl(float x) { return Mathf.Clamp01(x); }
        static float Fr(float x) { return x - Mathf.Floor(x); }
        static float P(float x, float n) { return Mathf.Pow(Mathf.Max(0f, x), n); }
        static float Sin(float x) { return Mathf.Sin(x); }
        static float Cos(float x) { return Mathf.Cos(x); }
        static Vector3 Sph(float s, int i)
        {
            float z = Rnd(s + i * 3.17f) * 2f - 1f, a = Rnd(s + i * 5.31f + 0.5f) * TAU, r = Mathf.Sqrt(Mathf.Max(0f, 1f - z * z));
            return new Vector3(r * Cos(a), z, r * Sin(a));
        }
        static Vector3 Around(float a, float r, float y) { return new Vector3(Cos(a) * r, y, Sin(a) * r); }

        // Списки точек для лент: одни и те же каждый кадр, чтобы не мусорить в памяти
        static readonly List<List<Vector3>> pool = new List<List<Vector3>>();
        static int used;
        internal static void Recycle() { used = 0; }
        static List<Vector3> New()
        {
            if (used == pool.Count) pool.Add(new List<Vector3>(40));
            List<Vector3> l = pool[used++];
            l.Clear();
            return l;
        }
        static List<Vector3> Line(Vector3 a, Vector3 b, int n)
        {
            List<Vector3> l = New();
            for (int i = 0; i <= n; i++) l.Add(Vector3.LerpUnclamped(a, b, i / (float)n));
            return l;
        }

        // ------------------------------------------------------------ тела

        static Vector3[] ico0, ico2, ico3, octa, head;

        static Vector3[] Ico(int level)
        {
            float g = (1f + Mathf.Sqrt(5f)) * 0.5f;
            var v = new[] { new Vector3(-1, g, 0), new Vector3(1, g, 0), new Vector3(-1, -g, 0), new Vector3(1, -g, 0), new Vector3(0, -1, g), new Vector3(0, 1, g),
                            new Vector3(0, -1, -g), new Vector3(0, 1, -g), new Vector3(g, 0, -1), new Vector3(g, 0, 1), new Vector3(-g, 0, -1), new Vector3(-g, 0, 1) };
            int[] f = { 0, 11, 5, 0, 5, 1, 0, 1, 7, 0, 7, 10, 0, 10, 11, 1, 5, 9, 5, 11, 4, 11, 10, 2, 10, 7, 6, 7, 1, 8, 3, 9, 4, 3, 4, 2, 3, 2, 6, 3, 6, 8, 3, 8, 9, 4, 9, 5, 2, 4, 11, 6, 2, 10, 8, 6, 7, 9, 8, 1 };
            var t = new List<Vector3>();
            foreach (int i in f) t.Add(v[i].normalized);
            for (int l = 0; l < level; l++)
            {
                var n = new List<Vector3>();
                for (int i = 0; i < t.Count; i += 3)
                {
                    Vector3 a = t[i], b = t[i + 1], c = t[i + 2], x = (a + b).normalized, y = (b + c).normalized, z = (c + a).normalized;
                    n.AddRange(new[] { a, x, z, x, b, y, z, y, c, x, y, z });
                }
                t = n;
            }
            return t.ToArray();
        }

        static Vector3[] Solid(Vector3[] v, int[] f)
        {
            var t = new Vector3[f.Length];
            for (int i = 0; i < f.Length; i++) t[i] = v[f[i]];
            return t;
        }

        public static Vector3[] Ico2 { get { if (ico2 == null) ico2 = Ico(2); return ico2; } }
        static Vector3[] Ico3 { get { if (ico3 == null) ico3 = Ico(3); return ico3; } }
        static Vector3[] Octa
        {
            get
            {
                if (octa == null) octa = Solid(new[] { Vector3.right, Vector3.left, Vector3.up, Vector3.down, Vector3.forward, Vector3.back },
                                               new[] { 0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5 });
                return octa;
            }
        }
        // наконечник стрелы: длинный гранёный клинок с двумя зубьями назад
        static Vector3[] Head
        {
            get
            {
                if (head == null) head = Solid(new[] { new Vector3(0f, 0f, 0.34f), new Vector3(0.062f, 0f, 0f), new Vector3(0f, 0.026f, 0.02f), new Vector3(-0.062f, 0f, 0f), new Vector3(0f, -0.026f, 0.02f),
                                                       new Vector3(0.105f, 0f, -0.13f), new Vector3(-0.105f, 0f, -0.13f), new Vector3(0f, 0f, -0.06f) },
                                               new[] { 0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 1, 5, 2, 1, 4, 5, 3, 2, 6, 3, 6, 4, 2, 5, 7, 2, 7, 6, 4, 7, 5, 4, 6, 7 });
                return head;
            }
        }

        /// <summary>Ломаная молния: отрезок делится пополам со сдвигом. Список живёт до конца кадра.</summary>
        public static List<Vector3> BoltPath(Vector3 a, Vector3 b, float seed, float rough = 0.16f, int levels = 5)
        {
            List<Vector3> p = New();
            p.Add(a); p.Add(b);
            float d = (b - a).magnitude * rough, s = seed * 97.3f;
            for (int l = 0; l < levels; l++)
            {
                List<Vector3> n = New();
                n.Add(p[0]);
                for (int i = 0; i < p.Count - 1; i++)
                {
                    s += 1.37f;
                    Vector3 m = Vector3.LerpUnclamped(p[i], p[i + 1], 0.5f + (Rnd(s) - 0.5f) * 0.3f);
                    n.Add(m + Sph(s, i) * (d * (0.35f + Rnd(s + 0.7f)) * 0.75f));
                    n.Add(p[i + 1]);
                }
                p = n; d *= 0.52f;
            }
            return p;
        }

        // ------------------------------------------------------------ общие куски

        public static void Sparks(EnergyBatch b, Vector3 p, Vector3 n, float t, float dur, float seed, int cnt, float v0, EnergyPal c, float spread = 0.9f, float g = 11f, float w = 0.014f, float floor = -1e9f)
        {
            if (t < 0f || t > dur) return;
            for (int i = 0; i < cnt; i++)
            {
                float lf = dur * (0.45f + 0.55f * Rnd(seed + i * 1.7f));
                if (t > lf) continue;
                Vector3 d = (n + Sph(seed + 3f, i) * spread).normalized;
                float v = v0 * (0.35f + 0.65f * Rnd(seed + i * 2.9f));
                Vector3 q = p + d * (v * t * (1f - 0.35f * t / dur)) + Vector3.down * (g * t * t * 0.5f);
                if (q.y < floor) continue;
                Vector3 vel = d * v + Vector3.down * (g * t);
                float s = Mathf.Max(0.001f, vel.magnitude);
                b.Spark(q, vel / s, Mathf.Clamp(s * 0.045f, 0.05f, 0.5f), w * (1f - 0.5f * t / lf), t / lf * (t / lf), c);
            }
        }

        /// <summary>Дым и пыль: клубы расходятся и поднимаются. hot — сколько в них огня.</summary>
        public static void Smoke(EnergyBatch b, Vector3 p, float t, float dur, float seed, int cnt, float r, EnergyPal c, float al, float rise = 0.8f, float hot = 0f, float spread = 1f)
        {
            if (t < 0f || t > dur) return;
            float k = t / dur;
            for (int i = 0; i < cnt; i++)
            {
                float a = i / (float)cnt * TAU + Rnd(seed + i) * 1.3f, o = r * (0.35f + 0.9f * k) * spread;
                Vector3 q = p + new Vector3(Cos(a) * o, r * 0.25f + rise * k * (0.5f + Rnd(seed + i * 3f)), Sin(a) * o);
                b.Sprite(q, r * (1.2f + 1.8f * k) * (0.7f + 0.6f * Rnd(seed + i * 5f)), EnergyBatch.Smoke, 0.02f + 0.92f * k, Rnd(seed + i * 7f), hot, c.a, c.b, al * Mathf.Min(1f, k * 7f), (Rnd(seed + i) - 0.5f) * 1.2f);
            }
        }

        /// <summary>Огонь: клубы рождаются один за другим, раздуваются, тянутся вверх и остывают в сажу.</summary>
        public static void Fire(EnergyBatch b, Vector3 p, float t, float dur, float seed, int cnt, float r, EnergyPal c, float up = 1f, float al = 0.9f, float pow = 1f)
        {
            if (t < 0f || t > dur) return;
            for (int i = 0; i < cnt; i++)
            {
                float dl = 0.16f * dur * Rnd(seed + i * 2.1f), u = (t - dl) / (dur * (0.55f + 0.45f * Rnd(seed + i * 3.7f)) - dl * 0.5f);
                if (u <= 0f || u >= 1f) continue;
                float e = 1f - P(1f - u, 3f), o = r * (0.12f + 0.72f * e);
                Vector3 d = Sph(seed + 11f, i), q = p + new Vector3(d.x * o, (d.y * 0.75f + 0.2f) * o + up * u * u, d.z * o);
                b.Sprite(q, r * (0.95f + 0.75f * Rnd(seed + i * 5.3f)) * (0.42f + 0.78f * e), EnergyBatch.FireK, u, Rnd(seed + i * 7.9f), pow, c.a, c.b, al, (Rnd(seed + i * 1.3f) - 0.5f) * 2.4f);
            }
        }

        /// <summary>Угли: медленно всплывают, петляют и мерцают.</summary>
        public static void Embers(EnergyBatch b, Vector3 p, float t, float dur, float seed, int cnt, float r, EnergyPal c, float rise = 1.4f)
        {
            if (t < 0f || t > dur) return;
            for (int i = 0; i < cnt; i++)
            {
                float lf = dur * (0.5f + 0.5f * Rnd(seed + i * 1.9f)), u = t / lf;
                if (u > 1f) continue;
                Vector3 d = Sph(seed + 21f, i);
                float e = 1f - P(1f - u, 2.4f), f = i * 2.4f;
                Vector3 q = p + new Vector3(d.x * r * e + 0.16f * Sin(t * 3.1f + f), Mathf.Abs(d.y) * r * 0.6f * e + rise * u * (0.5f + 0.8f * Rnd(seed + i * 4.1f)), d.z * r * e + 0.16f * Cos(t * 2.7f + f));
                b.Sprite(q, (0.07f + 0.09f * Rnd(seed + i * 6.7f)) * (0.6f + 0.4f * Sin(t * 19f + f)) * (1f - u * u), EnergyBatch.Glow + 0.001f, 0f, 0f, 1.6f, c.a, c.b);
            }
        }

        // разряды, ползущие по полу от удара
        static void Crawl(EnergyBatch b, Vector3 p, float t, float dur, float seed, int cnt, float R, EnergyPal c, float w = 0.07f)
        {
            if (t < 0f || t > dur) return;
            float st = Mathf.Floor(t * 24f), k = t / dur;
            for (int i = 0; i < cnt; i++)
            {
                if (Rnd(st + i * 7f + seed) > 0.75f - 0.35f * k) continue;
                float a = i / (float)cnt * TAU + Rnd(seed + i) * 0.8f + 0.3f * Sin(st + i), r0 = R * 0.12f, r1 = R * (0.45f + 0.55f * Rnd(st + i * 3f)) * Mathf.Min(1f, 0.35f + k * 3f), a2 = a + (Rnd(st * 1.3f + i) - 0.5f) * 0.9f;
                List<Vector3> q = BoltPath(p + Around(a, r0, 0.05f), p + Around(a2, r1, 0.05f), st + i * 3.3f + seed, 0.17f, 4);
                for (int j = 0; j < q.Count; j++) { Vector3 v = q[j]; v.y = p.y + 0.04f + Mathf.Abs(v.y - p.y - 0.05f) * 0.8f; q[j] = v; }
                b.Ribbon(q, u => w * (1f - 0.8f * u), EnergyBatch.Bolt, 0.08f + 0.5f * k, Rnd(st + i), 1.1f * (1f - k * k), c.a, c.b);
            }
        }

        // звезда вспышки с полосой блика
        static void Star(EnergyBatch b, Vector3 p, float size, float k, float seed, float pow, EnergyPal c)
        {
            b.Sprite(p, size * (1f + 0.5f * k), EnergyBatch.Flash, k, Rnd(seed), pow, c.a, c.b, 0f, seed);
            b.Streak(p, size * 1.5f, size * 0.34f, P(k, 0.7f), pow * 0.75f, c);
        }

        // кольцо пыли вдоль пола: r — где сейчас, k — возраст 0..1
        static void Dust(EnergyBatch b, Vector3 p, float r, float k, float seed, int n, float size, float al)
        {
            for (int i = 0; i < n; i++)
            {
                float a = i / (float)n * TAU + Rnd(seed + i) * 0.25f, q = Rnd(seed + i * 3f);
                b.Sprite(p + Around(a, r, size * (0.30f + 0.35f * q + 0.5f * k)), size * (1.3f + 1.2f * q + 1.7f * k), EnergyBatch.Smoke, 0.04f + 0.86f * k, Rnd(seed + i * 5f), 0f, EnergyPal.Dust.a, EnergyPal.Dust.b, al * Mathf.Min(1f, k * 8f), (q - 0.5f) * 2f);
            }
        }

        static void Floor(EnergyBatch b, Vector3 p, float y, float r, float kind, float life, float seed, float pow, Vector3 a, Vector3 c, float al = 0f) { b.Decal(new Vector3(p.x, p.y + y, p.z), r, kind, life, seed, pow, a, c, al, Up); }

        // ------------------------------------------------------------ молния мага

        /// <summary>Заряд на пальце: k 0..1. Шар плазмы растёт, вокруг бьют разряды, воздух стягивается к нему.</summary>
        public static void Charge(EnergyBatch b, Vector3 p, float k, float t, float seed, EnergyPal c, float scale = 1f)
        {
            if (k <= 0.01f) return;
            k = Sm(k);
            float st = Mathf.Floor(t * 28f), s = scale;
            b.Sprite(p, (0.12f + 0.42f * k) * s * (1f + 0.06f * Sin(t * 60f)), EnergyBatch.Plasma, 0f, Rnd(seed), 1f + 0.5f * k, c.a, c.b, 0.7f);
            b.Sprite(p, (0.5f + 1.3f * k) * s, EnergyBatch.Glow, 0f, 0f, 0.45f + 0.6f * k, c.a, c.b);
            b.Streak(p, (0.4f + 1.3f * k) * s, 0.20f * s, 0f, 0.8f * k, c);
            b.Bend(p, 2.2f * s * k, EnergyBatch.Lens, 0f, 0.35f * k);
            for (int i = 0; i < 8; i++)
            {
                if (Rnd(st + i * 9f) > 0.35f + 0.6f * k) continue;
                Vector3 e = p + Sph(st, i) * ((0.18f + 0.55f * k * Rnd(st + i)) * s);
                b.Ribbon(BoltPath(p, e, st + i * 3.3f, 0.30f, 3), q => 0.045f * s * (1f - 0.75f * q), EnergyBatch.Bolt, 0.05f, Rnd(st + i), 1.15f, c.a, c.b);
            }
            for (int i = 0; i < 16; i++)
            {
                float u = Fr(Rnd(seed + i * 4f) + t * 1.9f);
                Vector3 d = Sph(seed + 5f, i), sw = d + Vector3.Cross(Up, d) * (0.8f * (1f - u));
                b.Spark(p + sw * ((1f - u) * 1.15f * s), -d, 0.22f * s, 0.011f * s, 1f - u * k, c);
            }
        }

        static readonly float[] Strikes = { 0f, 0.085f, 0.16f };

        /// <summary>Удар: три разряда подряд разными дорогами, вспышка, огонь, волна, разряды по земле, раскалённые трещины. Живёт 1.4 с.</summary>
        public static void Lightning(EnergyBatch b, Vector3 from, Vector3 to, float t, float seed, EnergyPal c, float scale = 1f, float thick = 1f)
        {
            if (t < 0f || t > 1.4f) return;
            float len = (to - from).magnitude;
            for (int j = 0; j < 3; j++)                    // сначала мягкие подложки всех трёх, потом ядра — иначе подложка гасит чужое ядро
            {
                float u = t - Strikes[j], dur = j == 2 ? 0.40f : 0.13f;
                if (u < 0f || u > dur) continue;
                float lf = P(u / dur, 1.4f), sd = seed + j * 13.7f, pw = j == 2 ? 1.15f : 0.9f;
                List<Vector3> path = BoltPath(from, to, sd, 0.10f), wide = New();
                for (int i = 0; i < path.Count; i += 4) wide.Add(path[i]);
                b.Ribbon(wide, q => 0.70f * scale * thick * (1f - 0.5f * lf) * Mathf.Min(1f, Mathf.Min(0.30f + q * 2.2f, 0.35f + (1f - q) * 3f)), EnergyBatch.Bolt, 0.25f + lf * 0.7f, Rnd(sd + 2f), 0.36f * pw, c.b, c.b, 0.7f);
            }
            for (int j = 0; j < 3; j++)
            {
                float u = t - Strikes[j], dur = j == 2 ? 0.40f : 0.13f;
                if (u < 0f || u > dur) continue;
                float lf = P(u / dur, 1.4f), sd = seed + j * 13.7f, pw = j == 2 ? 1.25f : 1f;
                List<Vector3> path = BoltPath(from, to, sd, 0.10f);
                b.Ribbon(path, q => (0.21f + 0.05f * Sin(q * 9f + sd)) * scale * thick * (1f - 0.35f * lf), EnergyBatch.Bolt, lf * 0.95f, Rnd(sd), pw, c.a, c.b);
                for (int i = 0; i < 10; i++)               // ветви: уходят вбок по ходу, быстро тоньшают, на концах дробятся
                {
                    int id = 2 + Mathf.FloorToInt(Rnd(sd + i * 5f) * (path.Count - 6));
                    Vector3 dir = ((to - from).normalized + Sph(sd, i) * 0.95f).normalized;
                    float l = len * (0.09f + 0.20f * Rnd(sd + i * 7f));
                    List<Vector3> Q = BoltPath(path[id], path[id] + dir * l, sd + i * 2.1f, 0.20f, 4);
                    b.Ribbon(Q, q => 0.17f * scale * thick * (1f - q) + 0.012f, EnergyBatch.Bolt, Mathf.Min(1f, lf * 1.15f + 0.03f), Rnd(sd + i), 1f, c.a, c.b);
                    if (i % 2 != 0) continue;
                    Vector3 m = Q[Mathf.FloorToInt(Q.Count * 0.6f)];
                    b.Ribbon(BoltPath(m, m + (dir + Sph(sd + 4f, i) * 1.2f).normalized * (l * 0.45f), sd + i * 6.1f, 0.24f, 3), q => 0.075f * scale * (1f - q) + 0.008f, EnergyBatch.Bolt, Mathf.Min(1f, lf * 1.25f + 0.06f), Rnd(sd + i * 3f), 0.9f, c.a, c.b);
                }
            }
            if (t < 0.18f)
            {
                float k = t / 0.18f;
                Star(b, from, (0.8f + 0.8f * k) * scale, k, seed, 1.2f, c);
                b.Sprite(from, 1.6f * scale, EnergyBatch.Glow, 0f, 0f, 1f - k, c.a, c.b);
            }
            Floor(b, to, 0.02f, 1.9f * scale, EnergyBatch.Crack, Cl(t / 1.35f), 0.2f + Rnd(seed) * 0.6f, 1.1f, c.a, c.b, 0.9f);
            if (t < 0.5f) Floor(b, to, 0.05f, (0.4f + 3.3f * (1f - P(1f - t / 0.5f, 2.6f))) * scale, EnergyBatch.Ring, Sm(t / 0.5f), Rnd(seed), 1.15f, c.a, c.b, 0.3f);
            if (t < 0.34f)
            {
                float k = t / 0.34f, f = 0.75f + 0.25f * Sin(t * 130f);
                Vector3 m = to + Up * (0.25f * scale);
                Star(b, m, (2.7f + 1.1f * k) * scale, k, seed + Mathf.Floor(t * 30f), 1.25f * f, c);
                b.Sprite(to + Up * (0.3f * scale), 4.6f * scale, EnergyBatch.Glow, 0f, 0f, (1f - k) * 1.05f, c.a, c.b);
                b.Bend(m, (1.5f + 7f * k) * scale, EnergyBatch.Wave, k, 0.16f);
            }
            Fire(b, to + Up * (0.20f * scale), t, 0.55f, seed + 60f, 6, 0.95f * scale, c, 0.9f);
            Crawl(b, to, t - 0.03f, 0.75f, seed + 5f, 9, 2.9f * scale, c, 0.075f * scale);
            Sparks(b, to + Up * 0.08f, Up, t, 0.95f, seed + 40f, 40, 8.5f * scale, c, 0.85f, 12f, 0.022f * scale, to.y - 0.02f);
            Embers(b, to, t, 1.35f, seed + 90f, 10, 1.3f * scale, c);
            Smoke(b, to, t - 0.05f, 1.3f, seed + 7f, 8, 0.70f * scale, EnergyPal.Dust, 0.55f, 1.3f, 0.35f * (1f - Cl(t * 3f)));
        }

        /// <summary>Рунный круг на полу: сюда ударит молния. k 0..1 — сколько уже накопилось.</summary>
        public static void Target(EnergyBatch b, Vector3 p, float k, float t, float r, EnergyPal c)
        {
            Floor(b, p, 0.04f, r, EnergyBatch.Rune, 1f - Cl(k * 2.2f), 0.3f, 0.85f + 0.5f * k, c.a, c.b);
            Floor(b, p, 0.03f, r * 1.05f, EnergyBatch.Glow, 0f, 0f, 0.5f * k, c.b, c.b);
            Floor(b, p, 0.05f, r * (1.15f - k), EnergyBatch.Ring, 0.25f, 0.6f, 0.9f, c.a, c.b);
            Floor(b, p, 0.045f, r * 0.55f, EnergyBatch.Swirl, 1f - 0.8f * k, 0.3f, 0.8f * k, c.a, c.b);
            for (int i = 0; i < 14; i++)
            {
                float u = Fr(Rnd(i * 2.1f) + t * (0.7f + k)), a = Rnd(i) * TAU, q = r * Mathf.Sqrt(Rnd(i * 7.3f));
                b.Spark(p + Around(a, q, 2.4f * u * (0.4f + k)), Up, 0.22f, 0.013f, u, c, 0.5f + 0.7f * k);
            }
        }

        // ------------------------------------------------------------ стрела лучника

        /// <summary>nock — хвост, dir — куда, l — длина; k — натяжение; flying — летит (age — сколько). big — толще и ярче: в игре она летит издалека.</summary>
        public static void Arrow(EnergyBatch b, Vector3 nock, Vector3 dir, float l, float t, float k, float seed, bool flying, float age, EnergyPal c, float fade = 1f, float big = 1f)
        {
            if (k <= 0.01f) return;
            Vector3 x, y;
            EnergyBatch.Basis(dir, out x, out y);
            float w = (0.55f + 0.45f * k) * 1.55f * big, f1 = 1f - fade;
            Vector3 tipP = nock + dir * l;
            b.Ribbon(Line(nock, tipP, 2), q => 0.085f * w * (0.65f + 0.35f * q), EnergyBatch.Beam, f1, seed * 0.37f, 1.15f * k * fade, c.a, c.b);
            for (int h = 0; h < 3; h++)                    // три жгута обвивают древко
            {
                List<Vector3> H = New();
                for (int i = 0; i <= 22; i++)
                {
                    float q = i / 22f, a = q * 13f + h * TAU / 3f - t * 16f, r = (0.056f - 0.032f * q) * (1f + 0.35f * Sin(q * 9f - t * 11f)) * w;
                    H.Add(nock + x * (Cos(a) * r) + y * (Sin(a) * r) + dir * (l * q));
                }
                b.Ribbon(H, q => 0.019f * w * (0.4f + 0.6f * q), EnergyBatch.Bolt, 1f - fade * 0.95f, 0.2f + h * 0.31f, 1.05f * k * fade, c.a, c.b);
            }
            float hs = (0.95f + 0.85f * k) * big, sp = t * (flying ? 9f : 2.2f), cs = Cos(sp), sn = Sin(sp);
            b.Body(Head, p => tipP + x * ((p.x * cs - p.y * sn) * hs) + y * ((p.x * sn + p.y * cs) * hs) + dir * ((p.z - 0.05f) * hs), EnergyBatch.Crystal, f1, seed * 0.11f, 1.25f * (0.4f + 0.6f * k), c.a, c.b, 0.55f * fade, false, tipP);
            b.Sprite(tipP, (0.46f + 0.35f * k) * big * (0.92f + 0.08f * Sin(t * 47f)), EnergyBatch.Glow, 0f, 0f, 0.8f * k * fade, c.a, c.b);
            b.Streak(tipP, (0.35f + 0.75f * k) * big, 0.10f * big, f1, 0.75f * k * k, c);
            for (int f = 0; f < 3; f++)                    // оперение — языки пламени назад
            {
                float a = f * TAU / 3f + sp * 0.5f;
                Vector3 o = x * Cos(a) + y * Sin(a);
                List<Vector3> F = New();
                for (int i = 0; i <= 6; i++)
                {
                    float q = i / 6f, e = (0.03f + 0.13f * Sin(q * 2.4f)) * w * (1f + 0.2f * Sin(t * 31f + f * 2f + q * 5f));
                    F.Add(nock + o * e + dir * (l * 0.20f - q * (flying ? 0.75f : 0.34f) * w));
                }
                b.Ribbon(F, q => 0.055f * w * (1f - q) + 0.004f, EnergyBatch.Bolt, 1f - fade * 0.93f, 0.6f + f * 0.17f, 0.95f * k * fade, c.a, c.b);
            }
            if (!flying)                                   // пока тянет — искры по спирали сходятся к наконечнику, вокруг него сжимается кольцо
            {
                float v = Fr(t * 1.3f);
                if (k > 0.3f) b.Decal(tipP + dir * 0.02f, (0.62f - 0.50f * v) * big, EnergyBatch.Ring, 0.35f + 0.4f * (1f - v), seed * 0.3f, 0.8f * k, c.a, c.b, 0.9f, dir);
                for (int i = 0; i < 18; i++)
                {
                    float u = Fr(Rnd(seed + i * 3.1f) + t * 1.6f);
                    Vector3 d = Sph(seed, i), e = (d + Vector3.Cross(dir, d) * (1.2f * (1f - u))).normalized;
                    b.Spark(tipP + e * ((1f - u) * 0.85f), -d, 0.15f, 0.010f, 1f - u * k, c);
                }
                return;
            }
            float tl = Mathf.Min(6.5f, age * 28.5f);       // хвост: лента, которую разъедает, клубы пламени и отлетающие угли
            if (tl < 0.3f) return;
            List<Vector3> T = New();
            for (int i = 0; i <= 16; i++) { float q = i / 16f, a = q * 7f - t * 21f; T.Add(nock + x * (Cos(a) * 0.05f * q) + y * (Sin(a) * 0.05f * q) - dir * (tl * q)); }
            b.Sprite(tipP, 1.9f * big, EnergyBatch.Glow, 0f, 0f, 0.6f * fade, c.b, c.b);
            b.Ribbon(T, q => 0.19f * big * (1f - q * 0.72f), EnergyBatch.Bolt, 0.35f + 0.65f * f1, Rnd(seed), 0.62f * fade, c.b, c.b, 0.7f * fade);
            b.Ribbon(T, q => 0.075f * big * (1f - q), EnergyBatch.Beam, 0.05f + 0.95f * f1, Rnd(seed + 4f), fade, c.a, c.b);
            for (int i = 0; i < 6; i++)
            {
                float u = Fr(i / 6f + t * 3.1f);
                if (tl * u < 0.2f) continue;
                b.Sprite(nock + x * (0.05f * Sin(i * 2.1f)) + y * (0.05f * Cos(i * 3.7f)) - dir * (tl * 0.62f * u), (0.20f + 0.34f * u) * big, EnergyBatch.FireK, 0.18f + 0.80f * u, Rnd(seed + i), 0.95f * fade, c.a, c.b, 0.5f * fade, i * 1.7f);
            }
            for (int i = 0; i < 16; i++)
            {
                float u = Fr(Rnd(seed + i * 1.3f) + t * 2.6f);
                Vector3 d = Sph(seed + 8f, i);
                b.Spark(nock - dir * (tl * u) + d * (0.06f + 0.38f * u), (dir + d * 0.35f).normalized, 0.24f * (1f - u), 0.012f, u + f1, c);
            }
        }

        /// <summary>Попадание стрелы: вспышка, волна, огонь, осколки света, раскалённые трещины.</summary>
        public static void Hit(EnergyBatch b, Vector3 p, Vector3 n, float t, float seed, EnergyPal c)
        {
            if (t < 0f || t > 0.6f) return;
            Vector3 m = p + n * 0.12f;
            if (t < 0.2f)
            {
                float k = t / 0.2f;
                Star(b, m, 1.5f + 0.6f * k, k, seed, 1.25f, c);
                b.Sprite(m, 2f, EnergyBatch.Glow, 0f, 0f, 0.8f * (1f - k), c.a, c.b);
                b.Bend(m, 0.8f + 3.2f * k, EnergyBatch.Wave, k, 0.12f);
            }
            if (t < 0.35f) b.Decal(p + n * 0.03f, 0.3f + 3.4f * t, EnergyBatch.Ring, t / 0.35f, Rnd(seed), 1.1f, c.a, c.b, 0.2f, n);
            b.Decal(p + n * 0.02f, 0.75f, EnergyBatch.Crack, t / 0.6f, 0.4f, 1.1f, c.a, c.b, 0.6f, n);
            Fire(b, m, t, 0.42f, seed + 3f, 4, 0.42f, c, 0.35f);
            Sparks(b, p + n * 0.05f, n, t, 0.6f, seed, 22, 7f, c, 0.8f);
            Smoke(b, m, t - 0.04f, 0.56f, seed + 5f, 3, 0.26f, EnergyPal.Dust, 0.45f, 0.5f);
        }

        // ------------------------------------------------------------ взрыв

        /// <summary>Сколько секунд живёт взрыв.</summary>
        public const float BoomT = 2.0f;

        /// <summary>Взрыв. R — радиус, floor — высота пола под ним (меньше −1e8 — в воздухе).</summary>
        public static void Boom(EnergyBatch b, Vector3 p, float t, float R, EnergyPal c, float seed, float floor)
        {
            if (t < 0f || t > BoomT) return;
            bool ground = floor > -1e8f;
            float lod = (p - b.cam).magnitude > 55f ? 0.5f : 1f;
            if (t < 0.10f) { float k = t / 0.10f; b.Sprite(p, R * (1.5f + k), EnergyBatch.Glow, 0f, 0f, 2.4f * (1f - k), White, c.a); }      // первый миг — белое пятно
            if (t < 0.30f) { float k = t / 0.30f; Star(b, p, R * (1.7f + 0.7f * k), k, seed, 1.5f, c); b.Streak(p, R * (3.2f - 1.2f * k), R * 0.22f, k, 1.1f, c); }
            if (t < 0.55f) b.Sprite(p, R * 2.7f, EnergyBatch.Glow, 0f, 0f, P(1f - t / 0.55f, 1.5f) * 1.35f, c.a, c.b);
            if (t < 0.42f) { float e = R * (0.22f + 0.82f * (1f - P(1f - t / 0.42f, 3f))); b.Body(Ico3, x => p + x * e, EnergyBatch.Shell, P(t / 0.42f, 1.3f), Rnd(seed), 1.15f, c.a, c.b, 0f, true, p); }
            if (t < 0.45f) { float k = t / 0.45f; b.Bend(p, R * (1f + 3.4f * (1f - P(1f - k, 2.2f))), EnergyBatch.Wave, k, 0.24f); }
            if (t < 1.2f) b.Bend(p + Up * (R * 0.4f * t), R * 1.7f, EnergyBatch.Heat, t / 1.2f, 0.10f, Rnd(seed));
            Smoke(b, p - Up * (R * 0.12f), t - 0.10f, BoomT - 0.10f, seed + 31f, Mathf.RoundToInt(9f * lod), R * 0.46f, EnergyPal.Soot, 0.80f, R * 0.62f, 0f, 1.15f);
            Fire(b, p, t, 0.95f, seed, Mathf.RoundToInt(15f * lod), R * 0.72f, c, R * 0.30f, 0.95f, 1.1f);
            for (int i = 0; i < 7f * lod; i++)             // горящие осколки: летят по дугам, за каждым — хвост огня и дыма
            {
                Vector3 d = (Sph(seed + 51f, i) + Up * 0.75f).normalized;
                float v = R * (1.5f + 1.5f * Rnd(seed + i * 2.7f)), T = 0.75f + 0.5f * Rnd(seed + i * 4.3f);
                if (t > T || (ground && Shard(p, d, v, t).y < floor)) continue;
                for (int j = 0; j < 7; j++)
                {
                    float u = t - 0.028f * j * (1f + t);
                    if (u < 0.01f) break;
                    b.Sprite(Shard(p, d, v, u), R * (0.10f + 0.030f * j), EnergyBatch.FireK, Cl(0.10f + 0.11f * j + 0.45f * t / T), Rnd(seed + i * 3f + j), 1f, c.a, c.b, 0.75f, j + i);
                }
                b.Sprite(Shard(p, d, v, t), R * 0.11f, EnergyBatch.Glow, 0f, 0f, 1.3f * (1f - t / T), c.a, c.b);
            }
            Sparks(b, p, Up, t, 1f, seed + 5f, Mathf.RoundToInt(46f * lod), R * 2.5f, c, 1.3f, 12f, 0.012f + 0.0035f * R, ground ? floor : -1e9f);
            Embers(b, p, t, 1.9f, seed + 71f, Mathf.RoundToInt(22f * lod), R * 0.75f, c, R * 0.4f);
            if (!ground) return;
            var g = new Vector3(p.x, floor, p.z);
            float kk = Cl(t / 0.5f), r = R * (0.25f + 1.15f * (1f - P(1f - kk, 2.4f)));
            Floor(b, g, 0.02f, R * 0.80f, EnergyBatch.Crack, Cl(t / 1.9f), 0.25f + Rnd(seed) * 0.4f, 1f, c.a, c.b, 0.9f);
            if (kk >= 1f) return;
            Floor(b, g, 0.05f, r, EnergyBatch.Ring, kk, Rnd(seed), 1.05f, c.a, c.b, 0.35f);
            Dust(b, g, r * 0.9f, kk, seed, Mathf.RoundToInt(20f * lod), 0.10f * R + 0.35f, 0.5f);
        }

        static Vector3 Shard(Vector3 p, Vector3 d, float v, float u) { return p + d * (v * u * (1f - 0.28f * u)) - Up * (4.6f * u * u); }

        // ------------------------------------------------------------ Пастырь

        /// <summary>Пальцы к вискам: за головой закручивается воздух, дуги бьют из пальцев в висок, «вены» мысли ползают по черепу, расходятся оболочки звука.</summary>
        public static void Psychic(EnergyBatch b, Vector3 headP, Vector3 tipL, Vector3 tipR, float k, float t, float r, EnergyPal c)
        {
            if (k <= 0.01f) return;
            float st = Mathf.Floor(t * 22f);
            b.Sprite(headP, r * (5.2f + 1.6f * k), EnergyBatch.Swirl, 1f - 0.75f * k, 0.3f, 0.75f, c.a, c.b, 0.55f, t * 0.4f);
            b.Bend(headP, r * 9f * k, EnergyBatch.Twist, 0f, 0.10f * k);
            b.Bend(headP, r * 7f, EnergyBatch.Heat, 0f, 0.08f * k, 0.4f);
            for (int i = 0; i < 2; i++)
            {
                Vector3 p = i == 0 ? tipL : tipR, e = headP + (p - headP).normalized * (r * 0.72f);
                for (int j = 0; j < 4; j++)
                    b.Ribbon(BoltPath(p, e + Sph(st, j + i * 4) * (r * 0.30f), st + j * 5f + i, 0.30f, 4), q => 0.052f * (1f - 0.5f * q), EnergyBatch.Bolt, 0.08f, Rnd(st + j), 1.1f * k, c.a, c.b);
                b.Sprite(p, 0.44f * k, EnergyBatch.Glow, 0f, 0f, 0.95f * k, c.a, c.b);
                Star(b, p, 0.42f * k, 0.2f, st + i, k, c);
            }
            for (int i = 0; i < 8; i++)
            {
                float s = Mathf.Floor(t * 9f + i * 0.37f);
                Vector3 a = Sph(s, i), e = (a + Sph(s + 3f, i) * 0.9f).normalized;
                List<Vector3> L = New();
                for (int q = 0; q <= 7; q++) L.Add(headP + Vector3.Lerp(a, e, q / 7f).normalized * (r * (1.03f + 0.07f * Rnd(s + q))));
                b.Ribbon(L, q => 0.034f * Sin(Pi * Mathf.Clamp(q, 0.04f, 0.96f)), EnergyBatch.Bolt, 0.12f, Rnd(s + i), 1.05f * k, c.a, c.b);
            }
            for (int i = 0; i < 3; i++)
            {
                float u = Fr(t * 0.85f + i / 3f), R = r * (1.15f + 4.2f * u);
                b.Body(Ico2, p => headP + p * R, EnergyBatch.Shell, 0.15f + 0.85f * u, i * 0.31f, 0.66f * k, c.a, c.b, 0f, true, headP);
                b.Bend(headP, R * 2.35f, EnergyBatch.Wave, u, 0.055f * k);
            }
            b.Sprite(headP, r * 6.5f, EnergyBatch.Glow, 0f, 0f, 0.45f * k * (0.85f + 0.15f * Sin(t * 26f)), c.b, c.b);
            for (int i = 0; i < 22; i++)
            {
                float u = Fr(Rnd(i * 2.3f) + t * 0.9f);
                Vector3 d = Sph(77f, i), e = (d + Vector3.Cross(Up, d) * (1.1f * (1f - u))).normalized;
                b.Spark(headP + e * (r * (6.2f - 5.2f * u)), -d, 0.24f * u + 0.05f, 0.011f, 1f - u * k, c);
            }
        }

        /// <summary>Крик: волны во все стороны, воздух идёт кругами, по земле бежит кольцо с пылью. Живёт 0,9 с.</summary>
        public static void Scream(EnergyBatch b, Vector3 headP, float floorY, float t, float R, EnergyPal c)
        {
            if (t < 0f || t > 0.9f) return;
            var g = new Vector3(headP.x, floorY, headP.z);
            for (int i = 0; i < 4; i++)
            {
                float u = (t - i * 0.075f) / 0.62f;
                if (u <= 0f || u >= 1f) continue;
                float r = R * (1f - P(1f - u, 2.2f));
                if (i < 3) b.Body(Ico3, p => headP + p * (0.3f + r * 0.7f), EnergyBatch.Shell, u, i * 0.4f, 0.50f, c.a, c.b, 0f, true, headP);
                b.Bend(headP, 1f + r * 1.75f, EnergyBatch.Wave, u, 0.20f - 0.03f * i);
                if (i < 3) Floor(b, g, 0.03f + i * 0.01f, 0.5f + r * 1.15f, EnergyBatch.Ring, u, i * 0.3f, 0.9f - i * 0.2f, c.a, c.b, 0.75f);
                if (i == 0) Dust(b, g, 0.5f + r, u, 5f, 22, 0.55f, 0.40f);
            }
            if (t < 0.24f) { float k = t / 0.24f; Star(b, headP, 2.3f + 1.2f * k, k, 0.37f, 1.35f, c); b.Sprite(headP, 5.5f, EnergyBatch.Glow, 0f, 0f, 1.1f * (1f - k), c.a, c.b); }
            Sparks(b, headP, Up, t, 0.7f, 3f, 30, R * 1.3f, c, 3f, 0f, 0.018f);
        }

        /// <summary>Сгусток: кипящий шар, гранёные осколки на орбите, щупальца, линза; vel — скорость (ноль — ещё на пальце).</summary>
        public static void Orb(EnergyBatch b, Vector3 p, float t, float k, Vector3 vel, float seed, EnergyPal c)
        {
            if (k <= 0.01f) return;
            Quaternion rot = Quaternion.Euler(t * 109f, t * 178f, 0f);
            float pu = 1f + 0.10f * Sin(t * 17f), st = Mathf.Floor(t * 20f);
            if (vel.sqrMagnitude > 0.01f)
            {
                Vector3 d = vel.normalized, x, y;
                EnergyBatch.Basis(d, out x, out y);
                for (int j = 0; j < 3; j++)
                {
                    List<Vector3> T = New();
                    for (int i = 0; i <= 14; i++) { float q = i / 14f, a = q * 6f + j * TAU / 3f - t * 9f, r = 0.20f * k * Sin(q * 2.6f); T.Add(p + x * (Cos(a) * r) + y * (Sin(a) * r) - d * (2.1f * k * q)); }
                    b.Ribbon(T, q => 0.085f * k * (1f - q), EnergyBatch.Bolt, 0.25f, j * 0.3f, 0.9f, c.a, c.b);
                }
                for (int i = 0; i < 6; i++) { float u = Fr(i / 6f + t * 1.9f); b.Sprite(p - d * (1.7f * k * u), (0.42f + 0.30f * u) * k, EnergyBatch.FireK, 0.22f + 0.76f * u, Rnd(seed + i), 0.85f, c.a, c.b, 0.4f, i * 2.1f + t); }
                for (int i = 0; i < 14; i++) { float u = Fr(Rnd(seed + i * 1.9f) + t * 1.7f); b.Spark(p - d * (2f * k * u) + Sph(seed, i) * ((0.10f + 0.28f * u) * k), d, 0.18f * (1f - u), 0.013f, u, c); }
            }
            b.Sprite(p, 1.35f * k * pu, EnergyBatch.Glow, 0f, 0f, 0.7f, c.a, c.b);
            b.Sprite(p, 0.62f * k * pu, EnergyBatch.Plasma, 0f, Rnd(seed), 1.05f, c.a, c.b, 0.9f, t * 0.7f);
            b.Streak(p, 0.9f * k, 0.12f * k, 0.2f, 0.7f, c);
            b.Bend(p, 1.7f * k, EnergyBatch.Lens, 0f, 0.30f);
            for (int i = 0; i < 7; i++)
            {
                float a = t * (3.4f + i * 0.35f) + i * TAU / 7f, ti = i * 1.1f, z = 0.032f + 0.024f * Rnd(seed + i);
                Vector3 o = p + new Vector3(Cos(a) * 0.42f, Sin(a) * Sin(ti) * 0.38f, Sin(a) * Cos(ti) * 0.42f) * k;
                b.Body(Octa, q => o + rot * new Vector3(q.x * z, q.y * z * 1.9f, q.z * z) * k, EnergyBatch.Crystal, 0f, i * 0.17f, 1.2f, c.a, c.b, 0.8f, false, o);
            }
            for (int i = 0; i < 6; i++)
            {
                if (Rnd(st + i * 3f) > 0.65f) continue;
                b.Ribbon(BoltPath(p + Sph(st, i) * (0.18f * k), p + Sph(st + 2f, i) * (0.64f * k), st + i, 0.32f, 3), q => (0.036f * (1f - q) + 0.004f) * Mathf.Min(1f, k), EnergyBatch.Bolt, 0.08f, Rnd(st + i), 1.05f, c.a, c.b);
            }
        }

        // ------------------------------------------------------------ Пастырь: новые атаки


        /// <summary>Луч из пальца. on = false — целится (тонкая дрожащая нить, свет копится на пальце, aim 0…1), true — режет.</summary>
        public static void BossRay(EnergyBatch b, Vector3 a, Vector3 c, Vector3 n, float t, bool on, float aim, EnergyPal C)
        {
            Vector3 v = c - a, x, y;
            float l = Mathf.Max(0.01f, v.magnitude), st = Mathf.Floor(t * 30f);
            Vector3 d = v / l;
            EnergyBatch.Basis(d, out x, out y);
            List<Vector3> path = Line(a, c, 14);
            if (!on)
            {
                float k = aim * aim;
                b.Sprite(a, 0.5f + 1.1f * k, EnergyBatch.Glow, 0f, 0f, 0.5f + 0.7f * k, C.a, C.b);
                b.Streak(a, 1.8f * k, 0.12f * k, 0f, 0.8f, C);
                for (int i = 0; i < 14; i++) { float u = Fr(Rnd(i * 3.1f) + t * 1.8f); Vector3 o = Sph(4f, i); b.Spark(a + o * (1.5f * (1f - u) * (0.4f + 0.6f * k)), -o, 0.22f * (1f - u), 0.014f, u * 0.6f, C); }
                if (aim > 0.25f)
                {
                    float w = Cl((aim - 0.25f) / 0.3f) * (0.7f + 0.3f * Rnd(st));
                    b.Ribbon(path, q => 0.020f + 0.028f * k, EnergyBatch.Beam, 0.15f, 0.3f, 0.85f * w, C.a, C.b, 0.2f);
                    b.Sprite(c, 0.45f * w, EnergyBatch.Glow, 0f, 0f, 0.9f * w, C.a, C.b);
                }
                return;
            }
            b.Ribbon(path, q => 0.52f + 0.10f * Rnd(st), EnergyBatch.Bolt, 0.40f, Rnd(st), 0.26f, C.b, C.b);
            b.Ribbon(path, q => 0.20f + 0.03f * Sin(t * 70f), EnergyBatch.Beam, 0.12f, Rnd(3f), 1.35f, C.a, C.b, 0.4f);
            b.Ribbon(path, q => 0.055f, EnergyBatch.Beam, 0f, 0.2f, 2.2f, White, C.a);
            for (int j = 0; j < 3; j++)                                                      // три витка вокруг луча
            {
                List<Vector3> H = New();
                int m = Mathf.Min(70, Mathf.CeilToInt(l / 0.7f));
                for (int i = 0; i <= m; i++)
                {
                    float q = i / (float)m, an = q * l * 1.25f + j * TAU / 3f - t * 24f, r = 0.17f + 0.05f * Sin(q * l * 2f + t * 13f + j);
                    H.Add(a + x * (Cos(an) * r) + y * (Sin(an) * r) + d * (l * q));
                }
                b.Ribbon(H, q => 0.030f, EnergyBatch.Bolt, 0.20f, j * 0.3f, 0.85f, C.a, C.b);
            }
            b.Sprite(a, 1.3f, EnergyBatch.Glow, 0f, 0f, 0.9f, C.a, C.b);
            Star(b, a, 0.7f + 0.2f * Rnd(st), 0.3f, st, 1.0f, C);
            b.Streak(a, 3.4f, 0.24f, 0f, 1.0f, C);
            for (int i = 0; i < 3; i++) { float u = Fr(t * 5f + i / 3f); b.Decal(a + d * (0.5f + u * 3.2f), 0.35f + 0.5f * u, EnergyBatch.Ring, u, i * 0.3f, 0.8f, C.a, C.b, 0.5f, d); }
            Vector3 g = c + n * 0.06f;                                                       // там, куда упёрся
            b.Decal(g, 1.7f + 0.2f * Rnd(st), EnergyBatch.Crack, 0.25f, 0.3f, 1.1f, C.a, C.b, 0.5f, n);
            b.Decal(g, 2.1f, EnergyBatch.Glow, 0f, 0f, 0.9f, C.a, C.b, 0f, n);
            Star(b, c + n * 0.15f, 1.7f + 0.5f * Rnd(st + 1f), 0.35f, st + 3f, 1.2f, C);
            b.Sprite(c + n * 0.2f, 3.0f, EnergyBatch.Glow, 0f, 0f, 0.9f, C.a, C.b);
            for (int i = 0; i < 7; i++) { float u = Fr(Rnd(i * 5.7f) + t * 2.6f); Vector3 o = (Sph(7f, i) + n * 1.1f).normalized; b.Sprite(c + o * (0.2f + 1.5f * u), 0.55f + 0.7f * u, EnergyBatch.FireK, 0.12f + 0.86f * u, Rnd(i), 0.95f, C.a, C.b, 0.6f, i * 1.7f); }
            for (int i = 0; i < 26; i++)
            {
                float u = Fr(Rnd(i * 2.3f) + t * 2.2f);
                Vector3 o = (Sph(9f + Mathf.Floor(t * 2.2f + Rnd(i * 2.3f)), i) + n * 0.9f).normalized;
                b.Spark(c + o * (3.0f * u) - Up * (2.4f * u * u), o, 0.34f * (1f - u), 0.022f, u, C);
            }
            b.Bend(c + n * 0.4f, 2.6f, EnergyBatch.Heat, 0.3f, 0.16f);
            for (int i = 1; i < 5; i++) b.Bend(a + d * (l * i / 5f), 1.1f, EnergyBatch.Heat, 0.3f, 0.10f, i * 0.2f);
        }

        /// <summary>Черта на полу: где пройдёт луч. L — точки на полу по порядку, k 0…1 — насколько проступила; по ней бегут метки в ту сторону, куда поведёт.</summary>
        public static void SweepPath(EnergyBatch b, List<Vector3> L, float t, float k, EnergyPal C)
        {
            if (k <= 0.01f || L.Count < 2) return;
            int n = L.Count - 1;
            b.Ribbon(L, q => (0.16f + 0.05f * Sin(t * 14f)) * Cl((k * 1.3f - q) * 6f), EnergyBatch.Beam, 0.25f, 0.2f, 0.75f * k, C.a, C.b, 0.2f);
            b.Ribbon(L, q => 0.75f * Cl((k * 1.3f - q) * 6f), EnergyBatch.Bolt, 0.45f, 0.4f, 0.28f * k, C.b, C.b);
            for (int i = 0; i < 4; i++)
            {
                float u = Fr(t * 1.1f + i / 4f) * n;
                int j = Mathf.Min(n - 1, Mathf.FloorToInt(u));
                Vector3 p = Vector3.Lerp(L[j], L[j + 1], u - j);
                b.Sprite(p + Up * 0.12f, 0.5f, EnergyBatch.Glow, 0f, 0f, 0.9f * k, C.a, C.b);
                b.Decal(p + Up * 0.03f, 0.42f, EnergyBatch.Ring, 0.4f, i * 0.2f, 0.9f * k, C.a, C.b, 0f, Up);
            }
        }

        /// <summary>Копьё с неба: t меньше нуля — ещё не видно, 0…T — круг на полу стягивается, T — удар.</summary>
        public static void Spear(EnergyBatch b, Vector3 p, float t, float T, float R, float seed, EnergyPal C)
        {
            if (t < 0f) return;
            if (t < T)
            {
                float k = t / T, s = P(1f - k, 1.6f), f = Cl(k * 6f), w = 0.03f + 0.05f * k * k;
                Floor(b, p, 0.04f, R / 0.86f, EnergyBatch.Ring, 0.42f, Rnd(seed), 1.15f * f, C.a, C.b, 0.45f);
                Floor(b, p, 0.05f, R * (0.25f + s) / 0.86f, EnergyBatch.Ring, 0.2f, Rnd(seed + 1f), f, C.a, C.b, 0.3f);
                Floor(b, p, 0.03f, R * 1.05f, EnergyBatch.Rune, 0.35f, Rnd(seed), 0.75f * f, C.a, C.b, 0.3f);
                Floor(b, p, 0.03f, R * 0.95f, EnergyBatch.Glow, 0f, 0f, 0.35f * f + 0.65f * k * k, C.b, C.b);
                List<Vector3> L = New();
                L.Add(p); L.Add(p + Up * 9f); L.Add(p + Up * 26f);
                b.Ribbon(L, q => w, EnergyBatch.Beam, 0.3f, 0.1f, 0.35f + 0.6f * k, C.a, C.b, 0.1f);
                for (int i = 0; i < 6; i++) { float u = Fr(Rnd(seed + i) + t * 1.4f); b.Spark(p + Around(Rnd(seed + i * 3f) * TAU, R * 0.85f, 1.8f * u), Up, 0.22f, 0.014f, u, C); }
                if (k > 0.80f) { float q = (k - 0.80f) / 0.20f; Tip(b, p + Up * (26f * (1f - q * q)), 1f, C, seed); }
                return;
            }
            float z = t - T;
            if (z > 0.75f) return;
            float m = z / 0.75f;
            List<Vector3> A = New();
            A.Add(p); A.Add(p + Up * 8f); A.Add(p + Up * 20f);
            b.Ribbon(A, q => 0.85f * P(1f - m, 1.5f) * (1f - 0.6f * q), EnergyBatch.Beam, P(m, 0.7f) * 0.95f, Rnd(seed), 1.5f, C.a, C.b, 0.3f);
            if (z < 0.14f) { List<Vector3> B = New(); B.Add(p); B.Add(p + Up * 10f); B.Add(p + Up * 24f); b.Ribbon(B, q => 0.30f * (1f - z / 0.14f), EnergyBatch.Beam, 0f, 0.2f, 2.8f, White, C.a); }
            if (z < 0.35f) Tip(b, p + Up * (0.2f - 0.6f * (z / 0.35f)), 1f - z / 0.35f, C, seed);
            Floor(b, p, 0.04f, R * 1.5f, EnergyBatch.Crack, m, Rnd(seed), 1.1f, C.a, C.b, 0.7f);
            Floor(b, p, 0.05f, R * (0.6f + 2.2f * (1f - P(1f - m, 2f))) / 0.86f, EnergyBatch.Ring, m, Rnd(seed + 2f), 1.1f, C.a, C.b, 0.2f);
            Floor(b, p, 0.03f, R * 1.6f, EnergyBatch.Glow, 0f, 0f, 0.9f * (1f - m), C.a, C.b);
            if (z < 0.22f) { Star(b, p + Up * 0.4f, 2.4f * (0.7f + z * 3f), z / 0.22f, seed, 1.25f, C); b.Sprite(p + Up * 0.5f, 4.2f, EnergyBatch.Glow, 0f, 0f, 1.2f * (1f - z / 0.22f), C.a, C.b); }
            Fire(b, p + Up * 0.1f, z, 0.55f, seed + 4f, 6, 0.85f, C, 1.4f);
            Sparks(b, p + Up * 0.1f, Up, z, 0.7f, seed, 26, 8f, C, 0.8f, 12f, 0.020f, p.y);
            b.Bend(p + Up * 0.5f, 1.4f + 6f * z, EnergyBatch.Wave, Mathf.Min(1f, z / 0.4f), 0.12f);
        }

        // гранёное остриё с хвостом (копьё в полёте)
        static void Tip(EnergyBatch b, Vector3 p, float k, EnergyPal C, float seed)
        {
            Vector3 o = p + Up * 0.95f;
            b.Body(Octa, q => new Vector3(p.x + q.x * 0.17f * k, p.y + 0.95f + q.y * 0.95f, p.z + q.z * 0.17f * k), EnergyBatch.Crystal, 0f, Rnd(seed), 0.9f, C.a, C.b, 0.9f, false, o);
            List<Vector3> L = New();
            L.Add(p + Up * 0.4f); L.Add(p + Up * 5f); L.Add(p + Up * 11f);
            b.Ribbon(L, q => 0.36f * k * (1f - q), EnergyBatch.StreakK, 0.2f, Rnd(seed), 1.0f, C.a, C.b);
            b.Sprite(p, 1.5f * k, EnergyBatch.Glow, 0f, 0f, k, C.a, C.b);
        }

        /// <summary>Призыв: земля трескается, раскрывается провал — оттуда лезет Послушник.</summary>
        public static void Summon(EnergyBatch b, Vector3 p, float t, float dur, float seed, EnergyPal c)
        {
            if (t < 0f || t > dur) return;
            float k = Sm(t / 0.35f) * (1f - Sm((t - dur + 0.5f) / 0.5f)), u = t / dur;
            Floor(b, p, 0.02f, 1.55f, EnergyBatch.Crack, 0.1f + 0.85f * Sm((u - 0.45f) / 0.55f), 0.3f + Rnd(seed) * 0.5f, k, c.a, c.b, 0.9f);
            Floor(b, p, 0.035f, 1.25f, EnergyBatch.Rune, 1f - k, Rnd(seed), 0.9f * k, c.a, c.b);
            Floor(b, p, 0.045f, 0.82f, EnergyBatch.Void, 1f - k, Rnd(seed), 0.82f, c.a, c.b);
            b.Sprite(p + Up * 0.3f, 2.4f, EnergyBatch.Glow, 0f, 0f, 0.55f * k, c.b, c.b);
            b.Bend(p + Up * 0.9f, 2.2f, EnergyBatch.Heat, 1f - k, 0.09f, Rnd(seed));
            for (int i = 0; i < 6; i++)
            {
                float a = i * TAU / 6f + Rnd(seed + i), r = 0.55f + 0.4f * Rnd(seed + i * 3f), h = (0.7f + 1.3f * Rnd(seed + i * 5f)) * k, st = Mathf.Floor(t * 12f + i);
                Vector3 q = p + Around(a, r, 0f);
                b.Ribbon(BoltPath(q, q + new Vector3(0.15f * (Rnd(st) - 0.5f), h, 0.15f * (Rnd(st + 1f) - 0.5f)), st + i, 0.12f, 3), w => 0.11f * (1f - w) + 0.01f, EnergyBatch.Bolt, 0.20f, Rnd(st), k, c.a, c.b);
            }
            for (int i = 0; i < 5; i++) { float v = Fr(i / 5f + t * 1.1f), a = i * 2.4f + Rnd(seed + i); b.Sprite(p + Around(a, 0.55f, 0.1f + v), 0.45f + 0.35f * v, EnergyBatch.FireK, 0.15f + 0.85f * v, Rnd(seed + i), 0.9f * k, c.a, c.b, 0.6f * k, a); }
            for (int i = 0; i < 18; i++) { float v = Fr(Rnd(seed + i * 2f) + t * 0.9f), a = Rnd(seed + i) * TAU + v; b.Spark(p + Around(a, 0.9f * Rnd(seed + i * 7f), 1.8f * v), Up, 0.18f, 0.013f, 1f - k * (1f - v), c); }
            Smoke(b, p, t - 0.1f, dur - 0.1f, seed + 9f, 5, 0.55f, EnergyPal.Dust, 0.45f, 1.1f);
        }

        // ------------------------------------------------------------ появление врага из магии (волны)

        /// <summary>Сколько длится эффект и на какой секунде из круга выходит тело.</summary>
        public const float PortalT = 2.0f, PortalOut = 0.75f;

        /// <summary>
        /// По земле бежит рунный круг и трещины, воздух тянет вниз → земля проваливается, виден горящий колодец → выброс: огонь, волна, столб света, искры → провал стягивается.
        /// size — радиус круга, h — рост врага. Вдали рисуется проще: круг, зарево и столб — их видно через всю карту.
        /// </summary>
        public static void Portal(EnergyBatch b, Vector3 p, float t, float size, float h, float seed, EnergyPal c)
        {
            if (t < 0f || t > PortalT) return;
            float far = (p - b.cam).magnitude, r = size, v = t - PortalOut, sd = Rnd(seed), u = v / 0.6f;
            float gone = 1f - Sm((t - 1.45f) / 0.5f), k = Sm(t / 0.5f) * gone;
            if (far <= 95f) Floor(b, p, 0.02f, r * 1.75f, EnergyBatch.Crack, Cl(0.04f + (v < 0f ? 0f : v / (PortalT - PortalOut)) * 0.96f), 0.2f + sd * 0.6f, 1.1f * Sm(t / 0.35f), c.a, c.b, 0.9f);
            Floor(b, p, 0.04f, r * 1.42f, EnergyBatch.Rune, 1f - k, 0.2f + sd * 0.6f, 1.25f * k, c.a, c.b);
            Floor(b, p, 0.03f, r * 1.9f, EnergyBatch.Glow, 0f, 0f, 0.8f * k, c.b, c.b);
            float open = Sm((t - 0.28f) / 0.42f) * gone;
            if (open > 0.02f && far <= 95f) Floor(b, p, 0.055f, r * 1.12f, EnergyBatch.Void, 1f - open, sd, r * 1.12f, c.a, c.b);
            float ck = v < 0f ? 0.30f * Sm((t - 0.25f) / 0.5f) : P(1f - Cl(v / 0.95f), 1.6f);      // столб света: вспыхивает в миг выхода, тает вверх
            if (ck > 0.01f)
            {
                float H = (h * 1.6f + 5f + Mathf.Min(16f, far * 0.16f)) * (0.6f + 0.4f * Sm(t / PortalOut)), w = Mathf.Max(r, far * 0.022f) * (v < 0f ? 0.34f : 0.72f - 0.40f * Cl(u));
                List<Vector3> col = Line(p + Up * 0.05f, p + Up * H, 3), zig = Line(p + Up * 0.05f, p + Up * (0.05f + H), 10);
                b.Ribbon(col, q => w * 2.3f * (1f - 0.8f * q) + 0.03f, EnergyBatch.Bolt, 0.30f, Rnd(seed + 2f), 0.30f * ck, c.b, c.b);
                b.Ribbon(col, q => w * 1.35f * (1f - 0.7f * q) + 0.03f, EnergyBatch.Beam, 0.12f + 0.55f * (1f - ck), sd, 0.55f * ck, c.a, c.b, 0.35f * ck);
                b.Ribbon(zig, q => w * 0.8f * (1f - 0.75f * q) + 0.02f, EnergyBatch.Bolt, 0.10f + 0.55f * (1f - ck), sd, 0.45f * ck, c.a, c.b, 0.3f * ck);
            }
            if (far > 95f) return;
            float near = far < 45f ? 1f : 0.5f;
            for (int i = 0; i < 7f * near; i++)            // пламя из колодца: до выхода — языки по краю, после — рваный столб вокруг тела
            {
                float q = Fr(i / 7f + t * 1.25f + sd), a = i * 2.399f + sd * 6f, e = Mathf.Min(1f, open * 1.4f) * (1f - Sm((t - 1.25f) / 0.35f));
                if (e < 0.05f) continue;
                b.Sprite(p + Around(a, r * 0.82f, 0.08f + q * h * (v < 0f ? 0.35f : 0.65f)), r * (0.55f + 0.55f * q), EnergyBatch.FireK, 0.12f + 0.86f * q, Rnd(seed + i), 0.95f * e, c.a, c.b, 0.7f * e, a);
            }
            b.Bend(p + Up * (h * 0.45f), h * 1.5f, EnergyBatch.Heat, 1f - k, 0.10f, sd);
            if (t > 0.2f)                                  // две спирали поднимаются вокруг тела
                for (int j = 0; j < 2; j++)
                {
                    List<Vector3> T = New();
                    float hk = h * 1.15f * Sm((t - 0.2f) / 0.9f);
                    for (int i = 0; i <= 18; i++) { float q = i / 18f; T.Add(p + Around(q * 6.5f + j * Pi + t * 5.5f, r * (1f - 0.35f * q), 0.05f + hk * q)); }
                    b.Ribbon(T, q => (0.05f + 0.05f * r) * Sin(Pi * Cl(q * 0.93f + 0.05f)), EnergyBatch.Bolt, 0.15f + 0.7f * (1f - gone), j * 0.37f, k, c.a, c.b);
                }
            float st = Mathf.Floor(t * 14f);
            if (t < 1.25f)
                for (int i = 0; i < 6; i++)                // разряды с края провала
                {
                    if (Rnd(st + i * 7f + seed) > 0.62f) continue;
                    float a = i * TAU / 6f + Rnd(seed + i), e = a + 0.5f + Rnd(st + i) * 0.9f, hh = h * (0.25f + 0.75f * Rnd(st * 1.7f + i)) * Sm(t / 0.6f);
                    b.Ribbon(BoltPath(p + Around(a, r * 1.1f, 0.03f), p + Around(e, r * 0.5f, hh), st + i * 3.1f + seed, 0.20f, 4), q => 0.08f * (1f - 0.8f * q), EnergyBatch.Bolt, 0.08f, Rnd(st + i), 1.1f * k, c.a, c.b);
                }
            if (t < 0.9f && near > 0.9f) Crawl(b, p, t, 0.9f, seed + 3f, 7, r * 2.1f, c, 0.05f);
            if (v < 0f)                                    // искры и пыль по спирали уходят в провал
            {
                for (int i = 0; i < 24f * near; i++)
                {
                    float q = Fr(Rnd(seed + i * 2.3f) + t * 1.5f), a = 1.6f * (1f - q), cs = Cos(a), sn = Sin(a);
                    Vector3 d = Sph(seed + 2f, i);
                    float y = Mathf.Abs(d.y), x = d.x * cs - d.z * sn, z = d.x * sn + d.z * cs;
                    b.Spark(p + new Vector3(x * r * 2.6f * (1f - q), 0.1f + y * h * 0.8f * (1f - q), z * r * 2.6f * (1f - q)), new Vector3(-x, -y * 0.4f, -z).normalized, 0.32f, 0.014f, 1f - q * k, c);
                }
                return;
            }
            if (v < 0.24f)
            {
                Vector3 m = p + Up * (h * 0.30f);
                Star(b, m, (2.4f + 1.4f * v / 0.24f) * r, v / 0.24f, seed, 1.2f, c);
                b.Sprite(m, r * 4.5f, EnergyBatch.Glow, 0f, 0f, 1.1f * (1f - v / 0.24f), c.a, c.b);
            }
            if (v < 0.5f)
            {
                float q = 1f - P(1f - v / 0.5f, 2.4f);
                Floor(b, p, 0.07f, r * (0.9f + 3.4f * q), EnergyBatch.Ring, v / 0.5f, sd, 1.1f, c.a, c.b, 0.5f);
                b.Bend(p + Up * (h * 0.3f), r * (2f + 7f * q), EnergyBatch.Wave, v / 0.5f, 0.15f);
                Dust(b, p, r * (0.9f + 2.9f * q), v / 0.5f, seed, Mathf.RoundToInt(14f * near), 0.30f + 0.22f * r, 0.45f);
            }
            Fire(b, p + Up * 0.2f, v, 0.7f, seed + 8f, Mathf.RoundToInt(7f * near), r * 0.95f, c, h * 0.55f, 0.8f);
            Sparks(b, p + Up * 0.1f, Up, v, 0.9f, seed + 9f, Mathf.RoundToInt(26f * near), 4.5f + h * 1.5f, c, 0.55f, 9f, 0.018f);
            Embers(b, p + Up * 0.2f, v, PortalT - PortalOut, seed + 15f, Mathf.RoundToInt(12f * near), r * 1.1f, c, h * 0.7f);
        }

        // ------------------------------------------------------------ лечение

        /// <summary>Рунный круг, водоворот света, занавес из лучей, спирали, гранёные плюсы.</summary>
        public static void Heal(EnergyBatch b, Vector3 p, float t, float k, float R, float H, EnergyPal c)
        {
            if (k <= 0.01f) return;
            float pl = 0.8f + 0.2f * Sin(t * 5f), wv = Fr(t * 0.7f);
            Floor(b, p, 0.03f, R, EnergyBatch.Rune, 1f - k, 0.4f, 0.85f * k, c.a, c.b);
            Floor(b, p, 0.02f, R * 1.35f, EnergyBatch.Glow, 0f, 0f, 0.45f * k * pl, c.b, c.b);
            Floor(b, p, 0.04f, R * 0.62f, EnergyBatch.Swirl, 1f - 0.55f * k, 0.6f, 0.6f, c.a, c.b);
            Floor(b, p, 0.05f, R * (0.3f + 1.25f * wv), EnergyBatch.Ring, 0.35f + 0.65f * wv, 0.2f, 0.75f * k, c.a, c.b, 0.4f);
            b.Sprite(p + Up * (H * 0.45f), R * 2.3f, EnergyBatch.Glow, 0f, 0f, 0.34f * k * pl, c.b, c.b);
            for (int j = 0; j < 7; j++)
            {
                Vector3 q = p + Around(j * TAU / 7f + t * 0.35f, R * 0.88f, 0.03f);
                b.Ribbon(Line(q, q + Up * (H * (0.65f + 0.35f * Sin(t * 1.7f + j * 2.1f))), 2), u => 0.20f * (1f - 0.8f * u), EnergyBatch.Beam, 0.30f, j * 0.13f, 0.42f * k, c.a, c.b);
            }
            for (int j = 0; j < 3; j++)
            {
                List<Vector3> T = New();
                for (int i = 0; i <= 26; i++) { float q = i / 26f; T.Add(p + Around(q * 5.2f + j * TAU / 3f + t * 1.5f, R * 0.93f * (1f - 0.62f * q), 0.05f + H * P(q, 1.15f))); }
                b.Ribbon(T, q => 0.15f * Sin(Pi * Cl(q * 0.93f + 0.05f)), EnergyBatch.Bolt, 0.15f, j * 0.29f, 0.95f * k, c.a, c.b);
            }
            for (int i = 0; i < 16; i++)
            {
                float u = Fr(Rnd(i * 3.3f) + t * (0.38f + 0.14f * Rnd(i))), z = Sin(Pi * u);
                b.Sprite(p + Around(Rnd(i * 5.7f) * TAU + t * 0.5f, R * (0.25f + 0.65f * Rnd(i * 1.9f)), 0.15f + H * 1.05f * u), (0.20f + 0.17f * Rnd(i * 7.7f)) * (0.6f + 0.4f * z), EnergyBatch.Plus, 1f - z * k, 0f, 1.2f, c.a, c.b, 0f, 0.18f * Sin(t * 2f + i));
            }
            for (int i = 0; i < 24; i++)
            {
                float u = Fr(Rnd(i * 4.1f) + t * 0.8f);
                b.Spark(p + Around(Rnd(i * 2.2f) * TAU + u * 0.8f, R * 0.95f * Mathf.Sqrt(Rnd(i * 6.1f)), H * 1.1f * u), Up, 0.22f, 0.012f, 1f - Sin(Pi * u) * k, c);
            }
        }

        /// <summary>Луч лечения от мага к раненому: два жгута, по ним плывут плюсы.</summary>
        public static void HealLink(EnergyBatch b, Vector3 from, Vector3 to, float t, float k, float seed, EnergyPal c)
        {
            Vector3 d = to - from, x, y;
            float l = d.magnitude;
            if (l < 0.1f || k <= 0.01f) return;
            EnergyBatch.Basis(d / l, out x, out y);
            List<Vector3> L = New(), Q = New();
            for (int i = 0; i <= 18; i++)
            {
                float q = i / 18f, w = Sin(Pi * q) * 0.22f, an = q * 7f - t * 8f + seed;
                Vector3 m = from + d * q + y * (Sin(Pi * q) * l * 0.06f);
                L.Add(m + x * (Cos(an) * w) + y * (Sin(an) * w));
                Q.Add(m - x * (Cos(an) * w * 0.7f) - y * (Sin(an) * w * 0.7f));
            }
            b.Ribbon(L, q => 0.13f, EnergyBatch.Beam, 0.05f, Rnd(seed), 0.9f * k, c.a, c.b);
            b.Ribbon(Q, q => 0.07f, EnergyBatch.Bolt, 0.12f, Rnd(seed + 1f), 0.8f * k, c.a, c.b);
            b.Sprite(to, 1.4f + 0.2f * Sin(t * 9f), EnergyBatch.Glow, 0f, 0f, 0.55f * k, c.a, c.b);
            b.Sprite(from, 0.7f, EnergyBatch.Glow, 0f, 0f, 0.8f * k, c.a, c.b);
            for (int i = 0; i < 5; i++)
            {
                float n = Fr(i / 5f + t * 0.9f) * 18f;
                int j = Mathf.Min(17, Mathf.FloorToInt(n));
                b.Sprite(Vector3.Lerp(L[j], L[j + 1], n - j), 0.26f, EnergyBatch.Plus, 0.15f, 0f, k, c.a, c.b);
            }
        }

        // ------------------------------------------------------------ кулак мага, запуск и разрыв

        public static void Fist(EnergyBatch b, Vector3[] tris, Func<Vector3, Vector3> f, Vector3 p, Vector3 dir, float t, float size, List<Vector3> hist, EnergyPal c)
        {
            Vector3 x, y;
            EnergyBatch.Basis(dir, out x, out y);
            float st = Mathf.Floor(t * 24f), w = Fr(t * 2.6f);
            if (hist.Count > 2)
            {
                for (int j = 0; j < 5; j++)
                {
                    float a = j * TAU / 5f + 0.3f, r = size * 0.42f;
                    List<Vector3> T = New();
                    for (int i = 0; i < hist.Count; i++) { float q = i / (float)(hist.Count - 1); T.Add(hist[i] + (x * Cos(a + q * 1.6f) + y * Sin(a + q * 1.6f)) * (r * (1f - 0.6f * q))); }
                    b.Ribbon(T, q => size * 0.19f * (1f - q), EnergyBatch.Bolt, 0.24f, j * 0.21f, 0.9f, c.a, c.b);
                }
                for (int i = 0; i < 7; i++)
                {
                    float u = Fr(i / 7f + t * 2.3f), n = u * (hist.Count - 1);
                    int j = Mathf.Min(hist.Count - 2, Mathf.FloorToInt(n));
                    b.Sprite(Vector3.Lerp(hist[j], hist[j + 1], n - j) + Sph(3f, i) * (size * 0.22f), size * (1.15f + 0.5f * u), EnergyBatch.FireK, 0.16f + 0.82f * u, Rnd(i * 3.1f), 0.85f, c.a, c.b, 0.4f, i * 1.9f + t);
                }
            }
            b.Sprite(p, size * 3.6f, EnergyBatch.Glow, 0f, 0f, 0.6f, c.a, c.b);
            b.Streak(p, size * 2.4f, size * 0.35f, 0.2f, 0.8f, c);
            b.Bend(p, size * 3.4f, EnergyBatch.Lens, 0f, 0.22f);
            b.Body(tris, f, EnergyBatch.Crystal, 0f, 0.3f, 0.70f, c.a, c.b, 0.35f, false, p);
            b.Decal(p + dir * (size * (0.9f - 1.6f * w)), size * (0.75f + 1.1f * w), EnergyBatch.Ring, 0.25f + 0.75f * w, 0.4f, 0.8f, c.a, c.b, 0.8f, dir);
            for (int i = 0; i < 6; i++)
                if (Rnd(st + i) < 0.65f)
                    b.Ribbon(BoltPath(p + Sph(st, i) * (size * 0.5f), p + Sph(st + 5f, i) * (size * 1.25f), st + i, 0.3f, 3), q => 0.072f * size * (1f - q) + 0.004f, EnergyBatch.Bolt, 0.1f, Rnd(st + i), 1.05f, c.a, c.b);
            for (int i = 0; i < 18; i++)
            {
                float u = Fr(Rnd(i * 2.7f) + t * 2.1f);
                b.Spark(p - dir * (size * 3.6f * u) + Sph(9f, i) * (size * (0.3f + 0.6f * u)), dir, 0.28f * (1f - u), 0.014f, u, c);
            }
        }

        /// <summary>Запуск или разрыв: вспышка, кольцо поперёк полёта, огонь, искры.</summary>
        public static void Burst(EnergyBatch b, Vector3 p, Vector3 dir, float t, float r, float seed, EnergyPal c)
        {
            if (t < 0f || t > 0.55f) return;
            if (t < 0.2f)
            {
                float k = t / 0.2f;
                Star(b, p, r * (1.6f + k), k, seed, 1.25f, c);
                b.Sprite(p, r * 3.2f, EnergyBatch.Glow, 0f, 0f, 0.8f * (1f - k), c.a, c.b);
                b.Bend(p, r * (1.2f + 4.6f * k), EnergyBatch.Wave, k, 0.13f);
            }
            if (t < 0.4f) b.Decal(p, r * (0.4f + 4.4f * (1f - P(1f - t / 0.4f, 2.4f))), EnergyBatch.Ring, t / 0.4f, Rnd(seed), 1.05f, c.a, c.b, 0.2f, dir);
            Fire(b, p, t, 0.45f, seed + 2f, 5, r * 0.85f, c, r * 0.4f, 0.6f);
            Sparks(b, p, dir, t, 0.55f, seed, 24, 6f * Mathf.Sqrt(r), c, 1f, 6f);
        }

        // ------------------------------------------------------------ удар об пол, дуло, сопло

        /// <summary>Удар об пол: трещины, вал пыли до R за dur секунд, огонь из щелей, камешки. Живёт dur + 1,1 с. own — удар самого героя: без вспышки и клубов у камеры.</summary>
        public static void Slam(EnergyBatch b, Vector3 p, float t, float R, float dur, float seed, EnergyPal c, float size = 1f, bool own = false)
        {
            if (t < 0f || t > dur + 1.1f) return;
            float u = t / dur;
            Floor(b, p, 0.02f, 2.6f * size, EnergyBatch.Crack, Cl(t / (dur + 0.9f)), 0.25f + Rnd(seed) * 0.4f, 1f, c.a, c.b, 0.9f);
            Floor(b, p, 0.03f, 3f * size, EnergyBatch.Glow, 0f, 0f, 0.8f * P(1f - Cl(t / 0.8f), 2f), c.b, c.b);
            if (u < 1f)
            {
                float r = Mathf.Max(0.3f, R * u);
                Floor(b, p, 0.05f, r / 0.86f, EnergyBatch.Ring, u * u, Rnd(seed), 1.35f, c.a, c.b, Cl(r / 5f));
                Dust(b, p, r * 0.97f, u, seed, Mathf.RoundToInt(Mathf.Clamp(R * 3.6f, 16f, 40f)), 0.52f * size, 0.62f);
                if (!own) Dust(b, p, r * 0.62f, Cl(u * 1.15f), seed + 3f, Mathf.RoundToInt(Mathf.Clamp(R * 2f, 10f, 22f)), 0.42f * size, 0.45f);
                b.Bend(p + Up * (0.4f * size), 2f * r + 1.2f, EnergyBatch.Wave, u, 0.10f);
            }
            if (t < 0.26f && !own)
            {
                float k = t / 0.26f;
                Star(b, p + Up * 0.35f, (3.1f + 1.5f * k) * size, k, seed, 1.35f, c);
                b.Sprite(p + Up * 0.3f, 5.5f * size, EnergyBatch.Glow, 0f, 0f, 1.4f * (1f - k), c.a, c.b);
            }
            if (!own) Fire(b, p + Up * 0.1f, t, 0.6f, seed + 77f, 7, 1.15f * size, c, 1.3f * size);
            for (int i = 0; i < 7; i++)                    // пламя вырывается из трещин
            {
                float a = i / 7f * TAU + Rnd(seed + i) * 0.7f, l = (0.5f + 1.2f * Rnd(seed + i * 3f)) * size * (own ? 1.8f : 1f), q = Cl((t - 0.05f * i * Rnd(seed + i * 5f)) / 0.55f);
                if (q > 0f && q < 1f) b.Sprite(p + Around(a, l, (0.12f + 0.75f * q) * size), (0.55f + 0.6f * q) * size, EnergyBatch.FireK, 0.10f + 0.90f * q, Rnd(seed + i), 0.95f, c.a, c.b, 0.8f, (Rnd(i) - 0.5f) * 1.5f);
            }
            if (t < 1.1f)
                for (int i = 0; i < 16; i++)               // камешки
                {
                    Vector3 d = (Sph(seed + 41f, i) + Up * 1.3f).normalized, q = p + d * ((3.2f + 4.2f * Rnd(seed + i * 2.2f)) * Mathf.Sqrt(size) * t) - Up * (6.5f * t * t);
                    if (q.y < p.y) continue;
                    float z = (0.035f + 0.055f * Rnd(seed + i * 3.9f)) * size, a = t * (6f + 9f * Rnd(seed + i)), cs = Cos(a), sn = Sin(a);
                    b.Body(Octa, x => q + new Vector3((x.x * cs - x.y * sn) * z, (x.x * sn + x.y * cs) * z, x.z * z * 1.4f), EnergyBatch.Crystal, 0f, Rnd(i), 0.12f, new Vector3(0.62f, 0.56f, 0.52f), new Vector3(0.24f, 0.21f, 0.20f), 1f, false, q);
                }
            Sparks(b, p + Up * 0.1f, Up, t, 0.9f, seed, 34, 8f * size, c, 0.9f, 12f, 0.021f, p.y);
            Embers(b, p + Up * 0.1f, t, 1.3f, seed + 13f, 12, 1.5f * size, c, 1.3f);
            if (!own) Smoke(b, p, t, 1.5f, seed + 3f, 11, 1.05f * size, EnergyPal.Dust, 0.62f, 2f);
        }

        /// <summary>Вспышка у дула: ядро, блик, струя пламени и языки вперёд. near > 0 — вид от первого лица: ядро рисуется ближе к камере,
        /// поверх стволов (у рук и миниганов своя глубина, иначе они его закрывают).</summary>
        public static void Muzzle(EnergyBatch b, Vector3 p, Vector3 dir, float seed, float size, EnergyPal c, float near = 0f)
        {
            Vector3 x, y;
            EnergyBatch.Basis(dir, out x, out y);
            Vector3 v = p - b.cam;
            float z = Mathf.Abs(Vector3.Dot(v, Vector3.Cross(b.right, b.up))), k = near > 0f && z > near ? near / z : 1f;
            Vector3 core = b.cam + v * k;
            if (near > 0f) { b.Lit(p + dir * 0.6f, 1.6f + 1.5f * size, 1f, c.b); b.dark = true; }
            b.Sprite(core, 0.95f * size * k, EnergyBatch.Glow, 0f, 0f, 0.60f, c.a, c.b);
            b.Sprite(core + dir * (0.03f * size * k), (0.46f + 0.22f * Rnd(seed)) * size * k, EnergyBatch.Flash, 0.05f, Rnd(seed), 1.3f, c.a, c.b, 0f, seed * 7f);
            b.Streak(core, 0.62f * size * k, 0.085f * size * k, 0f, 0.8f, c);
            for (int i = 0; i < 3; i++)
            {
                float q = (i + 0.4f) / 3f;
                b.Sprite(p + dir * ((0.10f + 0.36f * q) * size), (0.30f + 0.10f * i) * size * (0.8f + 0.4f * Rnd(seed + i * 3f)), EnergyBatch.FireK, 0.04f + 0.16f * i, Rnd(seed + i * 5f), 1f, c.a, c.b, 0.25f, seed * 5f + i * 2f);
            }
            for (int i = 0; i < 5; i++)
            {
                float a = i * TAU / 5f + Rnd(seed) * 6f, l = (i > 0 ? 0.17f + 0.17f * Rnd(seed + i) : 0.46f) * size, o = i > 0 ? 0.75f : 0f;
                Vector3 d = (dir + (x * Cos(a) + y * Sin(a)) * o).normalized;
                b.Ribbon(Line(p, p + d * l, 3), q => 0.090f * size * (1f - q) * (0.4f + 1.6f * q) + 0.004f, EnergyBatch.Bolt, 0.05f, Rnd(seed + i), 1.05f, c.a, c.b);
            }
            b.dark = false;
        }

        /// <summary>Дымок из ствола после выстрела: тонкая струйка, которая закручивается и тает.</summary>
        public static void Wisp(EnergyBatch b, Vector3 p, float t, float dur, float seed, float size = 1f)
        {
            if (t < 0f || t > dur) return;
            float k = t / dur;
            for (int i = 0; i < 4; i++)
            {
                float q = i / 4f, u = Cl(k * 1.4f - q * 0.4f);
                if (u <= 0f) continue;
                b.Sprite(p + new Vector3(0.05f * size * Sin(u * 5f + i + seed), (0.02f + 0.28f * u + 0.05f * i) * size, 0.05f * size * Cos(u * 4f + i * 2f + seed)), (0.05f + 0.20f * u) * size, EnergyBatch.Smoke, 0.15f + 0.80f * k, Rnd(seed + i), 0f, EnergyPal.Dust.a, EnergyPal.Dust.b, 0.30f * (1f - k), i);
            }
        }

        public static float TracerT(float l, float speed = 220f) { return Mathf.Min(0.45f, l / speed + 0.16f); }

        /// <summary>Трасса выстрела: яркая голова с бликом и раскалённый след, который распадается.</summary>
        public static void Tracer(EnergyBatch b, Vector3 a, Vector3 to, float t, EnergyPal c, float size, float speed, float seed)
        {
            float l = (to - a).magnitude;
            if (l < 0.3f) return;
            Vector3 d = (to - a) / l;
            float q = Mathf.Min(l, t * speed), T = Mathf.Min(q, 6f * size + 2f), k = Cl((t - l / speed) / 0.16f), f = Mathf.Min(1f, t * 5.5f);
            Vector3 h = a + d * q;
            if (q < l) { b.Sprite(h, 0.55f * size, EnergyBatch.Glow, 0f, 0f, 1.1f, c.a, c.b); b.Streak(h, 0.7f * size, 0.08f * size, 0f, 0.7f, c); }
            if (k < 1f) b.Spark(h, d, T, 0.055f * size, k, c, 1.4f);
            b.Ribbon(Line(a, h, 3), u => 0.050f * size * (1f - 0.4f * f), EnergyBatch.Beam, 0.12f + 0.88f * f, Rnd(seed), 0.75f * (1f - f * f), c.a, c.b);
        }

        public const float HitT = 0.75f;

        /// <summary>Пуля в стену: искры, вспышка, раскалённая точка и пыль.</summary>
        public static void HitWall(EnergyBatch b, Vector3 p, Vector3 n, float t, EnergyPal c, float size, float seed)
        {
            if (t < 0f || t > HitT) return;
            Vector3 m = p + n * 0.05f;
            if (t < 0.12f) b.Sprite(m, (0.55f + 2.5f * t) * size, EnergyBatch.Flash, t / 0.12f, Rnd(seed), 1.15f, c.a, c.b, 0f, seed);
            b.Decal(p + n * 0.012f, 0.17f * size, EnergyBatch.Glow, 0f, 0f, 1.8f * P(1f - t / HitT, 2f), c.a, c.b, 0f, n);
            Sparks(b, p, n, t, 0.42f, seed, 9, 5.5f * size, c, 0.9f, 14f, 0.011f);
            if (t >= 0.6f) return;
            float k = t / 0.6f;
            for (int i = 0; i < 2; i++) b.Sprite(m + n * ((0.10f + 0.50f * k * (1f + i * 0.6f)) * size), (0.22f + 0.55f * k) * size * (1f + 0.3f * i), EnergyBatch.Smoke, 0.08f + 0.85f * k, Rnd(seed + i), 0f, EnergyPal.Dust.a, EnergyPal.Dust.b, 0.5f * Mathf.Min(1f, k * 8f), i + seed);
        }

        // ------------------------------------------------------------ плазменная пушка

        /// <summary>Летящий шар плазмы. k — размер (1 — радиус 0,75 м), dir — куда летит.</summary>
        public static void Plasma(EnergyBatch b, Vector3 p, Vector3 dir, float t, float k, float seed, EnergyPal c)
        {
            float st = Mathf.Floor(t * 22f), r = 0.75f * k;
            Vector3 x, y;
            EnergyBatch.Basis(dir, out x, out y);
            for (int i = 0; i < 12; i++) { float u = Fr(i / 12f + t * 1.7f), o = r * 0.35f * (1f - u); b.Sprite(p + x * (Cos(i * 2.4f) * o) + y * (Sin(i * 2.4f) * o) - dir * (r * 6.2f * u), r * (1.75f - 0.6f * u), EnergyBatch.FireK, 0.10f + 0.88f * u, Rnd(seed + i), 1f, c.a, c.b, 0.6f, i * 2.1f); }
            for (int j = 0; j < 4; j++)
            {
                List<Vector3> T = New();
                for (int i = 0; i <= 14; i++) { float q = i / 14f, a = q * 5f + j * TAU / 4f - t * 11f, o = r * (0.95f - 0.5f * q); T.Add(p + x * (Cos(a) * o) + y * (Sin(a) * o) - dir * (r * 5.5f * q)); }
                b.Ribbon(T, q => 0.13f * k * (1f - q), EnergyBatch.Bolt, 0.22f, j * 0.3f, 0.9f, c.a, c.b);
            }
            b.Sprite(p, r * 6.4f, EnergyBatch.Glow, 0f, 0f, 1f, c.a, c.b);
            b.Sprite(p, r * 2.9f * (1f + 0.04f * Sin(t * 31f)), EnergyBatch.Plasma, 0f, Rnd(seed), 1.35f, c.a, c.b, 0.95f, t);
            b.Sprite(p, r * 1.5f, EnergyBatch.Glow, 0f, 0f, 1.3f, White, c.a);
            b.Streak(p, r * 4.6f, r * 0.45f, 0f, 1f, c);
            b.Bend(p, r * 5.2f, EnergyBatch.Lens, 0f, 0.42f);
            for (int i = 0; i < 7; i++)
                if (Rnd(st + i * 3f) < 0.7f)
                    b.Ribbon(BoltPath(p + Sph(st, i) * (r * 0.8f), p + Sph(st + 2f, i) * (r * (1.5f + 1.1f * Rnd(st + i))), st + i, 0.30f, 4), q => 0.075f * k * (1f - q) + 0.005f, EnergyBatch.Bolt, 0.06f, Rnd(st + i), 1.15f, c.a, c.b);
            for (int i = 0; i < 26; i++) { float u = Fr(Rnd(seed + i * 1.9f) + t * 1.6f); b.Spark(p - dir * (r * 7f * u) + Sph(seed, i) * (r * (0.7f + 0.7f * u)), dir, 0.55f * k * (1f - u), 0.022f * k, u, c); }
        }

        /// <summary>Сколько секунд гаснет луч копья.</summary>
        public const float LanceT = 1.0f;

        /// <summary>Луч копья: толстый белый стержень, витки, облако ионов.</summary>
        public static void Lance(EnergyBatch b, Vector3 a, Vector3 to, float t, float seed, EnergyPal c)
        {
            if (t < 0f || t > LanceT) return;
            float l = (to - a).magnitude, k = t / LanceT;
            if (l < 0.1f) return;
            Vector3 d = (to - a) / l, x, y;
            EnergyBatch.Basis(d, out x, out y);
            int n = Mathf.Clamp(Mathf.CeilToInt(l / 1.6f), 2, 60);
            List<Vector3> L = Line(a, to, 12);
            b.Ribbon(L, q => 1.5f * (1f - k), EnergyBatch.Bolt, 0.3f + 0.7f * k, Rnd(seed + 1f), 0.40f * (1f - k), c.b, c.b);
            if (k < 0.75f) b.Ribbon(L, q => 0.62f * P(1f - k / 0.75f, 0.7f), EnergyBatch.Beam, P(k / 0.75f, 1.6f) * 0.95f, Rnd(seed), 1.6f, c.a, c.b, 0.4f);
            if (t < 0.16f) b.Ribbon(L, q => 0.16f * (1f - t / 0.16f), EnergyBatch.Beam, 0f, 0.2f, 3f, White, c.a);
            for (int j = 0; j < 2; j++)
            {
                List<Vector3> H = New();
                for (int i = 0; i <= n; i++) { float q = i / (float)n, an = q * l * 0.9f + j * Pi - t * 9f, r = 0.28f + 0.75f * k; H.Add(a + d * (l * q) + x * (Cos(an) * r) + y * (Sin(an) * r)); }
                b.Ribbon(H, q => 0.075f * (1f - k), EnergyBatch.Bolt, 0.12f + 0.85f * k, j * 0.4f, 1f, c.a, c.b);
            }
            for (int i = 0; i < 4; i++) { float q = 1.2f + i * 2.6f; if (q < l) b.Decal(a + d * (q + 5f * t), 0.35f + (1.3f - 0.2f * i) * k, EnergyBatch.Ring, k, i * 0.3f, 1f, c.a, c.b, 0.6f, d); }      // кольца у ствола
            for (int i = 0; i < 30; i++) b.Sprite(a + d * (l * Rnd(seed + i * 3.3f) * (i < 12 ? 0.25f : 1f)) + Sph(seed + 4f, i) * (0.10f + 0.9f * k), 0.12f * (1f - k), EnergyBatch.Glow, 0f, 0f, 1.3f * (1f - k), c.a, c.b);
            if (t < 0.5f) for (int i = 0; i < 5; i++) b.Bend(a + d * Mathf.Min(l, 1.5f + i * i * 1.4f), 1.6f + i * 0.7f, EnergyBatch.Heat, t / 0.5f, 0.16f, i * 0.2f);
        }

        /// <summary>След винтовки: тонкая белая нить, вокруг зелёный свет, вдоль неё расходятся кольца сжатого воздуха, потом нить рвётся на искры; t 0…RailT.</summary>
        public const float RailT = 0.95f;
        public static void Rail(EnergyBatch b, Vector3 a, Vector3 to, float t, float seed, EnergyPal c)
        {
            if (t < 0f || t > RailT) return;
            float l = (to - a).magnitude, k = t / RailT;
            if (l < 0.3f) return;
            Vector3 d = (to - a) / l, x, y;
            EnergyBatch.Basis(d, out x, out y);
            List<Vector3> L = Line(a, to, 12);
            if (t < 0.14f) b.Ribbon(L, q => 0.13f * (1f - t / 0.14f), EnergyBatch.Beam, 0f, 0.2f, 3f, White, c.a);
            if (t < 0.5f) b.Ribbon(L, q => 0.34f * P(1f - t / 0.5f, 0.8f), EnergyBatch.Beam, P(t / 0.5f, 1.5f) * 0.92f, Rnd(seed), 1.25f, c.a, c.b, 0.3f);
            b.Ribbon(L, q => 0.80f * (1f - k), EnergyBatch.Bolt, 0.42f + 0.58f * k, Rnd(seed + 1f), 0.30f * (1f - k), c.b, c.b);
            int n = Mathf.Min(48, Mathf.CeilToInt(l / 1.2f));
            List<Vector3> H = New();
            for (int i = 0; i <= n; i++)
            {
                float q = i / (float)n, w = 0.16f * Sm(t / 0.5f) * Mathf.Min(1f, q * l * 0.4f);
                H.Add(a + d * (l * q) + x * (w * Sin(q * l * 1.9f + seed) + 0.5f * w * Sin(q * l * 4.3f + seed * 2f)) + y * (w * Cos(q * l * 1.6f + seed * 3f)));
            }
            b.Ribbon(H, q => 0.050f * (1f - k * k), EnergyBatch.Bolt, 0.10f + 0.88f * k, Rnd(seed + 3f), 1.35f, c.a, c.b);
            for (int i = 0; i < 9; i++)                                   // кольца сжатого воздуха
            {
                float q = 1.1f + i * 1.5f + i * i * 0.62f, u = Cl((t - 0.012f * i) / (0.34f + 0.03f * i));
                if (q > l || u <= 0f || u >= 1f) continue;
                b.Decal(a + d * q, 0.10f + (0.75f + 0.05f * i) * P(u, 0.6f), EnergyBatch.Ring, 0.15f + 0.85f * u, i * 0.3f, 0.95f * (1f - u), c.a, c.b, 0.35f, d);
            }
            for (int i = 0; i < 34; i++)
            {
                float q = l * (i < 14 ? 0.22f : 1f) * Rnd(seed + i * 3.3f), u = Cl(t / (0.35f + 0.6f * Rnd(seed + i)));
                if (u >= 1f) continue;
                Vector3 o = Sph(seed + 4f, i);
                b.Spark(a + d * q + o * (0.05f + 0.55f * u), (d + o * 0.5f).normalized, 0.30f * (1f - 0.6f * u), 0.012f, u, c, 1.2f);
            }
            if (t < 0.45f) for (int i = 0; i < 5; i++) b.Bend(a + d * Mathf.Min(l, 1.2f + i * i * 1.5f), 1.1f + i * 0.6f, EnergyBatch.Heat, t / 0.45f, 0.15f, i * 0.2f);
        }

        /// <summary>Пуля винтовки в голову: звезда на входе, кольцо поперёк полёта и конус осколков света навылет; d — куда летела.</summary>
        public const float PierceT = 0.42f;
        public static void Pierce(EnergyBatch b, Vector3 p, Vector3 d, float t, float size, EnergyPal c, float seed)
        {
            if (t < 0f || t > PierceT) return;
            float k = t / PierceT;
            Vector3 x, y;
            EnergyBatch.Basis(d, out x, out y);
            size *= Mathf.Clamp((p - b.cam).magnitude / 9f, 0.12f, 1f);      // вплотную вспышка маленькая: не слепит
            if (t < 0.12f)
            {
                float u = t / 0.12f;
                b.Sprite(p, (1.1f + 1.7f * u) * size, EnergyBatch.Flash, u, Rnd(seed), 1.3f, c.a, c.b, 0f, seed);
                b.Streak(p, 2.6f * size * (1f - 0.4f * u), 0.10f * size, u, 1.3f, c);
            }
            b.Sprite(p, 1.3f * size, EnergyBatch.Glow, 0f, 0f, P(1f - k, 3f), c.a, c.b);
            b.Decal(p, (0.20f + 0.85f * P(k, 0.5f)) * size, EnergyBatch.Ring, k, Rnd(seed + 1f), 1f - k, c.a, c.b, 0.45f, d);
            b.Decal(p + d * (0.8f * size), (0.12f + 0.55f * P(k, 0.5f)) * size, EnergyBatch.Ring, k, Rnd(seed + 2f), 0.8f * (1f - k), c.a, c.b, 0.45f, d);
            for (int i = 0; i < 26; i++)
            {
                float a = Rnd(seed + i * 2.1f) * Pi * 2f, r = 0.10f + 0.34f * Rnd(seed + i * 1.7f), v = (9f + 15f * Rnd(seed + i * 3.9f)) * size, u = Cl(t / (0.18f + 0.34f * Rnd(seed + i)));
                if (u >= 1f) continue;
                Vector3 q = (x * (Cos(a) * r) + y * (Sin(a) * r) + d).normalized;
                b.Spark(p + q * (v * t * (1f - 0.45f * u)), q, 0.55f * (1f - u) * size, 0.018f * size, u, c, 1.3f);
            }
            if (t < 0.3f) b.Bend(p + d * 0.4f, 2.2f * size, EnergyBatch.Wave, t / 0.3f, 0.22f);
        }

        /// <summary>Колодец: чёрная дыра. Диск вокруг неё, загнутый свет, всё падает внутрь. k — раскрылся ли, R — откуда тянет.</summary>
        public static void Well(EnergyBatch b, Vector3 p, float t, float k, float R, float seed, EnergyPal c)
        {
            if (k <= 0.01f) return;
            float st = Mathf.Floor(t * 18f), r = 0.62f * k * (1f + 0.03f * Sin(t * 13f));
            Vector3 n1 = new Vector3(0.35f * Sin(t * 0.7f), 1f, 0.35f * Cos(t * 0.9f)).normalized, x, y, zero = Vector3.zero, R1 = b.right, U1 = b.up;
            EnergyBatch.Basis(n1, out x, out y);
            b.Sprite(p, 7f * k, EnergyBatch.Glow, 0f, 0f, 0.34f, c.b, c.b);
            b.Sprite(p, 5.2f * k, EnergyBatch.Swirl, 0.10f, Rnd(seed), 0.62f, c.a, c.b, 0.95f, -t * 0.8f);
            b.Decal(p, 3f * k, EnergyBatch.Swirl, 0.15f, Rnd(seed + 2f), 0.75f, c.a, c.b, 0.4f, n1);
            b.Sprite(p, r * 4.4f, EnergyBatch.Glow, 0f, 0f, 0.9f, c.a, c.a);
            b.Body(Ico3, q => p + q * r, EnergyBatch.Crystal, 0f, 0f, 0f, zero, zero, 1f, true, p);      // сама дыра чёрная, по краю — загнутый свет
            b.Streak(p, 4.6f * k, 0.22f * k, 0.1f, 0.9f, c);
            List<Vector3> A = New(), B = New();
            for (int i = 0; i <= 40; i++)
            {
                float a = i / 40f * TAU;
                A.Add(p + (R1 * Cos(a) + U1 * Sin(a)) * (r * 1.10f));
                B.Add(p + (x * Cos(a) + y * Sin(a)) * (r * 1.9f));
            }
            b.Ribbon(A, q => 0.11f * k, EnergyBatch.Beam, 0f, Rnd(seed + 5f), 1.7f, c.a, c.b);
            b.Ribbon(B, q => 0.13f * k, EnergyBatch.Beam, 0.05f, Rnd(seed), 1.2f, c.a, c.b);
            b.Bend(p, 6.5f * k, EnergyBatch.Lens, 0f, 0.85f);
            b.Bend(p, 9f * k, EnergyBatch.Twist, 0f, 0.18f);
            for (int i = 0; i < 4; i++) { float u = 1f - Fr(t * 0.9f + i / 4f), q1 = 1.3f + R * 0.50f * u; b.Body(Ico2, q => p + q * q1, EnergyBatch.Shell, 0.35f + 0.63f * u, i * 0.2f, 0.26f * k, c.a, c.b, 0f, true, p); }
            for (int i = 0; i < 44; i++)
            {
                float u = Fr(Rnd(i * 2.7f) + t * (0.7f + 0.5f * Rnd(i * 3.1f))), a = Rnd(i * 1.3f) * 6.28f + u * u * 7f, o = R * 0.85f * P(1f - u, 1.3f) + 0.8f, z = (Rnd(i * 5.1f) - 0.3f) * 3.4f * (1f - u);
                b.Spark(p + Around(a, o, z), new Vector3(-Sin(a) - Cos(a) * 0.8f, -z * 0.2f, Cos(a) - Sin(a) * 0.8f).normalized, 0.5f + 0.6f * u, 0.026f, 1f - u * k, c);
            }
            for (int i = 0; i < 6; i++)
            {
                if (Rnd(st + i * 3f) >= 0.6f) continue;
                Vector3 d = (Sph(st, i) - Up * 0.6f).normalized;
                b.Ribbon(BoltPath(p + d * (1.6f + 2.2f * Rnd(st + i)), p + d * 0.85f, st + i, 0.24f, 4), w => 0.08f * w + 0.01f, EnergyBatch.Bolt, 0.08f, Rnd(st + i), 1.1f * k, c.a, c.b);
            }
        }
    }
}
