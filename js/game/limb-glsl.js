// Рисунок сколов: край среза на теле, трещины до отрыва, кольцо свежего мрамора и мясо внутри. Общий для тела и для среза — поэтому края совпадают точка в точку.
export const LIMBS = 7, ROW = 4 + LIMBS * 3;                     // в ряду позы: 4 точки общих, по три на каждую часть, дальше кости
// высота скола по кругу: ломаная с неровным шагом, как у разбитого камня. d — направление от оси, sd — зерно
export const RIM_GLSL = `
  float rh(float n){ n = fract(n * 0.1031 + 0.173); n *= n + 33.33; n *= n + n; return fract(n); }      // без синуса: вершинный и точечный шейдеры обязаны получить одно и то же, иначе кольцо разойдётся с краем кожи
  float rimLine(float x, float n, float sd){ float i = floor(x), a, b; a = i + (rh(mod(i, n) + sd) - 0.5) * 0.62; if (x < a) i -= 1.0; else { b = i + 1.0 + (rh(mod(i + 1.0, n) + sd) - 0.5) * 0.62; if (x >= b) i += 1.0; }
    float i0 = mod(i + n, n), i1 = mod(i + 1.0 + n, n); a = i + (rh(i0 + sd) - 0.5) * 0.62; b = i + 1.0 + (rh(i1 + sd) - 0.5) * 0.62; return mix(rh(i0 * 1.7 + sd * 2.3 + 11.0), rh(i1 * 1.7 + sd * 2.3 + 11.0), clamp((x - a) / (b - a), 0.0, 1.0)) * 2.0 - 1.0; }
  float rimH(vec2 d, float sd){ float a = atan(d.y, d.x) / 6.2831853 + 0.5; return rimLine(a * 8.0, 8.0, sd) * 0.80 + rimLine(a * 21.0, 21.0, sd + 5.7) * 0.20; }
`;
// Истлевание: f от 0 до 1 — дыры открываются по всему телу сразу и съедают его дотла. x — точка в покое, метры. Меньше нуля — здесь уже пусто, рядом с нулём — рыхлый край.
export const ASH_GLSL = `
  float ah(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float an3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(ah(i), ah(i + vec3(1.0, 0.0, 0.0)), f.x), mix(ah(i + vec3(0.0, 1.0, 0.0)), ah(i + vec3(1.0, 1.0, 0.0)), f.x), f.y), mix(mix(ah(i + vec3(0.0, 0.0, 1.0)), ah(i + vec3(1.0, 0.0, 1.0)), f.x), mix(ah(i + vec3(0.0, 1.0, 1.0)), ah(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z); }
  float ashLeft(vec3 x, float f){ return (an3(x * 15.0 + 5.0) * 0.40 + an3(x * 33.0 + 3.1) * 0.35 + an3(x * 76.0 + 7.7) * 0.25 - 0.5) * 1.9 + 0.5 - (f * 1.36 - 0.18); }
  vec3 ashCurl(vec3 x, float f){ return sin(x.yzx * 21.0 + x.zxy * 13.0 + 1.7) * 0.020 * f * f; }      // то, что ещё держится, коробится, как лист над костром
  vec3 ashLook(vec3 c, float left, vec3 L, vec3 x){ float e = smoothstep(0.17, 0.02, left), r = smoothstep(0.045, 0.0, left); c = mix(c, vec3(0.80, 0.765, 0.73) * (0.72 + 0.5 * an3(x * 90.0)) * L, e * 0.88); return c + vec3(0.95, 0.52, 0.24) * r * 0.30; }
`;
export const CRACK_GLSL = `
  vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  // клетки разлома: x — до границы, y — номер клетки
  vec2 shard(vec3 x){ vec3 i = floor(x - 0.5), f = x - i; float a = 9.0, b = 9.0, id = 0.0; for (int k = 0; k < 8; k++){ vec3 g = vec3(float(k & 1), float((k >> 1) & 1), float(k >> 2)), h = h33(i + g), r = g + 0.18 + h * 0.64 - f; float d = dot(r, r); if (d < a){ b = a; a = d; id = h.x + h.y * 3.0; } else if (d < b) b = d; } return vec2(sqrt(b) - sqrt(a), fract(id * 7.31)); }
`;
