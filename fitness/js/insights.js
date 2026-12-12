/* Insights module: richer "Today" dashboard (rings, readiness, checklist, insight cards), Progress reports,
   trends & correlations, Awards (badges + streaks), Goals & reminders, light/dark theme, PWA service worker.
   Plugs into App.register (see app.js). Reads data added by other modules defensively. */
(function () {
  const S = window.Store, U = window.U, A = window.App, H = A.h;
  const { esc, today, addDays, fmt, range, round } = U;
  const { chart, recoveryColor } = window.Charts;
  const { $, $$, main } = H;

  /* ---------------- generic helpers ---------------- */
  const meta = () => (S.s.meta = S.s.meta || {});
  const G = () => {
    const g = S.s.goals || {};
    return {
      cal: g.cal || 2400, p: g.p || 170, steps: g.steps || 10000, workoutsPerWeek: g.workoutsPerWeek || 4, unit: g.unit || 'lb',
      sleep: +g.sleep || 8, move: +g.move || 500, exMin: +g.exMin || 30, targetWeight: g.targetWeight ? +g.targetWeight : null
    };
  };
  const num = (v) => (v == null || v === '' || isNaN(+v) ? null : +v);
  const vals = (a) => a.filter((x) => x != null && !isNaN(x));
  const sum = (a) => vals(a).reduce((x, y) => x + y, 0);
  const avg = (a) => { const v = vals(a); return v.length ? sum(v) / v.length : null; };
  const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
  const pct = (a, b) => (a == null || !b ? null : ((a - b) / b) * 100);
  const nf = (v, d = 0) => (v == null ? '—' : (+v).toLocaleString(undefined, { maximumFractionDigits: d, minimumFractionDigits: d }));
  const kfmt = (v) => (v == null ? '—' : Math.abs(v) >= 10000 ? round(v / 1000, 1) + 'k' : Math.round(v).toLocaleString());
  const plural = (n, w) => n + ' ' + w + (n === 1 ? '' : 's');
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const M = (d, name) => S.metric(d, name);
  const weekStart = (d) => addDays(d, -((U.parse(d).getDay() + 6) % 7));
  const monthStart = (d) => d.slice(0, 8) + '01';
  const monthEnd = (d) => { const x = U.parse(monthStart(d)); x.setMonth(x.getMonth() + 1); x.setDate(0); return U.dateStr(x); };
  const daysBetween = (a, b) => Math.round((U.parse(b) - U.parse(a)) / 864e5);
  const dates = (a, b) => (b < a ? [] : range(b, daysBetween(a, b) + 1));

  /* Index meals/workouts by date once per render (the base helpers scan the full lists every call). */
  function buildIndex() {
    const meals = {}, wos = {}, tot = {};
    (S.s.meals || []).forEach((m) => { if (m && m.date) (meals[m.date] = meals[m.date] || []).push(m); });
    (S.s.workouts || []).forEach((w) => { if (w && w.date) (wos[w.date] = wos[w.date] || []).push(w); });
    for (const d in meals) tot[d] = meals[d].reduce((a, m) => ({ cal: a.cal + (+m.cal || 0), p: a.p + (+m.p || 0) }), { cal: 0, p: 0 });
    let first = today();
    [Object.keys(S.s.days || {}), Object.keys(meals), Object.keys(wos)].forEach((ks) => ks.forEach((k) => { if (/^\d{4}-\d\d-\d\d$/.test(k) && k < first) first = k; }));
    const floor = addDays(today(), -730);
    return { meals, wos, tot, first: first < floor ? floor : first };
  }
  const volumeOf = (w) => sum((w.exercises || []).map((e) => sum((e.sets || []).map((s) => (+s.reps || 0) * (+s.weight || 0)))));
  const minutesOf = (list) => sum((list || []).map((w) => +w.duration || 0));
  const baseline = (name, d, n = 30) => avg(range(addDays(d, -1), n).map((x) => M(x, name)));

  /* Water is owned by another module; accept several plausible shapes. */
  function waterFor(d) {
    const s = S.s, w = s.water, g = s.goals || {};
    let v = null;
    const pick = (e) => (e == null ? null : typeof e === 'number' ? e : num(e.ml ?? e.amount ?? e.oz ?? e.total ?? e.v ?? e.value));
    if (Array.isArray(w)) { const es = w.filter((e) => e && e.date === d); if (es.length) v = sum(es.map(pick)); }
    else if (w && typeof w === 'object') {
      const x = w[d] ?? (w.days && w.days[d]) ?? (w.log && w.log[d]);
      if (Array.isArray(x)) v = sum(x.map(pick)); else if (x != null) v = pick(x);
      if (x && typeof x === 'object' && !Array.isArray(x) && Array.isArray(x.entries)) v = sum(x.entries.map(pick));
    }
    if (v == null && s.days && s.days[d] && s.days[d].water != null) v = num(s.days[d].water);
    let goal = num(g.water ?? g.waterMl ?? g.waterGoal ?? g.waterOz ?? (w && !Array.isArray(w) && typeof w === 'object' ? w.goal : null));
    if (goal == null && window.BodyModule) goal = g.unit === 'kg' ? 2500 : Math.round(80 * 29.5735); // body module's default (ml)
    const unit = g.waterUnit || (w && w.unit) || (goal && goal < 300 ? (goal <= 20 ? 'cups' : 'oz') : 'ml');
    if (unit === 'ml' && g.unit !== 'kg') return { v: v == null ? null : v / 29.5735, goal: goal == null ? null : goal / 29.5735, unit: 'oz' };
    return { v, goal, unit };
  }
  const hasWater = () => !!window.BodyModule || S.s.water != null || (S.s.goals || {}).water != null || Object.values(S.s.days || {}).some((d) => d && d.water != null);

  /* Workout start time, if any source recorded one (Apple Health / Whoop ids embed the start timestamp). */
  function startHour(w) {
    const t = w.start || w.startedAt || w.startTime || w.started || (typeof w.id === 'string' && /^(ah|wh)-\d{4}-\d\d-\d\d[ T]\d\d:\d\d/.test(w.id) ? w.id.slice(3) : null);
    if (!t) return null;
    if (typeof t === 'number') return new Date(t).getHours();
    const m = String(t).match(/[ T](\d\d):\d\d/);
    return m ? +m[1] : null;
  }

  /* ---------------- streaks ---------------- */
  function streak(test, idx, opts = {}) {
    const end = today(), all = dates(idx.first, end);
    let longest = 0, run = 0;
    all.forEach((d) => { if (test(d)) { run++; longest = Math.max(longest, run); } else run = 0; });
    let cur = 0, d = end;
    if (!test(d) && !opts.strictToday) d = addDays(d, -1); // today still in progress
    while (d >= idx.first && test(d)) { cur++; d = addDays(d, -1); }
    return { cur, longest };
  }
  function weekStreak(idx) {
    const goal = G().workoutsPerWeek, w0 = weekStart(today());
    const met = (ws) => dates(ws, addDays(ws, 6)).reduce((a, d) => a + (idx.wos[d] ? idx.wos[d].length : 0), 0) >= goal;
    let cur = 0, ws = met(w0) ? w0 : addDays(w0, -7);
    while (ws >= weekStart(idx.first) && met(ws)) { cur++; ws = addDays(ws, -7); }
    let longest = 0, run = 0;
    for (let x = weekStart(idx.first); x <= w0; x = addDays(x, 7)) { if (met(x)) { run++; longest = Math.max(longest, run); } else run = 0; }
    return { cur, longest };
  }
  function prEvents() {
    const best = {}; let count = 0;
    (S.s.workouts || []).slice().sort((a, b) => (a.date || '').localeCompare(b.date || '')).forEach((w) => (w.exercises || []).forEach((e) => {
      const top = Math.max(0, ...(e.sets || []).map((s) => U.e1rm(+s.weight, +s.reps)));
      if (!top) return;
      const k = e.id || e.name;
      if (best[k] != null && top > best[k] + 0.01) count++;
      if (best[k] == null || top > best[k]) best[k] = top;
    }));
    return count;
  }

  function stats() {
    const idx = buildIndex(), g = G();
    const logged = (d) => !!(idx.meals[d] || idx.wos[d]);
    const ws = S.s.workouts || [];
    const wHist = vals(dates(addDays(today(), -365), today()).map((d) => M(d, 'weight')));
    const curW = S.latest('weight', today(), 60);
    return {
      idx, g,
      workouts: ws.length,
      volume: sum(ws.map(volumeOf)),
      exercises: new Set(ws.flatMap((w) => (w.exercises || []).map((e) => e.id || e.name))).size,
      prs: prEvents(),
      early: ws.some((w) => { const h = startHour(w); return h != null && h < 7; }),
      weekend: Object.keys(idx.wos).some((d) => U.parse(d).getDay() === 6 && idx.wos[addDays(d, 1)]),
      bestMonth: Math.max(0, ...Object.values(Object.keys(idx.wos).reduce((a, d) => { a[d.slice(0, 7)] = (a[d.slice(0, 7)] || 0) + idx.wos[d].length; return a; }, {}))),
      greens: Object.keys(S.s.days || {}).filter((d) => M(d, 'recovery') >= 67).length,
      max10k: Object.keys(S.s.days || {}).some((d) => M(d, 'steps') >= 10000),
      goalWeight: g.targetWeight && curW && wHist.length ? (Math.max(...wHist) > g.targetWeight ? curW.v <= g.targetWeight : curW.v >= g.targetWeight) : false,
      log: streak(logged, idx),
      protein: streak((d) => idx.tot[d] && idx.tot[d].p >= g.p, idx),
      steps: streak((d) => M(d, 'steps') >= 10000, idx),
      sleep: streak((d) => M(d, 'sleep') >= 7, idx),
      water: hasWater() ? streak((d) => { const w = waterFor(d); return w.v != null && w.goal ? w.v >= w.goal : false; }, idx) : { cur: 0, longest: 0 },
      weeks: weekStreak(idx)
    };
  }

  /* ---------------- achievements ---------------- */
  const BADGES = [
    { id: 'first-workout', icon: '🎉', name: 'First Rep', desc: 'Log your first workout', p: (c) => [c.workouts, 1] },
    { id: 'workouts-10', icon: '💪', name: 'Getting Serious', desc: 'Log 10 workouts', p: (c) => [c.workouts, 10] },
    { id: 'workouts-50', icon: '🔥', name: 'Half Century', desc: 'Log 50 workouts', p: (c) => [c.workouts, 50] },
    { id: 'workouts-100', icon: '🏆', name: 'Centurion', desc: 'Log 100 workouts', p: (c) => [c.workouts, 100] },
    { id: 'log-7', icon: '📅', name: 'Week Streak', desc: 'Log food or a workout 7 days in a row', p: (c) => [c.log.longest, 7] },
    { id: 'log-30', icon: '🗓️', name: 'Habit Formed', desc: 'Log something 30 days in a row', p: (c) => [c.log.longest, 30] },
    { id: 'protein-7', icon: '🥩', name: 'Protein Pro', desc: 'Hit your protein goal 7 days in a row', p: (c) => [c.protein.longest, 7] },
    { id: 'steps-10k', icon: '👟', name: '10K Day', desc: 'Walk 10,000 steps in a day', p: (c) => [c.max10k ? 1 : 0, 1] },
    { id: 'steps-7', icon: '🚶', name: 'Step Streak', desc: '10,000+ steps 7 days in a row', p: (c) => [c.steps.longest, 7] },
    { id: 'pr-1', icon: '📈', name: 'New PR', desc: 'Beat a previous best (est. 1RM)', p: (c) => [c.prs, 1] },
    { id: 'pr-10', icon: '🥇', name: 'PR Machine', desc: 'Set 10 personal records', p: (c) => [c.prs, 10] },
    { id: 'pr-25', icon: '👑', name: 'Record Breaker', desc: 'Set 25 personal records', p: (c) => [c.prs, 25] },
    { id: 'early-bird', icon: '🌅', name: 'Early Bird', desc: 'Start a workout before 7 am', p: (c) => [c.early ? 1 : 0, 1] },
    { id: 'weekend', icon: '⚡', name: 'Weekend Warrior', desc: 'Train on both Saturday and Sunday', p: (c) => [c.weekend ? 1 : 0, 1] },
    { id: 'sleep-5', icon: '😴', name: 'Well Rested', desc: '7h+ sleep 5 nights in a row', p: (c) => [c.sleep.longest, 5] },
    { id: 'green-10', icon: '💚', name: 'In the Green', desc: '10 green recovery days (67%+)', p: (c) => [c.greens, 10] },
    { id: 'weeks-4', icon: '🎯', name: 'Consistency', desc: 'Hit your weekly workout goal 4 weeks running', p: (c) => [c.weeks.longest, 4] },
    { id: 'month-12', icon: '🚀', name: 'Big Month', desc: '12 workouts in one calendar month', p: (c) => [c.bestMonth, 12] },
    { id: 'variety-15', icon: '🧩', name: 'Well Rounded', desc: 'Train 15 different exercises', p: (c) => [c.exercises, 15] },
    { id: 'volume', icon: '🏋️', name: 'Heavy Lifter', desc: 'Lift 100,000 lb (45,000 kg) total', p: (c) => [Math.round(c.volume), c.g.unit === 'kg' ? 45000 : 100000] },
    { id: 'hydrated', icon: '💧', name: 'Hydrated', desc: 'Hit your water goal 7 days in a row', p: (c) => [c.water.longest, 7] },
    { id: 'goal-weight', icon: '⚖️', name: 'Goal Weight', desc: 'Reach your target weight (set it in Goals)', p: (c) => [c.goalWeight ? 1 : 0, 1] }
  ];
  const isOn = (b, c) => { const [v, t] = b.p(c); return v >= t; };

  let checking = false, achTimer = null;
  function checkAchievements() {
    if (checking) return;
    checking = true;
    try {
      const c = stats(), m = meta(), got = (m.achievements = m.achievements || {}), fresh = [];
      BADGES.forEach((b) => { if (!got[b.id] && isOn(b, c)) { got[b.id] = today(); fresh.push(b); } });
      if (fresh.length) {
        S.save();
        achToast(fresh.length === 1 ? `${fresh[0].icon} Achievement unlocked: ${fresh[0].name}` : `🏆 ${fresh.length} achievements unlocked — ${fresh.slice(0, 3).map((b) => b.name).join(', ')}${fresh.length > 3 ? '…' : ''}`);
      }
    } catch (e) { console.warn('achievements', e); }
    checking = false;
  }
  function achToast(msg) {
    const t = document.createElement('a'); t.className = 'ach-toast'; t.href = '#awards'; t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.classList.add('show'), 20);
    setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, 4200);
  }
  S.on(() => { if (checking) return; clearTimeout(achTimer); achTimer = setTimeout(checkAchievements, 400); });

  /* ---------------- readiness ---------------- */
  function readiness(d) {
    const g = G(), parts = [];
    const rec = S.latest('recovery', d, 2), sl = S.latest('sleep', d, 2), hv = S.latest('hrv', d, 2), rh = S.latest('rhr', d, 2);
    if (rec) parts.push({ k: 'Recovery', score: clamp(rec.v), w: 0.4, detail: rec.v + '%' });
    if (sl) parts.push({ k: 'Sleep', score: clamp((sl.v / g.sleep) * 100), w: 0.25, v: sl.v, detail: `${round(sl.v, 1)} h / ${g.sleep} h` });
    let hrvPct = null, rhrDiff = null;
    if (hv) { const b = baseline('hrv', hv.date); if (b) { hrvPct = pct(hv.v, b); parts.push({ k: 'HRV', score: clamp(60 + hrvPct * 2.5), w: 0.2, detail: `${Math.round(hv.v)} ms · base ${Math.round(b)}` }); } }
    if (rh) { const b = baseline('rhr', rh.date); if (b) { rhrDiff = rh.v - b; parts.push({ k: 'Resting HR', score: clamp(60 - rhrDiff * 8), w: 0.15, detail: `${Math.round(rh.v)} bpm · base ${round(b, 1)}` }); } }
    if (!parts.length) return null;
    const score = Math.round(sum(parts.map((p) => p.score * p.w)) / sum(parts.map((p) => p.w)));
    const label = score >= 80 ? 'Primed' : score >= 60 ? 'Ready' : score >= 40 ? 'Moderate' : 'Run down';
    const bits = [];
    if (hrvPct != null) bits.push(Math.abs(hrvPct) < 5 ? 'HRV is right at your 30-day baseline' : `HRV is ${Math.abs(Math.round(hrvPct))}% ${hrvPct > 0 ? 'above' : 'below'} your 30-day baseline`);
    if (rhrDiff != null) bits.push(Math.abs(rhrDiff) < 2 ? 'resting heart rate is normal' : rhrDiff < 0 ? `resting heart rate is ${Math.round(-rhrDiff)} bpm lower than usual` : `resting heart rate is ${Math.round(rhrDiff)} bpm higher than usual (often stress, illness, alcohol or fatigue)`);
    if (sl) bits.push(sl.v >= g.sleep ? `you hit your ${g.sleep} h sleep goal` : `you slept ${round(sl.v, 1)} h, ${round(g.sleep - sl.v, 1)} h short of your goal`);
    if (rec && !bits.length) bits.push(`Whoop recovery is ${rec.v}%`);
    const advice = score >= 80 ? 'Your body is primed — a great day for a hard session or a PR attempt.'
      : score >= 60 ? 'You are good to train as planned.'
      : score >= 40 ? 'Keep intensity moderate today and prioritise sleep tonight.'
      : 'Make it a recovery day: easy movement, mobility, hydration and an early night.';
    return { score, label, parts, text: cap(bits.join(', ')) + '. ' + advice };
  }
  const scoreColor = (v) => (v >= 67 ? '#22c55e' : v >= 34 ? '#facc15' : '#ef4444');

  /* ---------------- small SVG builders ---------------- */
  function rings(items, size = 150) {
    const c = size / 2, sw = size * 0.1, gap = sw * 0.22;
    let s = `<svg class="rings" viewBox="0 0 ${size} ${size}" role="img" aria-label="Activity rings">`;
    items.forEach((it, i) => {
      const r = c - sw / 2 - i * (sw + gap), C = 2 * Math.PI * r, p = clamp(it.goal ? it.v / it.goal : 0, 0, 1);
      s += `<circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${it.color}" stroke-opacity=".18" stroke-width="${sw}"/>`;
      if (p > 0) s += `<circle class="ring-arc" cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${it.color}" stroke-width="${sw}" stroke-linecap="round"
        stroke-dasharray="${C.toFixed(2)}" style="--c:${C.toFixed(2)};--off:${(C * (1 - p)).toFixed(2)};animation-delay:${i * 120}ms" transform="rotate(-90 ${c} ${c})"/>`;
    });
    return s + '</svg>';
  }
  function gauge(score, color, size = 120) {
    const c = size / 2, sw = 10, r = c - sw, C = 2 * Math.PI * r, p = clamp(score / 100, 0, 1);
    return `<svg class="gauge" viewBox="0 0 ${size} ${size}" role="img" aria-label="Readiness ${score}">
      <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="var(--panel2)" stroke-width="${sw}"/>
      <circle class="ring-arc" cx="${c}" cy="${c}" r="${r}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-dasharray="${C.toFixed(2)}" style="--c:${C.toFixed(2)};--off:${(C * (1 - p)).toFixed(2)}" transform="rotate(-90 ${c} ${c})"/>
      <text x="${c}" y="${c + 4}" text-anchor="middle" class="gauge-num" fill="${color}">${score}</text>
      <text x="${c}" y="${c + 22}" text-anchor="middle" class="gauge-sub">of 100</text></svg>`;
  }
  // Full-width charts: size the viewBox to the real container so labels render ~1:1 on desktop and mobile.
  const fullW = () => clamp((main.clientWidth || 800) - (window.innerWidth <= 900 ? 70 : 110), 300, 1100);
  function trendSvg(points, roll, opts = {}) {
    const w = fullW(), h = w < 500 ? 200 : 240, pl = 40, pr = 10, pt = 12, pb = 24;
    const all = vals(points.map((p) => p.y).concat(roll.map((p) => p.y), opts.goal != null ? [opts.goal] : []));
    if (!vals(points.map((p) => p.y)).length) return `<div class="chart-empty">No ${esc(opts.label || 'data')} in this range</div>`;
    let lo = Math.min(...all), hi = Math.max(...all); const padv = (hi - lo) * 0.12 || 1; lo -= padv; hi += padv;
    if (opts.min != null) lo = Math.max(lo, opts.min);
    const n = points.length, X = (i) => pl + ((w - pl - pr) * (n === 1 ? 0.5 : i / (n - 1))), Y = (v) => pt + (h - pt - pb) * (1 - (v - lo) / (hi - lo || 1));
    const f = opts.fmt || ((v) => Math.round(v).toLocaleString()), color = opts.color || 'var(--accent)';
    let s = `<svg class="chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(opts.label || 'trend')}">`;
    [lo, (lo + hi) / 2, hi].forEach((v) => { s += `<line x1="${pl}" x2="${w - pr}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end" class="axis">${esc(f(v))}</text>`; });
    const step = Math.ceil(n / Math.max(3, Math.floor(w / 110)));
    points.forEach((p, i) => { if (i % step === 0) s += `<text x="${X(i)}" y="${h - 6}" text-anchor="middle" class="axis">${esc(fmt(p.x))}</text>`; });
    if (opts.goal != null) s += `<line x1="${pl}" x2="${w - pr}" y1="${Y(opts.goal)}" y2="${Y(opts.goal)}" class="goal"/><text x="${w - pr}" y="${Y(opts.goal) - 4}" text-anchor="end" class="axis">goal ${esc(f(opts.goal))}</text>`;
    points.forEach((p, i) => { if (p.y != null) s += `<circle cx="${X(i).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="${n > 120 ? 1.8 : 2.6}" fill="${color}" opacity=".38"><title>${esc(fmt(p.x))}: ${esc(f(p.y))}${esc(opts.unit || '')}</title></circle>`; });
    let d = '', on = false;
    roll.forEach((p, i) => { if (p.y == null) { on = false; return; } d += (on ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.y).toFixed(1); on = true; });
    s += `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>`;
    return s + '</svg>';
  }
  function rolling(points, k = 7) {
    return points.map((p, i) => { const win = points.slice(Math.max(0, i - k + 1), i + 1).map((q) => q.y); return { x: p.x, y: vals(win).length >= Math.min(3, i + 1) ? avg(win) : null }; });
  }
  function pearson(pts) {
    const n = pts.length; if (n < 3) return null;
    const mx = avg(pts.map((p) => p.x)), my = avg(pts.map((p) => p.y));
    let sxy = 0, sxx = 0, syy = 0;
    pts.forEach((p) => { sxy += (p.x - mx) * (p.y - my); sxx += (p.x - mx) ** 2; syy += (p.y - my) ** 2; });
    if (!sxx || !syy) return null;
    return { r: sxy / Math.sqrt(sxx * syy), slope: sxy / sxx, icpt: my - (sxy / sxx) * mx };
  }
  function scatter(pts, fit, o) {
    const w = fullW(), h = w < 500 ? 280 : 320, pl = 48, pr = 14, pt = 14, pb = 42;
    if (pts.length < 3) return `<div class="chart-empty">Not enough paired days yet (${pts.length}) — keep logging.</div>`;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    let x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const px = (x1 - x0) * 0.08 || 1, py = (y1 - y0) * 0.1 || 1; x0 -= px; x1 += px; y0 -= py; y1 += py;
    const X = (v) => pl + (w - pl - pr) * ((v - x0) / (x1 - x0)), Y = (v) => pt + (h - pt - pb) * (1 - (v - y0) / (y1 - y0));
    let s = `<svg class="chart scatter" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(o.xl)} vs ${esc(o.yl)}">`;
    [y0, (y0 + y1) / 2, y1].forEach((v) => { s += `<line x1="${pl}" x2="${w - pr}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end" class="axis">${esc(o.fy(v))}</text>`; });
    [x0, (x0 + x1) / 2, x1].forEach((v, i) => { s += `<line y1="${pt}" y2="${h - pb}" x1="${X(v)}" x2="${X(v)}" class="grid"/><text x="${X(v)}" y="${h - pb + 16}" text-anchor="${i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}" class="axis">${esc(o.fx(v))}</text>`; });
    s += `<text x="${(pl + w - pr) / 2}" y="${h - 6}" text-anchor="middle" class="axis axis-title">${esc(o.xl)} →</text>`;
    s += `<text transform="translate(12 ${(pt + h - pb) / 2}) rotate(-90)" text-anchor="middle" class="axis axis-title">${esc(o.yl)} →</text>`;
    if (fit) { const ya = fit.icpt + fit.slope * x0, yb = fit.icpt + fit.slope * x1; s += `<line x1="${X(x0)}" y1="${Y(ya)}" x2="${X(x1)}" y2="${Y(yb)}" class="fit"/>`; }
    pts.forEach((p) => { s += `<circle cx="${X(p.x).toFixed(1)}" cy="${Y(p.y).toFixed(1)}" r="4.5" fill="${o.color}" opacity=".75"><title>${esc(fmt(p.d))}: ${esc(o.fx(p.x))} → ${esc(o.fy(p.y))}</title></circle>`; });
    return s + '</svg>';
  }
  const progressBar = (p, color) => `<div class="track"><div class="fill" style="width:${clamp(p * 100)}%${color ? ';background:' + color : ''}"></div></div>`;

  /* ---------------- insight cards ---------------- */
  function insights(idx) {
    const d = today(), g = G(), out = [];
    const last7 = range(d, 7), prev7 = range(addDays(d, -7), 7);
    const hv = S.latest('hrv', d, 2);
    if (hv) { const b = baseline('hrv', hv.date), p = pct(hv.v, b); if (p != null && Math.abs(p) >= 4) out.push({ icon: '💓', tone: p > 0 ? 'good' : 'bad', w: Math.abs(p), text: `HRV is ${Math.abs(Math.round(p))}% ${p > 0 ? 'above' : 'below'} your 30-day average`, sub: `${Math.round(hv.v)} ms today vs ${Math.round(b)} ms baseline` }); }
    const rh = S.latest('rhr', d, 2);
    if (rh) { const b = baseline('rhr', rh.date); if (b && Math.abs(rh.v - b) >= 2) out.push({ icon: '❤️', tone: rh.v < b ? 'good' : 'bad', w: Math.abs(rh.v - b) * 3, text: `Resting HR is ${Math.round(Math.abs(rh.v - b))} bpm ${rh.v < b ? 'below' : 'above'} normal`, sub: `${Math.round(rh.v)} bpm vs ${round(b, 1)} bpm 30-day average` }); }
    const pDays = last7.filter((x) => idx.tot[x] && (x !== d || idx.tot[x].p >= g.p)); // today counts once it's hit
    if (pDays.length >= 3) { const hit = pDays.filter((x) => idx.tot[x].p >= g.p).length; out.push({ icon: '🥩', tone: hit >= 5 ? 'good' : hit <= 2 ? 'bad' : '', w: 12, text: `You've hit protein ${hit} of the last ${pDays.length} days`, sub: `Goal ${g.p} g · avg ${Math.round(avg(pDays.map((x) => idx.tot[x].p)))} g/day` }); }
    const sl = vals(last7.map((x) => M(x, 'sleep')));
    if (sl.length >= 3) { const short = sl.filter((v) => v < 7).length; out.push({ icon: '🌙', tone: short >= 3 ? 'bad' : short === 0 ? 'good' : '', w: short * 5 + 4, text: short ? `Sleep under 7h on ${plural(short, 'night')} this week` : 'Every night this week was 7h+ of sleep', sub: `Average ${round(avg(sl), 1)} h · goal ${g.sleep} h` }); }
    const st = avg(last7.map((x) => M(x, 'steps'))), stp = avg(prev7.map((x) => M(x, 'steps')));
    if (st != null && stp) { const p = pct(st, stp); if (Math.abs(p) >= 5) out.push({ icon: '👟', tone: p > 0 ? 'good' : 'bad', w: Math.abs(p) / 2, text: `Steps are ${p > 0 ? 'up' : 'down'} ${Math.abs(Math.round(p))}% vs last week`, sub: `${kfmt(st)} vs ${kfmt(stp)} per day` }); }
    const wk = last7.reduce((a, x) => a + (idx.wos[x] ? idx.wos[x].length : 0), 0);
    out.push({ icon: '🏋️', tone: wk >= g.workoutsPerWeek ? 'good' : '', w: 8, text: wk >= g.workoutsPerWeek ? `${plural(wk, 'workout')} in 7 days — weekly goal met` : `${g.workoutsPerWeek - wk} more ${g.workoutsPerWeek - wk === 1 ? 'workout' : 'workouts'} to hit your weekly goal`, sub: `${wk} / ${g.workoutsPerWeek} in the last 7 days · ${minutesOf(last7.flatMap((x) => idx.wos[x] || []))} min` });
    const w0 = S.latest('weight', addDays(d, -30), 7), w1 = S.latest('weight', d, 7);
    if (w0 && w1) { const ch = w1.v - w0.v, wks = Math.max(1, daysBetween(w0.date, w1.date) / 7); if (Math.abs(ch) >= 0.3) { const good = g.targetWeight ? (g.targetWeight < w0.v ? ch < 0 : ch > 0) : null; out.push({ icon: '⚖️', tone: good == null ? '' : good ? 'good' : 'bad', w: 9, text: `${ch < 0 ? 'Down' : 'Up'} ${nf(Math.abs(ch), 1)} ${g.unit} in 30 days`, sub: `${ch < 0 ? '−' : '+'}${nf(Math.abs(ch) / wks, 2)} ${g.unit}/week${g.targetWeight ? ` · target ${g.targetWeight} ${g.unit}` : ''}` }); } }
    const pairs = range(d, 60).map((x) => ({ s: M(x, 'sleep'), r: M(addDays(x, 1), 'recovery') })).filter((p) => p.s != null && p.r != null);
    const hiS = pairs.filter((p) => p.s >= 7.5).map((p) => p.r), loS = pairs.filter((p) => p.s < 7).map((p) => p.r);
    if (hiS.length >= 4 && loS.length >= 4) { const a = avg(hiS), b = avg(loS); if (Math.abs(a - b) >= 3) out.push({ icon: '🔗', tone: '', w: 7, text: `After 7.5h+ of sleep your recovery averages ${Math.round(a)}%`, sub: `vs ${Math.round(b)}% after nights under 7h (last 60 days)` }); }
    const cDays = last7.filter((x) => idx.tot[x] && idx.tot[x].cal > 0);
    if (cDays.length >= 3) { const c = avg(cDays.map((x) => idx.tot[x].cal)), p = pct(c, g.cal); out.push({ icon: '🍽️', tone: Math.abs(p) <= 10 ? 'good' : '', w: 5, text: Math.abs(p) <= 10 ? 'Calories are on target this week' : `Calories averaging ${Math.abs(Math.round(p))}% ${p > 0 ? 'over' : 'under'} goal`, sub: `${kfmt(c)} kcal/day vs ${kfmt(g.cal)} goal` }); }
    return out.sort((a, b) => b.w - a.w).slice(0, 6);
  }

  /* ---------------- reminders ---------------- */
  const DEFAULT_REMINDERS = [
    { id: 'weigh', label: 'Weigh in', body: 'Step on the scale before breakfast.', time: '07:30', on: false },
    { id: 'breakfast', label: 'Log breakfast', body: 'Log what you ate this morning.', time: '10:00', on: true },
    { id: 'water', label: 'Drink some water', body: 'Top up your water for the day.', time: '14:00', on: false },
    { id: 'workout', label: 'Time to work out', body: 'You haven’t trained today — even 20 minutes counts.', time: '17:30', on: true },
    { id: 'dinner', label: 'Log dinner', body: 'Log dinner while it’s fresh.', time: '20:00', on: true },
    { id: 'bed', label: 'Wind down for bed', body: 'Screens off — aim for your sleep goal tonight.', time: '22:00', on: false }
  ];
  function reminders() {
    const m = meta();
    if (!Array.isArray(m.reminders)) m.reminders = DEFAULT_REMINDERS.map((r) => ({ ...r }));
    return m.reminders;
  }
  function satisfied(id, d = today()) {
    const ms = H.mealsOn(d), wos = (S.s.workouts || []).filter((w) => w.date === d);
    if (id === 'breakfast') return ms.some((x) => x.meal === 'Breakfast');
    if (id === 'dinner') return ms.some((x) => x.meal === 'Dinner');
    if (id === 'workout') return wos.length > 0;
    if (id === 'weigh') return M(d, 'weight') != null;
    if (id === 'water') { const w = waterFor(d); return w.v != null && (w.goal ? w.v >= w.goal * 0.5 : w.v > 0); }
    return false;
  }
  const nowHM = () => { const n = new Date(); return String(n.getHours()).padStart(2, '0') + ':' + String(n.getMinutes()).padStart(2, '0'); };
  const minsOf = (hm) => { const [h, mm] = String(hm || '0:0').split(':').map(Number); return h * 60 + (mm || 0); };
  function dueNudges() {
    const t = minsOf(nowHM()), m = meta(), dis = m.nudgeDismissed || {};
    return reminders().filter((r) => r.on && t >= minsOf(r.time) && dis[r.id] !== today() && !satisfied(r.id));
  }
  function notify(r) {
    const title = 'FitTrack · ' + r.label, opts = { body: r.body || '', icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: 'fittrack-' + r.id };
    let shown = false;
    if ('Notification' in window && Notification.permission === 'granted') {
      shown = true;
      const fallback = () => { try { new Notification(title, opts); } catch (e) { /* some mobile browsers require the SW */ } };
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then((reg) => reg.showNotification(title, opts)).catch(fallback);
      else fallback();
    }
    if (!shown || document.visibilityState === 'visible') H.toast('⏰ ' + r.label);
  }
  function checkReminders() {
    const t = minsOf(nowHM()), m = meta(), fired = (m.reminderFired = m.reminderFired || {});
    let changed = false;
    reminders().forEach((r) => {
      if (!r.on || fired[r.id] === today()) return;
      const due = minsOf(r.time);
      if (t >= due && t - due <= 120 && !satisfied(r.id)) { fired[r.id] = today(); changed = true; notify(r); }
    });
    if (changed) S.save();
  }

  /* ---------------- theme ---------------- */
  function applyTheme() {
    const th = meta().theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = th;
    const mc = document.querySelector('meta[name="theme-color"]'); if (mc) mc.setAttribute('content', th === 'light' ? '#f4f6f8' : '#0b0d10');
    $$('[data-theme-toggle]').forEach((b) => { b.innerHTML = th === 'light' ? '🌙<span> Dark mode</span>' : '☀️<span> Light mode</span>'; b.setAttribute('aria-label', 'Switch to ' + (th === 'light' ? 'dark' : 'light') + ' theme'); });
  }
  function setTheme(th) { meta().theme = th; S.save(); applyTheme(); if (location.hash === '#goals') goals(); }
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-theme-toggle]'); if (b) setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light'); });
  const themeBtn = (cls = '') => `<button class="btn theme-btn ${cls}" data-theme-toggle type="button"></button>`;

  /* ---------------- views ---------------- */
  const plans = {
    green: { tag: 'Green — push it', text: 'Readiness is high. Good day for heavy compound lifts.', ex: ['back-squat', 'deadlift', 'bench-press'] },
    yellow: { tag: 'Yellow — train smart', text: 'Moderate readiness. Keep volume, back off intensity ~10%.', ex: ['goblet-squat', 'barbell-row', 'shoulder-press-db'] },
    red: { tag: 'Red — recover', text: 'Low readiness. Go light: mobility, core and easy cardio.', ex: ['plank', 'glute-bridge', 'treadmill-run'] }
  };
  const exName = (id) => { const e = window.exerciseById && window.exerciseById(id); return e ? e.name : null; };
  const miniFigs = (ids) => `<div class="mini-figs">${ids.filter(exName).map((id) => `<a class="mini-fig" href="#library/${id}"><svg data-fig="${id}"></svg><span>${esc(exName(id))}</span></a>`).join('')}</div>`;

  function dashboard() {
    const d = today(), g = G(), idx = buildIndex(), t = H.totals(d);
    const rec = S.latest('recovery', d, 3), sleep = S.latest('sleep', d, 3), hrv = S.latest('hrv', d, 3), rhr = S.latest('rhr', d, 3);
    const steps = M(d, 'steps'), wt = S.latest('weight', d, 60), strain = S.latest('strain', d, 2), move = M(d, 'activeCal');
    const wk = H.weekWorkouts(d), todayW = idx.wos[d] || [];
    const empty = !(S.s.workouts || []).length && !(S.s.meals || []).length && !Object.keys(S.s.days || {}).length;
    const r = rec && rec.v, rd = readiness(d);
    const basis = r != null ? r : rd ? rd.score : null;
    const plan = basis == null ? null : plans[basis >= 67 ? 'green' : basis >= 34 ? 'yellow' : 'red'];
    const exMin = minutesOf(todayW);
    const ringItems = [
      { k: 'Move', v: move || 0, goal: g.move, color: '#ff375f', unit: 'kcal', has: move != null },
      { k: 'Exercise', v: exMin, goal: g.exMin, color: '#c6f432', unit: 'min', has: true },
      { k: 'Steps', v: steps || 0, goal: g.steps, color: '#38bdf8', unit: '', has: steps != null }
    ];
    const water = hasWater() ? waterFor(d) : null;
    const lastSleep = S.latest('sleep', d, 1);
    const checks = [
      { k: 'Work out', done: todayW.length > 0, sub: todayW.length ? esc(todayW.map((w) => w.name).join(', ')) : 'Nothing logged yet', href: '#workouts' },
      { k: 'Hit protein goal', done: t.p >= g.p, sub: `${Math.round(t.p)} / ${g.p} g`, href: '#nutrition' },
      { k: `${kfmt(g.steps)} steps`, done: steps >= g.steps, sub: steps != null ? `${steps.toLocaleString()} so far` : 'No steps synced', href: '#health' },
      water ? { k: 'Drink water', done: water.v != null && (water.goal ? water.v >= water.goal : water.v > 0), sub: water.v != null ? `${nf(water.v)}${water.goal ? ' / ' + nf(water.goal) : ''} ${esc(water.unit)}` : 'Not logged', href: '#nutrition' } : null,
      { k: `Sleep ${g.sleep} h`, done: !!(lastSleep && lastSleep.v >= g.sleep), sub: lastSleep ? `${round(lastSleep.v, 1)} h last night` : 'No sleep data', href: '#health' }
    ].filter(Boolean);
    const doneN = checks.filter((c) => c.done).length;
    const nudges = dueNudges();
    const ins = insights(idx);
    const ls = stats();

    main.innerHTML = `
      <header class="page-head"><div><h1>Today</h1><p class="muted">${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p></div>
        <div class="head-actions">${themeBtn('icon-only mobile-only')}<a class="btn" href="#nutrition">+ Food</a><a class="btn primary" href="#workouts">+ Workout</a></div></header>
      ${empty ? `<div class="card callout"><b>Welcome to FitTrack.</b> Connect Apple Health and Whoop on the <a href="#health">Health</a> tab, start logging, or <button class="link" id="demo">load sample data</button> to look around.</div>` : ''}
      ${nudges.length ? `<div class="nudges">${nudges.map((n) => `<div class="nudge"><span>⏰ <b>${esc(n.label)}</b> <span class="muted small">${esc(n.body || '')}</span></span><button class="x" data-nudge="${esc(n.id)}" aria-label="Dismiss">×</button></div>`).join('')}</div>` : ''}
      <div class="hero">
        <section class="card rings-card"><h2>Activity</h2>
          <div class="rings-wrap">${rings(ringItems)}
            <ul class="ring-legend">${ringItems.map((it) => `<li><i style="background:${it.color}"></i><div><div class="rl-k">${it.k}</div>
              <div class="rl-v rl-${it.k.toLowerCase()}" style="color:${it.color}">${it.has ? kfmt(it.v) : '—'}<span class="muted"> / ${kfmt(it.goal)}${it.unit ? ' ' + it.unit : ''}</span></div></div>
              ${it.goal && it.v >= it.goal ? '<span class="rl-done">✓</span>' : `<span class="muted small">${it.has && it.goal ? Math.round((it.v / it.goal) * 100) + '%' : ''}</span>`}</li>`).join('')}</ul></div>
        </section>
        <section class="card ready-card"><h2>Readiness</h2>
          ${rd ? `<div class="ready-wrap">${gauge(rd.score, scoreColor(rd.score))}
            <div class="ready-body"><div class="ready-label" style="color:${scoreColor(rd.score)}">${rd.label}</div>
              <div class="ready-parts">${rd.parts.map((p) => `<div class="rp"><div class="rp-head"><span>${p.k}</span><span class="muted">${esc(p.detail)}</span></div>${progressBar(p.score / 100, scoreColor(p.score))}</div>`).join('')}</div></div></div>
            <p class="ready-text">${esc(rd.text)}</p>`
          : '<p class="muted">Connect Whoop or Apple Health (or add a manual check-in) to get a daily readiness score from recovery, sleep, HRV and resting heart rate.</p>'}
        </section>
      </div>
      <div class="tiles">
        ${H.tile('Recovery', r != null ? r + '%' : '—', rec ? 'Whoop · ' + fmt(rec.date) : 'connect Whoop', r != null ? 'color:' + recoveryColor(r) : '')}
        ${H.tile('Sleep', sleep ? sleep.v + ' h' : '—', sleep ? fmt(sleep.date) : '')}
        ${H.tile('HRV', hrv ? hrv.v + ' ms' : '—', rhr ? 'RHR ' + rhr.v + ' bpm' : '')}
        ${H.tile('Strain', strain ? strain.v : '—', 'Whoop day strain')}
        ${H.tile('Calories', Math.round(t.cal).toLocaleString(), 'of ' + g.cal.toLocaleString() + ' goal')}
        ${H.tile('Steps', steps != null ? steps.toLocaleString() : '—', 'goal ' + g.steps.toLocaleString())}
        ${H.tile('Workouts (7d)', wk.length + ' / ' + g.workoutsPerWeek, minutesOf(wk) + ' min total')}
        ${H.tile('Weight', wt ? wt.v + ' ' + g.unit : '—', wt ? fmt(wt.date) : '')}
      </div>
      <div class="grid2">
        <section class="card"><h2>Daily checklist <span class="check-count">${doneN}/${checks.length}</span></h2>
          ${progressBar(doneN / checks.length)}
          <ul class="checklist">${checks.map((c) => `<li class="${c.done ? 'done' : ''}"><a href="${c.href}"><span class="ck" aria-hidden="true">${c.done ? '✓' : ''}</span>
            <span class="grow"><b>${esc(c.k)}</b><span class="muted small">${c.sub}</span></span></a></li>`).join('')}</ul>
          ${ls.log.cur ? `<p class="muted small streak-line">🔥 ${plural(ls.log.cur, 'day')} logging streak · <a href="#awards">awards</a></p>` : ''}
        </section>
        <section class="card"><h2>Insights</h2>
          ${ins.length ? `<div class="insights">${ins.map((x) => `<div class="insight ${x.tone}"><span class="ins-icon">${x.icon}</span><div><b>${esc(x.text)}</b><div class="muted small">${esc(x.sub || '')}</div></div></div>`).join('')}</div>
            <a href="#progress" class="more">See trends &amp; reports →</a>` : '<p class="muted">Insights appear once you have a few days of data.</p>'}
        </section>
      </div>
      <div class="grid2">
        <section class="card"><h2>Nutrition today</h2>
          ${H.bar('Calories', t.cal, g.cal, '', 'cal')}${H.bar('Protein', t.p, g.p, 'g', 'p')}${H.bar('Carbs', t.c, S.s.goals.c || 250, 'g', 'c')}${H.bar('Fat', t.f, S.s.goals.f || 75, 'g', 'f')}
          <a href="#nutrition" class="more">Log food →</a></section>
        <section class="card"><h2>Today's plan</h2>
          ${plan ? `<div class="plan-tag" style="color:${recoveryColor(basis)}">${plan.tag}</div><p>${plan.text}</p>${miniFigs(plan.ex)}`
            : `<p class="muted">Connect Whoop to get recovery-based suggestions. Meanwhile, walk into the <a href="#gym">gym</a> and pick a station.</p>${miniFigs(['back-squat', 'push-up', 'kb-swing'])}`}
        </section>
      </div>
      <div class="grid2">
        <section class="card"><h2>Calories · 14 days</h2>${chart(range(d, 14).map((x) => ({ x, y: (idx.tot[x] && idx.tot[x].cal) || null })), { type: 'bar', goal: g.cal, label: 'calories' })}</section>
        <section class="card"><h2>Recovery · 14 days</h2>${chart(range(d, 14).map((x) => ({ x, y: M(x, 'recovery') })), { type: 'bar', min: 0, max: 100, unit: '%', colorFn: recoveryColor, label: 'recovery' })}</section>
        <section class="card"><h2>Steps · 14 days</h2>${chart(range(d, 14).map((x) => ({ x, y: M(x, 'steps') })), { type: 'bar', goal: g.steps, label: 'steps', color: '#60a5fa' })}</section>
        <section class="card"><h2>Weight · 60 days</h2>${chart(range(d, 60).map((x) => ({ x, y: M(x, 'weight') })), { label: 'weight', unit: ' ' + g.unit, fmt: (v) => v.toFixed(1), color: '#f472b6', goal: g.targetWeight || undefined })}</section>
      </div>
      <section class="card"><h2>Recent workouts</h2>${H.workoutList((S.s.workouts || []).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6))}</section>`;
    applyTheme();
    $$('svg[data-fig]', main).forEach((s, i) => { try { window.Figure.mount(s, s.dataset.fig, { offset: i * 200 }); } catch (e) { /* figure module optional */ } });
    const demo = $('#demo'); if (demo) demo.onclick = () => { H.loadDemo(); A.route(); };
    main.onclick = (e) => {
      const b = e.target.closest('[data-nudge]'); if (!b) return;
      const m = meta(); m.nudgeDismissed = m.nudgeDismissed || {}; m.nudgeDismissed[b.dataset.nudge] = today(); S.save();
      b.closest('.nudge').remove();
    };
  }

  /* ---- Progress ---- */
  const TREND = {
    hrv: { label: 'HRV', unit: ' ms', color: '#34d399', better: 1 },
    rhr: { label: 'Resting HR', unit: ' bpm', color: '#f87171', better: -1 },
    sleep: { label: 'Sleep', unit: ' h', color: '#818cf8', better: 1, fmt: (v) => v.toFixed(1), goal: () => G().sleep },
    steps: { label: 'Steps', unit: '', color: '#38bdf8', better: 1, goal: () => G().steps },
    recovery: { label: 'Recovery', unit: '%', color: '#22c55e', better: 1 },
    weight: { label: 'Weight', unit: '', color: '#f472b6', better: 0, fmt: (v) => v.toFixed(1), goal: () => G().targetWeight }
  };
  function corrPairs(idx) {
    const wAt = (d) => { const x = S.latest('weight', d, 3); return x ? x.v : null; };
    const avgOver = (d, f) => { const xs = range(d, 7).map(f); return vals(xs).length >= 4 ? avg(xs) : null; };
    return {
      'sleep-rec': { name: 'Sleep → next-day recovery', xl: 'Sleep (h)', yl: 'Next-day recovery (%)', x: (d) => M(d, 'sleep'), y: (d) => M(addDays(d, 1), 'recovery'), fx: (v) => v.toFixed(1) + 'h', fy: (v) => Math.round(v) + '%', color: '#818cf8', more: 'more sleep', yw: 'higher next-day recovery', lyw: 'lower next-day recovery' },
      'strain-rec': { name: 'Strain → next-day recovery', xl: 'Day strain', yl: 'Next-day recovery (%)', x: (d) => M(d, 'strain'), y: (d) => M(addDays(d, 1), 'recovery'), fx: (v) => v.toFixed(1), fy: (v) => Math.round(v) + '%', color: '#38bdf8', more: 'harder days', yw: 'higher next-day recovery', lyw: 'lower next-day recovery' },
      'hrv-rec': { name: 'HRV vs recovery', xl: 'HRV (ms)', yl: 'Recovery (%)', x: (d) => M(d, 'hrv'), y: (d) => M(d, 'recovery'), fx: (v) => Math.round(v), fy: (v) => Math.round(v) + '%', color: '#34d399', more: 'higher HRV', yw: 'higher recovery', lyw: 'lower recovery' },
      'steps-sleep': { name: 'Steps → that night’s sleep', xl: 'Steps', yl: 'Sleep that night (h)', x: (d) => M(d, 'steps'), y: (d) => M(addDays(d, 1), 'sleep'), fx: kfmt, fy: (v) => v.toFixed(1) + 'h', color: '#60a5fa', more: 'more steps', yw: 'longer sleep', lyw: 'shorter sleep' },
      'protein-weight': { name: 'Protein → weight change', xl: '7-day avg protein (g)', yl: `Weight change next 7 days (${G().unit})`, x: (d) => avgOver(d, (x) => (idx.tot[x] ? idx.tot[x].p : null)), y: (d) => { const a = wAt(d), b = wAt(addDays(d, 7)); return a != null && b != null ? b - a : null; }, fx: (v) => Math.round(v) + 'g', fy: (v) => (v > 0 ? '+' : '') + v.toFixed(1), color: '#f97316', more: 'more protein', yw: 'weight gain', lyw: 'weight loss' },
      'cal-weight': { name: 'Calories → weight change', xl: '7-day avg calories', yl: `Weight change next 7 days (${G().unit})`, x: (d) => avgOver(d, (x) => (idx.tot[x] ? idx.tot[x].cal : null)), y: (d) => { const a = wAt(d), b = wAt(addDays(d, 7)); return a != null && b != null ? b - a : null; }, fx: kfmt, fy: (v) => (v > 0 ? '+' : '') + v.toFixed(1), color: '#c6f432', more: 'more calories', yw: 'weight gain', lyw: 'weight loss' }
    };
  }
  const ui = { period: 'week', offset: 0, trend: 'hrv', days: 90, corr: 'sleep-rec' };

  function periodStats(a, b, idx) {
    const ds = dates(a, b), wos = ds.flatMap((d) => idx.wos[d] || []), logged = ds.filter((d) => idx.tot[d] && idx.tot[d].cal > 0);
    const ws = ds.map((d) => M(d, 'weight')).filter((v) => v != null);
    return {
      workouts: wos.length, minutes: minutesOf(wos), volume: sum(wos.map(volumeOf)),
      cal: avg(logged.map((d) => idx.tot[d].cal)), p: avg(logged.map((d) => idx.tot[d].p)),
      sleep: avg(ds.map((d) => M(d, 'sleep'))), rec: avg(ds.map((d) => M(d, 'recovery'))), hrv: avg(ds.map((d) => M(d, 'hrv'))), rhr: avg(ds.map((d) => M(d, 'rhr'))),
      steps: avg(ds.map((d) => M(d, 'steps'))), wchg: ws.length >= 2 ? ws[ws.length - 1] - ws[0] : null, wend: ws.length ? ws[ws.length - 1] : null
    };
  }
  function progress(arg) {
    if (arg === 'week' || arg === 'month') { ui.period = arg; ui.offset = 0; }
    const g = G(), idx = buildIndex(), d = today(), isW = ui.period === 'week';
    let a, b, pa, pb;
    if (isW) { a = addDays(weekStart(d), ui.offset * 7); b = addDays(a, 6); pa = addDays(a, -7); pb = addDays(b, -7); }
    else { const x = U.parse(monthStart(d)); x.setMonth(x.getMonth() + ui.offset); a = U.dateStr(x); b = monthEnd(a); const y = U.parse(a); y.setMonth(y.getMonth() - 1); pa = U.dateStr(y); pb = monthEnd(pa); }
    const partial = b > d; const end = partial ? d : b;
    const elapsed = daysBetween(a, end);
    const cmpEnd = partial ? (addDays(pa, elapsed) < pb ? addDays(pa, elapsed) : pb) : pb;
    const cur = periodStats(a, end, idx), prev = periodStats(pa, cmpEnd, idx);
    const wDir = g.targetWeight && cur.wend != null ? (g.targetWeight < cur.wend ? -1 : 1) : 0;
    const rows = [
      ['Workouts', 'workouts', (v) => nf(v), 1], ['Training time', 'minutes', (v) => nf(v) + ' min', 1], ['Volume lifted', 'volume', (v) => kfmt(v) + ' ' + g.unit, 1],
      ['Avg calories', 'cal', (v) => kfmt(v) + ' kcal', 0], ['Avg protein', 'p', (v) => nf(v) + ' g', 1], ['Avg sleep', 'sleep', (v) => nf(v, 1) + ' h', 1],
      ['Avg recovery', 'rec', (v) => nf(v) + '%', 1], ['Avg HRV', 'hrv', (v) => nf(v) + ' ms', 1], ['Avg resting HR', 'rhr', (v) => nf(v, 1) + ' bpm', -1],
      ['Avg steps', 'steps', (v) => kfmt(v), 1], ['Weight change', 'wchg', (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + nf(Math.abs(v), 1) + ' ' + g.unit, wDir]
    ];
    const label = isW ? `${fmt(a)} – ${fmt(b)}` : U.parse(a).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const cmpLabel = partial ? `vs same ${elapsed + 1} days last ${isW ? 'week' : 'month'}` : `vs previous ${isW ? 'week' : 'month'}`;
    const delta = (r) => {
      const [, k, f, dir] = r, c = cur[k], p = prev[k];
      if (c == null || p == null) return '<span class="delta muted">—</span>';
      const df = c - p; if (Math.abs(df) < 1e-9) return '<span class="delta muted">no change</span>';
      const tone = dir === 0 ? '' : (df > 0) === (dir > 0) ? 'up' : 'down';
      const pc = k !== 'wchg' && p ? ` (${df > 0 ? '+' : ''}${Math.round((df / Math.abs(p)) * 100)}%)` : '';
      return `<span class="delta ${tone}">${df > 0 ? '▲' : '▼'} ${esc(f(Math.abs(df)).replace(/^[+−]/, ''))}${pc}</span>`;
    };
    // bucketed history (12 weeks or 6 months)
    const buckets = [];
    if (isW) for (let i = 11; i >= 0; i--) { const s = addDays(weekStart(d), -7 * i); buckets.push([s, addDays(s, 6)]); }
    else for (let i = 5; i >= 0; i--) { const x = U.parse(monthStart(d)); x.setMonth(x.getMonth() - i); const s = U.dateStr(x); buckets.push([s, monthEnd(s)]); }
    const bstats = buckets.map(([s, e]) => ({ x: s, st: periodStats(s, e > d ? d : e, idx) }));
    const T = TREND[ui.trend], tp = range(d, ui.days).map((x) => ({ x, y: M(x, ui.trend) })), roll = rolling(tp);
    const tf = T.fmt || ((v) => Math.round(v).toLocaleString());
    const r7 = avg(range(d, 7).map((x) => M(x, ui.trend))), p7 = avg(range(addDays(d, -7), 7).map((x) => M(x, ui.trend))), r30 = avg(range(d, 30).map((x) => M(x, ui.trend)));
    const latest = S.latest(ui.trend, d, 14);
    const pairs = corrPairs(idx), P = pairs[ui.corr];
    const cpts = range(addDays(d, -1), 180).map((x) => ({ d: x, x: P.x(x), y: P.y(x) })).filter((p) => p.x != null && p.y != null);
    const fit = pearson(cpts);
    let corrText = '';
    if (fit) {
      const ar = Math.abs(fit.r), str = ar < 0.1 ? 'No meaningful' : ar < 0.3 ? 'A weak' : ar < 0.5 ? 'A moderate' : 'A strong';
      corrText = ar < 0.1 ? `<b>No meaningful relationship</b> (r = ${fit.r.toFixed(2)}, ${cpts.length} days) — ${esc(P.more)} doesn't predict ${esc(P.yw.replace(/^higher |^longer /, ''))} in your data so far.`
        : `<b>${str} ${fit.r > 0 ? 'positive' : 'negative'} relationship</b> (r = ${fit.r.toFixed(2)}, ${cpts.length} days): in your data, ${esc(P.more)} tends to go with ${esc(fit.r > 0 ? P.yw : P.lyw)}.`;
      if (cpts.length < 15) corrText += ` <span class="muted">Only ${cpts.length} paired days so far — treat this as preliminary.</span>`;
    }

    main.innerHTML = `
      <header class="page-head"><div><h1>Progress</h1><p class="muted">Weekly &amp; monthly reports, trends and what drives your recovery.</p></div>
        <div class="seg" role="tablist"><button class="${isW ? 'on' : ''}" data-period="week">Week</button><button class="${!isW ? 'on' : ''}" data-period="month">Month</button></div></header>
      <section class="card report">
        <div class="report-head"><button class="btn small" data-shift="-1" aria-label="Previous">‹</button>
          <div><h2>${isW ? 'Weekly' : 'Monthly'} report</h2><div class="report-title">${esc(label)}${partial ? ' <span class="badge">in progress</span>' : ''}</div><div class="muted small">${esc(cmpLabel)}</div></div>
          <button class="btn small" data-shift="1" aria-label="Next" ${ui.offset >= 0 ? 'disabled' : ''}>›</button></div>
        <div class="report-grid">${rows.map((r) => `<div class="rstat"><div class="tile-label">${r[0]}</div><div class="rstat-v">${cur[r[1]] == null ? '—' : esc(r[2](cur[r[1]]))}</div>
          <div class="rstat-c">${delta(r)}<span class="muted small">${prev[r[1]] == null ? '' : 'prev ' + esc(r[2](prev[r[1]]))}</span></div></div>`).join('')}</div>
      </section>
      <div class="grid2">
        <section class="card"><h2>Workouts per ${isW ? 'week' : 'month'}</h2>${chart(bstats.map((x) => ({ x: x.x, y: x.st.workouts || null })), { type: 'bar', label: 'workouts', goal: isW ? g.workoutsPerWeek : undefined, color: '#a78bfa' })}</section>
        <section class="card"><h2>Volume per ${isW ? 'week' : 'month'} (${g.unit})</h2>${chart(bstats.map((x) => ({ x: x.x, y: x.st.volume || null })), { type: 'bar', label: 'volume', fmt: (v) => (v >= 1000 ? Math.round(v / 1000) + 'k' : Math.round(v)), unit: ' ' + g.unit, color: '#c6f432' })}</section>
      </div>
      <section class="card"><div class="sec-head"><h2>Trends</h2>
          <div class="chips">${Object.entries(TREND).map(([k, t]) => `<button class="chip ${k === ui.trend ? 'on' : ''}" data-trend="${k}">${t.label}</button>`).join('')}</div>
          <div class="seg small">${[30, 90, 180].map((n) => `<button class="${n === ui.days ? 'on' : ''}" data-days="${n}">${n}d</button>`).join('')}</div></div>
        <div class="trend-stats">
          <div><span class="tile-label">Latest</span><b>${latest ? esc(tf(latest.v)) + esc(T.unit || (ui.trend === 'weight' ? ' ' + g.unit : '')) : '—'}</b></div>
          <div><span class="tile-label">7-day avg</span><b>${r7 == null ? '—' : esc(tf(r7))}</b>${r7 != null && p7 ? (() => { const p = pct(r7, p7), good = T.better === 0 ? '' : (p > 0) === (T.better > 0) ? 'up' : 'down'; return `<span class="delta ${Math.abs(p) < 1 ? 'muted' : good}">${p > 0 ? '▲' : '▼'} ${Math.abs(p).toFixed(1)}% wk/wk</span>`; })() : ''}</div>
          <div><span class="tile-label">30-day avg</span><b>${r30 == null ? '—' : esc(tf(r30))}</b></div>
        </div>
        ${trendSvg(tp, roll, { label: T.label, unit: T.unit || ' ' + g.unit, color: T.color, fmt: T.fmt, goal: T.goal ? T.goal() || undefined : undefined })}
        <p class="muted small legend-line"><i class="dot" style="background:${T.color}"></i> daily values <i class="line" style="background:${T.color}"></i> 7-day rolling average</p>
      </section>
      <section class="card"><div class="sec-head"><h2>Correlation explorer</h2>
          <select id="corr-pick">${Object.entries(pairs).map(([k, p]) => `<option value="${k}" ${k === ui.corr ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
        ${scatter(cpts, fit, P)}
        <p class="corr-text">${corrText || '<span class="muted">Need at least 3 paired days to compute a correlation.</span>'}</p>
        <p class="muted small">Correlation isn’t causation — but patterns that hold over months are worth acting on. Last 180 days.</p>
      </section>`;

    main.onclick = (e) => {
      const btn = e.target.closest('button'); if (!btn) return;
      if (btn.dataset.period) { ui.period = btn.dataset.period; ui.offset = 0; progress(); }
      else if (btn.dataset.shift) { ui.offset = Math.min(0, ui.offset + +btn.dataset.shift); progress(); }
      else if (btn.dataset.trend) { ui.trend = btn.dataset.trend; progress(); }
      else if (btn.dataset.days) { ui.days = +btn.dataset.days; progress(); }
    };
    $('#corr-pick').onchange = (e) => { ui.corr = e.target.value; progress(); };
  }

  /* ---- Awards ---- */
  function awards() {
    checkAchievements();
    const c = stats(), got = meta().achievements || {};
    const unlocked = BADGES.filter((b) => got[b.id]).length;
    const streaks = [
      ['🔥', 'Logging', c.log, 'days'], ['🎯', 'Weekly goal', c.weeks, 'weeks'], ['🥩', 'Protein goal', c.protein, 'days'],
      ['👟', '10k steps', c.steps, 'days'], ['😴', '7h+ sleep', c.sleep, 'nights']
    ].concat(hasWater() ? [['💧', 'Water goal', c.water, 'days']] : []);
    main.innerHTML = `
      <header class="page-head"><div><h1>Awards</h1><p class="muted">${unlocked} of ${BADGES.length} badges unlocked · ${plural(c.prs, 'personal record')} set</p></div></header>
      <section class="card"><h2>Streaks</h2>
        <div class="streaks">${streaks.map(([i, n, s, u]) => `<div class="streak ${s.cur ? 'live' : ''}"><div class="st-icon">${i}</div><div class="st-name">${n}</div>
          <div class="st-cur"><b>${s.cur}</b> <span class="muted small">${s.cur === 1 ? u.slice(0, -1) : u} current</span></div><div class="muted small">Best: ${s.longest} ${s.longest === 1 ? u.slice(0, -1) : u}</div></div>`).join('')}</div>
      </section>
      <section class="card"><h2>Badges</h2>
        <div class="badges">${BADGES.map((b) => { const [v, t] = b.p(c), on = !!got[b.id];
          return `<div class="badge-card ${on ? 'on' : 'locked'}" title="${esc(b.desc)}"><div class="b-icon">${on ? b.icon : '🔒'}</div><div class="b-name">${esc(b.name)}</div>
            <div class="muted small">${esc(b.desc)}</div>${on ? `<div class="b-date">Unlocked ${fmt(got[b.id])}</div>` : `${progressBar(Math.min(1, v / t))}<div class="muted small">${kfmt(Math.min(v, t))} / ${kfmt(t)}</div>`}</div>`; }).join('')}</div>
      </section>`;
  }

  /* ---- Goals & reminders ---- */
  function goals() {
    const g = G(), d = today(), idx = buildIndex();
    const wNow = S.latest('weight', d, 60);
    const hist = vals(range(d, 90).map((x) => M(x, 'weight'))); // progress measured from your weight ~90 days ago
    const startW = meta().startWeight || (hist.length ? hist[0] : null);
    const wk = range(d, 7).reduce((a, x) => a + (idx.wos[x] ? idx.wos[x].length : 0), 0);
    const st7 = avg(range(d, 7).map((x) => M(x, 'steps'))), sl7 = avg(range(d, 7).map((x) => M(x, 'sleep')));
    const pDays = range(d, 7).filter((x) => idx.tot[x]), p7 = avg(pDays.map((x) => idx.tot[x].p));
    const list = [];
    if (g.targetWeight && wNow && startW != null) {
      const total = startW - g.targetWeight, done = startW - wNow.v, p = total ? clamp(done / total, 0, 1) : 1;
      list.push({ k: 'Target weight', v: `${nf(wNow.v, 1)} → ${nf(g.targetWeight, 1)} ${g.unit}`, p, sub: `${nf(Math.abs(wNow.v - g.targetWeight), 1)} ${g.unit} to go · started at ${nf(startW, 1)}`, color: '#f472b6' });
    } else list.push({ k: 'Target weight', v: g.targetWeight ? `${g.targetWeight} ${g.unit}` : 'Not set', p: 0, sub: g.targetWeight ? 'Log your weight on the Health tab to track progress' : 'Set a target below', color: '#f472b6' });
    list.push({ k: 'Workouts this week', v: `${wk} / ${g.workoutsPerWeek}`, p: wk / g.workoutsPerWeek, sub: 'Rolling last 7 days', color: '#a78bfa' });
    list.push({ k: 'Daily steps', v: `${kfmt(M(d, 'steps'))} / ${kfmt(g.steps)}`, p: (M(d, 'steps') || 0) / g.steps, sub: st7 != null ? `7-day avg ${kfmt(st7)} (${Math.round((st7 / g.steps) * 100)}%)` : 'No step data yet', color: '#38bdf8' });
    list.push({ k: 'Sleep', v: sl7 != null ? `${nf(sl7, 1)} / ${g.sleep} h` : `— / ${g.sleep} h`, p: (sl7 || 0) / g.sleep, sub: '7-day average', color: '#818cf8' });
    list.push({ k: 'Protein', v: p7 != null ? `${Math.round(p7)} / ${g.p} g` : `— / ${g.p} g`, p: (p7 || 0) / g.p, sub: pDays.length ? `7-day average over ${plural(pDays.length, 'logged day')}` : 'Log food to track', color: '#f97316' });
    list.push({ k: 'Move', v: `${kfmt(M(d, 'activeCal'))} / ${g.move} kcal`, p: (M(d, 'activeCal') || 0) / g.move, sub: 'Active calories today', color: '#ff375f' });
    if (hasWater()) { const w = waterFor(d); if (w.goal) list.push({ k: 'Water', v: `${nf(w.v || 0)} / ${nf(w.goal)} ${esc(w.unit)}`, p: (w.v || 0) / w.goal, sub: 'Today', color: '#22d3ee' }); }
    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    const rs = reminders();
    main.innerHTML = `
      <header class="page-head"><div><h1>Goals</h1><p class="muted">Targets, reminders and preferences.</p></div></header>
      <section class="card"><h2>Your goals</h2>
        <div class="goal-list">${list.map((x) => `<div class="goal"><div class="goal-head"><b>${x.k}</b><span>${x.v}${x.p >= 1 ? ' <span class="rl-done">✓</span>' : ''}</span></div>${progressBar(x.p, x.color)}<div class="muted small">${x.sub}</div></div>`).join('')}</div>
      </section>
      <div class="grid2">
        <section class="card"><h2>Edit goals</h2>
          <div class="row wrap">
            <label>Target weight (${g.unit})<input type="number" step="0.1" id="gl-tw" value="${g.targetWeight ?? ''}" placeholder="e.g. 175"></label>
            <label>Workouts / week<input type="number" min="1" id="gl-w" value="${g.workoutsPerWeek}"></label>
            <label>Steps / day<input type="number" min="0" step="500" id="gl-steps" value="${g.steps}"></label>
            <label>Sleep (h)<input type="number" min="4" max="12" step="0.25" id="gl-sleep" value="${g.sleep}"></label>
            <label>Move (kcal)<input type="number" min="0" step="10" id="gl-move" value="${g.move}"></label>
            <label>Exercise (min)<input type="number" min="0" step="5" id="gl-ex" value="${g.exMin}"></label>
            <label>Protein (g)<input type="number" min="0" id="gl-p" value="${g.p}"></label></div>
          <div class="row end"><button class="btn primary" id="gl-save">Save goals</button></div>
        </section>
        <section class="card"><h2>Preferences</h2>
          <div class="pref"><div><b>Theme</b><div class="muted small">Dark or light appearance</div></div>
            <div class="seg"><button data-set-theme="dark" class="${document.documentElement.dataset.theme !== 'light' ? 'on' : ''}">Dark</button><button data-set-theme="light" class="${document.documentElement.dataset.theme === 'light' ? 'on' : ''}">Light</button></div></div>
          <div class="pref"><div><b>Weight units</b><div class="muted small">Used for body weight, lifts and volume</div></div>
            <div class="seg"><button data-unit="lb" class="${g.unit === 'lb' ? 'on' : ''}">lb</button><button data-unit="kg" class="${g.unit === 'kg' ? 'on' : ''}">kg</button></div></div>
          <div class="pref"><div><b>Install app</b><div class="muted small">Add FitTrack to your home screen — works offline.</div></div>
            <button class="btn small" id="gl-install" ${deferredInstall ? '' : 'disabled'}>${deferredInstall ? 'Install' : isStandalone() ? 'Installed' : 'Use browser menu'}</button></div>
        </section>
      </div>
      <section class="card"><div class="sec-head"><h2>Reminders</h2>
          <span class="muted small" id="perm-status">${perm === 'granted' ? '🔔 Notifications on' : perm === 'denied' ? '🔕 Notifications blocked in browser settings — in-app nudges only' : perm === 'unsupported' ? 'Notifications not supported — in-app nudges only' : ''}</span>
          ${perm === 'default' ? '<button class="btn small primary" id="perm-ask">Enable notifications</button>' : ''}</div>
        <p class="muted small">Reminders fire while FitTrack is open (in a tab or installed app) and are skipped if you've already done the thing. Missed ones show as nudges on the Today screen.</p>
        <ul class="rem-list">${rs.map((r, i) => `<li><label class="switch"><input type="checkbox" data-rem-on="${i}" ${r.on ? 'checked' : ''}><span></span></label>
          <div class="grow"><b>${esc(r.label)}</b><div class="muted small">${esc(r.body || '')}${satisfied(r.id) ? ' · ✓ done today' : ''}</div></div>
          <input type="time" value="${esc(r.time)}" data-rem-time="${i}" aria-label="Time for ${esc(r.label)}"><button class="btn small" data-rem-test="${i}">Test</button></li>`).join('')}</ul>
      </section>`;

    $('#gl-save').onclick = () => {
      const v = (id) => num($(id).value), gg = S.s.goals;
      const tw = v('#gl-tw');
      gg.targetWeight = tw;
      if (v('#gl-w')) gg.workoutsPerWeek = v('#gl-w'); if (v('#gl-steps')) gg.steps = v('#gl-steps'); if (v('#gl-sleep')) gg.sleep = v('#gl-sleep');
      if (v('#gl-move')) gg.move = v('#gl-move'); if (v('#gl-ex')) gg.exMin = v('#gl-ex'); if (v('#gl-p')) gg.p = v('#gl-p');
      S.save(); H.toast('Goals saved'); goals();
    };
    main.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.setTheme) setTheme(b.dataset.setTheme);
      else if (b.dataset.unit && b.dataset.unit !== S.s.goals.unit) {
        const to = b.dataset.unit, k = to === 'kg' ? 1 / 2.20462 : 2.20462;
        if (S.s.goals.targetWeight) S.s.goals.targetWeight = round(S.s.goals.targetWeight * k, 1);
        S.s.goals.unit = to; S.save(); H.toast('Units set to ' + to); goals();
      } else if (b.dataset.remTest) notify(rs[+b.dataset.remTest]);
      else if (b.id === 'perm-ask') Notification.requestPermission().then(() => goals());
      else if (b.id === 'gl-install' && deferredInstall) { deferredInstall.prompt(); deferredInstall.userChoice.finally(() => { deferredInstall = null; goals(); }); }
    };
    main.onchange = (e) => {
      const t = e.target;
      if (t.dataset.remOn) { rs[+t.dataset.remOn].on = t.checked; S.save(); }
      else if (t.dataset.remTime && t.value) { const r = rs[+t.dataset.remTime]; r.time = t.value; delete (meta().reminderFired || {})[r.id]; S.save(); }
    };
  }

  /* ---------------- PWA ---------------- */
  let deferredInstall = null;
  const isStandalone = () => window.matchMedia && window.matchMedia('(display-mode: standalone)').matches;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    const reg = () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('SW registration failed', e));
    if (document.readyState === 'complete') reg(); else window.addEventListener('load', reg);
  }

  /* ---------------- register + boot hooks ---------------- */
  A.register('dashboard', dashboard, { label: 'Today', icon: '📊', order: 10 });
  A.register('progress', progress, { label: 'Progress', icon: '📈', order: 45 });
  A.register('goals', goals, { label: 'Goals', icon: '🎯', order: 80 });
  A.register('awards', awards, { label: 'Awards', icon: '🏆', order: 85 });

  applyTheme();
  const start = A.start;
  A.start = function () {
    const r = start.apply(this, arguments);
    const nav = $('.nav');
    if (nav && !nav.querySelector('.nav-theme')) { nav.insertAdjacentHTML('beforeend', `<div class="nav-theme">${themeBtn()}</div>`); applyTheme(); }
    setTimeout(checkAchievements, 600);
    checkReminders(); setInterval(checkReminders, 30000);
    return r;
  };
  window.Insights = { readiness, stats, BADGES, checkAchievements, waterFor };
})();
