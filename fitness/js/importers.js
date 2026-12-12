/* Data importers: Apple Health export (export.zip or export.xml), Whoop CSV export, Whoop API (via proxy). */
(function () {
  const { dateStr } = window.U;

  /* ---------------- Apple Health ---------------- */

  // Read export.xml out of Apple's export.zip using the browser's native deflate decoder (streams; no full load).
  async function zipEntryStream(file, match) {
    const tailLen = Math.min(file.size, 70000);
    const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
    let eocd = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('Not a valid zip file');
    let cdSize = tail.getUint32(eocd + 12, true), cdOff = tail.getUint32(eocd + 16, true);
    if (cdOff === 0xffffffff || cdSize === 0xffffffff) {
      // Zip64: locator sits 20 bytes before EOCD
      const loc = eocd - 20;
      if (tail.getUint32(loc, true) !== 0x07064b50) throw new Error('Unsupported zip64 file');
      const z64off = Number(tail.getBigUint64(loc + 8, true));
      const z = new DataView(await file.slice(z64off, z64off + 56).arrayBuffer());
      cdSize = Number(z.getBigUint64(40, true)); cdOff = Number(z.getBigUint64(48, true));
    }
    const cd = new DataView(await file.slice(cdOff, cdOff + cdSize).arrayBuffer());
    const dec = new TextDecoder();
    for (let p = 0; p + 46 <= cd.byteLength && cd.getUint32(p, true) === 0x02014b50;) {
      const method = cd.getUint16(p + 10, true);
      let csize = cd.getUint32(p + 20, true), usize = cd.getUint32(p + 24, true);
      const nlen = cd.getUint16(p + 28, true), xlen = cd.getUint16(p + 30, true), clen = cd.getUint16(p + 32, true);
      let lho = cd.getUint32(p + 42, true);
      const name = dec.decode(new Uint8Array(cd.buffer, p + 46, nlen));
      // zip64 extra field
      let x = p + 46 + nlen; const xend = x + xlen;
      while (x + 4 <= xend) {
        const id = cd.getUint16(x, true), sz = cd.getUint16(x + 2, true);
        if (id === 1) {
          let q = x + 4;
          if (usize === 0xffffffff) { usize = Number(cd.getBigUint64(q, true)); q += 8; }
          if (csize === 0xffffffff) { csize = Number(cd.getBigUint64(q, true)); q += 8; }
          if (lho === 0xffffffff) { lho = Number(cd.getBigUint64(q, true)); }
        }
        x += 4 + sz;
      }
      if (match(name)) {
        const lh = new DataView(await file.slice(lho, lho + 30).arrayBuffer());
        const start = lho + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
        const raw = file.slice(start, start + csize).stream();
        if (method === 0) return { stream: raw, size: csize };
        if (method !== 8) throw new Error('Unsupported zip compression');
        if (typeof DecompressionStream === 'undefined') throw new Error('Your browser cannot unzip. Unzip the export and choose export.xml instead.');
        return { stream: raw.pipeThrough(new DecompressionStream('deflate-raw')), size: usize };
      }
      p += 46 + nlen + xlen + clen;
    }
    throw new Error('export.xml not found in zip');
  }

  async function* lines(stream, size, onProgress) {
    const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '', read = 0, lastTick = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      read += value.length; buf += value;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { yield buf.slice(0, i); buf = buf.slice(i + 1); }
      if (onProgress && read - lastTick > 2e6) { lastTick = read; onProgress(Math.min(0.99, read / size)); await new Promise((r) => setTimeout(r)); }
    }
    if (buf) yield buf;
  }

  const attrs = (line) => { const o = {}; line.replace(/(\w+)="([^"]*)"/g, (_, k, v) => { o[k] = v; }); return o; };
  const WANT = {
    HKQuantityTypeIdentifierStepCount: 'steps',
    HKQuantityTypeIdentifierActiveEnergyBurned: 'activeCal',
    HKQuantityTypeIdentifierRestingHeartRate: 'rhr',
    HKQuantityTypeIdentifierHeartRateVariabilitySDNN: 'hrv',
    HKQuantityTypeIdentifierBodyMass: 'weight',
    HKCategoryTypeIdentifierSleepAnalysis: 'sleep',
    HKQuantityTypeIdentifierDietaryEnergyConsumed: 'f_cal',
    HKQuantityTypeIdentifierDietaryProtein: 'f_p',
    HKQuantityTypeIdentifierDietaryCarbohydrates: 'f_c',
    HKQuantityTypeIdentifierDietaryFatTotal: 'f_f'
  };
  const SUM = new Set(['steps', 'activeCal', 'sleep', 'f_cal', 'f_p', 'f_c', 'f_f']);
  const ahDate = (s) => s.slice(0, 10);
  const ahTime = (s) => new Date(s.replace(' ', 'T').replace(/ ([+-]\d\d)(\d\d)$/, '$1:$2')).getTime();
  const prettyType = (t) => (t || '').replace('HKWorkoutActivityType', '').replace(/([a-z])([A-Z])/g, '$1 $2') || 'Workout';

  async function importAppleHealth(file, { sinceDays = 365, onProgress } = {}) {
    let src;
    if (/\.zip$/i.test(file.name)) src = await zipEntryStream(file, (n) => /(^|\/)export\.xml$/.test(n));
    else src = { stream: file.stream(), size: file.size };
    const since = dateStr(new Date(Date.now() - sinceDays * 864e5));
    const unit = window.Store.s.goals.unit;
    // agg[date][metric][source] = {sum, n, last}
    const agg = {};
    const workouts = [];
    let cur = null;
    const add = (date, metric, source, v) => {
      const d = agg[date] || (agg[date] = {});
      const m = d[metric] || (d[metric] = {});
      const s = m[source] || (m[source] = { sum: 0, n: 0, last: 0 });
      s.sum += v; s.n++; s.last = v;
    };
    let count = 0;
    for await (const raw of lines(src.stream, src.size, onProgress)) {
      const line = raw.trim();
      if (cur) {
        if (line.startsWith('<WorkoutStatistics') && line.includes('ActiveEnergyBurned')) { const a = attrs(line); cur.calories = Math.round(+a.sum || 0); }
        else if (line.startsWith('<WorkoutStatistics') && line.includes('HeartRate"')) { const a = attrs(line); if (a.average) cur.avgHR = Math.round(+a.average); }
        else if (line.startsWith('</Workout>')) { workouts.push(cur); cur = null; }
        continue;
      }
      if (line.startsWith('<Record ')) {
        const tm = line.match(/type="([^"]+)"/);
        const metric = tm && WANT[tm[1]];
        if (!metric) continue;
        const a = attrs(line);
        let date = ahDate(a.startDate);
        if (metric === 'sleep') {
          if (!/Asleep/.test(a.value || '')) continue;
          date = ahDate(a.endDate);
          if (date < since) continue;
          add(date, 'sleep', a.sourceName, (ahTime(a.endDate) - ahTime(a.startDate)) / 36e5);
        } else {
          if (date < since) continue;
          let v = parseFloat(a.value);
          if (isNaN(v)) continue;
          if (metric === 'weight') { const kg = /kg/i.test(a.unit); v = unit === 'kg' ? (kg ? v : v / 2.2046) : (kg ? v * 2.2046 : v); }
          if (metric === 'activeCal' && a.unit === 'kJ') v /= 4.184;
          add(date, metric, a.sourceName, v);
        }
        count++;
      } else if (line.startsWith('<Workout ')) {
        const a = attrs(line);
        const date = ahDate(a.startDate);
        if (date < since) continue;
        let dur = parseFloat(a.duration) || 0;
        if (a.durationUnit === 'sec' || a.durationUnit === 's') dur /= 60;
        if (a.durationUnit === 'hr') dur *= 60;
        const w = { id: 'ah-' + a.startDate, date, name: prettyType(a.workoutActivityType), source: 'Apple Health',
          duration: Math.round(dur), calories: a.totalEnergyBurned ? Math.round(+a.totalEnergyBurned) : null, exercises: [] };
        if (line.endsWith('/>')) workouts.push(w); else cur = w;
      }
    }
    // Reduce: sums take the max across sources (avoids iPhone + Watch double counting); others average/last.
    const S = window.Store;
    let days = 0;
    for (const date in agg) {
      const d = agg[date], out = {};
      for (const metric in d) {
        const per = Object.values(d[metric]);
        if (SUM.has(metric)) out[metric] = Math.max(...per.map((s) => s.sum));
        else if (metric === 'weight') out[metric] = per[per.length - 1].last;
        else { const t = per.reduce((a, s) => a + s.sum, 0), n = per.reduce((a, s) => a + s.n, 0); out[metric] = t / n; }
      }
      S.mergeDay(date, {
        steps: out.steps != null ? Math.round(out.steps) : null,
        activeCal: out.activeCal != null ? Math.round(out.activeCal) : null,
        rhr: out.rhr != null ? Math.round(out.rhr) : null,
        hrv: out.hrv != null ? Math.round(out.hrv) : null,
        weight: out.weight != null ? Math.round(out.weight * 10) / 10 : null,
        sleep: out.sleep != null ? Math.round(Math.min(out.sleep, 16) * 10) / 10 : null
      });
      if (out.f_cal) S.upsert('meals', { id: 'ah-food-' + date, date, meal: 'Synced', name: 'Apple Health nutrition (daily total)', source: 'Apple Health',
        cal: Math.round(out.f_cal), p: Math.round(out.f_p || 0), c: Math.round(out.f_c || 0), f: Math.round(out.f_f || 0) });
      days++;
    }
    workouts.forEach((w) => S.upsert('workouts', w));
    S.s.meta.appleLastImport = new Date().toISOString();
    S.save();
    return { days, workouts: workouts.length, records: count };
  }

  /* ---------------- Whoop CSV export ---------------- */

  function parseCSV(text) {
    const rows = []; let row = [], f = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
      else if (c === '"') q = true;
      else if (c === ',') { row.push(f); f = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(f); rows.push(row); row = []; f = ''; }
      else f += c;
    }
    if (f || row.length) { row.push(f); rows.push(row); }
    return rows.filter((r) => r.some((x) => x.trim() !== ''));
  }

  // Whoop cycles start at sleep onset; shifting 12h lands on the calendar day the cycle mostly covers.
  const cycleDate = (s) => { const t = new Date(s.replace(' ', 'T')); return isNaN(t) ? null : dateStr(new Date(t.getTime() + 12 * 36e5)); };
  const localDate = (s) => { const t = new Date(s.replace(' ', 'T')); return isNaN(t) ? null : dateStr(t); };

  async function importWhoopCSV(files) {
    const S = window.Store; const res = { days: 0, workouts: 0, sleeps: 0 };
    for (const file of files) {
      const rows = parseCSV(await file.text());
      if (rows.length < 2) continue;
      const head = rows[0].map((h) => h.toLowerCase());
      const col = (...keys) => head.findIndex((h) => keys.every((k) => h.includes(k)));
      const num = (r, i) => (i >= 0 && r[i] !== '' ? parseFloat(r[i]) : null);
      const iStart = col('cycle start'), iRec = col('recovery score'), iWS = col('workout start'), iSleepOn = col('sleep onset');
      if (iWS >= 0) {
        const iDur = col('duration'), iName = col('activity name'), iStrain = col('activity strain'), iCal = col('energy burned'), iHR = col('average hr');
        for (const r of rows.slice(1)) {
          const date = localDate(r[iWS]); if (!date) continue;
          S.upsert('workouts', { id: 'wh-' + r[iWS], date, name: r[iName] || 'Whoop workout', source: 'Whoop', duration: Math.round(num(r, iDur) || 0),
            calories: num(r, iCal) != null ? Math.round(num(r, iCal)) : null, strain: num(r, iStrain), avgHR: num(r, iHR), exercises: [] });
          res.workouts++;
        }
      } else if (iRec >= 0 || col('day strain') >= 0) {
        const iRhr = col('resting heart rate'), iHrv = col('heart rate variability'), iStrain = col('day strain'), iCal = col('energy burned'), iAsleep = col('asleep duration');
        for (const r of rows.slice(1)) {
          const date = cycleDate(r[iStart] || ''); if (!date) continue;
          S.mergeDay(date, { recovery: num(r, iRec), w_rhr: num(r, iRhr), w_hrv: num(r, iHrv), strain: num(r, iStrain),
            w_kcal: num(r, iCal) != null ? Math.round(num(r, iCal)) : null, w_sleep: num(r, iAsleep) != null ? Math.round(num(r, iAsleep) / 6) / 10 : null });
          res.days++;
        }
      } else if (iSleepOn >= 0) {
        const iWake = col('wake onset'), iAsleep = col('asleep duration'), iNap = col('nap');
        for (const r of rows.slice(1)) {
          if (iNap >= 0 && /true/i.test(r[iNap])) continue;
          const date = localDate(r[iWake] || ''); if (!date || iAsleep < 0) continue;
          S.mergeDay(date, { w_sleep: Math.round(num(r, iAsleep) / 6) / 10 }); res.sleeps++;
        }
      }
    }
    S.s.meta.whoopCsvImport = new Date().toISOString();
    S.save();
    return res;
  }

  /* ---------------- Whoop API via your proxy (see integrations/README.md) ---------------- */

  const Whoop = {
    connect() {
      const w = window.Store.s.whoop;
      if (!w.proxy) throw new Error('Set your Whoop proxy URL first');
      location.href = w.proxy.replace(/\/$/, '') + '/login?return=' + encodeURIComponent(location.href.split('#')[0]);
    },
    // Called on page load: proxy redirects back with tokens in the URL fragment.
    captureTokens() {
      const h = new URLSearchParams(location.hash.slice(1));
      if (!h.get('whoop_access')) return false;
      const w = window.Store.s.whoop;
      w.access = h.get('whoop_access'); w.refresh = h.get('whoop_refresh') || w.refresh;
      w.expires = Date.now() + (+h.get('whoop_expires_in') || 3600) * 1000;
      window.Store.save();
      history.replaceState(null, '', location.pathname + '#health');
      return true;
    },
    disconnect() { Object.assign(window.Store.s.whoop, { access: '', refresh: '', expires: 0 }); window.Store.save(); },
    async token() {
      const w = window.Store.s.whoop;
      if (w.access && Date.now() < w.expires - 60000) return w.access;
      if (!w.refresh) throw new Error('Whoop not connected');
      const r = await fetch(w.proxy.replace(/\/$/, '') + '/refresh', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: w.refresh }) });
      if (!r.ok) { Whoop.disconnect(); throw new Error('Whoop session expired — reconnect'); }
      const j = await r.json();
      w.access = j.access_token; w.refresh = j.refresh_token || w.refresh; w.expires = Date.now() + (j.expires_in || 3600) * 1000;
      window.Store.save();
      return w.access;
    },
    async all(path, days) {
      const base = window.Store.s.whoop.proxy.replace(/\/$/, '') + '/api/developer/v2/' + path;
      const start = new Date(Date.now() - days * 864e5).toISOString();
      let next = null, out = [];
      for (let page = 0; page < 40; page++) {
        const u = base + '?limit=25&start=' + encodeURIComponent(start) + (next ? '&nextToken=' + encodeURIComponent(next) : '');
        const r = await fetch(u, { headers: { Authorization: 'Bearer ' + (await Whoop.token()) } });
        if (!r.ok) throw new Error('Whoop API ' + r.status + ' on ' + path);
        const j = await r.json();
        out = out.concat(j.records || []);
        next = j.next_token; if (!next) break;
      }
      return out;
    },
    async sync(days = 30) {
      const S = window.Store;
      const [cycles, recs, sleeps, wos] = await Promise.all([
        Whoop.all('cycle', days), Whoop.all('recovery', days), Whoop.all('activity/sleep', days), Whoop.all('activity/workout', days)]);
      for (const c of cycles) if (c.score) S.mergeDay(cycleDate(c.start), { strain: Math.round(c.score.strain * 10) / 10, w_kcal: Math.round(c.score.kilojoule / 4.184) });
      const sleepById = {};
      for (const s of sleeps) {
        sleepById[s.id] = s;
        if (s.nap || !s.score || !s.score.stage_summary) continue;
        const ss = s.score.stage_summary;
        S.mergeDay(dateStr(new Date(s.end)), { w_sleep: Math.round(((ss.total_in_bed_time_milli - ss.total_awake_time_milli) / 36e5) * 10) / 10 });
      }
      for (const r of recs) {
        if (!r.score) continue;
        const sl = sleepById[r.sleep_id];
        const date = dateStr(new Date(sl ? sl.end : r.created_at));
        S.mergeDay(date, { recovery: Math.round(r.score.recovery_score), w_rhr: Math.round(r.score.resting_heart_rate), w_hrv: Math.round(r.score.hrv_rmssd_milli) });
      }
      for (const w of wos) {
        const dur = Math.round((new Date(w.end) - new Date(w.start)) / 60000);
        S.upsert('workouts', { id: 'wh-' + w.id, date: dateStr(new Date(w.start)), name: w.sport_name ? w.sport_name.replace(/(^|-|_)(\w)/g, (_, a, b) => (a ? ' ' : '') + b.toUpperCase()) : 'Whoop workout',
          source: 'Whoop', duration: dur, strain: w.score ? Math.round(w.score.strain * 10) / 10 : null,
          calories: w.score ? Math.round(w.score.kilojoule / 4.184) : null, avgHR: w.score ? w.score.average_heart_rate : null, exercises: [] });
      }
      S.s.whoop.lastSync = new Date().toISOString();
      S.save();
      return { cycles: cycles.length, recoveries: recs.length, sleeps: sleeps.length, workouts: wos.length };
    }
  };

  window.Importers = { importAppleHealth, importWhoopCSV, Whoop };
})();
