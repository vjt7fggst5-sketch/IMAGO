using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Жизнь поверх клипов — то, что нельзя нарисовать заранее (тот же расчёт, что в приложении, js/game/life.js):
    ///  • пружины — руки, голова, крылья отстают от тела, догоняют и чуть перелетают;
    ///  • наклон — разгон, торможение и поворот валят корпус;
    ///  • взгляд — голова держит героя;
    ///  • попадание — пуля толкает туда, куда попала, плечо уходит назад;
    ///  • дрожь и дыхание — свои у каждого, толпа не дышит хором.
    /// Всё считается в осях модели: +Z вперёд, +X вправо, +Y вверх. Повороты — векторы: направление — ось, длина — угол в радианах.
    /// </summary>
    public class Life
    {
        /// <summary>Настройка на вид врага. Пружина: кость, жёсткость, гашение, отставание от своего движения, качание от разгона, предел °.</summary>
        public class Kind
        {
            public float look, lean, hit, noise, twitch;
            public readonly List<string> bone = new List<string>();
            public readonly List<float[]> num = new List<float[]>();
            public Kind(float look, float lean, float hit, float noise, float twitch) { this.look = look; this.lean = lean; this.hit = hit; this.noise = noise; this.twitch = twitch; }
            public Kind S(string b, float k, float c, float d, float g, float m) { bone.Add(b); num.Add(new[] { k, c, d, g, m }); return this; }
            public Kind Two(string b, float k, float c, float d, float g, float m) { S(b + ".R", k, c, d, g, m); return S(b + ".L", k, c, d, g, m); }
            public Kind Arms(float k, float c, float d, float g)
            {
                foreach (string s in new[] { ".R", ".L" })
                {
                    S("UpperArm" + s, k, c, d, g, 28f); S("ForeArm" + s, k * 0.9f, c * 0.8f, d * 1.5f, g * 1.3f, 34f); S("Hand" + s, k * 1.1f, c * 0.7f, d * 2f, g * 1.6f, 45f);
                }
                return this;
            }
        }

        public static readonly Kind Pawn = new Kind(0.55f, 1f, 1.8f, 1.6f, 0.7f)
            .S("Spine", 210f, 20f, 0.05f, 0.004f, 24f).S("Chest", 190f, 18f, 0.10f, 0.006f, 24f).S("Head", 170f, 15f, 0.22f, 0.010f, 32f).Arms(150f, 14f, 0.18f, 0.012f);
        public static readonly Kind Agnec = new Kind(0.75f, 0.8f, 1.45f, 0.9f, 0f)
            .S("Spine", 120f, 17f, 0.05f, 0.003f, 18f).S("Chest", 105f, 15f, 0.10f, 0.005f, 18f).S("Head", 85f, 12f, 0.24f, 0.008f, 28f).Arms(62f, 9.5f, 0.20f, 0.012f);
        public static readonly Kind Mage = new Kind(0.65f, 0.8f, 1.4f, 1f, 0.12f)
            .S("Spine", 110f, 16f, 0.05f, 0.003f, 18f).S("Chest", 95f, 14f, 0.10f, 0.005f, 18f).S("Head", 80f, 11f, 0.26f, 0.008f, 28f).Arms(55f, 8.5f, 0.22f, 0.013f)
            .Two("Fingers", 90f, 8f, 0.5f, 0f, 30f).Two("Index", 90f, 8f, 0.4f, 0f, 24f);
        public static readonly Kind Archer = new Kind(0.80f, 0f, 1.4f, 0.8f, 0f)
            .S("Spine", 120f, 15f, 0.06f, 0.004f, 20f).S("Chest", 110f, 14f, 0.10f, 0.006f, 20f).S("Head", 100f, 13f, 0.22f, 0.008f, 28f).Arms(75f, 9.5f, 0.16f, 0.012f)
            .Two("Thigh", 60f, 7.5f, 0.16f, 0.014f, 26f).Two("Shin", 52f, 6.5f, 0.30f, 0.018f, 34f).Two("Foot", 70f, 7f, 0.4f, 0.012f, 30f)
            .Two("WingFore", 130f, 12f, 0.14f, 0.004f, 18f).Two("WingHand", 95f, 9f, 0.24f, 0.006f, 26f)
            .Two("Prim1", 80f, 7f, 0.35f, 0.008f, 30f).Two("Prim2", 74f, 6.6f, 0.40f, 0.009f, 32f).Two("Prim3", 68f, 6.2f, 0.45f, 0.010f, 34f);
        public static readonly Kind Hive = new Kind(0.35f, 0f, 0.9f, 1.2f, 0.45f)
            .S("Spine", 100f, 13f, 0.06f, 0.004f, 18f).S("Chest", 90f, 12f, 0.10f, 0.006f, 18f).S("Head", 60f, 8.5f, 0.25f, 0.010f, 26f).Arms(58f, 8f, 0.20f, 0.014f)
            .Two("Thigh", 46f, 6.5f, 0.18f, 0.016f, 28f).Two("Shin", 42f, 5.5f, 0.32f, 0.020f, 38f).Two("Foot", 60f, 6f, 0.4f, 0.012f, 30f).Two("Fingers", 80f, 7f, 0.5f, 0f, 30f);

        class Spring
        {
            public int bone;
            public float k, c, d, g, max;
            public Vector3 x, v;
            public Quaternion was;
            public bool on, limb, trunk;
            public float push;             // насколько удар в корпус качает эту кость
        }

        // ---- что говорит хозяин
        /// <summary>Куда смотреть (в мире) и смотреть ли.</summary>
        public Vector3 look; public bool looks;
        /// <summary>Дрожь оглушённого, 0..1.</summary>
        public float shake;
        /// <summary>В воздухе: наклон не уводит таз вокруг стоп.</summary>
        public bool fly;
        /// <summary>Выходит из земли: его двигает не он сам — разгон не считаем.</summary>
        public bool still;
        /// <summary>Насколько поднята поза (PosePlayer.lift).</summary>
        public float lift;
        /// <summary>С какой скоростью тело движется в мире.</summary>
        public Vector3 Going { get { return wasV; } }

        readonly Kind kind;
        readonly Transform root;
        readonly Transform[] bones;
        readonly int[] par, order, of;
        readonly Vector3[] rest, P;
        readonly Quaternion[] Q;
        readonly Spring[] list;
        readonly int neck = -1, head = -1;
        readonly Vector3 hipsRest;
        readonly float seed;
        float t, lookW, lookYaw, lookPitch, leanX, leanZ;
        Vector3 acc, wasP, wasV;
        bool moved;

        public Life(Transform root, Transform[] bones, Vector3 hipsRest, Kind kind)
        {
            this.root = root; this.bones = bones; this.kind = kind; this.hipsRest = hipsRest;
            int n = bones.Length;
            par = new int[n]; order = new int[n]; of = new int[n]; rest = new Vector3[n]; P = new Vector3[n]; Q = new Quaternion[n];
            for (int i = 0; i < n; i++)
            {
                par[i] = -1; of[i] = -1; rest[i] = i == 0 ? hipsRest : bones[i].localPosition; Q[i] = Quaternion.identity;
                for (int j = 0; j < n; j++) if (bones[j] == bones[i].parent) { par[i] = j; break; }
                if (bones[i].name == "Neck") neck = i; else if (bones[i].name == "Head") head = i;
            }
            // сначала родители
            int k = 0;
            var ready = new bool[n];
            while (k < n)
            {
                int was = k;
                for (int i = 0; i < n; i++) if (!ready[i] && (par[i] < 0 || ready[par[i]])) { ready[i] = true; order[k++] = i; }
                if (k == was) break;
            }
            var L = new List<Spring>();
            for (int s = 0; s < kind.bone.Count; s++)
            {
                string name = kind.bone[s];
                int b = -1;
                for (int i = 0; i < n; i++) if (bones[i].name == name) { b = i; break; }
                if (b < 0) continue;
                float[] q = kind.num[s];
                of[b] = L.Count;
                L.Add(new Spring
                {
                    bone = b, k = q[0], c = q[1], d = q[2], g = q[3], max = q[4] * Mathf.Deg2Rad, was = Quaternion.identity,
                    push = name == "Spine" ? 0.45f : name == "Chest" ? 0.65f : name == "Head" ? 0.8f : 0f, trunk = name == "Spine" || name == "Chest",
                    limb = name.StartsWith("UpperArm") || name.StartsWith("Thigh")
                });
            }
            list = L.ToArray();
            seed = Random.value * 90f; t = Random.value * 20f;
        }

        /// <summary>Удар: at — точка в мире, dir — куда летела пуля, deg — сила в градусах.</summary>
        public void Hit(Vector3 at, Vector3 dir, float deg)
        {
            Transform space = bones[0].parent != null ? bones[0].parent : root;
            Vector3 a = space.InverseTransformPoint(at) + Vector3.down * lift, d = space.InverseTransformDirection(dir);
            float q = deg * Mathf.Deg2Rad * 17f * kind.hit;
            Vector3 u = new Vector3(d.z, 0f, -d.x) * q;                 // верх корпуса уходит по ходу пули: ось = вверх × d
            for (int i = 0; i < list.Length; i++)
            {
                Spring s = list[i];
                if (s.push > 0f) s.v += u * s.push;
                if (s.trunk)                                            // попал в плечо — оно уходит назад
                {
                    float rx = a.x - P[s.bone].x, rz = a.z - P[s.bone].z;
                    s.v.y += Mathf.Clamp((rz * d.x - rx * d.z) * 5f, -1f, 1f) * q * 0.9f;
                }
                if (s.limb) s.v += (a - P[s.bone]).magnitude < 0.55f ? u * 1.4f : u * -0.35f;
            }
        }

        static Quaternion Vec(float x, float y, float z)
        {
            float l = Mathf.Sqrt(x * x + y * y + z * z), s = l > 1e-5f ? Mathf.Sin(l * 0.5f) / l : 0.5f;
            return new Quaternion(x * s, y * s, z * s, Mathf.Cos(l * 0.5f));
        }

        /// <summary>Как тело движется на самом деле: разгон — в осях модели.</summary>
        void Feel(float dt)
        {
            Vector3 p = root.position;
            if (dt <= 0f) return;
            if (!moved) { moved = true; wasP = p; }
            Vector3 v = (p - wasP) / dt;
            wasP = p;
            if (v.magnitude > 60f || still) { wasV = Vector3.zero; acc *= 0.8f; return; }
            Vector3 w = wasV;
            wasV += (v - wasV) * Mathf.Min(1f, dt * 16f);
            Vector3 m = root.InverseTransformDirection((wasV - w) / dt);
            m = new Vector3(Mathf.Clamp(m.x, -40f, 40f), Mathf.Clamp(m.y, -40f, 40f), Mathf.Clamp(m.z, -40f, 40f));
            acc += (m - acc) * Mathf.Min(1f, dt * 14f);
        }

        /// <summary>Собрать позу: q — местные повороты костей из клипов, off — сдвиг таза от покоя; результат — сразу на костях.</summary>
        public void Solve(Quaternion[] q, Vector3 off, float dt)
        {
            Feel(dt);
            dt = Mathf.Min(dt, 0.05f);
            t += dt;
            bool live = dt > 0f;
            float kl = Mathf.Min(1f, dt * 9f);
            leanX += (Mathf.Clamp(acc.z * 0.017f, -0.24f, 0.30f) * kind.lean - leanX) * kl;
            leanZ += (Mathf.Clamp(-acc.x * 0.022f, -0.30f, 0.30f) * kind.lean - leanZ) * kl;
            if (live && kind.twitch > 0f && Random.value < dt * kind.twitch)         // судорога: дёрнулась голова или рука
            {
                float g = 5f + 7f * Random.value;
                int n0 = Random.Range(0, list.Length);
                for (int e = 0; e < 3; e++) list[(n0 + e) % list.Length].v += new Vector3(Random.value - 0.5f, Random.value - 0.5f, Random.value - 0.5f) * g;
            }
            for (int o = 0; o < order.Length; o++)
            {
                int i = order[o], p = par[i];
                if (p < 0)
                {
                    P[i] = rest[i] + off; Q[i] = q[i];
                    if (Mathf.Abs(leanX) + Mathf.Abs(leanZ) > 0.002f)
                    {
                        Quaternion T = Vec(leanX, 0f, leanZ);
                        Q[i] = T * Q[i];
                        if (!fly) P[i] = T * P[i];
                    }
                }
                else { Q[i] = Q[p] * q[i]; P[i] = P[p] + Q[p] * rest[i]; }
                if (i == neck || i == head) Aim(i, dt);
                if (of[i] >= 0) Move(list[of[i]], i, dt, live, seed + of[i] * 3.7f);
                bones[i].localRotation = p < 0 ? Q[i] : Quaternion.Inverse(Q[p]) * Q[i];
            }
            bones[0].localPosition = P[0];
        }

        // взгляд: шея берёт на себя 40 % поворота, голова — остальное
        void Aim(int i, float dt)
        {
            lookW += ((looks ? kind.look : 0f) - lookW) * Mathf.Min(1f, dt * 5f);
            if (lookW < 0.01f) return;
            if (i == neck && looks)
            {
                Transform space = bones[0].parent != null ? bones[0].parent : root;
                Vector3 h = head >= 0 && P[head] != Vector3.zero ? P[head] : new Vector3(0f, 1.6f, 0f), d = space.InverseTransformPoint(look) + Vector3.down * lift - h, f = Q[i] * Vector3.forward;
                float y = Mathf.Atan2(d.x, d.z) - Mathf.Atan2(f.x, f.z);
                if (y > Mathf.PI) y -= 2f * Mathf.PI; else if (y < -Mathf.PI) y += 2f * Mathf.PI;
                float pt = Mathf.Atan2(d.y, Mathf.Sqrt(d.x * d.x + d.z * d.z)) - Mathf.Asin(Mathf.Clamp(f.y, -1f, 1f));
                float back = Mathf.Abs(y) > 2.3f ? 0f : 1f, k = Mathf.Min(1f, dt * 8f);
                lookYaw += (Mathf.Clamp(y, -1.15f, 1.15f) * back - lookYaw) * k;
                lookPitch += (Mathf.Clamp(pt, -0.7f, 0.7f) * back - lookPitch) * k;
            }
            float part = (i == neck ? 0.4f : 0.6f) * lookW, yy = lookYaw * part, pp = lookPitch * part;
            Q[i] = Vec(-pp * Mathf.Cos(lookYaw), yy, pp * Mathf.Sin(lookYaw)) * Q[i];
        }

        void Move(Spring s, int i, float dt, bool live, float sd)
        {
            Quaternion now = Q[i];
            if (!s.on) { s.on = true; s.was = now; }
            if (live)
            {
                // насколько клип сам повернул кость с прошлого кадра
                Quaternion r = now * new Quaternion(-s.was.x, -s.was.y, -s.was.z, s.was.w);
                Vector3 a = new Vector3(r.x, r.y, r.z);
                if (r.w < 0f) a = -a;
                s.x -= a * (Mathf.Min(1f, 0.45f / (a.magnitude * 2f + 1e-6f)) * 2f * s.d);
                // висит и качается от разгона тела
                if (s.g > 0f) { s.v.x -= acc.z * s.g * 60f * dt; s.v.z += acc.x * s.g * 60f * dt; }
                if (shake > 0f) s.v += new Vector3(Random.value - 0.5f, Random.value - 0.5f, Random.value - 0.5f) * (shake * 26f * dt * 60f);
                int n = dt > 0.022f ? 2 : 1;
                float h = dt / n;
                for (int e = 0; e < n; e++) { s.v += (s.x * -s.k - s.v * s.c) * h; s.x += s.v * h; }
                float l = s.x.magnitude;
                if (l > s.max) { s.x *= s.max / l; s.v *= 0.6f; }
            }
            s.was = now;
            float m = kind.noise * Mathf.Deg2Rad;
            float x = s.x.x + m * (Mathf.Sin(t * 1.7f + sd) + 0.5f * Mathf.Sin(t * 3.9f + sd * 2.1f)) * 0.55f,
                  y = s.x.y + m * Mathf.Sin(t * 1.1f + sd * 1.7f) * 0.7f,
                  z = s.x.z + m * Mathf.Sin(t * 1.4f + sd * 3.3f) * 0.5f;
            Q[i] = Vec(x, y, z) * now;
        }
    }
}
