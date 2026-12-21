// Маг: 4 м, вытянутые конечности, золотые ветки у висков. Стоит согнувшись и плавно ловит равновесие, ходит тяжело и странно.
// Атаки: молния (шаг назад, сжаться, рывок левой стороной — палец на цель), мраморная стена (руки снизу вверх — стена
// встаёт в такт), лечащая аура с плюсиками; во второй фазе (меньше половины здоровья) — магический кулак: увеличенная
// голубая полупрозрачная копия его кулака; лечить больше не может.
import * as THREE from 'three';
import {A, BONES, stance, walk, lightning, wall, heal, fist} from '../anim/mage-anim.js';
import {loadModel, fetchBuffer, applyPoses, jointOpen, restDirs, smooth} from '../shared.js';
const wallTexUrl = 'models/mage-wall.jpg';

const DUR = {lightning: A.LIGHTNING_T, wall: A.WALL_T, heal: A.HEAL_T, fist: A.FIST_T};
const HIT = {lightning: A.LIGHTNING_HIT, wall: A.WALL_HIT, fist: A.FIST_HIT};
const WALL_W = 3.4, WALL_H = 2.5, WALL_D = 0.55;

function spriteTex(draw){
  const c = document.createElement('canvas'); c.width = c.height = 64;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const glowTex = () => spriteTex(g => {
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,250,235,1)'); gr.addColorStop(0.3, 'rgba(255,200,110,0.8)'); gr.addColorStop(1, 'rgba(200,120,30,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
});
const plusTex = () => spriteTex(g => {
  g.fillStyle = 'rgba(120,255,140,0.95)'; g.fillRect(24, 8, 16, 48); g.fillRect(8, 24, 48, 16);
  g.fillStyle = 'rgba(235,255,235,1)'; g.fillRect(28, 14, 8, 36); g.fillRect(14, 28, 36, 8);
});

// мраморная стена: гранёная плита; текстура — куски мрамора самих персонажей (без мяса), развёртка по граням
// в метрах (одинаковая плотность на лице и торцах), свет «запечён» в цвета граней, как у моделей
function makeWall(){
  const geo = new THREE.BoxGeometry(WALL_W, WALL_H, WALL_D, 6, 4, 1).toNonIndexed();
  const pos = geo.getAttribute('position');
  const rnd = (x, y, z) => { const s = Math.sin(x * 12.99 + y * 78.23 + z * 37.71) * 43758.5; return s - Math.floor(s); };
  for (let i = 0; i < pos.count; i++){
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 0.07;
    pos.setXYZ(i, x + (rnd(x, y, z) - 0.5) * k, y + (rnd(y, z, x) - 0.5) * k * (y > 1.2 ? 2.2 : 1), z + (rnd(z, x, y) - 0.5) * k);
  }
  const col = new Float32Array(pos.count * 3), uv = new Float32Array(pos.count * 2), L = new THREE.Vector3(-0.4, 0.75, 0.55).normalize();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const SU = 1 / WALL_W, SV = 1 / (WALL_W * 0.75);           // текстура 4:3 на ширину стены
  for (let i = 0; i < pos.count; i += 3){
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    const v = (0.7 + 0.32 * Math.max(0, n.dot(L))) * (0.95 + 0.05 * rnd(a.x, a.y, a.z));
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    for (let j = 0; j < 3; j++){
      const k = i + j, x = pos.getX(k), y = pos.getY(k), z = pos.getZ(k);
      col[k * 3] = col[k * 3 + 1] = col[k * 3 + 2] = v;
      let u, w;
      if (az >= ax && az >= ay){ u = x * SU + 0.5; w = y * SV + 0.5; if (n.z < 0) u = 1 - u; }          // лицо и спина
      else if (ax >= ay){ u = z * SU + 0.5 + (n.x > 0 ? 0.13 : 0.31); w = y * SV + 0.5; }              // торцы
      else { u = x * SU + 0.5; w = z * SV + 0.18; }                                                       // верх и низ
      uv[k * 2] = u; uv[k * 2 + 1] = w;
    }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const tex = new THREE.TextureLoader().load(wallTexUrl);
  tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({map: tex, vertexColors: true}));
  m.visible = false;
  return m;
}

// магический кулак: точная копия его сжатой правой кисти (геометрия из модели, в осях кости Hand_R), голубая
// полупрозрачная; грани подсвечены, чтобы читалась форма кулака. Центр геометрии — в 0, чтобы расти от середины.
function makeFist(glow, buf){
  const P = new Float32Array(buf.slice(0)), n3 = P.length / 3;
  const c = new THREE.Vector3();
  for (let i = 0; i < n3; i++){ c.x += P[i * 3]; c.y += P[i * 3 + 1]; c.z += P[i * 3 + 2]; }
  c.multiplyScalar(1 / n3);
  for (let i = 0; i < n3; i++){ P[i * 3] -= c.x; P[i * 3 + 1] -= c.y; P[i * 3 + 2] -= c.z; }
  const col = new Float32Array(P.length), L = new THREE.Vector3(-0.3, 0.6, 0.75).normalize();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < n3; i += 3){
    a.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); b.set(P[i * 3 + 3], P[i * 3 + 4], P[i * 3 + 5]); d.set(P[i * 3 + 6], P[i * 3 + 7], P[i * 3 + 8]);
    nn.subVectors(d, b).cross(a.clone().sub(b)).normalize();
    const k = 0.35 + 0.65 * Math.max(0, nn.dot(L));
    for (let j = 0; j < 3; j++){ col[(i + j) * 3] = 0.16 + 0.45 * k; col[(i + j) * 3 + 1] = 0.45 + 0.45 * k; col[(i + j) * 3 + 2] = 0.95; }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  const mk = op => new THREE.Mesh(geo, new THREE.MeshBasicMaterial({vertexColors: true, transparent: true, opacity: op,
    blending: THREE.AdditiveBlending, depthWrite: false}));
  const g = new THREE.Group();
  const body = mk(0.62); g.add(body);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({map: glow, color: 0x66bbff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true}));
  halo.scale.setScalar(0.7); g.add(halo);
  // след «вжих»: те же кулаки чуть позади, бледнее
  const ghosts = [0.3, 0.17, 0.08].map(op => { const m = mk(op); m.visible = false; return m; });
  g.visible = false;
  return {g, body, halo, ghosts, center: c};
}

export async function create(ctx, onProgress){
  const {model, B, uOpen} = await loadModel('mage', onProgress);
  const REST = restDirs(A.REST);
  const hipsRest = B.Hips.position.clone();
  const tip = {L: new THREE.Vector3(...A.TIPS.Index_L), R: new THREE.Vector3(...A.TIPS.Index_R)};

  // ---- эффекты
  const fx = new THREE.Group(); ctx.scene.add(fx);
  const glow = glowTex();
  const boltCore = new THREE.MeshBasicMaterial({color: 0xfff6dc, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false});
  const boltGlow = new THREE.MeshBasicMaterial({color: 0xffaa33, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false});
  let bolt = null, boltT = -1;
  const boltFrom = new THREE.Vector3(), boltTo = new THREE.Vector3();
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true}));
  const impact = new THREE.Sprite(new THREE.SpriteMaterial({map: glow, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true}));
  flash.visible = impact.visible = false; fx.add(flash, impact);
  const wallMesh = makeWall(); fx.add(wallMesh); let wallT = -1;
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.1, 2.35, 64), new THREE.MeshBasicMaterial({color: 0x7dff96, transparent: true, opacity: 0,
    blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide}));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.visible = false; fx.add(ring);
  const plusMat = new THREE.SpriteMaterial({map: plusTex(), transparent: true, depthWrite: false});
  const pluses = []; let plusClock = 0;
  const F = makeFist(glow, await fetchBuffer('models/mage-fist.bin')); fx.add(F.g); F.ghosts.forEach(m => fx.add(m)); let fistT = -1;
  const fistFrom = new THREE.Vector3(), fistQ = new THREE.Quaternion(), fistS = new THREE.Vector3(), fistTrail = [];
  const fistFlash = new THREE.Sprite(new THREE.SpriteMaterial({map: glow, color: 0x7cc8ff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true}));
  fistFlash.visible = false; fx.add(fistFlash);

  function makeBolt(){
    if (bolt){ fx.remove(bolt); bolt.children.forEach(m => m.geometry.dispose()); }
    const n = 16, pts = [];
    const dir = boltTo.clone().sub(boltFrom), len = dir.length(); dir.normalize();
    const side = new THREE.Vector3(0, 1, 0).cross(dir).normalize(), up = dir.clone().cross(side).normalize();
    for (let i = 0; i <= n; i++){
      const k = i / n, w = Math.sin(Math.PI * k) * 0.35 * Math.min(1, len / 6);
      pts.push(boltFrom.clone().lerp(boltTo, k).addScaledVector(side, (Math.random() - 0.5) * 2 * w).addScaledVector(up, (Math.random() - 0.5) * 2 * w));
    }
    const path = new THREE.CurvePath();
    for (let i = 0; i < n; i++) path.add(new THREE.LineCurve3(pts[i], pts[i + 1]));
    bolt = new THREE.Group();
    bolt.add(new THREE.Mesh(new THREE.TubeGeometry(path, n * 2, 0.035, 5, false), boltCore));
    bolt.add(new THREE.Mesh(new THREE.TubeGeometry(path, n * 2, 0.11, 6, false), boltGlow));
    fx.add(bolt);
  }

  // ---- состояние
  let phase = 1, mode = 'stand', act = null, tStand = 0, tWalk = 0;
  const W = {stand: 1, walk: 0};
  const prevZ = {}, sv = new THREE.Vector3(), lockRef = new THREE.Vector3(), cur = new THREE.Vector3();
  const footL = () => {
    cur.set(0, 0, 0);
    for (const [bone, pt] of A.SOLE.L){ sv.set(pt[0], pt[1], pt[2]); B[bone].localToWorld(sv); cur.add(sv); }
    return cur.multiplyScalar(1 / A.SOLE.L.length);
  };
  function start(type){
    if (mode === 'walk') mode = 'stand';
    act = {type, u: 0, fired: false, lock: false};
  }

  const ch = {
    group: model, title: 'Маг', subtitle: 'Колдун · 4 м',
    view: {target: [0, 2.0, 0], dist: 13.0},
    buttons(){
      const b = [{id: 'stand', label: 'Стоит', pressed: mode === 'stand' && !act}, {id: 'walk', label: 'Идёт', pressed: mode === 'walk'},
                 {id: 'lightning', label: 'Молния', pressed: !!act && act.type === 'lightning'}];
      if (phase === 1) b.push({id: 'wall', label: 'Стена', pressed: !!act && act.type === 'wall'}, {id: 'heal', label: 'Лечит', pressed: !!act && act.type === 'heal'},
                              {id: 'phase', label: 'Фаза 2', accent: true});
      else b.push({id: 'fist', label: 'Кулак', pressed: !!act && act.type === 'fist'}, {id: 'wall', label: 'Стена', pressed: !!act && act.type === 'wall'},
                  {id: 'phase', label: 'Фаза 1'});
      return b;
    },
    status(){ return phase === 1 ? 'Фаза 1 · лечит союзников, ставит стены, бьёт молнией'
                                 : 'Фаза 2 · меньше половины здоровья: лечить не может, бьёт кулаком'; },
    press(id){
      if (id === 'phase'){ phase = phase === 1 ? 2 : 1; if (act && (act.type === 'heal' || act.type === 'fist')) act = null; return; }
      if (id === 'stand'){ mode = 'stand'; act = null; return; }
      if (id === 'walk'){ mode = 'walk'; act = null; return; }
      if (id === 'heal' && phase === 2) return;
      if (id === 'fist' && phase === 1) return;
      start(id);
    },
    update(dt){
      tStand += dt;
      tWalk += dt * Math.min(1, W.walk * 4 + (mode === 'walk' ? 1 : 0));
      for (const k in W) W[k] += ((mode === k ? 1 : 0) - W[k]) * Math.min(1, dt * 3);
      const ww = W.walk / (W.stand + W.walk);
      if (act){ act.u += dt; if (act.u >= DUR[act.type]) act = null; }
      const [Ps, sxs] = stance(tStand), [Pw, sxw] = walk(tWalk);
      let Pa = Ps;
      if (act){
        const f = {lightning, wall, heal, fist}[act.type];
        Pa = f(act.u, tStand);
      }
      applyPoses(B, BONES, [[Pa, 1 - ww], [Pw, ww]]);
      jointOpen(B, REST, uOpen);
      B.Hips.position.set(hipsRest.x + sxs * (1 - ww) + sxw * ww, hipsRest.y, hipsRest.z);   // стопы стоят, пока он покачивается
      // самая низкая точка подошвы на полу; в ходьбе пол едет вместе с опорной стопой — ноги не скользят
      model.updateMatrixWorld(true);
      let low = 1e9, key = null; const z = {};
      for (const side of ['R', 'L']) A.SOLE[side].forEach(([bone, pt], j) => {
        sv.set(pt[0], pt[1], pt[2]); B[bone].localToWorld(sv);
        const id = side + j; z[id] = sv.z;
        if (sv.y < low){ low = sv.y; key = id; }
      });
      B.Hips.position.y -= low;
      if (key in prevZ && ww > 0.02){ const dz = z[key] - prevZ[key]; if (dz < 0) ctx.scrollFloor(dz * ww); }
      Object.assign(prevZ, z);
      // во время атак левая стопа стоит на месте (правая шагает назад) — тело не скользит по полу
      if (act && ww < 0.05){
        model.updateMatrixWorld(true);
        const p = footL();
        if (!act.lock){ lockRef.copy(p); act.lock = true; }
        B.Hips.position.x += lockRef.x - p.x; B.Hips.position.z += lockRef.z - p.z;
      }
      model.updateMatrixWorld(true);

      // эффекты атак
      if (act && !act.fired && HIT[act.type] !== undefined && act.u >= HIT[act.type]){
        act.fired = true;
        if (act.type === 'lightning'){
          B.Index_L.localToWorld(boltFrom.copy(tip.L));
          boltTo.set(boltFrom.x * 0.3, 0.25, boltFrom.z + 9.0);
          boltT = 0; makeBolt();
        } else if (act.type === 'wall'){ wallT = act.u - HIT.wall; }      // точно в такт рукам
        else if (act.type === 'fist'){
          // копия кулака встаёт ровно на его кулак: та же поза кости, центр геометрии
          B.Hand_R.updateWorldMatrix(true, false);
          fistS.set(1, 1, 1); B.Hand_R.matrixWorld.decompose(fistFrom, fistQ, fistS);
          B.Hand_R.localToWorld(fistFrom.copy(F.center));
          F.g.quaternion.copy(fistQ); fistTrail.length = 0; fistT = 0;
        }
      }
      if (boltT >= 0){
        boltT += dt;
        if (boltT > 0.42){ boltT = -1; if (bolt){ fx.remove(bolt); bolt = null; } flash.visible = impact.visible = false; }
        else {
          if (Math.floor(boltT / 0.05) !== Math.floor((boltT - dt) / 0.05)) makeBolt();
          const o = boltT < 0.3 ? 1 : 1 - (boltT - 0.3) / 0.12;
          boltCore.opacity = o; boltGlow.opacity = 0.35 * o;
          flash.visible = impact.visible = true;
          flash.position.copy(boltFrom); flash.scale.setScalar(0.7 + 0.3 * Math.random()); flash.material.opacity = o;
          impact.position.copy(boltTo); impact.scale.setScalar(1.8 + 0.6 * Math.random()); impact.material.opacity = o;
        }
      }
      if (wallT >= 0){
        // встаёт ровно в такт рукам (то же сглаживание и время, что у подъёма рук), стоит, потом уходит в пол
        wallT += dt;
        const up = wallT < A.WALL_RISE ? smooth(wallT / A.WALL_RISE) : (wallT < 3.4 ? 1 : 1 - smooth((wallT - 3.4) / 0.7));
        const shake = wallT < A.WALL_RISE + 0.15 ? Math.sin(wallT * 60) * 0.02 : 0;
        wallMesh.visible = true;
        wallMesh.position.set(model.position.x + shake, -WALL_H / 2 - 0.02 + WALL_H * up, model.position.z + 4.2);
        if (wallT > 4.1){ wallT = -1; wallMesh.visible = false; }
      }
      // лечащая аура: кольцо на полу и плюсики вокруг, пока руки разведены
      const healing = act && act.type === 'heal' && act.u > 0.45 && act.u < 2.7;
      ring.visible = healing || ring.material.opacity > 0.01;
      ring.material.opacity += ((healing ? 0.55 + 0.2 * Math.sin(tStand * 6) : 0) - ring.material.opacity) * Math.min(1, dt * 6);
      ring.position.x = model.position.x; ring.position.z = model.position.z;
      if (healing){
        plusClock -= dt;
        while (plusClock <= 0){
          plusClock += 0.09;
          const s = new THREE.Sprite(plusMat.clone());
          const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 1.7;
          s.position.set(model.position.x + Math.cos(a) * r, 0.2 + Math.random() * 2.2, model.position.z + Math.sin(a) * r);
          s.userData.age = 0; s.scale.setScalar(0.32 + Math.random() * 0.18);
          fx.add(s); pluses.push(s);
        }
      }
      for (let i = pluses.length - 1; i >= 0; i--){
        const s = pluses[i]; s.userData.age += dt; s.position.y += dt * 0.9;
        s.material.opacity = Math.min(1, s.userData.age / 0.15) * Math.max(0, 1 - s.userData.age / 1.3);
        if (s.userData.age > 1.3){ fx.remove(s); s.material.dispose(); pluses.splice(i, 1); }
      }
      if (fistT >= 0){
        // вылетает из его кулака, за 0.12 с вырастает в 2.6 раза («вжих»), разгоняется, в конце гаснет и расплывается
        fistT += dt;
        const grow = fistT < 0.12 ? 1 + 1.6 * (1 - Math.pow(1 - fistT / 0.12, 3)) : 2.6;
        const dist = 9 * fistT + 6 * fistT * fistT;
        const fade = fistT > 0.85 ? Math.max(0, 1 - (fistT - 0.85) / 0.2) : 1;
        F.g.visible = true;
        F.g.position.set(fistFrom.x, fistFrom.y + 0.35 * Math.min(fistT / 0.12, 1) - 0.4 * fistT, fistFrom.z + dist);
        F.g.scale.setScalar(grow * fistS.x * (fistT > 0.85 ? 1 + (fistT - 0.85) * 2.5 : 1));
        F.body.material.opacity = 0.62 * fade;
        F.halo.material.opacity = 0.55 * fade; F.halo.scale.setScalar(0.75 + 0.08 * Math.sin(fistT * 40));
        fistTrail.unshift([F.g.position.clone(), F.g.scale.x]); if (fistTrail.length > 10) fistTrail.pop();
        F.ghosts.forEach((m, k) => {
          const h = fistTrail[Math.min(fistTrail.length - 1, 2 * (k + 1))];
          m.visible = fistT > 0.03; m.position.copy(h[0]); m.quaternion.copy(fistQ); m.scale.setScalar(h[1]);
          m.material.opacity = [0.3, 0.17, 0.08][k] * fade;
        });
        fistFlash.visible = fistT < 0.18; fistFlash.position.copy(fistFrom);
        fistFlash.scale.setScalar(0.6 + 4 * fistT); fistFlash.material.opacity = Math.max(0, 1 - fistT / 0.18);
        if (fistT > 1.05){ fistT = -1; F.g.visible = false; F.ghosts.forEach(m => m.visible = false); fistFlash.visible = false; }
      }
      ctx.shadowAt(B.Hips, 1.0);
    },
    show(on){ fx.visible = on; },
  };
  return ch;
}
