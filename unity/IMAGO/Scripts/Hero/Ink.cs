using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Линии, дуги и плашки поверх кадра с мягким краем — то, что в приложении рисует холст: прицел, полоса Пастыря, метки врагов.
    /// Звать из Paint: Begin(), фигуры, End(). Координаты — точки экрана, y вниз. Shade: сначала тёмная подложка, потом сам рисунок.
    /// </summary>
    public static class Ink
    {
        static Material mat;
        static Font font;
        /// <summary>Рисуем тень: всё шире, мягче и чёрное.</summary>
        public static bool Shade;
        /// <summary>Точек экрана в одной точке приложения.</summary>
        public static float K { get { return Screen.height / 945f; } }

        /// <summary>Свой шрифт приборов (Resources/Hero/pribor.ttf); нет его — обычный.</summary>
        public static Font Letters { get { if (font == null) font = Resources.Load<Font>("Hero/pribor"); return font; } }

        static float Lin(float v) { return v <= 0.04045f ? v / 12.92f : Mathf.Pow((v + 0.055f) / 1.055f, 2.4f); }

        /// <summary>Цвет для GUI.color. Экран линейный, а GUI.color Unity не переводит: без этого серое бледнеет, а прозрачное светится (24.12, его фото).
        /// back — какой яркости то, что под рисунком: там смешивание совпадает с задуманным точно.</summary>
        public static Color Gui(Color c, float back = 0.35f)
        {
            if (!Palette.LinearSpace || c.a <= 0f) return c;
            float a = Mathf.Min(1f, c.a), rest = (1f - a) * back, r = Mathf.Clamp01(c.r) * a, g = Mathf.Clamp01(c.g) * a, b = Mathf.Clamp01(c.b) * a;
            float lr = Lin(r), lg = Lin(g), lb = Lin(b);
            float k = 1f - (Lin(r + rest) - lr + Lin(g + rest) - lg + Lin(b + rest) - lb) / (3f * Lin(back));
            k = Mathf.Clamp(k, Mathf.Max(0.002f, Mathf.Max(lr, Mathf.Max(lg, lb))), 1f);
            return new Color(lr / k, lg / k, lb / k, k);
        }

        static Material pic;

        /// <summary>Картинка для Pic: числа в ней — «как на экране», без перевода цветов.</summary>
        public static Texture2D Picture(string path)
        {
            var ta = Resources.Load<TextAsset>(path);
            if (ta == null) { Debug.LogError("IMAGO: не найдена картинка Resources/" + path + ".bytes"); return null; }
            var t = new Texture2D(2, 2, TextureFormat.RGBA32, true, true);
            t.LoadImage(ta.bytes, false);
            t.name = path; t.filterMode = FilterMode.Trilinear; t.wrapMode = TextureWrapMode.Clamp;
            return t;
        }

        static bool Ready(Texture t, int pass)
        {
            if (t == null) return false;
            if (pic == null)
            {
                Shader sh = Shader.Find("IMAGO/Pic");
                if (sh == null) return false;
                pic = new Material(sh) { name = "IMAGO_Pic" };
            }
            pic.SetTexture("_MainTex", t);
            pic.SetPass(pass);
            return true;
        }

        /// <summary>Картинка поверх кадра. GUI.DrawTexture для картинок не годится: в линейном проекте она выходит пересвеченной (24.12, картинки оружия в меню).
        /// uv — какая часть картинки, turn — поворот вокруг (px, py) в градусах.</summary>
        public static void Pic(Texture t, Rect r, Rect uv, float a, float turn = 0f, float px = 0f, float py = 0f)
        {
            if (!Ready(t, 0)) return;
            float c = Mathf.Cos(turn * Mathf.Deg2Rad), s = Mathf.Sin(turn * Mathf.Deg2Rad);
            GL.PushMatrix();
            GL.LoadPixelMatrix(0f, Screen.width, Screen.height, 0f);
            GL.Begin(GL.QUADS);
            GL.Color(new Color(1f, 1f, 1f, a));
            for (int i = 0; i < 4; i++)
            {
                float ex = i == 1 || i == 2 ? 1f : 0f, ey = i > 1 ? 1f : 0f, x = r.x + r.width * ex - px, y = r.y + r.height * ey - py;
                GL.TexCoord2(uv.x + uv.width * ex, uv.y + uv.height * (1f - ey));
                GL.Vertex3(px + x * c - y * s, py + x * s + y * c, 0f);
            }
            GL.End();
            GL.PopMatrix();
        }

        /// <summary>Готовый кадр на весь экран.</summary>
        public static bool Whole(Texture t)
        {
            if (!Ready(t, 1)) return false;
            GL.PushMatrix();
            GL.LoadPixelMatrix(0f, Screen.width, Screen.height, 0f);
            GL.Begin(GL.QUADS);
            GL.Color(Color.white);
            GL.TexCoord2(0f, 1f); GL.Vertex3(0f, 0f, 0f);
            GL.TexCoord2(1f, 1f); GL.Vertex3(Screen.width, 0f, 0f);
            GL.TexCoord2(1f, 0f); GL.Vertex3(Screen.width, Screen.height, 0f);
            GL.TexCoord2(0f, 0f); GL.Vertex3(0f, Screen.height, 0f);
            GL.End();
            GL.PopMatrix();
            return true;
        }

        public static bool Begin()
        {
            if (mat == null)
            {
                Shader sh = Shader.Find("IMAGO/Ink");
                if (sh == null) return false;
                mat = new Material(sh) { name = "IMAGO_Ink" };
            }
            Shade = false;
            GL.PushMatrix();
            GL.LoadPixelMatrix(0f, Screen.width, Screen.height, 0f);
            mat.SetPass(0);
            GL.Begin(GL.QUADS);
            return true;
        }

        public static void End()
        {
            GL.End();
            GL.PopMatrix();
        }

        static void V(float x, float y, float d, float half, float soft) { GL.MultiTexCoord3(0, d, half, soft); GL.Vertex3(x, y, 0f); }

        /// <summary>Линия толщиной w.</summary>
        public static void Line(float ax, float ay, float bx, float by, float w, Color c)
        {
            float k = K, half = w * 0.5f, soft = 1f;
            if (Shade) { c = new Color(0f, 0f, 0f, 0.55f * c.a); half += 1.2f * k; soft = 3.2f * k; }
            GL.Color(c);
            float dx = bx - ax, dy = by - ay, l = Mathf.Max(1e-4f, Mathf.Sqrt(dx * dx + dy * dy)), e = half + soft * 0.5f, nx = -dy / l * e, ny = dx / l * e;
            if (Shade) { float g = 1.2f * k / l; ax -= dx * g; ay -= dy * g; bx += dx * g; by += dy * g; }
            V(ax + nx, ay + ny, e, half, soft); V(bx + nx, by + ny, e, half, soft); V(bx - nx, by - ny, -e, half, soft); V(ax - nx, ay - ny, -e, half, soft);
        }

        /// <summary>Дуга: углы в радианах, 0 — вправо, растут по часовой (y вниз), как на холсте.</summary>
        public static void Arc(float cx, float cy, float r, float a, float b, float w, Color c)
        {
            if (b <= a || r <= 0f) return;
            float k = K, half = w * 0.5f, soft = 1f;
            if (Shade) { c = new Color(0f, 0f, 0f, 0.55f * c.a); half += 1.2f * k; soft = 3.2f * k; }
            GL.Color(c);
            float e = half + soft * 0.5f;
            int n = Mathf.Max(2, Mathf.CeilToInt((b - a) * Mathf.Sqrt(r) * 1.6f));
            float c0 = Mathf.Cos(a), s0 = Mathf.Sin(a);
            for (int i = 1; i <= n; i++)
            {
                float q = a + (b - a) * i / n, c1 = Mathf.Cos(q), s1 = Mathf.Sin(q);
                V(cx + c0 * (r + e), cy + s0 * (r + e), e, half, soft); V(cx + c1 * (r + e), cy + s1 * (r + e), e, half, soft);
                V(cx + c1 * (r - e), cy + s1 * (r - e), -e, half, soft); V(cx + c0 * (r - e), cy + s0 * (r - e), -e, half, soft);
                c0 = c1; s0 = s1;
            }
        }

        /// <summary>Мягкий сектор кольца: ярче всего посередине толщины (стрелка «ударили отсюда»).</summary>
        public static void Glow(float cx, float cy, float r, float a, float b, float w, Color c0, Color c1)
        {
            float half = 0f, soft = w * 0.5f, e = w * 0.5f, ca = Mathf.Cos(a), sa = Mathf.Sin(a), cb = Mathf.Cos(b), sb = Mathf.Sin(b);
            GL.Color(c0); V(cx + ca * (r + e), cy + sa * (r + e), e, half + soft * 0.5f, soft);
            GL.Color(c1); V(cx + cb * (r + e), cy + sb * (r + e), e, half + soft * 0.5f, soft); V(cx + cb * (r - e), cy + sb * (r - e), -e, half + soft * 0.5f, soft);
            GL.Color(c0); V(cx + ca * (r - e), cy + sa * (r - e), -e, half + soft * 0.5f, soft);
        }

        /// <summary>Прямоугольник с переходом цвета сверху вниз.</summary>
        public static void Box(float x, float y, float w, float h, Color top, Color bottom)
        {
            if (w <= 0f || h <= 0f) return;
            GL.Color(top); V(x, y, 0f, 1f, 0.001f); V(x + w, y, 0f, 1f, 0.001f);
            GL.Color(bottom); V(x + w, y + h, 0f, 1f, 0.001f); V(x, y + h, 0f, 1f, 0.001f);
        }

        /// <summary>Треугольник.</summary>
        public static void Tri(Vector2 a, Vector2 b, Vector2 c, Color q) { GL.Color(q); V(a.x, a.y, 0f, 1f, 0.001f); V(b.x, b.y, 0f, 1f, 0.001f); V(c.x, c.y, 0f, 1f, 0.001f); V(c.x, c.y, 0f, 1f, 0.001f); }
    }
}
