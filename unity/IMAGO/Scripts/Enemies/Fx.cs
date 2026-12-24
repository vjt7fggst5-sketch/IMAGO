using UnityEngine;

namespace Imago
{
    /// <summary>Простые эффекты боя: искры и дымка. Рисуют их Energy и Gore; Root — общая папка всего, что появляется в бою.</summary>
    public static class Fx
    {
        static Transform root;

        public static Transform Root
        {
            get
            {
                if (root == null) root = new GameObject("IMAGO_Fx").transform;
                return root;
            }
        }

        /// <summary>Дымка/облачко (обычная прозрачность).</summary>
        public static void Puff(Vector3 pos, float size0, float size1, Color col, float life, Vector3 drift) { Gore.Puff(pos, size0, size1, col, life, drift); }

        /// <summary>Искры: горячие штрихи с хвостом (рисует Energy).</summary>
        public static void Sparks(Vector3 pos, Vector3 normal, Color col, int count, float speed)
        {
            float seed = Random.value * 90f;
            EnergyPal pal = EnergyPal.From(col);
            int n = Mathf.CeilToInt(count * 1.5f);
            Energy.Play(0.45f, (b, t) => EnergyFx.Sparks(b, pos, normal, t, 0.45f, seed, n, speed * 1.3f, pal, 0.9f, 14f, 0.011f));
        }
    }
}
