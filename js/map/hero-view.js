// Герой от первого лица на карте: руки и миниганы перед глазами, а внизу — своё тело (грудь, ноги). То же, что Hero/HeroView.cs в Unity.
// • руки и миниганы — в осях камеры, со своим углом обзора: не растягиваются на скорости и не тонут в стенах;
// • тело стоит в мире под камерой: видно, если посмотреть вниз; бежит, прыгает, едет в подкате.
// Позы рук — models/hero-fp.json (unity_export/hero_fp.py), движения тела — те же формулы, что в бестиарии (hero-anim.js).
import * as THREE from 'three';
import {fetchBuffer, parseGLB} from '../shared.js';
import * as H from '../anim/hero-anim.js';

const D2R = Math.PI / 180, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), approach = (a, b, r, dt) => a + (b - a) * Math.min(1, r * dt);
const deltaDeg = (a, b) => { const d = ((b - a) % 360 + 540) % 360 - 180; return d; };
const VIEW_TAN = Math.tan(32.5 * D2R);          // угол обзора рук: 65° по высоте
const SIDE_TAN = 0.66, LIFT = 0.36;             // телефон стоя: по бокам видно не меньше этого, а руки приподняты над кнопками
const GUN_OFFSET = [0.045, -0.015, 0.13];       // миниганы от первого лица чуть шире и впереди
const BODY_BACK = 0.26;                         // глаза впереди шеи: грудь не лезет в камеру и не ездит, когда опускаешь взгляд
const BODY_SCALE = 0.9;                         // глаза 1,62 м в игре, 1,80 м у модели

export const HERO_VERT = `
  attribute float aBone; uniform vec4 uB[150]; uniform vec3 uVm; uniform mat4 uCam; uniform vec3 uSun; uniform vec3 uSunC; uniform vec2 uSnap; uniform float uSpec; uniform vec3 uTint; uniform float uLit;
  varying vec2 vUv; varying vec3 vL; varying float vS; varying float vZ;
  void main(){ vZ = position.z;
    int b = int(aBone + 0.5) * 3; vec4 p = vec4(position, 1.0);
    vec4 r0 = uB[b], r1 = uB[b + 1], r2 = uB[b + 2];
    vec3 v = vec3(dot(r0, p), dot(r1, p), dot(r2, p)), n = normalize(vec3(dot(r0.xyz, normal), dot(r1.xyz, normal), dot(r2.xyz, normal))), e;
    #ifdef HERO_ARMS
      n = mat3(uCam) * n; e = normalize(mat3(uCam) * -v);
      float w = -v.z; gl_Position = vec4(v.x * uVm.x, v.y * uVm.y + uVm.z * w, -w + 0.8 * (w - 0.035), w);   // свой угол обзора и глубина ближе всего мира
    #else
      e = normalize(cameraPosition - v); vec4 c = projectionMatrix * viewMatrix * vec4(v, 1.0);
      if (uSnap.x > 0.0 && c.w > 0.0) { c.xy = floor(c.xy / c.w * uSnap + 0.5) / uSnap * c.w; }
      gl_Position = c;
    #endif
    vec3 lit = mix(vec3(0.22, 0.18, 0.16), vec3(0.36, 0.39, 0.48), n.y * 0.5 + 0.5) + uSunC * 1.25 * max(dot(n, uSun), 0.0);
    vL = mix(uTint, mix(vec3(0.78), lit, 0.5) * uTint, uLit); vUv = uv;
    vS = (pow(max(dot(n, normalize(e + uSun)), 0.0), 14.0) * 0.55 + pow(max(dot(n, normalize(e + vec3(0.0, 1.0, 0.0))), 0.0), 10.0) * 0.22) * uSpec;
  }`;
export const HERO_FRAG = `
  uniform sampler2D map; uniform float uLit; uniform float uHeat; uniform vec3 uGun; uniform vec3 uAmb; varying vec2 vUv; varying vec3 vL; varying float vS; varying float vZ;
  void main(){
    vec3 t = mix(vec3(1.0), texture2D(map, vUv).rgb, uLit);
    vec3 c = t * vL + vec3(0.80, 0.90, 1.05) * vS * (0.35 + 1.6 * t.g) * uLit;
    if (uHeat > 0.0){ float h = clamp(uHeat * smoothstep(-0.10, 0.28, vZ) * 1.25, 0.0, 1.0); c = c * (1.0 - 0.45 * smoothstep(0.28, 1.0, h)) + vec3(smoothstep(0.28, 0.75, h) * 0.95, smoothstep(0.45, 1.0, h) * 0.42, smoothstep(0.8, 1.0, h) * 0.12) * (0.12 + 1.5 * t.r); }      // стволы раскаляются от дул
    gl_FragColor = vec4(c + uGun * uLit * (0.25 + t.r) + t * uAmb * uLit * 0.8, 1.0);
  }`;

// ---- кватернионы [x, y, z, w] в плоских массивах: по 4 числа на кость
function slerpTo(out, o, a, ao, b, bo, k){      // out = a → b на долю k
  let bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3]; const ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3];
  let d = ax * bx + ay * by + az * bz + aw * bw, p = 1 - k, q = k;
  if (d < 0){ d = -d; bx = -bx; by = -by; bz = -bz; bw = -bw; }
  if (d < 0.9995){ const t = Math.acos(d), s = Math.sin(t); p = Math.sin(p * t) / s; q = Math.sin(q * t) / s; }
  const x = ax * p + bx * q, y = ay * p + by * q, z = az * p + bz * q, w = aw * p + bw * q, l = 1 / Math.hypot(x, y, z, w);
  out[o] = x * l; out[o + 1] = y * l; out[o + 2] = z * l; out[o + 3] = w * l;
}
function mulQ(out, o, a, ao, b, bo){
  const ax = a[ao], ay = a[ao + 1], az = a[ao + 2], aw = a[ao + 3], bx = b[bo], by = b[bo + 1], bz = b[bo + 2], bw = b[bo + 3];
  out[o] = ax * bw + aw * bx + ay * bz - az * by; out[o + 1] = ay * bw + aw * by + az * bx - ax * bz;
  out[o + 2] = az * bw + aw * bz + ax * by - ay * bx; out[o + 3] = aw * bw - ax * bx - ay * by - az * bz;
}
function rowsOf(m, o, q, qo, x, y, z, s){       // 3 строки матрицы 3×4 из поворота, сдвига и масштаба
  const a = q[qo], b = q[qo + 1], c = q[qo + 2], d = q[qo + 3];
  m[o] = (1 - 2 * (b * b + c * c)) * s; m[o + 1] = 2 * (a * b - c * d) * s; m[o + 2] = 2 * (a * c + b * d) * s; m[o + 3] = x;
  m[o + 4] = 2 * (a * b + c * d) * s; m[o + 5] = (1 - 2 * (a * a + c * c)) * s; m[o + 6] = 2 * (b * c - a * d) * s; m[o + 7] = y;
  m[o + 8] = 2 * (a * c - b * d) * s; m[o + 9] = 2 * (b * c + a * d) * s; m[o + 10] = (1 - 2 * (a * a + b * b)) * s; m[o + 11] = z;
}
function mulRows(out, o, a, ao, b, bo){         // out = a · b (3×4)
  for (let r = 0; r < 3; r++){
    const x = a[ao + r * 4], y = a[ao + r * 4 + 1], z = a[ao + r * 4 + 2], w = a[ao + r * 4 + 3];
    for (let c = 0; c < 4; c++) out[o + r * 4 + c] = x * b[bo + c] + y * b[bo + 4 + c] + z * b[bo + 8 + c] + (c === 3 ? w : 0);
  }
}

/** Скелет: повороты костей → матрицы «точка модели в покое → точка в осях root». */
function makeRig(bones){
  const n = bones.length, G = new Float32Array(n * 12), inv = new Float32Array(n * 12), out = new Float32Array(n * 12), L = new Float32Array(12);
  const rig = {n, rot: new Float32Array(n * 4), pos: new Float32Array(n * 3), root: new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]), G, out,
    solve(){
      for (let i = 0; i < n; i++){
        rowsOf(L, 0, rig.rot, i * 4, rig.pos[i * 3], rig.pos[i * 3 + 1], rig.pos[i * 3 + 2], 1);
        if (bones[i].parent < 0) mulRows(G, i * 12, rig.root, 0, L, 0); else mulRows(G, i * 12, G, bones[i].parent * 12, L, 0);
        mulRows(out, i * 12, G, i * 12, inv, i * 12);
      }
    }};
  for (let i = 0; i < n; i++){ rig.rot.set(bones[i].rot, i * 4); rig.pos.set(bones[i].pos, i * 3); }
  for (let i = 0; i < n; i++) inv.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], i * 12);
  rig.solve();
  for (let i = 0; i < n; i++){                   // обратные матрицы покоя (поворот + сдвиг)
    const o = i * 12, t = [G[o + 3], G[o + 7], G[o + 11]];
    for (let r = 0; r < 3; r++){ for (let c = 0; c < 3; c++) inv[o + r * 4 + c] = G[o + c * 4 + r]; inv[o + r * 4 + 3] = -(G[o + r] * t[0] + G[o + 4 + r] * t[1] + G[o + 8 + r] * t[2]); }
  }
  return rig;
}

const ARM_POSES = ['idle', 'runL', 'runR', 'air', 'fall', 'dash', 'slide', 'plunge', 'impact', 'cling', 'brace', 'vent'], ARM_RATE = [9, 14, 14, 9, 6, 26, 15, 18, 24, 14, 13, 20];
const HOLDS = ['aim', 'pull', 'grip', 'long', 'longb', 'saw', 'can'];      // позы отдельных рук: цепь и оружие
const FOLD = -205 * D2R, FOLD_T = 0.55;            // миниганы сложены назад
const [IDLE, RUNL, RUNR, AIR, FALL, DASH, SLIDE, PLUNGE, IMPACT, CLING, BRACE, VENT] = ARM_POSES.map((_, i) => i);
const [B_STANCE, B_RUN, B_AIR, B_DASH, B_SLIDE, B_PLUNGE, B_IMPACT] = [0, 1, 2, 3, 4, 5, 6];
const JOLT = {jump: 0.45, airjump: 0.45, walljump: 0.45, enemystep: 0.45, slidejump: 0.45, dashjump: 0.45, superjump: 0.45, bounce: 0.45, land: 0.7, slamland: 1.6};

/** scene — сцена карты; uniforms — солнце и сетка «ретро» от карты (uSun, uSunC, uSnap). */
export async function createHeroView(scene, uniforms, onProgress){
  const [glb, fpBuf] = await Promise.all([fetchBuffer('models/hero.glb', onProgress), fetchBuffer('models/hero-fp.json')]);
  const fp = JSON.parse(new TextDecoder().decode(fpBuf)), gltf = await parseGLB(glb), prims = [], bones = [], index = {};
  gltf.scene.traverse(o => { if (o.isMesh) prims.push(o); });
  const joints = prims[0].skeleton.bones;
  joints.forEach((b, i) => { index[b.name] = i; });
  joints.forEach(b => bones.push({name: b.name, parent: b.parent && b.parent.name in index ? index[b.parent.name] : -1, rot: [b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w], pos: [b.position.x, b.position.y, b.position.z]}));
  const NB = bones.length, arms = makeRig(bones), body = makeRig(bones), EYE = fp.eye;

  // ---- части модели: каждая вершина сидит ровно на одной кости
  const isArm = n => /_[LR]$/.test(n) && !/^(Thigh|Shin|Foot)/.test(n);                    // руки, пальцы, миниганы
  const isBody = n => /^(Hips|Chest|Thigh|Shin|Foot)/.test(n);
  const white = new THREE.Texture(), uCam = {value: new THREE.Matrix4()}, uVm = {value: new THREE.Vector3(1, 1, 0)};
  const armGroup = new THREE.Group(), bodyGroup = new THREE.Group(), gunGroup = new THREE.Group(); armGroup.add(gunGroup); scene.add(armGroup, bodyGroup); const uHeat = {value: 0}, uGun = {value: new THREE.Vector3()}, zero = {value: 0}, uSpin = [];
  const SPEC = {Armor: 0.35, Arms: 0.16, Barrels: 1, Glow: 0};
  for (const o of prims){
    const g = o.geometry, P = g.getAttribute('position').array, N = g.getAttribute('normal').array, uv = g.getAttribute('uv'), J = g.getAttribute('skinIndex'), js = J.itemSize, map = o.material.map;
    const glow = !map, nv = P.length / 3;
    if (map){ map.colorSpace = THREE.NoColorSpace; map.generateMipmaps = true; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.anisotropy = 4; map.needsUpdate = true; }
    for (const kind of ['arms', 'guns', 'body']){
      const forArms = kind !== 'body', keep = [];
      for (let t = 0; t < nv; t += 3){
        const b = J.array[t * js], name = bones[b].name;
        if (!(forArms ? isArm(name) && name.startsWith('Gun') === (kind === 'guns') : isBody(name))) continue;
        if (!forArms && name === 'Chest' && (P[t * 3 + 2] + P[t * 3 + 5] + P[t * 3 + 8]) / 3 < -0.09) continue;    // реактор за спиной самому себе не виден
        keep.push(t);
      }
      if (!keep.length) continue;
      const m = keep.length * 3, p = new Float32Array(m * 3), n = new Float32Array(m * 3), u = new Float32Array(m * 2), a = new Float32Array(m);
      keep.forEach((t, i) => {
        p.set(P.subarray(t * 3, t * 3 + 9), i * 9); n.set(N.subarray(t * 3, t * 3 + 9), i * 9);
        if (uv) u.set(uv.array.subarray(t * 2, t * 2 + 6), i * 6);
        a.fill(J.array[t * js], i * 3, i * 3 + 3);
      });
      const q = new THREE.BufferGeometry();
      q.setAttribute('position', new THREE.BufferAttribute(p, 3)); q.setAttribute('normal', new THREE.BufferAttribute(n, 3)); q.setAttribute('uv', new THREE.BufferAttribute(u, 2)); q.setAttribute('aBone', new THREE.BufferAttribute(a, 1));
      const mat = new THREE.ShaderMaterial({
        defines: forArms ? {HERO_ARMS: 1} : {}, vertexShader: HERO_VERT, fragmentShader: HERO_FRAG,
        uniforms: {uB: {value: (forArms ? arms : body).out}, uVm, uCam, uSun: uniforms.uSun, uSunC: uniforms.uSunC, uSnap: uniforms.uSnap, uAmb: uniforms.uAmb, map: {value: map || white},
                   uSpec: {value: SPEC[o.material.name] ?? 0.3}, uTint: {value: glow ? new THREE.Vector3(1, 0.24, 0.13) : new THREE.Vector3(1, 1, 1)}, uLit: {value: glow ? 0 : 1}, uGun: forArms ? uGun : {value: new THREE.Vector3()}, uHeat: kind === 'guns' && o.material.name === 'Barrels' ? uHeat : zero}});
      const mesh = new THREE.Mesh(q, mat); mesh.frustumCulled = false; mesh.renderOrder = forArms ? -5 : 0; mesh.name = kind + ' ' + o.material.name;
      (kind === 'guns' ? gunGroup : forArms ? armGroup : bodyGroup).add(mesh);
    }
  }

  // ---- позы рук
  const rest = arms.rot.slice(), armIdx = fp.bones.map(n => index[n]), poses = ARM_POSES.map(k => {
    const q = rest.slice(); armIdx.forEach((b, i) => q.set(fp.poses[k].slice(i * 4, i * 4 + 4), b * 4)); return q; });
  // позы с оружием: своя для каждой руки; где у кулака рукоять — считаем один раз
  const armSide = armIdx.map(b => bones[b].name.endsWith('_L') ? 0 : 1), hold = {};
  for (const k of HOLDS){ const q = rest.slice(); if (!fp.poses[k]) continue; armIdx.forEach((b, i) => q.set(fp.poses[k].slice(i * 4, i * 4 + 4), b * 4)); hold[k] = {q}; if (fp.at && fp.at[k]){ arms.rot.set(q); arms.solve(); const g = arms.G.slice(index.Hand_R * 12, index.Hand_R * 12 + 12), t = [0, 1, 2].map(i => fp.at[k][i] + EYE[i] - g[i * 4 + 3]), L = new Float32Array(12); for (let i = 0; i < 3; i++){ for (let j = 0; j < 3; j++) L[i * 4 + j] = g[j * 4 + i]; L[i * 4 + 3] = g[i] * t[0] + g[4 + i] * t[1] + g[8 + i] * t[2]; } const X = fp.xf && fp.xf[k]; if (X){ const Q = L.slice(); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) L[i * 4 + j] = Q[i * 4] * X[j] + Q[i * 4 + 1] * X[3 + j] + Q[i * 4 + 2] * X[6 + j]; } hold[k].local = L; } }
  hold.longb.local = hold.long.local; arms.rot.set(rest); const LAUNCH = fp.launch || [0, -0.29, 0.05], gunRest = {};
  for (const [s, sg] of [['L', 1], ['R', -1]]){ const b = index['Gun_' + s] * 3; arms.pos[b] += GUN_OFFSET[0] * sg; arms.pos[b + 1] += GUN_OFFSET[1]; arms.pos[b + 2] += GUN_OFFSET[2]; gunRest[s] = arms.pos.slice(b, b + 3); }

  // ---- позы тела: кадр = повороты костей и высота таза (подошва на полу)
  const eul = new THREE.Euler(), tq = new THREE.Quaternion(), hips0 = bones[index.Hips].pos;
  function frameOf(P){
    const f = {rot: new Float32Array(NB * 4), y: 0};
    for (let i = 0; i < NB; i++){
      const a = P[bones[i].name] || [0, 0, 0]; eul.set(a[0] * D2R, a[1] * D2R, a[2] * D2R, 'XYZ'); tq.setFromEuler(eul);
      mulQ(f.rot, i * 4, rest, i * 4, [tq.x, tq.y, tq.z, tq.w], 0);
    }
    body.rot.set(f.rot); body.pos.set(hips0, index.Hips * 3); body.solve();
    let low = 1e9;
    for (const s of ['L', 'R']) for (const [bn, pt] of H.T.SOLE[s]){ const o = index[bn] * 12 + 4, G = body.G; low = Math.min(low, G[o] * pt[0] + G[o + 1] * pt[1] + G[o + 2] * pt[2] + G[o + 3]); }
    f.y = -low; return f;
  }
  const RUN_N = 24, clips = [
    [frameOf(H.stance(0).P)],
    Array.from({length: RUN_N}, (_, i) => { const r = H.run(i * H.A.RUN_T / RUN_N), f = frameOf(r.P); f.y += Math.max(0, r.root[1] + 0.04); return f; }),
    [frameOf(H.jump(0.62).P)], [frameOf(H.dash(0.28).P)], [frameOf(H.slide(0.6).P)], [frameOf(H.slam(0.90).P)], [frameOf(H.slam(1.2).P)]];
  clips[B_SLIDE][0].y = -0.62;

  // ---- состояние
  const armW = ARM_POSES.map((_, i) => i === IDLE ? 1 : 0), bodyW = clips.map((_, i) => i === B_STANCE ? 1 : 0);
  let fold = 0, foldTo = 0, gripR = 0, gripL = 0, held = null; const holdRot = new Float32Array(NB * 4);
  let time = 0, runPhase = 0, impactT = 0, legYaw = 0, lastYaw = null, lastPitch = 0, lagX = 0, lagY = 0;
  const sway = [0, 0, 0], swayV = [0, 0, 0], sampled = new Float32Array(NB * 4), Q = new THREE.Quaternion(), ex = new THREE.Euler(), R = new Float32Array(12), q4 = new Float32Array(4), h4 = new Float32Array(4), t4 = new Float32Array(4);
  const HALF_TURN = [0, 1, 0, 0];
  const chest = index.Chest * 4, hips = index.Hips * 4, neck = index.Neck * 12;

  function lens(aspect){
    // широкий экран — как в Unity; телефон стоя — обзор шире и привязан к низу кадра: руки не уезжают за края и не висят посередине
    const h = Math.max(VIEW_TAN * aspect, SIDE_TAN), v = Math.max(VIEW_TAN, h / aspect), low = VIEW_TAN + LIFT * clamp((1.3 - aspect) / 0.8, 0, 1);
    uVm.value.set(1 / h, 1 / v, Math.min(0, low / v - 1));
  }

  function armPose(S, dt, run, gun){
    let main = IDLE;
    if (gun && gun.vent > 0) main = VENT; else if (impactT > 0) main = IMPACT; else if (S.slam) main = PLUNGE; else if (S.dashT > 0) main = DASH; else if (S.sliding) main = SLIDE;
    else if (S.clinging) main = CLING; else if (gun && gun.bracing) main = BRACE; else if (!S.grounded) main = S.v[1] < -9 ? FALL : AIR;
    const swing = Math.sin(runPhase * Math.PI * 2), runW = main === IDLE ? run * 0.92 : 0;
    let sum = 0;
    for (let i = 0; i < armW.length; i++){
      let t = i === main ? 1 : 0;
      if (main === IDLE) t = i === IDLE ? 1 - runW : i === RUNL ? runW * (0.5 + 0.5 * swing) : i === RUNR ? runW * (0.5 - 0.5 * swing) : 0;
      armW[i] = approach(armW[i], t, ARM_RATE[i], dt);
      if (armW[i] < 0.001) continue;
      sum += armW[i]; const k = armW[i] / sum;
      if (k >= 0.999) for (const b of armIdx) for (let j = 0; j < 4; j++) arms.rot[b * 4 + j] = poses[i][b * 4 + j];
      else for (const b of armIdx) slerpTo(arms.rot, b * 4, arms.rot, b * 4, poses[i], b * 4, k);
    }
    if (!gun) return;
    // оружие в правой руке (большое — в обеих), цепь — любая рука, поверх всего
    if (gun.hold && hold[gun.hold]){ held = gun.hold; } const a = held && hold[held], b2 = held === 'long' ? hold.longb : null; gripR = approach(gripR, gun.hold ? 1 : 0, 14, dt); gripL = approach(gripL, gun.hold && gun.two ? 1 : 0, 14, dt);
    armIdx.forEach((b, i) => {
      const s = armSide[i], w = s ? gripR : gripL, o = b * 4; if (a && w > 0.001){ let q = a.q; if (b2 && gun.pump > 0.001){ slerpTo(holdRot, o, a.q, o, b2.q, o, gun.pump); q = holdRot; } slerpTo(arms.rot, o, arms.rot, o, q, o, w); }
      const c = gun.chain && gun.chain[s]; if (c && c.aim > 0.001) slerpTo(arms.rot, o, arms.rot, o, hold.aim.q, o, Math.min(1, c.aim)); if (c && c.pull > 0.001) slerpTo(arms.rot, o, arms.rot, o, hold.pull.q, o, Math.min(1, c.pull));
    });
  }
  // миниганы: разворот вперёд, раскрутка, дрожь при стрельбе
  function gunPose(dt, gun){
    foldTo = gun ? gun.gunsOut ? 0 : 1 : 0; fold += clamp(foldTo - fold, -dt / FOLD_T, dt / FOLD_T); const f = fold * fold * (3 - 2 * fold), on = gun && gun.bracing, spin = gun ? gun.spin * D2R : 0;
    for (const [s, sg] of [['L', 1], ['R', -1]]){ const g = index['Gun_' + s], jx = on ? (Math.random() - 0.5) * 0.012 : 0, jy = on ? (Math.random() - 0.5) * 0.010 : 0, a = (FOLD * f + jx) / 2; arms.rot.set([Math.sin(a), Math.sin(jy / 2), 0, Math.cos(a)], g * 4); arms.pos[g * 3 + 2] = gunRest[s][2] - (on ? Math.random() * 0.012 : 0); const p = index['GunSpin_' + s] * 4; arms.rot.set([0, 0, Math.sin(sg * spin / 2), Math.cos(sg * spin / 2)], p); }
    uHeat.value = gun ? gun.heat : 0; const c = gun ? gun.flashC : null; if (c) uGun.value.set(c[0], c[1], c[2]); else uGun.value.set(0, 0, 0); gunGroup.visible = !gun || !gun.ownGuns;
  }

  // руки на камере: дыхание, шаг, отставание от поворота, инерция прыжка и приземления
  function armPlace(S, dt, run, yaw, pitch, right, fwd, gun){
    const dy = deltaDeg(lastYaw, yaw), dp = -(pitch - lastPitch), inv = 1 / Math.max(dt, 0.001), k = Math.min(1, dt * 11);
    lastYaw = yaw; lastPitch = pitch;
    lagX += (clamp(-dp * inv * 0.012, -4, 4) - lagX) * k; lagY += (clamp(-dy * inv * 0.012, -5, 5) - lagY) * k;
    const v = S.v, vx = v[0] * right.x + v[1] * right.y - v[2] * right.z, vz = v[0] * fwd.x + v[1] * fwd.y - v[2] * fwd.z;
    const goal = [clamp(-vx * 0.0012, -0.02, 0.02), clamp(-v[1] * 0.0016, -0.03, 0.045), clamp(-vz * 0.0009, -0.025, 0.02)];
    for (let i = 0; i < 3; i++){ swayV[i] += ((goal[i] - sway[i]) * 190 - swayV[i] * 19) * dt; sway[i] += swayV[i] * dt; }
    const l = Math.hypot(...sway); if (l > 0.12) for (let i = 0; i < 3; i++) sway[i] *= 0.12 / l;
    const a = runPhase * Math.PI * 2;
    const x = sway[0] + Math.sin(time * 0.9) * 0.0025 + Math.sin(a) * 0.007 * run, y = sway[1] + Math.sin(time * 1.65) * 0.004 + (0.005 - Math.abs(Math.cos(a)) * 0.010) * run, z = -sway[2];
    const kz = gun ? gun.kickZ : 0, kr = gun ? gun.kickR : 0, dr = gun ? gun.drop : 0;
    ex.set((-lagX + kr - dr * 38) * D2R, (-lagY + (gun ? gun.kickY : 0)) * D2R, (lagY * 0.4 + Math.sin(a) * 0.7 * run) * D2R, 'YXZ'); Q.setFromEuler(ex);
    q4.set([Q.x, Q.y, Q.z, Q.w]); mulQ(t4, 0, q4, 0, HALF_TURN, 0);
    rowsOf(R, 0, t4, 0, 0, 0, 0, 1);
    for (let r = 0; r < 3; r++) R[r * 4 + 3] = [x, y - dr * 0.16 + kr * 0.0006, z + kz][r] - (R[r * 4] * EYE[0] + R[r * 4 + 1] * EYE[1] + R[r * 4 + 2] * EYE[2]);
    arms.root.set(R); arms.solve();
  }

  // тело: ноги идут туда, куда движешься, грудь смотрит вперёд, шея всегда под камерой
  function bodyPlace(S, dt, run, yaw, pitch, cam){
    let main = B_STANCE;
    if (impactT > 0 && S.grounded) main = B_IMPACT; else if (S.slam) main = B_PLUNGE; else if (S.dashT > 0) main = B_DASH; else if (S.sliding) main = B_SLIDE; else if (!S.grounded) main = B_AIR;
    let back = false, want = 0;
    if (run > 0.08 && S.v[0] ** 2 + S.v[2] ** 2 > 0.2){
      let ang = deltaDeg(yaw, Math.atan2(S.v[0], S.v[2]) / D2R);
      if (Math.abs(ang) > 100){ back = true; ang = deltaDeg(180, ang); }              // пятится — шаг наоборот
      want = clamp(ang, -75, 75);
    }
    legYaw = approach(legYaw, want, 10, dt);
    let sum = 0, y = 0;
    for (let i = 0; i < clips.length; i++){
      let t = i === main ? 1 : 0; if (main === B_STANCE) t = i === B_RUN ? run : i === B_STANCE ? 1 - run : 0;
      bodyW[i] = approach(bodyW[i], t, i === B_IMPACT || i === B_DASH || i === B_PLUNGE ? 20 : 12, dt);
      if (bodyW[i] < 0.001) continue;
      sum += bodyW[i]; const k = bodyW[i] / sum, c = clips[i];
      let rot = c[0].rot, cy = c[0].y;
      if (c.length > 1){
        const u = (back ? 1 - runPhase % 1 : runPhase % 1) * c.length, f = Math.floor(u) % c.length, g = (f + 1) % c.length, w = u - Math.floor(u);
        for (let b = 0; b < NB; b++) slerpTo(sampled, b * 4, c[f].rot, b * 4, c[g].rot, b * 4, w);
        rot = sampled; cy = c[f].y + (c[g].y - c[f].y) * w;
      }
      if (k >= 0.999){ body.rot.set(rot); y = cy; } else { for (let b = 0; b < NB; b++) slerpTo(body.rot, b * 4, body.rot, b * 4, rot, b * 4, k); y += (cy - y) * k; }
    }
    body.pos[index.Hips * 3 + 1] = hips0[1] + y;
    // грудь не поворачивается вместе с ногами: chest' = h⁻¹ · поворот · h · chest
    const s = Math.sin(legYaw * D2R / 2), c = Math.cos(legYaw * D2R / 2), h = body.rot;
    mulQ(q4, 0, [0, s, 0, c], 0, h, hips); h4.set([-h[hips], -h[hips + 1], -h[hips + 2], h[hips + 3]]); mulQ(t4, 0, h4, 0, q4, 0); mulQ(q4, 0, t4, 0, h, chest); h.set(q4, chest);
    const turn = Math.PI - (yaw + legYaw) * D2R; t4.set([0, Math.sin(turn / 2), 0, Math.cos(turn / 2)]);
    const px = S.p[0], py = S.p[1], pz = -S.p[2];
    rowsOf(body.root, 0, t4, 0, px, py, pz, BODY_SCALE); body.solve();
    const lean = BODY_BACK;
    const nx = body.G[neck + 3], ny = body.G[neck + 7], nz = body.G[neck + 11], fx = Math.sin(yaw * D2R), fz = -Math.cos(yaw * D2R);
    let up = cam.y - 0.2 - ny; if (!S.slam && (S.grounded || S.sliding)) up = Math.min(0, up);           // в воздухе ноги поджаты под камерой
    const d = [cam.x - nx - fx * lean, up, cam.z - nz - fz * lean];
    for (let b = 0; b < NB; b++) for (let r = 0; r < 3; r++) body.out[b * 12 + r * 4 + 3] += d[r];
  }

  const right = new THREE.Vector3(), fwd = new THREE.Vector3();
  const view = {
    arms, body, uVm, uCam, armGroup, bodyGroup, index,
    get ready(){ return true; }, uGun, gunGroup,
    /** Матрица оружия в осях камеры (3 строки): рукоять в кулаке. */
    gunMatrix(out){ if (!held || !hold[held].local) return false; mulRows(out, 0, arms.G, index.Hand_R * 12, hold[held].local, 0); return true; }, boneMatrix(name, out){ out.set(arms.G.subarray(index[name] * 12, index[name] * 12 + 12)); return out; }, get grip(){ return gripR; }, get fold(){ return fold; },
    /** Точка в осях камеры → точка мира (three.js), которая на экране видна там же: у рук свой угол обзора. */
    toWorld(v, camera, out){ const P = camera.projectionMatrix.elements, w = -v[2]; return out.set(v[0] * uVm.value.x / P[0], (v[1] * uVm.value.y + uVm.value.z * w) / P[5], v[2]).applyMatrix4(camera.matrixWorld); },
    /** Жерло цепи: 0 — левая рука, 1 — правая. */
    launch(i, camera, out){ const o = index[i ? 'ForeArm_R' : 'ForeArm_L'] * 12, G = arms.G, c = [LAUNCH[0] * (i ? -1 : 1), LAUNCH[1], LAUNCH[2]]; return view.toWorld([0, 1, 2].map(r => G[o + r * 4] * c[0] + G[o + r * 4 + 1] * c[1] + G[o + r * 4 + 2] * c[2] + G[o + r * 4 + 3]), camera, out); },
    muzzle(i, camera, out, z = 0.318){ const o = index[i ? 'GunSpin_R' : 'GunSpin_L'] * 12, G = arms.G; return view.toWorld([0, 1, 2].map(r => G[o + r * 4 + 2] * z + G[o + r * 4 + 3]), camera, out); },
    show(on){ armGroup.visible = bodyGroup.visible = on; if (on) lastYaw = null; },
    /** S — состояние контроллера, yaw и pitch — взгляд в радианах (вверх — плюс), camera — уже поставлена на место. */
    update(dt, S, yaw, pitch, camera, gun = null){
      yaw /= D2R; pitch /= D2R; time += dt;
      if (lastYaw === null){ lastYaw = yaw; lastPitch = pitch; }
      camera.updateMatrixWorld(); uCam.value.copy(camera.matrixWorld);
      const e = camera.matrixWorld.elements; right.set(e[0], e[1], e[2]); fwd.set(-e[8], -e[9], -e[10]);
      const run = S.grounded && !S.sliding ? clamp(Math.hypot(S.v[0], S.v[2]) / 8.5, 0, 1) : 0;
      if (run > 0.02) runPhase += dt / 0.62 * (0.6 + 0.4 * run);
      let jolt = 0; for (const n of S.events) jolt = Math.max(jolt, JOLT[n] || 0);
      swayV[1] -= jolt; if (S.events.includes('slamland')) impactT = 0.38;
      impactT -= dt;
      lens(camera.aspect); gunPose(dt, gun); armPose(S, dt, run, gun); armPlace(S, dt, run, yaw, pitch, right, fwd, gun); bodyPlace(S, dt, run, yaw, pitch, camera.position);
    },
  };
  view.show(false);
  return view;
}
