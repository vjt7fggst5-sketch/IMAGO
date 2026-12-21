
// Карта «Площадь Ковчега»: облёт с подписями зон, прогулка с тем же управлением, что в игре, карта сверху.
// Геометрия и свет карты — те же данные, что в Unity (Resources/Arena), Агнцы ходят той же походкой.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {parseMesh, SKY} from './arena-load.js';
import {K, makeWorld, newState, step} from './phys.js';
import {fetchBuffer, parseGLB} from '../shared.js';

function loadTex(url){
  return new Promise((ok, bad) => {
    const img = new Image();
    img.onload = () => {
      const t = new THREE.Texture(img);
      t.colorSpace = THREE.NoColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.generateMipmaps = true;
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
  let renderer;
  try { renderer = new THREE.WebGLRenderer({canvas, antialias: true, powerPreference: 'high-performance'}); }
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

  const [atlas, emis] = await Promise.all([loadTex('arena/atlas.png'), loadTex('arena/emis.png')]);
  prog.rest = 1; report();

  // ---- мир: свет запечён в вершины, свечение из отдельной маски, туман как в игре ----
  const uSnap = {value: new THREE.Vector2(0, 0)};
  const worldMat = new THREE.ShaderMaterial({
    uniforms: {map: {value: atlas}, emis: {value: emis}, uEmis: {value: SKY.emission}, uFog: {value: new THREE.Vector3(SKY.fog[0], SKY.fog[1], SKY.fog[2])}, uDens: {value: SKY.density}, uSnap},
    vertexShader: `
      attribute vec4 light;
      uniform vec2 uSnap;
      varying vec2 vUv; varying vec3 vL; varying float vD;
      void main(){
        vUv = uv; vL = light.rgb * 2.0;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vD = length(mv.xyz);
        vec4 p = projectionMatrix * mv;
        if (uSnap.x > 0.0 && p.w > 0.0) { p.xy = floor(p.xy / p.w * uSnap + 0.5) / uSnap * p.w; }
        gl_Position = p;
      }`,
    fragmentShader: `
      uniform sampler2D map; uniform sampler2D emis; uniform float uEmis; uniform vec3 uFog; uniform float uDens;
      varying vec2 vUv; varying vec3 vL; varying float vD;
      void main(){
        vec3 t = texture2D(map, vUv).rgb;
        float e = texture2D(emis, vUv).r;
        vec3 c = t * (vL + e * uEmis);
        float d = vD * uDens;
        gl_FragColor = vec4(mix(uFog, c, exp(-d * d)), 1.0);
      }`
  });
  const chunks = parseMesh(meshBuf);
  let quads = 0;
  for (const ch of chunks){
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(ch.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(ch.uv, 2));
    g.setAttribute('light', new THREE.BufferAttribute(ch.light, 4, true));
    g.setIndex(new THREE.BufferAttribute(ch.index, 1));
    g.computeBoundingSphere();
    scene.add(new THREE.Mesh(g, worldMat)); quads += ch.nQuads;
  }

  // ---- небо: та же формула, что в запекании ----
  const v3 = a => new THREE.Vector3(a[0], a[1], a[2]);
  // обломки орбитального кольца Ковчега: тонкая рваная дуга через всё небо
  const ringN = new THREE.Vector3(SKY.ringN[0], SKY.ringN[1], -SKY.ringN[2]).normalize();
  const ringU = new THREE.Vector3().crossVectors(ringN, new THREE.Vector3(0, 1, 0)).normalize(), ringV = new THREE.Vector3().crossVectors(ringN, ringU);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, depthTest: false,
    uniforms: {uSun: {value: new THREE.Vector3(SKY.toSun[0], SKY.toSun[1], -SKY.toSun[2])}, uHor: {value: v3(SKY.horizon)}, uMid: {value: v3(SKY.mid)}, uZen: {value: v3(SKY.zenith)}, uFogC: {value: v3(SKY.fog)}, uSunC: {value: v3(SKY.sun)}, uRingN: {value: ringN}, uRingU: {value: ringU}, uRingV: {value: ringV}},
    vertexShader: `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uSun; uniform vec3 uHor; uniform vec3 uMid; uniform vec3 uZen; uniform vec3 uFogC; uniform vec3 uSunC;
      uniform vec3 uRingN; uniform vec3 uRingU; uniform vec3 uRingV;
      varying vec3 vDir;
      float h3(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      float vn(vec3 p){
        vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = mix(mix(h3(i), h3(i + vec3(1.0, 0.0, 0.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 0.0)), h3(i + vec3(1.0, 1.0, 0.0)), f.x), f.y);
        float b = mix(mix(h3(i + vec3(0.0, 0.0, 1.0)), h3(i + vec3(1.0, 0.0, 1.0)), f.x), mix(h3(i + vec3(0.0, 1.0, 1.0)), h3(i + vec3(1.0, 1.0, 1.0)), f.x), f.y);
        return mix(a, b, f.z);
      }
      void main(){
        vec3 d = normalize(vDir);
        float e = degrees(asin(clamp(d.y, -1.0, 1.0)));
        vec3 lowC = uHor + (uMid - uHor) * 0.45;
        vec3 highC = uMid + (uZen - uMid) * 0.7;
        vec3 c;
        if (e < 0.0) c = mix(uHor, uFogC * 0.72, clamp(-e / 20.0, 0.0, 1.0));
        else if (e < 8.0) c = mix(uHor, lowC, e / 8.0);
        else if (e < 25.0) c = mix(lowC, uMid, (e - 8.0) / 17.0);
        else if (e < 60.0) c = mix(uMid, highC, (e - 25.0) / 35.0);
        else c = mix(highC, uZen, clamp((e - 60.0) / 30.0, 0.0, 1.0));
        if (e > 3.0 && e < 55.0){                      // полосы смога, как в игре
          vec3 q = d * vec3(2.2, 11.0, 2.2);
          float band = vn(q) * 0.5 + vn(q * 2.03) * 0.3 + vn(q * 4.1) * 0.2;
          float fade = clamp((e - 3.0) / 6.0, 0.0, 1.0) * clamp((55.0 - e) / 20.0, 0.0, 1.0);
          c = mix(c, c * 0.66, clamp((band - 0.5) * 3.5, 0.0, 1.0) * fade);
        }
        float sd = clamp(dot(d, uSun), 0.0, 1.0);
        c += uSunC * (pow(sd, 5.0) * 0.32 + pow(sd, 40.0) * 0.45 + smoothstep(0.9993, 0.9997, sd) * 0.6);
        float ra = asin(clamp(dot(d, uRingN), -1.0, 1.0));            // угол до плоскости кольца
        float ph = atan(dot(d, uRingU), dot(d, uRingV));              // угол вдоль кольца
        float seg = step(0.28, h3(vec3(floor(ph * 4.0), 3.0, 7.0))) * step(0.2, h3(vec3(floor(ph * 31.0), 1.0, 9.0)));     // большие провалы и мелкие щербины
        float wv = 0.55 + 0.9 * h3(vec3(floor(ph * 11.0), 2.0, 4.0));
        float core = (1.0 - smoothstep(0.004 * wv, 0.012 * wv, abs(ra))) * seg;
        float thin = (1.0 - smoothstep(0.001, 0.004, abs(ra - 0.03))) * step(0.5, h3(vec3(floor(ph * 9.0), 5.0, 1.0)));
        float halo = (1.0 - smoothstep(0.0, 0.06, abs(ra))) * 0.12 * seg;
        float upk = clamp((e - 1.0) / 8.0, 0.0, 1.0);
        c += (vec3(0.62, 0.72, 0.9) * (core * 0.55 + thin * 0.3 + halo) + uSunC * core * pow(sd, 3.0) * 0.6) * upk;
        gl_FragColor = vec4(c, 1.0);
      }`
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);

  // ---- огонь, дым, пепел, грави-лифты ----
  const fireMap = glowTex([[0, 'rgba(255,240,200,1)'], [0.25, 'rgba(255,170,70,.85)'], [0.6, 'rgba(230,80,20,.35)'], [1, 'rgba(120,20,0,0)']]);
  const smokeMap = glowTex([[0, 'rgba(255,255,255,.9)'], [0.5, 'rgba(255,255,255,.45)'], [1, 'rgba(255,255,255,0)']]);
  const flames = [];
  for (const f of META.fires || []){
    for (let i = 0; i < 5; i++){
      const s = new THREE.Sprite(new THREE.SpriteMaterial({map: fireMap, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false}));
      scene.add(s); flames.push({s, x: f[0], y: f[1], z: -f[2], size: (f[3] || 0.8) * 1.5, ph: i / 5 + Math.random() * 0.2, sp: 0.9 + Math.random() * 0.5, dx: Math.random() - 0.5, dz: Math.random() - 0.5});
    }
  }
  const puffs = [];
  for (const m of META.smoke || []){
    for (let i = 0; i < 9; i++){
      const s = new THREE.Sprite(new THREE.SpriteMaterial({map: smokeMap, color: raw(0x2b2523), depthWrite: false, transparent: true, opacity: 0.4}));
      scene.add(s); puffs.push({s, x: m[0], y: m[1], z: -m[2], r: m[3] || 4, ph: i / 9, dx: Math.random() - 0.5, dz: Math.random() - 0.5});
    }
  }
  const beams = [];
  for (const L of META.lifts || []){
    const h = L[4] - L[1];
    const b = new THREE.Mesh(new THREE.CylinderGeometry(L[3], L[3], h, 20, 1, true), new THREE.MeshBasicMaterial({color: raw(0x48dcff), transparent: true, opacity: 0.1, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, depthWrite: false, fog: false}));
    b.position.set(L[0], L[1] + h / 2, -L[2]); scene.add(b); beams.push(b);
  }
  const ASH = 240, ashBase = new Float32Array(ASH * 3), ashPos = new Float32Array(ASH * 3);
  for (let i = 0; i < ASH * 3; i++) ashBase[i] = Math.random();
  const ashGeo = new THREE.BufferGeometry(); ashGeo.setAttribute('position', new THREE.BufferAttribute(ashPos, 3));
  const ash = new THREE.Points(ashGeo, new THREE.PointsMaterial({color: raw(0xffc9a0), size: 0.07, sizeAttenuation: true, transparent: true, opacity: 0.6, depthWrite: false}));
  ash.frustumCulled = false; scene.add(ash);
  const wrap = (v, n) => ((v % n) + n) % n;
  function fx(t){
    for (const f of flames){
      const k = (t * f.sp + f.ph) % 1, sc = f.size * (1.15 - 0.85 * k);
      f.s.position.set(f.x + f.dx * f.size * 0.5 * k, f.y + f.size * (0.25 + 1.7 * k), f.z + f.dz * f.size * 0.5 * k);
      f.s.scale.set(sc, sc * 1.25, 1); f.s.material.opacity = (1 - k) * (k < 0.1 ? k * 10 : 1);
    }
    for (const p of puffs){
      const k = (t * 0.07 + p.ph) % 1, sc = p.r * (1.2 + 3.5 * k);
      p.s.position.set(p.x + p.dx * 3 + k * 26, p.y + k * 70, p.z + p.dz * 3 - k * 10);
      p.s.scale.set(sc, sc, 1); p.s.material.opacity = 0.42 * (1 - k) * Math.min(1, k * 8);
    }
    for (const b of beams) b.material.opacity = 0.09 + 0.04 * Math.sin(t * 5);
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    for (let i = 0; i < ASH; i++){
      const a = i * 3;
      ashPos[a] = cx - 24 + wrap(ashBase[a] * 48 + t * (0.5 + ashBase[a + 1]) - cx, 48);
      ashPos[a + 1] = cy - 8 + wrap(ashBase[a + 1] * 26 - t * (0.25 + 0.4 * ashBase[a + 2]) - cy, 26);
      ashPos[a + 2] = cz - 24 + wrap(ashBase[a + 2] * 48 + t * 0.3 * Math.sin(i) - cz, 48);
    }
    ashGeo.attributes.position.needsUpdate = true;
  }

  // ---- Агнцы: стоят, дышат и ходят по своим участкам той же походкой, что в игре ----
  let agnecTick = null;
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
        scene.add(root);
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
      for (const g of agn) scene.remove(g.root); agn.length = 0; agnecTick = null;
    }
    try {
      const mat = new THREE.ShaderMaterial({
        uniforms: {map: {value: map}, uLight: {value: new THREE.Vector3(0.98, 0.88, 0.8)}, uFog: worldMat.uniforms.uFog, uDens: worldMat.uniforms.uDens, uSnap},
        vertexShader: `
          uniform vec2 uSnap;
          varying vec2 vUv; varying float vD; varying float vN;
          void main(){
            vUv = uv;
            vN = 0.7 + 0.3 * normalize(mat3(modelMatrix) * normal).y;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vD = length(mv.xyz);
            vec4 p = projectionMatrix * mv;
            if (uSnap.x > 0.0 && p.w > 0.0) { p.xy = floor(p.xy / p.w * uSnap + 0.5) / uSnap * p.w; }
            gl_Position = p;
          }`,
        fragmentShader: `
          uniform sampler2D map; uniform vec3 uLight; uniform vec3 uFog; uniform float uDens;
          varying vec2 vUv; varying float vD; varying float vN;
          void main(){
            vec3 c = texture2D(map, vUv).rgb * uLight * vN;
            float d = vD * uDens;
            gl_FragColor = vec4(mix(uFog, c, exp(-d * d)), 1.0);
          }`
      });
      for (const a of META.agnecs || []){
        const m = new THREE.Mesh(src.geometry, mat);
        m.position.set(a[0], a[1], -a[2]); m.rotation.y = Math.PI - a[3] * Math.PI / 180; m.scale.setScalar(a[4] / 3.03);
        scene.add(m);
      }
    } catch (e) { console.warn('Агнцы не показаны', e); }
  })();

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
  const world = makeWorld(boxBuf, META.lifts || [], META.pads || []);
  let S = null, pitch = 0, yaw = 0, eyeY = 0, roll = 0, fov = 88, dip = 0, wasAir = false, fallV = 0, lastTele = tele[0], jumpQ = false, dashQ = false;
  const keys = new Set(), stick = {x: 0, y: 0, id: -1}, look = {id: -1, x: 0, y: 0, t0: 0, moved: 0};
  const D2R = Math.PI / 180;
  function teleport(tp){
    lastTele = tp; S = newState(tp[1], tp[2] + 0.1, tp[3], (tp[4] || 0) * D2R);
    yaw = S.yaw; pitch = 0; eyeY = S.p[1] + 1.62;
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
    controls.enabled = !on; tween = null;
    if (on){ teleport(lastTele); camera.near = 0.15; $('tip').classList.remove('off'); clearTimeout(tipTimer); tipTimer = setTimeout(() => $('tip').classList.add('off'), 9000); }
    else {
      if (document.pointerLockElement === canvas && document.exitPointerLock) document.exitPointerLock();
      const fxd = Math.sin(yaw), fzd = Math.cos(yaw), px = S.p[0], py = S.p[1], pz = -S.p[2];
      camera.near = 0.3; camera.fov = 60; camera.rotation.set(0, 0, 0);
      camera.position.set(px - fxd * 16, py + 10, pz + fzd * 16); controls.target.set(px, py + 1.5, pz);
    }
    camera.updateProjectionMatrix(); chips();
  }
  function play(dt){
    let mx = stick.x, mz = -stick.y;
    if (keys.has('KeyW') || keys.has('ArrowUp')) mz += 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) mz -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    const ml = Math.hypot(mx, mz); if (ml > 1){ mx /= ml; mz /= ml; }
    step(S, {mx, mz, yaw, jump: jumpQ, dash: dashQ}, dt, world);
    jumpQ = dashQ = false;
    if (S.dead) teleport(lastTele);
    if (!S.grounded){ wasAir = true; fallV = S.v[1]; }
    else if (wasAir){ wasAir = false; dip = Math.min(0.28, Math.max(0, -fallV - 6) * 0.014); }     // приземление: камера чуть проседает
    dip += (0 - dip) * Math.min(1, dt * 9);
    const ty = S.p[1] + 1.62, dy = ty - eyeY;
    eyeY = Math.abs(dy) > 1.2 ? ty : eyeY + dy * Math.min(1, dt * 22);
    let wantRoll = 0;
    if (S.onWall && !S.grounded){ const side = Math.cos(yaw) * S.wnx - Math.sin(yaw) * S.wnz; wantRoll = -side * 0.14; }
    roll += (wantRoll - roll) * Math.min(1, dt * 9);
    const wantFov = S.dashT > 0 ? 102 : 88 + Math.min(8, Math.max(0, Math.hypot(S.v[0], S.v[2]) - K.RUN) * 1.2);
    fov += (wantFov - fov) * Math.min(1, dt * 10);
    if (Math.abs(camera.fov - fov) > 0.05){ camera.fov = fov; camera.updateProjectionMatrix(); }
    camera.position.set(S.p[0], eyeY - dip, -S.p[2]);
    camera.rotation.set(pitch, -yaw, roll);
    const left = (S.grounded ? 1 : 0) + S.airJumps;
    $('dots').textContent = '●'.repeat(left) + '○'.repeat(Math.max(0, 3 - left));
    $('stat').textContent = Math.round(Math.hypot(S.v[0], S.v[2])) + ' м/с · высота ' + Math.round(S.p[1]) + ' м' + (S.onWall && !S.grounded ? ' · стена' : '') + (S.inLift ? ' · лифт' : '');
    $('dash').classList.toggle('cd', S.dashCd > 0);
  }

  // управление: палец слева — идти, палец по экрану — смотреть; на компьютере WASD, пробел, Shift, мышь
  const stickEl = $('stick'), knob = $('knob');
  function stickMove(e){
    const r = stickEl.getBoundingClientRect(), R = r.width / 2 - 20;
    let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const l = Math.hypot(dx, dy); if (l > R){ dx *= R / l; dy *= R / l; }
    stick.x = dx / R; stick.y = dy / R; knob.style.transform = `translate(${dx}px,${dy}px)`;
  }
  stickEl.addEventListener('pointerdown', e => { stick.id = e.pointerId; try { stickEl.setPointerCapture(e.pointerId); } catch (_){} stickMove(e); e.preventDefault(); });
  stickEl.addEventListener('pointermove', e => { if (e.pointerId === stick.id) stickMove(e); });
  const stickEnd = e => { if (e.pointerId === stick.id){ stick.id = -1; stick.x = stick.y = 0; knob.style.transform = ''; } };
  stickEl.addEventListener('pointerup', stickEnd); stickEl.addEventListener('pointercancel', stickEnd);
  $('jump').addEventListener('pointerdown', e => { jumpQ = true; e.preventDefault(); });
  $('dash').addEventListener('pointerdown', e => { dashQ = true; e.preventDefault(); });
  canvas.addEventListener('pointerdown', e => {
    if (!playing){ if (controls.autoRotate) setTour(false); return; }
    if (e.pointerType === 'mouse' && canvas.requestPointerLock && document.pointerLockElement !== canvas){ try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_){} }
    if (look.id === -1){ look.id = e.pointerId; look.x = e.clientX; look.y = e.clientY; look.t0 = performance.now(); look.moved = 0; try { canvas.setPointerCapture(e.pointerId); } catch (_){} }
  });
  function turn(dx, dy, k){ yaw += dx * k; pitch = Math.max(-1.45, Math.min(1.45, pitch - dy * k)); }
  canvas.addEventListener('pointermove', e => {
    if (!playing) return;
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
    if (playing && e.type === 'pointerup' && e.pointerType !== 'mouse' && performance.now() - look.t0 < 230 && look.moved < 14) jumpQ = true;
  };
  canvas.addEventListener('pointerup', lookEnd); canvas.addEventListener('pointercancel', lookEnd);
  window.addEventListener('keydown', e => {
    if (!playing) return;
    if (e.code === 'Space'){ if (!e.repeat) jumpQ = true; e.preventDefault(); }
    else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight'){ if (!e.repeat) dashQ = true; }
    else if (e.code === 'KeyR') teleport(lastTele);
    else { keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); }
  });
  window.addEventListener('keyup', e => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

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
    const x = playing ? S.p[0] : controls.target.x, z = playing ? S.p[2] : -controls.target.z;
    meEl.style.left = Math.max(0, Math.min(100, (x + mapHalf) / (2 * mapHalf) * 100)) + '%';
    meEl.style.top = Math.max(0, Math.min(100, (mapHalf - z) / (2 * mapHalf) * 100)) + '%';
  }

  let prCap = 2, slowT = 0, slowN = 0;                     // если телефон не тянет — сами убавляем чёткость
  function resize(){
    const w = Math.max(1, stage.clientWidth), h = Math.max(1, stage.clientHeight);
    const pr = retro ? Math.min(1, 300 / Math.min(w, h)) : Math.min(window.devicePixelRatio || 1, prCap);
    renderer.setPixelRatio(pr); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (retro) uSnap.value.set(w * pr / 2, h * pr / 2); else uSnap.value.set(0, 0);
  }
  new ResizeObserver(resize).observe(stage); resize();

  chips(); goView(views[1] || views[0] || ['', 0, 30, -60, 0, 0, 0], true);
  let last = performance.now();
  function frame(now){
    rafId = running ? requestAnimationFrame(frame) : 0;
    if (!running) return;
    const raw = (now - last) / 1000;
    const dt = Math.min(0.05, Math.max(0.001, raw)); last = now; time += dt;
    if (started && !retro && raw < 0.5){
      slowT += raw; slowN++;
      if (slowN >= 90){ if (slowT / slowN > 0.030 && prCap > 1){ prCap = Math.max(1, prCap - 0.5); resize(); } slowT = 0; slowN = 0; }
    }
    if (playing) play(dt);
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
    sky.position.copy(camera.position);
    fx(time);
    if (agnecTick){ try { agnecTick(dt); } catch (e) { console.warn(e); agnecTick = null; } }
    if (mapOn) mapDot();
    renderer.render(scene, camera);
    started = true;
  }
  return {
    start(){ if (running) return; running = true; last = performance.now(); resize(); rafId = requestAnimationFrame(frame); },
    stop(){
      running = false; if (rafId) cancelAnimationFrame(rafId); rafId = 0;
      keys.clear(); stick.x = stick.y = 0; stick.id = -1; look.id = -1;
      if (playing) setPlay(false);
      setTour(false);
      if (mapOn) toggleMap(false);
    },
  };
}
