// Карантинный щит на границе карты: выше крыш крайних домов. Издалека видна только светящаяся кромка, вблизи поле загорается: два слоя сот в глубину, по рёбрам бежит ток, от игрока расходятся круги.
// META.shield: [x0, z0, x1, z1, низ, верх] в координатах игры (z на север). Тот же расчёт — в Unity, Resources/ImagoShield.shader.
import * as THREE from 'three';

export const SHIELD_VERT = `
  attribute float aLow; varying vec3 vW; varying float vLow;
  void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vLow = aLow; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const SHIELD_FRAG = `
  uniform float uTime; varying vec3 vW; varying float vLow;
  float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0, 1.0)), f.x), f.y); }
  // сота: место внутри ячейки и её номер; .x — расстояние до ребра (0 на ребре, 0.5 в середине)
  vec4 hex(vec2 p){ vec2 r = vec2(1.0, 1.7320508), h = r * 0.5, a = mod(p, r) - h, b = mod(p - h, r) - h, g = dot(a, a) < dot(b, b) ? a : b, q = abs(g); return vec4(0.5 - max(dot(q, h), q.x), g, dot(p - g, vec2(1.0, 57.0))); }
  void main(){
    vec3 v = vW - cameraPosition; float d = length(v), up = vW.y - vLow, far = 1.0 - smoothstep(18.0, 52.0, d), near = 1.0 - smoothstep(2.0, 27.0, d); if (far <= 0.0) discard; v /= d;
    bool alongX = abs(dFdx(vW.x)) + abs(dFdy(vW.x)) > abs(dFdx(vW.z)) + abs(dFdy(vW.z)); vec2 p = vec2(alongX ? vW.x : vW.z, vW.y), eye = vec2(alongX ? cameraPosition.x : cameraPosition.z, cameraPosition.y), dir = vec2(alongX ? v.x : v.z, v.y); float face = max(abs(alongX ? v.z : v.x), 0.08), t = uTime, r = length(p - eye);
    float S = 1.45; vec4 A = hex(p / S), B = hex((p + dir / face * min(0.55, 1.2 * face)) / (S * 0.5) + 0.37); float wa = max(fwidth(p.x) + fwidth(p.y), 1e-4) / S, id = h1(vec2(A.w, 3.0)), ib = h1(vec2(B.w, 7.0));      // второй слой — мельче и на полметра глубже
    float cloud = vn(p * 0.45 + vec2(t * 0.22, -t * 0.35)) * 0.6 + vn(p * 1.3 + vec2(-t * 0.5, t * 0.3)) * 0.4;
    float ln = smoothstep(0.020 + wa, 0.004, A.x), gl = exp(-A.x * 13.0), l2 = smoothstep(0.045 + wa * 2.0, 0.010, B.x) * (1.0 - smoothstep(6.0, 16.0, d));
    float run = pow(0.5 + 0.5 * sin(dot(p, vec2(1.9, 1.1)) - t * 2.6 + id * 6.2832), 6.0), blink = smoothstep(0.72, 1.0, 0.5 + 0.5 * sin(t * (0.5 + id) + id * 40.0));                                       // ток по рёбрам; отдельные ячейки дышат
    float w1 = fract(r * 0.11 - t * 0.42), wave = smoothstep(0.62, 0.97, w1) * smoothstep(1.0, 0.97, w1) * exp(-r * 0.16), touch = exp(-r * r * 0.10) * smoothstep(9.0, 1.5, d);                                 // круги от игрока; там, где он рядом, ячейки горят сильнее
    float cell = (0.030 + 0.075 * cloud * cloud + 0.11 * blink * (0.5 + cloud) + 0.16 * touch * (0.4 + 0.6 * id)) * (1.0 - 0.55 * smoothstep(0.0, 0.42, A.x)), graze = 1.0 + 1.6 * pow(1.0 - min(face, 1.0), 3.0);
    float e = cell + gl * (0.10 + 0.20 * run + 0.30 * wave + 0.22 * touch) + l2 * (0.05 + 0.10 * ib + 0.12 * wave), hot = ln * (0.16 + 0.75 * run * (0.35 + cloud) + 0.70 * wave + 0.45 * touch);
    float edge = exp(-up * 3.2) * (0.55 + 0.45 * vn(vec2(p.x * 2.6 - t * 3.0, t * 2.0))) + exp(-abs(up - 0.05) * 26.0) * 1.1, rise = exp(-up * 0.55) * (0.30 + 0.70 * vn(vec2(p.x * 1.7, up * 0.9 - t * 1.6))) * 0.30;      // кромка внизу: отсюда поле поднимается
    vec3 c = (vec3(0.02, 0.20, 0.62) * (e * 1.5 + rise) + vec3(0.10, 0.62, 1.0) * (hot + e * 0.45) + vec3(0.75, 0.96, 1.0) * hot * hot * 0.65) * graze * near * near + vec3(0.06, 0.50, 1.0) * (edge * 0.55 + rise * 0.5) * far + vec3(0.8, 0.97, 1.0) * edge * edge * 0.30 * far;
    gl_FragColor = vec4(c, min(0.30, (e * 0.9 + 0.05) * near * near));
  }`;

export function makeShield(list){
  if (!list.length) return null;
  const pos = new Float32Array(list.length * 18), low = new Float32Array(list.length * 6);
  list.forEach(([x0, z0, x1, z1, y0, y1], i) => {
    const a = [x0, y0, -z0], b = [x0, y1, -z0], c = [x1, y1, -z1], d = [x1, y0, -z1];
    pos.set([...a, ...b, ...c, ...a, ...c, ...d], i * 18); low.fill(y0, i * 6, i * 6 + 6);
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aLow', new THREE.BufferAttribute(low, 1));
  const mat = new THREE.ShaderMaterial({uniforms: {uTime: {value: 0}}, vertexShader: SHIELD_VERT, fragmentShader: SHIELD_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, fog: false});
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 4; m.visible = false; return m;
}
