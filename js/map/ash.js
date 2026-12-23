// То, что летает в воздухе вокруг игрока: хлопья пепла кувыркаются и падают, искры тянет вверх, пыль видна только против солнца.
// Места считает видеокарта: коробка 44×24×44 м ездит за камерой, частицы в ней стоят в мире. Тот же расчёт — в Unity, Resources/ImagoAsh.shader.
import {fxMesh} from './beam.js';

export const ASH_VERT = `
  attribute vec2 aCorner; attribute vec4 aSeed;                  // aSeed: место в коробке 0…1, вид (0…1 пепел, 1…2 искра, 2…3 пыль; дробь — зерно)
  uniform float uTime; uniform vec3 uSun; varying vec2 vC; varying vec4 vI; varying float vA;
  void main(){
    float t = uTime, kind = floor(aSeed.w), z = fract(aSeed.w); vec3 B = vec3(44.0, 24.0, 44.0), w = vec3(0.9, 0.0, 0.35), vel, sw;
    if (kind < 0.5) { vel = w * (0.7 + 0.6 * z) + vec3(0.0, -0.35 - 0.45 * z, 0.0); sw = vec3(sin(t * (0.9 + z) + z * 40.0), 0.35 * sin(t * 1.7 + z * 17.0), cos(t * (0.7 + z) + z * 23.0)) * 0.32; }
    else if (kind < 1.5) { vel = w * 1.5 + vec3(0.0, 0.45 + 0.7 * z, 0.0); sw = vec3(sin(t * 2.3 + z * 40.0), 0.5 * sin(t * 3.1 + z * 11.0), cos(t * 1.9 + z * 31.0)) * 0.22; }
    else { vel = w * 0.25 + vec3(0.0, -0.03, 0.0); sw = vec3(sin(t * 0.5 + z * 40.0), sin(t * 0.4 + z * 9.0), cos(t * 0.45 + z * 21.0)) * 0.25; }
    vec3 o = cameraPosition - B * 0.5, p = o + mod(aSeed.xyz * B + vel * t - o, B) + sw, to = p - cameraPosition; float d = length(to); vec3 v = to / max(d, 1e-3);
    vec3 ax = kind > 0.5 && kind < 1.5 ? normalize(vel + vec3(2.3 * cos(t * 2.3 + z * 40.0), 1.55 * cos(t * 3.1 + z * 11.0), -1.9 * sin(t * 1.9 + z * 31.0)) * 0.22) : vec3(0.0, 1.0, 0.0);      // искра вытянута по полёту
    vec3 r = normalize(cross(v, ax)), u = cross(r, v); float s = kind < 0.5 ? 0.030 + 0.055 * z * z : kind < 1.5 ? 0.030 + 0.018 * z : 0.016;
    float a = kind < 0.5 ? t * (0.6 + 1.6 * z) + z * 60.0 : 0.0, fl = kind < 0.5 ? cos(t * (1.3 + 2.1 * z) + z * 90.0) : 1.0; vec2 c = aCorner; if (kind > 0.5 && kind < 1.5) c.y *= 4.0; c.x *= max(abs(fl), 0.16); c = vec2(c.x * cos(a) - c.y * sin(a), c.x * sin(a) + c.y * cos(a));
    s *= 1.0 + d * 0.035; p += (r * c.x + u * c.y) * s;                                                                       // вдали чуть крупнее, чтобы не рябили
    vC = aCorner * 0.5 + 0.5; vI = vec4(kind, z, fl, pow(max(dot(v, uSun), 0.0), 5.0)); vA = smoothstep(0.55, 1.9, d) * (1.0 - smoothstep(13.0, 21.0, d));
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
export const ASH_FRAG = `
  uniform float uTime; varying vec2 vC; varying vec4 vI; varying float vA;
  float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  void main(){
    if (vA < 0.01) discard;
    if (vI.x < 0.5) {                                            // хлопок пепла: рваный кусочек 8×8 пикселей, у каждого свой
      vec2 c = floor(vC * 8.0); float r = length(c - 3.5) / 3.9, n = h2(c + floor(vI.y * 997.0)), e = r + (n - 0.5) * 0.62; if (e > 0.80) discard;
      float side = vI.z > 0.0 ? 1.0 : 0.62, l = (0.34 + 0.26 * h2(c * 3.1 + vI.y * 71.0)) * side; vec3 k = mix(vec3(0.95, 0.90, 0.88), vec3(1.25, 0.92, 0.68), vI.w) * l * (1.0 + 1.3 * vI.w);
      if (vI.y > 0.80 && e > 0.52) k = mix(vec3(0.75, 0.13, 0.03), vec3(1.0, 0.55, 0.14), 0.5 + 0.5 * sin(uTime * 6.0 + vI.y * 300.0 + n * 3.0));      // у каждого пятого ещё тлеет край
      gl_FragColor = vec4(k * vA, vA); return;
    }
    if (vI.x < 1.5) {                                            // искра: белая головка и рыжий хвост, 5×20 пикселей, мерцает
      vec2 c = floor(vC * vec2(5.0, 20.0)); float x = abs(c.x - 2.0), y = max(c.y, 0.0) / 19.0, f = 0.65 + 0.35 * sin(uTime * (9.0 + 9.0 * vI.y) + vI.y * 90.0);
      float tail = pow(y, 1.6) * step(x, y * 1.3) * (y < 0.96 || x < 0.5 ? 1.0 : 0.0), head = smoothstep(0.78, 0.90, y) * step(x, 1.0);
      vec3 k = mix(vec3(0.80, 0.14, 0.02), vec3(1.0, 0.56, 0.14), y * y) * tail * (x < 0.5 ? 1.0 : 0.55) + vec3(0.55, 0.50, 0.38) * head * (x < 0.5 ? 1.0 : 0.3); gl_FragColor = vec4(k * f * vA, 0.0); return;
    }
    float g = max(0.0, 1.0 - length(vC - 0.5) * 2.0); gl_FragColor = vec4(vec3(1.0, 0.74, 0.50) * g * g * (0.05 + 0.85 * vI.w) * vA, 0.0);      // пылинка в луче
  }`;

// виды перемешаны: рисуем первые столько-то — и доля пепла, искр и пыли не меняется
export function ashArrays(ash = 1120, sparks = 260, dust = 840){
  const n = ash + sparks + dust, seed = new Float32Array(n * 16), cor = new Float32Array(n * 8), idx = new Uint16Array(n * 6); let a = 20261222;
  const r = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  for (let i = 0; i < n; i++){
    const u = (i * 0.61803399) % 1 * n, s = [r(), r(), r(), (u < ash ? 0 : u < ash + sparks ? 1 : 2) + r() * 0.999];
    for (let v = 0; v < 4; v++){ seed.set(s, i * 16 + v * 4); cor.set([v === 0 || v === 3 ? -1 : 1, v < 2 ? -1 : 1], i * 8 + v * 2); }
    idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
  }
  return {position: [new Float32Array(n * 12), 3], aCorner: [cor, 2], aSeed: [seed, 4], index: idx};
}
export const makeAsh = uniforms => fxMesh(ashArrays(), ASH_VERT, ASH_FRAG, uniforms, 5);
