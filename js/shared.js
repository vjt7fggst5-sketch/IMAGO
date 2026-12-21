// IMAGO — общее для персонажей: загрузка моделей из файлов, мрамор с трещинами-мясом, смешивание поз.
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export const D2R = Math.PI / 180, TAU = Math.PI * 2;
export const smooth = x => { x = Math.min(Math.max(x, 0), 1); return x * x * (3 - 2 * x); };
export const smoothstep = (a, b, x) => smooth((x - a) / (b - a));
export const lerp = (a, b, t) => a + (b - a) * t;

let maxAniso = 1;
export function setAniso(n){ maxAniso = n; }

function crisp(tex){                        // обычный вид: сглаженная выборка и мип-уровни
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = maxAniso;
  tex.needsUpdate = true;
  return tex;
}

// загрузка файла с прогрессом (0..1); один и тот же файл не качаем дважды
const buffers = new Map();
export function fetchBuffer(url, onProgress){
  if (buffers.has(url)) return buffers.get(url);
  const p = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error('не загрузился файл ' + url + ' (' + res.status + ')');
    const total = +res.headers.get('content-length') || 0;
    if (!res.body || !total || !onProgress) return res.arrayBuffer();
    const reader = res.body.getReader(), parts = []; let got = 0;
    for (;;){
      const {done, value} = await reader.read();
      if (done) break;
      parts.push(value); got += value.length;
      onProgress(Math.min(1, got / total));
    }
    const out = new Uint8Array(got); let o = 0;
    for (const c of parts){ out.set(c, o); o += c.length; }
    return out.buffer;
  })();
  buffers.set(url, p);
  p.catch(() => buffers.delete(url));
  return p;
}

const textures = new Map();
export function loadTexture(url, srgb = true){
  if (textures.has(url)) return textures.get(url);
  const p = new Promise((ok, bad) => new THREE.TextureLoader().load(url, t => {
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    ok(crisp(t));
  }, undefined, () => bad(new Error('не загрузилась текстура ' + url))));
  textures.set(url, p);
  p.catch(() => textures.delete(url));
  return p;
}

// мясо в трещинах у плеч и бёдер: проступает, когда сустав сильно раскрыт (uOpen — по суставам)
export function addCracks(mat, fleshTex, uOpen){
  mat.onBeforeCompile = sh => {
    sh.uniforms.fleshMap = {value: fleshTex};
    sh.uniforms.uOpen = uOpen;
    sh.uniforms.uCrack = {value: 5 / 16};
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 seam;\nvarying vec2 vSeam;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeam = seam;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D fleshMap;\nuniform vec4 uOpen;\nuniform float uCrack;\nvarying vec2 vSeam;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float jj = vSeam.y;
        float op = jj < 0.5 ? uOpen.x : (jj < 1.5 ? uOpen.y : (jj < 2.5 ? uOpen.z : uOpen.w));
        float cw = vSeam.x * op * uCrack;
        if (cw > 0.03) {
          vec4 fl = texture2D(fleshMap, vMapUv);
          float fade = clamp((cw - 0.03) / 0.05, 0.0, 1.0);
          float rim = 1.0 - fade * 0.45 * (1.0 - clamp((fl.a - cw) / 0.08, 0.0, 1.0));
          diffuseColor.rgb = fl.a < cw ? fl.rgb : diffuseColor.rgb * rim;
        }`);
  };
  mat.needsUpdate = true;
}

export function parseGLB(buf){
  return new Promise((ok, fail) => new GLTFLoader().parse(buf, '', ok, fail));
}

// модель из models/<name>.glb: кости по именам, текстуры без пикселизации, трещины с мясом на гибкой оболочке
export async function loadModel(name, onProgress){
  const [buf, fleshTex] = await Promise.all([fetchBuffer('models/' + name + '.glb', onProgress), loadTexture('models/flesh.png')]);
  const g = await parseGLB(buf);
  const uOpen = {value: new THREE.Vector4()};
  const B = {};
  g.scene.traverse(o => {
    if (o.isBone) B[o.name] = o;
    if (o.isMesh){
      o.frustumCulled = false;
      const m = o.material;
      if (m.map) crisp(m.map);
      const sa = o.geometry.getAttribute('_seam');
      if (sa && o.isSkinnedMesh){ o.geometry.setAttribute('seam', sa); addCracks(m, fleshTex, uOpen); }
    }
  });
  return {model: g.scene, B, uOpen, fleshTex, gltf: g};
}

// смешать позы [{кость: [pitch, yaw, roll]}, вес] и выставить кости (градусы, порядок XYZ)
const eul = new THREE.Euler(0, 0, 0, 'XYZ');
export function applyPoses(B, names, poses){
  for (const name of names){
    let x = 0, y = 0, z = 0;
    for (const [P, w] of poses){ const a = P[name]; if (a){ x += a[0] * w; y += a[1] * w; z += a[2] * w; } }
    eul.set(x * D2R, y * D2R, z * D2R, 'XYZ');
    if (B[name]) B[name].quaternion.setFromEuler(eul);
  }
}

// насколько раскрыт сустав (угол от направления в покое) → ширина трещин у плеч и бёдер
const tv = new THREE.Vector3(), tq = new THREE.Quaternion();
export function jointOpen(B, rest, uOpen){
  const ang = (q, name) => { tv.copy(rest[name]).applyQuaternion(q); return Math.acos(Math.min(1, Math.max(-1, tv.dot(rest[name])))) / D2R; };
  uOpen.value.set(
    smoothstep(30, 85, ang(tq.copy(B.Clavicle_R.quaternion).multiply(B.UpperArm_R.quaternion), 'UpperArm_R')),
    smoothstep(30, 85, ang(tq.copy(B.Clavicle_L.quaternion).multiply(B.UpperArm_L.quaternion), 'UpperArm_L')),
    smoothstep(40, 70, ang(B.Thigh_R.quaternion, 'Thigh_R')),
    smoothstep(40, 70, ang(B.Thigh_L.quaternion, 'Thigh_L')));
}
export function restDirs(table){ const R = {}; for (const k in table) R[k] = new THREE.Vector3(...table[k]); return R; }

// самая низкая точка подошвы (в осях модели) по таблице подошв
const sv = new THREE.Vector3();
export function lowestSole(model, B, SOLE){
  model.updateMatrixWorld(true);
  let low = 1e9;
  for (const side of ['R', 'L']) for (const [bone, pt] of SOLE[side]){
    sv.set(pt[0], pt[1], pt[2]); B[bone].localToWorld(sv); model.worldToLocal(sv);
    if (sv.y < low) low = sv.y;
  }
  return low;
}

// светящееся пятно (вспышки, искры)
export function glowTexture(stops){
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
