using UnityEngine;

namespace Imago
{
    /// <summary>Точка появления Агнцев (пригодится для волн). Видна в окне Scene.</summary>
    public class SpawnPoint : MonoBehaviour
    {
        public bool air;

        void OnDrawGizmos()
        {
            Gizmos.color = air ? new Color(1f, 0.85f, 0.2f) : new Color(1f, 0.2f, 0.2f);
            Gizmos.DrawWireSphere(transform.position, 1.5f);
            Gizmos.DrawLine(transform.position, transform.position + Vector3.up * 4f);
        }
    }
}
