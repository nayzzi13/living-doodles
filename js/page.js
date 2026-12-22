'use strict';
// Сторінка зошита: чорнило, що лишається, і живий малюнок зверху.

const Page = (() => {
  const S = 60, X0 = -25.5, Z0 = -10.25, WW = 34, HH = 20.5;
  const D = { x: -8.5, z: -10.25, w: 17, h: 20.5 }, DS = 58;
  let ink, ig, dc, dg, tInk, tDraw;
  const PEN = '#2a45b4', RED = '#d8242f';
  const PX = x => (x - X0) * S, PZ = z => (z - Z0) * S;

  function init() {
    ink = document.createElement('canvas'); ink.width = WW * S; ink.height = HH * S; ig = ink.getContext('2d');
    dc = document.createElement('canvas'); dc.width = D.w * DS; dc.height = D.h * DS; dg = dc.getContext('2d');
    tInk = Render.texOf(ink); tDraw = Render.texOf(dc, false, false);
    paint();
  }

  const jit = a => (Math.random() - .5) * a;
  function pen(pts, close, w = .055, col = PEN) {
    ig.strokeStyle = col; ig.lineWidth = w * S; ig.lineCap = ig.lineJoin = 'round';
    const p = pts.map(([x, z]) => [PX(x + jit(.05)), PZ(z + jit(.05))]);
    if (close) p.push([p[0][0] + jit(4), p[0][1] + jit(4)]);
    ig.beginPath(); ig.moveTo(...p[0]);
    for (let i = 1; i < p.length; i++) { const a = p[i - 1], b = p[i]; ig.quadraticCurveTo((a[0] + b[0]) / 2 + jit(3), (a[1] + b[1]) / 2 + jit(3), b[0], b[1]); }
    ig.stroke();
  }
  function text(s, x, z, size, col = PEN, a = 0, al = 'left', font = '"Marck Script", "Segoe Script", cursive') {
    ig.save(); ig.translate(PX(x), PZ(z)); ig.rotate(a); ig.fillStyle = col; ig.textAlign = al; ig.font = `${size * S}px ${font}`; ig.fillText(s, 0, 0); ig.restore();
  }

  function paint() {
    ig.clearRect(0, 0, ink.width, ink.height);
    // права сторінка
    text(tr('today')(new Date()), -1, -8.62, 1.12, PEN, 0, 'center');
    text(tr('classwork'), -1, -7.62, 1.12, PEN, 0, 'center');
    text(tr('topic'), -1, -6.62, 1.12, PEN, 0, 'center');
    // ліва сторінка: учорашній урок
    text(tr('num'), -16.2, -8.62, 1.12, PEN, 0, 'center');
    text('5х + 6 = 56', -22, -7.1, 1.12); text('5х = 50', -22, -6.1, 1.12); text('х = 10', -22, -5.1, 1.12); text(tr('answer'), -22, -3.6, 1.12);
    pen([[-14.6, -5.6], [-14.1, -5], [-12.9, -6.9]], false, .1, RED);
    text(tr('scold'), -22.3, -.7, 1.75, RED, -.055);
    pen([[-22.2, -.1], [-16, -.5], [-10.4, -.85]], false, .07, RED); pen([[-21.6, .3], [-16, -.1], [-11, -.4]], false, .06, RED);
    // хто не малював такого на полях
    const cu = (x, z, s) => { pen([[x, z], [x + s, z], [x + s, z + s], [x, z + s]], true); pen([[x + s * .45, z - s * .4], [x + s * 1.45, z - s * .4], [x + s * 1.45, z + s * .6]], false); for (const [a, b] of [[0, 0], [s, 0], [s, s]]) pen([[x + a, z + b], [x + a + s * .45, z + b - s * .4]]); };
    cu(-22, 3.2, 1.5);
    const sp = []; for (let i = 0; i < 46; i++) { const a = i * .42, r = .08 + i * .027; sp.push([-15.9 + Math.cos(a) * r, 4.2 + Math.sin(a) * r]); } pen(sp);
    const st = []; for (let i = 0; i < 6; i++) { const a = -Math.PI / 2 + i * TAU * 2 / 5; st.push([-12 + Math.cos(a) * 1.05, 3 + Math.sin(a) * 1.05]); } pen(st);
    const X = -21, Z = 7.1; for (const q of [.9, 1.8]) { pen([[X + q, Z], [X + q, Z + 2.7]]); pen([[X, Z + q], [X + 2.7, Z + q]]); }
    const cx = (i, j) => { const a = X + i * .9 + .2, b = Z + j * .9 + .2; pen([[a, b], [a + .5, b + .5]]); pen([[a + .5, b], [a, b + .5]]); };
    const no = (i, j) => { const p = []; for (let k = 0; k < 9; k++) p.push([X + i * .9 + .45 + Math.cos(k * .8) * .26, Z + j * .9 + .45 + Math.sin(k * .8) * .26]); pen(p); };
    cx(1, 1); cx(0, 0); cx(2, 2); no(2, 0); no(0, 2); pen([[X - .2, Z - .2], [X + 2.9, Z + 2.9]], false, .09);
    const s = (x, z, k) => { const P = [[0, 1], [0, 2], [1, 3], [1, 4]]; for (let i = 0; i < 3; i++) { pen([[x + i * k * .55, z + k], [x + i * k * .55, z + k * 1.8]]); pen([[x + i * k * .55, z + k * 2.6], [x + i * k * .55, z + k * 3.4]]); } pen([[x, z + k], [x + k * .55, z + k * .3], [x + k * 1.1, z + k]]); pen([[x, z + k * 3.4], [x + k * .55, z + k * 4.1], [x + k * 1.1, z + k * 3.4]]); pen([[x, z + k * 1.8], [x + k * .55, z + k * 2.6]]); pen([[x + k * .55, z + k * 1.8], [x + k * 1.1, z + k * 2.6]]); pen([[x + k * 1.1, z + k * 1.8], [x + k * .85, z + k * 2.12]]); pen([[x, z + k * 2.6], [x + k * .25, z + k * 2.3]]); };
    s(-13.6, 5.9, .85);
    const h = []; for (let i = 0; i <= 26; i++) { const a = i / 26 * TAU; h.push([-17 + Math.pow(Math.sin(a), 3) * .75, 8.2 - (.65 * Math.cos(a) - .25 * Math.cos(2 * a) - .1 * Math.cos(3 * a))]); } pen(h);
    Render.upTex(tInk, ink, false, true);
  }

  function live(strokes, cur) {
    dg.clearRect(0, 0, dc.width, dc.height);
    dg.lineCap = dg.lineJoin = 'round';
    for (const s of cur ? [...strokes, cur] : strokes) {
      dg.strokeStyle = dg.fillStyle = INKS[s.c].ink; dg.lineWidth = s.w * DS;
      Shape.inkPath(dg, s.p, x => (x - D.x) * DS, y => (-y - D.z) * DS, s.w * DS);
    }
    Render.upTex(tDraw, dc, false, false);
  }

  // де була каракуля, лишається бліда вм'ятина
  function trace(strokes) {
    ig.save(); ig.lineCap = ig.lineJoin = 'round'; ig.globalAlpha = .16;
    for (const s of strokes) {
      ig.strokeStyle = ig.fillStyle = INKS[s.c].ink; ig.lineWidth = s.w * S * .8;
      Shape.inkPath(ig, s.p, x => PX(x), y => PZ(-y), s.w * S * .8);
    }
    ig.restore(); Render.upTex(tInk, ink, false, true);
  }
  // гумка справді стирає чорнило
  function rub(x0, z0, x1, z1) {
    ig.save(); ig.globalCompositeOperation = 'destination-out'; ig.globalAlpha = .55; ig.lineCap = 'round'; ig.lineWidth = 1.9 * S;
    ig.beginPath(); ig.moveTo(PX(x0), PZ(z0)); ig.lineTo(PX(x1) + .1, PZ(z1)); ig.stroke(); ig.restore(); Render.upTex(tInk, ink, false, true);
  }
  function grade(n, x, z) { text(String(n), x, z, 2.5, RED, -.08, 'center'); pen([[x - .9, z + .35], [x + .9, z + .25]], false, .08, RED); Render.upTex(tInk, ink, false, true); }
  function finish(x) { for (let z = -5.2; z < 7.6; z += .62) pen([[x, z], [x, z + .34]], false, .09, RED); Render.upTex(tInk, ink, false, true); }

  return { init, paint, live, trace, grade, finish, rub, D, fade: 1, get tInk() { return tInk; }, get tDraw() { return tDraw; } };
})();
