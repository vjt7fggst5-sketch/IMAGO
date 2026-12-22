// Сцена бестиария: один рендерер, один пол, одна тень. На сцене всегда ровно один персонаж:
// у каждого своя корневая группа (модель + все его эффекты), и при переключении она снимается целиком.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {setAniso} from './shared.js';

export function createStage(canvas){
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true, alpha: true, powerPreference: 'high-performance'});
  renderer.setClearColor(0x000000, 0);
  setAniso(renderer.capabilities.getMaxAnisotropy());
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x2a1f1b, 16, 46);
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 300);
  camera.position.set(3.2, 2.0, 6.0);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.09;
  controls.enablePan = false;
  controls.maxPolarAngle = Math.PI * 0.58;
  controls.target.set(0, 1, 0);

  // пол: тёмный круг и сетка, которая едет под бегущим
  const grid = new THREE.GridHelper(48, 48, 0x7c5d4c, 0x45332b);
  grid.material.transparent = true; grid.material.opacity = 0.45;
  scene.add(grid);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(24, 72), new THREE.MeshBasicMaterial({color: 0x241a17}));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.01;
  scene.add(floor);
  // мягкая тень под персонажем (для парящего — бледнее и шире)
  const sc = document.createElement('canvas'); sc.width = sc.height = 128;
  { const g = sc.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false}));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.005; shadow.renderOrder = 1;
  scene.add(shadow);

  let floorZ = 0;
  const hv = new THREE.Vector3();
  const floorApi = {
    scrollFloor(dz){ floorZ += dz; grid.position.z = ((floorZ % 1) + 1) % 1 - 0.5; },
    shadowAt(obj, strength){
      obj.getWorldPosition(hv);
      const hgt = Math.max(0, hv.y - 1.0);
      const s = 1.3 + hgt * 0.5;
      shadow.position.x = hv.x; shadow.position.z = hv.z;
      shadow.scale.set(s, s, s);
      shadow.material.opacity = strength / (1 + hgt * 0.8);
    },
  };

  let cur = null, tween = null, slow = false, spin = false, running = false, raf = 0, onError = null, lastErr = '';
  let insT = 0, insB = 0;                     // сколько экрана сверху и снизу закрыто кнопками — персонаж встаёт посередине видимой части
  const clock = new THREE.Clock();

  function resize(){
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // на узком экране отодвигаем камеру, чтобы персонаж влезал целиком
    const vis = Math.max(0.3, (h - insT - insB) / h), k0 = camera.userData.k || 1;
    camera.userData.k = (w / h < 0.62 ? 1.22 : 1) * Math.min(1.35, Math.max(1, 0.75 / vis));
    const d = Math.round((insB - insT) / 2);
    if (d) camera.setViewOffset(w, h, 0, d, w, h); else camera.clearViewOffset();
    camera.updateProjectionMatrix();
    if (cur && Math.abs(camera.userData.k - k0) > 0.02) focus(cur, false);
  }
  new ResizeObserver(resize).observe(canvas);

  function focus(actor, instant){
    const dir = camera.position.clone().sub(controls.target).normalize();
    if (!isFinite(dir.x) || dir.lengthSq() < 0.5) dir.set(0.45, 0.22, 0.86).normalize();
    const t = new THREE.Vector3(...actor.view.target);
    const d = actor.view.dist * (camera.userData.k || 1);
    const p = t.clone().addScaledVector(dir, d);
    controls.minDistance = d * 0.3; controls.maxDistance = d * 2.4;
    if (instant){ controls.target.copy(t); camera.position.copy(p); tween = null; }
    else tween = {k: 0, t0: controls.target.clone(), p0: camera.position.clone(), t1: t, p1: p};
  }

  // ровно один персонаж на сцене: старый снимается целиком (модель и все его эффекты)
  function setActor(actor){
    if (cur === actor) return;
    if (cur) scene.remove(cur.root);
    cur = actor;
    if (actor){
      scene.add(actor.root);
      focus(actor, false);
    }
  }

  function tick(){
    raf = running ? requestAnimationFrame(tick) : 0;
    const raw = Math.min(clock.getDelta(), 0.05), dt = raw * (slow ? 0.3 : 1);
    if (cur){
      try { cur.update(dt); }
      catch (e){ const m = String(e && e.message || e); if (m !== lastErr){ lastErr = m; console.error(e); onError && onError(e); } }
    }
    if (tween){
      tween.k = Math.min(1, tween.k + raw / 0.6);
      const k = tween.k * tween.k * (3 - 2 * tween.k);
      controls.target.lerpVectors(tween.t0, tween.t1, k);
      camera.position.lerpVectors(tween.p0, tween.p1, k);
      if (tween.k >= 1) tween = null;
    }
    controls.autoRotate = spin; controls.autoRotateSpeed = 2.0;
    controls.update();
    renderer.render(scene, camera);
  }

  return {
    renderer, scene, camera, controls,
    // окружение для персонажа: его собственная группа вместо общей сцены
    makeContext(root, getActor){
      return {scene: root, camera, scrollFloor: dz => floorApi.scrollFloor(dz), shadowAt: (o, s) => floorApi.shadowAt(o, s),
              refocus: () => { const a = getActor(); if (a && a === cur) focus(a, false); }};
    },
    setActor,
    get actor(){ return cur; },
    setSlow(on){ slow = on; },
    setInsets(top, bottom){
      if (Math.abs(top - insT) < 2 && Math.abs(bottom - insB) < 2) return;
      insT = top; insB = bottom; resize();
    },
    setSpin(on){ spin = on; },
    onError(fn){ onError = fn; },
    start(){ if (running) return; running = true; clock.getDelta(); resize(); raf = requestAnimationFrame(tick); },
    stop(){ running = false; if (raf) cancelAnimationFrame(raf); raf = 0; },
    resize,
  };
}
