// The window into the wide picture. u = 0: the whole office; u = 1: the normal near view; u > 1: a little closer.
// All layout maths is here: where the picture sits on screen, and how the card moves with the zoom.
import S from './settings.js';

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const mix = (a, b, k) => a + (b - a) * k;

export function createView({ stage, card, button, ui, MW, MH }) {
  const view = { cx: MW / 2, cy: MH / 2, u: 1, k: 0, scale: 0.5, w: MW, h: MH, W: 1, H: 1, tween: null, rect: { x: 0, y: 0, w: 1, h: 1 }, far: null, sNear: 0.5, sFar: 0.2, lastNear: null };
  const head = document.getElementById('cardTop');
  const idleBox = document.getElementById('idleBox');
  let farCard = false, cardShut = false, idleWas = false, foldedHead = 0;
  const isOpen = () => card.classList.contains('open');

  function geometry() {
    const W = stage.clientWidth, H = stage.clientHeight, portrait = W < H;
    view.W = W; view.H = H;
    view.sNear = portrait ? Math.max(H / MH, W / MW, S.cssPerMaster) : Math.max(W / MW, H / MH);
    card.classList.toggle('compact', !portrait && H < 500);
    if (portrait) {
      const top = button.getBoundingClientRect().bottom + 8, s = W / MW;
      view.sFar = s; view.far = { x: 0, y: top, w: W, h: MH * s, card: 'below' };
    } else {
      // the card goes under the picture or beside it, whichever leaves the picture larger
      // opening the wider card must not move the picture, so keep the folded height
      if (!isOpen()) foldedHead = head.offsetHeight;
      const under = (card.classList.contains('compact') && foldedHead || head.offsetHeight) + S.farGap * 2, column = H < 500 ? S.sideCardSmall : S.sideCard;
      const a = Math.min(W / MW, (H - under) / MH), b = Math.min((W - column) / MW, H / MH);
      view.sFar = Math.min(Math.max(a, b), view.sNear);
      view.far = a >= b ? { x: 0, y: Math.max(0, (H - under - MH * a) / 2), w: W, h: MH * a, card: 'under' }
        : { x: 0, y: (H - MH * b) / 2, w: W - column, h: MH * b, card: 'side', column };
    }
  }
  const ratio = () => Math.max(view.sNear / view.sFar, 1.001);
  const scaleAt = (u) => (u <= 1 ? view.sFar * ratio() ** u : view.sNear * u);
  const uAt = (s) => clamp(s <= view.sNear ? Math.log(s / view.sFar) / Math.log(ratio()) : s / view.sNear, 0, S.maxZoom);

  function clampView() {
    geometry();
    const { W, H, far } = view;
    view.k = 1 - Math.min(1, view.u);
    view.scale = scaleAt(view.u);
    const s = view.scale, k = view.k;
    const region = { x: 0, y: mix(0, far.y, k), w: mix(W, far.w, k), h: mix(H, far.h, k) };
    const axis = (screen, size, start, length, c) => {
      const p = size >= length - 0.5 ? clamp(screen / 2 - c * s, start + length - size, start) : start + (length - size) / 2;
      return [p, (screen / 2 - p) / s];
    };
    const [x, cx] = axis(W, MW * s, region.x, region.w, view.cx), [y, cy] = axis(H, MH * s, region.y, region.h, view.cy);
    view.cx = cx; view.cy = cy; view.w = W / s; view.h = H / s;
    view.rect = { x, y, w: MW * s, h: MH * s };
    placeCard();
    button.textContent = view.u > 0.5 ? 'Whole office' : 'Zoom in';
    document.getElementById('hint').classList.toggle('gone', view.u < 0.9);
  }

  function placeCard() {
    const { k, far, H } = view;
    // upright phone: the card becomes the big list only near the whole view
    const below = far.card === 'below' && k >= S.farCardOpenAt, side = far.card === 'side' && k > 0.5;
    card.classList.toggle('side', side);
    if (below !== farCard) {
      farCard = below; card.classList.toggle('far', below);
      if (below) { idleWas = idleBox.open; idleBox.open = true; if (!cardShut) ui.setOpen(true); }
      else { idleBox.open = idleWas; ui.setOpen(false); }
    }
    const open = isOpen();
    card.style.width = open && card.classList.contains('compact') ? S.openCardSmall + 'px' : side ? far.column - S.farGap * 2 + 'px' : '';
    card.style.height = below && open ? mix(head.offsetHeight + 2, H - (far.y + far.h) - S.farGap * 2, k) + 'px' : '';
  }

  // keep the picture point under (x, y) where it is while the zoom changes
  function zoomAt(factor, x, y) {
    const mx = (x - view.rect.x) / view.scale, my = (y - view.rect.y) / view.scale;
    view.u = uAt(view.scale * factor);
    const s = scaleAt(view.u);
    view.cx = mx + (view.W / 2 - x) / s; view.cy = my + (view.H / 2 - y) / s;
    view.tween = null;
    clampView();
  }
  function goTo(x, y, instant, u) {
    const t = { x, y, u: u ?? Math.max(1, view.u) };
    if (instant) { view.cx = x; view.cy = y; view.u = t.u; view.tween = null; clampView(); }
    else view.tween = t;
  }
  function toggleWhole() {
    if (view.u > 0.5) { view.lastNear = { x: view.cx, y: view.cy }; view.tween = { u: 0 }; }
    else { const p = view.lastNear || { x: view.cx, y: view.cy }; view.tween = { x: p.x, y: p.y, u: 1 }; }
  }
  function step(dt) {
    const t = view.tween;
    if (!t) return;
    const k = Math.min(1, dt * S.zoomEase), before = [view.cx, view.cy];
    view.u += (t.u - view.u) * k;
    if (Math.abs(t.u - view.u) < 0.004) view.u = t.u;
    if (t.x !== undefined) { view.cx += (t.x - view.cx) * k; view.cy += (t.y - view.cy) * k; }
    clampView();
    if (view.u === t.u && Math.hypot(view.cx - before[0], view.cy - before[1]) < 1.5) view.tween = null;
  }
  function toggleCard() {
    const open = !isOpen();
    if (farCard) cardShut = !open;
    ui.setOpen(open);
    clampView();
  }

  return Object.assign(view, { clamp: clampView, zoomAt, goTo, toggleWhole, step, toggleCard });
}
