using System.Collections.Generic;
using System.Globalization;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Машины на весу (Двор, стоянка): стоят на откидных площадках, снизу их держат два красных упора; фургон — на крюке крана. Сбил упор — площадка откидывается, машина съезжает с неё, падает и давит тех, кто внизу.
    /// Послушника плющит, крупных тяжело ранит. В одном бою каждая падает один раз. Место, поворот, зажимы — Resources/Arena/arena_hang.txt, сетка — arena_cars.bytes
    /// (клетка 24 м по x — машина, по z — строка: 0 вблизи, 1 издали, 2 упоры, 3 и 4 — свет строк 0 и 1, когда машина уже на земле, 5 — откидная площадка, 6 — машина со среднего расстояния, 7 — она же на земле). Рисует шейдер IMAGO/CarBody.
    /// Перенос js/game/cars.js и js/map/cars.js.
    /// </summary>
    public class HangCars : MonoBehaviour
    {
        public static HangCars I;
        public const float Hp = 30f, BodyPart = 0.30f, BlastPart = 0.8f, Damage = 280f, Speed = 20f, HeroD = 38f, Fall = 32f;
        // откидная площадка: ширина, длина; упор от нижнего конца к верхнему (вверх, наружу); где на ней стоит машина; на каком угле она повисает. Те же числа — PLATE в js/map/hang.js
        const float PlateW = 3.44f, PlateL = 5.95f, ProppedY = 1.56f, ProppedZ = 3.43f, PlateAt = 2.98f, PlateStop = 1.42f;

        /// <summary>Попадание в кузов (part 0) или в зажим (part 1).</summary>
        public class Part : IDamageable
        {
            public Car car;
            public bool clamp;
            public void TakeHit(Hit h, float mult, bool weak)
            {
                Vector3 n = -h.dir;
                Snd.At("barrelhit", h.point, clamp ? 0.75f : 0.5f, clamp ? Random.Range(1.15f, 1.35f) : Random.Range(0.8f, 0.95f));
                Fx.Sparks(h.point, (n + Vector3.up * 0.2f).normalized, Ember, clamp ? 6 : 3, 5f);
                if (!clamp) Gore.Puff(h.point, 0.08f, 0.4f, new Color(0.5f, 0.48f, 0.46f, 0.35f), 0.35f, n);
                I.Hurt(car, h.amount, clamp);
            }
        }

        internal class Dent { public Vector3 p, d; public float k, r; }

        internal class Bit                                              // половинка зажима
        {
            public int side, n;
            public Vector3 p, m, v, w, x, y, z;
            public bool rest;
            public Transform t;
        }

        internal class Glass { public CityWindows.Pane p; public Vector3 c0, u0, v0, n0, o0, c, u, v, n; public Vector3[] q0, q; }

        public class Car
        {
            public int i, kind, state;                         // state: 0 — висит, 1 — падает, 2 — лежит
            public bool hook, tip, warned, ghost, swing;       // tip — ещё стоит на откидывающейся площадке; swing — площадка качается
            public Vector3 p, x, y, z, lp, lx, ly, lz, outd;   // место и оси машины; петля площадки и её оси; куда наружу
            public float th, om, sl, sv;                       // наклон площадки и его скорость; насколько машина сползла и как быстро
            public int knock;
            public Vector3 p0, x0, y0, z0;
            public Vector3[] locks;
            public float hp, lit, shake, t, still, big, scr;
            public Vector3 c, v, w;                            // центр масс, скорость, вращение
            public float cm;
            public Vector3 hitP;
            internal Vector3[] pts;
            internal readonly List<Dent> dents = new List<Dent>();
            internal readonly List<Bit> bits = new List<Bit>();
            internal readonly List<Glass> glass = new List<Glass>();
            internal readonly HashSet<Object> hits = new HashSet<Object>();
            internal readonly List<ArenaBox> around = new List<ArenaBox>();      // коробки города, до которых она вообще может долететь
            internal Transform root;
            internal MeshRenderer near, mid, far;
            internal MeshRenderer[] lockMr;
            internal Material mat;
            internal Material[] lockMat;
            internal MeshRenderer plateMr;
            internal Material plateMat;
            internal BoxCollider[] body, clamps;
            internal BoxCollider plate;
            internal Mesh pane;
            internal MeshRenderer paneMr;
            public float shadeY = -999f;
        }

        // твёрдое тело: нижняя половина и кабина — середина и половины размеров
        static readonly Vector3[][] Shape =
        {
            new[] { new Vector3(0f, 0.42f, 0f), new Vector3(1.30f, 0.36f, 2.58f), new Vector3(0f, 1.08f, -0.10f), new Vector3(0.80f, 0.29f, 0.85f) },
            new[] { new Vector3(0f, 0.42f, 0f), new Vector3(1.30f, 0.36f, 2.58f), new Vector3(0f, 1.46f, -0.40f), new Vector3(1.20f, 0.71f, 1.95f) },
            new[] { new Vector3(0f, 0.56f, 0f), new Vector3(1.34f, 0.50f, 2.60f), new Vector3(0f, 1.30f, 0.26f), new Vector3(0.84f, 0.36f, 0.72f) },
        };

        static readonly Color Ember = new Color(1f, 0.6f, 0.25f, 1f), DustC = new Color(0.46f, 0.42f, 0.38f, 0.6f);
        static readonly int LitId = Shader.PropertyToID("_Lit"), SideId = Shader.PropertyToID("_Side"), TurnId = Shader.PropertyToID("_Turn"), TopId = Shader.PropertyToID("_Top"), WallId = Shader.PropertyToID("_Wall"), BellyId = Shader.PropertyToID("_Belly");
        static readonly int[] DaId = { Shader.PropertyToID("_Da0"), Shader.PropertyToID("_Da1"), Shader.PropertyToID("_Da2"), Shader.PropertyToID("_Da3") };
        static readonly int[] DbId = { Shader.PropertyToID("_Db0"), Shader.PropertyToID("_Db1"), Shader.PropertyToID("_Db2"), Shader.PropertyToID("_Db3") };
        public readonly List<Car> cars = new List<Car>();
        readonly List<ArenaBox> close = new List<ArenaBox>();
        Vector3 nrm;

        static Vector3 Mul(Car c, Vector3 q) { return c.x * q.x + c.y * q.y + c.z * q.z; }
        static Vector3 Inv(Car c, Vector3 q) { return new Vector3(Vector3.Dot(c.x, q), Vector3.Dot(c.y, q), Vector3.Dot(c.z, q)); }
        static Vector3 Eye { get { var h = HeroHealth.Instance; return h != null ? h.Eye : Vector3.zero; } }

        // ---------------------------------------------------------------- сборка

        public void Build(CityGlass panes)
        {
            I = this;
            var txt = Resources.Load<TextAsset>("Arena/arena_hang");
            var bin = Resources.Load<TextAsset>("Arena/arena_cars");
            Shader sh = Shader.Find("IMAGO/CarBody");
            if (txt == null || bin == null || sh == null) { Debug.LogError("IMAGO: нет машин стоянки (Resources/Arena/arena_hang, arena_cars или шейдер IMAGO/CarBody)."); return; }
            string[] lines = txt.text.Split('\n');
            for (int li = 0; li < lines.Length; li++)
            {
                string[] t = lines[li].Trim().Split(' ');
                if (t.Length < 39) continue;
                var c = new Car { i = cars.Count, kind = (int)F(t[0]), hook = F(t[1]) > 0.5f, p0 = V(t, 2), x0 = V(t, 5), y0 = V(t, 8), z0 = V(t, 11), lp = V(t, 14), lx = V(t, 17), ly = V(t, 20), lz = V(t, 23), outd = V(t, 26), hp = Hp };
                c.locks = new Vector3[(int)F(t[35])];
                for (int k = 0; k < c.locks.Length; k++) c.locks[k] = V(t, 36 + k * 3);
                c.p = c.p0; c.x = c.x0; c.y = c.y0; c.z = c.z0;
                Gather(c);
                Take(c, panes);
                cars.Add(c);
            }
            Meshes(ArenaData.Shiny(bin.bytes), sh);
            for (int i = 0; i < cars.Count; i++) { Solid(cars[i]); Place(cars[i]); }
        }

        static float F(string s) { return float.Parse(s, CultureInfo.InvariantCulture); }
        static Vector3 V(string[] t, int k) { return new Vector3(F(t[k]), F(t[k + 1]), F(t[k + 2])); }

        // стёкла машины: пока висит — обычные стёкла города, при падении едут вместе с кузовом
        static void Take(Car c, CityGlass panes)
        {
            float hy = Shape[c.kind][2].y + Shape[c.kind][3].y;
            foreach (CityWindows.Pane p in panes.Panes)
            {
                if (p == null || p.kind != 1) continue;
                Vector3 q = Inv(c, p.c - c.p);
                if (Mathf.Abs(q.x) > 1.5f || q.y < 0f || q.y > hy + 0.35f || Mathf.Abs(q.z) > 2.8f) continue;
                var g = new Glass { p = p, c0 = p.c, u0 = p.u, v0 = p.v, n0 = p.n, o0 = p.o, q0 = p.q, c = q, u = Inv(c, p.u), v = Inv(c, p.v), n = Inv(c, p.n), q = new Vector3[4] };
                for (int k = 0; k < 4; k++) g.q[k] = Inv(c, p.q[k] - c.p);
                c.glass.Add(g);
            }
        }

        // коробки города рядом: всё, до чего машина может долететь
        static void Gather(Car c)
        {
            const float R = 26f;
            for (int i = 0; i < ArenaData.Boxes.Length; i++)
            {
                ArenaBox b = ArenaData.Boxes[i];
                if ((b.flags & (ArenaData.NoPlayer | ArenaData.NoLight)) != 0) continue;
                float ex = Mathf.Abs(b.ax.x) * b.half.x + Mathf.Abs(b.ay.x) * b.half.y + Mathf.Abs(b.az.x) * b.half.z, ez = Mathf.Abs(b.ax.z) * b.half.x + Mathf.Abs(b.ay.z) * b.half.y + Mathf.Abs(b.az.z) * b.half.z;
                if (Mathf.Abs(b.c.x - c.p.x) > ex + R || Mathf.Abs(b.c.z - c.p.z) > ez + R) continue;
                c.around.Add(b);
            }
        }

        void Meshes(List<ArenaData.ShinyPart> parts, Shader sh)
        {
            const float Cell = 24f, Edge = -288f;
            var rows = new Dictionary<int, List<ArenaData.ShinyPart>>();
            foreach (ArenaData.ShinyPart p in parts)
            {
                Vector3 m = p.Mid;
                int k = Mathf.FloorToInt((m.x - Edge) / Cell) * 16 + Mathf.FloorToInt((m.z - Edge) / Cell);
                List<ArenaData.ShinyPart> l;
                if (!rows.TryGetValue(k, out l)) rows[k] = l = new List<ArenaData.ShinyPart>();
                l.Add(p);
            }
            foreach (Car c in cars)
            {
                c.root = new GameObject("Hanging Car " + c.i).transform;
                c.root.SetParent(transform, false);
                c.mat = Paint(sh);
                List<ArenaData.ShinyPart> land;
                if (rows.TryGetValue(c.i * 16 + 4, out land)) Sky(c.mat, land);
                c.near = Part2(c.root, "near", rows, c.i, 0, 3, c.mat);
                c.mid = Part2(c.root, "mid", rows, c.i, 6, 7, c.mat);
                c.far = Part2(c.root, "far", rows, c.i, 1, 4, c.mat);
                int halves = c.hook ? 1 : 2;
                c.lockMr = new MeshRenderer[halves]; c.lockMat = new Material[halves];
                for (int k = 0; k < halves; k++)
                {
                    c.lockMat[k] = Paint(sh);
                    c.lockMat[k].SetFloat(SideId, c.hook ? 0f : k == 0 ? -1f : 1f);
                    c.lockMr[k] = Part2(transform, "clamp", rows, c.i, 2, 2, c.lockMat[k]);
                }
                if (!c.hook) { c.plateMat = Paint(sh); c.plateMat.SetFloat(SideId, 0f); c.plateMr = Part2(transform, "plate", rows, c.i, 5, 5, c.plateMat); }
                // твёрдое: кузов, кабина и площадка держат пули и героя; упоры — куда стрелять
                c.body = new BoxCollider[2]; c.clamps = new BoxCollider[c.locks.Length];
                var on = new Part { car = c }; var at = new Part { car = c, clamp = true };
                for (int k = 0; k < 2; k++)
                {
                    var go = new GameObject("body");
                    go.transform.SetParent(c.root, false);
                    c.body[k] = go.AddComponent<BoxCollider>();
                    c.body[k].center = Shape[c.kind][k * 2]; c.body[k].size = Shape[c.kind][k * 2 + 1] * 2f;
                    go.AddComponent<Hitbox>().owner = on;
                }
                if (!c.hook)
                {
                    var go = new GameObject("plate");
                    go.transform.SetParent(transform, false);
                    c.plate = go.AddComponent<BoxCollider>();
                    c.plate.size = new Vector3(PlateW, 0.20f, PlateL);
                    go.AddComponent<Hitbox>().owner = on;
                }
                for (int k = 0; k < c.locks.Length; k++)
                {
                    var go = new GameObject("clamp");
                    go.transform.SetParent(transform, false);
                    ArenaBox b = Clamp(c, k);
                    go.transform.SetPositionAndRotation(b.c, Quaternion.LookRotation(b.az, b.ay));
                    c.clamps[k] = go.AddComponent<BoxCollider>();
                    c.clamps[k].size = b.half * 2f;
                    go.AddComponent<Hitbox>().owner = at;
                }
            }
        }

        // каков свет на лежащей машине сверху, с боков и снизу (без краски): нужен, если она легла на бок или на крышу
        static void Sky(Material m, List<ArenaData.ShinyPart> parts)
        {
            bool linear = QualitySettings.activeColorSpace == ColorSpace.Linear;
            var S = new Vector4[3];
            foreach (ArenaData.ShinyPart p in parts)
                for (int i = 0; i < p.verts.Length; i++)
                {
                    float y = p.norms[i].y;
                    int k = y > 0.6f ? 0 : y > -0.25f ? 1 : 2;
                    Color c = p.cols[i];
                    Vector4 t = p.paint[i];
                    S[k] += new Vector4(Bare(c.r, t.x, linear), Bare(c.g, t.y, linear), Bare(c.b, t.z, linear), 1f);
                }
            for (int k = 0; k < 3; k++) S[k] = S[k].w > 0f ? S[k] * ((k == 2 ? 0.8f : 1f) / S[k].w) : new Vector4(0.2f, 0.2f, 0.2f, 0f);
            m.SetVector(TopId, S[0]); m.SetVector(WallId, S[1]); m.SetVector(BellyId, S[2]);
        }

        static float Bare(float light, float tint, bool linear) { return Mathf.Min(2.5f, (linear ? Mathf.Pow(Mathf.Max(0f, light), 1f / 2.2f) : light) / Mathf.Max(0.047f, tint)); }

        static Material Paint(Shader sh)
        {
            var m = new Material(sh) { name = "IMAGO_CarBody" };
            m.SetTexture("_MainTex", ArenaData.Atlas);
            return m;
        }

        /// <summary>Сменили язык — у карты новый рисунок.</summary>
        public static void Repaint()
        {
            if (I == null) return;
            foreach (Car c in I.cars) { c.mat.SetTexture("_MainTex", ArenaData.Atlas); foreach (Material m in c.lockMat) m.SetTexture("_MainTex", ArenaData.Atlas); if (c.plateMat != null) c.plateMat.SetTexture("_MainTex", ArenaData.Atlas); }
        }

        static MeshRenderer Part2(Transform parent, string name, Dictionary<int, List<ArenaData.ShinyPart>> rows, int car, int row, int ground, Material mat)
        {
            List<ArenaData.ShinyPart> a, b;
            var go = new GameObject(name);
            go.transform.SetParent(parent, false);
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat; mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = true; mr.lightProbeUsage = LightProbeUsage.Off; mr.reflectionProbeUsage = ReflectionProbeUsage.Off;
            if (!rows.TryGetValue(car * 16 + row, out a)) return mr;
            rows.TryGetValue(car * 16 + ground, out b);
            int n = 0;
            foreach (ArenaData.ShinyPart p in a) n += p.verts.Length;
            var verts = new Vector3[n]; var norms = new Vector3[n]; var uv = new Vector2[n]; var cols = new Color[n]; var paint = new List<Vector4>(n); var down = new List<Vector4>(n); var tris = new int[n / 4 * 6];
            var mid = new Vector3(-288f + 24f * (car + 0.5f), 0f, -288f + 24f * (row + 0.5f));
            int o = 0;
            for (int k = 0; k < a.Count; k++)
            {
                ArenaData.ShinyPart p = a[k], q = b != null && k < b.Count && b[k].verts.Length == p.verts.Length ? b[k] : p;
                for (int i = 0; i < p.verts.Length; i++, o++)
                {
                    verts[o] = p.verts[i] - mid; norms[o] = p.norms[i]; uv[o] = p.uvs[i]; cols[o] = p.cols[i]; paint.Add(p.paint[i]);
                    down.Add(new Vector4(q.cols[i].r, q.cols[i].g, q.cols[i].b, 1f));
                }
            }
            for (int q = 0; q < n / 4; q++) { int t = q * 6, v = q * 4; tris[t] = v; tris[t + 1] = v + 1; tris[t + 2] = v + 2; tris[t + 3] = v; tris[t + 4] = v + 2; tris[t + 5] = v + 3; }
            var mesh = new Mesh { name = "IMAGO_Car_" + name, indexFormat = n > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16 };
            mesh.vertices = verts; mesh.normals = norms; mesh.uv = uv; mesh.colors = cols; mesh.SetUVs(1, paint); mesh.SetUVs(2, down); mesh.triangles = tris;
            mesh.RecalculateBounds();
            mesh.UploadMeshData(true);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            return mr;
        }

        static ArenaBox Clamp(Car c, int k)
        {
            ArenaBox b;
            b.flags = ArenaData.NoWallRun;
            if (c.hook) { b.c = c.locks[k]; b.ax = Vector3.right; b.ay = Vector3.up; b.az = Vector3.forward; b.half = new Vector3(0.24f, 0.42f, 0.24f); }
            else
            {
                float l = Mathf.Sqrt(ProppedY * ProppedY + ProppedZ * ProppedZ);
                b.c = c.locks[k]; b.ax = c.lx; b.ay = (c.ly * ProppedZ - c.lz * ProppedY) / l; b.az = (c.ly * ProppedY + c.lz * ProppedZ) / l; b.half = new Vector3(0.15f, 0.15f, l * 0.5f - 0.05f);
            }
            return b;
        }

        // оси площадки, наклонённой на c.th: вверх и наружу (вправо — c.lx)
        static Vector3 PlateUp(Car c) { return c.ly * Mathf.Cos(c.th) + c.lz * Mathf.Sin(c.th); }
        static Vector3 PlateOut(Car c) { return c.lz * Mathf.Cos(c.th) - c.ly * Mathf.Sin(c.th); }

        static ArenaBox Plate(Car c)
        {
            ArenaBox b;
            b.ax = c.lx; b.ay = PlateUp(c); b.az = PlateOut(c); b.c = c.lp + b.az * (PlateL * 0.5f) - b.ay * 0.10f; b.half = new Vector3(PlateW * 0.5f, 0.10f, PlateL * 0.5f); b.flags = ArenaData.NoWallRun;
            return b;
        }

        static bool OnPlate(Car c, Vector3 p)
        {
            if (c.hook) return false;
            Vector3 d = p - c.lp;
            float z = Vector3.Dot(c.lz, d);
            return Mathf.Abs(Vector3.Dot(c.lx, d)) < PlateW * 0.5f && Mathf.Abs(Vector3.Dot(c.ly, d)) < 0.4f && z > 0f && z < PlateL;
        }

        static ArenaBox Box(Car c, int k)
        {
            ArenaBox b;
            b.c = c.p + Mul(c, Shape[c.kind][k * 2]); b.ax = c.x; b.ay = c.y; b.az = c.z; b.half = Shape[c.kind][k * 2 + 1]; b.flags = ArenaData.NoWallRun;
            return b;
        }

        /// <summary>Коробки машин — в список, в который упирается герой.</summary>
        public static void AddBoxes(List<ArenaBox> to)
        {
            if (I == null) return;
            foreach (Car c in I.cars)
            {
                if (c.state != 1 || !c.ghost) for (int k = 0; k < 2; k++) to.Add(Box(c, k));
                if (c.state == 0) for (int k = 0; k < c.locks.Length; k++) to.Add(Clamp(c, k));
                if (!c.hook) to.Add(Plate(c));
            }
        }

        // твёрдые тела Unity вслед за машиной
        void Solid(Car c)
        {
            c.root.SetPositionAndRotation(c.p, Quaternion.LookRotation(c.z, c.y));
            foreach (BoxCollider b in c.body) b.enabled = c.state != 1 || !c.ghost;
            foreach (BoxCollider b in c.clamps) b.enabled = c.state == 0;
            if (c.plate == null) return;
            ArenaBox q = Plate(c);
            c.plate.transform.SetPositionAndRotation(q.c, Quaternion.LookRotation(q.az, q.ay));
        }

        // ---------------------------------------------------------------- попадания

        void Hurt(Car c, float amount, bool clamp)
        {
            if (c.state != 0) return;
            c.hp -= amount * (clamp ? 1f : BodyPart);
            c.shake = Mathf.Min(1f, c.shake + amount * 0.02f);
            if (c.hp <= 0f) { Release(c); return; }
            if (c.hp > Hp * 0.55f || c.warned) return;
            c.warned = true;
            Snd.At("cargroan", c.locks[0], 0.9f, Random.Range(0.95f, 1.08f));
            foreach (Vector3 l in c.locks) Fx.Sparks(l, c.outd, Ember, 6, 4f);
        }

        /// <summary>Взрыв рядом с машиной на весу.</summary>
        public static void Boom(Vector3 p, float R, float dmg)
        {
            if (I == null) return;
            foreach (Car c in I.cars)
            {
                if (c.state != 0) continue;
                float l = Reach(c, p);
                bool clamp = false;
                foreach (Vector3 q in c.locks) { float d = (q - p).magnitude - 0.3f; if (d < l) { l = Mathf.Max(0f, d); clamp = true; } }
                if (l < R) I.Hurt(c, dmg * BlastPart * (1f - 0.6f * l / R), clamp);
            }
        }

        /// <summary>Зажим сломан: машина пошла вниз.</summary>
        public void Release(Car c)
        {
            if (c.state != 0) return;
            Vector3[] S = Shape[c.kind];
            c.state = 1; c.t = c.still = c.big = c.scr = 0f; c.tip = !c.hook; c.hits.Clear(); c.dents.Clear();
            c.cm = c.kind == 1 ? 0.72f : 0.58f;
            c.c = c.p + c.y * c.cm;
            c.v = c.tip ? Vector3.zero : Vector3.down * 0.4f;
            c.th = c.om = c.sl = c.sv = 0f; c.swing = c.tip; c.knock = 0;
            c.w = c.tip ? Vector3.zero : c.x * Random.Range(-0.9f, 0.9f) + c.z * Random.Range(-0.8f, 0.8f);
            // точки, которыми кузов бьётся о город: углы днища, пояс, крыша
            Vector3 b = S[0], bh = S[1], k = S[2], kh = S[3];
            var P = new List<Vector3>();
            for (int sx = -1; sx < 2; sx += 2)
                for (int sz = -1; sz < 2; sz += 2)
                {
                    P.Add(new Vector3(sx * bh.x * 0.94f, b.y - bh.y, sz * bh.z * 0.86f));
                    P.Add(new Vector3(sx * bh.x * 0.86f, b.y + bh.y * 0.3f, sz * bh.z));
                    P.Add(new Vector3(sx * kh.x, k.y + kh.y, k.z + sz * kh.z * 0.9f));
                }
            for (int s = -1; s < 2; s += 2) { P.Add(new Vector3(s * bh.x, b.y, 0f)); P.Add(new Vector3(0f, b.y + 0.1f, s * bh.z * 1.03f)); P.Add(new Vector3(s * bh.x, b.y + bh.y, s * 1.2f)); }
            P.Add(new Vector3(0f, k.y + kh.y, k.z)); P.Add(new Vector3(0f, b.y - bh.y, 0f));
            c.pts = P.ToArray();
            // зажим разлетается пополам
            c.bits.Clear();
            for (int j = 0; j < c.lockMr.Length; j++)
            {
                int side = c.hook ? 0 : j == 0 ? -1 : 1;
                Vector3 a = c.locks[0] - c.lp;
                c.bits.Add(new Bit
                {
                    side = side, p = c.lp, x = c.lx, y = c.ly, z = c.lz, t = c.lockMr[j].transform,
                    m = side != 0 ? new Vector3(side * 1.25f, -1.02f, 1.73f) : new Vector3(Vector3.Dot(c.lx, a), Vector3.Dot(c.ly, a), Vector3.Dot(c.lz, a)),
                    v = c.outd * Random.Range(1.5f, 3.5f) + c.lx * (side * 1.6f) + Vector3.up * Random.Range(1.5f, 4f), w = new Vector3(Random.Range(-7f, 7f), Random.Range(-5f, 5f), Random.Range(-7f, 7f)),
                });
            }
            foreach (Vector3 l in c.locks) { Fx.Sparks(l, (c.outd + Vector3.up * 0.5f).normalized, Ember, 22, 9f); Gore.Puff(l, 0.2f, 1.2f, new Color(0.5f, 0.46f, 0.42f, 0.5f), 0.6f, c.outd * 1.5f); }
            Snd.At("carsnap", c.locks[0], 1.1f, Random.Range(0.94f, 1.06f));
            Snd.At("cargroan", c.p, 0.8f, Random.Range(0.8f, 0.9f));
            if (HeroHealth.Instance != null) HeroHealth.Instance.AddShake(0.22f / (1f + (Eye - c.p).magnitude * 0.05f));
            foreach (Glass g in c.glass) if (g.p.f != null) City.BurstPane(g.p, Vector3.zero);      // треснувшее высыпается от рывка, целое держится до удара
            Loose(c);
            Solid(c);
            MageWall.RebuildBoxes();
        }

        static void Turn(ref Vector3 x, ref Vector3 y, ref Vector3 z, Vector3 w, float h)
        {
            x = (x + Vector3.Cross(w, x) * h).normalized;
            y += Vector3.Cross(w, y) * h;
            y = (y - x * Vector3.Dot(x, y)).normalized;
            z = Vector3.Cross(x, y);
        }

        static void Fly(Bit b, float h)                        // половинка зажима: летит, кувыркаясь, стукнулась — легла
        {
            if (b.rest) return;
            b.v += Vector3.down * (24f * h);
            Vector3 c = b.p + b.x * b.m.x + b.y * b.m.y + b.z * b.m.z, d = b.v * h;
            float l = d.magnitude;
            RaycastHit H;
            if (l > 1e-5f && Physics.Raycast(c, d / l, out H, l + 0.14f, Layers.WorldMask, QueryTriggerInteraction.Ignore))
            {
                float k = Vector3.Dot(b.v, H.normal), v = Mathf.Abs(k);
                if (b.n++ < 4 && v > 1.5f) Snd.At("barrelhit", c, Mathf.Min(0.8f, v * 0.06f), Random.Range(1.2f, 1.5f));
                b.v = (b.v - H.normal * (1.32f * k)) * 0.62f; b.w *= 0.55f;
                if (H.normal.y > 0.6f && (v < 2.2f || b.n > 8)) { b.rest = true; return; }
            }
            else c += d;
            Turn(ref b.x, ref b.y, ref b.z, b.w, h);
            b.p = c - (b.x * b.m.x + b.y * b.m.y + b.z * b.m.z);
        }

        // ---------------------------------------------------------------- твёрдое тело

        // коробки, до которых машина достанет за этот кадр
        void Close(Car c, float dt)
        {
            float R = 3.3f + c.v.magnitude * dt;
            close.Clear();
            for (int i = 0; i < c.around.Count; i++) if (Gap(c.around[i], c.c) < R) close.Add(c.around[i]);
            foreach (Car o in cars)
            {
                if (o == c) continue;
                if (o.state != 1 || !o.ghost) for (int k = 0; k < 2; k++) { ArenaBox b = Box(o, k); if (Gap(b, c.c) < R) close.Add(b); }
                if (o.state == 0) for (int k = 0; k < o.locks.Length; k++) { ArenaBox b = Clamp(o, k); if (Gap(b, c.c) < R) close.Add(b); }
                if (!o.hook) { ArenaBox b = Plate(o); if (Gap(b, c.c) < R) close.Add(b); }
            }
        }

        static float Gap(ArenaBox b, Vector3 p)
        {
            Vector3 d = p - b.c;
            float x = Mathf.Max(0f, Mathf.Abs(Vector3.Dot(d, b.ax)) - b.half.x), y = Mathf.Max(0f, Mathf.Abs(Vector3.Dot(d, b.ay)) - b.half.y), z = Mathf.Max(0f, Mathf.Abs(Vector3.Dot(d, b.az)) - b.half.z);
            return Mathf.Sqrt(x * x + y * y + z * z);
        }

        // точка внутри коробки? глубина и нормаль ближайшей грани
        float Depth(Vector3 p)
        {
            float best = 0f;
            for (int i = 0; i < close.Count; i++)
            {
                ArenaBox b = close[i];
                Vector3 d = p - b.c;
                float x = Vector3.Dot(d, b.ax), y = Vector3.Dot(d, b.ay), z = Vector3.Dot(d, b.az), ex = b.half.x - Mathf.Abs(x), ey = b.half.y - Mathf.Abs(y), ez = b.half.z - Mathf.Abs(z);
                if (ex <= 0f || ey <= 0f || ez <= 0f) continue;
                float m = Mathf.Min(ex, Mathf.Min(ey, ez));
                if (m <= best) continue;
                best = m;
                nrm = ex <= ey && ex <= ez ? b.ax * (x < 0f ? -1f : 1f) : ey <= ez ? b.ay * (y < 0f ? -1f : 1f) : b.az * (z < 0f ? -1f : 1f);
            }
            return best;
        }

        static Vector3 Ease(Car c, Vector3 t) { Vector3 q = Inv(c, t); return Mul(c, new Vector3(q.x / 2.45f, q.y / 2.85f, q.z / 0.72f)); }

        // толчок в точке r (от центра масс) по нормали n: mu — трение, e — отскок. Возвращает, с какой скоростью ударилась
        static float Push(Car c, Vector3 r, Vector3 n, float mu, float e)
        {
            Vector3 u = c.v + Vector3.Cross(c.w, r);
            float vn = Vector3.Dot(u, n);
            if (vn >= 0f) return 0f;
            Vector3 a = Vector3.Cross(r, n);
            float j = -(1f + e) * vn / (1f + Vector3.Dot(Vector3.Cross(Ease(c, a), r), n));
            c.v += n * j; c.w += Ease(c, a) * j;
            Vector3 t = u - n * vn;
            float l = t.magnitude;
            if (l > 1e-4f)
            {
                Vector3 d = t / l, b = Vector3.Cross(r, d);
                float f = Mathf.Min(mu * j, l / (1f + Vector3.Dot(Vector3.Cross(Ease(c, b), r), d)));
                c.v -= d * f; c.w -= Ease(c, b) * f;
            }
            return -vn;
        }

        // площадка на петле: откидывается, бьётся о раму под этажом, качается и замирает
        static void Swing(Car c, float dt)
        {
            int n = Mathf.Clamp(Mathf.CeilToInt(dt * 200f), 1, 8);
            float h = dt / n;
            for (int i = 0; i < n && c.swing; i++)
            {
                c.om += 1.5f * Fall / PlateL * Mathf.Cos(c.th) * h; c.th += c.om * h;
                if (c.th <= PlateStop) continue;
                float v = c.om;
                c.th = PlateStop; c.om = -v * 0.34f;
                if (v <= 0.8f) { c.om = 0f; c.swing = false; return; }
                Vector3 p = c.lp + Vector3.down * 1.9f;
                float k = Mathf.Min(1f, v / 4f);
                Snd.At(c.knock++ > 0 ? "barrelhit" : "carbump", p, 0.25f + 0.6f * k, Random.Range(0.6f, 0.72f));
                Fx.Sparks(p, c.outd, Ember, Mathf.RoundToInt(12f * k), 7f);
                Gore.Puff(p, 0.25f, 1.2f, new Color(0.46f, 0.43f, 0.40f, 0.4f * k), 0.7f, c.outd * 1.4f);
            }
        }

        void Step(Car c, float h, ref float hitV, ref Vector3 hitAt, ref Vector3 hitN)
        {
            if (c.tip)                                         // стоит на площадке, пока та откидывается: сползает к краю, а когда площадка уходит из-под неё — летит сама
            {
                Vector3 up = PlateUp(c), of = PlateOut(c);
                float r = PlateAt + c.sl;
                c.sv += (Fall * Mathf.Sin(c.th) * 0.9f + c.om * c.om * r) * h; c.sl += c.sv * h;
                c.x = c.lx; c.y = up; c.z = of; c.p = c.lp + of * r + up * 0.012f; c.c = c.p + c.y * c.cm;
                c.w = c.lx * c.om; c.v = of * c.sv - up * (c.om * r);
                if (r > 4.15f || c.th > 1.1f) { c.tip = false; c.w = c.w * Random.Range(0.34f, 0.74f) + of * Random.Range(-0.9f, 0.9f); c.v += c.outd * Random.Range(3.2f, 5.2f); }
                c.scr -= h;
                if (c.scr <= 0f) { c.scr = 0.05f; Fx.Sparks(c.lp + c.lx * Random.Range(-1.5f, 1.5f), (c.outd + Vector3.down * 0.6f).normalized, Ember, 3, 5f); }
                return;
            }
            c.v += Vector3.down * (Fall * h);
            {
                Vector3 outN = Vector3.zero;
                float od = 0f;
                for (int i = 0; i < c.pts.Length; i++)
                {
                    Vector3 r = Mul(c, c.pts[i] - Vector3.up * c.cm), q = c.c + r;
                    float d = Depth(q);
                    if (d <= 0f) continue;
                    Vector3 n = nrm;
                    float v = Push(c, r, n, 0.55f, 0.12f);
                    if (v > hitV) { hitV = v; hitAt = q; hitN = n; c.hitP = c.pts[i]; }
                    if (d > od) { od = d; outN = n; }
                }
                if (od > 0.008f) c.c += outN * ((od - 0.008f) * 0.45f);
                if (od > 0f) { c.w *= Mathf.Exp(-h * 2.2f); c.v *= Mathf.Exp(-h * 0.5f); }
            }
            c.c += c.v * h;
            Turn(ref c.x, ref c.y, ref c.z, c.w, h);
            c.p = c.c - c.y * c.cm;
        }

        // кузов мнётся там, чем ударился: и на картинке, и в точках, которыми он касается земли
        static void Bend(Car c, float v, Vector3 n)
        {
            Vector3 p = c.hitP, d = Inv(c, n);
            float k = Mathf.Clamp((v - 4f) * 0.019f, 0f, 0.46f);
            if (k < 0.05f) return;
            Dent q = null;
            foreach (Dent e in c.dents) if ((e.p - p).magnitude < 1.1f) { q = e; break; }
            if (q == null) { if (c.dents.Count >= 4) return; q = new Dent { p = p, d = d, r = Random.Range(1.15f, 1.6f) }; c.dents.Add(q); }
            float was = q.k;
            q.k = Mathf.Min(0.55f, q.k + k);
            for (int i = 0; i < c.pts.Length; i++) { float l = (c.pts[i] - q.p).magnitude / q.r; c.pts[i] += q.d * (Mathf.Exp(-l * l) * (q.k - was)); }
        }

        // ---------------------------------------------------------------- кого задела

        /// <summary>Насколько точка далека от кузова (0 — внутри).</summary>
        static float Reach(Car c, Vector3 p)
        {
            Vector3 q = Inv(c, p - c.p);
            Vector3[] S = Shape[c.kind];
            float b = 1e9f;
            for (int k = 0; k < 2; k++)
            {
                Vector3 m = S[k * 2], h = S[k * 2 + 1];
                float x = Mathf.Max(0f, Mathf.Abs(q.x - m.x) - h.x), y = Mathf.Max(0f, Mathf.Abs(q.y - m.y) - h.y), z = Mathf.Max(0f, Mathf.Abs(q.z - m.z) - h.z);
                b = Mathf.Min(b, Mathf.Sqrt(x * x + y * y + z * z));
            }
            return b;
        }

        static float SpeedAt(Car c, Vector3 p) { return (c.v + Vector3.Cross(c.w, p - c.c)).magnitude; }
        static readonly float[] Levels = { 0.15f, 0.5f, 0.88f };

        void Crush(Car c)
        {
            for (int i = Enemy.All.Count - 1; i >= 0; i--)
            {
                if (i >= Enemy.All.Count) continue;
                Enemy e = Enemy.All[i];
                if (e == null || e.dead || c.hits.Contains(e) || (e.Center - c.c).magnitude > 3.6f + e.height) continue;
                Vector3 P = Vector3.zero, f = e.transform.position;
                bool got = false;
                for (int k = 0; k < 3 && !got; k++) { P = f + Vector3.up * (e.height * Levels[k]); got = Reach(c, P) < e.radius * 0.85f; }
                if (!got) continue;
                float v = SpeedAt(c, P);
                if (v < 5f) continue;
                c.hits.Add(e);
                e.TakeHit(new Hit { amount = e is PawnAI ? 999f : Damage * Mathf.Clamp(v / Speed, 0.3f, 1f), point = P, dir = c.v.normalized, kind = HitKind.Heavy, from = c.c, by = "car" }, 1f, false);
                if (!e.dead) continue;
                var g = new Vector3(P.x, Enemy.GroundY(P, P.y - 1f, 0.5f, 6f) + 0.25f, P.z);
                for (int k = 0; k < 7; k++) { float a = k * 0.9f; Gore.Spray(g, new Vector3(Mathf.Cos(a), 0.25f, Mathf.Sin(a)), 6f, 9f, 0.3f, 0.05f, 1.2f); }
                Snd.At("squash", P, 1f, Random.Range(0.85f, 1f));
            }
            HeroHealth h = HeroHealth.Instance;
            if (h == null || h.Dead || c.hits.Contains(h) || (h.Chest - c.c).magnitude > 5f) return;
            for (int k = 0; k < 3; k++)
            {
                Vector3 p = h.Feet + Vector3.up * (k == 0 ? 0.2f : k == 1 ? 0.9f : h.BodyHeight - 0.2f);
                if (Reach(c, p) > 0.38f) continue;
                float v = SpeedAt(c, p);
                if (v < 5f) return;
                c.hits.Add(h);
                Vector3 d = p - c.c; d.y = 0f;
                d = d.sqrMagnitude > 1e-4f ? d.normalized : Vector3.right;
                if (h.Damage(HeroD * Mathf.Clamp(v / 18f, 0.4f, 1f), p - d, 0f) && h.Motor != null) h.Motor.Knock(d * 10f + Vector3.up * 4f);
                return;
            }
        }

        // куда выйти из-под легшей машины; false — и так не мешает
        static bool Exit(Car c, Vector3 p, float r, out Vector3 to)
        {
            to = p;
            if (Around(c, p) > r) return false;
            for (float R = 0.4f; R < 5f; R += 0.4f)
                for (int k = 0; k < 16; k++)
                {
                    float a = k / 16f * 6.283f;
                    var q = new Vector3(p.x + Mathf.Cos(a) * R, p.y, p.z + Mathf.Sin(a) * R);
                    if (Around(c, q) < r + 0.05f || Physics.CheckSphere(q + Vector3.up * 0.95f, Mathf.Min(0.42f, r), Layers.WorldMask, QueryTriggerInteraction.Ignore) || Mathf.Abs(Enemy.GroundY(q, -99f, 1.2f, 3f) - p.y) > 0.7f) continue;
                    to = q;
                    return true;
                }
            return false;
        }

        static float Around(Car c, Vector3 p) { return Mathf.Min(Reach(c, p + Vector3.up * 0.2f), Mathf.Min(Reach(c, p + Vector3.up * 0.9f), Reach(c, p + Vector3.up * 1.6f))); }

        // ---------------------------------------------------------------- удар о землю

        void Bang(Car c, float v, Vector3 at, Vector3 n)
        {
            HeroHealth h = HeroHealth.Instance;
            float l = (Eye - at).magnitude, k = Mathf.Clamp01((v - 5f) / 20f);
            bool first = c.big <= 0f;
            c.big = Time.time;
            Bend(c, v, n);
            if (!first)
            {
                Snd.At("carbump", at, 0.35f + 0.65f * k, Random.Range(0.9f, 1.12f));
                Fx.Sparks(at, n, Ember, 8, 6f);
                Gore.Puff(at, 0.4f, 2f, new Color(0.45f, 0.42f, 0.38f, 0.45f), 0.8f, Vector3.up * 0.8f);
                if (h != null) h.AddShake(0.25f * k / (1f + l * 0.08f));
                return;
            }
            Snd.At("carcrash", at, 1.25f, Random.Range(0.93f, 1.05f));
            float g = Enemy.GroundY(new Vector3(c.c.x, at.y + 0.4f, c.c.z), at.y, 0.6f, 3f), s = Random.value * 90f;
            var q = new Vector3(c.c.x, g, c.c.z);
            Energy.Play(1.3f, (b, t) => EnergyFx.Slam(b, q, t, 6f, 0.38f, s, EnergyPal.Dust, 1.25f));
            Gore.Mark(q + Vector3.up * 0.02f, Vector3.up, 2.6f, Gore.Spot.Soot);
            if (h != null) h.AddShake(0.95f / (1f + l * 0.07f));
            for (int i = 0; i < 14; i++)
            {
                float a = i / 14f * 6.283f + Random.value * 0.3f;
                var d = new Vector3(Mathf.Cos(a), 0f, Mathf.Sin(a));
                Gore.Puff(q + Vector3.up * 0.25f + d * 1.6f, 0.7f, Random.Range(2.6f, 4f), DustC, Random.Range(0.8f, 1.5f), d * Random.Range(3f, 6f) + Vector3.up * Random.Range(0.5f, 1.4f));
            }
            Fx.Sparks(at, n, Ember, 34, 11f);
            foreach (Glass e in c.glass) City.BurstPane(e.p, c.v);
            Loose(c);
            City.Boom(q + Vector3.up * 0.8f, 4.6f, 40f);
            Limbs.Push(q, 6f, 6f);
            for (int i = Enemy.All.Count - 1; i >= 0; i--)      // кто рядом — подлетает, без урона
            {
                Enemy e = Enemy.All[i];
                if (e == null || e.dead || e.Rising || e.flying || !(e is PawnAI) || c.hits.Contains(e)) continue;
                Vector3 d = e.transform.position - q;
                float up = Mathf.Abs(d.y);
                d.y = 0f;
                float r = d.magnitude;
                if (r < 5.5f && up < 1.5f) e.Launch(9f * (1f - r / 9f), r > 1e-3f ? d / r * 3f : Vector3.zero);
            }
            for (int i = MageWall.Active.Count - 1; i >= 0; i--)
            {
                MageWall w = MageWall.Active[i];
                if (w != null && (w.transform.position + Vector3.up * 1.5f - c.c).magnitude < 4f) w.TakeHit(new Hit { amount = 999f, point = w.transform.position + Vector3.up * 1.5f, dir = Vector3.down, kind = HitKind.Heavy }, 1f, false);
            }
        }

        void Rest(Car c)
        {
            c.state = 2; c.ghost = false;
            Solid(c);
            Physics.SyncTransforms();
            MageWall.RebuildBoxes();
            HeroHealth h = HeroHealth.Instance;
            Vector3 to;
            if (h != null && !h.Dead)
            {
                if (h.Feet.y < c.c.y + 0.4f && Exit(c, h.Feet, 0.44f, out to)) h.transform.position = new Vector3(to.x, h.Feet.y, to.z);
                else if (Reach(c, h.Feet + Vector3.up * 0.3f) < 0.2f) h.transform.position = new Vector3(h.Feet.x, Mathf.Max(h.Feet.y, c.c.y + 1.3f), h.Feet.z);
            }
            foreach (Enemy e in Enemy.All) if (e != null && !e.dead && !e.flying && !e.Rising && (e.transform.position - c.c).magnitude < 6f && Exit(c, e.transform.position, e.radius, out to)) e.transform.position = new Vector3(to.x, e.transform.position.y, to.z);
            Car k = c;
            NavGrid.Block((x, z, r) => k.p.y < 1.4f && Mathf.Min(Reach(k, new Vector3(x, 0.5f, z)), Reach(k, new Vector3(x, 1.2f, z))) < r, c.c.x - 5f, c.c.z - 5f, c.c.x + 5f, c.c.z + 5f);
        }

        /// <summary>Не открывать круг врага там, где лежит машина.</summary>
        public static bool Covers(Vector3 p, float r = 1f)
        {
            if (I == null) return false;
            foreach (Car c in I.cars) if (c.state == 2 && Mathf.Abs(p.x - c.c.x) + Mathf.Abs(p.z - c.c.z) < 8f && Reach(c, p + Vector3.up * 0.6f) < r) return true;
            return false;
        }

        /// <summary>Новый бой: все висят.</summary>
        public static void Restore()
        {
            if (I == null) return;
            NavGrid.Unblock();
            foreach (Car c in I.cars)
            {
                bool was = c.state != 0;
                c.state = 0; c.hp = Hp; c.lit = c.shake = 0f; c.warned = c.ghost = c.tip = c.swing = false; c.th = c.om = c.sl = c.sv = 0f; c.dents.Clear(); c.bits.Clear();
                c.p = c.p0; c.x = c.x0; c.y = c.y0; c.z = c.z0;
                if (was) foreach (Glass g in c.glass) { CityWindows.Pane p = g.p; p.c = g.c0; p.u = g.u0; p.v = g.v0; p.n = g.n0; p.o = g.o0; p.q = g.q0; CityGlass.I.Set(p.id, 0, 0f); }
                Loose(c);
                I.Solid(c);
            }
            MageWall.RebuildBoxes();
        }

        // ---------------------------------------------------------------- стёкла едут вместе с кузовом

        // своя сетка целых стёкол: пока машина падает, стёкла города на прежнем месте погашены, а эти едут с ней
        static void Loose(Car c)
        {
            bool any = false;
            if (c.state == 1) foreach (Glass g in c.glass) any |= !g.p.gone;
            if (!any) { if (c.paneMr != null) c.paneMr.enabled = false; return; }
            if (c.paneMr == null)
            {
                var go = new GameObject("car glass");
                go.transform.SetParent(I.transform, false);
                c.pane = new Mesh { name = "IMAGO_CarGlass" };
                c.pane.MarkDynamic();
                go.AddComponent<MeshFilter>().sharedMesh = c.pane;
                c.paneMr = go.AddComponent<MeshRenderer>();
                c.paneMr.sharedMaterial = CityGlass.I.Look; c.paneMr.shadowCastingMode = ShadowCastingMode.Off; c.paneMr.receiveShadows = false; c.paneMr.lightProbeUsage = LightProbeUsage.Off; c.paneMr.reflectionProbeUsage = ReflectionProbeUsage.Off;
            }
            foreach (Glass g in c.glass) if (!g.p.gone) CityGlass.I.Set(g.p.id, 0, 1f);
            c.paneMr.enabled = true;
            Ride(c);
        }

        static void Ride(Car c)
        {
            if (c.paneMr == null || !c.paneMr.enabled) return;
            var on = new List<CityWindows.Pane>();
            foreach (Glass g in c.glass)
            {
                CityWindows.Pane p = g.p;
                if (p.gone) continue;
                p.c = c.p + Mul(c, g.c); p.u = Mul(c, g.u); p.v = Mul(c, g.v); p.n = Mul(c, g.n); p.o = p.c - p.u * (p.w * 0.5f) - p.v * (p.h * 0.5f);
                p.q = new[] { c.p + Mul(c, g.q[0]), c.p + Mul(c, g.q[1]), c.p + Mul(c, g.q[2]), c.p + Mul(c, g.q[3]) };
                on.Add(p);
            }
            CityGlass.Fill(c.pane, on, 2048);
        }

        // ---------------------------------------------------------------- кадр

        void Update()
        {
            float dt = Time.deltaTime;
            if (dt <= 0f || cars.Count == 0) return;
            HeroHealth h = HeroHealth.Instance;
            HeroMotor m = h != null ? h.Motor : null;
            if (m != null && (m.Events & HeroMotor.Ev.SlamLand) != 0) foreach (Car c in cars) if (c.state == 0 && (Reach(c, h.Feet + Vector3.up * 0.1f) < 0.5f || OnPlate(c, h.Feet))) Release(c);      // удар вниз на машину или на её площадку
            bool moved = false;
            for (int i = 0; i < cars.Count; i++)
            {
                Car c = cars[i];
                if (c.shake > 0f) c.shake = Mathf.Max(0f, c.shake - dt * 3f);
                for (int k = 0; k < c.bits.Count; k++) Fly(c.bits[k], dt);
                if (c.swing && !c.tip) { Swing(c, dt); moved = true; if (c.state != 1) Solid(c); }
                if (c.state != 1) continue;
                moved = true;
                c.t += dt;
                bool near = h != null && !h.Dead && Reach(c, h.Chest) < 1.9f;
                int n = Mathf.Clamp(Mathf.CeilToInt(dt * 200f), 1, 8);
                float hitV = 0f;
                Vector3 at = Vector3.zero, nn = Vector3.up;
                Close(c, dt);
                for (int k = 0; k < n; k++) { if (c.tip) Swing(c, dt / n); Step(c, dt / n, ref hitV, ref at, ref nn); Crush(c); }
                if (hitV > (c.big > 0f ? 3.5f : 7f) && (c.big <= 0f || Time.time - c.big > 0.09f)) Bang(c, hitV, at, nn);
                if (c.t > 0.35f) c.lit = Mathf.Min(1f, c.lit + dt * 1.6f);
                Ride(c);
                c.ghost = near;                                // рядом с героем кузов на лету не твёрдый: иначе вдавит в пол
                Solid(c);
                if (c.v.magnitude < 0.9f && c.w.magnitude < 0.7f) c.still += dt; else c.still = 0f;
                if ((c.big > 0f && c.still > 0.22f) || c.t > 7f || c.c.y < -30f) Rest(c);
            }
            if (moved) { Physics.SyncTransforms(); MageWall.RebuildBoxes(); }
        }

        void Place(Car c)
        {
            Vector3 p = c.p;
            if (c.shake > 0f) { float s = c.shake * 0.02f, t = Time.time; p += new Vector3(Mathf.Sin(t * 61f + c.i) * s, Mathf.Sin(t * 83f) * s, Mathf.Sin(t * 71f + 2f) * s); }
            c.root.SetPositionAndRotation(p, Quaternion.LookRotation(c.z, c.y));
            c.mat.SetFloat(LitId, c.lit);
            c.mat.SetFloat(TurnId, c.lit * Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(0.12f, 0.75f, 1f - c.y.y)));
            for (int k = 0; k < 4; k++)
            {
                Dent d = k < c.dents.Count ? c.dents[k] : null;
                c.mat.SetVector(DaId[k], d != null ? new Vector4(d.p.x, d.p.y, d.p.z, d.r) : new Vector4(0f, 0f, 0f, 1f));
                c.mat.SetVector(DbId[k], d != null ? new Vector4(d.d.x, d.d.y, d.d.z, d.k) : Vector4.zero);
            }
            if (c.plateMr != null) c.plateMr.transform.SetPositionAndRotation(c.lp, Quaternion.LookRotation(PlateOut(c), PlateUp(c)));
            for (int k = 0; k < c.lockMr.Length; k++)
            {
                Bit b = k < c.bits.Count ? c.bits[k] : null;
                c.lockMr[k].transform.SetPositionAndRotation(b != null ? b.p : c.lp, b != null ? Quaternion.LookRotation(b.z, b.y) : Quaternion.LookRotation(c.lz, c.ly));
            }
        }

        void LateUpdate()
        {
            Camera cam = Camera.main;
            if (cam == null) return;
            Vector3 eye = cam.transform.position;
            ArenaLod lod = ArenaData.Lod;
            foreach (Car c in cars)
            {
                float d = (c.p - eye).magnitude;
                bool see = lod == null || lod.Sees(c.p) || lod.Sees(c.p + new Vector3(4f, 0f, 4f)) || lod.Sees(c.p - new Vector3(4f, 0f, 4f)), full = see && d < ArenaLod.NearDistance * 0.45f, half = see && !full && d < ArenaLod.NearDistance * 1.15f;      // вплотную — вся, с салоном; дальше — без него; совсем далеко — самая простая
                if (c.near.enabled != full) c.near.enabled = full;
                if (c.mid.enabled != half) c.mid.enabled = half;
                if (c.far.enabled != (see && !full && !half)) c.far.enabled = see && !full && !half;
                Vector3 q = c.lp + c.outd * 4f;
                float d2 = (q - eye).magnitude;
                bool see2 = lod == null || lod.Sees(c.lp) || lod.Sees(q), lk = c.state == 0 ? (see || see2) && d2 < ArenaLod.NearDistance * 3f : d2 < ArenaLod.NearDistance * 1.6f;
                if (c.plateMr != null && c.plateMr.enabled != see2) c.plateMr.enabled = see2;
                foreach (MeshRenderer r in c.lockMr) if (r.enabled != lk) r.enabled = lk;
                Place(c);
            }
        }

        void OnDestroy() { if (I == this) I = null; }
    }
}
