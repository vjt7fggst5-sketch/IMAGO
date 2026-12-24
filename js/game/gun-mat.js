// Металл, краска, резина и стекло оружия. Рисунок у каждой модели свой, запечён по её форме (/home/claude/guns/bake.py): стёртые кромки, грязь в щелях, канавки, винты, побежалость у дула.
// Свет считается по-настоящему, в линейных цветах; в металле отражается город вокруг (js/map/probes.js).
import * as THREE from 'three';
import {PROBE_GLSL} from '../map/probes.js';
export const NP = 14;
export const VERT = `
  attribute vec4 aN; attribute vec4 aC; attribute vec4 aE; uniform vec4 uPm[${NP * 3}]; uniform float uMark;
  varying vec2 vUv; varying vec3 vO; varying vec3 vNo; varying vec3 vN; varying vec3 vV; varying vec4 vC; varying vec3 vE; varying float vF; varying mat3 vM;
  #ifdef FP
  uniform vec4 uW[3]; uniform vec3 uVm;
  #endif
  #ifdef CASE
  attribute vec2 aH; varying vec2 vH;
  #endif
  void main(){
    #ifdef CASE
    vH = aH;
    #endif
    int k = int(aE.z + 0.5) * 3; vec4 p = vec4(position.xyz / 20000.0, 1.0); vec3 n = aN.xyz; vO = p.xyz; vNo = n; vC = vec4(aC.rgb * 1.59375, aC.a * 255.0); vE = vec3(aE.xy / 255.0, aE.z); vF = aE.w; vUv = uv / 4096.0;
    vec4 a = uPm[k], b = uPm[k + 1], c = uPm[k + 2]; p = vec4(dot(a, p), dot(b, p), dot(c, p), 1.0); mat3 m = transpose(mat3(a.xyz, b.xyz, c.xyz));
    #ifdef FP
      vec3 v = vec3(dot(uW[0], p), dot(uW[1], p), dot(uW[2], p)); m = transpose(mat3(uW[0].xyz, uW[1].xyz, uW[2].xyz)) * m; float w = -v.z; gl_Position = vec4(v.x * uVm.x, v.y * uVm.y + uVm.z * w, -w + 0.8 * (w - 0.035), w); vV = v;
    #else
      #ifdef USE_INSTANCING
      p = instanceMatrix * p; m = mat3(instanceMatrix) * m;
      #endif
      vec4 v = viewMatrix * modelMatrix * p; vV = v.xyz; m = mat3(viewMatrix) * mat3(modelMatrix) * m; gl_Position = projectionMatrix * v;
    #endif
    vM = m; vN = normalize(m * n);
  }`;
export const FRAG = `
  uniform sampler2D uDet, uDec, uTC, uTN; uniform vec4 uRc[4]; uniform float uHas, uVar, uSunK; uniform vec3 uMz; uniform mat4 uCam; uniform vec3 uSun, uSunC, uA, uB, uFc; uniform float uT, uAb, uGa, uPw, uFl, uHot, uChg; uniform vec3 uAmb; uniform vec3 uFogC; uniform float uDens;
  varying vec2 vUv; varying vec3 vO; varying vec3 vNo; varying vec3 vN; varying vec3 vV; varying vec4 vC; varying vec3 vE; varying float vF; varying mat3 vM; ${PROBE_GLSL}
  float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); } float gn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(gh(i), gh(i + vec2(1, 0)), f.x), mix(gh(i + vec2(0, 1)), gh(i + vec2(1, 1)), f.x), f.y); }
  #ifdef CASE
  varying vec2 vH;
  #endif
  vec3 lin(vec3 c){ return pow(max(c, 0.0), vec3(2.2)); }
  vec3 soft(vec3 c){ c = pow(max(c, 0.0), vec3(1.0 / 2.2)); float m = max(c.r, max(c.g, c.b)); return m > 0.60 ? c * ((0.60 + 0.46 * (1.0 - exp(-(m - 0.60) / 0.52))) / m) : c; }
  void main(){
    float mt = floor(vC.a + 0.5); vec3 n = normalize(vN), e = normalize(-vV), col = vC.rgb, no = abs(vNo); vec2 q = no.x > no.y && no.x > no.z ? vO.zy : no.y > no.z ? vec2(vO.z, vO.x) : vO.xy; mat3 cam = mat3(uCam);
    float dcal = 0.0; vec4 dc = vec4(0.0); if (mt > 7.5){ dc = texture2D(uDec, vUv); dcal = 1.0; if (uHas < 0.5 || vF < 0.5){ if (dc.a < 0.5) discard; dcal = 2.0; } mt = 2.0; }
    if (mt > 3.5 && mt < 4.5){                                    // огни: общий или ячейка шкалы
      float on = 1.0; vec3 a = uA, b = uB; if (col.b < 0.25) on = smoothstep(col.g - 0.02, col.g + 0.02, uAb * 1.05); else if (col.b < 0.75){ on = smoothstep(col.g - 0.02, col.g + 0.02, uGa * 1.05); if (uHot > 0.5){ a = vec3(1.0, 0.75, 0.5); b = vec3(1.0, 0.16, 0.05); } }
      float f = (0.84 + 0.12 * sin(uT * 7.0 + vO.z * 60.0)) * (0.80 + 0.40 * gn(vec2(vO.z * 210.0 - uT * 1.6, (vO.x + vO.y) * 210.0 + uT * 0.7))), fr = pow(max(dot(n, e), 0.0), 0.7); vec3 c = mix(b * 0.10, mix(b, a, fr * 0.85) * f * (0.95 + 0.35 * uFl + 0.4 * uChg), on);
      #ifdef CASE
      c *= 0.05 + 0.95 * vH.x;
      #endif
      gl_FragColor = vec4(c, 1.0); return; }
    if (mt > 4.5 && mt < 5.5){                                    // колба: плазма течёт за стеклом
      float lv = col.b < 0.75 ? smoothstep(col.g - 0.05, col.g + 0.05, uGa * 1.08) : 1.0, pw = mix(0.12, 1.0, lv) * uPw
      #ifdef CASE
      * (0.07 + 0.93 * vH.x)
      #endif
      , fr = 1.0 - max(dot(n, e), 0.0); vec2 p = abs(vNo.z) > 0.72 ? vO.xy * 95.0 : vec2(vO.z * 42.0 + (vNo.x + vO.y * 20.0), atan(vNo.y, vNo.x) * 1.6 + vO.y * 30.0); float a = gn(p * 1.3 + vec2(-uT * 3.1, uT * 0.7)) * 0.6 + gn(p * 3.1 + vec2(-uT * 6.0, -uT * 1.3)) * 0.4, v = pow(1.0 - abs(a * 2.0 - 1.0), 3.5);
      vec3 c = uB * (0.10 + 0.55 * a) * pw + uA * (v * 0.95 + pow(max(dot(n, e), 0.0), 3.0) * 0.42) * pw; vec3 w = cam * n, r = reflect(-(cam * e), w); c += city(r, 0.02) * (0.06 + 0.80 * pow(fr, 4.0)); c += uB * pow(fr, 2.0) * 0.35 * pw; gl_FragColor = vec4(c, 1.0); return; }
    vec4 d = texture2D(uDet, q * 3.9), d2 = texture2D(uDet, q * 1.07 + 0.37); vec3 base; float metal, rough, ao = vE.y, gm0 = d2.a;
    if (uHas > 0.5 && vF > 0.5){                                  // свой рисунок модели
      int k = int(vF + 0.5) - 1; vec4 R = k == 0 ? uRc[0] : k == 1 ? uRc[1] : k == 2 ? uRc[2] : uRc[3]; vec3 O = vO, u = k == 2 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0), v = k == 1 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0);
      if (k > 2){ float an = float(k - 3) * 1.0471976, cs = cos(an), sn = sin(an); O.y = cs * vO.y - sn * vO.x; v = vec3(-sn, cs, 0.0); }      // вращающиеся стволы: рисунок один, повторён по кругу
      vec2 p = k == 1 ? O.zx : k == 2 ? O.xy : O.zy, t = p * R.xz + R.yw; vec4 tc = texture2D(uTC, t), tn = texture2D(uTN, t); vec2 s = (tn.rg - 0.50196) * 2.0;
      n = normalize(n + (vM * u) * s.x + (vM * v) * s.y); base = tc.rgb; metal = tc.a; ao = min(tn.b, mix(1.0, ao, 0.35)); rough = tn.a; }
    else {
      float sc = d.b, gm = d2.a; vec3 fin = uVar < 0.5 ? vec3(0.375, 0.400, 0.445) : uVar < 1.5 ? vec3(0.455, 0.385, 0.300) : vec3(0.270, 0.262, 0.305), un = no.x > no.y && no.x > no.z ? vec3(0.0, 0.0, 1.0) : no.y > no.z ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0), vn = no.x > no.y && no.x > no.z ? vec3(0.0, 1.0, 0.0) : no.y > no.z ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0); vec2 s = (d.rg - 0.50196) * 2.0; n = normalize(n + ((vM * un) * s.x + (vM * vn) * s.y) * 0.45); metal = 0.85; rough = 0.40 + 0.20 * gm;
      if (mt < 0.5) base = fin; else if (mt < 1.5 || mt > 6.5){ base = vec3(0.72, 0.72, 0.735); rough = 0.24 + 0.18 * gm; metal = 1.0; } else if (mt < 2.5){ base = vec3(0.56, 0.062, 0.045); metal = 0.0; rough = 0.30 + 0.14 * gm; } else if (mt < 3.5){ base = vec3(0.175, 0.170, 0.172); metal = 0.0; rough = 0.74; } else { base = vec3(0.86, 0.62, 0.31); rough = 0.26 + 0.20 * gm; metal = 1.0;
      #ifdef CASE
      base = vec3(0.80, 0.66, 0.40); rough = 0.16 + 0.22 * gm;
      #endif
      }
      bool rub = mt > 2.5 && mt < 3.5; base *= clamp(col, 0.0, 1.25) * (0.74 + 0.40 * gm) * (0.92 + 0.16 * d.a); if (uVar > 1.5 && mt < 0.5) base *= vec3(1.0) + (gm - 0.5) * vec3(0.30, -0.10, 0.45);
      float ed = clamp(vE.x * smoothstep(0.38, 0.62, d.a * 0.6 + gm * 0.5) * 0.7 + smoothstep(0.22, 0.75, sc) * 0.75, 0.0, 1.0) * (rub ? 0.12 : 1.0); base = mix(base, uVar > 0.5 && uVar < 1.5 ? vec3(0.80, 0.68, 0.50) : vec3(0.70, 0.70, 0.72), ed); metal = mix(metal, 1.0, ed); rough = mix(rough, 0.27, ed);
      float gr = clamp(smoothstep(0.70, 0.25, ao + (d.a - 0.5) * 0.30) + smoothstep(0.62, 0.88, gm) * 0.45, 0.0, 1.0); base = mix(base, vec3(0.105, 0.085, 0.070), gr * 0.72); metal *= 1.0 - gr * 0.7; rough = mix(rough, 0.86, gr * 0.7); }
    #ifdef DRUM
    if (metal < 0.5 && base.r > base.g * 2.0){ base *= vec3(0.60, 0.52, 0.50) * (0.80 + 0.35 * d2.a); rough = min(1.0, rough + 0.16); } { float ds = smoothstep(0.30, 0.0, vO.y) * 0.5 + smoothstep(0.55, 0.85, d2.a) * 0.45; base = mix(base, vec3(0.16, 0.10, 0.065), clamp(ds, 0.0, 0.7)); rough = mix(rough, 0.9, ds * 0.7); }
    #endif
    #ifdef HULL
    base = mix(base * 0.30, vec3(0.045, 0.040, 0.038), 0.45 + 0.45 * smoothstep(-0.2, 0.6, vO.z) * d.a); rough = 0.85; metal *= 0.4;
    #endif
    if (dcal > 0.5){ float k = dcal > 1.5 ? 1.0 : smoothstep(0.30, 0.62, dc.a + (d.a - 0.5) * 0.30) * 0.94; if (dcal > 1.5) n = normalize(vN); base = mix(base, dc.rgb * col * (0.84 + 0.22 * d.a), k); metal *= 1.0 - k; rough = mix(rough, 0.50, k); }      // наклейка: краска поверх той же поверхности
    vec3 w = normalize(cam * n), ew = cam * e, r = reflect(-ew, w); float nv = clamp(dot(w, ew), 0.001, 1.0), nl = max(dot(w, uSun), 0.0); rough = clamp(rough, 0.10, 1.0);
    vec3 al = lin(base), F0 = mix(vec3(0.045), al, metal), dif = al * (1.0 - metal);
    vec3 irr = lin(cityDif(w)) * 1.35 + lin(vec3(0.24, 0.25, 0.29)) + lin(uAmb) * 1.2;
    vec4 q4 = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04); float a4 = min(q4.x * q4.x, exp2(-9.28 * nv)) * q4.x + q4.y; vec2 AB = vec2(-1.04, 1.04) * a4 + q4.zw; float so = clamp(pow(nv + ao, exp2(-16.0 * rough - 1.0)) - 1.0 + ao, 0.0, 1.0);
    vec3 L = dif * irr * ao * 2.2 + (lin(city(r, rough)) * 2.6 + lin(uAmb) * 0.6) * (F0 * AB.x + AB.y) * so;
    vec3 h = normalize(ew + uSun); float a2 = rough * rough; a2 *= a2; float nh = max(dot(w, h), 0.0), D = a2 / (3.1416 * pow(nh * nh * (a2 - 1.0) + 1.0, 2.0)), Vv = 0.5 / (nl * sqrt(nv * nv * (1.0 - a2) + a2) + nv * sqrt(nl * nl * (1.0 - a2) + a2) + 1e-4); vec3 F = F0 + (1.0 - F0) * pow(1.0 - max(dot(h, ew), 0.0), 5.0); vec3 S = lin(uSunC) * 2.6 *
    #ifdef DRUM
    vH.y
    #else
    uSunK
    #endif
    * mix(0.35, 1.0, ao);
    L += (dif + min(D * Vv, 14.0) * F * 0.8) * nl * S;
    { vec3 lp = uMz - vO; float dd = length(lp), fa = 1.0 / (1.0 + dd * dd * 90.0), ln = max(dot(normalize(n), normalize(vM * lp)), 0.0) * 0.75 + 0.25; vec3 fc = lin(uFc) * (uFl * 9.0 + uChg * 2.2 * (0.6 + 0.4 * sin(uT * 23.0))) * fa * ln * ao; L += fc * (dif * 1.0 + F0 * 0.7 + 0.015); }      // вспышка у дула и накопленный заряд освещают само оружие
    #ifdef CASE
    if (mt > 6.5) L += vec3(1.0, 0.20, 0.03) * vH.x * vH.x * 2.4 * (0.5 + 0.5 * gm0);      // горячая латунь остывает
    #endif
    #ifdef DRUM
    L += vec3(1.0, 0.16, 0.02) * vH.x * (0.10 + 0.30 * d.a);      // вот-вот рванёт
    #endif
    vec3 c = soft(L * 2.35);
    #ifndef FP
      float dd = length(vV) * uDens; c = mix(uFogC, c, exp(-dd * dd)); c += uB * uChg * vE.x * 0.8;
    #endif
    gl_FragColor = vec4(c, 1.0);
  }`;
const pic = url => new Promise((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('не открылась картинка ' + url)); i.src = url; });
const pix = (im, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', {willReadFrequently: true}); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
const dataTex = (a, w, h) => { const t = new THREE.DataTexture(a, w, h, THREE.RGBAFormat, THREE.UnsignedByteType); t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.needsUpdate = true; t.onUpdate = () => { t.image.data = null; t.onUpdate = null; }; return t; };
/** Рисунок модели: цвет — картинка, остальное (металл, наклон по двум осям, тень, шероховатость) — пять серых полос одна под другой. half — вдвое мельче (телефон). */
export async function loadSkin(name, half){
  const [a, b] = await Promise.all([pic('models/guns/' + name + '-c.webp'), pic('models/guns/' + name + '-n.webp')]), k = half ? 2 : 1, w = a.width / k | 0, h = a.height / k | 0, c = pix(a, w, h), g = pix(b, w, h * 5), n = new Uint8Array(w * h * 4), m = w * h * 4, C = new Uint8Array(c.buffer);
  for (let i = 0; i < m; i += 4){ C[i + 3] = g[i]; n[i] = g[m + i]; n[i + 1] = g[m * 2 + i]; n[i + 2] = g[m * 3 + i]; n[i + 3] = g[m * 4 + i]; } return {c: dataTex(C, w, h), n: dataTex(n, w, h)};
}
