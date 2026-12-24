using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>Закатное небо в смоге (шейдер IMAGO/SkyProc: облака, солнце, дымка). Дальние башни — куски карты (ArenaData).</summary>
    public static class SkyBuilder
    {
        public static void Build(Transform parent, Transform cam)
        {
            const int lon = 72, lat = 36;
            const float R = 900f;
            var verts = new Vector3[(lon + 1) * (lat + 1)];
            int idx = 0;
            for (int y = 0; y <= lat; y++)
            {
                float e = Mathf.Lerp(-30f, 90f, y / (float)lat) * Mathf.Deg2Rad;
                for (int x = 0; x <= lon; x++)
                {
                    float az = x / (float)lon * Mathf.PI * 2f;
                    var d = new Vector3(Mathf.Cos(e) * Mathf.Cos(az), Mathf.Sin(e), Mathf.Cos(e) * Mathf.Sin(az));
                    verts[idx] = d * R;
                    idx++;
                }
            }
            var tris = new int[lon * lat * 6];
            int t = 0;
            for (int y = 0; y < lat; y++)
            {
                for (int x = 0; x < lon; x++)
                {
                    int i0 = y * (lon + 1) + x, i1 = i0 + 1, i2 = i0 + lon + 1, i3 = i2 + 1;
                    tris[t++] = i0; tris[t++] = i2; tris[t++] = i1;
                    tris[t++] = i1; tris[t++] = i2; tris[t++] = i3;
                }
            }
            var m = new Mesh { name = "IMAGO_SkyDome" };
            m.vertices = verts;
            m.triangles = tris;
            m.bounds = new Bounds(Vector3.zero, Vector3.one * 2000f);

            var go = new GameObject("SkyDome");
            go.transform.SetParent(parent, false);
            go.AddComponent<MeshFilter>().sharedMesh = m;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = Mats.Sky;
            mr.shadowCastingMode = ShadowCastingMode.Off;
            mr.receiveShadows = false;
            var f = go.AddComponent<FollowTarget>();
            f.target = cam;
            f.offset = Vector3.zero;
        }
    }
}
