// Солнце по-настоящему: две карты глубины со стороны солнца.
// Городская снимается один раз (дома не двигаются; башни за краем арены не в счёт — закат светит поверх них): по ней видно, где вечерний свет доходит, — для лучей в дымке, кусков и мягкой проверки «здесь солнце».
// Живая снимается каждый кадр вокруг героя: враги отбрасывают тень своей формы на землю, ступени, стены, друг на друга.
import * as THREE from 'three';

// w — точка относительно камеры, n — куда смотрит поверхность. sunShade: 1 — на солнце, 0 — в тени (город и живые вместе)
export const SHADOW_GLSL = `
  uniform highp sampler2DShadow uShS; uniform highp sampler2DShadow uShD; uniform mat4 uShSm; uniform mat4 uShDm; uniform vec4 uShK; uniform vec3 uShN;
  float shCity(vec3 w){ if (uShK.x < 0.5) return 1.0; vec3 q = (uShSm * vec4(w, 1.0)).xyz; if (q.z >= 1.0 || q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return 1.0; q.z -= uShK.z; return texture(uShS, q); }
  float shLive(vec3 w, vec3 n){
    if (uShK.y < 0.5) return 1.0; vec4 r = uShDm * vec4(w + n * uShN.y, 1.0); vec3 q = r.xyz; vec2 e = abs(q.xy - 0.5); float edge = max(e.x, e.y); if (edge > 0.499 || q.z >= 1.0) return 1.0; q.z -= uShN.z;
    float p = uShN.x, s = texture(uShD, q) * 2.0; s += texture(uShD, q + vec3(p, p * 0.4, 0.0)) + texture(uShD, q + vec3(-p, -p * 0.4, 0.0)) + texture(uShD, q + vec3(p * 0.4, -p, 0.0)) + texture(uShD, q + vec3(-p * 0.4, p, 0.0));
    #ifdef SOFT
    p *= 2.3; s += texture(uShD, q + vec3(p, 0.0, 0.0)) + texture(uShD, q - vec3(p, 0.0, 0.0)) + texture(uShD, q + vec3(0.0, p, 0.0)) + texture(uShD, q - vec3(0.0, p, 0.0)); s *= 0.6;
    #endif
    return mix(s / 6.0, 1.0, smoothstep(0.42, 0.499, edge)); }
  float sunShade(vec3 w){ return min(shCity(w), shLive(w, vec3(0.0))); }`;

const DEPTH_FS = 'void main(){ gl_FragColor = vec4(1.0); }';
const depthRT = n => { const t = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); t.compareFunction = THREE.LessEqualCompare; t.minFilter = t.magFilter = THREE.LinearFilter; const r = new THREE.WebGLRenderTarget(n, n, {depthTexture: t, depthBuffer: true, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, format: THREE.RedFormat, type: THREE.UnsignedByteType}); return r; };

/** toSun — к солнцу в координатах three.js; city — [{geo, matrix, lo, hi}] куски города для разовой съёмки. */
export function makeSun(renderer, toSun, city){
  const one = depthRT(1), U = {uShS: {value: one.depthTexture}, uShD: {value: one.depthTexture}, uShSm: {value: new THREE.Matrix4()}, uShDm: {value: new THREE.Matrix4()}, uShK: {value: new THREE.Vector4(0, 0, 0.0012, 0)}, uShN: {value: new THREE.Vector3(1 / 2048, 0.03, 0.0006)}};
  const S = toSun.clone().normalize(), X = new THREE.Vector3(0, 1, 0).cross(S).normalize(), Y = S.clone().cross(X).normalize(), V = new THREE.Matrix4().makeBasis(X, Y, S), bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  const cam = () => { const c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); c.matrixAutoUpdate = false; return c; }, cs = cam(), cd = cam(), live = new THREE.Scene(), T = new THREE.Matrix4(), ms = new THREE.Matrix4(), md = new THREE.Matrix4(), v = new THREE.Vector3(), at = new THREE.Vector3(); let rtS = null, rtD = null, R = 26, side = 0, liveOn = false, cityN = 0;
  const place = (c, p, half, hy, len) => { c.left = -half; c.right = half; c.bottom = -hy; c.top = hy; c.near = 0; c.far = len; c.updateProjectionMatrix(); c.matrix.copy(V).setPosition(p); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert(); };
  const shoot = (rt, sc, c) => { const o = renderer.getRenderTarget(), a = renderer.autoClear; renderer.autoClear = true; renderer.setRenderTarget(rt); renderer.render(sc, c); renderer.setRenderTarget(o); renderer.autoClear = a; };
  const blank = new THREE.Scene(); shoot(one, blank, cs);               // пустую карту тоже надо один раз снять: иначе у неё нет картинки и шейдеры города не рисуются
  return {
    U, live, toSun: S, get city(){ return !!rtS; },
    /** Городская карта: n — точек по стороне, 0 — не нужна. */
    setCity(n){
      if (n === cityN) return; cityN = n; if (rtS){ rtS.depthTexture.dispose(); rtS.dispose(); rtS = null; U.uShS.value = one.depthTexture; } U.uShK.value.x = 0; if (!n) return;
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], A = [X, Y, S], cut = k => Math.max(-113, Math.min(113, k)); for (const q of city) for (let i = 0; i < 8; i++){ v.set(cut(i & 1 ? q.lo.x : q.hi.x), i & 2 ? q.lo.y : q.hi.y, cut(i & 4 ? q.lo.z : q.hi.z)); A.forEach((a, k) => { const d = a.dot(v); if (d < lo[k]) lo[k] = d; if (d > hi[k]) hi[k] = d; }); }
      const c = v.copy(X).multiplyScalar((lo[0] + hi[0]) / 2).addScaledVector(Y, (lo[1] + hi[1]) / 2).addScaledVector(S, hi[2] + 1), len = hi[2] - lo[2] + 2; place(cs, c, (hi[0] - lo[0]) / 2 + 1, (hi[1] - lo[1]) / 2 + 1, len);
      rtS = depthRT(n); const sc = new THREE.Scene(), mat = new THREE.ShaderMaterial({vertexShader: 'varying vec3 vP; void main(){ vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'varying vec3 vP; void main(){ if (max(abs(vP.x), abs(vP.z)) > 110.6) discard; gl_FragColor = vec4(1.0); }', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2});
      for (const q of city){ const m = new THREE.Mesh(q.geo, mat); m.matrixAutoUpdate = false; m.matrix.copy(q.matrix); m.frustumCulled = false; sc.add(m); } shoot(rtS, sc, cs); mat.dispose();
      ms.copy(bias).multiply(cs.projectionMatrix).multiply(cs.matrixWorldInverse); U.uShS.value = rtS.depthTexture; U.uShK.value.x = 1; U.uShK.value.z = 0.35 / len;
    },
    /** Живая карта: n — точек, r — метров вокруг героя; 0 — выключить. */
    setLive(n, r){ if (n !== side){ if (rtD){ rtD.depthTexture.dispose(); rtD.dispose(); rtD = null; U.uShD.value = one.depthTexture; } side = n; if (n){ rtD = depthRT(n); shoot(rtD, blank, cd); U.uShD.value = rtD.depthTexture; } } R = r; liveOn = !!n; if (!n) U.uShK.value.y = 0; },
    get liveOn(){ return liveOn; },
    /** Каждый кадр: сдвинуть под камеру, снять живых. */
    update(camera, any){
      const e = camera.matrixWorld.elements; at.set(e[12], e[13], e[14]); if (rtS) U.uShSm.value.copy(ms).multiply(T.makeTranslation(at.x, at.y, at.z)); U.uShK.value.y = liveOn && any ? 1 : 0; if (!liveOn || !any) return;
      const px = 2 * R / side, f = Math.hypot(e[8], e[10]) || 1; v.set(at.x - e[8] / f * R * 0.62, at.y, at.z - e[10] / f * R * 0.62); const a = Math.round(v.dot(X) / px) * px, b = Math.round(v.dot(Y) / px) * px, c = v.dot(S), len = 150; v.copy(X).multiplyScalar(a).addScaledVector(Y, b).addScaledVector(S, c + 70);
      place(cd, v, R, R, len); shoot(rtD, live, cd); md.copy(bias).multiply(cd.projectionMatrix).multiply(cd.matrixWorldInverse).multiply(T.makeTranslation(at.x, at.y, at.z)); U.uShDm.value.copy(md); U.uShN.value.set(1.1 / side, px * 1.6, (px * 2.2 + 0.02) / len);
    },
  };
}
export const DEPTH_FRAG = DEPTH_FS;
