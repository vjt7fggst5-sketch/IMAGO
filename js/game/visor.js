// Стекло шлема: кровь на стекле, вспышки урона, лечения и крика, тёмные края при малом здоровье. Один прозрачный прямоугольник поверх кадра.
import * as THREE from 'three';
export function makeVisor(scene){
  const N = 8, S = Array.from({length: N}, () => new THREE.Vector4(0, 0, 0, -1)); let k = 0;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({uniforms: {uS: {value: S}, uT: {value: 0}, uA: {value: new THREE.Vector4()}, uB: {value: new THREE.Vector4()}, uAsp: {value: 1}}, transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    // uA: урон, лечение, крик, мало здоровья · uB: замедление, смерть, тепло оружия, —
    fragmentShader: `uniform vec4 uS[${N}]; uniform float uT; uniform vec4 uA; uniform vec4 uB; uniform float uAsp; varying vec2 vP;
      float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }
      void main(){
        vec2 p = vec2(vP.x * uAsp, vP.y); float e = length(vP * vec2(0.82, 0.92)), v = smoothstep(0.62, 1.35, e), a = 0.0; vec3 c = vec3(0.0); float bl = 0.0, sh = 0.0;
        for (int i = 0; i < ${N}; i++){ vec4 s = uS[i]; float t = uT - s.w; if (s.w < 0.0 || t > 9.0) continue; float an, sd = float(i) * 7.3 + s.x * 13.0, f = 1.0 - smoothstep(4.0, 9.0, t); vec2 q = p - vec2(s.x * uAsp, s.y); q.y += 0.02 * t * 0.5; an = atan(q.y, q.x); float R = s.z * (0.6 + 0.4 * smoothstep(0.0, 0.08, t)), r = length(q) / R;
          float ed = 0.58 + 0.30 * (gn(vec2(cos(an) * 1.7 + sd, sin(an) * 1.7 + sd)) - 0.4) + 0.22 * pow(gn(vec2(cos(an) * 5.0 + sd, sin(an) * 5.0)), 3.0) + 0.2 * (gn(q / R * 4.0 + sd) - 0.5), b = smoothstep(ed, ed - 0.16, r); vec2 g = q / R * 4.0 + sd, gi = floor(g), gf = fract(g) - 0.5; float h = gh(gi); b = max(b, smoothstep(0.32 * h, 0.32 * h - 0.1, length(gf)) * step(0.70, h) * smoothstep(1.9, 0.7, r));
          float x = q.x / R * 5.0, kx = gh(vec2(floor(x), sd)), L = (0.4 + 2.4 * kx) * (1.0 - exp(-t * 0.35)); b = max(b, smoothstep(0.30, 0.14, abs(fract(x) - 0.5)) * step(0.55, kx) * step(abs(x), 2.4) * step(q.y, 0.0) * smoothstep(L + 0.1, L, -q.y / R)); bl = max(bl, b * f); sh = max(sh, b * f * smoothstep(ed, ed - 0.5, r) * gn(q / R * 3.0 + sd)); }
        c = mix(vec3(0.17, 0.002, 0.003), vec3(0.36, 0.010, 0.010), sh); a = bl * (0.50 + 0.28 * sh); c *= a;
        float lo = uA.w * (0.55 + 0.25 * sin(uT * 5.0)); vec4 o = vec4(c, a);
        o = o * (1.0 - v * 0.30) + vec4(0.0, 0.0, 0.0, v * 0.30); float d = clamp(v * (uA.x * 0.70 + lo * 0.65) + uA.x * 0.035, 0.0, 0.85); o = o * (1.0 - d) + vec4(0.62, 0.02, 0.015, 1.0) * d;
        float g = clamp(v * uA.y * 0.55, 0.0, 1.0); o = o * (1.0 - g * 0.5) + vec4(0.08, 0.42, 0.95, 0.5) * g; float s = clamp(uA.z * (0.09 + 0.42 * v), 0.0, 0.8); o = o * (1.0 - s) + vec4(0.55, 0.06, 0.42, 1.0) * s;
        float w = uB.x * (0.10 + 0.32 * v); o = o * (1.0 - w) + vec4(0.22, 0.10, 0.02, 1.0) * w; float x = uB.y; o = o * (1.0 - x) + vec4(0.10 * (1.0 - x * 0.6), 0.004, 0.004, 1.0) * x; gl_FragColor = o;
      }`})); m.frustumCulled = false; m.renderOrder = 50; m.visible = false; scene.add(m); const U = m.material.uniforms;
  return {mesh: m, splat(x, y, r){ S[k].set(x, y, r, U.uT.value); k = (k + 1) % N; }, clear(){ for (const s of S) s.w = -1; },
    update(G, dt, aspect){ const h = G.hero; U.uT.value += dt; U.uAsp.value = aspect; U.uA.value.set(h.flash, h.healFlash, h.psyFlash, h.alive ? Math.max(0, 1 - h.hp / 35) : 0); const q = U.uB.value; q.x += ((G.guns.slow || G.wheel ? 1 : 0) - q.x) * Math.min(1, dt * 10); q.y = h.dead ? Math.min(0.72, h.deadT * 0.5) : 0; }};
}
