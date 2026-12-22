// Цепь Иконоборца: кованые гранёные звенья и гарпун. Сетка и текстура — hero/chain.py, те же, что в Unity.
// Файл: число вершин звена и гарпуна, шаг звеньев, отступ от острия до цепи; дальше x y z  nx ny nz  u v.
import * as THREE from 'three';

export const CHAIN_VERT = `
  attribute float aRow; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
  void main(){
    vec4 p = vec4(position, 1.0); vec3 n = normal;
    #ifdef USE_INSTANCING
      p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
    #endif
    vUv = vec2(uv.x, uv.y + aRow * 0.125); vN = normalize(mat3(modelMatrix) * n); p = modelMatrix * p; vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p;
  }`;
export const CHAIN_FRAG = `
  uniform sampler2D map; varying vec2 vUv; varying vec3 vN; varying vec3 vW;
  void main(){
    vec3 t = texture2D(map, vUv).rgb, n = normalize(vN), e = normalize(cameraPosition - vW), L = normalize(vec3(-0.40, 0.80, 0.45));
    float d = max(dot(n, L), 0.0), s = pow(max(dot(n, normalize(e + L)), 0.0), 22.0) * 0.60 + pow(max(dot(n, normalize(e + vec3(0.0, 1.0, 0.0))), 0.0), 12.0) * 0.22;
    vec3 c = t * (0.42 + 0.22 * (n.y * 0.5 + 0.5) + 0.78 * d) + vec3(0.86, 0.90, 1.0) * s * (0.12 + 1.1 * t.g * t.g);
    gl_FragColor = vec4(c, 1.0);
  }`;

export function makeChain(parent, buf, maxLen){
  const [nLink, nTip] = new Int32Array(buf, 0, 2), [pitch, back] = new Float32Array(buf, 8, 2);
  const geo = (start, n) => {
    const ib = new THREE.InterleavedBuffer(new Float32Array(buf.slice(16 + start * 32, 16 + (start + n) * 32)), 8), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); g.setAttribute('normal', new THREE.InterleavedBufferAttribute(ib, 3, 3)); g.setAttribute('uv', new THREE.InterleavedBufferAttribute(ib, 2, 6)); return g;
  };
  const tex = new THREE.TextureLoader().load('models/hero-chain.jpg'); tex.flipY = false; tex.anisotropy = 8;
  const mat = new THREE.ShaderMaterial({uniforms: {map: {value: tex}}, vertexShader: CHAIN_VERT, fragmentShader: CHAIN_FRAG});
  const N = Math.ceil(maxLen / pitch) + 2, lg = geo(0, nLink), rows = new Float32Array(N);
  for (let i = 0; i < N; i++) rows[i] = (i * 7 + (i >> 2)) % 4;          // четыре разных звена вперемешку
  lg.setAttribute('aRow', new THREE.InstancedBufferAttribute(rows, 1));
  const links = new THREE.InstancedMesh(lg, mat, N); links.instanceMatrix.setUsage(THREE.DynamicDrawUsage); links.count = 0; links.frustumCulled = false; parent.add(links);
  const tg = geo(nLink, nTip); tg.setAttribute('aRow', new THREE.BufferAttribute(new Float32Array(nTip), 1));
  const tip = new THREE.Mesh(tg, mat); tip.visible = false; tip.frustumCulled = false; parent.add(tip);
  const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), p = new THREE.Vector3(), q = new THREE.Vector3(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0);
  const at = (o, dir, l, len, wave, t, out) => {                          // точка цепи на расстоянии l от руки
    const e = Math.sin(Math.PI * Math.min(1, Math.max(0, l / len))) * wave;
    return out.copy(o).addScaledVector(dir, l).addScaledVector(X, Math.sin(l * 2.6 + t * 34) * e).addScaledVector(Y, Math.cos(l * 2.1 + t * 27) * e * 0.8);
  };
  return {
    links, tip,
    /** o — жерло на запястье, dir — куда, len — до острия, wave — размах волны. Звенья едут вместе с гарпуном. */
    set(o, dir, len, wave = 0, t = 0){
      X.crossVectors(UP, dir); if (X.lengthSq() < 1e-4) X.set(1, 0, 0); X.normalize(); Y.crossVectors(dir, X);
      const x0 = X.clone(), y0 = Y.clone(); let n = 0;
      tip.visible = true; tip.matrixAutoUpdate = false; tip.matrix.makeBasis(X, Y, dir).setPosition(p.copy(o).addScaledVector(dir, len)); tip.matrixWorldNeedsUpdate = true;
      for (let l = len - back - pitch / 2; l > -pitch * 0.5 && n < N; l -= pitch, n++){
        X.copy(x0); Y.copy(y0); at(o, dir, l - pitch * 0.4, len, wave, t, p); at(o, dir, l + pitch * 0.4, len, wave, t, q); Z.subVectors(q, p).normalize(); p.add(q).multiplyScalar(0.5);
        X.crossVectors(y0, Z).normalize(); Y.crossVectors(Z, X);
        if (n % 2 === 0) M.makeBasis(Y, Z.clone().cross(Y), Z); else M.makeBasis(X, Y, Z);      // соседнее звено — на четверть оборота (ушко гарпуна лежит плашмя)
        links.setMatrixAt(n, M.setPosition(p));
      }
      links.count = n; links.instanceMatrix.needsUpdate = true;
    },
    hide(){ links.count = 0; tip.visible = false; },
  };
}
