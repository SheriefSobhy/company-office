// Company data: same format and same rules as the 2.5D page.
export const FIXED_IDS = ['ops', 'dev', 'designer', 'qa', 'gamedesigner', 'planner', 'researcher', 'growth', 'techartist', 'animfeel', 'audio', 'perf'];
const STATUSES = ['working', 'waiting', 'idle', 'done'];
export const isBusy = (s) => s.status === 'working' || s.status === 'waiting';
export const joinDot = (...p) => p.filter((x) => x && x !== '-').join(' · ');
const KNOWN_COLORS = new Map([['App 1', '#4f9de0'], ['Game 1', '#4fbf6b'], ['Game 2', '#e0a84f'], ['Game 3', '#d94f8a'],
  ['Game 4', '#9b6fe0'], ['Office', '#2bb3a0'], ['Tool 1', '#e0604f'], ['Company', '#9aa0a8'], ['-', '#5c6472'], ['', '#5c6472']]);
export const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export const productColor = (code) => KNOWN_COLORS.get(code) ?? `hsl(${hash(code) % 360} 65% 62%)`;
export const nowSec = () => Date.now() / 1000;
export function duration(since) {
  const m = Math.max(0, Math.floor((nowSec() - since) / 60));
  if (m < 1) return 'under 1 min';
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`;
}
export function ago(ts) {
  const m = Math.max(0, Math.floor((nowSec() - ts) / 60));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  return m < 1440 ? `${Math.floor(m / 60)} h ago` : `${Math.floor(m / 1440)} d ago`;
}
const text = (v) => (typeof v === 'string' ? v : '');
const stamp = (v) => (Number.isFinite(v) && v > 0 ? v : 0);
// Extra copies get a new id when the set of agents changes ("dev-2-abcd"): drop the tag, so the person stays.
const keyOf = (id) => id.replace(/^([a-z]+-\d+)-[0-9a-f]{4}$/, '$1');
export function cleanAgents(list) {
  const out = new Map();
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || !a.id) continue;
    const id = String(a.id), key = keyOf(id);
    out.set(key, { key, id, name: text(a.name) || id, role: text(a.role), task: text(a.task), product: text(a.product),
      status: STATUSES.includes(a.status) ? a.status : 'idle', since: stamp(a.since) });
  }
  const order = (s) => { const i = FIXED_IDS.indexOf(s.key); return i < 0 ? 100 : i; };
  return [...out.values()].sort((a, b) => order(a) - order(b) || (a.key < b.key ? -1 : 1));
}
const cleanRecent = (list) => (Array.isArray(list) ? list : [])
  .filter((r) => r && text(r.name) && stamp(r.ts)).map((r) => ({ name: r.name, product: text(r.product), ts: r.ts })).slice(0, 5);

const DEMO = [['ops', 'Ops Manager'], ['dev', 'Developer'], ['designer', 'Designer'], ['qa', 'QA'], ['gamedesigner', 'Game Designer'],
  ['planner', 'Product Planner'], ['researcher', 'Market Researcher'], ['growth', 'Growth Manager'], ['techartist', 'Technical Artist'],
  ['animfeel', 'Animation and Feel'], ['audio', 'Audio Designer'], ['perf', 'Performance Engineer'], ['dev-2', 'Developer 2']];
const TASKS = ['Planning', 'Building', 'Testing', 'Writing a plan', 'Checking speed'];

export function createFeed(url, pollSeconds, onChange, staleHours = 6) {
  const state = { agents: [], recent: [], conn: 'Company mode, loading…', ok: false, stale: false, demo: false };
  let live = { agents: [], recent: [], conn: state.conn, ok: false }, timers = [];
  const publish = () => { if (!state.demo) Object.assign(state, live); onChange(state); };
  async function poll() {
    try {
      const r = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const data = await r.json();
      const d = new Date(data.updated || '');
      let t = isNaN(d) ? String(data.updated || '') : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const stale = !isNaN(d) && Date.now() - d > staleHours * 3600e3;
      if (!isNaN(d) && d.toDateString() !== new Date().toDateString()) t = d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) + ' ' + t;
      live = { agents: cleanAgents(data.agents), recent: cleanRecent(data.recent), ok: true, stale,
        conn: stale ? 'Old data, last update ' + t : t ? 'Company mode, last update ' + t : 'Company mode' };
    } catch (e) { live = { ...live, ok: false, conn: 'Company mode, cannot load data' }; }
    if (!state.demo) publish();
  }
  function tick(i) {
    const s = state.agents[i], roll = Math.random();
    let next = roll < 0.4 ? 'working' : roll < 0.52 ? 'waiting' : roll < 0.8 ? 'idle' : 'done';
    if (next === s.status) next = s.status === 'working' ? 'done' : 'working';
    if (s.status === 'working' && !isBusy({ status: next })) state.recent = [{ name: s.name, product: s.product, ts: nowSec() }, ...state.recent].slice(0, 5);
    s.status = next; s.task = next === 'idle' ? 'No task' : TASKS[Math.floor(Math.random() * TASKS.length)];
    s.since = isBusy(s) ? nowSec() : 0;
    onChange(state);
    timers[i] = setTimeout(() => tick(i), 15000 + Math.random() * 30000);
  }
  function setDemo(on) {
    timers.forEach(clearTimeout); timers = [];
    state.demo = on;
    if (!on) return publish();
    const first = ['working', 'working', 'waiting', 'working', 'idle', 'idle', 'done', 'idle', 'done', 'idle', 'idle', 'working', 'working'];
    Object.assign(state, { ok: true, stale: false, conn: 'Demo mode, fake data',
      agents: cleanAgents(DEMO.map(([id, name], i) => ({ id, name, role: 'Demo', product: ['Company', 'Game 2', 'Game 3', 'App 1'][i % 4],
        task: TASKS[i % TASKS.length], status: first[i], since: nowSec() - 60 * (5 + i * 7) }))),
      recent: [{ name: 'QA', product: 'App 1', ts: nowSec() - 600 }, { name: 'Developer', product: 'Game 2', ts: nowSec() - 1920 }] });
    timers = state.agents.map((_, i) => setTimeout(() => tick(i), 6000 + i * 2500));
    onChange(state);
  }
  poll(); setInterval(poll, pollSeconds * 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  return { state, setDemo, poll };
}
