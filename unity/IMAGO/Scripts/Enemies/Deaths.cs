using System;
using System.Collections.Generic;
using UnityEngine;
using Random = UnityEngine.Random;

namespace Imago
{
    /// <summary>
    /// Своя смерть под каждое оружие. Коротко: мелкие умирают сразу или за треть секунды, крупные — не дольше шести десятых. Урон и соседей не трогает:
    /// враг уже мёртв (dead), лечилки уже выпали, здесь только то, как он падает. Hit.by — чем убит. Нет записи в книге, далеко или идёт обвал из многих тел —
    /// смерть обычная или без задержки. Куски — настоящие части модели (Limbs.cs). Те же числа, что в приложении (js/game/deaths.js).
    /// </summary>
    public static class Deaths
    {
        /// <summary>Как именно он сейчас умирает.</summary>
        public class Scene
        {
            public Hit h;
            public Vector3 d, p;                 // куда бьёт (по земле); куда попали
            public float far, t, k, dt, T, r, j, s, z, y;
            public bool big, head, half, neck;
            public Way way;
            public List<Spot> spots;
            public float[] legs;
        }
        public struct Spot { public Vector3 p, d; }

        /// <summary>small, large — сколько длится у мелкого и у крупного; stand — только стоя; pick — выбрать другую по месту.</summary>
        public class Way
        {
            public float small, large;
            public bool stand;
            public Func<Enemy, Scene, string> pick;
            public Action<Enemy, Scene> start, step, end;
        }

        static readonly EnergyPal Amber = new EnergyPal(1f, 0.95f, 0.72f, 1f, 0.50f, 0.08f), Violet = new EnergyPal(1f, 0.84f, 1f, 0.78f, 0.14f, 0.95f);
        static readonly Color Steam = new Color(0.74f, 0.70f, 0.67f), Dust = new Color(0.66f, 0.62f, 0.58f), Red = new Color(0.42f, 0.014f, 0.012f), White = new Color(0.5f, 0.10f, 0.09f);
        const int Spine = LimbData.Spine;
        static readonly int[] Arms = { 0, 1 }, Legs = { 2, 3 }, Wings = { 4, 5 }, Six = { 0, 1, 2, 3, 4, 5 };
        static readonly string[] Shells = { "shell1", "shell2", "shell3" };

        static float R(float a, float b) { return Random.Range(a, b); }
        static float S1 { get { return Random.value * 2f - 1f; } }
        static Vector3 S3 { get { return new Vector3(S1, S1, S1); } }
        static Color A(Color c, float a) { c.a = a; return c; }
        static float Smooth(float x) { x = Mathf.Clamp01(x); return x * x * (3f - 2f * x); }
        static Vector3 V(float x, float y, float z) { return new Vector3(x, y, z); }
        static readonly Vector3 Up = Vector3.up;

        // ---------------------------------------------------------------- из чего складываются смерти

        static float[] Seg(Enemy e) { return e.limb.K.limbs[Spine].seg; }
        static float Len(Enemy e, int id) { return e.limb.K.limbs[id].s1; }
        static bool Has(Enemy e, int id) { return e.limb.K.Has(id); }
        static bool Whole(Enemy e, int id) { LimbSpan q = e.limb.lim[id]; return !q.Empty && q.hi > LimbData.Far; }
        static float Neck(Enemy e) { float[] q = Seg(e); return q[2] + (q[3] - q[2]) * 0.62f; }
        static float Scale(Enemy e) { return e.limb.scale; }
        static Vector3 At(Enemy e, int id, float s) { Vector3 d; float r; return Limbs.At(e.limb, id, s, out d, out r); }
        /// <summary>Ось, вокруг которой тело валится в сторону d.</summary>
        static Vector3 Tip(Vector3 d) { d.y = 0f; d = d.sqrMagnitude > 1e-6f ? d.normalized : Vector3.forward; return new Vector3(d.z, 0f, -d.x); }
        static void Say(string n, Enemy e, float v = 1f, float p = 1f) { Snd.At(n, e.Center, v, p * R(0.94f, 1.06f) / Mathf.Sqrt(Scale(e)), 0.04f); }
        static LimbSpan[] Copy(Enemy e) { return (LimbSpan[])e.limb.lim.Clone(); }
        static LimbSpan Piece(float lo, float hi, float at) { return new LimbSpan { lo = lo, hi = hi, crack = 0.5f, at = at }; }
        static void Set(Enemy e, int id, float hi) { LimbSpan q = e.limb.lim[id]; q.hi = hi; q.at = hi; q.crack = 0.5f; e.limb.lim[id] = q; e.limb.dirty = true; }
        static void Bodies(Enemy e, float scale, int n, Vector3 push, float bloody, bool head) { Shatter.Body(e.bones, e.Center, scale, n, push, bloody, head, 1); }

        /// <summary>Мраморная крошка: n осколков из точки p в сторону d.</summary>
        static void Chips(Vector3 p, Vector3 d, int n, float v = 3f, float r = 0.12f, float k = 1f)
        {
            for (int i = 0; i < n; i++) Gore.Throw(p + S3 * r, V(d.x * v + S1 * v * 0.6f, d.y * v + R(0.3f, 1f) * v * 0.6f, d.z * v + S1 * v * 0.6f), R(0.04f, 0.12f) * k, Gore.Bit.Stone);
        }

        /// <summary>На каком месте хребта пришлось попадание: там и разойдётся.</summary>
        static float Height(Enemy e, Vector3 p)
        {
            float[] q = Seg(e);
            float a = q[0] * 0.82f, b = q[1] * 1.06f, m = 1e9f, s = a;
            for (int i = 0; i <= 8; i++)
            {
                float x = a + (b - a) * i / 8f, l = Mathf.Abs(At(e, Spine, x).y - p.y);
                if (l < m) { m = l; s = x; }
            }
            return Mathf.Clamp(s + S1 * 0.03f * Scale(e), a, b);
        }

        /// <summary>Трещины на части: место и сила.</summary>
        static void Crack(Enemy e, int id, float s, float k)
        {
            LimbSpan q = e.limb.lim[id];
            if (q.Empty) return;
            q.at = Mathf.Min(s, q.hi); q.crack = Mathf.Max(q.hi < LimbData.Far ? 0.5f : 0f, k);
            e.limb.lim[id] = q; e.limb.dirty = true;
        }
        static void CrackAll(Enemy e, float k)
        {
            Crack(e, Spine, Seg(e)[1], k);
            foreach (int id in Six) if (Has(e, id)) Crack(e, id, Len(e, id) * 0.45f, k);
        }

        /// <summary>Тело, как есть, валится: v — куда несёт, d — куда опрокидывается, w — как сильно.</summary>
        static Limbs.Chunk Limp(Enemy e, Vector3 v, Vector3 d, float w = 1.4f)
        {
            Limbs.Chunk P = Limbs.Fling(e.limb, Copy(e), v, w, Tip(d));
            if (P != null && e.height > 4f) P.onHit = (p, u) => { Thud(p, 1.5f); return true; };
            return P;
        }
        static void Thud(Vector3 p, float k)
        {
            for (int i = 0; i < 7; i++)
            {
                float a = i * 0.9f, x = Mathf.Cos(a), z = Mathf.Sin(a);
                Gore.Puff(p + V(x * 0.5f * k, 0.1f, z * 0.5f * k), 0.25f * k, 1.5f * k, A(Dust, 0.5f), R(0.5f, 0.8f), V(x * 1.6f, 0.4f, z * 1.6f));
            }
            Snd.At("bodyfall", p, 0.95f, 0.85f / Mathf.Sqrt(k));
            if (Enemy.Hero == null) return;
            float l = (Enemy.HeroFeet - p).magnitude;
            if (l < 18f) Enemy.Hero.AddShake(0.24f * k * (1f - l / 18f));
        }

        static void Fountain(Enemy e, float s, float next, float big) { e.limb.wounds.Add(new Wound { id = Spine, s = s, next = next, big = big }); }

        /// <summary>Голову разнесло.</summary>
        static void Pop(Enemy e, Vector3 d)
        {
            if (!Whole(e, Spine)) return;
            float s = Neck(e), k = Scale(e);
            Vector3 c = At(e, Spine, s) + Up * (0.16f * k);
            Set(e, Spine, s);
            Fountain(e, s, 0.25f, 0.8f * k);
            string[] bits = { "brain", "eye", "eye", Shells[0], Shells[1], Shells[2] };
            for (int i = 0; i < bits.Length; i++) Gore.Organ(bits[i], i < 3, c, V(d.x * R(2f, 6f) + S1 * 2f, R(1.5f, 4.5f), d.z * R(2f, 6f) + S1 * 2f), 0.85f * Mathf.Pow(k, 0.6f));
            Chips(c, d, 9, 4f, 0.12f * k, k);
            Gore.Spray(c, d, 26f, 9f, 0.4f, 0.05f, 1.2f);
            Gore.Spray(c, Up, 14f, 5f, 0.6f, 0.045f);
            Gore.Puff(c, 0.16f * k, 1.1f * k, A(Red, 0.85f), 0.45f, V(d.x * 2f, 0.6f, d.z * 2f));
        }

        /// <summary>Голову срезало: летит сама по себе, из шеи бьёт.</summary>
        static Limbs.Chunk Behead(Enemy e, Vector3 v, float w = 7f, bool blood = true)
        {
            if (!Whole(e, Spine)) return null;
            float s = Neck(e);
            LimbSpan[] f = LimbSpan.All(LimbSpan.Nothing);
            f[Spine] = Piece(s, e.limb.lim[Spine].hi, s);
            Limbs.Chunk P = Limbs.Fling(e.limb, f, v, w, Vector3.zero);
            Set(e, Spine, s);
            if (blood) Fountain(e, s, 0.1f, 1.1f * Scale(e));
            return P;
        }

        /// <summary>Отделить руку, ногу или крыло на месте s.</summary>
        static void Off(Enemy e, int id, float s, Vector3 v, float w = 6f)
        {
            if (!Has(e, id) || !Whole(e, id)) return;
            LimbSpan[] f = LimbSpan.All(LimbSpan.Nothing);
            f[id] = Piece(s, e.limb.lim[id].hi, s);
            Limbs.Fling(e.limb, f, v, w, Vector3.zero);
            Set(e, id, s);
        }

        /// <summary>Низ и верх врозь по месту s.</summary>
        static void Parted(Enemy e, float s, out LimbSpan[] lo, out LimbSpan[] up)
        {
            lo = Copy(e); up = Copy(e);
            LimbSpan q = e.limb.lim[Spine];
            lo[Spine] = Piece(q.lo, s, s); up[Spine] = Piece(s, q.hi, s);
            lo[0] = lo[1] = lo[4] = lo[5] = LimbSpan.Nothing;
            up[2] = up[3] = LimbSpan.Nothing;
        }

        /// <summary>Осыпаться на настоящие куски; возвращает их, чтобы раскалить или поджечь.</summary>
        static List<Limbs.Chunk> Crumble(Enemy e, Scene S, bool aim, Limbs.Fate f)
        {
            int id = -1, seg = 0; float at = 0f;
            if (aim) e.HitLimb(S.h, out id, out seg, out at);
            return Limbs.Crumble(e.limb, f, e.HeadKill, id, seg, at);
        }
        static Limbs.Fate Fate(int n, float waist, float neck, float part, float pow, Vector3 push, float up = 1f, float w = 1f)
        { return new Limbs.Fate { n = n, waist = waist, neck = neck, part = part, pow = pow, push = push, low = 1f - up, calm = 1f - w }; }
        static void Glow(Limbs.Chunk P, float k, float rate) { if (P != null) { P.born = k; P.hot = rate; } }

        static void Kneel(Enemy e) { if (!e.low && e.Pose != null && e.KneeClip != null) e.Pose.Play(e.KneeClip, 0.07f, 1.25f, true); }
        /// <summary>Застыл на месте, как был.</summary>
        static void Freeze(Enemy e) { if (e.Pose != null) e.Pose.enabled = false; }
        static void Jolt(Enemy e, Vector3 at, Vector3 dir, float deg) { if (e.lively != null) e.lively.Hit(at, dir, deg); }

        /// <summary>Точки на теле: для игл, разрядов, пара.</summary>
        static List<Spot> Spots(Enemy e, int n)
        {
            var L = new List<Spot>();
            for (int i = 0; i < n * 3 && L.Count < n; i++)
            {
                int id = i % 5 < 2 ? Spine : Random.Range(0, 6);
                if (!Has(e, id)) continue;
                LimbSpan q = e.limb.lim[id];
                float hi = Mathf.Min(q.hi, id == Spine ? Seg(e)[3] : Len(e, id) * 0.95f);
                if (q.Empty || hi < 0.1f) continue;
                Vector3 d; float r;
                Vector3 p = Limbs.At(e.limb, id, R(0.08f, 0.98f) * hi, out d, out r), u = Vector3.Cross(d, Random.onUnitSphere);
                u = u.sqrMagnitude > 1e-6f ? u.normalized : Up;
                L.Add(new Spot { p = p + u * (r * 0.8f), d = u });
            }
            return L;
        }

        static void Needles(EnergyBatch b, List<Spot> L, float t, float s, float z)
        {
            for (int i = 0; i < L.Count; i++)
            {
                float k = Smooth((t - 0.10f * EnergyFx.Rnd(s + i)) / 0.10f), l = (0.38f + 0.36f * EnergyFx.Rnd(s + i * 3f)) * z * k;
                if (k <= 0f) continue;
                b.Spark(L[i].p + L[i].d * l, L[i].d, l, 0.030f * z, 0.05f, Amber, 1.6f);
                b.Sprite(L[i].p, 0.20f * z, EnergyBatch.Glow, 0f, 0f, 0.8f * k, Amber.a, Amber.b);
            }
        }
        static void Arcs(EnergyBatch b, List<Spot> L, float seed, float z)
        {
            for (int i = 0; i + 1 < L.Count; i += 2)
            {
                b.Ribbon(EnergyFx.BoltPath(L[i].p, L[i + 1].p + L[i + 1].d * 0.12f, seed + i, 0.30f, 3), q => 0.055f * z, EnergyBatch.Bolt, 0.1f, i * 0.2f, 1.1f, Violet.a, Violet.b);
                b.Sprite(L[i].p, 0.34f * z, EnergyBatch.Glow, 0f, 0f, 0.7f, Violet.a, Violet.b);
            }
        }

        /// <summary>Тело влетело в стену: пятно по его росту, крошка, хруст.</summary>
        static void Splat(Vector3 p, Vector3 d, float k, bool heavy)
        {
            RaycastHit w;
            if (!Physics.Raycast(p - d * 0.5f, d, out w, 1.4f, Layers.WorldMask, QueryTriggerInteraction.Ignore) || Mathf.Abs(w.normal.y) > 0.55f) { if (heavy) Thud(p, 1.5f); return; }
            Vector3 n = w.normal, q = w.point, r = Vector3.Cross(Up, n).normalized;
            Gore.Mark(q, n, 1.05f * k);
            float[] x = { 0f, 0.55f, -0.55f, 0.22f, -0.24f }, y = { 0.62f, 0.18f, 0.12f, -0.6f, -0.62f }, s = { 0.42f, 0.5f, 0.5f, 0.55f, 0.55f };
            for (int i = 0; i < 5; i++) Gore.Mark(q + r * ((x[i] + S1 * 0.08f) * k) + Up * ((y[i] + S1 * 0.08f) * k), n, s[i] * k, Gore.Spot.Blood, 0.02f, 1.2f);
            Gore.Spray(q, n, 16f, 5f, 0.7f, 0.045f);
            Chips(q + n * 0.1f, n, 6);
            Gore.Puff(q, 0.3f, 1.6f * k, A(Dust, 0.5f), 0.6f, n);
            Snd.At("squash", q, 0.8f, R(0.85f, 1f));
            if (heavy) Thud(q, 1.4f);
        }

        /// <summary>Кусок горит полторы секунды: язычки и чёрный дым.</summary>
        static void Burn(Limbs.Chunk P)
        {
            float s = Random.value * 90f, sm = 0f;
            Energy.Play(1.7f, (b, t) =>
            {
                if (P.ash > 0f) return;
                EnergyFx.Fire(b, P.c + Up * 0.05f, t, 1.7f, s, 5, 0.22f + 0.10f * P.reach, EnergyPal.Ember, 0.9f, 0.8f * (1f - t / 1.8f));
                if (t > sm) { sm = t + 0.16f; Gore.Puff(P.c, 0.12f, 0.8f, new Color(0.15f, 0.13f, 0.12f, 0.4f), 0.9f, Up * 1.2f); }
            });
        }

        static void Organs(string[] name, int soft, int n, Vector3 c, float spread, Vector3 v, float k, float jx, float y0, float y1)
        {
            for (int i = 0; i < n && i < name.Length; i++) Gore.Organ(name[i], (soft >> i & 1) != 0, c + S3 * spread, V(v.x + S1 * jx, v.y + R(y0, y1), v.z + S1 * jx), Mathf.Pow(k, 0.62f));
        }

        // ---------------------------------------------------------------- книга смертей

        static Dictionary<string, Way> book;
        public static Dictionary<string, Way> Book { get { if (book == null) book = Write(); return book; } }

        static Dictionary<string, Way> Write()
        {
            var B = new Dictionary<string, Way>();
            // пистолет: дыра во лбу, голова лопается, тело валится целым
            B["sokol"] = new Way
            {
                large = 0.42f,
                start = (e, S) => { if (S.head && S.big) Crack(e, Spine, Seg(e)[3], 1f); if (!S.head) Crack(e, Spine, Height(e, S.p), 0.55f); if (S.big) Kneel(e); },
                step = (e, S) => { if (S.head && S.t > 0.12f && !S.half) { S.half = true; Pop(e, S.h.dir); Say("headshot", e, 0.8f, 0.9f); } },
                end = (e, S) =>
                {
                    if (S.head) Pop(e, S.h.dir);
                    Limbs.Chunk P = Limp(e, S.d * (S.big ? 0.9f : 2.4f) + Up * (S.big ? 0.2f : 0.9f), S.d, S.big ? 1f : 2.4f);
                    if (!S.head) { Limbs.Bleed(P, S.p, S.h.dir, 0.10f); Gore.Spray(S.p, S.h.dir, 16f, 7f, 0.4f, 0.05f, 1.2f); }
                    Chips(S.head ? At(e, Spine, Neck(e)) : S.p, S.d, S.big ? 6 : 4, 2.5f);
                }
            };
            // игломёт: иглы прорастают изнутри, статуя застыла — и осыпалась
            B["igla"] = new Way
            {
                small = 0.24f, large = 0.36f,
                start = (e, S) =>
                {
                    Freeze(e);
                    S.spots = Spots(e, S.big ? 24 : 15);
                    float z = Scale(e), s = Random.value * 90f;
                    List<Spot> L = S.spots;
                    Say("stonecrack", e, 0.7f, 1.2f);
                    Energy.Attach(e, (b, t) => { if (e.dying == S) Needles(b, L, t, s, z); });
                },
                step = (e, S) => CrackAll(e, Smooth(S.k * 1.5f)),
                end = (e, S) =>
                {
                    float k = Scale(e);
                    for (int i = 0; i < S.spots.Count && i < 9; i++) Fx.Sparks(S.spots[i].p, S.spots[i].d, new Color(1f, 0.5f, 0.08f, 1f), 3, 6f);
                    Crumble(e, S, false, Fate(S.big ? 6 : 3, 0.9f, 0.4f, 0.7f, 0.45f, S.d * 0.6f, 0.25f, 0.5f));
                    Bodies(e, k, S.big ? 14 : 5, Up * 0.5f, 0.5f, S.head);
                    Chips(e.Center, Up, S.big ? 12 : 6, 2.4f, 0.3f * k, k);
                    Say("shatter", e, S.big ? 0.7f : 0.45f, 1.15f);
                }
            };
            // электропистолет: выгибает и трясёт, в трещинах разряды, мрамор лопается по швам
            B["razryad"] = new Way
            {
                small = 0.22f, large = 0.40f,
                start = (e, S) =>
                {
                    e.Shiver(9f);
                    float s = Random.value * 90f, z = Scale(e);
                    int n = S.big ? 5 : 3, f0 = -1;
                    var L = new List<Spot>();
                    Energy.Attach(e, (b, t) => { if (e.dying != S) return; int f = Mathf.FloorToInt(t * 22f); if (f != f0) { f0 = f; L = Spots(e, n * 2); } Arcs(b, L, s + f, z); });
                    Say("zaphit", e, 0.8f, 0.9f);
                },
                step = (e, S) => { if ((S.j -= S.dt) <= 0f) { S.j = 0.055f; Jolt(e, At(e, Spine, Seg(e)[1]), V(S1, 0.5f, S1).normalized, S.big ? 13f : 18f); } CrackAll(e, Smooth(S.k * 1.2f)); },
                end = (e, S) =>
                {
                    Vector3 c = e.Center; float k = Scale(e);
                    for (int i = 0; i < 3; i++) Gore.Puff(c + S3 * (0.3f * k), 0.2f, 1.3f * k, A(Steam, 0.35f), R(0.6f, 1f), Up * 1.1f);
                    Fx.Sparks(c, Up, new Color(0.78f, 0.14f, 0.95f, 1f), S.big ? 16 : 9, 7f);
                    Crumble(e, S, false, Fate(S.big ? 7 : 4, 1f, 0.8f, 0.85f, 0.75f, Up * 0.4f, 0.7f));
                    Bodies(e, k, S.big ? 18 : 7, Up, 0.7f, S.head);
                }
            };
            // дробовик: в упор сносит всё выше пояса, ноги делают шаг и падают; издали — отбрасывает
            B["zalp"] = new Way
            {
                small = 0.40f, large = 0.46f, stand = true,
                pick = (e, S) => S.far > 8.5f ? "otlet" : null,
                start = (e, S) =>
                {
                    Vector3 d = S.h.dir;
                    float s = Seg(e)[0] * R(0.88f, 1.08f), k = Scale(e);
                    int a = Random.Range(0, 2);
                    for (int i = 0; i < (S.big ? 2 : 1); i++) { int id = (a + i) % 2; Off(e, id, Len(e, id) * R(0.14f, 0.34f), V(d.x * R(4f, 7f) + S1 * 2f, R(2.2f, 4.2f), d.z * R(4f, 7f) + S1 * 2f), 9f); }
                    if (S.big && Random.value < 0.6f) Behead(e, V(d.x * 5f + S1, R(3f, 5f), d.z * 5f + S1), 9f);
                    Bodies(e, k * 1.1f, S.big ? 24 : 10, d * 6f, S.big ? 1.6f : 1.1f, S.head);
                    LimbSpan[] lo, up;
                    Parted(e, s, out lo, out up);
                    e.limb.lim = lo; e.limb.dirty = true;
                    e.limb.wounds.Clear();
                    Fountain(e, s, 0.05f, 1.2f * k);
                    if (S.T > 0f) { if (S.big) Kneel(e); else e.RunOn(); }
                },
                step = (e, S) => { if (!S.big) e.Walk(e.transform.forward * (1.9f * (1f - S.k) * S.dt)); },
                end = (e, S) => { Vector3 f = e.transform.forward; Limp(e, S.big ? S.d * 0.8f : S.T > 0f ? f * 0.7f : S.d * 2f, S.big || S.T <= 0f ? S.d : f, S.T > 0f ? 1.3f : 2.5f); }
            };
            B["otlet"] = new Way
            {
                end = (e, S) =>
                {
                    Limbs.Bleed(Limp(e, S.d * (S.big ? 2.6f : 5f) + Up * (S.big ? 0.8f : 1.9f), S.d, S.big ? 1.8f : 4f), S.p, S.h.dir, 0.14f);
                    Chips(S.p, S.d, 7, 3.5f); Gore.Spray(S.p, S.h.dir, 22f, 9f, 0.4f, 0.05f, 1.2f); Say("gib", e, 0.7f);
                }
            };
            // дробовик с меткой: грудь вылетает через спину, остальное падает там, где стояло
            B["metka"] = new Way
            {
                end = (e, S) =>
                {
                    Vector3 d = S.h.dir, c = At(e, Spine, Seg(e)[1]);
                    float s = Seg(e)[0] * 0.95f, k = Scale(e), n = Neck(e) - 0.04f * k;
                    string[] L = { "heart", "lungL", "lungR", "ribs", "ribs", "spine", "meat1", "muscleB" };
                    for (int i = 0; i < (S.big ? 8 : 5); i++) Gore.Organ(L[i], i < 3 || i > 5, c, V(d.x * R(5f, 11f) + S1 * 1.6f, d.y * 5f + R(0.8f, 4f), d.z * R(5f, 11f) + S1 * 1.6f), Mathf.Pow(k, 0.62f));
                    Gore.Spray(c, d, S.big ? 60f : 36f, 13f, 0.26f, 0.06f, 1.3f); Gore.Spray(c, d, 18f, 7f, 0.55f, 0.05f, 1.2f);
                    for (int i = 0; i < 4; i++) Gore.Behind(c, (d + S3 * 0.22f).normalized, R(0.5f, 1f) * k, 8f);
                    Gore.Puff(c, 0.3f * k, 1.9f * k, A(Red, 0.85f), 0.7f, d * 3f);
                    Chips(c, d, 10, 6f, 0.2f * k, k);
                    for (int i = 0; i < (S.big ? 2 : 1); i++) Off(e, i, Len(e, i) * 0.16f, V(d.x * 0.8f + S1, R(0.5f, 1.6f), d.z * 0.8f + S1), 3f);
                    if (Whole(e, Spine)) { LimbSpan[] f = LimbSpan.All(LimbSpan.Nothing); f[Spine] = Piece(n, e.limb.lim[Spine].hi, n); Limbs.Fling(e.limb, f, d * 0.7f + Up, 3f, Vector3.zero); }
                    LimbSpan[] lo, up;
                    Parted(e, s, out lo, out up);
                    e.limb.lim = lo;
                    Limp(e, S.d * 1.4f, S.d, 1.6f);
                    Bodies(e, k, S.big ? 8 : 3, d * 3f, 0.6f, false);
                    Say("gib", e, 1f, 0.9f);
                }
            };
            // дробовик с тяжёлой пулей: пробило насквозь, тело сломалось по дыре
            B["serdechnik"] = new Way
            {
                large = 0.20f,
                start = (e, S) =>
                {
                    S.s = Height(e, S.p);
                    Crack(e, Spine, S.s, 1f);
                    Vector3 p = At(e, Spine, S.s);
                    Gore.Spray(p, S.h.dir, 30f, 12f, 0.22f, 0.06f, 1.3f); Gore.Spray(p, -S.h.dir, 12f, 5f, 0.4f, 0.045f); Gore.Behind(p, S.h.dir, Scale(e), 9f);
                },
                step = (e, S) => { if (Random.value < S.dt * 60f) { Vector3 p = At(e, Spine, S.s); Gore.Spray(p, S.h.dir, 3f, 8f, 0.2f, 0.05f); Gore.Spray(p, -S.h.dir, 2f, 5f, 0.25f, 0.045f); } },
                end = (e, S) =>
                {
                    LimbSpan[] lo, up;
                    Parted(e, S.s, out lo, out up);
                    float k = S.big ? 0.62f : 1f;
                    Limbs.Fling(e.limb, up, S.d * (8f * k) + Up * (2.6f * k), 6.5f * k, Tip(S.d));
                    Limbs.Fling(e.limb, lo, S.d * 0.9f, 1.2f, Tip(S.d));
                    Bodies(e, Scale(e), S.big ? 14 : 6, S.h.dir * 5f, 0.6f, S.head);
                    Say("gib", e);
                }
            };
            // пулемёт: пули срывают мрамор, падает голое мясо
            B["shkval"] = new Way
            {
                small = 0.17f, large = 0.42f,
                start = (e, S) => { if (S.big) Kneel(e); },
                step = (e, S) =>
                {
                    if ((S.j -= S.dt) <= 0f)
                    {
                        S.j = 0.045f;
                        List<Spot> q = Spots(e, 1);
                        Vector3 d = S.h.dir;
                        if (q.Count > 0) { Gore.Spray(q[0].p, d, 4f, 7f, 0.4f, 0.045f, 1.1f); Chips(q[0].p, -d, 2, 3.2f, 0.08f, Scale(e)); }
                        Jolt(e, q.Count > 0 ? q[0].p : S.p, (d + V(S1, 0f, S1) * 0.7f).normalized, S.big ? 6f : 12f);
                    }
                    CrackAll(e, Smooth(S.k * 1.3f));
                },
                end = (e, S) =>
                {
                    float k = Scale(e);
                    CrackAll(e, 1f);
                    for (int i = 0; i < (S.big ? 7 : 3); i++) Gore.Organ(Shells[i % 3], false, e.Center + S3 * (0.35f * k), V(S.d.x * 2f + S1 * 2.4f, R(1f, 3.4f), S.d.z * 2f + S1 * 2.4f), Mathf.Pow(k, 0.62f));
                    Chips(e.Center, S.d, S.big ? 12 : 6, 3f, 0.35f * k, k);
                    Limbs.Bleed(Limp(e, S.d * (S.big ? 1.2f : 2.8f) + Up * 0.5f, S.d, 1.8f), S.p, S.h.dir, 0.10f);
                    Gore.Puff(e.Center, 0.4f * k, 1.8f * k, A(White, 0.5f), 0.6f, S.d * 1.2f);
                    Say("gib", e, 0.6f, 1.1f);
                }
            };
            // тяжёлый пулемёт и выброс пара: уносит; ударился о стену — на ней остаётся пятно
            B["zhernova"] = new Way
            {
                end = (e, S) =>
                {
                    bool giant = e.height > 4f;
                    float v = S.big ? giant ? 5f : 8f : 15f, k = Scale(e);
                    int i = Random.Range(0, 2);
                    if (!Has(e, i) || !Whole(e, i)) i = 1 - i;
                    Off(e, i, Len(e, i) * R(0.2f, 0.6f), V(S.d.x * v * 0.5f + S1 * 3f, R(3f, 5f), S.d.z * v * 0.5f + S1 * 3f), 9f);
                    Limbs.Chunk P = Limp(e, S.d * v + Up * (S.big ? 1.6f : 2.6f), S.d, S.big ? 2.2f : 4.5f);
                    Limbs.Bleed(P, S.p, S.h.dir, 0.14f);
                    Vector3 d = S.d;
                    if (P != null) P.onHit = (p, u) => { Splat(p, d, k, giant); return true; };
                    Gore.Spray(S.p, S.h.dir, S.big ? 34f : 20f, 10f, 0.4f, 0.055f, 1.2f); Chips(S.p, S.d, 7, 4f);
                    Gore.Puff(S.p, 0.25f, 1.5f * k, A(Red, 0.75f), 0.5f, S.d * 3f);
                    Say("gib", e, 0.8f, 0.95f);
                }
            };
            // ракетница: в трещинах огонь, тело рвёт изнутри
            B["roy"] = new Way
            {
                large = 0.28f,
                start = (e, S) => { e.hot = 0.01f; },
                step = (e, S) => { e.hot = Smooth(S.k); CrackAll(e, Smooth(S.k * 1.3f)); Jolt(e, e.Center, V(S1, 0.3f, S1), 5f); },
                end = (e, S) =>
                {
                    Vector3 c = e.Center; float s = Random.value * 90f, k = Scale(e), r = 0.75f * k;
                    e.hot = 0f;
                    Energy.Play(0.55f, (b, t) => EnergyFx.Burst(b, c, Up, t, r, s, EnergyPal.Ember));
                    foreach (Limbs.Chunk P in Crumble(e, S, true, Fate(S.big ? 6 : 3, 1f, 0.6f, 0.7f, 1.35f, S.d * 2.5f))) Glow(P, S.big ? 0.85f : 0.6f, 0.65f);
                    Bodies(e, k * 1.1f, S.big ? 26 : 9, S.d * 2f + Up * 1.5f, S.big ? 1.6f : 0.9f, S.head);
                    Snd.At("popblast", c, 0.7f, 0.8f); Say("gib", e, 0.8f);
                    if (S.big && Enemy.Hero != null) Enemy.Hero.AddShake(0.15f);
                }
            };
            // дискомёт: распилен поперёк, половины разъезжаются по срезу
            B["pila"] = new Way
            {
                pick = (e, S) => S.h.box != null && S.h.box.weakPoint ? "golova" : null,
                end = (e, S) =>
                {
                    float s = Height(e, S.p), k = Scale(e), q = Random.value < 0.5f ? 1f : -1f, big = S.big ? 0.8f : 1f;
                    Vector3 x = At(e, Spine, s), r = Vector3.Cross(Up, S.d).normalized;
                    LimbSpan[] lo, up;
                    Parted(e, s, out lo, out up);
                    Limbs.Fling(e.limb, up, S.d * (1.5f * big) + r * (1.4f * q * big) + Up * 0.9f, 1.9f, Tip(S.d + r * (0.8f * q)));
                    Limbs.Fling(e.limb, lo, r * (-0.4f * q), 0.9f, Tip(-S.d - r * (0.6f * q)));
                    Vector3[] u = { r, -r, S.d };
                    for (int i = 0; i < 3; i++) Gore.Spray(x, u[i] + Up * 0.12f, S.big ? 16f : 10f, 8.5f, 0.16f, 0.05f, 1.3f);
                    Gore.Spray(x, Up, S.big ? 14f : 8f, 4.5f, 0.4f, 0.045f); Gore.Behind(x, S.d, 0.8f * k, 6f);
                    Organs(new[] { "guts", "gut", "stomach", "liver" }, 15, S.big ? 4 : 2, x, 0f, S.d * 1.6f, k, 1.4f, 0.6f, 2.2f);
                    Chips(x, S.d, 6, 3.4f); Say("gib", e, 0.75f, 1.12f);
                }
            };
            B["golova"] = new Way
            {
                large = 0.25f,
                start = (e, S) => { Behead(e, V(S.d.x * 2.4f + S1, R(3f, 4.4f), S.d.z * 2.4f + S1)); if (S.big) Kneel(e); },
                end = (e, S) => { Limp(e, S.d * (S.big ? 0.8f : 1.6f), S.d, 1.4f); Say("gib", e, 0.6f, 1.15f); }
            };
            // дискомёт с отскоком: голову срезало, тело ещё пробегает пару шагов, из шеи фонтан
            B["rikoshet"] = new Way
            {
                small = 0.60f, large = 0.55f, stand = true,
                start = (e, S) => { Behead(e, V(S.d.x * 2.6f + S1 * 1.2f, R(3.6f, 5f), S.d.z * 2.6f + S1 * 1.2f), 8f); Say("gib", e, 0.6f, 1.15f); if (S.T > 0f && !S.big) e.RunOn(); },
                step = (e, S) =>
                {
                    if (S.big) { if (S.t > 0.12f && !S.half) { S.half = true; Kneel(e); } return; }
                    e.transform.Rotate(0f, Mathf.Sin(S.t * 9f + S.r) * 126f * S.dt, 0f);
                    e.Walk(e.transform.forward * (3.6f * (1f - 0.7f * S.k) * S.dt));
                },
                end = (e, S) => { Vector3 f = S.T > 0f && !S.big ? e.transform.forward : S.d; Limp(e, f * (S.big ? 0.8f : 2f), f, S.big ? 1.1f : 2.2f); }
            };
            // большая пила: затягивает ногами вниз и стачивает
            B["melnica"] = new Way
            {
                small = 0.34f, large = 0.56f, stand = true,
                pick = (e, S) => S.h.kind != HitKind.Saw || !Whole(e, 2) || !Whole(e, 3) ? "pila" : null,
                start = (e, S) => { S.legs = new[] { Len(e, 2), Len(e, 3) }; Say("sawbite", e, 1f, 0.8f); },
                step = (e, S) =>
                {
                    Grind(e, S, 1.02f - 0.92f * Smooth(S.k));
                    Jolt(e, e.Center, V(S1, 0.2f, S1), S.big ? 3f : 6f);
                    e.Sink(S.dt * 2.5f);
                    if ((S.j -= S.dt) > 0f) return;
                    S.j = 0.035f;
                    float a = Random.value * 6.283f;
                    Vector3 p = e.transform.position + Up * 0.18f, d = V(Mathf.Cos(a), R(0.35f, 1.1f), Mathf.Sin(a));
                    Gore.Spray(p, d, 5f, 7.5f, 0.22f, 0.05f, 1.2f); Chips(p, d, 1, 4f, 0.2f, Scale(e));
                    if (Random.value < 0.35f) Gore.Organ(Random.value < 0.5f ? "meat2" : "meat3", true, p, V(d.x * 4f, R(3f, 6f), d.z * 4f), Scale(e));
                },
                end = (e, S) =>
                {
                    if (S.T <= 0f) Grind(e, S, 0.12f);
                    float a = Random.value * 6.283f;
                    Vector3 d = V(Mathf.Cos(a), 0f, Mathf.Sin(a));
                    Limp(e, d * 2.2f + Up * 2.4f, d, 5f);
                    Bodies(e, Scale(e), S.big ? 14 : 5, Up * 2f, 0.8f, S.head);
                    Say("gib", e, 0.9f);
                }
            };
            // плазменная пушка: мрамор раскаляется докрасна и за секунду сгорает, остаются кости
            B["solnce"] = new Way
            {
                end = (e, S) =>
                {
                    Vector3 c = e.Center; float k = Scale(e), s = Random.value * 90f, r = 0.7f * k;
                    foreach (Limbs.Chunk P in Crumble(e, S, true, Fate(S.big ? 6 : 3, 1f, 0.5f, 0.7f, 0.8f, S.d * 1.8f, 0.7f))) { Glow(P, 0.86f, 0.5f); P.soon = true; P.life = R(0.75f, 1.15f); }
                    Organs(new[] { "ribs", "femur", "spine", "femur", "ribs" }, 0, S.big ? 5 : 3, c, 0.2f * k, S.d * 1.5f, k, 1.8f, 1.2f, 3.4f);
                    Gore.Spray(c, Up, 14f, 5f, 0.9f, 0.05f); Gore.Behind(c + Up * 0.1f, Vector3.down, 0.7f * k, 6f);
                    for (int i = 0; i < 4; i++) Gore.Puff(c + S3 * (0.35f * k), 0.4f * k, 2.1f * k, A(Steam, 0.4f), R(0.7f, 1.2f), V(S1 * 0.8f, R(1f, 2f), S1 * 0.8f));
                    Energy.Play(1f, (b, t) => EnergyFx.Embers(b, c, t, 1f, s, 16, r, EnergyPal.Ember));
                    Snd.At("burn", c, 0.7f, 1.1f / Mathf.Sqrt(k));
                }
            };
            // пробивной луч: горячий чистый срез, верх съезжает
            B["kopyo"] = new Way
            {
                small = 0.15f, large = 0.30f,
                start = (e, S) =>
                {
                    Freeze(e);
                    S.neck = S.h.box != null && S.h.box.weakPoint;
                    S.s = S.neck ? Neck(e) : Height(e, S.p);
                    Vector3 d; float r;
                    Vector3 x = Limbs.At(e.limb, Spine, S.s, out d, out r), u = Vector3.Cross(d, Mathf.Abs(d.x) > 0.8f ? Vector3.forward : Vector3.right).normalized, v = Vector3.Cross(d, u);
                    var ring = new List<Vector3>();
                    for (int i = 0; i < 13; i++) { float a = i / 12f * 6.283f; ring.Add(x + (u * Mathf.Cos(a) + v * Mathf.Sin(a)) * (r * 1.06f)); }
                    float w = 0.05f * Scale(e);
                    Energy.Attach(e, (b, t) =>
                    {
                        if (e.dying != S) return;
                        b.Ribbon(ring, q => w * 2.6f, EnergyBatch.Beam, 0.1f, 0.3f, 0.6f, Amber.b, Amber.b);
                        b.Ribbon(ring, q => w, EnergyBatch.Beam, 0.05f, 0.6f, 1.5f, Amber.a, Amber.b);
                    });
                    Snd.At("burn", x, 0.6f, 1.3f);
                },
                step = (e, S) => { },                             // стоит, пока светится срез
                end = (e, S) =>
                {
                    Vector3 x = At(e, Spine, S.s), q = S.d; float k = Scale(e);
                    if (S.neck) { Glow(Behead(e, q * 1.2f + Up * 1.2f, 3f, false), 0.6f, 0.6f); Glow(Limp(e, q * 0.8f, q, 1.2f), 0.28f, 0.6f); }
                    else
                    {
                        LimbSpan[] lo, up;
                        Parted(e, S.s, out lo, out up);
                        Glow(Limbs.Fling(e.limb, up, q * 2.6f + Up * 0.7f, 1.7f, Tip(q)), 0.42f, 0.55f);
                        Glow(Limbs.Fling(e.limb, lo, q * -0.4f, 0.9f, Tip(-q)), 0.34f, 0.55f);
                    }
                    for (int i = 0; i < 3; i++) Gore.Puff(x, 0.12f, k, A(Steam, 0.45f), R(0.6f, 1.1f), V(S1 * 0.5f, R(1f, 1.8f), S1 * 0.5f));
                    Fx.Sparks(x, Up, new Color(1f, 0.5f, 0.08f, 1f), S.big ? 12 : 7, 5f);
                    Gore.Spray(x, q, 6f, 5f, 0.5f, 0.045f); Say("gib", e, 0.45f, 1.2f);
                }
            };
            // плазма с зарядкой: смяло в ком и разорвало кольцом
            B["sverhnovaya"] = new Way
            {
                small = 0.18f, large = 0.30f,
                start = (e, S) => { Freeze(e); S.z = e.transform.localScale.y; S.y = e.transform.position.y; e.Shiver(9f); Say("stonecrack", e, 0.8f, 0.8f); },
                step = (e, S) =>
                {
                    float k = 1f - 0.55f * S.k * S.k;
                    e.transform.localScale = Vector3.one * (S.z * k);
                    Vector3 p = e.transform.position; p.y = S.y + 0.55f * e.height * (1f - k); e.transform.position = p;
                    e.transform.Rotate(0f, S.dt * 515f * S.k, 0f);
                    CrackAll(e, Smooth(S.k * 1.6f));
                },
                end = (e, S) =>
                {
                    e.transform.localScale = Vector3.one * S.z;
                    Vector3 p = e.transform.position; p.y = S.y; e.transform.position = p;
                    Vector3 c = e.Center; float k = Scale(e), s = Random.value, a0 = Random.value * 6f;
                    int n = S.big ? 34 : 15;
                    for (int i = 0; i < n; i++)
                    {
                        float a = a0 + i / (float)n * 6.283f, v = R(8f, 11f), x = Mathf.Cos(a), z = Mathf.Sin(a);
                        Gore.Drop(c + V(x, 0f, z) * (0.2f * k), V(x * v, R(0.4f, 1.8f), z * v), R(0.035f, 0.075f), 1.3f);
                    }
                    Energy.Play(0.32f, (b, t) => b.Decal(c, (0.4f + 7f * t) * k, EnergyBatch.Ring, t / 0.32f, s, 0.9f, Violet.a, Violet.b, 0.6f, Up));
                    Crumble(e, S, false, Fate(S.big ? 5 : 2, 1f, 0.6f, 0.7f, 1.5f, Up * 0.5f, 0.6f));
                    Bodies(e, k, S.big ? 22 : 8, Up * 0.5f, 0.9f, S.head);
                    Snd.At("squash", c, 0.9f, 1.1f / Mathf.Sqrt(k));
                }
            };
            // винтовка: головы нет, тело ещё стоит, трещины бегут сверху вниз — и осыпается
            B["prigovor"] = new Way
            {
                small = 0.30f, large = 0.55f,
                start = (e, S) =>
                {
                    Freeze(e);
                    S.s = S.head ? Neck(e) : Height(e, S.p);
                    if (S.head) Pop(e, S.h.dir);
                    else { Crack(e, Spine, S.s, 0.6f); Gore.Spray(S.p, S.h.dir, 30f, 12f, 0.25f, 0.055f, 1.3f); Gore.Behind(S.p, S.h.dir, 0.9f * Scale(e), 9f); }
                },
                step = (e, S) =>
                {
                    float k = S.k;
                    Crack(e, Spine, S.s * (1f - 0.75f * k), Smooth(k * 2f));
                    foreach (int i in Six)
                    {
                        if (!Has(e, i)) continue;
                        bool leg = i == 2 || i == 3;
                        Crack(e, i, Len(e, i) * (0.1f + (leg ? 0.7f * Mathf.Clamp01(k * 1.8f - 0.7f) : 0.6f * Mathf.Clamp01(k * 1.6f - 0.3f))), Smooth(leg ? k * 2.2f - 0.9f : k * 2f - 0.45f));
                    }
                    if ((S.j -= S.dt) > 0f || k <= 0.15f) return;
                    S.j = 0.05f;
                    List<Spot> q = Spots(e, 1);
                    if (q.Count > 0) Chips(q[0].p, q[0].d, 1, 1.2f, 0.05f, Scale(e));
                    if (Random.value < 0.4f) Snd.At("stonecrack", e.Center, 0.35f, R(0.9f, 1.3f), 0.05f);
                },
                end = (e, S) =>
                {
                    Vector3 c = e.Center; float k = Scale(e);
                    CrackAll(e, 1f);
                    Crumble(e, S, false, Fate(S.big ? 7 : 4, 1f, 0.3f, 0.95f, 0.16f, Vector3.zero, 0.05f, 0.28f));
                    Bodies(e, k, S.big ? 12 : 4, Vector3.down * 2f, 0.55f, S.head);
                    for (int i = 0; i < 3; i++) Gore.Puff(c + V(S1 * 0.4f, -0.5f, S1 * 0.4f) * k, 0.4f * k, 1.9f * k, A(Dust, 0.45f), R(0.7f, 1.1f), V(S1, 0.3f, S1));
                    Chips(c, Vector3.down * 0.5f, S.big ? 20 : 9, 1.6f, 0.45f * k, k);
                    Say("shatter", e, S.big ? 0.7f : 0.45f, 1.05f);
                }
            };
            // удар вниз: расплющило
            B["slam"] = new Way
            {
                end = (e, S) =>
                {
                    Vector3 c = e.Center, o = e.transform.position - Enemy.HeroFeet + V(S1 * 0.1f, 0f, S1 * 0.1f);
                    float k = Scale(e), y = Enemy.GroundY(c, -999f, 0.3f, 5f), a0 = Random.value * 6f;
                    o.y = 0f; o = o.sqrMagnitude > 1e-6f ? o.normalized : Vector3.forward;
                    Crumble(e, S, true, Fate(S.big ? 6 : 3, 1f, 0.5f, 0.8f, 1.25f, o * 2f, 0.28f));
                    Bodies(e, k, S.big ? 24 : 9, Vector3.down * 3f, 1.1f, S.head);
                    if (y < -900f) return;
                    Vector3 q = V(c.x, y, c.z);
                    int n = S.big ? 9 : 6;
                    for (int i = 0; i < n; i++)
                    {
                        float a = a0 + i / (float)n * 6.283f + S1 * 0.2f;
                        Vector3 d = V(Mathf.Cos(a), 0f, Mathf.Sin(a));
                        Gore.Mark(q + d * (R(0.55f, 1.1f) * k), Up, R(0.28f, 0.5f) * k, Gore.Spot.Blood, 0.03f, R(1.9f, 2.6f), Gore.Along(Up, d));
                    }
                    Gore.Mark(q, Up, k); Gore.Mark(q, Up, 0.8f * k, Gore.Spot.Soot);
                }
            };
            // бочка: рвёт в клочья, куски горят
            B["barrel"] = new Way
            {
                end = (e, S) =>
                {
                    int i = 0;
                    foreach (Limbs.Chunk P in Crumble(e, S, true, Fate(S.big ? 7 : 4, 1f, 0.7f, 0.8f, 1.5f, S.d * 5f + Up * 1.5f))) { Glow(P, 0.8f, 0.35f); if (i++ < 3) Burn(P); }
                    Bodies(e, Scale(e), S.big ? 26 : 9, S.d * 4f + Up, S.big ? 1.5f : 0.9f, S.head);
                    Say("gib", e, 0.9f, 0.9f);
                }
            };
            // машина: раздавило, наружу — одна рука, из-под кузова растекается кровь
            B["car"] = new Way
            {
                end = (e, S) =>
                {
                    Vector3 c = e.Center, u = c - S.h.from + V(S1 * 0.3f, 0f, S1 * 0.3f);
                    float k = Scale(e);
                    u.y = 0f; u = u.sqrMagnitude > 1e-6f ? u.normalized : Vector3.forward;
                    int[] which = { 0, 1, 0, 1, 2, 3 };
                    int id = which[Random.Range(0, 6)];
                    if (S.big) Crumble(e, S, true, Fate(6, 1f, 0.6f, 0.8f, 1.1f, u * 4f, 0.4f)); else Off(e, id, Len(e, id) * R(0.10f, 0.22f), u * 5.5f + Up * 1.4f, 4f);
                    Bodies(e, k, S.big ? 24 : 7, u * 5f, 0.9f, S.head);
                    for (int i = 0; i < 5; i++)
                    {
                        Vector3 p = c + (u + V(S1, 0f, S1) * 0.9f) * R(0.8f, 2.2f);
                        float y = Enemy.GroundY(p, -999f, 0.5f, 4f);
                        if (y > -900f) Gore.Mark(V(p.x, y, p.z), Up, R(0.4f, 0.8f) * k, Gore.Spot.Blood, 0.2f + 0.12f * i, 1.3f, Gore.Along(Up, u));
                    }
                }
            };
            return B;
        }

        static void Grind(Enemy e, Scene S, float k)
        {
            for (int i = 0; i < 2; i++) { LimbSpan q = e.limb.lim[2 + i]; q.hi = q.at = S.legs[i] * k; q.crack = 0.6f; e.limb.lim[2 + i] = q; }
            e.limb.dirty = true;
        }

        // ---------------------------------------------------------------- ход смерти

        static float rush, was;

        /// <summary>Враг e убит ударом h. true — смерть взята на себя: и куски, и уборка врага.</summary>
        public static bool Start(Enemy e, Hit h)
        {
            Way w;
            if (string.IsNullOrEmpty(h.by) || e.boss || e.limb == null || !Book.TryGetValue(h.by, out w)) return false;
            float far = Enemy.Hero != null ? (e.Center - Enemy.Hero.Eye).magnitude : 0f;
            if (far > 70f || !Limbs.Room()) return false;
            bool pawn = e is PawnAI;
            float now = Time.time;
            rush = now < was ? 0f : Mathf.Max(0f, rush - (now - was) * 9f);
            was = now; rush++;
            Vector3 d = new Vector3(h.dir.x, 0f, h.dir.z);
            if (d.magnitude < 0.15f) { d = e.transform.position - Enemy.HeroFeet; d.y = 0f; }
            d = d.sqrMagnitude > 1e-6f ? d.normalized : e.transform.forward;
            var S = new Scene { h = h, d = d, p = h.point, far = far, big = !pawn, head = e.HeadKill, r = Random.value * 6f };
            Limbs.Ready(e.limb);
            string other = w.pick != null ? w.pick(e, S) : null;
            if (other != null) w = Book[other];
            S.way = w;
            Vector3 pos = e.transform.position;
            bool air = e.flying || pos.y - Enemy.GroundY(pos, -99f, 0.6f, 2f) > 0.45f, down = e.low;
            S.T = (air && (w.stand || (e.flying && w.step == null))) || (down && w.stand) || (rush > 5f && pawn) || far > 45f ? 0f : pawn ? w.small : w.large;
            if (air && !e.flying) S.T = Mathf.Min(S.T, 0.12f);
            e.dying = S;
            if (w.start != null) w.start(e, S);
            if (S.T <= 0f) End(e, S);
            return true;
        }

        /// <summary>Каждый кадр, пока он ещё умирает.</summary>
        public static void Step(Enemy e, float dt)
        {
            Scene S = e.dying;
            if (S == null || dt <= 0f) return;
            S.t += dt; S.dt = dt; S.k = Mathf.Clamp01(S.t / S.T);
            if (S.way.step != null) S.way.step(e, S);
            if (S.t >= S.T) End(e, S);
        }

        static void End(Enemy e, Scene S)
        {
            S.way.end(e, S);
            e.dying = null;
            UnityEngine.Object.Destroy(e.gameObject);
        }

        static readonly HashSet<string> falls = new HashSet<string> { "sokol", "igla", "razryad", "shkval", "zhernova", "prigovor", "rikoshet" };

        /// <summary>Лучник сбит, но ещё падает: что с ним случилось в воздухе. false — разорвало сразу, как обычно.</summary>
        public static bool Air(Enemy e, Hit h)
        {
            if (string.IsNullOrEmpty(h.by) || e.limb == null) return false;
            if (!falls.Contains(h.by) && !(h.by == "zalp" && Enemy.Hero != null && (e.Center - Enemy.Hero.Eye).magnitude > 8.5f)) return false;
            Limbs.Ready(e.limb);
            Vector3 d = h.dir;
            if ((h.by == "sokol" || h.by == "prigovor") && e.HeadKill) Pop(e, d);
            else if (h.by == "rikoshet") Behead(e, V(d.x * 2.4f + S1, 3f, d.z * 2.4f + S1));
            if (h.by == "shkval") CrackAll(e, 0.8f);
            if (h.by == "igla")
            {
                List<Spot> L = Spots(e, 14);
                var bone = new Transform[L.Count]; var a = new Vector3[L.Count]; var b1 = new Vector3[L.Count];
                for (int i = 0; i < L.Count; i++)
                {
                    float m = 1e9f;
                    foreach (Transform q in e.bones) if (q != null && (q.position - L[i].p).sqrMagnitude < m) { m = (q.position - L[i].p).sqrMagnitude; bone[i] = q; }
                    if (bone[i] == null) continue;
                    a[i] = bone[i].InverseTransformPoint(L[i].p); b1[i] = bone[i].InverseTransformPoint(L[i].p + L[i].d * 0.42f);
                }
                Energy.Attach(e, (b, t) => { for (int i = 0; i < bone.Length; i++) if (bone[i] != null) { Vector3 p = bone[i].TransformPoint(a[i]), q = bone[i].TransformPoint(b1[i]); b.Spark(q, (q - p).normalized, 0.42f, 0.020f, 0.05f, Amber, 1.2f); } });
            }
            if (h.by == "razryad")
            {
                float s = Random.value * 90f;
                int f0 = -1;
                var L = new List<Spot>();
                e.Shiver(9f);
                Energy.Attach(e, (b, t) => { int f = Mathf.FloorToInt(t * 16f); if (f != f0) { f0 = f; L = Spots(e, 6); } Arcs(b, L, s + f, 0.9f); });
            }
            return true;
        }

        /// <summary>Лучник долетел до земли: крылья ломаются, тело остаётся.</summary>
        public static bool Wreck(Enemy e, Vector3 v)
        {
            if (e.limb == null) return false;
            Limbs.Ready(e.limb);
            foreach (int id in Wings) if (Has(e, id)) Off(e, id, Len(e, id) * R(0.16f, 0.42f), V(S1 * 2.6f, R(1.6f, 3.4f), S1 * 2.6f), 5f);
            int arm = Random.Range(0, 2);
            if (Random.value < 0.5f) Off(e, arm, Len(e, arm) * R(0.2f, 0.6f), V(S1 * 2f, R(1.5f, 3f), S1 * 2f));
            Vector3 c = e.Center, d = V(S1, 0f, S1);
            Limp(e, V(v.x * 0.5f, 1f, v.z * 0.5f), d, 2f);
            Bodies(e, 1.1f, 11, Up, 1.3f, e.HeadKill);
            Chips(c, Up, 14, 3.6f, 0.6f, 1.1f);
            Snd.At("limbbig", c, 1f, 0.95f);
            Snd.At("gibbig", c, 0.7f, 1.05f);
            UnityEngine.Object.Destroy(e.gameObject);
            return true;
        }
    }
}
