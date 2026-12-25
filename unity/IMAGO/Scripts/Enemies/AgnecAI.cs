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
    /// </summary>
    public class AgnecAI : Enemy
    {
        AgnecAnimator anim;
        PoseClip slam, throwC, charge, idle, walk, roar;
        ImagoRigLite rig;
        float scale = 1f;
        bool giant, stationary;

        enum St { Idle, Engage, Slam, Throw, Charge }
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
            if (cap != null)
            {
                gameObject.layer = Layers.Body;
                cap.center = new Vector3(0f, 1.2f, 0f);
                cap.height = 2.4f;
                cap.radius = 0.5f;
                var hb = gameObject.AddComponent<Hitbox>();
                hb.owner = this; hb.mult = 1f;
            }
            if (rig.Head != null) Sphere(rig.Head, new Vector3(0f, 0.12f, 0.03f), 0.25f, 1.5f, true);
            pose = gameObject.AddComponent<PosePlayer>();
            pose.Init(bones, anim.HipsRest, Life.Agnec);
            lively = pose.life;
            var bank = ClipBank.Load("Agnec/agnec_clips");
            slam = ClipBank.Get(bank, "slam");
            throwC = ClipBank.Get(bank, "throw");
            charge = ClipBank.Get(bank, "charge");
            idle = ClipBank.Get(bank, "idle"); walk = ClipBank.Get(bank, "walk"); riseClip = ClipBank.Get(bank, "rise");
            roar = ClipBank.Get(bank, "roar");
            if (roar != null && roar.mask == null) roar.MaskFrom(bones, "Spine", 0.9f);        // ревёт на ходу: корпус и руки, ноги идут дальше
            pose.OnEvent += OnClipEvent;
            pose.Play(idle, 0f, 1f, true);
            pose.SetTime(idle, Random.value * 9f);
            PlayRise();
            gameObject.AddComponent<JointCracks>().Init(rig, new[] { anim.Mat });
            // на постаменте, крыше или в яме (не на земле площади) — стоит на месте
            Vector3 p = StandAt;
            stationary = !NavGrid.WalkAt(p, navMask);
            if (stationary) patrol = false;
            slamCd = Random.Range(0.5f, 1.5f);
            throwCd = Random.Range(1f, 2.5f);
            chargeCd = Random.Range(1.5f, 3f);
        }

        void Roar(float speed = 1f) { if (pose != null) pose.Play(roar, 0.16f, speed, true); }

        protected override void OnAlert() { if (st == St.Idle) st = St.Engage; Roar(); Snd.At("agnecroar", Eye, 0.7f, (giant ? 0.72f : 1f) * Random.Range(0.92f, 1.08f), 0.4f); }
        protected override void OnStun() { if (st == St.Slam || st == St.Throw || st == St.Charge) { st = St.Engage; glide = false; DropHeld(); pose.Play(idle, 0.15f, 1f, false); } }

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
            if (c == slam && ev == "hit") DoSlam();
            else if (c == throwC && ev == "grab") Grab();
            else if (c == throwC && ev == "throw") Throw();
            else if (c == charge && ev == "go") { glide = true; chargeHit = false; LockChargeDir(); Snd.At("charge", Center, 1f, giant ? 0.8f : 1f); }
            else if (c == charge && ev == "stop") glide = false;
        }

        void Update()
        {
            float dt = Time.deltaTime;
            if (!BaseTick(dt) || dead) return;
            stT += dt; slamCd -= dt; throwCd -= dt; chargeCd -= dt;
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
                case St.Engage: Engage(dt, to, dy, dist); break;
                case St.Slam:
                    Lunge(dist);
                    if (pose.TimeOf(slam) < 0.55f) TurnTo(to, 160f, dt);
                    if (Done(slam)) { st = St.Engage; slamCd = Random.Range(2.4f, 3.2f) * CdK; }
                    break;
                case St.Throw:
                    Lunge(dist);
                    if (pose.TimeOf(throwC) < 1.0f) TurnTo(to, 150f, dt);
                    if (Done(throwC)) { st = St.Engage; throwCd = Random.Range(2.0f, 2.8f) * CdK; DropHeld(); }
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
            // удар об пол — если герой рядом и примерно на нашем уровне
            if (dist < slamR && dy > -1.5f && dy < 4f * scale && slamCd <= 0f)
            {
                Begin(St.Slam, slam);
                Snd.At("agnecwind", Eye, 0.7f, giant ? 0.75f : 1f);
                return;
            }
            // рывок — средняя дистанция, прямая дорога, герой на земле рядом с нашим уровнем
            if (!stationary && dist > 7f && dist < 22f && Mathf.Abs(dy) < 2f && chargeCd <= 0f && see
                && NavGrid.LineWalkable(transform.position, HeroFeet, navMask) && Mathf.Abs(YawTo(HeroFeet)) < 70f)
            {
                Begin(St.Charge, charge);
                glide = false;
                Snd.At("agnecwind", Eye, 0.8f, giant ? 0.8f : 1.15f);
                return;
            }
            // бросок — издалека
            if (dist > 8f && dist < 55f && throwCd <= 0f && see && Mathf.Abs(YawTo(HeroFeet)) < 50f && RangedTurn())
            {
                Begin(St.Throw, throwC);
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
            st = s; stT = 0f; hitDone = false;
            wWalk = 0f;
            pose.Stop(roar, 0.12f);
            pose.Play(c, 0.18f, actSpeed, true);
        }

        // ---------------------------------------------------------------- удар об пол

        void DoSlam()
        {
            if (hitDone) return;
            hitDone = true;
            Vector3 impact = (rig.HandL != null && rig.HandR != null) ? (rig.HandL.position + rig.HandR.position) * 0.5f : transform.position + transform.forward * 1.3f * scale;
            impact.y = GroundY(impact, transform.position.y);
            var wave = Shockwave.Spawn(impact, giant ? 12f : 14f, giant ? 22f : 16f, giant ? 30f : 25f);
            Shatter.Burst(impact + Vector3.up * 0.2f, 0.3f * scale, 7, 6f, Vector3.up);
            var hh = Hero;
            if (hh != null)
            {
                float d = (hh.Feet - impact).magnitude;
                if (d < 2.6f * scale) wave.hitDone = hh.Damage(giant ? 30f : 25f, impact, 12f) || wave.hitDone;     // кулаками или волной — один раз
                if (d < 30f) hh.AddShake(0.6f * (1f - d / 30f));
            }
        }

        // ---------------------------------------------------------------- бросок

        void Grab()
        {
            if (rig.HandR == null) return;
            DropHeld();
            var go = new GameObject("Chunk");
            go.transform.SetParent(rig.HandR, false);
            go.transform.localPosition = new Vector3(0f, -0.2f, 0.05f);
            go.transform.localRotation = Random.rotation;
            go.transform.localScale = Vector3.one * 0.5f;
            go.AddComponent<MeshFilter>().sharedMesh = ShardMesh();
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = shardMat;
            mr.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.On;
            Casters.Add(mr);
            held = go.transform;
            Vector3 g = rig.HandR.position; g.y = GroundY(g, transform.position.y);
            Fx.Puff(g + Vector3.up * 0.2f, 0.6f * scale, 2f * scale, new Color(0.5f, 0.45f, 0.4f, 0.7f), 0.8f, Vector3.up * 0.6f);
            Shatter.Burst(g + Vector3.up * 0.1f, 0.18f * scale, 4, 3f, Vector3.up);
            Snd.At("rockgrab", g, 0.8f, Random.Range(0.95f, 1.1f));
        }

        static Mesh ShardMesh() { return Shatter.RandomShape(); }

        void DropHeld() { if (held != null) { Destroy(held.gameObject); held = null; } }

        void Throw()
        {
            Vector3 from = held != null ? held.position : (rig.HandR != null ? rig.HandR.position : Eye);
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
            if (Done(charge)) { st = St.Engage; glide = false; chargeCd = Random.Range(4f, 5.5f) * CdK; }
        }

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
            Shatter.Body(bones, Center, scale * 1.35f, giant ? 44 : 32, h.dir * 3.5f, 2.2f, headKill);
            Snd.At("agnecdie", Center, 1f, giant ? 0.75f : 1f);
            Snd.At("gibbig", Center, 1f, Random.Range(0.92f, 1.05f));
            var hh = Hero;
            if (hh != null) hh.AddShake(0.3f);
            Destroy(gameObject);
        }
    }
}
