// IMAGO — офлайн и обновления. Новая версия = новая строка VERSION: телефон сам скачает её в фоне,
// а приложение предложит перезапуститься. Модели и карта лежат в отдельном кэше DATA — его имя меняем,
// только когда меняются сами модели или карта (чтобы не качать 17 МБ заново из-за правки текста).
const VERSION = '1.2.1';
const SHELL = 'imago-shell-' + VERSION;
const DATA = 'imago-data-2';
const CDN = 'imago-cdn-three-0.160.0';
const KEEP = [SHELL, DATA, CDN];

const SHELL_FILES = [
  './',
  'index.html',
  'app.css',
  'manifest.webmanifest',
  'js/app.js',
  'js/data.js',
  'js/shared.js',
  'js/stage.js',
  'js/actors/agnec.js',
  'js/actors/hero.js',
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
  'js/map/arena-load.js',
  'js/map/map.js',
  'js/map/phys.js',
  'js/map/sky.js',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'img/agnec.jpg',
  'img/archer.jpg',
  'img/hero.jpg',
  'img/hive.jpg',
  'img/mage.jpg',
  'img/map-hero.jpg',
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

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('imago-') && !KEEP.includes(k)) await caches.delete(k);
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
    if (path.startsWith('models/') || path.startsWith('arena/')){ e.respondWith(fromCache(DATA, req)); return; }
    if (path === 'sw.js') return;
    e.respondWith(fromCache(SHELL, req));
    return;
  }
  if (url.href.startsWith(CDN_BASE)) e.respondWith(fromCache(CDN, req));
});
