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
            public float[] dist;
            public bool valid;
            public int hero = -1;                 // узел под героем, −1 — он на улице
        }

        static readonly Field[] fields = { new Field { mask = Small }, new Field { mask = Big }, new Field { mask = Huge } };
        static int nextField;
        static float timer;
        static Vector3 goal;

        // куча для Дейкстры
        static int[] heapIdx;
        static float[] heapKey;
        static int heapN;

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
            for (int i = 0; i < fields.Length; i++) { fields[i].dist = new float[N * N]; fields[i].valid = false; }
            heapIdx = new int[N * N * 4];
            heapKey = new float[N * N * 4];
            Loaded = true;
            LoadUnder();
            return true;
        }

        public static bool Walk(int i, int j, int mask)
        {
            if (!Loaded) return true;
            if (i < 0 || j < 0 || i >= N || j >= N) return false;
            return (g[j * N + i] & mask) != 0;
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
        static readonly Dictionary<int, float[]> ud = new Dictionary<int, float[]>();
        static readonly Queue<int> queue = new Queue<int>();
        static readonly List<KeyValuePair<int, float>> seeds = new List<KeyValuePair<int, float>>();

        static void LoadUnder()
        {
            un = 0; at.Clear(); down.Clear(); doors.Clear(); ud.Clear();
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
            foreach (Field f in fields) ud[f.mask] = new float[n];
        }

        static void Put(Dictionary<int, List<int>> m, int c, int k)
        {
            List<int> l;
            if (!m.TryGetValue(c, out l)) m[c] = l = new List<int>();
            l.Add(k);
        }

        static float Cost(int q) { return (q < 4 ? 1f : 1.41421356f) * Cell; }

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
        static void Flood(int mask)
        {
            float[] u = ud[mask];
            queue.Clear();
            foreach (var s in seeds) if ((ub[s.Key] & mask) != 0 && s.Value < u[s.Key]) { u[s.Key] = s.Value; queue.Enqueue(s.Key); }
            for (int guard = 0; queue.Count > 0 && guard < 60000; guard++)
            {
                int k = queue.Dequeue();
                float v = u[k];
                for (int e = 0; e < 8; e++)
                {
                    int t = nb[k * 8 + e];
                    if (t < 0 || (ub[t] & mask) == 0) continue;
                    float w = v + Cost(e) + (Mathf.Abs(uy[t] - uy[k]) > 0.9f ? 1.2f : 0f);
                    if (w < u[t]) { u[t] = w; queue.Enqueue(t); }
                }
            }
        }

        // оба слоя: герой наверху — сначала улица, потом вниз по лестнице; герой в метро — наоборот
        static void BuildAll(Field f, Vector3 target)
        {
            f.hero = -1;
            if (un == 0) { Build(f, target, null); return; }
            float[] u = ud[f.mask];
            for (int i = 0; i < un; i++) u[i] = float.MaxValue;
            seeds.Clear();
            int k = f.hero = UnderAt(target, f.mask);
            if (k < 0)
            {
                Build(f, target, null);
                foreach (int e in doors)
                    for (int q = 0; q < 8; q++)
                    {
                        if ((uup[e] >> q & 1) == 0) continue;
                        float v = f.dist[(uj[e] + DJ[q]) * N + ui[e] + DI[q]];
                        if (v < float.MaxValue) seeds.Add(new KeyValuePair<int, float>(e, v + Cost(q)));
                    }
                Flood(f.mask);
                return;
            }
            seeds.Add(new KeyValuePair<int, float>(k, 0f));
            if ((ub[k] & f.mask) == 0) for (int e = 0; e < 8; e++) { int t = nb[k * 8 + e]; if (t < 0) continue; seeds.Add(new KeyValuePair<int, float>(t, 1f)); for (int g2 = 0; g2 < 8; g2++) { int t2 = nb[t * 8 + g2]; if (t2 >= 0) seeds.Add(new KeyValuePair<int, float>(t2, 2f)); } }
            Flood(f.mask);
            seeds.Clear();
            foreach (int e in doors)
            {
                if (u[e] == float.MaxValue) continue;
                for (int q = 0; q < 8; q++)
                {
                    if ((uup[e] >> q & 1) == 0) continue;
                    int c = (uj[e] + DJ[q]) * N + ui[e] + DI[q];
                    if ((g[c] & f.mask) != 0) seeds.Add(new KeyValuePair<int, float>(c, u[e] + Cost(q)));
                }
            }
            Build(f, target, seeds);
        }

        /// <summary>Есть ли у врага дорога до героя (по улице и лестницам).</summary>
        public static bool Reach(Vector3 p, int mask)
        {
            if (!Loaded || un == 0) return true;
            Field f = FieldOf(mask);
            if (!f.valid) return true;
            int i = CellI(p.x), j = CellJ(p.z), k = On(p, mask);
            if (k >= 0) return ud[f.mask][k] < float.MaxValue;
            for (int dj = -1; dj <= 1; dj++) for (int di = -1; di <= 1; di++) if (Walk(i + di, j + dj, mask) && f.dist[(j + dj) * N + i + di] < float.MaxValue) return true;
            return false;
        }

        static bool LineUnder(Vector3 a, Vector3 b, int mask)
        {
            Vector3 d = b - a; d.y = 0f;
            int c = Mathf.Max(1, Mathf.CeilToInt(d.magnitude / (Cell * 0.4f)));
            float h = a.y;
            for (int s = 0; s <= c; s++)
            {
                int i = CellI(a.x + d.x * s / c), j = CellJ(a.z + d.z * s / c), k = Node(i, j, h, 0.8f);
                if (k >= 0 && (ub[k] & mask) != 0) h = uy[k];
                else if (h > -0.9f && h < 1.05f && Walk(i, j, mask)) h = 0f;
                else return false;
            }
            return true;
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
            float[] u = ud[f.mask], d = f.dist;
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

        /// <summary>Каждые 0.1 с пересчитывает одно из трёх полей (каждое — раз в 0.3 с).</summary>
        public static void Tick(Vector3 target, float dt)
        {
            if (!Loaded) return;
            timer -= dt;
            goal = target;
            if (timer > 0f) return;
            timer = 0.1f;
            BuildAll(fields[nextField], target);
            nextField = (nextField + 1) % fields.Length;
        }


        static void Push(int idx, float key)
        {
            if (heapN >= heapIdx.Length) return;
            int i = heapN++;
            heapIdx[i] = idx; heapKey[i] = key;
            while (i > 0)
            {
                int p = (i - 1) >> 1;
                if (heapKey[p] <= heapKey[i]) break;
                int ti = heapIdx[p]; heapIdx[p] = heapIdx[i]; heapIdx[i] = ti;
                float tk = heapKey[p]; heapKey[p] = heapKey[i]; heapKey[i] = tk;
                i = p;
            }
        }

        static int Pop(out float key)
        {
            int top = heapIdx[0]; key = heapKey[0];
            heapN--;
            if (heapN > 0)
            {
                heapIdx[0] = heapIdx[heapN]; heapKey[0] = heapKey[heapN];
                int i = 0;
                while (true)
                {
                    int l = i * 2 + 1, r = l + 1, m = i;
                    if (l < heapN && heapKey[l] < heapKey[m]) m = l;
                    if (r < heapN && heapKey[r] < heapKey[m]) m = r;
                    if (m == i) break;
                    int ti = heapIdx[m]; heapIdx[m] = heapIdx[i]; heapIdx[i] = ti;
                    float tk = heapKey[m]; heapKey[m] = heapKey[i]; heapKey[i] = tk;
                    i = m;
                }
            }
            return top;
        }

        // from — откуда считать, если герой в метро: выходы лестниц и сколько от них до героя
        static void Build(Field f, Vector3 target, List<KeyValuePair<int, float>> from)
        {
            float[] dist = f.dist;
            int mask = f.mask;
            for (int i = 0; i < dist.Length; i++) dist[i] = float.MaxValue;
            heapN = 0;
            // источник: клетка героя или ближайшие проходимые вокруг (герой стоит на постаменте — враги собираются под ним)
            int ci = CellI(target.x), cj = CellJ(target.z);
            bool seeded = from != null;
            if (from != null) foreach (var s in from) if (s.Value < dist[s.Key]) { dist[s.Key] = s.Value; Push(s.Key, s.Value); }
            for (int rr = 0; rr <= 8 && !seeded; rr++)
                for (int dj = -rr; dj <= rr; dj++)
                    for (int di = -rr; di <= rr; di++)
                    {
                        if (Mathf.Abs(di) != rr && Mathf.Abs(dj) != rr) continue;
                        int i = ci + di, j = cj + dj;
                        if (!Walk(i, j, mask)) continue;
                        float d0 = Mathf.Sqrt(di * di + dj * dj) * Cell;
                        int idx = j * N + i;
                        if (d0 < dist[idx]) { dist[idx] = d0; Push(idx, d0); seeded = true; }
                    }
            const float D = 1.41421356f;
            while (heapN > 0)
            {
                float k;
                int idx = Pop(out k);
                if (k > dist[idx]) continue;
                int i = idx % N, j = idx / N;
                for (int dj = -1; dj <= 1; dj++)
                    for (int di = -1; di <= 1; di++)
                    {
                        if (di == 0 && dj == 0) continue;
                        int ni = i + di, nj = j + dj;
                        if (!Walk(ni, nj, mask)) continue;
                        if (di != 0 && dj != 0 && (!Walk(i + di, j, mask) || !Walk(i, j + dj, mask))) continue;   // углы не срезаем
                        float nd = k + (di != 0 && dj != 0 ? D : 1f) * Cell;
                        int nidx = nj * N + ni;
                        if (nd < dist[nidx]) { dist[nidx] = nd; Push(nidx, nd); }
                    }
            }
            f.valid = true;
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
