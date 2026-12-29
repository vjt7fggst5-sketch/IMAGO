using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Пастырь (Hive Mind) — босс. Анимация — те же формулы, что в 3D-просмотрщике (hive-anim.js), переписанные на C#.
    ///
    /// Фаза 1: висит «за шкирку» над площадью, его стерегут Пешки.
    ///   • Пальцы к вискам (2.6 с): крик в голову — 20 урона, если в этот миг он тебя видит (спрячься за укрытие);
    ///     Пешки рядом на 4 с ускоряются.
    ///   • Рука вверх (1.9 с): из-под земли вылезают две Пешки (не больше 10 рядом).
    ///   Тело почти не пробивается (×0.35) — стреляй в голову: на скорлупу 800 здоровья, каждая треть откалывает кусок,
    ///   на третьем голова раскалывается целиком.
    /// Фаза 2 (1600 ХП, голова голая, по телу — вполовину): летает вокруг героя на 10–14 м и высоте 4–8 м, атакует подряд:
    ///   крик (1.5 с, 15 урона) и сгусток с пальца (1.05 с) — летит за тобой, 25 урона, его можно сбить.
    ///   Пешки срываются с охраны и бегут на героя быстрее.
    /// В обеих фазах (24.12, позы — HiveActs.cs): луч из пальца — сперва тонкая нить и черта на полу, потом режет поперёк; хлопок — кольцо по земле,
    ///   перепрыгни; камни — поднимает пять обломков и бросает по одному, их можно сбить. Только во второй: копья с неба — круги под ногами;
    ///   падение — комком и криком, потом стрелой в героя: промахнулся — висит у земли, и урон по нему полный.
    /// </summary>
    public class HiveMind : Enemy
    {
        const float HOVER1 = 1.05f, HOVER2 = 1.30f, TRANS_T = 2.6f, FLESH_IN_DEFAULT = 0.83f;
        const float TAU = Mathf.PI * 2f;
        static readonly Vector3[] TEMPLE1 = { new Vector3(0f, -23.9f, -12.9f), new Vector3(-73.2f, 7.3f, 53.3f), new Vector3(-84.4f, -2.7f, 0f), new Vector3(-52.4f, 0f, -45.7f) };
        static readonly Vector3[] TEMPLE2 = { new Vector3(0f, -15.9f, -11.1f), new Vector3(-75.7f, 0.8f, 45f), new Vector3(-82.4f, -0.1f, 0f), new Vector3(-47.2f, 0f, -47.9f) };

        // кости по порядку просмотрщика
        const int HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4;
        // для каждой стороны (0 — L, sg = +1; 1 — R, sg = −1): ключица, плечо, предплечье, кисть, бедро, голень, стопа, носок, указательный, пальцы, большой, пальцы2
        static readonly int[][] SIDE =
        {
            new[] { 9, 10, 11, 12, 17, 18, 19, 20, 24, 25, 26, 28 },
            new[] { 5, 6, 7, 8, 13, 14, 15, 16, 21, 22, 23, 27 }
        };
        static readonly float[] SG = { 1f, -1f };
        const int CLAV = 0, UA = 1, FA = 2, HAND = 3, THIGH = 4, SHIN = 5, FOOT = 6, TOE = 7, INDEX = 8, FING = 9, THUMB = 10, FING2 = 11;

        readonly HivePose P = new HivePose(), P1 = new HivePose(), P2 = new HivePose(), Q = new HivePose(), D = new HivePose();

        ImagoRig rig;
        ImagoRigLite lite;
        Transform[] B;
        Vector3 hipsRest;
        Material bodyMat, shellMat, fleshMat;

        // скорлупа и мясо
        class Shell { public Transform tr; public int chunk; public Vector3 dir; public float breakAt = -1f; public bool broken; public MeshRenderer mr; }
        readonly List<Shell> shells = new List<Shell>();
        Renderer fleshRenderer;
        Vector3 ballC;
        float fleshIn = FLESH_IN_DEFAULT, ballR = 0.3f;
        readonly Vector3[] chunkDir = new Vector3[3];
        readonly float[] open = new float[3], openGoal = new float[3];
        float all;

        // состояние
        public int phase = 1;
        int chunks;
        float t, trans = -1f, w2, hitT = 99f;
        enum Atk { None, Temples, Up, Beam, Clap, Rocks, Rain, Dive }
        Atk atk = Atk.None;
        int atkSide = 1;      // 0 — L, 1 — R
        float atkT, atkDur, gap = 1.5f, seenT;
        // длительность и перезарядка в фазах 1 и 2, урон, с какого расстояния не начинает
        static readonly float[] Dur1 = { 0f, 2.6f, 1.9f, 3.3f, 2.0f, 4.6f, 2.6f, 2.9f }, Dur2 = { 0f, 1.5f, 1.05f, 2.7f, 1.5f, 3.8f, 2.6f, 2.9f };
        static readonly float[] Cd1 = { 0f, 5f, 6.5f, 8f, 9f, 12f, 99f, 99f }, Cd2 = { 0f, 3f, 0f, 5f, 6f, 9f, 7f, 7f }, Range = { 0f, 999f, 999f, 46f, 26f, 44f, 40f, 26f };
        static readonly float[] Hurt1 = { 0f, 20f, 25f, 18f, 22f, 16f, 22f, 26f }, Hurt2 = { 0f, 15f, 25f, 16f, 20f, 16f, 22f, 26f };
        readonly float[] cd = { 0f, 2f, 4f, 6f, 3f, 9f, 1.5f, 3f }, want = new float[8];
        Atk last = Atk.None;
        // луч: середина и направление черты, где сейчас (−1…1); камни в воздухе; копья; падение
        const float BeamFrom = 0.40f, BeamTo = 0.80f, BeamHalf = 6.5f, BeamR = 0.55f, SpearR = 1.55f, SpearWait = 0.85f, SpearStep = 0.14f, DiveGo = 0.27f, DiveEnd = 0.52f, DiveV = 36f;
        const int Spears = 7;
        class Rock { public Projectile p; public float an, r, wait, t; public Vector3 from; public bool free; }
        class Lance { public Vector3 p; public float t, seed; public bool done; }
        readonly List<Rock> rocks = new List<Rock>();
        readonly List<Lance> lances = new List<Lance>();
        readonly List<Vector3> trail = new List<Vector3>();
        Vector3 beamMid, beamDir, diveDir;
        float beamS = -1f, beamHurt, beamMark, diveLeft, diveY, exposed;
        bool beamAim, beamOn, diving, landed, diveHit;
        int thrown;
        bool atkFired;
        float glowK;                     // сила свечения у пальцев (0..1)
        Vector3 vel, flyTarget;
        float flyAngle, flyR = 12f, flyAlt = 6f, repick;
        Vector3 anchor;
        public readonly List<PawnAI> guards = new List<PawnAI>();
        public Transform pawnParent;

        public static HiveMind Spawn(Vector3 groundPos, float yaw, Transform parent)
        {
            var model = ImagoModel.Load("Hive/hive_model");
            if (model == null) return null;
            var root = new GameObject("Hive Mind (Пастырь)");
            if (parent != null) root.transform.SetParent(parent, false);
            root.transform.SetPositionAndRotation(groundPos + Vector3.up * 1.6f, Quaternion.Euler(0f, yaw, 0f));
            var h = root.AddComponent<HiveMind>();
            h.Build(model);
            h.anchor = root.transform.position;
            return h;
        }

        void Build(ImagoModel model)
        {
            Texture tex = ImagoModel.Tex("Hive/hive_tex", false), flesh = ImagoModel.Tex("Hive/hive_flesh", true);
            bodyMat = ImagoModel.MarbleMat("IMAGO_Hive", tex, flesh, true, 0.42f, 5f / 16f);
            shellMat = ImagoModel.MarbleMat("IMAGO_HiveShell", tex, flesh, true, 0.42f, 0f);
            fleshMat = new Material(Shader.Find("IMAGO/HeadFlesh") ?? Resources.Load<Shader>("ImagoHeadFlesh")) { name = "IMAGO_HiveFlesh" };      // мышцы, жилы, мокрый блеск; шар двигает видеокарта
            fleshMat.SetTexture("_MainTex", FleshTex());
            var mats = new Material[6];
            mats[ImagoModel.MatMarble] = bodyMat; mats[ImagoModel.MatVColor] = shellMat;
            mats[ImagoModel.MatFlesh] = fleshMat; mats[ImagoModel.MatShell] = shellMat;
            rig = model.Build(transform, mats, new Vector3(3f, 4.6f, 3f));
            B = rig.bones;
            bones = B;
            hipsRest = rig.hipsRest;
            lite = new ImagoRigLite(B);
            ballC = model.TableV3("BALL_C", new Vector3(0f, 0.21f, 0.04f));
            fleshIn = model.TableF("FLESH_IN", FLESH_IN_DEFAULT);
            // куски скорлупы
            foreach (var rp in rig.rigidParts)
            {
                if (!rp.part.name.StartsWith("Shell")) continue;
                var s = new Shell { tr = rp.tr, mr = rp.renderer, chunk = -1, dir = Vector3.up };
                float[] ex = rp.part.extra;
                if (ex != null && ex.Length >= 4) { s.chunk = Mathf.RoundToInt(ex[0]); s.dir = new Vector3(ex[1], ex[2], ex[3]).normalized; }
                shells.Add(s);
            }
            float[] cd = model.Table("CHUNK_DIRS");
            for (int k = 0; k < 3; k++)
            {
                chunkDir[k] = cd != null && cd.Length >= 9 ? new Vector3(cd[k * 3], cd[k * 3 + 1], cd[k * 3 + 2]).normalized : Vector3.up;
                foreach (var s in shells) if (s.chunk == k) chunkDir[k] = s.dir;
            }
            // мясо под скорлупой: своя копия сетки с гладкими нормалями; дышит и вспухает в шейдере (ImagoHeadFlesh)
            Transform fl;
            if (rig.partObjects.TryGetValue("Flesh", out fl))
            {
                var mf = fl.GetComponent<MeshFilter>();
                fleshRenderer = fl.GetComponent<MeshRenderer>();
                var fleshMesh = Instantiate(mf.sharedMesh);
                mf.sharedMesh = fleshMesh;
                Vector3[] fDir = fleshMesh.normals;
                var uv2 = new List<Vector2>();
                fleshMesh.GetUVs(1, uv2);
                var fRad = new float[fDir.Length];
                for (int i = 0; i < fRad.Length; i++) { fRad[i] = i < uv2.Count ? uv2[i].x : 0.25f; ballR = Mathf.Max(ballR, fRad[i]); }
                fleshMesh.tangents = SmoothNormals(fDir, fRad, fleshMesh.triangles);
                fleshMesh.bounds = new Bounds(ballC, Vector3.one * 1.2f);
            }
            fleshMat.SetFloat("_In", fleshIn);
            fleshMat.SetVector("_C", ballC);
            fleshMat.SetVector("_D0", chunkDir[0]);
            fleshMat.SetVector("_D1", chunkDir[1]);
            fleshMat.SetVector("_D2", chunkDir[2]);
            var jc = gameObject.AddComponent<JointCracks>();
            jc.Init(lite, new[] { bodyMat });
            AddTint(bodyMat); AddTint(shellMat); AddTint(fleshMat);
            shardMat = bodyMat;
            // попадания: корпус, руки, ноги; голова — шар вокруг мяса (слабое место)
            HumanHitboxes(lite, 0.3f, 0f, 0.11f, 1f);
            if (lite.Head != null) Sphere(lite.Head, ballC, ballR + 0.08f, 1.5f, true);
            lively = new Life(transform, B, hipsRest, Life.Hive);
            local = new Quaternion[B.Length];
            for (int i = 0; i < local.Length; i++) local[i] = Quaternion.identity;
            // свечение на кончиках пальцев
            Energy.Attach(this, DrawTips);
            tipL = model.TableV3("TIP_L", new Vector3(0f, -0.14f, 0.04f));
            tipR = model.TableV3("TIP_R", new Vector3(0f, -0.14f, 0.05f));
            indexL = lite.Find("Index.L"); indexR = lite.Find("Index.R");
        }

        Quaternion[] local;
        Vector3 tipL, tipR;
        Transform indexL, indexR;

        void Start()
        {
            title = "ПАСТЫРЬ";
            boss = true;
            maxHp = hp = ShellHp + FleshHp;
            radius = 0.6f; height = 3.1f;
            orbs = 14; orbChance = 1f; blood = 1.4f;
            flying = true;
        }

        public override Vector3 Center { get { return lite != null && lite.Chest != null ? lite.Chest.position : transform.position + Vector3.up * 2f; } }
        public override Vector3 Eye { get { return lite != null && lite.Head != null ? lite.Head.TransformPoint(ballC) : transform.position + Vector3.up * 2.8f; } }

        // ---------------------------------------------------------------- урон и фазы

        /// <summary>Скорлупа 40 и голая голова 80 револьверных выстрелов: вместе 120 — между Gabriel (100) и Minos Prime (130).</summary>
        public const float ShellHp = 800f, FleshHp = 1600f;
        protected override bool HeadForAll { get { return true; } }

        protected override void OnAlert() { Snd.At("bossvoice", Eye); }
        protected override float ModifyDamage(Hit h, float dmg, bool weak)
        {
            if (trans >= 0f) return 0f;
            if (exposed > 0f) return Mathf.Min(dmg * (weak ? 1.15f : 1f), phase == 1 ? Mathf.Max(0f, hp - FleshHp) : 1e9f);      // промахнулся падением — открыт
            if (phase == 1)
            {
                float d = weak ? dmg : dmg * 0.35f;
                return Mathf.Min(d, Mathf.Max(0f, hp - FleshHp));   // первая фаза кончается только расколом головы
            }
            return weak ? dmg : dmg * 0.5f;
        }

        /// <summary>Цепь тянет прямо к голове — его слабому месту.</summary>
        public override Vector3 ChainAnchor { get { return Eye; } }

        protected override void OnHurt(Hit h, float dmg, bool weak)
        {
            if (phase != 1 || trans >= 0f) return;
            while (chunks < 3 && ShellHp + FleshHp - hp >= (chunks + 1) * ShellHp / 3f - 0.01f) BreakChunk();
        }

        void BreakChunk()
        {
            foreach (var s in shells) if (s.chunk == chunks) BreakShell(s, 1f);
            openGoal[chunks] = 1f;
            chunks++;
            atk = Atk.None;
            Snd.At("shellcrack", Eye);
            Gore.Spray(Eye, Vector3.up, 50f, 8f, 0.9f, 0.06f, 1.3f);
            Gore.Puff(Eye, 0.4f, 1.8f, new Color(0.42f, 0.015f, 0.012f, 0.85f), 0.7f, Vector3.up * 0.5f);
            if (chunks == 3)
            {
                trans = 0f; hitT = 99f;
                invulnerable = true;
                hp = FleshHp;
                foreach (var s in shells) if (s.chunk < 0) s.breakAt = 0.10f + (1f - s.dir.y) * 0.14f + Random.value * 0.12f;
                Snd.At("bossscream", Eye);
                Battle.BossPhase2();
            }
            else hitT = 0f;
        }

        void BreakShell(Shell s, float power)
        {
            if (s.broken) return;
            s.broken = true;
            Vector3 d = lite.Head != null ? lite.Head.TransformDirection(s.dir) : s.dir;
            s.tr.SetParent(Fx.Root, true);
            s.tr.gameObject.layer = 2;
            Physics.IgnoreLayerCollision(2, Layers.Body); Physics.IgnoreLayerCollision(2, 2);      // куски не цепляются ни за него самого, ни друг за друга — сразу разлетаются
            var mf = s.tr.GetComponent<MeshFilter>();
            var bc = s.tr.gameObject.AddComponent<BoxCollider>();
            if (mf != null && mf.sharedMesh != null) { bc.center = mf.sharedMesh.bounds.center; bc.size = Vector3.Max(mf.sharedMesh.bounds.size, Vector3.one * 0.05f); }
            var rb = s.tr.gameObject.AddComponent<Rigidbody>();
            rb.mass = 2f;
            rb.linearVelocity = d * (2.2f + Random.value * 1.8f * power) + new Vector3(Random.Range(-0.6f, 0.6f), 1.6f + Random.value * 1.6f, Random.Range(-0.6f, 0.6f)) + vel * 0.5f;
            rb.angularVelocity = Random.onUnitSphere * (4f + Random.value * 7f);
            s.tr.gameObject.AddComponent<ShardLife>().life = 4.2f;
        }

        protected override void Die(Hit h)
        {
            foreach (var s in shells) if (!s.broken) BreakShell(s, 1.5f);
            Shatter.Body(B, Center, 1.5f, 46, h.dir * 2f, 3f, headKill);
            Gore.Spray(Eye, Vector3.up, 90f, 10f, 0.9f, 0.07f, 1.3f);
            Snd.Play("bossdie");
            var hh = Hero;
            if (hh != null) hh.AddShake(0.9f);
            Destroy(gameObject);
        }

        protected override void OnDestroy()
        {
            base.OnDestroy();
        }

        // ---------------------------------------------------------------- мозг

        void Update()
        {
            float dt = Time.deltaTime;
            if (!BaseTick(dt) || dead) return;
            hitT += dt;
            Vector3 to = HeroFeet - transform.position; to.y = 0f;
            float dist = to.magnitude;

            if (!alerted && HeroAlive)
            {
                seenT = SeesHero(55f) ? seenT + dt : 0f;
                if (seenT > 0.4f || dist < 20f) Alert();
            }

            // переход во вторую фазу
            if (trans >= 0f)
            {
                trans += dt;
                foreach (var s in shells) if (!s.broken && s.breakAt >= 0f && trans >= s.breakAt) BreakShell(s, 1.3f);
                all = Smooth((trans - 0.12f) / 0.55f);
                w2 = Smooth((trans - 0.9f) / 1.3f);
                if (trans >= TRANS_T)
                {
                    trans = -1f; phase = 2; w2 = 1f; invulnerable = false;
                    gap = 0.6f;
                    foreach (var p in guards) if (p != null) { p.frenzy = true; p.guardCenter = null; p.Alert(); }
                    for (int i = 0; i < All.Count; i++) { var pa = All[i] as PawnAI; if (pa != null) { pa.frenzy = true; pa.guardCenter = null; } }
                    flyAngle = Mathf.Atan2(transform.position.z - HeroFeet.z, transform.position.x - HeroFeet.x);
                }
            }
            for (int k = 0; k < 3; k++) open[k] += (openGoal[k] - open[k]) * Mathf.Min(1f, dt * 7f);

            // атаки
            for (int k = 1; k < cd.Length; k++) cd[k] -= dt;
            exposed = Mathf.Max(0f, exposed - dt);
            TickLances(dt);
            if (atk != Atk.None)
            {
                atkT += dt;
                float u = atkT / atkDur;
                if (atk == Atk.Temples || atk == Atk.Up) { if (!atkFired && u >= (atk == Atk.Temples ? 0.5f : 0.42f)) { atkFired = true; Fire(); } }
                else if (atk == Atk.Beam) DoBeam(u, dt);
                else if (atk == Atk.Clap) DoClap(u);
                else if (atk == Atk.Rocks) DoRocks(u);
                else if (atk == Atk.Rain) DoRain(u);
                else DoDive(u, dt);
                if (atkT >= atkDur) { atk = Atk.None; gap = phase == 1 ? Random.Range(1.2f, 2.2f) : Random.Range(0.5f, 1.05f); }
            }
            else if (alerted && trans < 0f && HeroAlive)
            {
                gap -= dt;
                if (gap <= 0f) ChooseAttack(dist);
            }

            // движение
            if (phase == 1 || trans >= 0f)
            {
                // висит у своей точки, медленно поворачивается к герою
                vel = Vector3.zero;
                Vector3 p = anchor;
                transform.position = Vector3.Lerp(transform.position, p, Mathf.Min(1f, dt * 2f));
                if (alerted) TurnTo(to, atk == Atk.Beam ? 22f : 50f, dt);
            }
            else if (!(atk == Atk.Dive && diving)) Fly(dt, to);
        }

        // что умеет сейчас и насколько хочет: герой высоко — не хлопает, не видно — не целится; дважды подряд одно и то же не делает
        void ChooseAttack(float dist)
        {
            bool low = HeroFeet.y - GroundY(HeroFeet, HeroFeet.y - 3f, 0.3f, 3.3f) < 1.5f, see = SeesHero(50f);
            int alive = 0;
            foreach (var g in guards) if (g != null && !g.dead) alive++;
            bool one = phase == 1;
            want[(int)Atk.Up] = one ? (alive < 10 ? 3f : 0f) : 2.6f;
            want[(int)Atk.Temples] = one ? 2.2f : 1.5f;
            want[(int)Atk.Beam] = see ? (one ? 2.4f : 1.7f) : 0f;
            want[(int)Atk.Clap] = low && dist < 22f ? (one ? 2f : 1.2f) : 0f;
            want[(int)Atk.Rocks] = see ? (one ? 1.8f : 1.1f) : 0f;
            want[(int)Atk.Rain] = one ? 0f : 1.7f;
            want[(int)Atk.Dive] = !one && see && low && dist > 5f ? 1.8f : 0f;
            float sum = 0f;
            for (int k = 1; k < want.Length; k++) { if (cd[k] > 0f || k == (int)last || dist > Range[k]) want[k] = 0f; sum += want[k]; }
            int side = Random.value < 0.5f ? 0 : 1;
            if (sum <= 0f) { if (one) gap = 0.4f; else StartAttack(Atk.Up, side); return; }
            float r = Random.value * sum;
            for (int k = 1; k < want.Length; k++)
            {
                r -= want[k];
                if (want[k] > 0f && r <= 0f) { StartAttack((Atk)k, side); return; }
            }
            StartAttack(Atk.Up, side);
        }

        void StartAttack(Atk a, int side)
        {
            bool two = phase == 2;
            atk = a; atkSide = side; atkT = 0f; atkFired = false;
            atkDur = (two ? Dur2 : Dur1)[(int)a];
            cd[(int)a] = (two ? Cd2 : Cd1)[(int)a];
            last = a == Atk.Up ? Atk.None : a;
            beamAim = beamOn = diving = landed = diveHit = false; beamS = -1f; beamHurt = -9f; thrown = 0;
            Vector3 e = Eye;
            switch (a)
            {
                case Atk.Temples: Snd.At("psycharge", e, 0.9f, two ? 1.45f : 1f); break;
                case Atk.Up: Snd.At("charge2", e, 0.6f, two ? 1.4f : 0.9f); break;
                case Atk.Beam: Snd.At("beamup", e, 1f, two ? 1.15f : 1f); break;
                case Atk.Clap: Snd.At("clapup", e, 1f, two ? 1.2f : 1f); break;
                case Atk.Rocks: Snd.At("rocklift", e); break;
                case Atk.Rain: Snd.At("bossvoice", e, 0.8f, 1.35f); break;
                case Atk.Dive: Snd.At("divescream", e); break;
            }
        }

        float Damage { get { return (phase == 2 ? Hurt2 : Hurt1)[(int)atk]; } }

        // ---------------------------------------------------------------- «Перст»: тонкая линия ведёт взглядом, потом луч режет поперёк; фаза 2 — туда и обратно

        void Beam(float at, out Vector3 from, out Vector3 end, out Vector3 n, out bool hit)
        {
            from = TipWorld(atkSide);
            Vector3 d = (beamMid + beamDir * (at * BeamHalf) - from).normalized;
            RaycastHit h;
            hit = Physics.Raycast(from, d, out h, 70f, Layers.WorldMask, QueryTriggerInteraction.Ignore);
            end = hit ? h.point : from + d * 70f; n = hit ? h.normal : Vector3.up;
        }

        void DoBeam(float u, float dt)
        {
            Vector3 f = HeroFeet, goal = f + Vector3.up * 0.35f;
            var hh = Hero;
            if (!beamAim)
            {
                beamAim = true; beamMid = goal;
                Vector3 t0 = f - transform.position; t0.y = 0f; t0 = t0.sqrMagnitude > 0.01f ? t0.normalized : transform.forward;
                float g = SG[atkSide];
                beamDir = new Vector3(t0.z * g, 0f, -t0.x * g);                               // ведёт от своей руки внутрь
            }
            beamMid += (goal - beamMid) * Mathf.Min(1f, dt * (u < BeamFrom ? 5f : 0.9f));     // пока целится — следит за героем, потом почти отпускает
            float w = Mathf.Clamp01((u - BeamFrom) / (BeamTo - BeamFrom));
            beamS = phase == 2 ? (w < 0.5f ? -1f + 2f * Smooth(w * 2f) : 1f - 2f * Smooth(w * 2f - 1f)) : -1f + 2f * Smooth(w);
            beamOn = u >= BeamFrom && u < BeamTo;
            if (!beamOn) return;
            if (!atkFired) { atkFired = true; Snd.At("beam", Eye, 1f, phase == 2 ? 1.1f : 1f); if (hh != null) hh.AddShake(0.2f); }
            Vector3 a, c, n;
            bool hit;
            Beam(beamS, out a, out c, out n, out hit);
            if (HeroAlive && Time.time - beamHurt > 0.65f && Projectile.SegSegDist(a, c, f + Vector3.up * 0.3f, f + Vector3.up * Mathf.Max(0.4f, hh.BodyHeight - 0.25f)) < BeamR + 0.35f && hh.Damage(Damage, a, 5f)) beamHurt = Time.time;
            beamMark -= dt;
            if (beamMark > 0f || !hit) return;
            beamMark = 0.045f;
            Gore.Mark(c, n, 0.42f, Gore.Spot.Soot);
            Fx.Sparks(c, n, new Color(1f, 0.4f, 0.6f, 1f), 5, 7f);
            Gore.Puff(c, 0.16f, 0.9f, new Color(0.46f, 0.34f, 0.5f, 0.5f), 0.6f, n * 1.6f);
            City.Boom(c, 0.8f, 12f);
        }

        // ---------------------------------------------------------------- «Хлопок»: кольцо по земле — перепрыгнуть

        void DoClap(float u)
        {
            if (atkFired || u < 0.49f) return;
            atkFired = true;
            Vector3 c = Center, f = transform.forward, hands = c + f * 0.9f + Vector3.up * 0.35f, at = transform.position;
            float own = GroundY(at, at.y - 1.6f, 1.6f, 41.6f), his = GroundY(HeroFeet, -999f, 0.3f, 6.3f), sd = Random.value * 90f;
            at.y = his > -900f && Mathf.Abs(his - own) < 4f ? his : own;                      // кольцо идёт по полу героя
            Shockwave s = Shockwave.Spawn(at, phase == 2 ? 17f : 14f, phase == 2 ? 26f : 30f, Damage, EnergyPal.Psy);
            s.knock = 8f;
            Energy.Play(0.8f, (b, t) => EnergyFx.Burst(b, hands, f, t, 0.9f, sd, EnergyPal.Psy));
            Energy.Play(0.5f, (b, t) => b.Bend(hands, 2f + 26f * t, EnergyBatch.Wave, t / 0.5f, 0.10f));
            Snd.At("clap", c, 1f, Random.Range(0.96f, 1.04f));
            City.Boom(c, 9f, 10f);
            if (Casings.I != null) Casings.I.Push(at, 14f, 5f);
            if (Hero != null) Hero.AddShake(0.35f);
        }

        // ---------------------------------------------------------------- «Камни»: поднимает обломки вокруг себя и бросает по одному; их можно сбить

        void DoRocks(float u)
        {
            if (!atkFired && u > 0.08f)
            {
                atkFired = true; rocks.Clear();
                Vector3 me = transform.position;
                for (int i = 0; i < HiveActs.RockAt.Length; i++)
                {
                    float an = i / (float)HiveActs.RockAt.Length * TAU + 0.4f, r = Random.Range(3.2f, 5.2f);
                    var p = new Vector3(me.x + Mathf.Cos(an) * r, me.y, me.z + Mathf.Sin(an) * r);
                    p.y = GroundY(p, me.y - 1.6f, 1f, 31f);
                    var go = new GameObject("Hive Rock");
                    go.transform.SetParent(Fx.Root, false);
                    go.transform.position = p + Vector3.down * 0.3f;
                    go.transform.localScale = Vector3.one * Random.Range(0.45f, 0.61f);
                    Gore.Rock(go);
                    var pr = go.AddComponent<Projectile>();
                    pr.gravity = 9f; pr.radius = 0.42f; pr.damage = Damage; pr.knock = 6f; pr.splash = 2.1f; pr.life = 6f; pr.shardsOnImpact = true;
                    pr.faceVelocity = false; pr.spin = Random.insideUnitSphere * 200f; pr.blastPal = EnergyPal.Psy;
                    pr.MakeShootable(26f, 1.35f);
                    var k = new Rock { p = pr, an = an, r = r, wait = i * 0.05f, from = go.transform.position };
                    pr.held = q => Hold(k);
                    rocks.Add(k);
                    Gore.Puff(p + Vector3.up * 0.1f, 0.5f, 1.8f, new Color(0.46f, 0.41f, 0.38f, 0.6f), 0.9f, Vector3.up * 1.2f);
                    Gore.Mark(p + Vector3.up * 0.02f, Vector3.up, 0.9f, Gore.Spot.Soot);
                }
                if (Casings.I != null) Casings.I.Push(me + Vector3.down * 1.4f, 7f, 2f);
            }
            while (atkFired && thrown < rocks.Count && u >= HiveActs.RockAt[thrown])
            {
                Rock k = rocks[thrown++];
                if (k.p == null) continue;
                Vector3 from = k.p.transform.position;
                float v = phase == 2 ? 26f : 23f;
                Vector3 d = HeroChest + HeroVel * (Mathf.Min(0.5f, (HeroChest - from).magnitude / v) * 0.55f) - from;
                float T = Mathf.Max(0.05f, d.magnitude / v), sd = Random.value * 30f;
                k.free = true; k.p.velocity = d / T + Vector3.up * (0.5f * 9f * T);
                Vector3 dir = d.normalized;
                Energy.Play(0.5f, (b, t) => EnergyFx.Burst(b, from, dir, t, 0.42f, sd, EnergyPal.Psy));
                Snd.At("throw", from, 1f, Random.Range(0.8f, 0.95f));
            }
        }

        // камень в её руках: поднимается и кружит рядом; false — отпустила (бросила, погибла или атака сорвалась)
        bool Hold(Rock k)
        {
            if (k.free) return false;
            if (this == null || dead || atk != Atk.Rocks) { k.free = true; k.p.velocity = Vector3.zero; return false; }
            k.t += Time.deltaTime;
            float s = Smooth((k.t - k.wait) / 1.1f), a = k.an + k.t * 0.9f, r = k.r * (1f - 0.35f * s);
            Vector3 q = transform.position + new Vector3(Mathf.Cos(a) * r, 1.9f + 0.35f * Mathf.Sin(k.t * 2.3f + k.an * 3f) + 0.5f * Mathf.Sin(k.an * 5f), Mathf.Sin(a) * r);
            k.p.transform.position = Vector3.Lerp(k.from, q, s);
            k.p.transform.Rotate(new Vector3(40f, 55f, 0f) * Time.deltaTime, Space.Self);
            return true;
        }

        // ---------------------------------------------------------------- «Копья»: круги под ногами, потом копья с неба

        void DoRain(float u)
        {
            if (atkFired || u < 0.16f) return;
            atkFired = true;
            Vector3 f = HeroFeet, v = HeroVel;
            for (int i = 0; i < Spears; i++)
            {
                float an = Random.value * TAU, r = i == 0 ? 0f : Random.Range(1.8f, 7f), lead = i < 2 ? 0.5f : 0f;
                var p = new Vector3(f.x + v.x * lead + Mathf.Cos(an) * r, f.y, f.z + v.z * lead + Mathf.Sin(an) * r);
                p.y = GroundY(p, -999f, 2f, 15f);
                if (p.y < -900f) continue;
                lances.Add(new Lance { p = p, t = -i * SpearStep, seed = Random.value * 90f });
            }
            Snd.At("spearmark", f, 0.8f);
        }

        void TickLances(float dt)
        {
            for (int i = lances.Count - 1; i >= 0; i--)
            {
                Lance s = lances[i];
                s.t += dt;
                if (!s.done && s.t >= SpearWait)
                {
                    s.done = true;
                    Snd.At("spear", s.p, 0.9f, Random.Range(0.92f, 1.1f), 0.04f);
                    Gore.Mark(s.p + Vector3.up * 0.02f, Vector3.up, 1.3f, Gore.Spot.Soot);
                    for (int k = 0; k < 5; k++) Gore.Throw(s.p + Vector3.up * 0.15f, new Vector3(Random.Range(-3.5f, 3.5f), Random.Range(2.5f, 6f), Random.Range(-3.5f, 3.5f)), Random.Range(0.07f, 0.17f), Gore.Bit.Stone);
                    Gore.Puff(s.p + Vector3.up * 0.2f, 0.5f, 2f, new Color(0.5f, 0.42f, 0.5f, 0.5f), 0.7f, Vector3.up * 1.4f);
                    Vector3 d = HeroFeet - s.p;
                    if (HeroAlive && new Vector2(d.x, d.z).magnitude < SpearR + 0.2f && d.y > -0.8f && d.y < 2.6f) Hero.Damage(Hurt2[(int)Atk.Rain], s.p, 5f);
                    City.Boom(s.p + Vector3.up * 0.8f, 1.6f, 14f);
                    if (Hero != null) Hero.AddShake(0.22f / (1f + d.magnitude * 0.15f));
                }
                if (s.t > SpearWait + 0.7f) lances.RemoveAt(i);
            }
        }

        // ---------------------------------------------------------------- «Падение»: летит в героя; промахнулся — висит у земли открытый, бей

        void DoDive(float u, float dt)
        {
            if (u < DiveGo) { vel *= Mathf.Max(0f, 1f - dt * 5f); vel.y += dt * 5f; transform.position += vel * dt; return; }
            if (!atkFired)
            {
                atkFired = true; diving = true;
                Vector3 d = HeroFeet + Vector3.up * 0.5f + HeroVel * 0.18f - transform.position, s0 = Eye;
                diveDir = d.normalized; diveLeft = d.magnitude + 1.5f;
                float sd = Random.value * 90f;
                Vector3 dir = diveDir;
                Snd.At("divego", s0);
                Energy.Play(0.4f, (b, t) => EnergyFx.Burst(b, s0, dir, t, 0.8f, sd, EnergyPal.Psy));
                Vector3 flat = new Vector3(diveDir.x, 0f, diveDir.z);
                if (flat.sqrMagnitude > 1e-4f) transform.rotation = Quaternion.LookRotation(flat.normalized, Vector3.up);
            }
            if (diving && !landed)
            {
                float s = Mathf.Min(DiveV * dt, diveLeft);
                RaycastHit w;
                bool wall = Physics.SphereCast(transform.position + Vector3.up * 0.9f, 0.45f, diveDir, out w, s + 0.5f, Layers.WorldMask, QueryTriggerInteraction.Ignore);
                vel = diveDir * DiveV; diveLeft -= s;
                if (!diveHit && HeroAlive && (HeroChest - Center).magnitude < 2f) { diveHit = true; Hero.Damage(Damage, Center, 11f); }
                transform.position += diveDir * (wall ? Mathf.Max(0f, w.distance - 0.5f) : s);
                if (!wall && diveLeft > 0.01f && u <= DiveEnd) return;
                landed = true; vel = Vector3.zero;
                Vector3 p = transform.position;
                float g = GroundY(p, p.y - 1f, 1f, 13f);
                var q = new Vector3(p.x, g, p.z);
                if (p.y - g < 4f)
                {
                    Shockwave sw = Shockwave.Spawn(q, 12f, 7f, 14f, EnergyPal.Psy);
                    sw.knock = 7f;
                    for (int i = 0; i < 12; i++) { float an = i * 0.52f, v = Random.Range(3f, 7f); Gore.Throw(q + Vector3.up * 0.2f, new Vector3(Mathf.Cos(an) * v, Random.Range(3f, 7f), Mathf.Sin(an) * v), Random.Range(0.1f, 0.24f), Gore.Bit.Stone); }
                    City.Boom(q + Vector3.up, 4f, 40f);
                }
                atkT = Mathf.Max(atkT, atkDur * DiveEnd);
                diveY = g + 0.15f; exposed = atkDur * 0.36f;
                return;
            }
            vel = Vector3.zero;                                                               // отдышаться у самой земли: здесь тело не защищено
            if (u < 0.86f)
            {
                Vector3 p = transform.position;
                p.y += (diveY - p.y) * Mathf.Min(1f, dt * 4f);
                transform.position = p;
                TurnTo(HeroFeet - p, 70f, dt);
                if (Random.value < dt * 16f) Gore.Puff(Eye, 0.1f, 0.5f, new Color(0.5f, 0.2f, 0.6f, 0.35f), 0.7f, Vector3.up * 0.9f);
            }
            else diving = false;
        }

        void Fire()
        {
            if (atk == Atk.Temples)
            {
                // крик в голову: только если видит героя в этот миг
                Vector3 head = Eye;
                float floorY = GroundY(transform.position, transform.position.y - 1.4f, 1.6f, 30f);
                Energy.Play(0.9f, (b, t) => EnergyFx.Scream(b, head, floorY, t, 11f, EnergyPal.Psy));
                Snd.At("psyscream", head);
                if (SeesHero(45f))
                {
                    Hero.Damage(phase == 1 ? 20f : 15f, Eye, 0f);
                    Hero.Psychic(1f);
                }
                for (int i = 0; i < All.Count; i++)
                {
                    var pa = All[i] as PawnAI;
                    if (pa != null && (pa.transform.position - transform.position).magnitude < 30f) pa.Buff(4f);
                }
            }
            else if (phase == 1)
            {
                // две Пешки лезут из-под земли
                int n = 0;
                for (int tries = 0; tries < 12 && n < 2; tries++)
                {
                    Vector3 p;
                    Vector3 c = anchor; c.y = GroundY(anchor, 0f);
                    if (!NavGrid.RandomAround(c, 4f, 10f, NavGrid.Small, out p)) continue;
                    p.y = GroundY(p, c.y);
                    float yaw = Mathf.Atan2(HeroFeet.x - p.x, HeroFeet.z - p.z) * Mathf.Rad2Deg;
                    var pawn = PawnAI.Spawn(p, yaw, pawnParent);
                    if (pawn == null) break;
                    pawn.guardCenter = transform;
                    pawn.RiseFromGround();
                    guards.Add(pawn);
                    n++;
                }
                Vector3 tipP = TipWorld(atkSide);
                Energy.Play(0.55f, (b, t) => EnergyFx.Burst(b, tipP, Vector3.up, t, 0.5f, 3f, EnergyPal.Blood));
                Snd.At("summon", tipP);
            }
            else
            {
                // сгусток с пальца: летит за героем, можно сбить
                Vector3 from = TipWorld(atkSide);
                var go = new GameObject("Hive Orb");
                go.transform.SetParent(Fx.Root, false);
                go.transform.position = from;
                var pr = go.AddComponent<Projectile>();
                Vector3 dir = (HeroChest - from).normalized;
                pr.velocity = (dir + Vector3.up * 0.35f).normalized * 16f;
                pr.homing = 75f; pr.homingTime = 2.6f; pr.damage = 25f; pr.knock = 3f; pr.life = 6f; pr.radius = 0.35f;
                pr.impactColor = new Color(0.80f, 0.07f, 0.30f, 1f);
                float sd = Random.value * 30f;
                Energy.Attach(pr, (b, t) => EnergyFx.Orb(b, pr.transform.position, t, Mathf.Min(1f, 0.35f + t * 5f), pr.velocity, sd, EnergyPal.Psy));
                Energy.Play(0.55f, (b, t) => EnergyFx.Burst(b, from, dir, t, 0.3f, sd, EnergyPal.Psy));
                pr.MakeShootable(20f, 0.5f);
                Snd.At("orbshot", from, 0.9f);
            }
        }

        Vector3 TipWorld(int side)
        {
            Transform ix = side == 0 ? indexL : indexR;
            Vector3 tip = side == 0 ? tipL : tipR;
            return ix != null ? ix.TransformPoint(tip) : Eye;
        }

        void Fly(float dt, Vector3 to)
        {
            repick -= dt;
            Vector3 hf = HeroFeet;
            if (repick <= 0f)
            {
                repick = Random.Range(1.8f, 2.8f);
                for (int i = 0; i < 6; i++)
                {
                    float a = flyAngle + Random.Range(0.7f, 1.4f) * (Random.value < 0.5f ? -1f : 1f);
                    float r = Random.Range(10f, 14f), alt = Random.Range(4f, 8f);
                    Vector3 c = hf + new Vector3(Mathf.Cos(a) * r, 0f, Mathf.Sin(a) * r);
                    c.y = GroundY(new Vector3(c.x, hf.y + 25f, c.z), hf.y, 0f, 60f) + alt;
                    if (Physics.CheckSphere(c + Vector3.up * 1.6f, 1.6f, Layers.WorldMask, QueryTriggerInteraction.Ignore)) continue;
                    if (!Clear(c + Vector3.up * 2.6f, HeroChest)) continue;
                    flyAngle = a; flyR = r; flyAlt = alt;
                    break;
                }
            }
            flyTarget = hf + new Vector3(Mathf.Cos(flyAngle) * flyR, 0f, Mathf.Sin(flyAngle) * flyR);
            flyTarget.y = Mathf.Max(GroundY(new Vector3(flyTarget.x, hf.y + 25f, flyTarget.z), hf.y, 0f, 60f) + flyAlt, hf.y + 2f);
            Vector3 want = (flyTarget - transform.position) * 2.2f;
            if (want.magnitude > 14f) want = want.normalized * 14f;
            if (atk != Atk.None) want *= 0.35f;
            vel += (want - vel) * Mathf.Min(1f, dt * 2.5f);
            Vector3 c0 = transform.position + Vector3.up * 1.6f;
            RaycastHit hit;
            float len = vel.magnitude * dt;
            if (len > 1e-4f && Physics.SphereCast(c0, 1.0f, vel / vel.magnitude, out hit, len + 0.1f, Layers.WorldMask, QueryTriggerInteraction.Ignore))
            {
                vel -= hit.normal * Vector3.Dot(vel, hit.normal);
                repick = 0f;
            }
            transform.position += vel * dt;
            TurnTo(to, 220f, dt);
        }

        static float Smooth(float x) { x = Mathf.Clamp01(x); return x * x * (3f - 2f * x); }

        // ---------------------------------------------------------------- позы (как hive-anim.js)

        static void Fingers(HivePose p, int s, float curl, float index, float thumb)
        {
            float sg = SG[s]; int[] b = SIDE[s];
            p.Set(b[FING], 0f, 0f, -sg * curl * 0.8f);
            p.Set(b[FING2], 0f, 0f, -sg * curl * 1.1f);
            p.Set(b[INDEX], 0f, 0f, -sg * index);
            p.Set(b[THUMB], 0f, -sg * 0.3f * thumb, -sg * thumb);
        }

        static Vector3 Hover1(float t, HivePose P)
        {
            P.Clear();
            float b = Mathf.Sin(TAU * t / 3.4f), bl = Mathf.Sin(TAU * t / 3.4f - 0.9f), hl = Mathf.Sin(TAU * t / 3.4f - 1.5f);
            float s = Mathf.Sin(TAU * t / 5.3f), br = Mathf.Sin(TAU * t / 2.9f);
            float hp = 26f + 2.5f * b;
            P.Set(HIPS, hp, 2f * s, 1.5f * s); P.Set(SPINE, 10f, 0f, -0.5f * s); P.Set(CHEST, 8f + 1.2f * br, 0f, 0f);
            P.Set(NECK, 22f + 3f * hl, 0f, 0f); P.Set(HEAD, 18f + 3f * hl, 1.5f * s, 0f);
            float lean = hp + 10f + 8f;
            for (int si = 0; si < 2; si++)
            {
                float sg = SG[si]; int[] x = SIDE[si];
                P.Set(x[CLAV], 0f, -sg * 6f, sg * 7f);
                P.Set(x[UA], -lean + 6f + 3f * bl, sg * 2f, sg * (5f + 1.5f * s * sg));
                P.Set(x[FA], -12f - 3f * bl, 0f, 0f);
                P.Set(x[HAND], 10f + 2f * bl, 0f, sg * 3f);
                Fingers(P, si, 22f, 14f, 8f);
                P.Set(x[THIGH], -hp - 2f + 2f * bl, 0f, sg * 3f);
                P.Set(x[SHIN], 28f + 3f * bl, 0f, 0f);
                P.Set(x[FOOT], 38f, 0f, 0f);
                P.Set(x[TOE], 10f, 0f, 0f);
            }
            return new Vector3(0f, HOVER1 + 0.06f * b, 0f);
        }

        static Vector3 Hover2(float t, HivePose P)
        {
            P.Clear();
            float b = Mathf.Sin(TAU * t / 2.2f), bl = Mathf.Sin(TAU * t / 2.2f - 0.8f), hl = Mathf.Sin(TAU * t / 2.2f - 1.3f);
            float br = Mathf.Sin(TAU * t / 1.7f);
            P.Set(HIPS, 5f + 1.5f * b, 0f, 0f); P.Set(SPINE, 7f, 0f, 0f); P.Set(CHEST, 6f + 1.5f * br, 0f, 0f);
            P.Set(NECK, 6f + 2f * hl, 0f, 0f); P.Set(HEAD, 8f + 2f * hl, 0f, 0f);
            for (int si = 0; si < 2; si++)
            {
                float sg = SG[si]; int[] x = SIDE[si];
                P.Set(x[CLAV], 0f, -sg * 3f, sg * 2f);
                P.Set(x[UA], -14f + 3f * bl, sg * 4f, sg * 16f);
                P.Set(x[FA], -28f - 4f * bl, 0f, 0f);
                P.Set(x[HAND], 8f, 0f, sg * 4f);
                Fingers(P, si, 30f, 18f, 10f);
                P.Set(x[THIGH], -10f + 2f * bl, 0f, sg * 4f);
                P.Set(x[SHIN], 22f + 3f * bl, 0f, 0f);
                P.Set(x[FOOT], 40f, 0f, 0f);
                P.Set(x[TOE], 8f, 0f, 0f);
            }
            return new Vector3(0f, HOVER2 + 0.07f * b, 0f);
        }

        static Vector3 L3(Vector3 a, Vector3 b, float w) { return a + (b - a) * w; }
        static Vector3 Mirror(Vector3 a) { return new Vector3(a.x, -a.y, -a.z); }

        static void Temples(float w2, HivePose P)
        {
            P.Clear();
            P.Set(HIPS, L3(new Vector3(16f, 0f, 0f), new Vector3(3f, 0f, 0f), w2)); P.Set(SPINE, L3(new Vector3(8f, 0f, 0f), new Vector3(4f, 0f, 0f), w2));
            P.Set(CHEST, L3(new Vector3(5f, 0f, 0f), new Vector3(2f, 0f, 0f), w2)); P.Set(NECK, L3(new Vector3(8f, 0f, 0f), Vector3.zero, w2));
            P.Set(HEAD, L3(new Vector3(6f, 0f, 0f), new Vector3(2f, 0f, 0f), w2));
            for (int si = 0; si < 2; si++)
            {
                int[] x = SIDE[si];
                for (int k = 0; k < 4; k++)
                {
                    Vector3 a = L3(TEMPLE1[k], TEMPLE2[k], w2);
                    P.Set(x[CLAV + k], SG[si] > 0f ? a : Mirror(a));
                }
                Fingers(P, si, 88f, 0f, 15f);
            }
        }

        static void ArmUp(float w2, int sideUp, HivePose P)
        {
            P.Clear();
            P.Set(HIPS, L3(new Vector3(14f, 0f, 0f), new Vector3(2f, 0f, 0f), w2)); P.Set(SPINE, L3(new Vector3(4f, 0f, 0f), Vector3.zero, w2));
            P.Set(CHEST, L3(new Vector3(2f, 0f, 0f), new Vector3(-2f, 0f, 0f), w2)); P.Set(NECK, L3(new Vector3(10f, 0f, 0f), new Vector3(2f, 0f, 0f), w2));
            P.Set(HEAD, L3(new Vector3(8f, 0f, 0f), Vector3.zero, w2));
            float sg = SG[sideUp]; int[] x = SIDE[sideUp];
            P.Set(x[CLAV], 0f, -sg * 4f, sg * 18f);
            P.Set(x[UA], -158f, sg * 6f, sg * 14f);
            P.Set(x[FA], -10f, 0f, 0f);
            P.Set(x[HAND], -14f, 0f, 0f);
            Fingers(P, sideUp, 88f, 0f, 15f);
        }

        static void HitPose(float te, HivePose P)
        {
            P.Clear();
            if (te < 0f || te > 1.6f) return;
            float e = Mathf.Exp(-te * 4f), h = -24f * e * Mathf.Cos(te * 9f), k = -7f * e * Mathf.Cos(te * 7f);
            P.Set(NECK, 0.55f * h, 0f, 0f); P.Set(HEAD, 0.45f * h, 0f, 0f); P.Set(HIPS, k, 0f, 0f); P.Set(CHEST, 0.5f * k, 0f, 0f);
            P.Set(SIDE[0][UA], -10f * e, 0f, 6f * e); P.Set(SIDE[1][UA], -10f * e, 0f, -6f * e);
        }

        static void Thrown(HivePose P)
        {
            P.Clear();
            P.Set(HIPS, -28f, 0f, 0f); P.Set(SPINE, -12f, 0f, 0f); P.Set(CHEST, -10f, 0f, 0f); P.Set(NECK, -24f, 0f, 0f); P.Set(HEAD, -20f, 0f, 0f);
            for (int si = 0; si < 2; si++)
            {
                float sg = SG[si]; int[] x = SIDE[si];
                P.Set(x[CLAV], 0f, sg * 12f, sg * 6f);
                P.Set(x[UA], 72f, 0f, sg * 32f);
                P.Set(x[FA], -10f, 0f, 0f);
                P.Set(x[HAND], -28f, 0f, 0f);
                Fingers(P, si, -12f, -10f, -14f);
                P.Set(x[THIGH], 24f, 0f, sg * 6f);
                P.Set(x[SHIN], 26f, 0f, 0f);
                P.Set(x[FOOT], 34f, 0f, 0f);
                P.Set(x[TOE], 6f, 0f, 0f);
            }
        }

        static void LeanPose(float vx, float vy, float vz, HivePose P)
        {
            P.Clear();
            float fa = -3f * Mathf.Abs(vx) - 3f * Mathf.Abs(vz);
            P.Set(HIPS, 5f * vz - 7f * vy, 0f, -6f * vx); P.Set(SPINE, 2f * vz, 0f, -2f * vx);
            P.Set(SIDE[0][UA], 9f * vz + 4f * vy, 0f, -9f * vx); P.Set(SIDE[1][UA], 9f * vz + 4f * vy, 0f, -9f * vx);
            P.Set(SIDE[0][FA], fa, 0f, 0f); P.Set(SIDE[1][FA], fa, 0f, 0f);
            P.Set(SIDE[0][THIGH], 6f * vz + 3f * vy, 0f, -4f * vx); P.Set(SIDE[1][THIGH], 6f * vz + 3f * vy, 0f, -4f * vx);
        }

        static void Blend(HivePose a, HivePose b, float k)
        {
            if (k <= 0f) return;
            for (int i = 0; i < 29; i++) if (b.has[i]) { a.e[i] = a.e[i] + (b.e[i] - a.e[i]) * Mathf.Min(1f, k); a.has[i] = true; }
        }

        static void Add(HivePose a, HivePose d)
        {
            for (int i = 0; i < 29; i++) if (d.has[i]) { a.e[i] += d.e[i]; a.has[i] = true; }
        }

        float AtkK()
        {
            if (atk == Atk.None) return 0f;
            float u = atkT / atkDur, up = atk == Atk.Up ? 0.16f : 0.2f, dn = 0.3f;
            if (atk > Atk.Up) return Smooth(u / 0.14f) * (1f - Smooth((u - 0.86f) / 0.14f));
            return u < up ? Smooth(u / up) : (u > 1f - dn ? Smooth((1f - u) / dn) : 1f);
        }

        void LateUpdate()
        {
            if (B == null || dead) return;
            float dt = Time.deltaTime;
            t += dt;
            Vector3 off;
            if (trans >= 0f)
            {
                Vector3 o0 = Hover1(t, P1), o2 = Hover2(t, P2);
                Thrown(Q);
                Vector3 o1 = new Vector3(0f, HOVER1 + 0.18f, -0.30f);
                float tt = trans;
                if (tt < 0.28f)
                {
                    float k = 1f - Mathf.Pow(1f - tt / 0.28f, 3f);
                    Copy(P1, P); Blend(P, Q, k); off = L3(o0, o1, k);
                }
                else if (tt < 0.9f)
                {
                    float wob = Mathf.Exp(-(tt - 0.28f) * 5f) * Mathf.Sin((tt - 0.28f) * 14f);
                    Copy(Q, P);
                    P.e[NECK] = new Vector3(Q.e[NECK].x + 4f * wob, 0f, 0f);
                    P.e[HEAD] = new Vector3(Q.e[HEAD].x + 4f * wob, 0f, 0f);
                    off = o1;
                }
                else
                {
                    float k = Smooth((tt - 0.9f) / 1.3f);
                    Copy(Q, P); Blend(P, P2, k); off = L3(o1, o2, k);
                }
            }
            else
            {
                Vector3 o1 = Hover1(t, P1), o2 = Hover2(t, P2);
                Copy(P1, P); Blend(P, P2, w2);
                off = L3(o1, o2, w2);
            }
            float ak = AtkK();
            if (atk != Atk.None)
            {
                if (atk > Atk.Up)
                {
                    float u = atkT / atkDur;
                    HiveActs.Pose((HiveActs.Act)((int)atk - (int)Atk.Beam), u, w2, atkSide, t, P);
                    if (atk == Atk.Dive) off.y -= 1.1f * Smooth((u - 0.2f) / 0.1f) * (1f - Smooth((u - 0.84f) / 0.16f));
                }
                else
                {
                    if (atk == Atk.Temples) Temples(w2, Q); else ArmUp(w2, atkSide, Q);
                    Blend(P, Q, ak);
                }
            }
            if (trans < 0f) { HitPose(hitT, D); Add(P, D); }
            if (phase == 2 && trans < 0f)
            {
                Vector3 lv = transform.InverseTransformDirection(vel);
                lv = new Vector3(-lv.x, lv.y, lv.z);                 // в оси модели
                float m = lv.magnitude;
                if (m > 4f) lv *= 4f / m;
                LeanPose(lv.x, lv.y, lv.z, D);
                Add(P, D);
            }
            for (int i = 0; i < 29 && i < B.Length; i++)
            {
                Vector3 e = P.e[i];
                local[i] = Quaternion.AngleAxis(e.x, Vector3.right) * Quaternion.AngleAxis(-e.y, Vector3.up) * Quaternion.AngleAxis(-e.z, Vector3.forward);
            }
            lively.Solve(local, new Vector3(-off.x, off.y, off.z), dt);      // поверх — пружины, взгляд, судороги
            UpdateFlesh();
            UpdateGlow(ak);
        }

        static void Copy(HivePose a, HivePose b)
        {
            for (int i = 0; i < 29; i++) { b.e[i] = a.e[i]; b.has[i] = a.has[i]; }
        }

        void UpdateGlow(float k)
        {
            float goal = atk != Atk.None && !dead ? Mathf.Clamp01((k - 0.6f) / 0.4f) : 0f;
            glowK = goal;
        }

        // пальцы у висков — разряды в голову и оболочки звука; рука вверх — язык красной энергии или растущий сгусток
        void DrawTips(EnergyBatch b, float time)
        {
            for (int i = 0; i < lances.Count; i++) EnergyFx.Spear(b, lances[i].p, lances[i].t, SpearWait, SpearR, lances[i].seed, EnergyPal.Psy);
            if (glowK <= 0.02f || dead) return;
            if (atk > Atk.Up) { DrawActs(b, time); return; }
            if (atk == Atk.Temples)
            {
                EnergyFx.Psychic(b, Eye, TipWorld(0), TipWorld(1), glowK, time, 0.34f, EnergyPal.Psy);
                return;
            }
            Vector3 p = TipWorld(atkSide);
            if (phase == 2 && !atkFired) EnergyFx.Orb(b, p, time, glowK * 0.8f, Vector3.zero, 1f, EnergyPal.Psy);
            else EnergyFx.Muzzle(b, p, Vector3.up, Mathf.Floor(time * 24f), 1.5f * glowK, EnergyPal.Blood);
        }

        void DrawActs(EnergyBatch b, float time)
        {
            EnergyPal C = EnergyPal.Psy;
            float u = atkT / atkDur, k;
            Vector3 L = TipWorld(0), R = TipWorld(1), e = Eye;
            if (atk == Atk.Beam)
            {
                if (!beamAim || u >= BeamTo + 0.05f) return;
                Vector3 a, c, n;
                bool hit;
                Beam(beamS, out a, out c, out n, out hit);
                EnergyFx.BossRay(b, a, c, n, time, beamOn, u < BeamFrom ? Mathf.Clamp01(u / BeamFrom) : 0.2f, C);
                if (beamOn || u >= BeamFrom) return;
                trail.Clear();                                                                // черта на полу: здесь пройдёт
                for (int i = 0; i <= 10; i++)
                {
                    Vector3 q = beamMid + beamDir * (BeamHalf * (i / 5f - 1f));
                    q.y = GroundY(q, q.y - 0.3f, 1.4f, 5.4f) + 0.05f;
                    trail.Add(q);
                }
                EnergyFx.SweepPath(b, trail, time, Mathf.Clamp01((u - 0.08f) / 0.25f), C);
            }
            else if (atk == Atk.Clap)
            {
                if (u >= 0.5f) return;
                k = Smooth(u / 0.3f);
                EnergyFx.Orb(b, L, time, k * 0.75f, Vector3.zero, 1f, C); EnergyFx.Orb(b, R, time, k * 0.75f, Vector3.zero, 5f, C);
                b.Ribbon(EnergyFx.BoltPath(L, R, Mathf.Floor(time * 22f), 0.10f, 4), q => 0.05f * k, EnergyBatch.Bolt, 0.3f, 0.2f, 0.8f * k, C.a, C.b);
                b.Sprite(Center + transform.forward * 0.7f + Vector3.up * 0.3f, 1.6f * k, EnergyBatch.Glow, 0f, 0.3f, 0.35f * k, C.a, C.b);
            }
            else if (atk == Atk.Rocks)
            {
                b.Sprite(L, 0.55f * glowK, EnergyBatch.Glow, 0f, 0.4f, 0.8f * glowK, C.a, C.b); b.Sprite(R, 0.55f * glowK, EnergyBatch.Glow, 0f, 0.4f, 0.8f * glowK, C.a, C.b);
                foreach (Rock s in rocks)
                {
                    if (s.p == null || s.free) continue;
                    Vector3 p = s.p.transform.position;
                    b.Ribbon(EnergyFx.BoltPath(s.an < 3.3f ? L : R, p, s.an * 9f + Mathf.Floor(time * 12f), 0.12f, 4), q => 0.022f, EnergyBatch.Bolt, 0.4f, 0.1f, 0.45f * glowK, C.a, C.b);
                    b.Sprite(p, 1.5f, EnergyBatch.Glow, 0f, 0.2f, 0.32f * glowK, C.a, C.b);
                }
            }
            else if (atk == Atk.Rain)
            {
                if (u >= 0.52f) return;
                k = Smooth((u - 0.05f) / 0.2f);
                EnergyFx.Orb(b, L, time, k * 0.7f, Vector3.zero, 2f, C); EnergyFx.Orb(b, R, time, k * 0.7f, Vector3.zero, 6f, C);
            }
            else if (u < DiveGo) EnergyFx.Orb(b, e, time, 0.5f + 1.1f * Smooth(u / DiveGo), Vector3.zero, 3f, C);
            else if (diving && !landed)
            {
                for (int i = 0; i < 4; i++)
                {
                    Vector3 o = e + new Vector3(Mathf.Sin(i * 1.7f + time * 9f), Mathf.Cos(i * 2.1f + time * 11f), Mathf.Sin(i * 2.9f + time * 7f)) * 0.5f;
                    trail.Clear(); trail.Add(o); trail.Add(o - diveDir * 2.6f); trail.Add(o - diveDir * 5.5f);
                    b.Ribbon(trail, q => 0.28f * (1f - q), EnergyBatch.StreakK, 0.3f, i * 0.2f, 0.8f, C.a, C.b);
                }
                b.Bend(e + diveDir * 0.8f, 1.6f, EnergyBatch.Wave, 0.3f, 0.07f);
            }
        }

        /// <summary>Гладкие нормали помятого шара: в normals лежит направление из середины, а не наклон поверхности.</summary>
        static Vector4[] SmoothNormals(Vector3[] dir, float[] rad, int[] tri)
        {
            var sum = new Dictionary<long, Vector3>();
            var key = new long[dir.Length];                      // одинаковые точки сетки: направление с точностью до 1/4000
            for (int i = 0; i < dir.Length; i++) key[i] = (Mathf.RoundToInt(dir[i].x * 4000f) + 5000L) * 100000000L + (Mathf.RoundToInt(dir[i].y * 4000f) + 5000L) * 10000L + Mathf.RoundToInt(dir[i].z * 4000f) + 5000L;
            for (int i = 0; i + 2 < tri.Length; i += 3)
            {
                Vector3 a = dir[tri[i]] * rad[tri[i]], b = dir[tri[i + 1]] * rad[tri[i + 1]], c = dir[tri[i + 2]] * rad[tri[i + 2]], n = Vector3.Cross(b - a, c - a);
                if (Vector3.Dot(n, a) < 0f) n = -n;
                for (int k = 0; k < 3; k++) { Vector3 q; if (!sum.TryGetValue(key[tri[i + k]], out q)) q = Vector3.zero; sum[key[tri[i + k]]] = q + n; }
            }
            var r = new Vector4[dir.Length];
            for (int i = 0; i < r.Length; i++) { Vector3 q; if (!sum.TryGetValue(key[i], out q)) q = dir[i]; q = q.sqrMagnitude > 1e-12f ? q.normalized : dir[i]; r[i] = new Vector4(q.x, q.y, q.z, 1f); }
            return r;
        }

        static Texture2D fleshTex;

        static Texture2D FleshTex()
        {
            if (fleshTex != null) return fleshTex;
            var ta = Resources.Load<TextAsset>("Hive/head_flesh");
            if (ta == null) { Debug.LogError("IMAGO: не найдена текстура Resources/Hive/head_flesh.bytes"); return Texture2D.whiteTexture; }
            var tex = new Texture2D(2, 2, TextureFormat.RGBA32, true, true) { name = "head_flesh", wrapModeU = TextureWrapMode.Repeat, wrapModeV = TextureWrapMode.Clamp, filterMode = FilterMode.Trilinear, anisoLevel = 4 };      // цвета «как на экране», без пересчёта
            tex.LoadImage(ta.bytes, true);
            fleshTex = tex;
            return tex;
        }

        void UpdateFlesh()
        {
            if (fleshMat == null) return;
            fleshMat.SetVector("_Open", new Vector4(open[0], open[1], open[2], 0f));
            fleshMat.SetFloat("_All", all);
            fleshMat.SetFloat("_T", t);
        }
    }
}
