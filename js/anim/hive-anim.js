// Hive Mind (Пастырь): анимации — те же формулы, что hive_anim.py (Python → JS → C#).
// Градусы (pitch, yaw, roll), порядок XYZ; модель смотрит на +Z, L = +X; наклон вперёд — +pitch корпуса;
// плечо/бедро вперёд — −pitch; колено +, локоть −; пальцы к ладони — roll = −sg·угол (sg = +1 левая, −1 правая).
export const A = {"REST":{"UpperArm_R":[-0.30809,-0.89437,-0.32431],"UpperArm_L":[0.3146,-0.91328,-0.25872],"Thigh_R":[-0.10016,-0.99361,-0.05208],"Thigh_L":[0.10016,-0.99361,-0.05208]},"TIPS":{"Index_L":[-0.0017,-0.1399,0.0383],"Index_R":[0.0014,-0.1365,0.049]},"BALL_C":[0.0,0.21,0.04],"CHUNK_DIRS":[[0.4511,0.5514,0.7018],[-0.8664,0.3791,0.3249],[0.0995,0.796,-0.597]],"SHELL":0.055,"FLESH_IN":0.83,"HOVER1":1.05,"HOVER2":1.3,"TRANS_T":2.6,"TEMPLE1":{"Clavicle":[0.0,-23.9,-12.9],"UpperArm":[-73.2,7.3,53.3],"ForeArm":[-84.4,-2.7,0.0],"Hand":[-52.4,0.0,-45.7]},"TEMPLE2":{"Clavicle":[0.0,-15.9,-11.1],"UpperArm":[-75.7,0.8,45.0],"ForeArm":[-82.4,-0.1,0.0],"Hand":[-47.2,0.0,-47.9]}};
export const BONES = ['Hips','Spine','Chest','Neck','Head','Clavicle_R','UpperArm_R','ForeArm_R','Hand_R','Clavicle_L','UpperArm_L','ForeArm_L','Hand_L',
  'Thigh_R','Shin_R','Foot_R','Toe_R','Thigh_L','Shin_L','Foot_L','Toe_L','Index_R','Fingers_R','Thumb_R','Index_L','Fingers_L','Thumb_L','Fingers2_R','Fingers2_L'];
const TAU = Math.PI * 2;
const SIDES = [['L', 1], ['R', -1]];
export const smooth = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
const lerp3 = (a, b, w) => [a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w];

function fingers(P, side, sg, curl, index, thumb){
  P['Fingers_' + side] = [0, 0, -sg * curl * 0.8];
  P['Fingers2_' + side] = [0, 0, -sg * curl * 1.1];
  P['Index_' + side] = [0, 0, -sg * index];
  P['Thumb_' + side] = [0, -sg * 0.3 * thumb, -sg * thumb];
}

// фаза 1: висит, будто подняли за шкирку; руки, ноги и голова отстают от тела, голова — тяжелее всех
export function hover1(t){
  const b = Math.sin(TAU * t / 3.4), bl = Math.sin(TAU * t / 3.4 - 0.9), hl = Math.sin(TAU * t / 3.4 - 1.5);
  const s = Math.sin(TAU * t / 5.3), br = Math.sin(TAU * t / 2.9);
  const hp = 26 + 2.5 * b;
  const P = {Hips: [hp, 2 * s, 1.5 * s], Spine: [10, 0, -0.5 * s], Chest: [8 + 1.2 * br, 0, 0],
             Neck: [22 + 3 * hl, 0, 0], Head: [18 + 3 * hl, 1.5 * s, 0]};
  const lean = hp + 10 + 8;
  for (const [side, sg] of SIDES){
    P['Clavicle_' + side] = [0, -sg * 6, sg * 7];
    P['UpperArm_' + side] = [-lean + 6 + 3 * bl, sg * 2, sg * (5 + 1.5 * s * sg)];
    P['ForeArm_' + side] = [-12 - 3 * bl, 0, 0];
    P['Hand_' + side] = [10 + 2 * bl, 0, sg * 3];
    fingers(P, side, sg, 22, 14, 8);
    P['Thigh_' + side] = [-hp - 2 + 2 * bl, 0, sg * 3];
    P['Shin_' + side] = [28 + 3 * bl, 0, 0];
    P['Foot_' + side] = [38, 0, 0];
    P['Toe_' + side] = [10, 0, 0];
  }
  return [P, [0, A.HOVER1 + 0.06 * b, 0]];
}

// фаза 2: парит почти прямо, чуть сутулится, голова немного опущена; дышит чаще
export function hover2(t){
  const b = Math.sin(TAU * t / 2.2), bl = Math.sin(TAU * t / 2.2 - 0.8), hl = Math.sin(TAU * t / 2.2 - 1.3);
  const br = Math.sin(TAU * t / 1.7);
  const P = {Hips: [5 + 1.5 * b, 0, 0], Spine: [7, 0, 0], Chest: [6 + 1.5 * br, 0, 0],
             Neck: [6 + 2 * hl, 0, 0], Head: [8 + 2 * hl, 0, 0]};
  for (const [side, sg] of SIDES){
    P['Clavicle_' + side] = [0, -sg * 3, sg * 2];
    P['UpperArm_' + side] = [-14 + 3 * bl, sg * 4, sg * 16];
    P['ForeArm_' + side] = [-28 - 4 * bl, 0, 0];
    P['Hand_' + side] = [8, 0, sg * 4];
    fingers(P, side, sg, 30, 18, 10);
    P['Thigh_' + side] = [-10 + 2 * bl, 0, sg * 4];
    P['Shin_' + side] = [22 + 3 * bl, 0, 0];
    P['Foot_' + side] = [40, 0, 0];
    P['Toe_' + side] = [8, 0, 0];
  }
  return [P, [0, A.HOVER2 + 0.07 * b, 0]];
}

const mirror = a => [a[0], -a[1], -a[2]];

// атака «пальцы к вискам»: руки поддерживают тяжёлую голову — она приподнимается; w2 — вес второй фазы
export function temples(w2){
  const P = {Hips: lerp3([16, 0, 0], [3, 0, 0], w2), Spine: lerp3([8, 0, 0], [4, 0, 0], w2), Chest: lerp3([5, 0, 0], [2, 0, 0], w2),
             Neck: lerp3([8, 0, 0], [0, 0, 0], w2), Head: lerp3([6, 0, 0], [2, 0, 0], w2)};
  for (const [side, sg] of SIDES){
    for (const bone of ['Clavicle', 'UpperArm', 'ForeArm', 'Hand']){
      const a = lerp3(A.TEMPLE1[bone], A.TEMPLE2[bone], w2);
      P[bone + '_' + side] = sg > 0 ? a : mirror(a);
    }
    fingers(P, side, sg, 88, 0, 15);
  }
  return P;
}

// атака «рука вверх»: одна рука резко вверх, указательный в небо, корпус выпрямляется от усилия
export function armUp(w2, sideUp){
  const P = {Hips: lerp3([14, 0, 0], [2, 0, 0], w2), Spine: lerp3([4, 0, 0], [0, 0, 0], w2), Chest: lerp3([2, 0, 0], [-2, 0, 0], w2),
             Neck: lerp3([10, 0, 0], [2, 0, 0], w2), Head: lerp3([8, 0, 0], [0, 0, 0], w2)};
  for (const [side, sg] of SIDES){
    if (side !== sideUp) continue;
    P['Clavicle_' + side] = [0, -sg * 4, sg * 18];
    P['UpperArm_' + side] = [-158, sg * 6, sg * 14];
    P['ForeArm_' + side] = [-10, 0, 0];
    P['Hand_' + side] = [-14, 0, 0];
    fingers(P, side, sg, 88, 0, 15);
  }
  return P;
}

// кусок откололся: голову дёргает вверх-назад, потом она тяжело падает с перехлёстом (добавка к позе)
export function hit(te){
  if (te < 0 || te > 1.6) return {};
  const e = Math.exp(-te * 4), h = -24 * e * Math.cos(te * 9), k = -7 * e * Math.cos(te * 7);
  return {Neck: [0.55 * h, 0, 0], Head: [0.45 * h, 0, 0], Hips: [k, 0, 0], Chest: [0.5 * k, 0, 0],
          UpperArm_L: [-10 * e, 0, 6 * e], UpperArm_R: [-10 * e, 0, -6 * e]};
}

// третий кусок: резко швыряет назад, будто подхватили под солнечное сплетение
export function thrown(){
  const P = {Hips: [-28, 0, 0], Spine: [-12, 0, 0], Chest: [-10, 0, 0], Neck: [-24, 0, 0], Head: [-20, 0, 0]};
  for (const [side, sg] of SIDES){
    P['Clavicle_' + side] = [0, sg * 12, sg * 6];
    P['UpperArm_' + side] = [72, 0, sg * 32];
    P['ForeArm_' + side] = [-10, 0, 0];
    P['Hand_' + side] = [-28, 0, 0];
    fingers(P, side, sg, -12, -10, -14);
    P['Thigh_' + side] = [24, 0, sg * 6];
    P['Shin_' + side] = [26, 0, 0];
    P['Foot_' + side] = [34, 0, 0];
    P['Toe_' + side] = [6, 0, 0];
  }
  return P;
}

// переход во вторую фазу: висит → рывок назад (0.28 с) → болтается → выпрямляется
export function transition(tt, t){
  const [P0, o0] = hover1(t), [P2, o2] = hover2(t), P1 = thrown(), o1 = [0, A.HOVER1 + 0.18, -0.30];
  let a, b, oa, ob, k;
  if (tt < 0.28){ k = 1 - Math.pow(1 - tt / 0.28, 3); a = P0; b = P1; oa = o0; ob = o1; }
  else if (tt < 0.9){
    const wob = Math.exp(-(tt - 0.28) * 5) * Math.sin((tt - 0.28) * 14);
    const P = Object.assign({}, P1);
    P.Neck = [P1.Neck[0] + 4 * wob, 0, 0]; P.Head = [P1.Head[0] + 4 * wob, 0, 0];
    return [P, o1];
  } else { k = smooth((tt - 0.9) / 1.3); a = P1; b = P2; oa = o1; ob = o2; }
  const P = {};
  for (const n of new Set([...Object.keys(a), ...Object.keys(b)])) P[n] = lerp3(a[n] || [0, 0, 0], b[n] || [0, 0, 0], k);
  return [P, lerp3(oa, ob, k)];
}

// полёт во второй фазе (скорости в осях Пастыря, м/с): наклон в сторону полёта, руки и ноги — в обратную
export function lean(vx, vy, vz){
  const fa = -3 * Math.abs(vx) - 3 * Math.abs(vz);
  return {Hips: [5 * vz - 7 * vy, 0, -6 * vx], Spine: [2 * vz, 0, -2 * vx],
          UpperArm_L: [9 * vz + 4 * vy, 0, -9 * vx], UpperArm_R: [9 * vz + 4 * vy, 0, -9 * vx],
          ForeArm_L: [fa, 0, 0], ForeArm_R: [fa, 0, 0],
          Thigh_L: [6 * vz + 3 * vy, 0, -4 * vx], Thigh_R: [6 * vz + 3 * vy, 0, -4 * vx]};
}

// ================================================================ новые атаки: поза складывается из опорных кадров, каждая кость приходит чуть позже своей хозяйки — рука тянется за плечом, кисть за рукой
const LAG = {Hips: 0, Spine: 0.006, Chest: 0.012, Neck: 0.016, Head: 0.024, Clavicle: 0.008, UpperArm: 0.012, ForeArm: 0.028, Hand: 0.044, Fingers: 0.056, Fingers2: 0.066, Index: 0.05, Thumb: 0.05, Thigh: 0.012, Shin: 0.028, Foot: 0.044, Toe: 0.054};
const EASE = {s: smooth, i: x => x * x * x, o: x => 1 - Math.pow(1 - x, 3), b: x => { const c = 1.9, y = x - 1; return 1 + (c + 1) * y * y * y + c * y * y; }, l: x => x};      // плавно, разгон, торможение, с перехлёстом, ровно
// тело: [таз, поясница, грудь, шея, голова] — каждое [наклон, поворот, крен]; рука: [ключица, плечо, предплечье, кисть, [кулак, указательный, большой]]; знаки — для левой, правая зеркалится
const body = (h, s, c, n, hd) => ({Hips: h, Spine: s, Chest: c, Neck: n, Head: hd});
const arm = (P, side, cl, ua, fa, ha, f) => { const sg = side === 'L' ? 1 : -1, m = a => [a[0], a[1] * sg, a[2] * sg]; P['Clavicle_' + side] = m(cl); P['UpperArm_' + side] = m(ua); P['ForeArm_' + side] = m(fa); P['Hand_' + side] = m(ha); fingers(P, side, sg, f[0], f[1], f[2]); return P; };
const leg = (P, side, th, sh, ft) => { const sg = side === 'L' ? 1 : -1; P['Thigh_' + side] = [th[0], th[1] * sg, th[2] * sg]; P['Shin_' + side] = [sh, 0, 0]; P['Foot_' + side] = [ft, 0, 0]; P['Toe_' + side] = [8, 0, 0]; return P; };
const both = (P, ...a) => arm(arm(P, 'L', ...a), 'R', ...a), legs = (P, ...a) => leg(leg(P, 'L', ...a), 'R', ...a);
const OPEN = [-14, -10, -16], CLAW = [38, 24, 16], POINT = [96, 0, 20], LOOSE = [28, 18, 10];
/** Кадры атак. S — рука, которой бьёт (луч), w2 — вес второй фазы: в первой она висит, поэтому корпус тяжелее и ниже. */
const ACTS = {
  // «Перст»: рука уходит назад за плечо, выстреливает вперёд и ведёт лучом поперёк, корпус докручивается следом
  beam: (S, w2) => { const g = S === 'L' ? 1 : -1, O = S === 'L' ? 'R' : 'L', q = 12 * (1 - w2), P0 = body([10 + q, 16 * g, 0], [6, 10 * g, 0], [2, 14 * g, 4 * g], [8, -14 * g, 0], [10, -18 * g, 0]), P1 = body([8 + q, 14 * g, 0], [4, 8 * g, 0], [4, 12 * g, 0], [2, -8 * g, 0], [2, -10 * g, 0]), P2 = body([8 + q, -14 * g, 0], [6, -10 * g, 0], [6, -16 * g, 0], [2, 8 * g, 0], [2, 8 * g, 4 * g]), P3 = body([16 + q, -10 * g, 0], [10, -8 * g, 0], [12, -8 * g, 0], [10, 4 * g, 0], [14, 0, 0]);
    arm(P0, S, [0, 14, 10], [36, 0, 58], [-104, 0, 0], [-26, 0, 0], POINT); arm(P0, O, [0, -8, 4], [-46, 0, 16], [-70, 0, 0], [-10, 0, 0], CLAW); legs(P0, [-26, 0, 6], 46, 36);
    arm(P1, S, [0, -10, 8], [-92, 0, 30], [-3, 0, 0], [2, 0, 0], POINT); arm(P1, O, [0, 8, 6], [30, 0, 46], [-40, 0, 0], [-16, 0, 0], CLAW); legs(P1, [-6, 0, 8], 26, 44);
    arm(P2, S, [0, -18, 6], [-90, 0, -24], [-6, 0, 0], [4, 0, 0], POINT); arm(P2, O, [0, 12, 8], [44, 0, 62], [-28, 0, 0], [-20, 0, 0], OPEN); legs(P2, [2, 0, 10], 20, 46);
    arm(P3, S, [0, -8, 0], [-34, 0, -8], [-34, 0, 0], [22, 0, 0], LOOSE); arm(P3, O, [0, 0, 2], [2, 0, 20], [-34, 0, 0], [10, 0, 0], LOOSE); legs(P3, [-14, 0, 4], 34, 40);
    return w2 > 0.5 ? [[0.17, P0, 's'], [0.27, P0, 'l'], [0.36, P1, 'b'], [0.41, P1, 'l'], [0.60, P2, 's'], [0.80, P1, 's'], [0.91, P3, 's']] : [[0.17, P0, 's'], [0.27, P0, 'l'], [0.36, P1, 'b'], [0.42, P1, 'l'], [0.80, P2, 's'], [0.90, P3, 's']]; },
  // «Хлопок»: распахивается, замирает на вдохе, сводит ладони — отдача отбрасывает руки
  clap: (S, w2) => { const q = 10 * (1 - w2), P0 = body([-6 + q, 0, 0], [-8, 0, 0], [-16, 0, 0], [-4, 0, 0], [-12, 0, 0]), P1 = body([20 + q, 0, 0], [14, 0, 0], [20, 0, 0], [6, 0, 0], [12, 0, 0]), P2 = body([12 + q, 0, 0], [8, 0, 0], [8, 0, 0], [10, 0, 0], [14, 0, 0]);
    both(P0, [0, 20, 14], [16, 0, 98], [-22, 0, 0], [-24, 0, 0], OPEN); legs(P0, [14, 0, 18], 34, 50); both(P1, [0, -26, 4], [-84, 0, -9], [-10, 0, 0], [-6, 0, 0], [2, 0, 4]); legs(P1, [-34, 0, 6], 30, 30); both(P2, [0, -6, 6], [-62, 0, 34], [-24, 0, 0], [-30, 0, 0], OPEN); legs(P2, [-10, 0, 8], 26, 42);
    return [[0.30, P0, 's'], [0.40, P0, 'l'], [0.455, P1, 'i'], [0.53, P1, 'l'], [0.64, P2, 'o'], [0.78, P2, 's']]; },
  // «Камни»: ладони вверх, тянет снизу тяжесть, держит — и швыряет по одному то левой, то правой (махи — в act ниже)
  rocks: (S, w2) => { const q = 12 * (1 - w2), P0 = body([18 + q, 0, 0], [12, 0, 0], [14, 0, 0], [6, 0, 0], [10, 0, 0]), P1 = body([-2 + q, 0, 0], [-6, 0, 0], [-10, 0, 0], [0, 0, 0], [-6, 0, 0]);
    both(P0, [0, -8, -6], [-20, 0, 18], [-22, 0, 0], [-34, 0, 0], OPEN); legs(P0, [-30, 0, 4], 40, 32); both(P1, [0, 6, 16], [-46, 0, 52], [-72, 0, 0], [-46, 0, 0], CLAW); legs(P1, [4, 0, 10], 24, 48);
    return [[0.09, P0, 's'], [0.34, P1, 's'], [0.93, P1, 'l']]; },
  // «Копья»: руки в небо, спина прогнута, и всем телом вниз
  rain: (S, w2) => { const P0 = body([-10, 0, 0], [-12, 0, 0], [-18, 0, 0], [-16, 0, 0], [-24, 0, 0]), P1 = body([26, 0, 0], [16, 0, 0], [22, 0, 0], [6, 0, 0], [10, 0, 0]), P2 = body([14, 0, 0], [10, 0, 0], [10, 0, 0], [12, 0, 0], [16, 0, 0]);
    both(P0, [0, 4, 22], [-122, 0, 40], [-12, 0, 0], [-26, 0, 0], OPEN); legs(P0, [22, 0, 8], 40, 54); both(P1, [0, -10, -4], [-22, 0, 26], [-6, 0, 0], [16, 0, 0], [80, 60, 20]); legs(P1, [-46, 0, 8], 50, 26); both(P2, [0, -2, 0], [-10, 0, 20], [-26, 0, 0], [12, 0, 0], LOOSE); legs(P2, [-14, 0, 4], 30, 40);
    return [[0.20, P0, 'o'], [0.42, P0, 'l'], [0.50, P1, 'i'], [0.58, P1, 'l'], [0.74, P2, 's'], [0.80, P2, 'l']]; },
  // «Падение»: сжимается в комок, выстреливает стрелой головой вперёд, у земли распахивается и висит, тяжело дыша
  dive: (S, w2) => { const P0 = body([34, 0, 0], [22, 0, 0], [20, 0, 0], [14, 0, 0], [16, 0, 0]), P1 = body([70, 0, 0], [4, 0, 0], [-4, 0, 0], [-24, 0, 0], [-28, 0, 0]), P2 = body([-14, 0, 0], [-6, 0, 0], [-8, 0, 0], [10, 0, 0], [12, 0, 0]), P3 = body([30, 0, 0], [18, 0, 0], [16, 0, 0], [16, 0, 0], [20, 0, 0]);
    both(P0, [0, -22, 2], [-58, 0, -14], [-118, 0, 0], [20, 0, 0], [84, 70, 24]); legs(P0, [-92, 0, 8], 118, 30); both(P1, [0, -6, 16], [-158, 0, 12], [-6, 0, 0], [-22, 0, 0], CLAW); legs(P1, [6, 0, 4], 6, 58); both(P2, [0, 10, 10], [-26, 0, 76], [-26, 0, 0], [-34, 0, 0], OPEN); legs(P2, [-50, 0, 14], 34, 24); both(P3, [0, -8, -6], [-34, 0, 10], [-18, 0, 0], [18, 0, 0], LOOSE); legs(P3, [-28, 0, 6], 40, 36);
    return [[0.20, P0, 'b'], [0.27, P0, 'l'], [0.34, P1, 'o'], [0.52, P1, 'l'], [0.58, P2, 'o'], [0.68, P3, 's'], [0.86, P3, 'l']]; },
};
const KEYS = {};
const keysOf = (n, S, w) => { const w2 = w > 0.5 ? 1 : 0, id = n + S + w2; return KEYS[id] || (KEYS[id] = ACTS[n](S, w2)); };
/** Поза атаки name: u — 0…1 по времени, t — секунды для дрожи, base — поза парения (из неё выходим и в неё возвращаемся). */
export function act(name, u, w2, side, t, base){
  const K = keysOf(name, side, w2), P = {}, names = new Set([...Object.keys(base), ...Object.keys(K[0][1])]);
  for (const n of names){
    const x = Math.min(Math.max(u - (LAG[n.split('_')[0]] || 0), 0), 1), b = base[n] || [0, 0, 0]; let a = b, t0 = 0, out = null;
    for (const [e, Q, ease] of K){ const q = Q[n] || b; if (x < e){ out = lerp3(a, q, EASE[ease]((x - t0) / Math.max(e - t0, 1e-4))); break; } a = q; t0 = e; } P[n] = out || lerp3(a, b, smooth((x - t0) / Math.max(1 - t0, 1e-4)));
  }
  const add = (n, d) => { const a = P[n]; if (a) P[n] = [a[0] + d[0], a[1] + d[1], a[2] + d[2]]; }, win = (a, b, c, d) => smooth((u - a) / (b - a)) * (1 - smooth((u - c) / (d - c)));
  if (name === 'rocks'){                                    // усилие: дрожат руки и плечи; потом пять бросков
    const k = win(0.10, 0.22, 0.36, 0.42); for (const [s, g] of SIDES){ add('UpperArm_' + s, [2.4 * k * Math.sin(t * 41 + g), 0, 2 * k * Math.sin(t * 37)]); add('Hand_' + s, [5 * k * Math.sin(t * 47 + g), 0, 0]); } add('Chest', [1.6 * k * Math.sin(t * 33), 0, 0]);
    ROCK_AT.forEach((q, i) => { const s = i % 2 ? 'R' : 'L', g = i % 2 ? -1 : 1, v = (u - q) / 0.075; if (v < -0.7 || v > 2.2) return; const pull = v < 0 ? smooth((v + 0.7) / 0.7) : Math.max(0, 1 - v * 2.2), hit_ = v < 0 ? 0 : v < 0.5 ? smooth(v / 0.5) : 1 - smooth((v - 0.5) / 1.7); add('UpperArm_' + s, [-46 * pull - 34 * hit_, 0, g * (-14 * pull - 44 * hit_)]); add('ForeArm_' + s, [-26 * pull + 66 * hit_, 0, 0]); add('Hand_' + s, [-10 * pull + 40 * hit_, 0, 0]); add('Chest', [-4 * pull + 9 * hit_, g * (12 * pull - 18 * hit_), 0]); add('Hips', [3 * hit_, g * (6 * pull - 9 * hit_), 0]); add('Head', [4 * hit_, g * 4 * hit_, 0]); });
  }
  if (name === 'clap'){ const k = win(0.24, 0.32, 0.40, 0.45); for (const [s, g] of SIDES) add('UpperArm_' + s, [0, 0, g * 2.2 * k * Math.sin(t * 52 + g)]); add('Head', [1.5 * k * Math.sin(t * 44), 0, 0]); const j = u > 0.48 ? Math.exp(-(u - 0.48) * 26) * Math.sin((u - 0.48) * 150) : 0; add('Chest', [6 * j, 0, 0]); add('Neck', [7 * j, 0, 0]); add('Head', [8 * j, 0, 0]); }
  if (name === 'rain'){ const k = win(0.18, 0.26, 0.40, 0.45); for (const [s, g] of SIDES){ add('Hand_' + s, [0, 0, 7 * k * Math.sin(t * 40 + g)]); add('UpperArm_' + s, [1.6 * k * Math.sin(t * 46 + g * 2), 0, 0]); } const j = u > 0.5 ? Math.exp(-(u - 0.5) * 22) * Math.sin((u - 0.5) * 120) : 0; add('Neck', [8 * j, 0, 0]); add('Head', [9 * j, 0, 0]); }
  if (name === 'dive'){ const k = win(0.10, 0.18, 0.25, 0.29), h_ = win(0.60, 0.70, 0.84, 0.92), br = Math.sin(t * 9.5); add('Chest', [2.5 * k * Math.sin(t * 60) + 5 * h_ * br, 0, 0]); add('Neck', [4 * h_ * Math.sin(t * 9.5 - 0.7), 0, 0]); for (const [s, g] of SIDES){ add('Clavicle_' + s, [0, 0, g * 4 * h_ * br]); add('ForeArm_' + s, [2 * k * Math.sin(t * 55 + g), 0, 0]); } }
  if (name === 'beam'){ const k = win(0.36, 0.42, 0.80, 0.86); add('ForeArm_' + side, [1.4 * k * Math.sin(t * 63), 0, 0]); add('Hand_' + side, [2.2 * k * Math.sin(t * 71), 0, 0]); add('Chest', [1.1 * k * Math.sin(t * 49), 0, 0]); }
  return P;
}
export const ROCK_AT = [0.46, 0.555, 0.65, 0.745, 0.84];      // доли атаки, когда летит камень
