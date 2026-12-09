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
  ov.innerHTML = `<div class="pcgbar"><b>PCG report</b><span id="pcgName">${esc(file.name)}</span><span style="flex:1"></span><span class="muted" id="pcgState"></span><button class="btn2 go" id="pcgSave">Save to Resero Site</button><button class="btn2" id="pcgShut">Close</button></div><iframe id="pcgFrame" title="PCG Report Builder"></iframe>`;
  document.body.appendChild(ov);
  const fr = ov.querySelector('iframe'), src = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const w = () => fr.contentWindow;
  fr.onload = async () => {
    // the builder restores its last session a moment after it loads; wait for that, then put this report in
    for (let i = 0; i < 60 && typeof w().loadData !== 'function'; i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 1500));
    try { w().loadData(data); w().document.querySelectorAll('.modal').forEach(m => m.remove()); toast('Loaded ' + file.name); } catch (e) { toast('The report tool could not read this file: ' + (e.message || e), 7000); }
  };
  fr.src = src;
  const shut = () => { URL.revokeObjectURL(src); ov.remove(); };
  $('pcgShut').onclick = () => { if (confirm('Close the report? Anything not saved to Resero Site will be lost.')) shut(); };
  $('pcgSave').onclick = async () => {
    let text, name;
    try { text = w().eval('JSON.stringify(D, null, 1)'); name = w().eval('dataFileName(D)'); } catch (e) { toast('Could not read the report from the tool: ' + (e.message || e), 6000); return; }
    if (!/\.json$/i.test(name || '')) name = file.name;
    $('pcgState').textContent = 'Saving…';
    try {
      const blob = new Blob([text], { type: 'application/json' });
      await S.store.putFile(dir() + '/' + name, blob, true);
      // a dated copy is kept each time, so an earlier save can be recovered
      await S.store.putFile(dir() + '/_history/' + new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-') + ' - ' + name, blob, true);
      $('pcgName').textContent = name; $('pcgState').textContent = 'Saved ' + new Date().toLocaleTimeString('en-NZ', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { $('pcgState').textContent = ''; toast('Could not save: ' + (e.message || e), 7000); }
  };
}
