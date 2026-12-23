// Лучник: большой Агнец с двумя гранёными мраморными крыльями и красной повязкой на глазах. Всё время в воздухе:
// парит, летает с креном, стреляет из невидимого лука энергетическими стрелами (одиночный выстрел и залп из трёх),
// уходит рывком вбок; сбитый — падает, жёстко приземляется и снова взлетает. Здоровья средне: сбивается прыжком или издалека.
import {makeLive} from './live.js';
import {Vector3} from 'three';
import * as THREE from 'three';
import {A, BONES, flapShape, hover, fly, shot, volley, dash, down, bob, smooth} from '../anim/archer-anim.js';
import {loadModel, applyPoses, jointOpen, restDirs} from '../shared.js';
import * as E from '../fx/energy.js';
import {makeLayer, V} from '../fx/layer.js';

const DUR = {shot: A.SHOT_T, volley: A.VOLLEY_T, dash: A.DASH_T, down: A.DOWN_T};
const FLY_X = 1.3, FLY_Z = 2.2, FLY_W = 0.55;          // восьмёрка полёта (вид сверху): вбок немного, к игроку и от него — сильнее, чтобы не уходил из кадра
const LIGHT = new THREE.Vector3(-0.4, 0.85, 0.2).normalize();

// гранёный свет на крыльях и повязке: нормаль грани из производных (плоские грани, как у модели), свет сверху-слева;
// крыло поворачивается — грани вспыхивают и гаснут
function facetShade(mat, amb){
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 fn = normalize(cross(dFdx(vWP), dFdy(vWP)));
        if (dot(fn, cameraPosition - vWP) < 0.0) fn = -fn;
        float lam = max(dot(fn, vec3(${LIGHT.x.toFixed(4)}, ${LIGHT.y.toFixed(4)}, ${LIGHT.z.toFixed(4)})), 0.0);
        diffuseColor.rgb *= ${amb.toFixed(2)} + ${(1 - amb).toFixed(2)} * lam;`);
  };
  mat.needsUpdate = true;
}

export async function create(ctx, onProgress){
  const {model, B, uOpen, gltf} = await loadModel('archer', onProgress);
  const REST = restDirs(A.REST);
  const live = makeLive(B, BONES, 'archer'), eyeAt = new Vector3(), lookAt = () => { if (!ctx.camera) return null; eyeAt.copy(ctx.camera.position); model.worldToLocal(eyeAt); return [eyeAt.x, eyeAt.y, eyeAt.z]; };
  const hipsRest = B.Hips.position.clone();
  model.traverse(o => {
    if (!o.isMesh) return;
    if (o.name === 'Archer_Wings'){ const m = o.material; if (m.map){ m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping; } facetShade(m, 0.62); }
    if (o.name === 'Archer_Band'){ facetShade(o.material, 0.5); }
  });

  // ---- эффекты
  const fx = new THREE.Group(); ctx.scene.add(fx);
  const layer = makeLayer({scene: fx, camera: ctx.camera});
  const flying = [];                      // летящие стрелы {p — хвост, dir, t, seed}
  let dustT = -1; const dustAt = [0, 0, 0];
  const grip = new THREE.Vector3(...A.GRIP), nock = new THREE.Vector3(...A.NOCK);
  const pG = new THREE.Vector3(), pN = new THREE.Vector3(), dv = new THREE.Vector3();

  function placeArrow(){                  // между кистью с луком и пальцами на тетиве: pN — хвост, dv — куда, длина
    B.Hand_L.localToWorld(pG.copy(grip)); B.Hand_R.localToWorld(pN.copy(nock));
    dv.subVectors(pG, pN); const len = dv.length(); dv.normalize(); return len + 0.12;
  }
  function fire(){ placeArrow(); flying.push({p: pN.clone(), dir: dv.clone(), t: 0, seed: 1 + Math.random() * 60}); }

  // ---- состояние
  let mode = 'hover', act = null, t = 0, phase = 0, tau = 0, ww = 0, dashSide = 1;
  const anchor = new THREE.Vector3();       // точка, где он парит
  const pos = new THREE.Vector3(), flyPos = new THREE.Vector3();
  let groundY = 0, downStartY = A.HOVER_Y;
  const sv = new THREE.Vector3();
  const lowest = () => {
    model.updateMatrixWorld(true);
    let low = 1e9;
    for (const side of ['R', 'L']) for (const [bone, pt] of A.SOLE[side]){ sv.set(pt[0], pt[1], pt[2]); B[bone].localToWorld(sv); low = Math.min(low, sv.y); }
    return low;
  };
  const pathAt = (tt, out) => out.set(FLY_X * Math.sin(FLY_W * tt), 0.45 * Math.sin(0.7 * tt), FLY_Z * Math.sin(2 * FLY_W * tt));

  function start(type){
    if (act && act.type === 'down') return;                         // сбитый сначала поднимется
    if (ww > 0.05){ pathAt(tau, anchor); anchor.y = 0; }            // летел — зависает там, где был
    act = {type, u: 0, fired: 0, s: 1, y0: pos.y};
    if (type === 'dash'){
      act.s = anchor.x > 0.6 ? -1 : anchor.x < -0.6 ? 1 : dashSide; dashSide = -act.s;
    }
  }

  const ch = {
    group: model, title: 'Лучник', subtitle: 'Крылатый Агнец · невидимый лук',
    view: {target: [0, 3.3, 0], dist: 18.5},
    buttons(){
      const on = id => !!act && act.type === id;
      return [{id: 'hover', label: 'Парит', pressed: mode === 'hover' && !act}, {id: 'fly', label: 'Летает', pressed: mode === 'fly' && !act},
              {id: 'shot', label: 'Выстрел', pressed: on('shot')}, {id: 'volley', label: 'Залп', pressed: on('volley')},
              {id: 'dash', label: 'Рывок', pressed: on('dash')}, {id: 'down', label: 'Сбит', pressed: on('down'), accent: true}];
    },
    status(){
      if (act && act.type === 'down') return 'Сбит · падает, приземляется и снова взлетает';
      return 'В воздухе · стреляет сверху · ХП средне: сбить прыжком или издалека';
    },
    press(id){
      if (id === 'hover' || id === 'fly'){
        if (act && act.type === 'down') return;
        if (mode !== id && id === 'fly'){ tau = Math.asin(Math.max(-1, Math.min(1, anchor.x / FLY_X))) / FLY_W; }
        mode = id; if (act && act.type !== 'dash') act = null; return;
      }
      start(id);
    },
    update(dt){
      t += dt;
      // фаза взмаха: частота по режиму (полёт чаще, после взлёта — ещё чаще)
      let per = A.PERIOD.hover + (A.PERIOD.fly - A.PERIOD.hover) * ww;
      if (act && act.type === 'down' && act.u > A.TAKE) per = A.PERIOD.climb;
      phase += dt / per;
      const flyGoal = mode === 'fly' && !act ? 1 : 0;
      ww += (flyGoal - ww) * Math.min(1, dt * 1.6);
      if (act){ act.u += dt; }
      // ---- поза
      let P, w, off;
      tau += dt * ww;
      const vx = FLY_X * FLY_W * Math.cos(FLY_W * tau), ax = -FLY_X * FLY_W * FLY_W * Math.sin(FLY_W * tau);
      const bank = Math.max(-26, Math.min(26, -40 * ax)) * ww, turn = 14 * vx / (FLY_X * FLY_W) * ww;
      const [Ph, Wh, oh] = hover(t, phase);
      if (act){
        const u = act.u;
        if (act.type === 'shot') [P, w, off] = shot(u, t, phase);
        else if (act.type === 'volley') [P, w, off] = volley(u, t, phase);
        else if (act.type === 'dash') [P, w, off] = dash(u, t, phase, act.s);
        else [P, w, off] = down(u, t, phase);
        applyPoses(B, BONES, [[P, 1]]);
      } else if (ww > 0.01){
        const [Pf] = fly(t, phase, bank, turn, Math.abs(vx) / (FLY_X * FLY_W));
        applyPoses(B, BONES, [[Ph, 1 - ww], [Pf, ww]]);
        off = [0, bob(phase, 1 + 0.15 * ww), 0];
      } else {
        applyPoses(B, BONES, [[Ph, 1]]);
        off = oh;
      }
      live(dt, lookAt());
      jointOpen(B, REST, uOpen);
      // ---- где он: парит у точки, летает восьмёркой, рывок — смещение; сбит — падает на пол и встаёт с него
      pathAt(tau, flyPos);
      pos.set(anchor.x + (flyPos.x - anchor.x) * ww, flyPos.y * ww, anchor.z + (flyPos.z - anchor.z) * ww);
      let y = A.HOVER_Y + off[1] + pos.y, x = pos.x, z = pos.z;
      if (act && act.type === 'dash') x += off[0];
      if (act && act.type === 'down'){
        B.Hips.position.set(hipsRest.x + x, hipsRest.y, hipsRest.z + z);
        const g = -lowest();                                          // при таком подъёме стопы на полу
        const [air, fallk, bb] = off, u = act.u;
        if (u < A.HIT_T){ y = A.HOVER_Y + bb; downStartY = y; }
        else if (u < A.LAND) y = downStartY + (g - downStartY) * fallk;
        else if (u < A.TAKE + 0.15) y = g;
        else y = g + (A.HOVER_Y + bb - g) * air;
        if (u >= A.LAND && act.fired === 0){ act.fired = 1; dustT = 0; }
      }
      B.Hips.position.set(hipsRest.x + x, hipsRest.y + y, hipsRest.z + z);
      model.updateMatrixWorld(true);

      // ---- стрелы
      let hold = 0;
      if (act && act.type === 'shot'){
        const u = act.u;
        hold = u > A.SHOT_NOCK - 0.12 && u < A.SHOT_FIRE ? smooth((u - A.SHOT_NOCK + 0.12) / 0.2) * (0.45 + 0.55 * smooth((u - A.SHOT_NOCK) / (A.SHOT_FULL - A.SHOT_NOCK))) : 0;
        if (u >= A.SHOT_FIRE && act.fired === 0){ act.fired = 1; fire(); }
      } else if (act && act.type === 'volley'){
        const u = act.u;
        A.VOLLEY.forEach(([a, b, f], i) => {
          if (u > a - 0.08 && u < f) hold = smooth((u - a + 0.08) / 0.12) * (0.45 + 0.55 * smooth((u - a) / (b - a)));
          if (u >= f && act.fired === i){ act.fired = i + 1; fire(); }
        });
      }
      const b = layer.begin();
      if (hold > 0.01){ const l = placeArrow(); E.arrow(b, V(pN), V(dv), l, t, hold, 3); }
      for (let i = flying.length - 1; i >= 0; i--){
        const f = flying[i]; f.t += dt; f.p.addScaledVector(f.dir, 38 * dt);
        E.arrow(b, V(f.p), V(f.dir), 1.25, t, 1, f.seed, true, f.t, E.PAL.blood, Math.max(0, 1 - Math.max(0, f.t - 0.55) / 0.2));
        if (f.t < 0.55){ sv.copy(f.p).addScaledVector(f.dir, -38 * f.t + 0.9); E.burst(b, V(sv), V(f.dir), f.t, 0.24, E.PAL.blood, f.seed); }
        if (f.t > 0.75) flying.splice(i, 1);
      }
      // ---- приземление: трещины, волна пыли
      if (dustT >= 0){
        if (dustT === 0){ B.Hips.getWorldPosition(sv); dustAt[0] = sv.x; dustAt[2] = sv.z; }
        dustT += dt; E.slam(b, dustAt, dustT, 3.6, 0.6, 4, E.PAL.dust, 0.9);
        if (dustT > 1.5) dustT = -1;
      }
      layer.end(dt);
      if (act && act.u >= DUR[act.type]){
        if (act.type === 'dash') anchor.x += act.s * A.DASH_X;
        act = null;
      }
      // после рывков он понемногу возвращается к середине (чтобы не улететь из кадра)
      if (!act && ww < 0.05){ anchor.x += (0 - anchor.x) * Math.min(1, dt * 0.6); anchor.z += (0 - anchor.z) * Math.min(1, dt * 0.6); }
      ctx.shadowAt(B.Hips, 0.55);
    },
    show(on){
      fx.visible = on;
    },
  };
  return ch;
}
