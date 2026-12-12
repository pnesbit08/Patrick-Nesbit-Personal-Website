/* Training module: live workout mode, routines & programs, progressive overload, lifting tools and strength analytics.
   Registers views via App.register: workouts (hub), session (live), routines, lift-stats, lift-tools.
   Data lives on Store.s: routines[], activeSession, training{...}. Finished workouts go to Store.s.workouts. */
(function () {
  const S = window.Store;
  const { esc, today, addDays, fmt, range, uid, parse } = window.U;
  const chart = (pts, o) => window.Charts.chart(pts, o);
  const $ = (sel, r = document) => r.querySelector(sel);
  const $$ = (sel, r = document) => Array.from(r.querySelectorAll(sel));
  const main = document.getElementById('view');
  const toast = (m, bad) => window.App.h.toast(m, bad);

  /* ---------------- state & small helpers ---------------- */
  function T() {
    const s = S.s;
    if (!Array.isArray(s.routines)) s.routines = [];
    if (!s.training || typeof s.training !== 'object') s.training = {};
    const t = s.training;
    if (!t.restByEx || typeof t.restByEx !== 'object') t.restByEx = {};
    if (!t.plates || typeof t.plates !== 'object') t.plates = {};
    if (t.defaultRest == null) t.defaultRest = 90;
    if (t.sound == null) t.sound = true;
    if (t.vibrate == null) t.vibrate = true;
    if (!t.bar || typeof t.bar !== 'object') t.bar = {};
    return t;
  }
  const unit = () => (S.s.goals && S.s.goals.unit) || 'lb';
  const isKg = () => unit() === 'kg';
  const ALL_PLATES = { lb: [45, 35, 25, 10, 5, 2.5], kg: [25, 20, 15, 10, 5, 2.5, 1.25] };
  const BARS = { lb: [45, 35, 15, 0], kg: [20, 15, 10, 0] };
  const barWeight = () => { const b = T().bar[unit()]; return b != null ? +b : BARS[unit()][0]; };
  const plates = () => { const p = T().plates[unit()]; return Array.isArray(p) && p.length ? p.slice().sort((a, b) => b - a) : ALL_PLATES[unit()]; };
  const num = (v) => (v === '' || v == null || isNaN(+v) ? null : +v);
  const fw = (w) => (w == null ? '' : String(Math.round(w * 100) / 100));
  const est = (w, r) => (w > 0 && r > 0 ? (r === 1 ? w : w * (1 + r / 30)) : 0);
  const roundTo = (x, step) => Math.round(x / step) * step;
  const step = () => (isKg() ? 2.5 : 5);
  const clock = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(ss).padStart(2, '0');
  };
  const mmss = (sec) => Math.floor(sec / 60) + ':' + String(Math.round(sec % 60)).padStart(2, '0');
  const kfmt = (v) => (v >= 100000 ? Math.round(v / 1000) + 'k' : v >= 10000 ? (v / 1000).toFixed(1) + 'k' : Math.round(v).toLocaleString());
  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
  const weekStart = (ds) => addDays(ds, -((parse(ds).getDay() + 6) % 7));
  let saveTimer = null;
  const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => S.save(), 350); };
  const flush = () => { if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; S.save(); } };
  window.addEventListener('pagehide', flush);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });

  /* ---------------- exercises, muscles, history ---------------- */
  const exInfo = (id) => { try { return (id && window.exerciseById && window.exerciseById(id)) || null; } catch (e) { return null; } };
  const exList = () => (Array.isArray(window.EXERCISES) ? window.EXERCISES : []);
  const keyOf = (e) => e.id || 'n:' + String(e.name || '').toLowerCase().trim();
  const GROUPS = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Glutes & Hams', 'Core', 'Cardio'];
  function toGroup(str) {
    const s = String(str || '').toLowerCase();
    if (/cardio|conditioning|run|row(ing|er)|bike|jump/.test(s) && !/barbell|dumbbell|cable/.test(s)) return 'Cardio';
    if (/chest|pec/.test(s)) return 'Chest';
    if (/glute|hamstring|posterior|hip/.test(s)) return 'Glutes & Hams';
    if (/quad|leg|calf|calves|adductor|abductor|squat|lunge/.test(s)) return 'Legs';
    if (/shoulder|delt|press/.test(s) && !/bench|leg/.test(s)) return 'Shoulders';
    if (/lat|back|trap|rhomb|row|pull/.test(s)) return 'Back';
    if (/bicep|tricep|arm|forearm|curl|pushdown|extension/.test(s)) return 'Arms';
    if (/core|ab|oblique|plank/.test(s)) return 'Core';
    return null;
  }
  const arr = (v) => (Array.isArray(v) ? v : v ? [v] : []);
  function groupsOf(e) {
    const info = exInfo(e.id);
    let prim = [], sec = [];
    if (info) {
      prim = arr(info.primary || info.primaryMuscles).map(toGroup);
      sec = arr(info.secondary || info.secondaryMuscles).map(toGroup);
      if (!prim.filter(Boolean).length) prim = String(info.muscle || '').split('/').map(toGroup);
    }
    if (!prim.filter(Boolean).length) prim = [toGroup(e.name)];
    const p = new Set(prim.filter(Boolean)); if (!p.size) p.add('Other');
    const s2 = new Set(sec.filter((g) => g && !p.has(g)));
    return { primary: p, secondary: s2 };
  }
  const isLower = (e) => { const g = groupsOf(e).primary; return g.has('Legs') || g.has('Glutes & Hams'); };
  const isWorking = (s) => s.type !== 'warmup';
  const strength = () => S.s.workouts.filter((w) => Array.isArray(w.exercises) && w.exercises.some((e) => e.sets && e.sets.length));

  function exHistory(key, excludeId) {
    const out = [];
    S.s.workouts.forEach((w) => {
      if (w.id === excludeId) return;
      (w.exercises || []).forEach((e) => { if (keyOf(e) === key && e.sets && e.sets.length) out.push({ date: w.date, ts: w.endedAt || 0, wid: w.id, sets: e.sets }); });
    });
    return out.sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
  }
  function histBest(key, excludeId) {
    const b = { e: 0, w: 0, reps: 0, n: 0 };
    exHistory(key, excludeId).forEach((h) => { b.n++; h.sets.filter(isWorking).forEach((s) => {
      const w = +s.weight || 0, r = +s.reps || 0;
      b.e = Math.max(b.e, est(w, r)); b.w = Math.max(b.w, w); if (!w) b.reps = Math.max(b.reps, r);
    }); });
    return b;
  }

  /* Progressive overload: double progression. All target reps hit on the top weight -> add weight
     (+5 lb / +2.5 kg upper body, +10 lb / +5 kg lower body). Missed twice at the same weight -> deload 10%. */
  function suggest(e, excludeId) {
    const hist = exHistory(keyOf(e), excludeId);
    if (!hist.length) return null;
    const ws = hist[0].sets.filter((s) => isWorking(s) && +s.reps > 0);
    if (!ws.length) return null;
    const topW = Math.max(...ws.map((s) => +s.weight || 0));
    const top = ws.filter((s) => (+s.weight || 0) === topW);
    const minR = Math.min(...top.map((s) => +s.reps)), maxR = Math.max(...top.map((s) => +s.reps));
    const goal = +e.targetReps || maxR;
    if (topW <= 0) return minR >= goal ? { weight: 0, reps: goal + 1, kind: 'up', why: `hit ${goal} reps on every set last time` } : { weight: 0, reps: goal, kind: 'same', why: `aim for ${goal} reps on every set` };
    if (minR >= goal) {
      const inc = isLower(e) ? (isKg() ? 5 : 10) : (isKg() ? 2.5 : 5);
      return { weight: roundTo(topW + inc, isKg() ? 1.25 : 2.5), reps: goal, kind: 'up', why: `hit ${goal}+ reps on all sets at ${fw(topW)} last time` };
    }
    const prev = hist[1] && hist[1].sets.filter((s) => isWorking(s) && (+s.weight || 0) === topW);
    if (prev && prev.length && Math.min(...prev.map((s) => +s.reps || 0)) < goal && hist.length >= 2) {
      return { weight: Math.max(0, roundTo(topW * 0.9, step())), reps: goal, kind: 'down', why: `missed reps at ${fw(topW)} twice — deload 10% and build back` };
    }
    return { weight: topW, reps: goal, kind: 'same', why: `stay at ${fw(topW)} until all sets reach ${goal} reps` };
  }
  function restFor(e) {
    const t = T(), k = keyOf(e);
    if (t.restByEx[k]) return t.restByEx[k];
    const info = exInfo(e.id);
    if (info && /barbell/i.test(info.equipment || '')) return Math.max(t.defaultRest, 150);
    return t.defaultRest;
  }

  /* ---------------- built-in programs ---------------- */
  const R = (id, sets, reps, rest) => ({ id, sets, reps, rest });
  const PROGRAMS = [
    { id: 'ppl', name: 'Push / Pull / Legs', level: 'Intermediate', desc: 'Classic 6-day bodybuilding split. Each muscle trained twice a week.', routines: [
      { name: 'Push', days: [1, 4], ex: [R('bench-press', 4, 8, 150), R('overhead-press', 3, 8, 120), R('shoulder-press-db', 3, 10, 90), R('tricep-pushdown', 3, 12, 60), R('push-up', 2, 15, 60)] },
      { name: 'Pull', days: [2, 5], ex: [R('deadlift', 3, 5, 180), R('pull-up', 3, 8, 120), R('barbell-row', 3, 8, 120), R('lat-pulldown', 3, 10, 90), R('bicep-curl', 3, 12, 60)] },
      { name: 'Legs', days: [3, 6], ex: [R('back-squat', 4, 6, 180), R('lunge', 3, 10, 90), R('goblet-squat', 3, 12, 90), R('glute-bridge', 3, 15, 60), R('plank', 3, 45, 60)] }] },
    { id: 'ul', name: 'Upper / Lower', level: 'Intermediate', desc: '4 days a week alternating upper and lower body. Great balance of strength and size.', routines: [
      { name: 'Upper A', days: [1], ex: [R('bench-press', 4, 6, 150), R('barbell-row', 4, 6, 150), R('overhead-press', 3, 8, 120), R('lat-pulldown', 3, 10, 90), R('bicep-curl', 2, 12, 60)] },
      { name: 'Lower A', days: [2], ex: [R('back-squat', 4, 6, 180), R('glute-bridge', 3, 12, 90), R('lunge', 3, 10, 90), R('plank', 3, 45, 60)] },
      { name: 'Upper B', days: [4], ex: [R('overhead-press', 4, 6, 150), R('pull-up', 4, 8, 120), R('shoulder-press-db', 3, 10, 90), R('tricep-pushdown', 3, 12, 60), R('push-up', 2, 15, 60)] },
      { name: 'Lower B', days: [5], ex: [R('deadlift', 3, 5, 180), R('goblet-squat', 3, 10, 90), R('kb-swing', 3, 15, 60), R('plank', 3, 45, 60)] }] },
    { id: '5x5', name: 'Beginner 5×5', level: 'Beginner', desc: 'Three heavy full-body days. Alternate A and B; add weight every session you hit 5×5.', routines: [
      { name: '5×5 Workout A', days: [1, 5], ex: [R('back-squat', 5, 5, 180), R('bench-press', 5, 5, 180), R('barbell-row', 5, 5, 180)] },
      { name: '5×5 Workout B', days: [3], ex: [R('back-squat', 5, 5, 180), R('overhead-press', 5, 5, 180), R('deadlift', 1, 5, 180)] }] },
    { id: 'fb3', name: 'Full Body 3×/week', level: 'Beginner', desc: 'Simple, time-efficient full-body sessions on Mon / Wed / Fri.', routines: [
      { name: 'Full Body', days: [1, 3, 5], ex: [R('back-squat', 3, 8, 150), R('bench-press', 3, 8, 150), R('barbell-row', 3, 8, 120), R('shoulder-press-db', 2, 10, 90), R('plank', 3, 45, 60)] }] }
  ];
  const progRoutine = (r) => ({ name: r.name, days: r.days.slice(), exercises: r.ex.filter((x) => exInfo(x.id)).map((x) => ({ id: x.id, name: exInfo(x.id).name, sets: x.sets, reps: x.reps, rest: x.rest })) });
  const exName = (e) => e.name || (exInfo(e.id) || {}).name || 'Exercise';

  /* ---------------- audio / vibration / wake lock ---------------- */
  let actx = null, wake = null;
  function audio() {
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume().catch(() => {}); } catch (e) { actx = null; }
    return actx;
  }
  function alarm() {
    const t = T();
    if (t.sound) {
      const c = audio();
      if (c) [0, 0.28, 0.56].forEach((d, i) => {
        try {
          const o = c.createOscillator(), g = c.createGain(), at = c.currentTime + d;
          o.type = 'sine'; o.frequency.value = i === 2 ? 1320 : 880;
          g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.35, at + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.22);
          o.connect(g); g.connect(c.destination); o.start(at); o.stop(at + 0.25);
        } catch (e) { /* ignore */ }
      });
    }
    if (t.vibrate) try { navigator.vibrate && navigator.vibrate([250, 120, 250]); } catch (e) { /* ignore */ }
  }
  function keepAwake() {
    try { if (navigator.wakeLock && !wake && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then((w) => { wake = w; w.addEventListener('release', () => { wake = null; }); }).catch(() => {}); } catch (e) { /* ignore */ }
  }
  function releaseWake() { try { if (wake) wake.release().catch(() => {}); } catch (e) { /* ignore */ } wake = null; }

  /* ---------------- sheet (modal) ---------------- */
  function closeSheet() { $$('.tr-sheet-wrap').forEach((x) => x.remove()); }
  function sheet(html, onMount) {
    closeSheet();
    const o = document.createElement('div');
    o.className = 'tr-sheet-wrap';
    o.innerHTML = `<div class="tr-sheet" role="dialog" aria-modal="true"><button class="x tr-sheet-x" aria-label="Close">×</button>${html}</div>`;
    o.addEventListener('click', (e) => { if (e.target === o || e.target.closest('.tr-sheet-x')) closeSheet(); });
    document.body.appendChild(o);
    if (onMount) onMount(o.firstChild);
    return o.firstChild;
  }
  window.addEventListener('app:leave', () => { closeSheet(); releaseWake(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

  function mountDemo(el, id) {
    const F = window.Figure; if (!F || !exInfo(id)) return;
    try {
      if (typeof F.player === 'function') {
        let r = null;
        try { r = F.player(id, { controls: true }); } catch (e) { r = null; }
        const node = r instanceof Node ? r : r && r.el instanceof Node ? r.el : r && r.root instanceof Node ? r.root : null;
        if (node) { el.appendChild(node); return; }
        try { F.player(el, id); if (el.childNodes.length) return; } catch (e) { /* fall through */ }
      }
      if (typeof F.create === 'function') { el.appendChild(F.create(id)); return; }
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.classList.add('figure'); el.appendChild(svg); F.mount(svg, id);
    } catch (e) { /* demo is optional */ }
  }
  function demoSheet(e) {
    const info = exInfo(e.id), b = histBest(keyOf(e));
    sheet(`<h2 class="tr-sheet-title">${esc(exName(e))}</h2>
      ${info ? `<p class="muted small">${esc(info.muscle || '')}${info.equipment ? ' · ' + esc(info.equipment) : ''}</p>` : ''}
      <div class="tr-demo"></div>
      ${info && Array.isArray(info.cues) ? `<ul class="cues">${info.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>` : ''}
      ${b.n ? `<p class="small">Best: <b>${b.e ? Math.round(b.e) + ' ' + unit() + ' est. 1RM' : b.reps + ' reps'}</b> · ${b.n} sessions logged</p>` : ''}
      <div class="row">${info && info.video ? `<a class="btn yt" href="${esc(info.video)}" target="_blank" rel="noopener">▶ Video</a>` : ''}
        ${info ? `<a class="btn" href="#library/${esc(info.id)}">Library</a>` : ''}<a class="btn" href="#lift-stats/${esc(encodeURIComponent(keyOf(e)))}">History</a></div>`,
    (root) => mountDemo($('.tr-demo', root), e.id));
  }

  /* ---------------- plate math ---------------- */
  function platesFor(total, bar = barWeight(), avail = plates()) {
    let side = (total - bar) / 2;
    const out = [];
    if (side < 0) return { per: [], made: bar, rem: total - bar };
    for (const p of avail) { while (side >= p - 1e-9) { out.push(p); side -= p; } }
    return { per: out, made: bar + 2 * out.reduce((a, b) => a + b, 0), rem: Math.round(side * 2 * 100) / 100 };
  }
  const PLATE_COLORS = { lb: { 45: '#3b82f6', 35: '#facc15', 25: '#22c55e', 10: '#e5e7eb', 5: '#ef4444', 2.5: '#94a3b8' }, kg: { 25: '#ef4444', 20: '#3b82f6', 15: '#facc15', 10: '#22c55e', 5: '#e5e7eb', 2.5: '#64748b', 1.25: '#cbd5e1' } };
  function plateSvg(per) {
    const u = unit(), max = ALL_PLATES[u][0], W = 600, H = 150, cy = H / 2;
    let s = `<svg class="tr-bar-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Plates loaded on barbell">`;
    s += `<rect x="20" y="${cy - 4}" width="${W - 40}" height="8" rx="3" fill="#9aa3b2"/>`;
    s += `<rect x="${W / 2 - 70}" y="${cy - 5}" width="140" height="10" rx="3" fill="#6b7280"/>`;
    const draw = (dir) => {
      let x = W / 2 + dir * 78;
      s += `<rect x="${dir > 0 ? x - 8 : x}" y="${cy - 14}" width="8" height="28" rx="2" fill="#4b5563"/>`;
      x += dir * 2;
      per.forEach((p) => {
        const h = 36 + 84 * Math.sqrt(p / max), w = p >= max * 0.5 ? 18 : p >= max * 0.2 ? 14 : 10;
        const fill = PLATE_COLORS[u][p] || '#a3a3a3';
        s += `<rect x="${dir > 0 ? x : x - w}" y="${cy - h / 2}" width="${w}" height="${h}" rx="3" fill="${fill}" stroke="#0b0d10" stroke-width="1.5"><title>${p} ${u}</title></rect>`;
        x += dir * (w + 1);
      });
    };
    draw(1); draw(-1);
    return s + '</svg>';
  }
  function plateBreakdown(total) {
    const r = platesFor(total);
    const counts = {}; r.per.forEach((p) => (counts[p] = (counts[p] || 0) + 1));
    const txt = r.per.length ? Object.entries(counts).sort((a, b) => b[0] - a[0]).map(([p, n]) => `<span class="tr-plate-chip" style="--pc:${PLATE_COLORS[unit()][p] || '#a3a3a3'}">${n > 1 ? n + '×' : ''}${p}</span>`).join('') : '<span class="muted">Just the bar</span>';
    return { r, html: `${plateSvg(r.per)}<div class="tr-plates-line"><span class="muted small">Per side</span> ${txt}</div>
      ${r.rem > 0 ? `<p class="small tr-warn">Can't make ${fw(total)} exactly with these plates — closest is ${fw(r.made)} ${unit()}.</p>` : ''}
      ${total < barWeight() ? `<p class="small tr-warn">That's lighter than the ${fw(barWeight())} ${unit()} bar.</p>` : ''}` };
  }
  function warmupSets(work, bar = barWeight()) {
    const inc = Math.min(...plates()) * 2 || step();
    const out = [];
    if (bar > 0 && work > bar * 1.25) out.push({ weight: bar, reps: 10 });
    [[0.4, 5], [0.6, 3], [0.8, 2]].forEach(([p, r]) => {
      const w = Math.max(bar, roundTo(work * p, inc));
      if (w < work && !out.some((x) => x.weight === w)) out.push({ weight: w, reps: r });
    });
    if (!out.length && work > 0) out.push({ weight: roundTo(work * 0.5, inc), reps: 8 });
    return out;
  }

  /* ---------------- shared UI bits ---------------- */
  function tabs(active) {
    const t = [['workouts', 'Workout'], ['routines', 'Routines'], ['lift-stats', 'Progress'], ['lift-tools', 'Tools']];
    return `<nav class="tr-tabs" aria-label="Training">${t.map(([id, l]) => `<a href="#${id}" class="${id === active ? 'on' : ''}">${l}</a>`).join('')}</nav>`;
  }
  function markNav() { $$('.nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#workouts')); }
  function exOptions() {
    const groups = {};
    exList().forEach((e) => { const g = e.muscle || 'Other'; (groups[g] = groups[g] || []).push(e); });
    return Object.keys(groups).sort().map((m) => `<optgroup label="${esc(m)}">${groups[m].slice().sort((a, b) => a.name.localeCompare(b.name)).map((e) => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('')}</optgroup>`).join('');
  }
  const restOptions = (cur) => [30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300].concat(cur && ![30, 45, 60, 75, 90, 105, 120, 150, 180, 210, 240, 300].includes(cur) ? [cur] : [])
    .sort((a, b) => a - b).map((s) => `<option value="${s}" ${s === cur ? 'selected' : ''}>${mmss(s)}</option>`).join('');
  const stat = (label, value, sub) => `<div class="tile"><div class="tile-label">${label}</div><div class="tile-value">${value}</div><div class="tile-sub">${sub || ''}</div></div>`;
  const wVolume = (w) => (w.exercises || []).reduce((a, e) => a + (e.sets || []).filter(isWorking).reduce((b, s) => b + (+s.weight || 0) * (+s.reps || 0), 0), 0);
  const wSets = (w) => (w.exercises || []).reduce((a, e) => a + (e.sets || []).filter(isWorking).length, 0);

  /* ================= LIVE SESSION ================= */
  const active = () => S.s.activeSession || null;
  function newSessEx(re, excludeId) {
    const e = { uid: uid(), id: re.id || null, name: exName(re), targetReps: +re.reps || null, rest: +re.rest || 0, sets: [] };
    if (!e.rest) e.rest = restFor(e);
    e.sug = suggest(e, excludeId);
    const n = Math.max(1, +re.sets || 3);
    for (let i = 0; i < n; i++) e.sets.push({ type: 'working', reps: '', weight: '', rpe: '', done: false });
    return e;
  }
  function startSession(opts = {}) {
    if (active() && !confirm('A workout is already in progress. Discard it and start a new one?')) { location.hash = '#session'; return; }
    const id = uid();
    let exercises = [];
    if (opts.routine) exercises = opts.routine.exercises.map((x) => newSessEx(x, id));
    if (opts.fromWorkout) exercises = opts.fromWorkout.exercises.map((x) => {
      const ws = x.sets.filter(isWorking);
      return newSessEx({ id: x.id, name: x.name, sets: ws.length || 3, reps: ws.length ? Math.max(...ws.map((s) => +s.reps || 0)) : null }, id);
    });
    S.s.activeSession = { id, name: opts.name || (opts.routine && opts.routine.name) || 'Workout', routineId: opts.routine && opts.routine.id || null,
      date: today(), start: Date.now(), notes: '', durationOverride: null, exercises, rest: null };
    summary = null;
    S.save();
    audio();
    if (location.hash === '#session') render.session(); else location.hash = '#session';
  }
  function prevSets(a, e) { const h = exHistory(keyOf(e), a.id)[0]; return h ? h.sets : []; }
  function prevFor(prev, sets, j) {
    const type = sets[j].type || 'working';
    const ord = sets.slice(0, j).filter((s) => (s.type || 'working') === type).length;
    return prev.filter((s) => (s.type || 'working') === type)[ord] || null;
  }
  function placeholders(e, prev, j) {
    const s = e.sets[j], p = prevFor(prev, e.sets, j);
    if (s.type === 'working' && e.sug) return { weight: e.sug.weight ? fw(e.sug.weight) : (p ? fw(+p.weight || '') : ''), reps: e.sug.reps || '' };
    if (s.type === 'drop' && p) return { weight: fw(+p.weight || 0), reps: p.reps };
    return { weight: p ? (+p.weight ? fw(+p.weight) : '') : '', reps: p ? p.reps : (s.type === 'working' && e.targetReps) || '' };
  }

  function sessionView(arg) {
    markNav();
    if (arg === 'summary' && summary) return summaryView();
    const a = active();
    if (!a) { location.replace('#workouts'); return; }
    keepAwake();
    const u = unit();
    const done = a.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
    const total = a.exercises.reduce((n, e) => n + e.sets.length, 0);
    const vol = a.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done && isWorking(s)).reduce((b, s) => b + (+s.weight || 0) * (+s.reps || 0), 0), 0);
    main.innerHTML = `
      <div class="tr-live">
        <header class="tr-live-head">
          <div class="tr-live-title"><input id="tr-name" class="tr-name" value="${esc(a.name)}" aria-label="Workout name">
            <div class="tr-live-sub"><span class="tr-clock" data-elapsed>${clock(Date.now() - a.start)}</span><span>${done}/${total} sets</span><span>${kfmt(vol)} ${u}</span></div></div>
          <button class="btn primary tr-finish" data-act="finish">Finish</button>
        </header>
        <div class="tr-progress"><i style="width:${total ? (done / total) * 100 : 0}%"></i></div>
        ${a.exercises.length ? '' : `<div class="card tr-empty"><p><b>Empty workout.</b> Add your first exercise below.</p></div>`}
        ${a.exercises.map((e, i) => exCard(a, e, i)).join('')}
        <section class="card tr-add">
          <select id="tr-add-ex" aria-label="Add exercise"><option value="">＋ Add exercise…</option>${exOptions()}<option value="__custom">Custom exercise…</option></select>
        </section>
        <details class="card tr-details"><summary>Notes &amp; details</summary>
          <div class="row"><label>Date<input type="date" id="tr-date" value="${esc(a.date)}"></label>
            <label>Duration override (min)<input type="number" inputmode="numeric" id="tr-dur" min="1" placeholder="auto" value="${esc(a.durationOverride || '')}"></label></div>
          <label>Notes<textarea id="tr-notes" rows="3" placeholder="How did it feel?">${esc(a.notes)}</textarea></label>
        </details>
        <div class="tr-live-foot"><button class="btn danger" data-act="discard">Discard workout</button><button class="btn primary" data-act="finish">Finish workout</button></div>
        <div class="tr-spacer"></div>
      </div>`;
    bindSession();
    tick();
  }
  function exCard(a, e, i) {
    const u = unit(), prev = prevSets(a, e), info = exInfo(e.id);
    let wn = 0;
    const sug = e.sug;
    return `<section class="card tr-ex" data-i="${i}">
      <div class="tr-ex-head">
        <button class="tr-ex-title" data-act="demo" title="Demo &amp; history"><span>${esc(e.name)}</span>${info ? '<small>▶ demo</small>' : ''}</button>
        <div class="tr-ex-tools">
          <button class="tr-icon" data-act="up" aria-label="Move up" ${i === 0 ? 'disabled' : ''}>↑</button>
          <button class="tr-icon" data-act="down" aria-label="Move down" ${i === a.exercises.length - 1 ? 'disabled' : ''}>↓</button>
          <button class="tr-icon danger" data-act="rm-ex" aria-label="Remove exercise">✕</button></div>
      </div>
      ${sug ? `<div class="tr-sug ${sug.kind}"><span class="tr-sug-ic">${sug.kind === 'up' ? '↑' : sug.kind === 'down' ? '↓' : '→'}</span>
        <span class="grow">Try <b>${sug.weight ? fw(sug.weight) + ' ' + u + ' × ' : ''}${sug.reps} reps</b><span class="muted"> — ${esc(sug.why)}</span></span>
        <button class="btn small" data-act="apply-sug">Apply</button></div>` : e.targetReps ? `<div class="tr-sug same"><span class="tr-sug-ic">◎</span><span class="grow">Target <b>${e.targetReps} reps</b> <span class="muted">— first time logging this; pick a weight you could do for ${e.targetReps + 2}</span></span></div>` : ''}
      <div class="tr-ex-meta">
        <label class="tr-rest-pick">⏱ Rest <select data-rest aria-label="Rest timer">${restOptions(e.rest)}</select></label>
        <button class="btn small" data-act="warmup">+ Warm-up</button>
        <button class="btn small" data-act="plates">Plates</button>
      </div>
      <div class="tr-sets" role="table">
        <div class="tr-set tr-set-head" role="row"><span>Set</span><span>Previous</span><span>${u}</span><span>Reps</span><span>RPE</span><span>✓</span></div>
        ${e.sets.map((s, j) => {
          const p = prevFor(prev, e.sets, j), ph = placeholders(e, prev, j);
          const label = s.type === 'warmup' ? 'W' : s.type === 'drop' ? 'D' : ++wn;
          return `<div class="tr-set ${s.done ? 'done' : ''} t-${s.type || 'working'}" role="row" data-j="${j}">
            <button class="tr-type" data-act="type" aria-label="Set type (tap to change)" title="Tap: working → warm-up → drop">${label}</button>
            <button class="tr-prev" data-act="prev" ${p ? '' : 'disabled'} aria-label="Copy previous">${p ? (+p.weight ? fw(+p.weight) + '×' : '') + esc(p.reps) + (p.rpe ? ' @' + esc(p.rpe) : '') : '—'}</button>
            <input data-f="weight" inputmode="decimal" type="number" step="any" min="0" placeholder="${esc(ph.weight)}" value="${esc(s.weight)}" aria-label="Weight">
            <input data-f="reps" inputmode="numeric" type="number" min="0" placeholder="${esc(ph.reps)}" value="${esc(s.reps)}" aria-label="Reps">
            <select data-f="rpe" aria-label="RPE"><option value="">–</option>${[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map((r) => `<option ${String(s.rpe) === String(r) ? 'selected' : ''}>${r}</option>`).join('')}</select>
            <button class="tr-check" data-act="done" aria-label="${s.done ? 'Mark not done' : 'Complete set'}" aria-pressed="${!!s.done}">${s.pr ? '🏆' : '✓'}</button>
          </div>`;
        }).join('')}
      </div>
      <div class="tr-set-actions"><button class="btn" data-act="add-set">＋ Add set</button><button class="btn" data-act="rm-set" ${e.sets.length ? '' : 'disabled'}>− Remove set</button></div>
    </section>`;
  }
  function bindSession() {
    const a = active();
    const loc = (el) => {
      const card = el.closest('.tr-ex'); if (!card) return {};
      const e = a.exercises[+card.dataset.i], row = el.closest('.tr-set');
      return { e, i: +card.dataset.i, j: row && row.dataset.j != null ? +row.dataset.j : null };
    };
    main.oninput = (ev) => {
      const t = ev.target;
      if (t.id === 'tr-name') a.name = t.value;
      else if (t.id === 'tr-notes') a.notes = t.value;
      else if (t.id === 'tr-dur') a.durationOverride = num(t.value);
      else if (t.dataset.f && t.tagName === 'INPUT') { const { e, j } = loc(t); e.sets[j][t.dataset.f] = t.value; }
      else return;
      saveSoon();
    };
    main.onchange = (ev) => {
      const t = ev.target;
      if (t.id === 'tr-date') { if (t.value) a.date = t.value; S.save(); }
      else if (t.dataset.f === 'rpe') { const { e, j } = loc(t); e.sets[j].rpe = t.value; S.save(); }
      else if (t.hasAttribute('data-rest')) { const { e } = loc(t); e.rest = +t.value; T().restByEx[keyOf(e)] = e.rest; S.save(); toast(`${e.name}: rest ${mmss(e.rest)}`); }
      else if (t.id === 'tr-add-ex') {
        const v = t.value; if (!v) return;
        let ex = null;
        if (v === '__custom') { const n = prompt('Exercise name'); if (n && n.trim()) ex = newSessEx({ id: null, name: n.trim() }, a.id); }
        else ex = newSessEx({ id: v }, a.id);
        if (ex) { a.exercises.push(ex); S.save(); sessionView(); const cards = $$('.tr-ex'); if (cards.length) cards[cards.length - 1].scrollIntoView({ block: 'center', behavior: 'smooth' }); }
        else t.value = '';
      }
    };
    main.onclick = (ev) => {
      const b = ev.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act, { e, i, j } = loc(b);
      audio();
      if (act === 'finish') return finish();
      if (act === 'discard') { if (confirm('Discard this workout? Nothing will be saved.')) { S.s.activeSession = null; S.save(); toast('Workout discarded'); location.hash = '#workouts'; } return; }
      if (!e) return;
      if (act === 'demo') return demoSheet(e);
      if (act === 'plates') {
        const ws = e.sets.find((s) => !s.done && isWorking(s)) || e.sets[0];
        const w = num(ws && ws.weight) || (e.sug && e.sug.weight) || num(ws && placeholders(e, prevSets(a, e), e.sets.indexOf(ws)).weight) || barWeight();
        return platesSheet(w);
      }
      if (act === 'up' && i > 0) { a.exercises.splice(i - 1, 0, a.exercises.splice(i, 1)[0]); }
      else if (act === 'down' && i < a.exercises.length - 1) { a.exercises.splice(i + 1, 0, a.exercises.splice(i, 1)[0]); }
      else if (act === 'rm-ex') { if (e.sets.some((s) => s.done) && !confirm(`Remove ${e.name} and its completed sets?`)) return; a.exercises.splice(i, 1); }
      else if (act === 'add-set') { const last = e.sets[e.sets.length - 1]; e.sets.push({ type: last && last.type === 'drop' ? 'drop' : 'working', reps: '', weight: last ? last.weight : '', rpe: '', done: false }); }
      else if (act === 'rm-set') { let k = -1; for (let x = e.sets.length - 1; x >= 0; x--) if (!e.sets[x].done) { k = x; break; } if (k < 0) k = e.sets.length - 1; e.sets.splice(k, 1); }
      else if (act === 'type') { const order = ['working', 'warmup', 'drop']; const s = e.sets[j]; s.type = order[(order.indexOf(s.type || 'working') + 1) % 3]; }
      else if (act === 'prev') { const p = prevFor(prevSets(a, e), e.sets, j); if (p) { e.sets[j].weight = +p.weight ? fw(+p.weight) : ''; e.sets[j].reps = p.reps; } }
      else if (act === 'apply-sug' && e.sug) { e.sets.forEach((s) => { if (!s.done && s.type === 'working') { s.weight = e.sug.weight ? fw(e.sug.weight) : ''; s.reps = e.sug.reps; } }); toast('Suggestion applied'); }
      else if (act === 'warmup') {
        const first = e.sets.find((s) => s.type === 'working');
        const work = num(first && first.weight) || (e.sug && e.sug.weight) || (first && num(placeholders(e, prevSets(a, e), e.sets.indexOf(first)).weight));
        if (!work) return toast('Enter a working weight first', true);
        if (e.sets.some((s) => s.type === 'warmup') && !confirm('Replace existing warm-up sets?')) return;
        e.sets = e.sets.filter((s) => s.type !== 'warmup');
        const wu = warmupSets(work);
        e.sets.unshift(...wu.map((x) => ({ type: 'warmup', weight: fw(x.weight), reps: x.reps, rpe: '', done: false })));
        toast(`${wu.length} warm-up sets added`);
      }
      else if (act === 'done') { if (!completeSet(a, e, j)) return; }
      else return;
      S.save(); sessionView();
    };
  }
  function completeSet(a, e, j) {
    const s = e.sets[j];
    if (s.done) { s.done = false; s.pr = false; return true; }
    const ph = placeholders(e, prevSets(a, e), j);
    if (s.weight === '' && ph.weight !== '') s.weight = ph.weight;
    if (s.reps === '' && ph.reps !== '') s.reps = String(ph.reps);
    if (!(+s.reps > 0)) { toast('Enter reps first', true); return false; }
    s.done = true; s.doneAt = Date.now();
    if (isWorking(s)) {
      const best = histBest(keyOf(e), a.id), w = +s.weight || 0, r = +s.reps;
      const sessBest = e.sets.filter((x) => x !== s && x.done && isWorking(x)).reduce((m, x) => Math.max(m, w ? est(+x.weight || 0, +x.reps) : +x.reps), 0);
      const v = w ? est(w, r) : r, hb = w ? best.e : best.reps;
      if (best.n && v > hb && v > sessBest) { s.pr = true; toast(`🏆 New PR — ${e.name} ${w ? fw(w) + '×' : ''}${r}${w ? ` (est. 1RM ${Math.round(v)})` : ' reps'}`); }
    }
    const rest = +e.rest || restFor(e);
    if (rest > 0 && s.type !== 'drop') a.rest = { end: Date.now() + rest * 1000, total: rest, label: e.name };
    try { T().vibrate && navigator.vibrate && navigator.vibrate(30); } catch (err) { /* ignore */ }
    return true;
  }
  function platesSheet(w) {
    sheet(`<h2 class="tr-sheet-title">Plate calculator</h2>
      <div class="row"><label>Total (${unit()})<input type="number" inputmode="decimal" id="ps-w" value="${fw(w)}"></label>
        <label>Bar<select id="ps-bar">${BARS[unit()].map((b) => `<option value="${b}" ${b === barWeight() ? 'selected' : ''}>${b ? b + ' ' + unit() : 'No bar'}</option>`).join('')}</select></label></div>
      <div id="ps-out"></div>`, (root) => {
      const draw = () => { $('#ps-out', root).innerHTML = plateBreakdown(+$('#ps-w', root).value || 0).html; };
      $('#ps-w', root).oninput = draw;
      $('#ps-bar', root).onchange = (ev) => { T().bar[unit()] = +ev.target.value; S.save(); draw(); };
      draw();
    });
  }

  /* finish & summary */
  let summary = null;
  function finish() {
    const a = active(); if (!a) return;
    flush();
    const doneN = a.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
    if (!doneN) { if (confirm('No sets are checked off yet. Discard this workout?')) { S.s.activeSession = null; S.save(); location.hash = '#workouts'; } return; }
    const undone = a.exercises.reduce((n, e) => n + e.sets.filter((s) => !s.done).length, 0);
    if (undone && !confirm(`${undone} unchecked set${undone > 1 ? 's' : ''} will be dropped. Finish workout?`)) return;
    const prs = [];
    a.exercises.forEach((e) => {
      const best = histBest(keyOf(e), a.id); if (!best.n) return;
      const ds = e.sets.filter((s) => s.done && isWorking(s));
      if (!ds.length) return;
      const top = ds.reduce((m, s) => (est(+s.weight || 0, +s.reps) > est(+m.weight || 0, +m.reps) ? s : m), ds[0]);
      const e1 = est(+top.weight || 0, +top.reps);
      const heavy = Math.max(...ds.map((s) => +s.weight || 0)), reps = Math.max(...ds.map((s) => +s.reps || 0));
      if (e1 > best.e) prs.push({ name: e.name, what: 'Est. 1RM', val: `${Math.round(e1)} ${unit()}`, from: best.e ? Math.round(best.e) : null, set: `${fw(+top.weight)}×${top.reps}` });
      if (heavy > best.w && best.w) prs.push({ name: e.name, what: 'Heaviest weight', val: `${fw(heavy)} ${unit()}`, from: fw(best.w) });
      if (!heavy && reps > best.reps) prs.push({ name: e.name, what: 'Most reps', val: `${reps} reps`, from: best.reps || null });
    });
    const end = Date.now();
    const clean = (s) => { const o = { reps: +s.reps || 0, weight: +s.weight || 0 }; if (s.type && s.type !== 'working') o.type = s.type; if (s.rpe) o.rpe = +s.rpe; if (s.pr) o.pr = true; return o; };
    const w = {
      id: a.id, date: a.date, name: (a.name || 'Workout').trim() || 'Workout', source: 'Manual',
      duration: a.durationOverride || Math.max(1, Math.round((end - a.start) / 60000)), notes: a.notes || '',
      routineId: a.routineId || null, startedAt: a.start, endedAt: end,
      exercises: a.exercises.map((e) => ({ id: e.id, name: e.name, sets: e.sets.filter((s) => s.done).map(clean) })).filter((e) => e.sets.length)
    };
    w.volume = Math.round(wVolume(w));
    S.s.workouts.push(w);
    S.s.activeSession = null;
    S.save();
    summary = { w, prs, sets: wSets(w) };
    releaseWake();
    location.hash = '#session/summary';
  }
  function summaryView() {
    const { w, prs, sets } = summary, u = unit();
    const n = S.s.workouts.filter((x) => (x.exercises || []).length).length;
    main.innerHTML = `
      <div class="tr-summary">
        <div class="tr-summary-hero card callout"><div class="tr-medal">${prs.length ? '🏆' : '💪'}</div>
          <h1>Workout complete!</h1><p class="muted">${esc(w.name)} · ${fmt(w.date, { weekday: 'long', month: 'short', day: 'numeric' })} · workout #${n}</p></div>
        <div class="tiles tr-tiles">${stat('Duration', w.duration + ' min')}${stat('Volume', kfmt(w.volume) + ' ' + u)}${stat('Sets', sets)}${stat('PRs', prs.length, prs.length ? 'new records!' : 'keep pushing')}</div>
        ${prs.length ? `<section class="card"><h2>Personal records</h2><ul class="tr-pr-list">${prs.map((p) => `<li><span class="tr-pr-ic">🏆</span><div class="grow"><b>${esc(p.name)}</b><div class="muted small">${esc(p.what)}${p.set ? ' · ' + esc(p.set) : ''}</div></div><div class="tr-pr-val">${esc(p.val)}${p.from ? `<div class="muted small">was ${esc(p.from)}</div>` : ''}</div></li>`).join('')}</ul></section>` : ''}
        <section class="card"><h2>Exercises</h2>${w.exercises.map((e) => `<div class="tr-sum-ex"><b>${esc(e.name)}</b><div>${e.sets.map((s) => `<span class="set-pill ${s.type ? 't-' + s.type : ''}">${s.type === 'warmup' ? 'W ' : s.type === 'drop' ? 'D ' : ''}${s.weight ? fw(s.weight) + '×' : ''}${s.reps}${s.rpe ? ' @' + s.rpe : ''}${s.pr ? ' 🏆' : ''}</span>`).join('')}</div></div>`).join('')}</section>
        <div class="row end"><button class="btn" id="tr-sum-routine">Save as routine</button><a class="btn primary" href="#workouts">Done</a></div>
      </div>`;
    $('#tr-sum-routine').onclick = () => { saveAsRoutine(w); };
  }
  function saveAsRoutine(w) {
    const name = prompt('Routine name', w.name); if (!name) return;
    T();
    S.s.routines.push({ id: uid(), name, days: [], exercises: w.exercises.map((e) => { const ws = e.sets.filter(isWorking); return { id: e.id, name: e.name, sets: ws.length || 3, reps: ws.length ? Math.max(...ws.map((s) => +s.reps || 0)) : 8, rest: restFor(e) }; }) });
    S.save(); toast('Routine saved');
  }

  /* ================= HUB (workouts) ================= */
  let showAllHistory = false;
  function hubView() {
    T();
    const a = active(), d = today(), dow = new Date().getDay(), u = unit();
    const todays = S.s.routines.filter((r) => (r.days || []).includes(dow));
    const ws = weekStart(d), week = range(addDays(ws, 6), 7);
    const wkW = S.s.workouts.filter((w) => w.date >= ws && w.date <= addDays(ws, 6));
    const wkVol = wkW.reduce((n, w) => n + wVolume(w), 0);
    const streak = weekStreak();
    const all = S.s.workouts.slice().sort((x, y) => y.date.localeCompare(x.date) || (y.endedAt || 0) - (x.endedAt || 0));
    const doneToday = S.s.workouts.some((w) => w.date === d && (w.exercises || []).length);
    main.innerHTML = `
      <header class="page-head"><div><h1>Workouts</h1><p class="muted">Train live with rest timers, follow a program, and watch your lifts climb.</p></div>
        <div class="head-actions">${a ? '' : '<button class="btn primary tr-head-start" data-act="start-empty">▶ Start empty workout</button>'}</div></header>
      ${tabs('workouts')}
      ${a ? `<section class="card callout tr-resume"><div class="grow"><div class="tr-live-dot">Workout in progress</div><b>${esc(a.name)}</b>
          <span class="muted"> · <span data-elapsed>${clock(Date.now() - a.start)}</span> · ${a.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0)} sets done</span></div>
          <a class="btn primary big" href="#session">Resume</a></section>` : ''}
      <div class="grid2">
        <section class="card tr-today"><h2>Today · ${DAYS[dow]}</h2>
          ${todays.length ? todays.map((r) => `<div class="tr-routine-mini"><div class="grow"><b>${esc(r.name)}</b><div class="muted small">${r.exercises.map((e) => esc(exName(e))).join(' · ')}</div></div>
              <button class="btn primary big" data-act="start" data-id="${esc(r.id)}">▶ Start</button></div>`).join('')
            : `<p class="muted">${S.s.routines.length ? (doneToday ? 'Nice work today. Nothing else scheduled.' : 'Nothing scheduled today — rest, or pick a routine:') : 'No routines yet. Pick a <a href="#routines">program</a> or start an empty workout.'}</p>`}
          ${S.s.routines.length ? `<div class="tr-quick">${S.s.routines.filter((r) => !todays.includes(r)).map((r) => `<button class="chip" data-act="start" data-id="${esc(r.id)}">▶ ${esc(r.name)}</button>`).join('')}</div>` : ''}
          ${a ? '' : '<div class="row"><button class="btn big" data-act="start-empty">Start empty workout</button></div>'}
        </section>
        <section class="card"><h2>This week</h2>
          <div class="tr-week">${week.map((x) => {
            const wd = parse(x).getDay(), did = S.s.workouts.filter((w) => w.date === x), sch = S.s.routines.filter((r) => (r.days || []).includes(wd));
            return `<div class="tr-wday ${x === d ? 'today' : ''} ${did.length ? 'did' : ''}"><span class="tr-wd">${DAYS[wd][0]}</span><span class="tr-wdot">${did.length ? '✓' : parse(x).getDate()}</span><span class="tr-wname">${esc(did.length ? did[0].name : sch.length ? sch[0].name : '')}</span></div>`;
          }).join('')}</div>
          <div class="tr-mini-stats"><div><b>${wkW.length}</b><span>/ ${S.s.goals.workoutsPerWeek || 4} workouts</span></div><div><b>${kfmt(wkVol)}</b><span>${u} volume</span></div><div><b>${streak.current}</b><span>week streak</span></div></div>
        </section>
      </div>
      <section class="card"><div class="tr-card-head"><h2>History</h2><span class="muted small">${all.length} workouts</span></div>
        ${historyList(showAllHistory ? all : all.slice(0, 12))}
        ${all.length > 12 ? `<div class="row end"><button class="btn small" data-act="more">${showAllHistory ? 'Show less' : `Show all ${all.length}`}</button></div>` : ''}</section>`;
    main.onclick = (ev) => {
      const b = ev.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act;
      if (act === 'start-empty') startSession({ name: 'Workout' });
      else if (act === 'start') { const r = S.s.routines.find((x) => x.id === b.dataset.id); if (r) startSession({ routine: r }); }
      else if (act === 'more') { showAllHistory = !showAllHistory; hubView(); }
      else if (act === 'del-w') { if (confirm('Delete this workout?')) { S.remove('workouts', b.dataset.id); hubView(); } }
      else if (act === 'repeat') { const w = S.s.workouts.find((x) => x.id === b.dataset.id); if (w) startSession({ fromWorkout: w, name: w.name }); }
      else if (act === 'as-routine') { const w = S.s.workouts.find((x) => x.id === b.dataset.id); if (w) { saveAsRoutine(w); } }
    };
  }
  function historyList(list) {
    if (!list.length) return '<p class="muted">No workouts yet — your finished sessions show up here.</p>';
    const u = unit();
    return `<ul class="wlist tr-hist">${list.map((w) => {
      const lift = (w.exercises || []).length, vol = wVolume(w);
      return `<li><details><summary><span class="w-date">${fmt(w.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
        <span class="w-name">${esc(w.name)}</span>${window.App.h.sourceBadge(w.source)}
        <span class="w-meta">${w.duration ? w.duration + ' min' : ''}${lift ? ' · ' + wSets(w) + ' sets' : ''}${vol ? ' · ' + kfmt(vol) + ' ' + u : ''}${w.calories ? ' · ' + w.calories + ' kcal' : ''}${(w.exercises || []).some((e) => e.sets.some((s) => s.pr)) ? ' · 🏆' : ''}</span></summary>
        <div class="w-body">${(w.exercises || []).map((e) => `<div><b>${esc(e.name)}</b>: ${e.sets.map((s) => `<span class="${s.type === 'warmup' ? 'muted' : ''}">${s.type === 'warmup' ? 'W ' : s.type === 'drop' ? 'D ' : ''}${s.weight ? fw(s.weight) + '×' : ''}${s.reps}${s.weight ? '' : ' BW'}${s.rpe ? ' @' + s.rpe : ''}</span>`).join(', ')}</div>`).join('')}
          ${w.avgHR ? `<div class="muted">Avg HR ${Math.round(w.avgHR)} bpm</div>` : ''}${w.notes ? `<div class="muted">${esc(w.notes)}</div>` : ''}
          <div class="row">${lift ? `<button class="btn small" data-act="repeat" data-id="${esc(w.id)}">↻ Repeat</button><button class="btn small" data-act="as-routine" data-id="${esc(w.id)}">Save as routine</button>` : ''}
          <button class="btn small danger" data-act="del-w" data-id="${esc(w.id)}">Delete</button></div></div></details></li>`;
    }).join('')}</ul>`;
  }

  /* ================= ROUTINES ================= */
  let editing = null;
  function routinesView() {
    T(); markNav();
    const mine = S.s.routines;
    main.innerHTML = `
      <header class="page-head"><div><h1>Routines</h1><p class="muted">Build your own or start from a proven program. Schedule by weekday.</p></div>
        <div class="head-actions"><button class="btn primary" data-act="new">＋ New routine</button></div></header>
      ${tabs('routines')}
      ${editing ? editorHtml() : ''}
      <h2 class="tr-section">My routines</h2>
      ${mine.length ? `<div class="tr-rgrid">${mine.map((r) => `
        <article class="card tr-rcard"><div class="tr-card-head"><h3>${esc(r.name)}</h3><div class="tr-days">${WEEK_ORDER.map((d) => `<span class="${(r.days || []).includes(d) ? 'on' : ''}">${DAYS[d][0]}</span>`).join('')}</div></div>
          <ol class="tr-rlist">${r.exercises.map((e) => `<li><span>${esc(exName(e))}</span><span class="muted">${e.sets}×${e.reps || '—'}</span></li>`).join('')}</ol>
          <div class="row"><button class="btn primary" data-act="start" data-id="${esc(r.id)}">▶ Start</button><button class="btn" data-act="edit" data-id="${esc(r.id)}">Edit</button>
            <button class="btn" data-act="dup" data-id="${esc(r.id)}">Copy</button><button class="tr-icon danger" data-act="del" data-id="${esc(r.id)}" aria-label="Delete routine" title="Delete">✕</button></div></article>`).join('')}</div>`
        : '<div class="card"><p class="muted">No routines yet. Create one or add a program below.</p></div>'}
      <h2 class="tr-section">Programs</h2>
      <div class="tr-rgrid">${PROGRAMS.map((p) => {
        const added = mine.some((r) => r.programId === p.id);
        return `<article class="card tr-prog"><div class="tr-card-head"><h3>${esc(p.name)}</h3><span class="badge">${esc(p.level)}</span></div>
          <p class="muted small">${esc(p.desc)}</p>
          ${p.routines.map((r, k) => `<div class="tr-prog-day"><div class="grow"><b>${esc(r.name)}</b> <span class="muted small">${r.days.map((d) => DAYS[d]).join(', ')}</span>
            <div class="muted small">${r.ex.filter((x) => exInfo(x.id)).map((x) => `${esc(exInfo(x.id).name)} ${x.sets}×${x.reps}`).join(' · ')}</div></div>
            <button class="btn small" data-act="prog-start" data-p="${p.id}" data-k="${k}">▶</button></div>`).join('')}
          <div class="row"><button class="btn ${added ? '' : 'primary'}" data-act="adopt" data-p="${p.id}" ${added ? 'disabled' : ''}>${added ? '✓ Added' : '＋ Add to my routines'}</button></div></article>`;
      }).join('')}</div>`;
    bindRoutines();
  }
  function editorHtml() {
    const r = editing;
    return `<section class="card callout tr-editor" id="tr-editor"><h2>${r.isNew ? 'New routine' : 'Edit routine'}</h2>
      <label>Name<input id="re-name" value="${esc(r.name)}" placeholder="e.g. Push Day"></label>
      <div class="tr-label">Scheduled days</div>
      <div class="tr-daypick">${WEEK_ORDER.map((d) => `<button class="chip ${r.days.includes(d) ? 'on' : ''}" data-act="day" data-d="${d}" aria-pressed="${r.days.includes(d)}">${DAYS[d]}</button>`).join('')}</div>
      <div class="tr-re-list">${r.exercises.length ? `<div class="tr-re-row tr-re-head"><span>Exercise</span><span>Sets</span><span>Reps</span><span>Rest</span><span></span></div>` : ''}
        ${r.exercises.map((e, i) => `<div class="tr-re-row" data-i="${i}"><span class="tr-re-name">${esc(exName(e))}</span>
          <input type="number" inputmode="numeric" min="1" max="20" data-f="sets" value="${esc(e.sets)}" aria-label="Sets">
          <input type="number" inputmode="numeric" min="1" max="100" data-f="reps" value="${esc(e.reps)}" aria-label="Target reps">
          <select data-f="rest" aria-label="Rest">${restOptions(+e.rest || restFor(e))}</select>
          <span class="tr-re-tools"><button class="tr-icon" data-act="re-up" ${i ? '' : 'disabled'} aria-label="Move up">↑</button><button class="tr-icon" data-act="re-down" ${i < r.exercises.length - 1 ? '' : 'disabled'} aria-label="Move down">↓</button><button class="tr-icon danger" data-act="re-rm" aria-label="Remove">✕</button></span></div>`).join('')}</div>
      <div class="row"><select id="re-add" class="grow" aria-label="Add exercise"><option value="">＋ Add exercise…</option>${exOptions()}<option value="__custom">Custom exercise…</option></select></div>
      <div class="row end"><button class="btn" data-act="re-cancel">Cancel</button><button class="btn primary" data-act="re-save">Save routine</button></div></section>`;
  }
  function bindRoutines() {
    main.oninput = (ev) => {
      if (!editing) return;
      const t = ev.target;
      if (t.id === 're-name') editing.name = t.value;
      else if (t.dataset.f && t.tagName === 'INPUT') { const row = t.closest('.tr-re-row'); editing.exercises[+row.dataset.i][t.dataset.f] = num(t.value); }
    };
    main.onchange = (ev) => {
      if (!editing) return;
      const t = ev.target;
      if (t.dataset.f === 'rest') { const row = t.closest('.tr-re-row'); editing.exercises[+row.dataset.i].rest = +t.value; }
      else if (t.id === 're-add' && t.value) {
        if (t.value === '__custom') { const n = prompt('Exercise name'); if (n && n.trim()) editing.exercises.push({ id: null, name: n.trim(), sets: 3, reps: 10, rest: T().defaultRest }); }
        else { const info = exInfo(t.value); const e = { id: t.value, name: info ? info.name : t.value, sets: 3, reps: isLower({ id: t.value }) ? 8 : 10 }; e.rest = restFor(e); editing.exercises.push(e); }
        routinesView();
      }
    };
    main.onclick = (ev) => {
      const b = ev.target.closest('[data-act]'); if (!b) return;
      const act = b.dataset.act, find = () => S.s.routines.find((x) => x.id === b.dataset.id);
      const row = b.closest('.tr-re-row'), i = row ? +row.dataset.i : -1;
      if (act === 'new') { editing = { id: uid(), isNew: true, name: '', days: [], exercises: [] }; routinesView(); $('#re-name').focus(); $('#tr-editor').scrollIntoView({ block: 'start' }); }
      else if (act === 'edit') { editing = JSON.parse(JSON.stringify(find())); editing.days = editing.days || []; routinesView(); $('#tr-editor').scrollIntoView({ block: 'start' }); }
      else if (act === 'dup') { const r = JSON.parse(JSON.stringify(find())); r.id = uid(); r.name += ' (copy)'; r.days = []; delete r.programId; S.s.routines.push(r); S.save(); routinesView(); }
      else if (act === 'del') { const r = find(); if (r && confirm(`Delete routine "${r.name}"?`)) { S.s.routines = S.s.routines.filter((x) => x !== r); S.save(); routinesView(); } }
      else if (act === 'start') { const r = find(); if (r) startSession({ routine: r }); }
      else if (act === 'adopt') {
        const p = PROGRAMS.find((x) => x.id === b.dataset.p);
        p.routines.forEach((r) => S.s.routines.push({ id: uid(), programId: p.id, ...progRoutine(r) }));
        S.save(); toast(`${p.name} added — ${p.routines.length} routine${p.routines.length > 1 ? 's' : ''} scheduled`); routinesView();
      }
      else if (act === 'prog-start') { const p = PROGRAMS.find((x) => x.id === b.dataset.p), r = progRoutine(p.routines[+b.dataset.k]); startSession({ routine: { id: null, ...r } }); }
      else if (!editing) return;
      else if (act === 'day') { const d = +b.dataset.d; editing.days = editing.days.includes(d) ? editing.days.filter((x) => x !== d) : editing.days.concat(d); routinesView(); }
      else if (act === 're-up' && i > 0) { editing.exercises.splice(i - 1, 0, editing.exercises.splice(i, 1)[0]); routinesView(); }
      else if (act === 're-down') { editing.exercises.splice(i + 1, 0, editing.exercises.splice(i, 1)[0]); routinesView(); }
      else if (act === 're-rm') { editing.exercises.splice(i, 1); routinesView(); }
      else if (act === 're-cancel') { editing = null; routinesView(); }
      else if (act === 're-save') {
        const r = editing;
        if (!r.name.trim()) { toast('Give the routine a name', true); $('#re-name').focus(); return; }
        if (!r.exercises.length) return toast('Add at least one exercise', true);
        r.exercises.forEach((e) => { e.sets = Math.max(1, +e.sets || 3); e.reps = +e.reps || null; });
        delete r.isNew;
        const k = S.s.routines.findIndex((x) => x.id === r.id);
        if (k >= 0) S.s.routines[k] = r; else S.s.routines.push(r);
        editing = null; S.save(); toast('Routine saved'); routinesView();
      }
    };
  }

  /* ================= PROGRESS / ANALYTICS ================= */
  let statEx = null;
  function weekStreak() {
    const weeks = new Set(S.s.workouts.map((w) => weekStart(w.date)));
    let cur = 0, ws = weekStart(today());
    if (!weeks.has(ws)) ws = addDays(ws, -7);
    while (weeks.has(ws)) { cur++; ws = addDays(ws, -7); }
    const sorted = [...weeks].sort(); let best = 0, run = 0, prev = null;
    sorted.forEach((w) => { run = prev && addDays(prev, 7) === w ? run + 1 : 1; best = Math.max(best, run); prev = w; });
    return { current: cur, best };
  }
  function dayStreak() {
    const days = new Set(S.s.workouts.map((w) => w.date));
    let d = today(); if (!days.has(d)) d = addDays(d, -1);
    let n = 0; while (days.has(d)) { n++; d = addDays(d, -1); }
    return n;
  }
  function statsView(arg) {
    T(); markNav();
    if (arg) statEx = decodeURIComponent(arg);
    const u = unit(), lifts = strength(), all = S.s.workouts;
    const totVol = lifts.reduce((n, w) => n + wVolume(w), 0), totSets = lifts.reduce((n, w) => n + wSets(w), 0);
    const mins = all.reduce((n, w) => n + (+w.duration || 0), 0), st = weekStreak();
    // exercise index
    const idx = {};
    lifts.forEach((w) => w.exercises.forEach((e) => {
      const k = keyOf(e); const x = idx[k] || (idx[k] = { key: k, name: e.name, id: e.id, sessions: [], best: null });
      const ws = e.sets.filter(isWorking); if (!ws.length) return;
      let top = null, e1 = 0, vol = 0;
      ws.forEach((s) => { const v = est(+s.weight || 0, +s.reps || 0); vol += (+s.weight || 0) * (+s.reps || 0); if (v > e1 || !top) { e1 = Math.max(e1, v); top = s; } });
      const heavy = ws.reduce((m, s) => ((+s.weight || 0) > (+m.weight || 0) ? s : m), ws[0]);
      x.sessions.push({ date: w.date, e1, heavy: +heavy.weight || 0, top, vol, reps: Math.max(...ws.map((s) => +s.reps || 0)) });
      if (!x.best || e1 > x.best.e1) x.best = { e1, top, date: w.date };
    }));
    const exs = Object.values(idx).filter((x) => x.sessions.length).sort((a, b) => b.sessions.length - a.sessions.length);
    if (!statEx || !idx[statEx]) statEx = exs.length ? exs[0].key : null;
    const cur = statEx && idx[statEx];
    if (cur) cur.sessions.sort((a, b) => a.date.localeCompare(b.date));
    const bw = cur && !cur.sessions.some((s) => s.heavy > 0);

    main.innerHTML = `
      <header class="page-head"><div><h1>Progress</h1><p class="muted">Strength trends, muscle volume and consistency.</p></div></header>
      ${tabs('lift-stats')}
      <div class="tiles">${stat('Workouts', all.length.toLocaleString(), lifts.length + ' strength sessions')}${stat('Total volume', kfmt(totVol) + ' ' + u, totSets.toLocaleString() + ' working sets')}
        ${stat('Time trained', Math.round(mins / 60) + ' h', all.length ? 'avg ' + Math.round(mins / all.length) + ' min' : '')}${stat('Streak', st.current + ' wk', `best ${st.best} wk · ${dayStreak()} day run`)}</div>
      <section class="card"><h2>Consistency · 26 weeks</h2><div class="hm-wrap">${heatmap()}<div class="hm-side">
          <div><b>${S.s.workouts.filter((w) => w.date >= addDays(today(), -29)).length}</b><span>workouts · last 30 days</span></div>
          <div><b>${st.current} wk</b><span>current weekly streak (best ${st.best})</span></div>
          <div><b>${dayStreak()} day${dayStreak() === 1 ? '' : 's'}</b><span>training days in a row</span></div></div></div></section>
      <section class="card"><div class="tr-card-head"><h2>Exercise progress</h2>
          ${exs.length ? `<select id="st-ex" aria-label="Exercise">${exs.map((x) => `<option value="${esc(x.key)}" ${x.key === statEx ? 'selected' : ''}>${esc(x.name)} (${x.sessions.length})</option>`).join('')}</select>` : ''}</div>
        ${cur ? `<div class="tr-mini-stats">${bw
          ? `<div><b>${Math.max(...cur.sessions.map((s) => s.reps))}</b><span>most reps</span></div>`
          : `<div><b>${Math.round(cur.best.e1)}</b><span>${u} best est. 1RM</span></div><div><b>${fw(Math.max(...cur.sessions.map((s) => s.heavy)))}</b><span>${u} heaviest</span></div>`}
          <div><b>${cur.sessions.length}</b><span>sessions</span></div>${suggestHtml(cur)}</div>
          <div class="grid2 tr-charts">
            <div><h3>${bw ? 'Best reps' : 'Estimated 1RM'}</h3>${chart(cur.sessions.slice(-30).map((s) => ({ x: s.date, y: bw ? s.reps : Math.round(s.e1) })), { label: bw ? 'reps' : 'est. 1RM', unit: bw ? ' reps' : ' ' + u })}</div>
            <div><h3>${bw ? 'Total reps' : 'Heaviest set'}</h3>${chart(cur.sessions.slice(-30).map((s) => ({ x: s.date, y: bw ? s.vol || s.reps : s.heavy })), { label: 'best set', unit: ' ' + (bw ? 'reps' : u), color: '#60a5fa' })}</div>
          </div>
          <h3>Recent sessions</h3><table class="tbl"><tr><th>Date</th><th>Best set</th><th>Est. 1RM</th><th>Volume</th></tr>
            ${cur.sessions.slice(-6).reverse().map((s) => `<tr><td>${fmt(s.date)}</td><td>${s.top.weight ? fw(+s.top.weight) + '×' : ''}${esc(s.top.reps)}</td><td>${s.e1 ? Math.round(s.e1) : '—'}</td><td>${s.vol ? kfmt(s.vol) : '—'}</td></tr>`).join('')}</table>`
          : '<p class="muted">Log a strength workout to see exercise trends.</p>'}
      </section>
      <div class="grid2">
        <section class="card"><div class="tr-card-head"><h2>Sets per muscle · this week</h2><span class="muted small">vs 4-week avg</span></div>${muscleBars()}</section>
        <section class="card"><h2>Weekly volume · 12 weeks</h2>${chart(weeksBack(12).map((ws) => ({ x: ws, y: Math.round(S.s.workouts.filter((w) => weekStart(w.date) === ws).reduce((n, w) => n + wVolume(w), 0)) || null })), { type: 'bar', label: 'volume', unit: ' ' + u, fmt: kfmt })}
          <h3>Workouts per week</h3>${chart(weeksBack(12).map((ws) => ({ x: ws, y: S.s.workouts.filter((w) => weekStart(w.date) === ws).length || null })), { type: 'bar', label: 'workouts', goal: S.s.goals.workoutsPerWeek, color: '#a78bfa' })}</section>
      </div>
      <section class="card"><h2>Personal records</h2>
        ${exs.length ? `<table class="tbl tr-pr-tbl"><tr><th>Exercise</th><th>Best set</th><th>Est. 1RM</th><th>Date</th></tr>
          ${exs.slice().sort((a, b) => b.best.e1 - a.best.e1).map((x) => `<tr data-key="${esc(x.key)}" class="tr-click"><td>${esc(x.name)}</td><td>${x.best.top.weight ? fw(+x.best.top.weight) + '×' : ''}${esc(x.best.top.reps)}</td><td><b>${x.best.e1 ? Math.round(x.best.e1) : '—'}</b></td><td class="muted">${fmt(x.best.date)}</td></tr>`).join('')}</table>`
          : '<p class="muted">No lifts logged yet.</p>'}</section>`;
    const sel = $('#st-ex'); if (sel) sel.onchange = () => { statEx = sel.value; statsView(); };
    main.onclick = (ev) => { const tr = ev.target.closest('tr[data-key]'); if (tr) { statEx = tr.dataset.key; statsView(); $('#st-ex').scrollIntoView({ block: 'center', behavior: 'smooth' }); } };
  }
  function suggestHtml(cur) {
    const s = suggest({ id: cur.id, name: cur.name });
    return s ? `<div class="tr-next"><b>${s.weight ? fw(s.weight) + '×' : ''}${s.reps}</b><span>next session ${s.kind === 'up' ? '↑' : s.kind === 'down' ? '↓' : '→'}</span></div>` : '';
  }
  const weeksBack = (n) => Array.from({ length: n }, (_, i) => addDays(weekStart(today()), -7 * (n - 1 - i)));
  function muscleBars() {
    const ws = weekStart(today());
    const count = (from, to) => {
      const c = {};
      S.s.workouts.forEach((w) => { if (w.date < from || w.date > to) return; (w.exercises || []).forEach((e) => {
        const n = (e.sets || []).filter(isWorking).length; if (!n) return;
        const g = groupsOf(e); g.primary.forEach((m) => (c[m] = (c[m] || 0) + n)); g.secondary.forEach((m) => (c[m] = (c[m] || 0) + n / 2));
      }); });
      return c;
    };
    const now = count(ws, addDays(ws, 6)), prev = count(addDays(ws, -28), addDays(ws, -1));
    const groups = GROUPS.concat(Object.keys(now).concat(Object.keys(prev)).filter((g) => !GROUPS.includes(g))).filter((g) => g !== 'Cardio' && (now[g] || prev[g]));
    if (!groups.length) return '<p class="muted">No strength sets logged recently.</p>';
    const max = Math.max(10, ...groups.map((g) => Math.max(now[g] || 0, (prev[g] || 0) / 4)));
    return `<div class="tr-mbars">${groups.map((g) => {
      const v = now[g] || 0, avg = (prev[g] || 0) / 4;
      return `<div class="tr-mbar"><span class="tr-mname">${esc(g)}</span><div class="tr-mtrack"><i style="width:${(v / max) * 100}%"></i><b style="left:${(avg / max) * 100}%" title="4-week avg ${avg.toFixed(1)}"></b></div><span class="tr-mval">${Math.round(v * 10) / 10}</span></div>`;
    }).join('')}</div><p class="muted small">Primary muscles count a full set, secondary half. 10–20 hard sets per muscle per week is a common hypertrophy target. Marker = 4-week average.</p>`;
  }
  function heatmap() {
    const end = today(), start = weekStart(addDays(end, -7 * 25));
    const byDay = {};
    S.s.workouts.forEach((w) => { if (w.date >= start && w.date <= end) (byDay[w.date] = byDay[w.date] || []).push(w); });
    const cells = [], months = [];
    for (let i = 0; i < 26 * 7; i++) {
      const d = addDays(start, i);
      if (i % 7 === 0) { const p = parse(d); months.push(p.getDate() <= 7 ? p.toLocaleDateString(undefined, { month: 'short' }) : ''); }
      if (d > end) { cells.push('<span class="hm-cell future"></span>'); continue; }
      const ws = byDay[d] || [], mins = ws.reduce((n, w) => n + (+w.duration || 45), 0);
      const lvl = !ws.length ? 0 : mins < 30 ? 1 : mins < 60 ? 2 : mins < 90 ? 3 : 4;
      cells.push(`<span class="hm-cell l${lvl} ${d === end ? 'today' : ''}" title="${esc(fmt(d, { weekday: 'short', month: 'short', day: 'numeric' }))}: ${ws.length ? ws.map((w) => esc(w.name)).join(', ') + ' · ' + mins + ' min' : 'rest'}"></span>`);
    }
    return `<div class="hm"><div class="hm-months">${months.map((m) => `<span>${m}</span>`).join('')}</div>
      <div class="hm-body"><div class="hm-days"><span>M</span><span></span><span>W</span><span></span><span>F</span><span></span><span></span></div><div class="hm-grid">${cells.join('')}</div></div>
      <div class="hm-legend muted small">Less <span class="hm-cell l0"></span><span class="hm-cell l1"></span><span class="hm-cell l2"></span><span class="hm-cell l3"></span><span class="hm-cell l4"></span> More</div></div>`;
  }

  /* ================= TOOLS ================= */
  function toolsView() {
    const t = T(), u = unit(); markNav();
    const avail = plates();
    main.innerHTML = `
      <header class="page-head"><div><h1>Tools</h1><p class="muted">Plate math, max estimates and warm-ups — fast enough to use between sets.</p></div></header>
      ${tabs('lift-tools')}
      <section class="card"><h2>Plate calculator</h2>
        <div class="row"><label>Target weight (${u})<input type="number" inputmode="decimal" id="pc-w" class="tr-big-in" value="${fw(t.lastPlate || (isKg() ? 100 : 225))}"></label>
          <label>Bar<select id="pc-bar">${BARS[u].map((b) => `<option value="${b}" ${b === barWeight() ? 'selected' : ''}>${b ? b + ' ' + u : 'No bar'}</option>`).join('')}</select></label>
          <div class="tr-steppers"><button class="btn" data-pc="-${step()}">−${step()}</button><button class="btn" data-pc="${step()}">+${step()}</button></div></div>
        <div class="chips">Plates available: ${ALL_PLATES[u].map((p) => `<button class="chip ${avail.includes(p) ? 'on' : ''}" data-plate="${p}" aria-pressed="${avail.includes(p)}">${p}</button>`).join('')}</div>
        <div id="pc-out"></div></section>
      <div class="grid2">
        <section class="card"><h2>1-rep max calculator</h2>
          <div class="row"><label>Weight (${u})<input type="number" inputmode="decimal" id="rm-w" value="${fw(t.lastRmW || (isKg() ? 80 : 185))}"></label>
            <label>Reps<input type="number" inputmode="numeric" id="rm-r" value="${t.lastRmR || 5}" min="1" max="20"></label></div>
          <div id="rm-out"></div></section>
        <section class="card"><h2>Warm-up generator</h2>
          <div class="row"><label>Working weight (${u})<input type="number" inputmode="decimal" id="wu-w" value="${fw(t.lastWu || (isKg() ? 100 : 225))}"></label></div>
          <div id="wu-out"></div></section>
      </div>
      <section class="card"><h2>Rest timer</h2>
        <div class="row"><label>Default rest<select id="tm-rest">${restOptions(t.defaultRest)}</select></label>
          <label class="inline tr-toggle"><input type="checkbox" id="tm-sound" ${t.sound ? 'checked' : ''}> Beep when rest ends</label>
          <label class="inline tr-toggle"><input type="checkbox" id="tm-vib" ${t.vibrate ? 'checked' : ''}> Vibrate</label>
          <button class="btn" id="tm-test">Test alert</button></div>
        <p class="muted small">Barbell lifts default to at least 2:30. Changing rest on an exercise during a workout remembers it for next time.</p></section>`;
    const drawPc = () => { const w = +$('#pc-w').value || 0; t.lastPlate = w; $('#pc-out').innerHTML = plateBreakdown(w).html; };
    const drawRm = () => {
      const w = +$('#rm-w').value || 0, r = Math.min(30, +$('#rm-r').value || 0); t.lastRmW = w; t.lastRmR = r;
      if (!w || !r) { $('#rm-out').innerHTML = '<p class="muted">Enter a weight and reps.</p>'; return; }
      const ep = est(w, r), br = r < 37 ? w * 36 / (37 - r) : ep, m = (ep + br) / 2;
      $('#rm-out').innerHTML = `<div class="tr-rm-big"><b>${Math.round(m)}</b> ${u}<span class="muted small">Epley ${Math.round(ep)} · Brzycki ${Math.round(br)}</span></div>
        <table class="tbl tr-pct"><tr><th>%1RM</th><th>Weight</th><th>Reps</th></tr>${[100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50].map((p) => {
          const reps = p === 100 ? 1 : Math.max(1, Math.round(30 * (100 / p - 1)));
          return `<tr><td>${p}%</td><td><b>${fw(roundTo(m * p / 100, isKg() ? 1.25 : 2.5))}</b> ${u}</td><td class="muted">~${reps}</td></tr>`;
        }).join('')}</table>`;
    };
    const drawWu = () => {
      const w = +$('#wu-w').value || 0; t.lastWu = w;
      if (!w) { $('#wu-out').innerHTML = '<p class="muted">Enter your first working set weight.</p>'; return; }
      const sets = warmupSets(w);
      $('#wu-out').innerHTML = `<ol class="tr-wu">${sets.concat([{ weight: w, reps: 'work', work: true }]).map((s) => {
        const r = platesFor(s.weight);
        return `<li class="${s.work ? 'work' : ''}"><span class="tr-wu-w"><b>${fw(s.weight)}</b> ${u}</span><span class="tr-wu-r">${s.work ? 'Working sets' : '× ' + s.reps}</span><span class="muted small">${r.per.length ? r.per.join(' + ') + ' /side' : s.weight ? 'bar only' : ''}</span></li>`;
      }).join('')}</ol><p class="muted small">Bar × 10, then ~40% × 5, 60% × 3, 80% × 2 — rounded to your plates. Use “+ Warm-up” in a live workout to add these automatically.</p>`;
    };
    drawPc(); drawRm(); drawWu();
    main.oninput = (ev) => {
      const id = ev.target.id;
      if (id === 'pc-w') drawPc(); else if (id === 'rm-w' || id === 'rm-r') drawRm(); else if (id === 'wu-w') drawWu(); else return;
      saveSoon();
    };
    main.onchange = (ev) => {
      const id = ev.target.id;
      if (id === 'pc-bar') { t.bar[u] = +ev.target.value; drawPc(); drawWu(); }
      else if (id === 'tm-rest') t.defaultRest = +ev.target.value;
      else if (id === 'tm-sound') t.sound = ev.target.checked;
      else if (id === 'tm-vib') t.vibrate = ev.target.checked;
      else return;
      S.save();
    };
    main.onclick = (ev) => {
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.plate) {
        const p = +b.dataset.plate; let cur = plates();
        cur = cur.includes(p) ? cur.filter((x) => x !== p) : cur.concat(p);
        if (!cur.length) return toast('Keep at least one plate size', true);
        t.plates[u] = cur.sort((a, c) => c - a); S.save();
        b.classList.toggle('on', cur.includes(p)); b.setAttribute('aria-pressed', cur.includes(p)); drawPc(); drawWu();
      } else if (b.dataset.pc) { const inp = $('#pc-w'); inp.value = fw(Math.max(0, (+inp.value || 0) + +b.dataset.pc)); drawPc(); saveSoon(); }
      else if (b.id === 'tm-test') { audio(); alarm(); toast('Rest over — next set!'); }
    };
  }

  /* ================= global ticker: clock, rest bar, in-progress pill ================= */
  let restEl = null, pillEl = null, restKey = '';
  function ensureChrome() {
    if (!restEl) {
      restEl = document.createElement('div'); restEl.className = 'tr-rest'; restEl.hidden = true; restEl.setAttribute('role', 'timer');
      restEl.innerHTML = `<div class="tr-rest-track"><i></i></div><div class="tr-rest-row">
        <button class="tr-rest-btn" data-r="-15" aria-label="Subtract 15 seconds">−15</button>
        <div class="tr-rest-time"><small>Rest · <span class="tr-rest-label"></span></small><b>0:00</b></div>
        <button class="tr-rest-btn" data-r="15" aria-label="Add 15 seconds">+15</button>
        <button class="tr-rest-btn skip" data-r="skip">Skip</button></div>`;
      restEl.addEventListener('click', (ev) => {
        const b = ev.target.closest('[data-r]'), a = active(); if (!b || !a || !a.rest) return;
        if (b.dataset.r === 'skip') a.rest = null;
        else { a.rest.end += +b.dataset.r * 1000; a.rest.total = Math.max(1, a.rest.total + +b.dataset.r); if (a.rest.end <= Date.now()) a.rest = null; }
        S.save(); tick();
      });
      document.body.appendChild(restEl);
    }
    if (!pillEl) {
      pillEl = document.createElement('a'); pillEl.className = 'tr-pill'; pillEl.href = '#session'; pillEl.hidden = true;
      document.body.appendChild(pillEl);
    }
  }
  function navOffset() {
    const nav = document.querySelector('.nav');
    const h = nav && getComputedStyle(nav).position === 'fixed' ? nav.offsetHeight : 0;
    document.documentElement.style.setProperty('--tr-nav-h', h + 'px');
  }
  window.addEventListener('resize', navOffset);
  function tick() {
    ensureChrome();
    const a = active(), now = Date.now();
    $$('[data-elapsed]').forEach((el) => { if (a) el.textContent = clock(now - a.start); });
    const onSession = location.hash.startsWith('#session') && a;
    // rest timer
    if (a && a.rest) {
      const left = (a.rest.end - now) / 1000;
      if (left <= 0) {
        const late = -left > 5;
        a.rest = null; S.save();
        if (!late) { alarm(); toast('Rest over — next set!'); }
      }
    }
    const r = a && a.rest;
    restEl.hidden = !(r && onSession);
    document.body.classList.toggle('tr-resting', !!(r && onSession));
    if (r && onSession) {
      const left = Math.max(0, (r.end - now) / 1000);
      $('b', restEl.querySelector('.tr-rest-time')).textContent = mmss(Math.ceil(left));
      $('.tr-rest-label', restEl).textContent = r.label || '';
      $('.tr-rest-track i', restEl).style.width = Math.min(100, (left / r.total) * 100) + '%';
      restEl.classList.toggle('ending', left <= 5);
    }
    const showPill = !!a && !location.hash.startsWith('#session') && !location.hash.startsWith('#workouts');
    pillEl.hidden = !showPill;
    if (showPill) {
      const txt = `<span class="tr-live-dot"></span><b>${esc(a.name)}</b><span>${clock(now - a.start)}</span>${r ? `<span class="tr-pill-rest">Rest ${mmss(Math.ceil(Math.max(0, (r.end - now) / 1000)))}</span>` : ''}<span class="tr-pill-go">Resume ›</span>`;
      if (txt !== restKey) pillEl.innerHTML = txt;
      restKey = txt;
    }
  }
  setInterval(tick, 250);
  setTimeout(() => { navOffset(); tick(); }, 0);

  /* ---------------- register ---------------- */
  const render = { session: sessionView };
  window.App.register('workouts', hubView, { label: 'Workouts', icon: '🏋️', order: 20 });
  window.App.register('session', sessionView);
  window.App.register('routines', routinesView);
  window.App.register('lift-stats', statsView);
  window.App.register('lift-tools', toolsView);
  window.Training = { startSession, suggest, platesFor, warmupSets, PROGRAMS, est };
})();
