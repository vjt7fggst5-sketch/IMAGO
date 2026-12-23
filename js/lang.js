// Язык игры. На компьютере сразу английский, на телефоне русский; меняется в настройках. Весь перевод — в en.js: русская строка → английская.
// Всё, что попадает на страницу, переводится само (localize следит за документом); то, что рисуется на холстах (приборы, колесо), — через T и tr.
import {EN, RULES} from './en.js';
let saved = ''; try { saved = localStorage.getItem('imago-lang') || ''; } catch (_){}
export const LANG = saved === 'ru' || saved === 'en' ? saved : typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'ru' : 'en';
export const setLang = l => { try { localStorage.setItem('imago-lang', l); } catch (_){} location.reload(); };
const CYR = /[А-Яа-яЁё]/, miss = new Set(); if (typeof window !== 'undefined') window.__untranslated = miss;
function en(s){
  if (!CYR.test(s)) return s; const k = s.trim().replace(/\s+/g, ' '); let v = EN[k];
  if (v === undefined) for (const [re, to] of RULES){ const m = re.exec(k); if (m){ v = to.replace(/\$(\d)/g, (_, i) => en(m[i] || '')); break; } }
  if (v === undefined && k === k.toUpperCase()){ const q = EN[k[0] + k.slice(1).toLowerCase()]; if (q) v = q.toUpperCase(); } if (v === undefined){ const q = EN[k.toUpperCase()]; if (q && k !== k.toUpperCase()) v = q[0] + q.slice(1).toLowerCase(); }
  if (v === undefined){ miss.add(k); return s; } return s.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, a, b) => a + v + b);
}
/** Перевести строку. */
export const T = LANG === 'en' ? en : s => s;
/** Перевести все строки внутри массива или объекта. */
export const tr = LANG === 'en' ? function q(o){ return typeof o === 'string' ? en(o) : Array.isArray(o) ? o.map(q) : o && typeof o === 'object' && o.constructor === Object ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'function' ? v : q(v)])) : o; } : o => o;
const ATTR = ['aria-label', 'alt', 'title', 'placeholder'];
function node(n){
  if (n.nodeType === 3){ if (CYR.test(n.data) && !/^(SCRIPT|STYLE)$/.test(n.parentNode ? n.parentNode.nodeName : '')){ const v = en(n.data); if (v !== n.data) n.data = v; } return; } if (n.nodeType !== 1) return;
  for (const a of ATTR){ const v = n.getAttribute(a); if (v && CYR.test(v)){ const q = en(v); if (q !== v) n.setAttribute(a, q); } } for (let c = n.firstChild; c; c = c.nextSibling) node(c);
}
/** Английская страница: перевести, что уже есть, и всё, что появится потом. */
export function localize(){
  if (typeof document === 'undefined') return; document.documentElement.lang = LANG; if (LANG !== 'en') return; document.title = en(document.title); node(document.body); for (const i of document.querySelectorAll('img[data-en]')) i.src = i.dataset.en; document.documentElement.classList.remove('wait');
  new MutationObserver(L => { for (const m of L){ if (m.type === 'childList') m.addedNodes.forEach(node); else node(m.target); } }).observe(document.body, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTR});
}
