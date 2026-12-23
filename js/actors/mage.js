// Маг: 4 м, вытянутые конечности, золотые ветки у висков. Стоит согнувшись и плавно ловит равновесие, ходит тяжело и странно.
// Атаки: молния (шаг назад, сжаться, рывок левой стороной — палец на цель), мраморная стена (руки снизу вверх — стена
// встаёт в такт), лечащая аура с плюсиками; во второй фазе (меньше половины здоровья) — магический кулак: увеличенная
// голубая полупрозрачная копия его кулака; лечить больше не может.
import {makeLive} from './live.js';
import {Vector3} from 'three';
import * as THREE from 'three';
import {A, BONES, stance, walk, lightning, wall, heal, fist} from '../anim/mage-anim.js';
import {loadModel, fetchBuffer, applyPoses, jointOpen, restDirs, smooth} from '../shared.js';
import * as E from '../fx/energy.js';
import {makeLayer, V} from '../fx/layer.js';
const wallTexUrl = 'models/mage-wall.jpg';

const DUR = {lightning: A.LIGHTNING_T, wall: A.WALL_T, heal: A.HEAL_T, fist: A.FIST_T};
const HIT = {lightning: A.LIGHTNING_HIT, wall: A.WALL_HIT, fist: A.FIST_HIT};
const WALL_W = 3.4, WALL_H = 2.5, WALL_D = 0.55;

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

// магический кулак: точная копия его сжатой правой кисти (геометрия из модели, в осях кости Hand_R). Центр — в 0.
function fistShape(buf){
  const P = new Float32Array(buf.slice(0)), n3 = P.length / 3, c = [0, 0, 0]; let r = 0;
  for (let i = 0; i < P.length; i++) c[i % 3] += P[i] / n3;
  for (let i = 0; i < P.length; i++) P[i] -= c[i % 3];
  for (let i = 0; i < P.length; i += 3) r = Math.max(r, Math.hypot(P[i], P[i + 1], P[i + 2]));
  return {tris: P, center: new THREE.Vector3(...c), r};
}

export async function create(ctx, onProgress){
  const {model, B, uOpen} = await loadModel('mage', onProgress);
  const REST = restDirs(A.REST);
  const live = makeLive(B, BONES, 'mage'), eyeAt = new Vector3(), lookAt = () => { if (!ctx.camera) return null; eyeAt.copy(ctx.camera.position); model.worldToLocal(eyeAt); return [eyeAt.x, eyeAt.y, eyeAt.z]; };
  const hipsRest = B.Hips.position.clone();
  const tip = {L: new THREE.Vector3(...A.TIPS.Index_L), R: new THREE.Vector3(...A.TIPS.Index_R)};

  // ---- эффекты
  const fx = new THREE.Group(); ctx.scene.add(fx);
  const layer = makeLayer({scene: fx, camera: ctx.camera});
  let boltT = -1, seed = 1, healK = 0;
  const boltFrom = new THREE.Vector3(), boltTo = new THREE.Vector3();
  const wallMesh = makeWall(); fx.add(wallMesh); let wallT = -1;
  const F = fistShape(await fetchBuffer('models/mage-fist.bin')); let fistT = -1;
  const fistFrom = new THREE.Vector3(), fistQ = new THREE.Quaternion(), fistS = new THREE.Vector3(), fistTrail = [], fp = new THREE.Vector3();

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
      applyPoses(B, BONES, [[Pa, 1 - ww], [Pw, ww]]); live(dt, lookAt());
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
          boltTo.set(boltFrom.x * 0.3, 0.25, boltFrom.z + 6.2);
          boltT = 0; seed = 1 + Math.random() * 90;
        } else if (act.type === 'wall'){ wallT = act.u - HIT.wall; }      // точно в такт рукам
        else if (act.type === 'fist'){
          // копия кулака встаёт ровно на его кулак: та же поза кости, центр геометрии
          B.Hand_R.updateWorldMatrix(true, false);
          fistS.set(1, 1, 1); B.Hand_R.matrixWorld.decompose(fistFrom, fistQ, fistS);
          B.Hand_R.localToWorld(fistFrom.copy(F.center));
          fistTrail.length = 0; fistT = 0;
        }
      }
      // ---- энергия: молния копится на пальце, бьёт трижды, оставляет раскалённые трещины
      const b = layer.begin();
      if (act && act.type === 'lightning' && !act.fired && act.u > HIT.lightning - 0.6){
        B.Index_L.localToWorld(fp.copy(tip.L)); E.lightning(b, V(fp), V(fp), act.u - HIT.lightning, 5);
      }
      if (boltT >= 0){ boltT += dt; if (boltT < 0.55) B.Index_L.localToWorld(boltFrom.copy(tip.L)); if (boltT > 1.4) boltT = -1; else E.lightning(b, V(boltFrom), [boltTo.x, 0, boltTo.z], boltT, seed); }
      if (wallT >= 0){
        // встаёт ровно в такт рукам (то же сглаживание и время, что у подъёма рук), стоит, потом уходит в пол
        wallT += dt;
        const up = wallT < A.WALL_RISE ? smooth(wallT / A.WALL_RISE) : (wallT < 3.4 ? 1 : 1 - smooth((wallT - 3.4) / 0.7));
        const shake = wallT < A.WALL_RISE + 0.15 ? Math.sin(wallT * 60) * 0.02 : 0;
        wallMesh.visible = true;
        wallMesh.position.set(model.position.x + shake, -WALL_H / 2 - 0.02 + WALL_H * up, model.position.z + 4.2);
        E.slam(b, [wallMesh.position.x, 0, wallMesh.position.z], wallT, 2.6, 0.5, 5, E.PAL.storm, 0.8);
        if (wallT > 4.1){ wallT = -1; wallMesh.visible = false; }
      }
      // лечащая аура: рунный круг, спирали и гранёные плюсы, пока руки разведены
      const healing = act && act.type === 'heal' && act.u > 0.45 && act.u < 2.7;
      healK += ((healing ? 1 : 0) - healK) * Math.min(1, dt * 5); if (!healing && healK < 0.01) healK = 0;
      E.heal(b, [model.position.x, 0, model.position.z], tStand, healK);
      if (fistT >= 0){
        // вылетает из его кулака, за 0.12 с вырастает в 2.6 раза («вжих»), разгоняется, в конце гаснет и расплывается
        fistT += dt;
        const grow = fistT < 0.12 ? 1 + 1.6 * (1 - Math.pow(1 - fistT / 0.12, 3)) : 2.6;
        const dist = 9 * fistT + 6 * fistT * fistT;
        const fade = fistT > 0.85 ? Math.max(0, 1 - (fistT - 0.85) / 0.2) : 1;
        const at = [fistFrom.x, fistFrom.y + 0.35 * Math.min(fistT / 0.12, 1) - 0.4 * fistT, fistFrom.z + dist], k = grow * fistS.x * (fistT > 0.85 ? 1 + (fistT - 0.85) * 1.2 : 1);
        fistTrail.unshift(at); if (fistTrail.length > 12) fistTrail.pop();
        E.fist(b, F.tris, q => { fp.set(q[0] * k, q[1] * k, q[2] * k).applyQuaternion(fistQ); return [at[0] + fp.x, at[1] + fp.y, at[2] + fp.z]; }, at, [0, 0, 1], fistT, F.r * k * 0.8, fistTrail, E.PAL.ice, fade);
        E.burst(b, V(fistFrom), [0, 0, 1], fistT, 0.28, E.PAL.ice, 3);
        if (fistT > 1.05) fistT = -1;
      }
      layer.end(dt);
      ctx.shadowAt(B.Hips, 1.0);
    },
    show(on){ fx.visible = on; },
  };
  return ch;
}
