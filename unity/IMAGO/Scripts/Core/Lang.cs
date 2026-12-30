using System;
using System.Collections.Generic;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Язык игры. Сразу английский; русский включается в настройках. Весь перевод — Resources/Lang/en.txt (русская строка, табуляция, английская):
    /// его собирает unity_export/lang.py из словаря приложения. В коде строки русские, а переводятся там, где рисуются.
    /// </summary>
    public static class Lang
    {
        static bool ready, en = true;
        static Dictionary<string, string> words, loud;      // loud — то же заглавными: в меню и на приборах строки бывают и так, и так

        /// <summary>Английский включён.</summary>
        public static bool En { get { if (!ready) Start(); return en; } }
        /// <summary>Хвост имени у картинок с надписями: вывески города, наклейки на оружии.</summary>
        public static string Tail { get { return En ? "_en" : ""; } }

        static void Start()
        {
            ready = true;
            en = PlayerPrefs.GetInt("imago_lang", 0) == 0;
        }

        /// <summary>Переключить: сразу меняются и меню, и вывески города, и наклейки на оружии.</summary>
        public static void Set(bool english)
        {
            if (english == En) return;
            en = english;
            PlayerPrefs.SetInt("imago_lang", en ? 0 : 1);
            ArenaData.Repaint(); HangCars.Repaint(); DockArms.Repaint(); GunModel.Repaint();
        }

        static void Load()
        {
            words = new Dictionary<string, string>(); loud = new Dictionary<string, string>();
            var ta = Resources.Load<TextAsset>("Lang/en");
            if (ta == null) { Debug.LogError("IMAGO: нет Resources/Lang/en.txt — игра будет на русском."); return; }
            foreach (string line in ta.text.Split('\n'))
            {
                int t = line.IndexOf('\t');
                if (t <= 0) continue;
                string a = line.Substring(0, t).Replace("\\n", "\n"), b = line.Substring(t + 1).TrimEnd('\r').Replace("\\n", "\n");
                words[a] = b;
                if (!loud.ContainsKey(a.ToUpper())) loud[a.ToUpper()] = b;
            }
        }

        static bool Russian(string s)
        {
            for (int i = 0; i < s.Length; i++) { char c = s[i]; if (c >= 'А' && c <= 'я' || c == 'ё' || c == 'Ё') return true; }
            return false;
        }

        /// <summary>Перевести строку. Нет в словаре — остаётся как есть.</summary>
        public static string T(string s)
        {
            if (string.IsNullOrEmpty(s) || !En || !Russian(s)) return s;
            if (words == null) Load();
            string v;
            if (words.TryGetValue(s, out v)) return v;
            string k = s.Trim();
            if (words.TryGetValue(k, out v)) { v = s.Replace(k, v); words[s] = v; return v; }      // пробелы по краям остаются
            string u = k.ToUpper();
            if (!loud.TryGetValue(u, out v)) return s;
            if (k == u && k.Length > 1) v = v.ToUpper();
            else if (v.Length > 1 && v == v.ToUpper()) v = v.Substring(0, 1) + v.Substring(1).ToLower();
            v = s.Replace(k, v); words[s] = v;
            return v;
        }
    }
}
