// IMAGO — картинка поверх кадра (оружие в меню и в колесе, само колесо) и сам кадр. Рисует Ink.Pic и Ink.Whole из OnGUI.
// Свой шейдер нужен потому, что стандартный шейдер GUI в линейном проекте возвращает картинку в sRGB, а экран переводит её ещё раз — выходит пересвет.
Shader "IMAGO/Pic"
{
    Properties
    {
        _MainTex ("Picture", 2D) = "black" {}
    }
    SubShader
    {
        Tags { "Queue"="Overlay" }
        Cull Off ZWrite Off ZTest Always

        // 0 — картинка с прозрачностью; числа в ней — «как на экране» (текстура загружена без перевода цветов)
        Pass
        {
            Blend One OneMinusSrcAlpha
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            #include "ImagoScreen.hlsl"

            sampler2D _MainTex;
            struct appdata { float4 vertex : POSITION; float4 color : COLOR; float2 uv : TEXCOORD0; };
            struct v2f { float4 pos : SV_POSITION; float4 color : COLOR; float2 uv : TEXCOORD0; };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.color = v.color;
                o.uv = v.uv;
                return o;
            }

            float4 frag(v2f i) : SV_Target
            {
                float4 c = tex2D(_MainTex, i.uv);
                float a = c.a * i.color.a;
                return ImagoOver(c.rgb * a, a, 0.12);
            }
            ENDCG
        }

        // 1 — готовый кадр: текстура читается уже в числах проекта, экран сам переведёт их при записи
        Pass
        {
            Blend One Zero
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"

            sampler2D _MainTex;
            struct appdata { float4 vertex : POSITION; float2 uv : TEXCOORD0; };
            struct v2f { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; };

            v2f vert(appdata v)
            {
                v2f o;
                o.pos = UnityObjectToClipPos(v.vertex);
                o.uv = v.uv;
                return o;
            }

            float4 frag(v2f i) : SV_Target { return float4(tex2D(_MainTex, i.uv).rgb, 1.0); }
            ENDCG
        }
    }

    FallBack Off
}
