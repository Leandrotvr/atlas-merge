/* One focus and action map for remotes, keyboards and controllers. Pointer handlers are unchanged. */
window.AtlasControls = function ({board, activateCell, back, resumeAudio}) {
  const doc = document;
  const dir = {ArrowLeft: [-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]};
  const stack = ['langPick', 'dlg', 'modal', 'pMenu'];
  const nav = () => stack.map(id => doc.getElementById(id)).find(el => el && !el.hidden) || doc.body;
  const usable = el => !el.disabled && el.getAttribute('aria-disabled') !== 'true' &&
    !el.closest('[hidden]') && el.getClientRects().length !== 0;
  function targets(panel) {
    return [...panel.querySelectorAll('button, [role=button][tabindex], a[href]')]
      .filter(usable).filter(el => panel !== doc.body || !el.closest('.modal'));
  }
  let active = false, panel = null, remembered = new WeakMap(), frame = 0;
  function focus(el) {
    if (!el) return;
    remembered.set(panel, el);
    el.focus({preventScroll:true});
    el.scrollIntoView({block:'nearest', inline:'nearest'});
  }
  function sync() {
    if (!active) return;
    const top = nav();
    const candidates = targets(top);
    const changed = panel !== top;
    panel = top;
    if (!changed && candidates.includes(doc.activeElement)) return;
    const old = remembered.get(top);
    focus(candidates.includes(old) ? old : top === doc.body ?
      candidates.find(el => board.contains(el)) || candidates[0] :
      candidates.find(el => el.lang && el.classList.contains('main')) || candidates[0]);
  }
  function enable(tv = false) {
    if (tv) doc.documentElement.classList.add('atlas-tv');
    active = true;
    doc.documentElement.classList.add('atlas-remote');
    sync();
  }
  function schedule() {
    if (!active || frame) return;
    frame = requestAnimationFrame(() => {frame = 0; sync();});
  }
  function rect(el) {
    const r = el.getBoundingClientRect(); return [r.x + r.width/2, r.y + r.height/2];
  }
  function move(from, vec) {
    const [x,y] = rect(from), [dx,dy] = vec;
    let dest, best = Infinity;
    for (const el of targets(panel)) {
      if (el === from) continue;
      const [X,Y] = rect(el);
      const primary = (X-x)*dx + (Y-y)*dy;
      if (primary < 4) continue;
      const off = Math.abs((X-x)*dy + (Y-y)*dx);
      const score = primary + 3 * off;
      if (score < best) { best = score; dest = el; }
    }
    focus(dest);
  }
  function command(key, repeat=false) {
    // Back at the root signals the native Activity to exit.
    if (key === 'Escape' || key === 'BrowserBack' || key === 'GoBack') {
      enable();
      if (!repeat && back()) { schedule(); return true; }
      return false;
    }
    const ok = key === 'Enter' || key === ' ' || key === 'Select';
    if (!ok && !dir[key]) return false;
    enable();
    const el = doc.activeElement;
    if (!targets(panel).includes(el)) return true;
    if (dir[key]) move(el, dir[key]);
    else if (!repeat) {
      resumeAudio();
      if (board.contains(el) && el.dataset.i !== undefined) activateCell(Number(el.dataset.i));
      else if (el.classList.contains('star')) el.dispatchEvent(new KeyboardEvent('keydown', {key:'Enter'}));
      else el.click();
      schedule();
    }
    return true;
  }
  doc.addEventListener('keydown', e => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented ||
        e.target.matches?.('input, select, textarea, [contenteditable]')) return;
    if (!active && ['Enter',' '].includes(e.key) && e.target.matches('button, a') && !doc.documentElement.classList.contains('atlas-tv')) return;
    if (command(e.key,e.repeat)) {e.preventDefault(); e.stopImmediatePropagation();}
  }, true);
  doc.addEventListener('pointerdown', () => {
    active = false;
    doc.documentElement.classList.remove('atlas-remote');
  }, {passive:true});
  // Observe modal visibility/open/close and disabled controls, not the changing game clock text.
  new MutationObserver(records => {
    if (nav() !== panel || records.some(e => e.type === 'attributes' && e.target === doc.activeElement) ||
        (panel && !panel.contains(doc.activeElement))) schedule();
  }).observe(doc.body, {childList:true,subtree:true,attributes:true,attributeFilter:['hidden','disabled']});
  let was = '', last = 0, held = new Set();
  function poll(t) {
    try {
      if (!doc.hidden) {
        const p = [...(navigator.getGamepads?.() || [])].find(x => x?.connected && x.mapping === 'standard');
        if (!p) {was = ''; held.clear();}
        else {
          const pressed = i => p.buttons[i]?.pressed;
          const x = p.axes[0] || 0, y = p.axes[1] || 0;
          const key = pressed(12) ? 'ArrowUp' : pressed(13) ? 'ArrowDown' : pressed(14) ? 'ArrowLeft' : pressed(15) ? 'ArrowRight' :
            Math.max(Math.abs(x),Math.abs(y)) < .6 ? '' : Math.abs(x) > Math.abs(y) ? (x > 0 ? 'ArrowRight' : 'ArrowLeft') : (y > 0 ? 'ArrowDown' : 'ArrowUp');
          if (key && (key !== was || t-last >= 180)) { command(key); last = key === was ? t : t + 140; }
          was = key;
          for (const [i,k] of [[0,'Enter'],[1,'Escape'],[9,'AtlasMenu']]) {
            if (pressed(i) && !held.has(i)) { held.add(i); if (i === 9) window.atlasMenu?.(); else command(k); }
            else if (!pressed(i)) held.delete(i);
          }
        }
      }
    } catch (_) {}
    requestAnimationFrame(poll);
  }
  if (!window.Capacitor?.isNativePlatform?.()) requestAnimationFrame(poll);
  return {enable,command};
};
