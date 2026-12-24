using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>Поза Пастыря: углы 29 костей (наклон, поворот, крен) и какие из них заданы.</summary>
    class HivePose
    {
        public readonly Vector3[] e = new Vector3[29];
        public readonly bool[] has = new bool[29];
        public void Clear() { for (int i = 0; i < 29; i++) { e[i] = Vector3.zero; has[i] = false; } }
        public void Set(int i, float x, float y, float z) { e[i] = new Vector3(x, y, z); has[i] = true; }
        public void Set(int i, Vector3 v) { e[i] = v; has[i] = true; }
        public void Push(int i, float x, float y, float z) { if (has[i]) e[i] += new Vector3(x, y, z); }
    }

    /// <summary>
    /// Атаки Пастыря: луч, хлопок, камни, копья, падение. Поза складывается из опорных кадров, каждая кость приходит чуть позже своей хозяйки —
    /// рука тянется за плечом, кисть за рукой. Те же числа — ACTS в js/anim/hive-anim.js.
    /// </summary>
    static class HiveActs
    {
        public enum Act { Beam, Clap, Rocks, Rain, Dive }
        /// <summary>Доли атаки, когда летит камень.</summary>
        public static readonly float[] RockAt = { 0.46f, 0.555f, 0.65f, 0.745f, 0.84f };

        const int HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4;
        // 0 — левая, 1 — правая: ключица, плечо, предплечье, кисть, бедро, голень, стопа, носок, указательный, пальцы, большой, пальцы2
        static readonly int[][] SIDE = { new[] { 9, 10, 11, 12, 17, 18, 19, 20, 24, 25, 26, 28 }, new[] { 5, 6, 7, 8, 13, 14, 15, 16, 21, 22, 23, 27 } };
        static readonly float[] SG = { 1f, -1f };
        const int CLAV = 0, UA = 1, FA = 2, HAND = 3, THIGH = 4, SHIN = 5, FOOT = 6, TOE = 7, INDEX = 8, FING = 9, THUMB = 10, FING2 = 11;
        static readonly float[] LagBody = { 0f, 0.006f, 0.012f, 0.016f, 0.024f }, LagSide = { 0.008f, 0.012f, 0.028f, 0.044f, 0.012f, 0.028f, 0.044f, 0.054f, 0.05f, 0.056f, 0.05f, 0.066f };
        static float[] lag;

        enum Ease { S, I, O, B, L }                          // плавно, разгон, торможение, с перехлёстом, ровно
        class Key { public float at; public HivePose p; public Ease ease; }
        static readonly Dictionary<int, Key[]> keys = new Dictionary<int, Key[]>();

        static readonly Vector3 Open = new Vector3(-14f, -10f, -16f), Claw = new Vector3(38f, 24f, 16f), Point = new Vector3(96f, 0f, 20f), Loose = new Vector3(28f, 18f, 10f);

        static Vector3 X(float a) { return new Vector3(a, 0f, 0f); }
        static Vector3 E(float a, float b, float c) { return new Vector3(a, b, c); }

        static HivePose Body(Vector3 hips, Vector3 spine, Vector3 chest, Vector3 neck, Vector3 head)
        {
            var p = new HivePose();
            p.Set(HIPS, hips); p.Set(SPINE, spine); p.Set(CHEST, chest); p.Set(NECK, neck); p.Set(HEAD, head);
            return p;
        }

        // рука: ключица, плечо, предплечье, кисть, (кулак, указательный, большой); знаки — для левой, правая зеркалится
        static void Arm(HivePose p, int s, Vector3 cl, Vector3 ua, float fa, float ha, Vector3 f)
        {
            float g = SG[s];
            int[] x = SIDE[s];
            p.Set(x[CLAV], cl.x, cl.y * g, cl.z * g); p.Set(x[UA], ua.x, ua.y * g, ua.z * g); p.Set(x[FA], fa, 0f, 0f); p.Set(x[HAND], ha, 0f, 0f);
            p.Set(x[FING], 0f, 0f, -g * f.x * 0.8f); p.Set(x[FING2], 0f, 0f, -g * f.x * 1.1f); p.Set(x[INDEX], 0f, 0f, -g * f.y); p.Set(x[THUMB], 0f, -g * 0.3f * f.z, -g * f.z);
        }
        static void Arms(HivePose p, Vector3 cl, Vector3 ua, float fa, float ha, Vector3 f) { Arm(p, 0, cl, ua, fa, ha, f); Arm(p, 1, cl, ua, fa, ha, f); }

        static void Legs(HivePose p, Vector3 th, float shin, float foot)
        {
            for (int s = 0; s < 2; s++)
            {
                int[] x = SIDE[s];
                p.Set(x[THIGH], th.x, th.y * SG[s], th.z * SG[s]); p.Set(x[SHIN], shin, 0f, 0f); p.Set(x[FOOT], foot, 0f, 0f); p.Set(x[TOE], 8f, 0f, 0f);
            }
        }

        static Key K(float at, HivePose p, Ease e) { return new Key { at = at, p = p, ease = e }; }

        // s — рука, которой бьёт (луч), w — вес второй фазы: в первой она висит, поэтому корпус тяжелее и ниже
        static Key[] Make(Act a, int s, float w)
        {
            if (a == Act.Beam)                               // «Перст»: рука уходит назад за плечо, выстреливает вперёд и ведёт лучом поперёк, корпус докручивается следом
            {
                float g = SG[s], q = 12f * (1f - w);
                int o = 1 - s;
                HivePose p0 = Body(E(10f + q, 16f * g, 0f), E(6f, 10f * g, 0f), E(2f, 14f * g, 4f * g), E(8f, -14f * g, 0f), E(10f, -18f * g, 0f));
                HivePose p1 = Body(E(8f + q, 14f * g, 0f), E(4f, 8f * g, 0f), E(4f, 12f * g, 0f), E(2f, -8f * g, 0f), E(2f, -10f * g, 0f));
                HivePose p2 = Body(E(8f + q, -14f * g, 0f), E(6f, -10f * g, 0f), E(6f, -16f * g, 0f), E(2f, 8f * g, 0f), E(2f, 8f * g, 4f * g));
                HivePose p3 = Body(E(16f + q, -10f * g, 0f), E(10f, -8f * g, 0f), E(12f, -8f * g, 0f), E(10f, 4f * g, 0f), E(14f, 0f, 0f));
                Arm(p0, s, E(0f, 14f, 10f), E(36f, 0f, 58f), -104f, -26f, Point); Arm(p0, o, E(0f, -8f, 4f), E(-46f, 0f, 16f), -70f, -10f, Claw); Legs(p0, E(-26f, 0f, 6f), 46f, 36f);
                Arm(p1, s, E(0f, -10f, 8f), E(-92f, 0f, 30f), -3f, 2f, Point); Arm(p1, o, E(0f, 8f, 6f), E(30f, 0f, 46f), -40f, -16f, Claw); Legs(p1, E(-6f, 0f, 8f), 26f, 44f);
                Arm(p2, s, E(0f, -18f, 6f), E(-90f, 0f, -24f), -6f, 4f, Point); Arm(p2, o, E(0f, 12f, 8f), E(44f, 0f, 62f), -28f, -20f, Open); Legs(p2, E(2f, 0f, 10f), 20f, 46f);
                Arm(p3, s, E(0f, -8f, 0f), E(-34f, 0f, -8f), -34f, 22f, Loose); Arm(p3, o, E(0f, 0f, 2f), E(2f, 0f, 20f), -34f, 10f, Loose); Legs(p3, E(-14f, 0f, 4f), 34f, 40f);
                return w > 0.5f
                    ? new[] { K(0.17f, p0, Ease.S), K(0.27f, p0, Ease.L), K(0.36f, p1, Ease.B), K(0.41f, p1, Ease.L), K(0.60f, p2, Ease.S), K(0.80f, p1, Ease.S), K(0.91f, p3, Ease.S) }
                    : new[] { K(0.17f, p0, Ease.S), K(0.27f, p0, Ease.L), K(0.36f, p1, Ease.B), K(0.42f, p1, Ease.L), K(0.80f, p2, Ease.S), K(0.90f, p3, Ease.S) };
            }
            if (a == Act.Clap)                               // «Хлопок»: распахивается, замирает на вдохе, сводит ладони — отдача отбрасывает руки
            {
                float q = 10f * (1f - w);
                HivePose p0 = Body(X(-6f + q), X(-8f), X(-16f), X(-4f), X(-12f)), p1 = Body(X(20f + q), X(14f), X(20f), X(6f), X(12f)), p2 = Body(X(12f + q), X(8f), X(8f), X(10f), X(14f));
                Arms(p0, E(0f, 20f, 14f), E(16f, 0f, 98f), -22f, -24f, Open); Legs(p0, E(14f, 0f, 18f), 34f, 50f);
                Arms(p1, E(0f, -26f, 4f), E(-84f, 0f, -9f), -10f, -6f, E(2f, 0f, 4f)); Legs(p1, E(-34f, 0f, 6f), 30f, 30f);
                Arms(p2, E(0f, -6f, 6f), E(-62f, 0f, 34f), -24f, -30f, Open); Legs(p2, E(-10f, 0f, 8f), 26f, 42f);
                return new[] { K(0.30f, p0, Ease.S), K(0.40f, p0, Ease.L), K(0.455f, p1, Ease.I), K(0.53f, p1, Ease.L), K(0.64f, p2, Ease.O), K(0.78f, p2, Ease.S) };
            }
            if (a == Act.Rocks)                              // «Камни»: ладони вверх, тянет снизу тяжесть, держит — и швыряет по одному (махи — в Pose)
            {
                float q = 12f * (1f - w);
                HivePose p0 = Body(X(18f + q), X(12f), X(14f), X(6f), X(10f)), p1 = Body(X(-2f + q), X(-6f), X(-10f), X(0f), X(-6f));
                Arms(p0, E(0f, -8f, -6f), E(-20f, 0f, 18f), -22f, -34f, Open); Legs(p0, E(-30f, 0f, 4f), 40f, 32f);
                Arms(p1, E(0f, 6f, 16f), E(-46f, 0f, 52f), -72f, -46f, Claw); Legs(p1, E(4f, 0f, 10f), 24f, 48f);
                return new[] { K(0.09f, p0, Ease.S), K(0.34f, p1, Ease.S), K(0.93f, p1, Ease.L) };
            }
            if (a == Act.Rain)                               // «Копья»: руки в небо, спина прогнута, и всем телом вниз
            {
                HivePose p0 = Body(X(-10f), X(-12f), X(-18f), X(-16f), X(-24f)), p1 = Body(X(26f), X(16f), X(22f), X(6f), X(10f)), p2 = Body(X(14f), X(10f), X(10f), X(12f), X(16f));
                Arms(p0, E(0f, 4f, 22f), E(-122f, 0f, 40f), -12f, -26f, Open); Legs(p0, E(22f, 0f, 8f), 40f, 54f);
                Arms(p1, E(0f, -10f, -4f), E(-22f, 0f, 26f), -6f, 16f, E(80f, 60f, 20f)); Legs(p1, E(-46f, 0f, 8f), 50f, 26f);
                Arms(p2, E(0f, -2f, 0f), E(-10f, 0f, 20f), -26f, 12f, Loose); Legs(p2, E(-14f, 0f, 4f), 30f, 40f);
                return new[] { K(0.20f, p0, Ease.O), K(0.42f, p0, Ease.L), K(0.50f, p1, Ease.I), K(0.58f, p1, Ease.L), K(0.74f, p2, Ease.S), K(0.80f, p2, Ease.L) };
            }
            {                                                // «Падение»: сжимается в комок, выстреливает стрелой, у земли распахивается и висит, тяжело дыша
                HivePose p0 = Body(X(34f), X(22f), X(20f), X(14f), X(16f)), p1 = Body(X(70f), X(4f), X(-4f), X(-24f), X(-28f)), p2 = Body(X(-14f), X(-6f), X(-8f), X(10f), X(12f)), p3 = Body(X(30f), X(18f), X(16f), X(16f), X(20f));
                Arms(p0, E(0f, -22f, 2f), E(-58f, 0f, -14f), -118f, 20f, E(84f, 70f, 24f)); Legs(p0, E(-92f, 0f, 8f), 118f, 30f);
                Arms(p1, E(0f, -6f, 16f), E(-158f, 0f, 12f), -6f, -22f, Claw); Legs(p1, E(6f, 0f, 4f), 6f, 58f);
                Arms(p2, E(0f, 10f, 10f), E(-26f, 0f, 76f), -26f, -34f, Open); Legs(p2, E(-50f, 0f, 14f), 34f, 24f);
                Arms(p3, E(0f, -8f, -6f), E(-34f, 0f, 10f), -18f, 18f, Loose); Legs(p3, E(-28f, 0f, 6f), 40f, 36f);
                return new[] { K(0.20f, p0, Ease.B), K(0.27f, p0, Ease.L), K(0.34f, p1, Ease.O), K(0.52f, p1, Ease.L), K(0.58f, p2, Ease.O), K(0.68f, p3, Ease.S), K(0.86f, p3, Ease.L) };
            }
        }

        static float Sm(float x) { x = Mathf.Clamp01(x); return x * x * (3f - 2f * x); }
        static float Go(Ease e, float x)
        {
            switch (e)
            {
                case Ease.I: return x * x * x;
                case Ease.O: { float y = 1f - x; return 1f - y * y * y; }
                case Ease.B: { float y = x - 1f; return 1f + 2.9f * y * y * y + 1.9f * y * y; }
                case Ease.L: return x;
                default: return Sm(x);
            }
        }
        static float Win(float u, float a, float b, float c, float d) { return Sm((u - a) / (b - a)) * (1f - Sm((u - c) / (d - c))); }

        /// <summary>Поза атаки: u — 0…1 по времени, t — секунды для дрожи, p — поза парения (из неё выходим и в неё возвращаемся), меняется на месте.</summary>
        public static void Pose(Act act, float u, float w2, int side, float t, HivePose p)
        {
            if (lag == null)
            {
                lag = new float[29];
                for (int i = 0; i < 5; i++) lag[i] = LagBody[i];
                for (int s = 0; s < 2; s++) for (int i = 0; i < 12; i++) lag[SIDE[s][i]] = LagSide[i];
            }
            float w = w2 > 0.5f ? 1f : 0f;
            int id = (int)act * 4 + side * 2 + (int)w;
            Key[] ks;
            if (!keys.TryGetValue(id, out ks)) keys[id] = ks = Make(act, side, w);
            for (int i = 0; i < 29; i++)
            {
                float x = Mathf.Clamp01(u - lag[i]), t0 = 0f;
                Vector3 b = p.e[i], a = b, r = b;
                bool set = false;
                for (int k = 0; k < ks.Length; k++)
                {
                    Vector3 q = ks[k].p.has[i] ? ks[k].p.e[i] : b;
                    if (x < ks[k].at) { r = a + (q - a) * Go(ks[k].ease, (x - t0) / Mathf.Max(ks[k].at - t0, 1e-4f)); set = true; break; }
                    a = q; t0 = ks[k].at;
                }
                if (!set) r = a + (b - a) * Sm((x - t0) / Mathf.Max(1f - t0, 1e-4f));
                p.e[i] = r; p.has[i] = true;
            }
            if (act == Act.Rocks)                            // усилие: дрожат руки и плечи; потом пять бросков
            {
                float k = Win(u, 0.10f, 0.22f, 0.36f, 0.42f);
                for (int s = 0; s < 2; s++) { p.Push(SIDE[s][UA], 2.4f * k * Mathf.Sin(t * 41f + SG[s]), 0f, 2f * k * Mathf.Sin(t * 37f)); p.Push(SIDE[s][HAND], 5f * k * Mathf.Sin(t * 47f + SG[s]), 0f, 0f); }
                p.Push(CHEST, 1.6f * k * Mathf.Sin(t * 33f), 0f, 0f);
                for (int i = 0; i < RockAt.Length; i++)
                {
                    int s = i % 2;
                    float g = SG[s], v = (u - RockAt[i]) / 0.075f;
                    if (v < -0.7f || v > 2.2f) continue;
                    float pull = v < 0f ? Sm((v + 0.7f) / 0.7f) : Mathf.Max(0f, 1f - v * 2.2f), h = v < 0f ? 0f : v < 0.5f ? Sm(v / 0.5f) : 1f - Sm((v - 0.5f) / 1.7f);
                    p.Push(SIDE[s][UA], -46f * pull - 34f * h, 0f, g * (-14f * pull - 44f * h)); p.Push(SIDE[s][FA], -26f * pull + 66f * h, 0f, 0f); p.Push(SIDE[s][HAND], -10f * pull + 40f * h, 0f, 0f);
                    p.Push(CHEST, -4f * pull + 9f * h, g * (12f * pull - 18f * h), 0f); p.Push(HIPS, 3f * h, g * (6f * pull - 9f * h), 0f); p.Push(HEAD, 4f * h, g * 4f * h, 0f);
                }
            }
            else if (act == Act.Clap)
            {
                float k = Win(u, 0.24f, 0.32f, 0.40f, 0.45f), j = u > 0.48f ? Mathf.Exp(-(u - 0.48f) * 26f) * Mathf.Sin((u - 0.48f) * 150f) : 0f;
                for (int s = 0; s < 2; s++) p.Push(SIDE[s][UA], 0f, 0f, SG[s] * 2.2f * k * Mathf.Sin(t * 52f + SG[s]));
                p.Push(HEAD, 1.5f * k * Mathf.Sin(t * 44f) + 8f * j, 0f, 0f); p.Push(CHEST, 6f * j, 0f, 0f); p.Push(NECK, 7f * j, 0f, 0f);
            }
            else if (act == Act.Rain)
            {
                float k = Win(u, 0.18f, 0.26f, 0.40f, 0.45f), j = u > 0.5f ? Mathf.Exp(-(u - 0.5f) * 22f) * Mathf.Sin((u - 0.5f) * 120f) : 0f;
                for (int s = 0; s < 2; s++) { p.Push(SIDE[s][HAND], 0f, 0f, 7f * k * Mathf.Sin(t * 40f + SG[s])); p.Push(SIDE[s][UA], 1.6f * k * Mathf.Sin(t * 46f + SG[s] * 2f), 0f, 0f); }
                p.Push(NECK, 8f * j, 0f, 0f); p.Push(HEAD, 9f * j, 0f, 0f);
            }
            else if (act == Act.Dive)
            {
                float k = Win(u, 0.10f, 0.18f, 0.25f, 0.29f), h = Win(u, 0.60f, 0.70f, 0.84f, 0.92f), br = Mathf.Sin(t * 9.5f);
                p.Push(CHEST, 2.5f * k * Mathf.Sin(t * 60f) + 5f * h * br, 0f, 0f); p.Push(NECK, 4f * h * Mathf.Sin(t * 9.5f - 0.7f), 0f, 0f);
                for (int s = 0; s < 2; s++) { p.Push(SIDE[s][CLAV], 0f, 0f, SG[s] * 4f * h * br); p.Push(SIDE[s][FA], 2f * k * Mathf.Sin(t * 55f + SG[s]), 0f, 0f); }
            }
            else
            {
                float k = Win(u, 0.36f, 0.42f, 0.80f, 0.86f);
                p.Push(SIDE[side][FA], 1.4f * k * Mathf.Sin(t * 63f), 0f, 0f); p.Push(SIDE[side][HAND], 2.2f * k * Mathf.Sin(t * 71f), 0f, 0f); p.Push(CHEST, 1.1f * k * Mathf.Sin(t * 49f), 0f, 0f);
            }
        }
    }
}
