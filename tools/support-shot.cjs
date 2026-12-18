/* KEYRING support kartının gerçek kanıtı: açılıyor, çift dilli, itch.io'ya gidiyor,
   390px'de taşırmıyor, dokunma hedefi >=44px, ve hiçbir ağ isteği yapmıyor.
   Headless Chrome + CDP. Herhangi bir iddia burada ölçülür, README'de değil. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const cp = require('child_process');

const FILE = 'file://' + path.join(__dirname, '..', 'index.html');
const PORT = +(process.env.PORT || 9431);
const OUT = process.env.OUT || path.join(os.tmpdir(), 'krsup');
const UDD = path.join(os.tmpdir(), 'krsup-chrome');
const SLUG = process.env.SLUG || 'keyring';
const WANT = (process.env.VPS || 'phone-390,phone-360,phone-land,desktop').split(',');

fs.rmSync(UDD, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

const CHROME = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
].find(p => fs.existsSync(p));
if (!CHROME) { console.error('Chrome bulunamadı'); process.exit(2); }

const chrome = cp.spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${UDD}`, '--no-first-run', '--mute-audio', 'about:blank'],
  { stdio: 'ignore' });

const wait = ms => new Promise(r => setTimeout(r, ms));
const F = [];
const ok = (c, label, extra) => { if (!c) F.push(label + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); };

(async () => {
  let url = null;
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' });
      const t = await r.json();
      url = t.webSocketDebuggerUrl;              /* the page endpoint; /json/version is the browser one */
      if (url) break;
    } catch (e) {}
    await wait(250);
  }
  if (!url) throw new Error('chrome başlamadı');
  const ws = new WebSocket(url);
  await new Promise(res => ws.addEventListener('open', res));

  let id = 0;
  const pending = new Map();
  const external = [];
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.method === 'Network.requestWillBeSent') {
      const u = m.params.request.url;
      if (/^(file|data|devtools):/.test(u)) return;
      /* Chrome's own translate bubble fetches gstatic/translate.googleapis when the page
         declares a lang. Those are browser requests, not the game's, so the zero-network claim
         is measured on the initiator: only a request the page itself started counts. */
      const ini = (m.params.initiator || {}).url || '';
      const type = m.params.type || '';
      if (/^(translate\.googleapis\.com|www\.gstatic\.com\/\/_\/translate_http)/.test(u.replace(/^https:\/\//, '')) &&
          !/^file:/.test(ini)) return;
      external.push(u + (ini ? ' <-initiator:' + ini.slice(0, 40) : ' [' + type + ']'));
    }
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  const send = (method, params = {}, ms = 20000) => new Promise(res => {
    const i = ++id;
    const to = setTimeout(() => { if (pending.has(i)) { pending.delete(i); res({ __timeout: true }); } }, ms);
    pending.set(i, m => { clearTimeout(to); if (m.error) console.log('CDP', method, JSON.stringify(m.error)); res(m); });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', {
      expression: '(function(){try{' + expr + '}catch(e){return JSON.stringify({__err:String(e.message||e)})}})()',
      returnByValue: true, awaitPromise: true });
    if (r.__timeout) return { __err: 'evaluate timed out' };
    const inner = r.result || {};
    if (inner.exceptionDetails) return { __err: String((inner.exceptionDetails.exception || {}).description || '').split('\n')[0] };
    const v = inner.result ? inner.result.value : null;
    try { return JSON.parse(v); } catch (e) { return v; }
  };
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    if (r.result && r.result.data) fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64'));
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');

  const VPS = {
    'phone-390': [390, 844, 3], 'phone-360': [360, 640, 2],
    'phone-land': [844, 390, 3], 'tablet': [1024, 768, 2], 'desktop': [1440, 900, 1],
  };
  const rows = [];

  for (const name of WANT) {
    const [w, h, dpr] = VPS[name];
    const touch = dpr > 1;
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: dpr, mobile: touch });
    await send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 1 });
    await send('Page.navigate', { url: FILE });
    await send('Page.bringToFront');
    await wait(1100);
    await ev('localStorage.clear()');
    await send('Page.navigate', { url: FILE });
    await wait(1100);

    const btn = await ev(`
      var b=document.getElementById('supportBtn');
      if(!b) return JSON.stringify({btn:false});
      var r=b.getBoundingClientRect();
      var cs=getComputedStyle(b);
      return JSON.stringify({btn:true,label:b.textContent.trim(),w:Math.round(r.width),h:Math.round(r.height),
        inMenu:!!b.closest('#menu')});`);
    ok(btn && btn.btn, name + ': menüde Support butonu yok', btn);
    ok(btn && btn.inMenu, name + ': Support butonu menü kartının dışında', btn);
    ok(btn && btn.h >= (touch ? 44 : 28), name + ': Support butonu dokunma hedefinin altında', btn && btn.h);

    const open = await ev(`
      document.getElementById('supportBtn').click();
      var c=document.getElementById('support'), a=document.getElementById('supLink');
      var de=document.documentElement, cr=c.getBoundingClientRect();
      var els=c.querySelectorAll('a,button'); var min=1e9, labels=[];
      for(var i=0;i<els.length;i++){ var r=els[i].getBoundingClientRect();
        if(r.width&&r.height) min=Math.min(min,Math.round(Math.min(r.width,r.height)));
        labels.push(els[i].textContent.trim()); }
      var cs=getComputedStyle(c);
      return JSON.stringify({
        mode:window.__game.mode(),
        visible:cs.display!=='none' && !c.classList.contains('hide'),
        menuHidden:document.getElementById('menu').classList.contains('hide'),
        title:document.getElementById('supTitle').textContent.trim(),
        body:document.getElementById('supBody').textContent.trim(),
        note:document.getElementById('supNote').textContent.trim(),
        href:a.getAttribute('href'), target:a.getAttribute('target'), rel:a.getAttribute('rel'),
        linkText:a.textContent.trim(), label:document.getElementById('supportBtn').textContent.trim(),
        isAnchor:a.tagName==='A',
        ovfX:Math.max(0,de.scrollWidth-window.innerWidth),
        fits:cr.top>=-1 && cr.bottom<=window.innerHeight+1,
        top:Math.round(cr.top), bottom:Math.round(cr.bottom),
        cardScrolls:c.scrollHeight>c.clientHeight+1, scrollH:c.scrollHeight, clientH:c.clientHeight,
        minTap:min===1e9?0:min, labels:labels,
        linkH:Math.round(a.getBoundingClientRect().height)
      });`);
    ok(open && !open.__err, name + ': kart okunamadı', open);
    if (!open || open.__err) { rows.push({ vp: name, error: open }); continue; }

    ok(open.visible, name + ': Support kartı görünmüyor', open.mode);
    ok(open.mode === 'support', name + ': MODE support değil', open.mode);
    ok(open.menuHidden, name + ': menü kapanmadı (kartların altında)');
    ok(open.isAnchor, name + ': bağış bağlantısı <a> değil (src tuzağı)', open.linkText);
    ok(open.href === 'https://engincanklmci.itch.io/' + SLUG, name + ': href yanlış slug', open.href);
    ok(open.target === '_blank', name + ': target=_blank değil', open.target);
    ok(/noopener/.test(open.rel || ''), name + ': rel noopener eksik', open.rel);
    ok(open.ovfX === 0, name + ': yatay taşma', open.ovfX);
    ok(open.fits, name + ': kart ekrandan taşıyor', [open.top, open.bottom, h]);
    ok(!open.cardScrolls, name + ': kart içinde kendi kaydırma çubuğu', [open.scrollH, open.clientH]);
    ok(open.minTap >= (touch ? 44 : 28), name + ': kart içi dokunma hedefi 44px altı', open.minTap);
    ok(open.linkH >= (touch ? 44 : 28), name + ': bağlantı yüksekliği 44px altı', open.linkH);
    ok(open.body.length > 60, name + ': bağış metni boş', open.body);
    ok(!!open.title && !!open.note, name + ': başlık veya altnot boş');
    ok(/itch\.io/i.test(open.linkText), name + ': bağlantı metninde itch.io geçmiyor', open.linkText);

    await shot(name + '-support-en');

    const lang = await ev(`
      window.__game.lang('tr');
      var tr={label:document.getElementById('supportBtn').textContent.trim(),
        back:document.getElementById('supBack').textContent.trim(),
        title:document.getElementById('supTitle').textContent.trim(),
        body:document.getElementById('supBody').textContent.trim(),
        note:document.getElementById('supNote').textContent.trim(),
        link:document.getElementById('supLink').textContent.trim(),
        href:document.getElementById('supLink').getAttribute('href')};
      var de=document.documentElement;
      var cr=document.getElementById('support').getBoundingClientRect();
      tr.ovfX=Math.max(0,de.scrollWidth-window.innerWidth);
      tr.fits=cr.top>=-1&&cr.bottom<=window.innerHeight+1;
      window.__game.lang('en');
      var en={label:document.getElementById('supportBtn').textContent.trim(),
        back:document.getElementById('supBack').textContent.trim(),
        title:document.getElementById('supTitle').textContent.trim(),
        body:document.getElementById('supBody').textContent.trim(),
        link:document.getElementById('supLink').textContent.trim()};
      return JSON.stringify({tr:tr,en:en});`);
    ok(lang && lang.tr && !lang.__err, name + ': dil okunamadı', lang);
    if (lang && lang.tr) {
      const same = ['label', 'title', 'body', 'link', 'back'].filter(k => lang.tr[k] === lang.en[k]);
      ok(same.length === 0, name + ': çevirisi yapılmamış support alanı', same);
      ok(/Destek/i.test(lang.tr.label), name + ': TR buton etiketi yanlış', lang.tr.label);
      ok(/itch/i.test(lang.tr.link), name + ': TR bağlantı metninde itch yok', lang.tr.link);
      ok(lang.tr.href === 'https://engincanklmci.itch.io/' + SLUG, name + ': TR href değişti', lang.tr.href);
      ok(lang.tr.ovfX === 0, name + ': TR kartta yatay taşma', lang.tr.ovfX);
      ok(lang.tr.fits, name + ': TR kart ekrandan taşıyor');
      if (name === 'phone-390') {
        await ev("window.__game.lang('tr')");
        await wait(200);
        await shot('phone-390-support-tr');
        await ev("window.__game.lang('en')");
      }
    }

    const back = await ev(`
      document.getElementById('supBack').click();
      return JSON.stringify({mode:window.__game.mode(),
        menu:!document.getElementById('menu').classList.contains('hide'),
        hidden:document.getElementById('support').classList.contains('hide')});`);
    ok(back && back.mode === 'menu' && back.menu && back.hidden, name + ': Back menüye döndürmüyor', back);

    const esc = await ev(`
      document.getElementById('supportBtn').click();
      dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));
      return JSON.stringify({mode:window.__game.mode(),
        hidden:document.getElementById('support').classList.contains('hide')});`);
    ok(esc && esc.mode === 'menu' && esc.hidden, name + ': Escape kartı kapatmıyor', esc);

    /* A real pointer on a real coordinate, not a synthetic .click(): mousePressed without
       `buttons` synthesises no click at all, so a card wired to a listener would pass a
       synthetic test and stay dead under a thumb. Touch synthesis is unreliable in headless
       (it silently delivered zero events here even with the element under the point), so the
       pointer path is exercised with mouse input and the DOM click path is exercised separately. */
    await ev("window.__game.lang('en')");
    const tapTo = async elId => {
      const bb = await ev(`var r=document.getElementById('${elId}').getBoundingClientRect();
        return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2});`);
      if (!bb || !bb.x) return 'no-rect';
      await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: bb.x, y: bb.y });
      await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: bb.x, y: bb.y, button: 'left', buttons: 1, clickCount: 1 });
      await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: bb.x, y: bb.y, button: 'left', buttons: 0, clickCount: 1 });
      await wait(150);
      return await ev('return window.__game.mode();');
    };
    const diag = async elId => await ev(`var r=document.getElementById('${elId}').getBoundingClientRect();
      var e=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
      return JSON.stringify({hit:e?e.tagName+'#'+e.id:'null',
        rect:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)],
        menuHidden:document.getElementById('menu').classList.contains('hide'),
        supHidden:document.getElementById('support').classList.contains('hide'),
        iw:window.innerWidth, ih:window.innerHeight, dpr:window.devicePixelRatio});`);
    const firstTap = await tapTo('supportBtn');
    ok(firstTap === 'support', name + ': gerçek dokunuş Support kartını açmadı', firstTap);
    const backTap = await tapTo('supBack');
    ok(backTap === 'menu', name + ': gerçek dokunuş Back ile menüye dönmedi', backTap);

    /* The path a player actually walks: run a piece, finish, leave the report — the Support call
       has to still be there. A card that only opens on a cold load is a mockup. */
    const afterRun = await ev(`
      window.__game.reset();
      document.querySelector('[data-piece="0"]').click();
      window.__game.start();
      window.__game.over();
      return window.__game.mode();`);
    ok(afterRun === 'report', name + ': tur raporda bitmedi', afterRun);
    const toMenu = await ev(`document.getElementById('repMenu').click(); return window.__game.mode();`);
    ok(toMenu === 'menu', name + ': rapordan menüye dönülemedi', toMenu);
    const lateTap = await tapTo('supportBtn');
    ok(lateTap === 'support', name + ': bir turdan sonra Support açılamadı', lateTap);

    rows.push({ vp: name, en: open.label, tr: lang && lang.tr && lang.tr.label, minTap: open.minTap,
      linkH: open.linkH, ovfX: open.ovfX, fits: open.fits, href: open.href, realTap: firstTap });
  }

  // static-source guarantees, independent of any viewport
  const src = fs.readFileSync(FILE.replace('file://', ''), 'utf8');
  const inSrc = (src.match(/(?:^|[\s(])(?:src|srcset|poster)\s*=\s*["'][^"']*itch\.io/gm) || []);
  ok(inSrc.length === 0, 'bağış bağlantısı bir kaynak niteliğinde duruyor (ağ isteği açar)', inSrc.slice(0, 3));
  ok(src.includes('https://engincanklmci.itch.io/' + SLUG), 'href kaynakta yok');
  const ids = (src.match(/\bid="([A-Za-z0-9_-]+)"/g) || []).map(s => s.split('"')[1]);
  const dup = Array.from(new Set(ids.filter((v, i) => ids.indexOf(v) !== i)));
  ok(dup.length === 0, 'tekrarlanan DOM id', dup);

  ok(external.length === 0, 'sayfa dışarı istek attı (zero-network iddiası kırıldı)', external.slice(0, 4));

  console.log(JSON.stringify(rows, null, 1));
  console.log('harici istek:', external.length ? external.slice(0, 5) : 'yok');
  console.log('ekran görüntüleri:', fs.readdirSync(OUT).join(' '));
  console.log('\nHATALAR:', F.length ? F.join(' ;; ') : 'yok');
  ws.close(); chrome.kill();
  process.exit(F.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); chrome.kill(); process.exit(1); });
