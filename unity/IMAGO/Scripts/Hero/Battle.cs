using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Ход боя вокруг героя: очки и ранги за стиль, замедление (прицел Копья, добивание крупных, смерть), музыка, сложность. Пауза и все меню — GameMenu.
    /// Правила — те же, что в приложении (js/game/game.js).
    /// </summary>
    [DefaultExecutionOrder(-50)]
    public class Battle : MonoBehaviour
    {
        public static Battle I;
        public static bool Paused { get; private set; }

        static readonly string[] Letters = { "D", "C", "B", "A", "S", "SS", "SSS" };
        static readonly string[] Names = { "ДРЕМОТА", "СКОЛ", "ТРЕЩИНА", "РАСКОЛ", "ОСКВЕРНЕНИЕ", "БОЙНЯ", "ИКОНОБОРЕЦ" };
        static readonly float[] Steps = { 0f, 260f, 620f, 1100f, 1800f, 2800f, 4200f };
        static readonly Color[] Colors = { new Color(0.62f, 0.62f, 0.66f), new Color(0.45f, 0.72f, 1f), new Color(0.45f, 0.95f, 0.5f), new Color(1f, 0.86f, 0.3f), new Color(1f, 0.55f, 0.2f), new Color(1f, 0.3f, 0.18f), new Color(1f, 0.16f, 0.12f) };
        public static readonly string[] DiffNames = { "ЛЕГКО", "НОРМА", "ЖЕСТЬ" };
        static readonly float[] DiffDamage = { 0.5f, 0.8f, 1f }, DiffCrowd = { 0.7f, 0.9f, 1f };

        class Line { public string s; public float t; }
        readonly List<Line> feed = new List<Line>();
        HeroGuns guns; HeroMotor motor; WaveDirector waves;
        float style, score, time, comboT, stop, scale = 1f, shown;
        int combo, kills, rank;
        bool phase2;
        GUIStyle big, right;

        /// <summary>Сложность 0..2: урон по герою и толпа.</summary>
        public static int Difficulty
        {
            get { return Mathf.Clamp(PlayerPrefs.GetInt("imago_diff", 1), 0, 2); }
            set { PlayerPrefs.SetInt("imago_diff", value); HeroHealth.DamageScale = DiffDamage[value]; }
        }
        public static float CrowdScale { get { return DiffCrowd[Difficulty]; } }

        void Awake()
        {
            I = this; Paused = false; Time.timeScale = 1f;
            HeroHealth.DamageScale = DiffDamage[Difficulty];
            HeroHealth.OnHurt += Hurt;
        }
        void Start() { guns = GetComponent<HeroGuns>(); motor = GetComponent<HeroMotor>(); }
        void OnDestroy() { HeroHealth.OnHurt -= Hurt; if (I == this) I = null; Time.timeScale = 1f; Time.fixedDeltaTime = 0.02f; Paused = false; }

        void Hurt(float n) { style *= 0.72f; }

        // ---------------------------------------------------------------- за что хвалят

        void Add(float n, string s)
        {
            style = Mathf.Min(6000f, style + n); score += n;
            if (s == null) return;
            feed.Insert(0, new Line { s = s });
            if (feed.Count > 5) feed.RemoveAt(5);
        }

        /// <summary>Сбит кулак мага или сгусток Пастыря.</summary>
        public static void ShotDown() { if (I != null) I.Add(90f, "СБИТ СНАРЯД"); }
        /// <summary>Отстрелил руку, ногу или крыло.</summary>
        public static void Limb(Enemy e) { if (I == null) return; I.Add(60f, null); if (!(e is PawnAI)) I.stop = Mathf.Max(I.stop, 0.045f); }
        public static void BossPhase2() { if (I != null) I.phase2 = true; }
        public static void Restart() { if (I == null) return; I.style = I.score = I.time = I.shown = I.stop = 0f; I.rank = 0; I.combo = I.kills = 0; I.phase2 = false; I.feed.Clear(); HeroVisor.Clear(); HeroGlass.Clear(); }

        public static void Kill(Enemy e)
        {
            Battle b = I;
            if (b == null) return;
            b.kills++; b.combo++; b.comboT = 2.2f;
            bool giant = e is AgnecAI && e.height > 4f, air = b.motor != null && !b.motor.Grounded, fast = b.motor != null && b.motor.Speed > 14f;
            float n = e is PawnAI ? 30f : e is AgnecAI ? (giant ? 360f : 180f) : e is MageAI ? 220f : e is ArcherAI ? 150f : 1500f;
            string s = e is PawnAI ? null : e is AgnecAI ? (giant ? "ИСПОЛИН" : "АГНЕЦ") : e is MageAI ? "МАГ" : e is ArcherAI ? "ЛУЧНИК" : "ПАСТЫРЬ ПОВЕРЖЕН";
            b.Add(n * (air ? 1.4f : 1f) * (fast ? 1.25f : 1f), s != null && air ? Lang.T(s) + " " + Lang.T("С ЛЁТУ") : s);
            string c = b.combo == 2 ? "ДВОЙНОЕ" : b.combo == 3 ? "ТРОЙНОЕ" : b.combo == 4 ? "ЧЕТЫРЕ" : b.combo == 6 ? "РЕЗНЯ" : b.combo == 10 ? "МЯСОРУБКА" : b.combo == 16 ? "ПОТОП" : null;
            if (c != null) b.Add(40f * b.combo, c);
            if (!(e is PawnAI)) b.stop = Mathf.Max(b.stop, e.boss ? 0.35f : 0.06f);           // крупного добил — миг тишины
        }

        // ---------------------------------------------------------------- такт

        void Update()
        {
            float real = Mathf.Min(0.1f, Time.unscaledDeltaTime);
            if (Paused) return;
            var hh = HeroHealth.Instance;
            bool dead = hh != null && hh.Dead, slow = guns != null && guns.Slow;
            float ts = HeroGuns.Wheel ? 0.1f : slow ? guns.SlowTo : 1f;
            if (stop > 0f) { stop -= real; ts = Mathf.Min(ts, 0.12f); }
            if (dead) ts = Mathf.Min(ts, 0.35f);
            scale += (ts - scale) * Mathf.Min(1f, real * (ts < scale ? 30f : 9f));
            if (Mathf.Abs(scale - ts) < 0.002f) scale = ts;
            Time.timeScale = scale; Time.fixedDeltaTime = 0.02f * Mathf.Max(0.05f, scale);

            float dt = Time.deltaTime;
            if (!dead && (waves == null || !waves.Finished)) time += real;
            if (comboT > 0f) { comboT -= dt; if (comboT <= 0f) combo = 0; }
            style = Mathf.Max(0f, style - dt * (22f + style * 0.055f));
            for (int i = feed.Count - 1; i >= 0; i--) { feed[i].t += real; if (feed[i].t > 4f) feed.RemoveAt(i); }
            int r = 0;
            for (int i = 0; i < Steps.Length; i++) if (style >= Steps[i]) r = i;
            if (r > rank && r > 1) Snd.Play("rankup", 1f, 0.85f + r * 0.07f);
            rank = r;
            shown = Mathf.Lerp(shown, score, Mathf.Min(1f, real * 8f));

            // музыка: до боя тихо, первые две группы — один трек, дальше — другой, между ними не смолкает, у Пастыря свои — на каждую фазу
            if (waves == null && !Site.AtBase) waves = FindAnyObjectByType<WaveDirector>();
            int heat = waves != null ? waves.Heat : Enemy.All.Count > 0 ? 1 : 0;
            Snd.Music(heat == 0 ? "calm" : heat == 2 ? (phase2 ? "boss2" : "boss") : waves != null && waves.Wave >= 2 ? "fight2" : "fight1");
            Snd.Muffle(dead ? 320f : slow || HeroGuns.Wheel ? 700f : 20000f);
        }

        /// <summary>Остановить бой (открыто меню) или пустить дальше. ts — ход времени, пока стоит.</summary>
        public static void Hold(bool on, float ts)
        {
            Paused = on;
            Time.timeScale = on ? ts : 1f; Time.fixedDeltaTime = 0.02f;
            if (I != null) I.scale = 1f;
        }

        public static int Score { get { return I != null ? Mathf.RoundToInt(I.score) : 0; } }
        public static int Kills { get { return I != null ? I.kills : 0; } }
        /// <summary>Сколько секунд идёт бой.</summary>
        public static float Clock { get { return I != null ? I.time : 0f; } }

        // ---------------------------------------------------------------- табло стиля

        /// <summary>Рисует поверх кадра; зовёт RetroCamera по порядку.</summary>
        public void Paint()
        {
            float w = Screen.width, h = Screen.height, k = h / 720f;
            if (big == null)
            {
                big = new GUIStyle(GUI.skin.label) { font = Ink.Letters, fontStyle = FontStyle.Normal, alignment = TextAnchor.MiddleRight, wordWrap = false, clipping = TextClipping.Overflow };
                right = new GUIStyle(big);
            }
            if (Event.current.type == EventType.Repaint && !Paused && !HeroGuns.Wheel && (style > 1f || feed.Count > 0))
            {
                Color old = GUI.color;
                float x = w - 113f * k, y = 40f * k;                 // левее косынки в углу кабины
                big.fontSize = Mathf.RoundToInt((34f + rank * 2f) * k); right.fontSize = Mathf.RoundToInt(15f * k);
                Text(new Rect(x - 300f * k, y, 300f * k, 54f * k), Letters[rank], big, Colors[rank], k);
                Text(new Rect(x - 300f * k, y + 52f * k, 300f * k, 20f * k), Lang.T(Names[rank]), right, Colors[rank], k);
                float next = rank < Steps.Length - 1 ? Steps[rank + 1] : 6000f, f = Mathf.Clamp01((style - Steps[rank]) / (next - Steps[rank]));
                GUI.color = Ink.Gui(new Color(0f, 0f, 0f, 0.5f)); GUI.DrawTexture(new Rect(x - 130f * k, y + 74f * k, 130f * k, 4f * k), Texture2D.whiteTexture);
                GUI.color = Ink.Gui(Colors[rank]); GUI.DrawTexture(new Rect(x - 130f * k * f, y + 74f * k, 130f * k * f, 4f * k), Texture2D.whiteTexture);
                for (int i = 0; i < Mathf.Min(3, feed.Count); i++) Text(new Rect(x - 300f * k, y + (84f + i * 19f) * k, 300f * k, 19f * k), "+ " + Lang.T(feed[i].s), right, new Color(0.95f, 0.9f, 0.85f, Mathf.Clamp01((4f - feed[i].t) * 1.5f)), k);
                GUI.color = old;
            }
        }

        static void Text(Rect r, string s, GUIStyle g, Color c, float k)
        {
            GUI.color = Ink.Gui(new Color(0f, 0f, 0f, c.a * 0.8f)); GUI.Label(new Rect(r.x + 2f * k, r.y + 2f * k, r.width, r.height), s, g);
            GUI.color = Ink.Gui(c); GUI.Label(r, s, g);
        }
    }
}
