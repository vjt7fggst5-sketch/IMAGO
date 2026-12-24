using UnityEngine;

namespace Imago
{
    /// <summary>Держит объект на смещении от цели (небо и пепел следуют за камерой).</summary>
    public class FollowTarget : MonoBehaviour
    {
        public Transform target;
        public Vector3 offset;

        void LateUpdate()
        {
            if (target != null) transform.position = target.position + offset;
        }
    }
}
