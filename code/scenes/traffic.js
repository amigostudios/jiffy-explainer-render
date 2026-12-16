// scenes/traffic.js : the per-topic part of explainer 01, "Why is there traffic for no reason?".
// Car positions come from sim.json (code/sim.py, Intelligent Driver Model, 22 cars on a 230 m ring). Nothing is hand-animated.
// Beats (cue names in script.json): land (flash-forward: the jam, running) -> rewind -> count -> steady -> tap -> wave (aha)
//   -> unroll (highway) -> reroll -> fix (one smooth car) -> out.
(function () {
  const { PAL, clamp, lerp, prog, smooth, E, rgba, mix, mixc } = K;
  let sim, W, H, TALL, S, X, L, g, lay, youIdx = -1, youFree = 0, q0 = 0, brakeOn = []; const trk = {};
  const use = c => { g = c; K.use(c); };

  async function load(env) {
    ({ W, H, TALL, S, X } = env); sim = await (await fetch('sim.json')).json();
    let m = 1e9; sim.low = sim.A.map((f, i) => { if (i * sim.dt >= 4) m = Math.min(m, Math.min(...f.v)); return i * sim.dt >= 4 ? m : sim.veq; });   // lowest speed any car has reached since the tap
    L = TALL ? { ring: { cx: 540, cy: 805, R: 383, road: 74 }, hwy: { x: 610, lane: 78, lanes: 3, zoom: 1.2, m0: 350, m1: 480, m2: 1150, m3: 1270, youAt: 780 }, chart: null, shift: 0, hud: [540, 308] }
             : { ring: { cx: 960, cy: 490, R: 302, road: 64 }, hwy: { y: 490, lane: 60, lanes: 3, zoom: .9, youAt: 1000 }, chart: { x: 1040, y: 196, w: 700, h: 600 }, shift: -400, hud: [1340, 71] };
    // Cars join and leave the jam one at a time, so its front, back and middle move in steps. Labels follow eased tracks instead.
    const SP = S.speed, jamTs = t => S.jam0 + (t - X.land) * SP.jam, waveTs = t => 3.6 + (X.wave - X.tap) * SP.tap + (t - X.wave) * SP.wave;
    const mid = st => { let sx = 0, sy = 0, n = 0; for (const c of st) if (c.v < 1.2) { const th = c.x / sim.L * 6.2832; sx += Math.cos(th); sy += Math.sin(th); n++; } return n ? (Math.atan2(sy, sx) / 6.2832 + 1) % 1 * sim.L : null; };
    trk.head = track(X.head - 1.2, X.rewind + .6, .12, jamTs, st => { const e = jamEnds(st); return e ? st[e.head].x : null; });
    trk.mid = track(X.lowEnd - 1, X.unroll + .6, .32, waveTs, mid);
    trk.tail = track(X.unroll - .6, X.reroll + .6, .38, waveTs, st => { const e = jamEnds(st); return e ? st[e.tail].x : null; });
    // "you" on the highway = the car that the front of the jam frees closest to the 'free' cue, after a real wait in the queue.
    // The whole ring is turned so that car waits at hwy.youAt once the road is straight: the jam rolls back past it, then lets it go.
    let best = null;
    for (let k = 0; k < sim.N; k++) { let on = null; for (let t = X.unroll - 6; t < X.reroll + 2; t += 1 / 30) { const v = frameAt('A', waveTs(t))[k].v;
        if (v < 1.0 && on === null) on = t; if (v >= 1.0 && on !== null) { if (t - on > 2 && (!best || Math.abs(t - X.free) < Math.abs(best.t - X.free))) best = { k, t, on }; on = null; } } }
    brakeOn = []; for (let k = 1; k < sim.N; k++) { let i = Math.round(4 / sim.dt); while (i < sim.A.length && sim.A[i].a[k] > -1.1) i++; if (i * sim.dt < sim.firstStop + 1) brakeOn.push({ k, t: X.tap + (i * sim.dt - 3.6) / S.speed.tap }); }
    youIdx = best ? best.k : 0; youFree = best ? best.t : X.free;
    const sY = frameAt('A', waveTs(youFree - .3))[youIdx], qT = TALL ? 60 - (L.hwy.youAt - L.ring.cy) / L.hwy.zoom : (W / 2 - L.hwy.youAt) / L.hwy.zoom; q0 = qT - sY.x * PXM();
  }
  // the largest run of stopped cars round the ring; one creeping car inside the run does not split it. head = front-most car.
  function jamEnds(st) {
    const N = sim.N, raw = st.map(c => c.v < 1.0), f = raw.map((s, k) => s || (st[k].v < 3.5 && raw[(k + 1) % N] && raw[(k - 1 + N) % N])); let best = null;
    for (let k = 0; k < N; k++) if (f[k] && !f[(k - 1 + N) % N]) { let n = 1; while (n < N && f[(k + n) % N]) n++; if (!best || n > best.n) best = { head: k, tail: (k + n - 1) % N, n }; }
    return best;
  }
  // an eased track: pick(state) gives a position round the ring in metres; unwrapped across laps, then smoothed over sigma seconds of film
  function track(t0, t1, sigma, tsOf, pick) {
    const dtk = 1 / 60, n = Math.ceil((t1 - t0) / dtk) + 1, raw = new Float64Array(n), out = new Float64Array(n); let prev = null, acc = 0, first = -1;
    for (let i = 0; i < n; i++) { const m = pick(frameAt('A', Math.max(0, tsOf(t0 + i * dtk))));
      if (m != null) { if (prev == null) { acc = m; first = i; } else acc += ((m - prev) % sim.L + sim.L * 1.5) % sim.L - sim.L / 2; prev = m; } raw[i] = acc; }
    for (let i = 0; i < first; i++) raw[i] = raw[first];
    const w = Math.ceil(sigma * 3 / dtk);
    for (let i = 0; i < n; i++) { let s = 0, ws = 0; for (let j = -w; j <= w; j++) { const k = Math.min(n - 1, Math.max(0, i + j)), gw = Math.exp(-.5 * Math.pow(j * dtk / sigma, 2)); s += raw[k] * gw; ws += gw; } out[i] = s / ws; }
    return t => { const fi = clamp((t - t0) / dtk, 0, n - 1.001), i = Math.floor(fi); return lerp(out[i], out[i + 1], fi - i); };
  }
  const portal = () => ({ cx: L.ring.cx, cy: L.ring.cy, r: L.ring.R, w: L.ring.road });
  const RW = () => S.rewindDur ?? .9;
  const blur = () => [[X.rewind - .03, X.rewind + RW() + .05, 14, .55], [X.unroll, X.unroll + 1.5, 16, .5], [X.reroll, X.reroll + 1.4, 16, .5], [X.fix, X.out + .02, 6, .5]];
  // slow push on the jam while the hook lines play, eased back out by the rewind
  const camera = t => 1 + .035 * (E.io(prog(t, X.land + .5, X.rewind)) - E.io(prog(t, X.rewind, X.rewind + RW())));
  // playback speed of the sim at film time t (shown on screen whenever it is not real time)
  const speedAt = t => t < X.rewind ? S.speed.jam : t < X.rewind + RW() ? 0 : t < X.tap ? S.speed.steady : t < X.wave ? S.speed.tap : t < X.fix ? S.speed.wave : S.speed.fix;

  const PXM = () => 2 * Math.PI * L.ring.R / sim.L;        // px per metre on the ring centre line
  function frameAt(run, ts) {                              // interpolated sim state at sim time ts
    const fr = sim[run], f = clamp(ts / sim.dt, 0, fr.length - 1.001), i = Math.floor(f), u = f - i, a = fr[i], b = fr[i + 1], out = [];
    for (let k = 0; k < sim.N; k++) out.push({ x: lerp(a.x[k], b.x[k], u), v: lerp(a.v[k], b.v[k], u), a: lerp(a.a[k], b.a[k], u), k });
    return out;
  }
  // the film's sim clock: piecewise and continuous. Before the tap the flow is uniform, so times before sim 0 are a plain shift (cam).
  function simClock(t) {
    const px = PXM(); let run = 'A', ts, cam = 0, smoothCar = -1;
    const SP = S.speed, jam = tt => S.jam0 + (tt - X.land) * SP.jam, pre = tt => 3.6 - (X.tap - tt) * SP.steady;
    if (t < X.rewind) ts = jam(t);
    else if (t < X.rewind + RW()) ts = lerp(jam(X.rewind), pre(X.rewind + RW()), E.io(prog(t, X.rewind, X.rewind + RW())));
    else if (t < X.tap) ts = pre(t);
    else if (t < X.wave) ts = 3.6 + (t - X.tap) * SP.tap;
    else ts = 3.6 + (X.wave - X.tap) * SP.tap + (t - X.wave) * SP.wave;
    if (t >= X.fix) { run = 'B'; ts = (t - X.fix) * SP.fix; smoothCar = sim.smooth; }
    if (ts < 0) { cam = -ts * sim.veq * px; ts = 0; }
    return { run, ts, cam, smoothCar };
  }
  // geometry: bend = 1 ring, 0 straight road. q = px along the road from the anchor (ring's 9 o'clock on tall, 6 o'clock on wide)
  function roadPt(q, bend, lane = 0) {
    const R = L.ring;
    if (TALL) { const ax = lerp(L.hwy.x, R.cx - R.R, bend), ay = lerp(R.cy + 60, R.cy, bend), k = bend / R.R;
      if (k < 1e-5) return { x: ax + lane, y: ay - q, ang: -Math.PI / 2 };
      const r = 1 / k - lane; return { x: ax + 1 / k - Math.cos(k * q) * r, y: ay - Math.sin(k * q) * r, ang: -Math.PI / 2 + k * q };
    } else { const ax = lerp(W / 2, R.cx, bend), ay = lerp(L.hwy.y, R.cy + R.R, bend), k = bend / R.R;
      if (k < 1e-5) return { x: ax - q, y: ay + lane, ang: Math.PI };
      const r = 1 / k - lane; return { x: ax - Math.sin(k * q) * r, y: ay - 1 / k + Math.cos(k * q) * r, ang: Math.PI + k * q };
    }
  }
  const Q0 = () => q0;                                      // a fixed turn of the whole ring, set in load()
  const wrapQ = q => { const Lp = sim.L * PXM(), half = Math.PI * L.ring.R; return ((q + half) % Lp + Lp) % Lp - half; };
  function hero(t) { const c = simClock(t), st = frameAt(c.run, c.ts), p = roadPt(wrapQ(st[0].x * PXM() - c.cam + Q0()), 1, 0); return { x: p.x, y: p.y, r: 13 }; }

  function road(bend, a, lanes, lift) {
    const R = L.ring, half = Math.PI * R.R, ext = bend > .999 ? half : 2600, u = 1 - bend, tw = R.road + (lanes - 1) * L.hwy.lane * u;      // the road widens as it straightens: no snap from one lane to three
    g.save(); g.globalAlpha *= a; g.lineCap = 'butt'; g.lineJoin = 'round';
    const path = (lane, q0, q1) => { g.beginPath(); for (let q = q0; q <= q1 + .5; q += 14) { const p = roadPt(Math.min(q, q1), bend, lane); q === q0 ? g.moveTo(p.x, p.y) : g.lineTo(p.x, p.y); } if (bend > .999) g.closePath(); };
    g.save(); g.shadowColor = `rgba(${Math.round(110 + 60 * lift)},${Math.round(96 + 50 * lift)},230,${.5 + .4 * lift})`; g.shadowBlur = 46 + 50 * lift; path(0, -ext, ext); g.lineWidth = tw; g.strokeStyle = 'rgba(16,14,44,.92)'; g.stroke(); g.restore();
    path(0, -ext, ext); g.lineWidth = tw; const gr = g.createLinearGradient(0, 0, W, H); gr.addColorStop(0, mix('#22235A', '#3A3A8A', lift * .6)); gr.addColorStop(1, mix('#1A1947', '#30307A', lift * .6)); g.strokeStyle = gr; g.stroke();
    for (const s of [-1, 1]) { path(s * (tw / 2 - 1.5), -ext, ext); g.lineWidth = 3 + 2 * lift; g.strokeStyle = rgba('#9D94FF', .8 + .2 * lift); g.stroke(); }
    if (lanes > 1) { g.setLineDash([26, 30]); for (let i = 1; i < lanes; i++) { path((i - lanes / 2) * L.hwy.lane * u, -ext, ext); g.lineWidth = 3; g.strokeStyle = rgba('#8F86F0', .38 * (1 - bend)); g.stroke(); } g.setLineDash([]); }
    g.restore();
  }
  function car(p, o) {                                     // o: {hero 0..1, brake 0..1, stop 0..1, smooth 0..1, hi 0..1, a, scale}
    const s = (o.scale ?? 1) * (1 + .3 * (o.hi ?? 0)), Lc = sim.car * PXM() * .98 * s, Wc = 28 * s; g.save(); g.globalAlpha *= (o.a ?? 1); g.translate(p.x, p.y); g.rotate(p.ang);
    if (o.brake > .02) { const rg = 24 + 84 * o.brake, gr = g.createRadialGradient(-Lc / 3, 0, 2, -Lc / 3, 0, rg); gr.addColorStop(0, rgba('#FF6A4A', Math.min(1, .88 * o.brake + .1))); gr.addColorStop(.4, rgba('#E8502F', .56 * o.brake)); gr.addColorStop(1, 'rgba(205,94,71,0)'); g.fillStyle = gr; g.beginPath(); g.arc(-Lc / 3, 0, rg, 0, 7); g.fill(); }
    if (o.hero > .05 || o.smooth > .05 || o.hi > .05) { g.shadowColor = o.smooth > .05 ? `rgba(170,220,255,${.9 * o.smooth})` : o.hero > .05 ? rgba(PAL.dot, .95 * o.hero) : rgba(PAL.paper, .9 * o.hi); g.shadowBlur = 26; }
    const tint = Math.max((o.stop ?? 0) * .5, Math.min(1, (o.brake ?? 0) * 1.25)), body = o.smooth > 0 ? mixc(PAL.sand, '#E57A58', PAL.calm, tint, o.smooth) : mixc(PAL.sand, '#EE5A3A', PAL.dot, tint, o.hero || 0);   // a car turns red while it brakes, and stays warm while it is stopped
    K.rr(-Lc / 2, -Wc / 2, Lc, Wc, 8 * s); g.fillStyle = body; g.fill(); g.shadowBlur = 0;
    if (o.hi > .02 && !o.hero) { g.fillStyle = `rgba(255,255,255,${.6 * o.hi})`; g.fill(); }                                    // counted: a flash of white
    K.rr(-Lc * .2, -Wc / 2 + 4 * s, Lc * .42, Wc - 8 * s, 4 * s); g.fillStyle = 'rgba(14,13,39,.34)'; g.fill();                 // cabin glass
    g.fillStyle = rgba('#FF5A3C', .25 + .75 * clamp(o.brake * 1.6)); g.fillRect(-Lc / 2, -Wc / 2 + 2 * s, 3.5 * s, 6 * s); g.fillRect(-Lc / 2, Wc / 2 - 8 * s, 3.5 * s, 6 * s);   // tail lights
    g.restore();
  }
  function cars(o) {                                       // draws every car; returns main-lane cars by index, plus .all with the highway copies
    const st = frameAt(o.run, o.ts), px = PXM(), Lp = sim.L * px, out = [], lanes = o.lanes || 1, all = []; out.all = all;
    for (let ln = 0; ln < lanes; ln++) {
      const mid = (lanes - 1) / 2, laneOff = (ln - mid) * L.hwy.lane, shift = ln === mid ? 0 : [4.4, -3.1, 0, 2.6, -4.9][(ln + (lanes === 3 ? 1 : 0)) % 5] * px, la = ln === mid ? 1 : o.sideA ?? 1;
      for (const c of st) {
        const q = wrapQ(c.x * px - (o.cam ?? 0) + shift + Q0()), reps = o.bend > .999 ? [0] : [-2, -1, 0, 1, 2];
        for (const r of reps) {
          const qq = q + r * Lp; if (Math.abs(qq) > 1500) continue;
          const pop = o.pop ? o.pop(c.k) : 1; if (pop <= 0) continue;
          const p = roadPt(qq, o.bend, laneOff * (1 - o.bend)), mainLane = ln === mid, edge = r === 0 ? 1 : (1 - o.bend);
          const brake = clamp(Math.sqrt(Math.max(0, -c.a - .12) / 5)) + (c.v < .4 ? .36 : 0);     // brake lights: a tap already shows, a hard stop glows fully
          car(p, { hero: mainLane && r === 0 && c.k === 0 ? (o.heroMix ?? 1) : 0, smooth: mainLane && c.k === o.smoothCar && r === 0 ? (o.smoothMix ?? 1) : 0, brake: clamp(brake + (o.heat ? o.heat(c.k) * .6 : 0)), stop: clamp(1 - c.v / 3.2), hi: mainLane && o.hi ? o.hi(c.k) : 0, a: la * edge * clamp(pop * 1.5), scale: lerp(.2, 1, E.back(clamp(pop))) });
          if (mainLane) { if (r === 0) out[c.k] = { p, c, qq }; all.push({ p, c, qq }); }
        }
      }
    }
    return out;
  }
  function arcArrow(cx, cy, r, a0, a1, col, lw, a, head = 26) {   // arrow along a circle from angle a0 to a1 (screen radians)
    if (a <= 0) return; g.save(); g.globalAlpha *= a; g.strokeStyle = col; g.fillStyle = col; g.lineWidth = lw; g.lineCap = 'round';
    g.beginPath(); g.arc(cx, cy, r, a0, a1, a1 < a0); g.stroke(); const d = a1 < a0 ? -1 : 1, x = cx + Math.cos(a1) * r, y = cy + Math.sin(a1) * r;
    g.translate(x, y); g.rotate(a1 + d * Math.PI / 2); g.beginPath(); g.moveTo(head * .9, 0); g.lineTo(-head * .5, -head * .62); g.lineTo(-head * .5, head * .62); g.closePath(); g.fill(); g.restore();
  }
  // time-space chart (16:9 long cut): car paths as lines; the jam is the band where they go flat, slanting backward
  function chart(a, tsEnd, span = 30) {
    const C = L.chart; if (!C || a <= 0) return; g.save(); g.globalAlpha *= a; const A0 = g.globalAlpha;
    K.rr(C.x - 50, C.y - 60, C.w + 80, C.h + 120, 30); g.fillStyle = 'rgba(16,14,44,.62)'; g.fill(); g.strokeStyle = 'rgba(150,136,250,.4)'; g.lineWidth = 1.5; g.stroke();
    g.save(); g.beginPath(); g.rect(C.x, C.y, C.w, C.h); g.clip(); const t0 = tsEnd - span, fr = sim.A, i0 = Math.max(0, Math.floor(t0 / sim.dt)), i1 = Math.min(fr.length - 1, Math.floor(tsEnd / sim.dt));
    for (let k = 0; k < sim.N; k++) { let prev = null; for (let i = i0; i <= i1; i += 2) { const f = fr[i], x = C.x + (i * sim.dt - t0) / span * C.w, y = C.y + C.h - (f.x[k] % sim.L) / sim.L * C.h, v = f.v[k];
        if (prev && Math.abs(prev.y - y) < C.h / 2) { g.beginPath(); g.moveTo(prev.x, prev.y); g.lineTo(x, y); g.lineWidth = k === 0 ? 4 : 2.2; g.strokeStyle = k === 0 ? PAL.dot : mix('#E0563A', '#9A93E6', clamp(v / 6)); g.globalAlpha = A0 * (k === 0 ? 1 : lerp(.95, .6, clamp(v / 6))); g.stroke(); } prev = { x, y }; } }
    g.restore(); g.strokeStyle = rgba(PAL.lav, .6); g.lineWidth = 2; g.beginPath(); g.moveTo(C.x, C.y); g.lineTo(C.x, C.y + C.h); g.lineTo(C.x + C.w, C.y + C.h); g.stroke();
    K.mono('time →', C.x + C.w - 60, C.y + C.h + 30, 1, 24); g.save(); g.translate(C.x - 4, C.y + C.h / 2); g.rotate(-Math.PI / 2); K.mono('position on the road →', 0, -10, 1, 26); g.restore();
    K.mono('each line is one car', C.x + C.w / 2, C.y - 30, 1, 24, PAL.paper); g.restore();
  }

  // hook icons: the two usual suspects, struck out as the voice rules them out
  let icl = null;
  function suspect(kind, x, y, s, t0) {
    const u = prog(t0.t, t0.a, t0.a + .22); if (u <= 0) return; const st = prog(t0.t, t0.a + .3, t0.a + .46), out = 1 - prog(t0.t, t0.end - .25, t0.end), A = E.out(u) * out; if (A <= 0) return;
    if (!icl) { icl = document.createElement('canvas'); icl.width = icl.height = 300; }
    const c = icl.getContext('2d'), keep = g; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, 300, 300); c.translate(150, 150); c.scale(1.5, 1.5); use(c);
    const col = mix(PAL.paper, '#8C87A6', st); g.strokeStyle = col; g.fillStyle = col; g.lineWidth = 5.5; g.lineCap = 'round'; g.lineJoin = 'round';
    if (kind === 0) {                                        // two cars, nose to nose, seen from above like the cars on the road
      for (const sg of [-1, 1]) { g.save(); g.translate(sg * 30, 12); g.rotate(sg * .3); g.scale(sg, 1);
        K.rr(-30, -17, 60, 34, 9); g.stroke(); K.rr(-12, -11, 22, 22, 5); g.fill();                                     // body and cabin
        g.beginPath(); g.moveTo(-30, -8); g.lineTo(-24, -4); g.lineTo(-30, 1); g.lineTo(-25, 6); g.stroke(); g.restore(); }   // the crumpled nose
      g.lineWidth = 5; g.beginPath(); for (const [a, r0, r1] of [[-1.571, 24, 44], [-2.2, 26, 40], [-.94, 26, 40], [-2.75, 30, 38], [-.39, 30, 38]]) { g.moveTo(Math.cos(a) * r0, 6 + Math.sin(a) * r0); g.lineTo(Math.cos(a) * r1, 6 + Math.sin(a) * r1); } g.stroke(); }
    else { g.beginPath(); g.moveTo(-20, 28); g.lineTo(-6, -40); g.lineTo(6, -40); g.lineTo(20, 28); g.closePath(); g.stroke();   // a road cone with two solid bands
      g.beginPath(); g.moveTo(-10.5, -18); g.lineTo(10.5, -18); g.lineTo(13, -6); g.lineTo(-13, -6); g.closePath(); g.fill(); g.beginPath(); g.moveTo(-15.5, 6); g.lineTo(15.5, 6); g.lineTo(18, 18); g.lineTo(-18, 18); g.closePath(); g.fill(); K.rr(-34, 28, 68, 13, 5); g.stroke(); }
    if (st > 0) { g.strokeStyle = PAL.jam; g.lineWidth = 9; g.beginPath(); g.moveTo(-46, 46); g.lineTo(lerp(-46, 46, E.out(st)), lerp(46, -46, E.out(st))); g.stroke(); }
    use(keep); const sc = lerp(.6, 1, E.back(u, 2.2)) * s / 150; g.save(); g.globalAlpha *= A; g.drawImage(icl, x - 150 * sc, y - 150 * sc, 300 * sc, 300 * sc); g.restore();
  }
  // the front of the jam: where a crash would be. Index of the first stopped car whose leader is moving.
  function jamHead(st) { const N = sim.N; for (let k = 0; k < N; k++) if (st[k].v < 1.0 && st[(k - 1 + N) % N].v >= 1.0) return k; return -1; }
  // first open stretch of road past the head car: the middle of the first gap of 9 m or more among the cars pulling away
  function openRoad(st, hk) { const N = sim.N; let best = null; for (let j = 0; j < 6; j++) { const a = st[(hk - j + N) % N], b = st[(hk - j - 1 + N) % N], gap = ((b.x - a.x) % sim.L + sim.L) % sim.L - sim.car; if (!best || gap > best.gap) best = { gap, x: a.x + (gap + sim.car) / 2 }; if (gap >= 9) break; } return best; }

  function draw(t, env) {
    use(K.g); const R = L.ring, px = PXM(), N = sim.N, main = g;
    const unroll = E.io(prog(t, X.unroll, X.unroll + 1.5)) - E.io(prog(t, X.reroll, X.reroll + 1.4)), bend = 1 - unroll, lanes = unroll > .001 ? L.hwy.lanes : 1;
    const { run, ts, cam, smoothCar } = simClock(t), st = frameAt(run, ts);
    const sx = L.shift ? L.shift * (E.io(prog(t, X.wave - .2, X.wave + .6)) - E.io(prog(t, X.unroll - .7, X.unroll))) : 0;   // wide: the ring makes room for the chart
    const Z = 1 + (L.hwy.zoom - 1) * unroll, zc = TALL ? [lerp(R.cx, L.hwy.x, unroll), R.cy] : [W / 2, L.hwy.y], zp = p => ({ x: zc[0] + (p.x - zc[0]) * Z, y: zc[1] + (p.y - zc[1]) * Z });
    g.save(); g.translate(sx, 0);
    if (unroll > .001) { if (!lay) { lay = document.createElement('canvas'); lay.width = W; lay.height = H; } use(lay.getContext('2d')); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.clearRect(0, 0, W, H); g.translate(zc[0], zc[1]); g.scale(Z, Z); g.translate(-zc[0], -zc[1]); }
    const arrive = env.arrive || 0;
    road(bend, 1, lanes, arrive);
    // landing: a soft shock ring leaves the road as the camera arrives
    const sw = prog(t, X.land - .02, X.land + .5); if (sw > 0 && sw < 1) { g.save(); g.globalAlpha *= (1 - sw) * .5; g.lineWidth = 3; g.strokeStyle = '#B9B0FF'; g.beginPath(); g.arc(R.cx, R.cy, R.R + R.road / 2 + 14 + 84 * E.out(sw), 0, 7); g.stroke(); g.restore(); }
    // counting sweep: each car lifts as it is counted
    const cdt = S.countDur / N, hi = t > X.count - .3 && t < X.count + S.countDur + .4 ? (k => Math.exp(-Math.pow((t - (X.count + (k + .5) * cdt)) / .08, 2))) : null;
    const tR = X.rewind + RW();
    const heat = bend > .99 && t > X.tap && t < X.wave + 2 ? (k => { const b = brakeOn.find(q => q.k === k); return b && t >= b.t ? 1 - K.smooth(prog(t, b.t + .5, b.t + 2.4)) : 0; }) : null;   // a car stays lit for a moment after it brakes, so the wave leaves a red trail
    const drawn = cars({ run, ts, bend, lanes, cam, smoothCar, heat, smoothMix: E.out(prog(t, X.fix, X.fix + .45)), hi, pop: k => k === 0 ? env.heroIn : t < tR - .34 ? 1 : t < X.count - .12 ? 1 - prog(t, tR - .34, tR - .06) : prog(t, X.count + (k + .5) * cdt - .1, X.count + (k + .5) * cdt + .12), heroMix: (1 - clamp(unroll * 2.5)) * (t < X.reroll ? 1 - K.smooth(prog(t, X.lowEnd - .5, X.lowEnd + .3)) * (t > X.rewind ? 1 : 0) : E.io(prog(t, X.out - .9, X.out - .3))), sideA: clamp(unroll * 1.4 - .3) });
    if (unroll > .001) {                                    // highway: fade the road out toward the frame edges
      g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'destination-in'; const H2 = L.hwy, a = Math.pow(1 - unroll, 2.4); let gr;
      if (TALL) { gr = g.createLinearGradient(0, 0, 0, H); const st = (y, v) => gr.addColorStop(y / H, `rgba(0,0,0,${v})`);
        st(0, 0); st(296, 0); st(H2.m0, a); st(lerp(H2.m0, H2.m1, .35), lerp(a, 1, .2)); st(lerp(H2.m0, H2.m1, .7), lerp(a, 1, .68)); st(H2.m1, 1); st(H2.m2, 1); st(lerp(H2.m2, H2.m3, .3), lerp(1, a, .32)); st(lerp(H2.m2, H2.m3, .65), lerp(1, a, .8)); st(H2.m3, a); st(1322, 0); st(H, 0); }
      else { gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, `rgba(0,0,0,${a})`); gr.addColorStop(.1, '#000'); gr.addColorStop(.9, '#000'); gr.addColorStop(1, `rgba(0,0,0,${a})`); }
      g.fillStyle = gr; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; use(main); g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(lay, 0, 0); g.restore();
    }
    // hero's own beats: a squash-pop when the dot lands, a pulse when it taps the brakes
    const hp = drawn[0];
    if (hp && bend > .99) {
      const lp = prog(t, X.land + .1, X.land + .7); if (lp > 0 && lp < 1) { g.save(); g.globalAlpha *= (1 - lp) * .8; g.lineWidth = 4; g.strokeStyle = PAL.dot; g.beginPath(); g.arc(hp.p.x, hp.p.y, 20 + 70 * E.out(lp), 0, 7); g.stroke(); g.restore(); }
      for (const dl of [0, .16]) { const tT = X.tap + .4 / S.speed.tap + dl, tp = prog(t, tT, tT + .6); if (tp > 0 && tp < 1) { g.save(); g.globalAlpha *= (1 - tp) * .9; g.lineWidth = 5; g.strokeStyle = '#FF6A4A'; g.beginPath(); g.arc(hp.p.x, hp.p.y, 22 + 84 * E.out(tp), 0, 7); g.stroke(); g.restore(); } }
    }
    if (bend > .99 && t > X.tap && t < X.wave + 1) for (const b of brakeOn) { const tp = prog(t, b.t, b.t + .6), d = drawn[b.k]; if (d && tp > 0 && tp < 1) { g.save(); g.globalAlpha *= (1 - tp) * .95; g.lineWidth = 5 - 2 * tp; g.strokeStyle = '#FF6A4A'; g.beginPath(); g.arc(d.p.x, d.p.y, 20 + 62 * E.out(tp), 0, 7); g.stroke(); g.restore(); } }
    const sc = drawn[sim.smooth]; if (sc && bend > .99) for (const dl of [0, .18]) { const tp = prog(t, X.fix + .05 + dl, X.fix + .7 + dl); if (tp > 0 && tp < 1) { g.save(); g.globalAlpha *= (1 - tp) * .9; g.lineWidth = 5; g.strokeStyle = PAL.calm; g.beginPath(); g.arc(sc.p.x, sc.p.y, 22 + 84 * E.out(tp), 0, 7); g.stroke(); g.restore(); } }
    // rewind mark
    const rw = prog(t, X.rewind - .02, X.rewind + .14) * (1 - prog(t, X.rewind + RW() - .2, X.rewind + RW() + .05));
    if (rw > 0) { g.save(); g.globalAlpha *= rw; g.fillStyle = PAL.paper; const s = 54, dx = -8 - 30 * E.io(prog(t, X.rewind, X.rewind + RW())); for (const o of [-s * .55, s * .55]) { g.beginPath(); g.moveTo(R.cx + o + dx - s * .5, R.cy - 24); g.lineTo(R.cx + o + dx + s * .5, R.cy - 24 - s * .62); g.lineTo(R.cx + o + dx + s * .5, R.cy - 24 + s * .62); g.closePath(); g.fill(); } g.restore(); K.mono('back to the start', R.cx, R.cy + 52, rw * .9, 34); }
    // the experiment: count, track, speed
    const aCount = E.out(prog(t, X.count - .22, X.count + .04)) * (1 - prog(t, X.tap - .5, X.tap - .1));
    if (aCount > 0) { const n = clamp(Math.floor((t - X.count) / cdt) + 1, 1, N); K.mono(n === 1 ? '1 car' : `${n} cars`, R.cx, R.cy - 34, aCount, 88, PAL.paper); K.mono(`${Math.round(sim.veq * 2.23694)} mph`, R.cx, R.cy + 58, aCount * E.out(prog(t, X.steady, X.steady + .3)), 60, PAL.orange); }
    // the hook: no crash, no roadwork, and nothing at the front of the jam
    if (t < X.rewind + .1) {
      suspect(0, R.cx - 112, R.cy - 6, 190, { t, a: X.no1, end: X.head });
      suspect(1, R.cx + 112, R.cy - 6, 190, { t, a: X.no2, end: X.head });
      const aM = E.out(prog(t, X.head, X.head + .3)) * (1 - prog(t, X.rewind - .3, X.rewind - .06));
      if (aM > 0) { const qf = wrapQ((trk.head(t) + sim.car / 2 + 1.7) * px - cam + Q0());     // a car's nose length ahead of the first stopped car
        const pin = roadPt(qf, 1, R.road / 2 + 16), pout = roadPt(qf, 1, -R.road / 2 - 16), dx = R.cx - pin.x, dy = R.cy - pin.y, dl = Math.hypot(dx, dy), ux = dx / dl, uy = dy / dl, gr = E.out(prog(t, X.head, X.head + .35));
        g.save(); g.globalAlpha *= aM; g.strokeStyle = PAL.paper; g.lineCap = 'round'; g.lineWidth = 5; g.setLineDash([4, 11]); g.beginPath(); g.moveTo(lerp((pin.x + pout.x) / 2, pout.x, gr), lerp((pin.y + pout.y) / 2, pout.y, gr)); g.lineTo(lerp((pin.x + pout.x) / 2, pin.x, gr), lerp((pin.y + pout.y) / 2, pin.y, gr)); g.stroke();
        g.setLineDash([]); g.lineWidth = 3; g.globalAlpha *= .85; const bx = R.cx, by = R.cy - 8, ddx = pin.x - bx, ddy = pin.y - by, sB = Math.min(292 / Math.max(1, Math.abs(ddx)), 86 / Math.max(1, Math.abs(ddy)), .92), lx = bx + ddx * sB, ly = by + ddy * sB; g.beginPath(); g.moveTo(pin.x + ux * 10, pin.y + uy * 10); g.lineTo(lerp(pin.x + ux * 10, lx, gr), lerp(pin.y + uy * 10, ly, gr)); g.stroke(); g.beginPath(); g.arc(pin.x + ux * 6, pin.y + uy * 6, 6, 0, 7); g.fillStyle = PAL.paper; g.fill(); g.restore();
        K.mono('front of the jam', R.cx, R.cy - 52, aM * .9, 36); K.label('Nothing there.', R.cx, R.cy + 18, aM, 74); }
    }
    // the cascade, readable with the sound off: the lowest speed any car has reached since the tap, falling to zero
    const aLow = E.out(prog(t, X.tap + .25, X.tap + .6)) * (1 - prog(t, X.lowEnd - .3, X.lowEnd));
    if (aLow > 0 && bend > .99) { const v = sim.low[Math.min(sim.low.length - 1, Math.floor(ts / sim.dt))], stopped = v < .3, col = mix(PAL.paper, PAL.jam, clamp(1 - v / 4));
      K.mono(stopped ? 'stopped' : 'lowest speed', R.cx, R.cy - 78, aLow * .95, 42, stopped ? PAL.jam : PAL.lav); const num = String(stopped ? 0 : Math.round(v * 2.23694)), fs = 132, cell = fs * .63; g.save(); g.globalAlpha *= aLow; K.font(500, 62, 'mono'); const uw = g.measureText('mph').width, x0 = R.cx - (num.length * cell + 20 + uw) / 2;
      g.fillStyle = col; g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillText('mph', x0 + num.length * cell + 20, R.cy + 60); K.font(600, fs); g.textAlign = 'center'; for (let i = 0; i < num.length; i++) g.fillText(num[i], x0 + (i + .5) * cell, R.cy + 60); g.restore(); }
    // the aha: cars forward (cream, beside the free road), jam backward (coral, beside the jam). Both inside the ring.
    const aAha = E.out(prog(t, X.lowEnd, X.lowEnd + .35)) * (1 - prog(t, X.unroll - .35, X.unroll)) * (bend > .99 ? 1 : 0);
    if (aAha > 0) {
      const sa = (TALL ? Math.PI : Math.PI / 2) + (trk.mid(t) * px + Q0()) / R.R, g1 = E.out(prog(t, X.lowEnd + .05, X.lowEnd + .6)), g2 = E.out(prog(t, X.wave2, X.wave2 + .6));
      arcArrow(R.cx, R.cy, R.R - R.road / 2 - 40, sa + 1.75, sa + 1.75 + 1.0 * g1, PAL.paper, 8, aAha * g1 * .95, 26);
      arcArrow(R.cx, R.cy, R.R - R.road / 2 - 40, sa + .55, sa + .55 - 1.15 * g2, PAL.jam, 13, aAha * g2, 34);
      K.label('Cars', R.cx, R.cy - 118, aAha * g1, 76); K.label('Jam', R.cx, R.cy + 52, aAha * g2, 76, PAL.jam);
      K.mono('forward', R.cx, R.cy - 52, aAha * g1 * .85, 40); K.mono('backward', R.cx, R.cy + 118, aAha * g2 * .9, 40, PAL.jam);
    }
    g.restore();                                            // end ring shift
    if (!TALL && aAha > 0) chart(aAha * prog(t, X.wave + .3, X.wave + .9), ts);
    // highway labels (9:16 layout; the 16:9 labels come with the long cut)
    const aH = E.out(prog(t, X.unroll + 1.2, X.unroll + 1.6)) * (1 - K.smooth(prog(t, X.reroll - .4, X.reroll)));
    if (aH > 0 && TALL) {
      const gg = E.out(prog(t, X.gone, X.gone + .5)), hx = L.hwy.x, rx = hx + L.hwy.lanes / 2 * L.hwy.lane * Z + 10, ax = hx - L.hwy.lanes / 2 * L.hwy.lane * Z - 116;   // "Started it" sits top left, clear of the car tagged "you" when it drives off up the right side
      const cy0 = 478 - 30 * E.out(prog(t, X.gone, X.gone + 1.1)); g.save(); g.globalAlpha *= aH * gg; g.fillStyle = PAL.dot; g.beginPath(); g.moveTo(ax, cy0 - 80); g.lineTo(ax - 15, cy0 - 48); g.lineTo(ax + 15, cy0 - 48); g.closePath(); g.fill(); g.restore();
      car({ x: ax, y: cy0, ang: -Math.PI / 2 }, { hero: 1, a: aH * gg, scale: 1.15 });                                 // the orange car that tapped, driving off up the road
      K.label('Started it', ax, 548, aH * gg, 42, PAL.dot); K.mono('long gone', ax, 602, aH * gg * .9, 34, PAL.dot);
      const Lp = sim.L * px; let ty = null; for (const r of [-1, 0, 1]) { const y = zp(roadPt(wrapQ(trk.tail(t) * px + Q0()) + r * Lp, 0, 0)).y + sim.car * px * Z / 2; if (ty === null || Math.abs(y - 1000) < Math.abs(ty - 1000)) ty = y; }
      { const jy = clamp(ty, 560, 1120), xx = hx - L.hwy.lanes / 2 * L.hwy.lane * Z - 62;
        g.save(); g.globalAlpha *= aH; g.strokeStyle = PAL.jam; g.fillStyle = PAL.jam; g.lineWidth = 12; g.lineCap = 'round'; g.beginPath(); g.moveTo(xx, jy - 120); g.lineTo(xx, jy + 6); g.stroke(); g.beginPath(); g.moveTo(xx, jy + 52); g.lineTo(xx - 28, jy); g.lineTo(xx + 28, jy); g.closePath(); g.fill(); g.restore();
        K.label('The jam', xx - 44, jy - 96, aH, 58, PAL.jam, 'right'); K.mono('rolls back', xx - 44, jy - 40, aH * .9, 38, PAL.jam, 'right'); K.label('about 10 mph', xx - 44, jy + 10, aH * E.out(prog(t, X.mph, X.mph + .35)), 34, PAL.paper, 'right', 500);
        let you = null; for (const d of drawn.all) { if (d.c.k !== youIdx) continue; const y = zp(d.p).y; if (y > L.hwy.m0 + 40 && y < L.hwy.m2 + 20 && (!you || Math.abs(y - 800) < Math.abs(you.y - 800))) you = { y, d }; }
        if (you) { const yp = zp(you.d.p), ya = aH * E.out(prog(t, X.you, X.you + .4)); K.tag('you', rx + 82, yp.y, ya, PAL.paper, 'rgba(30,28,80,.85)', 40); g.save(); g.globalAlpha *= ya; g.strokeStyle = PAL.paper; g.lineWidth = 4; g.beginPath(); g.arc(yp.x, yp.y, 40, 0, 7); g.stroke(); g.restore();
          g.save(); g.globalAlpha *= ya; g.strokeStyle = rgba(PAL.paper, .8); g.lineWidth = 3; g.beginPath(); g.moveTo(rx + 20, yp.y); g.lineTo(yp.x + 44, yp.y); g.stroke(); g.restore(); } }
    }
    // highway labels, 16:9 layout: the road runs across the frame and the cars drive left, so the jam rolls back to the right
    if (aH > 0 && !TALL) {
      const gg = E.out(prog(t, X.gone, X.gone + .5)), hy = L.hwy.y, half = L.hwy.lanes / 2 * L.hwy.lane * Z, top = hy - half, bot = hy + half, Lp = sim.L * px;
      const ax = 330 - 34 * E.out(prog(t, X.gone, X.gone + 1.1)), ay = top - 54; g.save(); g.globalAlpha *= aH * gg; g.fillStyle = PAL.dot; g.beginPath(); g.moveTo(ax - 80, ay); g.lineTo(ax - 48, ay - 15); g.lineTo(ax - 48, ay + 15); g.closePath(); g.fill(); g.restore();
      car({ x: ax, y: ay, ang: Math.PI }, { hero: 1, a: aH * gg, scale: 1.15 });
      K.label('Started it', 330, ay - 98, aH * gg, 42, PAL.dot); K.mono('long gone', 330, ay - 52, aH * gg * .9, 32, PAL.dot);
      let tx = null; for (const r of [-1, 0, 1]) { const x = zp(roadPt(wrapQ(trk.tail(t) * px + Q0()) + r * Lp, 0, 0)).x + sim.car * px * Z / 2; if (tx === null || Math.abs(x - 1150) < Math.abs(tx - 1150)) tx = x; }
      const jx = clamp(tx, 760, 1560), yy = bot + 58;
      g.save(); g.globalAlpha *= aH; g.strokeStyle = PAL.jam; g.fillStyle = PAL.jam; g.lineWidth = 12; g.lineCap = 'round'; g.beginPath(); g.moveTo(jx - 150, yy); g.lineTo(jx - 4, yy); g.stroke(); g.beginPath(); g.moveTo(jx + 44, yy); g.lineTo(jx - 8, yy - 28); g.lineTo(jx - 8, yy + 28); g.closePath(); g.fill(); g.restore();
      K.label('The jam', jx - 60, yy + 62, aH, 52, PAL.jam); K.mono('rolls back', jx - 60, yy + 110, aH * .9, 34, PAL.jam); K.label('about 10 mph', jx - 60, yy + 152, aH * E.out(prog(t, X.mph, X.mph + .35)), 32, PAL.paper, 'center', 500);
      let you = null; for (const d of drawn.all) { if (d.c.k !== youIdx) continue; const x = zp(d.p).x; if (x > 200 && x < W - 200 && (!you || Math.abs(x - L.hwy.youAt) < Math.abs(you.x - L.hwy.youAt))) you = { x, d }; }
      if (you) { const yp = zp(you.d.p), ya = aH * E.out(prog(t, X.you, X.you + .4)); K.tag('you', yp.x, top - 62, ya, PAL.paper, 'rgba(30,28,80,.85)', 36); g.save(); g.globalAlpha *= ya; g.strokeStyle = PAL.paper; g.lineWidth = 4; g.beginPath(); g.arc(yp.x, yp.y, 34, 0, 7); g.stroke(); g.strokeStyle = rgba(PAL.paper, .8); g.lineWidth = 3; g.beginPath(); g.moveTo(yp.x, top - 28); g.lineTo(yp.x, yp.y - 36); g.stroke(); g.restore(); }
    }
    // the fix: one smooth car, the gap it leaves, and the moment the ring is calm
    if (t >= X.fix && drawn[sim.smooth]) {
      const d = drawn[sim.smooth], lead = drawn[(sim.smooth - 1 + N) % N], aF = E.out(prog(t, X.fix + .2, X.fix + .7)) * (1 - prog(t, X.out - .4, X.out));
      if (lead && bend > .99) { const Lp = sim.L * px, gapA = (((lead.qq - d.qq) % Lp + Lp) % Lp) / R.R - .22, aG = aF * clamp((gapA - .1) / .25) * E.out(prog(t, X.fix + .6, X.fix + .95)), a0 = (TALL ? Math.PI : Math.PI / 2) + d.qq / R.R + .11;
        if (aG > 0) { const am = a0 + gapA / 2, wA = K.smooth(clamp((gapA - .42) / .22)), br = .105 * wA;                 // the dotted line parts to make room for the word
          g.save(); g.globalAlpha *= aG; g.lineCap = 'butt'; g.beginPath(); g.arc(R.cx, R.cy, R.R, a0, a0 + gapA); g.lineWidth = R.road - 18; g.strokeStyle = rgba(PAL.calm, .15); g.stroke();
          g.lineCap = 'round'; g.setLineDash([4, 15]); g.lineWidth = 5; g.strokeStyle = rgba(PAL.calm, .95); g.beginPath(); g.arc(R.cx, R.cy, R.R, a0 + .02, am - br); g.stroke(); g.beginPath(); g.arc(R.cx, R.cy, R.R, am + br, a0 + gapA - .02); g.stroke(); g.restore();
          K.mono('gap', R.cx + Math.cos(am) * R.R, R.cy + Math.sin(am) * R.R + 1, aG * wA, 30, PAL.calm); }
        const tC = X.fix + (sim.calmAfter ?? 60) / S.speed.fix, cOut = 1 - prog(t, tC - .14, tC + .02), cIn = E.out(prog(t, tC + .02, tC + .32));   // one line leaves before the next arrives
        const pS = S.phrases.find(q => /smooth car/.test(q.text)), tS = pS ? pS.a - .1 : X.fix, sIn = E.out(prog(t, tS + .14, tS + .44)); K.label('Leave a gap', R.cx, R.cy - 32, aF * (1 - prog(t, tS - .04, tS + .14)), 58, PAL.calm); K.label('One smooth car', R.cx, R.cy - 32 + (1 - sIn) * 8, aF * sIn, 58, PAL.calm); K.mono('soaking up the wave', R.cx, R.cy + 42, aF * cOut, 42, '#CFCAEE'); K.mono('wave calmed', R.cx, R.cy + 42 + (1 - cIn) * 8, aF * cIn, 42, PAL.paper); }
    }
  }
  // the header steps aside while the ring swings through it (opening into the highway, and closing again)
  const header = t => 1 - K.smooth(prog(t, X.unroll - .05, X.unroll + .2)) * (1 - K.smooth(prog(t, X.unroll + 1.0, X.unroll + 1.4))) - K.smooth(prog(t, X.reroll + .15, X.reroll + .45)) * (1 - K.smooth(prog(t, X.reroll + 1.15, X.reroll + 1.5)));
  const hud = t => { const sp = speedAt(t); return sp > 1 ? `simulation · ${sp}× speed` : null; };
  Jiffy.registerScene('traffic', { load, portal, hero, draw, blur, camera, hud, header });
})();
