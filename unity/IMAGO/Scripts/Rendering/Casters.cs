using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Куда вообще может лечь тень живых. Мягкая тень — шестнадцать проб на каждую точку экрана, а враги закрывают от солнца малую часть города.
    /// Каждый кадр отмечаем на маленькой карте (256 × 256, вид вдоль солнца) места, где кто-то стоит, с запасом на размытый край; шейдер (ImagoShadow.hlsl, ImagoCast)
    /// в остальных местах тень не считает — там она всё равно вышла бы «светло». Картинка от этого не меняется.
    /// </summary>
    [DefaultExecutionOrder(300)]
    public class Casters : MonoBehaviour
    {
        const int N = 256;
        const float Margin = 0.8f;                       // метров: размытие края и сдвиг тени от бросающего
        static readonly List<Renderer> list = new List<Renderer>();
        static readonly byte[] px = new byte[N * N];
        static readonly int MapId = Shader.PropertyToID("_ImagoCastMap"), OnId = Shader.PropertyToID("_ImagoCastOn");
        static bool any, ready;
        static Vector3 ax, ay;                           // куда на карте падает точка мира
        static float bx, by, lx, ly;
        Texture2D map;
        bool filled = true;

        /// <summary>Всё, что бросает тень (враги, их куски, стена мага), записывается сюда при создании; пропавшие выпадают сами.</summary>
        public static void Add(Renderer r) { if (r != null) list.Add(r); }

        /// <summary>Для фигур без своего предмета (органы).</summary>
        public static void Mark(Vector3 p, float r) { if (ready) Put(p, new Vector3(r, r, r)); }

        static void Put(Vector3 c, Vector3 e)
        {
            float u = ax.x * c.x + ax.y * c.y + ax.z * c.z + bx, v = ay.x * c.x + ay.y * c.y + ay.z * c.z + by;
            float ru = Mathf.Abs(ax.x) * e.x + Mathf.Abs(ax.y) * e.y + Mathf.Abs(ax.z) * e.z + lx * Margin, rv = Mathf.Abs(ay.x) * e.x + Mathf.Abs(ay.y) * e.y + Mathf.Abs(ay.z) * e.z + ly * Margin;
            int x0 = Mathf.Max(0, Mathf.FloorToInt((u - ru) * N)), x1 = Mathf.Min(N - 1, Mathf.FloorToInt((u + ru) * N)), y0 = Mathf.Max(0, Mathf.FloorToInt((v - rv) * N)), y1 = Mathf.Min(N - 1, Mathf.FloorToInt((v + rv) * N));
            if (x1 < x0 || y1 < y0) return;
            any = true;
            for (int y = y0; y <= y1; y++) for (int x = x0, i = y * N + x0; x <= x1; x++, i++) px[i] = 255;
        }

        void Awake() { list.Clear(); any = ready = false; Shader.SetGlobalFloat(OnId, 0f); }

        void Begin()
        {
            Vector4 x = Gfx.SunX, y = Gfx.SunY;
            ax = new Vector3(x.x, x.y, x.z); ay = new Vector3(y.x, y.y, y.z); bx = x.w; by = y.w; lx = ax.magnitude; ly = ay.magnitude;
            // карта солнца и свет, от которого падают тени, должны смотреть в одну сторону — иначе отметки лягут не туда
            if (lx < 1e-6f || ly < 1e-6f || Mathf.Abs(Vector3.Dot(ax / lx, Palette.SunDir)) > 0.003f || Mathf.Abs(Vector3.Dot(ay / ly, Palette.SunDir)) > 0.003f) return;
            map = new Texture2D(N, N, TextureFormat.R8, false, true) { name = "IMAGO_Casters", filterMode = FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
            Shader.SetGlobalTexture(MapId, map);
            Shader.SetGlobalFloat(OnId, 1f);
            ready = true;
        }

        void LateUpdate()
        {
            if (!Gfx.RealShadows) return;
            if (!ready) { if (Gfx.HasSunMap && map == null) Begin(); if (!ready) return; }
            for (int i = list.Count - 1; i >= 0; i--)
            {
                Renderer r = list[i];
                if (r == null) { int last = list.Count - 1; list[i] = list[last]; list.RemoveAt(last); continue; }
                Bounds b = r.bounds;
                Put(b.center, b.extents);
            }
            if (!any && !filled) return;                 // было пусто и осталось пусто
            map.LoadRawTextureData(px);
            map.Apply(false, false);
            filled = any;
            if (any) System.Array.Clear(px, 0, px.Length);
            any = false;
        }

        void OnDestroy() { ready = false; list.Clear(); Shader.SetGlobalFloat(OnId, 0f); if (map != null) Destroy(map); }
    }
}
