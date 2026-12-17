// PCG reports: the PCG Report Builder inside Resero Site. Resero Property staff only (a confirmed @reseroproperty.co.nz
// address); the storage rules enforce the same test, so the tool and the report data files are not readable by anyone else.
// The builder itself is not part of the public app code: it is held in storage under pcg/_tool and loaded on demand.
import { S } from './state.js';
import { $, esc, toast, modal, closeModal } from './util.js';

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
  closeModal();
  const ov = document.createElement('div'); ov.className = 'pcgov';
  ov.innerHTML = `<div class="pcgbar"><b>PCG report</b><span id="pcgName">${esc(file.name)}</span><span style="flex:1"></span><span class="muted" id="pcgState">Opening…</span><button class="btn2" id="pcgSave" title="Changes save to Resero Site automatically. This saves straight away.">Save now</button><button class="btn2" id="pcgShut">Close</button></div><iframe id="pcgFrame" title="PCG Report Builder"></iframe>`;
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
    if (!force && !pending()) return;
    clearTimeout(timer); busy = true; state('Saving to Resero Site…');
    const v = ver(); let text, nm;
    try { text = w().eval('JSON.stringify(D, null, 1)'); nm = w().eval('dataFileName(D)'); } catch (e) { busy = false; state(''); toast('Could not read the report from the tool: ' + (e.message || e), 6000); return; }
    if (!/\.json$/i.test(nm || '')) nm = name;
    try {
      const blob = new Blob([text], { type: 'application/json' });
      await S.store.putFile(dir() + '/' + nm, blob, true);
      // a dated copy at most every 30 minutes (and on close), so an earlier version can be recovered
      if (force === 'close' || Date.now() - lastHist > 30 * 60000) { await S.store.putFile(dir() + '/_history/' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + ' - ' + nm, blob, true); lastHist = Date.now(); }
      savedVer = v; name = nm; failed = false; $('pcgName') && ($('pcgName').textContent = nm);
      try { w().eval('UI.dirty = false; UI.fileSavedAt = new Date(); updateSaved();'); } catch (e) {}
      state('Saved to Resero Site ' + hm());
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
    savedVer = ver(); ready = true; state('Saved to Resero Site · changes save automatically'); toast('Loaded ' + file.name);
  };
  fr.src = src;
  const shut = () => { clearTimeout(timer); removeEventListener('beforeunload', leave); URL.revokeObjectURL(src); ov.remove(); };
  const leave = e => { if (pending() || busy) { save(true); e.preventDefault(); e.returnValue = ''; } };
  addEventListener('beforeunload', leave);
  $('pcgShut').onclick = async () => {
    if (ready && (pending() || busy || failed)) { state('Saving before closing…'); await save('close'); for (let i = 0; i < 50 && busy; i++) await new Promise(r => setTimeout(r, 200)); }
    if (failed && !confirm('The latest changes could not be saved to Resero Site. Close anyway and lose them?')) return;
    shut();
  };
  $('pcgSave').onclick = () => save(true);
}
