/* FitTrack app: routing and views. */
(function () {
  const S = window.Store, { esc, today, addDays, fmt, range, round, uid, e1rm } = window.U;
  const { chart, recoveryColor } = window.Charts;
  const $ = (sel, r = document) => r.querySelector(sel);
  const $$ = (sel, r = document) => Array.from(r.querySelectorAll(sel));
  const main = $('#view');
  let navDate = today();

  const toast = (msg, bad) => {
    const t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.classList.add('show')); setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3200);
  };

  const mealsOn = (d) => S.s.meals.filter((m) => m.date === d);
  const totals = (d) => mealsOn(d).reduce((a, m) => ({ cal: a.cal + (+m.cal || 0), p: a.p + (+m.p || 0), c: a.c + (+m.c || 0), f: a.f + (+m.f || 0) }), { cal: 0, p: 0, c: 0, f: 0 });
  const weekWorkouts = (d) => { const start = addDays(d, -6); return S.s.workouts.filter((w) => w.date >= start && w.date <= d); };
  const sourceBadge = (s) => `<span class="badge ${s === 'Whoop' ? 'whoop' : s === 'Apple Health' ? 'apple' : ''}">${esc(s || 'Manual')}</span>`;
  const bar = (label, v, goal, unit, cls = '') => {
    const pct = goal ? Math.min(100, (v / goal) * 100) : 0;
    return `<div class="macro ${cls}"><div class="macro-head"><span>${label}</span><span><b>${Math.round(v)}</b> / ${goal}${unit}</span></div><div class="track"><div class="fill" style="width:${pct}%"></div></div></div>`;
  };
  const tile = (label, value, sub, style = '') => `<div class="tile"><div class="tile-label">${label}</div><div class="tile-value" style="${style}">${value}</div><div class="tile-sub">${sub || ''}</div></div>`;

  /* ---------------- Dashboard ---------------- */
  function dashboard() {
    const d = today(), t = totals(d), g = S.s.goals;
    const rec = S.latest('recovery', d, 3), sleep = S.latest('sleep', d, 3), hrv = S.latest('hrv', d, 3), rhr = S.latest('rhr', d, 3);
    const steps = S.metric(d, 'steps'), wt = S.latest('weight', d, 60), strain = S.latest('strain', d, 2);
    const wk = weekWorkouts(d);
    const empty = !S.s.workouts.length && !S.s.meals.length && !Object.keys(S.s.days).length;
    const r = rec && rec.v;
    const plan = r == null ? null : r >= 67
      ? { tag: 'Green — push it', text: 'Recovery is high. Good day for heavy compound lifts.', ex: ['back-squat', 'deadlift', 'bench-press'] }
      : r >= 34 ? { tag: 'Yellow — train smart', text: 'Moderate recovery. Keep volume, back off intensity ~10%.', ex: ['goblet-squat', 'barbell-row', 'shoulder-press-db'] }
      : { tag: 'Red — recover', text: 'Low recovery. Go light: mobility, core and easy cardio.', ex: ['plank', 'glute-bridge', 'treadmill-run'] };
    main.innerHTML = `
      <header class="page-head"><div><h1>Today</h1><p class="muted">${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p></div>
        <div class="head-actions"><a class="btn" href="#nutrition">+ Food</a><a class="btn primary" href="#workouts">+ Workout</a></div></header>
      ${empty ? `<div class="card callout"><b>Welcome to FitTrack.</b> Connect Apple Health and Whoop on the <a href="#health">Health</a> tab, start logging, or <button class="link" id="demo">load sample data</button> to look around.</div>` : ''}
      <div class="tiles">
        ${tile('Recovery', r != null ? r + '%' : '—', rec ? 'Whoop · ' + fmt(rec.date) : 'connect Whoop', r != null ? 'color:' + recoveryColor(r) : '')}
        ${tile('Sleep', sleep ? sleep.v + ' h' : '—', sleep ? fmt(sleep.date) : '')}
        ${tile('HRV', hrv ? hrv.v + ' ms' : '—', rhr ? 'RHR ' + rhr.v + ' bpm' : '')}
        ${tile('Strain', strain ? strain.v : '—', 'Whoop day strain')}
        ${tile('Calories', Math.round(t.cal).toLocaleString(), 'of ' + g.cal.toLocaleString() + ' goal')}
        ${tile('Steps', steps != null ? steps.toLocaleString() : '—', 'goal ' + g.steps.toLocaleString())}
        ${tile('Workouts (7d)', wk.length + ' / ' + g.workoutsPerWeek, wk.reduce((a, w) => a + (w.duration || 0), 0) + ' min total')}
        ${tile('Weight', wt ? wt.v + ' ' + g.unit : '—', wt ? fmt(wt.date) : '')}
      </div>
      <div class="grid2">
        <section class="card"><h2>Nutrition today</h2>
          ${bar('Calories', t.cal, g.cal, '', 'cal')}${bar('Protein', t.p, g.p, 'g', 'p')}${bar('Carbs', t.c, g.c, 'g', 'c')}${bar('Fat', t.f, g.f, 'g', 'f')}
          <a href="#nutrition" class="more">Log food →</a></section>
        <section class="card"><h2>Today's plan</h2>
          ${plan ? `<div class="plan-tag" style="color:${recoveryColor(r)}">${plan.tag}</div><p>${plan.text}</p>
            <div class="mini-figs">${plan.ex.map((id) => `<a class="mini-fig" href="#library/${id}"><svg data-fig="${id}"></svg><span>${esc(window.exerciseById(id).name)}</span></a>`).join('')}</div>`
            : `<p class="muted">Connect Whoop to get recovery-based suggestions. Meanwhile, walk into the <a href="#gym">gym</a> and pick a station.</p>
            <div class="mini-figs">${['back-squat', 'push-up', 'kb-swing'].map((id) => `<a class="mini-fig" href="#library/${id}"><svg data-fig="${id}"></svg><span>${esc(window.exerciseById(id).name)}</span></a>`).join('')}</div>`}
        </section>
      </div>
      <div class="grid2">
        <section class="card"><h2>Calories · 14 days</h2>${chart(range(d, 14).map((x) => ({ x, y: totals(x).cal || null })), { type: 'bar', goal: g.cal, label: 'calories' })}</section>
        <section class="card"><h2>Recovery · 14 days</h2>${chart(range(d, 14).map((x) => ({ x, y: S.metric(x, 'recovery') })), { type: 'bar', min: 0, max: 100, unit: '%', colorFn: recoveryColor, label: 'recovery' })}</section>
        <section class="card"><h2>Steps · 14 days</h2>${chart(range(d, 14).map((x) => ({ x, y: S.metric(x, 'steps') })), { type: 'bar', goal: g.steps, label: 'steps', color: '#60a5fa' })}</section>
        <section class="card"><h2>Weight · 60 days</h2>${chart(range(d, 60).map((x) => ({ x, y: S.metric(x, 'weight') })), { label: 'weight', unit: ' ' + g.unit, fmt: (v) => v.toFixed(1), color: '#f472b6' })}</section>
      </div>
      <section class="card"><h2>Recent workouts</h2>${workoutList(S.s.workouts.slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6))}</section>`;
    $$('svg[data-fig]').forEach((s, i) => window.Figure.mount(s, s.dataset.fig, { offset: i * 200 }));
    const demo = $('#demo'); if (demo) demo.onclick = () => { loadDemo(); route(); };
  }

  function workoutList(list, withDelete) {
    if (!list.length) return '<p class="muted">No workouts yet.</p>';
    return `<ul class="wlist">${list.map((w) => `
      <li><details><summary><span class="w-date">${fmt(w.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
        <span class="w-name">${esc(w.name)}</span>${sourceBadge(w.source)}
        <span class="w-meta">${w.duration ? w.duration + ' min' : ''}${w.calories ? ' · ' + w.calories + ' kcal' : ''}${w.strain ? ' · strain ' + w.strain : ''}${w.exercises && w.exercises.length ? ' · ' + w.exercises.length + ' exercises' : ''}</span></summary>
        <div class="w-body">${(w.exercises || []).map((e) => `<div><b>${esc(e.name)}</b>: ${e.sets.map((s) => `${s.reps}×${s.weight || 'BW'}`).join(', ')}</div>`).join('') || ''}
        ${w.avgHR ? `<div class="muted">Avg HR ${Math.round(w.avgHR)} bpm</div>` : ''}${w.notes ? `<div class="muted">${esc(w.notes)}</div>` : ''}
        ${withDelete ? `<button class="btn small danger" data-del-w="${esc(w.id)}">Delete</button>` : ''}</div></details></li>`).join('')}</ul>`;
  }

  /* ---------------- Workouts ---------------- */
  const TEMPLATES = {
    'Push Day': ['bench-press', 'overhead-press', 'tricep-pushdown', 'push-up'],
    'Pull Day': ['deadlift', 'pull-up', 'barbell-row', 'bicep-curl'],
    'Leg Day': ['back-squat', 'lunge', 'goblet-squat', 'glute-bridge'],
    'Full Body': ['back-squat', 'bench-press', 'barbell-row', 'plank'],
    'Conditioning': ['kb-swing', 'jumping-jacks', 'treadmill-run']
  };
  let draft = null;
  const newDraft = () => ({ id: uid(), date: today(), name: '', duration: '', notes: '', exercises: [] });

  function workouts() {
    draft = draft || newDraft();
    const all = S.s.workouts.slice().sort((a, b) => b.date.localeCompare(a.date));
    const prs = {};
    S.s.workouts.forEach((w) => (w.exercises || []).forEach((e) => e.sets.forEach((s) => {
      const v = e1rm(+s.weight, +s.reps); if (v > (prs[e.name]?.v || 0)) prs[e.name] = { v, s, date: w.date };
    })));
    main.innerHTML = `
      <header class="page-head"><div><h1>Workouts</h1><p class="muted">Log lifts manually — Apple Health &amp; Whoop sessions import automatically.</p></div></header>
      <div class="grid2 wide-left">
        <section class="card"><h2>Log a workout</h2>
          <div class="row"><label>Date<input type="date" id="w-date" value="${draft.date}"></label>
            <label class="grow">Name<input id="w-name" placeholder="e.g. Push Day" value="${esc(draft.name)}"></label>
            <label>Minutes<input id="w-dur" type="number" min="0" value="${esc(draft.duration)}"></label></div>
          <div class="chips">Templates: ${Object.keys(TEMPLATES).map((k) => `<button class="chip" data-tpl="${k}">${k}</button>`).join('')}</div>
          <div id="w-ex">${draft.exercises.map((e, i) => `
            <div class="ex-block"><div class="ex-head"><b>${esc(e.name)}</b>
              ${e.id ? `<a href="#library/${e.id}" class="muted small">how-to</a>` : ''}<button class="x" data-rm-ex="${i}" aria-label="Remove">×</button></div>
              ${e.sets.map((s, j) => `<div class="set-row"><span class="muted">Set ${j + 1}</span>
                <input type="number" min="0" placeholder="reps" value="${esc(s.reps)}" data-set="${i}.${j}.reps" aria-label="reps">
                <span class="muted">×</span><input type="number" min="0" step="0.5" placeholder="${S.s.goals.unit}" value="${esc(s.weight)}" data-set="${i}.${j}.weight" aria-label="weight">
                <button class="x" data-rm-set="${i}.${j}" aria-label="Remove set">×</button></div>`).join('')}
              <button class="btn small" data-add-set="${i}">+ Set</button></div>`).join('')}</div>
          <div class="row"><select id="w-pick" class="grow"><option value="">+ Add exercise…</option>
            ${groupedOptions()}<option value="__custom">Custom exercise…</option></select></div>
          <label>Notes<textarea id="w-notes" rows="2">${esc(draft.notes)}</textarea></label>
          <div class="row end"><button class="btn" id="w-clear">Clear</button><button class="btn primary" id="w-save">Save workout</button></div>
        </section>
        <section class="card"><h2>Personal records</h2>
          ${Object.keys(prs).length ? `<table class="tbl"><tr><th>Exercise</th><th>Best set</th><th>Est. 1RM</th></tr>
            ${Object.entries(prs).sort((a, b) => b[1].v - a[1].v).map(([n, p]) => `<tr><td>${esc(n)}</td><td>${p.s.reps}×${p.s.weight}</td><td><b>${Math.round(p.v)}</b> ${S.s.goals.unit}</td></tr>`).join('')}</table>`
            : '<p class="muted">Log weighted sets to see PRs (Epley estimated 1-rep max).</p>'}
          <h2 class="mt">This week</h2>
          ${chart(range(today(), 7).map((x) => ({ x, y: S.s.workouts.filter((w) => w.date === x).reduce((a, w) => a + (w.duration || 0), 0) || null })), { type: 'bar', label: 'minutes', unit: ' min', color: '#a78bfa' })}
        </section>
      </div>
      <section class="card"><h2>History</h2>${workoutList(all, true)}</section>`;

    const sync = () => {
      draft.date = $('#w-date').value; draft.name = $('#w-name').value; draft.duration = $('#w-dur').value; draft.notes = $('#w-notes').value;
      $$('[data-set]').forEach((inp) => { const [i, j, k] = inp.dataset.set.split('.'); draft.exercises[i].sets[j][k] = inp.value; });
    };
    main.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.tpl) { sync(); draft.name = draft.name || b.dataset.tpl; TEMPLATES[b.dataset.tpl].forEach((id) => addEx(id)); workouts(); }
      else if (b.dataset.addSet) { sync(); const ex = draft.exercises[b.dataset.addSet]; const last = ex.sets[ex.sets.length - 1] || {}; ex.sets.push({ reps: last.reps || '', weight: last.weight || '' }); workouts(); }
      else if (b.dataset.rmEx) { sync(); draft.exercises.splice(+b.dataset.rmEx, 1); workouts(); }
      else if (b.dataset.rmSet) { sync(); const [i, j] = b.dataset.rmSet.split('.'); draft.exercises[i].sets.splice(j, 1); workouts(); }
      else if (b.dataset.delW) { if (confirm('Delete this workout?')) { S.remove('workouts', b.dataset.delW); workouts(); } }
      else if (b.id === 'w-clear') { draft = newDraft(); workouts(); }
      else if (b.id === 'w-save') {
        sync();
        if (!draft.exercises.length && !draft.duration) return toast('Add an exercise or a duration first', true);
        const w = { id: draft.id, date: draft.date, name: draft.name || 'Workout', source: 'Manual', duration: +draft.duration || null, notes: draft.notes,
          exercises: draft.exercises.map((e) => ({ ...e, sets: e.sets.filter((s) => s.reps !== '' || s.weight !== '').map((s) => ({ reps: +s.reps || 0, weight: +s.weight || 0 })) })).filter((e) => e.sets.length) };
        S.upsert('workouts', w); S.save(); draft = newDraft(); toast('Workout saved 💪'); workouts();
      }
    };
    $('#w-pick').onchange = (e) => {
      sync();
      const v = e.target.value; if (!v) return;
      if (v === '__custom') { const n = prompt('Exercise name'); if (n) draft.exercises.push({ id: null, name: n, sets: [{ reps: '', weight: '' }] }); }
      else addEx(v);
      workouts();
    };
    function addEx(id) { const ex = window.exerciseById(id); draft.exercises.push({ id, name: ex.name, sets: [{ reps: '', weight: '' }] }); }
  }
  function groupedOptions() {
    const groups = {};
    window.EXERCISES.forEach((e) => (groups[e.muscle] = groups[e.muscle] || []).push(e));
    return Object.entries(groups).map(([m, list]) => `<optgroup label="${esc(m)}">${list.map((e) => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</optgroup>`).join('');
  }

  /* ---------------- Nutrition ---------------- */
  function nutrition() {
    const d = navDate, t = totals(d), g = S.s.goals, list = mealsOn(d);
    const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks', 'Synced'];
    const custom = S.s.meta.customFoods || [];
    main.innerHTML = `
      <header class="page-head"><div><h1>Nutrition</h1><p class="muted">Quick-add from the food list, save meals, or sync totals from Apple Health (e.g. from MyFitnessPal / Cronometer).</p></div></header>
      <div class="date-nav"><button class="btn small" id="n-prev" aria-label="Previous day">‹</button><input type="date" id="n-date" value="${d}"><button class="btn small" id="n-next" aria-label="Next day">›</button>${d !== today() ? '<button class="btn small" id="n-today">Today</button>' : ''}</div>
      <div class="grid2 wide-left">
        <section class="card"><h2>Add food</h2>
          <div class="row"><input id="f-search" class="grow" placeholder="Search foods (chicken, rice, banana…)" autocomplete="off">
            <select id="f-meal">${MEALS.slice(0, 4).map((m) => `<option ${defaultMeal() === m ? 'selected' : ''}>${m}</option>`).join('')}</select></div>
          <div id="f-results" class="results"></div>
          <details class="mt"><summary>Custom entry</summary>
            <div class="row"><input id="c-name" class="grow" placeholder="Food name"><input id="c-cal" type="number" placeholder="kcal"><input id="c-p" type="number" placeholder="P g"><input id="c-c" type="number" placeholder="C g"><input id="c-f" type="number" placeholder="F g"></div>
            <div class="row end"><label class="inline"><input type="checkbox" id="c-save"> Save to my foods</label><button class="btn primary" id="c-add">Add</button></div></details>
          <div class="row mt"><button class="btn small" id="n-copy">Copy yesterday</button><button class="btn small" id="n-savemeal">Save day as meal</button>
            ${S.s.savedMeals.map((m) => `<button class="chip" data-saved="${m.id}" title="Add ${esc(m.name)}">+ ${esc(m.name)}</button>`).join('')}</div>
        </section>
        <section class="card"><h2>${d === today() ? 'Today' : fmt(d, { weekday: 'long', month: 'short', day: 'numeric' })}</h2>
          ${bar('Calories', t.cal, g.cal, '', 'cal')}${bar('Protein', t.p, g.p, 'g', 'p')}${bar('Carbs', t.c, g.c, 'g', 'c')}${bar('Fat', t.f, g.f, 'g', 'f')}
          <p class="muted small">${t.cal <= g.cal ? Math.round(g.cal - t.cal) + ' kcal remaining' : Math.round(t.cal - g.cal) + ' kcal over'} · ${Math.max(0, Math.round(g.p - t.p))} g protein to go</p></section>
      </div>
      <section class="card"><h2>Food log</h2>
        ${list.length ? MEALS.filter((m) => list.some((x) => x.meal === m)).map((m) => `<h3>${m} <span class="muted small">${Math.round(list.filter((x) => x.meal === m).reduce((a, x) => a + (+x.cal || 0), 0))} kcal</span></h3>
          <ul class="flist">${list.filter((x) => x.meal === m).map((x) => `<li><span class="grow">${esc(x.name)} ${x.qty && x.qty !== 1 ? `<span class="muted">×${x.qty}</span>` : ''}${x.source ? sourceBadge(x.source) : ''}</span>
            <span class="muted small">P${Math.round(x.p)} C${Math.round(x.c)} F${Math.round(x.f)}</span><b>${Math.round(x.cal)}</b><button class="x" data-del-m="${esc(x.id)}" aria-label="Delete">×</button></li>`).join('')}</ul>`).join('')
        : '<p class="muted">Nothing logged for this day.</p>'}</section>
      <section class="card"><h2>Protein · 14 days</h2>${chart(range(d, 14).map((x) => ({ x, y: totals(x).p || null })), { type: 'bar', goal: g.p, unit: ' g', label: 'protein', color: '#f97316' })}</section>`;

    const foods = window.FOODS.map((f) => ({ name: f[0], serving: f[1], cal: f[2], p: f[3], c: f[4], f: f[5] })).concat(custom);
    const show = (q) => {
      q = q.trim().toLowerCase();
      const hits = (q ? foods.filter((f) => f.name.toLowerCase().includes(q)) : custom.concat(foods.slice(0, 8))).slice(0, 10);
      $('#f-results').innerHTML = hits.map((f, i) => `<div class="result"><div class="grow"><b>${esc(f.name)}</b> <span class="muted small">${esc(f.serving || '1 serving')} · ${f.cal} kcal · P${f.p} C${f.c} F${f.f}</span></div>
        <input type="number" value="1" min="0.25" step="0.25" class="qty" aria-label="servings"><button class="btn small primary" data-food="${esc(f.name)}">Add</button></div>`).join('') || '<p class="muted small">No match — use a custom entry.</p>';
    };
    show('');
    $('#f-search').oninput = (e) => show(e.target.value);
    const setDate = (x) => { navDate = x; nutrition(); };
    $('#n-prev').onclick = () => setDate(addDays(d, -1));
    $('#n-next').onclick = () => setDate(addDays(d, 1));
    $('#n-date').onchange = (e) => e.target.value && setDate(e.target.value);
    if ($('#n-today')) $('#n-today').onclick = () => setDate(today());
    main.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.food) {
        const f = foods.find((x) => x.name === b.dataset.food), q = +b.parentElement.querySelector('.qty').value || 1;
        S.upsert('meals', { id: uid(), date: d, meal: $('#f-meal').value, name: f.name, qty: q, cal: f.cal * q, p: f.p * q, c: f.c * q, f: f.f * q });
        S.save(); toast(`Added ${f.name}`); nutrition();
      } else if (b.dataset.delM) { S.remove('meals', b.dataset.delM); nutrition(); }
      else if (b.id === 'c-add') {
        const it = { name: $('#c-name').value.trim(), cal: +$('#c-cal').value || 0, p: +$('#c-p').value || 0, c: +$('#c-c').value || 0, f: +$('#c-f').value || 0 };
        if (!it.name) return toast('Give it a name', true);
        if ($('#c-save').checked) { S.s.meta.customFoods = custom.concat({ ...it, serving: '1 serving' }); }
        S.upsert('meals', { id: uid(), date: d, meal: $('#f-meal').value, qty: 1, ...it }); S.save(); nutrition();
      } else if (b.id === 'n-copy') {
        const y = mealsOn(addDays(d, -1)).filter((m) => m.source !== 'Apple Health');
        if (!y.length) return toast('Nothing logged yesterday', true);
        y.forEach((m) => S.upsert('meals', { ...m, id: uid(), date: d })); S.save(); toast(`Copied ${y.length} items`); nutrition();
      } else if (b.id === 'n-savemeal') {
        const items = list.filter((m) => m.source !== 'Apple Health'); if (!items.length) return toast('Log some food first', true);
        const name = prompt('Name this meal', 'My usual'); if (!name) return;
        S.s.savedMeals.push({ id: uid(), name, items: items.map(({ id, date, ...r }) => r) }); S.save(); nutrition();
      } else if (b.dataset.saved) {
        const m = S.s.savedMeals.find((x) => x.id === b.dataset.saved);
        m.items.forEach((it) => S.upsert('meals', { ...it, id: uid(), date: d })); S.save(); toast(`Added ${m.name}`); nutrition();
      }
    };
  }
  function defaultMeal() { const h = new Date().getHours(); return h < 11 ? 'Breakfast' : h < 15 ? 'Lunch' : h < 21 ? 'Dinner' : 'Snacks'; }

  /* ---------------- Health ---------------- */
  function health() {
    const w = S.s.whoop, d = today(), connected = !!w.refresh || (w.access && Date.now() < w.expires);
    const m = S.s.meta;
    main.innerHTML = `
      <header class="page-head"><div><h1>Health data</h1><p class="muted">Everything stays in this browser. Imports merge — re-import any time without duplicates.</p></div></header>
      <div class="grid2">
        <section class="card"><h2> Apple Health</h2>
          <ol class="steps"><li>On iPhone: <b>Health</b> → your profile picture → <b>Export All Health Data</b>.</li>
            <li>AirDrop / save <code>export.zip</code> to this device.</li><li>Choose it below (zip or the <code>export.xml</code> inside).</li></ol>
          <p class="muted small">Imports workouts, steps, active calories, resting HR, HRV, sleep, weight, and nutrition totals logged by apps like MyFitnessPal.</p>
          <div class="row"><select id="ah-range"><option value="90">Last 90 days</option><option value="365" selected>Last year</option><option value="1825">Last 5 years</option></select>
            <label class="btn primary file">Choose export…<input type="file" id="ah-file" accept=".zip,.xml" hidden></label></div>
          <div id="ah-status" class="status">${m.appleLastImport ? 'Last import: ' + new Date(m.appleLastImport).toLocaleString() : ''}</div>
        </section>
        <section class="card"><h2>⌚ Whoop</h2>
          <h3>Live sync (Whoop API)</h3>
          <p class="muted small">Needs a tiny proxy you deploy once (free Cloudflare Worker) to keep your Whoop app secret safe — see <code>fitness/integrations/README.md</code>.</p>
          <div class="row"><input id="wh-proxy" class="grow" placeholder="https://whoop-proxy.yourname.workers.dev" value="${esc(w.proxy)}"><button class="btn" id="wh-save">Save</button></div>
          <div class="row">${connected ? `<button class="btn primary" id="wh-sync">Sync last 30 days</button><button class="btn" id="wh-dis">Disconnect</button>` : `<button class="btn primary" id="wh-conn" ${w.proxy ? '' : 'disabled'}>Connect Whoop</button>`}</div>
          <div id="wh-status" class="status">${connected ? '✅ Connected' : 'Not connected'}${w.lastSync ? ' · last sync ' + new Date(w.lastSync).toLocaleString() : ''}</div>
          <h3 class="mt">Or import CSV export</h3>
          <p class="muted small">Whoop app → Profile → App Settings → <b>Data Export</b>. Unzip, then choose <code>physiological_cycles.csv</code>, <code>sleeps.csv</code> and <code>workouts.csv</code> together.</p>
          <label class="btn file">Choose CSV files…<input type="file" id="wh-csv" accept=".csv" multiple hidden></label>
          <div id="whc-status" class="status">${m.whoopCsvImport ? 'Last CSV import: ' + new Date(m.whoopCsvImport).toLocaleString() : ''}</div>
        </section>
      </div>
      <section class="card"><h2>Manual check-in</h2>
        <div class="row"><label>Date<input type="date" id="h-date" value="${d}"></label>
          <label>Weight (${S.s.goals.unit})<input type="number" step="0.1" id="h-weight"></label><label>Sleep (h)<input type="number" step="0.1" id="h-sleep"></label>
          <label>Resting HR<input type="number" id="h-rhr"></label><label>Steps<input type="number" id="h-steps"></label><button class="btn primary" id="h-save">Save</button></div></section>
      <div class="grid2">
        <section class="card"><h2>HRV · 30 days</h2>${chart(range(d, 30).map((x) => ({ x, y: S.metric(x, 'hrv') })), { label: 'HRV', unit: ' ms', color: '#34d399' })}</section>
        <section class="card"><h2>Resting heart rate · 30 days</h2>${chart(range(d, 30).map((x) => ({ x, y: S.metric(x, 'rhr') })), { label: 'resting HR', unit: ' bpm', color: '#f87171' })}</section>
        <section class="card"><h2>Sleep · 30 days</h2>${chart(range(d, 30).map((x) => ({ x, y: S.metric(x, 'sleep') })), { type: 'bar', goal: 8, label: 'sleep', unit: ' h', fmt: (v) => v.toFixed(1), color: '#818cf8' })}</section>
        <section class="card"><h2>Day strain · 30 days</h2>${chart(range(d, 30).map((x) => ({ x, y: S.metric(x, 'strain') })), { type: 'bar', min: 0, max: 21, label: 'strain', fmt: (v) => v.toFixed(1), color: '#38bdf8' })}</section>
      </div>`;

    $('#ah-file').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      const st = $('#ah-status'); st.textContent = 'Reading ' + f.name + '…';
      try {
        const r = await window.Importers.importAppleHealth(f, { sinceDays: +$('#ah-range').value, onProgress: (p) => { st.textContent = `Importing… ${Math.round(p * 100)}%`; } });
        toast(`Apple Health: ${r.days} days, ${r.workouts} workouts`); health();
      } catch (err) { st.textContent = '⚠️ ' + err.message; }
    };
    $('#wh-csv').onchange = async (e) => {
      try { const r = await window.Importers.importWhoopCSV(Array.from(e.target.files)); toast(`Whoop: ${r.days} days, ${r.sleeps} sleeps, ${r.workouts} workouts`); health(); }
      catch (err) { $('#whc-status').textContent = '⚠️ ' + err.message; }
    };
    $('#wh-save').onclick = () => { w.proxy = $('#wh-proxy').value.trim(); S.save(); toast('Saved'); health(); };
    if ($('#wh-conn')) $('#wh-conn').onclick = () => { try { window.Importers.Whoop.connect(); } catch (err) { toast(err.message, true); } };
    if ($('#wh-dis')) $('#wh-dis').onclick = () => { window.Importers.Whoop.disconnect(); health(); };
    if ($('#wh-sync')) $('#wh-sync').onclick = async () => {
      $('#wh-status').textContent = 'Syncing…';
      try { const r = await window.Importers.Whoop.sync(30); toast(`Whoop synced: ${r.recoveries} recoveries, ${r.workouts} workouts`); health(); }
      catch (err) { $('#wh-status').textContent = '⚠️ ' + err.message; }
    };
    $('#h-save').onclick = () => {
      const date = $('#h-date').value, v = (id) => ($(id).value === '' ? null : +$(id).value);
      S.mergeDay(date, { weight: v('#h-weight'), sleep: v('#h-sleep'), rhr: v('#h-rhr'), steps: v('#h-steps') }); S.save(); toast('Saved'); health();
    };
  }

  /* ---------------- Exercise library ---------------- */
  function library(focus) {
    const F = window.Figure, stationOf = (e) => window.STATIONS.find((s) => s.id === e.station);
    const diff = (e) => `<span class="diff ${esc((e.difficulty || '').toLowerCase())}">${esc(e.difficulty || '')}</span>`;
    const focusEx = focus && window.exerciseById(focus);
    if (focusEx) return exerciseDetail(focusEx);
    const cats = window.EXERCISE_CATEGORIES || [...new Set(window.EXERCISES.map((e) => e.muscle))];
    const order = (e) => { const i = cats.indexOf(e.muscle); return i < 0 ? 99 : i; };
    const all = window.EXERCISES.slice().sort((a, b) => order(a) - order(b));
    const muscles = ['All', ...cats.filter((c) => all.some((e) => e.muscle === c))];
    let filter = 'All', q = '';
    main.innerHTML = `
      <header class="page-head"><div><h1>Exercise library</h1><p class="muted">${all.length} exercises with animated demos, muscle maps, form cues and video tutorials. Tap one for the full guide.</p></div></header>
      <div class="row"><input id="lib-q" class="grow" placeholder="Search exercises, muscles or equipment"></div>
      <div class="chips" id="lib-chips">${muscles.map((m) => `<button class="chip ${m === 'All' ? 'on' : ''}" data-m="${esc(m)}">${esc(m)}</button>`).join('')}</div>
      <div class="lib-grid" id="lib"></div>`;
    const hay = (e) => [e.name, e.muscle, e.equipment, ...(e.primary || []), ...(e.secondary || [])].join(' ').toLowerCase();
    const draw = () => {
      const list = all.filter((e) => (filter === 'All' || e.muscle === filter) && hay(e).includes(q));
      $('#lib').innerHTML = list.map((e) => `
        <article class="card ex-card" id="ex-${e.id}">
          <div class="ex-figs"><a href="#library/${e.id}" aria-label="${esc(e.name)} details"><svg class="figure" data-fig="${e.id}"></svg></a>${F.muscleMap(e, { small: true, labels: false })}</div>
          <div><h2><a href="#library/${e.id}">${esc(e.name)}</a></h2><p class="muted small">${esc(e.muscle)} · ${esc(e.equipment)} · <a href="#gym/${e.station}">${esc(stationOf(e).name)}</a> ${diff(e)}</p>
          <ul class="cues">${e.cues.slice(0, 3).map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
          <div class="ex-actions"><a class="btn" href="#library/${e.id}">Demo & guide</a><a class="btn yt" href="${e.video}" target="_blank" rel="noopener">▶ YouTube</a></div></div></article>`).join('') || '<p class="muted">No exercises match.</p>';
      $$('#lib svg[data-fig]').forEach((s, i) => F.mount(s, s.dataset.fig, { offset: i * 150 }));
    };
    draw();
    $('#lib-q').oninput = (e) => { q = e.target.value.toLowerCase(); draw(); };
    $('#lib-chips').onclick = (e) => { const b = e.target.closest('[data-m]'); if (!b) return; filter = b.dataset.m; $$('#lib-chips .chip').forEach((c) => c.classList.toggle('on', c === b)); draw(); };

    function exerciseDetail(e) {
      const st = stationOf(e), name = (k) => esc(F.muscleName(k));
      const alts = (e.alternatives || []).map((id) => window.exerciseById(id)).filter(Boolean);
      main.innerHTML = `
        <div class="ex-detail">
          <div class="crumbs"><a href="#library">← Exercise library</a></div>
          <header class="ex-head"><h1>${esc(e.name)}</h1>
            <div class="ex-meta">${diff(e)}<span class="badge">${esc(e.muscle)}</span><span class="badge">${esc(e.equipment)}</span><a class="badge" href="#gym/${e.station}">${st.icon} ${esc(st.name)}</a></div></header>
          <div class="ex-grid">
            <section class="card"><div id="ex-player"></div>
              <div class="fact-row"><a class="btn yt" href="${e.video}" target="_blank" rel="noopener">▶ Watch on YouTube</a><a class="btn" href="#gym/${e.station}">Train it at the ${esc(st.name)}</a></div></section>
            <div class="ex-side">
              <section class="card"><h2>Muscles worked</h2><div class="mm-wrap">${F.muscleMap(e)}
                <div><b class="small">Primary</b><ul class="muscle-legend">${(e.primary || []).map((k) => `<li>${name(k)}</li>`).join('')}</ul>
                ${(e.secondary || []).length ? `<b class="small mt" style="display:block">Secondary</b><ul class="muscle-legend">${e.secondary.map((k) => `<li class="s">${name(k)}</li>`).join('')}</ul>` : ''}</div></div></section>
              <section class="card"><h2>Form cues</h2><ul class="cues">${e.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul></section>
              <section class="card"><h2>Common mistakes</h2><ul class="mistakes">${(e.mistakes || []).map((c) => `<li>${esc(c)}</li>`).join('')}</ul></section>
            </div>
          </div>
          ${alts.length ? `<section class="card mt"><h2>Alternatives</h2><div class="alt-list">${alts.map((a) => `<a href="#library/${a.id}"><svg class="figure" data-fig="${a.id}"></svg><span>${esc(a.name)}</span></a>`).join('')}</div></section>` : ''}
        </div>`;
      F.player($('#ex-player'), e.id);
      $$('.alt-list svg[data-fig]').forEach((s, i) => F.mount(s, s.dataset.fig, { offset: i * 300 }));
      window.scrollTo(0, 0);
    }
  }

  /* ---------------- Gym ---------------- */
  function gym(stationId) {
    main.innerHTML = `
      <header class="page-head"><div><h1>The Gym</h1><p class="muted">Walk with <kbd>WASD</kbd>/<kbd>↑↓←→</kbd> or tap the floor. Walk up to a station and press <kbd>E</kbd> (or tap it) to train.</p></div></header>
      <div class="gym-wrap"><div id="gym-floor" class="card gym-floor"></div><aside id="gym-panel" class="card gym-panel"><p class="muted">Pick a station to see exercises, demos and log your sets. Today's sets go into a “Gym Session” workout.</p>${gymSessionSummary()}</aside></div>`;
    window.Gym.render($('#gym-floor'), openStation);
    if (stationId) openStation(stationId);
  }
  const sessionId = () => 'gym-' + today();
  function gymSessionSummary() {
    const w = S.s.workouts.find((x) => x.id === sessionId());
    if (!w || !w.exercises.length) return '';
    return `<h3 class="mt">Today's session</h3>${w.exercises.map((e) => `<div class="small"><b>${esc(e.name)}</b>: ${e.sets.map((s) => `${s.reps}×${s.weight || 'BW'}`).join(', ')}</div>`).join('')}`;
  }
  function openStation(id, exId) {
    const st = window.STATIONS.find((s) => s.id === id);
    const list = window.EXERCISES.filter((e) => e.station === id);
    const ex = window.exerciseById(exId) || window.exerciseById(st.demo) || list[0];
    const w = S.s.workouts.find((x) => x.id === sessionId());
    const done = w ? (w.exercises.find((e) => e.id === ex.id) || { sets: [] }).sets : [];
    const panel = $('#gym-panel');
    panel.innerHTML = `
      <div class="panel-head"><h2>${st.icon} ${esc(st.name)}</h2><button class="x" id="p-close" aria-label="Close">×</button></div>
      <div class="chips">${list.map((e) => `<button class="chip ${e.id === ex.id ? 'on' : ''}" data-ex="${e.id}">${esc(e.name)}</button>`).join('')}</div>
      <div id="p-fig"></div>
      <div class="mm-inline">${window.Figure.muscleMap(ex, { small: true, labels: false })}<div class="small"><b>${(ex.primary || []).map((k) => esc(window.Figure.muscleName(k))).join(', ')}</b>${(ex.secondary || []).length ? `<br><span class="muted">${ex.secondary.map((k) => esc(window.Figure.muscleName(k))).join(', ')}</span>` : ''}<br><a href="#library/${ex.id}">Full guide & common mistakes →</a></div></div>
      <ul class="cues">${ex.cues.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
      <a class="btn yt" href="${ex.video}" target="_blank" rel="noopener">▶ Watch ${esc(ex.name)} on YouTube</a>
      <h3 class="mt">Log a set</h3>
      <div class="row"><input type="number" id="p-reps" placeholder="reps" min="0" value="${done.length ? done[done.length - 1].reps : ''}"><span class="muted">×</span>
        <input type="number" id="p-wt" placeholder="${S.s.goals.unit}" min="0" step="0.5" value="${done.length ? done[done.length - 1].weight : ''}"><button class="btn primary" id="p-log">Log set</button></div>
      ${done.length ? `<p class="small">Today: ${done.map((s, i) => `<span class="set-pill">${i + 1}: ${s.reps}×${s.weight || 'BW'}</span>`).join(' ')}</p>` : ''}
      ${gymSessionSummary()}`;
    window.Figure.player($('#p-fig'), ex.id, { compact: true });
    panel.onclick = (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.ex) openStation(id, b.dataset.ex);
      else if (b.id === 'p-close') { panel.innerHTML = `<p class="muted">Pick a station to train.</p>${gymSessionSummary()}`; }
      else if (b.id === 'p-log') {
        const reps = +$('#p-reps').value, wt = +$('#p-wt').value || 0;
        if (!reps) return toast('Enter reps', true);
        let sess = S.s.workouts.find((x) => x.id === sessionId());
        if (!sess) { sess = { id: sessionId(), date: today(), name: 'Gym Session', source: 'Manual', duration: null, exercises: [] }; S.s.workouts.push(sess); }
        let e2 = sess.exercises.find((x) => x.id === ex.id);
        if (!e2) { e2 = { id: ex.id, name: ex.name, sets: [] }; sess.exercises.push(e2); }
        e2.sets.push({ reps, weight: wt }); S.save(); toast(`Set ${e2.sets.length} logged`); openStation(id, ex.id);
      }
    };
    if (window.matchMedia('(max-width: 900px)').matches) panel.scrollIntoView({ behavior: 'smooth' });
  }

  /* ---------------- Settings ---------------- */
  function settings() {
    const g = S.s.goals;
    main.innerHTML = `
      <header class="page-head"><div><h1>Settings</h1></div></header>
      <section class="card"><h2>Goals</h2>
        <div class="row wrap">
          <label>Calories<input type="number" id="g-cal" value="${g.cal}"></label><label>Protein g<input type="number" id="g-p" value="${g.p}"></label>
          <label>Carbs g<input type="number" id="g-c" value="${g.c}"></label><label>Fat g<input type="number" id="g-f" value="${g.f}"></label>
          <label>Workouts / week<input type="number" id="g-w" value="${g.workoutsPerWeek}"></label><label>Steps / day<input type="number" id="g-steps" value="${g.steps}"></label>
          <label>Units<select id="g-unit"><option ${g.unit === 'lb' ? 'selected' : ''}>lb</option><option ${g.unit === 'kg' ? 'selected' : ''}>kg</option></select></label></div>
        <div class="row end"><button class="btn primary" id="g-save">Save goals</button></div></section>
      <section class="card"><h2>Your data</h2>
        <p class="muted small">${S.s.workouts.length} workouts · ${S.s.meals.length} food entries · ${Object.keys(S.s.days).length} days of health metrics. Stored only in this browser — export backups to move between devices.</p>
        <div class="row wrap"><button class="btn" id="d-export">Export backup (JSON)</button><label class="btn file">Restore backup…<input type="file" id="d-import" accept=".json" hidden></label>
          <button class="btn" id="d-demo">Load sample data</button><button class="btn danger" id="d-reset">Erase everything</button></div></section>`;
    $('#g-save').onclick = () => {
      Object.assign(g, { cal: +$('#g-cal').value, p: +$('#g-p').value, c: +$('#g-c').value, f: +$('#g-f').value, workoutsPerWeek: +$('#g-w').value, steps: +$('#g-steps').value, unit: $('#g-unit').value });
      S.save(); toast('Goals saved');
    };
    $('#d-export').onclick = () => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([JSON.stringify(S.s, null, 1)], { type: 'application/json' }));
      a.download = 'fittrack-backup-' + today() + '.json'; a.click();
    };
    $('#d-import').onchange = async (e) => { try { S.replaceAll(JSON.parse(await e.target.files[0].text())); toast('Backup restored'); settings(); } catch (err) { toast('Invalid backup file', true); } };
    $('#d-demo').onclick = () => { loadDemo(); toast('Sample data loaded'); settings(); };
    $('#d-reset').onclick = () => { if (confirm('Erase all FitTrack data in this browser? This cannot be undone.')) { S.reset(); settings(); } };
  }

  function loadDemo() {
    const d = today();
    let seed = 7; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    for (let i = 59; i >= 0; i--) {
      const ds = addDays(d, -i);
      const rec = Math.round(30 + rnd() * 65);
      S.mergeDay(ds, { steps: Math.round(5000 + rnd() * 9000), activeCal: Math.round(350 + rnd() * 500), weight: round(186 - (59 - i) * 0.06 + (rnd() - 0.5) * 1.2, 1),
        recovery: rec, w_hrv: Math.round(45 + rec * 0.35 + rnd() * 8), w_rhr: Math.round(62 - rec * 0.1 + rnd() * 3), w_sleep: round(6 + rnd() * 2.4, 1), strain: round(8 + rnd() * 10, 1) });
      if (i < 14) {
        const pick = () => window.FOODS[Math.floor(rnd() * window.FOODS.length)];
        ['Breakfast', 'Lunch', 'Dinner', 'Snacks'].forEach((meal) => {
          for (let k = 0; k < 2; k++) { const f = pick(); const q = 1 + Math.round(rnd()); S.upsert('meals', { id: 'demo-' + ds + meal + k, date: ds, meal, name: f[0], qty: q, cal: f[2] * q, p: f[3] * q, c: f[4] * q, f: f[5] * q }); }
        });
        S.upsert('meals', { id: 'demo-' + ds + 'shake', date: ds, meal: 'Snacks', name: 'Whey protein', qty: 2, cal: 240, p: 48, c: 6, f: 3 });
      }
      if (i % 2 === 0) {
        const t = Object.keys(TEMPLATES)[(i / 2) % 4];
        S.upsert('workouts', { id: 'demo-w' + ds, date: ds, name: t, source: 'Manual', duration: 50 + Math.round(rnd() * 25),
          exercises: TEMPLATES[t].map((id) => ({ id, name: window.exerciseById(id).name, sets: [0, 1, 2].map(() => ({ reps: 5 + Math.round(rnd() * 5), weight: ['plank', 'push-up', 'glute-bridge', 'pull-up'].includes(id) ? 0 : 95 + Math.round(rnd() * 20) * 5 + (59 - i) })) })) });
      }
      if (i % 3 === 1) S.upsert('workouts', { id: 'demo-run' + ds, date: ds, name: 'Running', source: i % 2 ? 'Apple Health' : 'Whoop', duration: 25 + Math.round(rnd() * 20), calories: 250 + Math.round(rnd() * 200), strain: i % 2 ? null : round(9 + rnd() * 5, 1), avgHR: 140 + Math.round(rnd() * 20), exercises: [] });
    }
    S.save();
  }

  /* ---------------- Router / plug-in registry ----------------
     Feature modules (loaded after this file) can add or replace views:
       App.register('name', renderFn, { label, icon, order })   // renderFn(arg) draws into #view
     and reuse helpers from App.h. boot.js calls App.start(). */
  const NAV = [
    ['dashboard', 'Today', '📊', 10], ['workouts', 'Workouts', '🏋️', 20], ['nutrition', 'Food', '🥗', 30],
    ['health', 'Health', '❤️', 40], ['library', 'Exercises', '📚', 50], ['gym', 'Gym', '🏟️', 60], ['settings', 'Settings', '⚙️', 99]
  ];
  const VIEWS = { dashboard, workouts, nutrition, health, library, gym, settings };
  const navItems = {};
  NAV.forEach(([id, label, icon, order]) => { navItems[id] = { id, label, icon, order }; });
  function renderNav() {
    const nav = $('.nav');
    nav.innerHTML = '<div class="brand">Fit<span>Track</span></div>' + Object.values(navItems).sort((a, b) => a.order - b.order)
      .map((n) => `<a href="#${n.id}"><span>${n.icon}</span>${esc(n.label)}</a>`).join('');
  }
  function route() {
    const [name, arg] = (location.hash.slice(1) || 'dashboard').split('/');
    const view = VIEWS[name] ? name : 'dashboard';
    main.onclick = null; main.oninput = null; main.onchange = null;
    $$('.nav a').forEach((a) => a.classList.toggle('active', a.getAttribute('href') === '#' + view));
    window.dispatchEvent(new CustomEvent('app:leave'));
    VIEWS[view](arg);
    if (!arg) window.scrollTo(0, 0);
  }
  window.App = {
    register(name, fn, nav) { VIEWS[name] = fn; if (nav) navItems[name] = { id: name, order: 70, icon: '•', label: name, ...(navItems[name] || {}), ...nav }; },
    view: (name) => VIEWS[name],
    route,
    start() {
      renderNav();
      if (window.Importers.Whoop.captureTokens()) setTimeout(() => toast('Whoop connected — tap Sync'), 300);
      window.addEventListener('hashchange', route);
      route();
    },
    h: { $, $$, main, toast, bar, tile, totals, mealsOn, weekWorkouts, sourceBadge, workoutList, groupedOptions, loadDemo, TEMPLATES }
  };
})();
