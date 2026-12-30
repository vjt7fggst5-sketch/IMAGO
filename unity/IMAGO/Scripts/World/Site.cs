using UnityEngine;
using UnityEngine.SceneManagement;

namespace Imago
{
    /// <summary>
    /// Где мы сейчас: поле боя или штаб Голиада. У каждого места своя папка в Resources с файлами одних и тех же имён; общего (рисунок стен, трещины, комнаты за окнами)
    /// у штаба своего нет — берётся у поля боя. Переход — сцена загружается заново: старое место уходит из памяти целиком.
    /// </summary>
    public static class Site
    {
        public const int Square = 0, Base = 1;
        public static int Now;
        /// <summary>Пришли в бой прямо из штаба: главное меню не показывать.</summary>
        public static bool Straight;
        public static bool AtBase { get { return Now == Base; } }
        /// <summary>Костюм на герое. Начало игры, где по штабу ходят без него, поставит false — и он появится в доке.</summary>
        public static bool SuitOn = true;

        static readonly string[] Dirs = { "Arena/", "Base/" };
        // чего у места нет, того и быть не должно: дороги врагов, машины на весу, карта солнца чужого города
        static readonly string[] Own = { "arena_nav", "arena_under", "arena_spawn", "arena_seen", "arena_hang", "arena_cars", "arena_sun" };

        /// <summary>Файл места по имени.</summary>
        public static TextAsset Load(string name)
        {
            var t = Resources.Load<TextAsset>(Dirs[Now] + name);
            if (t == null && Now != Square && System.Array.IndexOf(Own, name) < 0) t = Resources.Load<TextAsset>(Dirs[Square] + name);
            return t;
        }

        /// <summary>Перейти. Кадр застынет, пока место загружается: перед этим меню рисует экран загрузки.</summary>
        public static void Go(int to, bool straight)
        {
            Now = to; Straight = straight;
            NavGrid.Loaded = false;
            Time.timeScale = 1f; Time.fixedDeltaTime = 0.02f;
            moved = true;
#if UNITY_EDITOR
            // в редакторе сцены может не быть в списке сборки — грузим по пути
            UnityEditor.SceneManagement.EditorSceneManager.LoadSceneInPlayMode(SceneManager.GetActiveScene().path, new LoadSceneParameters(LoadSceneMode.Single));
#else
            SceneManager.LoadScene(SceneManager.GetActiveScene().buildIndex);
#endif
        }

        static bool moved;

        /// <summary>Новое место построено: сетки и рисунки старого из памяти уходят.</summary>
        public static void Settled()
        {
            if (!moved) return;
            moved = false;
            Resources.UnloadUnusedAssets();
            System.GC.Collect();
        }
    }
}
