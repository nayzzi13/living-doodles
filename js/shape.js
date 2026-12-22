'use strict';
// Малюнок -> тіло. Усе береться тільки з форми ліній:
// силует, товщина, кінцівки, очі, тип ходи.
// Координати: сантиметри, x вправо, y вгору.

const INKS = [
  { ink: '#d92b3a', fill: '#ff7a70' },
  { ink: '#e8620c', fill: '#ffab4f' },
  { ink: '#dc9500', fill: '#ffd94d' },
  { ink: '#1f8f4d', fill: '#79dc86' },
  { ink: '#0f83c6', fill: '#7fd3fb' },
  { ink: '#2342b8', fill: '#8399ff' },
  { ink: '#7a35c4', fill: '#c592ff' },
  { ink: '#d8387f', fill: '#ffa3ce' },
  { ink: '#23242b', fill: '#f3f4f8' },
];

const Shape = (() => {
  const SQ2 = Math.SQRT2;
  const D8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const sstep = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
  const MAX_LIMBS = 10, MAX_EYES = 6;

  class Heap {
    constructor(n) { this.k = new Float32Array(n); this.v = new Int32Array(n); this.n = 0; }
    push(key, val) {
      let i = this.n++;
      const K = this.k, V = this.v;
      while (i > 0) {
        const p = (i - 1) >> 1;
        if (K[p] <= key) break;
        K[i] = K[p]; V[i] = V[p]; i = p;
      }
      K[i] = key; V[i] = val;
    }
    pop() {
      const K = this.k, V = this.v, r = V[0];
      const key = K[--this.n], val = V[this.n], n = this.n;
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && K[c + 1] < K[c]) c++;
        if (K[c] >= key) break;
        K[i] = K[c]; V[i] = V[c]; i = c;
      }
      K[i] = key; V[i] = val;
      return r;
    }
  }

  // Відстань до найближчої лінії малюнка (мінус її півтовщина) у кожній клітинці сітки
  function raster(strokes, closers, x0, y0, cell, nx, ny) {
    const sd = new Float32Array(nx * ny).fill(1e3);
    const seg = (ax, ay, bx, by, r) => {
      const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9, m = r + cell * 4;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - m - x0) / cell));
      const i1 = Math.min(nx - 1, Math.ceil((Math.max(ax, bx) + m - x0) / cell));
      const j0 = Math.max(0, Math.floor((Math.min(ay, by) - m - y0) / cell));
      const j1 = Math.min(ny - 1, Math.ceil((Math.max(ay, by) + m - y0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = x0 + i * cell - ax, py = y0 + j * cell - ay;
        const t = clamp((px * dx + py * dy) / L2, 0, 1);
        const d = Math.hypot(px - dx * t, py - dy * t) - r, k = j * nx + i;
        if (d < sd[k]) sd[k] = d;
      }
    };
    for (const s of strokes) {
      const p = s.p, r = s.w / 2;
      if (p.length === 2) seg(p[0], p[1], p[0], p[1], r);
      for (let i = 2; i < p.length; i += 2) seg(p[i - 2], p[i - 1], p[i], p[i + 1], r);
    }
    for (const c of closers) seg(c[0], c[1], c[2], c[3], c[4]);
    return sd;
  }

  function outside(sd, nx, ny) {
    const out = new Uint8Array(nx * ny), st = [];
    const push = k => { if (!out[k] && sd[k] >= 0) { out[k] = 1; st.push(k); } };
    for (let i = 0; i < nx; i++) { push(i); push((ny - 1) * nx + i); }
    for (let j = 0; j < ny; j++) { push(j * nx); push(j * nx + nx - 1); }
    while (st.length) {
      const k = st.pop(), i = k % nx, j = (k / nx) | 0;
      if (i > 0) push(k - 1);
      if (i < nx - 1) push(k + 1);
      if (j > 0) push(k - nx);
      if (j < ny - 1) push(k + nx);
    }
    return out;
  }

  function components(mask, nx, ny) {
    const lab = new Int32Array(nx * ny).fill(-1), sizes = [];
    for (let s = 0; s < mask.length; s++) {
      if (!mask[s] || lab[s] >= 0) continue;
      const id = sizes.length, st = [s];
      lab[s] = id;
      let n = 0;
      while (st.length) {
        const k = st.pop(), i = k % nx, j = (k / nx) | 0;
        n++;
        for (const [dx, dy] of D8) {
          const a = i + dx, b = j + dy;
          if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
          const q = b * nx + a;
          if (mask[q] && lab[q] < 0) { lab[q] = id; st.push(q); }
        }
      }
      sizes.push(n);
    }
    return { lab, sizes };
  }

  // Точна евклідова відстань до найближчої клітинки зі значенням val
  function edt(src, nx, ny, val) {
    const g = new Float64Array(nx * ny), m = Math.max(nx, ny);
    const f = new Float64Array(m), d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
    const pass = n => {
      let k = 0; v[0] = 0; z[0] = -1e20; z[1] = 1e20;
      for (let q = 1; q < n; q++) {
        let s;
        for (;;) {
          const p = v[k];
          s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p);
          if (s <= z[k] && k > 0) k--; else break;
        }
        k++; v[k] = q; z[k] = s; z[k + 1] = 1e20;
      }
      k = 0;
      for (let q = 0; q < n; q++) {
        while (z[k + 1] < q) k++;
        d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
      }
    };
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) f[j] = src[j * nx + i] === val ? 0 : 1e8;
      pass(ny);
      for (let j = 0; j < ny; j++) g[j * nx + i] = d[j];
    }
    const o = new Float32Array(nx * ny);
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) f[i] = g[j * nx + i];
      pass(nx);
      for (let i = 0; i < nx; i++) o[j * nx + i] = Math.sqrt(d[i]);
    }
    return o;
  }

  // Найкоротші шляхи всередині силуету
  function geo(mask, nx, ny, src, cost) {
    const N = nx * ny;
    const d = new Float32Array(N).fill(1e9), par = new Int32Array(N).fill(-1);
    const lab = new Int16Array(N).fill(-1), done = new Uint8Array(N);
    const H = new Heap(N * 8 + src.length);
    for (const [k, key, l] of src) if (key < d[k]) { d[k] = key; lab[k] = l; H.push(key, k); }
    while (H.n) {
      const k = H.pop();
      if (done[k]) continue;
      done[k] = 1;
      const i = k % nx, j = (k / nx) | 0;
      for (const [dx, dy] of D8) {
        const a = i + dx, b = j + dy;
        if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
        const q = b * nx + a;
        if (!mask[q] || done[q]) continue;
        const nd = d[k] + (dx && dy ? SQ2 : 1) * (cost ? cost[q] : 1);
        if (nd < d[q]) { d[q] = nd; par[q] = k; lab[q] = lab[k]; H.push(nd, q); }
      }
    }
    return { d, par, lab };
  }

  // Кінчики: точки, найдальші від тулуба, що справді кудись стирчать
  function findTips(mask, g, nx, ny) {
    const ord = [];
    for (let k = 0; k < mask.length; k++) if (mask[k] && g[k] < 1e8) ord.push(k);
    ord.sort((a, b) => g[b] - g[a]);
    const uf = new Int32Array(mask.length).fill(-1), peak = new Int32Array(mask.length), out = [];
    const find = k => { while (uf[k] !== k) { uf[k] = uf[uf[k]]; k = uf[k]; } return k; };
    for (const k of ord) {
      const i = k % nx, j = (k / nx) | 0;
      let root = -1;
      for (const [dx, dy] of D8) {
        const a = i + dx, b = j + dy;
        if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
        const q = b * nx + a;
        if (uf[q] < 0) continue;
        let r = find(q);
        if (root < 0) root = r;
        else if (r !== root) {
          if (g[peak[root]] < g[peak[r]]) { const t = root; root = r; r = t; }
          out.push({ tip: peak[r], pers: g[peak[r]] - g[k] });
          uf[r] = root;
        }
      }
      if (root < 0) { uf[k] = k; peak[k] = k; } else uf[k] = root;
    }
    if (ord.length) { const p = peak[find(ord[ord.length - 1])]; out.push({ tip: p, pers: g[p], last: true }); }
    return out;
  }

  // Поверхня з об'ємного поля (додатне всередині)
  function surfaceNets(f, nx, ny, nz) {
    const cx = nx - 1, cy = ny - 1, cz = nz - 1, sxy = nx * ny;
    const id = new Int32Array(cx * cy * cz).fill(-1), pos = [], idx = [];
    for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
      const o = k * sxy + j * nx + i;
      const a0 = f[o], a1 = f[o + 1], a2 = f[o + nx], a3 = f[o + nx + 1];
      const b0 = f[o + sxy], b1 = f[o + sxy + 1], b2 = f[o + sxy + nx], b3 = f[o + sxy + nx + 1];
      const s = (a0 > 0) + (a1 > 0) + (a2 > 0) + (a3 > 0) + (b0 > 0) + (b1 > 0) + (b2 > 0) + (b3 > 0);
      if (s === 0 || s === 8) continue;
      let x = 0, y = 0, z = 0, n = 0;
      if ((a0 > 0) !== (a1 > 0)) { x += a0 / (a0 - a1); n++; }
      if ((a2 > 0) !== (a3 > 0)) { x += a2 / (a2 - a3); y++; n++; }
      if ((b0 > 0) !== (b1 > 0)) { x += b0 / (b0 - b1); z++; n++; }
      if ((b2 > 0) !== (b3 > 0)) { x += b2 / (b2 - b3); y++; z++; n++; }
      if ((a0 > 0) !== (a2 > 0)) { y += a0 / (a0 - a2); n++; }
      if ((a1 > 0) !== (a3 > 0)) { y += a1 / (a1 - a3); x++; n++; }
      if ((b0 > 0) !== (b2 > 0)) { y += b0 / (b0 - b2); z++; n++; }
      if ((b1 > 0) !== (b3 > 0)) { y += b1 / (b1 - b3); x++; z++; n++; }
      if ((a0 > 0) !== (b0 > 0)) { z += a0 / (a0 - b0); n++; }
      if ((a1 > 0) !== (b1 > 0)) { z += a1 / (a1 - b1); x++; n++; }
      if ((a2 > 0) !== (b2 > 0)) { z += a2 / (a2 - b2); y++; n++; }
      if ((a3 > 0) !== (b3 > 0)) { z += a3 / (a3 - b3); x++; y++; n++; }
      id[k * cx * cy + j * cx + i] = pos.length / 3;
      pos.push(i + x / n, j + y / n, k + z / n);
    }
    const C = (i, j, k) => id[k * cx * cy + j * cx + i];
    const quad = (a, b, c, d, flip) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
    };
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const o = k * sxy + j * nx + i, a = f[o] > 0;
      if (i < cx && j > 0 && k > 0 && j < cy && k < cz && a !== (f[o + 1] > 0))
        quad(C(i, j - 1, k - 1), C(i, j, k - 1), C(i, j, k), C(i, j - 1, k), !a);
      if (j < cy && i > 0 && k > 0 && i < cx && k < cz && a !== (f[o + nx] > 0))
        quad(C(i - 1, j, k - 1), C(i - 1, j, k), C(i, j, k), C(i, j, k - 1), !a);
      if (k < cz && i > 0 && j > 0 && i < cx && j < cy && a !== (f[o + sxy] > 0))
        quad(C(i - 1, j - 1, k), C(i, j - 1, k), C(i, j, k), C(i - 1, j, k), !a);
    }
    return { pos, idx };
  }

  const strokeBox = s => {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < s.p.length; i += 2) {
      x0 = Math.min(x0, s.p[i]); x1 = Math.max(x1, s.p[i]);
      y0 = Math.min(y0, s.p[i + 1]); y1 = Math.max(y1, s.p[i + 1]);
    }
    return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
  };

  const within = (p, x, y) => {
    let c = false;
    for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
    return c;
  };

  // Дотягуємо недомальовані контури, щоб усередині з'явилося тіло
  function closeGaps(strokes) {
    const out = [];
    for (const s of strokes) {
      const p = s.p, n = p.length;
      if (n < 12) continue;
      let L = 0, A = 0;
      for (let i = 2; i < n; i += 2) L += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
      for (let i = 0; i < n; i += 2) { const j = (i + 2) % n; A += p[i] * p[j + 1] - p[j] * p[i + 1]; }
      const e = Math.hypot(p[n - 2] - p[0], p[n - 1] - p[1]);
      // «П» і «С» — це лінії з отвором, а не тіло. Але якщо всередині щось намальоване (очі), то тіло.
      const sb = strokeBox(s), small = Math.min(1.1, .3 * Math.max(sb.w, sb.h)), dot = q => { const b = strokeBox(q), m = (q.p.length >> 2) * 2; return q !== s && Math.max(b.w, b.h) < small && within(p, q.p[m], q.p[m + 1]); };
      // Кінець, загнутий усередину («G», равлик), контуру теж не замикає
      const inner = () => { let cx = 0, cy = 0, r = 0; for (let i = 0; i < n; i += 2) { cx += p[i] * 2 / n; cy += p[i + 1] * 2 / n; } for (let i = 0; i < n; i += 2) r += Math.hypot(p[i] - cx, p[i + 1] - cy) * 2 / n; return Math.min(Math.hypot(p[0] - cx, p[1] - cy), Math.hypot(p[n - 2] - cx, p[n - 1] - cy)) < .5 * r; };
      if (e > .01 && ((e < .19 * L && !(e > .8 && inner())) || (e < .4 * L && strokes.some(dot))) && e < 4.2 && Math.abs(A) / 2 > .4 + .1 * L * e)
        out.push([p[n - 2], p[n - 1], p[0], p[1], s.w / 2]);
    }
    return out;
  }

  // Сусіди в ряду (літери, друзі): схожі на зріст, стоять поруч, але не одне над одним
  const sideBySide = (A, B) => {
    const hA = A.y1 - A.y0, hB = B.y1 - B.y0, h = Math.max(hA, hB), m = Math.min(Math.max(A.x1 - A.x0, hA), Math.max(B.x1 - B.x0, hB));
    if (Math.min(A.x1, B.x1) - Math.max(A.x0, B.x0) >= .2 * m) return false;
    const v = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0);
    return v > .65 * h || (v > .45 * h && Math.min(Math.abs(A.y0 - B.y0), Math.abs(A.y1 - B.y1)) < .18 * h);
  };
  // Дві половинки одного контуру: обидва кінці сходяться
  const halves = (a, b) => {
    const P = a.p, Q = b.p, n = P.length - 2, m = Q.length - 2, d = (i, j) => Math.hypot(P[i] - Q[j], P[i + 1] - Q[j + 1]);
    return Math.min(Math.max(d(0, 0), d(n, m)), Math.max(d(0, m), d(n, 0))) < .75;
  };
  const pieces = (strokes, id) => {
    const all = new Map(), root = new Map(), top = k => { while (root.has(k)) k = root.get(k); return k; };
    strokes.forEach((s, i) => { const b = strokeBox(s), q = all.get(id[i]); all.set(id[i], q ? { x0: Math.min(q.x0, b.x0), y0: Math.min(q.y0, b.y0), x1: Math.max(q.x1, b.x1), y1: Math.max(q.y1, b.y1) } : { x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }); });
    return { all, top, join(a, b) { const A = all.get(a), B = all.get(b); root.set(a, b); all.set(b, { x0: Math.min(A.x0, B.x0), y0: Math.min(A.y0, B.y0), x1: Math.max(A.x1, B.x1), y1: Math.max(A.y1, B.y1) }); } };
  };

  // Лінія трохи не дійшла до тіла: домальовуємо. Літеру до сусідньої літери не тягнемо.
  function joins(strokes, idOf) {
    const box = strokes.map(strokeBox), id = strokes.map(idOf), G = pieces(strokes, id), big = strokes.map((s, i) => Math.max(box[i].w, box[i].h) >= .9), cand = [], out = [], used = new Set();
    strokes.forEach((a, i) => {
      if (!big[i]) return;
      const p = a.p, n = p.length;
      for (const e of [0, n - 2]) {
        const ex = p[e], ey = p[e + 1]; let qx = ex, qy = ey;
        for (let k = 0; k < n && Math.hypot(qx - ex, qy - ey) < .4; k += 2) { const o = e ? n - 2 - k : k; qx = p[o]; qy = p[o + 1]; }
        strokes.forEach((b, j) => {
          if (i === j || !big[j]) return;
          let d = 1e9, bx = 0, by = 0;
          for (let k = 0; k < b.p.length; k += 2) { const t = Math.hypot(b.p[k] - ex, b.p[k + 1] - ey); if (t < d) { d = t; bx = b.p[k]; by = b.p[k + 1]; } }
          // з'єднуємо, лише якщо лінія туди й прямує: сусідні лапи внизу не зшиваємо
          const along = ((ex - qx) * (bx - ex) + (ey - qy) * (by - ey)) / ((Math.hypot(ex - qx, ey - qy) || 1) * (d || 1));
          if (d < .5 + a.w && (d < .3 || along > .4)) cand.push({ a: i, b: j, end: i * 2 + (e ? 1 : 0), d, c: [ex, ey, bx, by, a.w / 2] });
        });
      }
    });
    for (const q of cand.sort((x, y) => x.d - y.d)) {
      if (used.has(q.end)) continue;
      const a = strokes[q.a], b = strokes[q.b], A = G.top(id[q.a]), B = G.top(id[q.b]);
      if (A !== B) {
        if (q.d - (a.w + b.w) / 2 > .1 && sideBySide(G.all.get(A), G.all.get(B)) && !halves(a, b)) continue;
        G.join(A, B);
      }
      used.add(q.end); if (q.d > .05) out.push(q.c);
    }
    return out;
  }

  // Голова трохи осторонь від тулуба — та сама істота: домальовуємо шию.
  // Дві схожі фігури поруч (літери, друзі) лишаються окремими.
  function necks(strokes, idOf) {
    const box = strokes.map(strokeBox), id = strokes.map(idOf), G = pieces(strokes, id), links = new Map(), out = [];
    for (let i = 0; i < strokes.length; i++) for (let j = 0; j < i; j++) {
      if (id[i] === id[j] || id[i] < 0 || id[j] < 0) continue;
      const a = box[i], b = box[j];
      if (Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1) > 1.6) continue;
      const P = strokes[i].p, Q = strokes[j].p, si = Math.max(1, P.length >> 9) * 2, sj = Math.max(1, Q.length >> 9) * 2, key = Math.min(id[i], id[j]) + ':' + Math.max(id[i], id[j]);
      let l = links.get(key) || { d: 1e9 };
      for (let u = 0; u < P.length; u += si) for (let v = 0; v < Q.length; v += sj) {
        const d = Math.hypot(P[u] - Q[v], P[u + 1] - Q[v + 1]) - (strokes[i].w + strokes[j].w) / 2;
        if (d < l.d) l = { d, a: id[i], b: id[j], c: [P[u], P[u + 1], Q[v], Q[v + 1]], w: Math.min(strokes[i].w, strokes[j].w) / 2 };
      }
      links.set(key, l);
    }
    for (const l of [...links.values()].sort((p, q) => p.d - q.d)) {
      const a = G.top(l.a), b = G.top(l.b), A = G.all.get(l.a), B = G.all.get(l.b), m = Math.min(Math.max(A.x1 - A.x0, A.y1 - A.y0), Math.max(B.x1 - B.x0, B.y1 - B.y0));
      if (a === b || l.d > (sideBySide(G.all.get(a), G.all.get(b)) ? .1 : clamp(.24 * m, .3, .9))) continue;
      G.join(a, b); out.push([...l.c, Math.max(l.w, Math.min(.42, m * .1))]);
    }
    return out;
  }

  function buildAll(strokes) {
    strokes = strokes.filter(s => s.p.length >= 2);
    if (!strokes.length) return [];
    const closers = closeGaps(strokes);
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of strokes) {
      const b = strokeBox(s);
      x0 = Math.min(x0, b.x0); y0 = Math.min(y0, b.y0); x1 = Math.max(x1, b.x1); y1 = Math.max(y1, b.y1);
    }
    const cell = .085; x0 -= .7; y0 -= .7;
    const nx = Math.ceil((x1 + .7 - x0) / cell) + 1, ny = Math.ceil((y1 + .7 - y0) / cell) + 1;
    let lab, sizes;
    const split = () => {
      const sd = raster(strokes, closers, x0, y0, cell, nx, ny), out = outside(sd, nx, ny), mask = new Uint8Array(nx * ny);
      for (let k = 0; k < mask.length; k++) mask[k] = out[k] ? 0 : 1;
      ({ lab, sizes } = components(mask, nx, ny));
    };
    const at = (x, y) => lab[clamp(Math.round((y - y0) / cell), 0, ny - 1) * nx + clamp(Math.round((x - x0) / cell), 0, nx - 1)];
    split();
    const piece = s => { const m = (s.p.length >> 2) * 2; return at(s.p[m], s.p[m + 1]); };
    for (const f of [joins, necks]) { const add = f(strokes, piece); if (add.length) { closers.push(...add); split(); } }
    const big = Math.max(...sizes), res = [];
    sizes.forEach((n, id) => {
      if (n * cell * cell < .3 || n < big * .05) return;
      const mine = strokes.filter(s => {
        const m = (s.p.length >> 2) * 2;
        return at(s.p[m], s.p[m + 1]) === id;
      });
      if (!mine.length) return;
      const b = buildOne(mine, closers.filter(c => at(c[0], c[1]) === id), n * cell * cell);
      if (b) { b.src = mine; res.push(b); }
    });
    return res;
  }

  function buildOne(strokes, closers, rough) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const s of strokes) {
      const b = strokeBox(s), r = s.w / 2;
      x0 = Math.min(x0, b.x0 - r); y0 = Math.min(y0, b.y0 - r); x1 = Math.max(x1, b.x1 + r); y1 = Math.max(y1, b.y1 + r);
    }
    const cell = Math.max(Math.max(x1 - x0, y1 - y0) / 64, Math.sqrt(rough / 1700), .03), pad = 5;
    const nx = Math.ceil((x1 - x0) / cell) + 2 * pad + 1, ny = Math.ceil((y1 - y0) / cell) + 2 * pad + 1, N = nx * ny;
    const ox = x0 - pad * cell, oy = y0 - pad * cell;
    const sd = raster(strokes, closers, ox, oy, cell, nx, ny), out = outside(sd, nx, ny);
    const mask = new Uint8Array(N);
    for (let k = 0; k < N; k++) mask[k] = out[k] ? 0 : 1;
    const comp = components(mask, nx, ny), bi = comp.sizes.indexOf(Math.max(...comp.sizes));
    let area = 0, mx = 0, my = 0, i0 = nx, i1 = 0, j0 = ny, j1 = 0;
    for (let k = 0; k < N; k++) {
      if (comp.lab[k] !== bi) { mask[k] = 0; continue; }
      const i = k % nx, j = (k / nx) | 0;
      area++; mx += i; my += j;
      i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
    }
    if (area < 30) return null;
    mx /= area; my /= area;
    const W = i1 - i0 + 1, H = j1 - j0 + 1, dt = edt(mask, nx, ny, 0);

    // --- надування: мембрана під тиском, висота = корінь з розв'язку Пуассона
    const h = new Float32Array(N), cells = [];
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) if (mask[j * nx + i]) cells.push(j * nx + i);
    for (let it = 0; it < 150; it++) for (const k of cells)
      h[k] += 1.88 * ((h[k - 1] + h[k + 1] + h[k - nx] + h[k + nx] + 2.6) / 4 - h[k]);
    // точний край силуету беремо з самих ліній, а не з клітинок
    const del = new Float32Array(N), gr = new Float32Array(N), known = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      if (mask[k]) {
        del[k] = sd[k] < 0 && dt[k] <= 2.3 ? Math.max(.03, -sd[k] / cell) : dt[k] - .5;
        if (del[k] >= 1) { gr[k] = h[k] / del[k]; known[k] = 1; }
      } else del[k] = -Math.max(.03, sd[k] / cell);
    }
    for (let it = 0; it < 4; it++) {
      const add = [];
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (known[k]) continue;
        let s = 0, n = 0;
        for (const [dx, dy] of D8) { const q = k + dy * nx + dx; if (known[q]) { s += gr[q]; n++; } }
        if (n) add.push(k, s / n);
      }
      for (let a = 0; a < add.length; a += 2) { gr[add[a]] = add[a + 1]; known[add[a]] = 1; }
    }
    let F = new Float32Array(N);
    for (let k = 0; k < N; k++) F[k] = !known[k] ? -2 : del[k] < 1.25 ? gr[k] * del[k] : h[k];
    const F2 = F.slice();
    for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      let ok = known[k];
      for (const [dx, dy] of D8) ok = ok && known[k + dy * nx + dx];
      if (ok) F2[k] = (4 * F[k] + 2 * (F[k - 1] + F[k + 1] + F[k - nx] + F[k + nx]) + F[k - nx - 1] + F[k - nx + 1] + F[k + nx - 1] + F[k + nx + 1]) / 16;
    }
    F = F2;

    // --- тулуб: найбільше коло біля осі малюнка
    let core = 0, bs = -1;
    for (const k of cells) {
      const i = k % nx, j = (k / nx) | 0;
      const s = dt[k] * Math.max(.05, 1 - Math.abs(i - mx) / (W / 2) - .2 * Math.abs(j - my) / (H / 2));
      if (s > bs) { bs = s; core = k; }
    }
    const Rb = dt[core], ci = core % nx, cj = (core / nx) | 0;
    const thin = Rb * cell < .4; // фігурка з самих ліній: літера, чоловічок без голови

    // --- кінцівки
    const G = geo(mask, nx, ny, [[core, 0, 0]]);
    const cost = new Float32Array(N);
    for (const k of cells) { const q = Rb / (dt[k] + .6); cost[k] = .15 + q * Math.sqrt(q); }
    const P = geo(mask, nx, ny, [[core, 0, 0]], cost);
    const thr = Math.max(.42 * Rb, .3 / cell);
    let tips = findTips(mask, G.d, nx, ny).filter(t => t.last ? G.d[t.tip] - Rb > thr : t.pers > thr);
    tips.sort((a, b) => b.pers - a.pers);
    tips = tips.slice(0, MAX_LIMBS);
    const cnt = new Uint8Array(N);
    for (const t of tips) {
      t.path = [];
      for (let k = t.tip; k >= 0; k = P.par[k]) { t.path.push(k); cnt[k]++; }
    }
    const limbs = [];
    for (const t of tips) {
      const path = t.path, len = [0];
      for (let a = 1; a < path.length; a++) {
        const dx = path[a] % nx - path[a - 1] % nx, dy = ((path[a] / nx) | 0) - ((path[a - 1] / nx) | 0);
        len.push(len[a - 1] + Math.hypot(dx, dy));
      }
      let e = 1;
      while (e < path.length - 1 && cnt[path[e]] < 2 && Math.hypot(path[e] % nx - ci, ((path[e] / nx) | 0) - cj) > .82 * Rb) e++;
      const seg = path.slice(Math.floor(e * .15), Math.max(2, Math.ceil(e * .65))).map(k => dt[k]).sort((a, b) => a - b);
      const rl = seg[seg.length >> 1] || 1;
      let waist = 1e9;
      for (let a = Math.floor(e * .4); a < path.length - 1 && Math.hypot(path[a] % nx - ci, ((path[a] / nx) | 0) - cj) > .5 * Rb; a++) waist = Math.min(waist, dt[path[a]]);
      if (rl > .72 * Rb && waist > .8 * rl && G.d[t.tip] < 5.5 * Rb) continue; // просто витягнуте тіло, не лапа
      const thick = Math.max(.6 * Rb, 1.6 * rl);
      for (let a = 3; a < e; a++) if (dt[path[a]] > thick) { e = a; break; }
      if (len[e] < thr * .8) continue;
      const pt = l => { let a = 1; while (a < e && len[a] < l) a++; return a; };
      const avg = a => {
        let x = 0, y = 0, n = 0;
        for (let q = Math.max(0, a - 2); q <= Math.min(path.length - 1, a + 2); q++) { x += path[q] % nx; y += (path[q] / nx) | 0; n++; }
        return [x / n, y / n];
      };
      const b = avg(e), m = avg(pt(len[e] / 2)), tp = [path[0] % nx, (path[0] / nx) | 0];
      limbs.push({ path: path.slice(0, e + 1), rest: path.slice(e), len: len[e], rad: rl, b, c: [2 * m[0] - (b[0] + tp[0]) / 2, 2 * m[1] - (b[1] + tp[1]) / 2], t: tp });
    }

    // --- кому належить кожна клітинка: лапі чи тулубу
    const src = [];
    limbs.forEach((l, i) => l.path.forEach(k => src.push([k, -dt[k] * .95, i + 1])));
    limbs.forEach(l => l.rest.forEach(k => src.push([k, -dt[k], 0])));
    for (const k of cells) if (dt[k] > .62 * Rb && Math.hypot(k % nx - ci, ((k / nx) | 0) - cj) < Rb * 1.1) src.push([k, -dt[k], 0]);
    src.push([core, -Rb * 1.05, 0]);
    const lab = geo(mask, nx, ny, src).lab;
    const areaOf = new Float32Array(limbs.length + 1);
    for (const k of cells) if (lab[k] >= 0) areaOf[lab[k]]++;

    const bz = (l, t) => {
      const u = 1 - t;
      return [u * u * l.b[0] + 2 * u * t * l.c[0] + t * t * l.t[0], u * u * l.b[1] + 2 * u * t * l.c[1] + t * t * l.t[1]];
    };
    const proj = (l, x, y) => {
      let bt = 0, bd = 1e9;
      for (let s = 0; s <= 16; s++) { const q = bz(l, s / 16), d = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (d < bd) { bd = d; bt = s / 16; } }
      for (let st = 1 / 32; st > .004; st /= 2) for (const s of [bt - st, bt + st]) {
        if (s < 0 || s > 1) continue;
        const q = bz(l, s), d = (q[0] - x) ** 2 + (q[1] - y) ** 2;
        if (d < bd) { bd = d; bt = s; }
      }
      return bt;
    };
    let wgt = new Float32Array(N), l2 = new Int16Array(N).fill(-1);
    for (const k of cells) if (lab[k] > 0) {
      l2[k] = lab[k] - 1;
      wgt[k] = sstep(.02, .38, proj(limbs[lab[k] - 1], k % nx, (k / nx) | 0));
    }
    for (let it = 0; it < 5; it++) { // розтікання міток, щоб шкіра не рвалась на стиках
      const add = [];
      for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const k = j * nx + i;
        if (l2[k] >= 0) continue;
        for (const [dx, dy] of D8) { const q = k + dy * nx + dx; if (l2[q] >= 0) { add.push(k, l2[q], mask[k] ? 0 : wgt[q]); break; } }
      }
      for (let a = 0; a < add.length; a += 3) { l2[add[a]] = add[a + 1]; wgt[add[a]] = add[a + 2]; }
      const w2 = wgt.slice();
      for (const k of cells) {
        let s = wgt[k] * 2, n = 2;
        for (const [dx, dy] of D8) { const q = k + dy * nx + dx; if (mask[q]) { s += wgt[q]; n++; } }
        w2[k] = s / n;
      }
      wgt = w2;
    }

    // --- місцева система координат: нуль під тулубом, на рівні підошов
    const jb = j0 - .5, X = i => (i - ci) * cell, Y = j => (j - jb) * cell;
    const Wc = W * cell, Hc = H * cell, bx = v => [X(v[0]), Y(v[1])];
    const pageX = ox + ci * cell, pageY = oy + jb * cell;
    const zAt = (x, y) => {
      const i = clamp(Math.round(x / cell + ci), 0, nx - 1), j = clamp(Math.round(y / cell + jb), 0, ny - 1);
      return Math.sqrt(Math.max(0, F[j * nx + i])) * cell;
    };
    const dAt = (x, y) => {
      const i = clamp(Math.round(x / cell + ci), 0, nx - 1), j = clamp(Math.round(y / cell + jb), 0, ny - 1);
      return mask[j * nx + i] ? dt[j * nx + i] * cell : 0;
    };

    const L = limbs.map((l, i) => {
      const r = [...bx(l.b), ...bx(l.c), ...bx(l.t)];
      const dx = r[4] - r[0], dy = r[5] - r[1], d = Math.hypot(dx, dy) || 1e-3;
      const low = r[5] < .2 * Hc + .15 && dy / d < -.42;
      const top = !low && dy / d > .62 && r[1] > Y(cj) - Rb * cell * .2;
      return { r, len: Math.max(l.len * cell, d), rad: l.rad * cell, area: areaOf[i + 1] / area, kind: low ? 'leg' : top ? 'top' : 'arm', side: Math.sign(dx) || 1, ux: dx / d, uy: dy / d };
    });

    // --- очі: крапки, намальовані всередині, стають очима
    const dots = [];
    const lim = Math.min(1.5, .3 * Math.min(Wc, Hc) + .25);
    const isDot = new Set();
    for (const s of strokes) {
      const b = strokeBox(s), sz = Math.max(b.w, b.h) + s.w;
      const x = (b.x0 + b.x1) / 2 - pageX, y = (b.y0 + b.y1) / 2 - pageY;
      if (sz > lim || dAt(x, y) < sz * .5 + .05) continue;
      // усмішка — не око: око або крапка, або замкнене кружальце
      const raw = Math.max(b.w, b.h), n = s.p.length;
      if (raw > s.w * .55 && (Math.min(b.w, b.h) < raw * .5 || Math.hypot(s.p[0] - s.p[n - 2], s.p[1] - s.p[n - 1]) > raw * .55)) continue;
      isDot.add(s);
      const near = dots.find(d => Math.hypot(d.x - x, d.y - y) < Math.max(d.r, sz / 2) * 1.15);
      if (near) { if (sz / 2 > near.r) { near.r = sz / 2; near.x = x; near.y = y; } } else dots.push({ x, y, r: sz / 2 });
    }
    const inner = strokes.filter(s => {
      if (isDot.has(s)) return false;
      const b = strokeBox(s);
      let deep = 0;
      for (let i = 0; i < s.p.length; i += 2) if (dAt(s.p[i] - pageX, s.p[i + 1] - pageY) > s.w * .75) deep++;
      return deep > s.p.length / 2 * .8 && Math.max(b.w, b.h) < Math.max(Wc, Hc) * .6;
    });
    let eyes = dots.sort((a, b) => b.y - a.y).slice(0, MAX_EYES).map(d => ({ x: d.x, y: d.y, r: clamp(d.r * 1.12, .17, .95) }));
    const ownEyes = eyes.length > 0;
    if (!ownEyes) {
      let bk = core, b2 = -1;
      for (const k of cells) {
        if (dt[k] < .5 * Rb) continue;
        const j = (k / nx) | 0, s = dt[k] / Rb + 1.15 * (j - j0) / H - (thin ? .3 * Math.abs(k % nx - mx) / (W / 2) : 0);
        if (s > b2) { b2 = s; bk = k; }
      }
      const hx = X(bk % nx), hy = Y((bk / nx) | 0), hr = dt[bk] * cell, er = clamp(hr * .3, thin ? .21 : .13, .8);
      eyes = [{ x: hx - er * 1.12, y: hy + hr * .12, r: er }, { x: hx + er * 1.12, y: hy + hr * .12, r: er }];
    }
    const ex = eyes.reduce((s, e) => s + e.x, 0) / eyes.length, ey = eyes.reduce((s, e) => s + e.y, 0) / eyes.length;
    const er = eyes.reduce((s, e) => s + e.r, 0) / eyes.length;
    for (const e of eyes) e.z = Math.max(zAt(e.x, e.y), ownEyes ? 0 : zAt(ex, ey) * .75) - e.r * .32;
    let mouth = null;
    if (!inner.length) {
      const my2 = Math.min(...eyes.map(e => e.y)) - er * 2.1;
      if (dAt(ex, my2) > er * .5) mouth = { x: ex, y: my2, w: clamp(er * 1.05, .14, .8) };
    }

    // --- що це за звір
    const legs = L.filter(l => l.kind === 'leg').sort((a, b) => a.r[4] - b.r[4]);
    const arms = L.filter(l => l.kind === 'arm');
    const wings = arms.filter(l => l.rad / l.len > .2 && l.area > .07);
    const wl = wings.filter(l => l.side < 0), wr = wings.filter(l => l.side > 0);
    const asp = Wc / Hc;
    let type;
    if (wl.length && wr.length && wings.reduce((s, l) => s + l.area, 0) > .22) { type = 'fly'; wings.forEach(l => l.kind = 'wing'); }
    else if (legs.length >= 3 || (legs.length === 2 && asp > 1.45)) type = 'side';
    else if (legs.length === 2) type = 'walk';
    else if (legs.length === 1) type = 'hop';
    else if (!L.length && asp > .74 && asp < 1.36) type = 'roll';
    else if (asp > 1.45) type = 'worm';
    else type = 'hop';
    let fwd = 0;
    if (type === 'side' || type === 'worm') {
      const tail = arms.filter(l => l.kind === 'arm').sort((a, b) => b.len - a.len)[0];
      fwd = ex > .1 * Wc ? 1 : ex < -.1 * Wc ? -1 : tail ? -tail.side : 1;
      for (const l of L) if (l.kind === 'arm') l.kind = l.side === fwd ? 'top' : 'tail';
    }

    // --- сітка
    let fm = 0;
    for (let k = 0; k < N; k++) fm = Math.max(fm, F[k]);
    const zc = Math.ceil(Math.sqrt(fm)) + 1, nz = 2 * zc + 1, vol = new Float32Array(N * nz);
    for (let k = 0; k < nz; k++) { const z2 = (k - zc) * (k - zc); for (let q = 0; q < N; q++) vol[k * N + q] = F[q] - z2; }
    const net = surfaceNets(vol, nx, ny, nz), nv = net.pos.length / 3;
    const both = type === 'side' || type === 'worm';
    const SU = 14, SV = 10, sph = (SU + 1) * (SV + 1), ne = eyes.length * (both ? 2 : 1);
    const V = new Float32Array((nv + ne * sph) * 10), I = net.idx;
    const skinAt = (i, j, o) => {
      const a = clamp(Math.round(i), 0, nx - 1), b = clamp(Math.round(j), 0, ny - 1), k = b * nx + a, q = l2[k];
      const fi = clamp(Math.floor(i), 0, nx - 2), fj = clamp(Math.floor(j), 0, ny - 2), u = i - fi, v = j - fj, z = fj * nx + fi;
      const w = q < 0 ? 0 : (wgt[z] * (1 - u) + wgt[z + 1] * u) * (1 - v) + (wgt[z + nx] * (1 - u) + wgt[z + nx + 1] * u) * v;
      V[o + 6] = q < 0 ? 0 : q; V[o + 7] = q < 0 ? 0 : proj(limbs[q], i, j); V[o + 8] = w;
    };
    for (let a = 0; a < nv; a++) {
      const i = net.pos[a * 3], j = net.pos[a * 3 + 1], z = net.pos[a * 3 + 2] - zc, o = a * 10;
      const fi = clamp(Math.floor(i), 1, nx - 3), fj = clamp(Math.floor(j), 1, ny - 3), u = i - fi, v = j - fj;
      let gx = 0, gy = 0;
      for (const [di, dj, w] of [[0, 0, (1 - u) * (1 - v)], [1, 0, u * (1 - v)], [0, 1, (1 - u) * v], [1, 1, u * v]]) {
        const k = (fj + dj) * nx + fi + di;
        gx += w * (F[k + 1] - F[k - 1]) / 2; gy += w * (F[k + nx] - F[k - nx]) / 2;
      }
      const nl = Math.hypot(gx, gy, 2 * z) || 1;
      V[o] = X(i); V[o + 1] = Y(j); V[o + 2] = z * cell;
      V[o + 3] = -gx / nl; V[o + 4] = -gy / nl; V[o + 5] = 2 * z / nl;
      skinAt(i, j, o); V[o + 9] = 0;
    }
    let vb = nv;
    for (let s = 0; s < (both ? 2 : 1); s++) eyes.forEach((e, n) => {
      for (let b = 0; b <= SV; b++) for (let a = 0; a <= SU; a++) {
        const th = b / SV * Math.PI, ph = a / SU * Math.PI * 2, o = (vb + b * (SU + 1) + a) * 10;
        V[o] = e.x; V[o + 1] = e.y; V[o + 2] = s ? -e.z : e.z;
        V[o + 3] = Math.sin(th) * Math.cos(ph); V[o + 4] = Math.cos(th); V[o + 5] = Math.sin(th) * Math.sin(ph);
        skinAt(e.x / cell + ci, e.y / cell + jb, o); V[o + 9] = 1 + n + s * 10;
      }
      for (let b = 0; b < SV; b++) for (let a = 0; a < SU; a++) {
        const q = vb + b * (SU + 1) + a;
        I.push(q, q + 1, q + SU + 1, q + 1, q + SU + 2, q + SU + 1);
      }
      vb += sph;
    });

    // --- шкура: той самий малюнок
    let main = strokes[0], ma = -1;
    for (const s of strokes) { const b = strokeBox(s), a = (b.w + .2) * (b.h + .2); if (a > ma) { ma = a; main = s; } }
    const col = INKS[main.c] || INKS[5];
    const tw = (nx - 1) * cell, th = (ny - 1) * cell, sc = 512 / Math.max(tw, th);
    const cv = document.createElement('canvas');
    cv.width = Math.round(tw * sc); cv.height = Math.round(th * sc);
    const g = cv.getContext('2d');
    g.fillStyle = col.ink; g.fillRect(0, 0, cv.width, cv.height);
    const sm = document.createElement('canvas'); sm.width = nx; sm.height = ny;
    const sg = sm.getContext('2d'), im = sg.createImageData(nx, ny), fc = parseInt(col.fill.slice(1), 16);
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const o = ((ny - 1 - j) * nx + i) * 4, k = j * nx + i;
      im.data[o] = fc >> 16; im.data[o + 1] = fc >> 8 & 255; im.data[o + 2] = fc & 255;
      im.data[o + 3] = mask[k] && dt[k] > 1.6 ? 255 : 0;
    }
    sg.putImageData(im, 0, 0);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(sm, 0, 0, nx, ny, -.5 * sc * cell, -.5 * sc * cell, nx * cell * sc, ny * cell * sc);
    g.lineCap = g.lineJoin = 'round';
    for (const s of strokes) {
      if (ownEyes && isDot.has(s)) continue;
      g.strokeStyle = g.fillStyle = (INKS[s.c] || col).ink;
      g.lineWidth = s.w * sc;
      inkPath(g, s.p, x => (x - ox) * sc, y => cv.height - (y - oy) * sc, s.w * sc);
    }

    const li = legs.map(l => L.indexOf(l));
    return {
      V, I: nv + ne * sph > 65535 ? new Uint32Array(I) : new Uint16Array(I),
      limbs: L, legs: li, eyes, both, mouth, type, fwd,
      W: Wc, H: Hc, area: area * cell * cell, R: Rb * cell, core: [0, Y(cj)], maxZ: Math.sqrt(fm) * cell,
      legLen: legs.length ? legs.reduce((s, l) => s + l.len, 0) / legs.length : 0,
      tex: cv, uv: [X(0), Y(0), tw, th], col, page: [pageX, pageY],
      left: X(i0), right: X(i1),
    };
  }

  // Плавна лінія фломастера через точки
  function inkPath(g, p, fx, fy, w) {
    const n = p.length;
    g.beginPath();
    if (n <= 2) { g.arc(fx(p[0]), fy(p[1]), w / 2, 0, 7); g.fill(); return; }
    g.moveTo(fx(p[0]), fy(p[1]));
    for (let i = 2; i < n - 2; i += 2) g.quadraticCurveTo(fx(p[i]), fy(p[i + 1]), fx((p[i] + p[i + 2]) / 2), fy((p[i + 1] + p[i + 3]) / 2));
    g.lineTo(fx(p[n - 2]), fy(p[n - 1]));
    g.stroke();
  }

  return { buildAll, surfaceNets, inkPath, clamp, sstep, MAX_LIMBS, MAX_EYES };
})();
