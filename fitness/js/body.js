/* Body & nutrition module.
   - Replaces the 'nutrition' view (Food): local + Open Food Facts search, barcode scanning, recent/frequent/favorite foods,
     serving picker (servings / g / oz), edit + move entries, fiber/sugar/sodium, water, fasting timer, weekly insights.
   - Adds the 'body' view: weight log with smoothed trend + goal projection, measurements, progress photos (IndexedDB),
     and a TDEE / macro goals calculator that writes Store.s.goals. */
(function () {
  const S = window.Store, U2 = window.U, { esc, today, addDays, fmt, range, uid } = U2;
  const { chart } = window.Charts;
  const { $, $$, main, toast, bar, totals, mealsOn } = window.App.h;

  const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
  const ML_PER_OZ = 29.5735, CM_PER_IN = 2.54, G_PER_OZ = 28.3495;
  const OFF = 'https://world.openfoodfacts.org';
  const OFF_FIELDS = 'code,product_name,product_name_en,brands,serving_size,serving_quantity,nutriments';
  const r1 = (n) => Math.round(n * 10) / 10;
  const num = (v) => (v === '' || v == null || isNaN(+v) ? null : +v);
  const isLb = () => S.s.goals.unit !== 'kg';
  const kcalPerUnit = () => (isLb() ? 3500 : 7700);
  const sign = (n, d = 1) => (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n).toFixed(d);
  const dayObj = (d) => S.s.days[d] || {};

  function init() {
    const s = S.s;
    if (!Array.isArray(s.foodFavs)) s.foodFavs = [];
    if (!s.fasting || typeof s.fasting !== 'object') s.fasting = { active: null, history: [], preset: '16:8' };
    if (!Array.isArray(s.fasting.history)) s.fasting.history = [];
    if (!Array.isArray(s.measurements)) s.measurements = [];
    s.profile = Object.assign({ sex: 'male', age: 30, heightCm: 178, activity: 1.55, goal: 'cut', rate: isLb() ? 0.5 : 0.25, split: 'balanced' }, s.profile || {});
    if (!s.goals.water) s.goals.water = isLb() ? Math.round(80 * ML_PER_OZ) : 2500;
    if (!Array.isArray(s.meta.customFoods)) s.meta.customFoods = [];
  }

  /* ================= Food model =================
     Food: { name, brand, serving, grams (per serving), cal, p, c, f, fiber, sugar, sodium (mg), barcode, src } — nutrients per serving. */
  const FOOD_KEYS = ['name', 'brand', 'serving', 'grams', 'cal', 'p', 'c', 'f', 'fiber', 'sugar', 'sodium', 'barcode', 'src'];
  const baseOf = (f) => { const o = {}; FOOD_KEYS.forEach((k) => { if (f[k] != null && f[k] !== '') o[k] = f[k]; }); return o; };
  const keyOf = (f) => (f.barcode ? 'bc:' + f.barcode : 'n:' + String(f.name).toLowerCase() + '|' + String(f.brand || '').toLowerCase());
  let builtinCache = null;
  const builtins = () => builtinCache || (builtinCache = window.FOODS.map((a) => {
    const m = (window.FOOD_MICROS || {})[a[0]] || [];
    return { name: a[0], serving: a[1], cal: a[2], p: a[3], c: a[4], f: a[5], grams: a[6] ?? m[0], fiber: a[7] ?? m[1], sugar: a[8] ?? m[2], sodium: a[9] ?? m[3], src: 'builtin' };
  }));
  const customs = () => (S.s.meta.customFoods || []).map((f) => ({ serving: '1 serving', ...f, src: 'custom' }));
  function fromOFF(p) {
    const n = p.nutriments || {};
    let kcal = num(n['energy-kcal_100g']);
    if (kcal == null && num(n.energy_100g) != null) kcal = n.energy_100g / 4.184;
    const name = (p.product_name || p.product_name_en || '').trim();
    if (kcal == null || !name) return null;
    const sq = num(p.serving_quantity), grams = sq > 0 ? sq : 100, k = grams / 100;
    const per = (key, mul = 1) => (num(n[key]) == null ? null : r1(num(n[key]) * k * mul));
    return {
      name, brand: String(p.brands || '').split(',')[0].trim(), serving: sq > 0 ? (p.serving_size || sq + ' g') : '100 g', grams,
      cal: Math.round(kcal * k), p: per('proteins_100g') || 0, c: per('carbohydrates_100g') || 0, f: per('fat_100g') || 0,
      fiber: per('fiber_100g'), sugar: per('sugars_100g'), sodium: num(n.sodium_100g) == null ? null : Math.round(n.sodium_100g * 1000 * k),
      barcode: p.code ? String(p.code) : undefined, src: 'off'
    };
  }
  function foodFromEntry(e) {
    if (e.base) return { ...e.base };
    const bi = !e.brand && builtins().find((f) => f.name === e.name); // legacy / sample entries: reuse built-in data
    if (bi) return { ...bi };
    const q = +e.qty || 1, d = (v) => (v == null || v === '' ? null : r1(+v / q));
    return { name: e.name, brand: e.brand, serving: e.serving || '1 serving', grams: e.grams ? e.grams / q : null, cal: d(e.cal) || 0, p: d(e.p) || 0, c: d(e.c) || 0, f: d(e.f) || 0,
      fiber: d(e.fiber), sugar: d(e.sugar), sodium: d(e.sodium), barcode: e.barcode, src: 'log' };
  }
  const amountOf = (e) => (e.amount != null ? { amount: +e.amount, unit: e.unit || 'serving' } : { amount: +e.qty || 1, unit: 'serving' });
  const multOf = (f, amount, unit) => (unit === 'g' && f.grams ? amount / f.grams : unit === 'oz' && f.grams ? (amount * G_PER_OZ) / f.grams : amount);
  function entryFrom(food, amount, unit, meal, date, id) {
    const m = multOf(food, amount, unit), sc = (v) => (v == null ? null : r1(v * m));
    const e = { id: id || uid(), date, meal, name: food.name, qty: Math.round(m * 100) / 100, cal: Math.round((+food.cal || 0) * m), p: sc(+food.p || 0), c: sc(+food.c || 0), f: sc(+food.f || 0),
      fiber: sc(food.fiber), sugar: sc(food.sugar), sodium: food.sodium == null ? null : Math.round(food.sodium * m), serving: food.serving, amount, unit, base: baseOf(food),
      grams: food.grams ? Math.round(food.grams * m) : null, brand: food.brand || null, barcode: food.barcode || null, source: food.src === 'off' ? 'Open Food Facts' : null };
    Object.keys(e).forEach((k) => e[k] == null && delete e[k]);
    return e;
  }
  const amountText = (e) => {
    const { amount, unit } = amountOf(e);
    if (unit === 'g') return Math.round(amount) + ' g';
    if (unit === 'oz') return r1(amount) + ' oz';
    const bi = !e.serving && !e.base && e.name && builtins().find((f) => f.name === e.name);
    const sv = e.serving || (e.base && e.base.serving) || (bi && bi.serving);
    return (amount === 1 ? '' : r1(amount) + ' × ') + (sv || 'serving');
  };
  const logged = () => S.s.meals.map((m, i) => [m, i]).filter(([m]) => m.name && m.source !== 'Apple Health');
  function recents() {
    const seen = new Set(), out = [];
    const list = logged().sort((a, b) => b[0].date.localeCompare(a[0].date) || b[1] - a[1]);
    for (const [e] of list) {
      const f = foodFromEntry(e), k = keyOf(f); if (seen.has(k)) continue;
      seen.add(k); f.last = amountOf(e); out.push(f); if (out.length >= 25) break;
    }
    return out;
  }
  function frequent() {
    const since = addDays(today(), -90), cnt = new Map();
    logged().sort((a, b) => a[0].date.localeCompare(b[0].date) || a[1] - b[1]).forEach(([e]) => {
      if (e.date < since) return;
      const f = foodFromEntry(e), k = keyOf(f), c = cnt.get(k) || { n: 0 };
      c.n++; c.f = f; f.last = amountOf(e); cnt.set(k, c);
    });
    return [...cnt.values()].sort((a, b) => b.n - a.n).slice(0, 25).map((x) => ({ ...x.f, count: x.n }));
  }
  const isFav = (f) => S.s.foodFavs.some((x) => keyOf(x) === keyOf(f));
  function toggleFav(f) {
    const k = keyOf(f), i = S.s.foodFavs.findIndex((x) => keyOf(x) === k);
    if (i >= 0) S.s.foodFavs.splice(i, 1); else S.s.foodFavs.unshift(baseOf(f));
    S.save(); return i < 0;
  }
  function searchLocal(q) {
    const toks = q.toLowerCase().split(/\s+/).filter(Boolean), seen = new Set(), out = [];
    [...S.s.foodFavs.map((f) => ({ ...f })), ...customs(), ...recents(), ...builtins()].forEach((f) => {
      const k = keyOf(f); if (seen.has(k)) return;
      const hay = (f.name + ' ' + (f.brand || '')).toLowerCase();
      if (toks.every((t) => hay.includes(t))) { seen.add(k); out.push(f); }
    });
    return out.slice(0, 30);
  }
  function dayMicros(d) {
    const list = mealsOn(d), o = { fiber: 0, sugar: 0, sodium: 0, known: 0, n: list.length };
    list.forEach((m) => { if (m.fiber != null || m.sugar != null || m.sodium != null) o.known++; o.fiber += +m.fiber || 0; o.sugar += +m.sugar || 0; o.sodium += +m.sodium || 0; });
    return o;
  }

  /* ================= Open Food Facts client ================= */
  async function offFetch(url) {
    if (navigator.onLine === false) throw new Error("You're offline");
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 12000);
    try {
      const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/json' } });
      if (!r.ok && r.status !== 404) throw new Error('Open Food Facts returned ' + r.status);
      return await r.json().catch(() => ({})); // 404 = unknown barcode ({status: 0})
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? 'Open Food Facts timed out' : /fetch|network|load/i.test(e.message) ? "Couldn't reach Open Food Facts" : e.message);
    } finally { clearTimeout(t); }
  }
  async function searchOFF(q) {
    const data = await offFetch(`${OFF}/cgi/search.pl?search_terms=${encodeURIComponent(q)}&search_simple=1&action=process&json=1&page_size=20&fields=${OFF_FIELDS}`);
    return (data.products || []).map(fromOFF).filter(Boolean);
  }
  async function barcodeOFF(code) {
    const data = await offFetch(`${OFF}/api/v2/product/${encodeURIComponent(code)}.json?fields=${OFF_FIELDS}`);
    return data && data.status === 1 && data.product ? fromOFF({ code, ...data.product }) : null;
  }

  /* ================= Bottom sheet (dialog) ================= */
  let dlg = null;
  const scan = { stream: null, timer: null };
  function sheet() {
    if (!dlg) {
      dlg = document.createElement('dialog'); dlg.className = 'fx-sheet';
      document.body.appendChild(dlg);
      dlg.addEventListener('click', (e) => { if (e.target === dlg) closeSheet(); });
      dlg.addEventListener('close', () => { stopScan(); dlg.innerHTML = ''; });
    }
    return dlg;
  }
  function openSheet(title, html) {
    stopScan();
    const d = sheet();
    d.innerHTML = `<div class="fx-sheet-in"><div class="fx-grip"></div><div class="fx-sheet-head"><div class="fx-sheet-title">${title}</div><button class="x fx-close" data-act="close" aria-label="Close">×</button></div>${html}</div>`;
    d.onclick = null; d.oninput = null; d.onchange = null; d.onkeydown = null;
    if (!d.open) d.showModal();
    return d;
  }
  const closeSheet = () => { if (dlg && dlg.open) dlg.close(); };
  const macroLine = (f) => `<span class="fx-m p">P ${r1(f.p)}</span><span class="fx-m c">C ${r1(f.c)}</span><span class="fx-m f">F ${r1(f.f)}</span>`;

  function openFood(food, entry) {
    const fav0 = isFav(food);
    let { amount, unit } = entry ? amountOf(entry) : food.last || { amount: 1, unit: 'serving' };
    if (unit !== 'serving' && !food.grams) { amount = 1; unit = 'serving'; }
    let meal = entry ? entry.meal : st.meal;
    const units = [['serving', 'serving' + (food.serving ? ' · ' + food.serving : '')]].concat(food.grams ? [['g', 'grams'], ['oz', 'ounces']] : []);
    const d = openSheet(`${esc(food.name)}${food.brand ? `<div class="muted small">${esc(food.brand)}</div>` : ''}`, `
      <div class="fx-sheet-meta muted small">1 serving = ${esc(food.serving || 'serving')}${food.grams && !new RegExp('^\\s*' + Math.round(food.grams) + '\\s*g', 'i').test(food.serving || '') ? ` (${Math.round(food.grams)} g)` : ''} · ${Math.round(food.cal)} kcal
        ${food.src === 'off' ? '<span class="badge">Open Food Facts</span>' : ''}${food.barcode ? `<span class="badge">▦ ${esc(food.barcode)}</span>` : ''}
        <button class="fx-star ${fav0 ? 'on' : ''}" data-act="fav" aria-pressed="${fav0}" aria-label="Favorite">${fav0 ? '★ Favorite' : '☆ Favorite'}</button></div>
      <div class="fx-amount"><button class="fx-step" data-step="-1" aria-label="Less">−</button>
        <input type="number" id="fs-amt" inputmode="decimal" min="0" step="any" value="${r1(amount)}" aria-label="Amount">
        <select id="fs-unit" aria-label="Unit">${units.map(([v, l]) => `<option value="${v}" ${v === unit ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
        <button class="fx-step" data-step="1" aria-label="More">+</button></div>
      <div class="chips fx-quick" id="fs-quick"></div>
      <div class="fx-label">Meal</div>
      <div class="fx-seg" id="fs-meals">${MEALS.concat(entry && !MEALS.includes(entry.meal) ? [entry.meal] : []).map((m) => `<button class="${m === meal ? 'on' : ''}" data-meal="${esc(m)}">${esc(m)}</button>`).join('')}</div>
      <div id="fs-nut" class="fx-nut"></div>
      <div class="fx-sheet-actions">${entry ? '<button class="btn danger" data-act="del">Delete</button>' : ''}<button class="btn primary grow" data-act="save" id="fs-save"></button></div>`);
    const amt = $('#fs-amt', d), sel = $('#fs-unit', d);
    const draw = () => {
      amount = num(amt.value) || 0; unit = sel.value;
      const e = entryFrom(food, amount, unit, meal, st.date), g = S.s.goals, kc = e.p * 4 + e.c * 4 + e.f * 9 || 1;
      $('#fs-nut', d).innerHTML = `
        <div class="fx-nut-top"><div><div class="fx-big">${e.cal}</div><div class="muted small">kcal · ${Math.round((e.cal / g.cal) * 100)}% of goal</div></div>
          <div class="fx-nut-macros">${macroLine(e)}</div></div>
        <div class="fx-stack"><i class="p" style="width:${(e.p * 400) / kc}%"></i><i class="c" style="width:${(e.c * 400) / kc}%"></i><i class="f" style="width:${(e.f * 900) / kc}%"></i></div>
        <div class="fx-micros">${[['Fiber', e.fiber, 'g'], ['Sugar', e.sugar, 'g'], ['Sodium', e.sodium, 'mg']].map(([l, v, u]) => `<span>${l} <b>${v == null ? '—' : Math.round(v) + ' ' + u}</b></span>`).join('')}${e.grams ? `<span>Weight <b>${e.grams} g</b></span>` : ''}</div>`;
      $('#fs-quick', d).innerHTML = (unit === 'serving' ? [0.5, 1, 1.5, 2, 3] : unit === 'g' ? [50, 100, 150, 200, 250] : [2, 4, 6, 8, 12])
        .map((v) => `<button class="chip ${v === amount ? 'on' : ''}" data-amt="${v}">${unit === 'serving' ? ({ 0.5: '½', 1.5: '1½' }[v] || v) : v + ' ' + unit}</button>`).join('');
      $('#fs-save', d).textContent = entry ? (meal !== entry.meal ? 'Move to ' + meal : 'Save changes') : 'Add to ' + meal;
    };
    draw();
    amt.oninput = draw;
    sel.onchange = () => { // keep the same quantity when switching units
      const m = multOf(food, amount, unit), nu = sel.value;
      amt.value = nu === 'serving' ? r1(m) : nu === 'g' ? Math.round(m * food.grams) : r1((m * food.grams) / G_PER_OZ);
      draw();
    };
    d.onclick = (ev) => {
      if (ev.target === d) return;
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.step) { const stp = unit === 'serving' ? 0.5 : unit === 'g' ? 10 : 1; amt.value = r1(Math.max(0, (num(amt.value) || 0) + stp * +b.dataset.step)); draw(); }
      else if (b.dataset.amt) { amt.value = b.dataset.amt; draw(); }
      else if (b.dataset.meal) { meal = b.dataset.meal; $$('#fs-meals button', d).forEach((x) => x.classList.toggle('on', x === b)); draw(); }
      else if (b.dataset.act === 'close') closeSheet();
      else if (b.dataset.act === 'fav') { const on = toggleFav(food); b.classList.toggle('on', on); b.textContent = on ? '★ Favorite' : '☆ Favorite'; b.setAttribute('aria-pressed', on); toast(on ? 'Added to favorites' : 'Removed from favorites'); refreshFood('add'); }
      else if (b.dataset.act === 'del') { S.remove('meals', entry.id); closeSheet(); toast('Entry deleted'); refreshFood(); }
      else if (b.dataset.act === 'save') {
        if (!(amount > 0)) return toast('Enter an amount', true);
        const e = entryFrom(food, amount, unit, meal, entry ? entry.date : st.date, entry && entry.id);
        if (entry) {
          if (entry.source && !e.source) e.source = entry.source;
          const i = S.s.meals.findIndex((x) => x.id === entry.id); S.s.meals[i] = e;
        } else S.s.meals.push(e);
        S.save(); closeSheet(); toast(entry ? 'Entry updated' : `Added ${food.name} to ${meal}`);
        if (!entry) st.meal = meal;
        refreshFood();
      }
    };
    if (!matchMedia('(pointer: coarse)').matches) amt.select();
  }

  function openCustom(prefill = {}) {
    const lb = (k, label, type = 'number', ph = '') => `<label>${label}<input id="cf-${k}" type="${type}" ${type === 'number' ? 'inputmode="decimal" step="any" min="0"' : ''} placeholder="${ph}" value="${esc(prefill[k] ?? '')}"></label>`;
    const d = openSheet('Create food', `
      <div class="fx-form">${lb('name', 'Name', 'text', 'e.g. Mom\'s lasagna')}${lb('brand', 'Brand (optional)', 'text')}
        <div class="fx-form2">${lb('serving', 'Serving', 'text', '1 cup')}${lb('grams', 'Grams / serving', 'number', 'optional')}</div>
        <div class="fx-form4">${lb('cal', 'Calories')}${lb('p', 'Protein g')}${lb('c', 'Carbs g')}${lb('f', 'Fat g')}</div>
        <div class="fx-form4">${lb('fiber', 'Fiber g')}${lb('sugar', 'Sugar g')}${lb('sodium', 'Sodium mg')}${lb('barcode', 'Barcode', 'text')}</div>
        <label class="inline"><input type="checkbox" id="cf-keep" checked> Save to My foods</label></div>
      <div class="fx-sheet-actions"><button class="btn primary grow" data-act="cfnext">Next: choose amount</button></div>`);
    d.onclick = (ev) => {
      if (ev.target === d) return;
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'close') return closeSheet();
      if (b.dataset.act !== 'cfnext') return;
      const v = (k) => $('#cf-' + k, d).value.trim();
      const f = { name: v('name'), brand: v('brand'), serving: v('serving') || '1 serving', grams: num(v('grams')), cal: num(v('cal')), p: num(v('p')) || 0, c: num(v('c')) || 0, f: num(v('f')) || 0,
        fiber: num(v('fiber')), sugar: num(v('sugar')), sodium: num(v('sodium')), barcode: v('barcode').replace(/\D/g, '') || null };
      if (!f.name) return toast('Give the food a name', true);
      if (f.cal == null) f.cal = Math.round(f.p * 4 + f.c * 4 + f.f * 9);
      const food = { ...baseOf(f), src: 'custom' };
      if ($('#cf-keep', d).checked) {
        const list = S.s.meta.customFoods.filter((x) => keyOf(x) !== keyOf(food));
        list.unshift(baseOf({ ...food, src: null })); S.s.meta.customFoods = list; S.save();
      }
      openFood(food);
    };
  }

  function openScanner() {
    const can = 'BarcodeDetector' in window && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    const d = openSheet('Scan barcode', `
      ${can ? '<div class="fx-cam"><video id="sc-video" playsinline muted></video><div class="fx-cam-frame"></div></div>'
        : '<div class="fx-cam-off">📷 Live scanning needs the BarcodeDetector API (Chrome on Android, ChromeOS or macOS). Type the digits under the barcode instead.</div>'}
      <div id="sc-status" class="status" role="status"></div>
      <div class="fx-search"><input id="sc-code" inputmode="numeric" autocomplete="off" placeholder="Barcode digits (UPC / EAN)" maxlength="14">
        <button class="btn primary" data-act="lookup">Look up</button></div>`);
    const status = (h) => { const s = $('#sc-status', d); if (s) s.innerHTML = h; };
    const go = () => lookup($('#sc-code', d).value, status);
    d.onclick = (ev) => {
      if (ev.target === d) return;
      const b = ev.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'close') closeSheet();
      else if (b.dataset.act === 'lookup') go();
      else if (b.dataset.act === 'custom-code') openCustom({ barcode: b.dataset.code });
    };
    $('#sc-code', d).onkeydown = (ev) => { if (ev.key === 'Enter') go(); };
    if (can) startScan(d, status); else $('#sc-code', d).focus();
  }
  async function startScan(d, status) {
    try {
      let formats = null;
      try { formats = await window.BarcodeDetector.getSupportedFormats(); } catch (e) { /* older impls */ }
      const want = ['ean_13', 'ean_8', 'upc_a', 'upc_e'].filter((f) => !formats || formats.includes(f));
      const det = want.length ? new window.BarcodeDetector({ formats: want }) : new window.BarcodeDetector();
      scan.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      const v = $('#sc-video', d);
      if (!v || !d.open) return stopScan();
      v.srcObject = scan.stream; await v.play();
      status('Point the camera at a barcode…');
      const tick = async () => {
        if (!scan.stream) return;
        try {
          const codes = await det.detect(v);
          if (codes && codes.length && codes[0].rawValue) {
            const code = codes[0].rawValue; stopScan();
            if (navigator.vibrate) navigator.vibrate(60);
            const inp = $('#sc-code', d); if (inp) inp.value = code;
            return lookup(code, status);
          }
        } catch (e) { /* frame not ready */ }
        scan.timer = setTimeout(tick, 250);
      };
      tick();
    } catch (e) {
      stopScan();
      const cam = $('.fx-cam', d); if (cam) cam.outerHTML = '<div class="fx-cam-off">📷 Camera unavailable — enter the barcode below.</div>';
      status('⚠️ ' + esc(e.message || 'Camera blocked'));
    }
  }
  function stopScan() {
    clearTimeout(scan.timer); scan.timer = null;
    if (scan.stream) scan.stream.getTracks().forEach((t) => t.stop());
    scan.stream = null;
  }
  async function lookup(raw, status) {
    const code = String(raw || '').replace(/\D/g, '');
    if (code.length < 6) return status('Enter the 8–14 digit barcode number.');
    const local = [...S.s.foodFavs, ...customs(), ...recents()].find((f) => f.barcode === code);
    if (local) return openFood(local);
    status(`<span class="fx-spin"></span> Looking up ${code} on Open Food Facts…`);
    try {
      const f = await barcodeOFF(code);
      if (!dlg || !dlg.open) return;
      if (f) return openFood(f);
      status(`No nutrition data for <b>${code}</b>. <button class="link" data-act="custom-code" data-code="${code}">Create it as a custom food</button>`);
    } catch (e) {
      status(`⚠️ ${esc(e.message)}. <button class="link" data-act="custom-code" data-code="${code}">Enter nutrition manually</button>`);
    }
  }

  /* ================= Food view ================= */
  const st = { date: today(), meal: null, tab: 'recent', q: '', online: null, list: [] };
  const defaultMeal = () => { const h = new Date().getHours(); return h < 11 ? 'Breakfast' : h < 15 ? 'Lunch' : h < 21 ? 'Dinner' : 'Snacks'; };
  const dayLabel = (d) => (d === today() ? 'Today' : d === addDays(today(), -1) ? 'Yesterday' : d === addDays(today(), 1) ? 'Tomorrow' : fmt(d, { weekday: 'short', month: 'short', day: 'numeric' }));
  let fastTimer = null;

  function foodView(arg) {
    init();
    if (arg && /^\d{4}-\d{2}-\d{2}$/.test(arg)) st.date = arg;
    st.meal = st.meal || defaultMeal();
    main.innerHTML = `<div class="fx">
      <header class="page-head"><div><h1>Food</h1><p class="muted">Search ${builtins().length} built-in foods or millions more on Open Food Facts, scan barcodes, track water and fasts.</p></div>
        <div class="head-actions"><a class="btn" href="#body/plan">🎯 Goals calculator</a></div></header>
      <div class="fx-datenav"><button class="btn fx-icon" data-act="prev" aria-label="Previous day">‹</button>
        <label class="fx-datebtn"><span id="fx-dlabel"></span><input type="date" id="fx-date" aria-label="Pick date"></label>
        <button class="btn fx-icon" data-act="next" aria-label="Next day">›</button><button class="btn small" data-act="today" id="fx-today">Today</button></div>
      <div class="fx-top"><section class="card" id="fx-sum"></section><section class="card" id="fx-add"></section></div>
      <section class="card" id="fx-log"></section>
      <div class="grid2"><section class="card" id="fx-water"></section><section class="card" id="fx-fast"></section></div>
      <div id="fx-ins"></div></div>`;
    renderAll();
    bindFood();
    clearInterval(fastTimer); fastTimer = setInterval(tickFast, 1000);
  }
  function renderAll() {
    $('#fx-dlabel').textContent = dayLabel(st.date); $('#fx-date').value = st.date;
    $('#fx-today').hidden = st.date === today();
    renderSummary(); renderAdd(); renderLog(); renderWater(); renderFast(); renderInsights();
  }
  function refreshFood(part) {
    if (!$('#fx-sum')) return;
    if (part === 'add') return renderResults();
    renderSummary(); renderResults(); renderLog(); renderInsights();
  }

  function ring(pct, size, stroke, cls, inner) {
    const r = (size - stroke) / 2, C = 2 * Math.PI * r;
    return `<div class="fx-ring" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="fx-ring-bg" stroke-width="${stroke}"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="fx-ring-fg ${cls || ''}" stroke-width="${stroke}" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - Math.min(1, pct))}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>
      <div class="fx-ring-in">${inner}</div></div>`;
  }
  function renderSummary() {
    const d = st.date, t = totals(d), g = S.s.goals, mi = dayMicros(d), left = g.cal - t.cal, over = left < 0;
    const fiberGoal = Math.round((g.cal / 1000) * 14);
    $('#fx-sum').innerHTML = `<h2>${esc(dayLabel(d))}</h2>
      <div class="fx-sumtop">${ring(t.cal / g.cal, 132, 12, over ? 'over' : '', `<b class="fx-big">${Math.abs(Math.round(left)).toLocaleString()}</b><span class="muted small">${over ? 'kcal over' : 'remaining'}</span>`)}
        <div class="fx-eq"><div><span class="muted">Goal</span><b>${g.cal.toLocaleString()}</b></div><div><span class="muted">Food</span><b>− ${Math.round(t.cal).toLocaleString()}</b></div>
          <div class="fx-eq-total"><span class="muted">${over ? 'Over' : 'Left'}</span><b style="color:${over ? 'var(--danger)' : 'var(--accent)'}">${Math.round(left).toLocaleString()}</b></div></div></div>
      ${bar('Protein', t.p, g.p, 'g', 'p')}${bar('Carbs', t.c, g.c, 'g', 'c')}${bar('Fat', t.f, g.f, 'g', 'f')}
      <div class="fx-microbar">
        <div><span class="muted">Fiber</span><b>${Math.round(mi.fiber)}</b><span class="muted">/ ${fiberGoal} g</span><div class="track"><div class="fill fx-fib" style="width:${Math.min(100, (mi.fiber / fiberGoal) * 100)}%"></div></div></div>
        <div><span class="muted">Sugar</span><b>${Math.round(mi.sugar)}</b><span class="muted">g</span><div class="track"><div class="fill fx-sug" style="width:${Math.min(100, (mi.sugar / 50) * 100)}%"></div></div></div>
        <div><span class="muted">Sodium</span><b>${Math.round(mi.sodium).toLocaleString()}</b><span class="muted">/ 2,300 mg</span><div class="track"><div class="fill fx-sod ${mi.sodium > 2300 ? 'hi' : ''}" style="width:${Math.min(100, (mi.sodium / 2300) * 100)}%"></div></div></div></div>
      ${mi.n && mi.known < mi.n ? `<p class="muted small">Micronutrients known for ${mi.known} of ${mi.n} items.</p>` : ''}`;
  }

  function renderAdd() {
    const tabs = [['recent', 'Recent'], ['frequent', 'Frequent'], ['favs', '★ Favorites'], ['mine', 'My foods'], ['all', 'All']];
    $('#fx-add').innerHTML = `<h2>Add food</h2>
      <div class="fx-seg" id="fx-meals">${MEALS.map((m) => `<button class="${m === st.meal ? 'on' : ''}" data-meal="${m}">${m}</button>`).join('')}</div>
      <div class="fx-search"><span class="fx-search-ic">🔍</span><input type="search" id="fx-q" placeholder="Search foods & brands" autocomplete="off" enterkeyhint="search" value="${esc(st.q)}" aria-label="Search foods">
        <button class="btn" data-act="scan" title="Scan a barcode">▦ <span class="fx-hide-sm">Scan</span></button></div>
      <div class="chips fx-tabs" id="fx-tabs" ${st.q ? 'hidden' : ''}>${tabs.map(([k, l]) => `<button class="chip ${st.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
      <div id="fx-results" class="fx-results"></div>
      <div class="fx-tools"><button class="btn small" data-act="custom">＋ Create food</button><button class="btn small" data-act="copy">⧉ Copy yesterday</button><button class="btn small" data-act="savemeal">💾 Save day as meal</button></div>
      <div class="chips" id="fx-saved"></div>`;
    renderResults();
  }
  function renderResults() {
    const box = $('#fx-results'); if (!box) return;
    const q = st.q.trim();
    let html = '', list = [];
    if (q) {
      list = searchLocal(q);
      html += list.length ? list.map((f, i) => row(f, i)).join('') : `<p class="muted small fx-pad">No built-in or saved match for “${esc(q)}”.</p>`;
      const on = st.online && st.online.q === q ? st.online : null;
      html += `<div class="fx-online-head">🌐 Open Food Facts</div>`;
      if (!on) html += `<button class="btn fx-online-btn" data-act="online">Search Open Food Facts for “${esc(q)}”</button>`;
      else if (on.status === 'loading') html += `<p class="muted small fx-pad"><span class="fx-spin"></span> Searching…</p>`;
      else if (on.status === 'error') html += `<p class="fx-err">⚠️ ${esc(on.msg)}. Built-in results still work — or <button class="link" data-act="custom">create the food</button>. <button class="link" data-act="online">Retry</button></p>`;
      else if (!on.items.length) html += `<p class="muted small fx-pad">No online matches.</p>`;
      else { const base = list.length; html += on.items.map((f, i) => row(f, base + i)).join(''); list = list.concat(on.items); }
    } else {
      list = st.tab === 'recent' ? recents() : st.tab === 'frequent' ? frequent() : st.tab === 'favs' ? S.s.foodFavs.map((f) => ({ ...f })) : st.tab === 'mine' ? customs() : builtins();
      const empty = { recent: 'Foods you log will show up here.', frequent: 'Your most-logged foods (last 90 days) will show up here.', favs: 'Tap ☆ Favorite on any food to pin it here.', mine: 'Foods you create are saved here.', all: '' }[st.tab];
      html = list.length ? list.map((f, i) => row(f, i)).join('') : `<p class="muted small fx-pad">${empty}</p>`;
    }
    st.list = list;
    box.innerHTML = html;
    const sv = $('#fx-saved');
    if (sv) sv.innerHTML = S.s.savedMeals.length ? '<span>Saved meals:</span>' + S.s.savedMeals.map((m) => `<span class="fx-savedchip"><button class="chip" data-saved="${m.id}">＋ ${esc(m.name)}</button><button class="x" data-delsaved="${m.id}" aria-label="Delete saved meal">×</button></span>`).join('') : '';
  }
  function row(f, i) {
    const last = f.last ? multOf(f, f.last.amount, f.last.unit) : 1;
    const sv = f.last ? amountText({ ...f.last, serving: f.serving }) : f.serving || '1 serving';
    return `<div class="fx-item"><button class="fx-item-main" data-open="${i}">
        <span class="fx-item-name">${esc(f.name)}${f.brand ? ` <span class="muted">· ${esc(f.brand)}</span>` : ''}${isFav(f) ? ' <span class="fx-favdot">★</span>' : ''}</span>
        <span class="fx-item-sub">${esc(sv)}${f.count ? ` · ${f.count}× logged` : ''}${f.src === 'off' ? ' · OFF' : ''}</span></button>
      <span class="fx-item-cal">${Math.round(f.cal * last)}<small>kcal</small></span>
      <button class="fx-plus" data-quick="${i}" aria-label="Quick add ${esc(f.name)}">＋</button></div>`;
  }
  function renderLog() {
    const list = mealsOn(st.date), t = totals(st.date);
    const groups = MEALS.concat([...new Set(list.map((x) => x.meal))].filter((m) => !MEALS.includes(m)));
    $('#fx-log').innerHTML = `<div class="fx-loghead"><h2>Food log</h2><span class="muted small">${list.length} items · <b>${Math.round(t.cal).toLocaleString()}</b> kcal</span></div>` + groups.map((m) => {
      const items = list.filter((x) => x.meal === m), mt = items.reduce((a, x) => ({ cal: a.cal + (+x.cal || 0), p: a.p + (+x.p || 0), c: a.c + (+x.c || 0), f: a.f + (+x.f || 0) }), { cal: 0, p: 0, c: 0, f: 0 });
      return `<div class="fx-meal"><div class="fx-meal-head"><h3>${esc(m)}</h3><span class="muted small">${items.length ? `${Math.round(mt.cal)} kcal · P${Math.round(mt.p)} C${Math.round(mt.c)} F${Math.round(mt.f)}` : ''}</span>
          ${MEALS.includes(m) ? `<button class="btn small" data-addto="${m}">＋ Add</button>` : ''}</div>
        ${items.length ? `<ul class="fx-entries">${items.map((x) => `<li><button class="fx-entry" data-edit="${esc(x.id)}">
            <span class="fx-item-name">${esc(x.name)}${x.brand ? ` <span class="muted">· ${esc(x.brand)}</span>` : ''}${x.source && x.source !== 'Manual' ? ` <span class="badge">${esc(x.source === 'Open Food Facts' ? 'OFF' : x.source)}</span>` : ''}</span>
            <span class="fx-item-sub">${esc(amountText(x))} · P${Math.round(x.p)} C${Math.round(x.c)} F${Math.round(x.f)}</span></button>
          <b class="fx-item-cal">${Math.round(x.cal)}</b><button class="x" data-del="${esc(x.id)}" aria-label="Delete ${esc(x.name)}">×</button></li>`).join('')}</ul>`
          : '<p class="fx-empty">Nothing logged</p>'}</div>`;
    }).join('');
  }

  /* ---- water ---- */
  function renderWater() {
    const d = st.date, ml = dayObj(d).water || 0, goal = S.s.goals.water, lb = isLb();
    const show = (v) => (lb ? Math.round(v / ML_PER_OZ) + ' oz' : v >= 1000 ? r1(v / 1000) + ' L' : Math.round(v) + ' ml');
    const cup = lb ? 8 * ML_PER_OZ : 250, pct = Math.min(1, ml / goal), nCups = Math.min(16, Math.ceil(goal / cup)), full = Math.floor(ml / cup + 0.01);
    const adds = lb ? [[8, '+8 oz'], [16, '+16 oz'], [24, '+24 oz']].map(([v, l]) => [v * ML_PER_OZ, l]) : [[250, '+250 ml'], [500, '+500 ml'], [750, '+750 ml']];
    const y = 8 + 96 * (1 - pct);
    $('#fx-water').innerHTML = `<h2>Water</h2>
      <div class="fx-water"><svg class="fx-glass" viewBox="0 0 80 112" aria-hidden="true"><defs><clipPath id="fx-glass-clip"><path d="M8 8 L72 8 L64 104 Q63 108 59 108 L21 108 Q17 108 16 104 Z"/></clipPath></defs>
          <g clip-path="url(#fx-glass-clip)"><rect x="0" y="0" width="80" height="112" fill="#11202b"/><rect class="fx-water-fill" x="0" y="${y}" width="80" height="${112 - y}"/>
          ${pct > 0 ? `<path class="fx-wave" d="M0 ${y} Q10 ${y - 3} 20 ${y} T40 ${y} T60 ${y} T80 ${y} V${y + 4} H0Z"/>` : ''}</g>
          <path d="M8 8 L72 8 L64 104 Q63 108 59 108 L21 108 Q17 108 16 104 Z" fill="none" stroke="#5b6b7d" stroke-width="2.5"/></svg>
        <div class="fx-water-info"><div class="fx-big">${show(ml)}</div><div class="muted small">of ${show(goal)} · ${Math.round(pct * 100)}%</div>
          <div class="fx-cups" aria-label="${full} of ${nCups} glasses">${Array.from({ length: nCups }, (_, i) => `<i class="${i < full ? 'on' : ''}"></i>`).join('')}</div></div></div>
      <div class="fx-water-btns">${adds.map(([v, l]) => `<button class="btn" data-water="${v}">${l}</button>`).join('')}<button class="btn" data-water="${-cup}" aria-label="Remove a glass" ${ml ? '' : 'disabled'}>−</button></div>
      <details class="fx-details"><summary>Goal &amp; last 7 days</summary>
        <div class="row"><label>Daily goal (${lb ? 'oz' : 'ml'})<input type="number" id="fx-wgoal" inputmode="numeric" value="${lb ? Math.round(goal / ML_PER_OZ) : Math.round(goal)}"></label><button class="btn small" data-act="wgoal">Save</button></div>
        ${chart(range(d, 7).map((x) => ({ x, y: dayObj(x).water ? (lb ? dayObj(x).water / ML_PER_OZ : dayObj(x).water) : null })), { type: 'bar', goal: lb ? goal / ML_PER_OZ : goal, unit: lb ? ' oz' : ' ml', label: 'water', color: '#38bdf8' })}</details>`;
  }

  /* ---- fasting ---- */
  const PRESETS = [['13:11', 13], ['16:8', 16], ['18:6', 18], ['20:4', 20], ['OMAD', 23], ['36h', 36]];
  const presetH = (n) => (PRESETS.find((p) => p[0] === n) || PRESETS[1])[1];
  const hms = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return Math.floor(s / 3600) + ':' + String(Math.floor((s % 3600) / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
  const hm = (ms) => { const m = Math.max(0, Math.round(ms / 60000)); return Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'm'; };
  const clock = (ms) => { const dt = new Date(ms), same = U2.dateStr(dt) === today(); return (same ? '' : dt.toLocaleDateString(undefined, { weekday: 'short' }) + ' ') + dt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); };
  const localDT = (ms) => new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const FR = 64, FC = 2 * Math.PI * FR;
  function renderFast() {
    const F = S.s.fasting, a = F.active, now = Date.now();
    const target = a ? a.target : presetH(F.preset), el = a ? now - a.start : 0, pct = a ? Math.min(1, el / (target * 3600e3)) : 0;
    const hist = F.history.slice().sort((x, y) => y.end - x.end), last = hist[0];
    const recent = hist.filter((h) => h.end > now - 7 * 864e5);
    $('#fx-fast').innerHTML = `<h2>Intermittent fasting</h2>
      <div class="fx-fastwrap"><div class="fx-ring fx-fring" style="width:160px;height:160px"><svg viewBox="0 0 160 160" width="160" height="160">
          <circle cx="80" cy="80" r="${FR}" class="fx-ring-bg" stroke-width="14"/>
          <circle id="fx-fring" cx="80" cy="80" r="${FR}" class="fx-ring-fg ${pct >= 1 ? 'done' : ''}" stroke-width="14" stroke-dasharray="${FC}" stroke-dashoffset="${FC * (1 - pct)}" transform="rotate(-90 80 80)"/></svg>
          <div class="fx-ring-in">${a ? `<span class="muted small">Fasting · ${target}h</span><b class="fx-ftime" id="fx-ftime">${hms(el)}</b><span class="muted small" id="fx-fsub"></span>`
            : `<span class="muted small">Not fasting</span><b class="fx-ftime">${target}h</b><span class="muted small">${last ? 'last ' + hm(last.end - last.start) : 'goal'}</span>`}</div></div>
        <div class="fx-fastside">${a ? `<div class="small"><span class="muted">Started</span> <b>${clock(a.start)}</b></div><div class="small"><span class="muted">Goal</span> <b>${clock(a.start + target * 3600e3)}</b></div>
            <button class="btn primary fx-wide" data-act="fend">End fast</button>
            <details class="fx-details"><summary>Edit start time</summary><div class="row"><input type="datetime-local" id="fx-fstart" value="${localDT(a.start)}"><button class="btn small" data-act="fstart">Update</button></div>
              <button class="link small" data-act="fcancel">Discard this fast</button></details>`
          : `<div class="fx-seg fx-presets">${PRESETS.map(([n]) => `<button class="${F.preset === n ? 'on' : ''}" data-preset="${n}">${n}</button>`).join('')}</div>
            <button class="btn primary fx-wide" data-act="fstart-now">Start ${esc(F.preset)} fast</button>`}</div></div>
      ${hist.length ? `<div class="fx-fstats muted small">Last 7 days: <b>${recent.length}</b> fasts · avg <b>${recent.length ? r1(recent.reduce((s, h) => s + (h.end - h.start), 0) / recent.length / 3600e3) : 0} h</b> · goal hit <b>${recent.filter((h) => h.end - h.start >= h.target * 3600e3).length}</b></div>
        <ul class="fx-fhist">${hist.slice(0, 5).map((h) => { const dur = h.end - h.start, ok = dur >= h.target * 3600e3; return `<li><span class="fx-fdot ${ok ? 'ok' : ''}">${ok ? '✓' : '·'}</span>
          <span class="grow">${new Date(h.end).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span><span class="fx-fbar"><i style="width:${Math.min(100, (dur / (h.target * 3600e3)) * 100)}%"></i></span>
          <b>${hm(dur)}</b><span class="muted small">/ ${h.target}h</span><button class="x" data-delfast="${h.id}" aria-label="Delete fast">×</button></li>`; }).join('')}</ul>` : '<p class="muted small">Pick a schedule and start your first fast. The timer keeps running even if you close the app.</p>'}`;
    tickFast();
  }
  function tickFast() {
    const a = S.s.fasting && S.s.fasting.active, t = $('#fx-ftime');
    if (!$('#fx-fast')) { clearInterval(fastTimer); fastTimer = null; return; }
    if (!a || !t) return;
    const el = Date.now() - a.start, tot = a.target * 3600e3, pct = Math.min(1, el / tot);
    t.textContent = hms(el);
    $('#fx-fsub').textContent = el >= tot ? 'goal reached 🎉' : hm(tot - el) + ' to go';
    const rg = $('#fx-fring'); rg.style.strokeDashoffset = FC * (1 - pct); rg.classList.toggle('done', pct >= 1);
  }

  /* ---- insights ---- */
  const logDay = (x) => totals(x).cal > 0;
  const onTarget = (x) => { const c = totals(x).cal; return c > 0 && Math.abs(c - S.s.goals.cal) <= S.s.goals.cal * 0.1; };
  function streak(fn) { let d = fn(today()) ? today() : addDays(today(), -1), n = 0; while (fn(d) && n < 3650) { n++; d = addDays(d, -1); } return n; }
  function bestStreak(fn, days = 365) { let best = 0, cur = 0; range(today(), days).forEach((x) => { cur = fn(x) ? cur + 1 : 0; best = Math.max(best, cur); }); return best; }
  function avgOf(ds) {
    const ts = ds.map((x) => totals(x)).filter((t) => t.cal > 0), n = ts.length || 1;
    return { n: ts.length, cal: ts.reduce((a, t) => a + t.cal, 0) / n, p: ts.reduce((a, t) => a + t.p, 0) / n, c: ts.reduce((a, t) => a + t.c, 0) / n, f: ts.reduce((a, t) => a + t.f, 0) / n };
  }
  function donut(p, c, f, size = 132) {
    const tot = p * 4 + c * 4 + f * 9, r = size / 2 - 12, C = 2 * Math.PI * r;
    if (!tot) return `<div class="fx-donut-empty" style="width:${size}px;height:${size}px">No data</div>`;
    let off = 0;
    const seg = [['p', p * 4], ['c', c * 4], ['f', f * 9]].map(([k, v]) => { const len = (v / tot) * C, s = `<circle class="fx-d-${k}" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="20" fill="none" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 ${size / 2} ${size / 2})"/>`; off += len; return s; });
    return `<svg class="fx-donut" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" role="img" aria-label="Macro split">${seg.join('')}<text x="50%" y="48%" text-anchor="middle" class="fx-donut-t">${Math.round(tot).toLocaleString()}</text><text x="50%" y="62%" text-anchor="middle" class="fx-donut-s">kcal/day</text></svg>`;
  }
  function renderInsights() {
    const d = st.date, g = S.s.goals, wk = avgOf(range(d, 7)), pw = avgOf(range(addDays(d, -7), 7));
    const kc = wk.p * 4 + wk.c * 4 + wk.f * 9 || 1, gk = g.p * 4 + g.c * 4 + g.f * 9 || 1;
    const rowA = (l, k, u, cls) => { const diff = wk[k] - pw[k]; return `<tr><td><span class="fx-dot ${cls}"></span>${l}</td><td><b>${Math.round(wk[k]).toLocaleString()}</b>${u}</td><td class="muted">${g[k].toLocaleString()}${u}</td>
      <td class="${pw.n && wk.n ? (diff >= 0 ? 'fx-up' : 'fx-down') : 'muted'}">${pw.n && wk.n ? (diff >= 0 ? '▲ ' : '▼ ') + Math.abs(Math.round(diff)) : '—'}</td></tr>`; };
    const cal28 = range(today(), 28), tdee = observedTDEE();
    $('#fx-ins').innerHTML = `<div class="grid2">
      <section class="card"><h2>Weekly averages <span class="muted small fx-norm">${wk.n} logged day${wk.n === 1 ? '' : 's'} · ${fmt(addDays(d, -6))}–${fmt(d)}</span></h2>
        <div class="fx-week"><div>${donut(wk.p, wk.c, wk.f)}</div>
          <div class="grow"><table class="tbl fx-avg"><tr><th></th><th>Avg</th><th>Goal</th><th>vs prev</th></tr>
            ${rowA('Calories', 'cal', '', 'cal')}${rowA('Protein', 'p', ' g', 'p')}${rowA('Carbs', 'c', ' g', 'c')}${rowA('Fat', 'f', ' g', 'f')}</table>
          <div class="fx-split">${[['p', 'Protein', wk.p * 4, g.p * 4], ['c', 'Carbs', wk.c * 4, g.c * 4], ['f', 'Fat', wk.f * 9, g.f * 9]].map(([k, l, v, gv]) =>
            `<span><span class="fx-dot ${k}"></span>${l} <b>${Math.round((v / kc) * 100)}%</b> <span class="muted">/ ${Math.round((gv / gk) * 100)}%</span></span>`).join('')}</div></div></div></section>
      <section class="card"><h2>Consistency</h2>
        <div class="fx-streaks"><div><b class="fx-big">${streak(logDay)}</b><span class="muted small">day logging streak</span></div>
          <div><b class="fx-big" style="color:var(--accent)">${streak(onTarget)}</b><span class="muted small">days on target (±10%)</span></div>
          <div><b class="fx-big">${bestStreak(onTarget)}</b><span class="muted small">best on-target run</span></div></div>
        <div class="fx-cal" aria-label="Last 28 days">${cal28.map((x) => { const c = totals(x).cal; const cls = !c ? '' : onTarget(x) ? 'on' : c > g.cal ? 'over' : 'under';
          return `<i class="${cls} ${x === today() ? 'today' : ''}" title="${fmt(x)}: ${c ? Math.round(c) + ' kcal' : 'not logged'}">${U2.parse(x).getDate()}</i>`; }).join('')}</div>
        <div class="fx-legend small muted"><span><i class="on"></i>on target</span><span><i class="under"></i>under</span><span><i class="over"></i>over</span><span><i></i>not logged</span></div>
        ${tdee ? `<p class="small fx-tdee">📈 Observed expenditure ≈ <b>${tdee.toLocaleString()} kcal/day</b> <span class="muted">(28-day intake vs. weight trend)</span></p>` : ''}</section></div>
      <section class="card"><h2>Calories · 14 days</h2>${chart(range(d, 14).map((x) => ({ x, y: totals(x).cal || null })), { type: 'bar', goal: g.cal, label: 'calories', unit: ' kcal',
        colorFn: (v) => (Math.abs(v - g.cal) <= g.cal * 0.1 ? 'var(--accent)' : v > g.cal ? '#f97316' : '#60a5fa') })}</section>`;
  }

  function bindFood() {
    const setDate = (x) => { st.date = x; renderAll(); };
    $('#fx-date').onchange = (e) => e.target.value && setDate(e.target.value);
    main.oninput = (e) => {
      if (e.target.id === 'fx-q') { st.q = e.target.value; $('#fx-tabs').hidden = !!st.q.trim(); renderResults(); }
    };
    main.onkeydown = (e) => { if (e.target.id === 'fx-q' && e.key === 'Enter' && st.q.trim()) { e.preventDefault(); runOnline(); } };
    main.onclick = (e) => {
      const b = e.target.closest('button'); if (!b || !main.contains(b)) return;
      const ds = b.dataset, act = ds.act;
      if (act === 'prev') setDate(addDays(st.date, -1));
      else if (act === 'next') setDate(addDays(st.date, 1));
      else if (act === 'today') setDate(today());
      else if (ds.meal) { st.meal = ds.meal; $$('#fx-meals button').forEach((x) => x.classList.toggle('on', x === b)); }
      else if (ds.tab) { st.tab = ds.tab; $$('#fx-tabs .chip').forEach((x) => x.classList.toggle('on', x === b)); renderResults(); }
      else if (ds.open) openFood(st.list[+ds.open]);
      else if (ds.quick) {
        const f = st.list[+ds.quick], l = f.last || { amount: 1, unit: 'serving' };
        S.s.meals.push(entryFrom(f, l.amount, l.unit, st.meal, st.date)); S.save();
        toast(`Added ${f.name} to ${st.meal}`); refreshFood();
      }
      else if (ds.edit) { const en = S.s.meals.find((x) => x.id === ds.edit); if (en) openFood(foodFromEntry(en), en); }
      else if (ds.del) { S.remove('meals', ds.del); toast('Entry deleted'); refreshFood(); }
      else if (ds.addto) {
        st.meal = ds.addto; $$('#fx-meals button').forEach((x) => x.classList.toggle('on', x.dataset.meal === st.meal));
        $('#fx-add').scrollIntoView({ behavior: 'smooth', block: 'start' }); setTimeout(() => $('#fx-q') && $('#fx-q').focus({ preventScroll: true }), 300);
      }
      else if (act === 'online') runOnline();
      else if (act === 'scan') openScanner();
      else if (act === 'custom') openCustom({ name: st.q.trim() });
      else if (act === 'copy') {
        const y = mealsOn(addDays(st.date, -1)).filter((m) => m.source !== 'Apple Health');
        if (!y.length) return toast('Nothing logged the day before', true);
        y.forEach((m) => S.s.meals.push({ ...m, id: uid(), date: st.date })); S.save(); toast(`Copied ${y.length} items`); refreshFood();
      } else if (act === 'savemeal') {
        const items = mealsOn(st.date).filter((m) => m.source !== 'Apple Health'); if (!items.length) return toast('Log some food first', true);
        const name = prompt('Name this meal', 'My usual'); if (!name) return;
        S.s.savedMeals.push({ id: uid(), name, items: items.map(({ id, date, ...r }) => r) }); S.save(); toast('Meal saved'); renderResults();
      } else if (ds.saved) {
        const m = S.s.savedMeals.find((x) => x.id === ds.saved);
        m.items.forEach((it) => S.s.meals.push({ ...it, id: uid(), date: st.date })); S.save(); toast(`Added ${m.name}`); refreshFood();
      } else if (ds.delsaved) { if (confirm('Delete this saved meal?')) { S.s.savedMeals = S.s.savedMeals.filter((x) => x.id !== ds.delsaved); S.save(); renderResults(); } }
      // water
      else if (ds.water) { const day = S.day(st.date); day.water = Math.max(0, Math.round((day.water || 0) + +ds.water)); S.save(); renderWater(); }
      else if (act === 'wgoal') { const v = num($('#fx-wgoal').value); if (!v) return; S.s.goals.water = Math.round(isLb() ? v * ML_PER_OZ : v); S.save(); toast('Water goal saved'); renderWater(); }
      // fasting
      else if (ds.preset) { S.s.fasting.preset = ds.preset; S.save(); renderFast(); }
      else if (act === 'fstart-now') { S.s.fasting.active = { start: Date.now(), target: presetH(S.s.fasting.preset) }; S.save(); toast('Fast started'); renderFast(); }
      else if (act === 'fstart') {
        const v = new Date($('#fx-fstart').value).getTime();
        if (!v || v > Date.now()) return toast('Pick a start time in the past', true);
        S.s.fasting.active.start = v; S.save(); renderFast();
      } else if (act === 'fend') {
        const a = S.s.fasting.active; S.s.fasting.history.push({ id: uid(), start: a.start, end: Date.now(), target: a.target }); S.s.fasting.active = null;
        S.save(); toast('Fast logged: ' + hm(Date.now() - a.start)); renderFast();
      } else if (act === 'fcancel') { if (confirm('Discard the current fast?')) { S.s.fasting.active = null; S.save(); renderFast(); } }
      else if (ds.delfast) { S.s.fasting.history = S.s.fasting.history.filter((h) => h.id !== ds.delfast); S.save(); renderFast(); }
    };
  }
  async function runOnline() {
    const q = st.q.trim(); if (!q) return;
    st.online = { q, status: 'loading', items: [] }; renderResults();
    try { const items = await searchOFF(q); if (st.online && st.online.q === q) st.online = { q, status: 'ok', items }; }
    catch (e) { if (st.online && st.online.q === q) st.online = { q, status: 'error', msg: e.message, items: [] }; }
    renderResults();
  }

  /* ================= Weight trend ================= */
  function trendData() {
    const ws = Object.keys(S.s.days).filter((k) => S.s.days[k].weight != null && !isNaN(+S.s.days[k].weight)).sort();
    if (!ws.length) return { days: [], map: {}, now: null, slope: 0 };
    const days = [], map = {};
    let t = null;
    for (let x = ws[0]; x <= today(); x = addDays(x, 1)) {
      const w = dayObj(x).weight != null ? +dayObj(x).weight : null;
      if (w != null) t = t == null ? w : t + 0.1 * (w - t);
      days.push({ x, w, t }); map[x] = t;
    }
    const lastN = days.slice(-28), sl = slopeOf(lastN.map((o) => o.t));
    return { days, map, now: days[days.length - 1].t, slope: lastN.length >= 7 ? sl : 0, lastW: ws[ws.length - 1] };
  }
  function slopeOf(ys) {
    const n = ys.length; if (n < 2) return 0;
    const mx = (n - 1) / 2, my = ys.reduce((a, b) => a + b, 0) / n;
    let num2 = 0, den = 0; ys.forEach((y, i) => { num2 += (i - mx) * (y - my); den += (i - mx) ** 2; });
    return num2 / den;
  }
  function observedTDEE() {
    const tr = trendData(); if (tr.days.length < 14) return null;
    const ds = range(addDays(today(), -1), 28), intake = ds.map((x) => totals(x).cal).filter((c) => c > 0);
    if (intake.length < 10) return null;
    const ts = ds.map((x) => tr.map[x]).filter((v) => v != null); if (ts.length < 14) return null;
    return Math.round(intake.reduce((a, b) => a + b, 0) / intake.length - slopeOf(ts) * kcalPerUnit());
  }
  function projection(tr) {
    const goal = num(S.s.goals.goalWeight);
    if (goal == null || tr.now == null) return null;
    const diff = goal - tr.now;
    if (Math.abs(diff) < 0.3) return { reached: true, goal };
    if (!tr.slope || Math.sign(diff) !== Math.sign(tr.slope) || Math.abs(tr.slope) < 0.003) return { goal, stalled: true };
    const days = Math.round(diff / tr.slope);
    return days > 730 ? { goal, stalled: true } : { goal, days, date: addDays(today(), days) };
  }
  function weightChart(tr, n, proj) {
    const view = n === 'all' ? tr.days : tr.days.slice(-n);
    if (!view.length) return '<div class="chart-empty">Log a weigh-in to start your trend</div>';
    const extra = proj && proj.days ? Math.min(proj.days, Math.max(14, Math.round(view.length * 0.35))) : 0;
    const sm = window.innerWidth < 600, W = sm ? 360 : 600, H = sm ? 220 : 230, pl = 36, pr = 10, pt = 14, pb = 26, total = view.length + extra;
    const vals = []; view.forEach((o) => { if (o.w != null) vals.push(o.w); if (o.t != null) vals.push(o.t); });
    const endT = tr.now + tr.slope * extra;
    if (extra) vals.push(endT);
    const goal = proj && proj.goal;
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const span0 = hi - lo || 2;
    if (goal != null && (extra || (goal > lo - span0 && goal < hi + span0))) { lo = Math.min(lo, goal); hi = Math.max(hi, goal); }
    const pad = (hi - lo) * 0.12 || 1; lo -= pad; hi += pad;
    const X = (i) => pl + ((W - pl - pr) * (i + 0.5)) / total, Y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo));
    const u = ' ' + S.s.goals.unit;
    let s = `<svg class="chart bd-wchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight trend">`;
    for (let k = 0; k <= 3; k++) { const v = lo + ((hi - lo) * k) / 3; s += `<line x1="${pl}" x2="${W - pr}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${pl - 6}" y="${Y(v) + 4}" text-anchor="end" class="axis">${v.toFixed(0)}</text>`; }
    const step = Math.ceil(total / (sm ? 4 : 6));
    for (let i = 0; i < total; i += step) s += `<text x="${X(i)}" y="${H - 6}" text-anchor="middle" class="axis">${esc(fmt(i < view.length ? view[i].x : addDays(view[view.length - 1].x, i - view.length + 1)))}</text>`;
    if (goal != null && goal >= lo && goal <= hi) s += `<line x1="${pl}" x2="${W - pr}" y1="${Y(goal)}" y2="${Y(goal)}" class="bd-goal"/><text x="${pl + 4}" y="${Y(goal) - 5}" class="axis bd-goal-t">goal ${goal}${u}</text>`;
    if (extra) {
      const i0 = view.length - 1, i1 = total - 1;
      s += `<line x1="${X(i0)}" y1="${Y(tr.now)}" x2="${X(i1)}" y2="${Y(endT)}" class="bd-proj"/><line x1="${X(i0)}" x2="${X(i0)}" y1="${pt}" y2="${H - pb}" class="bd-now"/>`;
      if (proj.days <= extra) s += `<circle cx="${X(i0 + proj.days)}" cy="${Y(goal)}" r="5" class="bd-eta"><title>Projected: ${fmt(proj.date)}</title></circle>`;
    }
    view.forEach((o, i) => { if (o.w != null) s += `<circle cx="${X(i).toFixed(1)}" cy="${Y(o.w).toFixed(1)}" r="${view.length > 120 ? 2 : 3}" class="bd-dot"><title>${esc(fmt(o.x))}: ${o.w}${u} (trend ${o.t.toFixed(1)})</title></circle>`; });
    let dpath = '', on = false;
    view.forEach((o, i) => { if (o.t == null) { on = false; return; } dpath += (on ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(o.t).toFixed(1); on = true; });
    s += `<path d="${dpath}" class="bd-trend"/>`;
    return s + '</svg>';
  }

  /* ================= Progress photos (IndexedDB) ================= */
  const PDB = {
    p: null,
    open() {
      return this.p || (this.p = new Promise((res, rej) => {
        if (!window.indexedDB) return rej(new Error('IndexedDB is not available'));
        const r = indexedDB.open('fittrack-photos', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('photos', { keyPath: 'id' });
        r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
      }));
    },
    async tx(mode, fn) {
      const db = await this.open();
      return new Promise((res, rej) => { const t = db.transaction('photos', mode), req = fn(t.objectStore('photos')); t.oncomplete = () => res(req && req.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
    },
    all() { return this.tx('readonly', (s) => s.getAll()); },
    put(rec) { return this.tx('readwrite', (s) => s.put(rec)); },
    del(id) { return this.tx('readwrite', (s) => s.delete(id)); }
  };
  async function downscale(file, max = 800) {
    let src;
    try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { src = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Not an image')); im.src = URL.createObjectURL(file); }); }
    const w0 = src.width, h0 = src.height, k = Math.min(1, max / Math.max(w0, h0)), w = Math.round(w0 * k), h = Math.round(h0 * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(src, 0, 0, w, h);
    if (src.close) src.close();
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
    return { blob, w, h };
  }
  let urls = [];
  const revoke = () => { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; };
  const objUrl = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };

  /* ================= Body view ================= */
  const bst = { range: 90, metric: 'waist', pose: 'front', a: null, b: null, photos: [] };
  const MEAS = [['waist', 'Waist'], ['chest', 'Chest'], ['arms', 'Arms'], ['hips', 'Hips'], ['thighs', 'Thighs'], ['neck', 'Neck'], ['bf', 'Body fat']];
  const lenU = () => (isLb() ? 'in' : 'cm');
  const toDisp = (k, cm) => (cm == null ? null : k === 'bf' ? cm : isLb() ? cm / CM_PER_IN : cm);
  const fromDisp = (k, v) => (v == null ? null : k === 'bf' ? v : isLb() ? v * CM_PER_IN : v);
  const munit = (k) => (k === 'bf' ? '%' : ' ' + lenU());

  function bodyView(arg) {
    init();
    main.innerHTML = `<div class="bd">
      <header class="page-head"><div><h1>Body</h1><p class="muted">Weight trend, measurements, progress photos and your calorie &amp; macro plan.</p></div>
        <div class="head-actions"><a class="btn" href="#body/plan">🎯 Plan</a><a class="btn" href="#body/photos">📷 Photos</a></div></header>
      <div class="tiles" id="bd-tiles"></div>
      <div class="bd-top"><section class="card" id="bd-log"></section><section class="card" id="bd-chart"></section></div>
      <div class="grid2"><section class="card" id="bd-meas"></section><section class="card" id="bd-photos"></section></div>
      <section class="card" id="bd-plan"></section></div>`;
    renderBody(); renderMeas(); renderPhotos(); renderPlan();
    bindBody();
    if (arg === 'plan' || arg === 'photos') setTimeout(() => { const el = $('#bd-' + arg); if (el) el.scrollIntoView({ block: 'start' }); }, 30);
  }
  function renderBody() {
    const tr = trendData(), u = S.s.goals.unit, proj = projection(tr), tile = window.App.h.tile;
    const ago = (n) => { const o = tr.days[tr.days.length - 1 - n]; return o && o.t != null ? tr.now - o.t : null; };
    const c7 = ago(7), c30 = ago(30), lastW = tr.lastW ? dayObj(tr.lastW).weight : null;
    const gw = num(S.s.goals.goalWeight);
    const col = (v) => { // green when moving toward the goal weight, orange when moving away
      if (v == null || gw == null || tr.now == null || Math.abs(v) < 0.05) return '';
      return 'color:' + ((gw < tr.now) === (v < 0) ? 'var(--accent)' : '#f97316');
    };
    $('#bd-tiles').innerHTML =
      tile('Trend weight', tr.now != null ? tr.now.toFixed(1) + ' <small>' + u + '</small>' : '—', lastW != null ? `scale ${lastW} · ${fmt(tr.lastW)}` : 'log a weigh-in') +
      tile('7-day change', c7 != null ? sign(c7) + ' <small>' + u + '</small>' : '—', tr.slope ? sign(tr.slope * 7, 2) + ' ' + u + '/wk pace' : '', col(c7)) +
      tile('30-day change', c30 != null ? sign(c30) + ' <small>' + u + '</small>' : '—', c30 != null ? `≈ ${sign((c30 * kcalPerUnit()) / 30, 0)} kcal/day balance` : '', col(c30)) +
      tile('Goal', proj ? proj.goal + ' <small>' + u + '</small>' : '—', !proj ? 'set a goal weight' : proj.reached ? '🎉 reached' : proj.stalled ? 'trend not heading there yet' : `≈ ${fmt(proj.date, { month: 'short', day: 'numeric', year: 'numeric' })} · ${Math.round(proj.days / 7)} wk`);
    const recent = tr.days.filter((o) => o.w != null).slice(-8).reverse();
    $('#bd-log').innerHTML = `<h2>Log weight</h2>
      <div class="bd-weigh"><input type="number" id="bd-w" inputmode="decimal" step="0.1" min="0" placeholder="${lastW ?? (isLb() ? '180.0' : '80.0')}" aria-label="Weight"><span class="bd-unit">${u}</span></div>
      <div class="row"><label class="grow">Date<input type="date" id="bd-wdate" value="${today()}"></label><button class="btn primary bd-big" data-act="wsave">Save weigh-in</button></div>
      <div class="row"><label class="grow">Goal weight (${u})<input type="number" id="bd-goal" inputmode="decimal" step="0.1" value="${esc(S.s.goals.goalWeight ?? '')}"></label><button class="btn" data-act="gsave">Set goal</button></div>
      ${recent.length ? `<table class="tbl bd-wtbl"><tr><th>Date</th><th>Scale</th><th>Trend</th><th></th></tr>${recent.map((o) => `<tr><td>${fmt(o.x, { weekday: 'short', month: 'short', day: 'numeric' })}</td><td><b>${o.w}</b></td><td class="muted">${o.t.toFixed(1)}</td>
        <td><button class="x" data-delw="${o.x}" aria-label="Delete weigh-in">×</button></td></tr>`).join('')}</table>` : ''}`;
    $('#bd-chart').innerHTML = `<div class="bd-charthead"><h2>Weight trend</h2><div class="chips">${[[30, '1M'], [90, '3M'], [180, '6M'], [365, '1Y'], ['all', 'All']].map(([v, l]) => `<button class="chip ${String(bst.range) === String(v) ? 'on' : ''}" data-range="${v}">${l}</button>`).join('')}</div></div>
      ${weightChart(tr, bst.range, proj)}
      <div class="bd-legend small muted"><span><i class="dot"></i>Scale weight</span><span><i class="line"></i>Trend (10% smoothing)</span>${proj && proj.days ? '<span><i class="dash"></i>Projection</span>' : ''}${proj ? '<span><i class="goal"></i>Goal</span>' : ''}</div>
      <p class="small muted">Daily weight swings with water and food. The trend line filters that noise so you can see real fat loss or gain${tr.slope ? ` — currently <b style="color:var(--text)">${sign(tr.slope * 7, 2)} ${u}/week</b>` : ''}.</p>`;
  }
  function renderMeas() {
    const ms = S.s.measurements.slice().sort((a, b) => a.date.localeCompare(b.date)), last = ms[ms.length - 1] || {};
    const series = ms.filter((m) => m[bst.metric] != null).slice(-24);
    const first = (k) => ms.find((m) => m[k] != null), latest = (k) => ms.slice().reverse().find((m) => m[k] != null);
    $('#bd-meas').innerHTML = `<h2>Measurements</h2>
      <details class="fx-details" ${ms.length ? '' : 'open'}><summary>＋ Log measurements</summary>
        <div class="row"><label>Date<input type="date" id="bm-date" value="${today()}"></label></div>
        <div class="bd-mgrid">${MEAS.map(([k, l]) => `<label>${l} (${k === 'bf' ? '%' : lenU()})<input type="number" inputmode="decimal" step="0.1" min="0" id="bm-${k}" placeholder="${last[k] != null ? r1(toDisp(k, last[k])) : ''}"></label>`).join('')}</div>
        <div class="row end"><button class="btn primary" data-act="msave">Save measurements</button></div></details>
      <div class="chips" id="bm-chips">${MEAS.map(([k, l]) => `<button class="chip ${bst.metric === k ? 'on' : ''}" data-metric="${k}">${l}</button>`).join('')}</div>
      ${chart(series.map((m) => ({ x: m.date, y: r1(toDisp(bst.metric, m[bst.metric])) })), { label: MEAS.find((m) => m[0] === bst.metric)[1].toLowerCase() + ' measurements', unit: munit(bst.metric), fmt: (v) => v.toFixed(1), color: '#a78bfa' })}
      ${ms.length ? `<table class="tbl bd-mtbl"><tr><th>Measure</th><th>Latest</th><th>Change</th><th class="bd-hide-sm">Since</th></tr>${MEAS.filter(([k]) => latest(k)).map(([k, l]) => {
        const a = first(k), b = latest(k), dv = toDisp(k, b[k]) - toDisp(k, a[k]);
        return `<tr><td>${l}</td><td><b>${r1(toDisp(k, b[k]))}</b>${munit(k)}</td><td class="${dv < 0 ? 'fx-down' : dv > 0 ? 'fx-up' : 'muted'}">${a === b ? '—' : sign(dv) + munit(k)}</td><td class="muted bd-hide-sm">${a === b ? '' : fmt(a.date)}</td></tr>`; }).join('')}</table>
        <details class="fx-details"><summary>History (${ms.length})</summary><ul class="bd-mhist">${ms.slice().reverse().map((m) => `<li><span>${fmt(m.date, { month: 'short', day: 'numeric', year: 'numeric' })}</span>
          <span class="muted small grow">${MEAS.filter(([k]) => m[k] != null).map(([k, l]) => `${l} ${r1(toDisp(k, m[k]))}${k === 'bf' ? '%' : ''}`).join(' · ')}</span><button class="x" data-delm="${m.id}" aria-label="Delete">×</button></li>`).join('')}</ul></details>` : ''}`;
  }
  async function renderPhotos() {
    const box = $('#bd-photos');
    box.innerHTML = `<h2>Progress photos</h2>
      <div class="row bd-phrow"><label>Date<input type="date" id="ph-date" value="${today()}"></label>
        <div class="fx-seg bd-pose">${['front', 'side', 'back'].map((p) => `<button class="${bst.pose === p ? 'on' : ''}" data-pose="${p}">${p}</button>`).join('')}</div>
        <label class="btn primary file bd-big">📷 Add photo<input type="file" id="ph-file" accept="image/*" multiple hidden></label></div>
      <p class="muted small">Private: photos stay on this device (IndexedDB), resized to 800 px. Not included in JSON backups.</p>
      <div id="ph-compare"></div><div id="ph-grid" class="bd-pgrid"><p class="muted small">Loading…</p></div>`;
    let photos;
    try { photos = await PDB.all(); }
    catch (e) { const g = $('#ph-grid'); if (g) g.innerHTML = `<p class="fx-err">⚠️ Photo storage unavailable: ${esc(e.message)}</p>`; return; }
    if (!$('#ph-grid')) return;
    revoke();
    photos.sort((a, b) => a.date.localeCompare(b.date) || a.added - b.added);
    bst.photos = photos;
    photos.forEach((p) => { p.url = objUrl(p.blob); });
    if (!photos.find((p) => p.id === bst.a)) bst.a = null;
    if (!photos.find((p) => p.id === bst.b)) bst.b = null;
    if (photos.length >= 2 && (!bst.a || !bst.b)) {
      const pose = photos[photos.length - 1].pose, same = photos.filter((p) => p.pose === pose);
      const set = same.length >= 2 ? same : photos;
      bst.a = bst.a || set[0].id; bst.b = bst.b || set[set.length - 1].id;
    }
    drawPhotos();
  }
  function drawPhotos() {
    const photos = bst.photos, tr = trendData(), u = S.s.goals.unit;
    const label = (p) => `${fmt(p.date, p.date.slice(0, 4) === today().slice(0, 4) ? undefined : { month: 'short', day: 'numeric', year: '2-digit' })} · ${p.pose}`;
    const wAt = (d) => { const w = dayObj(d).weight; return w != null ? +w : tr.map[d] != null ? r1(tr.map[d]) : null; };
    const A = photos.find((p) => p.id === bst.a), B = photos.find((p) => p.id === bst.b);
    const cmp = $('#ph-compare');
    if (photos.length >= 2 && A && B) {
      const days = Math.round((U2.parse(B.date) - U2.parse(A.date)) / 864e5), wa = wAt(A.date), wb = wAt(B.date);
      const opt = (sel) => photos.map((p) => `<option value="${p.id}" ${p.id === sel ? 'selected' : ''}>${esc(label(p))}</option>`).join('');
      cmp.innerHTML = `<div class="bd-compare">${[[A, 'a', wa], [B, 'b', wb]].map(([p, k, w]) => `<figure><img src="${p.url}" alt="Progress photo ${esc(label(p))}">
          <figcaption><select data-cmp="${k}" aria-label="Photo ${k.toUpperCase()}">${opt(p.id)}</select>${w != null ? `<span class="muted small">${w} ${u}</span>` : ''}</figcaption></figure>`).join('')}</div>
        <p class="small bd-cmpnote"><b>${Math.abs(days)} days</b> apart${wa != null && wb != null ? ` · <b style="color:${wb <= wa ? 'var(--accent)' : '#f97316'}">${sign(wb - wa)} ${u}</b>` : ''}</p>`;
    } else cmp.innerHTML = photos.length === 1 ? '<p class="muted small">Add another photo to compare side by side.</p>' : '';
    $('#ph-grid').innerHTML = photos.length ? photos.slice().reverse().map((p) => `<div class="bd-thumb ${p.id === bst.a || p.id === bst.b ? 'sel' : ''}"><img src="${p.url}" alt="${esc(label(p))}" loading="lazy">
        <div class="bd-thumb-cap"><span>${fmt(p.date)}<br><span class="muted">${p.pose}</span></span>
          <span class="bd-thumb-btns"><button data-seta="${p.id}" class="${p.id === bst.a ? 'on' : ''}" aria-label="Compare as A">A</button><button data-setb="${p.id}" class="${p.id === bst.b ? 'on' : ''}" aria-label="Compare as B">B</button><button data-delph="${p.id}" aria-label="Delete photo">🗑</button></span></div></div>`).join('')
      : '<div class="chart-empty">No photos yet — same spot, same light, every 2–4 weeks works best.</div>';
  }

  /* ---- goals calculator ---- */
  const ACT = [[1.2, 'Sedentary', 'desk job, little exercise'], [1.375, 'Light', '1–3 workouts/wk'], [1.55, 'Moderate', '3–5 workouts/wk'], [1.725, 'Very active', '6–7 hard sessions/wk'], [1.9, 'Athlete', 'physical job + training']];
  const SPLITS = { balanced: ['Balanced', 30, 40, 30], high: ['High protein', 40, 35, 25], lowcarb: ['Low carb', 40, 20, 40], keto: ['Keto', 25, 5, 70], endurance: ['Endurance', 20, 55, 25] };
  const RATES = () => (isLb() ? [0.25, 0.5, 0.75, 1, 1.5, 2] : [0.1, 0.25, 0.5, 0.75, 1]);
  function calcPlan(pr, wDisp) {
    const kg = isLb() ? wDisp / 2.2046 : wDisp;
    const bmr = 10 * kg + 6.25 * pr.heightCm - 5 * pr.age + (pr.sex === 'female' ? -161 : 5);
    const tdee = bmr * pr.activity;
    const delta = pr.goal === 'maintain' ? 0 : ((pr.goal === 'cut' ? -1 : 1) * pr.rate * kcalPerUnit()) / 7;
    const floor = pr.sex === 'female' ? 1200 : 1500;
    let target = Math.round((tdee + delta) / 10) * 10, floored = false;
    if (target < floor) { target = floor; floored = true; }
    const [, sp, sc, sf] = SPLITS[pr.split] || SPLITS.balanced;
    return { bmr: Math.round(bmr), tdee: Math.round(tdee), delta: Math.round(delta), target, floored, p: Math.round((target * sp) / 100 / 4), c: Math.round((target * sc) / 100 / 4), f: Math.round((target * sf) / 100 / 9), sp, sc, sf };
  }
  function renderPlan() {
    const pr = S.s.profile, tr = trendData(), u = S.s.goals.unit;
    const wDef = pr.weight || (tr.now != null ? r1(tr.now) : isLb() ? 180 : 80);
    const ft = Math.floor(pr.heightCm / CM_PER_IN / 12), inch = Math.round(pr.heightCm / CM_PER_IN - ft * 12);
    if (!RATES().includes(pr.rate)) pr.rate = RATES()[1];
    $('#bd-plan').innerHTML = `<h2>Plan · calorie &amp; macro calculator</h2>
      <div class="bd-plan"><div class="bd-planform">
        <div class="fx-label">Sex</div><div class="fx-seg" data-group="sex">${[['male', 'Male'], ['female', 'Female']].map(([v, l]) => `<button class="${pr.sex === v ? 'on' : ''}" data-pv="${v}">${l}</button>`).join('')}</div>
        <div class="bd-form3"><label>Age<input type="number" id="pl-age" inputmode="numeric" min="13" max="100" value="${pr.age}"></label>
          ${isLb() ? `<label>Height<span class="bd-ftin"><input type="number" id="pl-ft" inputmode="numeric" min="3" max="8" value="${ft}" aria-label="feet"><i>ft</i><input type="number" id="pl-in" inputmode="numeric" min="0" max="11" value="${inch}" aria-label="inches"><i>in</i></span></label>`
            : `<label>Height (cm)<input type="number" id="pl-cm" inputmode="numeric" value="${Math.round(pr.heightCm)}"></label>`}
          <label>Weight (${u})<input type="number" id="pl-w" inputmode="decimal" step="0.1" value="${wDef}"></label></div>
        <label>Activity<select id="pl-act">${ACT.map(([v, l, dsc]) => `<option value="${v}" ${pr.activity === v ? 'selected' : ''}>${l} — ${dsc}</option>`).join('')}</select></label>
        <div class="fx-label">Goal</div><div class="fx-seg" data-group="goal">${[['cut', '⬇ Lose'], ['maintain', '⟷ Maintain'], ['bulk', '⬆ Gain']].map(([v, l]) => `<button class="${pr.goal === v ? 'on' : ''}" data-pv="${v}">${l}</button>`).join('')}</div>
        <label ${pr.goal === 'maintain' ? 'hidden' : ''} id="pl-ratewrap">Rate<select id="pl-rate">${RATES().map((r) => `<option value="${r}" ${pr.rate === r ? 'selected' : ''}>${r} ${u} / week${pr.goal === 'bulk' && r > (isLb() ? 0.75 : 0.5) ? ' (aggressive)' : ''}</option>`).join('')}</select></label>
        <div class="fx-label">Macro split</div><div class="fx-seg bd-splits" data-group="split">${Object.entries(SPLITS).map(([k, [l, p, c, f]]) => `<button class="${pr.split === k ? 'on' : ''}" data-pv="${k}">${l}<small>${p}/${c}/${f}</small></button>`).join('')}</div>
      </div><div class="bd-planout" id="pl-out"></div></div>`;
    drawPlan();
  }
  function readPlan() {
    const pr = S.s.profile, v = (id) => num($(id) && $(id).value);
    pr.age = v('#pl-age') || pr.age;
    if ($('#pl-ft')) { const h = ((v('#pl-ft') || 0) * 12 + (v('#pl-in') || 0)) * CM_PER_IN; if (h > 90) pr.heightCm = r1(h); }
    else if (v('#pl-cm')) pr.heightCm = v('#pl-cm');
    pr.activity = v('#pl-act') || pr.activity; pr.rate = v('#pl-rate') || pr.rate;
    const w = v('#pl-w'); if (w) pr.weight = w;
    return pr;
  }
  function drawPlan() {
    const pr = readPlan(), w = num($('#pl-w').value), g = S.s.goals, u = g.unit;
    if (!w) { $('#pl-out').innerHTML = '<p class="muted">Enter your weight.</p>'; return; }
    const r = calcPlan(pr, w), obs = observedTDEE(), kgW = isLb() ? w / 2.2046 : w;
    $('#pl-out').innerHTML = `<div class="bd-planres">
        <div><span class="muted small">BMR</span><b>${r.bmr.toLocaleString()}</b></div><div><span class="muted small">TDEE</span><b>${r.tdee.toLocaleString()}</b></div>
        <div class="bd-target"><span class="muted small">Daily target</span><b>${r.target.toLocaleString()}</b><span class="muted small">${r.delta ? (r.delta < 0 ? '−' : '+') + Math.abs(r.delta) + ' kcal/day' : 'maintenance'}</span></div></div>
      ${r.floored ? `<p class="fx-err small">Target raised to a ${r.target} kcal safety floor — choose a slower rate.</p>` : ''}
      <div class="bd-macros">${[['p', 'Protein', r.p, r.sp], ['c', 'Carbs', r.c, r.sc], ['f', 'Fat', r.f, r.sf]].map(([k, l, gr, pc]) => `<div class="bd-mac ${k}"><b>${gr} g</b><span>${l} · ${pc}%</span></div>`).join('')}</div>
      <p class="small muted">Protein ≈ ${r1(r.p / kgW)} g/kg (${r1(r.p / (kgW * 2.2046))} g/lb) bodyweight. Mifflin-St Jeor estimate; real needs vary ±10%.</p>
      ${obs ? `<p class="small">📈 Your logs suggest an actual expenditure of <b>${obs.toLocaleString()} kcal</b> (${obs > r.tdee ? '+' : ''}${(obs - r.tdee).toLocaleString()} vs formula). <button class="link" data-act="useobs">Use observed</button></p>` : ''}
      <div class="bd-cur small muted">Current goals: ${g.cal} kcal · P${g.p} C${g.c} F${g.f}</div>
      <button class="btn primary bd-big fx-wide" data-act="apply" data-cal="${r.target}" data-p="${r.p}" data-c="${r.c}" data-f="${r.f}">Apply to my goals</button>`;
  }

  function bindBody() {
    main.oninput = (e) => { if (e.target.closest('#bd-plan')) { drawPlan(); S.save(); } };
    main.onchange = async (e) => {
      const t = e.target;
      if (t.closest('#bd-plan')) { drawPlan(); S.save(); if (t.id === 'pl-rate') renderPlan(); }
      else if (t.dataset.cmp) { bst[t.dataset.cmp] = t.value; drawPhotos(); }
      else if (t.id === 'ph-file') {
        const files = Array.from(t.files || []); if (!files.length) return;
        const date = $('#ph-date').value || today();
        try {
          for (const f of files) { const { blob, w, h } = await downscale(f); await PDB.put({ id: uid(), date, pose: bst.pose, blob, w, h, added: Date.now() }); }
          toast(files.length > 1 ? files.length + ' photos saved' : 'Photo saved');
        } catch (err) { toast('Could not save photo: ' + err.message, true); }
        bst.b = null; renderPhotos();
      }
    };
    main.onclick = async (e) => {
      const b = e.target.closest('button'); if (!b || !main.contains(b)) return;
      const ds = b.dataset, act = ds.act;
      if (act === 'wsave') {
        const w = num($('#bd-w').value), d = $('#bd-wdate').value || today();
        if (!w || w < 20 || w > 1000) return toast('Enter a valid weight', true);
        S.mergeDay(d, { weight: Math.round(w * 10) / 10 }); S.save(); toast('Weigh-in saved'); renderBody();
      } else if (act === 'gsave') {
        const g = num($('#bd-goal').value); if (g == null) delete S.s.goals.goalWeight; else S.s.goals.goalWeight = g;
        S.save(); toast(g == null ? 'Goal cleared' : 'Goal weight set'); renderBody();
      } else if (ds.delw) { if (confirm('Delete the weigh-in for ' + fmt(ds.delw) + '?')) { delete S.s.days[ds.delw].weight; S.save(); renderBody(); } }
      else if (ds.range) { bst.range = ds.range === 'all' ? 'all' : +ds.range; renderBody(); }
      else if (ds.metric) { bst.metric = ds.metric; renderMeas(); }
      else if (act === 'msave') {
        const date = $('#bm-date').value || today(), rec = {};
        MEAS.forEach(([k]) => { const v = num($('#bm-' + k).value); if (v != null && v > 0) rec[k] = r1(fromDisp(k, v)); });
        if (!Object.keys(rec).length) return toast('Enter at least one measurement', true);
        const ex = S.s.measurements.find((m) => m.date === date);
        if (ex) Object.assign(ex, rec); else S.s.measurements.push({ id: uid(), date, ...rec });
        S.save(); toast('Measurements saved'); renderMeas();
      } else if (ds.delm) { if (confirm('Delete these measurements?')) { S.s.measurements = S.s.measurements.filter((m) => m.id !== ds.delm); S.save(); renderMeas(); } }
      else if (ds.pose) { bst.pose = ds.pose; $$('.bd-pose button').forEach((x) => x.classList.toggle('on', x === b)); }
      else if (ds.seta || ds.setb) { if (ds.seta) bst.a = ds.seta; else bst.b = ds.setb; drawPhotos(); }
      else if (ds.delph) { if (confirm('Delete this photo?')) { await PDB.del(ds.delph); toast('Photo deleted'); renderPhotos(); } }
      else if (ds.pv) {
        const grp = b.parentElement.dataset.group; S.s.profile[grp] = ds.pv;
        if (grp === 'goal') { $('#pl-ratewrap').hidden = ds.pv === 'maintain'; }
        $$('button', b.parentElement).forEach((x) => x.classList.toggle('on', x === b)); S.save(); grp === 'goal' ? renderPlan() : drawPlan();
      } else if (act === 'useobs') {
        const obs = observedTDEE(), pr = S.s.profile, r = calcPlan(pr, num($('#pl-w').value));
        const target = Math.round((obs + r.delta) / 10) * 10, [, sp, sc, sf] = SPLITS[pr.split];
        applyGoals({ cal: target, p: Math.round((target * sp) / 400), c: Math.round((target * sc) / 400), f: Math.round((target * sf) / 900) });
      } else if (act === 'apply') applyGoals({ cal: +ds.cal, p: +ds.p, c: +ds.c, f: +ds.f });
    };
  }
  function applyGoals(g) { Object.assign(S.s.goals, g); S.save(); toast(`Goals updated: ${g.cal} kcal · P${g.p} C${g.c} F${g.f}`); drawPlan(); }

  /* ================= register ================= */
  window.addEventListener('app:leave', () => { clearInterval(fastTimer); fastTimer = null; stopScan(); closeSheet(); revoke(); main.onkeydown = null; });
  window.App.register('nutrition', foodView, { label: 'Food', icon: '🥗', order: 30 });
  window.App.register('body', bodyView, { label: 'Body', icon: '⚖️', order: 35 });
  window.BodyModule = { trendData, observedTDEE, PhotoDB: PDB };
})();
