// Бой в приложении: загрузка, управление, кадр. Логика — game.js, картинка — *-view.js, табло и экраны — hud.js.
import {fetchBuffer} from '../shared.js';
import {parseGlb} from './skel.js';
import {createGame} from './game.js';
import {makeEnemyView} from './enemy-view.js';
import {makeGoreView} from './gore-view.js';
import {makeWeaponView} from './weapon-view.js';
import {makeVisor} from './visor.js';
import {makeHud, makeScreens, SET, saveSet} from './hud.js';
import {makeAudio} from './audio.js';
import {castEnemies, len, sub, clamp01} from './combat.js';
import {SKY} from '../map/arena-load.js';

export async function createFight(X){
  const {root, canvas, scene, camera, U} = X, coarse = !matchMedia('(hover: hover) and (pointer: fine)').matches, sun = (() => { const s = SKY.toSun, l = Math.hypot(...s); return s.map(x => x / l); })();
  const hud = makeHud(root, coarse), audio = makeAudio(SET); let G = null, views = null, on = false, paused = true, acc = 0, first = true, sticky = 1, ready = null;
  const scr = makeScreens(root, coarse, {click: () => { audio.unlock(); audio.ui('click'); }, set: k => audio.set(k), go: () => begin(SET.wave), resume, again: () => begin(Math.max(0, G.waves.wave)), menu: () => { calm(); scr.show('start', G); }, quit: () => close(), arsenal: () => arsenal(), back: () => scr.show(backTo, G), gun: (i, j) => { G.guns.vars[i] = j; views.gun.changed(); views.gun.refresh(); }, pics: () => views.gun.pics || {}}); let backTo = 'start';
  const inp = {fire: false, firePress: false, alt: false, altPress: false, rel: false, chain: false, chainPress: false}, held = {mouse: false, key: false, touch: new Set()}, heldA = {e: false, mouse: false, touch: false};
  const setFire = () => { const f = held.mouse || held.key || held.touch.size > 0; if (f && !inp.fire) inp.firePress = true; inp.fire = f; }, setAlt = () => { const a = heldA.e || heldA.mouse || heldA.touch; if (a && !inp.alt) inp.altPress = true; if (!a && inp.alt) inp.rel = heldA.last !== 'e'; if (a) heldA.last = heldA.e ? 'e' : 'm'; inp.alt = a; }, setChain = c => { if (c && !inp.chain) inp.chainPress = true; inp.chain = c; };
  const letGo = () => { held.mouse = held.key = heldA.e = heldA.mouse = heldA.touch = false; held.touch.clear(); setFire(); inp.alt = false; inp.rel = false; setChain(false); };

  // ---- управление
  const live = () => on && !paused;
  canvas.addEventListener('mousedown', e => { if (!live()) return; if (document.pointerLockElement !== canvas) return; if (e.button === 0){ held.mouse = true; setFire(); } else if (e.button === 2){ heldA.mouse = true; setAlt(); } e.preventDefault(); });
  addEventListener('mouseup', e => { if (e.button === 0){ held.mouse = false; setFire(); } else if (e.button === 2 && heldA.mouse){ heldA.mouse = false; setAlt(); } });
  addEventListener('keydown', e => { if (!on) return; if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat){ if (paused){ if (scr.cur === 'pause') resume(); } else pause(); return; } if (paused) return; if (e.repeat) return; const c = e.code; if (c === 'KeyF'){ held.key = true; setFire(); } else if (c === 'KeyE'){ heldA.e = true; setAlt(); } else if (c === 'KeyQ') setChain(true); else if (/^Digit[1-5]$/.test(c)){ G.guns.select(+c[5] - 1); } else if (c === 'KeyX') G.guns.select(G.guns.prev); else if (c === 'Tab') e.preventDefault(); });
  addEventListener('keyup', e => { const c = e.code; if (c === 'KeyF'){ held.key = false; setFire(); } else if (c === 'KeyE'){ heldA.e = false; setAlt(); } else if (c === 'KeyQ') setChain(false); });
  addEventListener('blur', () => { letGo(); if (live()) pause(); });
  canvas.addEventListener('wheel', e => { if (!live()) return; e.preventDefault(); acc += e.deltaY; if (Math.abs(acc) > 120){ const n = G.guns.slot + Math.sign(acc); acc = 0; G.guns.select((n + 5) % 5); } }, {passive: false});
  document.addEventListener('pointerlockchange', () => { if (live() && !coarse && document.pointerLockElement !== canvas) pause(); });
  const touchBtn = (name, cls, txt, down, up, aim) => { const b = document.createElement('button'); b.className = 'act fight-btn ' + cls; b.textContent = txt; root.appendChild(b); let id = -1, x = 0, y = 0; b.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; x = e.clientX; y = e.clientY; try { b.setPointerCapture(id); } catch (_){} b.classList.add('on'); if (live()) down(e.pointerId); });
    b.addEventListener('pointermove', e => { if (e.pointerId !== id || !aim || !live()) return; X.turn(e.clientX - x, e.clientY - y, 0.0055); x = e.clientX; y = e.clientY; }); const end = e => { if (e.pointerId !== id) return; const q = id; id = -1; b.classList.remove('on'); up(q); }; b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); return b; };
  const bFire = touchBtn('fire', 'fire', 'Огонь', id => { held.touch.add(id); setFire(); }, id => { held.touch.delete(id); setFire(); }, true), bAlt = touchBtn('alt', 'alt', 'Сила', () => { heldA.touch = true; setAlt(); }, () => { heldA.touch = false; setAlt(); }, true), bChain = touchBtn('chain', 'chain', 'Цепь', () => setChain(true), () => setChain(false), true);
  hud.slots.forEach((b, i) => b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); if (live()) G.guns.select(i); })); root.querySelector('.fh-pause').addEventListener('click', () => { if (live()) pause(); });

  // ---- загрузка
  async function load(){
    scr.show('load'); const names = ['pawn', 'agnec', 'mage', 'archer', 'hive'], done = {}; const rep = () => scr.progress(0.75 * Object.values(done).reduce((a, b) => a + b, 0) / (names.length + 1), 'Статуи просыпаются…');
    const [bufs, nav, under, spawn, fist] = await Promise.all([Promise.all(names.map(n => fetchBuffer('models/' + n + '.glb', k => { done[n] = k; rep(); }))), fetchBuffer('arena/nav.bin'), fetchBuffer('arena/under.bin'), fetch('arena/spawn.txt').then(r => r.text()), fetchBuffer('models/mage-fist.bin')]);
    const glbs = {}; names.forEach((n, i) => { glbs[n] = parseGlb(bufs[i]); }); scr.progress(0.8, 'Собираю бой…'); await new Promise(r => setTimeout(r, 30));
    const ui = {coarse, sfx: audio, view: null, marker: (w, k) => hud.marker(w, k), onWave: (i, boss, ro) => { hud.banner(boss ? 'ПАСТЫРЬ' : 'ВОЛНА ' + (i + 1), ro, boss ? 4 : 3, boss ? 'boss' : ''); audio.ui(boss ? 'bossin' : 'wave'); audio.music(boss ? 'boss' : i < 2 ? 'fight1' : 'fight2'); }, onCleared: () => { hud.banner('ОТБИТО', 'здоровье восстановлено', 2.4, 'ok'); audio.ui('clear'); audio.music('calm'); },
      onDeath: () => { letGo(); audio.music('dead'); setTimeout(() => { if (on && G.hero.dead) end('dead'); }, 2300); }, onWin: () => { hud.banner('ПЛОЩАДЬ ЧИСТА', '', 4, 'ok'); audio.music('calm'); audio.ui('win'); setTimeout(() => { if (on && G.waves.st === 'won') end('won'); }, 5000); }, onBoss: () => {}, onBossPhase: () => { hud.banner('ПАСТЫРЬ В ЯРОСТИ', 'мясо открыто — бей', 3, 'boss'); audio.boss2(); }, onWeapon: () => { if (views){ views.gun.changed(); views.gun.refresh(); } SET.vars = G.guns.vars.slice(); saveSet(); }};
    const wv = await makeWeaponView(X, U, coarse); ui.view = wv; G = createGame({world: X.world, meta: X.META, nav, under, spawn, glbs}, ui); G.guns.vars = (SET.vars || [0, 0, 0, 0, 0]).slice(0, 5); wv.bind(G); scr.progress(0.88); await new Promise(r => setTimeout(r, 20));
    views = {gun: wv, enemy: await makeEnemyView(scene, U, glbs, G.kinds), gore: await makeGoreView(scene, U, G, fist), visor: makeVisor(scene)}; scr.progress(0.94, 'Настраиваю звук…'); await audio.load(k => scr.progress(0.94 + 0.06 * k)); wv.icons(hud); api.G = G; first = false;
  }
  function begin(wave){ audio.unlock(); G.start(wave, SET.diff); X.setLook(G.hero.S.yaw, 0); X.reset(); views.visor.clear(); letGo(); hud.banner('ПРИГОТОВЬСЯ', 'сойди с места — и начнётся', 3); scr.show(''); paused = false; audio.music('calm'); audio.pause(false); lock(); }
  const lock = () => { if (!coarse && canvas.requestPointerLock){ try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_){} } };
  function pause(){ if (!on || paused || scr.cur) return; if (G.hero.dead || G.waves.st === 'won') { return; } paused = true; letGo(); scr.show('pause', G); audio.pause(true); if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); }
  function resume(){ scr.show(''); paused = false; audio.pause(false); lock(); }
  function end(n){ paused = true; letGo(); const s = Math.round(G.score); if (s > SET.best){ SET.best = s; saveSet(); } scr.show(n, G); if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); }
  function calm(){ G.start(0, SET.diff); G.waves.st = 'idle'; audio.music('calm'); }
  async function open(){
    on = true; paused = true; root.classList.add('fighting'); X.herd.visible = false; X.controls.enabled = false; if (X.hero) X.hero.show(true); hud.show(true);
    if (first){ try { ready = ready || load(); await ready; } catch (e){ ready = null; close(); throw e; } } if (!on) return; views.enemy.show(true); views.gore.show(true); views.visor.mesh.visible = true; views.gun.show(true); calm(); X.setLook(G.hero.S.yaw, 0); X.reset(); scr.show('start', G);
  }
  function close(){ if (!on) return; on = false; paused = true; letGo(); if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); scr.show(''); hud.show(false); root.classList.remove('fighting'); X.herd.visible = true; X.controls.enabled = true; if (X.hero) X.hero.show(false); if (views){ views.enemy.show(false); views.gore.show(false); views.visor.mesh.visible = false; views.gun.show(false); } audio.stop(); X.leave(); }
  function arsenal(){ backTo = scr.cur; scr.show('arsenal', G); }

  const dark = {fall: 0};
  function look(S, dt){ const h = G.hero; views.gun.before(dt); dark.fall += ((h.dead ? 1 : 0) - dark.fall) * Math.min(1, dt * (h.dead ? 5 : 20)); X.feel(S, dt, curMx, h.shake, views.gun, dark.fall); const c = camera.position; G.setAim(X.yaw, X.pitch, [c.x, c.y, -c.z]); }
  let curMx = 0, T = 0;
  function frame(dt){
    if (!G || !views){ return; } if (paused && !(G.hero.dead || G.waves.st === 'won')){ if (T === 0 || scr.cur === 'start') idle(dt); return; }
    const I = X.moveInput(); curMx = I.mx; I.yaw = X.yaw; if (paused){ I.jump = I.dash = false; I.mx = I.mz = 0; } Object.assign(I, inp); inp.firePress = inp.altPress = inp.chainPress = inp.rel = false; T += dt;
    G.tick(dt, I, look); draw(G.dt, dt); if (coarse){ const o = G.hero.eye, d = G.hero.fwd, L = castEnemies(G, o, d, 60, 0.7); sticky = L.length && L[0].e ? 0.55 : 1; }
  }
  function idle(dt){ G.setAim(X.yaw, X.pitch); views.gun.before(dt); X.feel(G.hero.S, dt, 0, 0, views.gun, 0); draw(0, dt); T += dt; }
  function draw(dt, real){
    camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert(); views.enemy.update(G, camera, sun, dt); views.gun.after(dt, camera); views.gore.update(camera, dt, (b, t) => { G.guns.draw(b, t); views.gun.draw(b, t); }); views.visor.update(G, real, camera.aspect); const [w, h] = X.size; hud.update(G, real, camera, w, h); audio.tick(G, real);
    for (const q of G.gore.splats || []) views.visor.splat(...q); if (G.gore.splats) G.gore.splats.length = 0;
  }
  const api = {get on(){ return on; }, get paused(){ return paused; }, get sens(){ return SET.sens * sticky; }, G: null, open, close, pause, frame, begin, hud, audio, scr, get views(){ return views; }, inp};
  window.IMAGO_FIGHT = api; window.LOOK = (y, p) => X.setLook(y, p); return api;
}
