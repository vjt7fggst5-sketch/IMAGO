using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Рисунок шума для эффектов: одна картинка 256×256, которая бесшовно повторяется. Видеокарта читает её вместо тысяч вычислений на точку.
    /// R — облака (4 слоя), G — жилы (складчатый шум), B — щели между плитками (ячейки), A — случайное число в каждой точке.
    /// Те же числа и тот же рисунок, что в приложении (js/fx/noise.js).
    /// </summary>
    public static class EnergyNoise
    {
        const int N = 256;
        static Texture2D tex;

        static float H(int x, int y, int s)
        {
            unchecked
            {
                int n = x * 374761393 + y * 668265263 + s * 1274126177;
                n = (n ^ (int)((uint)n >> 13)) * 1103515245;
                n = n ^ (int)((uint)n >> 16);
                return ((uint)n % 65536u) / 65535f;
            }
        }

        // плавный шум с шагом сетки 256 / cells точек: в узлах — случайные наклоны (без «клеточек»). Значения около −0,7…0,7
        static float[] Layer(int cells, int s)
        {
            var o = new float[N * N];
            var gx = new float[cells * cells]; var gy = new float[cells * cells];
            float k = cells / (float)N;
            for (int j = 0; j < cells; j++)
                for (int i = 0; i < cells; i++) { float a = H(i, j, s) * Mathf.PI * 2f; gx[j * cells + i] = Mathf.Cos(a); gy[j * cells + i] = Mathf.Sin(a); }
            for (int y = 0; y < N; y++)
                for (int x = 0; x < N; x++)
                {
                    float X = (x + 0.5f) * k, Y = (y + 0.5f) * k;
                    int i = Mathf.FloorToInt(X), j = Mathf.FloorToInt(Y), a = i % cells, b = j % cells * cells, c = (i + 1) % cells, d = (j + 1) % cells * cells;
                    float fx = X - i, fy = Y - j, u = fx * fx * fx * (fx * (fx * 6f - 15f) + 10f), v = fy * fy * fy * (fy * (fy * 6f - 15f) + 10f);
                    float p = gx[b + a] * fx + gy[b + a] * fy, q = gx[b + c] * (fx - 1f) + gy[b + c] * fy, r = gx[d + a] * fx + gy[d + a] * (fy - 1f), t = gx[d + c] * (fx - 1f) + gy[d + c] * (fy - 1f);
                    o[y * N + x] = (p * (1f - u) + q * u) * (1f - v) + (r * (1f - u) + t * u) * v;
                }
            return o;
        }

        static float Fold(float v) { return Mathf.Max(0f, 1f - Mathf.Abs(v) * 2.6f); }
        static byte Put(float v) { return (byte)Mathf.Clamp(Mathf.RoundToInt(v * 255f), 0, 255); }

        public static Texture2D Get()
        {
            if (tex != null) return tex;
            int[] cells = { 16, 32, 64, 128 };
            float[] mix = { 0f, 0.28f, 0.13f, 0.05f };
            var L = new float[4][]; var R = new float[4][];
            for (int i = 0; i < 4; i++) { L[i] = Layer(cells[i], i + 1); R[i] = Layer(cells[i], i + 11); }
            const int C = 8, S = N / C;
            var P = new Vector2[C * C];
            for (int j = 0; j < C; j++) for (int i = 0; i < C; i++) P[j * C + i] = new Vector2(i + 0.1f + 0.8f * H(i, j, 31), j + 0.1f + 0.8f * H(i, j, 32));
            var D = new Color32[N * N];
            for (int y = 0; y < N; y++)
                for (int x = 0; x < N; x++)
                {
                    int k = y * N + x;
                    float X = (x + 0.5f) / S, Y = (y + 0.5f) / S, f1 = 9f, f2 = 9f;
                    int ci = Mathf.FloorToInt(X), cj = Mathf.FloorToInt(Y);
                    for (int j = -1; j <= 1; j++)
                        for (int i = -1; i <= 1; i++)
                        {
                            int a = ci + i, b = cj + j, wa = (a + C) % C, wb = (b + C) % C;
                            Vector2 q = P[wb * C + wa];
                            float dx = q.x + (a - wa) - X, dy = q.y + (b - wb) - Y, d = Mathf.Sqrt(dx * dx + dy * dy);
                            if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
                        }
                    float g = Fold(R[0][k]), r = g * g * 0.58f, w = 0.35f + 0.65f * g;
                    for (int i = 1; i < 4; i++) { g = Fold(R[i][k]); g *= g; r += g * w * mix[i]; w = w * (0.4f + 0.6f * g); }
                    D[k] = new Color32(Put(L[0][k] * 0.62f + L[1][k] * 0.34f + L[2][k] * 0.19f + L[3][k] * 0.10f + 0.5f), Put(r), Put(f2 - f1), Put(H(x, y, 77)));
                }
            tex = new Texture2D(N, N, TextureFormat.RGBA32, true, true) { name = "IMAGO_EnergyNoise", wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Trilinear };
            tex.SetPixels32(D);
            tex.Apply(true, true);
            return tex;
        }
    }
}
