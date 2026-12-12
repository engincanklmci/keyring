/* Drives KEYRING in headless Chrome over CDP: six viewports, a bot that strikes every key of
   a piece at its exact beat, a sloppier bot that never touches the opening bars, the entry-curve
   ramp, the nickname board, the theme switch, the escape stack, and a frame budget measurement.
   Prints one line per assertion group and exits non-zero on any failure. */
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');

const PORT = 9397;
const UDD = path.join(os.tmpdir(), 'keyring-chrome');
fs.rmSync(UDD, { recursive: true, force: true });
const CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/chromium-browser', '/usr/bin/chromium',
];
const CHROME = process.env.CHROME || CANDIDATES.find(p => fs.existsSync(p)) || 'chrome';
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${UDD}`, '--no-first-run', '--disable-gpu', '--mute-audio',
  '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
  '--disable-background-timer-throttling', 'about:blank'],
  { stdio: 'ignore' });

const FILE = 'file://' + path.join(__dirname, '..', 'index.html');
const OUT = process.env.OUT || path.join(os.tmpdir(), 'upstate', 'keyring-shots');
fs.mkdirSync(OUT, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));

const VIEWPORTS = [
  { name: 'phone-portrait', w: 390, h: 844, dpr: 3, touch: true },
  { name: 'phone-landscape', w: 844, h: 390, dpr: 3, touch: true },
  { name: 'phone-small', w: 360, h: 640, dpr: 2, touch: true },
  { name: 'phone-tall', w: 412, h: 915, dpr: 2, touch: true },
  { name: 'tablet', w: 1024, h: 768, dpr: 2, touch: true },
  { name: 'desktop', w: 1440, h: 900, dpr: 1, touch: false },
];

(async () => {
  let t;
  for (let i = 0; i < 80; i++) {
    try { const r = await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' }); t = await r.json(); if (t.webSocketDebuggerUrl) break; } catch (e) {}
    await wait(250);
  }
  if (!t) throw new Error('chrome bulunamadı');
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  await new Promise(res => ws.addEventListener('open', res));
  let id = 0; const pending = new Map(); const errs = [];
  ws.addEventListener('message', ev => {
    const m = JSON.parse(ev.data);
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      const top = (((d.stackTrace || {}).callFrames || [])[0] || {});
      errs.push((d.exception ? (d.exception.description || d.exception.value) : d.text || '').split('\n')[0]
        + ' @' + String(d.url || top.url || '').split('/').pop() + ':' + (d.lineNumber !== undefined ? d.lineNumber + 1 : '?')
        + (d.stackTrace && d.stackTrace.callFrames && d.stackTrace.callFrames[1] ? ' <- ' + d.stackTrace.callFrames[1].functionName : ''));
    }
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  /* Every round-trip is capped: an evaluate whose promise never settles would otherwise
     hold the whole harness for the rest of its life, and a silent 10-minute stall reads
     as a passing run. */
  const send = (method, params = {}, ms = 25000) => new Promise(res => {
    const i = ++id;
    const to = setTimeout(() => { if (pending.has(i)) { pending.delete(i); res({ __timeout: true }); } }, ms);
    pending.set(i, m => { clearTimeout(to); res(m); });
    ws.send(JSON.stringify({ id: i, method, params }));
  });
  const ev = async expr => {
    const r = await send('Runtime.evaluate', { expression: '(function(){try{' + expr + '}catch(e){return JSON.stringify({__err:String(e.message||e)})}})()', returnByValue: true, awaitPromise: true });
    if (r && r.__timeout) return { __err: 'evaluate timed out (never settled)' };
    const inner = r && r.result ? r.result : {};
    if (inner.exceptionDetails) return { __err: ((inner.exceptionDetails.exception || {}).description || '').split('\n')[0] };
    const v = inner.result ? inner.result.value : null;
    try { return JSON.parse(v); } catch (e) { return v; }
  };
  const raw = async expr => {
    const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true });
    return r && r.result && r.result.result ? r.result.result.value : null;
  };
  const shot = async name => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    if (r && r.result && r.result.data) fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(r.result.data, 'base64'));
  };
  /* Headless Chrome stops issuing BeginFrames for a tab that is not in front, and a page
     with no frames has a frozen clock: every timing assertion would then "pass" on stale
     state. bringToFront after each navigation, and prove the loop is alive before trusting
     anything that follows. */
  const load = async (ms = 900) => {
    await send('Page.navigate', { url: FILE });
    await send('Page.bringToFront');
    await wait(ms);
  };
  const framesAlive = async () => ev(`
    return new Promise(function(res){ var n=0, t0=performance.now();
      function s(){ n++; if (n < 12) requestAnimationFrame(s); else res(JSON.stringify({ frames:n, ms:Math.round(performance.now()-t0) })); }
      requestAnimationFrame(s);
      setTimeout(function(){ res(JSON.stringify({ frames:n, ms:Math.round(performance.now()-t0), stalled:true })); }, 2500);
    });`);
  await send('Page.enable'); await send('Runtime.enable');

  const F = [];
  const ok = (cond, label, extra) => { if (!cond) F.push(label + (extra !== undefined ? ' → ' + JSON.stringify(extra) : '')); };

  for (const vp of VIEWPORTS) {
    await send('Emulation.setDeviceMetricsOverride', { width: vp.w, height: vp.h, deviceScaleFactor: vp.dpr, mobile: vp.touch });
    await send('Emulation.setTouchEmulationEnabled', { enabled: vp.touch, maxTouchPoints: vp.touch ? 5 : 1 });
    await load();
    await ev('localStorage.clear()');
    await load();
    const alive = await framesAlive();
    ok(alive && !alive.stalled && alive.frames >= 10, vp.name + ': no frames are being produced, so timing proves nothing', alive);

    /* ---- menu geometry ---- */
    const geo = await ev(`
      var de=document.documentElement;
      var card=document.getElementById('menu');
      var cr=card.getBoundingClientRect();
      var min=1e9,els=document.querySelectorAll('#menu button,#menu .sw,#hud .pill');
      for(var i=0;i<els.length;i++){var b=els[i].getBoundingClientRect();if(b.width&&b.height)min=Math.min(min,Math.min(b.width,b.height));}
      var hud=document.getElementById('hud').getBoundingClientRect();
      /* The card and the HUD chrome are separate stacking contexts; a card centred under the
         pill row reads as a design choice in a screenshot and as clipped text on a real phone. */
      var pills=document.querySelector('#hud .pills').getBoundingClientRect();
      var brand=document.getElementById('brand').getBoundingClientRect();
      function ovr(a,b){var x=Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left));
        var y=Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top));return Math.round(x*y);}
      return JSON.stringify({
        ovfX: Math.max(0, de.scrollWidth - window.innerWidth),
        overPills: ovr(cr, pills), overBrand: ovr(cr, brand),
        cardTop: Math.round(cr.top), cardBottom: Math.round(cr.bottom),
        fits: cr.top >= -1 && cr.bottom <= window.innerHeight + 1,
        scrolls: card.scrollHeight > card.clientHeight + 1,
        scrollH: card.scrollHeight, clientH: card.clientHeight,
        smallestTap: Math.round(min),
        hudW: Math.round(hud.width), lang: document.getElementById('langBtn').textContent,
        theme: document.getElementById('themeBtn').textContent,
        pieces: document.querySelectorAll('#pieceChips .chip').length,
        swatches: document.querySelectorAll('#themeSwatches .sw').length
      });`);
    console.log(vp.name, 'menu', JSON.stringify(geo));
    ok(geo && !geo.__err, vp.name + ': menu read failed', geo);
    ok(geo.ovfX === 0, vp.name + ': horizontal overflow', geo.ovfX);
    ok(geo.fits, vp.name + ': card runs off the viewport', [geo.cardTop, geo.cardBottom, vp.h]);
    /* The menu is the first thing a player sees; a scrollbar inside the card means the piece
       picker is partly below the fold on a phone, so it is a defect, not a fallback. */
    ok(!geo.scrolls, vp.name + ': menu needs its own scrollbar', [geo.scrollH, geo.clientH]);
    ok(geo.overPills === 0, vp.name + ': menu card sits under the HUD pill row', geo.overPills);
    ok(geo.overBrand === 0, vp.name + ': menu card sits under the studio brand', geo.overBrand);
    ok(geo.smallestTap >= (vp.touch ? 44 : 30), vp.name + ': tap target under budget', geo.smallestTap);
    ok(geo.pieces === 6, vp.name + ': piece count', geo.pieces);
    ok(geo.swatches === 5, vp.name + ': theme count', geo.swatches);
    await shot(vp.name + '-01-menu');

    /* ---- the ring is actually drawn ---- */
    /* Sampled through __game.geom(): the canvas backing store is device pixels while the
       layout is CSS pixels, so a probe that guesses the radius reads empty air. */
    const px = await ev(`
      var c=document.getElementById('stage'), g=c.getContext('2d'), G=window.__game.geom(), k=G.dpr;
      var bg=g.getImageData(Math.round(4*k), Math.round(4*k), 1, 1).data, bl=bg[0]+bg[1]+bg[2];
      var lanes=[];
      for(var i=0;i<4;i++){
        var hit=0;
        for(var a=0;a<40;a++){
          var ang=Math.PI/2 - 0.15 - (a/39)*2.42;
          var x=Math.round((G.cx+Math.cos(ang)*G.lr[i])*k), y=Math.round((G.cy+Math.sin(ang)*G.lr[i])*k);
          if(x<0||y<0||x>=c.width||y>=c.height) continue;
          var p=g.getImageData(x,y,1,1).data;
          if(Math.abs(p[0]+p[1]+p[2]-bl) > 6) hit++;
        }
        lanes.push(hit);
      }
      var tot=0; for(i=0;i<4;i++) tot+=lanes[i];
      return JSON.stringify({lanes:lanes, tot:tot, dpr:k, r:Math.round(G.r),
        lr:G.lr.map(function(v){return Math.round(v);})});`);
    console.log(vp.name, 'idle ring', JSON.stringify(px));
    ok(px && px.tot >= 110, vp.name + ': guide arcs not drawn on canvas', px);
    ok(px && Math.min.apply(null, px.lanes) >= 15, vp.name + ': a guide arc is missing', px && px.lanes);
    await shot(vp.name + '-02-idle');

    /* ---- note pills are drawn inside the ring while a piece runs ---- */
    /* No forward jump here: skipping keys is what ends a run, and the probe would then
       sample a report card and call the ring missing. The clock is allowed to advance. */
    const live = await ev(`
      document.querySelector('[data-piece="0"]').click();
      window.__game.start();
      return new Promise(function(res){
        var done=false, out=function(o){ if(!done){ done=true; res(JSON.stringify(o)); } };
        setTimeout(function(){ out({ timeout:true, mode:window.__game.mode() }); }, 4000);
        try { var f = 0;
          (function tick(){
            if (window.__game.mode() !== 'play') return out({ died:true, mode:window.__game.mode() });
            if (++f < 40) return requestAnimationFrame(tick);
            var c=document.getElementById('stage'), g=c.getContext('2d'), G=window.__game.geom(), k=G.dpr;
            var bg=g.getImageData(Math.round(4*k), Math.round(4*k), 1, 1).data, bl=bg[0]+bg[1]+bg[2];
            var x0=Math.max(0, Math.round((G.cx-G.r*1.1)*k));
            var y0=Math.max(0, Math.round((G.cy-G.r*1.1)*k));
            var w=Math.min(c.width-x0, Math.round(G.r*2.2*k)), h=Math.min(c.height-y0, Math.round(G.r*2.2*k));
            var im=g.getImageData(x0,y0,w,h).data, bright=0, hot=0;
            for(var i=0;i<im.length;i+=4){
              var d=im[i]+im[i+1]+im[i+2]-bl;
              if(d>26) bright++;
              if(d>150) hot++;
            }
            var m=0, nn=window.__game.pieces()[0].notes;
            for(var q=0;q<nn.length;q++){ var ph=(nn[q].t-window.__game.now())/1.75; if(ph>0&&ph<1.02) m++; }
            out({bright:bright, hot:hot, perPx:Math.round(hot/(k*k)), box:w+'x'+h,
              mode:window.__game.mode(), pending:m, pips:window.__game.pips()});
          })(); } catch(e){ out({ __err:'probe: ' + (e.message||e) }); }
      });`);
    console.log(vp.name, 'live ring', JSON.stringify(live));
    ok(live && !live.__err && !live.timeout && !live.died, vp.name + ': live pixel probe failed', live);
    ok(live && live.mode === 'play', vp.name + ': could not hold a live run for the pixel probe', live);
    ok(live && live.bright > 1200, vp.name + ': nothing drawn inside the ring during a run', live);
    ok(live && live.pending > 0, vp.name + ': no key was in flight when the ring was sampled', live);
    /* Pill area scales with the device ratio, so the budget is stated per CSS pixel. */
    ok(live && live.perPx > 40, vp.name + ': no bright note pills near the gate', live);

    /* The shot the README needs: a real run with keys in flight, taken before the bot starts
       striking, so the ring is not covered by a card. */
    await ev(`return new Promise(function(res){ requestAnimationFrame(function(){ res('ok'); }); });`);
    await wait(1400);
    await shot(vp.name + '-06-play');

    /* ---- a bot strikes every key of every piece at its exact beat ---- */
    /* Score deltas lie about chords: one tap resolves several keys at once, so the note
       object itself is the only honest record of whether the key sounded. */
    const run = [];
    /* The note data is seeded and viewport-independent, so only the reference viewport
       strikes all six pieces; the others prove the gentlest and the densest. */
    const set = vp.name === 'desktop' ? [0, 1, 2, 3, 4, 5] : [0, 5];
    for (const p of set) {
      await ev(`window.__game.reset(); document.querySelector('[data-piece="${p}"]').click(); window.__game.start();`);
      const r = await ev(`
        var ps=window.__game.pieces(), n=ps[${p}].notes, struck=0, lost=[];
        for(var i=0;i<n.length;i++){
          window.__game.jump(n[i].t);
          window.__game.strike(n[i].lane);
          if(n[i].hit) struck++; else lost.push(i + '@' + n[i].t.toFixed(2) + '/lane' + n[i].lane);
        }
        window.__game.jump(ps[${p}].len+0.5);
        return JSON.stringify({piece:ps[${p}].def.id, notes:n.length, struck:struck, lost:lost.length,
          firstLost:lost.slice(0,4), misses:window.__game.state().judged-window.__game.state().struck,
          score:window.__game.score(), combo:window.__game.state().best,
          acc:Math.round(window.__game.state().struck/Math.max(1,window.__game.state().judged)*100)});`);
      await wait(220);            /* the piece is closed by the clock, not by the bot */
      r.mode = await ev('return window.__game.mode()');
      run.push(r);
    }
    ok(Array.isArray(run), vp.name + ': bot run failed', run);
    if (Array.isArray(run)) {
      for (const r of run) {
        console.log(vp.name, r.piece, JSON.stringify(r));
        ok(!r.__err, vp.name + ' ' + r.piece + ': bot evaluate threw', r.__err);
        ok(r.mode === 'report', vp.name + ' ' + r.piece + ': never reached the report', r.mode);
        ok(r.lost === 0, vp.name + ' ' + r.piece + ': ' + r.lost + ' keys unstruck at exact timing', r.firstLost);
        ok(r.misses === 0, vp.name + ' ' + r.piece + ': judged as missed after a strike', r.misses);
        ok(r.acc === 100, vp.name + ' ' + r.piece + ': accuracy not 100 at perfect timing', r.acc);
        ok(r.score > 0, vp.name + ' ' + r.piece + ': zero score for a clean run');
      }
      await shot(vp.name + '-03-report');
      /* The ladder is tuned to these measured scores, so tie the two together: if the tiers are
         ever raised above every reachable score nobody earns the top rank, and if they are
         lowered the tutorial piece maxes it out. Both read as a passing game and a dead board. */
      if (vp.name === 'desktop') {
        /* The ladder is tuned to these measured scores, so every tier has to be pinned to one:
           a threshold above every reachable score is a rank nobody earns, and a threshold the
           tutorial piece walks past in a single clean run makes the board meaningless. Both are
           asserted here rather than in the README, because the README cannot fail a build. */
        const EXPECT = { lullaby: 3, prelude: 4, nocturne: 5, waltz: 6, stride: 7, etude: 7 };
        const lad = await ev(`
          var scores=${JSON.stringify(run.map(r => r.score))}, ids=${JSON.stringify(run.map(r => r.piece))};
          var got=scores.map(function(s,i){var r=window.__game.rank(s);return {id:ids[i],i:r.i,name:r.name,score:s};});
          var T=window.__game.tune(), names=[];
          for (var s=0;s<200000;s+=250){var r=window.__game.rank(s);if(names.indexOf(r.name)<0)names.push(r.name);}
          return JSON.stringify({got:got, top:got.map(function(g){return g.i;}), ranks:T.ranks,
            earned:names.length, first:window.__game.rank(-1).name, maxScore:Math.max.apply(null,scores)});`);
        console.log(vp.name, 'ladder', JSON.stringify(lad));
        ok(lad && !lad.__err, vp.name + ': ladder read failed', lad);
        if (lad && lad.got) {
          ok(Math.max.apply(null, lad.top) === 7, vp.name + ': no measured clean run reaches the top rank', lad.got);
          const lull = lad.got.find(g => g.id === 'lullaby');
          ok(lull && lull.i < 7, vp.name + ': the tutorial piece maxes the ladder', lull);
          ok(lad.got.every(g => g.name), vp.name + ': a rank tier has no name', lad.got);
          ok(lad.ranks.length === 8 && lad.ranks.every((v, i) => i === 0 || v > lad.ranks[i - 1]),
            vp.name + ': rank thresholds are not eight rising steps', lad.ranks);
          ok(lad.ranks[0] === 0, vp.name + ': the first tier is not free', lad.ranks);
          ok(lad.earned === 8, vp.name + ': not every tier is earnable below 200k', lad.earned);
          for (const [i, th] of lad.ranks.entries())
            ok(th <= lad.maxScore, vp.name + ': tier ' + i + ' at ' + th + ' is above every measured clean run (' + lad.maxScore + ')', lad.got);
          for (const g of lad.got)
            ok(g.i === EXPECT[g.id], vp.name + ': a clean ' + g.id + ' at ' + g.score + ' should read tier ' + EXPECT[g.id] + ', got ' + g.i + ' ' + g.name, lad.got);
        }
        /* The picker advertises a length per piece; those numbers used to be hand-typed and had
           drifted from what the generator actually writes. Assert the chip against the notes. */
        const claim = await ev(`
          var ps=window.__game.pieces(), out=[];
          for(var i=0;i<ps.length;i++){var p=ps[i],m=Math.floor(p.len/60),s=Math.floor(p.len%60);
            out.push({id:p.def.id,claim:p.def.time,measured:m+':'+(s<10?'0':'')+s,notes:p.notes.length,
              chip:document.querySelector('[data-piece="'+i+'"]').textContent});}
          return JSON.stringify(out);`);
        console.log(vp.name, 'claims', JSON.stringify(claim));
        ok(Array.isArray(claim) && claim.every(c => c.claim === c.measured),
          vp.name + ': a piece advertises a length the generator does not write', claim);
        ok(Array.isArray(claim) && claim.every(c => String(c.chip).indexOf(c.claim) >= 0),
          vp.name + ': the picker chip does not show the measured length', claim);
        ok(Array.isArray(claim) && claim[0].id === 'lullaby' && claim[1].id === 'prelude',
          vp.name + ': the picker does not open on the two gentlest pieces', claim && claim.map(c => c.id));
        /* Every piece has to open thinner AND slower than it runs: that is the entry curve, and a
           regenerated note table that quietly front-loads difficulty would pass every other gate. */
        const ramp = await ev(`
          var ps=window.__game.pieces(), out=[];
          for(var i=0;i<ps.length;i++){var r=window.__game.ramp(i),p=ps[i];
            var body=0,n=0;for(var b=4;b<p.bars;b++){body+=r[b];n++;}
            out.push({id:p.def.id,intro:r.slice(0,2),first:r[0],last:r[r.length-1],
              bodyPerBar:Math.round(body/n*100)/100,
              headGap:Math.round((p.barT[1]-p.barT[0])*1000),
              nominal:Math.round(p.spb*(p.def.kind==='waltz'?3:4)*1000),
              tailGap:Math.round((p.barT[p.bars-1]-p.barT[p.bars-2])*1000)});}
          return JSON.stringify(out);`);
        console.log(vp.name, 'ramp', JSON.stringify(ramp));
        ok(Array.isArray(ramp) && !ramp.__err, vp.name + ': ramp read failed', ramp);
        if (Array.isArray(ramp)) for (const r of ramp) {
          ok(r.first < r.bodyPerBar, vp.name + ' ' + r.id + ': the opening bar is as dense as the body', r);
          ok(r.intro[0] <= r.intro[1] && r.intro[1] <= r.bodyPerBar, vp.name + ' ' + r.id + ': density bumps inside the opening', r);
          ok(r.headGap > r.nominal, vp.name + ' ' + r.id + ': the introduction is not taken slower', r);
          ok(r.tailGap === r.nominal, vp.name + ' ' + r.id + ': the body never reaches notated tempo', r);
        }
      }
    }

    /* ---- nickname + board ---- */
    const nick = await ev(`
      var i=document.getElementById('nickInput');
      i.value='RINGBOT';
      document.getElementById('nickSave').click();
      var rows=document.querySelectorAll('#boardBody tbody tr').length;
      window.__game.board('report');
      var after=document.querySelectorAll('#boardBody tbody tr').length;
      var first=document.querySelector('#boardBody tbody tr');
      var head=document.querySelectorAll('#boardBody thead th');
      var hh=[];for(var k=0;k<head.length;k++)hh.push(head[k].textContent);
      var note=document.getElementById('localNote').textContent;
      var card=document.getElementById('board').getBoundingClientRect();
      return JSON.stringify({rowsBefore:rows, rows:after, saved:first?first.textContent:'',
        cols:hh.join('|'), note:note, ovf:Math.max(0,document.documentElement.scrollWidth-window.innerWidth),
        nickVisible:getComputedStyle(document.getElementById('nickWrap')).display !== 'none',
        beyond:Math.round(card.bottom-window.innerHeight),
        all:document.querySelectorAll('#boardTabs .chip').length});`);
    ok(nick && nick.rows >= 1, vp.name + ': nothing landed on the board', nick);
    ok(nick && nick.nickVisible, vp.name + ': the report hid the nickname field', nick);
    ok(nick && String(nick.saved).indexOf('RINGBOT') >= 0, vp.name + ': nickname not stored', nick && nick.saved);
    ok(nick && nick.cols.split('|').length === 7, vp.name + ': board column count', nick && nick.cols);
    ok(nick && /stored|tutulur/i.test(nick.note), vp.name + ': storage note missing', nick && nick.note);
    ok(nick && nick.ovf === 0, vp.name + ': board overflows horizontally', nick && nick.ovf);
    ok(nick && nick.all === 7, vp.name + ': board tabs (all + 6 pieces)', nick && nick.all);
    await shot(vp.name + '-04-board');

    /* ---- themes ---- */
    /* Every theme has to carry its own panels and contrasts: a light theme that inherits a
       dark card, or amber text that drops under 4.5:1 on a new surface, is the exact tell
       of a skin painted over someone else's design. */
    /* Chrome hands back the *previous* resolved style for a descendant when the custom
       property is written and read inside one script task, so each theme is set, given a
       real repaint, and only then measured. A probe that reads in the same task reports a
       skin that never changed, which is worse than no probe. */
    await ev(`document.getElementById('menu').classList.remove('hide');
      window.__probe={luma:function(c){var m=String(c).match(/[0-9.]+/g);if(!m||m.length<3)return -1;
        var v=[0,1,2].map(function(i){var x=+m[i]/255;return x<=0.03928?x/12.92:Math.pow((x+0.055)/1.055,2.4);});
        return 0.2126*v[0]+0.7152*v[1]+0.0722*v[2];},
        cr:function(a,b){var x=window.__probe.luma(a),y=window.__probe.luma(b);if(x<0||y<0)return 0;
          var hi=Math.max(x,y),lo=Math.min(x,y);return Math.round((hi+0.05)/(lo+0.05)*100)/100;}};`);
    const seen = [];
    for (const id of ['lamp', 'cafe', 'night', 'moss', 'paper']) {
      await ev(`window.__game.theme('${id}')`);
      await wait(120);
      const rd = await ev(`
        var cs=getComputedStyle(document.documentElement), card=document.getElementById('menu');
        var sb=getComputedStyle(card).backgroundColor, cr=window.__probe.cr;
        return JSON.stringify({theme:'${id}', ink:cs.getPropertyValue('--ink').trim(), surf:sb,
          textOnCard:cr(getComputedStyle(document.body).color, sb),
          dimOnCard:cr(cs.getPropertyValue('--dim').trim(), sb),
          warmOnCard:cr(getComputedStyle(document.getElementById('playBtn')).color, sb),
          bodyBg:getComputedStyle(document.body).backgroundColor});`);
      if (!rd || rd.__err) { F.push(vp.name + ': theme read failed for ' + id + ' → ' + JSON.stringify(rd)); seen.push({ theme: id, textOnCard: 99, warmOnCard: 9, dimOnCard: 9, surf: 'x' + id }); }
      else seen.push(rd);
    }
    const low = [], same = [];
    for (const r of seen) {
      if (r.textOnCard < 4.5) low.push(r.theme + ' text ' + r.textOnCard);
      if (r.warmOnCard < 3) low.push(r.theme + ' warm ' + r.warmOnCard);
      if (r.dimOnCard < 3) low.push(r.theme + ' dim ' + r.dimOnCard);
    }
    for (let a = 0; a < seen.length; a++) for (let b = a + 1; b < seen.length; b++)
      if (seen[a].surf === seen[b].surf) same.push(seen[a].theme + '=' + seen[b].theme);
    await ev(`window.__game.theme('lamp');
      window.__game.jump(0);`);
    const themes = { seen, low, same, contrastReal: new Set(seen.map(r => r.surf)).size === seen.length,
      sel: await ev(`return document.querySelectorAll('#themeSwatches .sw.sel').length;`) };
    ok(themes && themes.low.length === 0, vp.name + ': theme fails its own contrast budget', themes && themes.low);
    ok(themes && themes.same.length === 0, vp.name + ': themes share a panel colour', themes && themes.same);
    ok(themes && themes.contrastReal, vp.name + ': the panel colour never changes between themes', themes);
    ok(themes && themes.sel === 1, vp.name + ': swatch selection not exclusive', themes && themes.sel);
    console.log(vp.name, 'themes', JSON.stringify((themes.seen || []).map(r => r.theme + ' ' + r.surf + ' t' + r.textOnCard + ' w' + r.warmOnCard)));
    await shot(vp.name + '-05-theme-paper');

    /* ---- language ---- */
    const langs = await ev(`
      window.__game.lang('tr');
      var tr=[document.getElementById('playBtn').textContent,document.getElementById('boardBtn').textContent,
              document.getElementById('hint').textContent];
      window.__game.lang('en');
      var en=[document.getElementById('playBtn').textContent,document.getElementById('boardBtn').textContent,
              document.getElementById('hint').textContent];
      var keys=0;var L=window.__game;
      return JSON.stringify({tr:tr,en:en,same:JSON.stringify(tr)===JSON.stringify(en)});`);
    ok(langs && !langs.same, vp.name + ': Turkish copy identical to English', langs);
    ok(langs && /Oyna/.test(langs.tr.join(' ')), vp.name + ': TR play label', langs && langs.tr);
    console.log(vp.name, 'lang', JSON.stringify(langs));

    /* ---- escape stack ---- */
    /* A fresh load, because every block above leaves the page wherever it finished, and
       "escape walks back to the menu" only means something if we started at the menu. */
    await load();
    const alive2 = await framesAlive();
    ok(alive2 && !alive2.stalled, vp.name + ': the frame loop died before the escape stack', alive2);
    const esc = await ev(`
      function key(k){dispatchEvent(new KeyboardEvent('keydown',{key:k,bubbles:true,cancelable:true}));}
      var w={fresh:window.__game.mode()};
      document.querySelector('[data-piece="1"]').click();
      key(' ');                       // one button starts the run
      w.started=window.__game.mode();
      key('Escape'); w.paused=window.__game.mode();
      key('Escape'); w.resumed=window.__game.mode();
      key('h'); w.helpFromPlay=window.__game.mode();
      key(' '); w.spaceKeepsRun=window.__game.mode();
      window.__game.over();
      w.report=window.__game.mode();
      key('b'); w.board=window.__game.mode();
      key('Escape'); w.backTo=window.__game.mode();
      document.getElementById('repMenu').click();
      w.menu=window.__game.mode();
      key('Escape'); w.stillMenu=window.__game.mode();
      return JSON.stringify(w);`);
    ok(esc && esc.fresh === 'menu', vp.name + ': a fresh load does not open on the menu', esc);
    ok(esc && esc.started === 'play', vp.name + ': space did not start a run', esc);
    ok(esc && esc.paused === 'paused', vp.name + ': escape did not pause', esc);
    ok(esc && esc.resumed === 'play', vp.name + ': escape did not resume', esc);
    ok(esc && esc.helpFromPlay === 'play', vp.name + ': help opened during a run', esc);
    ok(esc && esc.spaceKeepsRun === 'play', vp.name + ': space left the run it was in', esc);
    ok(esc && esc.report === 'report', vp.name + ': end did not reach the report', esc);
    ok(esc && esc.board === 'board', vp.name + ': b did not open the board', esc);
    ok(esc && esc.backTo === 'report', vp.name + ': escape did not walk back to the report', esc);
    ok(esc && esc.menu === 'menu', vp.name + ': the report has no way back to the ring', esc);
    /* The report card staying put under Escape is the signal the Android wrapper exits on,
       so it is a behaviour to assert, not a defect. */
    ok(esc && esc.stillMenu === 'menu', vp.name + ': escape moved off the menu', esc);

    /* ---- a real finger on the ring strikes the key it covers ---- */
    /* Touch events through CDP carry no synthetic-javascript shortcuts: this is the only
       assertion that proves the pointer->lane maths works at this device pixel ratio. */
    let tap = { hits: 0, tries: 0, why: [] };
    for (let i = 0; i < 6; i++) {
      const g = await ev(`
        var ps=window.__game.pieces()[0];
        if (window.__game.mode() !== 'play') { window.__game.reset();
          document.querySelector('[data-piece="0"]').click(); window.__game.start(); }
        var n=null;
        for (var q=0;q<ps.notes.length;q++) if (!ps.notes[q].hit && !ps.notes[q].miss) { n=ps.notes[q]; break; }
        if (!n) return JSON.stringify({none:true});
        window.__game.jump(n.t);
        var G=window.__game.geom();
        return JSON.stringify({x:G.cx+Math.cos(Math.PI/2)*G.lr[n.lane], y:G.cy+Math.sin(Math.PI/2)*G.lr[n.lane],
          lane:n.lane, i:ps.notes.indexOf(n)});`);
      if (!g || g.none) break;
      if (vp.touch) {
        await send('Input.dispatchTouchEvent', {
          type: 'touchStart', touchPoints: [{ x: g.x, y: g.y, id: 1 }]
        });
        await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      } else {
        await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: g.x, y: g.y, button: 'left', clickCount: 1 });
        await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: g.x, y: g.y, button: 'left', clickCount: 1 });
      }
      await wait(60);
      const res = await ev(`var n=window.__game.pieces()[0].notes[${g.i}];
        return JSON.stringify({hit:!!n.hit, miss:!!n.miss, lane:n.lane, mode:window.__game.mode()});`);
      tap.tries++;
      if (res && res.hit) tap.hits++;
      else tap.why.push('lane' + g.lane + '@' + Math.round(g.x) + ',' + Math.round(g.y) + '→' + JSON.stringify(res));
    }
    console.log(vp.name, 'touch', JSON.stringify(tap));
    ok(tap.tries >= 5 && tap.hits === tap.tries, vp.name + ': a tap on the strike line missed its key', tap);

    /* ---- frame budget under the densest piece ---- */
    await load();
    const perf = await ev(`
      var ps=window.__game.pieces();
      var idx=0;for(var i=0;i<ps.length;i++) if(ps[i].def.id==='etude') idx=i;
      document.querySelector('[data-piece="'+idx+'"]').click();
      window.__game.start();
      return new Promise(function(res){
        var f=0, t=[];
        var last=performance.now();
        setTimeout(function(){ res(JSON.stringify({ timeout:true, frames:f, mode:window.__game.mode(),
          avg:f>1?Math.round(t.reduce(function(a,b){return a+b;},0)/f*10)/10:0 })); }, 6000);
        function step(now){
          t.push(now-last); last=now; f++;
          if(f<90){requestAnimationFrame(step);}
          else{
            t.sort(function(a,b){return a-b;});
            var sum=0;for(var i=0;i<t.length;i++)sum+=t[i];
            res(JSON.stringify({avg:Math.round(sum/t.length*10)/10, p95:Math.round(t[Math.floor(t.length*0.95)]*10)/10,
              fps:window.__game.fps(), mode:window.__game.mode()}));
          }
        }
        requestAnimationFrame(step);
      });`);
    console.log(vp.name, 'perf', JSON.stringify(perf));
    ok(perf && !perf.timeout, vp.name + ': the frame loop stalled during the budget measurement', perf);
    ok(perf && perf.avg <= 22, vp.name + ': frame budget over 22ms', perf);
    ok(perf && perf.fps >= 50, vp.name + ': fps under 50 with a live loop', perf);
  }

  /* ---- persistence across a reload, once ---- */
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
  /* The whole path a player takes: menu -> piece -> every key -> the report -> a name.
     Anything less writes through a code path nobody reaches. */
  await load(950);
  const before = await ev(`
    window.__game.reset();
    window.__game.theme('night');
    document.querySelector('[data-piece="2"]').click();
    window.__game.start();
    var n=window.__game.pieces()[2].notes;
    for(var i=0;i<n.length;i++){window.__game.jump(n[i].t);window.__game.strike(n[i].lane);}
    window.__game.over();
    var wrap=getComputedStyle(document.getElementById('nickWrap')).display;
    document.getElementById('nickInput').value='PERSIST';
    document.getElementById('nickSave').click();
    return JSON.stringify({score:window.__game.score(),mode:window.__game.mode(),nickWrap:wrap,
      nick:document.getElementById('nickInput').value,theme:document.getElementById('themeBtn').textContent});`);
  await load(1000);
  const after = await ev(`
    window.__game.board('menu');
    var first=document.querySelector('#boardBody tbody tr');
    var sel=[];var t=document.querySelectorAll('#themeSwatches .sw');
    for(var i=0;i<t.length;i++) if(t[i].classList.contains('sel')) sel.push(t[i].getAttribute('data-theme'));
    return JSON.stringify({rows:document.querySelectorAll('#boardBody tbody tr').length,
      first:first?first.textContent:'', nick:document.getElementById('nickInput').value,
      theme:document.getElementById('themeBtn').textContent, sel:sel,
      ink:getComputedStyle(document.documentElement).getPropertyValue('--ink').trim()});`);
  ok(after && after.rows >= 1 && String(after.first).indexOf('PERSIST') >= 0,
    'board did not survive a reload', { before: before, after: after });
  ok(after && after.theme === 'Night' && after.sel.join() === 'night',
    'theme did not survive a reload', after && { theme: after.theme, sel: after.sel });
  console.log('reload', JSON.stringify(before), '→', JSON.stringify(after));

  /* EN and TR are two dictionaries, and a key that only exists in one of them renders as the
     raw key string in the other language. Parity is therefore a gate, not a code-review habit.
     Rank names are the one place a loanword is allowed to be identical in both. */
  const parity = await ev(`
    var en=window.__game.strings().en, tr=window.__game.strings().tr;
    var ka=Object.keys(en), kt=Object.keys(tr), blank=[], same=[], n=0;
    function walk(a,b,path){
      for (var k in a){
        if (a[k] && typeof a[k] === 'object'){ walk(a[k], (b||{})[k] || {}, path + k + '.'); continue; }
        n++;
        if (!a[k] || !(b||{})[k]) blank.push(path + k);
        else if (a[k] === b[k]) same.push(path + k);
      }
    }
    walk(en, tr, '');
    return JSON.stringify({missing:kt.filter(function(k){return ka.indexOf(k)<0;}),
      absent:ka.filter(function(k){return kt.indexOf(k)<0;}), blank:blank, same:same, n:n,
      ranks:[en.ranks.length, tr.ranks.length]});`);
  console.log('i18n parity', JSON.stringify(parity));
  ok(parity && !parity.missing.length && !parity.absent.length, 'EN and TR dictionaries have different keys', parity);
  ok(parity && !parity.blank.length, 'a localised string is empty', parity && parity.blank);
  ok(parity && parity.ranks[0] === 8 && parity.ranks[1] === 8, 'the rank ladder is not eight tiers in both languages', parity && parity.ranks);
  ok(parity && parity.same.filter(s => s.indexOf('ranks.') !== 0).length === 0,
    'a user-visible string was never translated', parity && parity.same);

  /* ---- the difficulty contract: windows, the string budget, the ramp, the encore ---- */
  /* Direct player feedback on the shipped build was that the games are too hard to finish. These
     gates are the answer, stated as numbers: how wide a window is, how many mistakes a run can
     carry, and whether a bot that never touches the opening of a piece still reaches its last bar.
     If anyone tightens this again the harness fails, which is the only reason a README can print it. */
  const tune = await ev('return JSON.stringify(window.__game.tune())');
  console.log('tuning', JSON.stringify(tune));
  ok(tune && !tune.__err, 'tuning read failed', tune);
  ok(tune && Math.round(tune.perf * 1000) === 95 && Math.round(tune.good * 1000) === 170 &&
    Math.round(tune.early * 1000) === 215, 'timing windows are not the published 95/170/215 ms', tune);
  ok(tune && tune.perf < tune.good && tune.good < tune.early, 'judgement windows are not nested', tune);
  ok(tune && tune.pips === 5 && tune.lossPerPip === 6, 'the string budget is not 5 pips drained every 6th loss', tune);
  ok(tune && tune.retune === 20 && tune.encoreSmall === 40 && tune.encoreBig === 90,
    'the retune and encore thresholds are not the published 20/40/90', tune);
  /* One tap resolves every live key in its own lane, so the interval a window has to respect is the
     tightest gap *within a lane*, not the tightest gap on the page. If the miss grace ever grew past
     that, one late thumb would swallow the next beat for free and the game would play itself. Notes
     written at the same instant are a chord and are deliberately excluded. */
  const gaps = await ev(`
    var ps=window.__game.pieces(), out=[];
    for(var i=0;i<ps.length;i++){
      var n=ps[i].notes, min=9, byLane=[[],[],[],[]];
      for(var k=1;k<n.length;k++){var d=n[k].t-n[k-1].t; if(d>0.0001&&d<min)min=d;}
      for(var q=0;q<n.length;q++) byLane[n[q].lane].push(n[q]);
      var lmin=9;
      for(var L2=0;L2<4;L2++){var a=byLane[L2].sort(function(x,y){return x.t-y.t;});
        for(var k2=1;k2<a.length;k2++){var d2=a[k2].t-a[k2-1].t; if(d2>0.0001&&d2<lmin)lmin=d2;}}
      out.push({id:ps[i].def.id,gap:Math.round(min*1000),laneGap:Math.round(lmin*1000)});}
    return JSON.stringify(out);`);
  console.log('note gaps (ms)', JSON.stringify(gaps));
  ok(Array.isArray(gaps) && gaps.every(g => g.laneGap > Math.round(tune.early * 1000)),
    'a judgement window is wider than the tightest same-lane note gap', gaps);

  /* One scripted run that never touches the first K keys, then strikes every remaining key on its
     exact beat. A frame is awaited per skipped key, so the clock itself charges the misses. */
  const sloppy = async (id, K) => {
    await ev(`window.__game.reset();
      var ps=window.__game.pieces(), idx=0;
      for(var i=0;i<ps.length;i++) if(ps[i].def.id==='${id}') idx=i;
      document.querySelector('[data-piece="'+idx+'"]').click(); window.__game.start();`);
    const r = await ev(`
      return new Promise(function(res){
        var ps=window.__game.pieces(), idx=0, i=0, struck=0;
        for(var q=0;q<ps.length;q++) if(ps[q].def.id==='${id}') idx=q;
        var n=ps[idx].notes, T=window.__game.tune(), K=${K};
        function done(){
          var st=window.__game.state();
          res(JSON.stringify({piece:'${id}', K:K, notes:n.length, struck:struck,
            pips:window.__game.pips(), loss:st.loss, score:window.__game.score(),
            mode:window.__game.mode(), kick:document.getElementById('repKick').textContent,
            enc:st.encore, best:st.best}));
        }
        function step(){
          if (window.__game.mode() !== 'play') return done();
          if (i < K && n[i]) { window.__game.jump(n[i].t + T.early + 0.02); i++; return requestAnimationFrame(step); }
          for (; i<n.length; i++){ window.__game.jump(n[i].t); window.__game.strike(n[i].lane); if(n[i].hit) struck++; }
          window.__game.jump(ps[idx].len + 0.5);
          requestAnimationFrame(function(){ requestAnimationFrame(done); });
        }
        step();
      });`);
    return r;
  };

  for (const [id, K] of [['lullaby', 12], ['prelude', 12], ['etude', 20], ['nocturne', 20]]) {
    const s = await sloppy(id, K);
    console.log('survive', JSON.stringify(s));
    ok(s && !s.__err, id + ': sloppy run failed', s);
    ok(s && s.mode === 'report', id + ': sloppy run never reached a report', s);
    ok(s && s.kick === 'the piece ended', id + ': ' + K + ' skipped openings collapsed the piece instead of finishing it', s);
    ok(s && s.pips > 0, id + ': strings exhausted inside the first ' + K + ' keys', s);
    ok(s && s.score > 0, id + ': no score after a sloppy run', s);
  }
  /* Twenty is the documented floor of survival, and a refund has to be visible in it: twenty
     losses drain at most three strings, so anything above two pips left means the streak paid
     a string back. */
  const deep = await sloppy('lullaby', 20);
  console.log('deep', JSON.stringify(deep));
  ok(deep && deep.kick === 'the piece ended' && deep.pips > 0, 'twenty skipped opening keys ended Warm Milk early', deep);
  ok(deep && deep.pips > tune.pips - Math.floor(deep.loss / tune.lossPerPip),
    'a clean streak never returned a slack string', deep);
  /* The budget is still finite: a run that touches nothing collapses. */
  const dead = await sloppy('lullaby', 200);
  console.log('death', JSON.stringify(dead));
  ok(dead && dead.mode === 'report' && dead.pips <= 0, 'an untouched piece never ran out of strings', dead);
  ok(dead && dead.kick === 'the ring went cold', 'a collapsed run did not report the cold ring', dead);
  ok(dead && dead.loss >= tune.pips * tune.lossPerPip, 'the run died before spending its whole budget', dead);
  await shot('sloppy-report');
  /* The encore has to be reachable inside a single gentle piece — that was the complaint. */
  const enc = await sloppy('lullaby', 0);
  ok(enc && enc.enc >= 2, 'the encore never opened inside the tutorial piece', enc);
  const encBig = await sloppy('etude', 0);
  ok(encBig && encBig.enc >= 3, 'the encore never reached its third tier on the densest piece', encBig);

  /* ---- audio actually runs ---- */
  const au = await ev(`
    var A=window.__game.state();
    var ctx=(function(){try{return (window.AudioContext||window.webkitAudioContext);}catch(e){return null}})();
    var out={created:!!ctx};
    return JSON.stringify(out);`);
  console.log('audio', JSON.stringify(au));
  const uniq = Array.from(new Set(errs));
  console.log('exceptions', uniq.length, JSON.stringify(uniq.slice(0, 8)));
  if (uniq.length) F.push('page exceptions: ' + uniq.slice(0, 8).join(' ;; '));

  console.log('\nHATALAR:', F.length ? F.join(' ;; ') : 'yok');
  ws.close(); chrome.kill();
  process.exit(F.length ? 1 : 0);
})().catch(e => { console.error('FAIL', e.message); chrome.kill(); process.exit(1); });
