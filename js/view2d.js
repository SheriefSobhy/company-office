import { COLORS, makeLayout, deskPos, spotFor, Mover, shortName } from './layout.js';

const SHIRTS = ['#e0736a', '#6aa6e0', '#b58be0', '#e0b46a', '#6ae0c4', '#e06ab0'];

export function create2D(container, api) {
  const cv = document.createElement('canvas');
  cv.style.cssText = 'width:100%;height:100%;display:block;touch-action:manipulation';
  container.appendChild(cv);
  const ctx = cv.getContext('2d');
  let L = makeLayout(false), agents = [], movers = new Map(), s = 1, ox = 0, oy = 0, cw = 0, ch = 0;
  let running = false, last = 0, t = 0;

  function resize() {
    const r = container.getBoundingClientRect();
    if (!r.width || !r.height) return;
    cw = r.width; ch = r.height;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr);
    const portrait = cw / ch < 0.9;
    if (portrait !== L.portrait) { L = makeLayout(portrait); snapAll(); }
    s = Math.min(cw / L.W, ch / L.H);
    ox = (cw - L.W * s) / 2; oy = (ch - L.H * s) / 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function snapAll() { agents.forEach((a, i) => movers.get(a.id)?.snap(L, spotFor(L, i, a.status))); }
  function setAgents(list) {
    agents = list.slice(0, 12); list = agents; // only 12 desks
    list.forEach((a, i) => {
      const sp = spotFor(L, i, a.status), m = movers.get(a.id);
      if (!m) movers.set(a.id, new Mover(L, sp)); else m.go(sp);
    });
  }

  const rr = (x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); };
  function drawRoom() {
    ctx.fillStyle = '#1b1f27'; ctx.fillRect(0, 0, cw, ch);
    ctx.save(); ctx.translate(ox, oy); ctx.scale(s, s);
    ctx.fillStyle = '#d9cfbd'; rr(0, 0, L.W, L.H, 3); ctx.fill();
    ctx.strokeStyle = '#8a7f6d'; ctx.lineWidth = 1; ctx.stroke();
    ctx.fillStyle = '#c9bfab'; ctx.fillRect(2, L.corridor - 4, L.W - 4, 8); // corridor
    // desks
    agents.forEach((a, i) => {
      const d = deskPos(L, i), m = movers.get(a.id);
      ctx.fillStyle = '#9b7653'; rr(d.x - 9, d.y - 5, 18, 10, 1); ctx.fill();
      const lit = a.status === 'working' && m && m.seated;
      if (lit) { const g = ctx.createRadialGradient(d.x, d.y, 1, d.x, d.y, 11); const al = 0.35 + 0.15 * Math.sin(t * 6);
        g.addColorStop(0, `rgba(52,209,122,${al})`); g.addColorStop(1, 'rgba(52,209,122,0)'); ctx.fillStyle = g; ctx.fillRect(d.x - 12, d.y - 12, 24, 24); }
      ctx.fillStyle = '#444b57'; rr(d.x - 4, d.y - 3, 8, 5, 0.8); ctx.fill();            // laptop
      ctx.fillStyle = lit ? COLORS.working : '#222831'; rr(d.x - 3.2, d.y - 2.4, 6.4, 3.2, 0.5); ctx.fill();
      ctx.fillStyle = '#6b5640'; ctx.beginPath(); ctx.arc(d.x, d.y + 11, 3.2, 0, 7); ctx.fill(); // chair
    });
    // coffee area
    const area = (x0, color, label) => {
      const w = L.ca * 11 + 8, h = L.areaRows * 9 + 14;
      ctx.fillStyle = color; rr(x0, L.areaTop, w, h, 2); ctx.fill();
      ctx.fillStyle = '#6a604f'; ctx.font = '3px sans-serif'; ctx.textAlign = 'left'; ctx.fillText(label, x0 + 2, L.areaTop + 4);
    };
    area(L.coffeeX, '#bfa98a', 'COFFEE');
    ctx.fillStyle = '#5a4a3a'; rr(L.coffeeX + 28, L.areaTop + 0.8, 12, 3.4, 0.8); ctx.fill();
    ctx.fillStyle = '#c4522f'; ctx.fillRect(L.coffeeX + 34, L.areaTop + 1.4, 4, 2.2);
    area(L.loungeX, '#8aa6c9', 'LOUNGE');
    ctx.fillStyle = '#4c6a95'; rr(L.loungeX + 24, L.areaTop + 0.8, 18, 3.4, 1); ctx.fill(); // sofa
    ctx.fillStyle = '#4f8f4f'; ctx.beginPath(); ctx.arc(L.W - 5, L.H - 5, 3, 0, 7); ctx.fill(); // plant
    ctx.restore();
  }

  function drawAgent(a, i, m) {
    const x = m.x, y = m.y, c = COLORS[a.status] || COLORS.idle, shirt = SHIRTS[i % SHIRTS.length];
    const ph = t * 10 + i, walking = m.walking;
    const bob = walking ? Math.abs(Math.sin(ph)) * 0.8 : 0;
    const pose = walking ? 'walk' : m.spot.pose;
    ctx.fillStyle = 'rgba(0,0,0,0.18)'; ctx.beginPath(); ctx.ellipse(x, y + 1.2, 3, 1.3, 0, 0, 7); ctx.fill();
    const by = y - bob;
    if (walking) { ctx.strokeStyle = '#3a3f4a'; ctx.lineWidth = 1.1; const sw = Math.sin(ph) * 1.2;
      ctx.beginPath(); ctx.moveTo(x - 1, by - 1); ctx.lineTo(x - 1 + sw, y + 1); ctx.moveTo(x + 1, by - 1); ctx.lineTo(x + 1 - sw, y + 1); ctx.stroke(); }
    // arms
    ctx.strokeStyle = shirt; ctx.lineWidth = 1.2; ctx.lineCap = 'round';
    ctx.beginPath();
    if (pose === 'sit') { const w = Math.sin(t * 14 + i) * 0.9, w2 = Math.cos(t * 17 + i) * 0.9; // typing
      ctx.moveTo(x - 2.4, by - 2); ctx.lineTo(x - 1.6 + w, by - 6.5); ctx.moveTo(x + 2.4, by - 2); ctx.lineTo(x + 1.6 + w2, by - 6.5); }
    else if (pose === 'wait') { const w = Math.sin(t * 8 + i) * 1.2;
      ctx.moveTo(x - 2.4, by - 2); ctx.lineTo(x - 2.6, by + 1); ctx.moveTo(x + 2.4, by - 2); ctx.lineTo(x + 3.6 + w, by - 9); }
    else if (pose === 'walk') { const sw = Math.sin(ph) * 1.4; ctx.moveTo(x - 2.4, by - 2); ctx.lineTo(x - 2.6, by + 0.5 + sw); ctx.moveTo(x + 2.4, by - 2); ctx.lineTo(x + 2.6, by + 0.5 - sw); }
    else if (pose === 'idle') { ctx.moveTo(x - 2.4, by - 2); ctx.lineTo(x - 2.6, by + 1); ctx.moveTo(x + 2.4, by - 2); ctx.lineTo(x + 2.2, by - 0.5); }
    else { ctx.moveTo(x - 2.4, by - 2); ctx.lineTo(x - 3.4, by + 0.5); ctx.moveTo(x + 2.4, by - 2); ctx.lineTo(x + 3.4, by + 0.5); }
    ctx.stroke();
    ctx.fillStyle = shirt; rr(x - 2.6, by - 3.2, 5.2, 5.2, 1.5); ctx.fill();               // body
    ctx.fillStyle = '#f0cfa8'; ctx.beginPath(); ctx.arc(x + (pose === 'lounge' ? 0.6 : 0), by - 4.6, 2.2, 0, 7); ctx.fill(); // head
    if (pose === 'idle') { ctx.fillStyle = '#fff'; ctx.fillRect(x + 1.6, by - 0.5, 1.5, 1.5); ctx.fillStyle = '#7b4a2a'; ctx.fillRect(x + 1.8, by - 0.2, 1.1, 0.5); }
    // status marker
    const my = by - 9.5 - (a.status === 'waiting' ? Math.abs(Math.sin(t * 5)) * 1.2 : 0);
    ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, my, a.status === 'waiting' ? 2.4 : 1.6, 0, 7); ctx.fill();
    if (a.status === 'waiting') { ctx.fillStyle = '#222'; ctx.font = 'bold 3.2px sans-serif'; ctx.textAlign = 'center'; ctx.fillText('!', x, my + 1.2); }
    if (a.id === api.getSelected()) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.arc(x, by - 2, 6.5, 0, 7); ctx.stroke(); }
    // name label
    ctx.font = `${Math.max(2.8, 8 / s)}px sans-serif`; ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(20,24,32,0.75)'; const nm = shortName(a.name), tw = ctx.measureText(nm).width;
    const fs = Math.max(2.8, 8 / s);
    rr(x - tw / 2 - 0.8, y + 2, tw + 1.6, fs + 0.8, 1); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(nm, x, y + 2 + fs * 0.9);
  }

  function frame(now) {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000 || 0); last = now; t += dt;
    drawRoom();
    ctx.save(); ctx.translate(ox, oy); ctx.scale(s, s);
    const order = agents.map((a, i) => ({ a, i, m: movers.get(a.id) })).filter((o) => o.m);
    order.forEach((o) => o.m.update(dt));
    order.sort((p, q) => p.m.y - q.m.y).forEach((o) => drawAgent(o.a, o.i, o.m));
    ctx.restore();
    requestAnimationFrame(frame);
  }

  cv.addEventListener('click', (e) => {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left - ox) / s, y = (e.clientY - r.top - oy) / s;
    let best = null, bd = 8 + 6 / s;
    for (const a of agents) { const m = movers.get(a.id); if (!m) continue; const d = Math.hypot(m.x - x, m.y - 2 - y); if (d < bd) { bd = d; best = a.id; } }
    api.onPick(best);
  });
  new ResizeObserver(resize).observe(container);

  return {
    setAgents,
    show() { cv.style.display = 'block'; resize(); snapAll(); running = true; last = performance.now(); requestAnimationFrame(frame); },
    hide() { running = false; cv.style.display = 'none'; },
    resize
  };
}
