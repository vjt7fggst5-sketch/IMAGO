using System.Diagnostics;
using UnityEngine;
using Debug = UnityEngine.Debug;

namespace Imago
{
    /// <summary>
    /// Точка входа беты IMAGO: при нажатии Play загружает карту боя «Площадь Ковчега»
    /// (геометрия и свет лежат в Resources/Arena), строит небо и эффекты и ставит героя.
    /// </summary>
    public class ImagoArena : MonoBehaviour
    {
        [Range(60f, 120f)] public float fieldOfView = 90f;

        [Header("Враги")]
        [Tooltip("Враги выходят из магических кругов по всей карте; перебил всех — выходят другие, в конце Пастырь. Выключить — все стоят на местах сразу, как раньше.")]
        public bool waves = true;
        [Tooltip("Сколько врагов может быть живо одновременно; остальные выйдут, когда освободится место.")]
        [Range(20, 120)] public int maxAlive = 70;
        [Tooltip("Множитель числа врагов.")]
        [Range(0.25f, 3f)] public float crowd = 1f;
        [Tooltip("Агнцы на своих местах: на площади ходят и бьют, на постаментах и крышах — бросают куски мрамора.")]
        public bool spawnAgnecs = true;
        [Tooltip("Пешки в наземных точках появления (по две в точке).")]
        public bool spawnPawns = true;
        [Tooltip("Пастырь (Hive Mind) с охраной из Пешек — босс.")]
        public bool spawnHive = true;
        [Tooltip("Два мага у восточной и западной точек.")]
        public bool spawnMages = true;
        [Tooltip("Четыре лучника в воздушных точках.")]
        public bool spawnArchers = true;

        RetroCamera retro;
        HeroMotor hero;
        EnemyDirector director;
        GameMenu menu;
        float buildMs, fps;
        /// <summary>Список клавиш проверки и счётчики (F1, когда они включены в настройках).</summary>
        public static bool Help;
        GUIStyle style;

        void Start()
        {
            var sw = Stopwatch.StartNew();
            transform.SetPositionAndRotation(Vector3.zero, Quaternion.identity);
            transform.localScale = Vector3.one;
            DisableSceneCamerasAndLights();

            Gfx.Forget();
            Palette.Apply(transform);
            bool ok = ArenaData.LoadData();
            CityProbes.Load();                                     // отражения города, лампы, бочки
            Tex.BuildAll();
            Mats.Build();
            Shader.SetGlobalFloat("_ImagoCalm", Site.AtBase ? 1f : 0f);
            if (ok) ok = ArenaData.Build(transform, Mats.World);

            Transform camT = SpawnPlayer();
            if (ok)
            {
                var glass = new GameObject("City Windows").AddComponent<CityWindows>();
                glass.transform.SetParent(transform, false);
                glass.Build(ArenaData.Lod);
                var clear = new GameObject("City Glass").AddComponent<CityGlass>();      // прозрачные: пустые этажи, Зал, машины, челнок
                clear.transform.SetParent(transform, false);
                clear.Build();
                var broken = new GameObject("Broken Glass").AddComponent<CityFrac>();   // трещины и куски
                broken.transform.SetParent(transform, false);
                broken.Build(glass, clear);
                var screens = new GameObject("City Screens").AddComponent<CityTv>();     // телевизоры с неоновыми вывесками
                screens.transform.SetParent(transform, false);
                screens.Build(broken);
                gameObject.AddComponent<City>().Build(glass, clear, broken, screens);    // стёкла бьются, экраны и лампы гаснут, бочки взрываются
                if (Site.AtBase)
                {
                    var stands = new GameObject("Stands").AddComponent<Stands>();        // штаб: оружие на стойках, костюм в доке
                    stands.transform.SetParent(transform, false);
                    stands.Build(hero.GetComponent<HeroGuns>());
                    var dock = new GameObject("Dock").AddComponent<DockArms>();          // роборуки дока и запасные части костюма
                    dock.transform.SetParent(transform, false);
                    dock.Build(hero.transform);
                    var mirror = new GameObject("Mirror").AddComponent<Mirror>();        // зеркало в твоей комнате: герой видит себя
                    mirror.transform.SetParent(transform, false);
                    mirror.Build(hero.transform);
                }
                else
                {
                    var cars = new GameObject("Hanging Cars").AddComponent<HangCars>();  // машины на стоянке: сбил зажим — падает на врагов
                    cars.transform.SetParent(transform, false);
                    cars.Build(clear);
                }
            }
            SkyBuilder.Build(transform, camT);
            FxBuilder.Build(transform, camT);
            gameObject.AddComponent<Shade>();                      // тени под врагами и героем
            CopiesSend.Make();
            gameObject.AddComponent<Casters>();                    // где вообще может лежать настоящая тень
            if (!Site.AtBase)
            {
                director = gameObject.AddComponent<EnemyDirector>();
                director.agnecs = spawnAgnecs; director.pawns = spawnPawns; director.hive = spawnHive;
                director.mages = spawnMages; director.archers = spawnArchers;
                director.waves = waves; director.maxAlive = maxAlive; director.crowd = crowd;
            }
            menu.director = director; menu.retro = retro;           // враги выйдут, когда нажмут «В бой»
            GameObject p = hero.gameObject;
            HeroHealth hp = p.GetComponent<HeroHealth>(); HeroGuns guns = p.GetComponent<HeroGuns>(); Battle battle = p.GetComponent<Battle>(); HeroHud hud = p.GetComponent<HeroHud>();
            retro.over = new System.Action[] { hud.Paint, hp.Paint, PaintWaves, battle.Paint, guns.Paint, Paint, menu.Paint };      // снизу вверх, меню — выше всех

            if (!Site.AtBase) gameObject.AddComponent<Warm>();                       // всё, что впервые понадобится в бою, — сейчас, а не посреди боя
            Site.Settled();
            buildMs = (float)sw.Elapsed.TotalMilliseconds;
            Debug.Log(string.Format("IMAGO: карта загружена за {0:0} мс — граней {1}, кусков {2}, коллайдеров {3}, врагов {4}.",
                                    buildMs, ArenaData.QuadCount, ArenaData.ChunkCount, ArenaData.ColliderCount, Enemy.All.Count));
        }

        void PaintWaves() { if (director == null) return; director.Paint(); if (director.Waves != null) director.Waves.Paint(); }

        void DisableSceneCamerasAndLights()
        {
            // обходим сцену сами: команды поиска по типу в разных версиях Unity называются по-разному
            foreach (GameObject g in gameObject.scene.GetRootGameObjects())
            {
                foreach (Camera c in g.GetComponentsInChildren<Camera>()) if (!c.transform.IsChildOf(transform)) c.gameObject.SetActive(false);
                foreach (Light l in g.GetComponentsInChildren<Light>()) if (!l.transform.IsChildOf(transform)) l.enabled = false;
            }
        }

        Transform SpawnPlayer()
        {
            var player = new GameObject("Player (test)");
            player.transform.SetParent(transform, false);
            player.transform.SetPositionAndRotation(ArenaData.PlayerPos, Quaternion.Euler(0f, ArenaData.PlayerYaw, 0f));

            var camGo = new GameObject("Main Camera");
            camGo.tag = "MainCamera";
            camGo.transform.SetParent(player.transform, false);
            camGo.transform.localPosition = new Vector3(0f, 1.62f, 0f);
            var cam = camGo.AddComponent<Camera>();
            cam.fieldOfView = fieldOfView;
            cam.nearClipPlane = 0.15f;
            cam.farClipPlane = 1400f;
            cam.clearFlags = CameraClearFlags.SolidColor;
            cam.backgroundColor = Palette.Fog;
            cam.allowHDR = false;
            camGo.AddComponent<AudioListener>();

            retro = camGo.AddComponent<RetroCamera>();
            camGo.AddComponent<AirView>();                       // тени в углах, лучи солнца, держатель плавности

            hero = player.AddComponent<HeroMotor>();
            hero.cam = camGo.transform;
            hero.fieldOfView = fieldOfView;
            player.AddComponent<HeroHealth>();
            var view = player.AddComponent<HeroView>();          // руки, тело, миниганы от первого лица
            view.cam = camGo.transform; view.gunsOut = true;
            var chain = player.AddComponent<HeroChain>();
            chain.cam = camGo.transform;
            var weapons = player.AddComponent<HeroGuns>();       // 5 слотов по 3 вида
            weapons.cam = camGo.transform;
            player.AddComponent<Casings>();                      // гильзы
            player.AddComponent<HeroGunView>();                  // модели в руках, диски
            player.AddComponent<HeroVisor>();                    // стекло шлема: кровь, вспышки
            player.AddComponent<HeroGlass>();                    // трещины на стекле от сильного урона
            player.AddComponent<Battle>();                       // стиль, замедление, музыка
            menu = player.AddComponent<GameMenu>();              // все меню
            player.AddComponent<HeroSlam>();                     // удар вниз по врагам
            var hud = player.AddComponent<HeroHud>();
            hud.motor = hero; hud.chain = chain; hud.weapons = weapons;
            return camGo.transform;
        }

        void Update()
        {
            if (Inp.Test(K.F1)) Help = !Help;
            float dt = Mathf.Max(0.0001f, Time.unscaledDeltaTime);
            fps = Mathf.Lerp(fps, 1f / dt, 0.05f);
        }

        /// <summary>Рисует поверх кадра; зовёт RetroCamera по порядку.</summary>
        public void Paint()
        {
            if (!Help || Battle.Paused) return;
            if (style == null)
            {
                style = new GUIStyle(GUI.skin.label);
                style.richText = true;
            }
            style.fontSize = Mathf.Max(12, Screen.height / 48);

            string head = "<b>IMAGO</b> — " + Lang.T("бета: Площадь Ковчега") + "   " + Mathf.RoundToInt(fps) + " FPS";
            string state = "";
            if (hero != null)
                state = "\n" + Lang.T("стамина") + ": " + StaminaBar(hero.Stamina) + "   " + Lang.T("прыжков") + ": " + hero.JumpsLeft + "   " + Lang.T("скорость") + ": " + Mathf.RoundToInt(hero.Speed) + " " + Lang.T("м/с") +
                        (hero.Sliding ? Lang.T("   ПОДКАТ") : "") + (hero.Slamming ? Lang.T("   УДАР ВНИЗ") : "") + (hero.Clinging ? Lang.T("   СТЕНА") : "") +
                        (hero.InLift ? Lang.T("   ЛИФТ") : "") + (hero.Flying ? Lang.T("   ПОЛЁТ") : "") + "   " + Lang.T("точка") + ": " + Lang.T(hero.PointName);
            string body = Lang.T("F4 — следующая точка карты   R — на старт   V — полёт (Q/E — вниз/вверх)") + "\n" +
                          Lang.T("F2 — разрешение   F3 — дрожание вершин") + "   (" + (retro != null ? retro.ModeLabel : "") + ")   " + Lang.T("F1 — скрыть") + state;
            string text = head + "\n" + body;

            var r = new Rect(16f, Screen.height * 0.1f, Screen.width - 32f, Screen.height * 0.5f);
            Color old = GUI.color;
            GUI.color = Ink.Gui(new Color(0f, 0f, 0f, 0.85f));
            GUI.Label(new Rect(r.x + 2f, r.y + 2f, r.width, r.height), text, style);
            GUI.color = old;
            GUI.Label(r, text, style);
        }

        // стамина полосками: ■ полное деление, □ пустое, дробь — сколько набралось в текущем
        static string StaminaBar(float st)
        {
            int full = Mathf.FloorToInt(st);
            string b = "";
            for (int i = 0; i < 3; i++) b += i < full ? "■" : "□";
            return b + (full < 3 ? " " + Mathf.RoundToInt((st - full) * 100f) + "%" : "");
        }
    }
}
