'use strict';
// Істота: хода, пружинки, настрій. Крок завжди потрапляє в такт,
// тому кілька істот разом грають музику.

const TEMPO = 112, BEAT = 60 / TEMPO, TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.random() * a.length | 0];
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = Shape.clamp, sstep = Shape.sstep;
const angD = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
const fract = x => x - Math.floor(x);

// Стан світу
const W = {
  t: 0, beat: 0, mode: 'draw', crits: [], camYaw: 0, look: null, parts: [],
  eraser: { x: 6.2, z: -7.4, y: 0, yaw: .5, vx: 0, vz: 0, held: false, w: 4.4, d: 1.9 },
  ground(x, z) { return x > -25.6 && x < 8.6 && z > -10.35 && z < 10.35 ? 0 : -.6; },
  spot(c) {
    if (W.mode === 'draw') return [rnd(-14.5, -9.6), rnd(-7, 7)];
    const near = W.crits.length > 6 ? 1.25 : 1;
    if (W.tall) return [rnd(-4.9, 4.9), rnd(-7.4 * near, 7.6)];
    return [rnd(-10.5 * near, 6.3), rnd(-5.6, 7.2)];
  },
  puff(x, y, z, n, o = {}) {
    for (let i = 0; i < n && W.parts.length < 220; i++) {
      const a = rnd(0, TAU), s = rnd(.4, 1) * (o.v || 3);
      W.parts.push({ x: x + Math.cos(a) * (o.r || .2), y: y + rnd(0, o.r || .2), z: z + Math.sin(a) * (o.r || .2),
        vx: Math.cos(a) * s, vy: rnd(.3, 1) * (o.up || 2), vz: Math.sin(a) * s, g: o.g === undefined ? 0 : o.g,
        t: 0, ttl: rnd(.6, 1) * (o.ttl || .6), s: rnd(.6, 1.2) * (o.s || .3), c: o.c ? pick(o.c) : [1, 1, 1], k: o.k || 0, rot: rnd(0, 6), wr: rnd(-9, 9), drag: o.drag === undefined ? 2.5 : o.drag });
    }
  },
};

class Critter {
  constructor(b, strokes, name) {
    this.b = b; this.strokes = strokes; this.id = Critter.n = (Critter.n || 0) + 1;
    const all = tr('names')[b.type], free = all.filter(n => !W.crits.some(c => c.name === n));
    this.name = name ? Lang.name(b.type, name) : pick(free.length ? free : all);
    this.x = b.page[0]; this.z = -b.page[1]; this.y = 0; this.vx = this.vy = this.vz = 0;
    this.hd = 0; this.yaw = 0; this.pitch = 0; this.roll = 0; this.wr = 0; this.wp = 0; this.py = b.core[1];
    this.sq = 1; this.sqv = 0; this.go = 0; this.boost = 1;
    this.mode = 'idle'; this.tm = rnd(.3, 1.6); this.age = 0;
    this.infl = 1; this.eyeS = 1; this.lid = 0; this.nb = rnd(1, 4); this.look = [0, 0]; this.pup = .82;
    this.talk = 0; this.wave = 0; this.flail = 0; this.joy = 0; this.cool = rnd(3, 8); this.scale = 1;
    // велетнів трохи зменшуємо, щоб усі вмістилися на сторінці
    const big = Math.max(b.H, b.W * .72);
    this.k = this.k0 = big > 3.2 ? (3.2 + (big - 3.2) * .36) / big : 1;
    this.H = b.H * this.k0; this.area = b.area * this.k0 * this.k0;
    this.r = clamp(Math.max(b.W * .42, b.R) * this.k0, .5, 3.2);
    this.free = b.limbs.map(() => ({ o: [0, 0, 0], v: [0, 0, 0] }));
    this.uR = new Float32Array(Shape.MAX_LIMBS * 6); this.uD = new Float32Array(Shape.MAX_LIMBS * 12);
    b.limbs.forEach((l, i) => this.uR.set(l.r, i * 6));
    this.M = new Float32Array(16); this.N = new Float32Array(9);
    this.lastS = 0; this.px = this.x; this.pz = this.z; this.pyy = 0; this.pv = [0, 0, 0]; this.acc = [0, 0, 0];
    this.bob = 0; this.hy = 0; this.wv = 0; this.po = pick([0, .5]); this.seq = 0;
    this.pat = [rnd(0, 4) | 0, 1 + (rnd(0, 3) | 0)];
    const L = b.legLen * this.k0;
    if (b.type === 'walk' || b.type === 'side') {
      this.stepB = L < .7 ? .25 : L < 3.1 ? .5 : 1;
      this.A = clamp((this.stepB === 1 ? .62 : .44) * L, .14, 2.4);
      this.v = 2 * this.A / (this.stepB * BEAT);
    } else if (b.type === 'hop') {
      this.hopB = this.H > 4.6 ? 2 : 1;
      this.v = clamp(.8 * this.H * (b.legs.length ? 1.25 : 1), 1, 5.5) / (this.hopB * BEAT);
      this.hop = .5 + this.H * .3 + L * .3;
    } else if (b.type === 'roll') this.v = 5 + b.R * this.k0 * 1.7;
    else if (b.type === 'worm') this.v = 1.8 + b.W * this.k0 * .38;
    else this.v = 6.5 + clamp(this.area / 12, 0, 2.5);
    this.pose(0);
  }

  // Що видно з форми, людською мовою
  about() {
    const b = this.b, A = tr('about'), e = b.eyes.length;
    return A[b.type](this.v.toFixed(1).replace('.', tr('comma')), b.legs.length) + (e === 1 ? A.eye : e > 2 ? A.eyes(e) : '');
  }

  born() { this.mode = 'born'; this.tm = 0; this.k = 1; this.infl = .02; this.eyeS = 0; this.pitch = -Math.PI / 2; this.flags = 0; }

  say(mood) { if (this.talk > .15) return; this.talk = Sound.voice(this, mood); }

  poke() {
    this.sqv -= 7; this.vy = 0; this.joy = 1.1; this.wave = 1; this.say('hey'); this.nb = .02;
    if (this.mode === 'go') this.mode = 'idle';
    if (this.mode === 'idle') this.tm = 1.8;
    W.puff(this.x, this.H * .9, this.z, 5, { c: [[1, .85, .2], [1, .5, .6]], k: 2, v: 4, up: 9, g: -14, s: .32, ttl: .9 });
  }

  update(dt) {
    const b = this.b, type = b.type;
    this.age += dt;
    let want = 0, face = null, boost = 1;
    const ground = W.ground(this.x, this.z);

    if (this.mode === 'born') this.birth(dt);
    else if (this.mode === 'held') {
      const h = W.hold;
      const k = 1 - Math.exp(-dt * 18), nx = lerp(this.x, h.x, k), ny = lerp(this.y, h.y, k), nz = lerp(this.z, h.z, k);
      this.vx = lerp(this.vx, (nx - this.x) / Math.max(dt, .001), .35);
      this.vy = lerp(this.vy, (ny - this.y) / Math.max(dt, .001), .35);
      this.vz = lerp(this.vz, (nz - this.z) / Math.max(dt, .001), .35);
      this.x = nx; this.y = ny; this.z = nz;
      this.wr += (-this.roll * 60 - this.wr * 6 - this.vx * 1.1) * dt; this.roll += this.wr * dt;
      this.wp += (-this.pitch * 60 - this.wp * 6 + this.vz * .7) * dt; this.pitch += this.wp * dt;
      this.flail = lerp(this.flail, 1, dt * 5); face = W.camYaw;
      if (Math.random() < dt * .6) this.say('eek');
    } else if (this.mode === 'air') {
      this.vy -= 150 * dt;
      this.x += this.vx * dt; this.y += this.vy * dt; this.z += this.vz * dt;
      this.roll += this.wr * dt; this.pitch += this.wp * dt;
      if (Math.abs(this.x + 4) > 40) { this.vx *= -.6; this.x = -4 + Math.sign(this.x + 4) * 40; }
      if (this.z > 17 || this.z < -26) { this.vz *= -.6; this.z = clamp(this.z, -26, 17); }
      if (this.y <= ground && this.vy < 0) {
        const hit = -this.vy; this.y = ground; this.sqv -= Math.min(hit * .22, 11);
        Sound.land(this, hit); W.puff(this.x, ground + .1, this.z, Math.min(9, hit / 7 | 0), { s: .45, c: [[.85, .87, .92]], v: 5, up: 1.4 });
        this.vx *= .55; this.vz *= .55; this.wr *= .4; this.wp *= .4;
        if (hit > 26) this.vy = hit * .38;
        else { this.vy = 0; this.mode = 'idle'; this.tm = 1.4; this.dizzy = hit > 14 || Math.abs(this.roll) > 1 ? 1.3 : .3; this.roll = angD(0, this.roll); this.pitch = angD(0, this.pitch); this.wr = this.wp = 0; }
      }
      this.flail = 1;
    } else {
      this.flail = lerp(this.flail, 0, dt * 6);
      this.dizzy = Math.max(0, (this.dizzy || 0) - dt);
      this.tm -= dt; this.cool -= dt;
      const E = W.eraser, ed = Math.hypot(E.x - this.x, E.z - this.z);
      if (E.held && ed < 7.5 && this.mode !== 'race') {
        this.mode = 'go'; this.scared = .6; this.tm = 1;
        const a = Math.atan2(this.x - E.x, this.z - E.z) + Math.sin(W.t * 3 + this.id) * .5;
        let gx = this.x + Math.sin(a) * 4, gz = this.z + Math.cos(a) * 4;
        if (gx < -16 || gx > 7 || gz < -8 || gz > 8.5) { gx = lerp(gx, -4, .6); gz = lerp(gz, 0, .6); }
        this.goal = [clamp(gx, -18, 7.4), clamp(gz, -8.5, 9)];
        if (Math.random() < dt * 1.2) this.say('eek');
      }
      this.scared = Math.max(0, (this.scared || 0) - dt);
      if (this.mode === 'idle') {
        if (this.partner) face = Math.atan2(this.partner.x - this.x, this.partner.z - this.z);
        if (this.tm <= 0) { this.partner = null; this.goal = W.spot(this); this.mode = 'go'; this.tm = 9; }
      } else if (this.mode === 'go') {
        const dx = this.goal[0] - this.x, dz = this.goal[1] - this.z, d = Math.hypot(dx, dz);
        this.hd = Math.atan2(dx, dz); want = 1;
        if (d < .7 || this.tm < 0) { this.mode = 'idle'; this.tm = W.mode === 'draw' ? rnd(2, 6) : rnd(.7, 3.6); want = 0; }
        if (this.scared > 0) boost = 1.45;
        else if (W.mode === 'draw') boost = 1.3;
      } else if (this.mode === 'race') {
        const r = W.race;
        if (r.on && !this.done) { this.hd = Math.PI / 2 + clamp((this.lane - this.z) * -.35, -.5, .5); want = this.trip > 0 ? 0 : 1; boost = this.boost; this.trip -= dt; }
        else this.hd = this.done ? W.camYaw : Math.PI / 2;
      }
      // приземлення
      const alt = type === 'fly' ? (this.mode === 'idle' && this.rest ? 0 : 2.6 + Math.sin(W.t * .9 + this.id * 2) * .7 + (this.mode === 'go' ? .8 : 0)) : 0;
      this.y = lerp(this.y, ground + alt, 1 - Math.exp(-dt * (type === 'fly' ? 2.4 : 14)));
      this.wr += (-this.roll * (type === 'roll' ? 0 : 130) - this.wr * 13) * dt; if (type !== 'roll') this.roll += this.wr * dt;
      this.wp += (-this.pitch * 130 - this.wp * 13) * dt; this.pitch += this.wp * dt;
    }

    if (this.mode !== 'born' && this.mode !== 'held' && this.mode !== 'air') {
      this.go = lerp(this.go, want, 1 - Math.exp(-dt * 7)); if (this.go < .01) this.go = 0;
      this.move(dt, want, boost, face);
    } else { this.go = 0; this.hy = 0; this.bob = 0; if (face !== null) this.yaw += angD(this.yaw, face) * (1 - Math.exp(-dt * 6)); }

    // желе
    const st = 190, dmp = 13;
    this.sqv += ((1 - this.sq) * st - this.sqv * dmp) * dt; this.sq = clamp(this.sq + this.sqv * dt, .45, 1.55);

    // очі
    this.nb -= dt;
    if (this.nb < 0) { this.lid = 1; if (this.nb < -.12) this.nb = rnd(1.6, 5); } else this.lid = lerp(this.lid, this.dizzy > .2 ? .55 : 0, dt * 22);
    this.talk = Math.max(0, this.talk - dt); this.joy = Math.max(0, this.joy - dt); this.wave = Math.max(0, this.wave - dt * .7);
    this.pup = lerp(this.pup, this.scared > 0 || this.mode === 'held' ? .93 : this.joy > 0 ? .7 : .81, dt * 7);
    let tx = 0, ty = 0;
    if (this.dizzy > .2) { tx = Math.cos(W.t * 17) * .7; ty = Math.sin(W.t * 17) * .7; }
    else {
      const L = this.partner ? { x: this.partner.x, y: this.partner.H * .7, z: this.partner.z } : W.look;
      if (L) {
        const M = this.M, ex = L.x - this.x, ey = L.y - (this.y + b.eyes[0].y * this.k), ez = L.z - this.z, s = 1 / (Math.hypot(ex, ey, ez) || 1);
        tx = (ex * M[0] + ez * M[2]) * s; ty = ey * s;
        const fz = (ex * M[8] + ez * M[10]) * s;
        if (fz < -.2 && !b.both) { tx = Math.sign(tx) * .7; }
      }
    }
    this.look[0] = lerp(this.look[0], clamp(tx, -.8, .8), 1 - Math.exp(-dt * 11));
    this.look[1] = lerp(this.look[1], clamp(ty, -.7, .7), 1 - Math.exp(-dt * 11));
    this.pose(dt);
  }

  birth(dt) {
    const b = this.b; this.tm += dt;
    const t = this.tm, once = (bit, at) => t > at && !(this.flags & bit) && (this.flags |= bit, true);
    if (once(1, .05)) Sound.inflate(this);
    // надулась
    const k = clamp((t - .1) / .62, 0, 1);
    this.infl = Math.max(.02, k <= 0 ? .02 : k >= 1 ? 1 : 1 + Math.pow(2, -9 * k) * Math.sin((k * 9 - .75) * TAU / 3.4) * -1);
    if (once(2, .6)) { Sound.pop(this); W.puff(this.x, .4, this.z - b.core[1], 10, { r: b.R, c: [[1, 1, 1]], s: .5, v: 6, up: 5 }); this.nb = .25; }
    const e = clamp((t - .6) / .3, 0, 1); this.eyeS = e <= 0 ? 0 : e >= 1 ? 1 : 1 + 1.7 * Math.pow(e - 1, 3) + .7 * Math.pow(e - 1, 2) + .35 * Math.sin(e * Math.PI);
    if (once(4, .95)) this.say('huh');
    this.flail = t > .9 && t < 1.45 ? 1 : lerp(this.flail, 0, dt * 6);
    // встала
    const u = clamp((t - 1.4) / .42, 0, 1), s = u * u * (3 - 2 * u);
    this.pitch = -Math.PI / 2 * (1 - s) + Math.sin(u * Math.PI) * .22;
    this.k = lerp(1, this.k0, s);
    this.y = b.maxZ * this.k * this.infl * (1 - s) + Math.sin(u * Math.PI) * 1.5;
    if (once(8, 1.8)) { this.sqv -= 6.5; Sound.land(this, 22); W.puff(this.x, .1, this.z, 7, { s: .4, c: [[.86, .88, .93]], v: 5, up: 1.2 }); }
    if (once(16, 2)) { this.joy = 1.6; this.wave = 1.6; this.say('hey'); W.onBorn && W.onBorn(this); }
    if (t > 2.05) { this.y = 0; this.pitch = 0; this.mode = 'idle'; this.tm = 1.7; this.py = b.core[1]; this.wr = this.wp = 0; }
    this.py = this.mode === 'born' ? 0 : b.core[1];
    if (u > .4) this.yaw = lerp(this.yaw, W.camYaw, dt * 6);
  }

  move(dt, want, boost, face) {
    const b = this.b, type = b.type, go = this.go;
    let yt, dir;
    if (type === 'side' || type === 'worm') {
      if (want) yt = this.hd - b.fwd * Math.PI / 2;
      else { const c = W.camYaw + (face === null ? 0 : Math.sin(face - W.camYaw) * b.fwd > 0 ? 0 : Math.PI); yt = face === null && Math.abs(angD(this.yaw, c)) > Math.PI / 2 ? c + Math.PI : c; }
    } else if (type === 'roll') {
      const a = this.hd - Math.PI / 2;
      this.rf = Math.abs(angD(a, W.camYaw)) < Math.PI / 2 ? 1 : -1;
      yt = want ? (this.rf > 0 ? a : a + Math.PI) : W.camYaw;
    } else yt = want ? this.hd : face === null ? W.camYaw + Math.sin(this.id * 7) * .35 : lerp(face, face + angD(face, W.camYaw), .35);
    this.yaw += angD(this.yaw, yt) * (1 - Math.exp(-dt * (this.mode === 'race' ? 9 : 6.5)));
    dir = type === 'side' || type === 'worm' ? this.yaw + b.fwd * Math.PI / 2 : type === 'roll' ? this.yaw + (this.rf || 1) * Math.PI / 2 : this.yaw;
    const al = type === 'roll' ? 1 : Math.max(0, Math.cos(angD(dir, this.hd)));

    let sp = this.v * go * boost * (want ? al : 1), sqT = 0;
    this.bob = 0; this.hy = 0; this.wadd = 0;
    this.gait = (this.gait || 0) + dt / BEAT * (boost - 1); // на швидкості кроки частіші
    const bt = W.beat + (boost !== 1 ? this.gait : 0);
    if (type === 'walk' || type === 'side') {
      const ph = bt / (2 * this.stepB) + this.po; this.ph = ph;
      const si = Math.floor(ph * 2);
      if (si !== this.lastS) { this.lastS = si; if (go > .35) { this.sqv -= .9 * go; this.step(si); } }
      this.bob = Math.abs(Math.sin(ph * TAU)) * .09 * b.legLen * this.k * go;
      this.wadd = type === 'walk' ? Math.sin(ph * TAU) * .12 * go : Math.sin(ph * TAU * 2) * .035 * go;
    } else if (type === 'hop') {
      const c = bt / this.hopB + this.po, u = fract(c), si = Math.floor(c + .16);
      const q = clamp((u - .16) / .68, 0, 1), air = u > .16 && u < .84;
      this.hy = 4 * q * (1 - q) * this.hop * go;
      sqT = u < .16 ? -.26 * Math.sin(u / .16 * Math.PI) : air ? .1 * Math.sin(q * Math.PI) : -.22 * Math.sin((u - .84) / .16 * Math.PI);
      sp *= air ? 1 / .68 : .08;
      if (si !== this.lastS) { this.lastS = si; if (go > .35) { this.step(si); W.puff(this.x, W.ground(this.x, this.z) + .05, this.z, 2, { s: .3, c: [[.86, .88, .93]], v: 3, up: .8 }); } }
    } else if (type === 'roll') {
      this.roll -= sp * dt / Math.max(.4, this.H / 2) * (this.rf || 1);
      const si = Math.floor(bt * 2 + this.po); if (si !== this.lastS) { this.lastS = si; if (go > .35) this.step(si); }
      if (go < .3) { const r = angD(0, this.roll); this.roll = r; this.roll = lerp(this.roll, 0, 1 - Math.exp(-dt * 5)); }
    } else if (type === 'worm') {
      const si = Math.floor(bt + this.po); this.wv = lerp(this.wv, go, dt * 6);
      sp *= .55 + .45 * Math.max(0, Math.sin(bt * Math.PI * 2));
      if (si !== this.lastS) { this.lastS = si; if (go > .35) this.step(si); }
    } else {
      const f = this.area > 8 ? 2 : 4; this.fl = (bt * f + this.po) * TAU;
      if (this.mode === 'idle' && this.rest === undefined) this.rest = Math.random() < .45;
      if (this.mode === 'go') this.rest = undefined;
      this.up = clamp((this.y - W.ground(this.x, this.z)) / 1.2, 0, 1);
      this.bob = -Math.sin(this.fl) * .22 * this.up;
      this.pitch = lerp(this.pitch, .28 * go, dt * 4);
      const si = Math.floor(bt / 2 + this.po); if (si !== this.lastS) { this.lastS = si; if (go > .3) this.step(si); }
    }
    this.sqT = sqT * go;
    if (this.joy > 0 && type !== 'fly' && go < .2) { const j = Math.abs(Math.sin(W.beat * Math.PI)); this.hy += j * .9 * Math.min(1, this.joy * 2); }
    this.x += Math.sin(dir) * sp * dt; this.z += Math.cos(dir) * sp * dt; this.sp = sp;
  }

  step(i) { this.seq++; Sound.step(this, i); if (W.onStep) W.onStep(this, i); }

  pose(dt) {
    const b = this.b, D = this.uD, t = W.t, go = this.go;
    // прискорення тіла смикає вуха, руки й хвости
    const wy = this.y + this.bob + this.hy;
    if (dt > 0) {
      const vx = (this.x - this.px) / dt, vy = (wy - this.pyy) / dt, vz = (this.z - this.pz) / dt, a = this.acc;
      a[0] = clamp((vx - this.pv[0]) / dt, -320, 320); a[1] = clamp((vy - this.pv[1]) / dt, -320, 320); a[2] = clamp((vz - this.pv[2]) / dt, -320, 320);
      this.pv[0] = vx; this.pv[1] = vy; this.pv[2] = vz;
    }
    this.px = this.x; this.pyy = wy; this.pz = this.z;

    const sq = clamp(this.sq + (this.sqT || 0), .4, 1.6), br = 1 + Math.sin(t * 2.3 + this.id) * .012 * (1 - go);
    const S = this.scale * this.k, qy = sq * br, qx = 1 / Math.sqrt(qy), sy = S * qy, sx = S * qx, sz = sx, bl = this.bob / this.k, hl = this.hy / this.k, py0 = this.py;
    const roll = this.roll + (this.wadd || 0), cr = Math.cos(roll), sr = Math.sin(roll), cp = Math.cos(this.pitch), sp = Math.sin(this.pitch), cw = Math.cos(this.yaw), sw = Math.sin(this.yaw);
    const rot = (x, y, z) => { const X = x * cr - y * sr, Y = x * sr + y * cr, Y2 = Y * cp - z * sp, Z2 = Y * sp + z * cp; return [X * cw + Z2 * sw, Y2, -X * sw + Z2 * cw]; };
    const c0 = rot(1, 0, 0), c1 = rot(0, 1, 0), c2 = rot(0, 0, 1), py = this.py * this.k, M = this.M, N = this.N;
    M[0] = c0[0] * sx; M[1] = c0[1] * sx; M[2] = c0[2] * sx; M[4] = c1[0] * sy; M[5] = c1[1] * sy; M[6] = c1[2] * sy; M[8] = c2[0] * sz; M[9] = c2[1] * sz; M[10] = c2[2] * sz;
    M[12] = this.x - c1[0] * py; M[13] = wy + py - c1[1] * py; M[14] = this.z - c1[2] * py; M[15] = 1;
    for (let i = 0; i < 3; i++) { N[i] = c0[i] / sx; N[3 + i] = c1[i] / sy; N[6 + i] = c2[i] / sz; }

    const put = (i, tx, ty, tz, bx, bz) => {
      const r = b.limbs[i].r, rx = r[4] - r[0], ry = r[5] - r[1], rd = Math.hypot(rx, ry) || .01;
      let vx = tx - r[0], vy = ty - r[1], vz = tz, d = Math.hypot(vx, vy, vz) || .01;
      const lim = clamp(d, rd * .45, rd * 1.35) / d; vx *= lim; vy *= lim; vz *= lim; d *= lim;
      const cx = r[2] - (r[0] + r[4]) / 2, cy = r[3] - (r[1] + r[5]) / 2, ux = rx / rd, uy = ry / rd;
      const ba = (cx * ux + cy * uy) * d / rd, bn = -cx * uy + cy * ux, q = Math.hypot(vx, vy) || .01, bu = Math.sqrt(Math.max(0, rd * rd - d * d)) * .8;
      const o = i * 12;
      D[o] = r[0]; D[o + 1] = r[1]; D[o + 2] = 0; D[o + 3] = 1;
      D[o + 4] = r[0] + vx / 2 + vx / d * ba - vy / q * bn + bx * bu; D[o + 5] = r[1] + vy / 2 + vy / d * ba + vx / q * bn; D[o + 6] = vz / 2 + vz / d * ba + bz * bu; D[o + 7] = clamp(Math.sqrt(rd / d), .85, 1.22);
      D[o + 8] = r[0] + vx; D[o + 9] = r[1] + vy; D[o + 10] = vz; D[o + 11] = 1;
    };

    const loco = this.mode !== 'born' && this.mode !== 'held' && this.mode !== 'air';
    const fx = b.type === 'side' ? b.fwd : 0, fz = b.type === 'side' ? 0 : 1;
    const ac = this.acc, la = [ac[0] * c0[0] + ac[1] * c0[1] + ac[2] * c0[2], ac[0] * c1[0] + ac[1] * c1[1] + ac[2] * c1[2], ac[0] * c2[0] + ac[1] * c2[1] + ac[2] * c2[2]];
    const flying = b.type === 'fly' ? this.up || 0 : 0;
    b.limbs.forEach((l, i) => {
      const r = l.r, n = b.legs.indexOf(i);
      if (n >= 0 && loco && (b.type === 'walk' || b.type === 'side')) {
        const s = fract((this.ph || 0) + (n % 2) * .5 + (n > 3 ? .06 * n : 0));
        let k, up = 0;
        if (s < .5) k = 1 - 4 * s; else { const u = (s - .5) * 2, e = u * u * (3 - 2 * u); k = -1 + 2 * e; up = Math.sin(u * Math.PI); }
        const A = this.A / this.k * go * k, y0 = Math.min(r[5], .12 + r[5] * (1 - go * .6)) + up * .36 * l.len * go;
        const X = r[4] + fx * A, dy = y0 - bl - hl * .8 - py0;
        const lx = cr * X + sr * dy, ly = -sr * X + cr * dy + py0;
        put(i, lx / qx, ly / qy, fz * A, fx, fz);
        return;
      }
      // вільна кінцівка на пружинці
      const f = this.free[i], ln = l.len;
      let tx = r[4], ty = r[5], tz = 0;
      if (l.kind === 'wing') {
        const a = Math.sin(this.fl || 0) * .75 * flying + (1 - flying) * .12 * Math.sin(t * 2), q = Math.cos((this.fl || 0) - .9) * .5 * flying + .1;
        const vx = r[4] - r[0], vy = r[5] - r[1], sa = Math.sin(a * l.side), ca = Math.cos(a);
        const x = vx * ca - vy * sa, y = vx * sa + vy * ca;
        tx = r[0] + x * Math.cos(q); ty = r[1] + y; tz = -Math.abs(x) * Math.sin(q);
      } else if (l.kind === 'arm') {
        const w = Math.min(1, this.wave), sway = Math.sin(t * 1.9 + i * 2) * .06;
        const sg = l.side, a0 = Math.atan2(r[5] - r[1], (r[4] - r[0]) * sg), a = lerp(a0 + sway, 1.05 + Math.sin(t * 15 + i) * .4, w), R = Math.hypot(r[4] - r[0], r[5] - r[1]);
        tx = r[0] + Math.cos(a) * R * sg; ty = r[1] + Math.sin(a) * R;
        tz = b.type === 'walk' ? Math.sin((this.ph || 0) * TAU + (sg > 0 ? Math.PI : 0)) * .6 * go * ln * (1 - w) : 0;
      } else if (l.kind === 'tail') { tz = Math.sin(t * (5 + go * 5) + i) * .42 * ln; ty += Math.sin(t * 3.1 + i) * .1 * ln; }
      else if (l.kind === 'top') { tx += Math.sin(t * 2.2 + i * 1.7) * .05 * ln; tz = Math.cos(t * 1.7 + i) * .05 * ln; }
      if (this.flail > .02 && l.kind !== 'wing') { const q = this.flail * ln * .5; tx += Math.sin(t * 19 + i * 2.1) * q; ty += Math.cos(t * 17 + i * 1.3) * q * .4; tz += Math.sin(t * 21 + i * 2.7) * q; }
      if (dt > 0) for (let a = 0; a < 3; a++) {
        const h = Math.min(dt, .03);
        f.v[a] += (-f.o[a] * 170 - f.v[a] * 11 - la[a] * .42) * h; f.o[a] = clamp(f.o[a] + f.v[a] * h, -ln * .6, ln * .6);
      }
      put(i, tx + f.o[0], ty + f.o[1], tz + f.o[2], 0, .3);
    });
  }

  // точка тіла у світі
  at(x, y, z) { const M = this.M; return [M[0] * x + M[4] * y + M[8] * z + M[12], M[1] * x + M[5] * y + M[9] * z + M[13], M[2] * x + M[6] * y + M[10] * z + M[14]]; }
}

// Стосунки: не наступати одне на одного, вітатися
function socialize(dt) {
  const C = W.crits;
  for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
    const a = C[i], b = C[j];
    if ([a, b].some(c => c.mode === 'born' || c.mode === 'held' || c.mode === 'air')) continue;
    const fa = a.b.type === 'fly' && a.y > 1.5, fb = b.b.type === 'fly' && b.y > 1.5;
    const dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz) || .01, m = (a.r + b.r) * (fa !== fb ? .4 : .92);
    if (d < m) {
      const p = (m - d) * Math.min(1, dt * 7) / d, ma = b.area / (a.area + b.area);
      if (a.mode !== 'race') { a.x -= dx * p * ma; a.z -= dz * p * ma; }
      if (b.mode !== 'race') { b.x += dx * p * (1 - ma); b.z += dz * p * (1 - ma); }
    }
    if (d < m + 1.1 && a.cool < 0 && b.cool < 0 && a.mode !== 'race' && b.mode !== 'race' && !a.partner && !b.partner && W.mode === 'live') {
      a.partner = b; b.partner = a; a.mode = b.mode = 'idle'; a.tm = b.tm = 2.6; a.cool = rnd(9, 18); b.cool = rnd(9, 18);
      a.wave = 1.3; a.say('hi'); setTimeout(() => { if (b.partner === a) { b.wave = 1.3; b.joy = .9; b.say('hi'); } }, 750);
    }
  }
}
