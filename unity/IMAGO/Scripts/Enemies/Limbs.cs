using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>Урон по одной части тела: сколько дробин и куда пришло.</summary>
    public struct LimbHit { public Hitbox box; public float d; public Vector3 p; }

    /// <summary>Запас части: верхнее звено и нижнее. lost: 0 — цела, 1 — нет нижнего звена, 2 — нет всей.</summary>
    public class LimbPart { public float[] hp, max; public int lost, seg = -1; public float crack, show, at; }

    /// <summary>Рука, нога или крыло, которых больше нет: срез бьёт кровью в такт сердцу и слабеет.</summary>
    public class Wound { public int id; public float s, t, next = 0.32f, big; }

    /// <summary>Всё, что относится к частям одного врага.</summary>
    public class LimbState
    {
        public Enemy e;
        public LimbData.Kind K;
        public Transform[] bones;
        public float scale;
        /// <summary>null — ни трещины, ни среза: враг рисуется обычным шейдером.</summary>
        public LimbSpan[] lim;
        public readonly LimbPart[] L = new LimbPart[6];
        public List<Wound> wounds = new List<Wound>();
        public readonly List<Hitbox> boxes = new List<Hitbox>();
        public SkinnedMeshRenderer[] skins;
        public MeshRenderer[] rigid;
        public LimbLook look;
        public bool dirty;

        public bool Has(int id) { return L[id] == null || L[id].lost == 0; }
        /// <summary>Точка модели в покое p на кости b → мир.</summary>
        public Vector3 World(int b, Vector3 p) { return bones[b].TransformPoint(p - K.rest[b]); }

        /// <summary>На чём сейчас стоит или лежит тело: самая низкая точка из уцелевших (ступни, колени, локти, живот, срезы), в метрах над корнем модели. legs — руки не в счёт.</summary>
        public float Lowest(bool legs)
        {
            float m = 1e9f, y0 = e.transform.position.y;
            foreach (LimbData.Group g in K.groups)
            {
                if (legs && g.limb < 2) continue;
                for (int i = 0; i < g.at.Length; i++)
                    if (lim == null || (g.s[i] >= lim[g.limb].lo && g.s[i] <= lim[g.limb].hi)) m = Mathf.Min(m, World(g.bone, g.at[i]).y - g.r[i] * scale);
            }
            if (lim != null)
                for (int id = legs ? 2 : 0; id < LimbData.Count; id++)
                {
                    LimbData.Limb l = K.limbs[id];
                    if (l == null || lim[id].hi >= LimbData.Far || lim[id].Empty) continue;
                    int r = Mathf.Clamp(Mathf.RoundToInt((lim[id].hi - l.s0) / l.Step), 0, 31);
                    m = Mathf.Min(m, World(Mathf.RoundToInt(l.F(r, 7)), l.V(r, 0)).y - l.F(r, 3) * 0.8f * scale);
                }
            return m - y0;
        }
    }

    /// <summary>
    /// Руки, ноги, крылья и голова отдельно от общего здоровья: у каждой части свой запас. Кончился — часть отлетает там, куда попали, падает по-настоящему
    /// (Ragdoll.cs) и остаётся лежать, а враг дерётся тем, что осталось. Общее здоровье не меняется: оторвать руку — это обезоружить, а не убить быстрее.
    /// Те же правила и числа, что в приложении (js/game/limbs.js). Порядок: после поз (100) и трещин суставов (105).
    /// </summary>
    [DefaultExecutionOrder(110)]
    public class Limbs : MonoBehaviour
    {
        // запас части: верхнее звено, нижнее. 20 — один выстрел револьвера; в руку и ногу точное оружие бьёт в полтора раза сильнее
        static float[] Hp(string kind, int id)
        {
            bool arm = id < 2, leg = id == 2 || id == 3;
            switch (kind)
            {
                case "agnec": return arm ? new[] { 138f, 104f } : leg ? new[] { 155f, 120f } : null;
                case "mage": return arm ? new[] { 125f, 92f } : leg ? new[] { 152f, 118f } : null;
                case "archer": return arm ? new[] { 78f, 57f } : leg ? new[] { 86f, 67f } : new[] { 65f, 53f };
                default: return null;
            }
        }
        // где на звене может пройти скол (доля длины): не на суставе
        static readonly float[] WinA = { 0.30f, 0.16f }, WinB = { 0.80f, 0.78f };

        static Limbs inst;
        static int max = 60;
        static float keep = 6f;
        const float Ash = 1.7f;                                       // секунд истлевает тело
        readonly List<Chunk> parts = new List<Chunk>();
        int burstFrame = -1, burstN;

        public static Limbs I
        {
            get
            {
                if (inst == null) inst = new GameObject("IMAGO_Limbs").AddComponent<Limbs>();
                return inst;
            }
        }
        public static int Lying { get { return inst != null ? inst.parts.Count : 0; } }
        /// <summary>Настройки графики (Gfx.cs): сколько кусков держать и сколько секунд они лежат.</summary>
        public static void Set(int count, float seconds) { max = count; keep = seconds; }
        public static void Clear() { if (inst != null) for (int i = inst.parts.Count - 1; i >= 0; i--) inst.Remove(i); }
        void OnDestroy() { if (inst == this) { inst = null; LimbRows.Clear(); } }

        static float R(float a, float b) { return Random.Range(a, b); }
        static float S1 { get { return Random.value * 2f - 1f; } }

        // ---------------------------------------------------------------- новый враг

        /// <summary>Разметить врага: где у него что, что во что бьёт. Звать, когда собраны кости и тела для попаданий.</summary>
        public static LimbState Attach(Enemy e, string kind, Transform[] bones, float scale)
        {
            LimbData.Kind K = LimbData.Get(kind);
            if (K == null || bones == null || bones.Length != K.rest.Length) return null;
            var s = new LimbState { e = e, K = K, bones = bones, scale = scale };
            float k = scale > 1.2f && kind == "agnec" ? 2f : 1f;          // Исполин
            for (int id = 0; id < 6; id++)
            {
                float[] h = K.Has(id) ? Hp(kind, id) : null;
                if (h != null) s.L[id] = new LimbPart { hp = new[] { h[0] * k, h[1] * k }, max = new[] { h[0] * k, h[1] * k } };
            }
            foreach (Hitbox b in e.gameObject.GetComponentsInChildren<Hitbox>(true)) if (b.r > 0f) s.boxes.Add(b);
            s.skins = e.gameObject.GetComponentsInChildren<SkinnedMeshRenderer>(true);
            var L = new List<MeshRenderer>();
            foreach (MeshRenderer m in e.gameObject.GetComponentsInChildren<MeshRenderer>(true)) if (m.enabled && K.cut.ContainsKey(m.name)) L.Add(m);
            s.rigid = L.ToArray();
            return s;
        }

        /// <summary>Враг впервые треснул: переодеть в шейдер, который умеет срезы.</summary>
        static void Need(LimbState s)
        {
            if (s.lim != null) return;
            s.lim = LimbSpan.All(LimbSpan.Whole);
            var was = new List<Material>(); var now = new List<Material>();
            foreach (SkinnedMeshRenderer r in s.skins) r.sharedMaterial = Swap(r.sharedMaterial, was, now);
            foreach (MeshRenderer r in s.rigid) r.sharedMaterial = Swap(r.sharedMaterial, was, now);
            s.e.Reclothe(was, now);
            s.look = new LimbLook(s.K, s.bones, s.scale, now);
            s.dirty = true;
        }
        static Material Swap(Material m, List<Material> was, List<Material> now)
        {
            if (m == null) return null;
            int i = was.IndexOf(m);
            if (i < 0) { i = was.Count; was.Add(m); now.Add(LimbLook.Cut(m)); }
            return now[i];
        }

        /// <summary>Враг вышел из круга заново (WaveDirector.Strays): чего не было, того и нет.</summary>
        public static void Restore(LimbState s, LimbState old)
        {
            if (s == null || old == null || old.lim == null) return;
            Need(s);
            for (int i = 0; i < s.lim.Length; i++) s.lim[i] = old.lim[i];
            for (int i = 0; i < 6; i++) if (old.L[i] != null) s.L[i] = old.L[i];
            s.wounds = old.wounds;
            for (int i = 0; i < 6; i++) if (s.lim[i].hi < LimbData.Far) Trim(s, i, s.lim[i].hi);
            s.dirty = true;
        }

        // ---------------------------------------------------------------- урон

        readonly List<LimbHit> got = new List<LimbHit>();
        readonly List<Hitbox> near = new List<Hitbox>();

        /// <summary>Урон d пришёл: каким частям он достался. true — что-то оторвало.</summary>
        public bool Hurt(LimbState s, Hit h, float d)
        {
            Enemy e = s.e;
            if (e.dead || e.Rising) return false;
            got.Clear();
            float k = d / Mathf.Max(1e-6f, h.amount);
            if (h.limbs != null) { for (int i = 0; i < h.limbs.Count; i++) if (h.limbs[i].box != null && h.limbs[i].box.limb >= 0) got.Add(new LimbHit { box = h.limbs[i].box, d = h.limbs[i].d * k, p = h.limbs[i].p }); }
            else if (h.box != null) { if (h.box.limb >= 0) got.Add(new LimbHit { box = h.box, d = d, p = h.point }); else if (!h.box.weakPoint) Spill(s, h.point, d); }
            else
            {
                Vector3 from = h.blast ? h.from : h.point;
                near.Clear(); near.AddRange(s.boxes);
                near.Sort((a, b) => a.Gap(from).CompareTo(b.Gap(from)));
                if (h.blast)                                   // взрыв рвёт ближайшую к нему часть, а если рядом ещё одна — и её
                {
                    Hitbox a = null, b = null;
                    for (int i = 0; i < near.Count && b == null; i++) if (near[i].limb >= 0) { if (a == null) a = near[i]; else b = near[i]; }
                    if (a != null) got.Add(new LimbHit { box = a, d = d * 0.45f, p = from });
                    if (b != null && b.limb != a.limb && b.Gap(from) < a.Gap(from) + 0.7f * s.scale) got.Add(new LimbHit { box = b, d = d * 0.24f, p = from });
                }
                else if (near.Count > 0 && near[0].limb >= 0 && near[0].Gap(from) < 0.22f) got.Add(new LimbHit { box = near[0], d = d, p = from });
            }
            if (h.limbs != null) for (int i = 0; i < h.limbs.Count; i++) if (h.limbs[i].box != null && h.limbs[i].box.limb < 0 && !h.limbs[i].box.weakPoint) Spill(s, h.limbs[i].p, h.limbs[i].d * k);
            // залп в упор рвёт ту часть, которой досталось больше всех; у побитого мрамор держится хуже
            if (h.limbs != null && h.amount >= 60f && got.Count > 0)
            {
                int b = 0;
                for (int i = 1; i < got.Count; i++) if (got[i].d > got[b].d) b = i;
                LimbHit q = got[b]; q.d += d * 0.19f; got[b] = q;
            }
            float weak = e.hp < e.maxHp * 0.5f ? 1.5f : 1f;
            bool torn = false;
            var list = got.ToArray();                          // отрыв может позвать новый урон
            for (int i = 0; i < list.Length; i++)
            {
                Hitbox v = list[i].box;
                LimbPart a = s.L[v.limb];
                if (a == null || !s.boxes.Contains(v)) continue;
                float at = v.Along(list[i].p), n = a.max[v.seg];
                a.hp[v.seg] -= list[i].d * weak * (h.precise && v.mult <= 1f ? 1.5f : 1f);
                float c = Mathf.Clamp01(1f - a.hp[v.seg] / n);
                a.at = a.crack > 0.02f && a.seg == v.seg ? a.at + (at - a.at) * 0.35f : at;
                a.seg = v.seg;
                if (c > a.crack + 0.12f || (a.crack == 0f && c > 0.05f))
                {
                    Snd.At("stonecrack", list[i].p, 0.35f + 0.45f * c, R(0.9f, 1.15f) / Mathf.Sqrt(s.scale), 0.05f);
                    for (int j = 0; j < 1 + 3f * c; j++) Gore.Throw(list[i].p, new Vector3(h.dir.x * -2f + S1 * 2f, 1.5f + 2f * Random.value, h.dir.z * -2f + S1 * 2f), R(0.03f, 0.08f) * s.scale, Gore.Bit.Stone);
                }
                a.crack = Mathf.Max(a.hp[v.seg] > 0f ? a.crack : 0f, c);
                Need(s);
                if (a.hp[v.seg] <= 0f) { Sever(s, v.limb, v.seg, at, h, true); torn = true; }
            }
            return torn;
        }

        // попал в плечо или в таз у самой ноги — часть удара достаётся и ей
        void Spill(LimbState s, Vector3 p, float d)
        {
            Hitbox b = null;
            float m = (s.e.hp < s.e.maxHp * 0.5f ? 0.42f : 0.24f) * s.scale;
            for (int i = 0; i < s.boxes.Count; i++)
            {
                Hitbox v = s.boxes[i];
                if (v.limb < 0 || v.seg != 0) continue;
                float l = (v.A - p).magnitude - v.Radius;
                if (l < m) { m = l; b = v; }
            }
            if (b != null) got.Add(new LimbHit { box = b, d = d * 0.32f, p = p });
        }

        /// <summary>Срез на месте s: середина, наружу, радиус — в мире.</summary>
        struct EndAt { public Vector3 p, d; public float r; }
        static EndAt End(LimbState s, int id, float at)
        {
            LimbData.Limb l = s.K.limbs[id];
            int i = Mathf.RoundToInt(Mathf.Clamp((at - l.s0) / l.Step, 0f, 31f)), a = Mathf.RoundToInt(l.F(i, 7)), b = Mathf.RoundToInt(l.F(i, 11));
            float w = l.F(i, 15);
            Vector3 d = l.V(i, 4), p = l.V(i, 0) + d * (at - (l.s0 + l.Step * i)), q = p + d * 0.1f;
            Vector3 P = s.World(a, p), Q = s.World(a, q);
            if (w > 0.01f) { P = Vector3.Lerp(P, s.World(b, p), w); Q = Vector3.Lerp(Q, s.World(b, q), w); }
            return new EndAt { p = P, d = (Q - P).normalized, r = l.F(i, 3) * s.scale };
        }

        static float Clamp(LimbData.Limb l, int seg, float s) { float b = seg > 0 ? l.seg[0] : 0f, n = l.Len(seg); return Mathf.Clamp(s, b + n * WinA[seg], b + n * WinB[seg]); }

        // тела для попаданий: чего нет, в то не попасть
        static void Trim(LimbState s, int id, float at)
        {
            for (int i = s.boxes.Count - 1; i >= 0; i--)
            {
                Hitbox v = s.boxes[i];
                if (v.limb != id) continue;
                if (v.s0 >= at) { v.Off(); s.boxes.RemoveAt(i); }
                else if (v.s1 > at) v.Shorten(at);
            }
        }

        /// <summary>Оторвать: id — часть, seg — звено, at — где попали.</summary>
        public bool Sever(LimbState s, int id, int seg, float at, Hit h, bool loud)
        {
            Need(s);
            LimbData.Limb l = s.K.limbs[id];
            Enemy e = s.e;
            LimbPart a = s.L[id];
            float prev = s.lim[id].hi;
            at = Clamp(l, seg, at);
            if (at > prev - 0.05f) return false;
            LimbSpan[] piece = LimbSpan.All(LimbSpan.Nothing);
            piece[id] = new LimbSpan { lo = at, hi = prev };
            EndAt E = End(s, id, at);
            float pow = Mathf.Clamp(h.amount / 60f, 0.4f, 2.2f), big = s.scale * (id == 2 || id == 3 ? 1.25f : 1f);
            Spawn(s, piece, h.dir * (R(2.2f, 3.6f) * pow) + E.d * R(0.6f, 1.4f) + Vector3.up * R(1.4f, 2.8f), 4.5f + 3f * pow);
            s.lim[id].hi = at; s.lim[id].crack = 0.55f; s.lim[id].at = at;
            if (a != null) { a.lost = seg > 0 ? Mathf.Max(a.lost, 1) : 2; a.crack = a.show = 0f; if (seg == 0) a.hp[1] = 0f; }
            for (int i = s.wounds.Count - 1; i >= 0; i--) if (s.wounds[i].id == id) s.wounds.RemoveAt(i);
            s.wounds.Add(new Wound { id = id, s = at, big = big });
            HeroGuns.OffPart(e, id, at);                       // диски и иглы, что сидели в ней, — до того, как тела пропадут
            Trim(s, id, at);
            s.dirty = true;
            Splash(E, h.dir, big, e.blood);
            if (loud)
            {
                Snd.At((id == 2 || id == 3) || e.height > 4f ? "limbbig" : "limbtear", E.p, 1.1f, R(0.92f, 1.08f) / Mathf.Sqrt(s.scale));
                Battle.Limb(e);
                if (HeroHealth.Instance != null) HeroHealth.Instance.AddShake(0.10f);
            }
            e.Lost(id, seg, h);
            return true;
        }

        static float FarFromEye(Vector3 p) { return Camera.main != null ? (p - Camera.main.transform.position).magnitude : 99f; }

        // кровь и каменная крошка в миг отрыва
        static void Splash(EndAt E, Vector3 dir, float k, float bl)
        {
            bool close = FarFromEye(E.p) < 26f;
            Gore.Spray(E.p, E.d, 26f * k * bl, 7.5f, 0.42f, 0.055f, 1.2f);
            Gore.Spray(E.p, E.d * -0.4f + Vector3.up * 0.7f, 12f * k * bl, 4.5f, 0.8f, 0.045f);
            if (dir.magnitude > 0.1f) { Gore.Spray(E.p, dir, 18f * k * bl, 9f, 0.35f, 0.05f, 1.2f); Gore.Behind(E.p, dir, 0.75f * k, 6f); }
            for (int i = 0; i < (close ? 9f : 4f) * k; i++)
                Gore.Throw(E.p + new Vector3(S1, S1, S1) * (E.r * 0.8f), new Vector3(E.d.x * 2f + dir.x * 2f + S1 * 3f, R(1f, 4.5f), E.d.z * 2f + dir.z * 2f + S1 * 3f), R(0.045f, 0.13f) * k, Gore.Bit.Stone);
            string[] bits = { "meat3", "shell3", "shell2" };
            for (int i = 0; i < bits.Length; i++) Gore.Organ(bits[i], i == 0, E.p, new Vector3(E.d.x * 2.4f + dir.x * 2f + S1 * 2f, R(2f, 4.5f), E.d.z * 2.4f + dir.z * 2f + S1 * 2f), 0.8f * k);
            Gore.Puff(E.p, 0.10f * k, 0.95f * k, new Color(0.44f, 0.014f, 0.012f, 0.85f), 0.5f, new Vector3(E.d.x, 0.5f, E.d.z));
            Gore.Puff(E.p, 0.14f * k, 1.1f * k, new Color(0.70f, 0.66f, 0.62f, 0.5f), 0.6f, new Vector3(dir.x * 1.4f, 0.8f, dir.z * 1.4f));
        }

        // ---------------------------------------------------------------- отлетевшие куски

        public class Tail { public Ragdoll.Body b; public Vector3 l, d, p; public float r, slid; public bool seen; }

        /// <summary>Кусок тела на свободе. Смерти (Deaths.cs) могут его раскалить, велеть истлеть раньше или узнать, когда он ударится.</summary>
        public class Chunk
        {
            public float born, hot;                                   // раскалён: сколько сейчас и как быстро стынет
            public bool soon;                                         // истлеть, не дожидаясь, пока ляжет
            public System.Func<Vector3, float, bool> onHit;           // ударился: место, скорость; true — больше не звать
            public int row = -1;                                      // ряд в LimbRows: границы частей и кости
            public readonly List<Mesh> skin = new List<Mesh>(); public readonly List<Material> mats = new List<Material>();
            public readonly List<LimbLook.Cap> caps = new List<LimbLook.Cap>();
            public int[] bone, on; public Matrix4x4[] from;           // кость, на каком теле едет, как стоит относительно него
            public Vector3[] capAt; public int[] capOn;               // срез: место относительно своего тела
            public float reach = 0.5f, ash, dust;
            public readonly List<Ragdoll.Body> B = new List<Ragdoll.Body>();
            public readonly List<Ragdoll.Joint> J = new List<Ragdoll.Joint>();
            public readonly List<Tail> tails = new List<Tail>();
            public float t, still, drip, check = 0.6f, last, life, mass;
            public bool rest, had;
            public Vector3 c, was;
            public int n, pool, slide;
            public float[] pools;
        }

        static float Reach(LimbData.Group g) { return g.s1 > LimbData.Far ? g.s0 + 0.3f : g.s1; }
        static int Owner(LimbData.Kind K, bool[] live, int id, float s)
        {
            int k = -1;
            float m = 1e9f;
            for (int i = 0; i < K.groups.Length; i++)
            {
                LimbData.Group g = K.groups[i];
                if (!live[i] || g.limb != id) continue;
                float d = s < g.s0 ? g.s0 - s : s > g.s1 ? s - g.s1 : 0f;
                if (d < m) { m = d; k = i; }
            }
            return k;
        }

        /// <summary>Кусок модели врага: lim — что от неё осталось, v — скорость, w — кувырок.</summary>
        Chunk Spawn(LimbState s, LimbSpan[] lim, Vector3 v, float w, Vector3 axis = default(Vector3))
        {
            LimbData.Kind K = s.K;
            LimbData.Group[] G = K.groups;
            float sc = s.scale;
            int ng = G.Length;
            var live = new bool[ng]; var of = new int[ng];
            for (int i = 0; i < ng; i++)
            {
                LimbSpan q = lim[G[i].limb];
                float a = Mathf.Max(G[i].s0, q.lo), b = Mathf.Min(Reach(G[i]), q.hi), n = Reach(G[i]) - G[i].s0;
                live[i] = !q.Empty && b - a > Mathf.Max(0.02f, n * 0.36f); of[i] = -1;
            }
            var P = new Chunk { life = keep * R(0.94f, 1.08f) };
            var pts = new List<Vector3>(); var rad = new List<float>();
            for (int i = 0; i < ng; i++)
            {
                if (!live[i]) continue;
                LimbSpan q = lim[G[i].limb];
                pts.Clear(); rad.Clear();
                for (int j = 0; j < G[i].at.Length; j++) if (G[i].s[j] > q.lo - 0.02f && G[i].s[j] < q.hi + 0.02f) { pts.Add(s.World(G[i].bone, G[i].at[j])); rad.Add(G[i].r[j] * sc); }
                for (int g = 0; g < 2; g++)
                {
                    float at = g == 0 ? q.lo : q.hi;
                    if (at <= -1f || at >= LimbData.Far || Owner(K, live, G[i].limb, at) != i) continue;
                    EndAt x = End(s, G[i].limb, at);
                    if (G[i].limb == LimbData.Spine) for (int k = 0; k < 4; k++) { pts.Add(x.p + new Vector3(Mathf.Cos(k * 1.571f + 0.7f), 0f, Mathf.Sin(k * 1.571f + 0.7f)) * (x.r * 0.85f)); rad.Add(0.03f * sc); }
                    else { pts.Add(x.p); rad.Add(x.r * 0.9f); }
                }
                if (pts.Count < 2) { pts.Add(pts.Count > 0 ? pts[0] + Vector3.right * 0.05f : s.World(G[i].bone, G[i].joint)); rad.Add(0.04f); }
                float m = G[i].mass * sc * sc * sc * 10f;
                P.mass += m; of[i] = P.B.Count;
                P.B.Add(new Ragdoll.Body(pts, rad, m));
            }
            if (P.B.Count == 0) return null;
            for (int i = 0; i < ng; i++)
            {
                int p = G[i].parent;
                if (!live[i] || p < 0 || !live[p]) continue;
                Vector3 j = (s.World(G[i].bone, G[i].joint) + s.World(G[p].bone, G[i].joint)) * 0.5f;
                Ragdoll.Body a = P.B[of[p]], b = P.B[of[i]];
                string n = G[i].name;
                P.J.Add(new Ragdoll.Joint { a = a, b = b, la = j - a.x, lb = j - b.x, max = n[0] == 'w' ? 0.55f : n == "head" ? 0.6f : n == "chest" ? 0.7f : n.StartsWith("ha") || n.StartsWith("ft") ? 0.75f : 0.95f });
            }
            // скорость: удар, ход самого врага, кувырок вокруг середины
            Vector3 ev = s.e.Going * 0.5f, ax = (axis != Vector3.zero ? axis : new Vector3(S1, S1 * 0.5f, S1).normalized) * w, c0 = Vector3.zero;
            for (int i = 0; i < P.B.Count; i++) c0 += P.B[i].x / P.B.Count;
            for (int i = 0; i < P.B.Count; i++) { Ragdoll.Body b = P.B[i]; b.v = v + ev + Vector3.Cross(ax, b.x - c0); b.w = ax + new Vector3(S1, S1, S1) * (w * 0.35f); }
            for (int id = 0; id < LimbData.Count; id++)
                for (int g = 0; g < 2; g++)
                {
                    float at = g == 0 ? lim[id].lo : lim[id].hi;
                    if (lim[id].Empty || at < -1f || at >= LimbData.Far) continue;
                    EndAt x = End(s, id, at);
                    int i = Owner(K, live, id, at);
                    Ragdoll.Body b = P.B[i < 0 ? 0 : of[i]];
                    P.tails.Add(new Tail { b = b, l = x.p - b.x, d = g == 0 ? -x.d : x.d, r = x.r });
                }
            Dress(P, s, lim, live, of);
            Pose(P);
            parts.Add(P);
            for (int i = 0, more = parts.Count - max; i < parts.Count && more > 0; i++, more--) if (parts[i].ash <= 0f) parts[i].life = Mathf.Min(parts[i].life, parts[i].t);      // тесно — самые старые истлевают раньше срока
            while (parts.Count > max * 1.4f)
            {
                int k = 0;
                for (int i = 0; i < parts.Count; i++) if (parts[i].rest && !Seen(parts[i])) { k = i; break; }
                Remove(k);
            }
            if (made != null) made.Add(P);
            return P;
        }

        // мёртвые звенья едут вместе с ближайшим живым
        static int Rides(LimbData.Group[] G, bool[] live, int[] of, int i)
        {
            for (int k = i; k >= 0; k = G[k].parent) if (live[k]) return of[k];
            var q = new List<int> { i };
            for (int n = 0; n < q.Count; n++)
            {
                if (live[q[n]]) return of[q[n]];
                for (int j = 0; j < G.Length; j++) if (G[j].parent == q[n]) q.Add(j);
            }
            return 0;
        }

        static readonly List<int> need = new List<int>();

        /// <summary>Кожа, срезы и кости куска. Ни предметов сцены, ни своих материалов: всё это — ряд чисел в LimbRows.</summary>
        void Dress(Chunk P, LimbState s, LimbSpan[] lim, bool[] live, int[] of)
        {
            LimbData.Kind K = s.K;
            P.row = LimbRows.Take(s.bones.Length);
            if (P.row < 0) return;                                    // рядов нет — кусок невидим, но их всегда больше, чем кусков
            int mask = 0;
            for (int i = 0; i < LimbData.Count; i++) if (!lim[i].Empty && K.Has(i)) mask |= 1 << i;
            need.Clear();
            for (int i = 0; i < s.skins.Length; i++)
            {
                short[] cut;
                K.cut.TryGetValue(s.skins[i].name, out cut);
                Put(P, LimbLook.Slice(s.skins[i].sharedMesh, cut, mask), s.skins[i].sharedMaterial);
            }
            if (lim[LimbData.Spine].hi >= LimbData.Far && !lim[LimbData.Spine].Empty) foreach (MeshRenderer r in s.rigid)          // ветки мага — на голове
            {
                int b = System.Array.IndexOf(s.bones, r.transform.parent);
                MeshFilter f = r.GetComponent<MeshFilter>();
                short[] cut;
                if (b < 0 || f == null || !K.cut.TryGetValue(r.name, out cut)) continue;
                Put(P, LimbLook.Slice(f.sharedMesh, cut, mask, b, Matrix4x4.Translate(K.rest[b]) * Matrix4x4.TRS(r.transform.localPosition, r.transform.localRotation, r.transform.localScale)), r.sharedMaterial);
            }
            for (int id = 0; id < LimbData.Count; id++)
            {
                Vector4 a, b, c;
                LimbLook.Bounds(K, id, lim[id], s.scale, out a, out b, out c, P.caps, need);
                LimbRows.Limit(P.row, id, a, b, c);
            }
            int n = need.Count;
            P.bone = need.ToArray(); P.on = new int[n]; P.from = new Matrix4x4[n];
            for (int i = 0; i < n; i++)
            {
                int b = P.bone[i];
                P.on[i] = Rides(K.groups, live, of, K.groupOf[b]);
                P.from[i] = Matrix4x4.Translate(-P.B[P.on[i]].x) * s.bones[b].localToWorldMatrix * Matrix4x4.Translate(-K.rest[b]);      // в начале поворот тела единичный
            }
            P.capAt = new Vector3[P.caps.Count]; P.capOn = new int[P.caps.Count];
            for (int i = 0; i < P.caps.Count; i++)
            {
                LimbLook.Cap q = P.caps[i];
                q.sd.w = s.e.Sky; P.caps[i] = q;
                P.capOn[i] = Rides(K.groups, live, of, K.groupOf[q.bone]);
                P.capAt[i] = s.World(q.bone, q.mid) - P.B[P.capOn[i]].x;
            }
            for (int i = 0; i < P.B.Count; i++) P.reach = Mathf.Max(P.reach, (P.B[i].x - P.B[0].x).magnitude + P.B[i].size);
        }
        static void Put(Chunk P, LimbLook.Piece q, Material m)
        {
            if (q.mesh == null || m == null) return;
            P.skin.Add(q.mesh); P.mats.Add(LimbLook.Shared(m));
            for (int j = 0; j < q.used.Length; j++) if (!need.Contains(q.used[j])) need.Add(q.used[j]);
        }

        void Remove(int i) { Chunk P = parts[i]; parts.RemoveAt(i); LimbRows.Free(ref P.row); }

        static bool Seen(Chunk P)
        {
            if (Camera.main == null) return true;
            Transform cam = Camera.main.transform;
            Vector3 v = P.c - cam.position;
            float l = v.magnitude;
            return l < 3f || (l < 60f && Vector3.Dot(v, cam.forward) / l > 0.45f);
        }

        static void Pose(Chunk P)
        {
            Vector3 c = Vector3.zero;
            for (int i = 0; i < P.B.Count; i++) c += P.B[i].x;
            P.c = c / P.B.Count;
            if (P.row < 0) return;
            for (int i = 0; i < P.bone.Length; i++)
            {
                Ragdoll.Body b = P.B[P.on[i]];
                Quaternion q = b.q;
                Matrix4x4 f = P.from[i];
                float x2 = q.x + q.x, y2 = q.y + q.y, z2 = q.z + q.z, xx = q.x * x2, yy = q.y * y2, zz = q.z * z2, xy = q.x * y2, xz = q.x * z2, yz = q.y * z2, wx = q.w * x2, wy = q.w * y2, wz = q.w * z2;
                Vector4 r0 = f.GetRow(0), r1 = f.GetRow(1), r2 = f.GetRow(2);
                Vector4 x = r0 * (1f - yy - zz) + r1 * (xy - wz) + r2 * (xz + wy), y = r0 * (xy + wz) + r1 * (1f - xx - zz) + r2 * (yz - wx), z = r0 * (xz - wy) + r1 * (yz + wx) + r2 * (1f - xx - yy);
                x.w += b.x.x; y.w += b.x.y; z.w += b.x.z;
                LimbRows.Bone(P.row, P.bone[i], x, y, z);
            }
        }

        // куски встают в очередь на рисование: каждый кадр, и на паузе тоже
        void Draw()
        {
            float far = Gfx.RealShadows ? Mathf.Min(Gfx.ShadowFar, 45f) : 0f;
            Vector3 eye = Camera.main != null ? Camera.main.transform.position : Vector3.zero;
            for (int i = 0; i < parts.Count; i++)
            {
                Chunk P = parts[i];
                if (P.row < 0) continue;
                bool cast = (P.c - eye).sqrMagnitude < far * far;
                if (!Copies.Seen(P.c, P.reach, cast ? Mathf.Min(far, 24f) : 0f)) continue;
                if (cast) Casters.Mark(P.c, P.reach);
                for (int k = 0; k < P.skin.Count; k++) LimbRows.Skin(P.skin[k], P.mats[k], P.row, P.c, P.reach, cast);
                for (int k = 0; k < P.caps.Count; k++)
                {
                    LimbLook.Cap q = P.caps[k];
                    LimbRows.Stump(q.mesh, q.at, q.sd, P.row, P.B[P.capOn[k]].World(P.capAt[k]), q.r, cast);
                }
            }
            LimbRows.Flush();
        }

        /// <summary>Взрыв рядом: лежащие куски подбрасывает.</summary>
        public static void Push(Vector3 p, float R, float f)
        {
            if (inst == null) return;
            foreach (Chunk P in inst.parts)
            {
                if (P.ash > 0f) continue;
                bool on = false;
                foreach (Ragdoll.Body b in P.B)
                {
                    Vector3 d = b.x - p;
                    float l = d.magnitude;
                    if (l > R) continue;
                    float k = f * (1f - l / R);
                    b.v += new Vector3(d.x, Mathf.Max(0f, d.y) + 0.6f * l + 0.2f, d.z).normalized * k;
                    b.w += new Vector3(S1, S1, S1) * (k * 1.2f);
                    on = true;
                }
                if (on) { P.rest = false; P.still = 0f; P.n = Mathf.Min(P.n, 1); }
            }
        }

        // ---------------------------------------------------------------- каждый кадр

        void LateUpdate()
        {
            float dt = Time.deltaTime;
            for (int i = 0; i < Enemy.All.Count; i++) { Enemy e = Enemy.All[i]; if (e != null && e.limb != null && e.limb.lim != null) Wounds(e.limb, dt); }
            if (dt > 0f) for (int i = parts.Count - 1; i >= 0; i--) if (!Tick(parts[i], dt, i)) Remove(i);
            Draw();
        }

        bool Tick(Chunk P, float dt, int num)
        {
            P.t += dt;
            if (P.born > 0f && P.ash <= 0f) { P.born = Mathf.Max(0f, P.born - dt * P.hot); if (P.row >= 0) LimbRows.Head(P.row, -P.born); }      // меньше нуля — раскалён, больше — истлевает
            if (P.t > P.life && (P.ash > 0f || P.rest || P.soon || P.t > P.life + 4f))      // отлежал своё: истлевает весь сразу и пропадает
            {
                P.ash += dt / Ash;
                if (P.ash >= 1f || !Seen(P)) return false;
                if (P.row >= 0) LimbRows.Head(P.row, P.ash);
                Dust(P, dt);
                return true;
            }
            if (P.rest) { if (P.pool < 3 && P.t > P.pools[P.pool]) Puddle(P); return true; }
            Vector3 at;
            float hit = Ragdoll.Step(P.B, P.J, Mathf.Min(dt, 0.034f), Time.frameCount + num, out at);
            Pose(P);
            if (P.c.y < -40f) return false;
            if (hit > 1.6f && P.onHit != null && P.onHit(at, hit)) P.onHit = null;
            if (hit > 1.6f && P.n < 5 && P.t > P.last + 0.09f)
            {
                P.last = P.t; P.n++;
                float v = Mathf.Min(1f, hit / 8f);
                Snd.At(P.mass > 6f ? "limbfallbig" : "limbfall", at, (P.n == 1 ? 0.95f : 0.55f) * v + 0.1f, R(0.9f, 1.12f), 0.05f);
                if (P.n < 3)
                {
                    Gore.Puff(at, 0.10f, 0.75f * (0.6f + v), new Color(0.52f, 0.47f, 0.43f, 0.4f), 0.5f, Vector3.up * 0.4f);
                    for (int k = 0; k < 3f * v; k++) Gore.Throw(at, new Vector3(S1 * 1.6f, R(1f, 2.6f), S1 * 1.6f), R(0.03f, 0.07f), Gore.Bit.Stone);
                }
            }
            // кровь: в полёте хлещет с оторванного конца, на полу мажет
            P.drip -= dt;
            for (int i = 0; i < P.tails.Count; i++)
            {
                Tail e = P.tails[i];
                Ragdoll.Body b = e.b;
                Vector3 p = e.p = b.World(e.l), d = b.q * e.d;
                e.seen = true;
                if (P.t < 2.4f && P.drip <= 0f)
                {
                    float k = 1f - P.t / 2.6f;
                    for (int j = 0; j < (P.t < 0.5f ? 2 : 1); j++) Gore.Drop(p, b.v * 0.33f + d * (2.4f * k) + new Vector3(S1 * 0.7f, 0.4f, S1 * 0.7f), R(0.018f, 0.045f), Random.value < 0.6f ? 1f : 0f);
                }
                float s = b.v.magnitude;
                if (b.touch && s > 0.9f && P.slide < 22 && (e.slid += s * dt) > 0.22f)
                {
                    e.slid = 0f; P.slide++;
                    Gore.Mark(p + Vector3.down * (e.r * 0.9f - 0.02f), b.touchN, e.r * R(1.1f, 1.8f), Gore.Spot.Blood, 0f, 1.8f, Gore.Along(b.touchN, b.v));
                }
            }
            if (P.drip <= 0f) P.drip = 0.035f + P.t * 0.05f;
            float mv = 0f;
            for (int i = 0; i < P.B.Count; i++) mv = Mathf.Max(mv, P.B[i].v.magnitude + 0.25f * P.B[i].w.magnitude);
            P.still = mv < 0.30f ? P.still + dt : 0f;
            if ((P.check -= dt) <= 0f) { if (P.had && (P.c - P.was).magnitude < 0.10f && P.t > 1.4f) P.still = 1f; P.was = P.c; P.had = true; P.check = 0.6f; }
            if (P.still > 0.30f || (P.t > 7f && mv < 1.5f)) { P.rest = true; P.pool = 0; P.pools = new[] { P.t + 0.1f, P.t + 0.7f, P.t + 1.7f }; }
            return true;
        }

        // над истлевающим — лёгкая пыль и последние крошки
        static void Dust(Chunk P, float dt)
        {
            if ((P.dust -= dt) > 0f || FarFromEye(P.c) > 26f) return;
            P.dust = 0.30f / Mathf.Sqrt(P.B.Count);
            Ragdoll.Body b = P.B[Random.Range(0, P.B.Count)];
            Vector3 p = b.x + new Vector3(S1 * 0.6f, S1 * 0.3f, S1 * 0.6f) * b.size;
            Gore.Puff(p, 0.06f, R(0.30f, 0.55f), new Color(0.74f, 0.70f, 0.66f, 0.15f * Mathf.Sin(P.ash * 3.1f)), R(0.7f, 1.1f), new Vector3(S1 * 0.18f, R(0.25f, 0.55f), S1 * 0.18f));
            if (Random.value < 0.6f) Gore.Crumb(p, new Vector3(S1 * 0.5f, R(0.2f, 0.9f), S1 * 0.5f), R(0.006f, 0.013f));
        }

        // лужа натекает под срезом
        static void Puddle(Chunk P)
        {
            int k = P.pool++;
            foreach (Tail e in P.tails)
            {
                if (!e.seen) continue;
                float g = Enemy.GroundY(e.p, -999f, 0.15f, 1.2f);
                if (g < -900f || e.p.y - g > 0.8f) continue;
                Gore.Mark(new Vector3(e.p.x + S1 * 0.06f, g, e.p.z + S1 * 0.06f), Vector3.up, (0.16f + 0.15f * k) * (0.7f + e.r * 5f), Gore.Spot.Blood, 0f, 1.2f);
            }
        }

        // раненый: трещины ползут, срез бьёт кровью в такт сердцу и слабеет
        static void Wounds(LimbState s, float dt)
        {
            for (int id = 0; id < 6; id++)
            {
                LimbPart a = s.L[id];
                if (a == null || s.e.dying != null) continue;
                if (Mathf.Abs(a.crack - a.show) > 0.002f) { a.show += (a.crack - a.show) * Mathf.Min(1f, dt * 14f); s.dirty = true; }
                if (a.crack > 0f) { s.lim[id].crack = a.show; s.lim[id].at = a.at; }
                else if (s.lim[id].hi < LimbData.Far) { s.lim[id].at = s.lim[id].hi; s.lim[id].crack = 0.55f; }
            }
            if (s.dirty) { s.dirty = false; s.look.Set(s.lim); }
            s.look.flash = s.e.Flash; s.look.sky = s.e.Sky;
            s.look.Follow();
            if (dt <= 0f || s.wounds.Count == 0) return;
            bool close = FarFromEye(s.e.transform.position) < 40f;
            foreach (Wound w in s.wounds)
            {
                w.t += dt; w.next -= dt;
                if (w.t < 0.5f && Random.value < dt * 40f) { EndAt q = End(s, w.id, w.s); Gore.Spray(q.p, q.d, 3f, 6f, 0.3f, 0.05f); }
                if (w.next > 0f) continue;
                float f = Mathf.Max(0.12f, 1f - w.t / 7f);
                w.next = 0.72f + 0.05f * w.t;
                if (!close) continue;
                EndAt E = End(s, w.id, w.s);
                Gore.Spray(E.p, E.d + Vector3.up * 0.25f, Mathf.Round((3f + 9f * f) * w.big), 2.2f + 4.2f * f, 0.22f, 0.046f, 1.1f);
                if (f > 0.5f) Gore.Puff(E.p, 0.05f, 0.4f, new Color(0.44f, 0.014f, 0.012f, 0.6f * f), 0.35f, E.d * 1.5f);
            }
        }

        // ---------------------------------------------------------------- смерть: тело распадается на свои настоящие части

        /// <summary>Как разлететься: n — сколько кусков можно, push — куда несёт, доля разрывов пополам, шеи и рук-ног, сила.</summary>
        /// low и calm — насколько не подбрасывать и не кувыркать (1 — осыпается вниз).
        public struct Fate { public int n; public Vector3 push; public float waist, neck, part, pow, low, calm; }

        /// <summary>Рассыпались все разом — настоящие куски только у первых семи. Возвращает, сколько кусков вышло.</summary>
        public static int Shatter(LimbState s, Fate o, bool head, int id, int seg, float at) { return s != null ? I.Burst(s, o, head, id, seg, at) : 0; }

        void CutOff(LimbState s, LimbSpan[] lim, List<LimbSpan[]> all, List<int> what, int id, float at, bool save, int w)
        {
            if (at >= lim[id].hi - 0.06f || at <= lim[id].lo) return;
            if (save)
            {
                LimbSpan[] f = LimbSpan.All(LimbSpan.Nothing);
                f[id] = new LimbSpan { lo = at, hi = lim[id].hi, crack = 0.5f, at = at };
                all.Add(f); what.Add(w);
            }
            lim[id].hi = at; lim[id].crack = 0.5f; lim[id].at = at;
        }

        const int Part = 0, Head = 1, Low = 2, Top = 3, Whole = 4;

        int Burst(LimbState s, Fate o, bool head, int hitId, int hitSeg, float hitAt)
        {
            if (burstFrame != Time.frameCount) { burstFrame = Time.frameCount; burstN = 0; }
            if (++burstN > 7) return 0;
            LimbData.Kind K = s.K;
            LimbData.Limb T = K.limbs[LimbData.Spine];
            LimbSpan[] lim = s.lim != null ? (LimbSpan[])s.lim.Clone() : LimbSpan.All(LimbSpan.Whole);
            int left = Mathf.Min(o.n, Mathf.Max(1, Mathf.RoundToInt(max * 0.6f))) - 1;
            var all = new List<LimbSpan[]>(); var what = new List<int>();
            if (hitId >= 0 && K.Has(hitId) && left > 0) { CutOff(s, lim, all, what, hitId, Clamp(K.limbs[hitId], hitSeg, hitAt), true, Part); left--; }
            float waist = T.seg[0] * R(0.80f, 1.12f), neck = T.seg[2] + (T.seg[3] - T.seg[2]) * R(0.55f, 0.8f);
            bool split = left > 0 && Random.value < o.waist;
            if (split) left--;
            if (head) CutOff(s, lim, all, what, LimbData.Spine, neck, false, Head);
            else if (left > 0 && Random.value < o.neck) { CutOff(s, lim, all, what, LimbData.Spine, neck, true, Head); left--; }
            var order = new List<int> { 0, 1, 2, 3, 4, 5 };
            while (order.Count > 0)
            {
                int i = Random.Range(0, order.Count), id = order[i];
                order.RemoveAt(i);
                if (!K.Has(id) || lim[id].hi <= LimbData.Far || left <= 0 || Random.value >= o.part) continue;
                int seg = Random.value < 0.6f ? 0 : 1;
                LimbData.Limb l = K.limbs[id];
                CutOff(s, lim, all, what, id, (seg > 0 ? l.seg[0] : 0f) + l.Len(seg) * R(WinA[seg], WinB[seg]), true, Part);
                left--;
            }
            if (split)
            {
                var lo = (LimbSpan[])lim.Clone(); var up = (LimbSpan[])lim.Clone();
                lo[LimbData.Spine] = new LimbSpan { lo = lim[LimbData.Spine].lo, hi = waist, crack = 0.5f, at = waist };
                up[LimbData.Spine] = new LimbSpan { lo = waist, hi = lim[LimbData.Spine].hi, crack = 0.5f, at = waist };
                lo[0] = lo[1] = lo[4] = lo[5] = LimbSpan.Nothing; up[2] = up[3] = LimbSpan.Nothing;
                all.Add(lo); what.Add(Low); all.Add(up); what.Add(Top);
            }
            else { all.Add(lim); what.Add(Whole); }
            Vector3 c = s.e.Center;
            for (int i = 0; i < all.Count; i++)
            {
                int w = what[i], id = 0;
                LimbSpan[] f = all[i];
                while (id < LimbData.Count - 1 && f[id].Empty) id++;
                float m = w == Low ? 0.55f : w == Top ? 0.9f : w == Whole ? 0.6f : 1.15f, k = R(2.2f, 4.8f) * m * o.pow;
                Vector3 l = w == Part || w == Head ? End(s, id, f[id].lo).p : c + Vector3.up * (w == Low ? -0.5f : 0.5f), u = (l - c + Vector3.up * 0.3f + new Vector3(S1, S1, S1) * 0.25f).normalized;
                Spawn(s, f, new Vector3(u.x * k + o.push.x * m, (Mathf.Abs(u.y) * k * 0.5f + R(1.6f, 4.2f) * m) * (1f - o.low) + o.push.y, u.z * k + o.push.z * m), R(3f, 8f) * m * (1f - o.calm));
            }
            return all.Count;
        }

        // ---- для смертей под оружие (Deaths.cs)

        static List<Chunk> made;
        /// <summary>Есть ли в этом кадре место ещё для одного тела (не больше семи); занимает его.</summary>
        public static bool Room()
        {
            if (I.burstFrame != Time.frameCount) { I.burstFrame = Time.frameCount; I.burstN = 0; }
            if (I.burstN >= 7) return false;
            I.burstN++;
            return true;
        }
        /// <summary>Враг сейчас изменится: переодеть в шейдер со срезами.</summary>
        public static void Ready(LimbState s) { Need(s); }
        /// <summary>Место at на части id: середина, наружу, радиус — в мире.</summary>
        public static Vector3 At(LimbState s, int id, float at, out Vector3 d, out float r) { EndAt q = End(s, id, at); d = q.d; r = q.r; return q.p; }
        /// <summary>Отпустить кусок: lim — что от модели в нём есть, v — скорость, w — кувырок вокруг axis (ноль — как придётся).</summary>
        public static Chunk Fling(LimbState s, LimbSpan[] lim, Vector3 v, float w, Vector3 axis) { return I.Spawn(s, lim, v, w, axis); }
        /// <summary>Осыпаться на настоящие куски и вернуть их. Место в кадре уже занято (Room).</summary>
        public static List<Chunk> Crumble(LimbState s, Fate f, bool head, int id, int seg, float at)
        {
            var L = made = new List<Chunk>();
            if (I.burstFrame == Time.frameCount) I.burstN = Mathf.Min(I.burstN - 1, 6);
            I.Burst(s, f, head, id, seg, at);
            made = null;
            return L;
        }
        /// <summary>Рана на упавшем целом теле: с неё капает, под ней натекает лужа.</summary>
        public static void Bleed(Chunk P, Vector3 p, Vector3 d, float r)
        {
            if (P == null) return;
            Ragdoll.Body b = P.B[0];
            float m = 1e9f;
            for (int i = 0; i < P.B.Count; i++) { float l = (P.B[i].x - p).magnitude - P.B[i].size * 0.5f; if (l < m) { m = l; b = P.B[i]; } }
            P.tails.Add(new Tail { b = b, l = p - b.x, d = d, r = r });
        }

        /// <summary>Затих: остаётся лежать как был, целиком.</summary>
        public static void Lay(LimbState s) { if (s != null) I.Spawn(s, s.lim != null ? (LimbSpan[])s.lim.Clone() : LimbSpan.All(LimbSpan.Whole), Vector3.up * 0.2f, 0.5f); }

        /// <summary>Оторвать без лишнего шума — для проверок и для Послушника, которому прострелили ногу.</summary>
        public static bool Tear(LimbState s, int id, int seg, float at, Hit h) { return s != null && I.Sever(s, id, seg, at, h, true); }
        public static bool Damage(LimbState s, Hit h, float d) { return s != null && I.Hurt(s, h, d); }

        /// <summary>Прогрев (Warm.cs): шейдер со срезом и сам срез один раз рисуются до первой отстреленной руки.</summary>
        public static void Warm(Enemy e, Transform[] bones, string kind)
        {
            LimbData.Kind K = LimbData.Get(kind);
            if (K == null) return;
            var s = new LimbState { e = e, K = K, bones = bones, scale = 1f, skins = e.gameObject.GetComponentsInChildren<SkinnedMeshRenderer>(true), rigid = new MeshRenderer[0] };
            LimbSpan[] f = LimbSpan.All(LimbSpan.Nothing);
            f[0] = new LimbSpan { lo = K.limbs[0].seg[0] * 0.5f, hi = LimbData.None };
            I.Spawn(s, f, Vector3.zero, 0f);
        }
    }
}
