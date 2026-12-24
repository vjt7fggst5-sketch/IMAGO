using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Лучник — крылатый Агнец с красной повязкой и невидимым луком. Всё время в воздухе: кружит вокруг героя на 16–24 м,
    /// грудь на высоте ~6–10 м (достать — тройным прыжком, отскоком после удара вниз или издалека). 200 ХП.
    /// • Выстрел (каждые ~2.2 с): зависает, натягивает — красная стрела 48 м/с с упреждением, 25 урона.
    /// • Залп (раз в ~6 с): три стрелы подряд с разным упреждением, по 15.
    /// • Рывок вбок: если за 1.2 с получил 50+ урона или ты подлетел ближе 7 м.
    /// Сбит — падает на пол и раскалывается.
    /// </summary>
    public class ArcherAI : Enemy
    {
        const float HOVER_Y = 2.6f, HIT_T = 0.16f, LAND = 0.95f;
        const float P_HOVER = 1.15f, P_FLY = 0.82f;

        ImagoRig rig;
        ImagoRigLite lite;
        PoseClip hover, flyL, fly, flyR, shot, volley, dashL, dashR, down;
        Material bodyMat, wingMat, bandMat;
        Vector3 grip, nock;
        Transform handL, handR;

        enum St { Idle, Fly, Act, Dash, Fall, Hooked, Down }
        St st = St.Idle;
        PoseClip acting, dashClip;
        float phase, ww, bank, prevYaw, shotCd, volleyCd, dashCd, dmgAcc, dmgT, seen, repick, prevHx, fallY0, downStartY, hold;
        int fired;
        Vector3 vel, target, home;
        float orbitA, orbitR = 20f, orbitAlt = 4f;
        bool inHand;                     // стрела на тетиве
        float holdK;                     // сколько она уже набрала силы (0..1)
        bool landed;

        public static ArcherAI Spawn(Vector3 pos, float yaw, Transform parent)
        {
            var model = ImagoModel.Load("Archer/archer_model");
            if (model == null) return null;
            var root = new GameObject("Archer");
            if (parent != null) root.transform.SetParent(parent, false);
            root.transform.SetPositionAndRotation(pos, Quaternion.Euler(0f, yaw, 0f));
            var a = root.AddComponent<ArcherAI>();
            a.Build(model);
            a.home = pos;
            return a;
        }

        void Build(ImagoModel model)
        {
            Texture tex = ImagoModel.Tex("Archer/archer_tex", false), flesh = ImagoModel.Tex("Archer/archer_flesh", true);
            bodyMat = ImagoModel.MarbleMat("IMAGO_Archer", tex, flesh, true, 0.42f, 5f / 16f);
            wingMat = ImagoModel.MarbleMat("IMAGO_ArcherWing", ImagoModel.Tex("Archer/archer_wing", true), null, true, 0.42f, 0f);
            bandMat = ImagoModel.MarbleMat("IMAGO_ArcherBand", ImagoModel.White, null, true, 0.42f, 0f);
            var mats = new Material[6];
            mats[ImagoModel.MatMarble] = bodyMat; mats[ImagoModel.MatWing] = wingMat; mats[ImagoModel.MatBand] = bandMat;
            mats[ImagoModel.MatVColor] = bandMat;
            rig = model.Build(transform, mats, new Vector3(5.6f, 5.4f, 3.6f));
            bones = rig.bones;
            lite = new ImagoRigLite(bones);
            handL = lite.HandL; handR = lite.HandR;
            grip = model.TableV3("GRIP", new Vector3(0.03f, -0.11f, 0.027f));
            nock = model.TableV3("NOCK", new Vector3(-0.13f, -0.22f, 0.05f));
            pose = gameObject.AddComponent<PosePlayer>();
            pose.Init(bones, rig.hipsRest, Life.Archer);
            pose.fadeDone = true;                       // под выстрелом и рывком всегда есть взмахи
            lively = pose.life;
            pose.hipsExtra = new Vector3(0f, HOVER_Y, 0f);
            var clips = ClipBank.Load("Archer/archer_clips");
            hover = ClipBank.Get(clips, "hover"); flyL = ClipBank.Get(clips, "fly_l"); fly = ClipBank.Get(clips, "fly"); flyR = ClipBank.Get(clips, "fly_r");
            shot = ClipBank.Get(clips, "shot"); volley = ClipBank.Get(clips, "volley");
            dashL = ClipBank.Get(clips, "dash_l"); dashR = ClipBank.Get(clips, "dash_r"); down = ClipBank.Get(clips, "down");
            pose.OnEvent += OnClipEvent;
            var jc = gameObject.AddComponent<JointCracks>();
            jc.Init(lite, new[] { bodyMat });
            AddTint(bodyMat); AddTint(wingMat); Own(bandMat);
            shardMat = bodyMat;
            HumanHitboxes(lite, 0.3f, 0.2f, 0.1f, 1.5f);
            foreach (string s in new[] { "L", "R" })
            {
                Limb(lite.Find("WingArm." + s), lite.Find("WingFore." + s), 0.14f, 0.6f);
                Limb(lite.Find("WingFore." + s), lite.Find("WingHand." + s), 0.14f, 0.6f);
                Limb(lite.Find("WingHand." + s), lite.Find("Prim3." + s), 0.18f, 0.6f);
            }
            // стрела в руке, пока натягивает
            Energy.Attach(this, DrawHeld);
            phase = Random.value * 6f;
        }

        void Start()
        {
            title = "Лучник";
            maxHp = hp = 200f;
            radius = 1.2f; height = 3f;
            flying = true;
            orbs = 4; orbChance = 1f;
            shotCd = Random.Range(1.5f, 2.6f);
            volleyCd = Random.Range(4f, 7f);
            // стартовая высота: не выше 10 м над землёй под ним (из круга вылетает сразу на свою высоту)
            Vector3 p = StandAt;
            if (!Rising)
            {
                float g = GroundY(new Vector3(p.x, p.y + 5f, p.z), 0f, 0f, 90f);
                p.y = Mathf.Min(p.y, g + 6f);
                transform.position = p;
            }
            home = p;
            orbitA = Random.value * Mathf.PI * 2f;
        }

        public override Vector3 Center { get { return lite != null && lite.Chest != null ? lite.Chest.position : transform.position + Vector3.up * 4f; } }
        public override Vector3 Eye { get { return lite != null && lite.Head != null ? lite.Head.position : transform.position + Vector3.up * 5f; } }

        protected override void OnAlert() { if (st == St.Idle) { st = St.Fly; repick = 0f; } Snd.At("archercry", Eye, 0.6f, Random.Range(0.95f, 1.1f), 0.4f); }
        protected override void OnStun() { if (st == St.Act) { st = St.Fly; repick = 0f; acting = null; inHand = false; pose.StopAll(0.15f); } }

        protected override void OnHurt(Hit h, float dmg, bool weak)
        {
            dmgAcc += dmg; dmgT = 1.2f;
            if (st != St.Fall && st != St.Dash && st != St.Hooked && st != St.Down && dmgAcc >= 50f && dashCd <= 0f) StartDash();
        }

        /// <summary>Видит ли грудь героя: ни стены между ними, ни тела внутри стены.</summary>
        bool Open() { Vector3 c = Center; return Clear(c, HeroChest) && !Physics.CheckSphere(c, 0.1f, Layers.WorldMask, QueryTriggerInteraction.Ignore); }
        void GiveUp() { st = St.Fly; acting = null; inHand = false; repick = 0f; pose.StopAll(0.2f); shotCd = Mathf.Max(shotCd, 0.5f); }
        /// <summary>Толчок (дробовик в упор).</summary>
        public void Push(Vector3 dv) { if (st == St.Fly || st == St.Act || st == St.Idle) vel += dv; }

        // Сквозь стены не летает: шагнул в стену — остаётся, где был; оказался внутри — выбирается к ближайшему свободному месту
        const float Body = 0.85f;
        Vector3 okAt; bool okSet; float blind;
        static bool Inside(Vector3 p, float r) { return Physics.CheckSphere(p, r, Layers.WorldMask, QueryTriggerInteraction.Ignore); }
        void Guard(float dt)
        {
            if (dead || Rising || st == St.Fall || st == St.Hooked || st == St.Down) { okSet = false; return; }
            Vector3 c = Center;
            if (okSet)
            {
                Vector3 d = c - okAt;
                if (d.magnitude > 3f) { okSet = false; return; }
                if (!Inside(c, Body) && Clear(okAt, c)) { okAt = c; return; }
                transform.position -= d; vel *= -0.2f; repick = Mathf.Min(repick, 0.15f);
                return;
            }
            if (!Inside(c, Body)) { okAt = c; okSet = true; return; }
            float bd = 1e9f; Vector3 best = c;
            for (int i = 0; i < 40; i++)
            {
                float r = 1f + 0.35f * i;
                if (r >= bd) break;
                float a = Random.value * 6.283f;
                Vector3 q = c + new Vector3(Mathf.Cos(a), Random.Range(-0.6f, 1f), Mathf.Sin(a)) * r;
                if (!Inside(q, Body + 0.1f)) { bd = r; best = q; }
            }
            if (bd < 1e8f) transform.position += (best - c) * Mathf.Min(1f, 12f * dt / Mathf.Max(0.1f, (best - c).magnitude));
        }

        void OnClipEvent(PoseClip c, string ev)
        {
            if (c == shot || c == volley)
            {
                if (!Open()) { GiveUp(); return; }
                if (ev == "nock") { inHand = true; holdK = 0f; }
                else if (ev == "fire")
                {
                    inHand = false;
                    if (c == shot) FireArrow(25f, 0.9f);
                    else { float[] lead = { 0.9f, 1.3f, 0.45f }; FireArrow(15f, lead[Mathf.Min(fired, 2)]); }
                    fired++;
                }
            }
        }

        // ---------------------------------------------------------------- цепь: сдёрнут с неба, падает и 1 с не взлетает

        float downT, downV, extraY = HOVER_Y;
        public override bool ChainLight { get { return true; } }

        public override bool ChainPull(Vector3 to, float dt)
        {
            if (dead || st == St.Fall) return true;
            if (st != St.Hooked) { st = St.Hooked; pose.StopAll(0.1f); acting = null; inHand = false; vel = Vector3.zero; }
            downT = 0f;
            TurnTo(to - transform.position, 720f, dt);
            return PullStep(to, 2.6f, dt);
        }

        public override void ChainFree()
        {
            if (dead || st != St.Hooked) return;
            st = St.Down; downT = 0f; downV = 0f;
        }

        /// <summary>Герой обрушился сверху: сбит на землю.</summary>
        public override void Launch(float up, Vector3 away)
        {
            if (dead || Rising || st == St.Fall || st == St.Hooked) return;
            st = St.Down; downT = 0f; downV = 14f;
            pose.StopAll(0.1f); acting = null; inHand = false; vel = Vector3.zero;
        }

        // лежит на земле: таз опускается, через секунду взлетает
        void Downed(float dt)
        {
            downT += dt;
            Vector3 p = transform.position;
            // пол ищем сверху: цепь могла затянуть ниже пола — тогда встаёт на него, а не падает вечно
            float g = GroundY(p, -999f, 1.5f, 120f);
            if (g < -900f) g = GroundY(p, p.y, 6f, 126f);
            downV += 30f * dt;
            bool was = p.y > g + 0.05f;
            p.y = Mathf.Max(g, p.y - downV * dt);
            if (p.y <= g + 0.05f)
            {
                if (was && downV > 4f)
                {
                    Fx.Puff(p + Vector3.up * 0.4f, 0.8f, 3f, new Color(0.5f, 0.45f, 0.4f, 0.6f), 0.7f, Vector3.up * 0.5f);
                    Snd.At("bodyfall", p, 0.9f, 0.85f);
                    downT = 0f;                                    // секунда — с момента падения
                }
                downV = 0f;
            }
            transform.position = p;
            extraY = Mathf.MoveTowards(extraY, 0.1f, dt * 9f);
            pose.hipsExtra = new Vector3(0f, extraY, 0f);
            if (downT > 1f && downV <= 0f) { st = St.Fly; repick = 0f; dashCd = 1.5f; vel = Vector3.up * 6f; }
        }

        // ---------------------------------------------------------------- такт

        void Update()
        {
            float dt = Time.deltaTime;
            bool think = BaseTick(dt);
            if (st == St.Fall) { Falling(dt); return; }
            if (!think || dead) { if (!dead) { phase += dt / P_HOVER; Locomotion(dt); } return; }
            if (st == St.Hooked || st == St.Down)
            {
                phase += dt / P_FLY;
                if (st == St.Down) Downed(dt);
                else if ((downT += dt) > 0.2f) ChainFree();
                Locomotion(dt);
                return;
            }
            if (extraY < HOVER_Y - 0.01f && st == St.Fly)
            {
                extraY = Mathf.MoveTowards(extraY, HOVER_Y, dt * 5f);
                pose.hipsExtra = new Vector3(0f, extraY, 0f);
            }
            shotCd -= dt; volleyCd -= dt; dashCd -= dt;
            dmgT -= dt; if (dmgT <= 0f) dmgAcc = 0f;
            Vector3 hf = HeroFeet;
            Vector3 to = hf - transform.position; to.y = 0f;
            float dist = (HeroChest - Center).magnitude;

            if (!alerted && HeroAlive)
            {
                seen = SeesHero(60f) ? seen + dt : 0f;
                if (seen > 0.3f || dist < 25f) Alert();
            }

            // фаза взмахов: в полёте чаще
            float per = Mathf.Lerp(P_HOVER, P_FLY, ww);
            phase += dt / per;

            switch (st)
            {
                case St.Idle:
                    vel = Vector3.Lerp(vel, Vector3.zero, Mathf.Min(1f, dt * 2f));
                    break;
                case St.Fly:
                    FlyAround(dt, dist);
                    break;
                case St.Act:
                {
                    vel = Vector3.Lerp(vel, Vector3.zero, Mathf.Min(1f, dt * 3f));
                    TurnTo(to, 220f, dt);
                    UpdateHold();
                    blind = Open() ? 0f : blind + dt;
                    if (blind > 0.25f) { GiveUp(); break; }                 // герой ушёл за стену — опускает лук
                    if (!pose.IsPlaying(acting) || pose.TimeOf(acting) >= acting.Length - 0.02f)
                    {
                        st = St.Fly; acting = null; inHand = false; repick = 0f;
                    }
                    break;
                }
                case St.Dash:
                {
                    vel = Vector3.Lerp(vel, Vector3.zero, Mathf.Min(1f, dt * 3f));
                    float hx = dashClip.Hips(pose.TimeOf(dashClip)).x;
                    float wn = pose.NormWeight(dashClip);
                    transform.position += transform.TransformDirection(new Vector3((hx - prevHx) * 2f, 0f, 0f));
                    prevHx = hx;
                    extraY = HOVER_Y;
                    pose.hipsExtra = new Vector3(-hx * wn, HOVER_Y, 0f);
                    if (!pose.IsPlaying(dashClip) || pose.TimeOf(dashClip) >= dashClip.Length - 0.02f)
                    {
                        st = St.Fly; repick = 0f;
                        pose.hipsExtra = new Vector3(0f, HOVER_Y, 0f);
                    }
                    break;
                }
            }
            // полёт с упором в стены
            Vector3 c0 = Center;
            float len = vel.magnitude * dt;
            RaycastHit hit;
            if (len > 1e-4f && Physics.SphereCast(c0, 1.3f, vel / vel.magnitude, out hit, len + 0.1f, Layers.WorldMask, QueryTriggerInteraction.Ignore))
            {
                vel -= hit.normal * Vector3.Dot(vel, hit.normal);
                repick = 0f;
            }
            transform.position += vel * dt;
            Locomotion(dt);
            Guard(dt);
        }

        void FlyAround(float dt, float dist)
        {
            repick -= dt;
            Vector3 hf = HeroFeet;
            if (repick <= 0f)
            {
                repick = Random.Range(2.5f, 3.6f);
                for (int i = 0; i < 8; i++)
                {
                    float a = orbitA + Random.Range(0.6f, 1.3f) * (Random.value < 0.5f ? -1f : 1f);
                    float r = Random.Range(16f, 24f), alt = Random.Range(2.5f, 6f);
                    Vector3 c = hf + new Vector3(Mathf.Cos(a) * r, 0f, Mathf.Sin(a) * r);
                    float g = GroundY(new Vector3(c.x, hf.y + 25f, c.z), hf.y, 0f, 60f);
                    c.y = Mathf.Max(g, hf.y - 2f) + alt;
                    Vector3 chest = c + Vector3.up * 4f;
                    if (Physics.CheckSphere(chest, 2.2f, Layers.WorldMask, QueryTriggerInteraction.Ignore)) continue;
                    if (!Clear(chest, HeroChest)) continue;
                    orbitA = a; orbitR = r; orbitAlt = alt;
                    break;
                }
            }
            target = hf + new Vector3(Mathf.Cos(orbitA) * orbitR, 0f, Mathf.Sin(orbitA) * orbitR);
            float gy = GroundY(new Vector3(target.x, hf.y + 25f, target.z), hf.y, 0f, 60f);
            target.y = Mathf.Max(gy, hf.y - 2f) + orbitAlt;
            Vector3 want = (target - transform.position) * 1.2f;
            if (want.magnitude > 9f) want = want.normalized * 9f;
            vel += (want - vel) * Mathf.Min(1f, dt * 2f);
            // лицом по ходу, когда летит быстро; иначе — к герою
            Vector3 hv = new Vector3(vel.x, 0f, vel.z);
            Vector3 toHero = HeroFeet - transform.position; toHero.y = 0f;
            if (ww > 0.45f && hv.magnitude > 2f) TurnTo(hv, 150f, dt); else TurnTo(toHero, 200f, dt);

            if (!HeroAlive) return;
            // рывок, если подлетел вплотную
            if (dist < 7f && dashCd <= 0f) { StartDash(); return; }
            bool see = Open();
            if (see && dist < 45f)
            {
                if (volleyCd <= 0f && dist > 12f && RangedTurn()) { StartAct(volley); volleyCd = Random.Range(5.5f, 7f); shotCd = Mathf.Max(shotCd, 1.2f); }
                else if (shotCd <= 0f && RangedTurn()) { StartAct(shot); shotCd = Random.Range(1.9f, 2.6f); }
            }
        }

        void StartAct(PoseClip c)
        {
            st = St.Act; acting = c; fired = 0; blind = 0f;
            pose.Play(c, 0.25f, 1f, true);
            Snd.At("bowdraw", Eye, 0.6f, c == shot ? 1f : 1.35f);
        }

        void StartDash()
        {
            // уходим в ту сторону, где свободно; по умолчанию — от линии взгляда героя
            Vector3 right = transform.right;
            Vector3 cam = Camera.main != null ? Camera.main.transform.right : right;
            float side = Vector3.Dot(right, cam) > 0f ? 1f : -1f;
            if (Random.value < 0.35f) side = -side;
            if (Physics.CheckSphere(Center + right * side * 4f, 1.6f, Layers.WorldMask, QueryTriggerInteraction.Ignore)) side = -side;
            dashClip = side > 0f ? dashR : dashL;        // dash_r уводит вправо (+X), dash_l — влево
            st = St.Dash; prevHx = 0f;
            dashCd = 3f; dmgAcc = 0f;
            inHand = false; acting = null;
            pose.Play(dashClip, 0.08f, 1f, true);
            Snd.At("wings", Center, 0.9f, Random.Range(0.95f, 1.1f));
        }

        void UpdateHold() { holdK = inHand ? Mathf.Min(1f, holdK + Time.deltaTime * 2.4f) : 0f; }

        /// <summary>Стрела между руками, пока натягивает.</summary>
        void DrawHeld(EnergyBatch b, float time)
        {
            if (!inHand || handL == null || handR == null) return;
            Vector3 g = handL.TransformPoint(grip), n = handR.TransformPoint(nock);
            float l = (g - n).magnitude;
            if (l < 0.01f) return;
            EnergyFx.Arrow(b, n, (g - n) / l, l + 0.45f, time, 0.25f + 0.75f * holdK, 3f, false, 0f, EnergyPal.Blood, 1f, 1.3f);
        }

        void FireArrow(float dmg, float lead)
        {
            if (handL == null || !HeroAlive) return;
            Vector3 from = Projectile.Start(Center, handL.TransformPoint(grip));
            Vector3 v = Projectile.Lead(from, HeroChest, HeroVel, 48f, lead);
            var go = new GameObject("Arrow");
            go.transform.SetParent(Fx.Root, false);
            go.transform.position = from;
            go.transform.rotation = Quaternion.LookRotation(v);
            var pr = go.AddComponent<Projectile>();
            pr.velocity = v; pr.damage = dmg; pr.knock = 4f; pr.life = 3f; pr.radius = 0.22f;
            pr.impactColor = new Color(0.95f, 0.10f, 0.05f, 1f);
            float sd = Random.value * 90f;
            Vector3 dir0 = v.normalized;
            Energy.Attach(pr, (b, t) =>
            {
                Vector3 f = pr.transform.forward;
                EnergyFx.Arrow(b, pr.transform.position - f * 1.15f, f, 1.25f, t, 1f, sd, true, t, EnergyPal.Blood, 1f, 1.7f);
            });
            Energy.Play(0.55f, (b, t) => EnergyFx.Burst(b, from, dir0, t, 0.24f, sd, EnergyPal.Blood));
            Snd.At("arrow", from, 0.85f, dmg > 20f ? 1f : 1.2f);
        }

        // ---------------------------------------------------------------- позы полёта

        void Locomotion(float dt)
        {
            float speed = new Vector3(vel.x, 0f, vel.z).magnitude;
            float goal = st == St.Fly ? Mathf.Clamp01((speed - 2f) / 4f) : 0f;
            ww += (goal - ww) * Mathf.Min(1f, dt * 1.6f);
            // крен по скорости поворота: поворачивает вправо — клип fly_l (наклон вправо), влево — fly_r
            float yaw = transform.eulerAngles.y;
            float rate = Mathf.DeltaAngle(prevYaw, yaw) / Mathf.Max(1e-4f, dt);
            prevYaw = yaw;
            bank += (Mathf.Clamp(rate / 60f, -1f, 1f) - bank) * Mathf.Min(1f, dt * 3f);
            float act = 0f;
            if (acting != null) act += pose.WeightOf(acting);
            if (dashClip != null) act += pose.WeightOf(dashClip);
            act = Mathf.Clamp01(act);
            float free = 1f - act;
            pose.SetManual(hover, Mathf.Repeat(phase, 6f) * P_HOVER, (1f - ww) * free);
            float tf = Mathf.Repeat(phase, 8f) * P_FLY;
            float bl = Mathf.Max(0f, bank), br = Mathf.Max(0f, -bank);
            pose.SetManual(flyL, tf, ww * free * bl);
            pose.SetManual(fly, tf, ww * free * (1f - bl - br));
            pose.SetManual(flyR, tf, ww * free * br);
        }

        // ---------------------------------------------------------------- смерть: падает и раскалывается

        protected override void Die(Hit h)
        {
            st = St.Fall;
            landed = false;
            inHand = false;
            fallY0 = transform.position.y;
            pose.Play(down, 0.06f, 1f, true);
            vel = new Vector3(vel.x, 0f, vel.z) * 0.5f + new Vector3(h.dir.x, 0f, h.dir.z) * 2f;
            Snd.At("archerdie", Center);
            Gore.Spray(Center, Vector3.up, 40f, 7f, 0.9f, 0.05f, 1.2f);
        }

        void Falling(float dt)
        {
            float u = pose.TimeOf(down);
            if (u < 0f) u = down.Length;
            float fallk = pose.Aux(down, 1), bob = pose.Aux(down, 2), g = pose.Aux(down, 3);
            Vector3 p = transform.position;
            p += vel * dt;
            vel = Vector3.Lerp(vel, Vector3.zero, Mathf.Min(1f, dt * 1.5f));
            float ground = GroundY(new Vector3(p.x, fallY0 + 1f, p.z), 0f, 0f, 120f);
            float y;
            if (u < HIT_T) { y = HOVER_Y + bob; downStartY = y; }
            else if (u < LAND) { y = downStartY + (g - downStartY) * fallk; p.y = Mathf.Lerp(fallY0, ground, fallk); }
            else { y = g; p.y = ground; }
            transform.position = p;
            pose.hipsExtra = new Vector3(0f, y, 0f);
            if (u >= LAND + 0.1f && !landed)
            {
                landed = true;
                Vector3 c = new Vector3(p.x, ground, p.z);
                float sd = Random.value * 90f;
                Energy.Play(1.7f, (b, t) => EnergyFx.Slam(b, c, t, 4f, 0.6f, sd, EnergyPal.Dust, 0.9f));
                Fx.Puff(c + Vector3.up * 0.5f, 1.5f, 5f, new Color(0.55f, 0.5f, 0.45f, 0.7f), 0.9f, Vector3.up * 0.5f);
                Shatter.Body(bones, Center, 1.25f, 30, Vector3.zero, 1.8f, headKill);
                Snd.At("bodyfall", c, 1f, 0.85f);
                Snd.At("gibbig", c, 1f, 1.05f);
                var hh = Hero;
                if (hh != null)
                {
                    float d = (hh.Feet - c).magnitude;
                    if (d < 20f) hh.AddShake(0.4f * (1f - d / 20f));
                }
                Destroy(gameObject);
            }
        }
    }
}
