// Шлем изнутри — по рисунку автора: сверху козырёк, от углов опускается к ровной середине, внизу по углам щёки со скошенным внутренним краем
// и двумя круглыми лампами. Рисуется один раз на размер экрана; табло кладутся поверх, в места, которые возвращает layout().
const TEX = new Image(); let ready = null;
export const helmReady = () => ready || (ready = new Promise(r => { TEX.onload = TEX.onerror = r; TEX.src = 'img/helm.jpg'; }));
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

/** Размеры частей: W, H — экран, touch — телефон (на щеках лежат кнопки, табло все в козырьке). */
export function layout(W, H, touch, top = 0){
  const wide = W > H, d = (touch ? clamp(H * 0.165, 58, 78) : clamp(H * 0.125, 74, 128)) + top, f = touch ? Math.min(W * 0.44, wide ? 300 : W * 0.40) : clamp(W * 0.17, 190, 300), ch = touch ? (wide ? H * 0.40 : H * 0.20) : clamp(H * 0.30, 190, 330), a = touch ? (wide ? H * 0.37 : W * 0.30) : ch * 1.05, cw = touch ? (wide ? H * 0.52 : W * 0.41) : ch * 1.62;
  return {W, H, touch, wide, top, d, f, rim: touch ? 9 : 14, ch, a, cw, side: touch ? 5 : 10};
}
const mirror = (P, W) => P.map(([x, y]) => [W - x, y]);
const path = P => { const p = new Path2D(); P.forEach(([x, y], i) => i ? p.lineTo(x, y) : p.moveTo(x, y)); p.closePath(); return p; };
/** Козырёк: контур снизу. */
function brow(L){
  const {W, d, f, rim} = L, c = W / 2, p = new Path2D(); p.moveTo(-20, -20); p.lineTo(-20, rim); p.lineTo(0, rim); p.bezierCurveTo((c - f) * 0.42, rim + d * 0.10, (c - f) * 0.80, d * 0.86, c - f, d); p.lineTo(c + f, d); p.bezierCurveTo(W - (c - f) * 0.80, d * 0.86, W - (c - f) * 0.42, rim + d * 0.10, W, rim); p.lineTo(W + 20, rim); p.lineTo(W + 20, -20); p.closePath(); return p;
}
const cheekPts = L => { const {H, ch, a, cw} = L; return [[-20, H - ch + 10], [0, H - ch + 8], [a, H - ch], [a + (cw - a) * 0.16, H - ch + ch * 0.07], [cw, H + 2], [cw, H + 20], [-20, H + 20]]; };

/** Нарисовать шлем в холст. g — контекст с масштабом в точках экрана. lit — слой отблеска от выстрелов. */
export function drawHelmet(g, L, lit){
  const {W, H, d, f, ch, a, cw, touch, side} = L, c = W / 2, ok = TEX.width > 0;
  const pat = (red, k) => { if (!ok) return red ? '#6e1d19' : '#30333a'; const q = document.createElement('canvas'); q.width = q.height = 512; q.getContext('2d').drawImage(TEX, red ? 512 : 0, 0, 512, 512, 0, 0, 512, 512); const p = g.createPattern(q, 'repeat'); p.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0])); return p; };
  const S = touch ? 0.36 : 0.62, steel = pat(false, S), red = pat(true, S), u = touch ? 0.62 : 1;
  const B = brow(L), CL = path(cheekPts(L)), CR = path(mirror(cheekPts(L), W)), rails = new Path2D(); rails.rect(-20, 0, 20 + side, H); rails.rect(W - side, 0, 20 + side, H);
  g.clearRect(-20, -20, W + 40, H + 40);
  if (lit){                                                    // отблеск вспышек на кромках
    g.lineJoin = 'round'; for (const [p, w, al] of [[B, 16 * u, 0.10], [B, 7 * u, 0.22], [B, 2.2 * u, 0.8], [CL, 16 * u, 0.10], [CL, 7 * u, 0.22], [CL, 2.2 * u, 0.8], [CR, 16 * u, 0.10], [CR, 7 * u, 0.22], [CR, 2.2 * u, 0.8]]){ g.save(); g.clip(p); g.strokeStyle = `rgba(255,206,150,${al})`; g.lineWidth = w * 2; g.stroke(p); g.restore(); } return;
  }
  const plate = (p, fill, o = {}) => {                          // пластина: металл, свет, фаска, потёртая кромка
    g.save(); if (o.shadow !== 0){ g.shadowColor = 'rgba(0,0,0,.75)'; g.shadowBlur = (o.shadow || 22) * u; g.shadowOffsetY = (o.sy ?? 5) * u; } g.fillStyle = fill; g.fill(p); g.restore();
    g.save(); g.clip(p); if (o.light){ g.fillStyle = o.light; g.fillRect(-20, -20, W + 40, H + 40); } g.lineJoin = 'round';
    const e = (o.edge ?? 1) * u; g.strokeStyle = 'rgba(0,0,0,.42)'; g.lineWidth = 17 * e; g.stroke(p); g.strokeStyle = 'rgba(178,186,200,.20)'; g.lineWidth = 11 * e; g.stroke(p); g.strokeStyle = 'rgba(222,228,238,.34)'; g.lineWidth = 3.2 * e; g.stroke(p); g.restore();
  };
  const lin = (x0, y0, x1, y1, ...s) => { const q = g.createLinearGradient(x0, y0, x1, y1); s.forEach(([k, col]) => q.addColorStop(k, col)); return q; };
  const groove = (p, w = 2) => { g.save(); g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.72)'; g.lineWidth = w * u; g.stroke(p); g.translate(0, 1.2 * u); g.strokeStyle = 'rgba(210,218,230,.14)'; g.lineWidth = u; g.stroke(p); g.restore(); };
  const bolt = (x, y, r) => { const q = g.createRadialGradient(x - r * .4, y - r * .5, r * .1, x, y, r); q.addColorStop(0, '#a5abb6'); q.addColorStop(.6, '#4a4e57'); q.addColorStop(1, '#17191d'); g.fillStyle = 'rgba(0,0,0,.6)'; g.beginPath(); g.arc(x, y + 1, r * 1.35, 0, 7); g.fill(); g.fillStyle = q; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = r * .28; g.beginPath(); g.moveTo(x - r * .55, y + r * .3); g.lineTo(x + r * .55, y - r * .3); g.stroke(); };
  // отсвет стекла: слабые косые полосы и тень у краёв — видно, что смотришь изнутри
  g.save(); g.fillStyle = lin(W * .16, 0, W * .16 + H * .62, H, [0, 'rgba(255,255,255,0)'], [.40, 'rgba(255,238,220,.030)'], [.47, 'rgba(255,238,220,.055)'], [.50, 'rgba(255,238,220,.012)'], [.56, 'rgba(255,238,220,.034)'], [.62, 'rgba(255,255,255,0)'], [1, 'rgba(255,255,255,0)']); g.fillRect(0, 0, W, H); const vg = g.createRadialGradient(c, H * .52, Math.min(W, H) * .52, c, H * .52, Math.hypot(W, H) * .56); vg.addColorStop(0, 'rgba(6,5,8,0)'); vg.addColorStop(1, 'rgba(6,5,8,.46)'); g.fillStyle = vg; g.fillRect(0, 0, W, H); g.restore();
  plate(rails, steel, {light: lin(0, 0, W, 0, [0, 'rgba(0,0,0,.55)'], [side / W, 'rgba(0,0,0,.05)'], [.5, 'rgba(0,0,0,0)'], [1 - side / W, 'rgba(0,0,0,.05)'], [1, 'rgba(0,0,0,.55)']), edge: .5, shadow: 16});
  // ---- козырёк
  plate(B, steel, {light: lin(0, 0, 0, d, [0, 'rgba(0,0,0,.66)'], [.45, 'rgba(0,0,0,.28)'], [1, 'rgba(120,128,142,.10)'])});
  g.save(); g.clip(B); const E = c - f;                         // красные вставки вдоль склонов, рёбра и болты
  for (const m of [0, 1]){ g.save(); if (m){ g.translate(W, 0); g.scale(-1, 1); }
    const y = x => { const t = clamp(x / E, 0, 1); return L.rim + (d - L.rim) * (t * t * (3 - 2 * t)) * .98; }, r = new Path2D(); const x0 = E * .36, x1 = E * .86; r.moveTo(x0, -20); for (let i = 0; i <= 12; i++){ const x = x0 + (x1 - x0) * i / 12; r.lineTo(x, y(x) - 13 * u - 3); } r.lineTo(x1 + 13 * u, -20); r.closePath(); plate(r, red, {edge: .6, shadow: 4, light: lin(0, 0, 0, d, [0, 'rgba(0,0,0,.62)'], [1, 'rgba(0,0,0,.12)'])});
    g.save(); g.clip(r); for (let x = x0 + 14 * u; x < x1 + 10; x += 15 * u){ g.fillStyle = 'rgba(0,0,0,.52)'; g.beginPath(); g.moveTo(x, -4); g.lineTo(x + 6 * u, -4); g.lineTo(x + 10 * u, y(x) * .42); g.lineTo(x + 4 * u, y(x) * .42); g.fill(); g.fillStyle = 'rgba(255,170,150,.10)'; g.fillRect(x + 7 * u, -4, 1.2, y(x) * .36); } g.restore();
    bolt(E * .93, d * .40, 4.2 * u); if (!touch) bolt(E * .22, L.rim * .75 + 2, 3 * u); g.restore(); }
  g.restore();
  // ---- щёки
  for (const m of [0, 1]){
    g.save(); if (m){ g.translate(W, 0); g.scale(-1, 1); } const y0 = H - ch, P = CL;
    plate(P, steel, {light: lin(0, y0, cw, H, [0, 'rgba(0,0,0,.50)'], [.55, 'rgba(0,0,0,.16)'], [1, 'rgba(120,128,142,.08)']), sy: -2}); g.save(); g.clip(P);
    const ix = t => a + (cw - a) * (.16 + .84 * t), iy = t => y0 + ch * (.07 + .93 * t), w = (touch ? 26 : 44) * u;            // красная ребристая полоса вдоль скошенного края
    const R = path([[ix(.10) - w * .55, iy(.16)], [ix(.10) + 0, iy(.10)], [ix(1.05) - 9 * u, iy(1.05)], [ix(1.05) - 9 * u - w * 1.25, iy(1.05)]]); plate(R, red, {edge: .6, shadow: 4, light: lin(0, y0, 0, H, [0, 'rgba(0,0,0,.05)'], [1, 'rgba(0,0,0,.38)'])});
    g.save(); g.clip(R); for (let t = .16; t < 1.05; t += touch ? .085 : .075){ g.fillStyle = 'rgba(0,0,0,.55)'; g.beginPath(); const x = ix(t), y = iy(t), h = 5.5 * u; g.moveTo(x - w * 1.5, y - 7 * u); g.lineTo(x + 4, y + 5 * u); g.lineTo(x + 4, y + 5 * u + h); g.lineTo(x - w * 1.5, y - 7 * u + h); g.fill(); } g.restore();
    for (let i = 0; i < (touch ? 9 : 14); i++) for (let j = 0; j < 2; j++){ g.fillStyle = 'rgba(0,0,0,.68)'; g.beginPath(); g.arc((14 + i * 11) * u + side, y0 + (19 + j * 9) * u, 2.5 * u, 0, 7); g.fill(); g.fillStyle = 'rgba(220,226,236,.10)'; g.beginPath(); g.arc((14 + i * 11) * u + side, y0 + (20.4 + j * 9) * u, 2.5 * u, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,.8)'; g.beginPath(); g.arc((14 + i * 11) * u + side, y0 + (19 + j * 9) * u, 2 * u, 0, 7); g.fill(); }
    if (!touch) bolt(side + 9, y0 + 44, 3.4); g.restore(); g.restore(); }
  // ---- утопленные табло
  const scr = (P, rad = 0) => { const p = path(P); g.save(); g.fillStyle = '#07070a'; g.fill(p); g.clip(p); const xs = P.map(q => q[0]), ys = P.map(q => q[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), x0 = Math.min(...xs), x1 = Math.max(...xs); g.fillStyle = lin(0, y0, 0, y1, [0, 'rgba(70,16,10,.10)'], [1, 'rgba(120,34,20,.30)']); g.fillRect(x0, y0, x1 - x0, y1 - y0); g.fillStyle = 'rgba(255,140,110,.035)'; for (let y = y0; y < y1; y += 3) g.fillRect(x0, y, x1 - x0, 1); g.fillStyle = lin(x0, y0, x0 + (y1 - y0) * 1.2, y1, [0, 'rgba(255,255,255,.085)'], [.45, 'rgba(255,255,255,.02)'], [.46, 'rgba(255,255,255,0)']); g.fillRect(x0, y0, x1 - x0, y1 - y0); g.shadowColor = '#000'; g.shadowBlur = 12 * u; g.shadowOffsetY = 3; g.strokeStyle = '#000'; g.lineWidth = 5; g.stroke(p); g.restore(); g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.9)'; g.lineWidth = 3.4 * u; g.stroke(p); g.strokeStyle = 'rgba(190,198,212,.30)'; g.lineWidth = 1.1; g.stroke(p); };
  for (const P of screens(L)) scr(P.pts);
  for (const [x, y] of lamps(L)){ const r = (touch ? 5.5 : 9.5); g.fillStyle = '#0a0a0c'; g.beginPath(); g.arc(x, y, r * 1.45, 0, 7); g.fill(); g.strokeStyle = 'rgba(200,208,220,.35)'; g.lineWidth = 1.2; g.stroke(); g.fillStyle = '#1c0f0c'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); }
}
/** Табло: {id, x, y, w, h, pts}. На телефоне три в козырьке; на ноутбуке одно в козырьке и по одному на щеках. */
export function screens(L){
  const {W, H, d, f, ch, a, touch, side} = L, c = W / 2, box = (id, x, y, w, h, s) => ({id, x, y, w, h, pts: [[x, y], [x + w, y], [x + w - s, y + h], [x + s, y + h]]});
  if (touch){ const y = 8 + L.top, h = d - L.top - 15, g = 5, A = 2 * f - 18, m = A * .36, q = (A - m) / 2 - g, x = c - A / 2; return [{id: 'hp', x, y, w: q, h, pts: [[x - 12, y], [x + q, y], [x + q, y + h], [x + 6, y + h]]}, {id: 'gun', x: x + q + g, y, w: m, h, pts: [[x + q + g, y], [x + q + g + m, y], [x + q + g + m, y + h], [x + q + g, y + h]]}, {id: 'sys', x: x + q + g * 2 + m, y, w: q, h, pts: [[x + q + g * 2 + m, y], [x + A + 12, y], [x + A - 6, y + h], [x + q + g * 2 + m, y + h]]}]; }
  const w = 2 * f - 60, y0 = H - ch + 40, hh = ch - 54, x0 = side + 6, tw = a - 26, bw = tw + hh * .42; return [box('gun', c - w / 2, 13, w, d - 27, 16), {id: 'hp', x: x0, y: y0, w: tw, h: hh, pts: [[x0, y0], [x0 + tw, y0], [x0 + bw, y0 + hh], [x0, y0 + hh]]}, {id: 'sys', x: W - x0 - tw, y: y0, w: tw, h: hh, pts: [[W - x0, y0], [W - x0 - tw, y0], [W - x0 - bw, y0 + hh], [W - x0, y0 + hh]]}];
}
/** Лампы на щеках: по две у скошенного края (как кружки на рисунке). */
export const lamps = L => { const {H, W, ch, a, cw, touch} = L, u = touch ? 0.62 : 1, y0 = H - ch, p = t => [a + (cw - a) * (.16 + .84 * t), y0 + ch * (.07 + .93 * t)]; return [.22, .44].flatMap(t => { const [x, y] = p(t), k = (touch ? 17 : 27) * u; return [[x - k, y, 0], [W - x + k, y, 1]]; }); };
