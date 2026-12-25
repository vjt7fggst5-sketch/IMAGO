// Город одной посылкой. Раньше каждый кусок карты телефон рисовал отдельной командой — под пятьсот за кадр, и на каждую браузер тратит время. Теперь куски одного вида лежат
// в общих буферах, а кадр просит «вот эти отрезки» разом (WEBGL_multi_draw, в Safari с 15-й версии; где её нет, multi = false — отрезки идут по одному). Картинка та же.
// Где стоит кусок и какой у него шаг, шейдер берёт из маленькой картинки uOrg: номер куска лежит в четвёртом числе места вершины.
import * as THREE from 'three';
import {quadIndex} from './arena-load.js';

/** Место вершины относительно глаза: сначала вычитаем глаз из начала куска — так точнее, чем через мировые координаты. */
export const ORG_GLSL = 'uniform highp sampler2D uOrg; vec3 fromEye(vec4 q, vec3 eye){ vec4 o = texelFetch(uOrg, ivec2(int(q.w + 0.5), 0), 0); return (o.xyz - eye) + q.xyz * o.w; }';
const MAX = 60000;                                                    // граней в одном буфере

export function makeBatches(scene, count, multi = true){
  const org = new Float32Array(count * 4), tex = new THREE.DataTexture(org, count, 1, THREE.RGBAFormat, THREE.FloatType); tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace;
  const uOrg = {value: tex}, kinds = new Map(), packs = [], F = new THREE.Frustum(), M = new THREE.Matrix4(), free = function(){ this.array = null; }; let index = null;
  return {
    uOrg, packs, F, S: M,
    /** Кусок ch с номером i: mat — чем красить, kind — что показывается и прячется вместе, keep — оставить копию света в памяти (в куске есть лампы). Возвращает {visible, box, …}. */
    add(ch, i, mat, kind, keep){
      org.set([...ch.origin, ch.scale], i * 4); const k = mat.id + kind + (keep ? '*' : ''); let l = kinds.get(k); if (!l) kinds.set(k, l = {mat, kind, keep, parts: []});
      const p = {ch, i, n: ch.nQuads, q0: 0, visible: true, box: new THREE.Box3(new THREE.Vector3(...ch.min), new THREE.Vector3(...ch.max)), light: null}; l.parts.push(p); return p;
    },
    /** Все куски добавлены: собрать буферы. */
    build(){
      tex.needsUpdate = true;
      for (const l of kinds.values()){
        l.parts.sort((a, b) => a.ch.cell - b.ch.cell || a.i - b.i);
        for (let s = 0; s < l.parts.length;){
          let e = s, Q = 0; while (e < l.parts.length && (e === s || Q + l.parts[e].n <= MAX)) Q += l.parts[e++].n; const parts = l.parts.slice(s, e), gloss = !!parts[0].ch.nrm, g = new THREE.BufferGeometry(); s = e;
          const at = (n, C, k, norm) => { const b = new THREE.BufferAttribute(new C(Q * 4 * k), k, norm); if (n !== 'light' || !l.keep) b.onUpload(free); g.setAttribute(n, b); return b; }, pos = at('place', Uint16Array, 4, false), uv = at('uv', Uint16Array, 2, true), light = at('light', Uint8Array, 4, true), nrm = gloss ? at('nrm', parts[0].ch.nrm.constructor, 2, true) : null, tint = gloss ? at('tint', Uint8Array, 4, true) : null; let q = 0;
          for (const p of parts){ const c = p.ch, v = q * 4; p.q0 = q; p.light = light; pos.array.set(c.pos, v * 4); for (let j = v * 4 + 3, z = j + c.nQuads * 16; j < z; j += 4) pos.array[j] = p.i; uv.array.set(c.uv, v * 2); light.array.set(c.light, v * 4); if (gloss){ nrm.array.set(c.nrm, v * 2); tint.array.set(c.tint, v * 4); } q += p.n; p.ch = null; c.pos = c.uv = c.light = c.nrm = c.tint = null; }
          g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e4); g.boundingBox = new THREE.Box3(new THREE.Vector3(-1e4, -1e4, -1e4), new THREE.Vector3(1e4, 1e4, 1e4)); g.userData.quads = Q; g.setDrawRange(0, Q * 6);
          const m = new THREE.Mesh(g, multi ? l.mat : [l.mat]); if (multi) m.isBatchedMesh = true; m.frustumCulled = false; m.matrixAutoUpdate = false; m._multiDrawStarts = new Int32Array(parts.length); m._multiDrawCounts = new Int32Array(parts.length); m._multiDrawCount = 0; m.name = 'город'; scene.add(m); packs.push({mesh: m, parts, kind: l.kind, mat: l.mat});
        }
      }
      index = new THREE.BufferAttribute(quadIndex(Math.max(...packs.map(b => b.mesh.geometry.userData.quads))), 1); index.onUpload(free); for (const b of packs) b.mesh.geometry.setIndex(index); kinds.clear();
    },
    /** Перед каждым кадром: какие куски видны и попадают в кадр; соседние подряд — одним отрезком. */
    cull(camera){
      F.setFromProjectionMatrix(M.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const b of packs){ const S = b.mesh._multiDrawStarts, C = b.mesh._multiDrawCounts; let n = 0, end = -1; for (const p of b.parts){ if (!p.visible || !F.intersectsBox(p.box)) continue; if (p.q0 === end) C[n - 1] += p.n * 6; else { S[n] = p.q0 * 24; C[n++] = p.n * 6; } end = p.q0 + p.n; } b.mesh._multiDrawCount = n; b.mesh.visible = n > 0; if (!multi){ const g = b.mesh.geometry; g.clearGroups(); for (let i = 0; i < n; i++) g.addGroup(S[i] / 4, C[i], 0); } }
    },
  };
}
