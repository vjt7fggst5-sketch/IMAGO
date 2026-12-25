// Что из города откуда видно. Для каждой клетки воздуха (8 × 8 м, 13 слоёв по высоте) заранее посчитано лучами, какие участки карты из неё видны хоть краем
// (arena/seen.bin, делает /home/claude/pvs). То, что целиком закрыто домами, не рисуем: картинка та же, работы вдвое меньше. То же — World/ArenaLod.cs в Unity.
// Участок: колонна 24 м (то, что видно всегда) или 16 м (мелочь вблизи и её дальняя замена). Координаты игровые (z на север).
export function parseSeen(buf){
  const v = new DataView(buf), b = new Uint8Array(buf); if (String.fromCharCode(...b.subarray(0, 4)) !== 'ISE1') throw new Error('seen.bin не того вида');
  const [ni, nx, nz, nl, ns] = [4, 8, 12, 16, 20].map(o => v.getInt32(o, true)), [x0, z0, size, col] = [24, 28, 32, 36].map(o => v.getFloat32(o, true)), step = (ni + 7) >> 3, lay = [], items = new Map(); let o = 40;
  for (let i = 0; i <= nl; i++, o += 4) lay.push(v.getFloat32(o, true)); for (let i = 0; i < ni; i++, o += 4) items.set(v.getInt32(o, true), i);
  const map = new Int32Array(nx * nz * nl); for (let i = 0; i < map.length; i++, o += 2){ const k = v.getUint16(o, true); map[i] = k === 65535 ? -1 : k * step; } if (o + ns * step !== b.length) throw new Error('seen.bin повреждён'); const sets = b.slice(o);
  const item = (key, lod) => { const i = items.get(lod ? key : key | 1 << 28); return i === undefined ? -1 : i; };
  return {item,
    /** Участок-колонна, где стоит точка. */
    at: (x, z) => item(Math.floor((x + 288) / col) * 4096 + Math.floor((z + 288) / col), false),
    /** Набор для места глаза; −1 — показывать всё. */
    from(x, y, z){ const i = Math.floor((x - x0) / size), j = Math.floor((z - z0) / size); if (i < 0 || j < 0 || i >= nx || j >= nz || !(y >= lay[0] && y < lay[nl])) return -1; let k = 0; while (y >= lay[k + 1]) k++; return map[(k * nz + j) * nx + i]; },
    sees: (from, i) => from < 0 || i < 0 || (sets[from + (i >> 3)] & 1 << (i & 7)) !== 0,
  };
}
