// Мрамор стены мага: модель плиты (models/mage-wall.bin) и камень на ней (models/marble.jpg — из картинки автора). Общие для боя (gore-view.js) и бестиария (actors/mage.js).
// Лицо и спина полированные: прожилки, блик солнца, отражение неба и домов. Края — свежий скол: рыхлый, сахарный, с искрами кристаллов. Собирают /home/claude/marble/tex.py и mesh.py.
import * as THREE from 'three';
export const SLAB = {W: 4.4, H: 3.0, D: 0.6};
export function slabGeo(buf){
  const D = new DataView(buf), n = D.getUint32(4, true), m = D.getUint32(8, true), F = new Float32Array(buf.slice(12, 12 + n * 28)), I = new Uint16Array(buf.slice(12 + n * 28, 12 + n * 28 + m * 2)), g = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(F, 7);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('uv', new THREE.InterleavedBufferAttribute(ib, 2, 3)); g.setAttribute('aK', new THREE.InterleavedBufferAttribute(ib, 2, 5)); g.setIndex(new THREE.BufferAttribute(I, 1)); return g;
}
export function marbleTex(aniso = 8){ const t = new THREE.TextureLoader().load('models/marble.jpg'); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; return t; }
/** Цвет мрамора по яркости: белое тёплое, прожилки серо-синие. */
export const STONE = `vec3 mbl(float v){ v = 0.10 + 0.90 * v; return v * mix(vec3(0.88, 0.93, 1.04), vec3(1.0, 0.985, 0.96), smoothstep(0.35, 0.85, v)) * 1.06; }`;
export const SLAB_VERT = `attribute vec2 aK; varying vec2 vUv; varying vec2 vK; varying vec3 vW; varying vec3 vO; varying vec3 vNf; uniform float uDry;
  void main(){ vUv = uv; vK = aK; vO = position; vec4 w = modelMatrix * vec4(position, 1.0); vNf = mat3(modelMatrix) * vec3(0.0, 0.0, position.z > 0.0 ? 1.0 : -1.0); vW = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }`;
// uBase — высота пола под стеной относительно глаза; SUN(w, n) и LAMPS(w, n) подставляет хозяин
export const slabFrag = (head, sun, lamps, haze) => `uniform sampler2D uStone; uniform vec3 uSun; uniform vec3 uSunC; uniform vec3 uSkyC; uniform vec3 uGndC; uniform vec3 uHorC; uniform float uBase; uniform float uAmbK; varying vec2 vUv; varying vec2 vK; varying vec3 vW; varying vec3 vO; varying vec3 vNf; ${head} ${STONE}
  float mh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } vec3 mh3(vec2 p){ return vec3(mh(p), mh(p + 17.3), mh(p + 41.7)); }
  float mn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mh(i), mh(i + vec2(1.0, 0.0)), f.x), mix(mh(i + vec2(0.0, 1.0)), mh(i + vec2(1.0, 1.0)), f.x), f.y); }
  // что видно в полировке: закат, тёмные дома, пол
  vec3 around(vec3 r){ float a = atan(r.x, r.z) * 5.1, i = floor(a), h = 0.12 + 0.34 * mh(vec2(i, 3.0)) + 0.14 * mh(vec2(floor(a * 2.7), 9.0)), y = r.y, s = max(dot(normalize(vec3(r.x, max(r.y, 0.0) * 0.6, r.z)), normalize(vec3(uSun.x, uSun.y * 0.6, uSun.z))), 0.0); vec3 sky = mix(uHorC, uSkyC, smoothstep(0.0, 0.75, y)) + uSunC * (0.75 * pow(s, 5.0)), dom = uGndC * 1.1 + uHorC * 0.06 + uSunC * 0.10 * pow(s, 3.0); 
    vec3 c = mix(dom, sky, smoothstep(h - 0.012, h + 0.012, y)); return mix(uGndC * 0.8, c, smoothstep(-0.03, 0.02, y)); }
  void main(){
    vec3 v = normalize(vW), g = normalize(cross(dFdx(vW), dFdy(vW))); if (dot(g, v) > 0.0) g = -g; float far = length(vW), rough = vK.x; vec3 n = rough > 0.5 ? g : normalize(vNf);
    vec2 q = vec2(vO.x + vO.z * 0.93, vO.y + vO.z * 1.07); float near = smoothstep(7.0, 1.5, far), tone = texture2D(uStone, vUv).r;
    { vec2 e = q * 300.0; float w = smoothstep(0.9, 0.3, max(fwidth(e.x), fwidth(e.y))); tone += (mh(floor(e)) - 0.5) * 0.05 * w * smoothstep(0.55, 0.8, tone); }      // кристаллы вплотную
    if (rough > 0.5){                                             // скол: зерно мнёт грань, цвет светлее и суше
      vec2 e = q * 70.0; float a = mn(e), b = mn(e + vec2(0.35, 0.0)), c = mn(e + vec2(0.0, 0.35)), a2 = mn(q * 13.0), b2 = mn(q * 13.0 + vec2(0.3, 0.0)), c2 = mn(q * 13.0 + vec2(0.0, 0.3)); vec3 t = normalize(cross(n, abs(n.y) > 0.8 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0))), s = cross(n, t); n = normalize(n + (t * (a - b) + s * (a - c)) * 1.1 * near + (t * (a2 - b2) + s * (a2 - c2)) * 1.3); tone = mix(tone, 0.94, 0.30) * (0.88 + 0.14 * a * near + 0.10 * a2); }
    vec3 base = mbl(tone); float sd = ${sun}, up = n.y * 0.5 + 0.5, high = clamp((vW.y - uBase) / 0.9, 0.0, 1.0), ao = vK.y * mix(0.50, 1.0, smoothstep(0.0, 0.55, high)) * mix(0.86, 1.0, high);
    float d = dot(n, uSun), dif = rough > 0.5 ? max(d, 0.0) : max(d, 0.0); vec3 amb = (rough > 0.5 ? mix(vec3(0.40, 0.385, 0.39), vec3(0.80, 0.80, 0.83), up) : mix(vec3(0.42, 0.40, 0.42), vec3(0.76, 0.79, 0.88), up)) * uAmbK * ao; vec3 l = ${lamps};
    vec3 c = base * (amb + uSunC * dif * sd * 0.60 + l * mix(0.75, 1.0, ao));
    c += base * uSunC * pow(max(dot(v, uSun), 0.0), 3.0) * (rough > 0.5 ? 0.05 : 0.02) * sd;      // тонкий край светится насквозь
    vec3 h = normalize(uSun - v); float nh = max(dot(n, h), 0.0);
    if (rough > 0.5){                                             // искры кристаллов
      vec2 k = q * 330.0, i = floor(k); vec3 r = mh3(i) * 2.0 - 1.0; vec3 m = normalize(n + r * 0.9); float s = pow(max(dot(m, h), 0.0), 60.0) * sd + pow(max(dot(m, normalize(vec3(-uSun.x, 1.2, -uSun.z) - v)), 0.0), 90.0) * 0.30; c += (uSunC * 0.6 + 0.08) * s * smoothstep(4.0, 1.0, far) * smoothstep(0.5, 0.2, length(fract(k) - 0.5)); }
    else {
      vec3 w = vec3(mn(q * 0.9) - 0.5, mn(q * 0.9 + 7.0) - 0.5, 0.0) * 0.012, r = reflect(v, normalize(n + w)); float f = 0.075 + 0.925 * pow(1.0 - max(dot(-v, n), 0.0), 3.6), dull = smoothstep(0.35, 0.8, tone); f = min(f * 1.35, 0.80) * mix(0.75, 1.0, dull);      // прожилки чуть матовее
      c = mix(c, around(r) * mix(0.6, 1.0, ao), f); c += uSunC * sd * (pow(nh, 420.0) * 5.5 + pow(nh, 46.0) * 0.16) * step(0.0, d) + l * f * 0.9; }
    gl_FragColor = vec4(${haze}, 1.0);
  }`;
