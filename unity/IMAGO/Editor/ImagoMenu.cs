using System.IO;
using UnityEditor;
using UnityEditor.Build;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;

namespace Imago.EditorTools
{
    /// <summary>Меню IMAGO в верхней панели Unity: играть, открыть сцену, собрать отдельную игру.</summary>
    public static class ImagoMenu
    {
        const string ScenePath = "Assets/IMAGO/Scenes/Arena.unity";
        /// <summary>Номер обновления: после Import новой версии меню само предлагает собрать игру на рабочий стол.</summary>
        const string Version = Updater.Version;

        // первый раз сам предлагает сыграть, после обновления — собрать игру заново
        [InitializeOnLoadMethod]
        static void FirstRun() { EditorApplication.delayCall += Ask; }

        static void Ask()
        {
            if (Application.isBatchMode || EditorApplication.isPlayingOrWillChangePlaymode || SessionState.GetString("imago_asked", "") == Version) return;
            if (EditorApplication.isCompiling || EditorApplication.isUpdating) { EditorApplication.delayCall += Ask; return; }      // ещё импортирует
            SessionState.SetString("imago_asked", Version);
            Tell();
            if (File.Exists(ScenePath))
            {
                if (EditorPrefs.GetString("imago_built", "") == Version) return;
                if (EditorUtility.DisplayDialog("IMAGO", "IMAGO " + Version + " is installed.\n\nBuild the game and put it on the Desktop? The old IMAGO there will be replaced.", "Build", "Later")) BuildGame();
                return;
            }
            if (EditorUtility.DisplayDialog("IMAGO", "The game is ready. Play now?\n\nLater you can start it from the IMAGO menu at the top.", "Play", "Later")) Play();
        }

        [MenuItem("IMAGO/Play", false, 1)]
        static void Play()
        {
            if (EditorApplication.isPlaying) return;
            if (Open()) EditorApplication.isPlaying = true;
        }

        [MenuItem("IMAGO/Open scene", false, 2)]
        static void OpenScene() { Open(); }

        [MenuItem("IMAGO/Build game", false, 20)]
        static void BuildGame()
        {
            if (EditorApplication.isPlaying) { EditorUtility.DisplayDialog("IMAGO", "Stop the game first (the Play button).", "OK"); return; }
            if (!Open()) return;
            BuildTarget target = EditorUserBuildSettings.activeBuildTarget;
            string file = target == BuildTarget.StandaloneOSX ? "IMAGO.app" : target == BuildTarget.StandaloneLinux64 ? "IMAGO.x86_64" : "IMAGO.exe";
            if (target != BuildTarget.StandaloneOSX && target != BuildTarget.StandaloneLinux64 && target != BuildTarget.StandaloneWindows64 && target != BuildTarget.StandaloneWindows)
            {
                EditorUtility.DisplayDialog("IMAGO", "The build target is not a computer. Open File → Build Profiles and switch to Windows, Mac, Linux.", "OK");
                return;
            }
            string path = "Builds/IMAGO/" + file;
            if (!Make(path, target)) { EditorUtility.DisplayDialog("IMAGO", "The build failed. Open Window → General → Console and send the first red line.", "OK"); return; }
            EditorPrefs.SetString("imago_built", Version);
            if (target == BuildTarget.StandaloneOSX && ToDesktop(path) != null) EditorUtility.DisplayDialog("IMAGO", "Done. The game is on the Desktop: IMAGO.", "OK");
            else EditorUtility.RevealInFinder(path);
        }

        static bool Make(string path, BuildTarget target)
        {
            PlayerSettings.productName = "IMAGO";
            PlayerSettings.fullScreenMode = FullScreenMode.FullScreenWindow;
            Look();
            Tell();
            Directory.CreateDirectory("Builds/IMAGO");
            BuildReport report = BuildPipeline.BuildPlayer(new BuildPlayerOptions { scenes = new[] { ScenePath }, locationPathName = path, target = target, options = BuildOptions.None });
            return report.summary.result == BuildResult.Succeeded;
        }

        /// <summary>Кнопка «Обновление» в игре: update.sh уже положил новые файлы и запустил Unity без окна (-executeMethod). Ответ — в built.txt.</summary>
        public static void BuildAfterUpdate()
        {
            string say = "fail";
            try
            {
                string path = "Builds/IMAGO/IMAGO.app";
                if (Open() && Make(path, BuildTarget.StandaloneOSX))
                {
                    EditorPrefs.SetString("imago_built", Version);
                    string desk = ToDesktop(path);
                    say = "ok " + (desk != null ? desk : Path.GetFullPath(path));
                }
            }
            catch (System.Exception e) { say = "fail " + e.Message.Replace("\n", " "); }
            File.WriteAllText(Updater.Dir + "/built.txt", say + "\n");
            EditorApplication.Exit(say.StartsWith("ok") ? 0 : 1);
        }

        // где лежит проект и какой Unity его собирает — чтобы игра могла обновить себя сама
        static void Tell()
        {
            try
            {
                Directory.CreateDirectory(Updater.Dir);
                File.WriteAllText(Updater.Dir + "/unity.txt", Path.GetFullPath(".") + "\n" + EditorApplication.applicationPath + "\n");
            }
            catch (System.Exception e) { Debug.LogWarning("IMAGO: update — " + e.Message); }
        }

        // значок игры; Mono — игре нужно запускать скрипт обновления
        static void Look()
        {
            try
            {
                PlayerSettings.SetScriptingBackend(NamedBuildTarget.Standalone, ScriptingImplementation.Mono2x);
                Texture2D icon = AssetDatabase.LoadAssetAtPath<Texture2D>("Assets/IMAGO/Icon/imago.png");
                if (icon == null) return;
                int[] sizes = PlayerSettings.GetIconSizes(NamedBuildTarget.Standalone, IconKind.Application);
                var icons = new Texture2D[sizes.Length];
                for (int i = 0; i < icons.Length; i++) icons[i] = icon;
                PlayerSettings.SetIcons(NamedBuildTarget.Unknown, new[] { icon }, IconKind.Any);      // «Default Icon»: одной строки ниже Unity 6 мало, в сборку уходит значок Unity (ошибка UUM-77623)
                PlayerSettings.SetIcons(NamedBuildTarget.Standalone, icons, IconKind.Application);
            }
            catch (System.Exception e) { Debug.LogWarning("IMAGO: icon — " + e.Message); }
        }

        // готовую игру — на рабочий стол, вместо прежней; прежнюю убираем, только когда новая уже целиком рядом. Не вышло — null
        static string ToDesktop(string path)
        {
            try
            {
                string desk = System.Environment.GetEnvironmentVariable("HOME") + "/Desktop";
                if (!Directory.Exists(desk)) return null;
                string fresh = desk + "/.IMAGO_new.app", to = desk + "/IMAGO.app";
                if (Directory.Exists(fresh)) FileUtil.DeleteFileOrDirectory(fresh);
                var how = new System.Diagnostics.ProcessStartInfo("/usr/bin/ditto", "\"" + Path.GetFullPath(path) + "\" \"" + fresh + "\"") { UseShellExecute = false, CreateNoWindow = true };
                using (System.Diagnostics.Process p = System.Diagnostics.Process.Start(how))
                {
                    p.WaitForExit();
                    if (p.ExitCode != 0) return null;
                }
                if (Directory.Exists(to)) FileUtil.DeleteFileOrDirectory(to);
                Directory.Move(fresh, to);
                Face(to);
                return to;
            }
            catch (System.Exception e) { Debug.LogWarning("IMAGO: Desktop — " + e.Message); return null; }
        }

        // свой значок поверх готовой игры — как вставить его в «Свойствах» Finder: macOS не держит в памяти старый и не кладёт на серую подложку. Не вышло — останется тот, что в сборке
        static void Face(string app)
        {
            try
            {
                string png = Path.GetFullPath("Assets/IMAGO/Icon/imago.png");
                if (!File.Exists(png)) return;
                string js = "ObjC.import('AppKit'); var i = $.NSImage.alloc.initWithContentsOfFile('" + png.Replace("'", "\\'") + "'); $.NSWorkspace.sharedWorkspace.setIconForFileOptions(i, '" + app.Replace("'", "\\'") + "', 0);";
                var how = new System.Diagnostics.ProcessStartInfo("/usr/bin/osascript", "-l JavaScript -e \"" + js + "\"") { UseShellExecute = false, CreateNoWindow = true };
                using (System.Diagnostics.Process p = System.Diagnostics.Process.Start(how)) p.WaitForExit(15000);
                using (System.Diagnostics.Process p = System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo("/usr/bin/touch", "\"" + app + "\"") { UseShellExecute = false, CreateNoWindow = true })) p.WaitForExit(5000);
            }
            catch (System.Exception e) { Debug.LogWarning("IMAGO: icon — " + e.Message); }
        }

        // открыть сцену арены; если её ещё нет — создать
        static bool Open()
        {
            if (EditorSceneManager.GetActiveScene().path == ScenePath) return true;
            if (!Application.isBatchMode && !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo()) return false;
            if (File.Exists(ScenePath)) { EditorSceneManager.OpenScene(ScenePath, OpenSceneMode.Single); return true; }
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            var go = new GameObject("IMAGO_Arena");
            go.AddComponent<ImagoArena>();
            Directory.CreateDirectory(Path.GetDirectoryName(ScenePath));
            EditorSceneManager.SaveScene(scene, ScenePath);
            AssetDatabase.Refresh();
            Selection.activeGameObject = go;
            return true;
        }
    }
}
