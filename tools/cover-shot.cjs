/* One dedicated cover capture: a tall-ish viewport (5:4, the itch cover ratio) with keys
   genuinely in flight, so the cover art is the real game rather than a cropped wide shot. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const PORT = 9411;
const UDD = path.join(os.tmpdir(), 'keyring-cover');
fs.rmSync(UDD, { recursive: true, force: true });
const CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium',
];
const CHROME = process.env.CHROME || CANDIDATES.find(p => fs.existsSync(p)) || 'chrome';
/* --disable-gpu is required: with the GPU compositor this capture comes back as a 630px tile
   repeated twice across the 1260px surface, so the cover art is a mirrored page. */
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${UDD}`, '--no-first-run', '--disable-gpu', '--hide-scrollbars',
  '--force-color-profile=srgb', '--mute-audio', 'about:blank'], { stdio: 'ignore' });

const FILE = 'file://' + path.join(__dirname, '..', 'index.html');
const OUT = process.env.OUT || path.join(os.tmpdir(), 'upstate', 'keyring-cover');
fs.mkdirSync(OUT, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));

function wsConnect(url) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(url);
    ws.onopen = () => res(ws);
    ws.onerror = e => rej(new Error('ws ' + e.message));
  });
}

(async () => {
  let target = null;
  for (let i = 0; i < 60 && !target; i++) {
    await wait(300);
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(x => x.json());
      target = r.find(t => t.type === 'page');
    } catch (e) { /* chrome still booting */ }
  }
  if (!target) throw new Error('no chrome target');
  const ws = await wsConnect(target.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); }
  };
  const send = (method, params) => new Promise(res => {
    const n = ++id; pending.set(n, res); ws.send(JSON.stringify({ id: n, method, params: params || {} }));
  });
  const ev = async (body) => {
    const r = await send('Runtime.evaluate', {
      expression: `(function(){${body}})()`, returnByValue: true, awaitPromise: true,
    });
    if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails));
    return r.result && r.result.result ? r.result.result.value : null;
  };
  await send('Page.enable'); await send('Runtime.enable');
  /* 630x500 CSS at 2x, not 1260x1000 at 1x: the game's wide layout anchors the ring off-frame,
     and the itch cover is the phone-shaped composition anyway. Same numbers cdp-render uses. */
  await send('Emulation.setDeviceMetricsOverride', { width: 630, height: 500, deviceScaleFactor: 2, mobile: false });
  await send('Page.navigate', { url: FILE });
  await wait(2500);

  /* Start a piece that has chords and a wide register span, then let three or four keys reach
     the middle of the ring so the shot reads as "notes travelling a ring". */
  /* The picker is indexed, not keyed by id; 2 is Night Ferry — the widest register span, so
     the four lanes are all occupied in a single frame. */
  await ev(`
    var btn = document.querySelector('[data-piece="2"]');
    if (btn) btn.click();
    window.__game.start();
    return 'started';
  `);
  await wait(1200);

  /* Play into the piece so the frame is not an empty ring: strike every key up to ~34 s of
     music, then let real time run for a beat so bursts, heat and live notes are all on screen. */
  const played = await ev(`
    var g = window.__game, st = g.state(), n = st.piece.notes, i = 0, done = 0;
    for (; i < n.length && n[i].t < 34; i++) { g.jump(n[i].t); g.strike(n[i].lane); done++; }
    g.jump(n[Math.min(i, n.length - 1)].t);
    return JSON.stringify({struck: done, score: g.score(), combo: g.combo(), heat: st.heat, encore: st.encore});
  `);
  console.log('played', played);
  await wait(900);
  const state = await ev(`var g=window.__game;return JSON.stringify({mode:g.mode(),notes:g.notes(),score:g.score()});`);
  console.log('state', state);

  await send('Page.captureScreenshot', { format: 'png' }).then(sh =>
    fs.writeFileSync(path.join(OUT, 'cover-src.png'), Buffer.from(sh.result.data, 'base64')));
  console.log('wrote', path.join(OUT, 'cover-src.png'));
  ws.close(); chrome.kill();
  process.exit(0);
})().catch(e => { console.error('FAIL', e.message); chrome.kill(); process.exit(1); });
