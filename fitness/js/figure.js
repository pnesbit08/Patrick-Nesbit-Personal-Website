/* Animated stick-figure demos. Forward kinematics on keyframe poses, rendered to SVG. */
(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const L = { torso: 50, neck: 6, head: 9, ua: 28, fa: 26, th: 40, sh: 40 };
  const KEYS = ['hx', 'hy', 't', 'lua', 'lfa', 'rua', 'rfa', 'lth', 'lsh', 'rth', 'rsh'];
  const rad = (d) => (d * Math.PI) / 180;
  const limb = (p, a, len) => [p[0] + Math.sin(rad(a)) * len, p[1] + Math.cos(rad(a)) * len];

  // Expand shorthand (ua -> lua & rua, etc.) and fill gaps from the previous frame.
  function normalize(frames) {
    let prev = { hx: 0, hy: 0, t: 0, lua: 0, lfa: 0, rua: 0, rfa: 0, lth: 0, lsh: 0, rth: 0, rsh: 0 };
    return frames.map((f) => {
      const o = { ...prev };
      for (const k of ['ua', 'fa', 'th', 'sh']) if (f[k] !== undefined) { o['l' + k] = f[k]; o['r' + k] = f[k]; }
      for (const k of KEYS) if (f[k] !== undefined) o[k] = f[k];
      prev = o;
      return o;
    });
  }

  function solve(p, view, anchor) {
    const front = view === 'front';
    const hip = [p.hx, 0];
    const tdir = [Math.sin(rad(p.t)), -Math.cos(rad(p.t))];
    const perp = [Math.cos(rad(p.t)), Math.sin(rad(p.t))];
    const sh = [hip[0] + tdir[0] * L.torso, hip[1] + tdir[1] * L.torso];
    const head = [sh[0] + tdir[0] * (L.neck + L.head), sh[1] + tdir[1] * (L.neck + L.head)];
    const so = front ? 13 : 0, ho = front ? 8 : 0;
    const lS = [sh[0] - perp[0] * so, sh[1] - perp[1] * so], rS = [sh[0] + perp[0] * so, sh[1] + perp[1] * so];
    const lH = [hip[0] - perp[0] * ho, hip[1] - perp[1] * ho], rH = [hip[0] + perp[0] * ho, hip[1] + perp[1] * ho];
    const lE = limb(lS, p.lua, L.ua), lW = limb(lE, p.lfa, L.fa);
    const rE = limb(rS, p.rua, L.ua), rW = limb(rE, p.rfa, L.fa);
    const lK = limb(lH, p.lth, L.th), lF = limb(lK, p.lsh, L.sh);
    const rK = limb(rH, p.rth, L.th), rF = limb(rK, p.rsh, L.sh);
    const pts = { hip, sh, head, lS, rS, lH, rH, lE, lW, rE, rW, lK, lF, rK, rF };
    let dy;
    if (anchor === 'none') dy = p.hy;
    else {
      const maxY = Math.max(lF[1] + 2, rF[1] + 2, lW[1] + 2, rW[1] + 2, lK[1] + 3, rK[1] + 3, head[1] + L.head);
      dy = -maxY;
    }
    for (const k in pts) pts[k] = [pts[k][0], pts[k][1] + dy];
    return pts;
  }

  const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
  function poseAt(anim, frames, time) {
    const n = frames.length, dur = anim.dur || 1000;
    const cycle = anim.loop === 'cycle';
    const total = cycle ? n * dur : 2 * (n - 1) * dur;
    let ph = (time % total) / dur;
    let i = Math.floor(ph), f = ph - i;
    let a, b;
    if (cycle) { a = frames[i % n]; b = frames[(i + 1) % n]; }
    else if (i < n - 1) { a = frames[i]; b = frames[i + 1]; }
    else { const j = 2 * (n - 1) - i; a = frames[j]; b = frames[j - 1]; }
    const e = anim.ease === 'linear' ? f : ease(f);
    const o = {};
    for (const k of KEYS) o[k] = a[k] + (b[k] - a[k]) * e;
    return o;
  }

  function el(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }

  const mounted = new Set();
  let raf = null;

  function build(svg, ex, opts) {
    svg.innerHTML = '';
    svg.setAttribute('viewBox', '-100 -200 200 215');
    const color = opts.color || 'var(--accent, #c6f432)';
    const far = opts.farColor || 'var(--figure-far, #7a8b3a)';
    const anim = ex.anim;
    const props = anim.props || [];
    el('line', { x1: -95, y1: 0.5, x2: 95, y2: 0.5, stroke: 'var(--line, #333)', 'stroke-width': 2 }, svg);
    if (props.includes('bench')) {
      el('rect', { x: -60, y: -39, width: 100, height: 7, rx: 2, fill: '#5b6472' }, svg);
      el('rect', { x: -50, y: -32, width: 5, height: 32, fill: '#3d434d' }, svg);
      el('rect', { x: 25, y: -32, width: 5, height: 32, fill: '#3d434d' }, svg);
      el('line', { x1: -40, y1: -39, x2: -40, y2: -110, stroke: '#3d434d', 'stroke-width': 4 }, svg);
    }
    if (props.includes('pullbar')) {
      el('line', { x1: -90, y1: -190, x2: 90, y2: -190, stroke: '#9aa3b2', 'stroke-width': 4, 'stroke-linecap': 'round' }, svg);
      el('line', { x1: -80, y1: -190, x2: -80, y2: 0, stroke: '#3d434d', 'stroke-width': 4 }, svg);
      el('line', { x1: 80, y1: -190, x2: 80, y2: 0, stroke: '#3d434d', 'stroke-width': 4 }, svg);
    }
    if (props.includes('cable-high')) {
      el('rect', { x: 52, y: -195, width: 10, height: 195, fill: '#3d434d' }, svg);
      el('circle', { cx: 50, cy: -185, r: 5, fill: '#9aa3b2' }, svg);
    }
    if (props.includes('treadmill')) {
      el('rect', { x: -75, y: -6, width: 150, height: 8, rx: 4, fill: '#3d434d' }, svg);
      el('line', { x1: 60, y1: -6, x2: 75, y2: -110, stroke: '#3d434d', 'stroke-width': 4 }, svg);
      el('rect', { x: 62, y: -120, width: 26, height: 10, rx: 2, fill: '#5b6472' }, svg);
    }
    const g = el('g', { 'stroke-linecap': 'round', 'stroke-linejoin': 'round', fill: 'none' }, svg);
    if (anim.props && props.includes('treadmill')) g.setAttribute('transform', 'translate(0,-6)');
    const mk = (c, w) => el('polyline', { stroke: c, 'stroke-width': w }, g);
    const parts = {
      cable: props.includes('cable-high') ? el('line', { stroke: '#9aa3b2', 'stroke-width': 1.5 }, g) : null,
      lLeg: mk(far, 7), lArm: mk(far, 6),
      torso: mk(color, 9), rLeg: mk(color, 7),
      head: el('circle', { r: L.head, fill: color, stroke: 'none' }, g),
      rArm: mk(color, 6),
      bar: el('circle', { r: 0, fill: '#e5e7eb', stroke: '#6b7280', 'stroke-width': 2 }, g),
      bar2: el('circle', { r: 0, fill: '#e5e7eb', stroke: '#6b7280', 'stroke-width': 2 }, g)
    };
    return { svg, ex, frames: normalize(anim.frames), parts, start: performance.now() + (opts.offset || 0) };
  }

  function draw(m, now) {
    const { ex, parts } = m;
    const anim = ex.anim, props = anim.props || [];
    const pose = poseAt(anim, m.frames, Math.max(0, now - m.start));
    const p = solve(pose, anim.view, anim.anchor);
    const pl = (n, pts) => n.setAttribute('points', pts.map((q) => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' '));
    pl(parts.lLeg, [p.lH, p.lK, p.lF]);
    pl(parts.rLeg, [p.rH, p.rK, p.rF]);
    pl(parts.lArm, [p.lS, p.lE, p.lW]);
    pl(parts.rArm, [p.rS, p.rE, p.rW]);
    pl(parts.torso, anim.view === 'front' ? [p.lS, p.rS, p.sh, p.hip, p.lH, p.rH] : [p.hip, p.sh]);
    parts.head.setAttribute('cx', p.head[0]); parts.head.setAttribute('cy', p.head[1]);
    if (parts.cable) { parts.cable.setAttribute('x1', 50); parts.cable.setAttribute('y1', -185); parts.cable.setAttribute('x2', p.rW[0]); parts.cable.setAttribute('y2', p.rW[1]); }
    const setC = (c, x, y, r) => { c.setAttribute('cx', x); c.setAttribute('cy', y); c.setAttribute('r', r); };
    if (props.includes('barbell-hands')) setC(parts.bar, p.rW[0], p.rW[1], 14);
    else if (props.includes('barbell-back')) setC(parts.bar, p.sh[0] - 4, p.sh[1] - 2, 14);
    else if (props.includes('dumbbell')) { setC(parts.bar, p.rW[0], p.rW[1], 5); setC(parts.bar2, p.lW[0], p.lW[1], 5); }
    else if (props.includes('kettlebell')) setC(parts.bar, p.rW[0], p.rW[1] + 6, 8);
  }

  function loop(now) {
    for (const m of mounted) {
      if (!m.svg.isConnected) { mounted.delete(m); continue; }
      draw(m, now);
    }
    raf = mounted.size ? requestAnimationFrame(loop) : null;
  }

  window.Figure = {
    /** Mount an animated demo of exercise `id` into an <svg> element. Returns a handle. */
    mount(svg, id, opts = {}) {
      const ex = window.exerciseById(id);
      if (!ex) return null;
      for (const m of mounted) if (m.svg === svg) mounted.delete(m);
      const m = build(svg, ex, opts);
      mounted.add(m);
      draw(m, performance.now());
      if (!raf) raf = requestAnimationFrame(loop);
      return { stop: () => mounted.delete(m) };
    },
    create(id, opts = {}) {
      const svg = document.createElementNS(NS, 'svg');
      svg.classList.add('figure');
      this.mount(svg, id, opts);
      return svg;
    }
  };
})();
