using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Тени под врагами и героем: мягкое пятно у ног и длинная тень от закатного солнца. Одна сетка на всех.
    /// Есть ли солнце и пол — узнаём лучами, не чаще нескольких раз в секунду. То же — js/game/shade.js.
    /// Если включены настоящие тени (Gfx.cs), здесь остаётся только касание под ногами, а длинная тень — для тех, кто дальше.
    /// </summary>
    public class Shade : MonoBehaviour
    {
        const int Max = 160;

        struct Vtx { public Vector3 p; public Vector4 k; }

        class Spot
        {
            public float t, y, len, sun, sunGo, show, l;
            public bool ground;
            public int seen;
        }

        readonly Dictionary<Enemy, Spot> spots = new Dictionary<Enemy, Spot>();
        readonly List<Enemy> gone = new List<Enemy>();
        readonly Spot me = new Spot();
        readonly Vtx[] v = new Vtx[Max * 4];
        Mesh mesh;
        MeshRenderer mr;
        int n;
        Vector3 run;             // куда ложится тень
        float cot;
        static readonly Bounds Everywhere = new Bounds(Vector3.zero, Vector3.one * 4000f);

        void Start()
        {
            Vector3 s = Palette.ToSun.normalized;
            float h = Mathf.Sqrt(s.x * s.x + s.z * s.z);
            run = new Vector3(-s.x / h, 0f, -s.z / h);
            cot = h / Mathf.Max(0.05f, s.y);
            Shader sh = Shader.Find("IMAGO/Shade");
            if (sh == null) { Debug.LogError("IMAGO: не найден шейдер IMAGO/Shade"); enabled = false; return; }
            mesh = new Mesh { name = "IMAGO_Shade" };
            mesh.MarkDynamic();
            mesh.SetVertexBufferParams(Max * 4, new VertexAttributeDescriptor(VertexAttribute.Position, VertexAttributeFormat.Float32, 3), new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.Float32, 4));
            var idx = new ushort[Max * 6];
            for (int i = 0; i < Max; i++)
            {
                idx[i * 6] = (ushort)(i * 4); idx[i * 6 + 1] = (ushort)(i * 4 + 1); idx[i * 6 + 2] = (ushort)(i * 4 + 2);
                idx[i * 6 + 3] = (ushort)(i * 4); idx[i * 6 + 4] = (ushort)(i * 4 + 2); idx[i * 6 + 5] = (ushort)(i * 4 + 3);
            }
            mesh.SetIndexBufferParams(idx.Length, IndexFormat.UInt16);
            mesh.SetIndexBufferData(idx, 0, 0, idx.Length);
            mesh.subMeshCount = 1;
            mesh.bounds = Everywhere;
            var go = new GameObject("IMAGO_Shade");
            go.transform.SetParent(transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = new Material(sh) { name = "IMAGO_Shade" };
            mr.shadowCastingMode = ShadowCastingMode.Off;
            mr.receiveShadows = false;
        }

        static float Ground(Vector3 p, float up, float down)
        {
            RaycastHit h;
            return Physics.Raycast(p + Vector3.up * up, Vector3.down, out h, up + down, Layers.WorldMask, QueryTriggerInteraction.Ignore) ? h.point.y : -999f;
        }

        void Look(Spot s, Vector3 p, float high, float dt)
        {
            s.t -= dt;
            if (s.t > 0f) return;
            s.t = Random.Range(0.07f, 0.12f);
            s.y = Ground(p, 0.4f, 24f);
            s.ground = s.y > -900f;
            s.len = 0f;
            s.sunGo = 0f;
            if (!s.ground || p.y - s.y > 0.7f) return;
            s.sunGo = Physics.Raycast(p + Vector3.up * (high * 0.6f), Palette.ToSun.normalized, 140f, Layers.WorldMask, QueryTriggerInteraction.Ignore) ? 0f : 1f;
            if (s.sunGo < 0.5f) { s.len = s.l; return; }
            float L = Mathf.Min(high * cot, 4.2f), k = 1f;
            for (int i = 0; i < 3; i++, k *= 0.6f)              // хватает ли ровного пола
            {
                Vector3 e = p + run * (L * k), c = p + run * (L * k * 0.5f);
                e.y = c.y = s.y;
                if (Mathf.Abs(Ground(e, 0.3f, 1f) - s.y) < 0.09f && Mathf.Abs(Ground(c, 0.3f, 1f) - s.y) < 0.09f) { s.len = L * k; return; }
            }
        }

        void Put(Vector3 c, Vector3 along, float half, float a, float kind)
        {
            if (n >= Max || a < 0.01f) return;
            Vector3 d = along.normalized, side = new Vector3(-d.z, 0f, d.x) * half;
            c.y += 0.015f;
            int o = n++ * 4;
            v[o].p = c - along - side; v[o].k = new Vector4(-1f, -1f, a, kind);
            v[o + 1].p = c + along - side; v[o + 1].k = new Vector4(1f, -1f, a, kind);
            v[o + 2].p = c + along + side; v[o + 2].k = new Vector4(1f, 1f, a, kind);
            v[o + 3].p = c - along + side; v[o + 3].k = new Vector4(-1f, 1f, a, kind);
        }

        void LateUpdate()
        {
            Camera cam = Camera.main;
            if (cam == null || mesh == null) return;
            float dt = Time.deltaTime;
            Vector3 eye = cam.transform.position;
            n = 0;
            if (Gfx.ShadowMode == 0) { mr.enabled = false; return; }
            float real = Gfx.RealShadows ? Gfx.ShadowFar * 0.9f : 0f;
            for (int i = 0; i < Enemy.All.Count; i++)
            {
                Enemy e = Enemy.All[i];
                if (e == null || e.dead) continue;
                Vector3 p = e.transform.position;
                float away = (p - eye).magnitude;
                if (away > 70f) continue;
                Spot s;
                if (!spots.TryGetValue(e, out s)) { s = new Spot(); spots.Add(e, s); }
                Look(s, p, e.height, dt);
                if (!s.ground) continue;
                float up = p.y - s.y;
                if (up < -0.5f) continue;                         // ещё вылезает из-под земли
                up = Mathf.Max(0f, up);
                float f = Mathf.Max(0f, 1f - up / 9f), r = e.radius * (1.55f + 0.125f * up);
                Vector3 at = new Vector3(p.x, s.y, p.z);
                Put(at, Vector3.right * r, r, 0.86f * f * f, 0f);
                float go = s.len > 0f && s.sunGo > 0.5f ? 1f : 0f;
                s.show = Mathf.MoveTowards(s.show, go, dt * 5f);
                if (s.len > 0f) s.l = s.l > 0f ? Mathf.Lerp(s.l, s.len, Mathf.Min(1f, dt * 8f)) : s.len;
                float fake = real > 0f ? Mathf.Clamp01((away - real) / (real * 0.1f + 0.1f)) : 1f;      // где есть настоящая, рисованная не нужна
                if (s.show * fake > 0.02f && s.l > 0f) Put(at + run * (s.l * 0.5f), run * (s.l * 0.5f), e.radius * 1.15f, 0.88f * s.show * fake, 1f);
            }
            if (HangCars.I != null)
                foreach (HangCars.Car c in HangCars.I.cars)       // под летящей машиной пятно густеет, под лежащей темно
                {
                    if (c.state == 0 || (c.c - eye).magnitude > 80f) continue;
                    float y = Enemy.GroundY(new Vector3(c.c.x, 0.9f, c.c.z), -999f, 0.1f, 6f);
                    if (y < -900f) continue;
                    if (y > 0.6f) y = 0f;
                    float up = Mathf.Max(0f, c.c.y - 0.6f - y), k = Mathf.Max(0f, 1f - up / 11f);
                    var f = new Vector3(c.z.x, 0f, c.z.z);
                    float l = Mathf.Max(1e-3f, f.magnitude);
                    if (k > 0f) Put(new Vector3(c.c.x, y, c.c.z), f / l * (1.5f + 1.9f * l + up * 0.08f), 1.9f + up * 0.08f, 0.92f * k * k, 0f);
                }
            HeroHealth hero = HeroHealth.Instance;
            if (hero != null)
            {
                Vector3 p = hero.transform.position;
                Look(me, p, 1.7f, dt);
                if (me.ground)
                {
                    float up = Mathf.Max(0f, p.y - me.y), r = 0.62f + up * 0.05f;
                    Put(new Vector3(p.x, me.y, p.z), Vector3.right * r, r, 0.55f * Mathf.Max(0f, 1f - up / 14f), 0f);
                }
            }
            if (spots.Count > Enemy.All.Count + 12)               // забыть тех, кого уже нет
            {
                gone.Clear();
                foreach (Enemy e in spots.Keys) if (e == null || e.dead) gone.Add(e);
                for (int i = 0; i < gone.Count; i++) spots.Remove(gone[i]);
            }
            mr.enabled = n > 0;
            if (n == 0) return;
            const MeshUpdateFlags quiet = MeshUpdateFlags.DontRecalculateBounds | MeshUpdateFlags.DontValidateIndices | MeshUpdateFlags.DontNotifyMeshUsers;
            mesh.SetVertexBufferData(v, 0, 0, n * 4, 0, quiet);
            mesh.SetSubMesh(0, new SubMeshDescriptor(0, n * 6) { firstVertex = 0, vertexCount = n * 4, bounds = Everywhere }, quiet);
            mesh.bounds = Everywhere;
        }

        void OnDestroy() { if (mesh != null) Destroy(mesh); }
    }
}
