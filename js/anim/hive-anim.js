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
