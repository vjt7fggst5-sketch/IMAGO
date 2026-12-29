using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Удар героя вниз по врагам.
    /// • В кого влетел сверху — прямое попадание: 40 урона + 3 за каждый метр падения, не больше 100 (Послушника плющит, Лучника сбивает на землю).
    /// • Приземлился — лёгкие в радиусе 3–5 м подлетают вверх (5 урона, в полёте беспомощны), тяжёлые получают половину прямого урона.
    /// • Держишь Ctrl после приземления — вторая волна дальше (как в ULTRAKILL): подбрасывает лёгких ещё на 3 м вокруг.
    /// Шкала: 20 = выстрел пистолета. С отскоками выходит около 35 урона в секунду — слабее любого оружия, зато бесплатно.
    /// </summary>
    [DefaultExecutionOrder(30)]
    public class HeroSlam : MonoBehaviour
    {
        public const float Direct = 40f, PerMeter = 3f, DirectMax = 100f, LightDamage = 5f;

        HeroMotor motor;
        readonly HashSet<Enemy> hit = new HashSet<Enemy>();
        bool was;
        float topY;

        void Start() { motor = GetComponent<HeroMotor>(); }

        void LateUpdate()
        {
            if (motor == null || motor.Flying) { was = false; return; }
            Vector3 p = transform.position;
            if (motor.Slamming)
            {
                if (!was) { hit.Clear(); topY = p.y; }
                was = true;
                Through(p, Mathf.Max(0f, topY - p.y));
            }
            var ev = motor.Events;
            if ((ev & HeroMotor.Ev.SlamLand) != 0) { if (!was) hit.Clear(); Through(p, motor.SlamHeight); Land(p, motor.SlamHeight); }
            if ((ev & HeroMotor.Ev.SlamWave) != 0) Wave(p, motor.SlamHeight);
            if (!motor.Slamming) was = false;
        }

        static float Power(float h) { return Mathf.Min(DirectMax, Direct + PerMeter * h); }

        // всё, сквозь что пролетел: один раз за удар
        void Through(Vector3 p, float h)
        {
            for (int i = Enemy.All.Count - 1; i >= 0; i--)
            {
                Enemy e = Enemy.All[i];
                if (e == null || e.dead || hit.Contains(e)) continue;
                Vector3 c = e.Center, d = c - (p + Vector3.up * 0.9f);
                float dy = Mathf.Abs(d.y);
                d.y = 0f;
                if (d.magnitude > e.radius + 0.75f || dy > e.height * 0.55f + 1.1f) continue;
                hit.Add(e);
                e.TakeHit(new Hit { amount = Power(h), point = new Vector3(p.x, c.y, p.z), dir = Vector3.down, kind = HitKind.Heavy, by = "slam" }, 1f, false);
                if (e.dead)
                {
                    // расплющило: кровь веером по полу
                    for (int k = 0; k < 7; k++) { float a = k * 0.9f; Gore.Spray(p + Vector3.up * 0.25f, new Vector3(Mathf.Cos(a), 0.25f, Mathf.Sin(a)), 6f, 8f, 0.3f, 0.05f, 1.2f); }
                    Snd.Play("squash", 1f, Random.Range(0.92f, 1.08f));
                }
                else e.Launch(0f, Vector3.zero);
            }
        }

        void Land(Vector3 p, float h)
        {
            float k = Mathf.Clamp01(h / 14f), r = 3f + 2f * k;
            Snd.Play("slamland", 0.8f + 0.2f * k, 1.05f - 0.15f * k);
            for (int i = Enemy.All.Count - 1; i >= 0; i--)
            {
                Enemy e = Enemy.All[i];
                if (e == null || e.dead || hit.Contains(e) || !Near(e, p, r)) continue;
                hit.Add(e);
                Vector3 away = e.transform.position - p; away.y = 0f;
                away = away.sqrMagnitude > 0.01f ? away.normalized : transform.forward;
                bool light = e is PawnAI;
                e.TakeHit(new Hit { amount = light ? LightDamage : Power(h) * 0.5f, point = e.Center, dir = away, kind = HitKind.Bullet, by = "slam" }, 1f, false);
                if (light && !e.dead) e.Launch(Mathf.Lerp(9.5f, 13f, k), away * 2.5f);
            }
        }

        void Wave(Vector3 p, float h)
        {
            float k = Mathf.Clamp01(h / 14f), r = 6f + 2f * k, sd = Random.value * 90f;
            Energy.Play(0.45f, (b, t) => b.Decal(p + Vector3.up * 0.08f, 1f + r / 0.86f * (t / 0.45f), EnergyBatch.Ring, t / 0.45f, EnergyFx.Rnd(sd), 1.1f, EnergyPal.Ember.a, EnergyPal.Ember.b, 0.7f, Vector3.up));
            Snd.Play("slamwave", 0.7f);
            for (int i = Enemy.All.Count - 1; i >= 0; i--)
            {
                Enemy e = Enemy.All[i];
                if (e == null || e.dead || !(e is PawnAI) || !Near(e, p, r)) continue;
                Vector3 away = e.transform.position - p; away.y = 0f;
                e.Launch(12f, away.sqrMagnitude > 0.01f ? away.normalized * 2f : Vector3.zero);
            }
        }

        // стоит на земле примерно на нашем уровне
        static bool Near(Enemy e, Vector3 p, float r)
        {
            if (e.Rising || e.flying) return false;
            Vector3 d = e.transform.position - p;
            if (d.y < -1.6f || d.y > 2f) return false;
            d.y = 0f;
            return d.magnitude < r + e.radius;
        }
    }
}
