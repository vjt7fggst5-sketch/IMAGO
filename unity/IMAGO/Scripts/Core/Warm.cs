using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Прогрев. Первый Послушник, первый взрыв, первый звук — раньше каждый из них готовился прямо посреди боя (читались файлы, видеокарта собирала шейдер), и кадр застывал.
    /// Теперь всё это делается один раз при запуске, пока на экране меню: модели и движения читаются сразу, каждый шейдер один раз рисует крошку под землёй,
    /// звуки распаковываются понемногу, по несколько миллисекунд за кадр.
    /// </summary>
    public class Warm : MonoBehaviour
    {
        /// <summary>Выключается только для проверок.</summary>
        public static bool On = true;

        GameObject held, stage;
        int frame;
        bool sounds = true;

        void Start()
        {
            if (!On) { enabled = false; return; }
            // спящий родитель: модель собирается целиком, но сам враг не просыпается
            held = new GameObject("Warm (asleep)");
            held.transform.SetParent(transform, false);
            held.SetActive(false);
            Transform t = held.transform;
            Try(() => PawnAI.Spawn(Vector3.zero, 0f, t));
            Try(() => { AgnecFactory.Spawn(Vector3.zero, 0f, 3.8f, t); ClipBank.Load("Agnec/agnec_clips"); });
            Try(() => ClipBank.Load("Pawn/pawn_clips"));
            Try(() => MageAI.Spawn(Vector3.zero, 0f, t));
            Try(() => ArcherAI.Spawn(Vector3.zero, 0f, t));
            Try(() => HiveMind.Spawn(Vector3.zero, 0f, t));
            Try(() => Anatomy.Find("heart"));
            Try(() => MageWall.Warm(t));
            string[] kinds = { "pawn", "agnec", "mage", "archer" };
            for (int i = 0; i < kinds.Length && i < t.childCount; i++) { GameObject g = t.GetChild(i).gameObject; string k = kinds[i]; Try(() => LimbLook.Queue(g, k)); }
        }

        static void Try(System.Action a)
        {
            try { a(); }
            catch (System.Exception e) { Debug.LogWarning("IMAGO: прогрев — " + e.Message); }
        }

        void Update()
        {
            frame++;
            if (frame == 2) Try(Show);
            if (frame == 6) Try(Hide);
            if (frame > 6)
            {
                bool meshes = LimbLook.Cook();
                if (sounds) sounds = Snd.Unpack(3f);
                else if (!meshes) enabled = false;
            }
        }

        // под землёй перед камерой: в кадр попадает, а увидеть нельзя
        Vector3 Below()
        {
            Transform c = Camera.main.transform;
            Vector3 f = c.forward;
            f.y = 0f;
            return c.position + f.normalized * 30f + Vector3.down * 24f;
        }

        void Show()
        {
            if (Camera.main == null || held == null) return;
            Vector3 at = Below();
            stage = new GameObject("Warm (underground)");
            stage.transform.SetParent(transform, false);
            stage.transform.position = at;
            // по одной коже и по одной жёсткой части каждой модели: у них разный вид вершин
            for (int k = 0; k < held.transform.childCount; k++)
            {
                Transform root = held.transform.GetChild(k);
                foreach (SkinnedMeshRenderer s in root.gameObject.GetComponentsInChildren<SkinnedMeshRenderer>(true))
                {
                    if (s.sharedMesh == null || s.sharedMaterial == null) continue;
                    var r = new GameObject("skin").AddComponent<SkinnedMeshRenderer>();
                    r.transform.SetParent(stage.transform, false);
                    r.sharedMesh = s.sharedMesh; r.bones = s.bones; r.rootBone = stage.transform; r.sharedMaterial = s.sharedMaterial;
                    r.localBounds = new Bounds(Vector3.zero, Vector3.one * 4f); r.shadowCastingMode = ShadowCastingMode.On;
                    break;
                }
                foreach (MeshRenderer s in root.gameObject.GetComponentsInChildren<MeshRenderer>(true))
                {
                    MeshFilter f = s.GetComponent<MeshFilter>();
                    if (f == null || f.sharedMesh == null || s.sharedMaterial == null) continue;
                    var go = new GameObject("part");
                    go.transform.SetParent(stage.transform, false);
                    go.AddComponent<MeshFilter>().sharedMesh = f.sharedMesh;
                    var r = go.AddComponent<MeshRenderer>();
                    r.sharedMaterial = s.sharedMaterial; r.shadowCastingMode = ShadowCastingMode.On;
                    break;
                }
            }
            // магия, искажение воздуха, кровь, куски, органы, лечилки, осколки стекла, гильзы
            EnergyPal pal = EnergyPal.Ice;
            Energy.Play(0.3f, (b, t) => { EnergyFx.Burst(b, at, Vector3.up, 0.1f, 0.2f, 1f, pal); b.Bend(at, 1f, EnergyBatch.Heat, 0.5f, 0.1f, 0f); });
            Gore.Puff(at, 0.1f, 0.2f, new Color(0.5f, 0f, 0f, 1f), 0.5f, Vector3.zero);
            Gore.Drop(at, Vector3.zero, 0.03f, 0f);
            Gore.Mark(at, Vector3.up, 0.2f);
            Gore.Mark(at, Vector3.up, 0.12f, Gore.Spot.Soot);
            Gore.Throw(at, Vector3.zero, 0.1f, Gore.Bit.Stone);
            Gore.Throw(at, Vector3.zero, 0.1f, Gore.Bit.Meat);
            Gore.Organ("heart", true, at, Vector3.zero, 0.3f);
            HeroOrbs.Burst(at, 1);
            City.Warm(at);
            held.transform.position = at;                              // отстреленная рука со срезом: у них свои шейдеры
            foreach (MageAI m in held.GetComponentsInChildren<MageAI>(true)) Try(() => Limbs.Warm(m, m.bones, "mage"));
            if (Casings.I != null) Casings.I.Eject(Casings.Kind.Small, at, Vector3.zero, Vector3.forward, 0);
        }

        void Hide()
        {
            if (stage != null) Destroy(stage);
            if (held != null) Destroy(held);
            stage = held = null;
            Gore.Clear(); Limbs.Clear(); HeroOrbs.Clear();
            if (Casings.I != null) Casings.I.Clear();
            City.WarmDone();
        }
    }
}
