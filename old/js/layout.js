// Shared office layout and walking logic for the 2D and 3D views.
export const COLORS = { working: '#34d17a', waiting: '#ffcc33', idle: '#9aa0a8', done: '#4c8dff' };
export const SHORT = {
  'Ops Manager': 'Ops', 'Developer': 'Dev', 'Designer': 'Designer', 'QA': 'QA',
  'Game Designer': 'Game', 'Product Planner': 'Planner', 'Market Researcher': 'Market',
  'Growth Manager': 'Growth', 'Technical Artist': 'Tech Art', 'Animation and Feel': 'Anim',
  'Audio Designer': 'Audio', 'Performance Engineer': 'Perf'
};
export const shortName = (n) => SHORT[n] || String(n).split(' ')[0];

// portrait=true gives a tall layout (4 desk columns) for phones.
export function makeLayout(portrait) {
  const cols = portrait ? 4 : 6, rows = portrait ? 3 : 2;
  const W = cols * 26 + 6;
  const corridor = 20 + (rows - 1) * 28 + 28;
  const ca = portrait ? 4 : 6;                 // columns in coffee/lounge grid
  const areaTop = corridor + 8;
  const areaRows = 12 / ca;
  const H = areaTop + areaRows * 9 + 16;
  const gaps = [3];
  for (let c = 0; c < cols; c++) gaps.push(16 + c * 26 + 13);
  return { portrait, cols, rows, W, H, corridor, ca, areaTop, areaRows, gaps,
    coffeeX: 8, loungeX: W / 2 + 6 };
}
export function deskPos(L, i) { return { x: 16 + (i % L.cols) * 26, y: 20 + Math.floor(i / L.cols) * 28 }; }
export function spotFor(L, i, status) {
  const d = deskPos(L, i);
  const k = i, cx = k % L.ca, cy = Math.floor(k / L.ca);
  const slot = (x0) => ({ x: x0 + 6 + cx * 11, y: L.areaTop + 8 + cy * 9 });
  if (status === 'working') return { x: d.x, y: d.y + 9, pose: 'sit', face: [0, -1] };
  if (status === 'waiting') return { x: d.x + 13, y: d.y + 8, pose: 'wait', face: [-0.5, -1] };
  if (status === 'done') return { ...slot(L.loungeX), pose: 'lounge', face: [0, 1] };
  return { ...slot(L.coffeeX), pose: 'idle', face: [0, 1] };
}

// Moves a character along waypoints (aisles between desks, then the corridor).
export class Mover {
  constructor(L, spot) { this.L = L; this.x = spot.x; this.y = spot.y; this.path = []; this.spot = spot; this.dir = spot.face; this.walking = false; }
  snap(L, spot) { this.L = L; this.x = spot.x; this.y = spot.y; this.path = []; this.spot = spot; this.dir = spot.face; this.walking = false; }
  nearestGap(x) { let b = this.L.gaps[0]; for (const g of this.L.gaps) if (Math.abs(g - x) < Math.abs(b - x)) b = g; return b; }
  go(spot) {
    const L = this.L, c = L.corridor, p = [];
    this.spot = spot;
    if (Math.hypot(spot.x - this.x, spot.y - this.y) < 0.5 && !this.path.length) return;
    if (this.y < c - 2) { const g = this.nearestGap(this.x); p.push([g, this.y], [g, c]); } else p.push([this.x, c]);
    if (spot.y < c - 2) { const g = this.nearestGap(spot.x); p.push([g, c], [g, spot.y], [spot.x, spot.y]); }
    else p.push([spot.x, c], [spot.x, spot.y]);
    this.path = p;
  }
  update(dt, speed = 22) {
    let left = speed * dt;
    this.walking = this.path.length > 0;
    while (left > 0 && this.path.length) {
      const [tx, ty] = this.path[0], dx = tx - this.x, dy = ty - this.y, d = Math.hypot(dx, dy);
      if (d < 1e-4) { this.path.shift(); continue; }
      if (d <= left) { this.x = tx; this.y = ty; left -= d; this.path.shift(); }
      else { this.x += dx / d * left; this.y += dy / d * left; this.dir = [dx / d, dy / d]; left = 0; }
    }
    if (!this.path.length) { this.walking = false; this.dir = this.spot.face; }
  }
  get seated() { return !this.walking && (this.spot.pose === 'sit' || this.spot.pose === 'lounge'); }
}
