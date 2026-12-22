// Костры в бочках: пламя растёт из углей, язык крупными пикселями, 14 кадров в секунду — под ретро-картинку. Плюс зарево и искры.
// META.fires: [x, низ пламени, z, размер] в координатах игры (z на север). Тот же расчёт — в Unity, Resources/ImagoFlame.shader.
import * as THREE from 'three';

export const FLAME_VERT = `
  attribute vec2 aCorner; attribute vec4 aKind;                  // aKind: вид (0 пламя, 1 зарево, 2 искра), зерно, размер, номер искры
  uniform float uTime; varying vec2 vC; varying vec3 vK;
  float h1(float n){ return fract(sin(n * 91.345) * 47453.5453); }
  void main(){
    vec3 b = position; vec2 c = aCorner; float s = aKind.z, k = 0.0;
    vec3 to = cameraPosition - b; to.y = 0.0; vec3 f = normalize(to + vec3(1e-4, 0.0, 0.0)), r = vec3(f.z, 0.0, -f.x), u = vec3(0.0, 1.0, 0.0), p;
    if (aKind.x < 0.5) p = b + r * c.x * 0.47 * s + u * (c.y * 0.5 + 0.5) * 1.45 * s;
    else if (aKind.x < 1.5) { vec3 g = b + u * 0.45 * s, e = normalize(cameraPosition - g), r2 = normalize(cross(u, e)), u2 = cross(e, r2); p = g + e * 0.35 + (r2 * c.x + u2 * c.y) * 1.25 * s; }
    else {
      float n = aKind.w + aKind.y * 57.0, a = h1(n) * 6.283; k = fract(uTime * (0.35 + 0.3 * h1(n + 3.0)) + h1(n + 7.0));
      vec3 o = vec3(cos(a), 0.0, sin(a)) * (0.10 + 0.55 * k * h1(n + 11.0)) + u * (0.35 + 2.3 * k) + vec3(sin(uTime * 2.3 + n), 0.0, cos(uTime * 1.9 + n)) * 0.12 * k;
      p = b + o * s + (r * c.x + u * c.y) * 0.017 * s;
    }
    vC = c * 0.5 + 0.5; vK = vec3(aKind.x, aKind.y, k); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
export const FLAME_FRAG = `
  uniform float uTime; varying vec2 vC; varying vec3 vK;
  float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }
  void main(){
    if (vK.x > 1.5) { float a = vK.z < 0.7 ? 1.0 : (1.0 - vK.z) / 0.3; gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.25), vec3(0.9, 0.22, 0.04), vK.z) * a, 0.0); return; }
    float t = floor(uTime * 14.0) / 14.0 + vK.y * 31.7;
    if (vK.x > 0.5) { float d = length(vC - 0.5) * 2.0, a = max(0.0, 1.0 - d); gl_FragColor = vec4(vec3(1.0, 0.36, 0.09) * a * a * (0.36 + 0.07 * ns(vec2(t * 5.0, 1.0))), 0.0); return; }
    vec2 p = (floor(vC * vec2(24.0, 37.0)) + 0.5) / vec2(24.0, 37.0); float y = p.y, x = (p.x - 0.5) * 2.0;
    x += (ns(vec2(t * 1.3, y * 1.6 - t * 1.1)) - 0.5) * 0.75 * y * y + (ns(vec2(7.0, y * 4.0 - t * 3.2)) - 0.5) * 0.30 * y;
    float n = ns(vec2(x * 2.1 + 5.0, y * 2.4 - t * 2.5)) * 0.62 + ns(vec2(x * 4.6, y * 5.2 - t * 4.3)) * 0.38;      // языки бегут вверх
    float w = 0.80 * pow(max(0.0, 1.0 - y), 0.62) * (0.72 + 0.28 * smoothstep(0.0, 0.16, y)), d = abs(x) / max(w, 0.02);
    float h = 1.02 - d * d * (0.55 + 0.45 * y) - y * 0.60 + (n - 0.5) * (0.35 + 1.75 * y);
    if (h < 0.20) discard;
    vec3 c = h > 0.86 ? vec3(1.0, 0.93, 0.62) : h > 0.66 ? vec3(1.0, 0.74, 0.24) : h > 0.44 ? vec3(1.0, 0.46, 0.09) : h > 0.30 ? vec3(0.88, 0.22, 0.04) : vec3(0.48, 0.08, 0.03);
    float a = h > 0.30 ? 0.96 : 0.62; gl_FragColor = vec4(c * a, a * 0.92);
  }`;
const SPARKS = 9;

// Все костры одной сеткой: на каждый — зарево, пламя и искры. Углы четырёхугольника разводит шейдер.
export function fireArrays(list){
  const per = 2 + SPARKS, n = list.length * per, pos = new Float32Array(n * 12), cor = new Float32Array(n * 8), kind = new Float32Array(n * 16), idx = new Uint16Array(n * 6);
  let q = 0;
  list.forEach((f, i) => { for (let j = 0; j < per; j++, q++){
    for (let v = 0; v < 4; v++){ pos.set([f[0], f[1], -f[2]], q * 12 + v * 3); cor.set([v === 0 || v === 3 ? -1 : 1, v < 2 ? -1 : 1], q * 8 + v * 2); kind.set([j === 0 ? 1 : j === 1 ? 0 : 2, (i * 0.37 + 0.13) % 1, f[3] || 1, j], q * 16 + v * 4); }
    idx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6);
  } });
  return {pos, cor, kind, idx};
}
export function makeFires(list){
  if (!list.length) return null;
  const a = fireArrays(list), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(a.pos, 3)); g.setAttribute('aCorner', new THREE.BufferAttribute(a.cor, 2)); g.setAttribute('aKind', new THREE.BufferAttribute(a.kind, 4)); g.setIndex(new THREE.BufferAttribute(a.idx, 1));
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({uniforms: {uTime: {value: 0}}, vertexShader: FLAME_VERT, fragmentShader: FLAME_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, fog: false}));
  m.frustumCulled = false; m.renderOrder = 3; return m;
}
