// IMAGO — офлайн и обновления. Новая версия = новая строка VERSION: телефон сам скачает её в фоне,
// а приложение предложит перезапуститься. Модели и карта лежат в отдельном кэше DATA: у каждого файла
// свой отпечаток (REVS, пишет tools/revs.py), и заново качаются только изменившиеся файлы.
const VERSION = '2.9.1';
const SHELL = 'imago-shell-' + VERSION;
const DATA = 'imago-data-2';
const CDN = 'imago-cdn-three-0.160.0';
const KEEP = [SHELL, DATA, CDN];
const REVS = {
 "arena/atlas.webp": "9585125c400f",
 "arena/atlas_en.webp": "e7f2cde41d3a",
 "arena/boxes.bin": "1dc4e680a972",
 "arena/emis.png": "2df7c10f3676",
 "arena/emis_en.png": "08029f3f0b62",
 "arena/map.jpg": "100a6801341e",
 "arena/mesh.bin": "44d188b60db8",
 "arena/meta.json": "fd6de9b1b790",
 "arena/nav.bin": "eebea4056fc2",
 "arena/spawn.txt": "323196759efb",
 "arena/under.bin": "8c7866ede607",
 "audio/boss.mp3": "bcd636136266",
 "audio/boss2.mp3": "0159b672de74",
 "audio/calm.mp3": "1b906a873718",
 "audio/fight1.mp3": "4ea967acb916",
 "audio/fight2.mp3": "8f39fcddb388",
 "audio/music.json": "2df25171f3d3",
 "audio/sfx.bin": "f68aa88715c8",
 "models/agnec.glb": "17fc30f98ef3",
 "models/archer.glb": "1921e9d58661",
 "models/crack-1.webp": "f4f72044cfe8",
 "models/crack-2.webp": "1685bc9667b9",
 "models/crack-3.webp": "2e709b996f26",
 "models/flesh.png": "7c409de97c79",
 "models/guns-dec.png": "7a5b919b6231",
 "models/guns-dec_en.png": "e992daddac53",
 "models/guns-det.png": "d508e12e0873",
 "models/guns.bin": "b4a9841c9d9a",
 "models/hero-chain.bin": "9ba010d53fe0",
 "models/hero-chain.jpg": "a773783302eb",
 "models/hero-fp.json": "2147931f1f15",
 "models/hero.glb": "adebad957cc2",
 "models/hive.glb": "bf53e13d0a11",
 "models/mage-fist.bin": "f29ddd9fac30",
 "models/mage-wall.bin": "01c1710c2da7",
 "models/mage-wall.jpg": "bc4f96f24545",
 "models/mage.glb": "0bb08b1fa007",
 "models/marble.jpg": "a53f7342ea68",
 "models/organs.bin": "e80e7b4e7868",
 "models/pawn.glb": "4235b627ec7f"
};

const SHELL_FILES = [
  './',
  'index.html',
  'app.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/data.js',
  'js/lang.js',
  'js/en.js',
  'js/news-en.js',
  'js/shared.js',
  'js/stage.js',
  'js/actors/agnec.js',
  'js/actors/live.js',
  'js/anim/flow.js',
  'js/game/life.js',
  'js/actors/hero.js',
  'js/actors/hero-chain.js',
  'js/actors/archer.js',
  'js/actors/hive.js',
  'js/actors/mage.js',
  'js/actors/pawn.js',
  'js/anim/agnec-anim.js',
  'js/anim/hero-anim.js',
  'js/anim/archer-anim.js',
  'js/anim/hive-anim.js',
  'js/anim/mage-anim.js',
  'js/anim/moves.js',
  'js/anim/pawn-anim.js',
  'js/fx/energy.js',
  'js/fx/energy-glsl.js',
  'js/fx/noise.js',
  'js/fx/layer.js',
  'js/map/arena-load.js',
  'js/map/map.js',
  'js/map/hero-view.js', 'js/map/glow.js', 'js/map/glass.js', 'js/map/marble.js', 'js/game/shade.js',
  'js/game/audio.js', 'js/game/chain.js', 'js/game/combat.js', 'js/game/enemies.js', 'js/game/enemy-view.js', 'js/game/fx.js', 'js/game/game.js', 'js/game/gore.js', 'js/game/gore-view.js',
  'js/game/anatomy.js', 'js/game/gfx.js', 'js/game/icon-map.js', 'js/game/organ-view.js', 'js/map/pads.js', 'js/map/sunshade.js', 'img/icons.webp', 'js/game/cockpit.js', 'js/game/cockpit-data.js', 'js/game/dials.js', 'js/game/dials-font.js', 'js/game/hive.js', 'js/game/hud.js', 'js/game/kinds.js', 'js/game/nav.js', 'js/game/play.js', 'js/game/skel.js', 'js/game/visor.js', 'js/game/waves.js', 'js/game/weapon-view.js', 'js/game/weapons.js', 'js/game/world.js',
  'js/map/shield.js', 'js/map/flame.js', 'js/map/beam.js', 'js/map/ash.js',
  'js/map/phys.js',
  'js/map/sky.js',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'img/agnec.jpg',
  'img/archer.jpg',
  'img/fight.jpg',
  'img/fight_en.jpg',
  'fonts/imago.woff', 'img/dials.png', 'img/ck-d-1.jpg', 'img/ck-d-2.jpg', 'img/ck-d-3.jpg', 'img/ck-d-4.jpg', 'img/ck-p-1.jpg', 'img/ck-p-2.jpg', 'img/ck-p-3.jpg', 'img/ck-p-4.jpg',
  'img/hero.jpg',
  'img/hive.jpg',
  'img/mage.jpg',
  'img/map-hero.jpg',
  'img/map-hero_en.jpg',
  'img/pawn.jpg',
];
const CDN_BASE = 'https://cdn.jsdelivr.net/npm/three@0.160.0/';
const CDN_FILES = ['build/three.module.js', 'examples/jsm/controls/OrbitControls.js', 'examples/jsm/loaders/GLTFLoader.js',
  'examples/jsm/utils/BufferGeometryUtils.js', 'examples/jsm/utils/SkeletonUtils.js'].map(f => CDN_BASE + f);

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const shell = await caches.open(SHELL);
    await shell.addAll(SHELL_FILES.map(u => new Request(u, {cache: 'reload'})));
    // 3D-библиотеку тоже кладём заранее, но без неё установка не срывается — докачается при первом открытии
    const cdn = await caches.open(CDN);
    await Promise.all(CDN_FILES.map(async u => {
      try { if (!(await cdn.match(u))){ const r = await fetch(u, {mode: 'cors'}); if (r.ok) await cdn.put(u, r); } } catch (_){}
    }));
    await self.skipWaiting();
  })());
});

const sha = async buf => [...new Uint8Array(await crypto.subtle.digest('SHA-256', buf))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
const dataKey = path => new URL(path + '?h=' + REVS[path], self.registration.scope).href;
const pathOf = u => new URL(u).pathname.slice(new URL(self.registration.scope).pathname.length);

// файлы, скачанные до появления отпечатков: совпадает содержимое — оставляем, нет — выбрасываем
async function adoptOld(){
  const c = await caches.open(DATA);
  for (const req of await c.keys()){
    const path = pathOf(req.url);
    if (new URL(req.url).searchParams.has('h')){ if (!REVS[path]) await c.delete(req); continue; }      // файла больше нет в приложении
    const res = await c.match(req);
    if (REVS[path] && res && await sha(await res.clone().arrayBuffer()) === REVS[path]) await c.put(dataKey(path), res);
    await c.delete(req);
  }
}

async function fromData(req, path){
  if (!REVS[path]) return fetch(req);
  const c = await caches.open(DATA), key = dataKey(path);
  const hit = await c.match(key);
  if (hit) return hit;
  let res;
  try { res = await fetch(key, {cache: 'reload'}); if (!res.ok) throw new Error(res.status); }
  catch (err){ const old = await c.match(req, {ignoreSearch: true}); if (old) return old; throw err; }   // без сети — хотя бы прежняя модель
  c.put(key, res.clone()).then(async () => {
    for (const k of await c.keys()) if (k.url !== key && pathOf(k.url) === path) await c.delete(k);
  }).catch(() => {});
  return res;
}

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('imago-') && !KEEP.includes(k)) await caches.delete(k);
    try { await adoptOld(); } catch (_){}
    await self.clients.claim();
  })());
});

async function fromCache(cacheName, req, key){
  const cache = await caches.open(cacheName);
  const hit = await cache.match(key || req, {ignoreSearch: true});
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok && res.status === 200 && (res.type === 'basic' || res.type === 'cors')) cache.put(key || req, res.clone()).catch(() => {});
  return res;
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin === location.origin){
    const path = url.pathname.slice(new URL(self.registration.scope).pathname.length);
    if (req.mode === 'navigate'){ e.respondWith(fromCache(SHELL, req, 'index.html').catch(() => fetch(req))); return; }
    if (path.startsWith('models/') || path.startsWith('arena/') || path.startsWith('audio/')){ e.respondWith(fromData(req, decodeURIComponent(path))); return; }
    if (path === 'sw.js') return;
    e.respondWith(fromCache(SHELL, req));
    return;
  }
  if (url.href.startsWith(CDN_BASE)) e.respondWith(fromCache(CDN, req));
});
