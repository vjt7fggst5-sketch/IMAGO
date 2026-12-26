// Картинка врагов: каждый вид рисуется одним вызовом на всю толпу. Позы костей всех видимых врагов лежат в текстуре, видеокарта сама гнёт модели.
// Свет — как в игре: рисунок мрамора почти как есть, солнце и небо чуть подкрашивают; в тени и в метро темнее. Раненый трескается: в трещинах видно мясо.
import * as THREE from 'three';
import {FOG_GLSL} from '../map/sky.js';
import {LIVE_GLSL} from '../map/glow.js';
import {SHADOW_GLSL, DEPTH_FRAG} from '../map/sunshade.js';
import {norm, clamp01, smooth} from './combat.js';
import {LIMBS, ROW, RIM_GLSL, CRACK_GLSL, ASH_GLSL} from './limb-glsl.js';
import {makeLimbView} from './limb-view.js';
import {cutAttr} from './limb-data.js';
const D2R = Math.PI / 180, MAX = {pawn: 72, agnec: 14, mage: 6, archer: 12, hive: 1}, X = 4;     // X — точек на врага сверх костей

const VERT = (nb, skin, cut = false) => { const X0 = cut ? 0 : nb * 3, B0 = cut ? ROW : 0; return `
  ${skin ? 'attribute vec4 aBone; attribute vec4 aWeight;' : ''} attribute vec2 aSeam; attribute vec3 aTint; attribute float aI; uniform float uFrom; uniform highp sampler2D uPose; uniform vec2 uSnap; uniform vec3 uSun; uniform vec3 uSunC;
  varying vec2 vUv; varying vec3 vL; varying vec3 vW; varying vec2 vCrack; varying vec4 vFx; varying vec3 vP; varying vec3 vN; ${cut ? 'attribute vec4 aCut; flat varying vec4 vCa; flat varying vec4 vCb; flat varying vec4 vCc; varying vec3 vCs; flat varying float vAsh;' + ASH_GLSL : ''}
  ${LIVE_GLSL}
  vec4 px(int x, int y){ return texelFetch(uPose, ivec2(x, y), 0); }
  void main(){
    int y = int(aI + uFrom + 0.5); vec4 p = vec4(position, 1.0); vec3 q, n;
    ${cut ? `int li = 4 + int(aCut.w + 0.5) * 3; vCa = px(li, y); vCb = px(li + 1, y); vCc = px(li + 2, y); vCs = aCut.xyz; if (vCa.x >= vCa.y){ gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }      // этой части у куска нет
    vAsh = px(3, y).w; vAsh = vAsh < -1.5 ? -vAsh - 2.0 : 0.0; if (vAsh > 0.0) p.xyz += ashCurl(p.xyz, vAsh);` : ''}
    ${skin ? `vec4 r0 = vec4(0.0), r1 = r0, r2 = r0;
    for (int k = 0; k < 4; k++){ float w = aWeight[k]; if (w < 0.004) continue; int b = ${B0} + int(aBone[k] + 0.5) * 3; r0 += px(b, y) * w; r1 += px(b + 1, y) * w; r2 += px(b + 2, y) * w; }` : `int b = ${B0} + int(aSeam.x + 0.5) * 3; vec4 r0 = px(b, y), r1 = px(b + 1, y), r2 = px(b + 2, y);`}
    q = vec3(dot(r0, p), dot(r1, p), dot(r2, p)); n = vec3(dot(r0.xyz, normal), dot(r1.xyz, normal), dot(r2.xyz, normal));
    vec4 a = px(${X0}, y), e = px(${X0 + 1}, y), o = px(${X0 + 2}, y), l = px(${X0 + 3}, y);      // место и размер · поворот, вспышка, ярость · раскрытие суставов · солнце, небо, раны
    q *= a.w; vec3 w = vec3(-e.y * q.x + e.x * q.z + a.x, q.y + a.y, -(e.x * q.x + e.y * q.z) - a.z); n = normalize(vec3(-e.y * n.x + e.x * n.z, n.y, -(e.x * n.x + e.y * n.z)));
    vW = w - cameraPosition; vec4 c = projectionMatrix * viewMatrix * vec4(w, 1.0); if (uSnap.x > 0.0 && c.w > 0.0) c.xy = floor(c.xy / c.w * uSnap + 0.5) / uSnap * c.w; gl_Position = c;
    vec3 lit = mix(vec3(0.22, 0.18, 0.16), vec3(0.36, 0.39, 0.48), n.y * 0.5 + 0.5) * 1.15 + uSunC * 1.25 * max(dot(n, uSun), 0.0) * l.x;
    vL = mix(vec3(1.0), lit, 0.42) * mix(0.55, 1.0, l.y) * aTint; vL += live(vW, n) * aTint * 0.9; vUv = uv; vP = position; vN = n;
    ${skin ? 'float j = aSeam.y; vCrack = vec2(aSeam.x * (j < 0.5 ? o.x : j < 1.5 ? o.y : j < 2.5 ? o.z : o.w) * 0.3125, l.z);' : 'vCrack = vec2(0.0, l.z);'} vFx = vec4(e.z, e.w, ${cut ? 'max(l.w, -1.0) * step(-1.5, l.w)' : 'l.w'}, l.x);
  }` };
// срез: дальше края ничего нет; трещины, пока часть ещё держится; кровь у самого среза
const CUT_OFF = `float cr = length(vCs.yz), away = 9.0; if (cr > 0.004){ vec2 cd = vCs.yz / cr; float h = vCa.y < 7.4 ? vCa.y + rimH(cd, vCb.z) * vCb.x - vCs.x : 9.0, g = vCa.x > -1.0 ? vCs.x - vCa.x - rimH(cd, vCb.w) * vCb.y : 9.0; if (min(h, g) < 0.0) discard; away = min(h, g); } else if (vCs.x > vCa.y || vCs.x < vCa.x) discard;`;
const ASH_OFF = ` float left = 9.0; if (vAsh > 0.0){ left = ashLeft(vP, vAsh); if (left < 0.0) discard; }`;
const CUT_LOOK = `{ float R = vCc.x, k = 0.0, wide = 0.0; vec3 wc = vP / (R * 1.25); wc += (vec3(n3(wc * 1.7), n3(wc * 1.7 + 5.0), n3(wc * 1.7 + 11.0)) - 0.5) * 0.9 + (vec3(n3(wc * 5.0), n3(wc * 5.0 + 5.0), n3(wc * 5.0 + 11.0)) - 0.5) * 0.22; vec3 bl3 = vec3(0.30, 0.012, 0.010) * vL;
    if (vCa.z > 0.0){ k = vCa.z * smoothstep(R * (1.2 + 3.4 * vCa.z), R * 0.3, abs(vCs.x - vCa.w)); } if (away < 1.0) k = max(k, 0.62 * smoothstep(R * 1.9, R * 0.1, away));      // у среза мрамор тоже потрескан
    if (k > 0.02){ vec2 s1 = shard(wc), s2 = shard(wc * 2.3 + 7.0); wide = mix(0.02, 0.15, k); float gone = step(s1.y, k * k * 0.42 - 0.04) * step(0.25, k), d1 = s1.x + (n3(vP / R * 9.0) - 0.5) * 0.05, l1 = 1.0 - smoothstep(wide * 0.45, wide, d1), l2 = (1.0 - smoothstep(0.02, 0.05 + 0.05 * k, s2.x)) * smoothstep(0.35, 0.8, k) * 0.8;
      vec2 gd = vec2(dFdx(d1), dFdy(d1)); float em = clamp(dot(normalize(gd + 1e-5), vec2(-0.6, 0.8)), -1.0, 1.0); float chipE = smoothstep(wide * 2.6, wide * 1.1, d1) * (1.0 - l1); c *= 1.0 + 0.40 * em * chipE;      // кромки трещин ловят свет
      vec3 fl = mix(vec3(0.44, 0.045, 0.036), vec3(0.20, 0.012, 0.012), smoothstep(0.3, 0.7, n3(vec3(vCs.yz / R * 3.0, vCs.x / R * 0.6) * 4.0))) * (0.8 + 0.5 * n3(vP / R * 14.0)) * vL; float sh = smoothstep(0.0, 0.32, s1.x);
      c = mix(c, fl * (0.35 + 0.75 * sh), gone * smoothstep(0.015, 0.05, s1.x)); c = mix(c, vec3(0.10, 0.006, 0.006) * (0.5 + vL * 0.7), max(l1 * (1.0 - gone * 0.5), l2)); float gl = pow(max(dot(normalize(normalize(-vW) + uSun), normalize(vN)), 0.0), 40.0); c += gone * gl * vec3(0.7, 0.55, 0.5); }
    float so = 0.0; if (away < R * 2.6 || k > 0.02){ float st2 = n3(vec3(vCs.yz / R * 4.2, vCs.x / R * 0.9) + 3.0) * 0.62 + n3(vec3(vCs.yz / R * 11.0, vCs.x / R * 2.2)) * 0.38, big = n3(vP / R * 1.7 + 9.0), dr = n3(vP / R * 13.0), dp = n3(vP / R * 6.0 + 4.0), near = away < 9.0 ? 1.0 - clamp(away / (min(R, 0.13) * (0.10 + 2.3 * big * big * 1.4)), 0.0, 1.0) : 0.0;
      so = smoothstep(0.0, 0.05, near * 0.8 + (st2 - 0.60) * 1.5) * step(0.001, near); so = max(so, near > 0.0 ? 1.0 - smoothstep(0.03, 0.10, away / R) : 0.0); so = max(so, away < R * 2.6 ? smoothstep(0.76, 0.80, dp + 0.10 * smoothstep(R * 2.0, 0.0, away)) * step(away, R * 2.6) : 0.0);      // у среза залито, дальше — потёки и брызги с чётким краем
      so = max(so, k * smoothstep(0.62, 0.66, st2 + k * 0.10)); vec3 bn = normalize(normalize(vN) + (vec3(dr, dp, st2) - 0.5) * 0.35); c = mix(c, vec3(0.34, 0.010, 0.009) * (0.45 + 0.75 * st2 + 0.25 * dr) * vL, so * 0.94); c += so * (pow(max(dot(normalize(normalize(-vW) + uSun), bn), 0.0), 60.0) * vec3(1.0, 0.8, 0.7) * vFx.w + 0.10 * pow(1.0 - max(dot(bn, normalize(-vW)), 0.0), 3.0)); }
    if (!gl_FrontFacing) c = vec3(0.16, 0.012, 0.011) * (0.4 + vL * 0.6); }`;
const FRAG = (tex, cut = false) => `
  uniform sampler2D map; uniform sampler2D uFlesh; uniform vec3 uFogC; uniform vec3 uSun; uniform vec3 uSunC; uniform float uDens; uniform float uTime; uniform sampler2D uSmog;
  varying vec2 vUv; varying vec3 vL; varying vec3 vW; varying vec2 vCrack; varying vec4 vFx; varying vec3 vP; varying vec3 vN; ${cut ? 'flat varying vec4 vCa; flat varying vec4 vCb; flat varying vec4 vCc; varying vec3 vCs; flat varying float vAsh;' : ''}
  ${FOG_GLSL} ${SHADOW_GLSL} ${cut ? RIM_GLSL + CRACK_GLSL + ASH_GLSL : ''}
  float h3(vec3 p){ p = fract(p * 0.3183 + vec3(0.1, 0.23, 0.37)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h3(i), h3(i + vec3(1, 0, 0)), f.x), mix(h3(i + vec3(0, 1, 0)), h3(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h3(i + vec3(0, 0, 1)), h3(i + vec3(1, 0, 1)), f.x), mix(h3(i + vec3(0, 1, 1)), h3(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
  void main(){ ${cut ? CUT_OFF + ASH_OFF : ''}
    vec3 c = ${tex ? 'texture2D(map, vUv).rgb' : 'vec3(1.0)'} * vL; float hurt = vCrack.y; if (uShK.y > 0.5){ vec3 nn = normalize(vN); float nl = dot(nn, uSun); c *= mix(vec3(1.0), vec3(0.62, 0.66, 0.76), (1.0 - shLive(vW + nn * 0.05, 0.16)) * smoothstep(0.0, 0.2, nl) * vFx.w); }
    ${tex === 2 ? `float cw = vCrack.x; if (hurt > 0.01) cw = max(cw, smoothstep(0.62 - 0.5 * hurt, 0.9 - 0.45 * hurt, n3(vP * 5.0 + 3.0)) * (0.05 + 0.20 * hurt));
    if (cw > 0.03){ vec4 fl = texture2D(uFlesh, vUv); float fade = clamp((cw - 0.03) / 0.05, 0.0, 1.0), rim = 1.0 - fade * 0.45 * (1.0 - clamp((fl.a - cw) / 0.08, 0.0, 1.0)); c = fl.a < cw ? fl.rgb * vL * 1.05 : c * rim; }` : ''}
    if (hurt > 0.01){                                          // кровь на мраморе: потёки сверху вниз, чем сильнее ранен — тем больше
      float k = n3(vP * 2.7 + 5.0) * 0.65 + n3(vP * 6.5) * 0.35, st = n3(vec3(vP.x * 26.0, vP.y * 2.4, vP.z * 26.0) + 11.0) * 0.7 + n3(vec3(vP.x * 60.0, vP.y * 5.0, vP.z * 60.0)) * 0.3, w = smoothstep(0.80 - 0.34 * hurt, 0.95 - 0.34 * hurt, k), m = smoothstep(0.66 - 0.34 * w, 0.72 - 0.30 * w, st) * smoothstep(0.02, 0.25, w);
      c = mix(c, vec3(0.30, 0.014, 0.012) * vL * (0.85 + 0.5 * st), m * 0.9); float sp = pow(max(dot(normalize(normalize(-vW) + uSun), normalize(vN)), 0.0), 24.0); c += m * sp * vec3(0.5, 0.42, 0.4);
    }
    ${cut ? CUT_LOOK + ' if (left < 0.2) c = ashLook(c, left, vL, vP);' : ''}
    float rim = pow(max(0.0, 1.0 - abs(dot(normalize(vN), normalize(vW)))), 2.0); c = mix(c, vec3(1.0, 0.10, 0.05) * (0.35 + 0.9 * dot(c, vec3(0.33))), vFx.y * 0.42); c += vec3(1.0, 0.08, 0.03) * rim * vFx.y * 0.7;
    c = mix(c, vec3(1.0, 0.86, 0.80), vFx.x * 0.55); c += vec3(0.62, 0.20, 0.95) * rim * max(vFx.z, 0.0);
    if (vFx.z < -0.004){                                       // только что из провала: мрамор раскалён докрасна и остывает пятнами
      float b = -vFx.z, k = n3(vP * 6.0 + 2.0) * 0.62 + n3(vP * 15.0) * 0.38, h = smoothstep(1.05 - b * 1.15, 1.45 - b * 1.15, k + 0.12), e = smoothstep(0.10, 0.0, abs(k + 0.12 - (1.05 - b * 1.15))) * smoothstep(0.0, 0.2, b); vec3 g = mix(vec3(0.80, 0.045, 0.012), vec3(1.20, 0.46, 0.13), h * b); c = mix(c, g * (0.35 + 0.95 * dot(c, vec3(0.33)) + 0.5 * h * (0.4 + n3(vP * 9.0 + 7.0))), clamp(max(h, b * 0.55) * 1.1, 0.0, 1.0) * smoothstep(0.0, 0.25, b)) + vec3(1.2, 0.32, 0.08) * (e * 0.8 + rim * b * 0.9);
    }
    gl_FragColor = vec4(throughAir(c, vW, length(vW)), 1.0);
  }`;

const CUT_DEPTH = `uniform float uShY; varying vec3 vW; flat varying vec4 vCa; flat varying vec4 vCb; varying vec3 vCs; varying vec3 vP; flat varying float vAsh; ${RIM_GLSL} ${ASH_GLSL} void main(){ ${CUT_OFF + ASH_OFF} gl_FragColor = vec4(vW.y + cameraPosition.y - uShY, 1.0, 0.0, 1.0); }`;

async function blobTex(blob){
  const url = URL.createObjectURL(blob), img = new Image(); await new Promise((ok, bad) => { img.onload = ok; img.onerror = () => bad(new Error('не открылась текстура врага')); img.src = url; }); URL.revokeObjectURL(url);
  return texOf(img);
}
function texOf(img){ const t = new THREE.Texture(img); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; t.generateMipmaps = true; t.needsUpdate = true; return t; }
export const imgTex = url => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(texOf(i)); i.onerror = () => bad(new Error('не открылась текстура ' + url)); i.src = url; });

/** Повторяющиеся вершины — в одну: видеокарте меньше работы. */
function weld(at){
  const names = Object.keys(at), n = at.position[0].length / 3, map = new Map(), idx = new Uint32Array(n), keep = []; const f = new Float32Array(1), u = new Uint32Array(f.buffer);
  for (let i = 0; i < n; i++){ let k = ''; for (const m of names){ const [a, s] = at[m]; for (let j = 0; j < s; j++){ f[0] = a[i * s + j]; k += String.fromCharCode(u[0] & 0xffff, u[0] >>> 16); } } let v = map.get(k); if (v === undefined){ v = keep.length; map.set(k, v); keep.push(i); } idx[i] = v; }
  const out = {}; for (const m of names){ const [a, s] = at[m], b = new Float32Array(keep.length * s); keep.forEach((i, v) => { for (let j = 0; j < s; j++) b[v * s + j] = a[i * s + j]; }); out[m] = [b, s]; }
  return {at: out, index: keep.length < 65536 ? new Uint16Array(idx) : idx};
}

/** glbs — разобранные модели (skel.js parseGlb), kinds — из makeKinds, U — общие значения карты {uSun, uSunC, uFogC, uDens, uSnap, uTime, uSmog}. */
export async function makeEnemyView(scene, U, glbs, kinds, sun = null, fleshUrl = 'models/flesh.png', LB = null, cutMax = 40){
  const flesh = await imgTex(fleshUrl), draws = {}, group = new THREE.Group(); group.name = 'enemies'; scene.add(group); const LV = LB ? makeLimbView(group, U, kinds, LB, cutMax, sun) : null, CUTS = {}, CI = new THREE.InstancedBufferAttribute(Float32Array.from({length: cutMax}, (_, i) => i), 1);
  for (const kind of ['pawn', 'agnec', 'mage', 'archer', 'hive']){
    const g = glbs[kind], J = g.json, S = kinds[kind].S, nb = S.nb, W = nb * 3 + X, H = MAX[kind], data = new Float32Array(W * H * 4), tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.FloatType); tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
    const inst = new Float32Array(H); for (let i = 0; i < H; i++) inst[i] = i; const maps = await Promise.all((J.images || []).map((_, i) => blobTex(g.image(i)))), D = draws[kind] = {data, tex, W, H, nb, meshes: [], n: 0, from: {value: 0}};      // from — с кого начинаются те, чья тень может быть видна
    for (const nd of J.nodes){
      if (nd.mesh === undefined || /^(Shell|Hive_Flesh)/.test(nd.name || '')) continue; const P = J.meshes[nd.mesh].primitives[0], A = P.attributes, m = J.materials[P.material], ti = m.pbrMetallicRoughness.baseColorTexture, ski = nd.skin !== undefined, nv = J.accessors[A.POSITION].count, get = (k, s, d) => { if (A[k] === undefined){ const a = new Float32Array(nv * s); a.fill(d); return a; } return g.acc(A[k]); };
      let tint = get('COLOR_0', 3, 1); if (tint.length === nv * 4){ const q = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) for (let j = 0; j < 3; j++) q[i * 3 + j] = tint[i * 4 + j]; tint = q; } if (A.COLOR_0 !== undefined && J.accessors[A.COLOR_0].componentType !== 5126){ const mx = J.accessors[A.COLOR_0].componentType === 5121 ? 255 : 65535; tint = Float32Array.from(tint, x => x / mx); }
      const at = {position: [get('POSITION', 3), 3], normal: [get('NORMAL', 3), 3], uv: [get('TEXCOORD_0', 2, 0), 2], aTint: [tint, 3]}; let seam = get('_SEAM', 2, 0);
      if (ski){ at.aBone = [Float32Array.from(get('JOINTS_0', 4)), 4]; let w = get('WEIGHTS_0', 4); if (!(w instanceof Float32Array)){ const mx = w instanceof Uint8Array ? 255 : 65535; w = Float32Array.from(w, x => x / mx); } at.aWeight = [w, 4]; }
      else { const pi = J.nodes.findIndex(q => (q.children || []).includes(J.nodes.indexOf(nd))), bn = (J.nodes[pi].name || '').replace(/[.]/g, '_'), b = S.idx[bn], t = nd.translation || [0, 0, 0], pos = at.position[0] = at.position[0].slice(); for (let i = 0; i < nv; i++) for (let j = 0; j < 3; j++) pos[i * 3 + j] += t[j] + S.at[b * 3 + j]; seam = new Float32Array(nv * 2); for (let i = 0; i < nv; i++) seam[i * 2] = b; }        // ветки мага висят на голове: в покое сдвинуты к ней
      at.aSeam = [seam, 2]; if (LB) at.aCut = [cutAttr(LB, kind, D.meshes.length, nv), 4]; const w = weld(at), geo = new THREE.InstancedBufferGeometry(); for (const k in w.at) geo.setAttribute(k, new THREE.BufferAttribute(w.at[k][0], w.at[k][1])); geo.setIndex(new THREE.BufferAttribute(w.index, 1)); geo.setAttribute('aI', new THREE.InstancedBufferAttribute(inst, 1)); geo.instanceCount = 0;
      const mat = new THREE.ShaderMaterial({uniforms: {...U, uFrom: {value: 0}, uPose: {value: tex}, map: {value: ti ? maps[J.textures ? J.textures[ti.index].source : ti.index] : null}, uFlesh: {value: flesh}}, vertexShader: VERT(nb, ski), fragmentShader: FRAG(ti ? A._SEAM !== undefined ? 2 : 1 : 0), side: m.doubleSided ? THREE.DoubleSide : THREE.FrontSide}), mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.name = nd.name; group.add(mesh); D.meshes.push(mesh);
      if (sun){ const gs = new THREE.InstancedBufferGeometry(); for (const k in geo.attributes) gs.setAttribute(k, geo.attributes[k]); gs.setIndex(geo.index); gs.instanceCount = 0; const sm = new THREE.Mesh(gs, new THREE.ShaderMaterial({uniforms: {...mat.uniforms, uFrom: D.from, uShY: sun.uShY}, vertexShader: mat.vertexShader, fragmentShader: DEPTH_FRAG, side: THREE.DoubleSide})); sm.frustumCulled = false; sm.visible = false; sun.live.add(sm); D.shadows = D.shadows || []; D.shadows.push(sm); }
      if (LV){                                                    // та же модель с дырами — для раненых и кусков
        const Q = CUTS[kind] = CUTS[kind] || {from: {value: 0}, n: 0, meshes: [], shadows: []}, copy = () => { const c = new THREE.InstancedBufferGeometry(); for (const k in geo.attributes) if (k !== 'aI') c.setAttribute(k, geo.attributes[k]); c.setIndex(geo.index); c.setAttribute('aI', CI); c.instanceCount = 0; return c; }, u = {...mat.uniforms, uPose: LV.uPose, uFrom: Q.from}, cm = new THREE.Mesh(copy(), new THREE.ShaderMaterial({uniforms: u, vertexShader: VERT(nb, ski, true), fragmentShader: FRAG(ti ? A._SEAM !== undefined ? 2 : 1 : 0, true), side: THREE.DoubleSide})); cm.frustumCulled = false; cm.visible = false; cm.name = nd.name + '-cut'; group.add(cm); Q.meshes.push(cm);
        if (sun){ const sm = new THREE.Mesh(copy(), new THREE.ShaderMaterial({uniforms: {...u, uShY: sun.uShY}, vertexShader: cm.material.vertexShader, fragmentShader: CUT_DEPTH, side: THREE.DoubleSide})); sm.frustumCulled = false; sm.visible = false; sun.live.add(sm); Q.shadows.push(sm); }
      }
    }
  }
  const boss = await bossParts(group, U, glbs.hive, kinds.hive, draws.hive, flesh);

  // насколько раскрыт сустав: угол кости от покоя → ширина трещин у плеч и бёдер
  const COM = new Float32Array(16), JO = [['UpperArm_R', 30, 85, 'Clavicle_R'], ['UpperArm_L', 30, 85, 'Clavicle_L'], ['Thigh_R', 40, 70, 'Hips'], ['Thigh_L', 40, 70, 'Hips']];
  for (const k in draws){ const S = kinds[k].S; draws[k].joints = JO.map(([n, a, b, base]) => { const i = S.idx[n], kid = S.par.indexOf(i), d = kid >= 0 ? norm([0, 1, 2].map(j => S.at[kid * 3 + j] - S.at[i * 3 + j])) : [0, -1, 0]; const p = S.idx[base] !== undefined ? S.par[S.idx[base]] >= 0 && base !== 'Hips' ? S.par[S.idx[base]] : S.idx[base] : 0; return {i, p, d, a, b}; }); }
  const open = (M, q) => { const o = q.i * 12, p = q.p * 12, d = q.d, r = (m, k) => m[k] * d[0] + m[k + 1] * d[1] + m[k + 2] * d[2]; const x = r(M, o), y = r(M, o + 4), z = r(M, o + 8), X = r(M, p), Y = r(M, p + 4), Z = r(M, p + 8), c = (x * X + y * Y + z * Z) / (Math.hypot(x, y, z) * Math.hypot(X, Y, Z) || 1); return smooth((Math.acos(Math.max(-1, Math.min(1, c))) / D2R - q.a) / (q.b - q.a)); };

  return {
    group, draws, boss, LV, CUTS,
    show(on){ group.visible = on; },
    /** Собрать позы видимых врагов. cam — камера three.js, sunDir — к солнцу (игровые координаты). */
    update(G, cam, sunDir, dt){
      const e0 = cam.matrixWorld.elements, cx = e0[12], cy = e0[13], cz = -e0[14], fx = -e0[8], fy = -e0[9], fz = e0[10], tanV = Math.tan(cam.fov * D2R / 2), cone = Math.cos(Math.atan(tanV * Math.max(1, cam.aspect) * 1.15) + 0.05); const far = sun ? sun.far : 0, casts = far ? sun.reach(cam) : null, wait = [], cut = {}; for (const k in draws) draws[k].n = draws[k].wait = draws[k].from.value = 0;
      for (const pass of far ? [0, 1] : [0]){ if (pass){ for (const k in draws) draws[k].from.value = draws[k].n; for (const e of wait) pose(e, draws[e.kind]); for (const k in draws) draws[k].seen = draws[k].n; } for (const e of G.enemies){      // сначала те, кто в кадре (дальние, чья тень на карты не попадёт, — первыми); вторым кругом — те, от кого в кадр может лечь только тень
        if (e.gone) continue; if (pass){ if (e.seenNow || e.cut && LV) continue; const q = e.p, D = draws[e.kind]; if (D.n < D.H && Math.hypot(q[0] - cx, q[1] - cy, q[2] - cz) < far * 1.2 && inMaps(e)) pose(e, D); continue; } const D = draws[e.kind], c = e.poser ? e.center : e.p, x = c[0] - cx, y = c[1] - cy, z = c[2] - cz, l = Math.hypot(x, y, z), R = e.bound + 0.8; e.seenNow = l < R || (x * fx + y * fy + z * fz) / l > Math.cos(Math.min(3, Math.acos(cone) + Math.asin(Math.min(1, R / l))));
        // свет на месте: видно ли солнце и небо (по очереди, раз в четверть секунды)
        light(e, c); if (e.cut && LV){ if (e.seenNow || inMaps(e)) (cut[e.kind] = cut[e.kind] || []).push(e); continue; } if (!e.seenNow || D.n + D.wait >= D.H) continue; if (far && inMaps(e)){ D.wait++; wait.push(e); } else pose(e, D); } }
      function light(e, c){ e.litT = (e.litT || 0) - dt; if (e.litT <= 0){ e.litT = 0.2 + Math.random() * 0.15; const p = [c[0], c[1] + 0.4, c[2]]; e.sunGo = G.rays.ray(p, sunDir, 140) ? 0 : 1; const u = G.rays.ray(p, [0, 1, 0], 40); e.skyGo = u ? 0.35 + 0.4 * clamp01(u.t / 25) : 1; if (e.sun === undefined){ e.sun = e.sunGo; e.sky = e.skyGo; } }
        const q = Math.min(1, dt * 6); e.sun += (e.sunGo - e.sun) * q; e.sky += (e.skyGo - e.sky) * q; }
      function inMaps(e){ if (!casts) return false; const c = e.poser ? e.center : e.p; return casts(c[0], c[1], -c[2], e.bound * Math.max(1, e.scale || 1) + 2); }
      function pose(e, D){
        const o = D.n++ * D.W * 4; D.data.set(e.poser.M, o); common(e, D, D.data, o + D.nb * 12);
      }
      function common(e, D, d, k){
        const M = e.poser ? e.poser.M : e.M; d[k++] = e.p[0]; d[k++] = e.p[1] + e.lift; d[k++] = e.p[2]; d[k++] = e.scale; d[k++] = Math.sin(e.yaw); d[k++] = Math.cos(e.yaw); d[k++] = e.flash; const rg = e.enraged || e.frenzy ? 1 : e.buff > 0 ? 0.5 : 0; e.ragV = (e.ragV || 0) + (rg - (e.ragV || 0)) * Math.min(1, dt * 5); d[k++] = e.ragV;
        for (const j of D.joints) d[k++] = open(M, j); d[k++] = e.sun; d[k++] = e.sky; d[k++] = e.max > 60 ? Math.pow(clamp01(1 - e.hp / e.max), 0.8) : 0; d[k++] = e.stunned > 0 ? 1 : -e.born;
      }
      if (LV){                                                    // раненые без рук и ног и отлетевшие куски — своей картинкой поз
        if (G.parts) for (const q of G.parts.list){ const c = q.c, x = c[0] - cx, y = c[1] - cy, z = c[2] - cz, l = Math.hypot(x, y, z); light(q, c); if (l < q.bound + 1 || (x * fx + y * fy + z * fz) / l > Math.cos(Math.min(3, Math.acos(cone) + Math.asin(Math.min(1, (q.bound + 0.4) / l)))) || casts && casts(c[0], c[1], -c[2], q.bound + 1)) (cut[q.kind] = cut[q.kind] || []).push(q); }
        LV.begin(); for (const k in CUTS){ const Q = CUTS[k], D = draws[k]; Q.from.value = LV.n; for (const e of cut[k] || []){ common(e, D, COM, 0); LV.row({kind: k, M: e.poser ? e.poser.M : e.M, com: COM, lim: e.lim}); } Q.n = LV.n - Q.from.value; for (const m of Q.meshes.concat(Q.shadows)){ const n = this.warm ? Math.max(1, Q.n) : Q.n; m.geometry.instanceCount = n; m.visible = n > 0; } } LV.end(this.warm);
      }
      for (const k in draws){ const D = draws[k]; if (D.n) D.tex.needsUpdate = true; const see = far ? D.seen : D.n; for (const m of D.meshes){ m.geometry.instanceCount = see; m.visible = see > 0; } if (D.shadows) for (const m of D.shadows){ const n = D.n - D.from.value; m.geometry.instanceCount = n; m.visible = n > 0; } }
      boss.update(G, dt);
      if (this.warm){                                             // прогрев: каждую модель один раз показать видеокарте (точкой), чтобы в бою ничего не дёргалось
        for (const k in draws){ const D = draws[k]; D.tex.needsUpdate = true; for (const m of D.meshes.concat(D.shadows || [])){ if (!m.visible){ m.geometry.instanceCount = 1; m.visible = true; } } } for (const m of boss.shells.concat(boss.flesh)) if (!m.visible){ m.matrix.makeScale(0, 0, 0); m.visible = true; }
      }
    }, warm: false,
  };
}

// ---------------------------------------------------------------- голова Пастыря: куски скорлупы и живое мясо под ними
async function bossParts(group, U, g, K, D, fleshTex){
  const J = g.json, S = K.S, hb = S.idx.Head, at = [S.at[hb * 3], S.at[hb * 3 + 1], S.at[hb * 3 + 2]], map = D.meshes[0].material.uniforms.map, shells = [], base = `uniform vec3 uFogC; uniform vec3 uSun; uniform vec3 uSunC; uniform float uDens; uniform float uTime; uniform sampler2D uSmog;`;
  const V = `attribute vec3 aCol; uniform vec2 uSnap; uniform vec3 uSun; uniform vec3 uSunC; uniform vec2 uLit; varying vec2 vUv; varying vec3 vL; varying vec3 vW; ${LIVE_GLSL}
    void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vec3 n = normalize(mat3(modelMatrix) * normal); vW = w.xyz - cameraPosition; vec4 c = projectionMatrix * viewMatrix * w; if (uSnap.x > 0.0 && c.w > 0.0) c.xy = floor(c.xy / c.w * uSnap + 0.5) / uSnap * c.w; gl_Position = c;
      vec3 lit = mix(vec3(0.22, 0.18, 0.16), vec3(0.36, 0.39, 0.48), n.y * 0.5 + 0.5) * 1.15 + uSunC * 1.25 * max(dot(n, uSun), 0.0) * uLit.x; vL = mix(vec3(1.0), lit, 0.42) * mix(0.55, 1.0, uLit.y) * aCol + live(vW, n) * aCol * 0.9; vUv = uv; }`;
  const F = `uniform sampler2D map; uniform float uFlash; ${base} varying vec2 vUv; varying vec3 vL; varying vec3 vW; ${FOG_GLSL} void main(){ vec3 c = mix(texture2D(map, vUv).rgb * vL, vec3(1.0, 0.86, 0.80), uFlash * 0.55); gl_FragColor = vec4(throughAir(c, vW, length(vW)), 1.0); }`;
  const uLit = {value: new THREE.Vector2(1, 1)}, uFlash = {value: 0}, mat = new THREE.ShaderMaterial({uniforms: {...U, map, uLit, uFlash}, vertexShader: V, fragmentShader: F, side: THREE.DoubleSide}), M4 = () => new THREE.Matrix4();
  for (const nd of J.nodes) if ((nd.name || '').startsWith('Shell')){
    const A = J.meshes[nd.mesh].primitives[0].attributes, geo = new THREE.BufferGeometry(), nv = J.accessors[A.POSITION].count; let col = A.COLOR_0 !== undefined ? g.acc(A.COLOR_0) : new Float32Array(nv * 3).fill(1); const s = col.length / nv, mx = col instanceof Float32Array ? 1 : col instanceof Uint8Array ? 255 : 65535, c3 = new Float32Array(nv * 3); for (let i = 0; i < nv; i++) for (let j = 0; j < 3; j++) c3[i * 3 + j] = col[i * s + j] / mx;
    geo.setAttribute('position', new THREE.BufferAttribute(g.acc(A.POSITION), 3)); geo.setAttribute('normal', new THREE.BufferAttribute(g.acc(A.NORMAL), 3)); geo.setAttribute('uv', new THREE.BufferAttribute(g.acc(A.TEXCOORD_0), 2)); geo.setAttribute('aCol', new THREE.BufferAttribute(c3, 3));
    const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.matrixAutoUpdate = false; m.visible = false; group.add(m); shells.push(m);
  }
  const fn = J.nodes.find(n => n.name === 'Hive_Flesh'), A = J.meshes[fn.mesh].primitives[0].attributes, fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.BufferAttribute(g.acc(A.POSITION), 3)); fg.setAttribute('normal', new THREE.BufferAttribute(g.acc(A.NORMAL), 3)); fg.setAttribute('uv', new THREE.BufferAttribute(g.acc(A.TEXCOORD_0), 2)); fg.setAttribute('rad', new THREE.BufferAttribute(g.acc(A._RAD), 1));
  const {A: HA} = await import('../anim/hive-anim.js'), ft = fleshTex.clone(); ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.magFilter = THREE.LinearFilter; ft.needsUpdate = true; const dir = k => new THREE.Vector3(...(K.shells.find(s => s.chunk === k) || {dir: norm(HA.CHUNK_DIRS[k])}).dir);
  const FU = {uOpen: {value: new THREE.Vector3()}, uAll: {value: 0}, uIn: {value: HA.FLESH_IN}, uC: {value: new THREE.Vector3(...HA.BALL_C)}, uD0: {value: dir(0)}, uD1: {value: dir(1)}, uD2: {value: dir(2)}};
  const fm = new THREE.Mesh(fg, new THREE.ShaderMaterial({uniforms: {...U, ...FU, map: {value: ft}, uFlash}, vertexShader: `attribute float rad; uniform float uTime, uAll, uIn; uniform vec3 uOpen, uC, uD0, uD1, uD2; varying float vShade, vPulse; varying vec2 vUv; varying vec3 vW;
      void main(){ vec3 d = normalize(normal); float ex = clamp(uOpen.x * smoothstep(0.80, 0.97, dot(d, uD0)) + uOpen.y * smoothstep(0.80, 0.97, dot(d, uD1)) + uOpen.z * smoothstep(0.80, 0.97, dot(d, uD2)), 0.0, 1.0), e = max(ex, uAll);
        float w1 = sin(uTime * 5.0 + dot(d, vec3(3.1, 2.3, 1.7)) * 2.5), w2 = sin(uTime * 2.3 + dot(d, vec3(-1.3, 2.9, 0.7)) * 3.0), pulse = (0.6 * w1 + 0.4 * w2) * (0.008 + 0.03 * e), f = mix(uIn + (0.975 - uIn) * ex, 1.02, uAll) + pulse;
        vec4 w = modelMatrix * vec4(uC + d * rad * f, 1.0); vec3 n = normalize(mat3(modelMatrix) * d); vShade = 0.5 + 0.6 * max(dot(n, normalize(vec3(0.35, 0.7, 0.6))), 0.0); vPulse = 0.5 + 0.5 * w1; vUv = uv; vW = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D map; uniform float uFlash; ${base} varying float vShade, vPulse; varying vec2 vUv; varying vec3 vW; ${FOG_GLSL} void main(){ vec3 c = mix(texture2D(map, vUv).rgb * vShade * (0.85 + 0.3 * vPulse), vec3(1.0, 0.7, 0.62), uFlash * 0.4); gl_FragColor = vec4(throughAir(c, vW, length(vW)), 1.0); }`}));
  fm.frustumCulled = false; fm.matrixAutoUpdate = false; fm.visible = false; group.add(fm);
  const root = M4(), head = M4(), rest = M4().makeTranslation(...at), spin = M4(), t1 = M4(), t2 = M4(), ax = new THREE.Vector3(), rootOf = (yaw, p, s) => { const C = Math.cos(yaw) * s, Q = Math.sin(yaw) * s; return root.set(-C, 0, Q, p[0], 0, s, 0, p[1], -Q, 0, -C, -p[2], 0, 0, 0, 1); }, headOf = (M, o) => head.set(M[o], M[o + 1], M[o + 2], M[o + 3], M[o + 4], M[o + 5], M[o + 6], M[o + 7], M[o + 8], M[o + 9], M[o + 10], M[o + 11], 0, 0, 0, 1);
  let last = null;
  return {
    shells, flesh: fm,
    update(G, dt){
      const b = G.waves && G.waves.boss; if (b && b !== last) last = b; if (!last || (last.gone && !last.debris.length) || !b){ if (fm.visible || last){ for (const m of shells) m.visible = false; fm.visible = false; last = null; } return; }
      const e = last, on = !e.gone; if (!on) for (let i = e.debris.length - 1; i >= 0; i--) e.fly1(e.debris[i], G.dt, i); if (e.sun !== undefined) uLit.value.set(e.sun, e.sky); uFlash.value = e.flash;
      if (on){ rootOf(e.yaw, [e.p[0], e.p[1] + e.lift, e.p[2]], e.scale); headOf(e.poser.M, hb * 12).multiply(rest); fm.matrix.copy(root).multiply(head); FU.uOpen.value.set(...e.open); FU.uAll.value = e.all; } fm.visible = on;
      for (const s of e.shells){ const m = shells[s.i]; m.visible = on && !s.broken; if (m.visible) m.matrix.copy(fm.matrix); }
      for (const d of e.debris){                               // отколотый кусок: крутится вокруг своей середины и падает
        const m = shells[d.i]; m.visible = true; rootOf(d.yaw, d.p, e.scale); headOf(d.M, 0).multiply(rest); t1.copy(root).multiply(head); const c = [d.c[0], d.c[1], -d.c[2]]; spin.makeRotationAxis(ax.set(d.ax[0], d.ax[1], -d.ax[2]), d.a); t2.makeTranslation(-c[0], -c[1], -c[2]); m.matrix.makeTranslation(c[0] + d.d[0], c[1] + d.d[1], c[2] - d.d[2]).multiply(spin).multiply(t2).multiply(t1); }
    },
  };
}
