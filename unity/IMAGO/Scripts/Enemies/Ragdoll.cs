using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Падение тяжёлых кусков: каждая кость — твёрдое тело, суставы держат и гнутся не дальше положенного. Метод — position based dynamics
    /// (Müller, «Detailed Rigid Body Simulation with XPBD»): просто и не взрывается. Тот же расчёт, что в приложении (js/game/ragdoll.js).
    /// Своё, а не Rigidbody: кускам нужен только город, их бывает много, и лежать они должны одинаково в обеих версиях.
    /// </summary>
    public static class Ragdoll
    {
        const float Gravity = 15f;

        struct Plane { public bool on; public Vector3 n; public float d; }
        struct Touch { public int i; public Plane p; }

        public class Body
        {
            public Vector3 x, v, w, x0;
            public Quaternion q = Quaternion.identity;
            public float im, size;
            /// <summary>Точки касания в осях тела и их радиусы.</summary>
            public Vector3[] at; public float[] r;
            public bool touch; public Vector3 touchN;
            Vector3 jx, jy, jz;                    // обратный тензор инерции по строкам
            internal Vector3 px; internal Quaternion pq;
            Plane[] floor, side; Plane wall;
            readonly List<Touch> on = new List<Touch>();

            /// <summary>pts — точки тела в мире, m — масса. Поворот в покое единичный.</summary>
            public Body(List<Vector3> pts, List<float> rad, float m)
            {
                int n = pts.Count;
                for (int i = 0; i < n; i++) x += pts[i] / n;
                x0 = px = x; pq = q; im = 1f / m;
                at = new Vector3[n]; r = rad.ToArray(); floor = new Plane[n]; side = new Plane[n];
                float k = m / n, a = 0f, b = 0f, c = 0f, d = 0f, e = 0f, f = 0f;      // a d e / d b f / e f c
                for (int i = 0; i < n; i++)
                {
                    Vector3 p = at[i] = pts[i] - x;
                    float g = 0.4f * k * Mathf.Max(r[i] * r[i], 0.0009f);
                    a += k * (p.y * p.y + p.z * p.z) + g; b += k * (p.x * p.x + p.z * p.z) + g; c += k * (p.x * p.x + p.y * p.y) + g;
                    d -= k * p.x * p.y; e -= k * p.x * p.z; f -= k * p.y * p.z;
                    size = Mathf.Max(size, p.magnitude + r[i]);
                }
                float A = b * c - f * f, B = f * e - d * c, C = d * f - b * e, D = 1f / (a * A + d * B + e * C);
                jx = new Vector3(A, e * f - d * c, d * f - e * b) * D;
                jy = new Vector3(B, a * c - e * e, e * d - a * f) * D;
                jz = new Vector3(C, d * e - a * f, a * b - d * d) * D;
            }

            /// <summary>Куда ушла точка, которая в покое была в p.</summary>
            public Vector3 World(Vector3 local) { return x + q * local; }

            internal Vector3 Iw(Vector3 u)
            {
                Vector3 a = Quaternion.Inverse(q) * u;
                return q * new Vector3(Vector3.Dot(jx, a), Vector3.Dot(jy, a), Vector3.Dot(jz, a));
            }
            internal void Spin(Vector3 u, float h)
            {
                float a = u.x * h * 0.5f, b = u.y * h * 0.5f, c = u.z * h * 0.5f;
                float X = q.x + a * q.w + b * q.z - c * q.y, Y = q.y - a * q.z + b * q.w + c * q.x, Z = q.z + a * q.y - b * q.x + c * q.w, W = q.w - a * q.x - b * q.y - c * q.z;
                float l = 1f / Mathf.Sqrt(X * X + Y * Y + Z * Z + W * W);
                q = new Quaternion(X * l, Y * l, Z * l, W * l);
            }
            /// <summary>Насколько легко сдвинуть точку r вдоль n.</summary>
            internal float Ease(Vector3 r, Vector3 n) { Vector3 c = Vector3.Cross(r, n); return im + Vector3.Dot(c, Iw(c)); }
            internal void Push(Vector3 r, Vector3 n, float k) { x += n * (k * im); Spin(Iw(Vector3.Cross(r, n * k)), 1f); }

            // что рядом: пол под каждой точкой и стена между серединой тела и точкой — по очереди через кадр
            internal void Look(float dt, int frame)
            {
                float s = v.magnitude;
                wall.on = false;
                if (s > 1.5f) wall = Ray(x, v / s, s * dt + size + 0.05f);
                for (int i = 0; i < at.Length; i++)
                {
                    Vector3 l = q * at[i], p = x + l;
                    bool odd = (frame + i) % 2 != 0;
                    if (odd || !floor[i].on)
                    {
                        float up = Mathf.Clamp(x.y - p.y + 0.06f, 0.06f, 0.7f);
                        floor[i] = Ray(p + Vector3.up * up, Vector3.down, up + r[i] + 0.10f + Mathf.Max(0f, -v.y) * dt * 2.5f);
                    }
                    if (!odd)
                    {
                        float m = l.magnitude;
                        if (m > 0.05f) side[i] = Ray(x, l / m, m + r[i] + 0.03f);
                    }
                }
            }

            static Plane Ray(Vector3 o, Vector3 d, float len)
            {
                RaycastHit h;
                var p = new Plane();
                if (!Physics.Raycast(o, d, out h, len, Layers.WorldMask, QueryTriggerInteraction.Ignore)) return p;
                p.on = true; p.n = h.normal; p.d = Vector3.Dot(h.point, h.normal);
                return p;
            }

            internal void Begin(float h)
            {
                px = x; pq = q; v.y -= Gravity * h; touch = false; on.Clear();
                x += v * h; Spin(w, h);
            }

            internal void Collide()
            {
                for (int i = 0; i < at.Length; i++) { Hit(i, floor[i]); Hit(i, side[i]); Hit(i, wall); }
            }

            void Hit(int i, Plane P)
            {
                if (!P.on) return;
                Vector3 l = q * at[i];
                float y = Vector3.Dot(x, P.n) + Vector3.Dot(l, P.n) - P.d - r[i];
                if (y >= 0f || y < -0.5f) return;
                float k = Mathf.Min(-y, 0.06f) / Ease(l, P.n), deep = Mathf.Max(0f, -y - 0.012f) / -y;
                Vector3 was = x;
                Push(l, P.n, k);
                if (deep > 0f) px += (x - was) * deep;                  // глубоко утонул — вынести без толчка
                Vector3 r1 = q * at[i], m = x + r1 - px - pq * at[i], f = m - P.n * Vector3.Dot(m, P.n);
                float s = f.magnitude;
                if (s > 1e-6f) { Vector3 u = f / s; Push(r1, u, -Mathf.Min(s / Ease(r1, u), 0.75f * k)); }      // трение
                if (!touch) { touch = true; touchN = P.n; }
                on.Add(new Touch { i = i, p = P });
            }

            internal void End(float h, ref float hit, ref Vector3 where)
            {
                Vector3 v0 = v, w0 = w;
                Quaternion d = q * Quaternion.Inverse(pq);
                float s = d.w < 0f ? -2f / h : 2f / h;
                v = (x - px) / h; w = new Vector3(d.x, d.y, d.z) * s;
                for (int e = 0; e < on.Count; e++)
                {
                    Vector3 l = q * at[on[e].i], n = on[e].p.n;
                    float was = Vector3.Dot(v0 + Vector3.Cross(w0, l), n);
                    if (was >= -0.9f) continue;
                    if (-was > hit) { hit = -was; where = x + l; }
                    if (was >= -2.2f) continue;
                    float k = -was * 0.16f / on.Count / Ease(l, n);      // камень подпрыгивает
                    v += n * (k * im); w += Iw(Vector3.Cross(l, n * k));
                }
                v *= touch ? 1f - Mathf.Min(0.5f, 1.6f * h) : 1f - 0.12f * h;
                w *= touch ? 1f - Mathf.Min(0.5f, 5f * h) : 1f - 0.5f * h;
                float sp = v.magnitude, sw = w.magnitude;
                if (sp > 30f) v *= 30f / sp;
                if (sw > 26f) w *= 26f / sw;
            }
        }

        /// <summary>Сустав: тела a и b, место в осях каждого, предел угла (радианы).</summary>
        public class Joint { public Body a, b; public Vector3 la, lb; public float max; }

        /// <summary>Шаг. hit — с какой силой ударилось (м/с), at — где.</summary>
        public static float Step(List<Body> B, List<Joint> J, float dt, int frame, out Vector3 at)
        {
            float hit = 0f;
            at = Vector3.zero;
            int n = Mathf.Clamp(Mathf.CeilToInt(dt / 0.0055f), 1, 5);
            float h = dt / n;
            for (int i = 0; i < B.Count; i++) B[i].Look(dt, frame);
            for (int e = 0; e < n; e++)
            {
                for (int i = 0; i < B.Count; i++) B[i].Begin(h);
                for (int it = 0; it < 2; it++) for (int i = 0; i < J.Count; i++) Hold(J[i]);
                for (int i = 0; i < B.Count; i++) B[i].Collide();
                for (int i = 0; i < B.Count; i++) B[i].End(h, ref hit, ref at);
                float k = Mathf.Min(0.5f, 6f * h);                        // мясо и сухожилия вяжут суставы
                for (int i = 0; i < J.Count; i++)
                {
                    Body a = J[i].a, b = J[i].b;
                    Vector3 d = (b.w - a.w) * k;
                    float s = a.im / (a.im + b.im);
                    a.w += d * s; b.w -= d * (1f - s);
                }
            }
            return hit;
        }

        static void Hold(Joint j)
        {
            Body a = j.a, b = j.b;
            if (j.max < 3f)
            {
                Quaternion r = Quaternion.Inverse(a.q) * b.q;
                float s = r.w < 0f ? -1f : 1f, an = 2f * Mathf.Acos(Mathf.Min(1f, Mathf.Abs(r.w)));
                if (an > j.max)
                {
                    var c = new Vector3(r.x, r.y, r.z);
                    float l = Mathf.Max(1e-6f, c.magnitude);
                    Vector3 ax = a.q * (c * (s / l));
                    float k = (an - j.max) / (Vector3.Dot(ax, a.Iw(ax)) + Vector3.Dot(ax, b.Iw(ax)));
                    a.Spin(a.Iw(ax * k), 1f); b.Spin(b.Iw(ax * -k), 1f);
                }
            }
            Vector3 ra = a.q * j.la, rb = b.q * j.lb, d = b.x + rb - a.x - ra;
            float m = d.magnitude;
            if (m < 1e-6f) return;
            Vector3 n = d / m;
            float f = m / (a.Ease(ra, n) + b.Ease(rb, n));
            a.Push(ra, n, f); b.Push(rb, n, -f);
        }
    }
}
