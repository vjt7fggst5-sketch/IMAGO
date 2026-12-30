using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Движение героя — система движения ULTRAKILL, переведённая в метры IMAGO (их V1 ростом ~3.5 единицы, наш герой 1.8 м:
    /// расстояния и скорости × 0.514, время то же). Ходьба 8.5 м/с, стамина 3 деления (+0.7/с): рывок (1 деление, 25.5 м/с,
    /// неуязвимость), прыжок из рывка (ещё 1 деление), подкат 12.3 м/с и прыжок из него, удар вниз 51 м/с и отскок,
    /// цепляние за стену, 3 прыжка от стен, шаг от врага. Плюс наш тройной прыжок (с земли и два в воздухе);
    /// бега по стене и подтягивания нет — как у них.
    /// Столкновения считаются по коробкам уровня (ArenaData.Boxes), без физики Unity —
    /// перенос строка в строку из просмотрщика карты (phys.js), где маршруты проверены ботом.
    /// WASD — ходьба, Space — прыжок (до трёх подряд), Shift — рывок, Ctrl — подкат на земле / удар вниз в воздухе,
    /// Только в редакторе Unity: V — полёт, R — к последней точке, F4 — следующая точка карты.
    /// </summary>
    public class HeroMotor : MonoBehaviour
    {
        public Transform cam;
        public float sensitivity = 2f;
        public float fieldOfView = 90f;
        /// <summary>Приближение прицела 0…1 (замедление винтовки): уже обзор и медленнее взгляд.</summary>
        [HideInInspector] public float zoom;
        public float flySpeed = 22f;

        // числа ULTRAKILL в метрах IMAGO; «вики» — из ULTRAKILL Wiki, «оценка» — подобрано по описанию
        const float U = 1.8f / 3.5f;
        const float R = 0.45f, H = 1.8f, Eye = 1.62f, EyeSlide = 0.8f;
        const float Walk = 16.5f * U;                 // 8.5 м/с (вики 16.5 u/s)
        const float SlideV = 24f * U;                 // 12.3 (вики 24)
        const float SlideSide = 5f * U;               // +2.6 вбок (вики +5)
        const float SlideMax = 72f * U;               // 37 (вики 72)
        const float SlideFr = 1.5f;                   // оценка
        const float DashV = 49.5f * U;                // 25.5 (вики 49.5)
        const float DashTime = 0.22f, IFrames = 0.2f; // оценка по вики «неуязвимость около 0.2 с»
        const float StaminaMax = 3f, Regen = 0.7f;    // вики, обычная сложность
        const float SlamV = 100f * U, FallMax = 100f * U, SlamCtrl = 0.48f * U;   // вики
        const float BounceDef = 30f * U, BounceMax = 48f * U, BounceWin = 0.1f;   // вики ~30 u; потолок и окно — оценка
        static readonly float[] Super = { 24.75f * U, 12.375f * U, 6.1875f * U }; // вики
        const float Grav = 32f, JumpH = 3.4f;         // вики «почти вдвое выше себя»; сила тяжести — оценка
        const float GAcc = 90f, Friction = 70f, AAcc = 60f;
        const int WallJumps = 3;                      // вики
        const int AirJumps = 2;                       // наш тройной прыжок: с земли и ещё два в воздухе (в Ultrakill его нет)
        const float WjV = 13f, WjH = 9f;              // оценка
        const float Coyote = 0.1f, MaxH = 45f, KillY = -40f;
        static readonly float Jump = Mathf.Sqrt(2f * Grav * JumpH);   // 14.75 м/с

        static float ClingFall(float t) { return Mathf.Min(FallMax, 1.2f + 2.5f * t + 3.5f * t * t); }   // оценка: чем дольше висишь, тем быстрее

        // события кадра — для камеры и звука
        [System.Flags]
        public enum Ev
        {
            None = 0, Jump = 1, Dash = 2, DashJump = 4, Slide = 8, SlideJump = 16, Slam = 32, SlamLand = 64, Bounce = 128,
            WallJump = 256, Cling = 512, Land = 1024, Step = 2048, Pad = 4096, SuperJump = 8192, EnemyStep = 16384, SlamWave = 32768, AirJump = 65536
        }

        public bool Flying { get { return fly; } }
        public bool Grounded { get { return grounded; } }
        public bool OnWall { get { return onWall && !grounded; } }
        public bool InLift { get { return inLift; } }
        public float Stamina { get { return stamina; } }
        public int JumpsLeft { get { return (grounded ? 1 : 0) + airJumps; } }
        public float Speed { get { return Mathf.Sqrt(v.x * v.x + v.z * v.z); } }
        public string PointName { get { return ArenaData.Teleports.Count > 0 ? ArenaData.Teleports[telePoint].name : "Старт"; } }
        public Vector3 Velocity { get { return fly ? Vector3.zero : v; } }
        public bool DashActive { get { return dashT > 0f; } }
        /// <summary>Неуязвим: рывок и подкат, начатый во время рывка.</summary>
        public bool Invulnerable { get { return iframe > 0f; } }
        public bool Sliding { get { return sliding; } }
        public bool Slamming { get { return slam; } }
        public bool Clinging { get { return clinging; } }
        /// <summary>Что случилось за последний кадр.</summary>
        public Ev Events { get { return events; } }
        /// <summary>Высота последнего удара вниз (м) — сила волны.</summary>
        public float SlamHeight { get { return slamH; } }
        public float Yaw { get { return yaw; } }
        public float Pitch { get { return pitch; } }
        /// <summary>Герой погиб: управление отключено, камера ещё крутится.</summary>
        public bool Frozen { get; set; }

        /// <summary>Временные препятствия (стена мага): герой сталкивается с ними как с коробками карты.</summary>
        public static readonly List<ArenaBox> Dynamic = new List<ArenaBox>();

        /// <summary>Отбрасывание (м/с). Вверх — отрывает от земли. Отменяет удар вниз и рывок.</summary>
        public void Knock(Vector3 dv)
        {
            if (fly) return;
            v += dv; slam = false; dashT = 0f; tether = false;
            if (dv.y > 0.5f) { grounded = false; coyote = 0f; sliding = false; }
        }

        /// <summary>Погасить скорость по земле (миниганы в упоре): k — какая доля останется.</summary>
        public void Drag(float k) { if (!fly) { v.x *= k; v.z *= k; } }

        /// <summary>Сдвиг без скорости (враг расталкивает героя).</summary>
        public void Shove(Vector3 d)
        {
            if (fly) return;
            p += new Vector3(d.x, 0f, d.z);
        }

        /// <summary>Встать после гибели на текущей точке карты.</summary>
        public void Revive() { Respawn(); }

        // ---- цепь (HeroChain): пока натянута, герой летит к точке
        const float TetherV = 28f, TetherStop = 1.1f, TetherUp = 1.1f;
        bool tether;
        Vector3 tetherPt;
        public bool Tethered { get { return tether; } }
        /// <summary>Расстояние от груди до точки, за которую зацепилась цепь.</summary>
        public float TetherDist { get { return (tetherPt - (p + Vector3.up * TetherUp)).magnitude; } }

        /// <summary>Зацепился: гасит удар вниз, подкат и рывок, возвращает прыжки в воздухе и от стен.</summary>
        public void TetherStart(Vector3 point)
        {
            if (fly) return;
            tether = true; tetherPt = point;
            slam = false; sliding = false; dashT = 0f; airJumps = AirJumps; wallJumps = 0; clingT = 0f;
        }
        public void TetherMove(Vector3 point) { tetherPt = point; }
        public void TetherEnd() { tether = false; }
        /// <summary>Подбросить после подлёта к крупному врагу: гасит скорость и поднимает.</summary>
        public void TetherHop(float keep, float up)
        {
            tether = false; v *= keep; v.y = Mathf.Max(v.y, up); grounded = false; coyote = 0f; airSlide = true;
        }

        // состояние
        Vector3 p, v;
        float yaw, pitch;                            // градусы
        bool grounded, onWall, inLift, dead, fly;
        float coyote, stamina = StaminaMax;
        float dashT, ddx, ddz = 1f, iframe, storedIF; bool dashGround;
        bool sliding, slideBlock, airSlide; float sdx, sdz = 1f, slideV, slideRel = 9f, slideRelV;
        bool slam, slamStore; float slamY, slamLandT, slamH, slamHold = -1f;
        int wallJumps, airJumps = AirJumps; float clingT; bool clinging; float wnx, wnz, nwx, nwz;
        float padT;
        bool ctrlWas;
        Ev events;
        float eyeOff = Eye, roll, fov, dip, fallV, kick, stepUp, stepLag;
        int telePoint;
        Camera camComp;

        // коробки уровня и сетка для быстрого поиска
        float[] B = new float[0];
        int[] F = new int[0];
        const float CS = 8f, G0 = -160f;
        const int GN = 40;
        int[][] cells;
        static readonly int[] Empty = new int[0];

        // контакты последнего шага
        bool oGround, oCeil, oSide, oWall, oLow;
        float oGny, oSnx, oSnz, oWnx, oWnz;
        Vector3 oPush;

        void Start()
        {
            BuildGrid();
            if (cam != null) camComp = cam.GetComponent<Camera>();
            fov = fieldOfView;
            Place(transform.position, transform.eulerAngles.y);
        }

        static void Lock(bool on)
        {
            Cursor.lockState = on ? CursorLockMode.Locked : CursorLockMode.None;
            Cursor.visible = !on;
        }

        static float Axis(K pos, K neg) { return (Inp.Held(pos) ? 1f : 0f) - (Inp.Held(neg) ? 1f : 0f); }

        public void Place(Vector3 pos, float yawDeg)
        {
            p = pos + Vector3.up * 0.1f; firm = firmNew = pos; firmT = 0.4f;
            v = Vector3.zero; fly = false; Frozen = false; telePoint = 0;
            yaw = yawDeg; pitch = 0f;
            grounded = false; onWall = false; inLift = false; dead = false;
            coyote = 0f; stamina = StaminaMax;
            dashT = 0f; iframe = 0f; storedIF = 0f; dashGround = false;
            sliding = false; slideBlock = false; airSlide = false; slideRel = 9f; slideRelV = 0f;
            slam = false; slamStore = false; slamLandT = 0f; slamHold = -1f;
            wallJumps = 0; airJumps = AirJumps; clingT = 0f; clinging = false; padT = 0f;
            eyeOff = Eye; dip = 0f; kick = 0f; stepLag = 0f; stepUp = 0f; tether = false;
            Apply();
        }

        Vector3 firm, firmNew; float firmT, deepT;             // где герой только что твёрдо стоял
        // Сетка безопасности штаба: там подвалов нет, и если герой всё-таки оказался под землёй — ставим его туда, где он только что стоял.
        void Catch(float dt)
        {
            if (grounded && !inLift && oGny > 0.9f) { firmT -= dt; if (firmT <= 0f) { firmT = 0.4f; firm = firmNew; firmNew = p; } }
            if (p.y > -0.3f || !Site.AtBase) { deepT = 0f; return; }
            deepT += dt; if (p.y > -1.5f && deepT < 0.15f) return;
            deepT = 0f;
            float y0 = yaw, p0 = pitch; Place(firm, y0); pitch = p0;
        }

        void Respawn()
        {
            if (ArenaData.Teleports.Count > 0)
            {
                TeleDef t = ArenaData.Teleports[telePoint];
                Place(t.pos, t.yaw);
            }
            else Place(ArenaData.PlayerPos, ArenaData.PlayerYaw);
        }

        void BuildGrid()
        {
            ArenaBox[] src = ArenaData.Boxes;
            int n = src.Length;
            B = new float[n * 15];
            F = new int[n];
            var lists = new List<int>[GN * GN];
            for (int i = 0; i < lists.Length; i++) lists[i] = new List<int>();
            for (int i = 0; i < n; i++)
            {
                ArenaBox b = src[i];
                int o = i * 15;
                B[o] = b.c.x; B[o + 1] = b.c.y; B[o + 2] = b.c.z;
                B[o + 3] = b.ax.x; B[o + 4] = b.ax.y; B[o + 5] = b.ax.z;
                B[o + 6] = b.ay.x; B[o + 7] = b.ay.y; B[o + 8] = b.ay.z;
                B[o + 9] = b.az.x; B[o + 10] = b.az.y; B[o + 11] = b.az.z;
                B[o + 12] = b.half.x; B[o + 13] = b.half.y; B[o + 14] = b.half.z;
                F[i] = b.flags;
                if ((b.flags & ArenaData.NoPlayer) != 0) continue;
                float hx = B[o + 12], hy = B[o + 13], hz = B[o + 14];
                float ex = Mathf.Abs(B[o + 3]) * hx + Mathf.Abs(B[o + 6]) * hy + Mathf.Abs(B[o + 9]) * hz + 1.2f;
                float ez = Mathf.Abs(B[o + 5]) * hx + Mathf.Abs(B[o + 8]) * hy + Mathf.Abs(B[o + 11]) * hz + 1.2f;
                int x0 = Mathf.Max(0, Mathf.FloorToInt((B[o] - ex - G0) / CS)), x1 = Mathf.Min(GN - 1, Mathf.FloorToInt((B[o] + ex - G0) / CS));
                int z0 = Mathf.Max(0, Mathf.FloorToInt((B[o + 2] - ez - G0) / CS)), z1 = Mathf.Min(GN - 1, Mathf.FloorToInt((B[o + 2] + ez - G0) / CS));
                for (int z = z0; z <= z1; z++)
                    for (int x = x0; x <= x1; x++) lists[z * GN + x].Add(i);
            }
            cells = new int[GN * GN][];
            for (int i = 0; i < lists.Length; i++) cells[i] = lists[i].ToArray();
        }

        int[] CellList(float x, float z)
        {
            int cx = Mathf.FloorToInt((x - G0) / CS), cz = Mathf.FloorToInt((z - G0) / CS);
            if (cells == null || cx < 0 || cz < 0 || cx >= GN || cz >= GN) return Empty;
            return cells[cz * GN + cx];
        }

        // Выталкивает сферу из коробок и запоминает контакты.
        void CollideSphere(ref Vector3 c, float r)
        {
            for (int di = 0; di < Dynamic.Count; di++) CollideDynamic(ref c, r, Dynamic[di]);
            int[] list = CellList(c.x, c.z);
            for (int li = 0; li < list.Length; li++)
            {
                int idx = list[li], o = idx * 15;
                float dx = c.x - B[o], dy = c.y - B[o + 1], dz = c.z - B[o + 2];
                float lx = dx * B[o + 3] + dy * B[o + 4] + dz * B[o + 5];
                float ly = dx * B[o + 6] + dy * B[o + 7] + dz * B[o + 8];
                float lz = dx * B[o + 9] + dy * B[o + 10] + dz * B[o + 11];
                float hx = B[o + 12], hy = B[o + 13], hz = B[o + 14];
                float qx = lx < -hx ? -hx : lx > hx ? hx : lx, qy = ly < -hy ? -hy : ly > hy ? hy : ly, qz = lz < -hz ? -hz : lz > hz ? hz : lz;
                float ex = lx - qx, ey = ly - qy, ez = lz - qz, d2 = ex * ex + ey * ey + ez * ez;
                if (d2 > r * r) continue;
                float nx = 0f, ny = 0f, nz = 0f, pen;
                if (d2 > 1e-10f)
                {
                    float d = Mathf.Sqrt(d2);
                    pen = r - d; nx = ex / d; ny = ey / d; nz = ez / d;
                }
                else
                {
                    float px = hx - Mathf.Abs(lx), py = hy - Mathf.Abs(ly), pz = hz - Mathf.Abs(lz);
                    if (px <= py && px <= pz) { nx = lx < 0f ? -1f : 1f; pen = px + r; }
                    else if (py <= pz) { ny = ly < 0f ? -1f : 1f; pen = py + r; }
                    else { nz = lz < 0f ? -1f : 1f; pen = pz + r; }
                }
                float wx = nx * B[o + 3] + ny * B[o + 6] + nz * B[o + 9];
                float wy = nx * B[o + 4] + ny * B[o + 7] + nz * B[o + 10];
                float wz = nx * B[o + 5] + ny * B[o + 8] + nz * B[o + 11];
                c.x += wx * pen; c.y += wy * pen; c.z += wz * pen;
                oPush.x += wx * pen; oPush.z += wz * pen;
                if (wy > 0.7f)
                {
                    oGround = true;
                    if (wy > oGny) oGny = wy;
                }
                else if (wy < -0.5f) oCeil = true;
                else if (wy >= 0.35f) oLow = true;                    // кромка низкой вещи: ни пол, ни стена
                else if (Mathf.Abs(wy) < 0.35f)
                {
                    float l = Mathf.Sqrt(wx * wx + wz * wz);
                    if (l < 1e-6f) l = 1f;
                    oSide = true; oSnx = wx / l; oSnz = wz / l;
                    if ((F[idx] & ArenaData.NoWallRun) == 0) { oWall = true; oWnx = wx / l; oWnz = wz / l; }
                }
            }
        }

        // то же выталкивание для временной коробки (стена мага)
        void CollideDynamic(ref Vector3 c, float r, ArenaBox b)
        {
            Vector3 d = c - b.c;
            float lx = Vector3.Dot(d, b.ax), ly = Vector3.Dot(d, b.ay), lz = Vector3.Dot(d, b.az);
            float hx = b.half.x, hy = b.half.y, hz = b.half.z;
            float qx = Mathf.Clamp(lx, -hx, hx), qy = Mathf.Clamp(ly, -hy, hy), qz = Mathf.Clamp(lz, -hz, hz);
            float ex = lx - qx, ey = ly - qy, ez = lz - qz, d2 = ex * ex + ey * ey + ez * ez;
            if (d2 > r * r) return;
            float nx = 0f, ny = 0f, nz = 0f, pen;
            if (d2 > 1e-10f)
            {
                float dd = Mathf.Sqrt(d2);
                pen = r - dd; nx = ex / dd; ny = ey / dd; nz = ez / dd;
            }
            else
            {
                float px = hx - Mathf.Abs(lx), py = hy - Mathf.Abs(ly), pz = hz - Mathf.Abs(lz);
                if (px <= py && px <= pz) { nx = lx < 0f ? -1f : 1f; pen = px + r; }
                else if (py <= pz) { ny = ly < 0f ? -1f : 1f; pen = py + r; }
                else { nz = lz < 0f ? -1f : 1f; pen = pz + r; }
            }
            Vector3 w = b.ax * nx + b.ay * ny + b.az * nz;
            c += w * pen;
            oPush.x += w.x * pen; oPush.z += w.z * pen;
            if (w.y > 0.7f) { oGround = true; if (w.y > oGny) oGny = w.y; }
            else if (w.y < -0.5f) oCeil = true;
            else if (w.y >= 0.35f) oLow = true;
            else if (Mathf.Abs(w.y) < 0.35f)
            {
                float l = Mathf.Sqrt(w.x * w.x + w.z * w.z);
                if (l < 1e-6f) l = 1f;
                oSide = true; oSnx = w.x / l; oSnz = w.z / l;
                oWall = true; oWnx = w.x / l; oWnz = w.z / l;
            }
        }

        bool Overlaps(float x, float y, float z, float r)
        {
            int[] list = CellList(x, z);
            for (int li = 0; li < list.Length; li++)
            {
                int o = list[li] * 15;
                float dx = x - B[o], dy = y - B[o + 1], dz = z - B[o + 2];
                float lx = dx * B[o + 3] + dy * B[o + 4] + dz * B[o + 5], ly = dx * B[o + 6] + dy * B[o + 7] + dz * B[o + 8], lz = dx * B[o + 9] + dy * B[o + 10] + dz * B[o + 11];
                float hx = B[o + 12], hy = B[o + 13], hz = B[o + 14];
                float ex = lx - (lx < -hx ? -hx : lx > hx ? hx : lx), ey = ly - (ly < -hy ? -hy : ly > hy ? hy : ly), ez = lz - (lz < -hz ? -hz : lz > hz ? hz : lz);
                if (ex * ex + ey * ey + ez * ez < r * r) return true;
            }
            return false;
        }

        // Луч вниз из точки на длину len. Возвращает высоту попадания или -1e9; hitNy — наклон поверхности.
        float RayDown(float x, float y, float z, float len, out float hitNy)
        {
            hitNy = 0f;
            int[] list = CellList(x, z);
            float best = len + 1f, bny = 0f;
            for (int li = 0; li < list.Length; li++)
            {
                int o = list[li] * 15;
                float dx = x - B[o], dy = y - B[o + 1], dz = z - B[o + 2];
                float tmin = 0f, tmax = len, sg = 0f;
                int axis = -1;
                bool ok = true;
                for (int a = 0; a < 3; a++)
                {
                    float lo = dx * B[o + 3 + a * 3] + dy * B[o + 4 + a * 3] + dz * B[o + 5 + a * 3], ld = -B[o + 4 + a * 3], hh = B[o + 12 + a];
                    if (Mathf.Abs(ld) < 1e-7f)
                    {
                        if (lo < -hh || lo > hh) { ok = false; break; }
                    }
                    else
                    {
                        float t1 = (-hh - lo) / ld, t2 = (hh - lo) / ld, s = -1f;
                        if (t1 > t2) { float q = t1; t1 = t2; t2 = q; s = 1f; }
                        if (t1 > tmin) { tmin = t1; axis = a; sg = s; }
                        if (t2 < tmax) tmax = t2;
                        if (tmin > tmax) { ok = false; break; }
                    }
                }
                if (!ok || axis < 0) continue;
                if (tmin < best) { best = tmin; bny = sg * B[o + 4 + axis * 3]; }
            }
            if (best > len) return -1e9f;
            hitNy = bny;
            return y - best;
        }

        void Fire(Ev e) { events |= e; }

        // Один подшаг. Нажатия (jump, dash, slidePress) приходят только в первый подшаг кадра.
        void Sub(float mx, float mz, bool jump, bool dash, bool slidePress, bool slideHeld, bool enemyNear, float h)
        {
            float yr = yaw * Mathf.Deg2Rad;
            float fx = Mathf.Sin(yr), fz = Mathf.Cos(yr), rx = fz, rz = -fx;
            float wx = fx * mz + rx * mx, wz = fz * mz + rz * mx;
            float wl = Mathf.Sqrt(wx * wx + wz * wz);
            if (wl > 1f) { wx /= wl; wz /= wl; }
            float ul = Mathf.Sqrt(wx * wx + wz * wz);
            float ux = ul > 1e-6f ? wx / ul : fx, uz = ul > 1e-6f ? wz / ul : fz;     // куда жмём (или вперёд)

            // таймеры и стамина (пока в подкате — не восстанавливается)
            if (iframe > 0f) iframe -= h;
            if (!sliding) stamina = Mathf.Min(StaminaMax, stamina + Regen * h);
            slideRel += h;
            if (slamLandT > 0f) slamLandT -= h;
            if (!slideHeld) slideBlock = false;
            if (slamHold >= 0f)                                  // удар вниз с удержанием Ctrl 0.1 с после приземления — волна
            {
                if (!slideHeld) slamHold = -1f;
                else if ((slamHold += h) >= 0.1f) { slamHold = -1f; Fire(Ev.SlamWave); }
            }

            // рывок: 1 деление, только по горизонтали, гасит падение и отменяет подкат и удар вниз
            if (dash && stamina >= 1f)
            {
                stamina -= 1f; dashT = DashTime; iframe = IFrames; ddx = ux; ddz = uz;
                dashGround = grounded || coyote > 0f;
                sliding = false; slam = false; slamLandT = 0f; storedIF = 0f; clingT = 0f;
                Fire(Ev.Dash);
            }
            // Ctrl в воздухе — удар вниз
            if (slidePress && !grounded && coyote <= 0f && !slam)
            {
                slam = true; slamY = p.y; dashT = 0f; clinging = false; Fire(Ev.Slam);
            }
            // подкат: Ctrl на земле. Начатый во время рывка — «хранит» неуязвимость рывка
            if (slideHeld && !slideBlock && !sliding && (grounded || coyote > 0f) && !slam)
            {
                float sp = dashT > 0f ? DashV : Mathf.Sqrt(v.x * v.x + v.z * v.z);
                if (dashT > 0f) { sdx = ddx; sdz = ddz; storedIF = Mathf.Max(0f, iframe); dashT = 0f; }
                else { sdx = ux; sdz = uz; }
                slideV = Mathf.Min(SlideMax, Mathf.Max(SlideV, slidePress && slamLandT > 0f ? 0f : sp));   // подкат из удара вниз скорость не хранит
                sliding = true; slamLandT = 0f; slamHold = -1f;
                Fire(Ev.Slide);
            }
            if (sliding && !slideHeld)                           // отпустил Ctrl — подкат кончился; 3 кадра на «суперпрыжок»
            {
                sliding = false; slideRel = 0f; slideRelV = slideV; storedIF = 0f;
            }

            // прыжки
            if (dash || slidePress) tether = false;              // рывок и удар вниз отцепляют
            if (jump && tether)                                  // прыжок с цепи: отцепился и подпрыгнул, воздушные прыжки целы
            {
                tether = false; v.y = Mathf.Max(v.y, Jump * 0.9f); grounded = false; coyote = 0f; Fire(Ev.Jump);
            }
            else if (jump)
            {
                bool onGround = grounded || coyote > 0f;
                if (sliding)                                     // прыжок из подката: скорость подката сохраняется
                {
                    float sp = slideV; if (storedIF > 0f) sp = Mathf.Max(sp, DashV);
                    v.x = sdx * sp; v.z = sdz * sp; v.y = Jump * 0.92f;
                    sliding = false; storedIF = 0f; airSlide = true; grounded = false; coyote = 0f; Fire(Ev.SlideJump);
                }
                else if (dashT > 0f && dashGround && onGround)  // прыжок из рывка: летишь со скоростью рывка
                {
                    if (stamina >= 1f) { stamina -= 1f; v.x = ddx * DashV; v.z = ddz * DashV; airSlide = true; Fire(Ev.DashJump); }
                    else { v.x = ddx * Walk; v.z = ddz * Walk; Fire(Ev.Jump); }
                    v.y = Jump; dashT = 0f; grounded = false; coyote = 0f;
                }
                else if (slamLandT > 0f)                         // отскок после удара вниз
                {
                    float hb = slamStore ? BounceMax : Mathf.Min(BounceMax, Mathf.Max(JumpH, slamH + 0.25f * (BounceDef - slamH)));
                    v.y = Mathf.Sqrt(2f * Grav * hb); slamLandT = 0f; slamStore = false; slamHold = -1f;
                    grounded = false; coyote = 0f; Fire(Ev.Bounce);
                }
                else if (onGround)
                {
                    v.y = Jump; grounded = false; coyote = 0f;
                    if (slideRel < 3f / 60f && slideRelV > 0f)   // «суперпрыжок»: прыгнул в первые 3 кадра после конца подката
                    {
                        int k = Mathf.Min(2, Mathf.FloorToInt(slideRel * 60f));
                        float hs = Mathf.Sqrt(v.x * v.x + v.z * v.z);
                        float sp = Mathf.Min(SlideMax, Mathf.Max(hs, slideRelV) + Super[k]);
                        float dx = hs > 0.5f ? v.x / hs : sdx, dz = hs > 0.5f ? v.z / hs : sdz;
                        v.x = dx * sp; v.z = dz * sp; airSlide = true; slideRelV = 0f; Fire(Ev.SuperJump);
                    }
                    else Fire(Ev.Jump);
                }
                else if (wallJumps < WallJumps && WallNear())    // прыжок от стены
                {
                    float nx = nwx, nz = nwz, hs = Mathf.Sqrt(v.x * v.x + v.z * v.z), vn = v.x * nx + v.z * nz;
                    if (slam) { slam = false; slamStore = true; }             // удар вниз, отменённый прыжком от стены, «копит» отскок
                    if (airSlide && hs > Walk * 1.1f && vn < 0f)              // на скорости — отражаемся, скорость сохраняется
                    {
                        v.x -= 2f * vn * nx; v.z -= 2f * vn * nz; v.y = Jump * 0.6f;
                    }
                    else { v.x = nx * WjH; v.z = nz * WjH; v.y = WjV; }
                    wallJumps++; clingT = 0f; clinging = false; dashT = 0f; Fire(Ev.WallJump);
                }
                else if (enemyNear)                              // шаг от врага: как прыжок с земли, инерция по горизонтали сохраняется
                {
                    v.y = Jump; wallJumps = 0; airJumps = AirJumps; clingT = 0f; slam = false; dashT = 0f; Fire(Ev.EnemyStep);
                }
                else if (airJumps > 0)                           // прыжок в воздухе (тройной прыжок); отменяет удар вниз и рывок
                {
                    airJumps--; v.y = Jump; slam = false; clingT = 0f; clinging = false;
                    if (dashT > 0f) { dashT = 0f; v.x = ddx * Walk; v.z = ddz * Walk; }
                    Fire(Ev.AirJump);
                }
            }

            // скорость по состоянию
            if (dashT > 0f)
            {
                v.x = ddx * DashV; v.z = ddz * DashV; v.y = 0f; dashT -= h;
                if (dashT <= 0f) { v.x = ddx * Walk; v.z = ddz * Walk; }   // после рывка — обратно на скорость ходьбы
            }
            else if (tether)                                     // цепь тянет к точке: разгон вдоль цепи, боковая скорость гаснет медленно — можно раскачаться
            {
                Vector3 to = tetherPt - (p + Vector3.up * TetherUp);
                float d = to.magnitude;
                airSlide = true; clinging = false;
                if (d < TetherStop) v *= Mathf.Max(0f, 1f - 14f * h);              // долетел — висит
                else
                {
                    Vector3 n = to / d;
                    float vn = Vector3.Dot(v, n);
                    Vector3 side = v - n * vn;
                    float want = Mathf.Min(TetherV, 4f + (d - TetherStop) * 10f);
                    vn += Mathf.Clamp(want - vn, -220f * h, 170f * h);
                    side = side * Mathf.Max(0f, 1f - 1.8f * h) + new Vector3(wx, 0f, wz) * (34f * h);
                    if (side.magnitude > 15f) side = side.normalized * 15f;
                    v = n * vn + side;
                    if (v.y > 0.5f) { grounded = false; coyote = 0f; }
                }
            }
            else if (slam)
            {
                v.x = wx * SlamCtrl; v.z = wz * SlamCtrl; v.y = -SlamV;
            }
            else
            {
                if (sliding)
                {
                    if (slideV > SlideV) slideV -= (slideV - SlideV) * Mathf.Min(1f, SlideFr * h);
                    float side = mx * SlideSide;                 // влево-вправо можно чуть сместиться, но не повернуть
                    v.x = sdx * slideV + sdz * side; v.z = sdz * slideV - sdx * side;
                    if (storedIF > 0f) { storedIF -= h * 0.2f; iframe = Mathf.Max(iframe, storedIF); }
                }
                else if (grounded)
                {
                    float tx = wx * Walk, tz = wz * Walk, acc = (wl > 0.05f ? GAcc : Friction) * h;
                    float dx = tx - v.x, dz = tz - v.z, dl = Mathf.Sqrt(dx * dx + dz * dz);
                    if (dl <= acc) { v.x = tx; v.z = tz; } else { v.x += dx / dl * acc; v.z += dz / dl * acc; }
                }
                else if (wl > 0.05f)                             // в воздухе: рулишь почти как на земле, набранную скорость не теряешь
                {
                    float old = Mathf.Max(Walk, Mathf.Sqrt(v.x * v.x + v.z * v.z));
                    v.x += wx * AAcc * h; v.z += wz * AAcc * h;
                    float nw = Mathf.Sqrt(v.x * v.x + v.z * v.z);
                    if (nw > old) { v.x *= old / nw; v.z *= old / nw; }
                }
                v.y = Mathf.Max(-FallMax, v.y - Grav * h);
                // цепляние за стену: в воздухе, падаешь, жмёшь в стену
                float into = -(wx * wnx + wz * wnz);
                if (!grounded && onWall && v.y < 0f && into > 0.3f)
                {
                    if (!clinging) { clinging = true; Fire(Ev.Cling); }
                    clingT += h; v.y = -ClingFall(clingT);
                }
                else clinging = false;
                // грави-лифты
                inLift = false;
                for (int i = 0; i < ArenaData.Lifts.Count; i++)
                {
                    LiftDef L = ArenaData.Lifts[i];
                    float lx = p.x - L.pos.x, lz = p.z - L.pos.z;
                    if (p.y >= L.pos.y - 0.5f && p.y < L.top && Mathf.Sqrt(lx * lx + lz * lz) < L.radius + L.reach)
                    {
                        v.y += (L.speed - v.y) * Mathf.Min(1f, h * 9f);
                        wallJumps = 0; airJumps = AirJumps; clingT = 0f; inLift = true;
                        if (ul < 0.05f && p.y < L.top - 1.5f)      // никуда не жмёшь — луч держит, с разбега насквозь не пролетаешь
                        {
                            float lq = Mathf.Min(1f, h * 6f);
                            v.x += (-lx * 2.2f - v.x) * lq; v.z += (-lz * 2.2f - v.z) * lq;
                        }
                    }
                }
                // грави-трамплины: бросают по дуге (скорость задана в данных карты)
                if (padT > 0f) padT -= h;
                else
                {
                    for (int i = 0; i < ArenaData.Pads.Count; i++)
                    {
                        PadDef pd = ArenaData.Pads[i];
                        float px = p.x - pd.pos.x, pz = p.z - pd.pos.z;
                        if (Mathf.Abs(p.y - pd.pos.y) < 0.7f && Mathf.Sqrt(px * px + pz * pz) < pd.radius)
                        {
                            v = pd.velocity; grounded = false; coyote = 0f; wallJumps = 0; airJumps = AirJumps; padT = 0.5f;
                            sliding = false; slam = false; airSlide = true; Fire(Ev.Pad);
                        }
                    }
                }
            }
            float sh = Mathf.Sqrt(v.x * v.x + v.z * v.z);
            if (sh > MaxH) { v.x *= MaxH / sh; v.z *= MaxH / sh; }
            Vector3 old0 = p;
            p += v * h;

            // столкновения: три сферы, два прохода
            oGround = false; oCeil = false; oSide = false; oWall = false; oLow = false; oGny = 0f; oPush = Vector3.zero;
            for (int it = 0; it < 2; it++)
            {
                for (int k = 0; k < 3; k++)
                {
                    float cy = k == 0 ? R : k == 1 ? H * 0.5f : H - R;
                    Vector3 c = new Vector3(p.x, p.y + cy, p.z);
                    Vector3 before = c;
                    CollideSphere(ref c, R);
                    p += c - before;
                }
            }
            // зажало между полом и потолком (щель под наклонной плитой и т.п.): в щель не лезем — шаг отменяется
            if (oGround && oCeil && !SqueezedAt(old0))
            {
                // но прочь из щели — можно: если по горизонтали становится не теснее, шаг по полу разрешён
                float nx = old0.x + v.x * h, nz = old0.z + v.z * h;
                bool free = (v.x != 0f || v.z != 0f) && JamDepth(new Vector3(nx, old0.y + 0.01f, nz)) <= JamDepth(new Vector3(old0.x, old0.y + 0.01f, old0.z)) && !Overlaps(nx, old0.y + R + 0.05f, nz, R - 0.02f);
                p = free ? new Vector3(nx, old0.y, nz) : old0;
                if (!free) { v.x = 0f; v.z = 0f; }
                v.y = 0f; grounded = true; slam = false; coyote = Coyote;
                if (sliding) { sliding = false; slideBlock = true; }
                // застрял по-настоящему: четверть секунды жмёшь идти, а не идётся — вернуть туда, где ещё ходилось
                if (free) jam = 0f;
                else if (wl > 0.1f && (jam += h) > 0.25f && hasOk) { p = okPos; jam = 0f; }
                return;
            }
            jam = 0f;
            if (grounded && !oCeil && !oSide && (!hasOk2 || (p.x - okNext.x) * (p.x - okNext.x) + (p.z - okNext.z) * (p.z - okNext.z) > 0.36f)) { okPos = hasOk2 ? okNext : p; hasOk = true; okNext = p; hasOk2 = true; }
            bool was = grounded;
            if (oGround && v.y <= 0.01f)
            {
                if (!was)
                {
                    fallV = v.y;
                    if (slam)                                    // приземлился из удара вниз: окно для отскока
                    {
                        slam = false; slamH = Mathf.Max(0f, slamY - p.y); slamLandT = BounceWin;
                        slamHold = slideHeld ? 0f : -1f; slideBlock = slideHeld; Fire(Ev.SlamLand);
                    }
                    else Fire(Ev.Land);
                }
                v.y = 0f; grounded = true; wallJumps = 0; airJumps = AirJumps; clingT = 0f; clinging = false; coyote = Coyote; airSlide = false;
                if (slamLandT <= 0f) slamStore = false;
            }
            else
            {
                grounded = false;
                if (was && v.y <= 0.01f && (dashT <= 0f || dashGround))   // прилипание к земле на спусках (и в рывке по земле)
                {
                    float ny;
                    float gy = RayDown(p.x, p.y + 0.4f, p.z, 0.95f, out ny);
                    if (gy > -1e8f && ny > 0.7f) { p.y = gy; v.y = 0f; grounded = true; coyote = Coyote; }
                }
                if (!grounded)
                {
                    coyote -= h;
                    if (sliding && coyote <= 0f) { sliding = false; airSlide = true; }   // съехал с края — летишь с этой скоростью
                }
            }
            // стоишь на склоне — стоишь: без этого герой сползал по плите на 15 см в секунду
            if (was && grounded && oGround && !oSide && !oCeil && wl < 0.05f && !sliding && dashT <= 0f && Mathf.Abs(v.x) + Mathf.Abs(v.z) < 0.02f) p = old0;
            if (oCeil && v.y > 0f) v.y = 0f;
            if (oSide)
            {
                float vn = v.x * oSnx + v.z * oSnz;
                if (vn < 0f) { v.x -= oSnx * vn; v.z -= oSnz * vn; }
                if (sliding && sdx * oSnx + sdz * oSnz < -0.6f) { sliding = false; slideBlock = true; }   // подкат в стену — конец
            }
            onWall = oSide && !grounded;
            if (oSide) { wnx = oSnx; wnz = oSnz; }

            // шаг на бордюр/ступеньку до 0.55 м: упёрлись в стенку, а впереди по ходу есть низкая опора
            float mvx = sliding ? sdx : ux, mvz = sliding ? sdz : uz;
            if (grounded && (oSide || oLow) && (wl > 0.1f || sliding))
                for (int i = 0; i < 7; i++)                      // пробуем дальше и ближе: опора бывает узкой — труба, порог, балка
                {
                    float d = R + 0.18f - i * 0.065f, ax = p.x + mvx * d, az = p.z + mvz * d;
                    float ny;
                    float gy = RayDown(ax, p.y + 0.62f, az, 0.6f, out ny);
                    if (gy > p.y + 0.04f && ny > 0.7f && !Overlaps(ax, gy + R + 0.06f, az, R - 0.05f) && !Overlaps(ax, gy + H - R, az, R - 0.05f))
                    {
                        stepUp += gy + 0.02f - p.y;
                        p.y = gy + 0.02f; p.x += mvx * (d - 0.12f); p.z += mvz * (d - 0.12f); Fire(Ev.Step);
                        break;
                    }
                }
            if (p.y < KillY) dead = true;
        }

        // Есть ли рядом стена для прыжка от неё: сфера чуть шире героя на уровне пояса. Нормаль — в nwx/nwz.
        bool WallNear()
        {
            bool g0 = oGround, c0 = oCeil, s0 = oSide, w0 = oWall;
            float gny0 = oGny, snx0 = oSnx, snz0 = oSnz, wnx0 = oWnx, wnz0 = oWnz;
            Vector3 push0 = oPush;
            oSide = false; oPush = Vector3.zero;
            for (int k = 0; k < 2; k++)
            {
                Vector3 c = new Vector3(p.x, p.y + (k == 0 ? 0.7f : 1.3f), p.z);
                CollideSphere(ref c, R + 0.55f);
            }
            bool res = oSide;
            if (res)
            {
                float l = Mathf.Sqrt(oPush.x * oPush.x + oPush.z * oPush.z);
                if (l > 1e-4f) { nwx = oPush.x / l; nwz = oPush.z / l; } else { nwx = oSnx; nwz = oSnz; }
            }
            oGround = g0; oCeil = c0; oSide = s0; oWall = w0;
            oGny = gny0; oSnx = snx0; oSnz = snz0; oWnx = wnx0; oWnz = wnz0; oPush = push0;
            return res;
        }

        // Зажат ли герой в этой точке между полом и потолком (например, оказался внутри препятствия).
        bool SqueezedAt(Vector3 q)
        {
            bool g0 = oGround, c0 = oCeil, s0 = oSide, w0 = oWall;
            float gny0 = oGny, snx0 = oSnx, snz0 = oSnz, wnx0 = oWnx, wnz0 = oWnz;
            Vector3 push0 = oPush;
            oGround = false; oCeil = false; oGny = 0f;
            for (int k = 0; k < 3; k++)
            {
                float cy = k == 0 ? R : k == 1 ? H * 0.5f : H - R;
                Vector3 c = new Vector3(q.x, q.y + cy, q.z);
                CollideSphere(ref c, R);
            }
            bool res = oGround && oCeil;
            oGround = g0; oCeil = c0; oSide = s0; oWall = w0;
            oGny = gny0; oSnx = snx0; oSnz = snz0; oWnx = wnx0; oWnz = wnz0; oPush = push0;
            return res;
        }

        float jam;
        Vector3 okPos, okNext;
        bool hasOk, hasOk2;

        // Насколько глубоко верх и середина героя сидят в препятствиях в этой точке.
        float JamDepth(Vector3 q)
        {
            bool g0 = oGround, c0 = oCeil, s0 = oSide, w0 = oWall;
            float gny0 = oGny, snx0 = oSnx, snz0 = oSnz, wnx0 = oWnx, wnz0 = oWnz, d = 0f;
            Vector3 push0 = oPush;
            for (int k = 1; k < 3; k++)
            {
                oPush = Vector3.zero;
                Vector3 c = new Vector3(q.x, q.y + (k == 1 ? H * 0.5f : H - R), q.z);
                CollideSphere(ref c, R);
                d += oPush.magnitude;
            }
            oGround = g0; oCeil = c0; oSide = s0; oWall = w0;
            oGny = gny0; oSnx = snx0; oSnz = snz0; oWnx = wnx0; oWnz = wnz0; oPush = push0;
            return d;
        }

        // Рядом враг, от которого можно оттолкнуться в воздухе (шаг от врага).
        bool EnemyNear()
        {
            for (int i = 0; i < Enemy.All.Count; i++)
            {
                Enemy e = Enemy.All[i];
                if (e == null || e.dead) continue;
                Vector3 ep = e.transform.position;
                float dx = ep.x - p.x, dz = ep.z - p.z;
                if (dx * dx + dz * dz > (e.radius + 1.6f) * (e.radius + 1.6f)) continue;
                if (p.y > ep.y + e.height + 0.6f || p.y + H < ep.y - 0.3f) continue;
                return true;
            }
            return false;
        }

        void Step(float mx, float mz, bool jump, bool dash, bool slideHeld, float dt)
        {
            events = Ev.None; stepUp = 0f;
            bool press = slideHeld && !ctrlWas; ctrlWas = slideHeld;
            bool enemy = jump && !grounded && EnemyNear();
            // шагов тем больше, чем выше скорость; рывок и удар вниз учитываем заранее, чтобы не влететь внутрь тонкой плиты
            float sp = Mathf.Max(v.magnitude, (dash || dashT > 0f) ? DashV : 0f, tether ? TetherV : 0f, (slam || (press && !grounded)) ? SlamV : 0f);
            int n = Mathf.Max(1, Mathf.Min(16, Mathf.CeilToInt(Mathf.Max(dt / 0.0167f, (sp + 8f) * dt / 0.2f))));
            for (int i = 0; i < n; i++)
                Sub(mx, mz, i == 0 && jump, i == 0 && dash, i == 0 && press, slideHeld, i == 0 && enemy, dt / n);
        }

        void Update()
        {
            if (Battle.Paused) return;
            if (Cursor.lockState != CursorLockMode.Locked && Inp.MouseDown(0)) Lock(true);
            if (Cursor.lockState == CursorLockMode.Locked && !HeroGuns.Wheel)         // открыто колесо оружия — палец выбирает, а не смотрит
            {
                Vector2 md = Inp.MouseDelta() * (sensitivity * (1f - 0.42f * zoom));
                yaw += md.x;
                pitch = Mathf.Clamp(pitch - md.y, -85f, 85f);
            }
            if (Inp.Test(K.V)) { fly = !fly; v = Vector3.zero; tether = false; }
            else if (fly && !GameMenu.TestKeys) { fly = false; v = Vector3.zero; }
            if (Inp.Test(K.R)) Respawn();
            if (Inp.Test(K.F4) && ArenaData.Teleports.Count > 0)
            {
                telePoint = (telePoint + 1) % ArenaData.Teleports.Count;
                Respawn();
            }

            float mx = Axis(K.D, K.A), mz = Axis(K.W, K.S);
            if (Frozen) { mx = 0f; mz = 0f; }
            float ml = Mathf.Sqrt(mx * mx + mz * mz);
            if (ml > 1f) { mx /= ml; mz /= ml; }
            float dt = Mathf.Min(0.05f, Mathf.Max(0.0005f, Time.deltaTime));

            if (fly)
            {
                Quaternion look = Quaternion.Euler(pitch, yaw, 0f);
                Vector3 dir = look * new Vector3(mx, 0f, mz) + Vector3.up * Axis(K.E, K.Q);
                p += dir * (flySpeed * (Inp.Held(K.Shift) ? 3f : 1f) * dt);
                grounded = false; events = Ev.None;
            }
            else
            {
                Step(mx, mz, !Frozen && Inp.Down(K.Space), !Frozen && Inp.Down(K.Shift), !Frozen && Inp.Held(K.Ctrl), dt);
                if (dead) Respawn(); else Catch(dt);
            }
            Feel(mx, dt);
            Apply();
        }

        // Камера и звук: подкат опускает взгляд, скорость расширяет обзор, рывок — толчок, удар вниз — тряска и грохот.
        float stepD;
        void Feel(float mx, float dt)
        {
            HeroHealth hh = HeroHealth.Instance;
            if ((events & (Ev.Jump | Ev.AirJump | Ev.WallJump | Ev.EnemyStep | Ev.DashJump | Ev.Bounce | Ev.SuperJump)) != 0) Snd.Play("jump", (events & (Ev.Bounce | Ev.SuperJump)) != 0 ? 1.6f : 1f, (events & Ev.AirJump) != 0 ? 1.25f : 1f);
            if ((events & Ev.Dash) != 0) { kick = 1f; Snd.Play("dash", 1f, Random.Range(0.95f, 1.05f)); }
            if ((events & Ev.DashJump) != 0) kick = 1f;
            if ((events & Ev.Bounce) != 0) kick = 0.7f;
            if ((events & Ev.SuperJump) != 0) kick = 0.8f;
            if ((events & Ev.Slam) != 0) Snd.Play("slamfall");
            if ((events & Ev.Pad) != 0) Snd.Play("dash", 1f, 0.7f);
            if (grounded && !sliding && Speed > 2f) { stepD += Speed * dt; if (stepD > 2.6f) { stepD = 0f; Snd.Play("step", 0.9f, Random.Range(0.9f, 1.1f)); } } else stepD = 1.6f;
            Snd.Loop("l_slide", sliding && grounded ? Mathf.Clamp(Speed / 16f, 0.4f, 1f) : 0f, Mathf.Clamp(Speed / 14f, 0.7f, 1.6f));
            Snd.Loop("l_wind", Mathf.Clamp01((v.magnitude - 13f) / 26f), 0.8f + v.magnitude / 60f);
            Snd.Loop("l_amb", 0.8f);
            if ((events & Ev.SlamLand) != 0)
            {
                dip = 0.45f;
                if (hh != null) hh.AddShake(Mathf.Clamp(0.25f + slamH * 0.02f, 0.25f, 0.7f));
            }
            else if ((events & Ev.Land) != 0)
            {
                dip = Mathf.Min(0.28f, Mathf.Max(0f, -fallV - 6f) * 0.014f);     // приземление: камера чуть проседает
                Snd.Play("land", Mathf.Clamp(-fallV / 16f, 0.4f, 1.5f));
            }
            dip += (0f - dip) * Mathf.Min(1f, dt * 9f);
            kick = Mathf.Max(0f, kick - dt * 5f);

            // ступенька: камера догоняет плавно, а не прыгает
            stepLag = Mathf.Max(-0.6f, stepLag - stepUp); stepUp = 0f;
            stepLag += (0f - stepLag) * Mathf.Min(1f, dt * 14f);

            // высота глаз: в подкате ниже
            float wantEye = sliding ? EyeSlide : Eye;
            eyeOff += (wantEye - eyeOff) * Mathf.Min(1f, dt * 16f);

            // крен: чуть в сторону шага, от стены при цеплянии, в подкате — наклон
            float wantRoll = -mx * 1.6f;
            if (clinging)
            {
                float yr = yaw * Mathf.Deg2Rad;
                float side = Mathf.Cos(yr) * wnx - Mathf.Sin(yr) * wnz;          // стена слева → наклон вправо
                wantRoll = -side * 7f;
            }
            if (sliding) wantRoll += 2.5f;
            roll += (wantRoll - roll) * Mathf.Min(1f, dt * 9f);

            // обзор шире на скорости и рывком
            float wantFov = fieldOfView + Mathf.Clamp((Speed - Walk) * 0.5f, 0f, 14f) + kick * 8f;
            fov += (wantFov - fov) * Mathf.Min(1f, dt * 10f);
        }

        void Apply()
        {
            transform.SetPositionAndRotation(p, Quaternion.Euler(0f, yaw, 0f));
            if (cam != null)
            {
                cam.localPosition = new Vector3(0f, (fly ? Eye : eyeOff + stepLag) - dip, 0f);
                cam.localRotation = Quaternion.Euler(pitch, 0f, roll);
            }
            if (camComp != null && fov > 1f) camComp.fieldOfView = zoom > 0.002f ? 2f * Mathf.Rad2Deg * Mathf.Atan(Mathf.Tan(fov * 0.5f * Mathf.Deg2Rad) * (1f - 0.42f * zoom)) : fov;
        }
    }
}
