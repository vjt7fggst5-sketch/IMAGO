// Стекло шлема: кровь на стекле, вспышки урона, лечения и крика, тёмные края при малом здоровье. Один прозрачный прямоугольник поверх кадра.
import * as THREE from 'three';
import {BLOOD_GLSL} from './blood.js';
export function makeVisor(scene, uBl){
  const N = 8, S = Array.from({length: N}, () => new THREE.Vector4(0, 0, 0, -1)); let k = 0;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({uniforms: {uBl, uS: {value: S}, uT: {value: 0}, uA: {value: new THREE.Vector4()}, uB: {value: new THREE.Vector4()}, uAsp: {value: 1}}, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    // uA: урон, лечение, крик, мало здоровья · uB: замедление, смерть, тепло оружия, —
    fragmentShader: `uniform vec4 uS[${N}]; uniform float uT; uniform vec4 uA; uniform vec4 uB; uniform float uAsp; varying vec2 vP;
      ${BLOOD_GLSL} uniform sampler2D uBl;
      void main(){
        vec2 p = vec2(vP.x * uAsp, vP.y); float e = length(vP * vec2(0.82, 0.92)), v = smoothstep(0.62, 1.35, e), a = 0.0; vec3 c = vec3(0.0);
        for (int i = 0; i < ${N}; i++){                            // кровь на стекле: тот же рисунок, что на стенах, только на просвет и чуть не в фокусе; из больших клякс медленно ползут потёки
          vec4 s = uS[i]; float t = uT - s.w; if (s.w < 0.0 || t > 9.0) continue; float sd = fract(float(i) * 0.377 + s.x * 5.31), f = 1.0 - smoothstep(4.0, 9.0, t), R = s.z * 1.25 * (0.6 + 0.4 * smoothstep(0.0, 0.08, t)); vec2 q = (p - vec2(s.x * uAsp, s.y)) / R, g = vec2(0.0); float e = 0.0, h = 0.0; q.y += 0.01 * t / R;
          if (max(abs(q.x), abs(q.y)) < 1.25){ float an = sd * 6.283, cs = cos(an), sn = sin(an); vec2 k = vec2(cs * q.x + sn * q.y, cs * q.y - sn * q.x); if (max(abs(k.x), abs(k.y)) < 1.27){ float id = floor(sd * 15.99); vec4 B = textureLod(uBl, (vec2(mod(id, 8.0), 4.0 + floor(id / 8.0)) + 0.5 + k / 1.30 * 0.49219) * 0.125, 0.8); e = B.r; h = B.g * B.g; g = B.ba * 2.0 - 1.00392; g = vec2(cs * g.x - sn * g.y, sn * g.x + cs * g.y); } }
          for (int j = 0; j < 2; j++){ float z = fract(sd * 7.7 + float(j) * 0.43), W = 0.16 + 0.10 * z, L = (0.5 + 1.9 * z) * (1.0 - exp(-t * (0.25 + 0.4 * z))), x = (q.x - (z - 0.5) * 0.7) / W, y = -q.y - 0.12, H = W * 2.46; if (abs(x) > 1.0 || y < 0.0 || y > L) continue; float d = L - y; vec4 B = textureLod(uBl, vec2(1536.0 + (floor(z * 3.99) + 0.5 + x * 0.484) * 128.0, 514.0 + 508.0 * (d < H ? 1.0 - d / (W * 8.19) : 0.70 * y / max(L - H, 0.001))) / 2048.0, 1.0); float b = mix(0.3, B.r, smoothstep(0.0, 0.10, y)); if (b > e){ e = b; h = max(h, B.g * B.g); g = vec2(B.b, 1.0 - B.a) * 2.0 - 1.0; } }
          float m = smoothstep(0.44, 0.57, e - (1.0 - f) * 0.45 * (1.0 - h)) * f; if (m < 0.004) continue; vec3 n = normalize(vec3(g * 1.2, 1.0)); float k = m * (0.42 + 0.46 * (1.0 - exp(-h * 2.4))); vec3 b = bloodTone(h * 0.75, 0.0) * 0.92 + vec3(1.0, 0.85, 0.75) * (pow(max(dot(n, normalize(vec3(-0.35, 0.62, 0.70))), 0.0), 48.0) * 0.42 * smoothstep(0.05, 0.3, h)); c = c * (1.0 - k) + b * k; a = a * (1.0 - k) + k; }
        float lo = uA.w * (0.55 + 0.25 * sin(uT * 5.0)); vec4 o = vec4(c, a);
        o = o * (1.0 - v * 0.30) + vec4(0.0, 0.0, 0.0, v * 0.30); float d = clamp(v * (uA.x * 0.70 + lo * 0.65) + uA.x * 0.035, 0.0, 0.85); o = o * (1.0 - d) + vec4(0.62, 0.02, 0.015, 1.0) * d;
        float g = clamp(v * uA.y * 0.55, 0.0, 1.0); o = o * (1.0 - g * 0.5) + vec4(0.08, 0.42, 0.95, 0.5) * g; float s = clamp(uA.z * (0.09 + 0.42 * v), 0.0, 0.8); o = o * (1.0 - s) + vec4(0.55, 0.06, 0.42, 1.0) * s;
        float w = uB.x * (0.10 + 0.32 * v); o = o * (1.0 - w) + vec4(0.22, 0.10, 0.02, 1.0) * w; float x = uB.y; o = o * (1.0 - x) + vec4(0.10 * (1.0 - x * 0.6), 0.004, 0.004, 1.0) * x; gl_FragColor = o;
      }`})); m.frustumCulled = false; m.renderOrder = 50; m.visible = false; scene.add(m); const U = m.material.uniforms;
  return {mesh: m, splat(x, y, r){ S[k].set(x, y, r, U.uT.value); k = (k + 1) % N; }, clear(){ for (const s of S) s.w = -1; },
    update(G, dt, aspect){ const h = G.hero; U.uT.value += dt; U.uAsp.value = aspect; U.uA.value.set(h.flash, h.healFlash, h.psyFlash, h.alive ? Math.max(0, 1 - h.hp / 35) : 0); const q = U.uB.value; q.x += ((G.guns.slow || G.wheel ? 1 : 0) - q.x) * Math.min(1, dt * 10); q.y = h.dead ? Math.min(0.72, h.deadT * 0.5) : 0; }};
}
