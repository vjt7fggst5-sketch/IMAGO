using UnityEngine;
using UnityEngine.Rendering;

namespace Imago
{
    /// <summary>Материалы карты: по одному на шейдер IMAGO.</summary>
    public static class Mats
    {
        public static Material World, WorldCut, Gloss, Puddle, Sky, Smoke, Ash, Shield, Flame, Beam;

        public static void Build()
        {
            Shader retro = Find("IMAGO/Retro");
            Shader skyProc = Find("IMAGO/SkyProc");

            World = new Material(retro) { name = "IMAGO_World" };
            World.SetTexture("_MainTex", ArenaData.Atlas != null ? ArenaData.Atlas : Tex.White);
            World.SetFloat("_EmissionStrength", 3f);        // окна и неон: шейдер считает «как на экране», число то же, что в приложении
            World.SetTexture("_EmisTex", ArenaData.Emission != null ? ArenaData.Emission : Texture2D.blackTexture);
            WorldCut = new Material(Find("IMAGO/Grates")) { name = "IMAGO_World_Grates", renderQueue = 2450 };      // решётки с дырами — свой шейдер, иначе видеокарта рисовала бы и закрытые стены
            WorldCut.CopyPropertiesFromMaterial(World);
            WorldCut.renderQueue = 2450;

            Gloss = new Material(Find("IMAGO/Gloss")) { name = "IMAGO_Gloss" };          // машины, челнок, тёмные стёкла
            Gloss.SetTexture("_MainTex", ArenaData.Atlas != null ? ArenaData.Atlas : Tex.White);

            Puddle = new Material(Find("IMAGO/Puddle")) { name = "IMAGO_Puddle" };      // лужи на дорогах

            Sky = new Material(skyProc) { name = "IMAGO_Sky", renderQueue = 1000 };

            Shield = new Material(Find("IMAGO/Shield")) { name = "IMAGO_Shield", renderQueue = 3010 };
            Flame = new Material(Find("IMAGO/Flame")) { name = "IMAGO_Flame", renderQueue = 3005 };
            Smoke = new Material(Find("IMAGO/Smoke")) { name = "IMAGO_Smoke", renderQueue = 3000 };
            Beam = new Material(Find("IMAGO/Beam")) { name = "IMAGO_Beam", renderQueue = 3002 };
            Ash = new Material(Find("IMAGO/Ash")) { name = "IMAGO_Ash", renderQueue = 3006 };
        }

        static Shader Find(string name)
        {
            Shader s = Shader.Find(name);
            if (s != null) return s;
            Debug.LogError("IMAGO: не найден шейдер '" + name + "'. Проверь, что папка Assets/IMAGO/Resources на месте и проект создан на шаблоне Universal 3D (URP).");
            s = Shader.Find("Universal Render Pipeline/Unlit");
            if (s == null) s = Shader.Find("Unlit/Texture");
            return s;
        }
    }
}
