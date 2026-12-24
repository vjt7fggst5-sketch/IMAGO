// Звук боя: audio/sfx.bin (все эффекты, сжаты вчетверо) и пять треков. Дальние звуки тише и глуше, слева и справа — по камере; город добавляет эхо.
import {fetchBuffer} from '../shared.js';
import {K} from '../map/phys.js';
const ST = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767], IX = [-1, -1, -1, -1, 2, 4, 6, 8];
export function adpcm(src, n, out){ let p = 0, i = 0; for (let k = 0; k < n; k++){ const c = (src[k >> 1] >> ((k & 1) * 4)) & 15, st = ST[i]; let v = st >> 3; if (c & 4) v += st; if (c & 2) v += st >> 1; if (c & 1) v += st >> 2; p += c & 8 ? -v : v; p = p > 32767 ? 32767 : p < -32768 ? -32768 : p; out[k] = p / 32768; i += IX[c & 7]; i = i < 0 ? 0 : i > 88 ? 88 : i; } return out; }
// общая громкость отдельных звуков: что должно пробиваться, а что лежит фоном
const LOOPS = ['l_saw', 'l_spin', 'l_wind', 'l_amb', 'l_slide', 'l_grind'], FAR = {thunder: 2.2, blastbig: 2, portalbig: 1.6, agnecroar: 1.6, charge: 1.6, bossvoice: 3, psyscream: 2.5, bossscream: 4, beam: 2.2, beamup: 2, clap: 2.5, clapup: 1.8, rocklift: 1.8, divescream: 2.5, divego: 2, spearmark: 1.6, spear: 1.5, window: 1.6, groundslam: 1.7, shellcrack: 2, archercry: 1.8, stomp: 1.3};

export function makeAudio(SET){
  let ctx = null, sfx, mus, filt, verb, comp, head = null, raw = null, base = 0, G = null, want = null, cur = null, muted = false, paused = false, stopped = true, meta = null, stepD = 0, wasG = true, lowT = 0, rank = 0, failed = false; const bufs = new Map(), last = new Map(), songs = new Map(), loops = {}, live = [];
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  function start(){
    if (ctx || failed) return; const AC = window.AudioContext || window.webkitAudioContext; if (!AC){ failed = true; return; } try { ctx = new AC({latencyHint: 'interactive'}); } catch (_){ failed = true; return; }
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.16; const out = ctx.createGain(); out.gain.value = 0.9; comp.connect(out); out.connect(ctx.destination);
    sfx = ctx.createGain(); sfx.gain.value = SET.sfx; sfx.connect(comp); mus = ctx.createGain(); mus.gain.value = 0; filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.frequency.value = 19000; filt.Q.value = 0.5; filt.connect(mus); mus.connect(comp);
    const n = Math.floor(ctx.sampleRate * 1.3), ir = ctx.createBuffer(2, n, ctx.sampleRate); for (let c = 0; c < 2; c++){ const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++){ const t = i / ctx.sampleRate, a = t < 0.018 ? 0 : Math.exp(-t * 4.6); lp += ((Math.random() * 2 - 1) - lp) * (0.55 - 0.4 * Math.min(1, t)); d[i] = lp * a * 0.5; } for (const [t, g] of [[0.021, 0.5], [0.037, -0.4], [0.058, 0.33], [0.091, -0.25]]) d[Math.floor((t + c * 0.004) * ctx.sampleRate)] += g; }      // эхо от домов
    verb = ctx.createConvolver(); verb.buffer = ir; const vg = ctx.createGain(); vg.gain.value = 0.55; verb.connect(vg); vg.connect(sfx);
  }
  function buf(name, i){
    const h = head && head[name]; if (!h) return null; const L = h[1], k = i ?? Math.floor(Math.random() * L.length), id = name + k; let b = bufs.get(id); if (b) return b; const [o, n, r] = L[k]; b = ctx.createBuffer(1, n, r); adpcm(new Uint8Array(raw, base + o, (n + 1) >> 1), n, b.getChannelData(0)); bufs.set(id, b); return b;
  }
  function play(name, pos, vol = 1, pitch = 1, gap = 0.022){
    if (!ctx || !head || stopped || paused || SET.sfx <= 0) return; const t = ctx.currentTime, l = last.get(name) || -9; if (t - l < gap) return; let g = vol * (head[name] ? head[name][0] : 1), pan = 0, wet = 0.10, cut = 0;
    if (pos && G){ const e = G.hero.eye, dx = pos[0] - e[0], dy = pos[1] - e[1], dz = pos[2] - e[2], d = Math.hypot(dx, dy, dz) || 0.01, R = 7 * (FAR[name] || 1), k = d < R ? 1 : 1 / (1 + Math.pow((d - R) / (R * 1.6), 1.35)); g *= k; if (g < 0.012) return; const r = G.hero.right; pan = clamp((dx * r[0] + dy * r[1] + dz * r[2]) / Math.max(d, 2.5), -1, 1) * 0.85; wet = clamp(0.12 + d / 60, 0.12, 0.6); cut = d > R * 1.5 ? clamp(18000 / (1 + (d - R * 1.5) / 14), 1200, 18000) : 0; }
    while (live.length && live[0].end < t) live.shift(); if (live.length > 34){ if (g < 0.35) return; const v = live.reduce((a, b) => a.g < b.g ? a : b); try { v.s.stop(); } catch (_){} live.splice(live.indexOf(v), 1); } last.set(name, t);
    const b = buf(name); if (!b) return; const s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = pitch * (G ? 0.45 + 0.55 * Math.max(0.15, G.scale) : 1); const a = ctx.createGain(); a.gain.value = g; let n = a; s.connect(a); if (cut){ const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; n.connect(f); n = f; } if (pan && ctx.createStereoPanner){ const p = ctx.createStereoPanner(); p.pan.value = pan; n.connect(p); n = p; } n.connect(sfx); if (wet > 0.11){ const w = ctx.createGain(); w.gain.value = wet; n.connect(w); w.connect(verb); } s.start(); live.push({s, g, end: t + b.duration / s.playbackRate.value});
  }
  function ui(name){ if (!ctx || !head) return; const st = stopped, p = paused; stopped = paused = false; play(name, null, 1, 1, 0); stopped = st; paused = p; }
  // ---- петли: гул моторов, пилы, ветер, город
  function loop(name, g, rate = 1){ if (!ctx || !head) return; let l = loops[name]; if (!l){ if (g < 0.01) return; const b = buf(name, 0); if (!b) return; const s = ctx.createBufferSource(), a = ctx.createGain(); s.buffer = b; s.loop = true; a.gain.value = 0; s.connect(a); a.connect(sfx); s.start(0, Math.random() * b.duration); l = loops[name] = {s, a, g: -1, r: -1}; } g *= head[name][0]; if (Math.abs(g - l.g) > 0.008){ l.g = g; l.a.gain.setTargetAtTime(g, ctx.currentTime, 0.05); } if (Math.abs(rate - l.r) > 0.01){ l.r = rate; l.s.playbackRate.setTargetAtTime(rate, ctx.currentTime, 0.04); } }
  function hush(){ for (const n of LOOPS) if (loops[n]) loop(n, 0, 1); }
  // ---- музыка: один трек на повторе, смена с наплывом; начало трека ищем по метке — кодеки сдвигают звук по-разному
  async function song(id){
    if (songs.has(id)) return songs.get(id); const p = (async () => { if (!meta) meta = await fetch('audio/music.json').then(r => r.json()); const a = (await fetchBuffer('audio/' + id + '.mp3')).slice(0), b = await new Promise((ok, bad) => { const q = ctx.decodeAudioData(a, ok, bad); if (q && q.catch) q.catch(bad); }), d = b.getChannelData(0), k = b.sampleRate / 44100, [n, off] = meta[id]; let m = 0, at = 0; for (let i = 0; i < Math.min(d.length, 0.16 * b.sampleRate); i++){ const v = Math.abs(d[i]); if (v > m){ m = v; at = i; } } const s = (at + (off - 2) * k) / b.sampleRate; return {b, s, e: s + n / 44100}; })(); songs.set(id, p); p.catch(() => songs.delete(id)); if (songs.size > 3) for (const q of songs.keys()) if (q !== id && q !== 'calm' && !(cur && cur.id === q)){ songs.delete(q); break; } return p;
  }
  async function music(id){
    if (id === 'dead'){ if (ctx) filt.frequency.setTargetAtTime(320, ctx.currentTime, 0.5); return; } want = id; if (!ctx || stopped) return; tone(); if (cur && cur.id === id) return; let q; try { q = await song(id); } catch (e){ console.warn('музыка не загрузилась', id, e); return; } if (want !== id || stopped || cur && cur.id === id) return; const t = ctx.currentTime, x = id === 'calm' ? 2.2 : 0.35;
    if (cur){ const c = cur; c.a.gain.cancelScheduledValues(t); c.a.gain.setValueAtTime(c.a.gain.value, t); c.a.gain.linearRampToValueAtTime(0, t + x); c.s.stop(t + x + 0.05); } const s = ctx.createBufferSource(), a = ctx.createGain(); s.buffer = q.b; s.loop = true; s.loopStart = q.s; s.loopEnd = q.e; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(1, t + (id === 'calm' ? 1.6 : 0.02)); s.connect(a); a.connect(filt); s.start(t, q.s); cur = {id, s, a};
  }
  const vol = () => SET.mus * SET.mus * (paused ? 0.45 : 1) * 0.62, tone = () => { if (!ctx) return; const t = ctx.currentTime; mus.gain.setTargetAtTime(vol(), t, 0.15); filt.frequency.setTargetAtTime(paused ? 900 : 19000, t, 0.12); };
  const wake = () => { if (ctx && ctx.state !== 'running' && ctx.resume) ctx.resume().catch(() => {}); };
  addEventListener('pointerdown', wake); addEventListener('keydown', wake); document.addEventListener('visibilitychange', () => { if (!ctx) return; if (document.hidden){ if (ctx.suspend) ctx.suspend().catch(() => {}); } else if (!stopped) wake(); });

  return {
    get ctx(){ return ctx; }, get names(){ return head ? Object.keys(head) : []; }, get now(){ return {want, cur: cur && cur.id, voices: live.length, state: ctx && ctx.state}; }, play, ui, music,
    unlock(){ start(); wake(); stopped = false; },
    async load(prog){ const b = await fetchBuffer('audio/sfx.bin', prog); const dv = new DataView(b), n = dv.getUint32(4, true); head = JSON.parse(new TextDecoder().decode(new Uint8Array(b, 8, n))); raw = b; base = 8 + n; },
    set(k){ if (!ctx) return; if (k === 'sfx') sfx.gain.setTargetAtTime(SET.sfx, ctx.currentTime, 0.02); if (k === 'mus') mus.gain.setTargetAtTime(vol(), ctx.currentTime, 0.02); },
    pause(p){ paused = p; if (p) hush(); tone(); if (!p && want && (!cur || cur.id !== want)) music(want); },
    boss2(){ music('boss2'); },
    stop(){ stopped = true; hush(); want = null; if (cur && ctx){ const c = cur, t = ctx.currentTime; c.a.gain.setTargetAtTime(0, t, 0.15); c.s.stop(t + 0.8); cur = null; } setTimeout(() => { if (stopped && ctx && ctx.suspend) ctx.suspend().catch(() => {}); }, 1200); },
    /** Каждый кадр: шаги, прыжки, моторы, ветер, сердце. */
    tick(g, dt){
      G = g; if (!ctx || !head || paused || stopped) return; const h = G.hero, S = h.S, ev = S.events, sp = Math.hypot(S.v[0], S.v[2]), v3 = Math.hypot(...S.v), w = G.guns; if (!h.alive){ hush(); return; }
      if (ev.some(x => /jump|bounce|enemystep/.test(x))) play('jump', null, ev.includes('bounce') || ev.includes('superjump') ? 1.6 : 1, ev.includes('airjump') ? 1.25 : 1); if (ev.includes('dash')) play('dash', null, 1, 0.95 + Math.random() * 0.1); if (ev.includes('land')) play('land', null, clamp(-S.fallV / 16, 0.4, 1.5), 1); if (ev.includes('slam')) play('slamfall', null, 1, 1); if (ev.includes('pad')) play('dash', null, 1, 0.7);
      if (S.grounded && !S.sliding && sp > 2){ stepD += sp * dt; if (stepD > 2.6){ stepD = 0; play('step', null, 0.9, 0.9 + Math.random() * 0.2); } } else stepD = 1.6;
      loop('l_slide', S.sliding && S.grounded ? clamp(sp / 16, 0.4, 1) : 0, clamp(sp / 14, 0.7, 1.6)); loop('l_wind', clamp((v3 - 13) / 26, 0, 1), 0.8 + v3 / 60); loop('l_spin', w.spinV > 0.02 ? w.spinV * (w.v === 1 ? 0.8 : 0.6) : 0, (0.35 + 0.65 * w.spinV) * (w.v === 1 ? 0.62 : w.v === 2 ? 0.8 : 1)); let st = 0, gr = 0; for (const d of w.discs){ const l = Math.hypot(d.p[0] - h.eye[0], d.p[1] - h.eye[1], d.p[2] - h.eye[2]), k = 1 / (1 + Math.pow(l / 11, 1.5)); if (d.st === 'stuck') st = Math.min(1, st + k * 0.5); else if (d.st === 'plant') gr = Math.min(1, gr + k * 0.8); } loop('l_saw', st, 1); loop('l_grind', gr, 1); loop('l_amb', 0.8, 1);
      lowT -= dt; if (h.hp < 32 && lowT <= 0){ lowT = 0.6 + h.hp / 55; play('low', null, 1, 1); } const r = G.rank().i; if (r > rank && r > 1) play('rankup', null, 1, 0.85 + r * 0.07); rank = r; if (h.dead) return; const f = G.guns.slow || G.wheel ? 700 : 19000; if (f !== this.f){ this.f = f; filt.frequency.setTargetAtTime(f, ctx.currentTime, 0.08); }
    },
  };
}
