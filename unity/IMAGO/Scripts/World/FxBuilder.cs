using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>Живые эффекты арены: грави-лифты, огонь, дым, пепел, метки появления врагов.</summary>
    public static class FxBuilder
    {
        public static void Build(Transform parent, Transform cam)
        {
            var root = new GameObject("FX").transform;
            root.SetParent(parent, false);

            LiftBeams(root);
            Shield(root);
            foreach (var f in ArenaData.Fires) Fire(root, new Vector3(f.x, f.y, f.z), f.w);
            SmokeColumns(root);
            Ash(root);
            SpawnMarkers(root);
        }

        static MeshRenderer AddRenderer(GameObject go, Mesh mesh, Material mat)
        {
            go.AddComponent<MeshFilter>().sharedMesh = mesh;
            var mr = go.AddComponent<MeshRenderer>();
            mr.sharedMaterial = mat;
            mr.shadowCastingMode = ShadowCastingMode.Off;
            mr.receiveShadows = false;
            mr.lightProbeUsage = LightProbeUsage.Off;
            mr.reflectionProbeUsage = ReflectionProbeUsage.Off;
            return mr;
        }

        // ------------------------------------------------------------------ grav-lift

        /// <summary>Столбы грави-лифтов одной сеткой в координатах мира: оболочка и сердцевина на каждый. Витки, стрелки и волну рисует шейдер IMAGO/Beam.</summary>
        static void LiftBeams(Transform root)
        {
            if (ArenaData.Lifts.Count == 0) return;
            const int segs = 32;
            var verts = new List<Vector3>();
            var axes = new List<Vector3>();
            var tubes = new List<Vector4>();
            var tris = new List<int>();
            foreach (var l in ArenaData.Lifts)
            {
                float h = l.top - l.pos.y;
                int rows = Mathf.Max(1, Mathf.RoundToInt(h / 12f));
                for (int layer = 0; layer < 2; layer++)
                {
                    float r = l.radius * (layer == 1 ? 0.30f : 0.985f);
                    int first = verts.Count;
                    for (int j = 0; j <= rows; j++)
                    {
                        for (int k = 0; k <= segs; k++)
                        {
                            float a = k / (float)segs * Mathf.PI * 2f, y = h * j / rows;
                            verts.Add(l.pos + new Vector3(Mathf.Cos(a) * r, y, Mathf.Sin(a) * r));
                            axes.Add(l.pos);
                            tubes.Add(new Vector4(k / (float)segs, y, h, layer));
                        }
                    }
                    for (int j = 0; j < rows; j++)
                    {
                        for (int k = 0; k < segs; k++)
                        {
                            int p = first + j * (segs + 1) + k, q = p + segs + 1;
                            tris.Add(p); tris.Add(q); tris.Add(q + 1);
                            tris.Add(p); tris.Add(q + 1); tris.Add(p + 1);       // шейдер рисует обе стороны
                        }
                    }
                }
            }
            var m = new Mesh { name = "IMAGO_LiftBeams" };
            m.SetVertices(verts);
            m.SetUVs(0, axes);
            m.SetUVs(1, tubes);
            m.SetTriangles(tris, 0);
            m.RecalculateBounds();

            var go = new GameObject("Grav Lifts");
            go.transform.SetParent(root, false);
            AddRenderer(go, m, Mats.Beam);
        }

        // ------------------------------------------------------------------ граница карты

        /// <summary>Карантинный щит над крышами крайних домов: загорается сотами, когда герой подходит. Без него граница была бы невидимой.</summary>
        static void Shield(Transform root)
        {
            int n = ArenaData.Shields.Count;
            if (n == 0) return;
            var verts = new Vector3[n * 4];
            var low = new Vector2[n * 4];                                  // низ щита: от него поле поднимается
            var tris = new int[n * 6];
            for (int k = 0; k < n; k++)
            {
                ShieldDef def = ArenaData.Shields[k];
                int v = k * 4, t = k * 6;
                verts[v] = def.a; verts[v + 1] = new Vector3(def.a.x, def.top, def.a.z); verts[v + 2] = new Vector3(def.b.x, def.top, def.b.z); verts[v + 3] = def.b;
                low[v] = low[v + 1] = low[v + 2] = low[v + 3] = new Vector2(def.a.y, 0f);
                tris[t] = v; tris[t + 1] = v + 1; tris[t + 2] = v + 2; tris[t + 3] = v; tris[t + 4] = v + 2; tris[t + 5] = v + 3;
            }
            var m = new Mesh { name = "IMAGO_Shield" };
            m.vertices = verts;
            m.uv = low;
            m.triangles = tris;
            m.RecalculateBounds();
            var go = new GameObject("Quarantine Shield");
            go.transform.SetParent(root, false);
            AddRenderer(go, m, Mats.Shield);
        }

        // ------------------------------------------------------------------ огонь и дым

        const int FireSparks = 9;

        /// <summary>Костёр в бочке: pos — низ пламени, на углях. Пламя, зарево и искры рисует шейдер IMAGO/Flame, здесь только четырёхугольники.</summary>
        static void Fire(Transform root, Vector3 pos, float scale)
        {
            const int quads = 2 + FireSparks;
            var verts = new Vector3[quads * 4];
            var corners = new Vector2[quads * 4];
            var kinds = new Vector4[quads * 4];
            var tris = new int[quads * 6];
            float seed = Mathf.Repeat(pos.x * 0.37f + pos.z * 0.61f, 1f);
            for (int q = 0; q < quads; q++)
            {
                float kind = q == 0 ? 1f : q == 1 ? 0f : 2f;           // 0 — пламя, 1 — зарево, 2 — искра
                for (int v = 0; v < 4; v++)
                {
                    verts[q * 4 + v] = Vector3.zero;
                    corners[q * 4 + v] = new Vector2(v == 0 || v == 3 ? -1f : 1f, v < 2 ? -1f : 1f);
                    kinds[q * 4 + v] = new Vector4(kind, seed, scale, q);
                }
                int t = q * 6, b = q * 4;
                tris[t] = b; tris[t + 1] = b + 1; tris[t + 2] = b + 2; tris[t + 3] = b; tris[t + 4] = b + 2; tris[t + 5] = b + 3;
            }
            var mesh = new Mesh { name = "IMAGO_Fire" };
            mesh.vertices = verts;
            mesh.SetUVs(0, corners);
            mesh.SetUVs(1, kinds);
            mesh.triangles = tris;
            mesh.bounds = new Bounds(new Vector3(0f, 1.4f, 0f) * scale, new Vector3(3f, 4f, 3f) * scale);

            var go = new GameObject("Fire");
            go.transform.SetParent(root, false);
            go.transform.position = pos;
            AddRenderer(go, mesh, Mats.Flame);
        }

        /// <summary>Столбы дыма вдали: на каждый девять мягких клубов, одна сетка на все. Движение считает шейдер IMAGO/Smoke, здесь только четырёхугольники.</summary>
        static void SmokeColumns(Transform root)
        {
            const int puffs = 9;
            int n = ArenaData.Smoke.Count * puffs;
            if (n == 0) return;
            var rng = new System.Random(20261224);
            var verts = new Vector3[n * 4];
            var corners = new Vector2[n * 4];
            var seeds = new Vector4[n * 4];
            var tris = new int[n * 6];
            for (int q = 0; q < n; q++)
            {
                Vector4 s = ArenaData.Smoke[q / puffs];          // xyz — основание, w — размер
                var seed = new Vector4((q % puffs) / (float)puffs, (float)rng.NextDouble() - 0.5f, (float)rng.NextDouble() - 0.5f, s.w);
                int b = q * 4, t = q * 6;
                for (int v = 0; v < 4; v++)
                {
                    verts[b + v] = new Vector3(s.x, s.y, s.z);
                    corners[b + v] = new Vector2(v == 0 || v == 3 ? -1f : 1f, v < 2 ? -1f : 1f);
                    seeds[b + v] = seed;
                }
                tris[t] = b; tris[t + 1] = b + 1; tris[t + 2] = b + 2; tris[t + 3] = b; tris[t + 4] = b + 2; tris[t + 5] = b + 3;
            }
            var m = new Mesh { name = "IMAGO_Smoke" };
            m.vertices = verts;
            m.SetUVs(0, corners);
            m.SetUVs(1, seeds);
            m.triangles = tris;
            m.RecalculateBounds();
            Bounds all = m.bounds;
            all.Encapsulate(all.max + new Vector3(40f, 85f, 25f));      // дым поднимается и уходит по ветру — с запасом
            all.Expand(24f);
            m.bounds = all;
            var go = new GameObject("Smoke");
            go.transform.SetParent(root, false);
            AddRenderer(go, m, Mats.Smoke);
        }

        static Mesh ashMesh;
        static float ashK = 0.65f, open = 1f;
        const int AshN = 2220;

        /// <summary>Сколько пепла, искр и пыли летает: 0…1 от полного.</summary>
        public static void AshAmount(float k)
        {
            ashK = Mathf.Clamp01(k);
            if (ashMesh == null) return;
            ashMesh.SetSubMesh(0, new SubMeshDescriptor(0, Mathf.RoundToInt(AshN * ashK * open) * 6), MeshUpdateFlags.DontRecalculateBounds | MeshUpdateFlags.DontValidateIndices);
            ashMesh.bounds = new Bounds(Vector3.zero, Vector3.one * 4000f);      // облако ездит за камерой — не отсекать
        }

        /// <summary>Над головой крыша — пепел и искры сюда не залетают: 1 — открытое небо, 0 — в помещении.</summary>
        public static void Sky(float k) { if (Mathf.Abs(k - open) < 0.02f && k > 0f && k < 1f) return; if (k == open) return; open = k; AshAmount(ashK); }

        /// <summary>Пепел, искры и пыль: каждая частица — четырёхугольник с зерном, места вокруг камеры считает шейдер IMAGO/Ash. Виды перемешаны: рисуем первые столько-то — и доли не меняются.</summary>
        static void Ash(Transform root)
        {
            const int ash = 1120, sparks = 260, n = AshN;
            var rng = new System.Random(20261222);
            var verts = new Vector3[n * 4];
            var corners = new Vector2[n * 4];
            var seeds = new Vector4[n * 4];
            var tris = new int[n * 6];
            for (int k = 0; k < n; k++)
            {
                float u = Mathf.Repeat(k * 0.61803399f, 1f) * n, kind = u < ash ? 0f : u < ash + sparks ? 1f : 2f;
                var seed = new Vector4((float)rng.NextDouble(), (float)rng.NextDouble(), (float)rng.NextDouble(), kind + (float)rng.NextDouble() * 0.999f);
                int b = k * 4, t = k * 6;
                for (int v = 0; v < 4; v++)
                {
                    corners[b + v] = new Vector2(v == 0 || v == 3 ? -1f : 1f, v < 2 ? -1f : 1f);
                    seeds[b + v] = seed;
                }
                tris[t] = b; tris[t + 1] = b + 1; tris[t + 2] = b + 2; tris[t + 3] = b; tris[t + 4] = b + 2; tris[t + 5] = b + 3;
            }
            var m = new Mesh { name = "IMAGO_Ash" };
            m.vertices = verts;
            m.SetUVs(0, corners);
            m.SetUVs(1, seeds);
            m.triangles = tris;
            ashMesh = m; open = 1f;
            AshAmount(ashK);
            var go = new GameObject("Ash");
            go.transform.SetParent(root, false);
            AddRenderer(go, m, Mats.Ash);
        }

        // ------------------------------------------------------------------ spawn markers

        static void SpawnMarkers(Transform root)
        {
            var sr = new GameObject("Spawn Points").transform;
            sr.SetParent(root.parent, false);
            for (int k = 0; k < ArenaData.Spawns.Count; k++)
            {
                Vector4 sp = ArenaData.Spawns[k];
                bool air = sp.w > 0.5f;
                var go = new GameObject((air ? "Spawn_Air_" : "Spawn_Ground_") + k);
                go.transform.SetParent(sr, false);
                go.transform.position = new Vector3(sp.x, sp.y, sp.z);
                go.AddComponent<SpawnPoint>().air = air;
            }
        }
    }
}
