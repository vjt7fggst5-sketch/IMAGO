using System.Collections.Generic;
using System.Globalization;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Роборуки дока костюма. Две большие стоят на помосте, две висят под кран-балками, четыре тонкие — на хребте; кольцо-сканер ездит по стойкам.
    /// Пока в доке никого — руки чинят запасные части на держателях. Встал в середину помоста — обслуживают костюм на герое: кольцо просвечивает сверху вниз, руки варят и закручивают.
    /// Форма, свет и места — base/arms.py (Resources/Base/arms.bytes, arms_meta.txt). Углы считает обратная кинематика; те же формулы — solve() и chain() в arms.py.
    /// Звено: +Y — вдоль руки, X — ось сгиба. S1 поворот, S2 плечо, S3 локоть, S4 труба предплечья, S5 кисть, S6 инструмент, 7 — цилиндр, 8 — шток.
    /// </summary>
    public class DockArms : MonoBehaviour
    {
        const int Segs = 8;
        const float Cell = 24f, Edge = -288f, Near = 46f, Stand = 1.05f, Top = 0.345f, RingUp = 2.86f, RingLow = 0.62f;

        class Arm
        {
            public string kind;
            public int i;
            public float k, L1, L2, ys, zs, Lw, Lt, ay, az, by, bz;
            public Vector3 p, restT, restD;
            public Quaternion q0;
            public Transform[] seg = new Transform[Segs];
            // куда ведёт инструмент
            public Vector3 real, tip, dir, fromT, fromD, toT, toD, lift;
            public float t, dur, stay, left, roll, spin, spinV, heat, seed, next, shake;
            public bool moving, work, near;
            public int job;
        }

        static readonly Vector3[] ArmSpots = { new Vector3(0.03f, 0.30f, -0.15f), new Vector3(-0.05f, 0.12f, -0.14f), new Vector3(0.04f, -0.06f, -0.13f), new Vector3(0.0f, -0.24f, -0.12f) };
        static readonly Vector3[] GunSpots = { new Vector3(-0.16f, 0.14f, -0.24f), new Vector3(0.15f, 0.14f, -0.22f), new Vector3(-0.08f, 0.17f, -0.06f), new Vector3(0.10f, 0.17f, -0.10f) };

        static DockArms inst;
        readonly List<Arm> arms = new List<Arm>();
        Transform ring;
        Vector3 dock, X, Y, Z;                                       // середина помоста на полу и его оси
        Transform hero;
        Material mat;
        GameObject root;
        float ringY = RingUp, ringTo = RingUp, ringV, served, idle, now;
        bool on = true, serving;
        int scans;
        float hum;

        Vector3 W(Vector3 v) { return dock + X * v.x + Y * v.y + Z * v.z; }
        Vector3 D(Vector3 v) { return X * v.x + Y * v.y + Z * v.z; }

        static float F(string s) { return float.Parse(s, CultureInfo.InvariantCulture); }
        static Vector3 V(string[] t, int k) { return new Vector3(F(t[k]), F(t[k + 1]), F(t[k + 2])); }

        public void Build(Transform h)
        {
            inst = this; hero = h;
            var txt = Site.Load("arms_meta");
            var bin = Site.Load("arms");
            Shader sh = Shader.Find("IMAGO/CarBody");
            if (txt == null || bin == null || sh == null) { Debug.LogError("IMAGO: нет роборук дока (Resources/Base/arms, arms_meta или шейдер IMAGO/CarBody)."); return; }
            mat = new Material(sh) { name = "IMAGO_DockArms" };
            mat.SetTexture("_MainTex", ArenaData.Atlas);
            root = new GameObject("Arms");
            root.transform.SetParent(transform, false);
            var rows = new Dictionary<int, List<ArenaData.ShinyPart>>();
            foreach (ArenaData.ShinyPart p in ArenaData.Shiny(bin.bytes))
            {
                Vector3 m = p.Mid;
                int k = Mathf.FloorToInt((m.x - Edge) / Cell) * 16 + Mathf.FloorToInt((m.z - Edge) / Cell);
                List<ArenaData.ShinyPart> l;
                if (!rows.TryGetValue(k, out l)) rows[k] = l = new List<ArenaData.ShinyPart>();
                l.Add(p);
            }
            string[] lines = txt.text.Split('\n');
            for (int li = 0; li < lines.Length; li++)
            {
                string[] t = lines[li].Trim().Split(' ');
                if (t.Length < 13) continue;
                Vector3 p = V(t, 1), x = V(t, 4), y = V(t, 7), z = V(t, 10);
                if (t[0] == "ring")
                {
                    ring = Piece(rows, li, 0);
                    X = x; Y = y; Z = z; dock = p - Y * RingUp + Z * 0.05f;
                    continue;
                }
                if (t.Length < 30) continue;
                var a = new Arm { kind = t[0], i = li, p = p, q0 = Quaternion.LookRotation(z, y), k = F(t[13]), L1 = F(t[14]), L2 = F(t[15]), ys = F(t[16]), zs = F(t[17]), Lw = F(t[18]), Lt = F(t[19]), ay = F(t[20]), az = F(t[21]), by = F(t[22]), bz = F(t[23]), restT = V(t, 24), restD = V(t, 27).normalized, seed = li * 7.31f };
                for (int k = 0; k < Segs; k++) a.seg[k] = Piece(rows, li, k);
                a.tip = a.toT = a.fromT = a.restT; a.dir = a.toD = a.fromD = a.restD; a.left = 0.4f + li * 0.37f;
                arms.Add(a);
            }
            foreach (Arm a in arms) Pose(a, 1f);
            Ring();
            Spares();
            Energy.Attach(this, Paint);
        }

        Transform Piece(Dictionary<int, List<ArenaData.ShinyPart>> rows, int arm, int seg)
        {
            var go = new GameObject("Arm " + arm + "." + seg);
            go.transform.SetParent(root.transform, false);
            List<ArenaData.ShinyPart> a;
            if (!rows.TryGetValue(arm * 16 + seg, out a)) return go.transform;
            int n = 0, o = 0;
            foreach (ArenaData.ShinyPart p in a) n += p.verts.Length;
            var verts = new Vector3[n]; var norms = new Vector3[n]; var uv = new Vector2[n]; var cols = new Color[n]; var paint = new List<Vector4>(n); var tris = new int[n / 4 * 6];
            var mid = new Vector3(Edge + Cell * (arm + 0.5f), 0f, Edge + Cell * (seg + 0.5f));
            foreach (ArenaData.ShinyPart p in a)
                for (int i = 0; i < p.verts.Length; i++, o++) { verts[o] = p.verts[i] - mid; norms[o] = p.norms[i]; uv[o] = p.uvs[i]; cols[o] = p.cols[i]; paint.Add(p.paint[i]); }
            for (int q = 0; q < n / 4; q++) { int t = q * 6, v = q * 4; tris[t] = v; tris[t + 1] = v + 1; tris[t + 2] = v + 2; tris[t + 3] = v; tris[t + 4] = v + 2; tris[t + 5] = v + 3; }
            var mesh = new Mesh { name = "IMAGO_Arm", indexFormat = n > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16 };
            mesh.vertices = verts; mesh.normals = norms; mesh.uv = uv; mesh.colors = cols; mesh.SetUVs(1, paint); mesh.SetUVs(2, paint); mesh.triangles = tris;
            mesh.RecalculateBounds();
            mesh.UploadMeshData(true);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat; mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false; mr.lightProbeUsage = LightProbeUsage.Off; mr.reflectionProbeUsage = ReflectionProbeUsage.Off;
            return go.transform;
        }

        // запасные части — куски настоящей модели героя, как её вылепили
        void Spares()
        {
            if (ArenaData.Spares.Count == 0) return;
            ImagoModel model = ImagoModel.Load("Hero/hero_model");
            if (model == null) return;
            var mats = new[] { HeroView.Mat("IMAGO_SpareArmor", HeroView.LoadTex("Hero/hero_body"), 0.35f, false), HeroView.Mat("IMAGO_SpareArm", HeroView.LoadTex("Hero/hero_arm"), 0.16f, false), null, HeroView.Mat("IMAGO_SpareSteel", HeroView.LoadTex("Hero/hero_steel"), 1f, false) };
            foreach (Material q in mats) if (q != null) q.SetFloat("_FlatLevel", 1.2f);       // в шкафу и на держателях броня должна читаться, а не тонуть в тени
            foreach (SpareDef d in ArenaData.Spares)
            {
                int cut = d.name.IndexOf(':');                                 // «часть:кость,кость» — только кусок части, у которого главные кости из списка
                string want = cut < 0 ? d.name : d.name.Substring(0, cut);
                foreach (ImagoModel.Part part in model.parts)
                {
                    if (part.name != want || part.mat < 0 || part.mat >= mats.Length || mats[part.mat] == null) continue;
                    var go = new GameObject("Spare " + d.name);
                    go.transform.SetParent(transform, false);
                    Quaternion q = Quaternion.Euler(0f, d.yaw, 0f);
                    go.transform.SetPositionAndRotation(d.pos - q * d.mid, q);
                    go.AddComponent<MeshFilter>().sharedMesh = cut < 0 ? part.mesh : Piece(model, part, d.name.Substring(cut + 1));
                    var mr = go.AddComponent<MeshRenderer>();
                    mr.sharedMaterial = mats[part.mat]; mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false; mr.lightProbeUsage = LightProbeUsage.Off; mr.reflectionProbeUsage = ReflectionProbeUsage.Off;
                }
            }
        }

        // кусок брони: треугольники, все вершины которых держатся за названные кости (то же правило, что в base/suitparts.py)
        static Mesh Piece(ImagoModel model, ImagoModel.Part part, string bones)
        {
            var ids = new HashSet<int>();
            foreach (string b in bones.Split(',')) ids.Add(System.Array.IndexOf(model.boneNames, b));
            Mesh src = part.mesh;
            BoneWeight[] w = src.boneWeights;
            Vector3[] v = src.vertices, n = src.normals;
            Vector2[] uv = src.uv, uv2 = src.uv2;
            Color32[] col = src.colors32;
            var P = new List<Vector3>(); var N = new List<Vector3>(); var U = new List<Vector2>(); var U2 = new List<Vector2>(); var C = new List<Color32>(); var T = new List<int>();
            for (int i = 0; i + 2 < v.Length; i += 3)
            {
                if (!ids.Contains(w[i].boneIndex0) || !ids.Contains(w[i + 1].boneIndex0) || !ids.Contains(w[i + 2].boneIndex0)) continue;
                for (int k = 0; k < 3; k++) { P.Add(v[i + k]); N.Add(n[i + k]); U.Add(uv[i + k]); U2.Add(uv2[i + k]); C.Add(col[i + k]); T.Add(T.Count); }
            }
            var m = new Mesh { name = "IMAGO_piece" };
            m.SetVertices(P); m.SetNormals(N); m.SetUVs(0, U); m.SetUVs(1, U2); m.SetUVs(2, new List<Vector3>(P)); m.SetColors(C); m.SetTriangles(T, 0); m.RecalculateBounds();
            return m;
        }

        // ---------------------------------------------------------------- кинематика

        void Put(Transform t, Vector3 p, Quaternion q) { if (t != null) t.SetPositionAndRotation(p, q); }

        void Pose(Arm a, float calm)
        {
            Vector3 T = Quaternion.Inverse(a.q0) * (a.tip - a.p) / a.k, d = (Quaternion.Inverse(a.q0) * a.dir).normalized, w = T - d * (a.Lw + a.Lt);
            float yaw = Mathf.Atan2(w.x, w.z), r = Mathf.Sqrt(w.x * w.x + w.z * w.z) - a.zs, h = w.y - a.ys;
            float l = Mathf.Clamp(Mathf.Sqrt(r * r + h * h), Mathf.Abs(a.L1 - a.L2) + 0.05f, a.L1 + a.L2 - 0.02f);
            float al = Mathf.Acos(Mathf.Clamp((a.L1 * a.L1 + l * l - a.L2 * a.L2) / (2f * a.L1 * l), -1f, 1f)), ga = Mathf.Acos(Mathf.Clamp((a.L1 * a.L1 + a.L2 * a.L2 - l * l) / (2f * a.L1 * a.L2), -1f, 1f));
            Quaternion R1 = Quaternion.Euler(0f, yaw * Mathf.Rad2Deg, 0f), R2 = R1 * Quaternion.Euler((Mathf.Atan2(r, h) - al) * Mathf.Rad2Deg, 0f, 0f), R3 = R2 * Quaternion.Euler((Mathf.PI - ga) * Mathf.Rad2Deg, 0f, 0f);
            Vector3 v = Quaternion.Inverse(R3) * d;
            float bend = Mathf.Acos(Mathf.Clamp(v.y, -1f, 1f)) * Mathf.Rad2Deg;
            if (bend > 3f)                                                     // кисть можно довернуть двумя способами — берём тот, что ближе к прошлому
            {
                float want = Mathf.Atan2(v.x, v.z) * Mathf.Rad2Deg;
                if (Mathf.Abs(Mathf.DeltaAngle(a.roll, want)) > 90f) { want += 180f; bend = -bend; }
                a.roll = calm >= 1f ? want : Mathf.LerpAngle(a.roll, want, calm);
            }
            Quaternion R4 = R3 * Quaternion.Euler(0f, a.roll, 0f), R5 = R4 * Quaternion.Euler(bend, 0f, 0f), R6 = R5 * Quaternion.Euler(0f, a.spin, 0f);
            Vector3 p2 = R1 * new Vector3(0f, a.ys, a.zs), p3 = p2 + R2 * new Vector3(0f, a.L1, 0f), p5 = p3 + R3 * new Vector3(0f, a.L2, 0f), p6 = p5 + R5 * new Vector3(0f, a.Lw, 0f);
            Put(a.seg[0], a.p, a.q0 * R1); Put(a.seg[1], a.p + a.q0 * (p2 * a.k), a.q0 * R2); Put(a.seg[2], a.p + a.q0 * (p3 * a.k), a.q0 * R3); Put(a.seg[3], a.p + a.q0 * (p3 * a.k), a.q0 * R4);
            Put(a.seg[4], a.p + a.q0 * (p5 * a.k), a.q0 * R5); Put(a.seg[5], a.p + a.q0 * (p6 * a.k), a.q0 * R6);
            a.real = a.p + a.q0 * ((p6 + R6 * new Vector3(0f, a.Lt, 0f)) * a.k);         // где кончик на самом деле: искры и свет — отсюда
            Vector3 A = R1 * new Vector3(0f, a.ay, a.az), B = p2 + R2 * new Vector3(0f, a.by, a.bz), u = (B - A).normalized, x = R1 * Vector3.right, f = Vector3.Cross(x, u);
            Put(a.seg[6], a.p + a.q0 * (A * a.k), a.q0 * Quaternion.LookRotation(f, u)); Put(a.seg[7], a.p + a.q0 * (B * a.k), a.q0 * Quaternion.LookRotation(-f, -u));
        }

        void Ring() { if (ring != null) ring.SetPositionAndRotation(W(new Vector3(0f, ringY, -0.05f)), Quaternion.LookRotation(Z, Y)); }

        // ---------------------------------------------------------------- работа

        static float Ease(float x) { x = Mathf.Clamp01(x); return x * x * x * (x * (x * 6f - 15f) + 10f); }
        float Rnd(Arm a) { a.seed += 1.37f; return EnergyFx.Rnd(a.seed); }

        void Go(Arm a, Vector3 to, Vector3 dir, float stay, bool work, float speed)
        {
            a.fromT = a.tip; a.fromD = a.dir; a.toT = to; a.toD = dir.normalized; a.t = 0f; a.moving = true; a.stay = stay; a.work = work; a.heat = 0f;
            float l = (to - a.tip).magnitude;
            a.dur = Mathf.Clamp(l / (speed * (a.k > 0.9f ? 0.95f : 0.8f)), 0.35f, 3.2f);
            a.lift = -(a.fromD + a.toD).normalized * Mathf.Min(0.26f * Mathf.Lerp(0.6f, 1f, a.k), 0.12f + l * 0.35f) * (work || l > 0.12f ? 1f : 0.2f);
            if (l > (a.k > 0.9f ? 0.06f : 0.16f)) Snd.At("servo", a.p, Mathf.Clamp(0.25f + l * 0.5f, 0.2f, 0.7f) * (a.k > 0.9f ? 1f : 0.55f), (a.k > 0.9f ? 0.86f : 1.3f) + Rnd(a) * 0.14f, 0.05f);
        }

        // пока в доке никого: большие чинят запасные части, тонкие изредка шевелятся
        void Idle(Arm a)
        {
            float r = Rnd(a), s = Rnd(a);
            a.job++;
            switch (a.i)
            {
                case 0:
                    if (a.job % 5 == 4) { Go(a, a.restT + D(new Vector3(-0.20f, 0.28f, -0.42f)), D(new Vector3(0.1f, -0.5f, 1f)), 0.8f + r * 1.6f, false, 0.8f); return; }
                    Go(a, W(Left + ArmSpots[(int)(r * 3.99f)] + new Vector3(0f, (s - 0.5f) * 0.08f, 0f)), D(new Vector3(-0.05f + (r - 0.5f) * 0.3f, -0.30f, 1f)), 1.6f + s * 2.6f, true, 0.7f);
                    return;
                case 1:
                    if (a.job % 6 == 5) { Go(a, a.restT + D(new Vector3(0.18f, 0.30f, -0.40f)), D(new Vector3(-0.1f, -0.5f, 1f)), 1.0f + r * 1.5f, false, 0.8f); return; }
                    Go(a, W(Right + GunSpots[(int)(r * 3.99f)]), D(new Vector3(0.05f, -0.55f - s * 0.3f, 0.9f)), 0.9f + s * 1.2f, true, 0.7f);
                    return;
                case 2:
                    Go(a, a.restT + D(new Vector3((r - 0.5f) * 0.30f, (s - 0.5f) * 0.16f, (Rnd(a) - 0.5f) * 0.34f)), D(new Vector3(-0.25f + (r - 0.5f) * 0.4f, -1f, (s - 0.5f) * 0.4f)), 0.8f + r * 1.4f, true, 0.42f);
                    return;
                case 3:
                    if (a.job % 3 == 2) Go(a, W(Right + new Vector3(-0.42f, 0.62f, 0.10f)), D(new Vector3(0.35f, -1f, 0f)), 1.6f + r * 1.6f, false, 0.5f);
                    else Go(a, a.restT + D(new Vector3((r - 0.5f) * 0.5f, (s - 0.3f) * 0.25f, (Rnd(a) - 0.5f) * 0.4f)), D(new Vector3((s - 0.5f) * 0.9f, -1f, (r - 0.5f) * 0.9f)), 1.2f + s * 2f, false, 0.5f);
                    return;
                default:
                    Go(a, a.restT + D(new Vector3((r - 0.5f) * 0.10f, (s - 0.5f) * 0.12f, (Rnd(a) - 0.5f) * 0.12f)), a.restD + D(new Vector3((s - 0.5f) * 0.5f, (r - 0.5f) * 0.5f, 0f)), 1.2f + r * 3.2f, false, 0.35f);
                    return;
            }
        }

        static readonly Vector3 Left = new Vector3(-2.02f, 1.16f, 0.92f), Right = new Vector3(2.02f, 1.16f, 0.92f);

        // костюм в доке: инструмент подходит к телу с той стороны, где стоит рука, и ближе 0,38 м к оси тела не идёт
        void Serve(Arm a, Vector3 c)
        {
            float r = Rnd(a), s = Rnd(a), side = Vector3.Dot(a.p - c, X) < 0f ? -1f : 1f, y, ang, R = 0.40f;
            a.job++;
            bool work = a.job % 3 != 0;
            if (a.i == 0 || a.i == 1) { y = 0.75f + r * 0.75f; ang = Mathf.Lerp(200f, 250f, s); }                         // сзади и сбоку: спина, бок, локоть
            else if (a.i == 2) { y = 1.20f + r * 0.45f; ang = Mathf.Lerp(20f, 70f, s); R = 0.62f; }                      // сканер спереди сверху
            else if (a.i == 3) { y = 1.62f + r * 0.10f; ang = Mathf.Lerp(0f, 40f, s); R = 0.52f; work = false; }         // примеряет наплечник
            else if (a.i < 6) { y = 1.20f + r * 0.35f; ang = Mathf.Lerp(205f, 262f, s); R = 0.36f; }                     // лопатки
            else { y = 0.62f + r * 0.40f; ang = Mathf.Lerp(200f, 258f, s); R = 0.36f; }                                    // пояс и бёдра
            // угол от направления «вбок» (0) через «назад» (270 — ровно за спиной)
            float q = ang * Mathf.Deg2Rad;
            Vector3 away = a.i == 2 || a.i == 3 ? X * (side * Mathf.Cos(q)) + Z * Mathf.Sin(q) : X * (side * Mathf.Abs(Mathf.Cos(q))) - Z * Mathf.Abs(Mathf.Sin(q));
            Vector3 to = c + Y * y + away * (work ? R : R + 0.22f), look = -away - Y * (a.i == 2 || a.i == 3 ? 0.55f : 0.18f);
            Go(a, to, look, work ? 0.7f + s * 1.4f : 0.25f + s * 0.5f, work, a.k > 0.9f ? 1.35f : 1.5f);
        }

        void Update()
        {
            if (arms.Count == 0 || hero == null) return;
            float dt = Mathf.Min(Time.deltaTime, 0.05f);
            Camera cam = Camera.main;
            Vector3 eye = cam != null ? cam.transform.position : hero.position;
            bool seen = (eye - dock).sqrMagnitude < Near * Near;
            if (seen != on) { on = seen; root.SetActive(on); }
            if (!on || dt <= 0f) return;
            now += dt;

            // кто в доке: герой на помосте или костюм, пока он не на герое
            Vector3 h = hero.position - dock;
            float hx = Vector3.Dot(h, X), hz = Vector3.Dot(h, Z), hy = Vector3.Dot(h, Y);
            bool here = hx * hx + hz * hz < Stand * Stand && hy > 0.15f && hy < 1.2f, suit = !Site.SuitOn;
            Vector3 body = suit ? W(new Vector3(0f, Top, 0f)) : hero.position;
            if (here || suit)
            {
                served += dt; idle = 0f;
                if (!serving && served > 0.35f) { serving = true; scans = 2; ringTo = RingLow; Snd.At("scan", body + Y, 0.8f); foreach (Arm a in arms) { a.left = 0.15f * (a.i % 4); a.stay = 0f; a.work = false; a.heat = 0f; } }
            }
            else
            {
                served = 0f; idle += dt;
                if (serving && idle > 0.25f) { serving = false; scans = 0; ringTo = RingUp; foreach (Arm a in arms) { a.stay = 0f; a.left = 0.05f * a.i; a.work = false; a.heat = 0f; if (a.moving) { a.moving = false; } } }
            }

            // кольцо: вниз и вверх, пока не просветит два раза; потом ждёт наверху
            float was = ringY, v = Mathf.Clamp((ringTo - ringY) * 3f, -0.95f, 0.95f);
            ringV = Mathf.MoveTowards(ringV, v, dt * 2.2f);
            ringY = Mathf.Clamp(ringY + ringV * dt, RingLow - 0.02f, RingUp + 0.02f);
            if (serving && Mathf.Abs(ringTo - ringY) < 0.03f)
            {
                if (ringTo < 1f) { ringTo = RingUp; }
                else if (scans > 0) { scans--; if (scans > 0) { ringTo = RingLow; Snd.At("scan", body + Y, 0.6f, 1.08f); } }
            }
            hum = Mathf.MoveTowards(hum, serving && Mathf.Abs(ringY - was) > 1e-4f ? 1f : 0f, dt * 3f);
            Ring();

            for (int i = 0; i < arms.Count; i++)
            {
                Arm a = arms[i];
                if (a.moving)
                {
                    a.t += dt / a.dur;
                    float e = Ease(a.t);
                    a.tip = Vector3.Lerp(a.fromT, a.toT, e) + a.lift * Mathf.Sin(Mathf.PI * e);
                    a.dir = Vector3.Slerp(a.fromD, a.toD, Mathf.Clamp01(e * 1.12f)).normalized;
                    if (a.t >= 1f) { a.moving = false; a.left = a.stay; a.tip = a.toT; a.dir = a.toD; a.shake = 1f; a.next = 0f; }
                }
                else
                {
                    a.left -= dt;
                    a.shake = Mathf.MoveTowards(a.shake, 0f, dt * 3.2f);
                    bool busy = a.work && a.left > 0f;
                    a.heat = Mathf.MoveTowards(a.heat, busy ? 1f : 0f, dt * 9f);
                    Vector3 side = Vector3.Cross(a.dir, Y).normalized;
                    float w = now * 2.1f + a.i;
                    // шов: горелка ведёт короткую строчку, сканер качает головой
                    Vector3 drift = !busy ? Vector3.zero : a.kind == "weld" || a.kind == "iron" ? Y * (Mathf.Sin(w * 0.9f) * 0.035f * a.k) + side * (Mathf.Sin(w * 7f) * 0.004f) : a.kind == "scan" ? side * (Mathf.Sin(w * 0.8f) * 0.10f) : Vector3.zero;
                    a.tip = Vector3.Lerp(a.tip, a.toT + drift + a.dir * (Mathf.Sin((1f - a.shake) * 34f) * a.shake * a.shake * 0.006f), 1f - Mathf.Exp(-14f * dt));
                    if (a.left <= 0f) { if (serving) Serve(a, body); else Idle(a); }
                }
                a.spinV = Mathf.MoveTowards(a.spinV, a.kind == "drive" && a.heat > 0.3f ? 1500f : 0f, dt * 5200f);
                a.spin = Mathf.Repeat(a.spin + a.spinV * dt, 360f);
                Pose(a, 1f - Mathf.Exp(-9f * dt));
                Noise(a, dt);
            }
        }

        void Noise(Arm a, float dt)
        {
            if (a.heat < 0.5f) return;
            a.next -= dt;
            if (a.next > 0f) return;
            bool big = a.k > 0.9f;
            if (a.kind == "weld" || a.kind == "iron")
            {
                a.next = big ? 0.07f : 0.16f;
                Vector3 p = a.real, n = -a.dir;
                float sd = Rnd(a) * 100f, fl = dock.y;
                int cnt = big ? 7 : 3;
                Energy.Play(0.7f, (b, t) => EnergyFx.Sparks(b, p, n, t, 0.7f, sd, cnt, big ? 3.0f : 1.6f, EnergyPal.Storm, 0.8f, 9.8f, big ? 0.0065f : 0.004f, fl));
                if (Rnd(a) < (big ? 0.16f : 0.05f)) Energy.Play(1.6f, (b, t) => EnergyFx.Smoke(b, p + Vector3.up * 0.05f, t, 1.6f, sd, 2, 0.16f, EnergyPal.Dust, 0.16f, 0.5f));
                Snd.At("weld", p, big ? 0.55f : 0.22f, (big ? 0.92f : 1.25f) + Rnd(a) * 0.16f, 0.13f);
            }
            else if (a.kind == "drive") { a.next = 0.34f; Snd.At("driver", a.real, big ? 0.5f : 0.25f, (big ? 0.95f : 1.35f) + Rnd(a) * 0.1f, 0.10f); }
            else a.next = 0.5f;
        }

        // дуга сварки, лучи сканера, плоскость кольца
        void Paint(EnergyBatch b, float time)
        {
            if (!on) return;
            for (int i = 0; i < arms.Count; i++)
            {
                Arm a = arms[i];
                if (a.heat < 0.05f) continue;
                if (a.kind == "weld" || a.kind == "iron")
                {
                    float f = 0.55f + 0.45f * EnergyFx.Rnd(Mathf.Floor(now * 34f) + i * 13f), k = a.heat * f * (a.k > 0.9f ? 1f : 0.4f);
                    b.Sprite(a.real, 0.34f * a.k, EnergyBatch.Glow, 0.1f, i, 0.9f * k, EnergyPal.Ice.a, EnergyPal.Ice.b);
                    b.Sprite(a.real, 0.10f * a.k, EnergyBatch.Flash, 0.25f, i + now * 9f, 2.4f * k, Vector3.one, EnergyPal.Ice.a);
                    b.Lit(a.real - a.dir * 0.08f, 0.5f, 1.9f * k, new Vector3(0.62f, 0.80f, 1f));
                    b.Streak(a.real, 0.30f * a.k * f, 0.010f, 0.3f, 0.7f * k, EnergyPal.Ice);
                }
                else if (a.kind == "scan")
                {
                    Vector3 s = Vector3.Cross(a.dir, Mathf.Abs(Vector3.Dot(a.dir, Y)) > 0.9f ? Z : Y).normalized, o = a.real;
                    float sw = Mathf.Sin(now * 2.6f) * 0.16f, L = serving ? 0.62f : 0.60f;
                    Vector3 cr = Vector3.Cross(a.dir, s);
                    for (int k = 0; k < 7; k++)
                    {
                        float u = (k - 3) / 3f;
                        fan.Clear(); fan.Add(o + s * (u * 0.10f)); fan.Add(o + a.dir * L + s * (u * 0.22f) + cr * sw);
                        b.Ribbon(fan, Thin, EnergyBatch.Glow, 0.35f, k, 0.24f * a.heat, new Vector3(0.5f, 1f, 0.95f), new Vector3(0.10f, 0.75f, 0.70f));
                    }
                    b.Lit(o + a.dir * L * 0.7f, 0.25f, 0.35f * a.heat, new Vector3(0.15f, 0.95f, 0.88f));
                }
            }
            if (hum > 0.02f)
            {
                Vector3 c = W(new Vector3(0f, ringY - 0.05f, -0.05f)), A = new Vector3(0.55f, 1f, 0.96f), B = new Vector3(0.08f, 0.80f, 0.74f);
                b.Decal(c, 1.38f, EnergyBatch.Ring, 0.12f, 3f, 0.55f * hum, A, B, 0f, Y);
                for (int k = 0; k < 24; k++)                                    // тонкие лучи от кольца к середине
                {
                    float q = k * Mathf.PI / 12f + now * 0.5f, l = 0.35f + 0.30f * EnergyFx.Rnd(k + Mathf.Floor(now * 12f));
                    Vector3 d = X * Mathf.Cos(q) + Z * Mathf.Sin(q);
                    fan.Clear(); fan.Add(c + d * 1.36f); fan.Add(c + d * (1.36f - l));
                    b.Ribbon(fan, Thin, EnergyBatch.Glow, 0.3f, k, 0.42f * hum, A, B);
                }
                b.Lit(c, 0.9f, 0.65f * hum, new Vector3(0.15f, 0.95f, 0.88f));
            }
        }

        readonly List<Vector3> fan = new List<Vector3>(2);
        static float Thin(float t) { return 0.0045f + 0.004f * t; }

        /// <summary>Сменили язык — у карты новый рисунок.</summary>
        public static void Repaint() { if (inst != null && inst.mat != null) inst.mat.SetTexture("_MainTex", ArenaData.Atlas); }
    }
}
