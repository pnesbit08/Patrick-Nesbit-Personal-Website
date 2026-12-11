/* Local-first storage (browser localStorage) plus small date/format helpers. */
(function () {
  const KEY = 'fittrack.v1';
  const defaults = () => ({
    workouts: [],   // {id, date, name, source, duration, calories, strain, avgHR, exercises:[{id,name,sets:[{reps,weight}]}], notes}
    meals: [],      // {id, date, meal, name, cal, p, c, f, source}
    days: {},       // date -> {steps, activeCal, rhr, hrv, sleep, weight, recovery, strain, w_rhr, w_hrv, w_sleep, w_kcal}
    goals: { cal: 2400, p: 170, c: 250, f: 75, workoutsPerWeek: 4, steps: 10000, unit: 'lb' },
    savedMeals: [], // {id, name, items:[...]}
    whoop: { proxy: '', access: '', refresh: '', expires: 0, lastSync: null },
    meta: {}
  });

  let state;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || '{}');
    state = Object.assign(defaults(), raw);
    state.goals = Object.assign(defaults().goals, raw.goals || {});
    state.whoop = Object.assign(defaults().whoop, raw.whoop || {});
  } catch (e) { state = defaults(); }

  const listeners = new Set();
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); }
    catch (e) { alert('Storage is full. Export a backup and clear old imported data in Settings.'); }
    listeners.forEach((fn) => fn(state));
  }

  const pad = (n) => String(n).padStart(2, '0');
  const U = {
    uid: () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4),
    dateStr: (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
    today: () => U.dateStr(new Date()),
    addDays: (s, n) => { const d = U.parse(s); d.setDate(d.getDate() + n); return U.dateStr(d); },
    parse: (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); },
    fmt: (s, o) => U.parse(s).toLocaleDateString(undefined, o || { month: 'short', day: 'numeric' }),
    range: (end, n) => Array.from({ length: n }, (_, i) => U.addDays(end, i - n + 1)),
    round: (n, d = 0) => (n == null || isNaN(n) ? null : Math.round(n * 10 ** d) / 10 ** d),
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    e1rm: (w, r) => (r > 0 && w > 0 ? w * (1 + r / 30) : 0)
  };

  const Store = {
    get s() { return state; },
    save,
    on: (fn) => listeners.add(fn),
    day(date) { return state.days[date] || (state.days[date] = {}); },
    upsert(list, item) {
      const arr = state[list];
      const i = arr.findIndex((x) => x.id === item.id);
      if (i >= 0) arr[i] = Object.assign(arr[i], item); else arr.push(item);
    },
    remove(list, id) { state[list] = state[list].filter((x) => x.id !== id); save(); },
    mergeDay(date, fields) {
      const d = Store.day(date);
      for (const k in fields) if (fields[k] != null && !isNaN(fields[k])) d[k] = fields[k];
    },
    // Preferred value: Whoop for recovery-type metrics, Apple Health as fallback.
    metric(date, name) {
      const d = state.days[date] || {};
      const map = { rhr: ['w_rhr', 'rhr'], hrv: ['w_hrv', 'hrv'], sleep: ['w_sleep', 'sleep'], recovery: ['recovery'], strain: ['strain'], steps: ['steps'], weight: ['weight'], activeCal: ['activeCal', 'w_kcal'] };
      for (const k of map[name] || [name]) if (d[k] != null) return d[k];
      return null;
    },
    latest(name, from, days = 14) {
      for (let i = 0; i < days; i++) { const ds = U.addDays(from, -i); const v = Store.metric(ds, name); if (v != null) return { v, date: ds }; }
      return null;
    },
    replaceAll(obj) { state = Object.assign(defaults(), obj); save(); },
    reset() { state = defaults(); save(); }
  };

  window.Store = Store;
  window.U = U;
})();
