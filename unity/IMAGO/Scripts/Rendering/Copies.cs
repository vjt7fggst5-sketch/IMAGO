using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Много одинаковых фигур за кадр: органы, куски, гильзы, бочки, тела. Каждый вид — одной командой, сколько бы их ни лежало: раньше каждая фигура стоила отдельной, и в гуще боя их набиралось под пятьсот.
    /// Места фигур лежат в общей картинке, шейдер берёт свою строку по номеру (ImagoCopies.hlsl). Команда RenderMeshInstanced не годится: ей нужен особый вариант шейдера, а сборка его выкидывает.
    /// Кто за спиной и далеко — не рисуется.
    /// </summary>
    public static class Copies
    {
        const int W = 512, H = 48;
        static Texture2D tex;
        static readonly Vector4[] data = new Vector4[W * H];
        static readonly int TexId = Shader.PropertyToID("_ImagoCopies"), AtId = Shader.PropertyToID("_Copy");
        static MaterialPropertyBlock own;
        static int n, frame = -1;
        static bool dirty;
        static Vector3 eye, look;
        /// <summary>Сколько команд и фигур было в прошлом кадре — для замеров.</summary>
        public static int Calls, Shapes;

        static void Begin()
        {
            if (frame == Time.frameCount) return;
            frame = Time.frameCount; n = 0; Calls = 0; Shapes = 0;
            if (own == null) own = new MaterialPropertyBlock();
            Camera c = Camera.main;
            if (c != null) { eye = c.transform.position; look = c.transform.forward; }
        }

        /// <summary>Попадёт ли в кадр шар r вокруг p. near — до скольких метров рисовать и то, что за спиной: от него в кадр может лечь тень.</summary>
        public static bool Seen(Vector3 p, float r, float near)
        {
            Begin();
            float x = p.x - eye.x, y = p.y - eye.y, z = p.z - eye.z, d = x * look.x + y * look.y + z * look.z, l = x * x + y * y + z * z;
            if (l < (near + r) * (near + r)) return true;
            return d > -r && (d + r) * (d + r) > l * 0.09f;                  // конус с большим запасом: угол обзора у края экрана — до 65° от середины
        }

        /// <summary>Место под count точек; пишет их вызывающий в Data с этого номера. −1 — не поместилось.</summary>
        public static int Take(int count) { Begin(); if (n + count > data.Length) return -1; int k = n; n += count; dirty = true; return k; }
        public static Vector4[] Data { get { return data; } }

        /// <summary>Нарисовать count фигур: их точки (по step на фигуру) уже лежат в Data с номера first. box — где они все.</summary>
        public static void Draw(Mesh mesh, Material mat, int first, int step, int count, Bounds box, bool cast, bool receive)
        {
            if (mesh == null || mat == null || count <= 0) return;
            own.SetVector(AtId, new Vector4(first, step, 1f, 0f));            // числа копируются в момент вызова
            var rp = new RenderParams(mat) { matProps = own, worldBounds = box, shadowCastingMode = cast ? ShadowCastingMode.On : ShadowCastingMode.Off, receiveShadows = receive, lightProbeUsage = LightProbeUsage.Off };
            Graphics.RenderMeshPrimitives(rp, mesh, 0, count);
            Calls++; Shapes += count;
        }

        /// <summary>mine — свои четыре числа каждой фигуры. Тень бросают только те, кто ближе castFar.</summary>
        public static void Show(Mesh mesh, Material mat, Matrix4x4[] at, int count, Vector4[] mine, bool cast, float castFar, bool receive)
        {
            if (mesh == null || mat == null || count <= 0) return;
            Begin();
            Bounds b = mesh.bounds;
            float rad = b.extents.magnitude + b.center.magnitude;
            for (int pass = 0; pass < (cast ? 2 : 1); pass++)                // сначала те, кто бросает тень, потом остальные
            {
                int first = n, k = 0;
                Vector3 lo = new Vector3(1e9f, 1e9f, 1e9f), hi = -lo;
                for (int i = 0; i < count; i++)
                {
                    Matrix4x4 m = at[i];
                    var p = new Vector3(m.m03, m.m13, m.m23);
                    float r = rad * Mathf.Sqrt(Mathf.Max(m.m00 * m.m00 + m.m10 * m.m10 + m.m20 * m.m20, m.m01 * m.m01 + m.m11 * m.m11 + m.m21 * m.m21));
                    if (cast && (p - eye).sqrMagnitude < castFar * castFar != (pass == 0)) continue;
                    if (!Seen(p, r, cast && pass == 0 ? castFar : 0f)) continue;
                    int o = Take(4);
                    if (o < 0) break;
                    data[o] = new Vector4(m.m00, m.m01, m.m02, m.m03); data[o + 1] = new Vector4(m.m10, m.m11, m.m12, m.m13); data[o + 2] = new Vector4(m.m20, m.m21, m.m22, m.m23); data[o + 3] = mine != null ? mine[i] : Vector4.zero;
                    lo = Vector3.Min(lo, p - new Vector3(r, r, r)); hi = Vector3.Max(hi, p + new Vector3(r, r, r));
                    if (cast && pass == 0) Casters.Mark(p, r);
                    k++;
                }
                if (k > 0) { var box = new Bounds(); box.SetMinMax(lo, hi); Draw(mesh, mat, first, 4, k, box, cast && pass == 0, receive); }
            }
        }

        /// <summary>Отправить места видеокарте — один раз за кадр, когда все уже записались (CopiesSend).</summary>
        public static void Send()
        {
            if (tex == null)
            {
                tex = new Texture2D(W, H, TextureFormat.RGBAFloat, false, true) { name = "IMAGO_Copies", filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp, hideFlags = HideFlags.HideAndDontSave };
                Shader.SetGlobalTexture(TexId, tex); dirty = true;
            }
            if (!dirty) return;
            dirty = false;
            tex.SetPixelData(data, 0);
            tex.Apply(false, false);
        }
    }

    /// <summary>Последним за кадр отправляет места всех фигур.</summary>
    [DefaultExecutionOrder(5000)]
    public class CopiesSend : MonoBehaviour
    {
        static CopiesSend inst;
        public static void Make() { if (inst == null) inst = new GameObject("IMAGO_Copies").AddComponent<CopiesSend>(); }
        void LateUpdate() { Copies.Send(); LimbRows.Send(); }
        void OnDestroy() { if (inst == this) inst = null; }
    }
}
