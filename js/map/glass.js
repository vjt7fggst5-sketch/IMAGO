// Стекло кабины трескается. Герой разом теряет много здоровья — на стекле, со стороны удара, появляется трещина: осколки преломляют город, стенки ловят солнце, в центре крошка или дыра.
// Лечишься — трещина медленно срастается: от кончиков к центру. Рисунок трещин — models/crack-1…3.webp (стенд /home/claude/glass). Рисует последний проход кадра (glow.js), поэтому рама и приборы остаются целыми.
import * as THREE from 'three';
export const GLASS = `
uniform sampler2D tK1, tK2, tK3; uniform vec4 uKr[3]; uniform vec4 uKp[3]; uniform vec3 uKl; uniform vec2 uKs;      // uKr: место x, y, радиус, поворот · uKp: фронт, сила, вид, зеркало · uKl: свет вокруг · uKs: ширина/высота, точек в высоте
uniform vec3 uKd, uKc;      // откуда светит солнце (в осях экрана) и каким цветом
struct Crack { vec2 off; vec3 add; float dark; float frost; float rib; float glint; float spec; vec2 n; };
// где и как треснуло в этой точке экрана: сдвиг картинки и что нарисовать сверху
Crack crack(vec2 uv){
  Crack k; k.off = vec2(0.0); k.add = vec3(0.0); k.dark = 0.0; k.frost = 0.0; k.rib = 0.0; k.glint = 0.0; k.spec = 0.0; k.n = vec2(0.0); vec2 s = (uv * 2.0 - 1.0) * vec2(uKs.x, 1.0);
  for (int i = 0; i < 3; i++){
    if (uKp[i].y <= 0.001) continue; vec2 p = (s - uKr[i].xy) / uKr[i].z; if (dot(p, p) > 0.98) continue; float cs = cos(uKr[i].w), sn = sin(uKr[i].w), m = uKp[i].w; vec2 q = vec2(p.x * cs + p.y * sn, p.y * cs - p.x * sn); q.x *= m;
    vec2 t = vec2((q.x * 0.5 + 0.5 + uKp[i].z) * 0.5, q.y * 0.5 + 0.5); float px = 2.0 / (uKs.y * uKr[i].z), e = max(px, 0.0010);
    float d0 = textureLod(tK1, t, 0.0).r; vec3 a = textureLod(tK2, t, 0.0).rgb, b = textureLod(tK3, t, 0.0).rgb; float age = b.r * 1.3, v = smoothstep(uKp[i].x + 0.02, uKp[i].x - 0.16, age) * smoothstep(0.0, 0.30, uKp[i].y) * smoothstep(0.05, 0.21, length(s)); if (v <= 0.0) continue;
    vec2 g = vec2(textureLod(tK1, t + vec2(e * 0.25, 0.0), 0.0).r - textureLod(tK1, t - vec2(e * 0.25, 0.0), 0.0).r, textureLod(tK1, t + vec2(0.0, e * 0.5), 0.0).r - textureLod(tK1, t - vec2(0.0, e * 0.5), 0.0).r); float gl = length(g); g = gl > 0.002 ? g / gl : vec2(0.0);
    float d = (d0 * 2.0 - 1.0) * 0.024 + (1.0 - v) * 0.0045, aa = px * 0.8, ln = smoothstep(aa, -aa, d + px * 0.10) * (0.35 + 0.65 * b.b), near = exp(-max(d, 0.0) / 0.0055) * step(0.002, gl);
    vec2 tl = (a.rg * 2.0 - 1.0) * step(0.012, abs(a.r - 0.502) + abs(a.g - 0.502)), of = tl * 0.075 + g * near * 0.012 * b.b; of.x *= m; g.x *= m; vec2 back = vec2(of.x * cs - of.y * sn, of.x * sn + of.y * cs), gn = vec2(g.x * cs - g.y * sn, g.x * sn + g.y * cs);
    float ph = dot(gn, uKd.xy) - (a.b * 1.5 - 0.55), sp = exp(-ph * ph * 26.0); k.spec = max(k.spec, (a.b > 0.02 ? sp * a.b : 0.0) * v * (1.0 - ln));      // у каждой стенки свой угол: поворачиваешься — вспыхивают другие
    k.off += back * v * uKr[i].z; k.n += gn * near * v; k.dark = max(k.dark, ln * v); k.frost = max(k.frost, b.g * v); k.rib = max(k.rib, a.b * v * (1.0 - ln)); vec2 tw = vec2(tl.x * m * cs - tl.y * sn, tl.x * m * sn + tl.y * cs);
    k.glint = max(k.glint, exp(-abs(d - 0.0016) / (0.0009 + px * 0.5)) * v * (0.4 + 0.6 * b.b) * step(0.002, gl)); k.add += vec3(tw, length(tl)) * v;
  }
  return k;
}
  vec3 blur(vec2 u){ vec2 r = vec2(0.030 / uKs.x, 0.030); return (min(src(u), vec3(1.6)) + min(src(u + r), vec3(1.6)) + min(src(u - r), vec3(1.6)) + min(src(u + vec2(r.x, -r.y)), vec3(1.6)) + min(src(u + vec2(-r.x, r.y)), vec3(1.6))) * 0.2; }
// цвет треснувшего стекла: c — картинка за ним (уже преломлённая)
vec3 glassShade(vec3 c, Crack k, vec2 uv){
  if (k.dark + k.frost + k.rib + k.glint + k.add.z <= 0.001) return c;
  vec2 as = vec2(1.0 / uKs.x, 1.0); float tl = min(k.add.z * 1.3, 1.0), fr = k.frost;
  if (tl > 0.004){ float fl = 0.5 + 0.5 * dot(k.add.xy, uKd.xy); vec3 F = blur(clamp(uv + k.add.xy * as * 0.30, 0.01, 0.99)); c = mix(c, c * 0.86 + F * 0.22 * fl + uKc * 0.05 * fl * fl, tl); }      // осколок повёрнут: в нём отражается другое место
  if (k.dark + fr + k.rib + k.glint < 0.003) return c;
  vec3 E = min(src(clamp(uv + k.n * as * 0.17, 0.002, 0.998)), vec3(2.0)), A = blur(uv) * 0.6 + uKl * 0.40; float li = dot(k.n, normalize(uKd.xy + vec2(0.0, 0.35)));
  vec3 w = E * 0.70 + A * 0.45; c = mix(c, w * (0.45 + 0.85 * k.rib), k.rib * 0.66); c += uKc * k.spec * 1.15;                      // стенка трещины и вспышка солнца на ней
  c *= 1.0 - 0.74 * k.dark; c += (A * 0.9 + E * 0.5 + uKc * 0.35 * max(li, 0.0)) * k.glint * smoothstep(-0.35, 0.85, li);            // сама щель тёмная, край ловит свет
  vec3 f = (A * 0.95 + uKl * 0.30) * (0.45 + 1.15 * fr) + uKc * 0.55 * smoothstep(0.72, 1.0, fr); c = mix(c, f, smoothstep(0.0, 0.35, fr) * 0.80);      // пыль и крошка
  return c;
}
`;
const V4 = n => Array.from({length: n}, () => new THREE.Vector4(0, 0, 1, 0)), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), R = (a, b) => a + (b - a) * Math.random();
export const glassU = {uKn: {value: 0}, tK1: {value: null}, tK2: {value: null}, tK3: {value: null}, uKr: {value: V4(3)}, uKp: {value: V4(3)}, uKl: {value: new THREE.Vector3(0.4, 0.4, 0.4)}, uKs: {value: new THREE.Vector2(1.78, 1080)}, uKd: {value: new THREE.Vector3(0, 0, 1)}, uKc: {value: new THREE.Vector3(1, 0.7, 0.45)}};
for (const p of glassU.uKp.value) p.set(0, 0, 0, 1);
/** Рисунки трещин — в видеопамять. Первый — серый: 8 МБ вместо 32. */
export function loadGlass(renderer){
  if (glassU.tK1.value) return Promise.resolve();
  return Promise.all([1, 2, 3].map(i => new Promise((ok, bad) => { const im = new Image(); im.onload = () => { const t = new THREE.Texture(im); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; if (i === 1) t.format = THREE.RedFormat; t.needsUpdate = true; renderer.initTexture(t); ok(t); }; im.onerror = bad; im.src = 'models/crack-' + i + '.webp'; }))).then(([a, b, c]) => { glassU.tK1.value = a; glassU.tK2.value = b; glassU.tK3.value = c; });
}

export const CRACK = {MIN: 24, WINDOW: 0.6, HOLE: 46, BACK: 0.12};      // сколько здоровья надо потерять (на «ЖЕСТЬ»; на лёгких уровнях враги бьют слабее — и порог ниже) и за сколько секунд; с какого удара — пробоина; как быстро срастается, доля в секунду
/** scene — сцена эффектов (осколки летят в ней), sfx — звук. */
export function makeGlass(scene, sfx){
  const C = Array.from({length: 3}, () => ({on: false, x: 0, y: 0, r: 1, a: 0, v: 0, m: 1, t: 0, front: 0, level: 0, want: 1, hurt: 0, pops: []})), hits = []; let hp = -1, last = null;
  // осколки, отлетевшие от удара
  const N = 84, geo = new THREE.InstancedBufferGeometry(), A = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4), B = new THREE.InstancedBufferAttribute(new Float32Array(N * 4).fill(-99), 4); let k = 0, liveT = 0;
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.9, -0.55, 0, 1, -0.3, 0, -0.1, 0.95, 0]), 3)); geo.setAttribute('a', A); geo.setAttribute('b', B); geo.instanceCount = N;
  const U = {uT: {value: 0}, uAsp: {value: 1.78}, uKl: glassU.uKl, uKc: glassU.uKc, uKd: glassU.uKd}, chips = new THREE.Mesh(geo, new THREE.ShaderMaterial({uniforms: U, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: `attribute vec4 a, b; uniform float uT, uAsp; varying vec3 vB; varying vec3 vN; varying float vF;
      void main(){ float t = uT - b.x; vF = 0.0; if (t < 0.0 || t > b.w){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } vF = 1.0 - smoothstep(b.w * 0.55, b.w, t); vB = vec3(gl_VertexID == 0, gl_VertexID == 1, gl_VertexID == 2);
        float f = fract(b.z * 7.13), g = fract(b.z * 3.77), w = (6.0 + 13.0 * f) * t + b.z * 9.0, u = (5.0 + 11.0 * g) * t + b.z * 5.0; vec3 q = vec3(position.x * (0.55 + 0.7 * f), position.y * (0.5 + 0.8 * g), 0.0); float cw = cos(w), sw = sin(w), cu = cos(u), su = sin(u);
        mat3 M = mat3(cw, sw, 0.0, -sw * cu, cw * cu, su, sw * su, -cw * su, cu); q = M * q; vN = M * vec3(0.0, 0.0, 1.0); vec2 p = a.xy + a.zw * (1.0 - exp(-t * 2.6)) / 2.6 - vec2(0.0, 1.55 * t * t); p += q.xy * b.y * (1.0 + 1.5 * t); gl_Position = vec4(p.x / uAsp, p.y, 0.0, 1.0); }`,
    fragmentShader: `uniform vec3 uKl, uKc, uKd; varying vec3 vB; varying vec3 vN; varying float vF;
      void main(){ vec3 n = normalize(vN); if (n.z < 0.0) n = -n; float e = min(vB.x, min(vB.y, vB.z)), rim = smoothstep(0.16, 0.0, e), s = pow(max(dot(n, normalize(vec3(uKd.xy, 0.55))), 0.0), 18.0), f = pow(1.0 - n.z, 2.0); vec3 c = uKl * (0.22 + 0.95 * f + 0.95 * rim) + uKc * (s * 4.2 + rim * 0.40); float al = 0.18 + 0.34 * f + 0.34 * rim; gl_FragColor = vec4(c, al) * vF; }`})); chips.frustumCulled = false; chips.renderOrder = 55; chips.visible = false; scene.add(chips);
  function burst(c, n){ for (let i = 0; i < n; i++, k = (k + 1) % N){ const an = R(0, 6.283), d = Math.abs(R(-1, 1) * R(0, 1)) * 0.16 * c.r, sp = R(0.25, 1.7) * (0.6 + c.r * 0.5); A.setXYZW(k, c.x + Math.cos(an) * d, c.y + Math.sin(an) * d, Math.cos(an) * sp, Math.sin(an) * sp + 0.35); B.setXYZW(k, U.uT.value + R(0, 0.03), R(0.006, 0.026) * (Math.random() < 0.18 ? 1.9 : 1), R(0, 1), R(0.45, 1.05)); } A.needsUpdate = B.needsUpdate = true; liveT = 1.2; chips.visible = true; }
  // куда на стекле: к источнику удара, но не на прицел и не под раму
  function place(G, asp){
    const h = G.hero, d = h.hurtDir, W = Math.min(asp * 0.62, 1.25); let x = R(-1, 1), y = R(-0.2, 0.6); if (d){ const l = Math.hypot(...d) || 1, q = i => (d[0] * h[i][0] + d[1] * h[i][1] + d[2] * h[i][2]) / l, r = q('right'), f = q('fwd'), u = q('up'); if (f > 0.25){ x = r / f * 0.9; y = u / f + 0.12; } else { x = r < 0 ? -1.1 : 1.1; y = 0.2 + u * 0.5; } }
    x = clamp(x, -W, W) + R(-0.14, 0.14); y = clamp(y, -0.34, 0.50) + R(-0.10, 0.12); const l = Math.hypot(x, y); if (l < 0.42){ const a = l < 0.05 ? R(0.3, 2.8) : Math.atan2(y, x) + R(-0.4, 0.4); x = Math.cos(a) * 0.46 * 1.25; y = Math.sin(a) * 0.42; } return [x, y];
  }
  function hit(G, dmg, asp, at = null, hurt = dmg){
    const sev = clamp((dmg - CRACK.MIN) / 50, 0, 1), r = 0.64 + 0.70 * Math.pow(sev, 0.8), [x, y] = at || place(G, asp), near = C.filter(c => c.on).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0]; let c = C.find(q => !q.on);
    if (near && (Math.hypot(near.x - x, near.y - y) < 0.36 || !c)){ c = near; c.r = Math.max(r, Math.min(1.25, c.r * 1.08)); c.hurt = c.hurt * c.level + hurt; c.want = 1; c.level = Math.max(c.level, 0.9); c.front = Math.min(c.front, 0.75); c.t = 0; }      // сюда уже били: трещина пошла дальше
    else Object.assign(c, {on: true, x, y, r, a: R(0, 6.283), v: dmg >= CRACK.HOLE ? 1 : 0, m: Math.random() < 0.5 ? -1 : 1, t: 0, front: 0, level: 1, want: 1, hurt});
    c.pops = [R(0.30, 0.55), R(0.7, 1.1), R(1.3, 2.1)].map(t => [t, R(0.06, 0.12)]); burst(c, Math.round(26 + 34 * sev)); if (sfx) sfx.play(sev > 0.35 ? 'glassbig' : 'glass', null, 0.8 + 0.2 * sev, R(0.94, 1.06)); last = c; return c;
  }
  function clear(){ for (const c of C) c.on = false; hits.length = 0; hp = -1; glassU.uKn.value = 0; chips.visible = false; liveT = 0; }
  return {on: 1, C, hit, clear, mesh: chips,
    /** light — {front, sky, sun} из кабины (cockpit.js); view — матрица камеры; sun — куда светит солнце в осях рисунка. */
    update(G, dt, camera, sun, light, h){
      const H = G.hero, asp = camera.aspect; U.uT.value += dt; U.uAsp.value = asp; glassU.uKs.value.set(asp, h); if (liveT > 0 && (liveT -= dt) <= 0) chips.visible = false;
      if (hp < 0) hp = H.hp; const d = hp - H.hp; hp = H.hp; for (const q of hits) q[0] += dt; while (hits.length && hits[0][0] > CRACK.WINDOW) hits.shift();
      if (d > 0.01){ hits.push([0, d]); const e = G.diff ? G.diff.dmg : 1, s = hits.reduce((a, q) => a + q[1], 0) / e; if (s >= CRACK.MIN && this.on){ if (last && last.on && last.t < CRACK.WINDOW){ last.hurt += d; last.r = Math.max(last.r, Math.min(1.35, last.r + d / e * 0.010)); } else hit(G, s, asp, null, s * e); hits.length = 0; } }
      else if (d < -0.01){ let left = -d; const all = C.reduce((a, c) => a + (c.on ? c.hurt * c.want : 0), 0); for (const c of C) if (c.on && all > 0) c.want = Math.max(0, c.want - left / all * c.want); if (H.hp >= H.max - H.hard - 0.5) for (const c of C) c.want = 0; }      // сколько вернул — настолько и срослось
      let n = 0; for (let i = 0; i < 3; i++){ const c = C[i], p = glassU.uKp.value[i]; if (!c.on || !this.on){ p.y = 0; if (!this.on) c.on = false; continue; } c.t += dt; n = 1;
        const go = 1.16 * (1 - Math.pow(1 - Math.min(1, c.t / 0.13), 2.2)); c.front = Math.max(c.front, go); for (const q of c.pops) if (c.t > q[0] && q[1] > 0){ const s = Math.min(q[1], dt * 2.6); if (q[2] === undefined){ q[2] = 1; if (sfx && c.level > 0.6) sfx.play('glasstick', null, 0.55, R(0.9, 1.15)); } q[1] -= s; c.front += s; }      // мгновенный удар, потом ещё три щелчка
        c.level = Math.max(c.want, c.level - dt * CRACK.BACK * (0.55 + 0.9 * c.level)); if (c.level < 0.004){ c.on = false; p.y = 0; continue; } const f = Math.min(c.front, 0.10 + 1.42 * Math.pow(c.level, 0.85)); p.set(f, c.level, c.v, c.m); glassU.uKr.value[i].set(c.x, c.y, c.r * (1 + 0.012 * Math.min(1, c.t * 0.5)), c.a); }
      glassU.uKn.value = n; if (!n && liveT <= 0) return; const e = camera.matrixWorldInverse.elements, sx = e[0] * sun.x + e[4] * sun.y + e[8] * sun.z, sy = e[1] * sun.x + e[5] * sun.y + e[9] * sun.z, sz = e[2] * sun.x + e[6] * sun.y + e[10] * sun.z; glassU.uKd.value.set(sx, sy, sz);
      const F = light.front, S = light.sky, k2 = light.sun; glassU.uKl.value.set(F.x * 0.20 + S.x * 0.42, F.y * 0.20 + S.y * 0.42, F.z * 0.20 + S.z * 0.42); const w = 1 + 1.8 * C.reduce((a, c) => Math.max(a, c.on ? Math.exp(-c.t / 0.09) : 0), 0), m = (F.x + F.y + F.z) / 3 * 0.18; glassU.uKc.value.set((F.x * 0.30 + m + 0.95 * k2) * w, (F.y * 0.30 + m + 0.70 * k2) * w, (F.z * 0.30 + m + 0.50 * k2) * w);      // w — вспышка в миг удара
    }};
}
