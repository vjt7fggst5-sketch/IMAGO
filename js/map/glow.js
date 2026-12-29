// Живой свет и последняя обработка кадра.
// 1) Свет боя: вспышки, взрывы, молнии и снаряды освещают город, врагов, стены и руки. Лампочки собирает буфер эффектов (js/fx/energy.js, Batch.lit).
// 2) Кадр: отражения в лужах, свечение вокруг ярких мест, цвет. Лужу помечает шейдер мира: в прозрачности кадра — сколько отражать.
// Тот же расчёт — в Unity (Resources/ImagoLive.hlsl, ImagoPost.shader, ImagoPuddle.shader). Меняешь здесь — поменяй и там.
import * as THREE from 'three';
import {GLASS, glassU} from './glass.js';

export const LAMPS = 16;                                         // мест под лампочки; сколько из них горит — настройка
// w — точка относительно камеры, n — куда смотрит поверхность
export const LIVE_GLSL = `
  uniform vec4 uLP[${LAMPS}]; uniform vec3 uLC[${LAMPS}]; uniform int uLN;
  vec3 live(vec3 w, vec3 n){
    vec3 s = vec3(0.0);
    for (int i = 0; i < ${LAMPS}; i++){
      if (i >= uLN) break; vec3 d = uLP[i].xyz - w; float k = 1.0 - dot(d, d) * uLP[i].w; if (k <= 0.0) continue;
      s += uLC[i] * (k * k * (0.30 + 0.70 * max(dot(n, normalize(d)), 0.0)));
    }
    return s / (1.0 + 0.42 * max(s.r, max(s.g, s.b)));      // вплотную не выжигает
  }`;

/** Лампочки кадра: set(список из Batch.lamps, камера) выбирает самые заметные. */
export function makeLive(max = LAMPS){
  const P = [], C = [], U = {uLP: {value: P}, uLC: {value: C}, uLN: {value: 0}}, amb = [0, 0, 0], uAmb = {value: new THREE.Vector3()}; for (let i = 0; i < LAMPS; i++){ P.push(new THREE.Vector4()); C.push(new THREE.Vector3()); }
  return {
    get max(){ return max; }, set max(v){ max = Math.max(0, Math.min(LAMPS, v)); },
    U, uAmb,                                                         // uAmb — сколько света падает на самого героя (руки, оружие)
    set(list, n, cam){                                              // координаты игровые: z переворачиваем здесь
      amb[0] = amb[1] = amb[2] = 0; const e = cam.matrixWorld.elements, x = e[12], y = e[13], z = -e[14], fx = -e[8], fy = -e[9], fz = e[10];
      for (let i = 0; i < n; i++){ const l = list[i], dx = l.x - x, dy = l.y - y, dz = l.z - z, d = Math.hypot(dx, dy, dz), back = dx * fx + dy * fy + dz * fz < -l.r; l.s = back ? 0 : l.k * l.r * l.r / (60 + d * d); const q = Math.max(0, 1 - d * d / (l.r * l.r)), a = l.k * q * q * 0.35; amb[0] += l.c[0] * a; amb[1] += l.c[1] * a; amb[2] += l.c[2] * a; }
      let m = 0; for (; m < max; m++){ let b = -1, s = 0.004; for (let i = 0; i < n; i++) if (list[i].s > s){ s = list[i].s; b = i; } if (b < 0) break; const l = list[b]; l.s = 0; P[m].set(l.x - x, l.y - y, -(l.z - z), 1 / (l.r * l.r)); C[m].set(l.c[0] * l.k, l.c[1] * l.k, l.c[2] * l.k); }
      U.uLN.value = m; uAmb.value.set(Math.min(amb[0], 1.5), Math.min(amb[1], 1.5), Math.min(amb[2], 1.5));
    },
  };
}

const VS = 'varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';
// Эффекты боя нарисованы в свою картинку F (rgb — свет, a — сколько закрыто); здесь она ложится на сцену
const SRC = `
  #ifdef FX
  uniform sampler2D tF; vec4 fx(vec2 u){ vec4 f = texture2D(tF, u); float m = max(f.r, max(f.g, f.b)); if (!(m < 9999.0)) return vec4(0.0); if (m > 0.7) f.rgb *= (0.7 + (m - 0.7) / (1.0 + (m - 0.7) * 0.62)) / m; return f; }      // где огня много, цвет не выгорает в белое
  vec3 src(vec2 u){ vec4 f = fx(u); return texture2D(tA, u).rgb * (1.0 - f.a) + f.rgb; }
  #else
  vec3 src(vec2 u){ return texture2D(tA, u).rgb; }
  #endif
`;
const BRIGHT = `uniform sampler2D tA; uniform vec2 uPx; varying vec2 vUv; ${SRC}
  vec3 f(vec2 o){ vec3 c = min(src(vUv + o * uPx), vec3(6.0)); if (!(c.r + c.g + c.b < 20.0)) return vec3(0.0); float m = max(c.r, max(c.g, c.b)), s = m - min(c.r, min(c.g, c.b)); return c * smoothstep(1.0, 1.7, m + s * 0.42); }      // светится то, что ярче белого, и сочный неон
  void main(){ vec3 c = f(vec2(-1.0, -1.0)) + f(vec2(1.0, -1.0)) + f(vec2(-1.0, 1.0)) + f(vec2(1.0, 1.0)); gl_FragColor = vec4(c * 0.25, 1.0); }`;
const DOWN = `uniform sampler2D tA; uniform vec2 uPx; varying vec2 vUv;
  void main(){ vec3 c = texture2D(tA, vUv).rgb * 4.0; c += texture2D(tA, vUv + uPx).rgb + texture2D(tA, vUv - uPx).rgb + texture2D(tA, vUv + vec2(uPx.x, -uPx.y)).rgb + texture2D(tA, vUv - vec2(uPx.x, -uPx.y)).rgb; gl_FragColor = vec4(c / 8.0, 1.0); }`;
const UP = `uniform sampler2D tA; uniform sampler2D tB; uniform vec2 uPx; uniform float uK; varying vec2 vUv;
  void main(){ vec2 h = uPx; vec3 c = texture2D(tA, vUv + vec2(-2.0 * h.x, 0.0)).rgb + texture2D(tA, vUv + vec2(2.0 * h.x, 0.0)).rgb + texture2D(tA, vUv + vec2(0.0, -2.0 * h.y)).rgb + texture2D(tA, vUv + vec2(0.0, 2.0 * h.y)).rgb
      + (texture2D(tA, vUv + vec2(-h.x, h.y)).rgb + texture2D(tA, vUv + h).rgb + texture2D(tA, vUv + vec2(h.x, -h.y)).rgb + texture2D(tA, vUv - h).rgb) * 2.0; gl_FragColor = vec4(texture2D(tB, vUv).rgb + c / 12.0 * uK, 1.0); }`;
// ---- то, что считается по глубине кадра: затенение в углах, лучи солнца в дымке, размытие
// место точки по глубине: луч глаза умножить на расстояние (вместо обратной матрицы на каждую пробу — ответ тот же, а считать впятеро меньше)
const VIEW = `uniform highp sampler2D tD; uniform mat4 uProj; float zAt(float d){ return -uProj[3][2] / (d * 2.0 - 1.0 + uProj[2][2]); } vec3 at(vec2 uv, float d){ float z = zAt(d); return vec3((1.0 - uv * 2.0) * z / vec2(uProj[0][0], uProj[1][1]), z); } float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;
// затенение: сколько вокруг точки того, что её загораживает (радиус в метрах); руки и оружие сами в себе не темнеют
const AO = `varying vec2 vUv; uniform vec2 uPx; ${VIEW}
  void main(){
    float d = texture2D(tD, vUv).x; if (d >= 1.0){ gl_FragColor = vec4(1.0); return; } vec3 p = at(vUv, d); if (p.z > -0.65 || p.z < -90.0){ gl_FragColor = vec4(1.0); return; }
    vec2 ex = vec2(uPx.x, 0.0), ey = vec2(0.0, uPx.y); vec3 r = at(vUv + ex, texture2D(tD, vUv + ex).x) - p, l = p - at(vUv - ex, texture2D(tD, vUv - ex).x), t = at(vUv + ey, texture2D(tD, vUv + ey).x) - p, b = p - at(vUv - ey, texture2D(tD, vUv - ey).x);
    vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(t.z) < abs(b.z) ? t : b)); float R = 0.85, rad = min(R * uProj[1][1] * 0.5 / -p.z, 0.16), a = ign(gl_FragCoord.xy) * 6.2832, o = 0.0; vec2 k = vec2(uPx.x / uPx.y, 1.0) * rad, h = vec2(cos(a), sin(a));
    for (int i = 0; i < TAPS; i++){ float q = (float(i) + 0.5) / float(TAPS); vec2 u = vUv + h * k * q; h = vec2(h.x * -0.7373667 - h.y * 0.6754927, h.x * 0.6754927 + h.y * -0.7373667); float e = texture2D(tD, u).x; if (e >= 1.0) continue; vec3 v = at(u, e); if (v.z > -0.65) continue; v -= p; float vv = dot(v, v); o += max(dot(v, n) - 0.030 + p.z * 0.0020, 0.0) / (vv + 0.030) * max(1.0 - vv / (R * R * 1.3), 0.0); }
    gl_FragColor = vec4(pow(clamp(1.0 - o * 0.80 / float(TAPS), 0.0, 1.0), 2.4), 0.0, 0.0, 1.0); }`;
// лучи: идём от глаза вглубь и спрашиваем у городской карты солнца, освещён ли там воздух
const RAYS = sh => `varying vec2 vUv; uniform mat4 uCam; uniform vec3 uSun; ${VIEW} ${sh}
  void main(){
    float d = texture2D(tD, vUv).x; vec3 p = at(vUv, min(d, 0.99999)); float L = min(length(p), 110.0); vec3 w = mat3(uCam) * normalize(p); float j = ign(gl_FragCoord.xy), a = 0.0, m = 0.0, y0 = uCam[3].y; vec3 s0 = uShSm[3].xyz, sd = mat3(uShSm) * w; s0.z -= uShK.z;      // место на карте солнца вдоль луча — прямая: начало и шаг на метр
    for (int i = 0; i < TAPS; i++){ float u = (float(i) + j) / float(TAPS), t = L * u * u * 0.6 + L * u * 0.4, dt = L / float(TAPS) * (1.2 * u + 0.4), k = dt * exp(-t * 0.010) * mix(0.35, 1.0, exp(-max(y0 + w.y * t, 0.0) / 26.0)); m += k; vec3 q = s0 + sd * t; a += k * (uShK.x < 0.5 || q.z + uShK.z >= 1.0 || q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0 ? 1.0 : texture(uShS, q)); }
    float c = max(dot(w, uSun), 0.0), ph = 0.10 + 0.34 * c * c + 0.80 * pow(c, 9.0); gl_FragColor = vec4((a - 0.56 * m) * 0.0340 * ph * (d >= 1.0 ? 0.45 : 1.0), 0.0, 0.0, 1.0); }`;
const SOFTEN = `varying vec2 vUv; uniform sampler2D tA; uniform vec2 uDir; ${VIEW}
  void main(){ float z = zAt(texture2D(tD, vUv).x), w = 1.0, s = texture2D(tA, vUv).r; for (int i = -REACH; i <= REACH; i++){ if (i == 0) continue; vec2 u = vUv + uDir * float(i); float k = exp(-abs(zAt(texture2D(tD, u).x) - z) / (0.12 - z * 0.03)) * (1.0 - abs(float(i)) / float(REACH + 1)); s += texture2D(tA, u).r * k; w += k; } gl_FragColor = vec4(s / w, 0.0, 0.0, 1.0); }`;
const SMEAR = `varying vec2 vUv; uniform sampler2D tA; uniform mat4 uCam; uniform mat4 uWas; uniform float uK; ${VIEW}
  void main(){ vec3 p = at(vUv, texture2D(tD, vUv).x), c = texture2D(tA, vUv).rgb; if (p.z < -0.7){ vec4 q = uWas * (uCam * vec4(p, 1.0)); vec2 v = (vUv - (q.xy / q.w * 0.5 + 0.5)) * uK; float l = length(v); if (l > 0.035) v *= 0.035 / l; if (l > 0.0006){ float j = ign(gl_FragCoord.xy) - 0.5; for (int i = 1; i < 8; i++) c += texture2D(tA, vUv - v * ((float(i) + j) / 8.0)).rgb; c /= 8.0; } } gl_FragColor = vec4(c, 1.0); }`;
const FINAL = `uniform sampler2D tA; uniform sampler2D tB; uniform float uBloom; uniform float uTime; uniform vec4 uTone; uniform vec2 uPx;      // uTone: яркость, контраст, сочность, резкость
  #ifdef AO
  uniform sampler2D tO;
  #endif
  #ifdef WARP
  uniform sampler2D tW;
  #endif
  ${SRC}
  #ifdef RAYS
  uniform sampler2D tR; uniform vec3 uRayC;
  #endif
  #ifdef MIRROR
  uniform highp sampler2D tD; uniform mat4 uProj; uniform mat4 uCam; uniform vec3 uSun; uniform vec3 uSunC; uniform sampler2D uSmog;
  #endif
  varying vec2 vUv;
  uniform float uKn; ${GLASS}
  float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  #ifdef MIRROR
  float zAt(float d){ return -uProj[3][2] / (d * 2.0 - 1.0 + uProj[2][2]); } vec3 at(vec2 uv, float d){ float z = zAt(d); return vec3((1.0 - uv * 2.0) * z / vec2(uProj[0][0], uProj[1][1]), z); }
  vec3 dusk(vec3 d){                                                // небо для луж, если отражение не попало в кадр
    float m = max(d.y, 0.0), t = max(dot(d, uSun), 0.0); vec3 c = mix(vec3(0.50, 0.40, 0.36), vec3(0.24, 0.28, 0.38), smoothstep(0.02, 0.55, m)); return c + uSunC * (pow(t, 4.0) * 0.28 + pow(t, 40.0) * 0.6); }
  vec3 mirror(vec3 base, float k, float wet){                       // wet — это мокрая кровь: она гладкая, рябь почти не видна, и отражает тем сильнее, чем положе смотришь
    float d = texture2D(tD, vUv).x; vec3 p = at(vUv, d), v = normalize(p), w = (uCam * vec4(p, 1.0)).xyz;
    vec2 rp = vec2(texture2D(uSmog, w.xz * 0.21 + uTime * 0.021).r, texture2D(uSmog, w.zx * 0.23 - uTime * 0.017).g) - 0.5; if (wet > 0.0){ rp *= 0.30; vec3 fn = normalize(cross(dFdx(w), dFdy(w))); float f = 1.0 - abs(normalize(mat3(uCam) * v).y); k *= smoothstep(0.40, 0.70, abs(fn.y)) * (0.03 + 0.80 * f * f * f); if (k < 0.01) return base; }      // рябь
    vec3 n = normalize(vec3(rp.x * 0.075, 1.0, rp.y * 0.075)), r = normalize(reflect(normalize(mat3(uCam) * v), n)); vec3 rv = normalize((vec4(r, 0.0) * uCam).xyz); if (r.y < 0.01) return base;
    float t = 0.12, dt = 0.16, hit = 0.0, was = 0.0; vec2 uv = vUv; float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); t += dt * j * 0.6; vec2 pj = 0.5 * vec2(uProj[0][0], uProj[1][1]);
    for (int i = 0; i < STEPS; i++){
      vec3 q = p + rv * t; vec2 u = q.xy * pj / -min(q.z, -0.01) + 0.5; if (q.z > -0.2 || u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0){ hit = 0.0; break; }      // луч ушёл за край кадра — там небо; место последнего шага брать нельзя: рвётся на куски
      float s = texture2D(tD, u).x, z = zAt(s), over = s >= 1.0 || z > -0.5 ? 0.0 : z - q.z; uv = u; hit = s >= 1.0 ? 0.6 : over > 0.02 ? 0.5 : 0.0;      // руки и оружие в лужах не отражаем
      if (t > 6.0){                                                 // вдали шаг длиннее самих вещей: где луч на глубине того, что видно в этой точке, — считаем сразу и проверяем, там ли оно (иначе кольцо Ковчега в луже рвалось на куски)
        if (s < 1.0 && rv.z < -0.02){ float a = (z - p.z) / rv.z; if (a > t - dt && a < t + dt * GROW){
          vec3 q2 = p + rv * a; vec2 u2 = q2.xy * pj / -q2.z + 0.5; float z2 = zAt(texture2D(tD, u2).x); a = clamp((z2 - p.z) / rv.z, t - dt, t + dt * GROW); q2 = p + rv * a; u2 = q2.xy * pj / -q2.z + 0.5; z2 = zAt(texture2D(tD, u2).x);
          if (abs(z2 - q2.z) < 0.06 - 0.006 * q2.z){ uv = u2; hit = 1.0; break; } } }
      } else { float in2 = over > 0.02 ? 1.0 : 0.0, th = was > 0.5 ? 0.35 + dt * 1.2 : 0.5 + dt * 3.2; was = in2;
        if (in2 > 0.5 && over < th){ float a = t - dt, b = t; for (int k2 = 0; k2 < 4; k2++){ float m = (a + b) * 0.5; vec3 q2 = p + rv * m; vec2 u2 = q2.xy * pj / -q2.z + 0.5; if (zAt(texture2D(tD, u2).x) > q2.z){ b = m; uv = u2; } else a = m; } hit = 1.0; break; } }
      dt *= GROW; t += dt;
    }
    vec2 e = smoothstep(vec2(0.0), vec2(0.10, 0.12), uv) * smoothstep(vec2(0.0), vec2(0.10, 0.06), 1.0 - uv); float in_ = hit > 0.0 ? e.x * e.y : 0.0; float s = 0.006 + 0.012 * min(t / 20.0, 1.0);
    vec3 c = (src(uv) * 2.0 + src(uv + vec2(0.0, s)) + src(uv - vec2(0.0, s))) * 0.25; c = mix(dusk(r) * 0.8, min(c, vec3(2.5)), in_); return mix(base, c, k);
  }
  #endif
  void main(){
    vec2 uv = vUv;
    #ifdef WARP
    vec2 bend = texture2D(tW, vUv).xy; vec2 bq = min(vUv, 1.0 - vUv); bend *= smoothstep(0.0, 0.07, bq.x) * smoothstep(0.0, 0.07, bq.y); float bl = length(bend); if (bl > 0.045) bend *= 0.045 / bl; uv = clamp(uv + bend, vec2(0.001), vec2(0.999));      // воздух искажён волной или жаром
    #endif
    Crack kr; bool gl = uKn > 0.5; if (gl){ kr = crack(vUv); uv = clamp(uv + kr.off * vec2(0.5 / uKs.x, 0.5), vec2(0.001), vec2(0.999)); }      // стекло кабины треснуло: осколки сдвигают картинку
    vec4 s = texture2D(tA, uv); vec3 c = s.rgb; if (!(c.r + c.g + c.b < 9999.0)) c = vec3(0.0);
    if (gl && dot(kr.off, kr.off) > 1e-7){ vec2 dp = kr.off * vec2(0.05 / uKs.x, 0.05); c.r = min(texture2D(tA, clamp(uv + dp, vec2(0.001), vec2(0.999))).r, 60.0); c.b = min(texture2D(tA, clamp(uv - dp, vec2(0.001), vec2(0.999))).b, 60.0); }
    #ifdef WARP
    if (bl > 0.0015){ c.r = texture2D(tA, clamp(uv + bend * 0.07, vec2(0.001), vec2(0.999))).r; c.b = texture2D(tA, clamp(uv - bend * 0.07, vec2(0.001), vec2(0.999))).b; }      // сильный излом чуть расслаивает цвет
    #endif
    #ifdef SHARP
    vec3 nb = min(texture2D(tA, uv + vec2(uPx.x, 0.0)).rgb, 2.0) + min(texture2D(tA, uv - vec2(uPx.x, 0.0)).rgb, 2.0) + min(texture2D(tA, uv + vec2(0.0, uPx.y)).rgb, 2.0) + min(texture2D(tA, uv - vec2(0.0, uPx.y)).rgb, 2.0); if (nb.r + nb.g + nb.b < 99.0) c = max(c + clamp((min(c, 2.0) - nb * 0.25) * uTone.w, -0.10, 0.10), 0.0);
    #endif
    #ifdef AO
    float o = texture2D(tO, uv).r; c *= mix(mix(vec3(0.80, 0.86, 1.0) * o, vec3(1.0), o), vec3(1.0), smoothstep(0.85, 1.4, max(c.r, max(c.g, c.b))));
    #endif
    #ifdef MIRROR
    float k = (1.0 - s.a) * 1.25; if (k > 0.02) c = mirror(c, min(k, 0.92), 0.0); else if (s.a > 1.05) c = mirror(c, min((s.a - 1.0) * 0.5, 1.0) * smoothstep(1.5, 2.4, c.r / max(max(c.g, c.b), 0.004)), 1.0);
    #else
    c = mix(c, vec3(0.36, 0.31, 0.32), clamp((1.0 - s.a) * 0.42, 0.0, 0.5));      // простой вид: лужа просто светлее от неба
    #endif
    #ifdef FX
    { vec4 f = fx(uv); c = c * (1.0 - f.a) + f.rgb; }
    #endif
    #ifdef RAYS
    { float ry = texture2D(tR, uv).r; c = max(c + uRayC * ry * (ry > 0.0 ? 1.0 / (1.0 + max(c.r, max(c.g, c.b)) * 0.9) : 0.55), c * 0.80); }
    #endif
    if (gl) c = glassShade(c, kr, vUv);
    c += texture2D(tB, vUv).rgb * uBloom;
    float m = max(c.r, max(c.g, c.b)); if (m > 1.0) c = mix(c / m, vec3(1.0), smoothstep(1.0, 3.6, m) * 0.75);      // слишком яркое белеет, а не сереет
    float l = dot(c, vec3(0.30, 0.59, 0.11)); c = mix(vec3(l), c, 1.13 * uTone.z);                                          // цвет чуть сочнее
    c = max(c, 0.0); vec3 q = c * c * (3.0 - 2.0 * c); c = mix(c, q, 0.24); c = mix(c, c * vec3(0.93, 0.98, 1.09), (1.0 - smoothstep(0.0, 0.42, l)) * 0.7) * vec3(1.03, 1.0, 0.985);      // контраст, холодные тени, тёплый свет
    c = max((c - 0.42) * uTone.y + 0.42, 0.0) * uTone.x;
    gl_FragColor = vec4(c + (h1(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 200.0, 1.0);
  }`;

/** Чего не хватает в наборе настроек кадра — берётся отсюда. */
export const LOOK = {scale: 1, aa: 4, mirror: 2, ao: 0, rays: 0, bloom: 1, blur: 0, sharp: 0, bright: 1, contrast: 1, color: 1, fx: 1, warp: 1};
/** Кадр: сцена рисуется в картинку, потом обрабатывается. sh — GLSL городской карты солнца (sunshade.js). set({...LOOK}) — настройки: scale — размер картинки к экрану, aa — сглаживание 0/2/4/8,
 *  mirror — лужи 0–3, ao — затенение углов 0–2, rays — лучи 0–2, bloom, blur, sharp, bright, contrast, color, fx — чёткость эффектов боя (доля экрана), warp — искажение воздуха.
 *  render(сцена, камера, время, fx): fx — {scene, bends, soft, warp()} — эффекты боя (js/game/play.js). */
export function makePost(renderer, world, uSmog, sh, mem = 1e12){
  const gl = renderer.getContext(), hdr0 = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); let hdr = hdr0, aaOk = true, type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const cam = new THREE.Camera(), sc = new THREE.Scene(), mesh = new THREE.Mesh(tri); mesh.frustumCulled = false; sc.add(mesh);
  const mat = (fs, u, defines = {}) => new THREE.ShaderMaterial({vertexShader: VS, fragmentShader: fs, uniforms: u, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending});
  const V = v => ({value: v}), T = () => V(null), P2 = () => V(new THREE.Vector2()), bright = mat(BRIGHT, {tA: T(), uPx: P2()}), down = mat(DOWN, {tA: T(), uPx: P2()}), up = mat(UP, {tA: T(), tB: T(), uPx: P2(), uK: V(1)});
  let Q = {...LOOK}, key = '', smp = 0, rt = null, D = [], S = [], W = 0, H = 0, cw = 0, ch = 0, fin = null, X = [], M = {}, outT = null, wasOk = false; const size = new THREE.Vector2(), was = new THREE.Matrix4(), depthU = {tD: T(), uProj: T(), uCam: T()}, tone = V(new THREE.Vector4(1, 1, 1, 0)), uBloom = V(0.62), uRayC = V(new THREE.Vector3(1, 0.62, 0.36));
  const CC = new THREE.Color(); let fxOn = false;
  const mode = () => ({fx: hdr0 && hdr && fxOn, warp: hdr0 && hdr && fxOn && Q.warp > 0, m: Q.mirror | 0, ao: hdr0 ? Q.ao | 0 : 0, rays: hdr0 && world.uShK && world.uShK.value.x > 0.5 ? Q.rays | 0 : 0, blur: Q.blur > 0.01}), needD = q => !!(q.m || q.ao || q.rays || q.blur || q.fx);
  const small = (k, one = false) => { const r = new THREE.WebGLRenderTarget(Math.max(2, Math.round(W / k)), Math.max(2, Math.round(H / k)), {type, format: one ? THREE.RedFormat : THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter}); X.push(r); return r; };
  function build(){
    drop(); const px = hdr ? 12 : 8, over = Math.min(1, Math.sqrt(mem / (cw * ch * Q.scale * Q.scale * px))); W = Math.max(8, Math.round(cw * Q.scale * over)); H = Math.max(8, Math.round(ch * Q.scale * over)); const q = mode(), dep = needD(q) ? new THREE.DepthTexture(W, H, THREE.UnsignedIntType) : null; let n = Math.min(aaOk ? Q.aa : 0, renderer.capabilities.maxSamples || 4);
    while (n > 1 && W * H * px * (n + 1) > mem) n = n > 2 ? n >> 1 : 0; smp = n;      // px — цвет и глубина одной точки, байт
    rt = new THREE.WebGLRenderTarget(W, H, {type, samples: n, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, ...(dep ? {depthTexture: dep} : {})}); depthU.tD.value = dep;
    const big = q.m >= 2, L = big ? 5 : 4; let k = (big ? 2 : 4) * (Q.scale > 1.2 ? Q.scale : 1); for (let i = 0; i < L; i++, k *= 2){ D.push(small(k)); if (i < L - 1) S.push(small(k)); }
    const def = {}; if (q.m) Object.assign(def, {MIRROR: 1, STEPS: [0, 15, 30, 64][q.m], GROW: ['1', '1.42', '1.17', '1.075'][q.m]}); M = {};
    if (q.ao){ def.AO = 1; M.ao = mat(AO, {...depthU, uPx: V(new THREE.Vector2(2 / W, 2 / H))}, {TAPS: q.ao > 1 ? 16 : 8}); M.a = [small(2, true), small(2, true)]; }      // затенение и лучи — одно число на точку: вчетверо меньше памяти гонять
    if (q.rays){ def.RAYS = 1; const z = q.rays > 1 ? 2 : 4; M.rays = mat(RAYS(sh), {...depthU, uSun: world.uSun, uShS: world.uShS, uShD: world.uShD, uShSm: world.uShSm, uShDm: world.uShDm, uShK: world.uShK, uShN: world.uShN}, {TAPS: q.rays > 1 ? 28 : 14}); M.r = [small(z, true), small(z, true)]; }
    if (q.ao || q.rays) M.soft = mat(SOFTEN, {...depthU, tA: T(), uDir: P2()}, {REACH: 3}); if (q.blur){ M.smear = mat(SMEAR, {...depthU, tA: T(), uWas: V(was), uK: V(0.5)}); outT = new THREE.WebGLRenderTarget(cw, ch, {type: THREE.UnsignedByteType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter}); X.push(outT); wasOk = false; }
    if (q.fx){ def.FX = 1; M.f = small(1 / Math.min(1, Math.max(0.35, Q.fx))); if (q.warp){ def.WARP = 1; M.w = small(2); } }
    bright.defines = q.fx ? {FX: 1} : {}; bright.uniforms.tF = V(q.fx ? M.f.texture : null); bright.needsUpdate = true; if (Q.sharp > 0.01) def.SHARP = 1; fin = mat(FINAL, {tA: V(rt.texture), tB: V(S[0].texture), uBloom, uTime: V(0), uTone: tone, uPx: V(new THREE.Vector2(1 / W, 1 / H)), uRayC, ...glassU, ...(q.fx ? {tF: V(M.f.texture)} : {}), ...(q.warp ? {tW: V(M.w.texture)} : {}), ...(q.ao ? {tO: V(M.a[0].texture)} : {}), ...(q.rays ? {tR: V(M.r[0].texture)} : {}), ...(q.m ? {...depthU, uSun: world.uSun, uSunC: world.uSunC, uSmog} : {})}, def);
  }
  function drop(){ if (rt){ if (rt.depthTexture) rt.depthTexture.dispose(); rt.dispose(); } for (const t of X) t.dispose(); for (const k of ['ao', 'rays', 'soft', 'smear']) if (M[k]) M[k].dispose(); if (fin) fin.dispose(); X = []; D = []; S = []; M = {}; rt = fin = outT = null; }
  const pass = (m, to) => { mesh.material = m; renderer.setRenderTarget(to); renderer.render(sc, cam); }, soften = R => { const u = M.soft.uniforms; u.tA.value = R[0].texture; u.uDir.value.set(1 / R[0].width, 0); pass(M.soft, R[1]); u.tA.value = R[1].texture; u.uDir.value.set(0, 1 / R[0].height); pass(M.soft, R[0]); };
  return {
    get q(){ return Q; }, get hdr(){ return hdr; }, off: false, get size(){ return [W, H]; }, get samples(){ return smp; }, tone,
    set(q){ Q = {...Q, ...q}; uBloom.value = 0.62 * Q.bloom; tone.value.set(Q.bright, Q.contrast, Q.color, Q.sharp * 0.55); },
    render(scene, camera, time, fx = null){
      const plain = to => { if (!fx) return; const a = renderer.autoClear; renderer.autoClear = false; fx.soft.uSoft.value.x = 0; renderer.setRenderTarget(to); renderer.render(fx.scene, camera); renderer.autoClear = a; };      // без глубины: прямо поверх сцены
      if (this.off){ renderer.setRenderTarget(null); renderer.render(scene, camera); plain(null); return; } fxOn = !!fx;
      renderer.getDrawingBufferSize(size); const q = mode(), k = [size.x, size.y, Q.scale.toFixed(3), Q.aa, q.m, q.ao, q.rays, q.blur, Q.sharp > 0.01, q.fx && Q.fx, q.warp].join(); if (!rt || k !== key){
        key = k; cw = size.x; ch = size.y; build();                   // не каждый телефон умеет такой кадр: не вышло — берём проще, а в крайнем случае рисуем как раньше
        for (;;){ renderer.setRenderTarget(rt); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) break; if (aaOk && Q.aa) aaOk = false; else if (hdr){ hdr = false; aaOk = true; type = THREE.UnsignedByteType; } else if (Q.mirror || Q.ao || Q.rays || Q.blur) Q = {...Q, mirror: 0, ao: 0, rays: 0, blur: 0}; else { this.off = true; world.uWet.value = 0; this.render(scene, camera, time, fx); return; } build(); }
      }
      const ac = renderer.autoClear; depthU.uProj.value = camera.projectionMatrix; depthU.uCam.value = camera.matrixWorld;
      renderer.setRenderTarget(rt); renderer.render(scene, camera); if (fx && !q.fx) plain(rt); renderer.autoClear = false; const big = q.m >= 2;
      if (q.fx){                                                      // эффекты: своя картинка, края мягко входят в стены и пол
        const S = fx.soft, n = camera.near, f = camera.far, e = camera.projectionMatrix.elements, ca = renderer.getClearAlpha(); renderer.getClearColor(CC); renderer.setClearColor(0x000000, 0); S.uDepth.value = rt.depthTexture;
        S.uSoft.value.set(1, n * f / (f - n), f / (f - n), 2 / (e[5] * M.f.height)); S.uPix.value.set(1 / M.f.width, 1 / M.f.height); renderer.setRenderTarget(M.f); renderer.clear(true, false, false); renderer.render(fx.scene, camera);
        if (q.warp){ S.uPix.value.set(1 / M.w.width, 1 / M.w.height); renderer.setRenderTarget(M.w); renderer.clear(true, false, false); if (fx.warp()) renderer.render(fx.bends, camera); } renderer.setClearColor(CC, ca);
      }
      if (q.ao){ pass(M.ao, M.a[0]); soften(M.a); } if (q.rays){ pass(M.rays, M.r[0]); soften(M.r); }
      bright.uniforms.tA.value = rt.texture; bright.uniforms.uPx.value.set(big ? 0.5 / W : 1 / W, big ? 0.5 / H : 1 / H); pass(bright, D[0]);
      for (let i = 1; i < D.length; i++){ const a = D[i - 1]; down.uniforms.tA.value = a.texture; down.uniforms.uPx.value.set(1 / a.width, 1 / a.height); pass(down, D[i]); }
      let a = D[D.length - 1]; for (let i = S.length - 1; i >= 0; i--){ up.uniforms.tA.value = a.texture; up.uniforms.tB.value = D[i].texture; up.uniforms.uPx.value.set(0.5 / a.width, 0.5 / a.height); up.uniforms.uK.value = 0.85; pass(up, S[i]); a = S[i]; }
      fin.uniforms.uTime.value = time; if (q.blur && wasOk){ pass(fin, outT); const u = M.smear.uniforms; u.tA.value = outT.texture; u.uK.value = 0.75 * Q.blur; pass(M.smear, null); } else pass(fin, null);
      if (q.blur){ was.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); wasOk = true; } renderer.autoClear = ac;
    },
    drop, get rt(){ return rt; }, get dbg(){ return M; },
  };
}
