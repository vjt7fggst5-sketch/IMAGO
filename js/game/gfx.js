// Настройки графики: что можно крутить, готовые варианты под iPhone 17 Pro Max и MacBook Pro 14 (M5 Max), сохранение и «держать плавность».
// Применяет всё это map.js (look). Те же варианты для Mac есть в Unity: Scripts/Rendering/Gfx.cs.
import {T, tr} from '../lang.js';
export const PHONE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

const pct = v => Math.round(v * 100) + '%', ON = [['Выкл', 0], ['Вкл', 1]];
// [ключ, название, пояснение, вид: S — ползунок [от, до, шаг, подпись], B — кнопки [[имя, значение]…]]
export const TUNE = tr([
  ['Чёткость', [
    ['scale', 'Чёткость картинки', '100% — родные точки экрана. Больше — ещё глаже края, меньше — быстрее', 'S', 0.4, PHONE ? 1.2 : 1.5, 0.05, pct],
    ['hold', 'Держать плавность', 'Если кадров не хватает, игра сама чуть убавит чёткость, а потом вернёт', 'B', ON],
    ['fps', 'Кадров в секунду', PHONE ? 'Меньше — телефон не греется и дольше живёт' : 'Меньше — ноутбук тише и дольше живёт', 'B', [['30', 30], ['60', 60], ['120', 120], ['Все', 0]]],
    ['aa', 'Сглаживание краёв', '', 'B', [['Выкл', 0], ['2×', 2], ['4×', 4], ...(PHONE ? [] : [['8×', 8]])]],
    ['sharp', 'Резкость', '', 'S', 0, 1, 0.05, pct],
    ['aniso', 'Чёткость пола вдаль', '', 'B', [['1×', 1], ['4×', 4], ['8×', 8], ['16×', 16]]]]],
  ['Свет и тени', [
    ['shadow', 'Тени врагов', 'Настоящие повторяют тело, ложатся на стены и ступени', 'B', [['Выкл', 0], ['Пятна', 1], ['Настоящие', 2]]],
    ['shq', 'Чёткость теней', '', 'B', [['Средняя', 1024], ['Высокая', 2048], ['Предел', 4096]]],
    ['shdark', 'Сила теней', '', 'S', 0, 1.6, 0.05, pct],
    ['shsoft', 'Мягкость теней', 'У ног чётко, дальше мягче', 'S', 0, 3, 0.1, pct],
    ['shfar', 'Тени видны на', '', 'S', 16, 90, 2, v => Math.round(v) + T(' м')],
    ['lamps', 'Свет от выстрелов', 'Сколько вспышек разом освещают город', 'B', [['Выкл', 0], ['5', 5], ['8', 8], ['16', 16]]],
    ['ao', 'Тени в углах', 'Глубина в щелях, под вещами и между плитами', 'B', [['Выкл', 0], ['Есть', 1], ['Густые', 2]]],
    ['rays', 'Лучи солнца', 'Закат пробивается сквозь дымку между домами', 'B', [['Выкл', 0], ['Есть', 1], ['Чёткие', 2]]],
    ['mirror', 'Отражения в лужах', '', 'B', [['Выкл', 0], ['Простые', 1], ['Полные', 2], ['Предел', 3]]],
    ['bloom', 'Свечение', '', 'S', 0, 1.6, 0.05, pct]]],
  ['Магия и выстрелы', [
    ['fx', 'Чёткость эффектов', 'Огонь, дым, молнии, взрывы', 'S', 0.4, 1, 0.1, pct],
    ['warp', 'Искажение воздуха', 'Волны от взрывов, жар, линза чёрной дыры', 'B', ON]]],
  ['Город', [
    ['far', 'Мелочи видны на', 'Болты, решётки, карнизы. Дальше — упрощённые', 'S', 24, 240, 6, v => v >= 240 ? T('весь город') : Math.round(v) + T(' м')],
    ['grain', 'Зерно поверхностей', 'Царапины и поры вблизи', 'B', ON],
    ['ash', 'Пепел и искры', '', 'S', 0, 2, 0.1, pct]]],
  ['Кровь и стекло', [
    ['blood', 'Сколько крови', '', 'S', 0.2, 2, 0.1, pct],
    ['gibs', 'Органов и кусков разом', '', 'B', [['60', 60], ['150', 150], ['300', 300], ['600', 600]]],
    ['keep', 'Кровь и органы лежат', 'Потом впитываются', 'B', [['15 с', 15], ['30 с', 30], ['1 мин', 60], ['2 мин', 120]]],
    ['bodies', 'Тела лежат', 'Потом истлевают и исчезают', 'B', [['3 с', 3], ['6 с', 6], ['12 с', 12], ['30 с', 30]]],
    ['lens', 'Кровь на стекле', '', 'B', ON],
    ['crack', 'Трещины на стекле', 'От сильного урона. Сами исчезают за несколько секунд', 'B', ON]]],
  ['Камера', [
    ['fov', 'Угол обзора', 'Больше — шире видно и быстрее кажется бег', 'S', 70, 110, 1, v => Math.round(v) + '°'],
    ['shake', 'Тряска', 'От выстрелов, ударов и взрывов', 'S', 0, 1.5, 0.05, pct],
    ['blur', 'Размытие в движении', '', 'S', 0, 1, 0.05, pct]]],
  ['Цвет', [
    ['bright', 'Яркость', '', 'S', 0.7, 1.5, 0.05, pct], ['contrast', 'Контраст', '', 'S', 0.8, 1.3, 0.05, pct], ['color', 'Сочность', '', 'S', 0, 1.6, 0.05, pct]]],
]);
const BASE = {fx: 1, warp: 1, hold: 1, fps: 0, sharp: 0.25, lens: 1, crack: 1, fov: 88, shake: 1, blur: 0, bright: 1, contrast: 1, color: 1, bloom: 1, grain: 1, shadow: 2, shq: 2048, shdark: 1, shsoft: 1, shfar: 40};
export const PRESETS = PHONE ? [
  {...BASE, fx: 0.7, scale: 0.8, aa: 4, sharp: 0.35, aniso: 8, shfar: 36, lamps: 8, ao: 1, rays: 1, mirror: 2, far: 48, ash: 1, blood: 1, gibs: 150, keep: 30, bodies: 6},
  {...BASE, scale: 1, hold: 0, aa: 4, aniso: 16, shq: 4096, shfar: 56, lamps: 16, ao: 2, rays: 2, mirror: 3, far: 96, ash: 1.6, blood: 1.6, gibs: 300, keep: 60, bodies: 6}] : [
  {...BASE, scale: 1, aa: 4, aniso: 16, shq: 4096, shfar: 60, lamps: 16, ao: 2, rays: 2, mirror: 2, far: 96, ash: 1.3, blood: 1.3, gibs: 300, keep: 30, bodies: 6},
  {...BASE, scale: 1.4, hold: 0, aa: 4, sharp: 0.15, aniso: 16, shq: 4096, shfar: 90, lamps: 16, ao: 2, rays: 2, mirror: 3, far: 240, ash: 2, blood: 2, gibs: 600, keep: 60, bodies: 6}];
export const MODES = tr(PHONE ? [['Своя', 'Каждую мелочь крутишь сам'], ['iPhone 17 Pro Max', 'Идеально: красиво и ровно'], ['iPhone 17 Pro Max Max', 'Всё, что потянет телефон']] :
  [['Своя', 'Каждую мелочь крутишь сам'], ['M5 Max · Идеал', 'MacBook Pro 14: красиво и ровно'], ['M5 Max · Предел', 'MacBook Pro 14: вообще всё на максимум']]);

/** Сколько видеопамяти можно отдать самому кадру, байт. Больше — телефон закрывает страницу (24.12: сглаживание 8× при чёткости 150%). Сверх этого glow.js сам убавляет сглаживание. */
export const FRAME_MEM = PHONE ? 340e6 : 1500e6;
const LIGHT = {...BASE, scale: 0.6, aa: 2, aniso: 4, shq: 1024, shfar: 30, fx: 0.5, lamps: 5, ao: 0, rays: 0, mirror: 1, far: 30, ash: 0.6, blood: 0.8, gibs: 60, keep: 15, bodies: 3};      // если игра упала даже на «Идеально»
const store = {get(k){ try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (_){ return null; } }, set(k, v){ try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (_){} }};
const KEY = 'imago-gfx', TRY = 'imago-gfx-try', saved = store.get(KEY) || {};
const near = (v, a) => a.reduce((x, y) => Math.abs(y - v) < Math.abs(x - v) ? y : x), fit = o => { const q = {...PRESETS[0], ...o}; q.shadow = Math.min(q.shadow, 2); q.keep = near(q.keep, [15, 30, 60, 120]); q.bodies = near(q.bodies, [3, 6, 12, 30]); if (PHONE){ q.aa = Math.min(q.aa, 4); q.scale = Math.min(q.scale, 1.2); } return q; };
export const GFX = {
  mode: [0, 1, 2].includes(saved.mode) ? saved.mode : 1, own: fit(saved.own), good: saved.good ? fit(saved.good) : null, light: saved.light ? 1 : 0, meter: saved.meter ? 1 : 0,
  /** 1 — прошлый запуск упал на этой графике, вернули «Идеально»; 2 — упал и на ней, включили самую лёгкую. */
  fell: 0,
  get now(){ return this.mode ? PRESETS[this.mode - 1] : this.own; },
  save(){ try { localStorage.setItem(KEY, JSON.stringify({mode: this.mode, own: this.own, good: this.good, light: this.light, meter: this.meter})); } catch (_){} },
  pick(m){ this.mode = m; this.save(); },
  /** Крутнул ползунок в готовом варианте — он становится своим, начиная с этих же значений. */
  set(k, v){ if (this.mode){ this.own = {...this.now}; this.mode = 0; } this.own[k] = v; this.light = 0; this.save(); },
};

/** Страховка от падения. Пока графика непроверенная, в памяти браузера лежит метка. Страницу закрыл сам человек — метку сняли. Закрыл телефон (не хватило памяти) — метка осталась,
 *  и следующий запуск сразу берёт графику проще: своя или «Max» → «Идеально» → самая лёгкая. Иначе игра падала бы на входе вечно, и до настроек не добраться. */
const SURE = 40;                                                 // столько секунд прожила — графика рабочая
export const GUARD = {
  on: false, t: 0, mark: 0, stuck: false,
  arm(){ if (this.stuck) return; this.on = true; this.t = this.mark = 0; store.set(TRY, {m: GFX.mode}); },
  tick(dt){ if (!this.on || this.stuck) return; this.t += Math.min(dt, 0.5); if (this.t < SURE) return; this.on = false; store.set(TRY, null); if (!GFX.mode && !GFX.light){ GFX.good = {...GFX.own}; GFX.save(); } },
  /** Ушёл сам: свернул, закрыл, вышел. */
  off(){ if (!this.stuck) store.set(TRY, null); },
  back(){ if (this.on) this.arm(); },
  /** Телефон отобрал видеопамять: страница жива, но это то же падение. */
  lost(){ if (!this.on) return; store.set(TRY, {m: GFX.mode}); this.stuck = true; },
};
{ const was = store.get(TRY), old = PHONE && saved.own && saved.mode === 0 && !('light' in saved) && (saved.own.aa > 4 || saved.own.scale > 1.2);      // old — до 2.8.2 меток не было, но такое на телефоне точно падает
  if (was || old){
    if (GFX.mode === 1 || GFX.light){ GFX.mode = 0; GFX.own = {...LIGHT}; GFX.light = 1; GFX.fell = 2; } else { if (!GFX.mode){ GFX.own = GFX.good || {...PRESETS[0]}; GFX.good = null; } GFX.mode = 1; GFX.fell = 1; }
    store.set(TRY, null); GFX.save(); } }
if (typeof document !== 'undefined'){ addEventListener('pagehide', () => GUARD.off()); document.addEventListener('visibilitychange', () => { if (document.hidden) GUARD.off(); }); }

/** Держатель плавности. Смотрит, сколько длится кадр, и сам двигает чёткость; не помогло — снимает самое тяжёлое. use(scale, trim, cap) — применить.
 *  Чёткость, на которой кадров не хватило, запоминает и долго туда не лезет — чтобы картинка не «дышала». Если убавил всё, а быстрее не стало, значит, кадры держит сам телефон (экономия заряда): вернёт красоту обратно. */
export function makeHold(use){
  let q = null, s = 1, trim = 0, cap = 0, sum = 0, n = 0, skip = 0, hz = 60, good = 0, clock = 0, t0 = 0, s0 = 1, k0 = 0, down = false, roof = 9, roofT = 0, sys = 0, w1 = 0, w2 = 0, w3 = 0; const FLOOR = PHONE ? 0.5 : 0.6;
  const put = () => { use(s, trim, cap); skip = 4; sum = n = w1 = w2 = w3 = 0; };
  return {
    get scale(){ return s; }, get hz(){ return hz; },
    set(p){ q = p; s = p.scale; trim = cap = sum = n = good = sys = 0; down = false; roof = 9; put(); },
    /** dt — сколько прошло между кадрами на самом деле, в секундах. */
    tick(dt){
      if (!q || dt > 0.25 || document.hidden){ sum = n = w1 = w2 = w3 = 0; return; } clock += dt; if (skip > 0){ skip--; return; } sum += dt; if (dt > w1){ w3 = w2; w2 = w1; w1 = dt; } else if (dt > w2){ w3 = w2; w2 = dt; } else if (dt > w3) w3 = dt;
      if (++n < 40) return; const a = (sum - w1 - w2 - w3) / (n - 3); sum = n = w1 = w2 = w3 = 0;      // три худших кадра из сорока не в счёт: одна заминка — не повод мылить картинку
      if (a < 0.0105) hz = 120;
      if (!q.hold) return; if (sys && a < sys * 0.82) sys = 0; const want = Math.max(1 / (cap || q.fps || hz), sys), slow = a > want * 1.14 && a > 0.0072, low = Math.min(FLOOR, q.scale);
      if (slow){
        good = 0; if (!down){ down = true; t0 = a; s0 = s; k0 = trim; roof = trim ? 9 : Math.min(roof, s); roofT = clock + 90; }
        if (s > low + 0.01){ s = Math.max(low, s - (a > want * 1.5 ? 0.10 : 0.06)); put(); }
        else if (want < 0.012 && !q.fps){ cap = 60; s = q.scale; down = false; roof = 9; put(); }                      // 120 не выходит — лучше ровные 60 и чёткая картинка
        else if (trim < 5){ trim++; put(); }
        else if (a > t0 * 0.93){ sys = a; s = s0; trim = k0; down = false; roof = 9; put(); }
      } else {
        down = false; if (clock > roofT) roof = 9; const up = Math.min(q.scale, s + 0.05); if (++good < 8 || !(trim || up > s + 0.01 && up < roof - 0.01)) return; good = 0; if (trim && s <= low + 0.01 && clock < roofT) return; if (trim) trim--; else s = up; put(); }
    },
  };
}
/** Что снять, когда совсем тяжело: по одному шагу. */
export const lighten = (q, k) => { const o = {...q}; if (k > 0) o.rays = Math.min(o.rays, 0); if (k > 1) o.ao = 0; if (k > 2) o.mirror = Math.min(o.mirror, 1); if (k > 3) o.shadow = Math.min(o.shadow, 1); if (k > 4){ o.far = Math.min(o.far, 30); o.aa = Math.min(o.aa, 2); } return o; };
