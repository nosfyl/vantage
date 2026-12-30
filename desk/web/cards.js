'use strict';
/* ================= cards =================
   Starscape's widgets, run the same way here, so an app needs only one kind.
   An app's main page says <link rel="card" href="card.html">; that page is shown at the
   size the user drags it to. See docs/WIDGETS.md, and https://github.com/GlueWear/starscape

   Sharing one connection (shareLine) is after Starscape's web/line.js:
   Copyright (c) 2026 GlueWear, MIT License (its text is in docs/STARSCAPE-LICENSE) */
const cells = n => n * 92 - 12, inCells = px => Math.round((px + 12) / 92); // the same steps as Starscape's desktop
const CARDS = { at: {}, busy: false }; // desk -> { key, list }, kept in the browser until the desk changes
try { CARDS.at = JSON.parse(localStorage.getItem('vantage-cards')) || {}; } catch { }

/* ---- finding them ---- */
async function pageHead(res) { // some apps are one big file: stop where the head does
  const rd = res.body.pipeThrough(new TextDecoderStream()).getReader(); let s = '';
  while (s.length < 5e5 && !/<\/head>|<body[\s>]/i.test(s)) { const { value, done } = await rd.read(); if (done) break; s += value; }
  rd.cancel().catch(() => { }); return s;
}
async function readCards(d) {
  const res = await fetch(d.docket.href, { credentials: 'include', headers: { accept: 'text/html' }, signal: AbortSignal.timeout(30e3) });
  if (!res.ok || res.redirected && /\/~\/login/.test(res.url)) throw new Error('http ' + res.status);
  const doc = new DOMParser().parseFromString(await pageHead(res), 'text/html'), base = doc.querySelector('base[href]'), from = new URL(base ? base.getAttribute('href') : '', res.url), ids = new Set(), out = [];
  for (const l of [...doc.querySelectorAll('link[rel~="card"][href]')].slice(0, 12)) {
    let u; try { u = new URL(l.getAttribute('href'), from); } catch { continue; }
    if (u.origin !== location.origin) { console.warn(`%${d.desk}: its card has to be on the ship, not at ${u.origin}`); continue; }
    const title = (l.getAttribute('title') || '').trim().slice(0, 40); let id = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || (out.length ? 'card-' + (out.length + 1) : 'card');
    if (ids.has(id)) id += '-' + (out.length + 1);
    ids.add(id); out.push({ id, title, card: u.pathname + u.search });
  }
  return out;
}
async function scanCards() {
  if (CARDS.busy) { CARDS.more = true; return; }
  const key = d => d.hash + ' ' + d.docket.href, todo = S.desks.filter(d => launchable(d) && (CARDS.at[d.desk] || {}).key !== key(d));
  for (const k in CARDS.at) if (S.desks.length && !S.byDesk[k]) delete CARDS.at[k];
  if (!todo.length) return;
  CARDS.busy = true;
  const next = async () => { for (let d; (d = todo.shift());) try { CARDS.at[d.desk] = { key: key(d), list: await readCards(d) }; } catch { } }; // no answer: asked again next time
  await Promise.all([next(), next()]);
  CARDS.busy = false;
  try { localStorage.setItem('vantage-cards', JSON.stringify(CARDS.at)); } catch { }
  const now = withCards(S.listed || {}), changed = JSON.stringify(now) !== JSON.stringify(S.widgets);
  S.widgets = now; if (changed) renderWidgets();
  if (CARDS.more) { CARDS.more = false; scanCards(); }
}
/* what vantage.json lists, and the cards. one that's in both is the card */
function withCards(listed) {
  const out = { ...listed };
  for (const [desk, { list }] of Object.entries(CARDS.at)) {
    if (!list.length || !S.byDesk[desk] || !launchable(S.byDesk[desk])) continue;
    const path = u => (u || '').split('?')[0], old = listed[desk] || [], name = (appInfo(desk) || {}).title || desk;
    const cs = list.map((c, i) => ({ ...c, title: c.title || (i ? `${name} ${i + 1}` : name), was: old.filter(x => x.id === c.id || path(x.url) === path(c.card)).map(x => x.id), like: old.find(x => x.id === c.id || path(x.url) === path(c.card)) }))
      .map(({ like, ...c }) => ({ ...c, w: like ? clamp(inCells(+like.width || 280), 2, 6) : 3, h: like ? clamp(inCells(+like.height || 160), 2, 6) : 2 }));
    out[desk] = [...cs, ...old.filter(x => !cs.some(c => c.was.includes(x.id)))];
  }
  return out;
}
/* the widget someone added: by its id, or the card that took its place */
const findWidget = wd => { const l = (S.widgets || {})[wd.desk] || []; return l.find(x => x.id === wd.wid) || l.find(x => x.was && x.was.includes(wd.wid)) || l.find(x => x.card); };

/* ---- showing one ---- */
const PRESSED = 'button, input, textarea, select, summary, label, audio[controls], video[controls], [role="button"], [contenteditable=""], [contenteditable="true"]', TYPED = 'input, textarea, select, [contenteditable=""], [contenteditable="true"]';
/* Starscape's colour names, in our colours. a card that uses them matches; one with its own keeps it */
function dressCard(f) {
  try {
    const st = f.contentDocument.documentElement.style, c = getComputedStyle(document.documentElement), v = k => c.getPropertyValue(k).trim();
    for (const [k, x] of Object.entries({ ink: v('--text'), soft: v('--text2'), panel: v('--solid'), line: v('--line'), hover: v('--panel3'), go: v('--ok'), alert: v('--bad'), round: `calc(7px * ${v('--rk')})`, inner: `calc(5px * ${v('--rk')})`, sans: '"JetBrains Mono", ui-monospace, monospace', mono: '"JetBrains Mono", ui-monospace, monospace' })) st.setProperty('--ss-' + k, x);
    st.setProperty('--vantage-acc', v('--acc')); st.setProperty('--vantage-warn', v('--warn'));
  } catch { }
}
const dressCards = () => $$('iframe.wcard').forEach(dressCard);
function cardGoes(desk, url) { // a link in a card: the app it leads to, in its own window
  const u = new URL(url), to = u.pathname + u.search + u.hash;
  const base = d => d.docket.href.replace(/\/+$/, ''), hit = S.desks.filter(d => launchable(d) && (u.pathname === base(d) || u.pathname.startsWith(base(d) + '/'))).sort((a, b) => base(b).length - base(a).length)[0];
  openAt(hit ? hit.desk : desk, to);
}
function hookCard(f, desk) {
  const win = f.contentWindow, doc = win.document;
  dressCard(f);
  doc.head.append(Object.assign(doc.createElement('style'), { textContent: '@font-face { font-family: "JetBrains Mono"; font-weight: 100 800; font-display: swap; src: url(/apps/vantage/fonts/jetbrains.woff2) format("woff2"); }' }));
  doc.addEventListener('pointerdown', closePop, true);
  const open = win.open, local = u => { try { const x = new URL(u, doc.baseURI); return /^https?:$/.test(x.protocol) && x.origin === location.origin ? x : null; } catch { return null; } };
  win.open = function (u) { const x = u && local(u); if (!x) return open.apply(win, arguments); cardGoes(desk, x.href); return null; };
  win.addEventListener('click', e => { // on the window, so the card's own handlers go first
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const at = e.composedPath()[0], el = at && (at.closest ? at : at.parentElement); if (!el) return;
    const a = el.closest('a[href]');
    if (a) {
      const x = local(a.href); if (a.hasAttribute('download')) return;
      if (x && x.href.split('#')[0] === win.location.href.split('#')[0] && x.hash) return; // elsewhere on this page
      if (!/^https?:$/.test(new URL(a.href, doc.baseURI).protocol)) return;
      e.preventDefault(); return x ? cardGoes(desk, x.href) : void window.open(a.href, '_blank', 'noopener');
    }
    if (el.closest(PRESSED) || String(win.getSelection())) return;
    openApp(desk);
  });
}
function cardWidget(wd, m, a) {
  return {
    title: m.title, w: cells(m.w) + 2, size: [cells(2) + 2, cells(1), cells(m.h)], // two for the border
    snap: (w, h, mw, mh) => [cells(clamp(inCells(w - 2), 2, clamp(Math.floor((mw + 10) / 92), 2, 6))) + 2, cells(clamp(inCells(h), 1, clamp(Math.floor((mh + 12) / 92), 1, 6)))],
    render(b) {
      b.classList.add('wframe');
      if (inMobile()) b.style.height = cells(wd.tall || m.h) + 'px';
      let f = null, line = null, gone = false;
      const stop = () => { if (line) line.close(); if (f) f.remove(); f = line = null; };
      const sorry = () => { stop(); clear(b, h('div', { class: 'empty', style: { padding: '12px' } }, 'Unavailable')); };
      const start = () => {
        if (gone) return; if (!b.isConnected) return void setTimeout(start, 50);
        stop(); f = h('iframe', { class: 'wfr wcard', src: m.card, 'data-desk': wd.desk, title: m.title }); const me = f;
        f.addEventListener('load', () => {
          if (me !== f) return;
          try {
            const [nav] = f.contentWindow.performance.getEntriesByType('navigation'); if (nav && nav.responseStatus >= 400) return sorry();
            hookCard(f, wd.desk);
          } catch (e) { console.warn(`%${wd.desk}: its card went somewhere it can't be shown`, e); return sorry(); }
          f.classList.add('on');
        });
        clear(b, f); line = shareLine(f.contentWindow); // before its page arrives
      };
      const again = () => { try { const x = f.contentDocument; if (x.hasFocus() && x.activeElement.matches(TYPED)) return; } catch { } start(); }; // never under someone typing
      queueMicrotask(start);
      const offs = [on('refresh', again), on('relive', again)];
      return () => { gone = true; offs.forEach(o => o()); stop(); };
    },
    menu: () => [a && a.href && a.live ? { label: 'Open ' + a.title, icon: 'pop', on: () => openApp(wd.desk) } : null,
      ...inMobile() ? [['Taller', 1], ['Shorter', -1]].filter(([, n]) => (wd.tall || m.h) + n >= 1 && (wd.tall || m.h) + n <= 6).map(([label, n]) => ({ label, icon: 'max', on: () => { wd.tall = (wd.tall || m.h) + n; renderWidgets(); saveLayout(); } })) : []].filter(Boolean),
  };
}

/* ---- one connection for every card ----
   a browser allows six to a ship on http/1.1, and a page expects one of its own. so before
   the card's scripts run we swap what it would open one with (fetch, EventSource) for
   versions that go over ours (CH). its request numbers become ours on the way out, and its
   own again on the way back. if ours is ever lost, the card is started again (relive) */
function shareLine(win) {
  const chans = new Map(), direct = new Set(), { fetch, EventSource } = win;
  const pathOf = u => { try { const x = new URL(u && u.url || u, location.href); return x.origin === location.origin && /^\/~\/channel\/[^/]+$/.test(x.pathname) && !direct.has(x.pathname) ? x.pathname : null; } catch { return null; } };
  const emit = (c, m) => { const e = { id: c.n++, data: JSON.stringify(m) }; c.rd ? c.rd.send(e) : c.q.push(e); };
  const attach = (c, rd) => { if (c.rd) c.rd.end(); c.rd = rd; c.q.splice(0).forEach(e => rd.send(e)); };
  const drop = p => { const c = chans.get(p); if (!c) return []; chans.delete(p); const out = [...c.subs.values()].map(s => (CH.forget(s), { action: 'unsubscribe', subscription: s })); if (c.rd) c.rd.end(); return out; };
  async function write(p, body) {
    let c = chans.get(p), acts; if (!c) chans.set(p, c = { subs: new Map(), q: [], n: 0, rd: null });
    try { acts = JSON.parse(typeof body === 'string' ? body : await new Response(body).text()); if (!Array.isArray(acts)) throw 0; } catch { return new win.Response('', { status: 400 }); }
    const out = [], mine = [];
    if (acts.some(a => a.action !== 'ack')) await CH.up();
    for (const a of acts) {
      if (a.action === 'ack') continue; // we do that for everyone
      if (a.action === 'delete') { out.push(...drop(p)); continue; }
      if (a.action === 'unsubscribe') { const s = c.subs.get(a.subscription); if (s === undefined) continue; c.subs.delete(a.subscription); CH.forget(s); out.push({ action: 'unsubscribe', subscription: s }); continue; }
      const id = CH.guest(m => { if (m.response === 'poke' || m.response === 'quit' || m.response === 'subscribe' && 'err' in m) { CH.forget(id); if (c.subs.get(a.id) === id) c.subs.delete(a.id); } emit(c, { ...m, id: a.id }); });
      if (a.action === 'subscribe') c.subs.set(a.id, id);
      mine.push([a.id, id]); out.push({ ...a, id });
    }
    if (!out.length) return new win.Response(null, { status: 204 });
    const undo = () => mine.forEach(([was, id]) => { CH.forget(id); if (c.subs.get(was) === id) c.subs.delete(was); });
    let r; try { r = await CH.relay(out); } catch { undo(); throw new win.TypeError('Failed to fetch'); }
    if (r.ok) return new win.Response(null, { status: 204 });
    undo(); return new win.Response(await r.text(), { status: r.status });
  }
  function read(p, signal) { // for pages that read their channel with fetch, as @urbit/http-api does
    const c = chans.get(p); if (!c) return new win.Response('', { status: 404 });
    const enc = new win.TextEncoder(); let sink, beat;
    const over = f => { clearInterval(beat); if (c.rd === rd) c.rd = null; try { f && f(); } catch { } }, say = t => sink.enqueue(enc.encode(t));
    const rd = { send: e => say(`id: ${e.id}\ndata: ${e.data}\n\n`), end: () => over(() => sink.error(new win.TypeError('network error'))) };
    const body = new win.ReadableStream({ start: k => { sink = k; }, cancel: () => over() });
    if (signal) signal.addEventListener('abort', () => over(() => sink.error(signal.reason)), { once: true });
    say(':\n'); beat = setInterval(() => say(':\n'), 20e3); attach(c, rd);
    return new win.Response(body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' } });
  }
  win.fetch = function (input, init) {
    const p = pathOf(input); if (!p) return fetch.apply(win, arguments);
    const rq = input && input.url ? input : null, hd = new win.Headers(init && init.headers || rq && rq.headers || undefined), how = (init && init.method || rq && rq.method || 'GET').toUpperCase(), signal = init && init.signal || rq && rq.signal, jam = 'application/x-urb-jam';
    if (hd.get('content-type') === jam || hd.get('x-channel-format') === jam) { direct.add(p); chans.delete(p); return fetch.apply(win, arguments); } // a noun channel: its own
    if (signal && signal.aborted) return win.Promise.reject(signal.reason);
    if (how === 'GET') return win.Promise.resolve(read(p, signal));
    return win.Promise.resolve(init && init.body !== undefined ? init.body : rq ? rq.clone().text() : '').then(b => write(p, b));
  };
  const beacon = win.Navigator.prototype.sendBeacon;
  win.Navigator.prototype.sendBeacon = function (u, b) { const p = pathOf(u); if (!p) return beacon.apply(this, arguments); write(p, b || '').catch(() => { }); return true; };
  class Shared extends win.EventTarget {
    constructor(p, url) {
      super(); this.url = url; this.withCredentials = true; this.readyState = 0;
      this.rd = { send: e => this.tell(new win.MessageEvent('message', { data: e.data, lastEventId: String(e.id), origin: location.origin })), end: () => { this.readyState = 2; this.tell(new win.Event('error')); } };
      setTimeout(() => { if (this.readyState === 2) return; this.c = chans.get(p); if (!this.c) return this.rd.end(); this.readyState = 1; this.tell(new win.Event('open')); if (this.readyState === 1) attach(this.c, this.rd); });
    }
    tell(e) { const f = this['on' + e.type]; if (typeof f === 'function') try { f.call(this, e); } catch (x) { win.reportError ? win.reportError(x) : console.error(x); } this.dispatchEvent(e); }
    close() { this.readyState = 2; if (this.c && this.c.rd === this.rd) this.c.rd = null; }
  }
  win.EventSource = function (u, o) { const p = pathOf(u); return p ? new Shared(p, new URL(u, location.href).href) : new EventSource(u, o); };
  Object.assign(win.EventSource, { CONNECTING: 0, OPEN: 1, CLOSED: 2, prototype: Shared.prototype });
  Object.assign(Shared.prototype, { CONNECTING: 0, OPEN: 1, CLOSED: 2 });
  return { close() { const out = [...chans.keys()].flatMap(drop); if (out.length && CH.live) CH.relay(out).catch(() => { }); } };
}
