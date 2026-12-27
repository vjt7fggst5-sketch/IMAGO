// Бой в приложении: загрузка, управление, кадр. Логика — game.js, картинка — *-view.js, табло и экраны — hud.js.
import {pad} from '../map/pads.js';
import {fetchBuffer} from '../shared.js';
import {parseGlb} from './skel.js';
import {createGame} from './game.js';
import {makeEnemyView} from './enemy-view.js';
import {makeGoreView} from './gore-view.js';
import {makeShards} from '../map/windows.js';
import {makeWeaponView} from './weapon-view.js';
import {makeVisor} from './visor.js';
import {makeGlass, loadGlass} from '../map/glass.js';
import {makeShade} from './shade.js';
import {makeHud, makeScreens, SET, saveSet, fromWave} from './hud.js';
import {makeCockpit} from './cockpit.js';
import {makeDials} from './dials.js';
import {makeAudio} from './audio.js';
import {castEnemies, len, sub, clamp01} from './combat.js';
import {SKY, inflate} from '../map/arena-load.js';
import {parseLimbs} from './limb-data.js';

export async function createFight(X){
  const {root, canvas, scene, camera, U} = X, coarse = !matchMedia('(hover: hover) and (pointer: fine)').matches, sun = (() => { const s = SKY.toSun, l = Math.hypot(...s); return s.map(x => x / l); })();
  const hud = makeHud(root, coarse), audio = makeAudio(SET); let shards = null, G = null, views = null, on = false, paused = true, first = true, sticky = 1, ready = null;
  const scr = makeScreens(root, coarse, {click: () => { audio.unlock(); audio.ui('click'); }, set: k => audio.set(k), gfx: () => X.look(), go: () => begin(fromWave()), resume, again: () => begin(Math.max(0, G.waves.wave)), menu: () => { calm(); scr.show('start', G); }, quit: () => close(), arsenal: () => arsenal(), back: () => scr.show(backTo, G), gun: (i, j) => { G.guns.vars[i] = j; views.gun.changed(); hud.gunChanged(); }, pics: () => views.gun.pics || {}}); let backTo = 'start';
  const inp = {fire: false, firePress: false, alt: false, altPress: false, rel: false, chain: false, chainPress: false}, held = {mouse: false, key: false, touch: new Set()}, heldA = {e: false, mouse: false, touch: false};
  const setFire = () => { const f = held.mouse || held.key || held.touch.size > 0; if (f && !inp.fire) inp.firePress = true; inp.fire = f; }, setAlt = () => { const a = heldA.e || heldA.mouse || heldA.touch; if (a && !inp.alt) inp.altPress = true; if (!a && inp.alt) inp.rel = heldA.last !== 'e'; if (a) heldA.last = heldA.e ? 'e' : 'm'; inp.alt = a; }, setChain = c => { if (c && !inp.chain) inp.chainPress = true; inp.chain = c; };
  const letGo = () => { held.mouse = held.key = heldA.e = heldA.mouse = heldA.touch = false; held.touch.clear(); setFire(); inp.alt = false; inp.rel = false; setChain(false); shut(false); };
  // ---- колесо оружия: пока держишь, время идёт в десять раз медленнее
  const openWheel = () => { if (!live() || !G.hero.alive || G.wheel) return; G.wheel = true; hud.wheel.open(G); root.classList.add('wheel-on'); audio.ui('click'); }, shut = take => { if (!G || !G.wheel) return; G.wheel = false; const s = hud.wheel.close(); root.classList.remove('wheel-on'); if (take && live()) G.guns.select(s); };

  // ---- управление
  const live = () => on && !paused;
  canvas.addEventListener('mousedown', e => { if (!live()) return; if (document.pointerLockElement !== canvas) return; if (G.wheel){ if (e.button === 0) shut(true); return; } if (e.button === 0){ held.mouse = true; setFire(); } else if (e.button === 2){ heldA.mouse = true; setAlt(); } e.preventDefault(); });
  addEventListener('mouseup', e => { if (e.button === 0){ held.mouse = false; setFire(); } else if (e.button === 2 && heldA.mouse){ heldA.mouse = false; setAlt(); } });
  addEventListener('keydown', e => { if (!on) return; if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat){ if (paused){ if (scr.cur === 'pause') resume(); } else pause(); return; } if (e.code === 'Tab') e.preventDefault(); if (paused || e.repeat) return; const c = e.code; if (c === 'Tab'){ openWheel(); return; } if (G.wheel){ if (/^Digit[1-6]$/.test(c)){ hud.wheel.pick = +c[5] - 1; shut(true); } return; } if (c === 'KeyF'){ held.key = true; setFire(); } else if (c === 'KeyE'){ heldA.e = true; setAlt(); } else if (c === 'KeyQ') setChain(true); else if (/^Digit[1-6]$/.test(c)){ G.guns.select(+c[5] - 1); } else if (c === 'KeyX') G.guns.select(G.guns.prev); });
  addEventListener('keyup', e => { const c = e.code; if (c === 'Tab') shut(true); else if (c === 'KeyF'){ held.key = false; setFire(); } else if (c === 'KeyE'){ heldA.e = false; setAlt(); } else if (c === 'KeyQ') setChain(false); });
  addEventListener('blur', () => { letGo(); if (live()) pause(); });
  canvas.addEventListener('wheel', e => { if (live()) e.preventDefault(); }, {passive: false});
  document.addEventListener('pointerlockchange', () => { if (live() && !coarse && document.pointerLockElement !== canvas) pause(); });
  const touchBtn = (name, label, key, n, size, down, up, aim) => { const b = document.createElement('button'); b.className = 'act fight-btn ' + name; b.setAttribute('aria-label', label); root.appendChild(b); const P = pad(b, key, n, size); let id = -1, x = 0, y = 0; b.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; x = e.clientX; y = e.clientY; try { b.setPointerCapture(id); } catch (_){} b.classList.add('on'); if (live()) down(e.pointerId); });
    b.addEventListener('pointermove', e => { if (e.pointerId !== id || !aim || !live()) return; X.turn(e.clientX - x, e.clientY - y, 0.0055); x = e.clientX; y = e.clientY; }); const end = e => { if (e.pointerId !== id) return; const q = id; id = -1; b.classList.remove('on'); up(q); }; b.addEventListener('pointerup', end); b.addEventListener('pointercancel', end); return P; };
  const bFire = touchBtn('fire', 'Огонь', 'f0', 1, 82, id => { held.touch.add(id); setFire(); }, id => { held.touch.delete(id); setFire(); }, true), bAlt = touchBtn('alt', 'Способность', 'a0', 1, 66, () => { heldA.touch = true; setAlt(); }, () => { heldA.touch = false; setAlt(); }, true), bChain = touchBtn('chain', 'Цепь', 'chain', 2, 66, () => setChain(true), () => setChain(false), true);
  // «Оружие»: держишь и ведёшь палец — выбор, коротко нажал — прошлое оружие
  const pGun = touchBtn('wpn', 'Оружие', 'w0', 6, 66, () => {}, () => {}, false), bGun = pGun.el; { let id = -1, x = 0, y = 0, t0 = 0; bGun.addEventListener('pointerdown', e => { if (!live()) return; id = e.pointerId; x = e.clientX; y = e.clientY; t0 = performance.now(); openWheel(); }); bGun.addEventListener('pointermove', e => { if (e.pointerId === id && G.wheel) hud.wheel.move(e.clientX - x, e.clientY - y, true); }); const up = e => { if (e.pointerId !== id) return; id = -1; if (!G || !G.wheel) return; const quick = !hud.wheel.moved && performance.now() - t0 < 260; shut(e.type === 'pointerup' && !quick); if (quick && e.type === 'pointerup' && live()) G.guns.select(G.guns.prev); }; bGun.addEventListener('pointerup', up); bGun.addEventListener('pointercancel', up); }
  hud.el.querySelector('.fh-wheel').addEventListener('pointerdown', e => { if (!G || !G.wheel) return; const r = root.getBoundingClientRect(), k = hud.wheel.at(e.clientX - r.left, e.clientY - r.top); e.preventDefault(); e.stopPropagation(); if (k >= 0){ hud.wheel.pick = k; shut(true); } });      // или вторым пальцем прямо по сектору
  if (coarse){ let ft = 0; hud.onGun = (v, k, slot) => { bFire.icon('f' + k); bAlt.icon('a' + k); pGun.icon('w' + k); pGun.only(slot); bFire.cls('fast', slot === 0 || slot === 2); bAlt.el.setAttribute('aria-label', 'Способность: ' + v.a.toLowerCase()); pGun.el.setAttribute('aria-label', 'Оружие: ' + v.t); };
    hud.onReady = (k, arms, D, dt) => { X.pads.tick(G.hero.S, dt); bAlt.seg(0, k); bAlt.cls('off', k < 1); arms.forEach((a, i) => bChain.seg(i, a.st === 'idle' || a.st === 'back' ? a.charge : 0)); bChain.cls('off', !arms.some(a => (a.st === 'idle' || a.st === 'back') && a.charge >= 1)); if ((ft += dt) > 0.032){ ft = 0; bFire.seg(0, D.gun.k); bFire.cls('hot', D.gun.hot > 0.5); } }; }
  root.querySelector('.fh-pause').addEventListener('click', () => { if (live()) pause(); });

  // ---- загрузка
  async function load(){
    scr.show('load'); const names = ['pawn', 'agnec', 'mage', 'archer', 'hive'], done = {}; const rep = () => scr.progress(0.75 * Object.values(done).reduce((a, b) => a + b, 0) / (names.length + 1), 'Статуи просыпаются…');
    const [bufs, nav, under, spawn, fist, LB] = await Promise.all([Promise.all(names.map(n => fetchBuffer('models/' + n + '.glb', k => { done[n] = k; rep(); }))), fetchBuffer('arena/nav.bin'), fetchBuffer('arena/under.bin'), fetch('arena/spawn.txt').then(r => r.text()), fetchBuffer('models/mage-fist.bin'), fetchBuffer('models/limbs.bin').then(inflate).then(parseLimbs).catch(e => { console.warn('куски', e); return null; })]);
    const glbs = {}; names.forEach((n, i) => { glbs[n] = parseGlb(bufs[i]); }); scr.progress(0.8, 'Собираю бой…'); await new Promise(r => setTimeout(r, 30));
    const ui = {coarse, sfx: audio, view: null, marker: (w, k) => hud.marker(w, k), onWave: (i, boss) => { if (boss){ hud.boss('ПАСТЫРЬ'); audio.ui('bossin'); } audio.music(boss ? 'boss' : i < 2 ? 'fight1' : 'fight2'); }, onCleared: () => {},
      onDeath: () => { letGo(); audio.music('dead'); setTimeout(() => { if (on && G.hero.dead) end('dead'); }, 2300); }, onWin: () => { shut(false); audio.music('calm'); audio.ui('win'); setTimeout(() => { if (on && G.waves.st === 'won') end('won'); }, 4000); }, onBoss: () => {}, onBossPhase: () => { hud.boss('ПАСТЫРЬ В ЯРОСТИ'); audio.boss2(); }, onWeapon: () => { if (views) views.gun.changed(); }};
    const wv = await makeWeaponView(X, U, coarse); ui.view = wv; const spots = await fetch('arena/barrels.json').then(r => r.json()).catch(() => []); shards = X.win ? makeShards(scene, U, coarse) : null; ui.city = {pane: (i, k, v) => X.win && X.win.set(i, k, v), glass: (i, k, v) => X.glass && X.glass.set(i, k, v), lamp: (i, v) => X.lamp(i, v), shard: (p, v, s) => shards ? shards.put(G, p, v, s) : null, clear: () => { if (shards) shards.clear(); if (X.frac) X.frac.clear(); }, frac: X.frac, tv: X.tv ? {hit: (i, x, y, big) => X.tv.hit(i, x, y, X.tv.U.uTime.value, big), kill: i => X.tv.kill(i, X.tv.U.uTime.value), clear: () => X.tv.clear()} : null, bit: (p, v, s, n) => { if (shards) shards.bit(G, p, v, s, n); }}; ui.cars = {move: p => X.glass && X.glass.move(p)}; wv.L.sun = sun; G = createGame({world: X.world, meta: X.META, nav, under, spawn, glbs, limbs: LB, city: {panes: X.win ? X.win.panes : [], clear: X.glass ? X.glass.panes : [], lights: X.lit, tvs: X.tv ? X.tv.tvs : [], spots, pats: X.frac ? X.frac.pats : null}, cars: X.cars ? X.cars.hang : []}, ui); if (X.cars) X.cars.use(G.cars.cars); G.guns.vars = SET.vars.slice(0, 6); wv.bind(G); const skins = wv.fit(); scr.progress(0.88); await new Promise(r => setTimeout(r, 20));
    views = {gun: wv, enemy: await makeEnemyView(scene, U, glbs, G.kinds, X.sunMap, undefined, LB, coarse ? 40 : 84), gore: await makeGoreView(scene, U, G, fist, X.sunMap), visor: null, shade: makeShade(scene, G, sun)}; views.visor = makeVisor(views.gore.fx.scene, views.gore.uBl); views.glass = makeGlass(views.gore.fx.scene, audio); await loadGlass(X.renderer).catch(e => { console.warn('стекло', e); views.glass.on = -1; }); api.fx = views.gore.fx; scr.progress(0.94, 'Настраиваю звук…'); await audio.load(k => scr.progress(0.94 + 0.06 * k)); await Promise.all([wv.icons(hud).catch(e => console.warn(e)), skins]); hud.ck = await makeCockpit(X.renderer, coarse, X.META.neon || []); const dl = makeDials(hud.el.querySelector('.fh-ck'), coarse); await dl.load.catch(() => {}); hud.dials = dl; try { await document.fonts.load('20px Pribor', 'А0'); } catch (_){} api.G = G; first = false; setLook(X.q); await warm();
  }
  // прогрев: один кадр, где есть всё — враги, органы, оружие, магия. Видеокарта соберёт все шейдеры сейчас, а не посреди боя
  let warming = false;
  async function warm(){
    scr.progress(1, 'Разогреваю видеокарту…'); await new Promise(r => setTimeout(r, 60)); const V = views, vis = [V.enemy, V.gore, V.gun, V.shade];
    try { warming = true; if (X.cars) X.cars.warm = true; for (const v of vis) v.show(true); V.visor.mesh.visible = V.glass.mesh.visible = true; V.enemy.warm = V.gore.warm = V.gun.warm = true; G.gore.gib([0, -99, 0], [0, 0, 0], 0.001, 0); G.setAim(X.yaw, X.pitch); draw(0, 0.016); X.paint(); } catch (e){ console.warn('прогрев', e); }
    V.enemy.warm = V.gore.warm = V.gun.warm = warming = false; if (X.cars) X.cars.warm = false; for (const v of vis) v.show(on); V.visor.mesh.visible = on; V.glass.clear(); G.gore.clear();
  }
  function begin(wave){ audio.unlock(); G.start(wave, SET.diff); X.setLook(G.hero.S.yaw, 0); X.reset(); views.visor.clear(); views.glass.clear(); letGo(); hud.boss('ПАСТЫРЬ'); hud.boot(); scr.show(''); paused = false; audio.music('calm'); audio.pause(false); lock(); }
  const lock = () => { if (!coarse && canvas.requestPointerLock){ try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (_){} } };
  function pause(){ if (!on || paused || scr.cur) return; if (G.hero.dead || G.waves.st === 'won') { return; } paused = true; letGo(); scr.show('pause', G); audio.pause(true); if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); }
  function resume(){ scr.show(''); paused = false; audio.pause(false); lock(); }
  function end(n){ paused = true; letGo(); const s = Math.round(G.score); if (s > SET.best){ SET.best = s; saveSet(); } scr.show(n, G); if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); }
  // настройки графики, которые живут в бою: кровь, куски, тени, стекло
  function setLook(q){ if (!views || !G || !q) return; G.gore.set(q.blood, q.gibs, q.keep); G.shells.set(Math.round(q.gibs * 0.6), q.keep); if (G.limb) G.limb.set(Math.round(Math.min(coarse ? 26 : 60, 5 + q.gibs * 0.11)), q.bodies); views.shade.mode = q.shadow > 1 ? 2 : q.shadow; views.visor.lens = q.lens; if (views.glass.on >= 0) views.glass.on = q.crack; }
  function calm(){ G.start(0, SET.diff); G.waves.st = 'idle'; audio.music('calm'); }
  async function open(){
    on = true; paused = true; root.classList.add('fighting'); X.herd.visible = false; X.controls.enabled = false; if (X.hero) X.hero.show(true); hud.show(true);
    if (first){ try { ready = ready || load(); await ready; } catch (e){ ready = null; close(); throw e; } } if (!on) return; views.enemy.show(true); views.shade.show(true); views.gore.show(true); views.visor.mesh.visible = true; views.gun.show(true); calm(); X.setLook(G.hero.S.yaw, 0); X.reset(); scr.show('start', G);
  }
  function close(){ if (!on) return; on = false; paused = true; letGo(); if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); scr.show(''); hud.show(false); root.classList.remove('fighting'); X.herd.visible = true; X.controls.enabled = true; if (X.hero) X.hero.show(false); if (views){ views.enemy.show(false); views.shade.show(false); views.gore.show(false); views.visor.mesh.visible = false; views.glass.clear(); views.gun.show(false); if (G) { G.city.reset(); G.city.off(); G.cars.reset(); } } audio.stop(); X.leave(); }
  function arsenal(){ backTo = scr.cur; scr.show('arsenal', G); }

  const dark = {fall: 0};
  function look(S, dt){ const h = G.hero; views.gun.before(dt); dark.fall += ((h.dead ? 1 : 0) - dark.fall) * Math.min(1, dt * (h.dead ? 5 : 20)); X.feel(S, dt, curMx, h.shake, views.gun, dark.fall); const c = camera.position; G.setAim(X.yaw, X.pitch, [c.x, c.y, -c.z]); }
  let curMx = 0, T = 0;
  function frame(dt){
    if (!G || !views){ return; } if (paused && !(G.hero.dead || G.waves.st === 'won')){ if (T === 0 || scr.cur === 'start') idle(dt); return; }
    const I = X.moveInput(); curMx = I.mx; I.yaw = X.yaw; if (G.wheel){ I.jump = I.dash = false; if (!G.hero.alive) shut(false); } if (paused){ I.jump = I.dash = false; I.mx = I.mz = 0; } Object.assign(I, inp); inp.firePress = inp.altPress = inp.chainPress = inp.rel = false; if (G.wheel) I.fire = I.firePress = I.alt = I.altPress = I.rel = I.chain = I.chainPress = false; T += dt;
    G.tick(dt, I, look); draw(G.dt, dt); if (coarse){ const o = G.hero.eye, d = G.hero.fwd, L = castEnemies(G, o, d, 60, 0.7); sticky = L.length && L[0].e ? 0.55 : 1; }
  }
  function idle(dt){ G.setAim(X.yaw, X.pitch); views.gun.before(dt); X.feel(G.hero.S, dt, 0, 0, views.gun, 0); draw(0, dt); T += dt; }
  function draw(dt, real){
    camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert(); views.enemy.update(G, camera, sun, dt); views.gun.after(dt, camera); views.gore.update(camera, dt, (b, t) => { G.guns.draw(b, t); views.gun.draw(b, t); }); X.live.set(views.gore.batch.lamps, views.gore.batch.nl, camera); views.shade.update(dt); if (shards) shards.now = G.t; if (X.frac) X.frac.tick([camera.position.x, camera.position.y, -camera.position.z], dt, G.t); views.visor.update(G, real, camera.aspect); const [w, h] = X.size; hud.update(G, real, camera, w, h); if (hud.ck){ hud.ck.update(G, real, sun, views.gore.batch.lamps, views.gore.batch.nl, hud.mv, 1); views.gun.L.uSunK.value = hud.ck.light.sun; views.glass.update(G, dt, camera, X.U.uSun.value, hud.ck.light, X.canvas.height); } audio.tick(G, real);
    for (const q of G.gore.splats || []) if (views.visor.lens) views.visor.splat(...q); if (G.gore.splats) G.gore.splats.length = 0;
  }
  const api = {X, look: setLook, get shadows(){ return warming || !!G && (G.enemies.length > 0 || G.gore.gibs.length > 0); }, meter(f, low, size){ hud.meter(f, low, size); scr.meter(f, low, size); }, overlay(){ if (on && hud.ck && G){ hud.ck.render(); hud.dial(); } }, get on(){ return on; }, get paused(){ return paused; }, get wheel(){ return !!(G && G.wheel); }, fx: null, wheelMove(dx, dy){ hud.wheel.move(dx, dy, false); }, get sens(){ return SET.sens * sticky * (views ? 1 - 0.42 * views.gun.zoom : 1); }, G: null, open, close, pause, frame, begin, hud, audio, scr, get views(){ return views; }, inp};
  window.IMAGO_FIGHT = api; window.LOOK = (y, p) => X.setLook(y, p); return api;
}
