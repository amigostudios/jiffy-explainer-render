// node capture.mjs <tall|wide> <out.mp4> [t0=0] [t1=script.t] [script.json]
// Steps the stage frame by frame (pure function of time, so it is frame-accurate however slow a frame is) and pipes PNGs to ffmpeg.
import puppeteer from 'puppeteer-core'; import http from 'http'; import fs from 'fs'; import path from 'path'; import { spawn } from 'child_process'; import { fileURLToPath } from 'url';
const [fmt, out, t0s, t1s, scriptFile = 'script.json'] = process.argv.slice(2); const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '..');
const script = JSON.parse(fs.readFileSync(path.join(here, scriptFile), 'utf8')); const FPS = 30, t0 = parseFloat(t0s ?? 0), t1 = parseFloat(t1s ?? script.t);
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.ttf': 'font/ttf' };
const srv = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0);
const W = fmt === 'wide' ? 1920 : 1080, H = fmt === 'wide' ? 1080 : 1920;
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--hide-scrollbars', '--force-color-profile=srgb'] });
const p = await b.newPage(); await p.setViewport({ width: W, height: H, deviceScaleFactor: 1 }); p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => { if (!/404/.test(m.text())) console.log('LOG', m.text()); });
await p.goto(`http://localhost:${srv.address().port}/code/stage.html?fmt=${fmt}&script=${scriptFile}`, { waitUntil: 'load' }); await p.waitForFunction(() => document.body.dataset.ready, { timeout: 30000 });
if (await p.evaluate(() => document.body.dataset.ready) !== '1') { console.log('stage failed to load'); process.exit(1); }
const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-', '-c:v', 'libx264', '-crf', '12', '-preset', 'medium', '-pix_fmt', 'yuv420p',
  '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv', '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
const f0 = Math.round(t0 * FPS), f1 = Math.round(t1 * FPS), st = Date.now();
for (let f = f0; f < f1; f++) {
  await p.evaluate(t => window.Jiffy.draw(t), f / FPS);
  const buf = await p.screenshot({ type: 'png' });
  if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
  if ((f - f0) % 90 === 0) console.log('frame', f, 'of', f1, Math.round((Date.now() - st) / 1000) + ' s');
}
ff.stdin.end(); await new Promise(r => ff.on('close', r)); await b.close(); srv.close(); console.log('done', f1 - f0, 'frames', Math.round((Date.now() - st) / 1000) + ' s');
