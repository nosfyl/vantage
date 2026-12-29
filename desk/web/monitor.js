/* vantage system monitor: neofetch for your ship (its picture is also a wallpaper). the picture is live: its inner ring is the
   last sixty answers, each arc is a desk (as wide as it has agents), each light an agent, each
   speck a peer, and an arc flares when the log names it. beside it, the ship in numbers, and
   what changed since you last looked, or since a day, week or month ago. under them: the
   signal, the ships above us, the kernel and memory */
'use strict';
/* a snapshot a day, a month of them, in this browser: saving them on the ship would grow its
   event log for good. .look is how things were when this window was last closed */
const SNAPS_DAY = 864e5;
const MON = {
  load() { try { const x = JSON.parse(localStorage.getItem('vantage-monitor')); if (x && Array.isArray(x.days)) return x; } catch { } return { days: [], look: null, base: null }; },
  save(x) { try { localStorage.setItem('vantage-monitor', JSON.stringify(x)); } catch { } },
  now() {
    const v = S.vitals; if (!v || !S.desks.length) return null;
    return { at: Date.now(), kernel: v.kernel.join(', '), rev: v.baseRev, base: v.baseHash, life: v.life, rift: v.rift, sponsor: v.sponsor, peers: v.peers, routes: v.bindings, live: v.desksLive, agents: v.agentsLive, mem: memTotal(MEM.rep), desks: Object.fromEntries(S.desks.map(d => [d.desk, [(d.hash || '').slice(-9), d.zest === 'live' ? 1 : 0]])) };
  },
  async daily() {
    const x = MON.load(), last = x.days[x.days.length - 1]; if (last && Date.now() - last.at < SNAPS_DAY * .9) return;
    if (!MEM.rep) await loadMem().catch(() => { });
    const n = MON.now(); if (!n) return;
    const y = MON.load(), z = y.days[y.days.length - 1]; if (z && n.at - z.at < SNAPS_DAY * .9) return; // the other caller got there first
    y.days = [...y.days, n].slice(-32); MON.save(y);
  },
  /* the newest snapshot that's at least that old, or the oldest there is */
  back(ms) { const { days } = MON.load(), t = Date.now() - ms * .95; return days.findLast(d => d.at <= t) || days[0] || null; },
};
on('desks', () => MON.daily()); on('vitals', () => MON.daily());

/* ================= the ship, drawn =================
   for the monitor (small) and, with o.wall, behind the desktop. o.moves() says whether anything
   may move; when it may not, it draws once each time something changes */
const TAU = Math.PI * 2;
const deskOrder = () => [...S.desks].sort((a, b) => (b.blocked - a.blocked) || ((b.zest === 'live') - (a.zest === 'live')) || a.desk.localeCompare(b.desk));
const mood = d => d.blocked ? 'warn' : d.zest !== 'live' ? 'off' : d.agents.some(a => !a.live) ? 'warn' : '';
function shipCore(cv, o) {
  let zoom = 1, W = 0, H = 0, arcs = [], hot = '', beat = -1e9, v0 = 0, sig = null, sigFor = '', raf = 0, nap = 0, last = 0, ink = {}, inkAt = -1e9, dead = false, mx = 0, my = 0, tx = 0, ty = 0;
  const g = cv.getContext('2d'), flares = {}, dust = [], sparks = [], above = {}, moves = o.moves;
  const flare = name => { const d = S.desks.find(x => x.desk === name || x.agents.some(a => a.name === name)); if (!d || d.zest !== 'live') return; const t = performance.now(); if (o.wall && moves() && t - (flares[d.desk] || -1e9) > 400) { const q = arcs.find(x => x.d === d || x.d.desk === d.desk); if (q) for (let i = 0; i < 14; i++) sparks.push([q.a + (q.b - q.a) * Math.random(), t, .5 + Math.random(), Math.random() - .5]); if (sparks.length > 200) sparks.splice(0, sparks.length - 200); } flares[d.desk] = t; wake(); };
  const says = () => { const d = S.byDesk[hot]; return d ? `%${d.desk} · ${d.blocked ? 'blocked' : d.zest === 'live' ? `${d.agents.length} agent${d.agents.length === 1 ? '' : 's'}` : 'suspended'}` : ''; };
  const plan = () => { // where each desk's arc is, from the top, clockwise
    const ds = deskOrder(), sum = ds.reduce((n, d) => n + d.agents.length + 1.2, 0) || 1, gap = Math.min(.035, 1.2 / Math.max(1, ds.length)); let a = -TAU / 4;
    arcs = ds.map(d => { const w = (d.agents.length + 1.2) / sum * TAU, r = { d, a: a + gap / 2, b: a + w - gap / 2 }; a += w; return r; });
    const n = Math.min(o.wall ? 1500 : 900, S.vitals ? S.vitals.peers : 0); while (dust.length < n) { const i = dust.length, f = x => { const s = Math.sin(x * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); }; dust.push([i * 2.39996, o.wall ? f(i) : .82 + f(i) * .17, .25 + f(i + .5) * .75, f(i + .25) * TAU]); } dust.length = n;
  };
  const colours = t => { if (t - inkAt < 800) return; inkAt = t; const c = getComputedStyle(document.documentElement), v = k => c.getPropertyValue(k).trim(), rgb = x => { const m = /^#([\da-f]{6})$/i.exec(x); return m ? hexRgb(x).join(',') : (x.match(/[\d.]+/g) || [139, 233, 253]).slice(0, 3).join(','); }; ink = { a: rgb(v('--acc')), b: rgb(v('--violet')), w: rgb(v('--warn')), t: rgb(v('--text')), light: S.L.prefs.light }; };
  const reach = () => o.wall ? Math.min(Math.min(W, H) * .31, Math.max(W, H) * .23) : Math.min(W, H) / 2 - 4;
  /* ---- only behind the desktop: the peers fill the sky, the ships above us go round, a desk
     you point at has its name, and an answer runs all the way out ---- */
  const behind = (t, s, u, go, c, ring) => {
    const far = Math.hypot(W, H) / 2 / u, age = (t - beat) / 2600, wave = go && age < 1 ? .4 + age * far * 1.1 : -9, sway = go ? 1 : 0;
    g.save(); g.translate(mx * 22 * sway, my * 22 * sway);
    for (const [a, f, m, p] of dust) { // two arms, thinning outwards
      const r = 1.12 + (far + .1 - 1.12) * f ** .8, x = (p < Math.PI ? 0 : Math.PI) + Math.log(r) * 2.1 + Math.sin(a) * (.35 + .75 * (a % 1)) + s * .012 / r ** .5, hit = Math.max(0, 1 - Math.abs(r - wave) * 5);
      const k = (.22 + .7 * m * (1.15 - f)) * (go ? .7 + .3 * Math.sin(s * .8 + p) : .85) + hit * .55, z = 1 + m * 1.5 + hit * 1.2;
      g.fillStyle = c(m > .8 ? 'b' : hit > .4 ? 't' : 'a', k); g.fillRect(Math.cos(x) * r * u - z / 2, Math.sin(x) * r * u - z / 2, z, z);
    }
    g.restore();
    if (go && age < 1) ring(wave, 0, TAU, .004 + .012 * (1 - age), c('a', .3 * (1 - age) ** 2));
    // the ships above us, on their orbits: a pulse runs down the line with every answer
    const up = (S.vitals ? S.vitals.chain : []).slice(1).filter((p, i, a) => p !== S.vitals.ship && a.indexOf(p) === i).slice(0, 3); let px = 0, py = 0, pr = .345;
    g.save(); g.translate(mx * 10 * sway, my * 10 * sway); g.font = `${Math.max(9, u * .034).toFixed(1)}px ${o.font}`; g.textBaseline = 'middle'; g.textAlign = 'left';
    up.forEach((p, i) => {
      const r = 1.24 + i * .2, a = -.62 - i * 1.15 + s * (.016 - i * .005), x = Math.cos(a) * r * u, y = Math.sin(a) * r * u, w = (.05 + i * .012) * u, d = Math.hypot(x - px, y - py), ex = (x - px) / d, ey = (y - py) / d, x0 = px + ex * pr * u, y0 = py + ey * pr * u, x1 = x - ex * w * 1.35, y1 = y - ey * w * 1.35;
      ring(r, 0, TAU, .002, c('a', .2)); ring(r, a - .9, a - .07, .005, c('b', .45));
      g.beginPath(); g.setLineDash([2, 5]); g.moveTo(x0, y0); g.lineTo(x1, y1); g.lineWidth = 1; g.strokeStyle = c('a', .4); g.stroke(); g.setLineDash([]);
      const k = (t - beat) / 1400 - (up.length - 1 - i) * .5; if (go && k > 0 && k < 1) { g.beginPath(); g.arc(x1 + (x0 - x1) * k, y1 + (y0 - y1) * k, Math.max(1.6, u * .009), 0, TAU); g.fillStyle = c('t', 1 - k * .4); g.fill(); }
      g.beginPath(); g.arc(x, y, w * 1.25, 0, TAU); g.fillStyle = c('a', .1); g.fill(); const pic = star(p);
      if (pic) { g.save(); g.beginPath(); g.arc(x, y, w, 0, TAU); g.clip(); g.drawImage(pic, x - w, y - w, w * 2, w * 2); g.restore(); }
      g.beginPath(); g.arc(x, y, w, 0, TAU); g.lineWidth = Math.max(1, u * .005); g.strokeStyle = c('a', .85); g.stroke();
      if (!inMobile()) g.fillStyle = c('a', .7), g.fillText(shortShip(p), x + w * 1.6, y); px = x; py = y; pr = w * 1.35 / u;
    });
    g.restore();
  };
  const front = (t, s, u, go, c) => {
    // a desk's name, like a spoke, only while it's pointed at: a screenshot shouldn't list what's installed
    const size = clamp(u * .036, 8, 15), at = hot && !inMobile() && arcs.find(q => q.d.desk === hot); g.font = `${size.toFixed(1)}px ${o.font}`; g.textBaseline = 'middle';
    if (at && at.d.zest === 'live') { const m = (at.a + at.b) / 2, flip = Math.cos(m) < 0; g.save(); g.rotate(flip ? m + Math.PI : m); g.textAlign = flip ? 'right' : 'left'; g.fillStyle = c(mood(at.d) === 'warn' ? 'w' : 't', 1); g.fillText(hot, (flip ? -1 : 1) * u * .825, 0); g.restore(); }
    // the log named it: sparks fly off
    for (let i = sparks.length - 1; i >= 0; i--) { const [a, t1, v, w] = sparks[i], k = (t - t1) / (1500 * v + 500); if (k >= 1) { sparks.splice(i, 1); continue; } const r = .64 + v * .75 * (1 - (1 - k) ** 2), x = a + w * .25 * k, l = .05 * (1 - k); g.beginPath(); g.moveTo(Math.cos(x) * r * u, Math.sin(x) * r * u); g.lineTo(Math.cos(x) * (r + l) * u, Math.sin(x) * (r + l) * u); g.lineWidth = Math.max(1, u * .006); g.strokeStyle = c(i % 3 ? 'a' : 't', (1 - k) ** 1.5); g.stroke(); }
    if (hot) { g.font = `${(size * 1.15).toFixed(1)}px ${o.font}`; g.textAlign = 'center'; g.fillStyle = c('t', .95); g.fillText(says(), 0, Math.min(u * 1.16, H / 2 - 14)); }
  };
  const star = p => { const k = p + SHUF.accent(), x = above[p]; if (x && (x.k === k || x.wait)) return x.pic; const y = above[p] = { k, wait: true, pic: x && x.pic }; bakeSigil(SHUF.accent(), p).then(u => { if (!u) return void setTimeout(() => { y.wait = false; y.k = ''; wake(); }, 3000); const i = new Image(); i.onload = () => { y.pic = i; y.wait = false; wake(); }; i.src = u; }, () => { }); return y.pic; };
  function paint(t) {
    colours(t); mx += (tx - mx) * .06; my += (ty - my) * .06; const go = moves(), dpr = Math.min(o.wall ? 1.5 : 3, (devicePixelRatio || 1) * zoom); if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H); g.translate(W / 2 + (o.wall && go ? mx * 5 : 0), H / 2 + (o.wall && go ? my * 5 : 0));
    const u = reach(), s = go ? t / 1000 : 0, c = (k, a) => `rgba(${ink[k]},${clamp(a, 0, 1)})`, ring = (r, a, b, w, col) => { g.beginPath(); g.arc(0, 0, r * u, a, b); g.lineWidth = Math.max(.6, w * u); g.strokeStyle = col; g.stroke(); };
    const glow = g.createRadialGradient(0, 0, u * .2, 0, 0, u); glow.addColorStop(0, c('a', ink.light ? .14 : .2)); glow.addColorStop(.6, c('a', .04)); glow.addColorStop(1, c('a', 0)); g.fillStyle = glow; g.beginPath(); g.arc(0, 0, u, 0, TAU); g.fill();
    if (o.wall) behind(t, s, u, go, c, ring); else for (const [a, r, m, p] of dust) { // peers
      const x = a + s * .006, k = (.25 + .55 * m) * (go ? .7 + .3 * Math.sin(s * .8 + p) : .85); g.fillStyle = c(m > .85 ? 'b' : 'a', k); const z = .7 + m * .9; g.fillRect(Math.cos(x) * r * u - z / 2, Math.sin(x) * r * u - z / 2, z, z); }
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
    const k = (t - beat) / 1500; if (!o.wall && go && k < 1) ring(.34 + k * .64, 0, TAU, .004 + .02 * (1 - k), c('a', .5 * (1 - k) ** 2));
    if (o.wall) front(t, s, u, go, c);
    // us
    const pulse = go ? .5 + .5 * Math.exp(-Math.max(0, t - beat) / 700) : .7; for (const [r, w, a] of [[.335, .05, .1], [.33, .02, .25], [.325, .008, .95]]) ring(r, 0, TAU, w, c('a', a * (.55 + .45 * pulse)));
    if (sig) { g.save(); g.beginPath(); g.arc(0, 0, u * .3, 0, TAU); g.clip(); g.drawImage(sig, -u * .3, -u * .3, u * .6, u * .6); g.restore(); }
  }
  function frame(t) { raf = 0; const seen = !document.hidden && cv.offsetParent && W; if (dead) return; const due = t - last > (o.wall ? 38 : 30); if (seen && (due || !moves())) { last = t; paint(t); } if (moves()) { if (seen && !due) raf = requestAnimationFrame(frame); else nap = setTimeout(wake, seen ? o.wall ? 36 : 18 : 700); } } // between two drawings it sleeps
  function wake() { clearTimeout(nap); if (!raf && !dead) raf = requestAnimationFrame(frame); }
  const drawSig = v => { const k = v.ship + SHUF.accent(); if (k === sigFor) return; sigFor = k; bakeSigil(SHUF.accent(), v.ship).then(u => { if (sigFor !== k) return; if (!u) return void (sigFor = ''); // not loaded yet: again with the next answer
    const i = new Image(); i.onload = () => { sig = i; wake(); }; i.src = u; }); };
  const under = e => { const r = cv.getBoundingClientRect(), q = W / (r.width || 1), x = (e.clientX - r.left) * q - W / 2, y = (e.clientY - r.top) * q - H / 2, d = Math.hypot(x, y) / reach(); if (d < .5 || d > .76) return ''; let a = Math.atan2(y, x); if (a < -TAU / 4) a += TAU; const hit = arcs.find(q => a >= q.a - .02 && a <= q.b + .02); return hit ? hit.d.desk : ''; };
  /* the log names a desk: its arc flares */
  let lastLine = null, lastN = 0, begun = false;
  const heard = () => {
    const l = FEED.lines[FEED.lines.length - 1];
    if (l && (l !== lastLine || l.n !== lastN)) { const from = FEED.lines.lastIndexOf(lastLine); if (begun) for (const w of new Set(FEED.lines.slice(l === lastLine ? -1 : from + 1).slice(-40).filter(x => !x.old).flatMap(x => x.text.match(/%[a-z][a-z0-9-]*/g) || []))) flare(w.slice(1)); lastLine = l; lastN = l.n; }
    begun = true;
  };
  heard(); const off = on('feed', heard);
  return {
    update() { const v = S.vitals; if (!v) return; if (v.now !== v0) { v0 = v.now; beat = performance.now(); } inkAt = -1e9; plan(); drawSig(v); wake(); },
    size(w, hh, z = 1) { W = w; H = hh; zoom = z; wake(); }, look(x, y) { tx = x; ty = y; }, point(n) { hot = n; wake(); }, hot: () => hot, under, says, wake,
    stop() { dead = true; off(); clearTimeout(nap); cancelAnimationFrame(raf); },
  };
}

/* the same, as a wallpaper: look at a desk to light it up, double-click to open it */
const SHIPWALL = (() => {
  let cv = null, core = null, offs = [], anim = true;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const bare = e => e.target instanceof Element && !!e.target.closest('#work') && !e.target.closest('.win, .wdg, .feed, button, .lt');
  const over = e => { if (!core || e.pointerType === 'touch') return; core.look(e.clientX / innerWidth * 2 - 1, e.clientY / innerHeight * 2 - 1); const n = bare(e) ? core.under(e) : ''; if (n !== core.hot()) core.point(n); };
  const gone = () => { if (core && core.hot()) core.point(''); }; // the pointer left the page
  const open = e => { const n = core && bare(e) && core.under(e); if (n) { e.preventDefault(); inspect(n); } };
  function stop() { if (!core) return; core.stop(); offs.forEach(f => f()); offs = []; cv.remove(); cv = core = null; }
  return {
    run(yes, motion) {
      anim = motion; if (!yes) return stop();
      const p = S.L.prefs, fade = String(+((1 - clamp(p.shipDim === undefined ? 15 : +p.shipDim, 0, 90) / 100) * (inMobile() ? .55 : 1)).toFixed(3));
      if (core) { cv.style.opacity = fade; core.update(); return; }
      cv = h('canvas', { class: 'shipw', 'aria-hidden': 'true', style: { opacity: fade } }); $('#wall').prepend(cv);
      core = shipCore(cv, { wall: true, moves: () => anim && !still.matches, font: getComputedStyle(document.documentElement).getPropertyValue('--mono') || 'monospace' });
      const me = core, ro = new ResizeObserver(() => me.size(cv ? cv.clientWidth : 0, cv ? cv.clientHeight : 0)); ro.observe(cv);
      addEventListener('pointermove', over, { passive: true }); addEventListener('dblclick', open); document.documentElement.addEventListener('pointerleave', gone); addEventListener('blur', gone);
      offs = [on('vitals', () => me.update()), on('desks', () => me.update()), on('wall', () => me.update()), () => ro.disconnect(), () => removeEventListener('pointermove', over), () => removeEventListener('dblclick', open), () => document.documentElement.removeEventListener('pointerleave', gone), () => removeEventListener('blur', gone)];
      core.size(cv.clientWidth, cv.clientHeight); core.update();
    },
  };
})();
if (S.L) paintWall(); // the desktop was up first
setTimeout(() => { if (!MEM.rep) loadMem().catch(() => { }); }, 9000); // the last report, for the header's warning

VIEWS.monitor = root => {
  const offs = [], still = matchMedia('(prefers-reduced-motion: reduce)'), moves = () => S.L.prefs.motion !== false && !still.matches;
  const issues = v => [
    NET.authLost && ['bad', 'Session expired'], !NET.ok && !NET.authLost && ['bad', 'No answer'],
    ...S.desks.filter(d => d.blocked).map(d => ['warn', `%${d.desk} is blocked`]), ...S.desks.filter(d => d.zest === 'live' && d.agents.some(a => !a.live)).map(d => ['warn', `%${d.desk}: ${d.agents.filter(a => !a.live).map(a => a.name).join(', ')} stopped`]),
    v && !v.baseSync && ['warn', 'No kernel updates'], NET.ok && NET.lat > 800 && ['warn', 'Slow answers']].filter(Boolean);

  /* ---- since when ---- */
  const SINCE = [['look', 'Last look'], ['1', 'Day'], ['7', 'Week'], ['30', 'Month']];
  let since = localStorage.getItem('vantage-monitor-since') || 'look', base = null, looked = 0;
  const begin = () => { // looking again within ten minutes is still the same look
    const x = MON.load(), n = MON.now(); if (!n) return;
    if (!x.base || !x.look || n.at - x.look.at > 6e5) x.base = x.look || n;
    x.look = n; looked = n.at; MON.save(x); base = x.base;
  };
  const leave = () => { const n = MON.now(); if (!n || !base) return; const x = MON.load(); x.look = n; looked = n.at; MON.save(x); };
  const then = () => since === 'look' ? base : MON.back(+since * SNAPS_DAY) || base;
  const changes = (a, b) => { // desks, a then b
    const out = [];
    for (const d in b.desks) { const o = a.desks[d], n = b.desks[d]; if (!o) out.push(['new', d]); else { if (o[0] !== n[0]) out.push(['updated', d]); if (o[1] !== n[1]) out.push([n[1] ? 'started' : 'stopped', d]); } }
    for (const d in a.desks) if (!b.desks[d]) out.push(['removed', d]);
    const k = ['new', 'removed', 'stopped', 'started', 'updated']; return out.sort((x, y) => k.indexOf(x[0]) - k.indexOf(y[0]) || x[1].localeCompare(y[1]));
  };

  /* ---- the numbers ---- */
  const info = h('div', { class: 'nf' }), what = h('div', { class: 'nfch' }), ttl = h('div', { class: 'nft' }), nfw = h('section', { class: 'nfw', 'aria-label': 'Changes' }); let text = '', showCh = localStorage.getItem('vantage-monitor-changes') !== 'off';
  const pick = h('button', { class: 'nfp', 'aria-haspopup': 'menu', onclick: () => popUnder(pick, h('div', { class: 'pop menu' }, SINCE.map(([k, l]) => h('button', { class: 'mi', 'aria-pressed': String(k === since), onclick: () => { closePop(); since = k; localStorage.setItem('vantage-monitor-since', k); draw(); } }, k === since ? icon('check') : h('span', { class: 'ico' }), l)))) });
  const flip = h('button', { class: 'wb', onclick: () => { showCh = !showCh; localStorage.setItem('vantage-monitor-changes', showCh ? 'on' : 'off'); showChanges(); } }, icon('past'));
  const showChanges = () => { nfw.hidden = !showCh; top.classList.toggle('noch', !showCh); flip.title = showCh ? 'Hide changes' : 'Show changes'; flip.classList.toggle('on', showCh); flip.setAttribute('aria-pressed', String(showCh)); };
  const delta = (a, b, f = x => x.toLocaleString(), cls = '') => a == null || b == null || a === b ? null : h('span', { class: 'nfd ' + (b > a ? cls || 'up' : 'down') }, (b > a ? '+' : '−') + f(Math.abs(b - a)));
  const was = (a, b) => a == null || a === b ? null : h('span', { class: 'nfd up', title: 'was ' + a }, 'was ' + a);
  const drawInfo = v => {
    const n = MON.now(), o = then() || n, is = issues(v), worst = is.some(x => x[0] === 'bad') ? 'bad' : is.length ? 'warn' : 'ok', xs = NET.hist, k = +((v.kernel[v.kernel.length - 1] || '').match(/\d+/) || [0])[0];
    if (!n) return;
    const me = S.byDesk.vantage, ver = me && me.docket && me.docket.version, tot = memTotal(MEM.rep), loom = tot != null && memSum(MEM.rep, 'loom');
    const inPanel = new Set(['Kernel', 'Base', 'Sponsor', 'Memory', 'Latency']); // these have a panel of their own; copying takes them all
    const rows = [
      ['Status', is.length ? is.slice(0, 2).map(x => x[1]).join(' · ') + (is.length > 2 ? ` · ${is.length - 2} more` : '') : 'All good', null, worst === 'ok' ? '' : worst, is.map(x => x[1]).join('\n')],
      ['Kernel', v.kernel.join(', '), was(o.kernel, n.kernel), '', 'Urbit’s kernel version counts down. At 0 it’s finished'],
      ['Base', `rev ${v.baseRev}${v.baseSync ? ' from ' + v.baseSync : ''}`, delta(o.rev, n.rev), '', v.baseHash],
      ['Class', `${{ czar: 'galaxy', king: 'star', duke: 'planet', earl: 'moon', pawn: 'comet' }[v.class] || v.class}, life ${v.life}, rift ${v.rift}`, o.rift !== n.rift ? was(o.rift, n.rift) : was(o.life, n.life)],
      ['Sponsor', v.chain.slice(1).filter((p, i, a) => a.indexOf(p) === i).map(shortShip).join(' → ') || 'none', was(o.sponsor, n.sponsor)],
      ['Peers', v.peers.toLocaleString(), delta(o.peers, n.peers)],
      ['Routes', v.bindings.toLocaleString(), delta(o.routes, n.routes)],
      ['Desks', `${v.desksLive} / ${v.desks}`, delta(o.live, n.live)],
      ['Agents', `${v.agentsLive} / ${v.agents}`, delta(o.agents, n.agents)],
      ['Memory', tot == null ? 'not measured' : bytes(tot) + (loom ? ' / ' + bytes(loom) : ''), delta(o.mem, tot, bytes, 'more'), '', MEM.rep && MEM.rep.when ? 'Measured ' + fmtDate(MEM.rep.when) : ''],
      ['Latency', NET.ok && xs.length ? xs[xs.length - 1] + ' ms' : '–', xs.length > 1 ? h('span', { class: 'nfs', title: `low ${Math.min(...xs)}, high ${Math.max(...xs)}` }, spark(xs, 90, 14)) : null, NET.lat > 800 ? 'warn' : ''],
      ['Vantage', ver || '–', null],
    ];
    const name = shortShip(v.ship);
    if (!ttl.contains(document.activeElement) || !ttl.firstChild) clear(ttl, h('span', { class: 'dot ' + worst }), h('b', { class: 'ell', title: v.ship }, name), h('span', { class: 'grow' }), flip, h('button', { class: 'wb', title: 'Copy', onclick: () => navigator.clipboard.writeText(text).then(() => toast('Copied', 'ok')) }, icon('copy')));
    else ttl.firstChild.className = 'dot ' + worst;
    if (getSelection().isCollapsed || !info.contains(getSelection().anchorNode)) clear(info, // not under a selection
      rows.filter(x => !inPanel.has(x[0])).map(([a, b, d, c, t]) => [h('span', { class: 'k' }, a), h('span', { class: 'v ell ' + (c || ''), title: t || b }, b), h('span', { class: 'd' }, d)]),
      h('div', { class: 'nfc', 'aria-hidden': 'true' }, ['text', 'dim', 'acc', 'violet', 'ok', 'warn', 'bad', 'line2'].map(c => h('i', { style: { background: `var(--${c})` } }))));
    text = [v.ship, '-'.repeat(v.ship.length), ...rows.map(([a, b]) => a + ': ' + b)].join('\n');
    clear(kwas, was(o.kernel && o.kernel.replace(/^zuse /, ''), n.kernel.replace(/^zuse /, '')) || delta(o.rev, n.rev, x => x + ' rev')); clear(mwas, delta(o.mem, tot, bytes, 'more'));
    const [mv, mu] = tot == null ? ['–', ''] : bytes(tot).split(' '); clear(mnum, mv, h('small', null, mu)); mnum.title = (loom ? 'of ' + bytes(loom) + '. ' : '') + (MEM.rep && MEM.rep.when ? 'Measured ' + fmtDate(MEM.rep.when) : 'Not measured yet');
    // what else is different
    const ch = o === n ? [] : changes(o, n), old = o.at < n.at - 6e4;
    clear(pick, SINCE.find(x => x[0] === since)[1], icon('chevd')); pick.title = old ? 'Since ' + fmtDate(o.at / 1000) : '';
    clear(what, ch.length ? ch.map(([w, d]) => h('button', { class: 'nfb ' + w, title: `%${d} ${w === 'new' ? 'was installed' : w === 'updated' ? 'was updated. See what changed' : w}`, disabled: w === 'removed', onclick: () => w === 'updated' ? whatChanged(d) : inspect(d) }, ({ new: '+', removed: '−', updated: '↑', started: '▸', stopped: '■' })[w], h('span', { class: 'ell' }, d))) : h('span', { class: 'faint mono' }, old ? 'No desks changed' : 'Changes show up here from now on'));
  };

  const panel = (name, side, ...kids) => h('section', { class: 'smp', 'aria-label': name }, h('header', null, h('span', { class: 'lbl' }, name), side), ...kids);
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
    print.innerHTML = `<svg viewBox="0 0 ${cols} ${Math.ceil(bits.length / cols)}" preserveAspectRatio="none" aria-hidden="true"><path d="${bits.map((b, i) => b ? `M${i % cols + .1} ${Math.floor(i / cols) + .1}h.8v.8h-.8z` : '').join('')}"/></svg>`;
    clear(kfoot, h('span', null, 'rev ', h('b', null, v.baseRev)), h('span', { class: 'ell ' + (v.baseSync ? '' : 'warn'), title: v.baseSync || '' }, v.baseSync ? 'from ' + v.baseSync : 'no update source'));
  };

  const kwas = h('span'), mnum = h('span', { class: 'sm-num' }), mwas = h('span');

  /* ---- the picture ---- */
  const cv = h('canvas', { role: 'img', 'aria-label': 'Your ship, its desks and its agents' }), cap = h('div', { class: 'sm-cap mono' }), box = h('div', { class: 'sm-core' }, cv, cap);
  const core = shipCore(cv, { moves });
  const point = n => { if (n === core.hot()) return; core.point(n); cv.style.cursor = n ? 'pointer' : ''; cap.textContent = core.says(); };
  cv.addEventListener('pointermove', e => point(core.under(e))); cv.addEventListener('pointerleave', () => point('')); cv.addEventListener('click', e => { const n = core.under(e); if (n) inspect(n); });

  /* ---- all of it ---- */
  nfw.append(h('div', { class: 'row' }, h('span', { class: 'lbl grow' }, 'Changes'), pick), h('div', { class: 'nfl' }, what));
  const top = h('div', { class: 'smtop' }, box, h('div', { class: 'nfr' }, ttl, h('div', { class: 'nfm' }, info, nfw))); showChanges();
  const wait = busy(), all = h('div', { class: 'scroll smon' }, h('div', { class: 'smg' }, top,
    h('div', { class: 'smps' }, panel('Signal', lat, trace, range), panel('Uplink', life, chain), panel('Kernel', [kwas, kel], cold, print, kfoot), panel('Memory', [mwas, mnum], memoryPanel()))));
  const pane = h('div', { class: 'pane' }, wait); root.append(pane);
  const draw = () => {
    const v = S.vitals; if (!v) return; if (wait.isConnected) { pane.replaceChildren(all); ro.observe(box); ro.observe(pane); }
    if (!base) begin(); else if (Date.now() - looked > 6e4) leave();
    drawInfo(v); drawSignal(); drawChain(v); drawKernel(v); core.update(); cap.textContent = core.says();
  };
  const fit = () => { // drawn for 740 by 598; any other window gets the same thing, bigger or smaller
    const zoom = inMobile() ? 1 : clamp(Math.min(pane.clientWidth / 740, pane.clientHeight / 598), .45, 2.5);
    all.firstChild.style.zoom = zoom === 1 ? '' : zoom.toFixed(3); core.size(box.clientWidth, box.clientHeight, zoom);
  };
  const ro = new ResizeObserver(fit);
  offs.push(on('vitals', draw), on('desks', draw), on('mem', draw), on('wall', draw));
  draw(); if (!S.vitals) loadVitals(); const poll = setInterval(() => { if (!document.hidden) loadVitals(); }, 5000);
  return () => { leave(); clearInterval(poll); core.stop(); ro.disconnect(); offs.forEach(f => f()); };
};
