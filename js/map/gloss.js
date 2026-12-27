// Краска машин и челнока, хром, фары, пластик: гладкие нормали, отражение города, пыль и царапины. Дневной свет запечён в вершины, как у всей карты.
// Грани с признаком GLOSS (arena/kit.py) несут свои нормали и цвет краски без света: по их отношению видно, насколько место освещено.
import * as THREE from 'three';
import {PROBE_GLSL, probeU} from './probes.js';
import {ORG_GLSL} from './batch.js';
export const GL = {PAINT: 0, METAL: 1, DARK: 2, HULL: 3, LENS: 4, SEAT: 5, PANE: 6};
// Машина, которая умеет падать (js/map/cars.js): сетка в своих осях, uR и uP — поворот и место, uDa и uDb — вмятины, uLit — свет «на весу» переходит в свет «на земле»
const CAR_VERT = `
  attribute vec4 place, light, tint; attribute vec3 light2; attribute vec2 nrm; uniform vec2 uSnap; uniform vec4 uOrgL; uniform mat3 uR; uniform vec3 uP; uniform float uLit, uSide, uTurn; uniform vec3 uTop, uWall, uBelly; uniform vec4 uDa[4]; uniform vec4 uDb[4];
  varying vec2 vUv; varying vec3 vL; varying float vD; varying vec3 vW; varying vec3 vN; varying vec3 vT; flat varying float vM; varying vec3 vPl; varying vec3 vNl; varying float vCr;
  float fold(vec3 p){ return sin(p.x * 7.1 + sin(p.z * 5.3) * 1.7) * sin(p.y * 8.7 + p.z * 4.1) + 0.5 * sin(p.z * 13.0 + p.x * 9.0 + p.y * 5.0); }
  void main(){
    vUv = uv; vL = mix(light.rgb, light2, uLit) * 2.0; vT = tint.rgb * 2.0; vM = floor(tint.a * 255.0 + 0.5);
    vec3 n = vec3(nrm.x, 1.0 - abs(nrm.x) - abs(nrm.y), nrm.y); if (n.y < 0.0) n.xz = (1.0 - abs(n.zx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.z >= 0.0 ? 1.0 : -1.0); n = normalize(vec3(n.xy, -n.z));
    vec3 l = uOrgL.xyz + place.xyz * uOrgL.w, l0 = l; float cr = 0.0; vPl = l; vNl = n;
    for (int i = 0; i < 4; i++) if (uDb[i].w > 0.0){ vec3 q = l0 - uDa[i].xyz; float w = exp(-dot(q, q) / (uDa[i].w * uDa[i].w)); l += uDb[i].xyz * uDb[i].w * w * (1.0 + 0.34 * fold(l0 + float(i))); cr += w * uDb[i].w * 2.6; }
    vCr = min(1.0, cr); if (uSide * l0.x < -0.001) l = vec3(0.0, -400.0, 0.0);
    vN = uR * n; float ny = vN.y; vL = mix(vL, vT * mix(mix(uBelly, uWall, smoothstep(-0.9, 0.0, ny)), uTop, smoothstep(0.0, 0.9, ny)), uTurn);      // перевернулась: свет сверху теперь на днище
    vW = uR * l + (uP - cameraPosition); vec4 mv = vec4(mat3(viewMatrix) * vW, 1.0); vD = length(mv.xyz); vec4 p = projectionMatrix * mv;
    if (uSnap.x > 0.0 && p.w > 0.0) p.xy = floor(p.xy / p.w * uSnap + 0.5) / uSnap * p.w; gl_Position = p;
  }`;
const VERT = `
  attribute vec4 place; ${ORG_GLSL}
  attribute vec4 light; attribute vec2 nrm; attribute vec4 tint; uniform vec2 uSnap;
  varying vec2 vUv; varying vec3 vL; varying float vD; varying vec3 vW; varying vec3 vN; varying vec3 vT; flat varying float vM;
  void main(){
    vUv = uv; vL = light.rgb * 2.0; vT = tint.rgb * 2.0; vM = floor(tint.a * 255.0 + 0.5);
    vec3 n = vec3(nrm.x, 1.0 - abs(nrm.x) - abs(nrm.y), nrm.y); if (n.y < 0.0) n.xz = (1.0 - abs(n.zx)) * vec2(n.x >= 0.0 ? 1.0 : -1.0, n.z >= 0.0 ? 1.0 : -1.0); vN = normalize(vec3(n.xy, -n.z));
    vW = fromEye(place, cameraPosition); vec4 mv = vec4(mat3(viewMatrix) * vW, 1.0); vD = length(mv.xyz); vec4 p = projectionMatrix * mv;
    if (uSnap.x > 0.0 && p.w > 0.0) p.xy = floor(p.xy / p.w * uSnap + 0.5) / uSnap * p.w; gl_Position = p;
  }`;
const FRAG = (FOG, LIVE, SHADOW) => `
  #ifdef CAR
  varying vec3 vPl; varying vec3 vNl; varying float vCr;
  #endif
  uniform sampler2D map, uSmog, uGrain; uniform vec3 uFogC, uSun, uSunC; uniform float uDens, uTime;
  varying vec2 vUv; varying vec3 vL; varying float vD; varying vec3 vW; varying vec3 vN; varying vec3 vT; flat varying float vM;
  ${FOG} ${LIVE} ${SHADOW} ${PROBE_GLSL}
  void main(){
    vec3 e = -vW / vD, n = normalize(vN), g3 = normalize(cross(dFdx(vW), dFdy(vW))), p = vW + cameraPosition; if (dot(g3, e) < 0.0) g3 = -g3; if (dot(n, g3) < 0.0) n = g3;
    #ifdef CAR
    n = normalize(mix(n, g3, vCr)); p = vPl;      // смятый металл — гранями; грязь и царапины едут вместе с кузовом
    #endif
    float nv0 = dot(n, e); if (nv0 < 0.04) n = normalize(n + e * (0.04 - nv0));
    vec3 alb = max(vT, vec3(0.012)), Lg = vL / alb, tx = texture2D(map, vUv).rgb;                       // Lg — свет без краски
    // мелкий рисунок: пыль сверху, разводы по бокам, царапины вблизи
    vec3 nq = n;
    #ifdef CAR
    nq = normalize(vNl);
    #endif
    vec3 a = abs(nq); vec2 q = a.y > a.x && a.y > a.z ? p.xz : a.x > a.z ? p.zy : p.xy; float near = smoothstep(16.0, 3.0, vD), s1 = texture2D(uSmog, q * 0.31).r, s2 = texture2D(uSmog, q * vec2(0.9, 0.23) + 0.4).g, g1 = texture2D(uGrain, q * 0.83).r, g2 = texture2D(uGrain, q.yx * 2.9).g;
    float up = smoothstep(0.15, 0.95, nq.y), dust = clamp(up * (0.10 + 0.42 * smoothstep(0.34, 0.76, s1 * 0.75 + g1 * 0.25)) + (1.0 - up) * 0.34 * smoothstep(0.54, 0.88, s2 * 0.8 + g1 * 0.2), 0.0, 0.7); float fine = 1.0 + (g1 * 0.55 + g2 * 0.45 - 0.5) * 0.55 * near;
    vec3 lv = live(vW, n) * 1.25; float nl = dot(n, uSun), sunny = smoothstep(0.55, 0.95, max(Lg.r, max(Lg.g, Lg.b)));
    if (uShK.y > 0.5 && vD < 90.0){ vec3 k = vec3(1.0); if (nl > 0.02){ float sh = shLive(vW, 0.0); if (sh < 0.999) k = mix(k, pow(vec3(0.27, 0.32, 0.43), vec3(uShN.y)), (1.0 - sh) * smoothstep(0.02, 0.14, nl) * shCity(vW + n * 0.14) * smoothstep(0.16, 0.42, max(Lg.r, max(Lg.g, Lg.b)))); sunny *= sh; } Lg = Lg * k; }
    float lum = dot(Lg, vec3(0.33)), occ = smoothstep(0.03, 0.40, lum); vec3 lt = Lg + lv, r = reflect(-e, n); float nv = clamp(dot(n, e), 0.0, 1.0), fr = pow(1.0 - nv, 5.0), gs = max(dot(r, uSun), 0.0);
    vec3 c, sunCol = vec3(3.2, 1.9, 0.95) * sunny, dustC = vec3(0.36, 0.325, 0.28) * lt * (0.75 + 0.5 * g1);
    if (vM < 0.5){                                                   // краска: цвет, металлические чешуйки под лаком, лак с чистым отражением
      float chip = smoothstep(0.80, 0.84, texture2D(uGrain, q * 0.47 + 0.2).r * 0.6 + s2 * 0.4) * near;
      #ifdef CAR
      chip = max(chip, smoothstep(0.62, 0.70, texture2D(uGrain, q * 0.61 + 0.7).r * 0.55 + s2 * 0.45 + 0.35 * vCr - 0.12) * smoothstep(0.15, 0.6, vCr));      // на сгибах краска слезла
      #endif
      vec3 rf = city(r, 0.05 + dust * 0.45), fl = city(r, 0.50); rf = rf * rf * 1.25 + rf * 0.30;
      c = alb * lt * 0.70 * fine + alb * fl * occ * (0.95 + 0.5 * g2 * near); c = mix(c, vec3(0.20, 0.19, 0.185) * lt, chip * 0.8); c = mix(c, dustC, dust * 0.62);
      c += (rf * (0.13 + 0.87 * fr) * 2.1 * occ + sunCol * (pow(gs, 1100.0) * 2.2 + pow(gs, 60.0) * 0.10)) * (1.0 - dust * 0.75) * (1.0 - chip);
    } else if (vM < 1.5){                                            // металл
      float ro = 0.20 + dust * 0.30 + 0.14 * g2 * near; vec3 rf = city(r, ro); c = rf * alb * tx * 1.35 * occ + alb * tx * lt * 0.22 * fine + sunCol * alb * pow(gs, 90.0) * 0.55; c = mix(c, dustC, dust * 0.45);
    } else if (vM < 2.5){                                            // тёмный пластик и резина
      vec3 rf = city(r, 0.42); c = alb * tx * lt * fine + rf * (0.035 + 0.34 * fr) * occ + sunCol * pow(gs, 26.0) * 0.045; c = mix(c, dustC, dust * 0.38);
    } else if (vM < 3.5){                                            // обшивка челнока: полуматовая, с рисунком плит
      float ro = 0.22 + dust * 0.35; vec3 rf = city(r, ro); float soot = 1.0 - 0.17 * smoothstep(0.40, 0.80, s1 * 0.35 + s2 * 0.65) - 0.10 * smoothstep(0.5, 0.8, g1); vec3 al = alb * tx * soot; c = al * lt * fine * 0.92 + al * city(r, 0.60) * occ * 0.30; c = mix(c, dustC, dust * 0.34); c += (rf * (0.075 + 0.75 * fr) * 1.4 * occ + sunCol * pow(gs, 70.0) * 0.16) * (1.0 - dust * 0.6);
    } else if (vM < 4.5 || vM > 5.5){                                // стекло фар; глухое тёмное стекло и погасшие экраны
      vec3 rf = city(r, 0.03), v = refract(-e, n, 0.66); float rib = vM > 5.5 ? 0.0 : 0.5 + 0.5 * sin(dot(p, vec3(61.0, 9.0, 61.0)) + v.x * 9.0 + v.z * 9.0); rf = rf * rf * 1.3 + rf * 0.3; c = alb * (lt * (0.30 + 0.45 * rib) + city(v, 0.35) * 0.5 * occ) + rf * (0.07 + 0.93 * fr) * 1.9 * occ + sunCol * pow(gs, 500.0) * 1.6; c = mix(c, dustC, dust * 0.30);
    } else { c = alb * tx * (lt + 0.13) * mix(1.0, fine, 0.45) + city(r, 0.6) * (0.02 + 0.10 * fr) * occ; c = mix(c, dustC, up * dust * 0.5); }      // кожа, ткань, обивка
    c = throughAir(c, vW, vD); gl_FragColor = vec4(c, 1.0);
  }`;
/** o: {FOG, LIVE, SHADOW, uniforms} */
export function makeGloss(o){ return new THREE.ShaderMaterial({vertexShader: VERT, fragmentShader: FRAG(o.FOG, o.LIVE, o.SHADOW), uniforms: {...o.uniforms, ...probeU}}); }
/** Тот же материал для машины, которая падает. c: {org, uR, uP, uLit, uSide, uDa, uDb} — свои числа каждой. */
export function makeGlossCar(o, c){ return new THREE.ShaderMaterial({vertexShader: CAR_VERT, fragmentShader: FRAG(o.FOG, o.LIVE, o.SHADOW), defines: {CAR: 1}, uniforms: {...o.uniforms, ...probeU, ...c}}); }
