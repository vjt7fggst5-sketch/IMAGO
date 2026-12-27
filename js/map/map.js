
// Карта «Площадь Ковчега»: облёт с подписями зон, прогулка с тем же управлением, что в игре, карта сверху.
// Геометрия и свет карты — те же данные, что в Unity (Resources/Arena), Агнцы ходят той же походкой.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {makeBatches, ORG_GLSL} from './batch.js';
import {parseMesh, inflate, SKY, NEAR, FAR, CUT, GLOSS} from './arena-load.js';
import {SKY_VERT, SKY_FRAG, FOG_GLSL, smogData} from './sky.js';
import {makeLive, makePost, LIVE_GLSL} from './glow.js';
import {makeWindows} from './windows.js';
import {makeClear, parseGlass} from './clear.js';
import {makeFrac, loadFrac} from './frac.js';
import {parseFrac, makeSets} from '../game/shatter.js';
import {makeTv, parseTv, loadTvPic} from './tv.js';
import {makeGloss} from './gloss.js';
import {makeCarView} from './cars.js';
import {parseHang, freshCar, carBoxes} from './hang.js';
import {loadProbes, probeTick} from './probes.js';
import {makeSun, SHADOW_GLSL} from './sunshade.js';
import {GFX, GUARD, FRAME_MEM, makeHold, lighten} from '../game/gfx.js';
import {makeBeams} from './beam.js';
import {makeAsh} from './ash.js';
import {K, makeWorld, newState, step} from './phys.js';
import {fetchBuffer, parseGLB} from '../shared.js';
import {createHeroView} from './hero-view.js';
import {makeFires} from './flame.js';
import {makeShield} from './shield.js';
import {makePads, noSelect} from './pads.js';
import {parseSeen} from './seen.js';
import {LANG} from '../lang.js';
const EN = LANG === 'en' ? '_en' : '';      // вывески и флаги города — на языке игры

// Зерно поверхности: мелкий шум, поры и царапины (R — крупнее, G — мельче). Бесшовное, рисуется при загрузке.
function grainTex(n = 256){
  const d = new Uint8Array(n * n * 4), A = new Float32Array(n * n), B = new Float32Array(n * n); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const add = (F, per, amp) => { const g = new Float32Array(per * per); for (let i = 0; i < g.length; i++) g[i] = r(); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++){ const u = x / n * per, v = y / n * per, a = u | 0, b = v | 0, p = u - a, q = v - b, e = (a + 1) % per, f = (b + 1) % per; F[y * n + x] += amp * ((g[b * per + a] * (1 - p) + g[b * per + e] * p) * (1 - q) + (g[f * per + a] * (1 - p) + g[f * per + e] * p) * q); } };
  add(A, 16, 0.25); add(A, 64, 0.35); add(A, 128, 0.4); add(B, 64, 0.4); add(B, 256, 0.6);
  for (let k = 0; k < 420; k++){ const x = r() * n | 0, y = r() * n | 0, R = 1 + r() * r() * 3.2, m = Math.ceil(R); for (let j = -m; j <= m; j++) for (let i = -m; i <= m; i++) if (i * i + j * j < R * R) A[((y + j + n) % n) * n + (x + i + n) % n] -= 0.32; }
  for (let k = 0; k < 90; k++){ let x = r() * n, y = r() * n; const a = r() * 6.28, l = 8 + r() * 46, w = r() < 0.5 ? 0.28 : -0.26; for (let i = 0; i < l; i++){ A[((y | 0) % n + n) % n * n + ((x | 0) % n + n) % n] += w; x += Math.cos(a); y += Math.sin(a); } }
  for (let i = 0; i < n * n; i++){ d[i * 4] = Math.max(0, Math.min(255, A[i] * 255)); d[i * 4 + 1] = Math.max(0, Math.min(255, B[i] * 255)); d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat); t.colorSpace = THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
function loadTex(url, max){
  return new Promise((ok, bad) => {
    const img = new Image();
    img.onload = () => {
      let src = img;
      if (max && Math.max(img.width, img.height) > max) {               // старый телефон не принимает такую большую картинку — уменьшаем
        const k = max / Math.max(img.width, img.height), cv = document.createElement('canvas'); cv.width = img.width * k; cv.height = img.height * k; cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); src = cv;
      }
      const t = new THREE.Texture(src);
      t.colorSpace = THREE.NoColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8;      // без этого пол под ногами мылится: смотрим на него почти вдоль
      t.needsUpdate = true; ok(t);
    };
    img.onerror = () => bad(new Error('не открылась текстура ' + url));
    img.src = url;
  });
}
function glowTex(stops){
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; return t;
}

// root — экран карты; элементы ищутся внутри него по data-m; onProgress(0..1) — загрузка
export async function createMap(root, onProgress){
  const $ = id => root.querySelector('[data-m="' + id + '"]');
  const canvas = $('c'), stage = $('stage');
  let started = false, running = false, rafId = 0;
  const prog = {mesh: 0, rest: 0};
  const report = () => onProgress && onProgress(prog.mesh * 0.8 + prog.rest * 0.2);
  const [meshBuf, boxBuf, META] = await Promise.all([
    fetchBuffer('arena/mesh.bin', k => { prog.mesh = k; report(); }),
    fetchBuffer('arena/boxes.bin'),
    fetch('arena/meta.json').then(r => { if (!r.ok) throw new Error('не загрузилась карта (meta)'); return r.json(); })]);
  // все цвета и текстуры карты идут «как есть», как в игре: текстуры без перевода цвета, вывод линейный,
  // а цвета эффектов задаём прямо в рабочем пространстве (общий ColorManagement не трогаем — им пользуется бестиарий)
  const raw = hex => new THREE.Color().setHex(hex, THREE.LinearSRGBColorSpace);
  let renderer; GUARD.arm();
  try { renderer = new THREE.WebGLRenderer({canvas, antialias: false, powerPreference: 'high-performance'}); }
  catch (e) { throw new Error('в этом браузере не включился WebGL'); }
  const fail = e => console.warn(e);
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  // если на каком-то телефоне шейдер не соберётся — покажем причину текстом, а не пустой экран
  try { renderer.debug.onShaderError = (gl, program) => fail(new Error('шейдер не собрался: ' + String(gl.getProgramInfoLog(program) || '').slice(0, 220))); } catch (_){}
  renderer.setClearColor(new THREE.Color(SKY.fog[0], SKY.fog[1], SKY.fog[2]), 1);
  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(new THREE.Color(SKY.fog[0], SKY.fog[1], SKY.fog[2]), SKY.density);     // для Агнцев, огня и пепла; у мира туман свой, в шейдере
  const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 1500);
  camera.rotation.order = 'YXZ';

  const [atlas, emis] = await Promise.all([loadTex(`arena/atlas${EN}.webp`, renderer.capabilities.maxTextureSize), loadTex(`arena/emis${EN}.png`, renderer.capabilities.maxTextureSize)]);
  prog.rest = 1; report();

  // ---- мир: свет запечён в вершины, свечение из отдельной маски, туман как в игре ----
  canvas.addEventListener('webglcontextrestored', () => location.reload());     // телефон отобрал видеопамять (долго был свёрнут) — карту проще загрузить заново
  const uSnap = {value: new THREE.Vector2(0, 0)}, uTime = {value: 0};
  const smog = new THREE.DataTexture(smogData(256), 256, 256, THREE.RGBAFormat); smog.colorSpace = THREE.NoColorSpace; smog.wrapS = smog.wrapT = THREE.RepeatWrapping; smog.magFilter = THREE.LinearFilter; smog.minFilter = THREE.LinearMipmapLinearFilter; smog.generateMipmaps = true; smog.needsUpdate = true;
  const uSmog = {value: smog};                                         // клубы смога (sky.js)
  const slow = matchMedia('(pointer: coarse)').matches, live = makeLive(slow ? 5 : 8), uGrain = {value: grainTex()}, uGrainK = {value: 1}, city = [];      // свет боя (glow.js); зерно — мелкий рисунок поверхности вблизи
  const sunMap = makeSun(renderer, new THREE.Vector3(SKY.toSun[0], SKY.toSun[1], -SKY.toSun[2]), city);      // тени врагов и лучи (sunshade.js)
  const worldMat = new THREE.ShaderMaterial({
    uniforms: {map: {value: atlas}, emis: {value: emis}, uEmis: {value: SKY.emission}, uFogC: {value: new THREE.Vector3(SKY.fog[0], SKY.fog[1], SKY.fog[2])}, uDens: {value: SKY.density}, uSnap, uTime, uSmog, uGrain, uGrainK, uWet: {value: 1}, ...live.U, ...sunMap.U,
               uSun: {value: new THREE.Vector3(SKY.toSun[0], SKY.toSun[1], -SKY.toSun[2]).normalize()}, uSunC: {value: new THREE.Vector3(SKY.sun[0], SKY.sun[1], SKY.sun[2])}},
    vertexShader: `
      attribute vec4 light; attribute vec4 place; ${ORG_GLSL}
      uniform vec2 uSnap;
      varying vec2 vUv; varying vec3 vL; varying float vD; varying vec3 vW; varying float vA;
      void main(){
        vUv = uv; vL = light.rgb * 2.0; vA = light.a;
        vW = fromEye(place, cameraPosition);
        vec4 mv = vec4(mat3(viewMatrix) * vW, 1.0);
        vD = length(mv.xyz);
        vec4 p = projectionMatrix * mv;
        if (uSnap.x > 0.0 && p.w > 0.0) { p.xy = floor(p.xy / p.w * uSnap + 0.5) / uSnap * p.w; }
        gl_Position = p;
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform sampler2D emis; uniform float uEmis; uniform vec3 uFogC; uniform float uDens; uniform vec3 uSun; uniform vec3 uSunC; uniform float uTime; uniform sampler2D uSmog;
      varying vec2 vUv; varying vec3 vL; varying float vD; varying vec3 vW; varying float vA; uniform sampler2D uGrain; uniform float uGrainK; uniform float uWet;
      ${FOG_GLSL} ${LIVE_GLSL} ${SHADOW_GLSL}
      void main(){
        vec3 t = texture2D(map, vUv).rgb, n = normalize(cross(dFdx(vW), dFdy(vW))), p = vW + cameraPosition; if (dot(n, vW) > 0.0) n = -n; float refl = 0.0;
        vec4 em = texture2D(emis, vUv); float e = em.r, on = vA > 0.9 ? 1.0 : vA < 0.1 ? 0.0 : step(0.45, fract(sin(floor(uTime * 24.0) + floor(p.x * 0.5) + floor(p.z * 0.5)) * 43.7));      // разбитая лампа: мигает и гаснет
        #ifdef CUT
        if (em.g > 0.62) discard;                                       // дыра в решётке; издали она сама закрывается
        #endif
        if (vD < 15.0 && e < 0.2){                                      // вблизи — зерно, царапины и поры: размер в метрах, а не в точках рисунка
          vec3 a = abs(n); vec2 q = a.y > a.x && a.y > a.z ? p.xz : a.x > a.z ? p.zy : p.xy; float g = texture2D(uGrain, q * 0.83).r * 0.55 + texture2D(uGrain, q.yx * 2.9).g * 0.45; t *= 1.0 + (g - 0.5) * 0.85 * uGrainK * smoothstep(15.0, 2.5, vD);
        }
        vec3 lv = live(vW, n) * 1.25, lt = vL + lv; float nl = dot(n, uSun);
        if (uShK.y > 0.5 && vD < 90.0){                      // тень живых — только там, куда солнце и правда светит; остаётся свет неба
          vec3 k = vec3(1.0); float lit = smoothstep(0.02, 0.14, nl) * smoothstep(0.16, 0.42, max(vL.r, max(vL.g, vL.b))); if (lit > 0.0){ float sh = shLive(vW, 0.0); if (sh < 0.999) k = mix(k, pow(vec3(0.27, 0.32, 0.43), vec3(uShN.y)), (1.0 - sh) * lit * shCity(vW + n * 0.14)); }
          if (n.y > 0.4) k *= shFeet(vW); lt = vL * k + lv * (0.55 + 0.45 * k); }
        if (n.y > 0.94 && vUv.y > 0.9 && vUv.x < 0.375){                 // асфальт: сырой после дождя, в низинах лужи
          float w = texture2D(uSmog, p.xz / 23.0).r * 0.72 + texture2D(uSmog, p.zx / 7.3 + 0.37).g * 0.28, k = smoothstep(0.535, 0.605, w), damp = smoothstep(0.40, 0.56, w), f = 1.0 - max(-vW.y, 0.0) / max(vD, 0.01);
          t *= 1.32 * mix(1.0, 0.80, damp) * mix(1.0, 0.62, k); refl = (k * (0.42 + 0.58 * f * f) + (1.0 - k) * damp * 0.22 * f * f * f) * smoothstep(75.0, 30.0, vD) * mix(0.30, 1.0, smoothstep(0.12, 0.36, max(vL.r, max(vL.g, vL.b))));      // под мостом неба не видно — отражать почти нечего
        }
        if (vA < 0.9 && e > 0.03){ float g = dot(t, vec3(0.33)), k = smoothstep(0.03, 0.25, e) * (1.0 - on); t = mix(t, mix(vec3(g), t, 0.22) * 0.30, k); lt = mix(lt, min(lt, vec3(0.62)), k); }      // погасшая вывеска: серые мёртвые трубки
        vec3 c = e > 0.965 ? t * vL * mix(0.085, 1.35, on) : t * (lt + e * uEmis * 1.25 * on);         // лампы светят своим цветом, окна и вывески — рисунком
        c = throughAir(c, vW, vD); if (e < 0.2) c = min(c, 1.0 + lv * 0.3); gl_FragColor = vec4(c, 1.0 - refl * 0.8 * uWet);
      }`
  });
  const cutMat = new THREE.ShaderMaterial({uniforms: worldMat.uniforms, vertexShader: worldMat.vertexShader, fragmentShader: worldMat.fragmentShader, defines: {CUT: 1}});
  const glossMat = makeGloss({FOG: FOG_GLSL, LIVE: LIVE_GLSL, SHADOW: SHADOW_GLSL, uniforms: worldMat.uniforms});      // краска и хром машин, корпус челнока, тёмные стёкла
  // машины, которые висят на стоянке и могут упасть (cars.js): своя сетка, не часть города
  const cars = await Promise.all([fetch('arena/cars.bin').then(r => { if (!r.ok) throw new Error('нет машин'); return r.arrayBuffer(); }).then(inflate), fetch('arena/hang.txt').then(r => { if (!r.ok) throw new Error('нет списка машин'); return r.text(); })]).then(([b, t]) => { const hang = parseHang(t); return {...makeCarView(scene, parseMesh(b).chunks, hang, {FOG: FOG_GLSL, LIVE: LIVE_GLSL, SHADOW: SHADOW_GLSL, uniforms: worldMat.uniforms}), hang}; }).catch(e => { console.warn('машины', e); return null; });
  // Куски карты: крупные формы видны всегда; мелочь (карнизы, болты, решётки) — только рядом, издалека вместо неё упрощённая замена.
  const {chunks} = parseMesh(await inflate(meshBuf));
  const cells = new Map(), town = makeBatches(scene, chunks.length, !!renderer.getContext().getExtension('WEBGL_multi_draw')); worldMat.uniforms.uOrg = glossMat.uniforms.uOrg = town.uOrg; sunMap.uOrg = town.uOrg;
  const seen = await fetch('arena/seen.bin').then(r => { if (!r.ok) throw new Error('нет списка видимого'); return r.arrayBuffer(); }).then(inflate).then(parseSeen).catch(e => { console.warn('видимость', e); return null; });      // что закрыто домами, не рисуем (seen.js)
  let quads = 0; const fixt = await fetch('arena/lights.bin').then(r => { if (!r.ok) throw new Error('нет списка ламп'); return r.arrayBuffer(); }).then(inflate).then(b => JSON.parse(new TextDecoder().decode(b))).catch(e => { console.warn('лампы', e); return []; }), litIn = new Set(fixt.flatMap(l => l.q.map(q => q[0]))), litAt = new Map(); let ci = -1;
  for (const ch of chunks){
    ci++; const mat = ch.flags & GLOSS ? glossMat : ch.flags & CUT ? cutMat : worldMat, shade = !(ch.flags & (CUT | 2 | (slow ? NEAR : FAR))), m = town.add(ch, ci, mat, ch.flags & 2 ? 'v' : ch.flags & NEAR ? 'n' : ch.flags & FAR ? 'f' : 'a', litIn.has(ci)); quads += ch.nQuads;
    if (litIn.has(ci)) litAt.set(ci, m); if (shade) city.push({lo: m.box.min, hi: m.box.max}); m.shade = shade;
    if (!(ch.flags & 2)){                                            // 2 — башни за краем карты: видны всегда
      const part = !!(ch.flags & (NEAR | FAR)), k = part ? ch.cell : ch.cell | 1 << 28; let c = cells.get(k); if (!c) cells.set(k, c = {box: new THREE.Box3(), near: [], far: [], part, item: seen ? seen.item(ch.cell, part) : -1, now: -1});
      c.box.union(m.box); (ch.flags & FAR ? c.far : c.near).push(m);
    }
  }
  town.build(); for (const b of town.packs) if (b.parts[0].shade) city.push({geo: b.mesh.geometry, n: b.mesh.geometry.userData.quads * 6});
  // окна с комнатами (windows.js): без них карта всё равно открывается
  const win = await Promise.all([makeWindows(scene, {FOG: FOG_GLSL, LIVE: LIVE_GLSL, half: slow, cells, uniforms: {uFogC: worldMat.uniforms.uFogC, uSun: worldMat.uniforms.uSun, uSunC: worldMat.uniforms.uSunC, uDens: worldMat.uniforms.uDens, uTime, uSmog, uGrain, uSnap, ...live.U}}), loadProbes(renderer)]).then(q => q[0]).catch(e => { console.warn('окна', e); return null; });
  // прозрачные стёкла: пустые этажи, Зал, машины, челнок (clear.js)
  const glass = await fetch('arena/glass.bin').then(r => { if (!r.ok) throw new Error('нет стёкол'); return r.arrayBuffer(); }).then(inflate).then(b => { const panes = parseGlass(b); return {...makeClear(scene, {FOG: FOG_GLSL, LIVE: LIVE_GLSL, panes, uniforms: {uFogC: worldMat.uniforms.uFogC, uSun: worldMat.uniforms.uSun, uSunC: worldMat.uniforms.uSunC, uDens: worldMat.uniforms.uDens, uTime, uSmog, uGrain, uSnap, ...live.U}}), panes}; }).catch(e => { console.warn('стёкла', e); return null; });
  // битое стекло: куски, трещины, острые края в рамах (frac.js)
  const frac = await Promise.all([fetch('arena/frac.bin').then(r => { if (!r.ok) throw new Error('нет узоров'); return r.arrayBuffer(); }), loadFrac()]).then(([b]) => { const pats = parseFrac(b), sets = makeSets(pats), u = worldMat.uniforms; return Object.assign(makeFrac(scene, {FOG: FOG_GLSL, LIVE: LIVE_GLSL, small: slow, sets, look: win ? win.look : null, uPan: win ? win.mat.uniforms.uPan : {value: null}, rooms: win ? win.panes.filter(p => p && p.st === 5 && Math.abs(p.c[0]) < 124 && Math.abs(p.c[2]) < 124) : [], clear: glass ? glass.panes.filter(p => p.st > 0) : [], uniforms: {uFogC: u.uFogC, uSun: u.uSun, uSunC: u.uSunC, uDens: u.uDens, uTime, uSmog, uGrain, uSnap, ...live.U}}), {pats}); }).catch(e => { console.warn('битое стекло', e); return null; });
  // телевизоры города: передачи, помехи, трещины (tv.js)
  const tv = await Promise.all([fetch('arena/tv.bin').then(r => { if (!r.ok) throw new Error('нет экранов'); return r.arrayBuffer(); }).then(inflate), loadTvPic(EN)]).then(([b, pic]) => { const u = worldMat.uniforms, tvs = parseTv(b); return {...makeTv(scene, {FOG: FOG_GLSL, LIVE: LIVE_GLSL, tvs, pic, uniforms: {uFogC: u.uFogC, uSun: u.uSun, uSunC: u.uSunC, uDens: u.uDens, uTime, uSmog, uGrain, uSnap, ...live.U}}), tvs}; }).catch(e => { console.warn('телевизоры', e); return null; });
  // прибор i: 1 — горит, 0,5 — мигает, 0 — погас. Меняем только его вершины в видеопамяти
  const lamp = (i, v) => { for (const [c, q1] of fixt[i].q){ const p = litAt.get(c); if (!p) continue; const a = p.light, q = p.q0 + q1; for (let k = 0; k < 4; k++) a.array[q * 16 + k * 4 + 3] = Math.round(v * 255); a.addUpdateRange ? a.addUpdateRange(q * 16, 16) : (a.updateRange.offset = 0, a.updateRange.count = -1); a.needsUpdate = true; } };
  let nearD = matchMedia('(pointer: coarse)').matches ? 36 : 60;
  let from = -1, hide = true;
  const lod = () => {
    const p = camera.position; let turn = false; from = seen && hide ? seen.from(p.x, p.y, -p.z) : -1;
    for (const c of cells.values()){ const go = !seen || seen.sees(from, c.item) ? !c.part || c.box.distanceToPoint(p) < nearD ? 1 : 2 : 0; if (go === c.now) continue; c.now = go; turn = true; for (const m of c.near) m.visible = go === 1; for (const m of c.far) m.visible = go === 2; }      // 0 — закрыт домами, 1 — подробно, 2 — замена
    if (turn && win) win.pack();
  };
  const cull = (cam = camera) => { town.cull(cam); if (glass) glass.cull(town.S, town.F); if (cars) cars.cull(cam, town.F, nearD, seesAt, uTime.value); };      // после того как камера встала на место кадра
  /** Видно ли то, что стоит в точке (игровые координаты): по участку, где оно стоит. */
  const seesAt = (x, z) => !seen || seen.sees(from, seen.at(x, z)); window.IMAGO_HIDE = v => { hide = v; };      // IMAGO_HIDE(false) — для проверки: рисовать всё

  // ---- небо: закат в смоге, облака плывут (sky.js) ----
  const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false,
    uniforms: {uSun: worldMat.uniforms.uSun, uFogC: {value: v3(SKY.fog)}, uSunC: {value: v3(SKY.sun)}, uTime, uDens: worldMat.uniforms.uDens, uSmog},
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

  // ---- огонь, дым, пепел, грави-лифты ----
  const smokeMap = glowTex([[0, 'rgba(255,255,255,.9)'], [0.5, 'rgba(255,255,255,.45)'], [1, 'rgba(255,255,255,0)']]);
  const fires = makeFires(META.fires || []); if (fires) scene.add(fires);        // костры в бочках (flame.js)
  const puffs = [];
  for (const m of META.smoke || []){
    for (let i = 0; i < 9; i++){
      const s = new THREE.Sprite(new THREE.SpriteMaterial({map: smokeMap, color: raw(0x2b2523), depthWrite: false, transparent: true, opacity: 0.4}));
      scene.add(s); puffs.push({s, x: m[0], y: m[1], z: -m[2], r: m[3] || 4, ph: i / 9, dx: Math.random() - 0.5, dz: Math.random() - 0.5});
    }
  }
  const beams = makeBeams(META.lifts || [], {uTime, uDens: worldMat.uniforms.uDens}); if (beams) scene.add(beams);      // столбы грави-лифтов (beam.js)
  const shield = makeShield(META.shield || []); if (shield) scene.add(shield);     // граница карты выше крыш
  const ash = makeAsh({uTime, uSun: worldMat.uniforms.uSun}); scene.add(ash);      // пепел, искры, пыль вокруг камеры (ash.js)
  function fx(t){
    const down = playing || fight && fight.on; uTime.value = t; ash.visible = down || camera.position.y < 60;
    if (fires) fires.material.uniforms.uTime.value = t;
    for (const p of puffs){
      const k = (t * 0.07 + p.ph) % 1, sc = p.r * (1.2 + 3.5 * k);
      p.s.position.set(p.x + p.dx * 3 + k * 26, p.y + k * 70, p.z + p.dz * 3 - k * 10);
      p.s.scale.set(sc, sc, 1); p.s.material.opacity = 0.42 * (1 - k) * Math.min(1, k * 8);
    }
    if (shield){ shield.visible = down; shield.material.uniforms.uTime.value = t; }
  }

  // ---- Агнцы: стоят, дышат и ходят по своим участкам той же походкой, что в игре ----
  let agnecTick = null; const herd = new THREE.Group(); scene.add(herd);
  (async () => {
    let gltf, src = null, map;
    try {
      gltf = await parseGLB(await fetchBuffer('models/agnec.glb'));
      gltf.scene.traverse(o => { if (o.isMesh && !src) src = o; });
      if (!src || !src.material || !src.material.map) return;
      map = src.material.map;
      map.colorSpace = THREE.NoColorSpace; map.magFilter = THREE.NearestFilter; map.minFilter = THREE.NearestFilter; map.generateMipmaps = false; map.needsUpdate = true;
    } catch (e) { console.warn('Агнцы не загрузились', e); return; }
    const agn = [];
    try {
      const [SkeletonUtils, anim] = await Promise.all([import('three/addons/utils/SkeletonUtils.js'), import('../anim/agnec-anim.js')]);
      const D = Math.PI / 180, eul = new THREE.Euler(0, 0, 0, 'XYZ'), v = new THREE.Vector3();
      const agMat = new THREE.MeshBasicMaterial({map, color: new THREE.Color(0.98, 0.88, 0.8)});
      for (const a of META.agnecs || []){
        const inst = SkeletonUtils.clone(gltf.scene), B = {};
        inst.traverse(o => { if (o.isBone) B[o.name] = o; if (o.isMesh){ o.material = agMat; o.frustumCulled = false; } });
        if (!B.Hips) throw new Error('в модели нет костей');
        const root = new THREE.Group(); root.add(inst);
        const patrol = a[5] === 'patrol' && a.length >= 10;
        root.scale.setScalar(a[4] / 3.03); root.rotation.y = Math.PI - a[3] * D;
        root.position.set(patrol ? a[6] : a[0], a[1], patrol ? -a[7] : -a[2]);
        herd.add(root);
        agn.push({root, B, rest: B.Hips.position.clone(), k: a[4] / 3.03, t: Math.random() * 6, tw: Math.random(), w: patrol ? 1 : 0, prevZ: {}, patrol,
                  pa: patrol ? [a[6], -a[7]] : null, pb: patrol ? [a[8], -a[9]] : null, toB: true, pause: 0});
      }
      const step1 = (g, dt) => {
        let walking = false;
        if (g.patrol){
          if (g.pause > 0) g.pause -= dt;
          else {
            walking = true;
            const tg = g.toB ? g.pb : g.pa, dx = tg[0] - g.root.position.x, dz = tg[1] - g.root.position.z;
            if (Math.hypot(dx, dz) < 0.6){ g.toB = !g.toB; if (Math.random() < 0.5) g.pause = 2.5; }
            else {
              let d = Math.atan2(dx, dz) - g.root.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d));
              g.root.rotation.y += Math.max(-50 * D, Math.min(50 * D, d * 1.5)) * dt;
            }
          }
        }
        g.w += ((walking ? 1 : 0) - g.w) * Math.min(1, dt * 3.5);
        g.t += dt; g.tw += dt * Math.min(1, g.w * 4 + (walking ? 1 : 0));
        const [PW, sw] = anim.walkPose(g.tw), [PI, si] = anim.idlePose(g.t), w = g.w;
        for (const name of anim.BONES){
          const p = PW[name], q = PI[name], b = g.B[name]; if (!b) continue;
          const x = (p ? p[0] : 0) * w + (q ? q[0] : 0) * (1 - w), y = (p ? p[1] : 0) * w + (q ? q[1] : 0) * (1 - w), z = (p ? p[2] : 0) * w + (q ? q[2] : 0) * (1 - w);
          eul.set(x * D, y * D, z * D, 'XYZ'); b.quaternion.setFromEuler(eul);
        }
        g.B.Hips.position.set(g.rest.x + sw * w + si * (1 - w), g.rest.y, g.rest.z);
        g.root.updateMatrixWorld(true);
        // самая низкая точка подошвы встаёт на пол; опорная стопа не скользит — тело идёт вперёд ровно на её ход назад
        let low = 1e9, key = null; const zz = {};
        for (const side of ['R', 'L']){
          anim.A.SOLE[side].forEach(([bone, pt], j) => {
            if (!g.B[bone]) return;
            v.set(pt[0], pt[1], pt[2]); g.B[bone].localToWorld(v); g.root.worldToLocal(v);
            const id = side + j; zz[id] = v.z;
            if (v.y < low){ low = v.y; key = id; }
          });
        }
        if (low < 1e8) g.B.Hips.position.y = g.rest.y - low;
        if (key !== null && key in g.prevZ){
          const dzl = zz[key] - g.prevZ[key];
          if (dzl < 0 && walking){ const adv = -dzl * w * g.k, th = g.root.rotation.y; g.root.position.x += Math.sin(th) * adv; g.root.position.z += Math.cos(th) * adv; }
        }
        Object.assign(g.prevZ, zz);
      };
      for (const g of agn) step1(g, 0.016);                 // пробный шаг: если что-то не так — уйдём на статуи
      agnecTick = dt => { for (const g of agn) step1(g, dt); };
      return;
    } catch (e) {
      console.warn('анимация Агнцев не включилась — ставлю неподвижных', e);
      for (const g of agn) herd.remove(g.root); agn.length = 0; agnecTick = null;
    }
    try {
      const mat = new THREE.ShaderMaterial({
        uniforms: {map: {value: map}, uLight: {value: new THREE.Vector3(0.98, 0.88, 0.8)}, uFogC: worldMat.uniforms.uFogC, uSun: worldMat.uniforms.uSun, uSunC: worldMat.uniforms.uSunC, uDens: worldMat.uniforms.uDens, uSnap, uTime, uSmog},
        vertexShader: `
          uniform vec2 uSnap;
          varying vec2 vUv; varying float vD; varying float vN; varying vec3 vW;
          void main(){
            vUv = uv;
            vN = 0.7 + 0.3 * normalize(mat3(modelMatrix) * normal).y;
            vW = (modelMatrix * vec4(position, 1.0)).xyz - cameraPosition;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vD = length(mv.xyz);
            vec4 p = projectionMatrix * mv;
            if (uSnap.x > 0.0 && p.w > 0.0) { p.xy = floor(p.xy / p.w * uSnap + 0.5) / uSnap * p.w; }
            gl_Position = p;
          }`,
        fragmentShader: `
          uniform sampler2D map; uniform vec3 uLight; uniform vec3 uFogC; uniform vec3 uSun; uniform vec3 uSunC; uniform float uDens; uniform float uTime; uniform sampler2D uSmog;
          varying vec2 vUv; varying float vD; varying float vN; varying vec3 vW;
          ${FOG_GLSL}
          void main(){
            vec3 c = texture2D(map, vUv).rgb * uLight * vN;
            gl_FragColor = vec4(throughAir(c, vW, vD), 1.0);
          }`
      });
      for (const a of META.agnecs || []){
        const m = new THREE.Mesh(src.geometry, mat);
        m.position.set(a[0], a[1], -a[2]); m.rotation.y = Math.PI - a[3] * Math.PI / 180; m.scale.setScalar(a[4] / 3.03);
        herd.add(m);
      }
    } catch (e) { console.warn('Агнцы не показаны', e); }
  })();

  // ---- герой от первого лица: руки, миниганы и своё тело (грузится в фоне, карта его не ждёт) ----
  let hero = null, fight = null;                            // fight — бой (js/game/play.js), грузится, когда нажали «В бой»
  createHeroView(scene, {uSun: worldMat.uniforms.uSun, uSunC: worldMat.uniforms.uSunC, uSnap, uAmb: live.uAmb})
    .then(h => { hero = h; if (playing || fight && fight.on) h.show(true); }).catch(e => console.warn('руки и тело героя не загрузились', e));

  // ---- обзор ----
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.minDistance = 2; controls.maxDistance = 420;
  controls.zoomSpeed = 1.2; controls.rotateSpeed = 0.7; controls.autoRotateSpeed = 0.7; controls.screenSpacePanning = true;
  let tween = null, retro = false, playing = false, time = 0;
  const views = META.views || [], tele = META.tele || [['Старт', ...(META.player || [0, 1, 0, 0])]];
  function goView(v, instant){
    const p1 = new THREE.Vector3(v[1], v[2], -v[3]), q1 = new THREE.Vector3(v[4], v[5], -v[6]);
    if (instant){ camera.position.copy(p1); controls.target.copy(q1); tween = null; }
    else tween = {t: 0, p0: camera.position.clone(), q0: controls.target.clone(), p1, q1};
  }

  // ---- игра от первого лица: тот же контроллер, что пойдёт в Unity ----
  const world = makeWorld(boxBuf, META.lifts || [], META.pads || []); if (cars) for (const h of cars.hang) carBoxes(world, freshCar(h));
  let S = null, pitch = 0, yaw = 0, roll = 0, fov = 88, dip = 0, eyeOff = K.EYE, stepLag = 0, kick = 0, shake = 0, lastTele = tele[0], jumpQ = false, dashQ = false;
  const keys = new Set(), stick = {x: 0, y: 0, id: -1}, look = {id: -1, x: 0, y: 0, t0: 0, moved: 0};
  const D2R = Math.PI / 180;
  function teleport(tp){
    lastTele = tp; S = newState(tp[1], tp[2] + 0.1, tp[3], (tp[4] || 0) * D2R);
    yaw = S.yaw; pitch = 0; eyeOff = K.EYE; stepLag = 0; dip = 0; kick = 0; shake = 0;
  }
  function chips(){
    const box = $('chips'); box.textContent = '';
    (playing ? tele : views).forEach(v => {
      const b = document.createElement('button'); b.textContent = v[0];
      b.addEventListener('click', () => { if (playing) teleport(v); else { setTour(false); goView(v); } });
      box.appendChild(b);
    });
  }
  let tipTimer = 0;
  function setPlay(on){
    playing = on; root.classList.toggle('playing', on);
    controls.enabled = !on; tween = null; if (hero) hero.show(on);
    if (on){ teleport(lastTele); camera.near = 0.15; $('tip').classList.remove('off'); clearTimeout(tipTimer); tipTimer = setTimeout(() => $('tip').classList.add('off'), 9000); }
    else {
      if (document.pointerLockElement === canvas && document.exitPointerLock) document.exitPointerLock();
      const fxd = Math.sin(yaw), fzd = Math.cos(yaw), px = S.p[0], py = S.p[1], pz = -S.p[2];
      camera.near = 0.3; camera.fov = 60; camera.rotation.set(0, 0, 0);
      camera.position.set(px - fxd * 16, py + 10, pz + fzd * 16); controls.target.set(px, py + 1.5, pz);
    }
    camera.updateProjectionMatrix(); chips();
  }
  /** Камера и руки по состоянию героя S. more — добавка тряски, gun — что делает оружие (hero-view.js), fall — 0…1 герой упал. */
  function feel(S, dt, mx, more = 0, gun = null, fall = 0){
    // ощущение как в Ultrakill: рывок толкает обзор, удар вниз трясёт, в подкате взгляд ниже
    const ev = S.events;
    if (ev.includes('dash') || ev.includes('dashjump')) kick = 1;
    else if (ev.includes('superjump')) kick = 0.8; else if (ev.includes('bounce')) kick = 0.7;
    if (ev.includes('slamland')){ dip = 0.45; shake = Math.min(1, shake + 0.25 + S.slamH * 0.02); }
    else if (ev.includes('land')) dip = Math.min(0.28, Math.max(0, -S.fallV - 6) * 0.014);     // приземление: камера чуть проседает
    dip += (0 - dip) * Math.min(1, dt * 9);
    kick = Math.max(0, kick - dt * 5); shake = Math.max(0, shake - dt * 3);
    stepLag = Math.max(-0.6, stepLag - S.stepUp); stepLag += (0 - stepLag) * Math.min(1, dt * 14);   // ступенька: камера догоняет плавно
    eyeOff += ((S.sliding ? K.EYE_SLIDE : K.EYE) - eyeOff) * Math.min(1, dt * 16);
    let wantRoll = -mx * 0.028;                                        // чуть в сторону шага
    if (S.clinging){ const side = Math.cos(yaw) * S.wnx - Math.sin(yaw) * S.wnz; wantRoll = -side * 0.12; }
    if (S.sliding) wantRoll += 0.044;
    roll += (wantRoll - roll) * Math.min(1, dt * 9);
    const wantFov = fovK + Math.min(14, Math.max(0, (Math.hypot(S.v[0], S.v[2]) - K.WALK) * 0.5)) + kick * 8;
    fov += (wantFov - fov) * Math.min(1, dt * 10);
    const zf = gun && gun.zoom > 0.002 ? 360 / Math.PI * Math.atan(Math.tan(fov * Math.PI / 360) * (1 - 0.42 * gun.zoom)) : fov;      // винтовка в замедлении приближает
    if (Math.abs(camera.fov - zf) > 0.05){ camera.fov = zf; camera.updateProjectionMatrix(); }
    camera.position.set(S.p[0], S.p[1] + eyeOff + stepLag - dip - fall * 1.15, -S.p[2]);
    const q = Math.max(shake, more), sk = q * q * 0.035 * shakeK, jr = () => (Math.random() - 0.5) * sk;
    camera.rotation.set(pitch + jr() + (gun ? gun.rise || 0 : 0), -yaw + jr(), roll + jr() * 0.5 + fall * 0.9);
    if (hero){ try { hero.update(dt, S, yaw, pitch, camera, gun); } catch (e) { console.warn(e); hero.show(false); hero = null; } }
  }
  function moveInput(){
    let mx = stick.x, mz = -stick.y;
    if (keys.has('KeyW') || keys.has('ArrowUp')) mz += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) mz -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    const ml = Math.hypot(mx, mz); if (ml > 1){ mx /= ml; mz /= ml; }
    const I = {mx, mz, yaw, jump: jumpQ, dash: dashQ, slide: keys.has('KeyC') || padHeld('slide')}; jumpQ = dashQ = false; return I;
  }
  function play(dt){
    const I = moveInput(), mx = I.mx;
    step(S, I, dt, world);
    if (S.dead) teleport(lastTele);
    feel(S, dt, mx, 0);
    for (let i = 0; i < 3; i++) stamBars[i].style.setProperty('--f', Math.max(0, Math.min(1, S.stamina - i)).toFixed(3));
    const left = (S.grounded ? 1 : 0) + S.airJumps;
    jumpDots.textContent = '●'.repeat(left) + '○'.repeat(Math.max(0, 3 - left));
    $('stat').textContent = Math.round(Math.hypot(S.v[0], S.v[2])) + ' м/с · высота ' + Math.round(S.p[1]) + ' м' +
      (S.sliding ? ' · подкат' : '') + (S.slam ? ' · удар вниз' : '') + (S.clinging ? ' · стена' : '') + (S.inLift ? ' · лифт' : '');
    if (touchy) pads.tick(S, dt);
  }
  // для проверки из консоли: где герой и что с ним
  window.IMAGO_HERO = () => S && {p: S.p.map(v => +v.toFixed(2)), v: S.v.map(v => +v.toFixed(2)), stamina: +S.stamina.toFixed(2), airJumps: S.airJumps, grounded: S.grounded, sliding: S.sliding, slam: S.slam, events: S.events.slice()};
  // полоски стамины: 3 деления, заливка — сколько набралось
  const stamBars = [0, 1, 2].map(() => { const i = document.createElement('i'); $('dots').appendChild(i); return i; });
  $('dots').classList.add('stam');
  const jumpDots = document.createElement('b'); jumpDots.className = 'jumps'; $('dots').appendChild(jumpDots);   // прыжки: тройной прыжок

  // управление: палец слева — идти, палец по экрану — смотреть; на компьютере WASD, пробел, Shift, C, мышь
  const stickEl = $('stick'), knob = $('knob');
  function stickMove(e){
    const r = stickEl.getBoundingClientRect(), R = r.width / 2 - 20;
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const l = Math.hypot(dx, dy); if (l > R){ dx *= R / l; dy *= R / l; }
    stick.x = dx / R; stick.y = dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`; pads.aim(stick.x, stick.y); stickEl.classList.add('on');
  }
  stickEl.addEventListener('pointerdown', e => { stick.id = e.pointerId; try { stickEl.setPointerCapture(e.pointerId); } catch (_){} stickMove(e); e.preventDefault(); });
  stickEl.addEventListener('pointermove', e => { if (e.pointerId === stick.id) stickMove(e); });
  const stickEnd = e => { if (e.pointerId === stick.id){ stick.id = -1; stick.x = stick.y = 0; knob.style.transform = ''; pads.aim(0, 0); stickEl.classList.remove('on'); } };
  stickEl.addEventListener('pointerup', stickEnd); stickEl.addEventListener('pointercancel', stickEnd);
  // кнопки действий: палец можно вести с кнопки на кнопку — с «Подката» на «Прыжок» = прыжок из подката
  // (подкат держится, пока палец на «Подкате» или пока он не отпущен после перехода с него)
  const acts = {jump: $('jump'), dash: $('dash'), slide: $('slide')}, pad = new Map();
  function actAt(x, y){
    for (const k in acts){
      const r = acts[k].getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2, rr = r.width / 2 + 10;
      if ((x - cx) ** 2 + (y - cy) ** 2 <= rr * rr) return k;
    }
    return null;
  }
  const touchy = matchMedia('(hover:none),(pointer:coarse)').matches, pads = makePads(root, acts, stickEl); noSelect(root, () => playing || !!(fight && fight.on));
  function padPaint(){ for (const k in acts) acts[k].classList.toggle('on', padHeld(k)); }
  function padHeld(k){
    for (const v of pad.values()) if (v.at === k || (k === 'slide' && v.slide)) return true;
    return false;
  }
  function padEnter(st, k){
    st.at = k;
    if (k === 'jump') jumpQ = true; else if (k === 'dash') dashQ = true; else if (k === 'slide') st.slide = true;
  }
  for (const k in acts){
    const b = acts[k];
    b.addEventListener('pointerdown', e => {
      e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (_){}
      const st = {at: null, slide: false}; pad.set(e.pointerId, st); padEnter(st, k); padPaint();
    });
    b.addEventListener('pointermove', e => {
      const st = pad.get(e.pointerId); if (!st) return;
      const at = actAt(e.clientX, e.clientY);
      if (at !== st.at){ if (at) padEnter(st, at); else st.at = null; padPaint(); }
    });
    const end = e => { if (pad.delete(e.pointerId)) padPaint(); };
    b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end);
  }
  canvas.addEventListener('pointerdown', e => {
    const inFight = fight && fight.on; if (inFight && fight.paused) return;
    if (!playing && !inFight){ if (controls.autoRotate) setTour(false); return; }
    if (e.pointerType === 'mouse' && canvas.requestPointerLock && document.pointerLockElement !== canvas){ try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_){} }
    if (look.id === -1){ look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; look.t0 = performance.now(); look.moved = 0; try { canvas.setPointerCapture(e.pointerId); } catch (_){} }
  });
  function turn(dx, dy, k){ if (fight && fight.on){ if (fight.paused) return; if (fight.wheel){ fight.wheelMove(dx, dy); return; } k *= fight.sens; } yaw += dx * k; pitch = Math.max(-1.45, Math.min(1.45, pitch - dy * k)); }
  canvas.addEventListener('pointermove', e => {
    if (!playing && !(fight && fight.on)) return;
    if (document.pointerLockElement === canvas){ turn(e.movementX || 0, e.movementY || 0, 0.0023); return; }
    if (e.pointerId !== look.id) return;
    look.moved += Math.abs(e.clientX - look.x) + Math.abs(e.clientY - look.y);
    turn(e.clientX - look.x, e.clientY - look.y, e.pointerType === 'mouse' ? 0.004 : 0.0055); look.x = e.clientX; look.y = e.clientY;
  });
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  const lookEnd = e => {
    if (e.pointerId !== look.id) return;
    look.id = -1;
    // короткое касание экрана без сдвига — тоже прыжок (удобно одним пальцем)
    if (playing && e.type === 'pointerup' && e.pointerType !== 'mouse' && !(fight && fight.on) && performance.now() - look.t0 < 230 && look.moved < 14) jumpQ = true;
  };
  canvas.addEventListener('pointerup', lookEnd); canvas.addEventListener('pointercancel', lookEnd);
  window.addEventListener('keydown', e => {
    if (!playing && !(fight && fight.on)) return;
    if (e.code === 'Space'){ if (!e.repeat) jumpQ = true; e.preventDefault(); }
    else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight'){ if (!e.repeat) dashQ = true; }
    else if (e.code === 'KeyR' && playing) teleport(lastTele);
    else if (e.code === 'KeyC'){ keys.add(e.code); e.preventDefault(); }
    else { keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); }
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); pad.clear(); padPaint(); });

  $('go').addEventListener('click', () => setPlay(true));
  $('back').addEventListener('click', () => setPlay(false));
  // облёт: камера сама кружит и раз в несколько секунд перелетает к следующей точке; касание экрана его выключает
  let tourT = 0, tourI = 1;
  function setTour(on){ controls.autoRotate = on; tourT = 0; $('spin').setAttribute('aria-pressed', String(on)); }
  $('spin').addEventListener('click', () => setTour(!controls.autoRotate));
  $('retro').addEventListener('click', () => { retro = !retro; $('retro').setAttribute('aria-pressed', String(retro)); canvas.classList.toggle('px', retro); resize(); });

  // подписи зон в режиме обзора: висят над местом, гаснут вблизи и вдали
  const ZONES = [['ПЛОЩАДЬ КОВЧЕГА', 0, 26, 0], ['СТАРТ', 0, 16, -106], ['РЯДЫ', -58, 26, -70], ['БАШНЯ A', -92, 92, -19], ['КАНЬОН', -92, 44, 0], ['БАШНЯ B', -92, 74, 19], ['МОНОРЕЛЬС', -22, 20, 42],
                 ['ЗАЛ СОВЕТА', -72, 30, 80], ['ДВОР', 70, 34, 84], ['КРАН', 100, 56, 64], ['ВОКЗАЛ', 84, 42, 40], ['УПАВШАЯ БАШНЯ', 82, 34, -8], ['МЕТРО', 42, 12, -64], ['НЕБЕСНАЯ ДОРОГА', -30, 106, 30], ['ЧЕЛНОК', 88, 14, -95], ['БЛОКПОСТ', -28, 18, 96], ['ПЕРЕУЛОК', -104, 24, 86], ['ПОДСТАНЦИЯ', -105, 20, -84], ['СКВЕР', 102, 12, -27]];
  const labBox = $('labels'), labV = new THREE.Vector3();
  const labs = ZONES.map(z => { const el = document.createElement('span'); el.textContent = z[0]; labBox.appendChild(el); return {el, x: z[1], y: z[2], z: -z[3]}; });
  function labelsTick(){
    const w = stage.clientWidth, h = stage.clientHeight;
    for (const L of labs){
      labV.set(L.x, L.y, L.z); const dist = labV.distanceTo(camera.position); labV.project(camera);
      const vis = labV.z > -1 && labV.z < 1 && Math.abs(labV.x) < 1.1 && Math.abs(labV.y) < 1.1;
      const op = vis ? Math.max(0, Math.min(1, (dist - 25) / 30)) * Math.max(0, Math.min(1, (420 - dist) / 120)) : 0;
      L.el.style.opacity = op.toFixed(2);
      if (op > 0) L.el.style.transform = `translate(-50%,-50%) translate(${((labV.x * 0.5 + 0.5) * w).toFixed(1)}px,${((-labV.y * 0.5 + 0.5) * h).toFixed(1)}px)`;
    }
  }

  // карта сверху: грузится при первом открытии, точка — где сейчас игрок (или куда смотрит камера обзора)
  const mapEl = $('map'), meEl = $('me'); let mapOn = false, mapHalf = 114, mapLoaded = false;
  function toggleMap(on){
    mapOn = on; mapEl.classList.toggle('on', on); $('mapb').setAttribute('aria-pressed', String(on));
    if (on && !mapLoaded){ mapLoaded = true; $('mapimg').src = 'arena/map.jpg'; mapHalf = 114; }
  }
  $('mapb').addEventListener('click', () => toggleMap(!mapOn));
  mapEl.addEventListener('click', () => toggleMap(false));
  function mapDot(){
    const f = fight && fight.on ? fight.G.hero.S : playing ? S : null, x = f ? f.p[0] : controls.target.x, z = f ? f.p[2] : -controls.target.z;
    meEl.style.left = Math.max(0, Math.min(100, (x + mapHalf) / (2 * mapHalf) * 100)) + '%';
    meEl.style.top = Math.max(0, Math.min(100, (mapHalf - z) / (2 * mapHalf) * 100)) + '%';
  }

  const post = makePost(renderer, worldMat.uniforms, uSmog, SHADOW_GLSL, FRAME_MEM);
  // ---- настройки графики (js/game/gfx.js): look — применить; hold — сам держит плавность, двигая чёткость картинки
  let look0 = {}, screenK = 1, capT = 0, fovK = 88, shakeK = 1; const gl = renderer.getContext(), aniExt = gl.getExtension('EXT_texture_filter_anisotropic'), aniMax = aniExt ? gl.getParameter(aniExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) : 1;
  function aniso(n){ for (const t of [atlas, emis]){ t.anisotropy = Math.min(n, aniMax); const w = renderer.properties.get(t).__webglTexture; if (w && aniExt){ renderer.state.bindTexture(gl.TEXTURE_2D, w); gl.texParameterf(gl.TEXTURE_2D, aniExt.TEXTURE_MAX_ANISOTROPY_EXT, Math.max(1, Math.min(n, aniMax))); } } }
  const hold = makeHold((scale, trim, cap) => {
    const q = lighten(GFX.now, trim), was = look0; look0 = q; capT = cap || q.fps ? 1000 / (cap || q.fps) : 0; const k = Math.max(0.5, Math.min(1, scale * 1.25)); if (k !== screenK){ screenK = k; resize(); } post.set({scale: scale / screenK, aa: q.aa, mirror: q.mirror, ao: q.ao, rays: q.rays, bloom: q.bloom, blur: q.blur, sharp: q.sharp + (scale < 0.75 ? 0.15 : 0), bright: q.bright, contrast: q.contrast, color: q.color, fx: q.fx, warp: q.warp});
    live.max = q.lamps; nearD = q.far; uGrainK.value = q.grain; fovK = q.fov; shakeK = q.shake; ash.geometry.setDrawRange(0, Math.round(ash.geometry.index.count / 6 * Math.min(1, q.ash / 2)) * 6); if (was.aniso !== q.aniso) aniso(q.aniso);
    if (started){ const c = q.shadow > 1 || q.rays ? slow ? 3072 : 4096 : 0; sunMap.setCity(c); sunMap.setLive(q.shadow > 1 ? q.shq : 0, q.shsoft, q.shdark, q.shfar); if (fight && fight.look) fight.look(q); }
  });
  const applyLook = () => { GUARD.arm(); hold.set(GFX.now); };
  function resize(){
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    const pr = retro ? Math.min(1, 300 / Math.min(w, h)) : (window.devicePixelRatio || 1) * screenK;
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (retro) uSnap.value.set(w * pr / 2, h * pr / 2); else uSnap.value.set(0, 0);
  }
  new ResizeObserver(resize).observe(stage); resize();

  chips(); goView(views[1] || views[0] || ['', 0, 30, -60, 0, 0, 0], true);
  applyLook(); let last = performance.now(), lit = false; const meter = {n: 0, t: 0, worst: 0, fps: 0, low: 0};
  function frame(now){
    rafId = running ? requestAnimationFrame(frame) : 0;
    if (!running) return; if (capT && now - last < capT - 2.5) return;                                     // просили меньше кадров — лишние пропускаем
    const raw = (now - last) / 1000;
    const dt = Math.min(0.05, Math.max(0.001, raw)); last = now; time += dt;
    if (started && !lit){ lit = true; applyLook(); }                       // карта уже в видеопамяти — можно снять её со стороны солнца
    if (started) GUARD.tick(raw); if (started && !retro && !window.__skipHold) hold.tick(raw); if (raw < 0.5){ meter.n++; meter.t += raw; if (raw > meter.worst) meter.worst = raw; if (meter.t >= 0.5){ meter.fps = meter.n / meter.t; meter.low = 1 / meter.worst; meter.n = meter.t = meter.worst = 0; if (fight && fight.meter) fight.meter(meter.fps, meter.low, post.size); } }
    if (fight && fight.on) fight.frame(dt);
    else if (playing) play(dt);
    else {
      if (tween){
        tween.t = Math.min(1, tween.t + dt / 1.1); const k = tween.t * tween.t * (3 - 2 * tween.t);
        camera.position.lerpVectors(tween.p0, tween.p1, k); controls.target.lerpVectors(tween.q0, tween.q1, k);
        if (tween.t >= 1) tween = null;
      }
      if (controls.autoRotate && views.length > 1){
        tourT += dt;
        if (tourT > 9){ tourT = 0; tourI = (tourI + 1) % views.length; if (views[tourI][0] === 'Сверху') tourI = (tourI + 1) % views.length; goView(views[tourI]); }
      }
      controls.update();
      labelsTick();
    }
    sky.position.copy(camera.position); sky.material.uniforms.uTime.value = time;
    fx(time);
    if (agnecTick && herd.visible){ try { agnecTick(dt); } catch (e) { console.warn(e); agnecTick = null; } }
    if (mapOn) mapDot();
    lod(); const px = 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, stage.clientHeight * renderer.getPixelRatio()); if (win) win.mat.uniforms.uPx.value = px; if (glass) glass.mat.uniforms.uPx.value = px; if (tv) tv.U.uPx.value = px; if (frac){ frac.U.uPx.value = px; if (!(fight && fight.on)) frac.tick([camera.position.x, camera.position.y, -camera.position.z], 0.016, uTime.value); } if (!(fight && fight.on)) probeTick([camera.position.x, camera.position.y, -camera.position.z], 0.016, null);
    if (!(fight && fight.on)) live.U.uLN.value = 0; camera.updateMatrixWorld(); cull(); sunMap.update(camera, !!(fight && fight.on && fight.shadows));
    if (!window.__skipRender) { post.render(scene, camera, time, fight && fight.on ? fight.fx : null); if (fight && fight.on) fight.overlay(); }                 // __skipRender — только для проверок
    started = true;
  }
  // ---- бой: враги, оружие, волны (js/game). Отдельная загрузка: кто пришёл просто посмотреть карту, лишнего не качает
  const uGame = {uSun: worldMat.uniforms.uSun, uSunC: worldMat.uniforms.uSunC, uFogC: worldMat.uniforms.uFogC, uDens: worldMat.uniforms.uDens, uSnap, uTime, uSmog, uGrain, ...live.U, ...sunMap.U, uAmb: live.uAmb};
  let fightP = null;
  function openFight(){
    if (playing) setPlay(false); setTour(false); if (mapOn) toggleMap(false); tween = null;
    if (!fightP) fightP = import('../game/play.js').then(m => m.createFight({
      root, canvas, scene, camera, renderer, world, live, post, win, glass, frac, tv, cars, seesAt, town, cull, lit: fixt, lamp, look: applyLook, sunMap, pads, get q(){ return look0; }, get hz(){ return hold.hz; }, META, U: uGame, feel, moveInput, turn, controls, herd,
      get hero(){ return hero; }, get yaw(){ return yaw; }, get pitch(){ return pitch; }, setLook(y, p){ yaw = y; pitch = p; },
      reset(){ pitch = 0; eyeOff = K.EYE; stepLag = dip = kick = shake = roll = 0; fov = fovK; camera.near = 0.12; },
      leave(){ camera.near = 0.3; camera.fov = 60; camera.updateProjectionMatrix(); camera.rotation.set(0, 0, 0); goView(views[1] || views[0], true); chips(); if (location.hash === '#fight') location.hash = 'map'; },
      paint(){ camera.updateMatrixWorld(); cull(); const q = look0.shq === undefined ? GFX.now : look0; if (!sunMap.liveOn && q.shadow > 1) sunMap.setLive(q.shq, q.shsoft, q.shdark, q.shfar); sunMap.update(camera, true); post.render(scene, camera, time, fight && fight.fx); },
      get size(){ return [stage.clientWidth, stage.clientHeight]; }})).then(f => { fight = f; return f; });
    return fightP.then(f => f.open()).catch(e => { fightP = null; throw e; });
  }
  $('fight').addEventListener('click', () => { location.hash = 'fight'; });
  return {
    fight: openFight, lost(){ GUARD.lost(); }, get fighting(){ return !!(fight && fight.on); }, leaveFight(){ if (fight && fight.on) fight.close(); },
    start(){ if (running) return; running = true; GUARD.back(); last = performance.now(); resize(); rafId = requestAnimationFrame(frame); },
    stop(){
      running = false; GUARD.off(); if (rafId) cancelAnimationFrame(rafId); rafId = 0;
      keys.clear(); stick.x = stick.y = 0; stick.id = -1; knob.style.transform = ''; pads.aim(0, 0); stickEl.classList.remove('on'); look.id = -1; pad.clear(); padPaint();
      if (playing) setPlay(false);
      if (fight && fight.on) fight.pause();
      setTour(false);
      if (mapOn) toggleMap(false);
    },
  };
}
