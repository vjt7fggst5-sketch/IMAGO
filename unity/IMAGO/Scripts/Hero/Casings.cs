using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Гильзы: вылетают из оружия, кувыркаются, звенят по полу и остаются лежать. Каждая — палочка с двумя шариками на концах: сама честно бьётся
    /// то одним концом, то другим, а потом ложится набок. Перенос js/game/casings.js.
    /// </summary>
    public class Casings : MonoBehaviour
    {
        public enum Kind { Shell, Brass, Big, Cup, Cell, Hull, Small }
        // model — номер модели, L — длина, r — радиус (м), e — упругость, v — громкость, w — кувырок (рад/с), cool — как быстро остывает
        class Def { public int model; public float s = 1f, L, r, e, v, w, cool; public string snd; }
        static readonly Def[] Defs =
        {
            new Def { model = 0, L = 0.096f, r = 0.0215f, e = 0.42f, snd = "shellcase", v = 0.9f, w = 13f, cool = 1.1f },            // капсула дробовика
            new Def { model = 1, L = 0.080f, r = 0.0118f, e = 0.50f, snd = "brass", v = 0.55f, w = 22f, cool = 2.0f },               // гильза «Шквала»
            new Def { model = 1, s = 1.55f, L = 0.124f, r = 0.0183f, e = 0.46f, snd = "brassbig", v = 0.7f, w = 17f, cool = 1.7f },  // гильза «Жерновов»
            new Def { model = 2, L = 0.060f, r = 0.0210f, e = 0.40f, snd = "shellcase", v = 0.5f, w = 15f, cool = 1.6f },            // стакан ракеты «Роя»
            new Def { model = 3, L = 0.190f, r = 0.0370f, e = 0.32f, snd = "cellcase", v = 1.0f, w = 7f, cool = 0.7f },              // пустая батарея плазменной пушки
            new Def { model = 5, L = 0.96f, r = 0.33f, e = 0.28f, snd = "barrelhit", v = 1.0f, w = 4f, cool = 0.35f },               // корпус взорванной бочки
            new Def { model = 4, L = 0.044f, r = 0.0100f, e = 0.45f, snd = "brass", v = 0.4f, w = 22f, cool = 1.6f },                // ячейка пистолета
        };
        static readonly string[] Models = { "gilza1", "gilza2", "gilza3", "gilza4", "gilza5", "bochka2" };
        const float Gr = 14.5f;

        class Flat { public Vector3 p, n; }
        class Item
        {
            public Def c; public Vector3 a, b, va, vb, x; public float spin, t, still, fade = 1f, chk; public int n, tint; public bool rest;
            public readonly List<Flat> pl = new List<Flat>();
        }

        public static Casings I;
        readonly List<Item> list = new List<Item>();
        int max = 160;
        float keep = 20f;

        void Awake() { I = this; }
        void OnDestroy() { if (I == this) I = null; }

        /// <summary>Сколько лежит разом и сколько секунд (настройки графики).</summary>
        public void Set(int count, float seconds) { max = Mathf.Clamp(count, 0, 400); keep = seconds; while (list.Count > max) list.RemoveAt(0); }
        public void Clear() { list.Clear(); }
        public int Count { get { return list.Count; } }

        static Vector3 Any() { return new Vector3(Random.Range(-1f, 1f), Random.Range(-1f, 1f), Random.Range(-1f, 1f)); }

        /// <summary>Выбросить гильзу: p — откуда, v — скорость, ax — куда смотрит дном, tint — вид оружия.</summary>
        public void Eject(Kind k, Vector3 p, Vector3 v, Vector3 ax, int tint)
        {
            if (max < 1) return;
            while (list.Count >= max) list.RemoveAt(0);
            Def c = Defs[(int)k];
            Vector3 a = ax.normalized, t = Vector3.Cross(a, Any()).normalized;
            float h = c.L * 0.5f - c.r, w = c.w * Random.Range(0.55f, 1.45f) * h;
            list.Add(new Item { c = c, a = p - a * h, b = p + a * h, va = v - t * w, vb = v + t * w, x = t, spin = Random.Range(-14f, 14f), tint = tint });
        }

        /// <summary>Взрыв или удар рядом: лежащие гильзы подпрыгивают.</summary>
        public void Push(Vector3 p, float R, float k)
        {
            foreach (Item q in list)
            {
                Vector3 d = (q.a + q.b) * 0.5f - p;
                float l = d.magnitude;
                if (l > R) continue;
                float f = k * (1f - l / R);
                Vector3 u = l > 0.05f ? new Vector3(d.x, Mathf.Max(0f, d.y) + 0.55f * l + 0.2f, d.z).normalized : Vector3.up;
                q.rest = false; q.still = 0f; q.pl.Clear();
                if (q.n > 3) q.n = 2;
                q.va += u * (f * Random.Range(0.7f, 1.3f)) + Any() * (f * 0.18f);
                q.vb += u * (f * Random.Range(0.7f, 1.3f)) + Any() * (f * 0.18f);
            }
        }

        void Update()
        {
            float dt = Time.deltaTime;
            if (dt <= 0f) return;
            int n = Mathf.Clamp(Mathf.CeilToInt(dt / 0.0125f), 1, 4);
            float h = Mathf.Min(dt, 0.05f) / n;
            for (int i = list.Count - 1; i >= 0; i--)
            {
                Item q = list[i];
                q.t += dt;
                float left = keep - q.t;
                if (left < 0f || q.a.y < -40f) { list.RemoveAt(i); continue; }
                q.fade = Mathf.Min(1f, left / 0.8f);
                if (q.rest) continue;
                for (int k = 0; k < n; k++) Move(q, h);
            }
        }

        static bool Ray(Vector3 o, Vector3 d, float l, out RaycastHit h) { return Physics.Raycast(o, d, out h, l, Layers.WorldMask, QueryTriggerInteraction.Ignore); }

        void Move(Item q, float h)
        {
            Def c = q.c;
            float r = c.r, H = c.L - 2f * r;
            Vector3 m = (q.a + q.b) * 0.5f, v = (q.va + q.vb) * 0.5f + Vector3.down * (Gr * h);
            float s = v.magnitude;
            RaycastHit w;
            if (s > 0.25f && Ray(m, v / s, s * h + c.L * 0.5f + 0.03f, out w)) Plane(q, w.point, w.normal);      // что впереди по ходу
            if (q.pl.Count > 0 && (q.chk += h) > 0.09f)                                                          // не кончился ли край под нами
            {
                q.chk = 0f;
                for (int i = q.pl.Count - 1; i >= 0; i--)
                {
                    Flat P = q.pl[i];
                    float d = Vector3.Dot(m - P.p, P.n);
                    if (d > 0.5f || d < -0.3f || !Ray(m, -P.n, Mathf.Abs(d) + 0.06f, out w) || Vector3.Dot(w.normal, P.n) < 0.95f) q.pl.RemoveAt(i);
                }
            }
            Vector3 oa = q.a, ob = q.b;
            q.va.y -= Gr * h; q.vb.y -= Gr * h;
            Vector3 a = oa + q.va * h, b = ob + q.vb * h;
            float hit = 0f;
            Flat touch = null;
            int ia = 0, ib = 0;                                    // каких плоскостей коснулся каждый конец (биты)
            for (int it = 0; it < 3; it++)
            {
                Vector3 d = b - a;
                float l = Mathf.Max(1e-6f, d.magnitude), k = (l - H) * 0.5f / l;
                a += d * k; b -= d * k;
                for (int i = 0; i < q.pl.Count; i++)
                {
                    Flat P = q.pl[i];
                    float pa = r - Vector3.Dot(a - P.p, P.n), pb = r - Vector3.Dot(b - P.p, P.n);
                    if (pa > 0f) { a += P.n * pa; ia |= 1 << i; touch = P; }
                    if (pb > 0f) { b += P.n * pb; ib |= 1 << i; touch = P; }
                }
            }
            Vector3 va = (a - oa) / h, vb = (b - ob) / h;
            for (int i = 0; i < q.pl.Count; i++)
            {
                if ((ia & (1 << i)) != 0) va = Bounce(va, q.va, q.pl[i].n, c.e, h, ref hit);
                if ((ib & (1 << i)) != 0) vb = Bounce(vb, q.vb, q.pl[i].n, c.e, h, ref hit);
            }
            q.a = a; q.b = b; q.va = va; q.vb = vb;
            // вращение вокруг своей оси: в воздухе — как закрутило, на полу — катится
            Vector3 z = (b - a).normalized, x = q.x - z * Vector3.Dot(q.x, z);
            x = x.sqrMagnitude > 1e-6f ? x.normalized : Vector3.Cross(z, Mathf.Abs(z.y) < 0.9f ? Vector3.up : Vector3.right).normalized;
            if (touch != null)
            {
                Vector3 side = Vector3.Cross(touch.n, z);
                float vs = (Vector3.Dot(va, side) + Vector3.Dot(vb, side)) * 0.5f;
                q.spin += (vs / r - q.spin) * Mathf.Min(1f, h * 30f);
            }
            float an = q.spin * h;
            q.x = x * Mathf.Cos(an) + Vector3.Cross(z, x) * Mathf.Sin(an);
            if (hit > 0.75f && q.n < 4)
            {
                float g = Mathf.Min(1f, hit / 6f) * c.v * (q.n > 0 ? 0.75f : 1f);
                q.n++;
                if (g > 0.05f) Snd.At(c.snd, m, g, 0.92f + 0.2f * Random.value + (3f - Mathf.Min(3f, hit)) * 0.03f, 0.035f);
            }
            float sp = Mathf.Max(va.magnitude, vb.magnitude);
            if (touch != null && touch.n.y > 0.5f && sp < 0.30f) { q.still += h; if (q.still > 0.22f) q.rest = true; } else q.still = 0f;
            if (touch != null && q.t > 6f && sp < 1.5f) q.rest = true;
        }

        static Vector3 Bounce(Vector3 w, Vector3 old, Vector3 n, float e, float h, ref float hit)
        {
            float vn = Vector3.Dot(old, n), now = Vector3.Dot(w, n);
            if (vn < 0f) hit = Mathf.Max(hit, -vn);
            float up = vn < -0.55f ? -vn * e * Random.Range(0.8f, 1.2f) : 0f, f = vn < -0.55f ? 0.62f : 1f - Mathf.Min(0.9f, 5.5f * h);
            w += n * (up - now);
            Vector3 k = n * Vector3.Dot(w, n);
            return k + (w - k) * f;
        }

        static void Plane(Item q, Vector3 p, Vector3 n)
        {
            for (int i = 0; i < q.pl.Count; i++) { Flat P = q.pl[i]; if (Vector3.Dot(P.n, n) > 0.95f && Mathf.Abs(Vector3.Dot(p - P.p, n)) < 0.02f) { P.p = p; return; } }
            q.pl.Add(new Flat { p = p, n = n });
            if (q.pl.Count > 3) q.pl.RemoveAt(0);
        }

        // ---------------------------------------------------------------- картинка

        const int Many = 400;
        static readonly int HeatId = Shader.PropertyToID("_Heat"), TimeId = Shader.PropertyToID("_T");
        readonly GunModel[] model = new GunModel[6];
        readonly Material[] mat = new Material[6];
        readonly Matrix4x4[][] at = new Matrix4x4[6][];
        readonly Vector4[][] heat = new Vector4[6][];
        readonly int[] num = new int[6], tone = { -1, -1, -1, -1, -1, -1 };
        MaterialPropertyBlock mpb;

        void Prepare()
        {
            mpb = new MaterialPropertyBlock();
            for (int k = 0; k < 6; k++)
            {
                model[k] = GunModel.Get(Models[k]);
                at[k] = new Matrix4x4[Many]; heat[k] = new Vector4[Many];
                if (model[k] == null) continue;
                Material m = mat[k] = GunModel.Material(0, false, model[k]);
                m.name = "IMAGO_" + Models[k]; m.enableInstancing = true;
                m.SetFloat("_Kind", k == 5 ? 2f : 1f); m.SetFloat("_Mirror", 1f); m.SetFloat("_Cull", 0f);
                model[k].Dress(new[] { m });
            }
        }

        // вид оружия: у капсул и батарей свой металл и своя плазма
        void Tone(int k, int tint)
        {
            if (tone[k] == tint) return;
            tone[k] = tint;
            EnergyPal p = HeroGuns.Tint[tint];
            mat[k].SetVector("_A", p.a); mat[k].SetVector("_B", p.b); mat[k].SetFloat("_Var", tint);
        }

        void LateUpdate()
        {
            if (list.Count == 0) return;
            if (mpb == null) Prepare();
            for (int k = 0; k < 6; k++) num[k] = 0;
            foreach (Item q in list)
            {
                int k = q.c.model;
                if (mat[k] == null || num[k] >= Many) continue;
                if (k == 0 || k == 3) Tone(k, q.tint); else if (k == 2) Tone(k, 2);
                Vector3 z = (q.b - q.a).normalized;
                at[k][num[k]] = Matrix4x4.TRS((q.a + q.b) * 0.5f, Quaternion.LookRotation(z, Vector3.Cross(z, q.x)), Vector3.one * (q.c.s * q.fade));
                heat[k][num[k]++] = new Vector4(Mathf.Exp(-q.t * q.c.cool), q.fade, 0f, 0f);
            }
            for (int k = 0; k < 6; k++)
            {
                if (num[k] == 0) continue;
                mat[k].SetFloat(TimeId, Time.time);
                mpb.SetVectorArray(HeatId, heat[k]);
                var rp = new RenderParams(mat[k]) { matProps = mpb, shadowCastingMode = ShadowCastingMode.Off, receiveShadows = false, lightProbeUsage = LightProbeUsage.Off };
                Graphics.RenderMeshInstanced(rp, model[k].mesh, 0, at[k], num[k], 0);
            }
        }
    }
}
