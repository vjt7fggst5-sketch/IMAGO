// Тени под врагами и героем: мягкое пятно у ног и длинная тень от закатного солнца. Одним вызовом на всех. Земля и солнце — из физики (rays).
import * as THREE from 'three';
const MAX = 160, QUAD = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);

export function makeShade(scene, G, sun){
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(QUAD, 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const [A, B] = ['a', 'b'].map(n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }); g.instanceCount = 0;
  // a: место, сила · b: полуось вдоль (dx, dz), полуширина поперёк, вид (0 — пятно, 1 — длинная тень)
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: `attribute vec4 a, b; varying vec2 vP; varying float vA; varying float vK; void main(){ vP = position.xy; vA = a.w; vK = b.w; float l = max(length(b.xy), 1e-4); vec2 x = b.xy / l, y = vec2(-x.y, x.x) * b.z; vec3 p = vec3(a.x + b.x * vP.x + y.x * vP.y, a.y + 0.015, a.z + b.y * vP.x + y.y * vP.y); p.z = -p.z; vec4 v = viewMatrix * vec4(p, 1.0); vA *= smoothstep(70.0, 40.0, -v.z); gl_Position = projectionMatrix * v; gl_Position.z -= 0.00025 * gl_Position.w; }`,
    fragmentShader: `varying vec2 vP; varying float vA; varying float vK; void main(){ float m;
      if (vK < 0.5){ float r = length(vP); m = 1.0 - smoothstep(0.05, 1.0, r); }
      else { float u = vP.x * 0.5 + 0.5, y = abs(vP.y), w = u < 0.42 ? mix(0.34, 0.62, u / 0.42) : u < 0.80 ? mix(0.62, 0.70, (u - 0.42) / 0.38) : 0.42 * sqrt(max(0.0, 1.0 - (u - 0.88) * (u - 0.88) * 69.0)) , s = mix(0.08, 0.30, u), leg = u < 0.42 ? smoothstep(0.02, 0.10 + 0.05 * u, abs(y - 0.0)) : 1.0;      // ноги, тело, голова; дальше от ног — мягче
        m = smoothstep(w + s, w - s, y) * mix(1.0, leg, 0.75) * smoothstep(0.0, 0.03, u) * (1.0 - 0.55 * u); }
      if (m * vA < 0.004) discard; gl_FragColor = vec4(0.0, 0.0, 0.0, m * vA); }`}));
  m.frustumCulled = false; m.renderOrder = 0.5; m.name = 'shade'; scene.add(m); let n = 0; const h = Math.hypot(sun[0], sun[2]), sx = -sun[0] / h, sz = -sun[2] / h, cot = h / sun[1];
  const put = (x, y, z, k, dx, dz, w, kind) => { if (n >= MAX || k < 0.01) return; const o = n++ * 4; A.array[o] = x; A.array[o + 1] = y; A.array[o + 2] = z; A.array[o + 3] = k; B.array[o] = dx; B.array[o + 1] = dz; B.array[o + 2] = w; B.array[o + 3] = kind; };
  // чьё-то место: ищем пол под ногами и хватает ли ровного места для длинной тени (не чаще нескольких раз в секунду)
  function look(q, x, y, z, high, dt){ q.shT = (q.shT || 0) - dt; if (q.shT > 0) return; q.shT = 0.07 + Math.random() * 0.05; q.shY = G.rays.ground(x, y + 0.2, z, -999, 0.4, 24); const L = Math.min(high * cot, 4.2); let ok = q.shY > -900 && y - q.shY < 0.7 ? 1 : 0, l = L; if (ok) for (const k of [1, 0.6, 0.35]){ l = L * k; const e = G.rays.ground(x + sx * l, q.shY + 0.3, z + sz * l, -999, 0.3, 1.2), c = G.rays.ground(x + sx * l * 0.5, q.shY + 0.3, z + sz * l * 0.5, -999, 0.3, 1.2); if (Math.abs(e - q.shY) < 0.09 && Math.abs(c - q.shY) < 0.09) break; ok = k === 0.35 ? 0 : 1; } q.shL = ok ? l : 0; }
  const me = {};
  return {
    mesh: m, mode: 1, on: true, show(on){ this.on = m.visible = on; },      // mode: 0 — нет, 1 — пятно и длинная тень, 2 — только пятно у ног (длинную рисует карта солнца)
    update(dt){
      n = 0; if (!this.on || !this.mode){ m.visible = false; return; } const long = this.mode < 2, soft = long ? 1 : 0.62;
      if (long) for (const e of G.enemies){                                  // настоящие тени — и длинные, и под ногами — рисуют живые карты (sunshade.js)
        if (e.gone || e.rising || e.seenNow === false && !e.shL) continue; const y = e.p[1] + (e.low ? 0 : e.lift || 0); look(e, e.p[0], y, e.p[2], e.height || 1.8, dt); if (!(e.shY > -900)) continue; const up = Math.max(0, y - e.shY), f = Math.max(0, 1 - up / 9), r = (e.radius || 0.5) * (1.55 + 0.5 * up / 4);
        put(e.p[0], e.shY, e.p[2], 0.86 * soft * f * f, r, 0, r, 0); if (!long) continue;
        e.shK = (e.shK || 0) + ((e.shL > 0 ? 1 : 0) - (e.shK || 0)) * Math.min(1, dt * 8); if (e.shL) e.shLl = e.shLl ? e.shLl + (e.shL - e.shLl) * Math.min(1, dt * 8) : e.shL; const l = e.shLl || 0; if (l && e.shK > 0.02) put(e.p[0] + sx * l * 0.5, e.shY, e.p[2] + sz * l * 0.5, 0.88 * (e.sun === undefined ? 1 : e.sun) * e.shK, sx * l * 0.5, sz * l * 0.5, (e.radius || 0.5) * 1.15, 1);
      }
      if (G.city) for (const b of G.city.barrels) if (b.live && Math.abs(b.p[0] - G.hero.eye[0]) + Math.abs(b.p[2] - G.hero.eye[2]) < 80){ put(b.p[0], b.p[1], b.p[2], 0.92, 0.66, 0, 0.66, 0); if (b.sun){ const l = Math.min(1.0 * cot, 2.6); put(b.p[0] + sx * l * 0.5, b.p[1], b.p[2] + sz * l * 0.5, 0.80, sx * (l * 0.5 + 0.2), sz * (l * 0.5 + 0.2), 0.60, 1); } }
      if (G.cars) for (const c of G.cars.cars) if (c.st !== 'hang' && Math.abs(c.p[0] - G.hero.eye[0]) + Math.abs(c.p[2] - G.hero.eye[2]) < 80){      // под летящей машиной пятно густеет, под лежащей темно
        const x = c.x[0], z = c.x[2]; c.shT = (c.shT || 0) - dt; if (c.shT <= 0 || c.st === 'fall'){ c.shT = 0.5; c.shY = G.rays.ground(x, 0.9, z, -999, 0.1, 6); if (c.shY > 0.6) c.shY = 0; } if (c.shY < -900) continue; const up = Math.max(0, c.x[1] - 0.6 - c.shY), k = Math.max(0, 1 - up / 11), f = c.R[2], l = Math.hypot(f[0], f[2]) || 1, L = 1.5 + 1.9 * l + up * 0.08, w = 1.9 + up * 0.08; if (k > 0) put(x, c.shY, z, 0.92 * k * k, f[0] / l * L, f[2] / l * L, w, 0); }
      const p = G.hero.feet; if (p){ look(me, p[0], p[1], p[2], 1.7, dt); if (me.shY > -900){ const up = Math.max(0, p[1] - me.shY), f = Math.max(0, 1 - up / 14); put(p[0], me.shY, p[2], 0.55 * soft * f, 0.62 + up * 0.05, 0, 0.62 + up * 0.05, 0); } }
      g.instanceCount = n; m.visible = n > 0; if (n){ A.needsUpdate = B.needsUpdate = true; }
    },
  };
}
