// film.js : Jiffy explainer engine. The fixed parts of every video live here:
//   opening shot (logo, search field, typing, press), the wormhole, captions, lesson header, CTA, motion blur, grain.
// The per-topic diagram is a scene file (scenes/<name>.js) that registers itself with Jiffy.registerScene().
// Everything on screen is a pure function of time: Jiffy.draw(t) paints one frame, nothing runs on timers.
(function () {
  const { PAL, clamp, lerp, prog, smooth, E, rgba, mix } = K;
  const FPS = 30, SLAM = .2, ZMAX = 48, IRIS = .15;
  let W, H, TALL, main, mctx, samp, sctx, plate, plateBlur, plateSoft, LAY, S, X, scene, env, PC;
  const scenes = {};
  const img = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

  async function init(c) {
    W = c.w; H = c.h; TALL = H > W; S = c.script; X = S.cue;
    main = document.getElementById('c'); main.width = W; main.height = H; mctx = main.getContext('2d');
    samp = document.createElement('canvas'); samp.width = W; samp.height = H; sctx = samp.getContext('2d', c.cpuSamples ? { willReadFrequently: true } : undefined);
    K.use(mctx);
    plate = await img(TALL ? '../plates/nebula_tall.jpg' : '../plates/nebula_wide.jpg');
    await Promise.all(['400 60px Inter', '500 60px Inter', '600 60px Inter', '400 30px "DM Mono"', '500 30px "DM Mono"'].map(f => document.fonts.load(f)));
    plateBlur = blurred(plate, 46, 1.25); plateSoft = blurred(plate, 14, 1);
    LAY = TALL ? {
      tile: { cx: 540, cy: 930, w: 860, h: 420, r: 46, fs: 70, lh: 86, pad: 46 },
      logo: { cx: 540, cy: 606, fs: 50 },
      cam: { z0: 1.5, left: 64, top: 800 },
      cap: { cx: 540, y: 1388, fs: 68, lh: 86, maxw: 838 },
      pill: { cx: 540, y: 232, fs: 30 },
      cta: { head: 470, tile: 850, th: 330, url: 1200, sub: 1322, headfs: 122, urlfs: 64, subfs: 36 },
      tun: { K: 1050, a0: .60, b0: 1.0, c: .78 },
    } : {
      tile: { cx: 960, cy: 560, w: 1240, h: 300, r: 44, fs: 60, lh: 76, pad: 44 },
      logo: { cx: 960, cy: 318, fs: 46 },
      cam: { z0: 1.3, left: 240, top: 500 },
      cap: { cx: 960, y: 930, fs: 54, lh: 70, maxw: 1500 },
      pill: { cx: 960, y: 86, fs: 26 },
      cta: { head: 214, tile: 470, th: 250, url: 760, sub: 872, headfs: 104, urlfs: 58, subfs: 40 },
      tun: { K: 1100, a0: 1.0, b0: .58, c: .7 },
    };
    scene = scenes[S.scene]; if (!scene) throw new Error('scene not registered: ' + S.scene);
    env = { W, H, TALL, S, X, LAY, FPS, heroIn: 1, arrive: 0 };
    await scene.load(env);
    PC = scene.portal(env);                                // circle the wormhole lands on: {cx, cy, r}
    buildTunnel();
    document.body.dataset.ready = '1';
  }
  function blurred(im, px, gain) {                         // blur once at half res, reused every frame
    const o = document.createElement('canvas'); o.width = W / 2; o.height = H / 2; const g = o.getContext('2d');
    g.filter = `blur(${px / 2}px) brightness(${gain})`; const [x, y, w, h] = cover(im, W / 2, H / 2, 1.12); g.drawImage(im, x, y, w, h); return o;
  }
  function cover(im, w, h, z = 1) { const s = Math.max(w / im.width, h / im.height) * z; return [(w - im.width * s) / 2, (h - im.height * s) / 2, im.width * s, im.height * s]; }

  // ---------- backdrop ----------
  function backdrop(zoom, dim, soft) {
    const g = K.g; g.save(); g.fillStyle = PAL.ink; g.fillRect(0, 0, W, H);
    g.translate(W / 2, H / 2); g.scale(zoom, zoom); g.translate(-W / 2, -H / 2);
    const [x, y, w, h] = cover(plate, W, H, 1.0); g.drawImage(plate, x, y, w, h);
    if (soft > 0) { g.globalAlpha = soft; g.drawImage(plateSoft, -W * .06, -H * .06, W * 1.12, H * 1.12); g.globalAlpha = 1; }
    g.restore();
    if (dim > 0) { const dg = g.createLinearGradient(0, 0, 0, H); dg.addColorStop(0, rgba(PAL.ink, dim * .55)); dg.addColorStop(.7, rgba(PAL.ink, dim * .5)); dg.addColorStop(1, rgba(PAL.ink, dim * .12)); g.fillStyle = dg; g.fillRect(0, 0, W, H); }
  }
  function grain(t) {                                      // fine grain, seeded by the frame number
    const g = K.g, n = 1400, f = Math.round(t * FPS); let s = (f * 9301 + 49297) % 233280; const r = () => (s = (s * 9301 + 49297) % 233280) / 233280;
    g.save(); for (let i = 0; i < n; i++) { g.fillStyle = r() > .5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.06)'; g.fillRect(r() * W, r() * H, 2, 2); } g.restore();
  }

  // ---------- the search field (glass tile) ----------
  function glass(cx, cy, w, h, r, o = {}) {
    const g = K.g, a = o.alpha ?? 1, x = cx - w / 2, y = cy - h / 2; if (a <= 0) return;
    g.save(); g.globalAlpha *= a;
    g.save(); g.shadowColor = rgba('#6D5BD0', .55 * (o.glow ?? 1)); g.shadowBlur = 70; K.rr(x, y, w, h, r); g.fillStyle = 'rgba(20,16,50,.55)'; g.fill(); g.restore();
    g.save(); K.rr(x, y, w, h, r); g.clip();
    g.drawImage(plateBlur, -W * .06, -H * .06, W * 1.12, H * 1.12);
    g.fillStyle = 'rgba(24,22,66,.50)'; g.fillRect(x, y, w, h);
    let gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, 'rgba(190,170,255,.10)'); gr.addColorStop(.35, 'rgba(120,110,220,.02)'); gr.addColorStop(1, 'rgba(8,5,20,.22)'); g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.shadowColor = 'rgba(150,130,255,.55)'; g.shadowBlur = 34; g.lineWidth = 10; g.strokeStyle = 'rgba(150,130,255,.30)'; K.rr(x - 4, y - 4, w + 8, h + 8, r + 4); g.stroke();
    g.restore();
    gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, 'rgba(160,146,255,.95)'); gr.addColorStop(.5, 'rgba(120,108,220,.65)'); gr.addColorStop(1, 'rgba(150,136,250,.9)');
    g.lineWidth = 2.5; g.strokeStyle = gr; K.rr(x, y, w, h, r); g.stroke();
    const bp = o.beam ?? .72, bl = w * .34, bx = x + r + (w - 2 * r - bl) * bp;      // warm beam riding the top edge
    gr = g.createLinearGradient(bx, 0, bx + bl, 0); gr.addColorStop(0, 'rgba(227,158,103,0)'); gr.addColorStop(.55, 'rgba(240,190,140,.95)'); gr.addColorStop(1, 'rgba(227,158,103,0)');
    g.save(); g.shadowColor = rgba(PAL.orange, .9); g.shadowBlur = 18; g.strokeStyle = gr; g.lineWidth = 3; g.beginPath(); g.moveTo(bx, y); g.lineTo(bx + bl, y); g.stroke(); g.restore();
    g.restore();
  }
  function icon(kind, x, y, s, col) {                      // chip icons, drawn (no icon font)
    const g = K.g; g.save(); g.translate(x, y); g.strokeStyle = col; g.lineWidth = s * .13; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath();
    if (kind === 0) { g.moveTo(0, s * .5); g.lineTo(0, -s * .1); g.moveTo(0, s * .12); g.quadraticCurveTo(-s * .5, s * .1, -s * .48, -s * .3); g.quadraticCurveTo(-s * .05, -s * .3, 0, s * .12); g.moveTo(0, -s * .1); g.quadraticCurveTo(s * .05, -s * .55, s * .5, -s * .5); g.quadraticCurveTo(s * .5, -s * .1, 0, -s * .1); }
    if (kind === 1) { g.moveTo(-s * .5, s * .3); g.lineTo(-s * .12, -s * .08); g.lineTo(s * .1, s * .14); g.lineTo(s * .5, -s * .28); g.moveTo(s * .2, -s * .3); g.lineTo(s * .5, -s * .3); g.lineTo(s * .5, 0); }
    if (kind === 2) { g.moveTo(-s * .55, -s * .08); g.lineTo(0, -s * .34); g.lineTo(s * .55, -s * .08); g.lineTo(0, s * .18); g.closePath(); g.moveTo(-s * .3, s * .08); g.lineTo(-s * .3, s * .34); g.quadraticCurveTo(0, s * .52, s * .3, s * .34); g.lineTo(s * .3, s * .08); }
    g.stroke(); g.restore();
  }
  const btnWorld = (cy, h) => { const L = LAY.tile; return [L.cx + L.w / 2 - L.pad - 36, (cy ?? L.cy) + (h ?? L.h) / 2 - L.pad - 30]; };
  // o: {text, typed, typing, placeholder, ready 0..1, press 0..1, pulse 0..1, arrow 0..1, alpha, scale, cy, h, beam}
  function promptTile(t, o) {
    const g = K.g, L = LAY.tile, sc = o.scale ?? 1, th = o.h ?? L.h, w = L.w * sc, h = th * sc, cx = L.cx, cy = o.cy ?? L.cy;
    if (!o.noGlass) glass(cx, cy, w, h, L.r * sc, { alpha: o.alpha ?? 1, beam: o.beam, glow: o.glow });
    const ui = o.alpha ?? 1; if (ui <= 0) return;
    g.save(); g.globalAlpha *= ui; g.translate(cx, cy); g.scale(sc, sc);
    const x0 = -L.w / 2 + L.pad, y0 = -th / 2 + L.pad + L.fs * .78;
    K.font(500, L.fs); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    const full = o.text || '', lines = K.bwrap(full, L.w - 2 * L.pad - 8);
    let n = o.typed ?? full.length, cxp = x0, cyp = y0;
    if (!full || n <= 0) {
      if (o.placeholder) { const av = L.w - 2 * L.pad - 34, pw = g.measureText(o.placeholder).width; if (pw > av) K.font(500, Math.floor(L.fs * av / pw)); g.fillStyle = rgba(PAL.lav, .62 * (o.phA ?? 1)); g.fillText(o.placeholder, x0 + 18, y0); K.font(500, L.fs); }
    } else {
      g.fillStyle = rgba(PAL.paper, o.textA ?? 1); let used = 0;
      lines.forEach((ln, i) => { const take = clamp(n - used, 0, ln.length); if (take > 0 || i === 0) { const s = ln.slice(0, take); g.fillText(s, x0, y0 + i * L.lh); cxp = x0 + g.measureText(s).width; cyp = y0 + i * L.lh; } used += ln.length + 1; });
    }
    if (o.cursor ?? true) { const blink = o.typing ? 1 : (Math.floor(t * 2 + .25) % 2 ? .12 : 1); g.fillStyle = rgba(PAL.sand, blink); g.fillRect(cxp + 5, cyp - L.fs * .82, 4, L.fs * 1.02); }
    const by = th / 2 - L.pad - 30, names = ['Beginner', 'Intermediate', 'Advanced']; let bx = -L.w / 2 + L.pad; K.font(500, 23);
    const cA = o.chipA ?? 1; g.save(); g.globalAlpha *= cA;
    if (cA > 0) names.forEach((nm, i) => {
      const tw = g.measureText(nm).width, cw = tw + 66, ch = 54; K.rr(bx, by - ch / 2, cw, ch, 28);
      g.fillStyle = i === 0 ? PAL.paper : 'rgba(255,255,255,.07)'; g.fill(); if (i) { g.strokeStyle = 'rgba(255,255,255,.10)'; g.lineWidth = 1.5; g.stroke(); }
      icon(i, bx + 27, by, 19, i === 0 ? PAL.night : rgba(PAL.lav, .85)); g.fillStyle = i === 0 ? PAL.night : rgba(PAL.lav, .92); g.textBaseline = 'middle'; g.fillText(nm, bx + 47, by + 1); g.textBaseline = 'alphabetic'; bx += cw + 12;
    });
    g.restore();
    // send button and hint. press: the button sinks (0..1). pulse: the invite on the CTA.
    const rd = o.ready ?? 0, pr = o.press ?? 0, pu = o.pulse ?? 0, br = 36 * (1 - .15 * pr) * (1 + .1 * pu), bxx = L.w / 2 - L.pad - 36;
    K.font(500, 21); g.textAlign = 'right'; g.textBaseline = 'middle'; g.fillStyle = rgba(PAL.lav, lerp(.45, .85, rd) * (o.hintA ?? 1) * cA); g.fillText(rd > .5 ? 'Enter ↵' : 'Type a topic first', bxx - 54, by + 1);
    const halo = g.createRadialGradient(bxx, by, br * .9, bxx, by, br * 1.5); halo.addColorStop(0, rgba(PAL.paper, .5 * rd * (.5 + .5 * pr + .5 * pu))); halo.addColorStop(1, rgba(PAL.paper, 0)); g.fillStyle = halo; g.beginPath(); g.arc(bxx, by, br * 1.5, 0, 7); g.fill();
    g.save(); if (rd > 0) { g.shadowColor = rgba(PAL.sand, .7 * rd); g.shadowBlur = 26 + 30 * pu + 40 * pr; }
    g.beginPath(); g.arc(bxx, by, br, 0, 7); g.fillStyle = mix('#3A3760', PAL.paper, rd); g.fill(); g.restore();
    const aa = o.arrow ?? 1; if (aa > 0) { g.globalAlpha *= aa; g.strokeStyle = mix('#8E8AB8', PAL.night, rd); g.lineWidth = 3.4; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(bxx - 12, by); g.lineTo(bxx + 12, by); g.moveTo(bxx + 3, by - 9); g.lineTo(bxx + 12, by); g.lineTo(bxx + 3, by + 9); g.stroke(); }
    g.restore();
  }
  // brand lockup above the field: planet mark + name. Reads like a search home page: logo over a search box.
  function logo(a) {
    if (a <= 0) return; const g = K.g, Lg = LAY.logo, name = S.brand || 'JiffyLearning'; g.save(); g.globalAlpha *= a;
    K.font(600, Lg.fs); g.letterSpacing = '-0.5px'; const tw = g.measureText(name).width, ms = Lg.fs * 1.42, gap = Lg.fs * .34, tot = ms + gap + tw, x = Lg.cx - tot / 2;
    K.planet(x + ms / 2, Lg.cy, ms, 1); g.fillStyle = rgba(PAL.paper, .95); g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(name, x + ms + gap, Lg.cy + Lg.fs * .04); g.letterSpacing = '0px'; g.restore();
  }

  // ---------- opening shot: close on the type, pull back as it types, press, slam into the button ----------
  function typedCount(t) {                                  // human rhythm: tiny hesitation at word starts
    const q = S.question, n = q.length; if (t < X.type0) return 0; if (t >= X.type1) return n;
    const u = (t - X.type0) / (X.type1 - X.type0), w = []; for (let i = 0; i < n; i++) w.push(q[i] === ' ' ? 1.5 : (i && q[i - 1] === ' ' ? 1.35 : 1));
    const tot = w.reduce((a, b) => a + b, 0); let s = 0; for (let i = 0; i < n; i++) { s += w[i]; if (s / tot > u) return i + 1; } return n;
  }
  function cam(t) {                                         // world -> screen: p * z + (ox, oy)
    const C = LAY.cam, L = LAY.tile, B = btnWorld(), tPull = X.enter - .13;
    const x0 = L.cx - L.w / 2 + L.pad, y0 = L.cy - L.h / 2 + L.pad + L.fs * .5;
    const px = (x0 * C.z0 - C.left) / (C.z0 - 1), py = (y0 * C.z0 - C.top) / (C.z0 - 1);     // pivot that puts the first line where we want it
    if (t <= tPull) { const z = lerp(C.z0, 1, 1 - Math.pow(1 - prog(t, 0, tPull), 1.6)); return { z, ox: px * (1 - z), oy: py * (1 - z), zb: 1 + (z - 1) * .22 }; }
    const inh = smooth(prog(t, tPull, X.enter)), sl = prog(t, X.enter, X.enter + SLAM);
    const z = (1 - .04 * inh * (1 - smooth(sl * 3))) * Math.pow(ZMAX, Math.pow(sl, 2.1)), m = E.io(Math.pow(sl, .8));
    const bsx = lerp(B[0], PC.cx, m), bsy = lerp(B[1], PC.cy, m);
    return { z, ox: bsx - B[0] * z, oy: bsy - B[1] * z, zb: 1 + Math.min(.5, (z - 1) * .06) - .008 * inh };
  }
  function openingShot(t) {
    const g = K.g, c = cam(t), sl = prog(t, X.enter, X.enter + SLAM);
    backdrop(c.zb, 0, 0);
    g.save(); g.transform(c.z, 0, 0, c.z, c.ox, c.oy);
    logo(.95 * (1 - prog(t, X.enter - .02, X.enter + .07)));
    const pressIn = smooth(prog(t, X.enter - .13, X.enter)) * (1 - smooth(prog(sl, 0, .35)));
    promptTile(t, { text: S.question, typed: typedCount(t), textA: 1 - prog(t, X.enter - .05, X.enter + .05), typing: t < X.type1 + .12, hintA: 1 - prog(c.z, 1.1, 1.24), chipA: 1 - prog(t, X.enter - .02, X.enter + .06), ready: E.out(prog(t, X.type0, X.type0 + .25)), press: pressIn, arrow: 1 - prog(sl, .15, .55), cursor: t < X.enter - .02 });
    g.restore();
  }

  // ---------- the wormhole ----------
  // A tube whose section starts as the search field's rounded rectangle and rounds off into a circle by the exit.
  // u is distance along the tube in ring units, 0 at the mouth. The camera cruises, leaves the mouth, then a spring
  // brings it to rest in front of the lesson (small overshoot, quick settle).
  const TUN = { A: 2.0, zeta: .64, omega: 16, beyond: 2.2, dEnd: 3.2, twist: .09, roll0: -.6 };
  function buildTunnel() {
    const us = [-12.6, -11.15, -9.75, -8.3, -6.9, -5.45, -4.05, -2.65, -1.3, 0];
    const cols = ['#E4533A', '#EE6A48', '#F28563', '#F29C8E', '#EFA3C0', '#D6A6EC', '#B3A2FF', '#9C97FF', '#B9B4F0', '#F3D9A4'];
    TUN.rings = us.map((u, i) => ({ u, col: cols[i] }));
    TUN.K = LAY.tun.K; TUN.sEnd = TUN.beyond; TUN.uDest = TUN.beyond + TUN.dEnd; TUN.sC = TUN.sEnd - TUN.A; TUN.s0 = us[0] - .75;
    TUN.ti0 = X.enter + SLAM; const wd = TUN.omega * Math.sqrt(1 - TUN.zeta * TUN.zeta); TUN.wd = wd;
    let tc = X.land - .25;                                   // solve cruise speed and spring start so the camera first reaches rest exactly at the land cue
    for (let i = 0; i < 6; i++) { TUN.v0 = (TUN.sC - TUN.s0) / (tc - TUN.ti0); TUN.B = (TUN.zeta * TUN.omega * TUN.A - TUN.v0) / wd; const x = TUN.B > 0 ? Math.PI - Math.atan(TUN.A / TUN.B) : Math.atan(TUN.A / -TUN.B); tc = X.land - x / wd; }
    TUN.tc = tc;
    // seeded furniture: colour tiles on the walls, light streaks, dust
    let sd = 20261123; const rnd = () => (sd = (sd * 1664525 + 1013904223) % 4294967296) / 4294967296;
    const tc2 = ['#2F6BFF', '#19A974', '#F7C433', '#F0563A', '#F2A6D8', '#F5A742', '#7C5CFF'];
    TUN.tiles = [];
    [[-12.3, .7, 0, -.2, .55, 0], [-11.6, .6, 1, -.7, .0, 1], [-10.9, .8, 2, -.5, .5, 2], [-10.1, .6, 1, .15, .8, 3], [-9.5, .7, 0, -.75, -.05, 4], [-8.8, .6, 3, -.6, .4, 5],
     [-8.1, .7, 1, -.5, .3, 0], [-7.4, .6, 0, .0, .75, 2], [-6.8, .7, 2, -.4, .6, 3], [-6.1, .6, 1, -.8, -.1, 1], [-5.5, .6, 0, -.5, .2, 6], [-4.8, .6, 3, -.3, .7, 4],
     [-4.2, .6, 1, .1, .8, 2], [-3.6, .5, 0, .2, .8, 5], [-3.0, .5, 2, -.6, .2, 0]].forEach(q => TUN.tiles.push({ u0: q[0], len: q[1], side: q[2], v0: q[3], v1: q[4], col: tc2[q[5]] }));
    TUN.streaks = []; const sc = ['#F5B94A', '#F0714F', '#F2A6D8', '#8FA2FF', '#FCE9C8'];
    for (let i = 0; i < 22; i++) { const a = rnd() * 6.283, rr2 = .8 + rnd() * .16; TUN.streaks.push({ u0: -13 + rnd() * 12.5, len: 1 + rnd() * 2.2, x: Math.cos(a) * rr2, y: Math.sin(a) * rr2, col: sc[i % sc.length], w: .006 + rnd() * .008 }); }
    TUN.dust = []; for (let i = 0; i < 110; i++) { const a = rnd() * 6.283, rr2 = .25 + rnd() * .7, u = -13 + rnd() * 15; TUN.dust.push({ u, sp: u > 0 ? 1.5 + rnd() * 3 : 1, x: Math.cos(a) * rr2, y: Math.sin(a) * rr2, r: (.004 + rnd() * .007) * (u > 0 ? .55 : 1), col: i % 4 ? '#E9DCFF' : '#F5B94A' }); }
  }
  function flight(t) {                                      // camera position along the tube
    if (t <= TUN.tc) return TUN.s0 + TUN.v0 * (t - TUN.ti0);
    const tau = t - TUN.tc, e = Math.exp(-TUN.zeta * TUN.omega * tau);
    return TUN.sEnd - e * (TUN.A * Math.cos(TUN.wd * tau) + TUN.B * Math.sin(TUN.wd * tau));
  }
  const bendC = u => { const e = smooth((-2.5 - u) / 6); return [e * 1.0 * Math.sin(.42 * u + .6), e * .75 * Math.sin(.31 * u + 2.2)]; };
  function section(u) {                                     // half width, half height, corner radius (tube units)
    const T = LAY.tun, m = smooth(prog(u, -11, -1)); return { a: lerp(T.a0, T.c, m), b: lerp(T.b0, T.c, m), r: lerp(.22 * Math.min(T.a0, T.b0) / .6, T.c, Math.pow(m, .8)) };
  }
  function tunState(t) { const s = flight(t), C = bendC(s), roll = TUN.roll0 * (1 - E.io(prog(s, TUN.s0, -1.5))); return { s, C, roll, cr: Math.cos(roll), sr: Math.sin(roll) }; }
  function proj(st, u, x, y) {                              // tube point -> screen
    const d = Math.max(u - st.s, .03), k = TUN.K / d, C = bendC(u), lx = C[0] - st.C[0], ly = C[1] - st.C[1], th = TUN.twist * d, ct = Math.cos(th), sn = Math.sin(th);
    const qx = lx + x * ct - y * sn, qy = ly + x * sn + y * ct;
    return { x: PC.cx + (qx * st.cr - qy * st.sr) * k, y: PC.cy + (qx * st.sr + qy * st.cr) * k, k, d };
  }
  function ringPath(st, u, grow = 0) {                      // adds the ring outline at u to the current path (screen space)
    const g = K.g, sec = section(u), c = proj(st, u, 0, 0), k = c.k, a = sec.a * k + grow, b = sec.b * k + grow, r = Math.min(sec.r * k + grow, a, b);
    g.save(); g.translate(c.x, c.y); g.rotate(st.roll + TUN.twist * c.d);
    g.moveTo(-a + r, -b); g.arcTo(a, -b, a, b, r); g.arcTo(a, b, -a, b, r); g.arcTo(-a, b, -a, -b, r); g.arcTo(-a, -b, a, -b, r); g.closePath(); g.restore();
    return { c, a, b };
  }
  const fog = d => clamp(1.22 - d / 15, .14, 1);
  function secPts(st, u) {                                  // eight points round the section: side middles and corners
    const sec = section(u), c = sec.r * .293, P = [[sec.a, 0], [sec.a - c, sec.b - c], [0, sec.b], [-sec.a + c, sec.b - c], [-sec.a, 0], [-sec.a + c, -sec.b + c], [0, -sec.b], [sec.a - c, -sec.b + c]];
    return P.map(p => proj(st, u, p[0], p[1]));
  }
  function tunnel(t, dts) {
    const g = K.g, st = tunState(t), st2 = tunState(t + dts);
    if (st.s >= -.02) { if (t < X.land + .3) for (const q of TUN.dust) if (q.u > st.s + .1) dust(st, st2, q); return; }   // open space: the last dust streams past as the camera brakes
    const rings = TUN.rings.filter(r => r.u - st.s > .035).sort((p, q) => q.u - p.u);            // far to near
    const items = [];
    for (const q of TUN.tiles) items.push({ u: q.u0 + q.len * .5, kind: 0, q });
    for (const q of TUN.streaks) items.push({ u: q.u0 + q.len * .5, kind: 1, q });
    for (const q of TUN.dust) items.push({ u: q.u, kind: 2, q });
    rings.forEach((rg, i) => {
      const d = rg.u - st.s, f = fog(d), near = clamp((d - .035) / .3), nextU = i + 1 < rings.length ? rings[i + 1].u : st.s + .12;
      // the wall this side of the ring: everything outside its outline, lit by the ring
      g.beginPath(); const o = ringPath(st, rg.u); g.rect(0, 0, W, H);
      const r0 = Math.min(o.a, o.b) * .9, gr = g.createRadialGradient(o.c.x, o.c.y, r0, o.c.x, o.c.y, r0 * 2.6 + 260);
      gr.addColorStop(0, mix('#191040', rg.col, .2 * f)); gr.addColorStop(.38, mix('#110A2E', rg.col, .06 * f)); gr.addColorStop(1, '#090518');
      g.fillStyle = gr; g.fill('evenodd');
      // edge lines running along the tube from this ring toward the camera
      const pa = secPts(st, rg.u), pb = secPts(st, Math.max(nextU, st.s + .12));
      g.save(); g.globalAlpha = .34 * f; g.lineWidth = clamp(.004 * o.c.k, 1, 3); g.strokeStyle = mix('#8E86E8', rg.col, .35); g.beginPath(); for (let j = 0; j < 8; j++) { g.moveTo(pa[j].x, pa[j].y); g.lineTo(pb[j].x, pb[j].y); } g.stroke(); g.restore();
      // the ring: soft glow under a crisp bright core
      const lw = Math.max(1.6, .042 * o.c.k);
      g.save(); g.globalAlpha = f * near; g.beginPath(); ringPath(st, rg.u); g.shadowColor = rgba(rg.col, .95); g.shadowBlur = clamp(lw * 1.8, 12, 80); g.lineWidth = lw; g.strokeStyle = rg.col; g.stroke();
      g.shadowBlur = 0; g.beginPath(); ringPath(st, rg.u, -lw * .2); g.lineWidth = Math.max(1, lw * .3); g.strokeStyle = mix(rg.col, '#FFF6EA', .66); g.stroke(); g.restore();
      // things between this ring and the next nearer one
      for (const it of items) { if (it.u > rg.u || it.u <= nextU) continue; const q = it.q;
        if (it.kind === 0) tile(st, q); else if (it.kind === 1) streak(st, q);
        else dust(st, st2, q); }
    });
  }
  function dust(st, st2, q) {                               // drawn as the short streak it travels during one sample, so it never dots
    const g = K.g, sec = section(Math.min(q.u, 0)), p = proj(st, q.u, q.x * sec.a * q.sp, q.y * sec.b * q.sp), p2 = proj(st2, q.u, q.x * sec.a * q.sp, q.y * sec.b * q.sp); if (p.d < .1 || q.u - st2.s < .1) return;
    g.save(); g.globalAlpha = fog(p.d) * .9; g.strokeStyle = q.col; g.lineCap = 'butt'; g.lineWidth = Math.max(1.2, q.r * p.k * 2); g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p2.x, p2.y + .01); g.stroke(); g.restore();   // butt caps: the samples tile into one even streak
  }
  function wallPt(st, u, side, v) { const sec = section(u), x = side === 0 ? sec.a * .9 : side === 1 ? -sec.a * .9 : v * sec.a * .78, y = side === 2 ? -sec.b * .9 : side === 3 ? sec.b * .9 : v * sec.b * .78; return proj(st, u, x, y); }
  function tile(st, q) {
    const g = K.g, u0 = Math.max(q.u0, st.s + .06), u1 = q.u0 + q.len; if (u1 - st.s < .1 || u1 <= u0) return;
    const p = [wallPt(st, u0, q.side, q.v0), wallPt(st, u0, q.side, q.v1), wallPt(st, u1, q.side, q.v1), wallPt(st, u1, q.side, q.v0)], dm = (u0 + u1) / 2 - st.s, f = fog(dm);
    g.save(); g.globalAlpha = f * clamp((u1 - st.s - .1) / .4) * clamp((q.u0 - st.s - .12) / .8); g.beginPath(); p.forEach((c, i) => i ? g.lineTo(c.x, c.y) : g.moveTo(c.x, c.y)); g.closePath();
    const gr = g.createLinearGradient(p[0].x, p[0].y, p[3].x, p[3].y); gr.addColorStop(0, mix(q.col, '#FFFFFF', .16)); gr.addColorStop(1, mix(q.col, '#120C2C', .28));
    g.lineJoin = 'round'; g.lineWidth = Math.max(2, .035 * TUN.K / Math.max(dm, .3)); g.strokeStyle = gr; g.fillStyle = gr; g.stroke(); g.fill(); g.restore();
  }
  function streak(st, q) {
    const g = K.g, u0 = Math.max(q.u0, st.s + .05), u1 = q.u0 + q.len; if (u1 <= u0) return; const sa = section(u0), sb = section(u1);
    const a = proj(st, u0, q.x * sa.a, q.y * sa.b), b = proj(st, u1, q.x * sb.a, q.y * sb.b), dm = (u0 + u1) / 2 - st.s;
    g.save(); g.globalAlpha = fog(dm) * .85; g.lineCap = 'round'; g.lineWidth = Math.max(1.2, q.w * TUN.K / Math.max(dm, .25)); g.strokeStyle = q.col; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke(); g.restore();
  }
  function iris(t) {                                        // the button's cream disc opens from the centre onto the tunnel
    const p = prog(t, TUN.ti0, TUN.ti0 + IRIS); if (p >= 1) return; const g = K.g, far = Math.hypot(Math.max(PC.cx, W - PC.cx), Math.max(PC.cy, H - PC.cy)) + 30, r = far * Math.pow(p, 2.2);
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.arc(PC.cx, PC.cy, r, 0, Math.PI * 2, true); g.fillStyle = PAL.paper; g.fill('evenodd');
    const gr = g.createRadialGradient(PC.cx, PC.cy, r, PC.cx, PC.cy, r + 16 + r * .07); gr.addColorStop(0, 'rgba(150,104,80,.34)'); gr.addColorStop(1, 'rgba(150,104,80,0)'); g.fillStyle = gr; g.fill('evenodd'); g.restore();
  }
  // where the lesson sits while we fly at it: scale and offset about the portal centre
  function destTransform(t) {
    if (t >= X.land + .8) return { sg: 1, ox: 0, oy: 0 };
    const st = tunState(t), dd = Math.max(TUN.uDest - st.s, .2), sg = TUN.dEnd / dd, k = TUN.K / dd;
    return { sg, ox: (-st.C[0] * st.cr + st.C[1] * st.sr) * k, oy: (-st.C[0] * st.sr - st.C[1] * st.cr) * k };
  }
  // the orange dot: first seen at the centre of the cream disc, leads us down the tube, drops into the lesson as its hero
  function dot(t) {
    const tEnd = X.land + .12; if (t < TUN.ti0 - .02 || t > tEnd + .1) return; const g = K.g, st = tunState(t);
    const tau = t - TUN.ti0, dd = 1.55 + .22 * Math.sin(tau * 7.2), p = proj(st, st.s + dd, .16 * Math.sin(tau * 9.1), .12 * Math.cos(tau * 7.3));
    const tr = destTransform(t), hp = scene.hero(t, env), hx = PC.cx + tr.ox + (hp.x - PC.cx) * tr.sg, hy = PC.cy + tr.oy + (hp.y - PC.cy) * tr.sg;
    const h = E.io(prog(t, X.land - .3, tEnd)), lift = Math.sin(h * Math.PI) * -70;
    const x = lerp(p.x, hx, h), y = lerp(p.y, hy, h) + lift, r0 = clamp(.05 * p.k, 5, 30) * E.out(prog(t, TUN.ti0 - .02, TUN.ti0 + .1)), r = lerp(r0, hp.r ?? 13, E.in(h));
    const a = 1 - prog(t, tEnd, tEnd + .1);
    g.save(); g.globalAlpha = a; const gl = g.createRadialGradient(x, y, r * .6, x, y, r * 4.2); gl.addColorStop(0, rgba(PAL.dot, .5)); gl.addColorStop(1, rgba(PAL.dot, 0)); g.fillStyle = gl; g.beginPath(); g.arc(x, y, r * 4.2, 0, 7); g.fill();
    g.fillStyle = mix(PAL.dot, '#FFE7C2', .25); g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.restore();
  }

  // ---------- captions: one phrase at a time, words light as spoken ----------
  function caption(t) {
    const g = K.g, C = LAY.cap, PH = S.phrases, end = p => p.b + (p.hold ?? .25);
    // the dark bed: the caption has to read on a phone over any picture. It stays for the whole lesson at one size, so the picture
    // behind never flashes between captions and nothing jumps when a caption has one line instead of two.
    const bedA = E.out(prog(t, X.land + .05, X.land + .45)) * (1 - K.smooth(prog(t, X.out - .15, X.out + .35)));
    if (bedA > 0) { const bh = 2 * C.lh + 130, bg = g.createLinearGradient(0, C.y - bh / 2 - 50, 0, C.y + bh / 2 + 70);
      bg.addColorStop(0, 'rgba(8,5,20,0)'); bg.addColorStop(.26, rgba(PAL.ink, .8 * bedA)); bg.addColorStop(.76, rgba(PAL.ink, .8 * bedA)); bg.addColorStop(1, 'rgba(8,5,20,0)'); g.fillStyle = bg; g.fillRect(0, C.y - bh / 2 - 50, W, bh + 120); }
    const ph = PH.find(p => t >= p.a - .12 && t < end(p)); if (!ph) return;
    const aIn = E.out(prog(t, ph.a - .12, ph.a + .16)), aOut = 1 - K.smooth(prog(t, end(ph) - .2, end(ph))), A = aIn * aOut;
    K.font(600, C.fs); const words = ph.text.split(' '), sp = g.measureText(' ').width;
    const fit = mw => { const L2 = []; let c2 = [], ws = 0; words.forEach((w, i) => { const clean = w.replace(/\*/g, ''), ww = g.measureText(clean).width; if (ws + ww > mw && c2.length) { L2.push(c2); c2 = []; ws = 0; } c2.push({ w: clean, ww, i, em: w.includes('*') }); ws += ww + sp; }); L2.push(c2); return L2; };
    let lines = fit(C.maxw); for (let mw = C.maxw - 40; mw > 300; mw -= 40) { const tr = fit(mw); if (tr.length > lines.length) break; lines = tr; }
    const total = words.length, y0 = C.y - (lines.length - 1) * C.lh / 2 + (1 - aIn) * 16;
    g.save(); g.textBaseline = 'middle'; g.textAlign = 'left';
    g.shadowColor = 'rgba(8,5,20,.9)'; g.shadowBlur = 14; g.shadowOffsetY = 2;
    lines.forEach((ln, li) => {
      const lw = ln.reduce((s, q) => s + q.ww, 0) + sp * (ln.length - 1); let x = C.cx - lw / 2;
      ln.forEach(q => {
        const wt = ph.wt ? ph.wt[q.i] : lerp(ph.a, ph.b, q.i / total), lit = E.out(prog(t, wt - .04, wt + .14));
        // words still to come stay readable (about 5:1 on the bed); spoken words step up to full cream, key words to orange
        g.globalAlpha = A * (1 - lit); g.fillStyle = q.em ? rgba('#EDAE7C', .82) : rgba('#CFCAEE', .66); g.fillText(q.w, x, y0 + li * C.lh);
        if (lit > 0) { g.globalAlpha = A * lit; g.fillStyle = q.em ? '#F2A65E' : PAL.paper; g.fillText(q.w, x, y0 + li * C.lh - (1 - lit) * 5); }
        x += q.ww + sp;
      });
    });
    g.restore();
  }
  // lesson header: the typed question stays on screen, with the brand mark
  function pill(a) {
    if (a <= 0) return; const g = K.g, P = LAY.pill, text = S.question; g.save(); g.globalAlpha *= a; K.font(500, P.fs); const tw = g.measureText(text).width, ms = P.fs * 1.5, w = tw + ms + 62, h = P.fs * 2.1, x = P.cx - w / 2, y = P.y - h / 2 - (1 - a) * 14;
    K.rr(x, y, w, h, h / 2); g.fillStyle = 'rgba(30,28,80,.55)'; g.fill(); g.strokeStyle = 'rgba(150,136,250,.45)'; g.lineWidth = 1.5; g.stroke();
    K.planet(x + 22 + ms / 2, y + h / 2, ms, 1);
    g.fillStyle = rgba(PAL.paper, .92); g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(text, x + 22 + ms + 14, y + h / 2 + 1); g.restore();
  }
  let hudCh = null;
  function hud(t) {
    if (!hudCh) { hudCh = []; if (scene.hud) { let pv = scene.hud(X.land + .5, env); for (let tt = X.land + .5; tt < X.out; tt += 1 / 60) { const v = scene.hud(tt, env); if (v !== pv) { hudCh.push(tt); pv = v; } } } }
    let dip = 1; for (const tc of hudCh) dip *= K.smooth(clamp(Math.abs(t - tc) / .16));                          // the readout fades out and back in around every change, never a hard switch
    const txt = scene.hud ? (scene.hud(t, env) ?? scene.hud(t - .17, env) ?? scene.hud(t + .17, env)) : null, a = E.out(prog(t, X.land + .45, X.land + .9)) * (1 - prog(t, X.out - .3, X.out)) * dip; if (!txt || a <= 0) return;
    const g = K.g, P = LAY.pill, hx = TALL ? P.cx : P.cx + 392, hy = TALL ? P.y + 78 : P.y + 1; g.save(); K.font(500, 30, 'mono'); const tw = g.measureText(txt).width, x0 = TALL ? hx - (tw + 44) / 2 : hx; g.restore();
    g.save(); g.globalAlpha *= a * .9; g.fillStyle = PAL.lav; for (const o of [0, 16]) { g.beginPath(); g.moveTo(x0 + o, hy - 11); g.lineTo(x0 + o + 15, hy); g.lineTo(x0 + o, hy + 11); g.closePath(); g.fill(); } g.restore();
    K.mono(txt, x0 + 44, hy + 1, a * .9, 30, PAL.lav, 'left');
  }

  // ---------- outro and CTA: the lesson's ring closes back into the search field, the question clears, the field asks for yours ----------
  const OUT = () => { const o0 = X.out, m0 = o0 + .2, m1 = o0 + 1.0, d0 = m1 + .2, d1 = d0 + .4, ex = S.examples || [], XD = S.exampleDur || 1.35, e0 = d1 + .15, eEnd = e0 + ex.length * XD; return { o0, m0, m1, d0, d1, ex, e0, eEnd, XD }; };
  function ctaField(t, T2) {                                // what the field holds: the old question clearing, then examples typing and clearing, then the invitation
    const q = S.question; if (t < T2.d0) return { text: q, typed: q.length, typing: false, phA: 0 };
    if (t < T2.d1) return { text: q, typed: Math.ceil(q.length * (1 - Math.pow(prog(t, T2.d0, T2.d1), 1.5))), typing: true, phA: 0 };
    for (let i = 0; i < T2.ex.length; i++) { const D = T2.XD, a = T2.e0 + i * D, e = T2.ex[i]; if (t < a + D) { const n = t < a + D - .3 ? Math.ceil(e.length * prog(t, a, a + .45)) : Math.ceil(e.length * (1 - prog(t, a + D - .3, a + D - .08))); return { text: n > 0 ? e : '', typed: n, typing: t < a + .48 || t > a + D - .32, phA: 0 }; } }   // each example: typed, held long enough to read, cleared
    return { text: '', typed: 0, typing: false, phA: prog(t, T2.eEnd + .05, T2.eEnd + .35) };
  }
  function lockupGeom(t) {                                  // the URL button: planet + address, and where the planet's orange dot sits
    const g = K.g, C = LAY.cta, T2 = OUT(); g.save(); K.font(600, C.urlfs); const url = 'jiffylearning.com', uw = g.measureText(url).width; g.restore();
    const ms = C.urlfs * 1.3, pad = C.urlfs * .7, pw = pad * 2 + ms + 16 + uw, ph = C.urlfs * 1.85, pop = E.back(prog(t, T2.d1 + .45, T2.d1 + .95), 2.0), uy = C.url + (1 - pop) * 26, x = W / 2 - pw / 2, px = x + pad + ms / 2, py = uy - 1, s = ms / 64, c = Math.cos(-.314), sn = Math.sin(-.314);
    return { url, x, uy, ms, pad, pw, ph, px, py, dx: px + (-23.4 * c - 4 * sn) * s, dy: py + (-23.4 * sn + 4 * c) * s, dr: 3.2 * s };
  }
  // a point on a rounded rectangle's edge, along the ray at angle th from its centre
  function rimPt(cx, cy, w, h, r, th) { const c = Math.cos(th), s = Math.sin(th), hw = w / 2, hh = h / 2; r = Math.min(r, hw, hh); let d = Math.min(hw / Math.max(1e-6, Math.abs(c)), hh / Math.max(1e-6, Math.abs(s))), x = c * d, y = s * d;
    if (Math.abs(x) > hw - r && Math.abs(y) > hh - r) { const ox = Math.sign(x) * (hw - r), oy = Math.sign(y) * (hh - r), b = c * ox + s * oy; d = b + Math.sqrt(Math.max(0, b * b - (ox * ox + oy * oy - r * r))); x = c * d; y = s * d; }
    return { x: cx + x, y: cy + y }; }
  function outro(t) {
    const g = K.g, C = LAY.cta, L = LAY.tile, T2 = OUT();
    const ant = Math.sin(prog(t, T2.m0 - .1, T2.m0 + .04) * Math.PI) * .03, k = E.io(prog(t, T2.m0, T2.m1)), sp = prog(t, T2.m1 - .04, T2.m1 + .32), settle = 1 + .035 * Math.sin(sp * Math.PI) * (1 - sp);
    const w = lerp(2 * PC.r, L.w, k) * (1 - ant) * settle, h = lerp(2 * PC.r, C.th, k) * (1 - ant) * settle, r = lerp(PC.r, L.r, E.in(k)), cx = lerp(PC.cx, L.cx, k), cy = lerp(PC.cy, C.tile, k);
    const ringA = E.io(prog(t, T2.o0, T2.o0 + .25)), face = E.out(prog(k, .35, 1)), ui = E.out(prog(k, .8, 1)), pulse = prog(t, T2.eEnd, T2.eEnd + .4) * (.5 + .5 * Math.sin((t - T2.eEnd) * 5.2));
    glass(cx, cy, w, h, r, { alpha: face, beam: .2 + .6 * (Math.max(0, t - T2.m1) * .22 % 1) });
    // the rim: the road's width thins to the field's hairline as the circle squares off
    const lw = lerp(PC.w, 2.5, E.out(prog(k, 0, .75)));
    g.save(); g.globalAlpha = ringA * (1 - prog(k, .9, 1));
    if (lw > 6) { g.save(); g.shadowColor = 'rgba(110,96,230,.5)'; g.shadowBlur = 46; K.rr(cx - w / 2, cy - h / 2, w, h, r); g.lineWidth = lw; g.strokeStyle = 'rgba(30,29,84,.95)'; g.stroke(); g.restore();
      for (const sgn of [-1, 1]) { K.rr(cx - w / 2 - sgn * lw / 2, cy - h / 2 - sgn * lw / 2, w + sgn * lw, h + sgn * lw, Math.max(4, r + sgn * lw / 2)); g.lineWidth = 3; g.strokeStyle = rgba('#9D94FF', .8); g.stroke(); } }
    else { K.rr(cx - w / 2, cy - h / 2, w, h, r); g.lineWidth = lw; g.strokeStyle = 'rgba(160,146,255,.95)'; g.shadowColor = 'rgba(130,112,255,.8)'; g.shadowBlur = 24; g.stroke(); }
    g.restore();
    const f = ctaField(t, T2);
    if (ui > 0) promptTile(t, { noGlass: true, cy: C.tile, h: C.th, text: f.text, typed: f.typed, typing: f.typing, placeholder: 'What do you want to learn?', phA: f.phA, ready: 1, alpha: ui, scale: settle, pulse });
    // headline, then the URL as a button, then the reason to go
    const a1 = E.out(prog(t, T2.d1 - .12, T2.d1 + .3)), a2 = E.out(prog(t, T2.d1 + .45, T2.d1 + .8)), a3 = E.out(prog(t, T2.d1 + .6, T2.d1 + 1.0)), lines = TALL ? ['Now ask', 'yours.'] : ['Now ask yours.'], hs = lerp(.86, 1, E.back(prog(t, T2.d1 - .12, T2.d1 + .34), 2.4));
    g.save(); g.translate(W / 2, C.head); g.scale(hs, hs); lines.forEach((ln, i) => K.label(ln, 0, (i - (lines.length - 1) / 2) * C.headfs * 1.08, a1, C.headfs)); g.restore();
    const G = lockupGeom(t);
    if (a2 > 0) { g.save(); g.globalAlpha *= a2; g.shadowColor = rgba(PAL.sand, .5); g.shadowBlur = 44; K.rr(G.x, G.uy - G.ph / 2, G.pw, G.ph, G.ph / 2); g.fillStyle = PAL.paper; g.fill(); g.restore();
      K.planet(G.px, G.py, G.ms, a2, 'dark'); K.label(G.url, G.x + G.pad + G.ms + 16, G.uy + C.urlfs * .03, a2, C.urlfs, PAL.night, 'left'); }
    { const cl = S.ctaLine || 'Free to try. Your first course needs no account.', cut = cl.indexOf('. ');               // the reason to go: large enough to read on a phone
      if (TALL && cut > 0) { K.label(cl.slice(0, cut + 1), W / 2, C.sub - 22 + (1 - a3) * 14, a3, 54, PAL.paper); K.label(cl.slice(cut + 2), W / 2, C.sub + 42 + (1 - a3) * 14, a3 * .96, 38, '#E4DFF8', 'center', 500); }
      else K.label(cl, W / 2, C.sub + (1 - a3) * 14, a3 * .96, C.subfs, '#E4DFF8', 'center', 500); }
    // the orange dot's last trip: it rides the rim while the ring squares off into the field, then hops into the logo and becomes the dot on the planet's ring
    const f0 = T2.o0 + .05, h0 = T2.d1 + .42, h1 = T2.d1 + .86; if (t > f0 && t < h1) { const hp = scene.hero(X.out + .02, env), th0 = Math.atan2(hp.y - PC.cy, hp.x - PC.cx), tx = clamp(lockupGeom(h1 + 2).dx, L.cx - L.w / 2 + L.r + 24, L.cx + L.w / 2 - L.r - 24), th1 = Math.atan2(C.th / 2, tx - L.cx);
      let dth = th1 - th0; while (dth > Math.PI) dth -= 2 * Math.PI; while (dth < -Math.PI) dth += 2 * Math.PI; const rp = rimPt(cx, cy, w, h, r, th0 + dth * E.io(prog(t, f0 + .1, h0 - .08))), e = E.io(prog(t, h0, h1));
      const x = lerp(rp.x, G.dx, e), y = lerp(rp.y, G.dy, e) - Math.sin(e * Math.PI) * 44, rd = lerp(lerp(hp.r ?? 13, 8, E.out(prog(t, f0, f0 + .7))), Math.max(G.dr, 4), E.out(e));
      g.save(); const gl = g.createRadialGradient(x, y, rd * .6, x, y, rd * 4); gl.addColorStop(0, rgba(PAL.dot, .5)); gl.addColorStop(1, rgba(PAL.dot, 0)); g.fillStyle = gl; g.beginPath(); g.arc(x, y, rd * 4, 0, 7); g.fill(); g.fillStyle = PAL.dot; g.beginPath(); g.arc(x, y, rd, 0, 7); g.fill(); g.restore(); }
  }

  // ---------- one complete frame at time t (no grain) ----------
  function frame(t, dts = 0) {
    const g = K.g; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.shadowBlur = 0; g.globalCompositeOperation = 'source-over';
    if (t < TUN.ti0) { openingShot(t); return; }
    const toCta = E.io(prog(t, X.out, X.out + .9)), les = 1 - toCta;
    const appr = t < X.land + .8 ? clamp(destTransform(t).sg) : 1;
    backdrop((1 + .07 * E.out(appr)) * les + (1 - les) + .0015 * Math.max(0, t - X.land) * les, .78 * les, les);
    if (t < X.out + .35) {
      const tr = destTransform(t), fade = 1 - E.io(prog(t, X.out, X.out + .3));
      env.heroIn = prog(t, X.land + .08, X.land + .24); env.arrive = prog(t, X.land - .05, X.land + .02) * (1 - E.out(prog(t, X.land + .02, X.land + .6)));
      const cm = scene.camera ? scene.camera(t, env) : 1;                     // the scene's own slow camera moves
      if (fade > 0) { g.save(); g.globalAlpha = fade; g.translate(PC.cx + tr.ox, PC.cy + tr.oy); g.scale(tr.sg * cm, tr.sg * cm); g.translate(-PC.cx, -PC.cy); scene.draw(t, env); g.restore(); K.use(g); }
      tunnel(t, dts); iris(t); dot(t);
      const hd = scene.header ? clamp(scene.header(t, env)) : 1; pill(E.out(prog(t, X.land + .25, X.land + .7)) * (1 - prog(t, X.out - .1, X.out + .3)) * hd); g.save(); g.globalAlpha *= hd; hud(t); g.restore();
      caption(t);
    }
    { const ma = E.out(prog(t, X.land + .6, X.land + 1.2)) * (1 - prog(t, X.out - .2, X.out + .2));                 // the brand stays on screen through the lesson
      if (ma > 0) { const g2 = K.g, fs = TALL ? 34 : 28, name = S.brand || 'JiffyLearning'; g2.save(); g2.globalAlpha *= ma * .86; K.font(600, fs); const tw = g2.measureText(name).width, ms = fs * 1.42, tot = ms + fs * .34 + tw, x0 = TALL ? W / 2 - tot / 2 : W - 96 - tot, y0 = TALL ? 1548 : 1016;
        K.planet(x0 + ms / 2, y0, ms, 1); g2.fillStyle = rgba(PAL.paper, .95); g2.textAlign = 'left'; g2.textBaseline = 'middle'; g2.fillText(name, x0 + ms + fs * .34, y0 + fs * .04); g2.restore(); } }
    if (t >= X.out) outro(t);
  }
  // motion blur: average several complete frames across the shutter. Only where things move fast.
  function blurWindow(t) {
    if (t > X.enter - .16 && t < TUN.ti0 + IRIS + .05) return { n: 48, sh: .62 };
    if (t >= TUN.ti0 + IRIS + .05 && t < X.land - .1) return { n: 40, sh: .62 };
    if (t >= X.land - .1 && t < X.land + .55) return { n: 20, sh: .55 };
    for (const w of (scene.blur ? scene.blur(env) : [])) if (t > w[0] && t < w[1]) return { n: w[2] || 10, sh: w[3] || .5 };
    return null;
  }
  // soft bloom on the wormhole only: bright rings and tiles spill a little light
  let bl, bctx;
  function bloom(amt) {
    if (amt <= 0) return; if (!bl) { bl = document.createElement('canvas'); bl.width = W / 4; bl.height = H / 4; bctx = bl.getContext('2d'); }
    bctx.filter = 'blur(7px) contrast(1.7) brightness(1.15)'; bctx.drawImage(main, 0, 0, W / 4, H / 4); bctx.filter = 'none';
    mctx.save(); mctx.globalCompositeOperation = 'screen'; mctx.globalAlpha = amt; mctx.drawImage(bl, 0, 0, W, H); mctx.restore();
  }
  let accF = null, outImg = null;
  function draw(t) {
    const w = blurWindow(t);
    if (!w) { K.use(mctx); frame(t); }
    else {                                                  // average the sub-frames in float: every one counts equally, no stepping, no drift
      if (!accF) { accF = new Float32Array(W * H * 3); outImg = mctx.createImageData(W, H); }
      accF.fill(0); const dts = w.sh / FPS / w.n;
      for (let j = 0; j < w.n; j++) {
        K.use(sctx); frame(t + ((j + .5) / w.n - .5) * w.sh / FPS, dts); const d = sctx.getImageData(0, 0, W, H).data;
        for (let i = 0, k = 0; i < d.length; i += 4, k += 3) { accF[k] += d[i]; accF[k + 1] += d[i + 1]; accF[k + 2] += d[i + 2]; }
      }
      const o = outImg.data, inv = 1 / w.n; for (let i = 0, k = 0; i < o.length; i += 4, k += 3) { o[i] = accF[k] * inv + .5; o[i + 1] = accF[k + 1] * inv + .5; o[i + 2] = accF[k + 2] * inv + .5; o[i + 3] = 255; }
      mctx.setTransform(1, 0, 0, 1, 0, 0); mctx.putImageData(outImg, 0, 0); K.use(mctx);
    }
    bloom(.3 * prog(t, TUN.ti0 + .02, TUN.ti0 + .12) * (1 - prog(t, X.land - .15, X.land + .35)));
    grain(t);
  }
  // cue times the sound kit needs, taken from the same functions that draw the picture
  function timing() {
    const typed = []; let last = 0; for (let t = 0; t <= X.type1 + .01; t += .001) { const n = typedCount(t); if (n > last) { for (let i = last; i < n; i++) typed.push({ t: +t.toFixed(3), ch: S.question[i] }); last = n; } }
    return { fps: FPS, typed, enter: X.enter, slamEnd: TUN.ti0, irisEnd: TUN.ti0 + IRIS, rings: TUN.rings.map(r => +(TUN.ti0 + (r.u - TUN.s0) / TUN.v0).toFixed(3)), mouth: +(TUN.ti0 + (0 - TUN.s0) / TUN.v0).toFixed(3), springStart: +TUN.tc.toFixed(3), land: X.land, cue: X, t: S.t };
  }
  window.Jiffy = { init, draw, timing, registerScene: (id, sc) => { scenes[id] = sc; } };
})();
