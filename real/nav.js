// Walking routes on the floor grid exported from Blender (A* + straightening + rounded corners).
export function createNav(n, radius) {
  const { x0, z0, cell, w, h } = n;
  const solid = new Uint8Array(w * h);
  n.rows.forEach((row, j) => { for (let i = 0; i < w; i++) solid[j * w + i] = row[i] === '1' ? 1 : 0; });
  const clear = new Float32Array(w * h).fill(9);          // distance to the nearest thing, in cells
  for (let k = 0; k < solid.length; k++) if (solid[k]) clear[k] = 0;
  const relax = (k, i, j, di, dj, c) => { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < w && b < h) clear[k] = Math.min(clear[k], clear[b * w + a] + c); };
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const k = j * w + i; relax(k, i, j, -1, 0, 1); relax(k, i, j, 0, -1, 1); relax(k, i, j, -1, -1, 1.41); relax(k, i, j, 1, -1, 1.41); }
  for (let j = h - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { const k = j * w + i; relax(k, i, j, 1, 0, 1); relax(k, i, j, 0, 1, 1); relax(k, i, j, 1, 1, 1.41); relax(k, i, j, -1, 1, 1.41); }
  const R = radius / cell;
  const idx = (x, z) => {
    const i = Math.min(w - 1, Math.max(0, Math.floor((x - x0) / cell))), j = Math.min(h - 1, Math.max(0, Math.floor((z - z0) / cell)));
    return j * w + i;
  };
  const pos = (k) => [x0 + (k % w + 0.5) * cell, z0 + (Math.floor(k / w) + 0.5) * cell];
  const clearance = (x, z) => clear[idx(x, z)] * cell;

  // people: [x, z] of others who should be walked around
  function path(from, to, people = []) {
    const S = idx(...from), G = idx(...to);
    const extra = new Float32Array(w * h);
    for (const [px, pz] of people) {
      const r = Math.ceil(0.6 / cell), c = idx(px, pz), ci = c % w, cj = Math.floor(c / w);
      for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) {
        const a = ci + i, b = cj + j, d = Math.hypot(i, j) * cell;
        if (a >= 0 && b >= 0 && a < w && b < h && d < 0.6) extra[b * w + a] = Math.max(extra[b * w + a], (0.6 - d) * 60);
      }
    }
    // near the two ends (beside a chair, a sofa...) people may pass closer than usual
    const ends = (k) => { const [x, z] = pos(k); return Math.min(Math.hypot(x - from[0], z - from[1]), Math.hypot(x - to[0], z - to[1])); };
    const cost = (k) => {
      const c = clear[k], near = ends(k) < 0.55;
      if (c < R && !near) return Infinity;
      if (solid[k] && !near) return Infinity;
      return 1 + (solid[k] ? 40 : 0) + Math.max(0, R + 2 - c) * 0.8 + extra[k];
    };
    const g = new Float32Array(w * h).fill(Infinity), back = new Int32Array(w * h).fill(-1), heap = [];
    const push = (k, f) => { heap.push([f, k]); let i = heap.length - 1; while (i) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return top[1]; };
    const gi = G % w, gj = Math.floor(G / w);
    g[S] = 0; push(S, 0);
    while (heap.length) {
      const k = pop(); if (k === G) break;
      const i = k % w, j = Math.floor(k / w);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= w || b >= h) continue;
        const m = b * w + a, c = cost(m); if (c === Infinity) continue;
        const ng = g[k] + (di && dj ? 1.41 : 1) * c;
        if (ng < g[m]) { g[m] = ng; back[m] = k; push(m, ng + Math.hypot(a - gi, b - gj)); }
      }
    }
    if (back[G] < 0 && G !== S) return [from, to];
    const cells = [G]; while (cells[0] !== S && back[cells[0]] >= 0) cells.unshift(back[cells[0]]);
    const pts = cells.map(pos); pts[0] = from; pts[pts.length - 1] = to;
    // straighten: skip points while the straight line stays as free as the route
    const see = (a, b, limit) => {
      const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell * 0.5));
      for (let i = 0; i <= n; i++) { const k = idx(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n); if (cost(k) > limit) return false; }
      return true;
    };
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1;) {
      let j = pts.length - 1;
      while (j > i + 1 && !see(pts[i], pts[j], 1.9)) j--;
      out.push(pts[j]); i = j;
    }
    // round the corners
    let p = out;
    for (let r = 0; r < 2; r++) {
      const q = [p[0]];
      for (let i = 1; i < p.length - 1; i++) {
        const [a, b, c] = [p[i - 1], p[i], p[i + 1]];
        const cut = (u, v) => { const d = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, k = Math.min(r ? 0.18 : 0.4, d / 2.2) / d; return [u[0] + (v[0] - u[0]) * k, u[1] + (v[1] - u[1]) * k]; };
        q.push(cut(b, a), cut(b, c));
      }
      q.push(p[p.length - 1]); p = q;
    }
    return p;
  }
  return { path, clearance };
}
