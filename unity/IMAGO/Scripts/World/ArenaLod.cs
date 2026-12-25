using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Что из города рисовать. 1) Мелкие детали (карнизы, болты, решётки, рамы) видны только рядом с камерой; издалека вместо них упрощённая замена, участки 16 × 16 м.
    /// 2) То, что целиком закрыто домами, не рисуем вовсе: для каждой клетки воздуха (8 × 8 м, 13 слоёв по высоте) заранее посчитано лучами, какие участки из неё видно
    /// (Resources/Arena/arena_seen.bytes, делает /home/claude/pvs). Картинка от этого не меняется — пропадает только работа.
    /// </summary>
    public class ArenaLod : MonoBehaviour
    {
        /// <summary>Ближе этого расстояния (м) до участка показываем подробности.</summary>
        public static float NearDistance = 70f;
        /// <summary>Не рисовать закрытое домами (выключается только для проверки).</summary>
        public static bool Hide = true;

        class Cell
        {
            public float x0, y0, z0, x1, y1, z1;
            public bool any;                              // участок подробностей: вблизи одно, вдали другое
            public int item, now = -1;
            public readonly List<Renderer> near = new List<Renderer>();
            public readonly List<Renderer> far = new List<Renderer>();
        }

        readonly Dictionary<int, Cell> cells = new Dictionary<int, Cell>();
        Cell[] list = new Cell[0];
        bool fresh;
        Transform cam;

        /// <summary>key — место участка (x × 4096 + z); lod — участок подробностей 16 м, иначе колонна 24 м, видная всегда.</summary>
        public void Add(int key, bool lod, Renderer r, Bounds b, bool isNear)
        {
            int k = lod ? key : key | 1 << 28;
            Cell c;
            Vector3 lo = b.min, hi = b.max;
            if (!cells.TryGetValue(k, out c))
            {
                c = new Cell { x0 = lo.x, y0 = lo.y, z0 = lo.z, x1 = hi.x, y1 = hi.y, z1 = hi.z, any = lod, item = Item(key, lod) };
                cells.Add(k, c);
                fresh = true;
            }
            else
            {
                c.x0 = Mathf.Min(c.x0, lo.x); c.y0 = Mathf.Min(c.y0, lo.y); c.z0 = Mathf.Min(c.z0, lo.z);
                c.x1 = Mathf.Max(c.x1, hi.x); c.y1 = Mathf.Max(c.y1, hi.y); c.z1 = Mathf.Max(c.z1, hi.z);
            }
            (isNear || !lod ? c.near : c.far).Add(r);
        }

        /// <summary>Видно ли то, что стоит в этой точке (бочки): по колонне, где оно стоит.</summary>
        public bool Sees(Vector3 p)
        {
            if (seen == null || at < 0) return true;
            int i = Item(Mathf.FloorToInt((p.x + 288f) / columns) * 4096 + Mathf.FloorToInt((p.z + 288f) / columns), false);
            return i < 0 || (sets[at + (i >> 3)] & 1 << (i & 7)) != 0;
        }

        // ---------------------------------------------------------------- что откуда видно

        byte[] sets;
        int[] seen;                                      // клетка воздуха → где её набор; −1 — показывать всё
        float[] layers;
        float x0, z0, size, columns = 24f;
        int nx, nz, at = -1;
        readonly Dictionary<int, int> items = new Dictionary<int, int>();

        void Awake()
        {
            var ta = Resources.Load<TextAsset>("Arena/arena_seen");
            if (ta == null) { Debug.LogWarning("IMAGO: нет Resources/Arena/arena_seen.bytes — рисуется и то, что закрыто домами."); return; }
            byte[] b;
            using (var gz = new GZipStream(new MemoryStream(ta.bytes), CompressionMode.Decompress))
            using (var ms = new MemoryStream()) { gz.CopyTo(ms); b = ms.ToArray(); }
            if (b.Length < 48 || b[0] != 'I' || b[1] != 'S' || b[2] != 'E' || b[3] != '1') { Debug.LogError("IMAGO: arena_seen.bytes не того вида."); return; }
            int ni = System.BitConverter.ToInt32(b, 4), nl = System.BitConverter.ToInt32(b, 16), ns = System.BitConverter.ToInt32(b, 20);
            nx = System.BitConverter.ToInt32(b, 8); nz = System.BitConverter.ToInt32(b, 12);
            x0 = System.BitConverter.ToSingle(b, 24); z0 = System.BitConverter.ToSingle(b, 28); size = System.BitConverter.ToSingle(b, 32); columns = System.BitConverter.ToSingle(b, 36);
            int o = 40, step = (ni + 7) / 8;
            layers = new float[nl + 1];
            for (int i = 0; i <= nl; i++, o += 4) layers[i] = System.BitConverter.ToSingle(b, o);
            for (int i = 0; i < ni; i++, o += 4) items[System.BitConverter.ToInt32(b, o)] = i;
            var map = new int[nx * nz * nl];
            for (int i = 0; i < map.Length; i++, o += 2) { int k = System.BitConverter.ToUInt16(b, o); map[i] = k == 65535 ? -1 : k * step; }
            if (o + ns * step != b.Length) { Debug.LogError("IMAGO: arena_seen.bytes повреждён, длина не сходится."); items.Clear(); return; }
            sets = new byte[ns * step];
            System.Buffer.BlockCopy(b, o, sets, 0, sets.Length);
            seen = map;
        }

        int Item(int key, bool lod) { int i; return items.TryGetValue(lod ? key : key | 1 << 28, out i) ? i : -1; }

        int Where(Vector3 p)
        {
            if (seen == null || !Hide) return -1;
            int i = Mathf.FloorToInt((p.x - x0) / size), j = Mathf.FloorToInt((p.z - z0) / size), k = 0;
            if (i < 0 || j < 0 || i >= nx || j >= nz || p.y < layers[0] || p.y >= layers[layers.Length - 1]) return -1;
            while (p.y >= layers[k + 1]) k++;
            return seen[(k * nz + j) * nx + i];
        }

        void LateUpdate()
        {
            if (cam == null)
            {
                if (Camera.main == null) return;
                cam = Camera.main.transform;
            }
            if (fresh) { fresh = false; list = new Cell[cells.Count]; int k = 0; foreach (Cell c in cells.Values) list[k++] = c; }
            Vector3 p = cam.position;
            float lim = NearDistance * NearDistance;
            at = Where(p);
            for (int n = 0; n < list.Length; n++)
            {
                Cell c = list[n];
                bool see = at < 0 || c.item < 0 || (sets[at + (c.item >> 3)] & 1 << (c.item & 7)) != 0, on = see;
                if (c.any)
                {
                    float x = p.x < c.x0 ? c.x0 - p.x : p.x > c.x1 ? p.x - c.x1 : 0f, y = p.y < c.y0 ? c.y0 - p.y : p.y > c.y1 ? p.y - c.y1 : 0f, z = p.z < c.z0 ? c.z0 - p.z : p.z > c.z1 ? p.z - c.z1 : 0f;
                    on = x * x + y * y + z * z < lim;
                }
                int go = see ? on ? 1 : 2 : 0;           // 0 — закрыт домами, 1 — подробно, 2 — замена
                if (go == c.now) continue;
                c.now = go;
                for (int i = 0; i < c.near.Count; i++) c.near[i].enabled = go == 1;
                for (int i = 0; i < c.far.Count; i++) c.far[i].enabled = go == 2;
            }
        }
    }
}
