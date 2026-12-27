// The live people: avatars, motions, sitting down / standing up, walking, typing, raised hand.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import S from './settings.js';
import { hash, FIXED_IDS, isBusy } from './data.js';

const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3();
const q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), q3 = new THREE.Quaternion(), m1 = new THREE.Matrix4();
const UP = new THREE.Vector3(0, 1, 0);
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// a point given in a person's own frame (ex, ez, yaw) placed in the room
const compose = (a, ex, ez, yaw = 0) => ({ x: a.x + Math.cos(a.yaw) * ex + Math.sin(a.yaw) * ez, z: a.z - Math.sin(a.yaw) * ex + Math.cos(a.yaw) * ez, yaw: angle(a.yaw + yaw) });
const SIDE = { l: { up: 'up_l', down: 'down_r' }, r: { up: 'up_r', down: 'down_l' }, f: { up: 'up_f', down: 'down_f' } };
const SEATED = { desk: 'sit', cafe: 'cafe', lounge: 'sit' };   // upright: the lounging clip looked perched on the sofa

export async function createPeople({ scene, data, nav, base, patch, cameraYaw, inPicture }) {
  const getJSON = (u) => fetch(base + u).then((r) => r.json());
  const [index, am, af] = await Promise.all([getJSON('people/index.json'), getJSON('anim_m.json'), getJSON('anim_f.json')]);
  const bins = await Promise.all(['anim_m.bin', 'anim_f.bin'].map((f) => fetch(base + f).then((r) => r.arrayBuffer())));
  const anims = { m: { meta: am, data: new Int16Array(bins[0]) }, f: { meta: af, data: new Int16Array(bins[1]) } };
  const loader = new GLTFLoader();

  const seats = data.seats.map((s, i) => ({ ...s, i, x: s.pos[0], z: s.pos[1], owner: null }));
  // a place counts only if the person and the name tag there fit inside the picture
  const stepOut = (s) => s.exits.map((side) => { const c = am.clips[SIDE[side].up].end; return compose(s, c[0], c[1], c[2]); })
    .sort((a, b) => nav.clearance(b.x, b.z) - nav.clearance(a.x, a.z))[0];
  const fits = (s) => inPicture(s.x, s.z, s.kind === 'stand' ? 1.75 : 1.3) && (s.kind !== 'desk' || inPicture(stepOut(s).x, stepOut(s).z, 1.75));
  const byKind = (k) => seats.filter((s) => s.kind === k && fits(s));
  // desk order: the pods nearest the middle of the picture fill up first
  const deskOrder = [4, 5, 6, 7, 12, 13, 14, 15, 0, 1, 2, 3, 9, 10, 11, 8].map((i) => seats.filter((s) => s.kind === 'desk')[i]).filter((s) => s && fits(s));
  const idleSpots = [...byKind('cafe'), ...byKind('stand')].sort((a, b) => hash('s' + a.i) - hash('s' + b.i));
  const lounge = byKind('lounge').sort((a, b) => hash('l' + a.i) - hash('l' + b.i));

  // ------------------------------------------------------------ motion sampling
  const nBones = am.bones.length;
  const boneNames = am.bones.map((b) => THREE.PropertyBinding.sanitizeNodeName(b));
  const PELVIS = am.bones.indexOf('Bip01 Pelvis');
  function sample(g, name, time, loop, outQ, outP) {
    const a = anims[g], c = a.meta.clips[name], stride = 3 + 4 * nBones;
    let f = time * c.fps;
    if (loop) f = ((f % c.frames) + c.frames) % c.frames; else f = Math.min(Math.max(f, 0), c.frames - 1);
    const i = Math.floor(f), k = f - i, j = loop ? (i + 1) % c.frames : Math.min(i + 1, c.frames - 1);
    const A = c.offset + i * stride, B = c.offset + j * stride, d = a.data;
    for (let n = 0; n < 3; n++) outP[n] = (d[A + n] + (d[B + n] - d[A + n]) * k) / 1000;
    for (let b = 0; b < nBones; b++) {
      const o = 3 + 4 * b;
      const s = d[A + o] * d[B + o] + d[A + o + 1] * d[B + o + 1] + d[A + o + 2] * d[B + o + 2] + d[A + o + 3] * d[B + o + 3] < 0 ? -1 : 1;
      let len = 0;
      for (let n = 0; n < 4; n++) { const v = d[A + o + n] + (s * d[B + o + n] - d[A + o + n]) * k; outQ[4 * b + n] = v; len += v * v; }
      len = 1 / Math.sqrt(len);
      for (let n = 0; n < 4; n++) outQ[4 * b + n] *= len;
    }
  }
  const duration = (g, name) => { const c = anims[g].meta.clips[name]; return (c.frames - 1) / c.fps; };

  // ------------------------------------------------------------ avatar files
  const files = new Map();
  const avatarFile = (id) => { if (!files.has(id)) files.set(id, loader.loadAsync(`${base}people/${id}.glb`)); return files.get(id); };

  const white = new THREE.MeshStandardMaterial({ color: 0xe9e4da, roughness: 0.25, side: THREE.DoubleSide });
  const coffeeMat = new THREE.MeshStandardMaterial({ color: 0x2a140a, roughness: 0.15 });
  patch(white); patch(coffeeMat);
  const cupGeo = [new THREE.CylinderGeometry(0.041, 0.035, 0.1, 20, 1, true), new THREE.CircleGeometry(0.035, 20).rotateX(-Math.PI / 2).translate(0, -0.05, 0),
    new THREE.CircleGeometry(0.038, 20).rotateX(-Math.PI / 2).translate(0, 0.038, 0), new THREE.TorusGeometry(0.026, 0.0065, 8, 16).translate(0.046, 0, 0)];
  function makeCup() {
    const g = new THREE.Group();
    cupGeo.forEach((geo, i) => { const m = new THREE.Mesh(geo, i === 2 ? coffeeMat : white); m.castShadow = true; g.add(m); });
    g.visible = false; scene.add(g);
    return g;
  }

  const prepared = new WeakSet();
  function prepareMaterial(m, head) {
    if (prepared.has(m)) return;
    prepared.add(m);
    if (m.map) m.map.anisotropy = 4;
    m.color.setScalar(S.albedo);
    m.metalness = 0;
    m.roughness = head ? S.skinRoughness : S.clothRoughness;
    if (/glasses/i.test(m.name)) { m.transparent = true; m.alphaTest = 0.02; m.depthWrite = false; }
    patch(m, { spec: head ? S.skinSpecular : S.clothSpecular });
  }

  // ------------------------------------------------------------ one person
  class Person {
    constructor(key, avatar, gltf) {
      this.key = key; this.avatar = avatar; this.g = index[avatar].g;
      this.hipScale = index[avatar].hip / anims.m.meta.hip;
      this.gScale = index[avatar].hip / anims[this.g].meta.hip;
      this.model = cloneSkinned(gltf.scene);
      this.bones = {};
      this.model.traverse((o) => {
        if (o.isBone) this.bones[o.name] = o;
        if (!o.isMesh) return;
        // the extra hair strands ("opacity" cards) look like a wire cap at this size; the head mesh has the hair
        if (/opacity/i.test(o.material.name)) { o.visible = false; return; }
        o.castShadow = true; o.frustumCulled = false;
        prepareMaterial(o.material, /head|glasses/i.test(o.material.name));
      });
      scene.add(this.model);
      this.model.updateMatrixWorld(true);
      this.list = boneNames.map((n) => this.bones[n]);
      this.pelvis = this.bones[boneNames[PELVIS]];
      this.invParent = this.pelvis.parent.matrixWorld.clone().invert();
      this.invParentQ = this.pelvis.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
      this.qa = new Float32Array(4 * nBones); this.qb = new Float32Array(4 * nBones);
      this.pa = [0, 0, 0]; this.pb = [0, 0, 0];
      this.phase = (hash(key) % 1000) / 100;
      this.pos = { x: 0, z: 0, yaw: 0 };         // where the feet are (ground position)
      this.layer = null; this.prev = null; this.mix = 1;
      this.queue = []; this.step = null; this.goal = null; this.seat = null; this.sitting = null;
      this.cup = null; this.hand = 0; this.acc = 1; this.visible = true; this.session = null;
    }

    play(clip, anchor, { loop = true, time = 0, fade = S.fade, g = this.g } = {}) {
      this.prev = fade && this.layer ? this.layer : null;
      this.mix = this.prev ? 0 : 1; this.fade = fade;
      this.layer = { clip, anchor: { ...anchor }, loop, time, g, scale: g === this.g ? this.gScale : this.hipScale };
      this.layer.sofa = this.sitting?.kind === 'lounge' && loop;
    }

    write(layer, outQ, outP) {          // pelvis in room coordinates
      sample(layer.g, layer.clip, layer.time, layer.loop, outQ, outP);
      const a = layer.anchor, s = layer.scale, c = Math.cos(a.yaw), n = Math.sin(a.yaw);
      const sofa = layer.sofa;
      const x = outP[0] * s, y = outP[1] * s - (sofa ? S.sofaDrop : 0), z = outP[2] * s;
      outP[0] = a.x + c * x + n * z; outP[1] = y; outP[2] = a.z - n * x + c * z;
      q1.setFromAxisAngle(UP, a.yaw);
      q2.fromArray(outQ, 4 * PELVIS).premultiply(q1).toArray(outQ, 4 * PELVIS);
    }

    apply() {
      this.write(this.layer, this.qa, this.pa);
      if (this.prev) {
        this.write(this.prev, this.qb, this.pb);
        const k = this.mix * this.mix * (3 - 2 * this.mix);
        for (let b = 0; b < nBones; b++) q1.fromArray(this.qb, 4 * b).slerp(q2.fromArray(this.qa, 4 * b), k).toArray(this.qa, 4 * b);
        for (let n = 0; n < 3; n++) this.pa[n] = this.pb[n] + (this.pa[n] - this.pb[n]) * k;
      }
      for (let b = 0; b < nBones; b++) {
        const bone = this.list[b];
        if (!bone) continue;
        if (b === PELVIS) { bone.quaternion.fromArray(this.qa, 4 * b).premultiply(this.invParentQ); bone.position.fromArray(this.pa).applyMatrix4(this.invParent); }
        else bone.quaternion.fromArray(this.qa, 4 * b);
      }
      this.model.updateMatrixWorld(true);
    }

    bone(name, out) { return out.setFromMatrixPosition(this.bones['Bip01_' + name].matrixWorld); }

    // rotate a bone by a rotation given in room space
    turnBone(bone, delta, weight = 1) {
      bone.getWorldQuaternion(q1);
      bone.parent.getWorldQuaternion(q2).invert();
      q3.copy(delta).multiply(q1).premultiply(q2);
      bone.quaternion.slerp(q3, weight);
      bone.updateMatrixWorld(true);
    }

    reach(side, target, pole, weight) {      // two-bone arm
      const U = this.bones[`Bip01_${side}_UpperArm`], F = this.bones[`Bip01_${side}_Forearm`];
      const s = this.bone(`${side}_UpperArm`, new THREE.Vector3()), e = this.bone(`${side}_Forearm`, new THREE.Vector3()), h = this.bone(`${side}_Hand`, new THREE.Vector3());
      const l1 = s.distanceTo(e), l2 = e.distanceTo(h);
      const d = target.clone().sub(s), L = Math.min(d.length(), (l1 + l2) * 0.998); d.normalize();
      const a = (l1 * l1 - l2 * l2 + L * L) / (2 * L), r = Math.sqrt(Math.max(l1 * l1 - a * a, 0));
      const side_ = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
      const elbow = s.clone().addScaledVector(d, a).addScaledVector(side_, r);
      const dq = new THREE.Quaternion().setFromUnitVectors(e.clone().sub(s).normalize(), elbow.clone().sub(s).normalize());
      this.turnBone(U, dq, weight);
      this.bone(`${side}_Forearm`, e); this.bone(`${side}_Hand`, h);
      const goal = s.clone().addScaledVector(d, L);
      dq.setFromUnitVectors(h.clone().sub(e).normalize(), goal.sub(e).normalize());
      this.turnBone(F, dq, weight);
    }

    point(side, fwd, lateral, weight) {      // fingers along fwd, index-to-little along lateral
      const H = this.bones[`Bip01_${side}_Hand`];
      const h = this.bone(`${side}_Hand`, v1), x = this.bone(`${side}_Finger2`, v2).sub(h).normalize();
      const y = this.bone(`${side}_Finger4`, v3).sub(this.bone(`${side}_Finger1`, v4)); y.addScaledVector(x, -y.dot(x)).normalize();
      const from = new THREE.Quaternion().setFromRotationMatrix(m1.makeBasis(x, y, x.clone().cross(y)));
      const f = fwd.clone().normalize(), l = lateral.clone().addScaledVector(f, -lateral.dot(f)).normalize();
      const to = new THREE.Quaternion().setFromRotationMatrix(m1.makeBasis(f, l, f.clone().cross(l)));
      this.turnBone(H, to.multiply(from.invert()), weight);
    }

    typing(t, weight) {
      const a = this.sitting, c = Math.cos(a.yaw), n = Math.sin(a.yaw);
      const fwd = new THREE.Vector3(n, 0, c), left = new THREE.Vector3(c, 0, -n), ph = t + this.phase;
      // lean in a little, so the elbows bend
      this.turnBone(this.bones.Bip01_Spine, new THREE.Quaternion().setFromAxisAngle(left, S.typingLean * Math.PI / 180), weight);
      for (const [side, sg] of [['L', 1], ['R', -1]]) {
        const busy = Math.max(0, Math.min(1, 2 * Math.sin(ph * 0.9) + 1.2));      // short thinking pauses
        const tap = Math.max(0, Math.sin(ph * 14 + sg * 1.7)) * 0.008 * busy;
        const target = new THREE.Vector3(a.x, S.handZ + tap, a.z)
          .addScaledVector(fwd, S.handForward + 0.012 * Math.sin(ph * 2.3 + sg)).addScaledVector(left, sg * S.handSide + 0.018 * Math.sin(ph * 1.7 + 2 * sg));
        this.reach(side, target, left.clone().multiplyScalar(sg * 0.6).addScaledVector(fwd, -0.3).add(v4.set(0, -0.75, 0)), weight);
        this.point(side, fwd.clone().addScaledVector(left, -sg * 0.2).add(v4.set(0, -0.12, 0)), left.clone().multiplyScalar(sg), weight);
        for (let f = 1; f <= 4; f++) {
          const bone = this.bones[`Bip01_${side}_Finger${f}`];
          const curl = Math.max(0, Math.sin(ph * 11 + f * 2.1 + sg)) * 0.16 * busy * weight;
          if (bone && curl > 0.005) this.turnBone(bone, q2.setFromAxisAngle(left, curl).clone(), 1);
        }
      }
    }

    raiseHand(t, weight) {
      const yaw = this.pos.yaw, c = Math.cos(yaw), n = Math.sin(yaw);
      const fwd = new THREE.Vector3(n, 0, c), right = new THREE.Vector3(-c, 0, n);
      const shoulder = this.bone('R_UpperArm', new THREE.Vector3());
      const sway = Math.sin(t * 2.6 + this.phase) * 0.07;
      const target = shoulder.clone().addScaledVector(right, 0.17 + sway).addScaledVector(fwd, 0.1); target.y += 0.47;
      this.reach('R', target, right.clone().addScaledVector(fwd, 0.15).add(v4.set(0, -0.45, 0)), weight);
      this.point('R', new THREE.Vector3(0, 1, 0).addScaledVector(right, sway), right, weight);
    }

    holdCup() {
      this.bone('R_Finger1', v1); this.bone('R_Finger0', v2);
      this.cup.position.lerpVectors(v1, v2, 0.5); this.cup.position.y += 0.012;
      this.cup.rotation.y = this.pos.yaw;
    }

    // ---------------------------------------------------------- going somewhere
    exitSide(seat) {
      let best = null;
      for (const side of seat.exits) {
        const c = anims.m.meta.clips[SIDE[side].up].end;
        const p = compose(seat, c[0] * this.hipScale, c[1] * this.hipScale, c[2]);
        const room = nav.clearance(p.x, p.z);
        if (!best || room > best.room) best = { side, room, p };
      }
      return best;
    }
    entry(seat) {
      let best = null;
      for (const side of seat.exits) {
        const c = anims.m.meta.clips[SIDE[side].down].start;
        const p = compose(seat, c[0] * this.hipScale, c[1] * this.hipScale, c[2]);
        const room = nav.clearance(p.x, p.z);
        if (!best || room > best.room) best = { side, room, p };
      }
      return best;
    }
    // where the person will finally stand or sit
    finalSpot(goal) {
      const s = goal.seat;
      if (goal.stand) { const e = this.exitSide(s).p; return { x: e.x, z: e.z, yaw: cameraYaw }; }
      return { x: s.x, z: s.z, yaw: s.yaw };
    }
    setGoal(goal, instant) {
      const same = this.goal && this.goal.seat === goal.seat && this.goal.stand === goal.stand;
      this.goal = goal;
      if (instant) return this.arrive(true);
      if (same) return;
      // a sit or stand movement is finished first; a walk is simply re-planned
      if (this.step && (this.step.type === 'up' || this.step.type === 'down')) this.queue = [];
      else { this.step = null; this.queue = []; }
      this.replan = true;
      this.delay = Math.random() * S.startSpread;
    }
    plan() {
      this.replan = false;
      const goal = this.goal, seat = goal.seat;
      if (this.sitting && this.sitting === seat && !goal.stand) return;
      const q = [];
      if (this.sitting) q.push({ type: 'up', seat: this.sitting });
      if (goal.stand) q.push({ type: 'walk', to: () => this.finalSpot(goal) });
      else if (seat.kind === 'stand') q.push({ type: 'walk', to: () => ({ x: seat.x, z: seat.z, yaw: seat.yaw }) });
      else {
        const e = this.entry(seat);
        q.push({ type: 'walk', to: () => e.p }, { type: 'turn', yaw: e.p.yaw }, { type: 'down', seat, side: e.side });
      }
      q.push({ type: 'rest' });
      this.queue = q;
    }
    arrive(instant) {                 // at the goal, no travel
      const goal = this.goal, seat = goal.seat;
      this.queue = []; this.replan = false;
      if (!goal.stand && seat.kind !== 'stand') {
        this.sitting = seat; Object.assign(this.pos, { x: seat.x, z: seat.z, yaw: seat.yaw });
        this.play(SEATED[seat.kind], seat, { time: this.phase, fade: instant ? 0 : S.fade });
      } else {
        this.sitting = null; Object.assign(this.pos, this.finalSpot(goal));
        this.play('idle', this.pos, { time: this.phase, fade: instant ? 0 : S.fade });
      }
      this.step = { type: 'rest', t: 0, next: 0 };
    }
    route(s, others) {                   // (re)plan a walk from where the person is now
      const people = others.filter((o) => o !== this && !o.walking).map((o) => [o.pos.x, o.pos.z]);
      s.pts = nav.path([this.pos.x, this.pos.z], [s.to0.x, s.to0.z], people);
      s.len = [0]; for (let i = 1; i < s.pts.length; i++) s.len.push(s.len[i - 1] + Math.hypot(s.pts[i][0] - s.pts[i - 1][0], s.pts[i][1] - s.pts[i - 1][1]));
      s.d = 0; s.ox = 0; s.oz = 0;
    }
    next(others) {
      const st = this.queue.shift();
      this.step = st || { type: 'rest' };
      const s = this.step; s.t = 0;
      if (s.type === 'up') {
        const e = this.exitSide(s.seat); s.clip = SIDE[e.side].up; s.end = e.p;
        this.play(s.clip, s.seat, { loop: false, fade: 0.25, g: 'm' });
      } else if (s.type === 'down') {
        this.sitting = s.seat; s.clip = SIDE[s.side].down;
        this.play(s.clip, s.seat, { loop: false, fade: 0.2, g: 'm' });
      } else if (s.type === 'walk') {
        const to = s.to(); s.toYaw = to.yaw;
        s.to0 = to; this.route(s, others);
        s.v = 0; s.walked = 0; s.blocked = 0; s.ox = 0; s.oz = 0; s.repaths = 0;
        this.play('walk', this.pos, { fade: 0.3 });
      } else if (s.type === 'turn') this.play('idle', this.pos, { time: this.phase, fade: 0.3 });
      else if (s.type === 'rest') {
        s.next = 0;
        if (!this.sitting) this.play('idle', this.pos, { time: this.phase, fade: 0.35 });
        else this.play(SEATED[this.sitting.kind], this.sitting, { time: this.phase, fade: 0.3 });
      }
    }
    get walking() { return this.step?.type === 'walk'; }

    pointAt(s, d) {
      let i = 1; while (i < s.len.length - 1 && s.len[i] < d) i++;
      const a = s.pts[i - 1], b = s.pts[i], seg = s.len[i] - s.len[i - 1] || 1, k = Math.min(1, Math.max(0, (d - s.len[i - 1]) / seg));
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
    }

    advance(dt, others, t) {
      if (this.delay > 0 && this.step?.type === 'rest') this.delay -= dt;
      else if (this.replan && !(this.step && (this.step.type === 'up' || this.step.type === 'down'))) { this.plan(); this.next(others); }
      const s = this.step;
      if (!s) return;
      s.t += dt;
      this.layer.time += this.layer.clip === 'walk' ? 0 : dt;
      if (this.prev) { this.prev.time += this.prev.clip === 'walk' ? 0 : dt; this.mix = Math.min(1, this.mix + dt / this.fade); if (this.mix >= 1) this.prev = null; }
      if (s.type === 'up') {
        if (s.t >= duration('m', s.clip)) {
          this.sitting = null; Object.assign(this.pos, s.end);
          this.layer.time = duration('m', s.clip);
          if (this.replan) { this.plan(); }
          this.next(others);
        }
      } else if (s.type === 'down') {
        if (s.t >= duration('m', s.clip)) { Object.assign(this.pos, { x: s.seat.x, z: s.seat.z, yaw: s.seat.yaw }); this.next(others); }
      } else if (s.type === 'walk') {
        const cyc = duration(this.g, 'walk') + 1 / anims[this.g].meta.clips.walk.fps;
        const stride = anims[this.g].meta.stride * this.gScale, top = stride / cyc * S.speedScale;
        const total = s.len[s.len.length - 1], left = total - s.d;
        const look = this.pointAt(s, Math.min(total, s.d + 0.3));
        let want = left > 0.05 ? Math.atan2(look[0] - this.pos.x, look[1] - this.pos.z) : this.pos.yaw;
        const diff = angle(want - this.pos.yaw);
        this.pos.yaw = angle(this.pos.yaw + Math.sign(diff) * Math.min(Math.abs(diff), S.turnRate * dt));
        // someone has stopped or stood up on the planned way: plan round them
        if (s.repaths < 3 && left > 0.6 && others.some((o) => { if (o === this || o.walking || o.sitting) return false; const [ax, az] = this.pointAt(s, Math.min(total, s.d + 0.7)); return Math.hypot(o.pos.x - ax, o.pos.z - az) < 0.45; })) {
          s.repaths++; this.route(s, others); return;
        }
        // give way to someone walking just ahead
        const fx = Math.sin(this.pos.yaw), fz = Math.cos(this.pos.yaw);
        const ahead = others.some((o) => { if (o === this || !o.walking) return false; const dx = o.pos.x - this.pos.x, dz = o.pos.z - this.pos.z, d = Math.hypot(dx, dz); const facing = (dx * fx + dz * fz) / (d || 1); return o.key < this.key && ((d < S.personSpace && facing > 0.2) || (d < S.bodyGap && facing > -0.35)); });
        s.blocked = ahead ? s.blocked + dt : Math.max(0, s.blocked - dt);
        let target = top * Math.min(1, Math.sqrt(Math.max(left, 0.02) / 0.45));
        if (Math.abs(diff) > 1.3) target = 0;
        if (ahead && s.blocked < S.giveWay) target = 0;
        s.v += Math.sign(target - s.v) * Math.min(Math.abs(target - s.v), dt * 2.6);
        const step = Math.min(left, s.v * dt);
        s.d += step; s.walked += step;
        const p = this.pointAt(s, s.d);
        // step a little aside when two bodies would touch
        const bx = p[0] + s.ox, bz = p[1] + s.oz;
        let px = 0, pz = 0;
        for (const o of others) {
          if (o === this || o.sitting) continue;
          const dx = bx - o.pos.x, dz = bz - o.pos.z, d = Math.hypot(dx, dz);
          if (d < S.bodyGap && d > 0.001) { const w = (S.bodyGap - d) / S.bodyGap; px += dx / d * w; pz += dz / d * w; }
        }
        const push = Math.hypot(px, pz);
        if (push > 0 && left > 0.4) {
          const k = Math.min(1, push * 4) * S.sideStepSpeed * dt / push;
          if (nav.clearance(bx + px * k * 6, bz + pz * k * 6) > 0.15) { s.ox += px * k; s.oz += pz * k; }
        } else {
          const l = Math.hypot(s.ox, s.oz), back = Math.min(l, (left > 0.4 ? 0.15 : 0.7) * dt);
          if (l > 0) { s.ox -= s.ox / l * back; s.oz -= s.oz / l * back; }
        }
        // never let the side step carry someone into furniture
        if (nav.clearance(p[0] + s.ox, p[1] + s.oz) < Math.min(0.2, nav.clearance(p[0], p[1]))) { s.ox *= 0.6; s.oz *= 0.6; }
        this.pos.x = p[0] + s.ox; this.pos.z = p[1] + s.oz;
        // turning on the spot still moves the legs a little
        if (step < 0.3 * top * dt && Math.abs(diff) > 0.2) s.walked += top * dt * 0.45;
        this.layer.time = (s.walked / stride) * cyc;
        this.layer.anchor = { ...this.pos };
        if (this.prev) this.prev.anchor = this.prev.clip === 'walk' ? { ...this.pos } : this.prev.anchor;
        if (total - s.d < 0.03) this.next(others);
      } else if (s.type === 'turn') {
        const diff = angle(s.yaw - this.pos.yaw);
        this.pos.yaw = angle(this.pos.yaw + Math.sign(diff) * Math.min(Math.abs(diff), S.turnRate * dt));
        this.layer.anchor = { ...this.pos };
        if (Math.abs(diff) < 0.05 && s.t > 0.25) this.next(others);
      } else if (s.type === 'rest') this.rest(dt, others, s, t);
    }

    rest(dt, others, s, t) {
      if (this.sitting) return;
      const g = this.goal;
      const want = g.stand || g.seat.kind !== 'stand' ? cameraYaw : g.seat.yaw;
      const diff = angle(want - this.pos.yaw);
      if (Math.abs(diff) > 0.02) { this.pos.yaw = angle(this.pos.yaw + Math.sign(diff) * Math.min(Math.abs(diff), 3 * dt)); this.layer.anchor = { ...this.pos }; if (this.prev) this.prev.anchor = { ...this.pos }; }
      if (s.t < s.next) return;
      // stand around: talk when someone is near, otherwise wait, look around or drink coffee
      const partner = others.some((o) => o !== this && !o.walking && !o.sitting && Math.hypot(o.pos.x - this.pos.x, o.pos.z - this.pos.z) < 1.5);
      const choice = g.stand ? ['idle', 'idle2'] : partner ? ['talk', 'talk2', 'idle2', 'drink'] : ['drink', 'drink', 'idle2', 'idle'];
      const clip = choice[Math.floor(Math.random() * choice.length)];
      this.play(clip, this.pos, { time: Math.random() * 6, fade: 0.6 });
      s.next = s.t + 6 + Math.random() * 7;
    }

    pose(dt, t) {
      this.apply();
      const resting = this.step?.type === 'rest';
      const typing = resting && this.sitting?.kind === 'desk' && this.session?.status === 'working';
      this.typeW = Math.min(1, Math.max(0, (this.typeW ?? (typing ? 1 : 0)) + (typing ? dt * 2.5 : -dt * 4)));
      if (this.typeW > 0 && this.sitting?.kind === 'desk') this.typing(t, this.typeW);
      const raise = this.session?.status === 'waiting' && resting;
      this.hand = Math.min(1, Math.max(0, (this.hand === 0 && raise && t < 0.2 ? 1 : this.hand) + (raise ? dt * 1.6 : -dt * 3)));
      if (this.hand > 0) this.raiseHand(t, this.hand * this.hand * (3 - 2 * this.hand));
      const drinking = this.layer.clip === 'drink' && !this.sitting && this.mix > 0.6;
      if (drinking && !this.cup) this.cup = makeCup();
      if (this.cup) { this.cup.visible = drinking && this.visible; if (drinking) this.holdCup(); }
    }

    show(v) { this.visible = v; this.model.visible = v; if (this.cup && !v) this.cup.visible = false; }
    dispose() {
      scene.remove(this.model); if (this.cup) scene.remove(this.cup);
      this.model.traverse((o) => { if (o.isSkinnedMesh) o.skeleton.dispose(); });   // each copy has its own bone texture
    }
  }

  // ------------------------------------------------------------ who is where
  const people = new Map();
  const extraAvatars = ['x1', 'x2', 'x3', 'x4', 'x5', 'x6'];
  let wanted = new Map(), first = true, version = 0;

  function avatarFor(key, used) {
    if (FIXED_IDS.includes(key)) return key;
    const start = hash(key) % extraAvatars.length;
    for (let i = 0; i < extraAvatars.length; i++) { const a = extraAvatars[(start + i) % extraAvatars.length]; if (!used.has(a)) return a; }
    return extraAvatars[start];
  }

  // Give every session a place. Fixed desks for the company roles, the rest take free ones.
  function assign(sessions) {
    const desk = new Map(), taken = new Set();
    const give = (s, d) => { if (d && !taken.has(d)) { desk.set(s.key, d); taken.add(d); } };
    const need = sessions.filter(isBusy);
    for (const s of need) give(s, people.get(s.key)?.desk);
    for (const s of need) if (!desk.has(s.key)) give(s, deskOrder[FIXED_IDS.indexOf(s.key)]);
    for (const s of need) if (!desk.has(s.key)) give(s, deskOrder.find((d) => !taken.has(d)));
    const used = new Set(), goals = new Map();
    const keep = (s, list) => { const g = wanted.get(s.key)?.goal; return g && list.includes(g.seat) && !used.has(g.seat) ? g.seat : null; };
    const claim = (s, list) => keep(s, list) || list.find((x) => !used.has(x) && ![...wanted.values()].some((w) => w.key !== s.key && w.goal?.seat === x))
      || list.find((x) => !used.has(x));
    // busy people first, so they always get a place
    for (const s of [...sessions].sort((a, b) => isBusy(b) - isBusy(a))) {
      let seat = null, stand = false;
      const d = desk.get(s.key);
      if (s.status === 'working' && d) seat = d;
      else if (s.status === 'waiting' && d) { seat = d; stand = true; }
      else if (s.status === 'done') seat = claim(s, lounge);
      seat ||= claim(s, idleSpots);
      if (!seat) continue;                       // more people than places: list only
      used.add(seat);
      goals.set(s.key, { goal: { seat, stand }, desk: d });
    }
    return goals;
  }

  async function update(sessions) {
    const mine = ++version;
    const goals = assign(sessions);
    const usedAvatars = new Set([...people.values()].filter((p) => goals.has(p.key)).map((p) => p.avatar));
    const next = new Map();
    for (const s of sessions) {
      const g = goals.get(s.key); if (!g) continue;
      const avatar = people.get(s.key)?.avatar ?? wanted.get(s.key)?.avatar ?? avatarFor(s.key, usedAvatars);
      usedAvatars.add(avatar);
      next.set(s.key, { key: s.key, session: s, goal: g.goal, desk: g.desk, avatar });
    }
    wanted = next;
    for (const [key, p] of people) {
      const w = wanted.get(key);
      if (!w) { p.dispose(); people.delete(key); continue; }
      p.session = w.session; p.desk = w.desk;
      p.setGoal(w.goal, false);
    }
    const instant = first; if (sessions.length) first = false;
    // busy people appear first
    const missing = [...wanted.values()].filter((w) => !people.has(w.key)).sort((a, b) => isBusy(b.session) - isBusy(a.session));
    await Promise.all(missing.map(async (w) => {
      let gltf;
      try { gltf = await avatarFile(w.avatar); } catch (e) { files.delete(w.avatar); return; }
      const now = wanted.get(w.key);
      if (!now || people.has(w.key)) return;
      const p = new Person(w.key, now.avatar, gltf);
      p.session = now.session; p.desk = now.desk;
      p.setGoal(now.goal, true);
      p.apply();
      people.set(w.key, p);
    }));
    return mine === version;
  }

  return { update, people, goals: () => wanted };
}
