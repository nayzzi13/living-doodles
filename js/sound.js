'use strict';
// Весь звук синтезується на льоту. Кожен крок істоти — нота з поточного акорду.

const Sound = (() => {
  let ac = null, bus, wet, nb, scr, on = true;
  const CH = [[0, 4, 7, 12], [-3, 0, 4, 9], [5, 9, 12, 17], [7, 11, 14, 19]], KEY = 62;
  const hz = m => 440 * Math.pow(2, (m - 69) / 12);

  function start() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    ac = new A();
    bus = ac.createGain(); bus.gain.value = on ? .9 : 0;
    const cmp = ac.createDynamicsCompressor(); cmp.threshold.value = -16; cmp.ratio.value = 5;
    bus.connect(cmp); cmp.connect(ac.destination);
    nb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = ac.createBuffer(2, ac.sampleRate * .7, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const q = ir.getChannelData(c); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.2); }
    const cv = ac.createConvolver(); cv.buffer = ir; wet = ac.createGain(); wet.gain.value = .22; wet.connect(cv); cv.connect(bus);
    // фломастер по паперу
    const n = ac.createBufferSource(); n.buffer = nb; n.loop = true;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = .9;
    const g = ac.createGain(); g.gain.value = 0; n.connect(f); f.connect(g); g.connect(bus); n.start(); scr = { f, g };
  }
  const env = (v, a, d, t) => { const g = ac.createGain(); g.gain.setValueAtTime(.0001, t); g.gain.linearRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(.0001, t + a + d); g.connect(bus); g.connect(wet); return g; };
  function osc(type, f, v, a, d, t, f2, tg) {
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + (tg || a + d));
    o.connect(env(v, a, d, t)); o.start(t); o.stop(t + a + d + .05);
  }
  function noise(v, a, d, t, fr, q, f2) {
    const n = ac.createBufferSource(); n.buffer = nb; const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(fr, t); if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + a + d);
    n.connect(f); f.connect(env(v, a, d, t)); n.start(t, Math.random()); n.stop(t + a + d + .05);
  }
  const ok = () => ac && on && ac.state === 'running';

  function step(c, i) {
    if (!ok()) return;
    const t = ac.currentTime + .004, n = W.crits.length, a = c.area, chord = CH[Math.floor(W.beat / 4) % 4];
    const nt = chord[(c.pat[0] + c.seq * c.pat[1]) % 4], base = a > 17 ? -24 : a > 9 ? -12 : a > 3 ? 0 : 12, f = hz(KEY + base + nt);
    const v = .26 / Math.sqrt(Math.max(1, n * .7)) * (c.stepB === .25 ? .6 : 1);
    const ty = c.b.type;
    if (ty === 'walk') { osc('sine', f, v, .003, .42, t); osc('sine', f * 3.93, v * .28, .002, .07, t); }
    else if (ty === 'side') { osc('triangle', f, v * .8, .003, .2, t); osc('sine', f * 2, v * .3, .002, .12, t); }
    else if (ty === 'hop') { osc('sine', f * .62, v * 1.1, .004, .3, t, f, .1); }
    else if (ty === 'fly') { osc('sine', f * 2, v * .55, .004, 1.1, t); osc('sine', f * 5.42, v * .12, .002, .5, t); }
    else if (ty === 'roll') { osc('sine', f, v * .5, .02, .3, t); osc('triangle', f * 2, v * .14, .01, .14, t); }
    else { osc('sawtooth', f * .5, v * .16, .05, .3, t, f * .53); osc('sine', f, v * .5, .04, .3, t); }
    noise(.05 * v / .26, .001, .025, t, a > 9 ? 900 : 2100, 1.2);
  }

  const VOW = [[800, 1250], [480, 900], [500, 1950], [330, 2350], [360, 760]];
  function voice(c, mood) {
    const a = c.area, k = clamp(1.75 - Math.sqrt(a) * .14, .85, 1.7), f0 = clamp(820 / Math.sqrt(a + 1), 115, 620) * (mood === 'eek' ? 1.9 : 1.15);
    const n = mood === 'hi' ? 2 + (Math.random() * 2 | 0) : mood === 'yay' ? 4 : mood === 'hey' ? 2 : 1, dl = mood === 'eek' ? .2 : mood === 'huh' ? .3 : .15;
    if (ok()) {
      let t = ac.currentTime + .01;
      for (let i = 0; i < n; i++) {
        const o = ac.createOscillator(), up = mood === 'huh' ? 1.55 : mood === 'eek' ? 1.25 : i === n - 1 ? .8 : 1.18, s = f0 * rnd(.88, 1.2) * (mood === 'yay' ? 1 + i * .12 : 1);
        o.type = 'sawtooth'; o.frequency.setValueAtTime(s, t); o.frequency.exponentialRampToValueAtTime(s * up, t + dl);
        const v1 = pick(VOW), v2 = pick(VOW), g = env(.3, .018, dl, t);
        [0, 1].forEach(q => { const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q ? 9 : 6; f.frequency.setValueAtTime(v1[q] * k, t); f.frequency.linearRampToValueAtTime(v2[q] * k, t + dl); o.connect(f); f.connect(g); });
        o.start(t); o.stop(t + dl + .08);
        if (Math.random() < .5) noise(.05, .002, .03, t, 2600 * k, 2);
        t += dl * rnd(.95, 1.25);
      }
    }
    return n * dl * 1.1 + .1;
  }
  const inflate = c => { if (!ok()) return; const t = ac.currentTime, k = clamp(12 / (c.area + 4), .5, 2); osc('sine', 130 * k, .3, .1, .55, t, 520 * k); noise(.16, .2, .4, t, 500, 1.1, 2600); };
  const pop = c => { if (!ok()) return; const t = ac.currentTime; osc('sine', 900, .5, .001, .1, t, 130, .07); noise(.3, .001, .05, t, 1800, .7); };
  const land = (c, hit) => { if (!ok()) return; const t = ac.currentTime, v = clamp(hit / 60, .06, .5), a = c.area; osc('sine', a > 9 ? 130 : 210, v, .002, .14, t, 60); noise(v * .5, .001, .05, t, 700, .8); if (hit > 30) osc('sine', 260, v * .5, .01, .32, t, 520, .2); };
  const scribble = v => { if (!scr) return; scr.g.gain.setTargetAtTime(on ? Math.min(.11, v * .006) : 0, ac.currentTime, .03); scr.f.frequency.setTargetAtTime(2400 + Math.min(1800, v * 60), ac.currentTime, .05); };
  const rub = v => { if (ok()) noise(clamp(v * .004, .01, .12), .01, .07, ac.currentTime, 750, 1.4, 1200); };
  const gone = () => { if (!ok()) return; const t = ac.currentTime; osc('sine', 500, .2, .01, .35, t, 1500); noise(.1, .05, .35, t, 1500, .8, 5000); };
  const tick = (f = 900) => { if (ok()) osc('triangle', f, .16, .001, .07, ac.currentTime); };
  function bell(d = 1.1) { // шкільний дзвоник
    if (!ok()) return; const t = ac.currentTime;
    for (let i = 0; i < d * 22; i++) { const q = t + i / 22; osc('square', 2093, .03, .001, .05, q); osc('sine', 3340, .06, .001, .07, q); osc('sine', 5210, .03, .001, .04, q); }
  }
  const fan = () => { if (ok()) [0, 4, 7, 12, 16].forEach((n, i) => osc('triangle', hz(KEY + n), .2, .005, .4, ac.currentTime + i * .09)); };
  return { start, step, voice, inflate, pop, land, scribble, rub, gone, tick, bell, fan, set on(v) { on = v; if (bus) bus.gain.setTargetAtTime(v ? .9 : 0, ac.currentTime, .05); }, get on() { return on; } };
})();
