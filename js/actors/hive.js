// Пастырь (Hive Mind): фаза 1 — висит за шкирку и управляет Пешками; три куска мрамора откалываются от головы,
// под ними пульсирует мясо; на третьем — рывок назад, слетает вся скорлупа, фаза 2 — летает и спамит атаками.
import {makeLive} from './live.js';
import {Vector3} from 'three';
import * as THREE from 'three';
import {A, BONES, hover1, hover2, temples, armUp, hit, transition, lean} from '../anim/hive-anim.js';
import * as E from '../fx/energy.js';
import {makeLayer, V} from '../fx/layer.js';
import {loadModel, loadTexture, applyPoses, jointOpen, restDirs, smooth} from '../shared.js';

const DUR = {temples: [2.6, 1.5], up: [1.9, 1.05]};          // длительность атаки: фаза 1, фаза 2
const FLY = [[0, 0, 0], [2.0, 0, 0], [-2.0, 0, 0], [0, 0, 0], [0, 0, 1.6], [0, 0, -1.6], [0, 0.9, 0], [0, 0, 0]];
const SPAM = [['temples'], ['up', 'R'], ['up', 'L'], ['temples'], ['up', 'L'], ['up', 'R']];

export async function create(ctx, onProgress){
  const {model, B, uOpen} = await loadModel('hive', onProgress);
  const REST = restDirs(A.REST);
  const live = makeLive(B, BONES, 'hive'), eyeAt = new Vector3(), lookAt = () => { if (!ctx.camera) return null; eyeAt.copy(ctx.camera.position); model.worldToLocal(eyeAt); return [eyeAt.x, eyeAt.y, eyeAt.z]; };
  const hipsRest = B.Hips.position.clone();

  // ---- скорлупа головы и мясо под ней
  const shells = []; let flesh = null;
  model.traverse(o => {
    if (o.isMesh && o.name.startsWith('Shell')) shells.push({mesh: o, chunk: o.userData.chunk ?? -1,
      dir: new THREE.Vector3(...(o.userData.dir || [0, 1, 0])), mat: o.material});
    if (o.isMesh && o.name === 'Hive_Flesh') flesh = o;
  });
  const chunkDir = [0, 1, 2].map(k => (shells.find(s => s.chunk === k) || {dir: new THREE.Vector3(...A.CHUNK_DIRS[k])}).dir);
  const fleshTex = (await loadTexture('models/flesh.png')).clone();
  fleshTex.needsUpdate = true;
  fleshTex.wrapS = fleshTex.wrapT = THREE.RepeatWrapping;
  const FU = {uTime: {value: 0}, uOpen: {value: new THREE.Vector3()}, uAll: {value: 0}, uIn: {value: A.FLESH_IN},
              uC: {value: new THREE.Vector3(...A.BALL_C)}, uD0: {value: chunkDir[0]}, uD1: {value: chunkDir[1]}, uD2: {value: chunkDir[2]}};
  if (flesh){
    flesh.geometry.setAttribute('rad', flesh.geometry.getAttribute('_rad') || flesh.geometry.getAttribute('_RAD'));
    const m = new THREE.MeshBasicMaterial({map: fleshTex});
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, FU);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float rad;
          uniform float uTime, uAll, uIn;
          uniform vec3 uOpen, uC, uD0, uD1, uD2;
          varying float vShade, vPulse;`)
        .replace('#include <begin_vertex>', `
          vec3 dir = normalize(normal);
          float ex = uOpen.x * smoothstep(0.80, 0.97, dot(dir, uD0)) + uOpen.y * smoothstep(0.80, 0.97, dot(dir, uD1))
                   + uOpen.z * smoothstep(0.80, 0.97, dot(dir, uD2));
          ex = clamp(ex, 0.0, 1.0);
          float e = max(ex, uAll);
          float w1 = sin(uTime * 5.0 + dot(dir, vec3(3.1, 2.3, 1.7)) * 2.5);
          float w2 = sin(uTime * 2.3 + dot(dir, vec3(-1.3, 2.9, 0.7)) * 3.0);
          float pulse = (0.6 * w1 + 0.4 * w2) * (0.008 + 0.03 * e);
          float f = mix(uIn + (0.975 - uIn) * ex, 1.02, uAll) + pulse;
          vec3 transformed = uC + dir * rad * f;
          vec3 nv = normalize(normalMatrix * dir);
          vShade = 0.5 + 0.6 * max(dot(nv, normalize(vec3(0.35, 0.7, 0.6))), 0.0);
          vPulse = 0.5 + 0.5 * w1;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vShade, vPulse;')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vShade * (0.85 + 0.3 * vPulse);');
    };
    flesh.material = m;
    flesh.frustumCulled = false;
  }

  // ---- энергия атак: психические волны, сгусток, призыв
  const layer = makeLayer(ctx);
  let screamT = -1, orbT = -1, summonT = -1; const screamAt = new THREE.Vector3(), orbAt = new THREE.Vector3(), orbV = new THREE.Vector3(), hp = new THREE.Vector3(), t2 = new THREE.Vector3();
  const tipLocal = {L: new THREE.Vector3(...A.TIPS.Index_L), R: new THREE.Vector3(...A.TIPS.Index_R)};

  // ---- состояние
  let phase = 1, chunks = 0, trans = -1, w2 = 0, t = 0, hitT = 99, mode = 'idle', atk = null, spamI = 0, spamGap = 0;
  const open = [0, 0, 0], openGoal = [0, 0, 0];
  let all = 0;
  const flying = [];
  const pos = new THREE.Vector3(), vel = new THREE.Vector3(), tgt = new THREE.Vector3();
  let flyI = 0, flyT = 0;
  const wp = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

  function breakShell(s, power){
    const m = s.mesh;
    if (m.parent === ctx.scene) return;
    m.updateMatrixWorld(true);
    const d = s.dir.clone().transformDirection(B.Head.matrixWorld);
    ctx.scene.attach(m);
    m.material = s.mat.clone(); m.material.transparent = true;
    const v = d.multiplyScalar(2.2 + Math.random() * 1.8 * power).add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 1.6 + Math.random() * 1.6, (Math.random() - 0.5) * 1.2));
    const w = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().multiplyScalar(4 + Math.random() * 7);
    flying.push({s, v, w, age: 0});
  }
  function reset(){
    for (const s of shells){
      if (s.mesh.parent !== B.Head) B.Head.add(s.mesh);
      s.mesh.position.set(0, 0, 0); s.mesh.quaternion.identity(); s.mesh.scale.set(1, 1, 1);
      s.mesh.material = s.mat; s.mesh.visible = true; delete s.breakAt;
    }
    flying.length = 0;
    phase = 1; chunks = 0; trans = -1; w2 = 0; hitT = 99; mode = 'idle'; atk = null; all = 0;
    open.fill(0); openGoal.fill(0);
    pos.set(0, 0, 0); vel.set(0, 0, 0);
  }
  function startAttack(type, side){
    atk = {type, side: side || 'R', t: 0, dur: DUR[type][phase === 2 ? 1 : 0]};
  }
  const atkK = a => {
    const u = a.t / a.dur, up = a.type === 'up' ? 0.16 : 0.2, dn = 0.3;
    return u < up ? smooth(u / up) : (u > 1 - dn ? smooth((1 - u) / dn) : 1);
  };

  function blendPose(P, Q, k){
    if (k <= 0) return P; if (k >= 1 && Q) return Object.assign({}, P, Q);
    const out = Object.assign({}, P);
    for (const n in Q){ const a = P[n] || [0, 0, 0], b = Q[n]; out[n] = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
    return out;
  }
  function addPose(P, D, k = 1){
    for (const n in D){ const a = P[n] || [0, 0, 0], d = D[n]; P[n] = [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k]; }
    return P;
  }

  return {
    group: model, title: 'Пастырь', subtitle: 'Босс · ведёт Послушников',
    view: {target: [0, 2.8, 0], dist: 12.0},
    buttons(){
      if (phase === 1 && trans < 0) return [
        {id: 'idle', label: 'Парит', pressed: !atk},
        {id: 'temples', label: 'Пальцы к вискам', pressed: !!atk && atk.type === 'temples'},
        {id: 'up', label: 'Рука вверх', pressed: !!atk && atk.type === 'up'},
        {id: 'chunk', label: 'Отколоть кусок', accent: true}];
      return [
        {id: 'idle', label: 'Парит', pressed: mode === 'idle'},
        {id: 'fly', label: 'Полёт', pressed: mode === 'fly'},
        {id: 'spam', label: 'Атаки подряд', pressed: mode === 'spam'},
        {id: 'reset', label: 'Заново'}];
    },
    status(){
      if (trans >= 0) return 'Голова раскололась — вторая фаза';
      if (phase === 1) return 'Фаза 1 · откололось ' + chunks + ' из 3';
      return 'Фаза 2 · ярость: Послушники бросают его и бегут на игрока';
    },
    press(id){
      if (id === 'reset'){ reset(); return; }
      if (phase === 1 && trans < 0){
        if (id === 'idle') atk = null;
        else if (id === 'temples' || id === 'up') startAttack(id, 'R');
        else if (id === 'chunk' && chunks < 3){
          const s = shells.find(x => x.chunk === chunks);
          if (s) breakShell(s, 1);
          openGoal[chunks] = 1; chunks++; atk = null;
          if (chunks === 3){
            trans = 0; hitT = 99;
            // остальная скорлупа слетает почти одновременно, сверху раньше
            for (const x of shells) if (x.chunk < 0) x.breakAt = 0.10 + (1 - x.dir.y) * 0.14 + Math.random() * 0.12;
          } else hitT = 0;
        }
        return;
      }
      if (trans >= 0) return;
      mode = id; atk = null; spamI = 0; spamGap = 0.2; flyI = 0; flyT = 0;
    },
    update(dt){
      t += dt; hitT += dt; FU.uTime.value = t;
      // переход во вторую фазу
      if (trans >= 0){
        trans += dt;
        for (const s of shells) if (s.breakAt !== undefined && trans >= s.breakAt && s.mesh.parent !== ctx.scene){ breakShell(s, 1.3); }
        all = smooth((trans - 0.12) / 0.55);
        w2 = smooth((trans - 0.9) / 1.3);
        if (trans >= A.TRANS_T){ trans = -1; phase = 2; w2 = 1; mode = 'idle'; for (const s of shells) delete s.breakAt; }
      }
      for (let k = 0; k < 3; k++) open[k] += (openGoal[k] - open[k]) * Math.min(1, dt * 7);
      FU.uOpen.value.set(open[0], open[1], open[2]); FU.uAll.value = all;

      // атаки: в первой фазе — по кнопке, во второй — подряд
      if (atk){ atk.t += dt; if (atk.t >= atk.dur) atk = null; }
      if (phase === 2 && trans < 0 && mode === 'spam' && !atk){
        spamGap -= dt;
        if (spamGap <= 0){ const [ty, sd] = SPAM[spamI % SPAM.length]; startAttack(ty, sd); spamI++; spamGap = 0.12; }
      }
      // полёт: пружина к точкам маршрута; скорость → наклон тела, руки и ноги — в обратную сторону
      if (phase === 2 && trans < 0 && mode === 'fly'){
        flyT += dt; if (flyT > 1.7){ flyT = 0; flyI = (flyI + 1) % FLY.length; }
        tgt.set(...FLY[flyI]);
      } else if (phase === 2 && trans < 0 && mode === 'spam'){
        tgt.set(Math.sin(t * 0.9) * 0.7, 0, 0);
      } else tgt.set(0, 0, 0);
      const kS = 7.0, cS = 2 * Math.sqrt(kS) * 0.85;
      vel.addScaledVector(tgt.clone().sub(pos), kS * dt).addScaledVector(vel, -cS * dt);
      pos.addScaledVector(vel, dt);
      model.position.copy(pos);

      // поза
      const [P1, o1] = hover1(t), [P2, o2] = hover2(t);
      let P, off;
      if (trans >= 0){ [P, off] = transition(trans, t); }
      else { P = blendPose(P1, P2, w2); off = [o1[0] + (o2[0] - o1[0]) * w2, o1[1] + (o2[1] - o1[1]) * w2, o1[2] + (o2[2] - o1[2]) * w2]; }
      let k = 0;
      if (atk){ k = atkK(atk); P = blendPose(P, atk.type === 'temples' ? temples(w2) : armUp(w2, atk.side), k); }
      if (trans < 0) addPose(P, hit(hitT));
      if (phase === 2 && trans < 0) addPose(P, lean(vel.x, vel.y, vel.z));
      applyPoses(B, BONES, [[P, 1]]); live(dt, lookAt());
      jointOpen(B, REST, uOpen);
      B.Hips.position.set(hipsRest.x + off[0], hipsRest.y + off[1], hipsRest.z + off[2]);
      model.updateMatrixWorld(true);

      // ---- атаки: пальцы к вискам — разряды в голову и волны, потом крик; рука вверх — призыв (фаза 1) или сгусток (фаза 2)
      const b = layer.begin();
      const tipAt = side => { t2.copy(tipLocal[side]); B['Index_' + side].localToWorld(t2); return V(t2); };
      hp.set(...A.BALL_C); B.Head.localToWorld(hp);
      if (atk && k > 0.25){
        const p = smooth((k - 0.25) / 0.6), u = atk.t / atk.dur;
        if (atk.type === 'temples'){
          E.psy(b, V(hp), [tipAt('L'), tipAt('R')], p, t);
          if (u > 0.62 && !atk.fired){ atk.fired = true; screamT = 0; screamAt.copy(hp); }
        } else if (phase === 1){
          const q = tipAt(atk.side); E.muzzle(b, q, [0, 1, 0], Math.floor(t * 24), 1.5 * p, E.PAL.blood);
          if (u > 0.3 && !atk.fired){ atk.fired = true; summonT = 0; }
        } else {
          const q = tipAt(atk.side); q[1] += 0.34;
          if (!atk.fired){ E.orb(b, q, t, smooth((u - 0.1) / 0.45)); if (u > 0.58){ atk.fired = true; orbT = 0; orbAt.set(...q); orbV.set((atk.side === 'L' ? -1 : 1) * 1.2, 3.2, 11); } }
        }
      }
      if (screamT >= 0){ screamT += dt; E.scream(b, V(screamAt), 0, screamT); if (screamT > 0.85) screamT = -1; }
      if (summonT >= 0){ summonT += dt; E.summon(b, [-1.9, 0, 1.4], summonT, 2.0, 3); E.summon(b, [1.9, 0, 1.4], summonT - 0.12, 2.0, 8); if (summonT > 2.2) summonT = -1; }
      if (orbT >= 0){
        orbT += dt;
        if (orbT < 0.62){ orbV.y -= 7 * dt; orbAt.addScaledVector(orbV, dt); E.orb(b, V(orbAt), t, 1, V(orbV)); E.burst(b, [orbAt.x - orbV.x * orbT, orbAt.y - orbV.y * orbT, orbAt.z - orbV.z * orbT], [0, 0, 1], orbT, 0.4, E.PAL.psy, 2); }
        else { E.burst(b, V(orbAt), [0, 0, 1], orbT - 0.62, 0.9, E.PAL.psy, 5); E.arrowHit(b, V(orbAt), [0, 0, 1], orbT - 0.62, 4, E.PAL.psy); }
        if (orbT > 1.25) orbT = -1;
      }
      layer.end(dt);
      // летящие куски скорлупы: гравитация, отскок от пола, потом тают
      for (let i = flying.length - 1; i >= 0; i--){
        const f = flying[i], m = f.s.mesh;
        f.age += dt;
        f.v.y -= 9.8 * dt;
        m.position.addScaledVector(f.v, dt);
        tmpQ.setFromAxisAngle(wp.copy(f.w).normalize(), f.w.length() * dt); m.quaternion.premultiply(tmpQ);
        // низ куска (грубо): центр минус 0.15 м
        m.updateMatrixWorld(true);
        const geoC = m.geometry.boundingSphere || (m.geometry.computeBoundingSphere(), m.geometry.boundingSphere);
        const c = geoC.center.clone().applyMatrix4(m.matrixWorld);
        if (c.y < 0.06 && f.v.y < 0){ m.position.y += 0.06 - c.y; f.v.y *= -0.3; f.v.x *= 0.6; f.v.z *= 0.6; f.w.multiplyScalar(0.6); }
        if (f.age > 3.2) m.material.opacity = Math.max(0, 1 - (f.age - 3.2) / 1.0);
        if (f.age > 4.2){ m.visible = false; flying.splice(i, 1); }
      }
      ctx.shadowAt(B.Hips, 0.55);
    },
    show(on){ for (const f of flying) f.s.mesh.visible = on; },
  };
}
