using System;
using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Меню игры: главное, оружие, управление, настройки, пауза, смерть, победа.
    /// Всё нажимается мышью или с клавиатуры: стрелки (WASD) — выбор, Enter — нажать, Esc — назад. Рисуется в сетке 720 строк и само подстраивается под экран.
    /// Рисование и нажатия разделены: Paint только рисует и запоминает, где что лежит, Update разбирает мышь и клавиши.
    /// </summary>
    [DefaultExecutionOrder(-60)]
    public class GameMenu : MonoBehaviour
    {
        public enum Page { None, Main, Weapons, Settings, Graphics, Controls, Pause, Dead, Won, Renew, Load }
        public static GameMenu I;
        /// <summary>Открытый экран; None — идёт бой.</summary>
        public Page page = Page.None;
        /// <summary>Клавиши проверки (F1–F8, V, R) — только в редакторе Unity и только если включены в настройках. В собранной игре их нет.</summary>
        public static bool TestKeys { get; private set; }
        /// <summary>Сила тряски камеры, 0..1.</summary>
        public static float ShakeK = 1f;

        public EnemyDirector director;
        public RetroCamera retro;
        HeroMotor motor; HeroGuns guns; HeroHealth health;
        Page root = Page.Main;                                       // куда возвращает Esc
        int who, best, from, fights;
        float defSens, wonT, playT, looseT, doneT, t;
        int tab;                                                     // раздел на экране «Графика»
        float lx = M, sw = 420f;                                     // где начинаются строки настроек и ширина ползунка
        string sure = "";                                            // «Точно?» — вторым нажатием
        int seenSlot, seenKind;
        bool rebinding; K rebind;
        bool newBest;

        class Spot { public Rect r; public string id; public Action act; public Action<int> step; public Action<float> drag; }
        List<Spot> spots = new List<Spot>(), next = new List<Spot>();
        string focus = "", grab = "";
        Vector2 mouse0;
        float k = 1f, W = 1280f;
        const float H = 720f, M = 64f;
        string hint = "";

        GUIStyle left, mid, right, wrap, dial;
        Texture2D icons;

        static readonly Color Cream = new Color(1f, 0.95f, 0.92f), Soft = new Color(0.86f, 0.76f, 0.71f), Dim = new Color(0.66f, 0.57f, 0.53f), Accent = new Color(0.85f, 0.27f, 0.18f),
                              Gold = new Color(1f, 0.72f, 0.46f), Hover = new Color(1f, 0.36f, 0.24f), Chosen = new Color(0.72f, 0.21f, 0.14f), Plate = new Color(0.050f, 0.041f, 0.043f), Lit = new Color(0.20f, 0.15f, 0.14f), Edge = new Color(0.17f, 0.135f, 0.13f), Groove = new Color(0.25f, 0.205f, 0.195f), Shade = Color.black;

        static readonly string[] DiffText = { "Урон по тебе вдвое меньше, врагов меньше", "Как задумано", "Полный урон и вся толпа" };
        static readonly string[] WhoNames = { "СО ВСЕМИ", "ПАСТЫРЬ", "БЕЗ ВРАГОВ" };
        static readonly string[] WhoText = { "Весь бой, в конце Пастырь", "Только босс и его паства", "Просто осмотреть карту и привыкнуть к движению" };
        // урон, дальность, скорость — по пять делений (те же, что в приложении)
        static readonly int[] Bars = { 253, 254, 243, 513, 523, 532, 345, 444, 344, 333, 343, 421, 541, 551, 531, 551 };

        class Bind { public K key; public string name; public Bind(K k, string n) { key = k; name = n; } }
        static readonly Bind[] Binds =
        {
            new Bind(K.W, "Вперёд"), new Bind(K.S, "Назад"), new Bind(K.A, "Влево"), new Bind(K.D, "Вправо"), new Bind(K.Space, "Прыжок"), new Bind(K.Shift, "Рывок"),
            new Bind(K.Ctrl, "Подкат, в воздухе — удар вниз"), new Bind(K.F, "Огонь"), new Bind(K.E, "Способность оружия"), new Bind(K.Q, "Цепь"), new Bind(K.Tab, "Колесо оружия (держать)"), new Bind(K.X, "Прошлое оружие"),
        };

        void Awake() { I = this; Inp.LoadBinds(); }
        void OnDestroy() { if (I == this) I = null; }

        void Start()
        {
            motor = GetComponent<HeroMotor>(); guns = GetComponent<HeroGuns>(); health = GetComponent<HeroHealth>();
            icons = Ink.Picture("Arsenal/gun_icons");
            defSens = motor.sensitivity;
            who = Mathf.Clamp(PlayerPrefs.GetInt("imago_who", 0), 0, 2); best = PlayerPrefs.GetInt("imago_best", 0); fights = PlayerPrefs.GetInt("imago_fights", 0);
            LoadSettings();
            Updater.Begin();
            if (Site.AtBase) Arrive();
            else if (Site.Straight) { Site.Straight = false; goTo = Site.Square; beginIn = 3; Battle.Hold(true, 0f); Go(Page.Load, ""); }      // прямо из штаба в бой
            else OpenMain();
        }

        // ================================================================ поле боя и штаб

        int goTo, goIn = -1, beginIn = -1;
        bool goStraight;

        /// <summary>Перейти в другое место: сначала экран загрузки, через пару кадров — сама загрузка.</summary>
        void Travel(int to, bool straight)
        {
            goTo = to; goStraight = straight; goIn = 3;
            PlayerPrefs.Save();
            Battle.Hold(true, 0f);
            Go(Page.Load, "");
        }

        // пришли в штаб: ходим сразу, без меню
        void Arrive()
        {
            motor.Place(ArenaData.PlayerPos, ArenaData.PlayerYaw);
            root = Page.Pause; playT = 0f;
            Resume();
        }

        void LoadSettings()
        {
            motor.sensitivity = PlayerPrefs.GetFloat("imago_sens", defSens);
            TestKeys = Application.isEditor && PlayerPrefs.GetInt("imago_test", 0) == 1;
            Snd.Volume = PlayerPrefs.GetFloat("imago_sfx", 0.8f); Snd.MusicVolume = PlayerPrefs.GetFloat("imago_mus", 0.7f);
            Gfx.Load();
        }

        // ================================================================ переходы

        void Go(Page p, string first)
        {
            page = p; focus = first; grab = ""; sure = ""; rebinding = false; mouse0 = Inp.MousePos();
            Cursor.lockState = CursorLockMode.None; Cursor.visible = true;
        }

        public void OpenMain()
        {
            if (director != null) director.ClearAll();
            motor.Place(ArenaData.PlayerPos, ArenaData.PlayerYaw);
            if (health != null) health.Revive();
            root = Page.Main; from = 0;
            HeroView.Hidden = true;
            Battle.Hold(true, 1f);                                   // за меню живой город: пепел летит, костры горят
            Go(Page.Main, "go");
        }

        /// <summary>Начать бой. at — с какой группы врагов (0 — с начала).</summary>
        public void Fight(int at)
        {
            if (director != null) director.ClearAll();
            motor.Place(ArenaData.PlayerPos, ArenaData.PlayerYaw);
            if (health != null) health.Revive();
            if (guns != null) guns.ResetAll();
            Battle.Restart();
            if (director != null && who < 2) director.Launch(at);
            from = at; wonT = 0f; playT = 0f; newBest = false;
            fights++; PlayerPrefs.SetInt("imago_fights", fights);
            Resume();
        }

        /// <summary>«В бой» из меню: с кем — как выбрано.</summary>
        void Begin() { Fight(who == 1 ? WaveDirector.BossIndex : 0); }

        void Resume()
        {
            page = Page.None; sure = ""; grab = ""; looseT = 0f;
            HeroView.Hidden = false;
            PlayerPrefs.Save();
            Inp.EatMouse();                                          // щелчок по кнопке — не выстрел
            Cursor.lockState = CursorLockMode.Locked; Cursor.visible = false;
            Battle.Hold(false, 1f);
        }

        void OpenPause()
        {
            root = Page.Pause;
            Battle.Hold(true, 0f);
            Snd.Play("click");
            Go(Page.Pause, "resume");
        }

        void OpenEnd(Page p)
        {
            int s = Battle.Score;
            if (s > best) { best = s; newBest = true; PlayerPrefs.SetInt("imago_best", best); PlayerPrefs.Save(); }
            var w = director != null ? director.Waves : null;
            from = p == Page.Dead && w != null ? Mathf.Max(0, w.Wave) : 0;
            root = p;
            Battle.Hold(true, 0f);
            Go(p, "again");
        }

        void Back()
        {
            if (page == Page.Load || (page == Page.Renew && Updater.Busy)) return;          // пока обновляется — ждём здесь
            if (page == Page.Weapons || page == Page.Settings || page == Page.Graphics || page == Page.Controls || page == Page.Renew)
            {
                string f = page == Page.Renew ? "upd" : page == Page.Weapons ? "guns" : page == Page.Settings ? "set" : page == Page.Graphics ? "gfx" : "keys";
                PlayerPrefs.Save(); Snd.Play("click");
                Go(root, f);
            }
            else if (page == Page.Pause) { Snd.Play("click"); Resume(); }
        }

        void Quit()
        {
            PlayerPrefs.Save();
#if UNITY_EDITOR
            UnityEditor.EditorApplication.isPlaying = false;
#else
            Application.Quit();
#endif
        }

        void OnApplicationFocus(bool on) { if (!on && page == Page.None && motor != null && (health == null || !health.Dead)) OpenPause(); }      // свернул игру — пауза

        // ================================================================ такт: клавиши и мышь

        void Update()
        {
            float dt = Mathf.Min(0.1f, Time.unscaledDeltaTime);
            t += dt;
            if (page == Page.Load) { if (goIn >= 0 && --goIn < 0) Site.Go(goTo, goStraight); if (beginIn >= 0 && --beginIn < 0) { root = Page.Pause; Begin(); } return; }
            if (page == Page.None)
            {
                playT += dt;
                if (health != null && health.DeathOver) { OpenEnd(Page.Dead); return; }
                var w = director != null ? director.Waves : null;
                if (w != null && w.Finished) { wonT += dt; if (wonT > 3.5f) { OpenEnd(Page.Won); return; } }
                if ((Inp.Down(K.Esc) || Inp.Down(K.P)) && (health == null || !health.Dead)) { OpenPause(); return; }
                looseT = Cursor.lockState == CursorLockMode.Locked ? 0f : looseT + dt;
                return;
            }
            if (page == Page.Main || root == Page.Main) { Snd.Music("calm"); Snd.Muffle(20000f); Snd.Loop("l_amb", 0.8f); }
            Updater.Tick(dt);
            if (page == Page.Main && Updater.Busy) Go(Page.Renew, "");
            if (page == Page.Renew && Updater.State == Updater.St.Ready) { doneT += dt; if (doneT > 2.5f) { PlayerPrefs.Save(); Updater.Restart(); } }
            if (rebinding) { Rebind(); return; }
            Keys();
            if (page != Page.None) Mouse();
        }

        Spot Find(string id) { foreach (var s in spots) if (s.id == id) return s; return null; }

        void Keys()
        {
            if (Inp.Down(K.Esc) || (page == Page.Pause && Inp.Down(K.P))) { if (sure != "") sure = ""; else Back(); return; }
            int dx = (Inp.RawDown(K.Right) || Inp.RawDown(K.D) ? 1 : 0) - (Inp.RawDown(K.Left) || Inp.RawDown(K.A) ? 1 : 0);
            int dy = (Inp.RawDown(K.Down) || Inp.RawDown(K.S) ? 1 : 0) - (Inp.RawDown(K.Up) || Inp.RawDown(K.W) ? 1 : 0);
            Spot f = Find(focus);
            if (dx != 0 && f != null && f.step != null) f.step(dx);
            else if (dx != 0 || dy != 0) Move(f, dx, dy);
            if (Inp.RawDown(K.Enter) && f != null && f.act != null) { Snd.Play("click"); f.act(); }
        }

        // к ближайшей кнопке в эту сторону
        void Move(Spot f, int dx, int dy)
        {
            if (spots.Count == 0) return;
            if (f == null) { Focus(spots[0].id); return; }
            Spot b = null;
            float bd = 1e9f;
            foreach (var s in spots)
            {
                if (s == f) continue;
                float ahead, off;
                if (dy != 0)
                {
                    ahead = (s.r.center.y - f.r.center.y) * dy;
                    off = Mathf.Max(0f, Mathf.Max(s.r.x - f.r.xMax, f.r.x - s.r.xMax)) * 3f + Mathf.Abs(s.r.center.x - f.r.center.x) * 0.2f;
                }
                else
                {
                    ahead = (s.r.center.x - f.r.center.x) * dx;
                    off = Mathf.Max(0f, Mathf.Max(s.r.y - f.r.yMax, f.r.y - s.r.yMax)) * 3f + Mathf.Abs(s.r.center.y - f.r.center.y) * 0.2f;
                }
                if (ahead < 6f) continue;
                if (ahead + off < bd) { bd = ahead + off; b = s; }
            }
            if (b != null) Focus(b.id);
        }

        void Focus(string id)
        {
            if (focus == id) return;
            focus = id; Snd.Play("tick", 0.35f);
            if (sure != "" && sure != id) sure = "";
        }

        void Mouse()
        {
            Vector2 m = Inp.MousePos();
            Vector2 p = new Vector2(m.x / k, (Screen.height - m.y) / k);
            bool moved = (m - mouse0).sqrMagnitude > 1f, down = Inp.MouseDown(0);
            mouse0 = m;
            if (grab != "")
            {
                Spot g = Find(grab);
                if (g == null || !Inp.MouseHeld(0)) { grab = ""; return; }
                g.drag(Mathf.Clamp01((p.x - g.r.x) / g.r.width));
                return;
            }
            if (!moved && !down) return;
            for (int i = spots.Count - 1; i >= 0; i--)
            {
                Spot s = spots[i];
                if (!s.r.Contains(p)) continue;
                Focus(s.id);
                if (!down) return;
                if (s.drag != null) { grab = s.id; s.drag(Mathf.Clamp01((p.x - s.r.x) / s.r.width)); }
                else if (s.act != null) { Snd.Play("click"); s.act(); }
                return;
            }
        }

        void Rebind()
        {
            if (Inp.RawDown(K.Esc)) { rebinding = false; return; }
            K got;
            if (!Inp.AnyDown(out got)) return;
            foreach (var b in Binds) if (b.key != rebind && Inp.Bound(b.key) == got) Inp.SetBind(b.key, Inp.Bound(rebind));      // занята — меняются местами
            Inp.SetBind(rebind, got);
            rebinding = false; Snd.Play("click");
        }

        // «Точно?»: первое нажатие спрашивает, второе делает
        Action Ask(string id, Action a) { return () => { if (sure == id) a(); else sure = id; }; }

        // ================================================================ кирпичики (координаты — в сетке 720 строк)

        Rect R(float x, float y, float w, float h) { return new Rect(x * k, y * k, w * k, h * k); }
        void Box(float x, float y, float w, float h, Color c) { GUI.color = Ink.Gui(c); GUI.DrawTexture(R(x, y, w, h), Texture2D.whiteTexture); }

        // плашка: чёрная, сплошная, с тонким краем
        void Slab(float x, float y, float w, float h, Color c)
        {
            if (c == Plate) { Box(x, y, w, h, Edge); x += 1f; y += 1f; w -= 2f; h -= 2f; }
            Box(x, y, w, h, c);
        }

        void Txt(float x, float y, float w, float h, string s, float size, Color c, GUIStyle g)
        {
            g.fontSize = Mathf.Max(8, Mathf.RoundToInt(size * k));
            GUI.color = Ink.Gui(c);
            GUI.Label(R(x, y, w, h), Lang.T(s), g);
        }

        // размер букв, при котором строка влезает в ширину w
        float Fit(string s, float size, float w, GUIStyle g)
        {
            g.fontSize = Mathf.Max(8, Mathf.RoundToInt(size * k));
            float n = g.CalcSize(new GUIContent(Lang.T(s))).x;
            return n <= w * k ? size : Mathf.Max(8f / k, size * w * k / n - 0.5f);
        }

        bool Hot(string id) { return focus == id; }

        Spot Put(float x, float y, float w, float h, string id, Action act)
        {
            var s = new Spot { r = new Rect(x, y, w, h), id = id, act = act };
            next.Add(s);
            return s;
        }

        void Btn(float x, float y, float w, float h, string id, string s, Action act, bool main = false, string tip = null)
        {
            bool hot = Hot(id);
            if (main) Box(x, y, w, h, hot ? Hover : Accent); else Slab(x, y, w, h, hot ? Lit : Plate);
            if (hot) { Box(x, y, 5f, h, main ? Cream : Gold); if (tip != null) hint = tip; }
            string t = sure == id ? "Точно? Нажми ещё раз" : s;
            Txt(x + 24f, y, w - 30f, h, t, Fit(t, main ? 25f : 20f, w - 40f, left), sure == id ? Gold : Cream, left);
            Put(x, y, w, h, id, act);
        }

        // выбор одного из нескольких
        void Pick(float x, float y, float w, float h, string id, string[] names, int cur, Action<int> set, string[] tips)
        {
            float g = 8f, bw = (w - g * (names.Length - 1)) / names.Length;
            for (int i = 0; i < names.Length; i++)
            {
                int n = i;
                string me = id + i;
                float bx = x + i * (bw + g);
                bool hot = Hot(me), on = i == cur;
                Slab(bx, y, bw, h, on ? (hot ? Hover : Chosen) : hot ? Lit : Plate);
                if (hot) { Box(bx, y + h - 3f, bw, 3f, Gold); if (tips != null) hint = tips[i]; }
                Txt(bx, y, bw, h, names[i], Fit(names[i], 16f, bw - 10f, mid), on || hot ? Cream : Soft, mid);
                Put(bx, y, bw, h, me, () => set(n));
            }
        }

        void Slider(float y, string id, string name, float v, float a, float b, float step, string shown, Action<float> set, string tip)
        {
            float x = lx + 330f, n = Mathf.InverseLerp(a, b, v);
            bool hot = Hot(id);
            if (hot) { Slab(lx, y - 6f, sw + 480f, 44f, Plate); hint = tip; }
            Txt(lx + 16f, y, 310f, 32f, name, Fit(name, 19f, 304f, left), hot ? Cream : Soft, left);
            Box(x, y + 13f, sw, 6f, Groove); Box(x, y + 13f, sw * n, 6f, Accent); Box(x + sw * n - 6f, y + 4f, 12f, 24f, hot ? Gold : Cream);
            Txt(x + sw + 24f, y, 120f, 32f, shown, 19f, Cream, left);
            var s = Put(x, y - 4f, sw, 40f, id, null);
            s.drag = q => set(a + Mathf.Round((b - a) * q / step) * step);
            s.step = d => set(Mathf.Clamp(v + d * step, a, b));
        }

        void Choice(float y, string id, string name, string[] names, int cur, Action<int> set, string tip)
        {
            bool hot = focus.StartsWith(id) && (focus.Length == id.Length + 1);
            if (hot) { Slab(lx, y - 6f, sw + 480f, 44f, Plate); hint = tip; }
            Txt(lx + 16f, y, 310f, 32f, name, Fit(name, 19f, 304f, left), hot ? Cream : Soft, left);
            Pick(lx + 330f, y - 2f, sw, 36f, id, names, cur, set, null);
        }

        static Rect Icon(int s, int v) { return new Rect(s / 6f, 1f - (v + 1) / 3f, 1f / 6f, 1f / 3f); }
        void Gun(float x, float y, float w, int s, int v, float a) { Ink.Pic(icons, R(x, y, w, w * 0.5f), Icon(s, v), a); }

        static string Clock(float s) { int n = Mathf.FloorToInt(s); return n / 60 + ":" + (n % 60).ToString("00"); }

        // ================================================================ экраны

        /// <summary>Рисует поверх кадра; зовёт RetroCamera по порядку.</summary>
        public void Paint()
        {
            if (Event.current.type != EventType.Repaint) return;
            if (left == null)
            {
                left = new GUIStyle(GUI.skin.label) { fontStyle = FontStyle.Bold, alignment = TextAnchor.MiddleLeft, wordWrap = false, clipping = TextClipping.Overflow, padding = new RectOffset(0, 0, 0, 0) };
                mid = new GUIStyle(left) { alignment = TextAnchor.MiddleCenter };
                dial = new GUIStyle(mid) { font = Ink.Letters, fontStyle = FontStyle.Normal };
                right = new GUIStyle(left) { alignment = TextAnchor.MiddleRight };
                wrap = new GUIStyle(left) { alignment = TextAnchor.UpperLeft, wordWrap = true, fontStyle = FontStyle.Normal };
            }
            k = Mathf.Min(Screen.height / H, Screen.width / 1180f); W = Screen.width / k;
            Color old = GUI.color;
            next.Clear(); hint = "";
            if (page == Page.None) Playing();
            else
            {
                float sh = Screen.height / k;
                Box(0f, 0f, W, sh, new Color(Shade.r, Shade.g, Shade.b, page == Page.Main ? 0.83f : 0.90f));      // весь экран ровно, без светлой половины (он, 24.12)
                switch (page)
                {
                    case Page.Main: Home(); break;
                    case Page.Weapons: Weapons(); break;
                    case Page.Settings: Settings(); break;
                    case Page.Graphics: Graphics(); break;
                    case Page.Controls: Controls(); break;
                    case Page.Renew: Renew(); break;
                    case Page.Pause: Pause(); break;
                    case Page.Dead: End("Иконоборец пал", true); break;
                    case Page.Load: Loading(sh); break;
                    default: End("Пастырь повержен", false); break;
                }
                if (hint != "") Txt(M, 664f, W - M * 2f, 26f, hint, 17f, Cream, left);
                if (page != Page.Load) Txt(M, 688f, W - M * 2f, 20f, page == Page.Main ? "Мышь или стрелки — выбор     Enter — нажать" : "Мышь или стрелки — выбор     Enter — нажать     Esc — назад", 13f, Dim, left);
            }
            var o = spots; spots = next; next = o;
            GUI.color = old;
        }

        // в бою: только то, без чего не обойтись
        void Playing()
        {
            if (Gfx.Meter && AirView.I != null && retro != null) Txt(14f, 6f, 420f, 20f, Mathf.RoundToInt(AirView.I.Fps) + " (" + Mathf.RoundToInt(AirView.I.Low) + ")   " + Mathf.RoundToInt(retro.Size.x) + "×" + Mathf.RoundToInt(retro.Size.y), 14f, Cream, left);
            if (Site.AtBase)
            {
                string at = looseT > 0.4f ? "Щёлкни мышью, чтобы продолжить" : guns != null && guns.Refused > 0f ? "В штабе не стреляют" : Stands.I != null ? Stands.I.Hint() : null;
                if (at != null) Tell(560f, at, 20f, Cream);
                else if (playT < 9f) Tell(560f, Lang.T("Штаб Голиада") + "     Esc — " + Lang.T("пауза, оттуда в бой"), 17f, new Color(1f, 0.94f, 0.88f, Mathf.Clamp01((9f - playT) * 1.5f)));
                return;
            }
            if (looseT > 0.4f) Tell(420f, "Щёлкни мышью, чтобы продолжить", 20f, Cream);
            else if (fights <= 3 && playT < 9f)
            {
                float a = Mathf.Clamp01((9f - playT) * 1.5f);
                Tell(118f, Inp.Name(K.Shift) + " — " + Lang.T("рывок") + "     " + Inp.Name(K.Q) + " — " + Lang.T("цепь") + "     " + Inp.Name(K.E) + " — " + Lang.T("способность") + "     " + Lang.T("держи") + " " + Inp.Name(K.Tab) + " — " + Lang.T("выбрать оружие") + "     Esc — " + Lang.T("пауза"), 15f, new Color(1f, 0.95f, 0.92f, a));
            }
        }

        /// <summary>Строка поверх боя: буквы приборов с тёмной подложкой.</summary>
        void Tell(float y, string s, float size, Color c)
        {
            Txt(0f, y + 1.5f, W, 26f, s, size, new Color(0f, 0f, 0f, 0.75f * c.a), dial); Txt(1f, y + 1f, W, 26f, s, size, new Color(0f, 0f, 0f, 0.5f * c.a), dial);
            Txt(0f, y, W, 26f, s, size, c, dial);
        }

        void Title(string s, string sub)
        {
            Txt(M, 52f, 900f, 52f, s, 42f, Cream, left);
            if (sub != null) Txt(M, 100f, W - M * 2f, 26f, sub, 17f, Soft, left);
        }

        void Home()
        {
            Txt(M, 64f, 340f, 76f, "IMAGO", 68f, Cream, left);
            Txt(M + 3f, 138f, 340f, 26f, "Площадь Ковчега", 18f, Soft, left);
            float y = 214f;
            Btn(M, y, 320f, 76f, "go", "В бой", Begin, true); y += 92f;
            Btn(M, y, 320f, 50f, "base", "Штаб", () => Travel(Site.Base, false), false, "Пройтись по генеральскому штабу: твоя комната, арсенал, ангары, зал генерала"); y += 56f;
            Btn(M, y, 320f, 50f, "guns", "Оружие", OpenGuns, false, "Выбрать, с чем идти: пять мест, в каждом три вида"); y += 56f;
            Btn(M, y, 320f, 50f, "keys", "Управление", () => Go(Page.Controls, "bind0"), false, "Все кнопки, их можно поменять"); y += 56f;
            Btn(M, y, 320f, 50f, "set", "Настройки", () => Go(Page.Settings, "sens"), false, "Мышь, звук, язык"); y += 56f;
            Btn(M, y, 320f, 50f, "gfx", "Графика", OpenGfx, false, "Готовые варианты для MacBook и каждая мелочь отдельно"); y += 56f;
            Btn(M, y, 320f, 50f, "quit", "Выйти", Quit);

            if (Updater.State != Updater.St.Off)
            {
                bool fresh = Updater.State == Updater.St.New;
                Btn(W - M - 320f, 72f, 320f, 54f, "upd", fresh ? Lang.T("Обновить до") + " " + Updater.Next : "Обновление", () => Go(Page.Renew, "do"), fresh, "Новая версия ставится сама, прогресс остаётся");
            }

            float x = 480f, w = W - x - M;
            Txt(x, 206f, w, 24f, "Твоё оружие", 17f, Gold, left);
            Loadout(x, 236f, w, true);
            Txt(x, 398f, w, 24f, "Сложность", 17f, Gold, left);
            Pick(x, 428f, w, 48f, "diff", Battle.DiffNames, Battle.Difficulty, i => { Battle.Difficulty = i; }, DiffText);
            Txt(x, 498f, w, 24f, "С кем", 17f, Gold, left);
            Pick(x, 528f, w, 48f, "who", WhoNames, who, i => { who = i; PlayerPrefs.SetInt("imago_who", i); }, WhoText);
            if (best > 0) Txt(x, 596f, w, 24f, Lang.T("Лучший счёт") + ": " + best, 17f, Soft, left);
        }

        // ход обновления: Updater.cs
        void Renew()
        {
            Updater.St s = Updater.State;
            Title("Обновление", Lang.T("Стоит версия") + " " + Updater.Version);
            float y = 190f, w = Mathf.Min(900f, W - M * 2f);
            if (s == Updater.St.Working || s == Updater.St.Ready)
            {
                int at = s == Updater.St.Ready ? 3 : Updater.Step == "load" ? 0 : Updater.Step == "copy" ? 1 : 2;
                for (int i = 0; i < 3; i++, y += 58f)
                {
                    Slab(M, y, 560f, 50f, i == at ? Lit : Plate); Box(M, y, 5f, 50f, i < at ? Gold : i == at ? Accent : Groove);
                    Txt(M + 24f, y, 400f, 50f, RenewSteps[i], 20f, i <= at ? Cream : Dim, left);
                    string note = i < at ? "готово" : i > at ? "" : i == 0 ? Pct(Updater.Part) : Clock(Updater.Clock);
                    Txt(M + 400f, y, 140f, 50f, note, 18f, i < at ? Gold : Cream, right);
                }
                Txt(M, y + 20f, w, 60f, s == Updater.St.Ready ? "Готово. Сейчас игра перезапустится." : "Обычно это несколько минут. Игру можно и закрыть: новая версия сама встанет на рабочий стол.", 18f, Soft, wrap);
                return;
            }
            string text, act = "Проверить ещё раз";
            Action go = Updater.Check;
            if (s == Updater.St.New)
            {
                text = Lang.T("Вышла версия") + " " + Updater.Next; act = "Обновить"; go = () => { doneT = 0f; Updater.Install(); };
                Txt(M, y + 42f, w, 150f, Lang.En ? Updater.NotesEn : Updater.NotesRu, 18f, Soft, wrap);
                Txt(M, 420f, w, 60f, "Скачает только новое, соберёт игру и перезапустит её. Рекорд и настройки останутся.", 17f, Dim, wrap);
            }
            else if (s == Updater.St.Failed)
            {
                text = "Не получилось обновить"; act = "Попробовать ещё раз"; go = () => { doneT = 0f; Updater.Install(); };
                Txt(M, y + 42f, w, 60f, Why(Updater.Reason), 18f, Soft, wrap);
                if (Updater.Detail != "") Txt(M, y + 112f, w, 100f, Updater.Detail, 14f, Dim, wrap);
            }
            else text = s == Updater.St.Checking ? "Спрашиваю у GitHub…" : s == Updater.St.NoNet ? "Не вышло спросить у GitHub. Проверь интернет." : "Это последняя версия.";
            Txt(M, y, w, 34f, text, 26f, Cream, left);
            if (s != Updater.St.Checking) Btn(M, 490f, 420f, 70f, "do", act, go, s == Updater.St.New || s == Updater.St.Failed);
            Btn(W - M - 250f, 56f, 250f, 50f, "back", "Назад", Back);
        }

        static readonly string[] RenewSteps = { "Скачиваю", "Кладу в проект", "Собираю игру" };

        static string Why(string r)
        {
            switch (r)
            {
                case "project": return "Не нашёл проект Unity на этом маке. Открой его через Unity Hub и один раз собери игру: IMAGO → Build game.";
                case "unity": return "Не нашёл Unity. Поставь её снова через Unity Hub.";
                case "open": return "Проект открыт в Unity. Закрой Unity и попробуй ещё раз.";
                case "net": return "Скачивание оборвалось. Проверь интернет и попробуй ещё раз.";
                case "file": return "Файл скачался с ошибкой. Попробуй ещё раз.";
                case "disk": return "Не получилось записать файлы. Проверь, есть ли место на диске.";
                case "license": return "Unity просит войти. Открой Unity Hub, войди и попробуй ещё раз.";
                case "long": return "Идёт слишком долго. Закрой игру, подожди и открой снова.";
                default: return "Новая версия не собралась, эта игра осталась как была. Сфотографируй этот экран и пришли.";
            }
        }

        void OpenGfx() { Go(Page.Graphics, "gmode" + Gfx.Mode); }

        void OpenGuns() { seenSlot = 0; seenKind = guns.kinds[0]; Go(Page.Weapons, "gun0" + guns.kinds[0]); }

        // шесть выбранных; щелчок открывает оружие сразу на нужном ряду
        void Loadout(float x, float y, float w, bool open)
        {
            float g = 8f, c = (w - g * (HeroGuns.Slots - 1)) / HeroGuns.Slots;
            for (int i = 0; i < HeroGuns.Slots; i++)
            {
                int n = i, v = guns.kinds[i];
                float bx = x + i * (c + g);
                string id = "load" + i;
                bool hot = open && Hot(id);
                Slab(bx, y, c, 136f, hot ? Lit : Plate);
                if (hot) { Box(bx, y + 133f, c, 3f, Gold); hint = Lang.T("Сменить") + ": " + Lang.T(HeroGuns.TypeNames[i, v]); }
                float iw = Mathf.Min(c - 8f, 150f);
                Gun(bx + (c - iw) * 0.5f, y + 14f, iw, i, v, 1f);
                Txt(bx, y + 94f, c, 20f, HeroGuns.ShortNames[i, v], 14f, Cream, mid);
                Txt(bx, y + 112f, c, 16f, HeroGuns.KindNames[i, v], 11f, Dim, mid);
                if (open) Put(bx, y, c, 136f, id, () => { seenSlot = n; seenKind = guns.kinds[n]; Go(Page.Weapons, "gun" + n + guns.kinds[n]); });
            }
        }

        void Weapons()
        {
            Title("Оружие", "Выбери по одному в каждом ряду. В бою переключаешься между этими шестью.");
            float x0 = M + 128f, dw = 320f, x2 = W - M - dw, cw = Mathf.Min(250f, (x2 - 28f - x0 - 16f) / 3f), y = 140f;
            x2 = x0 + cw * 3f + 16f + 28f;
            const float rowH = 74f;
            for (int s = 0; s < HeroGuns.Slots; s++, y += rowH + 7f)
            {
                Txt(M, y, 124f, rowH, (s + 1) + "   " + Low(Lang.T(HeroGuns.SlotNames[s])), 17f, Gold, left);
                for (int v = 0; v < HeroGuns.Kinds(s); v++)
                {
                    int a = s, b = v;
                    string id = "gun" + s + v;
                    float x = x0 + v * (cw + 8f);
                    bool hot = Hot(id), on = guns.kinds[s] == v;
                    if (hot) { seenSlot = s; seenKind = v; }
                    Slab(x, y, cw, rowH, on ? (hot ? Hover : Chosen) : hot ? Lit : Plate);
                    if (hot) Box(x, y, 4f, rowH, Gold);
                    Gun(x + cw * 0.5f - 51f, y + 2f, 102f, s, v, on || hot ? 1f : 0.75f);
                    Txt(x, y + 52f, cw, 20f, HeroGuns.TypeNames[s, v], 13f, on || hot ? Cream : Soft, mid);
                    Put(x, y, cw, rowH, id, () => { guns.kinds[a] = b; PlayerPrefs.SetInt("imago_gun" + a, b); });
                }
            }
            // справа — всё про то, на что смотришь
            int S = seenSlot, V = seenKind, q = Bars[S * 3 + V];
            float dy = 140f;
            Slab(x2, dy, dw, 482f, Plate);
            Gun(x2 + 40f, dy + 12f, 240f, S, V, 1f);
            Txt(x2 + 20f, dy + 138f, dw - 30f, 30f, HeroGuns.TypeNames[S, V], 21f, Cream, left);
            Txt(x2 + 20f, dy + 166f, dw - 30f, 20f, HeroGuns.KindNames[S, V], 13f, Dim, left);
            Txt(x2 + 20f, dy + 196f, dw - 30f, 20f, "Огонь", 14f, Gold, left);
            Txt(x2 + 20f, dy + 217f, dw - 40f, 44f, HeroGuns.FireText[S, V], 16f, Cream, wrap);
            Txt(x2 + 20f, dy + 266f, dw - 30f, 20f, Lang.T("Способность") + ": " + Lang.T(HeroGuns.AbilityNames[S, V]).ToLower(), 14f, Gold, left);
            Txt(x2 + 20f, dy + 287f, dw - 40f, 64f, HeroGuns.AbilityText[S, V], 16f, Cream, wrap);
            Bar5(x2 + 20f, dy + 360f, "Урон", q / 100); Bar5(x2 + 20f, dy + 386f, "Дальность", q / 10 % 10); Bar5(x2 + 20f, dy + 412f, "Скорость", q % 10);
            Txt(x2 + 20f, dy + 446f, dw - 30f, 22f, guns.kinds[S] == V ? "Выбрано" : "Нажми, чтобы взять", 15f, guns.kinds[S] == V ? Gold : Soft, left);
            Btn(W - M - 250f, 56f, 250f, 50f, "back", "Готово", Back, true);
        }

        void Bar5(float x, float y, string s, int n)
        {
            Txt(x, y, 110f, 20f, s, 15f, Soft, left);
            for (int i = 0; i < 5; i++) Box(x + 112f + i * 34f, y + 6f, 29f, 8f, i < n ? Accent : Groove);
        }

        static string Low(string s) { return s.Length < 2 ? s : s.Substring(0, 1) + s.Substring(1).ToLower(); }
        static string Pct(float v) { return Mathf.RoundToInt(v * 100f) + "%"; }
        static readonly string[] LangNames = { "English", "Русский" };
        static readonly string[] OnOff = { "Выключено", "Включено" };

        void Settings()
        {
            Title("Настройки", "Сохраняются сами.");
            float y = 146f; const float D = 48f;
            lx = M; sw = 420f;
            Slider(y, "sens", "Скорость взгляда", motor.sensitivity, 0.3f, 6f, 0.1f, motor.sensitivity.ToString("0.0"), v => { motor.sensitivity = v; PlayerPrefs.SetFloat("imago_sens", v); }, "Насколько быстро поворачивается голова от мыши или тачпада"); y += D;
            Slider(y, "sfx", "Звуки", Snd.Volume, 0f, 1f, 0.05f, Pct(Snd.Volume), v => { Snd.Volume = v; PlayerPrefs.SetFloat("imago_sfx", v); }, "Выстрелы, враги, шаги"); y += D;
            Slider(y, "mus", "Музыка", Snd.MusicVolume, 0f, 1f, 0.05f, Pct(Snd.MusicVolume), v => { Snd.MusicVolume = v; PlayerPrefs.SetFloat("imago_mus", v); }, "Громкость музыки"); y += D;
            Choice(y, "lang", "Язык", LangNames, Lang.En ? 0 : 1, i => Lang.Set(i == 0), "Вывески и надписи города тоже на этом языке"); y += D;
            if (!Application.isEditor) { Choice(y, "full", "Во весь экран", OnOff, Screen.fullScreen ? 1 : 0, i => { Screen.fullScreen = i == 1; }, "Окно или весь экран"); y += D; }
            if (Application.isEditor) Choice(y, "test", "Клавиши проверки", OnOff, TestKeys ? 1 : 0, i => { TestKeys = i == 1; PlayerPrefs.SetInt("imago_test", i); }, "Для разработки: V — полёт, R — на старт, F4 — точки карты, F7 — бессмертие, F8 — убить всех, F1 — список");
            Btn(W - M - 250f, 56f, 250f, 50f, "back", "Готово", Back, true);
            Btn(M, 610f, 330f, 42f, "reset", "Вернуть как было", Ask("reset", ResetSettings), false, "Все настройки — как при первом запуске");
        }

        void ResetSettings()
        {
            foreach (string s in new[] { "imago_sens", "imago_test", "imago_sfx", "imago_mus" }) PlayerPrefs.DeleteKey(s);
            LoadSettings(); sure = "";
        }

        // раздел слева, строки справа; крутнул готовый вариант — он становится «Своей»
        void Graphics()
        {
            Title("Графика", null);
            Pick(M, 112f, 900f, 46f, "gmode", Gfx.ModeNames, Gfx.Mode, i => Gfx.Pick(i), Gfx.ModeTips);
            tab = Mathf.Clamp(tab, 0, Gfx.Groups.Length - 1);
            for (int i = 0; i < Gfx.Groups.Length; i++)
            {
                int n = i;
                string id = "gtab" + i;
                bool hot = Hot(id), on = i == tab;
                float y0 = 182f + i * 46f;
                Slab(M, y0, 236f, 40f, on ? Chosen : hot ? Lit : Plate);
                if (hot) Box(M, y0, 4f, 40f, Gold);
                Txt(M + 18f, y0, 214f, 40f, Gfx.Groups[i].name, Fit(Gfx.Groups[i].name, 16f, 206f, left), on || hot ? Cream : Soft, left);
                Put(M, y0, 236f, 40f, id, () => { tab = n; });
            }
            lx = M + 256f; sw = Mathf.Min(420f, W - M - lx - 480f);
            Gfx.Group g = Gfx.Groups[tab];
            float y = 186f, step = Mathf.Min(47f, 460f / g.list.Length);
            foreach (Gfx.Tune q in g.list)
            {
                Gfx.Tune a = q;
                float v = Gfx.Now[a.key];
                if (a.names == null) Slider(y, "g_" + a.key, a.name, v, a.a, a.b, a.step, a.show(v), x => Gfx.Set(a.key, x), a.tip);
                else Choice(y, "g_" + a.key, a.name, a.names, Near(a.vals, v), i => Gfx.Set(a.key, a.vals[i]), a.tip);
                y += step;
            }
            Btn(W - M - 250f, 52f, 250f, 46f, "back", "Готово", Back, true);
            Btn(M, 560f, 236f, 40f, "gfps", Gfx.Meter ? "Счётчик: включён" : "Счётчик: выключен", () => Gfx.ShowMeter(!Gfx.Meter), false, "Показывает в бою, сколько кадров в секунду и какой чёткости картинка");
            Btn(M, 606f, 236f, 40f, "reset", "Как было", Ask("reset", () => { Gfx.Reset(); sure = ""; }), false, "Вернуть «M5 Max · Идеал»");
        }

        static int Near(float[] a, float v)
        {
            int b = 0;
            for (int i = 1; i < a.Length; i++) if (Mathf.Abs(a[i] - v) < Mathf.Abs(a[b] - v)) b = i;
            return b;
        }

        static readonly string[] Tips =
        {
            "Мышь: левая кнопка — огонь, правая — способность. 1–6 — оружие сразу.",
            "Прыгать можно три раза подряд, у стены — ещё три.",
            "В рывке ты неуязвим. Рывок и сразу прыжок — далёкий прыжок.",
            "Удар вниз давит врагов. Прыжок сразу после него — высоко вверх.",
            "Цепь тянет тебя к стене и к крупным, а мелких — к тебе.",
            "Кровь рядом с тобой лечит, синие шарики тоже.",
        };

        void Controls()
        {
            Title("Управление", "Нажми на строку, потом на новую клавишу.");
            float w = Mathf.Min(470f, (W - M * 2f - 24f) * 0.5f);
            for (int i = 0; i < Binds.Length; i++)
            {
                Bind b = Binds[i];
                float x = M + (i / 6) * (w + 24f), y = 144f + (i % 6) * 46f;
                string id = "bind" + i;
                bool hot = Hot(id), wait = rebinding && rebind == b.key;
                Slab(x, y, w, 40f, wait ? Chosen : hot ? Lit : Plate);
                if (hot) Box(x, y, 4f, 40f, Gold);
                Txt(x + 18f, y, w - 160f, 40f, b.name, 17f, hot || wait ? Cream : Soft, left);
                Txt(x + w - 200f, y, 184f, 40f, wait ? "нажми клавишу" : Inp.Name(b.key), 17f, wait ? Cream : Gold, right);
                Put(x, y, w, 40f, id, () => { rebinding = true; rebind = b.key; });
            }
            Txt(M, 432f, 400f, 24f, "Полезно знать", 17f, Gold, left);
            for (int i = 0; i < Tips.Length; i++) Txt(M, 460f + i * 24f, W - M * 2f, 24f, Tips[i], 16f, Soft, left);
            Btn(W - M - 250f, 56f, 250f, 50f, "back", "Готово", Back, true);
            Btn(M, 614f, 330f, 40f, "reset", "Вернуть как было", Ask("reset", () => { Inp.ResetBinds(); sure = ""; }), false, "Все клавиши — как при первом запуске");
        }

        void Stats(float x, float y, float w)
        {
            float c = w / 3f;
            string[] a = { "Счёт", "Убито", "Время" }, b = { Battle.Score.ToString(), Battle.Kills.ToString(), Clock(Battle.Clock) };
            for (int i = 0; i < 3; i++) { Txt(x + i * c, y, c, 24f, a[i], 16f, Dim, left); Txt(x + i * c, y + 24f, c, 44f, b[i], 34f, Cream, left); }
        }

        void Pause()
        {
            Txt(M, 80f, 340f, 60f, "Пауза", 46f, Cream, left);
            float y = 190f, x = 480f, w = W - x - M;
            Btn(M, y, 320f, 76f, "resume", "Продолжить", () => Resume(), true); y += 92f;
            Btn(M, y, 320f, 54f, "keys", "Управление", () => Go(Page.Controls, "bind0")); y += 62f;
            Btn(M, y, 320f, 54f, "set", "Настройки", () => Go(Page.Settings, "sens")); y += 62f;
            Btn(M, y, 320f, 54f, "gfx", "Графика", OpenGfx); y += 62f;
            if (Site.AtBase)
            {
                Btn(M, y, 320f, 54f, "fight", "В бой", () => Travel(Site.Square, true), false, "На площадь, с тем оружием, что с тобой"); y += 62f;
                Btn(M, y, 320f, 54f, "menu", "В главное меню", () => Travel(Site.Square, false));
                Txt(x, 206f, w, 24f, "С тобой", 17f, Gold, left);
                Loadout(x, 236f, w, false);
                return;
            }
            Btn(M, y, 320f, 54f, "again", "Начать заново", Ask("again", Begin), false, "Бой начнётся с самого начала"); y += 62f;
            Btn(M, y, 320f, 54f, "menu", "В главное меню", Ask("menu", OpenMain), false, "Там можно сменить оружие и сложность. Этот бой закончится");
            Stats(x, 200f, Mathf.Min(w, 560f));
            Txt(x, 306f, w, 24f, "С тобой", 17f, Gold, left);
            Loadout(x, 336f, w, false);
        }

        // экран загрузки: он и остаётся на экране, пока место строится
        void Loading(float sh)
        {
            Box(0f, 0f, W, sh, Color.black);
            Txt(M, 560f, W - M * 2f, 60f, goTo == Site.Base ? "Штаб Голиада" : "Площадь Ковчега", 44f, Cream, left);
            Txt(M, 616f, W - M * 2f, 26f, "Загрузка", 17f, Soft, left);
        }

        void End(string title, bool dead)
        {
            Txt(M, 72f, W - M * 2f, 60f, title, 44f, Cream, left);
            float y = 190f, x = 480f, w = W - x - M;
            Btn(M, y, 320f, 76f, "again", "Ещё раз", () => Fight(dead ? from : who == 1 ? WaveDirector.BossIndex : 0), true, dead && from > 0 ? "Продолжить с тех врагов, на которых остановился" : null); y += 92f;
            if (dead && from > 0) { Btn(M, y, 320f, 54f, "zero", "С самого начала", Begin); y += 62f; }
            Btn(M, y, 320f, 54f, "guns", "Сменить оружие", OpenGuns, false, "Потом вернёшься сюда"); y += 62f;
            Btn(M, y, 320f, 54f, "set", "Настройки", () => Go(Page.Settings, "sens")); y += 62f;
            Btn(M, y, 320f, 54f, "menu", "В главное меню", OpenMain);
            Stats(x, 200f, Mathf.Min(w, 560f));
            if (best > 0) Txt(x, 276f, w, 26f, newBest ? "Новый рекорд" : Lang.T("Лучший счёт") + ": " + best, 18f, newBest ? Gold : Soft, left);
            Txt(x, 326f, w, 24f, "С тобой", 17f, Gold, left);
            Loadout(x, 356f, w, false);
        }

        // ================================================================ вид за главным меню: медленно оглядываемся со старта

        void LateUpdate()
        {
            if (page == Page.None || root != Page.Main || motor == null || motor.cam == null) return;
            motor.cam.position = ArenaData.PlayerPos + new Vector3(Mathf.Sin(t * 0.07f) * 1.2f, 3.1f + Mathf.Sin(t * 0.11f) * 0.15f, 0f);
            motor.cam.rotation = Quaternion.Euler(-4f + Mathf.Sin(t * 0.09f) * 1.2f, ArenaData.PlayerYaw + Mathf.Sin(t * 0.05f) * 9f, 0f);
        }
    }
}
