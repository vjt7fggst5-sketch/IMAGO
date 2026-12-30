using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Отражения города: 128 мест снято заранее настоящей картинкой игры. Металл оружия и стёкла домов берут место, ближайшее к герою,
    /// и плавно переходят к следующему. Здесь же — остальные данные города из city.bytes: виды для окон, бочки, лампы. Перенос js/map/probes.js.
    /// </summary>
    public static class CityProbes
    {
        public class Fixture { public int k; public Vector3 lo, hi; public Color c; public int[] chunk, quad; }

        public static Vector3[] Places = new Vector3[0], Panos = new Vector3[0];
        public static Vector4[] Barrels = new Vector4[0];
        public static Fixture[] Lights = new Fixture[0];
        static Texture2D pic;
        static int cur = -1, next = -1;
        static float mix, wait;
        static readonly int PrId = Shader.PropertyToID("_ImagoPr"), PmId = Shader.PropertyToID("_ImagoPm3");

        public static void Load()
        {
            cur = next = -1; mix = wait = 0f;
            pic = Picture("Arena/probes", false);
            Shader.SetGlobalTexture(PrId, pic);
            Shader.SetGlobalVector(PmId, Vector4.zero);
            var ta = Site.Load("city");
            if (ta == null) { Debug.LogError("IMAGO: нет Resources/Arena/city.bytes — город не будет отвечать на бой."); return; }
            byte[] d = ta.bytes;
            int o = 4, n = I(d, ref o);
            Places = new Vector3[n];
            for (int i = 0; i < n; i++) Places[i] = V(d, ref o);
            n = I(d, ref o);
            Panos = new Vector3[n];
            for (int i = 0; i < n; i++) Panos[i] = V(d, ref o);
            n = I(d, ref o);
            Barrels = new Vector4[n];
            for (int i = 0; i < n; i++) { Vector3 p = V(d, ref o); Barrels[i] = new Vector4(p.x, p.y, p.z, F(d, ref o)); }
            n = I(d, ref o);
            Lights = new Fixture[n];
            for (int i = 0; i < n; i++)
            {
                var l = new Fixture { k = d[o++] };
                l.lo = V(d, ref o); l.hi = V(d, ref o);
                Vector3 c = V(d, ref o);
                l.c = new Color(c.x, c.y, c.z, 1f);
                int m = System.BitConverter.ToUInt16(d, o); o += 2;
                l.chunk = new int[m]; l.quad = new int[m];
                for (int k = 0; k < m; k++) { l.chunk[k] = I(d, ref o); l.quad[k] = I(d, ref o); }
                Lights[i] = l;
            }
        }

        static int I(byte[] d, ref int o) { int v = System.BitConverter.ToInt32(d, o); o += 4; return v; }
        static float F(byte[] d, ref int o) { float v = System.BitConverter.ToSingle(d, o); o += 4; return v; }
        static Vector3 V(byte[] d, ref int o) { float x = F(d, ref o), y = F(d, ref o); return new Vector3(x, y, F(d, ref o)); }

        /// <summary>Картинка из Resources (.bytes, JPG или PNG) «как есть», без перевода цветов: считает шейдер.</summary>
        public static Texture2D Picture(string path, bool mips)
        {
            var ta = path.StartsWith("Arena/") ? Site.Load(path.Substring(6)) : Resources.Load<TextAsset>(path);
            if (ta == null) { Debug.LogError("IMAGO: нет картинки Resources/" + path + ".bytes"); return Texture2D.grayTexture; }
            var t = new Texture2D(2, 2, TextureFormat.RGB24, mips, true);
            t.LoadImage(ta.bytes, true);
            t.name = path; t.wrapMode = TextureWrapMode.Clamp; t.filterMode = mips ? FilterMode.Trilinear : FilterMode.Bilinear;
            return t;
        }

        static float Far(int i, Vector3 eye) { Vector3 d = Places[i] - eye; d.y *= 2.2f; return d.magnitude; }

        /// <summary>Каждый кадр: eye — глаза героя.</summary>
        public static void Tick(Vector3 eye, float dt)
        {
            if (Places.Length == 0) return;
            wait -= dt;
            if (next >= 0)
            {
                mix += dt / 0.45f;
                if (mix >= 1f) { cur = next; next = -1; mix = 0f; }
            }
            else if (wait <= 0f)
            {
                wait = 0.2f;
                int best = -1, near = -1;
                float bd = 1e9f, nd = 1e9f;
                for (int i = 0; i < Places.Length; i++)
                {
                    float d = Far(i, eye);
                    if (d < nd) { nd = d; near = i; }
                    if (d < bd && d < 26f && Enemy.Clear(eye, Places[i])) { bd = d; best = i; }
                }
                if (best < 0) { best = near; bd = nd; }
                float now = cur >= 0 ? Far(cur, eye) : 1e9f;
                if (cur < 0 || now > 60f) cur = best;
                else if (best != cur && bd < now * 0.85f) { next = best; mix = 0f; }
            }
            Shader.SetGlobalVector(PmId, new Vector4(Mathf.Max(0, cur), next >= 0 ? next : Mathf.Max(0, cur), next >= 0 ? mix * mix * (3f - 2f * mix) : 0f, 0f));
        }
    }
}
