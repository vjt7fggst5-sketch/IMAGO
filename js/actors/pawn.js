// Послушник (пешка): бешеная стойка, спринт на цель, три удара вблизи (выбираются случайно) и прыжок-бросок.
// Позы и тайминги — те же, что в игре.
import {makeLive} from './live.js';
import {Vector3} from 'three';
import {A, BONES, stancePose, runPose} from '../anim/pawn-anim.js';
import {pawnAttack, pawnSwipeR, pawnSwipeL, pawnOverhead, pawnRise, pawnStagger, PAWN_RISE_T, PAWN_STAG_T, PAWN_ATTACK_T, PAWN_STRIKE_T, smooth} from '../anim/moves.js';
import {loadModel, applyPoses, jointOpen, restDirs, lowestSole} from '../shared.js';

const BURST_STAND = 2.4, BURST_RUN = 2.6;
const ATTACKS = {
  swipe_r: {fn: pawnSwipeR, T: PAWN_STRIKE_T, label: 'Удар справа'},
  swipe_l: {fn: pawnSwipeL, T: PAWN_STRIKE_T, label: 'Удар слева'},
  overhead: {fn: pawnOverhead, T: PAWN_STRIKE_T, label: 'Удар сверху'},
  leap: {fn: pawnAttack, T: PAWN_ATTACK_T, label: 'Прыжок-бросок'},
  rise: {fn: u => [pawnRise(u), 0, 0], T: PAWN_RISE_T, label: 'Вылезает'},
  stagger: {fn: u => [pawnStagger(u), 0, 0], T: PAWN_STAG_T, label: 'Пошатнулся'},
};
const STRIKES = ['swipe_r', 'swipe_l', 'overhead'];

export async function create(ctx, onProgress){
  const {model, B, uOpen} = await loadModel('pawn', onProgress);
  const REST = restDirs(A.REST);
  const live = makeLive(B, BONES, 'pawn'), eyeAt = new Vector3(), lookAt = () => { if (!ctx.camera) return null; eyeAt.copy(ctx.camera.position); model.worldToLocal(eyeAt); return [eyeAt.x, eyeAt.y, eyeAt.z]; };
  const hipsRest = B.Hips.position.clone();
  const W = {stance: 1, run: 0};
  let mode = 'stance', tStance = 0, tRun = 0, tBurst = 0, floorFix = 0;
  let atk = null, wAtk = 0, combo = false, comboGap = 0, lastStrike = '';
  let atkPose = null, atkLift = 0, prevFwd = 0;
  const target = () => {
    if (atk || combo) return 'stance';
    return mode !== 'burst' ? mode : ((tBurst % (BURST_STAND + BURST_RUN)) < BURST_STAND ? 'stance' : 'run');
  };
  function startAttack(id){
    atk = {id, u: 0}; prevFwd = 0;
  }
  function randomStrike(){
    const pool = STRIKES.filter(s => s !== lastStrike);
    lastStrike = pool[Math.floor(Math.random() * pool.length)];
    startAttack(lastStrike);
  }
  return {
    group: model, title: 'Послушник', subtitle: 'Пушечное мясо · 2 м · 10 ХП',
    view: {target: [0, 1.0, 0], dist: 6.2},
    groups(){
      const on = id => !!atk && atk.id === id && !combo;
      return [
        {title: 'Движение', items: [['stance', 'Стоит'], ['run', 'Бежит'], ['burst', 'Срывается']].map(([id, label]) =>
          ({id, label, pressed: mode === id && !atk && !combo}))},
        {title: 'Атаки', items: [
          ...Object.keys(ATTACKS).map(id => ({id, label: ATTACKS[id].label, pressed: on(id)})),
          {id: 'combo', label: 'Серия ударов', pressed: combo, accent: true}]},
      ];
    },
    status(){
      if (combo) return 'Вплотную бьёт когтями: удар выбирается случайно, два одинаковых подряд не бывает';
      if (atk && atk.id === 'leap') return 'С 2–3,6 м прыгает с когтями: 25 урона, удар через 0,34 с';
      if (atk) return 'Удар вблизи: 20 урона, попадает через 0,30 с после замаха';
      return '';
    },
    press(id){
      if (ATTACKS[id]){ combo = false; startAttack(id); return; }
      if (id === 'combo'){ combo = !combo; if (combo){ comboGap = 0; if (!atk) randomStrike(); } return; }
      combo = false; atk = null;
      if (id === 'burst' && mode !== 'burst') tBurst = 0;
      mode = id;
    },
    update(dt){
      tStance += dt; tBurst += dt;
      tRun += dt * Math.min(1, W.run * 4 + (target() === 'run' ? 1 : 0));
      const tg = target();
      for (const k in W){
        const goal = tg === k ? 1 : 0;
        W[k] += (goal - W[k]) * Math.min(1, dt * ((k === 'run' && goal === 1) ? 9 : 4));   // срывается резко, встаёт мягче
      }
      // атака поверх стойки: быстро наплывает и так же уходит в конце
      let fwd = prevFwd;
      if (atk){
        const A2 = ATTACKS[atk.id];
        atk.u += dt;
        const u = Math.min(atk.u, A2.T);
        const [P, f, lift] = A2.fn(u);
        atkPose = P; atkLift = lift; fwd = f;
        wAtk = Math.min(1, wAtk + dt / 0.07);
        if (atk.u >= A2.T){ atk = null; comboGap = 0.35; }
      } else {
        wAtk = Math.max(0, wAtk - dt / 0.15);
        atkLift = 0;
        if (combo){ comboGap -= dt; if (comboGap <= 0) randomStrike(); }
      }
      const sum = W.stance + W.run;
      const sp = stancePose(tStance), rp = runPose(tRun), wRun = W.run / sum;
      const ws = smooth(wAtk);
      const poses = [[sp[0], (1 - wRun) * (1 - ws)], [rp[0], wRun * (1 - ws)]];
      if (atkPose && ws > 0) poses.push([atkPose, ws]);
      applyPoses(B, BONES, poses); live(dt, lookAt());
      jointOpen(B, REST, uOpen);
      B.Hips.position.set(hipsRest.x + rp[1] * wRun * (1 - ws), hipsRest.y, hipsRest.z);
      // стоя и в ударе — самая низкая точка подошвы на полу; в беге таз идёт по гладкой кривой
      const ground = 1 - wRun * (1 - ws);
      B.Hips.position.y += ground * -lowestSole(model, B, A.SOLE) + (1 - ground) * rp[2];
      const sink = Math.max(0, -lowestSole(model, B, A.SOLE));
      floorFix += (Math.min(1, 6 * (1 - wRun) * wRun) * sink - floorFix) * Math.min(1, dt * 15);
      B.Hips.position.y += floorFix + atkLift * ws;
      // пол едет: в беге — со скоростью бега, в атаке — на шаг/прыжок вперёд
      ctx.scrollFloor(-A.RUN_V * W.run * dt - Math.max(0, fwd - prevFwd));
      prevFwd = atk ? fwd : 0;
      ctx.shadowAt(B.Hips, 1.0);
    },
  };
}
