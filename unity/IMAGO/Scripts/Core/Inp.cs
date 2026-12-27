using UnityEngine;
#if ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
using UnityEngine.InputSystem.Controls;
#endif

namespace Imago
{
    public enum K { W, A, S, D, Space, Shift, Ctrl, Q, E, V, R, F1, F2, F3, F4, Esc, F5, F6, F7, F8, N1, N2, N3, N4, N5, N6, X, F, P, Tab,
                    Enter, Up, Down, Left, Right, RShift, RCtrl, Alt, KB, KC, KG, KH, KI, KJ, KK, KL, KM, KN, KO, KT, KU, KY, KZ, Count }

    /// <summary>
    /// Обёртка над вводом: работает и с новой Input System (по умолчанию в Unity 6),
    /// и со старым Input Manager.
    /// </summary>
    public static class Inp
    {
        // ---------------------------------------------------------------- клавиши можно поменять в меню: действие названо своей первой клавишей (K.Q — цепь)
        static K[] map;
        static readonly string[] Names = { "W", "A", "S", "D", "Пробел", "Shift", "Ctrl", "Q", "E", "V", "R", "F1", "F2", "F3", "F4", "Esc", "F5", "F6", "F7", "F8", "1", "2", "3", "4", "5", "6", "X", "F", "P", "Tab",
                                           "Enter", "Вверх", "Вниз", "Влево", "Вправо", "Shift правый", "Ctrl правый", "Alt", "B", "C", "G", "H", "I", "J", "K", "L", "M", "N", "O", "T", "U", "Y", "Z" };

        static void Fresh() { map = new K[(int)K.Count]; for (int i = 0; i < map.Length; i++) map[i] = (K)i; }
        public static void LoadBinds() { Fresh(); for (int i = 0; i < map.Length; i++) map[i] = (K)Mathf.Clamp(PlayerPrefs.GetInt("imago_key" + i, i), 0, map.Length - 1); }
        public static void ResetBinds() { for (int i = 0; i < (int)K.Count; i++) PlayerPrefs.DeleteKey("imago_key" + i); Fresh(); }
        public static void SetBind(K act, K key) { if (map == null) Fresh(); map[(int)act] = key; PlayerPrefs.SetInt("imago_key" + (int)act, (int)key); }
        public static K Bound(K act) { if (map == null) Fresh(); return map[(int)act]; }
        /// <summary>Как называется клавиша этого действия сейчас.</summary>
        public static string Name(K act) { return Lang.T(Names[(int)Bound(act)]); }

        /// <summary>Нажата любая клавиша, которую можно назначить (служебные F1–F8, цифры, Esc и P — нельзя).</summary>
        public static bool AnyDown(out K got)
        {
            for (int i = 0; i < (int)K.Count; i++)
            {
                got = (K)i;
                if ((got >= K.F1 && got <= K.N6) || got == K.P) continue;
                if (RawDown(got)) return true;
            }
            got = K.Esc;
            return false;
        }

        static bool SpareC { get { if (map == null) Fresh(); for (int i = 0; i < map.Length; i++) if (map[i] == K.KC && i != (int)K.KC) return false; return true; } }
        // подкат — ещё и на C, пока она свободна: на тачпаде Ctrl с щелчком — это правая кнопка
        public static bool Held(K k) { return RawHeld(Bound(k)) || (k == K.Ctrl && SpareC && RawHeld(K.KC)); }
        public static bool Down(K k) { return RawDown(Bound(k)) || (k == K.Ctrl && SpareC && RawDown(K.KC)); }
        /// <summary>Клавиши проверки: только в редакторе Unity и только если включены в настройках.</summary>
        public static bool Test(K k) { return GameMenu.TestKeys && RawDown(k); }

        static bool RawHeld(K k)
        {
#if ENABLE_INPUT_SYSTEM
            var kb = Keyboard.current;
            if (kb == null) return false;
            var c = Map(kb, k);
            return c != null && c.isPressed;
#else
            return Input.GetKey(MapLegacy(k));
#endif
        }

        /// <summary>Сама клавиша, без переназначения (для меню).</summary>
        public static bool RawDown(K k)
        {
#if ENABLE_INPUT_SYSTEM
            var kb = Keyboard.current;
            if (kb == null) return false;
            var c = Map(kb, k);
            return c != null && c.wasPressedThisFrame;
#else
            return Input.GetKeyDown(MapLegacy(k));
#endif
        }

        /// <summary>Где мышь, в точках экрана, начало внизу слева.</summary>
        public static Vector2 MousePos()
        {
#if ENABLE_INPUT_SYSTEM
            var m = Mouse.current;
            if (m == null) return Vector2.zero;
            return m.position.ReadValue();
#else
            return new Vector2(Input.mousePosition.x, Input.mousePosition.y);
#endif
        }

        // кнопка, нажатая в меню, не стреляет, пока её не отпустят
        static readonly bool[] eaten = new bool[3];
        static int eatAt = -1;
        public static void EatMouse() { eatAt = Time.frameCount; for (int i = 0; i < 3; i++) eaten[i] = true; }
        public static bool MouseDown(int b)
        {
            if (!RawMouseDown(b) || (eaten[b] && eatAt == Time.frameCount)) return false;
            eaten[b] = false;                                        // нажата заново
            return true;
        }
        public static bool MouseHeld(int b)
        {
            if (!RawMouseHeld(b)) { eaten[b] = false; return false; }
            return !eaten[b] || (RawMouseDown(b) && eatAt != Time.frameCount);
        }

        /// <summary>Сдвиг мыши за кадр, примерно в единицах старой оси "Mouse X".</summary>
        public static Vector2 MouseDelta()
        {
#if ENABLE_INPUT_SYSTEM
            var m = Mouse.current;
            if (m == null) return Vector2.zero;
            return m.delta.ReadValue() * 0.1f;
#else
            return new Vector2(Input.GetAxisRaw("Mouse X"), Input.GetAxisRaw("Mouse Y"));
#endif
        }

        static bool RawMouseDown(int button)
        {
#if ENABLE_INPUT_SYSTEM
            var m = Mouse.current;
            if (m == null) return false;
            switch (button)
            {
                case 0: return m.leftButton.wasPressedThisFrame;
                case 1: return m.rightButton.wasPressedThisFrame;
                default: return m.middleButton.wasPressedThisFrame;
            }
#else
            return Input.GetMouseButtonDown(button);
#endif
        }

        static bool RawMouseHeld(int button)
        {
#if ENABLE_INPUT_SYSTEM
            var m = Mouse.current;
            if (m == null) return false;
            switch (button)
            {
                case 0: return m.leftButton.isPressed;
                case 1: return m.rightButton.isPressed;
                default: return m.middleButton.isPressed;
            }
#else
            return Input.GetMouseButton(button);
#endif
        }

#if ENABLE_INPUT_SYSTEM
        static KeyControl Map(Keyboard kb, K k)
        {
            switch (k)
            {
                case K.W: return kb.wKey;
                case K.A: return kb.aKey;
                case K.S: return kb.sKey;
                case K.D: return kb.dKey;
                case K.Space: return kb.spaceKey;
                case K.Shift: return kb.leftShiftKey;
                case K.Ctrl: return kb.leftCtrlKey;
                case K.Q: return kb.qKey;
                case K.E: return kb.eKey;
                case K.V: return kb.vKey;
                case K.R: return kb.rKey;
                case K.F1: return kb.f1Key;
                case K.F2: return kb.f2Key;
                case K.F3: return kb.f3Key;
                case K.F4: return kb.f4Key;
                case K.F5: return kb.f5Key;
                case K.F6: return kb.f6Key;
                case K.F7: return kb.f7Key;
                case K.F8: return kb.f8Key;
                case K.Esc: return kb.escapeKey;
                case K.N1: return kb.digit1Key;
                case K.N2: return kb.digit2Key;
                case K.N3: return kb.digit3Key;
                case K.N4: return kb.digit4Key;
                case K.N5: return kb.digit5Key;
                case K.N6: return kb.digit6Key;
                case K.X: return kb.xKey;
                case K.F: return kb.fKey;
                case K.P: return kb.pKey;
                case K.Tab: return kb.tabKey;
                case K.Enter: return kb.enterKey;
                case K.Up: return kb.upArrowKey;
                case K.Down: return kb.downArrowKey;
                case K.Left: return kb.leftArrowKey;
                case K.Right: return kb.rightArrowKey;
                case K.RShift: return kb.rightShiftKey;
                case K.RCtrl: return kb.rightCtrlKey;
                case K.Alt: return kb.leftAltKey;
                case K.KB: return kb.bKey;
                case K.KC: return kb.cKey;
                case K.KG: return kb.gKey;
                case K.KH: return kb.hKey;
                case K.KI: return kb.iKey;
                case K.KJ: return kb.jKey;
                case K.KK: return kb.kKey;
                case K.KL: return kb.lKey;
                case K.KM: return kb.mKey;
                case K.KN: return kb.nKey;
                case K.KO: return kb.oKey;
                case K.KT: return kb.tKey;
                case K.KU: return kb.uKey;
                case K.KY: return kb.yKey;
                case K.KZ: return kb.zKey;
            }
            return null;
        }
#else
        static KeyCode MapLegacy(K k)
        {
            switch (k)
            {
                case K.W: return KeyCode.W;
                case K.A: return KeyCode.A;
                case K.S: return KeyCode.S;
                case K.D: return KeyCode.D;
                case K.Space: return KeyCode.Space;
                case K.Shift: return KeyCode.LeftShift;
                case K.Ctrl: return KeyCode.LeftControl;
                case K.Q: return KeyCode.Q;
                case K.E: return KeyCode.E;
                case K.V: return KeyCode.V;
                case K.R: return KeyCode.R;
                case K.F1: return KeyCode.F1;
                case K.F2: return KeyCode.F2;
                case K.F3: return KeyCode.F3;
                case K.F4: return KeyCode.F4;
                case K.F5: return KeyCode.F5;
                case K.F6: return KeyCode.F6;
                case K.F7: return KeyCode.F7;
                case K.F8: return KeyCode.F8;
                case K.Esc: return KeyCode.Escape;
                case K.N1: return KeyCode.Alpha1;
                case K.N2: return KeyCode.Alpha2;
                case K.N3: return KeyCode.Alpha3;
                case K.N4: return KeyCode.Alpha4;
                case K.N5: return KeyCode.Alpha5;
                case K.N6: return KeyCode.Alpha6;
                case K.X: return KeyCode.X;
                case K.F: return KeyCode.F;
                case K.P: return KeyCode.P;
                case K.Tab: return KeyCode.Tab;
                case K.Enter: return KeyCode.Return;
                case K.Up: return KeyCode.UpArrow;
                case K.Down: return KeyCode.DownArrow;
                case K.Left: return KeyCode.LeftArrow;
                case K.Right: return KeyCode.RightArrow;
                case K.RShift: return KeyCode.RightShift;
                case K.RCtrl: return KeyCode.RightControl;
                case K.Alt: return KeyCode.LeftAlt;
                case K.KB: return KeyCode.B;
                case K.KC: return KeyCode.C;
                case K.KG: return KeyCode.G;
                case K.KH: return KeyCode.H;
                case K.KI: return KeyCode.I;
                case K.KJ: return KeyCode.J;
                case K.KK: return KeyCode.K;
                case K.KL: return KeyCode.L;
                case K.KM: return KeyCode.M;
                case K.KN: return KeyCode.N;
                case K.KO: return KeyCode.O;
                case K.KT: return KeyCode.T;
                case K.KU: return KeyCode.U;
                case K.KY: return KeyCode.Y;
                case K.KZ: return KeyCode.Z;
            }
            return KeyCode.None;
        }
#endif
    }
}
