// kit.js : shared drawing kit for the Jiffy explainer stage.
// Every helper draws on one current 2D context, K.g. The engine (film.js) and the topic scene both call K.use(ctx)
// when they switch canvases (motion-blur samples, offscreen layers), so nothing holds a stale context.
(function () {
  const K = {};
  K.PAL = { ink: '#080514', night: '#0E0D27', navy: '#181B41', indigo: '#283069', peri: '#414A91', mauve: '#835B75',
    coral: '#CD5E47', orange: '#E39E67', dot: '#F2A14F', sand: '#EDD1AA', paper: '#FCFAF3', lav: '#B9B4E8', jam: '#F07A55', calm: '#BFE3FF' };
  const clamp = K.clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const lerp = K.lerp = (a, b, u) => a + (b - a) * u;
  K.prog = (t, a, b) => clamp((t - a) / (b - a));
  K.smooth = u => { u = clamp(u); return u * u * (3 - 2 * u); };
  K.E = {
    io: u => u < .5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2,
    out: u => 1 - Math.pow(1 - u, 3),
    in: u => u * u * u,
    out5: u => 1 - Math.pow(1 - u, 5),
    back: (u, s = 1.9) => 1 + (s + 1) * Math.pow(u - 1, 3) + s * Math.pow(u - 1, 2),   // overshoot, then settle
  };
  const hex = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  K.rgba = (h, a) => { const c = hex(h); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };
  K.mix = (h1, h2, u) => { const a = hex(h1), b = hex(h2); return `rgb(${a.map((x, i) => Math.round(lerp(x, b[i], u))).join(',')})`; };
  K.mixc = (a, b, c, u, w) => { const A = hex(a), B = hex(b), C = hex(c); return `rgb(${A.map((x, i) => Math.round(lerp(lerp(x, B[i], u), C[i], w))).join(',')})`; };

  K.g = null;
  K.use = c => { K.g = c; return c; };

  K.font = (wt, px, fam) => { K.g.font = `${wt} ${px}px ${fam === 'mono' ? '"DM Mono"' : 'Inter'}`; };
  K.rr = (x, y, w, h, r) => { const g = K.g; r = Math.max(0, Math.min(r, w / 2, h / 2)); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  K.wrap = (text, maxw) => { const out = []; let line = ''; for (const w of text.split(' ')) { const tr = line ? line + ' ' + w : w; if (K.g.measureText(tr).width > maxw && line) { out.push(line); line = w; } else line = tr; } if (line) out.push(line); return out; };
  // balanced wrap: same number of lines as a greedy wrap, but with the narrowest width that still fits
  K.bwrap = (text, maxw) => { let best = K.wrap(text, maxw); for (let mw = maxw - 30; mw > 200; mw -= 30) { const tr = K.wrap(text, mw); if (tr.length > best.length) break; best = tr; } return best; };
  K.mono = (text, x, y, a, px = 30, col = K.PAL.lav, align = 'center') => { if (a <= 0) return; const g = K.g; g.save(); g.globalAlpha *= a; K.font(500, px, 'mono'); if ('wordSpacing' in g) g.wordSpacing = (-px * .15) + 'px'; g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(text, x, y); g.restore(); };
  K.label = (text, x, y, a, px = 60, col = K.PAL.paper, align = 'center', wt = 600) => { if (a <= 0) return; const g = K.g; g.save(); g.globalAlpha *= a; K.font(wt, px); g.textAlign = align; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(text, x, y); g.restore(); };
  K.tag = (text, x, y, a, col = K.PAL.paper, bg = 'rgba(30,28,80,.72)', px = 28) => { if (a <= 0) return; const g = K.g; g.save(); g.globalAlpha *= a; K.font(500, px, 'mono'); const w = g.measureText(text).width + 36, h = px * 1.9; K.rr(x - w / 2, y - h / 2, w, h, h / 2); g.fillStyle = bg; g.fill(); g.strokeStyle = K.rgba(col, .5); g.lineWidth = 1.5; g.stroke(); g.fillStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, x, y + 1); g.restore(); };

  // JiffyLearning planet mark, from the site's PlanetMark.tsx (64-unit box, "light" tone)
  K.planet = (cx, cy, size, a = 1, tone = 'light') => {      // 'light' on dark backgrounds, 'dark' (site blue) on light ones
    if (a <= 0) return; const g = K.g, s = size / 64, rc = tone === 'light' ? 'rgba(255,255,255,.72)' : '#8DB6FF', pc = tone === 'light' ? '#fff' : '#0F62E6';
    g.save(); g.globalAlpha *= a; g.translate(cx, cy); g.scale(s, s); g.rotate(-18 * Math.PI / 180);
    const ring = () => { g.beginPath(); g.ellipse(0, 0, 27, 8, 0, 0, Math.PI * 2); g.lineWidth = 3.2; g.strokeStyle = rc; g.stroke(); };
    ring(); g.rotate(18 * Math.PI / 180); g.beginPath(); g.arc(0, 0, 15, 0, Math.PI * 2); g.fillStyle = pc; g.fill(); g.rotate(-18 * Math.PI / 180);
    g.beginPath(); g.rect(-52, 0, 104, 60); g.clip(); ring();
    g.beginPath(); g.arc(-23.4, 4, 3.2, 0, Math.PI * 2); g.fillStyle = K.PAL.dot; g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#fff'; g.stroke();
    g.restore();
  };
  window.K = K;
})();
