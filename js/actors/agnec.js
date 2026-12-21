// Агнец: игровая ходьба, стойка с дыханием, вытягивание рук; атаки — удар об пол (волна по полу), бросок куска мрамора,
// таран (бег напролом). Переключатель «Исполин» — тот же Агнец в полтора раза больше.
import * as THREE from 'three';
import {A, BONES, walkPose, idlePose, reachPose} from '../anim/agnec-anim.js';
import {agnecSlam, agnecThrow, agnecCharge, agnecChargePath, AG_SLAM_T, AG_SLAM_HIT, AG_THROW_T, AG_THROW_GRAB, AG_THROW_HIT,
        AG_CHARGE_T, AG_CHARGE_GO, AG_CHARGE_STOP, smooth} from '../anim/moves.js';
import {loadModel, applyPoses, jointOpen, restDirs, glowTexture} from '../shared.js';

const ATTACKS = {
  slam: {fn: agnecSlam, T: AG_SLAM_T, label: 'Удар об пол'},
  throw: {fn: agnecThrow, T: AG_THROW_T, label: 'Бросок'},
  charge: {fn: agnecCharge, T: AG_CHARGE_T, label: 'Таран'},
};

// гранёный кусок мрамора: свет «запечён» в цвета граней, как у моделей
function chunkGeometry(seed){
  const g = new THREE.IcosahedronGeometry(1, 0).toNonIndexed();
  const pos = g.getAttribute('position');
  const rnd = i => { const s = Math.sin(i * 12.9898 + seed * 78.233) * 43758.5453; return s - Math.floor(s); };
  for (let i = 0; i < pos.count; i++){
    const k = 0.75 + 0.45 * rnd(Math.round((pos.getX(i) + 2) * 7 + (pos.getY(i) + 2) * 31 + (pos.getZ(i) + 2) * 131));
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.8, pos.getZ(i) * k);
  }
  const col = new Float32Array(pos.count * 3), L = new THREE.Vector3(-0.4, 0.8, 0.45).normalize();
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3){
    a.fromBufferAttribute(pos, i); b.fromBufferAttribute(pos, i + 1); c.fromBufferAttribute(pos, i + 2);
    n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    const v = 0.55 + 0.45 * Math.max(0, n.dot(L));
    for (let j = 0; j < 3; j++){ col[(i + j) * 3] = 0.93 * v; col[(i + j) * 3 + 1] = 0.9 * v; col[(i + j) * 3 + 2] = 0.86 * v; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

export async function create(ctx, onProgress){
  const {model, B, uOpen} = await loadModel('agnec', onProgress);
  const REST = restDirs(A.REST);
  const hipsRest = B.Hips.position.clone();
  const W = {walk: 1, idle: 0, reach: 0};
  let mode = 'walk', tWalk = 0, tIdle = 0, tReach = 0, giant = false, scale = 1;
  let atk = null, wAtk = 0, atkPose = null, prevPath = 0;
  const prevZ = {};
  const sv = new THREE.Vector3();

  // ---- эффекты (все внутри сцены персонажа — уходят вместе с ним)
  const fx = new THREE.Group(); ctx.scene.add(fx);
  const dustTex = glowTexture([[0, 'rgba(235,225,215,0.9)'], [0.5, 'rgba(200,185,170,0.45)'], [1, 'rgba(160,140,125,0)']]);
  const flashTex = glowTexture([[0, 'rgba(255,250,235,1)'], [0.3, 'rgba(255,210,160,0.7)'], [1, 'rgba(255,160,90,0)']]);
  const ringMat = new THREE.MeshBasicMaterial({color: 0xffe2c4, transparent: true, opacity: 0, blending: THREE.AdditiveBlending,
                                               depthWrite: false, side: THREE.DoubleSide});
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 96), ringMat);
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.visible = false; fx.add(ring);
  const ring2 = new THREE.Mesh(new THREE.RingGeometry(0.78, 0.9, 96), new THREE.MeshBasicMaterial({color: 0x8a7a6c, transparent: true, opacity: 0,
                                                                                                   depthWrite: false, side: THREE.DoubleSide}));
  ring2.rotation.x = -Math.PI / 2; ring2.position.y = 0.025; ring2.visible = false; fx.add(ring2);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true}));
  flash.visible = false; fx.add(flash);
  const puffs = [];
  for (let i = 0; i < 14; i++){
    const s = new THREE.Sprite(new THREE.SpriteMaterial({map: dustTex, depthWrite: false, transparent: true, opacity: 0}));
    s.visible = false; fx.add(s); puffs.push({s, t: -1, life: 1, v: new THREE.Vector3(), size: 1});
  }
  const puff = (p, size, life, v) => {
    const f = puffs.find(q => q.t < 0) || puffs[0];
    f.t = 0; f.life = life; f.size = size; f.v.copy(v); f.s.position.copy(p); f.s.visible = true;
  };
  const chunkMat = new THREE.MeshBasicMaterial({vertexColors: true});
  const held = new THREE.Mesh(chunkGeometry(1), chunkMat); held.visible = false; fx.add(held);
  const thrown = new THREE.Mesh(chunkGeometry(2), chunkMat); thrown.visible = false; fx.add(thrown);
  const throwV = new THREE.Vector3(), spin = new THREE.Vector3();
  let slamT = -1, thrownT = -1;
  const slamAt = new THREE.Vector3();

  function startAttack(id){
    atk = {id, u: 0, slam: false, grab: false, thr: false};
    prevPath = 0;
    if (mode === 'walk') mode = 'idle';
  }
  function setGiant(on){
    giant = on; scale = on ? 1.5 : 1;
    model.scale.setScalar(scale);
    ch.title = on ? 'Исполин' : 'Агнец';
    ch.subtitle = on ? 'Агнец-великан · 4,5 м · 640 ХП' : 'Мраморная статуя · 3 м · 260 ХП';
    ch.view.target = [0, 1.5 * scale, 0]; ch.view.dist = 9.0 * scale;
    ctx.refocus && ctx.refocus();
  }
  const handWorld = (name, out) => { out.set(0, -0.2 * 1, 0.05); B[name].localToWorld(out); return out; };

  const ch = {
    group: model, title: 'Агнец', subtitle: 'Мраморная статуя · 3 м · 260 ХП',
    view: {target: [0, 1.5, 0], dist: 9.0},
    groups(){
      const on = id => !!atk && atk.id === id;
      return [
        {title: 'Движение', items: [['walk', 'Идёт'], ['idle', 'Стоит'], ['reach', 'Тянется']].map(([id, label]) =>
          ({id, label, pressed: mode === id && !atk}))},
        {title: 'Атаки', items: Object.keys(ATTACKS).map(id => ({id, label: ATTACKS[id].label, pressed: on(id)}))},
        {title: 'Вид', items: [{id: 'giant', label: 'Исполин', pressed: giant, accent: true}]},
      ];
    },
    status(){
      if (atk && atk.id === 'slam') return 'Кулаки в землю — по полу бежит волна до ' + (giant ? '22' : '16') + ' м: её надо перепрыгнуть';
      if (atk && atk.id === 'throw') return 'Отрывает кусок мрамора от пола и бросает по дуге с упреждением';
      if (atk && atk.id === 'charge') return 'Таран: бежит напролом 11,5 м/с около 12 м, слегка доворачивая за целью';
      return giant ? 'Исполин: тот же Агнец, только больше, медленнее замахивается и бьёт шире' : '';
    },
    press(id){
      if (ATTACKS[id]){ startAttack(id); return; }
      if (id === 'giant'){ setGiant(!giant); return; }
      atk = null;
      if (id === 'reach' && mode !== 'reach') tReach = 0;
      mode = id;
    },
    update(dt){
      tWalk += dt * Math.min(1, W.walk * 4 + (mode === 'walk' && !atk ? 1 : 0));
      tIdle += dt; tReach += dt;
      const tgt = atk ? 'idle' : mode;
      for (const k in W) W[k] += ((tgt === k ? 1 : 0) - W[k]) * Math.min(1, dt * 3.5);
      const sum = W.walk + W.idle + W.reach;
      let path = 0;
      if (atk){
        const A2 = ATTACKS[atk.id];
        atk.u += dt * (giant ? 0.85 : 1);                   // Исполин замахивается медленнее
        const u = Math.min(atk.u, A2.T);
        atkPose = A2.fn(u);
        wAtk = Math.min(1, wAtk + dt / 0.18);
        if (atk.id === 'charge') path = agnecChargePath(u);
      } else wAtk = Math.max(0, wAtk - dt / 0.18);
      const ws = smooth(wAtk);
      const ps = [[walkPose(tWalk), W.walk / sum], [idlePose(tIdle), W.idle / sum], [reachPose(tReach, tIdle), W.reach / sum]];
      const poses = ps.map(([[P], w]) => [P, w * (1 - ws)]);
      if (atkPose && ws > 0) poses.push([atkPose, ws]);
      applyPoses(B, BONES, poses);
      let sx = 0; for (const [[, s], w] of ps) sx += s * w;
      jointOpen(B, REST, uOpen);
      B.Hips.position.set(hipsRest.x + sx * (1 - ws), hipsRest.y, hipsRest.z);
      // самая низкая точка подошвы встаёт на пол; пол едет вместе с опорной стопой — ноги не скользят
      model.updateMatrixWorld(true);
      let low = 1e9, key = null; const z = {};
      for (const side of ['R', 'L']) A.SOLE[side].forEach(([bone, pt], j) => {
        sv.set(pt[0], pt[1], pt[2]); B[bone].localToWorld(sv); model.worldToLocal(sv);
        const id = side + j; z[id] = sv.z;
        if (sv.y < low){ low = sv.y; key = id; }
      });
      B.Hips.position.y -= low;
      if (key in prevZ){ const dz = z[key] - prevZ[key]; if (dz < 0) ctx.scrollFloor(dz * W.walk * (1 - ws) * scale); }
      Object.assign(prevZ, z);
      if (atk && atk.id === 'charge'){ ctx.scrollFloor(-(path - prevPath) * scale); prevPath = path; }

      // ---- события атак
      model.updateMatrixWorld(true);
      if (atk){
        const u = atk.u;
        if (atk.id === 'slam' && !atk.slam && u >= AG_SLAM_HIT){
          atk.slam = true; slamT = 0;
          const a = B.Hand_L.getWorldPosition(new THREE.Vector3()), b = B.Hand_R.getWorldPosition(new THREE.Vector3());
          slamAt.copy(a).add(b).multiplyScalar(0.5); slamAt.y = 0;
          flash.position.copy(slamAt).y = 0.5 * scale;
          for (let i = 0; i < 6; i++){
            const ang = i / 6 * Math.PI * 2;
            puff(slamAt.clone().add(new THREE.Vector3(Math.cos(ang) * 0.6, 0.3, Math.sin(ang) * 0.6).multiplyScalar(scale)), 1.4 * scale, 1.0,
                 new THREE.Vector3(Math.cos(ang) * 1.5, 0.7, Math.sin(ang) * 1.5));
          }
        }
        if (atk.id === 'throw'){
          if (!atk.grab && u >= AG_THROW_GRAB){
            atk.grab = true; held.visible = true;
            const g = handWorld('Hand_R', new THREE.Vector3()); g.y = 0.2;
            puff(g, 1.2 * scale, 0.8, new THREE.Vector3(0, 0.6, 0));
          }
          if (held.visible){
            handWorld('Hand_R', held.position); held.scale.setScalar(0.24 * scale);
            held.rotation.set(u * 2, u * 3, 0);
          }
          if (!atk.thr && u >= AG_THROW_HIT){
            atk.thr = true; held.visible = false;
            thrown.position.copy(held.position); thrown.scale.setScalar(0.28 * scale); thrown.visible = true; thrownT = 0;
            throwV.set(0, 4.5, 26).multiplyScalar(scale); spin.set(7, 11, 4);
          }
        }
        if (atk.id === 'charge' && u > AG_CHARGE_GO + 0.1 && u < AG_CHARGE_STOP + 0.25 && Math.random() < dt * 14){
          const f = B.Foot_L.getWorldPosition(new THREE.Vector3()); f.y = 0.2;
          puff(f, 0.9 * scale, 0.6, new THREE.Vector3(0, 0.5, -3));
        }
        if (atk.u >= ATTACKS[atk.id].T){ atk = null; held.visible = false; }
      }
      // волна от удара: растёт со скоростью 14 м/с до 16 м (Исполин — 12 м/с до 22 м)
      if (slamT >= 0){
        slamT += dt;
        const r = 0.6 + (giant ? 12 : 14) * slamT, R = giant ? 22 : 16;
        ring.visible = ring2.visible = r < R;
        ring.position.set(slamAt.x, 0.03, slamAt.z); ring2.position.set(slamAt.x, 0.025, slamAt.z);
        ring.scale.setScalar(r); ring2.scale.setScalar(r);
        ringMat.opacity = 0.9 * (1 - r / R); ring2.material.opacity = 0.5 * (1 - r / R);
        flash.visible = slamT < 0.25; flash.scale.setScalar((1 + slamT * 14) * scale); flash.material.opacity = 1 - slamT / 0.25;
        if (r >= R) slamT = -1;
      }
      if (thrownT >= 0){
        thrownT += dt;
        throwV.y -= 9 * dt * scale;
        thrown.position.addScaledVector(throwV, dt);
        thrown.rotation.x += spin.x * dt; thrown.rotation.y += spin.y * dt;
        if (thrownT > 1.2){ thrown.visible = false; thrownT = -1; }
      }
      for (const p of puffs){
        if (p.t < 0) continue;
        p.t += dt;
        const k = p.t / p.life;
        p.s.position.addScaledVector(p.v, dt); p.v.multiplyScalar(Math.max(0, 1 - dt * 2.5));
        p.s.scale.setScalar(p.size * (0.6 + 1.4 * k)); p.s.material.opacity = 0.55 * (1 - k);
        if (k >= 1){ p.t = -1; p.s.visible = false; }
      }
      ctx.shadowAt(B.Hips, 1.0);
    },
  };
  return ch;
}
