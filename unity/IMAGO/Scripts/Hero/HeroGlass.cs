using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Стекло кабины трескается, когда герой разом теряет много здоровья (тот же расчёт — js/map/glass.js). Трещина появляется со стороны удара, растёт за 0,13 с и ещё дважды щёлкает.
    /// Висит секунду и сама срастается за пару секунд, от кончиков к центру; лечишься — чуть быстрее. Это деталь, а не помеха: новая появляется не чаще раза в Rest секунд. Рисует её последний проход кадра (IMAGO/Post, RetroCamera), поэтому рама и приборы остаются целыми.
    /// </summary>
    [DefaultExecutionOrder(91)]
    public class HeroGlass : MonoBehaviour
    {
        /// <summary>Сколько здоровья надо потерять (на «ЖЕСТЬ»; на лёгких уровнях враги бьют слабее — и порог ниже) и за сколько секунд; с какого удара — пробоина; сколько секунд висит, за сколько срастается; как часто может треснуть снова (пробоина — всегда).</summary>
        public const float Min = 24f, Window = 0.6f, Hole = 46f, Hold = 1.0f, Fade = 2.4f, Rest = 6f;
        /// <summary>Трещины на стекле (настройка).</summary>
        public static bool On = true;

        class Crack
        {
            public bool on, heal;
            public float x, y, r = 1f, a, variant, mirror = 1f, t, front, level;
            public readonly float[] popAt = new float[2], popBy = new float[2];
            public readonly bool[] popped = new bool[2];
        }

        static HeroGlass inst;
        readonly Crack[] cracks = { new Crack(), new Crack(), new Crack() };
        readonly List<Vector2> hits = new List<Vector2>();      // сколько секунд назад, сколько здоровья
        readonly Vector4[] place = new Vector4[3], state = new Vector4[3];
        Crack last;
        float hp = -1f, rest, sun = 1f, sunGo = 1f, sky = 1f, skyGo = 1f, look;
        Texture2D k1, k2, k3;
        Vector4 ambient, sunDir, sunCol;
        bool any;

        const int N = 84;
        Mesh chips; Material chipMat; Transform chipT; MeshRenderer chipR;
        readonly List<Vector4> chipA = new List<Vector4>(), chipB = new List<Vector4>();
        int next; float time = 10f, chipLive;

        static readonly int KN = Shader.PropertyToID("_KN"), KR = Shader.PropertyToID("_KR"), KP = Shader.PropertyToID("_KP"), KS = Shader.PropertyToID("_KS"), KL = Shader.PropertyToID("_KL"), KD = Shader.PropertyToID("_KD"), KC = Shader.PropertyToID("_KC"),
            T1 = Shader.PropertyToID("_K1"), T2 = Shader.PropertyToID("_K2"), T3 = Shader.PropertyToID("_K3"), TimeId = Shader.PropertyToID("_T"), AspId = Shader.PropertyToID("_Aspect");

        void Start()
        {
            inst = this;
            k1 = Grey("Hero/crack_1", 4096, 2048); k2 = Pic("Hero/crack_2"); k3 = Pic("Hero/crack_3");
            Shader sh = Shader.Find("IMAGO/Chips");
            Camera cam = Camera.main;
            if (sh == null || cam == null) { Debug.LogError("IMAGO: не найден шейдер IMAGO/Chips"); return; }
            chipMat = new Material(sh) { name = "IMAGO_Chips", renderQueue = 4001 };
            var v = new Vector3[N * 3]; var tr = new int[N * 3];
            for (int i = 0; i < N * 3; i++)
            {
                v[i] = i % 3 == 0 ? new Vector3(-0.9f, -0.55f, 0f) : i % 3 == 1 ? new Vector3(1f, -0.3f, 1f) : new Vector3(-0.1f, 0.95f, 2f);      // z — номер угла
                tr[i] = i; chipA.Add(Vector4.zero); chipB.Add(new Vector4(-99f, 0f, 0f, 0f));
            }
            chips = new Mesh { name = "IMAGO_Chips", vertices = v, triangles = tr };
            chips.MarkDynamic();
            chips.SetUVs(0, chipA); chips.SetUVs(1, chipB);
            chips.bounds = new Bounds(Vector3.zero, Vector3.one * 4f);
            var go = new GameObject("Glass chips");
            chipT = go.transform; chipT.SetParent(cam.transform, false); chipT.localPosition = new Vector3(0f, 0f, 0.5f);
            go.AddComponent<MeshFilter>().sharedMesh = chips;
            chipR = go.AddComponent<MeshRenderer>();
            chipR.sharedMaterial = chipMat; chipR.shadowCastingMode = ShadowCastingMode.Off; chipR.receiveShadows = false; chipR.enabled = false;
        }

        public static Texture2D Grey(string path, int w, int h)      // серый рисунок, сжатый gzip: в видеопамяти 8 МБ вместо 32
        {
            var ta = Resources.Load<TextAsset>(path);
            if (ta == null) { Debug.LogError("IMAGO: нет " + path); return null; }
            var px = new byte[w * h];
            using (var gz = new GZipStream(new MemoryStream(ta.bytes), CompressionMode.Decompress))
            {
                int n = 0, k;
                while (n < px.Length && (k = gz.Read(px, n, px.Length - n)) > 0) n += k;
            }
            var t = new Texture2D(w, h, TextureFormat.R8, false, true) { name = path, wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear };
            t.LoadRawTextureData(px);
            t.Apply(false, true);
            return t;
        }

        static Texture2D Pic(string path)
        {
            var ta = Resources.Load<TextAsset>(path);
            if (ta == null) { Debug.LogError("IMAGO: нет " + path); return null; }
            var t = new Texture2D(2, 2, TextureFormat.RGB24, false, true) { name = path, wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear };
            t.LoadImage(ta.bytes, true);
            return t;
        }

        public static void Clear()
        {
            if (inst == null) return;
            foreach (Crack c in inst.cracks) c.on = false;
            inst.hits.Clear(); inst.hp = -1f; inst.rest = 0f; inst.any = false; inst.chipLive = 0f; inst.last = null;
            if (inst.chipR != null) inst.chipR.enabled = false;
        }

        /// <summary>Передать трещины последнему проходу кадра (RetroCamera). w, h — размер картинки.</summary>
        public static void Apply(Material post, int w, int h)
        {
            HeroGlass g = inst;
            bool on = g != null && g.any && g.k1 != null && g.k2 != null && g.k3 != null;
            post.SetFloat(KN, on ? 1f : 0f);
            if (!on) return;
            post.SetTexture(T1, g.k1); post.SetTexture(T2, g.k2); post.SetTexture(T3, g.k3);
            post.SetVectorArray(KR, g.place); post.SetVectorArray(KP, g.state);
            post.SetVector(KS, new Vector4((float)w / h, h, 0f, 0f)); post.SetVector(KL, g.ambient); post.SetVector(KD, g.sunDir); post.SetVector(KC, g.sunCol);
        }

        void Burst(Crack c, int n)
        {
            if (chips == null) return;
            for (int i = 0; i < n; i++, next = (next + 1) % N)
            {
                float an = Random.Range(0f, 6.283f), d = Random.Range(0f, 1f) * Random.Range(0f, 1f) * 0.16f * c.r, sp = Random.Range(0.25f, 1.7f) * (0.6f + c.r * 0.5f), cs = Mathf.Cos(an), sn = Mathf.Sin(an);
                var a = new Vector4(c.x + cs * d, c.y + sn * d, cs * sp, sn * sp + 0.35f);
                var b = new Vector4(time + Random.Range(0f, 0.03f), Random.Range(0.006f, 0.026f) * (Random.value < 0.18f ? 1.9f : 1f), Random.value, Random.Range(0.35f, 0.75f));
                for (int k = 0; k < 3; k++) { chipA[next * 3 + k] = a; chipB[next * 3 + k] = b; }
            }
            chips.SetUVs(0, chipA); chips.SetUVs(1, chipB);
            chipLive = 1.2f; chipR.enabled = true;
        }

        // куда на стекле: к источнику удара, но не на прицел и не под раму
        static Vector2 Where(HeroHealth hh, Camera cam)
        {
            float w = Mathf.Min(cam.aspect * 0.62f, 1.25f), x, y;
            Vector3 d = cam.transform.InverseTransformDirection((hh.HurtFrom - hh.Feet).normalized);
            if (d.z > 0.25f) { x = d.x / d.z * 0.9f; y = d.y / d.z + 0.12f; }
            else { x = d.x < 0f ? -1.1f : 1.1f; y = 0.2f + d.y * 0.5f; }
            x = Mathf.Clamp(x, -w, w) + Random.Range(-0.14f, 0.14f); y = Mathf.Clamp(y, -0.34f, 0.50f) + Random.Range(-0.10f, 0.12f);
            float l = Mathf.Sqrt(x * x + y * y);
            if (l < 0.42f)
            {
                float a = l < 0.05f ? Random.Range(0.3f, 2.8f) : Mathf.Atan2(y, x) + Random.Range(-0.4f, 0.4f);
                x = Mathf.Cos(a) * 0.575f; y = Mathf.Sin(a) * 0.42f;
            }
            return new Vector2(x, y);
        }

        void Hit(HeroHealth hh, Camera cam, float dmg)
        {
            float sev = Mathf.Clamp01((dmg - Min) / 50f), r = 0.64f + 0.70f * Mathf.Pow(sev, 0.8f);
            Vector2 at = Where(hh, cam);
            Crack free = null, near = null;
            float best = 1e9f;
            foreach (Crack q in cracks)
            {
                if (!q.on) { if (free == null) free = q; continue; }
                float d = new Vector2(q.x - at.x, q.y - at.y).magnitude;
                if (d < best) { best = d; near = q; }
            }
            Crack c = free;
            if (near != null && (best < 0.36f || free == null))      // сюда уже били: трещина пошла дальше
            {
                c = near;
                c.r = Mathf.Max(r, Mathf.Min(1.25f, c.r * 1.08f)); c.heal = false; c.level = Mathf.Max(c.level, 0.9f); c.front = Mathf.Min(c.front, 0.75f); c.t = 0f;
            }
            else
            {
                c.on = true; c.x = at.x; c.y = at.y; c.r = r; c.a = Random.Range(0f, 6.283f); c.variant = dmg >= Hole ? 1f : 0f; c.mirror = Random.value < 0.5f ? -1f : 1f;
                c.t = 0f; c.front = 0f; c.level = 1f; c.heal = false;
            }
            c.popAt[0] = Random.Range(0.25f, 0.45f); c.popAt[1] = Random.Range(0.6f, 0.9f);
            for (int i = 0; i < 2; i++) { c.popBy[i] = Random.Range(0.06f, 0.12f); c.popped[i] = false; }
            Burst(c, Mathf.RoundToInt(26f + 34f * sev));
            Snd.Play(sev > 0.35f ? "glassbig" : "glass", 0.8f + 0.2f * sev, Random.Range(0.94f, 1.06f));
            last = c;
        }

        void Wounds(HeroHealth hh, Camera cam, float dt)
        {
            if (hp < 0f) hp = hh.hp;
            float d = hp - hh.hp;
            hp = hh.hp;
            rest = Mathf.Max(0f, rest - dt);
            for (int i = 0; i < hits.Count; i++) hits[i] = new Vector2(hits[i].x + dt, hits[i].y);
            while (hits.Count > 0 && hits[0].x > Window) hits.RemoveAt(0);
            if (d > 0.01f)
            {
                hits.Add(new Vector2(0f, d));
                float e = Mathf.Max(0.1f, HeroHealth.DamageScale), s = 0f;
                foreach (Vector2 h in hits) s += h.y;
                if (s / e < Min || !On) return;
                if (last != null && last.on && last.t < Window) last.r = Mathf.Max(last.r, Mathf.Min(1.35f, last.r + d / e * 0.010f));
                else if (rest <= 0f || s / e >= Hole) { Hit(hh, cam, s / e); rest = Rest; }
                hits.Clear();
            }
            else if (d < -0.01f) foreach (Crack c in cracks) c.heal = true;      // лечится — срастается чуть быстрее
        }

        void LateUpdate()
        {
            var hh = HeroHealth.Instance;
            Camera cam = Camera.main;
            if (hh == null || cam == null) return;
            float dt = Time.deltaTime, flash = 0f;
            time += dt;
            if (chipLive > 0f && (chipLive -= dt) <= 0f && chipR != null) chipR.enabled = false;
            Wounds(hh, cam, dt);
            any = false;
            for (int i = 0; i < 3; i++)
            {
                Crack c = cracks[i];
                if (!On) c.on = false;
                state[i] = new Vector4(0f, 0f, 0f, 1f);
                if (!c.on) continue;
                c.t += dt; any = true;
                c.front = Mathf.Max(c.front, 1.16f * (1f - Mathf.Pow(1f - Mathf.Min(1f, c.t / 0.13f), 2.2f)));
                for (int k = 0; k < 2; k++)                   // мгновенный удар, потом ещё два щелчка
                {
                    if (c.t <= c.popAt[k] || c.popBy[k] <= 0f) continue;
                    if (!c.popped[k]) { c.popped[k] = true; if (c.level > 0.6f) Snd.Play("glasstick", 0.55f, Random.Range(0.9f, 1.15f)); }
                    float s = Mathf.Min(c.popBy[k], dt * 2.6f);
                    c.popBy[k] -= s; c.front += s;
                }
                if (c.t > (c.heal ? 0.6f : Hold)) c.level -= dt / Fade * (c.heal ? 1.4f : 1f);
                if (c.level < 0.004f) { c.on = false; continue; }
                flash = Mathf.Max(flash, Mathf.Exp(-c.t / 0.09f));
                state[i] = new Vector4(Mathf.Min(c.front, 0.10f + 1.42f * Mathf.Pow(c.level, 0.85f)), c.level, c.variant, c.mirror);
                place[i] = new Vector4(c.x, c.y, c.r * (1f + 0.012f * Mathf.Min(1f, c.t * 0.5f)), c.a);
            }
            if (!any && chipLive <= 0f) return;
            Light(cam, dt, flash);
        }

        void Light(Camera cam, float dt, float flash)         // чем светит вокруг: солнце, небо, вспышки боя
        {
            Vector3 at = cam.transform.position, toSun = Palette.ToSun.normalized;
            look -= dt;
            if (look <= 0f)
            {
                look = 0.2f;
                RaycastHit up;
                sunGo = Physics.Raycast(at, toSun, 160f, Layers.WorldMask, QueryTriggerInteraction.Ignore) ? 0f : 1f;
                skyGo = Physics.Raycast(at, Vector3.up, out up, 40f, Layers.WorldMask, QueryTriggerInteraction.Ignore) ? 0.30f + 0.4f * Mathf.Clamp01(up.distance / 25f) : 1f;
            }
            float q = Mathf.Min(1f, dt * 6f);
            sun += (sunGo - sun) * q; sky += (skyGo - sky) * q;
            Vector3 d = cam.transform.InverseTransformDirection(toSun);
            float face = Mathf.Max(0f, d.z), s = 0.34f + 0.46f * sky, w = 1f + 1.8f * flash;
            Vector3 f = new Vector3(1f, 0.56f, 0.27f) * ((0.55f + 2.3f * sun) * face * face) + Vector3.Min(Live.Front, Vector3.one * 3f);
            float m = (f.x + f.y + f.z) * 0.06f;
            ambient = new Vector4(f.x * 0.20f + 0.80f * s * 0.42f, f.y * 0.20f + 0.86f * s * 0.42f, f.z * 0.20f + 1.05f * s * 0.42f, 0f);
            sunDir = new Vector4(d.x, d.y, -d.z, 0f);
            sunCol = new Vector4((f.x * 0.30f + m + 0.95f * sun) * w, (f.y * 0.30f + m + 0.70f * sun) * w, (f.z * 0.30f + m + 0.50f * sun) * w, 0f);
            if (chipMat == null) return;
            chipMat.SetFloat(TimeId, time); chipMat.SetFloat(AspId, cam.aspect);
            chipMat.SetVector(KL, ambient); chipMat.SetVector(KD, sunDir); chipMat.SetVector(KC, sunCol);
        }

        void OnDestroy()
        {
            if (inst == this) inst = null;
            if (chipMat != null) Destroy(chipMat);
            if (chips != null) Destroy(chips);
            if (k1 != null) Destroy(k1);
            if (k2 != null) Destroy(k2);
            if (k3 != null) Destroy(k3);
        }
    }
}
