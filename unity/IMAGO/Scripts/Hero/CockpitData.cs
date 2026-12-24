namespace Imago
{
    /// <summary>Части рамы кабины. Сделано cockpit/pack.py — не править руками.</summary>
    public static class CockpitData
    {
        public const float W = 96f, AtlasW = 1824f, AtlasH = 1104f;
        /// <summary>Каждая часть: x0, y0, x1, y1 в единицах рамы; место в атласе x, y, ширина, высота.</summary>
        public static readonly float[] Side = { -99f, -16.5f, -88f, 35f, 6f, 6f, 176f, 824f };
        public static readonly float[] Cons = { -99f, -57f, -32f, -16.5f, 194f, 6f, 1072f, 648f };
        public static readonly float[] Corn = { -99f, 35f, -66f, 57f, 1278f, 6f, 528f, 352f };
        public static readonly float[] Brow = { -60f, 48.4f, -56f, 57f, 538f, 842f, 64f, 138f };
        public static readonly float[] Node = { -32.5f, 41.5f, 0f, 57f, 6f, 842f, 520f, 248f };
        public static readonly float[] Sill = { -28.5f, -57f, -25.5f, -49.6f, 614f, 842f, 48f, 118f };
        /// <summary>Табло: x0, y0, x1, y1.</summary>
        public static readonly float[] Screen = { -92.1f, -52.13f, -62.26f, -42.72f }, Top = { -13.7f, 50.05f, 13.7f, 52.76f };
        /// <summary>Неон карты: x, y, z, размер, цвет — подсвечивает раму, когда герой рядом.</summary>
        public static readonly float[,] Neon =
        {
            { 57.4f, 3.5f, -64.4f, 0.95f, 1f, 0.64f, 0.18f },
            { -41f, 5.9f, 11.2f, 2.6f, 1f, 0.34f, 0.16f },
            { -47.6f, 5.7f, 11.2f, 1.05f, 0.22f, 0.84f, 1f },
            { -33.1f, 11.2f, 10.6f, 3.8f, 1f, 0.62f, 0.18f },
            { -33f, 12.4f, -10.5f, 3.8f, 1f, 0.28f, 0.65f },
            { 42.4f, 5.7f, 13.2f, 2.5f, 0.25f, 1f, 0.55f },
            { 37.1f, 12.2f, -12.4f, 3.6f, 0.62f, 0.32f, 1f },
            { 12.5f, 7.3f, 78f, 3.2f, 0.25f, 0.78f, 1f },
            { 11.2f, 6f, -60f, 2.4f, 0.25f, 1f, 0.55f },
            { -10.6f, 7.2f, -68f, 2.8f, 0.62f, 0.32f, 1f },
            { -11.2f, 5.9f, -51f, 1.1f, 0.22f, 0.84f, 1f },
            { 21.8f, 6f, -79f, 2.7f, 1f, 0.34f, 0.16f },
            { -21.2f, 6.6f, -54f, 1.3f, 0.66f, 0.32f, 1f },
            { -45.1f, 8.6f, -86f, 3f, 0.25f, 0.78f, 1f },
            { 64.7f, 15.5f, 30f, 4f, 1f, 0.28f, 0.65f },
            { -111.2f, 7.6f, -88f, 1.2f, 1f, 0.64f, 0.18f },
            { -12.7f, 9f, 75f, 3f, 1f, 0.62f, 0.18f },
        };
    }
}
