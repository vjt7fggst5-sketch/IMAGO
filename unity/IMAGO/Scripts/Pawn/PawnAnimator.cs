using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Скелет Послушника: кости, материал, где таз в покое. Само движение — клипы (Resources/Pawn/pawn_clips.bytes: стойка, три бега,
    /// удары, прыжок, вылез из земли, пошатнулся, кувыркается в воздухе), их играет PosePlayer, поверх — Life. Те же клипы, что в приложении.
    /// </summary>
    public class PawnAnimator : MonoBehaviour
    {
        /// <summary>Скорость бега клипа при росте 1 и скорости проигрывания 1, м/с: опорная стопа не скользит.</summary>
        public const float RunV = 7.85f;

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
