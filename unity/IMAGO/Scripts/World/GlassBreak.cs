using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Как бьётся стекло: кусками по трещинам. Узоры разлома — Resources/Arena/arena_frac.bytes; здесь только правила, рисует CityFrac. Перенос js/game/shatter.js.
    /// Обычное стекло: первая пуля — дырка и трещины, дальше куски вываливаются один за другим, в раме остаются острые края. Закалённое (бока машин): всё сразу
    /// сетью кубиков и осыпается. Многослойное (лобовые, кабина челнока): паутина, держится долго. Координаты куска — метры в плоскости стекла от его середины.
    /// </summary>
    public class GlassBreak
    {
        public const int Plain = 0, Sheet = 1, Dice = 2;
        public const float NomW = 1.2f, NomH = 1.6f;                  // для какой рамы сделаны заготовки давно разбитых окон

        /// <summary>Кусок узора: углы (доли радиуса), соседи и длина общей стороны.</summary>
        public class Part { public Vector2[] P; public int[] N; public float[] L; }
        public class Pattern { public int kind; public Part[] cells; }
        /// <summary>Чем ударили: куда, как сильно, куда попали. mode: 0 — пуля, 1 — тяжёлое, 2 — тело, 3 — взрыв, 4 — просто больше не за что держаться.</summary>
        public class How { public bool aimed; public Vector3 dir; public float force, x, y; public int mode; }
        /// <summary>Сторона куска: угол наружу, расстояние от середины, кто за ней (−1 — рама).</summary>
        public class Side { public float a, h; public int who; public bool open; }
        /// <summary>Кусок: P — x, y в метрах и место в узоре; st: 0 держится, 1 вот-вот отвалится, 2 отвалился.</summary>
        public class Cell
        {
            public int i, st, at = -1;
            public Vector4[] P;
            public int[] nb;
            public float[] nl;
            public float t, A, r, f, fb, ft;
            public Vector2 c;
            public How how;
            public Side[] sides;
        }

        public CityWindows.Pane p;
        public int type, pat;
        public float x, y, rot, R, dmg, now, f0, t0, lim, spd = 1f;
        public int mir = 1, flip = 1, left, whole;
        public bool fell, fresh, loose;
        public Vector2 up;
        public Cell[] cells;
        public readonly List<Cell> wait = new List<Cell>();
        System.Func<float> rnd;

        // ---------------------------------------------------------------- узоры

        public static Pattern[] Parse(byte[] b)
        {
            int n = System.BitConverter.ToInt32(b, 4), o = 8;
            var res = new Pattern[n];
            for (int k = 0; k < n; k++)
            {
                int m = b[o + 1];
                var q = new Pattern { kind = b[o], cells = new Part[m] };
                o += 4;
                for (int i = 0; i < m; i++)
                {
                    int a = b[o], c = b[o + 1];
                    o += 2;
                    var s = new Part { P = new Vector2[a], N = new int[c], L = new float[c] };
                    for (int j = 0; j < a; j++) { s.P[j] = new Vector2(System.BitConverter.ToInt16(b, o) / 28000f, System.BitConverter.ToInt16(b, o + 2) / 28000f); o += 4; }
                    for (int j = 0; j < c; j++) { s.N[j] = b[o]; s.L[j] = b[o + 1] / 200f; o += 2; }
                    q.cells[i] = s;
                }
                res[k] = q;
            }
            return res;
        }

        /// <summary>Какое это стекло: у машин стоячие стёкла закалённые, наклонные — многослойные; кабина челнока — многослойная.</summary>
        public static int TypeOf(CityWindows.Pane p) { return !p.clear || p.kind == 0 ? Plain : p.kind == 1 && Mathf.Abs(p.n.y) < 0.5f ? Dice : Sheet; }

        static Vector2[] Corners(CityWindows.Pane p) { return p.e != null ? p.e : new[] { new Vector2(-p.w / 2f, -p.h / 2f), new Vector2(-p.w / 2f, p.h / 2f), new Vector2(p.w / 2f, p.h / 2f), new Vector2(p.w / 2f, -p.h / 2f) }; }

        /// <summary>Углы рамы в плоскости стекла, против часовой, если смотреть снаружи.</summary>
        static Vector2[] Frame(CityWindows.Pane p)
        {
            Vector2[] e = Corners(p);
            float s = (e[1].x - e[0].x) * (e[2].y - e[0].y) - (e[1].y - e[0].y) * (e[2].x - e[0].x);
            return s > 0f ? e : new[] { e[3], e[2], e[1], e[0] };
        }

        // обрезать многоугольник рамой; у точек с собой место в узоре
        static List<Vector4> Clip(List<Vector4> P, Vector2[] Q)
        {
            for (int i = 0; i < 4 && P.Count > 0; i++)
            {
                Vector2 a = Q[i], b = Q[(i + 1) % 4], d = b - a;
                float l = Mathf.Max(1e-6f, d.magnitude);
                var res = new List<Vector4>(P.Count + 2);
                for (int j = 0; j < P.Count; j++)
                {
                    Vector4 u = P[j], v = P[(j + 1) % P.Count];
                    float du = (d.x * (u.y - a.y) - d.y * (u.x - a.x)) / l, dv = (d.x * (v.y - a.y) - d.y * (v.x - a.x)) / l;
                    if (du >= -1e-5f) res.Add(u);
                    if ((du > 1e-5f && dv < -1e-5f) || (du < -1e-5f && dv > 1e-5f)) res.Add(u + (v - u) * (du / (du - dv)));
                }
                P = res;
            }
            return P;
        }

        static void Measure(Cell c)
        {
            float A = 0f, x = 0f, y = 0f;
            int n = c.P.Length;
            for (int i = 0; i < n; i++)
            {
                Vector4 u = c.P[i], v = c.P[(i + 1) % n];
                float k = u.x * v.y - v.x * u.y;
                A += k; x += (u.x + v.x) * k; y += (u.y + v.y) * k;
            }
            c.A = Mathf.Abs(A) / 2f;
            c.c = c.A > 1e-7f ? new Vector2(x / A / 3f, y / A / 3f) : new Vector2(c.P[0].x, c.P[0].y);
        }

        // сколько сторон куска лежит на раме: всего, снизу, сверху
        static void Touch(Cell c, Vector2[] Q, Vector2 up)
        {
            c.f = c.fb = c.ft = 0f;
            int n = c.P.Length;
            for (int i = 0; i < 4; i++)
            {
                Vector2 a = Q[i], d = Q[(i + 1) % 4] - a;
                float l = Mathf.Max(1e-6f, d.magnitude), side = (d.y * up.x - d.x * up.y) / l;
                for (int j = 0; j < n; j++)
                {
                    Vector4 u = c.P[j], v = c.P[(j + 1) % n];
                    if (Mathf.Abs(d.x * (u.y - a.y) - d.y * (u.x - a.x)) / l >= 2e-3f || Mathf.Abs(d.x * (v.y - a.y) - d.y * (v.x - a.x)) / l >= 2e-3f) continue;
                    float m = new Vector2(v.x - u.x, v.y - u.y).magnitude;
                    c.f += m;
                    if (side < -0.5f) c.fb += m; else if (side > 0.5f) c.ft += m;
                }
            }
        }

        static bool Inside(Vector4[] P, float x, float y)
        {
            bool r = false;
            for (int i = 0, j = P.Length - 1; i < P.Length; j = i++)
                if ((P[i].y > y) != (P[j].y > y) && x < (P[j].x - P[i].x) * (y - P[i].y) / (P[j].y - P[i].y) + P[i].x) r = !r;
            return r;
        }

        // ---------------------------------------------------------------- разлом

        static float Any() { return Random.value; }

        GlassBreak() { rnd = Any; }

        /// <summary>Разлом одного стекла: удар в (x, y).</summary>
        public GlassBreak(CityWindows.Pane p, Pattern[] pats, int type, float x, float y, System.Func<float> rnd = null)
        {
            this.p = p; this.type = type; this.x = x; this.y = y; this.rnd = rnd;
            if (rnd == null) this.rnd = Any;
            pat = type == Plain ? Mathf.Min(3, (int)(this.rnd() * 4f)) : type == Sheet ? 4 : 5;
            rot = this.rnd() * Mathf.PI * 2f; mir = this.rnd() < 0.5f ? -1 : 1;
            Vector2[] Q = Frame(p);
            float cs = Mathf.Cos(rot), sn = Mathf.Sin(rot);
            foreach (Vector2 q in Q) R = Mathf.Max(R, (q - new Vector2(x, y)).magnitude);
            R *= 1.01f; up = new Vector2(p.u.y, p.v.y);
            Part[] S = pats[pat].cells;
            cells = new Cell[S.Length];
            for (int i = 0; i < S.Length; i++)
            {
                Part s = S[i];
                var P = new List<Vector4>(s.P.Length);
                for (int j = 0; j < s.P.Length; j++) { float a = s.P[j].x, b = s.P[j].y, m = a * mir; P.Add(new Vector4(x + R * (m * cs - b * sn), y + R * (m * sn + b * cs), a, b)); }
                if (mir < 0) P.Reverse();
                P = Clip(P, Q);
                if (P.Count < 3) continue;
                var c = new Cell { i = i, P = P.ToArray(), nb = s.N, nl = s.L };
                Measure(c);
                if (c.A < 6e-5f) continue;
                Touch(c, Q, up);
                c.r = (c.c - new Vector2(x, y)).magnitude / R;
                cells[i] = c; left++;
            }
            whole = left;
        }

        /// <summary>Докуда уже дошли трещины, в долях R.</summary>
        public float Front() { return Mathf.Min(lim, f0 + (now - t0) * spd); }
        void Grow(float to, float speed) { f0 = Front(); t0 = now; lim = Mathf.Max(lim, to); spd = speed; fresh = true; }
        public Cell At(float px, float py) { foreach (Cell c in cells) if (c != null && c.st < 2 && Inside(c.P, px, py)) return c; return null; }

        void Drop(Cell c, float delay, How how)
        {
            if (c.st == 2) return;
            float t = now + delay;
            if (c.st == 1) { if (t < c.t) { c.t = t; c.how = how; } return; }
            c.st = 1; c.t = t; c.how = how; wait.Add(c);
        }

        // остаётся ли кусок в раме, когда всё стекло посыпалось
        bool Holds(Cell c, float k)
        {
            if (c.f < 0.012f) return false;
            float w = c.f / Mathf.Sqrt(c.A + 1e-4f), big = 1f / (1f + c.A * 5f), b = c.fb > c.f * 0.4f ? 0.62f : c.ft > c.f * 0.4f ? 0.20f : 0.36f;
            return rnd() < b * Mathf.Min(1.4f, w) * big * k;
        }

        /// <summary>Всё стекло сыплется: волной от места удара, верхние куски — позже, как гильотина.</summary>
        bool Fall(float px, float py, How how, float quick)
        {
            if (fell) return false;
            fell = true;
            Grow(1.4f, type == Plain ? 5.5f : 8f);
            foreach (Cell c in cells)
            {
                if (c == null || c.st != 0) continue;
                if (type == Sheet ? rnd() < 0.35f && c.f > 0f : Holds(c, type == Dice ? 0.55f : 1f)) continue;
                float d = (c.c - new Vector2(px, py)).magnitude;
                bool hang = c.ft > 0.05f && rnd() < 0.30f;
                float a = rnd(), late = type == Dice ? 0.10f + d * 0.28f + 0.38f * a * rnd() : 0.03f + d * 0.26f + 0.62f * Mathf.Pow(a, 2.2f);
                Drop(c, quick * late + (hang ? 0.5f + 2.1f * rnd() : 0f), how);
            }
            return true;
        }

        /// <summary>Удар в точку. Возвращает 0 — мимо (там уже дыра), 1 — задело, 2 — всё посыпалось. small — лежачее окно под ногами: пробоина и трещины, но не провал.</summary>
        public int Hit(float px, float py, Vector3 dir, float force, int mode, bool small)
        {
            bool first = dmg == 0f;
            var how = new How { aimed = true, dir = dir, force = force, mode = mode, x = px, y = py };
            float rad = mode == 3 ? 1.5f * force : mode == 2 ? 0.55f : mode == 1 ? 0.17f : 0.035f + 0.035f * force;
            var near = new List<Cell>();
            Cell on = At(px, py);
            foreach (Cell c in cells) if (c != null && c.st < 2 && (c == on || (c.c - new Vector2(px, py)).magnitude - Mathf.Sqrt(c.A) * 0.45f < rad)) near.Add(c);
            if (on == null && (mode < 2 || near.Count == 0)) return 0;
            dmg += force * (mode == 0 ? 1f : mode == 1 ? 2.2f : 4f);
            if (small)
            {
                Grow(0.20f + 0.05f * dmg, 4f);
                foreach (Cell c in near) if (c.r < 0.07f) Drop(c, 0.02f * rnd(), how);
                return 1;
            }
            foreach (Cell c in near) if (type != Sheet || mode > 1 || c.r < 0.045f || c.A < 0.004f) Drop(c, 0.015f * rnd() + (mode == 3 ? c.r * 0.03f : 0f), how);
            if (type == Dice) { if (first || !fell) Fall(px, py, how, 1f); return first ? 2 : 1; }
            float to = type == Sheet ? 0.34f + 0.16f * dmg : 0.50f + 0.30f * dmg;
            if (to > lim) Grow(to, first ? 6f : 4f);
            if (dmg > (type == Sheet ? 9f : 2.1f)) return Fall(px, py, how, mode > 1 ? 0.55f : 1f) ? 2 : 1;
            if (type == Plain) foreach (Cell c in cells) if (c != null && c.st == 0 && c.r > 0.03f && c.r < 0.42f && rnd() < 0.16f * force * (first ? 0.7f : 1.5f)) Drop(c, 0.10f + 0.9f * rnd(), how);
            return 1;
        }

        // куски, которые больше ни за что не держатся
        void Support()
        {
            var ok = new bool[cells.Length];
            var q = new Stack<Cell>();
            foreach (Cell c in cells) if (c != null && c.st == 0 && c.f > 0.02f) { ok[c.i] = true; q.Push(c); }
            while (q.Count > 0)
            {
                Cell c = q.Pop();
                for (int k = 0; k < c.nb.Length; k++)
                {
                    Cell d = cells[c.nb[k]];
                    if (d != null && d.st == 0 && !ok[d.i] && c.nl[k] * R > 0.015f) { ok[d.i] = true; q.Push(d); }
                }
            }
            foreach (Cell c in cells) if (c != null && c.st == 0 && !ok[c.i]) Drop(c, 0.02f + 0.30f * rnd(), new How { mode = 4, x = x, y = y });
        }

        /// <summary>Шаг времени; out(c) — кусок отвалился. Возвращает false, когда больше ничего не происходит.</summary>
        public bool Tick(float dt, System.Action<GlassBreak, Cell> gone)
        {
            now += dt;
            float F = Front();
            for (int i = wait.Count - 1; i >= 0; i--)
            {
                Cell c = wait[i];
                if (c.t > now || (c.r > F + 0.02f && c.r < lim)) continue;
                wait.RemoveAt(i);
                c.st = 2; left--; loose = true;
                gone(this, c);
            }
            if (loose) { loose = false; Support(); }
            return wait.Count > 0 || F < lim;
        }

        // ---------------------------------------------------------------- давно разбитые

        // давно разбитое окно: осталось то, что держится в раме
        void Old()
        {
            lim = f0 = 1.4f; dmg = 9f; fell = true;
            foreach (Cell c in cells) if (c != null && !Holds(c, 1.25f)) { c.st = 2; left--; }
            for (; ; )
            {
                Support();
                if (wait.Count == 0) break;
                foreach (Cell c in wait) { c.st = 2; left--; }
                wait.Clear();
            }
        }

        // треснуло, но стоит
        void Web(float to)
        {
            lim = f0 = to; dmg = 0.9f;
            foreach (Cell c in cells) if (c != null && c.r < 0.045f && type == Plain && rnd() < 0.6f) { c.st = 2; left--; }
        }

        class Seeded
        {
            int s;
            public Seeded(int s) { this.s = s; }
            static int Mul(int a, int b) { return unchecked(a * b); }
            static int Shr(int a, int k) { return unchecked((int)((uint)a >> k)); }
            public float Next()
            {
                s = unchecked(s + 0x6D2B79F5);
                int t = Mul(s ^ Shr(s, 15), 1 | s);
                t = unchecked(t + Mul(t ^ Shr(t, 7), 61 | t)) ^ t;
                return (float)((uint)(t ^ Shr(t, 14)) / 4294967296.0);
            }
        }

        /// <summary>Заготовки разбитых с самого начала окон: по нескольку на вид стекла, для рамы Nom; на своё окно ложатся растянутыми.</summary>
        public class Sets { public GlassBreak[][] old, web; }

        static GlassBreak One(Pattern[] pats, int T, int k, bool web)
        {
            var r = new Seeded(1000 + T * 100 + k * 7 + (web ? 50 : 0));
            var Q = new CityWindows.Pane { w = NomW, h = NomH, u = Vector3.right, v = Vector3.up };
            float a = (r.Next() - 0.5f) * 0.5f, c = (r.Next() - 0.5f) * 0.7f;
            var b = new GlassBreak(Q, pats, T, a, c, r.Next);
            if (web) b.Web(0.55f + 0.4f * r.Next()); else b.Old();
            return b;
        }

        public static Sets Make(Pattern[] pats)
        {
            var s = new Sets { old = new GlassBreak[3][], web = new GlassBreak[2][] };
            for (int T = 0; T < 3; T++) { s.old[T] = new GlassBreak[4]; for (int k = 0; k < 4; k++) s.old[T][k] = One(pats, T, k, false); }
            for (int T = 0; T < 2; T++) { s.web[T] = new GlassBreak[3]; for (int k = 0; k < 3; k++) s.web[T][k] = One(pats, T, k, true); }
            return s;
        }

        /// <summary>Какая заготовка у стекла p и отражена ли она.</summary>
        public static GlassBreak SetOf(CityWindows.Pane p, Sets sets, out int flip)
        {
            int T = TypeOf(p);
            uint h = (uint)(p.id * 2654435761L);
            bool web = p.clear && p.st == 2;
            GlassBreak[] L = web ? sets.web[T == Dice ? 1 : T] : sets.old[T];
            flip = (h >> 8 & 1) != 0 ? -1 : 1;
            return L[h % (uint)L.Length];
        }

        /// <summary>Заготовка → настоящий разлом этого стекла, чтобы по нему можно было стрелять дальше.</summary>
        public static GlassBreak FromSet(CityWindows.Pane p, Sets sets)
        {
            int flip;
            GlassBreak b = SetOf(p, sets, out flip);
            Vector2[] e = Corners(p), Q = Frame(p);
            var n = new GlassBreak { p = p, type = b.type, pat = b.pat, rot = b.rot, mir = b.mir * flip, flip = flip, up = new Vector2(p.u.y, p.v.y), dmg = b.dmg, f0 = b.f0, lim = b.lim, fell = b.fell, left = b.left, whole = b.whole, R = b.R * Mathf.Sqrt(p.w * p.h / NomW / NomH) };
            Vector2 at = Put(e, flip, b.x, b.y);
            n.x = at.x; n.y = at.y;
            n.cells = new Cell[b.cells.Length];
            for (int i = 0; i < b.cells.Length; i++)
            {
                Cell c = b.cells[i];
                if (c == null) continue;
                var q = new Cell { i = c.i, P = new Vector4[c.P.Length], nb = c.nb, nl = c.nl, st = c.st, r = c.r };
                for (int j = 0; j < c.P.Length; j++) { Vector2 s = Put(e, flip, c.P[j].x, c.P[j].y); q.P[j] = new Vector4(s.x, s.y, c.P[j].z, c.P[j].w); }
                Measure(q); Touch(q, Q, n.up);
                n.cells[i] = q;
            }
            return n;
        }

        static Vector2 Put(Vector2[] e, int flip, float x, float y)
        {
            float s = Mathf.Clamp01(0.5f + flip * x / NomW), t = Mathf.Clamp01(0.5f + y / NomH);
            return (e[0] * (1f - s) + e[3] * s) * (1f - t) + (e[1] * (1f - s) + e[2] * s) * t;
        }

        /// <summary>Стороны куска: угол наружу, расстояние от середины, кто за ней.</summary>
        public Side[] Sides(Cell c)
        {
            if (c.sides != null) return c.sides;
            int n = c.P.Length;
            c.sides = new Side[n];
            for (int j = 0; j < n; j++)
            {
                Vector4 a = c.P[j], q = c.P[(j + 1) % n];
                float ex = q.x - a.x, ey = q.y - a.y, l = Mathf.Max(1e-6f, new Vector2(ex, ey).magnitude), nx = ey / l, ny = -ex / l, mx = (a.x + q.x) * 0.5f + nx * 0.004f, my = (a.y + q.y) * 0.5f + ny * 0.004f;
                int who = -1;
                foreach (int k in c.nb) { Cell d = cells[k]; if (d != null && Inside(d.P, mx, my)) { who = k; break; } }
                c.sides[j] = new Side { a = Mathf.Atan2(ny, nx), h = Mathf.Max(0.001f, (a.x - c.c.x) * nx + (a.y - c.c.y) * ny), who = who };
            }
            return c.sides;
        }
    }
}
