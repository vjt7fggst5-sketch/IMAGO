using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Город отвечает на бой: окна лопаются, лампы и вывески гаснут, бочки с топливом взрываются. Между группами врагов бочки за спиной героя
    /// встают на место, в новом бою всё целое. Перенос js/game/city.js.
    /// </summary>
    public class City : MonoBehaviour
    {
        public static City I;
        public const float BarrelHp = 30f, BarrelR = 0.36f, BarrelH = 1.02f, BlastR = 4.8f, BlastD = 105f, HeroD = 24f;

        /// <summary>Бочка с топливом: держит пулю, от сильного удара рвётся сразу, от слабых — сперва свистит.</summary>
        public class Barrel : IDamageable
        {
            public int i;
            public Vector3 p, hole;
            public float yaw, hp, fuse, jet, t, sun = -1f;
            public bool live, holed;
            public BoxCollider box;
            public void TakeHit(Hit h, float mult, bool weak)
            {
                if (!live) return;
                hp -= h.amount;
                Snd.At("barrelhit", p, 0.8f, Random.Range(0.92f, 1.12f));
                hole = h.point; holed = true;
                if (h.amount >= 26f || h.kind == HitKind.Blast || hp <= -20f) City.I.Light(this, 0.05f);
                else if (hp <= 0f) City.I.Light(this, 0.75f);
                else Fx.Sparks(h.point, (h.point - p - Vector3.up * 0.5f).normalized, Ember, 5, 5f);
            }
        }

        class Lamp { public CityProbes.Fixture f; public int i, shot = -1; public float hp; public bool on = true; public Vector3 Mid { get { return (f.lo + f.hi) * 0.5f; } } }
        class Job { public float t; public System.Action f; }
        class Break { public CityWindows.Pane p; public float t; }

        static readonly Color Ember = new Color(1f, 0.6f, 0.25f, 1f);
        const float Cell = 6f;
        readonly Dictionary<int, List<CityWindows.Pane>> paneGrid = new Dictionary<int, List<CityWindows.Pane>>(), clearGrid = new Dictionary<int, List<CityWindows.Pane>>();
        readonly Dictionary<int, List<Lamp>> lampGrid = new Dictionary<int, List<Lamp>>();
        readonly Dictionary<int, List<CityWindows.Pane>> rooms = new Dictionary<int, List<CityWindows.Pane>>();
        readonly List<CityWindows.Pane> nearP = new List<CityWindows.Pane>();
        readonly List<Lamp> nearL = new List<Lamp>();
        readonly HashSet<int> seen = new HashSet<int>();
        readonly List<Break> act = new List<Break>();
        readonly List<Job> later = new List<Job>();
        readonly HashSet<CityWindows.Pane> used = new HashSet<CityWindows.Pane>();
        readonly List<Lamp> dead = new List<Lamp>();
        readonly List<Lamp> lamps = new List<Lamp>();
        public readonly List<Barrel> barrels = new List<Barrel>();
        CityWindows win;
        CityGlass glass;
        CityShards shards;
        bool was;
        Vector3 wasAt;
        int turn;
        Color32[] lampState;
        Texture2D lampTex;
        bool lampDirty;
        int shot;
        float zap = 3f;
        static readonly int LampId = Shader.PropertyToID("_ImagoLamps");

        static int Key(float x, float y, float z) { return (Mathf.FloorToInt(x / Cell) + 512) * 1048576 + (Mathf.FloorToInt(y / Cell) + 512) * 1024 + Mathf.FloorToInt(z / Cell) + 512; }

        static void Put<T>(Dictionary<int, List<T>> g, Vector3 lo, Vector3 hi, T q)
        {
            for (int x = Mathf.FloorToInt(lo.x / Cell); x <= Mathf.FloorToInt(hi.x / Cell); x++)
                for (int y = Mathf.FloorToInt(lo.y / Cell); y <= Mathf.FloorToInt(hi.y / Cell); y++)
                    for (int z = Mathf.FloorToInt(lo.z / Cell); z <= Mathf.FloorToInt(hi.z / Cell); z++)
                    {
                        int k = (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
                        List<T> l;
                        if (!g.TryGetValue(k, out l)) g[k] = l = new List<T>();
                        l.Add(q);
                    }
        }

        // всё, что лежит в клетках вокруг точки (без повторов)
        static void Near<T>(Dictionary<int, List<T>> g, Vector3 p, float r, List<T> into)
        {
            into.Clear();
            for (int x = Mathf.FloorToInt((p.x - r) / Cell); x <= Mathf.FloorToInt((p.x + r) / Cell); x++)
                for (int y = Mathf.FloorToInt((p.y - r) / Cell); y <= Mathf.FloorToInt((p.y + r) / Cell); y++)
                    for (int z = Mathf.FloorToInt((p.z - r) / Cell); z <= Mathf.FloorToInt((p.z + r) / Cell); z++)
                    {
                        List<T> l;
                        if (!g.TryGetValue((x + 512) * 1048576 + (y + 512) * 1024 + z + 512, out l)) continue;
                        for (int i = 0; i < l.Count; i++) if (!into.Contains(l[i])) into.Add(l[i]);
                    }
        }

        public void Build(CityWindows windows, CityGlass clear)
        {
            I = this; win = windows; glass = clear;
            shards = gameObject.AddComponent<CityShards>();
            shards.Build();
            foreach (CityWindows.Pane p in win.Panes)
            {
                if (p == null) continue;
                var a = new Vector3(Mathf.Abs(p.u.x) * p.w * 0.5f + Mathf.Abs(p.v.x) * p.h * 0.5f + 0.3f, Mathf.Abs(p.u.y) * p.w * 0.5f + Mathf.Abs(p.v.y) * p.h * 0.5f + 0.3f, Mathf.Abs(p.u.z) * p.w * 0.5f + Mathf.Abs(p.v.z) * p.h * 0.5f + 0.3f);
                Put(paneGrid, p.c - a, p.c + a, p);
                List<CityWindows.Pane> r;
                if (!rooms.TryGetValue(p.cell, out r)) rooms[p.cell] = r = new List<CityWindows.Pane>();
                r.Add(p);
            }
            foreach (CityWindows.Pane p in glass.Panes)
            {
                if (p == null) continue;
                Vector3 lo = Vector3.Min(Vector3.Min(p.q[0], p.q[1]), Vector3.Min(p.q[2], p.q[3])), hi = Vector3.Max(Vector3.Max(p.q[0], p.q[1]), Vector3.Max(p.q[2], p.q[3]));
                Put(clearGrid, lo - Vector3.one * 0.3f, hi + Vector3.one * 0.3f, p);
            }
            lampState = new Color32[1024];
            for (int i = 0; i < lampState.Length; i++) lampState[i] = new Color32(255, 255, 255, 255);
            lampTex = new Texture2D(1024, 1, TextureFormat.RGBA32, false, true) { name = "IMAGO_Lamps", filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
            lampTex.SetPixels32(lampState); lampTex.Apply(false);
            Shader.SetGlobalTexture(LampId, lampTex);
            for (int i = 0; i < CityProbes.Lights.Length; i++)
            {
                CityProbes.Fixture f = CityProbes.Lights[i];
                var l = new Lamp { f = f, i = i, hp = Strong(f) };
                lamps.Add(l);
                Put(lampGrid, f.lo - Vector3.one * 0.3f, f.hi + Vector3.one * 0.3f, l);
            }
            for (int i = 0; i < CityProbes.Barrels.Length; i++)
            {
                Vector4 q = CityProbes.Barrels[i];
                var b = new Barrel { i = i, p = new Vector3(q.x, q.y, q.z), yaw = q.w };
                var go = new GameObject("Fuel Barrel");
                go.transform.SetParent(transform, false);
                go.transform.SetPositionAndRotation(b.p, Quaternion.Euler(0f, b.yaw, 0f));
                b.box = go.AddComponent<BoxCollider>();
                b.box.center = new Vector3(0f, BarrelH * 0.5f, 0f); b.box.size = new Vector3(BarrelR * 1.72f, BarrelH, BarrelR * 1.72f);
                go.AddComponent<Hitbox>().owner = b;
                barrels.Add(b);
                Stand(b);
            }
            MageWall.RebuildBoxes();
        }

        static float Strong(CityProbes.Fixture f) { return f.k > 0 ? 34f : 9f; }
        void SetLamp(Lamp l, float v) { byte b = (byte)Mathf.RoundToInt(v * 255f); lampState[l.i + 1] = new Color32(b, b, b, 255); lampDirty = true; }
        void Later(float t, System.Action f) { later.Add(new Job { t = t, f = f }); }

        /// <summary>Живые бочки — в список коробок, в которые упирается герой.</summary>
        public static void AddBoxes(List<ArenaBox> to)
        {
            if (I == null) return;
            foreach (Barrel b in I.barrels)
            {
                if (!b.live) continue;
                Quaternion r = Quaternion.Euler(0f, b.yaw, 0f);
                ArenaBox x;
                x.c = b.p + Vector3.up * (BarrelH * 0.5f); x.ax = r * Vector3.right; x.ay = Vector3.up; x.az = r * Vector3.forward;
                x.half = new Vector3(BarrelR * 0.86f, BarrelH * 0.5f, BarrelR * 0.86f); x.flags = ArenaData.NoWallRun;
                to.Add(x);
            }
        }

        // ---------------------------------------------------------------- окна

        void Smash(CityWindows.Pane p, Vector3 at, Vector3 d, float force)
        {
            if (p.broken) return;
            p.broken = true; used.Add(p);
            Vector3 q = at - p.o;
            float x = Mathf.Clamp01(Vector3.Dot(q, p.u) / p.w), y = Mathf.Clamp01(Vector3.Dot(q, p.v) / p.h);
            Vector3 hit = p.o + p.u * (x * p.w) + p.v * (y * p.h), eye = Eye;
            Show(p, 1, x); Show(p, 2, y);
            act.Add(new Break { p = p });
            float area = p.w * p.h, cam = (hit - eye).magnitude;
            Snd.At("window", hit, Mathf.Min(1.1f, 0.55f + area * 0.16f) * (cam > 60f ? 0.6f : 1f), Random.Range(0.92f, 1.12f) * (area > 4f ? 0.9f : 1f), 0.05f);
            if (cam < 90f)
            {
                int n = Mathf.RoundToInt(Mathf.Min(46f, 8f + area * 9f) * (cam > 40f ? 0.5f : 1f));
                float side = Vector3.Dot(d, p.n) > 0f ? 1f : -0.35f, first = 1e9f;
                Vector3 fall = hit;
                for (int i = 0; i < n; i++)
                {
                    Vector3 s = p.o + p.u * (Random.value * p.w) + p.v * (Random.value * p.h), r = s - hit;
                    float l = Mathf.Max(0.001f, r.magnitude), k = force * (2.6f / (0.5f + l));
                    Vector3 v = r / l * (k * 0.6f) + p.n * ((side < 0f && i % 3 != 0 ? 1.1f : 1.6f * side) * (0.5f + Random.value) * (0.6f + k * 0.5f)) + d * (i % 3 == 0 ? 2.2f * force : 0.3f) + Vector3.up * Random.Range(-0.4f, 1f);
                    Vector3 land;
                    float t = shards.Put(s + p.n * 0.05f, v, p.kind == 1 ? Random.Range(0.035f, 0.085f) * (i % 5 != 0 ? 1f : 1.8f) : Random.Range(0.07f, 0.20f) * (i % 4 != 0 ? 1f : 2.1f), out land);      // закалённое стекло машин — мелкой крошкой
                    if (t < first) { first = t; fall = land; }
                }
                if (first < 2.5f) { Vector3 f = fall; Later(first + 0.03f, () => Snd.At("windowfall", f, 0.5f + 0.1f * area, Random.Range(0.9f, 1.15f), 0.06f)); }
            }
            if (!p.clear && (p.st == 1 || p.st == 2) && Random.value < 0.6f * force)                     // в комнате погас свет
                foreach (CityWindows.Pane o in rooms[p.cell])
                {
                    if (!o.lamp) continue;
                    o.lamp = false; used.Add(o); win.Set(o.id, 3, 0.5f);
                    int id = o.id;
                    Later(Random.Range(0.25f, 0.8f), () => win.Set(id, 3, 0f));
                }
        }

        void Show(CityWindows.Pane p, int k, float v) { if (p.clear) glass.Set(p.id, k, v); else win.Set(p.id, k, v); }

        // точка (в плоскости стекла) внутри рамы? стекло бывает косым четырёхугольником
        static bool Inside(CityWindows.Pane p, float x, float y, float pad)
        {
            Vector2 a0 = p.e[1] - p.e[0], b0 = p.e[2] - p.e[0];
            float side = a0.x * b0.y - a0.y * b0.x < 0f ? -1f : 1f;
            for (int i = 0; i < 4; i++)
            {
                Vector2 a = p.e[i], d = p.e[(i + 1) % 4] - a;
                float l = Mathf.Max(1e-5f, d.magnitude);
                if ((d.x * (y - a.y) - d.y * (x - a.x)) / l * side < -pad) return false;
            }
            return true;
        }

        /// <summary>Отрезок o + d·L пробивает прозрачные стёкла: бьются все, что на пути. Пули, стрелы, сам герой в рывке.</summary>
        public static void Through(Vector3 o, Vector3 d, float L, float force, float pad)
        {
            if (I == null) return;
            int last = -1;
            for (float t = 0f; ; t += Cell / 3f)
            {
                Vector3 c = o + d * Mathf.Min(t, L);
                int k = Key(c.x, c.y, c.z);
                List<CityWindows.Pane> l;
                if (k != last && I.clearGrid.TryGetValue(k, out l))
                    for (int i = 0; i < l.Count; i++)
                    {
                        CityWindows.Pane p = l[i];
                        if (p.broken) continue;
                        float s = Vector3.Dot(d, p.n);
                        if (Mathf.Abs(s) < 1e-5f) continue;
                        float at = Vector3.Dot(p.c - o, p.n) / s;
                        if (at < 0f || at > L) continue;
                        Vector3 q = o + d * at, r = q - p.c;
                        if (Inside(p, Vector3.Dot(r, p.u), Vector3.Dot(r, p.v), pad)) I.Smash(p, q, d, force);
                    }
                last = k;
                if (t >= L) break;
            }
        }

        // тело проходит сквозь раму: шар радиусом r вокруг c, скорость v
        void Body(Vector3 c, float r, Vector3 v)
        {
            Near(clearGrid, c, r + 0.2f, nearP);
            for (int i = 0; i < nearP.Count; i++)
            {
                CityWindows.Pane p = nearP[i];
                if (p.broken || p.kind != 0) continue;
                Vector3 q = c - p.c;
                float k = Vector3.Dot(q, p.n);
                if (Mathf.Abs(k) < r && Inside(p, Vector3.Dot(q, p.u), Vector3.Dot(q, p.v), 0.1f)) Smash(p, c - p.n * k, v.sqrMagnitude > 0.25f ? v.normalized : p.n, 0.6f + Mathf.Min(1f, v.magnitude * 0.06f));
            }
        }

        static bool OnPane(CityWindows.Pane p, Vector3 at)
        {
            Vector3 q = at - p.o;
            float d = Vector3.Dot(q, p.n), x = Vector3.Dot(q, p.u), y = Vector3.Dot(q, p.v);
            return Mathf.Abs(d) < 0.62f && x > -0.06f && x < p.w + 0.06f && y > -0.06f && y < p.h + 0.06f;
        }

        // ---------------------------------------------------------------- лампы и вывески

        void Out(Lamp l, Vector3 p)
        {
            if (!l.on) return;
            l.on = false; dead.Add(l); SetLamp(l, 0.5f);
            Later(Random.Range(0.18f, 0.55f), () => SetLamp(l, l.on ? 1f : 0f));
            Color c = l.f.c;
            Snd.At("lampbreak", p, l.f.k > 0 ? 1f : 0.75f, Random.Range(0.9f, 1.15f), 0.05f);
            Fx.Sparks(p, new Vector3(0f, -0.3f, 0f), new Color(Mathf.Min(1f, c.r * 0.6f + 0.45f), Mathf.Min(1f, c.g * 0.6f + 0.45f), Mathf.Min(1f, c.b * 0.6f + 0.45f), 1f), 16, 7f);
            Fx.Sparks(p, Vector3.up, Ember, 10, 5f);
            Gore.Puff(p, 0.12f, 0.8f, new Color(0.34f, 0.33f, 0.35f, 0.4f), 1.1f, Vector3.up * 0.8f);
            if (l.f.k == 0) return;
            foreach (Lamp o in lamps)                                                         // вторая сторона той же вывески
            {
                if (o == l || !o.on || o.f.k != l.f.k || (o.Mid - l.Mid).sqrMagnitude > 0.36f) continue;
                Lamp k = o;
                k.on = false; dead.Add(k); SetLamp(k, 0.5f);
                Later(0.4f, () => SetLamp(k, k.on ? 1f : 0f));
            }
        }

        void Knock(Lamp l, Vector3 p, Vector3 n, float dmg)
        {
            l.shot = shot; l.hp -= dmg;
            if (l.hp <= 0f) { Out(l, p); return; }
            SetLamp(l, 0.5f);
            Later(0.15f, () => { if (l.on) SetLamp(l, 1f); });
            Fx.Sparks(p, n, Ember, 4, 5f);
        }

        static float Away(Lamp l, Vector3 p) { Vector3 q = Vector3.Max(Vector3.Max(l.f.lo - p, p - l.f.hi), Vector3.zero); return q.magnitude; }

        static float Slab(Vector3 o, Vector3 d, Vector3 lo, Vector3 hi, float L, float pad)
        {
            float a = 0f, b = L;
            for (int k = 0; k < 3; k++)
            {
                float ok = k == 0 ? o.x : k == 1 ? o.y : o.z, dk = k == 0 ? d.x : k == 1 ? d.y : d.z, l = (k == 0 ? lo.x : k == 1 ? lo.y : lo.z) - pad, h = (k == 0 ? hi.x : k == 1 ? hi.y : hi.z) + pad;
                if (Mathf.Abs(dk) < 1e-6f) { if (ok < l || ok > h) return -1f; continue; }
                float x = (l - ok) / dk, y = (h - ok) / dk;
                a = Mathf.Max(a, Mathf.Min(x, y)); b = Mathf.Min(b, Mathf.Max(x, y));
            }
            return a <= b ? a : -1f;
        }

        /// <summary>Пуля пролетела последние L метров до точки end: лампы, что были на пути. Плафон её не останавливает.</summary>
        public static void Pass(Vector3 end, Vector3 d, float L, float dmg)
        {
            if (I == null) return;
            I.shot++;
            if (L <= 0f) return;
            Vector3 o = end - d * L;
            Through(o, d, L + 0.25f, dmg > 40f ? 1.2f : 0.8f, 0.04f);
            I.seen.Clear();
            int last = -1;
            for (float t = 0f; ; t += Cell / 3f)
            {
                Vector3 p = o + d * Mathf.Min(t, L);
                int k = Key(p.x, p.y, p.z);
                List<Lamp> l;
                if (k != last && I.lampGrid.TryGetValue(k, out l))
                    for (int i = 0; i < l.Count; i++)
                    {
                        Lamp q = l[i];
                        if (!q.on || !I.seen.Add(q.i)) continue;
                        float a = Slab(o, d, q.f.lo, q.f.hi, L, 0.035f);
                        if (a >= 0f) I.Knock(q, o + d * a, -d, dmg);
                    }
                last = k;
                if (t >= L) break;
            }
        }

        /// <summary>Пуля ушла в небо, но лампу по дороге разобьёт.</summary>
        public static void Sky(Vector3 o, Vector3 d, float dmg) { Pass(o + d * 90f, d, 90f, dmg); }

        /// <summary>Пуля, дробь, диск попали в стену.</summary>
        public static void Impact(Vector3 p, Vector3 n, float dmg, bool heavy, Vector3 d)
        {
            if (I == null) return;
            Near(I.paneGrid, p, 0.4f, I.nearP);
            for (int i = 0; i < I.nearP.Count; i++)
            {
                CityWindows.Pane q = I.nearP[i];
                if (q.broken || !OnPane(q, p) || Vector3.Dot(q.n, n) < 0.6f) continue;
                I.Smash(q, p, d, heavy ? 1.3f : 0.8f);
                break;
            }
            Near(I.clearGrid, p, 0.4f, I.nearP);
            for (int i = 0; i < I.nearP.Count; i++)
            {
                CityWindows.Pane q = I.nearP[i];
                Vector3 r = p - q.c;
                if (!q.broken && Mathf.Abs(Vector3.Dot(r, q.n)) < (q.kind > 0 ? 0.34f : 0.12f) && Inside(q, Vector3.Dot(r, q.u), Vector3.Dot(r, q.v), 0.05f)) I.Smash(q, p, d, 0.8f);
            }
            Near(I.lampGrid, p, 0.3f, I.nearL);
            for (int i = 0; i < I.nearL.Count; i++) { Lamp l = I.nearL[i]; if (l.on && l.shot != I.shot && Away(l, p) < (l.f.k > 0 ? 0.16f : 0.14f)) I.Knock(l, p, n, dmg); }
        }

        /// <summary>Взрыв рядом: волна идёт от середины, окна лопаются одно за другим.</summary>
        public static void Boom(Vector3 p, float R, float dmg)
        {
            if (Casings.I != null) Casings.I.Push(p, R * 1.3f, 5f + Mathf.Min(5f, dmg / 40f));
            if (I == null) return;
            City g = I;
            Near(g.paneGrid, p, R * 1.35f, g.nearP);
            var W = new List<KeyValuePair<float, CityWindows.Pane>>();
            for (int i = 0; i < g.nearP.Count; i++)
            {
                CityWindows.Pane q = g.nearP[i];
                if (q.broken || q.st >= 6 || Vector3.Dot(p - q.o, q.n) < -0.5f) continue;
                float l = (Closest(q, p) - p).magnitude;
                if (l < R * 1.35f) W.Add(new KeyValuePair<float, CityWindows.Pane>(l, q));
            }
            Near(g.clearGrid, p, R * 1.35f, g.nearP);
            for (int i = 0; i < g.nearP.Count; i++)
            {
                CityWindows.Pane q = g.nearP[i];
                if (q.broken) continue;
                float l = (Closest(q, p) - p).magnitude;
                if (l < R * 1.35f) W.Add(new KeyValuePair<float, CityWindows.Pane>(l, q));
            }
            W.Sort((a, b) => a.Key.CompareTo(b.Key));
            for (int i = 0; i < W.Count && i < 16; i++)
            {
                CityWindows.Pane q = W[i].Value;
                float l = W[i].Key;
                Vector3 at = Closest(q, p);
                g.Later(l / 55f, () => g.Smash(q, at, (at - p - q.n * 0.2f).normalized, Mathf.Clamp01(1.25f - 0.7f * l / R) + 0.2f));
            }
            if (dmg > 15f)
            {
                Near(g.lampGrid, p, R, g.nearL);
                for (int i = 0; i < g.nearL.Count; i++)
                {
                    Lamp l = g.nearL[i];
                    if (l.on && Away(l, p) < R * 0.95f) g.Later((l.Mid - p).magnitude / 55f, () => g.Out(l, l.Mid));
                }
            }
            foreach (Barrel b in g.barrels)
            {
                if (!b.live) continue;
                float l = (b.p + Vector3.up * 0.5f - p).magnitude;
                if (l < R * 0.95f + 0.4f && (l < 1.2f || dmg > 15f)) g.Light(b, l < 1f ? 0.05f : Random.Range(0.12f, 0.32f));
            }
        }

        static Vector3 Closest(CityWindows.Pane q, Vector3 p) { Vector3 d = p - q.o; return q.o + q.u * Mathf.Clamp(Vector3.Dot(d, q.u), 0f, q.w) + q.v * Mathf.Clamp(Vector3.Dot(d, q.v), 0f, q.h); }

        // ---------------------------------------------------------------- бочки

        static Vector3 Eye { get { var h = HeroHealth.Instance; return h != null ? h.Eye : Vector3.zero; } }

        void Stand(Barrel b) { b.live = true; b.hp = BarrelHp; b.fuse = b.jet = b.t = 0f; b.holed = false; b.box.enabled = true; }
        void Gone(Barrel b) { b.live = false; b.box.enabled = false; MageWall.RebuildBoxes(); }

        void Light(Barrel b, float t)
        {
            if (!b.live) return;
            if (b.fuse > 0f) { b.fuse = Mathf.Min(b.fuse, t); return; }
            b.fuse = t; b.t = 0f;
            if (t > 0.35f) Snd.At("vent", b.p, 0.8f, 1.35f);
        }

        void Burst(Barrel b)
        {
            if (!b.live) return;
            Gone(b);
            Physics.SyncTransforms();
            Vector3 c = b.p + Vector3.up * 0.55f;
            float s = Random.value * 90f, floor = b.p.y;
            Energy.Play(EnergyFx.BoomT, (B, t) => EnergyFx.Boom(B, c, t, 4.2f, EnergyPal.Ember, s, floor));
            Snd.At("blastbig", c, 0.95f, Random.Range(1.05f, 1.2f));
            Gore.Mark(b.p + Vector3.up * 0.02f, Vector3.up, 3.4f, Gore.Spot.Soot);
            for (int i = 0; i < 4; i++) Gore.Puff(c + new Vector3(Random.Range(-0.8f, 0.8f), Random.Range(0f, 0.8f), Random.Range(-0.8f, 0.8f)), 1.1f, 3.6f, new Color(0.16f, 0.14f, 0.13f, 0.55f), Random.Range(1.2f, 2.2f), new Vector3(Random.Range(-1f, 1f), Random.Range(1.4f, 3f), Random.Range(-1f, 1f)));
            HeroAim.Blast(c, BlastR, BlastD, 0.35f);
            var h = HeroHealth.Instance;
            if (h != null)
            {
                Vector3 v = h.Feet + Vector3.up * 0.9f - c;
                float l = v.magnitude;
                if (!h.Dead && l < BlastR && Enemy.Clear(c, h.Eye))
                {
                    float k = 1f - 0.75f * l / BlastR;
                    h.Damage(HeroD * k, c, 0f);
                    if (h.Motor != null) h.Motor.Knock(v.normalized * (9f * k) + Vector3.up * (5f * k + 2f));
                }
                h.AddShake(0.8f / (1f + l * 0.09f));
            }
            if (Casings.I != null) Casings.I.Eject(Casings.Kind.Hull, c, new Vector3(Random.Range(-2.2f, 2.2f), Random.Range(8f, 11f), Random.Range(-2.2f, 2.2f)), new Vector3(Random.Range(-0.3f, 0.3f), 1f, Random.Range(-0.3f, 0.3f)), 0);
        }

        /// <summary>Новый бой: всё цело.</summary>
        public static void Restore()
        {
            if (I == null) return;
            City g = I;
            g.act.Clear(); g.later.Clear();
            foreach (CityWindows.Pane p in g.used) { p.broken = false; p.lamp = true; g.Show(p, 0, 0f); if (!p.clear) g.win.Set(p.id, 3, 1f); }
            g.was = false;
            g.used.Clear();
            foreach (Lamp l in g.dead) { l.on = true; g.SetLamp(l, 1f); }
            g.dead.Clear();
            foreach (Lamp l in g.lamps) l.hp = Strong(l.f);
            foreach (Barrel b in g.barrels) g.Stand(b);
            g.shards.Clear();
            MageWall.RebuildBoxes();
        }

        /// <summary>Между группами врагов бочки встают на место там, где герой не видит.</summary>
        public static void Refill()
        {
            if (I == null || HeroHealth.Instance == null) return;
            Vector3 eye = Eye, fwd = Camera.main != null ? Camera.main.transform.forward : Vector3.forward;
            foreach (Barrel b in I.barrels)
            {
                if (b.live) continue;
                Vector3 v = b.p - eye;
                if (v.magnitude > 28f && (Vector3.Dot(v, fwd) < 0f || !Enemy.Clear(eye, b.p + Vector3.up * 0.8f))) I.Stand(b);
            }
            MageWall.RebuildBoxes();
        }

        void Update()
        {
            float dt = Time.deltaTime;
            if (dt <= 0f || win == null) return;
            var hero = HeroHealth.Instance;
            if (hero != null && !hero.Dead)                                                    // герой пролетел в окно — стекло вдребезги
            {
                Vector3 at = hero.Feet + Vector3.up * 0.9f, step = at - wasAt;
                float l = step.magnitude;
                if (was && l > 1e-3f && l < 6f) Through(wasAt, step / l, l, 1.1f, 0.25f);
                Body(at, 0.5f, was ? step / dt : Vector3.zero);
                was = true; wasAt = at;
            }
            else was = false;
            turn = (turn + 1) % 3;
            for (int i = turn; i < Enemy.All.Count; i += 3) { Enemy e = Enemy.All[i]; if (e != null && !e.dead && !e.Rising) Body(e.Center, Mathf.Min(1.1f, e.radius * 0.7f), Vector3.zero); }
            for (int i = act.Count - 1; i >= 0; i--)
            {
                Break a = act[i];
                a.t += dt;
                float k = Mathf.Clamp01(a.t / 0.085f);
                Show(a.p, 0, (0.35f + 0.65f * k) * (a.p.n.y > 0.6f ? 0.24f : 1f));                    // лежащее окно под ногами не проваливается: в толстом стекле пробоина
                if (k >= 1f) act.RemoveAt(i);
            }
            for (int i = later.Count - 1; i >= 0; i--)
            {
                if (i >= later.Count) continue;
                Job q = later[i];
                q.t -= dt;
                if (q.t > 0f) continue;
                later.RemoveAt(i);
                q.f();
            }
            for (int i = 0; i < barrels.Count; i++)
            {
                Barrel b = barrels[i];
                if (!b.live || b.fuse <= 0f) continue;
                b.fuse -= dt; b.t += dt; b.jet -= dt;
                if (b.jet <= 0f)                                                              // из дыры бьёт горящая струя
                {
                    b.jet = 0.045f;
                    Vector3 o = b.holed ? b.hole : b.p + Vector3.up * 0.7f, n = (o - b.p - Vector3.up * 0.5f + Vector3.up * 0.3f).normalized;
                    Fx.Sparks(o, n, Ember, 5, 9f);
                    Gore.Puff(o + n * 0.1f, 0.10f, 0.55f, new Color(0.9f, 0.42f, 0.14f, 0.55f), 0.25f, n * 4f);
                }
                if (b.fuse <= 0f) Burst(b);
            }
            if (dead.Count > 0)                                                               // перебитый неон изредка искрит
            {
                zap -= dt;
                if (zap <= 0f)
                {
                    zap = Random.Range(1.4f, 4.5f);
                    Vector3 eye = Eye;
                    nearL.Clear();
                    foreach (Lamp l in dead) if ((l.Mid - eye).magnitude < 26f) nearL.Add(l);
                    if (nearL.Count > 0)
                    {
                        Lamp l = nearL[Random.Range(0, nearL.Count)];
                        var p = new Vector3(Mathf.Lerp(l.f.lo.x, l.f.hi.x, Random.value), Mathf.Lerp(l.f.lo.y, l.f.hi.y, Random.value), Mathf.Lerp(l.f.lo.z, l.f.hi.z, Random.value));
                        Fx.Sparks(p, new Vector3(0f, -0.6f, 0f), new Color(0.8f, 0.9f, 1f, 1f), 9, 5f);
                        Snd.At("spark", p, 0.28f, Random.Range(1.2f, 1.6f));
                    }
                }
            }
        }

        // ---------------------------------------------------------------- картинка бочек

        static readonly int HeatId = Shader.PropertyToID("_Heat"), TimeId = Shader.PropertyToID("_T");
        readonly Matrix4x4[] at = new Matrix4x4[64];
        readonly Vector4[] heat = new Vector4[64];
        MaterialPropertyBlock mpb;
        Material drum;
        GunModel model;

        void LateUpdate()
        {
            CityProbes.Tick(Eye, Time.deltaTime);
            if (lampDirty) { lampDirty = false; lampTex.SetPixels32(lampState); lampTex.Apply(false); }
            if (model == null)
            {
                model = GunModel.Get("bochka");
                if (model == null) return;
                drum = GunModel.Material(1, false, model);
                drum.name = "IMAGO_Barrel"; drum.enableInstancing = true; drum.SetFloat("_Kind", 3f); drum.SetFloat("_Mirror", 1f); drum.SetFloat("_Cull", 0f);
                model.Dress(new[] { drum });
                mpb = new MaterialPropertyBlock();
            }
            int n = 0;
            float time = Time.time;
            foreach (Barrel b in barrels)
            {
                if (!b.live || n >= at.Length) continue;
                if (b.sun < 0f) b.sun = Physics.Raycast(b.p + Vector3.up * 1.15f, Palette.ToSun, 150f, Layers.WorldMask, QueryTriggerInteraction.Ignore) ? 0f : 1f;
                Quaternion r = Quaternion.Euler(0f, b.yaw, 0f);
                at[n] = Matrix4x4.TRS(b.p + r * Vector3.right * (b.fuse > 0f ? 0.012f * Mathf.Sin(time * 90f + b.i) : 0f), r, Vector3.one);
                heat[n++] = new Vector4(b.fuse > 0f ? 0.5f + 0.5f * Mathf.Sin(time * 40f) : 0f, b.sun, 0f, 0f);
            }
            if (n == 0) return;
            drum.SetFloat(TimeId, time);
            mpb.SetVectorArray(HeatId, heat);
            var rp = new RenderParams(drum) { matProps = mpb, shadowCastingMode = ShadowCastingMode.Off, receiveShadows = false, lightProbeUsage = LightProbeUsage.Off };
            Graphics.RenderMeshInstanced(rp, model.mesh, 0, at, n, 0);
        }

        void OnDestroy() { if (I == this) I = null; }
    }

    /// <summary>Осколки стёкол: каждый летит по своей дуге (считает видеокарта, шейдер IMAGO/Shard), ложится плашмя и через несколько секунд исчезает.</summary>
    public class CityShards : MonoBehaviour
    {
        const int Max = 700;
        const float G = 15f, Long = 2.6f;
        readonly List<Vector4> a = new List<Vector4>(), b = new List<Vector4>(), c = new List<Vector4>();
        Mesh mesh;
        Material mat;
        int next;
        float now = 1f;
        bool dirty;
        static readonly int NowId = Shader.PropertyToID("_Now");

        public void Build()
        {
            var v = new Vector3[Max * 3]; var t = new int[Max * 3];
            for (int i = 0; i < Max; i++)
            {
                v[i * 3] = new Vector3(-0.5f, -0.38f, 0f); v[i * 3 + 1] = new Vector3(0.55f, -0.22f, 0f); v[i * 3 + 2] = new Vector3(0.02f, 0.62f, 0f);
                for (int k = 0; k < 3; k++) { t[i * 3 + k] = i * 3 + k; a.Add(Vector4.zero); b.Add(Vector4.zero); c.Add(Vector4.zero); }
            }
            mesh = new Mesh { name = "IMAGO_Shards" };
            mesh.MarkDynamic();
            mesh.vertices = v; mesh.SetUVs(0, a); mesh.SetUVs(1, b); mesh.SetUVs(2, c); mesh.triangles = t;
            mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 4000f);
            var go = new GameObject("Glass Shards");
            go.transform.SetParent(transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            Shader sh = Shader.Find("IMAGO/Shard");
            if (sh == null) { Debug.LogError("IMAGO: не найден шейдер IMAGO/Shard"); mr.enabled = false; return; }
            mr.sharedMaterial = mat = new Material(sh) { name = "IMAGO_Shards" };
            mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false;
        }

        /// <summary>Пустить осколок. Возвращает, через сколько секунд он ляжет, и где.</summary>
        public float Put(Vector3 p, Vector3 v, float size, out Vector3 land)
        {
            const float H = 0.13f;
            float t = 0f;
            Vector3 q = p, n = Vector3.up;
            land = p;
            bool hit = false;
            while (t < Long)
            {
                float t1 = t + H;
                Vector3 w = p + v * t1 + Vector3.down * (G * t1 * t1 * 0.5f), d = w - q;
                float l = d.magnitude;
                RaycastHit r;
                if (l > 1e-4f && Physics.Raycast(q, d / l, out r, l, Layers.WorldMask, QueryTriggerInteraction.Ignore)) { t += H * r.distance / l; n = r.normal; land = r.point; hit = true; break; }
                q = w; t = t1;
            }
            if (!hit) { t = Long; land = q; }
            bool flat = hit && n.y > 0.5f;
            var A = new Vector4(p.x, p.y, p.z, now); var B = new Vector4(v.x, v.y, v.z, t); var C = new Vector4(size, Random.value * 90f, flat ? n.x : 0f, flat ? n.z : 0f);
            for (int k = 0; k < 3; k++) { a[next * 3 + k] = A; b[next * 3 + k] = B; c[next * 3 + k] = C; }
            next = (next + 1) % Max;
            dirty = true;
            return t;
        }

        public void Clear()
        {
            for (int i = 0; i < a.Count; i++) a[i] = b[i] = c[i] = Vector4.zero;
            next = 0; dirty = true;
        }

        void LateUpdate()
        {
            now += Time.deltaTime;
            if (mat != null) mat.SetFloat(NowId, now);
            if (!dirty || mesh == null) return;
            dirty = false;
            mesh.SetUVs(0, a); mesh.SetUVs(1, b); mesh.SetUVs(2, c);
        }
    }
}
