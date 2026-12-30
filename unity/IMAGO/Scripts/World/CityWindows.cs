using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Окна города: за каждым стеклом комната с глубиной, в стекле отражается улица, стекло бьётся. Где какое окно — Resources/Arena/windows.bytes
    /// (тот же файл, что в приложении). Створки ложатся поверх граней карты; комнату рисует шейдер IMAGO/Window. Перенос js/map/windows.js и panes.js.
    /// </summary>
    public class CityWindows : MonoBehaviour
    {
        /// <summary>Створка: угол, стороны, куда смотрит, сколько метров; st — что с ней (0 цела, 1 горит свет, 2 холодный свет, 3 шторы, 4 жалюзи, 5 разбита, 6 пустой проём).</summary>
        public class Pane
        {
            public int id, st, cell;
            public Vector3 o, u, v, n, c;
            public float w, h;
            public bool broken, lamp = true;              // broken — стекло уже бьют (целого больше нет)
            public bool gone;                             // не осталось ни одного куска
            public GlassBreak f, spare;                   // разлом, если по стеклу попали; spare — давно разбитое с самого начала
            public int lod;                               // 4 — видна вблизи, 8 — издали
            public float sd, s2, view, y0, y1 = 1f;       // зёрна и вид улицы — чтобы куски выглядели точно как целое стекло
            public Color32[] li;                          // свет: у окна низ и верх, у прозрачного — четыре угла
            // только у прозрачных стёкол (CityGlass): вид, четыре угла в мире и в плоскости стекла, было ли разбито с самого начала
            public bool clear, home;
            public int kind;
            public Vector3[] q;
            public Vector2[] e;
        }

        public static CityWindows I;
        public Pane[] Panes = new Pane[0];
        public Texture2D Pan;                              // двенадцать чётких видов улицы
        public int Count;
        const int Side = 192;                              // состояние створок — картинка 192 × 192: разбита ли, куда попали, горит ли лампа
        Color32[] state;
        Texture2D stateTex;
        bool dirty;
        Material mat;
        static readonly int StateId = Shader.PropertyToID("_ImagoPane"), PxId = Shader.PropertyToID("_ImagoPx");

        static byte[] raw;
        static int n;
        static short S(int at, int i) { return System.BitConverter.ToInt16(raw, at + i * 2); }
        static Vector3 S3(int at, int i) { return new Vector3(S(at, i), S(at, i + n), S(at, i + 2 * n)) / 2000f; }

        public void Build(ArenaLod lod)
        {
            I = this;
            state = new Color32[Side * Side];
            for (int i = 0; i < state.Length; i++) state[i] = new Color32(0, 0, 0, 255);
            stateTex = new Texture2D(Side, Side, TextureFormat.RGBA32, false, true) { name = "IMAGO_Panes", filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
            stateTex.SetPixels32(state); stateTex.Apply(false);
            Shader.SetGlobalTexture(StateId, stateTex);
            Shader sh = Shader.Find("IMAGO/Window");
            var ta = Site.Load("windows");
            if (sh == null || ta == null) { Debug.LogError("IMAGO: нет окон города (шейдер IMAGO/Window или Resources/Arena/windows.bytes)"); return; }
            mat = new Material(sh) { name = "IMAGO_Windows" };
            Shader.SetGlobalFloat("_ImagoMil", Site.AtBase ? 1f : 0f);
            mat.SetTexture("_RoomL", CityProbes.Picture("Arena/rooms_l", true)); mat.SetTexture("_RoomS", CityProbes.Picture("Arena/rooms_s", true)); mat.SetTexture("_Pan", Pan = CityProbes.Picture("Arena/panos", false));

            using (var gz = new GZipStream(new MemoryStream(ta.bytes), CompressionMode.Decompress))
            using (var ms = new MemoryStream()) { gz.CopyTo(ms); raw = ms.ToArray(); }
            n = System.BitConverter.ToInt32(raw, 4);
            int ids = System.BitConverter.ToInt32(raw, 8), o = 16;
            int aO = o; o += n * 12; int aId = o; o += n * 4; int aCell = o; o += n * 4;
            int aU = o; o += n * 6; int aV = o; o += n * 6; int aR = o; o += n * 8; int aW = o; o += n * 4; int aG = o; o += n * 4;
            int aLo = o; o += n * 3; int aHi = o; o += n * 3; int aSt = o; o += n; int aFl = o; o += n;
            if (o != raw.Length) { Debug.LogError("IMAGO: windows.bytes повреждён, длина не сходится."); raw = null; return; }

            var O = new Vector3[n]; var U = new Vector3[n]; var V = new Vector3[n]; var id = new int[n];
            Panes = new Pane[ids];
            for (int i = 0; i < n; i++)
            {
                O[i] = new Vector3(System.BitConverter.ToSingle(raw, aO + i * 4), System.BitConverter.ToSingle(raw, aO + (i + n) * 4), System.BitConverter.ToSingle(raw, aO + (i + 2 * n) * 4));
                U[i] = S3(aU, i); V[i] = S3(aV, i); id[i] = System.BitConverter.ToInt32(raw, aId + i * 4);
                float w = U[i].magnitude, h = V[i].magnitude;
                Pane p = Panes[id[i]];
                int lodI = raw[aFl + i] & 12;
                if (p != null && ((p.lod != lodI && (p.lod == 4 || lodI == 8)) || (p.lod == lodI && p.w * p.h >= w * h))) continue;      // за створку отвечает та, что видна вблизи
                Panes[id[i]] = p = new Pane { id = id[i], lod = lodI, w = w, h = h, o = O[i], u = U[i] / w, v = V[i] / h, c = O[i] + (U[i] + V[i]) * 0.5f, n = Vector3.Cross(V[i], U[i]).normalized, st = raw[aSt + i] & 15, cell = System.BitConverter.ToInt32(raw, aCell + i * 4) };
                float H = S(aW, i + n) / 1000f;
                p.sd = Hash(p.cell + 1); p.s2 = p.sd * 7f + S(aR, i) / 16384f * 31f; p.y0 = S(aR, i + n) / 16384f * H; p.y1 = S(aR, i + 3 * n) / 16384f * H;
                p.li = new[] { new Color32(raw[aLo + i], raw[aLo + i + n], raw[aLo + i + 2 * n], 255), new Color32(raw[aHi + i], raw[aHi + i + n], raw[aHi + i + 2 * n], 255) };
                p.gone = p.st == 6;
            }

            var memo = new Dictionary<int, int>();
            foreach (Pane p in Panes) if (p != null) p.view = View(p, memo);
            int s = 0;
            Count = n;
            while (s < n)
            {
                int e = s + 1;
                while (e < n && raw[aFl + e] == raw[aFl + s] && S(aG, e) == S(aG, s) && S(aG, e + n) == S(aG, s + n)) e++;
                int m = e - s;
                var pos = new Vector3[m * 4]; var nor = new Vector3[m * 4]; var col = new Color32[m * 4]; var t = new int[m * 6];
                var q0 = new List<Vector4>(m * 4); var q1 = new List<Vector4>(m * 4); var q2 = new List<Vector4>(m * 4); var q3 = new List<Vector4>(m * 4);
                for (int j = 0; j < m; j++)
                {
                    int i = s + j, st = raw[aSt + i], cell = System.BitConverter.ToInt32(raw, aCell + i * 4);
                    Vector3 N = Vector3.Cross(V[i], U[i]).normalized;
                    float w = U[i].magnitude, h = V[i].magnitude, W = S(aW, i) / 1000f, H = S(aW, i + n) / 1000f, seed = Hash(cell + 1);
                    float x0 = S(aR, i) / 16384f, y0 = S(aR, i + n) / 16384f, x1 = S(aR, i + 2 * n) / 16384f, y1 = S(aR, i + 3 * n) / 16384f;
                    float view = Panes[id[i]].view;
                    var lo = new Color32(raw[aLo + i], raw[aLo + i + n], raw[aLo + i + 2 * n], (byte)st); var hi = new Color32(raw[aHi + i], raw[aHi + i + n], raw[aHi + i + 2 * n], (byte)st);
                    for (int k = 0; k < 4; k++)
                    {
                        float qx = k == 1 || k == 2 ? 1f : 0f, qy = k > 1 ? 1f : 0f;
                        int a = j * 4 + k;
                        pos[a] = O[i] + U[i] * qx + V[i] * qy; nor[a] = N; col[a] = qy > 0.5f ? hi : lo;
                        q0.Add(new Vector4(qx, qy, w, h));
                        q1.Add(new Vector4(W, H, seed, view));
                        q2.Add(new Vector4(Mathf.Lerp(x0, x1, qx) * W, Mathf.Lerp(y0, y1, qy) * H, id[i], st));
                        Vector3 X = U[i] / w;
                        q3.Add(new Vector4(X.x, X.y, X.z, x0));
                    }
                    t[j * 6] = j * 4; t[j * 6 + 1] = j * 4 + 2; t[j * 6 + 2] = j * 4 + 1; t[j * 6 + 3] = j * 4; t[j * 6 + 4] = j * 4 + 3; t[j * 6 + 5] = j * 4 + 2;
                }
                var mesh = new Mesh { name = "IMAGO_Windows_" + s, indexFormat = m * 4 > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16 };
                mesh.vertices = pos; mesh.normals = nor; mesh.colors32 = col; mesh.SetUVs(0, q0); mesh.SetUVs(1, q1); mesh.SetUVs(2, q2); mesh.SetUVs(3, q3); mesh.triangles = t;
                mesh.RecalculateBounds();
                Bounds b = mesh.bounds;
                mesh.UploadMeshData(true);
                var go = new GameObject("Windows");
                go.transform.SetParent(transform, false);
                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                var mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = mat; mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false; mr.lightProbeUsage = LightProbeUsage.Off; mr.reflectionProbeUsage = ReflectionProbeUsage.Off;
                int fl = raw[aFl + s];
                if (lod != null) lod.Add(S(aG, s) * 4096 + S(aG, s + n), (fl & 12) != 0, mr, b, (fl & 4) != 0);
                s = e;
            }
            raw = null;
        }

        static float Hash(int i) { return (uint)(i * 2654435761L) % 4093 / 7f; }

        // какой из двенадцати чётких видов улицы отражать этой створке: ближний, что перед стеклом
        static int View(Pane p, Dictionary<int, int> memo)
        {
            int key = ((Mathf.RoundToInt(p.c.x / 6f) + 64) * 256 + Mathf.RoundToInt(p.c.z / 6f) + 64) * 16 + (Mathf.RoundToInt(p.n.x) + 1) * 4 + Mathf.RoundToInt(p.n.z) + 1, b;
            if (memo.TryGetValue(key, out b)) return b;
            float d0 = 1e9f;
            b = 0;
            for (int i = 0; i < CityProbes.Panos.Length; i++)
            {
                Vector3 v = CityProbes.Panos[i] - p.c;
                float f = v.x * p.n.x + v.z * p.n.z, d = new Vector3(v.x - p.n.x * 8f, v.y * 0.3f, v.z - p.n.z * 8f).magnitude;
                if (f < 1.5f) d = d * 2f + 40f;
                if (d < d0) { d0 = d; b = i; }
            }
            memo[key] = b;
            return b;
        }

        /// <summary>k: 0 — разбита 0…1, 1 и 2 — куда попали, 3 — лампа в комнате (1 горит, 0,5 мигает, 0 погасла).</summary>
        public void Set(int id, int k, float v)
        {
            if (id >= state.Length) return;
            byte b = (byte)Mathf.Clamp(Mathf.RoundToInt(v * 255f), 0, 255);
            Color32 c = state[id];
            if (k == 0) c.r = b; else if (k == 1) c.g = b; else if (k == 2) c.b = b; else c.a = b;
            state[id] = c;
            dirty = true;
        }

        void LateUpdate()
        {
            if (dirty) { dirty = false; stateTex.SetPixels32(state); stateTex.Apply(false); }
            Camera c = Camera.main;
            if (c != null) Shader.SetGlobalFloat(PxId, 2f * Mathf.Tan(c.fieldOfView * 0.5f * Mathf.Deg2Rad) / Mathf.Max(1, Screen.height));
        }

        void OnDestroy() { if (I == this) I = null; }
    }
}
