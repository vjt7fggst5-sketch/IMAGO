using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>Коробка-препятствие уровня: центр, три оси (в мире) и полуразмеры вдоль них.</summary>
    public struct ArenaBox
    {
        public Vector3 c, ax, ay, az, half;
        public int flags;
    }

    public struct LiftDef { public Vector3 pos; public float radius, top, speed, reach; }      // reach — насколько дальше луча ещё несёт

    /// <summary>Грави-трамплин: встал в круг — получил готовую скорость броска.</summary>
    public struct PadDef { public Vector3 pos; public float radius; public Vector3 velocity; }

    public struct AgnecSpot
    {
        public Vector3 pos; public float yaw, height; public bool patrol; public Vector3 a, b;
    }

    /// <summary>Кусок карантинного щита над крышей крайнего дома: от a до b, снизу доверху.</summary>
    public struct ShieldDef { public Vector3 a, b; public float top; }

    public struct TeleDef { public string name; public Vector3 pos; public float yaw; }

    /// <summary>
    /// Карта боя «Площадь Ковчега». Уровень собран и освещён заранее (свет запечён в цвет вершин)
    /// и лежит в Resources/Arena: сетка, коробки столкновений, атлас текстур и точки (лифты, огни, Агнцы).
    /// Этот класс читает файлы и строит из них объекты сцены.
    /// </summary>
    public static class ArenaData
    {
        public const int NoWallRun = 1;   // по коробке нельзя бежать по стене
        public const int NoPlayer = 2;    // коробка только для теней, игрок проходит
        public const int NoLight = 4;     // герой упирается, а пули и взгляд проходят: граница карты, стёкла машин
        public const int Gloss = 32;      // признак куска сетки: краска, хром, корпус челнока, тёмные стёкла

        public static ArenaBox[] Boxes = new ArenaBox[0];
        public static Texture2D Atlas;                     // рисунок карты, 8×10 плиток по 512
        public static Texture2D Emission;                  // маска свечения (вдвое меньше); 1,0 — лампа, светит цветом вершины
        public static readonly List<LiftDef> Lifts = new List<LiftDef>();
        public static readonly List<PadDef> Pads = new List<PadDef>();
        public static readonly List<Vector4> Fires = new List<Vector4>();     // xyz, w — размер
        public static readonly List<Vector4> Smoke = new List<Vector4>();     // xyz, w — размер
        public static readonly List<Vector4> Spawns = new List<Vector4>();    // xyz, w = 1 — точка в воздухе
        public static readonly List<AgnecSpot> Agnecs = new List<AgnecSpot>();
        public static readonly List<TeleDef> Teleports = new List<TeleDef>();
        public static readonly List<ShieldDef> Shields = new List<ShieldDef>();
        public static readonly List<MirrorDef> Mirrors = new List<MirrorDef>();                                   // штаб: зеркала, за которыми стоит отражённая комната
        public static readonly List<SpareDef> Spares = new List<SpareDef>();                                      // штаб: запасные части костюма на держателях
        public static readonly List<StandDef> Stands = new List<StandDef>(), Suits = new List<StandDef>();      // штаб: оружие на стойках, костюм в доке
        public static Vector3 PlayerPos = new Vector3(0f, 5.2f, -108f);
        public static float PlayerYaw;
        public static int QuadCount, ChunkCount, ColliderCount;
        public static ArenaLod Lod;

        static float F(string s) { return float.Parse(s, CultureInfo.InvariantCulture); }

        /// <summary>Где луч из o по d пробивает щит над оградой (не дальше max). Щит — стоячие полотна между точками a и b.</summary>
        public static bool ShieldHit(Vector3 o, Vector3 d, float max, out float t)
        {
            t = max; bool hit = false;
            for (int i = 0; i < Shields.Count; i++)
            {
                ShieldDef q = Shields[i];
                float ex = q.b.x - q.a.x, ez = q.b.z - q.a.z, det = d.x * ez - d.z * ex;
                if (Mathf.Abs(det) < 1e-6f) continue;
                float wx = q.a.x - o.x, wz = q.a.z - o.z, k = (wx * ez - wz * ex) / det, u = (wx * d.z - wz * d.x) / det, y = o.y + d.y * k;
                if (k > 0f && k < t && u >= -0.01f && u <= 1.01f && y > q.a.y && y < q.top) { t = k; hit = true; }
            }
            return hit;
        }

        // рисунок карты и маска свечения: вывески и флаги — на языке игры
        static void Pictures()
        {
            var a = Site.Load("arena_atlas" + Lang.Tail);
            if (a == null) a = Site.Load("arena_atlas");
            if (a == null) Debug.LogError("IMAGO: не найден рисунок карты Assets/IMAGO/Resources/Arena/arena_atlas.bytes.");
            else Atlas = Picture(a.bytes, "IMAGO_ArenaAtlas", false);
            var e = Site.Load("arena_emis" + Lang.Tail);
            if (e == null) e = Site.Load("arena_emis");
            if (e != null) Emission = Picture(e.bytes, "IMAGO_ArenaEmission", true);
        }

        static Texture2D Picture(byte[] b, string name, bool linear)
        {
            var t = new Texture2D(2, 2, TextureFormat.RGB24, true, linear);
            t.LoadImage(b, true);                              // копия в обычной памяти не нужна
            t.name = name; t.filterMode = FilterMode.Point; t.wrapMode = TextureWrapMode.Clamp; t.anisoLevel = 8;
            return t;
        }

        /// <summary>Сменили язык: перерисовать вывески и флаги.</summary>
        public static void Repaint()
        {
            if (Mats.World == null) return;
            Texture2D a = Atlas, e = Emission;
            Pictures();
            if (a != null) Atlas.anisoLevel = a.anisoLevel;
            if (e != null && Emission != null) Emission.anisoLevel = e.anisoLevel;
            foreach (Material m in new[] { Mats.World, Mats.WorldCut }) { m.SetTexture("_MainTex", Atlas); m.SetTexture("_EmisTex", Emission != null ? Emission : Texture2D.blackTexture); }
            if (Mats.Gloss != null) Mats.Gloss.SetTexture("_MainTex", Atlas);
            if (a != null && a != Atlas) Object.Destroy(a);
            if (e != null && e != Emission) Object.Destroy(e);
        }

        /// <summary>Читает данные уровня. Вызывать до Mats.Build (нужен атлас).</summary>
        public static bool LoadData()
        {
            Lifts.Clear(); Pads.Clear(); Fires.Clear(); Smoke.Clear(); Spawns.Clear(); Agnecs.Clear(); Teleports.Clear(); Shields.Clear(); Stands.Clear(); Suits.Clear(); Spares.Clear(); Mirrors.Clear();
            var boxAsset = Site.Load("arena_boxes");
            var metaAsset = Site.Load("arena_meta");
            if (boxAsset == null || metaAsset == null)
            {
                Debug.LogError("IMAGO: не найдены файлы карты в Assets/IMAGO/Resources/Arena (arena_boxes, arena_meta).");
                return false;
            }

            Pictures();

            using (var br = new BinaryReader(new MemoryStream(boxAsset.bytes)))
            {
                br.ReadInt32();                       // 'IMCB'
                int n = br.ReadInt32();
                Boxes = new ArenaBox[n];
                for (int i = 0; i < n; i++)
                {
                    ArenaBox b;
                    b.c = V(br); b.ax = V(br); b.ay = V(br); b.az = V(br); b.half = V(br);
                    b.flags = br.ReadInt32();
                    Boxes[i] = b;
                }
            }

            string[] lines = metaAsset.text.Split('\n');
            for (int li = 0; li < lines.Length; li++)
            {
                string[] t = lines[li].Trim().Split(' ');
                if (t.Length < 4) continue;
                switch (t[0])
                {
                    case "player":
                        PlayerPos = new Vector3(F(t[1]), F(t[2]), F(t[3]));
                        PlayerYaw = t.Length > 4 ? F(t[4]) : 0f;
                        break;
                    case "lift":
                    {
                        LiftDef l;
                        l.pos = new Vector3(F(t[1]), F(t[2]), F(t[3])); l.radius = F(t[4]); l.top = F(t[5]); l.speed = F(t[6]); l.reach = t.Length > 7 ? F(t[7]) : 0f;
                        Lifts.Add(l);
                        break;
                    }
                    case "pad":
                    {
                        if (t.Length < 8) break;
                        PadDef pd;
                        pd.pos = new Vector3(F(t[1]), F(t[2]), F(t[3])); pd.radius = F(t[4]); pd.velocity = new Vector3(F(t[5]), F(t[6]), F(t[7]));
                        Pads.Add(pd);
                        break;
                    }
                    case "shield":
                    {
                        if (t.Length < 7) break;
                        ShieldDef sd;
                        sd.a = new Vector3(F(t[1]), F(t[5]), F(t[2])); sd.b = new Vector3(F(t[3]), F(t[5]), F(t[4])); sd.top = F(t[6]);
                        Shields.Add(sd);
                        break;
                    }
                    case "stand":
                    case "suit":
                    {
                        // имя x y z поворот размер наклон вид на_стойке
                        if (t.Length < 10) break;
                        var st = new StandDef { name = t[1], pos = new Vector3(F(t[2]), F(t[3]), F(t[4])), yaw = F(t[5]), scale = F(t[6]), roll = F(t[7]), kind = (int)F(t[8]), rack = F(t[9]) > 0.5f };
                        (t[0] == "suit" ? Suits : Stands).Add(st);
                        break;
                    }
                    case "mirror":                             // середина стекла, ширина, высота, комната: от и до
                        if (t.Length >= 12) Mirrors.Add(new MirrorDef { pos = new Vector3(F(t[1]), F(t[2]), F(t[3])), w = F(t[4]), h = F(t[5]), lo = new Vector3(F(t[6]), F(t[7]), F(t[8])), hi = new Vector3(F(t[9]), F(t[10]), F(t[11])) });
                        break;
                    case "spare":                              // имя x y z поворот, середина части в осях модели
                        if (t.Length >= 9) Spares.Add(new SpareDef { name = t[1], pos = new Vector3(F(t[2]), F(t[3]), F(t[4])), yaw = F(t[5]), mid = new Vector3(F(t[6]), F(t[7]), F(t[8])) });
                        break;
                    case "fire": Fires.Add(new Vector4(F(t[1]), F(t[2]), F(t[3]), t.Length > 4 ? F(t[4]) : 0.8f)); break;
                    case "smoke": Smoke.Add(new Vector4(F(t[1]), F(t[2]), F(t[3]), t.Length > 4 ? F(t[4]) : 4f)); break;
                    case "spawn": Spawns.Add(new Vector4(F(t[1]), F(t[2]), F(t[3]), t.Length > 4 ? F(t[4]) : 0f)); break;
                    case "agnec":
                    {
                        AgnecSpot a;
                        a.pos = new Vector3(F(t[1]), F(t[2]), F(t[3])); a.yaw = F(t[4]); a.height = F(t[5]);
                        a.patrol = t.Length >= 11 && t[6] == "patrol";
                        a.a = a.patrol ? new Vector3(F(t[7]), a.pos.y, F(t[8])) : a.pos;
                        a.b = a.patrol ? new Vector3(F(t[9]), a.pos.y, F(t[10])) : a.pos;
                        Agnecs.Add(a);
                        break;
                    }
                    case "tele":
                    {
                        if (t.Length < 6) break;
                        TeleDef d;
                        d.name = t[1].Replace('_', ' '); d.pos = new Vector3(F(t[2]), F(t[3]), F(t[4])); d.yaw = F(t[5]);
                        Teleports.Add(d);
                        break;
                    }
                }
            }
            return true;
        }

        static Vector3 V(BinaryReader br)
        {
            float x = br.ReadSingle(), y = br.ReadSingle(), z = br.ReadSingle();
            return new Vector3(x, y, z);
        }

        /// <summary>Число из слоя: младший и старший байты лежат порознь, знак — в младшем бите.</summary>
        static int Two(byte[] raw, int layer, int count, int i)
        {
            int z = raw[layer + i] | (raw[layer + count + i] << 8);
            return (z >> 1) ^ -(z & 1);
        }

        /// <summary>Нормаль из восьмигранной развёртки.</summary>
        static Vector3 Octa(float x, float z)
        {
            float y = 1f - Mathf.Abs(x) - Mathf.Abs(z);
            if (y < 0f) { float a = (1f - Mathf.Abs(z)) * (x >= 0f ? 1f : -1f), b = (1f - Mathf.Abs(x)) * (z >= 0f ? 1f : -1f); x = a; z = b; }
            return new Vector3(x, y, z).normalized;
        }

        static Vector3 At(float ox, float oy, float oz, float sc, int x, int y, int z)
        {
            return new Vector3(ox + (x & 65535) * sc, oy + (y & 65535) * sc, oz + (z & 65535) * sc);
        }

        static Color Light(float[] table, int y, int co, int cg)
        {
            int l = (y & 255) * 2, o = (sbyte)co * 2, g = (sbyte)cg * 2, t = l - g;
            return new Color(table[Mathf.Clamp(t + o, 0, 255)], table[Mathf.Clamp(l + g, 0, 255)], table[Mathf.Clamp(t - o, 0, 255)], 1f);
        }

        /// <summary>Угол стены в видеопамяти: 24 байта вместо 48. Место — те же 16 бит, что в файле (начало и шаг куска стоят у его предмета), номер лампы — четвёртым числом.</summary>
        [StructLayout(LayoutKind.Sequential)]
        struct Corner
        {
            public ushort x, y, z, lamp;
            public sbyte nx, ny, nz, nw;
            public ushort r, g, b, a;                    // свет — половинная точность
            public ushort u, v;
        }

        static readonly VertexAttributeDescriptor[] CornerLayout =
        {
            new VertexAttributeDescriptor(VertexAttribute.Position, VertexAttributeFormat.UNorm16, 4),
            new VertexAttributeDescriptor(VertexAttribute.Normal, VertexAttributeFormat.SNorm8, 4),
            new VertexAttributeDescriptor(VertexAttribute.Color, VertexAttributeFormat.Float16, 4),
            new VertexAttributeDescriptor(VertexAttribute.TexCoord0, VertexAttributeFormat.UNorm16, 2),
        };

        static Corner Make(int x, int y, int z, int u, int v, ushort[] half, int cy, int co, int cg, Vector3 n)
        {
            int l = (cy & 255) * 2, o = (sbyte)co * 2, g = (sbyte)cg * 2, t = l - g;
            Corner c;
            c.x = (ushort)x; c.y = (ushort)y; c.z = (ushort)z; c.lamp = 0;
            c.nx = (sbyte)Mathf.RoundToInt(n.x * 127f); c.ny = (sbyte)Mathf.RoundToInt(n.y * 127f); c.nz = (sbyte)Mathf.RoundToInt(n.z * 127f); c.nw = 0;
            c.r = half[Mathf.Clamp(t + o, 0, 255)]; c.g = half[Mathf.Clamp(l + g, 0, 255)]; c.b = half[Mathf.Clamp(t - o, 0, 255)]; c.a = 0x3C00;
            c.u = (ushort)u; c.v = (ushort)v;
            return c;
        }

        // два треугольника грани
        static void Two3(int[] t, int o, int a) { t[o] = a; t[o + 1] = a + 1; t[o + 2] = a + 2; t[o + 3] = a; t[o + 4] = a + 2; t[o + 5] = a + 3; }
        static void Two3(ushort[] t, int o, int a) { t[o] = (ushort)a; t[o + 1] = (ushort)(a + 1); t[o + 2] = (ushort)(a + 2); t[o + 3] = (ushort)a; t[o + 4] = (ushort)(a + 2); t[o + 5] = (ushort)(a + 3); }

        /// <summary>Кусок блестящей сетки из отдельного файла (машины на весу): углы, нормали, рисунок, свет, краска и материал.</summary>
        public class ShinyPart
        {
            public Vector3[] verts, norms;
            public Vector2[] uvs;
            public Color[] cols;
            public List<Vector4> paint;
            public Vector3 Mid { get { Vector3 lo = verts[0], hi = verts[0]; for (int i = 1; i < verts.Length; i++) { lo = Vector3.Min(lo, verts[i]); hi = Vector3.Max(hi, verts[i]); } return (lo + hi) * 0.5f; } }
        }

        /// <summary>Разбирает файл IMA2, где все куски блестящие (Resources/Arena/arena_cars.bytes). Порядок граней — как в файле.</summary>
        public static List<ShinyPart> Shiny(byte[] packed)
        {
            var list = new List<ShinyPart>();
            byte[] raw;
            using (var gz = new GZipStream(new MemoryStream(packed), CompressionMode.Decompress))
            using (var ms = new MemoryStream()) { gz.CopyTo(ms); raw = ms.ToArray(); }
            if (raw.Length < 16 || raw[0] != 'I' || raw[1] != 'M' || raw[2] != 'A' || raw[3] != '2') return list;
            bool linear = QualitySettings.activeColorSpace == ColorSpace.Linear;
            int chunks = System.BitConverter.ToInt32(raw, 4), size = System.BitConverter.ToInt32(raw, 8), total = System.BitConverter.ToInt32(raw, 12);
            float us = 1f / 16f / (size & 0xFFFF), vs = 1f / 16f / ((size >> 16) & 0xFFFF);
            int o = 16 + chunks * 52;
            var P = new int[4]; var U = new int[4]; var K = new int[4];
            for (int k = 0; k < 4; k++) { P[k] = o; o += total * 6; }
            for (int k = 0; k < 4; k++) { U[k] = o; o += total * 4; }
            for (int k = 0; k < 4; k++) { K[k] = o; o += total * 3; }
            int gn = System.BitConverter.ToInt32(raw, o + 4), gnorm = o + 8, gmat = gnorm + gn * 16, gtint = gmat + gn;
            if (gn != total || gtint + gn * 3 != raw.Length) return list;
            var light = new float[256];
            for (int k = 0; k < 256; k++) light[k] = linear ? Mathf.Pow(k / 127.5f, 2.2f) : k / 127.5f;
            int q0 = 0;
            var X = new int[4]; var Y = new int[4]; var Z = new int[4]; var A = new int[4]; var B = new int[4]; var L = new int[4]; var C = new int[4]; var D = new int[4];
            for (int c = 0; c < chunks; c++)
            {
                int h = 16 + c * 52, nq = System.BitConverter.ToInt32(raw, h + 4), start = q0;
                q0 += nq;
                float ox = System.BitConverter.ToSingle(raw, h + 8), oy = System.BitConverter.ToSingle(raw, h + 12), oz = System.BitConverter.ToSingle(raw, h + 16), sc = System.BitConverter.ToSingle(raw, h + 20);
                var part = new ShinyPart { verts = new Vector3[nq * 4], norms = new Vector3[nq * 4], uvs = new Vector2[nq * 4], cols = new Color[nq * 4], paint = new List<Vector4>(nq * 4) };
                X[0] = Y[0] = Z[0] = A[0] = B[0] = L[0] = C[0] = D[0] = 0;
                for (int q = 0; q < nq; q++)
                {
                    int i = start + q, a = q * 4;
                    Walk3(raw, P, total * 3, i, X, 65535); Walk3(raw, P, total * 3, total + i, Y, 65535); Walk3(raw, P, total * 3, total * 2 + i, Z, 65535);
                    Walk3(raw, U, total * 2, i, A, 65535); Walk3(raw, U, total * 2, total + i, B, 65535);
                    Shade3(raw, K, i, L, false); Shade3(raw, K, total + i, C, true); Shade3(raw, K, total * 2 + i, D, true);
                    var tint = new Vector4(raw[gtint + i] / 127.5f, raw[gtint + gn + i] / 127.5f, raw[gtint + 2 * gn + i] / 127.5f, raw[gmat + i]);
                    for (int k = 0; k < 4; k++)
                    {
                        part.verts[a + k] = At(ox, oy, oz, sc, X[k], Y[k], Z[k]);
                        part.uvs[a + k] = new Vector2(A[k] * us, 1f - B[k] * vs);
                        part.cols[a + k] = Light(light, L[k], C[k], D[k]);
                        part.norms[a + k] = Octa(System.BitConverter.ToInt16(raw, gnorm + (k * 2 * gn + i) * 2) / 32767f, System.BitConverter.ToInt16(raw, gnorm + ((k * 2 + 1) * gn + i) * 2) / 32767f);
                        part.paint.Add(tint);
                    }
                }
                list.Add(part);
            }
            return list;
        }

        // четыре угла одного числа грани: первый — от прошлой грани, стороны — от него, у второго угла поправка
        static void Walk3(byte[] raw, int[] layer, int count, int i, int[] v, int mask)
        {
            v[0] = (v[0] + Two(raw, layer[0], count, i)) & mask;
            int d1 = Two(raw, layer[1], count, i), d3 = Two(raw, layer[2], count, i);
            v[1] = v[0] + d1; v[3] = v[0] + d3; v[2] = v[0] + d1 + d3 + Two(raw, layer[3], count, i);
        }

        static void Shade3(byte[] raw, int[] layer, int i, int[] v, bool signed)
        {
            v[0] = v[0] + raw[layer[0] + i];
            if (signed) v[0] = (sbyte)v[0]; else v[0] &= 255;
            v[1] = v[0] + raw[layer[1] + i]; v[3] = v[0] + raw[layer[2] + i]; v[2] = v[1] + v[3] - v[0] + raw[layer[3] + i];
        }

        /// <summary>Строит сетку уровня и коллайдеры. Свет уже запечён в цвет вершин.</summary>
        public static bool Build(Transform parent, Material mat)
        {
            var meshAsset = Site.Load("arena_mesh");
            if (meshAsset == null)
            {
                Debug.LogError("IMAGO: не найден Assets/IMAGO/Resources/Arena/arena_mesh.bytes.");
                return false;
            }
            var geo = new GameObject("Arena Geometry").transform;
            geo.SetParent(parent, false);
            // В линейном проекте множитель света нужен в линейном виде, иначе картинка выйдет бледной.
            bool linear = QualitySettings.activeColorSpace == ColorSpace.Linear;
            QuadCount = 0; ChunkCount = 0;

            // Файл IMA2, сжат gzip (пишет arena/kit.py). Крупные формы — куски по 48 м, видны всегда. Мелочь (карнизы, болты,
            // решётки) и её упрощённая дальняя замена — куски по 16 м, их включает и выключает ArenaLod по расстоянию до камеры.
            byte[] raw;
            using (var gz = new GZipStream(new MemoryStream(meshAsset.bytes), CompressionMode.Decompress))
            using (var ms = new MemoryStream()) { gz.CopyTo(ms); raw = ms.ToArray(); }
            if (raw.Length < 16 || raw[0] != 'I' || raw[1] != 'M' || raw[2] != 'A' || raw[3] != '2')
            {
                Debug.LogError("IMAGO: arena_mesh.bytes не того вида (нужен IMA2). Возьми свежий архив целиком.");
                return false;
            }
            int chunks = System.BitConverter.ToInt32(raw, 4);
            int size = System.BitConverter.ToInt32(raw, 8);
            float atlasW = size & 0xFFFF, atlasH = (size >> 16) & 0xFFFF;      // размер атласа в сетке 256 на плитку
            if (atlasH < 1f) atlasH = atlasW;
            int total = System.BitConverter.ToInt32(raw, 12);
            const int Head = 52;
            int o = 16 + chunks * Head;                    // дальше — слои чисел на всю карту сразу
            var P = new int[4]; var U = new int[4]; var K = new int[4];      // порядок слоёв: угол 0, стороны 1 и 3, поправка угла 2
            for (int k = 0; k < 4; k++) { P[k] = o; o += total * 6; }
            for (int k = 0; k < 4; k++) { U[k] = o; o += total * 4; }
            for (int k = 0; k < 4; k++) { K[k] = o; o += total * 3; }
            // хвост: у блестящих граней (краска машин, хром, корпус челнока) — нормали четырёх углов, материал и своя краска без света
            int gn = 0, gnorm = 0, gmat = 0, gtint = 0, gi = 0;
            if (o + 8 <= raw.Length && raw[o] == 'G' && raw[o + 1] == 'L' && raw[o + 2] == 'S' && raw[o + 3] == 'S')
            {
                gn = System.BitConverter.ToInt32(raw, o + 4);
                gnorm = o + 8; gmat = gnorm + gn * 16; gtint = gmat + gn; o = gtint + gn * 3;
            }
            if (o != raw.Length) { Debug.LogError("IMAGO: arena_mesh.bytes повреждён, длина не сходится."); return false; }

            var light = new float[256];                    // свет из файла: 0…2, в линейном проекте — в степень 2.2
            for (int k = 0; k < 256; k++) light[k] = linear ? Mathf.Pow(k / 127.5f, 2.2f) : k / 127.5f;
            var lod = Lod = geo.gameObject.AddComponent<ArenaLod>();
            var lit = new Dictionary<int, List<int>>();       // в каких кусках есть лампы: грань, номер лампы, грань, номер лампы…
            for (int i = 0; i < CityProbes.Lights.Length; i++)
            {
                CityProbes.Fixture f = CityProbes.Lights[i];
                for (int k = 0; k < f.chunk.Length; k++)
                {
                    List<int> l;
                    if (!lit.TryGetValue(f.chunk[k], out l)) lit[f.chunk[k]] = l = new List<int>();
                    l.Add(f.quad[k]); l.Add(i + 1);
                }
            }
            var half = new ushort[256];
            for (int k = 0; k < 256; k++) half[k] = Mathf.FloatToHalf(light[k]);
            // рисунок в файле — 16 долей точки атласа; в шейдере: место = число из вершины × шаг, верх атласа — единица
            float us = 1f / 16f / atlasW, vs = 1f / 16f / atlasH;
            foreach (Material m in new[] { mat, Mats.WorldCut }) { m.SetTextureScale("_MainTex", new Vector2(65535f * us, -65535f * vs)); m.SetTextureOffset("_MainTex", new Vector2(0f, 1f)); }
            const MeshUpdateFlags quiet = MeshUpdateFlags.DontRecalculateBounds | MeshUpdateFlags.DontValidateIndices | MeshUpdateFlags.DontNotifyMeshUsers;
            var wet = new List<int>();
            int q0 = 0;
            for (int c = 0; c < chunks; c++)
            {
                int h = 16 + c * Head;
                int flags = System.BitConverter.ToInt32(raw, h), nq = System.BitConverter.ToInt32(raw, h + 4), start = q0;
                q0 += nq;
                float ox = System.BitConverter.ToSingle(raw, h + 8), oy = System.BitConverter.ToSingle(raw, h + 12), oz = System.BitConverter.ToSingle(raw, h + 16), sc = System.BitConverter.ToSingle(raw, h + 20);
                int cell = System.BitConverter.ToInt16(raw, h + 24) * 4096 + System.BitConverter.ToInt16(raw, h + 26);
                int nv = nq * 4;
                bool shiny = (flags & Gloss) != 0;         // краска и хром: свои гладкие нормали, обычные числа
                Vector3[] verts = shiny ? new Vector3[nv] : null, norms = shiny ? new Vector3[nv] : null;
                Vector2[] uvs = shiny ? new Vector2[nv] : null;
                Color[] cols = shiny ? new Color[nv] : null;
                List<Vector4> paint = shiny ? new List<Vector4>(nv) : null;
                Corner[] corner = shiny ? null : new Corner[nv];
                int lx = 65535, ly = 65535, lz = 65535, hx = 0, hy = 0, hz = 0;
                wet.Clear();                               // где в куске асфальт: по нему вторым разом рисуются лужи
                int px = 0, py = 0, pz = 0, tu = 0, tv = 0, cy = 0, co = 0, cg = 0;
                for (int q = 0; q < nq; q++)
                {
                    int i = start + q, a = q * 4;
                    px = (px + Two(raw, P[0], total * 3, i)) & 65535; py = (py + Two(raw, P[0], total * 3, total + i)) & 65535; pz = (pz + Two(raw, P[0], total * 3, total * 2 + i)) & 65535;
                    int x1 = Two(raw, P[1], total * 3, i), y1 = Two(raw, P[1], total * 3, total + i), z1 = Two(raw, P[1], total * 3, total * 2 + i);
                    int x3 = Two(raw, P[2], total * 3, i), y3 = Two(raw, P[2], total * 3, total + i), z3 = Two(raw, P[2], total * 3, total * 2 + i);
                    int x2 = x1 + x3 + Two(raw, P[3], total * 3, i), y2 = y1 + y3 + Two(raw, P[3], total * 3, total + i), z2 = z1 + z3 + Two(raw, P[3], total * 3, total * 2 + i);
                    x1 = (px + x1) & 65535; y1 = (py + y1) & 65535; z1 = (pz + z1) & 65535;
                    x2 = (px + x2) & 65535; y2 = (py + y2) & 65535; z2 = (pz + z2) & 65535;
                    x3 = (px + x3) & 65535; y3 = (py + y3) & 65535; z3 = (pz + z3) & 65535;

                    tu = (tu + Two(raw, U[0], total * 2, i)) & 65535; tv = (tv + Two(raw, U[0], total * 2, total + i)) & 65535;
                    int u1 = Two(raw, U[1], total * 2, i), v1 = Two(raw, U[1], total * 2, total + i), u3 = Two(raw, U[2], total * 2, i), v3 = Two(raw, U[2], total * 2, total + i);
                    int u2 = tu + u1 + u3 + Two(raw, U[3], total * 2, i), v2 = tv + v1 + v3 + Two(raw, U[3], total * 2, total + i);
                    u1 += tu; v1 += tv; u3 += tu; v3 += tv;

                    // цвет света: яркость и два цветовых отклонения
                    cy = (cy + raw[K[0] + i]) & 255; co = (sbyte)(co + raw[K[0] + total + i]); cg = (sbyte)(cg + raw[K[0] + total * 2 + i]);
                    int l1 = cy + raw[K[1] + i], o1 = co + raw[K[1] + total + i], g1 = cg + raw[K[1] + total * 2 + i], l3 = cy + raw[K[2] + i], o3 = co + raw[K[2] + total + i], g3 = cg + raw[K[2] + total * 2 + i];
                    int l2 = l1 + l3 - cy + raw[K[3] + i], o2 = o1 + o3 - co + raw[K[3] + total + i], g2 = g1 + g3 - cg + raw[K[3] + total * 2 + i];

                    if (shiny)
                    {
                        verts[a] = At(ox, oy, oz, sc, px, py, pz); verts[a + 1] = At(ox, oy, oz, sc, x1, y1, z1); verts[a + 2] = At(ox, oy, oz, sc, x2, y2, z2); verts[a + 3] = At(ox, oy, oz, sc, x3, y3, z3);
                        uvs[a] = new Vector2(tu * us, 1f - tv * vs); uvs[a + 1] = new Vector2(u1 * us, 1f - v1 * vs); uvs[a + 2] = new Vector2(u2 * us, 1f - v2 * vs); uvs[a + 3] = new Vector2(u3 * us, 1f - v3 * vs);
                        cols[a] = Light(light, cy, co, cg); cols[a + 1] = Light(light, l1, o1, g1); cols[a + 2] = Light(light, l2, o2, g2); cols[a + 3] = Light(light, l3, o3, g3);
                        var tint = new Vector4(raw[gtint + gi] / 127.5f, raw[gtint + gn + gi] / 127.5f, raw[gtint + 2 * gn + gi] / 127.5f, raw[gmat + gi]);
                        for (int k = 0; k < 4; k++) { norms[a + k] = Octa(System.BitConverter.ToInt16(raw, gnorm + (k * 2 * gn + gi) * 2) / 32767f, System.BitConverter.ToInt16(raw, gnorm + ((k * 2 + 1) * gn + gi) * 2) / 32767f); paint.Add(tint); }
                        gi++;
                        continue;
                    }
                    Vector3 e1 = new Vector3(x1 - px, y1 - py, z1 - pz), e3 = new Vector3(x3 - px, y3 - py, z3 - pz), n = Vector3.Cross(e1, e3);      // шаг у всех осей один — направление верное и в числах файла
                    if (n.sqrMagnitude * sc * sc * sc * sc < 1e-12f) n = Vector3.Cross(e1, new Vector3(x2 - px, y2 - py, z2 - pz));
                    float nl = n.magnitude;
                    n = nl > 1e-9f ? n / nl : Vector3.zero;
                    if (n.y > 0.94f && 1f - tv * vs > 0.9f && tu * us < 0.375f) wet.Add(a);
                    corner[a] = Make(px, py, pz, tu, tv, half, cy, co, cg, n); corner[a + 1] = Make(x1, y1, z1, u1, v1, half, l1, o1, g1, n);
                    corner[a + 2] = Make(x2, y2, z2, u2, v2, half, l2, o2, g2, n); corner[a + 3] = Make(x3, y3, z3, u3, v3, half, l3, o3, g3, n);
                    lx = Mathf.Min(lx, Mathf.Min(Mathf.Min(px, x1), Mathf.Min(x2, x3))); ly = Mathf.Min(ly, Mathf.Min(Mathf.Min(py, y1), Mathf.Min(y2, y3))); lz = Mathf.Min(lz, Mathf.Min(Mathf.Min(pz, z1), Mathf.Min(z2, z3)));
                    hx = Mathf.Max(hx, Mathf.Max(Mathf.Max(px, x1), Mathf.Max(x2, x3))); hy = Mathf.Max(hy, Mathf.Max(Mathf.Max(py, y1), Mathf.Max(y2, y3))); hz = Mathf.Max(hz, Mathf.Max(Mathf.Max(pz, z1), Mathf.Max(z2, z3)));
                }
                bool puddles = wet.Count > 0 && (flags & 16) == 0;
                int ni = (nq + (puddles ? wet.Count : 0)) * 6;
                var mesh = new Mesh { name = "IMAGO_Arena_" + c };
                var go = new GameObject("Chunk_" + c);
                go.transform.SetParent(geo, false);
                Bounds bounds;
                if (shiny)
                {
                    mesh.indexFormat = nv > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16;
                    mesh.vertices = verts; mesh.normals = norms; mesh.uv = uvs; mesh.colors = cols; mesh.SetUVs(1, paint);
                    var tris = new int[nq * 6];
                    for (int q = 0; q < nq; q++) Two3(tris, q * 6, q * 4);
                    mesh.triangles = tris;
                    mesh.RecalculateBounds();
                    bounds = mesh.bounds;
                }
                else
                {
                    List<int> lamps;
                    if (lit.TryGetValue(c, out lamps)) for (int k = 0; k < lamps.Count; k += 2) for (int j = 0; j < 4; j++) corner[lamps[k] * 4 + j].lamp = (ushort)lamps[k + 1];
                    float full = sc * 65535f;
                    go.transform.localPosition = new Vector3(ox, oy, oz);
                    go.transform.localScale = new Vector3(full, full, full);
                    var lo = new Vector3(lx, ly, lz) / 65535f; var hi = new Vector3(hx, hy, hz) / 65535f;
                    var box = new Bounds((lo + hi) * 0.5f, hi - lo);
                    mesh.SetVertexBufferParams(nv, CornerLayout);
                    mesh.SetVertexBufferData(corner, 0, 0, nv, 0, quiet);
                    if (nv > 65535)
                    {
                        var ix = new int[ni];
                        for (int q = 0; q < nq; q++) Two3(ix, q * 6, q * 4);
                        if (puddles) for (int q = 0; q < wet.Count; q++) Two3(ix, (nq + q) * 6, wet[q]);
                        mesh.SetIndexBufferParams(ni, IndexFormat.UInt32); mesh.SetIndexBufferData(ix, 0, 0, ni, quiet);
                    }
                    else
                    {
                        var ix = new ushort[ni];
                        for (int q = 0; q < nq; q++) Two3(ix, q * 6, q * 4);
                        if (puddles) for (int q = 0; q < wet.Count; q++) Two3(ix, (nq + q) * 6, wet[q]);
                        mesh.SetIndexBufferParams(ni, IndexFormat.UInt16); mesh.SetIndexBufferData(ix, 0, 0, ni, quiet);
                    }
                    mesh.subMeshCount = puddles ? 2 : 1;
                    mesh.SetSubMesh(0, new SubMeshDescriptor(0, nq * 6) { firstVertex = 0, vertexCount = nv, bounds = box }, quiet);
                    if (puddles) mesh.SetSubMesh(1, new SubMeshDescriptor(nq * 6, wet.Count * 6) { firstVertex = 0, vertexCount = nv, bounds = box }, quiet);
                    mesh.bounds = box;
                    bounds = new Bounds(new Vector3(ox, oy, oz) + box.center * full, box.size * full);
                }
                mesh.UploadMeshData(true);                 // копия в обычной памяти не нужна

                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                var mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = shiny ? Mats.Gloss : (flags & 16) != 0 ? Mats.WorldCut : mat;      // 16 — решётки со сквозными дырами
                if (puddles) mr.sharedMaterials = new[] { mat, Mats.Puddle };
                mr.shadowCastingMode = ShadowCastingMode.Off;
                mr.receiveShadows = true;                  // тени врагов; сами дома теней не бросают — их свет запечён
                mr.lightProbeUsage = LightProbeUsage.Off;
                mr.reflectionProbeUsage = ReflectionProbeUsage.Off;
                if ((flags & 2) == 0) lod.Add(cell, (flags & 12) != 0, mr, bounds, (flags & 4) != 0);      // 2 — башни за краем карты, видны всегда
                QuadCount += nq; ChunkCount++;
            }

            // коллайдеры Unity — для будущих пуль и врагов; герой сталкивается с теми же коробками сам (HeroMotor)
            var col = new GameObject("Arena Colliders").transform;
            col.SetParent(parent, false);
            ColliderCount = 0;
            for (int i = 0; i < Boxes.Length; i++)
            {
                ArenaBox b = Boxes[i];
                if ((b.flags & NoPlayer) != 0) continue;
                var go = new GameObject("Box");
                go.transform.SetParent(col, false);
                go.transform.SetPositionAndRotation(b.c, Quaternion.LookRotation(b.az, b.ay));
                if ((b.flags & NoLight) != 0) go.layer = 2;              // Ignore Raycast: невидимая стена границы
                var bc = go.AddComponent<BoxCollider>();
                bc.size = b.half * 2f;
                ColliderCount++;
            }
            return true;
        }
    }
}
