using System.Collections.Generic;
using System.IO;
using System.IO.Compression;
using System.Text;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Модели оружия и дисков из Resources/Arsenal/guns.bytes (делает guns/build.py, для Unity — unity_export/export_arsenal.py).
    /// Модель — одна сетка; подвижные части (затвор, цевьё, лепестки, кольца, диск) двигает шейдер по матрицам, которые считает Rows.
    /// </summary>
    public class GunModel
    {
        public const int Parts = 14;
        /// <summary>Приводы частей: отдача, раскрутка, заряд, цевьё, готовность, время, диск на месте, метка готова, вращение диска.</summary>
        public class Drive { public float kick, spin, charge, pump, ready = 1f, time, disc = 1f, mark = 1f, saw; public float this[int i] { get { switch (i) { case 0: return kick; case 1: return spin; case 2: return charge; case 3: return pump; case 4: return ready; case 5: return time; case 6: return disc; case 7: return mark; default: return saw; } } } }

        class Part { public Vector3 t, o, ax; public float grow; public int show; public float[] r = new float[9], m = new float[9]; }

        public string name;
        public Mesh mesh;
        /// <summary>Дуло (в осях Unity), второе дуло и сила отдачи: назад (м), вверх (градусы).</summary>
        public Vector3 muzzle, muzzle2;
        public Vector2 kick;
        /// <summary>Середина модели (в осях Unity): за неё модель вешают на стойку.</summary>
        public Vector3 Middle;
        /// <summary>Откуда вылетает гильза (в осях Unity); hasEject — указано ли у модели.</summary>
        public Vector3 eject;
        public bool hasEject;
        /// <summary>Вид металла без рисунка (0 сталь, 1 бронза, 2 тёмный) и сколько сторон у своего рисунка.</summary>
        public int finish, sides;
        readonly Vector4[] rect = new Vector4[4];
        Vector3 muzzleRaw;
        readonly Part[] parts = new Part[Parts];

        static Dictionary<string, GunModel> all;
        static Texture2D det, dec;

        /// <summary>По слотам: пистолет, дробовик, миниганы, дисковая, плазменная — по три вида; винтовка — один.</summary>
        public static readonly string[,] Names = { { "sokol", "igla", "razryad" }, { "zalp", "metka", "serdechnik" }, { "shkval", "zhernova", "roy" }, { "pila", "rikoshet", "melnica" }, { "solnce", "kopyo", "sverhnovaya" }, { "prigovor", "", "" } };

        public static GunModel Get(string id)
        {
            if (all == null) Load();
            GunModel g;
            return all.TryGetValue(id, out g) ? g : null;
        }

        static void Load()
        {
            all = new Dictionary<string, GunModel>();
            var ta = Resources.Load<TextAsset>("Arsenal/guns");
            if (ta == null) { Debug.LogError("IMAGO: нет моделей оружия — Resources/Arsenal/guns.bytes"); return; }
            byte[] d;
            using (var gz = new GZipStream(new MemoryStream(ta.bytes), CompressionMode.Decompress))
            using (var ms = new MemoryStream()) { gz.CopyTo(ms); d = ms.ToArray(); }
            if (d.Length < 8 || d[0] != 'I' || d[1] != 'G' || d[2] != 'U' || d[3] != '2') { Debug.LogError("IMAGO: guns.bytes повреждён"); return; }
            int o = 8, n = System.BitConverter.ToInt32(d, 4);
            for (int i = 0; i < n; i++)
            {
                var g = new GunModel();
                int l = d[o++];
                g.name = Encoding.ASCII.GetString(d, o, l); o += l;
                int nv = System.BitConverter.ToInt32(d, o), ni = System.BitConverter.ToInt32(d, o + 4); o += 8;
                g.muzzleRaw = V3(d, ref o); g.muzzle = Mirror(g.muzzleRaw); g.muzzle2 = Mirror(V3(d, ref o));
                g.kick = new Vector2(F(d, ref o), F(d, ref o));
                g.eject = Mirror(V3(d, ref o)); g.hasEject = g.eject.y < 5f;
                g.finish = d[o++]; g.sides = d[o++];
                for (int k = 0; k < 4; k++) { float a = F(d, ref o), b = F(d, ref o), c = F(d, ref o); g.rect[k] = new Vector4(a, b, c, F(d, ref o)); }
                for (int k = 0; k < Parts; k++)
                {
                    if (d[o++] == 0) continue;
                    var p = new Part { t = V3(d, ref o), o = V3(d, ref o), ax = V3(d, ref o).normalized };
                    p.grow = F(d, ref o); p.show = (sbyte)d[o++];
                    for (int q = 0; q < 9; q++) p.r[q] = F(d, ref o);
                    for (int q = 0; q < 9; q++) p.m[q] = F(d, ref o);
                    g.parts[k] = p;
                }
                g.mesh = Build(d, ref o, nv, ni, g.name, out g.Middle);
                all[g.name] = g;
            }
        }

        static float F(byte[] d, ref int o) { float v = System.BitConverter.ToSingle(d, o); o += 4; return v; }
        static Vector3 V3(byte[] d, ref int o) { float x = F(d, ref o), y = F(d, ref o); return new Vector3(x, y, F(d, ref o)); }
        static Vector3 Mirror(Vector3 v) { return new Vector3(-v.x, v.y, v.z); }

        static Mesh Build(byte[] d, ref int o, int nv, int ni, string name, out Vector3 middle)
        {
            Vector3 lo = Vector3.one * 1e6f, hi = -lo;
            var v = new Vector3[nv]; var n = new Vector3[nv]; var c = new Color32[nv]; var uv = new Vector2[nv]; var ext = new List<Vector4>(nv); var t = new int[ni];
            int p = o, q = p + nv * 6, a = q + nv * 3, e = a + nv * 4, u = e + nv * 4, ix = u + nv * 4;
            for (int i = 0; i < nv; i++)
            {
                v[i] = new Vector3(System.BitConverter.ToInt16(d, p + i * 6) / 20000f, System.BitConverter.ToInt16(d, p + i * 6 + 2) / 20000f, System.BitConverter.ToInt16(d, p + i * 6 + 4) / 20000f);
                lo = Vector3.Min(lo, v[i]); hi = Vector3.Max(hi, v[i]);
                n[i] = new Vector3((sbyte)d[q + i * 3] / 127f, (sbyte)d[q + i * 3 + 1] / 127f, (sbyte)d[q + i * 3 + 2] / 127f);
                c[i] = new Color32(d[a + i * 4], d[a + i * 4 + 1], d[a + i * 4 + 2], d[a + i * 4 + 3]);
                ext.Add(new Vector4(d[e + i * 4] / 255f, d[e + i * 4 + 1] / 255f, d[e + i * 4 + 2], d[e + i * 4 + 3]));
                uv[i] = new Vector2(System.BitConverter.ToInt16(d, u + i * 4) / 4096f, System.BitConverter.ToInt16(d, u + i * 4 + 2) / 4096f);
                uv[i].y = 1f - uv[i].y;                                       // у Unity картинка снизу вверх
            }
            for (int i = 0; i < ni; i++) t[i] = System.BitConverter.ToInt32(d, ix + i * 4);
            o = ix + ni * 4; middle = Mirror((lo + hi) * 0.5f);
            var m = new Mesh { name = "IMAGO_" + name };
            if (nv > 65535) m.indexFormat = IndexFormat.UInt32;
            m.vertices = v; m.normals = n; m.colors32 = c; m.uv = uv; m.SetUVs(1, ext); m.triangles = t;
            m.bounds = new Bounds(Vector3.zero, Vector3.one * 6f);            // части двигает шейдер — не отсекать
            return m;
        }

        /// <summary>Матрицы частей (по три строки) для шейдера.</summary>
        public void Rows(Drive D, Vector4[] rows)
        {
            for (int i = 0; i < Parts; i++)
            {
                int k = i * 3;
                Part p = parts[i];
                if (p == null) { rows[k] = new Vector4(1f, 0f, 0f, 0f); rows[k + 1] = new Vector4(0f, 1f, 0f, 0f); rows[k + 2] = new Vector4(0f, 0f, 1f, 0f); continue; }
                float a = 0f, m = 0f;
                for (int q = 0; q < 9; q++) { if (p.r[q] != 0f) a += p.r[q] * D[q]; if (p.m[q] != 0f) m += p.m[q] * D[q]; }
                float s = (p.show >= 0 ? D[p.show] : 1f) * (1f + p.grow * D.charge), an = Mathf.Repeat(a, 360f) * Mathf.Deg2Rad, C = Mathf.Cos(an), S = Mathf.Sin(an), v = 1f - C, x = p.ax.x, y = p.ax.y, z = p.ax.z;
                Row(rows, k, new Vector3(C + x * x * v, x * y * v - z * S, x * z * v + y * S), p.o.x + p.t.x * m, p.o, s);
                Row(rows, k + 1, new Vector3(y * x * v + z * S, C + y * y * v, y * z * v - x * S), p.o.y + p.t.y * m, p.o, s);
                Row(rows, k + 2, new Vector3(z * x * v - y * S, z * y * v + x * S, C + z * z * v), p.o.z + p.t.z * m, p.o, s);
            }
        }

        static void Row(Vector4[] rows, int i, Vector3 r, float at, Vector3 o, float s) { rows[i] = new Vector4(r.x * s, r.y * s, r.z * s, at - s * Vector3.Dot(r, o)); }

        static Texture2D Tex(string path)
        {
            var ta = Resources.Load<TextAsset>(path);
            if (ta == null) { Debug.LogError("IMAGO: нет картинки Resources/" + path + ".bytes"); return Texture2D.grayTexture; }
            var t = new Texture2D(2, 2, TextureFormat.RGBA32, true, true);      // как есть, без перевода цветов: считает шейдер
            t.LoadImage(ta.bytes, false);
            t.name = path; t.filterMode = FilterMode.Trilinear; t.wrapMode = TextureWrapMode.Repeat; t.anisoLevel = 4;
            return t;
        }

        /// <summary>Материал: tint — цвет (0 голубая плазма, 1 янтарная, 2 пурпурная, 3 зелёная), g — чья модель.</summary>
        public static Material Material(int tint, bool firstPerson, GunModel g = null)
        {
            if (det == null) det = Tex("Arsenal/gun_det");
            if (dec == null) dec = Tex("Arsenal/gun_dec" + Lang.Tail);
            Shader sh = Shader.Find("IMAGO/Gun");
            if (sh == null) { Debug.LogError("IMAGO: не найден шейдер IMAGO/Gun"); sh = Shader.Find("Universal Render Pipeline/Unlit"); }
            var m = new Material(sh) { name = "IMAGO_Gun" + tint };
            if (firstPerson) m.renderQueue = 1990;               // ближе всего к глазу — рисуется первым, город под ним видеокарта пропускает
            m.SetTexture("_Det", det); m.SetTexture("_Dec", dec);
            EnergyPal p = HeroGuns.Tint[tint];
            m.SetVector("_A", p.a); m.SetVector("_B", p.b); m.SetVector("_Fc", p.b);
            if (g != null)
            {
                m.SetVector("_Mz", g.muzzleRaw); m.SetFloat("_Var", g.finish);
                m.SetVector("_R0", g.rect[0]); m.SetVector("_R1", g.rect[1]); m.SetVector("_R2", g.rect[2]); m.SetVector("_R3", g.rect[3]);
            }
            m.SetFloat("_ViewModel", firstPerson ? 1f : 0f); m.SetFloat("_World", firstPerson ? 0f : 1f);
            var rows = new Vector4[Parts * 3];
            for (int i = 0; i < Parts; i++) { rows[i * 3].x = 1f; rows[i * 3 + 1].y = 1f; rows[i * 3 + 2].z = 1f; }
            m.SetVectorArray("_Pm", rows);
            made.Add(m);
            return m;
        }

        static readonly List<Material> made = new List<Material>();

        // ---------------------------------------------------------------- рисунок модели: цвет, наклон с тенью, металл с шероховатостью

        class Skin { public Texture2D c, n, m; }
        static readonly Dictionary<string, Skin> skins = new Dictionary<string, Skin>();

        static Texture2D Sheet(string path)
        {
            Texture2D t = CityProbes.Picture(path, true);
            if (t != Texture2D.grayTexture) t.anisoLevel = 8;
            return t;
        }

        /// <summary>Надеть рисунок на материалы модели. Грузится, когда понадобился; без него — общий металл.</summary>
        public void Dress(Material[] mats)
        {
            if (sides == 0) return;
            Skin s;
            if (!skins.TryGetValue(name, out s))
            {
                string p = "Arsenal/Skins/" + name;
                if (Resources.Load<TextAsset>(p + "_c") == null) { Debug.LogError("IMAGO: нет рисунка оружия Resources/" + p); sides = 0; return; }
                skins[name] = s = new Skin { c = Sheet(p + "_c"), n = Sheet(p + "_n"), m = Sheet(p + "_m") };
            }
            for (int i = 0; i < mats.Length; i++) { mats[i].SetTexture("_TC", s.c); mats[i].SetTexture("_TN", s.n); mats[i].SetTexture("_TM", s.m); mats[i].SetFloat("_Has", 1f); }
        }

        /// <summary>Рисунки всех, кроме названных, из видеопамяти уходят.</summary>
        public static void Keep(HashSet<string> need)
        {
            var gone = new List<string>();
            foreach (var k in skins) if (!need.Contains(k.Key) && !Stands.Shown.Contains(k.Key)) gone.Add(k.Key);
            for (int i = 0; i < gone.Count; i++) { Skin s = skins[gone[i]]; Object.Destroy(s.c); Object.Destroy(s.n); Object.Destroy(s.m); skins.Remove(gone[i]); }
        }

        /// <summary>Сменили язык: наклейки на оружии — на новом языке.</summary>
        public static void Repaint()
        {
            if (dec == null) return;
            Texture2D old = dec;
            dec = Tex("Arsenal/gun_dec" + Lang.Tail);
            for (int i = made.Count - 1; i >= 0; i--) if (made[i] == null) made.RemoveAt(i); else made[i].SetTexture("_Dec", dec);
            Object.Destroy(old);
        }
    }
}
