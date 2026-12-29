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
    /// Без крыла падает штопором и дальше ходит по земле, стреляет с земли. Без руки из лука не выстрелить: в воздухе пикирует на героя, на земле бьёт уцелевшей.
    /// Без ноги на земле ползёт. Потерял всё, чем дерутся, — истекает кровью.
    /// </summary>
    public class ArcherAI : Enemy
    {
        const float HOVER_Y = 2.6f, HIT_T = 0.16f, LAND = 0.95f;
        const float P_HOVER = 1.15f, P_FLY = 0.82f;

        ImagoRig rig;
        ImagoRigLite lite;
        PoseClip hover, flyL, fly, flyR, shot, volley, dashL, dashR, down, crawl, crawl0, crawl1R, crawl1L, fallR, fallL, tearR, tearL, oneR, oneL, gidle, gwalk, spin, gup, dive, shotK;
        Material bodyMat, wingMat, bandMat;
        Vector3 grip, nock;
        Transform handL, handR;

        enum St { Idle, Fly, Act, Dash, Fall, Hooked, Down, Dive, Plunge, GetUp, Topple, Ground, Aim, Claw }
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
            crawl = ClipBank.Get(clips, "crawl"); crawl0 = ClipBank.Get(clips, "crawl0"); crawl1R = ClipBank.Get(clips, "crawl1R"); crawl1L = ClipBank.Get(clips, "crawl1L");
            fallR = ClipBank.Get(clips, "fallR"); fallL = ClipBank.Get(clips, "fallL"); tearR = ClipBank.Get(clips, "tearR"); tearL = ClipBank.Get(clips, "tearL"); oneR = ClipBank.Get(clips, "oneR"); oneL = ClipBank.Get(clips, "oneL");
            gidle = ClipBank.Get(clips, "gidle"); gwalk = ClipBank.Get(clips, "gwalk"); spin = ClipBank.Get(clips, "spin"); gup = ClipBank.Get(clips, "gup"); dive = ClipBank.Get(clips, "dive"); shotK = ClipBank.Get(clips, "shotK");
            foreach (PoseClip c in new[] { tearR, tearL, shotK }) if (c != null) c.MaskFrom(bones, "Spine", 1f, "WingRoot.L", "WingRoot.R");
            pose.OnEvent += OnClipEvent;
            var jc = gameObject.AddComponent<JointCracks>();
            jc.Init(lite, new[] { bodyMat });
            AddTint(bodyMat); AddTint(wingMat); Own(bandMat);
            shardMat = bodyMat;
            HumanHitboxes(lite, 0.3f, 0.2f, 0.1f, 2f);
            foreach (string s in new[] { "L", "R" })
            {
                int w = s == "L" ? 4 : 5;
                float e = Limb(lite.Find("WingArm." + s), lite.Find("WingFore." + s), 0.16f, 0.6f, w, 0, 0f);
                e = Limb(lite.Find("WingFore." + s), lite.Find("WingHand." + s), 0.16f, 0.6f, w, 1, e);
                Limb(lite.Find("WingHand." + s), lite.Find("Prim3." + s), 0.2f, 0.6f, w, 1, e);
            }
            Limbed("archer", lite.Chest);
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
        protected override void OnStun()
        {
            if (st == St.Act || st == St.Dive) { st = St.Fly; repick = 0f; acting = null; inHand = false; pose.StopAll(0.15f); }
            else if (st == St.Aim || st == St.Claw) { st = St.Ground; acting = null; inHand = false; pose.Play(gidle, 0.15f, 1f, false); pose.Stop(shotK, 0.15f); }
        }

        protected override void OnHurt(Hit h, float dmg, bool weak)
        {
            dmgAcc += dmg; dmgT = 1.2f;
            if (!ground && !dead && hp > 0f && st != St.Fall && st != St.Dash && st != St.Hooked && st != St.Down && st != St.Dive && dmgAcc >= 50f && dashCd <= 0f) StartDash();
        }

        /// <summary>Видит ли грудь героя: ни стены между ними, ни тела внутри стены.</summary>
        bool Open() { Vector3 c = Center; return Clear(c, HeroChest) && !Physics.CheckSphere(c, 0.1f, Layers.WorldMask, QueryTriggerInteraction.Ignore); }
        void GiveUp() { if (dead) return; st = ground ? St.Ground : St.Fly; if (ground) pose.Stop(shotK, 0.2f); else pose.StopAll(0.2f); acting = null; inHand = false; repick = 0f; shotCd = Mathf.Max(shotCd, 0.5f); }
        /// <summary>Толчок (дробовик в упор).</summary>
        public void Push(Vector3 dv) { if (st == St.Fly || st == St.Act || st == St.Idle) vel += dv; }

        // Сквозь стены не летает: шагнул в стену — остаётся, где был; оказался внутри — выбирается к ближайшему свободному месту
        const float Body = 0.85f;
        Vector3 okAt; bool okSet; float blind;
        static bool Inside(Vector3 p, float r) { return Physics.CheckSphere(p, r, Layers.WorldMask, QueryTriggerInteraction.Ignore); }
        void Guard(float dt)
        {
            if (dead || Rising || ground || st == St.Fall || st == St.Hooked || st == St.Down) { okSet = false; return; }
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
            if (ev == "thud") { Slump(Center, 0.9f); return; }
            if (c == claw && ev == "hit" && st == St.Claw) { ClawHit(); return; }
            if (!dead && (c == shot || c == volley || c == shotK) && c == acting)
            {
                if (!Open()) { GiveUp(); return; }
                if (ev == "nock") { inHand = true; holdK = 0f; }
                else if (ev == "fire")
                {
                    inHand = false;
                    if (c != volley) FireArrow(25f, 0.9f);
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
            if (st != St.Hooked) { st = St.Hooked; if (!ground) pose.StopAll(0.1f); acting = null; inHand = false; vel = Vector3.zero; }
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
            if (dead || Rising || ground || st == St.Fall || st == St.Hooked) return;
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
            if (!ground)
            {
                extraY = Mathf.MoveTowards(extraY, 0.1f, dt * 9f);
                pose.hipsExtra = new Vector3(0f, extraY, 0f);
            }
            else if (downT > 1f && downV <= 0f) { st = St.Ground; return; }
            if (downT > 1f && downV <= 0f) { st = St.Fly; repick = 0f; dashCd = 1.5f; vel = Vector3.up * 6f; }
        }

        // ---------------------------------------------------------------- такт

        void Update()
        {
            float dt = Time.deltaTime;
            bool think = BaseTick(dt);
            if (st == St.Fall) { Falling(dt); return; }
            if (ground) { if (think && !dead) Walk(dt); return; }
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

            if (hurtT > 0f) hurtT -= dt;
            switch (st)
            {
                case St.Dive: Diving(dt, to); break;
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
            Vector3 step;
            Vector3 want = (Around(target, dt, out step) ? step : target - transform.position) * 1.2f;
            if (want.magnitude > 9f) want = want.normalized * 9f;
            vel += (want - vel) * Mathf.Min(1f, dt * 2f);
            // лицом по ходу, когда летит быстро; иначе — к герою
            Vector3 hv = new Vector3(vel.x, 0f, vel.z);
            Vector3 toHero = HeroFeet - transform.position; toHero.y = 0f;
            if (ww > 0.45f && hv.magnitude > 2f) TurnTo(hv, 150f, dt); else TurnTo(toHero, 200f, dt);

            if (!HeroAlive) return;
            // рывок, если подлетел вплотную
            if (dist < 7f && dashCd <= 0f) { StartDash(); return; }
            if (!Bow)                                                      // из лука не выстрелить — пикирует
            {
                diveCd -= dt;
                if (diveCd <= 0f && dist > 7f && dist < 30f && hurtT <= 0f && Open() && MeleeTurn()) StartDive();
                return;
            }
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

        // ---------------------------------------------------------------- облёт домов

        float wayT; bool wayOn; Vector3 wayAt, wayDir;

        static float Room(Vector3 o, Vector3 d, float len)
        {
            RaycastHit h;
            return Physics.SphereCast(o, 1.25f, d, out h, len, Layers.WorldMask, QueryTriggerInteraction.Ignore) ? h.distance : len;
        }

        bool Go(Vector3 u, float k, out Vector3 step) { wayDir = u; wayAt = transform.position + u * k; wayOn = true; step = wayAt - transform.position; return true; }

        /// <summary>До места t напрямик не пролететь — поднимается, пока поверх крыш не станет чисто, а под потолком сворачивает туда, где свободнее. false — путь прямой.</summary>
        bool Around(Vector3 t, float dt, out Vector3 step)
        {
            step = wayAt - transform.position;
            if ((wayT -= dt) > 0f) return wayOn;
            wayT = Random.Range(0.35f, 0.55f);
            Vector3 c = Center, d = t - transform.position, f = new Vector3(d.x, 0f, d.z);
            float l = d.magnitude, hd = f.magnitude, run = Mathf.Min(l, 24f);
            if (l < 2.5f || Room(c, d / l, run) >= run - 0.4f) { wayOn = false; wayDir = Vector3.zero; return false; }
            f = hd > 0.01f ? f / hd : transform.forward;
            float L = Mathf.Min(hd, 26f), top = Room(c, Vector3.up, 36f);
            if (hd > 2f)
                for (float y = 0f; y < top - 0.5f; y += 2.5f)
                    if (Room(c + Vector3.up * y, f, L) >= L - 0.4f) return y > 0.1f ? Go(Vector3.up, y + 1f, out step) : Go(f, L, out step);
            float bs = -1e9f, far = 0f, yaw = Mathf.Atan2(d.x, d.z);
            Vector3 best = Vector3.zero;
            for (int i = 0; i < 14; i++)
            {
                float a = yaw + (i % 2 != 0 ? 1f : -1f) * (0.45f + 0.42f * (i / 2)), y = i % 3 == 0 ? 0.5f : i % 3 == 1 ? 0f : -0.3f;
                Vector3 u = new Vector3(Mathf.Sin(a), y, Mathf.Cos(a)).normalized;
                float q = Room(c, u, 14f);
                if (q < 2f) continue;
                float v = q * (1f + 0.35f * Vector3.Dot(u, f)) + 9f * Vector3.Dot(u, wayDir);      // выбрал сторону — держится её
                if (v > bs) { bs = v; best = u; far = q; }
            }
            if (bs < -1e8f) { wayOn = false; wayDir = Vector3.zero; return false; }
            return Go(best, Mathf.Max(1.5f, far - 0.8f), out step);
        }

        // ---------------------------------------------------------------- без крыла, без руки, без ноги

        bool ground, crip;                 // упал и больше не взлетит; ещё и без ноги
        float spinY, diveCd, clawCd, bleedT;
        PoseClip claw, fell;
        Vector3 spot; bool spotOn;
        bool Bow { get { return Has(0) && Has(1); } }
        PoseClip Crawl { get { bool l = Has(0), r = Has(1); return l && r ? crawl : r ? crawl1R : l ? crawl1L : crawl0; } }
        protected override bool Settles { get { return st != St.Plunge; } }

        public override void Lost(int id, int seg, Hit h)
        {
            inHand = false; acting = null; dashClip = null; dmgAcc = 0f;
            Snd.At("archercry", Eye, 0.8f, Random.Range(1.05f, 1.2f));
            if (id > 3)
            {
                if (ground) return;
                ground = true; st = St.Plunge; downV = -3.5f; downT = 0f; spinY = id == 4 ? 1f : -1f;
                Vector3 f;
                if (Footing(26f, out f) == 1)                             // упадёт туда, где можно ходить
                {
                    const float T = 1.1f;
                    Vector3 to = f - transform.position; to.y = 0f;
                    vel = to / T * Mathf.Min(1f, 15f * T / Mathf.Max(0.1f, to.magnitude)) * 1.6f;
                }
                pose.StopAll(0.1f);
                pose.Play(spin, 0.12f, 1f, true);
                Snd.At("wings", Center, 0.9f, 0.8f);
                return;
            }
            if (st == St.Plunge) return;
            if (ground)
            {
                if (id > 1 && !crip) { Cripple(id); return; }
                if (st == St.Topple || st == St.GetUp) return;
                st = St.Ground;
            }
            else if (st == St.Act || st == St.Dash) { st = St.Fly; repick = 0f; pose.StopAll(0.15f); pose.hipsExtra = new Vector3(0f, HOVER_Y, 0f); }
            hurtT = 0.7f;
            if (id < 2) pose.Play(Side(tearR, tearL, id), 0.05f, 1f, true);
            diveCd = 1.4f;
        }

        void Cripple(int id) { crip = true; height = 1.1f; st = St.Topple; fell = Side(fallR, fallL, id); pose.Play(fell, 0.08f, 1f, true); }

        /// <summary>Ближайшее место, где можно ходить: 0 — уже на нём, 1 — нашлось, −1 — нет.</summary>
        int Footing(float R, out Vector3 at)
        {
            Vector3 p = at = transform.position;
            if (NavGrid.WalkAt(p, NavGrid.Big)) return 0;
            for (float r = 0.8f; r < R; r += 0.8f)
            {
                float a = Random.value * 6.28f;
                for (int i = 0; i < 10; i++, a += 0.628f)
                {
                    var q = new Vector3(p.x + Mathf.Cos(a) * r, p.y, p.z + Mathf.Sin(a) * r);
                    float g = GroundY(q, -999f, 1f, 60f);
                    if (g < -900f) continue;
                    q.y = g;
                    if (NavGrid.WalkAt(q, NavGrid.Big)) { at = q; return 1; }
                }
            }
            return -1;
        }

        // падает штопором, встаёт и дальше ходит пешком
        void Plunge(float dt)
        {
            Vector3 p = transform.position;
            float g = GroundY(p, -999f, Mathf.Max(1.5f, extraY + height * 0.5f), 160f);
            downV += 24f * dt;
            transform.Rotate(0f, spinY * 9f * Mathf.Rad2Deg * dt, 0f);
            vel *= 1f - Mathf.Min(1f, dt * 1.2f);
            Vector3 s = new Vector3(vel.x, 0f, vel.z) * dt;
            if (!Inside(Center + s * 3f, 0.7f)) p += s;
            p.y -= downV * dt;
            transform.position = p;
            if ((bleedT -= dt) <= 0f) { bleedT = 0.06f; Gore.Spray(Center, Vector3.up, 3f, 2f, 0.8f, 0.045f); }
            float bottom = p.y + (limb != null ? limb.Lowest(false) : extraY);
            if (g > -900f && bottom <= g + 0.05f && downV > 0f)
            {
                p.y = g;
                low = true; flying = false; radius = 0.7f; navMask = NavGrid.Big; st = St.GetUp; vel = Vector3.zero;
                pose.lift = 0f; extraY = 0f; pose.hipsExtra = Vector3.zero; pose.fadeDone = false;
                pose.Play(gup, 0.07f, 1f, true);
                Vector3 f;
                int k = Footing(7f, out f);
                if (k == 1) p = f; else if (k < 0) bleeds = true;                  // упал туда, откуда не выбраться
                transform.position = p;
                Slump(p + Vector3.up * 0.3f, 1.3f);
                Gore.Mark(p, Vector3.up, 0.7f);
            }
            else if (g < -900f && downT > 4f) Kill();
        }

        void Walk(float dt)
        {
            Vector3 to = HeroFeet - transform.position; float dy = to.y; to.y = 0f;
            float dist = to.magnitude;
            downT += dt; shotCd -= dt; clawCd -= dt;
            if (hurtT > 0f) hurtT -= dt;
            bool l = Has(0), r = Has(1);
            switch (st)
            {
                case St.Plunge: Plunge(dt); return;
                case St.Hooked: if (downT > 0.2f) ChainFree(); return;
                case St.Down: Downed(dt); return;
                case St.GetUp:
                    if (Ended(gup)) { st = St.Ground; if (!Has(2)) Cripple(2); else if (!Has(3)) Cripple(3); }
                    SnapGround(dt, 10f);
                    return;
                case St.Topple: if (Ended(fell)) st = St.Ground; return;
                case St.Aim:                                                     // натягивает лук стоя
                    TurnTo(to, 160f, dt);
                    pose.Play(gidle, 0.2f, 1f, false);
                    UpdateHold();
                    if (acting == null || Ended(acting)) { st = St.Ground; acting = null; inHand = false; }
                    SnapGround(dt, 10f);
                    return;
                case St.Claw:
                    if (dist > 1.4f) MoveGround(transform.forward * Mathf.Max(0f, pose.RootDelta.z));
                    if (pose.TimeOf(claw) < 0.6f) TurnTo(to, 170f, dt);
                    if (Ended(claw)) { st = St.Ground; clawCd = Random.Range(0.7f, 1.2f); }
                    SnapGround(dt, 10f);
                    return;
            }
            // с луком держится поодаль, без руки идёт бить уцелевшей, без обеих или без ноги — истекает
            if (crip || bleeds || (!l && !r)) BleedOut(dt, crip ? 0.11f : 0.08f);
            if (dead) return;
            if (hurtT > 0f) { TurnTo(to, 60f, dt); pose.Play(crip ? Crawl : gidle, 0.15f, crip ? 0.12f : 1f, false); return; }
            if (crip)
            {
                pose.Play(Crawl, 0.2f, 1f, false);
                if (dist > 1.2f) { TurnTo(to, 70f, dt); float s = Mathf.Max(0f, pose.RootDelta.z); MoveGround(transform.forward * s); Smear(s); }
                return;
            }
            bool see = HeroAlive && Open(), go = false;
            Vector3 goal = Vector3.zero;
            if (Bow)
            {
                if (see && dist < 42f && dist > 5f && shotCd <= 0f && Mathf.Abs(YawTo(HeroFeet)) < 45f && RangedTurn())
                {
                    st = St.Aim; acting = shotK; fired = 0; shotCd = Random.Range(3.6f, 4.6f);
                    pose.Play(gidle, 0.2f, 1f, false);
                    pose.Play(shotK, 0.2f, 1f, true);
                    Snd.At("bowdraw", Eye, 0.6f);
                    return;
                }
                if (dist < 9f)
                {
                    repick -= dt;
                    if (!spotOn || repick <= 0f)
                    {
                        repick = 1.4f;
                        Vector3 a = transform.position - to / Mathf.Max(0.1f, dist) * 9f, q;
                        spot = a; spotOn = NavGrid.WalkAt(a, navMask);
                        if (!spotOn && NavGrid.RandomAround(transform.position, 5f, 11f, navMask, out q)) { spot = q; spotOn = true; }
                    }
                    goal = spot; go = spotOn;
                }
                else if (dist > 26f || !see) { goal = HeroFeet; go = true; }
            }
            else if (l || r)
            {
                if (HeroAlive && dist < 2.9f && Mathf.Abs(dy) < 2f && clawCd <= 0f && MeleeTurn())
                {
                    st = St.Claw; claw = r ? oneR : oneL;
                    pose.Play(claw, 0.15f, 1.25f, true);
                    Snd.At("archercry", Eye, 0.5f, 0.9f);
                    return;
                }
                if (dist > 2f) { goal = HeroFeet; go = true; }
            }
            else
            {
                Vector3 q;
                Vector3 d = spot - transform.position; d.y = 0f;
                if (!spotOn || d.magnitude < 1.5f) { spotOn = NavGrid.RandomAround(transform.position, 4f, 10f, navMask, out q); spot = q; }
                goal = spot; go = spotOn;
            }
            if (go && HeroAlive)
            {
                float pl;
                Vector3 dir = NavGrid.Steer(transform.position, goal, navMask, out pl);
                pose.Play(gwalk, 0.22f, Bow ? 1.9f : 2.5f, false);
                TurnTo(dir, 200f, dt);
                MoveGround(transform.forward * (Mathf.Max(0f, pose.RootDelta.z) * Mathf.Clamp01(Vector3.Dot(transform.forward, dir) * 0.7f + 0.4f)));
            }
            else { pose.Play(gidle, 0.25f, 1f, false); TurnTo(to, 150f, dt); }
            SnapGround(dt, 10f);
        }

        void ClawHit()
        {
            Vector3 to = HeroFeet - transform.position; float dy = to.y; to.y = 0f;
            Vector3 q = claw == oneR ? handR.TransformPoint(nock) : handL.TransformPoint(grip);
            Snd.At("swing", Center, 0.8f, 0.8f);
            Gore.Puff(q, 0.3f, 1.2f, new Color(0.5f, 0.45f, 0.4f, 0.5f), 0.5f, Vector3.up * 0.5f);
            if (HeroAlive && to.magnitude < 2.9f && Mathf.Abs(dy) < 2f && Vector3.Dot(to, transform.forward) > 0f) Hero.Damage(18f, transform.position, 7f);
        }

        // без руки в воздухе: завис, крикнул — и камнем на героя
        const float DiveWind = 0.55f;
        Vector3 diveDir; bool diveGo, diveHit, diveEnd;

        void StartDive()
        {
            st = St.Dive; acting = null; diveGo = diveHit = diveEnd = false;
            pose.Play(dive, 0.12f, 1f, true);
            Snd.At("archercry", Eye, 1f, 0.85f);
        }

        void Diving(float dt, Vector3 to)
        {
            float u = pose.TimeOf(dive);
            if (Ended(dive)) { st = St.Fly; repick = 0f; diveCd = Random.Range(2.6f, 3.8f); pose.StopAll(0.2f); return; }
            if (u < DiveWind) { TurnTo(to, 300f, dt); vel *= 1f - Mathf.Min(1f, dt * 5f); vel.y += 3f * dt; return; }
            Vector3 c = Center;
            if (!diveGo)
            {
                diveGo = true;
                diveDir = (HeroChest + HeroVel * (Mathf.Min(0.5f, (HeroChest - c).magnitude / 26f) * 0.7f) - c).normalized;
                Snd.At("wings", c, 1f, 1.25f);
            }
            if (u < 1.35f && !diveEnd)
            {
                vel = diveDir * 25f;
                TurnTo(diveDir, 720f, dt);
                if (!diveHit && HeroAlive && (HeroChest - c).magnitude < 1.75f)
                {
                    diveHit = diveEnd = true;
                    if (Hero.Damage(22f, c - diveDir * 2f, 11f)) Gore.Puff(HeroChest, 0.3f, 1.2f, new Color(0.5f, 0.03f, 0.02f, 0.6f), 0.3f, Vector3.zero);
                }
                if (Vector3.Dot(HeroChest - c, diveDir) < -1.5f) diveEnd = true;
                if (diveEnd) pose.SetTime(dive, Mathf.Max(u, 1.30f));
                return;
            }
            float k = Mathf.Min(1f, dt * 4f);
            vel.x *= 1f - k; vel.z *= 1f - k; vel.y += (6.5f - vel.y) * k;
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
            act += pose.WeightOf(dive);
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
            fatal = h;
            bool later = !ground && Deaths.Air(this, h);      // ещё в воздухе: что с ним случилось — сейчас, что от него останется — на земле
            if (!later && Deaths.Start(this, h)) { Snd.At("archerdie", Center, 0.9f); return; }
            // на земле, от взрыва или от тяжёлого удара — разлетается сразу; иначе падает с неба и разбивается
            if (ground) { Burst(h.dir * 3.5f); return; }
            if (!later && ((h.kind == HitKind.Blast && h.amount >= 60f) || (h.kind == HitKind.Heavy && h.amount >= 90f))) { Burst(h.dir * 4f); return; }
            st = St.Fall;
            landed = false;
            inHand = false;
            fallY0 = transform.position.y;
            pose.Play(down, 0.06f, 1f, true);
            vel = new Vector3(vel.x, 0f, vel.z) * 0.5f + new Vector3(h.dir.x, 0f, h.dir.z) * 2f;
            Snd.At("archerdie", Center);
            Gore.Spray(Center, Vector3.up, 40f, 7f, 0.9f, 0.05f, 1.2f);
        }

        Hit fatal;                                         // чем убили: туда и придётся разрыв

        void Burst(Vector3 push)
        {
            Shatter.Body(bones, Center, 1.25f, 30, push, 1.8f, headKill, Break(fatal, new Limbs.Fate { n = 7, push = push * 0.8f, waist = 0.8f, neck = 0.5f, part = 0.6f, pow = 1f }));
            Snd.At("gibbig", Center, 1f, 1.05f);
            Destroy(gameObject);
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
                Snd.At("bodyfall", c, 1f, 0.85f);
                var hh = Hero;
                if (hh != null)
                {
                    float d = (hh.Feet - c).magnitude;
                    if (d < 20f) hh.AddShake(0.4f * (1f - d / 20f));
                }
                if (!Deaths.Wreck(this, vel)) Burst(Vector3.up);
            }
        }
    }
}
