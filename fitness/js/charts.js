/* Minimal SVG charts: bars or line over a date range, optional goal line, native tooltips. */
(function () {
  const { esc, fmt } = window.U;
  function chart(points, opts = {}) {
    const w = 600, h = 180, pl = 36, pr = 8, pt = 12, pb = 24;
    const vals = points.map((p) => p.y).filter((v) => v != null);
    const color = opts.color || 'var(--accent)';
    if (!vals.length) return `<div class="chart-empty">No ${esc(opts.label || 'data')} yet</div>`;
    let lo = opts.min != null ? opts.min : Math.min(...vals, opts.goal ?? Infinity);
    let hi = Math.max(...vals, opts.goal ?? -Infinity, opts.max ?? -Infinity);
    if (opts.type === 'bar') lo = Math.min(0, lo);
    else { const pad = (hi - lo) * 0.15 || 1; lo -= pad; hi += pad; }
    if (opts.max != null) hi = Math.max(opts.max, Math.max(...vals));
    const n = points.length, bw = (w - pl - pr) / n;
    const X = (i) => pl + bw * i + bw / 2, Y = (v) => pt + (h - pt - pb) * (1 - (v - lo) / (hi - lo || 1));
    const f = opts.fmt || ((v) => Math.round(v).toLocaleString());
    let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(opts.label || 'chart')}">`;
    [lo, (lo + hi) / 2, hi].forEach((v) => { s += `<line x1="${pl}" x2="${w - pr}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end" class="axis">${esc(f(v))}</text>`; });
    const step = Math.ceil(n / 7);
    points.forEach((p, i) => { if (i % step === 0 || i === n - 1) s += `<text x="${X(i)}" y="${h - 6}" text-anchor="middle" class="axis">${esc(fmt(p.x))}</text>`; });
    if (opts.type === 'bar') {
      points.forEach((p, i) => {
        if (p.y == null) return;
        const c = opts.colorFn ? opts.colorFn(p.y) : color;
        s += `<rect x="${X(i) - bw * 0.35}" y="${Y(Math.max(p.y, lo))}" width="${bw * 0.7}" height="${Math.max(1, Y(lo) - Y(p.y))}" rx="3" fill="${c}"><title>${esc(fmt(p.x))}: ${esc(f(p.y))}${esc(opts.unit || '')}</title></rect>`;
      });
    } else {
      let d = '', started = false;
      points.forEach((p, i) => { if (p.y == null) { started = false; return; } d += (started ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.y).toFixed(1); started = true; });
      s += `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>`;
      points.forEach((p, i) => { if (p.y != null) s += `<circle cx="${X(i)}" cy="${Y(p.y)}" r="3.5" fill="${opts.colorFn ? opts.colorFn(p.y) : color}"><title>${esc(fmt(p.x))}: ${esc(f(p.y))}${esc(opts.unit || '')}</title></circle>`; });
    }
    if (opts.goal != null) s += `<line x1="${pl}" x2="${w - pr}" y1="${Y(opts.goal)}" y2="${Y(opts.goal)}" class="goal"/><text x="${w - pr}" y="${Y(opts.goal) - 4}" text-anchor="end" class="axis goal-text">goal ${esc(f(opts.goal))}</text>`;
    return s + '</svg>';
  }
  const recoveryColor = (v) => (v >= 67 ? '#22c55e' : v >= 34 ? '#facc15' : '#ef4444');
  window.Charts = { chart, recoveryColor };
})();
