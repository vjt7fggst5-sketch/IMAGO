#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.Reflection;
using UnityEngine;

namespace Imago
{
    /// <summary>
    /// Второй и следующие запуски в редакторе. Новые Unity по умолчанию не перезагружают код при нажатии Play: всё, что лежит в static,
    /// остаётся от прошлой игры — старые враги, уничтоженные картинки, чужие подписки. Здесь перед первым запуском запоминаем, какими эти
    /// поля были, а перед следующими возвращаем. В собранной игре не нужно: она каждый раз стартует с нуля.
    /// </summary>
    static class Fresh
    {
        class Note { public FieldInfo field; public object value; public bool clear; }
        static List<Note> notes;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.SubsystemRegistration)]
        static void Start()
        {
            if (notes == null) { Remember(); return; }
            for (int i = 0; i < notes.Count; i++)
            {
                Note n = notes[i];
                try
                {
                    Array was = n.value as Array;
                    if (!n.field.IsInitOnly) n.field.SetValue(null, was != null ? was.Clone() : n.value);
                    else if (was != null) Array.Copy(was, (Array)n.field.GetValue(null), was.Length);
                    else if (n.clear) Clear(n.field.GetValue(null));
                }
                catch (Exception e) { Debug.LogWarning("IMAGO: поле " + n.field.Name + " не вернулось к началу: " + e.Message); }
            }
        }

        static void Remember()
        {
            notes = new List<Note>();
            Type[] all = typeof(Fresh).Assembly.GetTypes();
            for (int k = 0; k < all.Length; k++)
            {
                Type t = all[k];
                if (t.Namespace != "Imago" || t == typeof(Fresh) || t.IsEnum || t.ContainsGenericParameters || t.Name.IndexOf('<') >= 0) continue;
                FieldInfo[] fields = t.GetFields(BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly);
                for (int i = 0; i < fields.Length; i++)
                {
                    FieldInfo f = fields[i];
                    if (f.IsLiteral) continue;
                    object v;
                    try { v = f.GetValue(null); } catch (Exception) { continue; }
                    Array a = v as Array;
                    bool empty = f.IsInitOnly && a == null && v is IEnumerable && !(v is string) && !((IEnumerable)v).GetEnumerator().MoveNext();
                    if (f.IsInitOnly && a == null && !empty) continue;
                    notes.Add(new Note { field = f, value = a != null ? a.Clone() : f.IsInitOnly ? null : v, clear = empty });
                }
            }
        }

        static void Clear(object o)
        {
            MethodInfo m = o != null ? o.GetType().GetMethod("Clear", Type.EmptyTypes) : null;
            if (m != null) m.Invoke(o, null);
        }
    }
}
#endif
