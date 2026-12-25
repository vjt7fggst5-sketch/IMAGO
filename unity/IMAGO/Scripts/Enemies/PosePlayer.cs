using System;
using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Клип поз (формат IMC1, «запечён» из тех же формул, что в 3D-просмотрщике): повороты всех костей по кадрам,
    /// смещение таза, путь корня (накопленный, в осях модели), дополнительные каналы и события.
    /// </summary>
    public class PoseClip
    {
        public string name;
        public float fps;
        public int frames, bones, auxCount;
        public bool loop;
        public Quaternion[] rot;        // frames * bones
        public Vector3[] hips, root;     // по кадрам
        public float[] aux;              // frames * auxCount
        public float[] evTime;
        public string[] evName;

        /// <summary>Накладной клип: доля по костям (рёв Агнца — только корпус и руки, ноги идут дальше). null — обычный.</summary>
        public float[] mask;

        public float Length { get { return loop ? frames / fps : (frames - 1) / fps; } }

        /// <summary>Сделать накладным: кость с этим именем и всё, что на ней держится, — с весом w. except — эти ветки не трогать (крылья, свободная рука).</summary>
        public void MaskFrom(Transform[] skeleton, string bone, float w, params string[] except)
        {
            if (mask != null) return;                           // клип общий на всех врагов этого вида
            mask = new float[bones];
            for (int i = 0; i < bones && i < skeleton.Length; i++)
                for (Transform b = skeleton[i]; b != null; b = b.parent) { if (System.Array.IndexOf(except, b.name) >= 0) break; if (b.name == bone) { mask[i] = w; break; } }
        }

        /// <summary>Путь вперёд от начала круга, м. У цикла — до самого конца круга (последний кадр → первый следующего).</summary>
        public float Along(float t)
        {
            float f = Mathf.Clamp(t * fps, 0f, loop ? frames : frames - 1);
            int a = Mathf.Min((int)f, frames - 1);
            float za = root[a].z, zb = a + 1 < frames ? root[a + 1].z : za + (frames > 2 ? 0.5f * (za - root[a - 1].z + root[1].z - root[0].z) : 0f);
            return za + (zb - za) * (f - a);
        }

        /// <summary>Добавить кадр в общую позу: сумма поворотов с весом (потом её приводят к единичной длине).</summary>
        public void Mix(float t, float w, Quaternion[] acc, bool first, int count)
        {
            int f0, f1; float k;
            Frame(t, out f0, out f1, out k);
            int a = f0 * bones, b = f1 * bones, n = Mathf.Min(count, bones);
            for (int i = 0; i < n; i++)
            {
                float g = mask != null ? mask[i] * w : w;
                if (g <= 0f) continue;
                Quaternion p = rot[a + i], q = rot[b + i];
                float j = 1f - k, s = p.x * q.x + p.y * q.y + p.z * q.z + p.w * q.w < 0f ? -k : k;
                float x = p.x * j + q.x * s, y = p.y * j + q.y * s, z = p.z * j + q.z * s, v = p.w * j + q.w * s;
                if (first) { acc[i] = new Quaternion(x * g, y * g, z * g, v * g); continue; }
                Quaternion o = acc[i];
                float r = 1f;
                if (mask != null)                                       // накладной: остальное ужимается, чтобы вместе была единица
                {
                    float l = Mathf.Sqrt(o.x * o.x + o.y * o.y + o.z * o.z + o.w * o.w);
                    r = (1f - g) / Mathf.Max(1e-6f, l);
                }
                float h = o.x * x + o.y * y + o.z * z + o.w * v < 0f ? -g : g;
                acc[i] = new Quaternion(o.x * r + x * h, o.y * r + y * h, o.z * r + z * h, o.w * r + v * h);
            }
        }

        void Frame(float t, out int f0, out int f1, out float k)
        {
            float f = t * fps;
            if (loop)
            {
                f = f % frames;
                if (f < 0f) f += frames;
                f0 = Mathf.FloorToInt(f);
                if (f0 >= frames) f0 = frames - 1;
                f1 = (f0 + 1) % frames;
                k = f - f0;
            }
            else
            {
                f = Mathf.Clamp(f, 0f, frames - 1);
                f0 = Mathf.FloorToInt(f);
                if (f0 >= frames - 1) { f0 = frames - 1; f1 = f0; k = 0f; return; }
                f1 = f0 + 1;
                k = f - f0;
            }
        }

        public Quaternion Rot(float t, int bone)
        {
            int f0, f1; float k;
            Frame(t, out f0, out f1, out k);
            return Quaternion.Slerp(rot[f0 * bones + bone], rot[f1 * bones + bone], k);
        }

        public Vector3 Hips(float t)
        {
            int f0, f1; float k;
            Frame(t, out f0, out f1, out k);
            return Vector3.Lerp(hips[f0], hips[f1], k);
        }

        /// <summary>Путь корня с начала клипа (у циклов — без накопления по кругам: для них есть Speed).</summary>
        public Vector3 Root(float t)
        {
            int f0, f1; float k;
            Frame(t, out f0, out f1, out k);
            if (loop && f1 < f0) return root[f0];
            return Vector3.Lerp(root[f0], root[f1], k);
        }

        public float Aux(float t, int channel)
        {
            if (channel < 0 || channel >= auxCount) return 0f;
            int f0, f1; float k;
            Frame(t, out f0, out f1, out k);
            return Mathf.Lerp(aux[f0 * auxCount + channel], aux[f1 * auxCount + channel], k);
        }

        public float EventTime(string evt, float fallback)
        {
            for (int i = 0; i < evName.Length; i++) if (evName[i] == evt) return evTime[i];
            return fallback;
        }
    }

    public static class ClipBank
    {
        static readonly Dictionary<string, Dictionary<string, PoseClip>> cache = new Dictionary<string, Dictionary<string, PoseClip>>();

        static string ReadStr(BinaryReader br)
        {
            int n = br.ReadInt32();
            return Encoding.UTF8.GetString(br.ReadBytes(n));
        }

        public static Dictionary<string, PoseClip> Load(string resPath)
        {
            Dictionary<string, PoseClip> bank;
            if (cache.TryGetValue(resPath, out bank)) return bank;
            bank = new Dictionary<string, PoseClip>();
            var ta = Resources.Load<TextAsset>(resPath);
            if (ta == null)
            {
                Debug.LogError("IMAGO: не найдены клипы Resources/" + resPath + ".bytes");
                cache[resPath] = bank;
                return bank;
            }
            using (var br = new BinaryReader(new MemoryStream(ta.bytes)))
            {
                string magic = Encoding.ASCII.GetString(br.ReadBytes(4));
                if (magic != "IMC1")
                {
                    Debug.LogError("IMAGO: файл клипов " + resPath + " повреждён (нужен формат IMC1).");
                    cache[resPath] = bank;
                    return bank;
                }
                int nb = br.ReadInt32();
                int nc = br.ReadInt32();
                const float S = 1f / 32767f;
                for (int c = 0; c < nc; c++)
                {
                    var clip = new PoseClip();
                    clip.name = ReadStr(br);
                    clip.fps = br.ReadSingle();
                    clip.frames = br.ReadInt32();
                    clip.loop = br.ReadInt32() != 0;
                    clip.auxCount = br.ReadInt32();
                    int ne = br.ReadInt32();
                    clip.bones = nb;
                    int F = clip.frames;
                    clip.rot = new Quaternion[F * nb];
                    for (int i = 0; i < F * nb; i++)
                    {
                        float x = br.ReadInt16() * S, y = br.ReadInt16() * S, z = br.ReadInt16() * S, w = br.ReadInt16() * S;
                        float l = Mathf.Sqrt(x * x + y * y + z * z + w * w);
                        if (l < 1e-6f) { x = 0f; y = 0f; z = 0f; w = 1f; l = 1f; }
                        clip.rot[i] = new Quaternion(x / l, y / l, z / l, w / l);
                    }
                    clip.hips = new Vector3[F];
                    for (int i = 0; i < F; i++) clip.hips[i] = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                    clip.root = new Vector3[F];
                    for (int i = 0; i < F; i++) clip.root[i] = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                    clip.aux = new float[F * clip.auxCount];
                    for (int i = 0; i < clip.aux.Length; i++) clip.aux[i] = br.ReadSingle();
                    clip.evTime = new float[ne];
                    clip.evName = new string[ne];
                    for (int i = 0; i < ne; i++)
                    {
                        clip.evTime[i] = br.ReadSingle();
                        clip.evName[i] = ReadStr(br);
                    }
                    bank[clip.name] = clip;
                }
            }
            cache[resPath] = bank;
            return bank;
        }

        public static PoseClip Get(Dictionary<string, PoseClip> bank, string name)
        {
            PoseClip c;
            if (bank != null && bank.TryGetValue(name, out c)) return c;
            Debug.LogWarning("IMAGO: нет клипа '" + name + "'");
            return null;
        }
    }

    /// <summary>
    /// Проигрывает клипы поз на скелете: дорожки с весами и мягкими переходами, события, путь корня, накладные клипы (рёв поверх шага).
    /// Поверх позы — жизнь (Life): пружины, взгляд, наклон, отдача от пуль.
    /// Дорожку можно вести вручную (SetManual): время и вес задаёт хозяин (так синхронизируются взмахи крыльев).
    /// </summary>
    [DefaultExecutionOrder(100)]
    public class PosePlayer : MonoBehaviour
    {
        class Layer
        {
            public PoseClip clip;
            public float time, weight, target, fadeSpeed, speed = 1f;
            public bool manual, done, touched, ghost;           // ghost — тот же клип пустили заново, а старый ещё гаснет
        }

        public Transform[] bones;
        public Vector3 hipsRest;
        [Tooltip("Скорость проигрывания всех слоёв.")] public float playback = 1f;
        /// <summary>Добавка к тазу поверх клипов (высота парения Лучника, гашение сдвига в рывке).</summary>
        public Vector3 hipsExtra;
        /// <summary>Клип доиграл — гасить его сам (Лучник: под ним всегда есть взмахи). Иначе держит последний кадр, пока не пустят другой.</summary>
        public bool fadeDone;
        /// <summary>Насколько поднять готовую позу (лежачий опускается на пол тем, чем его касается).</summary>
        [NonSerialized] public float lift;
        /// <summary>Поза собрана, lift ещё не прибавлен: сколько прошло.</summary>
        public event Action<float> OnPosed;
        /// <summary>Пружины, взгляд, отдача.</summary>
        public Life life;

        /// <summary>Сдвиг корня за этот кадр (в осях модели, уже с учётом весов) — хозяин двигает объект сам.</summary>
        public Vector3 RootDelta { get; private set; }
        public event Action<PoseClip, string> OnEvent;

        readonly List<Layer> layers = new List<Layer>();
        Quaternion[] acc;

        public void Init(Transform[] boneArray, Vector3 hipsRestPos, Life.Kind kind)
        {
            bones = boneArray;
            hipsRest = hipsRestPos;
            acc = new Quaternion[bones.Length];
            for (int i = 0; i < acc.Length; i++) acc[i] = Quaternion.identity;
            life = new Life(transform, bones, hipsRest, kind);
        }

        Layer Find(PoseClip c)
        {
            for (int i = 0; i < layers.Count; i++) if (layers[i].clip == c && !layers[i].ghost) return layers[i];
            return null;
        }

        /// <summary>Запустить клип; остальные слои плавно гаснут за fade секунд (кроме ручных и накладных).</summary>
        public void Play(PoseClip c, float fade, float speed = 1f, bool restart = true)
        {
            if (c == null) return;
            float rate = fade <= 0f ? 1000f : 1f / fade;
            Layer l = Find(c);
            if (l != null && restart && l.weight > 0.25f && fade > 0f)           // тот же удар ещё раз: старый догорает, новый начинается с нуля — без скачка
            {
                l.ghost = true; l.target = 0f; l.fadeSpeed = rate;
                l = null;
            }
            if (l == null) { l = new Layer { clip = c }; layers.Add(l); restart = true; }
            if (restart) { l.time = 0f; l.done = false; }
            l.manual = false; l.speed = speed; l.target = 1f; l.fadeSpeed = rate;
            if (fade <= 0f) l.weight = 1f;
            if (c.mask != null) return;
            for (int i = 0; i < layers.Count; i++)
            {
                Layer q = layers[i];
                if (q == l || q.manual || q.clip.mask != null) continue;
                q.target = 0f; q.fadeSpeed = rate;
                if (fade <= 0f) q.weight = 0f;
            }
        }

        /// <summary>Погасить все (немануальные) слои.</summary>
        public void StopAll(float fade)
        {
            for (int i = 0; i < layers.Count; i++)
                if (!layers[i].manual) { layers[i].target = 0f; layers[i].fadeSpeed = fade <= 0f ? 1000f : 1f / fade; }
        }

        /// <summary>Погасить один клип.</summary>
        public void Stop(PoseClip c, float fade)
        {
            Layer l = Find(c);
            if (l != null) { l.target = 0f; l.fadeSpeed = fade <= 0f ? 1000f : 1f / fade; }
        }

        public void SetTime(PoseClip c, float time) { Layer l = Find(c); if (l != null) l.time = time; }
        public void SetSpeed(PoseClip c, float speed) { Layer l = Find(c); if (l != null) l.speed = speed; }

        /// <summary>Слой под ручным управлением: время и вес на этот кадр. Не вызвали в кадре — вес падает до нуля.</summary>
        public void SetManual(PoseClip c, float time, float weight)
        {
            if (c == null) return;
            Layer l = Find(c);
            if (l == null) { l = new Layer { clip = c }; layers.Add(l); }
            l.manual = true;
            l.time = time;
            l.weight = Mathf.Clamp01(weight);
            l.target = l.weight;
            l.touched = true;
        }

        public bool IsPlaying(PoseClip c)
        {
            Layer l = Find(c);
            return l != null && !l.manual && l.target > 0.5f && !l.done;
        }

        public float TimeOf(PoseClip c)
        {
            Layer l = Find(c);
            return l != null ? l.time : -1f;
        }

        public float WeightOf(PoseClip c)
        {
            Layer l = Find(c);
            return l != null ? l.weight : 0f;
        }

        /// <summary>Доля клипа в смеси.</summary>
        public float NormWeight(PoseClip c)
        {
            float tot = 0f, w = 0f;
            for (int i = 0; i < layers.Count; i++)
            {
                if (layers[i].clip.mask != null) continue;
                float e = Ease(layers[i].weight);
                tot += e;
                if (layers[i].clip == c && !layers[i].ghost) w = e;
            }
            return tot > 0.0001f ? w / tot : 0f;
        }

        public float Aux(PoseClip c, int channel)
        {
            Layer l = Find(c);
            return l != null && c != null ? c.Aux(l.time, channel) : 0f;
        }

        static float Ease(float w) { w = Mathf.Clamp01(w); return w * w * (3f - 2f * w); }

        void LateUpdate()
        {
            if (bones == null) return;
            Tick(Time.deltaTime);
            Pose(Time.deltaTime);
            if (OnPosed != null) OnPosed(Time.deltaTime);
            life.lift = lift;
            if (lift != 0f) bones[0].localPosition += Vector3.up * lift;
        }

        // время, события, веса
        void Tick(float real)
        {
            float dt = real * playback;
            Vector3 rootDelta = Vector3.zero;
            for (int i = layers.Count - 1; i >= 0; i--)
            {
                if (i >= layers.Count) continue;                    // событие могло всё погасить и начать заново
                Layer l = layers[i];
                if (l.manual)
                {
                    if (!l.touched) { l.weight = 0f; l.target = 0f; }
                    l.touched = false;
                    continue;
                }
                l.weight = Mathf.MoveTowards(l.weight, l.target, l.fadeSpeed * real);
                if (l.weight <= 0.0001f && l.target <= 0f) { layers.RemoveAt(i); continue; }
                PoseClip c = l.clip;
                float t0 = l.time, t1 = t0 + dt * l.speed, len = c.Length;
                if (c.mask != null && !c.loop && l.target > 0f && t1 > len - 0.2f) { l.target = 0f; l.fadeSpeed = 5f; }
                if (c.loop)
                {
                    float a = Mathf.Repeat(t0, len), b = a + (t1 - t0);
                    float d = c.Along(Mathf.Min(b, len)) - c.Along(a);
                    if (b >= len) d += c.Along(b - len);
                    rootDelta.z += d * l.weight;
                    l.time = b >= len ? b - len : b;
                    continue;
                }
                if (t1 >= len)
                {
                    t1 = len;
                    if (!l.done) { l.done = true; if (fadeDone) { l.target = 0f; if (l.fadeSpeed > 500f) l.fadeSpeed = 6f; } }
                }
                rootDelta += (c.Root(t1) - c.Root(t0)) * l.weight;
                l.time = t1;
                if (l.ghost || OnEvent == null || l.target <= 0f) continue;
                for (int e = 0; e < c.evTime.Length; e++) if (c.evTime[e] > t0 && c.evTime[e] <= t1) OnEvent(c, c.evName[e]);
            }
            RootDelta = rootDelta;
        }

        // смесь поз: сначала обычные клипы, поверх — накладные по своей маске
        void Pose(float dt)
        {
            float sum = 0f;
            for (int i = 0; i < layers.Count; i++) if (layers[i].clip.mask == null) sum += Ease(layers[i].weight);
            if (sum <= 0.0001f) { life.Solve(acc, hips0, dt); return; }        // нечего играть — держит последнюю позу
            int nb = bones.Length;
            Vector3 hips = Vector3.zero;
            bool first = true;
            for (int pass = 0; pass < 2; pass++)
                for (int i = 0; i < layers.Count; i++)
                {
                    Layer l = layers[i];
                    bool over = l.clip.mask != null;
                    if (over != (pass == 1) || l.weight <= 0.001f) continue;
                    float w = Ease(l.weight) / (over ? 1f : sum);
                    l.clip.Mix(l.time, w, acc, first, nb);
                    if (!over) hips += l.clip.Hips(l.time) * w;
                    first = false;
                }
            for (int b = 0; b < nb; b++)
            {
                Quaternion q = acc[b];
                float n = 1f / Mathf.Max(1e-6f, Mathf.Sqrt(q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w));
                acc[b] = new Quaternion(q.x * n, q.y * n, q.z * n, q.w * n);
            }
            hips0 = hips + hipsExtra;
            life.Solve(acc, hips0, dt);
        }
        Vector3 hips0;
    }
}
