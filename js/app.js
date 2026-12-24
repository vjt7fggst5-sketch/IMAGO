// IMAGO — оболочка приложения: экраны, бестиарий (ровно один враг на сцене), карта, обновления.
import * as THREE from 'three';
import {createStage} from './stage.js';
import {LANG, setLang, localize, T} from './lang.js';
localize();
import {VERSION, CHANGES, ORDER, BEASTS} from './data.js';

const $ = id => document.getElementById(id);
const MODULES = {
  hero: () => import('./actors/hero.js'),
  pawn: () => import('./actors/pawn.js'),
  agnec: () => import('./actors/agnec.js'),
  mage: () => import('./actors/mage.js'),
  archer: () => import('./actors/archer.js'),
  hive: () => import('./actors/hive.js'),
};

// ---------------- главная ----------------
function buildHome(){
  const grid = $('beast-grid');
  for (const id of ORDER){
    const b = BEASTS[id], boss = id === 'hive';
    const a = document.createElement('a');
    a.className = 'card' + (boss ? ' wide boss' : '');
    a.href = '#b/' + id;
    a.innerHTML = '<img alt="" loading="lazy" width="600" height="780"><div class="ct"><span class="kicker"></span><h4></h4></div>';
    a.querySelector('img').src = b.img;
    a.querySelector('.kicker').textContent = b.role;
    a.querySelector('h4').textContent = b.name;
    grid.appendChild(a);
  }
  $('ver').textContent = 'v' + VERSION; for (const b of document.querySelectorAll('.lang button')){ b.setAttribute('aria-pressed', b.dataset.lang === LANG); b.addEventListener('click', () => { if (b.dataset.lang !== LANG) setLang(b.dataset.lang); }); }
  const list = $('news-list');
  for (const r of CHANGES){
    const s = document.createElement('section'); s.className = 'release';
    const h = document.createElement('h2'); h.textContent = 'Версия ' + r.v;
    const t = document.createElement('time'); t.textContent = r.date;
    const ul = document.createElement('ul');
    for (const it of r.items){ const li = document.createElement('li'); li.textContent = it; ul.appendChild(li); }
    s.append(h, t, ul); list.appendChild(s);
  }
}

// ---------------- бестиарий ----------------
let stage = null, stageFail = null;
const cache = {};          // id → Promise<{id, root, ch}> — каждый враг грузится один раз
let curId = null, token = 0, uiSig = '', uiTimer = 0;

function ensureStage(){
  if (stage || stageFail) return stage;
  try {
    stage = createStage($('beast-c'));
    stage.onError(e => showToast('Сбой анимации: ' + String(e && e.message || e).slice(0, 120)));
    $('beast-c').addEventListener('webglcontextlost', e => { e.preventDefault(); lostContext(); });
  } catch (e){
    console.error(e); stageFail = e;
  }
  return stage;
}

function loadActor(id){
  if (cache[id]) return cache[id];
  const p = (async () => {
    const mod = await MODULES[id]();
    const root = new THREE.Group();
    root.name = 'actor:' + id;
    let entry = null;
    const ctx = stage.makeContext(root, () => entry);
    const ch = await mod.create(ctx, k => { if (curId === id) setLoad(k); });
    root.add(ch.group);
    entry = {id, root, ch, view: ch.view, update: dt => ch.update(dt)};
    return entry;
  })();
  cache[id] = p;
  p.catch(() => { if (cache[id] === p) delete cache[id]; });
  return p;
}

function setLoad(k, text){
  const box = $('b-load');
  if (k === null){ box.hidden = true; return; }
  box.hidden = false;
  $('b-load-bar').style.width = Math.round(Math.max(0.04, k) * 100) + '%';
  $('b-load-text').textContent = text || ('Загружаю модель… ' + Math.round(k * 100) + '%');
}

function buildTabs(){
  const nav = $('b-tabs');
  for (const id of ORDER){
    const b = document.createElement('button');
    b.className = 'chip'; b.dataset.id = id; b.textContent = BEASTS[id].name;
    b.addEventListener('click', () => { if (id !== curId){ history.replaceState(null, '', '#b/' + id); route(); } });
    nav.appendChild(b);
  }
}

async function selectBeast(id){
  if (!ensureStage()){
    setLoad(0, 'В этом браузере не включилась 3D-графика (WebGL).');
    return;
  }
  if (id === curId && stage.actor) return;
  const my = ++token;
  curId = id;
  // сразу убираем прежнего — даже если новый ещё грузится, двух на сцене не будет
  stage.setActor(null);
  for (const b of $('b-tabs').children){
    const on = b.dataset.id === id;
    b.setAttribute('aria-current', String(on));
    if (on) b.scrollIntoView({block: 'nearest', inline: 'center', behavior: 'smooth'});
  }
  $('b-name').textContent = BEASTS[id].name;
  $('b-role').textContent = BEASTS[id].role;
  $('b-groups').textContent = ''; $('b-status').textContent = ''; uiSig = '';
  fillInfo(id);
  setLoad(0);
  let entry;
  try { entry = await loadActor(id); }
  catch (e){
    console.error(e);
    if (my === token) setLoad(0, 'Не загрузилось. Проверь интернет и нажми на имя врага ещё раз.');
    return;
  }
  if (my !== token) return;          // пока грузился, выбрали другого — этого не показываем
  setLoad(null);
  stage.setActor(entry);
  refreshUI(true);
}

// кнопки персонажа: новые враги отдают группы, старые — плоский список; раскладываем его по смыслу
const KIND = {idle: 'm', fly: 'm', stand: 'm', walk: 'm', hover: 'm', chunk: 's', reset: 's', phase: 's', down: 's'};
const KIND_TITLE = {m: 'Движение', a: 'Атаки', s: 'Состояние'};
function groupsOf(ch){
  if (ch.groups) return ch.groups();
  const out = {m: [], a: [], s: []};
  for (const b of ch.buttons()) out[KIND[b.id] || 'a'].push(b);
  return ['m', 'a', 's'].filter(k => out[k].length).map(k => ({title: KIND_TITLE[k], items: out[k]}));
}

function refreshUI(force){
  const entry = stage && stage.actor;
  if (!entry) return;
  const ch = entry.ch, gs = groupsOf(ch), st = (ch.status && ch.status()) || '';
  const sig = JSON.stringify(gs) + '|' + st + '|' + ch.title + '|' + ch.subtitle;
  if (!force && sig === uiSig) return;
  uiSig = sig;
  $('b-name').textContent = ch.title || BEASTS[entry.id].name;
  $('b-role').textContent = ch.subtitle || BEASTS[entry.id].role;
  $('b-status').textContent = st;
  const box = $('b-groups');
  const shape = gs.map(g => g.title + ':' + g.items.map(i => i.id).join(',')).join('/');
  if (box.dataset.shape !== shape){
    box.dataset.shape = shape; box.textContent = '';
    for (const g of gs){
      const wrap = document.createElement('div'); wrap.className = 'group';
      const t = document.createElement('span'); t.className = 'group-title'; t.textContent = g.title;
      const row = document.createElement('div'); row.className = 'row'; row.setAttribute('role', 'group'); row.setAttribute('aria-label', g.title);
      for (const it of g.items){
        const b = document.createElement('button');
        b.className = 'chip'; b.dataset.id = it.id;
        b.addEventListener('click', () => {
          const e = stage && stage.actor;
          if (!e) return;
          try { e.ch.press(it.id); } catch (err){ console.error(err); }
          refreshUI(true);
        });
        row.appendChild(b);
      }
      wrap.append(t, row); box.appendChild(wrap);
    }
  }
  const flat = gs.flatMap(g => g.items), btns = box.querySelectorAll('button');
  flat.forEach((it, i) => {
    const b = btns[i]; if (!b) return;
    b.textContent = it.label;
    b.classList.toggle('accent', !!it.accent);
    if ('pressed' in it) b.setAttribute('aria-pressed', String(!!it.pressed)); else b.removeAttribute('aria-pressed');
  });
  measureInsets();
}

function measureInsets(){
  if (!stage) return;
  const c = $('beast-c').getBoundingClientRect();
  const top = $('b-tabs').getBoundingClientRect().bottom - c.top;
  const bottom = c.bottom - $('b-sheet').getBoundingClientRect().top;
  stage.setInsets(Math.max(0, top), Math.max(0, bottom));
}

function fillInfo(id){
  const b = BEASTS[id];
  $('bi-role').textContent = b.role;
  $('bi-name').textContent = b.name;
  const st = $('bi-stats'); st.textContent = '';
  for (const [k, v] of b.stats){
    const d = document.createElement('div'); d.className = 'stat';
    const bb = document.createElement('b'); bb.textContent = v;
    const s = document.createElement('span'); s.textContent = k;
    d.append(bb, s); st.appendChild(d);
  }
  $('bi-about').textContent = b.about;
  const at = $('bi-attacks'); at.textContent = '';
  for (const [k, v] of b.attacks){
    const d = document.createElement('div'); d.className = 'atk';
    const bb = document.createElement('b'); bb.textContent = k;
    const s = document.createElement('span'); s.textContent = v;
    d.append(bb, s); at.appendChild(d);
  }
  $('bi-tip').textContent = b.tip;
}
let lastFocus = null;
function openInfo(on){
  const m = $('b-info');
  if (on){ lastFocus = document.activeElement; m.hidden = false; $('b-info-close').focus(); }
  else if (!m.hidden){ m.hidden = true; if (lastFocus && lastFocus.focus) lastFocus.focus(); }
}

function setupBeastScreen(){
  buildTabs();
  $('b-info-btn').addEventListener('click', () => openInfo(true));
  $('b-info-close').addEventListener('click', () => openInfo(false));
  $('b-info').addEventListener('click', e => { if (e.target === $('b-info')) openInfo(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape') openInfo(false); });
  const toggle = (id, fn) => $(id).addEventListener('click', () => {
    const b = $(id), on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on)); fn(on);
  });
  toggle('b-slow', on => stage && stage.setSlow(on));
  toggle('b-spin', on => stage && stage.setSpin(on));
  addEventListener('resize', () => { if (current === 'beast') measureInsets(); });
}

// ---------------- карта ----------------
let mapApi = null, mapPromise = null;
function mapLoad(k, text){
  const box = $('m-load');
  if (k === null){ box.hidden = true; return; }
  box.hidden = false;
  $('m-load-bar').style.width = Math.round(Math.max(0.04, k) * 100) + '%';
  $('m-load-text').textContent = text || ('Загружаю карту… ' + Math.round(k * 100) + '%');
}
let wantFight = false;
function toFight(){ if (!mapApi) return; mapApi.fight().catch(e => { console.error(e); mapLoad(0, 'Бой не загрузился: ' + String(e && e.message || e).slice(0, 140)); setTimeout(() => { mapLoad(null); location.hash = 'map'; }, 5000); }); }
function openMap(){
  if (mapApi){ mapApi.start(); if (wantFight) toFight(); return; }
  if (!mapPromise){
    mapLoad(0);
    mapPromise = import('./map/map.js')
      .then(m => m.createMap($('scr-map'), k => mapLoad(k)))
      .then(api => {
        mapApi = api; mapLoad(null);
        $('scr-map').querySelector('[data-m="c"]').addEventListener('webglcontextlost', e => { e.preventDefault(); api.lost(); lostContext(); });
        if (current === 'map'){ api.start(); if (wantFight) toFight(); }
      })
      .catch(e => {
        console.error(e); mapPromise = null;
        mapLoad(0, 'Карта не загрузилась: ' + String(e && e.message || e).slice(0, 140) + '. Выйди и зайди ещё раз.');
      });
  }
}

// ---------------- экраны ----------------
let current = '';
const SCREENS = {home: 'scr-home', beast: 'scr-beast', map: 'scr-map', news: 'scr-news'};
function show(name){
  if (current === name) return;
  // уходя с экрана, останавливаем его 3D — телефон не греется зря
  if (current === 'beast' && stage){ stage.stop(); openInfo(false); }
  if (current === 'map' && mapApi){ mapApi.leaveFight(); mapApi.stop(); }
  for (const k in SCREENS) $(SCREENS[k]).classList.toggle('active', k === name);
  current = name;
  if (name === 'beast' && stage) stage.start();
}
function route(){
  const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
  const m = /^b\/(\w+)$/.exec(h);
  if (m && BEASTS[m[1]]){
    show('beast');
    if (ensureStage()) stage.start();
    selectBeast(m[1]);
    if (!uiTimer) uiTimer = setInterval(() => { if (current === 'beast' && !document.hidden) refreshUI(false); }, 120);
    requestAnimationFrame(measureInsets);
  } else if (h === 'map' || h === 'fight'){
    wantFight = h === 'fight'; if (!wantFight && mapApi && mapApi.fighting) mapApi.leaveFight();
    show('map'); openMap();
  } else if (h === 'news'){
    show('news'); $('scr-news').scrollTop = 0;
    try { localStorage.setItem('imago-seen', VERSION); } catch (_){}
  } else {
    show('home');
  }
  document.title = T(current === 'beast' ? 'IMAGO · ' + BEASTS[curId].name : current === 'map' ? 'IMAGO · Карта' : current === 'news' ? 'IMAGO · Что нового' : 'IMAGO');
}

// свёрнуто — всё стоит; вернулись — продолжаем
document.addEventListener('visibilitychange', () => {
  if (document.hidden){
    if (stage) stage.stop();
    if (mapApi) mapApi.stop();
  } else {
    if (current === 'beast' && stage) stage.start();
    if (current === 'map' && mapApi) mapApi.start();
    if (swReg) swReg.update().catch(() => {});
  }
});

function lostContext(){
  showToast('Телефон сбросил 3D-графику. Нажми, чтобы перезапустить.', 'Перезапустить', () => location.reload());
}

// ---------------- уведомления и обновления ----------------
let toastTimer = 0;
function showToast(text, btnText, onBtn, ms){
  const t = $('toast'), b = $('toast-btn');
  $('toast-text').textContent = text;
  b.hidden = !btnText;
  b.onclick = () => { t.hidden = true; onBtn && onBtn(); };
  if (btnText) b.textContent = btnText;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, ms || (btnText ? 15000 : 5000));
}

let swReg = null;
function setupUpdates(){
  // после обновления один раз предлагаем посмотреть, что поменялось
  let seen = null;
  try { seen = localStorage.getItem('imago-seen'); localStorage.setItem('imago-seen', VERSION); } catch (_){}
  if (seen && seen !== VERSION) setTimeout(() => showToast('Приложение обновилось до версии ' + VERSION + '.', 'Что нового', () => { location.hash = 'news'; }), 900);

  if (!('serviceWorker' in navigator)) return;
  const hadController = !!navigator.serviceWorker.controller;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;      // первая установка — перезагружать нечего
    // новая версия уже скачана: на главной перезапускаемся сами, в остальных местах спрашиваем
    if (current === 'home' || current === 'news'){ reloading = true; location.reload(); }
    else showToast('Скачана новая версия приложения.', 'Обновить', () => { reloading = true; location.reload(); });
  });
  navigator.serviceWorker.register('sw.js').then(r => { swReg = r; }).catch(e => console.warn('без офлайна:', e));
}

// для проверки: какие враги сейчас на сцене (должен быть ровно один)
window.IMAGO_DEBUG = () => ({onStage: stage ? stage.scene.children.filter(o => String(o.name).startsWith('actor:')).map(o => o.name) : []});

// ---------------- запуск ----------------
buildHome();
setupBeastScreen();
setupUpdates();
addEventListener('hashchange', route);
route();
