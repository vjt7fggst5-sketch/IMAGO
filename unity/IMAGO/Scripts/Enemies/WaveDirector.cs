using System.Collections.Generic;
using System.Globalization;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Бой раз в неделю. Волн по сюжету нет: статуи выходят из рунных кругов по всей карте и сразу идут на героя; перебил всех — выходят другие,
    /// их больше и они злее (здоровье между делом полное). Никаких надписей. Последним — Пастырь с толпой (в коде группа зовётся wave);
    /// погиб Пастырь — остальные рассыпаются, арена зачищена.
    /// Точки появления заранее проверены (Resources/Arena/arena_spawn.txt, 2247 штук, 113 из них в метро: есть дорога, вокруг просторно, не в лифте).
    /// Последних врагов не надо искать по всей карте, и в метро от крупных не спрятаться: заблудившийся уходит в круг и выходит рядом с героем.
    /// Состав групп — таблица Waves ниже; толщина толпы и предел живых — в инспекторе IMAGO_Arena.
    /// </summary>
    public class WaveDirector : MonoBehaviour
    {
        public enum Kind { Pawn, Agnec, Giant, Mage, Archer, Hive }

        //                                     Послушники, Агнцы, Исполины, Маги, Лучники
        static readonly int[][] Waves =
        {
            new[] { 24, 2, 0, 0, 0 },
            new[] { 32, 3, 0, 0, 3 },
            new[] { 40, 4, 0, 2, 4 },
            new[] { 48, 5, 1, 3, 5 },
            new[] { 56, 6, 2, 3, 6 }
        };
        static readonly int[] BossCrowd = { 20, 2, 0, 0, 2 };       // толпа, которая выходит вместе с Пастырем

        public const float Break = 2.6f;                            // тишина между группами
        public int maxAlive = 70;
        public float crowd = 1f;
        public bool pawns = true, agnecs = true, hive = true, mages = true, archers = true;
        public Transform group;

        struct Point { public Vector3 p; public int bits; }
        class Order { public Kind kind; public Vector3 pos; public float at; public bool opened; public float born; public float hp; public bool rage; public LimbState limb; }

        readonly List<Point> points = new List<Point>();
        readonly List<Order> orders = new List<Order>();
        readonly List<Vector3> centers = new List<Vector3>();
        readonly HashSet<int> used = new HashSet<int>();
        readonly List<Enemy> fallen = new List<Enemy>();

        enum St { Waiting, Break, Fight, Fall, Won }
        St st = St.Waiting;
        int wave = -1;                                              // 0… — обычные, Waves.Length — Пастырь
        float t, clock, fallT;
        HiveMind boss;
        bool bossBorn;
        Vector3 startPos;

        public int Left { get { return Enemy.All.Count + orders.Count; } }
        public bool BossWave { get { return wave >= Waves.Length; } }
        /// <summary>Идёт бой (для музыки): 0 — тишина, 1 — статуи, 2 — Пастырь. Между группами музыка не смолкает.</summary>
        public int Heat { get { return st == St.Fight ? (BossWave ? 2 : 1) : st == St.Fall ? 2 : st == St.Break ? 1 : 0; } }
        /// <summary>Бой ещё не начался: можно выбрать виды оружия.</summary>
        public bool Before { get { return st == St.Waiting || st == St.Won; } }
        public bool Fighting { get { return st == St.Fight; } }
        public int Wave { get { return wave; } }
        public HiveMind Boss { get { return boss; } }

        static readonly Vector3 HivePoint = new Vector3(0f, 0f, 60f);

        // ---------------------------------------------------------------- запуск

        /// <summary>Номер группы, с которой выходит Пастырь.</summary>
        public static int BossIndex { get { return Waves.Length; } }
        /// <summary>Пастырь повержен, площадь пуста.</summary>
        public bool Finished { get { return st == St.Won; } }
        /// <summary>Боя нет: тишина до следующего Begin.</summary>
        public void Idle() { st = St.Waiting; wave = -1; t = 0f; boss = null; bossBorn = false; }

        public void Begin(int from = 0)
        {
            LoadPoints();
            orders.Clear(); centers.Clear(); used.Clear(); fallen.Clear();
            wave = Mathf.Clamp(from, 0, Waves.Length) - 1; st = St.Waiting; t = 0f; boss = null; bossBorn = false;
            startPos = HeroHealth.Instance != null ? HeroHealth.Instance.Feet : ArenaData.PlayerPos;
        }

        /// <summary>Убрать всё, что ещё не вышло из кругов (F8 — сразу следующая группа).</summary>
        public void DropOrders() { orders.Clear(); }

        void LoadPoints()
        {
            if (points.Count > 0) return;
            var ta = Resources.Load<TextAsset>("Arena/arena_spawn");
            if (ta == null) { Debug.LogError("IMAGO: нет Resources/Arena/arena_spawn.txt — врагам негде появиться."); return; }
            foreach (string line in ta.text.Split('\n'))
            {
                if (line.Length < 5 || line[0] == '#') continue;
                string[] a = line.Trim().Split(' ');
                if (a.Length < 4) continue;
                points.Add(new Point
                {
                    p = new Vector3(float.Parse(a[0], CultureInfo.InvariantCulture), float.Parse(a[1], CultureInfo.InvariantCulture), float.Parse(a[2], CultureInfo.InvariantCulture)),
                    bits = int.Parse(a[3], CultureInfo.InvariantCulture)
                });
            }
        }

        // ---------------------------------------------------------------- такт

        void Update()
        {
            if (points.Count == 0 || Enemy.Paused) return;
            float dt = Time.deltaTime;
            t += dt; clock += dt;
            switch (st)
            {
                case St.Waiting:
                    // первые — когда герой сошёл с места (или через 6 с)
                    if (t > 6f || (t > 1.2f && HeroHealth.Instance != null && Flat(HeroHealth.Instance.Feet - startPos) > 6f)) Next();
                    break;
                case St.Break:
                    if (t > Break) Next();
                    break;
                case St.Fight:
                    Open();
                    Born();
                    Strays(dt);
                    if (BossWave && bossBorn && (boss == null || boss.dead)) { Fall(); break; }
                    if (orders.Count == 0 && Enemy.All.Count == 0 && t > 1f) Cleared();
                    break;
                case St.Fall:
                    // Пастыря нет — его паства рассыпается один за другим
                    fallT -= dt;
                    if (fallT <= 0f)
                    {
                        fallT = 0.07f;
                        while (fallen.Count > 0)
                        {
                            Enemy e = fallen[fallen.Count - 1];
                            fallen.RemoveAt(fallen.Count - 1);
                            if (e != null && !e.dead) { e.Kill(); break; }
                        }
                        if (fallen.Count == 0 && Enemy.All.Count == 0) { st = St.Won; t = 0f; Snd.Play("win"); }
                    }
                    break;
            }
        }


        void Cleared()
        {
            var hh = HeroHealth.Instance;
            if (hh != null && !hh.Dead) hh.Restore();
            City.Refill();
            bool last = wave >= (hive ? Waves.Length : Waves.Length - 1);
            if (last) { st = St.Won; t = 0f; return; }
            st = St.Break; t = 0f;
        }

        void Fall()
        {
            st = St.Fall; t = 0f; fallT = 0.9f;
            orders.Clear(); fallen.Clear();
            foreach (var e in Enemy.All) if (e != null && !e.dead) fallen.Add(e);
            fallen.Sort((a, b) => Flat(b.transform.position - HivePoint).CompareTo(Flat(a.transform.position - HivePoint)));      // ближние к нему — первыми (берём с конца)
        }

        void Next()
        {
            wave++;
            st = St.Fight; t = 0f; clock = 0f;
            orders.Clear(); centers.Clear(); used.Clear();
            int[] w = BossWave ? BossCrowd : Waves[wave];
            int nP = pawns ? Many(w[0]) : 0, nA = agnecs ? Many(w[1]) : 0, nG = agnecs ? w[2] : 0, nM = mages ? Many(w[3]) : 0, nL = archers ? Many(w[4]) : 0;
            // Послушники — стаями по 3–6: первая треть стай рядом с героем, остальные — равномерно по всей карте
            int packs = 0, all = nP;
            while (nP > 0)
            {
                int n = Mathf.Min(nP, Random.Range(3, 7));
                if (nP - n < 3) n = nP;
                bool near = packs * 4.5f < all / 3f;
                Pack(n, near, Random.Range(0f, 4.5f));
                nP -= n; packs++;
            }
            for (int i = 0; i < nA; i++) Single(Kind.Agnec, 2, 24f, 100f, Random.Range(0.8f, 5f));
            for (int i = 0; i < nG; i++) Single(Kind.Giant, 4, 35f, 110f, Random.Range(2f, 6f));
            for (int i = 0; i < nM; i++) Single(Kind.Mage, 4, 28f, 85f, Random.Range(1.5f, 6f));
            for (int i = 0; i < nL; i++) Single(Kind.Archer, 8, 24f, 90f, Random.Range(1f, 6f));
            if (BossWave && hive) orders.Add(new Order { kind = Kind.Hive, pos = HivePoint, at = 1.2f });
            if (BossWave) Snd.Play("bossin");
            var hh = HeroHealth.Instance;
            if (hh != null) hh.AddShake(BossWave ? 0.6f : 0.35f);
        }

        int Many(int n) { return n <= 0 ? 0 : Mathf.Max(1, Mathf.RoundToInt(n * crowd)); }

        // ---------------------------------------------------------------- где появиться

        static Vector3 HeroPos { get { return HeroHealth.Instance != null ? HeroHealth.Instance.Feet : ArenaData.PlayerPos; } }
        static float Flat(Vector3 d) { d.y = 0f; return d.magnitude; }

        const float Deep = -1.2f;                                    // ниже — это метро

        /// <summary>Из случайных проверенных точек берёт самую далёкую от уже занятых мест: так волна расходится по всей карте.
        /// На улице — только уличные точки; если герой в метро — сначала метро, в запас улица (Послушники сбегут по лестнице сами). strict — не дальше r1.</summary>
        int Pick(int bits, float r0, float r1, bool strict = false)
        {
            Vector3 h = HeroPos;
            bool dn = h.y < Deep;
            if (dn) r0 *= 0.55f;
            int best = -1;
            float bs = -1f;
            for (int pass = 0; pass < (strict ? 1 : 2) && best < 0; pass++)            // второй заход — без верхнего предела дальности
                for (int i = 0; i < (strict ? 160 : 60); i++)
                {
                    int k = Random.Range(0, points.Count);
                    if ((points[k].bits & bits) == 0 || used.Contains(k) || HangCars.Covers(points[k].p)) continue;
                    bool u = points[k].p.y < Deep;
                    if (dn ? !u && pass == 0 && r1 < 100f && (bits & 8) == 0 : u) continue;
                    float d = Flat(points[k].p - h);
                    if (d < r0 || (pass == 0 && d > r1)) continue;
                    float s = 70f;
                    for (int c = 0; c < centers.Count; c++) s = Mathf.Min(s, Flat(points[k].p - centers[c]));
                    s += Random.value * 6f;
                    if (s > bs) { bs = s; best = k; }
                }
            return best;
        }

        void Single(Kind kind, int bits, float r0, float r1, float at)
        {
            int k = Pick(bits, r0, r1);
            if (k < 0) return;
            used.Add(k); centers.Add(points[k].p);
            orders.Add(new Order { kind = kind, pos = points[k].p, at = at });
        }

        void Pack(int n, bool near, float at)
        {
            int k = Pick(1, near ? 18f : 30f, near ? 55f : 400f);
            if (k < 0) return;
            Vector3 c = points[k].p;
            centers.Add(c);
            for (int m = 0; m < n; m++)
            {
                // ближайшая к центру свободная точка: стая выходит кучей, но круги не накладываются
                int b = -1;
                float bd = 14f;
                for (int i = 0; i < points.Count; i++)
                {
                    if (used.Contains(i) || HangCars.Covers(points[i].p)) continue;
                    float d = Flat(points[i].p - c) + (Mathf.Abs(points[i].p.y - c.y) > 2f ? 99f : 0f);
                    if (d < bd) { bd = d; b = i; }
                }
                if (b < 0) break;
                used.Add(b);
                orders.Add(new Order { kind = Kind.Pawn, pos = points[b].p, at = at + m * 0.13f });
            }
        }

        // ---------------------------------------------------------------- круги и выход

        static float Size(Kind k) { return k == Kind.Pawn ? 1.0f : k == Kind.Hive ? 4.5f : k == Kind.Giant ? 2.2f : k == Kind.Mage ? 1.7f : 1.4f; }
        static float Tall(Kind k) { return k == Kind.Pawn ? 2f : k == Kind.Hive ? 6f : k == Kind.Giant ? 4.5f : k == Kind.Mage ? 4f : 3f; }
        static EnergyPal Pal(Kind k)
        {
            switch (k)
            {
                case Kind.Pawn: return EnergyPal.Blood;
                case Kind.Mage: return EnergyPal.Storm;
                case Kind.Archer: return EnergyPal.Ice;
                case Kind.Hive: return EnergyPal.Psy;
                default: return EnergyPal.Hell;
            }
        }

        void Open()
        {
            int opened = 0, waiting = 0;
            foreach (var o in orders) if (o.opened) waiting++;
            Vector3 h = HeroPos;
            for (int i = 0; i < orders.Count && opened < 3; i++)
            {
                Order o = orders[i];
                if (o.opened || clock < o.at) continue;
                if (o.kind != Kind.Hive && Enemy.All.Count + waiting >= maxAlive) continue;
                if (o.kind != Kind.Hive && Flat(o.pos - h) < 11f)          // герой успел прибежать прямо сюда — выберем другое место
                {
                    int k = Pick(o.kind == Kind.Pawn ? 1 : o.kind == Kind.Agnec ? 2 : o.kind == Kind.Archer ? 8 : 4, 20f, 80f);
                    if (k >= 0) { used.Add(k); o.pos = points[k].p; }
                }
                o.opened = true; o.born = clock + EnergyFx.PortalOut;
                opened++; waiting++;
                Vector3 p = o.pos;
                float size = Size(o.kind), tall = Tall(o.kind), sd = Random.value * 90f, dist = Flat(p - h);
                EnergyPal pal = Pal(o.kind);
                Energy.Play(EnergyFx.PortalT, (b, u) => EnergyFx.Portal(b, p, u, size, tall, sd, pal));
                if (dist < 60f) Snd.At(o.kind == Kind.Pawn ? "portal" : "portalbig", p, o.kind == Kind.Pawn ? 0.45f : 0.8f, Random.Range(0.92f, 1.1f), 0.05f);
            }
        }

        float lookT, quiet;

        /// <summary>Раз в секунду: последние враги, которые долго далеко и не видят героя, и крупные, которым к нему не пройти (метро), переносятся кругом поближе.</summary>
        void Strays(float dt)
        {
            lookT -= dt;
            var hh = HeroHealth.Instance;
            if (lookT > 0f || hh == null || hh.Dead) return;
            lookT = 1f;
            bool dn = hh.Feet.y < Deep, hit = hh.Flash > 0f;
            foreach (var e in Enemy.All) if (e != null && Time.time - e.lastHurt < 1.6f) hit = true;
            quiet = hit ? 0f : quiet + 1f;
            bool dull = quiet > 25f;                                   // полминуты никто никого не бьёт — пора свести
            int moved = 0;
            for (int i = Enemy.All.Count - 1; i >= 0 && moved < 3; i--)
            {
                Enemy e = Enemy.All[i];
                if (e == null || e.dead || e.boss || e.Rising) continue;
                bool air = e.flying && !e.low, down = e.low;
                Vector3 ep = e.transform.position;
                bool clear = Enemy.Clear(e.Eye, hh.Chest), stuck = false;
                if (!down && Left <= 14)                                  // двадцать секунд топчется на месте и не видит героя — к нему отсюда не пройти
                {
                    if (e.stayAt.y < -900f || Flat(ep - e.stayAt) > 2.5f || clear) { e.stayAt = ep; e.stays = 0; }
                    else stuck = ++e.stays > 20;
                }
                if (!stuck && !down && e.Busy && e.lost < 14f) continue;
                float d = Flat(ep - hh.Feet);
                bool cut = dn != ep.y < Deep && !NavGrid.Reach(ep, e.navMask);
                if (stuck) e.lost = 15f;
                else if (air || down)                                          // летающий за домами — тоже кругом поближе; кто ползает там, откуда не дойти, — истекает кровью
                {
                    if (Left > 8 && !cut) continue;
                    e.lost = clear ? 0f : e.lost + (dull || cut ? 2f : 1f);
                    if (down) { if (e.lost > 24f) e.bleeds = true; continue; }
                    if (e.lost < 16f) continue;
                }
                else if (cut) e.lost += 1.7f;
                else if (Left > 8) continue;
                else if (dull && !clear) e.lost = 15f;
                else e.lost = d > 60f || (d > 26f && !clear) ? e.lost + 1f : Mathf.Max(0f, e.lost - 2f);
                if (e.lost < 9f) continue;
                Kind kind = e is PawnAI ? Kind.Pawn : e is MageAI ? Kind.Mage : e is ArcherAI ? Kind.Archer : e.height > 4f ? Kind.Giant : Kind.Agnec;
                int bits = kind == Kind.Pawn ? 1 : kind == Kind.Agnec ? 2 : kind == Kind.Archer ? 8 : 4, k = -1;
                for (int n = 0; n < 14; n++)                           // лучше туда, откуда видно героя
                {
                    int q = Pick(bits, 14f, dn ? 45f : e.lost > 16f ? 75f : 38f, true);
                    if (q < 0) break;
                    k = q;
                    if (Enemy.Clear(points[q].p + Vector3.up * e.height * 0.8f, hh.Chest)) break;
                }
                if (k < 0) continue;
                moved++;
                float sd = Random.value * 90f, size = Size(kind), tall = Tall(kind);
                EnergyPal pal = Pal(kind);
                Energy.Play(EnergyFx.PortalT, (b, u) => EnergyFx.Portal(b, ep, u, size, tall, sd, pal));
                orders.Add(new Order { kind = kind, pos = points[k].p, at = 0f, hp = e.hp, rage = e.Raging, limb = e.limb });
                e.Vanish();
            }
        }

        void Born()
        {
            int made = 0;
            for (int i = 0; i < orders.Count && made < 2; i++)
            {
                Order o = orders[i];
                if (!o.opened || clock < o.born) continue;
                orders.RemoveAt(i); i--;
                made++;
                Make(o);
            }
        }

        void Make(Order o)
        {
            Vector3 to = HeroPos - o.pos;
            float yaw = Mathf.Atan2(to.x, to.z) * Mathf.Rad2Deg;
            switch (o.kind)
            {
                case Kind.Pawn: { var e = PawnAI.Spawn(o.pos, yaw, group); if (e != null) { e.Emerge(2.2f, 0.5f); e.Carry(o.hp, o.rage, o.limb); } break; }
                case Kind.Agnec:
                case Kind.Giant:
                {
                    float tall = Tall(o.kind);
                    var e = AgnecAI.Spawn(new AgnecSpot { pos = o.pos, yaw = yaw, height = tall, patrol = false, a = o.pos, b = o.pos }, group);
                    if (e != null) { e.Emerge(tall + 0.3f, o.kind == Kind.Giant ? 0.95f : 0.7f); e.Carry(o.hp, o.rage, o.limb); }
                    break;
                }
                case Kind.Mage: { var e = MageAI.Spawn(o.pos, yaw, group); if (e != null) { e.Emerge(4.3f, 0.75f); e.Carry(o.hp, o.rage, o.limb); } break; }
                case Kind.Archer: { var e = ArcherAI.Spawn(o.pos + Vector3.up * Random.Range(3.5f, 6f), yaw, group); if (e != null) { for (int i = 0; i < 16 && Physics.CheckSphere(e.Center, 1f, Layers.WorldMask, QueryTriggerInteraction.Ignore); i++) e.transform.position = o.pos + new Vector3(Random.Range(-2f, 2f), Random.Range(1f, 8f), Random.Range(-2f, 2f)); e.Emerge(11f, 0.85f); e.Carry(o.hp, o.rage, o.limb); } break; }     // вылетает из круга сразу в небо: не в стену и не в козырёк
                case Kind.Hive:
                {
                    boss = HiveMind.Spawn(o.pos, yaw, group);
                    if (boss != null) { boss.pawnParent = group; boss.Emerge(7f, 1.6f); bossBorn = true; }
                    break;
                }
            }
        }

        // ---------------------------------------------------------------- табло

        /// <summary>Рисует поверх кадра; зовёт RetroCamera по порядку.</summary>
        public void Paint()
        {
            if (Event.current.type != EventType.Repaint || Battle.Paused || HeroGuns.Wheel) return;
            Camera cam = Camera.main;                                          // последних не надо искать: метка сквозь стены
            if (cam == null || st != St.Fight || orders.Count > 0) return;
            bool few = Enemy.All.Count <= 6;
            if (!Ink.Begin()) return;
            foreach (var e in Enemy.All)
                if (e != null && !e.dead && !e.Rising && (few || e.boss)) Mark(cam, e);
            Ink.End();
        }

        /// <summary>Уголок над врагом; за краем экрана — у края, смотрит в его сторону (project() в js/game/hud.js).</summary>
        static void Mark(Camera cam, Enemy e)
        {
            Vector3 v = cam.WorldToViewportPoint(e.Center + Vector3.up * (e.height * 0.6f));
            float w = Screen.width, h = Screen.height, k = Ink.K, x = v.x * 2f - 1f, y = v.y * 2f - 1f, a = Mathf.PI;
            float lim = 0.9f, top = HeroHud.Active ? 1f - 2f * (HeroHud.Brow + 22f * k) / h : 0.8f;
            bool back = v.z < 0f, edge = false;
            if (back) { x = -x; y = -y; }
            if (back || Mathf.Abs(x) > lim || Mathf.Abs(y) > top)
            {
                if (back) y = -Mathf.Abs(y) - 0.3f;
                float q = 1f / Mathf.Max(Mathf.Abs(x) / lim, Mathf.Abs(y) / top);
                x *= q; y *= q; edge = true;
                a = Mathf.Atan2(-y * h, x * w) + Mathf.PI * 0.5f;
            }
            Vector2 s = new Vector2((x * 0.5f + 0.5f) * w, (0.5f - y * 0.5f) * h), up = new Vector2(Mathf.Sin(a), -Mathf.Cos(a)), side = new Vector2(-up.y, up.x);
            Color c = e.boss ? new Color(1f, 0.525f, 0.863f, 1f) : new Color(1f, 0.353f, 0.212f, 1f);
            c.a = edge ? 0.95f : 0.7f;
            Vector2 A = s + up * (11f * k), B = s - up * k + side * (7f * k), C = s - up * k - side * (7f * k);
            Color dark = new Color(0f, 0f, 0f, 0.55f * c.a);
            Ink.Tri(A + up * (2.4f * k), B + side * (2.2f * k) - up * (1.4f * k), C - side * (2.2f * k) - up * (1.4f * k), dark);
            Ink.Tri(A, B, C, c);
        }
    }
}
