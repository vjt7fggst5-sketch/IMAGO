using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Телевизоры города: гнутый экран с пикселями и подсветкой, на нём неоновая вывеска. От пуль трескаются, идут полосами и гаснут (правила — City).
    /// Где какой — Resources/Arena/arena_tv.bytes, слова — tv.bytes и tv_en.bytes. Рисует шейдер IMAGO/Tv. Перенос js/map/tv.js.
    /// </summary>
    public class CityTv : MonoBehaviour
    {
        /// <summary>Экран: c — середина, u — вправо, v — вверх, n — к зрителю; st: 0 работает, 1 часть букв мертва, 2 выключен, 3 разбит.</summary>
        public class Tv
        {
            public int id, word, st, hits, shot = -1, first, count;
            public bool flat, dead;
            public Vector3 c, u, v, n;
            public float w, h, hp;
        }

        public static CityTv I;
        public Tv[] All = new Tv[0];
        const float Sag = 0.030f;                              // насколько края гнутого экрана ближе к зрителю, доля ширины (как в tvset.py и js/map/tv.js)
        // ширина слова и высота букв на листе: КОВЧЕГ, МЕТРО, СЕКТОР 7, ОТЕЛЬ, БАР, КИНО, ЛАПША, АПТЕКА, НОЧЬ
        static readonly float[] WideRu = { 759f, 675f, 900f, 651f, 372f, 522f, 708f, 786f, 510f }, TallRu = { 150f, 150f, 135f, 150f, 150f, 150f, 150f, 150f, 150f };
        static readonly float[] WideEn = { 372f, 678f, 900f, 639f, 375f, 720f, 900f, 900f, 567f }, TallEn = { 150f, 150f, 134f, 150f, 150f, 150f, 146f, 123f, 150f };
        static readonly Color[] Tints =
        {
            new Color(0.16f, 0.76f, 1f), new Color(1f, 0.56f, 0.14f), new Color(1f, 0.68f, 0.18f), new Color(1f, 0.22f, 0.52f), new Color(1f, 0.18f, 0.74f),
            new Color(1f, 0.46f, 0.14f), new Color(1f, 0.20f, 0.14f), new Color(0.16f, 1f, 0.44f), new Color(0.54f, 0.32f, 1f),
        };
        Mesh mesh;
        readonly List<Vector4> state = new List<Vector4>();
        readonly List<Vector4>[] hit = { new List<Vector4>(), new List<Vector4>(), new List<Vector4>(), new List<Vector4>() };
        bool dirty;

        public static Color Tint(Tv p) { return Tints[Mathf.Clamp(p.word, 0, Tints.Length - 1)]; }

        public void Build(CityFrac cracks)
        {
            I = this;
            Shader sh = Shader.Find("IMAGO/Tv");
            var ta = Resources.Load<TextAsset>("Arena/arena_tv");
            if (sh == null || ta == null) { Debug.LogError("IMAGO: нет телевизоров (шейдер IMAGO/Tv или Resources/Arena/arena_tv.bytes)"); return; }
            byte[] raw;
            using (var gz = new GZipStream(new MemoryStream(ta.bytes), CompressionMode.Decompress))
            using (var ms = new MemoryStream()) { gz.CopyTo(ms); raw = ms.ToArray(); }
            int n = System.BitConverter.ToInt32(raw, 4), aL = 8 + n * 48, aK = aL + n * 12, aS = aK + n;
            if (aS + n != raw.Length) { Debug.LogError("IMAGO: arena_tv.bytes повреждён, длина не сходится."); return; }

            All = new Tv[n];
            var pos = new List<Vector3>(); var nor = new List<Vector3>(); var tan = new List<Vector4>(); var col = new List<Color32>(); var tri = new List<int>();
            var q0 = new List<Vector4>(); var q6 = new List<Vector4>();
            float[] wide = Lang.En ? WideEn : WideRu, tall = Lang.En ? TallEn : TallRu;
            for (int i = 0; i < n; i++)
            {
                var q = new Vector3[4];
                for (int k = 0; k < 4; k++) q[k] = new Vector3(System.BitConverter.ToSingle(raw, 8 + i * 48 + k * 12), System.BitConverter.ToSingle(raw, 12 + i * 48 + k * 12), System.BitConverter.ToSingle(raw, 16 + i * 48 + k * 12));
                Vector3 U = (q[3] - q[0] + q[2] - q[1]) * 0.5f, V = (q[1] - q[0] + q[2] - q[3]) * 0.5f;
                int r = 0, g = 0, b = 0;
                for (int k = 0; k < 4; k++) { r += raw[aL + i * 12 + k * 3]; g += raw[aL + i * 12 + k * 3 + 1]; b += raw[aL + i * 12 + k * 3 + 2]; }
                var p = new Tv { id = i, word = raw[aK + i] & 15, flat = (raw[aK + i] >> 4 & 1) != 0, st = raw[aS + i], c = (q[0] + q[1] + q[2] + q[3]) * 0.25f, w = U.magnitude, h = V.magnitude };
                p.u = U / p.w; p.v = V / p.h; p.n = Vector3.Cross(p.v, p.u).normalized;
                p.hp = Strong(p); p.dead = p.st > 1; p.first = pos.Count;
                All[i] = p;
                bool up = p.h > p.w;
                int word = up && p.word > 7 ? 3 : p.word, cols = p.w >= 4.95f ? 10 : 6;
                float sag = p.flat || p.w < 1.17f ? 0f : p.w * Sag * 0.985f, dots = up ? 1000f / (0.86f * p.h) : Mathf.Max(wide[word] / (0.80f * p.w), tall[word] / ((p.w > 4f * p.h ? 0.60f : 0.44f) * p.h));
                var light = new Color32((byte)(r / 4), (byte)(g / 4), (byte)(b / 4), 255);
                for (int k = 0; k <= cols; k++)
                    for (int y = 0; y < 2; y++)
                    {
                        float x = k / (float)cols, c = x * 2f - 1f;
                        pos.Add(Vector3.Lerp(Vector3.Lerp(q[0], q[3], x), Vector3.Lerp(q[1], q[2], x), y) - p.n * (sag * (1f - c * c)));
                        nor.Add(p.u); tan.Add(new Vector4(p.v.x, p.v.y, p.v.z, sag)); col.Add(light);
                        q0.Add(new Vector4(x, y, p.w, p.h)); q6.Add(new Vector4(word, dots, up ? 1f : 0f, up ? 440f : wide[word] * 0.5f));
                        state.Add(Vector4.zero);
                        for (int m = 0; m < 4; m++) hit[m].Add(Vector4.zero);
                    }
                for (int k = 0; k < cols; k++) { int a = p.first + k * 2; tri.Add(a); tri.Add(a + 1); tri.Add(a + 2); tri.Add(a + 1); tri.Add(a + 3); tri.Add(a + 2); }
                p.count = pos.Count - p.first;
                Whole(p);
            }

            mesh = new Mesh { name = "IMAGO_Tv", indexFormat = IndexFormat.UInt16 };
            mesh.MarkDynamic();
            mesh.SetVertices(pos); mesh.SetNormals(nor); mesh.SetTangents(tan); mesh.SetColors(col); mesh.SetUVs(0, q0); mesh.SetUVs(6, q6);
            Send();
            mesh.SetTriangles(tri, 0);
            mesh.RecalculateBounds();
            var mat = new Material(sh) { name = "IMAGO_Tv" };
            Texture2D words = CityProbes.Picture("Arena/tv" + Lang.Tail, true);
            words.anisoLevel = 8;
            mat.SetTexture("_Tv", words);
            if (cracks != null) cracks.Cracks(mat);
            var go = new GameObject("City TVs");
            go.transform.SetParent(transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat; mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false; mr.lightProbeUsage = LightProbeUsage.Off; mr.reflectionProbeUsage = ReflectionProbeUsage.Off;
        }

        static float Strong(Tv p) { return p.w > 9f ? 1e9f : Mathf.Min(150f, 26f + p.w * p.h * 6f); }

        static float Rnd(int i, int k) { float v = Mathf.Sin((i + 1) * 12.9898f + k * 78.233f) * 43758.5453f; return v - Mathf.Floor(v); }

        void Put(Tv p, List<Vector4> to, Vector4 v) { for (int i = 0; i < p.count; i++) to[p.first + i] = v; dirty = true; }

        // как был до боя: у давно разбитого удары на месте, которое не меняется от запуска к запуску
        void Whole(Tv p)
        {
            var none = new Vector4(0f, 0f, -1e4f, -1f);
            int i = p.id;
            Put(p, state, new Vector4(p.word, p.st, (uint)(i * 2654435761L) % 997 / 7f, 0f));
            Put(p, hit[0], p.st == 3 ? new Vector4((Rnd(i, 1) - 0.5f) * p.w * 0.55f, (Rnd(i, 2) - 0.5f) * p.h * 0.55f, -100f, 4f + Rnd(i, 3) * 0.99f) : none);
            Put(p, hit[1], p.st == 3 && Rnd(i, 4) > 0.45f ? new Vector4((Rnd(i, 5) - 0.5f) * p.w * 0.8f, (Rnd(i, 6) - 0.5f) * p.h * 0.7f, -100f, Mathf.Floor(Rnd(i, 7) * 3.99f) + Rnd(i, 8) * 0.99f) : none);
            Put(p, hit[2], none); Put(p, hit[3], none);
            p.hits = 0; p.hp = Strong(p); p.dead = p.st > 1;
        }

        /// <summary>Удар в точку (метры от середины): трещина, чёрное пятно, мёртвые полосы. Больше четырёх на экран не рисуем.</summary>
        public void Hit(Tv p, float x, float y, bool big)
        {
            for (int k = 0; k < Mathf.Min(p.hits, 4); k++) { Vector4 q = hit[k][p.first]; if (new Vector2(q.x - x, q.y - y).magnitude < Mathf.Min(0.32f, p.h * 0.16f)) return; }
            if (p.st == 3 && p.hits == 0) p.hits = 2;
            if (p.hits > 3) return;
            Put(p, hit[p.hits], new Vector4(x, y, Time.time, (big ? 4f : Mathf.Floor(Random.value * 3.99f)) + Random.value * 0.99f));
            p.hits++;
        }

        /// <summary>Экран погас насовсем.</summary>
        public void Kill(Tv p) { if (p.st > 1) return; Vector4 s = state[p.first]; s.w = Mathf.Max(0.01f, Time.time); Put(p, state, s); }

        public void Restore() { foreach (Tv p in All) if (p.hits > 0 || p.dead != p.st > 1 || p.hp < Strong(p)) Whole(p); }

        void Send() { mesh.SetUVs(1, state); for (int k = 0; k < 4; k++) mesh.SetUVs(2 + k, hit[k]); dirty = false; }

        void LateUpdate() { if (dirty && mesh != null) Send(); }

        void OnDestroy() { if (I == this) I = null; }
    }
}
