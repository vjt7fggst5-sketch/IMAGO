using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Кабина боевой машины вокруг экрана — та же, что в приложении (js/game/cockpit.js, hud.js, app.css). Рама — настоящая модель, свет на ней
    /// посчитан лучами заранее и складывается здесь со светом вокруг героя: закат, неон, вспышки боя. Поверх — приборы на её табло:
    /// слева здоровье, рывки и прыжки, справа оружие, способность и цепи, сверху — сколько врагов. Лампы: слева здоровье, справа цепи.
    /// Здесь же колесо оружия (держать Tab). Всё считается от единицы рамы u = 1/108 высоты экрана. Картинки и CockpitData.cs — cockpit/pack.py.
    /// </summary>
    public class HeroHud : MonoBehaviour
    {
        public static bool Active;
        /// <summary>Нижний край козырька посередине экрана, в точках: ниже него — полоса Пастыря и метки.</summary>
        public static float Brow { get { return (52.4f - CockpitData.Node[1]) * Mathf.Min(Screen.height / 108f, Screen.width / 172f); } }
        public HeroMotor motor;
        public HeroChain chain;
        public HeroGuns weapons;
        Texture2D icons, wheelOff, wheelOn;
        Material frame, dials;
        GUIStyle st, wrap;
        WaveDirector waves;
        float sx, sy, lag = 100f, yaw0, pitch0, u, ox, oy, boot = 9f;
        bool eyeSet;
        // свет вокруг героя: спереди, слева, справа; видно ли солнце и небо; тревога
        Vector3 front, left, right;
        float sun = 1f, sky = 1f, sunGo = 1f, skyGo = 1f, lookT, alarm, hurt, hpWas = 100f;

        static readonly Color Soft = new Color(0.94f, 0.64f, 0.49f), Gold = new Color(1f, 0.70f, 0.37f);
        // цвета приборов — в линейном счёте, как в dials.js
        static readonly Vector3 CreamL = new Vector3(1f, 0.955f, 0.90f), SoftL = new Vector3(1f, 0.62f, 0.42f), GoldL = new Vector3(1f, 0.36f, 0.055f), RedL = new Vector3(1f, 0.30f, 0.17f), DimL = new Vector3(0.62f, 0.42f, 0.33f), InkL = new Vector3(0.09f, 0.035f, 0.015f);
        static readonly Vector3[] Plasma = { new Vector3(0.12f, 0.58f, 1f), new Vector3(1f, 0.40f, 0.06f), new Vector3(0.66f, 0.16f, 1f), new Vector3(1f, 0.25f, 0.05f) };
        static readonly int SkyId = Shader.PropertyToID("_Sky"), FrontId = Shader.PropertyToID("_Front"), LeftId = Shader.PropertyToID("_LeftL"), RightId = Shader.PropertyToID("_RightL"), ScrId = Shader.PropertyToID("_Scr"), LedId = Shader.PropertyToID("_Led"),
                            LampA = Shader.PropertyToID("_LampA"), LampB = Shader.PropertyToID("_LampB"), LampC = Shader.PropertyToID("_LampC"), LampD = Shader.PropertyToID("_LampD");

        void OnEnable() { Active = true; }
        void OnDisable() { Active = false; }

        void Start()
        {
            icons = Load("Arsenal/gun_icons", false); wheelOff = Load("Hero/wheel_off", false); wheelOn = Load("Hero/wheel_on", false);
            Shader sh = Shader.Find("IMAGO/Cockpit");
            if (sh == null) { Debug.LogError("IMAGO: не найден шейдер IMAGO/Cockpit"); return; }
            frame = new Material(sh) { name = "IMAGO_Cockpit" };
            frame.SetTexture("_MainTex", Load("Hero/cockpit_1", true)); frame.SetTexture("_Tex2", Load("Hero/cockpit_2", true));
            Shader ds = Shader.Find("IMAGO/Dials");
            if (ds == null) Debug.LogError("IMAGO: не найден шейдер IMAGO/Dials");
            else
            {
                dials = new Material(ds) { name = "IMAGO_Dials" };
                Texture2D f = Load("Hero/dials_font", true);
                if (f != null) f.filterMode = FilterMode.Bilinear;
                dials.SetTexture("_Fnt", f);
            }
            frame.SetTexture("_Tex3", Load("Hero/cockpit_3", true)); frame.SetTexture("_Tex4", Load("Hero/cockpit_4", true));
        }

        void OnDestroy() { if (frame != null) Destroy(frame); if (dials != null) Destroy(dials); }

        static Texture2D Load(string path, bool raw)
        {
            var ta = Resources.Load<TextAsset>(path);
            if (ta == null) { Debug.LogError("IMAGO: не найдена картинка Resources/" + path + ".bytes"); return null; }
            var t = new Texture2D(2, 2, raw ? TextureFormat.RGB24 : TextureFormat.RGBA32, raw, raw);
            t.LoadImage(ta.bytes, false);
            t.filterMode = raw ? FilterMode.Trilinear : FilterMode.Bilinear; t.wrapMode = TextureWrapMode.Clamp;
            return t;
        }

        // ---------------------------------------------------------------- свет на раме и её качание

        void Lit(ref Vector3 f, ref Vector3 l, ref Vector3 r, Vector3 col, float k, Vector3 dir, Transform c)
        {
            float a = Mathf.Max(0f, Vector3.Dot(dir, c.forward)), b = Vector3.Dot(dir, c.right);
            f += col * (k * a * a); l += col * (k * Mathf.Max(0f, -b)); r += col * (k * Mathf.Max(0f, b));
        }

        static Vector4 Cap(Vector3 v)
        {
            float m = Mathf.Max(v.x, Mathf.Max(v.y, v.z));
            if (m > 2.2f) v *= (2.2f + (m - 2.2f) * 0.25f) / m;
            return new Vector4(v.x, v.y, v.z, 1f);
        }

        void LateUpdate()
        {
            Camera cam = Camera.main;
            var hh = HeroHealth.Instance;
            float dt = Mathf.Max(1e-3f, Time.unscaledDeltaTime);
            if (hh != null) lag += (hh.hp - lag) * Mathf.Min(1f, dt * (hh.hp > lag ? 12f : 3f));
            if (cam == null || hh == null) return;
            if (hh.Dead) fresh = true;
            else if (fresh && !Battle.Paused) { fresh = false; boot = 0f; }      // приборы включаются в начале боя и после гибели
            boot += dt;
            Transform c = cam.transform;
            Vector3 e = c.eulerAngles;
            float dy = eyeSet ? Mathf.DeltaAngle(yaw0, e.y) : 0f, dp = eyeSet ? Mathf.DeltaAngle(pitch0, e.x) : 0f, k = Mathf.Min(1f, dt * 9f);
            yaw0 = e.y; pitch0 = e.x; eyeSet = true;
            sx += (Mathf.Clamp(-dy / dt * 0.038f, -9f, 9f) - sx) * k;
            sy += (Mathf.Clamp(-dp / dt * 0.038f, -6f, 6f) - sy) * k;

            lookT -= dt;
            Vector3 toSun = Palette.ToSun.normalized;
            if (lookT <= 0f)
            {
                lookT = 0.2f;
                sunGo = Physics.Raycast(c.position, toSun, 160f, Layers.WorldMask, QueryTriggerInteraction.Ignore) ? 0f : 1f;
                RaycastHit up;
                skyGo = Physics.Raycast(c.position, Vector3.up, out up, 40f, Layers.WorldMask, QueryTriggerInteraction.Ignore) ? 0.30f + 0.4f * Mathf.Clamp01(up.distance / 25f) : 1f;
            }
            float q = Mathf.Min(1f, dt * 6f), g = Mathf.Min(1f, dt * 10f);
            sun += (sunGo - sun) * q; sky += (skyGo - sky) * q;
            Vector3 f = Vector3.zero, l = Vector3.zero, r = Vector3.zero;
            Lit(ref f, ref l, ref r, new Vector3(1f, 0.56f, 0.27f), 0.55f + 2.3f * sun, new Vector3(toSun.x, 0f, toSun.z).normalized, c);      // закат и его зарево
            for (int i = 0; i < CockpitData.Neon.GetLength(0); i++)
            {
                Vector3 d = new Vector3(CockpitData.Neon[i, 0], CockpitData.Neon[i, 1], CockpitData.Neon[i, 2]) - c.position;
                float d2 = d.sqrMagnitude;
                if (d2 < 420f) Lit(ref f, ref l, ref r, new Vector3(CockpitData.Neon[i, 4], CockpitData.Neon[i, 5], CockpitData.Neon[i, 6]), 14.4f / (6f + d2) * (1f - d2 / 420f), d.normalized, c);
            }
            front += (f - front) * g; left += (l - left) * g; right += (r - right) * g;

            Feel(hh, dt, dy);
            if (hh.hp < hpWas - 0.5f) hurt = 1f;
            hpWas = hh.hp; hurt = Mathf.Max(0f, hurt - dt * 2.4f);
            alarm += ((hh.hp < 35f && !hh.Dead ? 1f : 0f) - alarm) * Mathf.Min(1f, dt * 8f);
        }
        bool fresh = true;

        /// <summary>Включение приборов в начале боя: 0 — темно, 1 — работают; по дороге моргают.</summary>
        float Power(float from)
        {
            float t = boot - from;
            if (t < 0f) return 0f;
            if (t > 0.42f) return 1f;
            return Mathf.Sin(t * 95f) > -0.2f ? 0.35f + t * 1.4f : 0.06f;
        }

        // ---------------------------------------------------------------- рама

        void Part(float[] p, bool mirror, float x0, float y0, float x1, float y1)
        {
            float a = (p[4] + 0.25f) / CockpitData.AtlasW, b = (p[4] + p[6] - 0.25f) / CockpitData.AtlasW, t = 1f - p[5] / CockpitData.AtlasH, d = 1f - (p[5] + p[7]) / CockpitData.AtlasH;
            if (mirror) { float w = Screen.width; float keep = x0; x0 = w - x1; x1 = w - keep; keep = a; a = b; b = keep; }
            GL.Color(new Color(mirror ? 1f : 0f, 0f, 0f, 1f));
            GL.TexCoord2(a, t); GL.Vertex3(x0 + ox, y0 + oy, 0f);
            GL.TexCoord2(b, t); GL.Vertex3(x1 + ox, y0 + oy, 0f);
            GL.TexCoord2(b, d); GL.Vertex3(x1 + ox, y1 + oy, 0f);
            GL.TexCoord2(a, d); GL.Vertex3(x0 + ox, y1 + oy, 0f);
        }

        void Frame(HeroHealth hh)
        {
            if (frame == null) return;
            float w = Screen.width, h = Screen.height, T = Time.unscaledTime, pulse = 0.55f + 0.45f * Mathf.Sin(T * 9f), red = Mathf.Max(alarm, hurt);
            float fl = hh.Dead ? 0.25f + (Mathf.Sin(T * 37f) > 0.7f ? 0.2f : 0f) : hurt > 0.3f && Mathf.Sin(T * 71f) > 0.55f ? 0.35f : 1f, on = Power(0.1f) * fl, led = Mathf.Lerp(0.62f, 0.35f + pulse, alarm) * on, s = 0.34f + 0.46f * sky;
            frame.SetVector(SkyId, new Vector4(0.80f * s, 0.86f * s, 1.05f * s, 1f));
            frame.SetVector(FrontId, Cap(front + Live.Front)); frame.SetVector(LeftId, Cap(left + Live.Left)); frame.SetVector(RightId, Cap(right + Live.Right));
            frame.SetVector(LedId, new Vector4(Mathf.Lerp(1f, 1.25f, red) * led, Mathf.Lerp(0.46f, 0.10f, red) * led, Mathf.Lerp(0.20f, 0.05f, red) * led, 1f));
            frame.SetVector(ScrId, new Vector4(0.16f * on, Mathf.Lerp(0.058f, 0.022f, red) * on, Mathf.Lerp(0.030f, 0.012f, red) * on, 1f));
            bool low = hh.hp < 35f && !hh.Dead;
            float q1 = low ? 0.3f + 0.9f * pulse : 0.8f, q2 = low ? 0.3f + 0.9f * (1f - pulse) : 0.8f;
            Vector4 hc = low ? new Vector4(1.3f, 0.12f, 0.05f, 1f) : new Vector4(0.22f, 0.95f, 0.30f, 1f);
            frame.SetVector(LampA, hc * (q1 * Power(0.25f) * fl)); frame.SetVector(LampB, hc * (q2 * Power(0.35f) * fl));
            for (int i = 0; i < 2; i++) frame.SetVector(i == 0 ? LampC : LampD, new Vector4(1.15f, 0.52f, 0.12f, 1f) * ((chain == null || chain.Charge(i) >= 1f ? 0.95f : 0.07f) * Power(0.45f + 0.1f * i) * fl));

            float c = w * 0.5f, e = -3f * u, top = -3f * u, bot = h + 3f * u;
            float nx = c + CockpitData.Node[0] * u, xc = X(CockpitData.Corn[2]), xs = X(CockpitData.Cons[2]);
            bool srgb = GL.sRGBWrite;
            GL.sRGBWrite = false;                                  // цвета рамы уже «как на экране»
            GL.PushMatrix();
            GL.LoadPixelMatrix(0f, w, h, 0f);
            frame.SetPass(0);
            GL.Begin(GL.QUADS);
            for (int m = 0; m < 2; m++)
            {
                bool b = m == 1;
                Part(CockpitData.Side, b, e, Yt(CockpitData.Side[3]), X(CockpitData.Side[2]), Yb(CockpitData.Side[1]));
                Part(CockpitData.Brow, b, xc, top, nx, Yt(CockpitData.Brow[1]));
                Part(CockpitData.Sill, b, xs, Yb(CockpitData.Sill[3]), c, bot);
                Part(CockpitData.Corn, b, e, top, xc, Yt(CockpitData.Corn[1]));
                Part(CockpitData.Node, b, nx, top, c, Yt(CockpitData.Node[1]));
                Part(CockpitData.Cons, b, e, Yb(CockpitData.Cons[3]), xs, bot);
            }
            GL.End();
            GL.PopMatrix();
            GL.sRGBWrite = srgb;
        }

        float X(float x) { return (x + CockpitData.W) * u; }
        float Yt(float y) { return (54f - y) * u; }
        float Yb(float y) { return Screen.height - (y + 54f) * u; }

        // ---------------------------------------------------------------- состояние приборов: кровь — пружинка, вспышки «готово», пульс (как в hud.js)

        float shown = 100f, red, tilt, tiltV, wave, beat, refl, vyWas, gauge = 1f, hot, shot, abil = 1f, abilF, clock;
        readonly float[] cells = { 1f, 1f, 1f }, cellF = new float[3], jets = { 1f, 1f, 1f }, jetF = new float[3];
        readonly bool[] jetOn = { true, true, true };
        int kindWas = -1;

        void Feel(HeroHealth hh, float dt, float dyaw)
        {
            float s = Mathf.Min(dt, 0.04f), d = hh.hp - hpWas;
            clock += dt;
            if (d < -0.5f) { red = 1f; wave = Mathf.Min(1.6f, wave + 0.5f - d * 0.03f); tiltV -= d * 0.12f; }
            else if (d > 0.5f) wave = Mathf.Min(1.6f, wave + 0.35f);
            shown += (hh.hp - shown) * Mathf.Min(1f, dt * 18f);
            if (Mathf.Abs(shown - hh.hp) < 0.6f) shown = hh.hp;
            red = Mathf.Max(0f, red - dt * 2.6f);
            beat = (beat + dt * (hh.hp < 35f && !hh.Dead ? 2.3f : 1.15f)) % 1f;
            tiltV += (Mathf.Clamp(dyaw * Mathf.Deg2Rad / dt, -9f, 9f) * 7f - 70f * tilt - 5.5f * tiltV) * s;
            tilt = Mathf.Clamp(tilt + tiltV * s, -1.5f, 1.5f);
            float a = yaw0 * Mathf.Deg2Rad;
            refl = Mathf.Sin(a) * 5f + Mathf.Sin(a * 2.3f + 1f) * 2f;
            if (motor != null)
            {
                float vy = motor.Velocity.y, fade = Mathf.Exp(-dt * 5.5f);
                if (Mathf.Abs(vy - vyWas) > 5f) wave = Mathf.Min(1.6f, wave + Mathf.Abs(vy - vyWas) * 0.035f);
                vyWas = vy;
                for (int i = 0; i < 3; i++)
                {
                    float f = Mathf.Clamp01(motor.Stamina - i);
                    bool on = i < motor.JumpsLeft;
                    cellF[i] *= fade; jetF[i] *= fade;
                    if (f >= 1f && cells[i] < 1f) cellF[i] = 1f;
                    if (!on && jetOn[i]) jetF[i] = 1f;
                    cells[i] = f; jetOn[i] = on; jets[i] += ((on ? 1f : 0f) - jets[i]) * Mathf.Min(1f, dt * 14f);
                }
            }
            wave *= Mathf.Exp(-dt * 2.6f);
            if (weapons == null) return;
            int kind = weapons.slot * 3 + weapons.kinds[weapons.slot];
            float g = Mathf.Clamp01(weapons.Gauge), r = Mathf.Clamp01(weapons.AbilityReady);
            if (kind != kindWas) { kindWas = kind; gauge = g; abil = r; }
            shot *= Mathf.Exp(-dt * 7f); abilF *= Mathf.Exp(-dt * 5f);
            if (weapons.slot == 2 ? g > gauge + 1e-4f : g < gauge - 0.08f) shot = weapons.slot == 2 ? 0.35f : 1f;
            gauge += (g - gauge) * Mathf.Min(1f, dt * 26f);
            if (Mathf.Abs(g - gauge) < 0.004f) gauge = g;
            hot += ((weapons.GaugeAlarm ? 1f : 0f) - hot) * Mathf.Min(1f, dt * 9f);
            if (r >= 1f && abil < 1f) abilF = 1f;
            abil = r;
        }

        // ---------------------------------------------------------------- приборы. x, y, размеры — в единицах рамы от левого верхнего угла табло. Раскладка — dialSet в dials.js

        float px, py, glow = 1f;
        const float FlashM = 1.6f;

        void Dot(float x, float y, Vector3 a, Vector3 b, Vector3 d, Vector3 c)
        {
            GL.MultiTexCoord3(0, a.x, a.y, a.z); GL.MultiTexCoord3(1, b.x, b.y, b.z); GL.MultiTexCoord3(2, d.x, d.y, d.z); GL.MultiTexCoord3(3, c.x, c.y, c.z);
            GL.Vertex3(px + x * u, py + y * u, 0f);
        }

        /// <summary>Прибор: вид (номера — в dial() шейдера), середина, полуразмеры, числа, цвет, запас вокруг под сияние.</summary>
        void Put(float kind, float x, float y, float hw, float hh, Vector3 v, Vector3 c, float m = FlashM)
        {
            if (glow < 0.02f) return;
            float w = hw + m, h = hh + m;
            Vector3 b = new Vector3(hw, hh, 0f);
            GL.Color(new Color(1f, 1f, 1f, glow));
            Dot(x - w, y - h, new Vector3(-w, -h, kind), b, v, c); Dot(x + w, y - h, new Vector3(w, -h, kind), b, v, c);
            Dot(x + w, y + h, new Vector3(w, h, kind), b, v, c); Dot(x - w, y + h, new Vector3(-w, h, kind), b, v, c);
        }

        static int Glyph(char ch) { int i = DialFont.Chars.IndexOf(ch); return i < 0 ? 0 : i; }

        static float Wide(string s, float size, float gap = 0f)
        {
            float w = 0f;
            s = Lang.T(s);
            for (int i = 0; i < s.Length; i++) w += (DialFont.G[Glyph(s[i]), 6] + gap) * size;
            return w - gap * size;
        }

        /// <summary>Строка: левый край, нижняя линия букв, размер, цвет, вид (0 — светится, 1 — краска, 2 — большие цифры), сияние.</summary>
        void Say(float x, float y, string s, float z, Vector3 c, float kind = 0f, float halo = 1f, float gap = 0f)
        {
            if (glow < 0.02f) return;
            GL.Color(new Color(1f, 1f, 1f, glow));
            Vector3 v = new Vector3(halo, 0f, 0f);
            s = Lang.T(s);
            for (int i = 0; i < s.Length; i++)
            {
                int k = Glyph(s[i]);
                float gw = DialFont.G[k, 2], gh = DialFont.G[k, 3], up = DialFont.G[k, 5];
                if (gw > 0f)
                {
                    float x0 = x + DialFont.G[k, 4] * z, y0 = y - up * z, x1 = x0 + gw / DialFont.Em * z, y1 = y0 + gh / DialFont.Em * z;
                    float a0 = DialFont.G[k, 0] / DialFont.W, a1 = (DialFont.G[k, 0] + gw) / DialFont.W, b0 = 1f - DialFont.G[k, 1] / DialFont.H, b1 = 1f - (DialFont.G[k, 1] + gh) / DialFont.H;
                    Vector3 t = new Vector3(z, kind, up / 0.7f), b = new Vector3(z, kind, (up - gh / DialFont.Em) / 0.7f);
                    Dot(x0, y0, new Vector3(a0, b0, 0f), t, v, c); Dot(x1, y0, new Vector3(a1, b0, 0f), t, v, c);
                    Dot(x1, y1, new Vector3(a1, b1, 0f), b, v, c); Dot(x0, y1, new Vector3(a0, b1, 0f), b, v, c);
                }
                x += (DialFont.G[k, 6] + gap) * z;
            }
        }

        /// <summary>Клавиша: готовность бежит по краю, готово — горит вся. Длинное имя клавиши сжимается.</summary>
        void Key(float x, string name, float k, float flash)
        {
            bool ready = k >= 1f;
            float z = Mathf.Min(1.75f, 1.75f * 1.9f / Mathf.Max(0.1f, Wide(name, 1.75f)));
            Put(6f, x, 7.82f, 1.18f, 1.10f, new Vector3(k, flash, 0f), GoldL);
            Say(x - Wide(name, z) * 0.5f, 7.82f + z * 0.343f, name, z, ready ? InkL : SoftL, ready ? 1f : 0f, 0.6f);
        }

        void Dials(HeroHealth hh)
        {
            if (dials == null) return;
            bool low = hh.hp < 35f && !hh.Dead, srgb = GL.sRGBWrite;
            dials.SetFloat("_T", clock % 1000f); dials.SetFloat("_Px", u);
            dials.SetVector(FrontId, Cap(front + Live.Front)); dials.SetVector(LeftId, Cap(left + Live.Left)); dials.SetVector(RightId, Cap(right + Live.Right));
            dials.SetVector("_Bl", new Vector4(tilt, wave, low ? 1f : 0f, beat));
            GL.sRGBWrite = false;
            GL.PushMatrix();
            GL.LoadPixelMatrix(0f, Screen.width, Screen.height, 0f);
            dials.SetPass(0);
            GL.Begin(GL.QUADS);
            // левое табло: здоровье, рывки, прыжки
            glow = Power(0.30f); px = X(CockpitData.Screen[0]) + ox; py = Yb(CockpitData.Screen[3]) + oy;
            float W = CockpitData.Screen[2] - CockpitData.Screen[0], H = CockpitData.Screen[3] - CockpitData.Screen[1], max = Mathf.Max(1f, hh.maxHp);
            Put(7f, W * 0.5f, H * 0.5f, W * 0.5f, H * 0.5f, new Vector3(refl, 0f, low ? 1f : red), CreamL, 0.05f);
            Say(0.75f, 5.86f, Mathf.CeilToInt(shown).ToString(), 7.5f, low ? RedL : Vector3.Lerp(CreamL, new Vector3(1f, 0.42f, 0.28f), red), 2f, 1.1f, -0.015f);
            Put(1f, W * 0.5f, 7.84f, W * 0.5f - 0.75f, 1.32f, new Vector3(Mathf.Clamp01(shown / max), Mathf.Clamp01(Mathf.Max(lag, shown) / max), Mathf.Clamp01(hh.Hard / max)), CreamL);
            float x0 = W - 15.7f;
            if (hh.godMode) Say(x0, 1.12f, "БЕССМЕРТИЕ", 1.1f, GoldL, 0f, 0.4f);
            Say(x0, 2.75f, "РЫВКИ", 1.8f, SoftL, 0f, 0.8f, 0.03f); Say(x0, 5.52f, "ПРЫЖКИ", 1.8f, SoftL, 0f, 0.8f, 0.03f);
            for (int i = 0; i < 3; i++)
            {
                float x = W - 1.98f - (2 - i) * 2.72f;
                Put(3f, x, 2.10f, 1.30f, 0.90f, new Vector3(cells[i], cellF[i], i * 1.7f + 0.4f), GoldL);
                Put(4f, x, 4.88f, 1.10f, 1.10f, new Vector3(jets[i], jetF[i], i), GoldL);
            }
            // правое табло: оружие, его шкала, способность, цепи
            glow = Power(0.45f); px = Screen.width - X(CockpitData.Screen[2]) + ox;
            Put(7f, W * 0.5f, H * 0.5f, W * 0.5f, H * 0.5f, new Vector3(refl + 9f, 0f, 0f), CreamL, 0.05f);
            if (weapons != null)
            {
                int s = weapons.slot, v = weapons.kinds[s];
                string kind = HeroGuns.KindNames[s, v];
                Say(0.85f, 3.12f, HeroGuns.ShortNames[s, v].ToUpper(), 3.55f, CreamL); Say(W - 0.95f - Wide(kind, 2f, 0.04f), 3.12f, kind, 2f, SoftL, 0f, 0.8f, 0.04f);
                Put(2f, W * 0.5f, 4.98f, W * 0.5f - 0.75f, 1.22f, new Vector3(gauge, hot, shot), Plasma[s == 2 && v == 0 ? 3 : v]);
                bool ready = abil >= 1f;
                Key(2f, Inp.Name(K.E).ToUpper(), abil, abilF); Say(3.85f, 8.55f, weapons.AbilityName.ToUpper(), 2.05f, ready ? CreamL : DimL, 0f, ready ? 0.9f : 0.35f);
                float cx = W - 1f, c0 = chain == null ? 1f : chain.Busy(0) ? 0f : chain.Charge(0), c1 = chain == null ? 1f : chain.Busy(1) ? 0f : chain.Charge(1), cw = Wide("ЦЕПЬ", 2.05f), xc = cx - 5.55f - cw, best = Mathf.Max(c0, c1);
                Put(5f, cx - 3.80f, 7.82f, 1.22f, 0.80f, new Vector3(c0, chain != null && chain.Busy(0) ? 1f : 0f, 0f), GoldL); Put(5f, cx - 1.05f, 7.82f, 1.22f, 0.80f, new Vector3(c1, chain != null && chain.Busy(1) ? 1f : 0f, 1f), GoldL);
                Say(xc, 8.55f, "ЦЕПЬ", 2.05f, best >= 1f ? CreamL : DimL, 0f, 0.9f); Key(xc - 1.75f, Inp.Name(K.Q).ToUpper(), best, 0f);
            }
            // верхнее табло: сколько врагов
            glow = Power(0.6f); px = Screen.width * 0.5f + CockpitData.Top[0] * u + ox; py = Yt(CockpitData.Top[3]) + oy;
            if (waves == null) waves = FindAnyObjectByType<WaveDirector>();
            string num = (waves != null ? (waves.Fighting ? waves.Left : 0) : Enemy.All.Count).ToString();
            float tw = CockpitData.Top[2] - CockpitData.Top[0], th = CockpitData.Top[3] - CockpitData.Top[1], wa = Wide("ВРАГОВ", 1.95f, 0.05f), xa = (tw - wa - Wide(num, 2.9f) - 1.3f) * 0.5f;
            Put(7f, tw * 0.5f, th * 0.5f, tw * 0.5f, th * 0.5f, new Vector3(refl, 0f, 0f), CreamL, 0f);
            Say(xa, th * 0.5f + 0.72f, "ВРАГОВ", 1.95f, SoftL, 0f, 0.8f, 0.05f); Say(xa + wa + 1.3f, th * 0.5f + 1.03f, num, 2.9f, CreamL);
            glow = 1f;
            GL.End();
            GL.PopMatrix();
            GL.sRGBWrite = srgb;
        }

        void Label(float x, float y, float w, string s, float size, Color c, TextAnchor at = TextAnchor.UpperLeft)
        {
            st.fontSize = Mathf.Max(8, Mathf.RoundToInt(size)); st.alignment = at;
            GUI.color = c;
            GUI.Label(new Rect(x, y, w, size * 1.5f), Lang.T(s), st);
        }

        static void Fill(float x, float y, float w, float h, Color c) { GUI.color = c; GUI.DrawTexture(new Rect(x, y, w, h), Texture2D.whiteTexture); }

        /// <summary>Рисует поверх кадра; зовёт RetroCamera по порядку.</summary>
        public void Paint()
        {
            if (Event.current.type != EventType.Repaint || Battle.Paused) return;
            var hh = HeroHealth.Instance;
            if (hh == null) return;
            if (st == null)
            {
                st = new GUIStyle(GUI.skin.label) { font = Ink.Letters, padding = new RectOffset(0, 0, 0, 0), wordWrap = false, clipping = TextClipping.Overflow };
                wrap = new GUIStyle(st) { font = null, wordWrap = true };
            }
            Color old = GUI.color;
            float w = Screen.width, h = Screen.height;
            u = Mathf.Min(h / 108f, w / 172f);
            float q = u / 7f, lim = u * 2.2f;
            ox = Mathf.Clamp(sx * q, -lim, lim); oy = Mathf.Clamp(sy * q, -lim, lim);
            if (Mathf.Abs(ox) < 0.06f) ox = 0f;
            if (Mathf.Abs(oy) < 0.06f) oy = 0f;
            GUI.color = Color.white;
            Frame(hh);
            Dials(hh);
            if (weapons != null && HeroGuns.Wheel) Wheel(w, h, h / 720f);
            GUI.color = old;
        }

        static Rect Icon(int s, int v) { return new Rect(s / 5f, 1f - (v + 1) / 3f, 0.2f, 1f / 3f); }

        // ---------------------------------------------------------------- колесо оружия
        void Wheel(float w, float h, float k)
        {
            Fill(0f, 0f, w, h, new Color(0.05f, 0.03f, 0.03f, 0.45f));
            if (wheelOff == null || wheelOn == null) return;
            float R = 236f * k, cx = w * 0.5f, cy = (74f * k + h) * 0.5f, box = R * 176f / 170f;
            int pick = weapons.WheelPick;
            Matrix4x4 keep = GUI.matrix;
            GUI.color = Color.white;
            for (int i = 0; i < 5; i++)
            {
                GUIUtility.RotateAroundPivot(i * 72f, new Vector2(cx, cy));
                GUI.DrawTexture(new Rect(cx - box, cy - box, box * 2f, box * 2f), i == pick ? wheelOn : wheelOff);
                GUI.matrix = keep;
            }
            for (int i = 0; i < 5; i++)
            {
                float a = i * 72f * Mathf.Deg2Rad, x = cx + Mathf.Sin(a) * R * 0.685f, y = cy - Mathf.Cos(a) * R * 0.685f, pw = R * 0.60f;
                bool on = i == pick;
                if (icons != null) { GUI.color = new Color(1.4f, 1.4f, 1.4f, on ? 1f : 0.86f); GUI.DrawTextureWithTexCoords(new Rect(x - pw * 0.5f, y - pw * 0.25f - 13f * k, pw, pw * 0.5f), icons, Icon(i, weapons.kinds[i])); }
                Label(x - 90f * k, y + pw * 0.25f - 14f * k, 180f * k, (i + 1) + "  " + Lang.T(HeroGuns.ShortNames[i, weapons.kinds[i]]), 17f * k, on ? Color.white : Soft, TextAnchor.UpperCenter);
                if (i == weapons.slot) Fill(x - 40f * k, y + pw * 0.25f + 9f * k, 80f * k, 2f * k, Gold);
            }
            int v = weapons.kinds[pick];
            float tx = cx + R + 18f * k, ty = cy - 80f * k, tw = Mathf.Min(290f * k, w - tx - 16f * k);
            Label(tx, ty, tw, HeroGuns.TypeNames[pick, v], 23f * k, Color.white); Label(tx, ty + 30f * k, tw, HeroGuns.KindNames[pick, v], 12f * k, Soft);
            Label(tx, ty + 54f * k, tw, "Огонь", 12f * k, Gold); Text(tx, ty + 70f * k, tw, HeroGuns.FireText[pick, v], k);
            Label(tx, ty + 116f * k, tw, HeroGuns.AbilityNames[pick, v], 12f * k, Gold); Text(tx, ty + 132f * k, tw, HeroGuns.AbilityText[pick, v], k);
        }

        void Text(float x, float y, float w, string s, float k)
        {
            wrap.fontSize = Mathf.RoundToInt(15f * k); GUI.color = Color.white;
            GUI.Label(new Rect(x, y, w, 60f * k), Lang.T(s), wrap);
        }
    }
}
