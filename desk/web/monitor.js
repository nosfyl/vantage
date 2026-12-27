/* vantage system monitor: the ship as one machine. nothing here is for show only:
   the core's inner ring is the last sixty answers, each arc is a desk (as wide as it has
   agents), each light an agent, each speck a peer, and an arc flares when the log names it */
'use strict';
VIEWS.monitor = root => {
  const TAU = Math.PI * 2, offs = [], still = matchMedia('(prefers-reduced-motion: reduce)'), moves = () => S.L.prefs.motion !== false && !still.matches;
  const panel = (area, name, side, ...kids) => h('section', { class: 'smp', style: { gridArea: area }, 'aria-label': name }, h('header', null, h('span', { class: 'lbl' }, name), side), ...kids);
  const t0 = Date.now(), el = c => h('span', { class: c });

  /* ---- what needs a look ---- */
  const stat = h('span', { class: 'sm-stat' }), dot = el('dot'), clock = h('span', { class: 'mono' }), whoami = h('b', null);
  const issues = v => [
    NET.authLost && ['bad', 'Session expired'], !NET.ok && !NET.authLost && ['bad', 'No answer'],
    ...S.desks.filter(d => d.blocked).map(d => ['warn', `%${d.desk} is blocked`]), ...S.desks.filter(d => d.zest === 'live' && d.agents.some(a => !a.live)).map(d => ['warn', `%${d.desk}: ${d.agents.filter(a => !a.live).map(a => a.name).join(', ')} stopped`]),
    v && !v.baseSync && ['warn', 'No kernel updates'], NET.ok && NET.lat > 800 && ['warn', 'Slow answers']].filter(Boolean);

  /* ---- signal ---- */
  const lat = h('span', { class: 'sm-num' }), trace = h('div', { class: 'sm-trace' }), range = h('div', { class: 'sm-foot mono' });
  const drawSignal = () => {
    const xs = NET.hist, n = 60, W = 300, H = 90, top = Math.max(60, ...xs) * 1.12, x = i => (n - xs.length + i) / (n - 1) * W, y = v => H - v / top * H, now = xs[xs.length - 1];
    add(clear(lat), NET.ok && now != null ? String(now) : '–', h('small', null, 'ms'));
    lat.classList.toggle('warn', now > 800); lat.classList.toggle('bad', !NET.ok);
    const line = xs.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
    trace.innerHTML = xs.length > 1 ? `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><polygon points="${x(0).toFixed(1)},${H} ${line} ${W},${H}"/><polyline points="${line}"/></svg><i style="top:${(y(now) / H * 100).toFixed(1)}%"></i>` : ''; // numbers only
    clear(range, xs.length ? [['low', Math.min(...xs)], ['avg', Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)], ['high', Math.max(...xs)]].map(([k, v]) => h('span', null, k + ' ', h('b', null, v))) : null);
  };

  /* ---- the chain of sponsors above us ---- */
  const chain = h('div', { class: 'sm-chain' }), life = h('span', { class: 'mono dim' }), RANKS = { 3: 'galaxy', 6: 'star', 13: 'planet' }, rank = p => RANKS[p.length - 1] || (p.length > 28 ? 'comet' : 'moon');
  let chainFor = '';
  const drawChain = v => {
    life.textContent = `life ${v.life} · rift ${v.rift}`;
    const key = v.chain.join() + SHUF.accent(); if (key === chainFor) return; chainFor = key;
    clear(chain, [...v.chain].reverse().map(p => { const pic = h('span', { class: 'sm-sig' }); bakeSigil(SHUF.accent(), p).then(u => { if (u) pic.style.backgroundImage = `url("${u}")`; else if (chainFor === key) chainFor = ''; }); return h('button', { class: p === v.ship ? 'me' : '', title: 'Copy ' + p, onclick: () => navigator.clipboard.writeText(p).then(() => toast('Copied', 'ok')) }, pic, h('span', { class: 'mono ell' }, shortShip(p)), h('span', { class: 'dim' }, rank(p))); }));
  };

  /* ---- kernel: its version counts down to zero, like a temperature ---- */
  const kel = h('span', { class: 'sm-num' }), cold = h('div', { class: 'sm-cold', title: 'Urbit’s kernel version counts down. At 0 it’s finished' }), print = h('button', { class: 'sm-print' }), kfoot = h('div', { class: 'sm-foot mono' });
  const drawKernel = v => {
    const k = +((v.kernel[v.kernel.length - 1] || '').match(/\d+/) || [0])[0];
    add(clear(kel), String(k || '–'), h('small', null, 'K')); kel.title = v.kernel.join(', ');
    clear(cold, h('i', { style: { left: clamp(k / 420 * 100, 0, 100) + '%' } }));
    const bits = [...(v.baseHash || '').replace(/^0v|\./g, '')].slice(-48).flatMap(c => { const n = parseInt(c, 32); return [16, 8, 4, 2, 1].map(b => n & b ? 1 : 0); }), cols = 40;
    print.title = '%base is ' + v.baseHash + '. Click to copy'; print.onclick = () => navigator.clipboard.writeText(v.baseHash).then(() => toast('Copied', 'ok'));
    print.innerHTML = `<svg viewBox="0 0 ${cols} ${Math.ceil(bits.length / cols)}" aria-hidden="true"><path d="${bits.map((b, i) => b ? `M${i % cols + .1} ${Math.floor(i / cols) + .1}h.8v.8h-.8z` : '').join('')}"/></svg>`;
    clear(kfoot, h('span', null, 'rev ', h('b', null, v.baseRev)), h('span', { class: 'ell ' + (v.baseSync ? '' : 'warn'), title: v.baseSync || '' }, v.baseSync ? 'from ' + v.baseSync : 'no update source'));
  };

  /* ---- the log ---- */
  const log = h('div', { class: 'sm-log flog' }), live = el('dot'); let lastLine = null, lastN = 0, begun = false;
  const drawLog = () => {
    live.className = 'dot ' + (FEED.live || CH.live ? 'ok' : 'warn');
    const l = FEED.lines[FEED.lines.length - 1];
    if (l && (l !== lastLine || l.n !== lastN)) { const from = FEED.lines.lastIndexOf(lastLine); if (begun) for (const w of new Set(FEED.lines.slice(l === lastLine ? -1 : from + 1).slice(-40).flatMap(x => x.text.match(/%[a-z][a-z0-9-]*/g) || []))) flare(w.slice(1)); lastLine = l; lastN = l.n; }
    begun = true;
    if (log.childElementCount && log.scrollHeight - log.scrollTop - log.clientHeight > 30) return; // reading back
    clear(log, FEED.lines.length ? FEED.lines.slice(-80).map(l => h('div', { class: 'fr ' + l.kind }, h('span', { class: 'x' }, l.text.trim(), l.n > 1 ? h('i', null, ' ×' + l.n) : null))) : h('div', { class: 'empty' }, 'Quiet'));
    log.scrollTop = log.scrollHeight;
  };

  /* ---- desks as modules ---- */
  const mods = h('div', { class: 'sm-mods' }), modn = h('span', { class: 'mono dim' }), tiles = {}; let modsFor = '';
  const order = () => [...S.desks].sort((a, b) => (b.blocked - a.blocked) || ((b.zest === 'live') - (a.zest === 'live')) || a.desk.localeCompare(b.desk));
  const mood = d => d.blocked ? 'warn' : d.zest !== 'live' ? 'off' : d.agents.some(a => !a.live) ? 'warn' : '';
  const drawMods = () => {
    const key = JSON.stringify(S.desks.map(d => [d.desk, d.zest, d.blocked, d.paused, srcText(d), d.agents])); if (key === modsFor) return; modsFor = key;
    const at = mods.scrollTop; for (const k in tiles) delete tiles[k];
    clear(mods, order().map(d => tiles[d.desk] = h('button', { class: 'sm-mod ' + mood(d), title: [`%${d.desk}`, d.blocked ? 'blocked on a kernel update' : d.zest === 'live' ? 'running' : 'suspended', srcText(d)].join(' · '), onclick: () => inspect(d.desk), onpointerenter: () => { hot = d.desk; caption(); wake(); }, onpointerleave: () => { hot = ''; caption(); wake(); } },
      appIcon(d.desk, 'sm'), h('span', { class: 'mono ell' }, d.desk), h('span', { class: 'leds' }, d.agents.slice(0, 14).map(a => h('i', { class: d.zest === 'live' && a.live ? 'on' : '', title: a.name }))), h('span', { class: 'src ell' }, d.zest !== 'live' ? 'suspended' : srcText(d)))));
    mods.scrollTop = at;
  };

  /* ---- the core ---- */
  const cv = h('canvas', { role: 'img', 'aria-label': 'Your ship, its desks and its agents' }), g = cv.getContext('2d'), cap = h('div', { class: 'sm-cap mono' }), box = h('div', { class: 'sm-core' }, cv);
  const corner = (c, l) => { const n = h('b', null), s = h('small', null); box.append(h('div', { class: 'sm-c ' + c }, h('span', { class: 'lbl' }, l), h('div', null, n, s))); return (a, b) => { n.textContent = a; s.textContent = b ? ' / ' + b : ''; }; };
  const cPeers = corner('tl', 'Peers'), cPaths = corner('tr', 'Routes'), cDesks = corner('bl', 'Desks'), cAgents = corner('br', 'Agents'); box.append(cap);
  let W = 0, H = 0, arcs = [], hot = '', beat = -1e9, sig = null, sigFor = '', raf = 0, nap = 0, last = 0, ink = {}, inkAt = -1e9; const flares = {}, dust = [];
  const flare = name => { const d = S.desks.find(x => x.desk === name || x.agents.some(a => a.name === name)); if (!d || d.zest !== 'live') return; flares[d.desk] = performance.now(); const t = tiles[d.desk]; if (t && moves()) { t.classList.remove('hot'); void t.offsetWidth; t.classList.add('hot'); } wake(); };
  const caption = () => { const d = S.byDesk[hot]; cap.textContent = d ? `%${d.desk} · ${d.blocked ? 'blocked' : d.zest === 'live' ? `${d.agents.length} agent${d.agents.length === 1 ? '' : 's'}` : 'suspended'}` : ''; };
  const plan = () => { // where each desk's arc is, from the top, clockwise
    const ds = order(), sum = ds.reduce((n, d) => n + d.agents.length + 1.2, 0) || 1, gap = Math.min(.035, 1.2 / Math.max(1, ds.length)); let a = -TAU / 4;
    arcs = ds.map(d => { const w = (d.agents.length + 1.2) / sum * TAU, r = { d, a: a + gap / 2, b: a + w - gap / 2 }; a += w; return r; });
    const n = Math.min(900, S.vitals ? S.vitals.peers : 0); while (dust.length < n) { const i = dust.length, f = x => { const s = Math.sin(x * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); }; dust.push([i * 2.39996, .82 + f(i) * .17, .25 + f(i + .5) * .75, f(i + .25) * TAU]); } dust.length = n;
  };
  const colours = t => { if (t - inkAt < 800) return; inkAt = t; const c = getComputedStyle(document.documentElement), v = k => c.getPropertyValue(k).trim(), rgb = x => { const m = /^#([\da-f]{6})$/i.exec(x); return m ? hexRgb(x).join(',') : (x.match(/[\d.]+/g) || [139, 233, 253]).slice(0, 3).join(','); }; ink = { a: rgb(v('--acc')), b: rgb(v('--violet')), w: rgb(v('--warn')), t: rgb(v('--text')), light: S.L.prefs.light }; };
  function paint(t) {
    colours(t); const go = moves(), dpr = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.translate(W / 2, H / 2);
    const u = Math.min(W, H) / 2 - 4, s = go ? t / 1000 : 0, c = (k, a) => `rgba(${ink[k]},${clamp(a, 0, 1)})`, ring = (r, a, b, w, col) => { g.beginPath(); g.arc(0, 0, r * u, a, b); g.lineWidth = Math.max(.6, w * u); g.strokeStyle = col; g.stroke(); };
    const glow = g.createRadialGradient(0, 0, u * .2, 0, 0, u); glow.addColorStop(0, c('a', ink.light ? .14 : .2)); glow.addColorStop(.6, c('a', .04)); glow.addColorStop(1, c('a', 0)); g.fillStyle = glow; g.beginPath(); g.arc(0, 0, u, 0, TAU); g.fill();
    // peers
    for (const [a, r, m, p] of dust) { const x = a + s * .006, k = (.25 + .55 * m) * (go ? .7 + .3 * Math.sin(s * .8 + p) : .85); g.fillStyle = c(m > .85 ? 'b' : 'a', k); const z = .7 + m * .9; g.fillRect(Math.cos(x) * r * u - z / 2, Math.sin(x) * r * u - z / 2, z, z); }
    // a turning scale
    g.save(); g.rotate(s * .03); g.beginPath(); for (let i = 0; i < 120; i++) { const a = i / 120 * TAU, r = u * (i % 10 ? .775 : .76); g.moveTo(Math.cos(a) * r, Math.sin(a) * r); g.lineTo(Math.cos(a) * u * .79, Math.sin(a) * u * .79); } g.lineWidth = 1; g.strokeStyle = c('a', .3); g.stroke(); g.restore();
    g.save(); g.rotate(-s * .12); for (let i = 0; i < 3; i++) ring(.525, i * TAU / 3, i * TAU / 3 + .9, .006, c('b', .7)); g.restore();
    // desks and their agents
    for (const { d, a, b } of arcs) {
      const on = d.zest === 'live', col = mood(d) === 'warn' ? 'w' : 'a', f = clamp(1 - (t - (flares[d.desk] || -1e9)) / 1600, 0, 1), h1 = hot === d.desk;
      if (f || h1) { const k = Math.max(f, h1 ? .5 : 0), q = g.createRadialGradient(0, 0, u * .3, 0, 0, u * .72); q.addColorStop(0, c(col, 0)); q.addColorStop(1, c(col, .34 * k)); g.fillStyle = q; g.beginPath(); g.arc(0, 0, u * .72, a, b); g.arc(0, 0, u * .3, b, a, true); g.fill(); }
      if (on) ring(.61, a, b, .1, c(col, .07 + .2 * f)); ring(.61, a, b, on ? .042 : .008, c(col, on ? h1 || f ? 1 : .72 : .35));
      const n = d.agents.length; d.agents.forEach((x, i) => { const m = a + (b - a) * (i + .5) / n, X = Math.cos(m) * u * .7, Y = Math.sin(m) * u * .7, up = on && x.live; g.beginPath(); g.arc(X, Y, Math.max(1.2, u * .0095), 0, TAU); if (up) { g.fillStyle = c(f ? 't' : col, .95); g.fill(); } else { g.lineWidth = 1; g.strokeStyle = c(on ? 'w' : 'a', .6); g.stroke(); } });
      if (on && d.sync && go) { const m = a + (b - a) * (((s * .25 + a) % 1 + 1) % 1); ring(.61, m, Math.min(b, m + .03), .042, c('t', .6)); } // kept up to date by another ship
    }
    // the last sixty answers, the newest at the top
    const xs = NET.hist, top = Math.max(120, ...xs); g.lineCap = 'round';
    for (let i = 0; i < 60; i++) { const v = xs[xs.length - 1 - i], a = -TAU / 4 - i / 60 * TAU, r = .385, l = v == null ? .004 : .015 + .085 * Math.sqrt(v / top), x = Math.cos(a), y = Math.sin(a); g.beginPath(); g.moveTo(x * r * u, y * r * u); g.lineTo(x * (r + l) * u, y * (r + l) * u); g.lineWidth = Math.max(1, u * .013); g.strokeStyle = v == null ? c('a', .2) : c(v > 800 ? 'w' : i ? 'a' : 't', i ? .95 - i / 60 * .65 : 1); g.stroke(); } g.lineCap = 'butt';
    // an answer just came: it goes out through everything
    const k = (t - beat) / 1500; if (go && k < 1) ring(.34 + k * .64, 0, TAU, .004 + .02 * (1 - k), c('a', .5 * (1 - k) ** 2));
    // us
    const pulse = go ? .5 + .5 * Math.exp(-Math.max(0, t - beat) / 700) : .7; for (const [r, w, a] of [[.335, .05, .1], [.33, .02, .25], [.325, .008, .95]]) ring(r, 0, TAU, w, c('a', a * (.55 + .45 * pulse)));
    if (sig) { g.save(); g.beginPath(); g.arc(0, 0, u * .3, 0, TAU); g.clip(); g.drawImage(sig, -u * .3, -u * .3, u * .6, u * .6); g.restore(); }
  }
  function frame(t) { raf = 0; const seen = !document.hidden && cv.offsetParent && W; if (seen && (t - last > 30 || !moves())) { last = t; paint(t); } if (moves()) { if (seen) raf = requestAnimationFrame(frame); else nap = setTimeout(wake, 700); } }
  function wake() { clearTimeout(nap); if (!raf) raf = requestAnimationFrame(frame); }
  const drawSig = v => { const k = v.ship + SHUF.accent(); if (k === sigFor) return; sigFor = k; bakeSigil(SHUF.accent(), v.ship).then(u => { if (sigFor !== k) return; if (!u) return void (sigFor = ''); // not loaded yet: again with the next answer
    const i = new Image(); i.onload = () => { sig = i; wake(); }; i.src = u; }); };
  const under = e => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left - W / 2, y = e.clientY - r.top - H / 2, d = Math.hypot(x, y) / (Math.min(W, H) / 2 - 4); if (d < .5 || d > .76) return ''; let a = Math.atan2(y, x); if (a < -TAU / 4) a += TAU; const hit = arcs.find(q => a >= q.a - .02 && a <= q.b + .02); return hit ? hit.d.desk : ''; };
  const point = n => { if (n === hot) return; if (tiles[hot]) tiles[hot].classList.remove('over'); hot = n; if (tiles[n]) tiles[n].classList.add('over'); cv.style.cursor = n ? 'pointer' : ''; caption(); wake(); };
  cv.addEventListener('pointermove', e => point(under(e))); cv.addEventListener('pointerleave', () => point('')); cv.addEventListener('click', e => { const n = under(e); if (n) inspect(n); });

  /* ---- all of it ---- */
  const wait = busy(), all = h('div', { class: 'scroll smon' }, h('div', { class: 'smg' },
    h('div', { class: 'sm-top', style: { gridArea: 'top' } }, dot, stat, h('span', { class: 'grow' }), whoami, clock),
    panel('sig', 'Signal', lat, trace, range), h('section', { class: 'smp core', style: { gridArea: 'core' }, 'aria-label': 'Core' }, box), panel('up', 'Uplink', life, chain),
    h('section', { class: 'smp', style: { gridArea: 'mem' }, 'aria-label': 'Memory' }, memoryPanel()), panel('ker', 'Kernel', kel, cold, print, kfoot),
    panel('mod', 'Modules', modn, mods), panel('log', 'Log', h('button', { class: 'wb', title: 'Terminal', onclick: () => openSys('terminal') }, icon('term')), log)));
  $('header', log.parentNode).insertBefore(live, $('header', log.parentNode).lastChild);
  const pane = h('div', { class: 'pane' }, wait); root.append(pane);
  let v0 = 0, vAt = 0;
  const tick = () => { if (!v0) return; const up = Math.floor((Date.now() - t0) / 1000); clock.textContent = fmtTime(new Date(v0 * 1000 + Date.now() - vAt), undefined, true, S.L.prefs.h24); clock.title = `Ship time. Watching for ${Math.floor(up / 60)}m ${pad2(up % 60)}s`; };
  const draw = () => {
    const v = S.vitals; if (!v) return; if (wait.isConnected) { pane.replaceChildren(all); ro.observe(box); }
    if (v.now !== v0) { v0 = v.now; vAt = Date.now(); beat = performance.now(); }
    const is = issues(v), worst = is.some(x => x[0] === 'bad') ? 'bad' : is.length ? 'warn' : 'ok'; dot.className = 'dot ' + worst; stat.className = 'sm-stat ' + (worst === 'ok' ? '' : worst);
    stat.textContent = is.length ? is.slice(0, 3).map(x => x[1]).join(' · ') + (is.length > 3 ? ` · ${is.length - 3} more` : '') : 'All systems nominal'; stat.title = is.map(x => x[1]).join('\n'); whoami.textContent = shortShip(v.ship);
    cPeers(v.peers.toLocaleString()); cPaths(v.bindings); cDesks(v.desksLive, v.desks); cAgents(v.agentsLive, v.agents); modn.textContent = v.desksSyncing ? v.desksSyncing + ' kept up to date' : '';
    drawSignal(); drawChain(v); drawKernel(v); drawMods(); plan(); drawSig(v); caption(); tick(); wake();
  };
  const ro = new ResizeObserver(() => { W = box.clientWidth; H = box.clientHeight; wake(); });
  offs.push(on('vitals', draw), on('desks', draw), on('wall', () => { inkAt = -1e9; draw(); }), on('feed', drawLog));
  draw(); drawLog(); if (!S.vitals) loadVitals(); const poll = setInterval(() => { if (!document.hidden) loadVitals(); }, 5000), sec = setInterval(tick, 1000);
  return () => { clearInterval(poll); clearInterval(sec); clearTimeout(nap); cancelAnimationFrame(raf); raf = 1; ro.disconnect(); offs.forEach(f => f()); };
};
