'use strict';
{
  const $ = s => document.querySelector(s), canvas = $('#c'), LS = 'karakuli.v1', MAXC = 14;
  let tool = 1, strokes = [], cur = null, demo = null, sel = null, selT = 0, focusC = null, lastTrace = null;
  const LW = .46, orbit = { yaw: 0, pitch: 0, zoom: 1 }, ptrs = new Map();
  const penAt = { x: 5, z: 5, y: 3, on: false, down: false };

  // ---------- готові каракулі ----------
  const cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const smooth = (p, closed, st = .13) => {
    const n = p.length / 2, o = [], P = i => { i = closed ? (i + n) % n : clamp(i, 0, n - 1); return [p[i * 2], p[i * 2 + 1]]; };
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), k = Math.max(2, Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / st));
      for (let s = 0; s < k; s++) o.push(cr(a[0], b[0], c[0], d[0], s / k), cr(a[1], b[1], c[1], d[1], s / k));
    }
    o.push(...(closed ? P(0) : P(n - 1)));
    return o;
  };
  const oval = (x, y, a, b) => { const p = []; for (let i = 0; i <= 30; i++) { const t = -1.2 + i / 30 * TAU; p.push(x + Math.cos(t) * a, y + Math.sin(t) * (b || a)); } return p; };
  const PRE = {
    cat: { c: 1, s: [
      smooth([-1.9, 3.1, -2.02, 4.1, -1.98, 5.1, -1.9, 6.5, -1.05, 5.5, 0, 5.32, 1.05, 5.5, 1.9, 6.5, 1.98, 5.1, 2.02, 4.1, 1.9, 3.1, 1.78, 2.2, 1.72, 1.1, 1.66, .1, .72, .06, .6, 1.15, .32, 1.62, -.32, 1.62, -.6, 1.15, -.72, .06, -1.66, .1, -1.72, 1.1, -1.78, 2.2], true),
      smooth([-1.9, 3.3, -2.9, 2.75, -3.55, 3.5]), smooth([1.9, 3.3, 2.9, 2.75, 3.55, 3.5]), oval(-.76, 4.2, .24), oval(.76, 4.2, .24)] },
    dog: { c: 5, s: [
      oval(0, 2.5, 2.35, 1.05), oval(2.6, 4, 1.12), smooth([-1.75, 2, -1.85, .1]), smooth([-.85, 1.8, -.8, .1]), smooth([.95, 1.8, .95, .1]), smooth([1.8, 2, 1.95, .1]),
      smooth([-2.2, 3, -3.05, 3.7, -3, 4.7]), smooth([2, 4.9, 1.75, 5.9, 2.6, 5.15]), oval(2.95, 4.25, .2)] },
    fly: { c: 7, s: [
      oval(0, 2.2, .62, 1.4), smooth([-.5, 2.9, -1.5, 4.3, -3, 4.4, -3.25, 3.1, -2, 2.1, -2.5, 1, -1.4, .5, -.5, 1.6], true), smooth([.5, 2.9, 1.5, 4.3, 3, 4.4, 3.25, 3.1, 2, 2.1, 2.5, 1, 1.4, .5, .5, 1.6], true),
      smooth([-.2, 3.4, -.75, 4.7]), smooth([.2, 3.4, .75, 4.7]), oval(-.26, 2.95, .13), oval(.26, 2.95, .13)] },
    ball: { c: 2, s: [oval(0, 1.3, 1.3), oval(-.42, 1.65, .16), oval(.42, 1.65, .16), smooth([-.55, .95, 0, .65, .55, .95])] },
    worm: { c: 3, s: [smooth([-2.8, .7, -2.2, 1.5, -1.2, 1.35, -.2, 1.55, .8, 1.35, 1.9, 1.75, 2.8, 1.5, 2.95, .8, 2.3, .25, 1, .3, -.2, .2, -1.4, .3, -2.4, .2], true), oval(2.25, 1.1, .17), smooth([2.3, 1.7, 2.6, 2.6])] },
    spider: { c: 6, s: [oval(0, 2.5, 1.2), ...[[-1, 2.6, -2.5, 3.2, -2.9, .1], [-.9, 2, -1.75, 2, -1.8, .1], [-.5, 1.6, -.8, .1], [.5, 1.6, .8, .1], [.9, 2, 1.75, 2, 1.8, .1], [1, 2.6, 2.5, 3.2, 2.9, .1]].map(p => smooth(p)), oval(-.5, 2.8, .17), oval(.5, 2.8, .17), oval(0, 3.15, .15)] },
  };
  const preset = (n, x, z, k = 1, c) => PRE[n].s.map((p, i) => ({ c: c === undefined ? PRE[n].c : c, w: LW * (k < .8 ? .8 : 1), p: p.map((v, q) => q & 1 ? v * k - z : v * k + x) }));

  // ---------- оживлення ----------
  function add(b, name) {
    const c = new Critter(b, b.src, name); Render.upload(c); W.crits.push(c);
    while (W.crits.length > MAXC) { const o = W.crits.shift(); W.puff(o.x, 1.5, o.z, 8, { s: .7, v: 5, up: 4 }); Render.drop(o); }
    return c;
  }
  function bring(list, quiet) {
    const bodies = Shape.buildAll(list);
    if (!bodies.length) { note(tr('hintSmall')); return false; }
    bodies.forEach((b, i) => { const c = add(b); c.born(); c.tm = -i * .22 - .06; focusC = c; });
    Page.trace(list); if (!quiet) save();
    go('live', 1.9);
    return true;
  }
  W.onBorn = c => { sel = c; selT = 6.5; began = true; };
  function save() { try { localStorage.setItem(LS, JSON.stringify(W.crits.map(c => ({ n: c.name, s: c.strokes.map(s => ({ c: s.c, w: s.w, p: s.p.map(v => Math.round(v * 100) / 100) })) })))); } catch (e) { /* без пам'яті теж можна */ } }
  function load() {
    try {
      const d = JSON.parse(localStorage.getItem(LS) || '[]'); if (!Array.isArray(d)) return 0;
      for (const q of d.slice(-MAXC)) for (const b of Shape.buildAll(q.s)) { const c = add(b, q.n), p = W.spot(c); c.x = p[0]; c.z = p[1]; }
    } catch (e) { return 0; }
    return W.crits.length;
  }
  function seed(n, x, z, k, c) { for (const b of Shape.buildAll(preset(n, 0, 0, k, c))) { const q = add(b); q.x = x; q.z = z; } }

  // ---------- камера ----------
  const mix = { k: 1, dur: 1, from: null };
  function view(m) {
    W.tall = Render.aspect < .8;
    const a = Render.aspect, T = Math.tan(cam.fov / 2) * 2, h = canvas.clientHeight || 600;
    if (m === 'draw') { const d = Math.max(18.2 / T, 12.8 / (T * a)), vis = d * T; return { yaw: 0, pitch: Math.PI / 2, dist: d, t: [0, 0, Math.max(-9.7 + vis / 2, vis / 2 - 10.2 - (vis - 20) * .35)], blur: .35 }; }
    if (m === 'race') { const R = W.race, d = Math.max(19 / T, 21 / (T * a));
      // на телефоні всі біжать просто на глядача
      if (W.tall) return { yaw: lerp(.3, 1.24, sstep(0, 1, R.st)), pitch: .66, dist: 15.5 / (T * a), t: [R.fin ? 12.5 : clamp(R.cx + 1.5, -17, 6), .6, 1.4], blur: 1 };
      return { yaw: lerp(.12, .5, sstep(0, 1, R.st)), pitch: .52, dist: d, t: [clamp(R.cx, -18, a > 1.2 && R.fin ? 1.5 : 4), .6, .8], blur: 1 }; }
    if (W.tall) return { yaw: -.06 + orbit.yaw, pitch: clamp(.86 + orbit.pitch, .2, 1.45), dist: 13 / (T * a) * orbit.zoom, t: [0, 1, .9], blur: 1 };
    const d = Math.max(14.5 / T, 19 / (T * a)) * orbit.zoom;
    return { yaw: -.1 + orbit.yaw, pitch: clamp(.6 + orbit.pitch, .2, 1.45), dist: d, t: [a > 1.5 ? -3.6 : -1.9, 1.1, .9], blur: 1.05 };
  }
  function go(m, dur = 1.3) {
    if (W.mode === m) return;
    mix.from = { yaw: cam.yaw, pitch: cam.pitch, dist: cam.dist, t: [...cam.t], blur: cam.blur }; mix.k = 0; mix.dur = dur;
    W.mode = m; document.body.dataset.mode = m;
    if (m === 'draw') { orbit.yaw = orbit.pitch = 0; orbit.zoom = 1; sel = null; for (const c of W.crits) if (c.mode === 'idle' || c.mode === 'go') { c.partner = null; c.goal = W.spot(c); c.mode = 'go'; c.tm = 9; } }
    if (m === 'live') { hintLive(); for (const c of W.crits) if (c.mode === 'idle' || c.mode === 'go') { c.mode = 'idle'; c.tm = rnd(0, .8); } }
  }
  function camera(dt) {
    const v = view(W.mode);
    if (!isFinite(cam.yaw + cam.pitch + cam.dist + cam.blur + cam.t[0] + cam.t[1] + cam.t[2])) { Object.assign(cam, v); mix.k = 1; }
    if (mix.k < 1) {
      mix.k = Math.min(1, mix.k + dt / mix.dur); const k = mix.k, e = k < .5 ? 8 * k ** 4 : 1 - Math.pow(-2 * k + 2, 4) / 2, f = mix.from;
      for (const q of ['yaw', 'pitch', 'dist', 'blur']) cam[q] = lerp(f[q], v[q], e);
      cam.t = f.t.map((x, i) => lerp(x, v.t[i], e));
    } else { const s = 1 - Math.exp(-dt * 9); for (const q of ['yaw', 'pitch', 'dist', 'blur']) cam[q] = lerp(cam[q], v[q], s); cam.t = cam.t.map((x, i) => lerp(x, v.t[i], s)); }
    W.camYaw = cam.yaw; Render.camera();
    const F = W.mode === 'draw' ? [0, 0, 0] : W.mode === 'race' ? [W.race.cx, 1, 1] : focusC && W.crits.includes(focusC) ? [focusC.x, 1.5, focusC.z] : [-1.9, 1, 1.5];
    const d = cam.dist - [0, 1, 2].reduce((s, i) => s + (F[i] - cam.t[i]) * cam.z[i], 0);
    cam.focus = lerp(cam.focus || d, d, 1 - Math.exp(-dt * 5));
  }

  // ---------- вказівник ----------
  const ground = (e, y = 0) => { const r = Render.ray(e.clientX, e.clientY), t = (y - r.o[1]) / (r.d[1] || -1e-6); return [r.o[0] + r.d[0] * t, r.o[2] + r.d[2] * t]; };
  function hit(e) {
    const r = Render.ray(e.clientX, e.clientY); let best = null, bd = 1e9;
    const test = (p, rad, o) => { const v = p.map((q, i) => q - r.o[i]), t = v[0] * r.d[0] + v[1] * r.d[1] + v[2] * r.d[2], d = Math.hypot(...v.map((q, i) => q - r.d[i] * t)); if (d < rad && t - rad * .5 < bd) { bd = t - rad * .5; best = o; } };
    for (const c of W.crits) if (c.mode !== 'born' && !c.dying) test(c.at((c.b.left + c.b.right) / 2, c.b.H * .5, 0), Math.max(.95, Math.max(c.b.W, c.b.H) * c.k * .46), c);
    const E = W.eraser; test([E.x, .6 + W.ground(E.x, E.z), E.z], 1.9, E);
    return best;
  }
  // усередині вже намальованого тіла лінія тонша: зручно домальовувати очі й рот
  const inside = (x, y) => strokes.some(s => {
    const p = s.p, n = p.length; let c = false, L = 0;
    if (n < 24) return false;
    for (let i = 2; i < n; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
    if (L < 5 || Math.hypot(p[0] - p[n - 2], p[1] - p[n - 1]) > L * .4) return false;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
    return c;
  });
  const fresh = e => { Sound.start(); if (demo) endDemo(); };
  canvas.addEventListener('pointerdown', e => {
    fresh(e); canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (W.mode === 'draw') {
      if (ptrs.size > 1) { cur = null; Page.live(strokes); return; }
      if (mix.k < .85) return;
      const [x, z] = ground(e); cur = { c: tool, w: inside(x, -z) ? LW * .6 : LW, p: [x, -z] }; penAt.x = x; penAt.z = z; penAt.on = penAt.down = true; Page.live(strokes, cur); ui(); return;
    }
    if (W.mode !== 'live' || ptrs.size > 1) return;
    const h = hit(e); W.press = { h, x: e.clientX, y: e.clientY, t: performance.now(), moved: false };
    if (h) canvas.style.cursor = 'grabbing';
  });
  addEventListener('pointermove', e => {
    if (e.target !== canvas && !ptrs.has(e.pointerId)) { penAt.on = penAt.on && penAt.down; return; }
    const p = ptrs.get(e.pointerId);
    if (W.mode === 'draw') {
      const evs = cur && e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
      for (const q of evs.length ? evs : [e]) {
        const [x, z] = ground(q);
        if (cur && p) {
          const n = cur.p.length, lx = cur.p[n - 2], ly = cur.p[n - 1], nx = lerp(lx, clamp(x, -8.3, 8.3), .7), ny = lerp(ly, clamp(-z, -10, 10), .7), d = Math.hypot(nx - lx, ny - ly);
          if (d > .05 && n < 3000) { cur.p.push(nx, ny); cur.dirty = true; scr = Math.max(scr, d * 60); }
        }
        if (e.pointerType !== 'touch' || p) { penAt.x = x; penAt.z = z; penAt.on = true; W.look = { x, y: .5, z }; }
      }
      return;
    }
    if (!p) { const [x, z] = ground(e, 2); W.look = { x, y: 2.5, z }; if (W.mode === 'live' && e.pointerType !== 'touch') { canvas.style.cursor = hit(e) ? 'grab' : 'default'; } return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    if (ptrs.size === 2) { const o = [...ptrs].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(p.x - o.x, p.y - o.y), b = Math.hypot(e.clientX - o.x, e.clientY - o.y); orbit.zoom = clamp(orbit.zoom * a / Math.max(20, b), .5, 1.6); p.x = e.clientX; p.y = e.clientY; return; }
    p.x = e.clientX; p.y = e.clientY;
    const P = W.press; if (!P || W.mode !== 'live') return;
    if (!P.moved && Math.hypot(e.clientX - P.x, e.clientY - P.y) > 7) { P.moved = true; if (P.h instanceof Critter) { P.h.mode = 'held'; P.h.partner = null; P.h.say('eek'); } else if (P.h) P.h.held = true; }
    if (!P.moved) return;
    if (P.h instanceof Critter) { const y = 2.4, [x, z] = ground(e, y + P.h.H * .55); W.hold = { x: clamp(x, -36, 28), y, z: clamp(z, -24, 16) }; W.look = null; }
    else if (P.h) { const [x, z] = ground(e, .6); P.h.tx = clamp(x, -30, 22); P.h.tz = clamp(z, -18, 15); W.look = { x, y: 1, z }; }
    else { orbit.yaw -= dx * .005; orbit.pitch = clamp(orbit.pitch + dy * .004, -.38, .8); }
  });
  const up = e => {
    if (!ptrs.delete(e.pointerId)) return;
    canvas.style.cursor = '';
    if (W.mode === 'draw' && cur) {
      if (cur.p.length === 2) cur.p.push(cur.p[0] + .02, cur.p[1] + .02);
      strokes.push(cur); cur = null; penAt.down = false; if (e.pointerType === 'touch') penAt.on = false; Page.live(strokes); ui(); return;
    }
    penAt.down = false;
    const P = W.press; W.press = null; if (!P) return;
    if (P.h instanceof Critter) {
      const c = P.h;
      if (c.mode === 'held') {
        const v = Math.hypot(c.vx, c.vz), k = Math.min(1, 46 / (v || 1)); c.vx *= k; c.vz *= k; c.vy = clamp(c.vy + v * .3, -10, 58); c.mode = 'air'; c.wr = -c.vx * .16; c.wp = c.vz * .12; if (v > 14) c.say('eek');
      } else { c.poke(); sel = c; selT = 5; focusC = c; }
    } else if (P.h) { P.h.held = false; if (!P.moved) { note(tr('hintEraser')); Sound.tick(300); } }
  };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', e => { e.preventDefault(); if (W.mode === 'live') orbit.zoom = clamp(orbit.zoom * Math.exp(e.deltaY * .001), .5, 1.6); }, { passive: false });
  canvas.addEventListener('pointerleave', () => { if (!penAt.down) penAt.on = false; });
  canvas.addEventListener('contextmenu', e => e.preventDefault());

  // ---------- гумка ----------
  let rubT = 0;
  function eraser(dt) {
    const E = W.eraser;
    if (E.held && E.tx !== undefined) {
      const k = 1 - Math.exp(-dt * 20), ox = E.x, oz = E.z; E.x = lerp(E.x, E.tx, k); E.z = lerp(E.z, E.tz, k); E.y = lerp(E.y, .12, k);
      const v = Math.hypot(E.x - ox, E.z - oz) / Math.max(dt, .001); if (v > 4) E.yaw += angD(E.yaw * 2, Math.atan2(-(E.z - oz), E.x - ox) * 2 + Math.PI) / 2 * Math.min(1, dt * 4);
      rubT -= dt; if (v > 3 && rubT < 0) { rubT = .05; Sound.rub(v); Page.rub(ox, oz, E.x, E.z); if (Math.random() < .5) W.puff(E.x, .1, E.z, 1, { s: .13, k: 1, c: [[.55, .5, .62], [.7, .4, .4]], v: 3, up: 2, g: -20, ttl: 1.2 }); }
      for (const c of W.crits) if (!c.dying && c.mode !== 'born' && Math.hypot(c.x - E.x, c.z - E.z) < 1.1 + c.r * .45 && c.y < 2.6) { c.dying = .01; c.say('eek'); Sound.gone(); W.puff(c.x, c.H * .5, c.z, 26, { r: c.b.R * c.k, s: .2, k: 1, c: [c.g.col.map(q => Math.pow(q, 1 / 2.2)), [.9, .9, .95]], v: 7, up: 8, g: -26, ttl: 1.3 }); }
    } else E.y = lerp(E.y, 0, 1 - Math.exp(-dt * 14));
    for (const c of W.crits) if (c.dying) { c.dying += dt; c.scale = Math.max(.01, 1 - c.dying / .38); if (c.dying > .38) { Render.drop(c); W.crits = W.crits.filter(q => q !== c); if (sel === c) sel = null; save(); ui(); } }
  }

  // ---------- перегони вздовж лінійки ----------
  function race() {
    if (W.mode !== 'live') return;
    for (const n of ['spider', 'ball', 'dog']) if (W.crits.length < 3) seed(n, rnd(-8, 4), rnd(-3, 5), .8);
    const run = W.crits.filter(c => c.mode === 'idle' || c.mode === 'go').slice(-5); if (run.length < 2) return;
    W.race = { run, on: false, t: 0, cx: -19, done: [], x0: -22.4, x1: 7.6, st: 0 }; sel = null;
    // хто не біжить, той уболіває за лінійкою
    const fans = W.crits.filter(c => !run.includes(c) && c.mode !== 'born' && !c.dying);
    fans.forEach((c, i) => { W.puff(c.x, 1, c.z, 6, { s: .5 }); c.x = lerp(-10, 5.4, (i + .5) / fans.length); c.z = -9 + (i & 1) * .5; c.y = 0; c.px = c.x; c.pz = c.z; c.hd = c.yaw = 0; c.goal = c.partner = null; c.mode = 'idle'; c.tm = 60; c.wave = rnd(0, 2); });
    run.forEach((c, i) => {
      c.mode = 'race'; c.done = false; c.trip = 0; c.lane = lerp(-3.6, 6.4, run.length < 2 ? .5 : i / (run.length - 1)); c.partner = null; c.vr = lerp(4.3, clamp(c.v, 2, 11), .42) * rnd(.94, 1.06); c.ph0 = rnd(0, 9);
      W.puff(c.x, 1, c.z, 6, { s: .5 }); c.x = -22.6 - Math.min(2.2, c.r); c.z = c.lane; c.y = 0; c.hd = Math.PI / 2; c.yaw = c.b.type === 'side' || c.b.type === 'worm' ? (1 - c.b.fwd) * Math.PI / 2 : Math.PI / 2; c.boost = c.vr / c.v; c.px = c.x; c.pz = c.z; W.puff(c.x, .6, c.z, 6, { s: .5 });
    });
    Page.finish(7.5); go('race', 1.5); const cd = $('#count'), say = (s, f) => { cd.textContent = s; cd.className = ''; void cd.offsetWidth; cd.className = 'on'; Sound.tick(f); };
    setTimeout(() => say('3', 520), 1500); setTimeout(() => say('2', 520), 2150); setTimeout(() => say('1', 520), 2800);
    setTimeout(() => { say(tr('ready'), 1040); Sound.bell(.7); W.race.on = true; }, 3450);
  }
  function racing(dt) {
    const R = W.race; if (!R) return;
    { const e = W.eraser; if (!e.held && !R.end && e.x < 10.5 && e.z > -13) { e.x += dt * 9; e.y = lerp(e.y, e.x < 9.6 ? .3 : 0, dt * 9); } }
    const E = [-7.35, .12, -6.1, 0]; R.st = Math.min(1, R.st + dt / 1.1); const s = sstep(0, 1, R.end ? 1 - R.out : R.st), H = [-7.4, -.47, -13.4, .035];
    W.ruler = H.map((v, i) => lerp(v, E[i], s) + (i === 1 ? Math.sin(s * Math.PI) * 2.2 : 0));
    if (R.end) { R.out = Math.min(1, R.out + dt / 1.1); if (R.out >= 1) { W.race = null; W.ruler = H; } return; }
    if (R.on) {
      R.t += dt;
      for (const c of R.run) {
        if (!W.crits.includes(c)) continue;
        if (!c.done) {
          const q = c.vr * (1 + .3 * Math.sin(R.t * .9 + c.ph0) + .16 * Math.sin(R.t * 2.3 + c.ph0 * 2)); c.boost = lerp(c.boost, q / c.v, dt * 3);
          if (c.trip <= 0 && Math.random() < dt * .05 && c.x < 3) { c.trip = .8; c.dizzy = .9; c.sqv -= 9; c.say('huh'); W.puff(c.x, .2, c.z, 6, { s: .4, v: 5 }); }
          if (c.x > R.x1) {
            c.done = R.t; R.done.push(c); const n = R.done.length; Page.grade(tr('grades')[Math.min(n, 6) - 1], 4.6, c.lane + .9); Sound.tick(300); c.joy = n === 1 ? 5 : 1; c.wave = n === 1 ? 3 : 1; c.say(n === 1 ? 'yay' : 'hey');
            for (const f of W.crits) if (!R.run.includes(f)) { f.joy = n === 1 ? 4 : 1; f.wave = 2; }
            if (n === 1) { Sound.fan(); W.puff(c.x, 3, c.z, 46, { k: 1, s: .22, r: 1.4, v: 12, up: 26, g: -34, ttl: 2, drag: 1.2, c: INKS.slice(0, 8).map(q => Render.rgb(q.fill)) }); }
          }
        } else c.x = Math.min(c.x, R.x1 + .9);
      }
      const L = R.run.filter(c => !c.done).map(c => c.x), lead = L.length ? Math.max(...L) : R.x1; R.cx = lerp(R.cx, lead - 1.5, 1 - Math.exp(-dt * 2.4));
      if (!R.fin && (R.done.length === R.run.length || R.t > 24)) { R.fin = true; setTimeout(board, 1100); }
    }
  }
  function board() {
    const R = W.race; if (!R) return; const o = $('#board ol'); o.textContent = '';
    const all = [...R.done, ...R.run.filter(c => !c.done)];
    all.forEach((c, i) => { const l = document.createElement('li'), a = document.createElement('b'), b = document.createElement('span'), m = document.createElement('i'); a.textContent = c.name; b.textContent = c.done ? c.done.toFixed(1).replace('.', tr('comma')) + tr('sec') : tr('dnf'); m.textContent = tr('grades')[Math.min(i, 5)]; l.style.setProperty('--k', c.b.col.fill); l.append(m, a, b); o.append(l); });
    $('#board').hidden = false; $('#again').focus({ preventScroll: true });
  }
  function endRace(again) {
    $('#board').hidden = true; const R = W.race; if (R) { R.end = true; R.out = 0; for (const c of R.run) { c.mode = 'idle'; c.boost = 1; c.done = false; } for (const c of W.crits) if (c.mode === 'idle') c.tm = rnd(.2, 1); }
    Page.paint(); if (lastTrace) Page.trace(lastTrace); go('live', 1.2);
    if (again) setTimeout(() => { W.race = null; race(); }, 1250);
  }

  // ---------- приклад на старті ----------
  function startDemo() {
    const s = preset('cat', .2, 3.9, 1.04); demo = { s, i: 0, j: 0, t: -.5, wait: 0 }; note('');
  }
  function runDemo(dt) {
    const d = demo; d.t += dt; if (d.t < 0) return;
    if (d.i >= d.s.length) { d.wait += dt; penAt.down = false; penAt.y = lerp(penAt.y, 3, dt * 5); if (d.wait > .45) { const s = d.s; demo = null; penAt.on = false; Page.live([]); lastTrace = s; bring(s, true); } return; }
    let left = dt * (d.i > 2 ? 8 : 24); const S = d.s[d.i], p = S.p;
    if (d.gap > 0) { d.gap -= dt; penAt.x = lerp(penAt.x, p[0], dt * 14); penAt.z = lerp(penAt.z, -p[1], dt * 14); penAt.down = false; return; }
    while (left > 0 && d.j < p.length / 2 - 1) { left -= Math.hypot(p[d.j * 2 + 2] - p[d.j * 2], p[d.j * 2 + 3] - p[d.j * 2 + 1]); d.j++; }
    penAt.x = p[d.j * 2]; penAt.z = -p[d.j * 2 + 1]; penAt.on = penAt.down = true; W.look = { x: penAt.x, y: .5, z: penAt.z };
    Page.live(d.s.slice(0, d.i), { ...S, p: p.slice(0, d.j * 2 + 2) });
    if (d.j >= p.length / 2 - 1) { d.i++; d.j = 0; d.gap = .13; }
  }
  function endDemo() { demo = null; penAt.on = penAt.down = false; strokes = []; Page.live(strokes); ui(); }

  // ---------- інтерфейс ----------
  let noteT = 0, scr = 0, began = false;
  const note = (s, t = 4) => { const h = $('#hint'); h.textContent = s; h.classList.toggle('on', !!s); noteT = s ? t : 0; };
  const hintLive = () => { if (!localStorageGet('karakuli.tip')) note(tr('hintLive'), 7); else note(''); try { localStorage.setItem('karakuli.tip', 1); } catch (e) { /* нічого */ } };
  const localStorageGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  function ui() {
    const n = strokes.length + (cur ? 1 : 0); $('#go').disabled = !n; $('#undo').disabled = !strokes.length; $('#home').hidden = !!n || !W.crits.length || !!demo || !began; $('#go').hidden = !n && !$('#home').hidden; $('#draw').classList.toggle('demo', !!demo);
    if (W.mode === 'draw' && !demo) note(n ? '' : tr('hintDraw'), 1e9);
    document.querySelectorAll('#pens button').forEach((b, i) => b.setAttribute('aria-pressed', i === tool));
  }
  $('#pens').innerHTML = INKS.map((k, i) => `<button type="button" style="--i:${k.ink};--f:${k.fill}" aria-pressed="false"><span></span></button>`).join('');
  $('#pens').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; fresh(); tool = [...b.parentNode.children].indexOf(b); Sound.tick(500 + tool * 60); ui(); });
  const alive = () => { if (!strokes.length) return; fresh(); const s = strokes; strokes = []; if (bring(s)) { lastTrace = s; Page.live([]); penAt.on = false; } else { strokes = s; } ui(); };
  $('#go').addEventListener('click', alive);
  $('#undo').addEventListener('click', () => { strokes.pop(); Page.live(strokes); Sound.tick(400); ui(); });
  $('#home').addEventListener('click', () => { fresh(); go('live', 1.3); });
  $('#more').addEventListener('click', () => { fresh(); go('draw', 1.2); ui(); });
  $('#race').addEventListener('click', () => { fresh(); note(''); race(); });
  $('#again').addEventListener('click', () => endRace(true)); $('#done').addEventListener('click', () => endRace(false));
  $('#snd').addEventListener('click', () => { Sound.start(); Sound.on = !Sound.on; $('#snd').setAttribute('aria-pressed', Sound.on); $('#snd').setAttribute('aria-label', tr(Sound.on ? 'mute' : 'unmute')); });
  // підписи, яких нема в розмітці
  function relabel() {
    Lang.apply(); document.querySelectorAll('#pens button').forEach((b, i) => b.setAttribute('aria-label', tr('pen') + tr('inks')[i]));
    $('#snd').setAttribute('aria-label', tr(Sound.on ? 'mute' : 'unmute'));
  }
  $('#lang').addEventListener('click', () => {
    Lang.flip(); relabel(); Sound.start(); Sound.tick(700); Render.relabel(); for (const c of W.crits) c.name = Lang.name(c.b.type, c.name);
    if (!W.race) { Page.paint(); if (lastTrace) Page.trace(lastTrace); } else if (!$('#board').hidden) board();
    $('#card').dataset.id = ''; if (W.mode !== 'draw') note(''); save(); ui();
  });
  // телефон може забрати відеопам'ять, поки сторінка у фоні: каракулі збережені, просто відкриваємо зошит знову
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); });
  canvas.addEventListener('webglcontextrestored', () => location.reload());
  addEventListener('keydown', e => {
    if (e.key === 'Enter' && W.mode === 'draw' && strokes.length && document.activeElement.tagName !== 'BUTTON') alive();
    else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && W.mode === 'draw') { e.preventDefault(); $('#undo').click(); }
    else if (e.key >= '1' && e.key <= '9' && W.mode === 'draw') { tool = +e.key - 1; ui(); }
  });

  function card() {
    const k = $('#card'); selT = Math.max(0, selT - 1 / 60);
    if (!sel || !selT || W.mode !== 'live' || !W.crits.includes(sel)) { k.classList.remove('on'); return; }
    if (k.dataset.id !== String(sel.id)) { k.dataset.id = sel.id; k.children[0].textContent = sel.name; k.children[1].textContent = sel.about(); }
    const p = Render.toScreen([sel.x, sel.y + sel.hy + sel.H * 1.06 + .4, sel.z]), w = k.offsetWidth / 2 + 10;
    k.style.transform = `translate(${clamp(p[0], w, innerWidth - w)}px,${Math.max(p[1], k.offsetHeight + 12)}px) translate(-50%,-100%)`; k.classList.add('on');
  }

  // ---------- цикл ----------
  function step(dt) {
    W.t += dt; W.beat += dt / BEAT;
    if (demo) runDemo(dt);
    if (cur && cur.dirty) { cur.dirty = false; Page.live(strokes, cur); }
    Sound.scribble(demo && penAt.down ? 26 : scr); scr *= Math.exp(-dt * 14);
    eraser(dt); racing(dt); camera(dt);
    for (const c of W.crits) c.update(dt);
    socialize(dt);
    for (const p of W.parts) { p.t += dt; const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy = p.vy * k + p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.rot += p.wr * dt; const g = W.ground(p.x, p.z) + .04; if (p.g && p.y < g) { p.y = g; p.vy *= -.25; p.vx *= .6; p.vz *= .6; p.wr *= .5; } }
    W.parts = W.parts.filter(p => p.t < p.ttl);
    const y = penAt.down ? .02 : penAt.on ? .9 : 7; penAt.y = lerp(penAt.y, y, 1 - Math.exp(-dt * 24)); penAt.c = demo ? demo.s[0].c : tool; penAt.show = W.mode === 'draw' && (penAt.on || penAt.y < 6);
    if (noteT) { noteT = Math.max(0, noteT - dt); if (!noteT) note(''); }
    card();
  }
  W.pen = penAt;
  // рівні якості: згладжування, частка роздільності
  const LV = [[4, 1], [0, 1], [0, .84], [0, .7], [0, .58], [0, .48]]; let lvl = 1;
  const setLv = n => { lvl = n; Render.samples = LV[n][0]; Render.quality = LV[n][1]; };
  let last = 0, slow = 0, cnt = 0, top = 0;
  // Повільно й винна відеокарта — спрощуємо картинку. Є запас — повертаємо чіткість.
  function fit() {
    if (++cnt < 80) return;
    const g = Render.gpu;
    if (slow > .0225 && lvl < LV.length - 1) { if ((g || Render.probe(2)) > 12.5) { setLv(lvl + 1); top = lvl; cnt = 0; } else cnt = -500; slow = .017; }
    else if (g && g < 7 && slow < .0195 && lvl > top && cnt > 150) { setLv(lvl - 1); cnt = 0; }
  }
  function loop(now) {
    requestAnimationFrame(loop);
    const raw = (now - last) / 1000; last = now; const dt = clamp(raw, .001, .04);
    step(dt); Render.frame();
    if (raw < .25 && document.visibilityState === 'visible') { slow = lerp(slow || .016, raw, .04); fit(); }
  }

  function boot() {
    let ok = false; try { ok = Render.init(canvas); } catch (e) { console.error(e); }
    if (!ok) { Lang.apply(); $('#fail').hidden = false; return; }
    Page.init(); relabel(); document.body.dataset.mode = 'draw';
    const v = view('draw'); Object.assign(cam, { yaw: v.yaw, pitch: v.pitch, dist: v.dist, t: v.t, blur: v.blur });
    const old = load();
    if (!old) { seed('dog', -10.6, 1.4, .95); seed('fly', -12.4, -3.6, .8); seed('ball', -10.2, 6.6, .85); }
    began = !!old; if (!old) startDemo(); ui();
    if (document.fonts) Promise.all(['Marck Script'].map(f => document.fonts.load(`40px "${f}"`, 'Живі їє Doodle'))).then(() => { if (!W.race) { Page.paint(); if (lastTrace) Page.trace(lastTrace); } }).catch(() => {});
    camera(.016); const ms = Render.probe(); setLv(ms < 6 ? 0 : ms < 15 ? 1 : ms < 21 ? 2 : ms < 30 ? 3 : 4);
    last = performance.now(); requestAnimationFrame(loop);
  }
  window.K = { get lvl() { return lvl; }, setLv, W, step, frame: () => Render.frame(), run(s, dt = 1 / 60) { for (let i = 0; i < s / dt; i++) step(dt); Render.frame(); }, bring, preset, seed, go, race, get strokes() { return strokes; }, set strokes(s) { strokes = s; Page.live(s); ui(); } };
  // На чужому сайті рамка з грою спершу може бути нульовою. Чекаємо, поки полотно отримає розмір.
  (function wait() { const r = canvas.getBoundingClientRect(); if (r.width > 1 && r.height > 1) boot(); else requestAnimationFrame(wait); })();
}
