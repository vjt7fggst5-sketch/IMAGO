using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Общая основа врага: здоровье, вспышка и отдача от попаданий, оповещение соседей, взгляд на героя,
    /// шаг по земле с поиском дороги, раскол на мрамор при смерти и лечение героя кровью (как в ULTRAKILL).
    /// </summary>
    public abstract class Enemy : MonoBehaviour, IDamageable
    {
        public static readonly List<Enemy> All = new List<Enemy>();
        public static bool Paused;

        [Header("Общее")]
        public string title = "Враг";
        public float maxHp = 100f;
        public float hp = 100f;
        public bool dead;
        /// <summary>Убит в голову: вылетят мозг и глаза.</summary>
        protected bool headKill;
        public bool invulnerable;
        public bool boss;
        public bool flying;
        [Tooltip("Радиус тела для расталкивания (м, в мире).")] public float radius = 0.4f;
        [Tooltip("Рост (м, в мире).")] public float height = 2f;
        public int navMask = NavGrid.Small;
        [Tooltip("Сколько лечилок падает и с какой вероятностью (0..1).")] public int orbs = 1;
        public float orbChance = 0.5f;
        [Tooltip("Насколько он кровавый.")] public float blood = 1f;
        /// <summary>Сколько секунд подряд он далеко и не видит героя (для WaveDirector).</summary>
        [System.NonSerialized] public float lost;
        [System.NonSerialized] public Vector3 stayAt = new Vector3(0f, -999f, 0f);   // где топчется и сколько секунд, не видя героя
        [System.NonSerialized] public int stays;
        public bool alerted;

        // для расталкивания и раскола
        public Transform[] bones;
        public Material shardMat;
        /// <summary>Живое тело поверх клипов: пружины, взгляд, отдача от пуль.</summary>
        public Life lively;
        protected PosePlayer pose;
        protected PoseClip riseClip;                      // вылезает из провала
        public float lastHurt = -99f;

        protected readonly List<Material> tintMats = new List<Material>();
        readonly List<Material> ownMats = new List<Material>();
        protected float flash, recentDmg, alertIn = -1f, life, stunT, rageK;
        protected Vector3 lastSafePos;
        static readonly int ColorId = Shader.PropertyToID("_Color"), HurtId = Shader.PropertyToID("_Hurt"), FxId = Shader.PropertyToID("_Fx"), BornId = Shader.PropertyToID("_Born");
        float bornT = -1f, skyT, sky = 1f, skyGo = 1f;      // сколько прошло с выхода из провала; сколько неба видно над головой
        Transform headOn; Vector3 headAt;

        public static HeroHealth Hero { get { return HeroHealth.Instance; } }
        public static HeroMotor Motor { get { return HeroHealth.Instance != null ? HeroHealth.Instance.Motor : null; } }
        public static bool HeroAlive { get { return HeroHealth.Instance != null && !HeroHealth.Instance.Dead; } }
        public static Vector3 HeroFeet { get { return HeroHealth.Instance != null ? HeroHealth.Instance.Feet : Vector3.zero; } }
        public static Vector3 HeroChest { get { return HeroHealth.Instance != null ? HeroHealth.Instance.Chest : Vector3.zero; } }
        public static Vector3 HeroVel { get { return Motor != null ? Motor.Velocity : Vector3.zero; } }

        /// <summary>Центр тела в мире — для взгляда и прицела.</summary>
        public virtual Vector3 Center { get { return low && mid != null ? mid.position : transform.position + Vector3.up * height * 0.55f; } }
        /// <summary>Голова — слабое место: туда летит «Веер».</summary>
        public Vector3 HeadPoint { get { return headOn != null ? headOn.TransformPoint(headAt) : Eye; } }
        /// <summary>Глаза (откуда смотрит).</summary>
        public virtual Vector3 Eye { get { return low && mid != null ? mid.position + Vector3.up * (0.35f * transform.lossyScale.y) : transform.position + Vector3.up * height * 0.9f; } }

        protected virtual void Awake()
        {
            All.Add(this);
            lastSafePos = transform.position;
        }

        protected virtual void OnDestroy()
        {
            All.Remove(this);
            if (limb != null && limb.look != null) limb.look.Free();
            foreach (Material m in ownMats) if (m != null) Destroy(m, 12f);      // своя копия у каждого врага, Unity сама её не уберёт; не сразу — ею ещё нарисованы брошенные куски
            ownMats.Clear();
        }

        // ---------------------------------------------------------------- урон

        /// <summary>Голова важна для любого оружия, а не только для точного (Пастырь: иначе скорлупу не расколоть).</summary>
        protected virtual bool HeadForAll { get { return false; } }

        public void TakeHit(Hit h, float mult, bool weak)
        {
            if (dead) return;
            if (!h.precise) { mult = 1f; if (!HeadForAll) weak = false; }
            Alert();
            if (invulnerable)
            {
                Fx.Sparks(h.point, -h.dir, new Color(0.9f, 0.9f, 1f, 1f), 4, 6f);
                Snd.At("tick", h.point, 0.5f, 0.6f);
                return;
            }
            float dmg = ModifyDamage(h, h.amount * mult, weak);
            if (dmg <= 0f) return;
            hp -= dmg;
            recentDmg += dmg;
            lastHurt = Time.time;
            bool spare = hp <= 0f && limb != null && Spare(h);
            if (spare) hp = 1f;
            bool saw = h.kind == HitKind.Saw;
            flash = Mathf.Min(1f, flash + (saw ? 0.18f : 0.6f));
            if (!saw) HeroGuns.Marker(weak, hp <= 0f);
            Bleed(h, dmg, weak);
            var hh = Hero;
            if (hh != null && (hh.Chest - h.point).magnitude < 4.5f) hh.Heal(dmg * (h.heal > 0f ? h.heal : h.precise ? 0.25f : 0.12f));      // кровь вблизи лечит: держись ближе — живёшь дольше
            if (lively != null) lively.Hit(h.point, h.dir, Mathf.Clamp(dmg * (h.kind == HitKind.Heavy ? 0.6f : 0.35f), 2f, 22f) * (saw ? 0.35f : 1f));
            OnHurt(h, dmg, weak);
            if (limb != null && !spare && hp > 0f) Limbs.Damage(limb, h, dmg);
            if (hp <= 0f && !dead)
            {
                hp = 0f;
                dead = true;
                headKill = weak;
                Drop();
                Battle.Kill(this);
                Die(h);
            }
        }

        // лечилки
        void Drop() { if (Random.value < orbChance) HeroOrbs.Burst(Center, orbs); }

        // кровь: брызги назад к стрелку, струя навылет, пятно на стене за врагом
        void Bleed(Hit h, float dmg, bool weak)
        {
            Vector3 back = -h.dir;
            if (h.kind == HitKind.Saw) { if (Random.value < 0.7f) Gore.Spray(h.point, back + Vector3.up * 0.8f, 2f + 2f * Random.value, 4f, 0.8f, 0.032f); return; }
            float k = Mathf.Clamp(dmg / 20f, 0.12f, 4f) * blood;
            bool small = dmg < 8f;
            if (!small || Random.value < 0.45f)
            {
                Gore.Spray(h.point, back, small ? 2f : 4f + 6f * k, 3.4f, 0.7f, 0.036f);
                Gore.Spray(h.point, h.dir, small ? 3f : 5f + 9f * k, 7.5f, 0.35f, 0.044f, 1.15f);
            }
            if (!small || Random.value < 0.3f) Gore.Behind(h.point, h.dir, small ? 0.35f : 0.5f + 0.28f * Mathf.Min(3f, k));
            if (!small || Random.value < 0.35f) Gore.Puff(h.point, 0.14f, 0.55f + 0.28f * k, new Color(0.42f, 0.015f, 0.012f, 0.75f), 0.34f, back + Vector3.up * 0.4f);
            if (weak) Gore.Spray(h.point, Vector3.up, 8f + 8f * k, 6f, 0.6f, 0.04f);
            Snd.At(weak ? "headshot" : "flesh", h.point, small ? 0.35f : 0.8f, Random.Range(0.9f, 1.15f), 0.035f);
        }

        // ---------------------------------------------------------------- оглушение и сдвиг (оружие героя)

        /// <summary>Оглушить на T секунд: удар или заклинание срываются.</summary>
        public void Stun(float T) { if (dead) return; stunT = Mathf.Max(stunT, T); OnStun(); }
        protected virtual void OnStun() { }
        /// <summary>Пуля винтовки в голову, но не насмерть: удар срывается, крупный падает на колено. T — сколько не дерётся.</summary>
        public virtual void Knee(float T) { }
        /// <summary>Сдвинуть (Мельница, Колодец): летающих — куда угодно, остальных — по земле.</summary>
        public void Drag(Vector3 d) { if (dead) return; if (flying) transform.position += d; else MoveGround(d); }

        protected virtual float ModifyDamage(Hit h, float dmg, bool weak) { return dmg; }
        protected virtual void OnHurt(Hit h, float dmg, bool weak) { }

        /// <summary>По умолчанию: раскалывается на мрамор, красная дымка, объект удаляется.</summary>
        protected virtual void Die(Hit h)
        {
            Shatter.Body(bones, Center, 1f, 16, h.dir * 4f, 1f, headKill, Break(h, new Limbs.Fate { n = 4, push = h.dir * 4f, waist = 0.85f, neck = 0.5f, part = 0.55f, pow = 1f }));
            Destroy(gameObject);
        }

        // ---------------------------------------------------------------- смерть под оружие, которым убит (Deaths.cs)

        /// <summary>Как он сейчас умирает; null — ещё жив или уже всё.</summary>
        [System.NonSerialized] public Deaths.Scene dying;
        /// <summary>Раскалён изнутри: 0…1.</summary>
        [System.NonSerialized] public float hot;
        public bool HeadKill { get { return headKill; } }
        public PosePlayer Pose { get { return pose; } }
        /// <summary>Падает на колено — есть у крупных.</summary>
        public virtual PoseClip KneeClip { get { return null; } }
        /// <summary>Ноги бегут дальше сами.</summary>
        public virtual void RunOn() { }
        public void Walk(Vector3 d) { MoveGround(d); }
        /// <summary>Затрясло: T секунд, без оглушения.</summary>
        public void Shiver(float T) { stunT = Mathf.Max(stunT, T); }
        /// <summary>Осесть на то, что осталось от ног.</summary>
        public void Sink(float dt) { if (limb != null && pose != null) pose.lift += (-limb.Lowest(this is MageAI) / Mathf.Max(0.01f, transform.lossyScale.y) - pose.lift) * Mathf.Min(1f, dt * 16f); }
        /// <summary>В какую часть пришёл удар.</summary>
        public bool HitLimb(Hit h, out int id, out int seg, out float at) { return Where(h, out id, out seg, out at); }

        // ---------------------------------------------------------------- без руки, без ноги, без крыла (Limbs.cs)

        /// <summary>Части тела: null — этого врага на куски не разобрать (Пастырь).</summary>
        public LimbState limb;
        /// <summary>Лежит, ползёт или стоит на колене.</summary>
        public bool low;
        /// <summary>Застрял там, откуда не выбраться, — истекает кровью.</summary>
        [System.NonSerialized] public bool bleeds;
        protected Transform mid;                           // грудь: у лежачего центр тела — она
        protected float hurtT;                             // вздрогнул от потери
        float dripT, smearS;

        public float Flash { get { return flash; } }
        public float Sky { get { return sky; } }
        /// <summary>С какой скоростью он на самом деле движется.</summary>
        public Vector3 Going { get { return lively != null ? lively.Going : Vector3.zero; } }

        /// <summary>Разметить части тела. Звать, когда собраны кости и тела для попаданий.</summary>
        protected void Limbed(string kind, Transform chest)
        {
            limb = Limbs.Attach(this, kind, bones, transform.lossyScale.y);
            mid = chest;
            if (pose != null) pose.OnPosed += Settle;
        }

        /// <summary>Цела ли часть: 0 левая рука, 1 правая, 2 левая нога, 3 правая, 4 левое крыло, 5 правое.</summary>
        public bool Has(int id) { return limb == null || limb.Has(id); }

        /// <summary>Материалы сменились на «со срезами»: всё, что красит врага каждый кадр, должно красить новые.</summary>
        public void Reclothe(List<Material> was, List<Material> now)
        {
            for (int i = 0; i < was.Count; i++)
            {
                int k = tintMats.IndexOf(was[i]);
                if (k >= 0) tintMats[k] = now[i];
                Own(now[i]);
            }
            var jc = GetComponent<JointCracks>();
            if (jc != null && jc.mats != null) for (int i = 0; i < jc.mats.Length; i++) { int k = was.IndexOf(jc.mats[i]); if (k >= 0) jc.mats[i] = now[k]; }
        }

        /// <summary>Оторвало часть id (звено seg).</summary>
        public virtual void Lost(int id, int seg, Hit h) { }

        /// <summary>Смертельное попадание, после которого он ещё немного живёт (Послушник без ноги ползёт).</summary>
        protected virtual bool Spare(Hit h) { return false; }

        /// <summary>Куда пришёл удар: в какую руку или ногу — там и оторвёт при смерти.</summary>
        protected bool Where(Hit h, out int id, out int seg, out float at)
        {
            Hitbox v = h.box;
            Vector3 p = h.point;
            if (h.limbs != null)
            {
                v = null;
                float m = -1f;
                for (int i = 0; i < h.limbs.Count; i++) if (h.limbs[i].d > m && h.limbs[i].box != null) { m = h.limbs[i].d; v = h.limbs[i].box; p = h.limbs[i].p; }
            }
            id = -1; seg = 0; at = 0f;
            if (v == null || v.limb < 0 || limb == null) return false;
            id = v.limb; seg = v.seg; at = v.Along(p);
            return true;
        }

        /// <summary>Разлететься на настоящие части модели. Возвращает, сколько их вышло.</summary>
        protected int Break(Hit h, Limbs.Fate f)
        {
            if (limb == null) return 0;
            int id, seg; float at;
            Where(h, out id, out seg, out at);
            return Limbs.Shatter(limb, f, headKill, id, seg, at);
        }

        /// <summary>Лежит, ползёт или стоит на колене: опустить тело так, чтобы оно касалось пола самой низкой уцелевшей точкой.</summary>
        void Settle(float dt)
        {
            if (!low || limb == null || !Settles) return;
            float y = -limb.Lowest(this is MageAI) / Mathf.Max(0.01f, transform.lossyScale.y);
            pose.lift += (y - pose.lift) * Mathf.Min(1f, dt * 16f);
        }
        protected virtual bool Settles { get { return true; } }

        /// <summary>Драться больше нечем — истекает кровью; затих — остаётся лежать целиком.</summary>
        protected void BleedOut(float dt, float k = 0.09f)
        {
            if (dead) return;
            hp -= maxHp * k * dt;
            if ((dripT -= dt) <= 0f)
            {
                dripT = 0.22f;
                Vector3 c = Center;
                float g = GroundY(c, -999f, 0.3f, 3f);
                if (g > -900f) Gore.Mark(new Vector3(c.x + Random.Range(-0.2f, 0.2f), g, c.z + Random.Range(-0.2f, 0.2f)), Vector3.up, Random.Range(0.10f, 0.24f) * transform.lossyScale.y);
            }
            if (hp <= 0f) Expire();
        }

        protected void Expire()
        {
            if (dead) return;
            hp = 0f; dead = true;
            Drop();
            Battle.Kill(this);
            Snd.At("bodyfall", Center, 0.7f, 0.9f);
            Limbs.Lay(limb);
            Destroy(gameObject);
        }

        /// <summary>Кровавый след за ползущим.</summary>
        protected void Smear(float s)
        {
            float k = transform.lossyScale.y;
            if ((smearS += s) < 0.34f * k || bones == null) return;
            smearS = 0f;
            Vector3 c = bones[0].position;
            float g = GroundY(c, -999f, 0.4f, 3f);
            if (g > -900f) Gore.Mark(new Vector3(c.x + Random.Range(-0.12f, 0.12f), g, c.z + Random.Range(-0.12f, 0.12f)), Vector3.up, Random.Range(0.20f, 0.34f) * k, Gore.Spot.Blood, 0f, 2.2f, Gore.Along(Vector3.up, transform.forward));
        }

        /// <summary>Тяжёлое тело рухнуло: пыль, крошка, дрожь.</summary>
        protected static void Slump(Vector3 c, float k)
        {
            float g = GroundY(c, -999f, 0.5f, 4f);
            if (g < -900f) return;
            Vector3 q = new Vector3(c.x, g, c.z);
            for (int i = 0; i < 7; i++)
            {
                float a = i * 0.9f, x = Mathf.Cos(a), z = Mathf.Sin(a);
                Gore.Puff(q + new Vector3(x * 0.5f * k, 0.1f, z * 0.5f * k), 0.25f * k, 1.5f * k, new Color(0.52f, 0.47f, 0.42f, 0.5f), Random.Range(0.5f, 0.8f), new Vector3(x * 1.6f, 0.4f, z * 1.6f));
                Gore.Throw(q + Vector3.up * 0.1f, new Vector3(x * 2.4f, Random.Range(1.4f, 3f), z * 2.4f), Random.Range(0.05f, 0.12f) * k, Gore.Bit.Stone);
            }
            Snd.At("bodyfall", q, 0.95f, 0.85f / Mathf.Sqrt(k));
            if (Hero == null) return;
            float d = (HeroFeet - q).magnitude;
            if (d < 16f) Hero.AddShake(0.22f * k * (1f - d / 16f));
        }

        /// <summary>Клип доиграл (накладной гаснет раньше своего конца, поэтому смотрим на время, а не на вес).</summary>
        protected bool Ended(PoseClip c) { float u = pose.TimeOf(c); return c == null || u < 0f || u >= c.Length - 0.02f; }
        protected static PoseClip Side(PoseClip r, PoseClip l, int id) { return id % 2 != 0 ? r : l; }

        /// <summary>Убить без урона (F8, сброс).</summary>
        public void Kill()
        {
            if (dead) return;
            hp = 0f; dead = true;
            Die(new Hit { amount = 999f, point = Center, dir = Vector3.down, kind = HitKind.Blast });
        }

        // ---------------------------------------------------------------- цепь героя

        /// <summary>Лёгкий враг: цепь тащит его к герою. Тяжёлый — наоборот, герой летит к нему.</summary>
        public virtual bool ChainLight { get { return false; } }
        /// <summary>За что цепляется цепь у тяжёлого врага.</summary>
        public virtual Vector3 ChainAnchor { get { return Center; } }
        /// <summary>Каждый кадр, пока цепь тащит лёгкого врага. true — дотащила (или упёрся).</summary>
        public virtual bool ChainPull(Vector3 to, float dt) { return true; }
        /// <summary>Цепь отпустила.</summary>
        public virtual void ChainFree() { }

        protected bool PullStep(Vector3 to, float stop, float dt)
        {
            Vector3 c = Center, d = to - c;
            float dist = d.magnitude;
            if (dist <= stop) return true;
            d /= dist;
            float step = Mathf.Min(26f * dt, dist - stop);
            RaycastHit hit;
            if (Physics.SphereCast(c, 0.25f, d, out hit, step + 0.1f, Layers.WorldMask, QueryTriggerInteraction.Ignore)) return true;
            transform.position += d * step;
            return dist - step <= stop + 0.02f;
        }

        // ---------------------------------------------------------------- появление из магии и подброс

        Vector3 riseTo;
        float riseT = -1f, riseDur = 0.6f, riseDepth;
        /// <summary>Ещё выходит из рунного круга: не думает и не бьёт.</summary>
        public bool Rising { get { return riseT >= 0f; } }
        /// <summary>Где стоит (или встанет, когда выйдет из круга).</summary>
        protected Vector3 StandAt { get { return Rising ? riseTo : transform.position; } }

        /// <summary>Выйти из круга: поднимается из-под пола с глубины depth за dur секунд и сразу бросается в бой.</summary>
        public void Emerge(float depth, float dur)
        {
            riseTo = transform.position; riseDepth = depth; riseDur = Mathf.Max(0.05f, dur); riseT = 0f; bornT = 0f;
            transform.position = riseTo + Vector3.down * depth;
            PlayRise();
        }

        /// <summary>Карабкается из провала: клип растянут на всё время выхода. Тело собирают в Start — оттуда зовут ещё раз.</summary>
        protected void PlayRise() { if (Rising && pose != null && riseClip != null) pose.Play(riseClip, 0f, 0.56f / riseDur, true); }

        /// <summary>Удар героя вниз рядом: лёгких подбрасывает (up — м/с вверх, away — в стороны). Тяжёлым всё равно.</summary>
        public virtual void Launch(float up, Vector3 away) { }

        // Не больше q.Length атак за window секунд на всех сразу: толпа давит, но не убивает одним общим ударом.
        static readonly float[] meleeQ = { -99f, -99f, -99f }, rangedQ = { -99f, -99f, -99f };
        static bool Token(float[] q, float window)
        {
            int o = 0;
            for (int i = 0; i < q.Length; i++)
            {
                if (q[i] > Time.time) q[i] = -99f;                 // игру перезапустили — часы пошли с нуля
                if (q[i] < q[o]) o = i;
            }
            if (Time.time - q[o] < window) return false;
            q[o] = Time.time;
            return true;
        }
        /// <summary>Можно ли сейчас начать удар вблизи: три начала за 0,7 с на всю толпу.</summary>
        protected static bool MeleeTurn() { return Token(meleeQ, 0.7f); }
        /// <summary>Можно ли сейчас начать выстрел или бросок: три начала за секунду на всех.</summary>
        protected static bool RangedTurn() { return Token(rangedQ, 1f); }

        // ---------------------------------------------------------------- перенос кругом (WaveDirector.Strays)

        float carryHp; bool carryRage; LimbState carryLimb;
        /// <summary>Занят ударом или заклинанием — сейчас не переносить.</summary>
        public virtual bool Busy { get { return false; } }
        /// <summary>В ярости.</summary>
        public virtual bool Raging { get { return false; } }
        /// <summary>Насколько он красный от ярости: 1 — звереет, 0.5 — подбодрён Пастырем.</summary>
        protected virtual float RageLook { get { return Raging ? 1f : 0f; } }
        /// <summary>Вышел из круга заново: здоровье и ярость — какие были.</summary>
        public void Carry(float h, bool rage, LimbState was = null) { carryHp = h; carryRage = rage; carryLimb = was; }
        protected virtual void OnCarry(bool rage) { }
        /// <summary>Убрать без смерти: ушёл в круг.</summary>
        public void Vanish() { dead = true; All.Remove(this); Destroy(gameObject); }

        // ---------------------------------------------------------------- тревога

        /// <summary>Заметил героя: через короткое время просыпаются и соседи в 18 м.</summary>
        public void Alert()
        {
            if (alerted) return;
            alerted = true;
            alertIn = -1f;
            OnAlert();
            for (int i = 0; i < All.Count; i++)
            {
                Enemy e = All[i];
                if (e == this || e.alerted || e.dead) continue;
                float d = (e.transform.position - transform.position).magnitude;
                if (d < 18f && (e.alertIn < 0f || e.alertIn > 0.25f + d * 0.03f)) e.alertIn = 0.25f + d * 0.03f;
            }
        }

        protected virtual void OnAlert() { }

        /// <summary>Видит ли героя: дистанция и ничего из мира между глазами и грудью героя.</summary>
        public bool SeesHero(float maxDist)
        {
            if (!HeroAlive) return false;
            Vector3 a = Eye, b = HeroChest;
            if ((b - a).sqrMagnitude > maxDist * maxDist) return false;
            return !Physics.Linecast(a, b, Layers.WorldMask, QueryTriggerInteraction.Ignore);
        }

        public static bool Clear(Vector3 a, Vector3 b)
        {
            return !Physics.Linecast(a, b, Layers.WorldMask, QueryTriggerInteraction.Ignore);
        }

        /// <summary>Общий такт: вспышка, остывание урона, тревога. Возвращает false — сегодня не думаем (пауза).</summary>
        protected bool BaseTick(float dt)
        {
            if (dying != null) Deaths.Step(this, dt);
            life += dt;
            if (lively != null)
            {
                lively.looks = HeroAlive && alerted && !Rising;
                if (lively.looks) lively.look = Hero.Eye;
                lively.shake = stunT > 0f ? 1f : 0f; lively.fly = flying; lively.still = Rising;
            }
            if (carryHp > 0f) { hp = Mathf.Min(maxHp, carryHp); carryHp = 0f; OnCarry(carryRage); if (carryLimb != null) { Limbs.Restore(limb, carryLimb); carryLimb = null; } }
            flash = Mathf.Max(0f, flash - dt * 7f);
            recentDmg = Mathf.Max(0f, recentDmg - dt * 30f);
            if (tintMats.Count > 0)
            {
                skyT -= dt;
                if (skyT <= 0f)                                // под крышей и в метро статуя темнее
                {
                    skyT = 0.22f + Random.value * 0.15f;
                    RaycastHit up;
                    skyGo = Physics.Raycast(Center, Vector3.up, out up, 40f, Layers.WorldMask, QueryTriggerInteraction.Ignore) ? 0.35f + 0.4f * Mathf.Clamp01(up.distance / 25f) : 1f;
                }
                sky += (skyGo - sky) * Mathf.Min(1f, dt * 6f);
                float dim = Mathf.Lerp(0.55f, 1f, sky);
                Color c = new Color(dim, dim, dim, 1f);
                if (bornT >= 0f) bornT += dt;
                float born = bornT < 0f ? 0f : Mathf.Clamp01(1f - (bornT - riseDur) / 1.5f);      // только из провала: мрамор ещё раскалён
                if (born <= 0f) bornT = -1f;
                born = Mathf.Max(born, hot);
                float hurt = maxHp > 60f ? Mathf.Pow(Mathf.Clamp01(1f - hp / maxHp), 0.8f) : 0f;        // раненый трескается и весь в крови
                rageK += (RageLook - rageK) * Mathf.Min(1f, dt * 5f);
                var fx = new Vector4(flash, rageK, stunT > 0f ? 1f : 0f, 0f);      // вспышка от попадания, ярость, оглушение
                for (int i = 0; i < tintMats.Count; i++) if (tintMats[i] != null) { tintMats[i].SetColor(ColorId, c); tintMats[i].SetFloat(HurtId, hurt); tintMats[i].SetVector(FxId, fx); tintMats[i].SetFloat(BornId, born); }
            }
            if (alertIn >= 0f && !alerted)
            {
                alertIn -= dt;
                if (alertIn <= 0f) Alert();
            }
            if (riseT >= 0f)
            {
                riseT += dt;
                float k = Mathf.Clamp01(riseT / riseDur);
                transform.position = riseTo + Vector3.down * (riseDepth * (1f - k) * (1f - k));
                if (k < 1f) return false;
                riseT = -1f;
                transform.position = riseTo;
                Alert();
            }
            if (stunT > 0f) { stunT -= dt; return false; }
            return !Paused;
        }

        // ---------------------------------------------------------------- движение по земле

        public static float GroundY(Vector3 p, float fallback, float up = 1.6f, float len = 5f)
        {
            RaycastHit hit;
            if (Physics.Raycast(p + Vector3.up * up, Vector3.down, out hit, len, Layers.WorldMask, QueryTriggerInteraction.Ignore))
                return hit.point.y;
            return fallback;
        }

        /// <summary>Поворот по горизонтали к направлению dir со скоростью rate (°/с).</summary>
        protected void TurnTo(Vector3 dir, float rate, float dt)
        {
            dir.y = 0f;
            if (dir.sqrMagnitude < 1e-6f) return;
            Quaternion want = Quaternion.LookRotation(dir.normalized, Vector3.up);
            transform.rotation = Quaternion.RotateTowards(transform.rotation, want, rate * dt);
        }

        protected float YawTo(Vector3 p)
        {
            Vector3 d = p - transform.position; d.y = 0f;
            if (d.sqrMagnitude < 1e-6f) return 0f;
            return Vector3.SignedAngle(transform.forward, d, Vector3.up);
        }

        /// <summary>Сдвиг по земле с проверкой проходимости и временных стен (скользит вдоль препятствия).</summary>
        protected void MoveGround(Vector3 delta)
        {
            delta.y = 0f;
            Vector3 p = transform.position;
            Vector3 np = p + delta;
            if (!Free(np))
            {
                Vector3 nx = p + new Vector3(delta.x, 0f, 0f), nz = p + new Vector3(0f, 0f, delta.z);
                if (Free(nx)) np = nx;
                else if (Free(nz)) np = nz;
                else np = p;
            }
            transform.position = np;
        }

        protected bool Free(Vector3 p)
        {
            p.y = transform.position.y;
            if (!NavGrid.WalkAt(p, navMask) && NavGrid.WalkAt(transform.position, navMask)) return false;
            return !MageWall.Blocks(p, radius);
        }

        /// <summary>Держит ноги на полу (плавно) и запоминает последнюю проходимую точку.</summary>
        protected void SnapGround(float dt, float rate)
        {
            Vector3 p = transform.position;
            float gy = GroundY(p, p.y);
            p.y = Mathf.Abs(gy - p.y) > 2.5f ? p.y : Mathf.Lerp(p.y, gy, Mathf.Min(1f, dt * rate));
            transform.position = p;
            if (NavGrid.WalkAt(p, navMask)) lastSafePos = p;
        }

        // ---------------------------------------------------------------- материалы и попадания

        protected void AddTint(Material m) { if (m != null && !tintMats.Contains(m)) { tintMats.Add(m); Own(m); } }

        /// <summary>Материал создан для этого врага и уходит вместе с ним.</summary>
        protected void Own(Material m) { if (m != null && !ownMats.Contains(m)) ownMats.Add(m); }

        /// <summary>Капсула-попадание на кость (в осях кости, до масштаба). dir: 0 — X, 1 — Y, 2 — Z.</summary>
        protected Hitbox Capsule(Transform bone, Vector3 center, float r, float h, int dir, float mult, bool weak)
        {
            var go = new GameObject("Hit_" + bone.name);
            go.layer = Layers.Body;
            go.transform.SetParent(bone, false);
            var cc = go.AddComponent<CapsuleCollider>();
            cc.center = center; cc.radius = r; cc.height = h; cc.direction = dir;
            var hb = go.AddComponent<Hitbox>();
            Vector3 ax = (dir == 0 ? Vector3.right : dir == 1 ? Vector3.up : Vector3.forward) * Mathf.Max(0f, h * 0.5f - r);
            hb.a = center - ax; hb.b = center + ax; hb.r = r;
            hb.owner = this; hb.mult = mult; hb.weakPoint = weak;
            return hb;
        }

        protected Hitbox Sphere(Transform bone, Vector3 center, float r, float mult, bool weak)
        {
            var go = new GameObject("Hit_" + bone.name);
            go.layer = Layers.Body;
            go.transform.SetParent(bone, false);
            var sc = go.AddComponent<SphereCollider>();
            sc.center = center; sc.radius = r;
            if (weak) { headOn = bone; headAt = center; }
            var hb = go.AddComponent<Hitbox>();
            hb.a = hb.b = center; hb.r = r;
            hb.owner = this; hb.mult = mult; hb.weakPoint = weak;
            return hb;
        }

        /// <summary>Типовые попадания человекоподобного: таз-грудь, голова (слабое место), плечи и бёдра. limbMult — во сколько раз сильнее пуля по руке и ноге бьёт самого врага.</summary>
        protected void HumanHitboxes(ImagoRigLite r, float torsoR, float headR, float limbR, float headMult, float limbMult = 1.5f)
        {
            if (r.Chest != null && r.Hips != null)
            {
                float len = (r.Chest.position - r.Hips.position).magnitude / Mathf.Max(0.001f, transform.lossyScale.y);
                Capsule(r.Hips, new Vector3(0f, len * 0.5f + torsoR * 0.3f, 0f), torsoR, len + torsoR * 2.2f, 1, 1f, false);
            }
            if (r.Head != null && headR > 0f) Sphere(r.Head, new Vector3(0f, headR * 0.6f, 0.02f), headR, headMult, true);
            float s;
            s = Limb(r.UpperArmL, r.ForeArmL, limbR, limbMult, 0, 0, 0f); Limb(r.ForeArmL, r.HandL, limbR * 0.85f, limbMult, 0, 1, s);
            s = Limb(r.UpperArmR, r.ForeArmR, limbR, limbMult, 1, 0, 0f); Limb(r.ForeArmR, r.HandR, limbR * 0.85f, limbMult, 1, 1, s);
            s = Limb(r.ThighL, r.ShinL, limbR * 1.2f, limbMult, 2, 0, 0f); Limb(r.ShinL, r.FootL, limbR, limbMult, 2, 1, s);
            s = Limb(r.ThighR, r.ShinR, limbR * 1.2f, limbMult, 3, 0, 0f); Limb(r.ShinR, r.FootR, limbR, limbMult, 3, 1, s);
        }

        /// <summary>Звено от кости a до кости b: limb, seg — какая это часть и какое звено, s0 — где оно начинается. Возвращает, где кончается.</summary>
        protected float Limb(Transform a, Transform b, float r, float mult = 1.5f, int limb = -1, int seg = 0, float s0 = 0f)
        {
            if (a == null || b == null) return s0;
            Vector3 local = b.localPosition;        // кость b — дочерняя a
            float len = local.magnitude;
            if (len < 0.01f) return s0;
            var go = new GameObject("Hit_" + a.name);
            go.layer = Layers.Body;
            go.transform.SetParent(a, false);
            go.transform.localRotation = Quaternion.FromToRotation(Vector3.up, local / len);
            var cc = go.AddComponent<CapsuleCollider>();
            cc.center = new Vector3(0f, len * 0.5f, 0f); cc.radius = r; cc.height = len + r * 2f; cc.direction = 1;
            var hb = go.AddComponent<Hitbox>();
            hb.owner = this; hb.mult = mult; hb.weakPoint = false;
            hb.limb = limb; hb.seg = seg; hb.s0 = s0; hb.s1 = s0 + len; hb.b = Vector3.up * len; hb.r = r;
            return s0 + len;
        }
    }

    /// <summary>Ссылки на основные кости человекоподобного скелета по именам (одинаковые у всех статуй).</summary>
    public class ImagoRigLite
    {
        public Transform Hips, Spine, Chest, Neck, Head, ClavL, ClavR, UpperArmL, UpperArmR, ForeArmL, ForeArmR, HandL, HandR,
                         ThighL, ThighR, ShinL, ShinR, FootL, FootR;
        public Transform[] all;

        public ImagoRigLite(Transform[] bones)
        {
            all = bones;
            foreach (Transform b in bones)
            {
                switch (b.name)
                {
                    case "Hips": Hips = b; break;
                    case "Spine": Spine = b; break;
                    case "Chest": Chest = b; break;
                    case "Neck": Neck = b; break;
                    case "Head": Head = b; break;
                    case "Clavicle.L": ClavL = b; break;
                    case "Clavicle.R": ClavR = b; break;
                    case "UpperArm.L": UpperArmL = b; break;
                    case "UpperArm.R": UpperArmR = b; break;
                    case "ForeArm.L": ForeArmL = b; break;
                    case "ForeArm.R": ForeArmR = b; break;
                    case "Hand.L": HandL = b; break;
                    case "Hand.R": HandR = b; break;
                    case "Thigh.L": ThighL = b; break;
                    case "Thigh.R": ThighR = b; break;
                    case "Shin.L": ShinL = b; break;
                    case "Shin.R": ShinR = b; break;
                    case "Foot.L": FootL = b; break;
                    case "Foot.R": FootR = b; break;
                }
            }
        }

        public Transform Find(string name)
        {
            foreach (Transform b in all) if (b.name == name) return b;
            return null;
        }
    }

    /// <summary>
    /// Трещины с мясом на плечах и бёдрах для моделей формата IMG1 (как у Агнца и Пешки):
    /// чем сильнее сустав отведён от положения покоя, тем шире трещина.
    /// </summary>
    [DefaultExecutionOrder(105)]
    public class JointCracks : MonoBehaviour
    {
        public Material[] mats;
        Transform clavR, clavL, armR, armL, thighR, thighL;
        Vector3 restArmR, restArmL, restLegR, restLegL;
        static readonly int OpenId = Shader.PropertyToID("_Open");

        public void Init(ImagoRigLite r, Material[] materials)
        {
            mats = materials;
            clavR = r.ClavR; clavL = r.ClavL; armR = r.UpperArmR; armL = r.UpperArmL; thighR = r.ThighR; thighL = r.ThighL;
            restArmR = Dir(r.UpperArmR, r.ForeArmR); restArmL = Dir(r.UpperArmL, r.ForeArmL);
            restLegR = Dir(r.ThighR, r.ShinR); restLegL = Dir(r.ThighL, r.ShinL);
        }

        static Vector3 Dir(Transform a, Transform b)
        {
            if (a == null || b == null) return Vector3.down;
            return b.localPosition.normalized;
        }

        static float Smooth(float a, float b, float x)
        {
            float t = Mathf.Clamp01((x - a) / (b - a));
            return t * t * (3f - 2f * t);
        }

        void LateUpdate()
        {
            if (mats == null || armR == null || clavR == null) return;
            var open = new Vector4(
                Smooth(30f, 85f, Vector3.Angle(restArmR, clavR.localRotation * armR.localRotation * restArmR)),
                Smooth(30f, 85f, Vector3.Angle(restArmL, clavL.localRotation * armL.localRotation * restArmL)),
                Smooth(40f, 70f, Vector3.Angle(restLegR, thighR.localRotation * restLegR)),
                Smooth(40f, 70f, Vector3.Angle(restLegL, thighL.localRotation * restLegL)));
            for (int i = 0; i < mats.Length; i++) if (mats[i] != null) mats[i].SetVector(OpenId, open);
        }
    }
}
