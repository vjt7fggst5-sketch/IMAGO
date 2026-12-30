using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>Что выставлено в штабе: оружие на стойке (kind — номер вида, как в HeroGuns) или запасной костюм.</summary>
    public struct StandDef { public string name; public Vector3 pos; public float yaw, scale, roll; public int kind; public bool rack; }

    /// <summary>Запасная часть костюма: имя куска модели героя, где стоит, поворот и середина куска в осях модели.</summary>
    public struct SpareDef { public string name; public Vector3 pos, mid; public float yaw; }

    /// <summary>
    /// Арсенал штаба: настоящие модели игры на стойках, запасной костюм в доке. Подошёл к стойке, нажал E — оружие твоё.
    /// Места — строки stand и suit в Resources/Base/arena_meta.txt (кладёт base/export_unity.py).
    /// </summary>
    public class Stands : MonoBehaviour
    {
        class Gun { public StandDef d; public Material mat; public Transform tr; public Vector3 look; }

        public static Stands I;
        /// <summary>Рисунки этих моделей держать в видеопамяти, пока герой в штабе.</summary>
        public static readonly HashSet<string> Shown = new HashSet<string>();
        const float Reach = 2.6f;
        readonly List<Gun> guns = new List<Gun>();
        readonly Vector4[] rows = new Vector4[GunModel.Parts * 3];
        readonly GunModel.Drive D = new GunModel.Drive();
        static readonly int PmId = Shader.PropertyToID("_Pm"), TId = Shader.PropertyToID("_T"), PwId = Shader.PropertyToID("_Pw"), GaId = Shader.PropertyToID("_Ga"), AbId = Shader.PropertyToID("_Ab");
        Gun near;
        HeroGuns hero;
        float takenT, roofT, air = 1f;
        bool roof;
        string taken;

        public void Build(HeroGuns h)
        {
            I = this; hero = h; Shown.Clear();
            for (int i = 0; i < ArenaData.Stands.Count; i++)
            {
                StandDef d = ArenaData.Stands[i];
                GunModel g = GunModel.Get(d.name);
                if (g == null) continue;
                Shown.Add(d.name);
                var go = new GameObject("Stand " + d.name);
                go.transform.SetParent(transform, false);
                Quaternion q = Quaternion.Euler(0f, d.yaw, 0f) * Quaternion.Euler(0f, 0f, d.roll);
                go.transform.SetPositionAndRotation(d.pos - q * (g.Middle * d.scale), q);
                go.transform.localScale = Vector3.one * d.scale;
                go.AddComponent<MeshFilter>().sharedMesh = g.mesh;
                var mr = go.AddComponent<MeshRenderer>();
                Material m = GunModel.Material(HeroGuns.TintOf(d.kind), false, g);
                g.Dress(new[] { m });
                g.Rows(D, rows);
                m.SetVectorArray(PmId, rows); m.SetFloat(GaId, 1f); m.SetFloat(AbId, 1f); m.SetFloat(PwId, 0.9f);
                mr.sharedMaterial = m; mr.shadowCastingMode = ShadowCastingMode.Off; mr.receiveShadows = false; mr.lightProbeUsage = LightProbeUsage.Off; mr.reflectionProbeUsage = ReflectionProbeUsage.Off;
                guns.Add(new Gun { d = d, mat = m, tr = go.transform, look = d.pos });
            }
            if (!Site.SuitOn) for (int i = 0; i < ArenaData.Suits.Count; i++) Suit(ArenaData.Suits[i]);      // костюм на герое — значит, в доке пусто
        }

        // запасной костюм стоит в доке, как его вылепили: руки вниз
        void Suit(StandDef d)
        {
            ImagoModel model = ImagoModel.Load("Hero/hero_model");
            if (model == null) return;
            var root = new GameObject("Suit").transform;
            root.SetParent(transform, false);
            root.SetPositionAndRotation(d.pos, Quaternion.Euler(0f, d.yaw, 0f));
            Texture2D body = HeroView.LoadTex("Hero/hero_body"), arm = HeroView.LoadTex("Hero/hero_arm"), steel = HeroView.LoadTex("Hero/hero_steel");
            Material glow = HeroView.Mat("IMAGO_SuitGlow", ImagoModel.White, 0f, false);
            glow.SetFloat("_RealtimeLight", 0f); glow.SetColor("_Color", new Color(1f, 0.24f, 0.13f, 1f));
            ImagoRig rig = model.Build(root, new[] { HeroView.Mat("IMAGO_SuitArmor", body, 0.35f, false), HeroView.Mat("IMAGO_SuitArm", arm, 0.16f, false), glow, HeroView.Mat("IMAGO_SuitSteel", steel, 1f, false) }, Vector3.one * 6f);
            foreach (var kv in rig.partObjects) if (kv.Key.StartsWith("Chain")) kv.Value.gameObject.SetActive(false);
        }

        void Update()
        {
            if (hero == null || hero.cam == null) return;
            takenT -= Time.unscaledDeltaTime;
            roofT -= Time.deltaTime;
            if (roofT <= 0f) { roofT = 0.25f; roof = !Enemy.Clear(hero.cam.position, hero.cam.position + Vector3.up * 30f); }      // в комнатах пепел не летает
            air = Mathf.MoveTowards(air, roof ? 0f : 1f, Time.deltaTime * 1.5f);
            FxBuilder.Sky(air);
            for (int i = 0; i < guns.Count; i++) guns[i].mat.SetFloat(TId, Time.time);
            near = null;
            if (Battle.Paused || Cursor.lockState != CursorLockMode.Locked) return;
            Vector3 eye = hero.cam.position, fwd = hero.cam.forward;
            float best = 0.82f;                                       // смотрит на стойку, а не просто мимо идёт
            for (int i = 0; i < guns.Count; i++)
            {
                Gun g = guns[i];
                if (!g.d.rack) continue;
                Vector3 v = g.look - eye;
                float l = v.magnitude;
                if (l > Reach || l < 0.05f) continue;
                float a = Vector3.Dot(v / l, fwd);
                if (a > best) { best = a; near = g; }
            }
            if (near == null || !Inp.Down(K.E) || InHand(near.d.kind)) return;
            hero.Take(near.d.kind);
            taken = Name(near.d.kind); takenT = 2.4f;
        }

        bool InHand(int kind) { return !hero.Away && hero.slot == kind / 3 && hero.Has(kind); }

        static string Name(int kind) { return HeroGuns.KindNames[kind / 3, kind % 3]; }

        /// <summary>Подсказка внизу экрана: рисует меню игры.</summary>
        public string Hint()
        {
            if (takenT > 0f) return Lang.T(taken) + " — " + Lang.T("теперь с тобой");
            if (near == null) return null;
            return InHand(near.d.kind) ? Lang.T(Name(near.d.kind)) + " — " + Lang.T("у тебя в руках") : Inp.Name(K.E) + " — " + Lang.T("взять") + " " + Lang.T(Name(near.d.kind));
        }

        void OnDestroy() { Shown.Clear(); if (I == this) I = null; }
    }
}
