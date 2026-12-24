// Отражения города. 128 мест сняты заранее настоящей картинкой игры (стенд /home/claude/probes): вывески, небо, фасады. Каждое — восьмигранная развёртка всего, что вокруг, и её размытые копии:
// зеркало 128, блеск 64, полуматт 32, матт 16 и рассеянный свет 8. Металл оружия и стёкла домов берут место, ближайшее к герою, и плавно переходят к следующему.
import * as THREE from 'three';
export const PROBE_GLSL = `
  uniform sampler2D uPr; uniform vec3 uPm3;      // клетка А, клетка Б, доля Б
  vec2 octa(vec3 r){ r /= abs(r.x) + abs(r.y) + abs(r.z); vec2 p = r.xz; if (r.y < 0.0) p = (1.0 - abs(r.zx)) * vec2(r.x >= 0.0 ? 1.0 : -1.0, r.z >= 0.0 ? 1.0 : -1.0); return p * 0.5 + 0.5; }
  vec3 prOne(float cell, vec2 o, float l){ float n = l < 0.5 ? 128.0 : l < 1.5 ? 64.0 : l < 2.5 ? 32.0 : l < 3.5 ? 16.0 : 8.0; vec2 a = l < 0.5 ? vec2(0.0) : vec2(128.0, l < 1.5 ? 0.0 : l < 2.5 ? 64.0 : l < 3.5 ? 96.0 : 112.0), c = vec2(mod(cell, 16.0), floor(cell / 16.0)) * vec2(192.0, 128.0); vec3 v = textureLod(uPr, (c + a + clamp(o * n, 0.5, n - 0.5)) / vec2(3072.0, 1024.0), 0.0).rgb; return v * v * 4.0; }
  vec3 prTwo(vec2 o, float l){ vec3 a = prOne(uPm3.x, o, l); return uPm3.z > 0.004 ? mix(a, prOne(uPm3.y, o, l), uPm3.z) : a; }
  // что видно в сторону r (оси рисунка) при шероховатости k 0…1; цвет «как на экране»
  vec3 city(vec3 r, float k){ vec2 o = octa(r); float l = clamp(k * 4.6 - 0.35, 0.0, 3.0), f = floor(l); vec3 a = prTwo(o, f); return l - f > 0.01 ? mix(a, prTwo(o, f + 1.0), l - f) : a; }
  vec3 cityDif(vec3 n){ return prTwo(octa(n), 4.0); }`;
export const probeU = {uPr: {value: null}, uPm3: {value: new THREE.Vector3(0, 0, 0)}};
let P = null, loading = null, cur = -1, next = -1, mix = 0, wait = 0;
export function loadProbes(renderer){
  return loading = loading || Promise.all([fetch('models/probes.json').then(r => r.json()), new Promise((ok, bad) => { const im = new Image(); im.onload = () => { const t = new THREE.Texture(im); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; if (renderer) renderer.initTexture(t); ok(t); }; im.onerror = () => bad(new Error('нет отражений города')); im.src = 'models/probes.webp'; })]).then(([p, t]) => { P = p; probeU.uPr.value = t; });
}
/** Каждый кадр: eye — глаза героя (игровые координаты), clear(a, b) — видно ли место. */
export function probeTick(eye, dt, clear){
  if (!P) return; wait -= dt; const u = probeU.uPm3.value;
  if (next >= 0){ mix += dt / 0.45; if (mix >= 1){ cur = next; next = -1; mix = 0; } } else if (wait <= 0){
    wait = 0.2; const L = P.map((q, i) => [Math.hypot(q[0] - eye[0], (q[1] - eye[1]) * 2.2, q[2] - eye[2]), i]).sort((a, b) => a[0] - b[0]).slice(0, 4), best = (clear && L.find(q => clear(eye, P[q[1]]))) || L[0], now = cur >= 0 ? Math.hypot(P[cur][0] - eye[0], (P[cur][1] - eye[1]) * 2.2, P[cur][2] - eye[2]) : 1e9;
    if (cur < 0 || now > 60) { cur = best[1]; } else if (best[1] !== cur && best[0] < now * 0.85){ next = best[1]; mix = 0; } }
  u.set(Math.max(0, cur), next >= 0 ? next : Math.max(0, cur), next >= 0 ? mix * mix * (3 - 2 * mix) : 0);
}
