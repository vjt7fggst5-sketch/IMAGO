using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Герой от первого лица (костюм 1, «Иконоборец»). Два скелета из одной модели Resources/Hero:
    /// • руки и миниганы — на камере, со своим углом обзора (не растягиваются на скорости и не тонут в стенах);
    /// • тело — торс и ноги под камерой: видно, если посмотреть вниз; бежит, прыгает, едет в подкате.
    /// Позы рук (каждый палец) лежат в модели таблицами P_* — выгружаются из Python (unity_export/hero_fp.py),
    /// здесь они только смешиваются: по движению, по оружию и отдельно по каждой руке (цепь, рукоять).
    /// </summary>
    [DefaultExecutionOrder(60)]
    public class HeroView : MonoBehaviour
    {
        public static HeroView Instance;
        /// <summary>Спрятать руки и тело (главное меню).</summary>
        public static bool Hidden;
        public Transform cam;
        [Tooltip("Угол обзора для рук и миниганов.")] public float viewFov = 65f;
        [Tooltip("Рост тела относительно модели (глаза 1.62 м в игре, 1.80 м у модели).")] public float bodyScale = 0.9f;

        // чем управляют цепь и оружие
        /// <summary>0 — рука как обычно, 1 — вытянута к цели (цепь вылетает); [0] левая, [1] правая.</summary>
        public readonly float[] aim = new float[2];
        /// <summary>0..1 — рука тянет цепь (согнута, кулак).</summary>
        public readonly float[] pull = new float[2];
        /// <summary>Чем занята правая рука: пусто — ничем, grip — пистолет, long — дробовик, saw — дисковая, can — плазменная пушка.</summary>
        public string hold;
        /// <summary>Левая рука держит оружие снизу.</summary>
        public bool twoHands;
        /// <summary>Левая рука дёргает цевьё, 0..1.</summary>
        public float pump;
        /// <summary>Отдача (м назад, градусы вверх и вбок) и насколько оружие опущено (смена).</summary>
        public float kickZ, kickR, kickY, drop;
        /// <summary>Миниганы рисует HeroGunView (Жернова, Рой) — свои спрятать.</summary>
        public bool ownGuns;
        /// <summary>Хват: где в осях правой кисти лежит оружие.</summary>
        public struct Grip { public Vector3 pos; public Quaternion rot; public float scale; }
        readonly System.Collections.Generic.Dictionary<string, Quaternion[]> holdPose = new System.Collections.Generic.Dictionary<string, Quaternion[]>();
        readonly System.Collections.Generic.Dictionary<string, Grip> grips = new System.Collections.Generic.Dictionary<string, Grip>();
        static readonly string[] HoldNames = { "grip", "long", "longb", "saw", "can" };
        string held;
        public float Fold { get { return fold; } }
        /// <summary>Миниганы развёрнуты вперёд.</summary>
        public bool gunsOut = true;
        /// <summary>Стреляют миниганы: кулаки сжаты, стволы дёргает.</summary>
        public bool bracing;
        /// <summary>Сброс жара: ладони вперёд, пока больше нуля.</summary>
        public float ventT;
        /// <summary>Угол поворота стволов (градусы) и нагрев 0..1.</summary>
        public float spin, heat;
        public bool Ready { get { return arms != null; } }
        /// <summary>Что сейчас стоит и движется под камерой: нужно двойнику в зеркале (Mirror).</summary>
        public ImagoRig ArmsRig { get { return arms; } }
        public ImagoRig BodyRig { get { return body; } }
        public Transform BodyRoot { get { return bodyRoot; } }
        public int ArmSide(int bone) { return armSide[bone]; }
        public float GripR { get { return gripR; } }
        public float GripL { get { return gripL; } }

        static readonly string[] BaseNames = { "idle", "runL", "runR", "air", "fall", "dash", "slide", "plunge", "impact", "cling", "brace", "vent" };
        const int Idle = 0, RunL = 1, RunR = 2, Air = 3, Fall = 4, Dash = 5, Slide = 6, Plunge = 7, Impact = 8, Cling = 9, Brace = 10, Vent = 11;
        static readonly float[] BaseRate = { 9f, 14f, 14f, 9f, 6f, 26f, 15f, 18f, 24f, 14f, 13f, 20f };
        static readonly string[] BodyNames = { "stance", "run", "air", "dash", "slide", "plunge", "impact" };
        const int BStance = 0, BRun = 1, BAir = 2, BDash = 3, BSlide = 4, BPlunge = 5, BImpact = 6;
        static readonly Vector3 GunOffset = new Vector3(0.045f, -0.015f, 0.13f);
        const float FoldAngle = -205f, FoldTime = 0.55f;
        const float BodyBack = 0.26f;        // глаза впереди шеи: грудь не лезет в камеру и не ездит, когда опускаешь взгляд

        HeroMotor motor;
        Camera camComp;
        ImagoModel model;
        ImagoRig arms, body;
        Transform armsRoot, bodyRoot;
        Material steelView;
        Quaternion[][] basePose;
        Quaternion[] aimPose, pullPose, mix;
        readonly float[] baseW = new float[BaseNames.Length], bodyW = new float[BodyNames.Length];
        PoseClip[] bodyClips;
        int[] armSide;                       // 0 — левая рука, 1 — правая, -1 — не рука
        int iGunL, iGunR, iSpinL, iSpinR, iNeck, iChest, iForeL, iForeR, iHandR;
        readonly System.Collections.Generic.List<GameObject> gunParts = new System.Collections.Generic.List<GameObject>();
        Vector3 eye, launchL, launchR, muzzle, gunRestL, gunRestR;
        float runPhase, fold = 1f, legYaw, impactT, gripR, gripL, sparkT;
        Vector3 swayPos, swayVel, lagRot;
        float lastYaw, lastPitch;
        static readonly int HeatId = Shader.PropertyToID("_Heat"), VmId = Shader.PropertyToID("_ImagoVmScale");

        void Awake() { Instance = this; }

        void Start()
        {
            motor = GetComponent<HeroMotor>();
            if (cam == null && Camera.main != null) cam = Camera.main.transform;
            if (cam == null) return;
            camComp = cam.GetComponent<Camera>();
            model = ImagoModel.Load("Hero/hero_model");
            if (model == null) return;
            var bank = ClipBank.Load("Hero/hero_clips");
            bodyClips = new PoseClip[BodyNames.Length];
            for (int i = 0; i < BodyNames.Length; i++) bodyClips[i] = ClipBank.Get(bank, BodyNames[i]);

            eye = model.TableV3("EYE", new Vector3(0f, 1.8f, 0.07f));
            launchL = model.TableV3("LAUNCH_L", Vector3.zero);
            launchR = model.TableV3("LAUNCH_R", Vector3.zero);
            muzzle = model.TableV3("MUZZLE", new Vector3(0f, 0f, 0.318f));

            Texture2D texBody = LoadTex("Hero/hero_body"), texArm = LoadTex("Hero/hero_arm"), texSteel = LoadTex("Hero/hero_steel");
            steelView = Mat("IMAGO_HeroSteelFP", texSteel, 1f, true);
            var viewMats = new[] { Mat("IMAGO_HeroArmorFP", texBody, 0.35f, true), Mat("IMAGO_HeroArmFP", texArm, 0.16f, true), GlowMat(true), steelView };
            var bodyMats = new[] { Mat("IMAGO_HeroArmor", texBody, 0.35f, false), null, GlowMat(false), null };

            armsRoot = new GameObject("Hero arms").transform;
            armsRoot.SetParent(cam, false);
            arms = model.Build(armsRoot, viewMats, Vector3.one * 6f);
            Keep(arms, "ArmL_", "ArmR_", "Guns_");
            bodyRoot = new GameObject("Hero body").transform;
            bodyRoot.SetParent(transform.parent, false);
            bodyRoot.localScale = Vector3.one * bodyScale;
            body = model.Build(bodyRoot, bodyMats, Vector3.one * 6f);
            Keep(body, "Body_", "Body_", "Body_");

            int nb = model.boneNames.Length;
            mix = new Quaternion[nb];
            basePose = new Quaternion[BaseNames.Length][];
            for (int i = 0; i < BaseNames.Length; i++) basePose[i] = Pose("P_" + BaseNames[i], nb);
            aimPose = Pose("P_aim", nb); pullPose = Pose("P_pull", nb);
            foreach (string h in HoldNames)
            {
                holdPose[h] = Pose("P_" + h, nb);
                float[] t = model.Table("H_" + h);
                if (t != null && t.Length >= 8) grips[h] = new Grip { pos = new Vector3(t[0], t[1], t[2]), rot = new Quaternion(t[3], t[4], t[5], t[6]), scale = t[7] };
                else Debug.LogWarning("IMAGO: в модели героя нет хвата H_" + h);
            }
            foreach (var kv in arms.partObjects) if (kv.Key.StartsWith("Guns_")) gunParts.Add(kv.Value.gameObject);
            armSide = new int[nb];
            for (int i = 0; i < nb; i++)
            {
                string n = model.boneNames[i];
                bool other = n.StartsWith("Gun") || n.StartsWith("Thigh") || n.StartsWith("Shin") || n.StartsWith("Foot");
                armSide[i] = other ? -1 : n.EndsWith("_L") ? 0 : n.EndsWith("_R") ? 1 : -1;
            }
            iGunL = model.BoneIndex("Gun_L"); iGunR = model.BoneIndex("Gun_R");
            iSpinL = model.BoneIndex("GunSpin_L"); iSpinR = model.BoneIndex("GunSpin_R");
            iNeck = model.BoneIndex("Neck"); iChest = model.BoneIndex("Chest");
            iForeL = model.BoneIndex("ForeArm_L"); iForeR = model.BoneIndex("ForeArm_R"); iHandR = model.BoneIndex("Hand_R");
            gunRestL = arms.bones[iGunL].localPosition + new Vector3(-GunOffset.x, GunOffset.y, GunOffset.z);   // слева у Unity — минус X
            gunRestR = arms.bones[iGunR].localPosition + GunOffset;
            baseW[Idle] = 1f; bodyW[BStance] = 1f;
            fold = gunsOut ? 0f : 1f;
            if (motor != null) { lastYaw = motor.Yaw; lastPitch = motor.Pitch; }
        }

        static void Keep(ImagoRig rig, string a, string b, string c)
        {
            foreach (var kv in rig.partObjects)
                kv.Value.gameObject.SetActive(kv.Key.StartsWith(a) || kv.Key.StartsWith(b) || kv.Key.StartsWith(c));
        }

        Quaternion[] Pose(string key, int nb)
        {
            var q = new Quaternion[nb];
            float[] t = model.Table(key);
            for (int i = 0; i < nb; i++)
                q[i] = t != null && t.Length >= nb * 4 ? new Quaternion(t[i * 4], t[i * 4 + 1], t[i * 4 + 2], t[i * 4 + 3]) : Quaternion.identity;
            if (t == null) Debug.LogWarning("IMAGO: в модели героя нет позы " + key);
            return q;
        }

        static readonly System.Collections.Generic.Dictionary<string, Texture2D> loaded = new System.Collections.Generic.Dictionary<string, Texture2D>();

        /// <summary>Текстура со сглаживанием: у рук вблизи много мелкой фактуры, без уменьшенных копий она рябит.</summary>
        public static Texture2D LoadTex(string path)
        {
            Texture2D had;
            if (loaded.TryGetValue(path, out had) && had != null) return had;          // одна картинка на всех: руки, запасная броня в доке, двойник в зеркале
            var ta = Resources.Load<TextAsset>(path);
            if (ta == null) { Debug.LogError("IMAGO: не найдена текстура Resources/" + path + ".bytes"); return Texture2D.whiteTexture; }
            var t = new Texture2D(2, 2, TextureFormat.RGBA32, true, false);
            t.LoadImage(ta.bytes, false);
            t.name = path; t.filterMode = FilterMode.Trilinear; t.wrapMode = TextureWrapMode.Clamp; t.anisoLevel = 4;
            loaded[path] = t;
            return t;
        }

        public static Material Mat(string name, Texture tex, float spec, bool firstPerson)
        {
            Shader sh = Shader.Find("IMAGO/Hero");
            if (sh == null) { Debug.LogError("IMAGO: не найден шейдер IMAGO/Hero"); sh = ImagoModel.MarbleShader(); }
            var m = new Material(sh) { name = name };
            if (firstPerson) m.renderQueue = 1990;               // руки ближе всего — рисуются первыми
            m.SetTexture("_MainTex", tex);
            m.SetColor("_Color", Color.white);
            m.SetFloat("_RealtimeLight", 1f); m.SetFloat("_LightMix", 0.5f); m.SetFloat("_FlatLevel", 0.78f);
            m.SetFloat("_EmissionStrength", 0f); m.SetFloat("_Spec", spec); m.SetFloat("_Heat", 0f);
            m.SetFloat("_ViewModel", firstPerson ? 1f : 0f); m.SetFloat("_ClipZ", 0f); m.SetFloat("_Wave", 0f);
            return m;
        }

        static Material GlowMat(bool firstPerson)
        {
            var m = Mat("IMAGO_HeroGlow", ImagoModel.White, 0f, firstPerson);
            m.SetFloat("_RealtimeLight", 0f);
            m.SetColor("_Color", new Color(1f, 0.24f, 0.13f, 1f));
            return m;
        }

        // ------------------------------------------------------------ точки для цепи и стрельбы

        float VmFactor()
        {
            float main = camComp != null ? camComp.fieldOfView : 90f;
            return Mathf.Tan(main * 0.5f * Mathf.Deg2Rad) / Mathf.Tan(viewFov * 0.5f * Mathf.Deg2Rad);
        }

        /// <summary>Точка на руках/миниганах → точка мира, которая на экране видна там же (у рук свой угол обзора).</summary>
        public Vector3 ViewToWorld(Vector3 onRig)
        {
            Vector3 v = cam.InverseTransformPoint(onRig);
            float f = VmFactor();
            return cam.TransformPoint(new Vector3(v.x * f, v.y * f, v.z));
        }

        /// <summary>Жерло цепи под запястьем: 0 — левая рука, 1 — правая.</summary>
        public Vector3 Launch(int side)
        {
            if (!Ready) return cam != null ? cam.position + cam.forward * 0.4f : transform.position;
            return ViewToWorld(arms.bones[side == 0 ? iForeL : iForeR].TransformPoint(side == 0 ? launchL : launchR));
        }

        /// <summary>Дула минигана: 0 — левый, 1 — правый.</summary>
        public Vector3 Muzzle(int side)
        {
            if (!Ready) return cam != null ? cam.position + cam.forward * 0.4f : transform.position;
            return ViewToWorld(arms.bones[side == 0 ? iSpinL : iSpinR].TransformPoint(muzzle));
        }

        /// <summary>Где лежит оружие в правой кисти при текущем хвате.</summary>
        public bool GripAt(out Grip g) { g = new Grip(); return held != null && grips.TryGetValue(held, out g); }
        /// <summary>Кость минигана: 0 — левый, 1 — правый (к ней крепятся Жернова и Рой).</summary>
        public Transform GunBone(int side) { return Ready ? arms.bones[side == 0 ? iGunL : iGunR] : null; }
        /// <summary>Дуло минигана на расстоянии z от оси вращения.</summary>
        public Vector3 Muzzle(int side, float z) { return Ready ? ViewToWorld(arms.bones[side == 0 ? iSpinL : iSpinR].TransformPoint(new Vector3(0f, 0f, z))) : cam.position + cam.forward * 0.4f; }

        /// <summary>Правая кисть — к ней крепится оружие.</summary>
        public Transform RightHand { get { return Ready ? arms.bones[iHandR] : null; } }

        // ------------------------------------------------------------ каждый кадр

        static float Approach(float a, float b, float rate, float dt) { return a + (b - a) * Mathf.Min(1f, rate * dt); }

        void LateUpdate()
        {
            if (arms == null || motor == null) return;
            if (armsRoot.gameObject.activeSelf == Hidden) armsRoot.gameObject.SetActive(!Hidden);
            if (Hidden) { if (bodyRoot.gameObject.activeSelf) bodyRoot.gameObject.SetActive(false); return; }
            float dt = Mathf.Min(0.05f, Time.deltaTime);
            var ev = motor.Events;
            Vector3 vel = motor.Velocity;
            bool ground = motor.Grounded;
            float run = ground && !motor.Sliding ? Mathf.Clamp01(motor.Speed / 8.5f) : 0f;
            runPhase += dt / 0.62f * Mathf.Lerp(0.6f, 1f, run) * (run > 0.02f ? 1f : 0f);
            if ((ev & HeroMotor.Ev.SlamLand) != 0) { impactT = 0.38f; swayVel += Vector3.down * 1.6f; Landing(); }
            else if ((ev & HeroMotor.Ev.Land) != 0) swayVel += Vector3.down * 0.7f;
            if ((ev & (HeroMotor.Ev.Jump | HeroMotor.Ev.AirJump | HeroMotor.Ev.WallJump | HeroMotor.Ev.EnemyStep)) != 0) swayVel += Vector3.down * 0.45f;
            impactT -= dt; ventT -= dt;

            Arms(dt, run, ground, vel);
            Guns(dt);
            PlaceArms(dt, run, vel);
            Body(dt, run, ground, vel);
            SlideSparks(dt);
            Shader.SetGlobalFloat(VmId, VmFactor());
        }

        void Arms(float dt, float run, bool ground, Vector3 vel)
        {
            // что делает тело → какая поза рук главная
            int main = Idle;
            if (ventT > 0f) main = Vent;
            else if (impactT > 0f) main = Impact;
            else if (motor.Slamming) main = Plunge;
            else if (motor.DashActive) main = Dash;
            else if (motor.Sliding) main = Slide;
            else if (motor.Clinging) main = Cling;
            else if (bracing) main = Brace;
            else if (!ground) main = vel.y < -9f ? Fall : Air;
            float swing = Mathf.Sin(runPhase * Mathf.PI * 2f);
            float runW = main == Idle ? run * 0.92f : 0f;
            for (int i = 0; i < baseW.Length; i++)
            {
                float t = i == main ? 1f : 0f;
                if (main == Idle)
                {
                    if (i == Idle) t = 1f - runW;
                    else if (i == RunL) t = runW * (0.5f + 0.5f * swing);
                    else if (i == RunR) t = runW * (0.5f - 0.5f * swing);
                }
                baseW[i] = Approach(baseW[i], t, BaseRate[i], dt);
            }
            Blend(basePose, baseW, mix);

            // отдельные руки: цепь и рукоять оружия
            if (hold != null && holdPose.ContainsKey(hold)) held = hold;
            gripR = Approach(gripR, hold != null ? 1f : 0f, 14f, dt);
            gripL = Approach(gripL, hold != null && twoHands ? 1f : 0f, 14f, dt);
            Quaternion[] hp = held != null ? holdPose[held] : null, hb = held == "long" ? holdPose["longb"] : null;
            for (int b = 0; b < mix.Length; b++)
            {
                int s = armSide[b];
                if (s < 0) continue;
                Quaternion q = mix[b];
                float gw = s == 1 ? gripR : gripL;
                if (hp != null && gw > 0.001f) q = Quaternion.Slerp(q, hb != null && pump > 0.001f ? Quaternion.Slerp(hp[b], hb[b], pump) : hp[b], gw);
                if (aim[s] > 0.001f) q = Quaternion.Slerp(q, aimPose[b], Mathf.Clamp01(aim[s]));
                if (pull[s] > 0.001f) q = Quaternion.Slerp(q, pullPose[b], Mathf.Clamp01(pull[s]));
                arms.bones[b].localRotation = q;
            }
        }

        // смесь поз по весам: по очереди подмешиваем каждую
        static void Blend(Quaternion[][] poses, float[] w, Quaternion[] res)
        {
            float sum = 0f;
            for (int i = 0; i < poses.Length; i++)
            {
                if (w[i] < 0.001f) continue;
                sum += w[i];
                float k = w[i] / sum;
                Quaternion[] p = poses[i];
                for (int b = 0; b < res.Length; b++) res[b] = k >= 0.999f ? p[b] : Quaternion.Slerp(res[b], p[b], k);
            }
        }

        void Guns(float dt)
        {
            fold = Mathf.MoveTowards(fold, gunsOut ? 0f : 1f, dt / FoldTime);
            float f = fold * fold * (3f - 2f * fold);
            float jx = bracing ? Random.Range(-0.35f, 0.35f) : 0f, jy = bracing ? Random.Range(-0.3f, 0.3f) : 0f, kick = bracing ? Random.Range(0f, 0.012f) : 0f;
            Quaternion g = Quaternion.Euler(FoldAngle * f + jx, jy, 0f);
            Transform l = arms.bones[iGunL], r = arms.bones[iGunR];
            l.localRotation = g; r.localRotation = g;
            l.localPosition = gunRestL + Vector3.back * kick; r.localPosition = gunRestR + Vector3.back * kick;
            arms.bones[iSpinL].localRotation = Quaternion.Euler(0f, 0f, -spin);
            arms.bones[iSpinR].localRotation = Quaternion.Euler(0f, 0f, spin);
            steelView.SetFloat(HeatId, heat);
            for (int i = 0; i < gunParts.Count; i++) if (gunParts[i].activeSelf == ownGuns) gunParts[i].SetActive(!ownGuns);
        }

        // руки на камере: дыхание, шаг, отставание от поворота, инерция прыжка и приземления
        void PlaceArms(float dt, float run, Vector3 vel)
        {
            float dy = Mathf.DeltaAngle(lastYaw, motor.Yaw), dp = motor.Pitch - lastPitch;
            lastYaw = motor.Yaw; lastPitch = motor.Pitch;
            float inv = 1f / Mathf.Max(dt, 0.001f);
            Vector3 want = new Vector3(Mathf.Clamp(-dp * inv * 0.012f, -4f, 4f), Mathf.Clamp(-dy * inv * 0.012f, -5f, 5f), 0f);
            lagRot = Vector3.Lerp(lagRot, want, Mathf.Min(1f, dt * 11f));

            Vector3 lv = cam.InverseTransformDirection(vel);
            Vector3 target = new Vector3(Mathf.Clamp(-lv.x * 0.0012f, -0.02f, 0.02f), Mathf.Clamp(-vel.y * 0.0016f, -0.03f, 0.045f), Mathf.Clamp(-lv.z * 0.0009f, -0.025f, 0.02f));
            swayVel += ((target - swayPos) * 190f - swayVel * 19f) * dt;
            swayPos += swayVel * dt;
            swayPos = Vector3.ClampMagnitude(swayPos, 0.12f);

            float t = Time.time, a = runPhase * Mathf.PI * 2f;
            Vector3 breathe = new Vector3(Mathf.Sin(t * 0.9f) * 0.0025f, Mathf.Sin(t * 1.65f) * 0.004f, 0f);
            Vector3 step = new Vector3(Mathf.Sin(a) * 0.007f, -Mathf.Abs(Mathf.Cos(a)) * 0.010f + 0.005f, 0f) * run;
            Quaternion rot = Quaternion.Euler(lagRot.x - kickR + drop * 38f, lagRot.y - kickY, lagRot.y * 0.4f + Mathf.Sin(a) * 0.7f * run);
            armsRoot.localRotation = rot;
            armsRoot.localPosition = swayPos + breathe + step + new Vector3(0f, -drop * 0.16f + kickR * 0.0006f, -kickZ) - rot * eye;
        }

        // тело: ноги идут туда, куда движешься, грудь смотрит вперёд, шея всегда под камерой
        void Body(float dt, float run, bool ground, Vector3 vel)
        {
            int main = BStance;
            if (impactT > 0f && ground) main = BImpact;
            else if (motor.Slamming) main = BPlunge;
            else if (motor.DashActive) main = BDash;
            else if (motor.Sliding) main = BSlide;
            else if (!ground) main = BAir;
            for (int i = 0; i < bodyW.Length; i++)
            {
                float t = i == main ? 1f : 0f;
                if (main == BStance) t = i == BRun ? run : i == BStance ? 1f - run : 0f;
                bodyW[i] = Approach(bodyW[i], t, i == BImpact || i == BDash || i == BPlunge ? 20f : 12f, dt);
            }
            float yaw = motor.Yaw, dirSign = 1f, wantLeg = 0f;
            Vector3 flat = new Vector3(vel.x, 0f, vel.z);
            if (run > 0.08f && flat.sqrMagnitude > 0.2f)
            {
                float ang = Mathf.DeltaAngle(yaw, Mathf.Atan2(flat.x, flat.z) * Mathf.Rad2Deg);
                if (Mathf.Abs(ang) > 100f) { dirSign = -1f; ang = Mathf.DeltaAngle(180f, ang); }     // пятится — шаг наоборот
                wantLeg = Mathf.Clamp(ang, -75f, 75f);
            }
            legYaw = Approach(legYaw, wantLeg, 10f, dt);

            Quaternion[] acc = null;
            float sum = 0f; Vector3 hips = Vector3.zero;
            float rt = runPhase * 0.62f;
            for (int i = 0; i < bodyClips.Length; i++)
            {
                PoseClip c = bodyClips[i];
                if (c == null || bodyW[i] < 0.001f) continue;
                sum += bodyW[i];
                float k = bodyW[i] / sum, tm = i == BRun ? (dirSign > 0f ? rt : 1000f * 0.62f - rt) : 0f;
                for (int b = 0; b < body.bones.Length; b++)
                {
                    Quaternion q = c.Rot(tm, b);
                    body.bones[b].localRotation = acc == null ? q : Quaternion.Slerp(body.bones[b].localRotation, q, k);
                }
                acc = mix;                                         // метка: первая поза уже записана
                hips = Vector3.Lerp(hips, c.Hips(tm), k);
            }
            body.bones[0].localPosition = body.hipsRest + hips;
            // грудь не поворачивается вместе с ногами
            body.bones[iChest].localRotation = Quaternion.Inverse(body.bones[0].localRotation) * Quaternion.Euler(0f, -legYaw, 0f) * body.bones[0].localRotation * body.bones[iChest].localRotation;

            bodyRoot.SetPositionAndRotation(transform.position, Quaternion.Euler(0f, yaw + legYaw, 0f));
            Vector3 neck = body.bones[iNeck].position, cp = cam.position;
            Vector3 fwd = Quaternion.Euler(0f, yaw, 0f) * Vector3.forward;
            Vector3 shift = new Vector3(cp.x - neck.x, Mathf.Min(0f, cp.y - 0.2f - neck.y), cp.z - neck.z) - fwd * BodyBack;
            if (motor.Slamming || (!ground && !motor.Sliding)) shift.y = cp.y - 0.2f - neck.y;       // в воздухе ноги поджаты под камерой
            bodyRoot.position += shift;
            bool show = !motor.Flying;
            if (bodyRoot.gameObject.activeSelf != show) bodyRoot.gameObject.SetActive(show);
        }

        void Landing()
        {
            Vector3 p = transform.position;
            float k = Mathf.Clamp01(motor.SlamHeight / 14f);
            float sd = Random.value * 90f, R = 3.5f + 4f * k;
            Energy.Play(1.5f, (e, t) => EnergyFx.Slam(e, p, t, R, 0.4f, sd, EnergyPal.Ember, 0.85f + 0.35f * k, true));
            for (int i = 0; i < 8; i++)
            {
                float a = i * Mathf.PI * 0.25f;
                Vector3 d = new Vector3(Mathf.Cos(a), 0f, Mathf.Sin(a));
                Fx.Puff(p + d * 1.1f + Vector3.up * 0.15f, 0.5f, 1.8f + k, new Color(0.45f, 0.4f, 0.37f, 0.55f), 0.6f, d * 3f + Vector3.up * 0.7f);
            }
        }

        // подкат: искры из-под правой ладони и ботинок
        void SlideSparks(float dt)
        {
            sparkT -= dt;
            if (!motor.Sliding || sparkT > 0f) return;
            sparkT = 0.035f;
            Vector3 back = -motor.Velocity.normalized;
            Vector3 right = Quaternion.Euler(0f, motor.Yaw, 0f) * Vector3.right;
            Vector3 p = transform.position + Vector3.up * 0.05f - back * 0.75f;
            Fx.Sparks(p + right * 0.5f, back + Vector3.up * 0.45f, new Color(1f, 0.72f, 0.35f, 1f), 1, 7f);
            Fx.Sparks(p - right * 0.12f - back * 0.35f, back + Vector3.up * 0.4f, new Color(1f, 0.6f, 0.28f, 1f), 1, 6f);
        }

        void OnDestroy()
        {
            if (bodyRoot != null) Destroy(bodyRoot.gameObject);
            Shader.SetGlobalFloat(VmId, 1f);
        }
    }
}
