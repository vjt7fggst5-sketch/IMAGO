using System.IO;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Агнец: низкополигональная модель (~3000 треугольников, собрана по фото со всех сторон) на скелете из 21 кости:
    /// таз, поясница, грудь, шея, голова, ключицы, плечи, предплечья, кисти, бёдра, голени, стопы, пальцы ног.
    /// Кожа гибкая: до 4 костей на вершину, тянется и гнётся на сгибах.
    /// Мясо проступает только тонкими трещинами у плеч и тазобедренных суставов при сильном растяжении (шейдер IMAGO/Agnec).
    /// Текстура мрамора 1024x1024 — только с фото: тело с четырёх видов, кисти с фото кистей.
    /// Данные лежат в Resources/Agnec (*.bytes) и собираются в SkinnedMesh при первом вызове.
    /// Базовый рост модели — 3 м; Исполин — тот же Агнец в масштабе 1.5 (4.5 м).
    /// </summary>
    public static class AgnecFactory
    {
        public const float BaseHeight = 3f;

        public static readonly string[] BoneNames =
        {
            "Hips", "Spine", "Chest", "Neck", "Head",
            "Clavicle.R", "UpperArm.R", "ForeArm.R", "Hand.R",
            "Clavicle.L", "UpperArm.L", "ForeArm.L", "Hand.L",
            "Thigh.R", "Shin.R", "Foot.R", "Toe.R",
            "Thigh.L", "Shin.L", "Foot.L", "Toe.L"
        };

        static Mesh mesh;
        static Material material;
        static int[] boneParents;
        static Vector3[] bonePos;

        public static bool Ready { get { return mesh != null; } }

        public static bool Load()
        {
            if (mesh != null) return true;
            var meshAsset = Resources.Load<TextAsset>("Agnec/agnec_mesh");
            var texAsset = Resources.Load<TextAsset>("Agnec/agnec_tex");
            var fleshAsset = Resources.Load<TextAsset>("Agnec/agnec_flesh");
            if (meshAsset == null || texAsset == null || fleshAsset == null)
            {
                Debug.LogError("IMAGO: не найдены Resources/Agnec/agnec_mesh.bytes, agnec_tex.bytes или agnec_flesh.bytes.");
                return false;
            }

            using (var br = new BinaryReader(new MemoryStream(meshAsset.bytes)))
            {
                int magic = br.ReadInt32();
                if (magic != 0x33474E41)
                {
                    Debug.LogError("IMAGO: повреждён или устарел файл модели Агнца (нужен формат AGN3). Скопируй папку IMAGO из архива заново.");
                    return false;
                }
                int vc = br.ReadInt32();
                br.ReadInt32(); // число треугольников (= vc / 3)
                int bc = br.ReadInt32();
                if (bc != BoneNames.Length)
                {
                    Debug.LogError("IMAGO: в файле Агнца " + bc + " костей, ожидалось " + BoneNames.Length + ".");
                    return false;
                }

                boneParents = new int[bc];
                bonePos = new Vector3[bc];
                for (int i = 0; i < bc; i++)
                {
                    boneParents[i] = br.ReadInt32();
                    bonePos[i] = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                }

                var v = new Vector3[vc];
                var n = new Vector3[vc];
                var uv = new Vector2[vc];
                var uv2 = new Vector2[vc];
                var col = new Color32[vc];
                var bw = new BoneWeight[vc];
                var bi = new int[4];
                var wt = new float[4];
                for (int i = 0; i < vc; i++)
                {
                    v[i] = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                    n[i] = new Vector3(br.ReadSingle(), br.ReadSingle(), br.ReadSingle());
                    uv[i] = new Vector2(br.ReadSingle(), br.ReadSingle());
                    uv2[i] = new Vector2(br.ReadSingle(), br.ReadSingle());
                    for (int k = 0; k < 4; k++) { bi[k] = br.ReadInt32(); wt[k] = br.ReadSingle(); }
                    // Unity ждёт веса по убыванию (в файле уже так, но на всякий случай сортируем)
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
                    col[i] = new Color32(255, 255, 255, 255);
                }
                for (int i = 0; i < 6; i++)
                {
                    br.ReadInt32();                 // точки подошвы: нужны только сборщику клипов
                    br.ReadSingle(); br.ReadSingle(); br.ReadSingle();
                }

                var tris = new int[vc];
                for (int i = 0; i < vc; i++) tris[i] = i;

                mesh = new Mesh { name = "IMAGO_Agnec" };
                mesh.indexFormat = vc > 65000 ? IndexFormat.UInt32 : IndexFormat.UInt16;
                mesh.vertices = v;
                mesh.normals = n;
                mesh.uv = uv;
                mesh.uv2 = uv2;
                mesh.SetUVs(2, new System.Collections.Generic.List<Vector3>(v));      // точка тела в покое — за неё держатся раны
                mesh.colors32 = col;
                mesh.boneWeights = bw;
                mesh.triangles = tris;

                var bind = new Matrix4x4[bc];
                for (int i = 0; i < bc; i++) bind[i] = Matrix4x4.Translate(-bonePos[i]);
                mesh.bindposes = bind;
                mesh.RecalculateBounds();
                LimbData.Mark(mesh, "agnec", "Body");           // где какая рука и нога
            }

            Shader sh = Shader.Find("IMAGO/Agnec");
            if (sh == null) sh = Shader.Find("IMAGO/Retro");
            if (sh == null) sh = Shader.Find("Universal Render Pipeline/Unlit");
            material = new Material(sh) { name = "IMAGO_Agnec" };
            material.SetTexture("_MainTex", LoadTex(texAsset, "IMAGO_Agnec_Marble"));
            material.SetTexture("_FleshTex", LoadTex(fleshAsset, "IMAGO_Agnec_Flesh"));
            material.SetFloat("_RealtimeLight", 1f);
            material.SetFloat("_LightMix", 0.42f);      // светотень уже нарисована в текстуре, как на картинке
            material.SetFloat("_FlatLevel", 1f);
            material.SetFloat("_EmissionStrength", 0f);
            material.SetFloat("_CrackWidth", 5f / 16f); // самая широкая трещина — 5 текселей
            return true;
        }

        static Texture2D LoadTex(TextAsset a, string name)
        {
            var tex = new Texture2D(2, 2, TextureFormat.RGBA32, false, false);
            tex.LoadImage(a.bytes, false);
            tex.name = name;
            tex.filterMode = FilterMode.Point;
            tex.wrapMode = TextureWrapMode.Clamp;
            return tex;
        }

        /// <summary>Создаёт Агнца. height — рост в метрах (3 — обычный, 4.5 — Исполин).</summary>
        public static GameObject Spawn(Vector3 position, float yaw, float height, Transform parent = null)
        {
            if (!Load()) return null;
            var root = new GameObject(height > 3.5f ? "Agnec_Ispolin" : "Agnec");
            if (parent != null) root.transform.SetParent(parent, false);
            root.transform.SetPositionAndRotation(position, Quaternion.Euler(0f, yaw, 0f));
            root.transform.localScale = Vector3.one * (height / BaseHeight);

            int bc = bonePos.Length;
            var bones = new Transform[bc];
            for (int i = 0; i < bc; i++)
            {
                var b = new GameObject(BoneNames[i]).transform;
                int p = boneParents[i];
                b.SetParent(p >= 0 ? bones[p] : root.transform, false);
                b.localPosition = p >= 0 ? bonePos[i] - bonePos[p] : bonePos[i];
                b.localRotation = Quaternion.identity;
                b.localScale = Vector3.one;
                bones[i] = b;
            }

            var body = new GameObject("Body");
            body.transform.SetParent(root.transform, false);
            var smr = body.AddComponent<SkinnedMeshRenderer>();
            smr.sharedMesh = mesh;
            smr.bones = bones;
            smr.rootBone = bones[0];
            var mat = new Material(material);          // своя копия: у каждого Агнца свои трещины
            smr.sharedMaterial = mat;
            smr.quality = SkinQuality.Bone4;
            smr.shadowCastingMode = ShadowCastingMode.On;
            Casters.Add(smr);
            smr.receiveShadows = true;
            smr.updateWhenOffscreen = false;
            smr.localBounds = new Bounds(new Vector3(0f, 0f, 0f), new Vector3(3.6f, 4.8f, 4.0f));

            var anim = root.AddComponent<AgnecAnimator>();
            anim.Init(bones, mat);

            // простая капсула-коллайдер под будущие попадания
            var cap = root.AddComponent<CapsuleCollider>();
            cap.center = new Vector3(0f, 1.5f, 0f);
            cap.height = 3f;
            cap.radius = 0.45f;
            return root;
        }
    }
}
