// IMAGO — движение героя и столкновения с коробками уровня.
// Одна и та же логика в просмотрщике (этот файл) и в Unity (HeroMotor.cs — перенос строка в строку).
// Координаты игровые: x восток, y вверх, z север. Игрок — «капсула» из трёх сфер, p — точка под ногами.
// Движение как в Ultrakill, переведённое в метры IMAGO.
// Плюс наш тройной прыжок (у Ultrakill его нет).
// Масштаб: V1 ростом около 3.5 единицы Unity, наш герой 1.8 м → U = 1.8 / 3.5 ≈ 0.514 м на их единицу.
// Расстояния и скорости умножаются на U, время не меняется — значит, ощущение то же.
// «вики» — число из ULTRAKILL Wiki; «оценка» — в открытых источниках числа нет, подобрано по описанию.
const U = 1.8 / 3.5;
export const K = {
  R: 0.45, H: 1.8, EYE: 1.62, EYE_SLIDE: 0.8, U,
  WALK: 16.5 * U,                    // 8.5 м/с — ходьба (вики 16.5 u/s)
  SLIDE: 24 * U,                     // 12.3 м/с — подкат (вики 24)
  SLIDE_SIDE: 5 * U,                 // +2.6 м/с вбок во время подката (вики +5)
  SLIDE_MAX: 72 * U,                 // 37 м/с — потолок разгона подкатами (вики 72)
  SLIDE_FR: 1.5,                     // как быстро лишняя скорость подката гаснет до 12.3 (оценка)
  DASH: 49.5 * U,                    // 25.5 м/с — рывок (вики 49.5)
  DASH_T: 0.22, IFRAMES: 0.2,        // рывок 0.22 с ≈ 5.6 м, неуязвимость 0.2 с (оценка по вики «около 0.2 с»)
  STAMINA: 3, REGEN: 0.7,            // 3 деления, +0.7 в секунду (вики, обычная сложность)
  SLAM: 100 * U, FALL_MAX: 100 * U,  // 51 м/с — удар вниз и предельная скорость падения (вики 100)
  SLAM_CTRL: 0.48 * U,               // управление в ударе вниз почти нулевое (вики 0.48)
  BOUNCE_DEF: 30 * U,                // 15.4 м — к этой высоте сходятся отскоки (вики ~30 u)
  BOUNCE_MAX: 48 * U,                // 24.7 м — потолок отскока (оценка)
  BOUNCE_WIN: 0.1,                   // окно для отскока после приземления (оценка)
  SUPER: [24.75 * U, 12.375 * U, 6.1875 * U],   // прибавка прыжка в 1-й, 2-й, 3-й кадр после конца подката (вики)
  GRAV: 32, JUMP_H: 3.4,             // прыжок почти на два роста (вики: «почти вдвое выше себя»); сила тяжести — оценка, та же, что у трамплинов карты
  GACC: 90, FRICTION: 70, AACC: 60,  // разгон на земле, торможение, управление в воздухе (оценка: «в воздухе почти как на земле»)
  WALLJUMPS: 3, WJ_V: 13, WJ_H: 9,   // 3 прыжка от стен за полёт (вики), сила — оценка
  AIRJUMPS: 2,                       // наш тройной прыжок: с земли и ещё два в воздухе (в Ultrakill его нет — оставлен по решению автора)
  COYOTE: 0.1, MAXH: 45, KILLY: -40,
};
K.JUMP = Math.sqrt(2 * K.GRAV * K.JUMP_H);   // 14.75 м/с вверх
// Цепляние за стену: падаешь всё быстрее, чем дольше держишься (вики), до 51 м/с. Кривая — оценка.
export function clingFall(t) { return Math.min(K.FALL_MAX, 1.2 + 2.5 * t + 3.5 * t * t); }
const EMPTY = [];

const DYN = 96;                    // места под временные коробки: 0–15 — стены мага, 16–63 — бочки, 64–87 — машины на весу (cars.js)
export function makeWorld(buf, lifts, pads) {
  const dv = new DataView(buf), n = dv.getUint32(4, true);
  const B = new Float32Array((n + DYN) * 15), F = new Uint32Array(n + DYN);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 15; k++) B[i * 15 + k] = dv.getFloat32(8 + i * 64 + k * 4, true);
    F[i] = dv.getUint32(8 + i * 64 + 60, true);
  }
  const CS = 8, G0 = -160, GN = 40, cells = [];
  for (let i = 0; i < GN * GN; i++) cells.push([]);
  for (let i = 0; i < n; i++) {
    if (F[i] & 2) continue;
    const o = i * 15, hx = B[o + 12], hy = B[o + 13], hz = B[o + 14];
    const ex = Math.abs(B[o + 3]) * hx + Math.abs(B[o + 6]) * hy + Math.abs(B[o + 9]) * hz + 1.2;
    const ez = Math.abs(B[o + 5]) * hx + Math.abs(B[o + 8]) * hy + Math.abs(B[o + 11]) * hz + 1.2;
    const x0 = Math.max(0, Math.floor((B[o] - ex - G0) / CS)), x1 = Math.min(GN - 1, Math.floor((B[o] + ex - G0) / CS));
    const z0 = Math.max(0, Math.floor((B[o + 2] - ez - G0) / CS)), z1 = Math.min(GN - 1, Math.floor((B[o + 2] + ez - G0) / CS));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) cells[z * GN + x].push(i);
  }
  return { B, F, n, cells, CS, G0, GN, lifts: lifts || [], pads: pads || [], dyn: [] };
}

// Временная коробка: c — центр, ax ay az — оси, h — половинки. slot 0…15; null вместо c — убрать.
export function setDynBox(W, slot, c, ax, ay, az, h) {
  const i = W.n + slot, k = W.dyn.indexOf(i);
  if (!c) { if (k >= 0) W.dyn.splice(k, 1); return; }
  W.B.set([c[0], c[1], c[2], ax[0], ax[1], ax[2], ay[0], ay[1], ay[2], az[0], az[1], az[2], h[0], h[1], h[2]], i * 15); W.F[i] = 1;
  if (k < 0) W.dyn.push(i);
}

export function cellList(W, x, z) {
  const cx = Math.floor((x - W.G0) / W.CS), cz = Math.floor((z - W.G0) / W.CS);
  if (cx < 0 || cz < 0 || cx >= W.GN || cz >= W.GN) return EMPTY;
  return W.cells[cz * W.GN + cx];
}

// Выталкивает сферу (c — центр, меняется) из коробок. В out копит контакты.
function collideSphere(W, c, r, out) {
  const B = W.B, list = cellList(W, c[0], c[2]), nl = list.length, dyn = W.dyn;
  for (let li = 0; li < nl + dyn.length; li++) {
    const idx = li < nl ? list[li] : dyn[li - nl], o = idx * 15;
    const dx = c[0] - B[o], dy = c[1] - B[o + 1], dz = c[2] - B[o + 2];
    const lx = dx * B[o + 3] + dy * B[o + 4] + dz * B[o + 5];
    const ly = dx * B[o + 6] + dy * B[o + 7] + dz * B[o + 8];
    const lz = dx * B[o + 9] + dy * B[o + 10] + dz * B[o + 11];
    const hx = B[o + 12], hy = B[o + 13], hz = B[o + 14];
    const qx = lx < -hx ? -hx : lx > hx ? hx : lx, qy = ly < -hy ? -hy : ly > hy ? hy : ly, qz = lz < -hz ? -hz : lz > hz ? hz : lz;
    const ex = lx - qx, ey = ly - qy, ez = lz - qz, d2 = ex * ex + ey * ey + ez * ez;
    if (d2 > r * r) continue;
    let nx = 0, ny = 0, nz = 0, pen;
    if (d2 > 1e-10) { const d = Math.sqrt(d2); pen = r - d; nx = ex / d; ny = ey / d; nz = ez / d; }
    else {
      const px = hx - Math.abs(lx), py = hy - Math.abs(ly), pz = hz - Math.abs(lz);
      if (px <= py && px <= pz) { nx = lx < 0 ? -1 : 1; pen = px + r; }
      else if (py <= pz) { ny = ly < 0 ? -1 : 1; pen = py + r; }
      else { nz = lz < 0 ? -1 : 1; pen = pz + r; }
    }
    const wx = nx * B[o + 3] + ny * B[o + 6] + nz * B[o + 9];
    const wy = nx * B[o + 4] + ny * B[o + 7] + nz * B[o + 10];
    const wz = nx * B[o + 5] + ny * B[o + 8] + nz * B[o + 11];
    c[0] += wx * pen; c[1] += wy * pen; c[2] += wz * pen;
    out.dx += wx * pen; out.dy += wy * pen; out.dz += wz * pen;
    if (wy > 0.7) { out.ground = true; if (wy > out.gny) { out.gnx = wx; out.gny = wy; out.gnz = wz; } }
    else if (wy < -0.5) out.ceil = true;
    else if (Math.abs(wy) < 0.35) {
      const l = Math.hypot(wx, wz) || 1;
      out.side = true; out.snx = wx / l; out.snz = wz / l;
      if (!(W.F[idx] & 1)) { out.wall = true; out.wnx = wx / l; out.wnz = wz / l; }
    }
  }
}

export function overlaps(W, x, y, z, r) {
  const B = W.B, list = cellList(W, x, z), nl = list.length, dyn = W.dyn;
  for (let li = 0; li < nl + dyn.length; li++) {
    const o = (li < nl ? list[li] : dyn[li - nl]) * 15, dx = x - B[o], dy = y - B[o + 1], dz = z - B[o + 2];
    const lx = dx * B[o + 3] + dy * B[o + 4] + dz * B[o + 5], ly = dx * B[o + 6] + dy * B[o + 7] + dz * B[o + 8], lz = dx * B[o + 9] + dy * B[o + 10] + dz * B[o + 11];
    const hx = B[o + 12], hy = B[o + 13], hz = B[o + 14];
    const ex = lx - (lx < -hx ? -hx : lx > hx ? hx : lx), ey = ly - (ly < -hy ? -hy : ly > hy ? hy : ly), ez = lz - (lz < -hz ? -hz : lz > hz ? hz : lz);
    if (ex * ex + ey * ey + ez * ez < r * r) return true;
  }
  return false;
}

// Луч вниз из (x, y, z) на длину len. Возвращает высоту попадания или -1e9; в hit.ny — наклон поверхности.
export function rayDown(W, x, y, z, len, hit) {
  const B = W.B, list = cellList(W, x, z);
  let best = len + 1, bny = 0;
  for (let li = 0; li < list.length; li++) {
    const o = list[li] * 15, dx = x - B[o], dy = y - B[o + 1], dz = z - B[o + 2];
    let tmin = 0, tmax = len, ax = -1, sg = 0, ok = true;
    for (let a = 0; a < 3; a++) {
      const lo = dx * B[o + 3 + a * 3] + dy * B[o + 4 + a * 3] + dz * B[o + 5 + a * 3], ld = -B[o + 4 + a * 3], h = B[o + 12 + a];
      if (Math.abs(ld) < 1e-7) { if (lo < -h || lo > h) { ok = false; break; } }
      else {
        let t1 = (-h - lo) / ld, t2 = (h - lo) / ld, s = -1;
        if (t1 > t2) { const q = t1; t1 = t2; t2 = q; s = 1; }
        if (t1 > tmin) { tmin = t1; ax = a; sg = s; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) { ok = false; break; }
      }
    }
    if (!ok || ax < 0) continue;
    if (tmin < best) { best = tmin; bny = sg * B[o + 4 + ax * 3]; }
  }
  if (best > len) return -1e9;
  if (hit) hit.ny = bny;
  return y - best;
}

export function newState(x, y, z, yaw) {
  return {
    p: [x, y, z], v: [0, 0, 0], yaw: yaw || 0, grounded: false, coyote: 0,
    stamina: K.STAMINA, dashT: 0, ddx: 0, ddz: 1, dashGround: false, iframe: 0, storedIF: 0,
    sliding: false, sdx: 0, sdz: 1, slideV: 0, slideBlock: false, slideRel: 9, slideRelV: 0, airSlide: false,
    slam: false, slamY: 0, slamLandT: 0, slamH: 0, slamStore: false, slamHold: -1,
    wallJumps: 0, airJumps: K.AIRJUMPS, clingT: 0, clinging: false, onWall: false, wnx: 0, wnz: 0, ctrlWas: false,
    padT: 0, inLift: false, dead: false, jam: 0, ok: null, ok2: null, fallV: 0, stepUp: 0, event: '', events: [],
  };
}

const _c = [0, 0, 0], _c2 = [0, 0, 0], _hit = { ny: 0 };
const _out2 = { ground: false, ceil: false, side: false, wall: false, gnx: 0, gny: 0, gnz: 0, snx: 0, snz: 0, wnx: 0, wnz: 0, dx: 0, dy: 0, dz: 0 };
// Зажат ли игрок в этой точке между полом и потолком (например, оказался внутри препятствия).
function squeezedAt(W, x, y, z) {
  const o = _out2; o.ground = o.ceil = false; o.gny = 0;
  for (let k = 0; k < 3; k++) { _c2[0] = x; _c2[1] = y + (k === 0 ? K.R : k === 1 ? K.H * 0.5 : K.H - K.R); _c2[2] = z; collideSphere(W, _c2, K.R, o); }
  return o.ground && o.ceil;
}
// Насколько глубоко верх и середина героя сидят в препятствиях в этой точке.
function jamDepth(W, x, y, z) {
  let d = 0; const o = _out2; for (let k = 1; k < 3; k++) { o.dx = o.dy = o.dz = 0; _c2[0] = x; _c2[1] = y + (k === 1 ? K.H * 0.5 : K.H - K.R); _c2[2] = z; collideSphere(W, _c2, K.R, o); d += Math.hypot(o.dx, o.dy, o.dz); }
  return d;
}
// Есть ли рядом стена для прыжка от неё: сфера чуть шире героя на уровне пояса. Нормаль — в S.nwx/nwz.
function wallNear(W, S) {
  const o = _out2; o.side = false; o.ground = o.ceil = false; o.gny = 0; o.dx = o.dy = o.dz = 0;
  for (let k = 0; k < 2; k++) {
    _c2[0] = S.p[0]; _c2[1] = S.p[1] + (k === 0 ? 0.7 : 1.3); _c2[2] = S.p[2];
    collideSphere(W, _c2, K.R + 0.55, o);
  }
  if (!o.side) return false;
  const l = Math.hypot(o.dx, o.dz);
  if (l > 1e-4) { S.nwx = o.dx / l; S.nwz = o.dz / l; } else { S.nwx = o.snx; S.nwz = o.snz; }
  return true;
}
const _out = { ground: false, ceil: false, side: false, wall: false, gnx: 0, gny: 0, gnz: 0, snx: 0, snz: 0, wnx: 0, wnz: 0, dx: 0, dy: 0, dz: 0 };

function ev(S, e) { S.event = e; S.events.push(e); }

// Один подшаг. I: { mx, mz, jump, dash, slidePress, slideHeld, enemyNear } — нажатия приходят только в первый подшаг кадра.
function sub(S, I, h, W) {
  const p = S.p, v = S.v;
  const fx = Math.sin(S.yaw), fz = Math.cos(S.yaw), rx = fz, rz = -fx;
  let wx = fx * I.mz + rx * I.mx, wz = fz * I.mz + rz * I.mx;
  const wl = Math.hypot(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }
  const ul = Math.hypot(wx, wz), ux = ul > 1e-6 ? wx / ul : fx, uz = ul > 1e-6 ? wz / ul : fz;   // куда жмём (или вперёд)
  S.event = '';

  // таймеры и стамина (пока в подкате — не восстанавливается)
  if (S.iframe > 0) S.iframe -= h;
  if (!S.sliding) S.stamina = Math.min(K.STAMINA, S.stamina + K.REGEN * h);
  S.slideRel += h;
  if (S.slamLandT > 0) S.slamLandT -= h;
  if (!I.slideHeld) S.slideBlock = false;
  if (S.slamHold >= 0) {                                  // удар вниз с удержанием Ctrl 0.1 с после приземления — волна
    if (!I.slideHeld) S.slamHold = -1;
    else if ((S.slamHold += h) >= 0.1) { S.slamHold = -1; ev(S, 'slamwave'); }
  }

  // рывок: 1 деление, только по горизонтали, гасит падение и отменяет подкат и удар вниз
  if (I.dash && S.stamina >= 1) {
    S.stamina -= 1; S.dashT = K.DASH_T; S.iframe = K.IFRAMES; S.ddx = ux; S.ddz = uz;
    S.dashGround = S.grounded || S.coyote > 0;
    S.sliding = false; S.slam = false; S.slamLandT = 0; S.storedIF = 0; S.clingT = 0;
    ev(S, 'dash');
  }
  // Ctrl в воздухе — удар вниз
  if (I.slidePress && !S.grounded && S.coyote <= 0 && !S.slam) {
    S.slam = true; S.slamY = p[1]; S.dashT = 0; S.clinging = false; ev(S, 'slam');
  }
  // подкат: Ctrl на земле. Начатый во время рывка — «хранит» неуязвимость рывка
  if (I.slideHeld && !S.slideBlock && !S.sliding && (S.grounded || S.coyote > 0) && !S.slam) {
    const sp = S.dashT > 0 ? K.DASH : Math.hypot(v[0], v[2]);
    if (S.dashT > 0) { S.sdx = S.ddx; S.sdz = S.ddz; S.storedIF = Math.max(0, S.iframe); S.dashT = 0; }
    else { S.sdx = ux; S.sdz = uz; }
    S.slideV = Math.min(K.SLIDE_MAX, Math.max(K.SLIDE, I.slidePress && S.slamLandT > 0 ? 0 : sp));   // подкат из удара вниз скорость не хранит
    S.sliding = true; S.slamLandT = 0; S.slamHold = -1;
    ev(S, 'slide');
  }
  if (S.sliding && !I.slideHeld) {                       // отпустил Ctrl — подкат кончился; 3 кадра на «суперпрыжок»
    S.sliding = false; S.slideRel = 0; S.slideRelV = S.slideV; S.storedIF = 0;
  }

  // прыжки
  if (I.dash || I.slidePress) S.tether = null;           // рывок и удар вниз отцепляют
  if (I.jump && S.tether) {                              // прыжок с цепи: отцепился и подпрыгнул, воздушные прыжки целы
    S.tether = null; v[1] = Math.max(v[1], K.JUMP * 0.9); S.grounded = false; S.coyote = 0; ev(S, 'jump');
  } else if (I.jump) {
    const onGround = S.grounded || S.coyote > 0;
    if (S.sliding) {                                     // прыжок из подката: скорость подката сохраняется
      let sp = S.slideV; if (S.storedIF > 0) sp = Math.max(sp, K.DASH);
      v[0] = S.sdx * sp; v[2] = S.sdz * sp; v[1] = K.JUMP * 0.92;
      S.sliding = false; S.storedIF = 0; S.airSlide = true; S.grounded = false; S.coyote = 0; ev(S, 'slidejump');
    } else if (S.dashT > 0 && S.dashGround && onGround) {   // прыжок из рывка: летишь со скоростью рывка
      if (S.stamina >= 1) { S.stamina -= 1; v[0] = S.ddx * K.DASH; v[2] = S.ddz * K.DASH; S.airSlide = true; ev(S, 'dashjump'); }
      else { v[0] = S.ddx * K.WALK; v[2] = S.ddz * K.WALK; ev(S, 'jump'); }
      v[1] = K.JUMP; S.dashT = 0; S.grounded = false; S.coyote = 0;
    } else if (S.slamLandT > 0) {                        // отскок после удара вниз
      const hb = S.slamStore ? K.BOUNCE_MAX
        : Math.min(K.BOUNCE_MAX, Math.max(K.JUMP_H, S.slamH + 0.25 * (K.BOUNCE_DEF - S.slamH)));
      v[1] = Math.sqrt(2 * K.GRAV * hb); S.slamLandT = 0; S.slamStore = false; S.slamHold = -1;
      S.grounded = false; S.coyote = 0; ev(S, 'bounce');
    } else if (onGround) {
      v[1] = K.JUMP; S.grounded = false; S.coyote = 0;
      if (S.slideRel < 3 / 60 && S.slideRelV > 0) {      // «суперпрыжок»: прыгнул в первые 3 кадра после конца подката
        const k = Math.min(2, Math.floor(S.slideRel * 60)), hs = Math.hypot(v[0], v[2]);
        const sp = Math.min(K.SLIDE_MAX, Math.max(hs, S.slideRelV) + K.SUPER[k]);
        const dx = hs > 0.5 ? v[0] / hs : S.sdx, dz = hs > 0.5 ? v[2] / hs : S.sdz;
        v[0] = dx * sp; v[2] = dz * sp; S.airSlide = true; S.slideRelV = 0; ev(S, 'superjump');
      } else ev(S, 'jump');
    } else if (S.wallJumps < K.WALLJUMPS && wallNear(W, S)) {   // прыжок от стены
      const nx = S.nwx, nz = S.nwz, hs = Math.hypot(v[0], v[2]), vn = v[0] * nx + v[2] * nz;
      if (S.slam) { S.slam = false; S.slamStore = true; }        // удар вниз, отменённый прыжком от стены, «копит» отскок
      if (S.airSlide && hs > K.WALK * 1.1 && vn < 0) {           // на скорости — отражаемся, скорость сохраняется
        v[0] -= 2 * vn * nx; v[2] -= 2 * vn * nz; v[1] = K.JUMP * 0.6;
      } else { v[0] = nx * K.WJ_H; v[2] = nz * K.WJ_H; v[1] = K.WJ_V; }
      S.wallJumps++; S.clingT = 0; S.clinging = false; S.dashT = 0; ev(S, 'walljump');
    } else if (I.enemyNear) {                           // шаг от врага: как прыжок с земли, инерция по горизонтали сохраняется
      v[1] = K.JUMP; S.wallJumps = 0; S.airJumps = K.AIRJUMPS; S.clingT = 0; S.slam = false; S.dashT = 0; ev(S, 'enemystep');
    } else if (S.airJumps > 0) {                        // прыжок в воздухе (тройной прыжок); отменяет удар вниз и рывок
      S.airJumps--; v[1] = K.JUMP; S.slam = false; S.clingT = 0; S.clinging = false;
      if (S.dashT > 0) { S.dashT = 0; v[0] = S.ddx * K.WALK; v[2] = S.ddz * K.WALK; }
      ev(S, 'airjump');
    }
  }

  // скорость по состоянию
  if (S.dashT > 0) {
    v[0] = S.ddx * K.DASH; v[2] = S.ddz * K.DASH; v[1] = 0; S.dashT -= h;
    if (S.dashT <= 0) { v[0] = S.ddx * K.WALK; v[2] = S.ddz * K.WALK; }   // после рывка — обратно на скорость ходьбы
  } else if (S.tether) {                                 // цепь тянет к точке: разгон вдоль цепи, боковая скорость гаснет медленно — можно раскачаться
    const T = S.tether, tx = T[0] - p[0], ty = T[1] - p[1] - 1.1, tz = T[2] - p[2], d = Math.hypot(tx, ty, tz);
    S.airSlide = true; S.clinging = false;
    if (d < 1.1) { const k = Math.max(0, 1 - 14 * h); v[0] *= k; v[1] *= k; v[2] *= k; }                     // долетел — висит
    else {
      const nx = tx / d, ny = ty / d, nz = tz / d; let vn = v[0] * nx + v[1] * ny + v[2] * nz;
      let sx = v[0] - nx * vn, sy = v[1] - ny * vn, sz = v[2] - nz * vn;
      const want = Math.min(28, 4 + (d - 1.1) * 10), dv = want - vn; vn += Math.max(-220 * h, Math.min(170 * h, dv));
      const k = Math.max(0, 1 - 1.8 * h); sx = sx * k + wx * 34 * h; sy *= k; sz = sz * k + wz * 34 * h;
      const sl = Math.hypot(sx, sy, sz); if (sl > 15) { sx *= 15 / sl; sy *= 15 / sl; sz *= 15 / sl; }
      v[0] = nx * vn + sx; v[1] = ny * vn + sy; v[2] = nz * vn + sz;
      if (v[1] > 0.5) { S.grounded = false; S.coyote = 0; }
    }
  } else if (S.slam) {
    v[0] = wx * K.SLAM_CTRL; v[2] = wz * K.SLAM_CTRL; v[1] = -K.SLAM;
  } else {
    if (S.sliding) {
      if (S.slideV > K.SLIDE) S.slideV -= (S.slideV - K.SLIDE) * Math.min(1, K.SLIDE_FR * h);
      const side = I.mx * K.SLIDE_SIDE;                  // влево-вправо можно чуть сместиться, но не повернуть
      v[0] = S.sdx * S.slideV + S.sdz * side; v[2] = S.sdz * S.slideV - S.sdx * side;
      if (S.storedIF > 0) { S.storedIF -= h * 0.2; S.iframe = Math.max(S.iframe, S.storedIF); }
    } else if (S.grounded) {
      const tx = wx * K.WALK, tz = wz * K.WALK, acc = (wl > 0.05 ? K.GACC : K.FRICTION) * h;
      const dx = tx - v[0], dz = tz - v[2], dl = Math.hypot(dx, dz);
      if (dl <= acc) { v[0] = tx; v[2] = tz; } else { v[0] += dx / dl * acc; v[2] += dz / dl * acc; }
    } else if (wl > 0.05) {                              // в воздухе: рулишь почти как на земле, набранную скорость не теряешь
      const old = Math.max(K.WALK, Math.hypot(v[0], v[2]));
      v[0] += wx * K.AACC * h; v[2] += wz * K.AACC * h;
      const nw = Math.hypot(v[0], v[2]); if (nw > old) { v[0] *= old / nw; v[2] *= old / nw; }
    }
    v[1] = Math.max(-K.FALL_MAX, v[1] - K.GRAV * h);
    // цепляние за стену: в воздухе, падаешь, жмёшь в стену
    const into = -(wx * S.wnx + wz * S.wnz);
    if (!S.grounded && S.onWall && v[1] < 0 && into > 0.3) {
      if (!S.clinging) { S.clinging = true; ev(S, 'cling'); }
      S.clingT += h; v[1] = -clingFall(S.clingT);
    } else S.clinging = false;
    // грави-лифты
    S.inLift = false;
    for (let i = 0; i < W.lifts.length; i++) {
      const L = W.lifts[i];
      if (p[1] >= L[1] - 0.5 && p[1] < L[4] && Math.hypot(p[0] - L[0], p[2] - L[2]) < L[3] + (L[6] || 0)) {      // L[6] — запас: задел луч плечом или прижался к стене рядом — всё ещё несёт
        v[1] += (L[5] - v[1]) * Math.min(1, h * 9); S.wallJumps = 0; S.airJumps = K.AIRJUMPS; S.clingT = 0; S.inLift = true;
        if (wl < 0.05 && p[1] < L[4] - 1.5) { const q = Math.min(1, h * 6); v[0] += ((L[0] - p[0]) * 2.2 - v[0]) * q; v[2] += ((L[2] - p[2]) * 2.2 - v[2]) * q; }      // никуда не жмёшь — луч держит, с разбега насквозь не пролетаешь
      }
    }
    // грави-трамплины: бросают по дуге (скорость задана в данных карты)
    if (S.padT > 0) S.padT -= h;
    else for (let i = 0; i < W.pads.length; i++) {
      const P = W.pads[i];
      if (Math.abs(p[1] - P[1]) < 0.7 && Math.hypot(p[0] - P[0], p[2] - P[2]) < P[3]) {
        v[0] = P[4]; v[1] = P[5]; v[2] = P[6]; S.grounded = false; S.coyote = 0; S.wallJumps = 0; S.airJumps = K.AIRJUMPS; S.padT = 0.5;
        S.sliding = false; S.slam = false; S.airSlide = true; ev(S, 'pad');
      }
    }
  }
  const sh = Math.hypot(v[0], v[2]); if (sh > K.MAXH) { v[0] *= K.MAXH / sh; v[2] *= K.MAXH / sh; }
  const ox = p[0], oy = p[1], oz = p[2];
  p[0] += v[0] * h; p[1] += v[1] * h; p[2] += v[2] * h;
  // столкновения: три сферы, два прохода
  const o = _out; o.ground = o.ceil = o.side = o.wall = false; o.gny = 0; o.dx = o.dy = o.dz = 0;
  for (let it = 0; it < 2; it++) {
    for (let k = 0; k < 3; k++) {
      const cy = k === 0 ? K.R : k === 1 ? K.H * 0.5 : K.H - K.R;
      _c[0] = p[0]; _c[1] = p[1] + cy; _c[2] = p[2];
      const bx = _c[0], by = _c[1], bz = _c[2];
      collideSphere(W, _c, K.R, o);
      p[0] += _c[0] - bx; p[1] += _c[1] - by; p[2] += _c[2] - bz;
    }
  }
  // зажало между полом и потолком (щель под наклонной плитой и т.п.): в щель не лезем — шаг отменяется
  if (o.ground && o.ceil && !squeezedAt(W, ox, oy, oz)) {
    // но прочь из щели — можно: если по горизонтали становится не теснее, шаг по полу разрешён
    const nx = ox + v[0] * h, nz = oz + v[2] * h, free = (v[0] || v[2]) && jamDepth(W, nx, oy + 0.01, nz) <= jamDepth(W, ox, oy + 0.01, oz) && !overlaps(W, nx, oy + K.R + 0.05, nz, K.R - 0.02);
    p[0] = free ? nx : ox; p[1] = oy; p[2] = free ? nz : oz; if (!free) { v[0] = 0; v[2] = 0; } v[1] = 0; S.grounded = true; S.slam = false; S.coyote = K.COYOTE;
    if (S.sliding) { S.sliding = false; S.slideBlock = true; }
    // застрял по-настоящему: четверть секунды жмёшь идти, а не идётся — вернуть туда, где ещё ходилось
    if (free || wl < 0.1) { if (free) S.jam = 0; } else if ((S.jam += h) > 0.25 && S.ok) { p[0] = S.ok[0]; p[1] = S.ok[1]; p[2] = S.ok[2]; S.jam = 0; }
    return;
  }
  S.jam = 0; if (S.grounded && !o.ceil && !o.side) S.ok = S.ok2, S.ok2 = Math.hypot(p[0] - (S.ok2 ? S.ok2[0] : 1e9), p[2] - (S.ok2 ? S.ok2[2] : 1e9)) > 0.6 ? [p[0], p[1], p[2]] : S.ok2;
  const was = S.grounded;
  if (o.ground && v[1] <= 0.01) {
    if (!was) {
      S.fallV = v[1];
      if (S.slam) {                                      // приземлился из удара вниз: окно для отскока
        S.slam = false; S.slamH = Math.max(0, S.slamY - p[1]); S.slamLandT = K.BOUNCE_WIN;
        S.slamHold = I.slideHeld ? 0 : -1; S.slideBlock = I.slideHeld; ev(S, 'slamland');
      } else if (S.events.indexOf('land') < 0) ev(S, 'land');
    }
    v[1] = 0; S.grounded = true; S.wallJumps = 0; S.airJumps = K.AIRJUMPS; S.clingT = 0; S.clinging = false; S.coyote = K.COYOTE; S.airSlide = false;
    if (S.slamLandT <= 0) S.slamStore = false;
  } else {
    S.grounded = false;
    if (was && v[1] <= 0.01 && (S.dashT <= 0 || S.dashGround)) {   // прилипание к земле на спусках (и в рывке по земле)
      const gy = rayDown(W, p[0], p[1] + 0.4, p[2], 0.95, _hit);
      if (gy > -1e8 && _hit.ny > 0.7) { p[1] = gy; v[1] = 0; S.grounded = true; S.coyote = K.COYOTE; }
    }
    if (!S.grounded) {
      S.coyote -= h;
      if (S.sliding && S.coyote <= 0) { S.sliding = false; S.airSlide = true; }   // съехал с края — летишь с этой скоростью
    }
  }
  // стоишь на склоне — стоишь: без этого герой сползал по плите на 15 см в секунду
  if (was && S.grounded && o.ground && !o.side && !o.ceil && wl < 0.05 && !S.sliding && S.dashT <= 0 && Math.abs(v[0]) + Math.abs(v[2]) < 0.02) { p[0] = ox; p[1] = oy; p[2] = oz; }
  if (o.ceil && v[1] > 0) v[1] = 0;
  if (o.side) {
    const vn = v[0] * o.snx + v[2] * o.snz;
    if (vn < 0) { v[0] -= o.snx * vn; v[2] -= o.snz * vn; }
    if (S.sliding && S.sdx * o.snx + S.sdz * o.snz < -0.6) { S.sliding = false; S.slideBlock = true; }   // подкат в стену — конец
  }
  S.onWall = o.side && !S.grounded; if (o.side) { S.wnx = o.snx; S.wnz = o.snz; }
  // шаг на бордюр/ступеньку до 0.55 м: упёрлись в стенку, а впереди по ходу есть низкая опора
  const mvx = S.sliding ? S.sdx : ux, mvz = S.sliding ? S.sdz : uz;
  if (S.grounded && o.side && (wl > 0.1 || S.sliding)) {
    const ax = p[0] + mvx * (K.R + 0.18), az = p[2] + mvz * (K.R + 0.18);
    const gy = rayDown(W, ax, p[1] + 0.62, az, 0.6, _hit);
    if (gy > p[1] + 0.04 && _hit.ny > 0.7 && !overlaps(W, ax, gy + K.R + 0.06, az, K.R - 0.05) && !overlaps(W, ax, gy + K.H - K.R, az, K.R - 0.05)) {
      S.stepUp += gy + 0.02 - p[1];                       // на сколько подняло — камера догонит плавно
      p[1] = gy + 0.02; p[0] += mvx * (K.R + 0.06); p[2] += mvz * (K.R + 0.06); ev(S, 'step');
    }
  }
  if (p[1] < K.KILLY) S.dead = true;
}

// inp: { mx, mz, yaw, jump, dash, slide, enemyNear } — jump и dash это нажатия (срабатывают один раз), slide — Ctrl зажат.
// После вызова в S.events — что случилось за кадр (для камеры и звука).
export function step(S, inp, dt, W) {
  S.yaw = inp.yaw; S.events.length = 0; S.stepUp = 0;
  const held = !!inp.slide, press = held && !S.ctrlWas; S.ctrlWas = held;
  // шагов тем больше, чем выше скорость; рывок и удар вниз учитываем заранее, чтобы не влететь внутрь тонкой плиты
  const sp = Math.max(Math.hypot(S.v[0], S.v[1], S.v[2]), (inp.dash || S.dashT > 0) ? K.DASH : 0, (S.slam || (press && !S.grounded)) ? K.SLAM : 0);
  const n = Math.max(1, Math.min(16, Math.ceil(Math.max(dt / 0.0167, (sp + 8) * dt / 0.2))));
  const I = { mx: inp.mx, mz: inp.mz, jump: !!inp.jump, dash: !!inp.dash, slidePress: press, slideHeld: held, enemyNear: !!inp.enemyNear };
  for (let i = 0; i < n; i++) {
    sub(S, I, dt / n, W);
    I.jump = I.dash = I.slidePress = false;
  }
  S.event = S.events.length ? S.events[S.events.length - 1] : '';
}
