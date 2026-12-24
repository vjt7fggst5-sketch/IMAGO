// IMAGO — тонкие линии и дуги поверх кадра: прицел, полоса босса, метки. Рисует Scripts/Hero/Ink.cs из OnGUI, цвета — как на экране (sRGB).
// TEXCOORD0: расстояние до середины линии, половина толщины, ширина мягкого края (всё в точках экрана).
Shader "IMAGO/Ink"
{
    Properties { }
    SubShader
    {
        Tags { "Queue"="Overlay" }
        Cull Off ZWrite Off ZTest Always
        Blend One OneMinusSrcAlpha
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            #include "ImagoScreen.hlsl"

            struct appdata { float4 vertex : POSITION; float4 color : COLOR; float3 a : TEXCOORD0; };
            struct v2f { float4 pos : SV_POSITION; float4 color : COLOR; float3 a : TEXCOORD0; };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.color = v.color;
                o.a = v.a;
                return o;
            }

            float4 frag(v2f i) : SV_Target
            {
                float k = clamp((i.a.y - abs(i.a.x)) / max(i.a.z, 0.001) + 0.5, 0.0, 1.0);
                k *= i.color.a;
                return ImagoOver(i.color.rgb * k, k, 0.45);
            }
            ENDCG
        }
    }

    FallBack Off
}
