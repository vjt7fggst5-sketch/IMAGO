// Иконоборец — герой, костюм 1: экзоскелет 1,95 м, миниганы на плечах, цепи в запястьях.
// Движение — как в Ultrakill в нашем масштабе (тот же контроллер, что на карте и в Unity): бег, прыжок, рывок, подкат, удар вниз.
import * as THREE from 'three';
import {A, T, stance, run, jump, dash, slide, slam, chain, gunFold, smooth} from '../anim/hero-anim.js';
import {loadModel} from '../shared.js';
import * as E from '../fx/energy.js';
import {makeLayer, V} from '../fx/layer.js';

const D2R = Math.PI / 180;
const MOVES = {stance: [stance, 0, 'Стоит'], run: [run, A.RUN_T, 'Бежит'], jump: [jump, A.JUMP_T, 'Прыжок'], dash: [dash, A.DASH_T, 'Рывок'],
               slide: [slide, A.SLIDE_T, 'Подкат'], slam: [slam, A.SLAM_T, 'Удар вниз']};
const SPEED = {run: 8.5, dash: 25.5, slide: 12.3};
const STATUS = {
  stance: 'Костюм 1 · 1,95 м · ходьба 8,5 м/с, прыжок 3,4 м (до трёх подряд), стамина 3 деления',
  run: 'Бег 8,5 м/с — движение Ultrakill в нашем масштабе',
  jump: 'Прыжок 3,4 м; в воздухе ещё два — тройной прыжок, у стены — прыжок от стены',
  dash: 'Рывок 25,5 м/с: 1 деление стамины, гасит падение, 0,2 с неуязвим',
  slide: 'Подкат 12,3 м/с: герой ниже снарядов; прыжок из подката сохраняет скорость',
  slam: 'Удар вниз 51 м/с: волна при приземлении, сразу прыжок — высокий отскок',
  chain: 'Цепь из запястья: мелких врагов тянет к себе, к стенам и крупным — тебя',
};

export async function create(ctx, onProgress){
  const {model, B} = await loadModel('hero', onProgress);
  const names = Object.keys(B), REST = {};
  for (const n of names) REST[n] = B[n].quaternion.clone();
  const hipsRest = B.Hips.position.clone();
  const eul = new THREE.Euler(), q = new THREE.Quaternion();
  function apply(P){
    for (const n of names){
      const a = P[n];
      if (a){ eul.set(a[0] * D2R, a[1] * D2R, a[2] * D2R, 'XYZ'); B[n].quaternion.copy(REST[n]).multiply(q.setFromEuler(eul)); }
      else B[n].quaternion.copy(REST[n]);
    }
  }
  function mixP(a, b, w){
    if (w <= 0) return a; if (w >= 1) return b;
    const out = {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])){
      const x = a[k] || [0, 0, 0], y = b[k] || [0, 0, 0];
      out[k] = [x[0] + (y[0] - x[0]) * w, x[1] + (y[1] - x[1]) * w, x[2] + (y[2] - x[2]) * w];
    }
    return out;
  }
  const sv = new THREE.Vector3();
  function lowestSole(){
    model.updateMatrixWorld(true); let low = 1e9;
    for (const s of ['L', 'R']) for (const [bone, pt] of T.SOLE[s]){ sv.set(pt[0], pt[1], pt[2]); B[bone].localToWorld(sv); model.worldToLocal(sv); low = Math.min(low, sv.y); }
    return low;
  }

  // ---- эффекты
  const fx = new THREE.Group(); ctx.scene.add(fx);
  const layer = makeLayer({scene: fx, camera: ctx.camera});
  // сопла: две на икрах и одно в блоке на спине
  const JET_AT = [['Shin_L', [0.0, -0.2, -0.12]], ['Shin_R', [0.0, -0.2, -0.12]], ['Chest', [0.0, 0.35, -0.23]]];
  // искры подката
  const sparks = [];
  let sparkClock = 0;
  let ringT = -1, impactWas = false;
  let spin = 0, spinV = 0, firing = false, fold = 0, folded = false, fireClock = 0;
  // цепь: звенья (тёмная сталь) и гарпун
  const LINK = 0.052, NL = Math.ceil(A.CHAIN_LEN / LINK) + 2;
  const linkGeo = new THREE.BoxGeometry(0.03, LINK * 1.15, 0.012);
  const links = new THREE.InstancedMesh(linkGeo, new THREE.MeshBasicMaterial({color: 0x4a4e57}), NL);
  links.instanceMatrix.setUsage(THREE.DynamicDrawUsage); links.count = 0; links.frustumCulled = false; fx.add(links);
  const tipGeo = new THREE.ConeGeometry(0.045, 0.16, 6); tipGeo.rotateX(Math.PI / 2); tipGeo.translate(0, 0, 0.08);
  const tip = new THREE.Mesh(tipGeo, new THREE.MeshBasicMaterial({color: 0x6b707a})); tip.visible = false; fx.add(tip);
  const barbs = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.012, 0.04), new THREE.MeshBasicMaterial({color: 0x3c4048})); barbs.position.z = 0.03; tip.add(barbs);
  const launch = new THREE.Vector3(...T.LAUNCH);

  let mode = 'stance', prev = 'stance', blend = 1, tMode = 0, tPrev = 0, tStance = 0, chainOn = false, tChain = 0, wChain = 0;
  const root = new THREE.Vector3(), rootPrev = new THREE.Vector3();
  let floorFix = 0;

  function poseOf(m, t){
    if (m === 'stance') return stance(t);
    return MOVES[m][0](t);
  }

  const tmpV = new THREE.Vector3(), tmpD = new THREE.Vector3(), tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3(1, 1, 1);
  const zAxis = new THREE.Vector3(0, 1, 0);

  return {
    group: model, title: 'Иконоборец', subtitle: 'Герой · костюм 1 · 1,95 м',
    view: {target: [0, 1.1, 0], dist: 5.6},
    groups(){
      return [
        {title: 'Движение', items: Object.keys(MOVES).map(id => ({id, label: MOVES[id][2], pressed: mode === id && !chainOn}))},
        {title: 'Способности', items: [
          {id: 'chain', label: 'Цепь', pressed: chainOn},
          {id: 'guns', label: folded ? 'Развернуть миниганы' : 'Сложить миниганы', pressed: false},
          {id: 'fire', label: 'Огонь', pressed: firing, accent: true}]},
      ];
    },
    status(){
      if (chainOn) return STATUS.chain;
      if (firing) return 'Миниганы: по шесть стволов над каждым плечом, руки свободны — можно стрелять и тянуть цепь одновременно';
      return STATUS[mode] || '';
    },
    press(id){
      if (id === 'guns'){ folded = !folded; if (folded) firing = false; return; }
      if (id === 'fire'){ firing = !firing; if (firing) folded = false; return; }
      if (id === 'chain'){ chainOn = !chainOn; tChain = 0; if (chainOn && mode !== 'stance'){ prev = mode; tPrev = tMode; mode = 'stance'; blend = 0; } return; }
      if (MOVES[id] && id !== mode){ prev = mode; tPrev = tMode; mode = id; tMode = 0; blend = 0; chainOn = false; }
      else if (MOVES[id]) chainOn = false;
    },
    update(dt){
      tMode += dt; tPrev += dt; tStance += dt; blend = Math.min(1, blend + dt / 0.28);
      // поза: прошлое движение плавно перетекает в новое; цепь — поверх стойки
      const rA = poseOf(prev, prev === 'stance' ? tStance : tPrev), rB = poseOf(mode, mode === 'stance' ? tStance : tMode);
      const w = smooth(blend);
      let P = mixP(rA.P, rB.P, w);
      let rc = null;
      if (chainOn){ tChain += dt; wChain = Math.min(1, wChain + dt / 0.2); rc = chain(tChain); P = mixP(P, rc.P, wChain); }
      else wChain = Math.max(0, wChain - dt / 0.25);
      fold += ((folded ? 1 : 0) - fold) * Math.min(1, dt / A.FOLD_T * 3);
      gunFold(P, fold);
      spinV += ((firing ? 1 : 0) - spinV) * Math.min(1, dt * (firing ? 3.5 : 1.2));
      spin += spinV * 1900 * dt;
      P.GunSpin_L = [0, 0, spin]; P.GunSpin_R = [0, 0, -spin];
      apply(P);
      // корпус: в воздухе — по высоте движения, на земле — самая низкая точка подошвы на полу
      const air = (r) => r.ground ? 0 : 1;
      const groundW = 1 - ((1 - w) * air(rA) + w * air(rB));
      root.set(0, (1 - w) * rA.root[1] + w * rB.root[1], 0);
      B.Hips.position.set(hipsRest.x, hipsRest.y + root.y, hipsRest.z);
      const low = lowestSole();
      B.Hips.position.y += groundW * -low;
      const sink = Math.max(0, -lowestSole());
      floorFix += (sink * (1 - groundW) - floorFix) * Math.min(1, dt * 12);
      B.Hips.position.y += floorFix;
      // пол едет со скоростью движения (бег, рывок, подкат)
      let v = 0;
      if (mode === 'run') v = SPEED.run * w;
      if (mode === 'dash') v = SPEED.dash * (rB.jet || 0) + 3 * w;
      if (mode === 'slide') v = (tMode % A.SLIDE_T > 0.2 && tMode % A.SLIDE_T < 1.15) ? SPEED.slide : 2;
      ctx.scrollFloor(-v * dt);
      ctx.shadowAt(B.Hips, 1.0);
      model.updateMatrixWorld(true);

      // сопла рывка
      const jet = (mode === 'dash' ? (rB.jet || 0) : 0) * w;
      const b = layer.begin(), wv = new THREE.Vector3();
      if (jet > 0.02) JET_AT.forEach(([bone, p], i) => { wv.set(...p); B[bone].localToWorld(wv); tmpD.set(0, i === 2 ? -0.55 : -0.35, -1).normalize(); E.jet(b, V(wv), V(tmpD), tMode + i, jet, i === 2 ? 1.5 : 1.1); });
      // искры подката: с правой ладони и пятки
      sparkClock -= dt;
      if (mode === 'slide' && rB.sparks && sparkClock <= 0){
        sparkClock = 0.016;
        for (const [bone, p] of [['Hand_R', [0, -0.08, 0.03]], ['Foot_R', [0, -0.18, -0.06]]]){
          for (let j = 0; j < 2; j++){ wv.set(...p); B[bone].localToWorld(wv); wv.y = Math.max(0.02, wv.y);
            sparks.push({p: wv.clone(), v: new THREE.Vector3((Math.random() - 0.5) * 2.2, 0.8 + Math.random() * 2.4, -3 - Math.random() * 6), life: 0.25 + Math.random() * 0.25}); }
        }
      }
      for (let i = sparks.length - 1; i >= 0; i--){
        const s = sparks[i]; s.life -= dt; if (s.life <= 0){ sparks.splice(i, 1); continue; }
        s.v.y -= 11 * dt; s.p.addScaledVector(s.v, dt); if (s.p.y < 0.01){ s.p.y = 0.01; s.v.y *= -0.35; }
        const l = s.v.length(); wv.copy(s.v).multiplyScalar(1 / l); b.spark(V(s.p), V(wv), Math.min(0.3, l * 0.035), 0.012, Math.max(0, 1 - s.life * 4), ...E.PAL.ember);
      }
      // удар вниз: волна и пыль — один раз в момент удара
      const hit = mode === 'slam' && !!rB.impact;
      if (hit && !impactWas) ringT = 0;
      impactWas = hit;
      if (ringT >= 0){
        ringT += dt; E.slam(b, [0, 0, 0], ringT, 6, 0.55, 2, E.PAL.ember, 1); if (ringT > 1.5) ringT = -1;
      }
      // миниганы: вспышки у дул
      if (firing && spinV > 0.6 && fold < 0.1) for (const g of ['GunSpin_L', 'GunSpin_R']){
        if (Math.random() > 0.8) continue;
        wv.set(0, 0, 0.33); B[g].localToWorld(wv); tmpD.set(0, 0, 1).transformDirection(B[g].matrixWorld); E.muzzle(b, V(wv), V(tmpD), Math.random() * 90, 1);
      }
      // цепь
      const len = rc && wChain > 0.9 ? rc.chain : 0;
      if (len > 0.02){
        const fa = B.ForeArm_L; tmpV.copy(launch); fa.localToWorld(tmpV); fx.worldToLocal(tmpV);
        tmpD.set(0, -1, 0).transformDirection(fa.matrixWorld).normalize();
        const n = Math.min(NL, Math.floor(len / LINK)); links.count = n;
        tmpQ.setFromUnitVectors(zAxis, tmpD);
        const twist = new THREE.Quaternion();
        for (let i = 0; i < n; i++){
          const p = tmpV.clone().addScaledVector(tmpD, (i + 0.5) * LINK);
          twist.setFromAxisAngle(zAxis, (i % 2) * Math.PI / 2);
          tmpM.compose(p, tmpQ.clone().multiply(twist), tmpS); links.setMatrixAt(i, tmpM);
        }
        links.instanceMatrix.needsUpdate = true;
        tip.visible = true; tip.position.copy(tmpV).addScaledVector(tmpD, len); tip.lookAt(tip.position.clone().add(tmpD));
      } else { links.count = 0; tip.visible = false; }
      layer.end(dt);
    },
  };
}
