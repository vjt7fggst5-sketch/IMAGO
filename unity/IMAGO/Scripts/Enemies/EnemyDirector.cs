using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Расставляет врагов по арене и следит за общим: поиск дороги (поля потока), враги не налезают друг на друга
    /// и расталкивают героя, полоса здоровья босса, счётчики.
    /// F5 — всё заново, F6 — заморозить ИИ, F7 — бессмертие, F8 — убить всех.
    /// </summary>
    public class EnemyDirector : MonoBehaviour
    {
        public bool pawns = true, agnecs = true, hive = true, mages = true, archers = true;
        [Tooltip("Сколько Пешек в каждой наземной точке появления.")] public int pawnsPerSpawn = 3;

        [Tooltip("Волны из магических кругов (WaveDirector). Выключено — все враги сразу на местах.")] public bool waves = true;
        public int maxAlive = 70;
        public float crowd = 1f;

        WaveDirector wd;
        Transform group;
        GUIStyle style, bossStyle;
        float clearT = -1f;
        int spawnedTotal;
        static readonly Vector3 HivePoint = new Vector3(0f, 0f, 60f);
        static readonly Vector3[] MagePoints = { new Vector3(40f, 0f, 0f), new Vector3(-40f, 0f, 0f) };

        void Start()
        {
            NavGrid.Load();
            Snd.Build();
        }

        public WaveDirector Waves { get { return wd; } }
        /// <summary>Выпустить врагов. at — с какой группы.</summary>
        public void Launch(int at) { from = at; SpawnAll(); from = 0; }
        int from;

        public void SpawnAll()
        {
            NavGrid.Load();
            if (group != null) Destroy(group.gameObject);
            group = new GameObject("Enemies").transform;
            group.SetParent(transform, false);
            spawnedTotal = 0;
            if (waves)
            {
                if (wd == null) wd = gameObject.AddComponent<WaveDirector>();
                wd.group = group; wd.maxAlive = maxAlive; wd.crowd = crowd * Battle.CrowdScale;
                wd.pawns = pawns; wd.agnecs = agnecs; wd.hive = hive; wd.mages = mages; wd.archers = archers;
                wd.enabled = true;
                wd.Begin(from);
                clearT = -1f;
                return;
            }
            Vector3 start = ArenaData.PlayerPos;

            // Пешки — в наземных точках (кроме точек Пастыря и магов и тех, что у старта)
            if (pawns)
            {
                foreach (Vector4 sp in ArenaData.Spawns)
                {
                    if (sp.w > 0.5f) continue;
                    var pos = new Vector3(sp.x, sp.y, sp.z);
                    if ((pos - start).magnitude < 30f) continue;
                    if (hive && Flat(pos - HivePoint) < 3f) continue;
                    if (mages && (Flat(pos - MagePoints[0]) < 3f || Flat(pos - MagePoints[1]) < 3f)) continue;
                    for (int k = 0; k < pawnsPerSpawn; k++)
                    {
                        Vector3 p = pos + new Vector3((k - (pawnsPerSpawn - 1) * 0.5f) * 1.6f, 0f, (k % 2) * 1.2f);
                        if (!NavGrid.WalkAt(p, NavGrid.Small)) p = pos;
                        float yaw = Mathf.Atan2(-p.x, -p.z) * Mathf.Rad2Deg;
                        if (PawnAI.Spawn(p, yaw, group) != null) spawnedTotal++;
                    }
                }
            }
            // Агнцы — на своих местах (на постаментах и крышах стоят, на площади ходят)
            if (agnecs)
                foreach (AgnecSpot s in ArenaData.Agnecs)
                    if (AgnecAI.Spawn(s, group) != null) spawnedTotal++;
            // Пастырь и его охрана
            if (hive)
            {
                float yaw = Mathf.Atan2(start.x - HivePoint.x, start.z - HivePoint.z) * Mathf.Rad2Deg;
                var h = HiveMind.Spawn(HivePoint, yaw, group);
                if (h != null)
                {
                    spawnedTotal++;
                    h.pawnParent = group;
                    for (int i = 0; i < 6; i++)
                    {
                        Vector3 p;
                        if (!NavGrid.RandomAround(HivePoint, 3f, 8f, NavGrid.Small, out p)) continue;
                        var pa = PawnAI.Spawn(p, yaw + Random.Range(-40f, 40f), group);
                        if (pa == null) continue;
                        pa.guardCenter = h.transform;
                        h.guards.Add(pa);
                        spawnedTotal++;
                    }
                }
            }
            if (mages)
                foreach (Vector3 mp in MagePoints)
                {
                    float yaw = Mathf.Atan2(-mp.x, -mp.z) * Mathf.Rad2Deg;
                    if (MageAI.Spawn(mp, yaw, group) != null) spawnedTotal++;
                }
            if (archers)
                foreach (Vector4 sp in ArenaData.Spawns)
                {
                    if (sp.w < 0.5f) continue;
                    var pos = new Vector3(sp.x, sp.y, sp.z);
                    float yaw = Mathf.Atan2(-pos.x, -pos.z) * Mathf.Rad2Deg;
                    if (ArcherAI.Spawn(pos, yaw, group) != null) spawnedTotal++;
                }
            clearT = -1f;
            Debug.Log("IMAGO: врагов на арене — " + spawnedTotal + ".");
        }

        static float Flat(Vector3 d) { d.y = 0f; return d.magnitude; }

        /// <summary>Заново всё, что было (F5).</summary>
        public void ResetAll()
        {
            ClearAll();
            var guns = FindAnyObjectByType<HeroGuns>();
            if (guns != null) guns.ResetAll();
            Battle.Restart();
            var hh = HeroHealth.Instance;
            if (hh != null) hh.Restore();
            SpawnAll();
        }

        /// <summary>Пустая арена: ни врагов, ни снарядов, ни крови; новые не выходят.</summary>
        public void ClearAll()
        {
            if (wd != null) { wd.DropOrders(); wd.Idle(); wd.enabled = false; }
            spawnedTotal = 0; clearT = -1f;
            var list = new List<Enemy>(Enemy.All);
            foreach (var e in list) if (e != null) Destroy(e.gameObject);
            Enemy.All.Clear();
            Transform fx = Fx.Root;
            for (int i = fx.childCount - 1; i >= 0; i--) Destroy(fx.GetChild(i).gameObject);
            MageWall.Active.Clear();
            HeroMotor.Dynamic.Clear();
            Gore.Clear(); HeroOrbs.Clear();
            if (Casings.I != null) Casings.I.Clear();
            City.Restore();
        }

        void Update()
        {
            float dt = Time.deltaTime;
            var hh = HeroHealth.Instance;
            if (hh != null) NavGrid.Tick(hh.Feet, dt);
            if (Inp.Test(K.F5)) ResetAll();
            if (Inp.Test(K.F6)) Enemy.Paused = !Enemy.Paused;
            if (Inp.Test(K.F7) && hh != null) hh.godMode = !hh.godMode;
            if (Inp.Test(K.F8))
            {
                var list = new List<Enemy>(Enemy.All);
                foreach (var e in list) if (e != null && !e.dead) e.Kill();
                if (wd != null) wd.DropOrders();
            }
            Separate(dt);
            if (!waves && Enemy.All.Count == 0 && spawnedTotal > 0 && clearT < 0f) clearT = 0f;
            if (clearT >= 0f) clearT += dt;
        }

        // враги на земле не налезают друг на друга; героя расталкивают
        void Separate(float dt)
        {
            var all = Enemy.All;
            for (int i = 0; i < all.Count; i++)
            {
                Enemy a = all[i];
                if (a == null || a.dead || a.flying) continue;
                Vector3 pa = a.transform.position;
                for (int j = i + 1; j < all.Count; j++)
                {
                    Enemy b = all[j];
                    if (b == null || b.dead || b.flying) continue;
                    if (a.Rising || b.Rising) continue;
                    Vector3 d = b.transform.position - pa;
                    if (Mathf.Abs(d.y) > 2f) continue;
                    d.y = 0f;
                    float min = a.radius + b.radius, m = d.magnitude;
                    if (m >= min || m < 1e-4f) continue;
                    Vector3 push = d / m * (min - m) * Mathf.Min(1f, dt * 10f);
                    float wa = b.radius / min, wb = a.radius / min;    // лёгкого толкают сильнее
                    TryMove(a, -push * wa);
                    TryMove(b, push * wb);
                }
            }
            var hh = HeroHealth.Instance;
            if (hh == null || hh.Dead || hh.Motor == null || hh.Motor.Flying) return;
            Vector3 hf = hh.Feet;
            for (int i = 0; i < all.Count; i++)
            {
                Enemy e = all[i];
                if (e == null || e.dead || e.flying || e.Rising) continue;
                Vector3 d = hf - e.transform.position;
                if (d.y < -1.7f || d.y > e.height - 0.3f) continue;
                d.y = 0f;
                float min = e.radius + 0.45f, m = d.magnitude;
                if (m >= min) continue;
                Vector3 n = m > 1e-4f ? d / m : -e.transform.forward;
                hh.Motor.Shove(n * (min - m) * 0.8f);
            }
        }

        static void TryMove(Enemy e, Vector3 d)
        {
            Vector3 p = e.transform.position + d;
            if (NavGrid.WalkAt(p, e.navMask) || !NavGrid.WalkAt(e.transform.position, e.navMask)) e.transform.position = p;
        }

        /// <summary>Рисует поверх кадра; зовёт RetroCamera по порядку.</summary>
        public void Paint()
        {
            if (Battle.Paused) return;
            if (style == null)
            {
                style = new GUIStyle(GUI.skin.label) { richText = true, alignment = TextAnchor.LowerRight };
                bossStyle = new GUIStyle(GUI.skin.label) { alignment = TextAnchor.MiddleCenter, padding = new RectOffset(0, 0, 0, 0), wordWrap = false, clipping = TextClipping.Overflow };
            }
            int fs = Mathf.Max(12, Screen.height / 48);
            style.fontSize = fs;
            int nP = 0, nA = 0, nM = 0, nL = 0, nH = 0;
            Enemy boss = null;
            foreach (var e in Enemy.All)
            {
                if (e == null || e.dead) continue;
                if (e is PawnAI) nP++; else if (e is AgnecAI) nA++; else if (e is MageAI) nM++; else if (e is ArcherAI) nL++; else if (e is HiveMind) nH++;
                if (e.boss && e.alerted) boss = e;
            }
            string txt = Lang.T("Послушники") + " " + nP + "   " + Lang.T("Агнцы") + " " + nA + "   " + Lang.T("Маги") + " " + nM + "   " + Lang.T("Лучники") + " " + nL + (nH > 0 ? "   " + Lang.T("Пастырь") : "") +
                         "\n" + Lang.T("F5 — заново") + "   F6 — " + Lang.T(Enemy.Paused ? "<b>ИИ стоит</b>" : "пауза ИИ") + "   " + Lang.T("F7 — бессмертие   F8 — убить всех") +
                         "";
            var r = new Rect(16f, Screen.height * 0.40f, Screen.width - 32f, Screen.height * 0.31f);
            Color old = GUI.color;
            if (ImagoArena.Help)
            {
                GUI.color = Ink.Gui(new Color(0f, 0f, 0f, 0.85f));
                GUI.Label(new Rect(r.x + 2f, r.y + 2f, r.width, r.height), txt, style);
                GUI.color = old;
                GUI.Label(r, txt, style);
            }

            Boss(boss);
        }

        // ---------------------------------------------------------------- полоса Пастыря: как .fh-boss в приложении
        float lag = 1f, seen;

        void Boss(Enemy boss)
        {
            if (Event.current.type != EventType.Repaint) return;
            float dt = Mathf.Min(0.1f, Time.unscaledDeltaTime), k = Ink.K;
            seen = Mathf.MoveTowards(seen, boss != null ? 1f : 0f, dt * 2f);
            if (boss == null) { lag = 1f; return; }
            float f = Mathf.Clamp01(boss.hp / boss.maxHp), w = Mathf.Min(520f * k, Screen.width * 0.58f), h = 11f * k, x = (Screen.width - w) * 0.5f, y0 = HeroHud.Active ? HeroHud.Brow + 14f * k : Screen.height * 0.06f, y = y0 + 20f * k, a = seen;
            lag += (f - lag) * Mathf.Min(1f, dt * 2.5f);
            if (Ink.Begin())
            {
                Color line = new Color(1f, 0.94f, 0.88f, 0.22f * a), back = new Color(0.047f, 0.031f, 0.027f, 0.62f * a), warm = new Color(1f, 0.88f, 0.72f, a);
                Ink.Box(x - k, y - k, w + 2f * k, h + 2f * k, line, line); Ink.Box(x, y, w, h, back, back);
                Ink.Box(x, y, w * Mathf.Max(lag, f), h, warm, warm);
                if (boss.invulnerable) Ink.Box(x, y, w * f, h, new Color(0.96f, 0.96f, 1f, a), new Color(0.66f, 0.66f, 0.82f, a));
                else Ink.Box(x, y, w * f, h, new Color(0.96f, 0.54f, 0.85f, a), new Color(0.64f, 0.14f, 0.50f, a));
                Color cut = new Color(0.04f, 0.016f, 0.03f, 0.85f * a);
                for (int i = 1; i <= 3; i++) Ink.Box(x + w * (1f - i * 0.111f), y, 2f * k, h, cut, cut);      // три куска скорлупы
                Ink.End();
            }
            bossStyle.font = Ink.Letters; bossStyle.fontStyle = FontStyle.Normal; bossStyle.fontSize = Mathf.RoundToInt(13f * k);
            string s = Lang.T(boss.title).ToUpper();
            float gap = 5.2f * k, all = -gap;
            for (int i = 0; i < s.Length; i++) all += Wide(s.Substring(i, 1)) + gap;
            float at = (Screen.width - all) * 0.5f;
            Color old = GUI.color;
            for (int i = 0; i < s.Length; i++)                                 // разрядка между буквами
            {
                string c = s.Substring(i, 1);
                float q = Wide(c);
                var r = new Rect(at - 20f * k, y0 - 2f * k, q + 40f * k, 18f * k);
                GUI.color = Ink.Gui(new Color(0f, 0f, 0f, 0.8f * a)); GUI.Label(new Rect(r.x, r.y + 1.2f * k, r.width, r.height), c, bossStyle);
                GUI.color = Ink.Gui(new Color(1f, 0.95f, 0.90f, a)); GUI.Label(r, c, bossStyle);
                at += q + gap;
            }
            GUI.color = old;
        }

        float Wide(string c) { return bossStyle.CalcSize(new GUIContent(c)).x; }
    }
}
