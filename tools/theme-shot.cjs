/* Real theme captures for the itch kit.
   docs/paper.png was shot before the theme probe was fixed, so it still shows the Lamp skin. This
   boots the file, plays into the piece so the ring is populated, then switches the skin through
   window.__game.theme(id) and screenshots — once for the ring, once for the menu card.

   Two traps, both learned the hard way:
     · A reload per theme hangs the headless target. One page, one run, live setTheme.
     · Headless Chrome will happily hand back a stale compositor frame, so every capture is
       preceded by a 1px viewport nudge that forces a relayout and a fresh commit.

     node tools/theme-shot.cjs
     OUT=/tmp/where node tools/theme-shot.cjs
*/
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const PORT = 9417;
const UDD = path.join(os.tmpdir(), 'keyring-theme-chrome');
const OUT = process.env.OUT || path.join(os.tmpdir(), 'upstate', 'keyring-themes');
const FILE = 'file://' + path.join(__dirname, '..', 'index.html');
const CHROME = process.env.CHROME ||
  (['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/chromium'].find(p => fs.existsSync(p)) || 'chrome');
const wait = ms => new Promise(r => setTimeout(r, ms));

const THEMES = ['paper', 'moss', 'night', 'cafe', 'lamp'];
const VW = 1440, VH = 900;

fs.rmSync(UDD, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${UDD}`, '--no-first-run', '--disable-gpu', '--mute-audio',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling', 'about:blank'], { stdio: 'ignore' });

function wsConnect(url) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(url);
    ws.onopen = () => res(ws);
    ws.onerror = e => rej(new Error('ws ' + e.message));
  });
}

(async () => {
  let target = null;
  for (let i = 0; i < 80 && !target; i++) {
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
    const n = ++id; pending.set(n, res);
    ws.send(JSON.stringify({ id: n, method, params: params || {} }));
  });
  const ev = async (method, params) => {
    const r = await send(method, params);
    if (r.error) throw new Error(method + ': ' + JSON.stringify(r.error));
    return r.result;
  };
  const js = async body => {
    const r = await ev('Runtime.evaluate', {
      expression: `(function(){${body}})()`, returnByValue: true, awaitPromise: true,
    });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
    return r.result ? r.result.value : null;
  };

  await ev('Page.enable'); await ev('Runtime.enable');
  const metrics = w => ev('Emulation.setDeviceMetricsOverride',
    { width: w, height: VH, deviceScaleFactor: 1, mobile: false });
  await metrics(VW);
  await ev('Page.navigate', { url: FILE });
  await wait(2600);

  console.log('booted', await js(`var g=window.__game;return g?JSON.stringify({mode:g.mode(),
    theme:getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()}):'no __game';`));

  /* Pick Night Ferry (widest register span) and play into it so the ring is not empty. */
  await js(`var b = document.querySelector('[data-piece="2"]'); if (b) b.click();
            window.__game.start(); return window.__game.mode();`);
  await wait(1100);
  console.log('run', await js(`
    var g = window.__game, st = g.state(), n = st.piece.notes, i = 0, done = 0;
    for (; i < n.length && n[i].t < 26; i++) { g.jump(n[i].t); g.strike(n[i].lane); done++; }
    g.jump(n[Math.min(i, n.length - 1)].t);
    return JSON.stringify({struck: done, score: g.score(), mode: g.mode()});`));
  await wait(400);

  /* A viewport nudge is what makes the frame honest: without it headless returns the frame it
     committed at load, and every "theme" shot is the same picture. */
  async function shoot(file) {
    await metrics(VW - 1); await wait(120); await metrics(VW);
    await js(`return new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));`);
    await wait(260);
    const sh = await ev('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(OUT, file), Buffer.from(sh.data, 'base64'));
    return file;
  }

  for (const th of THEMES) {
    const probe = await js(`window.__game.theme('${th}');
      var cs = getComputedStyle(document.documentElement);
      return JSON.stringify({ink: cs.getPropertyValue('--ink').trim(),
                             name: document.getElementById('themeBtn').textContent,
                             mode: window.__game.mode()});`);
    console.log('set', th, probe);
    await shoot(`play-${th}.png`);
  }

  /* The menu card in the light skin — a different, equally real, subject for the same claim. */
  await js(`window.__game.theme('paper'); return 1;`);
  await wait(200);
  await shoot('menu-paper.png');
  console.log('done');

  ws.close(); chrome.kill(); process.exit(0);
})().catch(e => { console.error('FAIL', e.message); chrome.kill(); process.exit(1); });
