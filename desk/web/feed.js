/* vantage feed: what the ship is printing, one line at a time at the end of the taskbar.
   there are two sources: the runtime's log stream (/~_~/slog, owner only) has
   crashes, builds and network trouble; dill's, through our agent, has what arvo
   and its apps say (commits, installs, |hi). the last few thousand are kept in this
   browser (never on the ship) unless you turn that off, and the Ship Log window has them all. */
'use strict';
const FEED = { lines: [], es: null, live: false, wait: 1000, timer: null, drawn: 0, soon: null };
const FEED_MAX = 5000;

const feedKey = s => s.replace(/[\d.]+/g, '#');
function feedAdd(text, kind, src = 'arvo') { // src: run (the runtime), arvo, note (a notification)
  text = String(text).replace(/\x1b\[[\d;]*[A-Za-z]/g, '').replace(/[\x00-\x08\x0b-\x1f]/g, '').trimEnd();
  if (!text.trim()) return;
  const last = FEED.lines[FEED.lines.length - 1], key = feedKey(text);
  // the same thing over and over (only its numbers differ) stays one line
  if (last && last.key === key && last.src === src && !last.old) { last.n++; last.text = text; last.at = Date.now(); last.dirty = true; }
  else {
    FEED.lines.push({ text, key, n: 1, t0: Date.now(), at: Date.now(), src, dirty: true, kind: kind || (/\b(fail(ed|ure)?|error|crash(ed)?|bail|nack)\b/i.test(text) ? 'warn' : '') });
    if (FEED.lines.length > FEED_MAX) FEED.lines.splice(0, FEED.lines.length - FEED_MAX);
  }
  LOGDB.soon();
  // a burst (a stack trace) shows a few lines a second, ending on the newest
  if (!FEED.soon) FEED.soon = setTimeout(() => { FEED.soon = null; drawFeed(); }, Math.max(0, 250 - (Date.now() - FEED.drawn)));
}
function drawFeed() {
  if (held('feed', drawFeed)) return;
  FEED.drawn = Date.now();
  const hid = logHides(), l = FEED.lines.findLast(x => !x.old && !hid.includes(x.key));
  if (l) $$('.feed').forEach(e => clear(e, h('span', { class: 'fl ' + l.kind }, l.text.trim(), l.n > 1 ? h('i', null, ' ×' + l.n) : null)));
  emit('feed');
}

/* the stream holds a connection. browsers allow six per site on http/1.1 and every
   open app wants one, so there the feed gives its own up when things get crowded */
const feedOld = () => { const n = performance.getEntriesByType('navigation')[0]; return !!n && /^http\/1/.test(n.nextHopProtocol); };
const feedCrowded = () => feedOld() && [...WM.wins.values()].filter(w => w.kind === 'app').length > 2;
function feedStop() { clearTimeout(FEED.timer); FEED.timer = null; if (FEED.es) { FEED.es.close(); FEED.es = null; } FEED.live = false; }
function feedSync() {
  if (document.hidden || feedCrowded()) return feedStop();
  if (FEED.es || FEED.timer) return;
  const es = FEED.es = new EventSource('/~_~/slog', { withCredentials: true });
  es.onopen = () => { FEED.live = true; FEED.wait = 1000; emit('feed'); };
  es.onmessage = e => feedAdd(e.data, '', 'run');
  const t0 = Date.now(); // a proxy may cut a quiet stream now and then: that's no reason to back off
  es.onerror = () => { feedStop(); if (Date.now() - t0 > 20e3) FEED.wait = 1000; FEED.timer = setTimeout(() => { FEED.timer = null; feedSync(); }, FEED.wait); FEED.wait = Math.min(60e3, FEED.wait * 2); emit('feed'); };
}
function startFeed() {
  CH.watch('vantage', '/logs', t => String(t).split('\n').forEach(l => feedAdd(l)));
  feedSync();
  setInterval(feedSync, 5000);
  LOGDB.load();
  document.addEventListener('visibilitychange', () => { feedSync(); if (document.hidden) LOGDB.flush(); });
  addEventListener('pagehide', LOGDB.flush);
}

/* ---- kept in this browser, so the log is still there after a reload ----
   tabs hear the same lines: a save is one transaction that first looks for another
   tab's copy, and leaves it at that if there is one */
const LOGDB = (() => {
  let dbp, turn = Promise.resolve(), t = null, since = 0;
  const db = () => dbp || (dbp = new Promise((ok, no) => { const q = indexedDB.open('vantage-log', 1); q.onupgradeneeded = () => q.result.createObjectStore('lines', { keyPath: 'id', autoIncrement: true }); q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); }));
  const next = f => (turn = turn.then(f).catch(() => { })); // one at a time. no storage (private windows) is no reason to fail
  const done = tx => new Promise((ok, no) => { tx.oncomplete = ok; tx.onerror = tx.onabort = () => no(tx.error); });
  const keeps = () => S.L.prefs.logKeep !== false;
  const flush = () => { clearTimeout(t); t = null; return next(async () => {
    const mine = FEED.lines.filter(l => l.dirty);
    if (!mine.length || !keeps()) return;
    const tx = (await db()).transaction('lines', 'readwrite'), st = tx.objectStore('lines'), late = [];
    st.openCursor(null, 'prev').onsuccess = e => {
      const c = e.target.result;
      if (c && late.length < 60) { late.push(c.value); return c.continue(); }
      for (const l of mine) {
        l.dirty = false;
        if (l.twin) continue;
        const row = { text: l.text, n: l.n, t0: l.t0, at: l.at, kind: l.kind, src: l.src, tab: TAB };
        if (l.id) { st.put({ ...row, id: l.id }); continue; }
        if (late.some(o => o.tab !== TAB && o.src === l.src && feedKey(o.text) === l.key && l.t0 <= o.at + 5000 && l.at >= o.t0 - 5000)) { l.twin = true; continue; }
        st.add(row).onsuccess = r => { l.id = r.target.result; }; since++;
      }
    };
    await done(tx);
    if (since > 200) { since = 0; await trim(); }
  }); };
  async function trim() {
    const tx = (await db()).transaction('lines', 'readwrite'), st = tx.objectStore('lines');
    st.count().onsuccess = e => { const n = e.target.result - FEED_MAX; if (n > 0) st.getAllKeys(null, n).onsuccess = k => st.delete(IDBKeyRange.upperBound(k.target.result[n - 1])); };
    await done(tx);
  }
  return {
    soon() { if (!t) t = setTimeout(flush, 2000); }, flush,
    load: () => next(async () => {
      if (!keeps()) return;
      await trim();
      const q = (await db()).transaction('lines').objectStore('lines').getAll();
      const rows = await new Promise((ok, no) => { q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
      FEED.lines = [...rows.map(r => ({ ...r, key: feedKey(r.text), old: true })), ...FEED.lines].slice(-FEED_MAX);
      emit('feed');
    }),
    wipe: () => next(async () => { const tx = (await db()).transaction('lines', 'readwrite'); tx.objectStore('lines').clear(); await done(tx); }),
  };
})();

/* ---- the window ---- */
SYS.log = { title: 'Ship Log', icon: 'log', w: 760, h: 520 };
const LOGSRC = { run: 'Runtime', arvo: 'Arvo', note: 'Notifications' };
const logHides = () => (S.L && S.L.prefs.logHide) || [];
/* from the taskbar: open it, bring it forward, or put it away. it stays until then */
function toggleLog() {
  const w = [...WM.wins.values()].find(x => x.kind === 'log');
  if (w && WM.focus === w && !w.min) return minimize(w);
  if (w && !isHere(w)) { w.ws = curSpace(); place(w); } // it comes to you, not you to it
  openSys('log');
}
/* words must all be there, -word must not, "some words" go together, /a pattern/ is a regex */
function logQuery(q) {
  q = q.trim();
  const rx = q.match(/^\/(.+)\/$/);
  if (rx) try { const r = new RegExp(rx[1], 'i'); return { ok: s => r.test(s), hi: new RegExp(rx[1], 'gi') }; } catch { return { bad: true, ok: () => false }; }
  const yes = [], no = [];
  for (const m of q.toLowerCase().match(/-?"[^"]*"?|\S+/g) || []) { const not = m[0] === '-' && m.length > 1, t = (not ? m.slice(1) : m).replace(/^"|"$/g, ''); if (t) (not ? no : yes).push(t); }
  return { ok: s => { s = s.toLowerCase(); return yes.every(t => s.includes(t)) && !no.some(t => s.includes(t)); }, hi: yes.length ? new RegExp(yes.map(t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi') : null };
}
/* a line's text, with what was searched for marked, and %names and ~ships to click */
function logText(text, hi) {
  const marks = [], out = [];
  if (hi) for (const m of text.matchAll(hi)) if (m[0]) marks.push([m.index, m.index + m[0].length]);
  const part = (a, b) => { const r = []; for (const [x, y] of marks) { if (y <= a || x >= b) continue; if (x > a) r.push(text.slice(a, x)); r.push(h('mark', null, text.slice(Math.max(a, x), Math.min(b, y)))); a = Math.min(b, y); } if (a < b) r.push(text.slice(a, b)); return r; };
  let at = 0;
  for (const m of text.matchAll(/%[a-z][a-z0-9-]*|~[a-z]{3,}(?:[-_]+[a-z]{3,})*/g)) { out.push(part(at, m.index), h('span', { class: 'tk', 'data-t': m[0] }, part(m.index, m.index + m[0].length))); at = m.index + m[0].length; }
  return [out, part(at, text.length)];
}
const logDay = ms => new Date(ms).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const logStamp = ms => { const d = new Date(ms); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`; };

VIEWS.log = (root, w) => {
  const PAGE = 400, st = { q: '', src: '', warn: false, since: 0, ...w.opts };
  let query = logQuery(st.q), lim = PAGE, first = null, stick = true, all = false, els = new WeakMap(), days = {}, shown = [], hits = [], seen = null;
  const keep = () => { w.opts = { q: st.q, src: st.src, warn: st.warn, since: st.since }; saveLayout(); };
  const dot = h('span', { class: 'dot' }), count = h('span', { class: 'mono dim lgn' }), list = h('div', { class: 'flog lglist', tabindex: '-1' });
  const down = h('button', { class: 'btn lgdown', hidden: true, onclick: () => { stick = true; lim = PAGE; draw(); } });
  const find = h('input', { class: 'inp grow', type: 'search', placeholder: 'Search', 'aria-label': 'Search the log', title: 'word  -without  "two words"  /regex/', value: st.q, spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off' });
  const pick = (name, k, xs) => h('select', { class: 'inp', 'aria-label': name, onchange: e => { st[k] = k === 'since' ? +e.target.value : e.target.value; changed(); } }, xs.map(([v, t]) => h('option', { value: v, selected: String(st[k]) === String(v) }, t)));
  const src = pick('Source', 'src', [['', 'All sources'], ...Object.entries(LOGSRC)]), since = pick('Time', 'since', [[0, 'Any time'], [15, '15 min'], [60, '1 hour'], [1440, '24 hours']]);
  const warn = h('button', { class: 'btn', onclick: () => { st.warn = !st.warn; changed(); } }, 'Problems');
  const more = h('button', { class: 'btn ib', title: 'More', onclick: e => { const r = e.currentTarget.getBoundingClientRect(); options(r.right - 210, r.bottom + 4, e.currentTarget); } }, icon('dots'));
  root.append(h('div', { class: 'pane lg' }, h('div', { class: 'fhead' }, dot, find, warn, src, since, count, more), list, down));

  const rowOf = l => {
    const had = els.get(l); if (had && had.n === l.n && had.at === l.at) return had.el;
    const el = h('div', { class: 'fr ' + (l.kind || '') + (logHides().includes(l.key) ? ' hid' : '') }, h('span', { class: 't', title: logStamp(l.at) + ' · ' + (LOGSRC[l.src] || '') }, fmtTime(new Date(l.at), undefined, true, S.L.prefs.h24)), h('span', { class: 'x' }, logText(l.text, query.hi), l.n > 1 ? h('i', null, ' ×' + l.n) : null));
    el.line = l; els.set(l, { el, n: l.n, at: l.at }); return el;
  };
  const passes = () => { const hid = all ? [] : logHides(), from = st.since ? Date.now() - st.since * 60e3 : 0; return l => l.at >= from && (!st.src || l.src === st.src) && (!st.warn || l.kind === 'warn') && !hid.includes(l.key) && query.ok(l.text); };
  function draw() {
    dot.className = 'dot ' + (FEED.live || CH.live ? 'ok' : 'warn'); dot.title = FEED.live || CH.live ? 'Live' : 'Not connected';
    hits = FEED.lines.filter(passes());
    // following: the newest few hundred. reading back: nothing above goes away
    const i = stick ? -1 : hits.indexOf(first);
    shown = i >= 0 ? hits.slice(i) : hits.slice(-lim); first = shown[0] || null;
    const want = [], more = hits.length - shown.length; let day = '';
    for (const l of shown) { const d = logDay(l.at); if (d !== day) { day = d; want.push(days[d] = days[d] || h('div', { class: 'lgday' }, d)); } want.push(rowOf(l)); }
    if (!want.length) want.push(h('div', { class: 'empty' }, query.bad ? 'Not a valid pattern' : FEED.lines.length ? 'No matches' : 'Quiet'));
    // touch only what changed, so a selection survives
    const now = new Set(want); [...list.children].forEach(c => now.has(c) || c.remove());
    want.forEach((e, n) => { if (list.children[n] !== e) list.insertBefore(e, list.children[n] || null); });
    count.textContent = hits.length === FEED.lines.length ? hits.length.toLocaleString() : `${hits.length.toLocaleString()} / ${FEED.lines.length.toLocaleString()}`;
    warn.classList.toggle('on', st.warn); warn.setAttribute('aria-pressed', st.warn); find.classList.toggle('bad', !!query.bad);
    list.dataset.more = more;
    if (stick) { list.scrollTop = list.scrollHeight; seen = hits[hits.length - 1] || null; }
    newer();
  }
  const newer = () => { const n = stick ? 0 : hits.length - 1 - hits.lastIndexOf(seen); down.hidden = stick; clear(down, icon('chevd'), n ? n.toLocaleString() + ' new' : 'Newest'); };
  function changed() { query = logQuery(st.q); els = new WeakMap(); stick = true; lim = PAGE; first = null; keep(); draw(); }
  const setFind = q => { find.value = st.q = q; changed(); };
  list.addEventListener('scroll', () => {
    const end = list.scrollHeight - list.scrollTop - list.clientHeight < 30;
    if (end !== stick) { if (!end) seen = hits[hits.length - 1] || null; stick = end; newer(); }
    if (list.scrollTop < 60 && !stick && +list.dataset.more > 0) { // older ones, without moving what's being read
      const i = hits.indexOf(first), was = list.scrollHeight - list.scrollTop; first = hits[Math.max(0, i - PAGE)]; draw(); list.scrollTop = list.scrollHeight - was;
    }
  });
  /* ---- one line ---- */
  const hide = (l, yes) => { S.L.prefs.logHide = yes ? [...logHides(), l.key].slice(-100) : logHides().filter(k => k !== l.key); saveLayout(); els = new WeakMap(); draw(); drawFeed(); };
  const around = l => { Object.assign(st, { q: '', src: '', warn: false, since: 0 }); find.value = src.value = ''; since.value = '0'; all = all || logHides().includes(l.key); changed(); const i = hits.indexOf(l); if (i < 0) return; stick = false; seen = hits[hits.length - 1]; first = hits[Math.max(0, Math.min(i - 60, hits.length - PAGE))]; draw(); const e = rowOf(l); e.scrollIntoView({ block: 'center' }); e.classList.add('hit'); setTimeout(() => e.classList.remove('hit'), 1800); };
  const plain = l => `${logStamp(l.at)}  ${l.text}${l.n > 1 ? ' ×' + l.n : ''}`;
  const copy = s => navigator.clipboard.writeText(s).then(() => toast('Copied', 'ok'), () => toast('Not copied', 'bad'));
  list.addEventListener('contextmenu', e => {
    const r = e.target.closest('.fr'); if (!r || !getSelection().isCollapsed) return; // a selection gets the browser's own menu
    e.preventDefault(); const l = r.line, hid = logHides().includes(l.key);
    menu(e.clientX, e.clientY, [{ label: 'Copy', icon: 'copy', on: () => copy(plain(l)) }, { label: 'Show what was around it', icon: 'layers', on: () => around(l) }, { label: hid ? 'Stop hiding these' : 'Hide lines like this', icon: 'eyeoff', on: () => hide(l, !hid) }]);
  });
  list.addEventListener('click', e => {
    const t = e.target.closest('.tk'); if (!t || !getSelection().isCollapsed) return;
    const has = st.q.split(/\s+/).includes(t.dataset.t); setFind(has ? st.q.split(/\s+/).filter(x => x !== t.dataset.t).join(' ') : (st.q.trim() + ' ' + t.dataset.t).trim());
  });
  /* ---- all of them ---- */
  const options = (x, y, owner) => { const n = logHides().length, kept = S.L.prefs.logKeep !== false, some = hits.length !== FEED.lines.length; menu(x, y, [
    { label: some ? 'Copy matches' : 'Copy all', icon: 'copy', disabled: !hits.length, on: () => copy(hits.map(plain).join('\n')) },
    { label: some ? 'Save matches' : 'Save all', icon: 'ota', disabled: !hits.length, on: () => { const u = URL.createObjectURL(new Blob([hits.map(plain).join('\n') + '\n'], { type: 'text/plain' })); h('a', { href: u, download: `${(our() || 'ship').slice(1)}-log-${logStamp(Date.now()).replace(/[: ]/g, '-')}.txt` }).click(); setTimeout(() => URL.revokeObjectURL(u), 10e3); } },
    '-',
    n ? { label: (all ? '✓ ' : '') + 'Show hidden lines', icon: 'eyeoff', on: () => { all = !all; changed(); } } : null,
    n ? { label: `Stop hiding all (${n})`, on: () => { S.L.prefs.logHide = []; all = false; changed(); drawFeed(); } } : null,
    { label: (kept ? '✓ ' : '') + 'Keep in this browser', icon: 'pin', on: async () => { if (kept && !await confirmAct('Stop keeping the log in this browser? What is stored is deleted.')) return; S.L.prefs.logKeep = !kept; saveLayout(); if (kept) LOGDB.wipe(); else { FEED.lines.forEach(l => { l.dirty = true; l.id = l.twin = undefined; }); LOGDB.flush(); } } },
    { label: 'Terminal', icon: 'term', on: () => openSys('terminal') },
    '-',
    { label: 'Clear log', icon: 'trash', danger: true, on: async () => { if (!await confirmAct('Clear the log, including what is kept in this browser?')) return; FEED.lines = []; LOGDB.wipe(); changed(); $$('.feed').forEach(e => clear(e)); emit('feed'); } },
  ], owner); };
  let typing; find.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(() => { st.q = find.value; changed(); }, 120); });
  find.addEventListener('keydown', e => { if (e.key === 'Escape' && find.value) { e.stopPropagation(); clearTimeout(typing); setFind(''); } });
  const keys = e => { if (WM.focus !== w || w.min || LAUNCH || popEl) return; const typingIn = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName); if ((e.key === '/' && !typingIn && !e.ctrlKey && !e.metaKey && !e.altKey) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f')) { e.preventDefault(); find.focus(); find.select(); } };
  addEventListener('keydown', keys);
  w.onOpts = o => { Object.assign(st, { q: '', src: '', warn: false, since: 0 }, o); find.value = st.q; src.value = st.src; since.value = String(st.since); changed(); };
  const off = on('feed', draw), tick = setInterval(() => { if (st.since && !document.hidden) draw(); }, 30e3);
  const fit = new ResizeObserver(() => { if (stick) list.scrollTop = list.scrollHeight; }); fit.observe(list);
  draw();
  return () => { off(); clearInterval(tick); clearTimeout(typing); fit.disconnect(); removeEventListener('keydown', keys); };
};
