/* Interactive gym: walk an avatar around (WASD / arrows / click), step up to stations, watch demos, log sets. */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const W = 1000, H = 640;
  const LAYOUT = {
    rack: [50, 70, 180, 150], bench: [280, 70, 180, 150], platform: [510, 70, 180, 150], pullup: [740, 70, 210, 150],
    dumbbells: [50, 290, 150, 170], cable: [800, 290, 150, 170],
    kettlebells: [260, 470, 160, 140], mats: [470, 470, 250, 140], treadmill: [770, 490, 180, 120],
    stretch: [540, 282, 170, 136]
  };
  let root, avatar, keys = {}, target = null, near = null, raf = null, onUse = null, lastT = 0;
  const pos = { x: 480, y: 360, dir: 0 };

  const el = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; };

  function render(container, useCb) {
    onUse = useCb;
    container.innerHTML = '';
    root = el('svg', { viewBox: `0 0 ${W} ${H}`, class: 'gym-svg', tabindex: 0, role: 'application', 'aria-label': 'Interactive gym. Use arrow keys or WASD to walk, E to use equipment.' }, container);
    const defs = el('defs', {}, root);
    const pat = el('pattern', { id: 'tiles', width: 40, height: 40, patternUnits: 'userSpaceOnUse' }, defs);
    el('rect', { width: 40, height: 40, fill: '#1b1f26' }, pat);
    el('path', { d: 'M40 0H0V40', fill: 'none', stroke: '#232832', 'stroke-width': 2 }, pat);
    // floor + walls
    el('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#tiles)' }, root);
    el('rect', { x: 0, y: 0, width: W, height: 36, fill: '#2a303b' }, root);
    el('rect', { x: 40, y: 8, width: 920, height: 20, rx: 3, fill: '#3a4555', opacity: 0.6 }, root); // mirror
    el('text', { x: W / 2, y: 23, 'text-anchor': 'middle', class: 'gym-wall-text' }, root).textContent = 'MIRROR WALL · FIT TRACK GYM';
    el('rect', { x: 0, y: 0, width: W, height: H, fill: 'none', stroke: '#2a303b', 'stroke-width': 12 }, root);
    // entrance + decor
    el('rect', { x: 50, y: H - 8, width: 120, height: 10, fill: '#c6f432' }, root);
    el('text', { x: 110, y: H - 16, 'text-anchor': 'middle', class: 'gym-small' }, root).textContent = 'ENTRANCE';
    const fountain = el('g', { transform: 'translate(250,320)' }, root);
    el('rect', { x: 0, y: 0, width: 34, height: 26, rx: 5, fill: '#3b82f6', opacity: 0.8 }, fountain);
    el('text', { x: 17, y: 40, 'text-anchor': 'middle', class: 'gym-small' }, fountain).textContent = 'WATER';
    [[730, 330], [230, 600], [960, 300]].forEach(([x, y]) => { const p = el('g', { transform: `translate(${x},${y})` }, root); el('circle', { r: 14, fill: '#2f6b3a' }, p); el('circle', { r: 8, fill: '#3f8f4d' }, p); });
    const plates = el('g', { transform: 'translate(690,250)' }, root);
    [0, 1, 2].forEach((i) => el('circle', { cx: i * 22, cy: 0, r: 10, fill: '#111', stroke: '#555', 'stroke-width': 3 }, plates));

    window.STATIONS.forEach((st, i) => {
      const [x, y, w, h] = LAYOUT[st.id];
      const g = el('g', { class: 'station', 'data-id': st.id, tabindex: 0, role: 'button', 'aria-label': st.name }, root);
      el('rect', { x, y, width: w, height: h, rx: 12, class: 'station-bg' }, g);
      el('rect', { x, y: y + h - 26, width: w, height: 26, rx: 0, class: 'station-label-bg' }, g);
      el('text', { x: x + w / 2, y: y + h - 8, 'text-anchor': 'middle', class: 'station-label' }, g).textContent = st.icon + ' ' + st.name;
      const ex = window.EXERCISES.filter((e) => e.station === st.id);
      const fig = el('svg', { x: x + 8, y: y + 6, width: w - 16, height: h - 36, preserveAspectRatio: 'xMidYMax meet' }, g);
      const demo = window.exerciseById(st.demo) || ex[0];
      if (demo) window.Figure.mount(fig, demo.id, { offset: -i * 137, fit: (w - 16) / (h - 36) });
      g.addEventListener('click', (e) => { e.stopPropagation(); goTo(st.id); });
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onUse && onUse(st.id); } });
    });

    // avatar (top-down)
    avatar = el('g', { class: 'avatar' }, root);
    el('ellipse', { cx: 0, cy: 4, rx: 18, ry: 8, fill: '#000', opacity: 0.35 }, avatar);
    const body = el('g', { class: 'avatar-body' }, avatar);
    el('ellipse', { cx: 0, cy: 0, rx: 17, ry: 10, fill: '#c6f432' }, body);
    el('circle', { cx: 0, cy: 0, r: 8, fill: '#f1c27d', stroke: '#3b2a1a', 'stroke-width': 2 }, body);
    el('path', { d: 'M8 -4 L14 0 L8 4 Z', fill: '#fff' }, body);
    const prompt = el('g', { class: 'gym-prompt', opacity: 0 }, root);
    el('rect', { x: -110, y: 22, width: 220, height: 26, rx: 13, fill: '#0b0d10', stroke: '#c6f432' }, prompt);
    el('text', { x: 0, y: 40, 'text-anchor': 'middle', class: 'gym-prompt-text' }, prompt);

    root.addEventListener('click', (e) => {
      const p = toSvg(e);
      target = { x: p.x, y: p.y, station: null };
      root.focus();
    });
    root.addEventListener('keydown', onKey);
    root.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
    root.addEventListener('blur', () => { keys = {}; });
    if (!raf) { lastT = performance.now(); raf = requestAnimationFrame(tick); }
    setTimeout(() => root.focus({ preventScroll: true }), 50);
  }

  function onKey(e) {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(k)) { keys[k] = true; target = null; e.preventDefault(); }
    if ((k === 'e' || k === 'enter') && near) { e.preventDefault(); onUse && onUse(near); }
  }

  function toSvg(e) {
    const pt = root.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
    return pt.matrixTransform(root.getScreenCTM().inverse());
  }

  function goTo(id) {
    const [x, y, w, h] = LAYOUT[id];
    // stand at the nearest edge point facing the station
    const cx = Math.max(x - 26, Math.min(pos.x, x + w + 26)), cy = Math.max(y - 26, Math.min(pos.y, y + h + 26));
    let tx = cx, ty = cy;
    if (pos.x > x && pos.x < x + w && pos.y > y && pos.y < y + h) { tx = x + w / 2; ty = y + h + 26; }
    else if (pos.y >= y + h) { ty = y + h + 26; tx = Math.max(x + 10, Math.min(pos.x, x + w - 10)); }
    target = { x: tx, y: ty, station: id };
  }

  const blocked = (x, y) => {
    if (x < 24 || x > W - 24 || y < 52 || y > H - 20) return true;
    for (const id in LAYOUT) { const [rx, ry, rw, rh] = LAYOUT[id]; if (x > rx - 14 && x < rx + rw + 14 && y > ry - 14 && y < ry + rh + 14) return true; }
    return false;
  };

  function tick(now) {
    if (!root || !root.isConnected) { raf = null; return; }
    const dt = Math.min(50, now - lastT) / 1000; lastT = now;
    let vx = 0, vy = 0;
    if (keys.arrowleft || keys.a) vx -= 1; if (keys.arrowright || keys.d) vx += 1;
    if (keys.arrowup || keys.w) vy -= 1; if (keys.arrowdown || keys.s) vy += 1;
    if (target && !vx && !vy) {
      const dx = target.x - pos.x, dy = target.y - pos.y, dist = Math.hypot(dx, dy);
      if (dist < 4) { const st = target.station; target = null; if (st) onUse && onUse(st); }
      else { vx = dx / dist; vy = dy / dist; }
    }
    const moving = vx || vy;
    if (moving) {
      const m = Math.hypot(vx, vy), sp = 260 * dt;
      const nx = pos.x + (vx / m) * sp, ny = pos.y + (vy / m) * sp;
      const okX = !blocked(nx, pos.y), okY = !blocked(pos.x, ny);
      if (okX) pos.x = nx; if (okY) pos.y = ny;
      if (!okX && !okY && target) { const st = target.station; target = null; if (st && dist2(st) < 60) onUse && onUse(st); }
      pos.dir = Math.atan2(vy, vx) * 180 / Math.PI;
    }
    const bob = moving ? Math.sin(now / 70) * 1.5 : 0;
    avatar.setAttribute('transform', `translate(${pos.x.toFixed(1)},${(pos.y + bob).toFixed(1)})`);
    avatar.querySelector('.avatar-body').setAttribute('transform', `rotate(${pos.dir.toFixed(0)})`);
    // proximity
    let best = null, bd = 48;
    for (const id in LAYOUT) { const d = dist2(id); if (d < bd) { bd = d; best = id; } }
    if (best !== near) {
      near = best;
      root.querySelectorAll('.station').forEach((g) => g.classList.toggle('near', g.dataset.id === near));
    }
    const prompt = root.querySelector('.gym-prompt');
    if (near) {
      prompt.setAttribute('opacity', 1);
      prompt.setAttribute('transform', `translate(${pos.x},${pos.y})`);
      prompt.querySelector('text').textContent = 'Press E · use ' + window.STATIONS.find((s) => s.id === near).name;
    } else prompt.setAttribute('opacity', 0);
    raf = requestAnimationFrame(tick);
  }

  function dist2(id) {
    const [x, y, w, h] = LAYOUT[id];
    const dx = Math.max(x - pos.x, 0, pos.x - (x + w)), dy = Math.max(y - pos.y, 0, pos.y - (y + h));
    return Math.hypot(dx, dy);
  }

  window.Gym = { render };
})();
