// Небо карты: дымный закат над мегаполисом. Всё считается в шейдере по направлению взгляда:
// рассеяние у горизонта и вокруг солнца, кучевые облака с подсветкой со стороны солнца, перистые облака выше.
// Дымка (туман) у мира и у неба одна и та же — FOG_GLSL: к солнцу она светлее и теплее, от солнца — серее,
// поэтому дальние башни растворяются в небе без шва, а просвет между башнями не выглядит отдельной полосой.
// Тот же расчёт — в Unity (Resources/ImagoSkyProc.shader и ImagoWorld.shader). Меняешь здесь — поменяй и там.

// Смог. Не ровная пелена, а воздух: у земли гуще, выше прозрачнее, по улицам плывут клубы. Вблизи он холодный и прозрачный, вдали тёплый и плотный,
// клубы светлее со стороны солнца, а вокруг солнца сквозь смог видны лучи. Видно сквозь него столько же, сколько раньше.
// Нужны uniform: uSun, uFogC, uSunC, uDens, uTime, uSmog (рисунок клубов — smogData).
export const FOG_GLSL = `
  vec3 fogTint(vec3 d){                                          // цвет дымки по направлению взгляда
    float cs = dot(d, uSun), c0 = max(cs, 0.0);
    vec2 sh = normalize(uSun.xz), dh = d.xz / max(length(d.xz), 1e-4);
    float tw = dot(dh, sh) * 0.5 + 0.5;
    float g = 0.78;                                              // рассеяние вперёд: дымка светится вокруг солнца, как само небо
    float ph = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cs, 1.5) * 0.0796;
    vec3 f = uFogC * (0.90 + 0.16 * tw);
    f += uSunC * (ph * 0.22 + pow(c0, 60.0) * 0.12 + pow(c0, 2.0) * 0.04);
    return f;
  }
  float smogBank(vec3 p){                                        // клубы: крупные плывут по ветру, мелкие рвут им края
    vec2 w = vec2(uTime * 1.3, uTime * 0.5) + 13.0 * sin(p.y * vec2(0.050, 0.037) + p.zx * 0.031);      // изгиб — чтобы клубы не вытягивались в ровные полосы
    float n = texture2D(uSmog, (p.xz + w + p.y * vec2(0.80, 0.55)) / 210.0).r * 0.68 + texture2D(uSmog, (p.zx * vec2(1.0, -1.0) + w * 1.9 + p.y * vec2(-0.75, 0.70)) / 74.0).g * 0.32;
    return smoothstep(0.34, 0.68, n);
  }
  // rd — от камеры до точки (не нормирован). В rgb — цвет воздуха, в t — сколько света точки дошло до глаза, по каналам
  vec3 airTint(vec3 rd, float len, out vec3 t){
    vec3 d = rd / max(len, 1e-3); float l = min(len, 420.0), k = 0.0, lit = 0.0;
    for (int i = 0; i < 3; i++){
      vec3 p = cameraPosition + d * l * (i == 0 ? 0.20 : i == 1 ? 0.52 : 0.86);
      float y = max(p.y, 0.0), b = smogBank(p), q = exp(-y / 70.0) * mix(0.15, 1.55, b) + 0.92 * exp(-y / 900.0);
      k += q; if (i == 1) lit = b - smogBank(p + uSun * vec3(34.0, 0.0, 34.0));       // со стороны солнца реже — клуб светлый, гуще — в тени
    }
    vec3 e = cameraPosition + rd; float tau = len * uDens * k / 5.3; tau *= tau * (1.0 + 0.7 * smoothstep(190.0, 340.0, len));
    tau += smoothstep(108.0, 132.0, max(abs(e.x), abs(e.z))) * exp(-max(e.y, 0.0) / 26.0) * 6.0 * smoothstep(15.0, 80.0, len);      // за городом — море смога: подножия крайних башен тонут в нём
    t = exp(-tau * vec3(0.90, 1.0, 1.13));
    vec3 far = fogTint(d), near = vec3(0.37, 0.41, 0.49); float a = 1.0 - t.g, c0 = max(dot(d, uSun), 0.0);
    vec3 c = mix(near, far, smoothstep(0.0, 0.62, a));
    lit = clamp(lit * 1.3, -1.0, 1.0); c *= 1.0 + lit * 0.26; c += uSunC * max(lit, 0.0) * 0.07;
    vec3 s1 = normalize(cross(uSun, vec3(0.0, 1.0, 0.0))), s2 = cross(s1, uSun);             // лучи веером от солнца
    float h = dot(d, s2), ray = texture2D(uSmog, vec2(abs(atan(h, dot(d, s1))) * 0.95493, uTime * 0.0035 + h * 0.35)).g;      // abs — чтобы не было шва там, где угол перескакивает
    return c + uSunC * smoothstep(0.50, 0.74, ray) * pow(c0, 7.0) * 0.21;
  }
  vec3 throughAir(vec3 c, vec3 rd, float len){ vec3 t, a = airTint(rd, len, t); return c * t + a * (1.0 - t); }`;

// Рисунок клубов: бесшовный шум, два независимых канала. Размер — степень двойки.
export function smogData(n = 256){
  const out = new Uint8Array(n * n * 4), rnd = s => { let a = s >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
  for (let ch = 0; ch < 2; ch++){
    const acc = new Float32Array(n * n); let amp = 1;
    for (let o = 0, per = 4; o < 5; o++, per *= 2, amp *= 0.55){
      const r = rnd(917 + ch * 131 + o * 17), g = new Float32Array(per * per * 2);
      for (let i = 0; i < per * per; i++){ const a = r() * 6.2832; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
      const dot = (ix, iy, x, y) => { const i = ((iy % per) * per + ix % per) * 2; return g[i] * x + g[i + 1] * y; };
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++){
        const u = x / n * per, v = y / n * per, ix = u | 0, iy = v | 0, fx = u - ix, fy = v - iy, sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10), sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
        const a = dot(ix, iy, fx, fy), b = dot(ix + 1, iy, fx - 1, fy), c = dot(ix, iy + 1, fx, fy - 1), d = dot(ix + 1, iy + 1, fx - 1, fy - 1);
        acc[y * n + x] += amp * (a + (b - a) * sx + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy);
      }
    }
    for (let i = 0; i < n * n; i++) out[i * 4 + ch] = Math.max(0, Math.min(255, 127.5 + acc[i] * 150));
  }
  for (let i = 0; i < n * n; i++) out[i * 4 + 3] = 255;
  return out;
}

export const SKY_VERT = `
  varying vec3 vDir;
  void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

export const SKY_FRAG = `
  uniform vec3 uSun; uniform vec3 uFogC; uniform vec3 uSunC; uniform float uTime; uniform float uDens; uniform sampler2D uSmog;
  varying vec3 vDir;
  ${FOG_GLSL}
  float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  const mat2 RT = mat2(1.6, 1.2, -1.2, 1.6);
  // 6 октав облака; в lo — только первые 3 (крупная форма, для освещения)
  float fbm6(vec2 p, out float lo){ float s = 0.0, a = 0.5; lo = 0.0; for (int k = 0; k < 6; k++){ s += a * noise(p); if (k == 2) lo = s / 0.875; p = RT * p; a *= 0.5; } return s / 0.984375; }
  float fbm3(vec2 p){ float s = 0.0, a = 0.5; for (int k = 0; k < 3; k++){ s += a * noise(p); p = RT * p; a *= 0.5; } return s / 0.875; }
  void main(){
    vec3 d = normalize(vDir);
    float mu = d.y, m = max(mu, 0.0);
    float cs = dot(d, uSun);
    vec2 sunH = normalize(uSun.xz);
    vec2 dh = d.xz / max(length(d.xz), 1e-4);
    float tw = dot(dh, sunH) * 0.5 + 0.5;                       // 1 — по азимуту солнца, 0 — за спиной
    vec3 haze = fogTint(d);
    // воздух: тёплая пыльная дымка у горизонта, к зениту — холодная синева сквозь смог
    vec3 hor = mix(haze, vec3(0.80, 0.56, 0.40), tw * tw * 0.5);
    vec3 mid = mix(vec3(0.40, 0.41, 0.46), vec3(0.54, 0.46, 0.43), tw * tw * 0.6);
    vec3 zen = vec3(0.15, 0.21, 0.32);
    vec3 col = mix(hor, mid, 1.0 - exp(-m * 5.0));
    col = mix(col, zen, smoothstep(0.22, 1.0, m));
    // рассеяние вперёд вокруг солнца (Хеньи — Гринстейн) и закатное зарево вдоль горизонта
    float g = 0.78;
    float ph = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * cs, 1.5) * 0.0796;
    col += uSunC * ph * 0.28 * (0.45 + 0.55 * exp(-m * 3.0));
    col += vec3(0.50, 0.24, 0.10) * pow(tw, 4.0) * exp(-m * 6.0) * 0.45;
    float dens = 0.0;
    if (mu > 0.0){
      // кучевые облака на «потолке»: проекция направления на плоскость, медленный ветер
      vec2 uv = d.xz / (mu + 0.12) * 1.25 + vec2(uTime * 0.006, uTime * 0.0025);
      vec2 q = vec2(fbm3(uv * 0.7 + vec2(1.7, 9.2)), fbm3(uv * 0.7 + vec2(8.3, 2.8)));
      vec2 cp = uv * 1.3 + q * 0.95;
      float lo, n = fbm6(cp, lo);
      n -= (1.0 - smoothstep(0.45, 0.80, n)) * fbm3(cp * 6.0) * 0.26;      // рваные края
      float cov = 0.50 + (noise(uv * 0.18 + 3.1) - 0.5) * 0.22;              // где-то просветы, где-то плотнее
      dens = smoothstep(cov, cov + 0.09, n);
      float lo2 = fbm3(cp + sunH * 0.16);                         // плотность чуть ближе к солнцу: где она меньше — светлый край
      float lit = clamp(0.50 + (lo - lo2) * 3.4, 0.0, 1.0);
      float thick = smoothstep(cov + 0.05, cov + 0.45, n);                    // толстые середины темнее снизу
      vec3 dark = vec3(0.22, 0.19, 0.20);
      vec3 bright = mix(vec3(0.84, 0.68, 0.56), uSunC, 0.35);
      vec3 cc = mix(dark, bright, lit * (1.0 - thick * 0.45));
      cc *= 0.80 + clamp((n - lo) * 3.0 + 0.35, 0.0, 0.45);      // «цветная капуста»: мелкие клубы светлее и темнее
      cc += uSunC * pow(max(cs, 0.0), 10.0) * (1.0 - thick) * 1.1;          // светящаяся кромка у солнца
      cc = mix(cc, hor, exp(-m * 6.5) * 0.85);                   // дальние облака тонут в дымке
      dens *= smoothstep(0.0, 0.12, m);
      col = mix(col, cc, dens * 0.94);
      // перистые полосы выше кучевых
      vec2 cu = d.xz / (mu + 0.06);
      cu = vec2(cu.x * 0.80 + cu.y * 0.60, -cu.x * 0.60 + cu.y * 0.80) * vec2(0.35, 1.7) + vec2(uTime * 0.004, 0.0);
      float ci = smoothstep(0.60, 0.90, fbm3(cu)) * smoothstep(0.06, 0.35, m) * (1.0 - dens) * 0.22;
      col = mix(col, mix(vec3(0.86, 0.77, 0.70), uSunC, 0.35), ci);
    } else {
      col = mix(hor, haze * 0.78, clamp(-mu * 3.0, 0.0, 1.0));
    }
    // солнце: диск и ореол, облака его прикрывают
    float disk = smoothstep(0.99978, 0.99988, cs);
    float bloom = pow(max(cs, 0.0), 600.0) * 0.5 + pow(max(cs, 0.0), 60.0) * 0.18;
    col += (vec3(1.0, 0.92, 0.78) * disk * 1.6 + uSunC * bloom) * (1.0 - dens * 0.88) * smoothstep(-0.02, 0.02, mu);
    // у самого горизонта — ровно та же дымка, что на дальних башнях
    float al = mu < -0.02 ? min(420.0, (max(cameraPosition.y, 0.0) + 6.0) / -mu) : 420.0;      // вниз — до земли: море смога лежит плоско, а не висит занавесом
    vec3 at, air = airTint(d * al, al, at);
    col = mix(col, air, exp(-m * 11.0) * (1.0 - at.g * 0.6));           // у горизонта — тот же плывущий смог, что между башнями
    col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;               // без полос на плавных переходах
    gl_FragColor = vec4(min(col, 1.0), 1.0);             // небо не ярче белого: иначе свечение съедает силуэты башен
  }`;
