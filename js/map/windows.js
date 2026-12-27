// Окна города: за каждым стеклом — комната с глубиной (стены, мебель, лампа, шторы), в стекле — отражение улицы и закат, стекло бьётся.
// Комнаты сняты заранее настоящим расчётом света (/home/claude/windows/rooms.py): лист 4×2, слева направо; img — горит лампа, img — свет из окна. Луч взгляда пересекает стены комнаты прямо в шейдере, поэтому мебели в сцене нет.
// Где какое окно — arena/windows.bin (arena/windows.py). Створки ложатся поверх старых граней карты.
import * as THREE from 'three';
import {inflate} from './arena-load.js';
import {parseWindows, listPanes} from './panes.js';
import {PROBE_GLSL, probeU} from './probes.js';
export const WIN = {OK: 0, LIT: 1, COLD: 2, DARK: 3, BLIND: 4, BROKEN: 5, RAW: 6};
const VERT = `
  attribute float iN; uniform highp sampler2D uWD; uniform sampler2D uWB; uniform vec2 uSnap;      // iN — номер створки; всё о ней лежит в картинках uWD (шесть точек на створку) и uWB (цела ли, горит ли)
  varying vec3 vW; varying float vD; varying vec2 vQ; varying vec2 vP; varying vec3 vLt; flat varying vec3 fX; flat varying vec3 fN; flat varying vec4 fR; flat varying vec4 fC; flat varying vec4 fB; flat varying vec2 fS; flat varying float fT; flat varying float fP;
  void main(){
    int wi = int(iN + 0.5), wy = wi / 256, wx = wi % 256; vec4 d0 = texelFetch(uWD, ivec2(wx * 6, wy), 0), d1 = texelFetch(uWD, ivec2(wx * 6 + 1, wy), 0), d2 = texelFetch(uWD, ivec2(wx * 6 + 2, wy), 0), iR = texelFetch(uWD, ivec2(wx * 6 + 3, wy), 0), iL = texelFetch(uWD, ivec2(wx * 6 + 4, wy), 0), iH = texelFetch(uWD, ivec2(wx * 6 + 5, wy), 0), iB = texelFetch(uWB, ivec2(wx, wy), 0); vec3 iO = d0.xyz, iU = d1.xyz, iV = d2.xyz; vec4 iC = vec4(d0.w, d1.w, d2.w, iH.w);
    fP = iC.w;
    vec2 q = position.xy; vec3 n = normalize(cross(iU, iV)); float st = floor(iL.a * 255.0 + 0.5); fT = floor(st / 16.0); fB = iB;
    vec3 p = iO + iU * q.x + iV * q.y; vec4 mv = viewMatrix * vec4(p, 1.0); vD = length(mv.xyz); p += n * (0.008 + min(vD * 0.0012, 0.05)); mv = viewMatrix * vec4(p, 1.0);
    vW = p - cameraPosition; vQ = q; fS = vec2(length(iU), length(iV)); fX = iU / fS.x; fN = n; fR = iR; fC = vec4(iC.xyz, st - fT * 16.0); vP = mix(iR.xy, iR.zw, q) * iC.xy; vLt = mix(iL.rgb, iH.rgb, q.y) * 2.0;
    gl_Position = projectionMatrix * mv; if (uSnap.x > 0.0 && gl_Position.w > 0.0) gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;
  }`;
const FRAG = (FOG, LIVE) => `
  uniform sampler2D uRmL, uRmS, uGrain, uSmog; uniform vec3 uFogC, uSun, uSunC; uniform float uDens, uTime, uPx, uRes, uLamp;
  varying vec3 vW; varying float vD; varying vec2 vQ; varying vec2 vP; varying vec3 vLt; flat varying vec3 fX; flat varying vec3 fN; flat varying vec4 fR; flat varying vec4 fC; flat varying vec4 fB; flat varying vec2 fS; flat varying float fT; flat varying float fP; uniform sampler2D uPan;
  ${FOG} ${LIVE} ${PROBE_GLSL}
  // чёткий вид улицы: 12 мест, лист 4 × 3 по 512 (стенд /home/claude/probes/panos.py)
  vec3 pano(vec3 r){ vec2 o = clamp(octa(r) * 512.0, 1.0, 511.0) + vec2(mod(fP, 4.0), floor(fP / 4.0)) * 512.0; vec3 v = textureLod(uPan, o / vec2(2048.0, 1536.0), 0.0).rgb; return v * v * 4.0; }
  float h1(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
  void main(){
    float sd = fC.z, st = fC.w; vec3 e = -vW / vD, Y = cross(fN, fX); vec3 d = vec3(dot(-e, fX), dot(-e, Y), dot(-e, -fN)); d.z = max(d.z, 0.02); vec2 S = fC.xy; float W = S.x, H = S.y, D = W * (1.05 + 0.5 * h1(sd + 3.0));
    float fp = vD * uPx / max(0.25, dot(e, fN)), broke = fB.x,      // fp — сколько метров в одной точке экрана
      pre = st > 4.5 ? 1.0 : 0.0, seed2 = sd * 7.0 + fR.x * 31.0;
    // ---- разбито: стекла нет, видна комната; куски и острые края рисует frac.js. Издали остатки в раме ещё отражают улицу
    float hole = max(step(0.001, broke), pre) * (st > 5.5 ? 1.0 : mix(1.0, 0.66, smoothstep(26.0, 48.0, vD)));
    // ---- комната: куда упирается взгляд
    vec3 p = vec3(vP, 0.0); if (p.x < 0.0 || p.x > W) p.x = clamp(p.x, 0.0, W); vec3 inv = 1.0 / vec3(abs(d.x) < 1e-4 ? 1e-4 : d.x, abs(d.y) < 1e-4 ? 1e-4 : d.y, d.z); float t = min(min(((d.x > 0.0 ? W : 0.0) - p.x) * inv.x, ((d.y > 0.0 ? H : 0.0) - p.y) * inv.y), D * inv.z); vec3 q = p + d * max(t, 0.0);
    float zn = clamp(q.z / D, 0.0, 1.0); vec2 xy = vec2(q.x / W, q.y / H) * 2.0 - 1.0; float mir = h1(sd + 11.0) < 0.5 ? -1.0 : 1.0; vec2 uv = 0.5 + 0.5 * vec2(xy.x * mir, xy.y) / (1.0 + zn);
    float id = fT > 0.5 && fT < 1.5 ? floor(h1(sd + 5.0) * 4.0) : floor(h1(sd + 5.0) * 5.0); id = fT > 0.5 && fT < 1.5 ? (id < 1.0 ? 3.0 : id < 2.0 ? 4.0 : id < 3.0 ? 7.0 : 5.0) : (id < 3.0 ? id : id < 4.0 ? 6.0 : 5.0); if (pre > 0.5 && h1(sd + 6.0) < 0.55) id = 6.0;
    float lod = max(0.0, log2((vD + t) * uPx * uRes * 0.62 / W)), pad = 0.5 / uRes * exp2(min(lod, 5.0)); vec2 cell = vec2(mod(id, 4.0), floor(id / 4.0)), tuv = (cell + clamp(vec2(uv.x, 1.0 - uv.y), pad, 1.0 - pad)) / vec2(4.0, 2.0); vec3 rs = textureLod(uRmS, tuv, lod).rgb, rl = textureLod(uRmL, tuv, lod).rgb; rs *= rs; rl *= rl;
    float lum = max(vLt.r, max(vLt.g, vLt.b)), face = dot(uSun, fN), sunny = smoothstep(0.02, 0.12, face) * smoothstep(0.62, 0.95, lum); vec3 sky = vLt * 0.62 + vec3(0.10, 0.10, 0.12);
    // пятно заката на стене: от точки в комнате назад к солнцу — попали ли в проём
    vec3 sl = vec3(dot(uSun, fX), dot(uSun, Y), face); float patch_ = 0.0; if (sunny > 0.01){ vec2 o = q.xy + sl.xy * (q.z / max(sl.z, 0.05)); float sf = 0.02 + q.z * 0.02; vec4 wr = fT < 0.5 ? vec4(0.15, 0.22, 0.85, 0.78) : fT < 1.5 ? vec4(0.03, 0.19, 0.97, 0.98) : vec4(0.12, 0.25, 0.84, 0.82); wr *= vec4(W, H, W, H); patch_ = smoothstep(wr.x - sf, wr.x + sf, o.x) * smoothstep(wr.z + sf, wr.z - sf, o.x) * smoothstep(wr.y - sf, wr.y + sf, o.y) * smoothstep(wr.w + sf, wr.w - sf, o.y) * smoothstep(0.03, 0.05, abs(o.x - W * 0.5)) * sunny; }
    vec3 sr = rs * (sky * 1.5 + vec3(1.45, 0.86, 0.47) * patch_);
    float on = st > 0.5 && st < 2.5 ? 1.0 : 0.0; if (st < 0.5 && h1(sd + 21.0) < 0.035 && uLamp > 0.5) on = 0.55; if (on > 0.0){ float w = fB.w; on *= w > 0.99 ? 0.94 + 0.06 * sin(uTime * 9.0 + sd) * step(0.8, h1(sd + 2.0)) : w < 0.01 ? 0.0 : step(0.45, fract(sin(floor(uTime * 22.0) + sd) * 43.7)); }
    vec3 tintL = st > 1.5 && st < 2.5 ? vec3(0.62, 0.92, 1.25) : id > 2.5 && id < 5.0 || id > 6.5 ? vec3(0.95, 1.0, 1.05) : vec3(1.22, 0.95, 0.62); vec3 room = sr + min(rl * 1.55, vec3(1.0)) * tintL * on * 1.15;
    // ---- шторы и жалюзи сразу за стеклом
    vec2 c = p.xy + d.xy / d.z * 0.10; float cx = c.x / W, cv = 0.0; vec3 cc = vec3(0.0); float glow = on * (0.55 + 0.45 * smoothstep(1.0, 0.0, abs(cx - 0.5) * 1.6));
    if (st > 2.5 && st < 3.5 || st < 1.5 && h1(sd + 31.0) < 0.45){
      float open_ = st > 2.5 ? 0.03 : 0.16 + 0.24 * h1(sd + 32.0), sag = 0.02 * sin(c.y * 3.0 + sd), x = abs(cx - 0.5) + sag; cv = smoothstep(open_, open_ + 0.012 + lod * 0.006, x); float fo = sin(c.x * 34.0 + 1.8 * sin(c.x * 9.0 + sd) + c.y * 1.2) , fq = 0.62 + 0.38 * fo * smoothstep(0.05, 0.012, fp); vec3 cl = h1(sd + 33.0) < 0.4 ? vec3(0.34, 0.30, 0.25) : h1(sd + 33.0) < 0.7 ? vec3(0.24, 0.10, 0.08) : vec3(0.13, 0.16, 0.18); cc = cl * (vLt * 0.75 + 0.05) * fq + cl * tintL * glow * (1.3 + 0.5 * fo) * 1.6;
    }
    if (st > 3.5 && st < 5.5 || on > 0.0 && h1(sd + 41.0) < 0.45 && cv < 0.5 || st < 0.5 && h1(sd + 41.0) < 0.16){
      float down = st > 3.5 ? (pre > 0.5 ? 0.35 + 0.5 * h1(seed2 + 9.0) : 1.0) : 0.18 + 0.4 * h1(sd + 42.0), top = H * (fT > 0.5 && fT < 1.5 ? 0.99 : 0.79), y = top - c.y + (pre > 0.5 ? (c.x / W - 0.5) * (h1(seed2 + 8.0) - 0.5) * 0.7 : 0.012 * sin(c.x * 5.0 + sd)), full = H * 0.62; float per = 0.055, k = y / per, f = fract(k), slat = 1.0 - (0.30 + 0.9 * clamp(d.y, -0.4, 0.4)), aa = smoothstep(0.12, 0.45, fp / per); float cov = mix(smoothstep(0.0, 0.08, f) * smoothstep(slat + 0.08, slat, f), slat, aa); if (y > 0.0 && y < down * full){ float s = mix(1.15 - 0.55 * f, 0.85, aa); vec3 bc = vec3(0.30, 0.295, 0.285) * (vLt * 0.85 + 0.04) * s * (0.85 + 0.3 * h1(floor(k) + sd)) + vec3(0.30, 0.28, 0.25) * tintL * glow * 0.9; cc = mix(cc, bc, cov); cv = max(cv, cov); }
    }
    room = mix(room, cc, cv);
    // ---- само стекло
    vec3 wob = vec3(h1(seed2 + 60.0) - 0.5, h1(seed2 + 61.0) - 0.5, h1(seed2 + 62.0) - 0.5) * 0.030; vec2 gq = vec2(dot(vW + cameraPosition, fX), vP.y); vec4 sm = texture2D(uSmog, gq * 0.21 + sd * 0.13), gr = texture2D(uGrain, gq * vec2(1.3, 0.35)); wob += (sm.rgb - 0.5) * 0.022;
    vec3 gn = normalize(fN + wob), r = reflect(-e, gn); float nv = clamp(dot(gn, e), 0.0, 1.0), F = 0.10 + 0.90 * pow(1.0 - nv, 5.0); vec3 rf = city(r, 0.05); rf = mix(pano(r), rf, 0.12 + 0.88 * smoothstep(0.02, 0.10, fp)); rf = rf * rf * 1.5 + rf * 0.12; float gs = max(dot(r, uSun), 0.0); vec3 glint = (vec3(3.4, 1.9, 0.85) * pow(gs, 900.0) + vec3(0.9, 0.42, 0.14) * pow(gs, 40.0) * 0.55) * smoothstep(0.42, 0.75, lum);
    float edge = min(min(vQ.x, 1.0 - vQ.x) * fS.x, min(vQ.y, 1.0 - vQ.y) * fS.y), dirt = clamp(smoothstep(0.30, 0.0, edge) * 0.35 + smoothstep(0.45, 0.85, sm.r) * 0.45 + smoothstep(0.55, 0.9, gr.r) * smoothstep(0.2, 0.9, vQ.y) * 0.22, 0.0, 0.75); vec3 dc = vec3(0.32, 0.29, 0.255) * vLt;
    vec3 gls = room * (1.0 - F) * vec3(0.80, 0.84, 0.82) + rf * F * 3.2 + glint * (0.3 + F); gls = mix(gls, dc, dirt * 0.42); 
    vec3 col = mix(gls, room * 1.05, hole); col *= 0.35 + 0.65 * smoothstep(0.0, 0.03, edge); vec3 lv = live(vW, fN); col += lv * (0.05 + dirt * 0.12) * (1.0 - hole);
    if (fT < 0.5 && vD > 24.0) col = mix(col, vec3(0.12, 0.125, 0.14) * vLt, smoothstep(0.035, 0.025, abs(vQ.y - 0.64) * fS.y)); else if (fT > 0.5 && fT < 1.5 && vD > 24.0) col = mix(col, vec3(0.12, 0.125, 0.14) * vLt, smoothstep(0.045, 0.035, abs(vQ.y - 0.42) * fS.y));      // переплёт: вблизи он настоящий
    col = throughAir(col, vW, vD); vec2 far_ = abs(vQ - 0.5); if (max(far_.x, far_.y) > 0.56) col = min(col, vec3(0.16)); gl_FragColor = vec4(col, 1.0);      // створка ребром к глазу: числа на её краю вылетают за пределы и дают белую точку
  }`;
const pic = url => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('не открылась картинка ' + url)); i.src = url; });
const roomTex = (im, half) => { const c = document.createElement('canvas'), k = half ? 2 : 1; c.width = im.width / k; c.height = im.height / k; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; return t; };

const panTex = im => { const t = new THREE.Texture(im); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
/** o: {FOG, LIVE, uniforms, cells (Map ключ → {near, far}), half}. Возвращает {data, group, mat, set(id, slot, b)}. */
export async function makeWindows(scene, o){
  const [buf, a, b, pan, spots] = await Promise.all([fetch('arena/windows.bin').then(r => { if (!r.ok) throw new Error('нет окон'); return r.arrayBuffer(); }).then(inflate), pic('arena/rooms-l.webp'), pic('arena/rooms-s.webp'), pic('arena/panos.webp'), fetch('arena/panos.json').then(r => r.json())]), w = parseWindows(buf), n = w.n, res = a.width / 4 / (o.half ? 2 : 1);
  const mat = new THREE.ShaderMaterial({vertexShader: VERT, fragmentShader: FRAG(o.FOG, o.LIVE), uniforms: {...o.uniforms, ...probeU, uRmL: {value: roomTex(a, o.half)}, uRmS: {value: roomTex(b, o.half)}, uPx: {value: 0.001}, uRes: {value: res}, uLamp: {value: 1}, uPan: {value: panTex(pan, o.half)}}, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2});
  const quad = new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]), 3), index = new THREE.BufferAttribute(new Uint16Array([0, 1, 2, 0, 2, 3]), 1), group = new THREE.Group(); group.name = 'windows'; scene.add(group);
  const where = Array.from({length: w.ids}, () => []), panes = listPanes(w); let s = 0; const same = (i, j) => w.fl[i] === w.fl[j] && w.g[i] === w.g[j] && w.g[i + n] === w.g[j + n];
  const memo = new Map(), best = p => { const k = Math.round(p.c[0] / 6) + ',' + Math.round(p.c[2] / 6) + ',' + Math.round(p.n[0]) + ',' + Math.round(p.n[2]); let b = memo.get(k); if (b !== undefined) return b; let d0 = 1e9; b = 0; spots.forEach((q, i) => { const v = [q[0] - p.c[0], q[1] - p.c[1], q[2] - p.c[2]], f = v[0] * p.n[0] + v[2] * p.n[2]; let d = Math.hypot(v[0] - p.n[0] * 8, v[1] * 0.3, v[2] - p.n[2] * 8); if (f < 1.5) d = d * 2 + 40; if (d < d0){ d0 = d; b = i; } }); memo.set(k, b); return b; };
  const hash = i => (i * 2654435761 >>> 0) % 4093 / 7;
  // все створки города — один вызов: сами данные лежат в картинках, а в кадр идёт только список номеров тех, что сейчас могут быть видны (его меняет lod() в map.js)
  const free = function(){ this.array = null; }, rows = Math.ceil(n / 256), D = new Float32Array(1536 * rows * 4), B = new Uint8Array(256 * rows * 4), at = (x, y) => (y * 1536 + x) * 4;
  for (let i = 0; i < n; i++){
    const y = i >> 8, x = (i & 255) * 6, q = (k, ...v) => D.set(v, at(x + k, y)), S3 = (a, k) => [a[i] * k, a[i + n] * k, -a[i + 2 * n] * k];
    q(0, ...S3(w.O, 1), w.wh[i] / 1000); q(1, ...S3(w.U, 1 / 2000), w.wh[i + n] / 1000); q(2, ...S3(w.V, 1 / 2000), hash(w.cell[i] + 1)); q(3, ...[0, 1, 2, 3].map(k => w.R[i + k * n] / 16384)); q(4, w.lo[i] / 255, w.lo[i + n] / 255, w.lo[i + 2 * n] / 255, w.st[i] / 255); q(5, w.hi[i] / 255, w.hi[i + n] / 255, w.hi[i + 2 * n] / 255, best(panes[w.id[i]])); B[i * 4 + 3] = 255; where[w.id[i]].push(i);
  }
  const data = (a, W, type) => { const t = new THREE.DataTexture(a, W, rows, THREE.RGBAFormat, type); t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; return t; }, tD = data(D, 1536, THREE.FloatType), tB = data(B, 256, THREE.UnsignedByteType); tD.onUpdate = () => { tD.image = {data: null, width: 1536, height: rows}; tD.onUpdate = null; }; mat.uniforms.uWD = {value: tD}; mat.uniforms.uWB = {value: tB};
  const g = new THREE.InstancedBufferGeometry(), iN = new THREE.InstancedBufferAttribute(new Float32Array(n), 1), ids = Float32Array.from({length: n}, (_, i) => i), parts = []; iN.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', quad); g.setAttribute('iN', iN); g.setIndex(index); g.instanceCount = 0; g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4);
  const mesh = new THREE.Mesh(g, mat); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; mesh.renderOrder = 1; group.add(mesh);
  while (s < n){ let e = s + 1; while (e < n && same(s, e)) e++; const f = w.fl[s], k = w.g[s] * 4096 + w.g[s + n], c = o.cells.get(f ? k : k | 1 << 28), p = {s, e, visible: true}; parts.push(p); if (c) (f & 8 ? c.far : c.near).push(p); s = e; }
  /** Собрать список номеров видимых створок — после каждой перемены видимости. */
  const pack = () => { let k = 0; for (const p of parts) if (p.visible){ iN.array.set(ids.subarray(p.s, p.e), k); k += p.e - p.s; } g.instanceCount = k; if (iN.clearUpdateRanges){ iN.clearUpdateRanges(); iN.addUpdateRange(0, k); } iN.needsUpdate = true; }; pack();
  const set = (id, k, v) => { for (const i of where[id]) B[i * 4 + k] = Math.max(0, Math.min(255, Math.round(v * 255))); tB.needsUpdate = true; };
  /** Свет и зёрна створки p — чтобы её куски выглядели точно как целое стекло. */
  const look = p => { const i = p.i, sd = hash(w.cell[i] + 1), H = w.wh[i + n] / 1000; return {sd, s2: sd * 7 + w.R[i] / 16384 * 31, view: best(p), y0: w.R[i + n] / 16384 * H, y1: w.R[i + 3 * n] / 16384 * H, lo: [w.lo[i], w.lo[i + n], w.lo[i + 2 * n]], hi: [w.hi[i], w.hi[i + n], w.hi[i + 2 * n]]}; };
  return {panes, group, mat, set, pack, n, look};
}

// Осколки стёкол: каждый летит по своей дуге (считает видеокарта), ложится плашмя и через несколько секунд исчезает.
export function makeShards(scene, U, small){
  const MAX = small ? 420 : 1400, G0 = 15, g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 1, 1, 1, 2, -1, 1, 3]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const A = ['a', 'b', 'c'].map(n => { const q = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); q.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, q); return q; }); g.instanceCount = MAX;
  // a: откуда, когда · b: скорость, когда ляжет · c: размер, зерно, наклон пола (x, z)
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: {...probeU, uTime: U.uTime, uFogC: U.uFogC, uDens: U.uDens, uSun: U.uSun, uT: {value: 0}}, vertexShader: `
    attribute vec4 a, b, c; uniform float uT; varying vec3 vN; varying vec3 vW; varying float vK; varying float vS; varying vec2 vE; varying float vZ;
    float hh(float n){ return fract(sin(n * 12.9898) * 43758.5453); }
    vec3 turn(vec3 v, vec3 k, float t){ float C = cos(t), S = sin(t); return v * C + cross(k, v) * S + k * dot(k, v) * (1.0 - C); }
    void main(){ float age = uT - a.w, t = min(age, b.w), left = b.w + 7.0 + 6.0 * fract(c.y) - age; vK = age < 0.0 || c.x <= 0.0 ? 0.0 : clamp(left * 1.5, 0.0, 1.0); if (vK <= 0.0){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
      vec3 ax = normalize(vec3(sin(c.y * 7.0), cos(c.y * 11.0), sin(c.y * 13.0 + 1.0))), n1 = normalize(vec3(c.z, sqrt(max(0.0, 1.0 - c.z * c.z - c.w * c.w)), c.w)); float an = c.y * 5.0 + t * (7.0 + 9.0 * fract(c.y * 3.7)), lay = age >= b.w ? 1.0 : 0.0; float ck = position.z; vE = position.xy; vec3 p = vec3(position.xy * vec2(0.30 + 0.34 * fract(c.y * 5.3), 0.62) * (0.45 + 0.75 * vec2(hh(c.y + ck * 3.1), hh(c.y * 1.7 + ck * 5.3))), 0.0); if (hh(c.y * 2.3) < 0.45 && ck > 1.5 && ck < 2.5) p.xy = vec2(-0.05, 0.62);      // то четырёхугольник, то длинный клин
      vZ = c.x;
      vec3 q = turn(p, ax, an), n = turn(vec3(0.0, 0.0, 1.0), ax, an); if (lay > 0.5){ vec3 tx = normalize(cross(n1, vec3(sin(c.y), 0.1, cos(c.y)))), ty = cross(n1, tx); q = tx * p.x + ty * p.y; n = normalize(n1 + (vec3(sin(c.y * 3.0), 0.0, cos(c.y * 5.0))) * 0.10); }
      vec3 w = a.xyz + b.xyz * t + vec3(0.0, -${(G0 / 2).toFixed(1)} * t * t, 0.0) + n1 * 0.012 * lay; w.z = -w.z; q.z = -q.z; n.z = -n.z; w += q * c.x * (0.6 + 0.4 * vK); vW = w - cameraPosition; vN = n; vS = c.y; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`, fragmentShader: `
    uniform vec3 uFogC, uSun; uniform float uDens; varying vec3 vN; varying vec3 vW; varying float vK; varying float vS; varying vec2 vE; varying float vZ; ${PROBE_GLSL}
    void main(){ vec2 ea = 1.0 - abs(vE), ew = max(fwidth(vE) * 1.3, vec2(min(0.35, 0.004 / max(vZ, 0.004)))); float rim = 1.0 - min(smoothstep(0.0, ew.x, ea.x), smoothstep(0.0, ew.y, ea.y)); float l = length(vW); vec3 e = -vW / l, n = normalize(vN); if (dot(n, e) < 0.0) n = -n; vec3 r = reflect(-e, n); float F = 0.16 + 0.84 * pow(1.0 - max(dot(n, e), 0.0), 4.0), s = pow(max(dot(r, uSun), 0.0), 90.0); vec3 c = city(r, 0.12) * (0.35 + 1.3 * F) + vec3(0.05, 0.075, 0.075) + vec3(3.0, 1.8, 0.9) * s; vec3 am = city(n, 0.6); c = c * 0.8 + rim * (am * vec3(0.75, 0.95, 0.90) * 1.1 + 0.05); float f = 1.0 - exp(-l * uDens * l * uDens); c = mix(c, uFogC, f); gl_FragColor = vec4(c * 1.2 + 0.02, vK * clamp(0.26 + 0.60 * F + 0.55 * rim + s, 0.0, 1.0)); }`})); m.frustumCulled = false; m.name = 'shards'; m.renderOrder = 2; scene.add(m); let i = 0, live = 0;
  m.onBeforeRender = () => { m.material.uniforms.uT.value = S.now; }; const S = {mesh: m, now: 0, put(G, p, v, size){ const h = G.gore.arc(p, v, G0, 2.6), k = i; i = (i + 1) % MAX; S.now = G.t; A[0].setXYZW(k, p[0], p[1], p[2], G.t); A[1].setXYZW(k, v[0], v[1], v[2], h ? h.t : 2.6); A[2].setXYZW(k, size, Math.random() * 90, h && h.n[1] > 0.5 ? h.n[0] : 0, h && h.n[1] > 0.5 ? h.n[2] : 0); for (const q of A){ q.addUpdateRange(k * 4, 4); q.needsUpdate = true; } return h ? {t: h.t, p: h.p} : null; },
    // крошка от упавшего куска: подпрыгнула с пола и легла тут же, без поиска места
    bit(G, p, v, size, n){ const k = i, up = n[1] > 0.5, vn = Math.max(0, v[1]), T = up ? (vn + Math.sqrt(vn * vn + 2 * G0 * 0.03)) / G0 : 0.7; i = (i + 1) % MAX; S.now = G.t; A[0].setXYZW(k, p[0], p[1], p[2], G.t); A[1].setXYZW(k, v[0], v[1], v[2], T); A[2].setXYZW(k, size, Math.random() * 90, up ? n[0] : 0, up ? n[2] : 0); for (const q of A){ q.addUpdateRange(k * 4, 4); q.needsUpdate = true; } }, clear(){ for (const q of A){ q.array.fill(0); q.clearUpdateRanges(); q.needsUpdate = true; } i = 0; }};
  return S;
}
