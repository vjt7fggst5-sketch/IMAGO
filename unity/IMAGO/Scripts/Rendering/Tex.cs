using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Рисунки, которые считаются кодом при запуске: клубы смога и мелкое зерно поверхностей. Атлас мира приходит готовым из данных карты (ArenaData.Atlas).
    /// </summary>
    public static class Tex
    {
        public static Texture2D White, Smog, Grain;

        public static void BuildAll()
        {
            White = Texture2D.whiteTexture;
            Smog = SmogNoise(256);
            Shader.SetGlobalTexture("_ImagoSmog", Smog);
            Grain = GrainNoise(256);
            Shader.SetGlobalTexture("_ImagoGrain", Grain);
        }

        // ------------------------------------------------------------------ смог

        /// <summary>Рисунок клубов смога: бесшовный шум, два независимых канала. Тот же расчёт — smogData в js/map/sky.js. n — степень двойки.</summary>
        static Texture2D SmogNoise(int n)
        {
            var px = new Color32[n * n];
            for (int ch = 0; ch < 2; ch++)
            {
                var acc = new float[n * n];
                float amp = 1f;
                for (int o = 0, per = 4; o < 5; o++, per *= 2, amp *= 0.55f)
                {
                    uint state = (uint)(917 + ch * 131 + o * 17);
                    var grad = new Vector2[per * per];
                    for (int i = 0; i < grad.Length; i++)
                    {
                        float a = NextRandom(ref state) * 6.2832f;
                        grad[i] = new Vector2(Mathf.Cos(a), Mathf.Sin(a));
                    }
                    for (int y = 0; y < n; y++)
                    {
                        for (int x = 0; x < n; x++)
                        {
                            float u = x / (float)n * per, v = y / (float)n * per;
                            int ix = (int)u, iy = (int)v, jx = (ix + 1) % per, jy = (iy + 1) % per;
                            float fx = u - ix, fy = v - iy;
                            float sx = fx * fx * fx * (fx * (fx * 6f - 15f) + 10f), sy = fy * fy * fy * (fy * (fy * 6f - 15f) + 10f);
                            Vector2 g00 = grad[iy * per + ix], g10 = grad[iy * per + jx], g01 = grad[jy * per + ix], g11 = grad[jy * per + jx];
                            float top = Mathf.Lerp(g00.x * fx + g00.y * fy, g10.x * (fx - 1f) + g10.y * fy, sx);
                            float bottom = Mathf.Lerp(g01.x * fx + g01.y * (fy - 1f), g11.x * (fx - 1f) + g11.y * (fy - 1f), sx);
                            acc[y * n + x] += amp * Mathf.Lerp(top, bottom, sy);
                        }
                    }
                }
                for (int i = 0; i < px.Length; i++)
                {
                    byte val = (byte)Mathf.Clamp(127.5f + acc[i] * 150f, 0f, 255f);
                    if (ch == 0) px[i] = new Color32(val, 0, 0, 255);
                    else px[i].g = val;
                }
            }
            var tex = new Texture2D(n, n, TextureFormat.RGBA32, true, true) { name = "IMAGO_Smog", filterMode = FilterMode.Trilinear, wrapMode = TextureWrapMode.Repeat };
            tex.SetPixels32(px);
            tex.Apply(true, false);
            return tex;
        }

        // ------------------------------------------------------------------ зерно поверхностей вблизи

        static long seedG;
        static float Rg() { seedG = seedG * 16807L % 2147483647L; return seedG / 2147483647f; }

        static void GrainLayer(float[] f, int n, int per, float amp)
        {
            var g = new float[per * per];
            for (int i = 0; i < g.Length; i++) g[i] = Rg();
            for (int y = 0; y < n; y++)
                for (int x = 0; x < n; x++)
                {
                    float u = x / (float)n * per, v = y / (float)n * per;
                    int a = (int)u, b = (int)v, e = (a + 1) % per, h = (b + 1) % per;
                    f[y * n + x] += amp * Mathf.Lerp(Mathf.Lerp(g[b * per + a], g[b * per + e], u - a), Mathf.Lerp(g[h * per + a], g[h * per + e], u - a), v - b);
                }
        }

        /// <summary>Мелкий рисунок бетона и железа: шум, поры, царапины (R — крупнее, G — мельче). Тот же расчёт — grainTex в js/map/map.js.</summary>
        static Texture2D GrainNoise(int n)
        {
            seedG = 7;
            var a = new float[n * n];
            var b = new float[n * n];
            GrainLayer(a, n, 16, 0.25f); GrainLayer(a, n, 64, 0.35f); GrainLayer(a, n, 128, 0.4f);
            GrainLayer(b, n, 64, 0.4f); GrainLayer(b, n, 256, 0.6f);
            for (int k = 0; k < 420; k++)
            {
                int x = (int)(Rg() * n), y = (int)(Rg() * n);
                float r = 1f + Rg() * Rg() * 3.2f;
                int m = Mathf.CeilToInt(r);
                for (int j = -m; j <= m; j++)
                    for (int i = -m; i <= m; i++)
                        if (i * i + j * j < r * r) a[(y + j + n) % n * n + (x + i + n) % n] -= 0.32f;
            }
            for (int k = 0; k < 90; k++)
            {
                float x = Rg() * n, y = Rg() * n, an = Rg() * 6.28f, l = 8f + Rg() * 46f, w = Rg() < 0.5f ? 0.28f : -0.26f;
                for (int i = 0; i < l; i++) { a[((int)y % n + n) % n * n + ((int)x % n + n) % n] += w; x += Mathf.Cos(an); y += Mathf.Sin(an); }
            }
            var px = new Color32[n * n];
            for (int i = 0; i < px.Length; i++) px[i] = new Color32((byte)Mathf.Clamp(a[i] * 255f, 0f, 255f), (byte)Mathf.Clamp(b[i] * 255f, 0f, 255f), 0, 255);
            var tex = new Texture2D(n, n, TextureFormat.RGBA32, true, true) { name = "IMAGO_Grain", filterMode = FilterMode.Trilinear, wrapMode = TextureWrapMode.Repeat };
            tex.SetPixels32(px);
            tex.Apply(true, false);
            return tex;
        }

        static float NextRandom(ref uint state)
        {
            unchecked
            {
                state += 0x6D2B79F5u;
                uint t = (state ^ (state >> 15)) * (1u | state);
                t = (t + (t ^ (t >> 7)) * (61u | t)) ^ t;
                return (t ^ (t >> 14)) / 4294967296f;
            }
        }
    }
}
