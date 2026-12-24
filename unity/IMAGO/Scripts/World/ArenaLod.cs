using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Мелкие детали карты (карнизы, болты, решётки, рамы) видны только рядом с камерой;
    /// издалека вместо них показывается упрощённая замена. Участки 16 × 16 м.
    /// </summary>
    public class ArenaLod : MonoBehaviour
    {
        /// <summary>Ближе этого расстояния (м) до участка показываем подробности.</summary>
        public static float NearDistance = 70f;

        class Cell
        {
            public Bounds box;
            public bool any, on, set;
            public readonly List<Renderer> near = new List<Renderer>();
            public readonly List<Renderer> far = new List<Renderer>();
        }

        readonly Dictionary<int, Cell> cells = new Dictionary<int, Cell>();
        Transform cam;

        public void Add(int key, Renderer r, Bounds b, bool isNear)
        {
            Cell c;
            if (!cells.TryGetValue(key, out c)) { c = new Cell(); cells.Add(key, c); }
            if (c.any) c.box.Encapsulate(b); else { c.box = b; c.any = true; }
            (isNear ? c.near : c.far).Add(r);
        }

        void LateUpdate()
        {
            if (cam == null)
            {
                if (Camera.main == null) return;
                cam = Camera.main.transform;
            }
            Vector3 p = cam.position;
            float lim = NearDistance * NearDistance;
            foreach (Cell c in cells.Values)
            {
                bool on = c.box.SqrDistance(p) < lim;
                if (c.set && on == c.on) continue;
                c.on = on; c.set = true;
                for (int i = 0; i < c.near.Count; i++) c.near[i].enabled = on;
                for (int i = 0; i < c.far.Count; i++) c.far[i].enabled = !on;
            }
        }
    }
}
