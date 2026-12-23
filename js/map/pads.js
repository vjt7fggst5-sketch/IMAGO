// Кнопки на экране телефона: дымчатое стекло, тонкое кольцо-показатель и чёрно-белый рисунок вместо надписи.
// Кольцо говорит о деле: у рывка и прыжка три деления, у цепи два заряда, у способности — готовность, у огня — жар или перезарядка, у оружия — какое из пяти в руках.
import {ICO} from '../game/icon-map.js';
const NS = 'http://www.w3.org/2000/svg', CELL = 224; let sheet = null, waiting = [];
function load(){ if (sheet) return; sheet = new Image(); sheet.decoding = 'async'; sheet.onload = () => { const w = waiting; waiting = []; w.forEach(f => f()); }; sheet.src = 'img/icons.webp'; }
/** Нарисовать рисунок в холст: он всегда ровно под точки экрана. */
export function drawIcon(cv, key){
  load(); const i = ICO.at[key]; if (i === undefined) return; if (!sheet.complete || !sheet.naturalWidth){ waiting.push(() => { if (!cv.dataset.k || cv.dataset.k === key) drawIcon(cv, key); }); return; }
  const c = cv.getContext('2d'), n = cv.width; c.clearRect(0, 0, n, n); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(sheet, (i % ICO.cols) * CELL, Math.floor(i / ICO.cols) * CELL, CELL, CELL, 0, 0, n, n);
}
export const iconCanvas = (key, css, cls = 'ic') => { const cv = document.createElement('canvas'), d = Math.min(3, window.devicePixelRatio || 1); cv.className = cls; cv.width = cv.height = Math.round(css * d); cv.setAttribute('aria-hidden', 'true'); cv.dataset.k = key; drawIcon(cv, key); return cv; };

const arc = (r, a, b) => { const p = t => [50 + r * Math.sin(t), 50 - r * Math.cos(t)].map(v => v.toFixed(2)).join(' '); return b - a > 6.2 ? `M${p(a)}A${r} ${r} 0 1 1 ${p(a + Math.PI)}A${r} ${r} 0 1 1 ${p(a + 6.2831)}` : `M${p(a)}A${r} ${r} 0 ${b - a > Math.PI ? 1 : 0} 1 ${p(b)}`; };
/** Одна кнопка. n — делений в кольце (0 — просто ободок), size — рисунок в точках. */
export function pad(b, key, n, size = 64){
  b.textContent = ''; const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('aria-hidden', 'true'); s.setAttribute('class', 'pr'); const P = [], T = Math.PI * 2, gap = n > 1 ? 0.15 : 0, mk = (d, c) => { const e = document.createElementNS(NS, 'path'); e.setAttribute('d', d); e.setAttribute('class', c); s.appendChild(e); return e; };
  mk(arc(49, 0, T), 'o'); for (let i = 0; i < n; i++){ const w = T / n, a = i * w + gap / 2 - (n > 1 ? w / 2 : 0), z = a + w - gap; mk(arc(45, a, z), 'g'); const f = mk(arc(45, a, z), 'f'); f.setAttribute('pathLength', '100'); f.style.strokeDasharray = '100 200'; P.push(f); }
  b.appendChild(s); const cv = iconCanvas(key, size); b.appendChild(cv); const was = []; let cur = key;
  return {el: b,
    icon(k){ if (k === cur) return; cur = cv.dataset.k = k; drawIcon(cv, k); cv.classList.remove('in'); void cv.offsetWidth; cv.classList.add('in'); },
    /** Деление i заполнено на k (0…1). Когда дошло до конца — коротко вспыхивает. */
    seg(i, k){ k = Math.round(Math.max(0, Math.min(1, k)) * 48) / 48; if (was[i] === k) return; const f = P[i]; f.style.strokeDashoffset = (100 - k * 100).toFixed(1); f.style.opacity = k <= 0 ? 0 : ''; if (k >= 1 && was[i] < 1){ f.classList.remove('pop'); void f.getBoundingClientRect(); f.classList.add('pop'); } f.classList.toggle('full', k >= 1); was[i] = k; },
    only(i){ if (was.only === i) return; was.only = i; P.forEach((f, j) => { f.style.opacity = j === i ? '' : 0; f.classList.toggle('full', j === i); }); },
    cls(c, v){ v = !!v; if (was[c] !== v){ was[c] = v; b.classList.toggle(c, v); } }};
}
/** Прыжок, рывок, подкат и круг ходьбы: общие для прогулки и для боя. */
export function makePads(root, acts, stick){
  const jump = pad(acts.jump, 'jump', 3, 76), dash = pad(acts.dash, 'dash', 3, 62), slide = pad(acts.slide, 'slide', 0, 62); acts.jump.setAttribute('aria-label', 'Прыжок'); acts.dash.setAttribute('aria-label', 'Рывок'); acts.slide.setAttribute('aria-label', 'Подкат, в воздухе удар вниз');
  const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('class', 'pr'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = `<path class="o" d="${arc(49, 0, Math.PI * 2)}"/><path class="g thin" d="${arc(33, 0, Math.PI * 2)}"/>${[0, 1, 2, 3].map(i => `<path class="ar" transform="rotate(${i * 90} 50 50)" d="M44.6 11.2L50 6.4L55.4 11.2"/>`).join('')}<path class="dir" d="${arc(45, -0.42, 0.42)}"/>`; stick.insertBefore(s, stick.firstChild); const dir = s.querySelector('.dir'); let air = 0, seen = 0, wd = '';
  return {jump, dash, slide,
    /** Каждый кадр: силы, прыжки и что сделает «подкат» прямо сейчас. */
    tick(S, dt){ const nj = (S.grounded ? 1 : 0) + S.airJumps; for (let i = 0; i < 3; i++){ dash.seg(i, S.stamina - i); jump.seg(i, i < nj ? 1 : 0); } dash.cls('off', S.stamina < 1); jump.cls('off', nj < 1); air = S.grounded ? 0 : air + dt; slide.icon(air > 0.14 || S.slam ? 'slam' : 'slide'); },
    aim(x, y){ const l = Math.hypot(x, y), t = l < 0.12 ? '' : `rotate(${Math.round(Math.atan2(x, -y) * 57.2958)} 50 50)`; if (t === wd) return; wd = t; dir.style.opacity = t ? 1 : 0; if (t) dir.setAttribute('transform', t); }};
}
/** Никаких синих выделений, лупы и меню «Скопировать»: двойные и долгие касания по игре — это только игра. */
export function noSelect(root, live){
  const free = t => t && t.closest && t.closest('.fs,.chip,.icon-btn,.fh-pause,a,input'), stop = e => { if (!free(e.target)) e.preventDefault(); };
  root.addEventListener('touchstart', e => { if (live() && !free(e.target) && e.cancelable) e.preventDefault(); }, {passive: false}); root.addEventListener('touchend', e => { if (live() && !free(e.target) && e.cancelable) e.preventDefault(); }, {passive: false});
  for (const n of ['dblclick', 'gesturestart', 'contextmenu', 'dragstart']) root.addEventListener(n, stop, {passive: false}); document.addEventListener('selectstart', e => { const t = e.target && e.target.nodeType === 3 ? e.target.parentNode : e.target; if (!(t && t.closest && t.closest('input,textarea'))) e.preventDefault(); });
  document.addEventListener('selectionchange', () => { if (!live()) return; const s = getSelection && getSelection(); if (s && !s.isCollapsed) s.removeAllRanges(); });
}
