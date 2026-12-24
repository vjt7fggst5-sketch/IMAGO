using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Стекло шлема: кровь на стекле, вспышки урона, лечения и крика, тёмные края при малом здоровье, замедление, смерть.
    /// Прозрачный прямоугольник прямо перед камерой, рисует шейдер IMAGO/Visor.
    /// </summary>
    [DefaultExecutionOrder(90)]
    public class HeroVisor : MonoBehaviour
    {
        const int N = 8;
        static HeroVisor inst;
        /// <summary>Кровь на стекле (настройка).</summary>
        public static bool BloodOn = true;
        readonly Vector4[] splats = new Vector4[N];
        Camera cam; Transform quad; Material mat; HeroGuns guns;
        int next; float time = 10f, slow;
        static readonly int SplatId = Shader.PropertyToID("_Splat"), TId = Shader.PropertyToID("_T"), AspId = Shader.PropertyToID("_Aspect"), StId = Shader.PropertyToID("_State"), St2Id = Shader.PropertyToID("_State2");

        /// <summary>Брызнуть на стекло: r — размер (доля экрана).</summary>
        public static void Splat(float r)
        {
            if (inst == null || !BloodOn) return;
            inst.splats[inst.next] = new Vector4(Random.Range(-0.95f, 0.95f), Random.Range(-0.8f, 0.9f), r, inst.time);
            inst.next = (inst.next + 1) % N;
        }
        public static void Clear() { if (inst != null) System.Array.Clear(inst.splats, 0, N); }

        void Start()
        {
            inst = this;
            cam = Camera.main; guns = GetComponent<HeroGuns>();
            Shader sh = Shader.Find("IMAGO/Visor");
            if (sh == null || cam == null) { Debug.LogError("IMAGO: не найден шейдер IMAGO/Visor"); enabled = false; return; }
            mat = new Material(sh) { name = "IMAGO_Visor", renderQueue = 4000 };
            var m = new Mesh { name = "IMAGO_Visor" };
            m.vertices = new[] { new Vector3(-0.5f, -0.5f, 0f), new Vector3(0.5f, -0.5f, 0f), new Vector3(0.5f, 0.5f, 0f), new Vector3(-0.5f, 0.5f, 0f) };
            m.uv = new[] { new Vector2(-1f, -1f), new Vector2(1f, -1f), new Vector2(1f, 1f), new Vector2(-1f, 1f) };
            m.triangles = new[] { 0, 2, 1, 0, 3, 2 };
            var go = new GameObject("Visor");
            quad = go.transform;
            quad.SetParent(cam.transform, false);
            go.AddComponent<MeshFilter>().sharedMesh = m;
            var r = go.AddComponent<MeshRenderer>();
            r.sharedMaterial = mat; r.shadowCastingMode = ShadowCastingMode.Off; r.receiveShadows = false;
        }

        void LateUpdate()
        {
            var hh = HeroHealth.Instance;
            if (mat == null || hh == null || cam == null) return;
            time += Time.deltaTime;
            float d = cam.nearClipPlane + 0.02f, h = 2f * d * Mathf.Tan(cam.fieldOfView * 0.5f * Mathf.Deg2Rad);
            quad.localPosition = new Vector3(0f, 0f, d); quad.localRotation = Quaternion.identity; quad.localScale = new Vector3(h * cam.aspect * 1.01f, h * 1.01f, 1f);
            slow = Mathf.Lerp(slow, guns != null && guns.Slow ? 1f : 0f, Mathf.Min(1f, Time.unscaledDeltaTime * 10f));
            mat.SetVectorArray(SplatId, splats); mat.SetFloat(TId, time); mat.SetFloat(AspId, cam.aspect);
            mat.SetVector(StId, new Vector4(hh.Flash, hh.HealFlash, hh.PsyFlash, hh.Dead ? 0f : Mathf.Max(0f, 1f - hh.hp / 35f)));
            mat.SetVector(St2Id, new Vector4(slow, hh.Dying01 * 0.72f, 0f, 0f));
        }

        void OnDestroy() { if (inst == this) inst = null; }
    }
}
