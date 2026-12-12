/* FitTrack exercise demos.
   A stylised athlete on a small 3D rig (x = forward, y = down, z = toward the viewer in side view),
   posed from keyframes, projected through a camera that can orbit between side and front views,
   and drawn as tapered SVG shapes. One shared requestAnimationFrame loop drives every mounted figure.

   Keyframe keys (degrees / world units, ~1.1 cm per unit, ground at y = 0):
     hx, hy        hip position ('world' anchor) — hip x for 'ground' anchor
     t, sp, nk     torso lean (0 upright, + forward), spine flexion (+ = curl forward), head nod
     air           height above the ground ('ground' anchor)
     ua fa th sh   limb angles: 0 = pointing down, 90 = forward, 180 = up, -90 = back
     uab fab tha sha  abduction (+ = away from the midline; seen in the front view)
     ft            foot angle (90 = flat, pointing forward); omitted = automatic
     gx gy gz      grip IK target (world; relative to the shoulder for the 'hands' anchor), gz = half width
     ax ay az      ankle IK target (world), az = half stance width
     eb kb ef kf   elbow/knee bend side (-1/1) and outward flare
   Prefix any limb key with l/r for one side (l = far side in the default view); bare = both sides. */
(function () {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const D2R = Math.PI / 180;
  const sin = (d) => Math.sin(d * D2R), cos = (d) => Math.cos(d * D2R);
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);
  const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

  /* ---------- body model ---------- */
  const LEN = { ua: 28, fa: 25, grip: 3.5, hand: 6.5, th: 41, sh: 40, neck: 6, head: 9 };
  const SHW = 12, HIPW = 7, TOE_OUT = 12;
  const RAD = { ua: [5.4, 3.9], fa: [4.1, 2.9], th: [8.4, 5.2], sh: [5.3, 3.2], hand: [3.1, 2.6], heel: 3.0, toe: 2.2 };
  // Torso profile along the spine: u (from hip), front depth, back depth, half width.
  const PROF = [[-10, 3, 5, 6], [-5, 6.5, 9.8, 11], [0, 7, 8.6, 11.8], [12, 6.2, 6.2, 9.6], [24, 8, 7.4, 11],
    [35, 11, 8.6, 13.8], [44, 8.4, 8.8, 15], [46, 7, 7.8, 13.8], [50, 4.2, 4.8, 7.5]];
  const I_HIP = 2, I_SH = 7, I_NECK = 8;

  const SIDE_KEYS = ['ua', 'fa', 'uab', 'fab', 'th', 'sh', 'tha', 'sha', 'ft', 'gx', 'gy', 'gz', 'ax', 'ay', 'az'];
  const DEFAULTS = { hx: 0, hy: -86.3, air: 0, t: 0, sp: 0, nk: 0, eb: -1, kb: 1, ef: 0, kf: 0.15 };
  const SIDE_DEFAULTS = { ua: 0, fa: 0, uab: 0, fab: 0, th: 0, sh: 0, tha: 0, sha: 0, ft: NaN, gx: NaN, gy: NaN, gz: SHW, ax: NaN, ay: NaN, az: HIPW };
  const KEYS = Object.keys(DEFAULTS).concat(...SIDE_KEYS.map((k) => ['l' + k, 'r' + k]));

  // Expand shorthand (ua -> lua & rua), carry values forward from the previous frame.
  function normalize(frames) {
    const prev = { ...DEFAULTS };
    for (const k in SIDE_DEFAULTS) prev['l' + k] = prev['r' + k] = SIDE_DEFAULTS[k];
    return frames.map((f) => {
      const o = { ...prev };
      for (const k of SIDE_KEYS) if (f[k] !== undefined) { o['l' + k] = f[k]; o['r' + k] = f[k]; }
      for (const k of KEYS) if (f[k] !== undefined) o[k] = f[k];
      for (const s of 'lr') {
        const has = (k) => f[k] !== undefined || f[s + k] !== undefined;
        if (has('uab') && !has('fab')) o[s + 'fab'] = o[s + 'uab'];
        if (has('tha') && !has('sha')) o[s + 'sha'] = o[s + 'tha'];
      }
      Object.assign(prev, o);
      return o;
    });
  }

  const torsoDir = (a) => [sin(a), -cos(a), 0];
  const torsoFront = (a) => [cos(a), sin(a), 0];
  const limbDir = (a, b, s) => { const cb = cos(b); return [sin(a) * cb, cos(a) * cb, s * sin(b)]; };
  const sagPerp = (v) => unit([v[1], -v[0], 0]);
  // The 'front' surface of a limb segment pointing along d (biceps / quads side).
  const anterior = (d) => { const a = Math.atan2(d[0], d[1]); return [Math.cos(a), -Math.sin(a), 0]; };

  // Two-bone IK: root -> mid -> end, mid pushed toward `pole`.
  function ik(root, target, a, b, pole) {
    const v = sub(target, root);
    let d = len(v);
    const vh = d > 1e-6 ? mul(v, 1 / d) : [0, 1, 0];
    d = clamp(d, Math.abs(a - b) + 0.01, a + b - 0.001);
    const along = (a * a - b * b + d * d) / (2 * d), h = Math.sqrt(Math.max(0, a * a - along * along));
    let pp = sub(pole, mul(vh, dot(pole, vh)));
    if (len(pp) < 1e-4) pp = sagPerp(vh);
    pp = unit(pp);
    return [add(add(root, mul(vh, along)), mul(pp, h)), add(root, mul(vh, d))];
  }

  /* Solve all joints for pose p. Returns 3D points (y down, ground y = 0). */
  function solve(p, anim) {
    const ang = (u) => p.t + p.sp * smooth((u - 8) / 30);
    const P = new Array(PROF.length), A = PROF.map((r) => ang(r[0]));
    P[I_HIP] = [p.hx, p.hy, 0];
    for (let i = I_HIP + 1; i < PROF.length; i++) {
      const du = PROF[i][0] - PROF[i - 1][0], d = torsoDir(ang((PROF[i][0] + PROF[i - 1][0]) / 2));
      P[i] = add(P[i - 1], mul(d, du));
    }
    for (let i = I_HIP - 1; i >= 0; i--) {
      const du = PROF[i + 1][0] - PROF[i][0], d = torsoDir(ang((PROF[i][0] + PROF[i + 1][0]) / 2));
      P[i] = sub(P[i + 1], mul(d, du));
    }
    const S = P[I_SH], Nk = P[I_NECK];
    const ha = ang(50) + p.nk;
    const neckTop = add(Nk, mul(torsoDir(ang(50) + p.nk * 0.5), LEN.neck));
    const head = add(neckTop, mul(torsoDir(ha), LEN.head * 0.8));
    // Prop-driven grip targets
    const fS = torsoFront(A[I_SH]);
    let auto = null;
    const g = anim.grip;
    if (g === 'bar-back') auto = add(add(S, mul(torsoDir(A[I_SH]), 2.5)), mul(fS, -8.6));
    else if (g === 'chest') auto = add(P[5], mul(torsoFront(A[5]), PROF[5][1] + (anim.chestGap || 8)));
    else if (g === 'hip') auto = add(P[I_HIP], mul(torsoFront(A[I_HIP]), PROF[I_HIP][1] + 3.5));
    const J = { P, A, S, Nk, neckTop, head, ha, arms: {}, legs: {}, bar: auto };
    for (const s of [-1, 1]) {
      const k = s < 0 ? 'l' : 'r';
      // arm
      const sh = add(S, [0, 0, s * SHW]);
      let el, gp, fd;
      const gx = p[k + 'gx'];
      if (auto || !isNaN(gx)) {
        let T;
        if (auto) T = [auto[0], auto[1], s * p[k + 'gz']];
        else if (anim.anchor === 'hands') T = [sh[0] + gx, sh[1] + p[k + 'gy'], s * p[k + 'gz']];
        else T = [gx, p[k + 'gy'], s * p[k + 'gz']];
        const pole = add(mul(sagPerp(sub(T, sh)), p.eb), [0, 0, s * p.ef]);
        [el, gp] = ik(sh, T, LEN.ua, LEN.fa + LEN.grip, pole);
        fd = unit(sub(gp, el));
      } else {
        el = add(sh, mul(limbDir(p[k + 'ua'], p[k + 'uab'], s), LEN.ua));
        fd = limbDir(p[k + 'fa'], p[k + 'fab'], s);
        gp = add(el, mul(fd, LEN.fa + LEN.grip));
      }
      const wr = add(el, mul(fd, LEN.fa));
      const ud = unit(sub(el, sh));
      J.arms[k] = { s, sh, el, wr, grip: gp, end: add(wr, mul(fd, LEN.hand)), fd, ud, uaAnt: anterior(ud), faAnt: anterior(fd) };
      // leg
      const hp = add(P[I_HIP], [0, 0, s * HIPW]);
      let kn, an;
      if (!isNaN(p[k + 'ax'])) {
        const T = [p[k + 'ax'], p[k + 'ay'], s * p[k + 'az']];
        const pole = add(mul(sagPerp(sub(T, hp)), p.kb), [0, 0, s * p.kf]);
        [kn, an] = ik(hp, T, LEN.th, LEN.sh, pole);
      } else {
        kn = add(hp, mul(limbDir(p[k + 'th'], p[k + 'tha'], s), LEN.th));
        an = add(kn, mul(limbDir(p[k + 'sh'], p[k + 'sha'], s), LEN.sh));
      }
      const td = unit(sub(kn, hp)), sd = unit(sub(an, kn));
      const shinAng = Math.atan2(sd[0], sd[1]) / D2R;
      const ft = isNaN(p[k + 'ft']) ? clamp(90, shinAng + 55, shinAng + 125) : p[k + 'ft'];
      const fdir = [sin(ft) * cos(TOE_OUT), cos(ft), s * sin(ft) * sin(TOE_OUT)], dn = [-cos(ft), sin(ft), 0];
      J.legs[k] = { s, hp, kn, an, td, sd,
        heel: add(add(an, mul(dn, 2.4)), mul(fdir, -3)), toe: add(add(an, mul(dn, 3.2)), mul(fdir, 12)),
        thAnt: anterior(td), shAnt: anterior(sd) };
    }
    // anchoring
    let dx = 0, dy = 0;
    const anchor = anim.anchor || 'ground';
    if (anchor === 'ground') {
      let maxY = -Infinity;
      const c = (y) => { if (y > maxY) maxY = y; };
      for (const k of 'lr') {
        const a = J.arms[k], l = J.legs[k];
        c(l.heel[1] + RAD.heel); c(l.toe[1] + RAD.toe); c(l.kn[1] + RAD.th[1]);
        c(a.end[1] + RAD.hand[1]); c(a.el[1] + RAD.ua[1]);
      }
      c(head[1] + LEN.head);
      PROF.forEach((r, i) => { const fy = sin(A[i]); c(P[i][1] + Math.abs(fy) * (fy > 0 ? r[1] : r[2])); });
      dy = (anim.ground || 0) - p.air - maxY;
    } else if (anchor === 'hands') {
      const at = anim.at || [0, -178];
      const m = mul(add(J.arms.l.grip, J.arms.r.grip), 0.5);
      dx = at[0] - m[0]; dy = at[1] - m[1];
    }
    if (dx || dy) translate(J, [dx, dy, 0]);
    return J;
  }

  function translate(J, d) {
    const POS = ['sh', 'el', 'wr', 'grip', 'end', 'hp', 'kn', 'an', 'heel', 'toe'];
    const mv = (o) => { for (const k of POS) if (o[k]) o[k] = add(o[k], d); };
    J.P = J.P.map((q) => add(q, d));
    J.S = J.P[I_SH]; J.Nk = J.P[I_NECK];
    J.neckTop = add(J.neckTop, d); J.head = add(J.head, d);
    if (J.bar) J.bar = add(J.bar, d);
    for (const k of 'lr') { mv(J.arms[k]); mv(J.legs[k]); }
  }

  /* ---------- timeline ---------- */
  const ease = (x) => 0.5 - 0.5 * Math.cos(Math.PI * x);
  function timeline(anim, n) {
    const segs = [], fr = anim.frames;
    const dOut = (i) => fr[i].d || anim.dur || 1000;
    const dBack = (i) => fr[i].db || anim.dur2 || anim.dur || 1000;
    const hold = anim.hold || [0, 0];
    if (n === 1) segs.push({ a: 0, b: 0, dur: anim.dur || 2000, dir: 'hold' });
    else if (anim.loop === 'cycle') for (let i = 0; i < n; i++) segs.push({ a: i, b: (i + 1) % n, dur: dOut(i), dir: 'cycle' });
    else {
      for (let i = 0; i < n - 1; i++) segs.push({ a: i, b: i + 1, dur: dOut(i), dir: 'out' });
      if (hold[1]) segs.push({ a: n - 1, b: n - 1, dur: hold[1], dir: 'end' });
      for (let i = n - 1; i > 0; i--) segs.push({ a: i, b: i - 1, dur: dBack(i - 1), dir: 'back' });
      if (hold[0]) segs.push({ a: 0, b: 0, dur: hold[0], dir: 'start' });
    }
    let t = 0;
    for (const s of segs) { s.t0 = t; t += s.dur; }
    return { segs, total: t };
  }

  const DEFAULT_PHASES = {
    out: { out: 'Lift', back: 'Lower – 2s', end: 'Squeeze', start: 'Reset' },
    back: { out: 'Lower – 2s', back: 'Drive up', end: 'Pause', start: 'Brace' },
    hold: { hold: 'Hold & breathe', out: 'Hold & breathe', back: 'Hold & breathe', cycle: 'Hold & breathe' },
    stretch: { hold: 'Breathe into it', out: 'Ease in', back: 'Ease out', end: 'Hold', start: 'Relax', cycle: 'Breathe into it' },
    cycle: { cycle: 'Keep the rhythm' }
  };
  function phaseLabel(anim, seg, fr) {
    const custom = anim.phases || {};
    if (seg.dir === 'cycle' && fr[seg.a].label) return fr[seg.a].label;
    if (custom[seg.dir]) return custom[seg.dir];
    const d = DEFAULT_PHASES[anim.effort || 'out'] || DEFAULT_PHASES.out;
    return d[seg.dir] || DEFAULT_PHASES.cycle.cycle;
  }
  function activation(anim, dir) {
    const e = anim.effort || 'out';
    if (e === 'hold' || e === 'stretch') return 0.8;
    if (dir === 'cycle' || dir === 'hold') return 0.85;
    if (dir === e) return 1;
    if ((dir === 'end' && e === 'out') || (dir === 'start' && e === 'back')) return 0.8;
    return 0.38;
  }

  function sample(m, time) {
    const { segs, total } = m.tl, fr = m.frames;
    let tt = ((time % total) + total) % total, seg = segs[segs.length - 1];
    for (const s of segs) if (tt < s.t0 + s.dur) { seg = s; break; }
    const f = clamp((tt - seg.t0) / seg.dur, 0, 1);
    const e = m.ex.anim.ease === 'linear' ? f : ease(f);
    const a = fr[seg.a], b = fr[seg.b], o = {};
    for (const k of KEYS) { const x = a[k], y = b[k]; o[k] = x + (y - x) * e; if (isNaN(o[k])) o[k] = isNaN(x) ? y : x; }
    return { pose: o, seg, f, rep: Math.floor(time / total) };
  }

  /* ---------- muscles ---------- */
  const MUSCLES = {
    chest: 'Chest', delts: 'Shoulders', biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', abs: 'Abs', obliques: 'Obliques',
    traps: 'Traps', lats: 'Lats', 'lower-back': 'Lower back', glutes: 'Glutes', 'hip-flexors': 'Hip flexors', quads: 'Quads',
    hamstrings: 'Hamstrings', adductors: 'Adductors', calves: 'Calves', heart: 'Heart & lungs'
  };
  // Torso overlays: spine range, direction (front/back component, lateral component), size.
  const TORSO_M = {
    chest: { u: [30, 43], f: 1, z: 0.42, w: 5.2 }, abs: { u: [5, 28], f: 1, z: 0, w: 4.6 },
    obliques: { u: [8, 26], f: 0.25, z: 0.85, w: 3 }, lats: { u: [22, 42], f: -0.7, z: 0.6, w: 4.4 },
    traps: { u: [40, 51], f: -0.85, z: 0.3, w: 4 }, 'lower-back': { u: [2, 20], f: -1, z: 0.28, w: 3.4 },
    glutes: { u: [-9, 5], f: -1, z: 0.45, w: 5.6 }, 'hip-flexors': { u: [-4, 6], f: 1, z: 0.55, w: 3 },
    heart: { u: [33, 40], f: 1, z: -0.3, w: 3.2 }
  };
  const LIMB_M = {
    quads: ['leg', 'th', 0.12, 0.92, 1], hamstrings: ['leg', 'th', 0.15, 0.9, -1], adductors: ['leg', 'th', 0.08, 0.6, 2],
    calves: ['leg', 'sh', 0.06, 0.55, -1], delts: ['arm', 'ua', -0.12, 0.4, 0], biceps: ['arm', 'ua', 0.28, 0.92, 1],
    triceps: ['arm', 'ua', 0.22, 0.92, -1], forearms: ['arm', 'fa', 0.04, 0.7, 0]
  };

  /* ---------- svg helpers ---------- */
  function el(tag, attrs, parent) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  const f1 = (x) => (Math.round(x * 10) / 10).toString();
  const pt = (p) => f1(p[0]) + ' ' + f1(p[1]);
  function capsule(A, B, rA, rB, b1 = 0, b2 = 0, at = 0.5) {
    let dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy);
    if (l < 0.01) { dx = 0; dy = 1; l = 1; }
    const nx = -dy / l, ny = dx / l;
    const mx = A[0] + (B[0] - A[0]) * at, my = A[1] + (B[1] - A[1]) * at, rm = rA + (rB - rA) * at;
    const k1 = rm + 2 * b1, k2 = rm + 2 * b2;
    return 'M' + pt([A[0] + nx * rA, A[1] + ny * rA]) + 'Q' + pt([mx + nx * k1, my + ny * k1]) + ' ' + pt([B[0] + nx * rB, B[1] + ny * rB]) +
      'A' + f1(rB) + ' ' + f1(rB) + ' 0 0 0 ' + pt([B[0] - nx * rB, B[1] - ny * rB]) +
      'Q' + pt([mx - nx * k2, my - ny * k2]) + ' ' + pt([A[0] - nx * rA, A[1] - ny * rA]) +
      'A' + f1(rA) + ' ' + f1(rA) + ' 0 0 0 ' + pt([A[0] + nx * rA, A[1] + ny * rA]) + 'Z';
  }
  function lens(A, B, w, off) {
    const dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
    const a = [A[0] + off[0], A[1] + off[1]], b = [B[0] + off[0], B[1] + off[1]], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return 'M' + pt(a) + 'Q' + pt([m[0] + nx * w * 2, m[1] + ny * w * 2]) + ' ' + pt(b) + 'Q' + pt([m[0] - nx * w * 2, m[1] - ny * w * 2]) + ' ' + pt(a) + 'Z';
  }
  function smoothClosed(pts) {
    const n = pts.length;
    let d = 'M' + pt(pts[0]);
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      d += 'C' + pt([p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6]) + ' ' + pt([p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6]) + ' ' + pt(p2);
    }
    return d + 'Z';
  }

  /* ---------- camera ---------- */
  const VIEWS = { side: 12, '3/4': 42, front: 90 };
  function cam(theta) {
    const c = cos(theta), s = sin(theta);
    return { c, s, p: (q) => [q[0] * c - q[2] * s, q[1]], depth: (q) => q[0] * s + q[2] * c, v: (q) => [q[0] * c - q[2] * s, q[1]] };
  }

  /* ---------- props ---------- */
  const C_FRAME = '#3a414c', C_PAD = '#566070', C_STEEL = '#a3adba';
  function staticProps(anim) {
    const L = [], props = anim.props || [];
    const box = (x, y, z, cls, rx) => L.push({ t: 'box', x, y, z, cls, rx });
    const line = (a, b, cls, w) => L.push({ t: 'line', a, b, cls, w });
    const has = (p) => props.includes(p);
    if (has('mat')) box([-88, 88], [-2.2, 0], [-30, 30], 'fp-mat', 1.5);
    if (has('platform')) box([-82, 82], [-2.5, 0], [-60, 60], 'fp-platform', 1);
    if (has('rack')) {
      for (const x of [-30, 34]) { line([x, 0, -46], [x, -182, -46], 'fp-frame', 5); line([x, 0, 46], [x, -182, 46], 'fp-frame', 5); }
      line([-30, -182, -46], [34, -182, -46], 'fp-frame', 4);
      line([-30, -62, -46], [34, -62, -46], 'fp-steel-thin', 2.5); line([-30, -62, 46], [34, -62, 46], 'fp-steel-thin', 2.5);
    }
    if (has('bench') || has('bench-press-rack')) {
      const bx = anim.benchX || 0;
      if (has('bench-press-rack')) for (const z of [-44, 44]) { line([-42 + bx, 0, z], [-42 + bx, -118, z], 'fp-frame', 4); line([-42 + bx, -110, z], [-34 + bx, -110, z], 'fp-frame', 3); }
      box([-52 + bx, -47 + bx], [-34, 0], [-10, 10], 'fp-frame'); box([26 + bx, 31 + bx], [-34, 0], [-10, 10], 'fp-frame');
      box([-62 + bx, 38 + bx], [-41, -34], [-12, 12], 'fp-pad', 2.5);
    }
    if (has('incline')) {
      box([-2, 3], [-38, 0], [-9, 9], 'fp-frame'); box([-42, -37], [-30, 0], [-9, 9], 'fp-frame');
      line([-44, -28, 0], [3, -28, 0], 'fp-frame', 4);
      box([0, 30], [-44, -37], [-12, 12], 'fp-pad', 2.5);
      L.push({ t: 'quad', pts: [[4, -44], [-52, -100], [-57, -95], [-1, -39]], cls: 'fp-pad' });
    }
    if (has('pullbar')) {
      for (const z of [-56, 56]) { line([-58, 0, z], [-58, -186, z], 'fp-frame', 5); line([-58, -184, z], [0, -184, z], 'fp-frame', 4); }
      line([0, -178, -60], [0, -178, 60], 'fp-bar', 4.5);
    }
    if (has('dipbars')) {
      for (const z of [-25, 25]) { line([-22, 0, z], [-22, -108, z], 'fp-frame', 4); line([30, 0, z], [30, -108, z], 'fp-frame', 4); line([-34, -108, z], [36, -108, z], 'fp-bar', 4.5); }
    }
    if (has('cable')) {
      const p = anim.pulley || [40, -186];
      box([52, 66], [-196, 0], [-10, 10], 'fp-frame', 2);
      line([59, p[1] - 6, 0], [p[0], p[1] - 6, 0], 'fp-frame', 4);
      L.push({ t: 'disc', c: [p[0], p[1], 0], r: 4.5, n: [0, 0, 1], cls: 'fp-steel' });
      box([54, 64], [-120, -60], [-8, 8], 'fp-stack', 1.5);
    }
    if (has('cable-dual')) {
      for (const z of [-74, 74]) { box([-16, -4], [-196, 0], [z - 6, z + 6], 'fp-frame', 2); L.push({ t: 'disc', c: [-6, -182, z * 0.92], r: 4, n: [1, 0, 0], cls: 'fp-steel' }); }
    }
    if (has('seat')) { const s = anim.seat || [-18, 14, -44]; box([s[0], s[1]], [s[2], s[2] + 6], [-12, 12], 'fp-pad', 2); box([(s[0] + s[1]) / 2 - 3, (s[0] + s[1]) / 2 + 3], [s[2] + 6, 0], [-6, 6], 'fp-frame'); }
    if (has('kneepad')) { const k = anim.kneepad; box([k[0] - 7, k[0] + 7], [k[1] - 4, k[1] + 4], [-16, 16], 'fp-pad', 3); line([k[0], k[1], 0], [k[0] + 18, k[1] + 10, 0], 'fp-frame', 3); }
    if (has('row-seat')) {
      box([-52, 6], [-30, -24], [-12, 12], 'fp-pad', 2); box([-30, -24], [-24, 0], [-6, 6], 'fp-frame');
      box([50, 56], [-34, 0], [-14, 14], 'fp-frame', 1.5);
      box([72, 84], [-60, 0], [-10, 10], 'fp-frame', 2);
      L.push({ t: 'disc', c: [72, -24, 0], r: 4, n: [0, 0, 1], cls: 'fp-steel' });
    }
    if (has('treadmill')) {
      box([-82, 82], [-9, 0], [-26, 26], 'fp-frame', 4.5);
      line([-78, -8.5, 0], [78, -8.5, 0], 'fp-belt', 2);
      line([62, -8, 0], [76, -112, 0], 'fp-frame', 4.5);
      L.push({ t: 'quad', pts: [[66, -116], [92, -122], [94, -112], [70, -108]], cls: 'fp-pad' });
    }
    if (has('wall')) box([-80, -72], [-200, 0], [-40, 40], 'fp-frame');
    return L;
  }

  function drawStatic(m) {
    const g = m.staticG, C = cam(m.cam);
    g.textContent = '';
    for (const p of m.staticList) {
      if (p.t === 'box') {
        const xs = [p.x[0], p.x[1]].flatMap((x) => [p.z[0], p.z[1]].map((z) => x * C.c - z * C.s));
        const x0 = Math.min(...xs), x1 = Math.max(...xs);
        el('rect', { x: f1(x0), y: f1(p.y[0]), width: f1(Math.max(1, x1 - x0)), height: f1(p.y[1] - p.y[0]), rx: p.rx || 0, class: p.cls }, g);
      } else if (p.t === 'line') {
        const a = C.p(p.a), b = C.p(p.b);
        el('line', { x1: f1(a[0]), y1: f1(a[1]), x2: f1(b[0]), y2: f1(b[1]), 'stroke-width': p.w, class: p.cls }, g);
      } else if (p.t === 'quad') {
        // drawn in the sagittal plane, z-thickness 24: project as the union of its two faces
        const pts = p.pts.map((q) => C.p([q[0], q[1], 12])), back = p.pts.map((q) => C.p([q[0], q[1], -12]));
        const all = pts.concat(back);
        el('path', { d: 'M' + hull(all).map(pt).join('L') + 'Z', class: p.cls, 'stroke-linejoin': 'round' }, g);
      } else if (p.t === 'disc') {
        const c = C.p(p.c);
        el('ellipse', { cx: f1(c[0]), cy: f1(c[1]), rx: f1(Math.max(1.6, p.r * Math.abs(C.depth(p.n)))), ry: p.r, class: p.cls }, g);
      }
    }
    m.camDrawn = m.cam;
  }
  function hull(points) {
    const P = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of P) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }

  /* ---------- build & draw ---------- */
  let uidN = 0;
  const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const io = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver((es) => { for (const e of es) { const m = e.target.__fig; if (m) m.visible = e.isIntersecting; } }, { rootMargin: '80px' })
    : null;

  function defaultViews(anim) {
    if (anim.views) return anim.views;
    const upright = anim.frames.every((f) => Math.abs(f.t || 0) < 50) && (anim.anchor || 'ground') !== 'hands';
    return anim.view === 'front' ? ['front', 'side'] : upright ? ['side', 'front'] : ['side', '3/4'];
  }

  function build(svg, ex, opts) {
    const anim = ex.anim, props = anim.props || [];
    const id = 'fg' + (++uidN);
    svg.textContent = '';
    svg.setAttribute('viewBox', '-100 -200 200 215');
    svg.classList.add('fig3');
    svg.classList.toggle('fig-big', !!opts.big);
    const views = defaultViews(anim);
    const view = opts.view && views.includes(opts.view) ? opts.view : views[0];
    const defs = el('defs', {}, svg);
    const clip = el('clipPath', { id: id + 'h' }, defs);
    const headClip = el('circle', { r: LEN.head }, clip);
    if (opts.big) {
      const flt = el('filter', { id: id + 'g', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
      el('feGaussianBlur', { stdDeviation: 2.2, result: 'b' }, flt);
      const mg = el('feMerge', {}, flt); el('feMergeNode', { in: 'b' }, mg); el('feMergeNode', { in: 'SourceGraphic' }, mg);
    }
    el('line', { x1: -400, y1: 0.6, x2: 400, y2: 0.6, class: 'fp-floor' }, svg);
    const shadow = el('ellipse', { cx: 0, cy: (anim.ground || 0) + 0.5, rx: 30, ry: 3.6, class: 'fp-shadow' }, svg);
    const staticG = el('g', { class: 'fp-static' }, svg);
    const body = el('g', { class: 'fp-body' }, svg);
    const mus = new Set([...(ex.primary || []), ...(ex.secondary || [])]);
    const lvl = (k) => ((ex.primary || []).includes(k) ? 'p' : 's');
    const mClass = (k) => 'fm fm-' + lvl(k);
    const glow = opts.big ? { filter: `url(#${id}g)` } : {};

    const groups = [];
    const grp = (name, bias) => { const g = el('g', { class: 'fp-' + name }); const o = { g, name, bias, depth: 0 }; groups.push(o); return o; };
    // torso & head
    const T = grp('torso', -1);
    const torso = el('path', { class: 'fp-skin fp-torso' }, T.g);
    const shorts = el('path', { class: 'fp-shorts' }, T.g);
    const tm = [];
    for (const k of mus) if (TORSO_M[k]) {
      const def = TORSO_M[k];
      for (const zs of def.z ? [-1, 1] : [0]) {
        if (k === 'heart' && zs > 0) continue;
        tm.push({ k, def, zs: k === 'heart' ? 1 : zs, node: el('path', { class: mClass(k) + (k === 'heart' ? ' fm-heart' : ''), ...glow }, T.g) });
      }
    }
    const neck = el('path', { class: 'fp-skin' }, T.g);
    const head = el('circle', { r: LEN.head, class: 'fp-skin fp-head' }, T.g);
    const hair = el('circle', { r: LEN.head * 1.02, class: 'fp-hair', 'clip-path': `url(#${id}h)` }, T.g);
    const eyes = [el('circle', { r: 1.15, class: 'fp-eye' }, T.g), el('circle', { r: 1.15, class: 'fp-eye' }, T.g)];
    const limbs = {};
    for (const k of 'lr') {
      const A = grp('arm', 0.5), Lg = grp('leg', 0);
      const part = (g, cls) => el('path', { class: 'fp-skin ' + (cls || '') }, g);
      const lm = (g, kind) => [...mus].filter((m) => LIMB_M[m] && LIMB_M[m][0] === kind).map((m) => ({ k: m, def: LIMB_M[m], node: el('path', { class: mClass(m), ...glow }) }));
      const L = { A, Lg, th: part(Lg.g), shortLeg: el('path', { class: 'fp-shorts' }, Lg.g), sh: part(Lg.g), foot: el('path', { class: 'fp-shoe' }, Lg.g), legM: lm(Lg.g, 'leg') };
      L.legM.forEach((x) => Lg.g.insertBefore(x.node, L.foot));
      L.ua = part(A.g); L.fa = part(A.g);
      L.armM = lm(A.g, 'arm'); L.armM.forEach((x) => A.g.appendChild(x.node));
      if (props.includes('dumbbells') || (props.includes('dumbbell') && k === 'r')) {
        L.db = el('g', { class: 'fp-db' }, A.g);
        L.dbBar = el('line', { class: 'fp-db-bar' }, L.db);
        L.dbHeads = [el('ellipse', { class: 'fp-db-head' }, L.db), el('ellipse', { class: 'fp-db-head' }, L.db)];
      }
      L.hand = part(A.g, 'fp-hand');
      limbs[k] = L;
    }
    const P = {};
    if (props.includes('barbell') || props.includes('barbell-back')) {
      const B = grp('bar', 0);
      P.bar = el('line', { class: 'fp-bar' }, B.g);
      P.barG = B;
      P.plates = [-1, 1].map((s) => { const G = grp('plate', 0); return { s, G, outer: el('ellipse', { class: 'fp-plate' }, G.g), hub: el('ellipse', { class: 'fp-plate-hub' }, G.g) }; });
    }
    if (props.includes('kettlebell')) {
      const K = grp('kb', 0.2);
      P.kb = { G: K, handle: el('path', { class: 'fp-kb-handle' }, K.g), bell: el('circle', { r: 8.5, class: 'fp-kb' }, K.g) };
    }
    if (props.includes('cable') || props.includes('cable-dual') || props.includes('row-seat')) {
      const C = grp('cable', -200);
      P.cables = [el('line', { class: 'fp-cable' }, C.g), el('line', { class: 'fp-cable' }, C.g)];
      P.handle = el('line', { class: 'fp-handle' }, C.g);
      P.cableG = C;
    }

    const m = {
      svg, ex, opts, groups, torsoG: T, order: '', staticG, staticList: staticProps(anim), shadow, body,
      parts: { torso, shorts, tm, neck, head, hair, headClip, eyes, limbs, P },
      frames: normalize(anim.frames), views, view, cam: VIEWS[view], camTarget: VIEWS[view], camDrawn: null,
      t: (opts.offset || 0), speed: opts.speed || 1, paused: !!opts.paused || (reduceMotion && !opts.big),
      act: 0.5, visible: true, last: null, hud: opts.onUpdate || null, lastHud: ''
    };
    m.tl = timeline(anim, m.frames.length);
    if (opts.fit) svg.setAttribute('viewBox', fitBox(m, +opts.fit || 1.25));
    if (opts.frame !== undefined) {
      m.paused = true;
      const a = m.tl.segs.find((s) => s.a === opts.frame && s.dir !== 'back'), b = m.tl.segs.find((s) => s.b === opts.frame);
      m.t = a ? a.t0 : b ? b.t0 + b.dur * 0.999 : 0;
    }
    else if (m.paused && !opts.big) m.t = m.tl.segs[0].dur * 0.999;
    svg.__fig = m;
    return m;
  }

  // Tight viewBox around everything the figure does (all views), keeping the floor at the bottom.
  function fitBox(m, aspect) {
    const anim = m.ex.anim;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity;
    const cams = m.views.map((v) => cam(VIEWS[v]));
    const n = m.frames.length, N = Math.max(n * 3, 6);
    for (let i = 0; i <= N; i++) {
      const S = sample(m, (m.tl.total * i) / N), J = solve(S.pose, anim);
      const pts = [J.head, J.P[0], J.P[I_HIP], J.S];
      for (const k of 'lr') { const a = J.arms[k], g = J.legs[k]; pts.push(a.el, a.end, g.kn, g.toe, g.heel); }
      if (J.bar) pts.push(J.bar);
      for (const C of cams) for (const q of pts) {
        const p = C.p(q), r = q === J.head ? LEN.head + 2 : 7;
        x0 = Math.min(x0, p[0] - r); x1 = Math.max(x1, p[0] + r); y0 = Math.min(y0, p[1] - r);
      }
    }
    const props = anim.props || [];
    if (props.includes('barbell') || props.includes('barbell-back')) { const R = anim.plateR || 20; x0 -= R * 0.6; x1 += R * 0.6; y0 -= R * 0.8; }
    if (props.includes('pullbar') || props.includes('cable') || props.includes('cable-dual')) y0 = Math.min(y0, -192);
    const pad = 10, top = m.opts.big ? 26 : 8, y1 = (anim.ground || 0) + 7;
    let w = x1 - x0 + pad * 2, h = y1 - (y0 - top);
    w = Math.max(w, 90); h = Math.max(h, 70);
    if (w / h > aspect) h = w / aspect; else w = h * aspect;
    const cx = (x0 + x1) / 2;
    return [cx - w / 2, y1 - h, w, h].map(f1).join(' ');
  }

  function draw(m, now) {
    const anim = m.ex.anim;
    if (m.cam !== m.camTarget) {
      const d = m.camTarget - m.cam;
      m.cam = Math.abs(d) < 0.5 ? m.camTarget : m.cam + d * 0.14;
    }
    if (m.camDrawn !== m.cam) drawStatic(m);
    const C = cam(m.cam);
    const S = sample(m, m.t), p = S.pose;
    const J = solve(p, anim);
    const pr = m.parts;
    const target = activation(anim, S.seg.dir);
    const dt = m.last == null ? 1000 : Math.min(100, now - m.last);
    m.act += (target - m.act) * Math.min(1, dt / 180);
    const pulse = 0.5 + 0.5 * Math.sin(m.t / 140);
    const PV = C.p, depth = C.depth;

    /* torso outline */
    const R = [], Lf = [], centers = [];
    const pz = [-C.s, 0];
    for (let i = 0; i < PROF.length; i++) {
      const [, F, B, W] = PROF[i], a = J.A[i];
      const c = PV(J.P[i]);
      const ax = [sin(a) * C.c, -cos(a)], al = Math.hypot(ax[0], ax[1]) || 1;
      const n = [-ax[1] / al, ax[0] / al];
      const pf = [cos(a) * C.c, sin(a)];
      const fn = pf[0] * n[0] + pf[1] * n[1], zn = pz[0] * n[0] + pz[1] * n[1];
      const e1 = Math.sqrt((fn > 0 ? F : B) ** 2 * fn * fn + W * W * zn * zn), e2 = Math.sqrt((fn > 0 ? B : F) ** 2 * fn * fn + W * W * zn * zn);
      R.push([c[0] + n[0] * e1, c[1] + n[1] * e1]); Lf.push([c[0] - n[0] * e2, c[1] - n[1] * e2]);
      centers.push({ c, n, pf, F, B, W, a });
    }
    pr.torso.setAttribute('d', smoothClosed(R.concat(Lf.reverse())));
    // shorts: pelvis band
    const sR = R.slice(0, 4), sL = Lf.slice().reverse().slice(0, 4);
    sR[3] = [(R[2][0] + R[3][0] * 1) / 2, (R[2][1] + R[3][1]) / 2]; sL[3] = [(sL[2][0] + sL[3][0]) / 2, (sL[2][1] + sL[3][1]) / 2];
    pr.shorts.setAttribute('d', smoothClosed(sR.concat(sL.reverse())));
    // torso muscles
    for (const tmu of pr.tm) {
      const d = tmu.def;
      const at = (u) => {
        let i = 0; while (i < PROF.length - 2 && PROF[i + 1][0] < u) i++;
        const k = clamp((u - PROF[i][0]) / (PROF[i + 1][0] - PROF[i][0]), 0, 1);
        const a = centers[i], b = centers[i + 1];
        const mix = (x, y) => x + (y - x) * k;
        return { c: [mix(a.c[0], b.c[0]), mix(a.c[1], b.c[1])], pf: [mix(a.pf[0], b.pf[0]), mix(a.pf[1], b.pf[1])], F: mix(a.F, b.F), B: mix(a.B, b.B), W: mix(a.W, b.W), a: mix(a.a, b.a) };
      };
      const q0 = at(d.u[0]), q1 = at(d.u[1]), qm = at((d.u[0] + d.u[1]) / 2);
      const dir3 = unit([cos(qm.a) * d.f, sin(qm.a) * d.f, d.z * tmu.zs]);
      const vis = depth(dir3);
      if (vis < -0.2) { tmu.node.setAttribute('d', ''); continue; }
      const D = d.f > 0 ? qm.F : qm.B;
      const off = [(qm.pf[0] * d.f * D + pz[0] * d.z * tmu.zs * qm.W) * 0.62, (qm.pf[1] * d.f * D) * 0.62];
      const w = d.w * (0.55 + 0.45 * clamp(vis, 0, 1));
      tmu.node.setAttribute('d', tmu.k === 'heart' ? heartPath([qm.c[0] + off[0] * 1.3, qm.c[1] + off[1] * 1.3], 3.4 * (0.9 + 0.25 * pulse * m.act)) : lens(q0.c, q1.c, w, off));
      setOp(tmu, m, tmu.k);
    }
    // neck & head
    pr.neck.setAttribute('d', capsule(PV(J.Nk), PV(J.head), 3.8, 3.4));
    const hc = PV(J.head);
    pr.head.setAttribute('cx', f1(hc[0])); pr.head.setAttribute('cy', f1(hc[1]));
    pr.headClip.setAttribute('cx', f1(hc[0])); pr.headClip.setAttribute('cy', f1(hc[1]));
    const hf = torsoFront(J.ha), hu = torsoDir(J.ha);
    const back = PV([-hf[0], -hf[1], 0]), up = PV(hu);
    pr.hair.setAttribute('cx', f1(hc[0] + (back[0] * 0.5 + up[0] * 0.62) * LEN.head));
    pr.hair.setAttribute('cy', f1(hc[1] + (back[1] * 0.5 + up[1] * 0.62) * LEN.head));
    [-1, 1].forEach((s, i) => {
      const v = unit([hf[0] * 0.8 + hu[0] * 0.1, hf[1] * 0.8 + hu[1] * 0.1, s * 0.42]);
      const e = pr.eyes[i];
      if (depth(v) < 0.15) { e.setAttribute('r', 0); return; }
      const q = PV(add(J.head, mul(v, LEN.head * 0.92)));
      e.setAttribute('cx', f1(q[0])); e.setAttribute('cy', f1(q[1])); e.setAttribute('r', 1.15);
    });

    /* limbs */
    for (const k of 'lr') {
      const L = pr.limbs[k], a = J.arms[k], g = J.legs[k];
      const sh = PV(a.sh), elb = PV(a.el), wr = PV(a.wr), end = PV(a.end);
      const hp = PV(g.hp), kn = PV(g.kn), an = PV(g.an);
      const bul = (ant, A, B, fb, bb) => {
        const pa = PV(ant), dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy) || 1;
        const an2 = (pa[0] * -dy + pa[1] * dx) / l;
        return [0.25 + fb * Math.max(0, an2) + bb * Math.max(0, -an2), 0.25 + fb * Math.max(0, -an2) + bb * Math.max(0, an2)];
      };
      const tb = bul(g.thAnt, hp, kn, 0.9, 1.0), cb = bul(g.shAnt, kn, an, 0.2, 1.7), ab = bul(a.uaAnt, sh, elb, 0.7, 0.9);
      L.th.setAttribute('d', capsule(hp, kn, RAD.th[0], RAD.th[1], tb[0], tb[1]));
      L.sh.setAttribute('d', capsule(kn, an, RAD.sh[0], RAD.sh[1], cb[0], cb[1], 0.33));
      const sk = [hp[0] + (kn[0] - hp[0]) * 0.42, hp[1] + (kn[1] - hp[1]) * 0.42];
      L.shortLeg.setAttribute('d', capsule(hp, sk, RAD.th[0] + 0.5, RAD.th[0] - 0.6, tb[0] * 0.5, tb[1] * 0.5));
      L.ua.setAttribute('d', capsule(sh, elb, RAD.ua[0], RAD.ua[1], ab[0], ab[1]));
      L.fa.setAttribute('d', capsule(elb, wr, RAD.fa[0], RAD.fa[1], 0.4, 0.4, 0.3));
      L.hand.setAttribute('d', capsule(wr, end, RAD.hand[0], RAD.hand[1]));
      L.foot.setAttribute('d', capsule(PV(g.heel), PV(g.toe), RAD.heel, RAD.toe));
      for (const mm of L.legM.concat(L.armM)) {
        const [kind, seg, s0, s1, side] = mm.def;
        let A3, B3, ant, r;
        if (kind === 'leg') { [A3, B3] = seg === 'th' ? [g.hp, g.kn] : [g.kn, g.an]; ant = seg === 'th' ? g.thAnt : g.shAnt; r = seg === 'th' ? 6.6 : 4.2; }
        else { [A3, B3] = seg === 'ua' ? [a.sh, a.el] : [a.el, a.wr]; ant = seg === 'ua' ? a.uaAnt : a.faAnt; r = seg === 'ua' ? 4.6 : 3.4; }
        let dir3 = side === 2 ? [0, 0, -g.s] : side === 0 ? null : mul(ant, side);
        const vis = dir3 ? depth(dir3) : 1;
        if (vis < -0.35) { mm.node.setAttribute('d', ''); continue; }
        const A2 = PV(add(A3, mul(sub(B3, A3), s0))), B2 = PV(add(A3, mul(sub(B3, A3), s1)));
        const pd = dir3 ? PV(dir3) : [0, 0];
        const off = [pd[0] * r * 0.45, pd[1] * r * 0.45];
        const w = r * (side === 0 ? 0.62 : 0.34 + 0.22 * (1 - Math.hypot(pd[0], pd[1])));
        mm.node.setAttribute('d', lens(A2, B2, w, off));
        setOp(mm, m, mm.k);
      }
      // near / far shading by depth
      const dA = depth(a.el) + 0.5 * depth(a.sh), dL = depth(g.kn);
      L.A.depth = dA + L.A.bias; L.Lg.depth = dL + L.Lg.bias;
      setCls(L.A.g, depth(a.sh) - depth(J.S) > -3 ? 'near' : 'far');
      setCls(L.Lg.g, depth(g.hp) - depth(J.P[I_HIP]) > -2 ? 'near' : 'far');
      if (L.db) {
        const axis = anim.dbAxis === 'forearm' ? a.fd : anim.neutral ? unit([a.fd[1], -a.fd[0], 0]) : [0, 0, 1];
        const c = a.grip, h1 = add(c, mul(axis, 6.5)), h2 = add(c, mul(axis, -6.5));
        const p1 = PV(h1), p2 = PV(h2);
        L.dbBar.setAttribute('x1', f1(p1[0])); L.dbBar.setAttribute('y1', f1(p1[1])); L.dbBar.setAttribute('x2', f1(p2[0])); L.dbBar.setAttribute('y2', f1(p2[1]));
        const ord = depth(h1) > depth(h2) ? [h2, h1] : [h1, h2];
        ord.forEach((h, i) => disc(L.dbHeads[i], PV(h), axis, 6.2, C));
      }
    }
    m.torsoG.depth = depth(J.P[4]) - 1;

    /* dynamic props */
    const P2 = pr.P;
    if (P2.bar) {
      const c = J.bar || mul(add(J.arms.l.grip, J.arms.r.grip), 0.5);
      const half = anim.barHalf || 62, z1 = [c[0], c[1], -half], z2 = [c[0], c[1], half];
      const a2 = PV(z1), b2 = PV(z2);
      P2.bar.setAttribute('x1', f1(a2[0])); P2.bar.setAttribute('y1', f1(a2[1])); P2.bar.setAttribute('x2', f1(b2[0])); P2.bar.setAttribute('y2', f1(b2[1]));
      P2.barG.depth = depth(c);
      const R0 = anim.plateR || 20;
      for (const pl of P2.plates) {
        const pc = [c[0], c[1], pl.s * (half - 12)];
        disc(pl.outer, PV(pc), [0, 0, 1], R0, C);
        disc(pl.hub, PV(pc), [0, 0, 1], Math.min(4, R0 * 0.3), C);
        const d = depth(pc);
        setCls(pl.G.g, d >= depth(c) ? 'near' : 'far');
        pl.G.depth = d > 0 ? Math.min(d, depth([c[0], c[1], SHW]) - 0.2) : d;
      }
    }
    if (P2.kb) {
      const gp = mul(add(J.arms.l.grip, J.arms.r.grip), 0.5);
      const hang = anim.kbHang === 'down' ? [0, 1, 0] : unit(add(mul(add(J.arms.l.fd, J.arms.r.fd), 0.5), [0, 0.15, 0]));
      const c = PV(add(gp, mul(hang, anim.kbHang === 'down' ? 7 : 10.5))), g2 = PV(gp);
      P2.kb.bell.setAttribute('cx', f1(c[0])); P2.kb.bell.setAttribute('cy', f1(c[1]));
      const hx = (c[0] - g2[0]), hy = (c[1] - g2[1]), hl = Math.hypot(hx, hy) || 1, nx = -hy / hl * 5, ny = hx / hl * 5;
      P2.kb.handle.setAttribute('d', `M${pt([c[0] + nx, c[1] + ny])}Q${pt([g2[0] + nx * 1.4 - hx * 0.3, g2[1] + ny * 1.4 - hy * 0.3])} ${pt([g2[0] - hx * 0.15, g2[1] - hy * 0.15])}Q${pt([g2[0] - nx * 1.4 - hx * 0.3, g2[1] - ny * 1.4 - hy * 0.3])} ${pt([c[0] - nx, c[1] - ny])}`);
      P2.kb.G.depth = depth(gp) + 0.2;
    }
    if (P2.cables) {
      const props = anim.props || [];
      const ends = [];
      if (props.includes('cable-dual')) { ends.push([[-6, -182, -68], J.arms.l.grip], [[-6, -182, 68], J.arms.r.grip]); }
      else {
        const pu = props.includes('row-seat') ? [72, -24, 0] : [...(anim.pulley || [40, -186]), 0];
        const gm = mul(add(J.arms.l.grip, J.arms.r.grip), 0.5);
        ends.push([pu, gm]);
      }
      P2.cables.forEach((ln, i) => {
        const e = ends[i];
        if (!e) { ln.setAttribute('x1', 0); ln.setAttribute('x2', 0); ln.setAttribute('y1', 0); ln.setAttribute('y2', 0); return; }
        const a2 = PV(e[0]), b2 = PV(e[1]);
        ln.setAttribute('x1', f1(a2[0])); ln.setAttribute('y1', f1(a2[1])); ln.setAttribute('x2', f1(b2[0])); ln.setAttribute('y2', f1(b2[1]));
      });
      if (!props.includes('cable-dual')) {
        const h1 = PV(J.arms.l.grip), h2 = PV(J.arms.r.grip);
        P2.handle.setAttribute('x1', f1(h1[0])); P2.handle.setAttribute('y1', f1(h1[1])); P2.handle.setAttribute('x2', f1(h2[0])); P2.handle.setAttribute('y2', f1(h2[1]));
      }
    }

    /* depth sort (only touches the DOM when the order changes) */
    const sorted = m.groups.slice().sort((x, y) => x.depth - y.depth);
    const key = sorted.map((x) => m.groups.indexOf(x)).join();
    if (key !== m.order) { m.order = key; for (const x of sorted) m.body.appendChild(x.g); }

    /* shadow */
    let x0 = Infinity, x1 = -Infinity;
    for (const q of [J.legs.l.toe, J.legs.l.heel, J.legs.r.toe, J.legs.r.heel, J.P[I_HIP], J.P[I_SH], J.arms.l.end, J.arms.r.end, J.head]) {
      const v = PV(q)[0]; if (v < x0) x0 = v; if (v > x1) x1 = v;
    }
    m.shadow.setAttribute('cx', f1((x0 + x1) / 2)); m.shadow.setAttribute('rx', f1(clamp((x1 - x0) / 2 + 10, 14, 96)));

    if (m.hud) {
      const label = phaseLabel(anim, S.seg, anim.frames);
      const cnt = anim.count || (anim.effort === 'hold' || anim.effort === 'stretch' ? 'hold' : anim.loop === 'cycle' ? 'cycle' : 'reps');
      const txt = cnt === 'hold' ? fmtTime(m.t) : (cnt === 'cycle' ? 'Round ' : 'Rep ') + (S.rep + 1);
      const segProg = (S.seg.t0 + S.f * S.seg.dur) / m.tl.total;
      const h = label + '|' + txt;
      if (h !== m.lastHud) { m.lastHud = h; m.hud({ label, count: txt, dir: S.seg.dir }); }
      if (m.hud.progress) m.hud.progress(segProg, m.act);
    }
    m.last = now;
  }
  const fmtTime = (ms) => { const s = Math.floor(Math.max(0, ms) / 1000); return 'Hold ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function setCls(g, cls) { if (g.__cls !== cls) { g.__cls = cls; g.setAttribute('class', g.getAttribute('class').replace(/ ?\b(near|far)\b/g, '') + ' ' + cls); } }
  function setOp(o, m, k) {
    const prim = (m.ex.primary || []).includes(k);
    const base = prim ? 0.22 + 0.72 * m.act : 0.14 + 0.4 * m.act;
    const pul = m.act > 0.7 ? 0.08 * Math.sin(m.t / 110) : 0;
    const v = f1(clamp(base + pul, 0, 1) * 100) / 100;
    if (o.op !== v) { o.op = v; o.node.setAttribute('opacity', v); }
  }
  function disc(node, c, normal, r, C) {
    const pn = C.p(normal), pl = Math.hypot(pn[0], pn[1]);
    const rot = pl > 1e-3 ? Math.atan2(pn[1], pn[0]) / D2R : 0;
    node.setAttribute('cx', f1(c[0])); node.setAttribute('cy', f1(c[1]));
    node.setAttribute('rx', f1(Math.max(1.4, r * Math.abs(C.depth(normal))))); node.setAttribute('ry', f1(r));
    node.setAttribute('transform', `rotate(${f1(rot)} ${f1(c[0])} ${f1(c[1])})`);
  }
  function heartPath(c, s) {
    const [x, y] = c;
    return `M${pt([x, y + s])}C${pt([x - s * 1.6, y])} ${pt([x - s * 0.9, y - s * 1.2])} ${pt([x, y - s * 0.4])}C${pt([x + s * 0.9, y - s * 1.2])} ${pt([x + s * 1.6, y])} ${pt([x, y + s])}Z`;
  }

  /* ---------- shared animation loop ---------- */
  const mounted = new Set();
  let raf = null, lastNow = null;
  function loop(now) {
    const dt = lastNow == null ? 16 : Math.min(100, now - lastNow);
    lastNow = now;
    for (const m of mounted) {
      if (!m.svg.isConnected) { mounted.delete(m); if (io) io.unobserve(m.svg); continue; }
      const moving = !m.paused || m.cam !== m.camTarget;
      if (!m.paused) m.t += dt * m.speed;
      // small thumbnails animate at ~30 fps; the big player runs at full rate
      if ((moving || m.dirty) && m.visible && (m.opts.big || m.dirty || now >= (m.nextDraw || 0))) {
        draw(m, now); m.dirty = false; m.nextDraw = now + 31;
      }
    }
    raf = mounted.size ? requestAnimationFrame(loop) : (lastNow = null);
  }
  function ensureLoop() { if (!raf) raf = requestAnimationFrame(loop); }

  function mount(svg, id, opts = {}) {
    const ex = typeof id === 'object' ? id : window.exerciseById(id);
    if (!ex || !svg) return null;
    for (const m of mounted) if (m.svg === svg) mounted.delete(m);
    const m = build(svg, ex, opts);
    mounted.add(m);
    if (io) io.observe(svg);
    draw(m, performance.now());
    ensureLoop();
    return {
      stop: () => mounted.delete(m),
      play() { m.paused = false; ensureLoop(); }, pause() { m.paused = true; },
      get paused() { return m.paused; },
      setSpeed(s) { m.speed = s; },
      setView(v) { if (VIEWS[v] !== undefined) { m.view = v; m.camTarget = VIEWS[v]; m.dirty = true; ensureLoop(); } },
      restart() { m.t = 0; m.dirty = true; ensureLoop(); },
      views: m.views, get view() { return m.view; }, model: m
    };
  }

  /* ---------- demo player ---------- */
  const ICON = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>',
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"/></svg>',
    restart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5a7 7 0 1 1-6.6 4.7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M4 4v6h6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };
  const VIEW_LABEL = { side: 'Side', front: 'Front', '3/4': '3/4' };
  function player(container, id, opts = {}) {
    const ex = window.exerciseById(id);
    if (!container || !ex) return null;
    container.innerHTML = `
      <div class="fp-stage">
        <svg class="figure big" role="img" aria-label="${ex.name} animated demo"></svg>
        <div class="fp-hud"><span class="fp-phase" aria-live="polite"></span><span class="fp-count"></span></div>
        <div class="fp-prog"><i></i></div>
      </div>
      <div class="fp-controls">
        <button type="button" class="fp-btn fp-play" aria-label="Pause demo">${ICON.pause}</button>
        <button type="button" class="fp-btn fp-restart" aria-label="Restart demo" title="Restart">${ICON.restart}</button>
        <div class="fp-seg" role="group" aria-label="Playback speed">${[0.5, 1, 2].map((s) => `<button type="button" data-speed="${s}" class="${s === 1 ? 'on' : ''}">${s}×</button>`).join('')}</div>
        <div class="fp-seg fp-views" role="group" aria-label="Camera view"></div>
      </div>`;
    container.classList.add('fig-player');
    container.classList.toggle('compact', !!opts.compact);
    const svg = container.querySelector('svg'), phase = container.querySelector('.fp-phase'), count = container.querySelector('.fp-count');
    const bar = container.querySelector('.fp-prog i'), playBtn = container.querySelector('.fp-play'), viewsEl = container.querySelector('.fp-views');
    const onUpdate = (h) => { phase.textContent = h.label; count.textContent = h.count; phase.dataset.dir = h.dir; };
    onUpdate.progress = (pr, act) => { bar.style.transform = `scaleX(${pr.toFixed(3)})`; container.style.setProperty('--fp-act', act.toFixed(2)); };
    const h = mount(svg, ex.id, { big: true, fit: opts.fit || 1.25, onUpdate, view: opts.view, paused: reduceMotion });
    viewsEl.innerHTML = h.views.length > 1 ? h.views.map((v) => `<button type="button" data-view="${v}" class="${v === h.view ? 'on' : ''}">${VIEW_LABEL[v]}</button>`).join('') : '';
    viewsEl.hidden = h.views.length < 2;
    const sync = () => { playBtn.innerHTML = h.paused ? ICON.play : ICON.pause; playBtn.setAttribute('aria-label', h.paused ? 'Play demo' : 'Pause demo'); container.classList.toggle('paused', h.paused); };
    sync();
    const toggle = () => { h.paused ? h.play() : h.pause(); sync(); };
    container.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b) { if (e.target.closest('.fp-stage')) toggle(); return; }
      if (b === playBtn) toggle();
      else if (b.classList.contains('fp-restart')) { h.restart(); h.play(); sync(); }
      else if (b.dataset.speed) { h.setSpeed(+b.dataset.speed); b.parentNode.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); }
      else if (b.dataset.view) { h.setView(b.dataset.view); b.parentNode.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); }
    };
    container.onkeydown = (e) => { if (e.key === ' ' && e.target === container) { e.preventDefault(); toggle(); } };
    if (!container.hasAttribute('tabindex')) container.tabIndex = 0;
    return { handle: h, el: container, pause() { h.pause(); sync(); }, play() { h.play(); sync(); } };
  }

  /* ---------- front/back muscle map ---------- */
  // Right half of the body (mirrored for the left), local coords: x from midline, y from top of head.
  const MAP_BASE = [
    'C0 8 7.2', 'P M0 15 L4.5 15.5 L4.5 18', // neck handled by torso
    'P M0 16.5 L8 17.5 Q15 18.5 16.5 23 L15.2 34 Q13.4 44 13.6 50 Q14.6 56 13 60 L1.5 62 L0 61 Z',
    'K 16.4 23.5 18.6 41.5 4.3 3.4', 'K 18.6 41.5 20.6 59 3.4 2.5', 'C 21 62.5 2.7',
    'K 7.6 58 8.6 88 6.6 4.4', 'K 8.6 88 8.8 115 4.4 2.6', 'E 10 118.5 4.2 2.2'
  ];
  const MAP_FRONT = {
    delts: ['E 16 24.5 4.4 5 -10'], chest: ['P M1 22.5 Q8 19.5 14.2 24 Q13.6 31.5 7.5 32.5 Q2.2 32.6 1 29.5 Z'],
    biceps: ['E 17.6 32.5 2.7 6.2 -8'], forearms: ['E 19.9 50 2.5 6.6 -6'],
    abs: ['R 1 34.5 4.6 5.2', 'R 1 40.6 4.6 5.2', 'R 1 46.7 4.6 6'], obliques: ['P M7 35 Q12.2 37 12.4 44.5 Q11 52 7.6 54.5 Q6.8 45 7 35 Z'],
    'hip-flexors': ['E 5.3 57.5 2.6 3.2 20'], quads: ['E 9.4 74 4.3 12.5 -4'], adductors: ['E 3.6 67 1.9 7.5 4'],
    calves: ['E 10.3 98 2.1 8 -4'], traps: ['P M3.5 16.5 L9 18 L4.6 20 Z'], heart: ['H -5 27 3.2']
  };
  const MAP_BACK = {
    traps: ['P M0 15 L9.5 19.5 Q6 25 0 38 Z'], delts: ['E 16 24.5 4.4 5 10'],
    lats: ['P M2.5 30 Q11 26.5 15 29.5 Q13.4 42 5.6 49 Q2.6 42 2.5 30 Z'], triceps: ['E 17.8 33 2.9 6.3 -8'],
    forearms: ['E 19.9 50 2.5 6.6 -6'], 'lower-back': ['R 0.8 44 4.6 11'], glutes: ['E 6.6 62.5 6.2 5.8'],
    hamstrings: ['E 8.8 77 4.2 11.5 -3'], calves: ['E 9 98 3.6 8.4 -3'], adductors: ['E 3.6 69 1.7 6']
  };
  function mapShape(spec, cls, mirror) {
    const [t, ...r] = spec.split(' ');
    const n = (i) => +r[i];
    const tf = mirror ? ' transform="scale(-1 1)"' : '';
    if (t === 'C') return `<circle cx="${n(0)}" cy="${n(1)}" r="${n(2)}" class="${cls}"${tf}/>`;
    if (t === 'E') return `<ellipse cx="${n(0)}" cy="${n(1)}" rx="${n(2)}" ry="${n(3)}" class="${cls}" transform="${mirror ? 'scale(-1 1) ' : ''}rotate(${r[4] || 0} ${n(0)} ${n(1)})"/>`;
    if (t === 'R') return `<rect x="${n(0)}" y="${n(1)}" width="${n(2)}" height="${n(3)}" rx="1.6" class="${cls}"${tf}/>`;
    if (t === 'K') { const d = capsule([n(0), n(1)], [n(2), n(3)], n(4), n(5)); return `<path d="${d}" class="${cls}"${tf}/>`; }
    if (t === 'P') return `<path d="${r.join(' ')}" class="${cls}"${tf}/>`;
    if (t === 'H') return mirror ? '' : `<path d="${heartPath([n(0), n(1)], n(2))}" class="${cls}"/>`;
    return '';
  }
  function bodyHalf(map, lvl) {
    let s = '';
    for (const m of [false, true]) for (const b of MAP_BASE) s += mapShape(b, 'mm-base', m);
    for (const k in map) {
      if (k === 'heart' && !lvl(k)) continue;
      const cls = 'mm-m' + (lvl(k) ? ' mm-' + lvl(k) : '');
      for (const sp of map[k]) for (const m of [false, true]) s += mapShape(sp, cls, m);
    }
    return s;
  }
  function muscleMapSVG(idOrEx, opts = {}) {
    const ex = typeof idOrEx === 'object' ? idOrEx : window.exerciseById(idOrEx);
    if (!ex) return '';
    const P = ex.primary || [], Sx = ex.secondary || [];
    const lvl = (k) => (P.includes(k) ? 'p' : Sx.includes(k) ? 's' : '');
    const label = 'Targets: ' + P.map((k) => MUSCLES[k]).concat(Sx.map((k) => MUSCLES[k] + ' (secondary)')).join(', ');
    return `<svg class="muscle-map${opts.small ? ' small' : ''}" viewBox="-26 -3 108 ${opts.labels === false ? 126 : 134}" role="img" aria-label="${label}">
      <g>${bodyHalf(MAP_FRONT, lvl)}</g><g transform="translate(56 0)">${bodyHalf(MAP_BACK, lvl)}</g>
      ${opts.labels === false ? '' : '<text x="0" y="131" class="mm-label">FRONT</text><text x="56" y="131" class="mm-label">BACK</text>'}
    </svg>`;
  }

  window.Figure = {
    mount,
    create(id, opts = {}) { const svg = document.createElementNS(NS, 'svg'); svg.classList.add('figure'); mount(svg, id, opts); return svg; },
    player,
    muscleMap: muscleMapSVG,
    MUSCLES,
    muscleName: (k) => MUSCLES[k] || k,
    _solve: (id, i = 0) => { const ex = window.exerciseById(id); return solve(normalize(ex.anim.frames)[i], ex.anim); }
  };
})();
