import { COLORS } from './layout.js';
import { create2D } from './view2d.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const demo = params.get('demo') === '1';
const LABEL = { working: 'Working', waiting: 'Waiting for CEO', idle: 'Idle', done: 'Done' };
let agents = [], updated = null, selected = null, mode = 'unset', views = {}, view3dFailed = false;

const api = { getSelected: () => selected, onPick: (id) => select(id) };

function select(id) { selected = id; renderList(); renderInfo(); }

function renderList() {
  const ul = $('list'); ul.textContent = '';
  agents.forEach((a) => {
    const li = document.createElement('li');
    li.className = 'agent' + (a.id === selected ? ' sel' : '');
    li.style.setProperty('--c', COLORS[a.status] || COLORS.idle);
    const mk = (cls, txt) => { const e = document.createElement('span'); e.className = cls; e.textContent = txt; return e; };
    li.append(mk('dot', ''), mk('name', a.name), mk('st', LABEL[a.status] || a.status), mk('task', a.task || ''));
    li.addEventListener('click', () => select(a.id === selected ? null : a.id));
    ul.appendChild(li);
  });
}
function renderInfo() {
  const box = $('info'), a = agents.find((x) => x.id === selected);
  if (!a) { box.hidden = true; return; }
  box.hidden = false; box.style.setProperty('--c', COLORS[a.status] || COLORS.idle);
  $('i-name').textContent = a.name; $('i-role').textContent = a.role || '';
  $('i-status').textContent = LABEL[a.status] || a.status;
  $('i-task').textContent = a.task || '-'; $('i-product').textContent = a.product || '-';
}
function renderTime() {
  const d = updated ? new Date(updated) : null;
  $('upd').textContent = 'Last update: ' + (d && !isNaN(d) ? d.toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '-');
}
function apply(data) {
  if (!data || !Array.isArray(data.agents)) return;
  agents = data.agents.slice(0, 24); updated = data.updated;
  if (selected && !agents.some((a) => a.id === selected)) selected = null;
  renderTime(); renderList(); renderInfo();
  Object.values(views).forEach((v) => v.setAgents(agents));
}

async function load() {
  if (demo) return;
  try {
    const r = await fetch('../data/office.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) throw new Error(r.status);
    apply(await r.json()); $('upd').classList.remove('bad');
  } catch (e) { $('upd').classList.add('bad'); $('upd').textContent = 'Last update: cannot load office.json'; }
}

// ---- demo mode: random status changes ----
const TASKS = {
  working: ['Building a feature', 'Fixing a bug', 'Writing a plan', 'Testing a build', 'Drawing assets', 'Checking speed'],
  waiting: ['Needs CEO approval', 'Needs CEO answer', 'Waiting for a decision'],
  idle: ['No task'], done: ['Task finished', 'QA approved', 'Report written']
};
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function demoStep() {
  const n = 1 + Math.floor(Math.random() * 3);
  for (let k = 0; k < n; k++) {
    const a = pick(agents), st = pick(Object.keys(TASKS).filter((s) => s !== a.status));
    a.status = st; a.task = pick(TASKS[st]);
  }
  updated = new Date().toISOString();
  apply({ updated, agents });
}

// ---- view switch ----
async function setMode(m) {
  if (m === '3d' && view3dFailed) m = '2d';
  if (m === '3d' && !views['3d']) {
    try {
      const { create3D } = await import('./view3d.js');
      views['3d'] = create3D($('stage'), api); views['3d'].setAgents(agents);
    } catch (e) { view3dFailed = true; console.warn('3D view not available', e); $('b3').disabled = true; m = '2d'; }
  }
  if (m === mode) return;
  mode = m;
  try { localStorage.setItem('office-view', m); } catch (e) {}
  $('b2').classList.toggle('on', m === '2d'); $('b3').classList.toggle('on', m === '3d');
  Object.entries(views).forEach(([k, v]) => (k === m ? v.show() : v.hide()));
}

function init() {
  views['2d'] = create2D($('stage'), api);
  $('b2').onclick = () => setMode('2d'); $('b3').onclick = () => setMode('3d');
  $('close').onclick = () => select(null);
  if (demo) $('demo').hidden = false;
  let saved = null; try { saved = localStorage.getItem('office-view'); } catch (e) {}
  const q = params.get('view');
  const start = (q === '2d' || q === '3d') ? q : (saved === '3d' ? '3d' : '2d');
  load().then(async () => {
    if (demo) { const r = await fetch('../data/office.json?t=' + Date.now(), { cache: 'no-store' }); apply(await r.json()); setInterval(demoStep, 4000); }
    setMode(start);
  });
  setInterval(load, 20000);
}
init();
