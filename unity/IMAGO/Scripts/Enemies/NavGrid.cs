using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Поиск дороги по земле: сетка проходимости 224×224 (клетка 1 м) из Resources/Arena/arena_nav.bytes.
    /// Бит 1 — проходит существо размером с героя (Пешка), 2 — Агнец, 4 — Исполин и Маг.
    /// Для каждого размера держим «поле потока» — расстояние от каждой клетки до героя (Дейкстра, 8 соседей).
    /// Враг идёт туда, где расстояние убывает, а если видит дорогу напрямую — срезает по прямой.
    /// Метро и всё, куда можно подняться пешком (плита у старта, постамент, башни, монорельс, Зал), — отдельный слой: узлы с высотой пола и связями
    /// (arena_under.bytes). Лестницы связывают его с улицей, поэтому Послушники бегут за героем вниз и вверх. Крупные наверх не лезут, а в метро их
    /// переносит рунный круг (WaveDirector.Strays).
    /// </summary>
    public static class NavGrid
    {
        public const int Small = 1, Big = 2, Huge = 4;

        public static int N;
        public static float X0, Z0, Cell = 1f;
        public static bool Loaded;
        static byte[] g;

        class Field
        {
            public int mask;
            public float[] dist, u;               // расстояния до героя: по клеткам улицы и по узлам метро и этажей
            public bool valid;
            public int hero = -1;                 // узел под героем, −1 — он на улице
            public byte[] way;                    // в какие из восьми сторон можно шагнуть с клетки (углы не срезаем)
            // новое поле считается здесь по частям и встаёт на место готовым
            public float[] nextDist, nextU;
            public int nextHero = -1;
        }

        static readonly Field[] fields = { new Field { mask = Small }, new Field { mask = Big }, new Field { mask = Huge } };
        static int nextField;
        static float timer;
        static Vector3 goal;

        // Дейкстра корзинами: шаг не короче клетки, поэтому внутри корзины шириной в клетку порядок не важен — итог тот же, что у кучи, а быстрее в несколько раз
        static readonly int[][] pile = new int[4][];
        static readonly int[] pileN = new int[4];
        static int lap, waiting, seedAt;           // какая корзина сейчас, сколько клеток ещё ждёт, сколько лестниц уже влилось
        static float[] empty, emptyU;
        static readonly int[] off = new int[8];
        static readonly float[] price = new float[8];
        static Field busy;                         // поле, которое сейчас считается
        /// <summary>Сколько клеток обрабатывать за кадр: полный расчёт разложен на несколько кадров, чтобы не было рывка каждые 0,1 с.</summary>
        public static int PerFrame = 7000;

        public static bool Load()
        {
            if (Loaded) return true;
            var ta = Resources.Load<TextAsset>("Arena/arena_nav");
            if (ta == null) { Debug.LogWarning("IMAGO: нет Resources/Arena/arena_nav.bytes — враги пойдут напрямик."); return false; }
            byte[] d = ta.bytes;
            if (d.Length < 24 || d[0] != (byte)'I' || d[1] != (byte)'M' || d[2] != (byte)'N' || d[3] != (byte)'V')
            {
                Debug.LogWarning("IMAGO: arena_nav.bytes повреждён — враги пойдут напрямик.");
                return false;
            }
            N = (int)System.BitConverter.ToUInt32(d, 4);
            int n2 = (int)System.BitConverter.ToUInt32(d, 8);
            X0 = System.BitConverter.ToSingle(d, 12);
            Z0 = System.BitConverter.ToSingle(d, 16);
            Cell = System.BitConverter.ToSingle(d, 20);
            if (n2 != N || d.Length < 24 + N * N) { Debug.LogWarning("IMAGO: размер arena_nav.bytes не сходится."); return false; }
            g = new byte[N * N];
            System.Array.Copy(d, 24, g, 0, N * N);
            empty = new float[N * N];
            for (int i = 0; i < empty.Length; i++) empty[i] = float.MaxValue;
            for (int e = 0; e < 8; e++) { off[e] = DJ[e] * N + DI[e]; price[e] = (e < 4 ? 1f : 1.41421356f) * Cell; }
            for (int i = 0; i < pile.Length; i++) pile[i] = new int[8192];
            busy = null;
            foreach (Field f in fields)
            {
                f.dist = new float[N * N]; f.nextDist = new float[N * N]; f.valid = false;
                f.way = new byte[N * N];
            }
            Ways(0, 0, N - 1, N - 1);
            Loaded = true;
            LoadUnder();
            return true;
        }

        static bool Cross(int i, int j, int mask) { return i >= 0 && j >= 0 && i < N && j < N && (g[j * N + i] & mask) != 0; }

        public static bool Walk(int i, int j, int mask)
        {
            if (!Loaded) return true;
            if (i < 0 || j < 0 || i >= N || j >= N) return false;
            return (g[j * N + i] & mask) != 0;
        }

        /// <summary>Занято ли место (x, z) для тела радиусом r.</summary>
        public delegate bool Shut(float x, float z, float r);
        static readonly List<int> shut = new List<int>();
        static readonly int[] order = { Small, Big, Huge };
        static readonly float[] room = { 0.42f, 0.9f, 1.2f };

        /// <summary>Перекрыть клетки, где лежит упавшая машина.</summary>
        public static void Block(Shut hit, float x0, float z0, float x1, float z1)
        {
            if (!Loaded) return;
            int i0 = Mathf.Max(0, CellI(x0)), i1 = Mathf.Min(N - 1, CellI(x1)), j0 = Mathf.Max(0, CellJ(z0)), j1 = Mathf.Min(N - 1, CellJ(z1));
            for (int j = j0; j <= j1; j++)
                for (int i = i0; i <= i1; i++)
                {
                    int k = j * N + i, v = g[k];
                    for (int m = 0; m < 3; m++) if ((v & order[m]) != 0 && hit(X0 + (i + 0.5f) * Cell, Z0 + (j + 0.5f) * Cell, room[m])) v &= ~order[m];
                    if (v == g[k]) continue;
                    shut.Add(k); shut.Add(g[k]);
                    g[k] = (byte)v;
                }
            Ways(i0 - 1, j0 - 1, i1 + 1, j1 + 1);
        }

        /// <summary>Новый бой: дороги снова открыты.</summary>
        public static void Unblock()
        {
            for (int k = shut.Count - 2; k >= 0; k -= 2)
            {
                g[shut[k]] = (byte)shut[k + 1];
                int i = shut[k] % N, j = shut[k] / N;
                Ways(i - 1, j - 1, i + 1, j + 1);
            }
            shut.Clear();
        }

        // в какие стороны можно шагнуть с клетки
        static void Ways(int i0, int j0, int i1, int j1)
        {
            foreach (Field f in fields)
                for (int j = Mathf.Max(0, j0); j <= Mathf.Min(N - 1, j1); j++)
                    for (int i = Mathf.Max(0, i0); i <= Mathf.Min(N - 1, i1); i++)
                    {
                        int w = 0;
                        for (int e = 0; e < 8; e++)
                            if (Cross(i + DI[e], j + DJ[e], f.mask) && (e < 4 || (Cross(i + DI[e], j, f.mask) && Cross(i, j + DJ[e], f.mask)))) w |= 1 << e;
                        f.way[j * N + i] = (byte)w;
                    }
        }

        public static int CellI(float x) { return Mathf.FloorToInt((x - X0) / Cell); }
        public static int CellJ(float z) { return Mathf.FloorToInt((z - Z0) / Cell); }
        public static Vector3 Center(int i, int j) { return new Vector3(X0 + (i + 0.5f) * Cell, 0f, Z0 + (j + 0.5f) * Cell); }

        /// <summary>Можно ли стоять в точке p (высота важна: под улицей свой пол).</summary>
        public static bool WalkAt(Vector3 p, int mask)
        {
            int i = CellI(p.x), j = CellJ(p.z);
            if (!Loaded || un == 0) return Walk(i, j, mask);
            if (p.y > -1.3f && p.y < 1.05f && Walk(i, j, mask)) return true;
            List<int> l;
            if (!at.TryGetValue(j * N + i, out l)) return false;
            float up = p.y > -0.3f && p.y < 1.05f ? 0.9f : 1.3f;          // с улицы — только на невысокую ступень
            foreach (int k in l) { float d = uy[k] - p.y; if (d < up && d > -1.3f && (ub[k] & mask) != 0) return true; }
            return false;
        }

        // ---------------------------------------------------------------- второй слой: метро и верхние этажи

        // на каком узле стоит враг: −1 — на улице. У края пандуса в самой клетке может быть только нижний этаж — тогда берём соседнюю
        static int On(Vector3 p, int mask)
        {
            int i = CellI(p.x), j = CellJ(p.z);
            if (p.y > -0.9f && p.y < 1.05f && Walk(i, j, mask)) return -1;
            int k = Node(i, j, p.y, 0.8f);
            if (k >= 0) return k;
            float bd = 1e9f;
            for (int e = 0; e < 8; e++)
            {
                int t = Node(i + DI[e], j + DJ[e], p.y, 0.8f);
                if (t < 0) continue;
                Vector3 c = Center(ui[t], uj[t]);
                float d = (c.x - p.x) * (c.x - p.x) + (c.z - p.z) * (c.z - p.z);
                if (d < bd) { bd = d; k = t; }
            }
            return k >= 0 ? k : Node(i, j, p.y, 1.6f);
        }

        /// <summary>Герой на узле (наверху или в метро), и к нему есть лестница.</summary>
        public static bool High(int mask) { return Loaded && un > 0 && FieldOf(mask).hero >= 0; }

        const float Surf = -0.34f;
        static readonly int[] DI = { 1, -1, 0, 0, 1, 1, -1, -1 }, DJ = { 0, 0, 1, -1, 1, -1, 1, -1 };
        static int un;
        static byte[] ub, uup, ui, uj;
        static float[] uy;
        static int[] nb;
        static readonly Dictionary<int, List<int>> at = new Dictionary<int, List<int>>(), down = new Dictionary<int, List<int>>();
        static readonly List<int> doors = new List<int>();
        static int[] line = new int[4096];                     // очередь разлива по узлам
        static readonly List<KeyValuePair<int, float>> seeds = new List<KeyValuePair<int, float>>();

        static void LoadUnder()
        {
            un = 0; at.Clear(); down.Clear(); doors.Clear();
            var ta = Resources.Load<TextAsset>("Arena/arena_under");
            if (ta == null) { Debug.LogWarning("IMAGO: нет Resources/Arena/arena_under.bytes — в метро и наверх враги не пойдут."); return; }
            byte[] d = ta.bytes;
            if (d.Length < 8 || d[0] != (byte)'I' || d[1] != (byte)'M' || d[2] != (byte)'U' || d[3] != (byte)'N') return;
            int n = (int)System.BitConverter.ToUInt32(d, 4);
            if (d.Length < 8 + n * 24) return;
            un = n; ub = new byte[n]; uup = new byte[n]; ui = new byte[n]; uj = new byte[n]; uy = new float[n]; nb = new int[n * 8];
            for (int k = 0; k < n; k++)
            {
                int o = 8 + k * 24;
                ui[k] = d[o]; uj[k] = d[o + 1]; ub[k] = d[o + 2]; uup[k] = d[o + 3]; uy[k] = System.BitConverter.ToInt16(d, o + 4) / 100f;
                for (int q = 0; q < 8; q++) { int t = System.BitConverter.ToUInt16(d, o + 8 + q * 2); nb[k * 8 + q] = t == 0xffff ? -1 : t; }
                Put(at, uj[k] * N + ui[k], k);
                if (uup[k] == 0) continue;
                doors.Add(k);
                for (int q = 0; q < 8; q++) if ((uup[k] >> q & 1) != 0) Put(down, (uj[k] + DJ[q]) * N + ui[k] + DI[q], k);
            }
            foreach (Field f in fields) { f.u = new float[n]; f.nextU = new float[n]; }
            emptyU = new float[n];
            for (int k = 0; k < n; k++) emptyU[k] = float.MaxValue;
        }

        static void Put(Dictionary<int, List<int>> m, int c, int k)
        {
            List<int> l;
            if (!m.TryGetValue(c, out l)) m[c] = l = new List<int>();
            l.Add(k);
        }

        static int Node(int i, int j, float y, float tol)
        {
            List<int> l;
            if (un == 0 || !at.TryGetValue(j * N + i, out l)) return -1;
            int b = -1;
            float bd = tol;
            foreach (int k in l) { float d = Mathf.Abs(uy[k] - y); if (d < bd) { bd = d; b = k; } }
            return b;
        }

        // узел под героем: пол не выше ног, в клетке или рядом (стоит на перилах); выше улицы — только если пол узла ближе, чем сама улица
        static int UnderAt(Vector3 p, int mask)
        {
            if (un == 0) return -1;
            int I = CellI(p.x), J = CellJ(p.z), b = -1;
            bool hi = p.y > Surf;
            float bd = 1e9f;
            for (int r = 0; r <= 3; r++)
            {
                for (int dj = -r; dj <= r; dj++)
                    for (int di = -r; di <= r; di++)
                    {
                        List<int> l;
                        if (Mathf.Max(Mathf.Abs(di), Mathf.Abs(dj)) != r) continue;
                        if (hi && Walk(I + di, J + dj, mask) && p.y + 0.6f + r < bd) { bd = p.y + 0.6f + r; b = -1; }
                        if (!at.TryGetValue((J + dj) * N + I + di, out l)) continue;
                        foreach (int k in l)
                        {
                            if (hi && (ub[k] & mask) == 0) continue;
                            float d = p.y + 0.6f - uy[k];
                            if (d >= 0f && d + r < bd) { bd = d + r; b = k; }
                        }
                    }
                if (b >= 0 && !hi) return b;
            }
            return b;
        }

        // разлив расстояний по узлам метро от уже посчитанных
        static void Flood(Field f)
        {
            float[] u = f.nextU;
            int head = 0, n = 0, cap = line.Length;
            for (int i = 0; i < seeds.Count; i++)
            {
                KeyValuePair<int, float> s = seeds[i];
                if ((ub[s.Key] & f.mask) == 0 || s.Value >= u[s.Key]) continue;
                u[s.Key] = s.Value;
                if (n == cap) { Longer(head); head = 0; cap = line.Length; }
                line[(head + n++) % cap] = s.Key;
            }
            for (int guard = 0; n > 0 && guard < 60000; guard++)
            {
                int k = line[head], a = k * 8;
                if (++head == cap) head = 0;
                n--;
                float v = u[k], y = uy[k];
                for (int e = 0; e < 8; e++)
                {
                    int t = nb[a + e];
                    if (t < 0 || (ub[t] & f.mask) == 0) continue;
                    float dy = uy[t] - y, w = v + price[e] + (dy > 0.9f || dy < -0.9f ? 1.2f : 0f);
                    if (w >= u[t]) continue;
                    u[t] = w;
                    if (n == cap) { Longer(head); head = 0; cap = line.Length; }
                    int z = head + n++;
                    line[z >= cap ? z - cap : z] = t;
                }
            }
        }

        // очередь полна: вдвое длиннее, начало — в начало
        static void Longer(int head)
        {
            var q = new int[line.Length * 2];
            System.Array.Copy(line, head, q, 0, line.Length - head);
            System.Array.Copy(line, 0, q, line.Length - head, head);
            line = q;
        }

        // Оба слоя: герой наверху — сначала улица, потом вниз по лестнице; герой в метро — наоборот. Начало расчёта; улицу дальше считает Step по частям.
        static void Begin(Field f, Vector3 target)
        {
            busy = f;
            f.nextHero = -1;
            System.Array.Copy(empty, f.nextDist, empty.Length);
            for (int i = 0; i < 4; i++) pileN[i] = 0;
            lap = waiting = seedAt = 0;                      // seeds — откуда считать: клетки у героя или выходы лестниц, по возрастанию
            seeds.Clear();
            if (un > 0)
            {
                System.Array.Copy(emptyU, f.nextU, un);
                f.nextHero = UnderAt(target, f.mask);
            }
            int k = f.nextHero;
            if (k < 0)
            {
                // источник: клетка героя или ближайшие проходимые вокруг (герой стоит на постаменте — враги собираются под ним)
                int ci = CellI(target.x), cj = CellJ(target.z);
                bool ok = false;
                for (int rr = 0; rr <= 8 && !ok; rr++)
                    for (int dj = -rr; dj <= rr; dj++)
                        for (int di = -rr; di <= rr; di++)
                        {
                            if (Mathf.Abs(di) != rr && Mathf.Abs(dj) != rr) continue;
                            if (!Cross(ci + di, cj + dj, f.mask)) continue;
                            seeds.Add(new KeyValuePair<int, float>((cj + dj) * N + ci + di, Mathf.Sqrt(di * di + dj * dj) * Cell));
                            ok = true;
                        }
                seeds.Sort(Nearer);
                return;
            }
            seeds.Add(new KeyValuePair<int, float>(k, 0f));
            if ((ub[k] & f.mask) == 0) for (int e = 0; e < 8; e++) { int t = nb[k * 8 + e]; if (t < 0) continue; seeds.Add(new KeyValuePair<int, float>(t, 1f)); for (int g2 = 0; g2 < 8; g2++) { int t2 = nb[t * 8 + g2]; if (t2 >= 0) seeds.Add(new KeyValuePair<int, float>(t2, 2f)); } }
            Flood(f);
            seeds.Clear();
            foreach (int e in doors)
            {
                if (f.nextU[e] == float.MaxValue) continue;
                for (int q = 0; q < 8; q++)
                {
                    if ((uup[e] >> q & 1) == 0) continue;
                    int c = (uj[e] + DJ[q]) * N + ui[e] + DI[q];
                    if ((g[c] & f.mask) != 0) seeds.Add(new KeyValuePair<int, float>(c, f.nextU[e] + price[q]));
                }
            }
            seeds.Sort(Nearer);
        }

        static readonly System.Comparison<KeyValuePair<int, float>> Nearer = (a, b) => a.Value.CompareTo(b.Value);

        static void Drop(Field f, int idx, float d)
        {
            if (d >= f.nextDist[idx]) return;
            f.nextDist[idx] = d;
            int b = (int)(d / Cell) & 3, n = pileN[b];
            int[] p = pile[b];
            if (n == p.Length) { System.Array.Resize(ref p, n * 2); pile[b] = p; }
            p[n] = idx; pileN[b] = n + 1;
            waiting++;
        }

        // Улица: не больше budget клеток за раз. true — поле готово.
        static bool Step(Field f, int budget)
        {
            float[] dist = f.nextDist;
            byte[] way = f.way;
            while (true)
            {
                bool more = seedAt < seeds.Count;
                if (waiting == 0)
                {
                    if (!more) break;
                    lap = Mathf.Max(lap, (int)(seeds[seedAt].Value / Cell));      // пусто до следующей лестницы
                }
                while (more && (int)(seeds[seedAt].Value / Cell) <= lap) { Drop(f, seeds[seedAt].Key, seeds[seedAt].Value); more = ++seedAt < seeds.Count; }
                int b = lap & 3;
                while (pileN[b] > 0)
                {
                    int n = --pileN[b], idx = pile[b][n];
                    waiting--;
                    float k = dist[idx];
                    if ((int)(k / Cell) != lap) continue;          // клетку уже прошли с меньшим числом
                    int w = way[idx];
                    for (int e = 0; w != 0; e++, w >>= 1)
                    {
                        if ((w & 1) == 0) continue;
                        float d = k + price[e];
                        int t = idx + off[e];
                        if (d < dist[t]) Drop(f, t, d);
                    }
                    if (--budget <= 0) return false;
                }
                lap++;
            }
            // улица готова: теперь по лестницам в метро и во все дома — если герой сам наверху, то и в соседние: оттуда к нему дорога вниз и снова вверх
            if (un > 0)
            {
                seeds.Clear();
                foreach (int e in doors)
                    for (int q = 0; q < 8; q++)
                    {
                        if ((uup[e] >> q & 1) == 0) continue;
                        float v = dist[(uj[e] + DJ[q]) * N + ui[e] + DI[q]];
                        if (v < float.MaxValue) seeds.Add(new KeyValuePair<int, float>(e, v + price[q]));
                    }
                Flood(f);
            }
            float[] x = f.dist; f.dist = f.nextDist; f.nextDist = x;
            x = f.u; f.u = f.nextU; f.nextU = x;
            f.hero = f.nextHero; f.valid = true;
            return true;
        }

        /// <summary>Есть ли у врага дорога до героя (по улице и лестницам).</summary>
        public static bool Reach(Vector3 p, int mask)
        {
            if (!Loaded || un == 0) return true;
            Field f = FieldOf(mask);
            if (!f.valid) return true;
            int i = CellI(p.x), j = CellJ(p.z), k = On(p, mask);
            if (k >= 0) return f.u[k] < float.MaxValue;
            for (int dj = -1; dj <= 1; dj++) for (int di = -1; di <= 1; di++) if (Walk(i + di, j + dj, mask) && f.dist[(j + dj) * N + i + di] < float.MaxValue) return true;
            return false;
        }

        static bool LineUnder(Vector3 a, Vector3 b, int mask)
        {
            Vector3 d = b - a; d.y = 0f;
            int c = Mathf.Max(1, Mathf.CeilToInt(d.magnitude / (Cell * 0.4f)));
            float h = a.y;
            int was = -1;
            for (int s = 0; s <= c; s++)
            {
                int i = CellI(a.x + d.x * s / c), j = CellJ(a.z + d.z * s / c), k = Node(i, j, h, 0.8f);
                if (k >= 0 && (ub[k] & mask) != 0)
                {
                    if (was >= 0 && k != was && !Linked(was, k)) return false;
                    h = uy[k]; was = k;
                }
                else if (h > -0.9f && h < 1.05f && Walk(i, j, mask)) { h = 0f; was = -1; }
                else return false;
            }
            return true;
        }

        // между клетками есть проход, а не перила соседнего марша
        static bool Linked(int a, int b)
        {
            for (int e = 0; e < 8; e++) if (nb[a * 8 + e] == b) return true;
            return false;
        }

        // дорога, если враг или герой не на улице: спускаемся по расстояниям через оба слоя
        static Vector3 SteerUnder(Vector3 from, Vector3 target, int mask, out float pathLen)
        {
            Vector3 direct = target - from; direct.y = 0f;
            float l = direct.magnitude;
            pathLen = l;
            Vector3 res = l > 0.001f ? direct / l : Vector3.zero;
            Field f = FieldOf(mask);
            if (!f.valid || (Mathf.Abs(target.y - from.y) < 1.4f && LineUnder(from, target, mask))) return res;
            float[] u = f.u, d = f.dist;
            int I = CellI(from.x), J = CellJ(from.z), k = On(from, mask), c = k < 0 ? J * N + I : -1;
            if (k < 0 && !Walk(I, J, mask)) return res;
            Vector3 aim = from;
            bool got = false;
            for (int s = 0; s < 8; s++)
            {
                float bd = k >= 0 ? u[k] : d[c];
                int bk = -1, bc = -1;
                if (bd == float.MaxValue) { if (s == 0) { pathLen = 1e9f; return Vector3.zero; } break; }
                if (s == 0) pathLen = bd;
                if (k >= 0)
                {
                    for (int e = 0; e < 8; e++)
                    {
                        int t = nb[k * 8 + e];
                        if (t >= 0 && u[t] < bd) { bd = u[t]; bk = t; bc = -1; }
                        if ((uup[k] >> e & 1) == 0) continue;
                        int q = (uj[k] + DJ[e]) * N + ui[k] + DI[e];
                        if (d[q] < bd) { bd = d[q]; bc = q; bk = -1; }
                    }
                }
                else
                {
                    int i = c % N, j = c / N;
                    for (int dj = -1; dj <= 1; dj++)
                        for (int di = -1; di <= 1; di++)
                        {
                            int a = i + di, b = j + dj;
                            if (a < 0 || b < 0 || a >= N || b >= N) continue;
                            if (d[b * N + a] < bd) { bd = d[b * N + a]; bc = b * N + a; bk = -1; }
                        }
                    List<int> ls;
                    if (down.TryGetValue(c, out ls)) foreach (int t in ls) if (u[t] < bd) { bd = u[t]; bk = t; bc = -1; }
                }
                if (bk < 0 && bc < 0) break;
                Vector3 w = bk >= 0 ? Center(ui[bk], uj[bk]) : Center(bc % N, bc / N);
                if (s < 1 || LineUnder(from, w, mask)) { aim = w; got = true; } else break;
                k = bk; c = bc;
            }
            if (!got) return res;
            Vector3 v = aim - from; v.y = 0f;
            float m = v.magnitude;
            return m > 0.001f ? v / m : res;
        }

        /// <summary>Проходима ли прямая a→b по земле для этого размера (проверка каждые полметра).</summary>
        public static bool LineWalkable(Vector3 a, Vector3 b, int mask)
        {
            if (!Loaded) return true;
            if (un > 0 && (a.y < -0.3f || a.y > 0.9f || !Walk(CellI(a.x), CellJ(a.z), mask))) return LineUnder(a, b, mask);
            Vector3 d = b - a; d.y = 0f;
            float len = d.magnitude;
            int steps = Mathf.Max(1, Mathf.CeilToInt(len / (Cell * 0.5f)));
            for (int s = 0; s <= steps; s++)
            {
                float k = s / (float)steps;
                if (!Walk(CellI(a.x + d.x * k), CellJ(a.z + d.z * k), mask)) return false;
            }
            return true;
        }

        /// <summary>Ближайшая проходимая клетка (поиск по кольцам до радиуса r).</summary>
        public static bool Nearest(Vector3 p, int mask, int r, out Vector3 found)
        {
            found = p;
            if (!Loaded) return true;
            int ci = CellI(p.x), cj = CellJ(p.z);
            if (Walk(ci, cj, mask)) { found = Center(ci, cj); return true; }
            for (int rr = 1; rr <= r; rr++)
            {
                float best = float.MaxValue; bool ok = false;
                for (int dj = -rr; dj <= rr; dj++)
                    for (int di = -rr; di <= rr; di++)
                    {
                        if (Mathf.Abs(di) != rr && Mathf.Abs(dj) != rr) continue;
                        if (!Walk(ci + di, cj + dj, mask)) continue;
                        Vector3 c = Center(ci + di, cj + dj);
                        float dd = (c.x - p.x) * (c.x - p.x) + (c.z - p.z) * (c.z - p.z);
                        if (dd < best) { best = dd; found = c; ok = true; }
                    }
                if (ok) return true;
            }
            return false;
        }

        static Field FieldOf(int mask)
        {
            for (int i = 0; i < fields.Length; i++) if (fields[i].mask == mask) return fields[i];
            return fields[0];
        }

        /// <summary>Каждые 0,1 с начинает пересчёт одного из трёх полей (каждое — раз в 0,3 с) и считает его частями, по кадрам.</summary>
        public static void Tick(Vector3 target, float dt)
        {
            if (!Loaded) return;
            timer -= dt;
            goal = target;
            if (busy != null)
            {
                if (!Step(busy, timer <= 0f ? int.MaxValue : PerFrame)) return;      // пора начинать следующее — это доделываем разом
                busy = null;
            }
            if (timer > 0f) return;
            timer = 0.1f;
            Begin(fields[nextField], target);
            nextField = (nextField + 1) % fields.Length;
            if (Step(busy, PerFrame)) busy = null;
        }

        /// <summary>
        /// Куда идти из точки from к герою (единичный вектор по земле). pathLen — длина пути по сетке (или по прямой).
        /// Если прямая к цели свободна — идём по прямой; иначе — к самой дальней видимой клетке вдоль убывания поля.
        /// </summary>
        public static Vector3 Steer(Vector3 from, Vector3 target, int mask, out float pathLen)
        {
            Vector3 direct = target - from; direct.y = 0f;
            pathLen = direct.magnitude;
            if (!Loaded) return pathLen > 0.001f ? direct / pathLen : Vector3.zero;
            if (un > 0 && (from.y < Surf || High(mask) || On(from, mask) >= 0)) return SteerUnder(from, target, mask, out pathLen);
            Field f = FieldOf(mask);
            int ci = CellI(from.x), cj = CellJ(from.z);
            if (!f.valid || !Walk(ci, cj, mask) || LineWalkable(from, target, mask))
                return pathLen > 0.001f ? direct / pathLen : Vector3.zero;
            float here = f.dist[cj * N + ci];
            if (here == float.MaxValue) return pathLen > 0.001f ? direct / pathLen : Vector3.zero;
            pathLen = here;
            // спускаемся по полю до 10 шагов и берём самую дальнюю клетку, до которой видно напрямую
            int i = ci, j = cj;
            Vector3 aim = Center(ci, cj);
            for (int step = 0; step < 10; step++)
            {
                int bi = i, bj = j; float bd = f.dist[j * N + i];
                for (int dj = -1; dj <= 1; dj++)
                    for (int di = -1; di <= 1; di++)
                    {
                        int ni = i + di, nj = j + dj;
                        if (ni < 0 || nj < 0 || ni >= N || nj >= N) continue;
                        float nd = f.dist[nj * N + ni];
                        if (nd < bd) { bd = nd; bi = ni; bj = nj; }
                    }
                if (bi == i && bj == j) break;
                i = bi; j = bj;
                Vector3 c = Center(i, j);
                if (step < 1 || LineWalkable(from, c, mask)) aim = c;
                else break;
            }
            Vector3 d = aim - from; d.y = 0f;
            float l = d.magnitude;
            return l > 0.001f ? d / l : (pathLen > 0.001f ? direct / direct.magnitude : Vector3.zero);
        }

        /// <summary>Случайная проходимая точка в кольце [r0, r1] вокруг центра (для отхода, обхода, появления).</summary>
        public static bool RandomAround(Vector3 center, float r0, float r1, int mask, out Vector3 p)
        {
            for (int t = 0; t < 24; t++)
            {
                float a = Random.value * Mathf.PI * 2f, r = Mathf.Lerp(r0, r1, Random.value);
                p = center + new Vector3(Mathf.Cos(a) * r, 0f, Mathf.Sin(a) * r);
                if (WalkAt(p, mask)) return true;
            }
            p = center;
            return false;
        }
    }
}
