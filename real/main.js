// Picture, camera window (slide / zoom), light, loading order and the frame loop.
import S from './settings.js';
import { createFeed, isBusy } from './data.js';
import { createCard, createTags } from './ui.js';
import { createView } from './view.js';

const query = new URLSearchParams(location.search);
const capture = query.has('capture');
const BASE = 'data/';
const stage = document.getElementById('stage'), canvas = document.getElementById('c'), poster = document.getElementById('poster'), hint = document.getElementById('hint');
const card = document.getElementById('card'), home = document.getElementById('home');

// ---------------------------------------------------------------- time of day (the viewer's clock, or ?time=HH:MM)
function hourNow() {
  const m = /^(\d{1,2}):(\d{2})$/.exec(query.get('time') || '');
  if (m) return +m[1] + m[2] / 60;
  const d = new Date(); return d.getHours() + d.getMinutes() / 60;
}
const dayAt = (h) => Math.min(1, Math.max(0, Math.min(h - 5.5, 19 - h) / 1.5));
let dayTarget = dayAt(hourNow()), day = dayTarget;
poster.src = `${BASE}bg_${day > 0.5 ? 'day' : 'night'}_small.jpg`;

// ---------------------------------------------------------------- the window into the wide picture
const cfg = await fetch(BASE + 'scene.json').then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
  .catch(() => ({ missing: true, camera: { w: 3120, h: 1700 } }));
if (cfg.missing) {
  const note = document.getElementById('note');
  note.hidden = false; note.textContent = 'The office could not load. The list still works. Reload to try again.';
}
const MW = cfg.camera.w, MH = cfg.camera.h;
let view = null;
let three = null, feedState = null;
const ui = createCard((key) => three?.focus(key), () => feed.setDemo(!feed.state.demo), () => view.toggleCard());
const wholeButton = document.getElementById('whole');
view = createView({ stage, card, button: wholeButton, ui, MW, MH });
const clampView = view.clamp;
function placePoster() {
  Object.assign(poster.style, { width: view.rect.w + 'px', height: view.rect.h + 'px', transform: `translate(${view.rect.x}px,${view.rect.y}px)` });
}
clampView(); placePoster();

// ---------------------------------------------------------------- data and card work even without 3D
const feed = createFeed(S.dataUrl, S.pollSeconds, (state) => { feedState = state; ui.render(state); three?.people(state.agents); }, S.staleHours);
if (query.has('demo')) feed.setDemo(true);

// ---------------------------------------------------------------- slide, zoom, hint
const pointers = new Map();
let velocity = { x: 0, y: 0 }, moved = 0, pinch = 0;
const touched = () => { view.tween = null; hint.classList.add('off'); };
const spread = () => { const [a, b] = [...pointers.values()]; return { d: Math.hypot(a[0] - b[0], a[1] - b[1]), x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 }; };
const ui_ = (e) => e.target.closest('#card, #whole, #home');
stage.addEventListener('pointerdown', (e) => {
  if (ui_(e)) return;
  pointers.set(e.pointerId, [e.clientX, e.clientY]); velocity = { x: 0, y: 0 }; moved = 0;
  if (pointers.size === 2) { pinch = spread(); moved = 100; }
});
addEventListener('pointermove', (e) => {
  const p = pointers.get(e.pointerId); if (!p) return;
  const dx = e.clientX - p[0], dy = e.clientY - p[1];
  pointers.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
  touched();
  if (pointers.size === 2) {
    const now = spread();
    view.zoomAt(now.d / (pinch.d || now.d), now.x, now.y);
    view.cx -= (now.x - pinch.x) / view.scale; view.cy -= (now.y - pinch.y) / view.scale;
    pinch = now;
  } else {
    view.cx -= dx / view.scale; view.cy -= dy / view.scale;
    velocity = { x: -dx / view.scale, y: -dy / view.scale };
  }
  clampView();
});
const release = (e) => {
  if (!pointers.has(e.pointerId)) return;
  const pinched = pointers.size === 2;
  pointers.delete(e.pointerId);
  // almost all the way out: finish the movement
  if (pinched && view.u < S.snapWhole) view.tween = { u: 0 };
  if (moved < 8 && e.type === 'pointerup') { velocity = { x: 0, y: 0 }; three?.tap(e.clientX, e.clientY); }
};
addEventListener('pointerup', release); addEventListener('pointercancel', release);
stage.addEventListener('wheel', (e) => {
  if (ui_(e)) return;
  e.preventDefault(); touched();
  if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) { view.cx += (e.deltaX || e.deltaY) / view.scale; clampView(); }
  else view.zoomAt(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : S.wheelZoom) * (e.deltaMode === 1 ? 30 : 1)), e.clientX, e.clientY);
}, { passive: false });
addEventListener('keydown', (e) => {
  const step = { ArrowLeft: [-120, 0], ArrowRight: [120, 0], ArrowUp: [0, -100], ArrowDown: [0, 100] }[e.key];
  if (step) { view.cx += step[0]; view.cy += step[1]; touched(); clampView(); }
  if (e.key === '-' || e.key === '+' || e.key === '=') { touched(); view.zoomAt(e.key === '-' ? 0.8 : 1.25, view.W / 2, view.H / 2); }
});
wholeButton.onclick = () => { touched(); velocity = { x: 0, y: 0 }; view.toggleWhole(); };
if (matchMedia('(pointer: coarse)').matches) { hint.hidden = false; setTimeout(() => hint.classList.add('off'), 6000); }

// ---------------------------------------------------------------- 3D
async function start3D() {
  if (query.has('nowebgl')) throw new Error('WebGL switched off for a test');
  if (cfg.missing) throw new Error('scene.json did not load');
  const THREE = await import('three');
  const { HDRLoader } = await import('three/addons/loaders/HDRLoader.js');
  const { createPeople } = await import('./people.js');
  const { createNav } = await import('./nav.js');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, S.maxPixelRatio));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); canvas.style.display = 'none'; poster.style.display = ''; placePoster(); });
  canvas.addEventListener('webglcontextrestored', () => location.reload());

  const scene = new THREE.Scene();
  const vfov = 2 * Math.atan(MH / 2 / cfg.camera.focal) * 180 / Math.PI;
  const VW = 2 * cfg.camera.px;
  const camera = new THREE.PerspectiveCamera(vfov, VW / MH, 2, 60);
  camera.position.fromArray(cfg.camera.pos);
  camera.lookAt(new THREE.Vector3().fromArray(cfg.camera.target));
  camera.updateMatrixWorld();
  const full = camera.clone(); full.updateMatrixWorld();          // no window: gives positions in the whole picture

  const loader = new THREE.TextureLoader();
  const picture = (tex) => { tex.colorSpace = THREE.NoColorSpace; tex.anisotropy = 4; return tex; };
  const bg = {};
  const loadBg = (mode) => bg[mode] ||= loader.loadAsync(`${BASE}bg_${mode}.jpg`).then((t) => { bg[mode + 'Tex'] = picture(t); });
  const lightTex = {}, env = {};
  let lightRef = { day: 0.5, night: 0.3 };
  const loadLight = (mode) => lightTex[mode + 'P'] ||= Promise.all([
    loader.loadAsync(`${BASE}light_${mode}.png`).then((t) => {
      t.colorSpace = THREE.NoColorSpace; lightTex[mode] = t;
      const c = document.createElement('canvas'); c.width = c.height = 32;
      const g = c.getContext('2d'); g.drawImage(t.image, 0, 0, 32, 32);
      const px = g.getImageData(0, 0, 32, 32).data; let sum = 0;
      for (let i = 0; i < px.length; i += 4) sum += (px[i] + px[i + 1] + px[i + 2]) / 765;
      lightRef[mode] = sum / (px.length / 4);
    }),
    new HDRLoader().loadAsync(`${BASE}env_${mode}.hdr`).then((t) => { t.mapping = THREE.EquirectangularReflectionMapping; env[mode] = t; }),
  ]);

  const first = day > 0.5 ? 'day' : 'night';
  const depth = await loader.loadAsync(BASE + 'depth.png');
  depth.colorSpace = THREE.NoColorSpace; depth.minFilter = depth.magFilter = THREE.NearestFilter; depth.generateMipmaps = false;
  await Promise.all([loadBg(first), loadLight(first)]);

  // shared by every material that has to hide behind furniture and take the room's light
  const lm = cfg.lightmap;
  const U = {
    uDepth: { value: depth }, uRect: { value: new THREE.Vector4(0, 0, 1, 1) }, uRes: { value: new THREE.Vector2(1, 1) },
    uTexel: { value: new THREE.Vector2(S.occlusionSoft / MW, S.occlusionSoft / MH) },
    uRange: { value: new THREE.Vector3(cfg.depth.near, cfg.depth.far, S.occlusionBias) },
    uLm0: { value: null }, uLm1: { value: null }, uLmMix: { value: 0 }, uLmRef: { value: new THREE.Vector2(1, 1) },
    uLmRect: { value: new THREE.Vector4(lm.x0, lm.z0, lm.x1 - lm.x0, lm.z1 - lm.z0) },
  };
  const OCCLUDE = `
    uniform sampler2D uDepth; uniform vec4 uRect; uniform vec2 uRes, uTexel; uniform vec3 uRange;
    float sceneDepth(vec2 uv){ vec3 d = texture2D(uDepth, uv).rgb; return uRange.x + (uRange.y - uRange.x) * (d.r * 65280.0 + d.g * 255.0) / 65535.0; }
    float visibility(){
      vec2 uv = uRect.xy + gl_FragCoord.xy / uRes * uRect.zw;
      float z = 1.0 / gl_FragCoord.w - uRange.z, v = 0.0;
      v += step(z, sceneDepth(uv + uTexel * vec2( 0.3,  1.0))) + step(z, sceneDepth(uv + uTexel * vec2( 1.0, -0.3)));
      v += step(z, sceneDepth(uv + uTexel * vec2(-0.3, -1.0))) + step(z, sceneDepth(uv + uTexel * vec2(-1.0,  0.3)));
      return v * 0.25;
    }`;
  const LIGHTMAP = `
    uniform sampler2D uLm0, uLm1; uniform float uLmMix; uniform vec2 uLmRef; uniform vec4 uLmRect; varying vec3 vRoom;
    vec3 roomLight(){
      vec2 uv = vec2((vRoom.x - uLmRect.x) / uLmRect.z, 1.0 - (vRoom.z - uLmRect.y) / uLmRect.w);
      vec3 a = texture2D(uLm0, uv).rgb / uLmRef.x, b = texture2D(uLm1, uv).rgb / uLmRef.y;
      vec3 c = mix(a, b, uLmMix);
      float l = max(dot(c, vec3(0.3, 0.55, 0.15)), 0.001);
      float f = clamp(mix(1.0, l, ${S.lightMapStrength.toFixed(2)}), ${S.lightMin.toFixed(2)}, ${S.lightMax.toFixed(2)});
      return f * mix(vec3(1.0), c / l, 0.35);
    }`;
  function patch(material, { spec = 1, lit = material.isMeshStandardMaterial === true, soft = true } = {}) {
    if (!material.transparent && soft) material.alphaToCoverage = true;
    material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      let f = sh.fragmentShader.replace('void main() {', OCCLUDE + (lit ? LIGHTMAP : '') + '\nvoid main() {\n float vis = visibility(); if (vis < 0.01) discard;');
      if (lit) {
        sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vRoom;\nvoid main() {')
          .replace('#include <project_vertex>', '#include <project_vertex>\n vRoom = (modelMatrix * vec4(transformed, 1.0)).xyz;');
        f = f.replace('#include <opaque_fragment>', 'outgoingLight *= roomLight();\n#include <opaque_fragment>');
        // less shine than a standard material: dark hair and cloth must stay dark
        if (spec !== 1) f = f.replace('#include <aomap_fragment>', `#include <aomap_fragment>\n reflectedLight.directSpecular *= ${spec.toFixed(3)}; reflectedLight.indirectSpecular *= ${spec.toFixed(3)};`);
      }
      const end = f.lastIndexOf('}');
      sh.fragmentShader = f.slice(0, end) + ' gl_FragColor.a *= vis;\n}';
    };
    material.customProgramCacheKey = () => `office-${lit}-${spec}-${material.transparent}`;
    return material;
  }

  // ------------------------------------------------ background picture (day and night cross-fade)
  const B = { map0: { value: bg[first + 'Tex'] }, map1: { value: bg[first + 'Tex'] }, mixv: { value: 0 }, uRect: U.uRect };
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: B, depthTest: false, depthWrite: false,
    vertexShader: 'uniform vec4 uRect; varying vec2 vUv; void main(){ vUv = uRect.xy + uv * uRect.zw; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D map0, map1; uniform float mixv; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(map0, vUv), texture2D(map1, vUv), mixv); }',
  }));
  backdrop.frustumCulled = false; backdrop.renderOrder = -10; scene.add(backdrop);

  // ------------------------------------------------ light, shadows
  const sunDir = new THREE.Vector3().fromArray(cfg.sun).normalize();
  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.position.copy(sunDir).multiplyScalar(16);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(S.shadowMapSize);
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 12, bottom: -12, near: 2, far: 34 });
  sun.shadow.radius = 4; sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun);
  const floorMat = patch(new THREE.ShadowMaterial({ opacity: 0.3, depthWrite: false }), { lit: false, soft: false });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(22, 20), floorMat);
  floor.rotation.x = -Math.PI / 2; floor.position.y = 0.022; floor.receiveShadow = true; scene.add(floor);
  // soft dark spots under feet and seats, all in one draw call
  const spot = document.createElement('canvas'); spot.width = spot.height = 64;
  { const g = spot.getContext('2d'), grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(0,0,0,1)'); grad.addColorStop(0.45, 'rgba(0,0,0,.6)'); grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad; g.fillRect(0, 0, 64, 64); }
  const SPOTS = 96;
  const spotMat = patch(new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(spot), transparent: true, depthWrite: false, toneMapped: false }), { lit: false, soft: false });
  const prevCompile = spotMat.onBeforeCompile;
  spotMat.onBeforeCompile = (sh) => {
    prevCompile(sh);
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float aAlpha; varying float vA;\nvoid main() {\n vA = aAlpha;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vA;\nvoid main() {').replace('gl_FragColor.a *= vis;', 'gl_FragColor.a *= vis * vA;');
  };
  const alphas = new THREE.InstancedBufferAttribute(new Float32Array(SPOTS), 1);
  const spotGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); spotGeo.setAttribute('aAlpha', alphas);
  const spots = new THREE.InstancedMesh(spotGeo, spotMat, SPOTS); spots.frustumCulled = false; spots.renderOrder = 2; scene.add(spots);
  const m = new THREE.Matrix4(), v = new THREE.Vector3(), v2 = new THREE.Vector3();

  const nav = createNav(cfg.nav, S.walkerRadius);
  const probe = new THREE.Vector3();
  function inPicture(x, z, headHeight) {
    const m_ = S.safeEdge;
    const at = (y) => { probe.set(x, y, z).project(full); return [(probe.x + 1) / 2 * VW, (1 - probe.y) / 2 * MH]; };
    const [hx, hy] = at(headHeight), [, fy] = at(0);
    return hx > m_.side && hx < MW - m_.side && hy > m_.top && hy < m_.lowestHead && fy < MH - 10;
  }
  const toCam = new THREE.Vector3().subVectors(camera.position, new THREE.Vector3().fromArray(cfg.camera.target));
  const folk = await createPeople({ scene, data: cfg, nav, base: BASE, patch, cameraYaw: Math.atan2(toCam.x, toCam.z), inPicture });
  const tags = createTags();

  function setLights() {
    const d = day, mode = d > 0.5 ? 'day' : 'night';
    const other = d >= 0.999 ? null : d <= 0.001 ? null : true;
    if (other || !bg[mode + 'Tex'] || !lightTex[mode]) { loadBg('day'); loadBg('night'); loadLight('day'); loadLight('night'); }
    const have = (m_) => bg[m_ + 'Tex'] && lightTex[m_] && env[m_];
    const a = have('day') ? 'day' : 'night', b = have('night') ? 'night' : 'day';
    const k = a === b ? 0 : 1 - d;
    B.map0.value = bg[a + 'Tex']; B.map1.value = bg[b + 'Tex']; B.mixv.value = k;
    U.uLm0.value = lightTex[a]; U.uLm1.value = lightTex[b]; U.uLmMix.value = k; U.uLmRef.value.set(lightRef[a], lightRef[b]);
    const lerp = (x, y) => x + (y - x) * (1 - d);
    scene.environment = env[have(mode) ? mode : a];
    scene.environmentIntensity = lerp(S.day.env, S.night.env);
    renderer.toneMappingExposure = lerp(S.day.exposure, S.night.exposure);
    sun.intensity = lerp(S.day.sun, S.night.sun);
    sun.color.set(S.night.sunColor).lerp(new THREE.Color(S.day.sunColor), d);
    floorMat.opacity = lerp(S.day.shadow, S.night.shadow);
  }

  // around the picture, when the whole office is shown: the same picture, very soft and dark
  const soft = {};
  const loadSoft = (mode) => soft[mode] ||= loader.loadAsync(`${BASE}bg_${mode}_small.jpg`).then((t) => {
    const c = document.createElement('canvas'); c.width = 40; c.height = 22;
    const g = c.getContext('2d'); g.drawImage(t.image, 0, 0, 40, 22); t.dispose();
    soft[mode + 'Tex'] = new THREE.CanvasTexture(c);
    soft[mode + 'Tex'].colorSpace = THREE.NoColorSpace; soft[mode + 'Tex'].generateMipmaps = false; soft[mode + 'Tex'].minFilter = THREE.LinearFilter;
  });
  await loadSoft(first);
  const A = { map0: { value: soft[first + 'Tex'] }, map1: { value: soft[first + 'Tex'] }, mixv: B.mixv, aspect: { value: 1 }, dim: { value: S.surroundBrightness } };
  const around = new THREE.Scene(), flatCam = new THREE.Camera();
  const aroundQuad = new THREE.Mesh(backdrop.geometry, new THREE.ShaderMaterial({
    uniforms: A, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D map0, map1; uniform float mixv, aspect, dim; varying vec2 vUv;
      vec3 at(vec2 p){ return mix(texture2D(map0, p).rgb, texture2D(map1, p).rgb, mixv); }
      void main(){
        float pic = ${(MW / MH).toFixed(3)};
        vec2 p = (vUv - 0.5) * (aspect > pic ? vec2(1.0, pic / aspect) : vec2(aspect / pic, 1.0)) * 0.9 + 0.5, d = vec2(0.045, 0.08);
        vec3 c = at(p) * 0.2 + (at(p + d) + at(p - d) + at(p + vec2(d.x, -d.y)) + at(p - vec2(d.x, -d.y))) * 0.2;
        gl_FragColor = vec4(mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))), 0.25) * dim * (1.0 - 0.5 * length(vUv - 0.5)), 1.0);
      }`,
  }));
  aroundQuad.frustumCulled = false; around.add(aroundQuad);
  renderer.autoClear = false;

  function draw() {
    const { W, H, rect } = view;
    const x = Math.max(0, rect.x), y = Math.max(0, rect.y), x1 = Math.min(W, rect.x + rect.w), y1 = Math.min(H, rect.y + rect.h);
    const covered = x <= 0.5 && y <= 0.5 && x1 >= W - 0.5 && y1 >= H - 0.5;
    renderer.setScissorTest(false);
    if (!covered) {
      loadSoft('day'); loadSoft('night');
      const mode = day > 0.5 ? 'day' : 'night', have = (n) => soft[n + 'Tex'];
      A.map0.value = have('day') || have(mode) || soft[first + 'Tex']; A.map1.value = have('night') || A.map0.value;
      A.aspect.value = W / H;
      renderer.render(around, flatCam);
      renderer.setScissor(x, H - y1, x1 - x, y1 - y); renderer.setScissorTest(true);
    }
    renderer.clearDepth();
    renderer.render(scene, camera);
  }

  function resize() {
    clampView();
    renderer.setSize(view.W, view.H, false);
    renderer.getDrawingBufferSize(U.uRes.value);
  }
  addEventListener('resize', () => { resize(); if (!capture) frame(0); });
  resize();

  const project = (cam, p, W, H) => { v.copy(p).project(cam); return [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; };
  const personPoint = (p) => project(full, new THREE.Vector3(p.pos.x, 1.0, p.pos.z), VW, MH);

  const goTo = view.goTo;
  let focusKey = null;
  function focus(key) {
    const p = folk.people.get(key);
    if (!p) return;
    focusKey = key; const [x, y] = personPoint(p);
    hint.classList.add('off');
    goTo(x, y + view.H / view.sNear * 0.08);
  }
  // first view: where people are working or waiting, else the coffee area
  function openingView() {
    const all = [...folk.people.values()];
    const busy = all.filter((p) => isBusy(p.session));
    const list = busy.length ? busy : all.filter((p) => p.goal.seat.kind === 'cafe' || p.goal.seat.kind === 'stand');
    if (!list.length) return;
    const pts = list.map(personPoint);
    let best = null;
    for (const [x] of pts) {
      const inView = pts.filter((q) => Math.abs(q[0] - x) < view.w * 0.8);
      for (const c of [x, ...inView.map((q) => (q[0] + x) / 2)]) {
        const near = pts.filter((q) => Math.abs(q[0] - c) < view.w * 0.42);
        const spread = near.reduce((s, q) => s + Math.abs(q[0] - c), 0);
        if (!best || near.length > best.n || (near.length === best.n && spread < best.spread)) best = { n: near.length, spread, x: c, y: near.reduce((s, q) => s + q[1], 0) / near.length };
      }
    }
    goTo(best.x, best.y + view.h * 0.05, true);
  }

  let opened = false;
  const people = (agents) => folk.update(agents).then(() => { if (!opened && folk.people.size) { opened = true; openingView(); } });
  const tap = (x, y) => {
    const tagged = tags.hit(x, y);
    if (tagged) return focus(tagged);
    const reach = Math.max(S.tapReach, 70 * Math.min(1, view.scale / view.sNear));
    let hit = null;
    for (const p of folk.people.values()) {
      if (!p.visible) continue;
      const [sx, sy] = project(camera, new THREE.Vector3(p.pos.x, p.sitting ? 0.75 : 1.0, p.pos.z), view.W, view.H);
      const d = Math.hypot((x - sx) * 1.6, y - sy);
      if (d < reach && (!hit || d < hit.d)) hit = { d, key: p.key };
    }
    if (hit) focus(hit.key);
  };

  // ------------------------------------------------ frame
  let clock = 0, frames = 0, fpsT = performance.now(), dayCheck = 0;
  const fpsBox = document.getElementById('fps'); fpsBox.hidden = !query.has('fps');
  function frame(dt) {
    clock += dt;
    if ((dayCheck += dt) > 20) { dayCheck = 0; dayTarget = dayAt(hourNow()); }
    day += Math.sign(dayTarget - day) * Math.min(Math.abs(dayTarget - day), dt / 4);
    // slide and zoom
    if (view.tween) view.step(dt);
    else if (!pointers.size && (Math.abs(velocity.x) > 0.3 || Math.abs(velocity.y) > 0.3)) {
      view.cx += velocity.x * dt * 60; view.cy += velocity.y * dt * 60;
      const f = Math.pow(0.9, dt * 60); velocity.x *= f; velocity.y *= f; clampView();
    } else clampView();                 // the card's own height may have changed
    const x0 = view.cx - view.w / 2, y0 = view.cy - view.h / 2;
    camera.setViewOffset(VW, MH, x0, y0, view.w, view.h);
    U.uRect.value.set(x0 / MW, 1 - (y0 + view.h) / MH, view.w / MW, view.h / MH);
    // edges behind furniture stay smooth when one screen pixel covers several picture pixels
    const soften = Math.max(S.occlusionSoft, 0.7 / (view.scale * renderer.getPixelRatio()));
    U.uTexel.value.set(soften / MW, soften / MH);
    // whole office: everyone is on screen but tiny, so move them and their shadows less often
    const small = view.u < S.smallBelow;
    renderer.shadowMap.autoUpdate = !small;
    if (small && frames % S.farShadowEvery === 0) renderer.shadowMap.needsUpdate = true;
    setLights();

    const list = [...folk.people.values()];
    for (const p of list) p.advance(dt, list, clock);
    const items = []; let n = 0;
    const cardBox = card.getBoundingClientRect();
    for (const p of list) {
      const [sx, sy] = project(camera, new THREE.Vector3(p.pos.x, 0.9, p.pos.z), view.W, view.H);
      const near = sx > -80 && sx < view.W + 80 && sy > -110 && sy < view.H + 110;
      p.show(near);
      if (!near) continue;
      // people standing about are updated less often
      p.acc += dt;
      const calm = p.step?.type === 'rest' && !p.hand && !(p.sitting?.kind === 'desk' && p.session.status === 'working');
      const every = small && !p.walking && (calm || p.step?.type === 'rest') ? 1 / S.farUpdateHz : calm ? 1 / S.idleUpdateHz : 0;
      if (p.acc >= every || capture) { p.pose(p.acc, clock); p.acc = 0; }
      // shadows under the person
      const put = (x, z, [r, strength], scale = 1) => { if (n >= SPOTS) return; m.makeScale(r * 2, 1, r * 2).setPosition(x, 0.024 + n * 1e-5, z); spots.setMatrixAt(n, m); alphas.array[n++] = strength * scale; };
      for (const side of ['L', 'R']) { p.bone(side + '_Toe0', v); const h = v.y; p.bone(side + '_Foot', v2); put((v.x + v2.x) / 2, (v.z + v2.z) / 2, S.contactFoot, Math.max(0, 1 - Math.max(0, h - 0.06) * 5)); }
      p.bone('Pelvis', v);
      put(v.x, v.z, S.contactBody, p.sitting ? 1 : 0.55);
      // name tag
      p.bone('Head', v); v.y += S.tagLift; if (p.hand) { p.bone('R_Hand', v2); v.y = Math.max(v.y, v2.y + 0.16); }
      const [tx, ty] = project(camera, v, view.W, view.H);
      const pad = small ? 4 : 60;
      const underCard = tx + pad > cardBox.left && tx - pad < cardBox.right && ty + (small ? 4 : 20) > cardBox.top && ty < cardBox.bottom;
      if (tx > 0 && tx < view.W && ty > 0 && ty < view.H && !underCard) items.push({ key: p.key, session: p.session, x: tx, y: ty });
    }
    spots.count = n; spots.instanceMatrix.needsUpdate = true; alphas.needsUpdate = true;
    // tags stay inside the picture
    const r = view.rect, wide = cardBox.width > view.W * 0.7;
    const blocked = wide ? [] : [cardBox];
    blocked.push(home.getBoundingClientRect());
    if (!hint.hidden && +getComputedStyle(hint).opacity > 0.05) blocked.push(hint.getBoundingClientRect());
    tags.layout(items, { left: Math.max(0, r.x), top: Math.max(0, r.y), right: Math.min(view.W, r.x + r.w), bottom: Math.min(view.H, r.y + r.h, wide ? cardBox.top : view.H) }, small, blocked);
    draw();

    frames++;
    const now = performance.now();
    if (now - fpsT > 1000 && !fpsBox.hidden) {
      fpsBox.textContent = `${(frames * 1000 / (now - fpsT)).toFixed(0)} fps\n${renderer.info.render.calls} draws\n${(renderer.info.render.triangles / 1000).toFixed(0)}k tris\n${list.filter((p) => p.visible).length}/${list.length} people\n${canvas.width}x${canvas.height}`;
      frames = 0; fpsT = now;
    }
  }
  const api = { people, focus, tap };
  three = api;
  if (feedState) await people(feedState.agents);
  frame(0);
  poster.style.display = 'none';

  const V = new THREE.Vector3();
  window.office = {
    ready: true, view, folk, frame, goTo, tags, poll: () => feed.poll(), nav, focus,
    skip: (seconds, draw = true) => { for (let t = 0; t < seconds; t += 1 / 30) { const l = [...folk.people.values()]; clock += 1 / 30; for (const p of l) { p.advance(1 / 30, l, clock); p.pose(1 / 30, clock); } } if (draw) frame(0); },
    snapshot: () => [...folk.people.values()].map((p) => ({ key: p.key, status: p.session.status, step: p.step?.type, sitting: p.sitting?.kind || null, x: +p.pos.x.toFixed(2), z: +p.pos.z.toFixed(2),
      head: p.bone('Head', V).toArray().map((n) => +n.toFixed(2)), toes: ['L_Toe0', 'R_Toe0'].map((b) => p.bone(b, V).toArray()), avatar: p.avatar })),
    info: () => ({ ...renderer.info.render, textures: renderer.info.memory.textures }),
    personPoint: (key) => personPoint(folk.people.get(key)),
    setDay: (d) => { day = dayTarget = d; },
  };
  if (!capture) {
    let last = performance.now();
    renderer.setAnimationLoop((now) => {          // the browser stops this while the tab is hidden
      const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now; frame(dt);
    });
  }
}
start3D().catch((e) => {
  console.warn('3D not available:', e.message);
  canvas.style.display = 'none';
  poster.src = `${BASE}bg_${day > 0.5 ? 'day' : 'night'}.jpg`;
  wholeButton.onclick = () => { view.u = view.u > 0.5 ? 0 : 1; clampView(); placePoster(); };
  ui.setOpen(true);
  window.office = { ready: true, fallback: true };
});
addEventListener('resize', () => { clampView(); placePoster(); });
addEventListener('pointermove', () => { if (!three) placePoster(); });
