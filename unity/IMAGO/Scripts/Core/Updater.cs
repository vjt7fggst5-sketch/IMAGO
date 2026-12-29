using System;
using System.IO;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Обновление из самой игры (только Mac): спрашивает у GitHub, есть ли новая версия, скачивает проект, собирает игру тем же Unity, что стоит на этом маке, и перезапускается.
    /// Всю работу делает Resources/Update/update.txt (bash), здесь — запуск и ход дела. Папка обмена: ~/Library/Application Support/IMAGO.
    /// </summary>
    public static class Updater
    {
        public const string Version = "3.13.0";
        public enum St { Off, Checking, Latest, New, NoNet, Working, Ready, Failed }
        public static St State { get; private set; }
        /// <summary>Номер новой версии и что в ней.</summary>
        public static string Next = "", NotesEn = "", NotesRu = "";
        /// <summary>load, copy, build — что делает сейчас.</summary>
        public static string Step = "";
        /// <summary>Почему не вышло и подробность.</summary>
        public static string Reason = "", Detail = "";
        /// <summary>Сколько скачано, 0..1; сколько секунд идёт.</summary>
        public static float Part, Clock;
        static float poll;
        static string app = "";

        public static string Dir { get { return Environment.GetEnvironmentVariable("HOME") + "/Library/Application Support/IMAGO"; } }
        public static bool Busy { get { return State == St.Working || State == St.Ready; } }

        /// <summary>При запуске игры: положить скрипт и тихо спросить про новую версию.</summary>
        public static void Begin()
        {
            State = St.Off;
            if (Application.platform != RuntimePlatform.OSXPlayer) return;
            var ta = Resources.Load<TextAsset>("Update/update");
            if (ta == null) return;
            try
            {
                Directory.CreateDirectory(Dir);
                File.WriteAllText(Dir + "/update.sh", ta.text.Replace("\r", ""));
            }
            catch (Exception e) { Debug.LogWarning("IMAGO: обновление — " + e.Message); return; }
            Check();
        }

        public static void Check()
        {
            if (Busy) return;
            Clear("check.txt");
            Clock = 0f; poll = 0f;
            State = Run("update.sh", "check") ? St.Checking : St.NoNet;
        }

        /// <summary>Скачать и собрать новую версию.</summary>
        public static void Install()
        {
            if (Busy) return;
            Clear("status.txt");
            Clock = 0f; poll = 0f; Part = 0f; Step = "load"; Reason = ""; Detail = "";
            if (Run("update.sh", "run")) State = St.Working;
            else { State = St.Failed; Reason = "build"; }
        }

        /// <summary>Закрыть эту игру и открыть новую.</summary>
        public static void Restart()
        {
            if (State != St.Ready) return;
            State = St.Off;
            try { File.WriteAllText(Dir + "/restart.sh", "sleep 2\nopen -n \"" + app + "\"\n"); }
            catch (Exception e) { Debug.LogWarning("IMAGO: обновление — " + e.Message); }
            Run("restart.sh", "");
            Application.Quit();
        }

        /// <summary>Каждый кадр, пока открыто меню.</summary>
        public static void Tick(float dt)
        {
            if (State != St.Checking && State != St.Working) return;
            Clock += dt; poll += dt;
            if (poll < 0.4f) return;
            poll = 0f;
            if (State == St.Checking)
            {
                string c = Read("check.txt");
                if (c == "") { if (Clock > 30f) State = St.NoNet; }
                else if (c.StartsWith("busy")) { State = St.Working; Step = "build"; Clock = 0f; }      // игру закрыли посреди обновления — оно идёт дальше
                else State = c.StartsWith("ok") ? Latest() : St.NoNet;
                return;
            }
            string s = Read("status.txt");
            if (s == "")
            {
                if (Clock > 60f) { State = St.Failed; Reason = "build"; }
                return;
            }
            int k = s.IndexOf(' ');
            string word = k < 0 ? s : s.Substring(0, k), rest = k < 0 ? "" : s.Substring(k + 1);
            if (word == "done") { app = rest; State = St.Ready; }
            else if (word == "fail")
            {
                State = St.Failed;
                k = rest.IndexOf(' ');
                Reason = k < 0 ? rest : rest.Substring(0, k); Detail = k < 0 ? "" : rest.Substring(k + 1);
            }
            else
            {
                Step = word;
                if (word == "load") { int p; int.TryParse(rest, out p); Part = Mathf.Clamp01(p / 100f); }
                if (Clock > 2400f) { State = St.Failed; Reason = "long"; }
            }
        }

        // latest.txt: версия, sha256 списка файлов, что нового по-английски, по-русски
        static St Latest()
        {
            string[] l = Read("latest.txt").Split('\n');
            if (l.Length < 2) return St.NoNet;
            Next = l[0].Trim();
            NotesEn = l.Length > 2 ? l[2].Trim() : ""; NotesRu = l.Length > 3 ? l[3].Trim() : "";
            return Number(Next) > Number(Version) ? St.New : St.Latest;
        }

        // 3.10.2 → 3010002
        static int Number(string v)
        {
            int n = 0;
            string[] p = v.Split('.');
            for (int i = 0; i < 3; i++)
            {
                int q = 0;
                if (i < p.Length) int.TryParse(p[i], out q);
                n = n * 1000 + q;
            }
            return n;
        }

        static string Read(string name)
        {
            try { string f = Dir + "/" + name; return File.Exists(f) ? File.ReadAllText(f).Trim() : ""; }
            catch (Exception) { return ""; }                         // как раз дописывается — прочитаем в следующий раз
        }

        static void Clear(string name)
        {
            try { File.WriteAllText(Dir + "/" + name, ""); }
            catch (Exception e) { Debug.LogWarning("IMAGO: обновление — " + e.Message); }
        }

        static bool Run(string script, string what)
        {
            try
            {
                var how = new System.Diagnostics.ProcessStartInfo("/bin/bash", "\"" + Dir + "/" + script + "\" " + what) { UseShellExecute = false, CreateNoWindow = true };
                System.Diagnostics.Process.Start(how);
                return true;
            }
            catch (Exception e) { Debug.LogWarning("IMAGO: обновление — " + e.Message); return false; }
        }
    }
}
