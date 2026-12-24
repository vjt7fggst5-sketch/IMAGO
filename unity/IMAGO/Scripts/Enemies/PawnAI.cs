using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Пешка (Послушник) — пушечное мясо, как Filth в ULTRAKILL: увидела — несётся бегом (9.4 м/с, быстрее шага героя).
    /// • Вплотную (до 2 м): удар когтями — случайно один из трёх: боковой правой, боковой левой или сверху двумя руками
    ///   (20 урона, удар через 0.30 с после замаха).
    /// • Чуть дальше (2–3.6 м): прыжок-бросок с когтями (25 урона; у Filth 30, но наши ходят тройками и прыгают разом; удар через 0.34 с — можно увернуться рывком).
    /// 10 ХП (Filth 0.5 × 20): умирает с одного выстрела, опасна толпой. Пастырь может держать Пешек возле себя (охрана) и разъярять их.
    /// </summary>
    public class PawnAI : Enemy
    {
        public const float LeapRange = 3.6f, MeleeRange = 2.0f, LeapDamage = 25f, StrikeDamage = 20f, Cooldown = 0.6f, StrikeCooldown = 0.5f,
                           Hp = 10f, RunK = 1.2f;

        PawnAnimator anim;
        PoseClip attackClip, current, stance, gait, stagger, air;
        bool running, moving;                          // что играет: бег или стойка; moving — ничего из них (удар, кувырок)
        PoseClip[] strikes;
        int lastStrike = -1;
        ImagoRigLite rig;

        enum St { Idle, Chase, Attack, Stagger, Rise, Return, Hooked, Drop }
        St st = St.Idle;
        float stunFor = 0.4f, dropV;
        Vector3 dropSide;
        float stT, cd, speedMul = 1f, buffT, wRun, seen;
        bool hitDone;
        Vector3 attackDir;

        // охрана Пастыря
        public Transform guardCenter;
        public bool frenzy;
        Vector3 guardSpot;
        float guardRepick;

        public static PawnAI Spawn(Vector3 pos, float yaw, Transform parent)
        {
            var go = PawnFactory.Spawn(pos, yaw, PawnFactory.BaseHeight, parent);
            if (go == null) return null;
            return go.AddComponent<PawnAI>();
        }

        void Start()
        {
            title = "Послушник";
            maxHp = hp = Hp;
            radius = 0.4f; height = 2f;
            navMask = NavGrid.Small;
            orbs = 1; orbChance = 0.42f;
            anim = GetComponent<PawnAnimator>();
            bones = anim.Bones;
            rig = new ImagoRigLite(bones);
            shardMat = anim.Mat;
            AddTint(anim.Mat);
            // капсула фабрики — только тело до шеи; голова — отдельная сфера (слабое место)
            var cap = GetComponent<CapsuleCollider>();
            if (cap != null)
            {
                gameObject.layer = Layers.Body;
                cap.center = new Vector3(0f, 0.78f, 0f);
                cap.height = 1.56f;
                cap.radius = 0.34f;
                var hb = gameObject.AddComponent<Hitbox>();
                hb.owner = this; hb.mult = 1f;
            }
            if (rig.Head != null) Sphere(rig.Head, new Vector3(0f, 0.1f, 0.04f), 0.2f, 1.5f, true);
            pose = gameObject.AddComponent<PosePlayer>();
            pose.Init(bones, anim.HipsRest, Life.Pawn);
            lively = pose.life;
            var bank = ClipBank.Load("Pawn/pawn_clips");
            attackClip = ClipBank.Get(bank, "attack");
            strikes = new[] { ClipBank.Get(bank, "swipe_r"), ClipBank.Get(bank, "swipe_l"), ClipBank.Get(bank, "overhead") };
            stance = ClipBank.Get(bank, "stance"); stagger = ClipBank.Get(bank, "stagger"); air = ClipBank.Get(bank, "air"); riseClip = ClipBank.Get(bank, "rise");
            // бег у каждого свой: прямой, рваный или боком — толпа не марширует
            string[] gaits = { "run", "run", "run1", "run1", "run2" };
            gait = ClipBank.Get(bank, gaits[Random.Range(0, 5)]);
            pose.OnEvent += OnClipEvent;
            gameObject.AddComponent<JointCracks>().Init(rig, new[] { anim.Mat });
            cd = Random.Range(0f, 0.4f);
            Loco(false, 0f);
            pose.SetTime(stance, Random.value * 6f);
            if (st == St.Rise) Move1(riseClip, 0f, 0.8f);
            PlayRise();
        }

        // ---- движение тела: бег и стойка сменяют друг друга, остальное — одно движение целиком
        void Loco(bool run, float fade = -1f)
        {
            if (moving && running == run && fade != 0f) return;
            moving = true; running = run;
            PoseClip c = run ? gait : stance;
            bool cold = pose.WeightOf(c) <= 0f;
            pose.Play(c, fade >= 0f ? fade : run ? 0.14f : 0.26f, run ? Pace : 1f, false);
            if (run && cold && c != null) pose.SetTime(c, Random.value * c.Length);
        }

        /// <summary>Одно движение целиком (вылез, пошатнулся, кувыркается): from — с какой секунды.</summary>
        void Move1(PoseClip c, float fade = 0.1f, float speed = 1f, float from = 0f)
        {
            moving = false;
            pose.Play(c, fade, speed, true);
            if (from > 0f) pose.SetTime(c, from);
        }

        float Pace { get { return RunK * (frenzy ? 1.1f : 1f) * (buffT > 0f ? 1.15f : 1f); } }

        /// <summary>Вылезает из-под земли (призыв Пастыря).</summary>
        public void RiseFromGround()
        {
            st = St.Rise; stT = 0f;
            transform.position += Vector3.down * 2.1f;
            alerted = true;
            Fx.Puff(transform.position + Vector3.up * 2.2f, 0.8f, 2.6f, new Color(0.45f, 0.4f, 0.36f, 0.75f), 0.9f, Vector3.up * 0.8f);
            Vector3 at = transform.position + Vector3.up * 2.1f;
            float sd = Random.value * 90f;
            Energy.Play(2f, (b, t) => EnergyFx.Summon(b, at, t, 2f, sd, EnergyPal.Blood));
        }

        public override bool Busy { get { return st != St.Chase && st != St.Idle; } }
        protected override float RageLook { get { return frenzy ? 1f : buffT > 0f ? 0.5f : 0f; } }
        public void Buff(float seconds) { buffT = Mathf.Max(buffT, seconds); }

        protected override void OnAlert() { if (st == St.Idle) st = St.Chase; if (Random.value < 0.3f) Snd.At("pawnscream", Eye, 0.55f, Random.Range(0.85f, 1.25f), 0.25f); }
        protected override void OnStun() { if (st == St.Attack || st == St.Chase) { st = St.Stagger; stT = 0f; stunFor = 0f; current = null; Move1(stagger, 0.08f, 0.7f); } }

        protected override void OnHurt(Hit h, float dmg, bool weak)
        {
            if ((h.kind == HitKind.Heavy || h.kind == HitKind.Blast) && st != St.Rise && st != St.Hooked && st != St.Drop)
            {
                st = St.Stagger; stT = 0f; stunFor = 0.4f;
                current = null;
                Move1(stagger, 0.06f);
                Vector3 d = h.dir; d.y = 0f;
                MoveGround(d.normalized * (h.kind == HitKind.Blast ? 3f : 1.2f));
            }
        }

        // цепь: летит к герою, потом 0,6 с оглушён — время на выстрел в упор
        public override bool ChainLight { get { return true; } }

        public override bool ChainPull(Vector3 to, float dt)
        {
            if (dead) return true;
            if (st != St.Hooked) { st = St.Hooked; current = null; Move1(air, 0.1f); }
            stT = 0f;
            TurnTo(to - transform.position, 900f, dt);
            return PullStep(to, 1.7f, dt);
        }

        public override void ChainFree()
        {
            if (dead || st != St.Hooked) return;
            st = St.Drop; stT = 0f; dropV = 0f; dropSide = Vector3.zero;
        }

        /// <summary>Волна от удара героя вниз: летит вверх и в сторону, падает и на миг оглушён.</summary>
        public override void Launch(float up, Vector3 away)
        {
            if (dead || Rising || st == St.Rise || st == St.Hooked) return;
            st = St.Drop; stT = 0f; dropV = -up; dropSide = away;
            current = null;
            Move1(air, 0.1f);
        }

        void OnClipEvent(PoseClip c, string ev)
        {
            if (c != current || ev != "hit" || hitDone) return;
            hitDone = true;
            if (!HeroAlive) return;
            bool leap = c == attackClip;
            Vector3 to = HeroFeet - transform.position;
            float dy = to.y; to.y = 0f;
            float reach = (leap ? 2.0f : 1.9f) * transform.lossyScale.y;
            // боковые удары задевают широкой дугой, удар сверху и прыжок — только перед собой
            float cone = leap ? 0.2f : (c == strikes[2] ? 0.3f : -0.15f);
            if (to.magnitude < reach && dy > -1f && dy < 1.9f && Vector3.Dot(to.normalized, transform.forward) > cone)
            {
                Hero.Damage(leap ? LeapDamage : StrikeDamage, transform.position, leap ? 6f : 4f);
                Gore.Puff(HeroChest, 0.3f, 1.2f, new Color(0.5f, 0.03f, 0.02f, 0.6f), 0.3f, Vector3.zero);
                Snd.At("claw", HeroChest, 0.9f, Random.Range(0.9f, 1.1f));
            }
            else Snd.At("swing", Center, 0.6f, leap ? 0.9f : Random.Range(1.1f, 1.3f));
        }

        float Speed
        {
            get
            {
                return PawnAnimator.RunV * transform.lossyScale.y * speedMul * Pace;
            }
        }

        void Update()
        {
            float dt = Time.deltaTime;
            if (!BaseTick(dt) || dead) return;
            stT += dt; cd -= dt; buffT -= dt;
            Vector3 feet = HeroFeet;
            Vector3 to = feet - transform.position; float dy = to.y; to.y = 0f;
            float dist = to.magnitude;

            // заметить героя: виден ближе 40 м, или подошёл вплотную, или ранен
            if (!alerted && HeroAlive)
            {
                seen = SeesHero(40f) ? seen + dt : 0f;
                if (seen > 0.15f || dist < 6f) Alert();
            }

            switch (st)
            {
                case St.Idle:
                    Loco(false);
                    break;

                case St.Rise:
                {
                    float k = Mathf.Clamp01(stT / 0.7f);
                    Vector3 p = transform.position;
                    float gy = GroundY(p + Vector3.up * 2.2f, p.y + 2.1f);
                    p.y = Mathf.Lerp(gy - 2.1f, gy, 1f - (1f - k) * (1f - k));
                    transform.position = p;
                    TurnTo(to, 360f, dt);
                    if (k >= 1f) { st = St.Chase; cd = 0.3f; }
                    return;
                }

                case St.Stagger:
                    if (stT > stunFor) st = St.Chase;
                    break;

                case St.Hooked:
                    if (stT > 0.2f) ChainFree();                   // цепь пропала, а отпустить забыли
                    return;

                case St.Drop:
                {
                    dropV += 28f * dt;
                    if (dropSide != Vector3.zero) MoveGround(dropSide * dt);
                    Vector3 q = transform.position;
                    float floor = GroundY(q, -999f, 1.0f, 120f);
                    q.y -= dropV * dt;
                    if (floor < -900f) { if (stT > 3f) Kill(); transform.position = q; return; }
                    if (dropV >= 0f && q.y <= floor + 0.02f)
                    {
                        q.y = floor; transform.position = q;
                        st = St.Stagger; stT = 0f; stunFor = 0.6f;
                        Move1(attackClip, 0.07f, 0.6f, 0.42f);          // приземлился на руки и встаёт
                        if (dropV > 9f) Snd.At("bodyfall", q, 0.6f, 1.1f);
                    }
                    else transform.position = q;
                    return;
                }

                case St.Chase:
                    Chase(dt, to, dy, dist);
                    break;

                case St.Attack:
                {
                    float t = pose.TimeOf(current);
                    float aimUntil = current == attackClip ? 0.3f : 0.26f;
                    // до удара доворачиваем на героя, потом удар уже не повернуть
                    if (t < aimUntil && dist > 0.1f) { attackDir = to / dist; TurnTo(attackDir, current == attackClip ? 540f : 720f, dt); }
                    Vector3 rd = pose.RootDelta;
                    Vector3 move = transform.rotation * rd * transform.lossyScale.y;
                    // не пролетать сквозь героя
                    if (dist < 0.9f && Vector3.Dot(move, to) > 0f) move = Vector3.zero;
                    MoveGround(move);
                    if (!pose.IsPlaying(current) || t >= current.Length - 0.02f)
                    {
                        st = St.Chase; cd = current == attackClip ? Cooldown : StrikeCooldown;
                        current = null; moving = false;
                        Loco(false, 0.16f);
                    }
                    break;
                }
            }
            SnapGround(dt, 14f);
        }

        void Chase(float dt, Vector3 to, float dy, float dist)
        {
            if (!HeroAlive) { Loco(false); return; }
            // охрана: пока герой далеко от Пастыря — держимся возле него
            if (guardCenter != null && !frenzy)
            {
                Vector3 gc = guardCenter.position; gc.y = transform.position.y;
                Vector3 heroFromGuard = HeroFeet - gc; heroFromGuard.y = 0f;
                if (heroFromGuard.magnitude > 18f)
                {
                    guardRepick -= dt;
                    if (guardRepick <= 0f || guardSpot == Vector3.zero)
                    {
                        guardRepick = Random.Range(2f, 4f);
                        Vector3 sp;
                        NavGrid.RandomAround(gc, 3f, 9f, navMask, out sp);
                        guardSpot = sp;
                    }
                    Vector3 g = guardSpot - transform.position; g.y = 0f;
                    if (g.magnitude > 1.2f)
                    {
                        float pl;
                        Vector3 sd = NavGrid.Steer(transform.position, guardSpot, navMask, out pl);
                        Run(sd, dt, 0.8f);
                    }
                    else { Loco(false); TurnTo(to, 240f, dt); wRun = 0f; }
                    return;
                }
            }
            // рядом и на одной высоте: вплотную — удар когтями (один из трёх), чуть дальше — прыжок-бросок
            float k = transform.lossyScale.y;
            if (dist < LeapRange * k && dy > -1f && dy < 1.6f && cd <= 0f && Clear(Eye, HeroChest) && MeleeTurn())
            {
                PoseClip c;
                if (dist < MeleeRange * k)
                {
                    int i = Random.Range(0, strikes.Length);
                    if (i == lastStrike) i = (i + 1 + Random.Range(0, strikes.Length - 1)) % strikes.Length;   // не два одинаковых подряд
                    lastStrike = i;
                    c = strikes[i];
                }
                else c = attackClip;
                if (c != null)
                {
                    st = St.Attack; stT = 0f; hitDone = false; current = c; wRun = 0f;
                    attackDir = dist > 0.01f ? to / dist : transform.forward;
                    moving = false;
                    pose.Play(c, c == attackClip ? 0.06f : 0.08f, (frenzy ? 1.15f : 1f) * (buffT > 0f ? 1.15f : 1f), true);
                    Snd.At(Random.value < 0.5f ? "pawnattack" : "swing", Eye, 0.55f, Random.Range(0.9f, 1.15f));
                    return;
                }
            }
            float pathLen;
            Vector3 dir = NavGrid.Steer(transform.position, HeroFeet, navMask, out pathLen);
            if (dist < 1.0f && (Mathf.Abs(dy) < 1.6f || !NavGrid.High(navMask))) { Loco(false); TurnTo(to, 540f, dt); wRun = 0f; return; }
            Run(dir, dt, 1f);
        }

        void Run(Vector3 dir, float dt, float k)
        {
            Loco(true);
            pose.SetSpeed(gait, Pace);
            TurnTo(dir, 540f, dt);
            // бежим по направлению взгляда, разгон как у анимации; на крутом повороте притормаживаем
            wRun += (1f - wRun) * Mathf.Min(1f, dt * 9f);
            float align = Mathf.Clamp01(Vector3.Dot(transform.forward, dir) * 0.5f + 0.6f);
            MoveGround(transform.forward * Speed * k * wRun * align * dt);
        }

        protected override void Die(Hit h)
        {
            bool blast = h.kind == HitKind.Blast;
            Shatter.Body(bones, Center, 0.95f, h.kind == HitKind.Saw ? 9 : 13, h.dir * (blast ? 7f : 4.5f), blast ? 1.25f : 1f, headKill);
            Snd.At("gib", Center, 1.2f, Random.Range(0.86f, 1.08f), 0.05f);
            Destroy(gameObject);
        }
    }
}
