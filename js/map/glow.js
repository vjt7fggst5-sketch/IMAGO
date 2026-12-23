// Живой свет и последняя обработка кадра.
// 1) Свет боя: вспышки, взрывы, молнии и снаряды освещают город, врагов, стены и руки. Лампочки собирает буфер эффектов (js/fx/energy.js, Batch.lit).
// 2) Кадр: отражения в лужах, свечение вокруг ярких мест, цвет. Лужу помечает шейдер мира: в прозрачности кадра — сколько отражать.
// Тот же расчёт — в Unity (Resources/ImagoLive.hlsl, ImagoPost.shader, ImagoPuddle.shader). Меняешь здесь — поменяй и там.
import * as THREE from 'three';

export const LAMPS = 8;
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
const BRIGHT = `uniform sampler2D tA; uniform vec2 uPx; varying vec2 vUv;
  vec3 f(vec2 o){ vec3 c = min(texture2D(tA, vUv + o * uPx).rgb, vec3(6.0)); if (!(c.r + c.g + c.b < 20.0)) return vec3(0.0); float m = max(c.r, max(c.g, c.b)), s = m - min(c.r, min(c.g, c.b)); return c * smoothstep(1.0, 1.7, m + s * 0.42); }      // светится то, что ярче белого, и сочный неон
  void main(){ vec3 c = f(vec2(-1.0, -1.0)) + f(vec2(1.0, -1.0)) + f(vec2(-1.0, 1.0)) + f(vec2(1.0, 1.0)); gl_FragColor = vec4(c * 0.25, 1.0); }`;
const DOWN = `uniform sampler2D tA; uniform vec2 uPx; varying vec2 vUv;
  void main(){ vec3 c = texture2D(tA, vUv).rgb * 4.0; c += texture2D(tA, vUv + uPx).rgb + texture2D(tA, vUv - uPx).rgb + texture2D(tA, vUv + vec2(uPx.x, -uPx.y)).rgb + texture2D(tA, vUv - vec2(uPx.x, -uPx.y)).rgb; gl_FragColor = vec4(c / 8.0, 1.0); }`;
const UP = `uniform sampler2D tA; uniform sampler2D tB; uniform vec2 uPx; uniform float uK; varying vec2 vUv;
  void main(){ vec2 h = uPx; vec3 c = texture2D(tA, vUv + vec2(-2.0 * h.x, 0.0)).rgb + texture2D(tA, vUv + vec2(2.0 * h.x, 0.0)).rgb + texture2D(tA, vUv + vec2(0.0, -2.0 * h.y)).rgb + texture2D(tA, vUv + vec2(0.0, 2.0 * h.y)).rgb
      + (texture2D(tA, vUv + vec2(-h.x, h.y)).rgb + texture2D(tA, vUv + h).rgb + texture2D(tA, vUv + vec2(h.x, -h.y)).rgb + texture2D(tA, vUv - h).rgb) * 2.0; gl_FragColor = vec4(texture2D(tB, vUv).rgb + c / 12.0 * uK, 1.0); }`;
const FINAL = `uniform sampler2D tA; uniform sampler2D tB; uniform float uBloom; uniform float uTime;
  #ifdef MIRROR
  uniform highp sampler2D tD; uniform mat4 uInv; uniform mat4 uProj; uniform mat4 uCam; uniform vec3 uSun; uniform vec3 uSunC; uniform sampler2D uSmog;
  #endif
  varying vec2 vUv;
  float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  #ifdef MIRROR
  vec3 at(vec2 uv, float d){ vec4 p = uInv * vec4(vec3(uv, d) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
  vec3 dusk(vec3 d){                                                // небо для луж, если отражение не попало в кадр
    float m = max(d.y, 0.0), t = max(dot(d, uSun), 0.0); vec3 c = mix(vec3(0.50, 0.40, 0.36), vec3(0.24, 0.28, 0.38), smoothstep(0.02, 0.55, m)); return c + uSunC * (pow(t, 4.0) * 0.28 + pow(t, 40.0) * 0.6); }
  vec3 mirror(vec3 base, float k){
    float d = texture2D(tD, vUv).x; vec3 p = at(vUv, d), v = normalize(p), w = (uCam * vec4(p, 1.0)).xyz;
    vec2 rp = vec2(texture2D(uSmog, w.xz * 0.21 + uTime * 0.021).r, texture2D(uSmog, w.zx * 0.23 - uTime * 0.017).g) - 0.5;      // рябь
    vec3 n = normalize(vec3(rp.x * 0.075, 1.0, rp.y * 0.075)), r = normalize(reflect(normalize(mat3(uCam) * v), n)); vec3 rv = normalize((vec4(r, 0.0) * uCam).xyz); if (r.y < 0.01) return base;
    float t = 0.12, dt = 0.16, hit = 0.0; vec2 uv = vUv; float j = h1(gl_FragCoord.xy); t += dt * j * 0.6;
    for (int i = 0; i < STEPS; i++){
      vec3 q = p + rv * t; if (q.z > -0.2) break; vec4 c = uProj * vec4(q, 1.0); vec2 u = c.xy / c.w * 0.5 + 0.5; if (u.x < 0.0 || u.x > 1.0 || u.y < 0.0 || u.y > 1.0) break;
      float s = texture2D(tD, u).x; uv = u; if (s >= 1.0){ hit = 0.6; } else { hit = 0.0; float z = at(u, s).z, over = z > -0.5 ? 0.0 : z - q.z;      // руки и оружие в лужах не отражаем
         if (over > 0.02) hit = 0.5; if (over > 0.02 && over < 0.35 + dt * 1.6){
        float a = t - dt, b = t; for (int k2 = 0; k2 < 4; k2++){ float m = (a + b) * 0.5; vec3 q2 = p + rv * m; vec4 c2 = uProj * vec4(q2, 1.0); vec2 u2 = c2.xy / c2.w * 0.5 + 0.5; if (at(u2, texture2D(tD, u2).x).z > q2.z){ b = m; uv = u2; } else a = m; }
        hit = 1.0; break; } }
      dt *= GROW; t += dt;
    }
    vec2 e = smoothstep(vec2(0.0), vec2(0.10, 0.12), uv) * smoothstep(vec2(0.0), vec2(0.10, 0.06), 1.0 - uv); float in_ = hit > 0.0 ? e.x * e.y : 0.0; float s = 0.006 + 0.012 * min(t / 20.0, 1.0);
    vec3 c = (texture2D(tA, uv).rgb * 2.0 + texture2D(tA, uv + vec2(0.0, s)).rgb + texture2D(tA, uv - vec2(0.0, s)).rgb) * 0.25; c = mix(dusk(r) * 0.8, min(c, vec3(2.5)), in_); return mix(base, c, k);
  }
  #endif
  void main(){
    vec4 s = texture2D(tA, vUv); vec3 c = s.rgb; if (!(c.r + c.g + c.b < 9999.0)) c = vec3(0.0);
    #ifdef MIRROR
    float k = (1.0 - s.a) * 1.25; if (k > 0.02) c = mirror(c, min(k, 0.92));
    #else
    c = mix(c, vec3(0.36, 0.31, 0.32), clamp((1.0 - s.a) * 0.42, 0.0, 0.5));      // простой вид: лужа просто светлее от неба
    #endif
    c += texture2D(tB, vUv).rgb * uBloom;
    float m = max(c.r, max(c.g, c.b)); if (m > 1.0) c = mix(c / m, vec3(1.0), smoothstep(1.0, 3.6, m) * 0.75);      // слишком яркое белеет, а не сереет
    float l = dot(c, vec3(0.30, 0.59, 0.11)); c = mix(vec3(l), c, 1.13);                                          // цвет чуть сочнее
    c = max(c, 0.0); vec3 q = c * c * (3.0 - 2.0 * c); c = mix(c, q, 0.24); c = mix(c, c * vec3(0.93, 0.98, 1.09), (1.0 - smoothstep(0.0, 0.42, l)) * 0.7) * vec3(1.03, 1.0, 0.985);      // контраст, холодные тени, тёплый свет
    gl_FragColor = vec4(c + (h1(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 200.0, 1.0);
  }`;

/** Кадр: сцена рисуется в картинку, потом обрабатывается. q: 2 — всё, 1 — проще (телефон), 0 — без отражений и сглаживания. */
export function makePost(renderer, world, uSmog, coarse){
  const gl = renderer.getContext(), hdr0 = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')); let hdr = hdr0, aa = true, type = hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
  const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const cam = new THREE.Camera(), sc = new THREE.Scene(), mesh = new THREE.Mesh(tri); mesh.frustumCulled = false; sc.add(mesh);
  const mat = (fs, u, defines) => new THREE.ShaderMaterial({vertexShader: VS, fragmentShader: fs, uniforms: u, defines, depthTest: false, depthWrite: false, blending: THREE.NoBlending});
  const V = v => ({value: v}), T = () => V(null), bright = mat(BRIGHT, {tA: T(), uPx: V(new THREE.Vector2())}), down = mat(DOWN, {tA: T(), uPx: V(new THREE.Vector2())}), up = mat(UP, {tA: T(), tB: T(), uPx: V(new THREE.Vector2()), uK: V(1)});
  let level = coarse ? 1 : 2, rt = null, D = [], S = [], W = 0, H = 0, fin = null; const size = new THREE.Vector2();
  function build(){
    drop(); renderer.getDrawingBufferSize(size); W = Math.max(8, size.x); H = Math.max(8, size.y);
    const depthTexture = level ? new THREE.DepthTexture(W, H, THREE.UnsignedIntType) : null; rt = new THREE.WebGLRenderTarget(W, H, {type, samples: level && aa ? 4 : 0, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, ...(depthTexture ? {depthTexture} : {})});
    const n = level === 2 ? 5 : 4; let k = level === 2 ? 2 : 4; const make = () => new THREE.WebGLRenderTarget(Math.max(2, Math.round(W / k)), Math.max(2, Math.round(H / k)), {type, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter});
    for (let i = 0; i < n; i++, k *= 2){ D.push(make()); if (i < n - 1) S.push(make()); }
    fin = mat(FINAL, {tA: V(rt.texture), tB: V(S[0].texture), uBloom: V(0.62), uTime: V(0), ...(level ? {tD: V(depthTexture), uInv: T(), uProj: T(), uCam: T(), uSun: world.uSun, uSunC: world.uSunC, uSmog} : {})}, level ? {MIRROR: 1, STEPS: level === 2 ? 30 : 15, GROW: level === 2 ? '1.17' : '1.42'} : {});
  }
  function drop(){ for (const t of [rt, ...D, ...S]) if (t){ if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); } if (fin) fin.dispose(); D = []; S = []; rt = fin = null; }
  const pass = (m, to) => { mesh.material = m; renderer.setRenderTarget(to); renderer.render(sc, cam); };
  return {
    get level(){ return level; }, set level(v){ if (v !== level){ level = v; if (rt) drop(); } }, get hdr(){ return hdr; }, off: false,
    render(scene, camera, time){
      if (this.off){ renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
      renderer.getDrawingBufferSize(size); if (!rt || size.x !== W || size.y !== H){
        build();                                                      // не каждый телефон умеет такой кадр: не вышло — берём проще, а в крайнем случае рисуем как раньше
        for (;;){ renderer.setRenderTarget(rt); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE) break; if (aa) aa = false; else if (hdr){ hdr = false; aa = true; type = THREE.UnsignedByteType; } else if (level) level = 0; else { this.off = true; world.uWet.value = 0; this.render(scene, camera, time); return; } build(); }
      }
      const ac = renderer.autoClear;
      renderer.setRenderTarget(rt); renderer.render(scene, camera); renderer.autoClear = false;
      bright.uniforms.tA.value = rt.texture; bright.uniforms.uPx.value.set(level === 2 ? 0.5 / W : 1 / W, level === 2 ? 0.5 / H : 1 / H); pass(bright, D[0]);
      for (let i = 1; i < D.length; i++){ const a = D[i - 1]; down.uniforms.tA.value = a.texture; down.uniforms.uPx.value.set(1 / a.width, 1 / a.height); pass(down, D[i]); }
      let a = D[D.length - 1]; for (let i = S.length - 1; i >= 0; i--){ up.uniforms.tA.value = a.texture; up.uniforms.tB.value = D[i].texture; up.uniforms.uPx.value.set(0.5 / a.width, 0.5 / a.height); up.uniforms.uK.value = 0.85; pass(up, S[i]); a = S[i]; }
      const u = fin.uniforms; u.uTime.value = time; if (level){ u.uInv.value = camera.projectionMatrixInverse; u.uProj.value = camera.projectionMatrix; u.uCam.value = camera.matrixWorld; } pass(fin, null); renderer.autoClear = ac;
    },
    drop, get rt(){ return rt; },
  };
}
