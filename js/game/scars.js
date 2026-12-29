// Следы оружия: сколы, прожоги, подрывы, резы дисков. Рисунок — models/scars.webp (собирает /home/claude/gore/scars.py): в каждом следе настоящая ямка, у неё есть глубина и наклон стенок.
// След не красит стену, а умножает её цвет: свет, тень и рисунок самой стены остаются, поэтому скол виден и на бетоне, и на асфальте, и на металле. Тот же расчёт — в Unity (Resources/ImagoScars.shader).
import * as THREE from 'three';

/** Лист следов: копоть, скол, высота, тон. На телефоне — вдвое мельче. */
export async function scarTex(small){
  const img = await new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('не открылась картинка следов')); i.src = 'models/scars.webp'; }), S = small ? 1024 : 2048, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d', {willReadFrequently: true}), D = new Uint8Array(S * S * 4); for (let k = 0; k < 4; k++){ g.drawImage(img, k * img.height, 0, img.height, img.height, 0, 0, S, S); const q = g.getImageData(0, 0, S, S).data; for (let i = k, j = 0; i < D.length; i += 4, j += 4) D[i] = q[j]; } c.width = c.height = 1;
  const t = new THREE.DataTexture(D, S, S, THREE.RGBAFormat); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
/* a: место, когда · b: куда смотрит поверхность, размер · c: зерно, вытянутость, угол, вид: 1 — от выстрела (мелкий — пуля, средний — прожог, большой — подрыв), 2 — рез (размер — полдлины, диск шёл вдоль X).
   vR: клетка на листе (середина, полразмера); vD: глубина ямки в долях полуширины. */
export const scarVert = (SHADOW, HOT) => `attribute vec4 a, b, c; uniform float uT; uniform float uKeep; uniform vec3 uSun; uniform vec3 uSunC; varying vec2 vP; varying vec3 vW; varying vec3 vV; varying vec3 vLm; flat varying vec4 vR; flat varying vec4 vD; flat varying vec3 vN; flat varying vec3 vX; flat varying vec3 vY; flat varying float vSun; ${HOT ? '' : SHADOW}
  vec3 amb(vec3 n){ return mix(vec3(0.34, 0.27, 0.24), vec3(0.74, 0.77, 0.88), n.y * 0.5 + 0.5); }
  void main(){
    float t = uT - a.w, life = uKeep * (0.92 + 0.16 * fract(c.x * 7.31)), size = b.w, kind = floor(c.w); if (t < 0.0 || size <= 0.0 || t > ${HOT ? 'min(life, 2.6)' : 'life'}){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec3 n = b.xyz, u = abs(n.y) > 0.7 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), x = normalize(cross(u, n)), y = cross(n, x); float k = fract(c.x * 0.7313), cs = cos(c.z), sn = sin(c.z), h; vec3 X = x * cs + y * sn, Y = y * cs - x * sn; vec2 q = position.xy;
    if (kind > 1.5){ float id = floor(k * 8.0); if (fract(c.x * 3.17) > 0.5) Y = -Y; vR = vec4((mod(id, 4.0) + 0.5) * 0.25, 0.8125 + 0.125 * floor(id / 4.0), 0.125, 0.0625); q.y *= 0.5; h = size; vD = vec4(0.17, t, 1.9, 512.0); }
    else { h = size * (size < 0.22 ? 2.1 : 1.45); if (fract(c.x * 3.17) > 0.5) X = -X;
      if (size < 0.22){ float id = floor(k * 16.0); vR = vec4((mod(id, 8.0) + 0.5) * 0.125, 0.5625 + 0.125 * floor(id / 8.0), 0.0625, 0.0625); vD = vec4(0.26, t, 3.4, 256.0); }
      else if (size < 0.70){ vR = vec4((floor(k * 4.0) + 0.5) * 0.25, 0.375, 0.125, 0.125); vD = vec4(0.20, t, 1.10, 512.0); }
      else { vR = vec4((floor(k * 4.0) + 0.5) * 0.25, 0.125, 0.125, 0.125); vD = vec4(0.13, t, 1.35, 512.0); } }
    vP = q; vec3 p = a.xyz + (X * q.x + Y * q.y) * h; p.z = -p.z; n.z = -n.z; X.z = -X.z; Y.z = -Y.z; vN = n; vX = X; vY = Y; vW = p - cameraPosition; vV = vec3(dot(-vW, X), dot(-vW, Y), dot(-vW, n));
    vSun = ${HOT ? '0.0' : 'shCity(vW + n * 0.14)'}; vLm = 1.0 / (amb(n) + uSunC * (1.25 * max(dot(n, uSun), 0.0) * vSun)); vD.z *= ${HOT ? '1.0' : '0.0'}; if (${HOT ? 'false' : 'true'}) vD.z = 1.0 - smoothstep(life - 4.0, life, t);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); gl_Position.z -= 0.00030 * gl_Position.w; }`;
export const scarFrag = (FOG, HOT) => `uniform sampler2D uSc; uniform vec3 uSun; uniform vec3 uSunC; varying vec2 vP; varying vec3 vW; varying vec3 vV; varying vec3 vLm; flat varying vec4 vR; flat varying vec4 vD; flat varying vec3 vN; flat varying vec3 vX; flat varying vec3 vY; flat varying float vSun; ${FOG}
  vec3 amb(vec3 n){ return mix(vec3(0.34, 0.27, 0.24), vec3(0.74, 0.77, 0.88), n.y * 0.5 + 0.5); }
  void main(){
    float far = length(vW); vec2 s = vec2(vR.z, vR.z), lo = vR.xy - vR.zw + 0.0012, hi = vR.xy + vR.zw - 0.0012, uv = vR.xy + vP * s, dx = dFdx(uv), dy = dFdy(uv), sh = -vV.xy / max(vV.z, 0.28 * length(vV)) * vD.x * vR.z; vec2 q = uv;      // взгляд сбоку: дно ямки уходит за край
    if (far < 14.0) for (int i = 0; i < 4; i++) q = mix(q, uv + sh * (1.0 - textureGrad(uSc, clamp(q, lo, hi), dx, dy).b), 0.7);
    q = clamp(q, lo, hi); vec4 T = textureGrad(uSc, q, dx, dy); float D = 1.0 - T.b;
${HOT ? `    float H = smoothstep(0.26, 0.96, D) * (0.74 + 0.9 * T.a + 0.45 * T.r) - vD.y * vD.z * 0.62; if (H <= 0.01) discard; H = min(H, 1.0); float H2 = H * H; vec3 c = vec3(1.0, 0.15, 0.020) * H * 0.75 + vec3(1.0, 0.42, 0.09) * H2 * 1.15 + vec3(1.0, 0.84, 0.55) * H2 * H2 * 0.9; float e = far * uDens; gl_FragColor = vec4(c * exp(-e * e), 0.0); }      // раскалённое дно: остывает от краёв ко дну, белое — жёлтое — красное — темно` :
`    float e = 1.5 / 2048.0; vec2 g = vec2(textureGrad(uSc, clamp(q + vec2(e, 0.0), lo, hi), dx, dy).b - textureGrad(uSc, clamp(q - vec2(e, 0.0), lo, hi), dx, dy).b, textureGrad(uSc, clamp(q + vec2(0.0, e), lo, hi), dx, dy).b - textureGrad(uSc, clamp(q - vec2(0.0, e), lo, hi), dx, dy).b) * (vD.x * vD.w / 6.0);
    vec3 n = normalize(vN - vX * g.x - vY * g.y), L = amb(n) + uSunC * (1.25 * max(dot(n, uSun), 0.0) * vSun), f = mix(vec3(1.0), L * vLm * (T.a * 2.55), T.g) * (1.0 - T.r * 0.92); float k = far * uDens; f = mix(vec3(1.0), f, exp(-k * k) * vD.z);
    float m = min(1.0, min(f.r, min(f.g, f.b))); gl_FragColor = vec4(f - m, m); }`}`;
