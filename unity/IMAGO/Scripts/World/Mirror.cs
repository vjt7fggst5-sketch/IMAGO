using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>Место зеркала (строка mirror в arena_meta.txt): середина стекла, размер и комната, из которой в него видно.</summary>
    public struct MirrorDef { public Vector3 pos, lo, hi; public float w, h; }

    /// <summary>
    /// Зеркало. Второй камеры нет: за стеклом стоит отражённая копия комнаты (base/mirror.py), а здесь — двойник героя.
    /// Он повторяет тело, руки и оружие героя кость в кость и вывернут плоскостью стекла: масштаб по z — минус один.
    /// Виден только из этой комнаты, поэтому в остальное время его просто нет.
    /// </summary>
    [DefaultExecutionOrder(80)]
    public class Mirror : MonoBehaviour
    {
        public static Mirror I;
        static readonly int PmId = Shader.PropertyToID("_Pm"), TId = Shader.PropertyToID("_T"), PwId = Shader.PropertyToID("_Pw"), GaId = Shader.PropertyToID("_Ga"), AbId = Shader.PropertyToID("_Ab");
        static readonly Color Glass = new Color(0.86f, 0.90f, 0.88f, 1f);       // старое стекло чуть темнит — как и комнату за ним
        HeroView view; HeroMotor motor; HeroGunView guns;
        Transform flip, root;
        ImagoRig twin;
        int iNeck, iHead, iGunL, iGunR, iHand;
        bool built;
        readonly Transform[] gun = new Transform[2];
        readonly MeshFilter[] gunF = new MeshFilter[2];
        readonly MeshRenderer[] gunR = new MeshRenderer[2];
        readonly Dictionary<string, Material> gunM = new Dictionary<string, Material>();
        readonly Vector4[] rows = new Vector4[GunModel.Parts * 3];
        readonly GunModel.Drive D = new GunModel.Drive();
        readonly List<Transform> ownGuns = new List<Transform>();

        public void Build(Transform hero)
        {
            I = this; view = hero.GetComponent<HeroView>(); motor = hero.GetComponent<HeroMotor>(); guns = hero.GetComponent<HeroGunView>();
        }

        void Make()
        {
            built = true;
            ImagoModel model = ImagoModel.Load("Hero/hero_model");
            if (model == null) return;
            flip = new GameObject("Mirror hero").transform;
            flip.SetParent(transform, false);
            root = new GameObject("Twin").transform;
            root.SetParent(flip, false);
            Texture2D body = HeroView.LoadTex("Hero/hero_body"), arm = HeroView.LoadTex("Hero/hero_arm"), steel = HeroView.LoadTex("Hero/hero_steel");
            Material glow = HeroView.Mat("IMAGO_TwinGlow", ImagoModel.White, 0f, false);
            var mats = new[] { HeroView.Mat("IMAGO_TwinArmor", body, 0.35f, false), HeroView.Mat("IMAGO_TwinArm", arm, 0.16f, false), glow, HeroView.Mat("IMAGO_TwinSteel", steel, 1f, false) };
            foreach (Material m in mats) { m.SetColor("_Color", Glass); m.SetFloat("_Cull", 0f); }      // вывернутая модель: рисуем обе стороны, чтобы не зависеть от порядка вершин
            glow.SetFloat("_RealtimeLight", 0f); glow.SetColor("_Color", new Color(1f, 0.24f, 0.13f, 1f));
            twin = model.Build(root, mats, Vector3.one * 6f);
            foreach (var kv in twin.partObjects)
            {
                if (kv.Key.StartsWith("Chain")) kv.Value.gameObject.SetActive(false);
                if (kv.Key.StartsWith("Guns_")) ownGuns.Add(kv.Value);
            }
            foreach (SkinnedMeshRenderer r in twin.skins) { r.shadowCastingMode = ShadowCastingMode.Off; r.receiveShadows = false; }
            foreach (ImagoRig.RigidPart r in twin.rigidParts) { r.renderer.shadowCastingMode = ShadowCastingMode.Off; r.renderer.receiveShadows = false; }
            iNeck = model.BoneIndex("Neck"); iHead = model.BoneIndex("Head"); iGunL = model.BoneIndex("Gun_L"); iGunR = model.BoneIndex("Gun_R"); iHand = model.BoneIndex("Hand_R");
            for (int i = 0; i < 2; i++)
            {
                var go = new GameObject("Twin gun");
                gun[i] = go.transform;
                gun[i].SetParent(root, false);
                gunF[i] = go.AddComponent<MeshFilter>();
                gunR[i] = go.AddComponent<MeshRenderer>();
                gunR[i].shadowCastingMode = ShadowCastingMode.Off; gunR[i].receiveShadows = false; gunR[i].enabled = false;
            }
        }

        // чьё зеркало рядом: герой в комнате и смотрит на стекло спереди
        static bool Find(Vector3 p, out MirrorDef d)
        {
            foreach (MirrorDef m in ArenaData.Mirrors)
                if (p.x > m.lo.x && p.x < m.hi.x && p.y > m.lo.y && p.y < m.hi.y && p.z > m.pos.z && p.z < m.hi.z) { d = m; return true; }
            d = new MirrorDef();
            return false;
        }

        void LateUpdate()
        {
            MirrorDef d = new MirrorDef();
            bool on = Site.SuitOn && view != null && view.Ready && !HeroView.Hidden && view.cam != null && motor != null && !motor.Flying && Find(view.cam.position, out d);
            if (on && !built) Make();
            if (flip == null) return;
            if (flip.gameObject.activeSelf != on) flip.gameObject.SetActive(on);
            if (!on) return;

            flip.localPosition = new Vector3(0f, 0f, 2f * d.pos.z);
            flip.localScale = new Vector3(1f, 1f, -1f);
            Transform b = view.BodyRoot;
            root.localPosition = b.position; root.localRotation = b.rotation; root.localScale = b.localScale;
            Transform[] src = view.BodyRig.bones, dst = twin.bones, hand = view.ArmsRig.bones;
            dst[0].localPosition = src[0].localPosition;
            for (int i = 0; i < dst.Length; i++)
            {
                Quaternion q = src[i].localRotation;
                int s = view.ArmSide(i);
                float k = s == 0 ? view.GripL : s == 1 ? view.GripR : 0f;
                dst[i].localRotation = k > 0.01f ? Quaternion.Slerp(q, hand[i].localRotation, k) : q;            // с оружием руки держат его так же, как перед глазами
            }
            // голова смотрит туда же, куда игрок
            float p = Mathf.Clamp(motor.Pitch, -60f, 60f);
            if (iNeck >= 0) dst[iNeck].localRotation = dst[iNeck].localRotation * Quaternion.Euler(p * 0.35f, 0f, 0f);
            if (iHead >= 0) dst[iHead].localRotation = dst[iHead].localRotation * Quaternion.Euler(p * 0.45f, 0f, 0f);
            if (iGunL >= 0) dst[iGunL].localRotation = hand[iGunL].localRotation;
            if (iGunR >= 0) dst[iGunR].localRotation = hand[iGunR].localRotation;
            for (int i = 0; i < ownGuns.Count; i++) if (ownGuns[i].gameObject.activeSelf == view.ownGuns) ownGuns[i].gameObject.SetActive(!view.ownGuns);
            Guns();
        }

        void Guns()
        {
            for (int i = 0; i < 2; i++)
            {
                GunModel g; int kind; Transform tr;
                bool on = guns != null && guns.Seen(i, out g, out kind, out tr);
                if (gunR[i].enabled != on) gunR[i].enabled = on;
                if (!on) continue;
                guns.Seen(i, out g, out kind, out tr);
                Transform bone = kind >= 6 && kind < 9 ? twin.bones[i == 0 ? iGunL : iGunR] : twin.bones[iHand];
                if (gun[i].parent != bone) gun[i].SetParent(bone, false);
                gun[i].localPosition = tr.localPosition; gun[i].localRotation = tr.localRotation; gun[i].localScale = tr.localScale;
                Material m;
                if (!gunM.TryGetValue(g.name, out m) || m == null)
                {
                    m = GunModel.Material(HeroGuns.TintOf(kind), false, g);
                    m.SetFloat(GaId, 1f); m.SetFloat(AbId, 1f); m.SetFloat(PwId, 0.9f); m.SetFloat("_Cull", 0f);
                    gunM[g.name] = m;
                }
                g.Dress(new[] { m });
                g.Rows(D, rows);
                m.SetVectorArray(PmId, rows); m.SetFloat(TId, Time.time);
                if (gunF[i].sharedMesh != g.mesh) gunF[i].sharedMesh = g.mesh;
                if (gunR[i].sharedMaterial != m) gunR[i].sharedMaterial = m;
            }
        }
    }
}
