using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>Попадания оружия героя: лучи по врагам и миру, взрывы, точка, приколотая к телу врага.</summary>
    public static class HeroAim
    {
        /// <summary>Куда попал: враг, сбиваемый снаряд или мир (в стене мага есть box).</summary>
        public struct Mark
        {
            public bool ok, weak, world;
            public float t, mult;
            public Vector3 p, n;
            public Enemy enemy;
            public Projectile shot;
            public Hitbox box;
            public Transform on;
        }

        static readonly RaycastHit[] buf = new RaycastHit[96];
        static readonly List<Mark> list = new List<Mark>();

        /// <summary>Мир на луче.</summary>
        public static bool World(Vector3 o, Vector3 d, float max, out Mark m, float r = 0f)
        {
            RaycastHit h;
            m = new Mark();
            bool hit = r > 0.01f ? Physics.SphereCast(o, r, d, out h, max, Layers.WorldMask, QueryTriggerInteraction.Ignore) : Physics.Raycast(o, d, out h, max, Layers.WorldMask, QueryTriggerInteraction.Ignore);
            if (!hit) return false;
            m = new Mark { ok = true, world = true, t = h.distance, p = h.point, n = h.normal, mult = 1f, box = h.collider.GetComponent<Hitbox>(), on = h.collider.transform };
            return true;
        }

        /// <summary>Все враги и сбиваемые снаряды на луче толщиной r, по порядку. Список общий — до следующего вызова. Голова важнее: задел её — значит, в голову.</summary>
        public static List<Mark> Enemies(Vector3 o, Vector3 d, float max, float r)
        {
            list.Clear();
            int n = r > 0.01f ? Physics.SphereCastNonAlloc(o, r, d, buf, max, 1 << Layers.Body, QueryTriggerInteraction.Ignore) : Physics.RaycastNonAlloc(o, d, buf, max, 1 << Layers.Body, QueryTriggerInteraction.Ignore);
            for (int i = 0; i < n; i++)
            {
                RaycastHit h = buf[i];
                var hb = h.collider.GetComponent<Hitbox>();
                if (hb == null || hb.owner == null) continue;
                var e = hb.owner as Enemy;
                var s = hb.owner as Projectile;
                if (e == null && s == null) continue;
                if (e != null && e.dead) continue;
                Vector3 p = h.distance <= 0f ? o : h.point;                                    // луч начался внутри
                var m = new Mark { ok = true, t = h.distance, p = p, n = h.distance <= 0f ? -d : h.normal, mult = hb.mult, weak = hb.weakPoint, enemy = e, shot = s, box = hb, on = h.collider.transform };
                int at = -1;
                for (int k = 0; k < list.Count; k++) if (e != null ? list[k].enemy == e : list[k].shot == s) { at = k; break; }
                if (at < 0) { list.Add(m); continue; }
                float gain = e != null ? 0.75f * Mathf.Max(1f, e.height / 3f) : 0f;
                Mark w = list[at];
                if (m.t - (m.weak ? gain : 0f) < w.t - (w.weak ? gain : 0f)) list[at] = m;
            }
            list.Sort((a, b) => a.t.CompareTo(b.t));
            return list;
        }

        /// <summary>Первое на луче: враг или мир. assist — насколько легче попасть (м).</summary>
        public static Mark Scan(Vector3 o, Vector3 d, float max, float assist)
        {
            Mark w;
            bool hit = World(o, d, max, out w);
            float far = hit ? w.t : max;
            List<Mark> l = Enemies(o, d, far, 0f);
            if (l.Count == 0 && assist > 0.01f) l = Enemies(o, d, far, assist);
            return l.Count > 0 ? l[0] : w;
        }

        /// <summary>Нанести урон тому, что нашёл Scan.</summary>
        public static void Strike(Mark m, float dmg, Vector3 d, HitKind kind, bool precise = false, string by = null)
        {
            if (m.t > 0.5f) City.Pass(m.p, d, m.t, dmg);
            if (m.world && m.box == null) City.Impact(m.p, m.n, dmg, kind != HitKind.Bullet, d);
            if (m.box != null) m.box.owner.TakeHit(new Hit { amount = dmg, point = m.p, dir = d, kind = kind, precise = precise, box = m.box, by = by }, m.mult, m.weak);
        }

        /// <summary>Взрыв: урон всем в радиусе, к краю слабеет до edge. weakOn — кому прямо в голову.</summary>
        public static int Blast(Vector3 p, float R, float dmg, float edge = 0.4f, Enemy skip = null, bool los = true, Enemy weakOn = null, string by = null)
        {
            int n = 0;
            City.Boom(p, R, dmg);
            HangCars.Boom(p, R, dmg);
            Limbs.Push(p, R * 1.2f, 4f + Mathf.Min(6f, dmg / 35f));
            for (int i = Enemy.All.Count - 1; i >= 0; i--)
            {
                if (i >= Enemy.All.Count) continue;
                Enemy e = Enemy.All[i];
                if (e == null || e.dead || e == skip) continue;
                Vector3 c = e.Center, v = c - p;
                float l = Mathf.Max(0f, v.magnitude - e.radius);
                if (l > R || (los && !Enemy.Clear(p + Vector3.up * 0.15f, c))) continue;
                Vector3 d = v.sqrMagnitude > 1e-6f ? v.normalized : Vector3.up;
                n++;
                e.TakeHit(new Hit { amount = dmg * (1f - (1f - edge) * l / R), point = c - d * e.radius, dir = d, kind = HitKind.Blast, blast = true, from = p, by = by }, 1f, e == weakOn);
            }
            for (int i = MageWall.Active.Count - 1; i >= 0; i--)
            {
                MageWall w = MageWall.Active[i];
                if (w != null && (w.transform.position - p).magnitude < R + 2f) w.TakeHit(new Hit { amount = dmg, point = w.transform.position, dir = Vector3.up, kind = HitKind.Blast }, 1f, false);
            }
            for (int i = Projectile.All.Count - 1; i >= 0; i--)
            {
                Projectile s = Projectile.All[i];
                if (s != null && s.shootHp > 0f && (s.transform.position - p).magnitude < R) s.TakeHit(new Hit { amount = 999f, point = s.transform.position, dir = Vector3.up, kind = HitKind.Blast }, 1f, false);
            }
            return n;
        }
    }

    /// <summary>Точка, приколотая к телу врага: едет вместе с костью (игла, диск, метка).</summary>
    public struct Pin
    {
        public Transform on;
        public Vector3 local;
        public Pin(Transform t, Vector3 world) { on = t; local = t != null ? t.InverseTransformPoint(world) : world; }
        public bool Alive { get { return on != null; } }
        public Vector3 At { get { return on != null ? on.TransformPoint(local) : local; } }
    }
}
