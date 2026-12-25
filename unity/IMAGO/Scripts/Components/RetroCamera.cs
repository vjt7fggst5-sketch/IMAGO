using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace Imago
{
    /// <summary>
    /// Камера рисует в свою картинку (доля экрана — настройка «Чёткость картинки»), потом кадр обрабатывается:
    /// свечение вокруг ярких мест, резкость, контраст и цвет (IMAGO/Post) — и растягивается на экран. Настройки ставит Gfx.cs.
    /// Клавиши проверки: F2 — 360 или 720 строк, F3 — дрожание вершин.
    /// </summary>
    [RequireComponent(typeof(Camera))]
    public class RetroCamera : MonoBehaviour
    {
        public static RetroCamera I;
        [Tooltip("Строк в картинке; 0 — по настройке «Чёткость картинки».")] public int targetHeight;
        public bool vertexSnap;
        [Range(0.1f, 1f)] public float snapStrength = 0.35f;
        [Tooltip("Сила свечения.")] [Range(0f, 1.5f)] public float bloom = 0.62f;

        static readonly int[] Presets = { 360, 720, 0 };
        float scale = 1f, glowK = 1f;                    // размер картинки к экрану, сила свечения
        int msaa = 4, mirror = 2;                        // сглаживание, качество отражений 0–3
        Vector4 tone = new Vector4(1f, 1f, 1f, 0f);      // яркость, контраст, сочность, резкость
        const int Levels = 5;

        Camera cam;
        Camera screenCam;
        RenderTexture rt, show;
        Material post;
        int made;
        readonly RenderTexture[] down = new RenderTexture[Levels], up = new RenderTexture[Levels];

        public string ModeLabel
        {
            get { return (targetHeight <= 0 ? Lang.T("родное") : targetHeight + "p") + ", " + Lang.T(vertexSnap ? "дрожание вкл" : "дрожание выкл"); }
        }

        /// <summary>Сколько точек в картинке сейчас.</summary>
        public Vector2 Size { get { return rt != null ? new Vector2(rt.width, rt.height) : Vector2.zero; } }

        /// <summary>Настройки графики: ретро-вид, размер картинки, сглаживание, лужи, свечение, цвет.</summary>
        public void Look(bool retro, float s, int aa, int puddles, float glow, Vector4 color)
        {
            vertexSnap = retro; targetHeight = retro ? 360 : 0;
            scale = Mathf.Clamp(s, 0.3f, 2f); msaa = retro ? 1 : aa; mirror = puddles; glowK = glow; tone = color;
            Puddles();
        }

        void Awake()
        {
            I = this;
            useGUILayout = false;                                // раскладка GUI не нужна: рисуем сами
            cam = GetComponent<Camera>();
            var go = new GameObject("Screen Camera");
            go.transform.SetParent(transform.parent, false);
            screenCam = go.AddComponent<Camera>();
            screenCam.cullingMask = 0;
            screenCam.clearFlags = CameraClearFlags.SolidColor;
            screenCam.backgroundColor = Color.black;
            screenCam.depth = cam.depth + 10f;
            screenCam.allowHDR = false;
            screenCam.allowMSAA = false;
            screenCam.useOcclusionCulling = false;
            UniversalAdditionalCameraData sd = screenCam.GetUniversalAdditionalCameraData();      // она ничего не рисует: пусть URP не готовит ей ни теней, ни копий кадра
            if (sd != null) { sd.requiresColorTexture = false; sd.requiresDepthTexture = false; sd.renderShadows = false; sd.renderPostProcessing = false; sd.volumeLayerMask = 0; }

            Shader sh = Shader.Find("IMAGO/Post");
            if (sh != null && sh.isSupported) post = new Material(sh) { name = "IMAGO_Post" };
            else Debug.LogWarning("IMAGO: нет шейдера IMAGO/Post — кадр будет без свечения.");
            Puddles();
        }

        void Puddles()
        {
            if (cam == null) return;
            UniversalAdditionalCameraData d = cam.GetUniversalAdditionalCameraData();
            if (d != null) { d.requiresColorTexture = true; d.requiresDepthTexture = true; }      // лужи, тени в углах, лучи, мягкие края огня и дыма
            Shader.SetGlobalFloat("_ImagoWet", mirror > 0 && d != null ? 1f : 0f);
            Shader.SetGlobalVector("_ImagoMirror", mirror <= 1 ? new Vector4(10f, 1.62f, 0f, 0f) : mirror == 2 ? new Vector4(24f, 1.23f, 0f, 0f) : new Vector4(64f, 1.075f, 0f, 0f));      // шагов луча, рост шага
        }

        void LateUpdate()
        {
            if (Inp.Test(K.F2))
            {
                int idx = System.Array.IndexOf(Presets, targetHeight);
                targetHeight = Presets[(idx + 1) % Presets.Length];
            }
            if (Inp.Test(K.F3)) vertexSnap = !vertexSnap;
            Ensure();
            Shader.SetGlobalFloat("_ImagoSnap", vertexSnap && rt != null ? rt.height * snapStrength : 0f);
        }

        void Ensure()
        {
            int sh = Mathf.Max(1, Screen.height), sw = Mathf.Max(1, Screen.width);
            int h = targetHeight <= 0 ? Mathf.Max(8, Mathf.RoundToInt(sh * scale)) : Mathf.Min(targetHeight, sh);
            int w = Mathf.Max(1, Mathf.RoundToInt(h * (float)sw / sh));
            if (rt != null && rt.width == w && rt.height == h && made == msaa) return;
            Release();
            made = msaa;
            bool hdr = post != null && SystemInfo.SupportsRenderTextureFormat(RenderTextureFormat.ARGBHalf);
            rt = new RenderTexture(w, h, 24, hdr ? RenderTextureFormat.ARGBHalf : RenderTextureFormat.ARGB32);
            rt.name = "IMAGO_Frame";
            rt.filterMode = post != null ? FilterMode.Bilinear : FilterMode.Point;
            rt.antiAliasing = msaa > 1 ? Mathf.Max(1, SystemInfo.GetRenderTextureSupportedMSAASampleCount(new RenderTextureDescriptor(w, h, rt.format, 24) { msaaSamples = msaa })) : 1;
            rt.Create();
            cam.allowMSAA = rt.antiAliasing > 1;
            cam.allowHDR = hdr;
            cam.targetTexture = rt;
            if (post == null) return;
            show = new RenderTexture(w, h, 0, RenderTextureFormat.ARGB32);
            show.name = "IMAGO_Show";
            show.filterMode = h > 400 ? FilterMode.Bilinear : FilterMode.Point;
            show.Create();
            post.SetFloat("_Smooth", h > 400 && rt.antiAliasing < 2 ? 1f : 0f);      // без сглаживания URP убираем лесенки сами; в ретро-режиме — честные пиксели
            RenderTextureFormat f = hdr ? RenderTextureFormat.ARGBHalf : RenderTextureFormat.ARGB32;
            for (int i = 0, k = 2; i < Levels; i++, k *= 2)
            {
                down[i] = Small(w / k, h / k, f);
                if (i < Levels - 1) up[i] = Small(w / k, h / k, f);
            }
        }

        static RenderTexture Small(int w, int h, RenderTextureFormat f)
        {
            var t = new RenderTexture(Mathf.Max(2, w), Mathf.Max(2, h), 0, f) { name = "IMAGO_Glow", filterMode = FilterMode.Bilinear, wrapMode = TextureWrapMode.Clamp };
            t.Create();
            return t;
        }

        void Release()
        {
            if (rt == null) return;
            if (cam != null) cam.targetTexture = null;
            Drop(ref rt);
            Drop(ref show);
            for (int i = 0; i < Levels; i++) { Drop(ref down[i]); Drop(ref up[i]); }
        }

        static void Drop(ref RenderTexture t)
        {
            if (t == null) return;
            t.Release();
            Destroy(t);
            t = null;
        }

        /// <summary>Свечение и цвет: кадр камеры → картинка для экрана.</summary>
        void Finish()
        {
            RenderTexture old = RenderTexture.active;
            Graphics.Blit(rt, down[0], post, 0);
            for (int i = 1; i < Levels; i++) Graphics.Blit(down[i - 1], down[i], post, 1);
            RenderTexture a = down[Levels - 1];
            post.SetFloat("_K", 0.85f);
            for (int i = Levels - 2; i >= 0; i--)
            {
                post.SetTexture("_AddTex", down[i]);
                Graphics.Blit(a, up[i], post, 2);
                a = up[i];
            }
            post.SetFloat("_K", bloom * glowK);
            post.SetVector("_Tone", tone);
            post.SetTexture("_AddTex", a);
            HeroGlass.Apply(post, show.width, show.height);      // трещины на стекле кабины
            Graphics.Blit(rt, show, post, 3);
            RenderTexture.active = old;
        }

        /// <summary>Что рисовать поверх кадра, снизу вверх: приборы, прицел, меню. Всё в одном OnGUI: порядок между разными OnGUI Unity держит только по GUI.depth
        /// и сбрасывает его на каждом событии — кадр закрывал меню (24.12, первый запуск в настоящем Unity).</summary>
        public System.Action[] over;
        bool told;

        void OnGUI()
        {
            if (rt == null || Event.current.type != EventType.Repaint) return;
            if (show != null) Finish();
            if (!Ink.Whole(show != null ? show : rt)) GUI.DrawTexture(new Rect(0f, 0f, Screen.width, Screen.height), show != null ? show : rt, ScaleMode.StretchToFill, false);
            if (over == null) return;
            for (int i = 0; i < over.Length; i++)
            {
                GUI.color = Color.white;
                try { over[i](); }
                catch (System.Exception e) { if (!told) { told = true; Debug.LogException(e); } }      // один слой сломался — остальные всё равно видны
            }
            GUI.color = Color.white;
        }

        void OnDestroy()
        {
            if (I == this) I = null;
            Release();
            if (post != null) Destroy(post);
            Shader.SetGlobalFloat("_ImagoSnap", 0f);
        }
    }
}
