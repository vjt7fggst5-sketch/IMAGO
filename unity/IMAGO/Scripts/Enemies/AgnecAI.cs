using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Агнец — мраморная статуя, как Цербер в ULTRAKILL: идёт тяжело (3 м/с), но бьёт больно и издалека.
    /// 440 ХП (Исполин 880): 22 выстрела пистолета в тело или 11 в голову. Погиб один — двое ближайших проснувшихся в 70 м звереют.
    /// • Удар об пол (вблизи, до 5.5 м): кулаки в землю на 0.8 с — по полу бежит волна, её надо перепрыгнуть (25).
    /// • Рывок-таран (7–22 м, дорога прямая): пригнулся, кулаки к подбородку — и бежит напролом 11.5 м/с ~12 м,
    ///   слегка доворачивая за героем; задел — 25 и отбрасывает. Потом тормозит юзом.
    /// • Бросок (от 8 м): отрывает кусок мрамора от пола и швыряет по дуге с упреждением (20, осколки).
    /// Агнцы на постаментах и крышах не ходят — только бросают и бьют об пол.
    /// Исполин (4.5 м): больше здоровья, медленнее замах, шире волна.
    /// Без руки бьёт и бросает другой (слабее), без обеих — только таранит, без ноги падает и ползёт: вблизи бьёт кулаком в пол, издали бросает.
    /// </summary>
    public class AgnecAI : Enemy
    {
        AgnecAnimator anim;
        PoseClip slam, throwC, throwL, charge, idle, walk, roar, crawl, crawl0, crawl1R, crawl1L, fallR, fallL, tearR, tearL, oneR, oneL, cslamR, cslamL, cthrowR, cthrowL, knee;
        PoseClip act;                                      // чем бьёт или бросает сейчас
        int hand = 1;                                      // какой рукой: 0 левая, 1 правая
        ImagoRigLite rig;
        float scale = 1f;
        bool giant, stationary;

        enum St { Idle, Engage, Slam, Throw, Charge, Fall, Knee }
        St st = St.Idle;
        float stT, slamCd, throwCd, chargeCd, seen, wWalk, actSpeed = 1f;
        bool hitDone, glide, chargeHit;
        Vector3 chargeDir;
        Transform held;

        // обход (до тревоги)
        public bool patrol;
        public Vector3 pointA, pointB;
        bool toB = true;
        float pauseT;

        public static AgnecAI Spawn(AgnecSpot s, Transform parent)
        {
            var go = AgnecFactory.Spawn(s.patrol ? s.a : s.pos, s.yaw, s.height, parent);
            if (go == null) return null;
            var ai = go.AddComponent<AgnecAI>();
            ai.patrol = s.patrol;
            ai.pointA = s.a; ai.pointB = s.b;
            return ai;
        }

        void Start()
        {
            anim = GetComponent<AgnecAnimator>();
            scale = transform.lossyScale.y;
            giant = scale > 1.2f;
            title = giant ? "Исполин" : "Агнец";
            maxHp = hp = giant ? 880f : 440f;      // Cerberus 22 (и 44 в 7-1) × 20
            radius = 0.75f * scale; height = 3f * scale;
            navMask = giant ? NavGrid.Huge : NavGrid.Big;
            orbs = giant ? 9 : 5; orbChance = 1f;
            actSpeed = giant ? 0.85f : 1f;
            bones = anim.Bones;
            rig = new ImagoRigLite(bones);
            shardMat = anim.Mat;
            AddTint(anim.Mat);
            var cap = GetComponent<CapsuleCollider>();
            if (cap != null) cap.enabled = false;                                  // вместо одной капсулы — корпус, голова, руки и ноги отдельно
            HumanHitboxes(rig, 0.5f, 0.25f, 0.14f, 2f, 1f);                        // в упор дробь по рукам не должна валить его быстрее, чем раньше
            pose = gameObject.AddComponent<PosePlayer>();
            pose.Init(bones, anim.HipsRest, Life.Agnec);
            lively = pose.life;
            var bank = ClipBank.Load("Agnec/agnec_clips");
            slam = ClipBank.Get(bank, "slam");
            throwC = ClipBank.Get(bank, "throw");
            charge = ClipBank.Get(bank, "charge");
            idle = ClipBank.Get(bank, "idle"); walk = ClipBank.Get(bank, "walk"); riseClip = ClipBank.Get(bank, "rise");
            roar = ClipBank.Get(bank, "roar");
            if (roar != null) roar.MaskFrom(bones, "Spine", 0.9f);                             // ревёт на ходу: корпус и руки, ноги идут дальше
            throwL = ClipBank.Get(bank, "throwL"); crawl = ClipBank.Get(bank, "crawl"); crawl0 = ClipBank.Get(bank, "crawl0"); crawl1R = ClipBank.Get(bank, "crawl1R"); crawl1L = ClipBank.Get(bank, "crawl1L");
            fallR = ClipBank.Get(bank, "fallR"); fallL = ClipBank.Get(bank, "fallL"); tearR = ClipBank.Get(bank, "tearR"); tearL = ClipBank.Get(bank, "tearL");
            oneR = ClipBank.Get(bank, "oneR"); oneL = ClipBank.Get(bank, "oneL"); cslamR = ClipBank.Get(bank, "cslamR"); cslamL = ClipBank.Get(bank, "cslamL"); cthrowR = ClipBank.Get(bank, "cthrowR"); cthrowL = ClipBank.Get(bank, "cthrowL");
            knee = ClipBank.Get(bank, "knee");                                                // пуля в голову не убила: падает на колено и встаёт
            if (tearR != null) tearR.MaskFrom(bones, "Spine", 1f);
            if (tearL != null) tearL.MaskFrom(bones, "Spine", 1f);
            pose.OnEvent += OnClipEvent;
            pose.Play(idle, 0f, 1f, true);
            pose.SetTime(idle, Random.value * 9f);
            PlayRise();
            gameObject.AddComponent<JointCracks>().Init(rig, new[] { anim.Mat });
            Limbed("agnec", rig.Chest);
            // на постаменте, крыше или в яме (не на земле площади) — стоит на месте
            Vector3 p = StandAt;
            stationary = !NavGrid.WalkAt(p, navMask);
            if (stationary) patrol = false;
            slamCd = Random.Range(0.5f, 1.5f);
            throwCd = Random.Range(1f, 2.5f);
            chargeCd = Random.Range(1.5f, 3f);
        }

        void Roar(float speed = 1f) { if (pose != null && !low && hurtT <= 0f) pose.Play(roar, 0.16f, speed, true); }

        protected override void OnAlert() { if (st == St.Idle) st = St.Engage; Roar(); Snd.At("agnecroar", Eye, 0.7f, (giant ? 0.72f : 1f) * Random.Range(0.92f, 1.08f), 0.4f); }
        protected override void OnStun() { if (st == St.Slam || st == St.Throw || st == St.Charge) { st = St.Engage; glide = false; DropHeld(); Rest(0.15f); } }

        // ---------------------------------------------------------------- без руки, без ноги

        PoseClip Crawl { get { bool l = Has(0), r = Has(1); return l && r ? crawl : r ? crawl1R : l ? crawl1L : crawl0; } }
        void Rest(float fade) { if (low) pose.Play(Crawl, fade, 0.12f, false); else pose.Play(idle, fade, 1f, false); }

        /// <summary>Оторвало руку — вздрогнул и дерётся другой; ногу — рухнул и дальше ползёт.</summary>
        public override void Lost(int id, int seg, Hit h)
        {
            if (pose == null) return;
            pose.Stop(roar, 0.1f);
            DropHeld(); glide = false; wWalk = 0f;
            if (id > 1)
            {
                if (low) return;
                low = true; height *= 0.42f; st = St.Fall; stT = 0f;
                act = Side(fallR, fallL, id);
                pose.Play(act, 0.07f, giant ? 0.82f : 1f, true);
                Snd.At("agnecroar", Eye, 0.8f, (giant ? 0.8f : 1.15f) * Random.Range(0.95f, 1.05f));
                return;
            }
            if (st == St.Fall) return;
            st = St.Engage; hurtT = 0.72f; act = null;
            Rest(0.12f);
            pose.Play(Side(tearR, tearL, id), 0.05f, 1f, true);
            slamCd = Mathf.Max(slamCd, 0.4f); throwCd = Mathf.Max(throwCd, 0.8f); chargeCd = Mathf.Max(chargeCd, 0.8f);
            if (!Has(0) && !Has(1)) chargeCd = Mathf.Min(chargeCd, 1f);
            Snd.At("agnecroar", Eye, 0.75f, (giant ? 0.8f : 1.2f) * Random.Range(0.95f, 1.05f));
        }

        /// <summary>Пуля винтовки в голову: удар сорван, падает на колено. Лежачий — просто замирает.</summary>
        public override void Knee(float T)
        {
            if (dead || pose == null || Rising || st == St.Fall) return;
            pose.Stop(roar, 0.1f);
            if (held != null)
            {
                Vector3 q = held.position;
                for (int i = 0; i < 5; i++) Gore.Throw(q, new Vector3(Random.Range(-1.5f, 1.5f), Random.Range(0f, 2f), Random.Range(-1.5f, 1.5f)), Random.Range(0.10f, 0.20f) * scale, Gore.Bit.Stone);
                Snd.At("rockhit", q, 0.5f, 1.2f);
            }
            DropHeld(); glide = false; wWalk = 0f; stT = 0f; kneeT = T;
            slamCd = Mathf.Max(slamCd, T + 0.3f); throwCd = Mathf.Max(throwCd, T + 0.6f); chargeCd = Mathf.Max(chargeCd, T + 0.6f);
            Snd.At("agnecroar", Eye, 0.7f, (giant ? 0.8f : 1.25f) * Random.Range(0.96f, 1.04f));
            if (low) { st = St.Engage; hurtT = T; act = null; Rest(0.12f); return; }
            st = St.Knee; act = knee;
            pose.Play(knee, 0.06f, 1f, true);
        }
        float kneeT;

        /// <summary>Лёжа: ползёт к герою, вблизи бьёт кулаком в пол, издали бросает камень.</summary>
        void EngageLow(float dt, Vector3 to, float dy, float dist)
        {
            bool l = Has(0), r = Has(1), any = l || r;
            PoseClip c = Crawl;
            if (!any || bleeds) BleedOut(dt, any ? 0.14f : 0.09f);
            if (dead) return;
            if (!HeroAlive) { pose.Play(c, 0.3f, 0.12f, false); return; }
            bool see = Clear(Eye, HeroChest);
            float ya = Mathf.Abs(YawTo(HeroFeet));
            hand = r && (!l || Random.value < 0.6f) ? 1 : 0;
            if (any && dist < 4.2f * scale && dy > -1.5f && dy < 2.5f * scale && ya < 50f && slamCd <= 0f)
            {
                Begin(St.Slam, hand == 1 ? cslamR : cslamL);
                Snd.At("agnecwind", Eye, 0.6f, giant ? 0.85f : 1.1f);
                return;
            }
            if (any && dist > 6f && dist < 45f && throwCd <= 0f && see && ya < 40f && RangedTurn()) { Begin(St.Throw, hand == 1 ? cthrowR : cthrowL); return; }
            if (stationary || dist < 2f * scale) { TurnTo(to, 55f, dt); pose.Play(c, 0.3f, ya > 12f ? 0.55f : 0.12f, false); return; }
            float pl;
            Vector3 dir = NavGrid.Steer(transform.position, HeroFeet, navMask, out pl);
            pose.Play(c, 0.25f, enraged ? 1.45f : 1.15f, false);
            TurnTo(dir, 70f, dt);
            float s = Mathf.Max(0f, pose.RootDelta.z) * scale * Mathf.Clamp01(Vector3.Dot(transform.forward, dir) * 0.7f + 0.4f);
            MoveGround(transform.forward * s);
            Smear(s);
            stepS += s;
            if (stepS > 0.9f * scale) { stepS = 0f; Snd.At("drag", transform.position, 0.5f, Random.Range(0.88f, 1.1f) / Mathf.Sqrt(scale), 0.08f); }
        }

        float WalkPlayback { get { return (giant ? 1.6f : 2.0f) * (enraged ? 1.3f : 1f); } }

        // ---- ярость, как у Cerberus: погиб один — двое ближайших звереют
        bool enraged;
        float CdK { get { return enraged ? 0.6f : 1f; } }

        public override bool Busy { get { return st != St.Engage && st != St.Idle; } }
        public override bool Raging { get { return enraged; } }
        protected override void OnCarry(bool rage) { if (rage) Enrage(); }

        /// <summary>Разозлиться: шаг и замахи быстрее на треть, атаки чаще. Второй раз не действует.</summary>
        public void Enrage()
        {
            if (enraged || dead) return;
            enraged = true;
            actSpeed *= 1.3f;
            slamCd = Mathf.Min(slamCd, 0.5f); throwCd = Mathf.Min(throwCd, 0.6f); chargeCd = Mathf.Min(chargeCd, 1f);
            Vector3 c = Center;
            float sd = Random.value * 90f;
            Energy.Play(0.55f, (b, t) => EnergyFx.Burst(b, c, Vector3.up, t, 1.3f * scale, sd, EnergyPal.Blood));
            if (st == St.Engage || st == St.Idle) Roar(1.15f);
            Snd.At("agnecroar", c, 1f, giant ? 0.65f : 0.85f);
        }

        void OnClipEvent(PoseClip c, string ev)
        {
            if (ev == "thud") Slump(Center, scale);
            else if (c == act && st == St.Slam && ev == "hit") DoSlam();
            else if (c == act && st == St.Throw && ev == "grab") Grab();
            else if (c == act && st == St.Throw && ev == "throw") Throw();
            else if (c == charge && ev == "go") { glide = true; chargeHit = false; LockChargeDir(); Snd.At("charge", Center, 1f, giant ? 0.8f : 1f); }
            else if (c == charge && ev == "stop") glide = false;
        }

        void Update()
        {
            float dt = Time.deltaTime;
            if (!BaseTick(dt) || dead) return;
            stT += dt; slamCd -= dt; throwCd -= dt; chargeCd -= dt;
            if (hurtT > 0f) hurtT -= dt;
            Vector3 to = HeroFeet - transform.position; float dy = to.y; to.y = 0f;
            float dist = to.magnitude;

            if (!alerted && HeroAlive)
            {
                seen = SeesHero(48f) ? seen + dt : 0f;
                if (seen > 0.3f || dist < 9f) Alert();
            }

            switch (st)
            {
                case St.Idle: Patrol(dt); break;
                case St.Engage:
                    if (hurtT > 0f) { TurnTo(to, 60f, dt); break; }
                    if (low) EngageLow(dt, to, dy, dist); else Engage(dt, to, dy, dist);
                    if (dead) return;
                    break;
                case St.Fall: if (Ended(act)) { st = St.Engage; slamCd = Mathf.Max(slamCd, 0.3f); } break;
                case St.Knee: if (stT >= kneeT || Ended(act)) st = St.Engage; break;
                case St.Slam:
                    Lunge(dist);
                    if (pose.TimeOf(act) < 0.55f) TurnTo(to, low ? 70f : 160f, dt);
                    if (Done(act)) { st = St.Engage; slamCd = Random.Range(2.4f, 3.2f) * CdK * (Has(0) && Has(1) ? 1f : 1.3f); }
                    break;
                case St.Throw:
                    Lunge(dist);
                    if (pose.TimeOf(act) < 1.0f) TurnTo(to, low ? 80f : 150f, dt);
                    if (Done(act)) { st = St.Engage; throwCd = Random.Range(2.0f, 2.8f) * CdK; DropHeld(); }
                    break;
                case St.Charge:
                    Charging(dt, to, dist);
                    break;
            }
            if (!stationary) SnapGround(dt, 10f);
        }

        /// <summary>Шаг внутри удара: тело идёт за опорной ногой, но не сквозь героя.</summary>
        void Lunge(float dist)
        {
            float s = pose.RootDelta.z * scale;
            if (s > 0f && dist > radius + 0.9f && !stationary) MoveGround(transform.forward * s);
        }

        bool sideL;
        /// <summary>Нога встала: пыль и крошка из-под стопы.</summary>
        void Thud(float k)
        {
            sideL = !sideL;
            Transform f = sideL ? rig.FootL : rig.FootR;
            if (f == null) return;
            Vector3 g = f.TransformPoint(new Vector3(0f, -0.25f, 0.1f));
            g.y = transform.position.y + 0.05f;
            if ((g - HeroFeet).magnitude > 45f) return;
            for (int i = 0; i < 3; i++)
                Gore.Puff(g + new Vector3(Random.Range(-0.2f, 0.2f), 0f, Random.Range(-0.2f, 0.2f)), 0.16f * scale, 0.85f * scale * k, new Color(0.52f, 0.47f, 0.42f, 0.42f), Random.Range(0.5f, 0.8f), new Vector3(Random.Range(-0.7f, 0.7f), 0.35f, Random.Range(-0.7f, 0.7f)));
            if (k > 1f || giant) Shatter.Burst(g, 0.09f * scale, 1, 2f, Vector3.up);
        }

        bool Done(PoseClip c) { return !pose.IsPlaying(c) || pose.TimeOf(c) >= c.Length - 0.02f; }

        void Patrol(float dt)
        {
            if (!patrol || stationary) { pose.Play(idle, 0.3f, 1f, false); wWalk = 0f; return; }
            if (pauseT > 0f) { pauseT -= dt; pose.Play(idle, 0.3f, 1f, false); wWalk = 0f; return; }
            Vector3 target = toB ? pointB : pointA;
            Vector3 d = target - transform.position; d.y = 0f;
            if (d.magnitude < 0.8f) { toB = !toB; if (Random.value < 0.5f) pauseT = 2.5f; return; }
            Walk(d.normalized, dt, 1f, 50f);
        }

        float stepS;
        void Walk(Vector3 dir, float dt, float playback, float turn)
        {
            pose.Play(walk, 0.3f, playback, false);
            TurnTo(dir, turn, dt);
            wWalk += (1f - wWalk) * Mathf.Min(1f, dt * playback * 3.5f);
            float align = Mathf.Clamp01(Vector3.Dot(transform.forward, dir) * 0.6f + 0.5f);
            float step = Mathf.Max(0f, pose.RootDelta.z) * scale * align;            // ровно столько, сколько прошла опорная нога
            MoveGround(transform.forward * step);
            stepS += step;
            if (stepS > 1.15f * scale)
            {
                stepS = 0f;
                Thud(1f);
                Snd.At("stomp", transform.position, giant ? 0.75f : 0.45f, (giant ? 0.75f : 1f) * Random.Range(0.9f, 1.1f), 0.06f);
                float l = (HeroFeet - transform.position).magnitude;
                if (Hero != null && l < 16f) Hero.AddShake((giant ? 0.14f : 0.06f) * (1f - l / 16f));
            }
        }

        void Engage(float dt, Vector3 to, float dy, float dist)
        {
            if (!HeroAlive) { pose.Play(idle, 0.3f, 1f, false); return; }
            bool see = Clear(Eye, HeroChest);
            float slamR = 5.5f * scale;
            bool l = Has(0), r = Has(1), any = l || r;
            hand = r ? 1 : 0;
            // удар об пол — если герой рядом и примерно на нашем уровне
            if (any && dist < slamR && dy > -1.5f && dy < 4f * scale && slamCd <= 0f)
            {
                Begin(St.Slam, l && r ? slam : r ? oneR : oneL);
                Snd.At("agnecwind", Eye, 0.7f, giant ? 0.75f : 1f);
                return;
            }
            // рывок — средняя дистанция, прямая дорога, герой на земле рядом с нашим уровнем
            if (!stationary && dist > (any ? 7f : 2.6f) && dist < 22f && Mathf.Abs(dy) < 2f && chargeCd <= 0f && see
                && NavGrid.LineWalkable(transform.position, HeroFeet, navMask) && Mathf.Abs(YawTo(HeroFeet)) < 70f)
            {
                Begin(St.Charge, charge);
                glide = false;
                Snd.At("agnecwind", Eye, 0.8f, giant ? 0.8f : 1.15f);
                return;
            }
            // бросок — издалека
            if (any && dist > 8f && dist < 55f && throwCd <= 0f && see && Mathf.Abs(YawTo(HeroFeet)) < 50f && RangedTurn())
            {
                Begin(St.Throw, r ? throwC : throwL);
                return;
            }
            // идём к герою (статуи на постаментах — только поворачиваются)
            if (stationary || dist < slamR * 0.75f)
            {
                if (Mathf.Abs(YawTo(HeroFeet)) > 14f) pose.Play(walk, 0.22f, 1.35f, false);          // переступает, пока поворачивается
                else pose.Play(idle, 0.35f, 1f, false);
                wWalk = 0f;
                TurnTo(to, 140f, dt);
                return;
            }
            float pl;
            Vector3 dir = NavGrid.Steer(transform.position, HeroFeet, navMask, out pl);
            Walk(dir, dt, WalkPlayback, 120f);
        }

        void Begin(St s, PoseClip c)
        {
            st = s; act = c; stT = 0f; hitDone = false;
            wWalk = 0f;
            pose.Stop(roar, 0.12f);
            pose.Play(c, 0.18f, actSpeed, true);
        }

        // ---------------------------------------------------------------- удар об пол

        void DoSlam()
        {
            if (hitDone) return;
            hitDone = true;
            bool one = act != slam, right = act == oneR || act == cslamR;
            Transform hl = rig.HandL, hr = rig.HandR;
            Vector3 impact = hl == null || hr == null ? transform.position + transform.forward * 1.3f * scale : one ? (right ? hr : hl).position : (hl.position + hr.position) * 0.5f;
            impact.y = GroundY(impact, transform.position.y);
            // двумя руками — в полную силу; одной — волна короче и слабее; лёжа — ещё меньше
            float speed = low ? (giant ? 10f : 12f) : giant ? 12f : 14f, reach = low ? (giant ? 11f : 7.5f) : one ? (giant ? 16f : 11f) : giant ? 22f : 16f;
            float wd = low ? (giant ? 20f : 15f) : one ? (giant ? 24f : 18f) : giant ? 30f : 25f, fd = low ? (giant ? 24f : 18f) : one ? (giant ? 27f : 21f) : giant ? 30f : 25f;
            var wave = Shockwave.Spawn(impact, speed, reach, wd);
            Shatter.Burst(impact + Vector3.up * 0.2f, 0.3f * scale, 7, 6f, Vector3.up);
            var hh = Hero;
            if (hh != null)
            {
                float d = (hh.Feet - impact).magnitude;
                if (d < (one ? 2.2f : 2.6f) * scale) wave.hitDone = hh.Damage(fd, impact, 12f) || wave.hitDone;     // кулаками или волной — один раз
                if (d < 30f) hh.AddShake(0.6f * (1f - d / 30f));
            }
        }

        // ---------------------------------------------------------------- бросок

        void Grab()
        {
            Transform fist = Fist;
            if (fist == null) return;
            DropHeld();
            var go = new GameObject("Chunk");
            go.transform.SetParent(fist, false);
            go.transform.localPosition = new Vector3(0f, -0.2f, 0.05f);
            go.transform.localRotation = Random.rotation;
            go.transform.localScale = Vector3.one * 0.5f;
            go.AddComponent<MeshFilter>().sharedMesh = ShardMesh();
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = shardMat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
            Casters.Add(mr);
            held = go.transform;
            Vector3 g = fist.position; g.y = GroundY(g, transform.position.y);
            Fx.Puff(g + Vector3.up * 0.2f, 0.6f * scale, 2f * scale, new Color(0.5f, 0.45f, 0.4f, 0.7f), 0.8f, Vector3.up * 0.6f);
            Shatter.Burst(g + Vector3.up * 0.1f, 0.18f * scale, 4, 3f, Vector3.up);
            Snd.At("rockgrab", g, 0.8f, Random.Range(0.95f, 1.1f));
        }

        Transform Fist { get { return hand == 1 ? rig.HandR : rig.HandL; } }
        static Mesh ShardMesh() { return Shatter.RandomShape(); }

        void DropHeld() { if (held != null) { Destroy(held.gameObject); held = null; } }

        void Throw()
        {
            Vector3 from = held != null ? held.position : Fist != null ? Fist.position : Eye;
            DropHeld();
            if (!HeroAlive) return;
            float speed = giant ? 26f : 30f, g = 9f;
            Vector3 target = HeroChest - Vector3.up * 0.3f;
            float T = (target - from).magnitude / speed;
            for (int i = 0; i < 2; i++)
            {
                Vector3 p = target + HeroVel * T * 0.8f;
                T = (p - from).magnitude / speed;
            }
            Vector3 aim = target + new Vector3(HeroVel.x, 0f, HeroVel.z) * T * 0.8f;
            Vector3 v = (aim - from) / T + Vector3.up * 0.5f * g * T;
            var go = new GameObject("Thrown Chunk");
            go.transform.SetParent(Fx.Root, false);
            go.transform.position = from;
            go.transform.localScale = Vector3.one * 0.6f * scale;
            go.AddComponent<MeshFilter>().sharedMesh = ShardMesh();
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = shardMat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
            Casters.Add(mr);
            var pr = go.AddComponent<Projectile>();
            pr.velocity = v; pr.gravity = g; pr.radius = 0.35f * scale; pr.damage = giant ? 30f : 20f; pr.knock = 7f;
            pr.splash = 2.5f; pr.life = 6f; pr.shardsOnImpact = true;
            pr.faceVelocity = false; pr.spin = Random.insideUnitSphere * 400f;
            pr.impactColor = new Color(1f, 0.8f, 0.6f, 1f);
            Snd.At("throw", from, 0.9f, giant ? 0.8f : 1f);
        }

        // ---------------------------------------------------------------- рывок

        void LockChargeDir()
        {
            Vector3 aim = HeroFeet + new Vector3(HeroVel.x, 0f, HeroVel.z) * 0.25f - transform.position;
            aim.y = 0f;
            chargeDir = aim.sqrMagnitude > 0.01f ? aim.normalized : transform.forward;
            transform.rotation = Quaternion.LookRotation(chargeDir, Vector3.up);
        }

        void Charging(float dt, Vector3 to, float dist)
        {
            float t = pose.TimeOf(charge);
            if (!glide && t < 0.45f) TurnTo(to, 420f, dt);
            if (glide && dist > 2f) TurnTo(to, 40f, dt);                 // на бегу чуть доворачивает за героем
            // бег и торможение — по пути корня из клипа (стопа не скользит)
            Vector3 want = transform.rotation * pose.RootDelta * scale;
            Vector3 before = transform.position;
            MoveGround(want);
            float moved = (transform.position - before).magnitude;
            if (glide)
            {
                if (want.magnitude > 0.05f && moved < want.magnitude * 0.3f)
                {
                    // упёрся — дальше не бьёт, пыль
                    glide = false;
                    Fx.Puff(Center + transform.forward * radius, 0.8f, 2.5f, new Color(0.5f, 0.45f, 0.4f, 0.7f), 0.7f, Vector3.up * 0.5f);
                    Snd.At("rockhit", Center, 0.8f);
                }
                stepS += moved;
                if (stepS > 1.6f * scale) { stepS = 0f; Thud(1.6f); Snd.At("stomp", transform.position, 0.7f, Random.Range(1.1f, 1.3f)); }
                if (Random.value < dt * 20f)
                    Fx.Puff(transform.position + Vector3.up * 0.2f, 0.4f, 1.4f, new Color(0.55f, 0.5f, 0.45f, 0.5f), 0.5f, Vector3.up * 0.4f);
                var hh = Hero;
                if (!chargeHit && hh != null && !hh.Dead)
                {
                    Vector3 d = hh.Feet - transform.position; float ddy = d.y; d.y = 0f;
                    if (d.magnitude < radius + 0.9f && ddy > -1f && ddy < height)
                    {
                        chargeHit = hh.Damage(giant ? 35f : 25f, transform.position - transform.forward, 15f);
                        if (chargeHit) hh.AddShake(0.7f);
                    }
                }
            }
            if (Done(charge)) { st = St.Engage; glide = false; chargeCd = Random.Range(4f, 5.5f) * CdK * (Has(0) || Has(1) ? 1f : 0.55f); }
        }

        public override PoseClip KneeClip { get { return knee; } }

        protected override void Die(Hit h)
        {
            DropHeld();
            // звереют двое ближайших: их на арене бывает много, а не пара, как у Ultrakill
            for (int n = 0; n < 2; n++)
            {
                AgnecAI near = null;
                float best = 70f;
                for (int i = 0; i < All.Count; i++)
                {
                    var a = All[i] as AgnecAI;
                    if (a == null || a == this || a.dead || a.enraged || !a.alerted) continue;
                    float d = (a.transform.position - transform.position).magnitude;
                    if (d < best) { best = d; near = a; }
                }
                if (near != null) near.Enrage();
            }
            if (Deaths.Start(this, h)) { Snd.At("agnecdie", Center, 0.95f, giant ? 0.75f : 1f); if (Hero != null) Hero.AddShake(0.2f); return; }
            Shatter.Body(bones, Center, scale * 1.35f, giant ? 44 : 32, h.dir * 3.5f, 2.2f, headKill, Break(h, new Limbs.Fate { n = 7, push = h.dir * 3f, waist = 0.95f, neck = 0.65f, part = 0.6f, pow = 1f }));
            Snd.At("agnecdie", Center, 1f, giant ? 0.75f : 1f);
            Snd.At("gibbig", Center, 1f, Random.Range(0.92f, 1.05f));
            var hh = Hero;
            if (hh != null) hh.AddShake(0.3f);
            Destroy(gameObject);
        }
    }
}
