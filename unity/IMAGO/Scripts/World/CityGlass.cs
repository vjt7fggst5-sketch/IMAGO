using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Прозрачные стёкла там, куда можно войти или заглянуть: пустые этажи башен, Зал Совета, кабины машин, челнок. Сквозь них видно и можно
    /// пролететь — стекло бьётся (City.Through). Где какое — Resources/Arena/arena_glass.bytes. Рисует шейдер IMAGO/Clear. Перенос js/map/clear.js.
    /// </summary>
    public class CityGlass : MonoBehaviour
    {
        public static CityGlass I;
        public CityWindows.Pane[] Panes = new CityWindows.Pane[0];
        const int Side = 64;                               // состояние — картинка 64 × 64: разбито ли, куда попали
        Color32[] state;
        Texture2D stateTex;
        bool dirty;
        static readonly int StateId = Shader.PropertyToID("_ImagoClear");

        public void Build()
        {
            I = this;
            state = new Color32[Side * Side];
            for (int i = 0; i < state.Length; i++) state[i] = new Color32(0, 0, 0, 255);
            stateTex = new Texture2D(Side, Side, TextureFormat.RGBA32, false, true) { name = "IMAGO_Clear", filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
            stateTex.SetPixels32(state); stateTex.Apply(false);
            Shader.SetGlobalTexture(StateId, stateTex);
            Shader sh = Shader.Find("IMAGO/Clear");
            var ta = Resources.Load<TextAsset>("Arena/arena_glass");
            if (sh == null || ta == null) { Debug.LogError("IMAGO: нет прозрачных стёкол (шейдер IMAGO/Clear или Resources/Arena/arena_glass.bytes)"); return; }
            var mat = Look = new Material(sh) { name = "IMAGO_Clear" };
            byte[] raw;
            using (var gz = new GZipStream(new MemoryStream(ta.bytes), CompressionMode.Decompress))
            using (var ms = new MemoryStream()) { gz.CopyTo(ms); raw = ms.ToArray(); }
            int n = System.BitConverter.ToInt32(raw, 4), aL = 8 + n * 48, aK = aL + n * 12, aS = aK + n;
            if (aS + n + n * 2 != raw.Length || n > Side * Side) { Debug.LogError("IMAGO: arena_glass.bytes повреждён, длина не сходится."); return; }

            Panes = new CityWindows.Pane[n];
            var cells = new Dictionary<int, List<int>>();
            for (int i = 0; i < n; i++)
            {
                var q = new Vector3[4];
                for (int k = 0; k < 4; k++) q[k] = new Vector3(System.BitConverter.ToSingle(raw, 8 + i * 48 + k * 12), System.BitConverter.ToSingle(raw, 12 + i * 48 + k * 12), System.BitConverter.ToSingle(raw, 16 + i * 48 + k * 12));
                Vector3 mid = (q[0] + q[1] + q[2] + q[3]) * 0.25f, U = (q[3] - q[0] + q[2] - q[1]) * 0.5f, V = (q[1] - q[0] + q[2] - q[3]) * 0.5f;
                float w = U.magnitude, h = V.magnitude;
                Vector3 u = U / w, N = Vector3.Cross(V, U).normalized, v = Vector3.Cross(U, N).normalized;
                if (Vector3.Dot(v, V) < 0f) v = -v;
                var p = new CityWindows.Pane { id = i, clear = true, st = raw[aS + i], kind = raw[aK + i], c = mid, u = u, v = v, n = N, w = w, h = h, o = mid - u * (w * 0.5f) - v * (h * 0.5f), q = q, e = new Vector2[4] };
                for (int k = 0; k < 4; k++) p.e[k] = new Vector2(Vector3.Dot(q[k] - mid, u), Vector3.Dot(q[k] - mid, v));
                p.broken = p.home = p.st == 1;
                Panes[i] = p;
                p.sd = p.s2 = (uint)(i * 2654435761L) % 4093 / 7f;
                p.li = new Color32[4];
                for (int k = 0; k < 4; k++) p.li[k] = new Color32(raw[aL + i * 12 + k * 3], raw[aL + i * 12 + k * 3 + 1], raw[aL + i * 12 + k * 3 + 2], 255);
                if (p.st != 0) continue;                       // разбитые и треснувшие рисует CityFrac
                int key = ((Mathf.FloorToInt(mid.x / 20f) + 32) * 64 + Mathf.FloorToInt(mid.y / 24f) + 8) * 64 + Mathf.FloorToInt(mid.z / 20f) + 32;
                List<int> l;
                if (!cells.TryGetValue(key, out l)) cells[key] = l = new List<int>();
                l.Add(i);
            }

            foreach (List<int> L in cells.Values)
            {
                var mesh = new Mesh { name = "IMAGO_Clear" };
                var on = new List<CityWindows.Pane>(L.Count);
                foreach (int k in L) on.Add(Panes[k]);
                Fill(mesh, on, 0);
                mesh.UploadMeshData(true);
                var go = new GameObject("Clear Glass");
                go.transform.SetParent(transform, false);
                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                var mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = mat; mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false; mr.lightProbeUsage = LightProbeUsage.Off; mr.reflectionProbeUsage = ReflectionProbeUsage.Off;
            }
        }

        /// <summary>Чем рисуются целые стёкла.</summary>
        public Material Look { get; private set; }

        /// <summary>Сетка целых стёкол. shift — сдвиг номера в картинке состояния: у стёкол, которые едут с падающей машиной, свои места.</summary>
        public static void Fill(Mesh mesh, List<CityWindows.Pane> L, int shift)
        {
            int m = L.Count;
            var pos = new Vector3[m * 4]; var col = new Color32[m * 4]; var t = new int[m * 6];
            var q0 = new List<Vector4>(m * 4); var q1 = new List<Vector4>(m * 4); var q2 = new List<Vector4>(m * 4); var q3 = new List<Vector4>(m * 4);
            for (int j = 0; j < m; j++)
            {
                CityWindows.Pane p = L[j];
                int r = 0, g = 0, b = 0;
                for (int k = 0; k < 4; k++) { r += p.li[k].r; g += p.li[k].g; b += p.li[k].b; }
                var light = new Color32((byte)(r / 4), (byte)(g / 4), (byte)(b / 4), 255);
                var kind = new Vector4(p.kind, p.st, (uint)(p.id * 2654435761L) % 4093 / 7f, p.id + shift);
                for (int k = 0; k < 4; k++)
                {
                    float x = k > 1 ? 1f : 0f, y = k == 1 || k == 2 ? 1f : 0f;
                    pos[j * 4 + k] = p.q[k]; col[j * 4 + k] = light;
                    q0.Add(new Vector4(x, y, p.w, p.h)); q1.Add(kind); q2.Add(Vector3.Lerp(p.q[3] - p.q[0], p.q[2] - p.q[1], y)); q3.Add(Vector3.Lerp(p.q[1] - p.q[0], p.q[2] - p.q[3], x));
                }
                t[j * 6] = j * 4; t[j * 6 + 1] = j * 4 + 1; t[j * 6 + 2] = j * 4 + 2; t[j * 6 + 3] = j * 4; t[j * 6 + 4] = j * 4 + 2; t[j * 6 + 5] = j * 4 + 3;
            }
            mesh.Clear();
            mesh.vertices = pos; mesh.colors32 = col; mesh.SetUVs(0, q0); mesh.SetUVs(1, q1); mesh.SetUVs(2, q2); mesh.SetUVs(3, q3); mesh.triangles = t;
            mesh.RecalculateBounds();
        }

        /// <summary>k: 0 — разбито 0…1, 1 и 2 — куда попали.</summary>
        public void Set(int id, int k, float v)
        {
            if (id >= state.Length) return;
            byte b = (byte)Mathf.Clamp(Mathf.RoundToInt(v * 255f), 0, 255);
            Color32 c = state[id];
            if (k == 0) c.r = b; else if (k == 1) c.g = b; else c.b = b;
            state[id] = c;
            dirty = true;
        }

        void LateUpdate() { if (dirty) { dirty = false; stateTex.SetPixels32(state); stateTex.Apply(false); } }

        void OnDestroy() { if (I == this) I = null; }
    }
}
