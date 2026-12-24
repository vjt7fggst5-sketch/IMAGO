using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Лечилки: синие шарики с плюсом. Выпадают из убитых, подпрыгивают, висят над полом. Ближе 6 м сами тянутся к герою, если он ранен.
    /// Каждый — 8 здоровья (и снимает 4 «тяжёлого» урона), живёт 16 с, под конец мигает.
    /// </summary>
    public class HeroOrbs : MonoBehaviour
    {
        public const float Hp = 8f, PullR = 6f, TakeR = 1.1f, Life = 16f;
        const int Max = 64;
        class Orb { public Vector3 p, v, at; public float t, seed, pull, show; public bool rest; }

        static HeroOrbs inst;
        static HeroOrbs I { get { if (inst == null) inst = new GameObject("IMAGO_Orbs").AddComponent<HeroOrbs>(); return inst; } }
        readonly List<Orb> list = new List<Orb>();
        readonly Vector3[] pos = new Vector3[Max * 4];
        readonly Vector2[] ext = new Vector2[Max * 4];
        Mesh mesh; MeshRenderer mr;

        /// <summary>n шариков фонтанчиком из точки.</summary>
        public static void Burst(Vector3 p, int n)
        {
            for (int i = 0; i < n; i++)
            {
                float a = Random.value * 6.28f, s = Random.Range(1.5f, 4f);
                if (I.list.Count >= 60) I.list.RemoveAt(0);
                I.list.Add(new Orb { p = p, at = p, v = new Vector3(Mathf.Cos(a) * s, Random.Range(3f, 6f), Mathf.Sin(a) * s), seed = Random.value * 90f });
            }
        }
        public static void Clear() { if (inst != null) inst.list.Clear(); }

        void Awake()
        {
            var uv = new Vector2[Max * 4]; var t = new int[Max * 6];
            for (int i = 0; i < Max; i++)
            {
                uv[i * 4] = new Vector2(-1f, -1f); uv[i * 4 + 1] = new Vector2(1f, -1f); uv[i * 4 + 2] = new Vector2(1f, 1f); uv[i * 4 + 3] = new Vector2(-1f, 1f);
                t[i * 6] = i * 4; t[i * 6 + 1] = i * 4 + 2; t[i * 6 + 2] = i * 4 + 1; t[i * 6 + 3] = i * 4; t[i * 6 + 4] = i * 4 + 3; t[i * 6 + 5] = i * 4 + 2;
            }
            mesh = new Mesh { name = "IMAGO_Orbs" };
            mesh.MarkDynamic();
            mesh.vertices = pos; mesh.uv = uv; mesh.uv2 = ext; mesh.triangles = t;
            mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 4000f);
            gameObject.AddComponent<MeshFilter>().sharedMesh = mesh;
            mr = gameObject.AddComponent<MeshRenderer>();
            Shader sh = Shader.Find("IMAGO/Orb");
            if (sh == null) Debug.LogError("IMAGO: не найден шейдер IMAGO/Orb"); else mr.sharedMaterial = new Material(sh) { name = "IMAGO_Orb" };
            mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false;
            Energy.Attach(this, Draw);
        }

        void Update()
        {
            float dt = Time.deltaTime;
            var hh = HeroHealth.Instance;
            if (hh == null || dt <= 0f) return;
            Vector3 c = hh.Feet + Vector3.up * 0.9f;
            for (int i = list.Count - 1; i >= 0; i--)
            {
                Orb q = list[i];
                q.t += dt;
                if (q.t > Life || q.p.y < -30f) { list.RemoveAt(i); continue; }
                Vector3 d = c - q.p;
                float l = d.magnitude;
                if (hh.Needs && q.t > 0.35f && l < PullR + q.pull * 3f)
                {
                    q.pull = Mathf.Min(3f, q.pull + dt * 3.5f); q.rest = false;
                    float s = 5f + 14f * q.pull;
                    q.v += (d / Mathf.Max(0.01f, l) * s - q.v) * Mathf.Min(1f, dt * 9f);
                    if (l < TakeR + Mathf.Min(0.5f, s * dt))
                    {
                        list.RemoveAt(i);
                        hh.HealOrb(Hp);
                        Snd.Play("orb", 0.75f, Random.Range(0.95f, 1.12f), 0.03f);
                        Vector3 p = q.at; float sd = q.seed;
                        Energy.Play(0.35f, (b, t) => EnergyFx.Sparks(b, p, Vector3.up, t, 0.35f, sd, 8, 3f, EnergyPal.Ice, 1f, 4f));
                        continue;
                    }
                    q.p += q.v * dt;
                }
                else
                {
                    q.pull = Mathf.Max(0f, q.pull - dt * 2f);
                    if (!q.rest)
                    {
                        q.v += Vector3.down * 15f * dt;
                        float s = q.v.magnitude * dt;
                        RaycastHit h;
                        if (s > 1e-5f && Physics.SphereCast(q.p, 0.2f, q.v.normalized, out h, s + 0.02f, Layers.WorldMask, QueryTriggerInteraction.Ignore))
                        {
                            float vn = Vector3.Dot(q.v, h.normal);
                            if (vn < 0f) q.v = (q.v - h.normal * vn) * 0.7f - h.normal * vn * 0.45f;
                            if (h.normal.y > 0.6f && Mathf.Abs(q.v.y) < 1.1f) { q.rest = true; q.v = Vector3.zero; }
                        }
                        else q.p += q.v * dt;
                    }
                }
            }
        }

        void LateUpdate()
        {
            float t = Time.time;
            for (int i = 0; i < Max; i++)
            {
                Vector3 p = Vector3.zero; Vector2 e = Vector2.zero;
                if (i < list.Count)
                {
                    Orb q = list[i];
                    float blink = q.t > Life - 3.5f ? 0.35f + 0.65f * Mathf.Abs(Mathf.Sin(q.t * 7f)) : 1f;
                    q.show = Mathf.SmoothStep(0f, 1f, q.t / 0.25f) * blink;
                    q.at = q.p + Vector3.up * (0.28f + Mathf.Sin(t * 2.6f + q.seed) * 0.07f);
                    p = q.at; e = new Vector2(q.seed, q.show);
                }
                for (int k = 0; k < 4; k++) { pos[i * 4 + k] = p; ext[i * 4 + k] = e; }
            }
            mr.enabled = list.Count > 0;
            if (list.Count == 0) return;
            mesh.vertices = pos; mesh.uv2 = ext;
            mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 4000f);
        }

        static readonly EnergyPal Blue = new EnergyPal(0.86f, 0.97f, 1f, 0.10f, 0.45f, 1f);

        void Draw(EnergyBatch b, float time)
        {
            foreach (var q in list)
            {
                float far = (q.p - b.cam).magnitude;
                if (far > 70f) continue;
                Vector3 p = q.at;
                b.Sprite(p, 1.15f * (1f + 0.08f * Mathf.Sin(time * 6f + q.seed)), EnergyBatch.Glow, 0f, 0f, 0.62f * q.show, Blue.b, Blue.b);
                if (far < 26f)
                    for (int i = 0; i < 3; i++)
                    {
                        float a = time * (2.2f + i * 0.5f) + q.seed + i * 2.09f;
                        b.Spark(p + new Vector3(Mathf.Cos(a) * 0.33f, Mathf.Sin(a * 1.3f) * 0.14f, Mathf.Sin(a) * 0.33f), new Vector3(-Mathf.Sin(a), 0f, Mathf.Cos(a)), 0.14f, 0.010f, 1f - q.show, Blue);
                    }
                if (q.pull > 0.1f && q.v.sqrMagnitude > 0.01f) b.Spark(p, q.v.normalized, 0.5f, 0.05f, 0.2f, Blue, 0.9f);
            }
        }

        void OnDestroy() { if (inst == this) inst = null; }
    }
}
