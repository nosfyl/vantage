/* vantage files: editing a desk, and the ship's memory.
   every save is a clay commit made by the agent (POST /api/write), after a diff
   you confirm. each one is a revision, so Explorer → History can undo it. */
'use strict';

const editDirty = st => !!(st.edit && st.edit.text !== st.edit.orig);
function dropEdit(st) { // ok to throw away what's being edited?
  if (editDirty(st) && !window.confirm('Discard unsaved changes?')) return false;
  st.edit = st.review = null; return true;
}
const showPath = p => { const s = p.split('/').filter(Boolean); return s.length < 2 ? p : [...s.slice(0, -2), s.slice(-2).join('.')].join('/'); };
/* web/site.css → /web/site/css, or null if clay can't hold it */
function clayPath(name) {
  const s = name.trim().replace(/^\/+/, '').split('/'), f = s.pop(), i = f.lastIndexOf('.');
  if (i < 1) return null;
  const all = [...s, f.slice(0, i), f.slice(i + 1)];
  return all.every(x => /^[a-z0-9~_.-]+$/.test(x)) ? '/' + all.join('/') : null;
}
const clayName = n => { const i = n.lastIndexOf('.'), c = x => x.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, ''); return i < 1 ? null : c(n.slice(0, i)) + '.' + c(n.slice(i + 1)); };

/* ---- line diff (Myers), as [' ' | '-' | '+', line]; null when too different to be worth it ---- */
function lineDiff(a, b) {
  a = a.split('\n'); b = b.split('\n');
  let s = 0, e = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const A = a.slice(s, a.length - e), B = b.slice(s, b.length - e), N = A.length, M = B.length, cap = Math.min(N + M, 1500);
  const V = new Map([[1, 0]]), trace = [];
  let mid = null;
  outer: for (let D = 0; D <= cap; D++) {
    trace.push(new Map(V));
    for (let k = -D; k <= D; k += 2) {
      let x = k === -D || (k !== D && (V.get(k - 1) ?? -1) < (V.get(k + 1) ?? -1)) ? V.get(k + 1) : V.get(k - 1) + 1, y = x - k;
      while (x < N && y < M && A[x] === B[y]) { x++; y++; }
      V.set(k, x);
      if (x >= N && y >= M) { mid = D; break outer; }
    }
  }
  const out = [];
  if (mid == null) { A.forEach(l => out.push(['-', l])); B.forEach(l => out.push(['+', l])); }
  else {
    let x = N, y = M;
    for (let D = mid; D > 0; D--) {
      const v = trace[D], k = x - y, pk = k === -D || (k !== D && (v.get(k - 1) ?? -1) < (v.get(k + 1) ?? -1)) ? k + 1 : k - 1, px = v.get(pk), py = px - pk;
      while (x > px && y > py) { out.push([' ', A[--x]]); y--; }
      if (x === px) out.push(['+', B[--y]]); else out.push(['-', A[--x]]);
    }
    while (x > 0) out.push([' ', A[--x]]);
    out.reverse();
  }
  return [...a.slice(0, s).map(l => [' ', l]), ...out, ...a.slice(a.length - e).map(l => [' ', l])];
}
function diffView(a, b) {
  const d = a == null ? b.split('\n').map(l => ['+', l]) : b == null ? a.split('\n').map(l => ['-', l]) : lineDiff(a, b);
  const pre = h('pre', { class: 'code dfv' });
  let n = 0, gap = 0;
  const near = i => { for (let j = Math.max(0, i - 3); j <= i + 3 && j < d.length; j++) if (d[j][0] !== ' ') return true; return false; };
  d.forEach(([t, l], i) => {
    if (t !== '-') n++;
    if (!near(i)) { gap++; return; }
    if (gap) { pre.append(h('span', { class: 'gap' }, '⋯ ' + gap + '\n')); gap = 0; }
    pre.append(h('span', { class: 'dl ' + (t === '+' ? 'a' : t === '-' ? 'r' : '') }, h('i', null, t === '-' ? '' : n), t + ' ' + l + '\n'));
  });
  if (gap) pre.append(h('span', { class: 'gap' }, '⋯ ' + gap + '\n'));
  return { el: pre, add: d.filter(x => x[0] === '+').length, del: d.filter(x => x[0] === '-').length };
}

/* ---- commit: resolves with the new revision, or throws { message, why } ---- */
async function errBody(r) { try { return await r.json(); } catch { return {}; } }
const commitJob = async (path, opt) => {
  const d = path.split('/')[2], fin = job(`Saving to %${d}`, () => openSys('explorer', { desk: d, tab: 'history' }));
  try { const r = await commitRun(path, opt); fin(); return r; } catch (e) { fin(e); throw e; }
};
async function commitRun(path, opt) {
  const r = await req(API + path, { method: 'POST', ...opt });
  if (r.status !== 202) {
    const j = await errBody(r), e = new Error(r.status === 409 ? 'Changed on the ship since you opened it: ' + (j.changed || []).map(showPath).join(', ') : r.status === 413 ? 'Too big (16 MB at most)' : r.status === 422 ? 'Not valid' : j.err || 'http ' + r.status);
    e.why = r.status === 422 ? j.err : null; e.late = r.status === 409; throw e;
  }
  const { id } = await r.json();
  for (let i = 0; i < 200; i++) {
    await new Promise(ok => setTimeout(ok, i < 5 ? 250 : 800));
    let j; try { j = await api('/job/' + id); } catch (e) { if (i > 190) throw e; continue; } // the agent reloads when it's vantage being edited
    if (j.state === 'ok') return j.rev;
    if (j.state === 'bad') { const e = new Error('The ship refused it; nothing changed'); e.why = j.err; throw e; }
  }
  throw new Error('No answer from the ship');
}
const commit = (desk, base, files) => commitJob('/write/' + desk, { body: JSON.stringify({ base, files }), headers: { 'content-type': 'application/json' } });
/* a stack trace, the useful part first */
function whyBox(why) {
  if (!why) return null;
  const ls = why.split(/\n\s*(?:call: failed|bar-stack)/)[0].split('\n').filter(l => l.trim() && !/^\s*\/sys\/vane\//.test(l)), key = ls.filter(l => /^\s*-|fail|syntax|error|no %|not a valid|already gone|^\s*\{\d/.test(l));
  return h('pre', { class: 'why' }, [...new Set([...key, ...ls])].slice(0, 60).join('\n'));
}
/* confirm a commit; body is what will change. go() commits and returns the new revision */
function reviewPane(view, { title, body, warn, label = 'Commit', danger, go, done, back }) {
  const out = h('div'), b = h('button', { class: 'btn ' + (danger ? 'danger' : 'pri') }, label);
  b.onclick = async () => {
    b.disabled = true; b.textContent = 'Committing'; clear(out);
    try { const rev = await go(); toast('Committed · rev ' + rev, 'ok'); done(rev); }
    catch (e) { b.disabled = false; b.textContent = label; clear(out, h('div', { class: 'banner bad' }, e.message), whyBox(e.why)); }
  };
  clear(view, h('div', { class: 'fhead' }, h('span', { class: 'mono grow ell' }, title), warn ? h('span', { class: 'chip warn', title: warn }, 'synced') : null, h('button', { class: 'btn', onclick: back }, 'Back'), b), out, h('div', { class: 'scroll' }, body));
}
const syncWarn = desk => { const d = S.byDesk[desk]; return d && d.sync ? `Updates from ${d.sync.ship} can overwrite or conflict with local changes` : null; };

/* ---- the files tab: toolbar, per-file buttons, editor ---- */
function fileActions({ desk, rev, paths, view, st, w, reload, back }) {
  const readText = async (p, at) => { const f = await api(`/file/${desk}${p}${at ? '?rev=' + at : ''}`); return f.binary || f.noun || f.clipped ? null : f.text; };
  const close = () => { st.review = null; back(); };
  const review = o => { $$('.split.md', w.body || w.el).forEach(x => x.classList.add('det')); st.review = close; reviewPane(view, { warn: syncWarn(desk), back: close, ...o, done: () => { st.review = null; o.done(); } }); };
  const leave = () => dropEdit(st);

  function editor() {
    const ed = st.edit;
    $$('.split.md', w.el).forEach(x => x.classList.add('det'));
    const ta = h('textarea', { class: 'edit', spellcheck: 'false', autocapitalize: 'off', autocomplete: 'off', wrap: 'off' });
    ta.value = ed.text;
    const pos = h('span', { class: 'mono dim pos' }), save = h('button', { class: 'btn pri', onclick: () => go() }, 'Review');
    const upd = () => { const b = ta.value.slice(0, ta.selectionStart).split('\n'); pos.textContent = b.length + ':' + b[b.length - 1].length; save.disabled = !ed.isNew && !editDirty(st); };
    ta.oninput = () => { ed.text = ta.value; upd(); };
    ta.onkeyup = ta.onclick = upd;
    ta.onkeydown = e => {
      if (e.key === 'Tab' && !e.shiftKey) { e.preventDefault(); if (!document.execCommand('insertText', false, '  ')) ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end'); ed.text = ta.value; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (!save.disabled) go(); }
    };
    const go = () => {
      ed.at = [ta.selectionStart, ta.scrollTop, ta.scrollLeft];
      const v = diffView(ed.isNew ? null : ed.orig, ed.text);
      review({ title: showPath(ed.path) + `  +${v.add} −${v.del}`, body: v.el, go: () => commit(desk, ed.base, [{ path: ed.path, text: ed.text }]), done: () => { st.edit = null; reload(ed.path); } });
    };
    clear(view, h('div', { class: 'fhead' }, h('span', { class: 'mono grow ell', title: ed.path }, showPath(ed.path)), pos,
      h('button', { class: 'btn', onclick: () => { if (leave()) back(); } }, 'Cancel'), save), ta);
    if (ed.at) { ta.selectionStart = ta.selectionEnd = ed.at[0]; ta.scrollTop = ed.at[1]; ta.scrollLeft = ed.at[2]; }
    if (!inMobile()) ta.focus();
    upd();
  }
  const newFile = () => {
    if (!leave()) return;
    const dir = st.file ? showPath(st.file).split('/').slice(0, -1).join('/') : '';
    const n = window.prompt('New file in %' + desk, dir ? dir + '/' : 'web/new.txt'); if (!n) return;
    const p = clayPath(n);
    if (!p) return toast('Use lowercase letters, numbers and dashes, with an extension', 'bad');
    if (paths.includes(p)) return toast('That file exists', 'bad');
    st.edit = { desk, path: p, base: rev, orig: '', text: '', isNew: true }; editor();
  };
  async function upload(files, dir) {
    if (!files.length || !leave()) return;
    const list = files.map(f => ({ f, p: clayPath((dir ? dir + '/' : '') + (clayName(f.name) || '')) }));
    const bad = list.find(x => !x.p); if (bad) return toast(bad.f.name + ' needs an extension', 'bad');
    review({
      title: 'Upload ' + list.length + (list.length > 1 ? ' files' : ' file'), label: 'Upload',
      body: h('div', { class: 'tree' }, list.map(x => h('div', { class: 'tn' }, h('span', { class: paths.includes(x.p) ? 'diff-c' : 'diff-a' }, paths.includes(x.p) ? '~' : '+'), showPath(x.p), h('span', { class: 'faint' }, bytes(x.f.size))))),
      go: async () => { let r = rev; for (const x of list) if (!x.done) { r = await commitJob(`/put/${desk}/${showPath(x.p)}?rev=${r}`, { body: x.f }); x.done = true; } return r; },
      done: () => reload(list[0].p),
    });
  }
  const pick = () => { const i = h('input', { type: 'file', multiple: true, onchange: () => { const dir = window.prompt('Folder', st.file ? showPath(st.file).split('/').slice(0, -1).join('/') : 'web'); if (dir != null) upload([...i.files], dir.replace(/^\/+|\/+$/g, '')); } }); i.click(); };
  const bar = h('div', { class: 'row fbar' }, h('button', { class: 'btn', onclick: newFile }, icon('plus'), 'New'), h('button', { class: 'btn', onclick: pick }, icon('up'), 'Upload'));
  const drop = el => {
    el.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); el.classList.add('drop'); } });
    el.addEventListener('dragleave', () => el.classList.remove('drop'));
    el.addEventListener('drop', e => { el.classList.remove('drop'); if (!e.dataTransfer.files.length) return; e.preventDefault(); const dir = window.prompt('Folder', st.file ? showPath(st.file).split('/').slice(0, -1).join('/') : 'web'); if (dir != null) upload([...e.dataTransfer.files], dir.replace(/^\/+|\/+$/g, '')); });
  };
  const remove = async fp => {
    const t = await readText(fp).catch(() => null);
    review({ title: 'Delete ' + showPath(fp), label: 'Delete', danger: true, body: t != null ? diffView(t, null).el : h('div', { class: 'empty' }, showPath(fp)), go: () => commit(desk, rev, [{ path: fp, del: true }]), done: () => reload() });
  };
  const rename = fp => {
    const n = window.prompt('Move to', showPath(fp)); if (!n || n === showPath(fp)) return;
    const p = clayPath(n);
    if (!p) return toast('Use lowercase letters, numbers and dashes, with an extension', 'bad');
    if (paths.includes(p)) return toast('That file exists', 'bad');
    if (p.split('/').pop() !== fp.split('/').pop()) return toast('Keep the extension', 'bad');
    review({ title: 'Move', label: 'Move', body: h('div', { class: 'tree' }, h('div', { class: 'tn' }, h('span', { class: 'diff-r' }, '−'), showPath(fp)), h('div', { class: 'tn' }, h('span', { class: 'diff-a' }, '+'), showPath(p))), go: () => commit(desk, rev, [{ path: p, from: rev, src: fp }, { path: fp, del: true }]), done: () => reload(p) });
  };
  const restore = async (fp, at) => {
    const [was, now] = await Promise.all([readText(fp, at).catch(() => null), paths && readText(fp).catch(() => null)]);
    const v = was != null ? diffView(now, was) : null;
    review({ title: `Restore ${showPath(fp)} from rev ${at}`, label: 'Restore', body: v ? v.add || v.del ? v.el : h('div', { class: 'empty' }, 'Same as now') : h('div', { class: 'empty' }, showPath(fp)), go: () => commit(desk, rev, [{ path: fp, from: at }]), done: () => reload(fp) });
  };
  const buttons = (fp, f, at) => at ? [h('button', { class: 'btn', onclick: () => restore(fp, at) }, icon('undo'), 'Restore')] : [
    f && f.text != null && !f.noun && !f.clipped ? h('button', { class: 'btn', onclick: () => { st.edit = { desk, path: fp, base: rev, orig: f.text, text: f.text }; editor(); } }, icon('edit'), 'Edit') : null,
    h('button', { class: 'btn ib', title: 'More', onclick: e => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 2, [
      { label: 'Move or rename', icon: 'edit', on: () => rename(fp) },
      { label: 'Download', icon: 'ota', on: () => { h('a', { href: `${API}/raw/${desk}${fp}`, download: showPath(fp).split('/').pop() }).click(); } },
      { label: 'Delete', icon: 'trash', on: () => remove(fp) }]); } }, icon('dots'))];
  return { bar, drop, editor, buttons, leave };
}
/* undo one revision: put back what it changed or removed, delete what it added */
function undoRev(d, df, n, done) {
  const files = [...df.changed, ...df.removed].map(p => ({ path: p, from: n - 1 })).concat(df.added.map(p => ({ path: p, del: true })));
  if (!files.length) return toast('Nothing to undo', 'bad');
  const view = h('div', { class: 'main' }), el = h('div', { class: 'pop undo' }, view);
  const row = (c, s, ps) => ps.map(p => h('div', { class: 'tn' }, h('span', { class: c }, s), showPath(p)));
  reviewPane(view, {
    title: `Undo rev ${n} of %${d.desk}`, label: 'Undo', warn: syncWarn(d.desk), back: closePop,
    body: h('div', { class: 'tree' }, row('diff-r', '−', df.added), row('diff-c', '~', df.changed), row('diff-a', '+', df.removed)),
    go: () => { // files changed again since, or already undone, are left for you to sort out
      return commit(d.desk, n, files);
    }, done: () => { closePop(); done(); },
  });
  openPop(el, innerWidth / 2 - 240, 90);
}

/* ---- memory: |pack, |meld and the runtime's report ---- */
const MEM = { rep: null, busy: '', open: new Set(), last: '' };
// the report ends with the runtime's own summary rows, which count the parts again
const MEM_SUMS = ['total marked', 'free lists', 'sweep', 'loom'];
const memParts = r => r.report.filter(x => !MEM_SUMS.includes(x.name));
const memSum = (r, name) => (r.report.find(x => x.name === name) || {}).size || 0;
const memTotal = r => r && r.report ? memSum(r, 'total marked') || memParts(r).reduce((n, x) => n + x.size, 0) : null;
/* what takes the most room, by a name that means something: big parts are opened up until
   they're an app, a cache or a store. [name, size, where it is in the report] */
function memTop(r) {
  const all = memParts(r).reduce((n, x) => n + x.size, 0), out = [], short = { 'persistent memoization cache': 'memo cache', 'ford memoization cache': 'build cache', 'object-store': 'files' };
  const walk = (x, path) => {
    const at = [...path, x.name], up = path[path.length - 1], app = up === 'active', kids = x.kids.filter(k => k.size), sum = kids.reduce((n, k) => n + k.size, 0);
    if (!app && x.name !== 'object-store' && kids.length && x.size > all * .03 && sum > x.size * .8) { kids.forEach(k => walk(k, at)); return; }
    if (x.size) out.push([app ? '%' + x.name : short[x.name] || (path.includes('vane') && up !== 'vane' ? path[path.indexOf('vane') + 1] + ' ' + x.name : x.name.replace(/^total | stuff$/g, '')), x.size, at.join(' › ')]);
  };
  memParts(r).forEach(x => walk(x, [])); return out.sort((a, b) => b[1] - a[1]);
}
async function loadMem() { const r = await api('/mass'); MEM.rep = r; emit('mem'); renderTray(); return r; }
const SHIPJOBS = { pack: 'Packing memory', meld: 'Melding memory', mass: 'Measuring memory' };
async function shipTask(act) {
  const fin = job(SHIPJOBS[act] || act, () => openSys('monitor'));
  try { await shipRun(act); fin(); } catch (e) { fin(e); throw e; }
}
async function shipRun(act) {
  const t0 = Date.now();
  await post('/ship/' + act);
  if (act === 'mass') { for (let i = 0; i < 240; i++) { await new Promise(r => setTimeout(r, i < 4 ? 400 : 1000)); try { if (!(await loadMem()).busy) return; } catch { } } throw new Error('no report yet'); }
  // the ship answers nothing while it works, so its next answer means it's done
  await new Promise(r => setTimeout(r, 400));
  for (let i = 0; i < 600; i++) { try { await api('/vitals'); break; } catch { await new Promise(r => setTimeout(r, 2000)); } }
  MEM.last = `${act} · ${((Date.now() - t0) / 1000).toFixed(1)}s`;
}
function memoryPanel() {
  const el = h('div', { class: 'pad mem', style: { paddingTop: 0 } });
  const run = async (acts, ask) => {
    if (MEM.busy || (ask && !await confirmAct(ask))) return;
    try { for (const a of acts) { MEM.busy = a; draw(); await shipTask(a); } } catch (e) { toast('Failed: ' + e.message, 'bad'); }
    MEM.busy = ''; draw();
  };
  const B = (label, on, on2) => h('button', { class: 'btn', disabled: !!MEM.busy, onclick: on }, MEM.busy === on2 ? h('span', { class: 'spin' }) : null, label);
  const rows = (list, depth, pre, top) => [...list].sort((a, b) => b.size - a.size).flatMap(x => {
    const id = pre + '/' + x.name, kids = x.kids.filter(k => k.size), op = MEM.open.has(id);
    return x.size ? [h('div', { class: 'mrw', style: { paddingLeft: depth * 12 + 'px', cursor: kids.length ? 'pointer' : 'default' }, onclick: () => { if (!kids.length) return; op ? MEM.open.delete(id) : MEM.open.add(id); drawTree(); } },
      kids.length ? icon(op ? 'chevd' : 'chev') : h('span', { class: 'ico' }), h('span', { class: 'mono grow ell' }, x.name), h('span', { class: 'mbar' }, h('i', { style: { width: Math.max(1, x.size / top * 100) + '%' } })), h('span', { class: 'mono dim sz' }, bytes(x.size))), ...(op ? rows(kids, depth + 1, id, top) : [])] : [];
  });
  const draw = () => {
    const r = MEM.rep, has = !!(r && r.report);
    const top = has ? memTop(r) : [], tot = top.reduce((n, x) => n + x[1], 0), loom = has && memSum(r, 'loom'), tint = i => `color-mix(in srgb, var(--violet) ${Math.min(100, i * 14)}%, var(--acc))`, fade = i => Math.max(.3, 1 - i * .07);
    const rest = top.slice(12).reduce((n, x) => n + x[1], 0);
    clear(el,
      has ? h('div', { class: 'mstack' }, top.slice(0, 12).map(([n, z], i) => h('i', { title: n + ' ' + bytes(z), style: { flexGrow: z, background: tint(i), opacity: fade(i) } })), rest ? h('i', { title: 'everything else ' + bytes(rest), style: { flexGrow: rest, opacity: .15 } }) : null) : h('div', { class: 'mstack none', title: 'Not measured yet' }, [...Array(28)].map(() => h('i'))),
      h('div', { class: 'mleg' }, has ? h('div', { onclick: parts }, top.slice(0, 48).map(([n, z, at], i) => h('span', { class: 'mono', title: `${at}\n${bytes(z)}, ${(z / tot * 100).toFixed(1)}%` }, h('i', { style: { background: tint(i), opacity: fade(i) } }), h('span', { class: 'ell grow' }, n), h('b', null, bytes(z))))) : h('p', { class: 'faint mono' }, MEM.busy === 'mass' ? 'Measuring' : 'Not measured yet')),
      h('div', { class: 'row sec' },
      B('Measure', () => run(['mass']), 'mass'),
      B('Pack', () => run(r && r.report ? ['pack', 'mass'] : ['pack'], '|pack this ship? It stops responding until it finishes, usually under a minute.'), 'pack'),
      B('Meld', () => run(r && r.report ? ['meld', 'mass'] : ['meld'], '|meld this ship? It stops responding until it finishes, which can take minutes, and it needs spare memory on the machine.'), 'meld'),
      h('button', { class: 'wb', title: 'All of it', disabled: !has, onclick: parts }, icon('chev')),
      h('span', { class: 'mono dim ell grow mwhen', title: has ? 'Measured ' + fmtDate(r.when) : '' }, MEM.last || (has ? [loom ? Math.round(tot / loom * 100) + '% of ' + bytes(loom) : '', ago(r.when * 1000).replace(/^\d+[smhd]$/, '$& ago')].filter(Boolean).join(' · ') : ''))),
      );
    if (tree.isConnected && has) drawTree();
  };
  /* the whole report, over the window: opening it never moves the panels */
  const tree = h('div', { class: 'mtree' }), drawTree = () => {
    const r = MEM.rep, ps = memParts(r), y = tree.scrollTop;
    clear(tree, rows(ps, 0, '', Math.max(...ps.map(x => x.size))),
        r.report.filter(x => x.size && MEM_SUMS.includes(x.name)).map(x => h('div', { class: 'mrw dim', style: { cursor: 'default' } }, h('span', { class: 'ico' }), h('span', { class: 'mono grow ell' }, x.name), h('span', { class: 'mono sz' }, bytes(x.size)))));
    tree.scrollTop = y;
  };
  const parts = () => { const b = el.querySelector('.wb'); drawTree(); popUnder(b, h('div', { class: 'pop memp' }, tree)); };
  draw(); loadMem().then(draw).catch(() => { });
  return el;
}
