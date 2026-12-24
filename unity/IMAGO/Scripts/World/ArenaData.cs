using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.IO.Compression;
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
        public static Vector3 PlayerPos = new Vector3(0f, 5.2f, -108f);
        public static float PlayerYaw;
        public static int QuadCount, ChunkCount, ColliderCount;
        public static ArenaLod Lod;

        static float F(string s) { return float.Parse(s, CultureInfo.InvariantCulture); }

        // рисунок карты и маска свечения: вывески и флаги — на языке игры
        static void Pictures()
        {
            var a = Resources.Load<TextAsset>("Arena/arena_atlas" + Lang.Tail);
            if (a == null) a = Resources.Load<TextAsset>("Arena/arena_atlas");
            if (a == null) Debug.LogError("IMAGO: не найден рисунок карты Assets/IMAGO/Resources/Arena/arena_atlas.bytes.");
            else Atlas = Picture(a.bytes, "IMAGO_ArenaAtlas", false);
            var e = Resources.Load<TextAsset>("Arena/arena_emis" + Lang.Tail);
            if (e == null) e = Resources.Load<TextAsset>("Arena/arena_emis");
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
            Lifts.Clear(); Pads.Clear(); Fires.Clear(); Smoke.Clear(); Spawns.Clear(); Agnecs.Clear(); Teleports.Clear(); Shields.Clear();
            var boxAsset = Resources.Load<TextAsset>("Arena/arena_boxes");
            var metaAsset = Resources.Load<TextAsset>("Arena/arena_meta");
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

        /// <summary>Строит сетку уровня и коллайдеры. Свет уже запечён в цвет вершин.</summary>
        public static bool Build(Transform parent, Material mat)
        {
            var meshAsset = Resources.Load<TextAsset>("Arena/arena_mesh");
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
            int q0 = 0;
            for (int c = 0; c < chunks; c++)
            {
                int h = 16 + c * Head;
                int flags = System.BitConverter.ToInt32(raw, h), nq = System.BitConverter.ToInt32(raw, h + 4), start = q0;
                q0 += nq;
                float ox = System.BitConverter.ToSingle(raw, h + 8), oy = System.BitConverter.ToSingle(raw, h + 12), oz = System.BitConverter.ToSingle(raw, h + 16), sc = System.BitConverter.ToSingle(raw, h + 20);
                int cell = System.BitConverter.ToInt16(raw, h + 24) * 4096 + System.BitConverter.ToInt16(raw, h + 26);
                int nv = nq * 4;
                var verts = new Vector3[nv];
                var uvs = new Vector2[nv];
                var cols = new Color[nv];
                var norms = new Vector3[nv];
                var tris = new int[nq * 6];
                bool shiny = (flags & Gloss) != 0;
                List<Vector4> paint = shiny ? new List<Vector4>(nv) : null;
                bool road = false;                         // есть ли в куске асфальт: ему нужен второй материал — лужи
                int px = 0, py = 0, pz = 0, tu = 0, tv = 0, cy = 0, co = 0, cg = 0;
                for (int q = 0; q < nq; q++)
                {
                    int i = start + q, a = q * 4, t = q * 6;
                    px = (px + Two(raw, P[0], total * 3, i)) & 65535; py = (py + Two(raw, P[0], total * 3, total + i)) & 65535; pz = (pz + Two(raw, P[0], total * 3, total * 2 + i)) & 65535;
                    int x1 = Two(raw, P[1], total * 3, i), y1 = Two(raw, P[1], total * 3, total + i), z1 = Two(raw, P[1], total * 3, total * 2 + i);
                    int x3 = Two(raw, P[2], total * 3, i), y3 = Two(raw, P[2], total * 3, total + i), z3 = Two(raw, P[2], total * 3, total * 2 + i);
                    int x2 = Two(raw, P[3], total * 3, i), y2 = Two(raw, P[3], total * 3, total + i), z2 = Two(raw, P[3], total * 3, total * 2 + i);
                    verts[a] = At(ox, oy, oz, sc, px, py, pz);
                    verts[a + 1] = At(ox, oy, oz, sc, px + x1, py + y1, pz + z1);
                    verts[a + 2] = At(ox, oy, oz, sc, px + x1 + x3 + x2, py + y1 + y3 + y2, pz + z1 + z3 + z2);
                    verts[a + 3] = At(ox, oy, oz, sc, px + x3, py + y3, pz + z3);

                    tu = (tu + Two(raw, U[0], total * 2, i)) & 65535; tv = (tv + Two(raw, U[0], total * 2, total + i)) & 65535;
                    int u1 = Two(raw, U[1], total * 2, i), v1 = Two(raw, U[1], total * 2, total + i), u3 = Two(raw, U[2], total * 2, i), v3 = Two(raw, U[2], total * 2, total + i), u2 = Two(raw, U[3], total * 2, i), v2 = Two(raw, U[3], total * 2, total + i);
                    float us = 1f / 16f / atlasW, vs = 1f / 16f / atlasH;
                    uvs[a] = new Vector2(tu * us, 1f - tv * vs); uvs[a + 1] = new Vector2((tu + u1) * us, 1f - (tv + v1) * vs);
                    uvs[a + 2] = new Vector2((tu + u1 + u3 + u2) * us, 1f - (tv + v1 + v3 + v2) * vs); uvs[a + 3] = new Vector2((tu + u3) * us, 1f - (tv + v3) * vs);

                    // цвет света: яркость и два цветовых отклонения
                    cy = (cy + raw[K[0] + i]) & 255; co = (sbyte)(co + raw[K[0] + total + i]); cg = (sbyte)(cg + raw[K[0] + total * 2 + i]);
                    int l1 = raw[K[1] + i], o1 = raw[K[1] + total + i], g1 = raw[K[1] + total * 2 + i], l3 = raw[K[2] + i], o3 = raw[K[2] + total + i], g3 = raw[K[2] + total * 2 + i];
                    int l2 = raw[K[3] + i], o2 = raw[K[3] + total + i], g2 = raw[K[3] + total * 2 + i];
                    cols[a] = Light(light, cy, co, cg); cols[a + 1] = Light(light, cy + l1, co + o1, cg + g1);
                    cols[a + 2] = Light(light, cy + l1 + l3 + l2, co + o1 + o3 + o2, cg + g1 + g3 + g2); cols[a + 3] = Light(light, cy + l3, co + o3, cg + g3);

                    Vector3 n = Vector3.Cross(verts[a + 1] - verts[a], verts[a + 3] - verts[a]);
                    if (n.sqrMagnitude < 1e-12f) n = Vector3.Cross(verts[a + 1] - verts[a], verts[a + 2] - verts[a]);
                    n = n.normalized;
                    if (n.y > 0.94f && uvs[a].y > 0.9f && uvs[a].x < 0.375f) road = true;
                    norms[a] = n; norms[a + 1] = n; norms[a + 2] = n; norms[a + 3] = n;
                    if (shiny)
                    {
                        var tint = new Vector4(raw[gtint + gi] / 127.5f, raw[gtint + gn + gi] / 127.5f, raw[gtint + 2 * gn + gi] / 127.5f, raw[gmat + gi]);
                        for (int k = 0; k < 4; k++) { norms[a + k] = Octa(System.BitConverter.ToInt16(raw, gnorm + (k * 2 * gn + gi) * 2) / 32767f, System.BitConverter.ToInt16(raw, gnorm + ((k * 2 + 1) * gn + gi) * 2) / 32767f); paint.Add(tint); }
                        gi++;
                    }
                    tris[t] = a; tris[t + 1] = a + 1; tris[t + 2] = a + 2;
                    tris[t + 3] = a; tris[t + 4] = a + 2; tris[t + 5] = a + 3;
                }
                var mesh = new Mesh { name = "IMAGO_Arena_" + c };
                mesh.indexFormat = nv > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16;
                mesh.vertices = verts;
                mesh.normals = norms;
                mesh.uv = uvs;
                mesh.colors = cols;
                if (shiny) mesh.SetUVs(1, paint);
                List<int> lamps;
                if (!shiny && lit.TryGetValue(c, out lamps))
                {
                    var lamp = new Vector2[nv];
                    for (int k = 0; k < lamps.Count; k += 2) for (int j = 0; j < 4; j++) lamp[lamps[k] * 4 + j] = new Vector2(lamps[k + 1], 0f);
                    mesh.uv2 = lamp;
                }
                mesh.triangles = tris;
                mesh.RecalculateBounds();
                Bounds bounds = mesh.bounds;
                mesh.UploadMeshData(true);                 // копия в обычной памяти не нужна

                var go = new GameObject("Chunk_" + c);
                go.transform.SetParent(geo, false);
                go.isStatic = true;
                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                var mr = go.AddComponent<MeshRenderer>();
                mr.sharedMaterial = shiny ? Mats.Gloss : (flags & 16) != 0 ? Mats.WorldCut : mat;      // 16 — решётки со сквозными дырами
                if (road && (flags & 16) == 0) mr.sharedMaterials = new[] { mat, Mats.Puddle };
                mr.shadowCastingMode = ShadowCastingMode.Off;
                mr.receiveShadows = true;                  // тени врагов; сами дома теней не бросают — их свет запечён
                mr.lightProbeUsage = LightProbeUsage.Off;
                mr.reflectionProbeUsage = ReflectionProbeUsage.Off;
                if ((flags & 12) != 0) lod.Add(cell, mr, bounds, (flags & 4) != 0);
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
