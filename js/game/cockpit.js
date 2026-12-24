// Кабина боевой машины вокруг экрана. Рама — настоящая модель, свет на ней посчитан лучами заранее (/home/claude/cockpit/ck.c): отдельно от неба,
// спереди, слева, справа, от табло, от светящегося контура и от ламп. Здесь эти слои складываются каждый кадр с тем светом, который вокруг героя:
// повернулся к закату — рама золотится, рядом неон — подкрашивает, выстрел или взрыв — вспыхивает с нужной стороны.
// Считана левая половина, правая — зеркало. Тот же расчёт — в Unity (HeroHud.cs, ImagoCockpit.shader).
import * as THREE from 'three';
import {CK} from './cockpit-data.js';
const clamp = (x, a, b) => x < a ? a : x > b ? b : x;

/** Где что стоит. u — точек экрана в одной единице рамы; ins — вырезы экрана {t, l, r}. Возвращает прямоугольники рамы и места табло. */
export function layout(W, H, touch, ins = {t: 0, l: 0, r: 0}){
  const D = CK[touch ? 'p' : 'd'], P = D.parts, wide = W > H, O = 3, u = touch ? wide ? clamp(H / 108, 3.2, 4.5) : W / 152 : Math.min(H / 108, W / 172), top = ins.t, Q = [];
  const put = (n, m, x0, y0, x1, y1) => { const q = P[n]; Q.push({n, m, r: m ? [W - x1, y0, W - x0, y1] : [x0, y0, x1, y1], s: [q[4], q[5], q[6], q[7]]}); }, X = x => (x + D.W) * u, Yt = y => top + (54 - y) * u, Yb = y => H - (y + 54) * u, c = W / 2;
  const screens = {}, e0 = X(P.side[0]);
  for (const m of [0, 1]){
    const pull = touch ? Math.max(0, (m ? ins.r : ins.l) + 6 - X(D.scr.hp[0])) : 0, S = (x, w) => m ? W - x - w : x;      // отступ под вырез: рама тянется, табло уходит от него
    if (touch){
      put('edge', m, e0, Yt(57), X(P.edge[2]), Yt(P.edge[1])); put('mid', m, X(P.mid[0]), Yt(57), X(P.mid[2]) + pull, Yt(P.mid[1])); const x1 = X(P.cons[2]) + pull; put('cons', m, X(P.cons[0]) + pull, Yt(57), x1, Yt(P.cons[1]));
      put('side', m, e0, Yt(P.side[3]), X(P.side[2]), Yb(P.side[1])); put('corn', m, e0, Yb(P.corn[3]), X(P.corn[2]), Yb(P.corn[1])); if (wide){ const nx = c + P.node[0] * u; if (nx > x1) put('brow', m, x1, Yt(57), nx, Yt(P.brow[1])); put('node', m, nx, Yt(57), c, Yt(P.node[1])); } else if (x1 < c) put('brow', m, x1, Yt(57), c, Yt(P.brow[1])); put('sill', m, X(P.corn[2]), Yb(P.sill[3]), c, Yb(P.sill[1]));
      const s = D.scr.hp, w = (s[2] - s[0]) * u; screens[m ? 'gun' : 'hp'] = {x: S(X(s[0]) + pull, w), y: Yt(s[3]), w, h: (s[3] - s[1]) * u};
    } else {
      put('side', m, e0, Yt(P.side[3]), X(P.side[2]), Yb(P.side[1])); put('corn', m, e0, Yt(57), X(P.corn[2]), Yt(P.corn[1])); put('cons', m, e0, Yb(P.cons[3]), X(P.cons[2]), Yb(P.cons[1])); const nx = c + P.node[0] * u; put('brow', m, X(P.corn[2]), Yt(57), nx, Yt(P.brow[1])); put('node', m, nx, Yt(57), c, Yt(P.node[1])); put('sill', m, X(P.cons[2]), Yb(P.sill[3]), c, Yb(P.sill[1]));
      const s = D.scr.hp, w = (s[2] - s[0]) * u; screens[m ? 'gun' : 'hp'] = {x: S(X(s[0]), w), y: Yb(s[3]), w, h: (s[3] - s[1]) * u};
    }
  }
  if (touch){ const b = D.scr.btn; screens.btn = {x: c, y: Yt(b[1]), r: b[2] * u}; } else { const s = D.scr.top; screens.top = {x: c + s[0] * u, y: Yt(s[3]), w: (s[2] - s[0]) * u, h: (s[3] - s[1]) * u}; }
  if (top > 0) for (const q of Q.slice()) if (q.r[1] < top - O * u + 1){ const s = q.s; Q.push({n: 'cap', m: q.m, r: [q.r[0], -40, q.r[2], q.r[1]], s: [s[0], s[1], s[2], 1]}); }      // под верхним вырезом — просто сталь
  return {W, H, u, touch, wide, Q, screens, brow: Yt(touch ? wide ? P.node[1] + 1.6 : P.cons[1] + 1.4 : P.node[1] + 1.6), low: Yt(touch ? P.cons[1] + 2.5 : P.corn[1])};
}

const VS = 'attribute vec2 uv2; attribute float aM; uniform vec2 uSize; uniform vec3 uMove; varying vec2 vUv; varying float vM; void main(){ vUv = uv; vM = aM; vec2 c = uSize * 0.5, p = (position.xy - c) * uMove.z + c + uMove.xy; gl_Position = vec4(p.x / uSize.x * 2.0 - 1.0, 1.0 - p.y / uSize.y * 2.0, 0.0, 1.0); }';
const FS = `uniform sampler2D t1, t2, t3, t4; uniform vec3 uSky, uFront, uLeft, uRight, uScr, uLed; uniform vec3 uLamp[4]; varying vec2 vUv; varying float vM;
  void main(){
    vec3 a = texture2D(t1, vUv).rgb, b = texture2D(t2, vUv).rgb, l = texture2D(t3, vUv).rgb, ch = texture2D(t4, vUv).rgb * 2.0; float al = smoothstep(0.03, 0.97, l.g); if (al < 0.004) discard; float m = step(0.5, vM);
    a = a * a * vec3(2.0, 3.0, 3.0); b = b * b * vec3(3.0, 2.0, 3.0); vec2 lm = vec2(l.r, l.b); lm = lm * lm * 3.0;
    float gl = smoothstep(0.80, 0.95, b.g); a *= 1.0 - 0.55 * gl; b.r *= 1.0 - 0.55 * gl;      // само табло: тёмное стекло
    vec3 g = uSky * a.r + uFront * a.g + mix(uLeft, uRight, m) * a.b + mix(uRight, uLeft, m) * b.r; float hi = smoothstep(0.50, 1.25, max(g.r, max(g.g, g.b))); vec3 c = g * mix(ch, vec3(1.0), hi), t = ch * 0.5 + 0.5;
    c += (uScr * b.g * (1.0 - 0.86 * gl) + uLed * b.b + mix(uLamp[0], uLamp[2], m) * lm.x + mix(uLamp[1], uLamp[3], m) * lm.y) * t;
    float k = max(c.r, max(c.g, c.b)); if (k > 0.75) c *= (0.75 + (k - 0.75) / (1.0 + (k - 0.75) * 0.8)) / k; if (k > 1.0) c = mix(c, vec3(1.0), smoothstep(1.0, 4.0, k) * 0.7);
    gl_FragColor = vec4(pow(max(c, 0.0), vec3(0.4545)), al);
  }`;

export async function makeCockpit(renderer, touch, neon = []){
  const key = touch ? 'p' : 'd', load = i => new Promise((ok, bad) => { const im = new Image(); im.onload = () => { const t = new THREE.Texture(im); t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 2; t.needsUpdate = true; ok(t); }; im.onerror = () => bad(new Error('не открылась рама кабины')); im.src = `img/ck-${key}-${i}.jpg`; }), T = await Promise.all([1, 2, 3, 4].map(load)), D = CK[key];
  const C3 = () => ({value: new THREE.Vector3()}), U = {t1: {value: T[0]}, t2: {value: T[1]}, t3: {value: T[2]}, t4: {value: T[3]}, uSize: {value: new THREE.Vector2(1, 1)}, uMove: {value: new THREE.Vector3(0, 0, 1)}, uSky: C3(), uFront: C3(), uLeft: C3(), uRight: C3(), uScr: C3(), uLed: C3(), uLamp: {value: [0, 1, 2, 3].map(() => new THREE.Vector3())}};
  const geo = new THREE.BufferGeometry(), mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({uniforms: U, vertexShader: VS, fragmentShader: FS, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide})), scene = new THREE.Scene(), cam = new THREE.Camera(); mesh.frustumCulled = false; scene.add(mesh);
  const s = {sun: 1, sky: 1, t: 0, low: 0, hurt: 0, boot: 9}, tmp = {F: [0, 0, 0], L: [0, 0, 0], R: [0, 0, 0]}, sm = {F: [0, 0, 0], L: [0, 0, 0], R: [0, 0, 0]};
  const side = (o, col, k, f, r) => { const F = Math.max(0, f), a = F * F * k, b = Math.max(0, -r) * k, c = Math.max(0, r) * k; for (let j = 0; j < 3; j++){ o.F[j] += col[j] * a; o.L[j] += col[j] * b; o.R[j] += col[j] * c; } };
  const pw = q => { const t = s.boot - q; return t < 0 ? 0 : t > 0.42 ? 1 : Math.sin(t * 95) > -0.2 ? 0.35 + t * 1.4 : 0.06; };
  return {
    visible: true, U, boot(){ s.boot = 0; }, light: {front: U.uFront.value, sky: U.uSky.value, get sun(){ return s.sun; }}, power: q => pw(q),
    fit(L){
      const n = L.Q.length, pos = new Float32Array(n * 12), uv = new Float32Array(n * 8), am = new Float32Array(n * 4), idx = new Uint16Array(n * 6);
      L.Q.forEach((q, i) => { const [x0, y0, x1, y1] = q.r, [sx, sy, sw, sh] = q.s, a = (sx + 0.25) / D.w, b = (sx + sw - 0.25) / D.w, v0 = sy / D.h, v1 = (sy + sh) / D.h; pos.set([x0, y0, 0, x1, y0, 0, x1, y1, 0, x0, y1, 0], i * 12); uv.set(q.m ? [b, v0, a, v0, a, v1, b, v1] : [a, v0, b, v0, b, v1, a, v1], i * 8); am.fill(q.m, i * 4, i * 4 + 4); idx.set([0, 1, 2, 0, 2, 3].map(k => k + i * 4), i * 6); });
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setAttribute('aM', new THREE.BufferAttribute(am, 1)); geo.setIndex(new THREE.BufferAttribute(idx, 1)); U.uSize.value.set(L.W, L.H);
    },
    /** Свет вокруг героя и состояние приборов. mv — сдвиг рамы [x, y] в точках экрана. */
    update(G, dt, sunDir, lamps, nl, mv, scale){
      const h = G.hero, e = h.eye, sy = Math.sin(h.yaw), cy = Math.cos(h.yaw), k = Math.min(1, dt * 6), T0 = performance.now() / 1000; U.uMove.value.set(mv[0], mv[1], scale);
      s.t -= dt; if (s.t <= 0){ s.t = 0.2; s.sunGo = G.rays.ray(e, sunDir, 160) ? 0 : 1; const u = G.rays.ray(e, [0, 1, 0], 40); s.skyGo = u ? 0.30 + 0.4 * clamp(u.t / 25, 0, 1) : 1; } s.sun += (s.sunGo - s.sun) * k; s.sky += (s.skyGo - s.sky) * k;
      for (const q of ['F', 'L', 'R']) tmp[q].fill(0); const hz = Math.hypot(sunDir[0], sunDir[2]), f = (sunDir[0] * sy + sunDir[2] * cy) / hz, r = (sunDir[0] * cy - sunDir[2] * sy) / hz;
      side(tmp, [1.0, 0.56, 0.27], 0.55 + 2.3 * s.sun, f, r);                                            // закат: и сам, и его зарево
      for (const q of neon){ const x = q[0] - e[0], y = q[1] - e[1], z = q[2] - e[2], d2 = x * x + y * y + z * z; if (d2 > 420) continue; const d = Math.sqrt(d2) || 1; side(tmp, q.slice(4), 9 / (6 + d2) * (1 - d2 / 420) * 1.6, (x * sy + z * cy) / d, (x * cy - z * sy) / d); }
      for (const q of ['F', 'L', 'R']) for (let j = 0; j < 3; j++) sm[q][j] += (tmp[q][j] - sm[q][j]) * Math.min(1, dt * 10);
      for (const q of ['F', 'L', 'R']) for (let j = 0; j < 3; j++) tmp[q][j] = sm[q][j];
      for (let i = 0; i < nl; i++){ const l = lamps[i], x = l.x - e[0], y = l.y - e[1], z = l.z - e[2], d2 = x * x + y * y + z * z, w = 1 - d2 / (l.r * l.r); if (w <= 0) continue; const d = Math.sqrt(d2) || 1; side(tmp, l.c, l.k * w * w * 3.2, (x * sy + z * cy) / d + (d < 1.6 ? 0.5 : 0), (x * cy - z * sy) / d); }      // вспышки боя
      const cap = q => { const m = Math.max(q[0], q[1], q[2]), c = m > 2.2 ? (2.2 + (m - 2.2) * 0.25) / m : 1; return q.map(x => x * c); }; U.uFront.value.set(...cap(tmp.F)); U.uLeft.value.set(...cap(tmp.L)); U.uRight.value.set(...cap(tmp.R)); const a = 0.34 + 0.46 * s.sky; U.uSky.value.set(0.80 * a, 0.86 * a, 1.05 * a);
      s.boot += dt; const on = pw(0.1);      // включение приборов: моргнули и загорелись
      const low = h.alive && h.hp < 35 ? 1 : 0; s.low += (low - s.low) * Math.min(1, dt * 8); s.hurt = Math.max(s.hurt - dt * 2.4, h.flash || 0); const p = 0.55 + 0.45 * Math.sin(T0 * 9), red = Math.max(s.low, Math.min(1, s.hurt)), fl = h.alive ? s.hurt > 0.3 && Math.sin(T0 * 71) > 0.55 ? 0.35 : 1 : 0.25 + 0.2 * (Math.sin(T0 * 37) > 0.7);
      const mix = (a, b, q) => a + (b - a) * q, lk = mix(0.62, 0.35 + 1.0 * p, s.low) * fl * on; U.uLed.value.set(mix(1.0, 1.25, red) * lk, mix(0.46, 0.10, red) * lk, mix(0.20, 0.05, red) * lk); const so = fl * on; U.uScr.value.set(0.16 * so, mix(0.058, 0.022, red) * so, mix(0.030, 0.012, red) * so);
      const L = U.uLamp.value, g = (v, r1, g1, b1, q) => v.set(r1 * q * fl, g1 * q * fl, b1 * q * fl), q1 = s.low > 0.5 ? 0.3 + 0.9 * p : 0.85; for (const i of [0, 1]){ if (low) g(L[i], 1.3, 0.12, 0.05, i ? 0.3 + 0.9 * (1 - p) : q1); else g(L[i], 0.22, 0.95, 0.30, 0.8 * pw(0.25 + i * 0.1)); const c = G.chain.arms[i], ok = (c.st === 'idle' || c.st === 'back') && c.charge >= 1; g(L[2 + i], 1.15, 0.52, 0.12, ok ? 0.95 * pw(0.45 + i * 0.1) : 0.07 + (c.st === 'self' || c.st === 'reel' || c.st === 'fly' ? 0.5 * p : 0)); }
    },
    render(){ if (!this.visible || !geo.index) return; const ac = renderer.autoClear; renderer.autoClear = false; renderer.setRenderTarget(null); renderer.render(scene, cam); renderer.autoClear = ac; },
  };
}
