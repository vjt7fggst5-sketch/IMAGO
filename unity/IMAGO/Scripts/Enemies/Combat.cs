using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    public enum HitKind { Bullet, Heavy, Blast, Melee, Saw }

    public struct Hit
    {
        public float amount;
        public Vector3 point, dir;
        public HitKind kind;
        /// <summary>Точное оружие (пистолет): считает, куда попал — голова ×2, руки и ноги ×1,5, как револьвер в ULTRAKILL. Очереди и взрывы — везде одинаково.</summary>
        public bool precise;
        /// <summary>Какая доля урона вблизи лечит героя; 0 — как обычно.</summary>
        public float heal;
        /// <summary>В какое тело попал (рука, нога, голова); null — неизвестно.</summary>
        public Hitbox box;
        /// <summary>Дробь: сколько досталось каждой части. Не null — box не смотрим.</summary>
        public List<LimbHit> limbs;
        /// <summary>Взрыв или диск: blast — рвёт то, что ближе всего к from.</summary>
        public bool blast;
        public Vector3 from;
        /// <summary>Чем ударили — для смертей (Deaths.cs). null — обычная смерть.</summary>
        public string by;
    }

    public interface IDamageable
    {
        void TakeHit(Hit h, float mult, bool weakPoint);
    }

    /// <summary>Коллайдер части тела врага: передаёт попадание хозяину с множителем (голова — сильнее).</summary>
    public class Hitbox : MonoBehaviour
    {
        public IDamageable owner;
        public float mult = 1f;
        public bool weakPoint;
        /// <summary>Какая это часть (LimbData): −1 — корпус или голова; seg — звено; s0…s1 — где она вдоль руки или ноги.</summary>
        public int limb = -1, seg;
        public float s0, s1;
        /// <summary>Капсула в осях предмета: концы и радиус (0 — мерить нечем).</summary>
        public Vector3 a, b;
        public float r;
        bool off;

        public void Take(Hit h)
        {
            if (owner != null) owner.TakeHit(h, mult, weakPoint);
        }

        public Vector3 A { get { return transform.TransformPoint(a); } }
        public float Radius { get { return r * transform.lossyScale.y; } }
        float Part(Vector3 p)
        {
            Vector3 x = transform.InverseTransformPoint(p) - a, d = b - a;
            float l = d.sqrMagnitude;
            return l > 1e-9f ? Mathf.Clamp01(Vector3.Dot(x, d) / l) : 0f;
        }
        /// <summary>Где вдоль руки или ноги лежит точка мира p.</summary>
        public float Along(Vector3 p) { return s0 + (s1 - s0) * Part(p); }
        /// <summary>Сколько метров от точки p до поверхности тела.</summary>
        public float Gap(Vector3 p) { return (transform.TransformPoint(Vector3.Lerp(a, b, Part(p))) - p).magnitude - Radius; }
        /// <summary>Этого звена больше нет.</summary>
        public void Off() { off = true; var c = GetComponent<Collider>(); if (c != null) c.enabled = false; }
        /// <summary>Укоротить до места at.</summary>
        public void Shorten(float at)
        {
            b = Vector3.Lerp(a, b, (at - s0) / Mathf.Max(1e-4f, s1 - s0)); s1 = at;
            var c = GetComponent<CapsuleCollider>();
            if (c != null) { c.center = (a + b) * 0.5f; c.height = (b - a).magnitude + r * 2f; }
        }
        /// <summary>Осталась ли на теле точка p, приколотая к этому звену (игла, диск), если срезано на месте at.</summary>
        public bool Keeps(Vector3 p, float at) { return !off && s0 < at && Along(p) < at; }
    }

    /// <summary>Слои: мир — 0 (Default); тела врагов и снаряды — 1 (TransparentFX), чтобы враги не закрывали друг другу обзор.</summary>
    public static class Layers
    {
        public const int Body = 1;
        public const int WorldMask = 1 << 0;
    }

    // ==================================================================== здоровье героя

    /// <summary>
    /// Здоровье героя (100). Рывок даёт неуязвимость, как в ULTRAKILL. Лечение — кровью: убитый рядом враг возвращает здоровье.
    /// Погиб — через 2 секунды встаёт на последней точке с полным здоровьем.
    /// </summary>
    public class HeroHealth : MonoBehaviour
    {
        public static HeroHealth Instance;
        public float maxHp = 100f;
        public float hp = 100f;
        public bool godMode;
        public bool Dead { get { return deadT > 0f; } }
        /// <summary>«Тяжёлый урон», как в ULTRAKILL: треть полученного урона на время нельзя вылечить кровью. Потом сходит сам.</summary>
        public const float HardPart = 0.35f, HardRecover = 15f;
        public float Hard { get; private set; }
        float hardWait;

        HeroMotor motor;
        float flash, healFlash, deadT, psyFlash, shake, lowT;
        /// <summary>Сложность: множитель урона по герою (ЛЕГКО 0,5 · НОРМА 0,8 · ЖЕСТЬ 1).</summary>
        public static float DamageScale = 0.8f;
        public static event System.Action<float> OnHurt;
        public static event System.Action OnDeath;

        void Awake() { Instance = this; motor = GetComponent<HeroMotor>(); hp = maxHp; }

        public HeroMotor Motor { get { return motor; } }
        public float Shake { get { return shake; } }
        public void AddShake(float k) { shake = Mathf.Min(1f, shake + k); }
        public float Flash { get { return flash; } }
        /// <summary>Откуда ударили в последний раз и насколько это свежо (1 → 0).</summary>
        public Vector3 HurtFrom { get; private set; }
        public float HurtT { get; private set; }
        public float HealFlash { get { return healFlash; } }
        public float PsyFlash { get { return psyFlash; } }
        /// <summary>0..1 — сколько прошло смерти.</summary>
        public float Dying01 { get { return deadT > 0f ? Mathf.Clamp01((2.2f - deadT) / 1.4f) : 0f; } }

        public Vector3 Feet { get { return transform.position; } }
        /// <summary>Грудь героя; в подкате ниже — снаряды и удары проходят над ним.</summary>
        public Vector3 Chest { get { return transform.position + Vector3.up * (motor != null && motor.Sliding ? 0.55f : 1.2f); } }
        /// <summary>Глаза героя: туда смотрят статуи.</summary>
        public Vector3 Eye { get { return transform.position + Vector3.up * (motor != null && motor.Sliding ? 0.8f : 1.62f); } }
        /// <summary>Рост героя сейчас: в подкате меньше.</summary>
        public float BodyHeight { get { return motor != null && motor.Sliding ? 0.9f : 1.8f; } }

        /// <summary>Урон герою. knock — отбрасывание (м/с) от источника, вверх добавляется само.</summary>
        public bool Damage(float amount, Vector3 from, float knock)
        {
            if (Dead || amount <= 0f) return false;
            if (motor != null && motor.Invulnerable) return false;        // рывок — неуязвимость (и подкат, начатый в рывке)
            amount *= DamageScale;
            if (!godMode) { hp -= amount; Hard = Mathf.Min(maxHp - 1f, Hard + amount * HardPart); hardWait = 1f + amount / 20f; }
            HurtFrom = from; HurtT = 1f;
            flash = Mathf.Min(1f, flash + 0.35f + amount * 0.02f);
            shake = Mathf.Min(1f, shake + amount * 0.03f);
            Snd.Play("hurt", 0.9f, Random.Range(0.92f, 1.08f));
            if (OnHurt != null) OnHurt(amount);
            if (motor != null && knock > 0f)
            {
                Vector3 d = transform.position - from; d.y = 0f;
                if (d.sqrMagnitude < 0.01f) d = -transform.forward;
                motor.Knock(d.normalized * knock + Vector3.up * knock * 0.45f);
            }
            if (hp <= 0f)
            {
                hp = 0f;
                deadT = 2.2f;
                Snd.Play("death");
                if (OnDeath != null) OnDeath();
            }
            return true;
        }

        /// <summary>Не хватает здоровья (и его можно вылечить).</summary>
        public bool Needs { get { return !Dead && hp < maxHp - Hard - 0.01f; } }
        /// <summary>Лечилка: сначала снимает часть «тяжёлого» урона, потом лечит.</summary>
        public void HealOrb(float amount) { Hard = Mathf.Max(0f, Hard - amount * 0.5f); Heal(amount); }

        public void Heal(float amount)
        {
            float cap = maxHp - Hard;
            if (Dead || amount <= 0f || hp >= cap) return;
            hp = Mathf.Min(cap, hp + amount);
            healFlash = 1f;
        }

        /// <summary>Отлежал своё — пора показать меню.</summary>
        public bool DeathOver { get { return deadT > 0f && deadT <= 0.0011f; } }
        /// <summary>Встать живым и здоровым (новый бой).</summary>
        public void Revive() { deadT = 0f; flash = healFlash = psyFlash = shake = HurtT = 0f; Restore(); if (motor != null) motor.Frozen = false; }
        /// <summary>Полное здоровье (возрождение, сброс арены).</summary>
        public void Restore() { hp = maxHp; Hard = 0f; hardWait = 0f; }

        public void Psychic(float k) { psyFlash = Mathf.Max(psyFlash, k); }

        void Update()
        {
            float dt = Time.deltaTime;
            HurtT = Mathf.Max(0f, HurtT - dt * 1.4f);
            flash = Mathf.Max(0f, flash - dt * 2.2f);
            healFlash = Mathf.Max(0f, healFlash - dt * 2.5f);
            psyFlash = Mathf.Max(0f, psyFlash - dt * 1.6f);
            shake = Mathf.Max(0f, shake - dt * 3f);
            if (hardWait > 0f) hardWait -= dt; else Hard = Mathf.Max(0f, Hard - HardRecover * dt);
            lowT -= dt;
            if (!Dead && hp < 32f && lowT <= 0f) { lowT = 0.6f + hp / 55f; Snd.Play("low"); }          // сердце
            if (motor != null) motor.Frozen = deadT > 0f;
            if (deadT > 0f)
            {
                deadT -= Battle.Paused ? 0f : Mathf.Min(0.1f, Time.unscaledDeltaTime);      // по часам игрока: сама игра в этот миг замедлена
                if (deadT <= 0f)
                {
                    if (GameMenu.I != null) deadT = 0.001f;                  // дальше решает меню: ещё раз или выйти
                    else { deadT = 0f; Restore(); if (motor != null) motor.Revive(); }
                }
            }
        }

        void LateUpdate()
        {
            // тряска камеры от ударов и взрывов (после того как HeroMotor выставил камеру)
            if (shake < 0.01f || motor == null || motor.cam == null || Time.timeScale <= 0f) return;
            float s = shake * shake * 2.2f * GameMenu.ShakeK;
            motor.cam.localRotation = motor.cam.localRotation * Quaternion.Euler(Random.Range(-s, s), Random.Range(-s, s), Random.Range(-s, s) * 0.5f);
        }

        /// <summary>Рисует поверх кадра; зовёт RetroCamera по порядку.</summary>
        public void Paint()
        {
            float w = Screen.width, h = Screen.height;
            Texture2D t = Texture2D.whiteTexture;
            Color old = GUI.color;
            if (Battle.Paused) return;
            if (HeroHud.Active) { GUI.color = old; Dying(w, h, t, old); return; }      // здоровье показывает шлем
            // полоса здоровья
            float bw = Mathf.Max(180f, w * 0.22f), bh = Mathf.Max(14f, h * 0.022f);
            float x = 24f, y = h - bh - 28f;
            GUI.color = Ink.Gui(new Color(0f, 0f, 0f, 0.6f));
            GUI.DrawTexture(new Rect(x - 3f, y - 3f, bw + 6f, bh + 6f), t);
            GUI.color = Ink.Gui(new Color(0.25f, 0.05f, 0.04f, 0.9f));
            GUI.DrawTexture(new Rect(x, y, bw, bh), t);
            GUI.color = Ink.Gui(hp > 35f ? new Color(0.92f, 0.86f, 0.8f, 1f) : new Color(1f, 0.25f, 0.18f, 1f));
            GUI.DrawTexture(new Rect(x, y, bw * Mathf.Clamp01(hp / maxHp), bh), t);
            GUI.color = old;
            var st = new GUIStyle(GUI.skin.label) { fontSize = Mathf.Max(12, (int)(h / 46f)), fontStyle = FontStyle.Bold };
            GUI.Label(new Rect(x + bw + 12f, y - 4f, 240f, bh + 12f), Mathf.CeilToInt(hp) + (godMode ? "  " + Lang.T("(бессмертие)") : ""), st);
            Dying(w, h, t, old);
        }

        void Dying(float w, float h, Texture2D t, Color old)
        {
            if (Dead)
            {
                GUI.color = Ink.Gui(new Color(0.05f, 0.01f, 0.01f, 0.88f * Dying01));
                GUI.DrawTexture(new Rect(0f, 0f, w, h), t);
                GUI.color = old;
            }
        }
    }

    // ==================================================================== снаряд

    /// <summary>
    /// Снаряд врага: летит, может доворачивать на героя, падать по дуге; попал в героя — урон; в стену — взрыв/осколки.
    /// shootHp > 0 — снаряд можно сбить выстрелом (кулак мага, сгусток Пастыря).
    /// </summary>
    public class Projectile : MonoBehaviour, IDamageable
    {
        /// <summary>Все летящие снаряды врагов.</summary>
        public static readonly List<Projectile> All = new List<Projectile>();
        void OnEnable() { All.Add(this); }
        void OnDisable() { All.Remove(this); }

        public Vector3 velocity;
        public float gravity;
        public float radius = 0.3f;
        public float damage = 15f;
        public float knock = 4f;
        public float life = 5f;
        public float homing;           // градусов в секунду
        public float homingTime;       // сколько секунд доворачивает
        public float splash;           // радиус взрыва (0 — нет)
        public float shootHp;          // >0 — можно сбить
        public Color impactColor = new Color(1f, 0.6f, 0.4f, 1f);
        public bool shardsOnImpact;
        public bool faceVelocity = true;
        public Vector3 spin;
        public System.Action<Projectile, Vector3> onImpact;
        /// <summary>Пока держат (камни Пастыря) — места не меняет сам: вернёт false — отпустили.</summary>
        public System.Func<Projectile, bool> held;
        /// <summary>Цвет взрыва (у камней Пастыря — свой).</summary>
        public EnergyPal blastPal = EnergyPal.Ember;
        [Tooltip("Во сколько раз вырасти за growTime (кулак мага).")] public float grow = 1f;
        public float growTime = 0.12f;
        float age;
        bool dead;
        Vector3 baseScale = Vector3.zero;

        public void TakeHit(Hit h, float mult, bool weak)
        {
            if (shootHp <= 0f || dead) return;
            shootHp -= h.amount * mult;
            Snd.At("tick", transform.position, 0.6f, 1.4f);
            if (shootHp <= 0f) { Battle.ShotDown(); Explode(transform.position, Vector3.up, false); }
        }

        /// <summary>Откуда вылетает: рука, а если она торчит за стеной — точка по эту сторону.</summary>
        public static Vector3 Start(Vector3 body, Vector3 hand)
        {
            Vector3 d = hand - body;
            float l = d.magnitude;
            RaycastHit w;
            return l > 1e-3f && Physics.Raycast(body, d / l, out w, l + 0.05f, Layers.WorldMask, QueryTriggerInteraction.Ignore) ? body + d * (Mathf.Max(0f, w.distance - 0.15f) / l) : hand;
        }

        void Update()
        {
            if (dead) return;
            float dt = Time.deltaTime;
            if (held != null)
            {
                if (held(this)) return;
                held = null;
            }
            age += dt;
            if (grow != 1f)
            {
                if (baseScale == Vector3.zero) baseScale = transform.localScale;
                float gk = Mathf.Clamp01(age / Mathf.Max(0.01f, growTime));
                transform.localScale = baseScale * Mathf.Lerp(1f, grow, 1f - (1f - gk) * (1f - gk) * (1f - gk));
            }
            var hh = HeroHealth.Instance;
            if (homing > 0f && age < homingTime && hh != null && !hh.Dead)
            {
                Vector3 want = (hh.Chest - transform.position).normalized * velocity.magnitude;
                velocity = Vector3.RotateTowards(velocity, want, homing * Mathf.Deg2Rad * dt, 0f);
            }
            velocity += Vector3.down * gravity * dt;
            Vector3 p0 = transform.position, p1 = p0 + velocity * dt;
            float len = (p1 - p0).magnitude;
            // герой: расстояние от отрезка пути до его «капсулы»
            if (hh != null && !hh.Dead)
            {
                Vector3 a = hh.Feet + Vector3.up * 0.4f, b = hh.Feet + Vector3.up * Mathf.Max(0.45f, hh.BodyHeight - 0.3f);   // в подкате снаряд проходит выше
                if (SegSegDist(p0, p1, a, b) < radius + 0.45f && Enemy.Clear(p0, new Vector3(a.x, Mathf.Clamp(p0.y, a.y, b.y), a.z)))      // не сквозь стену
                {
                    if (hh.Damage(damage, p0 - velocity.normalized * 2f, knock)) { Explode(p1, -velocity.normalized, true); return; }
                }
            }
            RaycastHit hit;
            // толстый луч не видит стену, в которой начался, — поэтому ещё и тонкий
            if (len > 0.0001f && (Physics.SphereCast(p0, radius * 0.6f, (p1 - p0) / len, out hit, len, Layers.WorldMask, QueryTriggerInteraction.Ignore) || Physics.Raycast(p0, (p1 - p0) / len, out hit, len, Layers.WorldMask, QueryTriggerInteraction.Ignore)))
            {
                transform.position = hit.point + hit.normal * 0.05f;
                Explode(hit.point + hit.normal * 0.1f, hit.normal, false);
                return;
            }
            if (len > 0.0001f) City.Through(p0, (p1 - p0) / len, len, 1f, 0.04f);                    // прозрачные стёкла на пути бьются
            transform.position = p1;
            if (faceVelocity && velocity.sqrMagnitude > 0.01f) transform.rotation = Quaternion.LookRotation(velocity);
            if (spin != Vector3.zero) transform.Rotate(spin * dt, Space.Self);
            if (age > life || p1.y < -60f) Explode(p1, Vector3.up, false);
        }

        void Explode(Vector3 at, Vector3 normal, bool hitHero)
        {
            if (dead) return;
            dead = true;
            if (!hitHero) City.Boom(at, splash > 0f ? splash * 0.8f : 0.7f, damage);
            if (splash > 0f)
            {
                var hh = HeroHealth.Instance;
                if (!hitHero && hh != null && (hh.Chest - at).magnitude < splash + 0.5f && Enemy.Clear(at + normal.normalized * 0.3f, hh.Chest)) hh.Damage(damage * 0.6f, at, knock);
                float sd = Random.value * 90f; float sr = splash;
                EnergyPal sp = blastPal;
                bool near = hitHero || (hh != null && (hh.Eye - at).magnitude < 2.6f);      // камень в самого героя: удар у ног, экран не закрывает
                Vector3 q = hitHero && hh != null ? hh.Feet : at, m = normal.sqrMagnitude > 0.01f ? normal.normalized : Vector3.up;
                Energy.Play(1.38f, (b, t) => EnergyFx.Slam(b, q, t, sr, 0.28f, sd, sp, 0.8f, near));
                if (near) Energy.Play(0.5f, (b, t) => EnergyFx.Sparks(b, at + m * 0.4f, m, t, 0.5f, sd, 16, 7f, sp));
                else Fx.Puff(at, 0.8f, splash * 2.5f, new Color(0.35f, 0.3f, 0.28f, 0.6f), 0.9f, Vector3.up * 0.8f);
                Snd.At("rockhit", at, 1f, Random.Range(0.9f, 1.1f));
                if (!hitHero) Gore.Mark(at, normal.sqrMagnitude > 0.01f ? normal.normalized : Vector3.up, 0.9f, Gore.Spot.Soot);
            }
            else
            {
                float sd = Random.value * 90f;
                EnergyPal pal = EnergyPal.From(impactColor);
                Vector3 n = normal.sqrMagnitude > 0.01f ? normal.normalized : Vector3.up;
                bool own = hitHero;                        // в самого героя: без вспышки во весь экран
                Snd.At("zaphit", at, 0.55f, Random.Range(0.9f, 1.2f));
                Energy.Play(0.6f, (b, t) =>
                {
                    if (own) EnergyFx.Sparks(b, at + n * 0.4f, n, t, 0.5f, sd, 14, 6f, pal);
                    else EnergyFx.Hit(b, at, n, t, sd, pal);
                });
            }
            if (shardsOnImpact) Shatter.Burst(at, 0.42f, 7, 4f, normal);
            if (onImpact != null) onImpact(this, at);
            Destroy(gameObject);
        }

        public static float SegSegDist(Vector3 p1, Vector3 q1, Vector3 p2, Vector3 q2)
        {
            Vector3 d1 = q1 - p1, d2 = q2 - p2, r = p1 - p2;
            float a = Vector3.Dot(d1, d1), e = Vector3.Dot(d2, d2), f = Vector3.Dot(d2, r);
            float s, t;
            if (a <= 1e-6f && e <= 1e-6f) return r.magnitude;
            if (a <= 1e-6f) { s = 0f; t = Mathf.Clamp01(f / e); }
            else
            {
                float c = Vector3.Dot(d1, r);
                if (e <= 1e-6f) { t = 0f; s = Mathf.Clamp01(-c / a); }
                else
                {
                    float b = Vector3.Dot(d1, d2), den = a * e - b * b;
                    s = den != 0f ? Mathf.Clamp01((b * f - c * e) / den) : 0f;
                    t = (b * s + f) / e;
                    if (t < 0f) { t = 0f; s = Mathf.Clamp01(-c / a); }
                    else if (t > 1f) { t = 1f; s = Mathf.Clamp01((b - c) / a); }
                }
            }
            return ((p1 + d1 * s) - (p2 + d2 * t)).magnitude;
        }

        /// <summary>Скорость, чтобы попасть в движущуюся цель (упреждение). Возвращает направление × speed.</summary>
        public static Vector3 Lead(Vector3 from, Vector3 target, Vector3 targetVel, float speed, float leadK)
        {
            Vector3 to = target - from;
            float t = to.magnitude / Mathf.Max(1f, speed);
            for (int i = 0; i < 3; i++)
            {
                Vector3 p = target + targetVel * t * leadK;
                t = (p - from).magnitude / Mathf.Max(1f, speed);
            }
            Vector3 aim = target + targetVel * t * leadK - from;
            return aim.normalized * speed;
        }

        /// <summary>Сфера-коллайдер на слое тел, чтобы снаряд можно было сбить.</summary>
        public void MakeShootable(float hpValue, float colliderRadius)
        {
            shootHp = hpValue;
            gameObject.layer = Layers.Body;
            var sc = gameObject.AddComponent<SphereCollider>();
            sc.radius = colliderRadius;
            var hb = gameObject.AddComponent<Hitbox>();
            hb.owner = this;
        }
    }

    // ==================================================================== волна по земле

    /// <summary>Волна от удара по земле: кольцо растёт; если герой на земле там, где проходит край, — урон и подброс.
    /// Перепрыгни её.</summary>
    public class Shockwave : MonoBehaviour
    {
        public float speed = 15f, maxRadius = 16f, height = 0.8f, damage = 25f, knock = 9f;
        float r = 0.6f;
        /// <summary>Уже попала (или её хозяин попал сам) — второй раз не бьёт.</summary>
        public bool hitDone;

        public static Shockwave Spawn(Vector3 pos, float speed, float maxR, float damage) { return Spawn(pos, speed, maxR, damage, EnergyPal.Ember); }

        public static Shockwave Spawn(Vector3 pos, float speed, float maxR, float damage, EnergyPal pal)
        {
            var go = new GameObject("Shockwave");
            go.transform.SetParent(Fx.Root, false);
            go.transform.position = pos;
            var s = go.AddComponent<Shockwave>();
            s.speed = speed; s.maxRadius = maxR; s.damage = damage;
            float life = maxR / speed;
            float sd = Random.value * 90f, size = Mathf.Clamp(maxR / 14f, 0.8f, 1.7f);
            Energy.Play(life + 1.1f, (b, t) => EnergyFx.Slam(b, pos, t, maxR, life, sd, pal, size));
            Snd.At("groundslam", pos, 1f, Random.Range(0.94f, 1.05f));
            Gore.Mark(pos + Vector3.up * 0.02f, Vector3.up, 1.6f * size, Gore.Spot.Soot);
            var hh = HeroHealth.Instance;
            if (hh != null)
            {
                float d = (hh.Feet - pos).magnitude;
                if (d < 25f) hh.AddShake(0.45f * (1f - d / 25f));
            }
            return s;
        }

        void Update()
        {
            float dt = Time.deltaTime;
            float r0 = r;
            r += speed * dt;
            var hh = HeroHealth.Instance;
            if (!hitDone && hh != null && !hh.Dead)
            {
                Vector3 d = hh.Feet - transform.position;
                float dy = d.y; d.y = 0f;
                float dist = d.magnitude;
                if (dist >= r0 - 0.7f && dist <= r + 0.3f && dy > -0.8f && dy < height)
                {
                    hitDone = hh.Damage(damage, transform.position, knock) || hitDone;
                }
            }
            if (r >= maxRadius) Destroy(gameObject);
        }
    }

    // ==================================================================== раскол на мрамор

    /// <summary>Смерть статуи: тело раскалывается на мраморные куски, из трещин — красная дымка.</summary>
    public static class Shatter
    {
        static Mesh[] shapes;

        static Mesh Shape(int seed)
        {
            var rng = new System.Random(seed);
            System.Func<float> r = () => (float)(rng.NextDouble() * 2.0 - 1.0);
            var pts = new Vector3[6];
            for (int i = 0; i < 6; i++) pts[i] = new Vector3(r() * 0.5f, r() * 0.5f, r() * 0.5f);
            pts[0] += new Vector3(0.5f, 0f, 0f); pts[1] += new Vector3(-0.5f, 0f, 0f);
            pts[2] += new Vector3(0f, 0.5f, 0f); pts[3] += new Vector3(0f, -0.5f, 0f);
            pts[4] += new Vector3(0f, 0f, 0.5f); pts[5] += new Vector3(0f, 0f, -0.5f);
            int[] faces = { 0, 2, 4, 2, 1, 4, 1, 3, 4, 3, 0, 4, 2, 0, 5, 1, 2, 5, 3, 1, 5, 0, 3, 5 };
            var v = new Vector3[faces.Length];
            var n = new Vector3[faces.Length];
            var uv = new Vector2[faces.Length];
            var col = new Color32[faces.Length];
            var t = new int[faces.Length];
            float u0 = (float)rng.NextDouble() * 0.6f + 0.2f, v0 = (float)rng.NextDouble() * 0.6f + 0.2f;
            for (int f = 0; f < faces.Length; f += 3)
            {
                Vector3 a = pts[faces[f]], b = pts[faces[f + 1]], c = pts[faces[f + 2]];
                Vector3 nn = Vector3.Cross(b - a, c - a).normalized;
                for (int k = 0; k < 3; k++)
                {
                    v[f + k] = pts[faces[f + k]];
                    n[f + k] = nn;
                    uv[f + k] = new Vector2(u0 + v[f + k].x * 0.05f, v0 + v[f + k].y * 0.05f);
                    col[f + k] = new Color32(255, 255, 255, 255);
                    t[f + k] = f + (2 - k);       // обход для левой системы
                }
            }
            var m = new Mesh { name = "IMAGO_Shard" };
            m.vertices = v; m.normals = n; m.uv = uv; m.colors32 = col; m.triangles = t;
            m.RecalculateBounds();
            return m;
        }

        public static Mesh RandomShape()
        {
            if (shapes == null)
            {
                shapes = new Mesh[6];
                for (int i = 0; i < shapes.Length; i++) shapes[i] = Shape(17 + i * 31);
            }
            return shapes[Random.Range(0, shapes.Length)];
        }

        /// <summary>Куски из точки: размер куска size, скорость speed.</summary>
        public static void Burst(Vector3 at, float size, int count, float speed, Vector3 up)
        {
            for (int i = 0; i < count; i++)
                Gore.Throw(at + Random.insideUnitSphere * size * 0.6f, (up * 0.6f + Random.insideUnitSphere).normalized * speed * Random.Range(0.5f, 1f) + Vector3.up * speed * 0.4f, size * Random.Range(0.45f, 1f), Gore.Bit.Stone);
        }

        static Transform Bone(Transform[] bones, string name)
        {
            if (bones == null || bones.Length == 0) return null;
            if (name != "") { name = name.Replace('_', '.'); for (int i = 0; i < bones.Length; i++) if (bones[i] != null && bones[i].name == name) return bones[i]; }
            return bones[Random.Range(0, bones.Length)];
        }

        /// <summary>Разорвать статую: органы, мышцы и кости вылетают оттуда, где они в теле, осколки скорлупы — отовсюду; фонтан крови, струи на стены вокруг, дымка.
        /// bloody — сколько крови, head — убит в голову (мозг и глаза обязательно).</summary>
        public static void Body(Transform[] bones, Vector3 c, float scale, int count, Vector3 push, float bloody = 1f, bool head = false, int real = 0)
        {
            if (real > 0) count = Mathf.RoundToInt(count * 0.62f);                         // вылетели и настоящие части модели — мелочи меньше
            Vector3 eye = Camera.main != null ? Camera.main.transform.position : c + Vector3.forward * 99f;
            float near = (c - eye).magnitude;
            if (near < 4.2f) for (int i = 0; i < (near < 2.4f ? 3 : near < 3.2f ? 2 : 1); i++) HeroVisor.Splat(Random.Range(0.07f, 0.20f) * (1.5f - near / 8f));      // брызнуло на стекло шлема
            float big = Mathf.Min(1f, Gore.Room * 0.30f / Mathf.Max(1f, Gore.Lying));      // уже много лежит — летит меньше
            count = Mathf.RoundToInt(count * (0.40f + 0.60f * big) * (0.5f + 0.5f * Mathf.Min(2f, Gore.Room / 260f)));
            foreach (Anatomy.Part part in Anatomy.Carve(count, head))
            {
                Transform at = Bone(bones, part.bone);
                Vector3 q = at != null ? at.position + new Vector3(Random.Range(-0.1f, 0.1f), Random.Range(-0.08f, 0.12f), Random.Range(-0.1f, 0.1f)) * scale : c + new Vector3(Random.Range(-0.25f, 0.25f), Random.Range(-0.4f, 0.5f), Random.Range(-0.25f, 0.25f)) * scale;
                Vector3 o = q - (c + Vector3.down * 0.15f);
                o = o.sqrMagnitude > 1e-6f ? o.normalized : Random.onUnitSphere;
                float s = Random.Range(1.6f, 5.8f), k = part.name == "guts" || part.name == "liver" ? 0.7f : 1f;      // тяжёлое летит ближе
                var v = new Vector3(o.x * s * k + push.x * k + Random.Range(-1.2f, 1.2f), o.y * s * 0.6f + push.y + Random.Range(2f, 6f) * k, o.z * s * k + push.z * k + Random.Range(-1.2f, 1.2f));
                Gore.Organ(part.name, part.soft, q + Vector3.up * 0.05f, v, Mathf.Pow(scale, 0.62f));
            }
            Gore.Spray(c, Vector3.up, 34f * bloody * scale, 6.5f, 1f, 0.055f, 1.2f);
            Gore.Spray(c, (push + Vector3.up * 2f).normalized, 22f * bloody * scale, 9f, 0.6f, 0.06f, 1.2f);
            for (int i = 0; i < 6; i++)
            {
                float a = Random.value * 6.28f;
                Gore.Behind(c, new Vector3(Mathf.Cos(a), Random.Range(-0.5f, 0.7f), Mathf.Sin(a)).normalized, (0.8f + 0.5f * Random.value) * scale * bloody, 6f);
            }
            Gore.Behind(c + Vector3.up * 0.1f, Vector3.down, (1.35f + 0.5f * Random.value) * scale * Mathf.Min(1.4f, bloody), 9f);
            for (int i = 0; i < (bloody < 0.7f ? 1 : 4); i++)
                Gore.Puff(c + new Vector3(Random.Range(-0.4f, 0.4f), Random.Range(-0.3f, 0.5f), Random.Range(-0.4f, 0.4f)) * scale, 0.45f * scale, 2.3f * scale, new Color(0.38f, 0.012f, 0.01f, 0.85f), Random.Range(0.55f, 0.95f), new Vector3(push.x * 0.3f + Random.Range(-1f, 1f), 0.8f, push.z * 0.3f + Random.Range(-1f, 1f)));
            Gore.Puff(c, 0.6f * scale, 2.6f * scale, new Color(0.62f, 0.58f, 0.54f, 0.4f), 0.9f, Vector3.up * 0.7f);
        }
    }

    public class ShardLife : MonoBehaviour
    {
        public float life = 4f;
        float age;
        Vector3 s0;

        void Start() { s0 = transform.localScale; }

        void Update()
        {
            age += Time.deltaTime;
            if (age > life - 0.8f) transform.localScale = s0 * Mathf.Clamp01((life - age) / 0.8f);
            if (age >= life) Destroy(gameObject);
        }
    }
}
