using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Скелет Агнца и Исполина: кости, материал, где таз в покое. Само движение — клипы (Resources/Agnec/agnec_clips.bytes: стоит, идёт,
    /// удар об пол, бросок, рывок, рёв, выход из земли), их играет PosePlayer, поверх — Life. Те же клипы, что в приложении.
    /// </summary>
    public class AgnecAnimator : MonoBehaviour
    {
        public Transform[] Bones { get; private set; }
        public Material Mat { get; private set; }
        public Vector3 HipsRest { get; private set; }

        public void Init(Transform[] bones, Material material)
        {
            Bones = bones;
            Mat = material;
            HipsRest = bones[0].localPosition;
        }
    }
}
