using System;
using System.Collections.Generic;
using System.Globalization;
using System.Reflection;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Imago
{
    /// <summary>
    /// Настройки графики: что можно крутить, готовые варианты под MacBook Pro 14 (M5 Max), сохранение и «держать плавность».
    /// Те же, что в приложении на компьютере (js/game/gfx.js). Экран — GameMenu (страница «Графика»).
    /// </summary>
    public static class Gfx
    {
        public class Tune
        {
            public string key, name, tip;
            public float a, b, step;                 // ползунок: от, до, шаг
            public Func<float, string> show;
            public string[] names; public float[] vals;      // кнопки вместо ползунка
        }
        public class Group { public string name; public Tune[] list; }

        static string Pct(float v) { return Mathf.RoundToInt(v * 100f) + "%"; }
        static string Metres(float v) { return Mathf.RoundToInt(v) + Lang.T(" м"); }
        static Tune S(string key, string name, string tip, float a, float b, float step, Func<float, string> show) { return new Tune { key = key, name = name, tip = tip, a = a, b = b, step = step, show = show }; }
        static Tune B(string key, string name, string tip, string[] names, params float[] vals) { return new Tune { key = key, name = name, tip = tip, names = names, vals = vals }; }
        static readonly string[] OnOff = { "Выкл", "Вкл" };

        public static readonly Group[] Groups =
        {
            new Group { name = "Чёткость", list = new[]
            {
                S("scale", "Чёткость картинки", "100% — родные точки экрана. Больше — ещё глаже края, меньше — быстрее", 0.4f, 1.5f, 0.05f, Pct),
                B("hold", "Держать плавность", "Если кадров не хватает, игра сама чуть убавит чёткость, а потом вернёт", OnOff, 0f, 1f),
                B("fps", "Кадров в секунду", "Меньше — ноутбук тише и дольше живёт", new[] { "30", "60", "120", "Все" }, 30f, 60f, 120f, 0f),
                B("aa", "Сглаживание краёв", "Убирает лесенки на краях", new[] { "Выкл", "2×", "4×", "8×" }, 1f, 2f, 4f, 8f),
                S("sharp", "Резкость", "Подчёркивает мелкие детали", 0f, 1f, 0.05f, Pct),
                B("aniso", "Чёткость пола вдаль", "Пол не мылится, когда смотришь вдоль него", new[] { "1×", "4×", "8×", "16×" }, 1f, 4f, 8f, 16f),
                B("retro", "Ретро-картинка", "Крупные пиксели и дрожание углов, как на PS1", OnOff, 0f, 1f),
            } },
            new Group { name = "Свет и тени", list = new[]
            {
                B("shadow", "Тени врагов", "Настоящие повторяют тело, ложатся на стены и ступени", new[] { "Выкл", "Пятна", "Настоящие" }, 0f, 1f, 2f),
                B("shq", "Чёткость теней", "Сколько точек в карте теней", new[] { "Средняя", "Высокая", "Предел" }, 1024f, 2048f, 4096f),
                S("shdark", "Сила теней", "Насколько тени тёмные", 0f, 1.6f, 0.05f, Pct),
                B("shsoft", "Мягкость теней", "Край тени: ровный или размытый", new[] { "Чёткие", "Мягкие", "Мягче" }, 0f, 1f, 2f),
                S("shfar", "Тени видны на", "Дальше — только пятна под ногами", 16f, 90f, 2f, Metres),
                B("lamps", "Свет от выстрелов", "Сколько вспышек разом освещают город", new[] { "Выкл", "5", "8", "16" }, 0f, 5f, 8f, 16f),
                B("ao", "Тени в углах", "Глубина в щелях, под вещами и между плитами", new[] { "Выкл", "Есть", "Густые" }, 0f, 1f, 2f),
                B("rays", "Лучи солнца", "Закат пробивается сквозь дымку между домами", new[] { "Выкл", "Есть", "Чёткие" }, 0f, 1f, 2f),
                B("mirror", "Отражения в лужах", "Мокрый асфальт отражает город", new[] { "Выкл", "Простые", "Полные", "Предел" }, 0f, 1f, 2f, 3f),
                S("bloom", "Свечение", "Ореол вокруг неона, огня и выстрелов", 0f, 1.6f, 0.05f, Pct),
            } },
            new Group { name = "Магия и выстрелы", list = new[]
            {
                B("warp", "Искажение воздуха", "Волны от взрывов, жар, линза чёрной дыры", OnOff, 0f, 1f),
                B("lens", "Кровь на стекле", "Брызги на стекле шлема", OnOff, 0f, 1f),
                B("crack", "Трещины на стекле", "От сильного урона. Сами исчезают за несколько секунд", OnOff, 0f, 1f),
            } },
            new Group { name = "Город", list = new[]
            {
                S("far", "Мелочи видны на", "Болты, решётки, карнизы. Дальше — упрощённые", 24f, 240f, 6f, v => v >= 240f ? Lang.T("весь город") : Metres(v)),
                B("grain", "Зерно поверхностей", "Царапины и поры вблизи", OnOff, 0f, 1f),
                S("ash", "Пепел и искры", "Что летает в воздухе", 0f, 2f, 0.1f, Pct),
            } },
            new Group { name = "Кровь", list = new[]
            {
                S("blood", "Сколько крови", "Капли, пятна, клубы", 0.2f, 2f, 0.1f, Pct),
                B("gibs", "Органов и кусков разом", "Старые пропадают, когда мест не хватает", new[] { "60", "150", "300", "600" }, 60f, 150f, 300f, 600f),
                B("keep", "Кровь и органы лежат", "Потом впитываются", new[] { "15 с", "30 с", "1 мин", "2 мин" }, 15f, 30f, 60f, 120f),
                B("bodies", "Тела лежат", "Потом истлевают и исчезают", new[] { "3 с", "6 с", "12 с", "30 с" }, 3f, 6f, 12f, 30f),
            } },
            new Group { name = "Камера", list = new[]
            {
                S("fov", "Угол обзора", "Больше — шире видно и быстрее кажется бег", 70f, 110f, 1f, v => Mathf.RoundToInt(v) + "°"),
                S("shake", "Тряска", "От выстрелов, ударов и взрывов", 0f, 1.5f, 0.05f, Pct),
            } },
            new Group { name = "Цвет", list = new[]
            {
                S("bright", "Яркость", "Вся картинка светлее или темнее", 0.7f, 1.5f, 0.05f, Pct), S("contrast", "Контраст", "Разница между светлым и тёмным", 0.8f, 1.3f, 0.05f, Pct), S("color", "Сочность", "Насыщенность цвета", 0f, 1.6f, 0.05f, Pct),
            } },
        };

        /// <summary>Набор значений: ключ настройки → число.</summary>
        public class Look : Dictionary<string, float>
        {
            public Look() { }
            public Look(Look o) { foreach (var p in o) this[p.Key] = p.Value; }
        }

        static Look Make(float scale, float hold, float sharp, float shfar, float mirror, float far, float ash, float blood, float gibs, float keep, float bodies)
        {
            return new Look
            {
                { "scale", scale }, { "hold", hold }, { "fps", 0f }, { "aa", 4f }, { "sharp", sharp }, { "aniso", 16f }, { "retro", 0f }, { "shadow", 2f }, { "shq", 4096f }, { "shdark", 1f }, { "shsoft", 2f }, { "shfar", shfar }, { "lamps", 16f }, { "ao", 2f },
                { "rays", 2f }, { "mirror", mirror }, { "bloom", 1f }, { "warp", 1f }, { "lens", 1f }, { "crack", 1f }, { "far", far }, { "grain", 1f }, { "ash", ash }, { "blood", blood }, { "gibs", gibs }, { "keep", keep }, { "bodies", bodies }, { "fov", 88f }, { "shake", 1f }, { "bright", 1f }, { "contrast", 1f }, { "color", 1f }
            };
        }
        public static readonly string[] ModeNames = { "Своя", "M5 Max · Идеал", "M5 Max · Предел" };
        public static readonly string[] ModeTips = { "Каждую мелочь крутишь сам", "MacBook Pro 14: красиво и ровно", "MacBook Pro 14: вообще всё на максимум" };
        static readonly Look[] Presets = { Make(1f, 1f, 0.25f, 60f, 2f, 96f, 1.3f, 1.3f, 300f, 30f, 6f), Make(1.4f, 0f, 0.15f, 90f, 3f, 240f, 2f, 2f, 600f, 60f, 6f) };

        /// <summary>0 — своя, 1 и 2 — готовые.</summary>
        public static int Mode { get; private set; }
        static Look own = new Look(Presets[0]);
        public static Look Now { get { return Mode == 0 ? own : Presets[Mode - 1]; } }
        public static bool Meter;
        /// <summary>Настоящие тени включены (враги и куски их бросают).</summary>
        public static bool RealShadows { get; private set; }
        /// <summary>0 — без теней под ногами, 1 — пятна и длинная тень, 2 — только касание: остальное настоящее.</summary>
        public static int ShadowMode { get; private set; }
        public static bool Warp { get; private set; }
        /// <summary>До скольких метров видны настоящие тени.</summary>
        public static float ShadowFar { get { return used["shfar"]; } }

        static Look used = Presets[0];
        static float s = 1f;
        static int trim, cap;

        // ================================================================ сохранение

        public static void Load()
        {
            Mode = Mathf.Clamp(PlayerPrefs.GetInt("imago_gfx", 1), 0, 2); Meter = PlayerPrefs.GetInt("imago_meter", 0) == 1;
            own = new Look(Presets[0]);
            string was = PlayerPrefs.GetString("imago_gfx_own", "");
            foreach (string p in was.Split(';'))
            {
                string[] q = p.Split('=');
                float v;
                if (q.Length == 2 && own.ContainsKey(q[0]) && float.TryParse(q[1], NumberStyles.Float, CultureInfo.InvariantCulture, out v)) own[q[0]] = v;
            }
            if (!was.Contains("bodies=")) own["keep"] = Mathf.Min(own["keep"], 60f);      // до 3.6.0 кровь и куски могли лежать весь бой
            float k = own["keep"];
            own["keep"] = k < 22f ? 15f : k < 45f ? 30f : k < 90f ? 60f : 120f;
            Restart();
        }

        static void Save()
        {
            string t = "";
            foreach (var p in own) t += p.Key + "=" + p.Value.ToString("0.###", CultureInfo.InvariantCulture) + ";";
            PlayerPrefs.SetInt("imago_gfx", Mode); PlayerPrefs.SetString("imago_gfx_own", t); PlayerPrefs.SetInt("imago_meter", Meter ? 1 : 0);
        }

        public static void Pick(int m) { Mode = m; Save(); Restart(); }
        public static void ShowMeter(bool on) { Meter = on; Save(); }

        /// <summary>Крутнул ползунок в готовом варианте — он становится своим, начиная с этих же значений.</summary>
        public static void Set(string key, float v)
        {
            if (Mode != 0) { own = new Look(Now); Mode = 0; }
            if (Mathf.Abs(own[key] - v) < 0.0001f) return;
            own[key] = v; Save(); Restart();
        }

        public static void Reset() { own = new Look(Presets[0]); Mode = 1; Meter = false; Save(); Restart(); }

        // ================================================================ применить

        static readonly int ShK = Shader.PropertyToID("_ImagoShK"), GrainId = Shader.PropertyToID("_ImagoGrainOff");
        static UniversalRenderPipelineAsset asset;
        static readonly Dictionary<string, object> was = new Dictionary<string, object>();      // что стояло в настройках URP до нас — вернём, когда игра остановится

        /// <summary>Что снять, когда совсем тяжело: по одному шагу.</summary>
        static Look Lighten(Look q, int n)
        {
            if (n <= 0) return q;
            var o = new Look(q);
            o["rays"] = 0f;
            if (n > 1) o["ao"] = 0f;
            if (n > 2) o["mirror"] = Mathf.Min(o["mirror"], 1f);
            if (n > 3) o["shadow"] = Mathf.Min(o["shadow"], 1f);
            if (n > 4) { o["far"] = Mathf.Min(o["far"], 30f); o["aa"] = Mathf.Min(o["aa"], 2f); }
            return o;
        }

        static void Apply()
        {
            Look q = used = Lighten(Now, trim);
            ShadowMode = Mathf.RoundToInt(q["shadow"]); RealShadows = ShadowMode > 1; Warp = q["warp"] > 0.5f;
            RetroCamera r = RetroCamera.I;
            if (r != null) r.Look(q["retro"] > 0.5f, s, Mathf.RoundToInt(q["aa"]), Mathf.RoundToInt(q["mirror"]), q["bloom"], new Vector4(q["bright"], q["contrast"], q["color"], q["sharp"] + (s < 0.75f ? 0.15f : 0f)));
            Live.Use = Mathf.RoundToInt(q["lamps"]);
            ArenaLod.NearDistance = q["far"];
            int an = Mathf.RoundToInt(q["aniso"]);
            if (ArenaData.Atlas != null) ArenaData.Atlas.anisoLevel = an;
            if (ArenaData.Emission != null) ArenaData.Emission.anisoLevel = an;
            Shader.SetGlobalFloat(GrainId, q["grain"] > 0.5f ? 0f : 1f);
            FxBuilder.AshAmount(q["ash"] * 0.5f);
            Gore.Set(q["blood"], Mathf.RoundToInt(q["gibs"]), q["keep"]);
            Limbs.Set(Mathf.RoundToInt(Mathf.Min(60f, 5f + q["gibs"] * 0.11f)), q["bodies"]);
            if (Casings.I != null) Casings.I.Set(Mathf.RoundToInt(q["gibs"] * 0.6f), q["keep"]);
            HeroVisor.BloodOn = q["lens"] > 0.5f;
            HeroGlass.On = q["crack"] > 0.5f;
            GameMenu.ShakeK = q["shake"];
            if (HeroHealth.Instance != null && HeroHealth.Instance.Motor != null) HeroHealth.Instance.Motor.fieldOfView = q["fov"];
            if (AirView.I != null) AirView.I.Look(Mathf.RoundToInt(q["ao"]), Mathf.RoundToInt(q["rays"]));
            Shader.SetGlobalVector(ShK, new Vector4(SunMap() ? 1f : 0f, RealShadows ? 1f : 0f, q["shdark"], 0f));

            int fps = cap > 0 ? cap : Mathf.RoundToInt(q["fps"]);
            // 60 на экране в 120 Гц — показывать каждый кадр ровно два обновления экрана: без этого кадры идут неровно, и движение дёргается
            double beats = fps > 0 ? Screen.currentResolution.refreshRateRatio.value / fps : 1.0;
            int even = Mathf.RoundToInt((float)beats);
            bool exact = even >= 1 && even <= 4 && Mathf.Abs((float)beats - even) < 0.05f;
            QualitySettings.vSyncCount = exact ? even : 0;
            Application.targetFrameRate = exact ? -1 : fps;
            QualitySettings.anisotropicFiltering = AnisotropicFiltering.Enable;
            if (Palette.Sun != null) { Palette.Sun.shadows = !RealShadows ? LightShadows.None : q["shsoft"] < 0.5f ? LightShadows.Hard : LightShadows.Soft; Palette.Sun.shadowStrength = 1f; }
            Pipeline(q);
        }

        // Настройки самого URP: тени, сглаживание, картинка для луж. Часть из них закрыта от скриптов — тогда ставим напрямую; не вышло — остаётся как в шаблоне Unity.
        static void Pipeline(Look q)
        {
            if (asset == null) asset = UniversalRenderPipeline.asset;
            if (asset == null) return;
            Poke("msaaSampleCount", "m_MSAA", Mathf.Max(1, Mathf.RoundToInt(q["aa"])));
            Poke("renderScale", "m_RenderScale", 1f);
            Poke("supportsHDR", "m_SupportsHDR", true);
            Poke("opaqueDownsampling", "m_OpaqueDownsampling", 0);
            Quiet();
            if (!RealShadows) return;
            Poke("supportsMainLightShadows", "m_MainLightShadowsSupported", true);
            Poke("mainLightShadowmapResolution", "m_MainLightShadowmapResolution", Mathf.RoundToInt(q["shq"]));
            Poke("shadowDistance", "m_ShadowDistance", q["shfar"]);
            Poke("shadowCascadeCount", "m_ShadowCascadeCount", 4);
            Poke("supportsSoftShadows", "m_SoftShadowsSupported", true);
            Poke("softShadowQuality", "m_SoftShadowQuality", q["shsoft"] > 1.5f ? 3 : 2);
        }

        static void Poke(string prop, string field, object v)
        {
            const BindingFlags any = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic;
            try
            {
                Type t = typeof(UniversalRenderPipelineAsset);
                PropertyInfo p = t.GetProperty(prop, any);
                MethodInfo set = p != null ? p.GetSetMethod(true) : null;
                FieldInfo f = t.GetField(field, any);
                if (set != null)
                {
                    if (!was.ContainsKey(prop)) was[prop] = p.GetValue(asset, null);
                    set.Invoke(asset, new[] { Fit(v, p.PropertyType) });
                }
                else if (f != null)
                {
                    if (!was.ContainsKey(field)) was[field] = f.GetValue(asset);
                    f.SetValue(asset, Fit(v, f.FieldType));
                }
            }
            catch (Exception e) { Debug.LogWarning("IMAGO: настройка URP «" + prop + "» не далась, остаётся как в шаблоне. " + e.Message); }
        }

        static readonly List<ScriptableRendererFeature> muted = new List<ScriptableRendererFeature>();

        // В шаблоне Universal 3D включено своё затенение углов. Наши шейдеры его не читают — картинке оно ничего не даёт, а стоит дорого: ради него URP каждый кадр
        // второй раз рисует весь город (глубина и нормали) и ещё считает сами углы. Углы у нас свои (IMAGO/Air). Выключаем на время игры.
        static void Quiet()
        {
            if (muted.Count > 0) return;
            try
            {
                FieldInfo f = typeof(UniversalRenderPipelineAsset).GetField("m_RendererDataList", BindingFlags.Instance | BindingFlags.NonPublic);
                ScriptableRendererData[] all = f != null ? (ScriptableRendererData[])f.GetValue(asset) : null;
                if (all == null) return;
                foreach (ScriptableRendererData d in all)
                {
                    if (d == null) continue;
                    foreach (ScriptableRendererFeature x in d.rendererFeatures)
                        if (x != null && x.isActive && x.GetType().Name == "ScreenSpaceAmbientOcclusion") { x.SetActive(false); muted.Add(x); }
                }
            }
            catch (Exception e) { Debug.LogWarning("IMAGO: затенение URP не выключилось, игра пойдёт медленнее. " + e.Message); }
        }

        static object Fit(object v, Type t) { return t.IsEnum ? Enum.ToObject(t, v) : Convert.ChangeType(v, t); }

        /// <summary>Игра остановлена: вернуть настройкам URP то, что было.</summary>
        public static void Restore()
        {
            foreach (ScriptableRendererFeature x in muted) if (x != null) x.SetActive(true);
            muted.Clear();
            if (asset == null) return;
            const BindingFlags any = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic;
            foreach (var w in was)
            {
                try
                {
                    PropertyInfo p = typeof(UniversalRenderPipelineAsset).GetProperty(w.Key, any);
                    if (p != null) p.GetSetMethod(true).Invoke(asset, new[] { w.Value });
                    else typeof(UniversalRenderPipelineAsset).GetField(w.Key, any).SetValue(asset, w.Value);
                }
                catch (Exception) { }
            }
            was.Clear(); asset = null;
        }

        // ---------------------------------------------------------------- городская карта солнца (Arena/arena_sun)

        static Texture2D sun;
        static bool sunTried;
        /// <summary>Городская карта солнца на месте; SunX, SunY — куда на ней падает точка мира.</summary>
        public static bool HasSunMap { get { return sun != null; } }
        public static Vector4 SunX { get; private set; }
        public static Vector4 SunY { get; private set; }

        static bool SunMap()
        {
            if (sun != null) return true;
            if (sunTried) return false;
            sunTried = true;
            var ta = Resources.Load<TextAsset>("Arena/arena_sun");
            if (ta == null) { Debug.LogError("IMAGO: нет Resources/Arena/arena_sun.bytes — не будет лучей солнца и тени от домов на врагах."); return false; }
            byte[] b = ta.bytes;
            int n = BitConverter.ToInt32(b, 4);
            const int head = 56;
            if (b.Length < head + n * n * 2 || !SystemInfo.SupportsTextureFormat(TextureFormat.R16)) { Debug.LogWarning("IMAGO: карта солнца не подошла этой видеокарте."); return false; }
            var px = new byte[n * n * 2];
            Buffer.BlockCopy(b, head, px, 0, px.Length);
            sun = new Texture2D(n, n, TextureFormat.R16, false, true) { name = "IMAGO_SunMap", filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
            sun.LoadRawTextureData(px);
            sun.Apply(false, true);
            Shader.SetGlobalTexture("_ImagoSunMap", sun);
            string[] names = { "_ImagoSunX", "_ImagoSunY", "_ImagoSunZ" };
            for (int i = 0; i < 3; i++)
            {
                var row = new Vector4(BitConverter.ToSingle(b, 8 + i * 16), BitConverter.ToSingle(b, 12 + i * 16), BitConverter.ToSingle(b, 16 + i * 16), BitConverter.ToSingle(b, 20 + i * 16));
                Shader.SetGlobalVector(names[i], row);
                if (i == 0) SunX = row; else if (i == 1) SunY = row;
            }
            return true;
        }

        /// <summary>Игра запущена заново (в редакторе прошлые значения остаются в памяти).</summary>
        public static void Forget() { sun = null; sunTried = false; asset = null; was.Clear(); muted.Clear(); }

        // ================================================================ держать плавность (makeHold в js/game/gfx.js)

        const float Floor = 0.6f;
        static float sum, clock, t0, s0 = 1f, roof = 9f, roofT, sys, hz = 60f, w1, w2, w3;      // w — три самых долгих кадра: случайная заминка не повод мутить картинку
        static int n, skip, good, k0;
        static bool down;

        static void Put() { Apply(); skip = 6; Zero(); }
        static void Zero() { sum = w1 = w2 = w3 = 0f; n = 0; }
        static void Restart() { s = Now["scale"]; trim = cap = 0; good = 0; sys = 0f; down = false; roof = 9f; Put(); }

        public static float Scale { get { return s; } }

        /// <summary>dt — сколько прошло между кадрами на самом деле, в секундах. Не хватает кадров — убавляет чёткость, потом самое тяжёлое; отпустило — возвращает.</summary>
        public static void Tick(float dt)
        {
            if (dt > 0.25f) { Zero(); return; }
            clock += dt;
            if (skip > 0) { skip--; return; }
            sum += dt;
            if (dt > w1) { w3 = w2; w2 = w1; w1 = dt; } else if (dt > w2) { w3 = w2; w2 = dt; } else if (dt > w3) w3 = dt;
            if (++n < 40) return;
            float a = (sum - w1 - w2 - w3) / (n - 3);
            Zero();
            if (a < 0.0105f) hz = 120f;
            Look q = Now;
            if (q["hold"] < 0.5f || q["retro"] > 0.5f) return;
            if (sys > 0f && a < sys * 0.82f) sys = 0f;
            float fps = cap > 0 ? cap : q["fps"], want = Mathf.Max(1f / (fps > 0f ? fps : hz), sys), low = Mathf.Min(Floor, q["scale"]);
            if (a > want * 1.14f && a > 0.0072f)
            {
                good = 0;
                if (!down) { down = true; t0 = a; s0 = s; k0 = trim; roof = trim > 0 ? 9f : Mathf.Min(roof, s); roofT = clock + 90f; }
                if (s > low + 0.01f) { s = Mathf.Max(low, s - (a > want * 1.5f ? 0.10f : 0.06f)); Put(); }
                else if (want < 0.012f && q["fps"] < 1f && cap == 0) { cap = 60; s = q["scale"]; down = false; roof = 9f; Put(); }      // 120 не выходит — лучше ровные 60 и чёткая картинка
                else if (trim < 5) { trim++; Put(); }
                else if (a > t0 * 0.93f) { sys = a; s = s0; trim = k0; down = false; roof = 9f; Put(); }      // убавил всё, а быстрее не стало — значит, держит не картинка
                return;
            }
            down = false;
            if (clock > roofT) roof = 9f;
            float up = Mathf.Min(q["scale"], s + 0.05f);
            if (++good < 8 || !(trim > 0 || (up > s + 0.01f && up < roof - 0.01f))) return;
            good = 0;
            if (trim > 0 && s <= low + 0.01f && clock < roofT) return;
            if (trim > 0) trim--; else s = up;
            Put();
        }
    }

    /// <summary>Два прозрачных квадрата перед камерой: тени в углах и лучи солнца (шейдер IMAGO/Air). Заодно следит за плавностью.</summary>
    public class AirView : MonoBehaviour
    {
        public static AirView I;
        MeshRenderer corners, rays;
        static readonly int TapsId = Shader.PropertyToID("_Taps");
        float fps = 60f, low = 60f, worst, part;
        int count;
        /// <summary>Кадров в секунду: среднее и худший кадр за полсекунды.</summary>
        public float Fps { get { return fps; } }
        public float Low { get { return low; } }

        void Awake()
        {
            I = this;
            Shader sh = Shader.Find("IMAGO/Air");
            if (sh == null || !sh.isSupported) { Debug.LogWarning("IMAGO: нет шейдера IMAGO/Air — не будет теней в углах и лучей солнца."); return; }
            corners = Quad("Corners", sh, 0f, 2600, BlendMode.DstColor, BlendMode.Zero);
            rays = Quad("Sun Rays", sh, 1f, 2996, BlendMode.One, BlendMode.SrcAlpha);
        }

        MeshRenderer Quad(string name, Shader sh, float kind, int queue, BlendMode src, BlendMode dst)
        {
            var m = new Mesh { name = "IMAGO_" + name };
            m.vertices = new[] { new Vector3(-0.5f, -0.5f, 0f), new Vector3(0.5f, -0.5f, 0f), new Vector3(0.5f, 0.5f, 0f), new Vector3(-0.5f, 0.5f, 0f) };
            m.triangles = new[] { 0, 2, 1, 0, 3, 2 };
            m.bounds = new Bounds(Vector3.zero, Vector3.one * 4000f);
            var go = new GameObject(name);
            go.transform.SetParent(transform, false);
            go.transform.localPosition = new Vector3(0f, 0f, 1f);
            go.AddComponent<MeshFilter>().sharedMesh = m;
            var mr = go.AddComponent<MeshRenderer>();
            var mat = new Material(sh) { name = "IMAGO_" + name, renderQueue = queue };
            mat.SetFloat("_Kind", kind); mat.SetFloat("_Src", (float)src); mat.SetFloat("_Dst", (float)dst);
            mr.sharedMaterial = mat; mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false;
            return mr;
        }

        public void Look(int ao, int sun)
        {
            if (corners == null) return;
            corners.enabled = ao > 0; corners.sharedMaterial.SetFloat(TapsId, ao > 1 ? 18f : 9f);
            rays.enabled = sun > 0; rays.sharedMaterial.SetFloat(TapsId, sun > 1 ? 32f : 16f);
        }

        void Update()
        {
            float dt = Time.unscaledDeltaTime;
            Gfx.Tick(dt);
            if (dt > 0.5f) return;
            count++; part += dt; worst = Mathf.Max(worst, dt);
            if (part < 0.5f) return;
            fps = count / part; low = 1f / Mathf.Max(0.0001f, worst);
            count = 0; part = worst = 0f;
        }

        void OnDestroy() { if (I == this) I = null; Gfx.Restore(); }
    }
}
