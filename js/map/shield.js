// Карантинный щит на границе карты: выше крыш крайних домов. Издалека его не видно, вблизи загорается сотами — упереться в невидимое нельзя.
// META.shield: [x0, z0, x1, z1, низ, верх] в координатах игры (z на север). Тот же расчёт — в Unity, Resources/ImagoShield.shader.
import * as THREE from 'three';

export const SHIELD_VERT = `
  varying vec3 vW;
  void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
export const SHIELD_FRAG = `
  uniform float uTime; varying vec3 vW;
  void main(){
    float d = distance(vW, cameraPosition), a = 1.0 - smoothstep(2.0, 16.0, d);
    if (a <= 0.002) discard;
    vec2 p = vec2(vW.x + vW.z, vW.y) / 1.25, r = vec2(1.0, 1.7320508), h = r * 0.5;       // соты: одна из координат x, z вдоль стены постоянна
    vec2 q1 = mod(p, r) - h, q2 = mod(p - h, r) - h, g = abs(dot(q1, q1) < dot(q2, q2) ? q1 : q2);
    float e = max(dot(g, vec2(0.5, 0.8660254)), g.x);                                    // 0 в середине соты, 0.5 на ребре
    float line = smoothstep(0.42, 0.49, e), wave = 0.5 + 0.5 * sin(vW.y * 1.7 - uTime * 3.0 + d * 0.9);
    vec3 c = vec3(0.30, 0.90, 1.0) * (line * (0.55 + 0.45 * wave) + 0.07 + 0.10 * wave);
    gl_FragColor = vec4(c * a, 1.0);
  }`;

export function makeShield(list){
  if (!list.length) return null;
  const pos = new Float32Array(list.length * 18);
  list.forEach(([x0, z0, x1, z1, y0, y1], i) => {
    const a = [x0, y0, -z0], b = [x0, y1, -z0], c = [x1, y1, -z1], d = [x1, y0, -z1];
    pos.set([...a, ...b, ...c, ...a, ...c, ...d], i * 18);
  });
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.ShaderMaterial({uniforms: {uTime: {value: 0}}, vertexShader: SHIELD_VERT, fragmentShader: SHIELD_FRAG,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false});
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = 4; m.visible = false; return m;
}
