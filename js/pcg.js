// PCG reports: the PCG Report Builder inside Resero Site. Resero Property staff only (a confirmed @reseroproperty.co.nz
// address); the storage rules enforce the same test, so the tool and the report data files are not readable by anyone else.
// The builder itself is not part of the public app code: it is held in storage under pcg/_tool and loaded on demand.
// One register: a report's action, decision and risk registers are linked to the Contract section's (regsync.js). Opening a
// report brings it up to date with the app; edits made in the report come back to the app as it saves.
import { S, can } from './state.js';
import { $, esc, toast, modal, closeModal, todayISO } from './util.js';
import * as RS from './regsync.js';

const DOMAIN = 'reseroproperty.co.nz';
const TOOL = 'pcg/_tool/PCG Report Builder.html';
const mail = () => String((S.user && S.user.email) || '').toLowerCase();
export const canPcg = () => mail().endsWith('@' + DOMAIN) && !!S.store.verified;
const dir = () => 'pcg/' + S.project.id;
const pick = accept => new Promise(res => { const i = document.createElement('input'); i.type = 'file'; i.accept = accept; i.onchange = () => res(i.files[0] || null); i.click(); });
const when = t => { try { return new Date(t).toLocaleString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };

export async function openPcg() {
  if (!mail().endsWith('@' + DOMAIN)) { toast('PCG reports are for Resero Property staff only.', 4000); return; }
  if (!S.store.verified) { toast('Confirm your Resero email address first, then open PCG reports again.', 5000); return; }
  const b = modal(`<h2>PCG reports</h2><p class="muted">${esc(S.project.name || '')}. Resero Property staff only.</p><div id="pcgList"><p class="muted">Loading…</p></div>
    <div class="mbtns"><button class="btn2" id="pcgClose">Close</button><button class="btn2" id="pcgTool">Update the report tool</button><button class="btn2 go" id="pcgAdd">Add a data file</button></div>`, true);
  $('pcgClose').onclick = closeModal;
  $('pcgAdd').onclick = async () => { const f = await pick('.json,application/json'); if (!f) return;
    try { JSON.parse(await f.text()); } catch (e) { toast('That file is not a PCG data file.', 4000); return; }
    toast('Uploading ' + f.name + '…', 60000);
    try { await S.store.putFile(dir() + '/' + f.name, new Blob([await f.arrayBuffer()], { type: 'application/json' }), true); toast('Added ' + f.name); list(); } catch (e) { toast('Could not upload: ' + (e.message || e), 6000); } };
  $('pcgTool').onclick = async () => { const f = await pick('.html,text/html'); if (!f) return;
    toast('Uploading the report tool…', 60000);
    try { await S.store.putFile(TOOL, new Blob([await f.arrayBuffer()], { type: 'text/html' }), true); toast('Report tool updated'); } catch (e) { toast('Could not upload: ' + (e.message || e), 6000); } };
  list();
}

async function list() {
  const el = $('pcgList'); if (!el) return;
  let files = [];
  try { files = (await S.store.listFiles(dir())).filter(f => /\.json$/i.test(f.name)).sort((a, c) => String(c.created).localeCompare(String(a.created))); }
  catch (e) { el.innerHTML = `<p class="muted">Could not read the report list: ${esc(e.message || e)}</p>`; return; }
  if (!files.length) { el.innerHTML = '<p class="muted">No report data files yet. Use "Add a data file" to bring in the latest one from the project folder.</p>'; return; }
  el.innerHTML = files.map((f, i) => `<div class="pcgrow"><div><b>${esc(f.name.replace(/\.json$/i, ''))}</b><div class="muted">Saved ${esc(when(f.created))}</div></div><button class="btn2 go" data-i="${i}">Open</button></div>`).join('');
  el.querySelectorAll('button[data-i]').forEach(x => x.onclick = () => run(files[+x.dataset.i]));
}

async function run(file) {
  toast('Opening ' + file.name + '…', 60000);
  let html, data;
  try {
    const tu = await S.store.freshUrl(TOOL);
    if (!tu) { toast('The report tool has not been added yet. Use "Update the report tool" and pick PCG Report Builder.html.', 7000); return; }
    [html, data] = await Promise.all([fetch(tu).then(r => { if (!r.ok) throw new Error('tool ' + r.status); return r.text(); }), fetch(file.url).then(r => { if (!r.ok) throw new Error('data ' + r.status); return r.json(); })]);
  } catch (e) { toast('Could not open the report: ' + (e.message || e), 7000); return; }
  const L = await linkRegisters(data, file.name);
  closeModal();
  const ov = document.createElement('div'); ov.className = 'pcgov';
  ov.innerHTML = `<div class="pcgbar"><b>PCG report</b><span id="pcgName">${esc(file.name)}</span><span style="flex:1"></span><span class="muted" id="pcgState">Opening…</span>${L.on ? '<button class="btn2" id="pcgReg" title="How this report\'s registers are linked to the Contract section">Registers</button>' : ''}<button class="btn2" id="pcgShut">Close</button></div><iframe id="pcgFrame" title="PCG Report Builder"></iframe>`;
  document.body.appendChild(ov);
  const fr = ov.querySelector('iframe'), src = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const w = () => fr.contentWindow;
  // Live sync: every change in the builder is saved to Resero Site a few seconds after typing stops.
  // The builder's own Save (and Ctrl + S) saves to Resero Site; "Save as" downloads a copy to the computer, for export only.
  let ready = false, savedVer = -1, busy = false, again = false, timer = null, lastHist = 0, name = file.name, failed = false;
  const ver = () => { try { return w().eval('UI._ver || 0'); } catch (e) { return savedVer; } };
  const pending = () => ready && ver() !== savedVer;
  const hm = () => new Date().toLocaleTimeString('en-NZ', { hour: '2-digit', minute: '2-digit' });
  const state = t => { const el = $('pcgState'); if (el) el.textContent = t; };
  const schedule = (ms = 2500) => { if (!ready) return; clearTimeout(timer); state('Unsaved changes…'); timer = setTimeout(save, ms); };
  async function save(force) {
    if (!ready) return;
    if (busy) { again = true; return; }
    if (!force && !pending()) { if (/^Unsaved/.test(($('pcgState') || {}).textContent || '')) state('Saved to Resero Site ' + hm()); return; }
    clearTimeout(timer); busy = true; state('Saving to Resero Site…');
    const v = ver(); let text, nm, reg = '';
    if (L.on) { try { reg = await L.push(w().eval('D')); } catch (e) { console.warn('register sync', e); reg = 'registers not sent to the app: ' + (e.message || e); } }
    try { text = w().eval('JSON.stringify(D, null, 1)'); nm = w().eval('dataFileName(D)'); } catch (e) { busy = false; state(''); toast('Could not read the report from the tool: ' + (e.message || e), 6000); return; }
    if (!/\.json$/i.test(nm || '')) nm = name;
    try {
      const blob = new Blob([text], { type: 'application/json' });
      await S.store.putFile(dir() + '/' + nm, blob, true);
      // a dated copy at most every 30 minutes (and on close), so an earlier version can be recovered
      if (force === 'close' || Date.now() - lastHist > 30 * 60000) { await S.store.putFile(dir() + '/_history/' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + ' - ' + nm, blob, true); lastHist = Date.now(); }
      savedVer = v; name = nm; failed = false; $('pcgName') && ($('pcgName').textContent = nm);
      try { w().eval('UI.dirty = false; UI.fileSavedAt = new Date(); updateSaved();'); } catch (e) {}
      state('Saved to Resero Site ' + hm() + (reg ? ' · ' + reg : L.on ? ' · registers linked' : ''));
    } catch (e) { failed = true; state('Not saved: ' + (e.message || e) + '. Retrying…'); clearTimeout(timer); timer = setTimeout(save, 20000); }
    busy = false;
    if (again || pending()) { again = false; schedule(1500); }
  }
  fr.onload = async () => {
    // the builder restores its last session a moment after it loads; wait for that, then put this report in
    for (let i = 0; i < 60 && typeof w().loadData !== 'function'; i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 1500));
    try { w().loadData(data); w().document.querySelectorAll('.modal').forEach(m => m.remove()); } catch (e) { toast('The report tool could not read this file: ' + (e.message || e), 7000); state(''); return; }
    try {
      w().__rsSync = { changed: () => schedule(), save: () => save(true) };
      w().eval(`(function () {
        const c = changed; changed = function (s) { c(s); try { __rsSync.changed(); } catch (e) {} };
        const sf = saveFile; saveFile = function (asNew) { return asNew ? sf(true) : __rsSync.save(); };
        const fix = () => { const q = s => document.querySelector(s);
          const o = q('header [data-act="open"]'); if (o) o.style.display = 'none';
          const sv = q('header [data-act="save"]'); if (sv) sv.title = 'Saves to Resero Site (it also saves automatically as you work)';
          const sa = q('header [data-act="saveas"]'); if (sa) { sa.textContent = 'Download'; sa.title = 'Download a copy of the data file to this computer'; } };
        fix(); setTimeout(fix, 500);
      })()`);
    } catch (e) { console.warn('pcg sync hook', e); }
    savedVer = ver(); ready = true; state('Saved to Resero Site · changes save automatically' + (L.on ? ' · registers linked to the Contract section' : '')); toast('Loaded ' + file.name);
    if (L.msg) toast(L.msg, 9000);
    if (L.changed) setTimeout(() => save(true), 1500);   // the report took changes from the app: save it so the stored copy matches
  };
  if ($('pcgReg')) $('pcgReg').onclick = () => L.info();
  fr.src = src;
  const shut = () => { clearTimeout(timer); removeEventListener('beforeunload', leave); URL.revokeObjectURL(src); ov.remove(); };
  const leave = e => { if (pending() || busy) { save(true); e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', leave);
  $('pcgShut').onclick = async () => {
    if (ready && (pending() || busy || failed)) { state('Saving before closing…'); await save('close'); for (let i = 0; i < 50 && busy; i++) await new Promise(r => setTimeout(r, 200)); }
    if (failed && !confirm('The latest changes could not be saved to Resero Site. Close anyway and lose them?')) return;
    shut();
  };
}

/* ---------------------------------------------------------------- one register */
// Before the report opens: link it (the first time, with the user's say) or bring it up to date with the app. Returns
// { on, changed, msg, push(D) for each save, info() }.
async function linkRegisters(data, name) {
  const off = { on: false, changed: false, msg: '', push: async () => '', info: () => {} };
  if (!can.realAdmin() || !S.fm || !Array.isArray(S.fm.contract) || !data || typeof data !== 'object' || !data.sections) return off;
  const C = await import('./contract.js'), pid = S.project.id, regs = RS.regsFor(data), names = { actions: 'actions', tracker: 'design and decisions', risks: 'risks' };
  const ctx = extra => { const cnt = {}, pre = { action: 'A', decision: 'DEC', risk: 'R' }; return { project: pid, today: todayISO(), by: S.user.email, newId: () => 'k' + Math.random().toString(36).slice(2, 9),
    due: () => C.plus(todayISO(), C.DUE_WD), series: () => C.seriesList().filter(x => /pcg|client/i.test(x)),
    ref: k => { cnt[k] = (cnt[k] || 0) + 1; const base = +C.nextRef(k, pre[k]).split('-')[1]; return pre[k] + '-' + String(base + cnt[k] - 1).padStart(2, '0'); }, ...(extra || {}) }; };
  const stamp = L0 => { const t = new Date().toISOString(); return L0.map(o => ({ ...o, updated: t, updatedBy: S.user.email })); };
  const write = async list => { if (list.length) await S.store.bulkSave(pid, C.COLL, stamp(list)); };
  let first = !RS.linked(data, pid), res, conflicts = [];
  if (first) {
    const pv = RS.openSync(JSON.parse(JSON.stringify(data)), C.all(), ctx({ prefer: 'report', addApp: true }));
    const rows = regs.reduce((n, r) => n + RS.rowsOf(data, r).length, 0), mine = C.all().filter(i => regs.some(r => r.kind === i.kind)).length;
    let choice = { prefer: 'report', addApp: true };
    if (rows || mine) { choice = await linkDialog(name, regs.map(r => names[r.key]), pv); if (!choice) return { ...off, msg: '' }; }
    res = RS.openSync(data, C.all(), ctx(choice));
  } else res = RS.openSync(data, C.all(), ctx());
  try { await write(res.save); } catch (e) { toast('The registers could not be linked: ' + (e.message || e) + '. The report opens on its own.', 9000); return off; }
  data.appSync = { ...res.sync, at: new Date().toISOString(), by: S.user.email }; conflicts = res.conflicts || [];
  const bits = [res.made.length && `${res.made.length} new in the app`, res.toApp && `${res.toApp} updated in the app`, res.added.length && `${res.added.length} added to the report`, res.toReport && `${res.toReport} updated in the report from the app`, res.removed.length && `${res.removed.length} taken out of the report (deleted in the app)`, conflicts.length && `${conflicts.length} changed in both places: the app's version kept`].filter(Boolean);
  const L = { on: true, changed: true, msg: bits.length ? `Registers ${first ? 'linked' : 'brought up to date'}: ${bits.join(', ')}.` : '', log: bits.length ? [`${new Date().toLocaleTimeString('en-NZ', { hour: '2-digit', minute: '2-digit' })} opened: ${bits.join(', ')}`] : [] };
  L.push = async D => {
    const r = RS.saveSync(D, C.all(), ctx()); if (!r) return '';
    const same = JSON.stringify(r.sig) === JSON.stringify(D.appSync.sig) && r.gone.length === (D.appSync.gone || []).length;
    if (!r.save.length && same) return '';
    await write(r.save);
    D.appSync = { ...D.appSync, sig: r.sig, gone: r.gone, at: new Date().toISOString(), by: S.user.email };
    if (r.dropped.length) toast(`${r.dropped.length === 1 ? 'A row was' : r.dropped.length + ' rows were'} taken out of the report only. The Contract section keeps ${r.dropped.length === 1 ? 'it' : 'them'}.`, 7000);
    const m = [r.made.length && `${r.made.length} new in the app`, r.save.length - r.made.length && `${r.save.length - r.made.length} updated in the app`].filter(Boolean).join(', ');
    if (m) L.log.push(`${new Date().toLocaleTimeString('en-NZ', { hour: '2-digit', minute: '2-digit' })} ${m}`);
    return m ? 'registers: ' + m : '';
  };
  L.info = () => {
    const D = data.appSync || {}, n = k => RS.rowsOf(data, RS.REGS[k]).length;
    modal(`<h2>Registers</h2><p>This report's ${regs.map(r => `<b>${names[r.key]}</b> (${n(r.key)} rows)`).join(', ')} ${regs.length === 1 ? 'is' : 'are'} the Contract section's register. It came up to date with the app when it opened, and edits made here go back to the app as the report saves.</p>
      <p class="muted small">Rows deleted here are taken out of the report only: the app keeps them. Delete an item in the Contract section to take it out of both. Linked ${esc(new Date(D.at || Date.now()).toLocaleString('en-NZ'))}.</p>
      ${L.log.length ? `<h3 class="sec">This session</h3><ul class="small">${L.log.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${conflicts.length ? `<h3 class="sec">Changed in both places (the app's version was kept)</h3><ul class="small">${conflicts.map(c => `<li><b>${esc(c.ref || '')}</b> ${esc(c.title)}: the report had "${esc(String(c.report.status || ''))}${c.report.comment != null ? ', ' + esc(String(c.report.comment).slice(0, 120)) : ''}"</li>`).join('')}</ul>` : ''}
      <div class="act"><button class="go" id="rgX">Close</button></div>`, true);
    $('rgX').onclick = closeModal;
  };
  return L;
}
// The first time a report is opened in a project: what linking will do, and the choices.
function linkDialog(name, regNames, pv) {
  const few = (L, f) => L.slice(0, 6).map(f).map(x => `<li>${esc(x)}</li>`).join('') + (L.length > 6 ? `<li class="muted">and ${L.length - 6} more</li>` : '');
  return new Promise(res => {
    modal(`<h2>Link this report's registers to the Contract section</h2><p class="muted small">${esc(name)}</p>
      <p>The Contract section becomes the one register for ${esc(regNames.join(', ').replace(/, ([^,]*)$/, ' and $1'))}. The report reads it each time it opens, and edits made in the report come back to the app as you work, so nothing is typed twice.</p>
      ${pv.made.length ? `<p><b>${pv.made.length === 1 ? 'One report row is' : pv.made.length + ' report rows are'} not in the app yet.</b> ${pv.made.length === 1 ? 'It is' : 'They are'} added to it.</p><ul class="small">${few(pv.made, x => `${x.kind === 'risk' ? 'Risk' : x.kind === 'action' ? 'Action' : 'Decision'}: ${String(x.text || '').split('\n')[0].slice(0, 100)}`)}</ul>` : ''}
      ${pv.toApp ? `<p><b>${pv.toApp === 1 ? 'One row reads' : pv.toApp + ' rows read'} differently in the report and the app.</b> Keep:</p><p class="cser"><label><input type="radio" name="lkP" value="report" checked> the report's wording and status (kept up to date in the report so far)</label><br><label><input type="radio" name="lkP" value="app"> the app's wording and status</label></p>` : ''}
      ${pv.added.length ? `<p><b>${pv.added.length === 1 ? 'One item in the app is' : pv.added.length + ' items in the app are'} not in the report.</b></p><ul class="small">${few(pv.added, x => `${x.ref ? x.ref + ' ' : ''}${x.title}`)}</ul><p class="cser"><label><input type="checkbox" id="lkA" checked> Add ${pv.added.length === 1 ? 'it' : 'them'} to the report</label></p>` : ''}
      ${!pv.made.length && !pv.toApp && !pv.added.length ? '<p>The report and the app already agree.</p>' : ''}
      <p class="muted small">Actions and decisions brought in get a due date ${'7'} working days out so they can be chased; change it on each item. Nothing is deleted from either side.</p>
      <div class="act"><button id="lkNo">Not now</button><button class="go" id="lkGo">Link the registers</button></div>`, true);
    $('lkNo').onclick = () => { closeModal(); toast('Opened without linking the registers', 5000); res(null); };
    $('lkGo').onclick = () => { const p = document.querySelector('input[name="lkP"]:checked'); res({ prefer: p ? p.value : 'report', addApp: $('lkA') ? $('lkA').checked : true }); };
  });
}
