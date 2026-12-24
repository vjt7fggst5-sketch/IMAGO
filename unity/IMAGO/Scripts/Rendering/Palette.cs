using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>
    /// Настроение сцены: низкое закатное солнце сквозь смог, холодный небесный свет,
    /// густая тёплая дымка. Все цвета заданы в sRGB, для запекания переводятся в линейные.
    /// </summary>
    public static class Palette
    {
        public static readonly Color SunColor = new Color(1f, 0.64f, 0.42f);
        public static readonly Color AmbSky = new Color(0.36f, 0.39f, 0.48f);
        public static readonly Color AmbGround = new Color(0.22f, 0.18f, 0.16f);
        public static readonly Color Fog = new Color(0.52f, 0.41f, 0.36f);
        public const float FogDensity = 0.0058f;
        public const float SunElevation = 16f;
        public const float SunAzimuth = 205f;

        /// <summary>Направление, в котором летит солнечный свет (от солнца вниз).</summary>
        public static Vector3 SunDir { get; private set; }
        public static Vector3 ToSun { get { return -SunDir; } }

        public static bool LinearSpace { get { return QualitySettings.activeColorSpace == ColorSpace.Linear; } }

        /// <summary>Свет заката: тени от него бросают только враги (включает Gfx.cs).</summary>
        public static Light Sun { get; private set; }

        public static Light Apply(Transform parent)
        {
            Quaternion q = Quaternion.Euler(SunElevation, SunAzimuth, 0f);
            SunDir = q * Vector3.forward;

            RenderSettings.fog = true;
            RenderSettings.fogMode = FogMode.ExponentialSquared;
            RenderSettings.fogDensity = FogDensity;
            RenderSettings.fogColor = Fog;
            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.ambientLight = AmbSky;
            RenderSettings.skybox = null;

            // небо и дымка (ImagoSkyCommon.hlsl): цвета в sRGB, шейдер сам переводит в линейные
            Shader.SetGlobalVector("_ImagoSun", (Vector4)ToSun);
            Shader.SetGlobalVector("_ImagoSunC", (Vector4)SunColor);
            Shader.SetGlobalVector("_ImagoFogC", (Vector4)Fog);
            Shader.SetGlobalFloat("_ImagoFogDensity", FogDensity);

            // как множители, без перевода в линейное (так же, как в запечённом свете)
            Shader.SetGlobalVector("_ImagoAmbSky", (Vector4)AmbSky);
            Shader.SetGlobalVector("_ImagoAmbGround", (Vector4)AmbGround);

            var go = new GameObject("Sun");
            go.transform.SetParent(parent, false);
            go.transform.rotation = q;
            var light = go.AddComponent<Light>();
            light.type = LightType.Directional;
            // Unity переводит цвет света в линейный; подаём так, чтобы итог совпал с запечённым светом мира
            light.color = LinearSpace ? SunColor.gamma : SunColor;
            light.intensity = 1.25f;
            light.shadows = LightShadows.None;
            RenderSettings.sun = light;
            Sun = light;
            return light;
        }
    }
}
