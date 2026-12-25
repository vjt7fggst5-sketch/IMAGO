using System.Collections.Generic;
using System.Text;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Весь звук боя. Эффекты — Resources/Audio/sfx.bytes (122 имени, 268 записей, сжаты вчетверо), музыка — music_*.ogg там же.
    /// Snd.Play("имя", где) — звук в точке: дальние тише и глуше, слева и справа — по камере. Без места — звук самого героя.
    /// Те же правила, что в приложении (js/game/audio.js).
    /// </summary>
    public static class Snd
    {
        class Take { public int at, n, rate; public AudioClip clip; }
        class Name { public float gain; public Take[] takes; public float last = -99f; }

        static readonly Dictionary<string, Name> names = new Dictionary<string, Name>();
        // большие звуки слышно дальше обычных
        static readonly Dictionary<string, float> far = new Dictionary<string, float>
        {
            { "thunder", 2.2f }, { "blastbig", 2f }, { "portalbig", 1.6f }, { "agnecroar", 1.6f }, { "charge", 1.6f }, { "bossvoice", 3f }, { "psyscream", 2.5f },
            { "bossscream", 4f }, { "beam", 2.2f }, { "beamup", 2f }, { "clap", 2.5f }, { "clapup", 1.8f }, { "rocklift", 1.8f }, { "divescream", 2.5f }, { "divego", 2f }, { "spearmark", 1.6f }, { "spear", 1.5f }, { "window", 1.6f }, { "groundslam", 1.7f }, { "shellcrack", 2f }, { "archercry", 1.8f }, { "stomp", 1.3f }
        };
        static byte[] raw;
        static int data;
        static SndHost host;
        /// <summary>Громкость эффектов и музыки, 0..1.</summary>
        public static float Volume = 0.8f, MusicVolume = 0.7f;

        static readonly int[] Step = { 7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767 };
        static readonly int[] Move = { -1, -1, -1, -1, 2, 4, 6, 8 };

        public static void Build()
        {
            if (host != null) return;
            if (raw == null) Load();
            var go = new GameObject("IMAGO_Sound");
            Object.DontDestroyOnLoad(go);
            host = go.AddComponent<SndHost>();
        }

        static void Load()
        {
            names.Clear();
            var ta = Resources.Load<TextAsset>("Audio/sfx");
            raw = ta != null ? ta.bytes : new byte[0];
            if (raw.Length < 12 || raw[0] != (byte)'I' || raw[1] != (byte)'S' || raw[2] != (byte)'U') { Debug.LogError("IMAGO: нет звуков — Resources/Audio/sfx.bytes"); raw = new byte[0]; return; }
            data = System.BitConverter.ToInt32(raw, 4);
            int o = 12, count = System.BitConverter.ToInt32(raw, 8);
            for (int i = 0; i < count; i++)
            {
                int l = raw[o++];
                string id = Encoding.ASCII.GetString(raw, o, l); o += l;
                var n = new Name { gain = System.BitConverter.ToSingle(raw, o) }; o += 4;
                n.takes = new Take[raw[o++]];
                for (int k = 0; k < n.takes.Length; k++, o += 12)
                    n.takes[k] = new Take { at = System.BitConverter.ToInt32(raw, o), n = System.BitConverter.ToInt32(raw, o + 4), rate = System.BitConverter.ToInt32(raw, o + 8) };
                names[id] = n;
            }
        }

        // запись распаковывается один раз, когда впервые понадобилась
        static AudioClip Clip(string id, Take t)
        {
            if (t.clip != null) return t.clip;
            var x = new float[t.n];
            int p = 0, i = 0, at = data + t.at;
            for (int k = 0; k < t.n; k++)
            {
                int c = (raw[at + (k >> 1)] >> ((k & 1) * 4)) & 15, st = Step[i], v = st >> 3;
                if ((c & 4) != 0) v += st;
                if ((c & 2) != 0) v += st >> 1;
                if ((c & 1) != 0) v += st >> 2;
                p = Mathf.Clamp((c & 8) != 0 ? p - v : p + v, -32768, 32767);
                x[k] = p / 32768f;
                i = Mathf.Clamp(i + Move[c & 7], 0, 88);
            }
            t.clip = AudioClip.Create(id, t.n, 1, t.rate, false);
            t.clip.SetData(x, 0);
            return t.clip;
        }

        /// <summary>Распаковать заранее ещё немного звуков, не дольше ms миллисекунд. false — распакованы все.</summary>
        public static bool Unpack(float ms)
        {
            if (host == null) Build();
            float end = Time.realtimeSinceStartup + ms * 0.001f;
            foreach (var kv in names)
                foreach (Take t in kv.Value.takes)
                {
                    if (t.clip != null) continue;
                    if (Time.realtimeSinceStartup >= end) return true;
                    Clip(kv.Key, t);
                }
            return false;
        }

        /// <summary>Звук героя и оружия: одинаково громкий, где бы ни стоял.</summary>
        public static void Play(string id, float vol = 1f, float pitch = 1f, float gap = 0.022f) { Go(id, false, Vector3.zero, vol, pitch, gap); }
        /// <summary>Звук в точке мира.</summary>
        public static void At(string id, Vector3 pos, float vol = 1f, float pitch = 1f, float gap = 0.022f) { Go(id, true, pos, vol, pitch, gap); }

        static void Go(string id, bool placed, Vector3 pos, float vol, float pitch, float gap)
        {
            if (host == null) Build();
            Name n;
            if (!names.TryGetValue(id, out n) || n.takes.Length == 0) return;
            float now = Time.unscaledTime;
            if (n.last > now) n.last = -99f;
            if (now - n.last < gap) return;                        // толпа не должна трещать одним звуком сто раз подряд
            float g = vol * n.gain, pan = 0f, cut = 0f, wet = 0.1f;
            if (placed && host.Ear != null)
            {
                Vector3 d = pos - host.Ear.position;
                float l = Mathf.Max(0.01f, d.magnitude), k, R;
                if (!far.TryGetValue(id, out k)) k = 1f;
                R = 7f * k;
                g *= l < R ? 1f : 1f / (1f + Mathf.Pow((l - R) / (R * 1.6f), 1.35f));
                if (g < 0.012f) return;
                pan = Mathf.Clamp(Vector3.Dot(d, host.Ear.right) / Mathf.Max(l, 2.5f), -1f, 1f) * 0.85f;
                wet = Mathf.Clamp(0.12f + l / 60f, 0.12f, 0.6f);
                cut = l > R * 1.5f ? Mathf.Clamp(18000f / (1f + (l - R * 1.5f) / 14f), 1200f, 18000f) : 0f;
            }
            n.last = now;
            host.Voice(Clip(id, n.takes[Random.Range(0, n.takes.Length)]), g * Volume, pitch * (0.45f + 0.55f * Mathf.Clamp(Time.timeScale, 0.15f, 1f)), pan, cut, wet);
        }

        /// <summary>Петля (мотор, пила, ветер): каждый кадр говорим, какой громкости ей быть.</summary>
        public static void Loop(string id, float vol, float pitch = 1f)
        {
            if (host == null) Build();
            Name n;
            if (!names.TryGetValue(id, out n) || n.takes.Length == 0) return;
            host.SetLoop(id, vol > 0.01f ? Clip(id, n.takes[0]) : null, vol * n.gain * Volume, pitch);
        }

        /// <summary>Сменить музыку: calm, fight1, fight2, boss, boss2. Пусто — тишина.</summary>
        public static void Music(string id) { if (host == null) Build(); host.Want(id); }
        /// <summary>Приглушить музыку, как из-за стены (смерть, замедление).</summary>
        public static void Muffle(float hz) { if (host != null) host.tone = hz; }
    }

    /// <summary>Источники звука и музыка. Живёт всю игру.</summary>
    public class SndHost : MonoBehaviour
    {
        class V { public AudioSource s; public AudioLowPassFilter f; public float g, end; }
        class L { public AudioSource s; public float g, p, seen; }

        readonly V[] voices = new V[40];
        readonly Dictionary<string, L> loops = new Dictionary<string, L>();
        readonly AudioSource[] deck = new AudioSource[2];
        readonly AudioLowPassFilter[] deckF = new AudioLowPassFilter[2];
        readonly float[] deckV = new float[2];
        readonly Dictionary<string, AudioClip> songs = new Dictionary<string, AudioClip>();
        int on;
        string want = "", cur = "";
        Transform ear;
        public float tone = 20000f;

        public Transform Ear
        {
            get { if (ear == null && Camera.main != null) ear = Camera.main.transform; return ear; }
        }

        void Awake()
        {
            for (int i = 0; i < voices.Length; i++)
            {
                var go = new GameObject("voice");
                go.transform.SetParent(transform, false);
                var v = new V { s = go.AddComponent<AudioSource>(), f = go.AddComponent<AudioLowPassFilter>() };
                v.s.playOnAwake = false; v.s.spatialBlend = 0f; v.f.enabled = false;
                voices[i] = v;
            }
            for (int i = 0; i < 2; i++)
            {
                var go = new GameObject("music");
                go.transform.SetParent(transform, false);
                deck[i] = go.AddComponent<AudioSource>();
                deck[i].playOnAwake = false; deck[i].loop = true; deck[i].spatialBlend = 0f; deck[i].bypassReverbZones = true; deck[i].priority = 0; deck[i].volume = 0f;
                deckF[i] = go.AddComponent<AudioLowPassFilter>();
                deckF[i].cutoffFrequency = 20000f;
            }
            // эхо от домов: одна зона на весь город
            var z = gameObject.AddComponent<AudioReverbZone>();
            z.minDistance = 5000f; z.maxDistance = 6000f; z.reverbPreset = AudioReverbPreset.City;
        }

        public void Voice(AudioClip c, float g, float pitch, float pan, float cut, float wet)
        {
            float t = Time.unscaledTime;
            V b = null;
            for (int i = 0; i < voices.Length; i++) if (t >= voices[i].end || voices[i].end > t + 60f) { b = voices[i]; break; }
            if (b == null)                                          // все заняты — уступит самый тихий
            {
                if (g < 0.2f) return;
                b = voices[0];
                for (int i = 1; i < voices.Length; i++) if (voices[i].g < b.g) b = voices[i];
            }
            b.g = g; b.end = t + c.length / Mathf.Max(0.1f, pitch);
            b.f.enabled = cut > 0f;
            if (cut > 0f) b.f.cutoffFrequency = cut;
            b.s.Stop();
            b.s.clip = c; b.s.volume = Mathf.Clamp01(g); b.s.pitch = pitch; b.s.panStereo = pan; b.s.reverbZoneMix = Mathf.Clamp(wet, 0f, 1.1f);
            b.s.Play();
        }

        public void SetLoop(string id, AudioClip c, float g, float p)
        {
            L l;
            if (!loops.TryGetValue(id, out l))
            {
                if (c == null) return;
                var go = new GameObject(id);
                go.transform.SetParent(transform, false);
                l = new L { s = go.AddComponent<AudioSource>() };
                l.s.playOnAwake = false; l.s.loop = true; l.s.spatialBlend = 0f; l.s.volume = 0f; l.s.clip = c; l.s.reverbZoneMix = 0.1f;
                loops[id] = l;
            }
            l.g = c == null ? 0f : g; l.p = p; l.seen = Time.unscaledTime;
        }

        public void Want(string id) { want = id ?? ""; }

        void Update()
        {
            float dt = Time.unscaledDeltaTime, t = Time.unscaledTime, live = Time.timeScale > 0f ? 1f : 0f;
            foreach (var kv in loops)
            {
                L l = kv.Value;
                float g = t - l.seen < 0.3f && l.seen <= t ? l.g * live : 0f;        // перестали просить — сама затихает
                l.s.volume = Mathf.MoveTowards(l.s.volume, Mathf.Clamp01(g), dt * 8f);
                l.s.pitch = Mathf.Lerp(l.s.pitch, Mathf.Max(0.05f, l.p), Mathf.Min(1f, dt * 20f));
                if (l.s.volume > 0.001f) { if (!l.s.isPlaying) { l.s.time = Random.value * l.s.clip.length * 0.9f; l.s.Play(); } }
                else if (l.s.isPlaying) l.s.Stop();
            }
            if (want != cur)
            {
                cur = want; on ^= 1;
                AudioClip c = null;
                if (cur.Length > 0 && !songs.TryGetValue(cur, out c)) { c = Resources.Load<AudioClip>("Audio/music_" + cur); songs[cur] = c; if (c == null) Debug.LogWarning("IMAGO: нет музыки Audio/music_" + cur); }
                deck[on].Stop(); deck[on].clip = c; deckV[on] = cur == "calm" ? 0f : 0.9f;
                if (c != null) { deck[on].time = 0f; deck[on].Play(); }
            }
            float full = Snd.MusicVolume * Snd.MusicVolume * 0.62f * (live > 0f ? 1f : 0.45f), ton = live > 0f ? tone : 900f;
            for (int i = 0; i < 2; i++)
            {
                deckV[i] = Mathf.MoveTowards(deckV[i], i == on ? 1f : 0f, dt / (cur == "calm" ? 2f : 0.35f));
                deck[i].volume = deckV[i] * full;
                if (deckV[i] <= 0f && i != on && deck[i].isPlaying) deck[i].Stop();
                deckF[i].cutoffFrequency = Mathf.Lerp(deckF[i].cutoffFrequency, ton, Mathf.Min(1f, dt * 8f));
            }
        }
    }
}
