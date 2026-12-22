// Очередь светящихся эффектов боя (сами эффекты — js/fx/energy.js). Координаты игровые; z переворачивает шейдер слоя.
import * as E from '../fx/energy.js';
export {E};
export const PAL = E.PAL;
// пара «горячая середина / край» из одного цвета
export const palOf = (r, g, b) => [[0.35 + r * 0.65, 0.35 + g * 0.65, 0.35 + b * 0.65], [r, g, b]];

export function makeFx(){
  const plays = [], ties = [];
  return {
    plays, ties,
    /** fn(b, t) рисует эффект dur секунд. */
    play(dur, fn, delay = 0){ if (plays.length > 260) plays.splice(0, 40); plays.push({t: -delay, dur, fn}); },
    /** Эффект, который живёт, пока жив хозяин: alive() → bool. */
    tie(alive, fn){ ties.push({t: 0, alive, fn}); },
    tick(dt){
      for (let i = plays.length - 1; i >= 0; i--){ const p = plays[i]; p.t += dt; if (p.t > p.dur) plays.splice(i, 1); }
      for (let i = ties.length - 1; i >= 0; i--){ const p = ties[i]; p.t += dt; if (!p.alive()) ties.splice(i, 1); }
    },
    draw(b){ for (const p of plays) if (p.t >= 0) p.fn(b, p.t); for (const p of ties) p.fn(b, p.t); },
    clear(){ plays.length = ties.length = 0; },
    sparks(p, n, col, cnt, speed, dur = 0.45){ const s = Math.random() * 90, q = p.slice(), m = n.slice(), C = Array.isArray(col[0]) ? col : palOf(...col); this.play(dur, (b, t) => E.sparks(b, q, m, t, dur, s, Math.ceil(cnt * 1.5), speed * 1.3, C, 0.9, 14, 0.011)); },
    burst(p, d, r, C){ const s = Math.random() * 90, q = p.slice(), m = d.slice(); this.play(0.55, (b, t) => E.burst(b, q, m, t, r, C, s)); },
  };
}
