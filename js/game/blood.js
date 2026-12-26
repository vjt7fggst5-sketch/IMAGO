// Как выглядит кровь: общий расчёт для луж, брызг, потёков, капель в воздухе и стекла шлема. Рисунки — models/blood*.webp (собирает /home/claude/gore).
// Цвет — от толщины: тонкая плёнка алая и просвечивает, глубокая лужа почти чёрная. Блеск — от настоящей поверхности: небо, солнце, вспышки. Тот же расчёт — в Unity (Resources/ImagoBlood.hlsl).
import * as THREE from 'three';

export const BLOOD_GLSL = `
  // d — сколько крови на пути света: 0 — плёнка, 1 — глубоко; thin = exp(−2,6 d)
  vec3 bloodCol(float thin, float dry){ return mix(mix(vec3(0.218, 0.0056, 0.0070), vec3(0.490, 0.022, 0.014), thin), vec3(0.120, 0.016, 0.012), dry * 0.55); } vec3 bloodTone(float d, float dry){ return bloodCol(exp(-d * 2.6), dry); }
  vec3 bloodSky(vec3 r, vec3 S, vec3 C){ float m = max(r.y, 0.0), t = max(dot(r, S), 0.0); return mix(vec3(0.50, 0.40, 0.36), vec3(0.24, 0.28, 0.38), smoothstep(0.02, 0.55, m)) * smoothstep(-0.35, 0.10, r.y) + C * (t * t * t * t * 0.28); }
  // мокрый блеск: n — поверхность, v — к глазу, sun и sky — видно ли их отсюда
  vec3 bloodWet(vec3 n, vec3 v, vec3 S, vec3 C, float sun, float sky){ float nv = max(dot(n, v), 0.0), f = 1.0 - nv, f2 = f * f, F = 0.045 + 0.955 * f2 * f2 * f; vec3 r = reflect(-v, n); float t = pow(max(dot(r, S), 0.0), 40.0), t2 = t * t, t4 = t2 * t2; return bloodSky(r, S, C * sun) * (F * 1.5 * sky) + C * (sun * (t4 * t4 * 1.8 + t * (0.045 + 0.9 * F))); }
`;
// Кровь на теле: раны открываются одна за другой, потёки ползут ниже, пока убывает здоровье. x — место на модели в покое, w — точка от глаза, hurt — насколько ранен. Плитка 1,2 м: край, очередь, наклон.
export const BODY_GLSL = `uniform sampler2D uBody;
  void wetOn(inout vec3 c, float m, float d, vec3 n, vec3 w, vec3 L, float sun){ vec3 v = -normalize(w), wet = bloodWet(n, v, uSun, uSunC, sun, 0.9); c = mix(c, bloodTone(d, 0.0) * L * 1.12, m * (1.0 - 0.60 * exp(-d * 7.0))); c += wet / (1.0 + 0.6 * max(wet.r, max(wet.g, wet.b))) * m * smoothstep(0.0, 0.25, d); }
  void bodyBlood(inout vec3 c, vec3 x, vec3 w, vec3 N, vec3 L, float hurt, float sun){
    vec3 r = abs(cross(dFdx(x), dFdy(x))); float side = smoothstep(0.40, 0.60, r.x / max(r.x + r.z, 1e-9)); vec2 uf = vec2(x.x, -x.y) / 1.2 + 0.13, us = vec2(x.z, -x.y) / 1.2 + vec2(0.61, 0.37), fx = dFdx(uf), fy = dFdy(uf), sx = dFdx(us), sy = dFdy(us);
    vec4 F = texture2D(uBody, uf), S = texture2D(uBody, us); float ef = min(F.r - 0.5, (hurt - F.g) * 4.0) - side * 0.5, es = min(S.r - 0.5, (hurt - S.g) * 4.0) - (1.0 - side) * 0.5; bool k = es > ef; vec4 B = k ? S : F; float e = max(ef, es), a = max(length(k ? sx : fx), length(k ? sy : fy)) * 1.2 / 0.020; if (e < -a) return;
    vec2 d1 = k ? sx : fx, d2 = k ? sy : fy, s = (B.ba * 2.0 - 1.00392) * 1.3; vec3 p1 = dFdx(w), p2 = dFdy(w), q1 = cross(p2, N), q2 = cross(N, p1), T = q1 * d1.x + q2 * d2.x, Y = q1 * d1.y + q2 * d2.y; vec3 n = normalize(N + (T * s.x + Y * s.y) / sqrt(max(max(dot(T, T), dot(Y, Y)), 1e-20)));
    wetOn(c, clamp(e / max(a, 0.02) + 0.5, 0.0, 1.0), clamp(e * 2.6, 0.0, 1.2), n, w, L, sun); }`;
const pic = url => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('не открылась картинка крови')); i.src = url; });
// серые картинки, стоящие рядом в файлах, → четыре числа в каждой точке. Прямо в прозрачность картинки число класть нельзя: браузер умножает на неё цвет
async function pack(urls, S, wrap){
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', {willReadFrequently: true}), D = new Uint8Array(S * S * 4); let ch = 0;
  for (const u of urls){ const img = await pic(u); for (let x = 0; x < img.width; x += S, ch++){ g.drawImage(img, -x, 0); const q = g.getImageData(0, 0, S, S).data; for (let i = ch, j = 0; i < D.length; i += 4, j += 4) D[i] = q[j]; } } c.width = c.height = 1;
  const t = new THREE.DataTexture(D, S, S, THREE.RGBAFormat); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = wrap; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/** Кровь на теле: край, очередь раны, наклон поверхности по x и y. */
export const bodyTex = () => pack(['models/blood-body.webp'], 1024, THREE.RepeatWrapping);
/** Пятна: край, √толщины, наклон. */
export const bloodTex = () => pack(['models/blood.webp', 'models/blood-n.webp'], 2048, THREE.ClampToEdgeWrapping);

/* Капля в полёте. a: откуда, когда · b: скорость, до когда · c: размер, зерно, вид (0 — кровь, 1 — крошка мрамора), тяжесть. Мелкие — капли, крупные — рваные сгустки с хвостом; хвост тянется назад. */
export const dropVert = LIVE => `attribute vec4 a, b, c; uniform float uT; uniform vec3 uSun; varying vec2 vP; varying vec2 vUV; varying vec3 vW; varying vec3 vL; flat varying vec3 vN; flat varying vec3 vX; flat varying vec3 vY; flat varying vec2 vK; ${LIVE}
  void main(){ float t = uT - a.w; if (t < 0.0 || uT > b.w || c.x <= 0.0){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec3 p = a.xyz + b.xyz * t - vec3(0.0, c.w * 0.5 * t * t, 0.0), v = b.xyz - vec3(0.0, c.w * t, 0.0); p.z = -p.z; v.z = -v.z; vec3 e = p - cameraPosition; float l = length(e), sp = length(v), k = fract(c.y * 0.7313), fy = fract(c.y * 3.17) > 0.5 ? -1.0 : 1.0, clot = step(0.034, c.x) * step(0.35, k) * (1.0 - step(0.5, c.z)), s = c.x * (1.0 + l * 0.010) * mix(1.10, 2.15, clot); vec3 d = v / max(sp, 1e-3), x = normalize(cross(d, e));
    float id = 16.0 + floor(fract(k * 7.7) * (clot > 0.5 ? 8.0 : 16.0)), st = clot > 0.5 ? 1.0 + min(sp * 0.085, 1.2) : 1.0 + min(sp * 0.16, 2.4); vec2 q = position.xy; vP = q; vUV = clot > 0.5 ? (vec2(mod(id, 8.0), 6.0) + 0.5 + q * vec2(1.0, fy) * 0.49219) * 0.125 : (vec2(mod(id, 16.0), 15.0) + 0.5 + q * vec2(1.0, fy) * 0.48438) * 0.0625;
    p += (-d * q.x * st + x * q.y) * s; vN = normalize(-e); vX = -d; vY = x * fy; vW = p - cameraPosition; vL = live(vW, vN); vK = vec2(c.z, mix(0.55, 1.0, clot)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;
export const dropFrag = FOG => `uniform sampler2D uBl; uniform vec3 uSun; uniform vec3 uSunC; varying vec2 vP; varying vec2 vUV; varying vec3 vW; varying vec3 vL; flat varying vec3 vN; flat varying vec3 vX; flat varying vec3 vY; flat varying vec2 vK; ${FOG} ${BLOOD_GLSL}
  void main(){ float far = length(vW); if (vK.x > 0.5){ float m = smoothstep(1.0, 0.7, abs(vP.x) + abs(vP.y)); if (m < 0.03) discard; gl_FragColor = vec4(haze(vec3(0.8, 0.77, 0.72), far) * m, m); return; }
    vec4 B = texture2D(uBl, vUV); float w = max(fwidth(B.r) * 0.75, 0.012), m = clamp((B.r - 0.5) / w * 0.5 + 0.5, 0.0, 1.0); if (m < 0.03) discard; float h = B.g * B.g, back = max(dot(vW, uSun) / far, 0.0); vec2 s = (B.ba * 2.0 - 1.00392) * 1.5; vec3 n = normalize(vN + vX * s.x + vY * s.y), v = -vW / far;
    vec3 c = bloodTone(h * vK.y, 0.0) * (mix(vec3(0.42, 0.36, 0.33), vec3(0.68, 0.71, 0.80), n.y * 0.5 + 0.5) + uSunC * 0.9 * max(dot(n, uSun), 0.0) + vL) + vec3(0.42, 0.018, 0.008) * uSunC * (back * back * exp(-h * 2.2) * 0.55); vec3 wet = bloodWet(n, v, uSun, uSunC, 1.0, 1.0); c += wet / (1.0 + 0.5 * max(wet.r, max(wet.g, wet.b)));      // на просвет против солнца тонкая кровь загорается алым
    float a = m * (1.0 - 0.45 * exp(-h * 7.0)); gl_FragColor = vec4(haze(c, far) * a, a); }`;
const NOISE = `float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }`;
/* Пятно. a: место, когда · b: куда смотрит поверхность, размер · c: зерно, вытянутость, угол, вид: 0 — кровь (дробь — насколько закрыто небо), 1 — копоть, 2 — разрез, 3 — потёк по стене (размер — полширины, вытянутость — длина).
   Какой рисунок: большие — лужи, средние — шлепки, мелкие — капли; летело вбок — вытянутый с хвостом. */
export const markVert = (LIVE, SHADOW) => `attribute vec4 a, b, c; uniform float uT; uniform float uKeep; uniform vec3 uSun; uniform vec3 uSunC; varying vec2 vP; varying vec2 vUV; varying vec3 vW; varying vec3 vL; varying vec2 vG; varying float vSun; flat varying vec4 vC; flat varying vec4 vK; flat varying vec3 vN; flat varying vec3 vX; flat varying vec3 vY; flat varying vec2 vS; ${LIVE} ${SHADOW}
  void main(){
    float t = uT - a.w, life = uKeep * (0.92 + 0.16 * fract(c.x * 7.31)), kind = floor(c.w), size = b.w; if (t < 0.0 || size <= 0.0 || t > life){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec3 n = b.xyz, p, X, Y; float k = fract(c.x * 0.7313), thin = 1.0, fx = fract(c.x * 3.17) > 0.5 ? -1.0 : 1.0; vC = vec4(c.xyz, kind); vS = vec2(0.0, clamp((size > 0.12 ? 0.060 : 0.030) / size, 0.03, 0.24));
    if (kind > 2.5){                                              // потёк: растёт вниз, на конце — тяжёлая капля
      Y = normalize(vec3(0.0, -1.0, 0.0) + n * n.y); X = cross(Y, n); float L = c.y * (1.0 - exp(-t * (0.55 + 0.9 * fract(k * 5.3)))) + size * 1.2; vP = vec2(position.x, (position.y * 0.5 + 0.5) * L); p = a.xyz + X * vP.x * size + Y * vP.y; vS = vec2(L, size); vUV = vec2((1536.0 + (floor(k * 4.0) + 0.5 + position.x * fx * 0.484) * 128.0) / 2048.0, 0.0); X *= fx; }
    else {
      vec3 u = abs(n.y) > 0.7 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), x = normalize(cross(u, n)), y = cross(n, x); float cs = cos(c.z), sn = sin(c.z), st = kind > 1.5 ? 1.0 : c.y; X = x * cs + y * sn; Y = y * cs - x * sn; vP = position.xy * 1.30;
      vec2 q = vec2(fx * position.x, position.y);
      if (size > 0.42 && abs(n.y) > 0.6){ float id = floor(k * 7.0); vUV = (vec2(mod(id, 4.0), floor(id / 4.0)) + 0.5 + q * 0.49609) * 0.25; thin = max(1.0, size / 0.38); st = min(st, 1.25); X *= fx; }
      else { bool side = st > 1.35; if (side){ q = vec2(position.x, fx * position.y); Y *= fx; st = 1.0 + (st - 1.35) * 0.45; vP.y *= fx; } else X *= fx; float id = side ? 16.0 + floor(k * (size > 0.12 ? 8.0 : 16.0)) : floor(k * 16.0);
        if (size > 0.12) vUV = (vec2(mod(id, 8.0), 4.0 + floor(id / 8.0)) + 0.5 + q * 0.49219) * 0.125; else vUV = (vec2(mod(id, 16.0), 14.0 + floor(id / 16.0)) + 0.5 + q * 0.48438) * 0.0625; if (!side) vP.x *= fx; }
      p = a.xyz + (X * vP.x * st + Y * vP.y) * size * (0.45 + 0.55 * smoothstep(0.0, 0.16, t)); X /= st; }
    p.z = -p.z; n.z = -n.z; X.z = -X.z; Y.z = -Y.z; vN = n; vX = X; vY = Y; vW = p - cameraPosition; vec3 e = abs(n); vG = e.y > e.x && e.y > e.z ? p.xz : e.x > e.z ? p.zy : p.xy;
    vSun = kind < 0.5 || kind > 2.5 ? shCity(vW + n * 0.14) : 0.0; vL = kind < 0.5 || kind > 2.5 ? live(vW, n) : vec3(0.0);
    vK = vec4(smoothstep(life - min(5.0, uKeep * 0.3), life, t), t, thin, 1.0 - fract(c.w) * 2.0);      // впитывается, возраст, во сколько раз круче валик у большой лужи, видно ли небо
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); gl_Position.z -= 0.00035 * gl_Position.w; }`;
export const markFrag = (FOG, LAMPS) => `uniform sampler2D uBl; uniform sampler2D uGrain; uniform vec3 uSun; uniform vec3 uSunC; uniform vec4 uLP[${LAMPS}]; uniform vec3 uLC[${LAMPS}]; uniform int uLN; varying vec2 vP; varying vec2 vUV; varying vec3 vW; varying vec3 vL; varying vec2 vG; varying float vSun; flat varying vec4 vC; flat varying vec4 vK; flat varying vec3 vN; flat varying vec3 vX; flat varying vec3 vY; flat varying vec2 vS; ${FOG} ${NOISE} ${BLOOD_GLSL}
  void main(){
    float far = length(vW), m, gone = vK.x; vec3 c;
    if (vC.w > 0.5 && vC.w < 2.5){ float sd = vC.x * 7.0;
      if (vC.w > 1.5){ float w = 0.10 * sqrt(max(0.0, 1.0 - vP.x * vP.x)), d = abs(vP.y + 0.05 * sin(vP.x * 9.0 + sd)); m = smoothstep(w, w * 0.4, d) * step(abs(vP.x), 1.0); c = mix(vec3(0.03), vec3(1.0, 0.45, 0.12), exp(-vK.y * 1.6)); m *= 0.9 * (1.0 - gone); }      // разрез от диска
      else { float r = length(vP); m = smoothstep(1.0, 0.15, r + (gn(vP * 3.0 + sd) - 0.5) * 0.6) * 0.72 * (1.0 - gone); c = vec3(0.025, 0.02, 0.02) + vec3(0.9, 0.30, 0.06) * exp(-vK.y * 3.0) * smoothstep(0.6, 0.0, r); }      // копоть
      if (m < 0.02) discard; gl_FragColor = vec4(haze(c, far) * m, m); return; }
    vec2 uv = vUV; if (vC.w > 2.5){ float s = vP.y, H = vS.y * 2.46, d = vS.x - s; uv.y = (514.0 + 508.0 * (d < H ? 1.0 - d / (vS.y * 8.19) : 0.70 * s / max(vS.x - H, 0.001))) / 2048.0; }      // след тянется, капля на конце — нет
    vec4 B = texture2D(uBl, uv); float fw = fwidth(B.r); if (B.r < 0.2) discard; float top = vC.w > 2.5 ? 1.0 - smoothstep(0.0, 0.10, vP.y) : 0.0;      /* потёк выходит из пятна, а не начинается поверх него */ float g = 0.0, lo = 0.5 + 0.17 * sin(vG.x * 5.3 + 2.1 * sin(vG.y * 3.7)) + 0.13 * sin(vG.y * 9.1 + 1.7 * sin(vG.x * 6.3)); if (far < 16.0) g = (texture2D(uGrain, vG * 0.83).r - 0.52) * smoothstep(16.0, 10.0, far); float w = max(fw * 0.75, 0.012);
    float h0 = B.g * B.g, q = max(1.0 - h0, 0.0), qk = vK.z > 1.0 ? pow(q, vK.z - 1.0) : 1.0, h = 1.0 - qk * q, left = h - gone * 1.12;      // большая лужа не толще малой: валик у берега той же ширины в метрах
    m = clamp((B.r - 0.5 + g * (vC.w > 2.5 ? 0.12 : vS.y)) / w * 0.5 + 0.5, 0.0, 1.0) * smoothstep(0.0, 0.05, left + 0.05 * (1.0 - step(0.001, gone))); if (m < 0.02) discard;
    float d = max(max(left, 0.0) * (0.35 + 1.25 * lo) - g * 0.30, 0.0) + top * 1.5, dry = min(vK.y * 0.014, 0.5), thin = exp(-d * 2.6);      // пол неровный: в ямках глубже, бугорки асфальта просвечивают
    vec2 s = (B.ba * 2.0 - 1.00392) * 1.35 * qk; vec3 n = normalize(vN + vX * s.x + vY * s.y), v = -vW / far; float a = m * (1.0 - 0.80 * thin * thin * thin) * (1.0 - top * top);
    vec3 L = mix(vec3(0.42, 0.36, 0.33), vec3(0.68, 0.71, 0.80), n.y * 0.5 + 0.5) * mix(0.55, 1.0, vK.w) + uSunC * 1.25 * max(dot(n, uSun), 0.0) * vSun + vL * 1.2; c = bloodCol(thin, dry) * L;
    vec3 wet = bloodWet(n, v, uSun, uSunC, vSun, vK.w), r = reflect(-v, n); for (int i = 0; i < ${LAMPS}; i++){ if (i >= uLN) break; vec3 l = uLP[i].xyz - vW; float k = 1.0 - dot(l, l) * uLP[i].w; if (k > 0.0) wet += uLC[i] * (k * k * pow(max(dot(r, normalize(l)), 0.0), 60.0) * 0.9); }
    wet /= 1.0 + 0.35 * max(wet.r, max(wet.g, wet.b)); c += wet * (1.0 - 0.6 * dry) * smoothstep(0.0, 0.10, h); gl_FragColor = vec4(haze(c, far) * a, a); }`;
