// IMAGO — офлайн и обновления. Новая версия = новая строка VERSION: телефон сам скачает её в фоне,
// а приложение предложит перезапуститься. Модели и карта лежат в отдельном кэше DATA: у каждого файла
// свой отпечаток (REVS, пишет tools/revs.py), и заново качаются только изменившиеся файлы.
const VERSION = '3.13.0';
const SHELL = 'imago-shell-' + VERSION;
const DATA = 'imago-data-2';
const CDN = 'imago-cdn-three-0.160.0';
const KEEP = [SHELL, DATA, CDN];
const REVS = {
 "arena/atlas.webp": "6a0b68194065",
 "arena/atlas_en.webp": "2fce4ce541fa",
 "arena/barrels.json": "53a6fa604a99",
 "arena/boxes.bin": "1706a9e7cac0",
 "arena/cars.bin": "2687616db20d",
 "arena/emis.png": "c77333c2ad7a",
 "arena/emis_en.png": "e8e5e9b98b16",
 "arena/frac-1.webp": "de167b0b03b5",
 "arena/frac-2.webp": "6eaa009d8a09",
 "arena/frac-3.webp": "69b2ccc134f6",
 "arena/frac.bin": "cdbf337d3451",
 "arena/glass.bin": "b5b30f143bf4",
 "arena/hang.txt": "d2a7ccdf0e5d",
 "arena/lights.bin": "829b0b3d113e",
 "arena/map.jpg": "e8a83f133012",
 "arena/mesh.bin": "3dc45686b174",
 "arena/meta.json": "a1221cb72985",
 "arena/nav.bin": "1d7abbdfa593",
 "arena/panos.json": "0b85fbd9d40f",
 "arena/panos.webp": "820ff4d76767",
 "arena/rooms-l.webp": "f95bc962477d",
 "arena/rooms-s.webp": "1d84ea8fe75d",
 "arena/seen.bin": "92fd2f8ad4e6",
 "arena/spawn.txt": "b55e018e7f73",
 "arena/tv.bin": "75adeeb04826",
 "arena/tv.jpg": "2933cb5c234c",
 "arena/tv_en.jpg": "7eb92796eae7",
 "arena/tvid.png": "bc02ad54ded4",
 "arena/tvid_en.png": "784707595c33",
 "arena/under.bin": "cc02ffff2636",
 "arena/windows.bin": "44756a79b2f2",
 "audio/boss.mp3": "bcd636136266",
 "audio/boss2.mp3": "0159b672de74",
 "audio/calm.mp3": "1b906a873718",
 "audio/fight1.mp3": "4ea967acb916",
 "audio/fight2.mp3": "8f39fcddb388",
 "audio/music.json": "2df25171f3d3",
 "audio/sfx.bin": "6a14132d3061",
 "models/agnec.glb": "17fc30f98ef3",
 "models/archer.glb": "1921e9d58661",
 "models/blood-body.webp": "17000dab17bb",
 "models/blood-n.webp": "269d30c4ce5e",
 "models/blood.webp": "7fe19f2979f5",
 "models/crack-1.webp": "f4f72044cfe8",
 "models/crack-2.webp": "1685bc9667b9",
 "models/crack-3.webp": "2e709b996f26",
 "models/flesh.png": "7c409de97c79",
 "models/guns-dec.png": "b60380ce1e6e",
 "models/guns-dec_en.png": "8367d933801d",
 "models/guns-det.png": "7caae4a593bf",
 "models/guns.bin": "9efeb1d2d960",
 "models/guns/bochka-c.webp": "caf32bfd1784",
 "models/guns/bochka-n.webp": "df91756b3a68",
 "models/guns/bochka2-c.webp": "1e7b26dd295d",
 "models/guns/bochka2-n.webp": "d29abd59351c",
 "models/guns/disc1-c.webp": "90f788a5c821",
 "models/guns/disc1-n.webp": "245e9a288daa",
 "models/guns/disc2-c.webp": "9637094fc7bc",
 "models/guns/disc2-n.webp": "fe9c40a05229",
 "models/guns/disc3-c.webp": "a7e607efa512",
 "models/guns/disc3-n.webp": "601cb239fc85",
 "models/guns/igla-c.webp": "92e4c71ef572",
 "models/guns/igla-n.webp": "548332054e2b",
 "models/guns/kopyo-c.webp": "4cf732667ea5",
 "models/guns/kopyo-n.webp": "680d346ecf84",
 "models/guns/melnica-c.webp": "63887e7535ab",
 "models/guns/melnica-n.webp": "7c0612890d9a",
 "models/guns/metka-c.webp": "c69d8d72a7aa",
 "models/guns/metka-n.webp": "14aaa4b25a68",
 "models/guns/pila-c.webp": "f072f43a5731",
 "models/guns/pila-n.webp": "e651b792a004",
 "models/guns/prigovor-c.webp": "d9a2d61ea82b",
 "models/guns/prigovor-n.webp": "5fd3c5e17362",
 "models/guns/razryad-c.webp": "c71f786a07aa",
 "models/guns/razryad-n.webp": "cbf7e4f78356",
 "models/guns/rikoshet-c.webp": "59afb9ee159c",
 "models/guns/rikoshet-n.webp": "5e30eca88902",
 "models/guns/roy-c.webp": "de47ab5c4b3a",
 "models/guns/roy-n.webp": "e7936888ae02",
 "models/guns/serdechnik-c.webp": "f720e6f8a202",
 "models/guns/serdechnik-n.webp": "901ecc387cc6",
 "models/guns/shkval-c.webp": "43fef37aba93",
 "models/guns/shkval-n.webp": "79ff2539574d",
 "models/guns/sokol-c.webp": "9279e8c4e767",
 "models/guns/sokol-n.webp": "b13dd2e286e6",
 "models/guns/solnce-c.webp": "9f99ccc83b6b",
 "models/guns/solnce-n.webp": "1a89af0d4456",
 "models/guns/sverhnovaya-c.webp": "12a97292cfd1",
 "models/guns/sverhnovaya-n.webp": "91e3f79cc6ff",
 "models/guns/zalp-c.webp": "aeb0c0d3f4ee",
 "models/guns/zalp-n.webp": "de8a3e299f4f",
 "models/guns/zhernova-c.webp": "4147eaeccb13",
 "models/guns/zhernova-n.webp": "b72f7578db9b",
 "models/head-flesh.webp": "df314bb31a03",
 "models/hero-chain.bin": "9ba010d53fe0",
 "models/hero-chain.jpg": "a773783302eb",
 "models/hero-fp.json": "2147931f1f15",
 "models/hero.glb": "adebad957cc2",
 "models/hive.glb": "bf53e13d0a11",
 "models/limbs.bin": "49573d6de28b",
 "models/mage-fist.bin": "f29ddd9fac30",
 "models/mage-wall.bin": "01c1710c2da7",
 "models/mage-wall.jpg": "bc4f96f24545",
 "models/mage.glb": "0bb08b1fa007",
 "models/marble.jpg": "a53f7342ea68",
 "models/organs.bin": "e80e7b4e7868",
 "models/pawn.glb": "4235b627ec7f",
 "models/probes.json": "e9972155d1b7",
 "models/probes.webp": "71494d3bce39",
 "models/scars.webp": "5d943707d171"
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
  'js/map/map.js', 'js/map/seen.js', 'js/map/batch.js',
  'js/anim/hurt.js',
  'js/game/limb-data.js',
  'js/game/limb-glsl.js',
  'js/game/limb-view.js',
  'js/game/limbs.js',
  'js/game/deaths.js',
  'js/game/head-flesh.js',
  'js/game/ragdoll.js',
  'js/map/hero-view.js', 'js/map/glow.js', 'js/map/glass.js', 'js/map/marble.js', 'js/map/probes.js', 'js/map/windows.js', 'js/map/panes.js', 'js/map/clear.js', 'js/map/frac.js', 'js/map/tv.js', 'js/map/tvdata.js', 'js/game/shatter.js', 'js/map/gloss.js', 'js/map/cars.js', 'js/map/hang.js', 'js/game/cars.js', 'js/game/gun-mat.js', 'js/game/casings.js', 'js/game/city.js', 'js/game/shade.js',
  'js/game/audio.js', 'js/game/chain.js', 'js/game/combat.js', 'js/game/enemies.js', 'js/game/enemy-view.js', 'js/game/fx.js', 'js/game/game.js', 'js/game/gore.js', 'js/game/blood.js', 'js/game/scars.js', 'js/game/gore-view.js',
  'js/game/anatomy.js', 'js/game/gfx.js', 'js/game/icon-map.js', 'js/game/organ-view.js', 'js/map/pads.js', 'js/map/sunshade.js', 'img/icons.webp', 'img/guns.webp', 'js/game/cockpit.js', 'js/game/cockpit-data.js', 'js/game/dials.js', 'js/game/dials-font.js', 'js/game/hive.js', 'js/game/hud.js', 'js/game/kinds.js', 'js/game/nav.js', 'js/game/play.js', 'js/game/skel.js', 'js/game/visor.js', 'js/game/waves.js', 'js/game/weapon-view.js', 'js/game/weapons.js', 'js/game/world.js',
  'js/map/shield.js', 'js/map/flame.js', 'js/map/beam.js', 'js/map/ash.js',
  'js/map/phys.js',
  'js/map/sky.js',
  'icons/game-180.png',
  'icons/game-192.png',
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
