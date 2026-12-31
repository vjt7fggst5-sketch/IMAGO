using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Вид оружия: модель в правой кисти (или на креплениях миниганов), отдача, цевьё, летящие и застрявшие диски.
    /// Сам ничего не решает — читает HeroGuns и подсказывает позу рук HeroView. Перенос js/game/weapon-view.js.
    /// </summary>
    [DefaultExecutionOrder(65)]
    public class HeroGunView : MonoBehaviour
    {
        class Wait { public float t; public Casings.Kind k; }
        class Item { public GunModel g; public Transform[] tr; public Material[] mat; public MeshRenderer[] mr; }

        static readonly string[] Holds = { "grip", "long", null, "saw", "can", "long" };
        readonly Item[] items = new Item[HeroGuns.Slots * 3];
        readonly GunModel.Drive D = new GunModel.Drive();
        readonly Vector4[] rows = new Vector4[GunModel.Parts * 3];
        readonly Mesh[] discMesh = new Mesh[3];
        readonly Material[] discMat = new Material[3];
        readonly List<Transform> discPool = new List<Transform>();
        readonly List<MeshRenderer> discR = new List<MeshRenderer>();
        readonly List<MeshFilter> discF = new List<MeshFilter>();
        HeroGuns guns; HeroView view; HeroMotor motor; Transform cam;
        float kz, kr, ky, kyv, pumpT = 9f, time, saw;
        bool built, bolted = true;
        float open;
        int fitted;
        readonly List<Wait> later = new List<Wait>();
        // откуда вылетают гильзы у ручного оружия, если модель не говорит сама: пистолет, дробовик, плазменная пушка
        static readonly Vector3[] Ej = { new Vector3(-0.018f, 0.072f, 0.060f), new Vector3(0.040f, 0.128f, 0.120f), Vector3.zero, Vector3.zero, new Vector3(0.060f, 0.150f, 0.080f), new Vector3(0.040f, 0.118f, 0.060f) };
        static readonly int PmId = Shader.PropertyToID("_Pm"), TId = Shader.PropertyToID("_T"), AbId = Shader.PropertyToID("_Ab"), GaId = Shader.PropertyToID("_Ga"), PwId = Shader.PropertyToID("_Pw"), FlId = Shader.PropertyToID("_Fl"), HotId = Shader.PropertyToID("_Hot"), ChgId = Shader.PropertyToID("_Chg"), FcId = Shader.PropertyToID("_Fc");

        void Start() { guns = GetComponent<HeroGuns>(); view = GetComponent<HeroView>(); cam = guns.cam; }

        void Build()
        {
            built = true;
            for (int s = 0; s < HeroGuns.Slots; s++)
                for (int v = 0; v < HeroGuns.Kinds(s); v++)
                {
                    GunModel g = GunModel.Get(GunModel.Names[s, v]);
                    if (g == null) continue;
                    int n = s == 2 ? 2 : 1;
                    var it = items[s * 3 + v] = new Item { g = g, tr = new Transform[n], mat = new Material[n], mr = new MeshRenderer[n] };
                    for (int i = 0; i < n; i++)
                    {
                        var go = new GameObject("Gun " + g.name + (n > 1 ? (i == 0 ? " L" : " R") : ""));
                        go.transform.SetParent(s == 2 ? view.GunBone(i) : view.RightHand, false);
                        if (s == 2) go.transform.localPosition = new Vector3(i == 0 ? -0.005f : 0.005f, 0.082f, 0.170f);
                        go.AddComponent<MeshFilter>().sharedMesh = g.mesh;
                        it.tr[i] = go.transform; it.mat[i] = GunModel.Material(HeroGuns.TintOf(s * 3 + v), true, g);
                        it.mr[i] = go.AddComponent<MeshRenderer>();
                        it.mr[i].sharedMaterial = it.mat[i]; it.mr[i].shadowCastingMode = ShadowCastingMode.Off; it.mr[i].receiveShadows = false; it.mr[i].enabled = false;
                    }
                }
            for (int k = 0; k < 3; k++)
            {
                GunModel g = GunModel.Get("disc" + (k + 1));
                discMesh[k] = g != null ? g.mesh : null;
                discMat[k] = GunModel.Material(k, false, g);
                discMat[k].SetFloat(ChgId, 0.6f); discMat[k].SetFloat("_Cull", 0f);
            }
        }

        /// <summary>Какое оружие видно сейчас: i — 0 (в правой руке или левый миниган) или 1 (правый миниган). Для отражения в зеркале.</summary>
        public bool Seen(int i, out GunModel g, out int kind, out Transform tr)
        {
            for (int k = 0; k < items.Length; k++)
            {
                Item it = items[k];
                if (it == null || i >= it.mr.Length || !it.mr[i].enabled) continue;
                g = it.g; kind = k; tr = it.tr[i];
                return true;
            }
            g = null; kind = 0; tr = null;
            return false;
        }

        /// <summary>Дуло в мире: 0 — правая рука или левый миниган, 1 — правый миниган.</summary>
        public Vector3 Muzzle(int i)
        {
            if (view == null || !view.Ready || guns == null) return cam != null ? cam.position + cam.forward * 0.6f : transform.position;
            int s = guns.slot, v = guns.kinds[s];
            Item it = items[s * 3 + v];
            if (s == 2) return it != null ? view.Muzzle(i, it.g.muzzle.z) : view.Muzzle(i);
            if (it == null) return cam.position + cam.forward * 0.6f;
            return view.ViewToWorld(it.tr[0].TransformPoint(s == 1 && v == 1 && guns.Charge > 0f ? it.g.muzzle2 : it.g.muzzle));
        }

        /// <summary>Отдача: k — сила (1 — обычный выстрел).</summary>
        public void Kick(float k)
        {
            Item it = guns != null ? items[guns.slot * 3 + guns.kinds[guns.slot]] : null;
            Vector2 q = it != null ? it.g.kick : new Vector2(0.012f, 1.2f);
            kz = Mathf.Min(0.12f, kz + q.x * k * 0.9f); kr = Mathf.Min(16f, kr + q.y * k * 0.8f); kyv += Random.Range(-30f, 30f) * k;
            if (guns == null) return;
            if (guns.slot == 1 || guns.slot == 5) { pumpT = 0f; bolted = false; }
            if (guns.slot == 0 && guns.kinds[0] == 0 && k > 0.5f) later.Add(new Wait { t = 0.03f, k = Casings.Kind.Small });
            if (guns.slot == 4 && k >= 1.4f) later.Add(new Wait { t = 0.62f, k = Casings.Kind.Cell });
        }

        /// <summary>Гильза из оружия: вылетает вбок и вверх вместе со скоростью героя. i — какой наплечный ствол.</summary>
        public void Spit(Casings.Kind k, int i)
        {
            if (Casings.I == null || guns == null || view == null || !view.Ready || !built) return;
            int s = guns.slot, v = guns.kinds[s];
            Item it = items[s * 3 + v];
            if (it == null) return;
            var hh = HeroHealth.Instance;
            Vector3 p, d, go = hh != null && hh.Motor != null ? hh.Motor.Velocity : Vector3.zero, right = cam.right, up = cam.up, fwd = cam.forward;
            if (s == 2)
            {
                float o = i == 0 ? -1f : 1f;
                p = view.ViewToWorld(it.tr[i].TransformPoint(new Vector3(-o * 0.05f, 0.075f, 0.03f)));
                d = right * (o * Random.Range(0.9f, 1.8f)) + up * Random.Range(1.3f, 2.3f) + fwd * Random.Range(1.0f, 2.1f);
            }
            else
            {
                Vector3 q = it.g.hasEject ? it.g.eject : Ej[s];
                if (q == Vector3.zero) return;
                p = view.ViewToWorld(it.tr[0].TransformPoint(q));
                float f = k == Casings.Kind.Cell ? 0.9f : k == Casings.Kind.Small ? 1.1f : 1f;
                d = (right * Random.Range(1.05f, 1.65f) + up * Random.Range(2.7f, 3.3f) + fwd * Random.Range(1.5f, 2.2f)) * f;
            }
            Casings.I.Eject(k, p, d + go * 0.9f, fwd + right * Random.Range(-0.5f, 0.5f) + up * Random.Range(0f, 0.4f), v);
            int n = k == Casings.Kind.Cell ? 4 : k == Casings.Kind.Shell ? 2 : 0;
            for (int j = 0; j < n; j++) Gore.Puff(p, 0.05f, Random.Range(0.35f, 0.6f), new Color(0.62f, 0.60f, 0.60f, 0.30f), Random.Range(0.5f, 1f), (d + go * 0.9f) * (0.35f + 0.2f * j));
        }

        // рисунки моделей для выбранной пятёрки; остальные из видеопамяти уходят
        void Fit()
        {
            int want = 1;
            for (int s = 0; s < HeroGuns.Slots; s++) want = want * 4 + guns.kinds[s];
            if (want == fitted) return;
            fitted = want;
            var need = new HashSet<string> { "bochka", "bochka2" };
            for (int s = 0; s < HeroGuns.Slots; s++) { Item it = items[s * 3 + guns.kinds[s]]; if (it != null) need.Add(it.g.name); }
            GunModel d = GunModel.Get("disc" + (guns.kinds[3] + 1));
            if (d != null) need.Add(d.name);
            GunModel.Keep(need);
            for (int s = 0; s < HeroGuns.Slots; s++) { Item it = items[s * 3 + guns.kinds[s]]; if (it != null) it.g.Dress(it.mat); }
            if (d != null) d.Dress(new[] { discMat[guns.kinds[3]] });
        }

        // перед расчётом рук (HeroView считает их в LateUpdate): что держим, отдача, раскрутка
        void Update()
        {
            if (view == null || guns == null || !view.Ready) return;
            if (!built) Build();
            Fit();
            float dt = Mathf.Min(0.05f, Time.deltaTime);
            int s = guns.slot, v = guns.kinds[s];
            bool quiet = guns.Quiet;
            if ((quiet || open > 0.02f) && !Battle.Paused) dt = Mathf.Max(dt, Mathf.Min(0.05f, Time.unscaledDeltaTime));       // в замедлении руки и винтовка живут в настоящем времени
            open += ((quiet ? 1f : 0f) - open) * Mathf.Min(1f, dt * (quiet ? 9f : 7f));
            if (!quiet && open < 0.004f) open = 0f;
            float zoom = Mathf.SmoothStep(0f, 1f, open);
            if (motor == null) motor = GetComponent<HeroMotor>();
            if (motor != null) motor.zoom = zoom;
            time += dt;
            kz += (0f - kz) * Mathf.Min(1f, dt * 11f); kr += (0f - kr) * Mathf.Min(1f, dt * 9f); kyv += (-ky * 240f - kyv * 20f) * dt; ky += kyv * dt;
            float ch = (s == 1 && v == 2) || s == 4 ? Mathf.Min(1f, guns.Charge) : 0f, sh = ch * ch * 0.0035f;       // заряд дрожит в руках
            view.hold = guns.Away ? null : Holds[s]; view.twoHands = !guns.Away && (s == 1 || s >= 3); view.gunsOut = s == 2 && !guns.Away; view.bracing = s == 2 && guns.Firing; view.ventT = guns.VentT;
            view.spin = guns.Spin; view.heat = guns.kinds[2] == 0 ? guns.Heat(0) : 0f; view.ownGuns = items[6 + guns.kinds[2]] != null;
            view.kickZ = kz + ch * 0.018f + Random.Range(-0.5f, 0.5f) * sh; view.kickR = kr + Random.Range(-0.5f, 0.5f) * sh * 160f; view.kickY = ky + Random.Range(-0.5f, 0.5f) * sh * 120f;
            view.drop = Mathf.Pow(1f - Mathf.SmoothStep(0f, 1f, guns.Swap), 1.2f);
            float before = pumpT;
            pumpT += dt;
            float pk = s == 1 ? Mathf.SmoothStep(0f, 1f, (pumpT - 0.22f) / 0.13f) * (1f - Mathf.SmoothStep(0f, 1f, (pumpT - 0.42f) / 0.16f)) : 0f;
            if (s == 5)                                                   // затвор: в замедлении быстрее
            {
                float t0 = quiet ? 0.08f : 0.55f;
                pk = Mathf.SmoothStep(0f, 1f, (pumpT - t0) / 0.11f) * (1f - Mathf.SmoothStep(0f, 1f, (pumpT - t0 - (quiet ? 0.14f : 0.30f)) / 0.14f));
                if (!bolted && pumpT > t0) { bolted = true; Snd.Play("bolt", 1.1f, quiet ? 1.12f : 1f); Spit(Casings.Kind.Rifle, 0); }
            }
            if (s == 1 && pumpT > 0.22f && before <= 0.22f) { Snd.Play("pump", 1.25f, guns.kinds[1] == 2 ? 0.9f : 1f); later.Add(new Wait { t = 0.07f, k = Casings.Kind.Shell }); }
            for (int i = later.Count - 1; i >= 0; i--)
            {
                Wait q = later[i];
                q.t -= dt;
                if (q.t > 0f) continue;
                later.RemoveAt(i);
                if (q.k != Casings.Kind.Shell || s == 1) Spit(q.k, 0);
            }
            view.pump = pk;
            D.kick = Mathf.Clamp01(kz / 0.055f); D.pump = pk; D.charge = s == 5 ? zoom : ch; D.time = time; D.ready = Mathf.Clamp01(guns.Gauge); D.spin = guns.Spin;
            D.disc += ((guns.DiscCd < 0.16f ? 1f : 0f) - D.disc) * Mathf.Min(1f, dt * 26f);
            saw = Mathf.Repeat(saw + dt * (s == 3 ? 420f + (guns.Firing ? 900f : 0f) + 1500f * D.kick : 60f), 36000f);
            D.saw = saw; D.mark = guns.MarkReady ? 1f : 0f;
        }

        void LateUpdate()
        {
            if (!built || view == null || !view.Ready) return;
            int kind = guns.Kind, gat = 6 + guns.kinds[2];
            Vector3 fire = guns.Pal.b;
            HeroView.Grip grip;
            bool has = view.GripAt(out grip);
            for (int k = 0; k < items.Length; k++)
            {
                Item it = items[k];
                if (it == null) continue;
                bool mini = k >= 6 && k < 9, on = mini ? view.ownGuns && k == gat && ((guns.slot == 2 && !guns.Away) || view.Fold < 0.98f) : k == kind && has && !guns.Away;
                for (int i = 0; i < it.tr.Length; i++)
                {
                    if (it.mr[i].enabled != on) it.mr[i].enabled = on;
                    if (!on) continue;
                    if (mini) D.spin = (i == 0 ? 1f : -1f) * guns.Spin;
                    else { it.tr[i].localPosition = grip.pos; it.tr[i].localRotation = grip.rot; it.tr[i].localScale = Vector3.one * grip.scale; }
                    it.g.Rows(D, rows);
                    Material m = it.mat[i];
                    float g = mini ? guns.Heat(guns.kinds[2]) : guns.Gauge;
                    m.SetVectorArray(PmId, rows); m.SetFloat(TId, time); m.SetFloat(AbId, Mathf.Clamp01(guns.AbilityReady)); m.SetFloat(GaId, g); m.SetFloat(HotId, guns.GaugeAlarm ? 1f : 0f);
                    m.SetFloat(PwId, (guns.slot == 4 ? 0.25f + 0.95f * g : 0.95f) + 0.8f * D.charge); m.SetFloat(FlId, guns.Flash * (mini ? 0.13f : 0.8f)); m.SetVector(FcId, fire); m.SetFloat(ChgId, D.charge);
                }
            }
            Discs();
        }

        // диски: крутятся вокруг своей оси; в стене и в полу ось ложится вдоль поверхности
        void Discs()
        {
            int n = 0;
            float dt = Time.deltaTime;
            foreach (var q in guns.discs)
            {
                if (discMesh[q.kind] == null) continue;
                if (n >= discPool.Count)
                {
                    var go = new GameObject("Disc");
                    go.transform.SetParent(Fx.Root, false);
                    discF.Add(go.AddComponent<MeshFilter>());
                    var r = go.AddComponent<MeshRenderer>();
                    r.shadowCastingMode = ShadowCastingMode.Off; r.receiveShadows = false;
                    discR.Add(r); discPool.Add(go.transform);
                }
                Transform t = discPool[n];
                if (t == null) { discPool.RemoveAt(n); discR.RemoveAt(n); discF.RemoveAt(n); continue; }          // поле боя сбросили
                if (!q.axSet) { q.axSet = true; q.ax = Vector3.Cross(q.side.sqrMagnitude > 0.01f ? q.side : cam.right, q.v.normalized).normalized; if (q.ax.sqrMagnitude < 0.5f) q.ax = Vector3.up; }
                if (q.st == HeroGuns.Ds.Loose) q.ax = (q.ax + new Vector3(Mathf.Sin(q.seed), Mathf.Cos(q.seed * 2f), Mathf.Sin(q.seed * 3f)) * (dt * 3f)).normalized;
                else if ((q.st == HeroGuns.Ds.Plant || q.st == HeroGuns.Ds.Wall) && Mathf.Abs(Vector3.Dot(q.ax, q.n)) > 0.3f)
                {
                    Vector3 f = q.ax - q.n * Vector3.Dot(q.ax, q.n);
                    q.ax = f.magnitude > 0.1f ? f.normalized : Vector3.Cross(q.n, cam.right).normalized;
                }
                Vector3 u0 = Vector3.Cross(Mathf.Abs(q.ax.y) < 0.9f ? Vector3.up : Vector3.right, q.ax).normalized, w0 = Vector3.Cross(q.ax, u0), y = u0 * Mathf.Cos(q.a) + w0 * Mathf.Sin(q.a);
                float k = q.size * (q.st == HeroGuns.Ds.Loose ? Mathf.Clamp01((1.6f - q.t) * 3f) : 1f);
                t.SetPositionAndRotation(q.p, Quaternion.LookRotation(Vector3.Cross(q.ax, y), y));
                t.localScale = Vector3.one * Mathf.Max(0.001f, k);
                if (discF[n].sharedMesh != discMesh[q.kind]) discF[n].sharedMesh = discMesh[q.kind];
                if (discR[n].sharedMaterial != discMat[q.kind]) discR[n].sharedMaterial = discMat[q.kind];
                if (!discR[n].enabled) discR[n].enabled = true;
                n++;
            }
            for (int i = n; i < discR.Count; i++) if (discR[i] != null && discR[i].enabled) discR[i].enabled = false;
            for (int k = 0; k < 3; k++) if (discMat[k] != null) discMat[k].SetFloat(TId, time);
        }
    }
}
