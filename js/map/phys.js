// IMAGO — движение героя и столкновения с коробками уровня.
// Одна и та же логика в просмотрщике (этот файл) и в Unity (HeroMotor.cs — перенос строка в строку).
// Координаты игровые: x восток, y вверх, z север. Игрок — «капсула» из трёх сфер, p — точка под ногами.
export const K = {
  R: 0.45, H: 1.8, EYE: 1.62,
  RUN: 11, GACC: 90, AACC: 38, FRICTION: 70, GRAV: 32,
  JUMP: 12.8,            // высота одного прыжка 2.56 м
  AIRJUMPS: 2,           // тройной прыжок: с земли + два в воздухе
  WALLJUMPS: 3, WALLTIME: 1.7, WALLGRAV: 0.12, WALLSPEED: 12.5, WALLKICK: 7,
  DASH_V: 30, DASH_T: 0.16, DASH_CD: 0.9,
  MANTLE: 1.5,           // подтягивание на уступ до 1.5 м выше ног
  MAXH: 30, KILLY: -40,
};
const EMPTY = [];

export function makeWorld(buf, lifts, pads) {
  const dv = new DataView(buf), n = dv.getUint32(4, true);
  const B = new Float32Array(n * 15), F = new Uint32Array(n);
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
  return { B, F, n, cells, CS, G0, GN, lifts: lifts || [], pads: pads || [] };
}

function cellList(W, x, z) {
  const cx = Math.floor((x - W.G0) / W.CS), cz = Math.floor((z - W.G0) / W.CS);
  if (cx < 0 || cz < 0 || cx >= W.GN || cz >= W.GN) return EMPTY;
  return W.cells[cz * W.GN + cx];
}

// Выталкивает сферу (c — центр, меняется) из коробок. В out копит контакты.
function collideSphere(W, c, r, out) {
  const B = W.B, list = cellList(W, c[0], c[2]);
  for (let li = 0; li < list.length; li++) {
    const idx = list[li], o = idx * 15;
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
  const B = W.B, list = cellList(W, x, z);
  for (let li = 0; li < list.length; li++) {
    const o = list[li] * 15, dx = x - B[o], dy = y - B[o + 1], dz = z - B[o + 2];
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
  return { p: [x, y, z], v: [0, 0, 0], yaw: yaw || 0, grounded: false, airJumps: K.AIRJUMPS, wallJumps: 0, wallT: 0, onWall: false, wnx: 0, wnz: 0,
           dashT: 0, dashCd: 0, ddx: 0, ddz: 0, coyote: 0, mantleT: 0, padT: 0, inLift: false, dead: false, event: '' };
}

const _c = [0, 0, 0], _c2 = [0, 0, 0], _hit = { ny: 0 };
const _out2 = { ground: false, ceil: false, side: false, wall: false, gnx: 0, gny: 0, gnz: 0, snx: 0, snz: 0, wnx: 0, wnz: 0, dx: 0, dy: 0, dz: 0 };
// Зажат ли игрок в этой точке между полом и потолком (например, оказался внутри препятствия).
function squeezedAt(W, x, y, z) {
  const o = _out2; o.ground = o.ceil = false; o.gny = 0;
  for (let k = 0; k < 3; k++) { _c2[0] = x; _c2[1] = y + (k === 0 ? K.R : k === 1 ? K.H * 0.5 : K.H - K.R); _c2[2] = z; collideSphere(W, _c2, K.R, o); }
  return o.ground && o.ceil;
}
const _out = { ground: false, ceil: false, side: false, wall: false, gnx: 0, gny: 0, gnz: 0, snx: 0, snz: 0, wnx: 0, wnz: 0, dx: 0, dy: 0, dz: 0 };

function sub(S, mx, mz, jump, dash, h, W) {
  const p = S.p, v = S.v;
  const fx = Math.sin(S.yaw), fz = Math.cos(S.yaw), rx = fz, rz = -fx;
  let wx = fx * mz + rx * mx, wz = fz * mz + rz * mx;
  const wl = Math.hypot(wx, wz); if (wl > 1) { wx /= wl; wz /= wl; }
  S.dashCd -= h; S.event = '';
  if (dash && S.dashCd <= 0) {
    S.dashT = K.DASH_T; S.dashCd = K.DASH_CD; S.event = 'dash';
    if (wl > 0.1) { const l = Math.hypot(wx, wz); S.ddx = wx / l; S.ddz = wz / l; }
    else { S.ddx = fx; S.ddz = fz; }
  }
  if (S.dashT > 0) {
    v[0] = S.ddx * K.DASH_V; v[2] = S.ddz * K.DASH_V; v[1] = 0; S.dashT -= h;
    if (S.dashT <= 0) { v[0] = S.ddx * K.RUN * 1.25; v[2] = S.ddz * K.RUN * 1.25; }
  } else {
    // разгон по горизонтали
    const tx = wx * K.RUN, tz = wz * K.RUN;
    if (S.grounded) {
      const acc = (wl > 0.05 ? K.GACC : K.FRICTION) * h;
      const dx = tx - v[0], dz = tz - v[2], dl = Math.hypot(dx, dz);
      if (dl <= acc) { v[0] = tx; v[2] = tz; } else { v[0] += dx / dl * acc; v[2] += dz / dl * acc; }
    } else if (wl > 0.05) {
      const sp = Math.hypot(v[0], v[2]), along = sp > 0 ? (v[0] * wx + v[2] * wz) / Math.max(wl, 1e-6) : 0;
      if (along < K.RUN) {                     // в воздухе можно доворачивать, но не гасить набранную скорость
        const dx = tx - v[0], dz = tz - v[2], dl = Math.hypot(dx, dz), acc = K.AACC * h;
        if (dl <= acc) { v[0] = tx; v[2] = tz; } else { v[0] += dx / dl * acc; v[2] += dz / dl * acc; }
      }
    }
    // бег по стене
    let g = K.GRAV;
    const sph = Math.hypot(v[0], v[2]);
    const running = !S.grounded && S.onWall && S.wallT < K.WALLTIME && sph > 3 && mz > 0.1;
    if (running) {
      g *= K.WALLGRAV; S.wallT += h;
      if (v[1] < -2) v[1] = -2;
      const vn = v[0] * S.wnx + v[2] * S.wnz;
      let ax = v[0] - S.wnx * vn, az = v[2] - S.wnz * vn; const al = Math.hypot(ax, az);
      if (al > 0.5) { const sp = Math.max(al, K.WALLSPEED); ax = ax / al * sp; az = az / al * sp; v[0] = ax - S.wnx * 1.2; v[2] = az - S.wnz * 1.2; }
    }
    v[1] -= g * h;
    // грави-лифты
    S.inLift = false;
    for (let i = 0; i < W.lifts.length; i++) {
      const L = W.lifts[i];
      if (p[1] >= L[1] - 0.5 && p[1] < L[4] && Math.hypot(p[0] - L[0], p[2] - L[2]) < L[3]) {
        v[1] += (L[5] - v[1]) * Math.min(1, h * 9); S.airJumps = K.AIRJUMPS; S.inLift = true;
      }
    }
    // грави-трамплины: бросают по дуге (скорость задана в данных карты)
    if (S.padT > 0) S.padT -= h;
    else for (let i = 0; i < W.pads.length; i++) {
      const P = W.pads[i];
      if (Math.abs(p[1] - P[1]) < 0.7 && Math.hypot(p[0] - P[0], p[2] - P[2]) < P[3]) {
        v[0] = P[4]; v[1] = P[5]; v[2] = P[6]; S.grounded = false; S.coyote = 0; S.airJumps = K.AIRJUMPS; S.wallJumps = 0; S.padT = 0.5; S.event = 'pad';
      }
    }
    // прыжки
    if (jump) {
      if (S.grounded || S.coyote > 0) { v[1] = K.JUMP; S.grounded = false; S.coyote = 0; S.event = 'jump'; }
      else if (S.onWall && S.wallJumps < K.WALLJUMPS) { v[1] = K.JUMP; v[0] += S.wnx * K.WALLKICK; v[2] += S.wnz * K.WALLKICK; S.wallJumps++; S.wallT = 0; S.onWall = false; S.event = 'walljump'; }
      else if (S.airJumps > 0) { v[1] = K.JUMP; S.airJumps--; S.event = 'airjump'; }
    }
    if (S.mantleT > 0) { S.mantleT -= h; const sp = Math.hypot(v[0], v[2]); if (sp < 4) { v[0] = fx * 4; v[2] = fz * 4; } }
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
  if (o.ground && o.ceil && !squeezedAt(W, ox, oy, oz)) { p[0] = ox; p[1] = oy; p[2] = oz; v[0] = 0; v[2] = 0; if (v[1] > 0) v[1] = 0; return; }
  const was = S.grounded;
  if (o.ground && v[1] <= 0.01) {
    v[1] = 0; S.grounded = true; S.airJumps = K.AIRJUMPS; S.wallJumps = 0; S.wallT = 0; S.coyote = 0.1;
  } else {
    S.grounded = false;
    if (was && v[1] <= 0.01 && S.dashT <= 0) {            // прилипание к земле на спусках
      const gy = rayDown(W, p[0], p[1] + 0.4, p[2], 0.95, _hit);
      if (gy > -1e8 && _hit.ny > 0.7) { p[1] = gy; v[1] = 0; S.grounded = true; S.coyote = 0.1; }
    }
    if (!S.grounded) S.coyote -= h;
  }
  if (o.ceil && v[1] > 0) v[1] = 0;
  if (o.side) { const vn = v[0] * o.snx + v[2] * o.snz; if (vn < 0) { v[0] -= o.snx * vn; v[2] -= o.snz * vn; } }
  S.onWall = o.wall && !S.grounded; if (o.wall) { S.wnx = o.wnx; S.wnz = o.wnz; }
  // шаг на бордюр/ступеньку до 0.55 м: упёрлись в стенку, а впереди по ходу есть низкая опора
  const ux = wl > 1e-6 ? wx / Math.hypot(wx, wz) : 0, uz = wl > 1e-6 ? wz / Math.hypot(wx, wz) : 0;
  if (S.grounded && o.side && wl > 0.1) {
    const ax = p[0] + ux * (K.R + 0.18), az = p[2] + uz * (K.R + 0.18);
    const gy = rayDown(W, ax, p[1] + 0.62, az, 0.6, _hit);
    if (gy > p[1] + 0.04 && _hit.ny > 0.7 && !overlaps(W, ax, gy + K.R + 0.06, az, K.R - 0.05) && !overlaps(W, ax, gy + K.H - K.R, az, K.R - 0.05)) {
      p[1] = gy + 0.02; p[0] += ux * (K.R + 0.06); p[2] += uz * (K.R + 0.06); S.event = 'step';
    }
  }
  // подтягивание на уступ: в воздухе у стены, а впереди по ходу край не выше 1.5 м над ногами
  if (!S.grounded && o.side && mz > 0.1 && wl > 0.1 && v[1] < 7 && S.mantleT <= 0 && S.dashT <= 0) {
    const ax = p[0] + ux * (K.R + 0.4), az = p[2] + uz * (K.R + 0.4);
    const top = p[1] + K.MANTLE + 0.25;
    const gy = rayDown(W, ax, top, az, K.MANTLE - 0.1, _hit);
    if (gy > p[1] + 0.3 && _hit.ny > 0.7 && !overlaps(W, ax, gy + K.R + 0.08, az, K.R - 0.05) && !overlaps(W, ax, gy + K.H - K.R, az, K.R - 0.05)
        && !overlaps(W, p[0], gy + K.H - K.R + 0.1, p[2], K.R - 0.1)) {
      const need = Math.sqrt(2 * K.GRAV * (gy - p[1] + 0.3));
      if (v[1] < need) v[1] = need;
      S.mantleT = 0.3; S.event = 'mantle';
    }
  }
  if (p[1] < K.KILLY) S.dead = true;
}

// inp: {mx, mz, yaw, jump, dash} — jump и dash это нажатия (срабатывают один раз).
export function step(S, inp, dt, W) {
  S.yaw = inp.yaw;
  // шагов тем больше, чем выше скорость; рывок учитываем заранее, чтобы за один шаг не влететь внутрь тонкой плиты
  const sp = Math.max(Math.hypot(S.v[0], S.v[1], S.v[2]), (inp.dash || S.dashT > 0) ? K.DASH_V : 0);
  const n = Math.max(1, Math.min(12, Math.ceil(Math.max(dt / 0.0167, (sp + 8) * dt / 0.2))));
  let ev = '';
  for (let i = 0; i < n; i++) { sub(S, inp.mx, inp.mz, i === 0 && inp.jump, i === 0 && inp.dash, dt / n, W); if (S.event) ev = S.event; }
  S.event = ev;
}
