// Где у моделей руки, ноги, крылья и хребет (models/limbs.bin, собирает /home/claude/limbs): место вдоль части, сечения, твёрдые куски для падения, формы мяса на сколах. Без three.js.
// Номера частей: 0 левая рука, 1 правая, 2 левая нога, 3 правая, 4 левое крыло, 5 правое, 6 хребет с головой. s — метры вдоль части от плеча, бедра или таза.
export const FAR = 7.5, NONE = 9;                                // FAR — всё, что целиком на дальнем конце (голова); NONE — «среза нет»
export function parseLimbs(buf){
  const d = new DataView(buf), n = d.getUint32(4, true), H = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 8, n))), b0 = 8 + n, cut = (C, o, k) => new C(buf.slice(b0 + o, b0 + o + k * C.BYTES_PER_ELEMENT)), out = {kinds: {}, stumps: {}};
  for (const k in H.kinds) out.kinds[k] = {meshes: H.kinds[k].meshes.map(m => ({nv: m.nv, cut: cut(Int16Array, m.at, m.nv * 4)})), groups: H.kinds[k].groups, limbs: H.kinds[k].limbs.map(l => ({...l, T: cut(Float32Array, l.at, 32 * 48)}))};
  for (const s of H.stumps){ let o = s.at; const take = (C, k) => { const a = cut(C, o, k); o += k * C.BYTES_PER_ELEMENT; return a; }; out.stumps[s.n] = {...s, pos: take(Int16Array, s.nv * 4), nrm: take(Int8Array, s.nv * 4), col: take(Uint8Array, s.nv * 4), uv: take(Int16Array, s.nv * 2), idx: take(Uint16Array, s.nf * 3)}; }
  return out;
}
/** Данные среза для вершин модели — вместе с остальными, до склейки (enemy-view.js). */
export function cutAttr(L, kind, i, nv){ const m = L.kinds[kind] && L.kinds[kind].meshes[i], a = new Float32Array(nv * 4); if (!m || m.nv !== nv){ for (let j = 0; j < nv; j++){ a[j * 4] = FAR; a[j * 4 + 3] = 6; } return a; } for (let j = 0; j < nv; j++){ a[j * 4] = m.cut[j * 4] / 32767 * 8; a[j * 4 + 1] = m.cut[j * 4 + 1] / 32767; a[j * 4 + 2] = m.cut[j * 4 + 2] / 32767; a[j * 4 + 3] = m.cut[j * 4 + 3]; } return a; }
/** Какая форма мяса встаёт на срез. side: 1 — культя на теле, −1 — конец отлетевшего куска. */
export function shape(kind, l, s, side){ const e = side > 0 ? '' : '2'; if (l.id < 2) return (s < l.seg[0] ? 'arm' : 'fore') + e; if (l.id < 4) return (s < l.seg[0] ? 'thigh' : 'shin') + e; if (l.id < 6) return 'wing' + e; return (s < l.seg[1] ? 'waist' : 'neck') + e; }
/** На чём сейчас стоит или лежит тело: самая низкая точка из уцелевших (ступни, колени, локти, живот, культи). M — кости (3×4), y в осях модели. legs — руки не в счёт. */
export function lowest(K, lim, M, legs = false){
  let m = 1e9; const at = (b, x, y, z) => { const o = b * 12; return M[o + 4] * x + M[o + 5] * y + M[o + 6] * z + M[o + 7]; };
  for (const g of K.groups){ if (legs && g.l < 2) continue; const q = lim ? lim[g.l] : null; for (const [x, y, z, r, s] of g.pts) if (!q || s >= q.lo && s <= q.hi) m = Math.min(m, at(g.r, x, y, z) - r); }
  if (lim) for (const l of K.limbs){ const q = lim[l.id]; if (legs && l.id < 2) continue; if (q.hi >= FAR || q.lo >= q.hi) continue; const i = Math.max(0, Math.min(31, Math.round((q.hi - l.s0) / (l.s1 - l.s0) * 31))), o = i * 48, T = l.T; m = Math.min(m, at(T[o + 7], T[o], T[o + 1], T[o + 2]) - T[o + 3] * 0.8); }
  return m;
}
