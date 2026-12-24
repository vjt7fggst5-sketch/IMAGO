// IMAGO — рама кабины вокруг экрана. Свет на ней посчитан лучами заранее, по слоям: небо, спереди, слева, справа, табло, светящийся контур, лампы.
// Здесь слои складываются с тем светом, который сейчас вокруг героя (HeroHud.cs). Тот же расчёт — js/game/cockpit.js.
// Рисуется поверх кадра из OnGUI: цвета — как на экране (sRGB). Красный канал вершины: 1 — зеркальная, правая половина.
Shader "IMAGO/Cockpit"
{
    Properties
    {
        _MainTex ("Light 1", 2D) = "black" {}
        _Tex2 ("Light 2", 2D) = "black" {}
        _Tex3 ("Lamps and Cover", 2D) = "black" {}
        _Tex4 ("Colour", 2D) = "gray" {}
    }

    SubShader
    {
        Tags { "Queue"="Overlay" }
        Cull Off ZWrite Off ZTest Always
        Blend SrcAlpha OneMinusSrcAlpha
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #pragma target 3.0
            #include "UnityCG.cginc"
            #include "ImagoScreen.hlsl"
            sampler2D _MainTex;
            sampler2D _Tex2;
            sampler2D _Tex3;
            sampler2D _Tex4;
            float4 _Sky;
            float4 _Front;
            float4 _LeftL;
            float4 _RightL;
            float4 _Scr;
            float4 _Led;
            float4 _LampA;
            float4 _LampB;
            float4 _LampC;
            float4 _LampD;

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
                float3 a = tex2D(_MainTex, i.uv).rgb, b = tex2D(_Tex2, i.uv).rgb, l = tex2D(_Tex3, i.uv).rgb, ch = tex2D(_Tex4, i.uv).rgb * 2.0;
                float al = smoothstep(0.03, 0.97, l.g), m = step(0.5, i.color.r);
                clip(al - 0.004);
                a = a * a * float3(2.0, 3.0, 3.0);
                b = b * b * float3(3.0, 2.0, 3.0);
                float2 lm = l.rb * l.rb * 3.0;
                float gl = smoothstep(0.80, 0.95, b.g);               // само табло: тёмное стекло
                a *= 1.0 - 0.55 * gl;
                b.r *= 1.0 - 0.55 * gl;
                float3 g = _Sky.rgb * a.r + _Front.rgb * a.g + lerp(_LeftL.rgb, _RightL.rgb, m) * a.b + lerp(_RightL.rgb, _LeftL.rgb, m) * b.r;
                float hi = smoothstep(0.50, 1.25, max(g.r, max(g.g, g.b)));
                float3 c = g * lerp(ch, float3(1.0, 1.0, 1.0), hi), t = ch * 0.5 + 0.5;
                c += (_Scr.rgb * b.g * (1.0 - 0.86 * gl) + _Led.rgb * b.b + lerp(_LampA.rgb, _LampC.rgb, m) * lm.x + lerp(_LampB.rgb, _LampD.rgb, m) * lm.y) * t;
                float k = max(c.r, max(c.g, c.b));
                if (k > 0.75) c *= (0.75 + (k - 0.75) / (1.0 + (k - 0.75) * 0.8)) / k;
                if (k > 1.0) c = lerp(c, float3(1.0, 1.0, 1.0), smoothstep(1.0, 4.0, k) * 0.7);
                return float4(ImagoScreen(pow(max(c, 0.0), 0.4545)), al);
            }
            ENDCG
        }
    }

    FallBack Off
}
