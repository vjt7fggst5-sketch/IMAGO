using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Живой свет боя: вспышки, взрывы, молнии и снаряды освещают город, врагов и руки. Лампочки собирает буфер эффектов
    /// (EnergyBatch.Lit), отсюда самые заметные (до шестнадцати) уходят в шейдеры (ImagoLive.hlsl). То же — makeLive в js/map/glow.js.
    /// </summary>
    public static class Live
    {
        public const int Max = 16;
        /// <summary>Сколько лампочек горит разом (настройка «Свет от выстрелов»).</summary>
        public static int Use = 8;
        static readonly Vector4[] P = new Vector4[Max], C = new Vector4[Max];
        static readonly int LP = Shader.PropertyToID("_ImagoLP"), LC = Shader.PropertyToID("_ImagoLC"), LN = Shader.PropertyToID("_ImagoLN"), LA = Shader.PropertyToID("_ImagoLAmb");
        /// <summary>Свет вспышек на раме кабины: спереди, слева, справа.</summary>
        public static Vector3 Front, Left, Right;
        static readonly float[] score = new float[EnergyBatch.MaxLamps];

        public static void Set(EnergyBatch b, Transform cam)
        {
            Vector3 at = cam.position, fwd = cam.forward, rgt = cam.right, amb = Vector3.zero;
            Front = Left = Right = Vector3.zero;
            for (int i = 0; i < b.LampCount; i++)
            {
                EnergyBatch.Lamp l = b.Lamps[i];
                Vector3 d = l.p - at;
                float dd = d.sqrMagnitude, q = Mathf.Max(0f, 1f - dd / (l.r * l.r));
                score[i] = Vector3.Dot(d, fwd) < -l.r ? 0f : l.k * l.r * l.r / (60f + dd);
                amb += l.c * (l.k * q * q * 0.35f);
                if (q <= 0f) continue;
                float len = Mathf.Max(0.3f, Mathf.Sqrt(dd)), f = Mathf.Max(0f, Vector3.Dot(d, fwd) / len + (len < 1.6f ? 0.5f : 0f)), r = Vector3.Dot(d, rgt) / len, w = l.k * q * q * 3.2f;
                Front += l.c * (f * f * w);
                Left += l.c * (Mathf.Max(0f, -r) * w);
                Right += l.c * (Mathf.Max(0f, r) * w);
            }
            int n = 0;
            for (; n < Mathf.Min(Use, Max); n++)
            {
                int best = -1;
                float s = 0.004f;
                for (int i = 0; i < b.LampCount; i++) if (score[i] > s) { s = score[i]; best = i; }
                if (best < 0) break;
                score[best] = 0f;
                EnergyBatch.Lamp l = b.Lamps[best];
                P[n] = new Vector4(l.p.x, l.p.y, l.p.z, 1f / (l.r * l.r));
                C[n] = new Vector4(l.c.x * l.k, l.c.y * l.k, l.c.z * l.k, 0f);
            }
            Shader.SetGlobalVectorArray(LP, P);
            Shader.SetGlobalVectorArray(LC, C);
            Shader.SetGlobalFloat(LN, n);
            Shader.SetGlobalVector(LA, new Vector4(Mathf.Min(amb.x, 1.5f), Mathf.Min(amb.y, 1.5f), Mathf.Min(amb.z, 1.5f), 0f));
        }

        public static void Clear()
        {
            Front = Left = Right = Vector3.zero;
            Shader.SetGlobalVectorArray(LP, P);
            Shader.SetGlobalVectorArray(LC, C);
            Shader.SetGlobalFloat(LN, 0f);
            Shader.SetGlobalVector(LA, Vector4.zero);
        }
    }
}
