using System;
using System.Collections.Generic;
using UnityEngine;
using Random = UnityEngine.Random;

namespace Imago
{
    /// <summary>
    /// Оружие героя: 5 слотов по 3 вида и снайперская винтовка (слот 6, вид один). 1–6 — выбрать слот, та же цифра ещё раз — следующий вид, X — прошлое.
    /// Огонь — левая кнопка, нажатие тачпада или F (держать). Способность — держать E и нажать огонь (отпустил E — отмена); правая кнопка мыши — держал и отпустил.
    /// Шкала: 20 = выстрел револьвера ULTRAKILL. Обычный огонь держим в 40–85 урона в секунду, большой удар — раз в 8–16 с.
    /// Все числа — в таблице ниже. Построчно повторяет js/game/weapons.js из приложения.
    /// </summary>
    [DefaultExecutionOrder(20)]
    public class HeroGuns : MonoBehaviour
    {
        // ================================================================ числа
        const float FalconD = 20f, FalconCd = 0.45f, FanT = 0.55f, FanCd = 8f, FanD = 40f, FanR = 32f;                                 // СОКОЛ
        const float NeedleD = 9f, NeedleCd = 0.19f, NeedleBoom = 17f, NeedleR = 2.2f, NeedleAlt = 4f; const int NeedleMax = 8;           // ИГЛА
        const float SparkD = 15f, SparkCd = 0.38f, SparkArc = 9f, SparkR = 5.5f, StunCharge = 0.7f, StunD = 55f, StunT = 1.6f, StunCd = 8f;  // РАЗРЯД
        const float ShotNear = 8f, ShotFar = 22f, ShotLeft = 0.3f, ShotThrough = 0.75f, ShotPush = 7f, ShotWave = 18f, ShotWaveR = 7f, ShotWaveCos = 0.82f;   // все дробовики: до 8 м — полная сила, к 22 м — треть
        const float VolleyD = 11f, VolleyCd = 0.95f, VolleySpread = 8.5f, TripleCd = 9f, TripleK = 0.65f; const int VolleyN = 20;       // ЗАЛП
        const float MarkD = 11f, MarkCd = 0.95f, MarkSpread = 8f, MarkCharge = 0.4f, MarkAlt = 8f; const int MarkN = 18;                 // МЕТКА
        const float CoreD = 15f, CoreCd = 1.05f, CoreSpread = 7.5f, SlugMin = 80f, SlugMax = 260f, SlugFull = 1.6f, SlugOver = 2.5f, SlugCd = 6f; const int CoreN = 14;   // СЕРДЕЧНИК

        class Gat { public float d, rate, hot, heat, cool, over, spin; }
        static readonly Gat[] Gats =
        {
            new Gat { d = 3.35f, rate = 25f, hot = 12.5f, heat = 8f, cool = 3.2f, over = 2.5f, spin = 0.35f },      // ШКВАЛ
            new Gat { d = 8.5f, rate = 10f, hot = 6f, heat = 8f, cool = 3.4f, over = 2.5f, spin = 0.55f },           // ЖЕРНОВА
            new Gat { d = 7f, rate = 8f, hot = 5f, heat = 7f, cool = 3f, over = 2.5f, spin = 0.4f }                   // РОЙ
        };
        const float VentR = 6f, VentD = 80f, VentCd = 8f, VentMin = 0.25f, BraceT = 3f, BraceCd = 12f, SwarmSplash = 3f, SwarmR = 1.3f, SwarmV = 46f, SwarmTurn = 24f, LockD = 30f, LockCd = 10f;
        const int LockMax = 8;

        class Saw { public float cd, d, saw, sawT, v, alt; }
        static readonly Saw[] Saws =
        {
            new Saw { cd = 0.5f, d = 20f, saw = 5f, sawT = 4f, v = 46f, alt = 6f },                                   // ПИЛА
            new Saw { cd = 0.5f, d = 22f, saw = 4f, sawT = 2.5f, v = 52f, alt = 7f },                                 // РИКОШЕТ
            new Saw { cd = 1.0f, d = 38f, v = 30f, alt = 9f }                                                          // МЕЛЬНИЦА
        };
        const float DiscBack = 28f, RicoGain = 0.25f, GrindDps = 36f, GrindR = 2.4f, GrindT = 5.5f, GrindPull = 7f, GrindPullT = 2.2f;
        const int DiscMax = 6, RicoMax = 4, GrindMax = 2;
        const float SunD = 200f, SunB = 150f, SunR = 6f, SunV = 36f, SunCd = 9f, LanceD = 250f, LanceCd = 10f, LanceSlow = 2.2f;      // СОЛНЦЕ, КОПЬЁ
        const float NovaMin = 120f, NovaMax = 400f, NovaR0 = 3f, NovaR1 = 8f, NovaFull = 2.2f, NovaCd = 10f, WellT = 2.8f, WellD = 200f, WellR = 9f;   // СВЕРХНОВАЯ

        // ПРИГОВОР: в голову — во сколько раз сильнее (Q — в замедлении, Пастырь — отдельно), кто выжил — SnipeKnee секунд на колене; замедление длится QuietT настоящих секунд, время медленнее в QuietSlow, между тремя выстрелами QuietGap
        const float SnipeD = 200f, SnipeCd = 3f, SnipeHead = 1.75f, SnipeHeadQ = 2.5f, SnipeKnee = 1.5f, SnipeBoss = 1f, QuietT = 6f, QuietSlow = 0.25f, QuietGap = 0.45f, QuietCd = 18f; const int QuietN = 3;

        /// <summary>Цвет плазмы по видам: голубая, янтарная, пурпурная; зелёная — у винтовки.</summary>
        public static readonly EnergyPal[] Tint = { new EnergyPal(0.80f, 0.97f, 1f, 0.12f, 0.62f, 1f), new EnergyPal(1f, 0.95f, 0.72f, 1f, 0.50f, 0.08f), new EnergyPal(1f, 0.84f, 1f, 0.78f, 0.14f, 0.95f), new EnergyPal(0.86f, 1f, 0.90f, 0.05f, 0.92f, 0.40f) };
        static readonly string[] Sawn = { "pila", "rikoshet", "melnica" };      // чем пилит диск — для смертей (Deaths.cs)
        public static readonly string[] SlotNames = { "ПИСТОЛЕТ", "ДРОБОВИК", "ПУЛЕМЁТЫ", "ДИСКОМЁТ", "ПЛАЗМА", "СНАЙПЕРКА" };
        /// <summary>Сколько слотов и сколько видов в слоте: у винтовки вид один.</summary>
        public const int Slots = 6;
        public static int Kinds(int s) { return s == 5 ? 1 : 3; }
        /// <summary>Какой цвет у оружия: kind — номер (слот × 3 + вид); у винтовки свой, зелёный.</summary>
        public static int TintOf(int kind) { return kind > 14 ? 3 : kind % 3; }
        public static readonly string[,] KindNames = { { "СОКОЛ", "ИГЛА", "РАЗРЯД" }, { "ЗАЛП", "МЕТКА", "СЕРДЕЧНИК" }, { "ШКВАЛ", "ЖЕРНОВА", "РОЙ" }, { "ПИЛА", "РИКОШЕТ", "МЕЛЬНИЦА" }, { "СОЛНЦЕ", "КОПЬЁ", "СВЕРХНОВАЯ" }, { "ПРИГОВОР", "", "" } };
        public static readonly string[,] AbilityNames = { { "ВЕЕР", "ПОДРЫВ", "ОГЛУШЕНИЕ" }, { "ТРИ ЗАЛПА", "МЕТКА", "ПУЛЯ" }, { "СБРОС ЖАРА", "УПОР", "ЗАХВАТ" }, { "ОТЗЫВ", "ВЕЕР", "ЗАТЯНУТЬ" }, { "ПОДРЫВ", "ПРИЦЕЛ", "КОЛОДЕЦ" }, { "ЗАМЕДЛЕНИЕ", "", "" } };
        /// <summary>Что это такое простыми словами; одним словом — для колеса и табло; что делают огонь и способность.</summary>
        public static readonly string[,] TypeNames = { { "Пистолет", "Игломёт", "Электропистолет" }, { "Дробовик", "Дробовик с меткой", "Дробовик с тяжёлой пулей" }, { "Пулемёт", "Тяжёлый пулемёт", "Ракетница" }, { "Дискомёт", "Дискомёт с отскоком", "Большая пила" }, { "Плазменная пушка", "Пробивной луч", "Плазма с зарядкой" }, { "Снайперская винтовка", "", "" } };
        public static readonly string[,] ShortNames = { { "ПИСТОЛЕТ", "ИГЛОМЁТ", "ЭЛЕКТРО" }, { "ДРОБОВИК", "ДРОБОВИК", "ДРОБОВИК" }, { "ПУЛЕМЁТ", "ПУЛЕМЁТ", "РАКЕТНИЦА" }, { "ДИСКОМЁТ", "ДИСКОМЁТ", "ПИЛА" }, { "ПЛАЗМА", "ЛУЧ", "ПЛАЗМА" }, { "СНАЙПЕРКА", "", "" } };
        public static readonly string[,] FireText = { { "Точный выстрел. В голову — вдвое больше.", "Быстрые иглы, застревают во враге.", "Молния, перескакивает на соседей." }, { "Двадцать дробин веером. Вблизи сносит всех перед тобой.", "Восемнадцать дробин в упор.", "Четырнадцать крупных дробин в упор." }, { "Ливень пуль, пока не перегреется.", "Стреляет реже, пули идут насквозь.", "Очередь маленьких ракет, доворачивают сами." }, { "Диск застревает во враге и пилит.", "Диск скачет от стен и бьёт всё сильнее.", "Диск встаёт в пол или стену и режет всех рядом." }, { "Шар с большим взрывом.", "Луч сквозь всех на любую дальность.", "Держи огонь: чем дольше, тем больше взрыв." }, { "В голову — враг на колене. Сквозь убитых летит дальше.", "", "" } };
        public static readonly string[,] AbilityText = { { "Пять пуль сами летят в головы.", "Взорвать все иглы разом.", "Оглушить врага и сорвать его удар." }, { "Три залпа подряд.", "Повесить метку: следующий залп попадёт в неё откуда угодно.", "Копить одну пулю сквозь всех. Передержишь — рванёт в руках." }, { "Выпустить весь жар волной перед собой.", "Встать на три секунды и бить вдвое чаще.", "Навести до восьми ракет и пустить разом." }, { "Вернуть все диски: режут по пути назад.", "Пять дисков сразу.", "Затянуть врагов в диск." }, { "Взорвать шар прямо в полёте.", "Прицел: время замедляется.", "Дыра стягивает врагов и взрывается." }, { "Шесть секунд время почти стоит: три выстрела подряд, в голову ещё сильнее.", "", "" } };
        static readonly float[,] CdMax = { { FalconCd, NeedleCd, SparkCd }, { VolleyCd, MarkCd, CoreCd }, { 1f, 1f, 1f }, { 0.5f, 0.5f, 1f }, { SunCd, LanceCd, NovaCd }, { SnipeCd, 1f, 1f } };
        static readonly float[,] AltMax = { { 8f, 4f, 8f }, { 9f, 8f, 6f }, { 8f, 12f, 10f }, { 6f, 7f, 9f }, { 1f, 1f, 10f }, { QuietCd, 1f, 1f } };

        // ================================================================ состояние
        public Transform cam;
        [Tooltip("Насколько легче попасть (м): лучи оружия чуть толще.")] public float assist = 0.07f;
        /// <summary>Слот 0–5 и вид в каждом слоте.</summary>
        public int slot = 2;
        public readonly int[] kinds = new int[Slots];
        /// <summary>Оружие убрано, руки пустые (так герой ходит по штабу).</summary>
        public bool Away;
        /// <summary>Больше нуля — только что нажал огонь там, где не стреляют.</summary>
        public float Refused { get; private set; }

        enum Bk { Fan, Swarm, Lock, Sun, Nova }
        class Bolt { public Bk kind; public Vector3 p, v; public float t, life, seed, k = 1f, d, R, delay; public Enemy e, weakOn; public EnergyPal c; public bool dead; public int side; }
        public enum Ds { Fly, Back, Stuck, Wall, Plant, Loose }
        public class Disc
        {
            public int kind, hits, bounces; public Vector3 p, v, n = Vector3.up, dir, side, ax; public float a, t, T, d, dps, acc, seed, spin = 1f, size = 1f, pull; public Ds st; public Pin pin; public Enemy e; public bool weak, axSet;
            public readonly HashSet<object> seen = new HashSet<object>(); public readonly List<Vector3> trail = new List<Vector3>();
        }
        class Well { public Vector3 p; public float t, seed; }
        class Needle { public Pin at; public Vector3 d; }
        class Stunned { public Enemy e; public float until, seed; }

        readonly List<Bolt> bolts = new List<Bolt>();
        public readonly List<Disc> discs = new List<Disc>();
        readonly List<Well> wells = new List<Well>();
        readonly Dictionary<Enemy, List<Needle>> needles = new Dictionary<Enemy, List<Needle>>();
        readonly List<Enemy> locks = new List<Enemy>();
        readonly List<Stunned> stunned = new List<Stunned>();
        Enemy markE; Pin markAt; Vector3 markDir;
        readonly float[,] cds = new float[Slots, 3], alt = new float[Slots, 3];
        readonly float[] heat = new float[3];
        int prev, burst, overKind, shots;
        float swap = 1f, want, charge, over, spinV, spin, coolW, acc, brace, burstT, lockT, vent, flash, msgT;
        bool altLock, whirOn, firing, aiming;
        // замедление винтовки: идёт ли, сколько прошло и сколько выстрелов осталось
        bool quiet; int quietN; float quietT, quietGap, quietHeld, quietEnd, quietLook;
        readonly List<Enemy> quietAt = new List<Enemy>();
        HeroMotor motor; HeroChain chain; HeroView view; HeroGunView gv;
        static float markT, markKillT; static int markK; const float MarkTime = 0.28f;

        // ---- для рук, моделей и табло
        public int Kind { get { return slot * 3 + kinds[slot]; } }
        public float Swap { get { return swap; } }
        public float Flash { get { return flash; } }
        public float Charge { get { return charge; } }
        public float Spin { get { return spin; } }
        public float VentT { get { return vent; } }
        public bool Firing { get { return firing || brace > 0f; } }
        public float Heat(int v) { return heat[v]; }
        public bool MarkReady { get { return markE == null && alt[1, 1] <= 0f; } }
        public float DiscCd { get { return cds[3, kinds[3]]; } }
        /// <summary>Замедлить время: прицел Копья или замедление винтовки; SlowTo — во сколько.</summary>
        public bool Slow { get { return aiming || quiet; } }
        public float SlowTo { get { return quiet ? QuietSlow : 0.28f; } }
        /// <summary>Идёт замедление винтовки.</summary>
        public bool Quiet { get { return quiet; } }
        public EnergyPal Pal { get { return slot == 2 && kinds[2] == 0 ? EnergyPal.Ember : Tint[TintOf(Kind)]; } }
        public string Title { get { return KindNames[slot, kinds[slot]]; } }
        public string AbilityName { get { return AbilityNames[slot, kinds[slot]]; } }
        public bool GaugeAlarm { get { return slot == 2 ? over > 0f || heat[kinds[2]] > 0.8f : charge > 1f; } }

        public float Gauge
        {
            get
            {
                int s = slot, v = kinds[s];
                if (s == 2) return heat[v];
                if (charge > 0f) return Mathf.Min(1f, charge);
                if (quiet) return quietN / (float)QuietN;
                return 1f - Mathf.Clamp01(cds[s, v] / CdMax[s, v]);
            }
        }

        /// <summary>0…1 — готовность способности.</summary>
        public float AbilityReady
        {
            get
            {
                int s = slot, v = kinds[s];
                if (quiet) return 0.99f * Mathf.Clamp01(1f - quietT / QuietT);
                if (alt[s, v] > 0f) return 1f - Mathf.Clamp01(alt[s, v] / AltMax[s, v]);
                if (s == 0 && v == 1) return needles.Count > 0 ? 1f : 0f;
                if (s == 2 && v == 0) return Mathf.Clamp01(heat[0] / VentMin);
                if (s == 3 && v == 0) { foreach (var d in discs) if (d.kind == 0 && (d.st == Ds.Stuck || d.st == Ds.Wall)) return 1f; return 0f; }
                if (s == 3 && v == 2) { foreach (var d in discs) if (d.st == Ds.Plant) return 1f; return 0f; }
                if (s == 4 && v == 0) { foreach (var b in bolts) if (b.kind == Bk.Sun && !b.dead) return 1f; return 0f; }
                if (s == 4) return 1f - Mathf.Clamp01(cds[4, v] / (v == 1 ? LanceCd : NovaCd));
                return 1f;
            }
        }

        /// <summary>Отметка попадания у прицела (зовут враги, когда получают урон).</summary>
        public static void Marker(bool weak, bool kill) { markT = MarkTime; markK = kill ? 2 : weak ? 1 : 0; if (kill) markKillT = 0.35f; }

        // ================================================================ запуск
        void Start()
        {
            motor = GetComponent<HeroMotor>(); chain = GetComponent<HeroChain>(); view = GetComponent<HeroView>(); gv = GetComponent<HeroGunView>();
            if (cam == null && Camera.main != null) cam = Camera.main.transform;
            Snd.Build(); Away = Site.AtBase;
            for (int i = 0; i < Slots; i++) kinds[i] = Mathf.Clamp(PlayerPrefs.GetInt("imago_gun" + i, 0), 0, Kinds(i) - 1);
            Energy.Attach(this, Draw);
        }

        public void Select(int s)
        {
            if (Site.AtBase && s == slot && !Away) { Away = true; Snd.Play("swap", 0.5f, 0.9f); return; }      // в штабе: та же клавиша второй раз — убрать
            if (s < 0 || s >= Slots || (s == slot && !Away)) return;       // вид выбирают до боя (P), в бою — только слот
            Away = false;
            EndQuiet();
            prev = slot; slot = s;
            swap = 0f; charge = 0f; locks.Clear(); brace = 0f; burst = 0; firing = false; aiming = false;
            Snd.Play(s == 2 ? "swapgat" : "swap", 0.7f, Random.Range(0.95f, 1.05f));
        }

        // ---------------------------------------------------------------- колесо: держишь Tab — время почти стоит, ведёшь палец к сектору, отпустил — взял
        /// <summary>Открыто колесо оружия.</summary>
        public static bool Wheel { get; private set; }
        public int WheelPick { get; private set; }
        Vector2 wheelAt;
        static HeroGuns self;
        void OnEnable() { self = this; }
        void OnDisable() { Wheel = false; if (self == this) self = null; }

        void TickWheel(bool keys)
        {
            if (!Wheel)
            {
                if (!keys || Battle.Paused || !Inp.Down(K.Tab)) return;
                Wheel = true; WheelPick = slot; wheelAt = Vector2.zero;
                Snd.Play("click");
                return;
            }
            if (!keys || Battle.Paused) { Wheel = false; return; }
            for (int i = 0; i < Slots; i++) if (Inp.Down((K)((int)K.N1 + i))) { Wheel = false; Select(i); return; }
            wheelAt = Vector2.ClampMagnitude(wheelAt + Inp.MouseDelta(), 7f);
            if (wheelAt.magnitude > 2.4f) WheelPick = ((Mathf.RoundToInt(Mathf.Atan2(wheelAt.x, wheelAt.y) / (Mathf.PI * 2f / Slots)) % Slots) + Slots) % Slots;
            if (!Inp.Held(K.Tab)) { Wheel = false; Select(WheelPick); }
        }

        /// <summary>Такое уже с собой?</summary>
        public bool Has(int kind) { return kind >= 0 && kinds[kind / 3] == kind % 3; }

        /// <summary>Взять со стойки: этот вид ложится в свой слот и сразу в руки.</summary>
        public void Take(int kind)
        {
            int s = kind / 3;
            kinds[s] = kind % 3; PlayerPrefs.SetInt("imago_gun" + s, kinds[s]); PlayerPrefs.Save();
            EndQuiet();
            if (slot != s) prev = slot;
            slot = s; Away = false; swap = 0f; charge = 0f; brace = 0f; burst = 0;
            Snd.Play(s == 2 ? "swapgat" : "swap", 0.8f);
        }

        /// <summary>Новый бой: всё заряжено, ничего не летит.</summary>
        public void ResetAll()
        {
            Array.Clear(cds, 0, cds.Length); Array.Clear(alt, 0, alt.Length); Array.Clear(heat, 0, 3);
            charge = 0f; over = 0f; spinV = 0f; brace = 0f; burst = 0; markE = null; quiet = false; quietAt.Clear();
            discs.Clear(); bolts.Clear(); wells.Clear(); needles.Clear(); locks.Clear(); stunned.Clear();
        }

        // ================================================================ мелочи
        Vector3 Eye { get { return cam.position; } }
        Vector3 Aim { get { return cam.forward; } }
        float Mul { get { return chain != null ? chain.DamageMul : 1f; } }
        static HeroHealth Hero { get { return HeroHealth.Instance; } }
        static float Rnd() { return Random.value * 90f; }
        static void Shake(float k) { if (Hero != null) Hero.AddShake(k); }
        static void Sfx1(string id, float vol = 1f, float pitch = 1f) { Snd.Play(id, vol, pitch * Random.Range(0.96f, 1.04f)); }
        Vector3 Muzzle(int i) { return gv != null ? gv.Muzzle(i) : Eye + Aim * 0.6f; }
        void Kick(float k, float sh) { flash = 1f; kickK = Mathf.Max(kickK, k); Shake(sh); if (gv != null) gv.Kick(k); }
        void Knock(Vector3 v) { if (motor != null) motor.Knock(v); }

        // направление с разбросом s градусов
        static Vector3 Spread(Vector3 d, float s)
        {
            Vector3 x = Vector3.Cross(d, Mathf.Abs(d.y) > 0.95f ? Vector3.right : Vector3.up).normalized, y = Vector3.Cross(x, d);
            float a = Random.value * 6.283f, r = Mathf.Sqrt(Random.value) * Mathf.Tan(s * Mathf.Deg2Rad);
            return (d + x * (Mathf.Cos(a) * r) + y * (Mathf.Sin(a) * r)).normalized;
        }

        // точка, куда смотрит прицел: чтобы снаряд из дула летел в перекрестье
        Vector3 AimAt(float max) { var m = HeroAim.Scan(Eye, Aim, max, 0.1f); return m.ok && m.t > 2f ? m.p : Eye + Aim * max; }

        // откуда вылетает: дуло, а если оно торчит в стене — от глаза
        Vector3 From(int i)
        {
            Vector3 m = Muzzle(i), o = Eye, d = m - o;
            float l = d.magnitude;
            HeroAim.Mark w;
            return l > 0.05f && HeroAim.World(o, d / l, l + 0.1f, out w) ? o + Aim * 0.15f : m;
        }

        static void Tracer(Vector3 a, Vector3 b, EnergyPal c, float size = 1f, float speed = 220f)
        {
            float s = Rnd();
            Energy.Play(EnergyFx.TracerT((b - a).magnitude, speed), (B, t) => EnergyFx.Tracer(B, a, b, t, c, size, speed, s));
        }

        // дымок из ствола после выстрела
        void SmokeOut(int i, float size, int n = 1)
        {
            float s = Rnd();
            Energy.Play(0.75f, (b, t) => EnergyFx.Wisp(b, Muzzle(i), t, 0.75f, s, size), 0.05f);
            if (n > 1) Energy.Play(0.9f, (b, t) => EnergyFx.Wisp(b, Muzzle(i), t, 0.9f, s + 7f, size * 1.3f), 0.12f);
        }

        void MuzzleFx(int i, float size, EnergyPal c)
        {
            float s = Rnd();
            Vector3 d = Aim;
            Energy.Play(0.06f, (b, t) => EnergyFx.Muzzle(b, Muzzle(i), d, s, size, c, 0.26f));
        }

        // попадание в стену: вспышка, искры, след
        static void Plink(HeroAim.Mark h, EnergyPal c, float size = 1f)
        {
            if (!h.ok || !h.world) return;
            Vector3 p = h.p, n = h.n;
            float s = Rnd();
            Energy.Play(EnergyFx.HitT, (b, t) => EnergyFx.HitWall(b, p, n, t, c, size, s));
            Gore.Mark(p, n, 0.16f * size, Gore.Spot.Soot);
        }

        static void SparksAt(Vector3 p, Vector3 n, EnergyPal c, int cnt, float v)
        {
            float s = Rnd();
            Energy.Play(0.45f, (b, t) => EnergyFx.Sparks(b, p, n, t, 0.45f, s, cnt, v, c, 0.9f, 14f, 0.012f));
        }

        static void Blast1(string id, float vol = 1f, float pitch = 1f) { Snd.Play(id, vol, pitch); }

        // ================================================================ пистолет
        void Falcon()
        {
            Vector3 o = Eye, d = Aim;
            var h = HeroAim.Scan(o, d, 400f, assist);
            Kick(0.55f, 0.05f); Sfx1("falcon", 0.8f); MuzzleFx(0, 0.46f, Tint[0]); SmokeOut(0, 1f);
            Tracer(From(0), h.ok ? h.p : o + d * 120f, Tint[0]);
            if (h.ok) { HeroAim.Strike(h, FalconD * Mul, d, HitKind.Bullet, true, "sokol"); Plink(h, Tint[0]); } else City.Sky(o, d, FalconD);
        }

        bool Fan()
        {
            Vector3 o = Eye, f = Aim;
            var l = new List<Enemy>();
            foreach (var e in Enemy.All)
            {
                if (e == null || e.dead || e.Rising) continue;
                Vector3 v = e.Center - o;
                if (v.magnitude < FanR && Vector3.Dot(v.normalized, f) > 0.35f && Enemy.Clear(o, e.Center)) l.Add(e);
            }
            if (l.Count == 0) { Sfx1("dry", 0.6f); return false; }
            l.Sort((a, b) => Vector3.Dot((b.Center - o).normalized, f).CompareTo(Vector3.Dot((a.Center - o).normalized, f)));
            Kick(1f, 0.16f); Sfx1("fan"); MuzzleFx(0, 0.9f, Tint[0]); SmokeOut(0, 1.4f, 2);
            for (int i = 0; i < 5; i++)
                bolts.Add(new Bolt { kind = Bk.Fan, p = From(0), v = (f + cam.right * ((i - 2) * 0.35f) + Vector3.up * (0.25f + 0.1f * Mathf.Abs(i - 2))).normalized * 26f, e = l[i % l.Count], life = 2.5f, c = Tint[0], seed = Rnd(), delay = i * 0.03f });
            return true;
        }

        void NeedleShot()
        {
            Vector3 o = Eye, d = Spread(Aim, 0.5f);
            var h = HeroAim.Scan(o, d, 400f, assist);
            Kick(0.3f, 0.03f); Sfx1("needle", 0.6f); MuzzleFx(0, 0.26f, Tint[1]);
            Tracer(From(0), h.ok ? h.p : o + d * 120f, Tint[1], 0.6f, 260f);
            if (!h.ok) { City.Sky(o, d, NeedleD); return; }
            HeroAim.Strike(h, NeedleD * Mul, d, HitKind.Bullet, true, "igla");
            if (h.enemy != null && !h.enemy.dead)
            {
                List<Needle> l;
                if (!needles.TryGetValue(h.enemy, out l)) needles[h.enemy] = l = new List<Needle>();
                if (l.Count < NeedleMax) l.Add(new Needle { at = new Pin(h.on, h.p), d = d });
            }
            else Plink(h, Tint[1], 0.5f);
        }

        bool Detonate()
        {
            int n = 0;
            var all = new List<KeyValuePair<Enemy, List<Needle>>>(needles);
            needles.Clear();
            foreach (var kv in all)
            {
                Enemy e = kv.Key;
                if (e == null || e.dead || kv.Value.Count == 0) continue;
                Vector3 c = kv.Value[0].at.At;
                float s = Rnd();
                foreach (var q in kv.Value) { Vector3 p = q.at.At; Energy.Play(0.5f, (b, t) => EnergyFx.Burst(b, p, Vector3.up, t, 0.45f, s, Tint[1])); }
                Gore.Puff(c, 0.4f, 2.2f, new Color(0.5f, 0.3f, 0.16f, 0.6f), 0.5f, Vector3.zero);
                int cnt = kv.Value.Count;
                n += cnt;
                e.TakeHit(new Hit { amount = NeedleBoom * cnt, point = c, dir = (e.Center - Eye).normalized, kind = HitKind.Blast, by = "igla" }, 1f, false);
                HeroAim.Blast(c, NeedleR, NeedleBoom * 0.6f * cnt, 0.4f, e, false, null, "igla");
            }
            if (n == 0) { Sfx1("dry", 0.6f); return false; }
            Blast1("blast", 0.7f, 1.2f); Shake(0.25f); if (gv != null) gv.Kick(0.5f);
            return true;
        }

        void SparkShot()
        {
            Vector3 o = Eye, d = Aim;
            var h = HeroAim.Scan(o, d, 90f, Mathf.Max(0.16f, assist));
            EnergyPal c = Tint[2];
            Vector3 a = From(0), end = h.ok ? h.p : o + d * 60f;
            float s = Rnd();
            Kick(0.45f, 0.05f); Sfx1("spark", 0.75f); MuzzleFx(0, 0.4f, c);
            Energy.Play(0.16f, (b, t) =>
            {
                float k = t / 0.16f, f = Mathf.Floor(t * 30f), sd = s - Mathf.Floor(s), l = (end - a).magnitude;
                List<Vector3> P = EnergyFx.BoltPath(a, end, s + f, 0.05f, 5);
                b.Ribbon(P, q => 0.28f * (1f - k), EnergyBatch.Bolt, 0.35f + 0.6f * k, sd, 0.4f, c.b, c.b);
                b.Ribbon(P, q => 0.095f * (1f - 0.5f * k), EnergyBatch.Bolt, k * 0.9f, sd, 1.25f, c.a, c.b);
                for (int i = 0; i < 5; i++)                // веточки по дороге
                {
                    Vector3 p = P[2 + Mathf.FloorToInt(EnergyFx.Rnd(s + i + f) * (P.Count - 4))];
                    Vector3 e1 = p + (d + new Vector3(EnergyFx.Rnd(s + i * 3f + f) - 0.5f, EnergyFx.Rnd(s + i * 5f + f) - 0.5f, EnergyFx.Rnd(s + i * 7f + f) - 0.5f) * 2.2f).normalized * (l * (0.04f + 0.08f * EnergyFx.Rnd(s + i)));
                    b.Ribbon(EnergyFx.BoltPath(p, e1, s + i * 2.3f + f, 0.2f, 3), q => 0.045f * (1f - q), EnergyBatch.Bolt, k, i * 0.2f, 1.1f, c.a, c.b);
                }
            });
            if (!h.ok) return;
            Plink(h, c, 0.8f);
            Enemy e = h.enemy;
            HeroAim.Strike(h, SparkD * Mul, d, HitKind.Bullet, true, "razryad");
            if (e != null) Jump(h.p, 2, new HashSet<Enemy> { e }, c);
        }

        // молния перескакивает на ближнего соседа
        void Jump(Vector3 p, int n, HashSet<Enemy> seen, EnergyPal c)
        {
            if (n <= 0) return;
            Enemy b = null;
            float bd = SparkR;
            foreach (var q in Enemy.All)
            {
                if (q == null || q.dead || q.Rising || seen.Contains(q)) continue;
                float l = (q.Center - p).magnitude;
                if (l < bd) { bd = l; b = q; }
            }
            if (b == null) return;
            Vector3 to = b.Center, a = p;
            float s = Rnd();
            seen.Add(b);
            Energy.Play(0.18f, (B, t) => B.Ribbon(EnergyFx.BoltPath(a, to, s + Mathf.Floor(t * 28f), 0.16f, 4), q => 0.065f * (1f - t / 0.18f), EnergyBatch.Bolt, t / 0.2f, s - Mathf.Floor(s), 1f, c.a, c.b));
            b.TakeHit(new Hit { amount = SparkArc * Mul, point = to, dir = (to - a).normalized, kind = HitKind.Bullet, by = "razryad" }, 1f, false);
            Jump(to, n - 1, seen, c);
        }

        bool StunShot()
        {
            Vector3 o = Eye, d = Aim;
            var h = HeroAim.Scan(o, d, 80f, 0.3f);
            EnergyPal c = Tint[2];
            Vector3 a = From(0), end = h.ok ? h.p : o + d * 60f;
            float s = Rnd();
            Kick(1.1f, 0.2f); Sfx1("stun"); MuzzleFx(0, 0.8f, c);
            Energy.Play(0.5f, (b, t) => EnergyFx.Lightning(b, a, end, t, s, c, 0.55f));
            if (!h.ok) return true;
            HeroAim.Strike(h, StunD, d, HitKind.Heavy, false, "razryad");
            if (h.enemy != null && !h.enemy.dead)
            {
                h.enemy.Stun(h.enemy.boss ? 0.7f : StunT);
                stunned.Add(new Stunned { e = h.enemy, until = Time.time + (h.enemy.boss ? 0.7f : StunT), seed = s });
            }
            return true;
        }

        // ================================================================ дробовик
        class Lot { public float d; public int head, n; public HeroAim.Mark m; public Vector3 dir; public readonly List<LimbHit> parts = new List<LimbHit>(); }

        // Послушника дробь пробивает насквозь, мелких отбрасывает; кто прямо перед стволом — тому ещё и пороховая волна
        void Pellets(int n, float dmg, float spread, EnergyPal c, float k)
        {
            Vector3 o = Eye, m = From(0), fwd = Aim;
            var hits = new Dictionary<Enemy, Lot>();
            Kick(k, 0.42f); Sfx1("volley", 1.5f, kinds[1] == 2 ? 0.86f : kinds[1] == 1 ? 1.05f : 1f); MuzzleFx(0, 1.7f, c);
            float s0 = Rnd();
            SmokeOut(0, 2f, 2);
            Energy.Play(0.30f, (b, t) =>
            {
                Vector3 p = Muzzle(0);
                float q = t / 0.22f;
                if (q < 1f) b.Sprite(p + fwd * 0.5f, 2.6f * (1f - q), EnergyBatch.Glow, 0f, 0f, 1.1f * (1f - q), c.a, c.b);
                for (int i = 0; i < 7; i++)                // сноп огня вперёд
                {
                    float u = Mathf.Clamp01(t / (0.10f + 0.028f * i)), z = 0.18f + 0.30f * i + 1.6f * t;
                    if (u >= 1f) continue;
                    Vector3 o1 = new Vector3(EnergyFx.Rnd(s0 + i) - 0.5f, EnergyFx.Rnd(s0 + i * 3f) - 0.5f, EnergyFx.Rnd(s0 + i * 5f) - 0.5f) * 0.28f;
                    b.Sprite(p + (fwd + o1) * z, (0.32f + 0.17f * i) * (0.75f + 0.5f * u), EnergyBatch.FireK, 0.06f + 0.92f * u, EnergyFx.Rnd(s0 + i * 7f), 1.05f, c.a, c.b, 0.5f, i * 1.9f);
                }
                b.Bend(p + fwd, 1.4f + 7f * t, EnergyBatch.Wave, Mathf.Min(1f, t / 0.24f), 0.08f);
                EnergyFx.Sparks(b, p, fwd, t, 0.30f, s0, 26, 26f, c, 0.35f, 3f, 0.022f);
            });
            if (motor != null && !motor.Grounded) Knock(-fwd * 2.4f);
            for (int i = 0; i < n; i++)
            {
                Vector3 d = i > 0 ? Spread(fwd, spread) : fwd;
                HeroAim.Mark w;
                bool wall = HeroAim.World(o, d, 120f, out w);
                float pow = 1f, far = wall ? w.t : 120f;
                bool stop = false;
                Vector3 end = wall ? w.p : o + d * 45f;
                foreach (var h in HeroAim.Enemies(o, d, far, assist * 0.6f))
                {
                    float q = dmg * Mul * pow * (1f - (1f - ShotLeft) * Mathf.Clamp01((h.t - ShotNear) / (ShotFar - ShotNear)));
                    if (h.enemy == null) { HeroAim.Strike(h, q, d, HitKind.Bullet); break; }      // сбил снаряд; список после удара мог поменяться
                    Lot l;
                    if (!hits.TryGetValue(h.enemy, out l)) hits[h.enemy] = l = new Lot { m = h, dir = d };
                    l.d += q; l.n++;
                    int at = -1;
                    for (int u = 0; u < l.parts.Count; u++) if (l.parts[u].box == h.box) at = u;
                    if (at < 0) l.parts.Add(new LimbHit { box = h.box, d = q, p = h.p }); else { LimbHit u = l.parts[at]; u.d += q; u.p = h.p; l.parts[at] = u; }
                    if (h.weak) l.head++;
                    if (h.enemy is PawnAI && pow >= 1f) { pow = ShotThrough; continue; }
                    end = h.p; stop = true;
                    break;
                }
                Tracer(m, end, c, 0.9f, 210f);
                if (!stop && wall) { HeroAim.Strike(w, dmg * Mul * pow, d, HitKind.Bullet); if (i % 2 == 0) Plink(w, c, 0.9f); }
            }
            foreach (var e in Enemy.All)
            {
                if (e == null || e.dead || e.Rising) continue;
                Vector3 v = e.Center - o, u = v.normalized;
                float l = v.magnitude - e.radius;
                if (l > ShotWaveR || Vector3.Dot(u, fwd) < ShotWaveCos || !Enemy.Clear(o, e.Center)) continue;
                Lot a;
                if (!hits.TryGetValue(e, out a)) hits[e] = a = new Lot { m = new HeroAim.Mark { ok = true, p = e.Center - u * e.radius, t = Mathf.Max(0.1f, l) }, dir = u };
                a.d += ShotWave * Mul;
            }
            foreach (var kv in hits)
            {
                Enemy e = kv.Key;
                if (e == null) continue;
                Lot a = kv.Value;
                e.TakeHit(new Hit { amount = a.d, point = a.m.p, dir = a.dir, kind = a.d > 40f ? HitKind.Heavy : HitKind.Bullet, limbs = a.parts, by = "zalp" }, 1f, a.head * 3 > a.n);
                float near = 1f - Mathf.Clamp01((a.m.t - 3f) / 9f);
                if (e == null || e.dead || e.boss || near <= 0f || (e is AgnecAI && e.height > 4f)) continue;
                Vector3 flat = new Vector3(a.dir.x, 0f, a.dir.z).normalized;
                if (e is ArcherAI) ((ArcherAI)e).Push(a.dir * (ShotPush * near)); else e.Drag(flat * (ShotPush * near * (e is PawnAI ? 0.22f : 0.07f)));
            }
            if (markE != null)                                          // метка: залп приходит в неё откуда угодно
            {
                Enemy e = markE;
                Vector3 p = markAt.At, md = markDir;
                markE = null;
                if (e != null && !e.dead)
                {
                    float s = Rnd();
                    Energy.Play(0.55f, (b, t) => EnergyFx.Burst(b, p, md, t, 0.6f, s, Tint[1]));
                    Snd.At("blast", p, 0.9f, 1.35f);
                    alt[1, 1] = MarkAlt;
                    e.TakeHit(new Hit { amount = n * dmg, point = p, dir = (e.Center - p).normalized, kind = HitKind.Heavy, by = "metka" }, 1f, false);
                }
            }
        }

        bool MarkShot()
        {
            cds[1, 1] = 0.12f;
            Vector3 o = Eye, d = Aim;
            var h = HeroAim.Scan(o, d, 150f, 0.22f);
            Sfx1("mark", 0.9f); if (gv != null) gv.Kick(0.4f);
            Tracer(From(0), h.ok ? h.p : o + d * 80f, Tint[1], 0.8f, 160f);
            if (h.ok && h.enemy != null && !h.enemy.dead)
            {
                markE = h.enemy; markAt = new Pin(h.on, h.p); markDir = (h.p - h.enemy.Center).normalized;
                alt[1, 1] = 0.01f;
                Snd.At("markset", h.p);
            }
            else { alt[1, 1] = 1.5f; if (h.ok) Plink(h, Tint[1]); }
            return false;
        }

        void Slug(float k)
        {
            Vector3 o = Eye, d = Aim;
            EnergyPal c = Tint[2];
            float dmg = Mathf.Lerp(SlugMin, SlugMax, Mathf.SmoothStep(0f, 1f, k)) * Mul;
            HeroAim.Mark w;
            bool wall = HeroAim.World(o, d, 400f, out w);
            Vector3 end = wall ? w.p : o + d * 200f, n = wall ? w.n : Vector3.up, a = From(0);
            float s = Rnd();
            var l = new List<HeroAim.Mark>(HeroAim.Enemies(o, d, wall ? w.t : 400f, 0.22f));
            foreach (var h in l) HeroAim.Strike(h, dmg, d, HitKind.Heavy, false, "serdechnik");
            Kick(1.2f + k, 0.35f + 0.3f * k); Sfx1("slug", 1f, 1.1f - 0.2f * k); MuzzleFx(0, 1.6f, c); SmokeOut(0, 2f, 2);
            Energy.Play(0.6f, (b, t) =>
            {
                float q = t / 0.6f, sd = s - Mathf.Floor(s), len = Mathf.Min(26f, (end - a).magnitude);
                var L = new List<Vector3> { a, Vector3.Lerp(a, end, 0.33f), Vector3.Lerp(a, end, 0.66f), end };
                b.Ribbon(L, u => 0.55f * (0.6f + k) * (1f - q), EnergyBatch.Bolt, 0.3f + 0.7f * q, sd, 0.4f, c.b, c.b);
                b.Ribbon(L, u => (0.17f + 0.20f * k) * (1f - 0.6f * q), EnergyBatch.Beam, q * 0.95f, sd, 1.4f, c.a, c.b, 0.3f);
                for (int i = 0; i < 5; i++) { float z = 0.8f + i * i * 0.9f; if (z < len) b.Decal(a + d * (z + 6f * t), 0.18f + (0.9f + 0.5f * k) * q, EnergyBatch.Ring, q, i * 0.2f, 0.9f, c.a, c.b, 0.7f, d); }
            });
            if (wall)
            {
                Vector3 at = end + n * 0.15f;
                Energy.Play(EnergyFx.BoomT, (b, t) => EnergyFx.Boom(b, at, t, 0.7f + 0.7f * k, c, s, -1e9f));
                Gore.Mark(end, n, 0.9f, Gore.Spot.Soot);
                HeroAim.Strike(w, dmg, d, HitKind.Heavy);
            }
            else City.Sky(o, d, dmg);
            Knock(-d * (3f + 5f * k));
        }

        // передержал заряд — рвануло в руках
        void CoreBoom()
        {
            Vector3 f = Aim, at = Hero != null ? Hero.Feet : transform.position;
            float s = Rnd();
            Energy.Play(1.5f, (b, t) => EnergyFx.Slam(b, at + Vector3.up * 0.05f, t, 7f, 0.4f, s, Tint[2], 1.3f, true));
            Blast1("blastbig", 1f, 1.1f);
            HeroAim.Blast(Eye + f * 0.8f, 6.5f, 150f, 0.5f, null, true, null, "barrel");
            if (Hero != null) Hero.Damage(25f, Eye + f, 0f);
            Knock(new Vector3(-f.x * 8f, 13f, -f.z * 8f)); Shake(0.8f);
        }

        // ================================================================ миниганы
        float RateNow(Gat c) { return Mathf.Lerp(c.rate, c.hot, (heat[kinds[2]] - 0.5f) * 2f) * (brace > 0f ? 2f : 1f); }
        static float FarK(float t) { return 1f - 0.5f * Mathf.Clamp01((t - 30f) / 40f); }          // дальше 30 м пули слабеют, к 70 м — вдвое

        void GatShot(Gat c)
        {
            int side = shots++ & 1, v = kinds[2];
            Vector3 o = Eye;
            float mul = Mul;
            flash = 1f;
            if (gv != null) gv.Spit(v == 0 ? Casings.Kind.Brass : v == 1 ? Casings.Kind.Big : Casings.Kind.Cup, side);
            if (v == 2)
            {
                Vector3 m0 = From(side), dd = Spread((AimAt(120f) - m0).normalized, 2.2f);
                bolts.Add(new Bolt { kind = Bk.Swarm, p = m0, v = dd * SwarmV, life = 2.4f, c = Tint[2], seed = Rnd(), d = c.d * mul });
                MuzzleFx(side, 0.36f, Tint[2]); Sfx1("swarm", 0.45f); Shake(0.03f);
                return;
            }
            Vector3 d = Spread(Aim, v == 1 ? 0.9f : 1.4f), m = Muzzle(side);
            EnergyPal pal = v == 1 ? Tint[1] : mul > 1f ? EnergyPal.Blood : EnergyPal.Ember;
            if (v == 1)                                                  // тяжёлая пуля: насквозь через двоих
            {
                HeroAim.Mark w;
                bool wall = HeroAim.World(o, d, 400f, out w);
                var l = new List<HeroAim.Mark>(HeroAim.Enemies(o, d, wall ? w.t : 400f, assist + 0.05f));
                int n = 0;
                Vector3 end = wall ? w.p : o + d * 120f;
                foreach (var h in l)
                {
                    HeroAim.Strike(h, c.d * mul * FarK(h.t), d, h.enemy is PawnAI ? HitKind.Heavy : HitKind.Bullet, false, "zhernova");
                    if (++n >= 2) { end = h.p; break; }
                }
                if (n < 2 && wall) { Plink(w, pal, 0.9f); HeroAim.Strike(w, c.d * mul, d, HitKind.Bullet); }
                Tracer(m, end, pal, 0.9f, 260f); MuzzleFx(side, 0.72f, pal); Sfx1("mill", 0.62f); Shake(0.06f);
                return;
            }
            var g = HeroAim.Scan(o, d, 400f, assist);
            Vector3 to = g.ok ? g.p : o + d * 120f;
            if (!g.ok) City.Sky(o, d, c.d);
            if (g.ok)
            {
                HeroAim.Strike(g, c.d * mul * FarK(g.t), d, HitKind.Bullet, false, "shkval");
                if (g.world)
                {
                    if (shots % 2 == 0) Fx.Sparks(g.p, g.n, new Color(1f, 0.8f, 0.5f, 1f), 2, 5f);
                    if (shots % 3 == 0) Gore.Mark(g.p, g.n, 0.12f, Gore.Spot.Soot);
                    if (shots % 4 == 0) Gore.Puff(g.p, 0.12f, 0.7f, new Color(0.5f, 0.46f, 0.42f, 0.45f), 0.4f, g.n * 0.8f);
                }
            }
            float len = (to - m).magnitude;
            if (len > 3f)
            {
                Vector3 td = (to - m) / len;
                float a = Random.Range(0f, Mathf.Min(10f, len * 0.4f)), tail = Mathf.Min(len - a, Random.Range(6f, 14f));
                Vector3 q = m + td * (a + tail);
                Energy.Play(0.055f, (b, t) => b.Spark(q + td * Mathf.Min(120f * t, len - a - tail), td, tail, 0.022f, t / 0.075f, pal));
            }
            MuzzleFx(side, Random.Range(0.42f, 0.6f), pal); Sfx1("gat", 0.4f, 1f + heat[0] * 0.12f); Shake(0.035f);
        }

        // сброс жара: чем горячее стволы, тем сильнее волна
        void Vent()
        {
            float k = heat[0], s = Rnd();
            Vector3 o = Eye, f = Aim, R = o + f * 1.4f;
            heat[0] = 0f; over = 0f; coolW = 0f; vent = 0.4f;
            for (int i = Enemy.All.Count - 1; i >= 0; i--)
            {
                if (i >= Enemy.All.Count) continue;
                Enemy e = Enemy.All[i];
                if (e == null || e.dead) continue;
                Vector3 t = e.Center - o, u = t.normalized;
                float l = t.magnitude - e.radius;
                if (l > VentR || Vector3.Dot(u, f) < 0.55f || !Enemy.Clear(o, e.Center)) continue;
                e.TakeHit(new Hit { amount = VentD * k * (1f - 0.4f * Mathf.Clamp01(l / VentR)), point = e.Center - u * e.radius, dir = u, kind = HitKind.Blast, by = "zhernova" }, 1f, false);
            }
            for (int m = 0; m < 2; m++)
            {
                int side = m;
                Energy.Play(0.55f, (b, t) =>
                {
                    Vector3 p = Muzzle(side);
                    EnergyFx.Sparks(b, p, f, t, 0.5f, s + side * 17f, 24, 17f, EnergyPal.Ember, 0.45f, 3f, 0.03f);
                    if (t < 0.12f) EnergyFx.Muzzle(b, p, f, s + side * 17f + Mathf.Floor(t * 40f), 1.5f, EnergyPal.Ember, 0.26f);
                });
            }
            Energy.Play(0.4f, (b, t) => b.Decal(R + f * (12f * t), 0.5f + 9f * t, EnergyBatch.Ring, t / 0.4f, 0.3f, 0.9f, EnergyPal.Ember.a, EnergyPal.Ember.b, 0.8f, f));
            for (int i = 0; i < 12; i++) Gore.Puff(Muzzle(i & 1), 0.3f, 2.2f, new Color(0.62f, 0.58f, 0.55f, 0.4f), Random.Range(0.6f, 1.1f), Spread(f, 24f) * Random.Range(3f, 7f) + Vector3.up * 0.5f);
            Sfx1("vent"); Shake(0.25f + 0.35f * k);
            if (motor != null && !motor.Grounded) Knock(-f * (6f * k));
        }

        void GatTick(float dt, bool fire, bool use)
        {
            Gat c = Gats[kinds[2]];
            int v = kinds[2];
            if (brace > 0f)
            {
                brace -= dt; heat[1] = Mathf.Max(0f, heat[1] - dt);
                if (motor != null) motor.Drag(Mathf.Max(0f, 1f - dt * 14f));
                if (brace <= 0f) alt[2, 1] = BraceCd;
            }
            bool trig = use && locks.Count == 0 && !locking && (fire || brace > 0f) && over <= 0f;
            spinV = Mathf.MoveTowards(spinV, trig ? 1f : 0f, dt / (trig ? c.spin : 0.9f));
            spin = Mathf.Repeat(spin + spinV * spinV * (0.45f + 0.55f * RateNow(c) / c.rate) * (v == 1 ? 900f : 1900f) * dt, 36000f);
            firing = trig && spinV >= 1f;
            if (slot == 2 && trig && spinV < 0.1f && !whirOn) { whirOn = true; Sfx1("spinup", 0.6f); }
            if (!trig) whirOn = false;
            if (firing)
            {
                acc += dt * RateNow(c); coolW = 0.35f;
                if (brace <= 0f) heat[v] += dt / c.heat;
                for (int n = 0; acc >= 1f && n < 6; n++) { acc -= 1f; GatShot(c); }
                if (heat[v] >= 1f) { heat[v] = 1f; over = c.over; overKind = v; Sfx1("overheat", 0.9f); }
            }
            else { acc = 0f; coolW -= dt; }
            if (over > 0f)
            {
                over -= dt; heat[overKind] = Mathf.Clamp01(over / Gats[overKind].over);
                if (slot == 2 && Random.value < dt * 14f) Gore.Puff(Muzzle(Random.value < 0.5f ? 0 : 1), 0.06f, 0.55f, new Color(0.6f, 0.57f, 0.55f, 0.35f), 0.7f, Vector3.up * 0.9f);
            }
            else if (coolW <= 0f) for (int i = 0; i < 3; i++) heat[i] = Mathf.Max(0f, heat[i] - dt / c.cool);
        }

        bool locking;
        void LockOn(float dt)
        {
            Vector3 o = Eye, f = Aim;
            lockT -= dt;
            if (locks.Count >= LockMax || lockT > 0f) return;
            Enemy b = null;
            float bd = 0.965f;
            foreach (var e in Enemy.All)
            {
                if (e == null || e.dead || e.Rising) continue;
                int n = 0;
                foreach (var q in locks) if (q == e) n++;
                if (n >= (e.maxHp > 100f ? 4 : 1)) continue;
                Vector3 t = e.Center - o;
                float l = t.magnitude;
                if (l > 90f) continue;
                float c = Vector3.Dot(t, f) / l - n * 0.01f;
                if (c > bd && Enemy.Clear(o, e.Center)) { bd = c; b = e; }
            }
            if (b != null) { locks.Add(b); lockT = 0.11f; Sfx1("lock", 0.6f, 1f + locks.Count * 0.06f); }
        }

        bool Launch()
        {
            if (locks.Count == 0) { Sfx1("dry", 0.6f); return false; }
            Kick(0.8f, 0.3f);
            for (int i = 0; i < locks.Count; i++)
            {
                int s = i & 1;
                Vector3 d = (Aim + cam.right * ((s == 1 ? 1f : -1f) * Random.Range(0.3f, 0.8f)) + Vector3.up * Random.Range(0.3f, 0.9f)).normalized;
                bolts.Add(new Bolt { kind = Bk.Lock, p = Muzzle(s), v = d * 20f, life = 4f, c = Tint[2], seed = Rnd(), d = LockD, e = locks[i], delay = i * 0.05f, side = s });
            }
            locks.Clear(); Sfx1("salvo");
            return true;
        }

        // ================================================================ диски
        void Spawn(int kind, Vector3 d)
        {
            Vector3 m = From(0);
            var q = new Disc { kind = kind, p = m, v = d * Saws[kind].v, d = Saws[kind].d, seed = Rnd(), size = kind == 2 ? 1.75f : 1f, side = Vector3.Cross(d, cam.up) };
            q.trail.Add(m);
            discs.Add(q);
            if (discs.Count > 46) discs.RemoveAt(0);
        }

        void ShootDisc()
        {
            int k = kinds[3];
            Vector3 d = (AimAt(120f) - From(0)).normalized, f = Aim;
            Kick(k == 2 ? 1.1f : 0.7f, k == 2 ? 0.2f : 0.09f); Sfx1(k == 2 ? "grindshot" : "disc", 0.95f);
            Spawn(k, d);
            EnergyPal c = Tint[k];
            float s = Rnd();
            Energy.Play(0.16f, (b, t) => { Vector3 p = Muzzle(0); EnergyFx.Sparks(b, p, f, t, 0.16f, s, 9, 9f, c, 0.5f, 4f, 0.012f); b.Sprite(p, 0.35f * (1f - t / 0.16f), EnergyBatch.Glow, 0f, 0f, 0.8f, c.a, c.b); });
        }

        /// <summary>Часть врага оторвало: диски, иглы и метка, что сидели в ней, больше не на враге.</summary>
        public static void OffPart(Enemy e, int id, float at)
        {
            HeroGuns g = self;
            if (g == null) return;
            foreach (var d in g.discs) if (d.e == e && d.st == Ds.Stuck && Torn(d.pin, id, at)) Loose(d);
            List<Needle> l;
            if (g.needles.TryGetValue(e, out l)) for (int i = l.Count - 1; i >= 0; i--) if (Torn(l[i].at, id, at)) l.RemoveAt(i);
            if (g.markE == e && Torn(g.markAt, id, at)) { g.markE = null; g.alt[1, 1] = Mathf.Min(g.alt[1, 1], 5f); }
        }
        static bool Torn(Pin p, int id, float at)
        {
            var b = p.on != null ? p.on.GetComponent<Hitbox>() : null;
            return b != null && b.limb == id && !b.Keeps(p.At, at);
        }

        /// <summary>Рез в стене: лежит в плоскости диска; чем острее угол, тем длиннее.</summary>
        void Slit(Disc d, Vector3 q, Vector3 n, Vector3 dir)
        {
            Vector3 ax = d.axSet ? d.ax : Vector3.Cross(d.side, d.v.normalized).normalized, t = Vector3.Cross(ax, n);
            if (t.magnitude < 0.3f) t = dir - n * Vector3.Dot(dir, n);
            if (t.magnitude < 0.05f) t = cam.right;
            if (Vector3.Dot(t, dir) < 0f) t = -t;
            float s = 1f - Mathf.Abs(Vector3.Dot(dir, n));
            Gore.Mark(q, n, (d.kind == 2 ? 0.56f : 0.34f) * (1f + (d.kind == 1 ? 1.3f : 0.5f) * s * s), Gore.Spot.Cut, 0f, 1f, Gore.Along(n, t));
        }

        static void Loose(Disc d)
        {
            d.st = Ds.Loose; d.t = 0f; d.e = null; d.v = new Vector3(Random.Range(-3f, 3f), Random.Range(3f, 6.5f), Random.Range(-3f, 3f));
            Snd.At("clank", d.p, 0.5f, Random.Range(1.1f, 1.4f));
        }

        void Stick(Disc d, HeroAim.Mark h, Vector3 dir)
        {
            Saw c = Saws[d.kind];
            int on = 0;
            Disc first = null;
            foreach (var q in discs) if (q.e == h.enemy && q.st == Ds.Stuck) { on++; if (first == null) first = q; }
            if (on >= DiscMax && first != null) Loose(first);
            d.st = Ds.Stuck; d.e = h.enemy; d.pin = new Pin(h.on, h.p + dir * 0.12f); d.dir = dir; d.t = 0f; d.T = c.sawT; d.dps = c.saw; d.acc = 0f; d.p = h.p;
            Snd.At("sawbite", h.p, 0.9f, Random.Range(0.92f, 1.1f));
        }

        void TickDisc(Disc d, float dt)
        {
            Saw c = Saws[d.kind];
            EnergyPal pal = Tint[d.kind];
            d.t += dt; d.a += dt * 42f * d.spin * (d.st == Ds.Loose ? 0.4f : 1f);
            switch (d.st)
            {
                case Ds.Fly:
                case Ds.Back: FlyDisc(d, c, pal, dt); break;
                case Ds.Stuck:
                {
                    Enemy e = d.e;
                    if (e == null || e.dead || !d.pin.Alive) { Loose(d); return; }
                    d.p = d.pin.At; d.acc += dt;
                    if (d.acc >= 0.1f)
                    {
                        d.acc -= 0.1f;
                        Vector3 o = (d.p - e.Center).normalized;
                        e.TakeHit(new Hit { amount = d.dps * 0.1f, point = d.p, dir = -o, kind = HitKind.Saw, by = Sawn[d.kind] }, 1f, d.weak);
                        if (Random.value < 0.35f) SparksAt(d.p, o, pal, 3, 5f);
                    }
                    if (d.t > d.T && d.st == Ds.Stuck) Loose(d);
                    break;
                }
                case Ds.Wall:
                    if (Random.value < dt * 22f) SparksAt(d.p, d.n, pal, 3, 5f);
                    if (d.t > 2.6f) Loose(d);
                    break;
                case Ds.Plant:
                {
                    d.acc += dt;
                    if (Random.value < dt * 30f) SparksAt(d.p, (d.n + new Vector3(Random.Range(-0.6f, 0.6f), Random.Range(-0.2f, 0.6f), Random.Range(-0.6f, 0.6f))).normalized, pal, 4, 7f);
                    if (d.acc >= 0.15f)
                    {
                        d.acc -= 0.15f;
                        for (int i = Enemy.All.Count - 1; i >= 0; i--)
                        {
                            if (i >= Enemy.All.Count) continue;
                            Enemy e = Enemy.All[i];
                            if (e == null || e.dead || e.Rising) continue;
                            Vector3 v = e.Center - d.p, u = v.normalized;
                            if (Mathf.Abs(v.y) > e.height * 0.7f + 1f || new Vector2(v.x, v.z).magnitude - e.radius > GrindR) continue;
                            Vector3 at = e.Center;
                            e.TakeHit(new Hit { amount = GrindDps * 0.15f, point = d.p + u * Mathf.Max(0.2f, v.magnitude - e.radius), dir = u, kind = HitKind.Saw, blast = true, from = d.p, by = Sawn[2] }, 1f, false);
                            Gore.Spray(at + Vector3.down * 0.4f, (u + Vector3.up * 0.6f).normalized, 5f, 6f, 0.6f);
                        }
                    }
                    if (d.pull > 0f)
                    {
                        d.pull -= dt;
                        foreach (var e in Enemy.All)
                        {
                            if (e == null || e.dead || e.Rising || e.boss) continue;
                            Vector3 v = d.p - e.transform.position, h = new Vector3(v.x, 0f, v.z);
                            float l = h.magnitude;
                            if (l > GrindPull || l < 0.6f || Mathf.Abs(v.y) > 6f) continue;
                            float k = (e is PawnAI ? 9f : e.flying ? 6f : 2.2f) * dt;
                            e.Drag(e.flying ? v.normalized * k : h / l * k);
                        }
                    }
                    if (d.t > GrindT) Loose(d);
                    break;
                }
                case Ds.Loose:
                {
                    d.v += Vector3.down * 16f * dt;
                    float s = d.v.magnitude * dt;
                    HeroAim.Mark w;
                    if (s > 1e-5f && HeroAim.World(d.p, d.v.normalized, s + 0.05f, out w, 0.05f))
                    {
                        d.v = (d.v - w.n * (1.45f * Vector3.Dot(d.v, w.n))) * 0.7f;
                        if (d.t < 1.2f) Snd.At("clank", d.p, 0.25f, Random.Range(1.2f, 1.6f));
                    }
                    else d.p += d.v * dt;
                    if (d.t > 1.6f) discs.Remove(d);
                    break;
                }
            }
        }

        void FlyDisc(Disc d, Saw c, EnergyPal pal, float dt)
        {
            if (d.st == Ds.Back)
            {
                Vector3 t = Muzzle(0) - d.p;
                if (t.magnitude < 1.4f || d.t > 2.5f) { Sfx1("disccatch", 0.5f); discs.Remove(d); return; }
                d.v = Vector3.RotateTowards(d.v, t, 14f * dt * (1f + d.t * 2f), 0f);
                d.v = d.v.normalized * Mathf.Min(58f, d.v.magnitude + 60f * dt);
            }
            float left = d.v.magnitude * dt;
            Vector3 dir = d.v.normalized;
            for (int g = 0; g < 4 && left > 1e-4f; g++)
            {
                HeroAim.Mark w;
                bool wall = HeroAim.World(d.p, dir, left + 0.05f, out w, d.kind == 2 ? 0.18f : 0.08f);
                float way = wall ? Mathf.Min(left, w.t) : left;
                City.Pass(d.p + dir * way, dir, way, 40f);
                HeroAim.Mark h = new HeroAim.Mark();
                foreach (var q in HeroAim.Enemies(d.p, dir, Mathf.Min(left, wall ? w.t : left), d.kind == 2 ? 0.55f : 0.24f))
                    if (!d.seen.Contains(q.enemy != null ? (object)q.enemy : q.shot)) { h = q; break; }
                if (h.ok)
                {
                    d.seen.Add(h.enemy != null ? (object)h.enemy : h.shot);
                    if (h.shot != null) { h.shot.TakeHit(new Hit { amount = 999f, point = h.p, dir = dir, kind = HitKind.Heavy }, 1f, false); continue; }
                    Enemy e = h.enemy;
                    d.weak = h.weak;
                    e.TakeHit(new Hit { amount = d.d * Mul * (d.st == Ds.Back ? DiscBack / Saws[0].d : 1f), point = h.p, dir = dir, kind = d.kind == 2 || d.st == Ds.Back ? HitKind.Heavy : HitKind.Bullet, box = h.box, by = Sawn[d.kind] }, 1f, h.weak);
                    Gore.Spray(h.p, dir, 14f, 9f, 0.35f, 0.05f, 1.2f);
                    d.hits++;
                    Snd.At("sawhit", h.p, 0.8f, Random.Range(0.9f, 1.15f), 0.03f);
                    if (d.kind != 2 && d.st == Ds.Fly)
                    {
                        if (e != null && !e.dead) { Stick(d, h, dir); return; }
                        if (d.hits >= 5) { Loose(d); return; }
                    }
                    continue;
                }
                if (wall && w.t <= left + 0.05f)
                {
                    Vector3 q = d.p + dir * Mathf.Max(0f, w.t - 0.02f), n = w.n;
                    if (w.box != null) HeroAim.Strike(w, d.d, dir, HitKind.Bullet); else City.Impact(q, n, d.d, true, dir);
                    SparksAt(q, n, pal, 9, 8f);
                    Slit(d, q, n, dir);
                    if (d.st == Ds.Back) { d.p += dir * left; left = 0f; break; }                       // на обратном пути стены не держат
                    if (d.kind == 1 && d.bounces < RicoMax)
                    {
                        d.bounces++; d.d *= 1f + RicoGain; d.p = q; d.v = Vector3.Reflect(d.v, n); dir = d.v.normalized; d.seen.Clear(); left -= w.t;
                        Snd.At("ricochet", q, 0.7f, 0.9f + 0.12f * d.bounces);
                        Enemy t = Nearest(q, 26f, dir, 0.55f);                                           // отскочил — доворачивает на ближнего врага
                        if (t != null) { Vector3 a = (t.Center - q).normalized; if (Vector3.Dot(a, n) > 0.05f) { d.v = a * c.v; dir = a; } }
                        continue;
                    }
                    d.p = q + n * 0.03f; d.n = n; d.dir = dir; d.t = 0f;
                    if (d.kind == 2)
                    {
                        d.st = Ds.Plant; Snd.At("grindplant", q);
                        int cnt = 0; Disc first = null;
                        foreach (var z in discs) if (z.st == Ds.Plant) { cnt++; if (first == null) first = z; }
                        if (cnt > GrindMax && first != null) Loose(first);
                    }
                    else { d.st = Ds.Wall; Snd.At("sawwall", q, 0.7f, Random.Range(0.9f, 1.1f)); }
                    return;
                }
                d.p += dir * left; left = 0f;
            }
            d.trail.Insert(0, d.p);
            if (d.trail.Count > 7) d.trail.RemoveAt(7);
            if (d.t > 3.2f && d.st == Ds.Fly) discs.Remove(d);
        }

        static Enemy Nearest(Vector3 p, float R, Vector3 dir, float min)
        {
            Enemy b = null;
            float bd = 1e9f;
            foreach (var e in Enemy.All)
            {
                if (e == null || e.dead || e.Rising) continue;
                Vector3 v = e.Center - p;
                float l = v.magnitude;
                if (l > R || l < 0.01f || Vector3.Dot(v, dir) / l < min) continue;
                if (l < bd && Enemy.Clear(p, e.Center)) { bd = l; b = e; }
            }
            return b;
        }

        // ОТЗЫВ: диски вырываются из тел и стен и летят назад сквозь всех
        bool Recall()
        {
            int n = 0;
            for (int i = discs.Count - 1; i >= 0; i--)
            {
                Disc d = discs[i];
                if (d.kind != 0 || (d.st != Ds.Stuck && d.st != Ds.Wall)) continue;
                Vector3 p = d.p, back = (Eye - p).normalized;
                Enemy e = d.e;
                d.e = null; d.st = Ds.Back; d.t = 0f; d.v = (back + Vector3.up * 0.6f).normalized * 24f; d.seen.Clear(); d.trail.Clear(); d.trail.Add(p); n++;
                if (e != null && !e.dead)
                {
                    e.TakeHit(new Hit { amount = DiscBack * 0.7f, point = p, dir = back, kind = HitKind.Heavy, by = Sawn[0] }, 1f, d.weak);
                    Gore.Spray(p, back, 26f, 9f, 0.45f, 0.055f, 1.3f);
                }
            }
            if (n == 0) { Sfx1("dry", 0.6f); return false; }
            Sfx1("recall"); if (gv != null) gv.Kick(0.4f);
            return true;
        }

        bool FanDiscs()
        {
            Kick(1.3f, 0.25f); Sfx1("discfan");
            Vector3 d = (AimAt(120f) - From(0)).normalized;
            for (int i = -2; i <= 2; i++) Spawn(1, (d + cam.right * (i * 0.16f)).normalized);
            return true;
        }

        bool PullAll()
        {
            int n = 0;
            foreach (var d in discs)
            {
                if (d.st != Ds.Plant) continue;
                d.pull = GrindPullT; d.t = Mathf.Min(d.t, GrindT - GrindPullT - 0.3f); n++;
                Vector3 p = d.p, nn = d.n;
                Energy.Play(GrindPullT, (b, t) =>
                {
                    for (int i = 0; i < 3; i++) { float u = 1f - Mathf.Repeat(t * 1.4f + i / 3f, 1f); b.Decal(p + nn * 0.08f, 0.5f + GrindPull * u, EnergyBatch.Ring, 0.2f + 0.6f * u, i * 0.3f, 0.7f, Tint[2].a, Tint[2].b, 0.8f, nn); }
                });
            }
            if (n == 0) { Sfx1("dry", 0.6f); return false; }
            Sfx1("pull");
            return true;
        }

        // ================================================================ плазменная пушка
        void Sun()
        {
            Vector3 m = From(0), d = (AimAt(120f) - m).normalized;
            Kick(2f, 0.5f); Sfx1("sun"); MuzzleFx(0, 2f, Tint[0]); SmokeOut(0, 2.4f, 2);
            bolts.Add(new Bolt { kind = Bk.Sun, p = m, v = d * SunV, life = 5f, c = Tint[0], seed = Rnd() });
            Knock(-Aim * 5f);
        }

        void BoomSun(Bolt b) { b.dead = true; Explode(b.p, SunR, SunB, Tint[0], 1.5f, b.weakOn, "solnce"); }

        void Explode(Vector3 q, float R, float dmg, EnergyPal c, float size, Enemy weakOn = null, string by = "sverhnovaya")
        {
            float s = Rnd();
            RaycastHit gh;
            bool ground = Physics.Raycast(q + Vector3.up * 0.2f, Vector3.down, out gh, 4f, Layers.WorldMask, QueryTriggerInteraction.Ignore), low = ground && q.y - gh.point.y < R;
            float floor = low ? gh.point.y : -1e9f;
            Energy.Play(EnergyFx.BoomT, (b, t) => EnergyFx.Boom(b, q, t, R, c, s, floor));
            if (low)                                                   // из пола выбивает обломки
                for (int i = 0; i < 9f * size; i++)
                {
                    float a = Random.value * 6.28f, v = Random.Range(3f, 9f);
                    var o = new Vector3(Mathf.Cos(a), 0f, Mathf.Sin(a));
                    Gore.Throw(new Vector3(q.x, floor + 0.2f, q.z) + o * 0.6f, o * v + Vector3.up * Random.Range(4f, 10f), Random.Range(0.07f, 0.20f), Gore.Bit.Stone);
                }
            if (ground) Gore.Mark(gh.point, gh.normal, R * 0.8f, Gore.Spot.Soot);
            for (int i = 0; i < 3; i++) Gore.Puff(q + new Vector3(Random.Range(-1f, 1f), Random.Range(-0.5f, 1f), Random.Range(-1f, 1f)) * (R * 0.3f), R * 0.25f, R * 0.9f, new Color(0.3f, 0.26f, 0.25f, 0.4f), Random.Range(0.8f, 1.4f), new Vector3(Random.Range(-1f, 1f), Random.Range(0.5f, 2f), Random.Range(-1f, 1f)));
            Snd.At("blastbig", q, 1f, Random.Range(0.95f, 1.05f));
            HeroAim.Blast(q, R, dmg, 0.45f, null, true, weakOn, by);
            if (Hero == null) return;
            float l = (Hero.Feet - q).magnitude;
            if (l < 30f) Shake(0.8f * (1f - l / 30f));
            if (l < R * 0.8f)                                          // своим взрывом подбрасывает — на нём можно прыгать
            {
                float k = 1f - l / (R * 0.8f);
                Vector3 d = (Hero.Feet + Vector3.up * 0.9f - q).normalized;
                Knock(new Vector3(d.x * 12f * k, 6f + 9f * k, d.z * 12f * k));
            }
        }

        void Lance()
        {
            Vector3 o = Eye, d = Aim, a = From(0);
            EnergyPal c = Tint[1];
            HeroAim.Mark w;
            for (int i = MageWall.Active.Count - 1; i >= 0; i--)           // стены мага луч прошивает
            {
                MageWall q = MageWall.Active[i];
                if (q == null) continue;
                Vector3 v = q.transform.position + Vector3.up * 1.5f - o;
                float t = Vector3.Dot(v, d);
                if (t > 0f && (v - d * t).magnitude < 2.4f) q.TakeHit(new Hit { amount = 999f, point = q.transform.position, dir = d, kind = HitKind.Blast }, 1f, false);
            }
            Physics.SyncTransforms();
            bool wall = HeroAim.World(o, d, 400f, out w);
            Vector3 end = wall ? w.p : o + d * 250f, n = wall ? w.n : Vector3.up;
            float s = Rnd();
            var hits = new List<HeroAim.Mark>(HeroAim.Enemies(o, d, wall ? w.t : 400f, 0.35f));
            foreach (var h in hits) HeroAim.Strike(h, LanceD * Mul, d, HitKind.Heavy, false, "kopyo");
            Kick(2.2f, 0.6f); Sfx1("lance"); MuzzleFx(0, 2.2f, c); SmokeOut(0, 2.4f, 2);
            Energy.Play(EnergyFx.LanceT, (b, t) => EnergyFx.Lance(b, a, end, t, s, c));
            if (wall) { Vector3 at = end + n * 0.3f; Energy.Play(EnergyFx.BoomT, (b, t) => EnergyFx.Boom(b, at, t, 1.9f, c, s, -1e9f)); Gore.Mark(end, n, 1.8f, Gore.Spot.Soot); Snd.At("blast", end, 0.8f); }
            if (wall && w.box != null && !(w.box.owner is MageWall)) HeroAim.Strike(w, 200f, d, HitKind.Heavy);      // бочка на пути копья
            City.Pass(end, d, wall ? w.t : 90f, 200f); if (wall) City.Boom(end, 2.2f, 60f);
            Knock(-d * 7f);
            aiming = false;
        }

        // винтовка: пуля летит дальше сквозь каждого, кого убила, и останавливается в первом, кто устоял
        void Snipe()
        {
            Vector3 o = Eye, d = Aim, a = From(0);
            EnergyPal c = Tint[3];
            HeroAim.Mark w;
            bool wall = HeroAim.World(o, d, 400f, out w), stop = false, head = false;
            Vector3 end = wall ? w.p : o + d * 260f, n = wall ? w.n : Vector3.up;
            float s = Rnd();
            var hits = new List<HeroAim.Mark>(HeroAim.Enemies(o, d, wall ? w.t : 400f, assist * (quiet ? 0.8f : 0.5f)));
            foreach (var h in hits)
            {
                if (h.shot != null) { h.shot.TakeHit(new Hit { amount = 999f, point = h.p, dir = d, kind = HitKind.Heavy }, 1f, false); continue; }
                Enemy e = h.enemy;
                if (e == null || e.dead) continue;
                Vector3 p = h.p;
                float size = Mathf.Min(1.25f, 0.45f + e.height * 0.16f);
                e.TakeHit(new Hit { amount = SnipeD * Mul, point = p, dir = d, kind = HitKind.Heavy, precise = true, heal = 0.08f, box = h.box, by = "prigovor" }, h.weak ? (e.boss ? SnipeBoss : quiet ? SnipeHeadQ : SnipeHead) : 1f, h.weak);
                if (h.weak && !e.dead) e.Knee(SnipeKnee);
                if (h.weak) { head = true; Energy.Play(EnergyFx.PierceT, (b, t) => EnergyFx.Pierce(b, p, d, t, size, c, s)); }
                if (!e.dead) { end = p; stop = true; break; }
            }
            City.Pass(end, d, Mathf.Min((end - o).magnitude, 160f), 200f);
            if (wall && !stop)
            {
                if (w.box == null) City.Impact(end, n, SnipeD, true, d); else w.box.owner.TakeHit(new Hit { amount = SnipeD, point = end, dir = d, kind = HitKind.Heavy, box = w.box }, 1f, false);
                Energy.Play(EnergyFx.HitT, (b, t) => EnergyFx.HitWall(b, end, n, t, c, 2.6f, s));
                Gore.Mark(end, n, 0.42f, Gore.Spot.Soot);
                for (int i = 0; i < 5; i++) Gore.Throw(end + n * 0.12f, n * Random.Range(2f, 6f) + new Vector3(Random.Range(-2f, 2f), Random.Range(1f, 4f), Random.Range(-2f, 2f)), Random.Range(0.04f, 0.10f), Gore.Bit.Stone);
                Gore.Puff(end, 0.3f, 1.5f, new Color(0.5f, 0.46f, 0.42f, 0.5f), 0.7f, n * 1.6f);
            }
            Kick(quiet ? 0.75f : 1.15f, 0.28f); Sfx1("snipe", 1.1f);
            if (head) Snd.At("snipehead", end, 1f, Random.Range(0.96f, 1.04f));
            MuzzleFx(0, quiet ? 0.5f : 1.05f, c); SmokeOut(0, 1.4f, quiet ? 1 : 2);
            Vector3 r = cam.right;
            Energy.Play(0.26f, (b, t) =>                                  // струи из прорезей дула
            {
                Vector3 p = Muzzle(0) - Aim * 0.06f;
                for (int q = -1; q <= 1; q += 2) EnergyFx.Sparks(b, p, (Aim + r * (q * 1.6f)).normalized, t, 0.24f, s + q * 7f, 9, 13f, c, 0.30f, 4f, 0.014f);
            });
            Energy.Play(EnergyFx.RailT, (b, t) => EnergyFx.Rail(b, a, end, t, s, c));
            if (motor != null && !motor.Grounded) Knock(-d * 2.2f);
        }

        // замедление: у крупных врагов на виду подсвечена голова
        void Heads(EnergyBatch b, float time)
        {
            Vector3 o = Eye;
            float k = Mathf.SmoothStep(0f, 1f, quietT / 0.35f);
            EnergyPal c = Tint[3];
            if ((quietLook -= Time.unscaledDeltaTime) <= 0f)
            {
                quietLook = 0.12f; quietAt.Clear();
                foreach (var e in Enemy.All)
                {
                    if (e == null || e.dead || e.Rising || e is PawnAI) continue;
                    Vector3 v = e.Center - o;
                    if (v.magnitude < 140f && Vector3.Dot(v.normalized, Aim) > 0.6f && Enemy.Clear(o, HeadOf(e))) quietAt.Add(e);
                }
            }
            foreach (var e in quietAt)
            {
                if (e == null || e.dead) continue;
                Vector3 p = HeadOf(e);
                float z = Mathf.Max(e.transform.lossyScale.y * 0.62f, (p - o).magnitude * 0.030f);
                b.dark = true;
                b.Sprite(p, z * (1.9f - 0.7f * k), EnergyBatch.Ring, 0.42f, 0.2f, 1.1f * k, c.a, c.b, 0.5f, time * 0.6f);
                b.Sprite(p, z * 0.22f, EnergyBatch.Glow, 0f, 0f, 1.2f * k, c.a, c.b);
                b.dark = false;
            }
        }

        void Nova(float k)
        {
            Vector3 m = From(0), d = (AimAt(120f) - m).normalized;
            Kick(1.4f + 1.2f * k, 0.4f + 0.3f * k); Sfx1("nova", 1f, 1.15f - 0.3f * k); MuzzleFx(0, 1.3f + k, Tint[2]); SmokeOut(0, 2.4f, 2);
            bolts.Add(new Bolt { kind = Bk.Nova, p = m, v = d * 40f, life = 5f, c = Tint[2], seed = Rnd(), k = 0.4f + 0.8f * k, d = Mathf.Lerp(NovaMin, NovaMax, k), R = Mathf.Lerp(NovaR0, NovaR1, k) });
            Knock(-Aim * (3f + 4f * k));
        }

        // КОЛОДЕЦ: точка, которая стягивает врагов и потом рвётся
        void PlaceWell()
        {
            Vector3 o = Eye;
            var h = HeroAim.Scan(o, Aim, 60f, 0.1f);
            Vector3 p = h.ok ? h.p + (h.world ? h.n : Vector3.up) * 0.6f : o + Aim * 30f;
            Kick(1.8f, 0.5f); Sfx1("well"); Snd.At("wellhum", p);
            Tracer(From(0), p, Tint[2], 1.4f, 180f);
            wells.Add(new Well { p = p, seed = Rnd() });
        }

        void TickWell(Well q, float dt)
        {
            q.t += dt;
            foreach (var e in Enemy.All)
            {
                if (e == null || e.dead || e.Rising || e.boss) continue;
                Vector3 v = q.p - e.transform.position;
                float l = v.magnitude;
                if (l > WellR || l < 0.7f) continue;
                float k = (e is PawnAI ? 11f : e.flying ? 9f : e.height > 4f ? 1.6f : 3.5f) * dt;
                Vector3 h = new Vector3(v.x, 0f, v.z);
                e.Drag(e.flying ? v / l * k : h.sqrMagnitude > 0.01f ? h.normalized * k : Vector3.zero);
            }
            if (q.t > WellT) { wells.Remove(q); Explode(q.p, 7f, WellD, Tint[2], 1.6f); }
        }

        // ================================================================ летящая плазма
        static Vector3 HeadOf(Enemy e) { return e.HeadPoint; }

        void Small(Vector3 p, Vector3 n, Bolt b)
        {
            float s = Rnd(), r = b.kind == Bk.Swarm ? 0.28f : 0.42f;
            EnergyPal c = b.c;
            Energy.Play(0.4f, (B, t) => EnergyFx.Burst(B, p, n, t, r, s, c));
            Snd.At("popblast", p, b.kind == Bk.Swarm ? 0.4f : 0.6f, Random.Range(0.9f, 1.2f), 0.03f);
            if (b.kind == Bk.Swarm) HeroAim.Blast(p, SwarmR, SwarmSplash, 0.4f, null, false, null, "roy");
        }

        void TickBolt(Bolt b, float dt)
        {
            if (b.dead) { bolts.Remove(b); return; }
            if (b.delay > 0f) { b.delay -= dt; if (b.kind == Bk.Lock) b.p = Muzzle(b.side); return; }
            b.t += dt;
            if (b.t > b.life)
            {
                if (b.kind == Bk.Sun) BoomSun(b); else if (b.kind == Bk.Nova) Explode(b.p, b.R, b.d, b.c, 1f + b.k);
                bolts.Remove(b);
                return;
            }
            // самонаведение: веер — в голову, захват — в цель, рой — к тому, кто почти на пути
            if (b.kind == Bk.Fan || b.kind == Bk.Lock)
            {
                if (b.e == null || b.e.dead) b.e = Nearest(b.p, 30f, b.v.normalized, -1f);
                if (b.e != null) b.v = Vector3.RotateTowards(b.v, (b.kind == Bk.Fan ? HeadOf(b.e) : b.e.Center) - b.p, (b.t < 0.12f ? 2f : 16f) * dt * (1f + b.t * 3f), 0f);
                b.v = b.v.normalized * Mathf.Min(b.kind == Bk.Fan ? 75f : 62f, b.v.magnitude + 110f * dt);
            }
            else if (b.kind == Bk.Swarm)
            {
                if (b.e == null || b.e.dead) b.e = Nearest(b.p, 40f, b.v.normalized, 0.97f);
                if (b.e != null) b.v = Vector3.RotateTowards(b.v, b.e.Center - b.p, SwarmTurn * Mathf.Deg2Rad * dt * 3f, 0f);
            }
            float l = b.v.magnitude * dt;
            Vector3 d = b.v.normalized;
            HeroAim.Mark w;
            bool wall = HeroAim.World(b.p, d, l, out w, 0.05f);
            var list = HeroAim.Enemies(b.p, d, wall ? w.t : l, b.kind == Bk.Sun || b.kind == Bk.Nova ? 0.4f : 0.18f);
            if (list.Count > 0)
            {
                HeroAim.Mark h = list[0];
                bolts.Remove(b);
                if (h.shot != null) h.shot.TakeHit(new Hit { amount = 999f, point = h.p, dir = d, kind = HitKind.Heavy }, 1f, false);
                if (b.kind == Bk.Sun)
                {
                    if (h.enemy != null) { if (h.weak) b.weakOn = h.enemy; h.enemy.TakeHit(new Hit { amount = SunD, point = h.p, dir = d, kind = HitKind.Heavy, box = h.box, by = "solnce" }, 1f, h.weak); }
                    b.p = h.p; BoomSun(b);
                }
                else if (b.kind == Bk.Nova) Explode(h.p, b.R, b.d, b.c, 1f + b.k, h.weak ? h.enemy : null);
                else
                {
                    if (h.enemy != null) h.enemy.TakeHit(new Hit { amount = b.kind == Bk.Fan ? FanD : b.d, point = h.p, dir = d, kind = b.kind == Bk.Lock ? HitKind.Heavy : HitKind.Bullet, box = h.box, by = b.kind == Bk.Fan ? "sokol" : "roy" }, 1f, b.kind == Bk.Fan || h.weak);
                    Small(h.p, -d, b);
                }
                return;
            }
            if (wall)
            {
                bolts.Remove(b);
                b.p = w.p + w.n * 0.1f;
                if (w.box != null) HeroAim.Strike(w, b.kind == Bk.Sun ? 200f : Mathf.Max(20f, b.d), d, HitKind.Bullet); else City.Impact(w.p, w.n, Mathf.Max(20f, b.d), false, d);
                if (b.kind == Bk.Sun) BoomSun(b);
                else if (b.kind == Bk.Nova) Explode(b.p, b.R, b.d, b.c, 1f + b.k);
                else { Small(w.p, w.n, b); Gore.Mark(w.p, w.n, 0.35f, Gore.Spot.Soot); }
                return;
            }
            City.Pass(b.p + d * l, d, l, 12f);
            b.p += b.v * dt;
        }

        // ================================================================ такт
        bool Dry() { Sfx1("dry", 0.5f); return false; }

        void Update()
        {
            float dt = Time.deltaTime;
            markT -= Time.unscaledDeltaTime; markKillT -= Time.unscaledDeltaTime; msgT -= Time.unscaledDeltaTime;
            if (cam == null || dt <= 0f || Battle.Paused) return;
            Physics.SyncTransforms();                                   // попадания по позе этого кадра, а не прошлого шага физики
            bool live = Hero == null || !Hero.Dead, keys = live && Cursor.lockState == CursorLockMode.Locked && (motor == null || !motor.Flying);
            TickWheel(keys);
            if (Wheel) keys = false;                                     // пока выбираешь — не стреляешь
            if (keys)
            {
                for (int i = 0; i < Slots; i++) if (Inp.Down((K)((int)K.N1 + i))) Select(i);
                if (Inp.Down(K.X) && prev != slot) Select(prev);
            }
            bool can = keys && swap >= 1f && !Enemy.Paused;
            bool fireHeld = keys && (Inp.MouseHeld(0) || Inp.Held(K.F)), firePress = keys && (Inp.MouseDown(0) || Inp.Down(K.F));
            bool byE = keys && Inp.Held(K.E), byMouse = keys && !byE && Inp.MouseHeld(1), altPress = keys && (Inp.Down(K.E) || Inp.MouseDown(1));
            Refused -= dt;
            if (Site.AtBase)                                            // в штабе не стреляют
            {
                if (firePress && !Away) { Refused = 1.6f; Sfx1("dry", 0.5f); }
                can = fireHeld = firePress = byE = byMouse = altPress = false; want = 0f;
            }
            bool abil = byE || byMouse, rel = !byE && !lastE;              // отпустил правую кнопку — сработала, отпустил E — отмена
            int s = slot, v = kinds[s];

            swap = Mathf.Min(1f, swap + dt / (s == 2 ? 0.32f : 0.22f));
            flash = Mathf.Max(0f, flash - dt * 14f); vent -= dt; want -= dt;
            if (firePress) want = 0.15f;                                 // нажал чуть раньше, чем готово, — выстрелит само
            for (int i = 0; i < Slots; i++)
                for (int j = 0; j < 3; j++)
                {
                    if (cds[i, j] > 0f) cds[i, j] -= dt;
                    if (alt[i, j] > 0f && !(i == 1 && j == 1 && markE != null)) alt[i, j] -= dt;
                }
            if (quiet && !live) EndQuiet();
            if (markE != null && markE.dead) { markE = null; alt[1, 1] = Mathf.Min(alt[1, 1], 5f); }
            bool held = can && abil, fire = can && (fireHeld || want > 0f);
            aiming = false; locking = false;

            switch (s)
            {
                case 0:
                    if (v == 0) { Hold(held, abil, can, rel, firePress, FanT, Fan, FanCd, dt); if (charge <= 0f) Shoot(fire && !held, FalconCd, dt, Falcon); }
                    else if (v == 1) { Tap(altPress && can, Detonate, NeedleAlt); Shoot(fire, NeedleCd, dt, NeedleShot); }
                    else { Hold(held, abil, can, rel, firePress, StunCharge, StunShot, StunCd, dt); if (charge <= 0f) Shoot(fire && !held, SparkCd, dt, SparkShot); }
                    break;
                case 1: Shotgun(v, held, abil, can, rel, fire, firePress, altPress, dt); break;
                case 3:
                    if (v == 0) Tap(altPress && can, Recall, Saws[0].alt); else if (v == 1) Tap(altPress && can, FanDiscs, Saws[1].alt); else Tap(altPress && can, PullAll, Saws[2].alt);
                    Shoot(fire, Saws[v].cd, dt, ShootDisc);
                    break;
                case 4: Cannon(v, held, abil, can, rel, fire, fireHeld, firePress, altPress, dt); break;
                case 5: Rifle(can, fire, fireHeld, altPress, dt); break;
            }
            if (s == 2) GatAbility(v, can, abil, rel, firePress, altPress, dt);
            GatTick(dt, fireHeld, can && s == 2);
            for (int i = discs.Count - 1; i >= 0; i--) if (i < discs.Count) TickDisc(discs[i], dt);
            for (int i = bolts.Count - 1; i >= 0; i--) if (i < bolts.Count) TickBolt(bolts[i], dt);
            for (int i = wells.Count - 1; i >= 0; i--) TickWell(wells[i], dt);
            Forget();
            Loops();
            lastE = Inp.Held(K.E);
        }
        bool lastE;
        readonly List<Enemy> gone = new List<Enemy>();

        void Forget()
        {
            gone.Clear();
            foreach (var kv in needles) if (kv.Key == null || kv.Key.dead) gone.Add(kv.Key);
            foreach (var e in gone) needles.Remove(e);
            locks.RemoveAll(e => e == null || e.dead);
            stunned.RemoveAll(q => q.e == null || q.e.dead || Time.time > q.until);
        }

        void Shoot(bool fire, float cd, float dt, Action fn)
        {
            int s = slot, v = kinds[s];
            if (!fire || cds[s, v] > 0f) return;
            cds[s, v] = Mathf.Max(cds[s, v], -dt) + cd;                 // остаток кадра переносится: темп ровный при любой частоте кадров
            want = 0f;
            fn();
        }

        void Tap(bool press, Func<bool> fn, float cd)
        {
            if (!press) return;
            int s = slot, v = kinds[s];
            if (alt[s, v] > 0f) { Dry(); return; }
            if (fn()) alt[s, v] = cd;
        }

        // способность копится, пока держишь; огонь с полным зарядом — сработала
        void Hold(bool held, bool abil, bool can, bool rel, bool firePress, float T, Func<bool> fn, float cd, float dt)
        {
            int s = slot, v = kinds[s];
            if (held && alt[s, v] <= 0f && cds[s, v] <= 0f)
            {
                if (charge <= 0f) { charge = 1e-3f; Sfx1("charging", 0.5f, 1.2f); }
                charge = Mathf.Min(1f, charge + dt / T);
                if (charge >= 1f && firePress) { charge = 0f; want = 0f; altLock = true; if (fn()) { alt[s, v] = cd; cds[s, v] = 0.3f; } }
            }
            else if (charge > 0f)
            {
                if (charge >= 1f && !abil && can && !altLock && rel && fn()) { alt[s, v] = cd; cds[s, v] = 0.3f; }
                charge = 0f;
            }
            if (!abil) altLock = false;
        }

        void Shotgun(int v, bool held, bool abil, bool can, bool rel, bool fire, bool firePress, bool altPress, float dt)
        {
            if (burst > 0)
            {
                burstT -= dt;
                if (burstT <= 0f) { burst--; burstT = 0.15f; Pellets(VolleyN, VolleyD * TripleK, VolleySpread * 1.15f, Tint[0], 1.6f); cds[1, 0] = 0.8f; }
                return;
            }
            if (v == 0)
            {
                Tap(altPress && can, () => { if (cds[1, 0] > 0.25f) return false; burst = 3; burstT = 0f; return true; }, TripleCd);
                Shoot(fire && burst == 0, VolleyCd, dt, () => Pellets(VolleyN, VolleyD, VolleySpread, Tint[0], 1.45f));
            }
            else if (v == 1)
            {
                if (markE == null) Hold(held, abil, can, rel, firePress, MarkCharge, MarkShot, 0f, dt);
                if (charge <= 0f) Shoot(fire && !(held && markE == null), MarkCd, dt, () => Pellets(MarkN, MarkD, MarkSpread, Tint[1], 1.45f));
            }
            else
            {
                if (held && alt[1, 2] <= 0f && cds[1, 2] <= 0f)
                {
                    if (charge <= 0f) Sfx1("corecharge", 0.8f);
                    charge += dt / SlugFull;
                    if (firePress && charge > 0.15f) { Slug(Mathf.Min(1f, charge)); charge = 0f; want = 0f; alt[1, 2] = SlugCd; cds[1, 2] = 0.7f; }
                    else if (charge * SlugFull > SlugOver) { charge = 0f; alt[1, 2] = SlugCd; CoreBoom(); }
                }
                else if (charge > 0f)
                {
                    if (charge > 0.15f && can && rel) { Slug(Mathf.Min(1f, charge)); alt[1, 2] = SlugCd; cds[1, 2] = 0.7f; }
                    charge = 0f;
                }
                if (charge <= 0f) Shoot(fire && !held, CoreCd, dt, () => Pellets(CoreN, CoreD, CoreSpread, Tint[2], 1.45f));
            }
        }

        void Cannon(int v, bool held, bool abil, bool can, bool rel, bool fire, bool fireHeld, bool firePress, bool altPress, float dt)
        {
            if (v == 0)
            {
                Bolt sun = null;
                foreach (var b in bolts) if (b.kind == Bk.Sun && !b.dead) { sun = b; break; }
                if (sun != null && can && (altPress || firePress)) { BoomSun(sun); want = 0f; }
                else Shoot(fire, SunCd, dt, Sun);
            }
            else if (v == 1)
            {
                if (held && cds[4, 1] <= 0f && (charge > 0f || altPress))
                {
                    if (charge <= 0f) { charge = 1e-3f; Sfx1("slowmo", 0.9f); }
                    charge = Mathf.Min(1f, charge + Time.unscaledDeltaTime / LanceSlow);
                    aiming = true;
                    if (firePress || charge >= 1f) { charge = 0f; want = 0f; cds[4, 1] = LanceCd; Lance(); }
                }
                else
                {
                    if (charge > 0.02f && can && cds[4, 1] <= 0f && !abil && rel) { cds[4, 1] = LanceCd; Lance(); }
                    charge = 0f;
                    Shoot(fire, LanceCd, dt, Lance);
                }
            }
            else if (can && cds[4, 2] <= 0f && altPress) { cds[4, 2] = NovaCd; alt[4, 2] = NovaCd; charge = 0f; PlaceWell(); }
            else if (can && cds[4, 2] <= 0f && fireHeld)
            {
                if (charge <= 0f) Sfx1("novacharge", 0.9f);
                charge = Mathf.Min(1f, charge + dt / NovaFull); want = 0f; Shake(0.02f * charge);
            }
            else if (charge > 0f)
            {
                float k = charge;
                charge = 0f;
                if (can) { cds[4, 2] = NovaCd; Nova(k); }
            }
        }

        // винтовка: зажал — выстрел раз в три секунды; замедление — три выстрела подряд, счёт времени настоящий
        void Rifle(bool can, bool fire, bool fireHeld, bool altPress, float dt)
        {
            if (!quiet)
            {
                if (altPress && can)
                {
                    if (alt[5, 0] > 0f) { Dry(); return; }
                    quiet = true; quietT = 0f; quietN = QuietN; quietGap = 0.12f; quietHeld = 0f; quietEnd = 0f; quietLook = 0f; quietAt.Clear(); want = 0f;
                    Sfx1("focusin");
                }
                else Shoot(fire, SnipeCd, dt, Snipe);
                return;
            }
            float real = Mathf.Min(0.1f, Time.unscaledDeltaTime);
            quietT += real; quietGap -= real; quietHeld = fireHeld ? quietHeld + real : 0f;
            if (can && quietN > 0 && quietGap <= 0f && (want > 0f || quietHeld > 0.9f))
            {
                quietGap = QuietGap; quietHeld = 0f; quietN--; want = 0f;
                Snipe();
                if (quietN <= 0) quietEnd = 0.22f;
            }
            if (quietN <= 0 ? (quietEnd -= real) <= 0f : quietT >= QuietT || (altPress && quietT > 0.3f)) EndQuiet();
        }

        // замедление кончилось: третий выстрел, время вышло, сменил оружие или погиб
        void EndQuiet()
        {
            if (!quiet) return;
            quiet = false; quietAt.Clear();
            alt[5, 0] = QuietCd; cds[5, 0] = quietN < QuietN ? SnipeCd : 0f;
            Snd.Play("focusout", 0.8f, 1f);
        }

        void GatAbility(int v, bool can, bool abil, bool rel, bool firePress, bool altPress, float dt)
        {
            if (v == 0) { if (altPress && can) { if (heat[0] >= VentMin && alt[2, 0] <= 0f) { Vent(); alt[2, 0] = VentCd; } else Dry(); } }
            else if (v == 1) { if (altPress && can) { if (alt[2, 1] <= 0f && brace <= 0f && over <= 0f) { brace = BraceT; Sfx1("brace"); } else Dry(); } }
            else if (can && abil && alt[2, 2] <= 0f)
            {
                locking = true;
                LockOn(dt);
                if (firePress && locks.Count > 0) { Launch(); alt[2, 2] = LockCd; }
            }
            else if (locks.Count > 0) { if (can && rel && alt[2, 2] <= 0f && Launch()) alt[2, 2] = LockCd; locks.Clear(); }
        }

        // гул моторов, пилы в телах, мельница
        void Loops()
        {
            int v = kinds[2];
            Snd.Loop("l_spin", spinV > 0.02f ? spinV * (v == 1 ? 0.8f : 0.6f) : 0f, (0.35f + 0.65f * spinV) * (v == 1 ? 0.62f : v == 2 ? 0.8f : 1f));
            float st = 0f, gr = 0f;
            foreach (var d in discs)
            {
                float k = 1f / (1f + Mathf.Pow((d.p - Eye).magnitude / 11f, 1.5f));
                if (d.st == Ds.Stuck) st = Mathf.Min(1f, st + k * 0.5f); else if (d.st == Ds.Plant) gr = Mathf.Min(1f, gr + k * 0.8f);
            }
            Snd.Loop("l_saw", st); Snd.Loop("l_grind", gr);
        }

        // ================================================================ свечение: летящая плазма, хвосты дисков, иглы, метка, захваты, колодец
        // у рук своя глубина: чтобы блик не прятался за стволом, рисуем его ближе к глазу
        static void Near(EnergyBatch b, Vector3 p, float size, float kind, float pow, EnergyPal c)
        {
            Vector3 v = p - b.cam;
            float z = Mathf.Abs(Vector3.Dot(v, Vector3.Cross(b.right, b.up))), k = z > 0.2f ? 0.2f / z : 1f;
            b.Sprite(b.cam + v * k, size * k, kind, kind == EnergyBatch.Flash ? 0.2f : 0f, Random.value, pow, c.a, c.b);
        }

        void Draw(EnergyBatch b, float time)
        {
            if (cam == null) return;
            if (quiet) Heads(b, time);
            foreach (var q in bolts)
            {
                if (q.delay > 0f || q.dead) continue;
                Vector3 d = q.v.normalized;
                if (q.kind == Bk.Sun || q.kind == Bk.Nova)
                {
                    EnergyFx.Plasma(b, q.p, d, time, q.k, q.seed, q.c);
                }
                else
                {
                    float s = q.kind == Bk.Swarm ? 0.6f : 1f;
                    var dim = new EnergyPal(q.c.b.x, q.c.b.y, q.c.b.z, q.c.b.x, q.c.b.y, q.c.b.z);
                    b.Sprite(q.p, 0.75f * s, EnergyBatch.Glow, 0f, 0f, 1f, q.c.a, q.c.b);
                    b.Spark(q.p, d, 1.5f * s, 0.075f * s, 0.05f, q.c, 1.3f);
                    b.Spark(q.p, d, 3.4f * s, 0.13f * s, 0.45f, dim, 0.7f);
                    if ((q.p - b.cam).sqrMagnitude < 1600f)
                        for (int i = 0; i < 4; i++) { float u = Mathf.Repeat(i / 4f + time * 4.1f, 1f); b.Sprite(q.p - d * ((0.25f + 2.2f * u) * s), (0.22f + 0.34f * u) * s, EnergyBatch.FireK, 0.18f + 0.80f * u, EnergyFx.Rnd(q.seed + i), 0.95f, q.c.a, q.c.b, 0.45f, i * 2f + time * 3f); }
                }
            }
            foreach (var d in discs)
            {
                EnergyPal c = Tint[d.kind];
                float sd = d.seed - Mathf.Floor(d.seed), sz = d.size;
                if ((d.st == Ds.Fly || d.st == Ds.Back) && d.trail.Count > 2)
                {
                    b.Ribbon(d.trail, q => 0.26f * sz * (1f - q), EnergyBatch.Bolt, 0.35f, sd, 0.65f, c.b, c.b);
                    b.Ribbon(d.trail, q => 0.14f * sz * (1f - q), EnergyBatch.Beam, 0.08f, sd, 1f, c.a, c.b);
                    b.Bend(d.p, 1.5f * sz, EnergyBatch.Twist, 0f, 0.12f);
                }
                if (d.st != Ds.Loose) b.Sprite(d.p, 0.85f * sz, EnergyBatch.Glow, 0f, 0f, d.st == Ds.Stuck ? 0.35f : 0.5f, c.b, c.b);
                if (d.st == Ds.Plant) b.Decal(d.p + d.n * 0.06f, GrindR / 0.86f, EnergyBatch.Ring, 0.55f, sd, 0.35f, c.a, c.b, 0.9f, d.n);
            }
            foreach (var kv in needles)
            {
                if (kv.Key == null) continue;
                foreach (var q in kv.Value)
                {
                    if (!q.at.Alive) continue;
                    Vector3 p = q.at.At;
                    b.Spark(p - q.d * 0.05f, q.d, 0.32f, 0.018f, 0.1f, Tint[1], 1.2f);
                    b.Sprite(p, 0.22f + 0.06f * Mathf.Sin(time * 9f + p.x), EnergyBatch.Glow, 0f, 0f, 0.8f, Tint[1].a, Tint[1].b);
                }
            }
            if (markE != null && markAt.Alive)
            {
                Vector3 p = markAt.At;
                float k = 0.5f + 0.5f * Mathf.Sin(time * 8f);
                b.Sprite(p, 0.5f + 0.12f * k, EnergyBatch.Ring, 0.1f, 0.2f, 1.2f, Tint[1].a, Tint[1].b, 0.9f);
                b.Sprite(p, 0.5f, EnergyBatch.Glow, 0f, 0f, 0.8f + 0.4f * k, new Vector3(0.8f, 0.95f, 1f), new Vector3(0.2f, 0.6f, 1f));
            }
            for (int i = 0; i < locks.Count; i++)
            {
                Enemy e = locks[i];
                if (e == null || locks.IndexOf(e) != i) continue;
                int n = 0;
                foreach (var q in locks) if (q == e) n++;
                b.Sprite(e.Center, (0.9f + 0.22f * n) * Mathf.Max(1f, e.height / 2.4f), EnergyBatch.Rune, 0.05f, 0.3f, 1.1f, Tint[2].a, Tint[2].b);
            }
            foreach (var q in stunned)
            {
                if (q.e == null) continue;
                Vector3 c = q.e.Center;
                float r = q.e.radius, h = q.e.height, st = Mathf.Floor(time * 16f) + q.seed;
                for (int i = 0; i < 5; i++)
                {
                    float a = i * 1.3f + st;
                    b.Ribbon(EnergyFx.BoltPath(c + new Vector3(Mathf.Cos(a) * r, (EnergyFx.Rnd(st + i) - 0.5f) * h * 0.6f, Mathf.Sin(a) * r), c + new Vector3(Mathf.Cos(a + 1f) * r * 1.3f, (EnergyFx.Rnd(st + i * 3f) - 0.5f) * h * 0.8f, Mathf.Sin(a + 1f) * r * 1.3f), st + i, 0.3f, 3), u => 0.05f, EnergyBatch.Bolt, 0.1f, i * 0.2f, 0.9f, Tint[2].a, Tint[2].b);
                }
            }
            foreach (var q in wells)
            {
                EnergyFx.Well(b, q.p, time, Mathf.SmoothStep(0f, 1f, q.t / 0.4f), WellR, q.seed, Tint[2]);
            }
            if (charge > 0.03f && slot != 2)
            {
                Vector3 p = Muzzle(0);
                float k = Mathf.Min(1f, charge), st = Mathf.Floor(time * 24f);
                Near(b, p, 0.10f + 0.32f * k, EnergyBatch.Glow, 0.9f + 0.6f * k, Pal);
                if (charge > 1f) Near(b, p, 0.5f + 0.2f * Random.value, EnergyBatch.Flash, 1.2f, EnergyPal.Blood);
                for (int i = 0; i < 4; i++)
                    if (EnergyFx.Rnd(st + i) < 0.4f + 0.5f * k) Near(b, p + new Vector3(EnergyFx.Rnd(st + i * 3f) - 0.5f, EnergyFx.Rnd(st + i * 5f) - 0.5f, EnergyFx.Rnd(st + i * 7f) - 0.5f) * 0.12f, 0.10f, EnergyBatch.Flash, 0.9f * k, Pal);
            }
        }

        // ================================================================ прицел и отметки попаданий: тот же рисунок, что cross() в js/game/hud.js
        float spread, kickK;

        /// <summary>Рисует поверх кадра; зовёт RetroCamera по порядку.</summary>
        public void Paint()
        {
            if (Event.current.type != EventType.Repaint || Battle.Paused || Wheel || Site.AtBase || (Hero != null && Hero.Dead)) return;
            float dt = Mathf.Min(0.1f, Time.unscaledDeltaTime);
            kickK = Mathf.Max(0f, kickK - dt * 6f);
            spread += (kickK * 7f + (slot == 2 ? spinV * 5f : 0f) - spread) * Mathf.Min(1f, dt * 18f);
            if (!Ink.Begin()) return;
            Ink.Shade = true; Cross();
            Ink.Shade = false; Cross();
            Hurt();
            Ink.End();
            if (locks.Count == 0) return;
            float k = Ink.K, cx = Screen.width * 0.5f, cy = Screen.height * 0.5f;
            if (count == null) count = new GUIStyle(GUI.skin.label) { alignment = TextAnchor.MiddleCenter, fontStyle = FontStyle.Bold, wordWrap = false, clipping = TextClipping.Overflow };
            count.fontSize = Mathf.RoundToInt(13f * k);
            Color old = GUI.color;
            GUI.color = Ink.Gui(CrossCol[TintOf(Kind)]); GUI.Label(new Rect(cx - 30f * k, cy + 34f * k, 60f * k, 16f * k), "×" + locks.Count, count);
            GUI.color = old;
        }
        GUIStyle count;

        static readonly Color[] CrossCol = { new Color(0.498f, 0.890f, 1f, 1f), new Color(1f, 0.714f, 0.282f, 1f), new Color(0.933f, 0.482f, 1f, 1f), new Color(0.427f, 1f, 0.643f, 1f) };
        static readonly Color CrossW = new Color(1f, 0.98f, 0.957f, 0.92f), CrossRed = new Color(1f, 0.29f, 0.165f, 1f);
        const float PI = Mathf.PI;

        void Cross()
        {
            float k = Ink.K, x = Screen.width * 0.5f, y = Screen.height * 0.5f, e = spread, q = Gauge;
            int v = kinds[slot];
            Color col = CrossCol[TintOf(Kind)];
            switch (slot)
            {
                case 0:                                                    // пистолет — крестик
                    Ink.Line(x + (6f + e) * k, y, x + (12f + e) * k, y, 2f * k, CrossW); Ink.Line(x - (12f + e) * k, y, x - (6f + e) * k, y, 2f * k, CrossW);
                    Ink.Line(x, y + (6f + e) * k, x, y + (12f + e) * k, 2f * k, CrossW); Ink.Line(x, y - (12f + e) * k, x, y - (6f + e) * k, 2f * k, CrossW);
                    break;
                case 1:                                                    // дробовик — круг разброса
                    for (int i = 0; i < 4; i++) Ink.Arc(x, y, (26f + e * 1.4f) * k, i * PI / 2f + 0.42f, i * PI / 2f + 1.15f, 2.4f * k, CrossW);
                    if (q < 0.98f && charge <= 0f) Ink.Arc(x, y, 18f * k, -PI / 2f, -PI / 2f + 6.283f * q, 2f * k, new Color(1f, 1f, 1f, 0.5f));
                    break;
                case 2:                                                    // миниганы — скобки расходятся, слева жар
                    for (int i = -1; i <= 1; i += 2)
                    {
                        float r = (11f + e) * i * k, a = (7f + e) * i * k;
                        Ink.Line(x + r, y - 5f * k, x + r, y + 5f * k, 2.4f * k, CrossW); Ink.Line(x + r, y - 5f * k, x + a, y - 8f * k, 2f * k, CrossW); Ink.Line(x + r, y + 5f * k, x + a, y + 8f * k, 2f * k, CrossW);
                    }
                    if (!Ink.Shade) Ink.Arc(x, y, 24f * k, PI * 0.75f, PI * 1.25f, 3f * k, new Color(1f, 1f, 1f, 0.18f));
                    Ink.Arc(x, y, 24f * k, PI * 1.25f - PI * 0.5f * Mathf.Clamp01(q), PI * 1.25f, 3f * k, GaugeAlarm ? CrossRed : new Color(1f, 0.69f, 0.416f, 1f));
                    if (v == 1 && brace > 0f) Ink.Arc(x, y, 34f * k, -PI / 2f, -PI / 2f + 6.283f * brace / BraceT, 3f * k, col);
                    break;
                case 3:                                                    // дисковая — зубцы крутятся
                {
                    float r = (15f + e) * k, t = Time.time * (1.2f + e * 0.6f);
                    for (int i = 0; i < 10; i++)
                    {
                        float a = i / 10f * 6.283f + t;
                        Ink.Line(x + Mathf.Cos(a) * r, y + Mathf.Sin(a) * r, x + Mathf.Cos(a + 0.22f) * (r + 5f * k), y + Mathf.Sin(a + 0.22f) * (r + 5f * k), 2f * k, CrossW);
                    }
                    Ink.Arc(x, y, r - k, 0f, 6.283f, 1.2f * k, new Color(1f, 0.98f, 0.957f, 0.55f));
                    break;
                }
                case 5:                                                    // винтовка: тонкий крест, под ним патроны, в замедлении кольцо — сколько времени осталось
                {
                    float r = (7f + e * 1.6f) * k, far = (quiet ? 34f : 25f) * k;
                    for (int i = -1; i <= 1; i += 2) { Ink.Line(x + i * r, y, x + i * far, y, 1.4f * k, CrossW); Ink.Line(x + i * (far - 7f * k), y, x + i * far, y, 3.2f * k, CrossW); }
                    Ink.Line(x, y + r, x, y + far, 1.4f * k, CrossW); Ink.Line(x, y + far - 7f * k, x, y + far, 3.2f * k, CrossW); Ink.Line(x, y - r, x, y - r - 5f * k, 1.4f * k, CrossW);
                    int have = quiet ? quietN : q >= 1f ? 1 : 0, all = quiet ? QuietN : 1;
                    for (int i = 0; i < all; i++)
                    {
                        float bx = x + (i - (all - 1) * 0.5f) * 10f * k, w = 2.6f * k;
                        Color cc = i < have ? col : new Color(1f, 1f, 1f, 0.22f);
                        Vector2 p0 = new Vector2(bx - w, y + 53f * k), p1 = new Vector2(bx + w, y + 53f * k), p2 = new Vector2(bx + w, y + 45f * k), p3 = new Vector2(bx - w, y + 45f * k);
                        Ink.Tri(p0, p1, p2, cc); Ink.Tri(p0, p2, p3, cc); Ink.Tri(p3, p2, new Vector2(bx, y + 40.5f * k), cc);
                    }
                    if (quiet) Ink.Arc(x, y, 44f * k, -PI / 2f, -PI / 2f + 6.283f * Mathf.Clamp01(1f - quietT / QuietT), 2.6f * k, col);
                    else if (q < 1f) Ink.Arc(x, y, 18f * k, -PI / 2f, -PI / 2f + 6.283f * Mathf.Clamp01(q), 2.2f * k, new Color(1f, 1f, 1f, 0.5f));
                    break;
                }
                default:                                                   // плазменная — дуги и реактор
                    for (int i = 0; i < 2; i++) Ink.Arc(x, y, (30f + e) * k, i * PI - 0.55f, i * PI + 0.55f, 2.4f * k, CrossW);
                    Ink.Line(x, y - 16f * k, x, y - 9f * k, 2f * k, CrossW); Ink.Line(x, y + 9f * k, x, y + 16f * k, 2f * k, CrossW);
                    Ink.Arc(x, y, 21f * k, -PI / 2f, -PI / 2f + 6.283f * Mathf.Clamp01(q), 3f * k, q >= 1f ? col : new Color(1f, 1f, 1f, 0.4f));
                    if (charge > 0.02f) Ink.Arc(x, y, 37f * k, -PI / 2f, -PI / 2f + 6.283f * Mathf.Min(1f, charge), 3f * k, col);
                    break;
            }
            if (slot != 2 && slot != 4 && charge > 0.02f) Ink.Arc(x, y, 21f * k, -PI / 2f, -PI / 2f + 6.283f * Mathf.Min(1f, charge), 3.4f * k, charge > 1f ? CrossRed : col);
            Ink.Arc(x, y, 0.9f * k, 0f, 6.283f, 1.8f * k, Color.white);
            if (markT > 0f)                                                // попал: четыре чёрточки, жёлтые — в слабое место, красные — убил
            {
                float f = markT / MarkTime, r = (9f + (1f - f) * 5f + markK * 2f) * 0.7f * k, R = r + 4.9f * k;
                Color c = markK == 2 ? new Color(1f, 0.25f, 0.157f, f) : markK == 1 ? new Color(1f, 0.84f, 0.353f, f) : new Color(1f, 1f, 1f, f);
                for (int i = -1; i <= 1; i += 2) for (int j = -1; j <= 1; j += 2) Ink.Line(x + i * r, y + j * r, x + i * R, y + j * R, (markK == 2 ? 3f : 2.2f) * k, c);
            }
            if (markKillT > 0f) { float f = 1f - markKillT / 0.35f; Ink.Arc(x, y, (16f + 21f * f) * k, 0f, 6.283f, 2f * k, new Color(1f, 0.25f, 0.157f, 0.8f * (1f - f))); }
        }

        /// <summary>Откуда ударили: красная дуга вокруг прицела с той стороны.</summary>
        void Hurt()
        {
            float f = Hero != null ? Hero.HurtT : 0f;
            if (f <= 0f || cam == null) return;
            Vector3 d = Hero.HurtFrom - Hero.Feet, r = cam.right, w = cam.forward;
            w.y = 0f; d.y = 0f;
            if (d.sqrMagnitude < 0.01f || w.sqrMagnitude < 1e-4f) return;
            float a = Mathf.Atan2(Vector3.Dot(d, r), Vector3.Dot(d, w.normalized)) - PI / 2f, k = Ink.K, x = Screen.width * 0.5f, y = Screen.height * 0.5f;
            for (int i = -10; i < 10; i++)
            {
                float k0 = Mathf.Pow(1f - Mathf.Abs(i) / 10f, 0.8f), k1 = Mathf.Pow(1f - Mathf.Abs(i + 1) / 10f, 0.8f);
                Ink.Glow(x, y, 149f * k, a + i * 0.055f, a + (i + 1) * 0.055f, 58f * k, new Color(1f, 0.17f, 0.094f, 0.75f * f * k0), new Color(1f, 0.17f, 0.094f, 0.75f * f * k1));
            }
        }
    }
}
