using System.Collections.Generic;
using System.IO;
using System.Text;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Модель в формате IMG1 (Hive Mind, Маг, Лучник): кости (имя, родитель, позиция в покое), части сетки
    /// (кожа на скелете — до 4 костей на вершину — или жёстко на одной кости), точки подошв и таблицы чисел.
    /// Координаты уже в левой системе Unity (x отзеркален при выгрузке), обход треугольников развёрнут.
    /// </summary>
    public class ImagoModel
    {
        public class Part
        {
            public string name;
            public bool skinned;
            public int bone;            // для жёсткой части — кость, к которой она прикреплена
            public int mat;             // 0 мрамор, 1 цвет в вершинах, 2 крыло, 3 повязка, 4 мясо, 5 скорлупа
            public Mesh mesh;
            public float[] extra;
        }

        public const int MatMarble = 0, MatVColor = 1, MatWing = 2, MatBand = 3, MatFlesh = 4, MatShell = 5;

        public string[] boneNames;
        public int[] boneParents;
        public Vector3[] bonePos;
        public readonly List<Part> parts = new List<Part>();
        public int[] soleBone = new int[0];
        public Vector3[] solePoint = new Vector3[0];
        public readonly Dictionary<string, float[]> tables = new Dictionary<string, float[]>();

        static readonly Dictionary<string, ImagoModel> cache = new Dictionary<string, ImagoModel>();

        static string ReadStr(BinaryReader br)
        {
            int n = br.ReadInt32();
            return Encoding.UTF8.GetString(br.ReadBytes(n));
        }

        public static ImagoModel Load(string resPath)
        {
            ImagoModel cached;
            if (cache.TryGetValue(resPath, out cached)) return cached;
            var ta = Resources.Load<TextAsset>(resPath);
            if (ta == null)
            {
                Debug.LogError("IMAGO: не найден Resources/" + resPath + ".bytes. Скопируй папку IMAGO из архива заново.");
                return null;
            }
            var m = new ImagoModel();
            using (var br = new BinaryReader(new MemoryStream(ta.bytes)))
            {
                string magic = Encoding.ASCII.GetString(br.ReadBytes(4));
                if (magic != "IMG1")
                {
                    Debug.LogError("IMAGO: файл " + resPath + " повреждён (нужен формат IMG1).");
                    return null;
                }
                int nb = br.ReadInt32();
                m.boneNames = new string[nb];
                m.boneParents = new int[nb];
                m.bonePos = new Vector3[nb];
                for (int i = 0; i < nb; i++)
                {
                    m.boneNames[i] = ReadStr(br);
                    m.boneParents[i] = br.ReadInt32();
                    m.bonePos[i] = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                }

                int np = br.ReadInt32();
                var bind = new Matrix4x4[nb];
                for (int i = 0; i < nb; i++) bind[i] = Matrix4x4.Translate(-m.bonePos[i]);
                var bi = new int[4];
                var wt = new float[4];
                for (int pi = 0; pi < np; pi++)
                {
                    var part = new Part();
                    part.name = ReadStr(br);
                    int kind = br.ReadInt32();
                    part.skinned = kind == 0;
                    part.bone = br.ReadInt32();
                    part.mat = br.ReadInt32();
                    int vc = br.ReadInt32();
                    var v = new Vector3[vc];
                    var n = new Vector3[vc];
                    var uv = new Vector2[vc];
                    var uv2 = new Vector2[vc];
                    var col = new Color32[vc];
                    BoneWeight[] bw = part.skinned ? new BoneWeight[vc] : null;
                    for (int i = 0; i < vc; i++)
                    {
                        v[i] = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                        n[i] = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                        uv[i] = new Vector2(br.ReadSingle(), br.ReadSingle());
                        uv2[i] = new Vector2(br.ReadSingle(), br.ReadSingle());
                        col[i] = new Color32(br.ReadByte(), br.ReadByte(), br.ReadByte(), br.ReadByte());
                        if (part.skinned)
                        {
                            for (int k = 0; k < 4; k++) { bi[k] = br.ReadInt32(); wt[k] = br.ReadSingle(); }
                            for (int a = 0; a < 3; a++)
                                for (int b = a + 1; b < 4; b++)
                                    if (wt[b] > wt[a])
                                    {
                                        float tw = wt[a]; wt[a] = wt[b]; wt[b] = tw;
                                        int tb = bi[a]; bi[a] = bi[b]; bi[b] = tb;
                                    }
                            float sum = Mathf.Max(0.0001f, wt[0] + wt[1] + wt[2] + wt[3]);
                            bw[i] = new BoneWeight
                            {
                                boneIndex0 = bi[0], weight0 = wt[0] / sum,
                                boneIndex1 = bi[1], weight1 = wt[1] / sum,
                                boneIndex2 = bi[2], weight2 = wt[2] / sum,
                                boneIndex3 = bi[3], weight3 = wt[3] / sum
                            };
                        }
                    }
                    int ne = br.ReadInt32();
                    part.extra = new float[ne];
                    for (int i = 0; i < ne; i++) part.extra[i] = br.ReadSingle();

                    var tris = new int[vc];
                    for (int i = 0; i < vc; i++) tris[i] = i;
                    var mesh = new Mesh { name = "IMAGO_" + part.name };
                    mesh.indexFormat = vc > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16;
                    mesh.vertices = v;
                    mesh.normals = n;
                    mesh.uv = uv;
                    mesh.uv2 = uv2;
                    mesh.SetUVs(2, new System.Collections.Generic.List<Vector3>(v));      // точка тела в покое — за неё держатся раны
                    mesh.colors32 = col;
                    if (part.skinned)
                    {
                        mesh.boneWeights = bw;
                        mesh.bindposes = bind;
                    }
                    mesh.triangles = tris;
                    mesh.RecalculateBounds();
                    string who = resPath.StartsWith("Mage") ? "mage" : resPath.StartsWith("Archer") ? "archer" : null;
                    if (who != null && part.name != "FistTemplate") LimbData.Mark(mesh, who, part.name);      // где какая рука и нога
                    part.mesh = mesh;
                    m.parts.Add(part);
                }

                int ns = br.ReadInt32();
                m.soleBone = new int[ns];
                m.solePoint = new Vector3[ns];
                for (int i = 0; i < ns; i++)
                {
                    m.soleBone[i] = br.ReadInt32();
                    m.solePoint[i] = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                }
                int nt = br.ReadInt32();
                for (int i = 0; i < nt; i++)
                {
                    string key = ReadStr(br);
                    int cnt = br.ReadInt32();
                    var vals = new float[cnt];
                    for (int k = 0; k < cnt; k++) vals[k] = br.ReadSingle();
                    m.tables[key] = vals;
                }
            }
            cache[resPath] = m;
            return m;
        }

        public float[] Table(string key)
        {
            float[] v;
            return tables.TryGetValue(key, out v) ? v : null;
        }

        public Vector3 TableV3(string key, Vector3 fallback)
        {
            float[] v = Table(key);
            return v != null && v.Length >= 3 ? new Vector3(v[0], v[1], v[2]) : fallback;
        }

        public float TableF(string key, float fallback)
        {
            float[] v = Table(key);
            return v != null && v.Length >= 1 ? v[0] : fallback;
        }

        public int BoneIndex(string name)
        {
            for (int i = 0; i < boneNames.Length; i++) if (boneNames[i] == name) return i;
            return -1;
        }

        /// <summary>
        /// Собирает модель: кости, кожу (SkinnedMeshRenderer на каждую часть), жёсткие части (дочерние объекты костей).
        /// mats — материал на каждый вид части (индекс = Part.mat); null — часть не показывается.
        /// </summary>
        public ImagoRig Build(Transform root, Material[] mats, Vector3 boundsSize)
        {
            var rig = new ImagoRig();
            rig.root = root;
            rig.model = this;
            int nb = bonePos.Length;
            rig.bones = new Transform[nb];
            for (int i = 0; i < nb; i++)
            {
                var b = new GameObject(boneNames[i]).transform;
                int p = boneParents[i];
                b.SetParent(p >= 0 ? rig.bones[p] : root, false);
                b.localPosition = p >= 0 ? bonePos[i] - bonePos[p] : bonePos[i];
                b.localRotation = Quaternion.identity;
                b.localScale = Vector3.one;
                rig.bones[i] = b;
            }
            for (int pi = 0; pi < parts.Count; pi++)
            {
                Part part = parts[pi];
                Material mat = part.mat >= 0 && part.mat < mats.Length ? mats[part.mat] : null;
                if (part.skinned)
                {
                    var go = new GameObject(part.name);
                    go.transform.SetParent(root, false);
                    var smr = go.AddComponent<SkinnedMeshRenderer>();
                    smr.sharedMesh = part.mesh;
                    smr.bones = rig.bones;
                    smr.rootBone = rig.bones[0];
                    smr.sharedMaterial = mat;
                    smr.quality = SkinQuality.Bone4;
                    smr.shadowCastingMode = ShadowCastingMode.On;
                    Casters.Add(smr);
                    smr.receiveShadows = true;
                    smr.updateWhenOffscreen = false;
                    smr.localBounds = new Bounds(Vector3.zero, boundsSize);
                    smr.enabled = mat != null;
                    rig.skins.Add(smr);
                    rig.partObjects[part.name] = go.transform;
                }
                else
                {
                    var go = new GameObject(part.name);
                    Transform parent = part.bone >= 0 && part.bone < nb ? rig.bones[part.bone] : root;
                    go.transform.SetParent(parent, false);
                    go.transform.localPosition = Vector3.zero;
                    go.transform.localRotation = Quaternion.identity;
                    var mf = go.AddComponent<MeshFilter>();
                    mf.sharedMesh = part.mesh;
                    var mr = go.AddComponent<MeshRenderer>();
                    mr.sharedMaterial = mat;
                    mr.shadowCastingMode = ShadowCastingMode.On;
                    Casters.Add(mr);
                    mr.receiveShadows = true;
                    mr.enabled = mat != null;
                    rig.partObjects[part.name] = go.transform;
                    rig.rigidParts.Add(new ImagoRig.RigidPart { part = part, tr = go.transform, renderer = mr });
                }
            }
            rig.soleBones = new Transform[soleBone.Length];
            for (int i = 0; i < soleBone.Length; i++) rig.soleBones[i] = rig.bones[Mathf.Clamp(soleBone[i], 0, nb - 1)];
            rig.solePoints = solePoint;
            rig.hipsRest = rig.bones[0].localPosition;
            return rig;
        }

        // ---------------------------------------------------------------- материалы

        static Texture2D LoadTex(string resPath, bool repeat)
        {
            var ta = Resources.Load<TextAsset>(resPath);
            if (ta == null)
            {
                Debug.LogError("IMAGO: не найдена текстура Resources/" + resPath + ".bytes");
                return Texture2D.whiteTexture;
            }
            var tex = new Texture2D(2, 2, TextureFormat.RGBA32, false, false);
            tex.LoadImage(ta.bytes, false);
            tex.name = resPath;
            tex.filterMode = FilterMode.Point;
            tex.wrapMode = repeat ? TextureWrapMode.Repeat : TextureWrapMode.Clamp;
            return tex;
        }

        static readonly Dictionary<string, Texture2D> texCache = new Dictionary<string, Texture2D>();

        public static Texture2D Tex(string resPath, bool repeat)
        {
            Texture2D t;
            if (texCache.TryGetValue(resPath, out t) && t != null) return t;
            t = LoadTex(resPath, repeat);
            texCache[resPath] = t;
            return t;
        }

        static Texture2D white;
        public static Texture2D White
        {
            get
            {
                if (white == null)
                {
                    white = new Texture2D(4, 4, TextureFormat.RGBA32, false);
                    var px = new Color32[16];
                    for (int i = 0; i < 16; i++) px[i] = new Color32(255, 255, 255, 255);
                    white.SetPixels32(px);
                    white.Apply();
                    white.filterMode = FilterMode.Point;
                }
                return white;
            }
        }

        public static Shader MarbleShader()
        {
            Shader sh = Shader.Find("IMAGO/Agnec");
            if (sh == null) sh = Shader.Find("IMAGO/Retro");
            if (sh == null) sh = Shader.Find("Universal Render Pipeline/Unlit");
            return sh;
        }

        /// <summary>Материал шейдера IMAGO/Agnec. lightMix — сколько живого света поверх нарисованного в текстуре.</summary>
        public static Material MarbleMat(string name, Texture main, Texture flesh, bool realtime, float lightMix, float crack)
        {
            var m = new Material(MarbleShader()) { name = name };
            m.SetTexture("_MainTex", main);
            if (flesh != null) m.SetTexture("_FleshTex", flesh);
            m.SetFloat("_RealtimeLight", realtime ? 1f : 0f);
            m.SetFloat("_LightMix", lightMix);
            m.SetFloat("_FlatLevel", 1f);
            m.SetFloat("_EmissionStrength", 0f);
            m.SetFloat("_CrackWidth", crack);
            m.SetColor("_Color", Color.white);
            return m;
        }
    }

    /// <summary>Собранная модель: кости, кожа, жёсткие части, подошвы.</summary>
    public class ImagoRig
    {
        public class RigidPart
        {
            public ImagoModel.Part part;
            public Transform tr;
            public MeshRenderer renderer;
        }

        public ImagoModel model;
        public Transform root;
        public Transform[] bones;
        public Vector3 hipsRest;
        public readonly List<SkinnedMeshRenderer> skins = new List<SkinnedMeshRenderer>();
        public readonly List<RigidPart> rigidParts = new List<RigidPart>();
        public readonly Dictionary<string, Transform> partObjects = new Dictionary<string, Transform>();
        public Transform[] soleBones;
        public Vector3[] solePoints;

        public Transform Bone(string name)
        {
            int i = model.BoneIndex(name);
            return i >= 0 ? bones[i] : null;
        }

        public int Index(string name) { return model.BoneIndex(name); }
    }
}
