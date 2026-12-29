using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Маг — высокий Агнец с золотыми ветками у висков. Держит дистанцию ~16 м (11–24), ходит 2.6 м/с.
    /// • Молния (каждые ~3 с): отмечает место, куда ты придёшь, красным кругом — через 0.97 с туда бьёт молния (30, радиус 2.4).
    /// • Стена (если ты ближе 9 м или он получил 60+ за 2.5 с): мраморная стена 4.2 м перед собой на 6 с —
    ///   держит пули, обзор и тебя; 160 ХП, можно разбить.
    /// • Лечение (фаза 1): если союзник рядом (16 м) ранен — 3.2 с лечит всех рядом на половину их здоровья.
    ///   Сбей лечение уроном 60+ — прервётся.
    /// • Без левой руки нет молнии, без правой — кулака, без любой — стены и лечения. Без ноги стоит на колене и дальше не ходит. Без обеих рук истекает кровью.
    /// • Фаза 2 (меньше половины ХП): больше не лечит, кастует быстрее и бьёт голубым кулаком — летит за тобой (30), его можно сбить.
    /// </summary>
    public class MageAI : Enemy
    {
        ImagoRig rig;
        ImagoRigLite lite;
        PoseClip stance, walk, lightning, wallC, heal, fist, tearR, tearL, kfallR, kfallL, kneelR, kneelL, lightningK, wallK, healK2, fistK, knee;
        PoseClip sit, fell;                                // на каком колене стоит, каким падением опустился
        Material bodyMat, laurelMat;
        Mesh fistMesh;
        Transform fistTemplate;

        enum St { Idle, Engage, Cast, Fall, Knee }
        St st = St.Idle;
        PoseClip casting;
        float lightCd = 1.5f, wallCd = 0f, healCd = 4f, fistCd = 2f, seen, castSpeed = 1f, healHurt;
        bool healing, phase2;
        Vector3 strikeAt;
        Transform indexL;
        Vector3 tipL;
        Vector3[] fistTris;
        float healK;
        readonly List<Enemy> healTargets = new List<Enemy>();

        public static MageAI Spawn(Vector3 pos, float yaw, Transform parent)
        {
            var model = ImagoModel.Load("Mage/mage_model");
            if (model == null) return null;
            var root = new GameObject("Mage");
            if (parent != null) root.transform.SetParent(parent, false);
            root.transform.SetPositionAndRotation(pos, Quaternion.Euler(0f, yaw, 0f));
            var m = root.AddComponent<MageAI>();
            m.Build(model);
            return m;
        }

        void Build(ImagoModel model)
        {
            Texture tex = ImagoModel.Tex("Mage/mage_tex", false), flesh = ImagoModel.Tex("Mage/mage_flesh", true);
            bodyMat = ImagoModel.MarbleMat("IMAGO_Mage", tex, flesh, true, 0.42f, 5f / 16f);
            laurelMat = ImagoModel.MarbleMat("IMAGO_MageLaurel", ImagoModel.White, null, true, 0.42f, 0f);
            var mats = new Material[6];
            mats[ImagoModel.MatMarble] = bodyMat; mats[ImagoModel.MatVColor] = laurelMat;
            rig = model.Build(transform, mats, new Vector3(3.2f, 5.6f, 3.2f));
            bones = rig.bones;
            lite = new ImagoRigLite(bones);
            Transform ft;
            if (rig.partObjects.TryGetValue("FistTemplate", out ft))
            {
                fistTemplate = ft;
                var mr = ft.GetComponent<MeshRenderer>();
                if (mr != null) mr.enabled = false;            // кулак-образец не показываем: он — для летящего кулака
                fistMesh = ft.GetComponent<MeshFilter>().sharedMesh;
            }
            pose = gameObject.AddComponent<PosePlayer>();
            pose.Init(bones, rig.hipsRest, Life.Mage);
            lively = pose.life;
            var bank = ClipBank.Load("Mage/mage_clips");
            stance = ClipBank.Get(bank, "stance"); walk = ClipBank.Get(bank, "walk");
            lightning = ClipBank.Get(bank, "lightning"); wallC = ClipBank.Get(bank, "wall");
            heal = ClipBank.Get(bank, "heal"); fist = ClipBank.Get(bank, "fist");
            riseClip = ClipBank.Get(bank, "rise");                  // встаёт из провала, поднимая себя руками
            tearR = ClipBank.Get(bank, "tearR"); tearL = ClipBank.Get(bank, "tearL"); kfallR = ClipBank.Get(bank, "kfallR"); kfallL = ClipBank.Get(bank, "kfallL"); kneelR = ClipBank.Get(bank, "kneelR"); kneelL = ClipBank.Get(bank, "kneelL");
            lightningK = ClipBank.Get(bank, "lightningK"); wallK = ClipBank.Get(bank, "wallK"); healK2 = ClipBank.Get(bank, "healK"); fistK = ClipBank.Get(bank, "fistK");
            knee = ClipBank.Get(bank, "knee");                      // пуля в голову не убила: падает на колено и встаёт
            foreach (PoseClip c in new[] { tearR, tearL, wallK, healK2 }) if (c != null) c.MaskFrom(bones, "Spine", 1f);
            if (lightningK != null) lightningK.MaskFrom(bones, "Spine", 1f, "Clavicle.R");      // свободная рука остаётся на колене
            if (fistK != null) fistK.MaskFrom(bones, "Spine", 1f, "Clavicle.L");
            indexL = lite.Find("Index.L");
            tipL = model.TableV3("TIP_L", new Vector3(0.032f, -0.2318f, 0.0261f));
            Energy.Attach(this, DrawCast);
            pose.Play(stance, 0f, 1f, true);
            pose.SetTime(stance, Random.value * 16f);
            pose.OnEvent += OnClipEvent;
            var jc = gameObject.AddComponent<JointCracks>();
            jc.Init(lite, new[] { bodyMat });
            AddTint(bodyMat); Own(laurelMat);
            shardMat = bodyMat;
            HumanHitboxes(lite, 0.3f, 0.22f, 0.1f, 2f);
            Limbed("mage", lite.Chest);
        }

        void Start()
        {
            title = "Маг";
            maxHp = hp = 400f;                 // 20 револьверных: между Virtue (10) и Mindflayer (30)
            radius = 0.6f; height = 4f;
            navMask = NavGrid.Huge;
            orbs = 6; orbChance = 1f;
        }

        public override Vector3 Eye { get { return lite != null && lite.Head != null ? lite.Head.position + Vector3.up * 0.1f : base.Eye; } }

        protected override void OnAlert() { if (st == St.Idle) st = St.Engage; Snd.At("magehum", transform.position, 0.6f, 1f, 0.5f); }
        protected override void OnStun() { if (st == St.Cast) { if (casting != null && casting.mask != null) pose.Stop(casting, 0.15f); st = St.Engage; casting = null; healing = false; Rest(0.15f); } }

        /// <summary>Покой: стоит или сидит на подогнутой ноге.</summary>
        void Rest(float fade) { pose.Play(low && sit != null ? sit : stance, fade, 1f, false); }
        bool Is(PoseClip c) { return casting != null && (casting == c || casting == Kneeling(c)); }
        PoseClip Kneeling(PoseClip c) { return c == lightning ? lightningK : c == wallC ? wallK : c == heal ? healK2 : fistK; }

        public override void Lost(int id, int seg, Hit h)
        {
            Snd.At("magebreak", Center, 0.8f, 0.8f);
            if (healing) healCd = 6f;
            if (casting != null && casting.mask != null) pose.Stop(casting, 0.1f);
            healing = false; casting = null; hurtT = 0.7f;
            lightCd = Mathf.Max(lightCd, 0.6f); fistCd = Mathf.Min(fistCd, 1.2f);
            if (id > 1)
            {
                if (low) return;
                low = true; height *= 0.55f; sit = Side(kneelR, kneelL, id); fell = Side(kfallR, kfallL, id);
                st = St.Fall;
                pose.StopAll(0.1f);
                pose.Play(fell, 0.08f, 1f, true);
                return;
            }
            if (st == St.Fall) return;
            st = St.Engage;
            Rest(0.15f);
            pose.Play(Side(tearR, tearL, id), 0.05f, 1f, true);
        }

        /// <summary>Пуля винтовки в голову: заклинание сорвано, падает на колено. Без ноги и так на колене — просто не колдует.</summary>
        public override void Knee(float T)
        {
            if (dead || pose == null || Rising || st == St.Fall) return;
            Vector3 c = Center;
            if (healing) healCd = 6f;
            if (casting != null)
            {
                Energy.Play(0.55f, (b, t) => EnergyFx.Burst(b, c, Vector3.up, t, 0.9f, 7f, EnergyPal.Storm));
                if (casting.mask != null) pose.Stop(casting, 0.11f);
            }
            healing = false; casting = null; kneeT = T;
            lightCd = Mathf.Max(lightCd, T + 0.5f); fistCd = Mathf.Max(fistCd, T + 0.5f); wallCd = Mathf.Max(wallCd, T + 0.4f);
            Snd.At("magebreak", c, 0.9f, 0.9f);
            if (low) { st = St.Engage; hurtT = T; Rest(0.15f); return; }
            st = St.Knee;
            pose.Play(knee, 0.06f, 1f, true);
        }
        float kneeT;

        public override bool Busy { get { return st == St.Cast || st == St.Knee; } }

        protected override void OnHurt(Hit h, float dmg, bool weak)
        {
            if (healing) healHurt += dmg;
            if (healing && healHurt >= 60f)
            {
                // лечение сбито
                healing = false;
                if (casting != null && casting.mask != null) pose.Stop(casting, 0.14f);
                Rest(0.15f);
                st = St.Engage; casting = null;
                healCd = 6f;
                Vector3 c = Center;
                Energy.Play(0.55f, (b, t) => EnergyFx.Burst(b, c, Vector3.up, t, 0.9f, 7f, EnergyPal.Life));
                Snd.At("magebreak", c, 0.9f);
            }
            if (!phase2 && hp < maxHp * 0.5f)
            {
                phase2 = true;
                castSpeed = 1.15f;
                Vector3 c2 = Center;
                Energy.Play(0.55f, (b, t) => EnergyFx.Burst(b, c2, Vector3.up, t, 1.4f, 5f, EnergyPal.Ice));
                Snd.At("magerage", c2);
            }
        }

        void OnClipEvent(PoseClip c, string ev)
        {
            if (ev == "thud") { Slump(bones[0].position, 1.2f); return; }
            if (c != casting) return;
            if (Is(lightning) && ev == "hit") Strike();
            else if (Is(wallC) && ev == "hit") RaiseWall();
            else if (Is(heal) && (ev == "heal_on" || ev == "on")) { healing = true; healHurt = 0f; }
            else if (Is(heal) && (ev == "heal_off" || ev == "off")) healing = false;
            else if (Is(fist) && ev == "hit") LaunchFist();
        }

        void Update()
        {
            float dt = Time.deltaTime;
            if (!BaseTick(dt) || dead) return;
            lightCd -= dt; wallCd -= dt; healCd -= dt; fistCd -= dt;
            if (hurtT > 0f) hurtT -= dt;
            Vector3 to = HeroFeet - transform.position; float dy = to.y; to.y = 0f;
            float dist = to.magnitude;
            if (!alerted && HeroAlive)
            {
                seen = SeesHero(50f) ? seen + dt : 0f;
                if (seen > 0.3f || dist < 10f) Alert();
            }
            if (healing) DoHeal(dt);
            switch (st)
            {
                case St.Idle:
                    Rest(0.3f);
                    break;
                case St.Engage:
                    if (hurtT > 0f) TurnTo(to, 50f, dt); else Engage(dt, to, dist);
                    if (dead) return;
                    break;
                case St.Fall:
                    if (Ended(fell)) { st = St.Engage; Rest(0.2f); }
                    break;
                case St.Knee:
                    kneeT -= dt;
                    if (kneeT <= 0f || Ended(knee)) { st = St.Engage; Rest(0.3f); }
                    break;
                case St.Cast:
                {
                    float tc = pose.TimeOf(casting);
                    float aimUntil = Is(lightning) ? 0.6f : (Is(fist) ? 0.8f : 0.5f);
                    if (tc < aimUntil) TurnTo(to, low ? 90f : 160f, dt);
                    if (Ended(casting))
                    {
                        st = St.Engage; casting = null; healing = false;
                        Rest(0.25f);
                    }
                    break;
                }
            }
            SnapGround(dt, 10f);
        }

        void Engage(float dt, Vector3 to, float dist)
        {
            bool l = Has(0), r = Has(1), both = l && r;
            if ((!l && !r) || bleeds) { BleedOut(dt, low ? 0.12f : 0.07f); if (dead) return; }
            if (!HeroAlive) { Rest(0.3f); return; }
            bool see = Clear(Eye, HeroChest);
            // стена — если герой вплотную или нас сильно бьют
            if (both && wallCd <= 0f && (dist < 9f || recentDmg >= 60f) && Mathf.Abs(YawTo(HeroFeet)) < 80f)
            {
                Cast(wallC); wallCd = 10f; return;
            }
            // лечение союзников (первая фаза)
            if (both && !phase2 && healCd <= 0f && AnyWounded())
            {
                Cast(heal); healCd = 9f; return;
            }
            if (see && dist < 45f)
            {
                if (r && (phase2 || !l) && fistCd <= 0f && dist < 40f && Mathf.Abs(YawTo(HeroFeet)) < 40f && RangedTurn()) { Cast(fist); fistCd = 3.5f; return; }
                if (l && lightCd <= 0f && Mathf.Abs(YawTo(HeroFeet)) < 60f && RangedTurn()) { Cast(lightning); lightCd = phase2 ? Random.Range(2.4f, 2.9f) : Random.Range(3.0f, 3.5f); return; }
            }
            // держим дистанцию: близко — отходим, далеко или не видим — подходим
            if (low) { Rest(0.3f); TurnTo(to, 60f, dt); return; }      // на колене не ходит
            Vector3 goal = Vector3.zero; bool move = false;
            if (dist < (both ? 11f : 14f))
            {
                Vector3 away = dist > 0.1f ? -to / dist : -transform.forward;
                Vector3 p;
                goal = transform.position + away * 8f;
                if (!NavGrid.WalkAt(goal, navMask) && NavGrid.RandomAround(transform.position, 5f, 9f, navMask, out p)) goal = p;
                move = true;
            }
            else if (dist > 24f || !see) { goal = HeroFeet; move = true; }
            if (move)
            {
                float pl;
                Vector3 dir = NavGrid.Steer(transform.position, goal, navMask, out pl);
                pose.Play(walk, 0.25f, 2.2f, false);
                TurnTo(dir, 200f, dt);
                float align = Mathf.Clamp01(Vector3.Dot(transform.forward, dir) * 0.7f + 0.4f);
                float go = Mathf.Max(0f, pose.RootDelta.z) * transform.lossyScale.y * align;
                MoveGround(transform.forward * go);
                stepS += go;
                if (stepS > 1.3f) { stepS = 0f; Snd.At("stomp", transform.position, 0.4f, Random.Range(1.05f, 1.2f), 0.06f); }
            }
            else
            {
                Rest(0.3f);
                TurnTo(to, 140f, dt);
            }
        }

        float stepS;
        bool AnyWounded()
        {
            for (int i = 0; i < All.Count; i++)
            {
                Enemy e = All[i];
                if (e == this || e.dead || e.boss) continue;
                if (e.hp < e.maxHp * 0.7f && (e.transform.position - transform.position).magnitude < 16f) return true;
            }
            return false;
        }

        void Cast(PoseClip c)
        {
            if (low) Rest(0.2f);
            st = St.Cast; casting = low ? Kneeling(c) : c;
            pose.Play(casting, 0.2f, castSpeed, true);
            if (c == lightning)
            {
                // где окажется герой к удару (0.97 с)
                float tHit = lightning.EventTime("hit", 0.97f) / castSpeed;
                Vector3 v = HeroVel; v.y = 0f;
                strikeAt = HeroFeet + v * tHit * 0.85f;
                strikeAt.y = GroundY(strikeAt + Vector3.up * 2f, HeroFeet.y, 1.6f, 8f);
                // красный рунный круг там, куда ударит: сжимается к моменту удара
                Vector3 mark = strikeAt;
                Energy.Play(tHit + 0.03f, (b, t) => { if (this != null && Is(lightning)) EnergyFx.Target(b, mark, Mathf.Clamp01(t / tHit), t, 2.4f, EnergyPal.Blood); });
                Snd.At("charge2", Eye, 0.7f, 1f / castSpeed);
            }
            else if (c == heal)
            {
                Vector3 p = transform.position + Vector3.up * 0.06f;
                Energy.Play(1.2f, (b, t) => b.Decal(p, 0.6f + 16f / 0.86f * (t / 1.2f), EnergyBatch.Ring, t / 1.2f, 0.4f, 0.8f, EnergyPal.Life.a, EnergyPal.Life.b, 0.9f, Vector3.up));
                Snd.At("heal", transform.position, 0.8f);
            }
        }

        void Strike()
        {
            // бьёт с пальца; если между ним и кругом стена — молния падает сверху
            Vector3 at = strikeAt, sky = strikeAt + Vector3.up * 30f + Random.insideUnitSphere * 2f;
            bool direct = indexL != null && Clear(Tip, strikeAt + Vector3.up * 0.6f);
            float sd = Random.value * 90f;
            Vector3 from = direct ? Tip : sky;
            RaycastHit roof;
            if (!direct && Physics.Raycast(sky, (at - sky).normalized, out roof, (at - sky).magnitude - 0.3f, Layers.WorldMask, QueryTriggerInteraction.Ignore)) at = strikeAt = roof.point;      // над героем крыша — молния с неба бьёт в крышу
            Energy.Play(1.4f, (b, t) =>
            {
                if (direct && t < 0.55f && this != null && !dead) from = Tip;       // держится за палец, пока рука движется
                EnergyFx.Lightning(b, from, at, t, sd, EnergyPal.Storm, 1.25f, 1.7f);
            });
            Snd.At("thunder", strikeAt, 1f, Random.Range(0.92f, 1.06f));
            Gore.Mark(strikeAt + Vector3.up * 0.02f, Vector3.up, 2.2f, Gore.Spot.Soot);
            var hh = Hero;
            if (hh != null && !hh.Dead)
            {
                Vector3 d = hh.Feet - strikeAt; float ddy = d.y; d.y = 0f;
                if (d.magnitude < 2.4f && ddy > -0.5f && ddy < 3f) hh.Damage(30f, strikeAt, 6f);
                float dd = (hh.Feet - strikeAt).magnitude;
                if (dd < 20f) hh.AddShake(0.35f * (1f - dd / 20f));
            }
        }

        void RaiseWall()
        {
            Vector3 dir = HeroFeet - transform.position; dir.y = 0f;
            if (dir.sqrMagnitude < 0.01f) dir = transform.forward;
            dir.Normalize();
            Vector3 p = transform.position + dir * 4.2f;
            p.y = GroundY(p, transform.position.y);
            MageWall.Spawn(p, dir);
        }

        void DoHeal(float dt)
        {
            healTargets.Clear();
            for (int i = 0; i < All.Count; i++)
            {
                Enemy e = All[i];
                if (e == this || e.dead || e.boss) continue;
                if ((e.transform.position - transform.position).magnitude > 16f) continue;
                healTargets.Add(e);
                if (e.hp < e.maxHp) e.hp = Mathf.Min(e.maxHp, e.hp + e.maxHp * 0.5f * dt / 2.05f);
            }
        }

        Vector3 Tip { get { return indexL != null ? indexL.TransformPoint(tipL) : Eye; } }

        /// <summary>Энергия на самом маге: заряд молнии на пальце, рунный круг и лучи лечения.</summary>
        void DrawCast(EnergyBatch b, float time)
        {
            if (dead) return;
            if (Is(lightning) && st == St.Cast)
            {
                float tc = pose.TimeOf(casting), hit = lightning.EventTime("hit", 0.97f);
                if (tc >= 0f && tc < hit) EnergyFx.Charge(b, Tip, Mathf.Clamp01((tc - hit + 0.6f) / 0.6f), time, 5f, EnergyPal.Storm);
            }
            healK = Mathf.MoveTowards(healK, healing ? 1f : 0f, Time.deltaTime * 3.5f);
            if (healK <= 0.01f) return;
            EnergyFx.Heal(b, transform.position, time, healK, 2.3f, 2.6f, EnergyPal.Life);
            if (!healing || lite.HandR == null || lite.HandL == null) return;
            for (int i = 0; i < healTargets.Count; i++)
            {
                Enemy e = healTargets[i];
                if (e == null || e.dead) continue;
                Vector3 c = e.Center;
                Vector3 from = (lite.HandR.position - c).sqrMagnitude < (lite.HandL.position - c).sqrMagnitude ? lite.HandR.position : lite.HandL.position;
                EnergyFx.HealLink(b, from, c, time, healK, i * 1.7f, EnergyPal.Life);
            }
        }

        void LaunchFist()
        {
            if (fistMesh == null || lite.HandR == null) return;
            Transform hand = lite.HandR;
            Vector3 c = hand.TransformPoint(fistMesh.bounds.center);
            var go = new GameObject("Mage Fist");
            go.transform.SetParent(Fx.Root, false);
            go.transform.position = c;
            var vis = new GameObject("vis");
            vis.transform.SetParent(go.transform, false);
            vis.transform.rotation = hand.rotation;
            vis.transform.localScale = hand.lossyScale;
            vis.transform.position = c - hand.rotation * Vector3.Scale(fistMesh.bounds.center, hand.lossyScale);
            var pr = go.AddComponent<Projectile>();
            Vector3 aim = Projectile.Lead(c, HeroChest, HeroVel, 18f, 0.6f);
            pr.velocity = aim; pr.homing = 60f; pr.homingTime = 1.5f; pr.damage = 30f; pr.knock = 8f; pr.life = 5f; pr.radius = 0.45f;
            pr.faceVelocity = false; pr.grow = 2.6f; pr.growTime = 0.12f;
            pr.impactColor = new Color(0.16f, 0.52f, 1f, 1f);
            pr.MakeShootable(20f, 0.35f);
            if (fistTris == null)
            {
                Vector3[] mv = fistMesh.vertices;
                int[] mt = fistMesh.triangles;
                fistTris = new Vector3[mt.Length];
                for (int i = 0; i < mt.Length; i++) fistTris[i] = mv[mt[i]];
            }
            Vector3[] tris = fistTris;
            Transform vt = vis.transform;
            float r0 = fistMesh.bounds.extents.magnitude * hand.lossyScale.x * 0.8f;
            var hist = new List<Vector3>();
            Energy.Attach(pr, (b, t) =>
            {
                Vector3 p = pr.transform.position;
                hist.Insert(0, p);
                if (hist.Count > 12) hist.RemoveAt(12);
                EnergyFx.Fist(b, tris, q => vt.TransformPoint(q), p, pr.velocity.normalized, t, r0 * go.transform.localScale.x, hist, EnergyPal.Ice);
            });
            Vector3 dir = aim.normalized;
            Energy.Play(0.55f, (b, t) => EnergyFx.Burst(b, c, dir, t, 0.28f, 3f, EnergyPal.Ice));
            Snd.At("magefist", c);
        }

        public override PoseClip KneeClip { get { return knee; } }

        protected override void Die(Hit h)
        {
            healing = false;
            if (Deaths.Start(this, h)) { Snd.At("magedie", Center, 0.95f); if (Hero != null) Hero.AddShake(0.15f); return; }
            Shatter.Body(bones, Center, 1.5f, 34, h.dir * 3.2f, 1.9f, headKill, Break(h, new Limbs.Fate { n = 7, push = h.dir * 2.8f, waist = 0.9f, neck = 0.65f, part = 0.6f, pow = 1f }));
            Snd.At("magedie", Center);
            Snd.At("gibbig", Center);
            Destroy(gameObject);
        }
    }

    /// <summary>
    /// Стена мага: полированная плита белого мрамора со сколами, поднимается из пола за 0.45 с, стоит 6 с, уходит за 0.7 с.
    /// Держит пули и обзор (коллайдер мира), героя (временная коробка HeroMotor), врагов (MoveGround); 160 ХП.
    /// </summary>
    public class MageWall : MonoBehaviour, IDamageable
    {
        public const float W = 4.4f, H = 3.0f, D = 0.6f, Rise = 0.45f, Hold = 6f, Sink = 0.7f;
        public static readonly List<MageWall> Active = new List<MageWall>();
        static Mesh mesh;
        static Material mat;
        static readonly int FloorId = Shader.PropertyToID("_Floor");

        float t, hp = 160f, up;
        Vector3 basePos;
        BoxCollider col;
        bool broken;

        public static MageWall Spawn(Vector3 groundPos, Vector3 facing)
        {
            var go = new GameObject("Mage Wall");
            go.transform.SetParent(Fx.Root, false);
            go.transform.SetPositionAndRotation(groundPos + Vector3.down * H, Quaternion.LookRotation(facing, Vector3.up));
            go.layer = 0;                                  // мир: держит пули и обзор
            go.AddComponent<MeshFilter>().sharedMesh = WallMesh();
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = WallMat();
            mr.shadowCastingMode = ShadowCastingMode.On;
            Casters.Add(mr);
            var pb = new MaterialPropertyBlock(); pb.SetFloat(FloorId, groundPos.y); mr.SetPropertyBlock(pb);
            var w = go.AddComponent<MageWall>();
            w.basePos = groundPos;
            w.col = go.AddComponent<BoxCollider>();
            w.col.center = new Vector3(0f, H * 0.5f, 0f);
            w.col.size = new Vector3(W, H, D);
            var hb = go.AddComponent<Hitbox>();
            hb.owner = w;
            Active.Add(w);
            Energy.Play(1.6f, (b, t) => EnergyFx.Slam(b, groundPos, t, 2.6f, 0.5f, 5f, EnergyPal.Storm, 0.8f));
            Snd.At("wallrise", groundPos);
            return w;
        }

        /// <summary>Прогрев (Warm.cs): плита и мрамор готовы до первой стены.</summary>
        public static void Warm(Transform parent)
        {
            var go = new GameObject("wall");
            go.transform.SetParent(parent, false);
            go.AddComponent<MeshFilter>().sharedMesh = WallMesh();
            go.AddComponent<MeshRenderer>().sharedMaterial = WallMat();
        }

        static Texture2D stone;
        /// <summary>Мрамор стены (Mage/marble — из картинки автора). Его же берут осколки (Gore.cs).</summary>
        public static Texture2D Stone()
        {
            if (stone != null) return stone;
            var ta = Resources.Load<TextAsset>("Mage/marble");
            if (ta == null) { Debug.LogError("IMAGO: нет Mage/marble"); return ImagoModel.White; }
            stone = new Texture2D(2, 2, TextureFormat.RGB24, true, false) { name = "IMAGO_Marble" };
            stone.LoadImage(ta.bytes, true);
            stone.wrapMode = TextureWrapMode.Repeat; stone.filterMode = FilterMode.Trilinear; stone.anisoLevel = 8;
            return stone;
        }

        static Material WallMat()
        {
            if (mat == null)
            {
                Shader sh = Shader.Find("IMAGO/Marble");
                if (sh == null) { Debug.LogError("IMAGO: не найден шейдер IMAGO/Marble"); sh = ImagoModel.MarbleShader(); }
                mat = new Material(sh) { name = "IMAGO_MageWall" };
                mat.SetTexture("_MainTex", Stone());
            }
            return mat;
        }

        /// <summary>Полированная плита со сколами: Mage/wall_mesh («MWAL», точек, индексов; x y z u v скол тень). Низ стены — в нуле, у каждой грани своя нормаль.</summary>
        static Mesh WallMesh()
        {
            if (mesh != null) return mesh;
            var ta = Resources.Load<TextAsset>("Mage/wall_mesh");
            if (ta == null) { Debug.LogError("IMAGO: нет Mage/wall_mesh"); return null; }
            byte[] src = ta.bytes;
            int n = System.BitConverter.ToInt32(src, 4), m = System.BitConverter.ToInt32(src, 8);
            var f = new float[n * 7]; var ix = new int[m];
            for (int i = 0; i < f.Length; i++) f[i] = System.BitConverter.ToSingle(src, 12 + i * 4);
            for (int i = 0; i < m; i++) ix[i] = System.BitConverter.ToUInt16(src, 12 + n * 28 + i * 2);
            var V = new Vector3[m]; var N = new Vector3[m]; var U = new List<Vector4>(m); var T = new int[m];
            for (int i = 0; i < m; i++)
            {
                int k = ix[i % 3 == 1 ? i + 1 : i % 3 == 2 ? i - 1 : i] * 7;      // ось z в приложении смотрит в другую сторону — обход граней обратный
                V[i] = new Vector3(f[k], f[k + 1] + H * 0.5f, -f[k + 2]); U.Add(new Vector4(f[k + 3], f[k + 4], f[k + 5], f[k + 6])); T[i] = i;
            }
            for (int i = 0; i < m; i += 3) N[i] = N[i + 1] = N[i + 2] = Vector3.Cross(V[i + 1] - V[i], V[i + 2] - V[i]).normalized;
            mesh = new Mesh { name = "IMAGO_MageWall", vertices = V, normals = N, triangles = T };
            mesh.SetUVs(0, U);
            mesh.RecalculateBounds();
            return mesh;
        }

        public void TakeHit(Hit h, float mult, bool weak)
        {
            if (broken) return;
            hp -= h.amount;
            Fx.Sparks(h.point, -h.dir, new Color(0.95f, 0.92f, 0.88f, 1f), 3, 4f);
            Snd.At("rocktick", h.point, 0.5f, Random.Range(0.85f, 1.15f));
            if (hp <= 0f) Break();
        }

        void Break()
        {
            broken = true;
            col.enabled = false;                           // путь осколков считается сразу: стена им уже не мешает
            Vector3 c = transform.position + Vector3.up * H * 0.5f * up;
            for (int i = 0; i < 24; i++)
            {
                Vector3 p = transform.TransformPoint(new Vector3(Random.Range(-W * 0.45f, W * 0.45f), Random.Range(0.2f, H * up), 0f));
                Gore.Throw(p, transform.forward * Random.Range(-2f, 2f) + Random.insideUnitSphere * 3f + Vector3.up * 2f, Random.Range(0.2f, 0.55f), Gore.Bit.Slab);
            }
            Fx.Puff(c, 1f, 4f, new Color(0.6f, 0.56f, 0.52f, 0.7f), 1f, Vector3.up * 0.5f);
            Snd.At("shatter", c, 1f, 0.85f);
            Destroy(gameObject);
        }

        /// <summary>Мешает ли стена встать в точку p (по земле, с радиусом r).</summary>
        public static bool Blocks(Vector3 p, float r)
        {
            for (int i = 0; i < Active.Count; i++)
            {
                MageWall w = Active[i];
                if (w == null || w.up < 0.4f) continue;
                Vector3 l = w.transform.InverseTransformPoint(p);
                if (Mathf.Abs(l.x) < W * 0.5f + r && Mathf.Abs(l.z) < D * 0.5f + r) return true;
            }
            return false;
        }

        void Update()
        {
            t += Time.deltaTime;
            if (t < Rise) up = Smooth(t / Rise);
            else if (t < Rise + Hold) up = 1f;
            else up = 1f - Smooth((t - Rise - Hold) / Sink);
            float shake = t < Rise + 0.15f ? Mathf.Sin(t * 60f) * 0.02f : 0f;
            transform.position = basePos + Vector3.down * (H * (1f - up) + 0.02f) + transform.right * shake;
            col.enabled = up > 0.3f;
            if (t >= Rise + Hold + Sink) { Destroy(gameObject); return; }
            RebuildBoxes();
        }

        static float Smooth(float x) { x = Mathf.Clamp01(x); return x * x * (3f - 2f * x); }

        /// <summary>Коробки, в которые упирается герой: стены магов и бочки.</summary>
        public static void RebuildBoxes()
        {
            HeroMotor.Dynamic.Clear();
            City.AddBoxes(HeroMotor.Dynamic);
            HangCars.AddBoxes(HeroMotor.Dynamic);
            for (int i = 0; i < Active.Count; i++)
            {
                MageWall w = Active[i];
                if (w == null || w.broken || w.up < 0.3f) continue;
                Transform tr = w.transform;
                ArenaBox b;
                b.c = tr.position + Vector3.up * H * 0.5f;
                b.ax = tr.right; b.ay = tr.up; b.az = tr.forward;
                b.half = new Vector3(W, H, D) * 0.5f;
                b.flags = ArenaData.NoWallRun;
                HeroMotor.Dynamic.Add(b);
            }
        }

        void OnDestroy()
        {
            Active.Remove(this);
            RebuildBoxes();
        }
    }
}
