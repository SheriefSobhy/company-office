// The bottom card, the list and the name tags. All labels are set with textContent only.
import { isBusy, joinDot, duration, ago, productColor } from './data.js';

export const COLORS = { working: '#34d17a', waiting: '#ffcc33', idle: '#9aa0a8', done: '#4c8dff' };
const el = (tag, cls, content) => { const d = document.createElement(tag); if (cls) d.className = cls; if (content !== undefined) d.textContent = content; return d; };

export function createCard(onPick, onDemo, onToggle) {
  const card = document.getElementById('card'), toggle = document.getElementById('toggle'), demoBtn = document.getElementById('demo');
  const busyHead = document.getElementById('busyHead'), busyEl = document.getElementById('busy'), idleBox = document.getElementById('idleBox'),
    idleEl = document.getElementById('idle'), recentEl = document.getElementById('recent'), emptyEl = document.getElementById('empty'),
    conn = document.getElementById('conn'), sum = document.getElementById('sum');
  const setOpen = (open) => { card.classList.toggle('open', open); toggle.textContent = open ? '▼' : '▲'; toggle.setAttribute('aria-expanded', String(open)); };
  setOpen(false);
  document.getElementById('cardTop').onclick = () => onToggle();
  demoBtn.onclick = () => onDemo();
  const sigs = new Map();
  const fill = (node, data, build) => { const s = JSON.stringify(data); if (sigs.get(node) === s) return; sigs.set(node, s); node.replaceChildren(...build(data)); };
  const rowData = (s) => ({
    key: s.key, name: s.name, status: s.status,
    pill: isBusy(s) && s.product && s.product !== '-' ? productColor(s.product) : '',
    line: isBusy(s) ? joinDot(s.status === 'waiting' ? 'Waiting for you' : s.task, s.product) : joinDot(s.status, s.role),
    sub: isBusy(s) && s.since ? duration(s.since) : '',
  });
  const row = (r) => {
    const b = el('button', 'agent'); b.type = 'button';
    const dot = el('i'); dot.style.setProperty('--d', COLORS[r.status]);
    const meta = el('span', 'meta'), line = el('span', 'line');
    if (r.pill) { const p = el('span', 'pill'); p.style.setProperty('--pc', r.pill); line.append(p); }
    line.append(r.line);
    meta.append(el('span', 'name', r.name), line);
    b.append(dot, meta, el('span', 'sub', r.sub));
    b.onclick = () => { onPick(r.key); if (matchMedia('(max-width: 600px), (max-height: 500px)').matches && !card.classList.contains('far')) setOpen(false); };
    return b;
  };
  let last = null;
  function render(state) {
    last = state;
    const waiting = state.agents.filter((s) => s.status === 'waiting').sort((a, b) => (a.since || Infinity) - (b.since || Infinity));
    const busy = [...waiting, ...state.agents.filter((s) => s.status === 'working')];
    const idle = state.agents.filter((s) => !isBusy(s));
    conn.textContent = state.conn; document.getElementById('connDot').classList.toggle('ok', state.ok && !state.stale);
    document.getElementById('connDot').classList.toggle('stale', state.ok && state.stale);
    sum.textContent = state.agents.length ? joinDot(`${busy.length} working`, waiting.length ? `${waiting.length} waiting for you` : '', `${idle.length} idle`) : '';
    emptyEl.hidden = state.agents.length > 0;
    busyHead.hidden = !state.agents.length; busyHead.textContent = `Working now (${busy.length})`;
    fill(busyEl, busy.map(rowData), (rows) => rows.map(row));
    idleBox.hidden = !idle.length; idleBox.querySelector('summary').textContent = `Idle (${idle.length})`;
    fill(idleEl, idle.map(rowData), (rows) => rows.map(row));
    const recent = state.recent.map((r) => joinDot(`${r.name} finished ${r.product && r.product !== '-' ? r.product : 'a task'}`, ago(r.ts)));
    fill(recentEl, recent, (lines) => (lines.length ? [el('div', 'head', 'Recent'), ...lines.map((l) => el('div', '', l))] : []));
    demoBtn.textContent = state.demo ? 'Stop demo mode' : 'Start demo mode';
  }
  setInterval(() => last && render(last), 30000);   // keeps "25 min" and "10 min ago" current
  return { render, setOpen };
}

// ---------------------------------------------------------------- name tags
// Near: full tags. Whole office: name only for working and waiting people, a coloured dot for the others.
// A tag with no free place inside the picture becomes a dot, so tags never overlap.
export function createTags() {
  const layer = document.getElementById('tags'), leads = document.getElementById('leads');
  const tags = new Map();
  function make(key) {
    const box = el('div', 'tag'), head = el('b'), dot = el('i'), name = el('span'), sub = el('small');
    head.append(dot, name); box.append(head, sub); layer.append(box);
    const line = document.createElementNS('http://www.w3.org/2000/svg', 'line'); leads.append(line);
    return { key, box, dot, name, sub, line, sig: '', w: 0, h: 0, dx: null, dy: null, at: null };
  }
  function info(t, s, mode) {
    const sig = s.name + '|' + s.status + '|' + s.task + '|' + s.product + '|' + mode;
    if (sig === t.sig) return;
    t.sig = sig;
    t.name.textContent = s.name;
    t.dot.style.setProperty('--d', COLORS[s.status]);
    t.box.className = 'tag ' + s.status + ' ' + mode;
    t.sub.textContent = s.status === 'working' ? joinDot(s.task, s.product) : s.status === 'waiting' ? 'Waiting for you' : '';
    t.w = t.box.offsetWidth; t.h = t.box.offsetHeight;
  }
  const rank = { waiting: 0, working: 1, idle: 2, done: 2 };
  const hide = (t) => { t.box.style.visibility = t.line.style.visibility = 'hidden'; t.dx = null; t.at = null; };
  // items: {key, session, x, y (head, screen px)} for people in view. area: where tags may go.
  // blocked: screen boxes (hint, card) that no tag may cover
  function layout(items, area, small, blocked = []) {
    const seen = new Set();
    for (const it of items) {
      seen.add(it.key);
      let t = tags.get(it.key);
      if (!t) tags.set(it.key, t = make(it.key));
      it.t = t;
    }
    for (const [k, t] of tags) if (!seen.has(k)) hide(t);
    items.sort((a, b) => rank[a.session.status] - rank[b.session.status] || (a.key < b.key ? -1 : 1));
    const face = small ? { w: 10, h: 24 } : { w: 20, h: 26 };       // whole office: keep the whole tiny person clear
    const placed = items.map((it) => ({ l: it.x - face.w / 2, t: it.y, ...face, key: it.key }));     // keep tags off faces
    for (const b of blocked) placed.push({ l: b.left, t: b.top, w: b.width, h: b.height, key: '!' });
    const gap = small ? 1 : 2, reach = small ? 80 : 300, stepSize = small ? 6 : 10;
    const free = (l, t, w, h, key) => !placed.some((r) => r.key !== key && l < r.l + r.w + gap && l + w + gap > r.l && t < r.t + r.h + gap && t + h + gap > r.t);
    for (const it of items) {
      const t = it.t, busy = isBusy(it.session);
      let mode = small ? (busy ? 'name' : 'dot') : 'full', best = null;
      for (;;) {
        info(t, it.session, mode);
        const w = t.w, h = t.h, lift = mode === 'dot' ? 1 : small ? 4 : 6;
        const cl = (l) => Math.min(Math.max(l, area.left + 2), area.right - w - 2), ct = (y) => Math.min(Math.max(y, area.top + 2), area.bottom - h - 2);
        const tryAt = (dx, dy) => {
          const l = cl(it.x - w / 2 + dx), y = ct(it.y - h - lift + dy);
          const cost = Math.abs(l + w / 2 - it.x) + Math.abs(y + h + lift - it.y) * (y + h > it.y ? 2 : 1);
          if ((!best || cost < best.cost) && free(l, y, w, h, it.key)) best = { l, t: y, cost, w, h };
        };
        // last frame's place first, so tags do not jump around
        if (t.dx !== null && t.was === mode) { tryAt(t.dx, t.dy); if (best) best.cost -= 14; }
        const far = mode === 'dot' ? 24 : reach;
        for (let r = 0; r <= far && !(best && best.cost < r - 14); r += mode === 'dot' ? 4 : stepSize) {
          for (let a = 0; a < 16; a++) tryAt(Math.cos(a * Math.PI / 8) * r * 1.2, Math.sin(a * Math.PI / 8) * r);
        }
        if (best || mode === 'dot') break;
        mode = 'dot';
      }
      if (!best) { hide(t); continue; }
      t.was = mode; t.at = best;
      t.dx = best.l - (it.x - best.w / 2); t.dy = best.t - (it.y - best.h - (mode === 'dot' ? 1 : small ? 4 : 6));
      placed.push({ l: best.l, t: best.t, w: best.w, h: best.h, key: '#' + it.key });
      t.box.style.visibility = 'visible';
      t.box.style.transform = `translate(${best.l.toFixed(1)}px,${best.t.toFixed(1)}px)`;
      t.line.style.visibility = mode === 'dot' ? 'hidden' : 'visible';
      const ax = Math.min(Math.max(it.x, best.l + 4), best.l + best.w - 4), ay = it.y > best.t + best.h / 2 ? best.t + best.h : best.t;
      t.line.setAttribute('x1', ax); t.line.setAttribute('y1', ay); t.line.setAttribute('x2', it.x); t.line.setAttribute('y2', it.y);
    }
  }
  // which tag is under a tap
  function hit(x, y) {
    for (const t of tags.values()) if (t.at && x > t.at.l - 4 && x < t.at.l + t.at.w + 4 && y > t.at.t - 4 && y < t.at.t + t.at.h + 4) return t.key;
    return null;
  }
  return { layout, hit };
}
