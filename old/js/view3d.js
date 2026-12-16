import * as THREE from '../../vendor/three.module.js';
import { COLORS, makeLayout, deskPos, spotFor, Mover, shortName } from './layout.js';

const SHIRTS = [0xe0736a, 0x6aa6e0, 0xb58be0, 0xe0b46a, 0x6ae0c4, 0xe06ab0];
const L = makeLayout(false);          // 3D always uses the wide layout (x = x, z = y)
const mat = (c, extra) => new THREE.MeshLambertMaterial({ color: c, flatShading: true, ...extra });
const box = (w, h, d, c, x, y, z, parent) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(c)); m.position.set(x, y, z); parent && parent.add(m); return m; };

export function create3D(container, api) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x1b1f27);
  const cv = renderer.domElement;
  cv.style.cssText = 'width:100%;height:100%;display:block;touch-action:none';
  container.appendChild(cv);
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8070, 1.5));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(60, 120, 40); scene.add(sun);   // no shadow maps
  const camera = new THREE.PerspectiveCamera(45, 1, 1, 800);
  const target = new THREE.Vector3(L.W / 2, 0, L.H / 2);
  const orbit = { theta: 0.35, phi: 0.95, r: 150 };

  // ---- room ----
  box(L.W, 1, L.H, 0xd9cfbd, L.W / 2, -0.5, L.H / 2, scene);
  box(L.W - 4, 0.1, 8, 0xc9bfab, L.W / 2, 0.05, L.corridor, scene);
  box(L.W, 14, 1.5, 0xb9ad98, L.W / 2, 7, -0.7, scene);
  box(1.5, 14, L.H, 0xb9ad98, -0.7, 7, L.H / 2, scene);
  const screens = [];
  for (let i = 0; i < 12; i++) {
    const d = deskPos(L, i);
    box(18, 0.8, 10, 0x9b7653, d.x, 5.6, d.y, scene);
    [[-8, -4], [8, -4], [-8, 4], [8, 4]].forEach(([dx, dz]) => box(0.8, 5.4, 0.8, 0x6b5640, d.x + dx, 2.7, d.y + dz, scene));
    box(8, 0.4, 5, 0x444b57, d.x, 6.2, d.y + 0.5, scene);
    const sc = new THREE.Mesh(new THREE.BoxGeometry(7.4, 4.4, 0.3), mat(0x222831, { emissive: 0x000000 }));
    sc.position.set(d.x, 8.4, d.y - 2); sc.rotation.x = -0.15; scene.add(sc); screens.push(sc);
    box(4.2, 0.8, 4.2, 0x6b5640, d.x, 3.2, d.y + 9, scene);      // chair seat
    box(4.2, 4, 0.8, 0x6b5640, d.x, 5.2, d.y + 11, scene);       // chair back
  }
  box(L.cols * 11 + 8, 0.2, L.areaRows * 9 + 14, 0xbfa98a, L.coffeeX + (L.ca * 11 + 8) / 2, 0.1, L.areaTop + (L.areaRows * 9 + 14) / 2, scene);
  box(L.cols * 11 + 8, 0.2, L.areaRows * 9 + 14, 0x8aa6c9, L.loungeX + (L.ca * 11 + 8) / 2, 0.1, L.areaTop + (L.areaRows * 9 + 14) / 2, scene);
  for (let i = 0; i < 12; i++) { const sp = spotFor(L, i, 'done'); box(4.4, 1.6, 4.4, 0x4c6a95, sp.x, 0.8, sp.y, scene); }
  box(14, 5, 4, 0x5a4a3a, L.coffeeX + 34, 2.5, L.areaTop + 2.5, scene);          // coffee counter
  box(4, 3, 3, 0xc4522f, L.coffeeX + 36, 6.5, L.areaTop + 2.5, scene);           // machine
  box(24, 4, 4, 0x4c6a95, L.loungeX + 33, 2, L.areaTop + 2.5, scene);            // sofa
  box(24, 8, 1.5, 0x4c6a95, L.loungeX + 33, 6, L.areaTop + 0.5, scene);
  box(5, 6, 5, 0x4f8f4f, L.W - 6, 3, L.H - 6, scene);                              // plant

  // ---- characters ----
  const chars = new Map();
  function labelSprite(text) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d'); g.fillStyle = 'rgba(20,24,32,0.8)'; g.beginPath(); g.roundRect(4, 8, 248, 48, 14); g.fill();
    g.fillStyle = '#fff'; g.font = 'bold 34px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 128, 33);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
    sp.scale.set(10, 2.5, 1); sp.renderOrder = 5; return sp;
  }
  function makeChar(a, i) {
    const g = new THREE.Group(); g.userData.id = a.id;
    const body = new THREE.Group(); g.add(body);
    const sh = SHIRTS[i % SHIRTS.length];
    box(3, 3.6, 2, sh, 0, 5.4, 0, body);
    const head = box(2.4, 2.4, 2.4, 0xf0cfa8, 0, 8.4, 0, body);
    box(2.5, 0.8, 2.5, 0x3a2f28, 0, 9.7, -0.1, body);
    const mkLimb = (w, len, color, x, y) => { const p = new THREE.Group(); p.position.set(x, y, 0); const m = box(w, len, w, color, 0, -len / 2, 0, p); body.add(p); return p; };
    const legL = mkLimb(1.3, 3.6, 0x3a3f4a, -0.8, 3.6), legR = mkLimb(1.3, 3.6, 0x3a3f4a, 0.8, 3.6);
    const armL = mkLimb(1, 3.4, sh, -2.1, 6.9), armR = mkLimb(1, 3.4, sh, 2.1, 6.9);
    const cup = box(0.9, 1, 0.9, 0xffffff, 0, -3.5, 0.6, armR);
    const marker = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0x9aa0a8 }));
    g.add(marker);
    const lab = labelSprite(shortName(a.name)); lab.position.y = 14; g.add(lab);
    const ring = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.2, 20), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.3; ring.visible = false; g.add(ring);
    scene.add(g);
    return { g, body, legL, legR, armL, armR, cup, marker, ring, mover: null, i };
  }
  let agents = [];
  function setAgents(list) {
    agents = list.slice(0, 12); list = agents; // only 12 desks
    list.forEach((a, i) => {
      let c = chars.get(a.id); const sp = spotFor(L, i, a.status);
      if (!c) { c = makeChar(a, i); c.mover = new Mover(L, sp); chars.set(a.id, c); } else c.mover.go(sp);
      c.marker.material.color.set(COLORS[a.status] || COLORS.idle);
    });
  }

  function pose(a, c, t, dt) {
    const m = c.mover; m.update(dt);
    const p = m.walking ? 'walk' : m.spot.pose, ph = t * 10 + c.i;
    c.g.position.set(m.x, 0, m.y);
    c.g.rotation.y = Math.atan2(m.dir[0], m.dir[1]);
    let by = 0, lx = 0, alx = 0, arz = 0, alz = 0;
    if (p === 'walk') { by = Math.abs(Math.sin(ph)) * 0.4; lx = Math.sin(ph) * 0.7; alx = -lx; }
    else if (p === 'sit') { by = 0; lx = -Math.PI / 2; alx = -1.2 + Math.sin(t * 14 + c.i) * 0.15; }
    else if (p === 'lounge') { by = -2; lx = -Math.PI / 2; alx = 0.3; }
    else if (p === 'wait') { arz = 2.9 + Math.sin(t * 8 + c.i) * 0.25; }
    else if (p === 'idle') { alx = -1.1; }
    c.body.position.y = by;
    c.legL.rotation.x = lx; c.legR.rotation.x = p === 'walk' ? -lx : lx;
    c.armL.rotation.x = p === 'sit' ? -1.2 + Math.cos(t * 17 + c.i) * 0.15 : alx; c.armL.rotation.z = 0;
    c.armR.rotation.x = p === 'walk' ? -alx : (p === 'sit' ? alx : alx); c.armR.rotation.z = arz;
    c.cup.visible = p === 'idle';
    const w = a.status === 'waiting';
    c.marker.scale.setScalar(w ? 1.5 : 1);
    c.marker.position.set(0, 12 + (w ? Math.abs(Math.sin(t * 5)) * 1.5 : 0), 0);
    c.ring.visible = a.id === api.getSelected();
  }

  // ---- orbit (drag = rotate, pinch/wheel = zoom, tap = pick) ----
  const ptrs = new Map(); let moved = 0, pinch = 0;
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; pinch = 0; });
  cv.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (ptrs.size === 1) { orbit.theta -= dx * 0.008; orbit.phi = Math.min(1.45, Math.max(0.25, orbit.phi - dy * 0.006)); }
    else if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom(pinch / d); pinch = d; }
  });
  const up = (e) => {
    if (ptrs.has(e.pointerId) && ptrs.size === 1 && moved < 8 && e.type === 'pointerup') pick(e);
    ptrs.delete(e.pointerId); pinch = 0;
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', (e) => { e.preventDefault(); zoom(e.deltaY > 0 ? 1.1 : 0.9); }, { passive: false });
  const zoom = (f) => { orbit.r = Math.min(360, Math.max(40, orbit.r * f)); };
  const ray = new THREE.Raycaster();
  function pick(e) {
    const r = cv.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hits = ray.intersectObjects([...chars.values()].map((c) => c.body), true);
    let id = null;
    if (hits.length) { let o = hits[0].object; while (o && !o.userData.id) o = o.parent; id = o && o.userData.id; }
    api.onPick(id || null);
  }

  let running = false, last = 0, t = 0;
  function resize() {
    const r = container.getBoundingClientRect(); if (!r.width || !r.height) return;
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / r.height;
    const base = camera.aspect < 0.9 ? 290 : (camera.aspect < 1.4 ? 170 : 150);
    if (!orbit.manual) orbit.r = base;
    camera.updateProjectionMatrix();
  }
  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; t += dt;
    agents.forEach((a, i) => { const c = chars.get(a.id); if (c) pose(a, c, t, dt); });
    agents.forEach((a, i) => {
      const lit = a.status === 'working' && chars.get(a.id)?.mover.seated;
      const sc = screens[i]; if (!sc) return;
      sc.material.color.set(lit ? 0x34d17a : 0x222831);
      sc.material.emissive.set(lit ? 0x1a8a4a : 0x000000);
    });
    camera.position.set(target.x + orbit.r * Math.sin(orbit.phi) * Math.sin(orbit.theta), target.y + orbit.r * Math.cos(orbit.phi), target.z + orbit.r * Math.sin(orbit.phi) * Math.cos(orbit.theta));
    camera.lookAt(target);
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  }
  new ResizeObserver(resize).observe(container);
  cv.addEventListener('wheel', () => { orbit.manual = true; }, { passive: true });

  return {
    setAgents,
    show() { cv.style.display = 'block'; resize(); agents.forEach((a, i) => chars.get(a.id)?.mover.snap(L, spotFor(L, i, a.status))); running = true; last = performance.now(); requestAnimationFrame(frame); },
    hide() { running = false; cv.style.display = 'none'; },
    resize
  };
}
