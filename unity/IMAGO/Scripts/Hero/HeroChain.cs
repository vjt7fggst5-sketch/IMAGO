using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Цепи костюма 1 — способность, а не оружие: Q работает с любым оружием в руках.
    /// Нажал Q — из запястья свободной руки летит цепь с наконечником (30 м, 80 м/с); держишь — тянет; отпустил — отцепился,
    /// скорость остаётся. Две цепи, по одной в каждой руке; каждая после выстрела восстанавливается 3 с (мимо — 1 с).
    /// • Стена, пол, потолок, стена мага — тянет тебя 28 м/с; долетел и держишь — висишь (миниганы при этом стреляют).
    /// • Пешка — притягивается к тебе и 0,6 с оглушена. Лучник — сдёрнут с неба, 1 с не взлетает.
    /// • Агнец, Исполин, Маг, Пастырь — летишь к ним сам (к Пастырю — к голове). Выстрелы в конце полёта — ×1,5.
    /// </summary>
    [DefaultExecutionOrder(70)]
    public class HeroChain : MonoBehaviour
    {
        public const float Range = 30f, Speed = 80f, Recharge = 3f, MissRecharge = 1f, HookDamage = 5f;
        public Transform cam;

        enum St { Idle, Fly, Self, Reel, Back }

        class Arm
        {
            public St st;
            public float charge = 1f, rate = 1f / Recharge, aim, pull, wave;
            public Vector3 tip, target, dir, local;
            public Transform stuck;              // за что зацепилась (может исчезнуть — тогда отцепляемся)
            public bool hasStuck, miss;
            public Enemy enemy;
            public Transform tr, tipTr;
            public Material mat;
            public MeshRenderer linkR, tipR;
        }

        readonly Arm[] arms = { new Arm(), new Arm() };
        HeroMotor motor;
        HeroView view;
        int active = -1;                         // какой рукой сейчас держим Q
        float blockT, clickT, boostT;
        static Mesh chainMesh;
        static readonly int ClipId = Shader.PropertyToID("_ClipZ"), WaveId = Shader.PropertyToID("_Wave");

        /// <summary>Заряд цепи 0..1: 0 — левая рука, 1 — правая.</summary>
        public float Charge(int i) { return arms[i].charge; }
        /// <summary>Цепь этой руки в деле: летит, тянет тебя или врага.</summary>
        public bool Busy(int i) { St q = arms[i].st; return q == St.Fly || q == St.Self || q == St.Reel; }
        /// <summary>Множитель урона: в конце подлёта к крупному врагу — ×1,5.</summary>
        public float DamageMul { get { return boostT > 0f ? 1.5f : 1f; } }

        float tipBack = 0.168f;             // от острия гарпуна до начала цепи

        void Start()
        {
            motor = GetComponent<HeroMotor>();
            view = GetComponent<HeroView>();
            if (cam == null && Camera.main != null) cam = Camera.main.transform;
            var model = ImagoModel.Load("Hero/hero_model");
            if (model == null) { enabled = false; return; }
            Mesh link = null, tip = null;
            foreach (var p in model.parts)
            {
                if (p.name == "ChainLink") link = p.mesh;
                if (p.name == "ChainTip") tip = p.mesh;
            }
            if (link == null || tip == null) { Debug.LogError("IMAGO: в модели героя нет звена цепи"); enabled = false; return; }
            float pitch = model.TableF("LINK", 0.0748f);
            tipBack = model.TableF("TIPBACK", 0.168f);
            if (chainMesh == null) chainMesh = Links(link, pitch, Mathf.CeilToInt((Range + 3f) / pitch));
            Texture2D tex = HeroView.LoadTex("Hero/hero_chain");
            for (int i = 0; i < 2; i++)
            {
                Arm a = arms[i];
                a.mat = HeroView.Mat("IMAGO_Chain", tex, 1f, false);
                a.tr = Obj("Chain " + (i == 0 ? "L" : "R"), chainMesh, a.mat, out a.linkR);
                a.tipTr = Obj("Chain tip " + (i == 0 ? "L" : "R"), tip, HeroView.Mat("IMAGO_ChainTip", tex, 1f, false), out a.tipR);
                Show(a, false);
            }
        }

        // длинная цепь одной сеткой: звенья вдоль +Z, каждое второе повёрнуто на четверть оборота
        static Mesh Links(Mesh link, float pitch, int n)
        {
            Vector3[] v = link.vertices, nr = link.normals;
            Vector2[] uv = link.uv;
            int m = v.Length;
            var V = new Vector3[m * n]; var N = new Vector3[m * n]; var UV = new Vector2[m * n]; var C = new Color32[m * n]; var T = new int[m * n];
            int[] t = link.triangles;
            for (int i = 0; i < n; i++)
            {
                Quaternion q = Quaternion.Euler(0f, 0f, (i & 1) == 0 ? 90f : 0f);       // первое звено вдето в ушко гарпуна, дальше через одно
                Vector2 row = new Vector2(0f, -0.125f * ((i * 7 + (i >> 2)) % 4));           // четыре разных звена вперемешку
                Vector3 o = new Vector3(0f, 0f, (i + 0.5f) * pitch);
                for (int k = 0; k < m; k++)
                {
                    V[i * m + k] = q * v[k] + o; N[i * m + k] = q * nr[k]; UV[i * m + k] = uv[k] + row;
                    C[i * m + k] = new Color32(255, 255, 255, 255);
                }
                for (int k = 0; k < t.Length && k < m; k++) T[i * m + k] = t[k] + i * m;
            }
            var mesh = new Mesh { name = "IMAGO_Chain" };
            mesh.indexFormat = IndexFormat.UInt32;
            mesh.vertices = V; mesh.normals = N; mesh.uv = UV; mesh.uv2 = new Vector2[m * n]; mesh.colors32 = C; mesh.triangles = T;
            mesh.bounds = new Bounds(new Vector3(0f, 0f, n * pitch * 0.5f), new Vector3(2f, 2f, n * pitch + 2f));
            return mesh;
        }

        static Transform Obj(string name, Mesh mesh, Material mat, out MeshRenderer mr)
        {
            var go = new GameObject(name);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat; mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false;
            return go.transform;
        }

        static void Show(Arm a, bool on)
        {
            if (a.linkR != null && a.linkR.enabled != on) a.linkR.enabled = on;
            if (a.tipR != null && a.tipR.enabled != on) a.tipR.enabled = on;
        }

        // ------------------------------------------------------------ выстрел и ход цепи

        void Update()
        {
            float dt = Time.deltaTime;
            boostT -= dt;
            var hh = HeroHealth.Instance;
            bool can = cam != null && motor != null && !motor.Flying && Cursor.lockState == CursorLockMode.Locked && (hh == null || !hh.Dead);
            bool held = can && Inp.Held(K.Q);
            if (active >= 0 && !held) Release(active);
            if (can && Inp.Down(K.Q)) Shoot();
            for (int i = 0; i < 2; i++) Tick(i, arms[i], dt);
        }

        void Shoot()
        {
            int side = Ready(0) ? 0 : Ready(1) ? 1 : -1;
            if (side < 0) { Snd.Play("dry", 0.6f, 0.8f); return; }
            if (active >= 0) Release(active);
            Arm a = arms[side];
            Physics.SyncTransforms();
            Vector3 o = cam.position, d = cam.forward;
            a.charge = 0f; a.enemy = null; a.stuck = null; a.hasStuck = false; a.miss = true;
            a.target = o + d * Range;
            RaycastHit hit;
            float world = Range;
            if (Physics.Raycast(o, d, out hit, Range, Layers.WorldMask, QueryTriggerInteraction.Ignore))
            {
                world = hit.distance; a.miss = false; a.target = hit.point; Stick(a, hit.transform);
            }
            // во врага попасть легче: толстый луч, но не сквозь стену
            if (Physics.SphereCast(o, 0.45f, d, out hit, Range, 1 << Layers.Body, QueryTriggerInteraction.Ignore) && hit.distance < world)
            {
                var hb = hit.collider.GetComponent<Hitbox>();
                var e = hb != null ? hb.owner as Enemy : null;
                if (e != null && !e.dead)
                {
                    a.enemy = e; a.miss = false; a.target = hit.point; Stick(a, hit.transform);
                }
            }
            // в штабе щит над оградой цепь не пропускает: за ним чужой город, туда не попасть
            float sh;
            if (Site.AtBase && ArenaData.ShieldHit(o, d, Mathf.Min(Range, (a.target - o).magnitude), out sh)) { a.miss = true; a.enemy = null; a.stuck = null; a.hasStuck = false; a.target = o + d * sh; }
            a.rate = 1f / (a.miss ? MissRecharge : Recharge);
            a.st = St.Fly; a.wave = 1f; a.aim = Mathf.Max(a.aim, 0.6f);
            a.tip = view != null ? view.Launch(side) : o;
            a.dir = (a.target - a.tip).normalized;
            active = side; blockT = 0f;
            Snd.Play("chainshot", 0.9f, Random.Range(0.95f, 1.08f));
            if (HeroHealth.Instance != null) HeroHealth.Instance.AddShake(0.12f);
        }

        bool Ready(int i) { return arms[i].charge >= 1f && arms[i].st == St.Idle; }

        static void Stick(Arm a, Transform t)
        {
            a.stuck = t; a.hasStuck = t != null;
            if (t != null) a.local = t.InverseTransformPoint(a.target);
        }

        void Release(int i)
        {
            Arm a = arms[i];
            if (a.st == St.Self && motor != null) motor.TetherEnd();
            if (a.st == St.Reel && a.enemy != null) a.enemy.ChainFree();
            if (a.st == St.Fly || a.st == St.Self || a.st == St.Reel) { a.st = St.Back; a.wave = 0.7f; }
            if (active == i) active = -1;
        }

        void Tick(int i, Arm a, float dt)
        {
            if (a.st == St.Idle || a.st == St.Back) a.charge = Mathf.Min(1f, a.charge + a.rate * dt);
            Vector3 from = view != null ? view.Launch(i) : cam.position;
            // точка едет вместе с тем, во что воткнулась
            if (a.hasStuck && a.st != St.Back && a.st != St.Idle)
            {
                if (a.stuck == null || (a.enemy != null && a.enemy.dead)) { Release(i); a.hasStuck = false; }
                else a.target = a.stuck.TransformPoint(a.local);
            }
            switch (a.st)
            {
                case St.Fly:
                {
                    Vector3 to = a.target - a.tip;
                    float step = Speed * dt, l = to.magnitude;
                    a.wave = Mathf.MoveTowards(a.wave, 0.35f, dt * 1.5f);
                    if (l > step) { a.dir = to / l; a.tip += a.dir * step; break; }
                    a.tip = a.target;
                    if (a.miss) { Release(i); break; }
                    Bite(i, a);
                    break;
                }
                case St.Self:
                {
                    a.tip = a.target; a.wave = Mathf.MoveTowards(a.wave, 0f, dt * 6f);
                    if (!motor.Tethered) { a.st = St.Back; a.wave = 0.7f; if (active == i) active = -1; break; }   // отцепил прыжок, рывок или удар
                    Vector3 point = a.enemy != null ? a.enemy.ChainAnchor : a.target;
                    motor.TetherMove(point);
                    float d = motor.TetherDist;
                    if (a.enemy != null)
                    {
                        if (d < 28f * 0.3f + a.enemy.radius) boostT = 0.3f;
                        if (d < a.enemy.radius + 1.7f)
                        {
                            motor.TetherHop(0.25f, 7f);
                            a.st = St.Back; if (active == i) active = -1;
                            break;
                        }
                    }
                    // цепь перегородило — рвётся
                    Vector3 chest = motor.transform.position + Vector3.up * 1.1f, v = point - chest;
                    float len = v.magnitude;
                    if (len > 1.6f && Physics.Raycast(chest, v / len, len - 0.6f, Layers.WorldMask, QueryTriggerInteraction.Ignore)) blockT += dt;
                    else blockT = 0f;
                    if (blockT > 0.35f) Release(i);
                    Rattle(dt);
                    break;
                }
                case St.Reel:
                {
                    a.tip = a.target; a.wave = Mathf.MoveTowards(a.wave, 0f, dt * 6f);
                    Vector3 hold = cam.position + Flat(cam.forward) * 0.4f + Vector3.down * 0.5f;
                    if (a.enemy == null || a.enemy.ChainPull(hold, dt)) Release(i);
                    Rattle(dt);
                    break;
                }
                case St.Back:
                {
                    Vector3 to = from - a.tip;
                    float step = Speed * 1.15f * dt + 0.02f, l = to.magnitude;
                    a.wave = Mathf.MoveTowards(a.wave, 0.2f, dt * 2f);
                    if (l <= step + 0.15f) { a.st = St.Idle; a.hasStuck = false; a.stuck = null; a.enemy = null; Snd.Play("clank", 0.25f, 1.9f); }
                    else a.tip += to / l * step;
                    break;
                }
            }
            // рука: вытянута, пока цепь летит, согнута — пока тянет
            bool outNow = a.st == St.Fly || a.st == St.Self || a.st == St.Reel;
            a.aim = Mathf.MoveTowards(a.aim, outNow ? 1f : 0f, dt * (outNow ? 14f : 4.5f));
            a.pull = Mathf.MoveTowards(a.pull, a.st == St.Reel ? 1f : a.st == St.Self ? 0.45f : 0f, dt * 7f);
            if (view != null) { view.aim[i] = a.aim * a.aim * (3f - 2f * a.aim); view.pull[i] = a.pull; }
        }

        static Vector3 Flat(Vector3 v) { v.y = 0f; return v.sqrMagnitude > 1e-6f ? v.normalized : Vector3.forward; }

        void Rattle(float dt)
        {
            clickT -= dt;
            if (clickT > 0f) return;
            clickT = 0.17f;
            Snd.Play("reel", 0.35f, Random.Range(0.92f, 1.08f));
        }

        // наконечник вошёл в цель
        void Bite(int i, Arm a)
        {
            Snd.At("chainhit", a.tip, 1f, Random.Range(0.9f, 1.05f));
            if (a.enemy != null)
            {
                a.enemy.TakeHit(new Hit { amount = HookDamage, point = a.tip, dir = a.dir, kind = HitKind.Bullet }, 1f, false);
                if (a.enemy.dead) { Release(i); return; }
                if (a.enemy.ChainLight) { a.st = St.Reel; return; }
            }
            else
            {
                Fx.Sparks(a.tip, -a.dir, new Color(1f, 0.8f, 0.5f, 1f), 7, 6f);
                Fx.Puff(a.tip, 0.15f, 0.8f, new Color(0.5f, 0.46f, 0.42f, 0.5f), 0.4f, -a.dir * 0.6f);
            }
            a.st = St.Self; blockT = 0f;
            motor.TetherStart(a.enemy != null ? a.enemy.ChainAnchor : a.target);
        }

        // ------------------------------------------------------------ вид: после того как встали руки

        void LateUpdate()
        {
            for (int i = 0; i < 2; i++)
            {
                Arm a = arms[i];
                bool on = a.st != St.Idle && view != null && view.Ready;
                Show(a, on);
                if (!on) continue;
                if (a.hasStuck && a.stuck != null && (a.st == St.Self || a.st == St.Reel)) a.tip = a.stuck.TransformPoint(a.local);
                Vector3 from = view.Launch(i), d = a.tip - from;
                float l = d.magnitude;
                if (l < 0.02f) { Show(a, false); continue; }
                Quaternion fwd = Quaternion.LookRotation(d / l, cam.up);
                a.tipTr.SetPositionAndRotation(a.tip, fwd);
                // сетка цепи растёт от наконечника к руке — звенья едут вместе с наконечником; лишнее обрезает шейдер
                float len = Mathf.Max(0.01f, l - tipBack);
                a.tr.SetPositionAndRotation(a.tip - d / l * tipBack, Quaternion.LookRotation(-d / l, cam.up));
                a.mat.SetFloat(ClipId, len);
                a.mat.SetFloat(WaveId, a.wave * Mathf.Min(0.16f, l * 0.012f));
            }
        }

        void OnDisable() { for (int i = 0; i < 2; i++) { if (motor != null) Release(i); Show(arms[i], false); } }
    }
}
