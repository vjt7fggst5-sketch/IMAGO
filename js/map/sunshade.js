// Солнце по-настоящему. Городская карта глубины снимается один раз (дома не двигаются; башни за краем арены не в счёт — закат светит поверх них): по ней видно, куда доходит вечерний свет.
// Живые карты снимаются каждый кадр вокруг героя: две со стороны солнца (рядом — подробная, дальше — пошире) и одна снизу. В каждой точке лежит не глубина, а «есть ли тут кто-то и на какой он высоте»,
// поэтому карту можно размывать: у ног тень чёткая, а чем дальше от того, кто её бросает, тем мягче — как на настоящем закате. Снимок снизу даёт тень-касание под ступнями и руками, даже где солнца нет.
import * as THREE from 'three';
import {ORG_GLSL} from './batch.js';

// w — точка относительно камеры, n — куда смотрит поверхность. Всюду 1 — светло, 0 — темно
export const SHADOW_GLSL = `
  uniform highp sampler2DShadow uShS; uniform sampler2D uShD; uniform sampler2D uShE; uniform sampler2D uShT; uniform mat4 uShSm; uniform mat4 uShDm; uniform mat4 uShEm; uniform mat4 uShTm; uniform vec4 uShK; uniform vec4 uShL; uniform vec4 uShN;      // K: город, живые, сдвиг, сила касания · L: точек карты на метр (рядом, дальше, снизу), 1 / высота солнца · N: полутень, сила, сторона карты солнца, сторона карты снизу
  float shCity(vec3 w){ if (uShK.x < 0.5) return 1.0; vec3 q = (uShSm * vec4(w, 1.0)).xyz; if (q.z >= 1.0 || q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return 1.0; q.z -= uShK.z; return texture(uShS, q); }
  float shSoft(sampler2D m, vec2 u, float y, float tpm){
    vec4 a = textureLod(m, u, 3.0); if (a.g < 0.002) return 0.0; float h = max(a.r / a.g - y, 0.0) * uShL.w, r = max(clamp(h * uShN.x, 0.010, 0.55) * tpm, 1.0), l = log2(r), e = 0.62 * r / uShN.z;      // h — метров до того, кто заслоняет
    vec4 s = textureLod(m, u + vec2(e, e * 0.4), l) + textureLod(m, u + vec2(-e, -e * 0.4), l) + textureLod(m, u + vec2(-e * 0.4, e), l) + textureLod(m, u + vec2(e * 0.4, -e), l); if (s.g < 0.012) return 0.0; return s.g * 0.25 * smoothstep(0.004, 0.055, s.r / s.g - y); }
  // тень живых на солнце; up — на сколько метров поднять точку, чтобы тело не темнило само себя
  float shLive(vec3 w, float up){
    if (uShK.y < 0.5) return 1.0; float y = w.y + up; vec2 q = (uShDm * vec4(w, 1.0)).xy, e = abs(q - 0.5); if (max(e.x, e.y) < 0.46) return 1.0 - shSoft(uShD, q, y, uShL.x);
    q = (uShEm * vec4(w, 1.0)).xy; e = abs(q - 0.5); float d = max(e.x, e.y); if (d > 0.495) return 1.0; return 1.0 - shSoft(uShE, q, y, uShL.y) * smoothstep(0.495, 0.42, d); }
  // тень-касание: чем ближе тело к полу, тем темнее и чётче
  float shFeet(vec3 w){
    if (uShK.w < 0.01) return 1.0; vec2 q = (uShTm * vec4(w, 1.0)).xy, e = abs(q - 0.5); float d = max(e.x, e.y); if (d > 0.495) return 1.0; float y = w.y, o = 1.0, lie = 0.0; vec4 a = textureLod(uShT, q, 6.0); if (a.g < 0.0012) return 1.0;
    vec3 R = vec3(0.07, 0.20, 0.50) * uShL.z; for (int i = 0; i < 3; i++){ float r = max(R[i], 1.0), s = 0.55 * r / uShN.w; float l = log2(r); a = textureLod(uShT, q + vec2(s, s * 0.4), l) + textureLod(uShT, q - vec2(s, s * 0.4), l) + textureLod(uShT, q + vec2(-s * 0.4, s), l) + textureLod(uShT, q + vec2(s * 0.4, -s), l); if (a.g < 0.004) continue;
      float h = a.r / a.g - y; if (h < -0.20) continue; h = max(h, 0.0); if (i == 2) lie = 1.0 - smoothstep(0.18, 0.60, h); o *= 1.0 - (1.0 - exp(-a.g * (i == 0 ? 0.9 : i == 1 ? 1.7 : 3.4))) * (i == 0 ? 0.70 * exp(-h * 6.0) : i == 1 ? 0.72 * exp(-h * 1.7) : 0.74 * exp(-h * 0.60)); }
    o = mix(o, 0.46 + 0.54 * o, lie);      // лежит, а не стоит: под рукой или телом темно, но не чёрная лужа вокруг
    return mix(1.0, pow(o, uShK.w), smoothstep(0.495, 0.42, d)); }
  float sunShade(vec3 w){ return min(shCity(w), shLive(w, 0.10)); }`;

export const DEPTH_FRAG = 'uniform float uShY; varying vec3 vW; void main(){ gl_FragColor = vec4(vW.y + cameraPosition.y - uShY, 1.0, 0.0, 1.0); }';      // высота точки над глазом героя и «здесь кто-то есть»: два числа, вдвое легче прежних четырёх
const depthRT = n => { const t = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); t.compareFunction = THREE.LessEqualCompare; t.minFilter = t.magFilter = THREE.LinearFilter; return new THREE.WebGLRenderTarget(n, n, {depthTexture: t, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RedFormat, type: THREE.UnsignedByteType}); };
const softRT = n => new THREE.WebGLRenderTarget(n, n, {type: THREE.HalfFloatType, format: THREE.RGFormat, depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter});

/** toSun — к солнцу в координатах three.js; city — [{lo, hi} — ящики кусков, {geo} — буферы города для разовой съёмки]. uOrg — где стоит каждый кусок (batch.js). */
export function makeSun(renderer, toSun, city){
  const one = depthRT(1), dot = softRT(1), M4 = () => ({value: new THREE.Matrix4()}), S = toSun.clone().normalize(), U = {uShS: {value: one.depthTexture}, uShD: {value: dot.texture}, uShE: {value: dot.texture}, uShT: {value: dot.texture}, uShSm: M4(), uShDm: M4(), uShEm: M4(), uShTm: M4(), uShK: {value: new THREE.Vector4(0, 0, 0.0012, 0)}, uShL: {value: new THREE.Vector4(1, 1, 1, 1 / S.y)}, uShN: {value: new THREE.Vector4(0.05, 1, 1024, 512)}};
  const X = new THREE.Vector3(0, 1, 0).cross(S).normalize(), Y = S.clone().cross(X).normalize(), V = new THREE.Matrix4().makeBasis(X, Y, S), bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1), UPV = new THREE.Matrix4().makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, -1, 0));      // смотрит снизу вверх
  const cam = () => { const c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); c.matrixAutoUpdate = false; return c; }, cs = cam(), cd = cam(), ct = cam(), live = new THREE.Scene(), T = new THREE.Matrix4(), ms = new THREE.Matrix4(), v = new THREE.Vector3(), at = new THREE.Vector3(), uShY = {value: 0}, clear = new THREE.Color();
  let rtS = null, L = null, side = 0, soft = 1, far = 40, cityN = 0;
  const place = (c, B, p, half, hy, len) => { c.left = -half; c.right = half; c.bottom = -hy; c.top = hy; c.near = 0; c.far = len; c.updateProjectionMatrix(); c.matrix.copy(B).setPosition(p); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert(); };
  const shoot = (rt, sc, c, zero = false) => { const o = renderer.getRenderTarget(), a = renderer.autoClear, al = renderer.getClearAlpha(); renderer.autoClear = true; if (zero){ renderer.getClearColor(clear); renderer.setClearColor(0x000000, 0); } renderer.setRenderTarget(rt); renderer.render(sc, c); if (zero) renderer.setClearColor(clear, al); renderer.setRenderTarget(o); renderer.autoClear = a; };
  const blank = new THREE.Scene(); shoot(one, blank, cs); shoot(dot, blank, cs, true);               // пустую карту тоже надо один раз снять: иначе у неё нет картинки и шейдеры города не рисуются
  const link = (m, c) => m.copy(bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse).multiply(T.makeTranslation(at.x, at.y, at.z));
  return {
    U, live, uShY, toSun: S, get city(){ return !!rtS; }, get maps(){ return L; },
    /** Городская карта: n — точек по стороне, 0 — не нужна. */
    setCity(n){
      if (n === cityN) return; cityN = n; if (rtS){ rtS.depthTexture.dispose(); rtS.dispose(); rtS = null; U.uShS.value = one.depthTexture; } U.uShK.value.x = 0; if (!n) return;
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], A = [X, Y, S], cut = k => Math.max(-113, Math.min(113, k)); for (const q of city) if (q.lo) for (let i = 0; i < 8; i++){ v.set(cut(i & 1 ? q.lo.x : q.hi.x), i & 2 ? q.lo.y : q.hi.y, cut(i & 4 ? q.lo.z : q.hi.z)); A.forEach((a, k) => { const d = a.dot(v); if (d < lo[k]) lo[k] = d; if (d > hi[k]) hi[k] = d; }); }
      const c = v.copy(X).multiplyScalar((lo[0] + hi[0]) / 2).addScaledVector(Y, (lo[1] + hi[1]) / 2).addScaledVector(S, hi[2] + 1), len = hi[2] - lo[2] + 2; place(cs, V, c, (hi[0] - lo[0]) / 2 + 1, (hi[1] - lo[1]) / 2 + 1, len);
      rtS = depthRT(n); const sc = new THREE.Scene(), mat = new THREE.ShaderMaterial({uniforms: {uOrg: this.uOrg}, vertexShader: ORG_GLSL + 'attribute vec4 place; varying vec3 vP; void main(){ vP = fromEye(place, vec3(0.0)); gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }', fragmentShader: 'varying vec3 vP; void main(){ if (max(abs(vP.x), abs(vP.z)) > 110.6) discard; gl_FragColor = vec4(1.0); }', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2});
      for (const q of city) if (q.geo){ const m = new THREE.Mesh(q.geo, mat); m.matrixAutoUpdate = false; m.frustumCulled = false; sc.add(m); } shoot(rtS, sc, cs); mat.dispose();
      ms.copy(bias).multiply(cs.projectionMatrix).multiply(cs.matrixWorldInverse); U.uShS.value = rtS.depthTexture; U.uShK.value.x = 1; U.uShK.value.z = 0.35 / len;
    },
    /** Живые карты: n — точек по стороне (0 — выключить), мягкость, сила, на сколько метров видны. */
    setLive(n, softness = 1, dark = 1, range = 40){
      soft = softness; far = Math.max(14, range); U.uShN.value.x = 0.020 * softness; U.uShN.value.y = dark; if (n === side) return; side = n; if (L) L.forEach(r => r.dispose()); L = null; U.uShD.value = U.uShE.value = U.uShT.value = dot.texture; U.uShK.value.y = U.uShK.value.w = 0; if (!n) return;
      const m = Math.min(1024, n / 2); L = [softRT(n), softRT(n), softRT(m)]; L.forEach(r => shoot(r, blank, cd, true)); U.uShD.value = L[0].texture; U.uShE.value = L[1].texture; U.uShT.value = L[2].texture; U.uShN.value.z = n; U.uShN.value.w = m;
    },
    get liveOn(){ return !!L; }, get far(){ return L ? far : 0; },
    /** Может ли тело с центром c (координаты three.js) и радиусом r попасть хоть на одну из трёх живых карт этого кадра. Остальных в карты не рисуем. */
    reach(camera){
      if (!L) return () => false; const e = camera.matrixWorld.elements, f = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / f, fz = -e[10] / f, half = far * 0.62, B = Math.min(26, half), q = R => [e[12] + fx * R * 0.66, e[13] - 1.6, e[14] + fz * R * 0.66], p = q(half), g = q(B), n = q(Math.min(11, far * 0.5)), dot = (a, x, y, z) => a.x * x + a.y * y + a.z * z, c = [[dot(X, ...p), dot(Y, ...p), half], [dot(X, ...n), dot(Y, ...n), Math.min(11, far * 0.5)]];
      return (x, y, z, r) => { r += 1; if (Math.abs(x - g[0]) < B + r && Math.abs(z - g[2]) < B + r) return true; const a = dot(X, x, y, z), b = dot(Y, x, y, z); return c.some(k => Math.abs(a - k[0]) < k[2] + r && Math.abs(b - k[1]) < k[2] + r); };
    },
    /** Каждый кадр: сдвинуть под камеру, снять живых. */
    update(camera, any){
      const e = camera.matrixWorld.elements; at.set(e[12], e[13], e[14]); if (rtS) U.uShSm.value.copy(ms).multiply(T.makeTranslation(at.x, at.y, at.z)); const on = !!L && any && live.children.some(o => o.visible); U.uShK.value.y = on ? 1 : 0; U.uShK.value.w = on ? U.uShN.value.y : 0; if (!on) return; uShY.value = at.y;
      const f = Math.hypot(e[8], e[10]) || 1, fx = -e[8] / f, fz = -e[10] / f;
      const sun = (rt, R, m) => { const px = 2 * R / side; v.set(at.x + fx * R * 0.66, at.y - 1.6, at.z + fz * R * 0.66); const a = Math.round(v.dot(X) / px) * px, b = Math.round(v.dot(Y) / px) * px, c = v.dot(S); v.copy(X).multiplyScalar(a).addScaledVector(Y, b).addScaledVector(S, c + 80); place(cd, V, v, R, R, 160); shoot(rt, live, cd, true); link(m, cd); return side / (2 * R); };
      const near = Math.min(11, far * 0.5), half = far * 0.62, k = U.uShL.value; k.x = sun(L[0], near, U.uShDm.value); k.y = sun(L[1], half, U.uShEm.value);
      const m = L[2].width, R = Math.min(26, half), px = 2 * R / m; v.set(Math.round((at.x + fx * R * 0.66) / px) * px, at.y - 40, Math.round((at.z + fz * R * 0.66) / px) * px); place(ct, UPV, v, R, R, 80); shoot(L[2], live, ct, true); link(U.uShTm.value, ct); k.z = m / (2 * R);
    },
  };
}
